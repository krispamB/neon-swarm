import * as THREE from "three";

type Point = readonly [number, number, number];
type Outline = ReadonlyArray<readonly [number, number]>;

class Hull {
  private readonly surfaces = new Map<THREE.Material, number[]>();

  face(material: THREE.Material, ...points: Point[]): void {
    let positions = this.surfaces.get(material);
    if (!positions) {
      positions = [];
      this.surfaces.set(material, positions);
    }
    for (let i = 1; i < points.length - 1; i++) {
      positions.push(...points[0]!, ...points[i]!, ...points[i + 1]!);
    }
  }

  panel(
    outline: Outline, ridge: Point, base: number, panels: THREE.Material[],
    edge: THREE.Material, side = 1,
  ): void {
    const rim = outline.map(([x, y]) => [x, y * side, base] as const);
    const peak: Point = [ridge[0], ridge[1] * side, ridge[2]];
    for (const [index, start] of rim.entries()) {
      const stop = rim[(index + 1) % rim.length]!;
      const a = side === 1 ? start : stop;
      const b = side === 1 ? stop : start;
      this.face(panels[index % panels.length]!, a, b, peak);
      this.face(edge, b, a, [a[0], a[1], base - .035], [b[0], b[1], base - .035]);
    }
    const floor = rim.map(([x, y]) => [x, y, base - .035] as const);
    this.face(edge, ...(side === 1 ? floor.reverse() : floor));
  }

  plate(material: THREE.Material, outline: Outline, z: number, side = 1): void {
    const points = outline.map(([x, y]) => [x, y * side, z] as const);
    this.face(material, ...(side === 1 ? points : points.reverse()));
  }

  ring(
    front: number, back: number, y: number, z: number, tipRadius: number,
    rearRadius: number, materials: THREE.Material[], sides = 8,
  ): void {
    for (let side = 0; side < sides; side++) {
      const angle = (side + .5) * Math.PI * 2 / sides;
      const next = (side + 1.5) * Math.PI * 2 / sides;
      const point = (x: number, r: number, a: number): Point =>
        [x, y + r * Math.cos(a), z + r * Math.sin(a)];
      this.face(
        materials[side % materials.length]!, point(front, tipRadius, angle),
        point(front, tipRadius, next), point(back, rearRadius, next), point(back, rearRadius, angle),
      );
    }
  }

  model(): THREE.Group {
    const group = new THREE.Group();
    for (const [material, positions] of this.surfaces) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.computeVertexNormals();
      group.add(new THREE.Mesh(geometry, material));
    }
    return group;
  }
}

function metal(color: number, roughness = .43): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color, metalness: .28, roughness, side: THREE.DoubleSide,
  });
}

function glow(color: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false });
}

