import * as T from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { resolve, track } from '../assets.js';
import { makeRig } from './actors.js';

export type ModelName = 'smith' | 'knight' | 'king' | 'mercury' | 'sentry' | 'dragon' | 'imp' | 'stag' | 'queen' | 'wings' | 'sister' | 'ram' | 'skulls';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const files = new Map<ModelName, Promise<GLTF | undefined>>();
/** Each file is fetched and decoded once, then cloned per character. */
export function model(name: ModelName) {
  let f = files.get(name);
  if (!f) {
    f = track(resolve('models/' + name + '.glb').then((url) => loader.loadAsync(url)));
    files.set(name, f);
  }
  return f;
}
export function dress(root: T.Object3D, fn?: (m: T.MeshStandardMaterial, mesh: T.Mesh) => void) {
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    o.castShadow = o.receiveShadow = true;
    // Skinned bounds follow the bind pose; every character is few enough to draw always.
    o.frustumCulled = false;
    const m = o.material as T.MeshStandardMaterial;
    for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8;
    fn?.(m, o);
  });
}

type Slot = 'hips' | 'spine' | 'chest' | 'neck' | 'head' | 'armL' | 'armR' | 'foreL' | 'foreR' | 'handL' | 'handR' | 'thighL' | 'thighR' | 'shinL' | 'shinR' | 'footL' | 'footR';
const PATTERN: Record<Slot, RegExp> = {
  hips: /^(mixamorig:?Hips|hips|Pelvis)/i,
  spine: /^(mixamorig:?Spine_|spine)/i,
  chest: /^(mixamorig:?Spine2|chest|Torso)/i,
  neck: /^(mixamorig:?Neck|neck)/i,
  head: /^(mixamorig:?Head_|head)/i,
  armL: /^(mixamorig:?LeftArm|L_arm|Upperarm\.?L)/i,
  armR: /^(mixamorig:?RightArm|R_arm|Upperarm\.?R)/i,
  foreL: /^(mixamorig:?LeftForeArm|L_elbow|Forearm\.?L)/i,
  foreR: /^(mixamorig:?RightForeArm|R_elbow|Forearm\.?R)/i,
  handL: /^(mixamorig:?LeftHand_|L_wrist|Hand\.?L)/i,
  handR: /^(mixamorig:?RightHand_|R_wrist|Hand\.?R)/i,
  thighL: /^(mixamorig:?LeftUpLeg|L_leg|Thigh\.?L)/i,
  thighR: /^(mixamorig:?RightUpLeg|R_leg|Thigh\.?R)/i,
  shinL: /^(mixamorig:?LeftLeg|L_knee|LowerLeg\.?L)/i,
  shinR: /^(mixamorig:?RightLeg|R_knee|LowerLeg\.?R)/i,
  footL: /^(mixamorig:?LeftFoot|L_ank|Foot\.?L)/i,
  footR: /^(mixamorig:?RightFoot|R_ank|Foot\.?R)/i,
};
const DOWN = new T.Vector3(0, -1, 0);
const Q = () => new T.Quaternion();

/**
 * Drives a scanned or sculpted skeleton from the shared rig. Works in directions, not bone names'
 * local axes, so any humanoid in any bind pose can walk, crouch and strike the same way.
 */
