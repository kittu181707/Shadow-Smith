import * as THREE from 'three';
import { patch, surface } from './surfaces.js';

// Patterns and joint offsets are in cm. The raid steers these rigs along local +Z.
export type Point = [number, number, number];
export type Section = [y: number, width: number, depth: number, z?: number, x?: number];
const tau = 2 * Math.PI;
const umber = 0x6c4e3c,
  soot = 0x443a35,
  hem = 0xb08056,
  steel = 0xadb5bc,
  brass = 0xe1b275,
  oxblood = 0x9c2224,
  claret = 0x661a20;
const { cos, sin, abs, pow } = Math;
const curve = (x: number, n: number) => Math.sign(x) * pow(abs(x), n);

export function joint(parent: THREE.Group, name: string, x: number, y: number, z: number) {
  const bone = new THREE.Group();
  bone.name = name;
  bone.position.set(x * 0.01, y * 0.01, z * 0.01);
  parent.add(bone);
  return bone;
}

// Each joint accumulates indexed patches in one buffer per finish. Rings may
// shift off axis, broaden at bony landmarks or flatten into a hammered bevel.
export class Pattern {
  private xyz: number[] = [];
  private rgb: number[] = [];
  private uv: number[] = [];
  private faces: number[] = [];
  patch(
    tint: number,
    w: number,
    h: number,
    point: (u: number, v: number, i: number, j: number) => Point,
    shade?: (u: number, v: number, i: number, j: number) => number,
  ) {
    const base = this.xyz.length / 3;
    const c = new THREE.Color(tint);
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        const u = i / w,
          v = j / h,
          k = base + j * (w + 1) + i;
        const [x, y, z] = point(u, v, i, j);
        this.xyz.push(x * 0.01, y * 0.01, z * 0.01);
        this.uv.push(u, v);
        const ao = shade?.(u, v, i, j) ?? 1;
        this.rgb.push(c.r * ao, c.g * ao, c.b * ao);
        if (i < w && j < h) this.faces.push(k, k + 1, k + w + 1, k + w + 1, k + 1, k + w + 2);
      }
    }
  }
  loft(
    tint: number,
    sections: Section[],
    n = 12,
    power = 1,
    deform?: (p: Point, a: number, v: number) => Point,
  ) {
    this.patch(
      tint,
      n,
      sections.length - 1,
      (u, v, _i, j) => {
        const [y, rx, rz, z = 0, x = 0] = sections[j];
        const a = tau * u;
        const p: Point = [x + rx * curve(sin(a), power), y, z + rz * curve(cos(a), power)];
        return deform?.(p, a, v) ?? p;
      },
      (u, v) => 0.68 + 0.32 * sin(v * Math.PI) + 0.05 * cos(u * 5 * tau),
    );
  }
  strip(tint: number, from: Point, to: Point, r: number, end = r, n = 7) {
    const a = new THREE.Vector3(...from),
      b = new THREE.Vector3(...to);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      b.clone().sub(a).normalize(),
    );
    this.patch(tint, n, 1, (u, v) => {
      const width = v ? end : r;
      const p = new THREE.Vector3(sin(tau * u) * width, 0, cos(tau * u) * width)
        .applyQuaternion(q)
        .add(v ? b : a);
      return [p.x, p.y, p.z];
    });
  }
  stud(p: Point, r = 0.75) {
    const [x, y, z] = p;
    this.loft(
      brass,
      [
        [y - r, 0.2, 0.2, z, x],
        [y, r, r, z, x],
        [y + r, 0.1, 0.1, z, x],
      ],
      6,
    );
  }
  finish(bone: THREE.Group, m: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.faces);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, m);
    mesh.name = bone.name + ' / ' + m.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bone.add(mesh);
    return g;
  }
}

