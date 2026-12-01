import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import WeatherSplitsSection from "./index";
import { kSplits, noSplits, qbSplits, rbSplits, wrSplits } from "./fixtures";
import type { PlayerWeatherSplits } from "@/types/PlayerTypes";

function renderSection(props: Partial<Parameters<typeof WeatherSplitsSection>[0]> = {}) {
    const onRetry = vi.fn();
    const utils = render(
        <WeatherSplitsSection
            position="RB"
            status="ready"
            data={rbSplits}
            onRetry={onRetry}
            {...props}
        />,
    );
    return { ...utils, onRetry };
}

const panel = (container: HTMLElement, condition: string) =>
    container.querySelector<HTMLElement>(`[data-condition="${condition}"]`)!;

describe("WeatherSplitsSection", () => {
    it("renders nothing at all for DEF, not even the header", () => {
        const { container } = renderSection({ position: "DEF", data: null });
        expect(container).toBeEmptyDOMElement();
    });

    it("labels the section with the player's own season window", () => {
        renderSection();
        expect(screen.getByRole("region", { name: "WEATHER SPLITS · 2020–2026" })).toBeInTheDocument();
    });

    it("uses the window from the response, so a long career shows its first season", () => {
        renderSection({ position: "QB", data: { ...qbSplits, seasonFrom: 2009, seasonTo: 2026 } });
        expect(screen.getByRole("region", { name: "WEATHER SPLITS · 2009–2026" })).toBeInTheDocument();
    });

    describe("full data", () => {
        it("shows Hot then Cold panels with percentiles, averages and deltas", () => {
            const { container } = renderSection();
            const panels = container.querySelectorAll("[data-state]");
            expect([...panels].map((p) => p.getAttribute("data-condition"))).toEqual(["hot", "cold"]);

            const hot = within(panel(container, "hot"));
            expect(hot.getByText("Hot")).toBeInTheDocument();
            expect(hot.getByText("85°F+ · 5 games")).toBeInTheDocument();
            expect(hot.getByText("38th")).toBeInTheDocument();
            expect(hot.getByText("66.3")).toBeInTheDocument();
            expect(hot.getByText("−5.5 yds vs baseline")).toBeInTheDocument();
            expect(hot.getByText("+0.7")).toBeInTheDocument();
            expect(hot.getByText("−0.6 EPA vs baseline")).toBeInTheDocument();

            const cold = within(panel(container, "cold"));
            expect(cold.getByText("32°F or below · 6 games")).toBeInTheDocument();
            expect(cold.getByText("81st")).toBeInTheDocument();
            expect(cold.getByText("+12.4 yds vs baseline")).toBeInTheDocument();
        });

        it("draws the percentile bar to the percentile and hides it from screen readers", () => {
            const { container } = renderSection();
            const hot = panel(container, "hot");
            const track = hot.querySelector('[aria-hidden="true"]')!;
            expect((track.firstElementChild as HTMLElement).style.width).toBe("38%");
        });

        it("shows the Normal and Indoor baseline rows without percentiles or deltas", () => {
            const { container } = renderSection();
            expect(screen.getByText("BASELINE · PER GAME")).toBeInTheDocument();

            const normal = within(panel(container, "normal"));
            expect(normal.getByText("33–84°F · 40 games")).toBeInTheDocument();
            expect(normal.getByText("72.1")).toBeInTheDocument();
            expect(normal.getByText("+1.3")).toBeInTheDocument();
            expect(normal.queryByText(/vs baseline|percentile/)).toBeNull();

            const indoor = within(panel(container, "indoor"));
            expect(indoor.getByText("Dome or closed roof · 10 games")).toBeInTheDocument();
        });

        it("explains the baseline in the footnote with the position plural", () => {
            renderSection();
            expect(
                screen.getByText("Baseline is Normal and Indoor combined. A higher percentile means he holds up better than other RBs."),
            ).toBeInTheDocument();
        });

        it("rounds real values to one decimal", () => {
            const { container } = renderSection({ position: "QB", data: qbSplits });
            expect(within(panel(container, "cold")).getByText("241.0")).toBeInTheDocument();
            expect(within(panel(container, "cold")).getByText("−18.0 yds vs baseline")).toBeInTheDocument();
        });
    });

    it("replaces the percentile with an under-the-minimum note but keeps averages and deltas", () => {
        const { container } = renderSection({ position: "QB", data: qbSplits });
        const hot = within(panel(container, "hot"));
        expect(hot.getByText("2 games, not enough to rank")).toBeInTheDocument();
        expect(hot.queryByText(/percentile/)).toBeNull();
        expect(hot.getByText("248.0")).toBeInTheDocument();
        expect(hot.getByText("−12.0 yds vs baseline")).toBeInTheDocument();
        // The other panel still ranks.
        expect(within(panel(container, "cold")).getByText("22nd")).toBeInTheDocument();
    });

    it("says 1 game in the singular", () => {
        const data: PlayerWeatherSplits = {
            ...qbSplits,
            splits: qbSplits.splits.map((s) => (s.condition === "hot" ? { ...s, games: 1 } : s)),
        };
        const { container } = renderSection({ position: "QB", data });
        expect(within(panel(container, "hot")).getByText("1 game, not enough to rank")).toBeInTheDocument();
        expect(within(panel(container, "hot")).getByText("85°F+ · 1 game")).toBeInTheDocument();
    });

    it("shows No games with only the temperature for an empty condition", () => {
        const { container } = renderSection({ position: "WR", data: wrSplits });
        const hot = within(panel(container, "hot"));
        expect(hot.getByText("85°F+")).toBeInTheDocument();
        expect(hot.getByText("No games")).toBeInTheDocument();
        expect(hot.queryByText(/YDS|percentile/)).toBeNull();
    });

    it("shows No games in an empty baseline row", () => {
        const data: PlayerWeatherSplits = {
            ...wrSplits,
            splits: wrSplits.splits.map((s) =>
                s.condition === "indoor" ? { ...s, games: 0, avgYards: null, avgEpa: null } : s,
            ),
        };
        const { container } = renderSection({ position: "WR", data });
        const indoor = within(panel(container, "indoor"));
        expect(indoor.getByText("Dome or closed roof")).toBeInTheDocument();
        expect(indoor.getByText("No games")).toBeInTheDocument();
    });

    it("shows averages without deltas or a percentile when there is no baseline", () => {
        const data: PlayerWeatherSplits = {
            ...rbSplits,
            splits: rbSplits.splits.map((s) => ({ ...s, deltaYards: null, deltaEpa: null, yardsDeltaPct: null, epaDeltaPct: null })),
        };
        const { container } = renderSection({ data });
        const hot = within(panel(container, "hot"));
        expect(hot.getByText("No baseline games to compare")).toBeInTheDocument();
        expect(hot.getByText("66.3")).toBeInTheDocument();
        expect(hot.queryByText(/vs baseline/)).toBeNull();
    });

    describe("kickers", () => {
        it("shows one FG% stat per panel with attempts and a points delta", () => {
            const { container } = renderSection({ position: "K", data: kSplits });
            const hot = within(panel(container, "hot"));
            expect(hot.getByText("18th")).toBeInTheDocument();
            expect(hot.getByText("FG% (8 ATT.)")).toBeInTheDocument();
            expect(hot.getByText("75.0%")).toBeInTheDocument();
            expect(hot.getByText("−9.3 pts vs baseline")).toBeInTheDocument();
            expect(hot.queryByText(/YDS|EPA/)).toBeNull();
            expect(within(panel(container, "cold")).getByText("+5.7 pts vs baseline")).toBeInTheDocument();
        });

        it("labels the baseline box BASELINE and shows FG% with attempts per row", () => {
            const { container } = renderSection({ position: "K", data: kSplits });
            expect(screen.getByText("BASELINE")).toBeInTheDocument();
            expect(within(panel(container, "normal")).getByText("FG · 89 att.")).toBeInTheDocument();
            expect(within(panel(container, "indoor")).getByText("FG · 51 att.")).toBeInTheDocument();
            expect(screen.getByText(/than other kickers\.$/)).toBeInTheDocument();
        });

        it("shows No attempts and no percentile when a condition has games but no kicks", () => {
            const data: PlayerWeatherSplits = {
                ...kSplits,
                splits: kSplits.splits.map((s) =>
                    s.condition === "cold" ? { ...s, fgAttempts: 0, fgPct: null, deltaFgPct: null, fgPctDeltaPct: null } : s,
                ),
            };
            const { container } = renderSection({ position: "K", data });
            const cold = within(panel(container, "cold"));
            expect(cold.getByText("32°F or below · 5 games")).toBeInTheDocument();
            expect(cold.getByText("No attempts")).toBeInTheDocument();
            expect(cold.queryByText(/percentile|FG%/)).toBeNull();
        });
    });

    it("shows a static skeleton with a status label while loading", () => {
        const { container } = renderSection({ status: "loading", data: null });
        expect(screen.getByRole("status", { name: "Loading weather splits" })).toBeInTheDocument();
        expect(screen.getByRole("region", { name: "WEATHER SPLITS" })).toBeInTheDocument();
        expect(container.querySelector("[data-condition]")).toBeNull();
    });

    it("shows a neutral error card whose Try again button retries", () => {
        const { onRetry } = renderSection({ status: "error", data: null });
        expect(screen.getByRole("region", { name: "WEATHER SPLITS" })).toBeInTheDocument();
        expect(screen.getByText("Couldn't load weather splits.")).toBeInTheDocument();
        expect(screen.getByText("The rest of this player's card is unaffected.")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Try again" }));
        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it("shows a neutral note when no splits have been computed for the player", () => {
        const { container } = renderSection({ position: "WR", data: noSplits });
        expect(screen.getByText("No weather splits for this player yet.")).toBeInTheDocument();
        expect(container.querySelector("[data-condition]")).toBeNull();
        expect(screen.getByRole("region", { name: "WEATHER SPLITS" })).toBeInTheDocument();
    });
});
