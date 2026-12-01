"""
pull_weather.py

Tags every regular-season NFL game with its kickoff weather condition and
upserts it into the `game_weather` table. See
documentation/weather-splits/weather-splits-prd.md.

Source: nflverse load_schedules() `roof`, `temp` (°F) and `wind` (mph), the
NFL gamebook's single reading near kickoff. When an outdoor game's schedule
`temp` is blank, it is read from the same game's play-by-play `weather` text
(load_pbp), e.g. "Sunny Temp: 58° F, Humidity: 50%, Wind: WSW 10 mph". A
schedule `temp` is never overwritten.

Conditions:
    indoor    roof in (dome, closed)
    hot       temp >= 85
    cold      temp <= 32
    normal    33 <= temp <= 84
    unknown   outdoor game with no temperature anywhere (left out of splits)

`wind` is stored but not used by any MVP condition; it's kept so the V2
extreme-wind condition doesn't need a re-pull.

Only completed games are written (weather isn't known before kickoff), and
only the regular season (game_type = REG), since fantasy is played only then.

Team codes go through pull_stats.TEAM_ID_FIXES, so a relocated franchise's
old games are stored under its current code (2015 OAK -> LV) and match
player_stats.team.

Run scripts/computeWeatherSplits.ts afterwards to rebuild player_weather_splits.

Usage:
    python pull_weather.py --seasons $(seq 2005 2025)   # full backfill (WEATHER_SEASON_FROM onward)
    python pull_weather.py --seasons 2025 --week 5      # single week refresh
    python pull_weather.py --seasons 2025 --dry-run     # don't write, just report

Env:
    DATABASE_URL   Postgres connection string (direct/session connection).
"""

import argparse
import re
import sys

import nflreadpy as nfl
import polars as pl
from sqlalchemy import text

from pull_stats import TEAM_ID_FIXES, get_engine

REGULAR_SEASON_WEEKS = 18
HOT_MIN_TEMP = 85
COLD_MAX_TEMP = 32
INDOOR_ROOFS = {"dome", "closed"}

TEMP_PATTERN = re.compile(r"Temp:\s*(-?\d+)")
# "Wind: WSW 10 mph", "Wind: 10 mph", "Wind: N 5mph"
WIND_PATTERN = re.compile(r"Wind:\s*(?:[A-Za-z]+\s+)?(\d+)\s*mph", re.IGNORECASE)

COLUMNS = [
    "game_id", "season", "week", "home_team", "away_team",
    "roof", "temp", "wind", "condition", "temp_source",
]


def parse_temp(weather):
    """Number after "Temp:" in play-by-play weather text, or None."""
    if not weather:
        return None
    match = TEMP_PATTERN.search(weather)
    return int(match.group(1)) if match else None


def parse_wind(weather):
    """Sustained mph after "Wind:" in play-by-play weather text, or None."""
    if not weather:
        return None
    match = WIND_PATTERN.search(weather)
    return int(match.group(1)) if match else None


def classify(roof, temp):
    if roof in INDOOR_ROOFS:
        return "indoor"
    if temp is None:
        return "unknown"
    if temp >= HOT_MIN_TEMP:
        return "hot"
    if temp <= COLD_MAX_TEMP:
        return "cold"
    return "normal"


def load_games(seasons, week=None) -> pl.DataFrame:
    print(f"Loading schedules for seasons {seasons}...")
    schedules = nfl.load_schedules(seasons=seasons)
    schedules = schedules.filter(
        (pl.col("game_type") == "REG")
        & (pl.col("week") <= REGULAR_SEASON_WEEKS)
        & pl.col("home_score").is_not_null()
        & pl.col("away_score").is_not_null()
    )
    if week is not None:
        schedules = schedules.filter(pl.col("week") == week)

    return schedules.select(
        pl.col("game_id").cast(pl.Utf8),
        pl.col("season").cast(pl.Int64),
        pl.col("week").cast(pl.Int64),
        pl.col("home_team").replace(TEAM_ID_FIXES),
        pl.col("away_team").replace(TEAM_ID_FIXES),
        pl.col("roof").cast(pl.Utf8),
        pl.col("temp").cast(pl.Int64),
        pl.col("wind").cast(pl.Int64),
    )


