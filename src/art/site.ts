import * as T from 'three';
import type { LightPool, Lamp } from '../render/lights.js';
import { ALTAR, BANK, BEARING, HUB, rng, toWorld, type Element } from '../sim/layout.js';
import { Batch, crag, heightAt } from './land.js';
import { surface, texture, wetPath } from './surfaces.js';
import { IRON_TEMPLE, Masonry, makeTemple, type TempleStyle } from './temple.js';
import type { Flames } from './fx.js';

export type SiteStyle = TempleStyle & { torch: number; gate: number };
export const STYLES: Record<Element, SiteStyle> = {
  iron: { ...IRON_TEMPLE, torch: 0xff8330, gate: 0xff691f },
  helium: {
    name: 'Helium', seed: 1213, glass: 0xffd9a0, rose: [0xfff0c8, 0xf7b56a, 0xffe2a0, 0xe9a3a0, 0xffcf8a],
    glow: [0.75, 0.52, 0.3], banner: 0x9a7a3c, trim: 0xe0c07a, masonry: 0xf2ead8, carving: 0xfff6e2,
    spires: [23.5, 23.5], ruin: [3.4, 3.4], torch: 0xffb45c, gate: 0xffcf8a,
  },
  copper: {
    name: 'Copper', seed: 337, glass: 0x4fe0b0, rose: [0x8affd8, 0x2f9f86, 0x6be8c0, 0x2a7f76, 0xa8ffe0],
    glow: [0.3, 0.62, 0.42], banner: 0x1f6a5c, trim: 0x49a08a, masonry: 0xd8cbb8, carving: 0xe8c9a4,
    spires: [18.6, 21.4], ruin: [1.2, 3], torch: 0x7fe8a8, gate: 0xa8dcb8,
  },
  gallium: {
    name: 'Gallium', seed: 5501, glass: 0x7db4ff, rose: [0xd6e8ff, 0x6f9ef0, 0xa9ccff, 0x5577d0, 0xc8ddff],
    glow: [0.2, 0.42, 0.95], banner: 0x3a4f7c, trim: 0xb9c8d8, masonry: 0xc4d0e0, carving: 0xd4e2f4,
    spires: [19, 19.6], ruin: [2.4, 0.8], torch: 0x9cc4ff, gate: 0x86aef0,
  },
  neon: {
    name: 'Neon', seed: 90210, glass: 0xff3a24, rose: [0xff5a2a, 0xff2038, 0xff8a3a, 0xff2a5a, 0xff5030],
    glow: [1, 0.1, 0.07], banner: 0x3a1a30, trim: 0x8a4a5a, masonry: 0x9c94a8, carving: 0xa89cb4,
    spires: [16.6, 14.8], ruin: [0.6, 0.4], torch: 0xff5a30, gate: 0xff4a30,
  },
};
const UP = Math.PI / 2;

