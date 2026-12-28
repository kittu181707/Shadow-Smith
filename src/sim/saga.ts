// The whole adventure as one deterministic simulation. No rendering, no DOM: the same code runs in
// the game, in the tests and at any frame rate.
import {
  ALTAR, BANK, BEARING, BRIDGE, COURT, ELEMENTS, HIDEOUT, HUB, SOCKETS, SOLID, THRONE, TRAPS, TRAP_D,
  clamp, confine, courtWidth, lerp, pushHouse, rng, siteAt, toLocal, toWorld, wrap, ANVIL,
} from './layout.js';
import { TEMPLES, type Temple } from './temples.js';
import { King } from './king.js';

export type Input = {
  right: number;
  forward: number;
  sprint: boolean;
  jump: boolean;
  use: boolean;
  hold: boolean;
  sneak: boolean;
  coin: boolean;
  strike: boolean;
};
export const IDLE: Input = { right: 0, forward: 0, sprint: false, jump: false, use: false, hold: false, sneak: false, coin: false, strike: false };

export type Cue =
  | 'start' | 'toss' | 'key' | 'pick' | 'pin' | 'slip' | 'seen' | 'alarm' | 'jump' | 'land' | 'steal' | 'wake'
  | 'trap' | 'bank' | 'restore' | 'caught' | 'hurt' | 'swing' | 'bonk' | 'capture' | 'bell' | 'glass' | 'grab'
  | 'lost' | 'return' | 'knock' | 'thunder' | 'spark' | 'gust' | 'conductor' | 'shutter' | 'melt' | 'snuff'
  | 'decoy' | 'tooFar' | 'hammer' | 'miss' | 'forged' | 'slam' | 'roar' | 'strip' | 'cut' | 'dawn' | 'crane'
  | 'sword' | 'bridge' | 'page' | 'laugh' | 'gate' | 'bolt';

export type Mode = 'title' | 'cut' | 'play' | 'down' | 'won';
export type Stage = 'road' | 'puzzle' | 'take' | 'escape' | 'bank' | 'raid' | 'recover' | 'forge' | 'invasion' | 'king' | 'heart' | 'sever';
export type CutId = 'intro' | 'arrive' | 'wake' | 'restore' | 'beat' | 'forged' | 'king' | 'dawn';
export const CUT_TIME: Record<CutId, number> = { intro: 33, arrive: 4.2, wake: 1.6, restore: 5.4, beat: 9, forged: 12, king: 7, dawn: 38 };

export const PACE = { walk: 2.48, sneak: 1.52, sprint: 6.35, chase: 5.94, reach: 2.65, trap: 4.6, pull: 11.5, capture: 1.15, grace: 0.88 };

export type RaiderState = 'walk' | 'grab' | 'flee' | 'down' | 'caught' | 'gone';
export type Raider = {
  id: number;
  kind: number;
  road: number;
  target: number;
  x: number;
  z: number;
  y: number;
  yaw: number;
  gait: number;
  speed: number;
  state: RaiderState;
  t: number;
  leg: number;
  loot: number;
  trap: number;
};
/** Something dangerous crossing the ground, always announced before it can hurt. */
export type Hazard = { kind: 'sword' | 'bolt' | 'cart' | 'slam'; x: number; z: number; tx: number; tz: number; r: number; warn: number; t: number; life: number; hit: boolean };
export type Pursuer = { on: boolean; x: number; y: number; z: number; delay: number; speed: number; yaw: number; gait: number; stun: number; lure?: [number, number] };
export type Stats = { captures: number; steals: number; lost: number; falls: number; alarms: number; flawless: number; forge: number };

export class Saga {
  mode: Mode = 'title';
  chapter = 0;
  stage: Stage = 'road';
  daily = -1;
  mod = -1;
  cut: { id: CutId; t: number } = { id: 'intro', t: 0 };
  paused = false;
  clock = 0; // score time: play only
  time = 0; // world time
  stageTime = 0;
  // Hero
  x = 0;
  y = 0;
  z = 9;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  pitch = 0.063;
  face = Math.PI;
  gait = 0;
  speed = 0;
  sneak = false;
  air = false;
  busy = false; // hands occupied by a puzzle
  touch = 0;
  swing = 0;
  stumble = 0;
  safe = 0;
  hp = 5;
  rest = 0;
  liquid = 0; // 0 solid, 1 poured
  rearView = false;
  coins = 0;
  exposure = 0;
  // Home
  stored = [false, false, false, false, false];
  lost = [false, false, false, false, false];
  traps = [false, false, false, false, false];
  cool = [0, 0, 0, 0, 0];
  restored = 0;
  carrying = -1;
  victim: ({ x: number; y: number; z: number; t: number } | undefined)[] = [];
  raiders: Raider[] = [];
  loose: { core: number; x: number; z: number; t: number }[] = [];
  queue: { at: number; road: number; kind: number }[] = [];
  bell = 0;
  bellRung = false;
  ribbon = { x: 0, z: 0, yaw: 0, on: false, mode: 'idle' as 'idle' | 'run' | 'knock' | 'sit' | 'carry' | 'wave', t: 0, met: false };
  // Threats
  hazards: Hazard[] = [];
  chaser: Pursuer = { on: false, x: 0, y: 0, z: 0, delay: 0, speed: PACE.chase, yaw: 0, gait: 0, stun: 0 };
  temple: Temple;
  king = new King();
  forge = { beat: 0, strike: 0, t: 0, good: 0, flash: 0 };
  heart = 0;
  hasBlade = false;
  // Words for the interface
  objective = '';
  hint = '';
  hot = false;
  target: [number, number] | undefined;
  banner = '';
  downText = '';
  downTime = 0;
  retries = 0;
  stats: Stats = { captures: 0, steals: 0, lost: 0, falls: 0, alarms: 0, flawless: 0, forge: 0 };
  clean = true;
  cues: Cue[] = [];
  random = rng(1);
  private ids = 0;

