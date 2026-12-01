# Weather Splits — PRD

> Status: **decisions complete, ready for review.** Every open question has
> been decided; see *Decisions* for the record.

## Overview

Fantasy managers have no easy way to tell whether a player holds up in bad
weather. This feature tags every NFL game with its kickoff weather, then
gives each offensive player a per-game average and a position percentile in
each weather condition. The percentile later becomes a 0–100 weather score.

## Goals

- Tag every regular-season game with a weather condition based on kickoff
  temperature.
- For each QB, RB, WR, TE and K, compute per-game averages in each condition:
  yards and EPA (FG% for kickers).
- Rank each player against their position in each condition as a percentile.
- Store the results so they can be read without recomputing them on each
  request.

## Non-goals (MVP)

- **Rain, snow and extreme wind conditions.** These are V2 follow-ups (see
  *V2 follow-ups*). Kickoff labels catch only ~14 rain and ~2 snow games a
  season, which is too few and too unreliable for the MVP.
- **Humidity, heat index and wind chill.**
- **The 0–100 weather score.** The MVP stores percentiles, and the score is
  a later feature built on them.
- **Forecasts for upcoming games** ("this player in Sunday's conditions").
- **Team defense (DEF).**

## Condition definitions (MVP)

Based on the `temp` field in nflverse `load_schedules()`. That field is the
NFL gamebook's single reading near kickoff, in whole °F. When the schedule's
`temp` is blank, it is read from the same game's play-by-play `weather` text
instead (see *Temperature fallback*).

| Condition | Rule |
|---|---|
| **Extremely hot** | `temp >= 85` |
| **Extremely cold** | `temp <= 32` |
| **Normal** | `33 <= temp <= 84` |
| **Indoor** | `roof in (dome, closed)`, where temp is always blank. Its own condition: the weather-free baseline (decided, Q1) |
| Unknown | outdoor game with no temperature in either the schedule or the play-by-play text. Excluded from every split. 3 games in 2020–2025 |

## Data reality (read before implementing)

Checked against nflverse for 2015–2025 regular seasons:

| Group | Games (11 seasons) | Per season |
|---|---|---|
| Normal | 1,683 | ~153 |
| Indoor | 821 | ~75 |
| Unknown (blank temp) | 175 | ~16 — about half of 2022 is blank |
| Extremely cold | 109 | ~10 |
| Extremely hot | 107 | ~10 |

What follows from this:

- **Small samples.** League-wide there are only ~10 hot and ~10 cold games a
  season, so a single player gets 0–3 per year. Splits only mean something
  when they cover several seasons.
- **`player_stats` has no team or game for each row.** It is keyed by
  `(player_id, season, week)`. `players.team` holds only the player's
  *current* team, so joining on it puts a player traded midseason into the
  wrong game's weather. nflverse `load_player_stats` does return each week's
  `team`. The ingestion needs to store it (see *Data model*).
- **Season window: each player's career (decided, Q3, revised).** Splits
  pool every regular-season game from the player's first matched season to
  the latest season ingested, one split per player and condition. Seasons
  are pulled from `WEATHER_SEASON_FROM = 2005`, which covers every active
  offensive player (the earliest debut is 2005). `season_from` is per
  player; `season_to` is the latest season, shared. This replaced a fixed
  2020 start, which cut off most of a long career (e.g. a QB who debuted in
  2009 lost 149 games).
- **Relocated franchises.** nflverse schedules use the code a team had that
  season (`OAK` through 2019, `SD` through 2016, `STL` through 2015), but
  player and team stats always use the current code (`LV`, `LAC`, `LA`).
  `TEAM_ID_FIXES` maps the old codes to the current Sleeper codes
  (`OAK→LV`, `SD→LAC`, `STL→LAR`, plus `LA→LAR`) at ingest, so old games
  are stored under the current code. Checked against nflverse: with the
  fix, all 86,525 QB/RB/WR/TE/K player-weeks in 2005–2019 match a game;
  without it, 6,897 don't.
