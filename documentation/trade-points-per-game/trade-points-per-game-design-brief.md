# Design brief: Trade Simulator points per game

Use the existing Trips Left design system and existing components. This brief
covers only what's new or changed on the Trade Simulator results. Don't
restyle anything else.

## What it is

The trade results now show each player's **points per game** next to their
season total, and the ROI card leads with a **per-game ROI**. A player who
missed games is no longer penalized for it in the headline. The season-total
ROI and games played stay visible so the user can see the availability
trade-off.

## Placement

1. **Value Comparison table:** a new row, `PTS / GAME`, between
   `VALUE (2026)` and `PTS / OPPORTUNITY`. Each cell shows the PPG numeral
   with a muted games count under it: `17 GP`.
2. **ROI card:** the label changes to `RETURN PER GAME`. The headline numeral
   is per-game ROI. A new muted secondary line goes under it:
   `Season total: −32.9%`.
3. **Divergence note** (ROI card, under the existing note, only when per-game
   and season-total ROI point in opposite directions): one line, for example
   *"Player B scores more per game but played 8 fewer games."*
4. **Small-sample note** (Trade Expectation · Monte Carlo card, under the
   percentile tiles, only when either player has fewer than 4 games): one
   muted line. The expected swing, win probability and percentiles still
   show as they do today.

## Content

| Element | Example |
|---|---|
| PTS / GAME cell | `19.0` with `9 GP` under it |
| ROI headline | `+26.7%` |
| ROI secondary | `Season total: −32.9%` |
| ROI note | "Per game, trading Player A for Player B returns +26.7% on the value given up, based on 2026 production." |
| Divergence note | "Player B scores more per game but played 8 fewer games." |
| Small-sample tag (in the PPG cell) | `3 GP · small sample` |
| Monte Carlo small-sample note | "Based on only 3 games for Player B, so treat this as a rough estimate." |
| Monte Carlo 0-games note | "Player B has no games this season and is simulated as scoring 0." |

## States to design

1. **Full data:** both players ≥ 4 GP. Every element shows. The higher PPG
   uses the existing winner highlight.
2. **Empty:** no players picked, or only one. Unchanged. The results area
   isn't shown.
3. **Loading:** unchanged ("Simulating trade…").
4. **Error:** unchanged error banner.
5. **Partial / under threshold:**
   - One player has 1–3 games: PPG still shows, with `small sample` in the
     muted sub-label. No winner highlight on the row. The ROI card falls back
     to the season-total ROI as the headline, labeled `RETURN ON VALUE GIVEN UP`
     as today, with the note "Per-game ROI needs at least 4 games on both
     sides." The Monte Carlo card shows the small-sample note.
   - One player has 0 games: PPG cell shows `—`. The existing "not enough
     data" note on that slot stays. The Monte Carlo card shows the 0-games
     note.
   - Simulation unavailable: unchanged notice. The PPG row and ROI card
     still render. No small-sample note, since there's no simulation to
     qualify.
6. **Hidden for:** none. PPG applies to every position, including K and DEF.
   PTS / OPPORTUNITY already shows `—` for them.

## Rules

- Positive ROI uses the existing positive treatment. Negative ROI uses the
  existing negative treatment. **No magenta** for a low PPG, a negative
  season-total line or the small-sample tag. Magenta stays reserved for
  worst player and drop actions.
- The divergence note, the small-sample tag and the Monte Carlo
  small-sample note are neutral muted text, not warnings.
- PPG numerals are Orbitron at weight 500 and right-aligned in the cell like
  the other rows. Show one decimal.
- The games count is always visible. Never show PPG without it.

## Sample data (illustrative, not real)

| Example | Give up | Receive | Per-game ROI | Season-total ROI |
|---|---|---|---|---|
| Injured star (divergence) | 255.0 pts · 17 GP · 15.0 PPG | 171.0 pts · 9 GP · 19.0 PPG | +26.7% | −32.9% |
| Both healthy (agree) | 204.0 pts · 17 GP · 12.0 PPG | 238.0 pts · 17 GP · 14.0 PPG | +16.7% | +16.7% |
| Small sample | 204.0 pts · 17 GP · 12.0 PPG | 66.0 pts · 3 GP · 22.0 PPG | — (falls back) | −67.6% headline |
| No games | 204.0 pts · 17 GP · 12.0 PPG | 0.0 · 0 GP · — | — | −100.0% headline |
