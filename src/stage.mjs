// The level on screen: playing it, dying in it, clearing it, or watching a run.
import { Attempt, Track, openLevel } from "./run.mjs";
import { Clock, TICKS_PER_SECOND } from "./clock.mjs";
import { Effects } from "./effects.mjs";
import { Guide } from "./guide.mjs";
import { bearBetween, feetOf, hazardsBetween } from "./renderer.mjs";
import { poseOf } from "./sprites.mjs";

const RESPAWN_SECONDS = 0.42;
const GHOST_ALPHA = 0.62;
const WATCH_END_SECONDS = 1.6;

/**
 * phase: "ready" (waiting for the first press, the clock at zero), "running",
 * "dead", "cleared", or "watching".
 *
 * `on` gets: attempt(), death(cause, ticks), clear({ ticks, inputs, stateHash }),
 * star({ taken, total, gap }), watched().
 */
export class Stage {
  #clock = new Clock();
  #last = 0;
  constructor({ engine, renderer, input, sound, on }) {
    Object.assign(this, { engine, renderer, input, sound, on });
    this.effects = new Effects({ calm: matchMedia("(prefers-reduced-motion: reduce)").matches });
    this.paused = false;
    this.ghostVisible = false;
    this.guided = false; // an arrow helps a visitor who has never cleared this level
    this.beforeTick = null; // tests press keys here, exactly on a tick
    requestAnimationFrame((now) => this.#frame(now));
  }

  /** Show a level. `ghost` is an input log to race against, if there is one. */
  load(bytes, ghost, scene) {
    this.level = openLevel(bytes);
    this.renderer.setLevel(this.level, scene);
    this.attempt = new Attempt(this.engine, bytes);
    this.guide = new Guide(this.level);
    this.attempts = 1;
    this.setGhost(ghost);
    this.#begin();
  }
  setGhost(inputs) {
    this.ghost = inputs ? new Track(this.engine, this.level.bytes, inputs) : null;
  }

  /** A fresh attempt, at once. */
  retry() {
    if (!this.attempt) return;
    if (this.phase !== "ready") this.attempts++;
    this.#begin();
  }
  #begin() {
    this.attempt.restart();
    this.effects.clear();
    this.phase = "ready";
    this.renderer.camera.jump();
    this.#clock.reset();
    this.on.attempt();
  }

  /** Replay a finished run. The player can leave it at any time with stopWatching. */
  watch(inputs) {
    this.film = new Track(this.engine, this.level.bytes, inputs);
    this.filmTick = 0;
    this.filmSpeed = 1;
    this.phase = "watching";
    this.effects.clear();
    this.renderer.camera.jump();
  }
  stopWatching() {
    this.film = null;
    this.#begin();
  }

  get ticks() {
    return this.phase === "watching" ? Math.min(Math.floor(this.filmTick), this.film.ticks) : this.attempt.now.tick;
  }
  get starsTaken() {
    return this.phase === "watching" ? this.film.around(this.filmTick).before.stars : this.attempt.now.stars;
  }

  /** Standing at the lantern with fireflies still missing. */
  get atDarkLantern() {
    const { now } = this.attempt;
    const { x, y } = feetOf(now);
    return this.renderer.stars.some((_, n) => !(now.stars & (1 << n))) &&
      this.renderer.goals.some((goal) => Math.abs(goal.x + 8 - x) < 13 && y > goal.y && y < goal.y + 30);
  }

  #frame(now) {
    requestAnimationFrame((next) => this.#frame(next));
    const ms = now - this.#last;
    this.#last = now;
    if (!this.level) return;
    const dt = Math.min(ms, 100) / 1000;
    if (this.phase === "watching") this.#film(this.paused ? 0 : dt);
    else if (!this.paused) this.#play(ms);
    this.effects.update(this.paused ? 0 : dt);
    this.#draw(this.paused ? 0 : dt);
    this.on.frame?.(ms);
  }

