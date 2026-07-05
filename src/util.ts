export const TAU = Math.PI * 2;

export function rand(a = 1, b?: number): number {
  return b === undefined ? Math.random() * a : a + Math.random() * (b - a);
}

export function randInt(a: number, b: number): number {
  return Math.floor(rand(a, b + 1));
}

export function choose<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Frame-rate independent exponential damping factor. */
export function damp(rate: number, dt: number): number {
  return Math.exp(-rate * dt);
}

export function dist2(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return dx * dx + dy * dy;
}

export const PALETTE = {
  bg: "#05060f",
  player: "#45f5ff",
  bullet: "#fff7c2",
  bulletGlow: "#ffd84d",
  wander: "#b44dff",
  chaser: "#ff4dd2",
  weaver: "#7dff5e",
  splitter: "#ffb02e",
  mini: "#ffcf6e",
  hunter: "#ff3b4d",
  life: "#ff6ad5",
  text: "#e8ecff",
  dim: "#8a93c9",
} as const;
