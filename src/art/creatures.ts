import * as T from 'three';
import { Pattern, warhammer } from './actors.js';
import { Body, Cape, dress, model } from './cast.js';
import { NOISE, patch, surface, weather } from './surfaces.js';

const { sin, cos, PI, max, min } = Math;
const tau = PI * 2;
const glow = (r: number, g: number, b: number) => new T.MeshBasicMaterial({ color: new T.Color(r, g, b), side: T.DoubleSide });
const skin = (opts: T.MeshStandardMaterialParameters) => new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, ...opts });
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = min(1, max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mirror = () => new T.MeshStandardMaterial({ color: 0xdfe9f7, metalness: 1, roughness: 0.07, side: T.DoubleSide, envMapIntensity: 1.7 });

/** Compressed models store small integers. Turn a mesh into plain metres before reshaping it. */
function unpack(mesh: T.Mesh) {
  const src = mesh.geometry as T.BufferGeometry,
    out = new T.BufferGeometry(),
    v = new T.Vector3(),
    normal = new T.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const n = src.attributes.position.count,
    P = new Float32Array(n * 3),
    N = new Float32Array(n * 3),
    U = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(mesh.matrixWorld).toArray(P, i * 3);
    v.fromBufferAttribute(src.attributes.normal, i).applyMatrix3(normal).normalize().toArray(N, i * 3);
    U[i * 2] = src.attributes.uv.getX(i);
    U[i * 2 + 1] = src.attributes.uv.getY(i);
  }
  out.setAttribute('position', new T.BufferAttribute(P, 3));
  out.setAttribute('normal', new T.BufferAttribute(N, 3));
  out.setAttribute('uv', new T.BufferAttribute(U, 2));
  out.setIndex(src.index!.clone());
  return out;
}

