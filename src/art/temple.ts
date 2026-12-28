import * as THREE from 'three';

type Point = [number, number];

const basalt = 0x323451;
const iron = 0x515875;
const steel = 0x727d99;
const shadow = 0x18192e;
const gold = 0xf2ab53;
const bronze = 0xad663b;

// Combine the plates, masonry and individual links into one draw per moving part.
// Positions are in model space, the gate faces +Z, and the foundation is at Y=0.
class Metalwork {
  private positions: number[] = [];
  private colors: number[] = [];

  add(g: THREE.BufferGeometry, tint: number) {
    const pos = g.getAttribute('position');
    const rgb = new THREE.Color(tint);
    const count = g.index ? g.index.count : pos.count;
    for (let i = 0; i < count; i++) {
      const v = g.index ? g.index.getX(i) : i;
      this.positions.push(pos.getX(v), pos.getY(v), pos.getZ(v));
      this.colors.push(rgb.r, rgb.g, rgb.b);
    }
    g.dispose();
  }

  box(color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    this.add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
  }

  // Tilt each half of the great helm back from its central ridge.
  plate(color: number, outline: Point[], z: number, depth: number, bevel = 0, rake = 0) {
    const path = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(path, {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 1,
    });
    g.translate(0, 0, z - depth);
    const p = g.getAttribute('position');
    if (rake) {
      for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - rake * Math.abs(p.getX(i)));
    }
    this.add(g, color);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.computeVertexNormals();
    return g;
  }
}

function buildHelm(armor: Metalwork, fire: Metalwork, eyes: Metalwork) {
  for (const sign of [-1, 1]) {
    const side = (points: Point[]): Point[] => points.map(([x, y]) => [sign * x, y]);
    const panel = (color: number, points: Point[], z: number, thickness = 0.25, edge = 0.06) =>
      armor.plate(color, side(points), z, thickness, edge, 0.24);

    // A dark recessed socket connects the hot visor and the furnace behind the grille.
    panel(
      shadow,
      [
        [0, 0.2],
        [4.7, 0.2],
        [5.65, 7.9],
        [4.2, 10],
        [0, 11],
      ],
      1.23,
      3,
      0,
    );
    panel(
      iron,
      [
        [0, 7.8],
        [4.8, 9.1],
        [5.24, 10.1],
        [3.38, 12.2],
        [0, 13.05],
      ],
      1.65,
      3.4,
      0.12,
    );
    panel(
      basalt,
      [
        [1.7, 8.6],
        [2.8, 12],
        [4.95, 10.4],
        [5.55, 9.2],
      ],
      1.81,
    );
    panel(
      steel,
      [
        [0, 8.75],
        [0.95, 10.65],
        [0, 14.85],
      ],
      1.9,
      2.15,
    );
    panel(
      gold,
      [
        [0, 9.4],
        [0.41, 10.66],
        [0, 13.65],
      ],
      2.04,
      0.21,
      0.02,
    );
    // Towering horns forged from a single folded plate.
    panel(
      iron,
      [
        [3.55, 8.7],
        [4.45, 11.4],
        [5.87, 11.93],
        [6.97, 14.3],
        [6.63, 10.36],
        [5.6, 8.3],
      ],
      1.86,
      1.4,
      0.11,
    );
    panel(
      gold,
      [
        [4.0, 9.2],
        [4.58, 11.36],
        [5.92, 11.92],
        [6.84, 13.95],
        [6.13, 11.28],
        [5.05, 10.85],
      ],
      2.02,
      0.2,
      0.035,
    );
    panel(
      steel,
      [
        [0, 7.35],
        [5.9, 9.28],
        [5.21, 10.12],
        [0.98, 9.21],
        [0, 8.55],
      ],
      2.06,
      1.0,
      0.1,
    );
    panel(
      bronze,
      [
        [0, 7.27],
        [5.8, 9.16],
        [5.4, 9.75],
        [1.25, 8.47],
        [0, 8.23],
      ],
      2.18,
    );
    panel(
      gold,
      [
        [0, 7.22],
        [5.82, 9.13],
        [5.61, 9.42],
        [0, 7.7],
      ],
      2.3,
      0.15,
      0.02,
    );
    eyes.plate(
      0xff4b12,
      side([
        [0, 6.48],
        [3.92, 7.51],
        [4.79, 8.67],
        [0, 7.18],
      ]),
      1.6,
      0.22,
      0,
      0.24,
    );
    eyes.plate(
      0xffe494,
      side([
        [0, 6.76],
        [3.81, 7.81],
        [4.32, 8.39],
        [0, 7.08],
      ]),
      1.65,
      0.1,
      0,
      0.24,
    );

    // Cheek plate, flared ear guard and three brass-edged ventilation slots.
    panel(
      iron,
      [
        [0.12, 6.19],
        [3.9, 7.19],
        [5.1, 8.48],
        [4.82, 1.1],
        [3.24, 0.28],
        [2.73, 3.75],
        [0, 5.34],
      ],
      1.92,
      1.2,
      0.11,
    );
    panel(
      steel,
      [
        [3.1, 3.6],
        [4.45, 6.85],
        [4.95, 7.63],
        [4.6, 1.28],
        [3.81, 0.86],
      ],
      2.07,
      0.35,
    );
    panel(
      basalt,
      [
        [4.68, 0.42],
        [5.98, 1.31],
        [5.79, 8.9],
        [4.86, 7.73],
      ],
      2,
      2.1,
      0.09,
    );
    panel(
      bronze,
      [
        [4.83, 1.15],
        [5.28, 1.59],
        [5.47, 8.23],
        [4.93, 7.8],
      ],
      2.12,
    );
    panel(
      gold,
      [
        [0, 4.85],
        [2.9, 3.47],
        [3.42, 0.48],
        [3.23, 3.97],
        [0, 5.88],
      ],
      2.16,
      0.3,
      0.04,
    );
    panel(
      basalt,
      [
        [0, 0.1],
        [2.86, 0.1],
        [2.51, 3.31],
        [0, 4.61],
      ],
      1.82,
      1.4,
    );
    for (let i = 0; i < 3; i++) {
      const x = 0.34 + i * 0.72;
      const h = 4.18 - x * 0.53;
      panel(
        shadow,
        [
          [x, 0.4],
          [x + 0.53, 0.83],
          [x + 0.49, h - 0.2],
          [x, h],
        ],
        1.95,
        0.2,
        0.02,
      );
      fire.plate(
        0xff661b,
        side([
          [x + 0.15, 0.69],
          [x + 0.34, 0.95],
          [x + 0.3, h - 0.37],
          [x + 0.12, h - 0.26],
        ]),
        2.01,
        0.1,
        0,
        0.24,
      );
    }
    panel(
      steel,
      [
        [0, 4.18],
        [0.48, 5.32],
        [0.1, 6.65],
        [0, 6.69],
      ],
      2.29,
      0.55,
      0.035,
    );
    for (const x of [1.45, 2.6, 3.75, 4.9]) {
      armor.add(
        new THREE.CylinderGeometry(0.09, 0.145, 0.12, 6)
          .rotateX(Math.PI / 2)
          .translate(x * sign, 7.71 + x * 0.32, 2.28 - 0.24 * x),
        gold,
      );
    }
  }
}

