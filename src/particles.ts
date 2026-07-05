import { rand, TAU } from "./util";

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  drag: number;
}

interface BurstOpts {
  count?: number;
  speed?: number;
  size?: number;
  life?: number;
}

const MAX_PARTICLES = 2500;

const spriteCache = new Map<string, HTMLCanvasElement>();

/** Pre-rendered radial glow sprite, white-hot core fading to `color`. */
export function glowSprite(color: string): HTMLCanvasElement {
  let c = spriteCache.get(color);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,0.9)");
  grad.addColorStop(0.25, color);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  spriteCache.set(color, c);
  return c;
}

export class Particles {
  list: Particle[] = [];

  spawn(p: Particle): void {
    if (this.list.length < MAX_PARTICLES) this.list.push(p);
  }

  burst(x: number, y: number, color: string, opts: BurstOpts = {}): void {
    const count = opts.count ?? 18;
    for (let i = 0; i < count; i++) {
      const a = rand(TAU);
      const sp = rand(0.2, 1) * (opts.speed ?? 320);
      this.spawn({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0,
        maxLife: rand(0.35, 1) * (opts.life ?? 0.8),
        size: rand(0.5, 1.3) * (opts.size ?? 2.4),
        color,
        drag: rand(1.5, 4),
      });
    }
  }

  update(dt: number): void {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i]!;
      p.life += dt;
      if (p.life >= p.maxLife) {
        l[i] = l[l.length - 1]!;
        l.pop();
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "#ffffff";
    for (const p of this.list) {
      const t = 1 - p.life / p.maxLife;
      const s = p.size * (0.5 + t) * 6;
      ctx.globalAlpha = t * 0.85;
      ctx.drawImage(glowSprite(p.color), p.x - s / 2, p.y - s / 2, s, s);
      ctx.globalAlpha = t * 0.6;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}
