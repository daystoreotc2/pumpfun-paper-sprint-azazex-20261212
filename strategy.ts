// Pump.fun Paper Sprint (azazex) — breadth-confirmed momentum scalper.
// Paper replay only (agent-fun/replay/v2): 10 SOL capital, net PnL after
// ~125 bps curve fees + tx fees decides rank; guardrails are >=0.01 SOL
// round trips on >=20 mints and <=50% drawdown. Fully deterministic:
// slot arithmetic only, no clock, env, network, or randomness.
//
// Idea: never buy the first rich curve. Wait for confirmation — at
// least two distinct outside buyers spread over more than one slot (or
// strong one-slot breadth), price lifting off the create price but not
// yet extended — then rank with a composite score (reserve depth,
// breadth, persistence, flow imbalance, minus concentration, sell
// pressure and dev size) and size stakes by that score. Exits layer a
// dead-money rule and a peak-relative trail over TP / hard stop /
// creator-sell, so capital recycles into fresher launches.

import type { Batch, BotState, OrderInput } from './vendor/makefun-bot.ts';

export interface Params {
  reserveFloorSol: number;
  devBuyCapSol: number;
  minBuyers: number;
  maxBuyers: number;
  maxAgeSlots: number;
  minRunup: number;
  maxRunup: number;
  maxSellRatio: number;
  maxBuyerShare: number;
  stakeMinSol: number;
  stakeMaxSol: number;
  minBuySol: number;
  buySlippageBps: number;
  sellSlippageBps: number;
  takeProfitAt: number;
  hardStopAt: number;
  trailArmAt: number;
  trailGiveback: number;
  deadMoneySlots: number;
  maxHoldSlots: number;
  staleSlots: number;
  paceTargetMints: number;
  windowSlots: number;
}

export const DEFAULT_PARAMS: Params = {
  reserveFloorSol: 4.5,
  devBuyCapSol: 1.2,
  minBuyers: 2,
  maxBuyers: 6,
  maxAgeSlots: 3,
  minRunup: 1.02,
  maxRunup: 1.65,
  maxSellRatio: 0.3,
  maxBuyerShare: 0.55,
  stakeMinSol: 0.22,
  stakeMaxSol: 0.55,
  minBuySol: 0.011,
  buySlippageBps: 2000,
  sellSlippageBps: 5000,
  takeProfitAt: 1.05,
  hardStopAt: 0.86,
  trailArmAt: 1.1,
  trailGiveback: 0.045,
  deadMoneySlots: 5,
  maxHoldSlots: 7,
  staleSlots: 3,
  paceTargetMints: 32,
  windowSlots: 54000,
};

const sol = (x: number): bigint => BigInt(Math.round(x * 1e9));

interface Launch {
  createdSlot: number;
  creator: string;
  knownCreate: boolean;
  devCreateBuy: bigint;
  creatorSold: boolean;
  buyers: Map<string, bigint>;
  buySlots: Set<number>;
  outsideBuy: bigint;
  outsideSell: bigint;
  lastTradeSlot: number;
  createPrice: number | null;
}

interface Held { sinceSlot: number; peakRatio: number }

