import QUnit from 'qunit';
import { Heist, field, limitX } from '../src/heist.js';
const keys = { right: 0, forward: 0, sprint: false, use: false, jump: false };
const run = { ...keys, forward: 1, sprint: true };
const sneak = { ...keys, forward: 1, sneak: true };
const use = { ...keys, use: true };

QUnit.test('distract, lift key, set three pins, extract and bank Fe', (a) => {
  for (const fps of [24, 60, 120]) {
    const h = new Heist();
    h.start();
    const dt = 1 / fps;
    for (let i = 0; i < fps * 4 && h.guardDistance >= 11; i++) h.step(dt, run);
    a.equal(h.step(dt, { ...keys, coin: true }), 'toss');
    for (let i = 0; i < fps * 8 && !h.canLift; i++) h.step(dt, sneak);
    a.ok(h.canLift, 'crouched behind guard');
    a.equal(h.step(dt, { ...sneak, use: true }), 'key');
    for (let i = 0; i < fps * 6 && h.guardDistance < 5.7; i++) h.step(dt, sneak);
    for (let i = 0; i < fps * 4 && !h.nearCore; i++) h.step(dt, run);
    a.equal(h.step(dt, use), 'pick');
    for (let pin = 0; pin < 3; pin++) {
      for (let i = 0; i < fps * 3 && (!h.aligned || h.flash > 0); i++) h.step(dt, keys);
      a.equal(h.step(dt, use), pin === 2 ? 'steal' : 'pin');
    }
    for (let i = 0; i < fps * 7 && h.z < field.trapZ; i++) h.step(dt, run);
    for (let i = 0; i < fps * 2 && !h.inField; i++) h.step(dt, keys);
    a.equal(h.step(dt, use), 'magnet');
    for (let i = 0; i < fps * 4 && !h.nearHome; i++) h.step(dt, { ...keys, forward: 1, right: 0.5 });
    a.equal(h.step(dt, use), 'win');
  }
});
QUnit.test('rushing the sentry, bypassing the key and missing three times', (a) => {
  const h = new Heist();
  h.start();
  for (let i = 0; i < 60 * 6; i++) h.step(1 / 60, run);
  a.ok(h.detected && h.ended);
  h.start();
  h.z = -27;
  h.step(0, use);
  a.notOk(h.picking);
  a.equal(h.phase, 'approach');
  h.hasKey = true;
  h.step(0, use);
  for (let i = 0; i < 3; i++) {
    h.pickTime = 0;
    h.flash = 0;
    h.step(0, use);
  }
  a.ok(h.detected && h.ended);
  h.start();
  a.notOk(h.hasKey);
  a.equal(h.misses, 0);
  a.equal(h.exposure, 0);
});
QUnit.test('paused chase, loss and collision stop the gait clock', (a) => {
  const h = new Heist();
  h.start();
  h.phase = 'escape';
  h.z = -27;
  h.paused = true;
  h.step(1, keys);
  a.equal(h.elapsed, 0);
  h.paused = false;
  for (let i = 0; i < 180; i++) h.step(1 / 60, keys);
  a.equal(h.phase, 'lost');
  h.start();
  h.z = 11.8;
  for (let i = 0; i < 120; i++) h.step(1 / 60, { ...keys, forward: -1 });
  a.equal(h.gait, 0);
  a.equal(limitX(-15, -10), -field.bridge);
});
