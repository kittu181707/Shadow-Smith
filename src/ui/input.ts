import { clamp } from '../sim/layout.js';
import { IDLE, type Input, type Saga } from '../sim/saga.js';
import type { Settings } from './save.js';

/** Keyboard and mouse, touch, or a gamepad: whichever was used last. */
export class Controls {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private stick = { id: -1, x: 0, y: 0, ox: 0, oy: 0 };
  private drag = { id: -1, x: 0, y: 0 };
  private mouse = false;
  /** The browser would not capture the mouse: steer from plain movement and the screen edges. */
  private free = false;
  private edge = 0;
  private looked = 0;
  private pad = new Set<number>();
  touch = false;
  /** Phones and tablets only. A laptop with a touchscreen still has a mouse and keyboard. */
  private readonly handheld =
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    // iPads introduce themselves as Macs, but no Mac has a touchscreen.
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  active = false;
  onMenu: () => void = () => undefined;
  onAny: () => void = () => undefined;
  readonly root: HTMLDivElement;
  private knob: HTMLElement;
  private base: HTMLElement;
  constructor(
    private surface: HTMLElement,
    private saga: Saga,
    private settings: Settings,
    signal: AbortSignal,
  ) {
    const root = (this.root = document.createElement('div'));
    root.className = 'ss-touch';
    root.innerHTML = `<div class="ss-stick"><i></i></div>
      <button data-key="KeyF" class="t-f" aria-label="Throw">F</button><button data-key="Space" class="t-j" aria-label="Jump">Jump</button>
      <button data-key="KeyC" class="t-c" aria-label="Sneak">Sneak</button><button data-key="KeyE" class="t-e" aria-label="Interact">E</button>
      <button data-key="Mouse" class="t-s" aria-label="Strike">Strike</button><button data-key="Escape" class="t-p" aria-label="Pause">II</button>`;
    this.base = root.querySelector('.ss-stick')!;
    this.knob = root.querySelector('.ss-stick i')!;
    surface.append(root);
    const on = <K extends keyof WindowEventMap>(t: Window | Document | HTMLElement, k: K, f: (e: WindowEventMap[K]) => void, extra = {}) =>
      t.addEventListener(k, f as EventListener, { signal, ...extra });
    on(window, 'keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code) && this.active) e.preventDefault();
      if (e.repeat) return;
      this.setTouch(false);
      this.onAny();
      if (e.code === 'Escape' || e.code === 'KeyP') return this.onMenu();
      if (!this.active) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
    });
    on(window, 'keyup', (e) => this.keys.delete(e.code));
    on(window, 'blur', () => this.release());
    on(document, 'pointerlockerror' as 'pointerup', () => (this.free = true));
    on(document, 'pointerlockchange' as 'pointerup', () => {
      if (document.pointerLockElement === surface) this.free = false;
      this.edge = 0;
    });
    on(document, 'mouseleave' as 'mouseout', () => (this.edge = 0));
    on(document, 'mousemove', (e) => {
      if (!this.active || this.touch) return;
      const held = document.pointerLockElement === surface;
      if (!held && !this.free && !this.mouse) return;
      const w = surface.clientWidth || 1,
        x = e.clientX / w;
      // Past the outer fifth of the window the view keeps turning, so you never run out of desk.
      this.edge = held || !this.free ? 0 : x < 0.2 ? (x - 0.2) / 0.2 : x > 0.8 ? (x - 0.8) / 0.2 : 0;
      // Some browsers report one wild jump when the pointer is captured.
      if (Math.abs(e.movementX) > 350 || Math.abs(e.movementY) > 350) return;
      this.turn(e.movementX * 0.0025, e.movementY * 0.0019);
    });
    on(surface, 'pointerdown', (e) => {
      this.onAny();
      if (e.pointerType === 'mouse') {
        this.setTouch(false);
        if (!this.active) return;
        if (e.button === 0) {
          if (document.pointerLockElement === surface || this.free) this.pressed.add('Mouse');
          this.mouse = true;
          this.lock();
        }
        return;
      }
      if (!this.handheld) return;
      this.setTouch(true);
      if (!this.active || (e.target as HTMLElement).closest('button')) return;
      if (e.clientX < window.innerWidth * 0.45 && this.stick.id < 0) {
        this.stick = { id: e.pointerId, x: 0, y: 0, ox: e.clientX, oy: e.clientY };
        this.base.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;opacity:1`;
      } else if (this.drag.id < 0) this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    on(window, 'pointermove', (e) => {
      if (e.pointerId === this.stick.id) {
        const dx = (e.clientX - this.stick.ox) / 52,
          dy = (e.clientY - this.stick.oy) / 52,
          l = Math.max(1, Math.hypot(dx, dy));
        this.stick.x = dx / l;
        this.stick.y = dy / l;
        this.knob.style.transform = `translate(${this.stick.x * 40}px,${this.stick.y * 40}px)`;
      } else if (e.pointerId === this.drag.id) {
        this.turn((e.clientX - this.drag.x) * 0.0062, (e.clientY - this.drag.y) * 0.0044);
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
      }
    });
    const up = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') this.mouse = false;
      if (e.pointerId === this.stick.id) {
        this.stick = { id: -1, x: 0, y: 0, ox: 0, oy: 0 };
        this.base.style.opacity = '';
        this.knob.style.transform = '';
      }
      if (e.pointerId === this.drag.id) this.drag.id = -1;
    };
    on(window, 'pointerup', up);
    on(window, 'pointercancel', up);
    for (const b of root.querySelectorAll<HTMLButtonElement>('button')) {
      const k = b.dataset.key!;
      on(b, 'pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.onAny();
        if (k === 'Escape') return this.onMenu();
        b.setPointerCapture(e.pointerId);
        b.classList.add('on');
        this.keys.add(k);
        this.pressed.add(k);
      });
      const off = () => {
        b.classList.remove('on');
        this.keys.delete(k);
      };
      on(b, 'pointerup', off);
      on(b, 'pointercancel', off);
    }
    on(surface, 'contextmenu', (e) => e.preventDefault());
    this.setTouch(this.handheld);
  }
  private setTouch(v: boolean) {
    v &&= this.handheld;
    this.touch = v;
    this.root.classList.toggle('on', v && this.active);
  }
  setActive(v: boolean) {
    this.active = v;
    this.root.classList.toggle('on', v && this.touch);
    if (!v) this.release();
  }
  private turn(dx: number, dy: number) {
    const g = this.saga,
      s = this.settings;
    if (g.mode !== 'play' || g.busy) return;
    if (dx || dy) this.looked = 1.1;
    g.yaw += dx * s.sensitivity;
    g.pitch = clamp(g.pitch + dy * s.sensitivity * (s.invert ? -1 : 1), -0.12, 0.77);
  }
  lock() {
    if (this.touch || document.pointerLockElement === this.surface) return;
    if (!this.surface.requestPointerLock) {
      this.free = true;
      return;
    }
    try {
      void Promise.resolve(this.surface.requestPointerLock()).catch(() => (this.free = true));
    } catch {
      this.free = true;
    }
  }
  unlock() {
    if (document.pointerLockElement === this.surface) document.exitPointerLock();
  }
  release() {
    this.keys.clear();
    this.pressed.clear();
    this.mouse = false;
    this.edge = 0;
  }
  read(dt: number): Input {
    const k = this.keys,
      p = this.pressed;
    const down = (...c: string[]) => Number(c.some((v) => k.has(v)));
    const i: Input = {
      ...IDLE,
      right: down('KeyD') - down('KeyA'),
      forward: down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown'),
      sprint: !!down('ShiftLeft', 'ShiftRight'),
      jump: p.has('Space'),
      use: p.has('KeyE') || p.has('Enter'),
      hold: !!down('KeyE', 'Enter'),
      sneak: !!down('KeyC', 'ControlLeft'),
      coin: p.has('KeyF'),
      strike: p.has('Mouse') || p.has('KeyJ'),
    };
    if (this.stick.id >= 0) {
      i.right = this.stick.x;
      i.forward = -this.stick.y;
      i.sprint = Math.hypot(this.stick.x, this.stick.y) > 0.9;
    }
    this.saga.rearView = k.has('KeyQ');
    p.clear();
    const spin = down('ArrowRight') - down('ArrowLeft');
    if (spin) this.turn(spin * dt * 2.3, 0);
    if (this.edge) this.turn(this.edge * dt * 2.6, 0);
    const pad = navigator.getGamepads?.().find((v) => v?.connected && v.mapping === 'standard');
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.17 ? 0 : v);
      const [lx, ly, rx, ry] = pad.axes.map(dz);
      if (lx || ly) {
        i.right = lx;
        i.forward = -ly;
      }
      this.turn(rx * dt * 2.7, ry * dt * 1.7);
      const b = (n: number) => pad.buttons[n]?.pressed ?? false;
      const hit = (n: number) => b(n) && !this.pad.has(n);
      i.jump ||= hit(0);
      i.use ||= hit(2);
      i.hold ||= b(2);
      i.strike ||= hit(5) || hit(7);
      i.coin ||= hit(3);
      i.sneak ||= b(1) || b(6);
      i.sprint ||= b(10) || b(4) || Math.hypot(lx, ly) > 0.97;
      this.saga.rearView ||= b(11);
      if (hit(9)) this.onMenu();
      this.pad = new Set(pad.buttons.map((v, n) => (v.pressed ? n : -1)).filter((n) => n >= 0));
    }
    this.follow(i, dt);
    return i;
  }
  /** Swing the camera round behind the smith as he turns, unless you are steering it yourself. */
  private follow(i: Input, dt: number) {
    this.looked = Math.max(0, this.looked - dt);
    const g = this.saga;
    if (!this.settings.follow || this.looked > 0 || g.mode !== 'play' || g.busy || g.rearView) return;
    const push = Math.min(1, Math.hypot(i.right, i.forward));
    // Walking straight at the camera keeps it still, so backing away never spins the view.
    if (push < 0.2 || i.forward < -0.35 * push) return;
    const side = i.right / Math.max(push, Math.hypot(i.right, i.forward));
    g.yaw += side * push * dt * (i.sneak ? 1 : i.sprint ? 2 : 1.6);
  }
}
