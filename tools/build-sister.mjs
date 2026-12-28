// Builds the little sister from the MakeHuman base mesh and its child targets (all CC0).
// Usage: node tools/build-sister.mjs <makehuman/makehuman/data> [out.glb]
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, weld, prune } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { readFileSync, statSync } from 'node:fs';
const [data, out = new URL('../assets/models/sister.glb', import.meta.url).pathname] = process.argv.slice(2);
const V = [], VT = [], faces = [];
let group = '';
for (const line of readFileSync(data + '/3dobjs/base.obj', 'utf8').split('\n')) {
  const p = line.trim().split(/\s+/);
  if (p[0] === 'v') V.push(p.slice(1, 4).map(Number));
  else if (p[0] === 'vt') VT.push([Number(p[1]), 1 - Number(p[2])]);
  else if (p[0] === 'g') group = p[1];
  else if (p[0] === 'f' && !group.startsWith('joint')) faces.push({ g: group, v: p.slice(1).map((q) => q.split('/').map((n) => Number(n) - 1)) });
}
const T = data + '/targets/';
const apply = (file, k) => {
  for (const l of readFileSync(T + file + '.target', 'utf8').split('\n')) {
    if (!l || l[0] === '#') continue;
    const [i, x, y, z] = l.trim().split(/\s+/).map(Number);
    if (V[i]) V[i] = [V[i][0] + x * k, V[i][1] + y * k, V[i][2] + z * k];
  }
};
apply('macrodetails/caucasian-female-child', 1);
apply('macrodetails/universal-female-child-averagemuscle-averageweight', 1);
for (const [f, k] of [['eyes/r-eye-scale-incr', 0.28], ['eyes/l-eye-scale-incr', 0.28], ['nose/nose-scale-horiz-decr', 0.25], ['mouth/mouth-corner-puller', 0]]) try { apply(f, k); } catch { console.log('no target', f); }

const sk = JSON.parse(readFileSync(data + '/rigs/default.mhskel'));
const W = JSON.parse(readFileSync(data + '/rigs/default_weights.mhw')).weights;
const joint = (n) => { const l = sk.joints[n]; return [0, 1, 2].map((a) => l.reduce((s, i) => s + V[i][a], 0) / l.length); };
const KEEP = { hips: 'root', spine: 'spine05', chest: 'spine02', neck: 'neck01', head: 'head', jaw: 'jaw' };
for (const s of ['L', 'R']) Object.assign(KEEP, { [s + '_shoulder']: 'clavicle.' + s, [s + '_arm']: 'upperarm01.' + s, [s + '_elbow']: 'lowerarm01.' + s, [s + '_wrist']: 'wrist.' + s, [s + '_leg']: 'upperleg01.' + s, [s + '_knee']: 'lowerleg01.' + s, [s + '_ankle']: 'foot.' + s });
const names = Object.keys(KEEP), src = Object.values(KEEP);
const up = (b) => { while (b && !src.includes(b)) b = sk.bones[b].parent; return b ? src.indexOf(b) : 0; };
const parent = names.map((_, i) => (sk.bones[src[i]].parent ? up(sk.bones[src[i]].parent) : -1));
const floor = Math.min(...faces.filter((f) => f.g === 'body').flatMap((f) => f.v.map(([i]) => V[i][1])));
const m = (p) => [p[0] * 0.1, (p[1] - floor) * 0.1, p[2] * 0.1];
const head = src.map((b) => m(joint(sk.bones[b].head)));
const weight = V.map(() => new Map());
for (const [b, list] of Object.entries(W)) for (const [i, w] of list) { const k = up(b); weight[i]?.set(k, (weight[i].get(k) ?? 0) + w); }
const P = V.map(m);
const J = (n) => head[names.indexOf(n)];
const eye = (s) => { const f = faces.filter((q) => q.g === `helper-${s}-eye`).flatMap((q) => q.v.map(([i]) => P[i])); return [0, 1, 2].map((a) => (Math.max(...f.map((v) => v[a])) + Math.min(...f.map((v) => v[a]))) / 2); };
const eyes = [eye('l'), eye('r')];
const top = Math.max(...faces.filter((f) => f.g === 'body').flatMap((f) => f.v.map(([i]) => P[i][1])));
const chin = J('head')[1];
console.log('height', top.toFixed(3), 'eyes', eyes.map((e) => e.map((v) => v.toFixed(3))), 'head', J('head').map((v) => v.toFixed(3)), 'jaw', J('jaw').map((v) => v.toFixed(3)));