  #play(ms) {
    if (this.phase === "dead") {
      this.wait -= Math.min(ms, 100) / 1000;
      if (this.wait <= 0 || this.input.takeTap()) this.retry();
    }
    if (this.phase !== "ready" && this.phase !== "running") return;
    for (let left = this.#clock.advance(ms); left > 0; left--) {
      this.beforeTick?.(this.attempt.now.tick);
      const buttons = this.input.sample();
      if (this.phase === "ready") {
        if (!buttons) continue; // the run starts with the first press
        this.phase = "running";
      }
      for (const event of this.attempt.tick(buttons)) this.#happened(event, this.attempt.now);
      this.guide.tick(feetOf(this.attempt.now), this.attempt.now.stars);
      if (!this.attempt.running) return this.#clock.reset();
    }
  }

  #happened(event, state, watching = false) {
    const { effects, sound } = this;
    const { x, y } = feetOf(state);
    if (event.type === "jump") { effects.jumped(x, y, state.vx / 256); sound.jump(); }
    if (event.type === "land") { effects.landed(x, y, event.speed); sound.land(event.speed); }
    if (event.type === "spring") {
      const spring = this.renderer.springs.find((s) => Math.abs(s.x + 8 - x) < 14 && y > s.y && y < s.y + 34);
      effects.sprung(x, y, spring?.i);
      sound.spring();
    }
    if (event.type === "star") {
      const star = this.renderer.stars[event.n];
      effects.collected(star.x + 8, star.y + 8);
      sound.star(event.n);
      if (this.renderer.stars.every((_, n) => state.stars & (1 << n))) {
        for (const goal of this.renderer.goals) effects.lit(goal.x + 8, goal.y);
        sound.lit();
      }
      if (!watching) this.#split(state);
    }
    if (event.type === "dead" || event.type === "timeout") {
      effects.died(x, y - 8);
      sound.die();
      if (watching) return;
      this.phase = "dead";
      this.wait = RESPAWN_SECONDS;
      this.input.takeTap();
      this.on.death(event.cause ?? "timeout", state.tick);
    }
    if (event.type === "cleared") {
      effects.cleared(x, y);
      if (watching) return sound.clear(false);
      this.phase = "cleared";
      this.on.clear({ ticks: state.tick, inputs: this.attempt.inputs, stateHash: state.stateHash });
    }
  }

  /** Ahead of or behind the ghost, each time a star is taken. */
  #split(state) {
    const taken = this.renderer.stars.filter((_, n) => state.stars & (1 << n)).length;
    const theirs = this.ghost?.tickOfStar(taken);
    this.on.star({ taken, total: this.renderer.stars.length, gap: theirs === undefined ? undefined : state.tick - theirs });
  }

  #film(dt) {
    const { film } = this;
    const from = Math.floor(this.filmTick);
    this.filmTick += dt * TICKS_PER_SECOND * this.filmSpeed;
    const to = Math.min(Math.floor(this.filmTick), film.ticks);
    for (let tick = from + 1; tick <= to; tick++) {
      for (const event of film.events[tick]) this.#happened(event, film.states[tick], true);
    }
    if (this.filmTick > film.ticks + WATCH_END_SECONDS * TICKS_PER_SECOND) this.seek(0);
  }
  /** Jump to a tick of the run being watched. */
  seek(tick) {
    this.filmTick = tick;
    this.effects.clear();
    this.renderer.camera.jump();
  }

  #draw(dt) {
    const { attempt, effects, film, ghost, phase, renderer } = this;
    const time = performance.now() / 1000;
    const watching = phase === "watching";
    const fraction = watching ? this.filmTick % 1 : phase === "running" ? this.#clock.fraction : 1;
    const { before, now } = watching ? film.around(this.filmTick) : { before: attempt.before, now: attempt.now };
    const pose = phase === "cleared" || (watching && this.filmTick >= film.ticks) ? "cheer" : poseOf(now, time);
    const hero = bearBetween(before, now, watching && now === film.end && before === now ? 1 : fraction, pose);
    renderer.follow(hero, dt);

    const ghosts = [];
    if (!watching && ghost && this.ghostVisible && phase !== "ready") {
      // Drawn one tick behind its newest state, exactly like the player.
      const at = Math.max(0, now.tick - 1 + fraction);
      const step = ghost.around(at);
      const done = at >= ghost.ticks;
      ghosts.push(bearBetween(step.before, step.now, done ? 1 : at % 1, done ? "cheer" : poseOf(step.now, time), GHOST_ALPHA));
    }
    const { sim } = watching ? film : attempt;
    renderer.draw({
      starsTaken: now.stars,
      hazards: hazardsBetween(sim.hazards(before.tick), sim.hazards(now.tick), fraction),
      hero: phase === "dead" ? null : hero,
      ghosts, effects, time,
      arrow: this.guided && phase === "running" ? this.guide.arrow : null,
    });
  }
}
