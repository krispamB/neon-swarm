import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Point = readonly [number, number, number];
type RescueState = "trapped" | "rescued" | "lost";
const TAU = Math.PI * 2;
const MINT = 0x82ffd4;
const AMBER = 0xffb454;
const CYAN = 0x7ff9ff;

const metal = (color: number, metalness = 0.28, roughness = 0.42) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness, flatShading: true });
const lit = (color: number) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
const halo = (color: number) =>
  new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    depthWrite: false,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

class Parts {
  private readonly batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private readonly matrix = new THREE.Matrix4();

  add(material: THREE.Material, geometry: THREE.BufferGeometry, at: Point = [0, 0, 0]): void {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    if (part !== geometry) geometry.dispose();
    part.applyMatrix4(this.matrix.makeTranslation(...at));
    const batch = this.batches.get(material);
    if (batch) batch.push(part);
    else this.batches.set(material, [part]);
  }

  box(material: THREE.Material, at: Point, size: Point): void {
    this.add(material, new THREE.BoxGeometry(...size), at);
  }

  tube(material: THREE.Material, a: Point, b: Point, width: number, tip = width, sides = 6): void {
    const end = new THREE.Vector3(...b);
    const start = new THREE.Vector3(...a);
    const delta = end.clone().sub(start);
    const orientation = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      delta.clone().normalize(),
    );
    const shape = new THREE.CylinderGeometry(tip, width, delta.length(), sides);
    shape.applyQuaternion(orientation);
    this.add(material, shape, start.lerp(end, 0.5).toArray());
  }

  attach(group: THREE.Group): void {
    for (const [material, shapes] of this.batches) {
      const shape = shapes.length === 1 ? shapes[0]! : mergeGeometries(shapes);
      if (shapes.length > 1) for (const part of shapes) part.dispose();
      if (shape) group.add(new THREE.Mesh(shape, material));
    }
    this.batches.clear();
  }
}

