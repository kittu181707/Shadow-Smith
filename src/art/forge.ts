import * as T from 'three';
import { surface } from './surfaces.js';

type Finish = 'wall' | 'rock' | 'wood' | 'iron' | 'roof' | 'lit';
type Batch = { position: number[]; normal: number[]; uv: number[]; color: number[]; indices: number[] };
type Point = [number, number];
const oak = 0xbaa18b,
  char = 0x6f5b4c,
  iron = 0x888074,
  ashlar = 0xe2daca,
  lintel = 0xb7ab99;
const gable = -1.35,
  hearth = 2.13;

// Use one vertex buffer per finish, keeping the grain aligned along each
// timber even on diagonal braces. The UV coordinates are in metres.
export class Joinery {
  private readonly batches = new Map<Finish, Batch>();
  private seed = 131;
  random(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
  add(kind: Finish, tint: number, geo: T.BufferGeometry, x: number, y: number, z: number, roll = 0, yaw = 0) {
    const batch: Batch = this.batches.get(kind) ?? {
      position: [],
      normal: [],
      uv: [],
      color: [],
      indices: [],
    };
    this.batches.set(kind, batch);
    const base = batch.position.length / 3;
    const p = geo.getAttribute('position'),
      n = geo.getAttribute('normal');
    const col = new T.Color(tint);
    const colors = geo.getAttribute('color');
    const u0 = this.random(),
      v0 = this.random();
    const light = kind === 'lit' ? 1 : 0.72 + 0.28 * this.random();
    const rot = new T.Euler(0, yaw, roll, 'YXZ');
    const v = new T.Vector3(),
      dir = new T.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      dir.fromBufferAttribute(n, i);
      const nx = Math.abs(dir.x),
        ny = Math.abs(dir.y),
        nz = Math.abs(dir.z);
      if (kind === 'wood' && nx < 0.5) batch.uv.push((ny > nz ? v.z : v.y) + u0, v.x + v0);
      else if (kind === 'roof' && ny > 0.5) batch.uv.push(v.z + u0, v.x * Math.sign(roll) + v0);
      else if (nx > ny && nx > nz) batch.uv.push(v.z + u0, v.y + v0);
      else if (ny > nz) batch.uv.push(v.x + u0, v.z + v0);
      else batch.uv.push(v.x + u0, v.y + v0);
      v.applyEuler(rot);
      dir.applyEuler(rot);
      batch.position.push(x + v.x, y + v.y, z + v.z);
      batch.normal.push(dir.x, dir.y, dir.z);
      const ao =
        kind === 'lit' ? 1 : T.MathUtils.clamp(0.5 + 0.65 * (y + v.y), 0.4, 1) * (0.84 + 0.16 * dir.y);
      if (colors) col.fromBufferAttribute(colors, i);
      batch.color.push(col.r * light * ao, col.g * light * ao, col.b * light * ao);
    }
    if (geo.index) {
      for (let i = 0; i < geo.index.count; i++) batch.indices.push(base + geo.index.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) batch.indices.push(base + i);
    }
    geo.dispose();
  }
  box(
    kind: Finish,
    tint: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    roll = 0,
    yaw = 0,
  ) {
    this.add(kind, tint, new T.BoxGeometry(w, h, d), x, y, z, roll, yaw);
  }
  cut(
    kind: Finish,
    tint: number,
    x: number,
    y: number,
    z: number,
    outline: Point[],
    depth: number,
    bevel = 0,
  ) {
    const path = new T.Shape(outline.map(([u, v]) => new T.Vector2(u, v)));
    this.add(
      kind,
      tint,
      new T.ExtrudeGeometry(path, {
        depth,
        bevelEnabled: bevel > 0,
        bevelSegments: 1,
        bevelSize: bevel,
        bevelThickness: bevel,
      }),
      x,
      y,
      z,
    );
  }
  finish() {
    const group = new T.Group();
    group.name = 'The old smithy';
    const repeats = { wood: 0.58, iron: 0.95, rock: 0.65, wall: 0.5, roof: 0.17 };
    for (const [kind, b] of this.batches) {
      const geo = new T.BufferGeometry();
      for (const key of ['position', 'normal', 'uv', 'color'] as const)
        geo.setAttribute(key, new T.Float32BufferAttribute(b[key], key === 'uv' ? 2 : 3));
      geo.setIndex(b.indices);
      const mat =
        kind === 'lit'
          ? new T.MeshBasicMaterial({ color: new T.Color(1.7, 1.45, 1.2) })
          : surface(kind, 0xffffff, repeats[kind]);
      mat.vertexColors = true;
      const mesh = new T.Mesh(geo, mat);
      mesh.name = 'Smithy • ' + kind;
      mesh.castShadow = mesh.receiveShadow = kind !== 'lit';
      group.add(mesh);
    }
    return group;
  }
}

