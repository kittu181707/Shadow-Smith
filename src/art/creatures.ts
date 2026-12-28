import * as T from 'three';
import { Pattern, joint, makeThief } from './actors.js';
import { rng } from '../sim/layout.js';
import { surface } from './surfaces.js';

const { sin, cos, PI, max, min } = Math;
const tau = PI * 2;
const glow = (r: number, g: number, b: number) => new T.MeshBasicMaterial({ color: new T.Color(r, g, b), side: T.DoubleSide });
const skin = (opts: T.MeshStandardMaterialParameters) =>
  new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, ...opts });
const ELEMENT_TINT = [0x8a8f98, 0xd9c79a, 0x3f8f78, 0xaebfda, 0x5a2030];
const EYES: [number, number, number][] = [[5, 1.8, 0.5], [4.4, 3.2, 1.2], [1, 5, 3], [1.6, 2.8, 5.4], [5.4, 0.7, 0.5]];

export type ImpPose = {
  run: number;
  gait: number;
  held: number;
  dangle: boolean;
  carry: boolean;
  sit: boolean;
  knock: number;
  wave: number;
};
const REST: ImpPose = { run: 0, gait: 0, held: 0, dangle: false, carry: false, sit: false, knock: 0, wave: 0 };
/**
 * A stolen shadow: about knee-high to the king, all head, ears and guilty eyes.
 * `kind` is the element it is dressed for; the ribboned one belongs to someone.
 */
