import { describe, expect, it } from 'vitest';
import { COURT, HUB, confine, siteAt, toLocal, toWorld, BANK } from '../src/sim/layout.js';
import { IDLE, Saga, type Cue } from '../src/sim/saga.js';
import { Iron, Copper, CONDUCTORS, throws, Gallium, Neon } from '../src/sim/temples.js';
import { bot } from './bot.js';

function run(g: Saga, fps: number, limit: number, stop: (g: Saga) => boolean = (s) => s.mode === 'won') {
  const log: string[] = [];
  let last = '';
  for (let k = 0; k < limit * fps && !stop(g); k++) {
    const i = bot(g);
    g.step(1 / fps, i);
    if (g.mode === 'cut' && g.cut.t > 0.5) g.skip();
    const now = g.chapter + g.stage + g.mode;
    if (now !== last) log.push(g.time.toFixed(0) + ':' + (last = now) + (g.mode === 'down' ? ' (' + g.downText + ')' : ''));
    if (!Number.isFinite(g.x + g.z + g.y)) throw new Error('lost the hero: ' + log.join(' '));
  }
  return log;
}

describe('the whole night', () => {
  for (const [fps, seed] of [[60, 1], [30, 2], [120, 3], [60, 4]] as const)
    it(`can be finished from bell to sunrise at ${fps} fps, seed ${seed}`, () => {
      const g = new Saga();
      g.begin(0, seed);
      const log = run(g, fps, 1500);
      if (process.env.LOG) console.log(fps, seed, 'clock', g.clock.toFixed(0), JSON.stringify(g.stats), log.join(' '));
      expect(g.mode, log.slice(-14).join(' ')).toBe('won');
      expect(g.stored.every(Boolean)).toBe(true);
      expect(g.stats.captures).toBeGreaterThan(20);
    });
  for (let c = 0; c < 5; c++)
    it(`temple ${c + 1} stands alone across seeds`, () => {
      let falls = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const g = new Saga();
        g.begin(c, seed);
        const log = run(g, 60, 420, (s) => s.chapter > c || s.stage === 'forge');
        expect(g.chapter > c || g.stage === 'forge', 'seed ' + seed + ' ' + log.slice(-12).join(' ')).toBe(true);
        falls += g.stats.falls;
        if (process.env.LOG) console.log(c, seed, g.clock.toFixed(0), g.stats.falls, log.filter((l) => l.includes('(')).join(' '));
      }
      expect(falls).toBeLessThan(24);
    });
  it('finishes a daily raid', () => {
    for (let d = 20600; d < 20608; d++) {
      const g = new Saga();
      g.beginDaily(d);
      const log = run(g, 60, 400);
      expect(g.mode, d + ' mod ' + g.mod + ' ' + log.slice(-9).join(' ')).toBe('won');
    }
  });
});

describe('rules', () => {
  const play = (chapter: number) => {
    const g = new Saga();
    g.begin(chapter);
    while (g.mode === 'cut') {
      g.step(0.5, IDLE);
      g.skip();
    }
    return g;
  };
  it('punishes rushing the sentry', () => {
    const g = play(0);
    for (let k = 0; k < 360 && g.mode === 'play'; k++) g.step(1 / 60, { ...IDLE, forward: 1, sprint: true });
    expect(g.mode).toBe('down');
    expect(g.stats.alarms).toBe(1);
  });
  it('keeps solved puzzles solved after a fall', () => {
    const g = play(0);
    (g.temple as Iron).key = true;
    (g.temple as Iron).pins = 2;
    g.fall('test');
    for (let k = 0; k < 200; k++) g.step(1 / 60, { ...IDLE, use: true });
    expect(g.mode).toBe('play');
    expect((g.temple as Iron).key).toBe(true);
    expect((g.temple as Iron).pins).toBeGreaterThanOrEqual(2);
  });
  it('never lets anyone walk off the rock', () => {
    for (let k = 0; k < 4000; k++) {
      const a = k * 2.399,
        r = (k % 60) + 0.5;
      const [x, z] = confine(Math.sin(a) * r, Math.cos(a) * r);
      const [u, d] = toLocal(siteAt(x, z), x, z);
      const ok = Math.hypot(x, z) <= HUB + 1e-6 || (Math.abs(u) <= 10.21 && d <= COURT + 1e-6 && (d > BANK || Math.abs(u) <= 1.89));
      expect(ok, `${x} ${z}`).toBe(true);
    }
  });
  it('stands still when paused', () => {
    const g = play(0);
    g.paused = true;
    g.step(1, { ...IDLE, forward: 1 });
    expect(g.clock).toBe(0);
  });
  it('chains the copper conductors only when every one is right', () => {
    const c = new Copper();
    expect(c.done).toBe(false);
    c.turn = CONDUCTORS.map(([, , a]) => a);
    expect(c.done).toBe(true);
    expect(throws(0, CONDUCTORS[0][2])).toEqual([expect.closeTo(CONDUCTORS[1][0]), expect.closeTo(CONDUCTORS[1][1])]);
  });
  it('blocks the gallium gates unless the smith has melted', () => {
    const g = play(3);
    const t = g.temple as Gallium;
    [t.hx, t.hz] = toWorld(3, 0, 45);
    t.restart(g);
    g.chaser.delay = 99;
    t.wave = 99;
    let min = 99;
    for (let k = 0; k < 600; k++) {
      t.wave = 99;
      g.step(1 / 60, { ...IDLE, forward: 1, sprint: true });
      min = Math.min(min, g.local[1]);
    }
    expect(min).toBeGreaterThan(27);
    for (let k = 0; k < 90; k++) g.step(1 / 60, { ...IDLE, forward: 1, sneak: true });
    expect(g.local[1]).toBeLessThan(27);
  });
  it('relights every lamp when the order is wrong', () => {
    const g = play(4);
    const t = g.temple as Neon;
    g.stage = 'puzzle';
    const wrong = t.order[3];
    t.lit[t.order[0]] = false;
    const spots = [[-6.4, 34.6], [5.6, 34.2], [8, 39.6], [-7.8, 40.4], [4.4, 44]];
    [g.x, g.z] = toWorld(4, spots[wrong][0], spots[wrong][1] - 1);
    g.step(1 / 60, { ...IDLE, use: true });
    expect(t.count).toBe(0);
  });
  it('lets you steal a core back from a thief', () => {
    const g = play(1);
    g.spawn(0, 0, 0);
    const r = g.raiders[0];
    Object.assign(r, { state: 'flee', loot: 0, x: g.x + 1, z: g.z });
    g.stored[0] = false;
    const cues: Cue[] = [];
    g.step(1 / 60, { ...IDLE, use: true });
    cues.push(...g.cues);
    expect(g.stored[0]).toBe(true);
    expect(g.stats.steals).toBe(1);
    expect(cues).toContain('return');
  });
});
