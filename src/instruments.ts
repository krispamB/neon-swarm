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
  if (f.damage > 0) {
    const vignette = ctx.createRadialGradient(w / 2, h / 2, h * 0.15, w / 2, h / 2, w * 0.6);
    vignette.addColorStop(0, "transparent");
    vignette.addColorStop(1, "rgba(255,30,10," + f.damage * 0.72 + ")");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
  }
  const hostile = f.target.max > 1;
  const web = f.weave;
  const green = "#80ffa2";
  const action =
    f.sealed && f.charted
      ? "Sealed"
      : !f.charted
        ? "Search"
        : f.task?.kind === "pod"
          ? "Pulse"
          : hostile
            ? "Destroy"
            : f.task?.kind === "relay"
              ? "Link"
              : f.task
                ? "Recover"
                : "Reach";
  const color = !f.charted ? "#b3c9ff" : hostile ? red : cyan;
  text("0" + (f.level + 1) + "  /  " + f.mission.name.toUpperCase(), pad, pad + 6, amber, small ? 11 : 14);
  text(action + "  ·  " + f.destination, pad, pad + 29, "white", small ? 13 : 17);
  text(
    (f.charted
      ? Math.round(f.distance) + " M"
      : "~" + Math.round(f.origin.distanceTo(f.bearing)) + " M · B SONAR") +
      "   " +
      (f.task ? f.index + " / 3" : "RETURN"),
    pad,
    pad + 51,
    color,
    12,
  );
  if (f.charted && f.sealed) {
    text("Follow gold threads to a fork", pad, pad + 72, amber, 11);
    text("or X at 20 m · Releases brood", pad, pad + 89, amber, 11);
  } else if (f.charted && (hostile || f.task?.kind === "relay")) {
    const percent = hostile ? f.target.hp / f.target.max : f.charge / 8;
    ctx.fillStyle = "#070e19";
    ctx.fillRect(pad, pad + 66, 180, 5);
    ctx.fillStyle = color;
    ctx.fillRect(pad, pad + 66, 180 * percent, 5);
    if (f.blastRisk) text("Blast zone · Rescue crew first", pad, pad + 85, amber, 11);
    else if (f.screened) text("Shielded · close to 78 m", pad, pad + 85, amber, 11);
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
  for (const site of f.sites.keys()) {
    if (site !== f.target && f.discovered.has(site)) mark(site.pos, site.max > 1 ? red : cyan, "", 8);
  }
  let warning = "";
  let danger = false;
  for (const bell of web.bells) {
    if (bell.active < 0) continue;
    const d = bell.pos.distanceTo(f.origin);
    if (d < 85 || web.scan > 5 || f.sealed) mark(bell.pos, amber, d < 50 ? "FORK · 14 M" : "", 9);
  }
  for (const c of web.civilians) {
    if (c.state !== "trapped") continue;
    const d = c.pos.distanceTo(f.origin);
    const visible = f.visible(c.pos);
    const along = p.subVectors(c.pos, f.origin).dot(f.forward);
    if (visible && along > 0 && p.addScaledVector(f.forward, -along).length() < 4.25) danger = true;
    if ((d < 95 && visible) || web.scan > 5 || (f.blastRisk && d < 105)) {
      mark(c.pos, green, d < 55 ? "+ " + Math.round(d) + " M" : "+", 11, d < 26);
    }
    if (visible && d <= 25) warning = pulseHint("EVACUATE CREW");
  }
  function pulseHint(action: string) {
    return (f.pulse > 0 ? "PULSE IN " + Math.ceil(f.pulse) + "s · " : "X · ") + action;
  }
  if (!web.opened && web.cocoon.distanceTo(f.origin) <= 20 && f.visible(web.cocoon))
    warning = pulseHint("RELEASE BROOD");
  if (!warning && f.target.kind === "pod" && f.distance < 20 && f.visible(f.target.pos))
    warning = pulseHint("OPEN POD");
  if (web.snared > 0 && !warning) warning = pulseHint("CUT SILK");
  if (danger && !input.quiet && (!warning || input.fire)) warning = "HOLD FIRE · CIVILIAN";
  if (web.revealed && p.subVectors(web.spider, f.origin).normalize().dot(f.forward) < 0.9)
    mark(web.spider, "#ee98ff", "", 18, true);
  if (web.windup > 0) warning = "DODGE SIDEWAYS" + (f.pulse > 0 ? "" : " · X REPEL");
  if (warning)
    text(
      warning,
      w / 2,
      h / 2 - 46,
      web.windup > 0 || (danger && !input.quiet) ? red : green,
      small ? 11 : 14,
      "center",
    );
  mark(f.bearing, color, f.charted ? "" : "?", 15, true);
  if (f.route.length > 1) mark(f.route[0]!, "#ffffff", "VIA", 8, true);

  ring(w / 2, h / 2, 12, danger && !input.quiet ? red : "#ffffff88");
  ring(w / 2, h / 2, 2, "white");
  if (!small && f.time < 6 && !document.pointerLockElement) {
    text("Drag to steer or use arrow keys", w / 2, h * 0.22, "#e6f8ff", 13, "center");
  }
  if (f.target.hit > 0) ring(w / 2, h / 2, 18, red);
  const bottom = h - pad - 8;
  const threat = web.lure
    ? "DIVERTED " + Math.ceil(web.lure.active) + "s"
    : web.retreat > 0
      ? "REPELLED"
      : web.hunting
        ? "HUNTED"
        : web.distance < 38
          ? "BREATHING"
          : "LISTENING";
  const alert = web.hunting && !web.lure ? "#ff927e" : "#dbb3ff";
  text(threat, w - pad, 87, alert, 11, "right");
  ctx.fillStyle = "#29243e";
  ctx.fillRect(w - pad - 94, 100, 94, 4);
  ctx.fillStyle = alert;
  ctx.fillRect(w - pad - 94, 100, 94 * web.noise, 4);
  if (!small) text("CREW  " + web.rescued + " / 2", w - pad, 124, green, 11, "right");
  if (input.quiet) text("GUNS SAFE", w / 2, h / 2 + 35, green, 11, "center");
  text(
    "HULL  " + Math.ceil(f.hp) + (web.lost ? "/" + web.maxHull : "%"),
    pad,
    bottom - 17,
    f.hp > 30 ? cyan : red,
  );
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = f.hp > i * 10 ? (f.hp > 30 ? cyan : red) : "#566274";
    ctx.fillRect(pad + i * 11, bottom, 9, 5);
  }
  if (!small)
    text(Math.round(f.velocity.length()) + " m/s   ALT " + Math.round(f.origin.y) + " m", pad, bottom - 41);
  if (web.until > f.time) {
    const msg = web.event;
    const width = Math.min(w - 20, msg.length * (small ? 6.15 : 7.6) + 24);
    const y = h - (small ? 166 : 172);
    ctx.fillStyle = "#030616dc";
    ctx.fillRect((w - width) / 2, y, width, 27);
    text(msg, w / 2, y + 14, amber, small ? 10 : 12, "center");
  }
  if (f.radioUntil > f.time && (h >= 480 || web.until <= f.time)) {
    const width = Math.min(610, w - 30);
    const y = h - (small ? 137 : 127);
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
  } else if (w > 1340 && !small) {
    text(
      "WASD Fly   E/Q Lift   R Track   Shift Boost   Click Fire   Tab Map",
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
