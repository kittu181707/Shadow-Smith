import * as THREE from 'three';

// Patterns and joint offsets are in cm. The raid steers these rigs along local +Z.
export type Point = [number, number, number];
export type Section = [y: number, width: number, depth: number, z?: number, x?: number];
const tau = 2 * Math.PI;
export const umber = 0x6c4e3c,
  soot = 0x443a35,
  hem = 0xb08056,
  steel = 0xadb5bc,
  brass = 0xe1b275,
  oxblood = 0x9c2224,
  claret = 0x661a20;
const { cos, sin, abs, pow } = Math;
const curve = (x: number, n: number) => Math.sign(x) * pow(abs(x), n);

export function joint(parent: THREE.Group, name: string, x: number, y: number, z: number) {
  const bone = new THREE.Group();
  bone.name = name;
  bone.position.set(x * 0.01, y * 0.01, z * 0.01);
  parent.add(bone);
  return bone;
}

// Each joint accumulates indexed patches in one buffer per finish. Rings may
// shift off axis, broaden at bony landmarks or flatten into a hammered bevel.
export class Pattern {
  private xyz: number[] = [];
  private rgb: number[] = [];
  private uv: number[] = [];
  private faces: number[] = [];
  patch(
    tint: number,
    w: number,
    h: number,
    point: (u: number, v: number, i: number, j: number) => Point,
    shade?: (u: number, v: number, i: number, j: number) => number,
  ) {
    const base = this.xyz.length / 3;
    const c = new THREE.Color(tint);
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        const u = i / w,
          v = j / h,
          k = base + j * (w + 1) + i;
        const [x, y, z] = point(u, v, i, j);
        this.xyz.push(x * 0.01, y * 0.01, z * 0.01);
        this.uv.push(u, v);
        const ao = shade?.(u, v, i, j) ?? 1;
        this.rgb.push(c.r * ao, c.g * ao, c.b * ao);
        if (i < w && j < h) this.faces.push(k, k + 1, k + w + 1, k + w + 1, k + 1, k + w + 2);
      }
    }
  }
  loft(
    tint: number,
    sections: Section[],
    n = 12,
    power = 1,
    deform?: (p: Point, a: number, v: number) => Point,
  ) {
    this.patch(
      tint,
      n,
      sections.length - 1,
      (u, v, _i, j) => {
        const [y, rx, rz, z = 0, x = 0] = sections[j];
        const a = tau * u;
        const p: Point = [x + rx * curve(sin(a), power), y, z + rz * curve(cos(a), power)];
        return deform?.(p, a, v) ?? p;
      },
      (u, v) => 0.68 + 0.32 * sin(v * Math.PI) + 0.05 * cos(u * 5 * tau),
    );
  }
  strip(tint: number, from: Point, to: Point, r: number, end = r, n = 7) {
    const a = new THREE.Vector3(...from),
      b = new THREE.Vector3(...to);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      b.clone().sub(a).normalize(),
    );
    this.patch(tint, n, 1, (u, v) => {
      const width = v ? end : r;
      const p = new THREE.Vector3(sin(tau * u) * width, 0, cos(tau * u) * width)
        .applyQuaternion(q)
        .add(v ? b : a);
      return [p.x, p.y, p.z];
    });
  }
  stud(p: Point, r = 0.75) {
    const [x, y, z] = p;
    this.loft(
      brass,
      [
        [y - r, 0.2, 0.2, z, x],
        [y, r, r, z, x],
        [y + r, 0.1, 0.1, z, x],
      ],
      6,
    );
  }
  finish(bone: THREE.Group, m: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.faces);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, m);
    mesh.name = bone.name + ' / ' + m.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bone.add(mesh);
    return g;
  }
}

export function warhammer(m: Pattern) {
  // A square-faced smith's hammer with a shouldered eye and a narrow peen.
  m.strip(umber, [0, -31, 14], [0, -31, -38], 1.67, 2.1, 10);
  for (let j = 0; j < 8; j++)
    m.strip(j === 0 ? brass : 0x997150, [0, -31, 14 - j * 3], [0, -31, 13 - j * 3], 1.95);
  m.strip(brass, [0, -31, -25], [0, -31, -29], 2.36, 3.46, 10);
  m.loft(
    steel,
    [
      [-48, 0.3, 0.3, -35],
      [-48, 2, 5, -35],
      [-46, 2.3, 5.4, -35],
      [-39, 5, 5, -35],
      [-36, 5.6, 6.8, -35],
      [-28, 5.6, 6.8, -35],
      [-25, 5, 5.7, -35],
      [-21, 6.5, 7, -35],
      [-18, 6.5, 7, -35],
      [-17, 5.8, 6.4, -35],
      [-17, 0.18, 0.18, -35],
    ],
    12,
    0.28,
  );
  m.loft(
    0x55483c,
    [
      [-36, 5.9, 7, -35],
      [-28, 5.9, 7, -35],
    ],
    12,
    0.33,
  );
  for (const z of [-39, -31]) m.stud([-6, -32, z], 1.2);
}


