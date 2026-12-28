import * as T from 'three';
import { BANK, BEARING, HOME_PINES, HOUSE, HUB, SOCKETS, TRAPS, rng, toLocal, siteAt } from '../sim/layout.js';
import { NOISE, patch, surface, sway, texture, weather } from './surfaces.js';

export function canvasMap(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d')!);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
export const softDisc = () =>
  canvasMap(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'white');
    g.addColorStop(0.24, '#ffffff87');
    g.addColorStop(0.62, '#ffffff22');
    g.addColorStop(1, '#ffffff00');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });

/** Instanced stamps split into patches so the camera only pays for what it can see. */
export class Batch {
  private stamps: { m: T.Matrix4; c: T.Color }[] = [];
  readonly meshes: T.InstancedMesh[] = [];
  constructor(
    private geometry: T.BufferGeometry,
    private mat: T.Material,
    private shadow = false,
    private patchSize = 16,
  ) {}
  add(x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, pitch = 0, roll = 0, shade = 1, tint?: number) {
    const m = new T.Matrix4().compose(
      new T.Vector3(x, y, z),
      new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ')),
      new T.Vector3(w, h, d),
    );
    const c = tint === undefined ? new T.Color(1, 1, 1) : new T.Color(tint);
    this.stamps.push({ m, c: c.multiplyScalar(shade) });
  }
  mount(root: T.Object3D) {
    const chunks = new Map<string, typeof this.stamps>();
    for (const item of this.stamps) {
      const key =
        this.stamps.length > 60
          ? Math.floor(item.m.elements[12] / this.patchSize) + ',' + Math.floor(item.m.elements[14] / this.patchSize)
          : '';
      const list = chunks.get(key);
      if (list) list.push(item);
      else chunks.set(key, [item]);
    }
    for (const list of chunks.values()) {
      const mesh = new T.InstancedMesh(this.geometry, this.mat, list.length);
      list.forEach(({ m, c }, i) => {
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, c);
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = this.shadow;
      mesh.receiveShadow = true;
      mesh.userData.full = list.length;
      this.meshes.push(mesh);
      root.add(mesh);
    }
    this.stamps = [];
    return this;
  }
  density(k: number) {
    for (const m of this.meshes) m.count = Math.ceil((m.userData.full as number) * k);
  }
}

// --- Ground -------------------------------------------------------------------------------------
function noise2(seed: number) {
  const r = rng(seed);
  const g = Float32Array.from({ length: 4096 }, () => r());
  const at = (x: number, y: number) => g[(x & 63) + ((y & 63) << 6)];
  const n = (x: number, y: number) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    let u = x - i,
      v = y - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  return (x: number, y: number) => 0.55 * n(x, y) + 0.29 * n(x * 2.1 + 9, y * 2.1) + 0.16 * n(x * 4.4, y * 4.4 + 5);
}
const relief = noise2(99);
const step = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const RIVER = -6.6;
export function heightAt(x: number, z: number) {
  const r = Math.hypot(x, z);
  const n = relief(x * 0.23 + 40, z * 0.23 + 40);
  if (r < HUB + 0.35) {
    const [u] = toLocal(siteAt(x, z), x, z);
    const off = r < 6 ? 0 : step(2.1, 3.4, Math.abs(u));
    return -0.07 + off * 0.13 * n;
  }
  const inner = -9.4 * step(HUB + 0.3, HUB + 2 + n * 1.7, r) + (n - 0.5) * 1.5 * step(HUB + 0.5, HUB + 2, r);
  const site = siteAt(x, z);
  const [u, d] = toLocal(site, x, z);
  const lane = (1 - step(10.5, 16, Math.abs(u))) * (1 - step(56, 66, d));
  const far = step(BANK - 2.6 - n * 2.2 * (1 - lane), BANK - 0.15, r);
  const roll = (r - BANK) * 0.13 + (relief(x * 0.07 + 20, z * 0.07) - 0.32) * 13 * step(BANK, 44, r);
  const peaks = step(58, 118, r) * (14 + 62 * Math.pow(relief(x * 0.022 + 7, z * 0.022 + 3), 1.7));
  const land = (1 - lane) * Math.max(-1.2, roll) + peaks + lane * -0.07 + (n - 0.5) * 0.16 * (1 - lane) * 5;
  if (r < BANK) return inner * (1 - far) + land * far;
  return land;
}

export function makeGround() {
  const radii = [0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12, 13, 13.7, 13.95, 14.2, 14.5, 14.9, 15.4, 16, 17, 18.5, 21, 24, 26, 27, 27.8, 28.5, 29, 29.4, 29.8, 30.2, 30.5, 31];
  for (let r = 32; r < 58; r += 1.15) radii.push(r);
  for (let r = 60, s = 2.4; r < 175; r += s, s *= 1.09) radii.push(r);
  const seg = 340;
  const xyz: number[] = [],
    index: number[] = [];
  for (const r of radii)
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const x = Math.sin(a) * r,
        z = -Math.cos(a) * r;
      xyz.push(x, heightAt(x, z), z);
    }
  for (let j = 0; j < radii.length - 1; j++)
    for (let i = 0; i < seg; i++) {
      const k = j * (seg + 1) + i;
      index.push(k, k + 1, k + seg + 1, k + 1, k + seg + 2, k + seg + 1);
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Weld the seam.
  const nrm = g.attributes.normal;
  for (let j = 0; j < radii.length; j++) {
    const a = j * (seg + 1),
      b = a + seg;
    nrm.setXYZ(b, nrm.getX(a), nrm.getY(a), nrm.getZ(a));
  }
  if (nrm.getY(3 * (seg + 1)) < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    g.setIndex(index);
    for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, -nrm.getX(i), -nrm.getY(i), -nrm.getZ(i));
  }
  const uv = new Float32Array((xyz.length / 3) * 2);
  for (let i = 0; i < uv.length / 2; i++) {
    uv[i * 2] = xyz[i * 3] / 3.7;
    uv[i * 2 + 1] = xyz[i * 3 + 2] / 3.7;
  }
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  const mat = surface('soil', 0x97a07f);
  mat.roughness = 0.95;
  patch(mat, 'land', (s) => {
    s.uniforms.uCliff = { value: texture('textures/night/cliff.webp', false) };
    s.uniforms.uMoss = { value: texture('textures/night/rock.webp', false) };
    s.uniforms.uWet = weather.wet;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLand,vLandN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLand=position;vLandN=normal;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLand,vLandN; uniform sampler2D uCliff,uMoss; uniform float uWet; float crag; float cragLum;
        ${NOISE}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 ln=normalize(vLandN); float grain=fbm(vLand.xz*.55);
        crag=smoothstep(.88,.66,ln.y+(grain-.5)*.24);
        vec3 aw=pow(abs(ln),vec3(4.)); aw/=aw.x+aw.y+aw.z;
        vec3 cl=texture2D(uCliff,vLand.zy*.115).rgb*aw.x+texture2D(uCliff,vLand.xz*.115).rgb*aw.y+texture2D(uCliff,vLand.xy*.115).rgb*aw.z;
        vec3 cl2=texture2D(uCliff,vLand.zy*.031+.3).rgb*aw.x+texture2D(uCliff,vLand.xz*.031).rgb*aw.y+texture2D(uCliff,vLand.xy*.031+.6).rgb*aw.z;
        cl*=.55+cl2*2.1; cragLum=dot(cl,vec3(.33));
        vec3 moss=texture2D(uMoss,vLand.xz*.21).rgb*vec3(.62,.86,.46);
        float mossy=smoothstep(.5,.68,fbm(vLand.xz*.31+11.));
        diffuseColor.rgb=mix(diffuseColor.rgb,moss,mossy*.72)*(.62+.7*grain);
        diffuseColor.rgb=mix(diffuseColor.rgb,cl*vec3(.8,.88,.98)*mix(1.,.7,mossy),crag);
        diffuseColor.rgb*=mix(.5,1.,smoothstep(${(RIVER - 0.2).toFixed(1)},${(RIVER + 1.8).toFixed(1)},vLand.y));
        diffuseColor.rgb*=1.-.22*uWet;`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.62,crag*uWet);')
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 bareN=normal;
        #include <normal_fragment_maps>
        {vec3 sx=dFdx(vViewPosition),sy=dFdy(vViewPosition);float hx=dFdx(cragLum),hy=dFdy(cragLum);
        vec3 r1=cross(sy,bareN),r2=cross(bareN,sx);float det=dot(sx,r1);vec3 gr=sign(det)*(hx*r1+hy*r2);
        vec3 cn=normalize(abs(det)*bareN+gr*.55);normal=normalize(mix(normal,cn,crag));}`,
      );
  });
  const mesh = new T.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.name = 'Valley floor';
  return mesh;
}

