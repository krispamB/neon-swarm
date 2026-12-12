import { clamp, damp, PALETTE, rand } from "./util";
import { glowSprite } from "./particles";
import type { Input } from "./input";
import type { Particles } from "./particles";

const ACCEL = 2600;
const FRICTION = 4.2;
const MAX_SPEED = 430;

export class Player {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  aim = 0;
  r = 11;
  fireCd = 0;
  invuln = 0;
  overdrive = 0;

  reset(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.fireCd = 0;
    this.invuln = 2.5;
    this.overdrive = 0;
  }

  update(dt: number, input: Input, w: number, h: number, particles: Particles): void {
    let ax = 0;
    let ay = 0;
    if (input.down("KeyW") || input.down("ArrowUp")) ay -= 1;
    if (input.down("KeyS") || input.down("ArrowDown")) ay += 1;
    if (input.down("KeyA") || input.down("ArrowLeft")) ax -= 1;
    if (input.down("KeyD") || input.down("ArrowRight")) ax += 1;
    const ma = input.moveAxis;
    if (ma) {
      ax += ma.x;
      ay += ma.y;
    }
    const len = Math.hypot(ax, ay);
    // only clamp — partial thumbstick deflection stays analog
    if (len > 1) {
      ax /= len;
      ay /= len;
    }
    this.vx += ax * ACCEL * dt;
    this.vy += ay * ACCEL * dt;
    const f = damp(FRICTION, dt);
    this.vx *= f;
    this.vy *= f;
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > MAX_SPEED) {
      this.vx = (this.vx / sp) * MAX_SPEED;
      this.vy = (this.vy / sp) * MAX_SPEED;
    }
    this.x = clamp(this.x + this.vx * dt, this.r, w - this.r);
    this.y = clamp(this.y + this.vy * dt, this.r, h - this.r);
    const aa = input.aimAxis;
    if (aa) {
      this.aim = Math.atan2(aa.y, aa.x);
    } else if (!input.isTouch && input.hasMousePosition) {
      this.aim = Math.atan2(input.mouseY - this.y, input.mouseX - this.x);
    } else if (!input.isTouch && len > 0) {
      this.aim = Math.atan2(ay, ax);
    }
    this.fireCd -= dt;
    this.invuln -= dt;
    this.overdrive = Math.max(0, this.overdrive - dt);

    if (len > 0 && Math.random() < 0.85) {
      const back = Math.atan2(this.vy, this.vx) + Math.PI;
      const a = back + rand(-0.4, 0.4);
      particles.spawn({
        x: this.x + Math.cos(back) * 10,
        y: this.y + Math.sin(back) * 10,
        vx: Math.cos(a) * 160,
        vy: Math.sin(a) * 160,
        life: 0,
        maxLife: rand(0.15, 0.35),
        size: 1.6,
        color: PALETTE.player,
        drag: 3,
      });
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    const blink = this.invuln > 0 && Math.floor(this.invuln * 12) % 2 === 0;
    const base = blink ? 0.35 : 1;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.5 * base;
    ctx.drawImage(glowSprite(PALETTE.player), -26, -26, 52, 52);
    ctx.rotate(this.aim);
    for (const [lw, alpha] of [
      [7, 0.22],
      [2.2, 1],
    ] as const) {
      ctx.lineWidth = lw;
      ctx.strokeStyle = PALETTE.player;
      ctx.lineJoin = "round";
      ctx.globalAlpha = base * alpha;
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(-10, -9);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-10, 9);
      ctx.closePath();
      ctx.stroke();
    }
    if (this.overdrive > 0) {
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = PALETTE.bulletGlow;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2 * Math.min(1, this.overdrive / 8));
      ctx.stroke();
    }
    ctx.restore();
  }
}
