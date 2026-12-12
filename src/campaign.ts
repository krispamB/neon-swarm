import type { View } from "./view";
import { Chase } from "./chase";
import { FlightInput } from "./flight-input";
import { EchoAudio } from "./echo-audio";
import { Sortie } from "./sortie";
import { instruments } from "./instruments";
import { tactical } from "./tactical";
import { missions } from "./missions";

type Screen = "map" | "brief" | "playing" | "paused" | "failed" | "won" | "ending";
import { currentSave, saveProgress } from "./account";
import { survivors, unlocked, type Trail } from "./progress";
const endings = {
  answer:
    "You sing the high note perfectly. Every phone on Earth lights up. This time the voice on the line is yours. In a kitchen a million kilometres away, a little girl picks up and calls you Dad.",
  erase:
    "You cut the line. The swarm goes dark and the names of the dead vanish from every phone on Earth. Years later a repair crew finds your empty fighter. The cockpit recorder is still humming.",
  wrong:
    "You whistle the wrong note. For the first time in seven years June laughs. The operator tries to copy you and gets it right. That tiny difference cracks the loop. Two life signs appear in a wreck marked empty.",
};

export class Campaign {
  private readonly root = document.createElement("section");
  private readonly hud = document.createElement("canvas");
  private readonly ctx = this.hud.getContext("2d")!;
  private readonly panel = document.createElement("div");
  private readonly controls = document.createElement("div");
  private readonly scan = document.createElement("button");
  private readonly silent = document.createElement("button");
  private decisions = 0;
  private opened = false;
  private readonly map = document.createElement("button");
  private readonly chart = document.createElement("canvas");
  private mapYaw = 0;
  private readonly pulse = document.createElement("button");
  private readonly input = new FlightInput(this.hud);
  private readonly audio = new EchoAudio();
  private readonly events = new AbortController();
  private readonly memories = new Set<number>();
  private unlocked = 0;
  private cleared = false;
  private flight!: Sortie;
  private chase!: Chase;
  private state: Screen = "brief";
  private dirty = true;
  private hadLock = false;
  private muted: boolean;

