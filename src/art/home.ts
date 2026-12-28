import * as T from 'three';
import type { LightPool } from '../render/lights.js';
import { ANVIL, BEARING, HOUSE, LAMP_POSTS, MILL, PARTNERS, SOCKETS, TRAP_D, TRAP_U, TRAPS, rng, toWorld } from '../sim/layout.js';
import { makeForge } from './forge.js';
import type { Flames } from './fx.js';
import { makeMotes } from './fx.js';
import { Batch, RIVER, canvasMap, clear } from './land.js';
import { bevelled } from './site.js';
import { surface, wetPath } from './surfaces.js';

export const CORE_COLOR = [0xff7a1e, 0xffe2a0, 0x46e0a0, 0x9fc4ff, 0xff3a26];
const UP = Math.PI / 2;

/** A sacred element: molten heart in three gimbal rings. */
export function makeCore(i: number, haze: T.Texture) {
  const g = new T.Group();
  const c = new T.Color(CORE_COLOR[i]);
  const heart = new T.Mesh(
    new T.IcosahedronGeometry(0.24, i === 3 ? 4 : 1),
    i === 3
      ? new T.MeshStandardMaterial({ color: 0xe6f0ff, metalness: 1, roughness: 0.06, emissive: c, emissiveIntensity: 0.25 })
      : new T.MeshStandardMaterial({ emissive: c, emissiveIntensity: 2.6, color: c, flatShading: true }),
  );
  g.add(heart);
  const band = surface('iron', [0xf4c785, 0xfff0d0, 0xe08a5a, 0xe8f0ff, 0x8a5a66][i], 0.45);
  band.metalness = 0.95;
  band.roughness = 0.24;
  const rings = [0, 1, 2].map((k) => {
    const ring = new T.Mesh(new T.TorusGeometry(0.29 + 0.038 * k, 0.026, 8, 40), band);
    ring.rotation.set(0.55 + k, k * 0.63, k * 0.82);
    ring.castShadow = true;
    g.add(ring);
    return ring;
  });
  const glow = new T.Sprite(
    new T.SpriteMaterial({ map: haze, color: c, transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false }),
  );
  glow.scale.setScalar(2.1);
  g.add(glow);
  return {
    root: g,
    animate(t: number) {
      heart.rotation.set(t * 0.68, t * 1.21, 0.5);
      rings.forEach((r, k) => {
        r.rotation.x = 0.55 + k + t * (0.5 + k * 0.23);
        r.rotation.y = k * 0.63 + t * (0.31 - k * 0.2);
      });
      if (i === 3) heart.scale.set(1 + 0.09 * Math.sin(t * 3), 1 + 0.09 * Math.sin(t * 3 + 2), 1 + 0.09 * Math.sin(t * 3 + 4));
    },
  };
}
export type Core = ReturnType<typeof makeCore>;

function runeMap() {
  const r = rng(8);
  return canvasMap(512, 512, (c) => {
    c.strokeStyle = 'white';
    c.lineWidth = 6;
    c.translate(256, 256);
    for (const R of [236, 206, 120]) {
      c.beginPath();
      c.arc(0, 0, R, 0, 7);
      c.stroke();
    }
    c.lineWidth = 5;
    for (let i = 0; i < 20; i++) {
      c.save();
      c.rotate((i / 20) * Math.PI * 2);
      c.translate(0, -221);
      c.beginPath();
      for (let k = 0; k < 4; k++) {
        const x = (r() - 0.5) * 20,
          y = (r() - 0.5) * 22;
        if (k) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.stroke();
      c.restore();
    }
    c.beginPath();
    for (let i = 0; i <= 5; i++) {
      const a = (i * 2 * Math.PI * 2) / 5 - UP;
      c.lineTo(Math.cos(a) * 200, Math.sin(a) * 200);
    }
    c.stroke();
  });
}
function blueprintMap() {
  return canvasMap(256, 1024, (c) => {
    c.strokeStyle = 'white';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(128, 20);
    c.lineTo(160, 90);
    c.lineTo(156, 700);
    c.lineTo(100, 700);
    c.lineTo(96, 90);
    c.closePath();
    c.stroke();
    c.beginPath();
    c.moveTo(128, 60);
    c.lineTo(128, 690);
    c.moveTo(20, 740);
    c.quadraticCurveTo(128, 690, 236, 740);
    c.quadraticCurveTo(128, 730, 20, 740);
    c.moveTo(112, 735);
    c.lineTo(112, 920);
    c.moveTo(144, 735);
    c.lineTo(144, 920);
    c.stroke();
    c.beginPath();
    c.arc(128, 950, 30, 0, 7);
    c.stroke();
    c.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      c.beginPath();
      c.arc(128, 160 + i * 115, 15, 0, 7);
      c.stroke();
      c.beginPath();
      c.moveTo(145, 160 + i * 115);
      c.lineTo(235, 140 + i * 115);
      c.stroke();
    }
  });
}

