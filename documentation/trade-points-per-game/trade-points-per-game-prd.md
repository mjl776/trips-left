# Trade Simulator: Points Per Game — PRD

> Status: **Route B approved (2026-11-30).** The open questions at the end
> still need an answer before the build starts.

## Overview

The trade simulator (`documentation/trade-simulator/trade-simulator-prd.md`)
compares two players on **value** (season-total fantasy points),
**efficiency** (points per opportunity), **ROI** (based on the totals) and a
Monte Carlo **trade expectation**. Season totals mix up how well a player
scores with how often he played. A star who missed eight games looks worse
than a healthy, average starter.

This feature adds **points per game (PPG)** as a new metric in the value
comparison and uses it in the verdict.

## The inconsistency this fixes

The Monte Carlo is already on a per-game basis. `simulation-service/main.py`
sets `horizon_weeks = max(len(out.weekly_points), len(in.weekly_points))`
and draws that many games for **both** players. A 9-game player is resampled
out to 17 games. ROI uses raw totals instead, so the two halves of the page
can disagree:

| | Give up (17 GP, 255.0 pts) | Receive (9 GP, 171.0 pts) |
|---|---|---|
| Value | 255.0 | 171.0 |
| ROI (total) | | **−32.9%** |
| Monte Carlo expected swing | | **≈ +68 pts** (17 × the 4.0 PPG gap) |

The user sees "bad trade" and "good trade" on the same screen without any
explanation. PPG is the missing number that links them.

## Goals

- Show each player's PPG in the value comparison, with the number of games
  it's based on.
- Use PPG in the trade verdict so ROI and the simulation measure the same
  thing.
- Protect against tiny samples (a 2-game player averaging 25 PPG), in the
  ROI card and in the Monte Carlo section.

## Non-goals

- Forecasting availability or injury risk. Games played is shown, not
  modeled.
- Multi-player trades, projections and positional scarcity. These are still
  future work from the trade simulator PRD.

## Metric definition

| Field | Formula | Null when |
|---|---|---|
| `pointsPerGame` | `value / weeksPlayed` | `weeksPlayed === 0` |
| `ppgRoi` | `(ppgIn − ppgOut) / ppgOut × 100` | either side's `pointsPerGame` is null, `ppgOut <= 0`, or either side has `weeksPlayed < MIN_PPG_GAMES` |

- `weeksPlayed` is already `statRows.length` (regular-season rows,
  `week <= 18`). `player_stats` has one row per game the player appeared in,
  so bye weeks and missed games already drop out. No schema change is needed.
- `MIN_PPG_GAMES = 4` (default, see Q2). Below it, `pointsPerGame` is still
  returned and shown, but `ppgRoi` is null and the UI marks the sample as
  small.
- The data source is the existing `buildPlayerSide` in
  `backend/src/trade/trade.service.ts`. It already has `value` and
  `weeksPlayed`, so the change is one division.

## Routes

### Route A: show PPG only

Add a `PTS / GAME` row to the comparison table and leave ROI on totals.

- **Pros:** smallest change. Frontend plus one backend field.
- **Cons:** doesn't "factor in" PPG. The ROI and simulation disagreement
  stays. The user has to work out which number to trust.

### Route B: PPG row plus a per-game ROI next to the total ROI (recommended)

Add the `PTS / GAME` row, and add `ppgRoi` beside `roi`. The ROI card leads
with **per-game ROI** and shows season-total ROI as a secondary line. When
the two point in different directions, a one-line note explains the gap with
games played ("Receives more per game, played 8 fewer games").

- **Pros:** the headline ROI now matches the Monte Carlo basis. No existing
  field changes meaning (`roi` stays the total-based number, so nothing that
  reads it breaks). The totals and availability context stay visible. No
  arbitrary weights.
- **Cons:** two ROI numbers, so the UI has to say which one leads. Handled
  by the hierarchy above.

### Route C: blended "trade value" score

`tradeValue = w · roi + (1 − w) · ppgRoi`, or a PPG × expected-games value.

- **Pros:** one headline number.
- **Cons:** `w` (or the expected-games model) has no basis in data. We'd be
  making up a weight and putting it in front of users as a verdict. Blending
  also hides *why* a trade looks good. Revisit this if real projections or an
  availability model are built later.

**Decision: Route B.** The rest of this PRD assumes it.

## API contract changes

`POST simulate-trade` (frontend → NestJS). Additive only:

```jsonc
{
  "playerOut": { /* existing fields */ "pointsPerGame": 15.0 },   // number | null
  "playerIn":  { /* existing fields */ "pointsPerGame": 19.0 },   // number | null
  "roi": -32.9,          // unchanged: season-total basis
  "ppgRoi": 26.7,        // NEW: number | null
  "simulation": { ... }, // unchanged
  "error": "..."         // unchanged
}
```

The NestJS → Python contract is **unchanged**. `simulation-service` isn't
touched.

Type changes, which have to stay structurally identical (frontend PR
checklist):
- `backend/src/trade/trade.models.ts`: `TradePlayer.pointsPerGame: number | null`,
  `SimulateTradeResponse.ppgRoi: number | null`.
- `frontend/types/TradeTypes.ts`: the same two fields.
- `toTradePlayer()` in `trade.service.ts` has to copy `pointsPerGame`,
  because it lists fields one by one.

## Frontend changes

