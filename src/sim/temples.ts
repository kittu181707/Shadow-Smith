import {
  ALTAR, BANK, BEARING, HUB, THRONE, clamp, courtWidth, toLocal, toWorld, wrap,
} from './layout.js';
import { PACE, type Input, type Saga } from './saga.js';

export type Temple = {
  caught: string;
  flies?: boolean;
  setup?(g: Saga): void;
  step(g: Saga, dt: number, i: Input): void;
  flee(g: Saga, dt: number, i: Input): void;
  /** Put the escape back at its start. */
  restart(g: Saga): void;
  reset?(g: Saga): void;
  floor?(g: Saga): number;
  gravity?(g: Saga, i: Input): number;
  fallSpeed?(g: Saga, i: Input): number | undefined;
  glide?(g: Saga): boolean;
  airspace?(g: Saga, x: number, z: number): [number, number];
  solids?(g: Saga): [number, number, number][];
  block?(g: Saga): number | undefined;
  busyEscape?(g: Saga): boolean;
};
const place = (g: Saga, u: number, d: number) => {
  [g.x, g.z] = toWorld(g.chapter, u, d);
};
const spot = (g: Saga, u: number, d: number) => toWorld(g.chapter, u, d);

/** Lantern sentry: the stealth rules from the first checkpoint, reusable on any road. */
export class Sentry {
  u = 0;
  d = 22;
  yaw = 0; // 0 looks toward home
  speed = 0;
  lure = 0;
  phase = 0;
  lured: [number, number] = [1.05, 22];
  constructor(
    private route: (t: number) => [number, number, number],
    private reach = 9,
  ) {
    [this.u, this.d, this.yaw] = route(0);
  }
  distance(g: Saga) {
    const [u, d] = g.local;
    return Math.hypot(u - this.u, d - this.d);
  }
  facing(g: Saga) {
    const [u, d] = g.local;
    return Math.sin(this.yaw) * (u - this.u) - Math.cos(this.yaw) * (d - this.d);
  }
  watched(g: Saga) {
    const r = this.distance(g);
    return r < this.reach && this.facing(g) > r * 0.797;
  }
  audible(g: Saga) {
    const r = this.distance(g);
    return r < 5.6 && (g.y > 0.01 || g.speed > 3.1 || (!g.sneak && g.speed > 0.3 && r < 3.5));
  }
  step(g: Saga, dt: number, i: Input, toss?: [number, number]) {
    this.lure = Math.max(0, this.lure - dt);
    if (i.coin && toss && g.coins === 0 && this.distance(g) < 13 && g.mod !== 1) {
      this.lure = 10.5;
      g.coins = 12;
      g.touch = 0.32;
      this.lured = toss;
      g.emit('toss');
    }
    const bait = clamp((10.12 - this.lure) * 1.8, 0, 1);
    const turn = this.lure > 0 ? Math.min(bait, this.lure * 1.7) : 0;
    const ou = this.u,
      od = this.d;
    this.phase += dt * (1 - turn);
    const [ru, rd, ry] = this.route(this.phase);
    const k = 1 - Math.exp(-dt * (toss && Math.abs(toss[1] - rd) > 2 ? 1.6 : 4));
    this.u += (ru * (1 - turn) + this.lured[0] * turn - this.u) * k;
    this.d += (rd * (1 - turn) + this.lured[1] * turn - this.d) * k;
    this.speed = dt ? Math.hypot(this.u - ou, this.d - od) / dt : 0;
    this.yaw += wrap(ry * (1 - turn) + Math.sign(this.lured[0] || 1) * 1.64 * turn - this.yaw) * Math.min(1, dt * 6);
    const seen = this.watched(g),
      heard = this.audible(g);
    g.exposure = clamp(g.exposure + dt * ((seen ? 0.92 : 0) + (heard ? 1.12 : 0) - (seen || heard ? 0 : 0.5)), 0, 1);
    g.banner = seen ? 'IN SIGHT' : heard ? 'FOOTSTEPS HEARD' : this.lure > 0 ? 'DISTRACTED   ' + this.lure.toFixed(1) + ' s' : g.exposure > 0 ? 'SUSPICIOUS' : '';
    if (g.exposure >= 1) {
      g.stats.alarms++;
      g.fall('The sentry caught you.', 'seen');
    }
  }
}

