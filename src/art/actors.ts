import * as THREE from 'three';

// Local +Z faces forward. Each moving part is one draw, with moonlight and
// copper rim highlights baked into vertex colours for the night palette.
type Point = [number, number, number];
type Limb = { thigh: THREE.Group; shin: THREE.Group; arm: THREE.Group };
const ink = 0x171731,
  navy = 0x183850,
  teal = 0x247585,
  leather = 0x824229;
const boot = 0x4c2c2b,
  gold = 0xffad38,
  edge = 0xffdf88,
  steel = 0x566582;
const red = 0xf32740,
  wine = 0x9d1034;

function pivot(parent: THREE.Group, name: string, x: number, y: number, z: number) {
  const joint = new THREE.Group();
  joint.name = name;
  joint.position.set(x, y, z);
  parent.add(joint);
  return joint;
}

class Part {
  private vertices: number[] = [];
  private colors: number[] = [];

  private add(shape: THREE.BufferGeometry, tint: number, position: Point, rotation: THREE.Quaternion) {
    shape.applyQuaternion(rotation).translate(...position);
    const p = shape.getAttribute('position');
    const indices = shape.index;
    const color = new THREE.Color(tint);
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      c = new THREE.Vector3();
    for (let i = 0; i < (indices?.count ?? p.count); i += 3) {
      a.fromBufferAttribute(p, indices?.getX(i) ?? i);
      b.fromBufferAttribute(p, indices?.getX(i + 1) ?? i + 1);
      c.fromBufferAttribute(p, indices?.getX(i + 2) ?? i + 2);
      const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      if (n.lengthSq() < 0.1) continue;
      const light = 0.47 + 0.53 * Math.max(0, n.y * 0.86 - n.x * 0.5) + 0.13 * n.y;
      const rim = Math.max(0, n.x * 0.75 + n.y * 0.66) ** 4;
      const glint = tint === gold || tint === edge || tint === steel ? 0.35 : 0.045;
      const r = color.r * light + rim * glint;
      const g = color.g * light + rim * glint * 0.85;
      const blue = color.b * (light + 0.12) + rim * glint * 0.7;
      this.vertices.push(...a.toArray(), ...b.toArray(), ...c.toArray());
      for (let j = 0; j < 3; ++j) this.colors.push(r, g, blue);
    }
    shape.dispose();
  }

  oval(tint: number, at: Point, size: Point, roll = 0) {
    this.add(
      new THREE.SphereGeometry(1, 10, 7).scale(...size),
      tint,
      at,
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll),
    );
  }

  box(tint: number, at: Point, size: Point, roll = 0, tilt = 0) {
    this.add(
      new THREE.BoxGeometry(...size),
      tint,
      at,
      new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, roll)),
    );
  }

  rod(tint: number, from: Point, to: Point, start: number, end = start, depth = 1) {
    const axis = new THREE.Vector3(...to).sub(new THREE.Vector3(...from));
    const length = axis.length();
    const center = axis
      .clone()
      .multiplyScalar(0.5)
      .add(new THREE.Vector3(...from));
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
    this.add(
      new THREE.CylinderGeometry(end, start, length, 8).scale(1, 1, depth),
      tint,
      center.toArray(),
      rotation,
    );
  }

  mesh(parent: THREE.Group, material: THREE.Material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = parent.name + ' skin';
    mesh.castShadow = true;
    parent.add(mesh);
  }
}

