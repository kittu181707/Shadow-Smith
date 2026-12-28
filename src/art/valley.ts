import * as T from 'three';
import { field } from '../heist.js';
import { makeForge } from './forge.js';
import { makeTemple } from './temple.js';

// Group equal silhouettes into GPU instance batches. Each placement has an independent tint.
type Stamp = { matrix: T.Matrix4; color: T.Color };
class Scenery {
  readonly group = new T.Group();
  readonly batches = new Map<T.BufferGeometry, Stamp[]>();
  readonly brick = new T.BoxGeometry();
  readonly trunk = new T.CylinderGeometry(0.39, 0.5, 1, 8);
  readonly stone = new T.DodecahedronGeometry(0.5);
  readonly fir = new T.ConeGeometry(0.5, 1, 8);
  readonly spark = new T.OctahedronGeometry(0.5);
  readonly halos = new T.SphereGeometry(0.5, 8, 5);
  stamp(
    g: T.BufferGeometry,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    ry = 0,
    rz = 0,
    rx = 0,
  ) {
    const list = this.batches.get(g) ?? [];
    const matrix = new T.Matrix4().compose(
      new T.Vector3(x, y, z),
      new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)),
      new T.Vector3(w, h, d),
    );
    list.push({ matrix, color: new T.Color(c) });
    this.batches.set(g, list);
  }
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rz = 0, rx = 0) {
    this.stamp(this.brick, c, x, y, z, w, h, d, ry, rz, rx);
  }
  finish() {
    const lit = new T.MeshStandardMaterial({ roughness: 0.93, flatShading: true });
    const glow = new T.MeshBasicMaterial({ toneMapped: false });
    for (const [shape, items] of this.batches) {
      const mesh = new T.InstancedMesh(
        shape,
        shape === this.spark || shape === this.halos ? glow : lit,
        items.length,
      );
      items.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color);
      });
      this.group.add(mesh);
    }
    return this.group;
  }
}

