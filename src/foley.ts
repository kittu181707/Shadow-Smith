import * as ENGINE from '@gnsx/genesys.js';
import { clamp, type Heist, type Cue } from './heist.js';

const files = {
  pine: '@project/assets/audio/iron/pine.mp3',
  fire: '@project/assets/audio/iron/fire.mp3',
  pins: '@project/assets/audio/iron/pins.mp3',
  boots: '@project/assets/audio/iron/boots.mp3',
  cloth: '@project/assets/audio/iron/cloth.mp3',
};
type Sample = keyof typeof files;

export class Foley {
  private ac?: AudioContext;
  private bus?: GainNode;
  private clips = new Map<Sample, AudioBuffer>();
  private beds = new Map<Sample, { gain: GainNode; pan: StereoPannerNode }>();
  private last = 0;
  private pulse = 0;
  private enemy = 0;
  private next = 0;
  private previous = 0;
  private muted = false;
  private pending = false;
  toggle() {
    this.muted = !this.muted;
    this.level(false);
  }
  private level(paused: boolean) {
    if (this.ac && this.bus)
      this.bus.gain.setTargetAtTime(this.muted || paused ? 0 : 0.84, this.ac.currentTime, 0.027);
  }
  private init() {
    if (!window.AudioContext || this.ac) return;
    const ac = (this.ac = new AudioContext());
    this.bus = ac.createGain();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -9;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    this.bus.connect(comp).connect(ac.destination);
    this.level(false);
    for (const name of Object.keys(files) as Sample[]) {
      void ENGINE.resolveAssetPathsInText(files[name])
        .then((url) => fetch(url))
        .then((res) => res.arrayBuffer())
        .then((bytes) => ac.decodeAudioData(bytes))
        .then((buffer) => {
          if (ac.state === 'closed') return;
          this.clips.set(name, buffer);
          if (name === 'fire' || name === 'pine') {
            const src = ac.createBufferSource(),
              gain = ac.createGain(),
              pan = ac.createStereoPanner();
            // Crossfade the ends of each field recording so there is no click on wrap.
            const n = Math.round(buffer.sampleRate * 0.36);
            for (let i = 0; i < buffer.numberOfChannels; i++) {
              const data = buffer.getChannelData(i);
              for (let j = 0; j < n; j++)
                data[data.length - n + j] = data[data.length - n + j] * (1 - j / n) + data[j] * (j / n);
            }
            src.buffer = buffer;
            src.loop = true;
            src.loopStart = n / ac.sampleRate;
            gain.gain.value = 0;
            src.connect(gain).connect(pan).connect(this.bus!);
            src.start();
            this.beds.set(name, { gain, pan });
          }
        })
        .catch((err: unknown) => console.error('Audio sample ' + name, err));
    }
  }
  private play(name: Sample, offset: number, length: number, amount: number, rate = 1, pan = 0, delay = 0) {
    const ac = this.ac,
      buffer = this.clips.get(name);
    if (!ac || !buffer || !this.bus || this.muted) return;
    const src = ac.createBufferSource(),
      gain = ac.createGain(),
      stereo = ac.createStereoPanner(),
      at = ac.currentTime + delay;
    src.buffer = buffer;
    src.playbackRate.value = rate;
    stereo.pan.value = clamp(pan, -1, 1);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(amount, at + 0.008);
    gain.gain.setValueAtTime(amount, at + (length / rate) * 0.6);
    gain.gain.linearRampToValueAtTime(0, at + length / rate);
    src.connect(gain).connect(stereo).connect(this.bus);
    src.start(at, offset, length);
  }
  // A short damped transient under a heel strike or a heavy latch.
  private thud(f: number, level: number, duration: number, delay = 0) {
    const ac = this.ac;
    if (!ac || !this.bus || this.muted) return;
    const s = ac.createOscillator(),
      g = ac.createGain(),
      at = ac.currentTime + delay;
    s.frequency.setValueAtTime(f, at);
    s.frequency.exponentialRampToValueAtTime(39, at + duration);
    g.gain.setValueAtTime(0.001, at);
    g.gain.linearRampToValueAtTime(level, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    s.connect(g).connect(this.bus);
    s.start(at);
    s.stop(at + duration + 0.02);
  }
  sound(cue: Cue) {
    if (cue === 'start') {
      this.init();
      if (this.ac?.state === 'suspended') void this.ac.resume();
      return;
    }
    const click = (rate: number, delay = 0, pan = 0) => this.play('pins', 0.99, 0.44, 1.34, rate, pan, delay);
    switch (cue) {
      case 'key':
      case 'pick':
      case 'pin':
        click(1.08);
        this.play('pins', 4.43, 0.64, 0.83, 1.22, 0.34, 0.07);
        break;
      case 'toss':
        this.play('cloth', 0.21, 0.44, 0.29, 1.1, -0.48);
        click(1.72, 0.38, 0.8);
        click(1.43, 0.56, 0.83);
        break;
      case 'jump':
        this.play('cloth', 1.05, 0.41, 0.23);
        break;
      case 'land':
        this.play('boots', 2.23, 0.42, 0.64, 0.81);
        this.thud(105, 0.35, 0.25);
        break;
      case 'steal':
      case 'magnet':
      case 'win':
        this.play('pins', 4.34, 1.45, 1.6, 0.68);
        this.thud(136, 0.54, 0.83, 0.15);
        click(0.41, 0.27, -0.27);
        click(0.65, 0.4, 0.34);
        if (cue === 'win')
          for (const t of [0.78, 1.13, 1.48]) {
            this.thud(176, 0.37, 0.17, t);
            this.play('boots', 0.69, 0.15, 0.31, 0.57, -0.32, t);
          }
        break;
      default:
        click(0.59);
        this.thud(105, 0.31, 0.45);
        if (cue === 'lose' || cue === 'seen' || cue === 'alarm') {
          this.play('cloth', 0.55, 1.9, 0.43, 0.56);
          this.thud(86, 0.54, 0.92, 0.13);
        }
    }
  }
  update(h: Heist) {
    if (!this.ac) return;
    if (this.pending !== h.paused) {
      this.pending = h.paused;
      this.level(h.paused);
    }
    if (h.paused) return;
    const dt = clamp(h.elapsed - this.previous, 0, 0.1);
    this.previous = h.elapsed;
    if (!h.elapsed) {
      this.last = 0;
      this.pulse = 0;
      this.enemy = 0;
      this.next = 0;
    }
    for (const [name, bed] of this.beds) {
      const fire = name === 'fire';
      const dx = (fire ? -4.14 : 4) - h.x,
        dz = (fire ? 0.7 : -14) - h.z,
        dist = Math.hypot(dx, dz);
      const vol = fire ? 0.57 / (1 + 0.035 * dist * dist) : 0.135 + 0.095 / (1 + 0.016 * dist * dist);
      const now = this.ac.currentTime;
      bed.gain.gain.setTargetAtTime(vol * (h.picking ? 0.46 : 1), now, 0.12);
      bed.pan.pan.setTargetAtTime(
        (0.79 * (dx * Math.cos(h.yaw) + dz * Math.sin(h.yaw))) / Math.max(dist, 1),
        now,
        0.12,
      );
    }
    if (h.ended) return;
    const step = Math.floor(h.gait);
    if (step !== this.last && h.y === 0) {
      this.last = step;
      const p = (step % 2 ? 1 : -1) * 0.34,
        rate = 0.94 + Math.random() * 0.13;
      const vol = h.sneak ? 0.16 : h.speed > 3 ? 0.47 : 0.34;
      this.play('boots', [0.24, 1.225, 2.26, 3.24, 4.23, 5.245][step % 6], 0.29, vol, rate, p);
      this.play('cloth', [0.34, 1.1, 2.47, 3.57][step % 4], 0.24, vol * 0.42, rate, p * 0.52, 0.047);
      this.thud(99, vol * 0.36, 0.117, 0.036);
      if (h.hasKey && step % 3 === 0) this.play('pins', 4.43, 0.52, 0.185, 1.24, -0.37, 0.05);
    }
    const pursuit = h.phase === 'escape' && h.thiefDelay <= 0;
    const dist = pursuit ? h.dist : h.guardDistance;
    this.enemy += dt * (pursuit ? 3.5 : h.phase === 'approach' ? h.guardSpeed * 1.36 : 0);
    if (this.enemy >= 1) {
      this.enemy %= 1;
      const v = 0.55 / (1 + 0.033 * dist * dist);
      this.play('boots', 3.23, 0.47, v, 0.68, 0.44);
      this.play('pins', 0.96, 0.42, v, 0.64, 0.54, 0.07);
    }
    if (h.exposure > 0.12 || pursuit || h.picking) {
      this.pulse += dt * (1.14 + h.exposure * 0.94 + (pursuit ? 0.71 : 0));
      if (this.pulse >= 1) {
        this.pulse %= 1;
        this.thud(85, 0.21, 0.23);
        this.thud(73, 0.13, 0.18, 0.16);
      }
    }
    if (h.picking && h.elapsed > this.next) {
      this.next = h.elapsed + 0.105;
      this.play('pins', 1.01, 0.15, h.aligned ? 0.55 : 0.135, h.aligned ? 1.25 : 0.93, h.dial - 0.5);
    }
  }
  dispose() {
    void this.ac?.close();
    this.beds.clear();
    this.clips.clear();
  }
}
