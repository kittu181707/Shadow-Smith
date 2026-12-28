import { Heist, type Cue, clamp, field } from './heist.js';

import { Foley } from './foley.js';
export class Interface {
  private el = document.createElement('div');
  private events = new AbortController();
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private panel = document.createElement('div');
  private status = document.createElement('div');
  private help = document.createElement('div');
  private button = document.createElement('button');
  private heading = document.createElement('div');
  private caption = document.createElement('div');
  private clock = document.createElement('span');
  private foley = new Foley();
  private risk = document.createElement('div');
  private dial = document.createElement('div');
  private zone = document.createElement('b');
  private needle = document.createElement('i');
  private legend = document.createElement('div');
  private dragging = false;
  private last = '';

  constructor(
    container: HTMLElement,
    private h: Heist,
  ) {
    const root = this.el;
    root.className = 'ss-raid';
    const style = document.createElement('style');
    style.textContent = `
    .ss-raid{position:absolute;inset:0;overflow:hidden;z-index:20;pointer-events:auto;color:#fff7df;background:radial-gradient(ellipse at center,transparent 45%,rgba(4,9,17,.35));font:500 clamp(12px,1.33vw,17px)/1.4 'Segoe UI',sans-serif;user-select:none;text-align:left}
    .ss-raid *{box-sizing:border-box}
    .ss-raid .ss-panel{position:absolute;inset:0;padding:6% 6%;display:flex;align-items:flex-start;justify-content:center;flex-direction:column;background:linear-gradient(90deg,rgba(6,8,24,.96),rgba(9,12,35,.7) 30%,transparent 68%)}
    .ss-raid .ss-panel[hidden],.ss-raid [hidden]{display:none}
    .ss-raid .ss-title{font:normal clamp(32px,min(6.8vw,11vh),106px)/.94 Georgia,serif;letter-spacing:-.04em;white-space:pre-line;color:#fff4d8;text-shadow:0 3px 20px #0a0c23;margin:3vh 0}
    .ss-raid .ss-chapter{color:#ffc676;font-size:.74em;letter-spacing:.25em;text-transform:uppercase}
    .ss-raid .ss-copy{max-width:min(26em,48%);text-shadow:0 2px 5px #000;line-height:1.6;font-weight:450}
    .ss-raid button{border:1px solid #ffdc9e;border-radius:4px;font:700 .88em 'Segoe UI',sans-serif;background:#d5ad72;color:#21172b;cursor:pointer;padding:.95em 2em;margin-top:3vh;letter-spacing:.04em}
    .ss-raid button:hover{background:#fff0bc}
    .ss-raid .ss-objective,.ss-raid .ss-time,.ss-raid .ss-help{position:absolute;padding:.55em 1.25em;text-shadow:0 1px 3px #000,0 0 12px #000;background:linear-gradient(90deg,#090e15a8,transparent);font-family:Georgia,serif;letter-spacing:.045em}
    .ss-raid .ss-objective{top:max(48px,5%);left:3%;border-left:2px solid #c89c5c}
    .ss-raid .ss-time{top:max(48px,5%);right:3%;font-variant-numeric:tabular-nums;color:#ffdc97}
    .ss-raid .ss-help{background:linear-gradient(90deg,transparent,#060b12cc 18%,#060b12cc 82%,transparent);padding:.67em 2.8em;border-bottom:1px solid #d4a76d55;bottom:4%;left:50%;transform:translateX(-50%);max-width:95%;width:max-content;font-size:.86em;text-align:center;color:#ffe6b5}
    `;
    style.textContent += `
    .ss-raid .ss-risk{position:absolute;left:50%;top:12%;transform:translateX(-50%);width:min(30vw,285px);text-align:center;color:#faf1dc;font:600 12px Georgia,serif;letter-spacing:.16em;text-shadow:1px 2px 4px black}
    .ss-raid .ss-pick{position:absolute;left:50%;bottom:17%;transform:translateX(-50%);width:min(85vw,480px);background:linear-gradient(90deg,transparent,#080d12ec 14%,#080d12ec 86%,transparent);padding:20px 42px 25px;text-align:center;font:normal 15px Georgia;letter-spacing:.08em;color:#f8dcaa}
    .ss-raid .ss-track{margin-top:18px;position:relative;height:24px;border-block:1px solid #be965d88;background:repeating-linear-gradient(90deg,#b3ae9744 0 1px,transparent 1px 5%)}
    .ss-raid .ss-track b,.ss-raid .ss-track i{position:absolute;inset-block:0;width:23%;background:#dea04a8f;border-inline:1px solid #ffe0a4}
    .ss-raid .ss-track i{width:3px;inset-block:-6px;background:white;box-shadow:0 0 9px white}
    `;
    this.risk.className = 'ss-risk';
    this.dial.className = 'ss-pick';
    const track = document.createElement('div');
    track.className = 'ss-track';
    track.append(this.zone, this.needle);
    this.dial.append(this.legend, track);
    root.append(this.risk, this.dial);
    const label = document.createElement('div');
    label.className = 'ss-chapter';
    label.textContent = 'I   /   The iron heist';
    this.panel.className = 'ss-panel';
    this.status.className = 'ss-objective';
    this.help.className = 'ss-help';
    this.heading.className = 'ss-title';
    this.caption.className = 'ss-copy';
    this.clock.className = 'ss-time';
    this.panel.append(label, this.heading, this.caption, this.button);
    root.append(style, this.status, this.clock, this.help, this.panel);
    container.append(root);
    const { signal } = this.events;
    this.button.addEventListener('click', () => this.launch(), { signal });
    root.addEventListener(
      'pointerdown',
      (e) => {
        if (this.panel.hidden && e.button === 0) {
          this.dragging = true;
          this.lock();
        }
      },
      { signal },
    );
    window.addEventListener(
      'pointerup',
      () => {
        this.dragging = false;
      },
      { signal },
    );
    document.addEventListener(
      'mousemove',
      (e) => {
        if (!this.panel.hidden || (!this.dragging && document.pointerLockElement !== root)) return;
        h.yaw += e.movementX * 0.0027;
        h.pitch = clamp(h.pitch + e.movementY * 0.002, -0.12, 0.77);
      },
      { signal },
    );
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.code === 'KeyM') {
          this.foley.toggle();
          return;
        }
        if ((e.code === 'Enter' || e.code === 'KeyR') && !this.panel.hidden) {
          e.preventDefault();
          this.launch();
          return;
        }
        if (e.code === 'KeyP' || e.code === 'Escape') {
          if (h.paused) this.launch();
          else this.pause();
          return;
        }
        if (!this.panel.hidden) return;
        this.keys.add(e.code);
        this.pressed.add(e.code);
      },
      { signal, capture: true },
    );
    window.addEventListener(
      'keyup',
      (e) => {
        this.keys.delete(e.code);
      },
      { signal, capture: true },
    );
    window.addEventListener('blur', () => this.pause(), { signal });
    this.paint();
  }
  private lock() {
    if (!document.pointerLockElement && this.el.requestPointerLock) {
      try {
        Promise.resolve(this.el.requestPointerLock()).catch(() => {
          /* browsers without pointer lock use the drag handler */
        });
      } catch {
        /* drag still works */
      }
    }
  }
  private unlock() {
    if (document.pointerLockElement === this.el) document.exitPointerLock();
  }
  private launch() {
    if (this.h.paused) this.h.paused = false;
    else this.h.start();
    this.keys.clear();
    this.pressed.clear();
    this.paint();
    this.lock();
    this.sound('start');
  }
  private pause() {
    if (this.h.phase === 'ready' || this.h.ended) return;
    this.h.paused = true;
    this.keys.clear();
    this.pressed.clear();
    this.unlock();
    this.paint();
  }
  input() {
    const down = (c: string) => Number(this.keys.has(c));
    const i = {
      right: down('KeyD') - down('KeyA'),
      forward: down('KeyW') - down('KeyS'),
      sprint: !!(down('ShiftLeft') || down('ShiftRight')),
      jump: this.pressed.has('Space'),
      use: this.pressed.has('KeyE'),
      sneak: !!down('KeyC'),
      coin: this.pressed.has('KeyF'),
    };
    this.h.rearView = this.keys.has('KeyQ');
    this.pressed.clear();
    return i;
  }
  sound(cue: Cue) {
    this.foley.sound(cue);
  }
  paint() {
    const h = this.h,
      p = h.paused ? 'pause' : h.phase;
    this.foley.update(h);
    this.risk.hidden = p !== 'approach' || h.picking || (!h.lure && h.exposure === 0);
    if (!this.risk.hidden) {
      const word = h.watched
        ? 'IN SIGHT'
        : h.audible
          ? 'FOOTSTEPS HEARD'
          : h.lure
            ? 'DISTRACTED   ' + h.lure.toFixed(1) + ' s'
            : 'SUSPICIOUS';
      this.risk.textContent = word + (h.exposure ? '    ' + Math.ceil(100 * h.exposure) + '%' : '');
      this.risk.style.color = h.exposure > 0.3 ? '#ff8456' : '#fff1cd';
    }
    this.dial.hidden = p !== 'approach' || !h.picking;
    if (!this.dial.hidden) {
      this.legend.textContent = 'TUMBLER   ' + (h.pins + 1) + ' / 3     ·     STRIKES   ' + h.misses + ' / 3';
      this.needle.style.left = h.dial * 100 + '%';
      this.zone.style.left = (h.notch - 0.115) * 100 + '%';
      this.zone.style.background = h.aligned ? '#97d8b6dd' : '#dea04a8f';
    }
    if (p !== this.last) {
      this.last = p;
      const menu = p === 'pause' || p === 'ready' || h.ended;
      this.panel.hidden = !menu;
      this.status.hidden = this.help.hidden = this.clock.hidden = menu;
      if (menu) {
        this.unlock();
        this.heading.textContent =
          p === 'ready'
            ? 'Shadow\nSmith'
            : p === 'pause'
              ? 'Paused'
              : p === 'won'
                ? 'Iron secured'
                : h.detected
                  ? 'Alarm raised'
                  : 'Core stolen';
        this.caption.textContent =
          p === 'ready'
            ? 'The Hollow King cursed your sister. Lift the sentry’s key, crack the iron seal and escape with the first core of the Dawnblade.'
            : p === 'pause'
              ? 'WASD move  ·  C sneak  ·  F distract  ·  Mouse look  ·  Shift sprint  ·  Space jump  ·  E interact  ·  M sound'
              : p === 'won'
                ? 'One of five cores recovered in ' +
                  h.elapsed.toFixed(1) +
                  ' seconds. From her room, you hear three knocks.'
                : h.detected
                  ? h.misses >= 3
                    ? 'Three missed pins tripped the alarm. Press E as the needle crosses the gold band.'
                    : 'The sentry caught you. Toss a coin at the bridge, then hold C and slip behind him.'
                  : 'The iron thief caught you. Sprint back across the bridge and spring the magnet as it gets close.';
        this.button.textContent =
          p === 'ready' ? 'Begin heist   →' : p === 'pause' ? 'Resume   →' : 'Retry heist   ↻';
      }
    }
    if (!this.panel.hidden) return;
    const [x, z] = h.target;
    const distance = Math.hypot(x - h.x, z - h.z);
    const heading = Math.atan2(x - h.x, h.z - z) - h.yaw;
    const arrow = Math.cos(heading) > 0.82 ? '↑' : Math.sin(heading) > 0 ? '→' : '←';
    const title =
      h.phase === 'approach'
        ? !h.hasKey
          ? 'Lift the sentry’s key'
          : h.picking
            ? 'Crack the iron seal'
            : 'Steal the Iron Core'
        : h.phase === 'escape'
          ? 'Lure the thief to the magnet'
          : 'Bank the core at the forge';
    this.status.textContent = title + '    ' + (distance > 2 ? arrow + ' ' + Math.ceil(distance) + ' m' : '');
    this.clock.textContent =
      (h.sneak ? 'Crouch   /   ' : h.hasKey ? 'Key   /   ' : 'Fe   /   ') + h.elapsed.toFixed(1) + ' s';
    this.help.textContent =
      h.phase === 'approach'
        ? h.picking
          ? 'E   ·   Set the pin when the gold band turns green'
          : !h.hasKey
            ? h.canLift
              ? 'E   ·   Lift key'
              : h.guardDistance >= 12
                ? 'WASD   Move     /     Shift   Sprint     /     Approach the bridge'
                : h.lure > 0
                  ? 'Hold C   ·   Sneak behind the sentry on the left side of the bridge'
                  : h.coinCooldown > 0
                    ? 'Stay low   ·   Wait for another coin'
                    : 'F   ·   Toss a coin over the right parapet'
            : h.nearCore
              ? 'E   ·   Pick the lock'
              : h.guardDistance < 6
                ? 'Keep C held   ·   Slip past him toward the temple'
                : 'Reach the iron seal   ·   Shift to sprint'
        : h.phase === 'escape'
          ? h.thiefDelay > field.grace
            ? 'The guardian wakes!'
            : h.nearTrap
              ? h.inField
                ? 'E   ·   Trigger magnet'
                : 'Hold here  ·  Wait for the thief'
              : 'Sprint to the magnet   ·   Thief ' + Math.ceil(h.dist) + ' m behind  ·  Q   Look back'
          : h.nearHome
            ? 'E   ·   Secure Fe'
            : 'Thief trapped   ·   Find the blue socket';
    this.help.style.borderColor =
      (h.phase === 'escape' && h.nearTrap && h.inField) ||
      (h.nearCore && h.phase === 'approach') ||
      (h.phase === 'safe' && h.nearHome)
        ? '#73efff'
        : '#ffffff26';
  }
  dispose() {
    this.events.abort();
    this.unlock();
    this.el.remove();
    this.foley.dispose();
  }
}
