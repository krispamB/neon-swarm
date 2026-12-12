import * as THREE from "three";

type Vec3 = [number, number, number];
type Block = { center: Vec3; size: Vec3 };
type Box = { position: Vec3; scale: Vec3; rotation: Vec3 };

const themes = [
  { name: "SALVAGE", body: 0x476483, panel: 0x081f36, glow: 0x68dfff, heat: 0xff9f59, fog: 0x090d21, sky: [0.12, 0.32, 0.71], planet: [0.19, 0.42, 0.88], orbital: 0x517cb6 },
  { name: "FOUNDRY", body: 0x79604d, panel: 0x2a1209, glow: 0xffa448, heat: 0x8de3ff, fog: 0x1e0d0f, sky: [0.73, 0.21, 0.07], planet: [0.93, 0.43, 0.15], orbital: 0xa35d35 },
  { name: "QUARANTINE", body: 0x406a61, panel: 0x0a221c, glow: 0x7dffbd, heat: 0xdce768, fog: 0x071c1a, sky: [0.06, 0.51, 0.37], planet: [0.17, 0.62, 0.46], orbital: 0x388e70 },
  { name: "RELAY", body: 0x655982, panel: 0x1b1231, glow: 0xbf9dff, heat: 0x59d4ff, fog: 0x100c23, sky: [0.35, 0.17, 0.65], planet: [0.63, 0.35, 0.87], orbital: 0x7163ab },
  { name: "EVENT HORIZON", body: 0x7a4a57, panel: 0x260912, glow: 0xff6678, heat: 0xffd587, fog: 0x1a080e, sky: [0.75, 0.08, 0.19], planet: [0.82, 0.18, 0.30], orbital: 0x952f48 },
] as const;

type Theme = typeof themes[number];

const skyVertex = /* glsl */ `
  varying vec3 ray;
  void main() {
    ray = position;
    gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position, 1.0);
  }
`;