- **What 2020–2025 gives you** (the figures below predate the 2005
  backfill) (regular season, checked against nflverse):

  | Condition | Games |
  |---|---|
  | Normal | 841 |
  | Indoor | 521 |
  | Unknown (blank temp, mostly 2022) | 152 |
  | Extremely cold | 59 |
  | Extremely hot | 42 |

  Per player, counting only QB/RB/WR/TE/K with 16+ games in the window (763
  players):

  | Condition | Players with ≥1 game | ≥3 games | ≥5 games | Median games |
  |---|---|---|---|---|
  | Hot | 414 | 110 | 33 | 2 |
  | Cold | 510 | 183 | 64 | 2 |
  | Indoor | 763 | 720 | 634 | 11 |

  At a 3-game minimum, only ~110 players get a hot percentile and ~183 get a
  cold one. These counts are from the schedule temperature alone.
- **After the play-by-play fallback** (see *Temperature fallback*), checked
  against nflverse:

  | Condition | Games | Players with ≥3 games | ≥5 games |
  |---|---|---|---|
  | Normal | 979 | — | — |
  | Indoor | 521 | 720 | 634 |
  | Extremely cold | 60 | 186 | 66 |
  | Extremely hot | 52 | 153 | 47 |
  | Unknown | 3 | — | — |

  Most of the filled games were Normal, but Hot gains 10 games and about 43
  more players reach the 3-game minimum (110 → 153).
- **The 152 blank temps are a schedule-file gap, not missing data.** By
  season: 2021: 11, 2022: 91, 2023: 41, 2024: 5, 2025: 4. The play-by-play
  `weather` text has a temperature for 149 of them. It comes from the same
  NFL game record, so it is no less reliable than the schedule `temp`. Only
  3 games have no temperature anywhere: `2023_02_NYJ_DAL` (AT&T Stadium),
  `2023_03_DAL_ARI` (State Farm Stadium, text reads "N/A Indoors") and
  `2025_11_WAS_MIA` (Hard Rock Stadium). The first two have retractable
  roofs, so they were probably played with the roof closed.
- **The per-week team join works.** Joining nflverse `load_player_stats` to
  schedules on `season + week + team` matched all 38,171 player-week rows in
  2020–2025, so the `player_stats.team` column below is all that's needed.
- **Indoor games cluster on dome teams.** Players on dome or closed-roof
  teams (e.g. DET, MIN, ATL, LV, NO, ARI, HOU, IND, DAL, LAR/LAC) play about
  half their games indoors. Players on outdoor teams get only a few indoor
  road games a season, so their Indoor split is thin.
- **Kicker EPA is not in `player_stats`.** Only passing, rushing and
  receiving EPA are stored, so kickers are measured on FG% instead (see
  *Metrics*).

## Metrics

Per player, per condition. "Game" means a week with a `player_stats` row.

| Position | Yards per game | EPA per game |
|---|---|---|
| QB | `pass_yd + rush_yd` (decided, Q4/Q9) | `passing_epa + rushing_epa` |
| RB | `rush_yd + rec_yd` | `rushing_epa + receiving_epa` |
| WR | `rush_yd + rec_yd` (decided, Q11) | `rushing_epa + receiving_epa` |
| TE | `rush_yd + rec_yd` (decided, Q11) | `rushing_epa + receiving_epa` |
| K | **FG%** only | n/a |

A "game" is a regular-season week with a `player_stats` row. nflverse writes
a row only when the player recorded a stat, so a week on the field with no
stat is not counted. Counting snaps instead would need a separate nflverse
snap-counts ingestion; not in the MVP.

Kickers (decided, Q5/Q10):
- **FG%** = total FGs made (sum of `fg_made_*` tiers) ÷ total FG attempts
  (`made + fg_miss`), pooled across all of the player's games in that
  condition. It is not an average of per-game percentages, so games with no
  attempts don't distort it.
- FG% gets its own baseline, delta and percentile, the same way yards and
  EPA do.
- **FG% replaces FGs made per game.** FGs made per game mostly reflects how
  many chances the offense creates, not the kicker.
- **Extra points are not included.**
- FG attempts are stored next to FG%, so the UI can show the sample (e.g.
  "4 attempts"). With a 3-game minimum, a kicker's hot or cold FG% may rest
  on only a handful of kicks. If that proves too noisy, add a minimum
  attempts rule alongside `MIN_WEATHER_GAMES`.

### Percentiles

Computed within each **position × condition**, among players who meet the
minimum number of games: **3 (decided, Q6)**. Players below the minimum get
a `null` percentile, not a 0. Their averages and `games` count are still
stored, so the UI can show "2 games, not enough to rank".