// Leaded glass, deep sills and separate casements. Panes facing the fire
// are brighter below the transom and darker up by the smoky rafters.
function casement(w: Joinery, x: number, y: number, z: number, yaw = 0) {
  function part(
    kind: Finish,
    col: number,
    dx: number,
    dy: number,
    dz: number,
    a: number,
    b: number,
    c: number,
    roll = 0,
    localYaw = 0,
  ) {
    w.box(
      kind,
      col,
      x + dx * Math.cos(yaw) + dz * Math.sin(yaw),
      y + dy,
      z + dz * Math.cos(yaw) - dx * Math.sin(yaw),
      a,
      b,
      c,
      roll,
      yaw + localYaw,
    );
  }
  part('wood', char, 0, 0, 0.047, 1.09, 1.39, 0.13);
  for (const sign of [-1, 1]) {
    part('wood', oak, sign * 0.493, 0, 0.128, 1.37, 0.08, 0.1, Math.PI / 2);
    part('wood', oak, 0, sign * 0.65, 0.137, 1.15, 0.095, 0.13);
  }
  for (let row = -2; row <= 2; row++) {
    for (const sign of [-1, 1]) {
      const col = [0xd17225, 0xf59c41, 0xffb85c, 0xea8b34, 0xc06b27][row + 2];
      part('lit', col, 0.216 * sign, row * 0.235, 0.123, 0.389, 0.226, 0.03);
    }
  }
  part('wood', char, 0, 0, 0.158, 1.2, 0.055, 0.062, Math.PI / 2);
  for (const sign of [-1, 1]) {
    part('iron', iron, 0.213 * sign, 0, 0.145, 0.018, 1.16, 0.016);
    part('iron', iron, 0, 0.35 * sign, 0.15, 0.855, 0.023, 0.025);
  }
  part('rock', ashlar, 0, -0.734, 0.123, 1.28, 0.105, 0.35);
  for (const sign of [-1, 1])
    part('wood', char, 0.385 * sign, -0.882, 0.124, 0.29, 0.087, 0.1, -0.98, Math.PI / 2);
}

