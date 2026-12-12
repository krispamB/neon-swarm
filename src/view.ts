import { WebGLRenderer } from "three";
import { Arena } from "./arena";
import type { Game } from "./game";

export class View {
  readonly renderer: WebGLRenderer;
  private arena: Arena;
  private scale = 1;
  private elapsed = 0;
  private frames = 0;

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext("webgl2", { alpha: false, antialias: true });
    if (!context) throw new Error("WebGL 2 unavailable");
    this.renderer = new WebGLRenderer({ canvas, context });
    this.arena = new Arena(this.renderer);
  }

  resize(w: number, h: number): void {
    // Bound fragment cost on Retina and 4K displays.
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5, Math.sqrt(2400000 / (w * h))) * this.scale);
    this.renderer.setSize(w, h);
  }

  adapt(dt: number, w: number, h: number): void {
    // Adapt only the 3D buffer. The HUD and crosshair stay at display resolution.
    this.elapsed += dt;
    this.frames++;
    if (this.elapsed >= 2) {
      const fps = this.frames / this.elapsed;
      let next = this.scale;
      if (fps < 39) next = Math.max(0.6, this.scale - 0.2);
      if (fps > 56) next = Math.min(1, this.scale + 0.1);
      if (next !== this.scale) {
        this.scale = next;
        this.resize(w, h);
      }
      this.frames = 0;
      this.elapsed = 0;
    }
  }

  render(game: Game, dt: number): void {
    if (game.state === "playing" && !game.paused) this.adapt(dt, game.w, game.h);
    this.arena.render(game);
  }
}
