import * as THREE from "three";
import type { Enemy, EnemyKind } from "./entities";
import type { Game } from "./game";
import { createEnemy, createShip } from "./models";
import { clamp, PALETTE } from "./util";

const SHIP_SIZE = 27;
const MAX_PARTICLES = 2500;
const MAX_BULLETS = 120;
const MAX_PULSES = 48;
const ENEMY_SIZE = 1.51;

const backdropVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const backdropFragment = /* glsl */ `
  uniform vec2 resolution;
  uniform vec2 player;
  uniform float time;
  uniform float trauma;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
      mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }

  vec3 stars(vec2 p, float cell, float threshold, float phase) {
    vec2 id = floor(p / cell);
    vec2 uv = fract(p / cell);
    float seed = hash(id + phase);
    vec2 off = 0.17 + 0.66 * vec2(hash(id + 9.7), hash(id + 83.5));
    float distance = length((uv - off) * cell);
    float visibility = step(threshold, seed) * (0.72 + 0.28 * sin(time * 0.9 + seed * 460.0));
    float radius = mix(0.6, 1.55, fract(seed * 247.0));
    float core = 1.0 - smoothstep(0.1, radius, distance);
    float halo = (1.0 - smoothstep(0.0, 4.0, distance)) * 0.27;
    vec3 tint = mix(vec3(0.34, 0.61, 1.0), vec3(0.78, 0.45, 0.98), fract(seed * 167.0));
    return tint * visibility * (core + halo);
  }

  void main() {
    vec2 px = vUv * resolution;
    vec2 p = (vUv - 0.5) * resolution / max(1.0, resolution.y);
    vec2 mistP = p * 4.2 + vec2(9.0, 3.0);
    float mist = noise(mistP) * 0.58 + noise(mistP * 2.4) * 0.29 + noise(mistP * 5.1) * 0.13;
    float bank = exp(-7.0 * pow(p.y + p.x * 0.31 - 0.08, 2.0));
    float purpleLight = exp(-3.1 * length(p - vec2(-0.48, 0.24)));
    float blueLight = exp(-2.6 * length(p - vec2(0.50, -0.13)));
    vec3 color = vec3(0.024, 0.037, 0.084);
    color += vec3(0.100, 0.031, 0.155) * purpleLight * (0.85 + 1.4 * mist * bank);
    color += vec3(0.018, 0.070, 0.160) * blueLight * (0.75 + 0.9 * mist);
    color += vec3(0.024, 0.025, 0.059) * mist * bank;
    color += stars(px + vec2(time * 0.9, -time * 0.45), 19.0, 0.72, 17.0) * 0.31;
    color += stars(px + vec2(time * 2.1, -time * 0.85), 67.0, 0.56, 57.0) * 0.69;
    float horizon = exp(-abs(p.y - 0.23) * 18.0);
    float horizonFade = exp(-abs(p.x - 0.08) * 1.2);
    color += vec3(0.045, 0.053, 0.149) * horizon * horizonFade * (0.58 + 0.65 * mist);
    float underglow = exp(-5.2 * length(p - vec2(-0.24, -0.39)));
    color += vec3(0.037, 0.039, 0.129) * underglow;
    float localLight = exp(-distance(px, player) / 120.0);
    color += vec3(0.009, 0.062, 0.076) * localLight;
    color += vec3(0.08, 0.009, 0.065) * trauma * trauma;

    float edge = min(min(px.x, px.y), min(resolution.x - px.x, resolution.y - px.y));
    float rail = 1.0 - smoothstep(0.2, 1.3, abs(edge - 11.0));
    float outer = 1.0 - smoothstep(0.2, 0.9, abs(edge - 7.0));
    float bleed = exp(-abs(edge - 11.0) / 4.0);
    float horizontal = step(min(px.y, resolution.y - px.y), min(px.x, resolution.x - px.x));
    float track = mix(px.y, px.x, horizontal);
    float tick = step(mod(track + 13.0, 36.0), 1.3) * step(5.0, edge) * step(edge, 11.0);
    vec2 cornerDistance = min(px, resolution - px);
    float corner = step(max(cornerDistance.x, cornerDistance.y), 49.0);
    float pin = 1.0 - smoothstep(0.8, 2.7, length(cornerDistance - 11.0));
    float sweep = 0.4 + 0.6 * pow(0.5 + 0.5 * sin(track * 0.006 - time * 0.7), 4.0);
    vec3 railColor = mix(vec3(0.15, 0.24, 0.68), vec3(0.09, 0.52, 0.63), vUv.x);
    color += railColor * (rail * (0.40 + corner * 0.7) + outer * 0.14 + bleed * 0.26 * sweep + tick * 0.34);
    color += vec3(0.36, 0.67, 0.91) * pin;
    color *= 1.0 - 0.26 * smoothstep(0.27, 0.83, length(vUv - 0.5));
    gl_FragColor = vec4(color, 1.0);
  }
`;

