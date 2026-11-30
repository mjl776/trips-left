import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import LineupInsightsPanel from "./index";
import type { LineupInsights } from "@/types/PlayerTypes";

const buildInsights = (overrides: Partial<LineupInsights> = {}): LineupInsights => ({
    rosterId: "roster-1",
    leagueId: "league-1",
    season: 2026,
    bestPlayer: {
        playerId: "p-best",
        fullName: "Justin Jefferson",
        position: "WR",
        team: "MIN",
        totalPoints: 289.4,
    },
    worstPlayer: {
        playerId: "p-worst",
        fullName: "Bench Warmer",
        position: "TE",
        team: "NYJ",
        totalPoints: 12.3,
    },
    darkHorse: {
        playerId: "p-dark",
        fullName: "Rising Star",
        position: "RB",
        team: "DET",
        stat: "rushing_epa",
        value: 45.6,
        leagueThreshold: 30.1,
        positionRank: 4,
        positionPlayerCount: 60,
        percentile: 92,
    },
    ...overrides,
});

describe("LineupInsightsPanel", () => {
    it("renders the microlabel heading", () => {
        render(<LineupInsightsPanel insights={buildInsights()} season={2026} />);
        expect(screen.getByText("LINEUP INSIGHTS")).toBeInTheDocument();
    });

    describe("full insights (best, worst, and dark horse all present)", () => {
        it("renders the best player card with highlight (yellow) styling and season copy", () => {
            const { container } = render(<LineupInsightsPanel insights={buildInsights()} season={2026} />);

            const tag = screen.getByText("BEST PLAYER");
            expect(tag.className).toMatch(/highlight/);
            expect(tag.className).not.toMatch(/cyan|magenta/);
            expect(screen.getByText("289.4").className).toMatch(/highlight/);
            expect(screen.getByText("Justin Jefferson")).toBeInTheDocument();
            expect(
                screen.getByText(/Most fantasy points on your roster in 2026 under this league's scoring\./)
            ).toBeInTheDocument();
            expect(container.querySelector('[class*="cardEmpty"]')).not.toBeInTheDocument();
        });

        it("renders the worst player card with magenta styling and exclusion copy", () => {
            render(<LineupInsightsPanel insights={buildInsights()} season={2026} />);

            const tag = screen.getByText("WORST PLAYER");
            expect(tag.className).toMatch(/magenta/);
            expect(screen.getByText("12.3")).toBeInTheDocument();
            expect(screen.getByText("Bench Warmer")).toBeInTheDocument();
            expect(screen.getByText(/Kickers and defenses are excluded/)).toBeInTheDocument();
        });

        it("renders the dark horse card with cyan styling, EPA copy, and percentile bar", () => {
            render(<LineupInsightsPanel insights={buildInsights()} season={2026} />);

            const tag = screen.getByText("DARK HORSE");
            expect(tag.className).toMatch(/cyan/);
            expect(screen.getByText("45.6")).toBeInTheDocument();
            expect(screen.getByText("Rising Star")).toBeInTheDocument();
            expect(
                screen.getByText(/Season rushing EPA of 45\.6 clears the top-20% cutoff of 30\.1 for RBs\./)
            ).toBeInTheDocument();
            expect(screen.getByText(/RB RANK #4 OF 60/)).toBeInTheDocument();
            expect(screen.getByText(/92ND PERCENTILE/)).toBeInTheDocument();
        });

        it.each([
            [1, "1ST"],
            [2, "2ND"],
            [3, "3RD"],
            [11, "11TH"],
            [91, "91ST"],
        ])("labels a %i percentile as %s", (percentile, label) => {
            const base = buildInsights().darkHorse!;
            render(
                <LineupInsightsPanel insights={buildInsights({ darkHorse: { ...base, percentile } })} season={2026} />
            );
            expect(screen.getByText(new RegExp(`· ${label} PERCENTILE`))).toBeInTheDocument();
        });

        it("rings and tints each filled verdict card in its own color", () => {
            render(<LineupInsightsPanel insights={buildInsights()} season={2026} />);
            // tag -> cardTop -> trigger button -> card
            const cardOf = (tag: string) => screen.getByText(tag).closest("button")?.parentElement?.className;

            expect(cardOf("BEST PLAYER")).toMatch(/highlightCard/);
            expect(cardOf("WORST PLAYER")).toMatch(/magentaCard/);
            expect(cardOf("DARK HORSE")).toMatch(/cyanCard/);
        });

        it("falls back to the raw stat key when it isn't in the known EPA label map", () => {
            render(
                <LineupInsightsPanel
                    insights={buildInsights({
                        darkHorse: {
                            playerId: "p-dark",
                            fullName: "Rising Star",
                            position: "RB",
                            team: "DET",
                            // @ts-expect-error - intentionally an unmapped stat for this test
                            stat: "some_new_epa",
                            value: 45.6,
                            leagueThreshold: 30.1,
                            positionRank: 4,
                            positionPlayerCount: 60,
                            percentile: 92,
                        },
                    })}
                    season={2026}
                />
            );

            expect(screen.getByText(/Season some_new_epa of 45\.6/)).toBeInTheDocument();
        });

        it("renders '—' for the position rank when positionRank is null", () => {
            render(
                <LineupInsightsPanel
                    insights={buildInsights({
                        darkHorse: {
                            playerId: "p-dark",
                            fullName: "Rising Star",
                            position: "RB",
                            team: "DET",
                            stat: "rushing_epa",
                            value: 45.6,
                            leagueThreshold: 30.1,
                            positionRank: null,
                            positionPlayerCount: 60,
                            percentile: 92,
                        },
                    })}
                    season={2026}
                />
            );

            expect(screen.getByText(/RB RANK #— OF 60/)).toBeInTheDocument();
        });

        it("omits the percentile bar and rank label when percentile is null", () => {
            const { container } = render(
                <LineupInsightsPanel
                    insights={buildInsights({
                        darkHorse: {
                            playerId: "p-dark",
                            fullName: "Rising Star",
                            position: "RB",
                            team: "DET",
                            stat: "rushing_epa",
                            value: 45.6,
                            leagueThreshold: 30.1,
                            positionRank: 4,
                            positionPlayerCount: 60,
                            percentile: null,
                        },
                    })}
                    season={2026}
                />
            );

            expect(container.querySelector('[class*="barTrack"]')).not.toBeInTheDocument();
            expect(screen.queryByText(/POSITION RANK/)).not.toBeInTheDocument();
        });
    });

    describe("empty / null states", () => {
        it("renders neutral empty copy for all three cards when insights is null", () => {
            const { container } = render(<LineupInsightsPanel insights={null} season={2026} />);

            expect(screen.getByText("No players rostered yet.")).toBeInTheDocument();
            expect(
                screen.getByText("Needs at least two rostered players outside K and DEF before a worst player can be named.")
            ).toBeInTheDocument();
            expect(
                screen.getByText(
                    "No rostered QB, RB, WR, or TE outside your best player currently clears the top-20% EPA cutoff for his position."
                )
            ).toBeInTheDocument();

            // No point values should render when every verdict is null.
            expect(screen.queryByText(/^\d+\.\d$/)).not.toBeInTheDocument();

            // Empty states render as neutral cardEmpty text, not magenta/alert styling.
            const emptyNodes = container.querySelectorAll('[class*="cardEmpty"]');
            expect(emptyNodes).toHaveLength(3);
            for (const node of emptyNodes) {
                expect(node.className).not.toMatch(/magenta/);
            }
            // Empty verdict cards stay neutral: no verdict ring or tint.
            expect(container.querySelector('[class*="highlightCard"]')).not.toBeInTheDocument();
            expect(container.querySelector('[class*="magentaCard"]')).not.toBeInTheDocument();
            expect(container.querySelector('[class*="cyanCard"]')).not.toBeInTheDocument();
        });

        it("renders a neutral empty worst-player card even when best and dark horse are present", () => {
            const { container } = render(
                <LineupInsightsPanel insights={buildInsights({ worstPlayer: null })} season={2026} />
            );

            expect(
                screen.getByText("Needs at least two rostered players outside K and DEF before a worst player can be named.")
            ).toBeInTheDocument();
            expect(screen.queryByText("Bench Warmer")).not.toBeInTheDocument();
            expect(screen.queryByText("12.3")).not.toBeInTheDocument();
            // The WORST PLAYER tag itself keeps its magenta identity even though the card body is neutral.
            const tag = screen.getByText("WORST PLAYER");
            expect(tag.className).toMatch(/magenta/);
            const worstCardEmpty = Array.from(container.querySelectorAll('[class*="cardEmpty"]')).find((node) =>
                node.textContent?.includes("Needs at least two")
            );
            expect(worstCardEmpty?.className).not.toMatch(/magenta/);
            expect(container.querySelector('[class*="magentaCard"]')).not.toBeInTheDocument();
            expect(container.querySelector('[class*="highlightCard"]')).toBeInTheDocument();
            expect(container.querySelector('[class*="cyanCard"]')).toBeInTheDocument();
        });

        it("renders a neutral empty best-player card when bestPlayer is null", () => {
            render(<LineupInsightsPanel insights={buildInsights({ bestPlayer: null })} season={2026} />);

            expect(screen.getByText("No players rostered yet.")).toBeInTheDocument();
            expect(screen.queryByText("Justin Jefferson")).not.toBeInTheDocument();
        });

        it("renders a neutral empty dark-horse card when darkHorse is null", () => {
            render(<LineupInsightsPanel insights={buildInsights({ darkHorse: null })} season={2026} />);

            expect(
                screen.getByText(
                    "No rostered QB, RB, WR, or TE outside your best player currently clears the top-20% EPA cutoff for his position."
                )
            ).toBeInTheDocument();
            expect(screen.queryByText("Rising Star")).not.toBeInTheDocument();
        });
    });

    describe("status", () => {
        it("loading keeps the card tags, shows skeletons, and hides the empty-state copy", () => {
            const { container } = render(<LineupInsightsPanel insights={null} season={2026} status="loading" />);

            expect(screen.getByText("LINEUP INSIGHTS")).toBeInTheDocument();
            expect(screen.getByText("BEST PLAYER").className).toMatch(/highlight/);
            expect(screen.getByText("WORST PLAYER").className).toMatch(/magenta/);
            expect(screen.getByText("DARK HORSE").className).toMatch(/cyan/);
            expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
            expect(screen.getByText("Loading…")).toBeInTheDocument();
            // value + name per row (6), plus the open dark horse body on first load:
            // two detail lines, the bar and the rank line (4).
            expect(container.querySelectorAll("[data-skeleton]")).toHaveLength(10);

            expect(screen.queryByText("No players rostered yet.")).not.toBeInTheDocument();
            expect(container.querySelector('[class*="cardEmpty"]')).not.toBeInTheDocument();
        });

        it("loading hides stale insights instead of rendering them", () => {
            render(<LineupInsightsPanel insights={buildInsights()} season={2026} status="loading" />);
            expect(screen.queryByText("Justin Jefferson")).not.toBeInTheDocument();
            expect(screen.queryByText("289.4")).not.toBeInTheDocument();
        });

        it("error shows a single neutral card with a retry that calls onRetry", () => {
            const onRetry = vi.fn();
            render(<LineupInsightsPanel insights={null} season={2026} status="error" onRetry={onRetry} />);

            const alert = screen.getByRole("alert");
            expect(alert).toHaveTextContent("Couldn't load insights.");
            expect(alert.className).not.toMatch(/magenta/);
            expect(screen.queryByText("BEST PLAYER")).not.toBeInTheDocument();

            fireEvent.click(screen.getByRole("button", { name: "RETRY" }));
            expect(onRetry).toHaveBeenCalledTimes(1);
        });

        it.each(["loading", "ready", "error"] as const)("renders the scoring footnote when %s", (status) => {
            render(<LineupInsightsPanel insights={buildInsights()} season={2026} status={status} />);
            expect(
                screen.getByText(/Points are realized 2026 totals recomputed under this league's scoring settings/)
            ).toBeInTheDocument();
            expect(screen.getByText(/Kickers and defenses are scored/)).toBeInTheDocument();
        });

        it("ready renders today's cards", () => {
            render(<LineupInsightsPanel insights={buildInsights()} season={2026} status="ready" />);
            expect(screen.getByText("Justin Jefferson")).toBeInTheDocument();
            expect(screen.queryByText("Loading…")).not.toBeInTheDocument();
        });
    });

    describe("collapsible sections", () => {
        const trigger = (tag: string) => screen.getByRole("button", { name: new RegExp(tag) });
        const scoringButton = () => screen.getByRole("button", { name: /How points are scored/ });
        const BEST_COPY = /Most fantasy points on your roster in 2026 under this league's scoring\./;
        const WORST_COPY = /Lowest scorer on the roster/;
        const DARK_COPY = /Season rushing EPA of 45\.6/;
        const SCORING_COPY = /Points are realized 2026 totals/;

        it("renders the best player sentence with a space between the year and 'under'", () => {
            render(<LineupInsightsPanel insights={buildInsights()} season={2026} />);
            expect(screen.getByText(BEST_COPY).textContent).toContain("2026 under");
        });

        it("keeps tag, value and name visible on every filled card while the detail collapses", () => {
            render(<LineupInsightsPanel insights={buildInsights()} season={2026} />);
            for (const text of ["BEST PLAYER", "289.4", "Justin Jefferson", "WORST PLAYER", "12.3", "Bench Warmer"]) {
                expect(screen.getByText(text)).toBeVisible();
            }
            expect(screen.getByText(BEST_COPY)).not.toBeVisible();
            expect(screen.getByText(WORST_COPY)).not.toBeVisible();
        });

        it("opens the dark horse by default when there is one", () => {
            render(<LineupInsightsPanel insights={buildInsights()} season={2026} />);
            expect(trigger("DARK HORSE")).toHaveAttribute("aria-expanded", "true");
            expect(screen.getByText(DARK_COPY)).toBeVisible();
            expect(screen.getByText(/RB RANK #4 OF 60/)).toBeVisible();
            expect(trigger("BEST PLAYER")).toHaveAttribute("aria-expanded", "false");
            expect(trigger("WORST PLAYER")).toHaveAttribute("aria-expanded", "false");
        });

        it("falls back to the best player when there is no dark horse", () => {
            render(<LineupInsightsPanel insights={buildInsights({ darkHorse: null })} season={2026} />);
            expect(trigger("BEST PLAYER")).toHaveAttribute("aria-expanded", "true");
            expect(screen.getByText(BEST_COPY)).toBeVisible();
        });

        it("opens nothing when there is neither a dark horse nor a best player", () => {
            render(
                <LineupInsightsPanel insights={buildInsights({ darkHorse: null, bestPlayer: null })} season={2026} />
            );
            expect(trigger("WORST PLAYER")).toHaveAttribute("aria-expanded", "false");
            expect(screen.getByText(WORST_COPY)).not.toBeVisible();
            expect(scoringButton()).toHaveAttribute("aria-expanded", "false");
        });

        it("keeps at most one section open, counting the scoring disclosure", () => {
            render(<LineupInsightsPanel insights={buildInsights()} season={2026} />);

            fireEvent.click(trigger("WORST PLAYER"));
            expect(trigger("WORST PLAYER")).toHaveAttribute("aria-expanded", "true");
            expect(screen.getByText(WORST_COPY)).toBeVisible();
            expect(trigger("DARK HORSE")).toHaveAttribute("aria-expanded", "false");
            expect(screen.getByText(DARK_COPY)).not.toBeVisible();

            fireEvent.click(scoringButton());
            expect(scoringButton()).toHaveAttribute("aria-expanded", "true");
            expect(screen.getByText(SCORING_COPY)).toBeVisible();
            expect(trigger("WORST PLAYER")).toHaveAttribute("aria-expanded", "false");
            expect(screen.getAllByRole("button", { expanded: true })).toHaveLength(1);
        });

        it("closes the open section when it is clicked again", () => {
            render(<LineupInsightsPanel insights={buildInsights()} season={2026} />);
            fireEvent.click(trigger("DARK HORSE"));
            expect(trigger("DARK HORSE")).toHaveAttribute("aria-expanded", "false");
            expect(screen.getByText(DARK_COPY)).not.toBeVisible();
            expect(screen.queryAllByRole("button", { expanded: true })).toHaveLength(0);
        });

        it("wires each trigger to its body with aria-controls and shows a +/− sign", () => {
            render(<LineupInsightsPanel insights={buildInsights()} season={2026} />);
            for (const button of [trigger("BEST PLAYER"), trigger("DARK HORSE"), scoringButton()]) {
                const body = document.getElementById(button.getAttribute("aria-controls")!);
                expect(body).not.toBeNull();
                const open = button.getAttribute("aria-expanded") === "true";
                expect(body!.hidden).toBe(!open);
                const sign = button.querySelector('[aria-hidden="true"]');
                expect(sign?.textContent).toBe(open ? "−" : "+");
            }
        });

        it("keeps the scoring disclosure closed by default and opens it on click", () => {
            render(<LineupInsightsPanel insights={buildInsights()} season={2026} />);
            expect(scoringButton()).toHaveAttribute("aria-expanded", "false");
            expect(screen.getByText(SCORING_COPY)).not.toBeVisible();
            fireEvent.click(scoringButton());
            expect(screen.getByText(SCORING_COPY)).toBeVisible();
        });

        it.each(["loading", "error"] as const)("offers the scoring disclosure when %s", (status) => {
            render(<LineupInsightsPanel insights={null} season={2026} status={status} />);
            expect(scoringButton()).toHaveAttribute("aria-expanded", "false");
            fireEvent.click(scoringButton());
            expect(screen.getByText(SCORING_COPY)).toBeVisible();
        });

        it("gives empty verdicts no toggle", () => {
            render(<LineupInsightsPanel insights={null} season={2026} />);
            // Only the scoring disclosure is a button.
            expect(screen.getAllByRole("button")).toEqual([scoringButton()]);
            expect(screen.getByText("No players rostered yet.")).toBeVisible();
        });

        it("applies the default after loading -> ready", () => {
            const { rerender } = render(<LineupInsightsPanel insights={null} season={2026} status="loading" />);
            rerender(<LineupInsightsPanel insights={buildInsights({ darkHorse: null })} season={2026} status="ready" />);
            expect(trigger("BEST PLAYER")).toHaveAttribute("aria-expanded", "true");
            expect(screen.getByText(BEST_COPY)).toBeVisible();
        });

        it("keeps the user's choice through a reload, with placeholders under it", () => {
            const insights = buildInsights();
            const { container, rerender } = render(<LineupInsightsPanel insights={insights} season={2026} />);
            fireEvent.click(trigger("BEST PLAYER"));

            rerender(<LineupInsightsPanel insights={insights} season={2026} status="loading" />);
            // 6 row skeletons + 2 best-player detail lines.
            expect(container.querySelectorAll("[data-skeleton]")).toHaveLength(8);
            const bestRow = screen.getByText("BEST PLAYER").closest('[class*="cards"] > div');
            expect(bestRow?.querySelectorAll("[data-skeleton]")).toHaveLength(4);

            rerender(<LineupInsightsPanel insights={insights} season={2026} status="ready" />);
            expect(trigger("BEST PLAYER")).toHaveAttribute("aria-expanded", "true");
            expect(trigger("DARK HORSE")).toHaveAttribute("aria-expanded", "false");
        });

        it("opens no placeholder body during a reload when the scoring disclosure is open", () => {
            const insights = buildInsights();
            const { container, rerender } = render(<LineupInsightsPanel insights={insights} season={2026} />);
            fireEvent.click(scoringButton());
            rerender(<LineupInsightsPanel insights={insights} season={2026} status="loading" />);
            expect(container.querySelectorAll("[data-skeleton]")).toHaveLength(6);
            expect(scoringButton()).toHaveAttribute("aria-expanded", "true");
        });

        it("opens nothing when the chosen verdict becomes null", () => {
            const { rerender } = render(<LineupInsightsPanel insights={buildInsights()} season={2026} />);
            fireEvent.click(trigger("WORST PLAYER"));
            rerender(<LineupInsightsPanel insights={buildInsights({ worstPlayer: null })} season={2026} />);
            expect(screen.queryAllByRole("button", { expanded: true })).toHaveLength(0);
        });
    });
});