function smithHead(p: Part) {
  const skin = 0xeb965e;
  p.oval(skin, [0, 0.12, 0.015], [0.181, 0.197, 0.178]);
  for (const s of [-1, 1]) {
    p.oval(skin, [0.173 * s, 0.09, 0], [0.04, 0.052, 0.033]);
    p.oval(ink, [0.067 * s, 0.112, 0.172], [0.02, 0.033, 0.012]);
    p.box(0x321f23, [0.068 * s, 0.155, 0.173], [0.073, 0.016, 0.013], s * 0.24);
  }
  p.oval(0xfbaf72, [0, 0.078, 0.188], [0.023, 0.022, 0.022]);
  p.box(0x8a4640, [0, 0.036, 0.171], [0.052, 0.008, 0.008]);
  // Overlapping locks flow with the scarf. Keep the eyes clear at the front.
  p.oval(0x2d2133, [0, 0.217, -0.032], [0.216, 0.178, 0.23]);
  p.oval(0x231930, [0, 0.11, -0.095], [0.183, 0.156, 0.145]);
  for (const s of [-1, 1]) {
    p.rod(0x3e2932, [s * 0.124, 0.258, 0.093], [s * 0.168, 0.055, 0.084], 0.075, 0);
    p.rod(0x372334, [s * 0.099, 0.164, -0.055], [s * 0.278, 0.133, -0.191], 0.106, 0);
    p.rod(0x492f34, [s * 0.115, 0.251, -0.042], [s * 0.287, 0.295, -0.133], 0.103, 0);
    p.rod(0x2b1a28, [s * 0.06, 0.088, -0.127], [s * 0.169, -0.01, -0.229], 0.081, 0);
  }
  p.rod(0x573337, [0, 0.295, 0.022], [0.145, 0.461, -0.124], 0.118, 0);
  p.rod(0x492d33, [-0.079, 0.266, -0.029], [-0.175, 0.407, -0.17], 0.112, 0);
  p.rod(0x523138, [0.041, 0.287, 0.105], [-0.105, 0.146, 0.224], 0.094, 0);
  p.rod(0x3a2532, [-0.046, 0.222, -0.133], [0.197, 0.254, -0.316], 0.118, 0);
}

function thiefHead(p: Part) {
  p.oval(0x343550, [0, 0.09, 0], [0.299, 0.279, 0.292]);
  p.oval(steel, [0, 0.13, 0.054], [0.286, 0.239, 0.271]);
  p.oval(0x100b25, [0, 0.073, 0.144], [0.263, 0.225, 0.221]);
  for (const s of [-1, 1]) {
    p.rod(steel, [s * 0.188, 0.217, 0], [s * 0.298, 0.24, 0], 0.107, 0.096);
    p.rod(0xbe813d, [s * 0.269, 0.239, 0], [s * 0.366, 0.278, 0], 0.091, 0.069);
    p.rod(gold, [s * 0.35, 0.263, 0], [s * 0.404, 0.362, 0], 0.072, 0.045);
    p.rod(edge, [s * 0.399, 0.336, 0], [s * 0.36, 0.457, 0.027], 0.05, 0);
    p.oval(0xff6500, [s * 0.101, 0.104, 0.332], [0.084, 0.051, 0.037], s * 0.52);
    p.oval(0xffec50, [s * 0.1, 0.098, 0.356], [0.062, 0.041, 0.021], s * 0.51);
    p.oval(ink, [s * 0.094, 0.1, 0.376], [0.013, 0.035, 0.006]);
    p.rod(edge, [s * 0.073, 0.018, 0.351], [s * 0.056, -0.029, 0.34], 0.02, 0);
  }
}

function coat(p: Part) {
  p.rod(navy, [0, -0.14, 0], [0, 0.14, 0], 0.269, 0.185, 0.69);
  p.rod(gold, [0, -0.146, 0], [0, -0.12, 0], 0.27, 0.264, 0.7);
  p.rod(teal, [0, 0, 0], [0, 0.445, 0], 0.203, 0.268, 0.69);
  p.rod(boot, [0, 0, 0], [0, 0.104, 0], 0.228, 0.223, 0.715);
  p.box(gold, [0, 0.054, 0.164], [0.107, 0.075, 0.02]);
  for (const s of [-1, 1]) {
    p.box(boot, [0, 0.284, -0.162], [0.048, 0.517, 0.025], s * 0.756, -0.11);
    p.box(leather, [0.13 * s, 0.26, 0.132], [0.04, 0.383, 0.021], -s * 0.28);
  }
  p.box(gold, [0, 0.284, -0.184], [0.079, 0.079, 0.022], 0.785);
  p.box(boot, [0, 0.284, -0.195], [0.045, 0.045, 0.022], 0.785);
  p.box(leather, [0.15, 0.029, -0.133], [0.157, 0.145, 0.091], -0.175);
  p.box(boot, [0.157, 0.063, -0.174], [0.168, 0.063, 0.036], -0.175);
  p.oval(gold, [0.155, 0.052, -0.195], [0.018, 0.018, 0.009]);
  p.oval(wine, [0, 0.46, 0], [0.27, 0.111, 0.229], -0.095);
  p.oval(red, [0, 0.503, -0.023], [0.268, 0.085, 0.234], 0.126);
}