export function makeImp(kind: number, ribbon = false) {
  const root = new T.Group();
  const hip = joint(root, 'hip', 0, 34, 0);
  const body = joint(hip, 'body', 0, 0, 0);
  const head = joint(body, 'head', 0, 29, 1);
  const dark = ribbon ? 0x2a2634 : 0x24202c;
  const hide = skin({ roughness: 0.62, emissive: ribbon ? 0x15101f : 0x0c0912, emissiveIntensity: 1 });
  const metal = surface('iron', 0xffffff, 1);
  metal.vertexColors = true;
  metal.side = T.DoubleSide;
  metal.color.setRGB(2.4, 2.6, 3.2);
  if (kind === 3) {
    metal.map = null;
    metal.color.set(0xffffff);
    metal.metalness = 1;
    metal.roughness = 0.08;
  }
  const b = new Pattern(),
    h = new Pattern(),
    m = new Pattern(),
    hm = new Pattern();
  const fur = ([x, y, z]: [number, number, number], a: number, v: number): [number, number, number] => {
    const k = 1 + 0.05 * sin(a * 9 + v * 20);
    return [x * k, y, z * k];
  };
  b.loft(dark, [[-9, 4, 4], [-6, 11, 10, 1], [2, 13, 12, 2], [12, 11, 10, 1], [22, 7.5, 7], [30, 5, 5]], 16, 1, fur);
  b.strip(dark, [0, -3, -9], [0, 3, -22], 2.2, 1.4);
  b.strip(dark, [0, 3, -22], [3, 14, -29], 1.4, 0.4);
  h.loft(dark, [[-3, 4, 4], [1, 12, 11, 1], [8, 17, 15, 1], [16, 17.5, 15, 0], [24, 13, 11.5, -1], [30, 5, 5, -2], [32, 0.3, 0.3, -2]], 20, 1, fur);
  for (const s of [-1, 1]) {
    // Bat ears, stubby horns
    h.patch(dark, 4, 5, (u, v) => {
      const w = (u - 0.5) * 11 * sin(PI * min(1, 0.18 + v * 0.86));
      return [s * (12 + v * 19), 19 + v * 15 + w * 0.6, -1 - v * 7 + Math.abs(u - 0.5) * 5 - 3 + w * 0.3];
    }, (_u, v) => 0.7 + v * 0.7);
    if (!ribbon) h.strip(0x6a5a50, [s * 7, 27, 1], [s * 9, 37, -1], 2.4, 0.3);
  }
  if (!ribbon) {
    const c = ELEMENT_TINT[kind];
    if (kind === 1) for (let i = 0; i < 3; i++) m.loft(c, [[-4 + i * 9, 13 - i * 2, 12 - i * 2], [0 + i * 9, 14.5 - i * 2, 13.4 - i * 2], [4 + i * 9, 12 - i * 2, 11 - i * 2]], 16);
    else m.loft(c, [[-2, 13.6, 12.6, 2], [0, 14.4, 13.4, 2], [12, 12.6, 11.6, 1], [20, 9, 8.6], [21, 8, 7.6]], 12, 0.8);
    hm.loft(c, [[17, 18.4, 16, 0], [18.5, 19, 16.6, 0], [26, 14, 12.6, -1], [32, 5, 5, -2], [35, 0.4, 0.4, -2]], 14, 0.85);
    if (kind === 2) hm.strip(0xd08a5a, [0, 33, -2], [0, 49, -2], 1.1, 0.4);
  }
  b.finish(body, hide);
  h.finish(head, hide);
  if (!ribbon) {
    m.finish(body, metal);
    hm.finish(head, metal);
  }
  const eyeMat = glow(...(ribbon ? ([3.2, 3.6, 4.6] as [number, number, number]) : EYES[kind]));
  const eyes = [-1, 1].map((s) => {
    const e = new T.Mesh(new T.SphereGeometry(0.038, 12, 10), eyeMat);
    e.position.set(s * 0.067, 0.105, 0.15);
    e.scale.set(0.95, ribbon ? 1.45 : 1.15, 0.4);
    e.rotation.z = ribbon ? 0 : s * -0.35;
    head.add(e);
    return e;
  });
  if (ribbon) {
    const red = new T.MeshStandardMaterial({ color: 0xc21822, roughness: 0.6, side: T.DoubleSide, emissive: 0x4a0508 });
    for (const s of [-1, 1]) {
      const loop = new T.Mesh(new T.TorusGeometry(0.055, 0.017, 6, 14), red);
      loop.scale.set(1.25, 0.8, 1);
      loop.position.set(0.1 + s * 0.065, 0.31, 0.02);
      loop.rotation.set(0, 0.2, s * 0.45);
      const tail = new T.Mesh(new T.PlaneGeometry(0.035, 0.17, 1, 3), red);
      tail.position.set(0.1 + s * 0.035, 0.22, 0.06);
      tail.rotation.z = s * 0.3;
      head.add(loop, tail);
    }
    const knot = new T.Mesh(new T.SphereGeometry(0.026, 8, 6), red);
    knot.position.set(0.1, 0.31, 0.03);
    head.add(knot);
  }
  const limb = (parent: T.Group, x: number, y: number, len: number, r: number, foot: boolean, s: number) => {
    const j = joint(parent, 'limb', x, y, 0),
      p = new Pattern();
    p.loft(dark, [[-len, r * 0.7, r * 0.7], [-len * 0.5, r * 0.85, r * 0.85], [0, r, r], [3, r * 0.5, r * 0.5]], 8);
    if (foot) p.loft(0x1a161f, [[-len - 2, 4, 8, 3], [-len + 1, 4.4, 7.4, 2.6], [-len + 4, 2.4, 3, 0]], 10);
    else for (let i = -1; i < 2; i++) p.strip(0x1a161f, [i * 1.6, -len, 0], [i * 2.8 - s, -len - 7, 2], 1.3, 0.3, 5);
    p.finish(j, hide);
    return { j, s };
  };
  const legs = [-1, 1].map((s) => limb(hip, s * 6, -6, 25, 4, true, s));
  const arms = [-1, 1].map((s) => limb(body, s * 11, 21, 22, 3.2, false, s));
  let blink = 0,
    prev = 0;
  return {
    root,
    kind,
    animate(t: number, pose: Partial<ImpPose> = {}) {
      const p = { ...REST, ...pose };
      const dt = max(0, min(0.1, t - prev));
      prev = t;
      blink = blink > 0 ? blink - dt * 7 : Math.random() < dt * 0.4 ? 1 : 0;
      eyes.forEach((e) => (e.scale.y = (ribbon ? 1.45 : 1.15) * (blink > 0 ? 0.12 : 1)));
      const b2 = p.gait * PI,
        s0 = sin(b2) * p.run;
      hip.position.y = p.sit ? 0.12 : 0.34 + Math.abs(cos(b2)) * 0.07 * p.run;
      body.rotation.set(0.32 * p.run + 0.03 * sin(t * 2.2) - (p.carry ? 0.2 : 0), s0 * 0.16, sin(t * 1.7) * 0.03);
      head.rotation.set(-0.24 * p.run + (p.sit ? 0.1 : 0), 0.2 * sin(t * 0.9) * (1 - p.run), 0.09 * sin(t * 1.3));
      for (const { j, s } of legs) j.rotation.x = p.sit ? -1.5 : p.dangle ? 0.9 * sin(t * 17 + s * 1.5) : -s * s0 * 1.05;
      for (const { j, s } of arms) {
        j.rotation.set(p.dangle ? 0.5 * sin(t * 15 + s) : s * s0 * 0.9, 0, s * (0.3 + 0.1 * sin(t * 2)));
        if (p.carry) j.rotation.set(-2.75, 0, -s * 0.15);
        if (p.dangle) j.rotation.z = s * (1.5 + 0.5 * sin(t * 19 + s));
        if (s > 0 && p.knock) j.rotation.x = -1.5 - 0.35 * sin(t * 18);
        if (s > 0 && p.wave) j.rotation.set(0, 0, 2.5 + 0.35 * sin(t * 9));
      }
    },
  };
}
export type Imp = ReturnType<typeof makeImp>;

type Foe = {
  root: T.Group;
  animate(t: number, s: { speed: number; gait?: number; pose?: number; glow?: number; raise?: number }): void;
};

