# NEON SWARM

A fast, neon-styled arcade survival shooter that runs in the browser. Fight off an endless swarm, chase a high score, and submit it to a global leaderboard. Built with TypeScript on a Bun server, with a Turso (libSQL) database for scores and an automatic local-SQLite fallback for development.

## Quick start

Requires [Bun](https://bun.sh).

```bash
bun install
bun run dev      # hot-reloading dev server
# or
bun run start    # plain server
```

Then open the printed URL (default `http://localhost:3210`).

## Leaderboard configuration

The leaderboard uses [Turso](https://turso.tech). Copy `.env.example` to `.env` and fill in your credentials:

```bash
turso db create neon-swarm
turso db show neon-swarm --url      # -> TURSO_DATABASE_URL
turso db tokens create neon-swarm   # -> TURSO_AUTH_TOKEN
```

Without those set, the server falls back to a local `scores.local.db` SQLite file so the game still works offline.

## Scripts

- `bun run dev` — hot-reloading dev server
- `bun run start` — start the server
- `bun run typecheck` — type-check with `tsc --noEmit`

## Project layout

- `index.html` — canvas host page
- `server.ts` — Bun HTTP server + leaderboard API
- `src/` — game modules (`game`, `player`, `entities`, `grid`, `particles`, `input`, `audio`, `scores`, `util`, `main`)

## Controls

Move with your mouse or touch; the swarm hunts you and you fire automatically. Survive, rack up score, submit your name.