export class Body {
  readonly root = new T.Group();
  readonly rig;
  readonly holder = new T.Group();
  readonly meshes: T.Mesh[] = [];
  ready = false;
  /** Extra bend for relaxed hands, in radians per finger joint. */
  curl = 0.32;
  private bones: { bone: T.Object3D; parent: number; bind: T.Quaternion; rest: T.Quaternion; world: T.Quaternion; slot?: Slot }[] = [];
  private slots = new Map<Slot, T.Object3D>();
  private followers: { group: T.Group; slot: Slot; joint: T.Object3D }[] = [];
  private hip = { rest: new T.Vector3(), scale: 1 };
  private inv = new T.Matrix4();
  private tmp = new T.Vector3();
  constructor(name: ModelName, height: number, opts: { turn?: number; armed?: boolean; onReady?: (b: Body, g: T.Object3D) => void } = {}) {
    this.rig = makeRig(opts.armed ?? false);
    this.rig.root.visible = false;
    this.root.add(this.rig.root, this.holder);
    void model(name).then((g) => {
      if (!g) return;
      const m = clone(g.scene);
      this.bindTo(m, height, opts.turn ?? 0);
      dress(m, (_mat, mesh) => this.meshes.push(mesh));
      this.ready = true;
      opts.onReady?.(this, m);
      this.settle();
    });
  }
  private bindTo(m: T.Object3D, height: number, turn: number) {
    // Measure on a neutral stage: the character may already be walking around when its file lands.
    const stage = new T.Group();
    stage.add(m);
    m.rotation.y += turn;
    stage.updateMatrixWorld(true);
    const box = new T.Box3(),
      v = new T.Vector3();
    m.traverse((o) => {
      if (!(o instanceof T.SkinnedMesh)) return;
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 3) box.expandByPoint(o.localToWorld(o.getVertexPosition(i, v)));
    });
    const k = height / (box.max.y - box.min.y);
    m.scale.multiplyScalar(k);
    m.position.y -= box.min.y * k;
    stage.updateMatrixWorld(true);
    const at = (o: T.Object3D) => o.getWorldPosition(new T.Vector3());
    const index = new Map<T.Object3D, number>();
    const visit = (o: T.Object3D, parent: number) => {
      const i = this.bones.length;
      index.set(o, i);
      const slot = (Object.keys(PATTERN) as Slot[]).find((s) => PATTERN[s].test(o.name) && !this.slots.has(s) && !(s === 'spine' && this.slots.has('chest')));
      if (slot) this.slots.set(slot, o);
      const world = o.getWorldQuaternion(Q());
      this.bones.push({ bone: o, parent, bind: o.quaternion.clone(), rest: world.clone(), world, slot });
      for (const c of o.children) if (!(c instanceof T.Mesh)) visit(c, i);
    };
    visit(m, -1);
    // Straighten each limb to hang along -Y, which is how the shared rig rests.
    const limb = (a: Slot, b: Slot) => {
      const s = this.slots.get(a),
        e = this.slots.get(b);
      if (!s || !e) return Q();
      return Q().setFromUnitVectors(at(e).sub(at(s)).normalize(), DOWN);
    };
    for (const side of ['L', 'R'] as const) {
      const arm = limb(('arm' + side) as Slot, ('fore' + side) as Slot),
        fore = limb(('fore' + side) as Slot, ('hand' + side) as Slot),
        thigh = limb(('thigh' + side) as Slot, ('shin' + side) as Slot),
        shin = limb(('shin' + side) as Slot, ('foot' + side) as Slot);
      const fix = (s: string, q: T.Quaternion) => {
        const b = this.bones.find((x) => x.slot === s + side);
        if (b) b.rest.premultiply(q);
      };
      fix('arm', arm);
      fix('fore', fore);
      fix('hand', fore);
      fix('thigh', thigh);
      fix('shin', shin);
    }
    // Fingers of a T-posed hand are ruler straight. Curl them a little toward the palm.
    m.traverse((o) => {
      if (!/Hand(Index|Middle|Ring|Pinky)[123]/i.test(o.name)) return;
      const c = o.children[0];
      const b = this.bones[index.get(o)!];
      if (!c || !b) return;
      const dir = at(c).sub(at(o)).normalize();
      const axis = new T.Vector3().crossVectors(dir, DOWN).normalize();
      const parentWorld = o.parent!.getWorldQuaternion(Q());
      const own = o.getWorldQuaternion(Q()).premultiply(Q().setFromAxisAngle(axis, this.curl));
      b.bind.copy(parentWorld.invert().multiply(own));
    });
    const hips = this.slots.get('hips');
    if (hips) {
      this.hip.rest.copy(at(hips));
      this.hip.scale = this.hip.rest.y / 0.91;
    }
    this.holder.add(m);
  }
  slot(s: Slot) {
    return this.slots.get(s);
  }
  /** A group that rides on a body part but keeps the shared rig's tidy axes. */
  follow(slot: Slot) {
    const r = this.rig;
    const joint = slot === 'head' ? r.head : slot === 'hips' ? r.hips : /R$/.test(slot) ? r.sides[0].elbow : /L$/.test(slot) ? r.sides[1].elbow : r.spine;
    const group = new T.Group();
    this.holder.add(group);
    this.followers.push({ group, slot, joint });
    return group;
  }
  /** Copy the rig onto the real skeleton. Call after any last changes to the rig. */
  settle() {
    if (!this.ready) return;
    const { rig } = this;
    rig.root.updateMatrixWorld(true);
    const base = rig.root.getWorldQuaternion(Q()).invert();
    const q = (o: T.Object3D) => o.getWorldQuaternion(Q()).premultiply(base);
    const [r, l] = rig.sides;
    const hips = q(rig.hips),
      spine = q(rig.spine),
      head = q(rig.head);
    const want: Record<Slot, T.Quaternion> = {
      hips,
      spine: hips.clone().slerp(spine, 0.45),
      chest: spine,
      neck: spine.clone().slerp(head, 0.45),
      head,
      armL: q(l.arm), armR: q(r.arm), foreL: q(l.elbow), foreR: q(r.elbow), handL: q(l.elbow), handR: q(r.elbow),
      thighL: q(l.thigh), thighR: q(r.thigh), shinL: q(l.knee), shinR: q(r.knee), footL: q(l.ankle), footR: q(r.ankle),
    };
    const local = Q();
    for (const b of this.bones) {
      if (b.parent < 0) {
        b.world.copy(b.bind);
        continue;
      }
      const p = this.bones[b.parent].world;
      if (b.slot) {
        b.world.multiplyQuaternions(want[b.slot], b.rest);
        b.bone.quaternion.copy(local.copy(p).invert().multiply(b.world));
      } else {
        b.bone.quaternion.copy(b.bind);
        b.world.multiplyQuaternions(p, b.bind);
      }
    }
    const h = this.slots.get('hips');
    if (h?.parent) {
      const o = rig.hips.position;
      this.tmp.set(o.x, o.y - 0.91, o.z).multiplyScalar(this.hip.scale).add(this.hip.rest);
      this.holder.updateWorldMatrix(true, false);
      h.parent.updateWorldMatrix(true, false);
      this.inv.copy(h.parent.matrixWorld).invert().multiply(this.holder.matrixWorld);
      h.position.copy(this.tmp.applyMatrix4(this.inv));
    }
    if (!this.followers.length) return;
    this.holder.updateWorldMatrix(true, true);
    this.inv.copy(this.holder.matrixWorld).invert();
    for (const f of this.followers) {
      const s = this.slots.get(f.slot);
      if (!s) continue;
      f.group.position.copy(s.getWorldPosition(this.tmp).applyMatrix4(this.inv));
      f.group.quaternion.copy(q(f.joint));
    }
  }
}

