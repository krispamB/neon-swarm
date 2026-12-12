import { Vector3, type Camera } from "three";
import type { Sortie } from "./sortie";
import type { FlightInput } from "./flight-input";

const cyan = "#70fff5";
const amber = "#ffb052";
const red = "#ff6349";
const p = new Vector3();

export function instruments(ctx: CanvasRenderingContext2D, f: Sortie, camera: Camera, input: FlightInput) {
  const w = innerWidth,
    h = innerHeight;
  const small = w < 700 || h < 480;
  const pad = small ? 14 : 32;
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.shadowBlur = 4;
  ctx.shadowColor = "#01030c";
  function text(
    value: string,
    x: number,
    y: number,
    color = "white",
    size = 13,
    align: CanvasTextAlign = "left",
  ) {
    ctx.font = "700 " + size + 'px "Space Mono", monospace';
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
  }
  function ring(x: number, y: number, r: number, color: string, portion = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, Math.PI * (portion * 2 - 0.5));
    ctx.stroke();
  }
  function mark(pos: Vector3, color: string, label: string, size: number, edge = false) {
    p.copy(pos).applyMatrix4(camera.matrixWorldInverse);
    const rear = p.z > -0.01;
    if (!rear) p.applyMatrix4(camera.projectionMatrix);
    let x = (p.x * w) / 2,
      y = (-p.y * h) / 2;
    const factor = Math.max(Math.abs(x) / (w / 2 - 55), Math.abs(y) / (h / 2 - 75));
    if (rear || factor > 1) {
      if (!edge) return;
      if (rear && Math.abs(x) + Math.abs(y) < 0.1) x = 1;
      const a = Math.atan2(y, x);
      const r = Math.min((w / 2 - 55) / Math.abs(Math.cos(a)), (h / 2 - 75) / Math.abs(Math.sin(a)));
      x = Math.cos(a) * r;
      y = Math.sin(a) * r;
      ctx.save();
      ctx.translate(w / 2 + x, h / 2 + y);
      ctx.rotate(a);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-7, -6);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-7, 6);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(w / 2 + x, h / 2 + y);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.7;
      ctx.strokeRect(-size / 2, -size / 2, size, size);
      ctx.restore();
    }
    if (label) text(label, w / 2 + x, h / 2 + y + size + 13, color, 12, "center");
  }
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, "#020615cf");
  shade.addColorStop(0.25, "#02061500");
  shade.addColorStop(0.74, "#02061500");
  shade.addColorStop(1, "#020615cd");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
  if (f.blackout > 0) {
    ctx.fillStyle = "rgba(0,0,9," + Math.min(0.84, f.blackout * 0.6) + ")";
    ctx.fillRect(0, 0, w, h);
  }
  if (f.damage > 0) {
    const vignette = ctx.createRadialGradient(w / 2, h / 2, h * 0.15, w / 2, h / 2, w * 0.6);
    vignette.addColorStop(0, "transparent");
    vignette.addColorStop(1, "rgba(255,30,10," + f.damage * 0.72 + ")");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
  }
  const hostile = f.target.max > 1;
  const action = hostile ? "Destroy" : f.task?.kind === "relay" ? "Link" : f.task ? "Recover" : "Reach";
  const color = hostile ? red : cyan;
  text("0" + (f.level + 1) + "  /  " + f.mission.name.toUpperCase(), pad, pad + 6, amber, small ? 11 : 14);
  text(action + "  ·  " + f.destination, pad, pad + 29, "white", small ? 13 : 17);
  text(
    Math.round(f.distance) + " M   " + (f.task ? f.index + 1 + " / 3" : "RETURN"),
    pad,
    pad + 51,
    color,
    12,
  );
  if (hostile || f.task?.kind === "relay") {
    const percent = hostile ? f.target.hp / f.target.max : f.charge / 8;
    ctx.fillStyle = "#070e19";
    ctx.fillRect(pad, pad + 66, 180, 5);
    ctx.fillStyle = color;
    ctx.fillRect(pad, pad + 66, 180 * percent, 5);
    if (f.screened) text("Shielded · close to 78 m", pad, pad + 85, amber, 11);
    if (!hostile) text("Hold within 22 m   " + Math.floor(f.charge) + "/8 s", pad, pad + 85, cyan, 11);
  }
  if (f.route.length > 1) {
    const waypoint = f.route[0]!;
    const vertical = Math.round(waypoint.y - f.origin.y);
    if (Math.abs(vertical) > 6)
      text((vertical > 0 ? "CLIMB " : "DIVE ") + Math.abs(vertical) + " m", pad, pad + 106, cyan, 12);
  }
  if (!f.collected && f.origin.distanceTo(f.memory.pos) < 76) mark(f.memory.pos, amber, "ECHO", 9);
  for (const b of f.bodies) {
    if (b.kind === "wraith") mark(b.pos, red, "", 7, b.pos.distanceTo(f.origin) < 40);
  }
  mark(f.target.pos, color, "", 15, true);
  if (f.route.length > 1) mark(f.route[0]!, "#ffffff", "VIA", 8, true);

  ring(w / 2, h / 2, 12, "#ffffff88");
  ring(w / 2, h / 2, 2, "white");
  if (!small && f.time < 6 && !document.pointerLockElement) {
    text("Drag to steer or use arrow keys", w / 2, h * 0.22, "#e6f8ff", 13, "center");
  }
  if (f.target.hit > 0) ring(w / 2, h / 2, 18, red);
  const bottom = h - pad - 8;
  text("HULL  " + Math.ceil(f.hp) + "%", pad, bottom - 17, f.hp > 30 ? cyan : red);
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = f.hp > i * 10 ? (f.hp > 30 ? cyan : red) : "#566274";
    ctx.fillRect(pad + i * 11, bottom, 9, 5);
  }
  if (!small)
    text(Math.round(f.velocity.length()) + " m/s   ALT " + Math.round(f.origin.y) + " m", pad, bottom - 41);
  if (f.radioUntil > f.time) {
    const width = Math.min(610, w - 30);
    const y = h - (small ? 121 : 127);
    ctx.fillStyle = "#020919e6";
    ctx.fillRect((w - width) / 2, y, width, 64);
    ctx.fillStyle = amber;
    ctx.fillRect((w - width) / 2, y, 3, 64);
    const words = f.radio.split(" ");
    let line = "";
    let row = 0;
    const size = small ? 11 : 14;
    for (const word of words) {
      if ((line + word).length * size * 0.61 > width - 32) {
        text(line, (w - width) / 2 + 16, y + 15 + row * 17, "white", size);
        line = "";
        row++;
      }
      line += word + " ";
    }
    text(line, (w - width) / 2 + 16, y + 15 + row * 17, "white", size);
  } else if (w > 970 && !small) {
    text(
      "WASD Fly   E/Q Lift   R Track   Shift Boost   Click Fire   Tab Map   P Pause",
      w / 2,
      bottom,
      "#c6dced",
      12,
      "center",
    );
  }
  for (const stick of [input.moveStick, input.aimStick])
    if (stick) {
      ring(stick.ox, stick.oy, 56, "#ffffff66");
      ring(stick.x, stick.y, 16, cyan);
    }
  ctx.restore();
}
