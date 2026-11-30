# Design brief: Compact insights rail

Use the existing Trips Left design system and existing components. This brief
covers only what's new or changed; don't restyle anything else.

## What it is

The Lineup Insights rail collapses each verdict to its score and name so the whole rail stays in view while the roster scrolls. One explanation is open at a time.

## Placement

View lineup, right column, under `LINEUP INSIGHTS`. The scoring footnote moves inside the panel as `How points are scored`.

## Content

| Element | Example |
|---|---|
| Collapsed row | BEST PLAYER, 192.0, Derrick Henry, + |
| Open row | DARK HORSE, 45.1, Matthew Stafford, −, explanation, bar, rank line |
| Disclosure | How points are scored + |

## States to design

1. **Full data:** dark horse open, others closed.
2. **Empty:** tag and empty copy, neutral card, no toggle.
3. **Loading:** collapsed rows with skeletons. The open section keeps its body open with placeholder lines sized roughly to its real copy, so a reload doesn't change which card is expanded. On first load, before the user has chosen, show dark horse open. If the scoring disclosure is open, no card body is open.
4. **Error:** existing error card and retry, disclosure below.
5. **Partial / under threshold:** no dark horse, so best player is open.

## Rules

- Yellow is Best Player only, magenta Worst Player only, cyan Dark Horse.
- Empty states are never alert-styled.
- Scores use Orbitron. No height animation.

## Sample data (illustrative, not real)

| Verdict | Name | Value |
|---|---|---|
| Best | Derrick Henry | 192.0 |
| Worst | Zach Sudfeld | 0.0 |
| Dark horse | Matthew Stafford | 45.1 (cutoff 31.4, #10 of 70, 87th percentile) |
