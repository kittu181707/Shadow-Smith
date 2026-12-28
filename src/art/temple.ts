import * as THREE from 'three';
import { surface } from './surfaces.js';

export type P = [number, number, number];
export type Profile = [number, number][];
const tau = Math.PI * 2;

// Faces share a metre-based projection across the coursed stone. Pick the
// dominant plane per face so even the deep reveals have texture coordinates.
export class Masonry {
  private xyz: number[] = [];
  private uv: number[] = [];
  private colors: number[] = [];
  private index: number[] = [];
  private rgb = new THREE.Color();

  face(color: number | ((p: P) => number), a: P, b: P, c: P, d?: P, flip = false) {
    const u = new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a));
    const v = new THREE.Vector3().fromArray(c).sub(new THREE.Vector3().fromArray(a));
    const n = u.cross(v);
    const x = Math.abs(n.x),
      y = Math.abs(n.y),
      z = Math.abs(n.z);
    const i = this.xyz.length / 3;

    for (const p of d ? [a, b, c, d] : [a, b, c]) {
      this.rgb.setHex(typeof color === 'number' ? color : color(p));
      this.xyz.push(...p);
      this.colors.push(this.rgb.r, this.rgb.g, this.rgb.b);
      this.uv.push(x > y && x > z ? p[2] : p[0], y > x && y > z ? p[2] : p[1]);
    }
    if (flip) {
      this.index.push(i, i + 2, i + 1);
      if (d) this.index.push(i, i + 3, i + 2);
    } else {
      this.index.push(i, i + 1, i + 2);
      if (d) this.index.push(i, i + 2, i + 3);
    }
  }

  // Sweep a moulding, including its return into the darker recess.
  sweep(
    color: number,
    profile: Profile,
    steps: number,
    point: (r: number, z: number, t: number) => P,
    reverse = false,
  ) {
    for (let i = 0; i < steps; i++) {
      const t = i / steps,
        end = (i + 1) / steps;
      for (let k = 1; k < profile.length; k++) {
        const [a, b] = profile[k - 1],
          [c, d] = profile[k];
        this.face(color, point(a, b, t), point(c, d, t), point(c, d, end), point(a, b, end), reverse);
      }
    }
  }

  // Octagonal shafts and capitals, with a square section on the buttresses.
  shaft(color: number, x: number, z: number, profile: Profile, sides = 8, depth = 1) {
    const scale = 1 / Math.cos(Math.PI / sides);
    this.sweep(
      color,
      profile,
      sides,
      (r, y, t) => {
        const a = t * tau + Math.PI / sides;
        return [x + Math.sin(a) * r * scale, y, z + Math.cos(a) * r * scale * depth];
      },
      true,
    );
  }

  block(color: number, x: number, y: number, z: number, w: number, h: number, d: number, lean = 0) {
    const p = (s: number, t: number, q: number): P => [
      x + (s * w) / 2 + (lean * t) / 2,
      y + (t * h) / 2,
      z + (q * d) / 2,
    ];
    for (const s of [-1, 1]) {
      this.face(color, p(-1, -1, s), p(1, -1, s), p(1, 1, s), p(-1, 1, s), s < 0);
      this.face(color, p(s, -1, 1), p(s, -1, -1), p(s, 1, -1), p(s, 1, 1), s < 0);
      this.face(color, p(-1, s, 1), p(1, s, 1), p(1, s, -1), p(-1, s, -1), s < 0);
    }
  }

  addTo(group: THREE.Group, material: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial, name: string) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.index);
    g.computeVertexNormals();
    material.vertexColors = true;
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    mesh.receiveShadow = mesh.castShadow = material instanceof THREE.MeshStandardMaterial;
    group.add(mesh);
  }
}

// Two compass arcs meet at a true cusp. The same construction is used for
// the great west door, lancet windows and the openings in the belfries.
function arch(r: number, t: number) {
  return [r * (2 * Math.cos((Math.PI * t) / 3) - 1), 2 * r * Math.sin((Math.PI * t) / 3)];
}