function hood(fabric: Pattern, skin: Pattern) {
  // A hanging crown gathered at the nape, open beneath the projecting lip.
  const arc = [
    [-5, 14, 16, -2, 0.42],
    [-2, 13, 15, -1, 0.61],
    [6, 11, 15, 0, 0.59],
    [12, 11.5, 16, 1, 0.54],
    [16, 12, 17, 1, 0.44],
    [19, 11.5, 17, 1, 0.37],
    [21, 10, 15, 0, 0.16],
    [23, 7, 11, -1, 0],
    [24.5, 3, 4, -2, 0],
    [24.7, 0.05, 0.1, -2, 0],
  ];
  function shell(u: number, j: number): Point {
    const [y, w, d, z, opening] = arc[j];
    const a = opening + u * (tau - 2 * opening),
      wrinkle = 1 + (0.079 * sin(7 * a + y * 0.21) + 0.06 * sin(4 * a - y * 0.09)) * (1 - j * 0.08);
    return [w * sin(a) * wrinkle, y + cos(a) * (j < 5 ? -1 : 1) + 0.6 * sin(3 * a), z + d * cos(a) * wrinkle];
  }
  fabric.patch(
    oxblood,
    30,
    arc.length - 1,
    (u, _v, _i, j) => shell(u, j),
    (u, v) => 0.56 + 0.48 * v + 0.15 * cos(6 * tau * u + 2 * v),
  );
  for (const side of [0, 1]) {
    for (let j = 0; j < 7; j++) {
      fabric.strip(claret, shell(side, j), shell(side, j + 1), 0.64, 0.68, 5);
      const u = side === 1 ? 0.965 : 0.035;
      fabric.strip(hem, shell(u, j), shell(u, j + 1), 0.23, 0.23, 5);
    }
  }
  // Square jaw, cheekbones, recessed eyes and a narrow bridge under a heavy brow.
  skin.loft(
    0xaf7d5f,
    [
      [0, 2, 2, 8],
      [2, 5.6, 6, 4],
      [5, 6.4, 8, 2],
      [9, 7.3, 9, 1],
      [11, 7.6, 8, 1],
      [13, 7.6, 9, 1.1],
      [17, 7, 8, 1],
      [20, 3, 3],
    ],
    16,
    0.78,
  );
  skin.loft(
    0xc48e69,
    [
      [6, 1.7, 1, 10],
      [7, 1.65, 1.7, 11],
      [11, 0.86, 0.8, 9.2],
      [13, 1, 0.6, 9],
    ],
    8,
  );
  skin.loft(
    0x372623,
    [
      [-1, 1, 2, 9],
      [1, 4, 5, 6],
      [4, 6.5, 6, 4],
      [5, 6, 5, 3],
    ],
    12,
    0.62,
  );
  skin.strip(0x542f24, [-2.5, 4.6, 10.45], [2.5, 4.6, 10.45], 0.36);
  for (const s of [-1, 1]) {
    skin.strip(0x2d211e, [0.8 * s, 11.6, 10.1], [5.8 * s, 12.4, 8.2], 0.84, 0.35);
    skin.strip(0x3b2723, [1.4 * s, 10.5, 9.6], [5 * s, 10.9, 8.5], 0.4, 0.24);
    skin.strip(0x33201d, [6.6 * s, 14, 6], [6.1 * s, 3, 7], 1.2, 0.5);
  }
}
function helm(p: Pattern, fire: Pattern) {
  p.loft(
    0x474443,
    [
      [-3, 4, 6, 5],
      [4, 10, 12, 1],
      [14, 11, 13],
      [21, 9, 10, -1],
      [26, 4, 6, -2],
      [29, 0.4, 0.5, -3],
    ],
    12,
    0.68,
  );
  p.loft(
    0x1d1c21,
    [
      [7, 9, 12, 2],
      [12, 10, 13, 2],
      [15, 9, 12, 2],
    ],
    10,
    0.7,
  );
  for (const s of [-1, 1]) {
    fire.strip(0xff7316, [1 * s, 9.2, 15], [8 * s, 12, 13.9], 1.18, 0.38);
    p.strip(steel, [0, 11.2, 16], [11 * s, 16, 5], 1.8, 2.7);
    p.loft(
      0x726b62,
      [
        [13, 4, 6, 0, s * 9],
        [20, 3.5, 6, -2, s * 14],
        [29, 2.5, 4, -7, s * 17],
        [39, 0.06, 0.14, -9, s * 15],
      ],
      7,
      0.64,
    );
    for (let i = 0; i < 3; i++)
      p.strip(0x847765, [s * (2 + i * 2), 8, 15 - i], [s * (2 + i * 2), -4 + i * 2, 12 - i], 0.86, 0.18);
  }
  p.loft(
    0x878782,
    [
      [4, 0.75, 1, 16],
      [12, 1.8, 1.6, 15],
      [20, 1.5, 2, 11],
      [28, 0.35, 1, 3],
    ],
    6,
  );
}

