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
  walk: 5.3,
  sprint: 8.3,
  chase: 7.25,
  reach: 2.65,
  pullRange: 13,
  capture: 1.15,
  grace: 0.88,
  bridge: 2.25,
};
export type Phase = 'ready' | 'approach' | 'escape' | 'safe' | 'won' | 'lost';
export type Input = { right: number; forward: number; sprint: boolean; use: boolean; jump: boolean };
export type Cue = 'steal' | 'magnet' | 'win' | 'lose' | 'jump' | 'start' | 'tooFar';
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
    let cue: Cue | undefined;
    const mag = Math.hypot(i.right, i.forward);
    const dx = i.right * Math.cos(this.yaw) + i.forward * Math.sin(this.yaw);
    const dz = i.right * Math.sin(this.yaw) - i.forward * Math.cos(this.yaw);
    this.speed = mag ? (i.sprint ? field.sprint : field.walk) : 0;
    if (mag) {
      const stride = (this.speed * dt) / Math.max(1, mag);
      const z = clamp(this.z + dz * stride, -27.45, 11.8);
      if (Math.abs(this.x - limitX(this.x, z)) < 0.22) this.z = z;
      this.x = limitX(this.x + dx * stride, this.z);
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
      this.face = Math.atan2(dx, dz);
    }
    if (i.jump && this.y === 0) {
      this.vy = 6;
      cue = 'jump';
    }
    this.vy -= 18 * dt;
    this.y = Math.max(0, this.y + this.vy * dt);
    if (!this.y) this.vy = 0;
    if (this.phase === 'approach' && this.nearCore && i.use) {
      this.phase = 'escape';
      this.thiefDelay = field.grace + 0.88;
      this.yaw = Math.PI;
      this.pitch = 0.2;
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
