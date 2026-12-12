const SCROLL_KEYS = ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

export const STICK_RADIUS = 60;
const STICK_DEADZONE = 0.18;

export interface Stick {
  id: number;
  ox: number;
  oy: number;
  x: number;
  y: number;
}

export interface Axis {
  x: number;
  y: number;
}

export class Input {
  keys = new Set<string>();
  mouseX = 0;
  mouseY = 0;
  hasMousePosition = false;
  mouseDown = false;
  clicked = false;
  clickX = 0;
  clickY = 0;
  isTouch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true;
  /** Virtual left thumbstick (movement); origin is wherever the touch started. */
  moveStick: Stick | null = null;
  /** Virtual right thumbstick (aim + fire while held). */
  aimStick: Stick | null = null;
  private pressedOnce = new Set<string>();
  private touchTaps = new Map<number, Axis>();

  constructor(target: HTMLElement) {
    window.addEventListener("keydown", (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target instanceof HTMLElement && (
        e.target.isContentEditable || e.target.closest("input, textarea, select, button, a[href]")
      )) return;
      if (!e.repeat) this.pressedOnce.add(e.code);
      this.keys.add(e.code);
      if (SCROLL_KEYS.includes(e.code)) e.preventDefault();
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    const reset = (): void => {
      this.keys.clear();
      this.pressedOnce.clear();
      this.mouseDown = false;
      this.clicked = false;
      this.moveStick = null;
      this.aimStick = null;
      this.touchTaps.clear();
    };
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) reset();
    });

    const position = (e: PointerEvent): Axis => {
      const bounds = target.getBoundingClientRect();
      return { x: e.clientX - bounds.left, y: e.clientY - bounds.top };
    };
    const pointMouse = ({ x, y }: Axis): void => {
      this.isTouch = false;
      this.hasMousePosition = true;
      this.mouseX = x;
      this.mouseY = y;
    };
    const click = ({ x, y }: Axis): void => {
      this.clicked = true;
      this.clickX = x;
      this.clickY = y;
    };
    const moved = (origin: Axis, point: Axis): boolean =>
      Math.hypot(point.x - origin.x, point.y - origin.y) >= STICK_RADIUS * STICK_DEADZONE;

    target.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const point = position(e);
      if (e.pointerType !== "touch") {
        pointMouse(point);
        this.mouseDown = true;
        click(point);
        return;
      }
      this.isTouch = true;
      this.mouseDown = false;
      const { x, y } = point;
      const stick: Stick = { id: e.pointerId, ox: x, oy: y, x, y };
      if (x < target.clientWidth / 2) this.moveStick ??= stick;
      else this.aimStick ??= stick;
      this.touchTaps.set(e.pointerId, point);
      target.setPointerCapture(e.pointerId);
    });
    target.addEventListener("pointermove", (e) => {
      const point = position(e);
      if (e.pointerType !== "touch") {
        if (!this.moveStick && !this.aimStick) pointMouse(point);
        if (!(e.buttons & 1)) this.mouseDown = false;
        return;
      }
      const tap = this.touchTaps.get(e.pointerId);
      if (tap && moved(tap, point)) this.touchTaps.delete(e.pointerId);
      for (const stick of [this.moveStick, this.aimStick]) {
        if (stick && stick.id === e.pointerId) {
          stick.x = point.x;
          stick.y = point.y;
        }
      }
    });
    const releaseTouch = (e: PointerEvent): void => {
      if (this.moveStick?.id === e.pointerId) this.moveStick = null;
      if (this.aimStick?.id === e.pointerId) this.aimStick = null;
      this.touchTaps.delete(e.pointerId);
    };
    window.addEventListener("pointerup", (e) => {
      if (e.pointerType !== "touch") {
        if (e.button === 0 || !(e.buttons & 1)) this.mouseDown = false;
        return;
      }
      const tap = this.touchTaps.get(e.pointerId);
      const point = position(e);
      if (tap && !moved(tap, point)) click(point);
      releaseTouch(e);
    });
    window.addEventListener("pointercancel", (e) => {
      if (e.pointerType === "touch") releaseTouch(e);
      else this.mouseDown = false;
    });
    target.addEventListener("lostpointercapture", releaseTouch);
    target.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  private axis(s: Stick | null): Axis | null {
    if (!s) return null;
    let dx = (s.x - s.ox) / STICK_RADIUS;
    let dy = (s.y - s.oy) / STICK_RADIUS;
    const len = Math.hypot(dx, dy);
    if (len < STICK_DEADZONE) return null;
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    return { x: dx, y: dy };
  }

  /** Movement vector from the left thumbstick, or null when idle. */
  get moveAxis(): Axis | null {
    return this.axis(this.moveStick);
  }

  /** Aim vector from the right thumbstick, or null when idle. Firing is implied while active. */
  get aimAxis(): Axis | null {
    return this.axis(this.aimStick);
  }

  down(code: string): boolean {
    return this.keys.has(code);
  }

  /** True only on the frame the key first went down. */
  pressed(code: string): boolean {
    return this.pressedOnce.has(code);
  }

  endFrame(): void {
    this.pressedOnce.clear();
    this.clicked = false;
  }
}