/** Living shadow: the sculpt's own detail in near-black, a cold rim, and smoke eating at the edges. */
function shade(mat: T.MeshStandardMaterial, rim: T.Color, dark: number, smoke: number) {
  const m = mat.clone();
  m.transparent = false;
  const uniforms = { uRim: { value: rim }, uDark: { value: dark }, uSmoke: { value: smoke }, uTime: weather.time };
  m.userData.uniforms = uniforms;
  patch(m, 'shade', (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uRim; uniform float uDark,uSmoke,uTime; varying vec3 vRest; ${NOISE}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {float l=dot(diffuseColor.rgb,vec3(.3,.55,.15)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(l)*vec3(.34,.32,.42),uDark)*mix(1.,.62,uDark);}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {float f=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.6);
        float n=fbm(gl_FragCoord.xy*.012+vec2(0.,-uTime*.6)); totalEmissiveRadiance+=uRim*f*(.35+1.3*n);
        if(uSmoke>0.&&f>.62&&n<uSmoke)discard;}`,
      );
  });
  return m;
}

const RIM = [0xff8a4a, 0xffd890, 0x4affc0, 0x86b4ff, 0xff4030];
const EYES: [number, number, number][] = [[6, 2.2, 0.6], [5, 3.6, 1.4], [1.2, 6, 3.8], [1.8, 3.2, 6.4], [6.4, 0.9, 0.6]];
export type ImpPose = { run: number; gait: number; held: number; dangle: boolean; carry: boolean; sit: boolean; knock: number; wave: number };
const REST: ImpPose = { run: 0, gait: 0, held: 0, dangle: false, carry: false, sit: false, knock: 0, wave: 0 };

export type Imp = { root: T.Group; kind: number; animate(t: number, pose?: Partial<ImpPose>): void };
/** A stolen shadow in the Hollow King's livery: horned, long-eared, knee-high and guilty. */
export function makeImp(kind: number, ribbon = false): Imp {
  return ribbon ? makeRibbon() : makeDemon(kind);
}
const hides: T.Material[][] = [];
const bone = (m: T.MeshStandardMaterial) => {
  m.metalness = 0;
  m.roughness = 0.62;
  m.side = T.DoubleSide;
  // Old bone: stained in every hollow, dry on the ridges.
  m.color.setRGB(0.62, 0.56, 0.47);
};
/** Lay a scanned skull out facing +Z, centred, `width` metres across. */
function mount(src: T.Object3D, width: number) {
  const g = new T.Group(),
    m = src.clone(true);
  m.position.set(0, 0, 0);
  g.add(m);
  g.updateMatrixWorld(true);
  const b = new T.Box3().setFromObject(m, true),
    k = width / (b.max.x - b.min.x);
  m.scale.multiplyScalar(k);
  m.position.copy(b.getCenter(new T.Vector3()).multiplyScalar(-k));
  m.traverse((o) => {
    o.castShadow = o.receiveShadow = true;
  });
  return g;
}
/** Where the sockets are on each skull, as x, y, z offsets from its centre, and how wide it sits. */
const SKULL: { width: number; eye: [number, number, number]; size: number; at: [number, number, number]; tilt: number }[] = [
  { width: 0.37, eye: [0.082, 0.05, 0.05], size: 0.03, at: [0, 0.1, 0.15], tilt: 0.25 }, // wolf
  { width: 0.4, eye: [0.09, 0.045, 0.1], size: 0.034, at: [0, 0.09, 0.14], tilt: 0.2 }, // cougar
  { width: 0.72, eye: [0.1, -0.03, 0.11], size: 0.03, at: [0, 0.25, 0.16], tilt: 0.3 }, // caribou
  { width: 0.41, eye: [0.085, 0.04, 0.1], size: 0.03, at: [0, 0.09, 0.15], tilt: 0.22 }, // bear
  { width: 0.5, eye: [0.11, -0.04, 0.1], size: 0.03, at: [0, 0.26, 0.15], tilt: 0.3 }, // horned deer
];
function makeDemon(kind: number): Imp {
  const body = new Body('imp', 1.5, {
    onReady(b) {
      const keep = (hides[kind] ??= []);
      b.meshes.forEach((m, n) => (m.material = keep[n] ??= shade(m.material as T.MeshStandardMaterial, new T.Color(RIM[kind]).multiplyScalar(0.34), 0.8, 0.3)));
      const h = b.slot('head');
      if (h) h.scale.setScalar(0.55);
    },
  });
  const { width, eye, size, at, tilt } = SKULL[kind];
  const face = new T.Group();
  face.position.set(...at);
  face.rotation.x = tilt;
  body.follow('head').add(face);
  const fire = glow(...EYES[kind]);
  const eyes = [-1, 1].map((s) => {
    const e = new T.Mesh(new T.SphereGeometry(size * 0.62, 14, 10), fire);
    e.position.set(s * eye[0] * 0.92, eye[1], eye[2] - 0.012);
    face.add(e);
    return e;
  });
  void model('skulls').then((sk) => {
    const src = sk?.scene.getObjectByName('skull_' + kind);
    if (!src) return;
    src.traverse((o) => {
      if (o instanceof T.Mesh) bone(o.material as T.MeshStandardMaterial);
    });
    face.add(mount(src, width));
  });
  return {
    root: body.root,
    kind,
    animate(t, pose = {}) {
      const p = { ...REST, ...pose };
      const { rig } = body;
      rig.animate(t, p.run * 3.6, p.gait, false, 0, 0);
      // Prowling: weight forward, head low and hunting, claws open.
      const hunch = 0.42 + 0.22 * p.run + 0.03 * sin(t * 2.1);
      rig.hips.position.y -= 0.05;
      rig.spine.rotation.x += p.dangle ? -0.3 : hunch;
      rig.head.rotation.x -= p.dangle ? 0 : hunch * 0.85 + 0.12 * sin(t * 0.9);
      rig.head.rotation.y += 0.35 * sin(t * 0.8 + kind) * (1 - p.run);
      rig.head.rotation.z = 0.12 * sin(t * 1.3 + kind);
      for (const { arm, elbow, thigh, knee, s } of rig.sides) {
        arm.rotation.x -= 0.35 + 0.35 * p.run;
        arm.rotation.z += s * (0.22 + 0.05 * sin(t * 1.7));
        elbow.rotation.x -= 0.35;
        if (p.carry) {
          arm.rotation.set(-1.5 - hunch, 0, s * 0.12);
          elbow.rotation.set(-0.95, 0, -s * 0.25);
        }
        if (p.dangle) {
          arm.rotation.set(-0.6 + 0.6 * sin(t * 15 + s), 0, s * (1.3 + 0.5 * sin(t * 13)));
          thigh.rotation.x = 0.5 * sin(t * 16 + s * 1.5);
          knee.rotation.x = 0.7;
        }
        if (p.knock) {
          arm.rotation.set(-1.35, 0, s * 0.05);
          elbow.rotation.set(-0.45 - 0.3 * sin(t * 8 + s), 0, 0);
        }
      }
      body.settle();
      eyes.forEach((e) => e.scale.setScalar(1 + 0.15 * sin(t * 11 + kind) * sin(t * 3.1)));
    },
  };
}
/** The one with the ribbon. Look closely: it is the size of a little girl. */
function makeRibbon(): Imp {
  const body = new Body('sister', 1.04, {
    onReady(b) {
      const rim = new T.Color(0x8fa6ff).multiplyScalar(0.55);
      for (const m of b.meshes) {
        const name = ((m.material as T.Material).name ?? '') as string;
        m.material = name === 'eyes' ? glow(3.4, 3.8, 5) : shade(m.material as T.MeshStandardMaterial, rim, 1, 0.42);
        (m.material as T.MeshStandardMaterial).vertexColors = false;
        if (name !== 'eyes') (m.material as T.MeshStandardMaterial).color.setRGB(0.09, 0.085, 0.12);
      }
    },
  });
  const head = body.follow('head');
  const horn = new T.MeshStandardMaterial({ color: 0x2a2228, roughness: 0.5 });
  for (const s of [-1, 1]) {
    const h = new T.Mesh(new T.ConeGeometry(0.019, 0.1, 8), horn);
    h.position.set(s * 0.045, 0.145, 0.025);
    h.rotation.z = -s * 0.35;
    head.add(h);
  }
  const bow = makeBow(1.15);
  bow.position.set(0.07, 0.117, 0.005);
  bow.rotation.set(0.1, 0.75, -0.62);
  head.add(bow);
  return {
    root: body.root,
    kind: 4,
    animate(t, pose = {}) {
      const p = { ...REST, ...pose };
      const { rig } = body;
      rig.animate(t, p.run * 3, p.gait, false, 0, 0);
      if (p.sit) {
        rig.hips.position.y = 0.34;
        rig.spine.rotation.x = 0.16;
        for (const { thigh, knee, ankle, arm, elbow, s } of rig.sides) {
          thigh.rotation.set(-1.95, 0, s * 0.12);
          knee.rotation.x = 2.2;
          ankle.rotation.x = -0.25;
          arm.rotation.set(-0.85, 0, -s * 0.12);
          elbow.rotation.set(-0.9, 0, -s * 0.5);
        }
      }
      const [r, l] = rig.sides;
      if (p.carry) for (const { arm, elbow, s } of rig.sides) {
        arm.rotation.set(-1.2, 0, s * 0.1);
        elbow.rotation.set(-1.1, 0, -s * 0.35);
      }
      if (p.knock) {
        r.arm.rotation.set(-1.5, 0, -0.1);
        r.elbow.rotation.x = -0.55 - 0.45 * max(0, sin(t * 14));
      }
      if (p.wave) {
        l.arm.rotation.set(0, 0, 2.5);
        l.elbow.rotation.set(0, 0, 0.3 + 0.4 * sin(t * 8));
      }
      rig.head.rotation.y += 0.18 * sin(t * 0.7) * (1 - p.run);
      body.settle();
    },
  };
}
function makeBow(k = 1) {
  const g = new T.Group();
  const red = new T.MeshStandardMaterial({ color: 0xb3121c, roughness: 0.45, side: T.DoubleSide, emissive: 0x2a0306 });
  // A strip of silk, `at` gives its centre line and `wide` its half width.
  const silk = (n: number, at: (t: number) => T.Vector3, wide: (t: number) => number, out: T.Vector3) => {
    const pos: number[] = [],
      idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const p = at(i / n),
        w = wide(i / n);
      for (let j = -2; j <= 2; j++) pos.push(p.x + (out.x * w * j) / 2, p.y + (out.y * w * j) / 2 + 0.0012 * (4 - j * j) * 0.25, p.z + (out.z * w * j) / 2);
      if (i < n) for (let j = 0; j < 4; j++) {
        const k = i * 5 + j;
        idx.push(k, k + 1, k + 5, k + 1, k + 6, k + 5);
      }
    }
    const q = new T.BufferGeometry();
    q.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    q.setIndex(idx);
    q.computeVertexNormals();
    g.add(new T.Mesh(q, red));
  };
  const deep = new T.Vector3(0, 0, 1),
    flat = new T.Vector3(1, 0, 0);
  for (const s of [-1, 1]) {
    // Loop: out along the top, round, and back underneath to the knot.
    silk(26, (t) => {
      const a = t * tau;
      return new T.Vector3(s * 0.027 * (1 - cos(a)), 0.0165 * sin(a) * (1 - 0.25 * cos(a)) + 0.006 * (1 - cos(a)), 0);
    }, (t) => 0.004 + 0.0115 * sin(PI * t), deep);
    silk(14, (t) => new T.Vector3(s * (0.004 + 0.026 * t + 0.004 * sin(t * 6)), -0.074 * t, 0.004 + 0.006 * sin(t * 5)), (t) => 0.004 + 0.006 * t, flat);
  }
  g.add(new T.Mesh(new T.SphereGeometry(0.0085, 14, 12), red));
  g.scale.setScalar(k);
  g.traverse((o) => (o.castShadow = true));
  return g;
}

/** The young blacksmith: leather yoke and tunic, a red hood and cape cut from real moving cloth. */
export function makeSmith() {
  const body = new Body('smith', 1.8, {
    armed: true,
    onReady(b) {
      for (const m of b.meshes) {
        const mat = m.material as T.MeshStandardMaterial;
        mat.side = T.DoubleSide;
        mat.metalness = 0;
        mat.roughness = Math.max(0.55, mat.roughness);
        mat.color.setRGB(1.5, 1.32, 1.2);
      }
    },
  });
  const cloth = surface('cloth', 0xffffff, 3);
  cloth.color.setRGB(0.42, 0.028, 0.026);
  cloth.side = T.DoubleSide;
  cloth.normalScale.setScalar(0.7);
  patch(cloth, 'wool', (s) => {
    // Worn thread and grime instead of one flat red.
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace('#include <map_fragment>', '#include <map_fragment>\n{float w=fbm(vMapUv*4.);diffuseColor.rgb*=.5+.9*w;}');
  });
  const chest = body.follow('chest'),
    head = body.follow('head');
  const hood = drape(cloth, 'hood');
  head.add(hood);
  const scarf = drape(cloth, 'scarf');
  chest.add(scarf);
  const pins = (i: number, n: number) => {
    const u = i / (n - 1) - 0.5;
    return new T.Vector3(u * 0.46, 0.21 - 0.05 * Math.pow(abs2(u) * 2, 2), -0.138 + 0.1 * Math.pow(abs2(u) * 2, 2));
  };
  const cape = new Cape(pins, chest, cloth);
  const world = new T.Group();
  body.root.add(world);
  world.add(cape.mesh);
  // Clasps
  const brass = surface('iron', 0xffc070, 1);
  brass.metalness = 1;
  brass.roughness = 0.28;
  for (const s of [-1, 1]) {
    const c = new T.Mesh(new T.TorusGeometry(0.024, 0.0075, 10, 24), brass);
    c.position.set(s * 0.2, 0.15, 0.065);
    c.rotation.y = s * 0.7;
    c.castShadow = true;
    chest.add(c);
  }
  const hand = body.follow('handR');
  const tool = new T.Group();
  tool.name = 'Hammer';
  hand.add(tool);
  const steel = surface('iron', 0xffffff, 1);
  steel.vertexColors = true;
  steel.color.setRGB(2.2, 2.7, 4.2);
  steel.metalness = 0.85;
  steel.roughness = 0.34;
  const h = new Pattern();
  warhammer(h);
  h.finish(tool, steel);
  tool.position.set(0, 0.235, 0.02);
  tool.scale.setScalar(0.94);
  let last = 0;
  const back = new T.Vector3(),
    at = new T.Vector3();
  return {
    root: body.root,
    body,
    rig: body.rig,
    hand,
    tool,
    cloth: [cape.mesh, hood, scarf],
    settle(t: number, wind: number, gustUp = 0) {
      const dt = max(0, min(0.1, t - last));
      last = t;
      body.settle();
      if (!body.ready) return;
      body.root.updateMatrixWorld(true);
      back.set(0, 0, 1).transformDirection(chest.matrixWorld).setY(0).normalize();
      chest.getWorldPosition(at);
      cape.step(dt, back, wind, t, body.root.getWorldPosition(new T.Vector3()).y - gustUp, at);
    },
  };
}
const abs2 = Math.abs;
const pow2 = (v: number) => v * v;
export type Smith = ReturnType<typeof makeSmith>;

/** Soft gathered cloth built from closed curves: the raised hood, and the scarf wound under it. */
function drape(mat: T.Material, kind: 'hood' | 'scarf') {
  const W = 72,
    H = kind === 'hood' ? 34 : 26;
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const v = new T.Vector3();
  const hood = (u: number, t: number) => {
    // u runs around from one edge of the face opening to the other, t from shoulders to crown.
    const y = lerp(-0.075, 0.262, Math.pow(t, 0.86));
    const open = lerp(0.62, 0.8, smooth(0, 0.35, t)) * (1 - 0.86 * smooth(0.72, 1, t));
    const a = open + u * (tau - 2 * open);
    const crown = Math.sqrt(max(0, 1 - Math.pow(max(0, (t - 0.42) / 0.58), 2.6)));
    const neck = 1 + 0.32 * smooth(0.24, 0, t);
    const rx = 0.122 * crown * neck * (1 - 0.1 * sin(PI * smooth(0.02, 0.4, t))),
      rz = 0.148 * crown * neck;
    const fold = 0.006 * sin(a * 9 + t * 5) * (1 - t) + 0.004 * sin(a * 17 - t * 9) + 0.0045 * sin(t * 21 + a * 3);
    const lip = Math.exp(-Math.pow(min(u, 1 - u) * 26, 2));
    const peak = 0.03 * smooth(0.55, 0.95, t) * max(0, -cos(a));
    v.set(sin(a) * (rx + fold + 0.008 * lip), y + 0.012 * cos(a) * smooth(0.5, 1, t) + peak, cos(a) * (rz + fold + 0.02 * lip) - 0.012 - peak);
  };
  const scarf = (u: number, t: number) => {
    const a = u * tau;
    const b = t * tau;
    // Two loose turns that swell and pinch around the neck.
    const r = 0.047 * (1 + 0.16 * sin(a * 3 + 1) + 0.09 * sin(a * 7 + b)) * (1 + 0.1 * cos(a));
    const R = 0.112 + 0.014 * cos(a * 2 + 0.6);
    const crease = 1 + 0.09 * sin(b * 4 + a * 5) + 0.05 * sin(b * 9 - a * 11);
    v.set(sin(a) * (R + r * cos(b) * crease), 0.2 - 0.036 * cos(a) + r * 0.92 * sin(b) * crease + 0.012 * sin(a * 2), cos(a) * (R * 1.06 + r * cos(b) * crease) - 0.004);
  };
  for (let j = 0; j <= H; j++)
    for (let i = 0; i <= W; i++) {
      (kind === 'hood' ? hood : scarf)(i / W, j / H);
      pos.push(v.x, v.y, v.z);
      uv.push((i / W) * 0.9, (j / H) * (kind === 'hood' ? 0.5 : 0.3));
    }
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * (W + 1) + i;
      idx.push(k, k + 1, k + W + 1, k + 1, k + W + 2, k + W + 1);
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // The crown gathers to a point; give it an upward normal instead of none.
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) if (Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) < 0.5) n.setXYZ(i, 0, 1, 0);
  const m = new T.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
}

type Foe = {
  root: T.Group;
  animate(t: number, s: { speed: number; gait?: number; pose?: number; glow?: number; raise?: number }): void;
};

/** The lantern sentry on the first bridge: plate, crossed belts and a long spear. */
export function makeSentry() {
  const body = new Body('sentry', 1.98, { turn: PI });
  const hand = body.follow('handL');
  let spear: T.Object3D | undefined;
  return {
    root: body.root,
    hand,
    animate(t: number, speed: number, gait?: number) {
      const { rig } = body;
      rig.animate(t, speed, gait);
      const [r, l] = rig.sides;
      // Lantern held out, spear upright.
      l.arm.rotation.set(-0.55 + 0.04 * sin(t * 1.3), 0, 0.22);
      l.elbow.rotation.set(-1.05, 0, 0);
      r.arm.rotation.set(-0.28, 0, -0.3);
      r.elbow.rotation.set(-1.15, 0, 0.1);
      body.settle();
      if (!body.ready) return;
      spear ??= body.root.getObjectByName('Spear_78');
      const h = body.slot('handR');
      if (spear?.parent && h) {
        const p = h.getWorldPosition(new T.Vector3());
        spear.position.copy(spear.parent.worldToLocal(p));
      }
    },
  };
}

/** Iron Knight, with a furnace where his heart should be. */
export function makeKnight(): Foe & { chest: T.Mesh } {
  const body = new Body('knight', 3.05);
  const front = body.follow('chest');
  const chest = new T.Mesh(new T.SphereGeometry(0.13, 24, 18), glow(7, 2.4, 0.5));
  chest.position.set(0, 0.1, 0.27);
  chest.scale.z = 0.5;
  front.add(chest);
  const S = surface('iron', 0xc9d2dc, 1.4);
  S.metalness = 0.95;
  S.roughness = 0.3;
  S.side = T.DoubleSide;
  const plates = Array.from({ length: 6 }, (_, i) => {
    const p = new T.Mesh(new T.SphereGeometry(0.34, 16, 10, PI / 2 - 0.62 + (i % 2) * 0.62, 0.6, 1.05 + Math.floor(i / 2) * 0.3, 0.28), S);
    p.castShadow = true;
    p.position.set(0, 0.1, 0.0);
    front.add(p);
    return p;
  });
  return {
    root: body.root,
    chest,
    animate(t, s) {
      const { rig } = body;
      const seat = s.pose ?? 0;
      rig.animate(t, s.speed, s.gait, false, 0, s.raise ?? 0);
      if (seat > 0.01) {
        // Enthroned: hips back, shins down, hands on the knees, head bowed.
        rig.hips.position.y = lerp(rig.hips.position.y, 0.6, seat);
        rig.hips.position.z = -0.1 * seat;
        rig.spine.rotation.x = lerp(rig.spine.rotation.x, 0.12, seat);
        rig.head.rotation.x = lerp(rig.head.rotation.x, 0.42, seat);
        for (const { thigh, knee, ankle, arm, elbow, s: k } of rig.sides) {
          thigh.rotation.x = lerp(thigh.rotation.x, -1.42, seat);
          thigh.rotation.z = lerp(thigh.rotation.z, k * 0.24, seat);
          knee.rotation.x = lerp(knee.rotation.x, 1.42, seat);
          ankle.rotation.x = lerp(ankle.rotation.x, 0, seat);
          arm.rotation.x = lerp(arm.rotation.x, -0.42, seat);
          elbow.rotation.x = lerp(elbow.rotation.x, -0.95, seat);
        }
      }
      body.settle();
      const open = s.glow ?? 0;
      plates.forEach((p, i) => {
        p.position.set((i % 2 ? 1 : -1) * open * 1.1, 0.1 + open * (0.9 + i * 0.14), open * 0.9);
        p.rotation.set(open * i, open * 4, 0);
        p.visible = open < 0.98;
      });
      chest.visible = open > 0.02 && open < 0.98;
    },
  };
}

/** Gallium's guardian: every plate and tendon recast in mercury. */
export function makeLiquidKnight(): Foe {
  const body = new Body('mercury', 2.25, {
    onReady: (b) =>
      b.meshes.forEach((m) => {
        const metal = mirror();
        metal.normalMap = (m.material as T.MeshStandardMaterial).normalMap;
        metal.normalScale.setScalar(0.8);
        metal.roughness = 0.1;
        m.material = metal;
      }),
  });
  const head = body.follow('head');
  for (const s of [-1, 1]) {
    const e = new T.Mesh(new T.SphereGeometry(0.022, 10, 8), glow(1.8, 3.6, 7));
    e.position.set(s * 0.043, 0.12, 0.15);
    e.scale.set(1.5, 0.5, 0.6);
    head.add(e);
  }
  const pool = new T.Mesh(new T.CircleGeometry(1, 48), mirror());
  pool.rotation.x = -PI / 2;
  pool.position.y = 0.02;
  const wrap = new T.Group();
  wrap.add(body.root, pool);
  return {
    root: wrap,
    animate(t, s) {
      const m = s.pose ?? 0;
      body.rig.animate(t, s.speed, s.gait, false, 0, s.raise ?? 0);
      body.settle();
      body.root.scale.set(1 + m * 0.8, 1 - 0.97 * m, 1 + m * 0.8);
      body.root.visible = m < 0.96;
      pool.scale.set(0.35 + m * (1 + 0.08 * sin(t * 5)), 0.35 + m * (1 + 0.08 * cos(t * 4.3)), 1);
      pool.visible = m > 0.05;
    },
  };
}

/** The Sky Serpent: a real dragon in flight, banking along whatever path the wind gives it. */
export function makeSerpent() {
  const root = new T.Group();
  const lean = new T.Group();
  root.add(lean);
  let mixer: T.AnimationMixer | undefined;
  void model('dragon').then((g) => {
    if (!g) return;
    const m = g.scene;
    dress(m, (mat) => {
      mat.roughness = 0.62;
      mat.side = T.DoubleSide;
      mat.color.setRGB(1.7, 1.5, 1.3);
      // Thin wing skin lets the moon and torches through.
      mat.emissive.set(0x4a1c0e);
      if (mat.map) mat.emissiveMap = mat.map;
      mat.emissiveIntensity = 1;
    });
    mixer = new T.AnimationMixer(m);
    mixer.clipAction(g.animations[0]).play();
    mixer.setTime(1);
    lean.add(m);
    m.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(m, true),
      s = b.getSize(new T.Vector3());
    const k = 9.5 / max(s.x, s.z);
    m.scale.multiplyScalar(k);
    m.position.sub(b.getCenter(new T.Vector3()).multiplyScalar(k));
  });
  const was = new T.Vector3(),
    dir = new T.Vector3(0, 0, 1),
    v = new T.Vector3();
  let prev = 0,
    bank = 0,
    yaw = 0,
    pace = 1;
  return {
    root,
    fly(head: T.Vector3, t: number) {
      const dt = max(0, min(0.1, t - prev));
      prev = t;
      v.copy(head).sub(was);
      const sp = dt ? v.length() / dt : 0;
      if (sp > 0.4 && sp < 60) dir.lerp(v.normalize(), min(1, dt * 4)).normalize();
      was.copy(head);
      const want = Math.atan2(dir.x, dir.z);
      const turn = Math.atan2(sin(want - yaw), cos(want - yaw));
      yaw += turn * min(1, dt * 5);
      bank += (max(-0.7, min(0.7, -turn * 1.6)) - bank) * min(1, dt * 3);
      root.position.copy(head);
      root.rotation.set(-Math.asin(max(-0.8, min(0.8, dir.y))) * 0.7, yaw, bank, 'YXZ');
      pace += ((dir.y > 0.05 ? 1.5 : sp > 4 ? 1.15 : 0.85) - pace) * min(1, dt * 2);
      mixer?.update(dt * pace * 1.35);
    },
  };
}

/** Thunder Stag: a full-grown buck whose crown has turned to living copper. */
export function makeStag(): Foe & { crown: T.Object3D } {
  const root = new T.Group();
  const bone = (parent: T.Object3D, x: number, y: number, z: number) => {
    const b = new T.Bone();
    b.position.set(x, y, z);
    parent.add(b);
    return b;
  };
  const crown = new T.Group();
  type Leg = { up: T.Bone; lo: T.Bone; foot: T.Bone; s: number; f: number };
  let legs: Leg[] = [];
  let trunk: T.Bone, neck: T.Bone, head: T.Bone;
  let high = 1;
  let ready = false;
  const arcs = Array.from({ length: 6 }, () => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(14 * 3), 3));
    const l = new T.Line(g, new T.LineBasicMaterial({ color: new T.Color(1.6, 6, 4.5), transparent: true, blending: T.AdditiveBlending }));
    l.frustumCulled = false;
    crown.add(l);
    return l;
  });
  void model('stag').then((g) => {
    if (!g) return;
    let src: T.Mesh | undefined;
    g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => {
      if (o instanceof T.Mesh) src ??= o;
    });
    if (!src) return;
    const geo = unpack(src);
    const v = new T.Vector3();
    geo.computeBoundingBox();
    const box = geo.boundingBox!,
      size = box.getSize(new T.Vector3());
    const k = 3.9 / size.y;
    geo.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2).scale(k, k, k);
    const hgt = 3.9,
      len = size.z * k;
    high = hgt * 0.42;
    // Where the anatomy is, as fractions of this animal: shoulder height .56, antlers above .72.
    const Z = (f: number) => (f - 0.5) * len,
      Y = (f: number) => f * hgt;
    const hips = bone(new T.Group(), 0, 0, 0);
    trunk = bone(hips, 0, Y(0.44), Z(0.42));
    neck = bone(trunk, 0, Y(0.08), Z(0.76) - Z(0.42));
    head = bone(neck, 0, Y(0.16), Z(0.86) - Z(0.76));
    legs = ([[-1, 1], [1, 1], [-1, -1], [1, -1]] as const).map(([s, f]) => {
      const z = f > 0 ? Z(0.68) : Z(0.13);
      const up = bone(trunk, s * size.x * k * 0.17, Y(f > 0 ? -0.08 : -0.06), z - Z(0.42));
      const lo = bone(up, 0, Y(f > 0 ? -0.17 : -0.18), f > 0 ? 0 : -len * 0.035);
      const foot = bone(lo, 0, Y(-0.15), f > 0 ? 0 : len * 0.012);
      return { up, lo, foot, s, f };
    });
    const all = [hips, trunk, neck, head, ...legs.flatMap((l) => [l.up, l.lo, l.foot])];
    hips.updateMatrixWorld(true);
    const place = all.map((b) => b.getWorldPosition(new T.Vector3()));
    const at = geo.attributes.position,
      si = new Uint16Array(at.count * 4),
      sw = new Float32Array(at.count * 4);
    const metal = new Float32Array(at.count);
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i);
      const yf = v.y / hgt,
        zf = v.z / len + 0.5;
      const w = new Map<number, number>();
      const headK = smooth(0.5, 0.62, yf) * smooth(0.7, 0.8, zf),
        neckK = smooth(0.62, 0.8, zf) * smooth(0.36, 0.5, yf);
      const low = smooth(0.42, 0.3, yf);
      if (low > 0) {
        const n = (zf > 0.42 ? 0 : 2) + (v.x > 0 ? 1 : 0),
          l = 4 + n * 3;
        const knee = place[l + 1].y / hgt,
          fet = place[l + 2].y / hgt;
        const a = smooth(knee + 0.03, knee - 0.03, yf),
          b = smooth(fet + 0.015, fet - 0.015, yf);
        w.set(1, 1 - low);
        w.set(l, low * (1 - a));
        w.set(l + 1, low * a * (1 - b));
        w.set(l + 2, low * a * b);
      } else {
        w.set(3, headK);
        w.set(2, (1 - headK) * neckK);
        w.set(1, (1 - headK) * (1 - neckK));
      }
      [...w].sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([b, q], n) => {
        si[i * 4 + n] = b;
        sw[i * 4 + n] = q;
      });
      metal[i] = smooth(0.735, 0.765, yf) * (1 - smooth(0.05, 0.03, abs2(v.x)) * 0);
    }
    geo.setAttribute('skinIndex', new T.BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new T.BufferAttribute(sw, 4));
    geo.setAttribute('aMetal', new T.BufferAttribute(metal, 1));
    const mat = (src.material as T.MeshStandardMaterial).clone();
    mat.color.setRGB(0.5, 0.4, 0.36);
    mat.roughness = 0.78;
    patch(mat, 'crown', (s) => {
      s.uniforms.uTime = weather.time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aMetal; varying float vMetal; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMetal=aMetal; vRest=position;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vMetal; varying vec3 vRest; uniform float uTime; ${NOISE}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float verd=smoothstep(.45,.7,fbm(vRest.xy*9.+vRest.z*5.));
          diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.95,.42,.2),vec3(.16,.5,.4),verd*.7),vMetal);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,mix(.2,.6,verd),vMetal);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=mix(0.,1.-.6*verd,vMetal);')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {float vein=pow(1.-abs(fbm(vec2(vRest.z*2.6+vRest.x*2.2,vRest.y*1.15+uTime*.1))-.5)*2.,46.); totalEmissiveRadiance+=vec3(.12,1.,.7)*vein*(.8+2.2*vMetal)*(.6+.4*sin(uTime*7.));}`);
    });
    const mesh = new T.SkinnedMesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.add(hips);
    mesh.bind(new T.Skeleton(all));
    head.add(crown);
    crown.position.set(0, hgt * 0.86 - place[3].y, len * 0.02);
    for (const s of [-1, 1]) {
      const e = new T.Mesh(new T.SphereGeometry(0.034, 12, 10), glow(1.4, 7, 5));
      e.position.set(s * 0.139, hgt * 0.662 - place[3].y, Z(0.885) - place[3].z);
      head.add(e);
    }
    root.add(mesh);
    ready = true;
  });
  return {
    root,
    crown,
    animate(t, st) {
      if (!ready) return;
      const run = min(1, st.speed / 4),
        g = (st.gait ?? t * 0.5) * PI,
        kneel = st.pose ?? 0;
      const rest = high * (0.44 / 0.42);
      trunk.position.y = rest * (1 - kneel * 0.42) + run * 0.11 * sin(g * 2) + 0.006 * sin(t * 1.9);
      trunk.rotation.x = run * 0.11 * sin(g * 2 + 0.7) + kneel * 0.14;
      neck.rotation.x = 0.06 * sin(t * 0.8) * (1 - run) + run * (0.3 + 0.12 * sin(g * 2)) + kneel * 0.75;
      neck.rotation.y = 0.16 * sin(t * 0.37) * (1 - run);
      head.rotation.x = 0.05 * sin(t * 0.63) - run * 0.15 - kneel * 0.3;
      head.rotation.y = 0.28 * sin(t * 0.5) * (1 - run);
      for (const { up, lo, foot, s, f } of legs) {
        const ph = g + (s > 0 ? 0.6 : 0) + (f > 0 ? 0 : PI * 0.9);
        up.rotation.x = -run * 0.8 * sin(ph) - kneel * (f > 0 ? 1.1 : 0.85);
        lo.rotation.x = run * max(0, cos(ph)) * 1.2 * (f > 0 ? 1 : 0.8) + kneel * 1.95;
        foot.rotation.x = -run * 0.4 * sin(ph) - kneel * 0.5;
      }
      const power = st.glow ?? 1;
      arcs.forEach((l, i) => {
        l.visible = power > 0.05 && Math.random() < 0.6 * power + 0.1;
        const p = l.geometry.attributes.position;
        for (let j = 0; j < 14; j++) {
          const k = j / 13,
            w = sin(k * PI) * 0.16;
          p.setXYZ(j, (k - 0.5) * (0.6 + i * 0.13) + (Math.random() - 0.5) * w, -0.17 + i * 0.14 + (Math.random() - 0.5) * w * 2.4, (Math.random() - 0.5) * w);
        }
        p.needsUpdate = true;
      });
    },
  };
}