function gear(r: number, teeth: number, depth: number) {
  const s = new T.Shape();
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2,
      k = i % 4 < 2 ? 1 : 0.84;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * k, Math.sin(a) * r * k);
  }
  for (let i = 0; i < 5; i++) {
    const h = new T.Path(),
      a = (i / 5) * Math.PI * 2;
    h.absarc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.19, 0, 7, true);
    s.holes.push(h);
  }
  const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 10 });
  return g.translate(0, 0, -depth / 2);
}

export function makeHome(root: T.Object3D, lights: LightPool, flames: Flames) {
  const forge = makeForge();
  forge.position.set(HOUSE.x, 0, HOUSE.z);
  forge.rotation.y = HOUSE.yaw;
  root.add(forge);
  const inHouse = (x: number, y: number, z: number) => new T.Vector3(x, y, z).applyEuler(forge.rotation).add(forge.position);

  // Plaza: rings of cobble with a worn centre stone.
  const plaza = new T.Mesh(new T.CircleGeometry(6.1, 60, 0, Math.PI * 2), wetPath());
  {
    const { position: p, uv } = plaza.geometry.attributes;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 3.4, -p.getY(i) / 3.4);
  }
  plaza.rotation.x = -UP;
  plaza.position.y = -0.004;
  plaza.receiveShadow = true;
  root.add(plaza);

  const cube = bevelled();
  const cyl = new T.CylinderGeometry(0.5, 0.5, 1, 28);
  const stone = new Batch(cube, surface('rock', 0xeeeeee, 0.5), true, 99);
  const iron = new Batch(cube, surface('iron', 0x929798, 0.49), true, 99);
  const rod = new Batch(new T.CylinderGeometry(0.5, 0.5, 1, 12), surface('iron', 0x9aa0a4, 0.5), true, 99);
  const brass = new Batch(cyl, surface('iron', 0xfab567, 0.65), true, 99);
  const ashlar = new Batch(new T.CylinderGeometry(0.45, 0.5, 1, 28), surface('rock', 0xdfdada, 1.18), true, 99);
  const timber = new Batch(cube, surface('wood', 0xb59a80, 0.6), true, 99);
  const r = rng(12);
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2,
      x = Math.sin(a) * 6.15,
      z = -Math.cos(a) * 6.15;
    if (BEARING.some((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.38)) continue;
    if (!clear(x * 1.12, z * 1.12, 0)) continue;
    stone.add(x, 0.02, z, 0.72, 0.13 + r() * 0.09, 0.36, -a, 0, 0.04 * r(), 0.65 + 0.3 * r());
  }
  // Pedestals. Their collars light once a core rests on them.
  const collar = SOCKETS.map(([x, z], i) => {
    ashlar.add(x, 0.47, z, 0.72, 0.96, 0.72);
    for (const y of [0.13, 0.83, 1]) brass.add(x, y, z, 0.77, 0.08, 0.77);
    const m = new T.Mesh(new T.CylinderGeometry(0.385, 0.385, 0.055, 28, 1, true), new T.MeshBasicMaterial({ color: CORE_COLOR[i] }));
    m.position.set(x, 0.915, z);
    root.add(m);
    return m;
  });
  const socketLamp = SOCKETS.map(([x, z], i) => lights.add(x + 0.3, 1.75, z, CORE_COLOR[i], 0, 5));

  // Hearth, porch lantern and window light.
  const hearth = inHouse(2.13, 0.98, 3.55);
  const fire = flames.add(hearth.x, hearth.y, hearth.z, 1.6, 0xff8a30);
  const furnace = lights.add(hearth.x + 0.28, 1.56, hearth.z + 0.38, 0xff842b, 46, 11);
  const porch = inHouse(-1.5, 2.1, 4.1);
  lights.add(porch.x, porch.y, porch.z, 0xffb060, 9, 6);

  // Father's anvil, moved out where a sword can be made under the sky.
  const [ax, az] = ANVIL;
  ashlar.add(ax, 0.24, az, 0.7, 0.5, 0.7);
  iron.add(ax, 0.58, az, 0.34, 0.2, 0.26, 0.5);
  iron.add(ax, 0.77, az, 0.86, 0.2, 0.34, 0.5);
  rod.add(ax - 0.5, 0.78, az + 0.27, 0.13, 0.34, 0.13, 0.5, 0, UP);

  // Waterwheel on the river side of the cottage.
  const wheel = new T.Group();
  const wa = -96 * (Math.PI / 180);
  wheel.position.set(Math.sin(wa) * 15.4, -2.9, -Math.cos(wa) * 15.4);
  wheel.rotation.y = -wa;
  const spin = new T.Group();
  wheel.add(spin);
  {
    const wood = new Batch(cube, surface('wood', 0x8d7866, 0.6), true, 99);
    const R = 3.5;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      for (const s of [-1, 1]) {
        wood.add(Math.sin(a) * R * 0.5, Math.cos(a) * R * 0.5, s * 0.55, 0.12, R, 0.1, 0, 0, -a);
        wood.add(Math.sin(a) * R, Math.cos(a) * R, s * 0.55, (R * 6.4) / 16, 0.22, 0.12, 0, 0, -a);
      }
      wood.add(Math.sin(a) * (R + 0.16), Math.cos(a) * (R + 0.16), 0, 0.07, 0.62, 1.15, 0, 0, -a);
    }
    wood.add(0, 0, 0, 0.34, 0.34, 2.6);
    wood.mount(spin);
  }
  root.add(wheel);
  for (const s of [-1, 1]) {
    const p = new T.Vector3(0, 0.1, s * 1.05).applyEuler(wheel.rotation).add(wheel.position);
    timber.add(p.x, (p.y + RIVER) / 2, p.z, 0.32, p.y - RIVER + 0.6, 0.32, -wa);
  }

  // Windmill on the far shoulder of the rock (turns after helium).
  const mill = new T.Group();
  mill.position.set(MILL[0], 0, MILL[1]);
  root.add(mill);
  {
    const body = new T.Mesh(new T.CylinderGeometry(0.75, 1.15, 5.4, 10), surface('wall', 0xd8d2c4, 1.6));
    body.position.y = 2.7;
    const roof = new T.Mesh(new T.ConeGeometry(1.05, 1.3, 10), surface('roof', 0xb8b8c4, 1.4));
    roof.position.y = 6;
    for (const m of [body, roof]) {
      m.castShadow = m.receiveShadow = true;
      mill.add(m);
    }
  }
  const sails = new T.Group();
  sails.position.set(0, 5, 1.12);
  const millTurn = new T.Group();
  millTurn.rotation.y = 0.9;
  mill.add(millTurn);
  millTurn.add(sails);
  {
    const wood = new Batch(cube, surface('wood', 0x9b8672, 0.6), true, 99);
    const cloth = surface('cloth', 0xc9b89a, 2);
    cloth.side = T.DoubleSide;
    for (let i = 0; i < 4; i++) {
      const a = i * UP;
      wood.add(Math.sin(a) * 1.5, Math.cos(a) * 1.5, 0, 0.09, 3, 0.09, 0, 0, -a);
      for (let j = 0; j < 5; j++) {
        const d = 0.8 + j * 0.5;
        wood.add(Math.sin(a) * d + Math.cos(a) * 0.26, Math.cos(a) * d - Math.sin(a) * 0.26, 0, 0.56, 0.04, 0.04, 0, 0, -a);
      }
      const sail = new T.Mesh(new T.PlaneGeometry(0.52, 2.2), cloth);
      sail.position.set(Math.sin(a) * 1.8 + Math.cos(a) * 0.27, Math.cos(a) * 1.8 - Math.sin(a) * 0.27, 0.02);
      sail.rotation.z = -a;
      sail.castShadow = true;
      sails.add(sail);
    }
    wood.mount(sails);
  }

  // --- What each element gives back -------------------------------------------------------------
  const stages = [0, 1, 2, 3, 4].map(() => {
    const g = new T.Group();
    root.add(g);
    return g;
  });
  // Iron: gears on the workshop wall.
  const gearMat = surface('iron', 0xd9a066, 1.5);
  gearMat.metalness = 0.9;
  const gears = [
    [3.72, 1.62, 0.44, 13],
    [3.98, 2.32, 0.31, 9],
    [3.36, 2.5, 0.35, 10],
  ].map(([x, y, R, n]) => {
    const m = new T.Mesh(gear(R, n, 0.09), gearMat);
    const p = inHouse(x, y, 3.32);
    m.position.copy(p);
    m.rotation.order = 'YXZ';
    m.rotation.y = HOUSE.yaw;
    m.castShadow = true;
    stages[0].add(m);
    return m;
  });
  // Helium: paper lanterns rising over the plaza.
  const lanternG = new T.LatheGeometry(
    [[0.02, 0], [0.16, 0.02], [0.27, 0.2], [0.33, 0.42], [0.27, 0.62], [0.12, 0.72], [0.01, 0.73]].map(([a, b]) => new T.Vector2(a, b)),
    12,
  );
  const lanternMat = new T.MeshBasicMaterial({ vertexColors: true });
  {
    const p = lanternG.attributes.position,
      c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const k = Math.pow(1 - p.getY(i) / 0.75, 1.6);
      c.set([0.42 + 2.3 * k, 0.13 + 1.15 * k, 0.03 + 0.34 * k], i * 3);
    }
    lanternG.setAttribute('color', new T.BufferAttribute(c, 3));
  }
  const lanterns = Array.from({ length: 12 }, (_, i) => {
    const m = new T.Mesh(lanternG, lanternMat);
    const a = i * 0.93,
      d = 3 + ((i * 2.7) % 6.5);
    m.userData = { x: Math.sin(a) * d, z: Math.cos(a) * d, y: 4.6 + ((i * 1.37) % 3.6) };
    stages[1].add(m);
    return m;
  });
  const lanternLamp = lights.add(0, 5, 0, 0xffb457, 0, 13);
  // Copper: lamp posts around the plaza.
  const lampGlass = new T.MeshStandardMaterial({ color: 0x9fb8b0, roughness: 0.12, emissive: 0x7dffcc, emissiveIntensity: 0 });
  const poleMat = surface('iron', 0x6fae98, 1),
    capMat = surface('iron', 0xd08a5a, 1);
  const posts = LAMP_POSTS.map(([x, z], i) => {
    // They stand dark all night until copper brings them back.
    const bulb = new T.Mesh(new T.SphereGeometry(0.15, 20, 14), lampGlass);
    bulb.position.set(x, 3.05, z);
    const post = new T.Mesh(new T.CylinderGeometry(0.045, 0.085, 2.9, 14), poleMat);
    post.position.set(x, 1.45, z);
    const foot = new T.Mesh(new T.CylinderGeometry(0.13, 0.19, 0.3, 14), poleMat);
    foot.position.set(x, 0.15, z);
    const cap = new T.Mesh(new T.ConeGeometry(0.3, 0.24, 16), capMat);
    cap.position.set(x, 3.32, z);
    for (const m of [bulb, post, foot, cap]) {
      m.castShadow = m.receiveShadow = m !== bulb;
      root.add(m);
    }
    return lights.add(x, 2.9, z, 0x9df5d0, 0, 7 + i * 0.1);
  });
  // Gallium: bright metal running from every pedestal to the anvil.
  const silver = new T.MeshStandardMaterial({ color: 0xe8f2ff, metalness: 1, roughness: 0.08, emissive: 0x5f8dff, emissiveIntensity: 0.5 });
  SOCKETS.forEach(([x, z], i) => {
    const mid = new T.Vector3((x + ax) / 2 + 0.9 + i * 0.12, 0.012, (z + az) / 2);
    const curve = new T.QuadraticBezierCurve3(new T.Vector3(x + 0.38, 0.012, z), mid, new T.Vector3(ax + 0.35, 0.012, az - 0.2));
    const m = new T.Mesh(new T.TubeGeometry(curve, 24, 0.035, 5), silver);
    m.scale.y = 0.5;
    stages[3].add(m);
  });
  // Neon: the inscription wakes and draws the sword.
  const runes = runeMap();
  const glowMat = (map: T.Texture, color: number) =>
    new T.MeshBasicMaterial({ map, color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
  const circle = new T.Mesh(new T.PlaneGeometry(4.6, 4.6), glowMat(runes, 0xff4a2a));
  circle.rotation.x = -UP;
  circle.position.set(ax, 0.02, az);
  const plan = new T.Mesh(new T.PlaneGeometry(0.8, 3.2), glowMat(blueprintMap(), 0xff5a34));
  plan.position.set(ax - 0.4, 2.9, az - 0.6);
  stages[4].add(circle, plan);

  // --- Traps ------------------------------------------------------------------------------------
  const trapRoot: T.Group[] = [],
    device: T.Group[] = [],
    ring: T.Mesh[] = [];
  const trapLamp = TRAPS.map(([x, z], i) => lights.add(x, 1.5, z, [0x6addff, 0xffe0a0, 0x7dffd0, 0xffa04a, 0xff4030][i], 0, 7));
  const beams = new T.MeshBasicMaterial({ color: new T.Color(1.6, 3, 3.6), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  const jars: T.Object3D[] = [];
  for (let i = 0; i < 5; i++) {
    const g = new T.Group();
    g.position.set(TRAPS[i][0], 0, TRAPS[i][1]);
    g.rotation.y = -BEARING[i];
    root.add(g);
    trapRoot.push(g);
    const [wx, wz] = TRAPS[i];
    ashlar.add(wx, 0.12, wz, 2.05, 0.3, 2.05);
    brass.add(wx, 0.28, wz, 1.72, 0.06, 1.72);
    const m = new T.Mesh(new T.PlaneGeometry(2.9, 2.9), glowMat(runes, CORE_COLOR[i]));
    m.rotation.x = -UP;
    m.position.y = 0.335;
    g.add(m);
    ring.push(m);
    const d = new T.Group();
    g.add(d);
    device.push(d);
    const S = surface('iron', 0x9aa2a8, 0.5),
      B = surface('iron', 0xf2b06a, 0.65);
    B.metalness = 0.9;
    B.roughness = 0.3;
    const add = (geo: T.BufferGeometry, mat: T.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
      const o = new T.Mesh(geo, mat);
      o.position.set(x, y, z);
      o.rotation.set(rx, ry, rz);
      o.castShadow = o.receiveShadow = !(mat instanceof T.MeshBasicMaterial);
      d.add(o);
      return o;
    };
    if (i === 0) {
      // Horseshoe magnet with copper windings, poles toward the road (-u).
      add(new T.BoxGeometry(0.52, 1.39, 0.76), S, 0.25, 1.05, 0);
      for (const s of [-1, 1]) {
        const y = 1.2 + s * 0.49;
        add(new T.BoxGeometry(1.11, 0.42, 0.46), S, -0.22, y, 0);
        for (let j = 0; j < 9; j++) add(new T.TorusGeometry(0.31, 0.034, 6, 22), B, -0.62 + j * 0.072, y, 0, 0, UP, 0);
        add(new T.CylinderGeometry(0.31, 0.31, 0.06, 22), beams, -0.8, y, 0, 0, 0, UP);
      }
    } else if (i === 1) {
      // Bellows, brass horn and hanging jars.
      add(new T.CylinderGeometry(0.12, 0.16, 2.6, 8), S, 0.55, 1.5, 0);
      add(new T.CylinderGeometry(0.62, 0.16, 1.1, 20, 1, true), B, -0.55, 1.35, 0, 0, 0, UP);
      const lea = surface('leather', 0xe0c8b0, 2);
      lea.color.setRGB(2.6, 2.2, 2);
      for (let j = 0; j < 5; j++) add(new T.TorusGeometry(0.38 - j * 0.02, 0.09, 8, 20), lea, 0.12 + j * 0.13, 1.35, 0, 0, UP, 0);
      const glass = new T.MeshStandardMaterial({ color: 0xbfe4ff, transparent: true, opacity: 0.22, roughness: 0.04, metalness: 0.2, side: T.DoubleSide, depthWrite: false });
      for (const s of [-1, 0, 1]) {
        add(new T.CylinderGeometry(0.012, 0.012, 0.5, 4), S, 0.55 + s * 0.02, 2.6, s * 0.62);
        const jar = add(new T.SphereGeometry(0.27, 16, 12), glass, 0.55, 2.15, s * 0.62);
        add(new T.CylinderGeometry(0.13, 0.13, 0.08, 12), B, 0.55, 2.43, s * 0.62);
        jars.push(jar);
      }
      add(new T.BoxGeometry(0.08, 0.08, 1.5), S, 0.55, 2.85, 0);
    } else if (i === 2) {
      // Twin rune pillars: one here, its partner across the road.
      for (const x of [0, -2 * TRAP_U]) {
        add(new T.CylinderGeometry(0.3, 0.42, 1.9, 6), surface('rock', 0xe6d2b4, 1.2), x, 1.15, 0);
        for (let j = 0; j < 4; j++) add(new T.TorusGeometry(0.36 - j * 0.02, 0.045, 8, 24), B, x, 0.6 + j * 0.36, 0, UP, 0, 0);
        add(new T.IcosahedronGeometry(0.23, 1), new T.MeshBasicMaterial({ color: new T.Color(0.9, 3.4, 2.4) }), x, 2.34, 0);
      }
    } else if (i === 3) {
      // Heat lamp over a stone basin.
      add(new T.CylinderGeometry(0.07, 0.1, 2.7, 8), S, 0.6, 1.5, 0);
      add(new T.BoxGeometry(1.5, 0.08, 0.08), S, -0.1, 2.8, 0);
      add(new T.CylinderGeometry(0.16, 0.62, 0.5, 20, 1, true), B, -0.8, 2.5, 0);
      add(new T.SphereGeometry(0.2, 14, 10), new T.MeshBasicMaterial({ color: new T.Color(4.5, 1.9, 0.6) }), -0.8, 2.36, 0);
      add(new T.CylinderGeometry(0.86, 0.6, 0.4, 24, 1, true), surface('rock', 0xc8d0dc, 1), -0.5, 0.5, 0);
      add(new T.CircleGeometry(0.8, 24), silver, -0.5, 0.62, 0, -UP);
    } else {
      // Electric rune fence on both verges.
      const neon = new T.MeshBasicMaterial({ color: new T.Color(4.6, 0.55, 0.32) });
      for (const x of [0, -2 * TRAP_U]) {
        for (const z of [-1, 0, 1]) add(new T.CylinderGeometry(0.06, 0.09, 1.9, 7), S, x, 1.1, z * 0.9);
        for (const y of [0.7, 1.15, 1.6]) {
          const c = new T.CatmullRomCurve3(Array.from({ length: 9 }, (_, k) => new T.Vector3(0, 0.07 * Math.sin(k * 2.2 + y * 5), (k / 8 - 0.5) * 1.9)));
          add(new T.TubeGeometry(c, 30, 0.026, 6), neon, x, y, 0);
        }
      }
    }
  }
  for (const [x, z] of PARTNERS) {
    ashlar.add(x, 0.1, z, 1, 0.26, 1);
    brass.add(x, 0.235, z, 0.84, 0.05, 0.84);
  }
  // Arcs used by whichever trap fires.
  const arcs = Array.from({ length: 6 }, () => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(16 * 3), 3));
    const l = new T.Line(g, new T.LineBasicMaterial({ color: new T.Color(3, 5, 6), transparent: true, blending: T.AdditiveBlending }));
    l.visible = l.frustumCulled = false;
    root.add(l);
    return l;
  });

  for (const b of [stone, iron, rod, brass, ashlar, timber]) b.mount(root);

  // Apples by the door (they keep going missing).
  const crate = new T.Group();
  const cp = inHouse(-3.7, 0, 4.15);
  crate.position.copy(cp);
  crate.rotation.y = HOUSE.yaw + 0.2;
  {
    const wood = new Batch(cube, surface('wood', 0xb89a78, 1), true, 99);
    for (const [x, y, z, w, h, d] of [[0, 0.2, 0.24, 0.62, 0.3, 0.04], [0, 0.2, -0.24, 0.62, 0.3, 0.04], [0.3, 0.2, 0, 0.04, 0.3, 0.5], [-0.3, 0.2, 0, 0.04, 0.3, 0.5], [0, 0.05, 0, 0.6, 0.04, 0.48]])
      wood.add(x, y, z, w, h, d);
    wood.mount(crate);
    const red = new T.MeshStandardMaterial({ color: 0x7c1410, roughness: 0.42 });
    const ag = new T.SphereGeometry(0.052, 18, 14);
    for (let i = 0; i < 32; i++) {
      const a = new T.Mesh(ag, red);
      a.position.set(((i % 6) - 2.5) * 0.098 + 0.02 * Math.sin(i * 9), 0.29 + (i > 23 ? 0.075 : 0), (Math.floor(i / 6) % 4 - 1.5) * 0.105);
      a.castShadow = true;
      crate.add(a);
    }
  }
  root.add(crate);

  const flies = makeMotes(130, (q) => {
    const a = q() * 6.28,
      d = 4 + q() * 9;
    return [Math.sin(a) * d, 0.35 + q() * 1.6, Math.cos(a) * d];
  }, 0xc8ff7a, 0.055, 'firefly');
  const chimney = inHouse(2.13, 5.4, 1.9);
  const smoke = makeMotes(26, () => [chimney.x, chimney.y, chimney.z], 0x2b3446, 1.5, 'ember');
  const embers = makeMotes(44, (q) => [hearth.x + (q() - 0.5) * 0.4, hearth.y, hearth.z + (q() - 0.5) * 0.3], 0xff9a3c, 0.03, 'ember');
  root.add(flies.mesh, smoke.mesh, embers.mesh);

  const grow = [0, 0, 0, 0, 0],
    placed = [0, 0, 0, 0, 0],
    flash = [0, 0, 0, 0, 0];
  const at = new T.Vector3();
  return {
    forge,
    hearth,
    trapRoot,
    jars,
    inHouse,
    flies,
    crate,
    flash,
    animate(
      t: number,
      dt: number,
      s: { stored: boolean[]; traps: boolean[]; ready: number; cool: number[]; restored: number; victim: (number[] | undefined)[]; dawn: number },
    ) {
      for (let i = 0; i < 5; i++) {
        const k = 1 - Math.exp(-dt * 1.6);
        grow[i] += (Number(s.restored > i) - grow[i]) * k;
        placed[i] += (Number(s.traps[i]) - placed[i]) * (1 - Math.exp(-dt * 5));
        stages[i].visible = grow[i] > 0.01;
        device[i].visible = placed[i] > 0.01;
        device[i].scale.set(1, Math.max(0.01, placed[i]), 1);
        flash[i] = Math.max(0, flash[i] - dt * 1.5);
        const wake = s.ready === i;
        const mat = ring[i].material as T.MeshBasicMaterial;
        mat.opacity = wake ? 0.75 + 0.25 * Math.sin(t * 5) : s.traps[i] ? 0.25 + 0.35 * (1 - s.cool[i]) + flash[i] : 0.05;
        ring[i].rotation.z = t * (wake ? 0.6 : 0.12);
        trapLamp[i].power = (wake ? 9 : s.traps[i] ? 5 * (1 - s.cool[i] * 0.7) : 0) + flash[i] * 55;
        collar[i].visible = s.stored[i] || s.ready === i + 10;
        socketLamp[i].power = s.stored[i] ? 7 : 0;
      }
      const live = 0.35 + 0.65 * grow[0];
      flames.power(fire, live);
      furnace.power = (44 + 5 * Math.sin(t * 12) + 3 * Math.sin(t * 7.3)) * live * live;
      spin.rotation.z = -t * (0.16 + 0.35 * grow[0]);
      sails.rotation.z = t * (0.03 + 0.9 * grow[1]);
      gears.forEach((g, i) => (g.rotation.z = (i === 1 ? -1.45 : i === 2 ? -1.3 : 1) * t * 0.7 * grow[0] + (i === 1 ? 0.2 : 0)));
      lanterns.forEach((m, i) => {
        const u = m.userData as { x: number; y: number; z: number };
        m.position.set(u.x + 0.3 * Math.sin(t * 0.4 + i), u.y * grow[1] + 0.25 * Math.sin(t * 0.6 + i * 2), u.z + 0.3 * Math.cos(t * 0.37 + i));
        m.scale.setScalar(0.15 + 0.5 * grow[1]);
      });
      lanternLamp.power = 16 * grow[1] * (1 - s.dawn);
      posts.forEach((l, i) => (l.power = 15 * grow[2] * (1 - s.dawn) * (Math.sin(t * 31 + i * 9) > 0.985 ? 0.3 : 1)));
      lampGlass.emissiveIntensity = 3.2 * grow[2] * (1 - s.dawn);
      silver.emissiveIntensity = 0.35 + 0.25 * Math.sin(t * 2);
      (circle.material as T.MeshBasicMaterial).opacity = 0.5 * grow[4];
      circle.rotation.z = t * 0.1;
      (plan.material as T.MeshBasicMaterial).opacity = (0.65 + 0.2 * Math.sin(t * 2.2)) * grow[4] * (1 - s.dawn);
      plan.position.y = 2.9 + 0.07 * Math.sin(t);
      flies.uniforms.uPower.value = (0.25 + 0.15 * s.restored) * (1 - s.dawn);
      // A firing trap ties itself to its catch with crackling light.
      const hot = flash.findIndex((f) => f > 0.05);
      arcs.forEach((a, k) => {
        a.visible = hot >= 0 && !!s.victim[hot];
        if (!a.visible) return;
        const v = s.victim[hot]!;
        const [fx, fz] = hot === 2 && k % 2 ? toWorld(2, -TRAP_U, TRAP_D) : [TRAPS[hot][0], TRAPS[hot][1]];
        const y0 = hot === 3 ? 2.3 : hot === 2 ? 2.3 : 1.3;
        const p = a.geometry.attributes.position;
        for (let j = 0; j < 16; j++) {
          const q = j / 15,
            w = Math.sin(q * Math.PI) * 0.34;
          at.set(fx + (v[0] - fx) * q, y0 + (v[1] - y0) * q, fz + (v[2] - fz) * q);
          p.setXYZ(j, at.x + (Math.random() - 0.5) * w, at.y + (Math.random() - 0.5) * w, at.z + (Math.random() - 0.5) * w);
        }
        p.needsUpdate = true;
        (a.material as T.LineBasicMaterial).color.set(CORE_COLOR[hot]).multiplyScalar(3).addScalar(0.8);
        (a.material as T.LineBasicMaterial).opacity = Math.min(1, flash[hot] * 1.4);
      });
    },
  };
}