def load_pbp_weather(seasons) -> dict:
    """game_id -> play-by-play `weather` text (one value per game)."""
    print(f"Loading play-by-play weather text for seasons {seasons}...")
    pbp = nfl.load_pbp(seasons=seasons)
    pbp = pbp.select("game_id", "weather").drop_nulls("weather").unique("game_id", keep="first")
    return {row["game_id"]: row["weather"] for row in pbp.to_dicts()}


def label_games(games: pl.DataFrame, pbp_weather=None) -> list:
    """
    Apply the play-by-play fallback and the condition rules. `pbp_weather` is
    a game_id -> text map (None skips the fallback). Pure, so it can be
    checked without nflverse or a database.
    """
    rows = []
    for game in games.to_dicts():
        roof, temp, wind = game["roof"], game["temp"], game["wind"]
        temp_source = "schedule" if temp is not None else None

        if temp is None and roof not in INDOOR_ROOFS and pbp_weather is not None:
            weather = pbp_weather.get(game["game_id"])
            filled = parse_temp(weather)
            if filled is not None:
                temp, temp_source = filled, "pbp_text"
                if wind is None:
                    wind = parse_wind(weather)

        rows.append({
            **game,
            "temp": temp,
            "wind": wind,
            "condition": classify(roof, temp),
            "temp_source": temp_source,
        })
    return rows


def report(rows):
    counts = {}
    for row in rows:
        counts[row["condition"]] = counts.get(row["condition"], 0) + 1
    filled = sum(1 for row in rows if row["temp_source"] == "pbp_text")
    summary = ", ".join(f"{k} {counts[k]}" for k in sorted(counts))
    print(f"Labeled {len(rows)} games: {summary}. {filled} temps filled from play-by-play text.")
    unknown = [row["game_id"] for row in rows if row["condition"] == "unknown"]
    if unknown:
        print(f"Unknown (excluded from splits): {', '.join(unknown)}")


def upsert_rows(engine, rows, dry_run=False) -> int:
    if not rows:
        print("No games to write.")
        return 0
    if dry_run:
        print(f"[dry-run] would upsert {len(rows)} rows into game_weather.")
        print("[dry-run] sample:", rows[0])
        return 0

    updatable = [c for c in COLUMNS if c != "game_id"]
    sql = text(
        f"""
        INSERT INTO game_weather ({", ".join(COLUMNS)}, updated_at)
        VALUES ({", ".join(f":{c}" for c in COLUMNS)}, now())
        ON CONFLICT (game_id)
        DO UPDATE SET {", ".join(f"{c} = EXCLUDED.{c}" for c in updatable)}, updated_at = now()
        """
    )
    with engine.begin() as conn:
        conn.execute(sql, [{c: row[c] for c in COLUMNS} for row in rows])
    print(f"Done. Upserted {len(rows)} rows into game_weather.")
    return len(rows)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seasons", type=int, nargs="+", required=True,
                    help="Season(s) to label, e.g. --seasons 2020 2021")
    ap.add_argument("--week", type=int, default=None,
                    help="Optional single week to refresh")
    ap.add_argument("--dry-run", action="store_true",
                    help="Report what would be written without writing")
    args = ap.parse_args()

    games = load_games(args.seasons, week=args.week)
    if games.height == 0:
        print("No completed regular-season games found.")
        sys.exit(0)

    # Play-by-play is large; only load it for seasons that have a blank
    # outdoor temp to fill.
    blank = games.filter(
        pl.col("temp").is_null() & ~pl.col("roof").fill_null("").is_in(list(INDOOR_ROOFS))
    )
    blank_seasons = sorted(blank["season"].unique().to_list())
    pbp_weather = load_pbp_weather(blank_seasons) if blank_seasons else {}

    rows = label_games(games, pbp_weather)
    report(rows)
    upsert_rows(get_engine(), rows, dry_run=args.dry_run)


if __name__ == "__main__":
    main()