/** Iron Knight: the video's armoured revenant, half as tall again, its breast a furnace. */
export function makeKnight(): Foe & { chest: T.Mesh; plates: T.Group } {
  const a = makeThief();
  a.root.scale.multiplyScalar(1.62);
  const spine = a.root.getObjectByName('Spine')!;
  const chest = new T.Mesh(new T.SphereGeometry(0.115, 16, 12), glow(6, 2.2, 0.5));
  chest.position.set(0, 0.36, 0.15);
  spine.add(chest);
  const plates = new T.Group();
  plates.position.set(0, 0.36, 0.19);
  spine.add(plates);
  const S = surface('iron', 0xb9bfc8, 1.4);
  for (let i = 0; i < 6; i++) {
    const p = new T.Mesh(new T.CylinderGeometry(0.2, 0.17, 0.11, 6, 1, false, -0.9, 1.8), S);
    p.position.set((i % 2 ? 1 : -1) * 0.075, 0.1 - Math.floor(i / 2) * 0.1, -0.11);
    p.castShadow = true;
    p.userData.home = p.position.clone();
    plates.add(p);
  }
  return {
    root: a.root,
    chest,
    plates,
    animate(t, s) {
      a.animate(t, s.speed, s.gait, (s.pose ?? 0) > 0.5, 0, s.raise ?? 0);
      // `glow` tears the breastplate open.
      const open = s.glow ?? 0;
      plates.children.forEach((p, i) => {
        const h = p.userData.home as T.Vector3;
        p.position.set(h.x + (i % 2 ? 1 : -1) * open * 0.9, h.y + open * (0.5 + i * 0.12), h.z + open * 0.7);
        p.rotation.set(open * i, open * 4, 0);
        p.visible = open < 0.98;
      });
      chest.scale.setScalar(open > 0.98 ? 0.001 : 1 + 0.08 * sin(t * 3));
    },
  };
}

/** Gallium's guardian shares the knight's bones, recast in mercury. */
export function makeLiquidKnight(): Foe {
  const a = makeThief();
  a.root.scale.multiplyScalar(1.25);
  const mirror = new T.MeshStandardMaterial({ color: 0xdfe9f7, metalness: 1, roughness: 0.07, side: T.DoubleSide, envMapIntensity: 1.7 });
  const eye = glow(1.8, 3.4, 6);
  a.root.traverse((o) => {
    if (o instanceof T.Mesh) o.material = (o.material as T.Material).name === 'Cinders' ? eye : mirror;
  });
  const pool = new T.Mesh(new T.CircleGeometry(1, 40), mirror);
  pool.rotation.x = -PI / 2;
  pool.position.y = 0.02;
  const wrap = new T.Group();
  wrap.add(a.root, pool);
  const base = a.root.scale.clone();
  return {
    root: wrap,
    animate(t, s) {
      const m = s.pose ?? 0; // 0 solid, 1 puddle
      a.animate(t, s.speed, s.gait, false, 0, s.raise ?? 0);
      a.root.scale.set(base.x * (1 + m * 0.7), base.y * (1 - 0.97 * m), base.z * (1 + m * 0.7));
      a.root.visible = m < 0.96;
      pool.scale.set(0.35 + m * (1 + 0.08 * sin(t * 5)), 0.35 + m * (1 + 0.08 * cos(t * 4.3)), 1);
      pool.visible = m > 0.05;
    },
  };
}

/** The Sky Serpent: a chain of feathered rings following its own path through the air. */
export function makeSerpent() {
  const root = new T.Group();
  const N = 26;
  const scale = skin({ roughness: 0.42, metalness: 0.15 });
  const plume = skin({ roughness: 0.8 });
  const segs: T.Group[] = [];
  for (let i = 0; i < N; i++) {
    const g = new T.Group();
    const k = i / (N - 1);
    const r = 34 * Math.pow(sin(PI * (0.16 + 0.84 * (1 - k))), 0.7) * (1 - k * 0.55) + 3;
    const p = new Pattern(),
      f = new Pattern();
    if (i === 0) {
      p.loft(0xe8dcc0, [[-26, 24, 20], [0, 30, 26], [26, 25, 21], [52, 14, 11], [66, 7, 5], [70, 0.4, 0.4]], 16, 0.9);
      for (const s of [-1, 1]) {
        p.strip(0xd8b060, [s * 13, 5, 20], [s * 30, -42, 44], 5, 0.4);
        p.strip(0xd8b060, [s * 6, 16, 22], [s * 11, -24, 46], 3.4, 0.3);
      }
    } else p.loft(i % 2 ? 0xdccfb0 : 0xb8a888, [[-20, r * 0.86, r * 0.8], [0, r, r * 0.92], [20, r * 0.86, r * 0.8]], 14);
    const n = i === 0 ? 0 : 7;
    for (let j = 0; j < n; j++) {
      const a = (j / (n - 1) - 0.5) * 2.5;
      const len = r * (1.15 + 0.4 * cos(a * 2)) * (i === 4 || i === 5 ? 3.4 : i > N - 5 ? 2.6 : 1);
      f.patch([0x7fb7c8, 0xf0e4c4, 0xd89a5a][(i + j) % 3], 2, 4, (u, v) => {
        const w = (u - 0.5) * r * 0.62 * sin(PI * min(1, 0.2 + v * 0.8));
        const R = r * 0.86 + len * v * 0.75;
        return [sin(a) * R + cos(a) * w, -len * v * 0.8 - 5, cos(a) * R - sin(a) * w + Math.abs(u - 0.5) * 4];
      }, (_u, v) => 0.6 + 0.5 * v);
    }
    // Rings are authored along +Y (nose); lay them so +Z leads.
    const inner = new T.Group();
    inner.rotation.x = PI / 2;
    g.add(inner);
    p.finish(inner, scale);
    if (n) f.finish(inner, plume);
    if (i === 0)
      for (const s of [-1, 1]) {
        const e = new T.Mesh(new T.SphereGeometry(0.055, 10, 8), glow(5, 3.4, 1));
        e.position.set(s * 0.17, 0.15, 0.36);
        g.add(e);
      }
    segs.push(g);
    root.add(g);
  }
  const trail: T.Vector3[] = [];
  const look = new T.Vector3();
  return {
    root,
    /** Lead the head to a point; the body remembers where it has been. */
    fly(head: T.Vector3, t: number) {
      const p = head.clone();
      p.y += 0.25 * sin(t * 2.4);
      if (!trail.length || trail[0].distanceTo(p) > 12) {
        trail.length = 0;
        for (let i = 0; i < 160; i++) trail.push(p.clone().add(new T.Vector3(i * 0.1, 0.4 * sin(i * 0.2), i * 0.04)));
      }
      if (trail[0].distanceTo(p) > 0.1) {
        trail.unshift(p);
        trail.length = 160;
      }
      let k = 0,
        left = 0;
      segs.forEach((g, i) => {
        if (i) {
          left = 0.37;
          while (k < trail.length - 2 && left > 0) left -= trail[k].distanceTo(trail[++k]);
        }
        g.position.copy(i ? trail[k] : p);
        look.copy(i ? segs[i - 1].position : trail[4]);
        if (i === 0) look.subVectors(p, look).add(p);
        if (look.distanceToSquared(g.position) > 1e-4) g.lookAt(look);
        g.rotateZ(0.3 * sin(t * 1.6 - i * 0.35));
      });
    },
  };
}