function harness(p: Pattern, metal: Pattern, enemy: boolean) {
  p.loft(
    enemy ? 0x302b2a : umber,
    [
      [-8, 17, 12],
      [-1, 19, 13],
      [11, 16, 11],
      [20, 15, 11],
      [30, 18, 13],
      [39, 21, 14.3],
      [47, 24, 13],
      [52, 22, 11],
      [57, 9, 8],
      [65, 7, 7],
    ],
    16,
    0.86,
  );
  // Pleated smith's apron and layered belt.
  p.loft(
    soot,
    [
      [-18, 22, 16, 0],
      [-14, 22, 15.6],
      [0, 19, 13],
      [13, 17, 13],
    ],
    24,
    0.8,
    ([x, y, z], a, v) => [
      x + 1.3 * (1 - v) * sin(6 * a + v),
      y + (1 - v) * (3 * sin(3 * a) + 2 * cos(5 * a)),
      z + (1 - v) * 1.65 * cos(9 * a + 2 * v),
    ],
  );
  p.loft(
    umber,
    [
      [6, 17, 13],
      [7, 18, 14],
      [13, 17, 13],
      [14, 16, 12],
    ],
    16,
    0.78,
  );
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) {
      const path: Point[] = [
        [s * 15, 11, d * 8],
        [s * 10, 20, d * 11],
        [s * 3, 29, d * 13.8],
        [s * -5, 38, d * 14.55],
        [s * -12, 46, d * 12],
        [s * -16, 53, d * 7.8],
      ];
      p.patch(0x8a573c, 3, path.length - 1, (u, _v, i, j) => {
        const [x, y, z] = path[j];
        return [
          x + (u - 0.5) * s * 3.6,
          y + (u - 0.5) * 3,
          z + d * ((i === 0 || i === 3 ? 0 : 0.75) + s * 0.34),
        ];
      });
      for (const i of [1, 3, 4]) {
        const [x, y, z] = path[i];
        metal.stud([x, y, z + d * (0.8 + s * 0.32)]);
      }
    }
    metal.strip(brass, [s * 4, 7, 14], [s * 4, 13, 14], 0.52);
    metal.strip(brass, [-4, 10 + s * 3, 14], [4, 10 + s * 3, 14], 0.52);
  }
  if (enemy) {
    for (let j = 0; j < 4; j++) {
      const y = 18 + j * 7;
      metal.loft(
        0x767575,
        [
          [y, 17 + j * 2, 15],
          [y + 7, 18 + j * 2, 15.8],
          [y + 8, 17 + j * 2, 14],
        ],
        10,
        0.64,
        ([x, h, z]) => [x, h + 0.26 * abs(x), z],
      );
    }
  } else {
    // Forged shoulder clasp and a hollow lozenge over the baldric.
    for (const d of [-1, 1]) {
      metal.loft(
        brass,
        [
          [44, 1, 1, d * 14, 14],
          [47, 3.7, 2, d * 14, 14],
          [50, 2.8, 1.8, d * 14, 14],
          [51, 0.2, 0.2, d * 14, 14],
        ],
        10,
      );
      metal.stud([14, 47, d * 15.6], 1.3);
    }
    for (const s of [-1, 1]) {
      metal.strip(brass, [s * 3, 33, 15.8], [0, 37, 15.5], 0.42);
      metal.strip(brass, [s * 3, 33, 15.8], [0, 29, 15.5], 0.42);
    }
    for (const d of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const x = (i - 4) * 3.3;
        metal.stud([x, 10, d * 14 * (1 - 0.3 * (x / 14) ** 2)], 0.53);
      }
    }
    p.loft(
      umber,
      [
        [-3, 5, 2.5, -13, -13],
        [0, 6, 3.7, -13, -13],
        [7, 6, 3.2, -13, -13],
        [9, 4, 2, -13, -13],
      ],
      10,
      0.5,
    );
    p.loft(
      0x926243,
      [
        [3, 5.7, 3.7, -13, -13],
        [8, 6, 3.65, -13, -13],
        [10, 5, 2.5, -13, -13],
      ],
      10,
      0.6,
    );
    metal.stud([-13, 4, -16.7], 1);
  }
}

