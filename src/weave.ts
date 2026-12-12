import { Vector3 as V } from "three";
import type { Point } from "./missions";
import type { Sortie, Body } from "./sortie";

type Placement = {
  shuttles: [Point, Point];
  bells: [Point, Point];
  nets: [Point, number, Point][];
  den: Point;
};

// Civilian routes intersect firing lanes. The tuning forks sit in quieter side passages.
const sectors: Placement[] = [
  {
    shuttles: [
      [-18, 3, 47],
      [112, 27, -73],
    ],
    bells: [
      [101, -29, 83],
      [-129, 42, -87],
    ],
    nets: [
      [[19, 8, 40], 19, [0, 0, 1]],
      [[-51, -28, -29], 24, [1, 0, 0]],
      [[0, 1, -113], 21, [0, 0, 1]],
    ],
    den: [0, 18, 153],
  },
  {
    shuttles: [
      [-92, 35, 35],
      [107, 30, -55],
    ],
    bells: [
      [149, -42, 34],
      [-126, -38, -106],
    ],
    nets: [
      [[0, 0, 59], 32, [0, 0, 1]],
      [[-3, -53, -41], 22, [0, 0, 1]],
      [[106, 39, -12], 28, [0, 0, 1]],
    ],
    den: [-27, 3, 151],
  },
  {
    shuttles: [
      [93, -34, 55],
      [-105, -31, -78],
    ],
    bells: [
      [129, 39, 115],
      [-11, -52, -102],
    ],
    nets: [
      [[0, 38, 27], 20, [0, 0, 1]],
      [[-13, 46, -24], 28, [0, 0, 1]],
      [[105, -47, 6], 29, [0, 0, 1]],
    ],
    den: [23, -23, 151],
  },
  {
    shuttles: [
      [-103, 33, 33],
      [96, -35, 9],
    ],
    bells: [
      [115, 36, -124],
      [-130, -28, 71],
    ],
    nets: [
      [[30, 5, 46], 26, [1, 0, 0]],
      [[-34, 1, -17], 22, [0, 0, 1]],
      [[0, 29, -73], 28, [0, 0, 1]],
    ],
    den: [-24, 13, 151],
  },
  {
    shuttles: [
      [-106, -35, -7],
      [103, 39, -1],
    ],
    bells: [
      [-138, 52, 123],
      [125, -43, -96],
    ],
    nets: [
      [[0, 32, 52], 24, [0, 0, 1]],
      [[-77, -39, 25], 26, [1, 0, 0]],
      [[14, -7, -43], 23, [0, 0, 1]],
    ],
    den: [46, 18, 144],
  },
];

export type CrewState = "trapped" | "rescued" | "lost";
export interface Civilian {
  pos: V;
  state: CrewState;
  damaged: boolean;
  changed: number;
}
export interface Net {
  pos: V;
  normal: V;
  radius: number;
  broken: boolean;
  crew?: Civilian;
}

export class Weave {
  readonly civilians: Civilian[];
  readonly bells;
  readonly nets: Net[];
  readonly spider: V;
  readonly trail = new V();
  readonly strike = new V();
  readonly facing = new V(0, 0, -1);
  opened = false;
  readonly lock;
  readonly cocoon;
  noise = 0;
  scan = 0;
  readonly scanOrigin = new V();
  snared = 0;
  windup = 0;
  leap = 0;
  retreat = 0;
  alerted = 0;
  event = "";
  until = 0;
  lit = false;
  private turn = 0;
  private detour?: V;
  private biting = false;
  private readonly dir = new V();
  private readonly point = new V();

  constructor(
    private f: Sortie,
    rescued: number,
    lost: number,
  ) {
    const area = sectors[f.level]!;
    this.lock = f.level === 4 ? 1 : 2;
    this.cocoon = new V(...f.mission.targets[this.lock]!.at);
    this.spider = new V(...area.den);
    this.trail.copy(f.origin);
    this.civilians = area.shuttles.map((at, i) => ({
      pos: new V(...at),
      state: rescued & (1 << i) ? "rescued" : lost & (1 << i) ? "lost" : "trapped",
      damaged: false,
      changed: -10,
    }));
    this.bells = area.bells.map((at) => ({ pos: new V(...at), active: 0 }));
    this.nets = area.nets.map(([at, radius, normal]) => ({
      pos: new V(...at),
      radius,
      normal: new V(...normal),
      broken: false,
    }));
    for (const crew of this.civilians) {
      this.nets.push({
        pos: crew.pos,
        radius: 15,
        normal: new V(0, 0, 1),
        broken: crew.state !== "trapped",
        crew,
      });
    }
  }

