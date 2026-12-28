import * as THREE from 'three';

type Point = [number, number];

// Static masonry, timbers and tiles share one draw. The fire and lamps stay
// bright on a separate unlit draw even when the forge is in the moon's shadow.
class Surface {
  private coordinates: number[] = [];
  private colors: number[] = [];

  stamp(source: THREE.BufferGeometry, tint: number, x: number, y: number, z: number, yaw = 0): void {
    const color = new THREE.Color(tint);
    const p = source.getAttribute('position');
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const index = source.index;
    for (let i = 0; i < (index ? index.count : p.count); i++) {
      const j = index ? index.getX(i) : i;
      this.coordinates.push(
        x + c * p.getX(j) + s * p.getZ(j),
        y + p.getY(j),
        z - s * p.getX(j) + c * p.getZ(j),
      );
      this.colors.push(color.r, color.g, color.b);
    }
    source.dispose();
  }

  box(
    tint: number,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    roll = 0,
    yaw = 0,
  ): void {
    this.stamp(new THREE.BoxGeometry(width, height, depth).rotateZ(roll), tint, x, y, z, yaw);
  }

  // Polygon lies in the facade plane. Extrude from its back toward +Z.
  cut(tint: number, x: number, y: number, z: number, points: Point[], depth: number, yaw = 0): void {
    const shape = new THREE.Shape(points.map(([u, v]) => new THREE.Vector2(u, v)));
    this.stamp(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), tint, x, y, z, yaw);
  }

  mesh(lit: boolean): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.coordinates, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.computeVertexNormals();
    const m = lit
      ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
      : new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const model = new THREE.Mesh(g, m);
    model.receiveShadow = lit;
    return model;
  }
}

const oak = 0x764032;
const dark = 0x412835;
const brass = 0xe8a751;
const slate = 0x40405a;
const stone = [0x837586, 0xa6928a, 0x645c73, 0x967c78];
const tile = [0x23647e, 0x24546c, 0x437b91, 0x2a5e75, 0x235670];
const gable = -1.35;

function arch(r: number, h: number): Point[] {
  const points: Point[] = [
    [-r, 0],
    [r, 0],
  ];
  for (let i = 0; i <= 8; i++) {
    const a = (i * Math.PI) / 8;
    points.push([r * Math.cos(a), h + r * Math.sin(a)]);
  }
  return points;
}

function cottage(wall: Surface, glow: Surface): void {
  wall.cut(
    0xffdea2,
    gable,
    0,
    -2.55,
    [
      [-2.45, 0],
      [2.45, 0],
      [2.45, 3.63],
      [0, 6.35],
      [-2.45, 3.63],
    ],
    5.1,
  );
  wall.box(slate, gable, 0.34, 0, 5.02, 0.68, 5.23);
  for (const z of [-2.57, 2.57]) {
    for (const offset of [-2.4, -0.91, 0.91, 2.4]) {
      wall.box(oak, gable + offset, 1.82, z, 0.22, 3.64, 0.21);
    }
    wall.box(dark, gable, 3.35, z, 5.2, 0.28, 0.27);
    wall.box(oak, gable, 5.74, z, 0.19, 1.37, 0.22);
    for (const sign of [-1, 1]) {
      wall.box(oak, gable + sign * 1.37, 3.98, z, 1.54, 0.17, 0.22, sign * 0.74);
      wall.box(oak, gable + sign * 2.44, 3.34, 0, 0.24, 0.3, 5.5);
    }
  }

  function windowPane(x: number, y: number, z: number, yaw = 0): void {
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    wall.cut(dark, x, y, z, arch(0.53, 0.94), 0.11, yaw);
    glow.cut(0xffab38, x + 0.1 * dx, y + 0.09, z + 0.1 * dz, arch(0.42, 0.81), 0.04, yaw);
    glow.box(0xffdb75, x + 0.146 * dx, y + 0.45, z + 0.146 * dz, 0.83, 0.71, 0.012, 0, yaw);
    wall.box(oak, x, y, z, 1.24, 0.14, 0.49, 0, yaw);
    wall.box(dark, x + 0.16 * dx, y + 0.73, z + 0.16 * dz, 0.067, 1.29, 0.057, 0, yaw);
    for (const offset of [0.49, 0.88]) {
      wall.box(dark, x + 0.16 * dx, y + offset, z + 0.16 * dz, 0.89, 0.061, 0.054, 0, yaw);
    }
  }

  windowPane(gable, 3.67, 2.56);
  windowPane(gable - 1.66, 1.04, 2.55);
  windowPane(gable + 1.66, 1.04, 2.55);
  for (const z of [-1.38, 1.38]) windowPane(-3.8, 1.13, z, -Math.PI / 2);
  for (const z of [-2.35, 0, 2.35]) wall.box(oak, -3.8, 1.78, z, 0.18, 3.5, 0.18);
  windowPane(gable, 1.03, -2.56, Math.PI);

  // Oak door, iron straps, brass latch, illuminated transom and stoop.
  wall.cut(dark, gable, 0, 2.55, arch(0.81, 1.78), 0.17);
  glow.cut(0xffbf50, gable, 1.7, 2.72, arch(0.64, 0.08), 0.02);
  for (let i = -2; i <= 2; i++)
    wall.box(i % 2 ? 0xab6141 : 0x945036, gable + i * 0.26, 0.98, 2.74, 0.248, 1.68, 0.09);
  for (const y of [0.52, 1.52, 1.83]) wall.box(dark, gable, y, 2.8, 1.33, 0.097, 0.085);
  wall.stamp(new THREE.IcosahedronGeometry(0.095), brass, gable + 0.48, 1, 2.88);
  wall.box(stone[1], gable, 0.09, 2.94, 1.92, 0.18, 0.68);

  // Steep blue slate, with slightly staggered overlaps and a raised ridge.
  for (const s of [-1, 1]) {
    const roll = -s * 0.838;
    wall.box(dark, gable + 1.45 * s, 4.9, 0, 4.48, 0.23, 6.24, roll);
    for (let row = 0; row < 7; row++) {
      const dx = 0.24 + row * 0.414;
      for (let col = 0; col < 9; col++) {
        const shade = tile[(row * 7 + col * 3 + row * col) % tile.length];
        wall.box(
          shade,
          gable + s * dx,
          6.75 - 1.11 * dx,
          (col - 4) * 0.684,
          0.747,
          0.165,
          0.678,
          roll + 0.102 * s,
        );
      }
    }
    for (const z of [-3.11, 3.11]) {
      wall.box(oak, gable + 1.45 * s, 4.91, z, 4.62, 0.28, 0.16, roll);
      wall.box(0xc78254, gable + 1.45 * s, 5.045, z, 4.62, 0.078, 0.187, roll);
    }
  }
  wall.box(0x245578, gable, 6.71, 0, 0.42, 0.24, 6.56);
  wall.box(brass, gable, 6.68, 3.21, 0.37, 0.37, 0.17, Math.PI / 4);
}