/** Thunder Stag: bronze muscle, branching copper crown, current running between the tines. */
export function makeStag(): Foe & { crown: T.Object3D } {
  const root = new T.Group();
  root.scale.setScalar(1.35);
  const hide = surface('iron', 0xffffff, 0.8);
  hide.vertexColors = true;
  hide.side = T.DoubleSide;
  hide.color.setRGB(1.9, 1.5, 1.4);
  hide.metalness = 0.55;
  const copper = skin({ metalness: 0.95, roughness: 0.25 });
  const trunk = joint(root, 'trunk', 0, 118, 0);
  const body = new Pattern();
  // Rings stand on +Y; the barrel is laid along +Z by its joint.
  const barrel = joint(trunk, 'barrel', 0, 0, 0);
  barrel.rotation.x = PI / 2;
  body.loft(0x8a6248, [[-74, 3, 5], [-70, 15, 18], [-52, 23, 27, 1], [-20, 22, 27, 4], [14, 23, 30, 3], [40, 24, 33, 0], [58, 17, 25, -6], [68, 8, 12, -10]], 18, 1,
    ([x, y, z], a) => [x * (1 + 0.04 * sin(a * 3 + y * 0.1)), y, z]);
  body.finish(barrel, hide);
  const neck = joint(trunk, 'neck', 0, 12, 54);
  const np = new Pattern();
  np.loft(0x7c573f, [[-18, 15, 22, -4], [6, 13, 18, 4], [30, 10, 14, 13], [50, 8.5, 11, 20]], 14);
  for (let i = 0; i < 16; i++) np.strip(0x4a3428, [((i % 5) - 2) * 4, -6 + i * 3, 16 + i * 0.5], [((i % 5) - 2) * 5, -24 + i * 2.6, 20 + i * 0.7], 3, 0.4, 5);
  np.finish(neck, hide);
  const head = joint(neck, 'head', 0, 52, 21);
  const hp = new Pattern();
  hp.loft(0x8a6248, [[-8, 7, 7, 0], [2, 9.5, 11, 3], [10, 8, 9, 2], [15, 2, 2, 0]], 14);
  hp.strip(0x7c573f, [0, 0, 8], [0, -10, 31], 7.6, 4.4, 12);
  hp.strip(0x2a201c, [0, -10, 30], [0, -11.5, 35], 4.5, 3);
  for (const s of [-1, 1]) hp.strip(0x7c573f, [s * 8, 9, -1], [s * 23, 14, -5], 3.6, 0.5);
  hp.finish(head, hide);
  const crown = new T.Group();
  head.add(crown);
  const ap = new Pattern();
  for (const s of [-1, 1]) {
    const pts: [number, number, number][] = [[4, 12, -1], [13, 27, -8], [26, 45, -11], [33, 66, -4], [31, 88, 6]];
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      ap.strip(0xd98a5a, [a[0] * s, a[1], a[2]], [b[0] * s, b[1], b[2]], 3.3 - i * 0.45, 2.85 - i * 0.5, 8);
      ap.strip(0xeaa878, [b[0] * s, b[1], b[2]], [(b[0] + 12 - i * 5) * s, b[1] + 22, b[2] + 16], 2.4 - i * 0.3, 0.3, 7);
      if (i < 4) ap.strip(0xeaa878, [b[0] * s, b[1], b[2]], [(b[0] + 17) * s, b[1] + 13, b[2] - 8], 2.1 - i * 0.3, 0.3, 7);
    }
  }
  ap.finish(crown as T.Group, copper);
  for (const s of [-1, 1]) {
    const e = new T.Mesh(new T.SphereGeometry(0.022, 10, 8), glow(1.2, 6, 4));
    e.position.set(s * 0.085, 0.055, 0.1);
    head.add(e);
  }
  const arcs = Array.from({ length: 5 }, () => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(12 * 3), 3));
    const l = new T.Line(g, new T.LineBasicMaterial({ color: new T.Color(1.6, 6, 4.5), transparent: true, blending: T.AdditiveBlending }));
    l.frustumCulled = false;
    crown.add(l);
    return l;
  });
  const legs = ([[-1, 1], [1, 1], [-1, -1], [1, -1]] as const).map(([s, f]) => {
    const up = joint(trunk, 'leg', s * 13, -8, f * 45 + (f < 0 ? -6 : 0)),
      lo = joint(up, 'shin', 0, -52, 0);
    const a = new Pattern(),
      b = new Pattern();
    a.loft(0x7c573f, [[-54, 5, 6], [-28, 7, 9, f < 0 ? -3 : 1], [0, 11, 15], [16, 6, 9]], 12);
    b.loft(0x5f4434, [[-52, 4.6, 5.4, 1], [-46, 3.6, 4.2], [-24, 3.2, 3.8], [0, 5, 5.6], [5, 2, 2]], 10);
    b.loft(0x1d1715, [[-58, 5.6, 6.8, 2], [-51, 4.6, 5.2, 1]], 10);
    a.finish(up, hide);
    b.finish(lo, hide);
    return { up, lo, s, f };
  });
  return {
    root,
    crown,
    animate(t, st) {
      const run = min(1, st.speed / 4),
        g = (st.gait ?? t * 0.5) * PI,
        kneel = st.pose ?? 0;
      trunk.position.y = 1.18 - kneel * 0.52 + run * 0.09 * sin(g * 2);
      trunk.rotation.x = run * 0.1 * sin(g * 2 + 0.7) + kneel * 0.16;
      neck.rotation.x = 0.1 * sin(t * 0.8) * (1 - run) + run * (0.35 + 0.12 * sin(g * 2)) + kneel * 0.85;
      head.rotation.x = -run * 0.15 - kneel * 0.3;
      head.rotation.y = 0.25 * sin(t * 0.5) * (1 - run);
      for (const { up, lo, s, f } of legs) {
        const ph = g + (s > 0 ? 0.6 : 0) + (f > 0 ? 0 : PI * 0.9);
        up.rotation.x = -run * 0.85 * sin(ph) - kneel * (f > 0 ? 1.15 : 0.9);
        lo.rotation.x = run * max(0, cos(ph)) * 1.25 + kneel * 2.05;
      }
      const power = st.glow ?? 1;
      arcs.forEach((l, i) => {
        l.visible = power > 0.05 && Math.random() < 0.6 * power + 0.1;
        const p = l.geometry.attributes.position;
        for (let j = 0; j < 12; j++) {
          const k = j / 11,
            w = sin(k * PI) * 0.1;
          p.setXYZ(j, (k - 0.5) * (0.5 + i * 0.06) + (Math.random() - 0.5) * w, 0.45 + i * 0.12 + (Math.random() - 0.5) * w * 2.4, -0.05 + (Math.random() - 0.5) * w);
        }
        p.needsUpdate = true;
      });
    },
  };
}