The minimum is a single named setting (`MIN_WEATHER_GAMES`, default 3) read
by the splits step, not a number repeated in code. Raising it later only
means changing the setting and rerunning the splits step; no schema change
or backfill is needed.

**What the percentile measures: the change from the player's own baseline
(decided, Q2).** Ranking raw averages would mostly measure overall talent
(an elite WR ranks high in every condition). Ranking the change measures how
much weather affects the player, which is what the weather score is meant
to show.

- **Baseline** = the player's per-game average across all **Normal +
  Indoor** games in the window, i.e. every game without extreme weather.
  Unknown (blank-temp) games are left out of both the baseline and the
  conditions.
- **Delta** = condition average − baseline average, computed separately for
  yards and EPA. For kickers it is condition FG% − baseline FG%.
- **Percentile** = the delta ranked within **position × condition**. A high
  percentile means the player gains the most (or drops the least) in that
  condition compared with the rest of their position.
- **Percentiles are computed for Hot and Cold only.** Normal and Indoor
  make up the baseline, so their deltas are close to zero by construction.
  Their raw averages are still stored and shown.
- **Absolute delta, not percent change.** EPA is often negative or near
  zero, so a percent change would be meaningless or explode. Yards use the
  same rule for consistency. Known trade-off: high-volume players have more
  room to swing in raw yards than low-volume ones. Revisit if the
  percentiles look volume-biased.
- A player needs 3+ games in the condition (`MIN_WEATHER_GAMES`) to get a
  percentile. The baseline has no separate minimum because nearly every
  qualifying player has many baseline games (median 11 indoor games alone).

## Data model

**Decision: a new table, not columns on an existing one.** The splits are at
a different grain (player × condition × season window) from `player_stats`
(player × week) and `players` (one row per player). They are derived data
that gets fully recomputed, so keeping them separate means a recompute never
touches source rows. Adding them to `players` would take at least 12 columns
per condition window, plus more each time a condition is added.

Proposed (Prisma names, snake_case `@map`s as usual):

1. **`game_weather`**, one row per game
   - `game_id` (nflverse, PK), `season`, `week`, `home_team`, `away_team`
   - `roof`, `temp`, `wind`
   - `condition` (`hot | cold | normal | indoor | unknown`)
   - `temp_source` (`schedule | pbp_text`; V2 adds `open_meteo`), so filled
     values can be told apart
   - V2: `humidity`, `precip_mm`, `snowfall_cm`, `wind_gust_mph`, plus
     rain / snow / wind tags
2. **`player_stats.team`**, a new nullable column filled by `pull_stats.py`
   from nflverse's per-week `team`. It joins to `game_weather` on
   `season + week + team in (home_team, away_team)`.
3. **`player_weather_splits`**, one row per player × condition × window
   - `player_id` (FK → `players`), `condition`, `season_from`, `season_to`
   - `games`, `avg_yards`, `avg_epa`, `fg_attempts`, `fg_pct`
   - `baseline_games`, `baseline_avg_yards`, `baseline_avg_epa`,
     `baseline_fg_pct` (repeated on each row, so one row has everything
     needed to display it)
   - `delta_yards`, `delta_epa`, `delta_fg_pct`
   - `yards_delta_pct`, `epa_delta_pct`, `fg_pct_delta_pct` (null for Normal
     and Indoor rows, and for rows under `MIN_WEATHER_GAMES`)
   - Yards and EPA columns are null for kickers, and FG columns are null for
     everyone else.
   - `computed_at`
   - unique on `(player_id, condition, season_from, season_to)`

## Architecture

**Decision: no new service for the MVP.** Everything is batch work: game
weather changes once per game, and the splits change once per week.
Following the existing pattern:

- **`backend/ingestions/pull_weather.py`** (new, Python, reuses
  `nflreadpy`). It loads schedules, labels each game's condition and upserts
  `game_weather`. When an outdoor game's schedule `temp` is blank, it reads
  the temperature from that game's play-by-play `weather` text (MVP, no
  external API). V2 adds an Open-Meteo call for rain, snow and gusts.
  Open-Meteo is free and needs no API key, so that is an HTTP call from the
  same script.
- **Computing the splits.** `backend/scripts/computeWeatherSplits.ts`
  (TypeScript, run with `tsx` like `syncPlayers.ts`) writes
  `player_weather_splits` after `pull_weather.py`. The math is a pure
  function in `backend/src/weather/weather-splits.compute.ts`, so its rules
  are covered by Jest tests. It runs after each week's `pull_stats.py`, then
  flushes the stats cache the same way `pull_stats.py` does. Nothing is
  computed per request: the API only reads the stored rows.