const skyFragment = /* glsl */ `
  uniform vec3 nebula;
  uniform vec3 surface;
  uniform vec3 planetAxis;
  uniform vec3 sunAxis;
  uniform float singularity;
  uniform float ringStrength;
  uniform float time;
  varying vec3 ray;

  float hash(vec2 p) {
    vec3 h = fract(vec3(p.xyx) * 0.1031);
    h += dot(h, h.yzx + 33.33);
    return fract((h.x + h.y) * h.z);
  }

  float noise(vec2 p) {
    vec2 id = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(id), hash(id + vec2(1, 0)), f.x),
      mix(hash(id + vec2(0, 1)), hash(id + vec2(1, 1)), f.x), f.y);
  }

  float dust(vec2 p) {
    return noise(p) * 0.55 + noise(p * 2.1 + 3.6) * 0.28 + noise(p * 4.9 + 13.0) * 0.17;
  }

  vec3 stars(vec2 uv, float frequency, float cut, float size) {
    vec2 p = uv * frequency;
    vec2 id = floor(p);
    vec2 f = fract(p) - 0.5;
    vec2 off = 0.57 * vec2(hash(id + 13.0) - 0.5, hash(id + 7.0) - 0.5);
    float s = hash(id + 32.0);
    vec2 pos = f - off;
    float d = length(pos);
    float core = 1.0 - smoothstep(0.0, size * (0.53 + s), d);
    float halo = 0.19 * exp(-d / (size * 0.94));
    vec3 tint = mix(vec3(0.58, 0.76, 1.0), vec3(1.0, 0.84, 0.66), fract(s * 189.0));
    return tint * (core + halo) * step(cut, s) * (0.80 + 0.20 * sin(s * 651.0 + time * 0.7));
  }

  void main() {
    vec3 direction = normalize(ray);
    vec2 uv = vec2(atan(direction.x, -direction.z) * 0.15915494, asin(direction.y) * 0.31830989);
    vec2 hazeP = uv * vec2(17.2, 20.7) + vec2(6.0, 13.0);
    float cloud = dust(hazeP + vec2(0.8 * noise(hazeP * 0.7), 0.70 * noise(-hazeP * 0.88)));
    float band = exp(-abs(direction.y - direction.x * 0.31 - 0.08) * 3.1);
    float horizon = pow(max(0.0, dot(direction, vec3(0.0, 0.0, -1.0))), 2.0);
    vec3 color = vec3(0.016, 0.021, 0.047);
    color += nebula * cloud * band * (0.105 + horizon * 0.27);
    color += nebula.bgr * pow(cloud, 2.7) * band * 0.12;
    color += stars(uv + 0.611, 410.0, 0.70, 0.103) * 0.49;
    color += stars(uv + 0.235, 130.0, 0.85, 0.105) * 0.81;

    float sun = max(0.0, dot(direction, sunAxis));
    color += vec3(1.0, 0.78, 0.57) * (pow(sun, 265.0) * 0.17 + pow(sun, 2100.0) * 0.76);
    color += nebula * pow(sun, 32.0) * 0.19;

    // Intersect the distant ring plane using the same ray as the planet.
    vec3 ringNormal = normalize(vec3(0.25, 0.93, -0.25));
    float ringDepth = dot(direction, ringNormal);
    float ringT = dot(planetAxis, ringNormal) / (abs(ringDepth) < 0.0001 ? 0.0001 : ringDepth);
    float ringRadius = length(direction * ringT - planetAxis);
    float ring = smoothstep(0.152, 0.164, ringRadius) * (1.0 - smoothstep(0.273, 0.309, ringRadius));
    float strata = 0.41 + 0.38 * sin(ringRadius * 197.0) + 0.14 * sin(ringRadius * 557.0);
    ring *= step(0.0, ringT) * ringStrength * strata * (0.58 + 0.42 * sin(ringRadius * 39.0 + 1.0));
    vec3 ringColor = mix(vec3(0.88, 0.46, 0.23), surface, 0.62 - singularity * 0.55);
    color += ringColor * ring * step(1.0, ringT);

    float radial = sqrt(max(0.0, 1.0 - pow(dot(direction, planetAxis), 2.0)));
    float aligned = step(0.0, dot(direction, planetAxis));
    float radius = mix(0.133, 0.115, singularity);
    float glow = exp(-abs(radial - radius) / mix(0.015, 0.027, singularity));
    color += surface * glow * aligned * (0.32 + singularity * 0.45);
    if (radial < radius && aligned > 0.5) {
      vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), planetAxis));
      vec3 north = cross(planetAxis, east);
      vec2 pq = vec2(dot(direction, east), dot(direction, north)) / radius;
      float curve = sqrt(max(0.0, 1.0 - dot(pq, pq)));
      vec3 n = east * pq.x + north * pq.y - planetAxis * curve;
      float sunlight = max(0.0, dot(n, sunAxis) * 0.94 + 0.32);
      float land = dust(pq * vec2(4.8, 7.2) + 2.1);
      float clouds = noise(vec2(pq.x + land * 0.8, pq.y * 6.7) * 2.8 + 15.0);
      float coastline = smoothstep(0.42, 0.55, land);
      vec3 mineral = mix(surface * 0.39, surface * 0.94, coastline);
      vec3 atmosphere = mix(surface, vec3(0.75, 0.90, 0.99), 0.45) * pow(1.0 - curve, 4.0);
      vec3 lit = (mineral + vec3(clouds * clouds * 0.21)) * (0.15 + sunlight * 0.91);
      color = mix(lit + atmosphere * (0.30 + sunlight * 0.57), vec3(0.009, 0.004, 0.012), singularity);
    }
    color += ringColor * ring * (1.0 - step(1.0, ringT));
    gl_FragColor = vec4(color, 1.0);
  }
`;

function skyMaterial(theme: Theme, level: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      nebula: { value: new THREE.Vector3(...theme.sky) },
      surface: { value: new THREE.Vector3(...theme.planet) },
      planetAxis: { value: new THREE.Vector3(level === 3 ? -0.50 : 0.50, 0.31 + level * 0.014, -0.87).normalize() },
      sunAxis: { value: new THREE.Vector3(-0.48, 0.34, -0.80).normalize() },
      singularity: { value: level === 4 ? 1 : 0 },
      ringStrength: { value: [0.65, 0.22, 0.49, 0.88, 2.2][level] ?? 0.55 },
      time: { value: 0 },
    },
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
  });
}

