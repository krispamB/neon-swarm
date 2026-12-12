import { Box3, Ray, Vector3 as V } from "three";
import { layout, missions, type Point } from "./missions";
import type { FlightInput } from "./flight-input";
import { Navigation } from "./navigation";

export type Kind = "wraith" | "queen" | "nest" | "gate" | "beacon" | "memory" | "pod" | "bolt";
export interface Body {
  kind: Kind;
  pos: V;
  velocity: V;
  radius: number;
  hp: number;
  max: number;
  cooldown: number;
  hit: number;
}
const sizes = { wraith: 4, queen: 18, nest: 9, gate: 15, beacon: 4, memory: 3, pod: 5, bolt: 0.85 };
const limits = new V(177, 77, 157);
const lower = limits.clone().negate();
const ray = new Ray();
const hit = new V();
const delta = new V();

export class Sortie {
  readonly origin = new V(0, 0, 100);
  readonly forward = new V(0, 0, -1);
  readonly right = new V(1, 0, 0);
  readonly velocity = new V();
  readonly bodies = new Set<Body>();
  readonly mission;
  readonly blocks;
  readonly walls;
  readonly nav;
  readonly memory: Body;
  target!: Body;
  route: V[] = [];
  index = 0;
  hp = 100;
  time = 0;
  damage = 0;
  scare = 0;
  blackout = 0;
  charge = 0;
  radio = "";
  radioUntil = 0;
  pulse = 0;
  pulseOrigin = new V();
  beam = new V();
  firing = 0;
  done = false;
  collected = false;
  private nextRoute = 0;
  private nextShot = 0;
  private nextSpawn = 14;
  private lastHit = -10;
  private readonly stunned = new Map<Body, number>();
  private haunting = 0;
  private phaseTwo = false;
  private readonly pursuit = new Map<Body, { point: V; until: number }>();

  get screened() {
    return this.target.max > 1 && this.distance > 78;
  }

  constructor(
    readonly level: number,
    readonly cue: (name: string) => void,
    checkpoint = 0,
  ) {
    this.mission = missions[level]!;
    this.blocks = layout(level);
    this.walls = this.blocks.map((b) =>
      new Box3().setFromCenterAndSize(new V(...b.center), new V(...b.size)),
    );
    this.nav = new Navigation(this.walls);
    this.memory = this.add("memory", this.mission.memory);
    this.index = checkpoint;
    const previous = this.mission.targets[checkpoint - 1];
    if (previous) {
      this.origin.set(...previous.at);
      this.transmit(previous.line);
      if (previous.shock) this.haunting = 3;
    }
    this.selectTarget();
  }

  get task() {
    return this.mission.targets[this.index];
  }
  get destination() {
    return this.task?.label ?? "Extraction gate";
  }
  get distance() {
    return this.origin.distanceTo(this.target.pos);
  }

  private add(kind: Kind, at: Point): Body {
    const hp = kind === "queen" ? 66 : kind === "nest" ? 12 : kind === "wraith" ? 3 : 1;
    const body = {
      kind,
      pos: new V(...at),
      velocity: new V(),
      radius: sizes[kind],
      hp,
      max: hp,
      cooldown: 1.6,
      hit: 0,
    };
    this.bodies.add(body);
    return body;
  }

  private selectTarget() {
    const task = this.task;
    this.target = this.add(
      task ? (task.kind === "relay" ? "beacon" : task.kind) : "gate",
      task?.at ?? this.mission.exit,
    );
    this.charge = 0;
    this.route = [];
    this.nextRoute = 0;
    if (task?.kind === "queen") this.cue("boss");
  }

  private transmit(line: string) {
    this.radio = line;
    this.radioUntil = this.time + 6;
    this.cue("radio");
  }

  private completeTarget() {
    const task = this.task;
    if (!task) {
      this.done = true;
      this.cue("win");
      return;
    }
    this.cue(this.target.max > 1 ? "destroy" : "collect");
    this.transmit(task.line);
    this.hp = Math.min(100, this.hp + 20);
    this.bodies.delete(this.target);
    this.index++;
    this.selectTarget();
    if (task.shock) this.haunting = [2.6, 0.55, 3.4, 1.2, 2.1][this.level]!;
    if (task.kind === "queen") {
      for (const b of this.bodies) if (b.kind === "bolt" || b.kind === "wraith") this.bodies.delete(b);
    } else {
      this.spawn();
    }
  }