function sleeve(p: Part, side: number, thief: boolean) {
  p.rod(thief ? ink : navy, [0, 0, 0], [0, -0.29, 0], 0.105, 0.085);
  p.oval(thief ? steel : teal, [0, -0.041, 0], [0.123, 0.126, 0.132]);
  p.rod(thief ? steel : navy, [0, -0.21, 0], [0, -0.168, 0], 0.113, 0.104);
  p.rod(thief ? ink : 0xe49457, [0, -0.23, 0], [0, -0.48, 0.13], 0.077, 0.065);
  const brass = !thief && side < 0;
  p.rod(brass ? gold : boot, [0, -0.3, 0.036], [0, -0.463, 0.122], 0.095, 0.076);
  p.rod(brass ? edge : gold, [0, -0.32, 0.047], [0, -0.278, 0.025], 0.106, 0.108);
  p.rod(brass ? edge : steel, [0, -0.457, 0.12], [0, -0.433, 0.107], 0.085, 0.087);
  p.oval(boot, [0, -0.51, 0.148], [0.084, 0.094, 0.102]);
  if (thief) {
    for (const sign of [-1, 1])
      p.rod(steel, [0.036 * sign, -0.541, 0.16], [sign * 0.062, -0.665, 0.184], 0.044, 0);
  }
  if (!brass) return;
  p.rod(leather, [0, -0.441, -0.022], [0, -0.644, 0.479], 0.032);
  p.rod(gold, [0, -0.438, -0.03], [0, -0.449, 0.001], 0.044);
  p.box(steel, [0, -0.635, 0.464], [0.36, 0.186, 0.18], 0, 0.39);
  p.box(ink, [0, -0.635, 0.464], [0.17, 0.19, 0.185], 0, 0.39);
  for (const s of [-1, 1]) p.box(0xa1b4cc, [s * 0.17, -0.635, 0.464], [0.036, 0.206, 0.194], 0, 0.39);
  p.box(gold, [0, -0.598, 0.377], [0.066, 0.066, 0.021], 0.78, 0.39);
}