function hullMaterial(theme: Theme): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: theme.body, roughness: 0.69, metalness: 0.37 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.facadeDark = { value: new THREE.Color(theme.panel) };
    shader.uniforms.facadeGlow = { value: new THREE.Color(theme.glow) };
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
      varying vec3 facadePosition;
      varying vec3 facadeNormal;
    `).replace("#include <begin_vertex>", `#include <begin_vertex>
      vec4 hullPosition = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        hullPosition = instanceMatrix * hullPosition;
      #endif
      facadePosition = hullPosition.xyz;
      facadeNormal = normal;
    `);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 facadePosition;
      varying vec3 facadeNormal;
      uniform vec3 facadeDark;
      uniform vec3 facadeGlow;
      float panelHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
    `).replace("#include <color_fragment>", `#include <color_fragment>
      vec3 n = abs(facadeNormal);
      vec2 p = n.z > 0.5 ? facadePosition.xy : (n.y > 0.5 ? facadePosition.xz : facadePosition.zy);
      vec2 panel = p / vec2(8.8, 6.6);
      vec2 id = floor(panel);
      vec2 cell = fract(panel);
      vec2 edges = min(cell, 1.0 - cell);
      float joint = 1.0 - smoothstep(0.015, 0.043, min(edges.x, edges.y));
      float bevel = smoothstep(0.01, 0.04, min(cell.x, cell.y)) * (1.0 - smoothstep(0.042, 0.071, min(cell.x, cell.y)));
      float seed = panelHash(id + vec2(facadeNormal.x * 4.0, facadeNormal.z * 8.0));
      float hatch = step(0.69, seed) * step(0.26, cell.x) * step(cell.x, 0.74) * step(0.19, cell.y) * step(cell.y, 0.78);
      float vents = smoothstep(0.28, 0.34, fract(cell.y * 15.0)) * hatch;
      float inset = step(0.15, cell.x) * step(cell.x, 0.85) * step(0.15, cell.y) * step(cell.y, 0.85);
      float bolts = 1.0 - smoothstep(0.009, 0.027, length(edges - vec2(0.10, 0.11)));
      float scuff = panelHash(floor(p * 4.4)) * 0.045;
      diffuseColor.rgb = mix(diffuseColor.rgb * (0.59 + seed * 0.28 + inset * 0.12 + bevel * 0.27 + bolts * 0.28 + scuff),
        facadeDark, clamp(joint * 0.73 + vents * 0.45, 0.0, 1.0));
      float bar = step(0.9, seed) * step(0.22, cell.x) * step(cell.x, 0.65) * step(0.10, cell.y) * step(cell.y, 0.135);
    `).replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      totalEmissiveRadiance += facadeGlow * bar * 0.61 + facadeDark * 0.06;
    `);
  };
  return material;
}

function boxes(parent: THREE.Group, geometry: THREE.BoxGeometry, material: THREE.Material, items: Box[]): void {
  if (items.length === 0) return;
  const batch = new THREE.InstancedMesh(geometry, material, items.length);
  const pivot = new THREE.Object3D();
  items.forEach((item, index) => {
    pivot.position.set(...item.position);
    pivot.scale.set(...item.scale);
    pivot.rotation.set(...item.rotation);
    pivot.updateMatrix();
    batch.setMatrixAt(index, pivot.matrix);
  });
  batch.computeBoundingSphere();
  parent.add(batch);
}

function beam(position: Vec3, scale: Vec3, rotation: Vec3 = [0, 0, 0]): Box {
  return { position, scale, rotation };
}

function signage(theme: Theme, index: number, width: number, height: number): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 144;
  const ctx = canvas.getContext("2d")!;
  const accent = `#${theme.glow.toString(16).padStart(6, "0")}`;
  ctx.fillStyle = "#091020";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 14, canvas.height);
  ctx.fillStyle = "#bed2e9";
  ctx.font = "700 19px monospace";
  ctx.fillText(theme.name, 34, 35);
  ctx.fillStyle = "#eef6ff";
  ctx.font = "700 65px monospace";
  ctx.fillText(String(index + 1).padStart(2, "0"), 30, 111);
  ctx.fillStyle = accent;
  ctx.font = "600 17px monospace";
  ctx.fillText("SERVICE ACCESS", 150, 73);
  ctx.fillRect(151, 93, 192, 2);
  for (let i = 0; i < 9; i++) ctx.fillRect(152 + i * 20, 105, i % 3 === 0 ? 10 : 3, 15);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, color: 0xa9b7ca, toneMapped: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
}