function buildTower(armor: Metalwork, fire: Metalwork, sign: number) {
  const x = 8.56 * sign;
  armor.box(basalt, x, 4.65, -2.3, 5.72, 9.3, 3.55);
  for (const dx of [-1.98, 1.98]) {
    const tx = x + dx;
    armor.box(iron, tx, 5.8, -1, 1.35, 11.6, 2.42);
    armor.box(steel, tx, 5.27, 0.27, 0.8, 9.54, 0.22);
    armor.box(shadow, tx, 6.9, 0.41, 0.37, 5.8, 0.18);
    fire.box(0xff951f, tx, 6.83, 0.52, 0.12, 5.35, 0.12);
    for (const y of [3.7, 9.97, 11.47]) {
      armor.box(bronze, tx, y, -1, 1.62, 0.36, 2.89);
      armor.box(gold, tx, y + 0.16, -1, 1.71, 0.1, 2.98);
    }
    armor.add(new THREE.ConeGeometry(1.12, 2.65, 4).rotateY(Math.PI / 4).translate(tx, 12.97, -1), iron);
    armor.add(new THREE.OctahedronGeometry(0.29).scale(1, 2, 1).translate(tx, 14.08, -1), gold);
  }

  armor.box(steel, x, 10.7, -1.91, 4.54, 1.61, 2.59);
  armor.box(gold, x, 10.1, -0.33, 3.8, 0.15, 0.49);
  const banner = (color: number, shape: Point[], z: number) =>
    armor.plate(
      color,
      shape.map(([dx, y]) => [x + dx, y]),
      z,
      0.1,
    );
  banner(
    0x92213d,
    [
      [-1.1, 10.05],
      [1.1, 10.05],
      [1.1, 5.65],
      [0, 4.7],
      [-1.1, 5.65],
    ],
    0.01,
  );
  banner(
    0xd33d42,
    [
      [-0.87, 10.05],
      [0.3, 10.05],
      [0.27, 5.21],
      [0, 5.02],
      [-0.83, 5.76],
    ],
    0.05,
  );
  for (const s of [-1, 1]) {
    banner(
      gold,
      [
        [s * 0.99, 10],
        [s * 0.99, 5.7],
        [0, 4.87],
        [0, 5.04],
        [s * 0.88, 5.76],
        [s * 0.88, 10],
      ],
      0.11,
    );
    banner(
      gold,
      [
        [0, 6.05],
        [0, 8.99],
        [s * 0.2, 8.56],
        [s * 0.13, 7.8],
        [s * 0.65, 8.21],
        [s * 0.47, 7.67],
        [s * 0.13, 7.42],
      ],
      0.14,
    );
    banner(
      gold,
      [
        [0, 6.92],
        [s * 0.54, 7.4],
        [0, 7.17],
      ],
      0.14,
    );
  }

  // Heavy links descending from the helmet to the outer corner of the dais.
  const ring = new THREE.TorusGeometry(0.335, 0.104, 5, 8).scale(1, 1.45, 1);
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    armor.add(
      ring
        .clone()
        .rotateY(i % 2 ? 1.15 : 0)
        .rotateZ(sign * 0.58)
        .translate(sign * (5.38 + t * 5.57), 8.1 - 7.4 * t - 0.74 * Math.sin(t * Math.PI), 1.15 + 2.05 * t),
      i % 2 ? iron : steel,
    );
  }
  ring.dispose();
  armor.box(basalt, x, 0.34, 0.67, 5.53, 0.68, 6.51);
  armor.box(steel, x, 0.69, 0.67, 5.68, 0.16, 6.65);
}