// --- I. Iron --------------------------------------------------------------------------------------
export class Iron implements Temple {
  caught = 'The Iron Knight took back his heart.';
  guard = new Sentry((t) => [0.72 * Math.sin(t * 1.05), 22, 0.74 * Math.sin(1.05 * t + 1.3)]);
  key = false;
  picking = false;
  pins = 0;
  pickTime = 0;
  misses = 0;
  flash = 0;
  crane = { u: -4.6, d: 41, vu: 0, vd: 0, on: false, drop: 0, slips: 0 };
  open = 0; // how far the breastplate is torn away
  next = 0;
  get dial() {
    return 0.5 - 0.47 * Math.cos(this.pickTime * (1.94 + 0.28 * this.pins));
  }
  get notch() {
    return [0.32, 0.74, 0.45][this.pins] ?? 0.45;
  }
  get aligned() {
    return Math.abs(this.dial - this.notch) < 0.115;
  }
  canLift(g: Saga) {
    return g.sneak && this.guard.distance(g) < 2.12 && this.guard.facing(g) < 0.02 && g.y === 0;
  }
  solids(g: Saga): [number, number, number][] {
    const list: [number, number, number][] = [[0, THRONE, 1.5], [-6.6, 43, 0.4], [6.6, 43, 0.4], [-6.6, 41.6, 0.3], [6.6, 41.6, 0.3]];
    if (g.stage === 'road' || g.stage === 'puzzle') list.push([this.guard.u, this.guard.d, 0.74]);
    return list;
  }
  reset(g: Saga) {
    this.guard = new Sentry((t) => [0.72 * Math.sin(t * 1.05), 22, 0.74 * Math.sin(1.05 * t + 1.3)]);
    this.picking = this.crane.on = false;
    this.misses = this.crane.slips = 0;
    g.busy = false;
  }
  step(g: Saga, dt: number, i: Input) {
    this.flash = Math.max(0, this.flash - dt);
    if (g.stage === 'take') {
      this.open = Math.min(1, this.open + dt * 1.6);
      const near = g.nearLocal(0, 43.4, 1.9);
      g.banner = '';
      g.say('Steal the Iron core from his chest', near ? 'E   ·   Take it' : 'He is waking   ·   Hurry', spot(g, 0, 43.4), near);
      if ((near && i.use) || g.stageTime > 9) {
        if (!near) return g.fall('He woke before you reached him.');
        g.startEscape(0.88, PACE.chase, spot(g, 0, THRONE));
        this.next = 1.2;
      }
      return;
    }
    if (!this.crane.on && !this.picking) {
      this.guard.step(g, dt, i, [1.05, 22]);
      if (g.mode !== 'play') return;
    } else g.banner = '';
    const d = this.guard.distance(g);
    if (!this.key) {
      if (i.use && this.canLift(g)) {
        this.key = true;
        g.touch = 0.5;
        g.emit('key');
      }
      g.say(
        'Lift the sentry’s key',
        this.canLift(g)
          ? 'E   ·   Lift key'
          : d >= 13
            ? 'WASD   Move     /     Shift   Sprint     /     Approach the bridge'
            : this.guard.lure > 0
              ? 'Hold C   ·   Sneak behind the sentry on the left side of the bridge'
              : g.mod === 1
                ? 'No coins tonight   ·   Hold C and wait for him to look away'
                : g.coins > 0
                  ? 'Stay low   ·   Wait for another coin'
                  : 'F   ·   Toss a coin over the right parapet',
        spot(g, this.guard.u, this.guard.d),
        this.canLift(g),
      );
      return;
    }
    if (this.crane.on) return this.lift(g, dt, i);
    const near = g.nearLocal(0, ALTAR, PACE.reach);
    if (!this.picking) {
      g.say(
        'Unlock the magnetic crane',
        near ? 'E   ·   Pick the lock' : d < 6 ? 'Keep C held   ·   Slip past him toward the temple' : 'Reach the iron seal   ·   Shift to sprint',
        spot(g, 0, ALTAR),
        near,
      );
      if (near && i.use && g.y === 0) {
        this.picking = true;
        g.busy = true;
        g.face = Math.PI - BEARING[g.chapter];
        g.vx = g.vz = 0;
        g.emit('pick');
      }
      return;
    }
    g.busy = true;
    const was = this.aligned;
    this.pickTime += dt * (g.mod === 3 ? 1.35 : 1);
    g.say('Crack the iron seal', 'E   ·   Set the pin when the gold band turns green', undefined, this.aligned);
    if (!i.use || this.flash > 0) return;
    this.flash = 0.32;
    g.touch = 0.29;
    if (!this.aligned && !was) {
      g.emit('slip');
      if (++this.misses === 3) {
        g.stats.alarms++;
        g.fall('Three missed pins rang the alarm.', 'alarm');
      }
      return;
    }
    if (++this.pins < 3) {
      this.pickTime = 0;
      g.emit('pin');
      return;
    }
    this.picking = false;
    this.crane.on = true;
    g.go('puzzle');
    g.emit('crane');
  }
  private lift(g: Saga, dt: number, i: Input) {
    const c = this.crane;
    g.busy = true;
    c.vu += (clamp(i.right, -1, 1) * 2.7 - c.vu) * (1 - Math.exp(-dt * 2.4));
    c.vd += (clamp(i.forward, -1, 1) * 2.7 - c.vd) * (1 - Math.exp(-dt * 2.4));
    c.u = clamp(c.u + c.vu * dt, -5.4, 5.4);
    c.d = clamp(c.d + c.vd * dt, 39.6, 46.6);
    const off = Math.hypot(c.u, c.d - THRONE);
    const good = off < 0.85 && Math.hypot(c.vu, c.vd) < 1.5;
    g.say('Swing the magnet over the sleeping knight', good ? 'E   ·   Drop the magnet' : 'WASD   ·   Drive the crane, then let it settle', undefined, good);
    if (c.drop > 0) {
      c.drop -= dt;
      if (c.drop <= 0 && this.open > 0) {
        g.busy = c.on = false;
        g.go('take');
        g.emit('wake');
      }
      return;
    }
    if (!i.use) return;
    c.drop = 0.7;
    if (off < 1.05) {
      this.open = 0.02;
      g.emit('trap');
    } else {
      g.emit('slip');
      if (++c.slips >= 4) g.fall('The crash woke the whole temple.', 'alarm');
    }
  }
  flee(g: Saga, dt: number) {
    const [, d] = g.local;
    g.say('Lure the knight to the magnet', d < 26 ? 'Sprint home   ·   Knight ' + Math.ceil(g.gap) + ' m behind   ·   Q  Look back' : 'Iron follows iron   ·   Jump the flying blades', spot(g, 0, 10.9));
    this.next -= dt;
    // Everything metal wants the core in your hands.
    if (this.next <= 0 && d > 17) {
      this.next = 1.25;
      const ahead = clamp(d - 1.05 * Math.max(3, g.speed), HUB + 1, 44);
      const side = g.random() < 0.5 ? -1 : 1;
      const cart = d > 33 && g.random() < 0.35;
      const w = cart ? 9 : 7.5;
      const [x, z] = spot(g, side * w, ahead),
        [tx, tz] = spot(g, -side * w, ahead - 0.4);
      g.hazard(cart ? 'cart' : 'sword', x, z, tx, tz, cart ? 0.95 : 0.7, 0.75, cart ? 1.25 : 0.72);
    }
  }
  restart(g: Saga) {
    place(g, 2, 41.5);
    this.next = 1.2;
    g.startEscape(1.1, PACE.chase, spot(g, 0, THRONE));
  }
}