  constructor() {
    this.temple = TEMPLES[0]();
  }

  // --- Flow -------------------------------------------------------------------------------------
  emit(c: Cue) {
    this.cues.push(c);
  }
  begin(chapter = 0, seed = 1) {
    const fresh = new Saga();
    Object.assign(this, fresh, { yaw: this.yaw });
    this.random = rng(seed);
    for (let i = 0; i < Math.min(5, chapter); i++) this.stored[i] = this.traps[i] = true;
    this.restored = Math.min(5, chapter);
    this.emit('start');
    if (chapter === 0) this.play('intro');
    else if (chapter < 5) this.open(chapter);
    else this.toForge();
  }
  beginDaily(seed: number) {
    const r = rng(seed);
    const pick = Math.floor(r() * 5),
      mod = Math.floor(r() * 4);
    const fresh = new Saga();
    Object.assign(this, fresh);
    this.random = rng(seed);
    this.daily = seed;
    this.mod = mod;
    for (let i = 0; i < 5; i++) if (i !== pick) this.stored[i] = this.traps[i] = true;
    this.restored = 5;
    this.emit('start');
    this.open(pick);
  }
  play(id: CutId) {
    this.cut = { id, t: 0 };
    this.mode = 'cut';
    this.vx = this.vz = this.speed = 0;
    this.busy = false;
    if (id === 'king') this.emit('roar');
    if (id === 'dawn') this.emit('dawn');
    if (id === 'forged') this.emit('forged');
  }
  skip() {
    if (this.mode === 'cut' && this.cut.t > 0.35 && this.cut.id !== 'wake') this.endCut();
  }
  private endCut() {
    this.mode = 'play';
    this.ribbon.on = false;
    switch (this.cut.id) {
      case 'intro':
        this.open(0);
        break;
      case 'restore':
        if (this.daily >= 0) this.win();
        else this.startRaid();
        break;
      case 'beat':
        if (this.chapter < 4) this.open(this.chapter + 1);
        else this.toForge();
        break;
      case 'forged':
        this.startInvasion();
        break;
      case 'king':
        this.startKing();
        break;
      case 'dawn':
        this.win();
        break;
      default:
        break;
    }
  }
  private win() {
    this.mode = 'won';
    this.objective = this.hint = '';
  }
  go(stage: Stage) {
    this.stage = stage;
    this.stageTime = 0;
    this.retries = 0;
  }
  open(chapter: number) {
    this.chapter = chapter;
    this.temple = TEMPLES[chapter]();
    this.temple.setup?.(this);
    this.go('road');
    this.x = 0;
    this.z = chapter === 0 ? 9 : 4.4;
    this.y = this.vy = 0;
    const b = BEARING[chapter];
    this.yaw = chapter === 0 ? 0 : b;
    this.pitch = 0.063;
    this.face = Math.PI - this.yaw;
    this.hp = 5;
    this.exposure = 0;
    this.clean = true;
    this.bellRung = chapter === 0 || this.daily >= 0;
    this.chaser.on = false;
    this.hazards = [];
    this.raiders = this.raiders.filter((r) => r.state !== 'gone');
    this.mode = 'play';
    if (chapter > 0) this.play('arrive');
  }
  startEscape(delay: number, speed: number, at: [number, number], y = 0) {
    this.go('escape');
    this.carrying = this.chapter;
    this.busy = false;
    this.sneak = false;
    this.exposure = 0;
    const [x, z] = at;
    this.chaser = { on: true, x, y, z, delay: delay + PACE.grace, speed, yaw: 0, gait: 0, stun: 0 };
    this.yaw = wrap(BEARING[this.chapter] + Math.PI);
    this.pitch = 0.14;
    this.face = Math.PI - this.yaw;
    this.touch = 0.5;
    this.emit('steal');
    this.play('wake');
  }
  /** Down, but never far: solved puzzles stay solved. */
  fall(text: string, cue: Cue = 'caught') {
    if (this.mode !== 'play') return;
    this.mode = 'down';
    this.downText = text;
    this.downTime = 0;
    this.stats.falls++;
    this.clean = false;
    this.busy = false;
    this.emit(cue);
  }
  revive() {
    this.mode = 'play';
    this.retries++;
    this.hp = 5;
    this.exposure = 0;
    this.stumble = this.liquid = this.vy = this.vx = this.vz = this.y = 0;
    this.safe = 1.6;
    this.hazards = [];
    this.air = false;
    if (this.stage === 'king' || this.stage === 'invasion' || this.stage === 'heart' || this.stage === 'raid') {
      [this.x, this.z] = [1.5, 5];
      this.king.rest();
      return;
    }
    if (this.stage === 'escape') {
      this.temple.restart(this);
      return;
    }
    [this.x, this.z] = toWorld(this.chapter, 0, this.stage === 'road' ? 9 : 31.5);
    this.yaw = BEARING[this.chapter];
    this.face = Math.PI - this.yaw;
    this.temple.reset?.(this);
  }
  hurt(n: number, text: string, knock = 0.55) {
    if (this.safe > 0 || this.mode !== 'play') return;
    this.hp -= n;
    this.rest = 0;
    this.safe = 1.1;
    this.stumble = knock;
    this.emit('hurt');
    if (this.hp <= 0) this.fall(text);
  }

