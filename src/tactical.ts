import type { Sortie } from "./sortie";

type Point = { x: number; y: number; depth: number };
type Project = (x: number, y: number, z: number) => Point;

const FLOOR = -80;
const CYAN = "#73eafe";
const WHITE = "#dbfcff";
const MUTED = "#83aabc";
const GOLD = "#eec57d";
const RED = "#ff798b";
const BOX_EDGES = [
  [0, 1],
  [1, 3],
  [3, 2],
  [2, 0],
  [4, 5],
  [5, 7],
  [7, 6],
  [6, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
] as const;

function trace(ctx: CanvasRenderingContext2D, points: Point[], closed = false): void {
  ctx.beginPath();
  ctx.moveTo(points[0]!.x, points[0]!.y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  if (closed) ctx.closePath();
}

function ring(ctx: CanvasRenderingContext2D, point: Point, radius: number): void {
  ctx.beginPath();
  ctx.arc(point.x, point.y, radius, 0, 2 * Math.PI);
  ctx.stroke();
}

function diamond(ctx: CanvasRenderingContext2D, point: Point, radius: number): void {
  const { x, y } = point;
  ctx.beginPath();
  ctx.moveTo(x, y - radius);
  ctx.lineTo(x + radius, y);
  ctx.lineTo(x, y + radius);
  ctx.lineTo(x - radius, y);
  ctx.closePath();
}

function floorGrid(ctx: CanvasRenderingContext2D, p: Project): void {
  const corners = [
    [-180, -160],
    [180, -160],
    [180, 160],
    [-180, 160],
  ] as const;
  trace(
    ctx,
    corners.map(([x, z]) => p(x, FLOOR, z)),
    true,
  );
  ctx.fillStyle = "rgba(19, 57, 79, .19)";
  ctx.fill();
  ctx.strokeStyle = "rgba(108, 221, 247, .33)";
  ctx.stroke();

  ctx.strokeStyle = "rgba(108, 221, 247, .13)";
  ctx.beginPath();
  const line = (x: number, y: number, z: number, xx: number, yy: number, zz: number): void => {
    const a = p(x, y, z);
    const b = p(xx, yy, zz);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  };
  for (let x = -160; x <= 160; x += 40) line(x, FLOOR, -160, x, FLOOR, 160);
  for (let z = -120; z <= 120; z += 40) line(-180, FLOOR, z, 180, FLOOR, z);
  for (const [x, z] of corners) line(x, FLOOR, z, x, 80, z);
  ctx.stroke();

  ctx.fillStyle = "rgba(132, 224, 246, .34)";
  for (const [x, z] of corners) {
    const point = p(x, 80, z);
    ctx.fillRect(point.x - 1, point.y - 1, 2, 2);
  }
  const north = p(0, FLOOR, -160);
  ctx.font = '10px "Space Mono", monospace';
  ctx.textAlign = "center";
  ctx.fillText("N", north.x, north.y - 6);
  ctx.textAlign = "left";
}

function hulls(ctx: CanvasRenderingContext2D, f: Sortie, p: Project, sin: number, cos: number): void {
  const hulls = f.walls
    .map((box) => ({
      depth: p(box.min.x + box.max.x, box.min.y + box.max.y, box.min.z + box.max.z).depth,
      points: [
        p(box.min.x, box.min.y, box.min.z),
        p(box.max.x, box.min.y, box.min.z),
        p(box.min.x, box.min.y, box.max.z),
        p(box.max.x, box.min.y, box.max.z),
        p(box.min.x, box.max.y, box.min.z),
        p(box.max.x, box.max.y, box.min.z),
        p(box.min.x, box.max.y, box.max.z),
        p(box.max.x, box.max.y, box.max.z),
      ],
    }))
    .sort((a, b) => a.depth - b.depth);
  const visible = [
    { corners: sin > 0 ? [1, 3, 7, 5] : [0, 2, 6, 4], fill: "rgba(17, 53, 76, .43)" },
    { corners: cos > 0 ? [2, 3, 7, 6] : [0, 1, 5, 4], fill: "rgba(24, 62, 82, .46)" },
    { corners: [4, 5, 7, 6], fill: "rgba(33, 77, 91, .63)" },
  ];
  for (const { points } of hulls) {
    ctx.beginPath();
    for (const [a, b] of BOX_EDGES) {
      ctx.moveTo(points[a]!.x, points[a]!.y);
      ctx.lineTo(points[b]!.x, points[b]!.y);
    }
    ctx.strokeStyle = "rgba(99, 202, 235, .19)";
    ctx.stroke();
    for (const face of visible) {
      trace(
        ctx,
        face.corners.map((index) => points[index]!),
        true,
      );
      ctx.fillStyle = face.fill;
      ctx.fill();
      ctx.strokeStyle = "rgba(115, 223, 250, .51)";
      ctx.stroke();
    }
  }
}

function stem(ctx: CanvasRenderingContext2D, point: Point, floor: Point, color: string): void {
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.45;
  ctx.setLineDash([2, 4]);
  trace(ctx, [floor, point]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.fillRect(floor.x - 1, floor.y - 1, 2, 2);
}

function secretRegion(ctx: CanvasRenderingContext2D, f: Sortie, p: Project): void {
  if (f.collected) return;
  const cell = (value: number): number => Math.round(value / 32) * 32;
  const { x, y, z } = f.memory.pos;
  const sx = cell(x);
  const sy = cell(y);
  const sz = cell(z);
  const radius = 28;
  const floor = p(sx, FLOOR, sz);
  stem(ctx, p(sx, sy, sz), floor, GOLD);
  const perimeter = Array.from({ length: 32 }, (_, i) => {
    const angle = (i * Math.PI) / 16;
    return p(sx + Math.cos(angle) * radius, sy, sz + Math.sin(angle) * radius);
  });
  trace(ctx, perimeter, true);
  ctx.fillStyle = "rgba(238, 197, 125, .12)";
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.globalAlpha = 0.8;
  ctx.setLineDash([3, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

function trajectory(ctx: CanvasRenderingContext2D, f: Sortie, p: Project): void {
  if (!f.route.length) return;
  const points = [f.origin, ...f.route].map((v) => p(v.x, v.y, v.z));
  trace(ctx, points);
  ctx.strokeStyle = "rgba(9, 26, 45, .9)";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = CYAN;
  ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = 1;
  ctx.strokeStyle = CYAN;
  ctx.fillStyle = "#0a1928";
  for (const point of points.slice(1, -1)) {
    diamond(ctx, point, 3.5);
    ctx.fill();
    ctx.stroke();
  }
}

function contacts(ctx: CanvasRenderingContext2D, f: Sortie, p: Project): void {
  const contact = (pos: { x: number; y: number; z: number }, color: string, size = 5, open = false) => {
    const point = p(pos.x, pos.y, pos.z);
    stem(ctx, point, p(pos.x, FLOOR, pos.z), color);
    ctx.strokeStyle = ctx.fillStyle = color;
    if (open) ring(ctx, point, size);
    else {
      diamond(ctx, point, size);
      ctx.fill();
    }
  };
  for (const b of f.weave.bells) if (b.active >= 0) contact(b.pos, "#ff853f");
  for (const c of f.weave.civilians) if (c.state === "trapped") contact(c.pos, "#80ffa2");
  if (f.weave.revealed) contact(f.weave.spider, "#ee98ff", 8);
  if (f.weave.scan > 5) for (const n of f.weave.nets) if (!n.broken) contact(n.pos, "#ee98ff", 10, true);
  for (const b of f.sites.keys()) {
    if (b === f.target) continue;
    if (f.discovered.has(b)) contact(b.pos, b.max > 1 ? RED : CYAN);
    else contact(f.region(b), CYAN, 14, true);
  }
  for (const body of f.bodies) {
    if (body.kind !== "wraith") continue;
    const { x, y, z } = body.pos;
    const point = p(x, y, z);
    stem(ctx, point, p(x, FLOOR, z), RED);
    diamond(ctx, point, 4.5);
    ctx.fillStyle = "#401f33";
    ctx.fill();
    ctx.strokeStyle = RED;
    ctx.stroke();
  }
}

function objective(ctx: CanvasRenderingContext2D, f: Sortie, p: Project, w: number): void {
  const { x, y, z } = f.bearing;
  const point = p(x, y, z);
  const hostile = f.target.kind === "queen" || f.target.kind === "nest";
  stem(ctx, point, p(x, FLOOR, z), hostile ? RED : CYAN);
  ctx.strokeStyle = CYAN;
  ring(ctx, point, f.charted ? 11 : 21);
  diamond(ctx, point, 5.5);
  ctx.fillStyle = hostile ? RED : CYAN;
  ctx.fill();
  ctx.font = '11px "Space Mono", monospace';
  const name = f.destination.toUpperCase();
  const label = f.charted ? `${name} · ${Math.round(f.distance)} M` : `SEARCH · ${name}`;
  const width = ctx.measureText(label).width + 14;
  const labelX = Math.max(8, Math.min(w - width - 8, point.x + 15));
  const labelY = Math.max(77, point.y - 31);
  ctx.fillStyle = "rgba(8, 22, 37, .94)";
  ctx.fillRect(labelX, labelY, width, 21);
  ctx.fillStyle = CYAN;
  ctx.fillRect(labelX, labelY, 2, 21);
  ctx.fillStyle = WHITE;
  ctx.fillText(label, labelX + 8, labelY + 14);
}

function pilot(ctx: CanvasRenderingContext2D, f: Sortie, p: Project): void {
  const { x, y, z } = f.origin;
  const heading = f.forward;
  const point = p(x, y, z);
  const direction = p(x + heading.x * 20, y + heading.y * 20, z + heading.z * 20);
  stem(ctx, point, p(x, FLOOR, z), WHITE);
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.rotate(Math.atan2(direction.y - point.y, direction.x - point.x));
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-7, -6);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-7, 6);
  ctx.closePath();
  ctx.shadowBlur = 12;
  ctx.shadowColor = CYAN;
  ctx.fillStyle = WHITE;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#0b2637";
  ctx.stroke();
  ctx.restore();
}

function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let label = text;
  while (label.length && ctx.measureText(`${label}…`).width > width) label = label.slice(0, -1);
  return `${label}…`;
}

function furniture(ctx: CanvasRenderingContext2D, f: Sortie, w: number, h: number): void {
  const margin = w < 560 ? 18 : 34;
  const right = w - margin;
  const width = Math.max(100, w - 160 - margin);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = CYAN;
  ctx.fillRect(margin, 24, 26, 2);
  ctx.font = `${w < 480 ? 17 : 26}px Orbitron, sans-serif`;
  ctx.fillStyle = WHITE;
  ctx.fillText(fit(ctx, "TACTICAL MAP", width), margin, w < 480 ? 48 : 54);
  ctx.font = '10px "Space Mono", monospace';
  ctx.fillStyle = MUTED;
  ctx.fillText(fit(ctx, f.mission.sector.toUpperCase(), width), margin, w < 480 ? 67 : 75);

  const narrow = w < 810;
  const legendY = h - (narrow ? 44 : 30);
  ctx.strokeStyle = "rgba(112, 224, 242, .25)";
  ctx.beginPath();
  ctx.moveTo(margin, legendY - 19);
  ctx.lineTo(right, legendY - 19);
  ctx.stroke();
  ctx.font = '10px "Space Mono", monospace';
  let x = margin;
  const items = [
    [WHITE, "PILOT"],
    [CYAN, "ROUTE"],
    [RED, "HOSTILE"],
    [GOLD, "SIGNAL"],
    ["#80ffa2", "CREW"],
    ["#ff853f", "DECOY"],
    ["#ee98ff", "WIDOW"],
  ] as const;
  for (const [color, label] of items) {
    if (label === "SIGNAL" && f.collected) continue;
    if (x > right - 56) break;
    ctx.fillStyle = color;
    diamond(ctx, { x: x + 3, y: legendY - 3, depth: 0 }, 3);
    ctx.fill();
    ctx.fillStyle = MUTED;
    ctx.fillText(label, x + 12, legendY);
    x += 12 + ctx.measureText(label).width + (narrow ? 10 : 18);
  }
  ctx.fillStyle = WHITE;
  ctx.textAlign = narrow ? "left" : "right";
  ctx.fillText("DRAG TO ROTATE", narrow ? margin : right, narrow ? h - 20 : legendY);
}

export function tactical(ctx: CanvasRenderingContext2D, f: Sortie, yaw: number): void {
  const w = innerWidth;
  const h = innerHeight;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1;
  ctx.lineJoin = "round";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(3, 11, 24, .95)";
  ctx.fillRect(0, 0, w, h);
  const scale = Math.max(0.08, Math.min((w - 36) / 504, (h - 164) / 394, 1.72));
  const centerY = (h + 16) / 2;
  const glow = ctx.createRadialGradient(w / 2, centerY, 0, w / 2, centerY, Math.min(w, h) * 0.58);
  glow.addColorStop(0, "rgba(21, 68, 94, .5)");
  glow.addColorStop(0.68, "rgba(13, 35, 61, .23)");
  glow.addColorStop(1, "rgba(13, 35, 61, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const cos = Math.cos(yaw + 0.61);
  const sin = Math.sin(yaw + 0.61);
  const p: Project = (x, y, z) => {
    const depth = x * sin + z * cos;
    return {
      x: w / 2 + (x * cos - z * sin) * scale,
      y: centerY + (depth * 0.49 - y * 0.87) * scale,
      depth: depth * 0.87 + y * 0.49,
    };
  };
  floorGrid(ctx, p);
  hulls(ctx, f, p, sin, cos);
  secretRegion(ctx, f, p);
  trajectory(ctx, f, p);
  contacts(ctx, f, p);
  objective(ctx, f, p, w);
  pilot(ctx, f, p);
  furniture(ctx, f, w, h);
  ctx.restore();
}