function smithy(wall: Surface, glow: Surface): void {
  // Sloping workshop with the chimney punching through its lean-to roof.
  wall.box(0xac7862, 2.38, 1.5, -0.67, 2.57, 3, 3.76);
  for (const z of [-2.46, 1.17, 3.23]) {
    wall.box(oak, 3.65, 1.55, z, 0.23, 3.1, 0.23);
    wall.box(slate, 3.65, 0.3, z, 0.37, 0.6, 0.37);
    wall.box(brass, 3.65, 0.61, z, 0.31, 0.075, 0.31);
  }
  wall.box(oak, 3.65, 3, 0.38, 0.26, 0.23, 6.51);
  wall.box(dark, 2.33, 3.59, 0.32, 3.56, 0.22, 6.6, -0.35);
  for (let i = 0; i < 5; i++) {
    const x = 0.99 + i * 0.66;
    for (let j = 0; j < 8; j++)
      wall.box(
        tile[(i + 3 * j) % tile.length],
        x,
        4.65 - x * 0.365,
        j * 0.83 - 2.58,
        0.8,
        0.145,
        0.817,
        -0.25,
      );
  }
  wall.box(oak, 2.33, 3.6, 3.68, 3.65, 0.28, 0.18, -0.35);

  const x = 2.13;
  wall.box(slate, x, 4.66, 2.45, 1.34, 4.24, 1.39);
  for (let i = 0; i < 8; i++) {
    const y = 4.05 + i * 0.35;
    const s = i % 2 ? -1 : 1;
    wall.box(stone[i % 4], x + s * 0.4, y, 3.14, 0.59, 0.327, 0.13);
    wall.box(stone[(i + 1) % 4], x - s * 0.295, y, 3.14, 0.756, 0.322, 0.15);
    wall.box(stone[(i + 2) % 4], x + 0.67, y, 2.45 + s * 0.25, 0.12, 0.318, 0.94);
  }
  wall.box(dark, x, 6.72, 2.45, 1.56, 0.16, 1.62);
  wall.box(stone[1], x, 6.94, 2.45, 1.76, 0.3, 1.78);
  wall.box(slate, x, 7.095, 2.45, 1.17, 0.025, 1.15);

  wall.cut(
    slate,
    x,
    0,
    1.14,
    [
      [-1.19, 0],
      [1.19, 0],
      [1.19, 1.95],
      [0.68, 3.07],
      [-0.68, 3.07],
      [-1.19, 1.95],
    ],
    2.12,
  );
  wall.cut(0x321622, x, 0.61, 3.26, arch(0.852, 0.74), 0.065);
  glow.cut(0xe53f10, x, 0.66, 3.33, arch(0.79, 0.68), 0.025);
  for (let i = 0; i < 9; i++) {
    const a = ((i + 0.5) * Math.PI) / 9;
    wall.box(
      i === 4 ? brass : stone[i % 4],
      x + Math.cos(a) * 0.97,
      1.35 + Math.sin(a) * 0.97,
      3.36,
      i === 4 ? 0.43 : 0.335,
      0.318,
      0.37,
      a,
    );
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++)
      wall.box(stone[(i + 1 + s) % 4], x + s, 0.18 + i * 0.346, 3.34, 0.357, 0.323, 0.34);
  }
  wall.box(0x7e5960, x, 0.4, 3.49, 2.19, 0.63, 0.56);
  wall.box(stone[1], x, 0.67, 3.48, 2.53, 0.18, 0.88);
  glow.box(0xff8929, x, 0.77, 3.52, 1.77, 0.042, 0.51);
  for (let i = -2; i <= 2; i++) {
    const h = [0.54, 0.94, 1.22, 0.76, 0.59][i + 2];
    const u = x + i * 0.27;
    glow.cut(
      0xff9d1e,
      u,
      0.78,
      3.4,
      [
        [-0.21, 0],
        [0.24, 0],
        [0.19, h * 0.54],
        [-0.07, h],
        [-0.05, h * 0.66],
        [-0.22, h * 0.37],
      ],
      0.083 + i * 0.01,
    );
    glow.cut(
      0xffeb82,
      u,
      0.79,
      3.53,
      [
        [-0.16, 0],
        [0.19, 0],
        [0.05, h * 0.64],
        [-0.11, h * 0.34],
      ],
      0.08 + i * 0.011,
    );
    wall.stamp(new THREE.DodecahedronGeometry(0.143), 0x552b30, u, 0.86, 3.72);
  }
}