/** Parapets, piers and paving shared by every road: one geometry, five placements. */
function bridgeParts() {
  const w = new T.Group();
  const r = rng(43);
  const deck = wetPath();
  const strip = (width: number, from: number, to: number, y: number) => {
    const len = to - from;
    const g = new T.PlaneGeometry(width, len, Math.ceil(width * 3), Math.ceil(len * 1.6));
    const { uv, position: p } = g.attributes;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        d = (to + from) / 2 + p.getY(i);
      const outer = Math.abs(x) / (width / 2);
      if (width < 5) p.setX(i, x + Math.pow(outer, 5) * (0.15 * Math.sin(1.4 * d) + r() * 0.3 - 0.15));
      p.setZ(i, 0.012 * r() - 0.008);
      uv.setXY(i, x / 3.4, d / 3.4);
    }
    g.computeVertexNormals();
    const m = new T.Mesh(g, deck);
    m.rotation.x = -UP;
    m.position.set(0, y, -(to + from) / 2);
    m.receiveShadow = true;
    w.add(m);
  };
  strip(4.3, 5.4, HUB + 0.2, 0);
  strip(5.0, HUB - 0.2, BANK + 0.5, 0.002);
  strip(4.6, BANK + 0.3, 46.8, 0);
  // Arched span with a pier standing in the river.
  const s = new T.Shape();
  const a = HUB - 1.2,
    b = BANK + 1.4,
    mid = (a + b) / 2;
  s.moveTo(a, -0.03);
  s.lineTo(b, -0.03);
  s.lineTo(b, -7.6);
  s.lineTo(b - 1.7, -7.6);
  const arch = (from: number, to: number) => {
    const c = (from + to) / 2,
      R = (from - to) / 2;
    s.lineTo(from, -5.2);
    for (let i = 0; i <= 14; i++) {
      const t = (i / 14) * Math.PI;
      s.lineTo(c + Math.cos(t) * R, -5.2 + Math.sin(t) * 4.25);
    }
  };
  arch(b - 1.7, mid + 0.95);
  s.lineTo(mid + 0.95, -8.6);
  s.lineTo(mid - 0.95, -8.6);
  arch(mid - 0.95, a + 1.7);
  s.lineTo(a + 1.7, -7.6);
  s.lineTo(a, -7.6);
  const span = new T.ExtrudeGeometry(s, { depth: 5.1, bevelEnabled: false });
  span.translate(0, 0, -2.55).rotateY(UP);
  const spanMesh = new T.Mesh(span, surface('wall', 0xc2bfb6, 0.32));
  spanMesh.castShadow = spanMesh.receiveShadow = true;
  w.add(spanMesh);
  const box = bevelled();
  const stone = new Batch(box, surface('rock', 0xeeeeee, 0.5), true, 99);
  const trim = new Batch(box, surface('rock', 0x9c9889, 0.33), false, 99);
  for (const side of [-1, 1]) {
    for (let d = 6.2; d < 46.6; d += 0.64) {
      if (d > HUB - 0.4 && d < BANK + 0.4) continue;
      trim.add(side * 2.2 + r() * 0.1, 0.001, -d, 0.33, 0.05 + r() * 0.1, 0.6, r() * 0.07, 0, 0.08 * r(), 0.61 + 0.33 * r());
    }
    for (let i = 0; i < 17; i++) {
      const d = HUB + 0.1 + i;
      stone.add(2.49 * side, 0.14, -d, 0.44, 0.38, 0.985, r() * 0.033, 0, 0.03 * r(), 0.72 + r() * 0.27);
      if (i % 4 !== 0) stone.add(2.49 * side, 0.45, -d, 0.36, 0.3, 0.985, r() * 0.025, 0, 0.03 * r(), 0.72 + r() * 0.27);
      stone.add(2.49 * side, 0.659, -d, 0.48, 0.12, 0.985, 0, 0, 0.012 * r(), 0.9 + r() * 0.2);
    }
    for (let i = 0; i <= 4; i++) {
      const d = HUB + 0.2 + 4.1 * i;
      stone.add(2.49 * side, 0.56, -d, 0.61, 1.18, 0.61);
      stone.add(2.49 * side, 1.16, -d, 0.74, 0.16, 0.74);
      stone.add(2.49 * side, 0.26, -d, 0.76, 0.47, 0.76);
    }
  }
  stone.mount(w);
  trim.mount(w);
  return w;
}
/** A cube whose worn edges catch light. */
export function bevelled() {
  const g = new T.BoxGeometry(1, 1, 1, 3, 3, 3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)].map((c) => (Math.abs(c) < 0.3 ? Math.sign(c) * 0.42 : c));
    const edges = v.filter((c) => Math.abs(c) > 0.49).length;
    const k = edges >= 2 ? 0.965 : 1;
    p.setXYZ(i, v[0] * k, v[1] * k, v[2] * k);
  }
  g.computeVertexNormals();
  return g;
}

let shared: T.Group | undefined;

