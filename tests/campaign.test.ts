import { describe, expect, test } from "bun:test";
import { merge, progress } from "../src/progress";
import { Sortie } from "../src/sortie";
import type { FlightInput } from "../src/flight-input";

function sortie(level = 0) {
  return new Sortie(level, () => {});
}
const idle = {
  yaw: 0,
  pitch: 0,
  strafe: 0,
  lift: 0,
  forward: 0,
  fire: false,
  quiet: false,
  boost: false,
} as FlightInput;
const tick = 1 / 60;

describe("sector exploration", () => {
  for (let level = 0; level < 5; level++) {
    test("sector " + (level + 1) + " has two navigable silk paths and accessible shuttles", () => {
      const f = sortie(level);
      for (const fork of f.weave.bells) {
        expect(f.nav.route(f.weave.cocoon, fork.pos).at(-1)).toEqual(fork.pos);
      }
      for (const crew of f.weave.civilians) {
        expect(f.nav.route(f.origin, crew.pos).at(-1)).toEqual(crew.pos);
      }
      for (const site of f.sites.keys()) {
        expect(f.nav.route(f.origin, f.region(site)).at(-1)).toEqual(f.region(site));
      }
    });
  }
  test("pulsing the seal hatches spiders, a detour opens it without releasing them", () => {
    for (const force of [true, false]) {
      const f = sortie();
      const w = f.weave;
      f.origin.copy(w.cocoon);
      f.update(tick, idle);
      expect(f.sealed).toBe(true);
      expect(f.index).toBe(0);
      if (force) f.shockwave();
      else f.origin.copy(w.bells[0]!.pos);
      f.update(tick, idle);
      expect(f.sealed).toBe(false);
      expect([...f.bodies].filter((b) => b.brood)).toHaveLength(force ? 3 : 0);
      expect(!!w.lure).toBe(!force);
      expect(f.trail.opened).toBe(true);
    }
  });
  test("sonar reveals nearby sites and alerts the hunter, quiet locks weapons", () => {
    const f = sortie(1);
    const at = f.target.pos.clone();
    f.origin.copy(at);
    f.origin.y -= 58;
    expect(f.charted).toBe(false);
    f.weave.ping();
    expect(f.charted).toBe(true);
    expect(f.weave.hunting).toBe(true);
    f.update(tick, { ...idle, quiet: true, fire: true } as FlightInput);
    expect(f.firing).toBeLessThanOrEqual(0);
  });
  test("a leap commits to the old position and can be dodged", () => {
    for (const dodge of [true, false]) {
      const f = sortie();
      f.weave.spider.copy(f.origin);
      f.weave.spider.z -= 15;
      f.weave.alarm(1);
      f.update(tick, idle);
      expect(f.weave.windup).toBeGreaterThan(1);
      for (let i = 0; i < 115; i++) f.update(tick, { ...idle, strafe: dodge ? 1 : 0 } as FlightInput);
      expect(f.hp).toBe(dodge ? 100 : 75);
    }
  });
  test("breaking silk attracts a spider, pulsing removes the snare", () => {
    const f = sortie();
    const net = f.weave.nets[0]!;
    f.origin.copy(net.pos);
    f.update(tick, idle);
    expect(f.weave.snared).toBeGreaterThan(0);
    f.shockwave();
    expect(f.weave.snared).toBe(0);
    expect(net.broken).toBe(true);
    const next = f.weave.nets[2]!;
    f.origin.copy(next.pos);
    f.origin.z += 10;
    expect(f.weave.shot(20)).toBe(true);
    expect([...f.bodies].some((b) => b.brood)).toBe(true);
  });
});

describe("crew and checkpoints", () => {
  test("a first hit warns before a sustained burst costs hull capacity", () => {
    const f = sortie();
    const crew = f.weave.civilians[0]!;
    f.origin.copy(crew.pos);
    f.origin.z += 10;
    f.weave.shot(22);
    expect(crew.damaged).toBe(true);
    f.weave.shot(22);
    expect(crew.state).toBe("trapped");
    f.time += 1;
    f.weave.shot(22);
    expect(crew.state).toBe("lost");
    expect(f.hp).toBe(82);
  });
  test("evacuation protects the crew from a heart explosion", () => {
    for (const rescue of [true, false]) {
      const f = sortie(1);
      expect(f.blastRisk).toBe(true);
      f.origin.copy(f.weave.civilians[0]!.pos);
      if (rescue) f.shockwave();
      f.weave.blast(f.target.pos);
      expect(f.weave.maxHull).toBe(rescue ? 100 : 82);
      expect(f.trail.rescued).toBe(rescue ? 1 : 0);
    }
  });
  test("reload an out-of-order route with a rescued shuttle", () => {
    const f = sortie();
    f.cycle();
    f.origin.copy(f.weave.civilians[0]!.pos);
    f.shockwave();
    f.origin.copy(f.target.pos);
    f.update(tick, idle);
    expect(f.order).toEqual([1]);
    const saved = progress({ checkpoints: [f.index], trails: [f.trail] });
    const restored = new Sortie(0, () => {}, saved.checkpoints[0], saved.trails[0]);
    expect(restored.origin).toEqual(f.origin);
    expect(restored.weave.civilians[0]!.state).toBe("rescued");
    expect([...restored.sites.values()]).toEqual([0, 2]);
  });
  test("legacy saves, invalid boss shortcuts, and concurrent checkpoints", () => {
    const old = progress({ checkpoints: [2, 0, 0, 0, 1] });
    expect(old.trails[0]!.order).toEqual([0, 1]);
    const fresh = progress({
      checkpoints: [2],
      trails: [{ order: [1, 0], rescued: 1, lost: 0, opened: true }],
    });
    expect(merge(old, fresh)).toEqual(merge(fresh, old));
    expect(merge(old, fresh).trails[0]).toEqual(fresh.trails[0]);
    old.trails[4]!.order = [2];
    expect(progress(old).trails[4]!.order).toEqual([0]);
  });
});

test("a completed replay keeps the better evacuation record", () => {
  const a = progress({ checkpoints: [4], trails: [{ order: [0, 1, 2], rescued: 1, lost: 2, opened: true }] });
  const b = progress({ checkpoints: [4], trails: [{ order: [1, 0, 2], rescued: 3, lost: 0, opened: true }] });
  expect(merge(a, b)).toEqual(b);
  expect(merge(b, a)).toEqual(b);
});
