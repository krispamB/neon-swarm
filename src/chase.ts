import { widow, crawl } from "./silk";
import { ecology } from "./ecology";
import * as T from "three";
import type { Sortie, Body } from "./sortie";
import type { FlightInput } from "./flight-input";
import { buildWorld } from "./world";
import { createShip } from "./models";
import { relic, animateRelic } from "./relics";

function release(object: T.Object3D) {
  object.traverse((node) => {
    if (
      !(
        node instanceof T.Mesh ||
        node instanceof T.Line ||
        node instanceof T.Points ||
        node instanceof T.Sprite
      )
    )
      return;
    if (!(node instanceof T.Sprite)) node.geometry.dispose();
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      material.map?.dispose();
      material.dispose();
    }
    if (node instanceof T.InstancedMesh) node.dispose();
  });
}

export class Chase {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(70, 1, 0.12, 2400);
  readonly ship = createShip();
  private readonly cargo: T.Group[] = [];
  private readonly objects = new Map<Body, T.Object3D>();
  private readonly updateWorld;
  private readonly updateEcology;
  private readonly laser = new T.Mesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshBasicMaterial({ color: 0xbbffff }),
  );
  private readonly pulse = new T.Mesh(
    new T.SphereGeometry(1, 32, 20),
    new T.MeshBasicMaterial({
      color: 0x64ffff,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  private readonly beamLight = new T.SpotLight(0xb9daff, 1750, 92, 0.5, 0.87);
  private readonly lamp = new T.PointLight(0x9beaff, 100, 35);
  private readonly bolt = new T.Mesh(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshBasicMaterial({ color: 0xff4926 }),
  );
  private readonly flash = new T.PointLight(0xff4526, 0, 60);
  private readonly basis = new T.Matrix4();
  private readonly up = new T.Vector3();
  private readonly offset = new T.Vector3();
  private readonly bursts: { mesh: T.Points<T.BufferGeometry, T.PointsMaterial>; start: number }[] = [];

  constructor(readonly flight: Sortie) {
    this.updateWorld = buildWorld(this.scene, flight.level, flight.blocks);
    this.updateEcology = ecology(this.scene, flight);
    this.ship.scale.setScalar(2.2);
    if (flight.level === 2) {
      // Cargo locks into a different hardpoint for each ward, even on resume.
      for (const side of [-1, 0, 1]) {
        const pod = relic("pod");
        pod.position.set(-0.45, side * 0.78, 0.25);
        pod.scale.setScalar(0.42);
        pod.rotation.z = Math.PI / 2;
        this.cargo.push(pod);
        this.ship.add(pod);
      }
    }
    this.scene.add(
      this.ship,
      this.laser,
      this.pulse,
      this.lamp,
      this.flash,
      this.beamLight,
      this.beamLight.target,
    );
  }

  private burst(body: Body) {
    const points = Array.from({ length: 70 }, () =>
      new T.Vector3().randomDirection().multiplyScalar(Math.random()),
    );
    const mesh = new T.Points(
      new T.BufferGeometry().setFromPoints(points),
      new T.PointsMaterial({
        color: body.max > 1 ? 0xff743a : 0x78ffff,
        size: 0.65,
        transparent: true,
        blending: T.AdditiveBlending,
      }),
    );
    mesh.position.copy(body.pos);
    this.scene.add(mesh);
    this.bursts.push({ mesh, start: this.flight.time });
    this.flash.position.copy(body.pos);
    this.flash.intensity = 2400;
  }

  render(renderer: T.WebGLRenderer, input: FlightInput, time: number) {
    const f = this.flight;
    this.updateWorld(time);
    this.updateEcology(time);
    const aspect = innerWidth / innerHeight;
    const cam = this.camera;
    cam.aspect = aspect;
    cam.fov = (aspect < 1 ? 84 : 68) + f.velocity.length() * 0.12;
    cam.updateProjectionMatrix();
    this.up.crossVectors(f.right, f.forward);
    this.offset.copy(f.forward).multiplyScalar(-11).addScaledVector(this.up, 3.65).normalize();
    const length = Math.max(0.8, f.clearance(f.origin, this.offset, 11.6) - 0.38);
    cam.position.copy(f.origin).addScaledVector(this.offset, length);
    cam.up.copy(this.up);
    cam.lookAt(this.offset.copy(f.origin).addScaledVector(f.forward, 62));

    cam.updateMatrixWorld();

    this.cargo.forEach((pod, i) => {
      pod.visible = f.order.includes(i);
    });
    this.ship.position.copy(f.origin);
    this.ship.visible = length > 4;
    this.ship.quaternion.setFromRotationMatrix(
      this.basis.makeBasis(f.forward, f.right.clone().negate(), this.up),
    );
    this.ship.rotateX(-input.strafe * 0.46 + Math.sin(time * 2.4) * 0.04);
    this.lamp.position.copy(f.origin).addScaledVector(this.up, 4);
    this.lamp.intensity = f.firing > 0 ? 290 : 85;
    this.beamLight.position.copy(f.origin).addScaledVector(f.forward, 3);
    this.beamLight.target.position.copy(f.origin).addScaledVector(f.forward, 60);
    this.beamLight.intensity = input.quiet ? 130 : 1750;
    this.flash.intensity *= 0.8;
    this.laser.visible = f.firing > 0;
    if (this.laser.visible) {
      this.laser.position.lerpVectors(f.origin, f.beam, 0.5);
      this.laser.scale.set(0.1, 0.1, f.origin.distanceTo(f.beam));
      this.laser.lookAt(f.beam);
    }
    this.pulse.visible = f.pulse > 8.3;
    this.pulse.position.copy(f.pulseOrigin);
    this.pulse.scale.setScalar(1 + (9 - f.pulse) * 86);
    this.pulse.material.opacity = Math.max(0, f.pulse - 8.3) * 0.4;

    for (const [body, mesh] of this.objects) {
      if (f.bodies.has(body)) continue;
      if (body.kind !== "bolt") {
        this.burst(body);
        release(mesh);
      }
      this.scene.remove(mesh);
      this.objects.delete(body);
    }
    for (const body of f.bodies) {
      let mesh = this.objects.get(body);
      if (!mesh) {
        mesh = body.kind === "bolt" ? this.bolt.clone() : body.brood ? widow() : relic(body.kind);
        this.objects.set(body, mesh);
        this.scene.add(mesh);
      }
      mesh.scale.setScalar(body.radius * (1 + body.hit * 0.95));
      mesh.position.copy(body.pos);
      if (body.kind === "queen" || body.kind === "wraith" || body.kind === "gate") mesh.lookAt(f.origin);
      else mesh.rotation.y = time * 0.47;
      if (mesh instanceof T.Group) {
        if (body.brood) crawl(mesh, time);
        else animateRelic(mesh, time);
      }
    }
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const { mesh, start } = this.bursts[i]!;
      const age = f.time - start;
      mesh.scale.setScalar(1 + age * 24);
      mesh.material.opacity = Math.max(0, 1 - age);
      if (age >= 1) {
        this.scene.remove(mesh);
        release(mesh);
        this.bursts.splice(i, 1);
      }
    }
    renderer.render(this.scene, cam);
  }

  dispose() {
    release(this.scene);
    release(this.bolt);
    this.scene.clear();
  }
}