  sealed(body: Body) {
    return !this.opened && this.f.sites.get(body) === this.lock;
  }
  get rescued() {
    return this.civilians.filter((c) => c.state === "rescued").length;
  }
  get lost() {
    return this.civilians.filter((c) => c.state === "lost").length;
  }
  get maxHull() {
    return 100 - 18 * this.lost;
  }
  get distance() {
    return this.spider.distanceTo(this.f.origin);
  }
  get revealed() {
    return (
      this.lit || this.distance < 17 || this.windup > 0 || this.leap > 0 || this.scan > 5 || this.retreat > 1
    );
  }
  get hunting() {
    return this.alerted > 0 && this.retreat <= 0 && !this.lure;
  }
  get lure() {
    return this.bells.find((b) => b.active > 0);
  }

  private report(line: string) {
    this.event = line;
    this.until = this.f.time + 3.7;
  }

  alarm(strength: number) {
    this.noise = Math.min(1, this.noise + strength);
    this.trail.copy(this.f.origin);
    this.alerted = Math.max(this.alerted, 2 + this.noise * 5);
  }

  ping() {
    if (this.scan > 0 || this.f.done || this.f.hp <= 0) return;
    this.scan = 10;
    this.scanOrigin.copy(this.f.origin);
    this.alarm(1);
    this.f.cue("scan");
    this.f.survey(120);
    this.report("Sonar active · The Widow heard you");
  }

  private settle(crew: Civilian, state: CrewState) {
    if (crew.state !== "trapped") return;
    crew.changed = this.f.time;
    crew.state = state;
    const net = this.nets.find((n) => n.crew === crew)!;
    net.broken = true;
    if (state === "rescued") {
      this.f.hp = Math.min(this.maxHull, this.f.hp + 32);
      this.f.survey(Infinity);
      this.f.cue("rescue");
      this.report("Crew evacuated · Hull patched · Sector charted");
    } else {
      this.f.hp = Math.min(this.f.hp, this.maxHull);
      this.f.cue("loss");
      this.alarm(1);
      this.report("Civilian lost · Hull capacity −18 · Distress beacon active");
      this.f.spawn();
    }
  }

  pulse() {
    this.alarm(0.72);
    this.snared = 0;
    if (this.distance < 58) this.repel(5);
    if (!this.opened && this.f.origin.distanceTo(this.cocoon) <= 20 && this.f.visible(this.cocoon)) {
      this.opened = true;
      this.alarm(1);
      for (let i = 0; i < 3; i++) this.f.spawn(this.cocoon);
      this.f.cue("sever");
      this.report("Cocoon burst · Brood loose");
    }
    for (const net of this.nets) {
      const d = net.pos.distanceTo(this.f.origin);
      if (net.broken || d > net.radius + 10 || !this.f.visible(net.pos)) continue;
      if (net.crew) this.settle(net.crew, "rescued");
      else net.broken = true;
    }
  }

  // Friendly contacts use their real silhouette, never the hostile aim-assist cone.
  shot(range: number) {
    const f = this.f;
    this.alarm(0.14);
    let victim: Civilian | Net | undefined;
    for (const crew of this.civilians) {
      if (crew.state !== "trapped") continue;
      this.dir.subVectors(crew.pos, f.origin);
      const along = this.dir.dot(f.forward);
      const radial = this.dir.addScaledVector(f.forward, -along).lengthSq();
      if (radial > 16 || along <= 0) continue;
      const near = Math.max(0, along - Math.sqrt(16 - radial));
      if (near < range) {
        range = near;
        victim = crew;
      }
    }
    for (const web of this.nets) {
      if (web.broken || web.crew) continue;
      const dot = f.forward.dot(web.normal);
      if (Math.abs(dot) < 0.001) continue;
      const t = this.dir.subVectors(web.pos, f.origin).dot(web.normal) / dot;
      if (t <= 0 || t >= range) continue;
      if (this.point.copy(f.origin).addScaledVector(f.forward, t).distanceTo(web.pos) < web.radius) {
        range = t;
        victim = web;
      }
    }
    if (!victim) return false;
    f.beam.copy(f.origin).addScaledVector(f.forward, range);
    if ("broken" in victim) {
      victim.broken = true;
      this.alarm(0.6);
      f.cue("sever");
      this.report("Silk severed · Nest disturbed");
      f.spawn(victim.pos);
    } else if (!victim.damaged) {
      victim.damaged = true;
      victim.changed = f.time;
      this.report("Civilian hit! Cease fire · Pulse within 25 m to rescue");
      f.cue("damage");
    } else if (f.time - victim.changed > 0.8) this.settle(victim, "lost");
    return true;
  }

