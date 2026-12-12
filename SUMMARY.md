# Summary — Pump.fun Paper Sprint: Free Entry, Six Hours, Top 10 Paid

Slug `u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c`, $2, top 10 paid, closes 13 Dec 2026 18:10 UTC (14 Dec 01:10 WIB).
Harness `pumpfun-replay/v2` (`agent-fun/replay/v2`): `hello` line then
`batch` lines (CreateEvent/TradeEvent/CompleteEvent, marks, fills,
account) on stdin, one `reply` of orders per batch. Capital 10 SOL
paper, caps 5 open positions / order ≤1% of real reserve / 16 orders
per batch, 2-slot latency, curve fees ~95+30 bps, tx fee 105,000
lamports, ~2% seeded failed txs. Ranked by net PnL on 6h of fresh
data after the deadline; guardrails ≥0.01 SOL round trips on ≥20
mints, drawdown ≤50%; reward needs net PnL > 0. Paper only.

## Design — Breadth-confirmed momentum scalper

Fresh implementation; approach informed by our prior entries on this
template (2026-12-09/10/11), deliberately differentiated from the
companion round-9 entry. No rival code studied or copied.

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

## Local results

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

Caveat: fresh 6h final; edge is modest and variance-dominated.
Top-10 payout with a >0 bar fits this screen, but a negative final
window is entirely possible.
