import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Update = (time: number, agitated: boolean) => void;
type Strand = { points: THREE.Vector3[]; width: number };
const animation = new WeakMap<THREE.Group, Update>();
const fullTurn = Math.PI * 2;
const vertical = new THREE.Vector3(0, 1, 0);

const armorMaterial = (color: number, emission: number, intensity: number) =>
  new THREE.MeshStandardMaterial({
    color,
    metalness: 0.48,
    roughness: 0.36,
    emissive: emission,
    emissiveIntensity: intensity,
    flatShading: true,
  });

function tendons(parent: THREE.Group, strands: Strand[], material: THREE.Material): THREE.Mesh {
  const pieces = strands.map(
    ({ points, width }) =>
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), (points.length - 1) * 3, width, 4, false),
  );
  const geometry = mergeGeometries(pieces)!;
  for (const piece of pieces) piece.dispose();
  const mesh = new THREE.Mesh(geometry, material);
  parent.add(mesh);
  return mesh;
}

function sacGeometry(x: number, y: number, z: number, size: number, index: number): THREE.BufferGeometry {
  const sac = new THREE.IcosahedronGeometry(1, 1);
  sac.scale(size * 0.6, size, size * 0.44);
  sac.rotateZ(index * 1.73);
  sac.translate(x, y, z);
  return sac;
}

