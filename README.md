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
- `bun run build` — bundle the static site into `dist/`
- `bun run typecheck` — type-check with `tsc --noEmit`

## Deploying to Netlify

The app is set up for Netlify out of the box (`netlify.toml`):

- **Static frontend** — `bun run build` bundles `index.html` and the `src/`
  TypeScript into `dist/`, which Netlify publishes.
- **Leaderboard API** — `netlify/functions/scores.mts` is a serverless
  function mapped to `/api/scores`, so the client's existing fetch calls work
  unchanged.

Netlify's serverless functions are stateless, so the local SQLite fallback
isn't available there — **a Turso database is required in production**. Set
these environment variables in your Netlify site (Site settings → Environment
variables):

- `TURSO_DATABASE_URL`
- `TURSO_AUTH_TOKEN`

Then deploy:

```bash
# one-off from the CLI
netlify deploy --build --prod

# or connect the GitHub repo in the Netlify UI for automatic deploys
```

Without the Turso variables set, the game still loads and plays; only the
online leaderboard returns a 503.

## Project layout

- `index.html` — canvas host page
- `server.ts` — Bun HTTP server + leaderboard API
- `src/` — game modules (`game`, `player`, `entities`, `grid`, `particles`, `input`, `audio`, `scores`, `util`, `main`)

## Dead Air campaign

Choose Campaign to start a five-mission 3D rescue story. Each sector has an optional recording. Each completed objective creates a checkpoint. You can replay unlocked sectors from the briefing screen. The campaign requires WebGL 2.

- Steer with the mouse or arrow keys. If the browser declines mouse capture, drag to steer.
- Use WASD to fly and strafe, E/Q to rise and dive, and Shift to boost. Hold R to point toward the next waypoint and use W for thrust.
- Hold left click or Space to fire. Close to 78 metres to break through shields. Press X to repel nearby creatures and clear hostile projectiles.
- Press Tab to pause and open the tactical map. Drag to rotate it. White diamonds mark detours around obstacles and gold marks a hidden signal.
- Press P to pause, M to mute, or F to toggle fullscreen. Touch players can use the two sticks and on-screen buttons.

## Arcade controls

Move with WASD or the arrow keys, aim with the mouse, and hold left click or Space to fire. On touchscreens, drag on the left to move and on the right to aim and fire. Use P or Escape to pause, R to restart, M to mute, and F for fullscreen where available.

On mobile, the title screen and pause menu let you switch Arcade between 2D Canvas and 3D WebGL without resetting the run. Phones default to 2D and desktops to 3D. The browser remembers your selection. The production build loads Three.js on demand.

Every third wave brings a Sentinel. Watch for the contracting orange ring before its radial attack. Defeat it to collect a triple-shot pickup.


## Pilot accounts and saves

Choose **Sign in** and **Create account** on the title screen to sync campaign progress. Choose **Include this device’s guest progress** to merge an existing guest save. Pilot names are case-insensitive. Keep your password safe as there is no password recovery flow.

Choose **Continue** in a mission briefing to fly from the last completed objective with a fresh hull. Checkpoints preserve objective progress, mission unlocks and echoes. Combat restarts on resume. Replay and concurrent saves keep the furthest checkpoint in each mission.

Guest progress stays in the current browser. The downloadable offline edition supports guest saves. The hosted game uses the same database configuration as the leaderboard. Bun uses `scores.local.db` locally. Netlify requires `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` with table creation and write access for `/api/account`. Serve the game over HTTPS in production. Sessions expire after 30 days.
