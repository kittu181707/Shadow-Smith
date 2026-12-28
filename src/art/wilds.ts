import * as T from 'three';
import { surface } from './surfaces.js';

export function seed(s: number) {
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export function canvasMap(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d')!);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

export class Batch {
  private stamps: { m: T.Matrix4; c: T.Color }[] = [];
  constructor(
    private geometry: T.BufferGeometry,
    private mat: T.Material,
  ) {}
  add(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    pitch = 0,
    roll = 0,
    shade = 1,
  ) {
    const m = new T.Matrix4().compose(
      new T.Vector3(x, y, z),
      new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ')),
      new T.Vector3(w, h, d),
    );
    this.stamps.push({ m, c: new T.Color().setScalar(shade) });
  }
  mount(root: T.Group) {
    if (!this.stamps.length) return;
    // Only submit undergrowth in visible patches instead of the entire valley.
    const chunks = new Map<number, typeof this.stamps>();
    for (const item of this.stamps) {
      const x = item.m.elements[12],
        z = item.m.elements[14];
      const cell = this.stamps.length > 110 ? Math.floor(x / 13) * 100 + Math.floor(z / 14) : 0;
      const list = chunks.get(cell) ?? [];
      list.push(item);
      chunks.set(cell, list);
    }
    for (const list of chunks.values()) {
      const mesh = new T.InstancedMesh(this.geometry, this.mat, list.length);
      list.forEach(({ m, c }, i) => {
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, c);
      });
      mesh.computeBoundingSphere();
      root.add(mesh);
    }
  }
}

// Ragged boughs split into drooping sprays of needles. Two intersecting crowns
// give each tree a changing silhouette without drawing thousands of individual twigs.
function crown(s: number) {
  const r = seed(s);
  return canvasMap(512, 1024, (c) => {
    c.lineCap = 'round';
    const line = (x: number, y: number, dx: number, dy: number, width: number, color: string) => {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + dx, y + dy);
      c.lineWidth = width;
      c.strokeStyle = color;
      c.stroke();
    };
    for (let i = 0; i < 145; i++) {
      const k = (i + 1) / 150,
        y = 8 + k * 930,
        x = 256 + Math.sin(5 * k) * 2;
      const length = (10 + 232 * Math.pow(k, 0.66)) * (0.29 + 0.71 * r()),
        side = i % 2 ? -1 : 1;
      const drop = length * (0.1 + r() * 0.62) - 18;
      line(x, y, side * length, drop, 1 + 3 * k, '#342e26');
      for (let j = 0; j < 32; j++) {
        const a = (j + r()) / 32;
        const xx = x + side * length * a,
          yy = y + a * drop;
        const span = (0.22 + 0.78 * r()) * (7 + k * 34) * (1.25 - 0.8 * a);
        const u = side * span * (0.24 + r()),
          v = span * (r() * 1.85 - 0.56);
        const colors = ['#25382e', '#3d5542', '#53684b', '#617452', '#7d8960'];
        const color = colors[Math.floor(r() * 3) + (j % 2) + (j > 24 ? 1 : 0)];
        line(xx, yy, u, v, 1 + span * 0.09, color);
        for (let b = 0; b < 9; b++) {
          const f = b / 10;
          line(
            xx + u * f,
            yy + v * f,
            side * span * 0.5 * (r() + 0.1),
            span * (r() - 0.36),
            0.8 + r() * 2,
            color,
          );
        }
      }
    }
  });
}
function crag(detail: number) {
  const geo = new T.IcosahedronGeometry(1, detail);
  const { position: p, uv } = geo.attributes;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const n = 1 + 0.09 * Math.sin(6 * x + 4 * y) * Math.cos(5 * z) + 0.06 * Math.sin(17 * z + 7 * y + x * 11);
    x = n * x + 0.24 * y;
    z = n * z - 0.16 * y;
    y = n * Math.sign(y) * Math.pow(Math.abs(y), 0.7);
    p.setXYZ(i, x, y, z);
    uv.setXY(i, x + z * 0.67, y + 0.29 * z);
  }
  geo.computeVertexNormals();
  return geo;
}