  // --- Helpers ----------------------------------------------------------------------------------
  /** Hero position in the current road's own axes. */
  get local() {
    return toLocal(this.chapter, this.x, this.z);
  }
  near(x: number, z: number, r: number) {
    return Math.hypot(this.x - x, this.z - z) < r;
  }
  nearLocal(u: number, d: number, r: number) {
    const [a, b] = this.local;
    return Math.hypot(a - u, b - d) < r;
  }
  say(objective: string, hint: string, target?: [number, number], hot = false) {
    this.objective = objective;
    this.hint = hint;
    this.target = target;
    this.hot = hot;
  }
  hazard(kind: Hazard['kind'], x: number, z: number, tx: number, tz: number, r: number, warn: number, life: number) {
    this.hazards.push({ kind, x, z, tx, tz, r, warn, t: 0, life, hit: false });
  }
  get assist() {
    return Math.max(0.84, 1 - 0.045 * this.retries) * (this.mod === 0 ? 1.03 : 1);
  }

  // --- Frame ------------------------------------------------------------------------------------
  step(dt: number, i: Input) {
    if (this.paused || this.mode === 'title') return;
    this.time += dt;
    if (this.mode === 'cut') {
      const c = this.cut;
      const before = c.t;
      c.t += dt;
      this.stageCut(before, c.t);
      if (c.t >= CUT_TIME[c.id]) this.endCut();
      return;
    }
    if (this.mode === 'down') {
      this.downTime += dt;
      if (this.downTime > 1.1 && (i.use || i.strike || i.jump || this.downTime > 4.5)) this.revive();
      return;
    }
    if (this.mode === 'won') return;
    this.clock += dt;
    this.stageTime += dt;
    this.touch = Math.max(0, this.touch - dt);
    this.stumble = Math.max(0, this.stumble - dt);
    this.safe = Math.max(0, this.safe - dt);
    this.coins = Math.max(0, this.coins - dt);
    this.rest += dt;
    if (this.rest > 7 && this.hp < 5) {
      this.hp++;
      this.rest = 4;
    }
    this.move(dt, i);
    this.strike(dt, i);
    this.home(dt, i);
    this.runHazards(dt);
    if (this.mode !== 'play') return;
    switch (this.stage) {
      case 'road':
      case 'puzzle':
      case 'take':
        this.temple.step(this, dt, i);
        break;
      case 'escape':
        this.temple.flee(this, dt, i);
        if (this.mode === 'play' && this.stage === 'escape') this.chase(dt, i);
        break;
      case 'bank':
        this.stepBank(i);
        break;
      case 'raid':
        this.stepRaid();
        break;
      case 'recover':
        this.stepRecover(i);
        break;
      case 'forge':
        this.stepForge(dt, i);
        break;
      case 'invasion':
        this.stepInvasion();
        break;
      default:
        this.king.step(this, dt, i);
    }
  }

