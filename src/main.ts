import { ready } from "./account";
import { Game } from "./game";
import type { Campaign } from "./campaign";
import type { View } from "./view";

const element = (id: string) => document.getElementById(id)!;
const canvas = element("game") as HTMLCanvasElement;
const space = element("space") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const game = new Game(canvas, innerWidth, innerHeight);
(window as unknown as { __game: Game }).__game = game;

const menu = element("menu");
const pause = element("pause");
const header = document.querySelector("header")!;
const flat = element("flat");
const depth = element("depth");
const sound = element("sound");
const fullscreen = element("fullscreen");
let view: View | undefined;
let campaign: Campaign | undefined;
let loading = false;
let dpr = 1;
let useDepth = false;
let noticeTimer: number;
let needsRedraw = true;

function notify(message: string): void {
  const notice = element("notice");
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => notice.hidden = true, 4000);
}

function resize(): void {
  needsRedraw = true;
  dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  canvas.style.width = innerWidth + "px";
  canvas.style.height = innerHeight + "px";
  game.resize(innerWidth, innerHeight);
  if (campaign) campaign.resize();
  else if (useDepth) view?.resize(innerWidth, innerHeight);
}
window.addEventListener("resize", resize);
window.visualViewport?.addEventListener("resize", resize);
resize();

function fallback(showNotice = true): void {
  useDepth = false;
  depth.setAttribute("aria-pressed", "false");
  flat.setAttribute("aria-pressed", "true");
  if (showNotice) notify("3D unavailable on this device. Using 2D.");
}
space.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  campaign?.exit();
  game.autoPause();
  fallback();
});

async function selectMode(enabled: boolean, remember = true): Promise<void> {
  useDepth = enabled;
  depth.setAttribute("aria-pressed", String(enabled));
  flat.setAttribute("aria-pressed", String(!enabled));
  if (enabled) {
    try {
      if (!view) {
        const { View } = await import("./view");
        if (!useDepth) return;
        view ??= new View(space);
      }
      view.resize(innerWidth, innerHeight);
    } catch (error) {
      console.warn("3D initialization failed", error);
      fallback(remember);
      return;
    }
  }
  if (remember) localStorage.setItem("neon-view", enabled ? "3d" : "2d");
}
const saved = localStorage.getItem("neon-view");
const desktop = !matchMedia("(pointer: coarse)").matches;
void selectMode(desktop || saved === "3d", false);

function bind(button: HTMLElement, action: () => void): void {
  button.onclick = () => {
    button.blur();
    action();
  };
}
async function campaignStart() {
  if (loading || campaign) return;
  loading = true;
  const button = element("story") as HTMLButtonElement;
  button.disabled = true;
  const label = button.innerHTML;
  button.textContent = "Connecting…";
  try {
    const [{ Campaign }, { View }] = await Promise.all([import("./campaign"),import("./view"),ready]);
    view ??= new View(space);
    if (game.state !== "menu") return;
    campaign = new Campaign(view, game.audio.muted, muted => {
      if (muted !== game.audio.muted) game.audio.toggleMute();
      campaign = undefined;
      previousState = "";
      resize();
    });
    menu.hidden = header.hidden = canvas.hidden = true;
    space.hidden = false;
  } catch (err) {
    console.error(err);
    notify("Campaign requires WebGL 2. Try enabling hardware acceleration.");
  } finally {
    button.innerHTML = label;
    button.disabled = false;
    loading = false;
  }
}
bind(element("story"), () => void campaignStart());
bind(flat, () => void selectMode(false));
bind(depth, () => void selectMode(true));
bind(element("start"), () => game.start());
bind(element("scores"), () => game.enterHighscores());
bind(element("resume"), () => game.setPaused(false));
bind(element("restart"), () => game.start());
bind(element("exit"), () => game.returnToMenu());
bind(sound, () => game.audio.toggleMute());

async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    notify("Fullscreen is unavailable in this browser.");
  }
}
fullscreen.hidden = !document.fullscreenEnabled;
bind(fullscreen, toggleFullscreen);
window.addEventListener("keydown", (e) => {
  if (!document.querySelector("dialog[open]") && e.code === "KeyF" && !e.repeat && !e.ctrlKey && !e.metaKey &&
      game.state !== "entry" && document.fullscreenEnabled) void toggleFullscreen();
});
const unlock = () => game.audio.unlock();
window.addEventListener("pointerdown", unlock);
window.addEventListener("keydown", unlock);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) game.autoPause();
});

const sparks = element("sparks");
for (let i = 0; i < 48; i++) {
  const spark = document.createElement("i");
  spark.style.left = Math.random() * 100 + "%";
  spark.style.top = 45 + Math.random() * 62 + "%";
  spark.style.animationDelay = -Math.random() * 7 + "s";
  sparks.append(spark);
}
menu.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  menu.style.setProperty("--x", (0.5 - e.clientX / innerWidth) * 16 + "px");
  menu.style.setProperty("--y", (0.5 - e.clientY / innerHeight) * 12 + "px");
});

let last = performance.now();
let previousState = "";
function frame(now: number): void {
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;
  if ((element("account") as HTMLDialogElement).open) {
    game.input.endFrame();
    requestAnimationFrame(frame);
    return;
  }
  if (campaign) {
    campaign.frame(elapsed);
    game.input.endFrame();
    requestAnimationFrame(frame);
    return;
  }
  if (desktop && game.state === "menu" && (game.input.pressed("Enter") || game.input.pressed("Space"))) {
    void campaignStart();
    game.input.endFrame();
  }
  // Keep fast projectiles from skipping targets on slow displays.
  const steps = game.state === "playing" && !game.paused ? Math.max(1, Math.ceil(elapsed * 60 - 0.01)) : 1;
  for (let step = 0; step < steps; step++) {
    game.update(elapsed / steps);
    game.input.endFrame();
  }
  const state = [game.state, game.paused, useDepth && !!view, game.audio.muted].join();
  if (previousState !== state) {
    previousState = state;
    needsRedraw = true;
    menu.hidden = game.state !== "menu";
    pause.hidden = !game.paused;
    header.hidden = menu.hidden && pause.hidden;
    canvas.hidden = !menu.hidden;
    space.hidden = !menu.hidden || !useDepth || !view;
    element("best").textContent = String(game.best).padStart(7, "0");
    sound.classList.toggle("muted", game.audio.muted);
    sound.setAttribute("aria-label", game.audio.muted ? "Enable sound" : "Mute sound");
    sound.title = (game.audio.muted ? "Enable" : "Mute") + " sound (M)";
  }
  if (menu.hidden && (!game.paused || needsRedraw)) {
    needsRedraw = false;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (useDepth && view) {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      view.render(game, elapsed);
    } else {
      game.renderFlat(ctx);
    }
    game.renderOverlay(ctx);
    ctx.restore();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