- **`backend/src/weather/`** (new NestJS module, four-file pattern). It only
  reads, with routes like `GET player-weather-splits?playerId=`.
- **Frontend:** a new section in the existing player profile,
  `IndividualPlayerCardOverlay`, which opens when a user clicks a player in
  a lineup (decided, Q7). See *UI* below.

When a separate service would be worth it: live forecast polling for
upcoming games on a schedule, or heavy modeling (for example, adjusting for
opponent or game script). The `simulation-service/` precedent applies then.
Neither is in the MVP.

## UI

Weather splits get their own section in
`frontend/components/IndividualPlayerCardOverlay/`, below **ADVANCED METRIC
RANKS**. No new page or route.

- **Header:** `WEATHER SPLITS · <seasonFrom>–<seasonTo>` from the response,
  i.e. the player's own career window. The card's `season` prop drives the
  rest of the card, but splits always cover the whole window, so the header
  says so. Loading, error and no-splits states show `WEATHER SPLITS` with no
  years rather than guessing the window.
- **Layout (shipped: "Extremes first", layout B):** Hot and Cold panels side
  by side (percentile, yards and EPA with deltas; FG% for K), then a
  Normal + Indoor baseline box with averages only. See the design brief.
  The data per condition is:

  | Column | QB / RB / WR / TE | K |
  |---|---|---|
  | Games | `games` | `games` |
  | Yards per game | `avg_yards` | — |
  | EPA per game | `avg_epa` | — |
  | FG% (attempts) | — | `fg_pct` (`fg_attempts`) |
  | vs baseline | `delta_yards` / `delta_epa` | `delta_fg_pct` |
  | Percentile | Hot and Cold only | Hot and Cold only |

- **Fetching:** a new lib function (`frontend/lib/weatherSplits.ts`) calls
  `GET /player-weather-splits?playerId=`. It loads on its own, separately
  from `view-player`, so a slow or failed splits request never blocks the
  rest of the card.
- **States** (follow the existing overlay patterns, neutral muted cards,
  never magenta):
  - Loading: a skeleton for the section.
  - Under the minimum: show the averages with "N games, not enough to rank"
    in place of the percentile.
  - No games in a condition: the row shows "No games".
  - Error: an inline error card in the section, the rest of the card still
    shows.
  - DEF: the section is hidden (DEF is out of scope).
- **Colors:** percentile bars and numbers stay cyan however low they are,
  per the frontend `CLAUDE.md` rule. A negative delta is shown with a minus
  sign, not with magenta.
- Shared response types go in `frontend/types/PlayerTypes.ts` and must
  match the new `backend/src/weather/weather.models.ts`.

## Phasing

| Phase | Scope |
|---|---|
| **MVP (V1)** | nflverse schedule temp, with play-by-play text as fallback → hot / cold / normal / indoor · splits table · percentiles · read API · player profile section |
| **V2** | Open-Meteo pull · rain, snow and extreme wind conditions (see *V2 follow-ups*) |
| **V3: score** | Turn percentiles into a 0–100 weather score |
| Later | Forecast-driven view for upcoming games |

## Temperature fallback (MVP)

When an outdoor game's schedule `temp` is blank, take it from the same
game's play-by-play `weather` text.

- **Source:** nflverse `load_pbp()`, one `weather` value per `game_id`, for
  example `"Sunny Temp: 58° F, Humidity: 50%, Wind: WSW 10 mph"`.
- **Parsing:** extract the number after `Temp:`. If the text has no number
  (e.g. `"N/A Indoors Temp: Humidity: Wind: mph"`) or is null, the game
  stays `unknown`. Fill `wind` from the same text when the schedule's is
  also blank.
- **Only fills blanks.** A schedule `temp` is never overwritten.
- **Labeling:** filled rows get `temp_source = pbp_text` and the same
  hot / cold / normal rules as every other game.
- **Why not Open-Meteo for this:** the text comes from the same NFL gamebook
  as the schedule `temp`. It covers 149 of the 152 gaps, with no external
  API, stadium coordinates or accuracy check needed. Open-Meteo is saved for
  V2, where it adds data nflverse doesn't have.
