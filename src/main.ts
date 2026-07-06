import { Game } from "./game";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const ctx = canvas.getContext("2d", { alpha: false })!;

const game = new Game(canvas, window.innerWidth, window.innerHeight);
// exposed for debugging in the browser console
(window as unknown as { __game: Game }).__game = game;
let dpr = 1;

function resize(): void {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  game.resize(w, h);
}
window.addEventListener("resize", resize);
// iOS Safari resizes the visual viewport (not the window) when its toolbar collapses
window.visualViewport?.addEventListener("resize", resize);
resize();

// AudioContext can only start inside a real user-gesture handler
const unlock = (): void => game.audio.unlock();
window.addEventListener("pointerdown", unlock);
window.addEventListener("keydown", unlock);
window.addEventListener("touchend", unlock);

// auto-pause mid-run when the tab is hidden (switched away or minimized) —
// rAF stops in background tabs but the WebAudio music would keep playing
document.addEventListener("visibilitychange", () => {
  if (document.hidden) game.autoPause();
});

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(1 / 30, (now - last) / 1000);
  last = now;
  game.update(dt);
  ctx.save();
  ctx.scale(dpr, dpr);
  game.render(ctx);
  ctx.restore();
  game.input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
