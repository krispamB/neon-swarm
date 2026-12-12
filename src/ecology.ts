import * as T from "three";
import type { Sortie } from "./sortie";
import { crawl, silk, tremble, widow } from "./silk";
import { distress, resonate, resonator, shuttle } from "./convoy";
import { hauntings } from "./hauntings";

export function ecology(scene: T.Scene, f: Sortie) {
  const haunt = hauntings(scene, f);
  const threads = spool(scene, f);
  const w = f.weave;
  const front = new T.Vector3(0, 0, 1);
  const webs = w.nets.map((net) => {
    const mesh = silk(net.radius);
    mesh.position.copy(net.pos);
    mesh.quaternion.setFromUnitVectors(front, net.normal);
    // Hang the rim from the surrounding structure, including the rafters
    // above the flight path. Keep the collidable silk inside the central disc.
    const anchors: T.Vector3[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const direction = new T.Vector3(Math.cos(a), Math.sin(a), Math.sin(3 * a) * 0.31).normalize();
      const distance = f.clearance(net.pos, direction.clone().applyQuaternion(mesh.quaternion), 110);
      if (distance >= 110 || distance < net.radius * 0.8) continue;
      const first = direction.clone().multiplyScalar(net.radius * 0.54);
      const last = direction.clone().multiplyScalar(distance);
      const mid = first.clone().lerp(last, 0.5);
      mid.y -= 2;
      const curve = new T.QuadraticBezierCurve3(first, mid, last);
      for (let j = 0; j < 8; j++) anchors.push(curve.getPoint(j / 8), curve.getPoint((j + 1) / 8));
    }
    if (anchors.length)
      mesh.add(
        new T.LineSegments(
          new T.BufferGeometry().setFromPoints(anchors),
          new T.LineBasicMaterial({ color: 0xb1cbe0, transparent: true, opacity: 0.39, depthWrite: false }),
        ),
      );
    scene.add(mesh);
    return mesh;
  });
  const ships = w.civilians.map((crew) => {
    const model = shuttle();
    model.position.copy(crew.pos);
    model.rotation.y = 0.95;
    model.scale.setScalar(4.4);
    scene.add(model);
    return model;
  });
  const bells = w.bells.map((bell) => {
    const model = resonator();
    model.position.copy(bell.pos);
    model.scale.setScalar(6);
    scene.add(model);
    return model;
  });
  const hunter = widow();
  const scan = new T.Mesh(
    new T.IcosahedronGeometry(1, 4),
    new T.MeshBasicMaterial({
      color: 0x84e4ff,
      transparent: true,
      opacity: 0.15,
      wireframe: true,
      depthWrite: false,
    }),
  );
  // Star dust sticks to something moving in the dark before its body resolves.
  const dust = new T.Points(
    new T.BufferGeometry().setFromPoints(
      Array.from({ length: 115 }, () =>
        new T.Vector3().randomDirection().multiplyScalar(3 + Math.random() * 3),
      ),
    ),
    new T.PointsMaterial({
      color: 0xc298ff,
      size: 0.21,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  scene.add(scan, hunter, dust);
  return (time: number) => {
    haunt(time);
    threads(time);
    webs.forEach((mesh, i) => {
      const n = w.nets[i]!;
      mesh.visible = !n.broken && n.pos.distanceTo(f.origin) < 215;
      if (mesh.visible) tremble(mesh, time + i, w.hunting || n.pos.distanceTo(f.origin) < 35);
    });
    ships.forEach((model, i) => {
      const c = w.civilians[i]!;
      const age = time - c.changed;
      model.visible = c.state !== "rescued" || age < 3;
      if (!model.visible) return;
      model.position.copy(c.pos);
      if (c.state === "rescued") {
        model.position.y += age * age * 10;
        model.scale.setScalar(4.4 * Math.min(1, 3 - age));
      }
      distress(model, time, c.state);
    });
    bells.forEach((model, i) => {
      const b = w.bells[i]!;
      model.visible = b.active >= 0;
      if (model.visible) resonate(model, time, b.active > 0);
    });
    scan.visible = w.scan > 8.8;
    if (scan.visible) {
      scan.position.copy(w.scanOrigin);
      scan.scale.setScalar(1 + (10 - w.scan) * 100);
      scan.material.opacity = 0.14 * (w.scan - 8.8);
    }
    dust.position.copy(w.spider);
    dust.rotation.y = time;
    dust.material.opacity = Math.max(0, 1 - w.distance / 70);
    dust.visible = !w.revealed && w.distance < 70;
    hunter.visible = w.revealed;
    if (hunter.visible) {
      hunter.position.copy(w.spider);
      hunter.lookAt(front.copy(w.spider).add(w.facing));
      hunter.scale.setScalar(7 + Math.sin(time * 13) * Math.max(0, w.windup) * 0.45);
      crawl(hunter, time * (w.leap > 0 ? 3 : 1));
    }
  };
}

// Each filament takes a navigable route through the geometry. Amber beads
// travel toward the fork so the player can follow either branch by eye.
function spool(scene: T.Scene, f: Sortie) {
  const w = f.weave;
  if (w.opened || f.order.includes(w.lock)) return () => {};
  const root = new T.Group();
  const center = new T.Group();
  center.position.copy(w.cocoon);
  root.add(center);
  const shell = new T.Mesh(
    new T.IcosahedronGeometry(12, 2),
    new T.MeshStandardMaterial({
      color: 0x241635,
      metalness: 0.45,
      roughness: 0.68,
      emissive: 0x230d1f,
    }),
  );
  center.add(shell);
  const ribs: T.Vector3[] = [];
  for (let i = 0; i < 42; i++) {
    const rotation = new T.Euler(i * 0.19, i * 0.36, i * 0.31);
    const point = (a: number) =>
      new T.Vector3(12.35 * Math.sin(a), 12.35 * Math.cos(a), Math.sin(3 * a + i)).applyEuler(rotation);
    for (let j = 0; j < 72; j++) ribs.push(point((j * Math.PI) / 36), point(((j + 1) * Math.PI) / 36));
  }
  center.add(
    new T.LineSegments(
      new T.BufferGeometry().setFromPoints(ribs),
      new T.LineBasicMaterial({
        color: 0xecc9ee,
        transparent: true,
        opacity: 0.59,
      }),
    ),
  );
  const threads = w.bells.map((b) => {
    const path = new T.CurvePath<T.Vector3>();
    let last = w.cocoon;
    for (const next of f.nav.route(w.cocoon, b.pos)) {
      path.add(new T.LineCurve3(last, next));
      last = next;
    }
    const count = Math.ceil(path.getLength() / 8);
    if (!count) return;
    const line = new T.Line(
      new T.BufferGeometry().setFromPoints(path.getPoints(1)),
      new T.LineBasicMaterial({
        color: 0xffaf49,
        transparent: true,
        opacity: 0.62,
      }),
    );
    const beads = new T.InstancedMesh(
      new T.OctahedronGeometry(0.41),
      new T.MeshBasicMaterial({ color: 0xffc56b }),
      count,
    );
    beads.frustumCulled = false;
    root.add(line, beads);
    return { path, beads, count };
  });
  scene.add(root);
  const matrix = new T.Matrix4();
  return (time: number) => {
    root.visible = !w.opened;
    if (!root.visible) return;
    center.scale.setScalar(1 + Math.sin(time * 2.4) * 0.04);
    center.rotation.y = time * 0.2;
    for (const t of threads)
      if (t) {
        const { path, count, beads } = t;
        for (let i = 0; i < count; i++) {
          matrix.makeTranslation(path.getPoint((i + ((time * 1.6) % 1)) / count));
          beads.setMatrixAt(i, matrix);
        }
        beads.instanceMatrix.needsUpdate = true;
      }
  };
}