/** The Blind Queen: a veiled, eyeless face between wings that listen for light. */
export function makeQueen(): Foe {
  const root = new T.Group();
  const body = joint(root, 'body', 0, 150, 0);
  const pale = skin({ roughness: 0.5, metalness: 0.1 }),
    feather = skin({ roughness: 0.85 });
  const p = new Pattern();
  p.loft(0x2a1c2c, [[-150, 60, 44], [-140, 54, 40], [-90, 32, 26], [-30, 17, 14], [0, 15, 11], [22, 19, 13], [40, 22, 12], [48, 8, 7], [62, 5.5, 5.5]], 34, 1, ([x, y, z], a, v) => {
    const k = 1 + (1 - v) * 0.16 * sin(a * 9);
    return [x * k, y + (1 - v) * (1 - v) * 9 * sin(a * 5), z * k];
  });
  for (let i = 0; i < 6; i++) p.strip(0xa07038, [0, 6 + i * 7, 12.4 + sin(i) * 0.4], [(i % 2 ? 1 : -1) * 15, 13 + i * 6, 8], 0.8, 0.4, 5);
  p.finish(body, feather);
  const head = joint(body, 'head', 0, 66, 2);
  const h = new Pattern();
  h.loft(0xcdbcc4, [[-4, 3, 4, 3], [2, 6, 7, 3], [9, 8.4, 9, 2], [18, 8.8, 9.8, 0], [25, 5.5, 7, -1], [28, 0.5, 0.5, -1]], 18);
  h.strip(0xc7b4bd, [0, 14, 10.6], [0, 7.4, 13], 1, 1.4, 6);
  h.strip(0x5c1a24, [-2.7, 3.6, 10.4], [2.7, 3.6, 10.4], 0.65);
  // Gold blindfold and a burst of antler-thin rays.
  h.loft(0xb8863e, [[11.4, 9.1, 10, 1.8], [12, 9.6, 10.7, 1.8], [16.4, 9.8, 10.9, 1.2], [17, 9.2, 10.1, 1.1]], 20);
  for (let i = 0; i < 13; i++) {
    const a = (i / 12 - 0.5) * 2.7;
    h.strip(0xc9974a, [sin(a) * 9, 20 + cos(a) * 4, -3], [sin(a) * 33, 24 + cos(a) * 31, -9], 0.9, 0.12, 5);
  }
  h.finish(head, pale);
  const r = rng(4);
  const wings = ([[-1, 1], [1, 1], [-1, 0.72], [1, 0.72]] as const).map(([s, k], w) => {
    const root2 = joint(body, 'wing', s * 11, w < 2 ? 38 : 24, -10),
      tip = joint(root2, 'tip', s * 82 * k, 26 * k, -4);
    const a = new Pattern(),
      b = new Pattern();
    a.strip(0x3a2734, [0, 0, 0], [s * 82 * k, 26 * k, -4], 5 * k, 3.4 * k);
    b.strip(0x3a2734, [0, 0, 0], [s * 92 * k, -8 * k, -6], 3.4 * k, 1 * k);
    const row = (q: Pattern, n: number, x0: number, x1: number, y0: number, y1: number, len: (t: number) => number, fan: (t: number) => number) => {
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1),
          L = len(t) * k,
          ang = fan(t);
        const bx = s * (x0 + (x1 - x0) * t) * k,
          by = (y0 + (y1 - y0) * t) * k;
        q.patch([0x382632, 0x4a2c34, 0x2c1f2c][Math.floor(r() * 3)], 2, 5, (u, v) => {
          const wv = (u - 0.5) * 13 * k * sin(PI * min(1, 0.3 + v * 0.66));
          return [bx + s * sin(ang) * L * v + cos(ang) * wv, by - cos(ang) * L * v + s * sin(ang) * wv, -4 - 9 * v * v - Math.abs(u - 0.5) * 2 - i * 0.16];
        }, (u, v) => (Math.abs(u - 0.5) < 0.1 ? 1.5 : 0.8) * (0.65 + 0.8 * v));
      }
    };
    row(a, 11, 4, 82, 0, 26, (t) => 62 + 30 * t, (t) => 0.05 + 0.18 * t);
    row(b, 13, 0, 92, 0, -8, (t) => 96 - 30 * t * t, (t) => 0.22 + 1.15 * t);
    a.finish(root2, feather);
    b.finish(tip, feather);
    return { root2, tip, s, w };
  });
  return {
    root,
    animate(t, st) {
      const open = st.pose ?? 0.4,
        beat = sin(t * (2 + st.speed * 0.8));
      body.position.y = 1.5 + 0.16 * sin(t * 1.4) + (st.raise ?? 0);
      body.rotation.x = min(0.55, st.speed * 0.07);
      head.rotation.set(0.12 * sin(t * 0.7) - body.rotation.x * 0.7, 0.45 * sin(t * 0.55), 0.14 * sin(t * 0.9));
      for (const { root2, tip, s, w } of wings) {
        const lag = w < 2 ? 0 : 0.5;
        root2.rotation.set(0, s * (0.95 - 0.8 * open), s * (0.12 + 0.34 * sin(t * (2 + st.speed * 0.8) - lag) * (0.35 + open) - (1 - open) * 0.9), 'YXZ');
        tip.rotation.set(0, s * (1.15 - 1.05 * open), s * (0.22 * beat * open + 0.18));
      }
    },
  };
}