function makeActor(thief: boolean) {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const root = new THREE.Group();
  root.name = thief ? 'Iron imp' : 'Smith';
  const height = thief ? 0.48 : 0.84;
  const hips = pivot(root, 'Hips', 0, height, 0);
  const chest = pivot(hips, 'Coat', 0, 0, 0);
  const head = pivot(chest, 'Head', 0, thief ? 0.414 : 0.546, 0.02);
  const body = new Part(),
    face = new Part();
  const tails: THREE.Group[] = [];
  if (thief) {
    thiefHead(face);
    body.oval(ink, [0, 0.135, 0], [0.211, 0.235, 0.172]);
    body.rod(leather, [0, 0.037, 0], [0, 0.12, 0], 0.221, 0.218, 0.865);
    body.box(gold, [0, 0.078, 0.184], [0.083, 0.083, 0.041], 0.785);
    body.oval(0xb06539, [0, 0.094, -0.223], [0.158, 0.181, 0.146]);
    body.rod(boot, [0, 0.22, -0.23], [0, 0.288, -0.251], 0.061, 0.11);
  } else {
    smithHead(face);
    coat(body);
    for (let i = 0; i < 2; i++) {
      const tail = pivot(chest, 'Scarf ' + i, 0.075, 0.488, -0.201);
      const ribbon = new Part();
      const color = i ? 0xc01439 : red;
      ribbon.box(color, [0, 0.024, -0.184], [0.125, 0.026, 0.383], 0, 0.131);
      ribbon.box(color, [0, 0.02, -0.561], [0.125, 0.026, 0.4], 0, -0.155);
      ribbon.box(gold, [0, -0.001, -0.707], [0.127, 0.029, 0.018], 0, -0.155);
      ribbon.mesh(tail, material);
      tail.scale.z = i ? 0.82 : 1.15;
      tails.push(tail);
    }
  }
  body.mesh(chest, material);
  face.mesh(head, material);

  const limbs: Limb[] = [];
  for (const side of [-1, 1]) {
    const thigh = pivot(hips, 'Thigh ' + side, side * 0.119, 0, 0);
    thigh.scale.set(1, height / 0.84, 1);
    const shin = pivot(thigh, 'Boot ' + side, 0, -0.38, 0);
    const arm = pivot(chest, 'Arm ' + side, side * (thief ? 0.221 : 0.285), thief ? 0.25 : 0.397, 0);
    arm.scale.y = thief ? 0.74 : 1;
    arm.rotation.z = side * (thief ? 0.51 : 0.184);
    const upper = new Part(),
      lower = new Part(),
      hand = new Part();
    upper.rod(ink, [0, 0, 0], [0, -0.4, 0], 0.116, 0.079);
    upper.oval(ink, [0, -0.382, 0], [0.084, 0.084, 0.084]);
    lower.rod(boot, [0, -0.017, 0], [0, -0.375, 0], 0.09, 0.079);
    lower.rod(leather, [0, -0.064, 0], [0, -0.132, 0], 0.109, 0.097);
    lower.rod(thief ? steel : gold, [0, -0.253, 0], [0, -0.276, 0], 0.089);
    lower.oval(thief ? steel : leather, [0, -0.367, 0.047], [0.109, 0.093, 0.175]);
    lower.box(ink, [0, -0.433, 0.049], [0.19, 0.054, 0.263]);
    sleeve(hand, side, thief);
    upper.mesh(thigh, material);
    lower.mesh(shin, material);
    hand.mesh(arm, material);
    limbs.push({ thigh, shin, arm });
  }

  function animate(time: number, run: number) {
    const phase = time * (thief ? 15 : 11.5);
    const step = Math.sin(phase) * run;
    const breath = Math.sin(time * 3.6);
    hips.position.y = height + 0.043 * run * Math.sin(phase) ** 2;
    chest.scale.y = 1 + breath * 0.015;
    chest.rotation.set(run * 0.18, step * 0.156, step * 0.038);
    head.rotation.set(-run * 0.135 + breath * 0.04, -step * 0.137, thief ? 0.088 * breath : 0);
    limbs.forEach(({ thigh, shin, arm }, i) => {
      const swing = step * (i ? 1 : -1);
      const heel = Math.max(0, Math.cos(phase) * (i ? 1 : -1)) * run;
      thigh.rotation.x = -0.727 * swing - 0.28 * heel;
      shin.rotation.x = 1.11 * heel;
      arm.rotation.x = (thief ? -0.79 : -0.147) + swing * 0.692 - run * 0.32 + 0.047 * breath;
    });
    tails.forEach((tail, i) => {
      tail.rotation.set(
        -0.91 + run * 0.733 - i * 0.213 + 0.107 * Math.sin(time * 5 + i),
        -0.84 + i * 0.328 + 0.16 * Math.sin(time * 4),
        0.42 + i * 0.36,
        'YXZ',
      );
    });
  }
  animate(0, 0);
  return { root, animate };
}

export const makeSmith = () => makeActor(false);
export const makeThief = () => makeActor(true);