function addHull(parent: THREE.Group, blocks: Block[], theme: Theme, geometry: THREE.BoxGeometry): void {
  const frames: Box[] = [];
  const lights: Box[] = [];
  const markers: Box[] = [];
  boxes(parent, geometry, hullMaterial(theme), blocks.map(({ center, size }) => beam(center, size)));
  blocks.forEach(({ center: [x, y, z], size: [w, h, d] }, index) => {
    const ox = w / 2;
    const oy = h / 2;
    const oz = d / 2;
    const rail = 0.64;
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        frames.push(beam([x + a * ox, y + b * oy, z], [rail, rail, d]));
        frames.push(beam([x + a * ox, y, z + b * oz], [rail, h, rail]));
        frames.push(beam([x, y + a * oy, z + b * oz], [w, rail, rail]));
      }
    }
    for (const side of [-1, 1]) {
      const facade = z + side * (oz + 0.032);
      const underhang = y - oy + Math.min(2.1, h * 0.23);
      const frameWidth = w * 0.83;
      frames.push(beam([x, underhang, facade], [frameWidth, 0.82, 0.25]));
      lights.push(beam([x, underhang + 0.06, facade + side * 0.15], [frameWidth * 0.88, 0.16, 0.11]));
      const end = y + oy - Math.min(2.5, h * 0.19);
      frames.push(beam([x, end, facade], [frameWidth, 0.53, 0.28]));
      const segments = Math.min(24, Math.max(2, Math.floor(w / 3.0)));
      for (let i = 0; i < segments; i++) {
        const slot = (i - (segments - 1) / 2) * frameWidth / segments;
        if (i % 5 !== 4) lights.push(beam([x + slot, end, facade + side * 0.18], [frameWidth / segments * 0.61, 0.25, 0.14]));
        if (i % 5 === 0) markers.push(beam([x + slot, underhang - 0.60, facade + side * 0.12], [0.41, 0.20, 0.14]));
      }
      const edgeHeight = Math.max(1, h - 6);
      for (const sign of [-1, 1]) {
        const outer = x + sign * Math.max(0, ox - 0.9);
        frames.push(beam([outer, y, facade], [0.51, edgeHeight, 0.36]));
        markers.push(beam([outer, y + h * 0.28, facade + side * 0.15], [0.27, Math.min(1.6, h * 0.17), 0.18]));
      }
    }
    for (const side of [-1, 1]) {
      const facade = x + side * (ox + 0.068);
      const cableY = y + oy - Math.min(1.15, h * 0.22);
      frames.push(beam([facade, cableY, z], [0.31, 0.72, d * 0.90]));
      lights.push(beam([facade + side * 0.20, cableY, z], [0.085, 0.14, d * 0.79]));
      for (const end of [-1, 1]) {
        markers.push(beam([facade + side * 0.11, y, z + end * oz * 0.88], [0.14, Math.min(h * 0.3, 2.1), 0.24]));
      }
    }
    if (w > 10 && h > 4) {
      const labelWidth = Math.min(10.8, w * 0.37, h * 2.16);
      const front = signage(theme, index, labelWidth, labelWidth * 0.375);
      front.position.set(x - (w - labelWidth) * 0.30, y + h * 0.05, z + oz + 0.061);
      const back = new THREE.Mesh(front.geometry, front.material);
      back.rotation.y = Math.PI;
      back.position.set(x + (w - labelWidth) * 0.30, y + h * 0.05, z - oz - 0.061);
      parent.add(front, back);
    }
  });
  const frame = new THREE.MeshStandardMaterial({ color: theme.body, roughness: 0.32, metalness: 0.65 });
  const tube = new THREE.MeshBasicMaterial({ color: theme.glow, toneMapped: false });
  const warm = new THREE.MeshBasicMaterial({ color: theme.heat, toneMapped: false });
  boxes(parent, geometry, frame, frames);
  boxes(parent, geometry, tube, lights);
  boxes(parent, geometry, warm, markers);
}