// The cape hangs from the left clasp, exposing the right shoulder, hammer
// arm and pouch. Bend only the cloth below the yoke. The hem is split at
// irregular intervals, with pulled threads and a narrow worn woven border.
function mantle(spine: THREE.Group, cloth: THREE.Material, enemy: boolean) {
  const collar = new Pattern();
  for (let i = 0; i < 3; i++) {
    const h = 47 + i * 5,
      w = 27 - i * 5.3,
      d = 18 - i;
    collar.loft(
      enemy ? soot : i === 0 ? claret : oxblood,
      [
        [h, w - 2, d - 2],
        [h + 2, w, d],
        [h + 5, w - 0.5, d - 0.4],
        [h + 8, w - 4, d - 3],
      ],
      24,
      0.98,
      ([x, y, z], a) => {
        const wrinkle = 1 + 0.04 * cos(5 * a + i * 1.4);
        return [x * wrinkle, y - 3 * cos(2 * a) + 3.3 * sin(a + i * 2) - 3 * (x / w) ** 2, z * wrinkle];
      },
    );
  }
  collar.finish(spine, cloth);
  const cape = new Pattern();
  const w = enemy ? 24 : 48,
    h = enemy ? 9 : 20;
  cape.patch(
    enemy ? 0x464039 : oxblood,
    w,
    h,
    (u, v, i, j) => {
      const t = 1 - v;
      const fray = (0.5 + 0.5 * sin(i * 42.7)) * 3 + (i === 8 || i === 35 ? 14 : i % 11 === 0 ? 6 : 0);
      const width = (enemy ? 39 : 31) + t * 19;
      const wave = u * 4.45 * tau + 1.6 * t + 0.38 * sin(7 * t + 4 * u);
      const x = (u - 0.5) * width + (enemy ? 0 : 6 + 5 * t) + 3 * sin(t * 6) * t;
      const drop = enemy ? 105 : 59 + 20 * u + 4 * sin(u * 8);
      const y = 51 - t * drop + pow(t, 6) * fray + (j === 1 ? 2.1 : 0);
      const z =
        -14 -
        12 * t +
        6 * pow(2 * u - 1, 2) * (1 - t) +
        (2.15 + 1.55 * t) * cos(wave) +
        1.6 * sin(u * 17 + 2 * t) -
        4 * sin(3.14 * t);
      return [x, y, z];
    },
    (u, v, i, j) => {
      const t = 1 - v;
      const fold = 0.83 - 0.32 * cos(u * 4.45 * tau + 1.6 * t + 0.38 * sin(7 * t + 4 * u));
      return (j === 1 || i === 1 || i === w - 1 ? 1.65 : j === 0 ? 0.34 : 1) * fold * (1 - 0.5 * pow(v, 10));
    },
  );
  // Worn brass thread follows the weft on both selvedges and the pointed hem.
  const g = cape.finish(spine, cloth);
  const colors = g.getAttribute('color');
  for (let j = 0; j <= h && !enemy; j++) {
    for (let i = 0; i <= w; i++) {
      if (i === 1 || i === w - 1 || j === 1 || (j === 2 && i % 4 === 1)) {
        const k = j * (w + 1) + i;
        const l = colors.getX(k);
        colors.setXYZ(k, l * 0.59, l * 0.185, l * 0.047);
      }
    }
  }
  const attr = g.getAttribute('position');
  const rest = attr.array.slice();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.1, -0.35), 1.2);
  return (time: number, run: number) => {
    const ripple = time * (enemy ? 6 : 4);
    for (let j = 0; j <= h; j++) {
      const t = 1 - j / h;
      const angle = t * 0.08 + (0.32 + 0.48 * t) * run + 0.055 * t * sin(ripple - 4 * t);
      const c = cos(angle),
        s = sin(angle);
      for (let i = 0; i <= w; i++) {
        const k = j * (w + 1) + i;
        const a = rest[k * 3],
          b = rest[k * 3 + 1] - 0.53,
          d = rest[k * 3 + 2] + 0.15;
        const gust = sin(2 * ripple - 8 * t + 8 * a) * (0.014 + 0.045 * run) * t * t;
        attr.setXYZ(
          k,
          a + 0.047 * t * t * sin(ripple * 0.67 - 2 * t),
          0.53 + b * c - d * s + gust * s,
          -0.15 + b * s + d * c + gust * c,
        );
      }
    }
    attr.needsUpdate = true;
    g.computeVertexNormals();
  };
}