function webGeometry(parent: THREE.Group, radius: number): void {
  const count = 16;
  const levels = 8;
  const primary: Strand[] = [];
  const fine: Strand[] = [];
  const frayed: Strand[] = [];
  const sacs: THREE.BufferGeometry[] = [];
  const points: THREE.Vector3[][] = [];

  for (let spoke = 0; spoke < count; spoke++) {
    const angle = (spoke * fullTurn) / count + Math.sin(spoke * 4.13) * 0.1;
    const limit = 0.85 + 0.13 * Math.sin(spoke * 5.17 + 1.9);
    const line: THREE.Vector3[] = [];
    for (let level = 0; level <= levels; level++) {
      const share = level / levels;
      const heading = angle + Math.sin(share * 5 + spoke) * share * 0.13;
      const distance = radius * limit * share;
      line.push(
        new THREE.Vector3(
          Math.cos(heading) * distance,
          Math.sin(heading) * distance,
          radius * share * Math.sin(spoke * 2.31 + share * 6.3) * 0.035,
        ),
      );
    }
    primary.push({ points: line, width: radius * (0.0035 + 0.0012 * Math.sin(spoke)) });
    points.push(line);
  }

  for (let spoke = 0; spoke < count; spoke++) {
    const next = (spoke + 1) % count;
    for (let level = 1; level <= levels; level++) {
      if (level > 3 && (level * 13 + spoke * 7) % (level > 6 ? 5 : 13) < 2) continue;
      const start = points[spoke]![level]!;
      const end = points[next]![level]!;
      const bend = 0.025 + Math.abs(Math.sin(level * 5.3 + spoke * 3.47)) * 0.065;
      const mid = start
        .clone()
        .lerp(end, 0.48)
        .multiplyScalar(1 - bend);
      mid.z += radius * Math.sin(level + spoke * 4.5) * 0.008;
      fine.push({ points: [start, mid, end], width: radius * (0.0018 + bend * 0.009) });

      if ((level * 3 + spoke * 7) % 9 === 2) {
        const taper = mid.clone().lerp(start, 0.36);
        taper.x += radius * 0.012;
        taper.z += radius * 0.011;
        frayed.push({ points: [taper, mid, end.clone().lerp(mid, 0.31)], width: radius * 0.0051 });
        const size = radius * (0.02 + 0.022 * Math.abs(Math.sin(spoke + level)));
        if (level > 2) sacs.push(sacGeometry(mid.x, mid.y, mid.z, size, spoke + level));
        const turn = mid.clone().lerp(end, 0.27);
        const trail = turn.clone().add(new THREE.Vector3(radius * 0.02, radius * -0.065, radius * 0.027));
        frayed.push({ points: [mid, turn, trail], width: radius * 0.0032 });
      }
    }
  }

  const silver = new THREE.MeshBasicMaterial({ color: 0xb7cddb, toneMapped: false, side: THREE.DoubleSide });
  const hair = new THREE.MeshBasicMaterial({
    color: 0x78909d,
    transparent: true,
    opacity: 0.66,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const haze = new THREE.MeshBasicMaterial({
    color: 0x91c9e1,
    transparent: true,
    opacity: 0.17,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  tendons(parent, primary, silver);
  tendons(parent, fine, hair);
  tendons(parent, frayed, silver);
  tendons(
    parent,
    primary.map((strand) => ({ points: strand.points, width: strand.width * 2.3 })),
    haze,
  );
  const eggs = new THREE.Mesh(mergeGeometries(sacs)!, armorMaterial(0x9eb0b3, 0x43595e, 0.65));
  parent.add(eggs);
  for (const sac of sacs) sac.dispose();
}

function spider(parent: THREE.Group, large: boolean): (time: number, speed: number) => void {
  const bodyMaterial = armorMaterial(large ? 0x251821 : 0x252936, large ? 0x410f29 : 0x1c273d, 0.44);
  const legMaterial = armorMaterial(large ? 0x4b222c : 0x49545f, large ? 0x6d1424 : 0x243541, 0.45);
  const spikeMaterial = armorMaterial(0x665563, large ? 0x541229 : 0x26313e, 0.6);
  const eyeMaterial = new THREE.MeshBasicMaterial({ color: large ? 0xff522a : 0xda9580, toneMapped: false });
  const shell: THREE.BufferGeometry[] = [];
  const relief: THREE.BufferGeometry[] = [];
  const eyes: THREE.BufferGeometry[] = [];
  const shard = (
    target: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    detail = 1,
  ): void => {
    target.push(new THREE.IcosahedronGeometry(1, detail).scale(w, h, d).translate(x, y, z));
  };
  shard(shell, 0, -0.32, -0.095, 0.225, 0.327, 0.295, 2);
  shard(shell, 0, -0.008, 0.045, 0.229, 0.252, 0.27, 2);
  shard(shell, 0, 0.204, 0.162, 0.177, 0.19, 0.19, 2);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const y = -0.54 + 0.121 * i;
      const x = side * (0.102 + 0.02 * Math.sin(i));
      shard(relief, x, y, 0.123 + 0.08 * Math.sin(i * 0.52), 0.07, 0.09, 0.064);
    }
    shard(shell, side * 0.1, 0.32, 0.206, 0.078, 0.12, 0.081);
    shard(eyes, side * 0.087, 0.22, 0.337, 0.034, 0.041, 0.023);
    shard(eyes, side * 0.131, 0.174, 0.306, 0.017, 0.027, 0.015);
    shard(eyes, side * 0.041, 0.194, 0.344, 0.018, 0.021, 0.016);
  }
  if (large) {
    shard(relief, 0, -0.269, 0.19, 0.078, 0.22, 0.04);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const z = 0.19 + i * 0.046;
        const point = new THREE.ConeGeometry(0.048 - i * 0.006, 0.2 - i * 0.025, 5)
          .rotateX(0.64)
          .rotateZ(-side * 0.39)
          .translate(side * (0.162 + i * 0.028), 0.233 - i * 0.07, z);
        shell.push(point.toNonIndexed());
        point.dispose();
      }
    }
  }
  for (const [parts, material] of [
    [shell, bodyMaterial],
    [relief, legMaterial],
    [eyes, eyeMaterial],
  ] as const) {
    parent.add(new THREE.Mesh(mergeGeometries(parts)!, material));
    for (const part of parts) part.dispose();
  }

  const legs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.58, 1, 1, 6), legMaterial, 24);
  const joints = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), bodyMaterial, 16);
  const points = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 1, 1, 5), spikeMaterial, 10);
  for (const batch of [legs, joints, points]) {
    batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    batch.frustumCulled = false;
    parent.add(batch);
  }

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const delta = new THREE.Vector3();
  const midpoint = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const d = new THREE.Vector3();
  const hook = new THREE.Vector3();
  const bone = (
    batch: THREE.InstancedMesh,
    index: number,
    from: THREE.Vector3,
    to: THREE.Vector3,
    width: number,
  ): void => {
    delta.copy(to).sub(from);
    midpoint.copy(from).addScaledVector(delta, 0.5);
    scale.set(width, delta.length(), width);
    quaternion.setFromUnitVectors(vertical, delta.normalize());
    batch.setMatrixAt(index, matrix.compose(midpoint, quaternion, scale));
  };
  const knuckle = (index: number, position: THREE.Vector3, width: number): void => {
    matrix.makeScale(width, width * 0.93, width * 1.1);
    matrix.setPosition(position);
    joints.setMatrixAt(index, matrix);
  };

  return (time, speed) => {
    for (let i = 0; i < 8; i++) {
      const side = i < 4 ? -1 : 1;
      const pair = i % 4;
      const phase = time * speed + pair * 1.51 + side * 1.02;
      const step = Math.sin(phase);
      const lift = Math.max(0, Math.cos(phase));
      a.set(side * 0.135, 0.16 - pair * 0.099, 0.1 - pair * 0.043);
      b.set(
        side * (0.425 + 0.033 * Math.sin(pair * 1.3)),
        0.431 - pair * 0.193 + step * 0.037,
        0.215 + lift * 0.055,
      );
      c.set(
        side * (0.671 + 0.078 * Math.sin(pair * 1.21)),
        0.37 - pair * 0.238 + step * 0.074,
        0.057 + lift * 0.095,
      );
      d.set(
        side * (0.792 + 0.08 * Math.sin(pair * 1.19)),
        0.286 - pair * 0.254 + step * 0.102,
        -0.057 + lift * 0.12,
      );
      hook.set(d.x - side * 0.033, d.y + 0.027, d.z - 0.08);
      bone(legs, i * 3, a, b, 0.041);
      bone(legs, i * 3 + 1, b, c, 0.033);
      bone(legs, i * 3 + 2, c, d, 0.021);
      knuckle(i * 2, b, 0.047);
      knuckle(i * 2 + 1, c, 0.033);
      bone(points, i, d, hook, 0.021);
    }
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1;
      a.set(side * 0.105, 0.32, 0.251);
      b.set(side * (0.065 + 0.017 * Math.sin(time * 3.5)), 0.436, 0.349);
      bone(points, 8 + i, a, b, 0.036);
    }
    for (const batch of [legs, joints, points]) batch.instanceMatrix.needsUpdate = true;
  };
}