function house(w: Joinery) {
  const x = gable;
  w.cut(
    'wall',
    ashlar,
    x,
    0,
    -2.55,
    [
      [-2.45, 0],
      [2.45, 0],
      [2.45, 3.46],
      [0, 6.4],
      [-2.45, 3.46],
    ],
    5.1,
  );
  w.box('wall', lintel, x, 0.386, 0, 5.05, 0.772, 5.27);
  // Jettied loft borne on projecting joists. Each gable has a king post
  // over the window, braces to the principal rafters and a pegged tie.
  for (const s of [-1, 1]) {
    w.cut(
      'wall',
      0xf4ebd6,
      x,
      0,
      s > 0 ? 2.55 : -2.82,
      [
        [-2.45, 2.99],
        [2.45, 2.99],
        [2.45, 3.46],
        [0, 6.4],
        [-2.45, 3.46],
      ],
      0.27,
    );
    for (let i = -4; i <= 4; i++) w.box('wood', oak, x + i * 0.552, 2.9, s * 2.703, 0.152, 0.224, 0.696);
    w.box('wood', char, x, 2.775, s * 2.58, 5.05, 0.158, 0.205);
    w.box('wood', oak, x, 3.1, s * 2.835, 5.26, 0.22, 0.228);
    w.box('wood', char, x, 3.244, s * 2.847, 5.34, 0.064, 0.254);
    for (const t of [-1, 1]) {
      w.box('wood', oak, x + t * 1.243, 4.839, s * 2.83, 3.974, 0.184, 0.228, -t * 0.875);
      w.box('wood', oak, x + t * 0.671, 4.345, s * 2.843, 2.21, 0.153, 0.185, Math.PI / 2);
      w.box('wood', oak, x + t * 1.224, 3.812, s * 2.831, 1.45, 0.137, 0.157, t * 0.876);
      for (const dx of [0.767, 2.378]) {
        w.box('wood', oak, x + t * dx, 1.684, s * 2.587, 2.45, 0.188, 0.224, Math.PI / 2);
        w.box('rock', lintel, x + t * dx, 0.297, s * 2.583, 0.287, 0.594, 0.312);
        w.box('wood', char, x + t * dx, 2.518, s * 2.595, 0.238, 0.28, 0.277);
      }
    }
    w.box('wood', char, x, 5.08, s * 2.85, 2.25, 0.141, 0.208);
    w.box('wood', oak, x, 5.74, s * 2.839, 1.25, 0.14, 0.181, Math.PI / 2);
    casement(w, x, 4.194, s * 2.82, s > 0 ? 0 : Math.PI);
    for (const side of [-1, 1]) casement(w, x + 1.566 * side, 1.673, s * 2.55, s > 0 ? 0 : Math.PI);
  }
  for (const z of [-2.45, 0, 2.45]) w.box('wood', oak, -3.795, 1.996, z, 2.65, 0.205, 0.19, Math.PI / 2);
  for (const z of [-1.22, 1.22]) casement(w, -3.8, 1.68, z, -Math.PI / 2);
  w.box('wood', oak, -3.805, 2.88, 0, 5.23, 0.198, 0.217, 0, Math.PI / 2);

  w.box('wood', char, x, 1.29, 2.617, 1.415, 2.41, 0.158);
  for (let i = -3; i <= 3; i++)
    w.box('wood', oak, x + i * 0.172, 1.252, 2.704, 2.127, 0.167, 0.084, Math.PI / 2);
  w.box('wood', oak, x, 2.417, 2.713, 1.54, 0.202, 0.195);
  for (const y of [0.512, 1.942]) {
    w.box('iron', iron, x - 0.232, y, 2.757, 0.968, 0.075, 0.038);
    w.box('iron', iron, x + 0.218, y, 2.765, 0.117, 0.117, 0.03, Math.PI / 4);
    w.box('iron', iron, x - 0.641, y, 2.765, 0.086, 0.253, 0.085);
    for (let i = 0; i < 4; i++)
      w.box('iron', 0xe1d2bf, x - 0.568 + i * 0.213, y, 2.787, 0.028, 0.028, 0.026, Math.PI / 4);
  }
  w.box('iron', iron, x + 0.428, 1.225, 2.774, 0.105, 0.203, 0.036);
  w.add('iron', 0xd5baa1, new T.TorusGeometry(0.08, 0.013, 5, 12), x + 0.428, 1.169, 2.806);
  w.box('rock', ashlar, x, 0.133, 2.864, 1.785, 0.262, 0.64);
  w.box('rock', lintel, x, 0.058, 3.287, 1.986, 0.116, 0.472);
}

