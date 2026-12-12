import { clamp, PALETTE, rand, TAU } from "./util";
import { glowSprite } from "./particles";

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

export type EnemyKind = "wander" | "chaser" | "weaver" | "splitter" | "mini" | "hunter" | "sentinel";

export interface Enemy {
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  r: number;
  color: string;
  score: number;
  /** Fade-in warning; the enemy is inert and invulnerable while > 0. */
  spawnT: number;
  t: number;
  seed: number;
  angle: number;
}

const SPAWN_WARNING = 0.9;

const DEFS: Record<EnemyKind, { hp: number; r: number; color: string; score: number; speed: number }> = {
  wander: { hp: 1, r: 13, color: PALETTE.wander, score: 50, speed: 120 },
  chaser: { hp: 1, r: 12, color: PALETTE.chaser, score: 100, speed: 190 },
  weaver: { hp: 2, r: 12, color: PALETTE.weaver, score: 150, speed: 210 },
  splitter: { hp: 2, r: 17, color: PALETTE.splitter, score: 200, speed: 95 },
  mini: { hp: 1, r: 8, color: PALETTE.mini, score: 25, speed: 260 },
  sentinel: { hp: 36, r: 48, color: "#ff632a", score: 1500, speed: 82 },
  hunter: { hp: 3, r: 14, color: PALETTE.hunter, score: 300, speed: 300 },
};

export function makeEnemy(kind: EnemyKind, x: number, y: number): Enemy {
  const d = DEFS[kind];
  const angle = rand(TAU);
  return {
    kind,
    x,
    y,
    vx: kind === "wander" ? Math.cos(angle) * d.speed : 0,
    vy: kind === "wander" ? Math.sin(angle) * d.speed : 0,
    hp: d.hp,
    r: d.r,
    color: d.color,
    score: d.score,
    spawnT: kind === "mini" ? 0.3 : SPAWN_WARNING,
    t: rand(10),
    seed: rand(TAU),
    angle,
  };
}

function enemySpeed(e: Enemy, wave: number): number {
  return DEFS[e.kind].speed * (1 + Math.min(0.5, (wave - 1) * 0.04));
}

export function updateEnemy(
  e: Enemy,
  dt: number,
  px: number,
  py: number,
  w: number,
  h: number,
  wave: number,
): void {
  e.t += dt;
  if (e.spawnT > 0) {
    e.spawnT -= dt;
    return;
  }
  const sp = enemySpeed(e, wave);
  switch (e.kind) {
    case "wander": {
      const heading = Math.atan2(e.vy, e.vx) + rand(-2.4, 2.4) * dt;
      e.vx = Math.cos(heading) * sp;
      e.vy = Math.sin(heading) * sp;
      e.angle += 0.9 * dt;
      break;
    }
    case "chaser":
    case "mini":
    case "hunter": {
      const steer = e.kind === "hunter" ? 5 : 2.8;
      const d = Math.hypot(px - e.x, py - e.y) || 1;
      const t = Math.min(1, steer * dt);
      e.vx += (((px - e.x) / d) * sp - e.vx) * t;
      e.vy += (((py - e.y) / d) * sp - e.vy) * t;
      e.angle = Math.atan2(e.vy, e.vx);
      break;
    }
    case "sentinel": {
      const bearing = Math.atan2(py - e.y, px - e.x);
      const orbit = Math.sin(e.t * 0.65) * 1.35;
      e.vx = Math.cos(bearing + orbit) * sp;
      e.vy = Math.sin(bearing + orbit) * sp;
      e.angle += dt * 0.7;
      break;
    }
    case "weaver": {
      const a = Math.atan2(py - e.y, px - e.x) + Math.sin(e.t * 5 + e.seed) * 1.1;
      e.vx = Math.cos(a) * sp;
      e.vy = Math.sin(a) * sp;
      e.angle += 5 * dt;
      break;
    }
    case "splitter": {
      const d = Math.hypot(px - e.x, py - e.y) || 1;
      const t = Math.min(1, 1.2 * dt);
      e.vx += (((px - e.x) / d) * sp - e.vx) * t;
      e.vy += (((py - e.y) / d) * sp - e.vy) * t;
      e.angle += 1.3 * dt;
      break;
    }
  }
  e.x += e.vx * dt;
  e.y += e.vy * dt;
  if (e.x < e.r) {
    e.x = e.r;
    e.vx = Math.abs(e.vx);
  } else if (e.x > w - e.r) {
    e.x = w - e.r;
    e.vx = -Math.abs(e.vx);
  }
  if (e.y < e.r) {
    e.y = e.r;
    e.vy = Math.abs(e.vy);
  } else if (e.y > h - e.r) {
    e.y = h - e.r;
    e.vy = -Math.abs(e.vy);
  }
}

export function renderEnemy(ctx: CanvasRenderingContext2D, e: Enemy): void {
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.globalCompositeOperation = "lighter";
  if (e.spawnT > 0) {
    // spawn warning: contracting ring + ghost of the incoming shape
    const p = clamp(1 - e.spawnT / SPAWN_WARNING, 0, 1);
    ctx.strokeStyle = e.color;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.55 * p;
    ctx.beginPath();
    ctx.arc(0, 0, e.r + (1 - p) * 30, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 0.4 * p;
    strokeShape(ctx, e, 1.6);
    ctx.restore();
    return;
  }
  ctx.globalAlpha = 0.4;
  const gs = e.r * 4;
  ctx.drawImage(glowSprite(e.color), -gs / 2, -gs / 2, gs, gs);
  for (const [lw, alpha] of [
    [6, 0.22],
    [2, 1],
  ] as const) {
    ctx.globalAlpha = alpha;
    strokeShape(ctx, e, lw);
  }
  ctx.restore();
}

function strokeShape(ctx: CanvasRenderingContext2D, e: Enemy, lineWidth: number): void {
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = e.color;
  ctx.lineJoin = "round";
  ctx.beginPath();
  const r = e.r;
  switch (e.kind) {
    case "sentinel":
      tracePoly(ctx, 6, r, e.angle);
      ctx.closePath();
      tracePoly(ctx, 6, r * 0.72, -e.angle);
      ctx.closePath();
      tracePoly(ctx, 6, r * 0.35, e.angle);
      break;
    case "wander":
      tracePoly(ctx, 4, r * 1.15, e.angle * 0.6);
      break;
    case "chaser":
      tracePoly(ctx, 3, r * 1.2, e.angle);
      break;
    case "mini":
      tracePoly(ctx, 3, r * 1.25, e.angle);
      break;
    case "splitter":
      tracePoly(ctx, 5, r, e.angle);
      break;
    case "weaver":
      tracePoints(
        ctx,
        [
          [r * 1.5, 0],
          [0, -r * 0.75],
          [-r * 1.5, 0],
          [0, r * 0.75],
        ],
        e.angle,
      );
      break;
    case "hunter":
      tracePoints(
        ctx,
        [
          [r * 1.5, 0],
          [-r, -r * 0.85],
          [-r * 0.45, 0],
          [-r, r * 0.85],
        ],
        e.angle,
      );
      break;
  }
  ctx.closePath();
  ctx.stroke();
}

function tracePoly(ctx: CanvasRenderingContext2D, n: number, r: number, rot: number): void {
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
}

function tracePoints(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  rot: number,
): void {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  for (let i = 0; i < pts.length; i++) {
    const [lx, ly] = pts[i]!;
    const x = lx * c - ly * s;
    const y = lx * s + ly * c;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
}