export function silk(radius: number): THREE.Group {
  const root = new THREE.Group();
  root.name = "Silk";
  const pane = new THREE.Group();
  const resident = new THREE.Group();
  radius = Math.max(0.001, radius);
  root.add(pane);
  pane.add(resident);
  webGeometry(pane, radius);
  const skitter = spider(resident, false);
  resident.scale.setScalar(radius * 0.145);
  animation.set(root, (time, agitated) => {
    const pace = agitated ? 2.25 : 0.83;
    const tick = time * pace;
    const distance = radius * (0.165 + 0.118 * Math.sin(tick * 0.72));
    resident.position.set(Math.cos(tick) * distance, Math.sin(tick * 1.16) * distance, radius * 0.018);
    resident.rotation.z = tick * 1.08 - Math.PI / 2;
    skitter(time, agitated ? 17 : 7.5);
    pane.rotation.set(
      Math.sin(time * 9.3) * (agitated ? 0.022 : 0.005),
      Math.sin(time * 7.1) * (agitated ? 0.015 : 0.004),
      0,
    );
    pane.scale.setScalar(1 + Math.sin(time * 11) * (agitated ? 0.015 : 0.003));
  });
  tremble(root, 0, false);
  return root;
}

export function tremble(group: THREE.Group, time: number, agitated: boolean): void {
  animation.get(group)?.(time, agitated);
}

export function widow(): THREE.Group {
  const root = new THREE.Group();
  root.name = "Widow";
  const stalker = new THREE.Group();
  root.add(stalker);
  const stride = spider(stalker, true);
  animation.set(root, (time) => {
    stalker.rotation.z = Math.sin(time * 2.3) * 0.055;
    stalker.rotation.x = Math.sin(time * 4.6) * 0.048;
    stalker.position.z = Math.sin(time * 5.4) * 0.022;
    stride(time, 7.4);
  });
  crawl(root, 0);
  return root;
}

export function crawl(group: THREE.Group, time: number): void {
  animation.get(group)?.(time, false);
}
