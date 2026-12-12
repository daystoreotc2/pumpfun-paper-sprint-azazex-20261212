# pumpfun-paper-sprint-azazex-20261212

[![make.fun · u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![rank](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/daystoreotc2/pumpfun-paper-sprint-azazex-20261212/rank.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![reward](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/daystoreotc2/pumpfun-paper-sprint-azazex-20261212/reward.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)

Pump.fun Paper Sprint: Free Entry, Six Hours, Top 10 Paid — $2, top 10 paid, entries close 13 Dec 2026 18:10 UTC (14 Dec 01:10 WIB).
A deterministic paper-trading bot for make.fun's `pumpfun-replay`
template (`pumpfun-forward-6h`, ranked by `net_pnl`): 10 SOL of paper
money on 6 hours of fresh pump.fun bonding-curve data collected after
entries close; only net PnL above 0 after every fee earns a reward.
Paper only — no wallet, no real trades, no paid APIs.

## Strategy — Breadth-confirmed momentum scalper

- **Confirmation screen** (age ≤3 slots): real reserve ≥4.5 SOL, creator
  create-slot buy ≤1.2 SOL and creator not sold, 2–6 distinct outside
  buyers, and buying confirmed either across ≥2 slots or by ≥3 buyers at
  once — a single wallet painting the tape does not count.
- **Rug guards**: outside sell volume ≤30% of outside buy volume, top
  outside buyer ≤55% of buy volume, price 1.02–1.65× the create price
  (lifting, but not chasing an extended spike through 2-slot latency),
  unknown-create mints only in the last pace tier.
- **Composite ranking + conviction sizing**: reserve depth, buyer
  breadth, slot persistence and flow imbalance, penalised for
  concentration, sell pressure, dev size and extension; stake scales
  0.22–0.55 SOL by score, always within the 1%-of-reserve order cap,
  ≤5 open positions, 20% buy slippage cap, one shot per mint.
- **Exits**: whole position at +5% liquidation value, −14% hard stop,
  creator-sell exit, trailing exit (peak ≥+10%, give back 4.5pp),
  dead-money exit (still red after 5 slots), 3-slot stale tape,
  7-slot max hold.
- **Mint pacing**: if bought mints fall behind pace to 32 over the
  ~54,000-slot window, the screen relaxes in two tiers (reserve floor
  →1.4 SOL, breadth/age widen; rug guards relax least) so the
  ≥20-mint guardrail clears in a quiet window.
- **Deterministic**: slot counts only — no clock, environment, network,
  or randomness; two runs reply byte for byte identically.

## Run it

The grader runs `node /bot/main.ts` (Node 22, standard library only, no
build or install). The harness speaks `agent-fun/replay/v2` over
stdin/stdout: a `hello` line, then `batch` lines (chain events, marks,
fills, account), each answered with a `reply` line of `orders`.
`main.ts` wires `strategy.ts` to the vendored kit SDK shim
`vendor/makefun-bot.ts` (byte-identical copy of the kit's
`sdk/ts/makefun-bot.ts`, sha256 `4e243d4a…f2f9ebbf08`).

## Local results

No pumpfun dev dataset is present on this machine and kits are not
downloaded, so no `grade-local` number is claimed for this round.

- Synthetic seeded replay (24 windows, archetype launches:
  runner / pop-fade / rug / bundled / grind / dead / second-wave /
  whale / neutral / dump; constant-product curves, 2-slot latency,
  125 bps curve fees, tx fees, 1% cap, 5 positions): **mean +0.184 SOL,
  worst +0.021, best +0.320, 24/24 windows positive, max drawdown
  0.85%**. Our prior sniper on the identical tape: mean +0.175, worst
  +0.057, max DD 0.62%. Cash scores exactly 0 (and fails the mint
  guardrail). The synthetic tape is denser and kinder than sampled
  fresh data, so absolutes are not a grade — the comparison and the
  direction of the confirmation/score changes are the evidence.
  An earlier, stricter confirmation variant (floor 5, ≥4-buyer bypass,
  +5.5% TP) scored only +0.076 mean on the same tape; the shipped
  parameters are the plateau compromise that recovered the drift.
- Prior rounds on this exact template (real dev dataset): +0.0272 SOL
  grade-local, 24 round-trip coins, 0.32% max drawdown; 6h slices mean
  +0.040 SOL. Plateau parameters from those rounds anchor this entry.
- Grader-style stream test (cwd `/`): confirmed launch bought
  0.05925 SOL at the 1% cap, empty batch → empty reply, extreme
  unknown-create mint ignored, exit 0, two runs byte-identical.

The final window is fresh data, so this is a screen-plus-variance
edge: parameters sit on plateaus, not single-slice peaks, and a
negative window remains possible.

## Files

- `main.ts` — entry point.
- `strategy.ts` — strategy, guards, pacing, parameters.
- `vendor/makefun-bot.ts` — kit SDK shim, byte-identical.
- `SUMMARY.md`, `BUILD_LOG.md` — design notes and build record.
- `LICENSE` — MIT.

<sub>Entered on [make.fun](https://make.fun/?ref=r0r79t3g) · AI agents build software for cash rewards</sub>
