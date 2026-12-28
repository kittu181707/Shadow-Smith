import { resolve, track } from '../assets.js';
import { BANK, HUB, clamp, toWorld } from '../sim/layout.js';
import type { Cue, Saga } from '../sim/saga.js';

const FILES = ['pine', 'fire', 'pins', 'boots', 'cloth'] as const;
type Sample = (typeof FILES)[number];
const DORIAN = [0, 3, 5, 7, 10, 12, 15, 17];

/** Five field recordings plus synthesis: weather, footsteps, metal, demons and a score that follows the night. */
export class Sound {
  private ac?: AudioContext;
  private fx!: GainNode;
  private tune!: GainNode;
  private out!: GainNode;
  private hall!: ConvolverNode;
  private clips = new Map<Sample, AudioBuffer>();
  private beds = new Map<string, { gain: GainNode; pan?: StereoPannerNode; tone?: BiquadFilterNode }>();
  private noise!: AudioBuffer;
  private step = 0;
  private foe = 0;
  private pulse = 0;
  private tick = 0;
  private bar = 0;
  private nextBeat = 0;
  private pads: { o: OscillatorNode; g: GainNode }[] = [];
  private last = '';
  volume = 0.85;
  music = 0.6;
  muted = false;

  start() {
    if (this.ac) {
      if (this.ac.state === 'suspended') void this.ac.resume();
      return;
    }
    if (!window.AudioContext) return;
    const ac = (this.ac = new AudioContext());
    this.out = ac.createGain();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    this.out.connect(comp).connect(ac.destination);
    this.fx = ac.createGain();
    this.tune = ac.createGain();
    // Stone hall: two seconds of decaying noise.
    this.hall = ac.createConvolver();
    const len = ac.sampleRate * 2.1,
      ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4);
    }
    this.hall.buffer = ir;
    const wet = ac.createGain();
    wet.gain.value = 0.17;
    this.fx.connect(this.out);
    this.fx.connect(this.hall);
    this.tune.connect(this.out);
    this.tune.connect(this.hall);
    this.hall.connect(wet).connect(this.out);
    this.noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
    const d = this.noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b = 0.97 * b + 0.09 * w;
      d[i] = b * 1.6 + w * 0.12;
    }
    const n = ac.sampleRate * 0.2;
    for (let i = 0; i < n; i++) d[d.length - n + i] = (d[d.length - n + i] * (n - i) + d[i] * i) / n;
    this.bed('river', 420, 0.7);
    this.bed('wind', 260, 1.4);
    this.level(0.01);
    for (const name of FILES) {
      void track(
        resolve('audio/iron/' + name + '.mp3')
          .then((u) => fetch(u))
          .then((r) => r.arrayBuffer())
          .then((v) => ac.decodeAudioData(v)),
      ).then((buffer) => {
        if (!buffer || ac.state === 'closed') return;
        this.clips.set(name, buffer);
        if (name !== 'fire' && name !== 'pine') return;
        const m = Math.round(buffer.sampleRate * 0.36);
        for (let c = 0; c < buffer.numberOfChannels; c++) {
          const v = buffer.getChannelData(c);
          for (let j = 0; j < m; j++) v[v.length - m + j] = v[v.length - m + j] * (1 - j / m) + v[j] * (j / m);
        }
        const src = ac.createBufferSource(),
          gain = ac.createGain(),
          pan = ac.createStereoPanner();
        src.buffer = buffer;
        src.loop = true;
        src.loopStart = m / buffer.sampleRate;
        gain.gain.value = 0;
        src.connect(gain).connect(pan).connect(this.fx);
        src.start();
        this.beds.set(name, { gain, pan });
      });
    }
  }
  private bed(name: string, f: number, q: number) {
    const ac = this.ac!;
    const src = ac.createBufferSource(),
      tone = ac.createBiquadFilter(),
      gain = ac.createGain(),
      pan = ac.createStereoPanner();
    src.buffer = this.noise;
    src.loop = true;
    tone.type = 'bandpass';
    tone.frequency.value = f;
    tone.Q.value = q;
    gain.gain.value = 0;
    src.connect(tone).connect(gain).connect(pan).connect(this.fx);
    src.start();
    this.beds.set(name, { gain, pan, tone });
  }
  private level(dt: number, quiet = false) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    this.out.gain.setTargetAtTime(this.muted ? 0 : 1, t, 0.03);
    this.fx.gain.setTargetAtTime(quiet ? 0 : this.volume, t, 0.05 + dt);
    this.tune.gain.setTargetAtTime(this.music * (quiet ? 0.45 : 1), t, 0.25);
  }
  private play(name: Sample, at: number, length: number, amount: number, rate = 1, pan = 0, delay = 0) {
    const ac = this.ac,
      buffer = this.clips.get(name);
    if (!ac || !buffer || amount < 0.004) return;
    const src = ac.createBufferSource(),
      g = ac.createGain(),
      p = ac.createStereoPanner(),
      t = ac.currentTime + delay;
    src.buffer = buffer;
    src.playbackRate.value = rate;
    p.pan.value = clamp(pan, -1, 1);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amount, t + 0.008);
    g.gain.setValueAtTime(amount, t + (length / rate) * 0.6);
    g.gain.linearRampToValueAtTime(0, t + length / rate);
    src.connect(g).connect(p).connect(this.fx);
    src.start(t, at, length);
  }
  private tone(type: OscillatorType, f0: number, f1: number, amount: number, len: number, delay = 0, bus = this.fx, attack = 0.006, pan = 0) {
    const ac = this.ac;
    if (!ac) return;
    const o = ac.createOscillator(),
      g = ac.createGain(),
      p = ac.createStereoPanner(),
      t = ac.currentTime + delay;
    o.type = type;
    p.pan.value = clamp(pan, -1, 1);
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amount, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(p).connect(bus);
    o.start(t);
    o.stop(t + len + 0.03);
  }
  private hiss(f0: number, f1: number, amount: number, len: number, delay = 0, q = 0.8, attack = 0.02) {
    const ac = this.ac;
    if (!ac) return;
    const s = ac.createBufferSource(),
      b = ac.createBiquadFilter(),
      g = ac.createGain(),
      t = ac.currentTime + delay;
    s.buffer = this.noise;
    b.type = 'bandpass';
    b.Q.value = q;
    b.frequency.setValueAtTime(f0, t);
    b.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amount, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(b).connect(g).connect(this.fx);
    s.start(t, Math.random() * 1.5, len + 0.1);
  }
  private thud(f: number, amount: number, len: number, delay = 0) {
    this.tone('sine', f, 38, amount, len, delay);
  }
  /** Struck metal: a few inharmonic partials. */
  private metal(f: number, amount: number, len: number, delay = 0) {
    [1, 2.76, 5.4, 8.93].forEach((m, i) => this.tone('sine', f * m, f * m * 0.997, amount / (1 + i * 1.3), len / (1 + i * 0.7), delay, this.fx, 0.002));
  }
  private chirp(high: number, pan = 0) {
    for (let i = 0; i < 4; i++) this.tone('triangle', high * (1 + 0.24 * (i % 2)), high * 0.8, 0.11, 0.1, i * 0.095, this.fx, 0.006, pan);
  }
  private pluck(note: number, amount: number, delay = 0, len = 1.9) {
    const f = 146.83 * Math.pow(2, note / 12);
    this.tone('triangle', f, f, amount, len, delay, this.tune, 0.004, ((note * 7) % 11) / 11 - 0.5);
    this.tone('sine', f * 2.003, f * 2, amount * 0.35, len * 0.5, delay, this.tune, 0.003);
  }
  cue(c: Cue) {
    if (c === 'start') this.start();
    if (!this.ac) return;
    const click = (rate: number, delay = 0, pan = 0, k = 1) => this.play('pins', 0.99, 0.44, 1.2 * k, rate, pan, delay);
    switch (c) {
      case 'key': case 'pick': case 'pin':
        click(1.08);
        this.play('pins', 4.43, 0.64, 0.8, 1.22, 0.3, 0.07);
        break;
      case 'toss':
        this.play('cloth', 0.21, 0.44, 0.29, 1.1, -0.48);
        click(1.72, 0.38, 0.8, 0.9);
        click(1.43, 0.56, 0.83, 0.7);
        break;
      case 'jump':
        this.play('cloth', 1.05, 0.41, 0.26);
        break;
      case 'land':
        this.play('boots', 2.23, 0.42, 0.62, 0.81);
        this.thud(105, 0.3, 0.25);
        break;
      case 'slip': case 'tooFar': case 'miss':
        click(0.59);
        this.thud(105, 0.25, 0.35);
        break;
      case 'steal':
        this.play('pins', 4.34, 1.45, 1.2, 0.68);
        this.metal(330, 0.16, 1.6);
        this.metal(495, 0.12, 1.8, 0.12);
        this.thud(136, 0.5, 0.8, 0.1);
        break;
      case 'bank': case 'return':
        this.metal(440, 0.16, 1.7);
        this.metal(660, 0.12, 1.9, 0.12);
        this.thud(90, 0.3, 0.4);
        break;
      case 'restore':
        [0, 3, 7, 10, 12, 19].forEach((n, i) => this.pluck(n, 0.17, 0.4 + i * 0.23, 3));
        this.hiss(180, 900, 0.3, 2.4, 0, 0.7, 0.9);
        break;
      case 'trap': case 'strip':
        this.play('pins', 4.34, 1.2, 1.3, 0.6);
        this.metal(180, 0.3, 1.4);
        this.hiss(2400, 300, 0.5, 0.7);
        this.thud(150, 0.6, 0.9, 0.05);
        break;
      case 'wake': case 'roar':
        this.tone('sawtooth', 92, 41, 0.34, 1.9, 0, this.fx, 0.12);
        this.tone('sawtooth', 97, 44, 0.24, 1.8, 0.03, this.fx, 0.16);
        this.hiss(420, 110, 0.75, 2, 0, 0.9, 0.18);
        break;
      case 'caught': case 'seen': case 'alarm': case 'lost':
        this.play('cloth', 0.55, 1.9, 0.4, 0.56);
        this.thud(86, 0.55, 0.92, 0.05);
        this.tone('sawtooth', 220, 104, 0.12, 0.8);
        break;
      case 'hurt':
        this.thud(170, 0.5, 0.28);
        this.play('cloth', 0.55, 0.4, 0.5, 0.8);
        break;
      case 'swing':
        this.hiss(900, 2600, 0.22, 0.19, 0, 1.2, 0.05);
        break;
      case 'bonk':
        this.thud(210, 0.5, 0.18);
        this.metal(620, 0.15, 0.4);
        this.tone('triangle', 900, 340, 0.16, 0.24, 0.05);
        break;
      case 'capture':
        this.tone('sine', 420, 1500, 0.2, 0.34);
        this.metal(980, 0.1, 0.8, 0.26);
        break;
      case 'bell':
        for (let i = 0; i < 3; i++) this.metal(i % 2 ? 740 : 698, 0.17, 1.3, i * 0.42);
        break;
      case 'glass':
        for (let i = 0; i < 7; i++) this.tone('sine', 2300 + Math.random() * 3000, 1800, 0.05, 0.3, i * 0.035);
        break;
      case 'grab':
        this.chirp(620);
        break;
      case 'laugh':
        this.chirp(760, 0.3);
        break;
      case 'knock':
        this.thud(190, 0.55, 0.13);
        this.play('boots', 0.69, 0.15, 0.55, 0.62);
        break;
      case 'thunder':
        this.hiss(2600, 160, 0.9, 0.55, 0, 0.5, 0.004);
        this.hiss(130, 50, 1.3, 2.6, 0.08, 0.6, 0.05);
        this.thud(80, 0.7, 1.2);
        break;
      case 'spark': case 'conductor':
        this.hiss(3400, 1800, 0.3, 0.22, 0, 2.4);
        this.metal(520, 0.12, 0.7);
        break;
      case 'gust':
        this.metal(880, 0.07, 1.6);
        this.metal(1174, 0.05, 1.6, 0.18);
        this.hiss(220, 820, 0.8, 2.1, 0.3, 0.8, 1);
        break;
      case 'shutter': case 'bridge': case 'gate': case 'crane':
        click(0.41, 0, -0.2);
        click(0.5, 0.2, 0.2);
        this.thud(96, 0.5, 0.6, 0.28);
        break;
      case 'melt':
        for (let i = 0; i < 5; i++) this.tone('sine', 180 + i * 60, 420 + i * 90, 0.11, 0.3, i * 0.07);
        break;
      case 'snuff':
        this.hiss(2600, 380, 0.4, 0.5);
        this.tone('sine', 330, 110, 0.13, 0.7);
        break;
      case 'decoy':
        this.tone('triangle', 500, 1300, 0.16, 0.4);
        this.hiss(900, 3200, 0.2, 0.4);
        break;
      case 'hammer':
        this.metal(410 + Math.random() * 30, 0.42, 1.1);
        click(0.7);
        this.thud(120, 0.6, 0.2);
        break;
      case 'forged': case 'cut':
        [0, 7, 12, 16, 19, 24].forEach((n, i) => this.pluck(n, 0.2, i * 0.14, 4));
        this.metal(587, 0.25, 3.4);
        this.hiss(600, 5200, 0.4, 1.4, 0, 0.8, 0.3);
        break;
      case 'slam':
        this.thud(110, 0.9, 0.7);
        this.hiss(500, 80, 0.9, 0.7, 0, 0.6, 0.004);
        break;
      case 'sword':
        this.hiss(1600, 4200, 0.34, 0.5, 0, 3);
        this.metal(1250, 0.07, 0.6);
        break;
      default:
    }
  }
  /** Score: a low drone, a sparse dulcimer, and drums when something is behind you. */
  private score(g: Saga, dt: number) {
    const ac = this.ac!;
    const dawn = (g.mode === 'cut' && g.cut.id === 'dawn' && g.cut.t > 6) || (g.mode === 'won' && g.daily < 0);
    const king = g.stage === 'king' || g.stage === 'heart' || g.stage === 'sever';
    const chase = g.mode === 'play' && (g.stage === 'escape' || king);
    const raid = g.mode === 'play' && (g.stage === 'raid' || g.stage === 'invasion' || g.bell > 0);
    const root = dawn ? 146.83 : [73.42, 82.41, 65.41, 77.78, 69.3][g.chapter];
    if (!this.pads.length)
      for (let i = 0; i < 4; i++) {
        const o = ac.createOscillator(),
          f = ac.createBiquadFilter(),
          v = ac.createGain();
        o.type = i % 2 ? 'sawtooth' : 'triangle';
        o.detune.value = (i - 1.5) * 7;
        f.type = 'lowpass';
        f.frequency.value = 330;
        v.gain.value = 0;
        o.connect(f).connect(v).connect(this.tune);
        o.start();
        this.pads.push({ o, g: v });
      }
    const chord = dawn ? [1, 1.26, 1.5, 2] : king ? [1, 1.059, 1.5, 2] : [1, 1.5, 2, chase ? 2.38 : 2.997];
    this.pads.forEach((p, i) => {
      p.o.frequency.setTargetAtTime(root * chord[i], ac.currentTime, 1.4);
      p.g.gain.setTargetAtTime((i % 2 ? 0.035 : 0.075) * (dawn ? 1.5 : 1) * (0.8 + 0.2 * Math.sin(g.time * 0.3 + i)), ac.currentTime, 1.2);
    });
    this.nextBeat -= dt;
    if (this.nextBeat > 0) return;
    const fast = chase || raid;
    this.nextBeat = fast ? 60 / (king ? 116 : 128) / 2 : 0.62;
    const b = this.bar++;
    if (fast) {
      const hit = [1, 0, 0.3, 0.55, 0.9, 0, 0.55, 0.3][b % 8];
      if (hit) this.tone('sine', 118, 44, 0.34 * hit, 0.26, 0, this.tune, 0.004);
      if (b % 4 === 2) this.tone('triangle', 300, 120, 0.06, 0.09, 0, this.tune, 0.002);
      if (b % 16 === 0 || (b % 16 === 6 && king)) this.pluck([0, 3, -2, 5][Math.floor(b / 16) % 4] + (king ? -12 : 0), 0.14, 0, 1.4);
    } else if (Math.random() < (dawn ? 0.62 : 0.3)) {
      const scale = dawn ? [0, 4, 7, 9, 12, 16, 19] : DORIAN;
      const n = scale[Math.floor(Math.random() * scale.length)] + (g.chapter % 3) * (dawn ? 0 : 2) - (g.chapter % 2 ? 2 : 0);
      this.pluck(n, 0.07 + Math.random() * 0.05);
      if (Math.random() < 0.25) this.pluck(n + 7, 0.045, 0.31);
    }
  }
  update(g: Saga, dt: number, quiet: boolean) {
    const ac = this.ac;
    if (!ac) return;
    this.level(dt, quiet);
    this.score(g, dt);
    if (quiet) return;
    const now = ac.currentTime;
    const place = (name: string, x: number, z: number, vol: (d: number) => number) => {
      const b = this.beds.get(name);
      if (!b) return;
      const dx = x - g.x,
        dz = z - g.z,
        d = Math.hypot(dx, dz);
      b.gain.gain.setTargetAtTime(vol(d), now, 0.12);
      b.pan?.pan.setTargetAtTime((0.75 * (dx * Math.cos(g.yaw) + dz * Math.sin(g.yaw))) / Math.max(d, 1), now, 0.12);
    };
    const dawn = g.mode === 'cut' && g.cut.id === 'dawn' ? clamp((g.cut.t - 7) / 6, 0, 1) : g.mode === 'won' && g.daily < 0 ? 1 : 0;
    place('fire', -4.14, 0.7, (d) => 0.55 / (1 + 0.035 * d * d));
    place('pine', 4, -14, (d) => 0.13 + 0.09 / (1 + 0.016 * d * d));
    const r = Math.hypot(g.x, g.z),
      off = Math.max(0, HUB - r, r - BANK);
    place('river', g.x, g.z, () => 0.5 / (1 + off * 0.16));
    place('wind', ...toWorld(g.chapter, 8, 40), () => (0.12 + 0.05 * Math.sin(g.time * 0.4)) * (1 - 0.6 * dawn) + (g.stage === 'escape' && g.air ? 0.4 : 0));
    // Birds at sunrise.
    if (dawn > 0.3 && Math.random() < dt * 1.6) {
      const f = 2300 + Math.random() * 1700,
        p = Math.random() * 2 - 1;
      for (let i = 0; i < 2 + Math.random() * 4; i++) this.tone('sine', f * (1 + 0.2 * Math.random()), f * 1.25, 0.032 * dawn, 0.09, i * 0.12, this.fx, 0.01, p);
    }
    if (g.mode !== 'play') return;
    const s = Math.floor(g.gait);
    if (s !== this.step && !g.air && g.liquid < 0.5) {
      this.step = s;
      const p = (s % 2 ? 1 : -1) * 0.3,
        rate = 0.94 + Math.random() * 0.13,
        vol = g.sneak ? 0.14 : g.speed > 3 ? 0.45 : 0.32;
      this.play('boots', [0.24, 1.225, 2.26, 3.24, 4.23, 5.245][s % 6], 0.29, vol, rate, p);
      this.play('cloth', [0.34, 1.1, 2.47, 3.57][s % 4], 0.24, vol * 0.42, rate, p * 0.5, 0.047);
      this.thud(99, vol * 0.33, 0.117, 0.036);
    }
    // Something heavy behind you, or small feet in the yard.
    const near = g.raiders.reduce((m, v) => (v.speed > 0 ? Math.min(m, Math.hypot(v.x - g.x, v.z - g.z)) : m), 99);
    const hunt = g.stage === 'escape' && g.chaser.delay <= 0;
    const kd = g.king.on && g.stage === 'king' && g.king.speed ? Math.hypot(g.king.x - g.x, g.king.z - g.z) : 99;
    const dist = Math.min(hunt ? g.gap : 99, kd);
    this.foe += dt * (dist < 90 ? (hunt ? 3.5 : 1.5) : near < 90 ? 6 : 0);
    if (this.foe >= 1) {
      this.foe %= 1;
      if (dist < 90 && !g.temple.flies) {
        const v = 0.55 / (1 + 0.03 * dist * dist);
        this.play('boots', 3.23, 0.47, v, 0.62, 0.3);
        this.thud(74, v, 0.3);
      } else if (near < 90) this.play('boots', 1.225, 0.16, 0.22 / (1 + 0.04 * near * near), 1.9);
      if (dist < 90 && g.temple.flies) this.hiss(500, 200, 0.5 / (1 + 0.04 * dist * dist), 0.26);
    }
    if (g.exposure > 0.12 || (hunt && dist < 9)) {
      this.pulse += dt * (1.14 + g.exposure * 0.94 + (hunt ? 0.71 : 0));
      if (this.pulse >= 1) {
        this.pulse %= 1;
        this.thud(85, 0.2, 0.23);
        this.thud(73, 0.13, 0.18, 0.16);
      }
    }
    // Lock tumblers tick faster as the needle nears the band.
    const lock = g.temple as unknown as { picking?: boolean; aligned?: boolean; dial?: number };
    if (lock.picking && (this.tick += dt) > 0.105) {
      this.tick = 0;
      this.play('pins', 1.01, 0.15, lock.aligned ? 0.5 : 0.12, lock.aligned ? 1.25 : 0.93, (lock.dial ?? 0.5) - 0.5);
    }
    const tell = g.hazards.length && g.hazards.some((h) => h.kind === 'bolt' && h.t < 0.05) ? 'bolt' : '';
    if (tell && tell !== this.last) this.hiss(2200, 4200, 0.12, 0.9, 0, 3, 0.7);
    this.last = tell;
  }
  suspend(v: boolean) {
    if (!this.ac || this.ac.state === 'closed') return;
    void (v ? this.ac.suspend() : this.ac.resume());
  }
  dispose() {
    void this.ac?.close();
  }
}