// --- II. Helium -----------------------------------------------------------------------------------
export const PERCHES: [u: number, d: number, y: number, r: number][] = [
  [-5.4, 36.6, 2.7, 1.5],
  [-2.9, 41.2, 5.2, 1.5],
  [2.9, 42.4, 7.6, 1.5],
  [0.2, 45, 10.2, 1.9],
];
export const DRAFTS: [u: number, d: number, from: number, to: number][] = [
  [-6.6, 34.2, 0, 3.6],
  [-4.9, 39.3, 1.5, 6.1],
  [0.1, 41.1, 3.8, 8.5],
  [2.5, 44.9, 6.2, 11.2],
];
export const MILLS = [27.5, 19];
export class Helium implements Temple {
  caught = 'The serpent carried you off.';
  flies = true;
  gust = { t: 0, dir: 1, next: 5 };
  serpent = { x: 0, y: 8, z: 0, a: 0 };
  light = false;
  blade(k: number) {
    return this.time * (k ? -1.25 : 1.05) + k;
  }
  time = 0;
  setup(g: Saga) {
    this.circle(g, 0);
  }
  solids(g: Saga): [number, number, number][] {
    // The pillars holding the ledges up, for anyone below them.
    return PERCHES.filter(([, , y]) => g.y < y - 0.5).map(([u, d], i) => [u, d, i === 3 ? 1.75 : 0.85]);
  }
  private circle(g: Saga, dt: number) {
    this.serpent.a += dt * 0.55;
    const s = this.serpent,
      [x, z] = spot(g, Math.sin(s.a) * 10, 43 + Math.cos(s.a) * 7);
    s.x = x;
    s.z = z;
    s.y = 7.4 + 3 * Math.sin(s.a * 0.7);
  }
  floor(g: Saga) {
    if (g.stage === 'escape' && this.light) return this.ground(g);
    const [u, d] = g.local;
    let f = 0;
    for (const [pu, pd, py, r] of PERCHES) if (Math.hypot(u - pu, d - pd) < r && g.y >= py - 0.32) f = Math.max(f, py);
    return f;
  }
  private ground(g: Saga) {
    const [u, d] = g.local;
    const r = Math.hypot(g.x, g.z);
    if (r < HUB || (d > BANK && Math.abs(u) < 12) || (Math.abs(u) < 2.6 && d > 0)) return 0;
    return -7;
  }
  draft(g: Saga) {
    const [u, d] = g.local;
    return DRAFTS.find(([a, b, from, to]) => Math.hypot(u - a, d - b) < 1.35 && g.y >= from - 0.1 && g.y < to);
  }
  gravity(g: Saga, i: Input) {
    if (g.stage === 'escape') return this.light ? (i.sneak ? 9 : 2.4) : 18;
    if (this.draft(g)) return g.vy < 4.2 ? -13 : 0;
    const [, d] = g.local;
    return d > BANK ? 8.5 : 18;
  }
  fallSpeed(g: Saga, i: Input) {
    if (g.stage === 'escape' && this.light) return i.sneak ? 3.6 : i.jump ? 0.6 : 1.15;
    const [, d] = g.local;
    return d > BANK ? 4.2 : undefined;
  }
  glide(g: Saga) {
    return g.stage === 'escape' && this.light;
  }
  airspace(g: Saga, x: number, z: number): [number, number] {
    const [u, d] = toLocal(g.chapter, x, z);
    if (d < HUB && g.y < 1) {
      this.light = false;
      return g.solid(x, z, 0.3);
    }
    return spot(g, clamp(u, -9.5, 9.5), clamp(d, 1, 46.5));
  }
  step(g: Saga, dt: number, i: Input) {
    this.time += dt;
    this.circle(g, dt);
    g.banner = '';
    const [, d] = g.local;
    if (g.stage === 'road') {
      g.say('Cross to the Whispering Hills', 'Take the pale road   ·   The serpent never lands', spot(g, 0, 32));
      if (d > BANK) {
        g.go('puzzle');
      }
      return;
    }
    if (g.stageTime > 7) g.ringBell();
    // Gusts are announced by the bells, then try to throw you off your perch.
    const w = this.gust;
    w.next -= dt;
    if (w.next <= 0) {
      w.t = 2.3;
      w.next = 8.5;
      w.dir = g.random() < 0.5 ? -1 : 1;
      g.emit('gust');
    }
    w.t = Math.max(0, w.t - dt);
    if (w.t > 0) g.banner = w.t > 1.3 ? 'A GUST IS COMING   ·   HOLD C TO BRACE' : 'HOLD ON';
    if (w.t > 0 && w.t < 1.1 && !g.sneak) {
      const [ux, uz] = [Math.cos(BEARING[g.chapter]), Math.sin(BEARING[g.chapter])];
      const [nx, nz] = g.solid(g.x + ux * w.dir * 3.1 * dt, g.z + uz * w.dir * 3.1 * dt, 0.3);
      g.x = nx;
      g.z = nz;
    }
    const at = PERCHES.reduce((n, p, k) => (g.y >= p[2] - 0.4 ? k + 1 : n), 0);
    const near = at === 4 && g.nearLocal(0.2, 45, 1.7) && g.y > 9.8;
    const goal = at < 4 ? DRAFTS[at] : PERCHES[3];
    g.say(
      'Ride the wind to the bell tower',
      near ? 'E   ·   Steal the Helium core' : this.draft(g) ? 'Steer onto the ledge as you rise' : at === 0 ? 'Step into the rising light' : 'Next updraft   ·   Space jumps far up here',
      spot(g, goal[0], goal[1]),
      near,
    );
    if (near && i.use) {
      this.light = true;
      w.next = 2;
      w.t = 0;
      g.startEscape(1, PACE.chase * 0.97, [this.serpent.x, this.serpent.z], this.serpent.y);
    }
  }
  flee(g: Saga, dt: number) {
    this.time += dt;
    const [u, d] = g.local;
    const c = g.chaser;
    [this.serpent.x, this.serpent.y, this.serpent.z] = [c.x, c.y, c.z];
    g.banner = '';
    if (!this.light) {
      g.say('Lure the serpent to the bellows', 'Run   ·   Serpent ' + Math.ceil(g.gap) + ' m behind', spot(g, 0, 10.9));
      return;
    }
    if (g.y <= 0.01 && d < HUB) {
      this.light = false;
      return;
    }
    const w = this.gust;
    w.next -= dt;
    if (w.next <= 0) {
      w.t = 1.9;
      w.next = 3.4;
      w.dir = g.random() < 0.5 ? -1 : 1;
      g.emit('gust');
    }
    w.t = Math.max(0, w.t - dt);
    if (w.t > 0 && w.t < 1.1) {
      const k = 2.6 * w.dir * dt;
      g.x += Math.cos(BEARING[g.chapter]) * k;
      g.z += Math.sin(BEARING[g.chapter]) * k;
    }
    if (w.t > 0) g.banner = w.dir > 0 ? 'GUST   →' : '←   GUST';
    MILLS.forEach((md, k) => {
      if (Math.abs(d - md) > 0.55 || g.safe > 0) return;
      const a = Math.atan2(u, g.y + 0.9 - 4.2),
        r = Math.hypot(u, g.y + 0.9 - 4.2);
      if (r > 4.1) return;
      const near = Math.abs(wrap((a - this.blade(k)) * 4)) / 4;
      if (near * r < 0.42) {
        g.vy = -2;
        g.vx *= -0.4;
        g.vz *= -0.4;
        g.hurt(1, 'The mill threw you into the gorge.', 0.8);
      }
    });
    g.say('Glide home, lighter than air', 'Sprint  ·  Drift     /     Hold C  ·  Drop     /     Slip between the sails', spot(g, 0, 10.9));
    if (g.y < -5) g.fall('You drifted into the gorge.');
  }
  restart(g: Saga) {
    this.light = true;
    this.gust = { t: 0, dir: 1, next: 2 };
    const [pu, pd, py] = PERCHES[3];
    place(g, pu, pd);
    g.y = py;
    g.startEscape(1.3, PACE.chase * 0.97, spot(g, -8, 49), 9);
  }
  busyEscape(g: Saga) {
    return g.y > 1.4;
  }
}

