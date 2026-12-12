import * as THREE from "three";
import type { Point } from "./missions";
import type { Sortie } from "./sortie";

type Shape = "box" | "ball" | "oct" | "pipe" | "neck" | "torus" | "arch";
type Surface = "pale" | "metal" | "shade" | "glass" | "fire" | "ghost";
type Piece = [Shape, Surface, Point, Point, Point?];
type Pose = (time: number, near: number, completion: number, object: THREE.Object3D) => void;
interface Prop {
  pivot: THREE.Object3D;
  home: THREE.Vector3;
  pose: Pose;
  pieces: Piece[];
}

const zero: Point = [0, 0, 0];
const box = (surface: Surface, at: Point, size: Point, rot?: Point): Piece => ["box", surface, at, size, rot];
const ball = (surface: Surface, at: Point, size: Point, rot?: Point): Piece => [
  "ball",
  surface,
  at,
  size,
  rot,
];
const pipe = (surface: Surface, at: Point, size: Point, rot?: Point): Piece => [
  "pipe",
  surface,
  at,
  size,
  rot,
];
const ring = (surface: Surface, at: Point, size: Point, rot?: Point): Piece => [
  "torus",
  surface,
  at,
  size,
  rot,
];
const palettes = [0x83e6ea, 0xffa258, 0x79ffc2, 0xdbadff, 0xff7189] as const;

const wreck: Piece[] = [
  ["oct", "pale", [0, 0, 0.3], [3.1, 1.85, 7.5]],
  box("metal", [0, -0.1, 1.2], [2.7, 1.1, 5.6]),
  ball("glass", [0, 0.87, -1.08], [1.33, 1.12, 2.1]),
  box("pale", [-2.7, -0.08, 1], [4.2, 0.42, 2.45], [0.16, -0.54, -0.18]),
  box("pale", [1.94, -0.07, 1.68], [2.07, 0.42, 1.8], [-0.35, 0.7, 0.2]),
  box("fire", [-3.62, 0.14, 1.5], [0.28, 0.12, 1.42], [0, -0.54, -0.1]),
  box("fire", [1.7, 0.37, 2.07], [0.35, 0.15, 1.23], [0, 0.7, 0.2]),
  pipe("shade", [-0.78, 0, 3.52], [0.75, 1.61, 0.75], [Math.PI / 2, 0, 0]),
  pipe("shade", [0.78, 0, 3.52], [0.75, 1.61, 0.75], [Math.PI / 2, 0, 0]),
  ball("fire", [1.7, -0.1, 1.6], [0.21, 0.14, 0.29]),
];

const suit: Piece[] = [
  ball("pale", [0, 1.54, 0], [0.84, 0.83, 0.87]),
  ball("glass", [0, 1.55, 0.36], [0.63, 0.47, 0.36]),
  box("pale", [0, 0.42, 0], [0.92, 1.55, 0.52]),
  box("metal", [0, 0.62, -0.43], [0.72, 1.17, 0.53]),
  box("fire", [0.13, 0.62, 0.27], [0.14, 0.16, 0.06]),
  box("shade", [0, -0.05, 0], [1.02, 0.22, 0.61]),
  ball("pale", [-0.7, 0.45, 0.04], [0.42, 1.13, 0.46], [0, 0, -0.37]),
  ball("pale", [0.68, 0.5, 0.05], [0.46, 1.15, 0.45], [0, 0, 0.61]),
  ball("pale", [-0.28, -0.74, 0.04], [0.47, 1.6, 0.48], [0.14, 0, -0.13]),
  ball("pale", [0.3, -0.68, 0.04], [0.47, 1.53, 0.47], [-0.17, 0, 0.25]),
  box("shade", [-0.34, -1.8, 0.11], [0.47, 0.34, 0.68]),
  box("shade", [0.4, -1.63, 0.02], [0.43, 0.34, 0.67]),
];

const urn: Piece[] = [
  ["neck", "pale", [0, 0, 0], [1.3, 1.78, 1.3]],
  pipe("shade", [0, 0.83, 0], [0.67, 0.15, 0.67]),
  pipe("metal", [0, -0.72, 0], [1.07, 0.12, 1.07]),
  ring("fire", [0, 0.2, 0], [0.6, 0.6, 0.2], [Math.PI / 2, 0, 0]),
];

