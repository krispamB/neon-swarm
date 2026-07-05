interface GridPoint {
  x: number;
  y: number;
  ox: number;
  oy: number;
  vx: number;
  vy: number;
}

/**
 * A grid of points on springs. Explosions shove points away from their
 * anchors; springs pull them back, producing the signature warp ripple.
 */
export class WarpGrid {
  spacing: number;
  cols = 0;
  rows = 0;
  points: GridPoint[] = [];

  constructor(w: number, h: number, spacing = 52) {
    this.spacing = spacing;
    this.resize(w, h);
  }

  resize(w: number, h: number): void {
    this.cols = Math.ceil(w / this.spacing) + 2;
    this.rows = Math.ceil(h / this.spacing) + 2;
    this.points = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const x = (c - 0.5) * this.spacing;
        const y = (r - 0.5) * this.spacing;
        this.points.push({ x, y, ox: x, oy: y, vx: 0, vy: 0 });
      }
    }
  }

  /** Push points radially away from (x, y). Negative strength pulls inward. */
  shock(x: number, y: number, radius: number, strength: number): void {
    const r2 = radius * radius;
    for (const p of this.points) {
      const dx = p.x - x;
      const dy = p.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2 || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const f = (1 - d / radius) * strength;
      p.vx += (dx / d) * f;
      p.vy += (dy / d) * f;
    }
  }

  pull(x: number, y: number, radius: number, strength: number): void {
    this.shock(x, y, radius, -strength);
  }

  update(dt: number): void {
    const k = 60;
    const dampF = Math.exp(-3.5 * dt);
    for (const p of this.points) {
      p.vx += (p.ox - p.x) * k * dt;
      p.vy += (p.oy - p.y) * k * dt;
      p.vx *= dampF;
      p.vy *= dampF;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(70, 80, 180, 0.28)";
    ctx.beginPath();
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols - 1; c++) {
        const a = this.points[r * this.cols + c]!;
        const b = this.points[r * this.cols + c + 1]!;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
    }
    for (let c = 0; c < this.cols; c++) {
      for (let r = 0; r < this.rows - 1; r++) {
        const a = this.points[r * this.cols + c]!;
        const b = this.points[(r + 1) * this.cols + c]!;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
    }
    ctx.stroke();
    // displaced points glow brighter
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgba(90, 120, 255, 0.5)";
    for (const p of this.points) {
      const dx = p.x - p.ox;
      const dy = p.y - p.oy;
      const d2 = dx * dx + dy * dy;
      if (d2 > 4) {
        const s = Math.min(3.5, 1 + d2 * 0.002);
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
    }
    ctx.restore();
  }
}
