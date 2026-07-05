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

  constructor(target: HTMLElement) {
    window.addEventListener("keydown", (e) => {
      if (!e.repeat) this.pressedOnce.add(e.code);
      this.keys.add(e.code);
      if (SCROLL_KEYS.includes(e.code)) e.preventDefault();
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.mouseDown = false;
      this.moveStick = null;
      this.aimStick = null;
    });
    target.addEventListener("mousemove", (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    });
    target.addEventListener("mousedown", (e) => {
      if (e.button === 0) {
        this.mouseDown = true;
        this.clicked = true;
        this.clickX = e.clientX;
        this.clickY = e.clientY;
      }
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) this.mouseDown = false;
    });
    target.addEventListener("contextmenu", (e) => e.preventDefault());

    // preventDefault on touchstart also suppresses the synthetic mouse events,
    // so touch and mouse handling never double-fire.
    target.addEventListener(
      "touchstart",
      (e) => {
        e.preventDefault();
        this.isTouch = true;
        for (const t of Array.from(e.changedTouches)) {
          this.clicked = true;
          this.clickX = t.clientX;
          this.clickY = t.clientY;
          const stick: Stick = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY };
          if (t.clientX < window.innerWidth / 2) {
            if (!this.moveStick) this.moveStick = stick;
            else if (!this.aimStick) this.aimStick = stick;
          } else {
            if (!this.aimStick) this.aimStick = stick;
            else if (!this.moveStick) this.moveStick = stick;
          }
        }
      },
      { passive: false },
    );
    target.addEventListener(
      "touchmove",
      (e) => {
        e.preventDefault();
        for (const t of Array.from(e.changedTouches)) {
          for (const s of [this.moveStick, this.aimStick]) {
            if (s && s.id === t.identifier) {
              s.x = t.clientX;
              s.y = t.clientY;
            }
          }
        }
      },
      { passive: false },
    );
    const release = (e: TouchEvent): void => {
      for (const t of Array.from(e.changedTouches)) {
        if (this.moveStick?.id === t.identifier) this.moveStick = null;
        if (this.aimStick?.id === t.identifier) this.aimStick = null;
      }
    };
    target.addEventListener("touchend", release);
    target.addEventListener("touchcancel", release);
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