function boundary(parent: THREE.Group, theme: Theme): void {
  const guides: number[] = [];
  const points: number[] = [];
  const line = (array: number[], a: Vec3, b: Vec3): void => { array.push(...a, ...b); };
  for (const y of [-80, 80]) {
    for (const z of [-160, 160]) {
      line(guides, [-180, y, z], [180, y, z]);
      for (let x = -168; x <= 168; x += 12) {
        line(guides, [x, y, z], [x, y, z - Math.sign(z) * (x % 36 === 0 ? 8 : 3)]);
      }
    }
    for (const x of [-180, 180]) {
      line(guides, [x, y, -160], [x, y, 160]);
      for (let z = -144; z <= 144; z += 12) {
        line(guides, [x, y, z], [x - Math.sign(x) * (z % 36 === 0 ? 8 : 3), y, z]);
      }
    }
    for (let x = -144; x <= 144; x += 24) {
      for (let z = -144; z <= 144; z += 24) points.push(x, y, z);
    }
  }
  const corners: number[] = [];
  for (const x of [-180, 180]) for (const y of [-80, 80]) for (const z of [-160, 160]) {
    line(corners, [x, y, z], [x - Math.sign(x) * 16, y, z]);
    line(corners, [x, y, z], [x, y - Math.sign(y) * 13, z]);
    line(corners, [x, y, z], [x, y, z - Math.sign(z) * 16]);
  }
  const makeGeometry = (data: number[]): THREE.BufferGeometry => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(data, 3));
    return geometry;
  };
  const material = (opacity: number): THREE.LineBasicMaterial => new THREE.LineBasicMaterial({
    color: theme.glow, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const outline = new THREE.LineSegments(makeGeometry(guides), material(0.24));
  const brackets = new THREE.LineSegments(makeGeometry(corners), material(0.82));
  parent.add(outline, brackets, new THREE.Points(makeGeometry(points), new THREE.PointsMaterial({
    color: theme.glow, transparent: true, opacity: 0.44, size: 0.41, depthWrite: false, blending: THREE.AdditiveBlending,
  })));
}

function satelliteYard(parent: THREE.Group, theme: Theme, level: number, geometry: THREE.BoxGeometry): THREE.Group {
  const solid: Box[] = [];
  const lines: Box[] = [];
  const steel = new THREE.MeshStandardMaterial({ color: theme.orbital, metalness: 0.31, roughness: 0.72 });
  const glow = new THREE.MeshBasicMaterial({ color: theme.glow, toneMapped: false });
  const rotating = new THREE.Group();
  const radius = 108 + level * 7;
  const orbitalZ = -322;
  const anchorX = level === 3 ? 125 : -122;
  const anchorY = -34;
  rotating.position.set(anchorX, anchorY, orbitalZ);
  const arc = new THREE.Mesh(new THREE.TorusGeometry(radius, 4.7 + level, 7, 56, level === 3 ? Math.PI * 1.42 : Math.PI * 2), steel);
  const illuminated = new THREE.Mesh(new THREE.TorusGeometry(radius - 5, 0.47, 5, 64, level === 3 ? Math.PI * 1.42 : Math.PI * 2), glow);
  illuminated.position.z = 2.2;
  rotating.rotation.set(0.44, 0.39, -0.55);
  rotating.add(arc, illuminated);
  const teeth: Box[] = [];
  for (let i = 0; i < 30; i++) {
    const a = i * 2 * Math.PI / 30;
    if (level === 3 && a > Math.PI * 1.42) continue;
    teeth.push(beam([Math.cos(a) * radius, Math.sin(a) * radius, 0],
      [i % 5 === 0 ? 25 : 13, 4.9, 10], [0, 0, a]));
  }
  boxes(rotating, geometry, steel, teeth);
  parent.add(rotating);

  const x = 211;
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 6; i++) {
      const z = -289 + i * 73;
      const frame = x + (i % 2 === 0 ? 16 : 39);
      const height = 36 + ((i * 13 + level * 17) % 43);
      const y = i % 2 === 0 ? -53 : 36;
      solid.push(beam([side * frame, y, z], [10, height, 33]));
      solid.push(beam([side * (frame + 14), y + height * 0.33, z + 6], [14, 8, 46]));
      lines.push(beam([side * (frame - 5.1), y, z + 12], [0.5, height * 0.77, 0.65]));
      lines.push(beam([side * frame, y + height * 0.46, z + 16.7], [7, 1.1, 0.56]));
    }
    solid.push(beam([side * 239, -69, -107], [6, 6, 405]));
    lines.push(beam([side * 235.8, -66, -107], [0.65, 0.7, 408]));
  }
  for (let i = 0; i < 7; i++) {
    const x = -172 + i * 59;
    const height = 24 + ((i * 23 + level * 9) % 56);
    const y = -105 + i * 13;
    const z = -256 - ((i * 41) % 73);
    solid.push(beam([x, y, z], [15 + level * 3, height, 14]));
    solid.push(beam([x + 11, y - height * 0.24, z + 9], [26, 7.0, 18]));
    lines.push(beam([x, y + height * 0.5 - 1.2, z + 7.1], [9, 0.52, 0.56]));
    lines.push(beam([x + 4, y, z + 7.1], [0.44, height * 0.35, 0.50]));
    if (level === 0 || level === 3) {
      const antenna = level === 3 ? 35 : 16;
      solid.push(beam([x, y + height * 0.5 + antenna / 2, z], [1.2, antenna, 1.2]));
      lines.push(beam([x, y + height * 0.5 + antenna, z], [1.55, 1.4, 1.55]));
    }
  }
  boxes(parent, geometry, steel, solid);
  boxes(parent, geometry, glow, lines);
  return rotating;
}

