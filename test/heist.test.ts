import QUnit from 'qunit';
import { Heist, field, limitX } from '../src/heist.js';
const keys = { right: 0, forward: 0, sprint: false, use: false, jump: false };
QUnit.test('run through the temple, pull the thief and secure Fe', (a) => {
  for (const fps of [24, 60, 120]) {
    const h = new Heist();
    h.start();
    const run = { ...keys, sprint: true, forward: 1 };
    for (let i = 0; i < fps * 6 && !h.nearCore; i++) h.step(1 / fps, run);
    a.strictEqual(h.step(0, { ...keys, use: true }), 'steal');
    for (let i = 0; i < fps * 6 && h.z < field.trapZ; i++) h.step(1 / fps, run);
    for (let i = 0; i < fps * 2 && !h.inField; i++) h.step(1 / fps, keys);
    a.strictEqual(h.step(0, { ...keys, use: true }), 'magnet');
    for (let i = 0; i < fps * 2 && !h.nearHome; i++) h.step(1 / fps, { ...keys, forward: 1, right: 0.5 });
    a.strictEqual(h.step(0, { ...keys, use: true }), 'win');
  }
});
QUnit.test('distance gate, pause, capture and fresh retry', (a) => {
  const h = new Heist();
  h.start();
  h.step(0.01, { ...keys, use: true });
  a.equal(h.phase, 'approach');
  h.z = field.altar + 2;
  h.step(0, { ...keys, use: true });
  h.paused = true;
  h.step(10, keys);
  a.equal(h.thiefZ, field.altar - 3);
  h.paused = false;
  for (let i = 0; i < 180; i++) h.step(1 / 60, keys);
  a.equal(h.phase, 'lost');
  h.start();
  a.equal(h.elapsed, 0);
  a.equal(h.z, field.start);
  a.equal(limitX(-15, -10), -field.bridge);
});