/** The Blind Queen: a goddess carved without sight, broken off her plinth, on a raven's wings. */
export function makeQueen(): Foe {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const wings: { g: T.Group; s: number }[] = [];
  void model('queen').then((g) => {
    if (!g) return;
    const m = g.scene;
    dress(m, (mat, mesh) => {
      // Lose the plinth, keep the statue.
      m.updateMatrixWorld(true);
      const geo = mesh.geometry,
        p = geo.attributes.position,
        ix = geo.index!,
        v = new T.Vector3();
      const ys = Array.from({ length: p.count }, (_, i) => v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).y);
      const lo = min(...ys),
        hi = max(...ys),
        cut = lo + (hi - lo) * 0.205;
      const keep: number[] = [];
      for (let i = 0; i < ix.count; i += 3) {
        const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
        if (t.every((q) => ys[q] > cut)) keep.push(...t);
      }
      geo.setIndex(keep);
      mat.roughness = 0.5;
      mat.metalness = 0;
      mat.color.setRGB(0.62, 0.58, 0.64);
      const base = { uCut: { value: cut }, uTop: { value: hi } };
      patch(mat, 'cracks', (s) => {
        s.uniforms.uTime = weather.time;
        Object.assign(s.uniforms, base);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz-vec3(modelMatrix[3]);');
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform float uTime; ${NOISE}`)
          .replace('#include <map_fragment>', `#include <map_fragment>
            vec2 cp=vec2(atan(vW.x,vW.z)*1.3,vW.y); float c1=abs(fbm(cp*2.3)-.5),c2=abs(fbm(cp*5.1+7.)-.5);
            float crack=smoothstep(.022,.0,c1)+.6*smoothstep(.016,.0,c2)*smoothstep(.45,.6,fbm(cp*1.1+3.));
            diffuseColor.rgb*=1.-.75*min(1.,crack); diffuseColor.rgb*=.55+.75*fbm(cp*3.);`)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            totalEmissiveRadiance+=vec3(3.4,.42,.2)*min(1.,crack)*(.45+.4*sin(uTime*1.7+vW.y*3.));`);
      });
    });
    const b = new T.Box3().setFromObject(m, true);
    const k = 2.85 / ((b.max.y - b.min.y) * 0.795);
    m.scale.multiplyScalar(k);
    m.position.set(-((b.min.x + b.max.x) / 2) * k, -(b.min.y + (b.max.y - b.min.y) * 0.205) * k, -((b.min.z + b.max.z) / 2) * k);
    body.add(m);
  });
  // Blindfold and a crown of gilt rays.
  const gold = surface('iron', 0xffc070, 1);
  gold.metalness = 1;
  gold.roughness = 0.25;
  const halo = new T.Group();
  halo.position.set(0.03, 2.66, -0.06);
  body.add(halo);
  for (let i = 0; i < 17; i++) {
    const a = (i / 16 - 0.5) * 3.3,
      L = i % 2 ? 0.3 : 0.52;
    const ray = new T.Mesh(new T.ConeGeometry(0.014, L, 6), gold);
    ray.position.set(sin(a) * (0.25 + L / 2), cos(a) * (0.25 + L / 2), 0);
    ray.rotation.z = -a;
    ray.castShadow = true;
    halo.add(ray);
  }
  const ring = new T.Mesh(new T.TorusGeometry(0.25, 0.014, 8, 48), gold);
  halo.add(ring);
  void model('wings').then((g) => {
    if (!g) return;
    g.scene.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(g.scene, true),
      size = box.getSize(new T.Vector3()),
      mid = box.getCenter(new T.Vector3());
    const k = 4.4 / size.x;
    for (const s of [-1, 1]) {
      const hinge = new T.Group();
      hinge.position.set(s * 0.1, 1.98, -0.24);
      body.add(hinge);
      wings.push({ g: hinge, s });
      g.scene.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        const geo = unpack(o);
        const p = geo.attributes.position,
          ix = geo.index!,
          keep: number[] = [];
        for (let i = 0; i < ix.count; i += 3) if (Math.sign(p.getX(ix.getX(i)) - mid.x) === s) keep.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2));
        geo.setIndex(keep);
        geo.translate(-mid.x - (s * size.x) * 0.03, -(box.min.y + size.y * 0.78), -mid.z).scale(k, k, k);
        const mat = (o.material as T.MeshStandardMaterial).clone();
        mat.color.setRGB(0.075, 0.06, 0.085);
        mat.emissive.set(0);
        mat.opacity = 1;
        mat.roughness = 0.42;
        mat.side = T.DoubleSide;
        patch(mat, 'beat', (sh) => {
          sh.uniforms.uTime = weather.time;
          sh.uniforms.uBeat = beat;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime,uBeat;').replace('#include <begin_vertex>', `#include <begin_vertex>
            {float d=length(position.xy);transformed.z-=d*d*.11*uBeat+.02*d*sin(uTime*3.+position.y*4.);transformed.y+=d*d*.05*uBeat;}`);
        });
        const w = new T.Mesh(geo, mat);
        w.castShadow = w.receiveShadow = true;
        w.frustumCulled = false;
        hinge.add(w);
      });
    }
  });
  const beat = { value: 0 };
  return {
    root,
    animate(t, st) {
      const open = st.pose ?? 0.4,
        rate = 1.5 + st.speed * 0.75,
        b = sin(t * rate);
      beat.value = b * (0.35 + open);
      body.position.y = 0.42 + 0.14 * sin(t * 1.3) + 0.1 * b * open + (st.raise ?? 0);
      body.rotation.x = min(0.5, st.speed * 0.07);
      body.rotation.z = 0.03 * sin(t * 0.7);
      halo.rotation.z = 0.05 * sin(t * 0.6);
      for (const { g, s } of wings) g.rotation.set(0.1 * b, s * (0.75 - 0.72 * open) + s * 0.28 * b * (0.3 + open), s * (0.16 * b * open - 0.1 * (1 - open)), 'YXZ');
    },
  };
}

/** The Hollow King: horned gilt helm, engraved plate, and whichever element he has left. */
export function makeKing() {
  const olds = new Map<T.Mesh, T.Material>();
  const body = new Body('king', 4.35, {
    onReady(b) {
      b.meshes.forEach((m) => {
        const mat = m.material as T.MeshStandardMaterial;
        mat.color.setRGB(0.62, 0.6, 0.66);
        olds.set(m, mat);
      });
      form = -1;
    },
  });
  const root = body.root;
  const hand = body.follow('handR'),
    head = body.follow('head'),
    chest = body.follow('chest');
  // He has no face of his own. He wears a ram's.
  const face = new T.Group();
  head.add(face);
  void model('ram').then((g) => {
    if (!g) return;
    dress(g.scene, bone);
    const skull = mount(g.scene, 2.35);
    face.add(skull);
  });
  face.position.set(0, 0.2, 0.26);
  face.rotation.x = 0.42;
  const eyes = [-1, 1].map((s) => {
    const e = new T.Mesh(new T.SphereGeometry(0.042, 16, 12), glow(9, 1.5, 0.4));
    e.position.set(s * 0.178, 0.045, 0.02);
    face.add(e);
    return e;
  });
  // Greatsword, notched by everything he has taken.
  const sword = new T.Group();
  hand.add(sword);
  sword.scale.setScalar(2.3);
  sword.position.y = 0.55;
  const w = new Pattern();
  w.strip(0x3c3230, [0, -31, 18], [0, -31, -14], 1.7, 1.7, 14);
  w.strip(0x8a7a5a, [-15, -31, -14], [15, -31, -14], 2.3, 2.3, 12);
  w.patch(0x767d88, 6, 40, (u, v) => {
    const k = (u - 0.5) * 2,
      notch = 0.35 * max(0, sin(v * 43)) * max(0, sin(v * 17 + 1));
    return [k * (6.5 - v * 3.4 - notch * 1.6) * (v > 0.95 ? (1 - v) * 20 : 1), -31 + (1 - abs2(k)) * 1.5, -15 - v * 108];
  });
  w.patch(0x5d636e, 6, 40, (u, v) => {
    const k = (0.5 - u) * 2,
      notch = 0.35 * max(0, sin(v * 43)) * max(0, sin(v * 17 + 1));
    return [k * (6.5 - v * 3.4 - notch * 1.6) * (v > 0.95 ? (1 - v) * 20 : 1), -31 - (1 - abs2(k)) * 1.5, -15 - v * 108];
  });
  w.finish(sword, skin({ metalness: 0.95, roughness: 0.26 }));
  const heart = new T.Group();
  heart.position.set(0, 0.18, 0.42);
  chest.add(heart);
  const hm = new T.MeshStandardMaterial({ color: 0x1a0a24, emissive: 0x9a35e0, emissiveIntensity: 2.4, roughness: 0.3 });
  const lumps = Array.from({ length: 13 }, (_, i) => {
    const m = new T.Mesh(new T.IcosahedronGeometry(0.1 + (i % 4) * 0.022, 3), hm);
    heart.add(m);
    return m;
  });
  // Torn black mantle, big enough to darken a doorway.
  const rag = surface('cloth', 0x0c0a10, 2);
  rag.side = T.DoubleSide;
  patch(rag, 'torn', (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}`).replace('#include <map_fragment>', '#include <map_fragment>\nif(fbm(vMapUv*vec2(7.,2.3))<.62-vMapUv.y*.32)discard;');
  });
  const mantle = new Cape(
    (i, n) => {
      const u = i / (n - 1) - 0.5;
      return new T.Vector3(u * 1.25, 0.52 - 0.12 * pow2(u * 2), -0.26 + 0.2 * pow2(u * 2));
    },
    chest,
    rag,
    15,
    17,
    (t) => 1.35 + 1.1 * t,
    3.1,
  );
  const air = new T.Group();
  root.add(air);
  air.add(mantle.mesh);
  let was = 0;
  const back = new T.Vector3(),
    mid = new T.Vector3();
  const swap = [
    null,
    new T.MeshStandardMaterial({ color: 0xffe9bc, roughness: 0.35, transparent: true, opacity: 0.6, emissive: 0x7a551f, side: T.DoubleSide }),
    new T.MeshStandardMaterial({ color: 0xd07a4a, metalness: 1, roughness: 0.24, emissive: 0x0c3a2a, side: T.DoubleSide }),
    mirror(),
    new T.MeshStandardMaterial({ color: 0x08060c, roughness: 1, transparent: true, opacity: 0.14, emissive: 0x14040a, side: T.DoubleSide, depthWrite: false }),
    null,
  ];
  // Keep the engraving visible in every metal.
  const cast = new Map<string, T.Material>();
  const dressed = (i: number, m: T.Mesh) => {
    const old = olds.get(m) as T.MeshStandardMaterial;
    if (i === 0) return old;
    const key = i + old.uuid;
    let v = cast.get(key);
    if (!v) {
      if (i === 5) v = shade(old, new T.Color(0x9a4aff).multiplyScalar(0.8), 0.9, 0.34);
      else {
        const s = swap[i]!.clone();
        s.normalMap = old.normalMap;
        v = s;
      }
      cast.set(key, v);
    }
    return v;
  };
  let form = -1;
  return {
    root,
    heart,
    /** 0 iron, 1 helium, 2 copper, 3 gallium, 4 unseen shadow, 5 broken. */
    form(i: number, revealed: boolean) {
      const k = i * 2 + Number(revealed);
      if (k === form || !body.ready) return;
      form = k;
      for (const m of body.meshes) {
        const v = dressed(i, m) as T.MeshStandardMaterial;
        m.material = v;
        m.castShadow = i !== 4 || revealed;
        if (i === 4) {
          v.opacity = revealed ? 0.95 : 0.13;
          v.emissive.setRGB(revealed ? 0.8 : 0.05, revealed ? 0.07 : 0.01, 0.03);
        }
      }
      sword.visible = mantle.mesh.visible = face.visible = i !== 4 || revealed;
      for (const e of eyes) e.visible = true;
    },
    animate(t: number, s: { speed: number; gait: number; raise: number; kneel: number; lift: number; open: number }) {
      const { rig } = body;
      rig.animate(t, s.speed, s.gait, false, 0, s.raise * 0.5);
      root.position.y += s.lift;
      const [r] = rig.sides;
      r.arm.rotation.x -= s.raise * 2.1;
      r.elbow.rotation.x -= 0.25;
      rig.spine.rotation.x -= s.raise * 0.28;
      if (s.kneel > 0) {
        rig.hips.position.y = lerp(rig.hips.position.y, 0.5, s.kneel);
        const [a, b] = rig.sides;
        a.thigh.rotation.x = -0.1;
        a.knee.rotation.x = 1.62;
        a.ankle.rotation.x = 0.6;
        b.thigh.rotation.x = -1.5;
        b.knee.rotation.x = 1.6;
        b.ankle.rotation.x = -0.1;
        rig.spine.rotation.x = 0.34 + 0.03 * sin(t * 2.4);
        rig.head.rotation.x = 0.3;
      }
      body.settle();
      eyes.forEach((e) => e.scale.setScalar(1 + 0.12 * sin(t * 9) * sin(t * 2.3)));
      root.updateMatrixWorld(true);
      back.set(0, 0, 1).transformDirection(chest.matrixWorld).setY(0).normalize();
      mantle.step(max(0, min(0.1, t - was)), back, 2.4 + s.speed * 1.2, t, root.position.y, chest.getWorldPosition(mid));
      was = t;
      heart.visible = s.open > 0.01;
      heart.scale.setScalar(max(0.01, s.open * (1 + 0.12 * sin(t * 7))));
      lumps.forEach((m, i) => m.position.set(0.12 * sin(t * 1.4 + i * 2.1), 0.13 * cos(t * 1.2 + i * 1.3), 0.08 * sin(t + i)));
    },
  };
}