/** The Hollow King wears whichever element he has left. */
export function makeKing() {
  const a = makeThief();
  a.root.scale.multiplyScalar(2.35);
  const root = new T.Group();
  root.add(a.root);
  const head = a.root.getObjectByName('Head')!,
    spine = a.root.getObjectByName('Spine')!,
    hand = a.root.getObjectByName('Elbow 1')!;
  const c = new Pattern();
  for (let i = 0; i < 11; i++) {
    const t = (i / 11) * tau;
    c.strip(0x9a8a6a, [sin(t) * 10.5, 19, cos(t) * 11.5], [sin(t) * (13 + (i % 2) * 4), 36 + (i % 2) * 12 + (cos(t) < 0 ? 6 : 0), cos(t) * (14 + (i % 2) * 3)], 1.9, 0.2, 5);
  }
  c.loft(0x9a8a6a, [[17, 10.6, 11.8], [18, 11.4, 12.6], [21, 11.4, 12.6], [22, 10.6, 11.8]], 18);
  const crownMat = skin({ metalness: 0.9, roughness: 0.3 });
  c.finish(head as T.Group, crownMat);
  const w = new Pattern();
  w.strip(0x3c3230, [0, -31, 18], [0, -31, -14], 1.7, 1.7, 8);
  w.strip(0x8a7a5a, [-15, -31, -14], [15, -31, -14], 2.3, 2.3, 8);
  w.patch(0x767d88, 2, 8, (u, v) => {
    const k = (u - 0.5) * 2;
    return [k * (6.5 - v * 3.4) * (v > 0.97 ? 0.1 : 1) + (v * 8 % 1 > 0.5 ? k * 0.7 : 0), -31 + (1 - Math.abs(k)) * 1.7, -15 - v * 108];
  });
  w.finish(hand as T.Group, skin({ metalness: 0.9, roughness: 0.28 }));
  // The heart made of stolen shadows.
  const heart = new T.Group();
  heart.position.set(0, 0.34, 0.12);
  spine.add(heart);
  const hm = glow(1.8, 0.35, 2.6);
  const lumps = Array.from({ length: 9 }, (_, i) => {
    const m = new T.Mesh(new T.IcosahedronGeometry(0.05 + (i % 3) * 0.016, 1), hm);
    heart.add(m);
    return m;
  });
  const parts: { mesh: T.Mesh; old: T.Material }[] = [];
  a.root.traverse((o) => {
    if (o instanceof T.Mesh && o.material !== hm) parts.push({ mesh: o, old: o.material as T.Material });
  });
  const mats = [
    null,
    new T.MeshStandardMaterial({ color: 0xffe9bc, roughness: 0.4, transparent: true, opacity: 0.62, emissive: 0x6a4a1c, side: T.DoubleSide }),
    new T.MeshStandardMaterial({ color: 0xd07a4a, metalness: 1, roughness: 0.26, emissive: 0x0c3a2a, side: T.DoubleSide }),
    new T.MeshStandardMaterial({ color: 0xe2ecfb, metalness: 1, roughness: 0.05, side: T.DoubleSide, envMapIntensity: 1.7 }),
    new T.MeshStandardMaterial({ color: 0x08060c, roughness: 1, transparent: true, opacity: 0.16, emissive: 0x14040a, side: T.DoubleSide, depthWrite: false }),
    new T.MeshStandardMaterial({ color: 0x241a26, roughness: 0.9, emissive: 0x120614, side: T.DoubleSide }),
  ];
  let form = -1;
  return {
    root,
    heart,
    /** 0 iron, 1 helium, 2 copper, 3 gallium, 4 unseen shadow, 5 broken. */
    form(i: number, revealed: boolean) {
      const k = i * 2 + Number(revealed);
      if (k === form) return;
      form = k;
      for (const { mesh, old } of parts) {
        const eye = old.name === 'Cinders';
        mesh.material = eye || !mats[i] ? old : mats[i]!;
        mesh.castShadow = i !== 4 || revealed;
      }
      mats[4]!.opacity = revealed ? 0.95 : 0.14;
      mats[4]!.emissive.setRGB(revealed ? 0.7 : 0.06, revealed ? 0.05 : 0.01, 0.03);
    },
    animate(t: number, s: { speed: number; gait: number; raise: number; kneel: number; lift: number; open: number }) {
      a.animate(t, s.speed, s.gait, s.kneel > 0.5, 0, s.raise);
      root.position.y += s.lift;
      const arm = a.root.getObjectByName('Shoulder 1')!;
      arm.rotation.x -= s.raise * 1.9;
      heart.visible = s.open > 0.01;
      heart.scale.setScalar(max(0.01, s.open * (1 + 0.12 * sin(t * 7))));
      lumps.forEach((m, i) => m.position.set(0.055 * sin(t * 2 + i * 2.1), 0.055 * cos(t * 1.7 + i * 1.3), 0.05 * sin(t * 1.3 + i)));
    },
  };
}