export function makeValley() {
  const a = new Scenery(),
    root = a.group;
  let seed = 314;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pick = (colors: number[]) => colors[Math.floor(rnd() * colors.length)];
  const ember = 0xffac3f,
    blue = 0x70f6ff;
  const stars = new T.SphereGeometry(148, 56, 48);
  const skyColors: number[] = [];
  const positions = stars.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const t = positions.getY(i) / 148;
    const color = new T.Color(0x935597)
      .lerp(new T.Color(0x48449b), Math.min(1, Math.max(0, t * 6)))
      .lerp(new T.Color(0x0a1032), Math.min(1, Math.max(0, t * 2.05)));
    skyColors.push(color.r, color.g, color.b);
  }
  stars.setAttribute('color', new T.Float32BufferAttribute(skyColors, 3));
  const sky = new T.Mesh(
    stars,
    new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, toneMapped: false, fog: false }),
  );
  root.add(sky);
  for (let i = 0; i < 670; i++) {
    const u = rnd() * 6.283,
      v = rnd() * 0.88 + 0.02,
      r = Math.sqrt(1 - v * v) * 110,
      s = rnd() ** 4 * 0.32 + 0.075;
    a.stamp(
      a.spark,
      pick([0xffeded, 0x95cdf8, 0xc9afff]),
      r * Math.cos(u),
      110 * v,
      r * Math.sin(u),
      s,
      s * 1.4,
      s,
    );
  }
  const pixels = new Uint8Array(64 * 64 * 4);
  const haloMap = new T.DataTexture(pixels, 64, 64);
  for (let n = 0; n < 4096; n++) {
    const r = Math.hypot((n % 64) - 31.5, Math.floor(n / 64) - 31.5) / 32;
    pixels.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - r) ** 2)], 4 * n);
  }
  haloMap.magFilter = T.LinearFilter;
  haloMap.needsUpdate = true;
  const halo = (x: number, y: number, z: number, size: number, color: number, opacity = 0.6) => {
    const sprite = new T.Sprite(
      new T.SpriteMaterial({
        map: haloMap,
        color,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        opacity,
      }),
    );
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(size);
    root.add(sprite);
    return sprite;
  };
  // The black sun is offset from the temple so it remains visible along the approach.
  const moon = new T.Group();
  moon.position.set(31, 28, -92);
  moon.lookAt(0, 4, 4);
  root.add(moon);
  for (const [size, c] of [
    [7.45, 0x9e71ff],
    [7.15, 0xffdbfa],
    [6.83, 0x21173e],
  ]) {
    const disc = new T.Mesh(
      new T.CircleGeometry(size, 64),
      new T.MeshBasicMaterial({ color: c, toneMapped: false }),
    );
    disc.position.z = (8 - size) * 0.2;
    moon.add(disc);
  }
  halo(33.8, 30.6, -102, 53, 0xb060ff, 1);
  const light = new T.HemisphereLight(0xb2c2ff, 0x564074, 1.56);
  const key = new T.DirectionalLight(0x94caff, 1.85);
  key.position.set(8, 12, -4);
  root.add(light, key);
  const forge = makeForge();
  forge.position.set(-8.1, 0, -0.6);
  forge.rotation.y = 0.72;
  root.add(forge);
  const temple = makeTemple();
  temple.root.position.z = -36;
  root.add(temple.root);
  const lamp = new T.PointLight(0xff7929, 49, 9);
  lamp.position.set(-4, 1.65, 1.1);
  root.add(lamp);
  halo(-4, 1.4, 1, 5, 0xff7419);
  // Basalt shore shelves, tessellated paving and a suspended causeway.
  a.box(0x204247, 0, -1.04, 13, 65, 2, 38);
  a.box(0x282744, 0, -1.04, -37, 65, 2, 30);
  a.box(0x101b37, 0, -4.8, -14, 120, 1, 120);
  for (let i = 0; i < 185; i++) {
    const x = rnd() * 65 - 32.5,
      z = -6 - rnd() * 16;
    a.box(pick([0x3a7292, 0x15537c, 0x1b395b]), x, -4.25, z, rnd() * 4 + 0.2, 0.03, rnd() * 0.18 + 0.03);
  }
  for (let s = -1; s <= 1; s += 2) {
    for (let i = 0; i < 45; i++) {
      const z = rnd() * 70 - 48,
        h = 8 + rnd() * 20;
      a.stamp(
        a.fir,
        pick([0x292947, 0x434474, 0x342d5e]),
        s * (32 + rnd() * 26),
        h * 0.35 - 5,
        z,
        10 + rnd() * 18,
        h * 1.5,
        16,
        rnd() * 4,
        rnd() * 0.28,
      );
    }
    for (let i = 0; i < 23; i++) {
      const x = rnd() * 70 - 35,
        h = 5 + rnd() * 10;
      a.stamp(a.fir, 0x413966, x, h * 0.4 - 2, s > 0 ? 38 : -54, 13, h, 13, rnd() * 2, 0.13);
    }
    for (let i = 0; i < 64; i++) {
      const x = s * (11 + rnd() * 17),
        z = rnd() * 57 - 39,
        h = 3 + rnd() * 6;
      a.stamp(a.trunk, 0x412937, x, h * 0.14, z, 0.55, h * 0.65, 0.55);
      for (let k = 0; k < 3; k++)
        a.stamp(
          a.fir,
          pick([0x125062, 0x183848, 0x234670, 0x192b4e]),
          x,
          h * (0.38 + 0.18 * k),
          z,
          h * (0.51 - 0.094 * k),
          h * 0.54,
          h * (0.51 - 0.094 * k),
          i,
        );
      a.stamp(a.stone, 0x303455, x, -1.1, z, 6, 4 + rnd() * 5, 5, i);
    }
    for (let i = 0; i < 36; i++) {
      const x = s * (2.6 + rnd() * 15);
      a.stamp(
        a.stone,
        pick([0x364466, 0x202945]),
        x,
        -2,
        i % 2 ? -5.6 : -22.4,
        2 + rnd() * 3,
        4 + rnd() * 2,
        3,
        rnd(),
      );
    }
    for (let i = 0; i < 440; i++) {
      const x = s * (2.62 + rnd() * 8),
        z = rnd() * 20 - 5.5;
      const r = rnd() * 0.22 + 0.12;
      a.stamp(a.fir, pick([0x277a73, 0x397478, 0x358368]), x, 0.03, z, r, r * 1.52, r, rnd(), rnd() - 0.5);
      if (i % 6 === 0) a.stamp(a.spark, pick([0xffc255, 0xa580ff]), x, r * 0.72, z, 0.079, 0.11, 0.079);
    }
  }
  for (let i = 0; i < 44; i++) {
    const x = rnd() * 36 - 18,
      z = 15 + rnd() * 11,
      h = 3 + 7 * rnd();
    a.stamp(a.trunk, 0x302231, x, h * 0.22, z, 0.6, h * 0.55, 0.6);
    for (let j = 0; j < 3; j++)
      a.stamp(
        a.fir,
        pick([0x145660, 0x244266, 0x272e5a]),
        x,
        h * (0.35 + j * 0.21),
        z,
        h * (0.6 - j * 0.11),
        h * 0.64,
        h * 0.53,
        i,
      );
    a.stamp(a.stone, 0x303250, x, 0.2, z, 5, 3, 5, i);
  }
  for (let row = 0; row < 48; row++) {
    const z = 14 - row;
    const bridge = z <= -6 && z >= -22;
    for (let j = -2; j <= 2; j++) {
      a.box(
        pick(bridge ? [0x383756, 0x333457, 0x45456f] : [0x44405a, 0x363951, 0x474158]),
        j * 1.015 + Math.sin(row) * 0.054,
        -0.13,
        z,
        0.997,
        0.26,
        0.977,
      );
    }
    if (!bridge) continue;
    for (const s of [-1, 1]) {
      a.box(0x343146, 2.65 * s, -0.2, z, 0.44, 0.72, 1);
      a.box(0xa26d4b, 2.65 * s, 0.15, z, 0.36, 0.044, 1);
      if (row % 4 === 0) {
        a.box(0x423957, 2.65 * s, 0.55, z, 0.55, 1.15, 0.55);
        a.box(0xb5793e, 2.65 * s, 1.13, z, 0.65, 0.1, 0.65);
        a.stamp(a.spark, ember, 2.65 * s, 1.46, z, 0.32, 0.64, 0.32);
        halo(2.65 * s, 1.48, z, 2.4, 0xff8529);
      }
    }
  }
  for (const s of [-1, 1]) {
    for (const y of [0.44, 0.88]) a.box(0x765145, s * 2.65, y, -14, 0.135, 0.14, 16);
    for (const z of [-31, -26, -23, 5, 11]) {
      const x = s * (z < -22 ? 4.6 : 6.8);
      if (x < 0 && z === 5) continue;
      a.stamp(a.trunk, 0x413755, x, 0.91, z, 1.1, 1.84, 1.1);
      a.stamp(a.trunk, 0xcc8342, x, 1.85, z, 1.08, 0.19, 1.08);
      a.stamp(a.spark, ember, x, 2.32, z, 0.72, 1.14, 0.72);
      a.stamp(a.spark, 0xffdf85, x, 2.25, z + 0.22, 0.39, 0.69, 0.37);
      halo(x, 2.32, z, 4.4, 0xff8c30);
    }
  }
  // Forge sockets, iron altar and U-shaped magnetic trap at the near end of the bridge.
  for (let i = 0; i < 5; i++) {
    const x = field.homeX - 0.29 * Math.sin(i * 0.76),
      z = field.homeZ - i * 0.82;
    a.stamp(a.trunk, 0x535067, x, 0.41, z, 0.82, 0.88, 0.82);
    a.stamp(a.trunk, 0xc29750, x, 0.88, z, 0.79, 0.14, 0.79);
    a.stamp(a.halos, i === 0 ? blue : 0x423653, x, 0.955, z, 0.52, 0.055, 0.52);
  }
  for (const [y, w, h, c] of [
    [0.16, 2.6, 0.34, 0x39374e],
    [0.36, 1.65, 0.14, 0xc78a47],
    [0.67, 1.1, 0.64, 0x443c56],
    [1.06, 1.68, 0.22, 0xa77041],
    [1.2, 1.37, 0.11, 0x231d31],
  ]) {
    a.stamp(a.trunk, c, 0, y, field.altar, w, h, w);
  }
  const magnet = new T.Group();
  magnet.position.set(field.trapX, 1.38, field.trapZ);
  root.add(magnet);
  a.stamp(a.trunk, 0x674c3b, field.trapX, 0.25, field.trapZ, 1.85, 0.5, 1.85);
  a.box(0x826443, field.trapX, 0.65, field.trapZ, 0.51, 0.92, 0.54);
  const red = new T.MeshStandardMaterial({ color: 0xf23239, emissive: 0x630a13 });
  const poles = new T.MeshBasicMaterial({ color: blue });
  const u = new T.Mesh(new T.TorusGeometry(0.67, 0.24, 8, 18, Math.PI), red);
  u.rotation.z = -Math.PI / 2;
  magnet.add(u);
  for (const sign of [-1, 1]) {
    const arm = new T.Mesh(new T.CylinderGeometry(0.24, 0.24, 0.99, 8), red);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(-0.48, sign * 0.67, 0);
    magnet.add(arm);
    const pole = new T.Mesh(new T.BoxGeometry(0.33, 0.49, 0.49), poles);
    pole.position.set(-0.94, sign * 0.67, 0);
    magnet.add(pole);
    halo(field.trapX - 0.94, 1.38 + sign * 0.67, field.trapZ, 1.9, blue);
  }
  // Pools of amber light between the rail posts, and a turquoise marker for the empty socket.
  const pool = new T.PlaneGeometry(1, 1);
  const spill = new T.MeshBasicMaterial({
    map: haloMap,
    color: 0xff903e,
    opacity: 0.4,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  for (const z of [-6, -10, -14, -18, -22]) {
    for (const s of [-1, 1]) {
      const wash = new T.Mesh(pool, spill);
      wash.rotation.x = -Math.PI / 2;
      wash.position.set(2.37 * s, 0.017, z);
      wash.scale.set(4.8, 4.3, 1);
      root.add(wash);
    }
  }
  const beacon = halo(field.homeX, 1.24, field.homeZ, 2.1, blue, 0.9);
  const target = new T.Mesh(new T.OctahedronGeometry(0.15), poles);
  target.position.set(field.homeX, 1.45, field.homeZ);
  root.add(target);
  const rim = new T.PointLight(0x62edff, 8, 4);
  rim.position.set(field.trapX - 1, 1.24, field.trapZ);
  root.add(rim);
  const core = new T.Group();
  core.add(
    new T.Mesh(
      new T.IcosahedronGeometry(0.37, 1),
      new T.MeshBasicMaterial({ color: 0xffb025, toneMapped: false }),
    ),
  );
  for (let i = 0; i < 3; i++) {
    const band = new T.Mesh(
      new T.TorusGeometry(0.46, 0.055, 6, 32),
      new T.MeshStandardMaterial({ color: 0xcd7433, metalness: 0.24, roughness: 0.47 }),
    );
    band.rotation.set((i * Math.PI) / 3, 0, i * 0.89);
    core.add(band);
  }
  root.add(core);
  const badge = new T.Group();
  const plaque = new T.Mesh(
    new T.CylinderGeometry(0.195, 0.195, 0.04, 20),
    new T.MeshBasicMaterial({ color: 0xffda7d }),
  );
  plaque.rotation.x = Math.PI / 2;
  badge.add(plaque);
  // The inscription is geometry, so no external fonts or textures have to load.
  const ink = new T.MeshBasicMaterial({ color: 0x40213c });
  function stroke(x: number, y: number, w: number, h: number) {
    const part = new T.Mesh(new T.BoxGeometry(w, h, 0.014), ink);
    part.position.set(x, y, 0.025);
    badge.add(part);
  }
  stroke(-0.109, 0, 0.032, 0.194);
  stroke(-0.065, 0.082, 0.1, 0.03);
  stroke(-0.065, 0.007, 0.1, 0.03);
  stroke(0.02, -0.026, 0.028, 0.128);
  stroke(0.11, -0.003, 0.027, 0.072);
  stroke(0.065, 0.032, 0.109, 0.027);
  stroke(0.065, -0.025, 0.109, 0.026);
  stroke(0.065, -0.083, 0.109, 0.027);
  root.add(badge);
  const fire = halo(0, 1.8, field.altar, 3.5, 0xff9d22, 0.85);
  const lightCore = new T.PointLight(0xff812b, 14, 5);
  root.add(lightCore);
  // Arc the magnetic field into the open ends of the horseshoe.
  const arcs = new T.Group();
  const electric = new T.MeshBasicMaterial({
    color: 0x89fdff,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  for (const sign of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const path = new T.QuadraticBezierCurve3(
        new T.Vector3(-1.3, 0.65 + k * 0.28, -10 - k),
        new T.Vector3(-1, 1.4 + sign * (1 + k * 0.47), -4 - k),
        new T.Vector3(field.trapX - 0.95, 1.38 + sign * 0.67, field.trapZ),
      );
      arcs.add(new T.Mesh(new T.TubeGeometry(path, 16, 0.022, 4, false), electric));
    }
  }
  root.add(arcs);
  const motes = new T.InstancedMesh(
    new T.OctahedronGeometry(0.032),
    new T.MeshBasicMaterial({ color: 0xffcd72, toneMapped: false }),
    128,
  );
  motes.frustumCulled = false;
  root.add(motes);
  const locations = Array.from({ length: 128 }, () => [rnd() * 16 - 8, rnd() * 5, rnd() * 45 - 32]);
  const matrix = new T.Matrix4();
  return {
    root: a.finish(),
    core,
    animate(t: number, awake: boolean, pull: number) {
      temple.animate(t, awake);
      core.rotation.y = t * 1.9;
      badge.visible = !awake;
      badge.position.copy(core.position);
      badge.position.z += 0.54;
      lightCore.position.copy(core.position);
      fire.position.copy(core.position);
      fire.scale.setScalar(core.scale.x < 1 ? 1.42 : 3.5);
      target.position.y = 1.48 + Math.sin(t * 3.3) * 0.12;
      target.rotation.y = t;
      beacon.visible = target.visible = core.position.x !== field.homeX || core.scale.x < 1;
      rim.intensity = 8 + pull * 38;
      arcs.visible = pull > 0;
      electric.opacity = pull;
      lamp.intensity = 49 + Math.sin(t * 9) * 3 + Math.sin(t * 13) * 2;
      poles.color.set(pull > 0 ? 0xffffff : blue);
      locations.forEach(([x, y, z], i) =>
        motes.setMatrixAt(
          i,
          matrix.makeTranslation(x + 0.4 * Math.sin(t + z), y + 0.26 * Math.sin(t * 1.4 + i), z),
        ),
      );
      motes.instanceMatrix.needsUpdate = true;
    },
  };
}