// --- III. Copper ----------------------------------------------------------------------------------
export const CONDUCTORS: [u: number, d: number, answer: number][] = [
  [-6.2, 34.8, 2],
  [6, 37.4, 1],
  [-5.6, 41.6, 3],
];
/** Where each conductor throws its current at each of four settings. Setting === answer continues the chain. */
export function throws(k: number, turn: number): [number, number] {
  const [u, d, answer] = CONDUCTORS[k];
  const next: [number, number] = k < 2 ? [CONDUCTORS[k + 1][0], CONDUCTORS[k + 1][1]] : [7.4, 44];
  const a = Math.atan2(next[0] - u, next[1] - d) + (turn - answer) * (Math.PI / 2);
  const len = turn === answer ? Math.hypot(next[0] - u, next[1] - d) : 4.2;
  return [u + Math.sin(a) * len, d + Math.cos(a) * len];
}
export const ROD: [number, number] = [1.7, 28.2];
export const DRAW = 24.4;
export class Copper implements Temple {
  caught = 'The Thunder Stag ran you down.';
  turn = [0, 0, 0];
  spin = [0, 0, 0];
  next = 3;
  kneel = 0;
  bridge = 1; // 1 lowered, 0 raised
  powered = false;
  rod = 0;
  get done() {
    return CONDUCTORS.every(([, , a], k) => this.turn[k] === a);
  }
  chain() {
    let n = 0;
    while (n < 3 && this.turn[n] === CONDUCTORS[n][2]) n++;
    return n;
  }
  solids(): [number, number, number][] {
    return [...CONDUCTORS.map(([u, d]): [number, number, number] => [u, d, 0.75]), [ROD[0], ROD[1], 0.35], [0, 44.6, 1.3]];
  }
  block(g: Saga) {
    return g.stage === 'escape' && this.bridge < 0.95 ? DRAW : undefined;
  }
  private storm(g: Saga, dt: number, every: number, warn: number) {
    this.next -= dt;
    if (this.next > 0) return;
    this.next = every;
    const x = g.x + g.vx * 0.35,
      z = g.z + g.vz * 0.35;
    g.hazard('bolt', x, z, x, z, 1.3, warn, 0.22);
  }
  step(g: Saga, dt: number, i: Input) {
    const [, d] = g.local;
    g.banner = '';
    if (g.stage === 'road') {
      g.say('Climb to the Temple of Thunder', 'Follow the green fires   ·   Move when the ground glows', spot(g, 0, 32));
      if (d > 17) this.storm(g, dt, 2.6, 1.15);
      if (d > BANK) g.go('puzzle');
      return;
    }
    if (g.stage === 'puzzle') {
      if (g.stageTime > 6) g.ringBell();
      this.storm(g, dt, 3.4, 1.2);
      const n = this.chain();
      const k = CONDUCTORS.findIndex(([u, dd]) => g.nearLocal(u, dd, 1.9));
      g.say(
        'Turn the current away from the stag   ·   ' + n + ' / 3',
        k >= 0 ? 'E   ·   Turn the conductor' : 'Each conductor must throw its light to the next',
        n < 3 ? spot(g, CONDUCTORS[n][0], CONDUCTORS[n][1]) : undefined,
        k >= 0,
      );
      if (k >= 0 && i.use) {
        this.turn[k] = (this.turn[k] + 1) % 4;
        g.touch = 0.3;
        g.emit(this.turn[k] === CONDUCTORS[k][2] ? 'pin' : 'conductor');
        if (this.done) {
          g.go('take');
          g.emit('melt');
        }
      }
      return;
    }
    this.kneel = Math.min(1, this.kneel + dt * 0.9);
    const near = g.nearLocal(0, 43.2, 1.9);
    g.say('Steal the Copper core from his crown', near ? 'E   ·   Take it' : 'He kneels without his storm', spot(g, 0, 43.2), near);
    if (near && i.use) this.leave(g, 2.6);
  }
  private leave(g: Saga, delay: number) {
    this.bridge = 0;
    this.powered = false;
    this.next = 1.6;
    g.startEscape(delay, PACE.chase * 0.98, spot(g, 0, 45));
    g.emit('bridge');
  }
  flee(g: Saga, dt: number) {
    const [, d] = g.local;
    this.kneel = Math.max(0, this.kneel - dt);
    this.rod = Math.max(0, this.rod - dt);
    this.storm(g, dt, this.powered ? 1.9 : 1.5, this.powered ? 1 : 0.95);
    const [rx, rz] = spot(g, ...ROD);
    if (!this.powered)
      for (const h of g.hazards)
        if (h.kind === 'bolt' && h.t >= h.warn && Math.hypot(h.x - rx, h.z - rz) < 3.1) {
          this.powered = true;
          this.rod = 1.2;
          g.emit('spark');
          g.emit('bridge');
        }
    if (this.powered) this.bridge = Math.min(1, this.bridge + dt * 1.5);
    if (!this.powered) g.say('The bridge is up. Lightning can lower it', d < 34 ? 'Draw a bolt onto the copper rod, then step clear' : 'It strikes where you stand   ·   Reach the copper rod', [rx, rz], d < 31.5);
    else g.say('Lure the stag to the pillars', 'Run   ·   Stag ' + Math.ceil(g.gap) + ' m behind   ·   Keep moving', spot(g, 0, 10.9));
  }
  restart(g: Saga) {
    place(g, 2, 40.6);
    this.leave(g, 3.2);
  }
}