const bed: Piece[] = [
  box("metal", [0, -0.72, 0], [2.44, 0.42, 5.86]),
  box("pale", [0, -0.24, 0], [2.13, 0.37, 5.46]),
  box("pale", [0, 0.05, -1.8], [1.71, 0.37, 1.2]),
  box("shade", [0, -0.14, 0.61], [1.81, 0.28, 3.2]),
  box("metal", [-1.15, -0.06, 0], [0.14, 0.3, 5.7]),
  box("metal", [1.15, -0.06, 0], [0.14, 0.3, 5.7]),
  box("fire", [0, -0.51, 2.99], [0.92, 0.18, 0.1]),
  box("fire", [0, -0.51, -2.99], [0.92, 0.18, 0.1]),
];

const chamber: Piece[] = [
  ball("glass", [0, 0, 0], [2.79, 6.4, 2.7]),
  pipe("metal", [0, -2.22, 0], [2.84, 0.53, 2.84]),
  pipe("metal", [0, 2.22, 0], [2.7, 0.53, 2.7]),
  ring("fire", [0, -1.98, 0], [1.33, 1.33, 0.23], [Math.PI / 2, 0, 0]),
  ring("fire", [0, 1.98, 0], [1.28, 1.28, 0.23], [Math.PI / 2, 0, 0]),
  ball("shade", [0, 0.62, 1.24], [0.88, 1.07, 0.36]),
  ball("shade", [0, -0.56, 1.25], [0.78, 1.62, 0.27]),
  ball("shade", [-0.38, -0.48, 1.2], [0.23, 1.26, 0.2], [0, 0, -0.34]),
  ball("shade", [0.37, -0.4, 1.21], [0.23, 1.23, 0.2], [0, 0, 0.24]),
  box("ghost", [0.14, 0.76, 1.41], [0.15, 0.066, 0.06]),
  box("ghost", [-0.17, 0.75, 1.42], [0.15, 0.065, 0.06]),
];

const phone: Piece[] = [
  box("metal", [0, 0, 0], [2.52, 2.6, 0.74], [-0.15, 0, 0]),
  box("shade", [0, 0, 0.4], [2.14, 2.17, 0.18]),
  ["arch", "pale", [0, 0.64, 0.58], [0.87, 0.43, 0.88]],
  ball("pale", [-0.79, 0.64, 0.63], [0.52, 0.57, 0.43]),
  ball("pale", [0.79, 0.64, 0.63], [0.52, 0.57, 0.43]),
  ring("pale", [0, -0.42, 0.58], [0.49, 0.49, 0.91]),
  ball("glass", [0, -0.42, 0.58], [0.52, 0.52, 0.15]),
  ball("fire", [0.82, -0.93, 0.58], [0.21, 0.21, 0.13]),
];

function drifting(seed: number, size = 1, force = 1): Pose {
  return (t, near, done, o) => {
    const phase = t * 0.38 + seed;
    o.position.x += Math.sin(phase * 0.74) * force;
    o.position.y += Math.sin(phase) * force * 0.7;
    o.position.z += Math.cos(phase * 0.9) * force * 0.36;
    o.rotation.set(
      Math.sin(phase * 0.9) * 0.22 + seed * 0.17,
      seed * 0.36 + Math.sin(phase * 0.46) * 0.35,
      Math.sin(phase * 0.71) * 0.14 + (near + done * 1.6) * 0.1 * Math.sin(phase * 7.0),
    );
    o.scale.setScalar(size);
  };
}