function sky(root: T.Group) {
  const r = seed(774);
  const noise = Float32Array.from({ length: 65536 }, () => r());
  const at = (u: number, v: number) => noise[(u & 255) + ((v & 255) << 8)];
  function sample(u: number, v: number) {
    const x = Math.floor(u),
      y = Math.floor(v),
      fx = u - x,
      fy = v - y;
    const a = fx * fx * (3 - 2 * fx),
      b = fy * fy * (3 - 2 * fy);
    return (
      (at(x, y) * (1 - a) + at(x + 1, y) * a) * (1 - b) + (at(x, y + 1) * (1 - a) + at(x + 1, y + 1) * a) * b
    );
  }
  const skyMap = canvasMap(2048, 1024, (c) => {
    const pixels = c.createImageData(2048, 1024);
    for (let y = 0; y < 1024; y++) {
      const alt = (512 - y) / 326;
      for (let x = 0; x < 2048; x++) {
        const i = (y * 2048 + x) * 4;
        const k = Math.exp(-Math.max(0, alt) * 3.55);
        let cloud = 0;
        if (y > 175 && y < 522) {
          for (let f = 1; f <= 32; f *= 2)
            cloud += (sample((x * f) / 128, (y * f) / 43) - 0.46) / Math.pow(f, 0.85);
        }
        const grey = cloud * (18 + 40 * k) + r() * 1.2;
        pixels.data[i] = 9 + 94 * k + grey;
        pixels.data[i + 1] = 17 + 119 * k + grey;
        pixels.data[i + 2] = 39 + 123 * k + grey;
        pixels.data[i + 3] = 255;
      }
    }
    c.putImageData(pixels, 0, 0);
    for (let i = 0; i < 1700; i++) {
      c.fillStyle = 'rgba(205,230,255,' + (0.1 + 0.6 * r()) + ')';
      c.fillRect(r() * 2048, 100 + r() * 333, 1.2, 1.15);
    }
  });
  const dome = new T.Mesh(
    new T.SphereGeometry(175, 56, 32),
    new T.MeshBasicMaterial({ map: skyMap, side: T.BackSide, fog: false, depthWrite: false }),
  );
  dome.renderOrder = 2;
  root.add(dome);
  const disc = canvasMap(512, 512, (c) => {
    const glow = c.createRadialGradient(256, 256, 0, 256, 256, 256);
    for (const [k, a] of [
      [0, 1],
      [0.124, 1],
      [0.128, 0.52],
      [0.2, 0.28],
      [0.4, 0.12],
      [1, 0],
    ])
      glow.addColorStop(k, 'rgba(205,231,255,' + a + ')');
    c.fillStyle = glow;
    c.fillRect(0, 0, 512, 512);
  });
  const moon = new T.Sprite(
    new T.SpriteMaterial({
      map: disc,
      fog: false,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  moon.position.set(26, 45, -116);
  moon.scale.setScalar(60);
  root.add(moon);
}
// Paint individual pinnae along arching fronds, then scatter the fronds
// around a shared crown. The carpet only costs one draw for the whole trail.
function fernBed(root: T.Group) {
  const r = seed(78);
  const leaf = canvasMap(192, 512, (c) => {
    const axis = (t: number) => 96 + 13 * Math.sin(t * 3.14);
    c.lineWidth = 3;
    c.strokeStyle = '#70874a';
    c.beginPath();
    c.moveTo(96, 512);
    c.quadraticCurveTo(122, 256, 96, 2);
    c.stroke();
    for (let i = 0; i < 37; i++)
      for (const s of [-1, 1]) {
        const t = 0.08 + i * 0.024 + r() * 0.009,
          x = axis(t),
          y = 512 - t * 505;
        const length = s * (12 + Math.sin(Math.pow(t, 0.62) * 3.14) * 67) * (0.8 + 0.2 * r());
        const bright = 22 + t * 19 + r() * 9;
        c.fillStyle = 'hsl(' + (74 + r() * 22) + ',38%,' + bright + '%)';
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + length * 0.65, y - 2, x + length, y - 22);
        c.quadraticCurveTo(x + length * 0.41, y - 20, x, y - 8);
        c.fill();
      }
  });
  const g = new T.PlaneGeometry(1, 1, 2, 8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5;
    p.setXYZ(i, p.getX(i) * 0.4, t * 1.52 - t * t * 1.14 - Math.abs(p.getX(i)) * 0.065, t * 0.81);
  }
  g.computeVertexNormals();
  const leaves = new Batch(
    g,
    new T.MeshBasicMaterial({ map: leaf, color: 0x8091aa, alphaTest: 0.46, side: T.DoubleSide }),
  );
  for (let j = 0; j < 325; j++) {
    const x = (r() > 0.42 ? 1 : -1) * (2.16 + Math.pow(r(), 1.5) * 6),
      z = r() * 44 - 31;
    if ((z < -5.92 && z > -22.16) || (x < 0 && z > -5 && z < 3.3) || (z < -2 && Math.abs(x - 3.6) < 1.6))
      continue;
    const k = (0.29 + r() * 0.94) * Math.min(1, Math.abs(x) * 0.29);
    for (let i = 0; i < 11; i++)
      leaves.add(
        x,
        -0.036,
        z,
        k,
        k * (0.7 + r()),
        k * (0.45 + r() * 0.55),
        i * 2.399 + r() * 0.4,
        -0.44 * r(),
        0.22 * r(),
        0.44 + 0.64 * r(),
      );
  }
  leaves.mount(root);
}
export function wilds(root: T.Group) {
  fernBed(root);
  sky(root);
  const r = seed(2819);
  const cliffs = new Batch(crag(4), surface('cliff', 0xb9c5cf, 2));
  const rocks = new Batch(crag(2), surface('rock', 0xc2c3bb, 0.8));
  const trunks = new Batch(new T.CylinderGeometry(0.16, 1, 1, 8), surface('bark', 0x928077, 2));
  const crowns = [17, 96].map(
    (s) =>
      new Batch(
        new T.PlaneGeometry(),
        new T.MeshBasicMaterial({ map: crown(s), color: 0x516481, side: T.DoubleSide, alphaTest: 0.36 }),
      ),
  );
  const tree = (x: number, y: number, z: number, h: number) => {
    const a = r() * 3;
    const w = h * (0.34 + 0.21 * r());
    trunks.add(x, y + h * 0.48, z, h * 0.023, h, h * 0.023, a);
    for (let i = 0; i < 2; i++)
      crowns[i].add(x, y + h * 0.56, z, w, h * 0.91, 1, a + i * 1.57, 0, 0, 0.43 + r() * 0.61);
  };
  for (let i = 0; i < 95; i++) {
    const angle = i * 2.4,
      dist = 40 + r() * 56;
    const x = dist * Math.cos(angle),
      z = dist * Math.sin(angle) - 12;
    const height = 8 + Math.pow(r(), 2) * distanceFactor(dist);
    cliffs.add(x, -7, z, 7 + r() * 12, height, 8 + r() * 7, angle, 0.18 * r(), 0.35 * r(), 0.55 + r() * 0.55);
  }
  function distanceFactor(d: number) {
    return Math.min(47, d * 0.6);
  }
  for (let i = 0; i < 160; i++) {
    const a = i * 2.4,
      d = 15 + r() * 29;
    const x = Math.cos(a) * d,
      z = Math.sin(a) * d * 1.7 - 12;
    if (Math.abs(x) < 10 && z > -40 && z < 17) continue;
    const y = -3 + r() * 6;
    cliffs.add(x, y - 5, z, 3 + r() * 3, 6, 4, a, 0, 0.3, 0.76);
    tree(x, y, z, 9 + r() * 19);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 30; i++) {
      const z = 16 - i * 1.9;
      if (side < 0 && z < 6 && z > -7) continue;
      const x = side * (9 + r() * 5);
      const y = z < -6 && z > -22 ? -7 : -1;
      rocks.add(x, y, z, 1.2 + r() * 3, 1.4 + r() * 3, 2 + r(), r() * 6, 0, 0.13, 0.65 + r() * 0.42);
      if (i % 2 === 0) tree(x, y, z, 11 + r() * 9);
    }
    for (let i = 0; i < 36; i++) {
      const x = side * (2.6 + r() * 10),
        z = -6 - r() * 16;
      rocks.add(x, -7.4 + r(), z, 0.3 + r() * 2, 1 + r(), 1 + r(), r() * 6);
    }
  }
  // Fill the return sightline with a stand of young pines and a scree slope.
  const ridge = seed(81);
  for (let i = 0; i < 45; i++) {
    const x = (ridge() - 0.5) * 28,
      z = 17 + ridge() * 7;
    rocks.add(x, -0.18, z, 0.66 + ridge() * 2, ridge() * 2.6, 1.5, ridge() * 6, 0.22);
    tree(x, 0, z, 4 + ridge() * 14);
  }
  const grassG = new T.BufferGeometry(),
    p: number[] = [],
    colors: number[] = [];
  for (let i = 0; i < 24; i++) {
    const a = r() * 6.28,
      x = r() - 0.5,
      z = r() - 0.5,
      h = 0.25 + r() * 0.77;
    const dx = 0.023 * Math.cos(a),
      dz = 0.023 * Math.sin(a),
      lx = 0.29 * Math.sin(a),
      lz = -0.29 * Math.cos(a);
    p.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + lx, h, z + lz);
    colors.push(0.08, 0.12, 0.04, 0.096, 0.15, 0.05, 0.38 + r() * 0.2, 0.45 + r() * 0.18, 0.19);
  }
  grassG.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  grassG.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  grassG.computeVertexNormals();
  const normals = grassG.attributes.normal;
  for (let i = 0; i < normals.count; i++) normals.setXYZ(i, 0, 1, 0);
  const grass = new Batch(grassG, new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true }));
  for (let i = 0; i < 2350; i++) {
    const z = r() * 49 - 34;
    if (z < -5.7 && z > -22.2) continue;
    const x = (r() < 0.5 ? -1 : 1) * (1.65 + Math.pow(r(), 1.5) * 9);
    const k = Math.min(1, (Math.abs(x) - 1.5) * 0.6) * (0.34 + 0.72 * r());
    grass.add(x, -0.055, z, k, k * 0.54, k, r() * 6, 0, 0, 0.45 + r() * 0.36);
    if (i % 4 === 0)
      rocks.add(x, -0.04, z, k * 0.36, k * 0.2, k * 0.33, r() * 6, 0, r() * 0.6, 0.55 + r() * 0.48);
  }
  for (const b of [grass, trunks, ...crowns, rocks, cliffs]) b.mount(root);
  const river = new T.Mesh(
    new T.PlaneGeometry(50, 22),
    new T.MeshStandardMaterial({
      color: 0x2e6270,
      roughness: 0.27,
      normalMap: surface('rock', 0xffffff, 6).normalMap,
      normalScale: new T.Vector2(0.23, 0.25),
    }),
  );
  river.rotation.x = -Math.PI / 2;
  river.position.set(0, -6.25, -14);
  root.add(river);
  return (t: number) => {
    if (river.material.normalMap) river.material.normalMap.offset.x = 0.047 * t;
  };
}
