import { HUB, SOLID, TRAPS, clamp, pushHouse, toWorld, wrap, TRAP_D } from './layout.js';
import type { Input, Saga } from './saga.js';
import { TRAP_WORDS, push } from './saga.js';

export const FORMS = ['Iron', 'Helium', 'Copper', 'Gallium', 'Shadow'];
const TELL = ['His armour is iron. You know what iron fears.', 'He floats. Something at home still breathes in.', 'He conducts. Close the circuit.', 'His skin runs silver. Bring the heat.', 'You cannot see him. Make him glow.'];
/** Every form he wears is one you have already robbed. */
export class King {
  on = false;
  x = 0;
  z = 0;
  yaw = 0;
  form = 0;
  speed = 0;
  gait = 0;
  lift = 0;
  raise = 0;
  kneel = 0;
  open = 0;
  stun = 0;
  wind = 0;
  rest0 = 2;
  bolt = 4;
  revealed = false;
  struckOnce = false;
  pull = 0;
  enter() {
    [this.x, this.z] = toWorld(0, 0, 22);
    this.on = true;
    this.form = 0;
    this.stun = this.wind = this.kneel = this.open = this.pull = 0;
    this.rest0 = 2.4;
    this.revealed = false;
  }
  rest() {
    this.wind = 0;
    this.rest0 = 3;
    if (this.on && this.form < 5) [this.x, this.z] = toWorld(this.form, 0, 6);
  }
  struck(g: Saga) {
    if (g.stage === 'sever') {
      if (g.near(this.x, this.z, 4.5)) {
        g.emit('cut');
        g.endKing();
      }
      return;
    }
    if (g.stage !== 'king' || this.stun <= 0 || !g.near(this.x, this.z, 3.6)) return;
    g.emit('strip');
    this.stun = 0;
    this.revealed = false;
    this.form++;
    this.rest0 = 2.6;
    g.hp = Math.min(5, g.hp + 1);
    if (this.form >= 5) {
      g.go('heart');
      this.kneel = 1;
      this.wind = 0;
      g.hazards = [];
      g.emit('roar');
    }
  }
  step(g: Saga, dt: number, i: Input) {
    if (g.stage === 'sever') {
      g.say('Cut the curse', 'Click   ·   Raise the Dawnblade', [this.x, this.z], true);
      if (i.use) this.struck(g);
      return;
    }
    if (g.stage === 'heart') {
      this.open = Math.min(1, this.open + dt * 0.7);
      this.speed = 0;
      this.raise = 0;
      this.lift += (0 - this.lift) * Math.min(1, dt * 3);
      const near = g.near(this.x, this.z, 3.7);
      g.say('His heart is made of stolen shadows', near ? 'Hold  E   ·   STEAL HIS SHADOW' : 'He is on his knees   ·   Go to him', [this.x, this.z], near);
      if (near && i.hold) {
        this.pull = Math.min(1, this.pull + dt / 2.8);
        g.touch = 0.4;
        g.face = Math.atan2(this.x - g.x, this.z - g.z);
        if (this.pull >= 1) {
          g.emit('steal');
          g.go('sever');
        }
      } else this.pull = Math.max(0, this.pull - dt * 0.3);
      return;
    }
    const f = this.form;
    const trap = TRAPS[f];
    const gate = toWorld(f, 0, TRAP_D);
    const near = g.near(...trap, 4.4);
    const inField = Math.hypot(this.x - gate[0], this.z - gate[1]) < 5.4;
    this.lift += ((f === 1 && this.stun <= 0 ? 1.5 : 0) - this.lift) * Math.min(1, dt * 2.5);
    this.raise += (((this.wind > 0 ? 1 : 0) as number) - this.raise) * Math.min(1, dt * 7);
    if (this.stun > 0) {
      this.stun -= dt;
      this.speed = 0;
      const k = Math.min(1, dt * 4);
      this.x += (gate[0] - this.x) * k * 0.6;
      this.z += (gate[1] - this.z) * k * 0.6;
      const close = g.near(this.x, this.z, 3.6);
      g.say('Strike while he is held!', close ? 'Click   ·   Dawnblade' : 'Get to him', [this.x, this.z], true);
      if (this.stun <= 0) {
        this.revealed = false;
        this.rest0 = 1.2;
      }
      return;
    }
    const ready = g.cool[f] === 0;
    g.say(
      'The Hollow King   ·   ' + FORMS[f] + ' form',
      near ? (inField ? (ready ? 'E   ·   ' + TRAP_WORDS[f].verb : 'It is still charging') : 'Hold here   ·   Draw him onto the road') : TELL[f] + '   Lead him to the ' + TRAP_WORDS[f].name,
      trap,
      near && inField && ready,
    );
    if (i.use && near) {
      if (inField && ready) {
        g.cool[f] = 1;
        this.stun = 5.2;
        this.wind = 0;
        this.revealed = true;
        g.victim[f] = { x: this.x, y: 2.4 + this.lift, z: this.z, t: 2.2 };
        g.hazards = [];
        g.emit('trap');
        g.emit('roar');
        return;
      }
      g.emit('tooFar');
    }
    const dx = g.x - this.x,
      dz = g.z - this.z,
      d = Math.hypot(dx, dz);
    this.yaw += wrap(Math.atan2(dx, dz) - this.yaw) * Math.min(1, dt * (this.wind > 0 ? 0.8 : 3));
    this.rest0 = Math.max(0, this.rest0 - dt);
    if (this.wind > 0) {
      this.speed = 0;
      this.wind -= dt;
      if (this.wind <= 0) this.rest0 = 1.7;
      return;
    }
    const v = (d > 7 ? 3.5 : 2.35) * (f === 4 ? 0.9 : 1) * g.assist;
    this.speed = d > 1.9 ? v : 0;
    if (this.speed) {
      this.x += (dx / d) * v * dt;
      this.z += (dz / d) * v * dt;
      const r = Math.hypot(this.x, this.z),
        lim = HUB + 0.5;
      if (r > lim && Math.hypot(g.x, g.z) < HUB) {
        const k = Math.max(lim / r, 1 - dt * 2);
        this.x *= k;
        this.z *= k;
      }
      [this.x, this.z] = pushHouse(this.x, this.z, 1);
      for (const [cx, cz, cr] of SOLID) [this.x, this.z] = push(this.x, this.z, cx, cz, cr + 0.6);
      this.gait += (v * dt) / 2.4;
    }
    if (d < 3.7 && this.rest0 === 0) {
      this.wind = 1.0;
      const reach = clamp(d, 1.4, 2.6);
      const x = this.x + (dx / d) * reach,
        z = this.z + (dz / d) * reach;
      g.hazard('slam', x, z, x, z, 2.5, 1.0, 0.22);
    }
    this.bolt -= dt;
    if (this.bolt <= 0 && d > 5) {
      this.bolt = 3.1;
      const x = g.x + g.vx * 0.5,
        z = g.z + g.vz * 0.5;
      g.hazard('bolt', x, z, x, z, 1.25, 1.05, 0.2);
    }
  }
}