function haloTexture(softness: number): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2;
      const alpha = Math.pow(Math.max(0, 1 - distance), softness);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(alpha * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function ringMaterial(color: string, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
}

function batch(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

interface EnemyView {
  root: THREE.Group;
  hull: THREE.Group;
  shadow: THREE.Sprite;
  glow: THREE.Sprite;
  warning: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
}

const rockOrbits = [
  [0.12, 0.24, 0.071, -2.1], [0.73, 0.22, 0.038, 1.7], [0.90, 0.41, 0.062, -1.6],
  [0.26, 0.75, 0.055, 1.3], [0.82, 0.83, 0.037, -2.3], [0.55, 0.12, 0.026, 2.0],
  [0.05, 0.87, 0.033, -1.2],
] as const;

function rockGeometry(index: number): THREE.IcosahedronGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const variation = new THREE.Color();
  const violet = new THREE.Color("#313454");
  const silver = new THREE.Color("#687393");
  for (let i = 0; i < position.count; i += 3) {
    const shade = 0.5 + 0.5 * Math.sin(i * 1.13 + index * 2.39);
    variation.copy(violet).lerp(silver, shade * 0.69);
    for (let v = i; v < i + 3; v++) {
      const x = position.getX(v);
      const y = position.getY(v);
      const z = position.getZ(v);
      const fracture = 0.82 + 0.18 * Math.sin(x * 7.1 + y * 4.2 + z * 5.3 + index * 2);
      position.setXYZ(v, x * fracture * 1.27, y * fracture * 0.74, z * fracture * 0.92);
      variation.toArray(colors, v * 3);
    }
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

interface Pulse {
  x: number;
  y: number;
  radius: number;
  color: THREE.Color;
  start: number;
}

export class Arena {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1500);
  private readonly plane = new THREE.PlaneGeometry(1, 1);
  private readonly ring = new THREE.RingGeometry(0.94, 1, 48);
  private readonly halo = haloTexture(2.4);
  private readonly softHalo = haloTexture(4.2);
  private readonly backdrop = new THREE.Mesh(this.plane, new THREE.ShaderMaterial({
    uniforms: {
      resolution: { value: new THREE.Vector2(1, 1) },
      player: { value: new THREE.Vector2(-999, -999) },
      time: { value: 0 },
      trauma: { value: 0 },
    },
    vertexShader: backdropVertex,
    fragmentShader: backdropFragment,
    depthWrite: false,
  }));
  private readonly gridGeometry = new THREE.BufferGeometry();
  private readonly gridMaterial = new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false,
  });
  private readonly upperGrid = new THREE.LineSegments(this.gridGeometry, this.gridMaterial);
  private readonly lowerGrid = new THREE.LineSegments(this.gridGeometry, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false,
  }));
  private readonly rockMaterial = new THREE.MeshLambertMaterial({
    vertexColors: true, flatShading: true, emissive: "#11112e", emissiveIntensity: 0.7,
  });
  private readonly rocks = rockOrbits.map((_, index) => new THREE.Mesh(rockGeometry(index), this.rockMaterial));
  private readonly ships = new THREE.Group();
  private readonly player = createShip();
  private readonly playerShadow = this.sprite("#000007", 0.94, false);
  private readonly playerGlow = this.sprite(PALETTE.player, 0.49);
  private readonly exhaust = this.sprite("#5ceeff", 0.85);
  private readonly shield = new THREE.Mesh(this.ring, ringMaterial(PALETTE.player, 0.45));
  private readonly overdrive = new THREE.Mesh(this.ring, ringMaterial(PALETTE.bulletGlow, 0.68));
  private readonly enemyModels = new Map<EnemyKind, THREE.Group>();
  private readonly enemyViews = new Map<Enemy, EnemyView>();
  private readonly enemyPool = new Map<EnemyKind, EnemyView[]>();
  private readonly pickups = new THREE.Group();
  private readonly pulseMesh = batch(this.ring, ringMaterial("#ffffff", 0.58), MAX_PULSES);
  private readonly particleMesh = batch(this.plane, this.spriteBatchMaterial(this.softHalo, "#ffffff"), MAX_PARTICLES);
  private readonly bulletGlow = batch(this.plane, this.spriteBatchMaterial(this.halo, "#ffaa48"), MAX_BULLETS);
  private readonly bulletCore = batch(new THREE.CapsuleGeometry(1, 1, 3, 6), new THREE.MeshBasicMaterial({
    color: PALETTE.bullet, toneMapped: false,
  }), MAX_BULLETS);
  private readonly streakGeometry = new THREE.BufferGeometry();
  private readonly streakPosition = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 6), 3);
  private readonly streakColor = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 6), 3);
  private readonly streaks = new THREE.LineSegments(this.streakGeometry, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.68, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false,
  }));
  private readonly transform = new THREE.Object3D();
  private readonly tempColor = new THREE.Color();
  private readonly colors = new Map<string, THREE.Color>();
  private readonly pulses: Pulse[] = [];
  private readonly pickupViews: THREE.Group[] = [];
  private gridPosition = new THREE.BufferAttribute(new Float32Array(0), 3);
  private gridColor = new THREE.BufferAttribute(new Float32Array(0), 3);
  private gridCols = 0;
  private gridRows = 0;
  private gridLinks = new Uint32Array(0);
  private w = 1;
  private h = 1;
  private lastScore = 0;
  private lastLives = 0;
  private lastTime = 0;
  private lastPlayerX = 0;
  private lastPlayerY = 0;
  private introInterrupted = false;
  private bank = 0;
  private pitch = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.camera.position.z = 700;
    this.backdrop.position.z = -390;
    this.backdrop.renderOrder = -20;
    this.backdrop.frustumCulled = false;
    this.upperGrid.position.z = -36;
    this.lowerGrid.position.set(-3, -16, -60);
    this.upperGrid.renderOrder = -11;
    this.lowerGrid.renderOrder = -12;
    this.upperGrid.frustumCulled = this.lowerGrid.frustumCulled = false;

    const ambient = new THREE.HemisphereLight(0xb9dfff, 0x503172, 2.35);
    const key = new THREE.DirectionalLight(0xdaf7ff, 2.7);
    key.position.set(-120, 167, 290);
    const rim = new THREE.DirectionalLight(0x9161ff, 2.4);
    rim.position.set(256, -150, 90);
    const side = new THREE.DirectionalLight(0x468fff, 1.45);
    side.position.set(-160, -150, 45);

    this.player.scale.setScalar(SHIP_SIZE);
    this.player.rotation.order = "ZYX";
    this.ships.add(this.playerShadow, this.playerGlow, this.exhaust, this.player, this.shield, this.overdrive);
    this.streakPosition.setUsage(THREE.DynamicDrawUsage);
    this.streakColor.setUsage(THREE.DynamicDrawUsage);
    this.streakGeometry.setAttribute("position", this.streakPosition);
    this.streakGeometry.setAttribute("color", this.streakColor);
    this.streaks.frustumCulled = false;
    this.scene.add(this.backdrop, this.lowerGrid, this.upperGrid, ambient, key, rim, side, this.ships,
      ...this.rocks, this.pickups, this.pulseMesh, this.particleMesh, this.streaks, this.bulletGlow, this.bulletCore);
  }

  render(game: Game): void {
    if (game.w !== this.w || game.h !== this.h) this.resize(game.w, game.h);
    const active = game.state === "playing";
    const combat = active || game.state === "gameover";
    const dt = Math.max(0, Math.min(game.time - this.lastTime, 0.05));
    const uniforms = this.backdrop.material.uniforms;
    uniforms.time!.value = game.time;
    uniforms.trauma!.value = game.trauma;
    uniforms.player!.value.set(active ? game.player.x : -999, active ? this.h - game.player.y : -999);
    this.updateRocks(game.time);
    this.updateGrid(game);
    this.updateShip(game, dt, active);
    this.updateEnemies(game, combat);
    this.updatePickups(game, combat);
    this.updateBullets(game, combat);
    this.updateParticles(game);
    this.updatePulses(game, combat);
    this.renderer.render(this.scene, this.camera);
    this.lastScore = game.score;
    this.lastLives = game.lives;
    this.lastTime = game.time;
    this.lastPlayerX = game.player.x;
    this.lastPlayerY = game.player.y;
  }

  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const collect = (root: THREE.Object3D): void => root.traverse((object) => {
      const renderable = object as THREE.Mesh;
      if (renderable.geometry && !(object instanceof THREE.Sprite)) geometries.add(renderable.geometry);
      if (Array.isArray(renderable.material)) {
        for (const material of renderable.material) materials.add(material);
      } else if (renderable.material) materials.add(renderable.material);
      if (object instanceof THREE.InstancedMesh) object.dispose();
    });
    collect(this.scene);
    for (const model of this.enemyModels.values()) collect(model);
    for (const pool of this.enemyPool.values()) for (const view of pool) collect(view.root);
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    this.halo.dispose();
    this.softHalo.dispose();
    this.scene.clear();
    this.enemyViews.clear();
    this.enemyPool.clear();
    this.enemyModels.clear();
  }

  private resize(w: number, h: number): void {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.camera.left = -this.w / 2;
    this.camera.right = this.w / 2;
    this.camera.top = this.h / 2;
    this.camera.bottom = -this.h / 2;
    this.camera.updateProjectionMatrix();
    this.backdrop.scale.set(this.w, this.h, 1);
    this.backdrop.material.uniforms.resolution!.value.set(this.w, this.h);
  }

  private sprite(color: string, opacity: number, additive = true): THREE.Sprite {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: additive ? this.halo : this.softHalo,
      color, opacity, transparent: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false, toneMapped: false,
    }));
    sprite.renderOrder = additive ? -3 : -4;
    return sprite;
  }

  private spriteBatchMaterial(map: THREE.Texture, color: string): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      map, color, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    });
  }

  private position(object: THREE.Object3D, x: number, y: number, z: number): void {
    object.position.set(x - this.w / 2, this.h / 2 - y, z);
  }

  private color(hex: string): THREE.Color {
    let color = this.colors.get(hex);
    if (!color) {
      color = new THREE.Color(hex);
      this.colors.set(hex, color);
    }
    return color;
  }

  private writeInstance(mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number,
    width: number, height: number, depth: number, angle: number, color?: THREE.Color): void {
    this.position(this.transform, x, y, z);
    this.transform.scale.set(width, height, depth);
    this.transform.rotation.z = angle;
    this.transform.updateMatrix();
    mesh.setMatrixAt(index, this.transform.matrix);
    if (color) mesh.setColorAt(index, color);
  }

  private updateRocks(time: number): void {
    const scale = Math.min(this.w, this.h);
    for (let i = 0; i < this.rocks.length; i++) {
      const rock = this.rocks[i]!;
      const [x, y, size, direction] = rockOrbits[i]!;
      this.position(rock, x * this.w + Math.sin(time * 0.09 + i) * scale * 0.026,
        y * this.h + Math.cos(time * 0.11 + i) * scale * 0.021, -235);
      rock.scale.setScalar(size * scale * 0.77);
      // Flatten the rocks along their local depth axis for slab-like silhouettes.
      rock.scale.z *= 0.24;
      rock.rotation.set(time * 0.11 * direction + i, time * 0.08 + i * 0.53, time * 0.069 * direction + i * 2.2);
    }
  }

  private updateGrid(game: Game): void {
    const { cols, rows, points } = game.grid;
    if (cols !== this.gridCols || rows !== this.gridRows) {
      const segments = rows * (cols - 1) + cols * (rows - 1);
      const previous = this.gridGeometry;
      previous.dispose();
      this.gridCols = cols;
      this.gridRows = rows;
      this.gridLinks = new Uint32Array(segments * 2);
      let index = 0;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const start = y * cols + x;
          if (x < cols - 1) {
            this.gridLinks[index++] = start;
            this.gridLinks[index++] = start + 1;
          }
          if (y < rows - 1) {
            this.gridLinks[index++] = start;
            this.gridLinks[index++] = start + cols;
          }
        }
      }
      this.gridPosition = new THREE.BufferAttribute(new Float32Array(segments * 6), 3);
      this.gridColor = new THREE.BufferAttribute(new Float32Array(segments * 6), 3);
      this.gridPosition.setUsage(THREE.DynamicDrawUsage);
      this.gridColor.setUsage(THREE.DynamicDrawUsage);
      previous.setAttribute("position", this.gridPosition);
      previous.setAttribute("color", this.gridColor);
    }
    const player = game.player;
    for (let i = 0; i < this.gridLinks.length; i++) {
      const point = points[this.gridLinks[i]!]!;
      const distance = point.y / this.h;
      const perspective = 0.93 + distance * 0.84;
      const x = (point.x - this.w / 2) * perspective;
      const projectedY = this.h * (distance < 0 ? distance * 0.16 : Math.pow(distance, 1.64));
      const y = this.h / 2 - projectedY;
      const ripple = Math.min(1, Math.hypot(point.x - point.ox, point.y - point.oy) / 21);
      const band = 0.5 + Math.sin(x * 0.0055 + y * 0.003 + game.time * 0.55) * 0.5;
      const scan = Math.pow(Math.max(0, Math.cos(y * 0.012 - game.time * 0.7)), 28);
      const nearby = game.state === "playing" ? Math.max(0, 1 - Math.hypot(point.x - player.x, point.y - player.y) / 170) : 0;
      const strength = (0.34 + band * 0.23 + ripple * 0.48 + scan * 0.15 + nearby * 0.19) * (0.40 + distance * 0.60);
      this.gridPosition.setXYZ(i, x, y, -ripple * 13 + Math.sin(x * 0.008 + game.time * 0.8) * 1.8);
      this.gridColor.setXYZ(i, (0.049 + band * 0.042 + ripple * 0.09) * strength,
        (0.059 + (1 - band) * 0.15 + nearby * 0.16) * strength, (0.27 + ripple * 0.26) * strength);
    }
    this.gridPosition.needsUpdate = this.gridColor.needsUpdate = true;
  }

  private updateShip(game: Game, dt: number, active: boolean): void {
    const { player } = game;
    const { x, y, vx, vy, aim, invuln, overdrive } = player;
    this.player.visible = this.playerShadow.visible = this.playerGlow.visible = this.exhaust.visible = active;
    this.shield.visible = active && invuln > 0;
    this.overdrive.visible = active && overdrive > 0;
    if (!active) {
      this.introInterrupted = false;
      return;
    }

    const speed = Math.hypot(vx, vy) / 430;
    const strafe = (vx * Math.sin(aim) - vy * Math.cos(aim)) / 430;
    const forward = (vx * Math.cos(aim) + vy * Math.sin(aim)) / 430;
    const blend = 1 - Math.exp(-dt * 12);
    this.bank += (strafe * 0.6 - this.bank) * blend;
    this.pitch += (forward * 0.27 - this.pitch) * blend;
    if (game.wave > 0 || game.intermission > 1.14) this.introInterrupted = false;
    if (speed > 0.16 || player.fireCd > 0) this.introInterrupted = true;
    const intro = game.wave === 0 && !this.introInterrupted ? clamp(game.intermission / 1.2, 0, 1) : 0;
    const flyIn = intro ** 2.4;
    const shipX = x - Math.min(85, this.w * 0.15) * flyIn;
    const shipY = y + Math.min(138, this.h * 0.19) * flyIn;
    const shipAim = aim - intro * 0.95;
    const bob = Math.sin(game.time * 5.4) * 1.1;
    const flash = invuln > 0 ? 0.78 + Math.sin(game.time * 30) * 0.22 : 1;
    this.position(this.player, shipX, shipY, 19 + bob + flyIn * 78);
    this.player.scale.setScalar(SHIP_SIZE * (1 + flyIn * 3.4));
    this.player.rotation.set(this.bank + 0.12 + intro * 0.77,
      this.pitch - 0.14 - intro * 0.51, -shipAim);
    this.position(this.playerShadow, shipX + 7 + flyIn * 18, shipY + 10 + flyIn * 24, -12);
    this.playerShadow.scale.set(67, 52, 1);
    this.position(this.playerGlow, shipX, shipY, 3);
    this.playerGlow.scale.setScalar(73 + speed * 15 + flyIn * 75);
    this.playerGlow.material.opacity = (0.36 + speed * 0.18) * flash;
    const exhaustOffset = 19 + speed * 5 + flyIn * 31;
    this.position(this.exhaust, shipX - Math.cos(shipAim) * exhaustOffset,
      shipY - Math.sin(shipAim) * exhaustOffset, 17 + flyIn * 78);
    this.exhaust.scale.set(20 + speed * 30 + flyIn * 42, 13 + speed * 3 + flyIn * 19, 1);
    this.exhaust.material.rotation = -shipAim;
    this.exhaust.material.opacity = 0.52 + speed * 0.28 + Math.sin(game.time * 35) * 0.11;
    this.position(this.shield, shipX, shipY, 5);
    this.shield.scale.setScalar(31 + Math.sin(game.time * 8) * 1.45);
    this.shield.material.opacity = flash * 0.48 * (1 - intro);
    this.position(this.overdrive, x, y, 6);
    this.overdrive.scale.setScalar(33 + Math.sin(game.time * 8) * 1.7);
    this.overdrive.material.opacity = 0.45 + Math.min(1, overdrive / 8) * 0.4;
  }

  private makeEnemyView(enemy: Enemy): EnemyView {
    const pooled = this.enemyPool.get(enemy.kind)?.pop();
    if (pooled) return pooled;
    let model = this.enemyModels.get(enemy.kind);
    if (!model) {
      model = createEnemy(enemy.kind);
      this.enemyModels.set(enemy.kind, model);
    }
    const root = new THREE.Group();
    const hull = model.clone(true);
    hull.rotation.order = "ZYX";
    const shadow = this.sprite("#000008", 0.78, false);
    const glow = this.sprite(enemy.color, 0.5);
    const warning = new THREE.Mesh(this.ring, ringMaterial(enemy.color, 0.5));
    root.add(shadow, glow, hull, warning);
    return { root, hull, shadow, glow, warning };
  }

  private updateEnemies(game: Game, combat: boolean): void {
    for (const [enemy, view] of this.enemyViews) {
      if (combat && game.enemies.includes(enemy)) continue;
      if (game.state === "playing" && game.score > this.lastScore) {
        this.addPulse(enemy.x, enemy.y, enemy.r * 4.8, enemy.color, game.time);
      }
      this.ships.remove(view.root);
      const pool = this.enemyPool.get(enemy.kind) ?? [];
      pool.push(view);
      this.enemyPool.set(enemy.kind, pool);
      this.enemyViews.delete(enemy);
    }
    if (!combat) return;
    for (const enemy of game.enemies) {
      let view = this.enemyViews.get(enemy);
      if (!view) {
        view = this.makeEnemyView(enemy);
        this.ships.add(view.root);
        this.enemyViews.set(enemy, view);
      }
      const size = enemy.r * ENEMY_SIZE;
      const spawning = enemy.spawnT > 0;
      const spawnDuration = enemy.kind === "mini" ? 0.3 : 0.9;
      const progress = clamp(1 - enemy.spawnT / spawnDuration, 0, 1);
      const bob = Math.sin(enemy.t * 4.6 + enemy.seed);
      this.position(view.root, enemy.x, enemy.y, 0);
      view.hull.position.set(0, 0, 14 + bob * 2);
      view.hull.rotation.set(bob * 0.19, -0.14 + Math.cos(enemy.t * 2.8) * 0.17, -enemy.angle);
      view.hull.scale.setScalar(size * (0.22 + progress * 0.78));
      view.hull.visible = progress > 0.14;
      view.shadow.visible = !spawning;
      view.shadow.position.set(6, -8, -12);
      view.shadow.scale.set(size * 3.2, size * 2.4, 1);
      view.glow.position.z = 1;
      view.glow.scale.setScalar(size * (spawning ? 4.3 : 3.8) + bob * 3);
      view.glow.material.opacity = spawning ? 0.18 + progress * 0.42 : 0.43 + bob * 0.08;
      view.warning.visible = spawning;
      view.warning.position.z = 2;
      view.warning.scale.setScalar(size + (1 - progress) * 30);
      view.warning.material.opacity = 0.38 + progress * 0.55;
    }
  }

  private makePickupView(): THREE.Group {
    const root = new THREE.Group();
    const glow = this.sprite("#ffd84d", 0.61);
    glow.scale.setScalar(62);
    const ring = new THREE.Mesh(this.ring, ringMaterial(PALETTE.bulletGlow, 0.85));
    ring.position.z = 3;
    ring.scale.setScalar(18);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(9), new THREE.MeshStandardMaterial({
      color: PALETTE.bulletGlow, emissive: PALETTE.bulletGlow, emissiveIntensity: 0.62,
      roughness: 0.22, metalness: 0.19,
    }));
    root.add(glow, ring, crystal);
    this.pickups.add(root);
    this.pickupViews.push(root);
    return root;
  }

  private updatePickups(game: Game, combat: boolean): void {
    const count = combat ? game.powerups.length : 0;
    for (let i = 0; i < count; i++) {
      const item = game.powerups[i]!;
      const view = this.pickupViews[i] ?? this.makePickupView();
      const [glow, ring, crystal] = view.children as [
        THREE.Sprite, THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>,
        THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshStandardMaterial>,
      ];
      const color = this.color(item.kind === "triple" ? PALETTE.bulletGlow : PALETTE.life);
      view.visible = item.life > 1.6 || Math.sin(game.time * 23) > -0.36;
      this.position(view, item.x, item.y, 1);
      glow.material.color.copy(color);
      ring.material.color.copy(color);
      ring.scale.setScalar(17 + Math.sin(item.t * 5.5) * 2);
      crystal.material.color.copy(color);
      crystal.material.emissive.copy(color);
      crystal.rotation.set(item.t * 1.8, item.t * 2.1, 0.35);
      crystal.position.z = 16 + Math.sin(item.t * 4) * 3;
    }
    for (let i = count; i < this.pickupViews.length; i++) this.pickupViews[i]!.visible = false;
  }

  private updateBullets(game: Game, combat: boolean): void {
    const count = combat ? Math.min(MAX_BULLETS, game.bullets.length) : 0;
    for (let i = 0; i < count; i++) {
      const bullet = game.bullets[i]!;
      const angle = Math.atan2(-bullet.vy, bullet.vx);
      this.writeInstance(this.bulletGlow, i, bullet.x - bullet.vx * 0.011, bullet.y - bullet.vy * 0.011,
        14, 52, 15, 1, angle);
      this.writeInstance(this.bulletCore, i, bullet.x - bullet.vx * 0.002, bullet.y - bullet.vy * 0.002,
        19, 1.75, 3.6, 1.4, angle - Math.PI / 2);
    }
    this.bulletGlow.count = this.bulletCore.count = count;
    this.bulletGlow.instanceMatrix.needsUpdate = this.bulletCore.instanceMatrix.needsUpdate = true;
  }

  private updateParticles(game: Game): void {
    const particles = game.particles.list;
    const count = Math.min(MAX_PARTICLES, particles.length);
    for (let i = 0; i < count; i++) {
      const p = particles[i]!;
      const remaining = Math.max(0, 1 - p.life / p.maxLife);
      const size = p.size * (2.3 + remaining * 6.5);
      const height = 14 + p.size * 17 * Math.sin(Math.PI * p.life / p.maxLife);
      this.tempColor.copy(this.color(p.color)).multiplyScalar(remaining * 0.92);
      this.writeInstance(this.particleMesh, i, p.x, p.y, height, size, size, 1, 0, this.tempColor);
      const offset = i * 2;
      this.streakPosition.setXYZ(offset, p.x - this.w / 2, this.h / 2 - p.y, height);
      this.streakPosition.setXYZ(offset + 1,
        p.x - this.w / 2 - p.vx * 0.028, this.h / 2 - p.y + p.vy * 0.028, height - 4);
      this.streakColor.setXYZ(offset, this.tempColor.r, this.tempColor.g, this.tempColor.b);
      this.streakColor.setXYZ(offset + 1, 0, 0, 0);
    }
    this.particleMesh.count = count;
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.streakGeometry.setDrawRange(0, count * 2);
    this.streakPosition.needsUpdate = this.streakColor.needsUpdate = true;
  }

  private addPulse(x: number, y: number, radius: number, color: string, start: number): void {
    if (this.pulses.length >= MAX_PULSES) this.pulses.shift();
    this.pulses.push({ x, y, radius, color: this.color(color), start });
  }

  private updatePulses(game: Game, combat: boolean): void {
    if (combat && game.lives < this.lastLives && game.trauma > 0.9) {
      this.addPulse(this.lastPlayerX, this.lastPlayerY, 139, PALETTE.player, game.time);
    }
    const lifetime = 0.62;
    while (this.pulses.length && game.time - this.pulses[0]!.start >= lifetime) this.pulses.shift();
    for (let i = 0; i < this.pulses.length; i++) {
      const pulse = this.pulses[i]!;
      const progress = Math.max(0, (game.time - pulse.start) / lifetime);
      const size = pulse.radius * (0.16 + 0.84 * (1 - Math.pow(1 - progress, 2)));
      this.tempColor.copy(pulse.color).multiplyScalar((1 - progress) ** 3 * 0.85);
      this.writeInstance(this.pulseMesh, i, pulse.x, pulse.y, -1, size, size, 1, 0, this.tempColor);
    }
    this.pulseMesh.count = this.pulses.length;
    this.pulseMesh.instanceMatrix.needsUpdate = true;
    if (this.pulseMesh.instanceColor) this.pulseMesh.instanceColor.needsUpdate = true;
  }
}
