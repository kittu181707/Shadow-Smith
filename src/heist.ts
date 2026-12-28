// All distances are metres. The simulation is deterministic and independent of rendering.
export const field = {
  start: 9,
  altar: -29,
  homeX: -2.8,
  homeZ: 2.5,
  trapZ: -3.6,
  trapX: 3.6,
  nearBank: -6,
  farBank: -22,
  walk: 2.48,
  sprint: 6.35,
  chase: 5.94,
  reach: 2.65,
  pullRange: 13,
  capture: 1.15,
  grace: 0.88,
  bridge: 2.25,
};
export type Phase = 'ready' | 'approach' | 'escape' | 'safe' | 'won' | 'lost';
export type Input = {
  right: number;
  forward: number;
  sprint: boolean;
  use: boolean;
  jump: boolean;
  sneak?: boolean;
  coin?: boolean;
};
export type Cue =
  | 'steal'
  | 'magnet'
  | 'win'
  | 'lose'
  | 'jump'
  | 'start'
  | 'tooFar'
  | 'toss'
  | 'key'
  | 'pick'
  | 'pin'
  | 'slip'
  | 'alarm'
  | 'seen'
  | 'land';
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export function limitX(x: number, z: number) {
  const shore = Math.max(0, z - field.nearBank, field.farBank - z);
  const width = Math.min(8, field.bridge + shore * 1.5);
  return clamp(x, z > -4.5 && z < 7 ? -Math.min(width, 3.45) : -width, width);
}
export class Heist {
  phase: Phase = 'ready';
  x = 0;
  z = field.start;
  y = 0;
  vy = 0;
  yaw = 0;
  pitch = 0.063;
  face = Math.PI;
  thiefX = 1.9;
  thiefZ = field.altar - 3;
  thiefDelay = 0;
  dist = 0;
  elapsed = 0;
  speed = 0;
  paused = false;
  pulling = 0;
  rearView = false;
  vx = 0;
  vz = 0;
  gait = 0;
  sneak = false;
  hasKey = false;
  lure = 0;
  coinCooldown = 0;
  exposure = 0;
  guardX = 0;
  guardZ = -14;
  guardYaw = 0;
  patrol = 0;
  guardSpeed = 0;
  picking = false;
  pins = 0;
  pickTime = 0;
  misses = 0;
  flash = 0;
  touch = 0;
  detected = false;
  get guardDistance() {
    return Math.hypot(this.guardX - this.x, this.guardZ - this.z);
  }
  get facingGuard() {
    return (
      Math.sin(this.guardYaw) * (this.x - this.guardX) + Math.cos(this.guardYaw) * (this.z - this.guardZ)
    );
  }
  get watched() {
    return this.guardDistance < 9 && this.facingGuard > this.guardDistance * 0.797;
  }
  get audible() {
    return (
      this.guardDistance < 5.6 &&
      (this.y > 0.01 || this.speed > 3.1 || (!this.sneak && this.speed > 0.3 && this.guardDistance < 3.5))
    );
  }
  get canLift() {
    return this.sneak && this.guardDistance < 2.12 && this.facingGuard < 0.02 && this.y === 0;
  }
  get dial() {
    return 0.5 - 0.47 * Math.cos(this.pickTime * (1.94 + 0.28 * this.pins));
  }
  get notch() {
    return [0.32, 0.74, 0.45][this.pins] ?? 0.45;
  }
  get aligned() {
    return Math.abs(this.dial - this.notch) < 0.115;
  }
  private watch(dt: number, i: Input): Cue | undefined {
    this.lure = Math.max(0, this.lure - dt);
    this.coinCooldown = Math.max(0, this.coinCooldown - dt);
    if (i.coin && this.coinCooldown === 0 && this.guardDistance < 12) {
      this.lure = 10.5;
      this.coinCooldown = 12;
      this.touch = 0.32;
      return 'toss';
    }
    const bait = Math.max(0, Math.min(1, (10.12 - this.lure) * 1.8));
    const turn = this.lure > 0 ? Math.min(bait, this.lure * 1.7) : 0;
    const old = this.guardX;
    this.patrol += dt * (1 - turn);
    this.guardX +=
      (0.72 * Math.sin(this.patrol * 1.05) * (1 - turn) + 1.15 * turn - this.guardX) *
      (1 - Math.exp(-dt * 4));
    this.guardSpeed = dt ? Math.abs(this.guardX - old) / dt : 0;
    this.guardYaw = 0.74 * Math.sin(1.05 * this.patrol + 1.3) * (1 - turn) + 1.64 * turn;
    this.exposure = clamp(
      this.exposure +
        dt *
          ((this.watched ? 0.92 : 0) + (this.audible ? 1.12 : 0) - (this.watched || this.audible ? 0 : 0.5)),
      0,
      1,
    );
    if (this.exposure >= 1) {
      this.phase = 'lost';
      this.detected = true;
      return 'seen';
    }
    if (!this.hasKey && i.use && this.canLift) {
      this.hasKey = true;
      this.touch = 0.5;
      return 'key';
    }
    return undefined;
  }
  get ended() {
    return this.phase === 'won' || this.phase === 'lost';
  }
  get nearCore() {
    return Math.hypot(this.x, this.z - field.altar) < field.reach;
  }
  get nearHome() {
    return Math.hypot(this.x - field.homeX, this.z - field.homeZ) < field.reach;
  }
  get nearTrap() {
    return Math.hypot(this.x, this.z - field.trapZ) < 4.6;
  }
  get inField() {
    return Math.hypot(this.thiefX - field.trapX, this.thiefZ - field.trapZ) < field.pullRange;
  }
  get target() {
    if (this.phase === 'escape') return [0, field.trapZ];
    if (this.phase === 'safe') return [field.homeX, field.homeZ];
    if (!this.hasKey) return [this.guardX, this.guardZ];
    return [0, field.altar];
  }
  start() {
    Object.assign(this, new Heist());
    this.phase = 'approach';
  }
  step(dt: number, i: Input): Cue | undefined {
    if (this.paused || this.ended || this.phase === 'ready') return;
    this.elapsed += dt;
    if (this.phase === 'escape' && this.thiefDelay > field.grace) {
      this.thiefDelay -= dt;
      return;
    }
    this.flash = Math.max(0, this.flash - dt);
    this.touch = Math.max(0, this.touch - dt);
    let cue: Cue | undefined;
    const mag = Math.hypot(i.right, i.forward);
    const dx = i.right * Math.cos(this.yaw) + i.forward * Math.sin(this.yaw);
    const dz = i.right * Math.sin(this.yaw) - i.forward * Math.cos(this.yaw);
    this.sneak = !!i.sneak || this.picking;
    const top = this.picking ? 0 : this.sneak ? 1.52 : i.sprint ? field.sprint : field.walk;
    const ease = 1 - Math.exp(-dt * (mag ? 11 : 19));
    this.vx += ((dx * top) / Math.max(1, mag) - this.vx) * ease;
    this.vz += ((dz * top) / Math.max(1, mag) - this.vz) * ease;
    const ox = this.x,
      oz = this.z;
    if (Math.hypot(this.vx, this.vz) > 0.02 && !this.picking) {
      const z = clamp(this.z + this.vz * dt, -27.45, 11.8);
      if (Math.abs(this.x - limitX(this.x, z)) < 0.22) this.z = z;
      this.x = limitX(this.x + this.vx * dt, this.z);
      // Slide round the magnet housing and around the forge sockets.
      for (const [cx, cz, r] of [
        [field.trapX, field.trapZ, 1.26],
        [field.homeX, field.homeZ, 0.76],
        [field.homeX - 0.2, field.homeZ - 0.85, 0.76],
        [field.homeX - 0.28, field.homeZ - 1.64, 0.76],
        [field.homeX - 0.2, field.homeZ - 2.46, 0.76],
        [field.homeX, field.homeZ - 3.28, 0.76],
      ]) {
        const dx0 = this.x - cx,
          dz0 = this.z - cz;
        const length = Math.hypot(dx0, dz0);
        if (length > 0 && length < r) {
          this.x = limitX(cx + (r * dx0) / length, this.z);
          this.z = cz + (r * dz0) / length;
        }
      }
      if (this.phase === 'approach' && this.guardDistance < 0.74) {
        const a = Math.atan2(this.x - this.guardX, this.z - this.guardZ);
        this.x = this.guardX + Math.sin(a) * 0.74;
        this.z = this.guardZ + Math.cos(a) * 0.74;
      }
      if (mag) {
        const delta = Math.atan2(dx, dz) - this.face;
        this.face += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * 20));
      }
    }
    this.speed = dt ? Math.hypot(this.x - ox, this.z - oz) / dt : 0;
    // Step lengths in metres. Share the exact contact phase with the rig and foley.
    if (this.y === 0)
      this.gait +=
        (this.speed * dt) /
        (this.sneak
          ? 0.64
          : 1.01 + 0.68 * clamp((this.speed - field.walk) / (field.sprint - field.walk), 0, 1));
    if (i.jump && this.y === 0 && !this.sneak) {
      this.vy = 6;
      cue = 'jump';
    }
    this.vy -= 18 * dt;
    this.y = Math.max(0, this.y + this.vy * dt);
    if (!this.y) {
      if (this.vy < -2) cue = 'land';
      this.vy = 0;
    }
    if (this.phase === 'approach') {
      const sound = this.watch(dt, i);
      if (sound) return sound;
      if (!this.nearCore || !this.hasKey || this.y > 0) return cue;
      if (!this.picking) {
        if (!i.use) return cue;
        this.picking = true;
        this.face = Math.PI;
        this.vx = this.vz = 0;
        return 'pick';
      }
      const wasAligned = this.aligned;
      this.pickTime += dt;
      if (!i.use || this.flash > 0) return cue;
      this.flash = 0.32;
      this.touch = 0.29;
      if (!this.aligned && !wasAligned) {
        if (++this.misses === 3) {
          this.detected = true;
          this.phase = 'lost';
          return 'alarm';
        }
        return 'slip';
      }
      if (++this.pins < 3) {
        this.pickTime = 0;
        return 'pin';
      }
      this.picking = false;
      this.sneak = false;
      this.flash = 0;
      this.touch = 0.52;
      this.phase = 'escape';
      this.thiefDelay = field.grace + 0.88;
      this.yaw = Math.PI;
      this.pitch = 0.14;
      this.face = 0;
      this.dist = Math.hypot(this.x - this.thiefX, this.z - this.thiefZ);
      return 'steal';
    }
    if (this.phase === 'escape') {
      this.thiefDelay -= dt;
      if (this.thiefDelay <= 0) {
        // Flank the smith on the bridge, then close the gap for the snatch.
        const flank = clamp((this.z - this.thiefZ - 1.5) * 0.35, 0, 1.7);
        const tx = limitX(this.x + flank, this.thiefZ),
          tz = this.z;
        const length = Math.hypot(tx - this.thiefX, tz - this.thiefZ);
        const move = Math.min(1, (field.chase * dt) / Math.max(0.01, length));
        this.thiefZ += (tz - this.thiefZ) * move;
        this.thiefX = limitX(this.thiefX + (tx - this.thiefX) * move, this.thiefZ);
      }
      this.dist = Math.hypot(this.x - this.thiefX, this.z - this.thiefZ);
      if (i.use && this.nearTrap) {
        if (this.inField) {
          this.phase = 'safe';
          this.pulling = 1;
          this.touch = 0.35;
          return 'magnet';
        }
        cue = 'tooFar';
      }
      if (this.dist < field.capture) {
        this.phase = 'lost';
        return 'lose';
      }
    }
    if (this.phase === 'safe') {
      this.pulling = Math.max(0, this.pulling - dt * 1.65);
      const ease = 1 - Math.exp(-dt * 7);
      this.thiefX += (field.trapX - 0.94 - this.thiefX) * ease;
      this.thiefZ += (field.trapZ - this.thiefZ) * ease;
      if (this.nearHome && i.use) {
        this.phase = 'won';
        return 'win';
      }
    }
    return cue;
  }
}