export type TempleStyle = {
  name: string;
  seed: number;
  /** Leaded glass, five rose petals and the glow behind the gate. */
  glass: number;
  rose: number[];
  glow: [number, number, number];
  banner: number;
  trim: number;
  masonry: number;
  carving: number;
  /** Tower roof heights: left, right. */
  spires: [number, number];
  /** How far the outer aisles have fallen in: left, right. */
  ruin: [number, number];
};
export const IRON_TEMPLE: TempleStyle = {
  name: 'Iron',
  seed: 711,
  glass: 0xe97539,
  rose: [0xffbc66, 0xd04722, 0xff8441, 0xe7652f, 0xae441e],
  glow: [0.91, 0.22, 0.04],
  banner: 0xa42222,
  trim: 0xca8856,
  masonry: 0xffffff,
  carving: 0xffffff,
  spires: [20.47, 19.3],
  ruin: [2.5, 1.3],
};

export function makeTemple(style: TempleStyle = IRON_TEMPLE) {
  const root = new THREE.Group();
  root.name = style.name + ' temple • West front';
  const wall = new Masonry(),
    cut = new Masonry(),
    metal = new Masonry(),
    velvet = new Masonry(),
    glass = new Masonry();
  const ash = 0xd6d2c8,
    pale = 0xfff4dd,
    soot = 0x787875,
    black = 0x241d20,
    brass = style.trim;
  let seed = style.seed;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const stone = () => [ash, 0xb3b0a5, 0xaca99e, 0xddd5c8, 0xc8beb2][Math.floor(random() * 5)];

  function lancet(x: number, base: number, spring: number, z: number, r: number, lit: boolean) {
    const frame: Profile = [
      [r, z + 0.01],
      [r, z + 0.18],
      [r + 0.07, z + 0.24],
      [r + 0.17, z + 0.14],
      [r + 0.17, z - 0.02],
    ];
    const pane = lit ? glass : cut;
    const tint = lit ? style.glass : black;
    pane.face(tint, [x - r, base, z], [x + r, base, z], [x + r, spring, z], [x - r, spring, z]);
    for (const s of [-1, 1]) {
      const arcPoint = (radius: number, h: number, t: number): P => {
        const [dx, dy] = arch(radius, t);
        return [x + s * dx, spring + dy, h];
      };
      cut.sweep(ash, frame, 4, arcPoint, s < 0);
      cut.sweep(ash, frame, 1, (w, h, t) => [x + s * w, base + t * (spring - base), h], s < 0);
      for (let i = 0; i < 4; i++)
        pane.face(tint, [x, spring, z], arcPoint(r, z, i / 4), arcPoint(r, z, (i + 1) / 4), undefined, s < 0);
    }
    metal.block(soot, x, (base + spring) / 2 + 0.78 * r, z + 0.043, 0.09, spring - base + 1.56 * r, 0.1);
    cut.block(ash, x, base, z, r * 2 + 0.55, 0.18, 0.65);
    metal.block(soot, x, spring - 0.2, z + 0.07, r * 2, 0.08, 0.1);
  }

  // The gate sits behind four stepped reveals. Stone joints and chipped
  // voussoirs interrupt the continuous outer drip mould.
  const spring = 4.15;
  for (const s of [-1, 1]) {
    const arcPoint = (radius: number, z: number, t: number): P => {
      const [dx, dy] = arch(radius, t);
      return [s * dx, spring + dy, z];
    };
    const portal: Profile = [
      [2.48, -2.55],
      [2.48, -0.4],
      [2.6, -0.28],
      [2.6, 0],
      [2.81, 0.2],
      [2.81, 0.46],
      [3.05, 0.62],
      [3.05, 0.84],
      [3.32, 1],
      [3.32, 1.25],
      [3.52, 1.37],
      [3.52, 1.55],
      [4.19, 1.55],
      [4.25, 1.75],
      [4.4, 1.75],
      [4.5, 1.6],
      [4.5, -0.1],
    ];
    cut.sweep(ash, portal, 10, arcPoint, s < 0);
    cut.sweep(ash, portal, 1, (r, z, t) => [s * r, t * spring, z], s < 0);
    for (let i = 0; i < 10; i++) {
      if (s === 1 && i === 4) continue;
      const front = 1.65 + 0.08 * random();
      const r = 3.54 + 0.045 * random();
      cut.sweep(
        stone(),
        [
          [r, 1.53],
          [r, front],
          [4.16, front],
          [4.16, 1.53],
        ],
        1,
        (w, h, t) => arcPoint(w, h, (i + 0.025 + t * 0.95) / 10),
        s < 0,
      );
    }
    // Fill behind the arch up to the steep roofline.
    for (let i = 0; i < 10; i++) {
      const a = arcPoint(4.48, -0.06, i / 10),
        b = arcPoint(4.48, -0.06, (i + 1) / 10);
      const roof = (p: P): P => [p[0], 17.2 - Math.abs(p[0]) * 0.89, -0.06];
      wall.face(ash, b, a, roof(a), roof(b), s < 0);
    }
    wall.block(ash, s * 5.03, 6.6, -2.3, 1.12, 13.2, 4.45);
    for (let i = 0; i < 3; i++) {
      const x = s * (2.71 + 0.27 * i),
        z = 0.48 + 0.405 * i;
      cut.shaft(stone(), x, z, [
        [0.24, 0],
        [0.24, 0.51],
        [0.16, 0.64],
        [0.16, 0.81],
        [0.125, 0.86],
        [0.125, 3.63],
        [0.19, 3.79],
        [0.23, 4.03],
        [0.23, 4.15],
      ]);
    }
    cut.block(ash, s * 3.87, 4.08, 1.08, 1.45, 0.23, 1.72);
    cut.block(soot, s * 3.85, 0.38, 1, 1.55, 0.76, 1.8);
    for (let j = 0; j < 6; j++) {
      cut.block(stone(), s * 3.86, 1.055 + 0.525 * j, 1.53, 0.64, 0.503, 0.23 + 0.09 * random());
    }
    // Upper roof, lead flashing, carved stone coping and broken ridge.
    cut.sweep(
      ash,
      [
        [0, -5],
        [0, 0.31],
        [0.17, 0.51],
        [0.37, 0.51],
        [0.42, -5],
      ],
      1,
      (r, z, t) => [s * 5.4 * t, 17.2 - 4.806 * t + r, z],
      s > 0,
    );
    for (let i = 1; i < 9; i++) {
      if (random() < 0.28) continue;
      const h = 0.2 + 0.5 * random();
      cut.block(stone(), s * i * 0.57, 17.43 - 0.507 * i + h / 2, 0.2, 0.22, h, 0.36, s * 0.13);
    }
  }

  // A barred, furnace-lit nave. Framing reaches into a deep shadowed tunnel.
  wall.block(black, 0, 5, -2.76, 9, 10, 0.45);
  // The low bank of hot coals fades into soot overhead. Varying the glow
  // across the reveal gives the bars a readable silhouette without a light.
  const hearth = ([x, y]: P) => {
    const air = 0.12 * Math.sin(8 * x) + 0.08 * Math.cos(5 * y + 3 * x);
    const f = Math.exp(-0.23 * x * x - 0.28 * (y - 0.75 + air) ** 2);
    return new THREE.Color(0.004 + style.glow[0] * f, 0.002 + style.glow[1] * (0.4 * f + 0.6 * f * f), 0.002 + style.glow[2] * (0.4 * f + 0.6 * f * f)).getHex();
  };
  for (let i = -6; i < 6; i++)
    for (let j = 0; j < 10; j++) {
      const x = i * 0.42,
        y = j * 0.52;
      glass.face(
        hearth,
        [x, y, -2.51],
        [x + 0.42, y, -2.51],
        [x + 0.42, y + 0.52, -2.51],
        [x, y + 0.52, -2.51],
      );
    }
  for (const s of [-1, 1]) {
    for (const y of [1.39, 3.61]) {
      metal.block(0xa98c73, s * 1.19, y, -0.59, 0.13, 1.13, 0.08, 2.38 * s);
    }
  }
  for (let i = -7; i <= 7; i++) {
    const x = i * 0.34,
      h = spring + Math.sqrt(4 * 2.48 ** 2 - (Math.abs(x) + 2.48) ** 2);
    metal.block(0x968474, x, h * 0.5, -0.75, 0.103, h, 0.18);
    metal.shaft(
      brass,
      x,
      -0.75,
      [
        [0.013, 0.25],
        [0.125, 0.72],
        [0.075, 0.89],
      ],
      4,
    );
  }
  for (let i = 0; i < 6; i++) {
    const y = 0.83 + i * 1.11,
      half = Math.sqrt(4 * 2.48 ** 2 - Math.max(0, y - spring) ** 2) - 2.48;
    metal.block(0xa49787, 0, y, -0.67, half * 2, 0.134, 0.18);
    for (let j = -Math.floor(half / 0.68); j <= Math.floor(half / 0.68); j++) {
      metal.block(brass, 0.68 * j, y, -0.55, 0.08, 0.081, 0.09);
    }
  }
  for (let i = 0; i < 3; i++)
    cut.block(stone(), 0, 0.085 + 0.17 * i, 0.9 - 0.34 * i, 5.75 - 0.32 * i, 0.17, 2.61 - 0.68 * i);

  // Rose window, radial mullions and ten inset cusped petals in aged metal.
  const roseY = 13.61;
  function ring(batch: Masonry, color: number, x: number, y: number, profile: Profile, n: number) {
    batch.sweep(color, profile, n, (r, z, t) => [x + Math.cos(t * tau) * r, y + Math.sin(t * tau) * r, z]);
  }
  ring(
    cut,
    pale,
    0,
    roseY,
    [
      [1.64, 0],
      [1.64, 0.32],
      [1.74, 0.41],
      [1.88, 0.33],
      [1.95, 0.45],
      [2.12, 0.35],
      [2.12, -0.14],
    ],
    28,
  );
  ring(
    metal,
    brass,
    0,
    roseY,
    [
      [0.32, 0.1],
      [0.32, 0.28],
      [0.49, 0.28],
      [0.54, 0.09],
    ],
    12,
  );
  for (let j = 0; j < 10; j++) {
    const a = (tau * j) / 10;
    const p = (x: number, y: number, z: number): P => [
      x * Math.cos(a) - y * Math.sin(a),
      roseY + x * Math.sin(a) + y * Math.cos(a),
      z,
    ];
    const tint = style.rose[j % 5];
    for (let k = 0; k < 3; k++) {
      const b = (k * tau) / 30,
        c = ((k + 1) * tau) / 30;
      glass.face(
        tint,
        p(0, 0, 0.035),
        p(Math.cos(b) * 1.7, Math.sin(b) * 1.7, 0.035),
        p(Math.cos(c) * 1.7, Math.sin(c) * 1.7, 0.035),
      );
    }
    metal.face(ash, p(0.4, -0.048, 0.15), p(1.68, -0.048, 0.15), p(1.68, 0.048, 0.15), p(0.4, 0.048, 0.15));
    const [x, y] = p(1.15, 0.372, 0);
    ring(
      metal,
      ash,
      x,
      y,
      [
        [0.292, 0.07],
        [0.292, 0.153],
        [0.38, 0.153],
      ],
      10,
    );
  }
  function pinnacle(x: number, y: number, z: number, r: number, h: number) {
    cut.shaft(
      ash,
      x,
      z,
      [
        [r, y - 0.24],
        [r, y],
        [r * 0.78, y + 0.17],
        [r * 0.78, y + h * 0.29],
        [r * 0.94, y + h * 0.31],
        [0.04, y + h],
      ],
      4,
    );
    metal.shaft(
      brass,
      x,
      z,
      [
        [0.05, y + h - 0.2],
        [0.09, y + h],
        [0.01, y + h + 0.44],
      ],
      4,
    );
  }
  pinnacle(0, 17.34, 0.11, 0.28, 1.78);

  for (const s of [-1, 1]) {
    const tower = s * 6.28;
    wall.block(ash, tower, 7, -0.59, 3.68, 14, 5.56);
    // Belfry corbels, paired windows, steep slate roof and needle-like finials.
    for (const y of [1.13, 8.87, 13.63]) {
      cut.shaft(
        stone(),
        tower,
        -0.59,
        [
          [1.79, y - 0.36],
          [2, y - 0.12],
          [2, y + 0.05],
          [2.08, y + 0.12],
          [2.08, y + 0.25],
          [1.78, y + 0.25],
        ],
        4,
        1.49,
      );
    }
    cut.shaft(
      soot,
      tower,
      -0.59,
      [
        [1.95, 13.87],
        [1.49, 14.6],
        [0.105, s < 0 ? style.spires[0] : style.spires[1]],
      ],
      8,
    );
    for (const q of [-1, 1]) {
      lancet(tower + q * 0.57, 9.6, 11.99, 2.219, 0.412, q === s);
      for (const f of [-1, 1]) {
        const x = tower + q * 1.42,
          z = -0.59 + f * 2.46;
        pinnacle(x, 13.93, z, 0.39, s > 0 && f > 0 && q > 0 ? 1 : 3.02);
      }
      const x = tower + q * 1.4;
      cut.shaft(
        stone(),
        x,
        2.14,
        [
          [0.59, 0],
          [0.59, 1.39],
          [0.49, 1.64],
          [0.49, 4.14],
          [0.4, 4.43],
          [0.4, 7.7],
          [0.33, 8.02],
          [0.33, 12.28],
          [0.07, 13.04],
        ],
        4,
        2.68,
      );
      for (const y of [1.38, 4.11, 7.71]) cut.block(ash, x, y, 2.94, 1.19 - y * 0.04, 0.15, 1.79 - y * 0.09);
    }
    // A collapsed outer aisle on the right leaves a jagged silhouette.
    wall.block(0xb7b0a2, 10.45 * s, 3.8, -1.64, 4.96, 7.6, 3.16);
    for (let i = 0; i < 7; i++) {
      const h = (s < 0 ? style.ruin[0] : style.ruin[1]) * (1 - i / 7) + random() * 0.86;
      wall.block(stone(), s * (8.39 + i * 0.69), 7.56 + h * 0.5, -1.64, 0.704, h, 3.12);
    }
    for (const q of [-1, 1]) lancet(s * (10.14 + q * 0.76), 1.5, 5.62, -0.029, 0.52, q === 1 && s < 0);
    cut.shaft(
      ash,
      12.17 * s,
      0.32,
      [
        [0.82, 0],
        [0.82, 2.1],
        [0.66, 2.62],
        [0.66, 6.93],
        [0.57, 7.3],
        [0.57, 8.31],
      ],
      4,
      1.97,
    );
    pinnacle(12.17 * s, 8.19, 0.32, 0.63, s < 0 ? 4.28 : 2);

    // Pleats remain tight at the bronze rail, loosening into shredded tails.
    metal.block(brass, tower, 8.44, 2.6, 2.4, 0.075, 0.1);
    const cloth = (i: number, j: number): P => {
      const u = i / 23,
        t = j / 5;
      const wear = ((i * 37 + i * i * 11 + (s + 1) * 3) % 29) / 29;
      const hem = (s > 0 ? 4.63 : 4.12) + 0.91 * Math.sin(Math.PI * u) + wear * (s > 0 ? 0.81 : 1.67);
      return [
        tower + (u - 0.5) * 1.71 + 0.21 * Math.sin(3 * t) * s * t,
        8.43 - t * hem - 0.095 * Math.sin(Math.PI * u),
        2.61 + 0.103 * Math.cos(26 * u + 2 * t) + 0.15 * Math.sin(9 * u + 4 * t) * t + 0.12 * t,
      ];
    };
    for (let i = 0; i < 23; i++)
      for (let j = 0; j < 5; j++) {
        if ((i === 6 || i === 16 || i === 18) && j === 4) continue;
        const edge = i === 1 || i === 21;
        velvet.face(
          edge ? 0xc19159 : style.banner,
          cloth(i, j + 1),
          cloth(i + 1, j + 1),
          cloth(i + 1, j),
          cloth(i, j),
        );
      }

    // Lit slits at shoulder height frame the altar at close range.
    lancet(tower, 0.72, 2.26, 2.208, 0.4, true);
    for (let i = 0; i < 8; i++) {
      const w = 0.23 + random() * 0.68;
      cut.block(
        stone(),
        s * (4.6 + random() * 7.63),
        w * 0.15,
        1.83 + random() * 1.57,
        w,
        w * 0.61,
        w * 0.81,
        random() * 0.44 - 0.22,
      );
    }
  }

  const clothMaterial = surface('cloth', 0xffffff, 0.9);
  clothMaterial.side = THREE.DoubleSide;
  const fire = new THREE.MeshBasicMaterial();
  wall.addTo(root, surface('wall', style.masonry, 0.32), 'Coursed masonry');
  cut.addTo(root, surface('rock', style.carving, 0.55), 'Carved limestone');
  metal.addTo(root, surface('iron', 0xffffff, 0.66), 'Portcullis and tracery');
  velvet.addTo(root, clothMaterial, 'Riven standards');
  glass.addTo(root, fire, 'Furnace and leaded glass');

  let previous = 0,
    heat = 0;
  return {
    root,
    animate(time: number, awake: boolean, power = 1) {
      const dt = THREE.MathUtils.clamp(time - previous, 0, 0.1);
      previous = time;
      heat = THREE.MathUtils.damp(heat, awake ? 1 : 0, 5, dt);
      const flicker = 1 + 0.091 * Math.sin(5.7 * time) + 0.046 * Math.sin(13.3 * time);
      fire.color.setScalar((1.5 + 2.2 * heat) * flicker * power);
    },
  };
}