function loft(sections: Point[]): THREE.BufferGeometry {
  const outline = [
    [-0.62, 0.9],
    [0.62, 0.9],
    [1, 0.39],
    [1, -0.48],
    [0.6, -0.9],
    [-0.6, -0.9],
    [-1, -0.48],
    [-1, 0.39],
  ];
  const verts = sections.map(([z, w, h]) => outline.map(([x, y]) => [x! * w, y! * h, z] as Point));
  const vertices: number[] = [];
  const uv: number[] = [];
  const tri = (a: Point, b: Point, c: Point): void => {
    vertices.push(...a, ...b, ...c);
    uv.push(0, 0, 1, 0, 1, 1);
  };
  for (let j = 0; j < verts.length; j++) {
    const ring = verts[j]!;
    const next = verts[j + 1];
    for (let i = 0; i < ring.length; i++) {
      const n = (i + 1) % ring.length;
      if (next) {
        tri(ring[i]!, next[i]!, next[n]!);
        tri(ring[i]!, next[n]!, ring[n]!);
      }
      if (j === 0) tri([0, 0, sections[j]![0]], ring[i]!, ring[n]!);
      if (!next) tri([0, 0, sections[j]![0]], ring[n]!, ring[i]!);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

interface ShuttleMotion {
  hull: THREE.Group;
  jets: THREE.Group;
  jetGlow: THREE.MeshBasicMaterial;
  beacon: THREE.MeshBasicMaterial;
  cabin: THREE.MeshBasicMaterial;
  signs: THREE.MeshBasicMaterial;
  wreck: THREE.Group;
  skin: THREE.MeshStandardMaterial;
  enamel: THREE.MeshStandardMaterial;
  panel: THREE.MeshStandardMaterial;
  pings: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[];
  state?: RescueState;
}

const shuttles = new WeakMap<THREE.Group, ShuttleMotion>();

/** Civilian rescue shuttle. Local +Z is the bow and +Y is the dorsal side. */
export function shuttle(): THREE.Group {
  const root = new THREE.Group();
  root.name = "Kestrel civilian rescue shuttle";
  const hull = new THREE.Group();
  root.add(hull);
  const skin = metal(0xe4efeb, 0.16);
  const enamel = metal(0x398a78, 0.39);
  const panel = metal(0x344d58, 0.48);
  const thermal = metal(0x17232a, 0.44);
  const signs = lit(MINT);
  const cabin = lit(0xffd290);
  const beacon = lit(AMBER);
  const parts = new Parts();

  parts.add(
    skin,
    loft([
      [-0.69, 0.18, 0.15],
      [-0.55, 0.32, 0.24],
      [0.28, 0.33, 0.25],
      [0.55, 0.27, 0.22],
      [0.78, 0.19, 0.15],
      [0.91, 0.095, 0.085],
    ]),
  );
  parts.add(
    panel,
    loft([
      [-0.63, 0.14, 0.055],
      [-0.45, 0.24, 0.09],
      [0.35, 0.24, 0.09],
      [0.68, 0.15, 0.06],
      [0.82, 0.075, 0.035],
    ]),
    [0, -0.15, 0],
  );
  parts.add(
    enamel,
    loft([
      [-0.52, 0.08, 0.07],
      [-0.28, 0.2, 0.077],
      [0.18, 0.19, 0.079],
      [0.33, 0.11, 0.04],
    ]),
    [0, 0.17, 0],
  );
  parts.add(
    panel,
    loft([
      [0.33, 0.19, 0.045],
      [0.47, 0.21, 0.056],
      [0.6, 0.16, 0.049],
      [0.72, 0.09, 0.03],
    ]),
    [0, 0.16, 0],
  );
  parts.add(
    cabin,
    loft([
      [0.397, 0.155, 0.035],
      [0.48, 0.176, 0.046],
      [0.6, 0.139, 0.038],
      [0.69, 0.078, 0.022],
    ]),
    [0, 0.181, 0],
  );
  parts.box(panel, [0, 0.219, 0.535], [0.019, 0.036, 0.275]);
  parts.box(panel, [0, 0.233, 0.493], [0.3, 0.015, 0.018]);
  parts.box(skin, [0, 0.139, 0.738], [0.133, 0.035, 0.102]);

  for (const side of [-1, 1]) {
    const x = side * 0.44;
    parts.add(
      skin,
      loft([
        [-0.72, 0.09, 0.08],
        [-0.63, 0.145, 0.125],
        [-0.2, 0.151, 0.125],
        [-0.04, 0.111, 0.08],
        [0.08, 0.046, 0.038],
      ]),
      [x, -0.072, 0],
    );
    parts.add(
      panel,
      loft([
        [-0.735, 0.095, 0.091],
        [-0.676, 0.126, 0.104],
        [-0.629, 0.116, 0.091],
      ]),
      [x, -0.073, 0],
    );
    parts.add(thermal, new THREE.TorusGeometry(0.064, 0.011, 5, 12), [x, -0.073, -0.739]);
    parts.add(
      enamel,
      loft([
        [-0.48, 0.092, 0.036],
        [-0.27, 0.091, 0.04],
        [-0.12, 0.041, 0.019],
      ]),
      [x, 0.044, 0],
    );
    parts.tube(panel, [side * 0.22, -0.095, -0.26], [side * 0.54, -0.087, -0.43], 0.063, 0.028, 5);
    parts.tube(skin, [side * 0.27, -0.1, -0.5], [side * 0.57, -0.08, -0.61], 0.049, 0.028, 5);
    parts.box(thermal, [side * 0.325, 0.004, 0.1], [0.03, 0.193, 0.224]);
    parts.box(signs, [side * 0.348, 0.004, 0.1], [0.012, 0.152, 0.041]);
    parts.box(signs, [side * 0.348, 0.004, 0.1], [0.012, 0.042, 0.153]);
    for (const z of [-0.28, -0.187, 0.256]) {
      parts.box(panel, [side * 0.315, 0.077, z], [0.023, 0.073, 0.075]);
      parts.box(cabin, [side * 0.329, 0.081, z], [0.012, 0.046, 0.046]);
    }
    parts.box(signs, [x, 0.079, -0.2], [0.037, 0.015, 0.091]);
    parts.box(beacon, [side * 0.59, -0.053, -0.41], [0.018, 0.027, 0.084]);
    for (const z of [-0.52, -0.47, -0.42])
      parts.box(thermal, [side * 0.412, -0.195, z], [0.13, 0.014, 0.017]);
  }
  parts.box(thermal, [0, 0.246, -0.12], [0.215, 0.015, 0.211]);
  parts.box(signs, [0, 0.257, -0.12], [0.048, 0.012, 0.178]);
  parts.box(signs, [0, 0.257, -0.12], [0.178, 0.012, 0.048]);
  parts.tube(panel, [0, 0.23, -0.391], [0, 0.346, -0.452], 0.017, 0.008);
  parts.add(beacon, new THREE.IcosahedronGeometry(0.027), [0, 0.35, -0.455]);
  parts.attach(hull);

  const jets = new THREE.Group();
  jets.position.z = -0.739;
  hull.add(jets);
  const nozzles = new Parts();
  const jetGlow = lit(0x8aedff);
  for (const x of [-0.44, 0.44]) {
    nozzles.tube(jetGlow, [x, -0.073, 0.012], [x, -0.073, -0.118], 0.055, 0.005, 9);
  }
  nozzles.attach(jets);

  const wreck = new THREE.Group();
  hull.add(wreck);
  const scorched = new Parts();
  scorched.add(
    thermal,
    loft([
      [-0.51, 0.123, 0.028],
      [-0.29, 0.166, 0.045],
      [-0.1, 0.095, 0.013],
      [0.19, 0.02, 0.009],
    ]),
    [0.12, 0.206, 0],
  );
  for (const [a, b] of [
    [
      [0.1, 0.265, -0.37],
      [-0.05, 0.268, -0.15],
    ],
    [
      [-0.05, 0.268, -0.15],
      [-0.106, 0.243, 0.043],
    ],
    [
      [0.1, 0.267, -0.37],
      [0.244, 0.24, -0.184],
    ],
    [
      [0.244, 0.24, -0.184],
      [0.353, 0.12, -0.111],
    ],
    [
      [-0.41, -0.033, -0.73],
      [-0.49, 0.071, -0.657],
    ],
  ] as const)
    scorched.tube(thermal, a, b, 0.014, 0.007, 4);
  scorched.attach(wreck);

  const pings = Array.from({ length: 2 }, () => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.008, 4, 28), halo(AMBER));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.04;
    root.add(ring);
    return ring;
  });
  shuttles.set(root, { hull, jets, jetGlow, beacon, cabin, signs, wreck, skin, enamel, panel, pings });
  distress(root, 0, "trapped");
  return root;
}