  // All weapon traces and the chase camera stop at solid hulls.
  clearance(from: V, direction: V, length: number) {
    ray.set(from, direction);
    let nearest = length;
    for (const wall of this.walls) {
      if (ray.intersectBox(wall, hit)) nearest = Math.min(nearest, hit.distanceTo(from));
    }
    return nearest;
  }

  private free(at: V, radius: number) {
    return !this.walls.some((w) => w.distanceToPoint(at) < radius);
  }

  private move(pos: V, velocity: V, dt: number, radius: number) {
    for (const axis of ["x", "y", "z"] as const) {
      const start = pos[axis];
      pos[axis] = Math.max(lower[axis], Math.min(limits[axis], start + velocity[axis] * dt));
      if (!this.free(pos, radius)) {
        pos[axis] = start;
        velocity[axis] = 0;
      }
    }
  }

  private spawn(ambush = false) {
    let count = 0;
    for (const body of this.bodies) if (body.kind === "wraith") count++;
    if (count >= 3 + this.level) return;
    for (let i = 0; i < 26; i++) {
      const pos = this.origin.clone();
      if (ambush && !i) pos.addScaledVector(this.forward, 18);
      else pos.addScaledVector(new V().randomDirection(), 48 + Math.random() * 42);
      if (pos.x < -173 || pos.x > 173 || Math.abs(pos.y) > 73 || Math.abs(pos.z) > 153 || !this.free(pos, 5))
        continue;
      this.add("wraith", pos.toArray());
      return;
    }
  }

  private hurt(amount: number) {
    if (this.time - this.lastHit < 0.75) return;
    this.hp = Math.max(0, this.hp - amount);
    this.damage = 1;
    this.lastHit = this.time;
    this.cue(this.hp ? "damage" : "death");
  }

  shockwave() {
    if (this.pulse > 0 || this.done || !this.hp) return;
    this.pulse = 9;
    this.pulseOrigin.copy(this.origin);

    this.cue("pulse");
    for (const b of this.bodies) {
      if (b.pos.distanceTo(this.origin) > 58) continue;
      if (b.kind === "bolt") this.bodies.delete(b);
      if (b.kind === "wraith") {
        b.velocity.subVectors(b.pos, this.origin).setLength(37);
        this.stunned.set(b, this.time + 2);
      }
    }
  }

  private shoot() {
    this.nextShot = this.time + 0.105;
    this.firing = 0.075;
    this.cue("fire");
    let range = this.clearance(this.origin, this.forward, 250);
    let victim: Body | undefined;
    for (const body of this.bodies) {
      if (body.max === 1 || (body === this.target && this.screened)) continue;
      delta.subVectors(body.pos, this.origin);
      const along = delta.dot(this.forward);
      const distance = delta.length();
      if (along <= 0 || along - body.radius > range) continue;
      if (delta.addScaledVector(this.forward, -along).length() > body.radius + Math.min(6, along * 0.065))
        continue;
      delta.subVectors(body.pos, this.origin).normalize();
      if (this.clearance(this.origin, delta, distance) < distance - body.radius) continue;
      victim = body;
      range = along - body.radius;
    }
    if (!victim) {
      this.beam.copy(this.origin).addScaledVector(this.forward, range);
      return;
    }
    this.beam.copy(victim.pos);
    victim.hit = 0.12;
    this.cue("hit");
    victim.hp--;
    if (victim.kind === "queen" && victim.hp <= victim.max / 2 && !this.phaseTwo) {
      this.phaseTwo = true;
      this.transmit("OPERATOR  /  Transferring you to an available parent. Please stay on the line.");
      this.haunting = 1.5;
      this.spawn();
      this.spawn();
      victim.pos.set(0, 41, 78);
      this.nextRoute = 0;
      this.cue("boss");
    }
    if (victim.hp > 0) return;
    if (victim === this.target) this.completeTarget();
    else {
      this.cue("destroy");
      this.bodies.delete(victim);
      this.pursuit.delete(victim);
      this.stunned.delete(victim);
    }
  }

