"use client";

import { FC, useCallback, useEffect, useId, useRef, useState } from "react"
import styles from './page.module.css'
import type { PlayerStats } from "@/components/LineupSlotsList";
import type { PlayerStatRank, PlayerWeatherSplits } from "@/types/PlayerTypes";
import WeatherSplitsSection, { type WeatherSplitsStatus } from "@/components/WeatherSplitsSection";
import { API_BASE_URL } from "@/lib/api";
import { formatOrdinal } from "@/lib/formatOrdinal";
import { useDialog } from "@/lib/useDialog";
import { fetchPlayerWeatherSplits, hasWeatherSplits } from "@/lib/weatherSplits";
import { POSITION_RANKABLE_STATS, RANKABLE_STAT_LABELS } from "@/constants";

type IndividualPlayerCardOverlayProps = {
    playerId: string;
    leagueId: string | null;
    season: number;
    onClose: () => void;
    // When the caller already has this player's season stats (e.g. a rostered
    // player on the view-lineup page), skip the redundant GET /view-player.
    initialStats?: PlayerStats;
}

// Raw units per RANKABLE_STAT from the backend — spot-check against real data once wired up.
function formatStatValue(stat: string, value: number): string {
    switch (stat) {
        case "passingAirYards":
        case "receivingAirYards":
            return Math.round(value).toLocaleString();
        case "targetShare":
            return `${(value * 100).toFixed(1)}%`;
        case "passingCpoe":
            return `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}%`;
        case "wopr":
            return value.toFixed(2);
        default:
            return String(value);
    }
}