function fittings(wall: Surface, glow: Surface): void {
  for (const x of [-3.73, -0.455, 3.65]) {
    const z = x > 3 ? 3.66 : 3.08;
    wall.box(dark, x, 2.84, z - 0.27, 0.105, 0.116, 0.74);
    wall.box(brass, x, 2.723, z, 0.06, 0.21, 0.06);
    wall.stamp(new THREE.CylinderGeometry(0.083, 0.276, 0.173, 4), brass, x, 2.59, z);
    glow.box(0xffda73, x, 2.31, z, 0.326, 0.408, 0.326);
    for (const sx of [-0.156, 0.156]) {
      for (const sz of [-0.156, 0.156]) wall.box(oak, x + sx, 2.31, z + sz, 0.038, 0.412, 0.038);
    }
    wall.box(dark, x, 2.1, z, 0.414, 0.081, 0.414);
  }

  // Brass anvil silhouette on the swinging wooden shop sign.
  wall.box(oak, 0.41, 3.18, 3.12, 0.17, 0.15, 1.16);
  wall.box(oak, 0.41, 3.18, 3.68, 1.69, 0.15, 0.15);
  for (const s of [-1, 1]) {
    wall.box(brass, 0.41 + 0.47 * s, 3.01, 3.68, 0.061, 0.31, 0.054);
  }
  const plaque: Point[] = [
    [-0.68, 0.35],
    [-0.68, -0.21],
    [-0.37, -0.4],
    [0, -0.52],
    [0.37, -0.4],
    [0.68, -0.21],
    [0.68, 0.35],
  ];
  wall.cut(brass, 0.41, 2.55, 3.59, plaque, 0.17);
  wall.cut(
    dark,
    0.41,
    2.55,
    3.75,
    plaque.map(([x, y]) => [x * 0.91, y * 0.88]),
    0.044,
  );
  glow.cut(
    0xffba44,
    0.41,
    2.52,
    3.8,
    [
      [-0.49, 0.19],
      [0.43, 0.19],
      [0.42, 0.04],
      [0.16, -0.04],
      [0.14, -0.14],
      [0.25, -0.23],
      [-0.28, -0.23],
      [-0.14, -0.14],
      [-0.14, -0.04],
      [-0.33, 0.02],
    ],
    0.038,
  );

  for (const [x, z, size] of [
    [-3.45, 3.3, 1],
    [-2.74, 3.41, 0.68],
    [0.36, 3.07, 0.81],
  ]) {
    wall.stamp(new THREE.CylinderGeometry(0.35 * size, 0.35 * size, size, 10), 0x9b593a, x, size * 0.5, z);
    for (const y of [0.14, 0.84]) {
      wall.stamp(
        new THREE.CylinderGeometry(0.372 * size, 0.372 * size, 0.08 * size, 10),
        slate,
        x,
        y * size,
        z,
      );
    }
  }
}

/** Ground pivot, facade toward local +Z. Hearth opening at (2.13,1.25,3.46). */
export function makeForge(): THREE.Group {
  const wall = new Surface();
  const glow = new Surface();
  cottage(wall, glow);
  smithy(wall, glow);
  fittings(wall, glow);
  const root = new THREE.Group();
  root.name = 'Lantern forge';
  root.add(wall.mesh(true), glow.mesh(false));
  return root;
}