/** His little sister. */
export function makeSister() {
  const body = new Body('sister', 1.26);
  const head = body.follow('head');
  const ribbon = makeBow(1.1);
  ribbon.position.set(0.082, 0.137, 0.005);
  ribbon.rotation.set(0.1, 0.75, -0.62);
  head.add(ribbon);
  const hand = body.follow('handL');
  const apple = new T.Group();
  const ag = new T.SphereGeometry(0.036, 24, 18),
    p = ag.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 0.036,
      r = Math.hypot(p.getX(i), p.getZ(i)) / 0.036;
    p.setY(i, p.getY(i) - 0.011 * Math.exp(-r * r * 9) * Math.sign(y));
  }
  ag.computeVertexNormals();
  const fruit = new T.Mesh(ag, new T.MeshStandardMaterial({ color: 0x9e130d, roughness: 0.22 }));
  const stem = new T.Mesh(new T.CylinderGeometry(0.002, 0.003, 0.02, 6), new T.MeshStandardMaterial({ color: 0x3a2414 }));
  stem.position.y = 0.032;
  apple.add(fruit, stem);
  apple.position.set(0, -0.05, 0.03);
  fruit.castShadow = true;
  hand.add(apple);
  return {
    root: body.root,
    ribbon,
    apple,
    animate(t: number, mode: 'asleep' | 'awake', walk = 0) {
      const asleep = mode === 'asleep';
      const { rig } = body;
      rig.animate(t, asleep ? 0 : walk * 1.6, asleep ? 0 : undefined);
      const [r, l] = rig.sides;
      if (asleep) {
        // Flat on her back, breathing slowly.
        rig.hips.rotation.set(-PI / 2, 0, 0);
        rig.hips.position.set(0, 0.1, 0);
        rig.spine.rotation.set(0.05 + 0.012 * sin(t * 1.2), 0, 0);
        rig.head.rotation.set(0.12, 0.42, 0);
        for (const { thigh, knee, ankle, arm, elbow, s } of rig.sides) {
          thigh.rotation.set(-0.05, 0, s * 0.03);
          knee.rotation.x = 0.06;
          ankle.rotation.x = 0.3;
          arm.rotation.set(-0.2, 0, s * 0.2);
          elbow.rotation.set(-0.42, 0, -s * 0.8);
        }
      } else {
        l.arm.rotation.set(-0.5 + 0.02 * sin(t * 1.3), 0, 0.1);
        l.elbow.rotation.set(-1.2, 0, -0.15);
        r.arm.rotation.set(0.04 * sin(t * 1.2), 0, -0.13);
        rig.head.rotation.x = -0.16;
        rig.head.rotation.z = 0.07 * sin(t * 0.8);
      }
      body.settle();
      apple.visible = !asleep;
      ribbon.visible = !asleep;
    },
  };
}