  // --- Movement (carried over from the first checkpoint) -----------------------------------------
  private move(dt: number, i: Input) {
    const glide = this.temple.glide?.(this) ?? false;
    const mag = Math.min(1, Math.hypot(i.right, i.forward));
    const dx = i.right * Math.cos(this.yaw) + i.forward * Math.sin(this.yaw);
    const dz = i.right * Math.sin(this.yaw) - i.forward * Math.cos(this.yaw);
    this.sneak = (i.sneak && this.stage !== 'escape' && !this.air) || this.busy;
    let top = this.busy ? 0 : this.sneak ? PACE.sneak : i.sprint ? PACE.sprint : PACE.walk;
    if (this.stumble > 0) top *= 0.32;
    if (this.liquid > 0.5) top = i.sprint ? 5.7 : 4.2;
    const grip = this.liquid > 0.5 ? 2.1 : glide ? 2.6 : mag ? 11 : 19;
    const n = Math.max(1, Math.hypot(i.right, i.forward));
    const ease = 1 - Math.exp(-dt * grip);
    this.vx += ((dx * top) / n - this.vx) * ease;
    this.vz += ((dz * top) / n - this.vz) * ease;
    const ox = this.x,
      oz = this.z;
    if (Math.hypot(this.vx, this.vz) > 0.02) {
      let nx = this.x + this.vx * dt,
        nz = this.z + this.vz * dt;
      if (glide) [nx, nz] = this.temple.airspace!(this, nx, nz);
      else [nx, nz] = this.solid(nx, nz, 0.3);
      this.x = nx;
      this.z = nz;
      if (mag) this.face += wrap(Math.atan2(dx, dz) - this.face) * (1 - Math.exp(-dt * 20));
    }
    this.speed = dt ? Math.hypot(this.x - ox, this.z - oz) / dt : 0;
    const floor = this.temple.floor?.(this) ?? 0;
    const grounded = this.y <= floor + 0.001;
    if (grounded)
      this.gait +=
        (this.speed * dt) /
        (this.sneak ? 0.64 : 1.01 + 0.68 * clamp((this.speed - PACE.walk) / (PACE.sprint - PACE.walk), 0, 1));
    if (i.jump && grounded && !this.sneak && !this.busy && this.liquid < 0.5) {
      this.vy = 6;
      this.emit('jump');
    }
    const g = this.temple.gravity?.(this, i) ?? 18;
    this.vy -= g * dt;
    const max = this.temple.fallSpeed?.(this, i);
    if (max !== undefined) this.vy = Math.max(-max, this.vy);
    this.y += this.vy * dt;
    const f2 = this.temple.floor?.(this) ?? 0;
    if (this.y <= f2) {
      if (this.vy < -2.4) this.emit('land');
      this.y = f2;
      this.vy = 0;
    }
    this.air = this.y > f2 + 0.02;
  }
  /** Slide along banks, parapets, walls and furniture. */
  solid(x: number, z: number, r: number): [number, number] {
    [x, z] = confine(x, z, COURT - 0.2);
    [x, z] = pushHouse(x, z, r);
    for (const [cx, cz, cr] of SOLID) [x, z] = push(x, z, cx, cz, cr + r * 0.4);
    if (Math.hypot(x, z) > BANK) {
      const s = siteAt(x, z);
      const [ax, az] = toWorld(s, 0, ALTAR);
      [x, z] = push(x, z, ax, az, 1.28);
      for (const u of [-6.4, 6.4]) [x, z] = push(x, z, ...toWorld(s, u, 39.6), 0.6);
      if (s === this.chapter && this.stage !== 'raid')
        for (const [u, d, cr] of this.temple.solids?.(this) ?? []) {
          const [wx, wz] = toWorld(s, u, d);
          [x, z] = push(x, z, wx, wz, cr);
        }
    }
    const lim = this.temple.block?.(this);
    if (lim !== undefined && siteAt(x, z) === this.chapter) {
      const [u, d] = toLocal(this.chapter, x, z);
      const [, was] = this.local;
      if (Math.sign(was - lim) !== Math.sign(d - lim) || Math.abs(d - lim) < 0.3)
        [x, z] = toWorld(this.chapter, u, lim + (was >= lim ? 0.3 : -0.3));
    }
    return confine(x, z, COURT - 0.2);
  }

  private strike(dt: number, i: Input) {
    this.swing = Math.max(0, this.swing - dt);
    if (!i.strike || this.swing > 0 || this.busy || this.stage === 'forge' || this.liquid > 0.5) return;
    this.swing = 0.46;
    this.emit('swing');
    let best: Raider | undefined,
      gap = 2.15;
    for (const r of this.raiders) {
      if (r.state === 'gone' || r.state === 'caught') continue;
      const d = Math.hypot(r.x - this.x, r.z - this.z);
      if (d < gap) {
        gap = d;
        best = r;
      }
    }
    if (best) {
      this.face = Math.atan2(best.x - this.x, best.z - this.z);
      if (best.state === 'down') this.capture(best, -1);
      else this.bonk(best);
    }
    this.king.struck(this);
  }
  bonk(r: Raider) {
    if (r.loot >= 0) this.drop(r);
    r.state = 'down';
    r.t = 0;
    this.emit('bonk');
  }
  private drop(r: Raider) {
    this.loose.push({ core: r.loot, x: r.x, z: r.z, t: 0 });
    r.loot = -1;
  }
  capture(r: Raider, trap: number) {
    if (r.loot >= 0) this.drop(r);
    r.state = 'caught';
    r.t = 0;
    r.trap = trap;
    this.stats.captures++;
    this.emit(trap >= 0 ? 'trap' : 'capture');
    if (trap >= 0) this.victim[trap] = { x: r.x, y: 0.5, z: r.z, t: 0.8 };
  }