function landmarks(parent: THREE.Group, theme: Theme, level: number): void {
  const metal = new THREE.MeshStandardMaterial({ color: theme.orbital, roughness: 0.52, metalness: 0.38 });
  const glass = new THREE.MeshStandardMaterial({
    color: theme.panel, emissive: theme.glow, emissiveIntensity: 0.19, roughness: 0.25, metalness: 0.24,
  });
  const luminous = new THREE.MeshBasicMaterial({ color: theme.glow, toneMapped: false });
  const warm = new THREE.MeshBasicMaterial({ color: theme.heat, toneMapped: false });
  const fitting = (geometry: THREE.BufferGeometry, material: THREE.Material, center: Vec3,
    rotation: Vec3 = [0, 0, 0]): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...center);
    mesh.rotation.set(...rotation);
    parent.add(mesh);
    return mesh;
  };

  if (level === 0) {
    const spine = new THREE.CylinderGeometry(5.0, 7.5, 140, 6);
    fitting(spine, metal, [155, 64, -318], [0.18, -0.17, 1.28]);
    const modules = new THREE.BoxGeometry(22, 17, 44);
    const strip = new THREE.BoxGeometry(17, 0.5, 1.1);
    for (let i = 0; i < 6; i++) {
      const x = 102 + i * 22;
      const y = 49 + i * 7;
      fitting(modules, metal, [x, y, -318], [0.02, -0.17, 0.29]);
      fitting(strip, luminous, [x, y + 4.2, -294], [0.02, -0.17, 0.29]);
    }
  } else if (level === 1) {
    const chamber = new THREE.CylinderGeometry(15, 20, 92, 10);
    const collar = new THREE.TorusGeometry(16.1, 1.8, 6, 30);
    const bulb = new THREE.CylinderGeometry(11, 9, 17, 10);
    for (let i = 0; i < 4; i++) {
      const x = 115 + i * 28;
      const y = -46 + i * 8;
      const z = -265 - i * 31;
      fitting(chamber, metal, [x, y, z]);
      fitting(bulb, glass, [x, y + 48, z]);
      for (const dy of [-35, -11, 12, 34]) fitting(collar, luminous, [x, y + dy, z], [Math.PI / 2, 0, 0]);
    }
  } else if (level === 2) {
    const vessel = new THREE.CapsuleGeometry(10.5, 59, 6, 12);
    const collar = new THREE.TorusGeometry(11.5, 1.6, 6, 24);
    const fin = new THREE.BoxGeometry(0.6, 68, 9.0);
    for (let i = 0; i < 5; i++) {
      const x = 110 + i * 29;
      const y = -34 + i * 13;
      const z = -259 - i * 27;
      fitting(vessel, glass, [x, y, z], [0, 0, 0.28]);
      for (const dy of [-26, 0, 26]) fitting(collar, metal, [x - dy * 0.28, y + dy, z], [Math.PI / 2, 0.28, 0]);
      fitting(fin, luminous, [x + 1.4, y, z + 7.2], [0, 0, 0.28]);
    }
  } else if (level === 3) {
    const bowl = new THREE.SphereGeometry(32, 16, 7, 0, 2 * Math.PI, 0, 0.88);
    const rim = new THREE.TorusGeometry(24.6, 0.65, 5, 32);
    const mast = new THREE.CylinderGeometry(0.9, 1.9, 42, 10);
    const emitter = new THREE.OctahedronGeometry(3.6);
    for (let i = 0; i < 4; i++) {
      const x = -145 + i * 48;
      const y = 34 - i * 7;
      const z = -262 - i * 32;
      fitting(bowl, metal, [x, y, z], [1.63, 0.2, -0.36]);
      fitting(rim, luminous, [x + 6, y - 1.2, z + 20.5], [0.05, 0.34, -0.36]);
      fitting(mast, metal, [x + 7.6, y - 1.1, z + 22], [1.62, 0.0, -0.32]);
      fitting(emitter, warm, [x + 14, y - 1.0, z + 40]);
    }
  } else {
    const core = new THREE.IcosahedronGeometry(32, 1);
    fitting(core, glass, [139, -38, -292]);
    fitting(new THREE.IcosahedronGeometry(34, 0), new THREE.MeshBasicMaterial({ color: theme.heat, wireframe: true }), [139, -38, -292]);
    for (let i = 0; i < 4; i++) {
      const radius = 38 + i * 10;
      fitting(new THREE.TorusGeometry(radius, 2.7, 8, 44), metal, [139, -38, -292], [0.31 + i * 0.53, 0.20 + i * 0.66, 0.4]);
      fitting(new THREE.TorusGeometry(radius - 1.7, 0.47, 5, 45), i % 2 === 0 ? warm : luminous,
        [139, -38, -291], [0.31 + i * 0.53, 0.20 + i * 0.66, 0.4]);
    }
  }
}

