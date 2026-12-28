// The valley: a smithy on a rock in the gorge, five bridges, five temples.
// Everything is in metres. Rules and rendering share this file so what you see is what you hit.
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Element = 'iron' | 'helium' | 'copper' | 'gallium' | 'neon';
export const ELEMENTS: Element[] = ['iron', 'helium', 'copper', 'gallium', 'neon'];
const deg = Math.PI / 180;
/** Bearing of each temple road, clockwise from the iron road (world -Z). */
export const BEARING = [0, 56 * deg, 112 * deg, 168 * deg, 224 * deg];

export const HUB = 13.6; // radius of the smithy's rock
export const BANK = 30.4; // far side of the gorge
export const COURT = 47.2; // temple steps
export const ALTAR = 38.4;
export const THRONE = 45;
export const BRIDGE = 1.88; // half width you can walk

/** Site space: u is right of the road, d is distance out from the smithy. */
export function toWorld(site: number, u: number, d: number): [number, number] {
  const c = Math.cos(BEARING[site]),
    s = Math.sin(BEARING[site]);
  return [u * c + d * s, u * s - d * c];
}
export function toLocal(site: number, x: number, z: number): [number, number] {
  const c = Math.cos(BEARING[site]),
    s = Math.sin(BEARING[site]);
  return [x * c + z * s, x * s - z * c];
}
export function siteAt(x: number, z: number) {
  const a = Math.atan2(x, -z);
  let best = 0,
    gap = 9;
  for (let i = 0; i < 5; i++) {
    const d = Math.abs(wrap(a - BEARING[i]));
    if (d < gap) {
      gap = d;
      best = i;
    }
  }
  return best;
}
export const courtWidth = (d: number) => (d < BANK + 0.5 ? BRIDGE : Math.min(8.7, BRIDGE + (d - BANK - 0.5) * 1.8));

/** Where each core rests at home. */
export const SOCKETS: [number, number][] = [0, 1, 2, 3, 4].map((i) => [
  -2.8 - 0.29 * Math.sin(i * 0.76),
  2.5 - 0.82 * i,
]);
/** Each road's trap stands beside its bridge, on the home bank. */
export const TRAP_U = 3.5,
  TRAP_D = 10.9;
export const TRAPS = BEARING.map((_, i) => toWorld(i, TRAP_U, TRAP_D));

export const HOUSE = { x: -8.1, z: -0.6, yaw: 0.72, minX: -5.2, maxX: 4.35, minZ: -3.4, maxZ: 3.95 };
export const ANVIL: [number, number] = [-2.6, 5.7];
export const BED: [number, number] = [-5.2, 2.4];
export const HIDEOUT: [number, number] = [7.84, 9.35];
export const DOOR: [number, number] = [-7, 4.35];

export type Circle = [x: number, z: number, r: number];
/** Pines rooted on the rim of the home rock, between the roads. */
export const HOME_PINES: Circle[] = [28, 84, 140, 292, 318].map((a): Circle => {
  const r = 12.9;
  return [Math.sin(a * deg) * r, -Math.cos(a * deg) * r, 0.45];
});
export const LAMP_POSTS: Circle[] = [28, 84, 140, 196].map((a, i): Circle => {
  const r = i === 3 ? 9 : 6.9;
  return [Math.sin(a * deg) * r, -Math.cos(a * deg) * r, 0.2];
});
export const MILL: Circle = [Math.sin(-66 * deg) * 11.9, -Math.cos(-66 * deg) * 11.9, 1.2];
/** The copper pillars and the rune fence have a partner across the road. */
export const PARTNERS: Circle[] = [2, 4].map((i): Circle => [...toWorld(i, -TRAP_U, TRAP_D), 0.5]);
/** Fixed things on the home rock you walk around. */
export const SOLID: Circle[] = [
  ...SOCKETS.map(([x, z]): Circle => [x, z, 0.72]),
  ...TRAPS.map(([x, z]): Circle => [x, z, 1.2]),
  ...HOME_PINES,
  // Torch posts at the head of every bridge.
  ...BEARING.flatMap((_, i) => [-2.49, 2.49].map((u): Circle => [...toWorld(i, u, HUB + 0.2), 0.42])),
  ...LAMP_POSTS,
  ...PARTNERS,
  MILL,
  [-8.04, 5.15, 0.42], // apple crate
  [ANVIL[0], ANVIL[1], 0.6],
  [BED[0], BED[1], 0.85],
];

export function pushHouse(x: number, z: number, r: number): [number, number] {
  const c = Math.cos(HOUSE.yaw),
    s = Math.sin(HOUSE.yaw);
  const dx = x - HOUSE.x,
    dz = z - HOUSE.z;
  let lx = dx * c - dz * s,
    lz = dx * s + dz * c;
  const a = HOUSE.minX - r,
    b = HOUSE.maxX + r,
    e = HOUSE.minZ - r,
    f = HOUSE.maxZ + r;
  if (lx <= a || lx >= b || lz <= e || lz >= f) return [x, z];
  const m = Math.min(lx - a, b - lx, lz - e, f - lz);
  if (m === lx - a) lx = a;
  else if (m === b - lx) lx = b;
  else if (m === lz - e) lz = e;
  else lz = f;
  return [HOUSE.x + lx * c + lz * s, HOUSE.z - lx * s + lz * c];
}

/** Nearest point you may stand on: the home rock, a bridge, or a temple court. */
export function confine(x: number, z: number, limit = COURT): [number, number] {
  const r = Math.hypot(x, z);
  if (r <= HUB) return [x, z];
  const site = siteAt(x, z);
  const [u, d] = toLocal(site, x, z);
  const cd = clamp(d, HUB - 0.8, limit);
  const w = courtWidth(cd);
  const cu = clamp(u, -w, w);
  const strip = toWorld(site, cu, cd);
  const rim: [number, number] = [(x * HUB) / r, (z * HUB) / r];
  return Math.hypot(strip[0] - x, strip[1] - z) <= Math.hypot(rim[0] - x, rim[1] - z) ? strip : rim;
}