  // --- Home defence -----------------------------------------------------------------------------
  spawn(road: number, kind: number, target?: number) {
    const [x, z] = toWorld(road, (this.random() - 0.5) * 2, 26);
    const goals = this.stored.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
    const pick = target ?? (goals.length ? goals[Math.floor(this.random() * goals.length)] : 0);
    this.raiders.push({ id: ++this.ids, kind, road, target: pick, x, z, y: 0, yaw: 0, gait: 0, speed: 0, state: 'walk', t: 0, leg: 0, loot: -1, trap: -1 });
  }
  /** Fire a trap at whatever is close enough. Returns how many it caught. */
  fire(i: number, reach: number) {
    const [x, z] = TRAPS[i];
    const [rx, rz] = toWorld(i, 0, TRAP_D);
    const prey = this.raiders
      .filter((r) => r.state !== 'gone' && r.state !== 'caught')
      .map((r) => ({ r, d: Math.min(Math.hypot(r.x - x, r.z - z), Math.hypot(r.x - rx, r.z - rz)) }))
      .filter((p) => p.d < reach)
      .sort((a, b) => a.d - b.d)
      .slice(0, 2);
    if (!prey.length) return 0;
    for (const p of prey) this.capture(p.r, i);
    this.cool[i] = 1;
    return prey.length;
  }
  private home(dt: number, i: Input) {
    for (const q of this.queue) q.at -= dt;
    for (const q of this.queue.filter((v) => v.at <= 0)) this.spawn(q.road, q.kind);
    this.queue = this.queue.filter((q) => q.at > 0);
    for (let k = 0; k < 5; k++) {
      this.cool[k] = Math.max(0, this.cool[k] - dt / 7.5);
      const v = this.victim[k];
      if (v && (v.t -= dt) <= 0) this.victim[k] = undefined;
      if (this.traps[k] && this.cool[k] === 0 && this.stage !== 'king') this.fire(k, 2.3);
    }
    for (const r of this.raiders) this.think(r, dt);
    this.raiders = this.raiders.filter((r) => r.state !== 'gone');
    // Touch a dropped core and it flies home.
    for (const l of this.loose) {
      l.t += dt;
      if (l.t > 0.25 && (this.near(l.x, l.z, 1.5) || l.t > 14)) {
        this.stored[l.core] = true;
        l.t = -1;
        this.emit('return');
      }
    }
    this.loose = this.loose.filter((l) => l.t >= 0);
    // The oldest trick: rob the robber.
    if (i.use && this.stage !== 'king') {
      const r = this.raiders.find((v) => v.loot >= 0 && v.state === 'flee' && this.near(v.x, v.z, 1.7));
      if (r) {
        this.stats.steals++;
        this.stored[r.loot] = true;
        r.loot = -1;
        r.state = 'down';
        r.t = 0;
        this.touch = 0.4;
        this.emit('return');
        i.use = false;
        return;
      }
      if (this.stage === 'raid' || this.stage === 'invasion' || this.bell > 0)
        for (let k = 0; k < 5; k++)
          if (this.traps[k] && this.cool[k] === 0 && this.near(...TRAPS[k], 3.4)) {
            if (this.fire(k, 7.5)) i.use = false;
            break;
          }
    }
    if (this.bell > 0) {
      this.bell -= dt;
      if (!this.raiders.length && !this.queue.length) this.bell = 0;
    }
  }
  private think(r: Raider, dt: number) {
    r.t += dt;
    r.speed = 0;
    const walk = (tx: number, tz: number, v: number, near: number) => {
      const dx = tx - r.x,
        dz = tz - r.z,
        d = Math.hypot(dx, dz);
      if (d < near) return true;
      const k = Math.min(1, (v * dt) / d);
      const [nx, nz] = push(...pushHouse(r.x + dx * k, r.z + dz * k, 0.25), ...SOCKETS[2], 0.3);
      r.speed = v;
      r.yaw += wrap(Math.atan2(nx - r.x, nz - r.z) - r.yaw) * Math.min(1, dt * 12);
      r.x = nx;
      r.z = nz;
      r.gait += (v * dt) / 0.5;
      return false;
    };
    switch (r.state) {
      case 'walk': {
        if (r.leg === 0) {
          const [x, z] = toWorld(r.road, 0, 11.5);
          if (walk(x, z, 3.1, 0.7)) r.leg = 1;
          return;
        }
        if (!this.stored[r.target]) {
          const other = this.stored.findIndex((s) => s);
          if (other < 0) {
            r.state = 'flee';
            return;
          }
          r.target = other;
        }
        const [sx, sz] = SOCKETS[r.target];
        if (r.leg === 1) {
          if (walk(sx + 1.6, sz + 0.1, 3.1, 0.35)) r.leg = 2;
          return;
        }
        if (walk(sx + 0.85, sz, 2.6, 0.2)) {
          r.state = 'grab';
          r.t = 0;
          this.emit('grab');
        }
        return;
      }
      case 'grab':
        r.yaw += wrap(-Math.PI / 2 - r.yaw) * Math.min(1, dt * 9);
        if (r.t > 2.6) {
          if (this.stored[r.target]) {
            this.stored[r.target] = false;
            r.loot = r.target;
            this.emit('laugh');
          }
          r.state = 'flee';
          r.leg = 0;
        }
        return;
      case 'flee': {
        const pts: [number, number][] = [[1.2, 3.2], [4.6, 6.4], HIDEOUT];
        if (walk(...pts[r.leg], r.loot >= 0 ? 3.7 : 4.4, 0.6)) {
          if (++r.leg < pts.length) return;
          if (r.loot >= 0) {
            this.lost[r.loot] = true;
            this.stats.lost++;
            this.clean = false;
            this.emit('lost');
          }
          r.state = 'gone';
        }
        return;
      }
      case 'down':
        if (r.t > 2.1) {
          r.state = this.stored.some(Boolean) ? 'walk' : 'flee';
          r.leg = Math.hypot(r.x, r.z) > HUB - 1.5 ? 0 : 1;
          if (r.state === 'flee') r.leg = 0;
        }
        return;
      case 'caught': {
        if (r.trap >= 0) {
          const [x, z] = TRAPS[r.trap];
          const k = 1 - Math.exp(-dt * 7);
          const [cx, cz] = toWorld(r.trap, 2.4, TRAP_D);
          r.x += ((r.trap === 1 ? x : cx) - r.x) * k;
          r.z += ((r.trap === 1 ? z : cz) - r.z) * k;
          r.y += ((r.trap === 1 ? 2 : r.trap === 3 ? 0.4 : 0.9) - r.y) * k;
          const v = this.victim[r.trap];
          if (v) [v.x, v.y, v.z] = [r.x, r.y + 0.4, r.z];
        } else r.y += dt * 1.4;
        if (r.t > (r.trap >= 0 ? 2.6 : 0.9)) r.state = 'gone';
        return;
      }
      default:
    }
  }

