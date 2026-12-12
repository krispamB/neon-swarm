import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type V = readonly [number, number, number];
type Motion = (time: number) => void;

const TAU = 2 * Math.PI;
const motions = new WeakMap<THREE.Group, Motion[]>();
const animated = new WeakSet<THREE.Object3D>();
const shell = (color: number, metalness = .35, roughness = .37) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness, flatShading: true });
const light = (color: number) =>
  new THREE.MeshBasicMaterial({ color, toneMapped: false });
const tissue = (color: number, emissive: number, emissiveIntensity = .5) =>
  new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity, metalness: .22, roughness: .39, flatShading: true });

const graphite = shell(0x182631);
const titanium = shell(0x627984);
const ceramic = shell(0xe6e4d9, .18);
const amber = shell(0xff7337, .25);
const aqua = light(0x36e9fb);
const ice = light(0xc1ffff);
const sun = light(0xffc457);
const umber = shell(0x35230f);
const gold = shell(0xbc792a, .52, .34);
const carapace = tissue(0x231722, 0x300913, .48);
const veins = tissue(0x642539, 0xb01026, .77);
const organ = tissue(0x70283c, 0xcf1733, .9);
const horn = shell(0xb1a294, .13);
const blood = light(0xff2946);
const yellowEye = light(0xffbf87);

function mesh(
  parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material,
  xyz: V = [0, 0, 0], scale: V = [1, 1, 1],
): THREE.Mesh {
  const shape = new THREE.Mesh(geometry, material);
  shape.position.set(...xyz);
  shape.scale.set(...scale);
  parent.add(shape);
  return shape;
}

function body(parent: THREE.Object3D, material: THREE.Material, xyz: V, scale: V, detail = 0): THREE.Mesh {
  return mesh(parent, new THREE.IcosahedronGeometry(1, detail), material, xyz, scale);
}

function box(parent: THREE.Object3D, material: THREE.Material, xyz: V, dimensions: V): THREE.Mesh {
  return mesh(parent, new THREE.BoxGeometry(...dimensions), material, xyz);
}

function ring(parent: THREE.Object3D, material: THREE.Material, radius: number, tube: number, z = 0, arc = TAU): THREE.Mesh {
  return mesh(parent, new THREE.TorusGeometry(radius, tube, 6, Math.max(5, Math.ceil(48 * arc / TAU)), arc), material, [0, 0, z]);
}

function shaft(
  parent: THREE.Object3D, material: THREE.Material, start: V, end: V,
  base: number, tip: number, sides = 7,
): THREE.Mesh {
  const origin = new THREE.Vector3(...start);
  const direction = new THREE.Vector3(...end).sub(origin);
  const length = direction.length();
  const segment = mesh(parent, new THREE.CylinderGeometry(tip, base, length, sides), material);
  segment.position.copy(origin).addScaledVector(direction, .5);
  segment.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return segment;
}

function cable(parent: THREE.Object3D, material: THREE.Material, points: V[], width: number): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
  return mesh(parent, new THREE.TubeGeometry(curve, 12, width, 5, false), material);
}

function orbit(parent: THREE.Object3D, angle: number): THREE.Group {
  const segment = new THREE.Group();
  segment.rotation.z = angle;
  parent.add(segment);
  return segment;
}

function movable<T extends THREE.Object3D>(node: T): T {
  animated.add(node);
  return node;
}

function batchStatic(root: THREE.Object3D): void {
  const batches = new Map<THREE.Material, Array<{ mesh: THREE.Mesh; matrix: THREE.Matrix4 }>>();
  const collect = (parent: THREE.Object3D, transform: THREE.Matrix4): void => {
    for (const child of [...parent.children]) {
      if (animated.has(child)) {
        batchStatic(child);
        continue;
      }
      child.updateMatrix();
      const matrix = transform.clone().multiply(child.matrix);
      if (child instanceof THREE.Mesh) {
        const material = child.material as THREE.Material;
        const entries = batches.get(material);
        const entry = { mesh: child, matrix };
        if (entries) entries.push(entry);
        else batches.set(material, [entry]);
      }
      collect(child, matrix);
    }
  };
  collect(root, new THREE.Matrix4());
  for (const [material, entries] of batches) {
    if (entries.length < 2) continue;
    const indexed = entries.every(({ mesh }) => mesh.geometry.index !== null);
    const geometries = entries.map(({ mesh, matrix }) => {
      const geometry = !indexed && mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      return geometry.applyMatrix4(matrix);
    });
    const merged = mergeGeometries(geometries);
    for (const geometry of geometries) geometry.dispose();
    if (!merged) continue;
    for (const { mesh } of entries) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    root.add(new THREE.Mesh(merged, material));
  }
}