function slates(w: Joinery, x: number, y: number, z: number, width: number, length: number, angle: number) {
  w.box('wood', char, x, y, z, width, 0.159, length, angle);
  const position = (d: number, h: number) => [
    x + Math.cos(angle) * d - Math.sin(angle) * h,
    y + Math.sin(angle) * d + Math.cos(angle) * h,
  ];
  // A continuous scanned tiled surface, a projecting drip edge, and exposed
  // rafter tails below the overhang.
  const [cx, cy] = position(0, 0.136);
  w.box('roof', 0x99aec9, cx, cy, z, width + 0.145, 0.112, length + 0.172, angle);
  const [ex, ey] = position(-Math.sign(angle) * (width / 2 - 0.26), -0.092);
  for (let i = -5; i <= 5; i++) w.box('wood', oak, ex, ey, z + (i * length) / 11, 0.609, 0.177, 0.126, angle);
  for (const side of [-1, 1]) {
    for (const [h, depth, col] of [
      [-0.056, 0.239, oak],
      [0.072, 0.06, char],
    ]) {
      const [a, b] = position(0, h);
      w.box('wood', col, a, b, z + side * (length / 2 + 0.015), width + 0.062, depth, 0.14, angle);
    }
  }
}

function workshop(w: Joinery) {
  for (const s of [-1, 1]) slates(w, gable + s * 1.421, 4.877, 0, 4.451, 6.358, -s * 0.876);
  w.box('rock', 0x948d86, gable, 6.761, 0, 0.313, 0.213, 6.591);
  w.box('wall', lintel, 2.365, 1.52, -0.67, 2.56, 3.04, 3.757);
  w.cut(
    'wall',
    ashlar,
    0,
    0,
    -2.548,
    [
      [1.1, 3],
      [3.645, 3],
      [3.645, 3.135],
      [1.1, 4.067],
    ],
    3.755,
  );
  casement(w, 3.652, 1.68, -0.68, Math.PI / 2);
  for (const z of [-2.46, 1.145, 3.268]) {
    w.box('wood', oak, 3.643, 1.681, z, 2.734, 0.225, 0.238, Math.PI / 2);
    w.box('rock', lintel, 3.643, 0.262, z, 0.389, 0.524, 0.392);
    w.box('iron', iron, 3.643, 0.627, z, 0.261, 0.098, 0.257);
    for (const s of [-1, 1]) {
      if ((z < -1 && s > 0) || (z > 3 && s < 0)) continue;
      w.box('wood', oak, 3.643, 2.518, z - s * 0.335, 0.986, 0.141, 0.163, s * 0.82, Math.PI / 2);
    }
  }
  w.box('wood', oak, 3.65, 2.888, 0.386, 6.526, 0.266, 0.247, 0, Math.PI / 2);
  w.box('wood', oak, 2.31, 3.372, 3.272, 3.556, 0.217, 0.21, -0.35);
  slates(w, 2.37, 3.565, 0.311, 3.745, 6.801, -0.35);
}

