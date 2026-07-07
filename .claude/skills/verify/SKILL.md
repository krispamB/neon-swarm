---
name: verify
description: Build, run, and drive Neon Swarm to verify changes at the real surface (browser canvas).
---

# Verifying Neon Swarm

Canvas-rendered twin-stick shooter served by Bun. All UI (menus, HUD,
buttons) is drawn on a single `<canvas>` — there is no DOM to query, so
verification is screenshots + coordinate clicks.

## Launch

```bash
PORT=3210 bun run server.ts   # serves index.html + /api/scores; local sqlite fallback, no env needed
```

The `TURSO_DATABASE_URL not set` warning is expected locally — scores go
to `scores.local.db`.

## Drive (Playwright)

Use the pre-installed Chromium: `executablePath: "/opt/pw-browsers/chromium"`.
Viewport 1280×800 gives UI scale `us() = 1`, `s2 = 1`, which makes HUD
coordinates predictable:

- Start game: click canvas center (640, 400) on the menu.
- Pause button: top-right, rect ≈ (1226, 86, 34, 34) → click (1243, 103).
- Restart button: directly below pause → click (1243, 147).
- Keys: `P`/`Escape` pause, `R` restart, `Space` fire, `M` mute, `H` scores.

Coordinate math (see `pauseRect()`/`restartRect()` in `src/game.ts`):
`pad = 24`, size = 34, pause at `x = w - pad - 34 + 4`, `y = pad + 62`.

## What to check

State is only visible in pixels: read WAVE/score from the HUD in
screenshots. A restart shows the player recentered, "WAVE 0/1" and the
wave banner; game over shows the GAME OVER overlay. Wait ~1.5s after
load for fonts/first frame.