function motion(root: THREE.Group, step: Motion): void {
  const registered = motions.get(root);
  if (registered) registered.push(step);
  else motions.set(root, [step]);
}

function beacon(root: THREE.Group): void {
  const housing = movable(orbit(root, 0));
  const core = movable(body(root, aqua, [0, 0, 0], [.28, .28, .42], 1));
  const sliver = body(core, ice, [0, .07, .26], [.45, .48, .68]);
  sliver.rotation.z = Math.PI / 4;
  for (const height of [-.36, .36]) {
    ring(housing, graphite, .44, .085, height);
    ring(housing, titanium, .454, .032, height * 1.18);
    ring(housing, aqua, .44, .015, height * 1.25);
  }
  for (let i = 0; i < 4; i++) {
    const spar = orbit(housing, i * TAU / 4);
    shaft(spar, titanium, [.42, 0, -.35], [.58, 0, -.13], .074, .058);
    shaft(spar, graphite, [.58, 0, -.13], [.58, 0, .13], .09, .09);
    shaft(spar, titanium, [.58, 0, .13], [.42, 0, .35], .058, .074);
    box(spar, aqua, [.664, 0, 0], [.012, .053, .18]);
  }
  motion(root, time => {
    housing.rotation.y = .31 * Math.sin(time * .74);
    housing.rotation.z = time * .43;
    core.rotation.z = -time * .81;
    core.rotation.x = time * .45;
  });
}

function pod(root: THREE.Group): void {
  const capsule = movable(orbit(root, -.27));
  shaft(capsule, ceramic, [0, -.59, 0], [0, .59, 0], .32, .32, 10);
  shaft(capsule, ceramic, [0, .57, 0], [0, .83, 0], .32, .113, 10);
  shaft(capsule, graphite, [0, -.72, 0], [0, -.57, 0], .25, .327, 10);
  shaft(capsule, amber, [0, -.42, 0], [0, -.30, 0], .327, .327, 10);
  shaft(capsule, amber, [0, .42, 0], [0, .51, 0], .327, .327, 10);
  shaft(capsule, titanium, [0, -.80, 0], [0, -.71, 0], .19, .245, 10);
  box(capsule, graphite, [0, .13, .294], [.29, .36, .083]);
  box(capsule, aqua, [0, .145, .342], [.213, .258, .02]);
  box(capsule, titanium, [0, .145, .356], [.026, .264, .018]);
  const indicator = movable(box(capsule, blood, [0, -.164, .32], [.13, .047, .036]));
  for (const side of [-1, 1]) {
    shaft(capsule, graphite, [side * .283, -.49, .04], [side * .283, -.13, .04], .062, .072);
    shaft(capsule, titanium, [side * .296, .18, .035], [side * .21, .68, .035], .035, .022);
  }
  motion(root, time => {
    capsule.rotation.x = .18 * Math.sin(time * .83);
    capsule.rotation.y = time * .56;
    indicator.visible = Math.sin(time * 6) > -.16;
  });
}

function nest(root: THREE.Group): void {
  const mass = movable(body(root, carapace, [0, 0, 0], [.68, .57, .49], 2));
  const organs: THREE.Mesh[] = [];
  for (let i = 0; i < 11; i++) {
    const angle = i * 2.39996;
    const arm = orbit(root, angle);
    const height = .26 + .17 * Math.sin(i * 2.71);
    organs.push(movable(body(arm, organ, [.30 + .07 * Math.cos(i), 0, height], [.26, .175, .154], 1)));
    cable(arm, veins, [[.17, .07, height + .1], [.4, .08, height + .15], [.66, .03, .19], [.82, -.08, .05]], .022);
    shaft(arm, carapace, [.39, -.07, .04], [.68, -.09, .14], .106, .063, 5);
    shaft(arm, carapace, [.68, -.09, .14], [.84 + .10 * Math.cos(i), -.14, .29], .068, .009, 5);
  }
  motion(root, time => {
    mass.scale.z = .49 + Math.sin(time * 3) * .045;
    for (const [i, sac] of organs.entries()) {
      const pulse = 1 + .15 * Math.sin(time * 3.4 + i * .68);
      sac.scale.set(.26 * pulse, .175 * pulse, .154 * pulse);
    }
  });
}