function firebox(w: Joinery) {
  const x = hearth;
  // Sooted flue, neck and projecting courses below the open cap.
  w.box('wall', lintel, x, 4.851, 2.45, 1.014, 3.977, 1.08);
  for (const [y, a, b] of [
    [4.16, 1.176, 0.178],
    [6.556, 1.104, 0.106],
    [6.691, 1.202, 0.137],
    [6.86, 1.36, 0.167],
  ]) {
    w.box('rock', lintel, x, y, 2.45, a, b, a + 0.056);
  }
  w.box('iron', 0x28211d, x, 6.946, 2.45, 0.924, 0.022, 0.925);
  for (const s of [-1, 1]) {
    w.box('rock', lintel, x + 0.508 * s, 7.012, 2.45, 0.181, 0.16, 1.196);
    w.box('rock', ashlar, x, 7.012, 2.45 + s * 0.512, 0.827, 0.177, 0.175);
  }
  // The front is open. The inner walls extend back from the dressed
  // voussoirs to the firebrick liner, so the vault has visible depth.
  w.cut(
    'wall',
    0x9b8877,
    x,
    0,
    1.176,
    [
      [-1.166, 0],
      [1.166, 0],
      [1.166, 1.998],
      [0.563, 3.233],
      [-0.563, 3.233],
      [-1.166, 1.998],
    ],
    1.75,
  );
  const hood: Point[] = [
    [-1.166, 1.41],
    [-1.166, 1.998],
    [-0.563, 3.233],
    [0.563, 3.233],
    [1.166, 1.998],
    [1.166, 1.41],
  ];
  for (let i = 0; i <= 12; i++) {
    const angle = (Math.PI * i) / 12;
    hood.push([0.817 * Math.cos(angle), 1.38 + 0.817 * Math.sin(angle)]);
  }
  w.cut('wall', lintel, x, 0, 2.909, hood, 0.37);
  for (const side of [-1, 1]) {
    w.box('wall', lintel, x + side * 0.99, 0.709, 3.089, 0.347, 1.421, 0.361);
    for (let i = 0; i < 5; i++) {
      w.box(
        'rock',
        ashlar,
        x + side * 0.994,
        0.136 + i * 0.277,
        3.312,
        0.369,
        0.267,
        0.354 + 0.066 * w.random(),
      );
    }
  }
  for (let i = 0; i < 13; i++) {
    const wedge: Point[] = [];
    for (const [r, s] of [
      [0.778, 0],
      [i === 6 ? 1.231 : 1.116, 0],
      [i === 6 ? 1.231 : 1.116, 1],
      [0.778, 1],
    ]) {
      const a = (Math.PI * (i + 0.052 + s * 0.896)) / 13;
      wedge.push([r * Math.cos(a), 1.38 + r * Math.sin(a)]);
    }
    w.cut('rock', ashlar, x, 0, 3.201, wedge, i === 6 ? 0.401 : 0.286 + 0.061 * w.random(), 0.009);
  }
  w.box('wall', lintel, x, 0.31, 3.291, 2.218, 0.62, 0.861);
  w.box('rock', ashlar, x, 0.701, 3.37, 2.417, 0.187, 1.06);
  w.box('iron', 0x433633, x, 0.686, 3.908, 2.203, 0.04, 0.026);
  // Broken bars of luminous coals with dark clinker and a heated billet.
  const liner = new T.PlaneGeometry(1.65, 1.417, 12, 7);
  const uv = liner.getAttribute('uv');
  const radiance: number[] = [];
  const soot = new T.Color(0x1a0c08),
    glow = new T.Color(0xff6708);
  for (let i = 0; i < uv.count; i++) {
    const strength = (1 - Math.abs(uv.getX(i) - 0.5) * 1.61) * Math.pow(1 - uv.getY(i), 3.4);
    const c = soot.clone().lerp(glow, strength * (0.89 + 0.11 * w.random()));
    radiance.push(c.r, c.g, c.b);
  }
  liner.setAttribute('color', new T.Float32BufferAttribute(radiance, 3));
  w.add('lit', 0xffffff, liner, x, 1.506, 2.941);
  w.box('lit', 0xff5106, x, 0.826, 3.344, 1.381, 0.066, 0.629);
  for (let i = -6; i <= 6; i++) {
    for (let j = 0; j < 4; j++) {
      const r = w.random();
      const col = j === 3 || r < 0.27 ? 0x352928 : r < 0.61 ? 0xed4706 : 0xffb035;
      w.add(
        col === 0x352928 ? 'rock' : 'lit',
        col,
        new T.IcosahedronGeometry(0.096).scale(0.87, 0.67 + r * 0.77, 1.213),
        x + 0.108 * i + w.random() * 0.049,
        0.867 + 0.067 * r + (0.089 - 0.0024 * i * i) * (j === 1 ? 1 : 0),
        3.089 + 0.182 * j + 0.055 * w.random(),
        5 * r,
      );
    }
  }
  for (const dx of [-0.55, -0.24, 0.24, 0.55]) w.box('iron', iron, x + dx, 0.934, 3.737, 0.035, 0.283, 0.055);
  w.box('iron', iron, x, 0.918, 3.727, 1.347, 0.038, 0.036);
  w.box('iron', 0xa24423, x - 0.18, 0.947, 3.829, 0.067, 0.046, 0.933, 0.021, 0.956);
  w.box('lit', 0xffb332, x - 0.628, 0.954, 3.514, 0.071, 0.048, 0.211, 0.021, 0.956);
}

