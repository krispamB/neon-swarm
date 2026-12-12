import { Input, STICK_RADIUS } from "./input";
import type { Stick } from "./input";
import { AudioSys } from "./audio";
import { Particles, glowSprite } from "./particles";
import { WarpGrid } from "./grid";
import { Player } from "./player";
import { makeEnemy, renderEnemy, updateEnemy } from "./entities";
import type { Bullet, Enemy, EnemyKind } from "./entities";
import { choose, clamp, dist2, PALETTE, rand, randInt, TAU } from "./util";
import { fetchScores, qualifies, submitScore, TOP_N } from "./scores";
import type { ScoreEntry, SubmitResult } from "./scores";

type State = "menu" | "playing" | "gameover" | "entry" | "celebrate" | "highscores";

interface Powerup {
  x: number;
  y: number;
  kind: "triple" | "life";
  t: number;
  life: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const BEST_KEY = "neon-swarm-best";
const MULT_WINDOW = 4;
const AMBIENT_COLORS = [PALETTE.player, PALETTE.chaser, PALETTE.splitter, PALETTE.weaver, PALETTE.wander];
const GOLD_COLORS = [PALETTE.bulletGlow, "#fff7c2", PALETTE.splitter, "#ffffff"];

// name-entry letter grid: 26 letters + DEL + OK = 28 cells, 7 × 4
const ENTRY_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const ENTRY_COLS = 7;
const ENTRY_ROWS = 4;
const ENTRY_DEL = 26;
const ENTRY_OK = 27;
const ENTRY_CELLS = 28;

const RANK_COLORS = [PALETTE.bulletGlow, "#c9d4ff", "#ff9d5c"] as const;

function rankColor(index: number): string {
  return RANK_COLORS[index] ?? PALETTE.text;
}

export class Game {
  input: Input;
  audio = new AudioSys();
  particles = new Particles();
  grid: WarpGrid;
  player = new Player();

  state: State = "menu";
  w: number;
  h: number;

  bullets: Bullet[] = [];
  enemies: Enemy[] = [];
  powerups: Powerup[] = [];

  private sentinel: Enemy | null = null;
  private sentinelHealth = 0;
  private salvoTimer = 0;
  private plasma: Bullet[] = [];

  score = 0;
  best = 0;
  mult = 1;
  multTimer = 0;
  lives = 3;
  wave = 0;
  waveBudget = 0;
  spawnTimer = 0;
  intermission = 0;
  banner = 0;

  trauma = 0;
  timeScale = 1;
  slowmo = 0;
  paused = false;
  gameOverT = 0;
  newBest = false;
  ambientT = 0;
  time = 0;

  // leaderboard state
  scores: ScoreEntry[] = [];
  qualified = false;
  entryName = "";
  entrySel = 0;
  celebrateT = 0;
  hsT = 0;
  submitting = false;
  submitted: SubmitResult | null = null;
  highlightId: number | null = null;

  private vignette: HTMLCanvasElement | null = null;
  private vignetteW = 0;
  private vignetteH = 0;

  constructor(canvas: HTMLCanvasElement, w: number, h: number) {
    this.input = new Input(canvas);
    this.w = w;
    this.h = h;
    this.grid = new WarpGrid(w, h);
    this.best = Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
    void this.refreshScores();
  }

  resize(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    // Preserve relative positions when the phone rotates or fullscreen changes.
    for (const item of [this.player, ...this.enemies, ...this.bullets, ...this.plasma, ...this.powerups]) {
      item.x *= w / Math.max(1, this.w);
      item.y *= h / Math.max(1, this.h);
    }
    this.w = w;
    this.h = h;
    this.grid.resize(w, h);
  }

  /** UI scale for small screens: 1 on desktop, shrinks on phones. */
  private us(): number {
    return clamp(Math.min(this.w / 640, this.h / 720), 0.55, 1);
  }

  private async refreshScores(): Promise<void> {
    const scores = await fetchScores();
    if (scores.length > 0 || this.scores.length === 0) this.scores = scores;
  }

  start(): void {
    this.state = "playing";
    this.slowmo = this.trauma = 0;
    this.timeScale = 1;
    this.particles = new Particles();
    this.sentinel = null;
    this.plasma.length = 0;
    this.score = 0;
    this.mult = 1;
    this.multTimer = 0;
    this.lives = 3;
    this.wave = 0;
    this.waveBudget = 0;
    this.spawnTimer = 0;
    this.intermission = 1.2;
    this.banner = 0;
    this.bullets = [];
    this.enemies = [];
    this.powerups = [];
    this.paused = false;
    this.newBest = false;
    this.qualified = false;
    this.submitted = null;
    this.highlightId = null;
    this.player.reset(this.w / 2, this.h / 2);
    this.audio.startMusic();
  }

  // ---------------------------------------------------------------- update

  update(dt: number): void {
    if (!this.paused) this.time += dt;
    if (this.input.pressed("KeyM")) this.audio.toggleMute();
    this.trauma = Math.max(0, this.trauma - dt * 1.6);

    switch (this.state) {
      case "menu":
        this.updateMenu();
        break;
      case "playing":
        this.updatePlaying(dt);
        break;
      case "gameover":
        this.updateGameOver(dt);
        break;
      case "entry":
        this.updateEntry(dt);
        break;
      case "celebrate":
        this.updateCelebrate(dt);
        break;
      case "highscores":
        this.updateHighscores(dt);
        break;
    }
  }

  private ambient(dt: number, min = 0.5, max = 1.4): void {
    this.ambientT -= dt;
    if (this.ambientT <= 0) {
      this.ambientT = rand(min, max);
      const x = rand(this.w);
      const y = rand(this.h);
      this.particles.burst(x, y, choose(AMBIENT_COLORS), { count: 10, speed: 150, life: 1.2 });
      this.grid.shock(x, y, 160, 120);
    }
  }