- **Remaining 3 unknown games** are left out of every split. Two are at
  retractable-roof stadiums; reclassifying them as Indoor is possible but
  not needed for the MVP.

## V2 follow-ups

### Open-Meteo pull

Hourly historical weather at each stadium's coordinates over the whole game
window (kickoff to kickoff + 3h), for every outdoor game. This gives
measured rain, snow and wind instead of kickoff labels. Needs a small
stadium coordinates table (latitude, longitude, time zone) keyed by
nflverse `stadium_id`, including international venues. nflverse `gameday` +
`gametime` are US Eastern and must be converted to local time or UTC. New
`game_weather` columns: `humidity`, `precip_mm`, `snowfall_cm`,
`wind_gust_mph`. It can also fill the 3 games still missing a temperature.

### New conditions: rain, snow and extreme wind

These are **tags that sit alongside** the temperature condition, not
replacements for it. A game can be both "cold" and "snow", or "normal" and
"windy". Each tag gets the same splits, deltas and percentiles as Hot and
Cold, measured against the same Normal + Indoor baseline. Indoor games never
get a tag.

| Condition | Draft rule (to confirm in V2) | Today's sample (2020–2025, nflverse kickoff data) |
|---|---|---|
| **Rain** | precipitation > 0 during the game window, snowfall = 0 | ~14 games a season from kickoff labels; Open-Meteo will likely find more |
| **Snow** | snowfall > 0 during the game window | ~2 games a season; expect most players to stay under the 3-game minimum |
| **Extreme wind** | sustained wind ≥ 15 mph (threshold to confirm) | 114 games at ≥ 15 mph, 27 at ≥ 20 mph, out of 942 outdoor games with a wind reading |

Notes for V2:
- **Wind data already exists.** nflverse `wind` (mph at kickoff) is
  already loaded with schedules, so extreme wind could ship before the full
  Open-Meteo pull if needed. Gusts need Open-Meteo.
- **The baseline should exclude tagged games.** Once rain, snow and wind
  exist, a rainy 60°F game should leave the Normal baseline. Otherwise
  weather leaks into the baseline it's being compared against.
- **Snow will be thin.** Plan to show the split with its game count and
  "not enough to rank" for most players rather than dropping it.
- **Wind matters most for passing and kicking**, so it is likely the most
  useful V2 condition for QBs, WRs, TEs and kickers.

## Decisions (formerly open questions)

1. ~~**Indoor games**~~ **Decided:** Indoor is its own condition and serves
   as the weather-free baseline.
2. ~~**What the percentile measures**~~ **Decided:** the change from each
   player's own baseline (Normal + Indoor games), as an absolute delta,
   ranked within position for Hot and Cold. See *Percentiles*.
3. ~~**Season window**~~ **Decided (revised 2026-11-30):** each player's
   career, pooled, from their first season (2005 at the earliest) to the
   latest ingested season. Originally 2020 onward. Backfilled once with
   `pull_stats.py` and `pull_weather.py` for 2005–2019. Every season counts
   equally; weighting recent seasons is a possible follow-up.
4. ~~**QB yards**~~ **Decided:** passing + rushing yards in the MVP
   (changed from passing only, see Q9).
5. ~~**Kickers**~~ **Decided:** FG% only. Extra points are not included
   (see Q10).
6. ~~**Minimum games**~~ **Decided:** 3 games per condition, set by
   `MIN_WEATHER_GAMES`. It will be raised if 3-game percentiles turn out
   too noisy.
7. ~~**Where it appears in the UI**~~ **Decided:** a new section in the
   player profile (`IndividualPlayerCardOverlay`) that opens from a lineup.
   See *UI*.
8. ~~**Postseason games**~~ **Decided:** regular season only (nflverse
   `game_type = REG`, `week <= 18`), since fantasy is played only in the
   regular season. This matches the rest of the app. Fantasy playoff weeks
   (usually weeks 15–17) are regular-season NFL games, so late-season cold
   games are still counted.
9. ~~**QB EPA**~~ **Decided:** QB EPA stays `passing_epa + rushing_epa`,
   and QB yards now include rushing (`pass_yd + rush_yd`) to match. Both
   columns are already in `player_stats`.
10. ~~**Kicker metrics**~~ **Decided:** FG% replaces FGs made per game.
11. ~~**WR/TE yards and EPA**~~ **Decided:** WRs and TEs count rushing +
    receiving, like RBs, so every non-QB position is measured on scrimmage
    production (changed from receiving only).