  // --- Hazards and the chase --------------------------------------------------------------------
  private runHazards(dt: number) {
    for (const h of this.hazards) {
      h.t += dt;
      if (h.t < h.warn || h.hit) continue;
      const k = clamp((h.t - h.warn) / h.life, 0, 1);
      const x = lerp(h.x, h.tx, k),
        z = lerp(h.z, h.tz, k);
      const low = h.kind === 'slam' || h.kind === 'cart' || h.kind === 'sword';
      if (this.near(x, z, h.r) && !(low && this.y > 0.55)) {
        h.hit = true;
        this.hurt(1, h.kind === 'bolt' ? 'The storm found you.' : h.kind === 'slam' ? 'The Hollow King broke you.' : 'Buried in stolen iron.');
      }
    }
    for (const h of this.hazards) if (h.t >= h.warn && h.t - dt < h.warn) this.emit(h.kind === 'bolt' ? 'thunder' : h.kind === 'slam' ? 'slam' : 'sword');
    this.hazards = this.hazards.filter((h) => h.t < h.warn + h.life);
  }
  get gap() {
    return Math.hypot(this.x - this.chaser.x, this.z - this.chaser.z);
  }
  private chase(dt: number, i: Input) {
    const c = this.chaser;
    const trap = TRAPS[this.chapter];
    const home = toWorld(this.chapter, 0, TRAP_D);
    c.delay -= dt;
    c.stun = Math.max(0, c.stun - dt);
    if (c.delay <= 0 && c.stun <= 0) {
      const [u, d] = this.local;
      const [cu, cd] = toLocal(this.chapter, c.x, c.z);
      // Flank on the bridge, then close for the snatch. Never cut a corner over the gorge.
      const flank = clamp((cd - d - 1.5) * 0.35, 0, 1.5);
      let tx: number, tz: number;
      if (c.lure) [tx, tz] = c.lure;
      else if (cd > HUB && d < HUB) [tx, tz] = toWorld(this.chapter, 0, HUB - 1);
      else [tx, tz] = toWorld(this.chapter, clamp(u + flank, -courtWidth(cd) - 1, courtWidth(cd) + 1), d);
      const len = Math.hypot(tx - c.x, tz - c.z);
      const v = c.speed * this.assist;
      const k = Math.min(1, (v * dt) / Math.max(0.01, len));
      c.x += (tx - c.x) * k;
      c.z += (tz - c.z) * k;
      if (!this.temple.flies) {
        const q = push(c.x, c.z, ...toWorld(this.chapter, 0, ALTAR), 1.3);
        [c.x, c.z] = q;
      }
      c.gait += (v * dt) / 1.7;
      if (len > 0.05) c.yaw += wrap(Math.atan2(tx - c.x, tz - c.z) - c.yaw) * Math.min(1, dt * 8);
      void cu;
    }
    if (this.temple.flies) c.y += (Math.max(this.y, 0) + 0.6 - c.y) * Math.min(1, dt * 2);
    const at = this.near(...home, PACE.trap) || this.near(...trap, PACE.trap);
    const inField = Math.hypot(c.x - trap[0], c.z - trap[1]) < PACE.pull;
    const words = TRAP_WORDS[this.chapter];
    if (at && !this.temple.busyEscape?.(this)) {
      this.say('Wake your father’s ' + words.name, inField ? 'E   ·   ' + words.verb : 'Hold here   ·   Let it come closer', trap, inField);
      if (i.use) {
        if (inField) {
          this.traps[this.chapter] = true;
          this.cool[this.chapter] = 1;
          c.on = false;
          this.victim[this.chapter] = { x: c.x, y: 1.4, z: c.z, t: 1.5 };
          this.liquid = 0;
          this.hazards = [];
          this.touch = 0.35;
          this.emit('trap');
          this.go('bank');
          return;
        }
        this.emit('tooFar');
      }
    }
    if (c.delay <= 0 && this.gap < PACE.capture + (this.temple.flies ? 0.3 : 0) && Math.abs(c.y - this.y) < 2.2 && c.stun <= 0)
      this.fall(this.temple.caught);
  }