  constructor(
    private view: View,
    muted: boolean,
    private close: (muted: boolean) => void,
  ) {
    this.muted = muted;
    this.audio.setMuted(muted);
    this.audio.resume();
    const saved = currentSave();
    this.unlocked = unlocked(saved);
    this.cleared = saved.checkpoints[4] === 4;
    this.memories = new Set(saved.memories);
    this.root.id = "campaign";
    this.panel.className = "brief";
    this.controls.className = "deck";
    this.root.append(this.hud, this.controls, this.panel);
    document.body.append(this.root);
    const stop = document.createElement("button");
    stop.textContent = "II";
    stop.ariaLabel = "Pause campaign";
    stop.onclick = () => this.screen("paused");
    this.pulse.onclick = () => {
      this.pulse.blur();
      this.flight.shockwave();
    };
    const tools = document.createElement("div");
    const cycle = document.createElement("button");
    cycle.textContent = "Site [V]";
    cycle.onclick = () => {
      cycle.blur();
      this.flight.cycle();
    };
    this.scan.onclick = () => {
      this.scan.blur();
      this.flight.weave.ping();
    };
    this.silent.onclick = () => {
      this.silent.blur();
      this.toggleQuiet();
    };
    tools.append(cycle, this.silent, this.scan, this.pulse);
    this.controls.append(stop, tools);
    if (matchMedia("(pointer:coarse)").matches) {
      const fire = document.createElement("button");
      fire.className = "fire";
      fire.textContent = "Fire";
      fire.onpointerdown = (e) => {
        fire.setPointerCapture(e.pointerId);
        this.input.touchFire = true;
      };
      fire.onlostpointercapture = () => {
        this.input.touchFire = false;
      };
      this.controls.append(fire);
    }
    this.map.className = "map-toggle";
    this.map.hidden = this.chart.hidden = true;
    this.map.onclick = () => this.screen(this.state === "map" ? "playing" : "map");
    this.root.append(this.chart, this.map);
    this.chart.style.cursor = "grab";
    this.chart.onpointerdown = (e) => this.chart.setPointerCapture(e.pointerId);
    this.chart.onpointermove = (e) => {
      if (this.chart.hasPointerCapture(e.pointerId)) {
        this.mapYaw += e.movementX * 0.009;
        this.dirty = true;
      }
    };
    const options = { signal: this.events.signal };
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.repeat || e.ctrlKey || e.metaKey) return;
        if ((this.state === "map" || this.state === "playing") && e.code === "Tab") {
          e.preventDefault();
          this.screen(this.state === "map" ? "playing" : "map");
          return;
        }
        if (e.code === "KeyM") this.toggleSound();
        if (this.state === "playing") {
          if (e.code === "Escape" || e.code === "KeyP") this.screen("paused");
          if (e.code === "KeyV") this.flight.cycle();
          if (e.code === "KeyB") this.flight.weave.ping();
          if (e.code === "KeyC") this.toggleQuiet();
          if (e.code === "KeyX") this.flight.shockwave();
        } else if (
          (this.state === "paused" || this.state === "map") &&
          (e.code === "Escape" || e.code === "KeyP")
        ) {
          this.screen("playing");
        } else if (e.code === "Escape") this.exit();
        else if (e.code === "Enter" && !(e.target instanceof HTMLButtonElement))
          this.panel.querySelector<HTMLButtonElement>("button.primary")?.click();
      },
      options,
    );
    window.addEventListener(
      "blur",
      () => {
        if (this.state === "playing") this.screen("paused");
      },
      options,
    );
    document.addEventListener(
      "pointerlockchange",
      () => {
        const locked = document.pointerLockElement === this.hud;
        if (this.hadLock && !locked && this.state === "playing") this.screen("paused");
        this.hadLock = locked;
      },
      options,
    );
    this.load(this.unlocked);
    this.resize();
  }

  private save() {
    const f = this.flight;
    const save = currentSave();
    save.checkpoints[f.level] = f.done ? 4 : f.index;
    save.trails[f.level] = f.trail;
    save.memories = [...this.memories];
    saveProgress(save);
  }

  private toggleQuiet() {
    this.input.quiet = !this.input.quiet;
    this.audio.cue("silence");
  }

  private load(level: number, play = false, checkpoint = 0, trail?: Trail) {
    this.input.reset();
    this.chase?.dispose();
    this.flight = new Sortie(level, (cue) => this.audio.cue(cue), checkpoint, trail);
    this.opened = this.flight.weave.opened;
    this.decisions = this.flight.weave.rescued + this.flight.weave.lost;
    this.chase = new Chase(this.flight);
    this.screen(play ? "playing" : "brief");
  }

  private toggleSound() {
    this.muted = !this.muted;
    this.audio.setMuted(this.muted);
    if (this.state === "paused") this.screen("paused");
  }

  private screen(state: Screen, ending = "") {
    this.state = state;
    this.dirty = true;
    const f = this.flight;
    const m = f.mission;
    const level = f.level;
    const save = currentSave();
    const record = save.trails[level]!;
    const total = save.trails.reduce((n, t) => n + survivors(t), 0);
    this.panel.hidden = state === "playing" || state === "map";
    this.controls.hidden = state !== "playing";
    this.map.hidden = !this.panel.hidden;
    this.chart.hidden = state !== "map";
    this.map.textContent = state === "map" ? "Return" : "Map";
    this.map.blur();
    this.panel.replaceChildren();
    if (state === "playing") {
      this.audio.resume();
      this.input.release();
      this.input.capture();
      return;
    }
    this.input.release();
    if (state === "map") {
      this.audio.pause();
      return;
    }
    if (state === "paused") this.audio.pause();
    const card = document.createElement("article");
    this.panel.append(card);
    const add = (tag: string, text: string) => {
      const node = document.createElement(tag);
      node.textContent = text;
      card.append(node);
      return node;
    };
    const action = (label: string, run: () => void, primary = false) => {
      const button = add("button", label);
      if (primary) button.className = "primary";
      button.onclick = run;
    };
    add("small", "DEAD AIR    /    0" + (level + 1) + "    /    " + m.sector);
    if (state === "brief") {
      add("h3", m.name);
      const chapters = add("nav", "");
      missions.forEach((mission, i) => {
        const b = document.createElement("button");
        b.textContent = "0" + (i + 1);
        b.title = mission.name + (this.memories.has(i) ? " · Echo found" : "");
        b.disabled = i > this.unlocked;
        b.setAttribute("aria-current", String(level === i));
        b.onclick = () => this.load(i);
        chapters.append(b);
      });
      add("p", m.intro);
      add("strong", m.goal);
      if (this.memories.has(level)) add("aside", m.recording);
      add(
        "aside",
        matchMedia("(pointer:coarse)").matches
          ? "Left drag to fly · Right drag to steer · Hold Fire to shoot · Quiet locks guns"
          : "WASD fly · Mouse / arrows steer · Click / Space fire · E/Q lift · Shift boost · Hold R to track · Tab map · P pause",
      );
      add(
        "aside",
        "V switch sites · B sonar draws the Widow · C quiet flight · X pulse frees green shuttles within 25 m and repels the hunter",
      );
      const stage = save.checkpoints[level]!;
      if ((stage || record.opened || record.rescued || record.lost) && stage < 4) {
        add(
          "strong",
          "Checkpoint · " +
            (stage === 3 ? "Extraction gate" : stage + " / 3 sites") +
            " · " +
            survivors(record) +
            " evacuated",
        );
        action("Continue", () => this.load(level, true, stage, record), true);
        action("Start over", () => this.screen("playing"));
      } else {
        if (stage === 4) add("strong", "Best evacuation · " + survivors(record) + " / 2 shuttles");
        if (stage === 4 && level === 4) action("Return to final choice", () => this.screen("won"));
        action(stage === 4 ? "Replay mission" : "Launch mission", () => this.screen("playing"), true);
      }
    } else if (state === "paused") {
      add("h3", "Paused");
      add("strong", m.goal);
      add(
        "p",
        "V cycles signals. R faces the search area, then follows white waypoints once you have a fix. Come within 52 m in clear sight or scan 120 m with B. Fly through amber forks to chart the sector and draw the Widow away.",
      );
      add(
        "aside",
        "C cuts speed and locks guns. Dodge sideways when the Widow coils. X breaks webs, repels threats and frees green shuttles within 25 m. Two hits, a boost collision or a nearby heart explosion kill the crew and cost 18 hull capacity.",
      );
      add(
        "aside",
        "A silk cocoon seals one site. Follow the amber threads to either fork, or pulse within 20 m and fight the brood.",
      );
      if (f.radio) add("aside", f.radio);
      action("Resume", () => this.screen("playing"), true);
      action("Restart mission", () => this.load(level, true));
      action(this.muted ? "Enable audio" : "Mute audio", () => this.toggleSound());
    } else if (state === "failed") {
      add("h3", "Signal lost");
      add("p", "Another pilot wakes with your memories. This one remembers the last thing that saw you.");
      add(
        "strong",
        "Slip out of pursuit to repair after nine seconds. A rescued crew can patch 32 hull immediately.",
      );
      if (f.index || this.opened || this.decisions)
        action("Retry checkpoint", () => this.load(level, true, f.index, f.trail), true);
      action("Retry mission", () => this.load(level, true), !f.index && !this.opened && !this.decisions);
    } else if (state === "won") {
      add("h3", level === 4 ? "One last call" : "Extracted");
      add("p", m.outro);
      if (f.done)
        add(
          "strong",
          f.weave.rescued +
            " evacuated · " +
            f.weave.lost +
            " lost · " +
            (2 - f.weave.rescued - f.weave.lost) +
            " left in silk",
        );
      add("aside", "Evacuation record · " + total + " / 10 shuttles");
      if (level < 4) action("Next mission", () => this.load(level + 1), true);
      else {
        const decide = (key: keyof typeof endings) => this.screen("ending", endings[key]);
        action("Answer June", () => decide("answer"), true);
        action("Erase the line", () => decide("erase"));
        if (this.memories.size === 5) action("Sing it wrong", () => decide("wrong"));
      }
    } else {
      add("h3", "Dead air");
      add("p", ending);
      add(
        "aside",
        total === 10
          ? "Ten shuttles make landfall. Every passenger carries the same photograph of June. In the last one she’s standing behind you, cutting the strings."
          : total
            ? "At dawn, " +
              total +
              " rescue beacons reach Earth. From the other end of the line, something taps out the names of the missing."
            : "No shuttles come home. That night every empty bed on Earth folds down the middle.",
      );
      add("strong", "TRANSMISSION ENDED");
      action("Replay missions", () => this.load(0), true);
    }
    if (state !== "brief" && state !== "ending") action("Mission select", () => this.load(level));
    action("Main menu", () => this.exit());
    if (this.cleared && this.memories.size < 5 && state === "brief")
      add("aside", "Recover every echo to change the last transmission.");
    add(
      "aside",
      "ECHOES  " +
        this.memories.size +
        " / 5    ·    " +
        (this.memories.has(level) ? "Sector recording recovered" : "Hidden recording in this sector"),
    );
    this.panel.scrollTop = 0;
  }

  resize() {
    const dpr = Math.min(devicePixelRatio, 1.65);
    this.hud.width = innerWidth * dpr;
    this.hud.height = innerHeight * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.chart.width = this.hud.width;
    this.chart.height = this.hud.height;
    this.chart.getContext("2d")!.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.view.resize(innerWidth, innerHeight);
    this.dirty = true;
  }

  frame(elapsed: number) {
    if (!this.dirty && this.state !== "playing") return;
    this.dirty = false;
    const f = this.flight;
    if (this.state === "map") {
      const ctx = this.chart.getContext("2d")!;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      tactical(ctx, f, this.mapYaw);
      return;
    }
    const active = this.state === "playing";
    if (active) {
      const steps = Math.max(1, Math.ceil(elapsed * 60));
      this.input.update(elapsed);
      const waypoint = f.route[0] ?? f.bearing;
      this.input.track(elapsed, waypoint.clone().sub(f.origin));
      const previousIndex = f.index;
      for (let i = 0; i < steps; i++) f.update(elapsed / steps, this.input);
      this.view.adapt(elapsed, innerWidth, innerHeight);
      let danger = 0;
      for (const b of f.bodies) if (b.max > 1) danger = Math.max(danger, 1 - b.pos.distanceTo(f.origin) / 65);
      this.audio.update(f.time, f.level, f.velocity.length() / 62, danger);
      const web = f.weave;
      const pan = web.spider.clone().sub(f.origin).normalize().dot(f.right);
      this.audio.stalk(f.time, 1 - web.distance / 100, pan, web.hunting);
      const changed = this.opened !== web.opened || this.decisions !== web.rescued + web.lost;
      this.opened = web.opened;
      this.decisions = web.rescued + web.lost;
      const newEcho = f.collected && !this.memories.has(f.level);
      if (newEcho) this.memories.add(f.level);
      if (!f.done && (changed || newEcho || f.index !== previousIndex)) this.save();
    }
    this.chase.render(this.view.renderer, this.input, f.time);
    this.ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (!active) return;
    instruments(this.ctx, f, this.chase.camera, this.input);
    const scan = f.weave.scan > 0 ? "Sonar " + Math.ceil(f.weave.scan) + "s" : "Sonar [B]";
    if (this.scan.textContent !== scan) this.scan.textContent = scan;
    const quiet = this.input.quiet ? "Quiet ON" : "Quiet [C]";
    if (this.silent.textContent !== quiet) {
      this.silent.textContent = quiet;
      this.silent.setAttribute("aria-pressed", String(this.input.quiet));
    }
    const pulseLabel = f.pulse ? "Pulse " + Math.ceil(f.pulse) + "s" : "Pulse [X]";
    if (this.pulse.textContent !== pulseLabel) this.pulse.textContent = pulseLabel;
    if (!f.hp) this.screen("failed");
    else if (f.done) {
      this.unlocked = Math.max(this.unlocked, Math.min(4, f.level + 1));
      if (f.level === 4) this.cleared = true;
      this.save();
      this.screen("won");
    }
  }

  exit() {
    this.events.abort();
    this.audio.dispose();
    this.input.dispose();
    this.chase.dispose();
    this.root.remove();
    this.close(this.muted);
  }
}