12. ~~**Which percentile the UI shows**~~ **Decided:** the EPA-change
    percentile (`epa_delta_pct`) for QB/RB/WR/TE and the FG%-change
    percentile for K. The yards percentile is stored but not shown.

## Build order

Each step is its own reviewable PR, in this order:

1. **Schema migration.** Add `player_stats.team` (nullable), plus the
   `game_weather` and `player_weather_splits` tables. Nothing reads them
   yet.
2. **Store each week's team in `pull_stats.py`.** Map nflverse's per-week
   `team` (applying `TEAM_ID_FIXES`, e.g. `LA → LAR`) into
   `player_stats.team`.
3. **Backfill 2020–2023** player stats and teams, and rerun 2024 onward so
   their `team` is filled. This uses the separate database script.
4. **`backend/ingestions/pull_weather.py`.** Load regular-season schedules,
   label each game's condition and upsert `game_weather`. Supports
   `--seasons`, `--week` and `--dry-run` like `pull_stats.py`.
5. **Temperature fallback.** In `pull_weather.py`, fill blank schedule
   temps from the play-by-play `weather` text, with
   `temp_source = pbp_text`.
6. **Splits step** (`scripts/computeWeatherSplits.ts`). Compute baselines, averages, deltas and percentiles
   into `player_weather_splits` using `MIN_WEATHER_GAMES`, then flush the
   stats cache. It runs after each weekly `pull_stats.py`. Each run rebuilds
   the table from scratch, so running it twice gives the same result.
7. **`backend/src/weather/` module.** Read-only `GET player-weather-splits`,
   with unit tests and a route doc in the backend `CLAUDE.md`.
8. **Frontend data layer.** Add `frontend/lib/weatherSplits.ts` and the
   shared types in `frontend/types/PlayerTypes.ts`.
9. **Frontend UI.** Add the Weather Splits section to
   `IndividualPlayerCardOverlay`, with component tests for every state.
10. **V2.** Open-Meteo pull for every outdoor game, then rain, snow and
    extreme wind (see *V2 follow-ups*).

## Verification plan

- **Game labels.** With the schedule temp alone, `game_weather` counts for
  the 2020–2025 regular season match the nflverse check in *Data reality*:
  normal 841, indoor 521, unknown 152, cold 59, hot 42.
- **Temperature fallback.**
  - Unknown drops from 152 to 3 (`2023_02_NYJ_DAL`, `2023_03_DAL_ARI`,
    `2025_11_WAS_MIA`), with 149 rows marked `temp_source = pbp_text`.
  - No game that had a schedule `temp` changes.
  - Spot-check 2–3 filled 2022 games: the stored temp matches the number in
    that game's play-by-play `weather` text.
  - Final counts match *Data reality*: normal 979, indoor 521, cold 60,
    hot 52, unknown 3.
- **Team join.** Every 2020+ `player_stats` row for QB/RB/WR/TE/K has a
  `team` and matches exactly one `game_weather` row. The nflverse check
  matched 38,171 of 38,171 rows, so the target is 0 unmatched.
- **Hand check.** For 2–3 players (one QB, one WR, one K), compute one
  condition's average, baseline and delta by hand from `player_stats` and
  compare to their `player_weather_splits` rows. Include one known game,
  e.g. `2023_17_ATL_CHI` (Light Snow, 32°F → cold).
- **Percentile rules.**
  - Rows under 3 games have a null percentile but still have averages.
  - Normal and Indoor rows always have null percentiles.
  - All percentiles are between 0 and 100.
  - No percentiles exist for DEF.
- **FG% is pooled.** For one kicker, FG% equals total makes ÷ total
  attempts across the condition's games, not an average of per-game
  percentages.
- **Regular season only.** No postseason `game_id` appears in
  `game_weather`.
- **Reruns.** Running `pull_weather.py` and the splits step twice gives the
  same table.
- **Backend.** `npm run test` passes, including the new weather module
  tests.
- **Frontend.** `npm run lint` and `npm run test:run` pass in `frontend/`.
  Overlay tests cover loading, error, under the minimum, no games and DEF
  hidden.
- **In the app.** Open a player from a lineup and check the Weather Splits
  section. Try a player with hot and cold games, a player under the minimum
  and a kicker.