function exhaust(): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  const positions: number[] = [];
  const coordinates: number[] = [];
  for (const side of [-1, 1]) {
    const center = side * .285;
    const vertices = [
      [-.66, center - .15, .064, 0, -1],
      [-.66, center + .15, .064, 0, 1],
      [-1.39, center + .047, .064, 1, 1],
      [-1.39, center - .047, .064, 1, -1],
    ];
    for (const index of [0, 1, 2, 0, 2, 3]) {
      positions.push(...vertices[index]!.slice(0, 3));
      coordinates.push(...vertices[index]!.slice(3));
    }
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(coordinates, 2));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 plume;
      void main() {
        plume = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 plume;
      void main() {
        float tail = max(0.0, 1.0 - plume.x);
        float width = mix(0.14, 0.62, tail);
        float halo = 1.0 - smoothstep(0.0, width + 0.38, abs(plume.y));
        float core = 1.0 - smoothstep(0.0, width * 0.42, abs(plume.y));
        vec3 color = mix(vec3(0.03, 0.63, 1.0), vec3(0.69, 1.0, 1.0), core * tail);
        gl_FragColor = vec4(color, halo * pow(tail, 1.7) * 0.47 + core * pow(tail, 2.2) * 0.87);
      }
    `,
  });
  const jets = new THREE.Mesh(geometry, material);
  jets.name = "Exhaust";
  return jets;
}

let hero: THREE.Group | undefined;

export function createShip(): THREE.Group {
  if (hero) return hero.clone();
  const hull = new Hull();
  const ivory = metal(0xe7e0d3);
  const bright = metal(0xfff8e8);
  const grey = metal(0x7f8d98);
  const dark = metal(0x222b36);
  const black = metal(0x10151e);
  const titanium = metal(0x485a6a);
  const orange = metal(0xff6826, .5);
  const orangeDark = metal(0xaf3616, .5);
  const cockpit = new THREE.MeshStandardMaterial({
    color: 0x197e9f,
    emissive: 0x08749c,
    emissiveIntensity: .55,
    metalness: .45,
    roughness: .18,
    side: THREE.DoubleSide,
  });
  const cyan = glow(0x37d9ff);
  const frost = glow(0xbdf8ff);

  for (const side of [1, -1]) {
    hull.panel(
      [[.46, .12], [.02, .36], [-.59, .84], [-.77, .80], [-.60, .51], [-.66, .27], [-.38, .08]],
      [-.33, .37, .125], .025, [grey, ivory, bright, dark, titanium, grey], dark, side,
    );
    hull.panel(
      [[.16, .28], [-.07, .52], [-.60, .86], [-.72, .82], [-.50, .50], [-.62, .30]],
      [-.33, .42, .135], .072, [ivory, bright, grey, dark, grey, ivory], dark, side,
    );
    hull.panel(
      [[-.21, .45], [-.52, .73], [-.66, .82], [-.72, .80], [-.56, .61], [-.40, .46]],
      [-.48, .61, .134], .101, [orange, orange, orangeDark, orange, orangeDark, orange], black, side,
    );
    hull.panel(
      [[-.35, .41], [-.51, .55], [-.65, .71], [-.69, .69], [-.58, .53], [-.64, .40]],
      [-.52, .48, .133], .086, [dark, titanium, grey, dark, black, dark], black, side,
    );
    hull.panel(
      [[-.53, .75], [-.58, .85], [-.74, .87], [-.80, .83], [-.73, .77]],
      [-.68, .82, .113], .080, [dark, titanium, grey, dark, black], black, side,
    );
    hull.plate(cyan, [[-.67, .837], [-.74, .852], [-.77, .837], [-.71, .822]], .109, side);

    hull.panel(
      [[.35, .11], [.09, .23], [-.23, .30], [-.45, .29], [-.58, .20], [-.32, .12]],
      [-.14, .17, .21], .094, [ivory, bright, grey, dark, titanium, grey], black, side,
    );
    hull.panel(
      [[.06, .19], [-.19, .30], [-.37, .34], [-.34, .28], [-.17, .21]],
      [-.19, .251, .185], .143, [orange, orange, orangeDark, orangeDark, orange], orangeDark, side,
    );
    hull.panel(
      [[-.20, .25], [-.24, .37], [-.59, .41], [-.71, .37], [-.74, .23], [-.55, .19]],
      [-.49, .29, .202], .092, [grey, bright, titanium, dark, black, ivory], dark, side,
    );
    hull.panel(
      [[-.29, .29], [-.39, .37], [-.59, .37], [-.67, .32], [-.61, .28], [-.43, .27]],
      [-.50, .32, .207], .163, [dark, grey, ivory, dark, black, dark], black, side,
    );
    for (let slat = 0; slat < 4; slat++) {
      const x = -.415 - slat * .046;
      hull.plate(black, [[x, .298], [x - .016, .338], [x - .031, .338], [x - .016, .298]],
        .212, side);
    }

    hull.ring(-.45, -.61, side * .285, .071, .095, .106, [black, titanium, dark, grey]);
    hull.ring(-.61, -.73, side * .285, .071, .106, .091, [titanium, grey, dark, black]);
    hull.ring(-.73, -.77, side * .285, .071, .092, .073, [grey, titanium, black, titanium]);
    hull.ring(-.76, -.79, side * .285, .071, .062, .067, [cyan]);
    hull.ring(-.784, -.800, side * .285, .071, .042, .053, [frost]);
  }

  hull.panel(
    [[.99, 0], [.56, .115], [.26, .181], [-.35, .176], [-.67, .104], [-.80, 0],
      [-.67, -.104], [-.35, -.176], [.26, -.181], [.56, -.115]],
    [-.15, 0, .233], .06, [ivory, grey, ivory, dark, black, grey, dark, ivory, bright, ivory], dark,
  );
  hull.panel(
    [[.91, 0], [.62, .068], [.39, .080], [.33, 0], [.39, -.080], [.62, -.068]],
    [.49, 0, .192], .105, [bright, ivory, grey, grey, ivory, bright], grey,
  );
  hull.panel(
    [[.62, 0], [.47, .033], [.18, .037], [.13, 0], [.18, -.037], [.47, -.033]],
    [.32, 0, .203], .159, [orange, orange, orangeDark], orangeDark,
  );

  hull.panel(
    [[.34, 0], [.14, .103], [-.21, .117], [-.35, .069], [-.39, 0],
      [-.35, -.069], [-.21, -.117], [.14, -.103]],
    [-.12, 0, .294], .185, [titanium, dark, black], black,
  );
  hull.panel(
    [[.289, 0], [.121, .073], [-.205, .082], [-.289, .045], [-.30, 0],
      [-.289, -.045], [-.205, -.082], [.121, -.073]],
    [-.099, 0, .307], .226, [cockpit], black,
  );
  hull.face(cyan, [.257, 0, .237], [.095, .068, .235], [-.194, .075, .241], [.085, .060, .248]);
  hull.face(frost, [.20, -.010, .247], [-.06, -.036, .279], [-.135, -.040, .269], [-.03, -.027, .28]);
  hull.panel(
    [[-.36, .058], [-.55, .095], [-.72, .05], [-.74, 0], [-.72, -.05], [-.55, -.095], [-.36, -.058]],
    [-.55, 0, .267], .127, [dark, titanium, ivory, dark, grey, titanium, dark], black,
  );
  hull.plate(cyan, [[-.60, .015], [-.71, .015], [-.74, 0], [-.71, -.015], [-.60, -.015]], .218);

  hero = hull.model();
  hero.add(exhaust());
  return hero.clone();
}

type HostileShape = {
  color: number;
  armor: number;
  outline: Outline;
  ridge: Point;
  core: Outline;
  rails: number[];
  wing?: Outline;
};

const hostiles: Record<string, HostileShape> = {
  wander: {
    color: 0xb64bff,
    armor: 0x482577,
    outline: [[.96, 0], [.32, .40], [0, .91], [-.38, .37], [-.89, 0], [-.38, -.37], [0, -.91], [.32, -.40]],
    ridge: [.04, 0, .255],
    core: [[.43, 0], [.02, .19], [-.34, 0], [.02, -.19]],
    rails: [0, 2, 4, 6],
  },
  chaser: {
    color: 0xff51d7,
    armor: 0x622044,
    outline: [[.97, 0], [.01, .43], [-.68, .70], [-.53, .23], [-.64, 0], [-.53, -.23], [-.68, -.70], [.01, -.43]],
    ridge: [-.17, 0, .25],
    core: [[.54, 0], [-.12, .12], [-.38, 0], [-.12, -.12]],
    rails: [1, 2, 5, 6],
  },
  weaver: {
    color: 0x88ff63,
    armor: 0x35693d,
    outline: [[1, 0], [.26, .25], [.02, .64], [-.27, .29], [-.98, 0], [-.28, -.28], [.02, -.63], [.28, -.26]],
    ridge: [.05, 0, .22],
    core: [[.64, 0], [.10, .085], [-.51, 0], [.10, -.085]],
    rails: [0, 1, 3, 4, 6, 7],
  },
  splitter: {
    color: 0xffad24,
    armor: 0x814123,
    outline: [[.99, 0], [.38, .34], [.27, .83], [-.53, .76], [-.74, .42], [-.73, 0], [-.74, -.42], [-.53, -.76], [.27, -.83], [.38, -.34]],
    ridge: [.02, 0, .30],
    core: [[.53, 0], [.10, .14], [-.37, .13], [-.46, 0], [-.37, -.13], [.10, -.14]],
    rails: [1, 2, 3, 6, 7, 8],
    wing: [[.36, .24], [.23, .66], [-.40, .66], [-.59, .37], [-.27, .24]],
  },
  mini: {
    color: 0xffcd70,
    armor: 0x926135,
    outline: [[1, 0], [-.35, .51], [-.72, .55], [-.48, .19], [-.67, 0], [-.48, -.19], [-.72, -.55], [-.35, -.51]],
    ridge: [-.16, 0, .18],
    core: [[.42, 0], [-.20, .10], [-.47, 0], [-.20, -.10]],
    rails: [0, 1, 6, 7],
  },
  hunter: {
    color: 0xff394c,
    armor: 0x892237,
    outline: [[.97, 0], [.42, .21], [.20, .42], [-.58, .78], [-.79, .61], [-.44, .27], [-.36, 0], [-.44, -.27], [-.79, -.61], [-.58, -.78], [.20, -.42], [.42, -.21]],
    ridge: [-.01, 0, .32],
    core: [[.59, 0], [.12, .102], [-.21, .11], [-.29, 0], [-.21, -.11], [.12, -.102]],
    rails: [0, 2, 3, 4, 7, 8, 9, 11],
    wing: [[.23, .32], [-.55, .71], [-.70, .60], [-.44, .33]],
  },
};

let sentinel: THREE.Group | undefined;

function createSentinel(): THREE.Group {
  if (sentinel) return sentinel.clone();

  const hull = new Hull();
  const obsidian = metal(0x1b1825);
  const armor = metal(0x3a303b);
  const bevel = metal(0x705356);
  const bronze = metal(0x803529);
  const ember = glow(0xff4a19);
  const hot = glow(0xffa641);
  const white = glow(0xffe197);
  const crystal = metal(0xff4920, .23);
  crystal.emissive.setHex(0xcc230c);
  crystal.emissiveIntensity = 1.15;
  const crystalDark = metal(0x9e241a, .35);
  crystalDark.emissive.setHex(0x8a160b);
  crystalDark.emissiveIntensity = .95;

  const ring: Point[] = [];
  const crown: Point[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const rotate = ([x, y]: readonly [number, number]): readonly [number, number] =>
      [x * c - y * s, x * s + y * c];
    const panel = (outline: Outline, point: readonly [number, number], top: number, bottom: number, materials: THREE.Material[]) =>
      hull.panel(outline.map(rotate), [...rotate(point), top], bottom, materials, obsidian);
    const detail = (outline: Outline, z: number, material: THREE.Material) =>
      hull.plate(material, outline.map(rotate), z);

    panel([[.58, -.12], [.86, -.19], [.95, -.14], [1.016, -.025], [.89, .12], [.70, .24], [.59, .19], [.54, .02]],
      [.79, .02], .173, .063, [bevel, armor, bronze, obsidian, armor, bevel, armor, obsidian]);
    panel([[.41, -.105], [.58, -.114], [.69, -.011], [.62, .14], [.45, .185], [.38, .045]],
      [.54, .045], .224, .10, [armor, bevel, obsidian, armor, bronze, obsidian]);
    panel([[.27, -.105], [.43, -.075], [.47, .055], [.39, .14], [.28, .12], [.25, .01]],
      [.35, .01], .185, .07, [bronze, armor, obsidian, bevel]);
    detail([[.60, -.123], [.848, -.192], [.879, -.177], [.641, -.103]], .087, ember);
    detail([[.885, -.159], [.946, -.131], [.956, -.107], [.909, -.116]], .087, hot);
    detail([[.913, .057], [.855, .12], [.733, .204], [.761, .16]], .112, ember);
    detail([[.534, .013], [.603, -.031], [.637, -.005], [.559, .053]], .224, hot);
    detail([[.52, .051], [.554, .052], [.579, .072], [.542, .079]], .219, ember);
    detail([[.315, -.019], [.382, -.019], [.395, .004], [.328, .02]], .19, hot);

    ring.push([.32 * c, .32 * s, .15]);
    crown.push([.185 * c, .185 * s, i % 2 ? .324 : .362]);
  }

  hull.panel(
    [[.469, 0], [.238, .414], [-.238, .414], [-.469, 0], [-.238, -.414], [.238, -.414]],
    [0, 0, .185], .035, [obsidian, armor, obsidian, armor, obsidian, armor], obsidian,
  );
  for (let i = 0; i < ring.length; i++) {
    const next = (i + 1) % ring.length;
    hull.face(i % 2 ? crystal : crystalDark, ring[i]!, ring[next]!, crown[i]!);
    hull.face(i % 2 ? bronze : crystal, crown[i]!, ring[next]!, crown[next]!);
    hull.face(i % 2 ? hot : ember, crown[i]!, crown[next]!, [-.039, .017, .408]);
  }
  hull.face(white, [.077, -.045, .389], [.024, .059, .402], [-.075, .064, .391], [-.022, -.006, .417]);
  hull.face(hot, [-.067, -.033, .397], [-.146, -.040, .359], [-.132, -.080, .349], [-.080, -.062, .378]);

  sentinel = hull.model();
  return sentinel.clone();
}

const enemyModels = new Map<string, THREE.Group>();

export function createEnemy(kind: string): THREE.Group {
  if (kind === "sentinel") return createSentinel();
  const modelKind = Object.hasOwn(hostiles, kind) ? kind : "chaser";
  const shape = hostiles[modelKind]!;
  const cached = enemyModels.get(modelKind);
  if (cached) return cached.clone();

  const hull = new Hull();
  const dark = metal(0x171828);
  const graphite = metal(0x343849);
  const armor = metal(shape.armor);
  armor.emissive.setHex(shape.armor);
  armor.emissiveIntensity = .45;
  const light = glow(shape.color);
  const sensor = glow(new THREE.Color(shape.color).lerp(new THREE.Color(0xffffff), .55).getHex());

  hull.panel(shape.outline, shape.ridge, .012, [armor, graphite, armor, dark, armor, graphite], dark);
  for (const index of shape.rails) {
    const a = shape.outline[index]!;
    const b = shape.outline[(index + 1) % shape.outline.length]!;
    const [x, y, z] = shape.ridge;
    const strip = (end: readonly [number, number], width: number): Point =>
      [THREE.MathUtils.lerp(end[0], x, width), THREE.MathUtils.lerp(end[1], y, width), THREE.MathUtils.lerp(.012, z, width) + .006];
    hull.face(light, strip(a, .022), strip(b, .022), strip(b, .11), strip(a, .11));
  }

  if (shape.wing) {
    for (const side of [1, -1]) {
      hull.panel(shape.wing, [-.22, .43, .157], .085, [armor, dark, graphite], dark, side);
      hull.plate(light, [[.12, .34], [-.36, .56], [-.43, .56], [-.33, .48]], .146, side);
    }
  }

  const [x, y, z] = shape.ridge;
  const cowl = shape.core.map(([px, py]) => [
    THREE.MathUtils.lerp(x, px, 1.22), THREE.MathUtils.lerp(y, py, 1.22),
  ] as const);
  hull.panel(cowl, [x, y, z + .035], z - .09, [dark, graphite], dark);
  hull.panel(shape.core, [x, y, z + .042], z - .05, [light, sensor, light], dark);

  const group = hull.model();
  enemyModels.set(modelKind, group);
  return group.clone();
}
