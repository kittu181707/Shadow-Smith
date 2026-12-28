import { IDLE, type Input, type Saga } from '../src/sim/saga.js';
import { ALTAR, ANVIL, HIDEOUT, HUB, SOCKETS, TRAPS, THRONE, toLocal, toWorld, siteAt } from '../src/sim/layout.js';
import { CONDUCTORS, DRAFTS, FOCUS, Copper, GATES, Gallium, Helium, Iron, LAMPS, Neon, PERCHES, ROD, SHUTTERS } from '../src/sim/temples.js';

/** Plays by pressing the same buttons a person has. Reads state, never writes it (except the mouse). */
export function bot(g: Saga): Input {
  const i: Input = { ...IDLE };
  if (g.mode === 'down') return { ...i, use: true };
  if (g.mode !== 'play') return i;
  const go = (x: number, z: number, near = 0.2, sprint = true, sneak = false) => {
    const d = Math.hypot(x - g.x, z - g.z);
    // Join the road network rather than walking into a cliff.
    const s = siteAt(x, z),
      [, td] = toLocal(s, x, z);
    const mine = siteAt(g.x, g.z),
      [mu, md] = toLocal(mine, g.x, g.z);
    if (Math.hypot(g.x, g.z) > HUB - 0.5 && (td < HUB || s !== mine) && md > 9) {
      if (Math.abs(mu) > 1.2 && md > 31) [x, z] = toWorld(mine, 0, Math.min(md - 2, 34));
      else [x, z] = toWorld(mine, 0, 8);
    } else if (Math.hypot(x, z) > HUB && Math.hypot(g.x, g.z) < HUB - 0.5 && Math.abs(toLocal(s, g.x, g.z)[0]) > 1.4) [x, z] = toWorld(s, 0, 8);
    g.yaw = Math.atan2(x - g.x, g.z - z);
    if (d > near) i.forward = 1;
    i.sprint = sprint && d > 0.8;
    i.sneak = sneak;
    return d <= near;
  };
  const L = (u: number, d: number) => toWorld(g.chapter, u, d);
  const [u, d] = g.local;
  const t = g.temple;
  // Jump whatever is about to hit; sidestep bolts.
  const danger = g.hazards.find((h) => Math.hypot(h.tx - g.x, h.tz - g.z) < 9 && h.t > h.warn - 0.12);
  const jumpy = danger && danger.kind !== 'bolt';
  if (g.stage === 'road' || g.stage === 'puzzle' || g.stage === 'take') {
    if (t instanceof Iron) {
      if (g.stage === 'take') {
        go(...L(0, 43.4), 1.5);
        i.use = true;
      } else if (t.crane.on) {
        const c = t.crane;
        i.right = Math.max(-1, Math.min(1, -c.u * 1.4 - c.vu));
        i.forward = Math.max(-1, Math.min(1, (THRONE - c.d) * 1.4 - c.vd));
        i.use = Math.hypot(c.u, c.d - THRONE) < 0.5 && Math.hypot(c.vu, c.vd) < 0.5;
      } else if (t.picking) i.use = t.aligned && t.flash === 0;
      else if (!t.key) {
        const r = t.guard.distance(g);
        if (r > 11.5) go(...L(-1.2, 12));
        else if (t.guard.lure > 1.5 && t.guard.lure < 10.3) {
          go(...L(-0.9, t.guard.d + 0.9), 0.2, false, true);
          i.use = t.canLift(g);
        } else i.coin = true;
      } else if (d < t.guard.d + 5.7) go(...L(-1.6, d + 3), 0.1, false, true);
      else {
        go(...L(0, ALTAR - 1.7), 1);
        i.use = g.nearLocal(0, ALTAR, 2.4);
      }
    } else if (t instanceof Helium) {
      if (g.stage === 'road') go(...L(0, 33));
      else {
        const at = PERCHES.reduce((n, p, k) => (g.y >= p[2] - 0.4 ? k + 1 : n), 0);
        if (t.gust.t > 0 && t.gust.t < 1.3 && !g.air) i.sneak = true;
        const dr = t.draft(g);
        if (dr) {
          const k = DRAFTS.indexOf(dr);
          if (g.y > PERCHES[k][2] + 0.15) go(PERCHES[k][0] === 0 ? 0 : L(PERCHES[k][0], PERCHES[k][1])[0], L(PERCHES[k][0], PERCHES[k][1])[1], 0.3, true);
        } else if (at < 4) go(...L(DRAFTS[at][0], DRAFTS[at][1]), 0.3, !g.air);
        else {
          go(...L(0.2, 45), 0.6);
          i.use = true;
        }
      }
    } else if (t instanceof Copper) {
      const bolt = g.hazards.find((h) => h.kind === 'bolt' && Math.hypot(h.x - g.x, h.z - g.z) < 1.9);
      if (g.stage === 'road') go(...L(0, 33));
      else if (g.stage === 'puzzle') {
        const k = t.chain();
        if (k < 3 && go(...L(CONDUCTORS[k][0], CONDUCTORS[k][1]), 1.5)) i.use = true;
      } else {
        go(...L(0, 43.2), 1.5);
        i.use = true;
      }
      if (bolt) {
        i.forward = 1;
        i.sprint = true;
        i.use = false;
        if (g.stage !== 'road') g.yaw = Math.atan2(g.x - bolt.x + 0.01, bolt.z - g.z);
      }
    } else if (t instanceof Gallium) {
      if (g.stage === 'road') go(...L(0, 31.5));
      else if (g.stage === 'take') {
        go(...L(t.guard.u, t.guard.d), 1.2);
        i.use = true;
      } else if (t.open.some((o) => o < 1)) {
        const k = t.open.findIndex((o) => o < 1);
        const r = t.guard.distance(g);
        const close = go(...L(...SHUTTERS[k]), 1.1, r > 9, r < 9);
        if (close) i.hold = i.use = r > 3;
        if (r < 8.5 && t.guard.lure === 0 && g.coins === 0) i.coin = true;
      } else {
        const a = Math.atan2(t.guard.u - FOCUS[0], t.guard.d - FOCUS[1]);
        go(...L(FOCUS[0] - Math.sin(a) * 4, FOCUS[1] - Math.cos(a) * 4), 0.4);
      }
    } else if (t instanceof Neon) {
      if (g.stage === 'road') go(...L(0, 31.5));
      else {
        const goal: [number, number] = g.stage === 'take' ? [0, ALTAR] : LAMPS[t.order[t.count]];
        const [gx, gz] = L(...goal);
        const q = t.queen,
          r = Math.hypot(q.x - g.x, q.z - g.z);
        const guarded = Math.hypot(q.x - gx, q.z - gz) < 4.2 && !t.decoy;
        if (guarded && Math.hypot(gx - g.x, gz - g.z) < 9) {
          if (g.coins === 0) {
            const [ax, az] = L(0, 32);
            g.yaw = Math.atan2(ax - g.x, g.z - az);
            i.coin = true;
          } else if (r < 5.5) go(g.x + (g.x - q.x), g.z + (g.z - q.z), 0.1);
        } else if (go(gx, gz, g.stage === 'take' ? 2.2 : 1.4, r > 6.5, r < 4)) i.use = true;
      }
    }
    return i;
  }
  if (g.stage === 'escape') {
    if (t instanceof Copper && !t.powered) {
      const bolt = g.hazards.find((h) => h.kind === 'bolt' && h.t < h.warn);
      const near = go(...L(ROD[0] - 0.7, ROD[1] + 1.1), 0.8);
      if (near && bolt) {
        g.yaw = Math.atan2(g.x - bolt.x + 0.01, bolt.z - g.z);
        i.forward = 1;
        i.sprint = true;
      }
      return i;
    }
    go(...L(0, 9.6), 0.5);
    if (t instanceof Helium && t.light) {
      if (d < 13) i.sneak = true;
      // Wait for a gap between the sails.
    }
    if (t instanceof Gallium && GATES.some((k) => d > k - 0.6 && d - k < 2.4)) i.sneak = true;
    if (t instanceof Neon) i.coin = g.gap < 9 && t.charge >= 1;
    i.jump = !!jumpy;
    i.use = g.near(...TRAPS[g.chapter], 4.4) || g.nearLocal(0, 10.9, 4.4);
    void u;
    return i;
  }
  if (g.stage === 'bank' || (g.stage === 'recover' && g.carrying >= 0)) {
    const [x, z] = SOCKETS[g.carrying];
    // Round the anvil when coming in from the west.
    if (g.x < -0.6 && g.z > 4.2) {
      const [wx, wz] = g.x < -4 ? [-3.4, 7.7] : [0.2, 6.6];
      go(wx, wz, 0.5);
      return i;
    }
    go(x + 1.3, z, 0.4);
    i.use = true;
    return i;
  }
  if (g.stage === 'recover') {
    go(...HIDEOUT, 1.5);
    i.use = true;
    return i;
  }
  if (g.stage === 'raid' || g.stage === 'invasion') {
    const l = g.loose[0];
    const r = g.raiders.find((v) => v.loot >= 0) ?? g.raiders.filter((v) => v.state !== 'caught').sort((a, b) => Math.hypot(a.x - g.x, a.z - g.z) - Math.hypot(b.x - g.x, b.z - g.z))[0];
    if (l) go(l.x, l.z, 0.3);
    else if (r && Math.hypot(r.x, r.z) < HUB) {
      go(r.x, r.z, 1.4);
      i.strike = Math.hypot(r.x - g.x, r.z - g.z) < 1.9;
    } else go(0.5, 2, 0.5);
    return i;
  }
  if (g.stage === 'forge') {
    if (g.forge.beat < 0) go(ANVIL[0] + 1.1, ANVIL[1] + 0.9, 0.4);
    i.use = g.forge.beat < 0 || g.ring < 0.12;
    return i;
  }
  // The King
  const K = g.king;
  if (g.stage === 'heart' || g.stage === 'sever' || K.stun > 0) {
    const r = Math.hypot(K.x - g.x, K.z - g.z);
    go(K.x, K.z, 2.4);
    i.hold = r < 3.5;
    i.strike = r < 3.3;
    return i;
  }
  const slam = g.hazards.find((h) => h.kind === 'slam');
  const [tx, tz] = toWorld(K.form, 0.6, 12.4);
  if (slam && Math.hypot(slam.x - g.x, slam.z - g.z) < 3.2) {
    i.jump = slam.t > slam.warn - 0.14;
    go(...toWorld(K.form, 0.5, 14.5), 0.5);
  } else go(tx, tz, 0.5);
  i.use = g.hot;
  return i;
}
