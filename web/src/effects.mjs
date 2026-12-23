// Presentation only: dust, bursts, squash and shake. Nothing here can change a run.
import { COLOR } from "./sprites.mjs";

const GRAVITY = 420; // art pixels per second squared
const REST_RATE = 13; // how fast squash returns to normal

export class Effects {
  constructor({ calm }) {
    this.calm = calm; // the visitor asked for less motion
    this.clear();
  }
  clear() {
    this.particles = [];
    this.squash = 0; // above 0 is tall and thin, below 0 is flat and wide
    this.trauma = 0;
    this.springs = new Map(); // tile index -> seconds since it fired
    this.time = 0;
  }

  update(dt) {
    this.time += dt;
    this.squash *= Math.exp(-REST_RATE * dt);
    this.trauma = Math.max(0, this.trauma - dt * 3);
    for (const [tile, age] of this.springs) {
      if (age > 0.5) this.springs.delete(tile);
      else this.springs.set(tile, age + dt);
    }
    for (const p of this.particles) {
      p.age += dt;
      p.vy += GRAVITY * p.weight * dt;
      p.vx *= Math.exp(-p.drag * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
  }

  get scale() {
    return { x: 1 - this.squash * 0.75, y: 1 + this.squash };
  }
  get shake() {
    if (this.calm || this.trauma === 0) return { x: 0, y: 0 };
    const size = 5 * this.trauma ** 2;
    return { x: Math.sin(this.time * 71) * size, y: Math.sin(this.time * 83 + 2) * size };
  }
  /** 0 pressed to 1 thrown out, for the spring on a tile. */
  springStretch(tile) {
    const age = this.springs.get(tile);
    return age === undefined ? 0 : Math.exp(-age * 7) * Math.abs(Math.cos(age * 22));
  }

  #burst(count, make) {
    for (let n = 0; n < (this.calm ? Math.ceil(count / 3) : count); n++) {
      this.particles.push({ age: 0, life: 0.5, size: 2, weight: 1, drag: 1, vx: 0, vy: 0, color: COLOR.white, ...make(n) });
    }
  }
  #dust(x, y, count, push, spread) {
    this.#burst(count, (n) => ({
      x: x + between(-4, 4), y: y - between(0, 2), life: between(0.2, 0.42), size: between(0, 1) > 0.5 ? 3 : 2,
      vx: (n % 2 ? 1 : -1) * between(8, spread) + push, vy: -between(6, 26), weight: 0.05, drag: 5,
      color: n % 3 ? "#e9efe2" : COLOR.mossLight,
    }));
  }

  // Feet at x, y in art pixels.
  jumped(x, y, vx) {
    this.squash = 0.24;
    this.#dust(x, y, 6, -vx * 12, 34);
  }
  landed(x, y, speed) {
    const force = Math.min(1, Math.max(0, speed) / 1536);
    this.squash = -0.1 - 0.2 * force;
    this.#dust(x, y, Math.round(3 + force * 9), 0, 30 + force * 50);
  }
  sprung(x, y, tile) {
    this.squash = 0.36;
    if (tile !== undefined) this.springs.set(tile, 0);
    this.#burst(8, () => ({
      x: x + between(-6, 6), y, vx: between(-40, 40), vy: -between(40, 120), life: between(0.25, 0.5), weight: 0.4,
      color: Math.random() > 0.5 ? COLOR.aquaLight : COLOR.aqua,
    }));
  }
  collected(x, y) {
    this.#burst(12, (n) => {
      const angle = (n / 12) * Math.PI * 2;
      return {
        x, y, vx: Math.cos(angle) * 75, vy: Math.sin(angle) * 75, weight: 0, drag: 4, life: 0.45,
        color: n % 2 ? COLOR.goldLight : COLOR.gold,
      };
    });
  }
  /** The last firefly is in and the lantern lights up. */
  lit(x, y) {
    this.#burst(22, (n) => {
      const angle = (n / 22) * Math.PI * 2;
      return {
        x: x + Math.cos(angle) * 8, y: y + Math.sin(angle) * 8, vx: Math.cos(angle) * 55, vy: Math.sin(angle) * 55 - 25,
        life: between(0.5, 0.9), weight: 0, drag: 2.5, color: n % 2 ? COLOR.goldLight : COLOR.white,
      };
    });
  }
  died(x, y) {
    this.trauma = 0.6;
    this.#burst(26, (n) => {
      const angle = (n / 26) * Math.PI * 2 + between(-0.2, 0.2);
      const speed = between(40, 150);
      return {
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 40, life: between(0.3, 0.6), drag: 2,
        weight: 0.6, size: n % 3 ? 3 : 2, color: [COLOR.fur, COLOR.white, COLOR.shade, COLOR.redLight][n % 4],
      };
    });
  }
  cleared(x, y) {
    this.#burst(46, (n) => ({
      x: x + between(-6, 6), y: y - between(0, 14), vx: between(-120, 120), vy: -between(90, 250), life: between(0.7, 1.5),
      weight: 0.55, drag: 1.4, size: n % 3 ? 2 : 3, color: [COLOR.gold, COLOR.goldLight, COLOR.white, COLOR.aqua][n % 4],
    }));
  }
}

const between = (low, high) => low + Math.random() * (high - low);