export function distress(group: THREE.Group, time: number, state: RescueState): void {
  const model = shuttles.get(group);
  if (!model) return;
  const lost = state === "lost";
  const trapped = state === "trapped";
  if (model.state !== state) {
    model.state = state;
    model.wreck.visible = lost;
    model.jets.visible = !lost;
    model.skin.color.setHex(lost ? 0x433b38 : 0xe4efeb);
    model.enamel.color.setHex(lost ? 0x333633 : 0x398a78);
    model.panel.color.setHex(lost ? 0x27292a : 0x344d58);
    model.signs.color.setHex(lost ? 0x305445 : MINT);
    model.cabin.color.setHex(lost ? 0x542a17 : 0xffd290);
    model.hull.rotation.z = lost ? -0.24 : 0;
  }
  const burst = Math.pow(Math.max(0, Math.cos(time * TAU * (trapped ? 1.45 : 0.61))), 16);
  model.beacon.color
    .setHex(lost ? 0xff572a : trapped ? AMBER : MINT)
    .multiplyScalar(lost ? 0.1 + 0.52 * burst : 0.39 + 0.61 * burst);
  model.jetGlow.color.setHex(trapped ? 0x67cafa : 0xa1f8ff).multiplyScalar(0.79 + 0.21 * Math.sin(time * 24));
  model.jets.scale.z = (trapped ? 0.57 : 1.04) + 0.11 * Math.sin(time * 31) + 0.07 * Math.sin(time * 18);
  for (const [i, ping] of model.pings.entries()) {
    ping.visible = trapped;
    if (!trapped) continue;
    const phase = (((time * 0.88 + i / model.pings.length) % 1) + 1) % 1;
    ping.scale.setScalar(0.85 + 1.42 * phase);
    ping.material.opacity = 0.62 * (1 - phase) ** 1.35;
  }
}

interface ResonatorMotion {
  crystal: THREE.Mesh;
  wave: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  light: THREE.MeshBasicMaterial;
  conductor: THREE.MeshBasicMaterial;
  active?: boolean;
}

const resonators = new WeakMap<THREE.Group, ResonatorMotion>();