  private attack(body: Body, dt: number) {
    delta.subVectors(this.origin, body.pos);
    const distance = delta.length();
    delta.normalize();
    body.cooldown -= dt;
    if (body.kind === "wraith") {
      const stunned = (this.stunned.get(body) ?? 0) > this.time;
      if (!stunned) {
        if (this.clearance(body.pos, delta, distance) < distance) {
          let waypoint = this.pursuit.get(body);
          if (!waypoint || waypoint.until < this.time) {
            const point = this.nav.route(body.pos, this.origin)[0] ?? this.origin.clone();
            waypoint = { point, until: this.time + 1.6 + Math.random() };
            this.pursuit.set(body, waypoint);
          }
          delta.subVectors(waypoint.point, body.pos).normalize();
        }
        const speed = distance < 21 ? 18 : 10 + this.level;
        body.velocity.lerp(delta.multiplyScalar(speed), 1 - Math.exp(-dt * 3));
      } else body.velocity.multiplyScalar(Math.exp(-dt * 4));
      this.move(body.pos, body.velocity, dt, 2);
      if (distance < 6 && !stunned) {
        this.hurt(16);
        body.velocity.copy(delta).setLength(-54);
      }
      return;
    }
    if (distance < body.radius + 2) this.hurt(15);
    if (body.cooldown > 0 || distance > 155 || this.clearance(body.pos, delta, distance) < distance) return;
    const boss = body.kind === "queen";
    body.cooldown = boss ? (body.hp < body.max / 2 ? 1.15 : 2) : 3.5;
    const spread = boss ? 12 : 0;
    for (let i = 0; i <= spread; i++) {
      const bolt = this.add("bolt", body.pos.toArray());
      bolt.velocity.copy(delta);
      if (i) {
        const a = (i * Math.PI) / 6 + this.time;
        bolt.velocity.addScaledVector(this.right, Math.cos(a) * 0.44);
        bolt.velocity.y += Math.sin(a) * 0.44;
      }
      bolt.velocity.setLength(boss ? 42 : 30);
      bolt.cooldown = 6;
    }
  }

  update(dt: number, input: FlightInput) {
    if (this.done || !this.hp) return;
    this.time += dt;
    this.damage = Math.max(0, this.damage - dt * 2.5);
    this.scare = Math.max(0, this.scare - dt);
    this.blackout = Math.max(0, this.blackout - dt);

    this.pulse = Math.max(0, this.pulse - dt);
    this.firing -= dt;
    if (this.time - this.lastHit > 7) this.hp = Math.min(100, this.hp + 3 * dt);
    if (this.haunting > 0) {
      this.haunting -= dt;
      if (this.haunting <= 0) {
        this.scare = this.level === 2 ? 0.84 : 0.52;
        this.blackout = this.level === 2 ? 5 : 2;
        if (this.level === 3) this.spawn();
        this.cue("scare");
        this.spawn(true);
      }
    }
    const { yaw, pitch } = input;
    this.forward.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    this.right.set(Math.cos(yaw), 0, Math.sin(yaw));
    delta.copy(this.forward).multiplyScalar(input.forward).addScaledVector(this.right, input.strafe);
    delta.y += input.lift;
    delta.clampLength(0, 1).multiplyScalar(input.boost ? 62 : 32);
    this.velocity.lerp(delta, 1 - Math.exp(-dt * 7));
    this.move(this.origin, this.velocity, dt, 2);
    if (input.fire && this.time >= this.nextShot) this.shoot();

    if (!this.collected && this.origin.distanceTo(this.memory.pos) < 10) {
      this.collected = true;
      this.bodies.delete(this.memory);
      this.transmit(this.mission.recording);
      this.cue("collect");
    }
    if (this.time > this.nextSpawn && this.task) {
      this.nextSpawn = this.time + Math.max(6, 14 - this.level * 2);
      this.spawn();
    }
    for (const b of this.bodies) {
      b.hit = Math.max(0, b.hit - dt);
      if (b.kind === "bolt") {
        b.pos.addScaledVector(b.velocity, dt);
        b.cooldown -= dt;
        if (b.cooldown < 0 || !this.free(b.pos, 0.8)) this.bodies.delete(b);
        else if (b.pos.distanceTo(this.origin) < 3) {
          this.hurt(12);
          this.bodies.delete(b);
        }
      } else if (b.max > 1) this.attack(b, dt);
    }
    if (!this.hp) return;
    if (this.task?.kind === "relay") {
      if (this.distance <= 22) {
        if (!this.charge) this.spawn(true);
        this.charge += dt;
      }
      if (this.charge >= 8) this.completeTarget();
    } else if (this.target.max === 1 && this.distance < 12) this.completeTarget();

    if (this.time >= this.nextRoute) {
      this.nextRoute = this.time + 0.8;
      this.route = this.nav.route(this.origin, this.target.pos);
    }
    while (this.route.length > 1 && this.route[0]!.distanceTo(this.origin) < 5) this.route.shift();
  }
}