function gate(root: THREE.Group): void {
  const inner = movable(orbit(root, 0));
  for (const z of [-.13, .13]) {
    ring(root, graphite, .82, .088, z);
    ring(root, titanium, .855, .04, z * 1.16);
    ring(root, aqua, .749, .019, z);
    ring(root, ice, .749, .008, z * 1.18);
  }
  ring(root, graphite, .865, .072);
  for (let i = 0; i < 8; i++) {
    const angle = i * TAU / 8;
    const fin = orbit(root, angle);
    box(fin, graphite, [.845, 0, 0], [.19, .188, .35]);
    box(fin, titanium, [.88, 0, .168], [.156, .16, .062]);
    box(fin, aqua, [.875, 0, .202], [.106, .042, .019]);
    box(fin, aqua, [.943, 0, -.024], [.031, .075, .136]);
    ring(inner, i % 2 ? aqua : ice, .694, .014, .015, .36).rotation.z = angle;
  }
  motion(root, time => {
    inner.rotation.z = time * 1.14;
    inner.scale.setScalar(.976 + Math.sin(time * 3) * .024);
  });
}

function memory(root: THREE.Group): void {
  const casework = movable(orbit(root, .1));
  const core = mesh(casework, new THREE.OctahedronGeometry(.56), umber, [0, 0, 0], [1, .75, .68]);
  core.rotation.y = .27;
  for (const side of [-1, 1]) {
    const face = box(casework, gold, [0, 0, side * .18], [.68, .43, .102]);
    face.rotation.z = Math.PI / 4;
    const screen = box(casework, graphite, [0, 0, side * .24], [.35, .23, .03]);
    screen.rotation.z = Math.PI / 4;
    const signal = box(casework, sun, [0, 0, side * .263], [.23, .048, .02]);
    signal.rotation.z = Math.PI / 4;
  }
  for (let i = 0; i < 4; i++) {
    const clip = orbit(casework, Math.PI / 4 + i * TAU / 4);
    box(clip, gold, [.415, 0, 0], [.149, .12, .37]);
    box(clip, sun, [.487, 0, 0], [.025, .065, .128]);
  }
  const tracer = movable(ring(root, gold, .675, .012));
  motion(root, time => {
    tracer.rotation.set(time * .85, time * .61, 0);
    casework.rotation.set(Math.sin(time) * .24, -.9 * time, .21);
    casework.position.y = Math.sin(time * 2.2) * .075;
  });
}

