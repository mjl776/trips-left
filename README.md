## Overview

**Live site:** [www.tripsleft.com](https://www.tripsleft.com)

This application is a fantasy football optimizer that uses advanced metrics the average fan might not look at to help you identify the key players in your lineup.

## Features

- **Create your own lineup** — start from a mock league with a default roster, or import a real Sleeper league, then fill starter slots from the full player pool with server-validated slot eligibility.
- **Manage your lineup** — view starters and bench, and add, remove, or swap players with live roster updates.
- **Lineup insights** — surfaces your roster's best and worst scorers, plus a "dark horse" pick: a rostered player whose season EPA clears the top-20% threshold for their position, shown with percentile and position rank (see [What is EPA?](#what-is-epa)).
- **Weather splits on player profiles** — clicking a player opens their profile card, which includes a Weather Splits section showing how they perform in extreme heat (85°F+ at kickoff) and extreme cold (32°F or below) compared with their usual games. Each Hot and Cold panel shows games played, yards and EPA per game, the change versus the player's baseline (Normal and Indoor games combined), and a percentile ranking that change against others at the same position. Kickers show FG% instead. Data covers each player's whole career (every regular-season game since 2005); a player needs at least 3 games in a condition to be ranked.
- **Trade simulator** — compare two players for value, efficiency, and ROI, backed by a Monte Carlo bootstrap simulation that resamples 10,000 iterations of real weekly scoring history to estimate expected point delta, win probability, and a p10/p50/p90 outcome range.

## What is EPA?

**EPA (Expected Points Added)** measures how much a single play changes a team's expected points on that drive. Every down, distance and field position has an expected-points value based on historical outcomes; a play's EPA is the expected points after it minus the expected points before it. A 3-yard run on 3rd-and-2 adds value, while a 3-yard run on 3rd-and-8 loses it, even though both gain the same yards. That makes EPA a better measure of real impact than raw yardage or fantasy points.

### How the dark horse uses EPA

1. Each skill position is judged on one EPA stat: **passing EPA** for QBs, **rushing EPA** for RBs, and **receiving EPA** for WRs and TEs. Kickers and team defenses are not eligible.
2. A player's EPA for that stat is summed across the season.
3. That total is compared against every player at the same position league-wide, and the cutoff for the **top 20%** is found.
4. Among your rostered players who clear that cutoff (excluding your best scorer, who is already highlighted), the dark horse is the one who beats it by the widest margin. Their position rank and percentile are shown alongside.

The idea is to surface a player whose underlying efficiency is elite even if their fantasy points haven't caught up yet.

## System Design

```
┌─────────────────────────────┐
│          Frontend           │
│    Next.js 16 + React 19    │
│   www.tripsleft.com (Vercel)│
└──────────────┬──────────────┘
               │  REST / JSON over fetch
               ▼
┌─────────────────────────────┐
│           Backend           │
│      NestJS (Node.js)       │
│ trips-left-production.up.   │
│    railway.app (Railway)    │
└──────────┬───────────┬──────┘
           │           │  REST / JSON (SIMULATION_SERVICE_URL)
           │           ▼
           │  ┌─────────────────────────────┐
           │  │     Simulation Service      │
           │  │     FastAPI (Python)        │
           │  │ stateless Monte Carlo trade │
           │  │  simulator (Railway)        │
           │  └─────────────────────────────┘
           │  SQL via Prisma ORM
           ▼
┌─────────────────────────────┐
│           Database          │
│    PostgreSQL (Supabase)    │
└─────────────────────────────┘
```

The simulation service is stateless, has no database access or credentials, and is only reachable from the backend (`backend/src/trade`) — never directly from the frontend. It powers the trade simulator by running a bootstrap-resampling Monte Carlo simulation over two players' weekly fantasy-point histories. See [`simulation-service/README.md`](./simulation-service/README.md) for details.

## Deployment

- **Frontend** — hosted on [Vercel](https://vercel.com): [https://www.tripsleft.com](https://www.tripsleft.com)
- **Backend** — hosted on [Railway](https://railway.app): [https://trips-left-production.up.railway.app](https://trips-left-production.up.railway.app)
- **Simulation Service** — hosted on [Railway](https://railway.app), deployed via Dockerfile; reached by the backend through the `SIMULATION_SERVICE_URL` env var

## Inspiration Behind the App

For me, I have never formally won a fantasy football league but have always wanted to find a way to gain a unique edge on my competitors. I came up with the app idea of Trips Left that would help inspire to discover how I can identify the weakspots on my team and also acquire players who excel in advanced metrics.

## What does Trips Left Mean?

Trips Left specifically is a football formation for alignment. It means three receivers lined up on the left side of the offensive formation (the strong side is to the left), with one receiver on the right. "Trips" refers to the three-receiver bunch — the trio.

The idea behind the name of the app is it is intended to help figure out your fantasy teams objectives and how you can find the right team to align with your goals for the fantasy season.