  private stepBank(i: Input) {
    const c = this.carrying;
    const s = SOCKETS[c];
    const near = this.near(...s, 1.9);
    this.say('Set the ' + NAMES[c] + ' core on its pedestal', near ? 'E   ·   Set it down' : 'The guardian is held   ·   Bring it home', s, near);
    if (!near || !i.use) return;
    this.stored[c] = true;
    this.lost[c] = false;
    this.carrying = -1;
    this.touch = 0.4;
    this.emit('bank');
    if (this.stage !== 'bank') return;
    this.restored = Math.max(this.restored, c + 1);
    if (this.clean) this.stats.flawless++;
    this.emit('restore');
    this.play('restore');
  }

  private startRaid() {
    this.go('raid');
    const c = this.chapter;
    const n = 3 + c;
    this.queue = Array.from({ length: n }, (_, k) => ({
      at: 1.6 + k * Math.max(1.7, 2.9 - c * 0.25),
      road: k === 0 ? c : Math.floor(this.random() * 5),
      kind: k === 0 ? c : Math.floor(this.random() * (c + 1)),
    }));
    this.emit('bell');
    this.bell = 60;
  }
  private stepRaid() {
    const left = this.queue.length + this.raiders.filter((r) => r.state !== 'caught').length;
    const thief = this.raiders.find((r) => r.loot >= 0);
    const next = thief ?? this.raiders.find((r) => r.state !== 'caught');
    const trap = this.traps.findIndex((t, k) => t && this.near(...TRAPS[k], 3.4));
    const loose = this.loose[0];
    this.say(
      thief ? 'Thief! Get the ' + NAMES[thief.loot] + ' core back' : 'Defend the forge   ·   ' + left + (left === 1 ? ' demon left' : ' demons left'),
      loose
        ? 'Touch the dropped core to send it home'
        : thief
          ? 'E   ·   Steal it back from behind     /     Click   ·   Hammer'
          : trap >= 0 && this.cool[trap] === 0
            ? 'E   ·   Fire the ' + TRAP_WORDS[trap].name
            : 'Click   ·   Hammer them down, then once more to catch     /     Traps fire by themselves',
      loose ? [loose.x, loose.z] : next ? [next.x, next.z] : undefined,
      !!thief || !!loose,
    );
    if (left > 0 || this.raiders.length || this.loose.length) return;
    this.bell = 0;
    if (this.lost.some(Boolean)) this.go('recover');
    else this.play('beat');
  }
  private stepRecover(i: Input) {
    if (this.carrying >= 0) {
      this.stepBank(i);
      if (this.carrying < 0 && !this.lost.some(Boolean)) this.play('beat');
      return;
    }
    const c = this.lost.findIndex(Boolean);
    const near = this.near(...HIDEOUT, 2);
    this.say('Raid the demons’ hollow for the ' + NAMES[c] + ' core', near ? 'E   ·   Take back what is yours' : 'They hide what they steal behind the south pines', HIDEOUT, near);
    if (near && i.use) {
      this.carrying = c;
      this.lost[c] = false;
      this.stats.steals++;
      this.touch = 0.4;
      this.emit('steal');
    }
  }
  /** While you are away, the bell on your pack may ring. Never during a chase or a cutscene. */
  ringBell() {
    if (this.bellRung || !this.stored.some(Boolean)) return;
    this.bellRung = true;
    this.bell = 40;
    const armed = this.traps.map((t, k) => (t ? k : -1)).filter((k) => k >= 0);
    this.queue.push({ at: 1.5, road: armed[Math.floor(this.random() * armed.length)], kind: armed[0] });
    this.queue.push({ at: 5, road: this.random() < 0.6 ? armed[Math.floor(this.random() * armed.length)] : this.chapter, kind: armed[armed.length - 1] });
    this.emit('bell');
  }