function legs(upper: Pattern, boot: Pattern, armor: Pattern, shoe: Pattern, side: number) {
  upper.loft(
    0x5c4f49,
    [
      [-46, 4, 4],
      [-43, 6, 7],
      [-39, 7.3, 8.5],
      [-36, 7.68, 8.8],
      [-34, 7.1, 8.3],
      [-32, 7.9, 8.6],
      [-20, 9.6, 10.3, 1],
      [-12, 10.7, 11, 0.6],
      [-4, 10, 11, 0, -side],
      [3, 8, 9, 0, -side * 2],
    ],
    12,
  );
  upper.loft(
    umber,
    [
      [-31, 8.4, 9.1],
      [-27, 8.82, 9.8],
    ],
    12,
  );
  // The calf tapers to a strapped ankle and a boot with a distinct toe and heel.
  shoe.loft(
    soot,
    [
      [-47, 6, 13.5, 5],
      [-44, 6.3, 13.7, 5],
      [-41, 6, 12.8, 5],
      [-39, 5.8, 10, 2.6],
      [-35, 5.5, 7],
      [-32, 5.65, 6.8],
    ],
    12,
    0.79,
  );
  boot.loft(
    soot,
    [
      [-36, 5.4, 6.5],
      [-31, 6, 7],
      [-27, 5.6, 6.7, -0.8],
      [-20, 6.7, 7.7, -1],
      [-14, 7.9, 8.6, -1.8],
      [-8, 7.5, 7.5, -1],
      [0, 6, 6.8],
      [3, 4, 4],
    ],
    12,
    0.79,
  );
  shoe.loft(
    0x272327,
    [
      [-48, 0.3, 0.3, 5],
      [-48, 6, 13.5, 5],
      [-46, 6.5, 14, 5],
      [-45, 6.45, 13.8, 5],
    ],
    12,
    0.66,
  );
  for (const y of [-34, -26, -12]) {
    const r = y === -12 ? 8.1 : 6.4;
    boot.loft(
      umber,
      [
        [y, r, r + 0.8, -0.9],
        [y + 3, r + 0.15, r + 1, -0.9],
      ],
      10,
    );
    armor.stud([side * r, y + 1.5, -1], 0.82);
  }
  armor.loft(
    steel,
    [
      [-9, 3, 2, 5],
      [-5, 6, 3, 6],
      [0, 7, 4, 6],
      [5, 6, 3.5, 5],
      [8, 3, 0.6, 4],
    ],
    10,
    0.76,
  );
  armor.loft(
    0x78818a,
    [
      [-32, 3.5, 1.5, 5],
      [-16, 6.6, 2, 6],
      [-10, 6.8, 2, 6],
      [-8, 4, 2, 6],
    ],
    8,
    0.75,
  );
}
function arms(sleeve: Pattern, plate: Pattern, gauntlet: Pattern, side: number, enemy: boolean) {
  sleeve.loft(
    0x523e37,
    [
      [-35, 3.8, 4],
      [-32, 5, 5],
      [-27, 5.7, 6],
      [-24, 6.6, 7.1, 0.6],
      [-21, 6.3, 7, 0.6],
      [-14, 7.8, 8.8, 0.4],
      [-7, 8, 8.8],
      [1, 8, 8],
      [4, 6, 6, 0, -side * 2],
      [5, 4, 5, 0, -side * 4],
    ],
    12,
  );
  sleeve.loft(
    umber,
    [
      [-23, 7.1, 7.7],
      [-20, 7.3, 7.9],
    ],
    10,
  );
  for (let i = 0; i < 3; i++) {
    const y = -15 + i * 5.5,
      w = 8.8 + i * 1.35 + (enemy ? 2 : 0);
    plate.loft(
      i === 2 ? steel : 0x7f8890,
      [
        [y, w - 1, w + 0.3],
        [y + 0.7, w, w + 1],
        [y + 4, w - 0.8, w],
        [y + 8, w - 3, w - 2],
        [y + 10, 0.12, 0.12],
      ],
      12,
      0.84,
      ([x, h, z]) => [x + side * 0.8, h - side * x * 0.29, z],
    );
    plate.loft(
      i === 2 ? brass : steel,
      [
        [y, w, w + 1.1],
        [y + 1, w + 0.15, w + 1.2],
      ],
      12,
      0.84,
      ([x, h, z]) => [x + side * 0.8, h - side * x * 0.29, z],
    );
  }
  for (const d of [-1, 1])
    for (let i = 0; i < 3; i++) plate.stud([side * (6 + i * 0.9), -14 + i * 5.5, d * (7.8 + i * 1.2)], 0.74);
  if (!enemy) {
    for (const d of [-1, 1]) {
      plate.strip(brass, [side * 3, 5, d * 2], [side * 9, -1.9, d * 6], 0.49, 0.43);
      plate.strip(brass, [side * 9, -1.9, d * 6], [side * 12, -5, d * 2], 0.43, 0.35);
    }
  }
  if (enemy)
    for (let i = 0; i < 3; i++)
      plate.strip(0x827b75, [side * 8, 0, i * 6 - 6], [side * (19 + i), 12 + i * 2, i * 9 - 11], 4.1, 0.12);
  gauntlet.loft(
    steel,
    [
      [-27, 4.6, 4.9],
      [-25, 4, 4.5],
      [-20, 4.2, 5],
      [-13, 5.3, 6],
      [-8, 6.2, 6.9],
      [-4, 6.1, 6.5],
      [0, 5.2, 5.3],
      [3, 2, 3],
    ],
    10,
    0.84,
  );
  for (const y of [-25, -9]) {
    const r = y === -9 ? 6.5 : 4.7;
    gauntlet.loft(
      brass,
      [
        [y, r, r + 0.6],
        [y + 1.5, r, r + 0.6],
      ],
      10,
    );
  }
  gauntlet.loft(
    0x5b514a,
    [
      [-37, 2, 2, 1],
      [-35, 4, 4, 1],
      [-31, 4.5, 5.6],
      [-27, 3.6, 4],
      [-25, 3, 3],
    ],
    10,
    0.78,
  );
  for (let i = 0; i < 4; i++) {
    const z = i * 2.15 - 3.3;
    gauntlet.strip(0x837970, [side * 3, -31, z], [0, -36, z], 1.35, 1.1, 6);
    gauntlet.strip(
      enemy ? steel : 0x655953,
      [0, -36, z],
      [-side * 3, enemy ? -43 : -33, z + 1],
      1.15,
      enemy ? 0.05 : 0.94,
      6,
    );
  }
  gauntlet.strip(0x89837c, [-side * 3, -28, 4], [-side * 4, -32, 2], 1.6, 1.25);
}