function creature(root: THREE.Group, queen: boolean): void {
  const spine = movable(orbit(root, 0));
  const crown = movable(orbit(spine, 0));
  const ribs = queen ? 7 : 4;
  body(spine, carapace, [0, -.13, -.15], [queen ? .5 : .37, .44, .44], 1);
  body(spine, veins, [0, -.14, -.04], [.31, .33, .33], 1);
  body(crown, carapace, [0, .06, .247], [.34, .30, .29], 1);
  body(crown, veins, [0, .037, .287], [.261, .242, .258], 1);
  const socket = ring(crown, carapace, .216, .065, .465);
  socket.scale.set(1.12, .65, 1);
  const lens = movable(body(crown, blood, [0, 0, .476], [.195, .119, .085], 2));
  body(crown, yellowEye, [-.046, .036, .548], [.069, .026, .025], 1);
  body(crown, carapace, [.028, 0, .555], [.021, .094, .018], 1);

  const mandibles: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const jaw = movable(orbit(crown, 0));
    jaw.position.set(side * .16, -.135, .39);
    mandibles.push(jaw);
    const jawEnd: V = [side * .115, -.175, .038];
    shaft(jaw, carapace, [0, 0, 0], jawEnd, .092, .06);
    shaft(jaw, veins, jawEnd, [side * .043, -.237, .105], .06, .019);
    shaft(jaw, horn, [side * .036, -.221, .107], [-side * .04, -.19, .175], .039, .003);
    for (let i = 0; i < (queen ? 5 : 3); i++) {
      const x = side * (.052 + i * .024);
      const y = -.061 - i * .026;
      shaft(jaw, horn, [x, y, .057], [x - side * .063, y - .091, .104], .015, .001, 5);
    }

    cable(crown, veins, [
      [side * .054, .194, .456], [side * .191, .159, .48],
      [side * .321, .071, .367], [side * .352, -.034, .196],
    ], .027);
    for (let i = 0; i < ribs; i++) {
      const y = .20 - i * .085;
      const x = side * (.31 + .036 * Math.sin(i * .8));
      cable(spine, i % 3 ? carapace : veins, [
        [0, y, -.38], [x * .78, y, -.28],
        [x, y - .029, -.09], [x * .75, y - .033, .14],
      ], .052);
    }
  }

  const hips: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  const legCount = queen ? 5 : 4;
  for (const side of [-1, 1]) {
    for (let i = 0; i < legCount; i++) {
      const y = .245 - i * .125;
      const hip = movable(orbit(spine, side * (i - 1.2) * -.17));
      hip.position.set(side * .28, y, -.13 - i * .035);
      const legReach = .24 + .025 * Math.sin(i * 2.3);
      shaft(hip, carapace, [0, 0, 0], [side * legReach, .12, .15], .072, .046, 6);
      shaft(hip, veins, [side * .045, -.016, .027], [side * legReach, .103, .181], .029, .015, 5);
      body(hip, carapace, [side * legReach, .12, .15], [.082, .074, .092], 0);
      const knee = movable(orbit(hip, 0));
      knee.position.set(side * legReach, .12, .15);
      shaft(knee, carapace, [0, 0, 0], [side * .22, -.13, .145], .065, .041, 6);
      shaft(knee, veins, [0, -.028, .013], [side * .21, -.138, .167], .031, .022, 5);
      cable(knee, carapace, [[side * .19, -.11, .13], [side * .267, -.21, .133], [side * .266, -.27, .185], [side * .236, -.32, .25]], .026);
      shaft(knee, horn, [side * .257, -.26, .18], [side * .22, -.344, .284], .026, .002, 5);
      hips.push(hip);
      knees.push(knee);
    }
  }

  const filaments: THREE.Group[] = [];
  for (let i = 0; i < (queen ? 10 : 4); i++) {
    const angle = Math.PI * (.95 + i * (queen ? .125 : .36));
    const tendril = movable(orbit(spine, angle));
    tendril.position.z = -.28;
    const length = .54 + (.12 + .07 * Math.cos(i * 2.9)) * (queen ? 1.65 : .8);
    cable(tendril, veins, [[.22, .05, 0], [.41, .03, -.08], [length * .86, -.073, -.17],
      [length, .06, -.04], [length * .92, .19, .066]], queen ? .031 : .022);
    shaft(tendril, carapace, [.28, .04, -.03], [.48, -.017, -.11], .05, .039, 5);
    filaments.push(tendril);
  }

  if (queen) {
    const crest = body(crown, carapace, [0, .205, -.005], [.18, .366, .22], 1);
    crest.rotation.x = -.7;
    const gem = body(crown, blood, [0, .278, .169], [.058, .129, .09], 0);
    gem.rotation.x = -.57;
    for (const side of [-1, 1]) {
      cable(crown, carapace, [[side * .24, .105, .1], [side * .30, .31, -.01], [side * .46, .43, -.055], [side * .59, .37, .075]], .052);
      shaft(crown, horn, [side * .50, .408, -.012], [side * .65, .295, .126], .052, .003);
      shaft(crown, veins, [side * .174, .135, .318], [side * .393, .289, .04], .06, .018);
      body(crown, blood, [side * .206, .072, .471], [.066, .067, .037], 1);
      body(crown, blood, [side * .253, .157, .405], [.045, .058, .04], 1);
    }
  }

  motion(root, time => {
    spine.rotation.y = Math.sin(time * 1.01) * (queen ? .13 : .22);
    spine.rotation.x = Math.cos(time * .77) * .13;
    crown.rotation.z = Math.sin(time * 1.68) * .078;
    lens.scale.y = .119 * (.89 + .11 * Math.sin(time * 3.1));
    for (const [i, jaw] of mandibles.entries()) {
      jaw.rotation.z = (i ? 1 : -1) * (.11 + Math.sin(time * 3.1) * .14);
      jaw.rotation.x = .10 + Math.sin(time * 2.2 + i) * .14;
    }
    for (const [i, hip] of hips.entries()) {
      const side = i < legCount ? -1 : 1;
      const phase = i % legCount;
      hip.rotation.y = .25 * Math.sin(time * 2.2 + phase * .72) * side;
      hip.rotation.z = side * ((phase - 1.2) * -.17 + .13 * Math.sin(time * 2.4 + phase * .88));
      knees[i]!.rotation.z = side * .25 * Math.sin(time * 2.4 + phase * .88 + 1.1);
      knees[i]!.rotation.x = .21 * Math.sin(time * 1.6 + phase);
    }
    for (const [i, tail] of filaments.entries()) {
      tail.rotation.x = .37 * Math.sin(time * 1.46 + i * .52);
      tail.rotation.y = .36 * Math.sin(time * 1.82 + i * .63);
    }
  });
}

export function relic(kind: string): THREE.Group {
  const root = new THREE.Group();
  root.name = kind;
  switch (kind) {
    case "beacon": beacon(root); break;
    case "pod": pod(root); break;
    case "nest": nest(root); break;
    case "gate": gate(root); break;
    case "memory": memory(root); break;
    case "wraith": creature(root, false); break;
    case "queen": creature(root, true); break;
  }
  batchStatic(root);
  return root;
}

/** Animate the model’s internal parts. Time is expressed in seconds. */
export function animateRelic(group: THREE.Group, time: number): void {
  for (const update of motions.get(group) ?? []) update(time);
}