const IndividualPlayerCardOverlay: FC<IndividualPlayerCardOverlayProps> = ({ playerId, leagueId, season, onClose, initialStats }) => {

    const [playerStats, setPlayerStats] = useState<PlayerStats | undefined>(initialStats);
    const [statRanks, setStatRanks] = useState<PlayerStatRank[]>([]);
    const titleId = useId();
    const dialogRef = useDialog<HTMLDivElement>(onClose);

    useEffect(() => {
        if (initialStats) return;
        const fetchViewPlayer = async () => {
            try {
                const params = new URLSearchParams({ playerId, season: String(season) });
                if (leagueId) params.set("leagueId", leagueId);
                const response = await fetch(`${API_BASE_URL}/view-player?${params}`);
                if (!response.ok) return;
                const data = await response.json();
                setPlayerStats(data);
            } catch (error) {
                console.error(error);
            }
        }
        fetchViewPlayer();
    }, [playerId, leagueId, season, initialStats])

    useEffect(() => {
        if (!playerStats) return;
        const stats = POSITION_RANKABLE_STATS[playerStats.position] ?? [];
        if (stats.length === 0) {
            Promise.resolve().then(() => setStatRanks([]));
            return;
        }

        const fetchRanks = async () => {
            try {
                const results = await Promise.all(
                    stats.map(async (stat) => {
                        const params = new URLSearchParams({ playerId, season: String(season), stat });
                        const response = await fetch(`${API_BASE_URL}/player-stat-rank?${params}`);
                        if (!response.ok) return null;
                        return (await response.json()) as PlayerStatRank;
                    }),
                );
                setStatRanks(results.filter((rank): rank is PlayerStatRank => rank !== null && rank.value !== null));
            } catch (error) {
                console.error(error);
            }
        };
        fetchRanks();
    }, [playerStats, playerId, season]);

    // Weather splits load on their own once the position is known, so the rest
    // of the card never waits on them and a failure stays inside the section.
    // DEF has no splits and never makes the request.
    const [weatherStatus, setWeatherStatus] = useState<WeatherSplitsStatus>("loading");
    const [weatherSplits, setWeatherSplits] = useState<PlayerWeatherSplits | null>(null);
    const weatherRequest = useRef(0);
    const showWeather = !!playerStats && hasWeatherSplits(playerStats.position);

    const loadWeatherSplits = useCallback(async () => {
        const request = ++weatherRequest.current;
        const data = await fetchPlayerWeatherSplits(playerId);
        // A retry supersedes an earlier request that comes back late.
        if (request !== weatherRequest.current) return;
        setWeatherSplits(data);
        setWeatherStatus(data ? "ready" : "error");
    }, [playerId]);

    useEffect(() => {
        if (showWeather) loadWeatherSplits();
    }, [showWeather, loadWeatherSplits]);

    const retryWeatherSplits = () => {
        setWeatherStatus("loading");
        loadWeatherSplits();
    };

    return (
        <div className={styles.backdrop} onClick={onClose}>
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={playerStats ? titleId : undefined}
                aria-label={playerStats ? undefined : "Loading player"}
                aria-busy={!playerStats}
                tabIndex={-1}
                className={styles.playerCard}
                onClick={(event) => event.stopPropagation()}
            >
                {playerStats && <>
                    <div className={styles.header}>
                        <div>
                            <h2 id={titleId} className={styles.playerName}>{playerStats.fullName}</h2>
                            <div className={styles.playerMeta}>
                                {playerStats.team ?? "Free agent"} · {playerStats.position} · {playerStats.season} season
                            </div>
                        </div>
                        <button type="button" className={styles.closeButton} aria-label="Close" onClick={onClose}>×</button>
                    </div>

                    <div className={styles.tileRow}>
                        <div className={styles.tile}>
                            <div className={styles.tileLabel}>FANTASY PTS</div>
                            <div className={styles.tileValue}>{playerStats.totalPoints.toFixed(1)}</div>
                        </div>
                        <div className={styles.tile}>
                            <div className={styles.tileLabel}>GAMES</div>
                            <div className={styles.tileValue}>{playerStats.gamesPlayed ?? "—"}</div>
                        </div>
                        <div className={styles.tile}>
                            <div className={styles.tileLabel}>POS RANK</div>
                            <div className={styles.tileValue}>
                                {playerStats.positionRank ? `#${playerStats.positionRank}/${playerStats.positionPlayerCount}` : "—"}
                            </div>
                        </div>
                    </div>

                    <div className={styles.sectionHeader}>ADVANCED METRIC RANKS</div>
                    {statRanks.length > 0 ? (
                        <div className={styles.statList}>
                            {statRanks.map((rank) => {
                                const pct = rank.positionRank && rank.positionPlayerCount
                                    ? Math.round(((rank.positionPlayerCount - rank.positionRank + 1) / rank.positionPlayerCount) * 100)
                                    : 0;
                                const isTopTier = !!rank.positionRank && rank.positionRank <= 12;
                                return (
                                    <div key={rank.stat} className={styles.statRow}>
                                        <div className={styles.statHeaderRow}>
                                            <span className={styles.statLabel}>{RANKABLE_STAT_LABELS[rank.stat] ?? rank.stat}</span>
                                            <span className={isTopTier ? styles.statRankTop : styles.statRank}>
                                                {rank.positionRank ? `#${rank.positionRank} of ${rank.positionPlayerCount}` : "—"}
                                            </span>
                                        </div>
                                        <div className={styles.barTrack}>
                                            <div className={styles.barFill} style={{ width: `${pct}%` }} />
                                        </div>
                                        {rank.value !== null && (
                                            <div className={styles.statValue}>
                                                {formatStatValue(rank.stat, rank.value)} · {formatOrdinal(pct)} percentile
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className={styles.emptyStats}>
                            {playerStats.position === "K" || playerStats.position === "DEF"
                                ? `No advanced metrics are ranked for ${playerStats.position}s — the ranked stats (air yards, target share, WOPR, CPOE) only apply to passers and pass-catchers.`
                                : "No advanced metrics available for this player yet."}
                        </div>
                    )}

                    <WeatherSplitsSection
                        position={playerStats.position}
                        status={weatherStatus}
                        data={weatherSplits}
                        fallbackSeasonTo={season}
                        onRetry={retryWeatherSplits}
                    />
                </>}
            </div>
        </div>
    )
}

export default IndividualPlayerCardOverlay;