// --- IV. Gallium ----------------------------------------------------------------------------------
export const SHUTTERS: [number, number][] = [
  [-7.4, 35.6],
  [7.6, 38.6],
  [-6.8, 43.6],
];
export const FOCUS: [number, number] = [0.4, 41.4];
export const GATES = [27.4, 22.2, 17];
export class Gallium implements Temple {
  caught = 'The Liquid Knight closed over you.';
  guard = this.makeGuard();
  open = [0, 0, 0];
  melt = 0;
  hunt = false;
  hx = 0;
  hz = 0;
  pulse = 0;
  wave = 3.6;
  will = 1;
  gates = [0, 0, 0]; // 0 up, 1 shut
  private makeGuard() {
    return new Sentry((t) => {
      const a = t * 0.42;
      return [4.6 * Math.sin(a), 39.8 + 3.4 * Math.cos(a), wrap(Math.PI - Math.atan2(4.6 * Math.cos(a), -3.4 * Math.sin(a)))];
    }, 8);
  }
  solids(): [number, number, number][] {
    return SHUTTERS.map(([u, d]) => [u, d, 0.6]);
  }
  reset(g: Saga) {
    this.guard = this.makeGuard();
    this.hunt = false;
    this.pulse = 0;
    g.busy = false;
  }
  step(g: Saga, dt: number, i: Input) {
    const [u, d] = g.local;
    g.banner = '';
    if (g.stage === 'road') {
      g.say('Enter the Weeping Mountain', 'Follow the silver fires   ·   Stay out of his mirror', spot(g, 0, 32));
      if (d > BANK) g.go('puzzle');
      return;
    }
    if (g.stage === 'take') {
      this.melt = Math.min(1, this.melt + dt * 1.1);
      const [mx, mz] = spot(g, this.guard.u, this.guard.d);
      const near = g.near(mx, mz, 1.9);
      g.say('Take the Gallium core before he sets', near ? 'E   ·   Take it' : 'He is only a puddle now', [mx, mz], near);
      if (near && i.use) {
        this.hx = mx;
        this.hz = mz;
        this.leave(g, 2.2);
      }
      return;
    }
    if (g.stageTime > 8) g.ringBell();
    const lit = this.open.filter((o) => o >= 1).length;
    if (lit < 3) {
      const toss: [number, number] = [clamp(-Math.sign(u || 1) * 6, -7, 7), clamp(d + 3, 34, 44)];
      this.guard.step(g, dt, i, toss);
      if (g.mode !== 'play') return;
      const k = SHUTTERS.findIndex(([a, b], n) => this.open[n] < 1 && g.nearLocal(a, b, 1.7));
      const goal = this.open.findIndex((o) => o < 1);
      g.busy = false;
      if (k >= 0 && i.hold) {
        g.busy = true;
        g.touch = 0.4;
        this.open[k] = Math.min(1, this.open[k] + dt / 1.5);
        if (this.open[k] >= 1) {
          g.emit('shutter');
          g.busy = false;
          this.guard.lure = 0;
        }
      }
      g.say(
        'Open the shutters to the light   ·   ' + lit + ' / 3',
        k >= 0 ? 'Hold  E   ·   Crank the shutter' : 'Hold C to sneak     /     F  ·  Toss a coin to turn him',
        spot(g, ...SHUTTERS[goal]),
        k >= 0,
      );
      return;
    }
    // All three beams meet. Make him walk through them.
    if (!this.hunt) {
      this.hunt = true;
      g.emit('roar');
    }
    g.exposure = 0;
    g.banner = 'HE SEES YOU';
    const [gx, gz] = spot(g, this.guard.u, this.guard.d);
    const dx = g.x - gx,
      dz = g.z - gz,
      l = Math.hypot(dx, dz);
    const v = 3.9 * g.assist;
    const [nu, nd] = toLocal(g.chapter, gx + (dx / Math.max(l, 0.01)) * v * dt, gz + (dz / Math.max(l, 0.01)) * v * dt);
    this.guard.yaw = wrap(Math.atan2(dx, dz) + BEARING[g.chapter]);
    this.guard.speed = v;
    this.guard.u = nu;
    this.guard.d = nd;
    g.say('Lead him through the crossed light', 'Keep the bright circle between you', spot(g, ...FOCUS), true);
    if (Math.hypot(nu - FOCUS[0], nd - FOCUS[1]) < 1.7) {
      g.go('take');
      g.emit('melt');
    } else if (l < 1.2) g.fall(this.caught);
  }
  private leave(g: Saga, delay: number) {
    this.wave = 3.2;
    this.pulse = 0;
    this.will = 1;
    this.gates = [0, 0, 0];
    g.startEscape(delay, PACE.chase * 0.93, [this.hx, this.hz]);
  }
  flee(g: Saga, dt: number, i: Input) {
    const [, d] = g.local;
    this.melt = Math.max(0, this.melt - dt * 0.6);
    this.wave -= dt;
    if (this.wave <= 0) {
      this.wave = 5.4;
      this.pulse = 1.5;
      g.emit('melt');
    }
    this.pulse = Math.max(0, this.pulse - dt);
    const chosen = i.sneak && this.will > 0.05;
    this.will = clamp(this.will + dt * (chosen ? -0.42 : 0.3), 0, 1);
    const pour = this.pulse > 0 || chosen || GATES.some((k, n) => this.gates[n] > 0.5 && Math.abs(d - k) < 0.7 && g.liquid > 0.5);
    g.liquid = clamp(g.liquid + dt * (pour ? 5.5 : -4), 0, 1);
    GATES.forEach((k, n) => {
      if (d - k < 5.5) {
        if (this.gates[n] === 0) g.emit('gate');
        this.gates[n] = Math.min(1, this.gates[n] + dt * 2.6);
      }
    });
    const ahead = GATES.findIndex((k, n) => d > k && this.gates[n] > 0);
    g.say('Lure the Liquid Knight to the heat lamp', ahead >= 0 ? 'Hold C   ·   Pour yourself under the gate' : 'Knight ' + Math.ceil(g.gap) + ' m behind   ·   The core keeps melting you', spot(g, 0, 10.9), ahead >= 0);
  }
  block(g: Saga) {
    if (g.stage !== 'escape' || g.liquid > 0.5) return undefined;
    const [, d] = g.local;
    return GATES.find((k, n) => this.gates[n] > 0.5 && Math.abs(d - k) < 1);
  }
  restart(g: Saga) {
    place(g, 2, 41);
    [this.hx, this.hz] = spot(g, 0, 45);
    this.leave(g, 1.4);
  }
}

