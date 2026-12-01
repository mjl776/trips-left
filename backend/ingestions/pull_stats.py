"""
pull_stats.py

Pulls realized weekly NFL stats from nflverse (via nflreadpy) and upserts them
into the `player_stats` Postgres table.

Two sources feed it:
  - Individual offense/kicking stats (load_player_stats), joined to the
    Sleeper-keyed `players` table via the nflverse -> Sleeper ID crosswalk.
  - Team defense stats (load_team_stats + load_schedules for points allowed),
    joined directly by team abbreviation since Sleeper keys DEF "players" by
    their team code (e.g. "DEN").

This is a standalone ingest job. It talks to Postgres directly and shares nothing
with the Next.js app except the database. During the season it runs on a
schedule via .github/workflows/ingest-stats.yml (Sun/Mon/Tue/Thu/Fri); run it
manually for backfills.

Usage:
    python pull_stats.py --seasons 2024 2025
    python pull_stats.py --seasons 2025 --week 5     # single week refresh
    python pull_stats.py --seasons 2025 --dry-run    # don't write, just report

Env:
    DATABASE_URL       Postgres connection string (the direct/session connection,
                       NOT the pgbouncer pooled one — bulk upserts need real sessions).
    CACHE_FLUSH_URL    Optional. Backend flush endpoint, e.g.
                       https://<backend-host>/admin/cache/flush. With
                       CACHE_FLUSH_TOKEN set, the backend's cached stat
                       distributions are flushed after a successful upsert.
    CACHE_FLUSH_TOKEN  Optional. Must match the backend's CACHE_FLUSH_TOKEN.
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.request

import nflreadpy as nfl
import polars as pl
from sqlalchemy import create_engine, text


# ---------------------------------------------------------------------------
# Column mapping: nflverse load_player_stats column  ->  our player_stats column
#
# Mapped to match the PlayerStats Prisma model exactly. Left side = the column
# name nflverse returns (verify with --inspect); right side = our DB column
# (the @map() name in schema.prisma). Only these columns are written.
#
# To add more stat lines later: add the column to the Prisma model + migrate,
# then add the mapping pair here. Keep this dict in sync with PlayerStats.
# ---------------------------------------------------------------------------
STAT_COLUMNS = {
    # passing
    "passing_yards": "pass_yd",
    "passing_tds": "pass_td",
    # rushing
    "rushing_yards": "rush_yd",
    "rushing_tds": "rush_td",
    # receiving
    "receptions": "rec",
    "receiving_yards": "rec_yd",
    "receiving_tds": "rec_td",
    # volume / opportunity (advanced analytics inputs)
    "attempts": "attempts",
    "carries": "carries",
    "targets": "targets",
    "passing_air_yards": "passing_air_yards",
    "receiving_air_yards": "receiving_air_yards",
    "target_share": "target_share",
    "wopr": "wopr",
    "passing_cpoe": "passing_cpoe",
    # efficiency / advanced metrics
    "receiving_epa": "receiving_epa",
    "passing_epa": "passing_epa",
    "rushing_epa": "rushing_epa",
    "receiving_yards_after_catch": "receiving_yards_after_catch",
    "racr": "racr",
    # kicking. Makes are tracked by distance to match ScoringSettings'
    # fgm_0_19...fgm_60p tiers; misses/XPs are scored at a single flat rate
    # (fgmiss/xpm/xpmiss), so those stay as simple totals.
    "fg_made_0_19": "fg_made_0_19",
    "fg_made_20_29": "fg_made_20_29",
    "fg_made_30_39": "fg_made_30_39",
    "fg_made_40_49": "fg_made_40_49",
    "fg_made_50_59": "fg_made_50_59",
    "fg_made_60_": "fg_made_60p",
    "fg_missed": "fg_miss",
    "pat_made": "xp_made",
    "pat_missed": "xp_miss",
}

# Mirrors scripts/syncPlayers.ts FANTASY_POSITIONS — the `players` table only
# carries these positions, so IDP/OL/special-teams stat rows have no FK target.
FANTASY_POSITIONS = {"QB", "RB", "WR", "TE", "K", "DEF"}

# Team defense stat mapping: nflverse load_team_stats column -> our player_stats
# column. Mirrors Projection's def_* fields. def_td is derived separately below
# (defensive TDs + special teams TDs, since Sleeper scores both under one bucket).
DEF_STAT_COLUMNS = {
    "def_sacks": "def_sack",
    "def_interceptions": "def_int",
    "fumble_recovery_opp": "def_fum_rec",
    "def_safeties": "def_safety",
}

# nflverse team codes -> Sleeper's (our `players.team` / DEF player_id
# convention). Confirmed by inspecting both sources directly.
#   LA -> LAR   nflverse's Rams code in every source.
#   OAK/SD/STL  relocated franchises. nflverse schedules keep the code from
#               that season (OAK through 2019, SD through 2016, STL through
#               2015) but player stats always use the current franchise code,
#               so old games are stored under the current code. Without this,
#               those teams' pre-move games never match on season+week+team.
TEAM_ID_FIXES = {"LA": "LAR", "OAK": "LV", "SD": "LAC", "STL": "LAR"}


def get_engine():
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL not set. Export the direct Postgres connection string.")
    # SQLAlchemy wants the postgresql+psycopg2 scheme; normalize if needed.
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg2://", 1)
    return create_engine(url)


def load_id_crosswalk() -> pl.DataFrame:
    """
    nflverse maintains an ID map  across platforms. We need nflverse gsis_id
    (the key in player stats) -> sleeper_id (our Player PK).
    """
    ids = nfl.load_ff_playerids()
    # Keep only the two columns we need; names per nflverse ff_playerids dict.
    # 'gsis_id' is the play-by-play / player_stats key; 'sleeper_id' is Sleeper's.
    needed = [c for c in ["gsis_id", "sleeper_id"] if c in ids.columns]
    if "gsis_id" not in needed or "sleeper_id" not in needed:
        sys.exit(
            f"Crosswalk missing expected columns. Got: {ids.columns}. "
            "Run with --inspect to see available ID columns."
        )
    return ids.select(["gsis_id", "sleeper_id"]).drop_nulls()


def build_rows(seasons, week=None, inspect=False):
    print(f"Loading player stats for seasons {seasons}...")
    stats = nfl.load_player_stats(seasons=seasons)

    if inspect:
        print("\n=== nflverse load_player_stats columns ===")
        for c in stats.columns:
            print(" ", c)
        print("\n=== sample row ===")
        print(stats.head(1).to_dicts())
        return None

    if "position" in stats.columns:
        before = stats.height
        stats = stats.filter(pl.col("position").is_in(FANTASY_POSITIONS))
        dropped = before - stats.height
        if dropped > 0:
            print(f"Filtered out {dropped} non-fantasy-position rows (IDP/OL/ST).")

    if week is not None:
        stats = stats.filter(pl.col("week") == week)

    # The player key in player_stats is gsis player id. Column name has been
    # 'player_id' in recent nflverse outputs (a gsis id like '00-0019596').
    id_col = "player_id" if "player_id" in stats.columns else "gsis_id"

    # Map nflverse stat columns -> our columns; keep only ones present.
    present = {src: dst for src, dst in STAT_COLUMNS.items() if src in stats.columns}
    select_cols = [id_col, "season", "week", "team"] + list(present.keys())
    stats = stats.select([c for c in select_cols if c in stats.columns])
    stats = stats.rename({id_col: "gsis_id", **present})

    # The team the player was on *that week* (players.team is only the current
    # team, so it misplaces anyone traded midseason). Stored so weekly rows can
    # be joined to game_weather on season + week + team.
    if "team" in stats.columns:
        stats = stats.with_columns(pl.col("team").replace(TEAM_ID_FIXES))
    else:
        print("WARNING: nflverse player stats have no 'team' column; player_stats.team stays null.",
              file=sys.stderr)

    # Join to crosswalk to attach sleeper_id (our Player PK / FK).
    crosswalk = load_id_crosswalk()
    joined = stats.join(crosswalk, on="gsis_id", how="inner")

    dropped = stats.height - joined.height
    if dropped > 0:
        print(f"Note: {dropped} stat rows had no Sleeper ID mapping and were skipped.")

    # Final shape: sleeper player_id + season + week + stat columns.
    joined = joined.rename({"sleeper_id": "player_id"}).drop("gsis_id")
    joined = joined.with_columns(pl.col("player_id").cast(pl.Utf8))
    return joined


def build_def_rows(seasons, week=None, inspect=False):
    """
    Team defense stat lines. load_player_stats (individual players) doesn't
    carry sacks/INTs/fumble recoveries for the DEF unit — that lives in the
    separate team-level endpoint, keyed by team code rather than a player id.
    """
    print(f"Loading team defense stats for seasons {seasons}...")
    team_stats = nfl.load_team_stats(seasons=seasons, summary_level="week")

    if inspect:
        print("\n=== nflverse load_team_stats columns ===")
        for c in team_stats.columns:
            print(" ", c)
        print("\n=== sample row ===")
        print(team_stats.head(1).to_dicts())
        return None

    if week is not None:
        team_stats = team_stats.filter(pl.col("week") == week)

    present = {src: dst for src, dst in DEF_STAT_COLUMNS.items() if src in team_stats.columns}
    td_cols = [c for c in ("def_tds", "special_teams_tds") if c in team_stats.columns]
    keep = ["team", "season", "week"] + list(present.keys()) + td_cols
    team_stats = team_stats.select([c for c in keep if c in team_stats.columns])
    team_stats = team_stats.rename(present)
    # Normalize before the points-allowed join below; schedules use the
    # season's own code (OAK/SD/STL), team stats may not.
    team_stats = team_stats.with_columns(pl.col("team").replace(TEAM_ID_FIXES))

    # Defensive/return TDs (INT, fumble, blocked-kick, kick/punt return) all
    # score under Sleeper's single "def_td" bucket, so combine them here.
    if td_cols:
        team_stats = team_stats.with_columns(pl.sum_horizontal(td_cols).alias("def_td")).drop(td_cols)

    print(f"Loading schedules for seasons {seasons} to compute points allowed...")
    schedules = nfl.load_schedules(seasons=seasons)
    if week is not None:
        schedules = schedules.filter(pl.col("week") == week)
    schedules = schedules.filter(pl.col("home_score").is_not_null() & pl.col("away_score").is_not_null())

    # Points allowed = the opponent's score that week; unpivot each game into
    # one row per side so it can join back onto team_stats by (team, season, week).
    points_allowed = pl.concat(
        [
            schedules.select(
                pl.col("home_team").alias("team"),
                pl.col("season"),
                pl.col("week"),
                pl.col("away_score").alias("def_pa_allow"),
            ),
            schedules.select(
                pl.col("away_team").alias("team"),
                pl.col("season"),
                pl.col("week"),
                pl.col("home_score").alias("def_pa_allow"),
            ),
        ]
    )

    points_allowed = points_allowed.with_columns(pl.col("team").replace(TEAM_ID_FIXES))
    team_stats = team_stats.join(points_allowed, on=["team", "season", "week"], how="left")

    # DEF rows are keyed by team abbreviation in `players` (Sleeper's convention
    # for team defenses), so — unlike offense — no ID crosswalk join is needed.
    # player_stats.team is the same team code for a DEF row.
    team_stats = team_stats.with_columns(pl.col("team").cast(pl.Utf8).alias("player_id"))
    return team_stats


def upsert_rows(engine, df: pl.DataFrame, dry_run=False) -> int:
    """Returns the number of rows written (0 on a dry run or no-op)."""
    if df.height == 0:
        print("No rows to write.")
        return 0

    # Defensive: the crosswalk can reference players our local `players` table
    # doesn't carry (IDPs excluded by design, or sync gaps like FB-tagged
    # skill players). Filter those out here instead of failing the FK on insert.
    with engine.connect() as conn:
        existing_ids = {row[0] for row in conn.execute(text("SELECT player_id FROM players"))}
    before = df.height
    df = df.filter(pl.col("player_id").is_in(existing_ids))
    skipped = before - df.height
    if skipped > 0:
        print(f"Skipped {skipped} stat rows whose player_id isn't in the local players table.")
    if df.height == 0:
        print("No rows to write after filtering against players table.")
        return 0

    rows = df.to_dicts()
    stat_cols = [c for c in df.columns if c not in ("player_id", "season", "week")]

    if dry_run:
        print(f"[dry-run] would upsert {len(rows)} rows into player_stats.")
        print("[dry-run] sample:", rows[0])
        return 0

    # Build an INSERT ... ON CONFLICT upsert. Far faster than row-by-row for
    # the volume here, and Postgres handles the idempotency on the natural key.
    col_list = ["player_id", "season", "week"] + stat_cols
    placeholders = ", ".join(f":{c}" for c in col_list)
    update_set = ", ".join(f"{c} = EXCLUDED.{c}" for c in stat_cols)

    sql = text(
        f"""
        INSERT INTO player_stats ({", ".join(col_list)})
        VALUES ({placeholders})
        ON CONFLICT (player_id, season, week)
        DO UPDATE SET {update_set}
        """
    )

    BATCH = 1000
    written = 0
    with engine.begin() as conn:
        for i in range(0, len(rows), BATCH):
            chunk = rows[i : i + BATCH]
            conn.execute(sql, chunk)
            written += len(chunk)
            print(f"  upserted {written}/{len(rows)}")
    print(f"Done. Upserted {written} rows into player_stats.")
    return written


def flush_backend_cache():
    """Flush the backend's cached stat distributions so new stats show up
    immediately instead of after the cache TTL. Best effort: a failure only
    warns, since the upsert already succeeded and the TTL is the backstop.
    Uses stdlib urllib so requirements.txt gains no new package."""
    url = os.environ.get("CACHE_FLUSH_URL")
    token = os.environ.get("CACHE_FLUSH_TOKEN")
    if not url or not token:
        print("CACHE_FLUSH_URL/CACHE_FLUSH_TOKEN not set; skipping backend cache flush.")
        return

    request = urllib.request.Request(
        url,
        data=json.dumps({"prefix": "stats:"}).encode(),
        headers={"Content-Type": "application/json", "x-admin-token": token},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            body = json.loads(response.read() or b"{}")
        print(f"Flushed {body.get('flushed', 0)} backend cache entries.")
    except (urllib.error.URLError, TimeoutError, ValueError) as error:
        print(f"WARNING: backend cache flush failed ({error}); "
              "cached stats will refresh when the TTL expires.", file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seasons", type=int, nargs="+", required=True,
                    help="Season(s) to pull, e.g. --seasons 2024 2025")
    ap.add_argument("--week", type=int, default=None,
                    help="Optional single week to refresh")
    ap.add_argument("--dry-run", action="store_true",
                    help="Report what would be written without writing")
    ap.add_argument("--inspect", action="store_true",
                    help="Print nflverse columns + a sample row, then exit")
    args = ap.parse_args()

    offense_df = build_rows(args.seasons, week=args.week, inspect=args.inspect)
    def_df = build_def_rows(args.seasons, week=args.week, inspect=args.inspect)

    if args.inspect:
        sys.exit(0)

    df = pl.concat([offense_df, def_df], how="diagonal_relaxed")
    print(f"Prepared {df.height} mapped stat rows ({offense_df.height} offense, {def_df.height} defense).")

    engine = get_engine()
    written = upsert_rows(engine, df, dry_run=args.dry_run)
    if written > 0:
        flush_backend_cache()


if __name__ == "__main__":
    main()