/** The Dawnblade, authored along -Y so it hangs from a hand. */
export function makeBlade() {
  const g = new T.Group();
  const steel = new T.MeshStandardMaterial({ color: 0xeef4ff, metalness: 1, roughness: 0.12, envMapIntensity: 1.8, side: T.DoubleSide, emissive: 0xffb070, emissiveIntensity: 0.25 });
  const s = new T.Shape();
  s.moveTo(-0.036, 0);
  s.lineTo(0.036, 0);
  s.lineTo(0.027, 0.86);
  s.lineTo(0, 1);
  s.lineTo(-0.027, 0.86);
  const blade = new T.Mesh(new T.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 }), steel);
  const fuller = new T.Mesh(new T.BoxGeometry(0.011, 0.76, 0.027), glow(4.4, 1.5, 0.6));
  fuller.position.set(0, 0.42, 0.003);
  const brass = surface('iron', 0xffc070, 1);
  brass.metalness = 1;
  brass.roughness = 0.25;
  const guard = new T.Mesh(new T.TorusGeometry(0.13, 0.019, 8, 20, PI), brass);
  guard.rotation.z = PI;
  guard.position.y = 0.03;
  guard.scale.y = 0.5;
  const lea = surface('leather', 0xffffff, 3);
  lea.color.setRGB(2.4, 2, 2);
  const grip = new T.Mesh(new T.CylinderGeometry(0.018, 0.022, 0.24, 10), lea);
  grip.position.y = -0.13;
  const pommel = new T.Mesh(new T.IcosahedronGeometry(0.036, 1), glow(3.6, 1.6, 0.7));
  pommel.position.y = -0.27;
  const ribbon = new T.Group();
  const red = new T.MeshStandardMaterial({ color: 0xc21822, roughness: 0.6, side: T.DoubleSide, emissive: 0x3a0406 });
  for (const k of [-1, 1]) {
    const tail = new T.Mesh(new T.PlaneGeometry(0.028, 0.22, 1, 5), red);
    tail.position.set(0.03 * k, -0.17, 0.022);
    tail.rotation.z = k * 0.3;
    ribbon.add(tail);
  }
  g.add(blade, fuller, guard, grip, pommel, ribbon);
  g.traverse((o) => (o.castShadow = true));
  return { root: g, steel, ribbon };
}
