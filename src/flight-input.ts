export const FLIGHT_STICK_RADIUS = 56;

const DEADZONE = 0.16;
const PITCH_LIMIT = 1.48;
const MOUSE_SENSITIVITY = 0.0028;
const FLIGHT_KEYS = new Set([
  "KeyR",
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyE",
  "KeyQ",
  "ShiftLeft",
  "ShiftRight",
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

export interface FlightStick {
  id: number;
  ox: number;
  oy: number;
  x: number;
  y: number;
}

function stickAxis(stick: FlightStick | null): { x: number; y: number } {
  if (!stick) return { x: 0, y: 0 };
  const x = stick.x - stick.ox;
  const y = stick.y - stick.oy;
  const distance = Math.hypot(x, y);
  const fraction = distance / FLIGHT_STICK_RADIUS;
  if (fraction <= DEADZONE) return { x: 0, y: 0 };
  const strength = (Math.min(fraction, 1) - DEADZONE) / (1 - DEADZONE);
  return { x: (x * strength) / distance, y: (y * strength) / distance };
}

export class FlightInput {
  yaw = 0;
  pitch = 0;
  forward = 0;
  strafe = 0;
  lift = 0;
  quiet = false;
  touchFire = false;
  boost = false;
  fire = false;
  moveStick: FlightStick | null = null;
  aimStick: FlightStick | null = null;

  private readonly listeners = new AbortController();
  private readonly keys = new Set<string>();
  private readonly touchAction: string;
  private mouseDown = false;
  private allowPointerLock = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private mouseYaw = 0;
  private mousePitch = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const options = { signal: this.listeners.signal };
    this.touchAction = canvas.style.touchAction;
    canvas.style.touchAction = "none";

    window.addEventListener(
      "keydown",
      (e) => {
        if (!FLIGHT_KEYS.has(e.code) || e.altKey || e.ctrlKey || e.metaKey) return;
        if (
          e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.closest("input, textarea, select, button, a[href]"))
        )
          return;
        this.keys.add(e.code);
        e.preventDefault();
      },
      options,
    );
    window.addEventListener("keyup", (e) => this.keys.delete(e.code), options);
    window.addEventListener("blur", () => this.release(), options);
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) this.release();
      },
      options,
    );

    canvas.addEventListener("pointerdown", (e) => this.pointerDown(e), options);
    canvas.addEventListener(
      "pointermove",
      (e) => {
        const stick = this.moveStick?.id === e.pointerId ? this.moveStick : this.aimStick;
        if (!stick || stick.id !== e.pointerId) return;
        const bounds = canvas.getBoundingClientRect();
        stick.x = e.clientX - bounds.left;
        stick.y = e.clientY - bounds.top;
      },
      options,
    );
    const releasePointer = (e: PointerEvent): void => {
      if (e.pointerType === "touch") {
        if (this.moveStick?.id === e.pointerId) this.moveStick = null;
        if (this.aimStick?.id === e.pointerId) this.aimStick = null;
      } else if (e.type === "pointercancel" || !(e.buttons & 1)) {
        this.mouseDown = false;
      }
    };
    window.addEventListener("pointerup", releasePointer, options);
    window.addEventListener("pointercancel", releasePointer, options);
    canvas.addEventListener("lostpointercapture", releasePointer, options);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault(), options);

    window.addEventListener(
      "mousemove",
      (e) => {
        const locked = document.pointerLockElement === canvas;
        if (!locked && !this.mouseDown) return;
        if (!(e.buttons & 1)) this.mouseDown = false;
        if (!locked && !this.mouseDown) return;
        this.mouseYaw += (locked ? e.movementX : e.clientX - this.lastMouseX) * MOUSE_SENSITIVITY;
        this.mousePitch -= (locked ? e.movementY : e.clientY - this.lastMouseY) * MOUSE_SENSITIVITY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      },
      options,
    );
    document.addEventListener(
      "pointerlockchange",
      () => {
        if (document.pointerLockElement !== canvas) {
          this.mouseDown = false;
          this.mouseYaw = 0;
          this.mousePitch = 0;
        } else if (!this.allowPointerLock) {
          document.exitPointerLock();
        }
      },
      options,
    );
  }

  capture(): void {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    this.allowPointerLock = true;
    try {
      void this.canvas.requestPointerLock?.()?.then(
        () => {
          if (!this.allowPointerLock && document.pointerLockElement === this.canvas)
            document.exitPointerLock();
        },
        () => {},
      );
    } catch {
      // Drag steering remains available in embedded browsers.
    }
  }

  private pointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    if (e.pointerType === "touch") {
      const bounds = this.canvas.getBoundingClientRect();
      const x = e.clientX - bounds.left;
      const y = e.clientY - bounds.top;
      const stick = { id: e.pointerId, ox: x, oy: y, x, y };
      if (x < bounds.width / 2 && !this.moveStick) this.moveStick = stick;
      else if (x >= bounds.width / 2 && !this.aimStick) this.aimStick = stick;
      else return;
      this.canvas.setPointerCapture(e.pointerId);
      return;
    }

    this.mouseDown = true;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    if (e.pointerType !== "mouse" || document.pointerLockElement === this.canvas) return;
    this.capture();
  }

  /** Point toward the next clear stretch while leaving thrust and fire manual. */
  track(dt: number, direction: { x: number; y: number; z: number }): void {
    if (!this.keys.has("KeyR")) return;
    const angle = Math.atan2(direction.x, -direction.z) - this.yaw;
    const pitch = Math.atan2(direction.y, Math.hypot(direction.x, direction.z));
    const blend = 1 - Math.exp(-dt * 6);
    this.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * blend;
    this.pitch += (Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch)) - this.pitch) * blend;
  }

  update(dt: number): void {
    const axis = (positive: string, negative: string): number =>
      Number(this.keys.has(positive)) - Number(this.keys.has(negative));
    const move = stickAxis(this.moveStick);
    const aim = stickAxis(this.aimStick);

    this.forward = Math.max(-1, Math.min(1, axis("KeyW", "KeyS") - move.y));
    this.strafe = Math.max(-1, Math.min(1, axis("KeyD", "KeyA") + move.x));
    this.lift = axis("KeyE", "KeyQ");
    this.boost = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
    this.fire = this.mouseDown || this.keys.has("Space") || this.touchFire;

    const steeringStep = 1 - Math.exp(-40 * dt);
    const yaw = this.mouseYaw * steeringStep;
    const pitch = this.mousePitch * steeringStep;
    this.mouseYaw -= yaw;
    this.mousePitch -= pitch;
    this.yaw += yaw + (axis("ArrowRight", "ArrowLeft") * 2.2 + aim.x * 3.2) * dt;
    this.pitch += pitch + (axis("ArrowUp", "ArrowDown") * 1.7 - aim.y * 2.4) * dt;
    this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch));
  }

  /** Stops held controls while keeping the current view direction. */
  release(): void {
    this.keys.clear();
    this.mouseDown = false;
    this.mouseYaw = 0;
    this.mousePitch = 0;
    this.allowPointerLock = false;
    this.forward = 0;
    this.strafe = 0;
    this.lift = 0;
    this.boost = false;
    this.fire = false;
    this.touchFire = false;
    const sticks = [this.moveStick, this.aimStick];
    this.moveStick = null;
    this.aimStick = null;
    for (const stick of sticks) {
      if (stick && this.canvas.hasPointerCapture(stick.id)) this.canvas.releasePointerCapture(stick.id);
    }
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  reset(): void {
    this.quiet = false;
    this.release();
    this.yaw = 0;
    this.pitch = 0;
  }

  dispose(): void {
    this.release();
    this.listeners.abort();
    this.canvas.style.touchAction = this.touchAction;
  }
}