/**
 * The movement from the first checkpoint, kept as bare joints: planted feet, crouch, sprint, reach.
 * Real bodies follow this rig through cast.ts.
 */
export function makeRig(armed: boolean) {
  const root = new THREE.Group();
  const hips = joint(root, 'Pelvis', 0, 91, 0);
  const spine = joint(hips, 'Spine', 0, 0, 0);
  const head = joint(spine, 'Head', 0, 68, 2);
  const sides = [-1, 1].map((s) => {
    const thigh = joint(hips, 'Thigh ' + s, 10 * s, 0, 0);
    const knee = joint(thigh, 'Knee ' + s, 0, -43, 0);
    const ankle = joint(knee, 'Ankle ' + s, 0, -37, 0);
    const arm = joint(spine, 'Shoulder ' + s, 23 * s, 50, 0);
    const elbow = joint(arm, 'Elbow ' + s, 0, -32, 0);
    return { s, thigh, knee, ankle, arm, elbow };
  });
  let previous = 0,
    travel = 0,
    moving = 0,
    pace = 0,
    duck = 0,
    air = 0;
  // Two-link leg solve. Each planted ankle travels back by the ground distance
  // covered during stance, then arcs forward while the other boot takes weight.
  function animate(time: number, speed: number, gait?: number, crouch = false, altitude = 0, reach = 0) {
    const dt = Math.max(0, Math.min(0.1, time - previous));
    previous = time;
    const blend = 1 - Math.exp(-dt * 17);
    moving += (Math.min(1, speed / 1.3) - moving) * blend;
    pace += (THREE.MathUtils.smoothstep(speed, 2.48, 6.35) - pace) * blend;
    duck += (Number(crouch) - duck) * blend;
    air += (Math.min(1, altitude * 4) - air) * blend;
    travel = gait ?? travel + (dt * speed) / (1.02 + 0.67 * pace);
    const beat = Math.PI * travel,
      stride = cos(beat) * moving;
    const breath = sin(time * 2.65),
      lean = 0.045 + 0.21 * pace + 0.36 * duck + 0.16 * reach;
    const stance = 0.48 - 0.248 * pace;
    const contact = Math.cos(2 * beat - Math.PI * 2 * stance);
    const height =
      0.888 - 0.221 * duck - moving * (0.058 + 0.037 * pace + (0.018 + 0.041 * pace) * contact) - 0.085 * air;
    hips.position.set(0.026 * sin(beat) * moving, height, 0);
    hips.rotation.set(0, -0.09 * stride, 0.035 * stride);
    spine.rotation.set(lean + 0.018 * breath, 0.29 * stride, -0.059 * stride, 'YXZ');
    head.rotation.set(-lean * 0.78 + 0.16 * reach, -0.17 * stride + 0.045 * sin(time * 1.6), 0.022 * stride);
    for (const { s, thigh, knee, ankle, arm, elbow } of sides) {
      const u = (travel * 0.5 + (s === 1 ? 0 : 0.5)) % 1;
      const swing = Math.max(0, (u - stance) / (1 - stance));
      const lift = sin(Math.PI * swing);
      const length = (1.01 + 0.68 * pace) * (1 - duck) + 0.64 * duck;
      const span = Math.min(0.41, stance * length);
      const z =
        moving *
        span *
        (u < stance ? 1 - (2 * u) / stance : -cos(Math.PI * swing) - 0.25 * pace * sin(2 * Math.PI * swing));
      const toe = moving * (0.26 + 0.74 * pace) * lift * (1.25 - 1.45 * swing);
      const rise = lift * moving * (0.13 + 0.27 * pace) * (1.22 - 0.62 * swing);
      const forward = z * (1 - air) + air * s * 0.27;
      const drop = height - 0.11 - rise - 0.13 * air;
      const d = THREE.MathUtils.clamp(Math.hypot(drop, forward), 0.075, 0.799);
      const hipAngle = -Math.atan2(forward, drop) - Math.acos((0.43 ** 2 + d * d - 0.37 ** 2) / (0.86 * d));
      const bend = Math.acos((d * d - 0.43 ** 2 - 0.37 ** 2) / (2 * 0.43 * 0.37));
      thigh.rotation.set(hipAngle, 0, 0.029 * s);
      knee.rotation.x = bend;
      ankle.rotation.x = toe - hipAngle - bend + 0.21 * air;
      const weighted = s < 0 && armed;
      const pump = s * stride;
      arm.rotation.set(
        0.1 + (0.45 + 0.34 * pace) * pump * (weighted ? 0.65 : 1) + 0.23 * pace - 0.68 * reach - 0.3 * duck,
        0.12 * s,
        s * (0.16 + 0.26 * air + 0.055 * pace + 0.02 * breath),
        'ZXY',
      );
      elbow.rotation.set(-0.34 - 0.81 * pace - 0.48 * duck + 0.17 * pump - 0.34 * reach, -s * 0.1, -s * 0.08);
    }
  }
  animate(0, 0);
  return { root, hips, spine, head, sides, animate };
}
export type Rig = ReturnType<typeof makeRig>;