function warhammer(m: Pattern) {
  // A square-faced smith's hammer with a shouldered eye and a narrow peen.
  m.strip(umber, [0, -31, 14], [0, -31, -38], 1.67, 2.1, 10);
  for (let j = 0; j < 8; j++)
    m.strip(j === 0 ? brass : 0x997150, [0, -31, 14 - j * 3], [0, -31, 13 - j * 3], 1.95);
  m.strip(brass, [0, -31, -25], [0, -31, -29], 2.36, 3.46, 10);
  m.loft(
    steel,
    [
      [-48, 0.3, 0.3, -35],
      [-48, 2, 5, -35],
      [-46, 2.3, 5.4, -35],
      [-39, 5, 5, -35],
      [-36, 5.6, 6.8, -35],
      [-28, 5.6, 6.8, -35],
      [-25, 5, 5.7, -35],
      [-21, 6.5, 7, -35],
      [-18, 6.5, 7, -35],
      [-17, 5.8, 6.4, -35],
      [-17, 0.18, 0.18, -35],
    ],
    12,
    0.28,
  );
  m.loft(
    0x55483c,
    [
      [-36, 5.9, 7, -35],
      [-28, 5.9, 7, -35],
    ],
    12,
    0.33,
  );
  for (const z of [-39, -31]) m.stud([-6, -32, z], 1.2);
}