export type Site = ReturnType<typeof makeSite>;
export function makeSite(index: number, element: Element, lights: LightPool, flames: Flames) {
  const style = STYLES[element];
  const root = new T.Group();
  root.name = element + ' road';
  root.rotation.y = -BEARING[index];
  shared ??= bridgeParts();
  root.add(shared.clone());
  const temple = makeTemple(style);
  temple.root.position.z = -49.6;
  root.add(temple.root);

  const iron = new Batch(bevelled(), surface('iron', 0x929798, 0.49), true, 99);
  const brass = new Batch(new T.CylinderGeometry(0.5, 0.5, 1, 24), surface('iron', style.trim, 0.65), true, 99);
  const ashlar = new Batch(new T.CylinderGeometry(0.45, 0.5, 1, 24), surface('rock', 0xdfdada, 1.18), true, 99);
  const rubble = new Batch(crag(2, index + 2), surface('rock', style.carving, 0.8), true, 99);
  const fires: { flame: number; lamp?: Lamp; d: number }[] = [];
  // Coloured fire, but the stone it falls on still looks like stone.
  const cast = new T.Color(style.torch).lerp(new T.Color(0xffd9b0), index === 0 || index === 1 ? 0 : 0.5).getHex();
  const at = (u: number, y: number, d: number): [number, number, number] => {
    const [x, z] = toWorld(index, u, d);
    return [x, y, z];
  };
  const bowl = (u: number, y: number, d: number) => {
    brass.add(u, y, -d, 0.32, 0.25, 0.32);
    brass.add(u, y + 0.13, -d, 0.53, 0.1, 0.53);
    for (let j = 0; j < 8; j++)
      iron.add(u + 0.222 * Math.sin(0.785 * j), y + 0.24, -d + 0.222 * Math.cos(0.785 * j), 0.026, 0.31, 0.035, j * 0.785, 0.21);
  };
  const torch = (u: number, y: number, d: number, power = 20, range = 8.5) => {
    bowl(u, y - 0.2, d);
    const [x, h, z] = at(u, y, d);
    const flame = flames.add(x, h, z, 1, style.torch);
    const lamp = power ? lights.add(...at(u * 0.93, y + 0.42, d), cast, power, range) : undefined;
    fires.push({ flame, lamp, d });
  };
  for (const i of [0, 2, 4])
    for (const s of [-1, 1]) torch(s * 2.49, 1.53, HUB + 0.2 + 4.1 * i, s === (i === 2 ? 1 : -1) ? 24 : 16);
  for (const s of [-1, 1]) {
    // Court braziers on fluted columns.
    ashlar.add(s * 6.4, 0.55, -39.6, 0.62, 1.15, 0.62);
    ashlar.add(s * 6.4, 1.17, -39.6, 0.86, 0.16, 0.86);
    torch(s * 6.4, 1.55, 39.6, 26, 10);
  }
  // Altar, or whatever the temple keeps there.
  for (const [w, h, y] of [[2.34, 0.18, 0.08], [1.86, 0.21, 0.26], [1.23, 0.7, 0.66], [1.6, 0.16, 1.06]])
    ashlar.add(0, y, -ALTAR, w, h, w);
  for (const y of [0.43, 0.94, 1.17]) brass.add(0, y, -ALTAR, y > 1.1 ? 1.4 : 1.26, 0.07, y > 1.1 ? 1.4 : 1.26);
  // Fallen shrines and statues along the court edge.
  const r = rng(index * 31 + 5);
  for (let i = 0; i < 9; i++) {
    const s = i % 2 ? 1 : -1,
      u = s * (10.9 + r() * 2.2),
      d = 32.5 + i * 1.6 + r();
    const h = 0.8 + r() * 2.6;
    const [wx, wz] = toWorld(index, u, d);
    const y = heightAt(wx, wz);
    ashlar.add(u, y + 0.14, -d, 0.95, 0.4, 0.95, 0, 0, 0, 0.8);
    ashlar.add(u, y + h / 2 + 0.2, -d, 0.62, h, 0.62, r() * 6, 0, (r() - 0.5) * 0.13, 0.75 + r() * 0.2);
    if (r() > 0.4) ashlar.add(u - s * 1.1, y + 0.24, -d + 0.8, 0.55, 1.4, 0.55, r() * 3, UP, 0, 0.7);
    rubble.add(u + r() - 0.5, y + 0.1, -d + r(), 0.35, 0.25, 0.3, r() * 6);
  }
  for (const b of [iron, brass, ashlar, rubble]) b.mount(root);
  const gate = lights.add(...at(0, 3.6, 45.9), style.gate, 60, 15);
  let lit = 1;
  return {
    root,
    temple,
    style,
    fires,
    gate,
    at,
    /** 0 puts out every flame on this road (the neon escape). */
    set lit(v: number) {
      lit = v;
      for (const f of fires) {
        flames.power(f.flame, v);
        if (f.lamp) f.lamp.power = (f.d < 31 ? 20 : 26) * v;
      }
    },
    animate(t: number, awake: boolean) {
      temple.animate(t, awake, Math.max(0.05, lit));
      gate.power = (awake ? 120 : 40) * (0.94 + 0.06 * Math.sin(t * 7)) * lit;
      for (const f of fires) if (f.lamp && lit > 0) f.lamp.power = (f.d < 31 ? 18 : 24) * lit * (0.92 + 0.08 * Math.sin(t * 11 + f.flame * 2.4));
    },
  };
}
export { Masonry, texture, BANK };