function wire(points: THREE.Vector3[], color: number, opacity: number): THREE.Line {
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({
      color,
      opacity,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
}

function tether(root: THREE.Group, start: Point, end: Point, color: number, sag: number): void {
  const a = new THREE.Vector3(...start);
  const b = new THREE.Vector3(...end);
  const middle = a.clone().lerp(b, 0.5);
  middle.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, middle, b);
  const line = wire(curve.getPoints(11), color, 0.31);
  line.name = "Prop tether";
  root.add(line);
}

function batchTethers(root: THREE.Group): void {
  const tethers = root.children.filter(
    (child): child is THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial> =>
      child instanceof THREE.Line && child.name === "Prop tether",
  );
  if (tethers.length === 0) return;
  const vertices: number[] = [];
  const material = tethers[0]!.material;
  for (const line of tethers) {
    const positions = line.geometry.getAttribute("position");
    for (let i = 1; i < positions.count; i++) {
      vertices.push(
        positions.getX(i - 1),
        positions.getY(i - 1),
        positions.getZ(i - 1),
        positions.getX(i),
        positions.getY(i),
        positions.getZ(i),
      );
    }
    root.remove(line);
    line.geometry.dispose();
    if (line.material !== material) line.material.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  root.add(new THREE.LineSegments(geometry, material));
}

function echoRings(
  root: THREE.Group,
  at: Point,
  glow: number,
  baseSize: number,
  rotation: Point,
): (t: number, n: number, done: number) => void {
  const points = Array.from({ length: 73 }, (_, index) => {
    const angle = (index / 72) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0);
  });
  const group = new THREE.Group();
  group.position.set(...at);
  group.rotation.set(...rotation);
  root.add(group);
  const rings = Array.from({ length: 3 }, () => {
    const line = wire(points, glow, 0.1);
    group.add(line);
    return line;
  });
  return (t, near, done) => {
    for (let i = 0; i < rings.length; i++) {
      const line = rings[i]!;
      const age = (t * 0.4 + i / 3) % 1;
      line.position.z = age * 10;
      line.scale.setScalar(baseSize * (0.43 + age * 0.65));
      (line.material as THREE.LineBasicMaterial).opacity =
        (1 - age) ** 2 * (0.19 + near * 0.59 + done * 0.45);
    }
  };
}

type Place = (pieces: Piece[], at: Point, pose: Pose) => void;
type Effect = (t: number, near: number, done: number) => void;

function salvage(root: THREE.Group, place: Place, glow: number): Effect[] {
  const effects: Effect[] = [];
  const wrecks: Point[] = [
    [-27, 16, 60],
    [23, -15, 47],
    [-115, -30, -27],
    [114, 57, -69],
  ];
  wrecks.forEach((at, index) => {
    place(wreck, at, drifting(index * 2.2 + 1.4, index < 2 ? 2.4 : 2.4, 0.87));
    for (let i = 0; i < 4; i++) {
      const side = index % 2 ? 1 : -1;
      tether(
        root,
        [at[0] + side * (9 + i * 2.5), at[1] + 11 + i * 2, at[2] - 14],
        [at[0] - 2 + i * 1.3, at[1] - 3 + i * 1.6, at[2] + 5 - i * 2.4],
        0xb9cadb,
        1.7 + i * 0.6,
      );
    }
    effects.push(echoRings(root, at, glow, 7.5, [0.65, 0.25, 0.2]));
  });
  place(suit, [-13, 0, 52], drifting(3.1, 1.3, 1.1));
  place(suit, [-113, -44, -28], drifting(5.0, 1.45, 2.1));
  place(urn, [-17, 4, 57], drifting(8.7, 0.78, 1.7));
  place(urn, [13, -13, 57], drifting(11, 0.7, 2.1));
  return effects;
}

function furnace(root: THREE.Group, place: Place, glow: number): Effect[] {
  const conveyor: Piece[] = [
    box("metal", [-2.1, -0.2, 0], [0.25, 0.35, 33.5]),
    box("metal", [2.1, -0.2, 0], [0.25, 0.35, 33.5]),
    ...Array.from({ length: 15 }, (_, i) =>
      pipe(
        i % 3 === 0 ? "fire" : "shade",
        [0, -0.2, (i - 7) * 2.25],
        [0.41, 4.18, 0.41],
        [0, 0, Math.PI / 2],
      ),
    ),
  ];
  const centers: Point[] = [
    [-16, -11, 60],
    [-98, 27, 37],
    [17, -37, -64],
    [114, 24, -43],
  ];
  const effects: Effect[] = [];
  centers.forEach((at, aisle) => {
    place(conveyor, at, (_t, _near, _done, o) => {
      o.rotation.y = aisle < 2 ? -0.29 : 0.25;
    });
    for (let i = 0; i < 7; i++) {
      place(urn, at, (t, near, done, o) => {
        const travel = ((t * (1.84 + aisle * 0.27) + i * 4.5) % 32.0) - 16.0;
        o.position.z += travel;
        o.position.x += travel * (aisle < 2 ? -0.3 : 0.255);
        o.position.y += 1.57 + Math.max(0, Math.sin(t * 1.7 + i)) * (near * 0.7 + done * 1.8);
        o.rotation.z = Math.sin(i + t * 1.8) * (0.11 + done * 0.41);
        o.scale.setScalar(1.14);
      });
    }
    effects.push(echoRings(root, [at[0], at[1] + 4, at[2] - 11], glow, 7, [Math.PI / 2, 0, 0]));
  });
  const papers: Piece[] = [
    box("pale", [0, 0, 0], [0.87, 1.32, 0.016]),
    box("shade", [0, 0.43, 0.017], [0.63, 0.058, 0.01]),
    box("shade", [0, 0.25, 0.017], [0.49, 0.031, 0.01]),
  ];
  for (let i = 0; i < 10; i++)
    place(
      papers,
      [-13 + (i % 4) * 3.5, -5 + (i % 2) * 4.8, 57 + ((i * 8) % 34)],
      drifting(i * 2.2, 1.0, 3.2),
    );
  return effects;
}

function quarantine(root: THREE.Group, place: Place, glow: number): Effect[] {
  const effects: Effect[] = [];
  const sites: Point[] = [
    [-24, 1, 65],
    [22, -3, 71],
    [102, -32, 53],
    [-13, 37, -43],
    [-106, -30, -83],
  ];
  sites.forEach((at, index) => {
    if (index < 2) {
      for (let i = 0; i < 4; i++) {
        const [x, y, z] = at;
        place(bed, [x + (i % 2) * 6 - 3, y - i * 1.3, z - i * 5.8], (t, near, done, o) => {
          const bend = Math.min(0.84, near * near * 0.76 + done * 0.39);
          o.position.y += Math.sin(t * 0.8 + i * 0.32) * 0.77;
          o.rotation.set(
            -0.09 + bend + 0.11 * Math.sin(t + i * 0.53),
            index === 0 ? -0.68 : 0.53,
            bend * 0.4,
          );
          o.scale.setScalar(1.27);
        });
      }
    } else {
      for (const side of [-1, 1]) {
        const [x, y, z] = at;
        place(chamber, [x + 4.3 * side, y, z - side * 4], drifting(side * 1.9 + index, 1.35, 0.75));
      }
    }
    effects.push(echoRings(root, at, glow, index < 2 ? 9.0 : 10.5, [Math.PI * 0.48, 0, 0]));
  });
  place(chamber, [26, 10, 76], drifting(0.29, 1.54, 0.92));
  return effects;
}

function array(root: THREE.Group, place: Place, glow: number): Effect[] {
  const antenna: Piece[] = [
    pipe("metal", [0, -4.5, 0], [1.5, 8, 1.5]),
    box("shade", [0, -8.1, 0], [4.8, 0.97, 4.8]),
    ring("pale", [0, 0, 0], [4.4, 4.4, 0.89]),
    ring("fire", [0, 0, 0.21], [4.5, 4.5, 0.28]),
    pipe("metal", [0, 0, 0.62], [0.64, 3, 0.64], [Math.PI / 2, 0, 0]),
    ball("ghost", [0, 0, 2.33], [0.65, 0.65, 0.65]),
    box("metal", [0, 0, -0.17], [7.9, 0.31, 0.45], [0, 0, 0.32]),
    box("metal", [0, 0, -0.17], [0.31, 7.9, 0.42], [0, 0, 0.32]),
  ];
  const sites: Point[] = [
    [-24, 11, 71],
    [27, 8, 54],
    [-115, 50, 54],
    [110, -38, 16],
    [9, 53, -81],
  ];
  const effects = sites.map((site, i) => {
    place(antenna, site, (t, near, done, o) => {
      const lock = Math.min(1, near * 3 + done * 2);
      o.rotation.set(
        0.28 + 0.2 * Math.sin(t * 0.36 + i),
        (i % 2 ? -0.6 : 0.6) * (1 - lock),
        Math.sin(t * 14 + i) * lock * 0.016,
      );
      o.scale.setScalar(i < 2 ? 1.25 : 1.03);
    });
    return echoRings(root, site, glow, i < 2 ? 10.5 : 9.2, [0.32, 0, 0]);
  });
  place(phone, [-13, 5, 65], drifting(2.7, 1.48, 1.65));
  return effects;
}

function switchboard(root: THREE.Group, place: Place, glow: number): Effect[] {
  const sites: Point[] = [
    [-26, -13, 73],
    [25, 13, 63],
    [-116, -36, 8],
    [119, 39, 2],
    [0, 36, -71],
  ];
  const effects: Effect[] = [];
  sites.forEach((at, site) => {
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * 6.283 + site * 1.28;
      const center: Point = [
        at[0] + Math.cos(angle) * 6.9,
        at[1] + Math.sin(angle) * 6.7,
        at[2] + (i % 2) * 4.8,
      ];
      place(phone, center, (t, near, done, o) => {
        o.position.x += Math.cos(angle + t * 0.47) * (0.8 + done * 1.4);
        o.position.y += Math.sin(angle + t * 0.47) * (1.1 + done * 1.4);
        o.rotation.set(
          Math.sin(t * 0.4 + angle) * 0.28,
          Math.cos(angle + t * 0.38) * 0.67,
          Math.sin(t * 0.52 + angle) * 0.4 + Math.sin(t * 24 + i) * (0.015 + near * 0.04),
        );
        o.scale.setScalar(site < 2 ? 1.51 : 1.2);
      });
      tether(root, [at[0], at[1] + 13, at[2] - 9], center, glow, 4.1);
    }
    effects.push(echoRings(root, at, glow, 11.8, [0.23, -0.25, 0.1]));
  });
  const horror = new THREE.Group();
  horror.position.set(-36, 93, -479);
  const shadow = new THREE.MeshBasicMaterial({ color: 0x05030b, fog: false });
  const iris = new THREE.MeshBasicMaterial({ color: 0xff6f87, fog: false, toneMapped: false });
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), shadow);
  head.scale.set(42, 36, 25);
  horror.add(head);
  const eyes = new THREE.Group();
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const mark = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 5), iris);
      mark.position.set(sign * (9 + i * 5), 6 + i * 2.6, 23 - i * 1.3);
      mark.scale.set(2.8 - i * 0.47, 0.66 - i * 0.13, 1.0);
      mark.rotation.z = sign * 0.26;
      eyes.add(mark);
    }
    for (let i = 0; i < 5; i++) {
      const bend = i * 16;
      const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sign * 18, 3 - i * 6, 0),
        new THREE.Vector3(sign * 58, 40 - bend * 0.32, -5),
        new THREE.Vector3(sign * (91 + i * 10), 63 - bend * 0.81, -7),
        new THREE.Vector3(sign * (153 + i * 15), 21 - bend * 1.65, -13),
        new THREE.Vector3(sign * (208 + i * 12), -36 - bend * 2.12, -22),
      ]);
      const anatomy = new THREE.TubeGeometry(path, 24, 4.6 - 0.35 * i, 5, false);
      const vertices = anatomy.getAttribute("position");
      const center = new THREE.Vector3();
      for (let row = 0; row <= 24; row++) {
        path.getPointAt(row / 24, center);
        const taper = Math.pow(1 - row / 25, 0.65);
        for (let column = 0; column < 6; column++) {
          const index = row * 6 + column;
          vertices.setXYZ(
            index,
            center.x + (vertices.getX(index) - center.x) * taper,
            center.y + (vertices.getY(index) - center.y) * taper,
            center.z + (vertices.getZ(index) - center.z) * taper,
          );
        }
      }
      horror.add(new THREE.Mesh(anatomy, shadow));
    }
  }
  horror.add(eyes);
  root.add(horror);
  effects.push((t, near, done) => {
    horror.position.x = -43 + Math.sin(t * 0.24) * 30;
    horror.position.y = 95 - done * 23 + Math.sin(t * 0.4) * 8;
    horror.rotation.z = Math.sin(t * 0.25) * 0.13;
    eyes.scale.y = 0.52 + 0.48 * Math.max(0, Math.sin(t * 0.81)) + near * 0.5;
  });
  return effects;
}