  private pointIn(x: number, y: number, r: Rect): boolean {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  private updateMenu(): void {
    if (this.input.pressed("KeyH")) this.enterHighscores();
    else if (this.input.pressed("Space") || this.input.pressed("Enter")) this.start();
  }

  returnToMenu(): void {
    this.audio.stopMusic();
    this.paused = false;
    this.state = "menu";
    this.bullets = [];
    this.enemies = [];
    this.powerups = [];
  }

  private updateGameOver(dt: number): void {
    this.gameOverT += dt;
    this.grid.update(dt);
    this.particles.update(dt);
    if (this.qualified) {
      const skip =
        this.gameOverT > 0.6 &&
        (this.input.clicked || this.input.pressed("Space") || this.input.pressed("Enter"));
      if (this.gameOverT > 1.6 || skip) this.startEntry();
      return;
    }
    if (this.input.pressed("KeyH")) {
      this.enterHighscores();
      return;
    }
    if (this.gameOverT > 1 && this.input.clicked) {
      if (this.pointIn(this.input.clickX, this.input.clickY, this.gameOverHsRect())) this.enterHighscores();
      else this.start();
      return;
    }
    if (this.gameOverT > 1 && (this.input.pressed("Space") || this.input.pressed("Enter"))) {
      this.start();
    }
    if (this.input.pressed("Escape")) this.state = "menu";
  }

  setPaused(p: boolean): void {
    if (this.paused === p) return;
    this.paused = p;
    if (p) this.audio.stopMusic();
    else this.audio.startMusic();
  }

  /** Called when the tab is hidden — only meaningful mid-run. */
  autoPause(): void {
    if (this.state === "playing") this.setPaused(true);
  }

  private updatePlaying(dt: number): void {
    const wasPaused = this.paused;
    if (
      this.input.pressed("KeyR") ||
      (this.input.clicked && this.pointIn(this.input.clickX, this.input.clickY, this.restartRect()))
    ) {
      this.start();
      return;
    }
    if (this.input.pressed("KeyP") || this.input.pressed("Escape")) {
      this.setPaused(!this.paused);
    } else if (this.input.clicked && this.pointIn(this.input.clickX, this.input.clickY, this.pauseRect())) {
      this.setPaused(!this.paused);
    } else if (this.paused && this.input.clicked) {
      this.setPaused(false);
    }
    // swallow the toggle frame so the resuming click/tap doesn't also fire a shot
    if (this.paused || wasPaused) return;

    // slow motion eases in on player death, then back out
    this.slowmo = Math.max(0, this.slowmo - dt);
    const target = this.slowmo > 0 ? 0.25 : 1;
    this.timeScale += (target - this.timeScale) * Math.min(1, dt * 10);
    const sdt = dt * this.timeScale;

    this.grid.update(sdt);
    this.particles.update(sdt);

    const p = this.player;
    p.update(sdt, this.input, this.w, this.h, this.particles);

    // firing — mouse, spacebar, or the right thumbstick being deflected
    const firing = this.input.mouseDown || this.input.down("Space") || this.input.aimAxis !== null;
    if (firing && p.fireCd <= 0) {
      p.fireCd = 0.11;
      const spread = p.overdrive > 0 ? [-0.17, 0, 0.17] : [0];
      for (const off of spread) {
        const a = p.aim + off + rand(-0.025, 0.025);
        this.bullets.push({
          x: p.x + Math.cos(a) * 16,
          y: p.y + Math.sin(a) * 16,
          vx: Math.cos(a) * 950,
          vy: Math.sin(a) * 950,
          life: 1.2,
        });
      }
      this.audio.shoot();
      this.particles.burst(p.x + Math.cos(p.aim) * 18, p.y + Math.sin(p.aim) * 18, PALETTE.bulletGlow, {
        count: 2,
        speed: 120,
        life: 0.15,
        size: 1.6,
      });
    }

    // bullets
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]!;
      b.x += b.vx * sdt;
      b.y += b.vy * sdt;
      b.life -= sdt;
      this.grid.pull(b.x, b.y, 42, 12);
      if (b.life <= 0 || b.x < -30 || b.x > this.w + 30 || b.y < -30 || b.y > this.h + 30) {
        this.bullets.splice(i, 1);
      }
    }

    // waves
    if (this.intermission > 0) {
      this.intermission -= sdt;
      if (this.intermission <= 0) this.nextWave();
    } else if (this.waveBudget > 0) {
      this.spawnTimer -= sdt;
      if (this.spawnTimer <= 0 && this.enemies.length < 42) {
        this.spawnTimer = Math.max(0.5, 1.8 - this.wave * 0.08);
        const burst = Math.min(this.waveBudget, randInt(1, Math.min(4, 1 + Math.ceil(this.wave / 2))));
        for (let i = 0; i < burst; i++) this.spawnEnemy();
      }
    } else if (this.enemies.length === 0) {
      this.score += this.wave * 150;
      this.intermission = 2.0;
    }
    this.banner = Math.max(0, this.banner - sdt);

    // enemies
    for (const e of this.enemies) updateEnemy(e, sdt, p.x, p.y, this.w, this.h, this.wave);

    this.updateSentinel(sdt);
    if (this.state !== "playing") return;

