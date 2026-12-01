# Design brief: Weather Splits section on the player profile card

Use the existing Trips Left design system and the existing player profile
card. This brief adds one section to that card; don't restyle anything else.

## What it is

When a user clicks a player in their lineup, the player profile card opens.
Add a **Weather Splits** section that shows how the player performs in
extreme heat and cold compared with their usual games. The data covers the
player's whole career: every regular-season game from their first season
(2005 at the earliest) to the latest season.

## Placement

A new section below **ADVANCED METRIC RANKS**, using the same section header
style.

Header: `WEATHER SPLITS · <first season>–<latest season>`, different for
each player. Illustrative: a veteran QB who debuted in 2009 reads
`WEATHER SPLITS · 2009–2026`; a 2025 rookie reads `WEATHER SPLITS · 2025–2026`.
While loading, on error, and when the player has no splits, the years aren't
known yet, so the header reads just `WEATHER SPLITS` (no dot, no years).

## Content

**Shipped layout ("Extremes first"):** Hot and Cold side by side as two
equal panels (name, temperature and games, percentile with a cyan bar, then
yards and EPA with "vs baseline" deltas; one FG% stat for kickers). Below
them, a baseline box with the Normal and Indoor rows (averages only), then
the footnote "Baseline is Normal and Indoor combined. A higher percentile
means he holds up better than other <position>s." ("kickers" for K). The
panels stay side by side down to a 375px screen.

The conditions, in this order:

1. **Hot** (85°F or above at kickoff)
2. **Cold** (32°F or below)
3. **Normal** (33–84°F)
4. **Indoor** (dome or closed roof)

Columns for QB, RB, WR and TE:

| Column | Example |
|---|---|
| Condition | Cold |
| Games | 6 games |
| Yards per game | 84.2 |
| EPA per game | 3.1 |
| vs baseline | +12.4 yds · +1.8 EPA |
| Percentile | 81st (Hot and Cold rows only) |

"Baseline" is the player's average across Normal and Indoor games combined.
The percentile ranks how much the player gains (or drops) in that condition
compared with others at the same position. A high percentile means they hold
up well.

**Kickers** use a different column set:

| Column | Example |
|---|---|
| Games | 4 games |
| FG% (attempts) | 87.5% (8 att.) |
| vs baseline | +2.1 pts |
| Percentile | 64th (Hot and Cold rows only) |

Normal and Indoor rows show their averages but **no percentile and no
baseline comparison**, because they are the baseline.

## States to design

1. **Full data:** a player with enough Hot and Cold games to rank.
2. **Under the minimum:** fewer than 3 games in a condition. Show the
   averages and replace the percentile with "2 games, not enough to rank".
3. **No games in a condition:** the row reads "No games".
4. **Loading:** a skeleton for this section only. The rest of the card is
   already showing.
5. **Error:** an inline error card inside this section only. The rest of the
   card still works.
6. **Team defense (DEF):** the section is hidden entirely.
7. **No baseline games:** show the averages, but no deltas and no
   percentile; the percentile slot reads "No baseline games to compare".
8. **Kicker with games but no attempts in a condition:** the game count and
   "No attempts", no percentile.
9. **No splits at all for the player** (e.g. no regular-season games yet):
   one neutral muted card, "No weather splits for this player yet." Header
   without years.
10. **Loading** uses static blocks with no shimmer, and the **error** card
    has a "Try again" button that reloads only this section.

## Rules

- Percentile bars and numbers stay **cyan, however low**. Magenta is reserved
  for the worst player and drop actions, never for low scores.
- Negative changes use a true minus sign (−), not a warning color; positive
  values and deltas get a +. Values show one decimal.
- The percentile shown is the change in EPA per game (FG% points for
  kickers). Yards for RB, WR and TE are rushing + receiving; for QB,
  passing + rushing.
- Empty and under-the-minimum states are neutral and muted, never
  alert-styled.
- Ranks and percentiles use the same numeral style as the existing ranks on
  the card.

## Sample players (illustrative numbers, not real stats)

| Player type | Hot | Cold | Normal | Indoor |
|---|---|---|---|---|
| QB, cold-weather team | 2 games (not enough to rank) | 7 games · 241 yds · +3.2 EPA · vs baseline −18 yds / −0.9 EPA · 22nd | 31 games · 259 yds · +4.1 EPA | 9 games · 262 yds · +4.0 EPA |
| WR, dome team | No games | 3 games · 61 yds · +1.4 EPA · vs baseline +4 yds / +0.3 EPA · 68th | 14 games · 58 yds · +1.1 EPA | 28 games · 57 yds · +1.1 EPA |
| Kicker | 4 games · 75.0% (8 att.) · −9.3 pts · 18th | 5 games · 90.0% (10 att.) · +5.7 pts · 77th | 48 games · 84.3% | 22 games · 84.3% |
