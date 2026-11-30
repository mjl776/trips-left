-- AlterTable
ALTER TABLE "player_stats" ADD COLUMN     "team" TEXT;

-- CreateTable
CREATE TABLE "game_weather" (
    "game_id" TEXT NOT NULL,
    "season" SMALLINT NOT NULL,
    "week" SMALLINT NOT NULL,
    "home_team" TEXT NOT NULL,
    "away_team" TEXT NOT NULL,
    "roof" TEXT,
    "temp" SMALLINT,
    "wind" SMALLINT,
    "condition" TEXT NOT NULL,
    "temp_source" TEXT,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "game_weather_pkey" PRIMARY KEY ("game_id")
);

-- CreateTable
CREATE TABLE "player_weather_splits" (
    "player_id" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "season_from" SMALLINT NOT NULL,
    "season_to" SMALLINT NOT NULL,
    "games" SMALLINT NOT NULL,
    "avg_yards" DECIMAL(6,2),
    "avg_epa" DECIMAL(6,3),
    "fg_attempts" SMALLINT,
    "fg_pct" DECIMAL(5,2),
    "baseline_games" SMALLINT NOT NULL,
    "baseline_avg_yards" DECIMAL(6,2),
    "baseline_avg_epa" DECIMAL(6,3),
    "baseline_fg_pct" DECIMAL(5,2),
    "delta_yards" DECIMAL(6,2),
    "delta_epa" DECIMAL(6,3),
    "delta_fg_pct" DECIMAL(6,2),
    "yards_delta_pct" DECIMAL(5,2),
    "epa_delta_pct" DECIMAL(5,2),
    "fg_pct_delta_pct" DECIMAL(5,2),
    "computed_at" TIMESTAMPTZ NOT NULL
);

-- CreateIndex
CREATE INDEX "game_weather_season_week_idx" ON "game_weather"("season", "week");

-- CreateIndex
CREATE UNIQUE INDEX "player_weather_splits_player_id_condition_season_from_seaso_key" ON "player_weather_splits"("player_id", "condition", "season_from", "season_to");

-- CreateIndex
CREATE INDEX "player_stats_season_week_team_idx" ON "player_stats"("season", "week", "team");

-- AddForeignKey
ALTER TABLE "player_weather_splits" ADD CONSTRAINT "player_weather_splits_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("player_id") ON DELETE CASCADE ON UPDATE CASCADE;