const normals = P.map(() => [0, 0, 0]);
for (const f of faces) {
  const [a, b, c] = f.v.map(([i]) => P[i]);
  const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  for (const [i] of f.v) for (let k = 0; k < 3; k++) normals[i][k] += n[k];
}
for (const n of normals) { const l = Math.hypot(...n) || 1; n[0] /= l; n[1] /= l; n[2] /= l; }
const push = (i, d) => { P[i] = P[i].map((v, k) => v + normals[i][k] * d); };

const doc = new Document(), buf = doc.createBuffer();
const nodes = names.map((n) => doc.createNode(n));
nodes.forEach((n, i) => {
  const p = parent[i];
  n.setTranslation(p < 0 ? head[i] : head[i].map((v, k) => v - head[p][k]));
  if (p >= 0) nodes[p].addChild(n);
});
const ibm = new Float32Array(names.length * 16);
head.forEach((h, i) => ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -h[0], -h[1], -h[2], 1], i * 16));
const skin = doc.createSkin().setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buf)).setSkeleton(nodes[0]);
nodes.forEach((n) => skin.addJoint(n));
const mesh = doc.createMesh('sister'), scene = doc.createScene();
scene.addChild(nodes[0]).addChild(doc.createNode('body').setMesh(mesh).setSkin(skin));

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
const near = (p, q, r) => smooth(r, r * 0.25, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
const mouthY = (eyes[0][1] * 0.36 + (chin + 0.0) * 0.64);
const lips = faces.filter((f) => f.g === 'body').flatMap((f) => f.v.map(([i]) => i));
const frontZ = Math.max(...lips.filter((i) => P[i][1] > chin).map((i) => P[i][2]));
const nose = P[lips.reduce((b, i) => (P[i][1] > chin && P[i][2] > P[b][2] ? i : b), lips[0])];
const teeth = faces.filter((f) => f.g === 'helper-upper-teeth').flatMap((f) => f.v.map(([i]) => P[i]));
const lipY = Math.min(...teeth.map((t) => t[1]));
console.log('nose', nose.map((v) => v.toFixed(3)), 'lip line', lipY.toFixed(3), frontZ.toFixed(3), mouthY.toFixed(3));
const skinTone = (i) => {
  const p = P[i];
  let c = [0.83, 0.58, 0.45];
  for (const e of eyes) {
    const cheek = [e[0] * 1.25, lipY + (e[1] - lipY) * 0.42, nose[2] - 0.028];
    c = mix(c, [0.82, 0.4, 0.33], 0.34 * near(p, cheek, 0.03));
    const dx = p[0] - e[0] * 1.03, dy = p[1] - (e[1] + 0.0185 - Math.abs(dx) * 0.13 + dx * Math.sign(e[0]) * 0.06);
    c = mix(c, [0.24, 0.12, 0.06], 0.8 * smooth(0.0042, 0.0015, Math.abs(dy)) * smooth(0.0195, 0.012, Math.abs(dx)) * (p[2] > e[2] - 0.012 ? 1 : 0));
    c = mix(c, [0.4, 0.2, 0.16], 0.3 * smooth(0.017, 0.011, Math.hypot(p[0] - e[0], p[1] - e[1])) * (p[2] > e[2] ? 1 : 0));
  }
  c = mix(c, [0.86, 0.42, 0.33], 0.4 * near(p, nose, 0.014));
  const l = Math.hypot(p[0] / 0.0185, (p[1] - lipY + 0.002) / 0.0082);
  if (p[2] > nose[2] - 0.026) c = mix(c, [0.68, 0.3, 0.28], 0.75 * smooth(1.05, 0.75, l));
  if (p[1] < chin && Math.abs(p[0]) > 0.2) c = mix(c, [0.82, 0.45, 0.36], 0.25);
  return c;
};
const wrist = Math.abs(J('L_wrist')[0]), waist = J('hips')[1] + 0.055, shoulderY = J('L_arm')[1];
const neckCut = J('neck')[1] + 0.005;
const part = (name, pick, opts) => {
  const map = new Map(), pos = [], nor = [], uv = [], col = [], jn = [], wt = [], idx = [];
  const vert = ([i, t]) => {
    const key = i + '/' + t;
    if (map.has(key)) return map.get(key);
    const n = pos.length / 3;
    map.set(key, n);
    pos.push(...P[i]); nor.push(...normals[i]);
    uv.push(...(opts.uv ? opts.uv(i) : VT[t] ?? [0, 0])); col.push(...opts.color(i).map((v) => Math.pow(v, 2.2)), 1);
    const w = [...weight[i]].sort((a, b) => b[1] - a[1]).slice(0, 4);
    if (!w.length) w.push([opts.bone ?? names.indexOf('head'), 1]);
    const s = w.reduce((a, b) => a + b[1], 0);
    for (let k = 0; k < 4; k++) { jn.push(w[k]?.[0] ?? 0); wt.push((w[k]?.[1] ?? 0) / s); }
    return n;
  };
  for (const f of faces) if (pick(f)) { const v = f.v.map(vert); for (let k = 2; k < v.length; k++) idx.push(v[0], v[k - 1], v[k]); }
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  const mat = doc.createMaterial(name).setRoughnessFactor(opts.rough).setMetallicFactor(0).setDoubleSided(!!opts.two);
  if (opts.map) mat.setBaseColorTexture(opts.map).setAlphaMode(opts.cut ? 'MASK' : 'OPAQUE');
  mesh.addPrimitive(doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', new Uint32Array(idx)))
    .setAttribute('POSITION', acc('VEC3', new Float32Array(pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(nor)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv))).setAttribute('COLOR_0', acc('VEC4', new Float32Array(col)))
    .setAttribute('JOINTS_0', acc('VEC4', new Uint16Array(jn))).setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(wt))));
  console.log(name, idx.length / 3, 'tris');
};
const cy = (f) => f.v.reduce((s, [i]) => s + P[i][1], 0) / f.v.length, cx = (f) => Math.abs(f.v.reduce((s, [i]) => s + P[i][0], 0) / f.v.length);
const seen = new Set();
for (const f of faces) if (['helper-tights', 'helper-skirt'].includes(f.g)) for (const [i] of f.v) if (!seen.has(i)) { seen.add(i); push(i, f.g === 'helper-skirt' ? 0.006 : P[i][1] > waist ? 0.0045 : 0.0025); }
// Soft folds in the skirt, deeper toward the hem.
const hem = Math.min(...faces.filter((f) => f.g === 'helper-skirt').flatMap((f) => f.v.map(([i]) => P[i][1])));
for (const i of new Set(faces.filter((f) => f.g === 'helper-skirt').flatMap((f) => f.v.map(([k]) => k)))) {
  const p = P[i], t = Math.min(1, Math.max(0, (waist - p[1]) / (waist - hem))), a = Math.atan2(p[0], p[2]);
  const k = 1 + t * (0.1 + 0.05 * Math.sin(a * 11) + 0.025 * Math.sin(a * 23 + 2));
  P[i] = [p[0] * k, p[1] - t * t * 0.05 + 0.006 * Math.sin(a * 5) * t, p[2] * k];
}
const cloth = (i) => { const p = P[i], a = Math.atan2(p[0], p[2]); const b = 0.86 + 0.14 * Math.sin(a * 11) * (p[1] < waist ? 1 : 0.15); return Math.abs(p[1] - waist) < 0.014 && Math.abs(p[0]) < 0.16 ? [0.3, 0.05, 0.05] : p[1] < hem + 0.02 ? [0.42, 0.3, 0.2] : [0.63 * b, 0.54 * b, 0.41 * b]; };
part('skin', (f) => f.g === 'body' && (cy(f) > neckCut - 0.03 && cx(f) < 0.09 || cx(f) > wrist - 0.045), { color: skinTone, rough: 0.52 });
part('dress', (f) => f.g === 'helper-skirt' || (f.g === 'helper-tights' && cy(f) > waist - 0.02 && cx(f) < wrist - 0.012 && cy(f) < neckCut + 0.012), { color: cloth, rough: 0.95, two: true });
part('stockings', (f) => f.g === 'helper-tights' && cy(f) < waist && cy(f) > J('L_ankle')[1] + 0.03, { color: () => [0.2, 0.17, 0.15], rough: 1 });
part('shoes', (f) => f.g === 'helper-tights' && cy(f) <= J('L_ankle')[1] + 0.035, { color: () => [0.17, 0.09, 0.05], rough: 0.55 });
// Eyes: wet spheres with a painted iris facing forward.
const E = 256, epx = Buffer.alloc(E * E * 3);
for (let y = 0; y < E; y++) for (let x = 0; x < E; x++) {
  const u = (x / E - 0.5) * 2, v = (y / E - 0.5) * 2, r = Math.hypot(u, v), a = Math.atan2(v, u), o = (y * E + x) * 3;
  const ray = 0.75 + 0.25 * Math.sin(a * 47 + 5 * Math.sin(a * 9)) * Math.sin(a * 31);
  let c = mix([222, 208, 200], [196, 150, 140], smooth(0.62, 1, r));
  c = mix(c, [40, 24, 16], smooth(0.5, 0.455, r));
  c = mix(c, [118 * ray, 70 * ray, 34 * ray], smooth(0.455, 0.39, r));
  c = mix(c, [62 * ray, 34 * ray, 18 * ray], 0.7 * smooth(0.3, 0.2, r));
  c = mix(c, [8, 5, 5], smooth(0.2, 0.17, r));
  if (v < -0.28 && r > 0.2) c = c.map((q) => q * 0.72);
  epx[o] = c[0]; epx[o + 1] = c[1]; epx[o + 2] = c[2];
}
const eyeTex = doc.createTexture('eye').setMimeType('image/webp').setImage(await sharp(epx, { raw: { width: E, height: E, channels: 3 } }).webp({ quality: 88 }).toBuffer());
const eyeballs = { pos: [], nor: [], uv: [], col: [], idx: [], skin: [] };
eyes.forEach((e) => {
  const pts = faces.filter((f) => /helper-[lr]-eye$/.test(f.g)).flatMap((f) => f.v.map(([i]) => P[i])).filter((q) => Math.sign(q[0]) === Math.sign(e[0]));
  const R = (Math.max(...pts.map((q) => q[1])) - Math.min(...pts.map((q) => q[1]))) / 2, base = eyeballs.pos.length / 3, n = 20;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const th = (j / n) * Math.PI * 0.62, ph = (i / n) * 6.2832, d = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
    eyeballs.pos.push(...d.map((v, k) => e[k] + v * R)); eyeballs.nor.push(...d); eyeballs.uv.push(0.5 + d[0] * 0.5, 0.5 - d[1] * 0.5); eyeballs.col.push(1, 1, 1, 1);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = base + j * (n + 1) + i; eyeballs.idx.push(v, v + n + 1, v + 1, v + 1, v + n + 1, v + n + 2); }
});
// Hair: painted strands, cut ragged toward the ends.
const S = 512, px = Buffer.alloc(S * S * 4);
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const strand = Array.from({ length: S }, () => rnd()), end = Array.from({ length: S }, () => rnd());
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  const w = (Math.round(x + 5 * Math.sin(y * 0.018 + x * 0.05)) + S) % S;
  const n = 0.5 * strand[w] + 0.3 * strand[(w >> 1) * 2 % S] + 0.2 * strand[(w >> 3) * 8 % S];
  const k = 0.62 + 0.5 * n, o = (y * S + x) * 4;
  px[o] = 255 * Math.min(1, 0.4 * k); px[o + 1] = 255 * Math.min(1, 0.235 * k); px[o + 2] = 255 * Math.min(1, 0.135 * k);
  px[o + 3] = y / S > 0.8 + 0.2 * end[(w >> 1) * 2] ? 0 : 255;
}
const hairTex = doc.createTexture('hair').setMimeType('image/webp').setImage(await sharp(px, { raw: { width: S, height: S, channels: 4 } }).webp({ quality: 82 }).toBuffer());
// Extra geometry with its own skinning: ribbons of hair, belt, cuffs, collar.
const custom = (name, g, opts) => {
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  const n = g.pos.length / 3, jn = new Uint16Array(n * 4), wt = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) (g.skin[i] ?? [[names.indexOf('head'), 1]]).forEach(([b, w], k) => { jn[i * 4 + k] = b; wt[i * 4 + k] = w; });
  const mat = doc.createMaterial(name).setRoughnessFactor(opts.rough).setMetallicFactor(0).setDoubleSided(true);
  if (opts.map) mat.setBaseColorTexture(opts.map).setAlphaMode(opts.solid ? 'OPAQUE' : 'MASK').setAlphaCutoff(0.4);
  mesh.addPrimitive(doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', new Uint32Array(g.idx)))
    .setAttribute('POSITION', acc('VEC3', new Float32Array(g.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.nor)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.uv))).setAttribute('COLOR_0', acc('VEC4', new Float32Array(g.col)))
    .setAttribute('JOINTS_0', acc('VEC4', jn)).setAttribute('WEIGHTS_0', acc('VEC4', wt)));
  console.log(name, g.idx.length / 3, 'tris');
};
const geo = () => ({ pos: [], nor: [], uv: [], col: [], idx: [], skin: [] });
const sub = (a, b) => a.map((v, k) => v - b[k]), add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const eyeY = eyes[0][1];
const skull = [...new Set(faces.filter((f) => f.g === 'body').flatMap((f) => f.v.map(([i]) => i)))].filter((i) => P[i][1] > lipY - 0.02 && Math.abs(P[i][0]) < 0.12);
const hairy = (p) => p[1] - (eyeY + 0.05) + Math.max(0, 0.05 - p[2]) * 1.35 - Math.max(0, p[2] - 0.05) * 0.1;
const torso = [...seen].filter((i) => P[i][1] > waist + 0.06);
const hug = [...skull, ...torso].map((i) => [P[i], normals[i]]);
const surface = (p) => { let d = 9, b = hug[0]; for (const h of hug) { const q = (h[0][0] - p[0]) ** 2 + (h[0][1] - p[1]) ** 2 + (h[0][2] - p[2]) ** 2; if (q < d) { d = q; b = h; } } return [b[1], dot(sub(p, b[0]), b[1])]; };
const cap = geo();
{
  const map = new Map();
  for (const f of faces) if (f.g === 'body' && f.v.every(([i]) => skull.includes(i) && hairy(P[i]) > -0.004)) {
    const v = f.v.map(([i]) => {
      if (map.has(i)) return map.get(i);
      const n = cap.pos.length / 3; map.set(i, n);
      cap.pos.push(...add(P[i], normals[i], 0.005)); cap.nor.push(...normals[i]);
      cap.uv.push(P[i][0] * 9 + 0.5, 0.2 + (top - P[i][1]) * 1.5); cap.col.push(0.4, 0.4, 0.4, 1);
      return n;
    });
    for (let k = 2; k < v.length; k++) cap.idx.push(v[0], v[k - 1], v[k]);
  }
}
const locks = geo(), roots = skull.filter((i) => hairy(P[i]) > 0.001);
const chestI = names.indexOf('chest'), headI = names.indexOf('head');
let made = 0;
for (let layer = 0; layer < 3; layer++) for (const i of roots) {
  if (rnd() > [0.5, 0.42, 0.34][layer]) continue;
  const side = Math.abs(P[i][0]) < 0.004 ? (rnd() < 0.5 ? -1 : 1) : Math.sign(P[i][0]);
  const back = P[i][2] < 0;
  let p = add(P[i], normals[i], 0.007 + layer * 0.0035), dir = norm([side * 0.9, 0.1, back ? -0.5 : 0.12]);
  const total = (back ? 0.34 : 0.3) * (0.82 + 0.3 * rnd()) , step = 0.021, pts = [p], wob = rnd() * 6;
  for (let d = 0; d < total; d += step) {
    const [n, gap] = surface(p);
    const pull = [side * (p[1] > eyeY + 0.03 ? 0.42 : 0.02), -1, p[1] > eyeY - 0.02 && p[2] > 0.02 ? -0.62 : -0.04];
    let want = norm(pull); const into = dot(want, n);
    if (gap < 0.02 && into < 0) want = norm(add(want, n, -into));
    dir = norm(add(dir.map((v) => v * 0.55), want, 0.6));
    p = add(p, dir, step);
    p = [p[0] + 0.0012 * Math.sin(d * 34 + wob), p[1], p[2] + 0.0012 * Math.cos(d * 29 + wob)];
    const [n2, g2] = surface(p), keep = 0.007 + layer * 0.0035;
    if (g2 < keep) p = add(p, n2, keep - g2);
    pts.push(p);
  }
  const u0 = rnd(), tone = 0.58 + 0.24 * rnd(), base = locks.pos.length / 3, wide = 0.0105 + 0.005 * rnd();
  pts.forEach((q, k) => {
    const t = k / (pts.length - 1), [n] = surface(q);
    const along = norm(sub(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(0, k - 1)]));
    const across = norm(cross(along, n)), w = wide * (0.55 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.18 + t * 0.7)));
    const low = Math.min(1, Math.max(0, (chin - 0.01 - q[1]) / 0.09));
    for (const s of [-1, 0, 1]) {
      locks.pos.push(...add(add(q, across, s * w), n, s === 0 ? 0.0011 : 0));
      locks.nor.push(...norm(add(n, across, s * 0.3)));
      locks.uv.push(u0 + s * 0.035, 0.1 + 0.9 * t);
      const c = tone * (0.55 + 0.45 * Math.min(1, t * 3)); locks.col.push(c, c, c, 1);
      locks.skin.push(low > 0 ? [[headI, 1 - low * 0.8], [chestI, low * 0.8]] : [[headI, 1]]);
    }
  });
  for (let k = 0; k < pts.length - 1; k++) for (const s of [0, 1]) { const v = base + k * 3 + s; locks.idx.push(v, v + 1, v + 3, v + 1, v + 4, v + 3); }
  made++;
}
console.log(made, 'locks');
// Something dark behind the lips, so no light shows through the seam.
const inner = { pos: [], nor: [], uv: [], col: [], idx: [], skin: [] };
for (let j = 0; j <= 8; j++) for (let i = 0; i <= 14; i++) {
  const a = (j / 8) * Math.PI, b = (i / 14) * 6.2832, d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
  inner.pos.push(d[0] * 0.021, lipY - 0.001 + d[1] * 0.0065, nose[2] - 0.0265 + d[2] * 0.012); inner.nor.push(...d); inner.uv.push(0, 0); inner.col.push(0.05, 0.008, 0.008, 1);
  if (j < 8 && i < 14) { const v = j * 15 + i; inner.idx.push(v, v + 1, v + 15, v + 1, v + 16, v + 15); }
}
custom('mouth', inner, { rough: 0.6 });
custom('eyes', eyeballs, { rough: 0.06, map: eyeTex, solid: true });
custom('hair', cap, { rough: 0.7, map: hairTex });
custom('locks', locks, { rough: 0.62, map: hairTex });
const band = (centre, axis, ring, wideness, puff, color, bones) => {
  const g = geo(), A = norm(axis), X = norm(cross(Math.abs(A[1]) > 0.8 ? [0, 0, 1] : [0, 1, 0], A)), Z = cross(A, X), n = 30;
  for (let j = 0; j <= 6; j++) for (let i = 0; i <= n; i++) {
    const a = (i / n) * 6.2832, d = norm(add(X.map((v) => v * Math.cos(a)), Z, Math.sin(a))), t = j / 6;
    const r = ring(d) + puff * Math.sin(Math.PI * t);
    g.pos.push(...add(add(centre, A, (t - 0.5) * wideness), d, r)); g.nor.push(...norm(add(d, A, (t - 0.5) * 1.5))); g.uv.push(i / 5, t);
    g.col.push(...color.map((v) => Math.pow(v, 2.2)), 1); g.skin.push(bones);
  }
  for (let j = 0; j < 6; j++) for (let i = 0; i < n; i++) { const v = j * (n + 1) + i; g.idx.push(v, v + n + 1, v + 1, v + 1, v + n + 1, v + n + 2); }
  return g;
};
const cloud = [...seen].map((i) => P[i]);
const reach = (c, A, thick, extra, lim) => (d) => { let r = 0; for (const p of cloud) { const q = sub(p, c), h = dot(q, A); if (Math.abs(h) > thick) continue; const f = add(q, A, -h), l = Math.hypot(...f); if (l < lim && dot(f, d) > l * 0.93) r = Math.max(r, l); } return (r || extra) + 0.004; };
const mid = [0, waist, J('hips')[2] + 0.012];
custom('belt', band(mid, [0, 1, 0], reach(mid, [0, 1, 0], 0.02, 0.1, 0.17), 0.046, 0.004, [0.4, 0.09, 0.08], [[names.indexOf('hips'), 0.5], [names.indexOf('spine'), 0.5]]), { rough: 0.8 });
for (const s of ['L', 'R']) {
  const w = J(s + '_wrist'), e = J(s + '_elbow'), A = norm(sub(w, e)), c = add(w, A, -0.012);
  custom('cuff ' + s, band(c, A, reach(c, A, 0.02, 0.024, 0.045), 0.036, 0.0035, [0.8, 0.72, 0.6], [[names.indexOf(s + '_elbow'), 1]]), { rough: 0.95 });
}
const nk = [0, neckCut + 0.014, J('neck')[2] + 0.006];
custom('collar', band(nk, [0, 1, 0.25], reach(nk, norm([0, 1, 0.25]), 0.012, 0.045, 0.062), 0.03, 0.003, [0.8, 0.72, 0.6], [[names.indexOf('neck'), 0.5], [chestI, 0.5]]), { rough: 0.95 });
await MeshoptEncoder.ready;
await doc.transform(weld(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(out, doc);
console.log((statSync(out).size / 1024).toFixed(0), 'KB');