/** His little sister: nightgown, plait, red ribbon (missing it while she sleeps). */
export function makeSister() {
  const root = new T.Group();
  const hip = joint(root, 'hip', 0, 52, 0);
  const cloth = skin({ roughness: 0.95 }),
    flesh = skin({ roughness: 0.7 });
  const p = new Pattern();
  p.loft(0xd9cdb8, [[-40, 19, 16], [-30, 16.5, 14], [-8, 11.5, 9.5], [4, 10, 8], [18, 11.5, 8.5], [27, 11, 8], [31, 5, 5]], 26, 1, ([x, y, z], a, v) => {
    const k = 1 + (1 - v) * 0.09 * sin(a * 8);
    return [x * k, y, z * k];
  });
  p.loft(0x8a3a34, [[5, 10.4, 8.4], [9, 10.6, 8.6]], 18);
  p.finish(hip, cloth);
  const head = joint(hip, 'head', 0, 33, 0.5);
  const h = new Pattern(),
    hair = new Pattern();
  h.loft(0xe0b393, [[-3, 3.4, 3.6], [1, 5, 5.6, 1.5], [6, 7.4, 7.6, 1], [12, 7.9, 8, 0.4], [18, 6.6, 7], [21, 1, 1]], 18);
  h.strip(0xd8a585, [0, 7.6, 8.4], [0, 6.2, 9.7], 0.7, 1, 6);
  h.strip(0x9a4a44, [-1.7, 3.2, 7.9], [1.7, 3.2, 7.9], 0.42);
  hair.patch(0x4a2c1c, 26, 9, (u, v) => {
    const a = 0.72 + u * (tau - 1.44),
      y = 23 - v * 21,
      k = 1 + 0.03 * sin(u * 60);
    const r = 9.2 * sin(min(1.5, 0.12 + v * 1.9)) * k;
    return [sin(a) * r, y, cos(a) * r * 1.03 - 0.4];
  }, (u) => 0.75 + 0.35 * sin(u * 70));
  hair.patch(0x4a2c1c, 14, 4, (u, v) => {
    const a = (u - 0.5) * 1.7;
    return [sin(a) * (8.6 * sin(0.2 + v * 1.3)), 23.4 - v * 7.6, cos(a) * (9.4 * sin(0.2 + v * 1.35))];
  }, (u) => 0.75 + 0.35 * sin(u * 50));
  for (let i = 0; i < 6; i++) hair.strip(0x4a2c1c, [0, 5 - i * 5, -9 - i * 0.4], [0, 0.6 - i * 5, -9.6 - i * 0.4], 2.9 - i * 0.22, 2.1 - i * 0.2, 7);
  h.finish(head, flesh);
  hair.finish(head, skin({ roughness: 0.6 }));
  const lids: T.Mesh[] = [];
  for (const s of [-1, 1]) {
    const e = new T.Mesh(new T.SphereGeometry(0.0125, 10, 8), new T.MeshStandardMaterial({ color: 0x23140e, roughness: 0.1 }));
    e.position.set(s * 0.03, 0.095, 0.075);
    head.add(e);
    lids.push(e);
  }
  const ribbon = new T.Group();
  const red = new T.MeshStandardMaterial({ color: 0xb81620, roughness: 0.6, side: T.DoubleSide });
  for (const s of [-1, 1]) {
    const loop = new T.Mesh(new T.TorusGeometry(0.03, 0.01, 6, 12), red);
    loop.position.set(s * 0.035, 0.17, -0.085);
    ribbon.add(loop);
  }
  head.add(ribbon);
  const limb = (x: number, y: number, len: number, r: number, tint: number, foot: boolean) => {
    const j = joint(hip, 'limb', x, y, 0),
      q = new Pattern();
    q.loft(tint, [[-len, r * 0.7, r * 0.7], [-len * 0.5, r * 0.85, r * 0.9], [0, r, r], [2, r * 0.5, r * 0.5]], 9);
    if (foot) q.loft(0x4a3326, [[-len - 3, 3.2, 6.4, 2.6], [-len + 1, 3.3, 6, 2.2], [-len + 4, 2.4, 2.8]], 10);
    else q.loft(0xe0b393, [[-len - 6, 1, 1.4], [-len - 2, 2.1, 2.5], [-len + 1, 1.8, 1.8]], 8);
    q.finish(j, foot ? flesh : cloth);
    return j;
  };
  const legs = [-1, 1].map((s) => limb(s * 5, -20, 29, 3.4, 0xe0b393, true));
  const arms = [-1, 1].map((s) => limb(s * 11, 25, 24, 3.6, 0xd9cdb8, false));
  const apple = new T.Mesh(new T.SphereGeometry(0.045, 14, 10), new T.MeshStandardMaterial({ color: 0xa81c14, roughness: 0.25 }));
  apple.position.set(0, -0.31, 0.05);
  arms[1].add(apple);
  return {
    root,
    ribbon,
    apple,
    animate(t: number, mode: 'asleep' | 'awake', walk = 0) {
      const asleep = mode === 'asleep';
      const br = sin(t * 1.3) * 0.02;
      hip.rotation.set(asleep ? -PI / 2 + br * 0.3 : 0.02 * sin(t * 1.4), 0, 0);
      hip.position.y = asleep ? 0.1 : 0.52 + Math.abs(sin(t * 5)) * 0.02 * walk;
      head.rotation.set(asleep ? 0.12 : -0.18, asleep ? 0.55 : 0.06 * sin(t * 0.7), asleep ? 0 : 0.07 * sin(t * 0.9));
      lids.forEach((e) => (e.scale.y = asleep || sin(t * 1.9) > 0.992 ? 0.15 : 1.3));
      legs.forEach((l, i) => (l.rotation.x = (i ? 1 : -1) * 0.5 * sin(t * 5) * walk));
      arms.forEach((a, i) => a.rotation.set(asleep ? -0.25 : i ? -1.25 : 0.08 * sin(t * 1.4), 0, (i ? 1 : -1) * (asleep ? 0.2 : 0.14)));
      apple.visible = !asleep;
      ribbon.visible = !asleep;
    },
  };
}