function buildFist(sign: number) {
  const hand = new Metalwork();
  // Interlocked, chamfered fingertips and knuckles, largest at the index.
  const gauntlet = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    trim: number,
  ) => {
    const a = w / 2,
      b = h / 2;
    const points: Point[] = [
      [-a, -b + trim],
      [-a + trim, -b],
      [a - trim, -b],
      [a, -b + trim],
      [a, b - trim],
      [a - trim, b],
      [-a + trim, b],
      [-a, b - trim],
    ];
    hand.plate(
      color,
      points.map(([u, v]) => [sign * (x + u), y + v]),
      z,
      d,
      0.053,
    );
  };
  gauntlet(6.94, 2.38, 2.27, 5.45, 3.01, 2.61, basalt, 0.86);
  for (let i = 0; i < 4; i++) {
    const x = 4.91 + i * 1.27;
    const z = 3.89 - Math.pow(i - 1, 2) * 0.125;
    const h = 3.83 - Math.pow(i - 1, 2) * 0.22;
    gauntlet(x, 1.33, z - 0.14, 1.12, 0.93, 1.61, iron, 0.18);
    gauntlet(x, 1.87, z - 0.07, 1.1, 0.18, 1.66, bronze, 0.05);
    gauntlet(x, h / 2 + 1, z, 1.13, h - 2, 1.75, steel, 0.22);
    gauntlet(x, h - 0.6, z + 0.067, 0.81, 0.78, 0.27, iron, 0.16);
    hand.add(
      new THREE.OctahedronGeometry(0.22).scale(1, 1, 0.53).translate(sign * x, h - 0.6, z + 0.13),
      gold,
    );
  }
  gauntlet(4.07, 1.98, 3.01, 1.19, 1.96, 2.45, steel, 0.34);
  return hand.geometry();
}

export function makeTemple() {
  const root = new THREE.Group();
  root.name = 'Iron Guardian';
  const armor = new Metalwork(),
    fire = new Metalwork(),
    eyes = new Metalwork();
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.71, metalness: 0.14 });
  const coals = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const visor = coals.clone();
  buildHelm(armor, fire, eyes);
  const fists = [-1, 1].map((sign) => {
    buildTower(armor, fire, sign);
    const fist = new THREE.Mesh(buildFist(sign), stone);
    root.add(fist);
    return fist;
  });
  root.add(
    new THREE.Mesh(armor.geometry(), stone),
    new THREE.Mesh(fire.geometry(), coals),
    new THREE.Mesh(eyes.geometry(), visor),
  );
  let lift = 0;
  let previous = 0;
  return {
    root,
    animate(time: number, awake: boolean) {
      const dt = Math.min(0.1, Math.max(0, time - previous));
      previous = time;
      lift = THREE.MathUtils.damp(lift, awake ? 1 : 0, 6, dt);
      visor.color.setScalar((0.7 + 3.1 * lift) * (1 + 0.16 * Math.sin(time * 4)));
      coals.color.setScalar(0.74 + lift + 0.15 * Math.sin(time * 5));
      for (let i = 0; i < fists.length; i++) {
        fists[i].position.y = lift * (1.06 + Math.sin(time * 3.8 + i * Math.PI) * 0.5);
      }
    },
  };
}
