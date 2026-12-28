import { BANK, BEARING, HIDEOUT, HUB, SOCKETS, TRAPS } from '../sim/layout.js';
import type { Saga } from '../sim/saga.js';
import { Iron } from '../sim/temples.js';
import { shots, TITLES } from '../story.js';
import { CSS } from './hud.css.js';
import { clock } from './save.js';

const SYMBOL = ['Fe', 'He', 'Cu', 'Ga', 'Ne'];
const COLOR = ['#ff8a3a', '#ffe2a0', '#5fe8b0', '#a9c8ff', '#ff5038'];
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: HTMLElement) => {
  const e = document.createElement(tag);
  e.className = cls;
  parent?.append(e);
  return e;
};
/** Writes only when something changed, so the overlay costs nothing between events. */
const text = (e: HTMLElement, v: string) => {
  if (e.textContent !== v) e.textContent = v;
};
const KEYS: Record<string, string> = { E: 'E', F: 'F', C: 'C', WASD: 'WASD', Shift: 'Shift', Click: 'Click' };

export class Hud {
  readonly root = make('div', 'ss');
  readonly view = make('canvas', 'view', this.root);
  private play = make('div', '', this.root);
  private obj = make('div', 'ss-obj', this.play);
  private objText = make('span', '', this.obj);
  private objDist = make('b', '', this.obj);
  private top = make('div', 'ss-top', this.play);
  private clock = make('div', 'ss-clock', this.top);
  private cores = make('div', 'ss-cores', this.top);
  private life = make('div', 'ss-life', this.top);
  private map = make('canvas', 'ss-map', this.top);
  private help = make('div', 'ss-help', this.play);
  private ban = make('div', 'ss-ban', this.play);
  private risk = make('div', 'ss-risk', this.play);
  private riskFill = make('i', '', this.risk);
  private pick = make('div', 'ss-pick', this.play);
  private pickText = make('div', '', this.pick);
  private track = make('div', 'ss-track', this.pick);
  private zone = make('b', '', this.track);
  private needle = make('i', '', this.track);
  private ring = make('div', 'ss-ring', this.play);
  private ringBig: HTMLElement;
  private pull = make('div', 'ss-pull', this.play);
  private pullFill = make('i', '', this.pull);
  private keys = make('div', 'ss-hints', this.play);
  readonly bell = make('div', 'ss-bell', this.play);
  private bellText = make('p', '', this.bell);
  private cap = make('div', 'ss-cap', this.root);
  private card = make('div', 'ss-card', this.root);
  private down = make('div', 'ss-down', this.root);
  readonly skip = make('button', 'ss-skip', this.root);
  readonly panel = make('div', 'ss-panel', this.root);
  readonly load = make('div', 'ss-load', this.root);
  private lastHelp = '';
  private lastShot = '';
  private frame = 0;
  constructor(container: HTMLElement) {
    const style = make('style');
    style.textContent = CSS;
    this.root.prepend(style);
    make('div', 'ss-bar a', this.root);
    make('div', 'ss-bar b', this.root);
    this.root.append(this.cap, this.card, this.skip, this.panel, this.load);
    this.load.innerHTML = '<h1>The Shadow Smith</h1><div><i></i></div>';
    for (let i = 0; i < 5; i++) {
      const c = make('i', '', this.cores);
      c.textContent = SYMBOL[i];
      c.style.setProperty('--c', COLOR[i]);
      make('i', '', this.life);
    }
    make('i', '', this.ring);
    this.ringBig = make('b', '', this.ring);
    for (const [k, v] of [['W A S D', 'Move'], ['Mouse', 'Look'], ['Shift', 'Sprint'], ['C', 'Sneak'], ['Space', 'Jump'], ['E', 'Interact'], ['Click', 'Strike'], ['F', 'Throw'], ['Q', 'Look back'], ['P', 'Pause'], ['H', 'Hide keys']]) {
      const row = make('div', '', this.keys);
      make('kbd', '', row).textContent = k;
      row.append(v);
    }
    this.skip.textContent = 'Skip   ▸';
    this.play.hidden = this.cap.hidden = this.card.hidden = this.down.hidden = this.skip.hidden = this.panel.hidden = true;
    this.map.width = this.map.height = 220;
    this.map.setAttribute('aria-label', 'Map of the valley');
    container.append(this.root);
  }
  showKeys = true;
  progress(k: number) {
    (this.load.querySelector('i') as HTMLElement).style.width = k * 100 + '%';
    if (k >= 1) this.load.classList.add('off');
  }
  paint(g: Saga, touch: boolean, menu: boolean, inset: boolean) {
    const cut = g.mode === 'cut' && g.cut.id !== 'wake';
    this.root.classList.toggle('cut', cut && !menu);
    this.root.classList.toggle('touch', touch);
    this.play.hidden = menu || cut || g.mode === 'title' || g.mode === 'won';
    this.down.hidden = menu || g.mode !== 'down';
    this.skip.hidden = !cut || menu;
    this.cap.hidden = this.card.hidden = !cut || menu;
    if (cut) this.caption(g);
    else this.lastShot = '';
    if (!this.down.hidden) {
      const key = g.downText;
      if (this.down.dataset.key !== key) {
        this.down.dataset.key = key;
        this.down.innerHTML = '<h2></h2><p>Solved puzzles stay solved.</p>';
        this.down.querySelector('h2')!.textContent = key;
      }
    }
    if (this.play.hidden) return;
    this.frame++;
    this.keys.hidden = touch || !this.showKeys;
    text(this.objText, g.mode === 'cut' ? 'Run!' : g.objective);
    if (g.target) {
      const [x, z] = g.target;
      const d = Math.hypot(x - g.x, z - g.z);
      const h = Math.atan2(x - g.x, g.z - z) - g.yaw;
      text(this.objDist, d > 2 ? (Math.cos(h) > 0.82 ? '↑' : Math.cos(h) < -0.5 ? '↓' : Math.sin(h) > 0 ? '→' : '←') + ' ' + Math.ceil(d) + ' m' : '');
    } else text(this.objDist, '');
    text(this.clock, clock(g.clock));
    [...this.cores.children].forEach((c, i) => {
      const cls = g.stored[i] ? 'on' : g.lost[i] || g.raiders.some((r) => r.loot === i) ? 'lost' : g.carrying === i ? 'held' : '';
      if (c.className !== cls) c.className = cls;
    });
    [...this.life.children].forEach((c, i) => {
      const cls = i < g.hp ? '' : 'off';
      if (c.className !== cls) c.className = cls;
    });
    const hint = g.mode === 'play' ? g.hint : '';
    this.help.hidden = !hint;
    if (hint !== this.lastHelp) {
      this.lastHelp = hint;
      this.help.replaceChildren(
        ...hint.split(/(\s+)/).map((w) => {
          if (!KEYS[w]) return document.createTextNode(w);
          const k = document.createElement('kbd');
          k.textContent = touch ? { WASD: 'Stick', C: 'Sneak', Click: 'Strike', Shift: 'Push far' }[w] ?? w : w;
          return k;
        }),
      );
    }
    this.help.classList.toggle('hot', g.hot);
    text(this.ban, g.banner);
    this.ban.style.color = /SIGHT|HEARD|FEELS|SEES|CLOSE/.test(g.banner) ? '#ff8456' : '#fff1cd';
    this.ban.hidden = !g.banner || g.stage === 'raid' || g.stage === 'bank' || g.stage === 'king';
    this.risk.hidden = g.exposure <= 0;
    this.riskFill.style.width = g.exposure * 100 + '%';
    const iron = g.temple instanceof Iron && g.temple.picking && g.stage === 'road' ? g.temple : undefined;
    this.pick.hidden = !iron;
    if (iron) {
      text(this.pickText, 'TUMBLER   ' + (iron.pins + 1) + ' / 3     ·     STRIKES   ' + iron.misses + ' / 3');
      this.needle.style.left = iron.dial * 100 + '%';
      this.zone.style.left = (iron.notch - 0.115) * 100 + '%';
      this.zone.className = iron.aligned ? 'ok' : '';
    }
    const forging = g.stage === 'forge' && g.forge.beat >= 0;
    this.ring.hidden = !forging;
    if (forging) {
      const k = 0.28 + g.ring * 0.72;
      this.ringBig.style.transform = `scale(${k})`;
      this.ringBig.style.borderColor = g.ring < 0.2 ? '#9ff0c0' : '#fff';
    }
    this.pull.hidden = g.stage !== 'heart';
    this.pullFill.style.width = g.king.pull * 100 + '%';
    const away = g.bell > 0 && g.stage !== 'raid' && g.stage !== 'invasion' && Math.hypot(g.x, g.z) > HUB;
    this.bell.hidden = !away;
    if (away) {
      this.bell.classList.toggle('bare', !inset);
      const n = g.raiders.filter((r) => r.state !== 'caught').length + g.queue.length;
      const grab = g.raiders.some((r) => r.state === 'grab');
      text(this.bellText, g.raiders.some((r) => r.loot >= 0) ? 'They have one of your cores!' : grab ? 'Something is inside your forge.' : 'The bell rings. ' + n + (n === 1 ? ' demon' : ' demons') + ' at home. Go back, or trust your traps.');
    }
    if (this.frame % 3 === 0) this.chart(g);
  }
  private caption(g: Saga) {
    const list = shots(g.cut.id, g.chapter);
    const s = list.find((v) => g.cut.t < v.until) ?? list[list.length - 1];
    const key = g.cut.id + g.chapter + list.indexOf(s);
    if (!s || key === this.lastShot) return;
    this.lastShot = key;
    this.cap.replaceChildren();
    if (s.speaker) make('small', '', this.cap).textContent = s.speaker;
    if (s.text) this.cap.append(s.text);
    this.card.replaceChildren();
    if (s.title) {
      make('h2', 'ss-serif', this.card).textContent = s.title;
      make('p', '', this.card).textContent = s.sub ?? '';
    }
  }
  private chart(g: Saga) {
    const c = this.map.getContext('2d')!;
    const S = 220,
      k = S / 104;
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath();
    c.arc(S / 2, S / 2, S / 2 - 2, 0, 7);
    c.fillStyle = '#070c16c4';
    c.fill();
    c.clip();
    c.translate(S / 2, S / 2);
    BEARING.forEach((b, i) => {
      const s = Math.sin(b),
        z = -Math.cos(b);
      c.strokeStyle = i === g.chapter ? '#ffe2ae' : '#6f7c92';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(s * HUB * k, z * HUB * k);
      c.lineTo(s * BANK * k, z * BANK * k);
      c.stroke();
      c.fillStyle = COLOR[i];
      c.globalAlpha = i === g.chapter ? 1 : 0.5;
      c.beginPath();
      c.arc(s * 41 * k, z * 41 * k, i === g.chapter ? 11 : 8, 0, 7);
      c.fill();
      c.globalAlpha = 1;
      if (g.traps[i]) {
        c.fillStyle = g.cool[i] ? '#55607a' : '#9ff0ff';
        c.fillRect(TRAPS[i][0] * k - 4, TRAPS[i][1] * k - 4, 8, 8);
      }
    });
    c.fillStyle = '#39465e';
    c.beginPath();
    c.arc(0, 0, HUB * k, 0, 7);
    c.fill();
    c.fillStyle = '#ffb060';
    c.fillRect(-11 * k, -3.5 * k, 6 * k, 6 * k);
    SOCKETS.forEach(([x, z], i) => {
      if (!g.stored[i]) return;
      c.fillStyle = COLOR[i];
      c.fillRect(x * k - 2, z * k - 2, 4, 4);
    });
    if (g.lost.some(Boolean)) {
      c.fillStyle = '#ff5a3c';
      c.fillRect(HIDEOUT[0] * k - 5, HIDEOUT[1] * k - 5, 10, 10);
    }
    const dot = (x: number, z: number, r: number, col: string) => {
      c.fillStyle = col;
      c.beginPath();
      c.arc(x * k, z * k, r, 0, 7);
      c.fill();
    };
    for (const r of g.raiders) if (r.state !== 'caught') dot(r.x, r.z, r.loot >= 0 ? 7 : 5, r.loot >= 0 ? '#ffd23c' : '#ff4a34');
    if (g.stage === 'escape' && g.chaser.on) dot(g.chaser.x, g.chaser.z, 8, '#ff4a34');
    if (g.stage === 'king') dot(g.king.x, g.king.z, 10, '#c05cff');
    if (g.target) {
      c.strokeStyle = '#fff';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(g.target[0] * k, g.target[1] * k, 8 + 3 * Math.sin(g.time * 5), 0, 7);
      c.stroke();
    }
    c.translate(g.x * k, g.z * k);
    c.rotate(g.yaw);
    c.fillStyle = '#fff';
    c.beginPath();
    c.moveTo(0, -10);
    c.lineTo(6.5, 7);
    c.lineTo(0, 3.5);
    c.lineTo(-6.5, 7);
    c.fill();
    c.restore();
  }
}
export { TITLES, COLOR, SYMBOL, make };