function makeActor(enemy: boolean) {
  const root = new THREE.Group();
  root.name = enemy ? 'Iron revenant' : 'Shadow smith';
  if (enemy) root.scale.set(1.22, 1.12, 1.12);
  const hips = joint(root, 'Pelvis', 0, 91, 0);
  const spine = joint(hips, 'Spine', 0, 0, 0);
  const head = joint(spine, 'Head', 0, 68, 2);
  function finish(key: 'leather' | 'cloth' | 'iron') {
    const m = surface(key, 0xffffff, 1);
    m.name = key;
    // Balance the scanned ochre metal, blue cloth and brown leather in linear RGB.
    // The colour of the garment lives in the vertex data.
    if (key === 'cloth') m.color.setRGB(10.3, 5, 3.05);
    if (key === 'leather') m.color.setRGB(9.5, 22, 55);
    if (key === 'iron') {
      m.color.setRGB(2.1, 2.95, 5.55);
      m.metalness = 0.38;
      m.normalScale.setScalar(0.48);
      m.roughness = 0.36;
      // Keep the scan's scratches, lose its orange rust: this armour is looked after.
      patch(m, 'steel', (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          {float l=dot(diffuseColor.rgb,vec3(.3,.5,.2));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(l)*vec3(.95,1.,1.08),.86)*.8;}`,
        );
      });
    }
    m.vertexColors = true;
    m.side = THREE.DoubleSide;
    return m;
  }
  const leather = finish('leather'),
    cloth = finish('cloth'),
    iron = finish('iron');
  const body = new Pattern(),
    trim = new Pattern();
  harness(body, trim, enemy);
  body.finish(spine, leather);
  trim.finish(spine, iron);
  const drape = mantle(spine, cloth, enemy);
  const crown = new Pattern(),
    face = new Pattern();
  if (enemy) {
    helm(crown, face);
    crown.finish(head, iron);
    face.finish(
      head,
      new THREE.MeshBasicMaterial({
        name: 'Cinders',
        vertexColors: true,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
  } else {
    hood(crown, face);
    crown.finish(head, cloth);
    face.finish(
      head,
      new THREE.MeshStandardMaterial({
        name: 'Skin',
        vertexColors: true,
        roughness: 0.83,
        side: THREE.DoubleSide,
      }),
    );
  }
  const sides = [-1, 1].map((s) => {
    const thigh = joint(hips, 'Thigh ' + s, 10 * s, 0, 0);
    const knee = joint(thigh, 'Knee ' + s, 0, -43, 0);
    const arm = joint(spine, 'Shoulder ' + s, 23 * s, 50, 0);
    const elbow = joint(arm, 'Elbow ' + s, 0, -32, 0);
    const upper = new Pattern(),
      boot = new Pattern(),
      armor = new Pattern();
    const shoe = new Pattern();
    legs(upper, boot, armor, shoe, s);
    const ankle = joint(knee, 'Ankle ' + s, 0, -37, 0);
    shoe.finish(joint(ankle, 'Sole', 0, 37, 0), leather);
    upper.finish(thigh, leather);
    boot.finish(knee, leather);
    armor.finish(knee, iron);
    const sleeve = new Pattern(),
      plate = new Pattern(),
      gauntlet = new Pattern();
    arms(sleeve, plate, gauntlet, s, enemy);
    sleeve.finish(arm, leather);
    plate.finish(arm, iron);
    gauntlet.finish(elbow, iron);
    if (s < 0 && !enemy) {
      const tool = new THREE.Group();
      tool.name = 'Hammer';
      elbow.add(tool);
      const head = new Pattern();
      warhammer(head);
      head.finish(tool, iron);
    }
    return { s, thigh, knee, ankle, arm, elbow };
  });
  let previous = 0,
    travel = 0,
    moving = 0,
    pace = 0,
    duck = 0,
    air = 0;
  // Two-link leg solve. Each planted ankle travels back by the ground distance
  // covered during stance, then arcs forward while the other boot takes weight.
  function animate(time: number, speed: number, gait?: number, crouch = false, altitude = 0, reach = 0) {
    const dt = Math.max(0, Math.min(0.1, time - previous));
    previous = time;
    const blend = 1 - Math.exp(-dt * 17);
    moving += (Math.min(1, speed / 1.3) - moving) * blend;
    pace += (THREE.MathUtils.smoothstep(speed, 2.48, 6.35) - pace) * blend;
    duck += (Number(crouch) - duck) * blend;
    air += (Math.min(1, altitude * 4) - air) * blend;
    travel = gait ?? travel + (dt * speed) / (1.02 + 0.67 * pace);
    const beat = Math.PI * travel,
      stride = cos(beat) * moving;
    const breath = sin(time * 2.65),
      lean = 0.045 + 0.21 * pace + 0.36 * duck + 0.16 * reach;
    const stance = 0.48 - 0.248 * pace;
    const contact = Math.cos(2 * beat - Math.PI * 2 * stance);
    const height =
      0.888 - 0.221 * duck - moving * (0.058 + 0.037 * pace + (0.018 + 0.041 * pace) * contact) - 0.085 * air;
    hips.position.set(0.026 * sin(beat) * moving, height, 0);
    hips.rotation.set(0, -0.09 * stride, 0.035 * stride);
    spine.rotation.set(lean + 0.018 * breath, 0.29 * stride, -0.059 * stride, 'YXZ');
    head.rotation.set(-lean * 0.78 + 0.16 * reach, -0.17 * stride + 0.045 * sin(time * 1.6), 0.022 * stride);
    for (const { s, thigh, knee, ankle, arm, elbow } of sides) {
      const u = (travel * 0.5 + (s === 1 ? 0 : 0.5)) % 1;
      const swing = Math.max(0, (u - stance) / (1 - stance));
      const lift = sin(Math.PI * swing);
      const length = (1.01 + 0.68 * pace) * (1 - duck) + 0.64 * duck;
      const span = Math.min(0.41, stance * length);
      const z =
        moving *
        span *
        (u < stance ? 1 - (2 * u) / stance : -cos(Math.PI * swing) - 0.25 * pace * sin(2 * Math.PI * swing));
      const toe = moving * (0.26 + 0.74 * pace) * lift * (1.25 - 1.45 * swing);
      const rise = lift * moving * (0.13 + 0.27 * pace) * (1.22 - 0.62 * swing);
      const forward = z * (1 - air) + air * s * 0.27;
      const drop = height - 0.11 - rise - 0.13 * air;
      const d = THREE.MathUtils.clamp(Math.hypot(drop, forward), 0.075, 0.799);
      const hipAngle = -Math.atan2(forward, drop) - Math.acos((0.43 ** 2 + d * d - 0.37 ** 2) / (0.86 * d));
      const bend = Math.acos((d * d - 0.43 ** 2 - 0.37 ** 2) / (2 * 0.43 * 0.37));
      thigh.rotation.set(hipAngle, 0, 0.029 * s);
      knee.rotation.x = bend;
      ankle.rotation.x = toe - hipAngle - bend + 0.21 * air;
      const weighted = s < 0 && !enemy;
      const pump = s * stride;
      arm.rotation.set(
        0.1 + (0.45 + 0.34 * pace) * pump * (weighted ? 0.65 : 1) + 0.23 * pace - 0.68 * reach - 0.3 * duck,
        0.12 * s,
        s * (0.16 + 0.26 * air + 0.055 * pace + 0.02 * breath),
        'ZXY',
      );
      elbow.rotation.set(-0.34 - 0.81 * pace - 0.48 * duck + 0.17 * pump - 0.34 * reach, -s * 0.1, -s * 0.08);
    }
    drape(time, 0.22 * moving + 0.78 * pace);
  }
  animate(0, 0);
  return { root, animate };
}

export const makeSmith = () => makeActor(false);
export const makeThief = () => makeActor(true);