export function makeRiver() {
  const g = new T.RingGeometry(HUB, BANK + 1, 160, 5).rotateX(-Math.PI / 2);
  const mat = new T.MeshStandardMaterial({ color: 0x0b2530, roughness: 0.12, metalness: 0.1 });
  mat.envMapIntensity = 1.5;
  patch(mat, 'river', (s) => {
    s.uniforms.uTime = weather.time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRiver;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRiver=position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vRiver; uniform float uTime; float foam; ${NOISE}
        float surf(vec2 q){float r=length(q),a=atan(q.x,-q.y)*21.; vec2 f=vec2(a*1.05-uTime*1.55,r*.9);
          return fbm(f)*.6+fbm(f*2.3+vec2(-uTime*.8,3.))*.4;}`,
      )
      .replace(
        '#include <map_fragment>',
        `float fr=length(vRiver.xz); float sh=surf(vRiver.xz);
        float bank=smoothstep(17.6,15.6,fr)+smoothstep(27.2,29.,fr);
        foam=smoothstep(.6,.74,sh+bank*.24); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.52,.56),foam*.5);`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(.1,.75,foam);')
      .replace(
        '#include <normal_fragment_maps>',
        `{float e=.09;float a0=surf(vRiver.xz),ax=surf(vRiver.xz+vec2(e,0.)),az=surf(vRiver.xz+vec2(0.,e));
        normal=normalize((viewMatrix*vec4(normalize(vec3((a0-ax)*4.6,1.,(a0-az)*4.6)),0.)).xyz);}`,
      );
  });
  const mesh = new T.Mesh(g, mat);
  mesh.position.y = RIVER;
  mesh.name = 'River';
  return mesh;
}

// --- Trees --------------------------------------------------------------------------------------
/** One drooping spruce bough, painted needle by needle. */
function boughMap(seed: number) {
  const r = rng(seed);
  return canvasMap(256, 512, (c) => {
    c.lineCap = 'round';
    const line = (x: number, y: number, dx: number, dy: number, w: number, color: string) => {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + dx, y + dy);
      c.lineWidth = w;
      c.strokeStyle = color;
      c.stroke();
    };
    const tones = ['#1d2f24', '#2b4430', '#3b573b', '#4d6a45', '#66805a', '#7f9670'];
    line(128, 512, 0, -490, 7, '#4a3a2c');
    for (let i = 0; i < 46; i++) {
      const k = i / 46,
        y = 500 - k * 482,
        side = i % 2 ? 1 : -1;
      const len = (26 + 92 * Math.sin(Math.PI * Math.min(1, 0.22 + k * 0.72))) * (0.62 + 0.38 * r()) * (1 - k * 0.45);
      const rise = -len * (0.35 + 0.5 * r());
      line(128, y, side * len, rise, 3, '#3d3226');
      const count = Math.ceil(len / 2.1);
      for (let j = 0; j < count; j++) {
        const a = j / count,
          px = 128 + side * len * a,
          py = y + rise * a;
        for (const s of [-1, 1]) {
          const l = (15 + 9 * r()) * (1 - a * 0.4);
          const tone = tones[Math.min(5, Math.floor(r() * 3.4 + a * 1.8 + k * 0.8))];
          line(px, py, side * l * (0.55 + 0.3 * r()), -l * 0.35 + s * l * (0.45 + 0.4 * r()), 1.9, tone);
        }
      }
    }
  });
}
function spruce(seed: number, whorls = 24, spokes = 6) {
  const r = rng(seed);
  const xyz: number[] = [],
    nrm: number[] = [],
    uv: number[] = [],
    col: number[] = [],
    index: number[] = [];
  for (let w = 0; w < whorls; w++) {
    const k = w / (whorls - 1);
    const y = 0.1 + 0.87 * Math.pow(k, 0.94);
    const reach = (0.235 * Math.pow(1 - k, 0.78) + 0.016) * (0.7 + 0.55 * r());
    const n = k > 0.9 ? 4 : spokes;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + w * 1.17 + r() * 0.5;
      const len = reach * (0.78 + 0.4 * r());
      const half = len * (spokes < 6 ? 0.6 : 0.5) + 0.012;
      const sx = Math.sin(a),
        cz = Math.cos(a);
      const droop = (0.42 + 0.5 * (1 - k) + 0.25 * r()) * len;
      const base = xyz.length / 3;
      for (let j = 0; j <= 3; j++) {
        const t = j / 3;
        const out = len * t,
          yy = y - droop * t * t + len * 0.22 * t;
        for (const s of [-1, 0, 1]) {
          const w2 = s * half;
          xyz.push(sx * out + cz * w2, yy - Math.abs(s) * half * 0.42, cz * out - sx * w2);
          const nx = sx * 0.62 + cz * s * 0.42,
            nz = cz * 0.62 - sx * s * 0.42;
          const l = Math.hypot(nx, 0.72, nz);
          nrm.push(nx / l, 0.72 / l, nz / l);
          uv.push(0.5 + s * 0.5, 0.02 + 0.96 * t);
          const ao = 0.3 + 0.7 * t * (0.6 + 0.4 * k);
          col.push(ao, ao, ao);
        }
      }
      for (let j = 0; j < 3; j++)
        for (let q = 0; q < 2; q++) {
          const v = base + j * 3 + q;
          index.push(v, v + 1, v + 3, v + 1, v + 4, v + 3);
        }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  return g;
}

export function crag(detail: number, seed = 1) {
  const src = new T.IcosahedronGeometry(1, detail);
  const p = src.attributes.position,
    uv = src.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const n =
      1 +
      0.1 * Math.sin(6 * x + 4 * y + seed) * Math.cos(5 * z + seed * 2) +
      0.055 * Math.sin(17 * z + 7 * y + x * 11 + seed) +
      0.2 * (Math.abs(Math.sin(2.3 * x + seed * 3 + z)) - 0.5);
    x = n * x + 0.2 * y;
    z = n * z - 0.16 * y;
    y = n * Math.sign(y) * Math.pow(Math.abs(y), 0.75);
    p.setXYZ(i, x, y, z);
    uv.setXY(i, x + z * 0.67, y + 0.29 * z);
  }
  src.computeVertexNormals();
  // Smooth across facets: average normals of coincident points.
  const sum = new Map<string, T.Vector3>();
  const key = (i: number) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
  const nn = src.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const v = sum.get(key(i)) ?? new T.Vector3();
    v.add(new T.Vector3().fromBufferAttribute(nn, i));
    sum.set(key(i), v);
  }
  for (let i = 0; i < p.count; i++) {
    const v = sum.get(key(i))!.clone().normalize();
    nn.setXYZ(i, v.x, v.y, v.z);
  }
  return src;
}

function fernMap() {
  const r = rng(78);
  return canvasMap(192, 512, (c) => {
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
        c.fillStyle = 'hsl(' + (74 + r() * 22) + ',38%,' + (24 + t * 19 + r() * 9) + '%)';
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + length * 0.65, y - 2, x + length, y - 22);
        c.quadraticCurveTo(x + length * 0.41, y - 20, x, y - 8);
        c.fill();
      }
  });
}
function frond() {
  const xyz: number[] = [],
    nrm: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  for (let f = 0; f < 9; f++) {
    const a = f * 2.399,
      lift = 0.75 + ((f * 0.37) % 0.5),
      len = 0.75 + ((f * 0.61) % 0.45);
    const base = xyz.length / 3;
    for (let j = 0; j <= 4; j++) {
      const t = j / 4;
      const y = (1.5 * t - 1.12 * t * t) * lift,
        out = t * len;
      for (const s of [-1, 1]) {
        xyz.push(Math.sin(a) * out + Math.cos(a) * s * 0.21, y - 0.05, Math.cos(a) * out - Math.sin(a) * s * 0.21);
        nrm.push(Math.sin(a) * 0.4, 0.9, Math.cos(a) * 0.4);
        uv.push(0.5 + s * 0.5, t);
      }
    }
    for (let j = 0; j < 4; j++) {
      const v = base + j * 2;
      index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}
function tuft(r: () => number) {
  const p: number[] = [],
    c: number[] = [],
    n: number[] = [];
  for (let i = 0; i < 17; i++) {
    const a = r() * 6.28,
      q = Math.sqrt(r()) * 0.5,
      b = r() * 6.28;
    const x = Math.sin(b) * q,
      z = Math.cos(b) * q,
      h = 0.3 + r() * 0.8,
      w = 0.021;
    const dx = w * Math.cos(a),
      dz = w * Math.sin(a),
      lx = 0.32 * h * Math.sin(a),
      lz = -0.32 * h * Math.cos(a);
    const mx = x + lx * 0.32,
      mz = z + lz * 0.32,
      my = h * 0.6;
    const v = [
      [x - dx, 0, z - dz], [x + dx, 0, z + dz], [mx + dx * 0.7, my, mz + dz * 0.7],
      [x - dx, 0, z - dz], [mx + dx * 0.7, my, mz + dz * 0.7], [mx - dx * 0.7, my, mz - dz * 0.7],
      [mx - dx * 0.7, my, mz - dz * 0.7], [mx + dx * 0.7, my, mz + dz * 0.7], [x + lx, h, z + lz],
    ];
    const dry = r();
    for (const q3 of v) {
      p.push(...q3);
      const t = q3[1] / h;
      const root = [0.045, 0.075, 0.03],
        tip = [0.2 + dry * 0.24, 0.31 + dry * 0.14, 0.12 + dry * 0.05];
      c.push(...root.map((v0, k) => v0 + (tip[k] - v0) * t));
      n.push(lx * 0.4, 1, lz * 0.4);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
  return g;
}

/** Is there room for something of radius r here? Keeps roads, courts, doors and pedestals clear. */
export function clear(x: number, z: number, r: number) {
  const dist = Math.hypot(x, z);
  if (dist < HUB && dist > HUB - 0.35) return false;
  if (dist > HUB && dist < BANK + 0.8) return false;
  const [u, d] = toLocal(siteAt(x, z), x, z);
  if (Math.abs(u) < 2.45 + r && d < 48) return false;
  if (dist < 6.4 + r) return false;
  if (d > BANK && d < 60 && Math.abs(u) < 13.2 && d > 45.6) return false;
  const c = Math.cos(HOUSE.yaw),
    s = Math.sin(HOUSE.yaw),
    hx = x - HOUSE.x,
    hz = z - HOUSE.z;
  const lx = hx * c - hz * s,
    lz = hx * s + hz * c;
  if (lx > HOUSE.minX - r && lx < HOUSE.maxX + r && lz > HOUSE.minZ - r && lz < HOUSE.maxZ + r + 0.7) return false;
  for (const [a, b] of TRAPS) if (Math.hypot(x - a, z - b) < 1.7 + r) return false;
  for (const [a, b] of SOCKETS) if (Math.hypot(x - a, z - b) < 0.8 + r) return false;
  return true;
}

export function makeForest(root: T.Object3D) {
  const r = rng(2819);
  const barkMat = surface('bark', 0x86786c, 1);
  const trunkG = new T.CylinderGeometry(0.12, 1, 1, 7, 4);
  {
    const p = trunkG.attributes.position,
      uv = trunkG.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) + 0.5;
      const flare = 1 + 0.9 * Math.pow(1 - y, 9);
      p.setXYZ(i, p.getX(i) * flare, y, p.getZ(i) * flare);
      uv.setXY(i, uv.getX(i) * 2, y * 11);
    }
  }
  const trunks = new Batch(trunkG, barkMat, true, 26);
  const boughs = [3, 12].map((s) => {
    const mat = new T.MeshLambertMaterial({ map: boughMap(s), vertexColors: true, side: T.DoubleSide, alphaTest: 0.33, color: 0xb9cbd6 });
    sway(mat, 0.02, 'card');
    patch(mat, 'lens', (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        {float d=vFogDepthLens;float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));if(d<4.6&&n>smoothstep(1.3,4.6,d))discard;}`,
      ).replace('#include <common>', '#include <common>\nvarying float vFogDepthLens;');
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFogDepthLens;').replace('#include <project_vertex>', '#include <project_vertex>\nvFogDepthLens=-mvPosition.z;');
    });
    return mat;
  });
  const crowns = [11, 47, 83].map((s, i) => new Batch(spruce(s), boughs[i % 2], true, 26));
  const distant = new Batch(spruce(29, 14, 4), boughs[0], false, 40);
  const rocks = new Batch(crag(2), surface('rock', 0xc2c3bb, 0.8), true, 26);
  const boulders = new Batch(crag(3, 4), surface('cliff', 0xaebac4, 0.6), true, 26);
  const tree = (x: number, z: number, h: number) => {
    const y = heightAt(x, z) - 0.15,
      a = r() * 6.28,
      wide = h * (0.95 + 0.35 * r());
    trunks.add(x, y, z, h * 0.026, h * 0.96, h * 0.026, a, 0, 0, 0.7 + r() * 0.4);
    (Math.hypot(x, z) > 38 ? distant : crowns[Math.floor(r() * 3)]).add(x, y, z, wide, h, wide, a, (r() - 0.5) * 0.05, (r() - 0.5) * 0.05, 0.6 + r() * 0.6);
  };
  HOME_PINES.forEach(([x, z], i) => tree(x, z, 10.5 + (i % 3) * 2.4));
  // Ranks of spruce crowd the outer bank and thin toward the peaks.
  for (let i = 0; i < 560; i++) {
    const a = r() * 6.283,
      d = BANK + 1.2 + Math.pow(r(), 0.82) * 58;
    const x = Math.sin(a) * d,
      z = -Math.cos(a) * d;
    const [u, out] = toLocal(siteAt(x, z), x, z);
    if (Math.abs(u) < 12.4 && out < 63) continue;
    tree(x, z, 11 + r() * 13);
    if (r() < 0.34) {
      const s = 0.8 + r() * 2.2;
      boulders.add(x + 2.4 * r(), heightAt(x, z) - s * 0.2, z + 2.4 * r(), s * 1.2, s * 0.8, s, r() * 6, 0, 0, 0.55 + r() * 0.5);
    }
  }
  // Fallen rock in the river and along both cliffs.
  for (let i = 0; i < 260; i++) {
    const a = r() * 6.283,
      near = r() < 0.5;
    const d = near ? 15.2 + r() * 3.2 : 29.2 - r() * 4.2;
    const x = Math.sin(a) * d,
      z = -Math.cos(a) * d,
      s = 0.35 + r() * r() * 2;
    boulders.add(x, Math.max(RIVER - 0.2, heightAt(x, z) - 0.1), z, s * 1.3, s, s, r() * 6, 0, 0.2 * r(), 0.45 + r() * 0.4);
  }
  // Undergrowth
  const grassMat = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true, color: 0xcfe0d6 });
  sway(grassMat, 0.17);
  const grass = new Batch(tuft(r), grassMat, false, 11);
  const fernMat = new T.MeshLambertMaterial({ map: fernMap(), color: 0xb6c6bd, alphaTest: 0.42, side: T.DoubleSide });
  sway(fernMat, 0.05);
  const ferns = new Batch(frond(), fernMat, false, 13);
  const caps = new Batch(
    new T.SphereGeometry(0.5, 9, 5, 0, 6.3, 0, 1.75),
    new T.MeshStandardMaterial({ color: 0x2d6d86, emissive: 0x2fb6e0, emissiveIntensity: 1.25, roughness: 0.5 }),
    false,
    20,
  );
  const stems = new Batch(new T.CylinderGeometry(0.3, 0.5, 1, 6), new T.MeshStandardMaterial({ color: 0xb8c4c4, roughness: 0.8 }), false, 20);
  const scatter = (count: number, fn: (x: number, z: number) => void) => {
    for (let i = 0, guard = 0; i < count && guard < count * 6; guard++) {
      let x: number, z: number;
      if (r() < 0.42) {
        const a = r() * 6.283,
          d = Math.sqrt(r()) * HUB;
        x = Math.sin(a) * d;
        z = -Math.cos(a) * d;
      } else {
        const site = Math.floor(r() * 5),
          c = Math.cos(BEARING[site]),
          s = Math.sin(BEARING[site]);
        const u = (r() < 0.5 ? -1 : 1) * (2.3 + Math.pow(r(), 1.4) * 13),
          d = BANK + 0.8 + r() * 17;
        x = u * c + d * s;
        z = u * s - d * c;
      }
      if (!clear(x, z, 0.15)) continue;
      i++;
      fn(x, z);
    }
  };
  scatter(5200, (x, z) => {
    const k = 0.5 + 0.65 * r();
    grass.add(x, heightAt(x, z) - 0.03, z, k, k * 0.72, k, r() * 6, 0, 0, 0.6 + r() * 0.5);
  });
  scatter(430, (x, z) => {
    const k = 0.5 + 0.75 * r();
    ferns.add(x, heightAt(x, z) - 0.03, z, k, k, k, r() * 6, 0, 0, 0.55 + r() * 0.6);
  });
  scatter(620, (x, z) => {
    const s = 0.06 + 0.3 * r() * r();
    rocks.add(x, heightAt(x, z), z, s * 1.2, s * 0.7, s, r() * 6, 0, r() * 0.4, 0.55 + r() * 0.5);
  });
  scatter(46, (x, z) => {
    for (let i = 0; i < 4; i++) {
      const h = 0.09 + 0.17 * r(),
        a = x + (r() - 0.5) * 0.5,
        b = z + (r() - 0.5) * 0.5,
        y = heightAt(a, b);
      stems.add(a, y + h * 0.5, b, 0.032, h, 0.032);
      caps.add(a, y + h * 0.92, b, h * 0.75, h * 0.42, h * 0.75, 0, r() * 0.2, r() * 0.2, 0.7 + 0.5 * r());
    }
  });
  for (const b of [trunks, ...crowns, distant, rocks, boulders, grass, ferns, caps, stems]) b.mount(root);
  return {
    density(k: number) {
      grass.density(k);
      ferns.density(0.4 + 0.6 * k);
    },
  };
}