/** Self-contained sonar resonator. The white docking pedestal is on the -Y side. */
export function resonator(): THREE.Group {
  const root = new THREE.Group();
  root.name = "Aster sonar resonator";
  const ceramic = metal(0xe5eee7, 0.16, 0.36);
  const base = metal(0x50656b, 0.47);
  const brass = metal(0xb88a58, 0.52);
  const black = metal(0x1e2930, 0.3);
  const light = lit(AMBER);
  const conductor = lit(0xffe1a0);
  const parts = new Parts();
  parts.add(base, new THREE.CylinderGeometry(0.315, 0.37, 0.128, 10), [0, -0.65, 0]);
  parts.add(ceramic, new THREE.CylinderGeometry(0.439, 0.323, 0.147, 10), [0, -0.516, 0]);
  parts.add(black, new THREE.CylinderGeometry(0.446, 0.441, 0.04, 10), [0, -0.43, 0]);
  parts.add(ceramic, new THREE.CylinderGeometry(0.302, 0.416, 0.09, 10), [0, -0.363, 0]);
  parts.add(base, new THREE.CylinderGeometry(0.19, 0.246, 0.21, 8), [0, -0.241, 0]);
  parts.add(brass, new THREE.CylinderGeometry(0.197, 0.176, 0.04, 8), [0, -0.133, 0]);
  parts.add(light, new THREE.TorusGeometry(0.315, 0.013, 5, 24).rotateX(Math.PI / 2), [0, -0.395, 0]);
  for (const side of [-1, 1]) {
    const a: Point = [side * 0.105, -0.127, 0];
    const b: Point = [side * 0.263, 0.1, 0];
    const c: Point = [side * 0.3, 0.56, 0];
    const d: Point = [side * 0.225, 0.795, 0];
    parts.tube(ceramic, a, b, 0.095, 0.087, 5);
    parts.tube(ceramic, b, c, 0.088, 0.056, 5);
    parts.tube(brass, c, d, 0.057, 0.033, 5);
    parts.tube(light, [side * 0.19, 0.11, 0.03], [side * 0.236, 0.56, 0.03], 0.031, 0.022, 5);
    parts.tube(conductor, [side * 0.236, 0.56, 0.03], [side * 0.236, 0.737, 0.024], 0.023, 0.01, 5);
    parts.tube(brass, [side * 0.35, -0.34, 0], [side * 0.31, -0.153, 0], 0.037, 0.018);
    parts.tube(base, [side * 0.31, -0.153, 0], b, 0.023, 0.02);
    for (const y of [0.2, 0.31, 0.41]) {
      parts.box(black, [side * (0.263 + y * 0.058), y, 0.068], [0.069, 0.025, 0.021]);
      parts.box(light, [side * (0.263 + y * 0.058), y, 0.081], [0.038, 0.012, 0.012]);
    }
  }
  for (const z of [-0.269, 0.269]) {
    for (const x of [-0.095, 0, 0.095]) parts.box(black, [x, -0.462, z * 1.3], [0.059, 0.041, 0.019]);
    parts.box(conductor, [0, -0.462, z * 1.348], [0.039, 0.017, 0.01]);
  }
  parts.attach(root);

  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.104), conductor);
  crystal.scale.y = 1.46;
  root.add(crystal);
  const wave = new THREE.Mesh(new THREE.TorusGeometry(0.206, 0.006, 4, 28), halo(AMBER));
  wave.rotation.x = Math.PI / 2;
  root.add(wave);
  resonators.set(root, { crystal, wave, light, conductor });
  resonate(root, 0, false);
  return root;
}

export function resonate(group: THREE.Group, time: number, active: boolean): void {
  const model = resonators.get(group);
  if (!model) return;
  if (model.active !== active) {
    model.active = active;
    model.wave.material.color.setHex(active ? CYAN : AMBER);
  }
  const cycle = (((time * (active ? 1.2 : 0.56)) % 1) + 1) % 1;
  model.light.color.setHex(active ? CYAN : AMBER).multiplyScalar(0.76 + 0.24 * Math.sin(TAU * cycle));
  model.conductor.color.setHex(active ? 0xcbffff : 0xffe1a0);
  model.crystal.position.y = 0.256 + 0.041 * Math.sin(TAU * cycle);
  model.crystal.rotation.y = time * (active ? 3.3 : 1.6);
  model.crystal.rotation.z = Math.sin(time * 2.6) * 0.18;
  model.wave.position.y = 0.17 + cycle * 0.28;
  model.wave.scale.setScalar(0.69 + cycle * (active ? 1.66 : 0.55));
  model.wave.material.opacity = (active ? 0.77 : 0.4) * (1 - cycle);
}