function motes(parent: THREE.Group, theme: Theme): THREE.Points {
  const count = 280;
  const positions = new Float32Array(count * 3);
  const random = (i: number): number => {
    const value = Math.sin(i * 15.593 + 81.53) * 13937.0325;
    return value - Math.floor(value);
  };
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (random(i * 3) - 0.5) * 1030;
    positions[i * 3 + 1] = (random(i * 3 + 1) - 0.5) * 630;
    positions[i * 3 + 2] = (random(i * 3 + 2) - 0.59) * 1150;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({
    color: theme.glow, size: 0.66, transparent: true, opacity: 0.74, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  parent.add(points);
  return points;
}

export function buildWorld(scene: THREE.Scene, level: number, blocks: Block[]): (time: number) => void {
  const theme = themes[level] ?? themes[0];
  const world = new THREE.Group();
  world.name = `Campaign environment ${theme.name}`;
  scene.add(world);
  scene.fog = new THREE.Fog(theme.fog, 165, 675);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 28, 18), skyMaterial(theme, level));
  sky.name = "Nebula and planet";
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  world.add(sky);
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  addHull(world, blocks, theme, geometry);
  const station = satelliteYard(world, theme, level, geometry);
  landmarks(world, theme, level);
  const dust = motes(world, theme);
  boundary(world, theme);

  const ambient = new THREE.HemisphereLight(0xc4d8ff, theme.orbital, 1.63);
  const key = new THREE.DirectionalLight(0xdfebff, 2.1);
  key.position.set(-159, 145, -142);
  const fill = new THREE.DirectionalLight(theme.glow, 0.93);
  fill.position.set(132, -62, 111);
  scene.add(ambient, key, fill);

  return (time: number): void => {
    sky.material.uniforms.time!.value = time;
    station.rotation.z = -0.55 + time * (level === 4 ? 0.014 : 0.007);
    dust.position.set(Math.sin(time * 0.05) * 19, Math.sin(time * 0.11) * 6, Math.cos(time * 0.066) * 10);
  };
}