  // --- The Dawnblade ----------------------------------------------------------------------------
  private toForge() {
    this.go('forge');
    this.chapter = 4;
    this.temple = TEMPLES[0]();
    this.forge = { beat: -1, strike: 0, t: 0, good: 0, flash: 0 };
    this.stage = 'forge';
    this.chaser.on = false;
    this.mode = 'play';
    [this.x, this.z] = [0.5, 5.6];
    this.y = this.vy = 0;
    this.yaw = -1.1;
    this.hp = 5;
  }
  /** Ring closing on the blade: 1 is far, 0 is the moment to strike. */
  get ring() {
    const span = 1.35 - 0.07 * this.forge.beat;
    return 1 - (this.forge.t % span) / span;
  }
  private stepForge(dt: number, i: Input) {
    const f = this.forge;
    f.flash = Math.max(0, f.flash - dt * 2.4);
    if (f.beat < 0) {
      const near = this.near(...ANVIL, 1.9);
      this.say('Forge the Dawnblade', near ? 'E   ·   Lay the five elements on the anvil' : 'Your father’s anvil is awake', ANVIL, near);
      if (near && i.use) {
        f.beat = 0;
        f.t = 0;
        this.busy = true;
        this.x = ANVIL[0] + 0.78;
        this.z = ANVIL[1] + 0.62;
        this.face = Math.atan2(ANVIL[0] - this.x, ANVIL[1] - this.z);
        this.yaw = Math.PI - this.face + 0.5;
        this.emit('conductor');
      }
      return;
    }
    this.busy = true;
    f.t += dt;
    this.say(FORGE_WORDS[f.beat], 'E  or  Click   ·   Strike as the ring closes on the steel', undefined, this.ring < 0.2);
    if ((i.use || i.strike) && f.flash < 0.55) {
      const ok = this.ring < 0.2 || this.ring > 0.93;
      this.swing = 0.4;
      f.flash = 1;
      if (ok) {
        f.good++;
        f.t = 0;
        this.emit('hammer');
        if (++f.strike >= 3) {
          f.strike = 0;
          if (++f.beat >= 5) {
            this.busy = false;
            this.stats.forge = f.good;
            this.hasBlade = true;
            this.play('forged');
          } else this.emit('conductor');
        }
      } else {
        this.stats.forge--;
        this.emit('miss');
      }
    }
  }

  // --- Final night ------------------------------------------------------------------------------
  private startInvasion() {
    this.go('invasion');
    [this.x, this.z] = [0.5, 4.5];
    this.yaw = 0;
    this.queue = Array.from({ length: 10 }, (_, k) => ({ at: 1.5 + k * 1.5, road: (k * 2) % 5, kind: k % 5 }));
    this.bell = 80;
    this.emit('bell');
  }
  private stepInvasion() {
    this.stepRaid();
    this.objective = this.objective.replace('Defend the forge', 'He has sent them all');
    if (this.mode === 'cut' || (this.stage as Stage) === 'recover') {
      // Anything carried off is dropped when their king walks in: no detour now.
      this.lost.forEach((l, k) => {
        if (l) this.stored[k] = true;
        this.lost[k] = false;
      });
      this.stage = 'king';
      this.play('king');
    }
  }
  private startKing() {
    this.go('king');
    this.raiders = [];
    this.queue = [];
    this.bell = 0;
    this.hp = 5;
    [this.x, this.z] = [0.5, 4];
    this.yaw = 0.2;
    this.king.enter();
  }
  endKing() {
    this.play('dawn');
  }

  // Small scripted things inside cutscenes that sound or movement hang off.
  private stageCut(from: number, to: number) {
    const at = (t: number) => from < t && to >= t;
    const { id } = this.cut;
    const c = this.chapter;
    if (id === 'intro') {
      if (at(9.6) || at(11) || at(12.4)) this.emit('bell');
      if (at(16.6)) this.emit('roar');
      if (at(19.5) || at(20.4) || at(21.5)) this.emit('laugh');
    }
    if (id === 'beat') {
      if (c !== 2 && (at(3) || at(3.45) || at(3.9))) this.emit('knock');
      if (at(5.6)) this.emit(c === 1 ? 'grab' : 'laugh');
    }
    if (id === 'forged' && at(6.4)) this.emit('conductor');
    if (id === 'dawn') {
      if (at(1.2)) this.emit('cut');
      if (at(21.5) || at(22) || at(22.5)) this.emit('knock');
    }
  }
}

export function push(x: number, z: number, cx: number, cz: number, r: number): [number, number] {
  const dx = x - cx,
    dz = z - cz,
    l = Math.hypot(dx, dz);
  if (l >= r || l === 0) return [x, z];
  return [cx + (dx * r) / l, cz + (dz * r) / l];
}
export const NAMES = ['Iron', 'Helium', 'Copper', 'Gallium', 'Neon'];
export const TRAP_WORDS = [
  { name: 'magnet', verb: 'Trigger the magnet' },
  { name: 'bellows', verb: 'Open the bellows' },
  { name: 'storm pillars', verb: 'Close the circuit' },
  { name: 'heat lamp', verb: 'Light the heat lamp' },
  { name: 'rune fence', verb: 'Wake the rune fence' },
];
export const FORGE_WORDS = [
  'Iron   ·   the blade',
  'Helium   ·   weightlessness',
  'Copper   ·   the lightning in it',
  'Gallium   ·   a shape that can change',
  'Neon   ·   an edge that shows the unseen',
];
export { BRIDGE, ELEMENTS, THRONE };