function tools(w: Joinery) {
  // London pattern anvil on a banded oak block with a worn steel face.
  const x = 0.288,
    z = 3.579;
  w.add('wood', oak, new T.CylinderGeometry(0.273, 0.327, 0.642, 12), x, 0.321, z);
  for (const y of [0.162, 0.546]) {
    const radius = 0.339 - 0.082 * y;
    w.add('iron', iron, new T.CylinderGeometry(radius - 0.003, radius, 0.065, 12), x, y, z);
  }
  w.cut(
    'iron',
    iron,
    x,
    0.65,
    z - 0.105,
    [
      [-0.238, 0],
      [0.205, 0],
      [0.205, 0.045],
      [0.128, 0.082],
      [0.092, 0.164],
      [0.138, 0.214],
      [0.303, 0.277],
      [0.303, 0.353],
      [-0.26, 0.353],
      [-0.26, 0.268],
      [-0.139, 0.208],
      [-0.107, 0.154],
      [-0.149, 0.074],
      [-0.238, 0.043],
    ],
    0.21,
    0.009,
  );
  w.add('iron', 0xc0b9b1, new T.CylinderGeometry(0.013, 0.098, 0.368, 10), x - 0.444, 0.925, z, Math.PI / 2);
  w.box('iron', 0xe3dcd5, x + 0.02, 1.022, z, 0.595, 0.023, 0.234);
  w.box('wood', oak, x + 0.106, 1.079, z + 0.175, 0.042, 0.043, 0.54, 0, 0.397);
  w.box('iron', iron, x + 0.037, 1.089, z - 0.019, 0.237, 0.107, 0.1, 0, 0.397);
  // Wall rack of swage hammers and crossed tongs.
  for (const sign of [-1, 1]) {
    w.box('wood', char, x + 0.598 * sign, 0.834, 2.944, 1.7, 0.078, 0.081, Math.PI / 2);
    w.box('iron', iron, x + 0.598 * sign, 0.652, 2.834, 0.068, 0.074, 0.329);
  }
  w.box('wood', char, x, 1.674, 2.944, 1.336, 0.098, 0.089);
  for (const dx of [-0.376, -0.101]) {
    w.box('wood', oak, x + dx, 1.451, 3.033, 0.596, 0.046, 0.052, Math.PI / 2);
    w.box('iron', iron, x + dx, 1.741, 3.019, 0.247, 0.117, 0.112);
  }
  for (const dx of [0.163, 0.356]) {
    for (const s of [-1, 1])
      w.box(
        'iron',
        iron,
        x + dx + s * 0.019,
        1.47,
        3.037 + s * 0.018,
        0.677,
        0.024,
        0.031,
        Math.PI / 2 - s * 0.145,
      );
  }
  // Raised splitting bench and a stack of firewood by the door.
  for (const dx of [-3.76, -2.434]) w.box('wood', char, dx, 0.539, 3.132, 0.109, 1.078, 0.103);
  w.box('wood', oak, -3.096, 0.143, 3.07, 1.422, 0.119, 0.632);
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i < 6 - (row % 2); i++) {
      const length = 0.597 + 0.171 * w.random();
      w.add(
        'wood',
        0xe9ccab,
        new T.CylinderGeometry(0.103, 0.112, length, 15).rotateX(Math.PI / 2),
        -3.641 + 0.217 * i + 0.109 * (row % 2),
        0.309 + 0.185 * row,
        3.038 + 0.042 * w.random(),
        w.random() * 3,
      );
    }
  }
}

/** Ground pivot, facade toward local +Z. Hearth opening at (2.13,1.25,3.46). */
export function makeForge(): T.Group {
  const w = new Joinery();
  house(w);
  workshop(w);
  firebox(w);
  tools(w);
  return w.finish();
}