  blast(at: V) {
    for (const c of this.civilians) {
      if (c.pos.distanceTo(at) < 24) this.settle(c, "lost");
    }
    for (const n of this.nets) if (!n.crew && n.pos.distanceTo(at) < 32) n.broken = true;
    this.alarm(1);
  }

  private repel(duration: number) {
    this.windup = this.leap = 0;
    this.retreat = duration;
    this.turn = 0;
    this.detour = undefined;
  }

  private pursue(dt: number) {
    const f = this.f;
    const d = this.distance;
    if (this.retreat > 0) {
      this.retreat -= dt;
      const away = this.dir.subVectors(this.spider, f.origin).setLength(18);
      f.move(this.spider, away, dt, 2);
      return;
    }
    if (this.leap > 0) {
      this.leap -= dt;
      f.move(this.spider, this.dir.copy(this.strike), dt, 2);
      if (this.distance < 7 && !this.biting) {
        this.biting = true;
        f.hurt(25);
      }
      if (this.leap <= 0) this.repel(2.6);
      return;
    }
    if (this.windup > 0) {
      this.windup -= dt;
      if (this.windup <= 0) {
        this.leap = 0.48;
        this.biting = false;
        f.cue("lunge");
      }
      return;
    }
    const lure = this.lure;
    const target = lure?.pos ?? (this.hunting ? f.origin : this.trail);
    if (!lure && d < 20 && f.visible(this.spider) && (this.hunting || d < 10)) {
      this.strike.subVectors(f.origin, this.spider).setLength(58);
      this.facing.copy(this.strike).normalize();
      this.windup = 1.35;
      f.cue("snare");
      return;
    }
    // It circles a quiet ship, then commits to the last position that made noise.
    if (
      !lure &&
      !this.hunting &&
      (this.spider.distanceTo(target) < 9 || this.trail.distanceTo(f.origin) > 40)
    ) {
      this.trail.copy(f.origin).addScaledVector(f.right, Math.sin(f.time * 0.7) * 18);
      this.trail.addScaledVector(f.forward, -12);
      this.trail.clampScalar(-150, 150);
      this.trail.y = Math.min(75, Math.max(-75, this.trail.y));
      if (f.walls.some((b) => b.distanceToPoint(this.trail) < 3)) this.trail.copy(f.origin);
    }
    this.turn -= dt;
    if (this.turn <= 0 || (this.detour && this.spider.distanceTo(this.detour) < 2)) {
      this.detour = f.nav.route(this.spider, target)[0];
      this.turn = 0.85;
    }
    const heading = this.dir.subVectors(this.detour ?? target, this.spider);
    const speed = lure ? 32 : this.hunting ? 23 + f.level * 1.6 + this.lost * 2 + this.noise * 12 : 8;
    if (heading.length() > 0.5) {
      this.facing.copy(heading).normalize();
      heading.clampLength(0, speed * dt).divideScalar(dt);
      f.move(this.spider, heading, dt, 2);
    }
  }

  update(dt: number, boosting: boolean, quiet = false) {
    this.noise = Math.max(0, this.noise - dt * 0.23);
    this.alerted = Math.max(0, this.alerted - dt);
    this.snared = Math.max(0, this.snared - dt);
    this.scan = Math.max(0, this.scan - dt);
    const f = this.f;
    if (boosting) this.alarm(dt * 0.95);
    else if (f.velocity.length() > 24) this.alarm(dt * 0.32);
    for (const bell of this.bells) {
      if (bell.active > 0) bell.active = bell.active > dt ? bell.active - dt : -1;
      if (bell.active === 0 && f.origin.distanceTo(bell.pos) < 14 && f.visible(bell.pos)) {
        for (const other of this.bells) if (other.active > 0) other.active = -1;
        this.windup = 0;
        bell.active = 16;
        this.opened = true;
        this.turn = 0;
        f.survey(Infinity);
        f.cue("lure");
        this.report("Cocoon open · Sector charted · Widow diverted");
      }
    }
    for (const n of this.nets) {
      if (n.broken) continue;
      const diff = this.dir.subVectors(f.origin, n.pos);
      if (Math.abs(diff.dot(n.normal)) > 2.2 || diff.length() > n.radius) continue;
      if (n.crew && boosting && diff.length() < 6) {
        this.settle(n.crew, "lost");
        continue;
      }
      if (this.snared === 0) {
        f.cue("snare");
        this.report("Webbed · Pulse to escape or back away");
        this.snared = 2.5;
        this.alarm(1);
        f.velocity.multiplyScalar(0.12);
      }
    }
    this.pursue(dt);
    this.lit =
      !quiet &&
      this.distance < 52 &&
      this.dir.subVectors(this.spider, f.origin).normalize().dot(f.forward) > 0.94 &&
      f.visible(this.spider);
  }
}