All in `frontend/components/TradeSimulator/index.tsx`. See
`trade-points-per-game-design-brief.md` for the visual spec.

1. A new comparison row, `PTS / GAME`, between `VALUE (season)` and
   `PTS / OPPORTUNITY`. It uses the existing `renderComparisonRow`, which
   already highlights the winner and handles nulls (`—`). The games count
   shows as secondary text in the cell ("17 GP"). This needs a small change
   to `renderComparisonRow` (an optional sub-label) instead of a second row.
   Don't highlight a winner on this row when either side is under
   `MIN_PPG_GAMES`.
2. ROI card: the headline is `ppgRoi`. The secondary line is total `roi`.
   Fallbacks:
   - `ppgRoi` null and `roi` non-null → headline falls back to total ROI,
     with a "small sample" or "no data" note.
   - Both null → the existing `—` state.
3. A divergence note when `sign(ppgRoi) !== sign(roi)`, worded from the
   games-played difference.
4. A small-sample note on the Monte Carlo card when either side has
   `weeksPlayed < MIN_PPG_GAMES`. The simulation still runs and renders as
   today. It resamples from that player's few games, so the win
   probability looks more certain than it is, and the note says so. It
   names the player and the games count. With 0 games it says that player
   is simulated as scoring 0. Frontend only: it reads `weeksPlayed`, which
   the response already has. The simulation service is unchanged.
5. Formatting helpers (`fmtSigned`, the ROI, divergence and small-sample copy builders)
   can move to `frontend/lib/tradeFormat.ts` so they can be unit tested in
   `frontend/tests/`.

The frontend needs `MIN_PPG_GAMES` for the small-sample tag. Mirror it in
`frontend/constants.ts`, following the existing pattern for duplicated
constants, or have the backend return a `lowSample` flag for each player.
Default: mirror the constant.

## Edge cases

| Case | `pointsPerGame` | `ppgRoi` | UI |
|---|---|---|---|
| Both ≥ 4 GP | number | number | Full state |
| One side 1–3 GP | number (flagged) | null | PPG shown with "small sample", ROI card falls back to total, Monte Carlo card shows the small-sample note |
| One side 0 GP | null | null | `—` plus the existing "not enough data" slot note, Monte Carlo card shows the 0-games note |
| `ppgOut <= 0` with ≥ 4 GP (e.g. DEF in some scoring) | 0 or negative | null | `—` with the same note pattern as today's zero-value ROI |
| K / DEF | number | number | PPG works for every position, unlike efficiency |

Apply the same `<= 0` guard to `roi` (`valueOut <= 0`) in the same change.
Today a negative `valueOut` gives a sign-flipped ROI. Call this out in the
PR.

## Build order

1. **Docs:** this PRD, the design brief, and updates to
   `backend/src/trade/CLAUDE.md` and
   `frontend/components/TradeSimulator/CLAUDE.md` (response shape and what
   to render).
2. **Backend:** `trade.models.ts`, then `trade.service.ts` (`pointsPerGame`
   in `buildPlayerSide`, `ppgRoi` in `simulateTrade`, `MIN_PPG_GAMES`
   constant, the `<= 0` guards), then `trade.service.test.ts`. No
   migration. No controller change.
3. **Frontend data layer:** `types/TradeTypes.ts`, `MIN_PPG_GAMES` in
   `constants.ts`, plus `lib/tradeFormat.ts` and its tests if the helpers are
   extracted.
4. **Frontend UI:** the PTS / GAME row, the ROI card hierarchy, the
   divergence note and the Monte Carlo small-sample note. Add a component test in `components/TradeSimulator/`
   (none exists yet).
5. **End-to-end check** (below).

Steps 2 and 3–4 can be separate PRs. The backend change is additive, so the
current frontend keeps working against it.

## Verification

- **Backend unit tests** (`trade.service.test.ts`, with
  `createMockPrismaService()` and `dec()`):
  - 17 GP / 255 pts → `pointsPerGame: 15`.
  - 0 GP → `pointsPerGame: null`, `ppgRoi: null`.
  - 3 GP on one side → `pointsPerGame` set, `ppgRoi: null`.
  - The 17 GP / 255 vs 9 GP / 171 pair → `roi ≈ −32.9`, `ppgRoi ≈ 26.7`.
  - `ppgOut <= 0` and `valueOut <= 0` → null.
- **curl:** `POST simulate-trade` with a healthy full-season player and one
  who missed time, from the dev DB. Check that `ppgRoi` and
  `simulation.expectedDelta` have the same sign in the usual case.
- **Frontend:** `npm run lint` and `npm run test:run`. A component test
  covers the full, small-sample, zero-games, divergence and
  simulation-unavailable states. Check that the Monte Carlo small-sample note
  shows in the small-sample and zero-games states and not in the full state. Walk through the golden path and an injured
  star in the browser.

## Open questions

1. **Which ROI leads the card?** Default: per-game (it matches the Monte
   Carlo). The alternative is to keep total ROI as the headline and add
   per-game as secondary. That's safer for existing users but leaves the
   disagreement as the first thing they see.
2. **`MIN_PPG_GAMES`:** default 4 (about a quarter of a season). 3 would
   cover more mid-season pickups. 6 would be stricter.
3. **Games-played column:** fold it into the PPG cell ("17 GP", the default)
   or give it its own `GAMES` row?
4. **Fix the negative `valueOut` ROI bug in this change or separately?**
   Default: this change, since it's the same guard.