/** A hanging sheet of cloth: verlet points in world space, drawn as one smooth surface. */
export class Cape {
  readonly mesh: T.Mesh;
  private p: Float32Array;
  private o: Float32Array;
  private started = false;
  private last = new T.Vector3();
  constructor(
    private pins: (i: number, n: number) => T.Vector3,
    private frame: T.Object3D,
    material: T.Material,
    private w = 13,
    private h = 15,
    private spread = (t: number) => 0.5 + 0.34 * t,
    private length = 1.02,
  ) {
    const g = new T.PlaneGeometry(1, 1, w - 1, h - 1);
    this.p = new Float32Array(w * h * 3);
    this.o = new Float32Array(w * h * 3);
    this.mesh = new T.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }
  /** `back` is the wearer's facing; the cloth is kept behind the body and off the ground. */
  step(dt: number, back: T.Vector3, wind: number, time: number, floor: number, centre: T.Vector3) {
    const { p, o, w, h } = this;
    this.frame.updateWorldMatrix(true, false);
    const seg = this.length / (h - 1);
    const pin = (i: number) => this.pins(i, w).applyMatrix4(this.frame.matrixWorld);
    const first = pin(Math.floor(w / 2));
    const jump = Math.hypot(first.x - p[Math.floor(w / 2) * 3], first.z - p[Math.floor(w / 2) * 3 + 2]) > 1.6 * this.length || this.last.dot(back) < 0.2;
    this.last.copy(back);
    if (!this.started || jump) {
      this.started = true;
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const a = pin(i),
            k = (j * w + i) * 3;
          p[k] = o[k] = a.x - back.x * 0.12 * (j / h);
          p[k + 1] = o[k + 1] = a.y - j * seg;
          p[k + 2] = o[k + 2] = a.z - back.z * 0.12 * (j / h);
        }
    }
    const steps = Math.max(1, Math.min(3, Math.ceil(dt / 0.012)));
    const d = Math.min(dt, 0.05) / steps;
    const side = new T.Vector3(-back.z, 0, back.x);
    for (let s = 0; s < steps && d > 0; s++) {
      for (let j = 1; j < h; j++)
        for (let i = 0; i < w; i++) {
          const k = (j * w + i) * 3,
            t = j / (h - 1);
          const gust = wind * (0.7 + 0.3 * Math.sin(time * 2.1 + i * 0.55 + j * 0.3)) * t;
          const flap = Math.sin(time * 6.3 - j * 0.75 + i * 0.42) * 1.6 * t;
          const ax = -back.x * gust + side.x * flap,
            az = -back.z * gust + side.z * flap;
          for (let c = 0; c < 3; c++) {
            const v = (p[k + c] - o[k + c]) * 0.965;
            o[k + c] = p[k + c];
            p[k + c] += v + (c === 1 ? -9.2 : c ? az : ax) * d * d;
          }
        }
      for (let it = 0; it < 5; it++) {
        for (let i = 0; i < w; i++) {
          const a = pin(i);
          p[i * 3] = a.x;
          p[i * 3 + 1] = a.y;
          p[i * 3 + 2] = a.z;
        }
        const link = (a: number, b: number, len: number) => {
          const x = p[b] - p[a],
            y = p[b + 1] - p[a + 1],
            z = p[b + 2] - p[a + 2];
          const l = Math.sqrt(x * x + y * y + z * z) || 1e-5,
            f = ((l - len) / l) * 0.5;
          p[a] += x * f;
          p[a + 1] += y * f;
          p[a + 2] += z * f;
          p[b] -= x * f;
          p[b + 1] -= y * f;
          p[b + 2] -= z * f;
        };
        for (let j = 0; j < h; j++) {
          const wide = this.spread(j / (h - 1)) / (w - 1);
          for (let i = 0; i < w; i++) {
            const k = (j * w + i) * 3;
            if (j) link(k - w * 3, k, seg);
            if (i && j) link(k - 3, k, wide * 1.12);
          }
        }
        for (let j = 1; j < h; j++)
          for (let i = 0; i < w; i++) {
            const k = (j * w + i) * 3;
            // Keep outside a capsule around the body.
            const rx = p[k] - centre.x,
              rz = p[k + 2] - centre.z;
            const f = rx * back.x + rz * back.z,
              q = rx * side.x + rz * side.z;
            const y = p[k + 1] - floor;
            const big = this.length > 2 ? 2.5 : 1;
            const depth = (y < 0.55 * big ? 0.15 : y < 0.95 * big ? 0.2 : 0.215) * big;
            const lim = -depth * Math.sqrt(Math.max(0, 1 - (q * q) / (0.13 * big * big)));
            if (f > lim) {
              p[k] += back.x * (lim - f);
              p[k + 2] += back.z * (lim - f);
            }
            if (y < 0.05) p[k + 1] = floor + 0.05;
            // Wind may lift it, never over the shoulders.
            const roof = first.y - 0.02 - (j / (h - 1)) * 0.12;
            if (p[k + 1] > roof) p[k + 1] = roof;
          }
      }
    }
    const inv = this.mesh.parent!.matrixWorld.clone().invert(),
      v = new T.Vector3(),
      a = this.mesh.geometry.attributes.position;
    for (let i = 0; i < w * h; i++) {
      v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).applyMatrix4(inv);
      a.setXYZ(i, v.x, v.y, v.z);
    }
    a.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}