/** The Dawnblade, authored along -Y so it hangs from a hand. */
export function makeBlade() {
  const g = new T.Group();
  const steel = new T.MeshStandardMaterial({ color: 0xeef4ff, metalness: 1, roughness: 0.12, envMapIntensity: 1.8, side: T.DoubleSide, emissive: 0xffb070, emissiveIntensity: 0.25 });
  const s = new T.Shape();
  s.moveTo(-0.036, 0);
  s.lineTo(0.036, 0);
  s.lineTo(0.027, 0.86);
  s.lineTo(0, 1);
  s.lineTo(-0.027, 0.86);
  const blade = new T.Mesh(new T.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 }), steel);
  const fuller = new T.Mesh(new T.BoxGeometry(0.011, 0.76, 0.027), glow(4.4, 1.5, 0.6));
  fuller.position.set(0, 0.42, 0.003);
  const brass = surface('iron', 0xffc070, 1);
  brass.metalness = 1;
  brass.roughness = 0.25;
  const guard = new T.Mesh(new T.TorusGeometry(0.13, 0.019, 8, 20, PI), brass);
  guard.rotation.z = PI;
  guard.position.y = 0.03;
  guard.scale.y = 0.5;
  const lea = surface('leather', 0xffffff, 3);
  lea.color.setRGB(2.4, 2, 2);
  const grip = new T.Mesh(new T.CylinderGeometry(0.018, 0.022, 0.24, 10), lea);
  grip.position.y = -0.13;
  const pommel = new T.Mesh(new T.IcosahedronGeometry(0.036, 1), glow(3.6, 1.6, 0.7));
  pommel.position.y = -0.27;
  const ribbon = new T.Group();
  const red = new T.MeshStandardMaterial({ color: 0xc21822, roughness: 0.6, side: T.DoubleSide, emissive: 0x3a0406 });
  for (const k of [-1, 1]) {
    const tail = new T.Mesh(new T.PlaneGeometry(0.028, 0.22, 1, 5), red);
    tail.position.set(0.03 * k, -0.17, 0.022);
    tail.rotation.z = k * 0.3;
    ribbon.add(tail);
  }
  g.add(blade, fuller, guard, grip, pommel, ribbon);
  g.traverse((o) => (o.castShadow = true));
  return { root: g, steel, ribbon };
}