    // bullets vs enemies
    outer: for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]!;
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j]!;
        if (e.spawnT > 0) continue;
        const rr = e.r + 5;
        if (dist2(b.x, b.y, e.x, e.y) < rr * rr) {
          this.bullets.splice(i, 1);
          e.hp--;
          e.vx += b.vx * 0.05;
          e.vy += b.vy * 0.05;
          if (e.hp <= 0) {
            this.killEnemy(j);
          } else {
            this.particles.burst(b.x, b.y, e.color, { count: 6, speed: 200, life: 0.35, size: 1.8 });
            this.grid.shock(b.x, b.y, 60, 90);
          }
          continue outer;
        }
      }
    }

    // player vs enemies
    if (p.invuln <= 0) {
      for (const e of this.enemies) {
        if (e.spawnT > 0) continue;
        const rr = e.r + p.r - 4;
        if (dist2(p.x, p.y, e.x, e.y) < rr * rr) {
          this.playerDeath();
          break;
        }
      }
    }

    // powerups
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const u = this.powerups[i]!;
      u.t += sdt;
      u.life -= sdt;
      if (u.life <= 0) {
        this.powerups.splice(i, 1);
        continue;
      }
      if (dist2(p.x, p.y, u.x, u.y) < 26 * 26) {
        if (u.kind === "triple") p.overdrive = 8;
        else this.lives = Math.min(5, this.lives + 1);
        this.audio.powerup();
        this.particles.burst(u.x, u.y, u.kind === "triple" ? PALETTE.bulletGlow : PALETTE.life, {
          count: 22,
          speed: 260,
          life: 0.7,
        });
        this.powerups.splice(i, 1);
      }
    }

    // multiplier decays once the kill window lapses
    this.multTimer -= sdt;
    if (this.multTimer <= 0) this.mult = Math.max(1, this.mult - 1.4 * sdt);
  }

  // -------------------------------------------------- high-score flow

  private async checkQualified(): Promise<void> {
    const score = this.score;
    const scores = await fetchScores();
    if (scores.length > 0 || this.scores.length === 0) this.scores = scores;
    if (this.state === "gameover" && this.score === score) {
      this.qualified = qualifies(score, scores);
    }
  }

  private startEntry(): void {
    this.state = "entry";
    this.entryName = "";
    this.entrySel = 0;
    this.audio.powerup();
  }

  private updateEntry(dt: number): void {
    this.grid.update(dt);
    this.particles.update(dt);
    this.ambient(dt, 1.0, 2.2);

    // direct typing (arrows navigate the grid; letters type straight in)
    for (let i = 0; i < ENTRY_CHARS.length; i++) {
      if (this.input.pressed(`Key${ENTRY_CHARS[i]}`)) {
        this.entryActivate(i);
        this.entrySel = i;
      }
    }
    if (this.input.pressed("Backspace")) this.entryActivate(ENTRY_DEL);
    if (this.input.pressed("Enter")) this.entryActivate(ENTRY_OK);
    if (this.input.pressed("ArrowLeft")) this.entrySel = (this.entrySel + ENTRY_CELLS - 1) % ENTRY_CELLS;
    if (this.input.pressed("ArrowRight")) this.entrySel = (this.entrySel + 1) % ENTRY_CELLS;
    if (this.input.pressed("ArrowUp")) this.entrySel = (this.entrySel + ENTRY_CELLS - ENTRY_COLS) % ENTRY_CELLS;
    if (this.input.pressed("ArrowDown")) this.entrySel = (this.entrySel + ENTRY_COLS) % ENTRY_CELLS;
    if (this.input.pressed("Space")) this.entryActivate(this.entrySel);

    // bail out without saving — score wasn't good enough
    if (this.input.pressed("Escape")) {
      this.start();
      return;
    }
    if (this.input.clicked && this.pointIn(this.input.clickX, this.input.clickY, this.entryRestartRect())) {
      this.start();
      return;
    }

    if (this.input.clicked) {
      const { cols, cell, gx, gy } = this.entryLayout();
      const cx = Math.floor((this.input.clickX - gx) / cell);
      const cy = Math.floor((this.input.clickY - gy) / cell);
      if (cx >= 0 && cx < cols && cy >= 0 && cy < ENTRY_ROWS) {
        const i = cy * cols + cx;
        if (i < ENTRY_CELLS) {
          this.entrySel = i;
          this.entryActivate(i);
        }
      }
    }
  }

  private entryActivate(i: number): void {
    if (i < ENTRY_DEL) {
      if (this.entryName.length < 3) {
        this.entryName += ENTRY_CHARS[i];
        this.audio.tick();
        if (this.entryName.length === 3) this.entrySel = ENTRY_OK;
      }
    } else if (i === ENTRY_DEL) {
      if (this.entryName.length > 0) {
        this.entryName = this.entryName.slice(0, -1);
        this.audio.tick();
      }
    } else if (this.entryName.length > 0) {
      this.submitEntry();
    }
  }

  private submitEntry(): void {
    this.submitting = true;
    this.submitted = null;
    this.state = "celebrate";
    this.celebrateT = 0;
    this.ambientT = 0;
    void submitScore(this.entryName, this.score, this.wave).then((res) => {
      this.submitting = false;
      this.submitted = res;
      this.highlightId = res.id;
      if (res.scores.length > 0) this.scores = res.scores;
      if (res.rank === 1) this.audio.champion();
      else if (res.rank !== null) this.audio.fanfare();
    });
  }

  private updateCelebrate(dt: number): void {
    this.grid.update(dt);
    this.particles.update(dt);
    this.celebrateT += dt;

    // fireworks — relentless and golden for the champion, festive otherwise
    const champ = this.submitted?.rank === 1;
    this.ambientT -= dt;
    if (this.ambientT <= 0 && this.submitted) {
      this.ambientT = champ ? rand(0.1, 0.25) : rand(0.25, 0.5);
      const x = rand(this.w);
      const y = rand(this.h * 0.75);
      this.particles.burst(x, y, choose(champ ? GOLD_COLORS : AMBIENT_COLORS), {
        count: champ ? 40 : 24,
        speed: 380,
        life: 1.1,
      });
      this.grid.shock(x, y, 220, 220);
      if (champ) this.trauma = Math.min(0.35, this.trauma + 0.1);
    }

    const advance =
      this.input.clicked || this.input.pressed("Space") || this.input.pressed("Enter");
    if (!this.submitting && this.celebrateT > 1.2 && advance) {
      this.enterHighscores();
    }
  }

  enterHighscores(): void {
    this.state = "highscores";
    this.hsT = 0;
    void this.refreshScores();
  }

  private updateHighscores(dt: number): void {
    this.grid.update(dt);
    this.particles.update(dt);
    this.ambient(dt, 0.8, 1.8);
    this.hsT += dt;
    const leave =
      this.input.clicked ||
      this.input.pressed("Space") ||
      this.input.pressed("Enter") ||
      this.input.pressed("Escape");
    if (this.hsT > 0.5 && leave) {
      this.state = "menu";
      this.highlightId = null;
      this.submitted = null;
      this.qualified = false;
    }
  }

  private nextWave(): void {
    this.wave++;
    this.waveBudget = Math.min(72, 5 + this.wave * 4);
    if (this.wave % 3 === 0) {
      this.waveBudget = Math.min(12, this.wave + 1);
      const boss = makeEnemy("sentinel", this.w / 2, Math.max(90, this.h * 0.2));
      boss.hp += (this.wave - 3) * 3;
      this.sentinel = boss;
      this.sentinelHealth = boss.hp;
      this.enemies.push(boss);
      this.salvoTimer = 1.5;
    }
    this.spawnTimer = 0.4;
    this.banner = 2;
    this.audio.wave();
  }

  private updateSentinel(dt: number): void {
    const boss = this.sentinel;
    if (!boss || boss.spawnT > 0) return;
    this.salvoTimer -= dt;
    if (this.salvoTimer <= 0) {
      const enraged = boss.hp <= this.sentinelHealth / 2;
      this.salvoTimer = enraged ? 1.65 : 2.3;
      const count = enraged ? 12 : 8;
      for (let i = 0; i < count; i++) {
        const a = boss.angle + i * TAU / count;
        this.plasma.push({
          x: boss.x, y: boss.y, vx: Math.cos(a) * 175, vy: Math.sin(a) * 175, life: 6,
        });
      }
      this.audio.salvo();
      this.grid.shock(boss.x, boss.y, 220, 320);
    }
    for (let i = this.plasma.length - 1; i >= 0; i--) {
      const shot = this.plasma[i]!;
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      shot.life -= dt;
      if (shot.life <= 0 || shot.x < 0 || shot.x > this.w || shot.y < 0 || shot.y > this.h) {
        this.plasma.splice(i, 1);
      } else if (this.player.invuln <= 0 && dist2(shot.x, shot.y, this.player.x, this.player.y) < 15 ** 2) {
        this.playerDeath();
        return;
      }
    }
  }

  private spawnEnemy(): void {
    const table: Array<[EnemyKind, number]> = [
      ["wander", 3],
      ["chaser", 3 + this.wave * 0.4],
    ];
    if (this.wave >= 3) table.push(["weaver", 1.5 + this.wave * 0.3]);
    if (this.wave >= 4) table.push(["splitter", 1 + this.wave * 0.25]);
    if (this.wave >= 6) table.push(["hunter", 0.5 + this.wave * 0.3]);
    let total = 0;
    for (const [, weight] of table) total += weight;
    let pick = rand(total);
    let kind: EnemyKind = "wander";
    for (const [k, weight] of table) {
      pick -= weight;
      if (pick <= 0) {
        kind = k;
        break;
      }
    }
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 24; tries++) {
      x = rand(60, this.w - 60);
      y = rand(60, this.h - 60);
      if (dist2(x, y, this.player.x, this.player.y) > 240 * 240) break;
    }
    this.enemies.push(makeEnemy(kind, x, y));
    this.waveBudget--;
  }

  private killEnemy(index: number): void {
    const e = this.enemies[index]!;
    this.enemies.splice(index, 1);
    this.score += Math.round(e.score * this.mult);
    this.mult = Math.min(10, this.mult + 0.1);
    this.multTimer = MULT_WINDOW;
    this.trauma = Math.min(1, this.trauma + 0.16);
    this.particles.burst(e.x, e.y, e.color, { count: 26, speed: 400, life: 0.9 });
    this.grid.shock(e.x, e.y, 150, 260);
    this.audio.kill();
    if (e === this.sentinel) {
      this.sentinel = null;
      this.plasma.length = 0;
      this.trauma = 0.8;
      this.grid.shock(e.x, e.y, 500, 1200);
      this.particles.burst(e.x, e.y, e.color, { count: 130, speed: 680, life: 1.5, size: 4 });
      this.audio.fanfare();
      this.powerups.push({ x: e.x, y: e.y, kind: "triple", t: 0, life: 9 });
    }
    if (e.kind === "splitter") {
      for (let i = 0; i < 3; i++) {
        const m = makeEnemy("mini", e.x + rand(-14, 14), e.y + rand(-14, 14));
        const a = rand(TAU);
        m.vx = Math.cos(a) * 240;
        m.vy = Math.sin(a) * 240;
        this.enemies.push(m);
      }
    }
    if (this.powerups.length < 2 && Math.random() < 0.07) {
      this.powerups.push({
        x: e.x,
        y: e.y,
        kind: Math.random() < 0.78 ? "triple" : "life",
        t: 0,
        life: 9,
      });
    }
  }

  private playerDeath(): void {
    const p = this.player;
    this.plasma.length = 0;
    this.lives--;
    this.audio.playerHit();
    this.trauma = 1;
    this.slowmo = 0.55;
    this.mult = 1;
    this.multTimer = 0;
    this.particles.burst(p.x, p.y, PALETTE.player, { count: 90, speed: 640, life: 1.4, size: 3 });
    this.particles.burst(p.x, p.y, "#ffffff", { count: 30, speed: 900, life: 0.5, size: 2 });
    this.grid.shock(p.x, p.y, 460, 1000);
    // death shockwave vaporizes nearby enemies (no score) and shoves the rest
    for (let j = this.enemies.length - 1; j >= 0; j--) {
      const e = this.enemies[j]!;
      const d2 = dist2(p.x, p.y, e.x, e.y);
      if (e === this.sentinel) continue;
      if (d2 < 320 * 320) {
        this.particles.burst(e.x, e.y, e.color, { count: 12, speed: 300, life: 0.6 });
        this.enemies.splice(j, 1);
      } else {
        const d = Math.sqrt(d2);
        e.vx += ((e.x - p.x) / d) * 400;
        e.vy += ((e.y - p.y) / d) * 400;
      }
    }
    this.bullets = [];
    if (this.lives < 0) {
      this.state = "gameover";
      this.gameOverT = 0;
      this.audio.stopMusic();
      this.audio.gameOver();
      this.newBest = this.score > this.best;
      if (this.newBest) {
        this.best = this.score;
        localStorage.setItem(BEST_KEY, String(this.best));
      }
      this.qualified = false;
      this.submitted = null;
      this.highlightId = null;
      void this.checkQualified();
      for (const e of this.enemies) {
        this.particles.burst(e.x, e.y, e.color, { count: 10, speed: 260, life: 0.7 });
      }
      this.enemies = [];
      this.powerups = [];
    } else {
      p.reset(this.w / 2, this.h / 2);
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j]!;
        if (e !== this.sentinel && dist2(e.x, e.y, p.x, p.y) < 240 * 240) {
          this.particles.burst(e.x, e.y, e.color, { count: 8, speed: 220, life: 0.5 });
          this.enemies.splice(j, 1);
        }
      }
    }
  }

  // ---------------------------------------------------------------- render

  renderFlat(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(0, 0, this.w, this.h);

    ctx.save();
    const sh = this.trauma * this.trauma * 16;
    if (sh > 0.2) ctx.translate(rand(-sh, sh), rand(-sh, sh));

    this.grid.render(ctx);
    this.particles.render(ctx);
    for (const u of this.powerups) this.renderPowerup(ctx, u);
    for (const e of this.enemies) renderEnemy(ctx, e);
    this.renderBullets(ctx);
    if (this.state === "playing") this.player.render(ctx);
    ctx.restore();
  }

  renderOverlay(ctx: CanvasRenderingContext2D): void {
    this.renderVignette(ctx);
    if (this.state === "playing" && this.sentinel) this.renderSentinel(ctx, this.sentinel);

    switch (this.state) {
      case "playing":
        this.renderHud(ctx);
        this.renderSticks(ctx);
        break;
      case "gameover":
        this.renderGameOver(ctx);
        break;
      case "entry":
        this.renderEntry(ctx);
        break;
      case "celebrate":
        this.renderCelebrate(ctx);
        break;
      case "highscores":
        this.renderHighscores(ctx);
        break;
    }
  }

  private renderBullets(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const glow = glowSprite(PALETTE.bulletGlow);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.4;
    for (const b of this.bullets) {
      ctx.drawImage(glow, b.x - 11, b.y - 11, 22, 22);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.014, b.y - b.vy * 0.014);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderPowerup(ctx: CanvasRenderingContext2D, u: Powerup): void {
    ctx.save();
    ctx.translate(u.x, u.y);
    ctx.globalCompositeOperation = "lighter";
    const pulse = 1 + Math.sin(u.t * 6) * 0.12;
    const fade = u.life < 2 ? (Math.floor(u.life * 8) % 2 === 0 ? 0.3 : 1) : 1;
    const color = u.kind === "triple" ? PALETTE.bulletGlow : PALETTE.life;
    ctx.rotate(u.t * 1.4);
    for (const [lw, alpha] of [
      [6, 0.25],
      [2, 1],
    ] as const) {
      ctx.lineWidth = lw;
      ctx.globalAlpha = alpha * fade;
      ctx.strokeStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const r = 13 * pulse;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.rotate(-u.t * 1.4);
    ctx.globalAlpha = fade;
    ctx.fillStyle = color;
    ctx.font = '700 11px Orbitron, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(u.kind === "triple" ? "3×" : "+1", 0, 1);
    ctx.restore();
  }

  private renderVignette(ctx: CanvasRenderingContext2D): void {
    if (!this.vignette || this.vignetteW !== this.w || this.vignetteH !== this.h) {
      const c = document.createElement("canvas");
      c.width = Math.max(1, this.w);
      c.height = Math.max(1, this.h);
      const g = c.getContext("2d")!;
      const grad = g.createRadialGradient(
        this.w / 2,
        this.h / 2,
        Math.min(this.w, this.h) * 0.38,
        this.w / 2,
        this.h / 2,
        Math.max(this.w, this.h) * 0.72,
      );
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, "rgba(0,0,0,0.45)");
      g.fillStyle = grad;
      g.fillRect(0, 0, this.w, this.h);
      this.vignette = c;
      this.vignetteW = this.w;
      this.vignetteH = this.h;
    }
    ctx.drawImage(this.vignette, 0, 0);
  }

  private text(
    ctx: CanvasRenderingContext2D,
    s: string,
    x: number,
    y: number,
    size: number,
    color: string,
    align: CanvasTextAlign = "left",
    glow = 0,
    weight = 700,
  ): void {
    ctx.save();
    ctx.font = `${weight} ${size}px Orbitron, "Avenir Next", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    if (glow > 0) {
      ctx.shadowColor = color;
      ctx.shadowBlur = glow;
    }
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
    ctx.restore();
  }

  private renderSticks(ctx: CanvasRenderingContext2D): void {
    if (!this.input.isTouch) return;
    const pairs: Array<[Stick | null, string]> = [
      [this.input.moveStick, PALETTE.player],
      [this.input.aimStick, PALETTE.bulletGlow],
    ];
    ctx.save();
    for (const [st, color] of pairs) {
      if (!st) continue;
      let dx = st.x - st.ox;
      let dy = st.y - st.oy;
      const d = Math.hypot(dx, dy);
      if (d > STICK_RADIUS) {
        dx = (dx / d) * STICK_RADIUS;
        dy = (dy / d) * STICK_RADIUS;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.arc(st.ox, st.oy, STICK_RADIUS, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.32;
      ctx.beginPath();
      ctx.arc(st.ox + dx, st.oy + dy, 20, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderSentinel(ctx: CanvasRenderingContext2D, boss: Enemy): void {
    const width = Math.min(260, this.w * 0.5);
    const y = this.h - 22;
    this.text(ctx, "SENTINEL", this.w / 2, y - 14, 12, boss.color, "center", 6);
    ctx.save();
    ctx.fillStyle = "#381626";
    ctx.fillRect((this.w - width) / 2, y, width, 5);
    ctx.fillStyle = boss.color;
    ctx.fillRect((this.w - width) / 2, y, width * boss.hp / this.sentinelHealth, 5);
    if (this.salvoTimer < 0.65) {
      ctx.strokeStyle = boss.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.r + 10 + this.salvoTimer * 55, 0, TAU);
      ctx.stroke();
    }
    const sprite = glowSprite(boss.color);
    for (const shot of this.plasma) {
      ctx.drawImage(sprite, shot.x - 18, shot.y - 18, 36, 36);
      ctx.beginPath();
      ctx.arc(shot.x, shot.y, 4, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderHud(ctx: CanvasRenderingContext2D): void {
    const s2 = 0.7 + 0.3 * this.us();
    const pad = 24 * s2;
    this.text(ctx, String(this.score).padStart(7, "0"), pad, pad + 12, 26 * s2, PALETTE.text, "left", 12);
    this.text(ctx, `BEST ${Math.max(this.best, this.score)}`, pad, pad + 40 * s2, 12 * s2, PALETTE.dim, "left");

    const hot = this.mult >= 5;
    this.text(
      ctx,
      `×${this.mult.toFixed(1)}`,
      this.w / 2,
      pad + 12,
      24 * s2,
      hot ? PALETTE.bulletGlow : PALETTE.text,
      "center",
      hot ? 16 : 8,
    );
    const mw = 120 * s2;
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(this.w / 2 - mw / 2, pad + 30 * s2, mw, 3);
    ctx.fillStyle = PALETTE.bulletGlow;
    ctx.fillRect(this.w / 2 - mw / 2, pad + 30 * s2, mw * clamp(this.multTimer / MULT_WINDOW, 0, 1), 3);

    this.text(ctx, `WAVE ${this.wave}`, this.w - pad, pad + 12, 20 * s2, PALETTE.text, "right", 8);
    for (let i = 0; i < this.lives; i++) {
      const x = this.w - pad - 10 - i * 26 * s2;
      const y = pad + 44 * s2;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-Math.PI / 2);
      ctx.strokeStyle = PALETTE.player;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-6, -6);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-6, 6);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    if (this.player.overdrive > 0) {
      this.text(
        ctx,
        `TRIPLE ${this.player.overdrive.toFixed(1)}`,
        this.w / 2,
        this.h - (this.sentinel ? 62 : 30),
        14 * s2,
        PALETTE.bulletGlow,
        "center",
        10,
      );
    }

    if (this.banner > 0) {
      const aIn = clamp((2 - this.banner) / 0.25, 0, 1);
      const aOut = clamp(this.banner / 0.45, 0, 1);
      ctx.globalAlpha = Math.min(aIn, aOut);
      this.text(ctx, `WAVE ${this.wave}`, this.w / 2, this.h * 0.38, 56 * s2, PALETTE.text, "center", 24, 900);
      ctx.globalAlpha = 1;
    }

    this.renderPauseButton(ctx);
    this.renderRestartButton(ctx);

  }

  private pauseRect(): Rect {
    const s2 = 0.7 + 0.3 * this.us();
    const pad = 24 * s2;
    const size = 34 * s2;
    return { x: this.w - pad - size + 4, y: pad + 62 * s2, w: size, h: size };
  }

  private renderPauseButton(ctx: CanvasRenderingContext2D): void {
    const r = this.pauseRect();
    ctx.save();
    ctx.strokeStyle = PALETTE.dim;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = PALETTE.text;
    const bw = r.w * 0.13;
    ctx.fillRect(r.x + r.w * 0.34 - bw / 2, r.y + r.h * 0.28, bw, r.h * 0.44);
    ctx.fillRect(r.x + r.w * 0.66 - bw / 2, r.y + r.h * 0.28, bw, r.h * 0.44);
    ctx.restore();
  }

  private restartRect(): Rect {
    const s2 = 0.7 + 0.3 * this.us();
    const p = this.pauseRect();
    return { x: p.x, y: p.y + p.h + 10 * s2, w: p.w, h: p.h };
  }

  private renderRestartButton(ctx: CanvasRenderingContext2D): void {
    const r = this.restartRect();
    ctx.save();
    ctx.strokeStyle = PALETTE.dim;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    // circular-arrow glyph
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const rad = r.w * 0.24;
    const a0 = -TAU * 0.3;
    const a1 = TAU * 0.45;
    ctx.strokeStyle = PALETTE.text;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, a0, a1);
    ctx.stroke();
    const ex = cx + Math.cos(a1) * rad;
    const ey = cy + Math.sin(a1) * rad;
    const tx = -Math.sin(a1);
    const ty = Math.cos(a1);
    const nx = Math.cos(a1);
    const ny = Math.sin(a1);
    const ah = r.w * 0.16;
    ctx.fillStyle = PALETTE.text;
    ctx.beginPath();
    ctx.moveTo(ex + tx * ah, ey + ty * ah);
    ctx.lineTo(ex + nx * ah * 0.7 - tx * ah * 0.4, ey + ny * ah * 0.7 - ty * ah * 0.4);
    ctx.lineTo(ex - nx * ah * 0.7 - tx * ah * 0.4, ey - ny * ah * 0.7 - ty * ah * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private gameOverHsRect(): Rect {
    const s = this.us();
    const w = 230 * s;
    const h = 42 * s;
    return { x: this.w / 2 - w / 2, y: this.h / 2 + 185 * s - h / 2, w, h };
  }

  private drawButton(ctx: CanvasRenderingContext2D, r: Rect, label: string, size: number): void {
    ctx.save();
    ctx.strokeStyle = PALETTE.dim;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.restore();
    this.text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 1, size, PALETTE.text, "center", 6);
  }

  private renderGameOver(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "rgba(5,6,15,0.45)";
    ctx.fillRect(0, 0, this.w, this.h);
    const s = this.us();
    const fs = (n: number): number => Math.max(10, n * s);
    const cx = this.w / 2;
    const cy = this.h / 2;
    this.text(ctx, "GAME OVER", cx, cy - 90 * s, 64 * s, PALETTE.hunter, "center", 26, 900);
    this.text(ctx, `SCORE ${this.score}`, cx, cy - 10 * s, 30 * s, PALETTE.text, "center", 12);

    if (this.qualified) {
      if (Math.sin(this.time * 8) > -0.4) {
        this.text(ctx, "★ HIGH SCORE! ★", cx, cy + 44 * s, 26 * s, PALETTE.bulletGlow, "center", 20, 900);
      }
      this.text(ctx, "ENTER YOUR INITIALS, PILOT", cx, cy + 84 * s, fs(14), PALETTE.dim, "center");
      return;
    }

    this.text(
      ctx,
      this.newBest ? "NEW PERSONAL BEST!" : `YOUR BEST ${this.best}`,
      cx,
      cy + 34 * s,
      fs(18),
      PALETTE.bulletGlow,
      "center",
      this.newBest ? 18 : 6,
    );
    this.text(ctx, `YOU REACHED WAVE ${this.wave}`, cx, cy + 70 * s, fs(14), PALETTE.dim, "center");
    if (this.gameOverT > 1 && Math.sin(this.time * 4) > -0.3) {
      this.text(
        ctx,
        this.input.isTouch ? "TAP TO RESTART" : "CLICK TO RESTART",
        cx,
        cy + 130 * s,
        20 * s,
        PALETTE.text,
        "center",
        10,
      );
    }
    this.drawButton(ctx, this.gameOverHsRect(), "HALL OF FAME", fs(15));
  }

  // -------------------------------------------------- name entry screen

  private entryLayout(): { cols: number; rows: number; cell: number; gx: number; gy: number } {
    const s = this.us();
    const cell = Math.min(62 * s, (this.w * 0.92) / ENTRY_COLS, (this.h * 0.42) / ENTRY_ROWS);
    const gx = this.w / 2 - (ENTRY_COLS * cell) / 2;
    const gy = this.h * 0.38;
    return { cols: ENTRY_COLS, rows: ENTRY_ROWS, cell, gx, gy };
  }

  private entryRestartRect(): Rect {
    const s = this.us();
    const { cell, gy } = this.entryLayout();
    const w = 260 * s;
    const h = 40 * s;
    const y = gy + ENTRY_ROWS * cell + 58 * s;
    return { x: this.w / 2 - w / 2, y, w, h };
  }

  private renderEntry(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "rgba(5,6,15,0.55)";
    ctx.fillRect(0, 0, this.w, this.h);
    const s = this.us();
    const fs = (n: number): number => Math.max(10, n * s);
    const cx = this.w / 2;
    const pulse = 16 + Math.sin(this.time * 3) * 8;

    this.text(ctx, "NEW HIGH SCORE", cx, this.h * 0.1, 36 * s, PALETTE.bulletGlow, "center", pulse, 900);
    this.text(ctx, String(this.score).padStart(7, "0"), cx, this.h * 0.165, 24 * s, PALETTE.text, "center", 10);
    this.text(ctx, "ENTER YOUR INITIALS", cx, this.h * 0.225, fs(14), PALETTE.dim, "center");

    // the three initial slots
    const slot = 52 * s;
    const gap = 14 * s;
    const slotsW = slot * 3 + gap * 2;
    const sy = this.h * 0.3;
    for (let i = 0; i < 3; i++) {
      const x = cx - slotsW / 2 + i * (slot + gap);
      const active = i === this.entryName.length;
      const blink = Math.sin(this.time * 6) > 0;
      ctx.save();
      ctx.strokeStyle = active ? PALETTE.player : PALETTE.dim;
      ctx.globalAlpha = active ? 1 : 0.6;
      ctx.lineWidth = active ? 2.5 : 1.5;
      if (active) {
        ctx.shadowColor = PALETTE.player;
        ctx.shadowBlur = 12;
      }
      ctx.strokeRect(x, sy - slot / 2, slot, slot);
      ctx.restore();
      const ch = this.entryName[i] ?? (active && blink ? "_" : "");
      if (ch) this.text(ctx, ch, x + slot / 2, sy + 2, 30 * s, PALETTE.text, "center", 10, 900);
    }

    // the letter grid
    const { cols, cell, gx, gy } = this.entryLayout();
    for (let i = 0; i < ENTRY_CELLS; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = gx + col * cell;
      const y = gy + row * cell;
      const sel = i === this.entrySel;
      if (sel) {
        ctx.save();
        ctx.fillStyle = "rgba(69,245,255,0.12)";
        ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
        ctx.strokeStyle = PALETTE.player;
        ctx.lineWidth = 2;
        ctx.shadowColor = PALETTE.player;
        ctx.shadowBlur = 10;
        ctx.strokeRect(x + 2, y + 2, cell - 4, cell - 4);
        ctx.restore();
      }
      let label: string;
      let color: string;
      let size: number;
      if (i < ENTRY_DEL) {
        label = ENTRY_CHARS[i]!;
        color = PALETTE.text;
        size = 20 * s;
      } else if (i === ENTRY_DEL) {
        label = "DEL";
        color = PALETTE.hunter;
        size = 13 * s;
      } else {
        label = "OK";
        color = this.entryName.length > 0 ? PALETTE.bulletGlow : PALETTE.dim;
        size = 16 * s;
      }
      this.text(ctx, label, x + cell / 2, y + cell / 2 + 1, Math.max(10, size), color, "center", sel ? 10 : 0);
    }

    this.text(
      ctx,
      this.input.isTouch ? "TAP LETTERS · OK TO SAVE" : "TYPE LETTERS · ENTER TO SAVE · BACKSPACE TO DELETE",
      cx,
      gy + ENTRY_ROWS * cell + 34 * s,
      fs(12),
      PALETTE.dim,
      "center",
    );

    // discard-and-retry button for when the run wasn't worth saving
    const restart = this.entryRestartRect();
    this.drawButton(ctx, restart, "RESTART · DON'T SAVE", fs(12));
  }

  // -------------------------------------------------- celebration screens

  private drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
    const h = w * 0.6;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = PALETTE.bulletGlow;
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.shadowColor = PALETTE.bulletGlow;
    ctx.shadowBlur = 18 + Math.sin(this.time * 3) * 6;
    ctx.beginPath();
    ctx.moveTo(-w / 2, 0);
    ctx.lineTo(-w / 2, -h * 0.55);
    ctx.lineTo(-w / 6, -h * 0.25);
    ctx.lineTo(0, -h);
    ctx.lineTo(w / 6, -h * 0.25);
    ctx.lineTo(w / 2, -h * 0.55);
    ctx.lineTo(w / 2, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = "#fff7c2";
    for (const [jx, jy] of [
      [-w / 2, -h * 0.55],
      [0, -h],
      [w / 2, -h * 0.55],
    ] as const) {
      ctx.beginPath();
      ctx.arc(jx, jy, 3.5, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderCelebrate(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "rgba(5,6,15,0.35)";
    ctx.fillRect(0, 0, this.w, this.h);
    const s = this.us();
    const fs = (n: number): number => Math.max(10, n * s);
    const cx = this.w / 2;

    if (this.submitting || !this.submitted) {
      const a = 0.5 + Math.sin(this.time * 6) * 0.5;
      ctx.globalAlpha = 0.4 + a * 0.6;
      this.text(ctx, "SAVING...", cx, this.h / 2, 26 * s, PALETTE.text, "center", 12);
      ctx.globalAlpha = 1;
      return;
    }

    const rank = this.submitted.rank;
    if (rank === 1) {
      // rotating god-rays behind the champion text
      ctx.save();
      ctx.translate(cx, this.h * 0.42);
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = PALETTE.bulletGlow;
      const R = Math.max(this.w, this.h);
      for (let i = 0; i < 12; i++) {
        const a = this.time * 0.25 + (i / 12) * TAU;
        ctx.globalAlpha = 0.05 + 0.025 * Math.sin(this.time * 2 + i);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R);
        ctx.lineTo(Math.cos(a + 0.1) * R, Math.sin(a + 0.1) * R);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;

      this.drawCrown(ctx, cx, this.h * 0.27, 110 * s);
      const pulse = 26 + Math.sin(this.time * 3) * 10;
      this.text(ctx, "NEW CHAMPION", cx, this.h * 0.36, 52 * s, PALETTE.bulletGlow, "center", pulse, 900);
      this.text(ctx, this.entryName, cx, this.h * 0.49, 90 * s, "#fff7c2", "center", 34, 900);
      this.text(ctx, "№1 · BEST OF ALL TIME", cx, this.h * 0.59, fs(18), PALETTE.bulletGlow, "center", 12);
      this.text(ctx, `SCORE ${this.score} · WAVE ${this.wave}`, cx, this.h * 0.645, fs(14), PALETTE.text, "center");
    } else if (rank !== null) {
      const pulse = 18 + Math.sin(this.time * 3) * 8;
      this.text(ctx, "YOU MADE THE TOP 10!", cx, this.h * 0.3, 44 * s, PALETTE.player, "center", pulse, 900);
      this.text(ctx, `RANK #${rank}`, cx, this.h * 0.42, 34 * s, rankColor(rank - 1), "center", 16, 900);
      this.text(ctx, this.entryName, cx, this.h * 0.53, 60 * s, PALETTE.text, "center", 20, 900);
      this.text(ctx, `SCORE ${this.score} · WAVE ${this.wave}`, cx, this.h * 0.61, fs(14), PALETTE.dim, "center");
    } else {
      this.text(ctx, "COULDN'T REACH THE LEADERBOARD", cx, this.h * 0.42, fs(18), PALETTE.dim, "center");
      this.text(ctx, `SCORE ${this.score} · WAVE ${this.wave}`, cx, this.h * 0.5, fs(14), PALETTE.text, "center");
    }

    if (this.celebrateT > 1.2 && Math.sin(this.time * 4) > -0.3) {
      this.text(
        ctx,
        this.input.isTouch ? "TAP TO CONTINUE" : "CLICK TO CONTINUE",
        cx,
        this.h * 0.82,
        fs(16),
        PALETTE.text,
        "center",
        8,
      );
    }
  }

  // -------------------------------------------------- hall of fame screen

  private renderHighscores(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "rgba(5,6,15,0.55)";
    ctx.fillRect(0, 0, this.w, this.h);
    const s = this.us();
    const fs = (n: number): number => Math.max(10, n * s);
    const cx = this.w / 2;
    const pulse = 16 + Math.sin(this.time * 2.4) * 6;

    this.text(ctx, "HALL OF FAME", cx, this.h * 0.11, 44 * s, PALETTE.bulletGlow, "center", pulse, 900);
    this.text(ctx, "TOP 10 PILOTS", cx, this.h * 0.17, fs(12), PALETTE.dim, "center");

    const colHalf = Math.min(this.w * 0.44, 320 * s);
    const rankX = cx - colHalf;
    const nameX = cx - colHalf + 90 * s;
    const scoreX = cx + colHalf - 90 * s;
    const waveX = cx + colHalf;
    const rowH = Math.min(44 * s, (this.h * 0.62) / (TOP_N + 1));
    const y0 = this.h * 0.22;

    this.text(ctx, "RANK", rankX, y0, fs(11), PALETTE.dim, "left");
    this.text(ctx, "NAME", nameX, y0, fs(11), PALETTE.dim, "left");
    this.text(ctx, "SCORE", scoreX, y0, fs(11), PALETTE.dim, "right");
    this.text(ctx, "WAVE", waveX, y0, fs(11), PALETTE.dim, "right");

    for (let i = 0; i < TOP_N; i++) {
      const y = y0 + (i + 1) * rowH;
      const entry = this.scores[i];
      const mine = entry !== undefined && entry.id === this.highlightId;
      if (mine && Math.sin(this.time * 5) > -0.5) {
        ctx.fillStyle = "rgba(69,245,255,0.10)";
        ctx.fillRect(cx - colHalf - 16 * s, y - rowH / 2 + 2, colHalf * 2 + 32 * s, rowH - 4);
      }
      const color = entry ? (mine ? PALETTE.player : rankColor(i)) : PALETTE.dim;
      const glow = i === 0 && entry ? 14 : mine ? 10 : 0;
      const size = fs(i === 0 ? 20 : 17);
      this.text(ctx, `${i + 1}`, rankX + 14 * s, y, size, color, "right", glow, i < 3 ? 900 : 700);
      if (i === 0 && entry) this.text(ctx, "♛", rankX + 14 * s, y - rowH * 0.62, fs(13), PALETTE.bulletGlow, "right", 8);
      this.text(ctx, entry ? entry.name : "· · ·", nameX, y, size, color, "left", glow, i < 3 ? 900 : 700);
      this.text(ctx, entry ? String(entry.score) : "· · ·", scoreX, y, size, color, "right", glow);
      this.text(ctx, entry ? String(entry.wave) : "·", waveX, y, size, color, "right", glow);
    }

    if (this.hsT > 0.5 && Math.sin(this.time * 4) > -0.3) {
      this.text(
        ctx,
        this.input.isTouch ? "TAP TO CONTINUE" : "CLICK TO CONTINUE",
        cx,
        this.h * 0.92,
        fs(15),
        PALETTE.text,
        "center",
        8,
      );
    }
  }
}