export function hauntings(scene: THREE.Scene, f: Sortie): (time: number) => void {
  const glow = palettes[f.level] ?? palettes[0];
  const root = new THREE.Group();
  root.name = "Environmental tableaux";
  scene.add(root);
  const props: Prop[] = [];
  const place: Place = (pieces, at, pose) => {
    props.push({ pivot: new THREE.Object3D(), home: new THREE.Vector3(...at), pose, pieces });
  };
  const effects = ([salvage, furnace, quarantine, array, switchboard][f.level] ?? salvage)(root, place, glow);
  batchTethers(root);
  const geometries = new Map<Shape, THREE.BufferGeometry>();
  const materials: Record<Surface, THREE.Material> = {
    pale: new THREE.MeshStandardMaterial({
      color: 0xb9bfb5,
      metalness: 0.21,
      roughness: 0.66,
      emissive: 0x1c273b,
      emissiveIntensity: 0.3,
    }),
    metal: new THREE.MeshStandardMaterial({
      color: 0x465773,
      metalness: 0.66,
      roughness: 0.39,
      emissive: 0x10233b,
      emissiveIntensity: 0.24,
    }),
    shade: new THREE.MeshStandardMaterial({ color: 0x141a25, metalness: 0.23, roughness: 0.44 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x253f43,
      metalness: 0.61,
      roughness: 0.19,
      emissive: glow,
      emissiveIntensity: 0.19,
    }),
    fire: new THREE.MeshBasicMaterial({ color: glow, toneMapped: false }),
    ghost: new THREE.MeshBasicMaterial({ color: 0xe5fbff, toneMapped: false }),
  };
  const geometry = (shape: Shape): THREE.BufferGeometry => {
    const existing = geometries.get(shape);
    if (existing) return existing;
    const make: Record<Shape, () => THREE.BufferGeometry> = {
      box: () => new THREE.BoxGeometry(1, 1, 1),
      ball: () => new THREE.SphereGeometry(0.5, 12, 8),
      oct: () => new THREE.OctahedronGeometry(0.5),
      pipe: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
      neck: () =>
        new THREE.LatheGeometry(
          [
            new THREE.Vector2(0, -0.41),
            new THREE.Vector2(0.3, -0.41),
            new THREE.Vector2(0.47, -0.23),
            new THREE.Vector2(0.48, 0.06),
            new THREE.Vector2(0.28, 0.3),
            new THREE.Vector2(0.25, 0.42),
          ],
          13,
        ),
      torus: () => new THREE.TorusGeometry(1, 0.07, 5, 28),
      arch: () => new THREE.TorusGeometry(1, 0.16, 6, 15, Math.PI),
    };
    const result = make[shape]();
    geometries.set(shape, result);
    return result;
  };

  type Slot = { prop: Prop; relative: THREE.Matrix4 };
  type Grouped = { shape: Shape; surface: Surface; slots: Slot[] };
  const grouped = new Map<string, Grouped>();
  const local = new THREE.Object3D();
  for (const prop of props)
    for (const [shape, surface, at, scale, rotation = zero] of prop.pieces) {
      const key = `${shape}/${surface}`;
      let bucket = grouped.get(key);
      if (!bucket) {
        bucket = { shape, surface, slots: [] };
        grouped.set(key, bucket);
      }
      local.position.set(...at);
      local.rotation.set(...rotation);
      local.scale.set(...scale);
      local.updateMatrix();
      bucket.slots.push({ prop, relative: local.matrix.clone() });
    }
  const batches = [...grouped.values()].map(({ shape, surface, slots }) => {
    const mesh = new THREE.InstancedMesh(geometry(shape), materials[surface], slots.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    root.add(mesh);
    return { mesh, slots };
  });
  let nextObjective = f.index;
  let lastEvent = -999;
  const matrix = new THREE.Matrix4();
  const update = (time: number): void => {
    if (f.index !== nextObjective) {
      lastEvent = time;
      nextObjective = f.index;
    }
    const completion = Math.max(0, 1 - (time - lastEvent) / 3.0);
    let closest = 0;
    for (const prop of props) {
      prop.pivot.position.copy(prop.home);
      const distance = f.origin.distanceTo(prop.home);
      const near = Math.max(0, 1 - distance / 49);
      closest = Math.max(closest, near);
      prop.pose(time, near, completion, prop.pivot);
      prop.pivot.updateMatrix();
    }
    for (const { mesh, slots } of batches) {
      for (let i = 0; i < slots.length; i++) {
        const { prop, relative } = slots[i]!;
        matrix.multiplyMatrices(prop.pivot.matrix, relative);
        mesh.setMatrixAt(i, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const effect of effects) effect(time, closest, completion);
    (materials.glass as THREE.MeshStandardMaterial).emissiveIntensity =
      0.13 + closest * 0.16 + completion * 0.31 + Math.sin(time * 3.7) * 0.029;
  };
  update(0);
  return update;
}