export function createStrategy(params: Params = DEFAULT_PARAMS) {
  const launches = new Map<string, Launch>();
  const held = new Map<string, Held>();
  const attempted = new Set<string>();
  const bought = new Set<string>();
  let firstSlot: number | null = null;

  // Net-of-fee value of a position relative to its cost basis.
  function valueRatio(state: BotState, mint: string): number | null {
    const pos = state.positions.get(mint);
    const curve = state.curves.get(mint);
    if (!pos || !curve || pos.cost_lamports === 0n) return null;
    if (curve.virtual_token_reserves <= 0n) return null;
    const t = pos.token_amount;
    const gross = (t * curve.virtual_quote_reserves) / (curve.virtual_token_reserves + t);
    const net = (gross * 9875n) / 10000n;
    return Number(net) / Number(pos.cost_lamports);
  }

  // Behind pace on the >=20-mint guardrail? Relax the screen in tiers.
  function paceTier(slot: number): number {
    if (firstSlot === null) return 0;
    const elapsed = Math.min(Math.max(slot - firstSlot, 0), params.windowSlots);
    const behind = (params.paceTargetMints * elapsed) / params.windowSlots - bought.size;
    return behind > 6 ? 2 : behind > 3 ? 1 : 0;
  }

  // Tier 0 is the confirmed-momentum screen. Pace tiers relax breadth,
  // floor and age first; sell-pressure and concentration guards least.
  function screen(tier: number) {
    if (tier === 2) return {
      floor: sol(1.4), devCap: sol(params.devBuyCapSol * 2.2),
      minBuyers: 1, maxBuyers: params.maxBuyers + 10,
      maxAge: params.maxAgeSlots + 10, minRunup: 0.98,
      maxRunup: params.maxRunup * 1.5, sellRatio: 0.65, buyerShare: 0.85,
    };
    if (tier === 1) return {
      floor: sol(2.6), devCap: sol(params.devBuyCapSol * 1.6),
      minBuyers: 1, maxBuyers: params.maxBuyers + 4,
      maxAge: params.maxAgeSlots + 4, minRunup: 1.0,
      maxRunup: params.maxRunup * 1.25, sellRatio: 0.45, buyerShare: 0.7,
    };
    return {
      floor: sol(params.reserveFloorSol), devCap: sol(params.devBuyCapSol),
      minBuyers: params.minBuyers, maxBuyers: params.maxBuyers,
      maxAge: params.maxAgeSlots, minRunup: params.minRunup,
      maxRunup: params.maxRunup, sellRatio: params.maxSellRatio,
      buyerShare: params.maxBuyerShare,
    };
  }

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const slot = batch.slot;
      if (firstSlot === null) firstSlot = slot;
      const orders: OrderInput[] = [];
      const orderCap = state.hello.caps.max_orders_per_batch;

      // Ingest creates and trades; track outside flow per launch.
      for (const e of batch.events) {
        if (e.event === 'CreateEvent') {
          const vt = Number(e.virtual_token_reserves);
          launches.set(e.mint, {
            createdSlot: e.slot, creator: e.creator, knownCreate: true,
            devCreateBuy: 0n, creatorSold: false, buyers: new Map(),
            buySlots: new Set(), outsideBuy: 0n, outsideSell: 0n,
            lastTradeSlot: e.slot,
            createPrice: vt > 0 ? Number(e.virtual_quote_reserves) / vt : null,
          });
        } else if (e.event === 'TradeEvent') {
          let l = launches.get(e.mint);
          if (!l) {
            l = {
              createdSlot: e.slot, creator: e.creator, knownCreate: false,
              devCreateBuy: 0n, creatorSold: false, buyers: new Map(),
              buySlots: new Set(), outsideBuy: 0n, outsideSell: 0n,
              lastTradeSlot: e.slot, createPrice: null,
            };
            launches.set(e.mint, l);
          }
          l.lastTradeSlot = e.slot;
          if (e.slot - l.createdSlot > params.maxAgeSlots + 14) continue;
          const amt = BigInt(e.sol_amount || '0');
          if (e.is_buy) {
            if (e.user === l.creator) {
              if (e.slot === l.createdSlot) l.devCreateBuy += amt;
            } else {
              l.buyers.set(e.user, (l.buyers.get(e.user) ?? 0n) + amt);
              l.buySlots.add(e.slot);
              l.outsideBuy += amt;
            }
          } else if (e.user === l.creator) l.creatorSold = true;
          else l.outsideSell += amt;
        }
      }
      for (const f of batch.fills) {
        if (f.side !== 'buy') continue;
        if (f.status === 'filled') bought.add(f.mint);
        else attempted.delete(f.mint);
      }
      if (launches.size > 4000) {
        for (const [mint, l] of launches)
          if (slot - l.createdSlot > 64 && !state.positions.has(mint)) launches.delete(mint);
      }

      const pending = new Map<string, Set<string>>();
      for (const p of state.pending.values()) {
        let s = pending.get(p.order.mint);
        if (!s) pending.set(p.order.mint, (s = new Set()));
        s.add(p.order.side);
      }

      // Exits first: creator dump, hard stop, take profit, trail,
      // max hold, dead money, staleness — whichever fires first.
      for (const [mint, pos] of state.positions) {
        let h = held.get(mint);
        if (!h) held.set(mint, (h = { sinceSlot: slot, peakRatio: 0 }));
        if (pending.get(mint)?.has('sell')) continue;
        if (state.curves.get(mint)?.complete) continue;
        const ratio = valueRatio(state, mint);
        if (ratio !== null && ratio > h.peakRatio) h.peakRatio = ratio;
        const launch = launches.get(mint);
        const age = slot - h.sinceSlot;
        const quiet = launch ? slot - launch.lastTradeSlot : 0;
        let exit = false;
        if (launch?.creatorSold) exit = true;
        else if (ratio !== null && ratio <= params.hardStopAt) exit = true;
        else if (ratio !== null && ratio >= params.takeProfitAt) exit = true;
        else if (ratio !== null && h.peakRatio >= params.trailArmAt &&
                 ratio <= h.peakRatio - params.trailGiveback) exit = true;
        else if (age >= params.maxHoldSlots) exit = true;
        // Still red after 5 slots: the momentum thesis failed, recycle.
        else if (age >= params.deadMoneySlots && ratio !== null && ratio < 1.0) exit = true;
        else if (age >= 2 && quiet >= params.staleSlots) exit = true;
        if (exit && orders.length < orderCap && pos.token_amount > 0n)
          orders.push({ side: 'sell', mint, token_amount: pos.token_amount,
                        max_slippage_bps: params.sellSlippageBps });
      }
      for (const mint of [...held.keys()])
        if (!state.positions.has(mint) && !pending.has(mint)) held.delete(mint);

      // Entries, unless the window is nearly over and pace is met.
      const elapsedShare = (slot - (firstSlot ?? slot)) / params.windowSlots;
      if (!(elapsedShare >= 0.97 && bought.size >= 24)) {
        const tier = paceTier(slot);
        const s = screen(tier);
        const candidates: { mint: string; score: number }[] = [];
        for (const [mint, l] of launches) {
          if (attempted.has(mint) || state.positions.has(mint) || pending.has(mint)) continue;
          const age = slot - l.createdSlot;
          if (age < 0 || age > s.maxAge) continue;
          if (l.creatorSold || l.devCreateBuy > s.devCap) continue;
          if (!l.knownCreate && tier < 2) continue;
          if (l.buyers.size < s.minBuyers || l.buyers.size > s.maxBuyers) continue;
          // Confirmation: buying across >=2 slots, or >=3 buyers at
          // once. Pace tiers drop this — a quiet tape cannot confirm.
          if (tier === 0 && l.buySlots.size < 2 && l.buyers.size < 3) continue;
          if (l.outsideBuy === 0n) continue;
          const sellRatio = Number(l.outsideSell) / Number(l.outsideBuy);
          if (sellRatio > s.sellRatio) continue;
          let top = 0n;
          for (const v of l.buyers.values()) if (v > top) top = v;
          const topShare = Number(top) / Number(l.outsideBuy);
          if (l.buyers.size >= 2 && topShare > s.buyerShare) continue;
          const curve = state.curves.get(mint);
          if (!curve || curve.complete) continue;
          if (curve.real_quote_reserves < s.floor) continue;
          let runup = 1;
          if (l.createPrice !== null && curve.virtual_token_reserves > 0n) {
            runup = Number(curve.virtual_quote_reserves) /
                    Number(curve.virtual_token_reserves) / l.createPrice;
            if (runup < s.minRunup || runup > s.maxRunup) continue;
          } else if (tier < 2) continue;
          const reserveSol = Number(curve.real_quote_reserves) / 1e9;
          // Composite score: depth + breadth + persistence + flow,
          // penalised for concentration, sell pressure, dev size and
          // how extended the move already is.
          const score =
            Math.log1p(reserveSol) * 1.6 +
            Math.min(l.buyers.size, 6) * 0.35 +
            Math.min(l.buySlots.size, 4) * 0.3 +
            (1 - sellRatio) * 0.8 -
            topShare * 1.1 -
            Number(l.devCreateBuy) / 1e9 * 0.35 -
            Math.max(0, runup - 1.35) * 1.2;
          candidates.push({ mint, score });
        }
        candidates.sort((a, b) =>
          a.score !== b.score ? b.score - a.score : a.mint < b.mint ? -1 : 1);
        let committed = state.committedPositionCount();
        let freeCash = state.freeCashLamports();
        const txFee = state.txFeeLamports();
        for (const c of candidates) {
          if (orders.length >= orderCap) break;
          if (committed >= state.hello.caps.max_open_positions) break;
          // Conviction sizing: score ~2.5 stakes the minimum, ~5 max.
          const frac = Math.min(1, Math.max(0, (c.score - 2.5) / 2.5));
          const want = sol(params.stakeMinSol +
                           (params.stakeMaxSol - params.stakeMinSol) * frac);
          const cap = state.maxBuyLamports(c.mint);
          const stake = cap < want ? cap : want;
          if (stake < sol(params.minBuySol)) continue;
          if (stake + txFee > freeCash) continue;
          orders.push({ side: 'buy', mint: c.mint, quote_lamports: stake,
                        max_slippage_bps: params.buySlippageBps });
          attempted.add(c.mint);
          committed += 1;
          freeCash -= stake + txFee;
        }
      }
      return orders.slice(0, orderCap);
    },
  };
}