// --- V. Neon --------------------------------------------------------------------------------------
export const LAMPS: [number, number][] = [
  [-6.4, 34.6],
  [5.6, 34.2],
  [8, 39.6],
  [-7.8, 40.4],
  [4.4, 44],
];
export class Neon implements Temple {
  caught = 'The Blind Queen felt your light.';
  flies = true;
  lit = [true, true, true, true, true];
  order = [2, 0, 4, 1, 3];
  queen = { x: 0, z: 0, y: 1.6, yaw: 0, speed: 0, at: 1, wait: 3 };
  decoy: { x: number; z: number; t: number } | undefined;
  dark = 0;
  charge = 1;
  setup(g: Saga) {
    for (let k = 4; k > 0; k--) {
      const j = Math.floor(g.random() * (k + 1));
      [this.order[k], this.order[j]] = [this.order[j], this.order[k]];
    }
    [this.queen.x, this.queen.z] = spot(g, 0, 45);
    this.queen.at = this.order[2];
  }
  solids(): [number, number, number][] {
    return LAMPS.map(([u, d]) => [u, d, 0.55]);
  }
  get count() {
    return this.lit.filter((l) => !l).length;
  }
  reset(g: Saga) {
    [this.queen.x, this.queen.z] = spot(g, 0, 45);
    this.queen.wait = 3;
    this.decoy = undefined;
  }
  private drift(g: Saga, dt: number, tx: number, tz: number, v: number) {
    const q = this.queen;
    const dx = tx - q.x,
      dz = tz - q.z,
      l = Math.hypot(dx, dz);
    const k = Math.min(1, (v * dt) / Math.max(l, 0.01));
    q.x += dx * k;
    q.z += dz * k;
    q.speed += ((l > 0.4 ? v : 0) - q.speed) * Math.min(1, dt * 4);
    if (l > 0.3) q.yaw += wrap(Math.atan2(dx, dz) - q.yaw) * Math.min(1, dt * 3);
    void g;
    return l;
  }
  step(g: Saga, dt: number, i: Input) {
    const [, d] = g.local;
    g.banner = '';
    if (this.decoy && (this.decoy.t -= dt) <= 0) this.decoy = undefined;
    const q = this.queen;
    if (g.stage === 'road') {
      g.say('Enter the Temple of Eternal Night', 'Follow the red inscriptions   ·   She has no eyes. She feels light', spot(g, 0, 32));
      if (d > BANK) g.go('puzzle');
      return;
    }
    if (g.stageTime > 9 && g.stage === 'puzzle') g.ringBell();
    if (i.coin && g.coins === 0 && g.mod !== 1) {
      const a = g.yaw;
      const [cx, cz] = g.solid(g.x + Math.sin(a) * 8, g.z - Math.cos(a) * 8, 0.3);
      this.decoy = { x: cx, z: cz, t: 6.5 };
      g.coins = 7;
      g.touch = 0.3;
      g.emit('decoy');
    }
    // She hovers from lamp to lamp, drawn to whatever still burns.
    if (this.decoy) this.drift(g, dt, this.decoy.x, this.decoy.z, 3.6);
    else {
      const [lx, lz] = this.count === 5 ? spot(g, 0, 45.5) : spot(g, ...LAMPS[q.at]);
      if (this.drift(g, dt, lx, lz, 1.9) < 1.9) {
        q.wait -= dt;
        if (q.wait <= 0 || !this.lit[q.at]) {
          const burning = this.lit.map((l, k) => (l ? k : -1)).filter((k) => k >= 0 && k !== q.at);
          if (burning.length) q.at = burning[Math.floor(g.random() * burning.length)];
          q.wait = 3.4;
        }
      }
    }
    const reach = g.sneak ? 2 : g.speed > 3.1 ? 4.9 : 3.3;
    const near = Math.hypot(q.x - g.x, q.z - g.z);
    g.exposure = clamp(g.exposure + dt * (near < reach ? 0.95 : -0.45), 0, 1);
    g.banner = near < reach ? 'SHE FEELS YOUR GLOW' : g.exposure > 0 ? 'SUSPICIOUS' : this.decoy ? 'FOLLOWING THE FLARE' : '';
    if (g.exposure >= 1) {
      g.stats.alarms++;
      return g.fall(this.caught, 'seen');
    }
    if (g.stage === 'take') {
      this.dark = Math.min(1, this.dark + dt * 0.5);
      const at = g.nearLocal(0, ALTAR, PACE.reach);
      g.say('Steal the Neon core', at ? 'E   ·   Take it' : 'The altar is dark   ·   Go quietly', spot(g, 0, ALTAR), at);
      if (at && i.use) this.leave(g, 1.5);
      return;
    }
    const want = this.order[this.count];
    const k = LAMPS.findIndex(([a, b], n) => this.lit[n] && g.nearLocal(a, b, 1.7));
    g.say(
      'Put out the lamps in the order of the stars   ·   ' + this.count + ' / 5',
      k >= 0 ? 'E   ·   Snuff the lamp' : 'Match the sign in the sky     /     F  ·  Throw a flare to draw her off',
      spot(g, ...LAMPS[want]),
      k >= 0,
    );
    if (k >= 0 && i.use) {
      g.touch = 0.3;
      if (k === want) {
        this.lit[k] = false;
        g.emit('snuff');
        if (this.count === 5) g.go('take');
      } else {
        this.lit = [true, true, true, true, true];
        q.at = k;
        q.wait = 4;
        g.clean = false;
        g.emit('slip');
      }
    }
  }
  private leave(g: Saga, delay: number) {
    this.dark = 1;
    this.charge = 1;
    this.decoy = undefined;
    g.startEscape(delay, 6.9, [this.queen.x, this.queen.z], 1.6);
  }
  flee(g: Saga, dt: number, i: Input) {
    const c = g.chaser,
      q = this.queen;
    [q.x, q.z, q.yaw] = [c.x, c.z, c.yaw];
    q.speed = c.delay > 0 ? 0 : 6;
    this.charge = Math.min(1, this.charge + dt / 3.6);
    if (this.decoy && ((this.decoy.t -= dt) <= 0 || Math.hypot(this.decoy.x - c.x, this.decoy.z - c.z) < 0.6)) {
      if (this.decoy.t > 0) c.stun = 1.5;
      this.decoy = undefined;
    }
    c.lure = this.decoy ? [this.decoy.x, this.decoy.z] : undefined;
    if (i.coin && this.charge >= 1) {
      this.charge = 0;
      // Your glow jumps to a stone behind you.
      const [u, d] = g.local;
      const [cu, cd] = toLocal(g.chapter, c.x, c.z);
      const away = clamp((d + cd) / 2 + 1.5, HUB + 0.5, 44);
      const [x, z] = spot(g, clamp(cu > u ? -1.8 : 1.8, -courtWidth(away), courtWidth(away)), away);
      this.decoy = { x, z, t: 2.4 };
      g.touch = 0.3;
      g.emit('decoy');
    }
    g.banner = this.decoy ? 'YOUR GLOW IS ELSEWHERE' : g.gap < 6 ? 'SHE IS CLOSE' : '';
    g.say(
      'Lure the Blind Queen to the rune fence',
      this.charge >= 1 ? 'F   ·   Throw your glow away from you' : 'Run dark   ·   Your glow returns in ' + ((1 - this.charge) * 3.6).toFixed(1) + ' s',
      spot(g, 0, 10.9),
      this.charge >= 1 && g.gap < 8,
    );
  }
  restart(g: Saga) {
    place(g, 0, 36.6);
    [this.queen.x, this.queen.z] = spot(g, 0, 46);
    this.leave(g, 1.7);
  }
}

export const TEMPLES: (() => Temple)[] = [() => new Iron(), () => new Helium(), () => new Copper(), () => new Gallium(), () => new Neon()];
