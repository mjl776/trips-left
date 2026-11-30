# Design brief: Weather Splits section on the player profile card

Use the existing Trips Left design system and the existing player profile
card. This brief adds one section to that card; don't restyle anything else.

## What it is

When a user clicks a player in their lineup, the player profile card opens.
Add a **Weather Splits** section that shows how the player performs in
extreme heat and cold compared with their usual games. The data covers all
regular-season games from 2020 onward.

## Placement

A new section below **ADVANCED METRIC RANKS**, using the same section header
style.

Header: `WEATHER SPLITS · 2020–2026`

## Content

One row per condition, in this order:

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

## Rules

- Percentile bars and numbers stay **cyan, however low**. Magenta is reserved
  for the worst player and drop actions, never for low scores.
- Negative changes use a minus sign, not a warning color.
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
