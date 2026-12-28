import * as T from 'three';
import { field } from '../heist.js';
import { makeForge } from './forge.js';
import { makeTemple } from './temple.js';
import { surface } from './surfaces.js';
import { Batch, seed, wilds, canvasMap } from './wilds.js';

export function makeValley() {
  const root = new T.Group(),
    r = seed(43);
  const water = wilds(root);
  const sky = new T.HemisphereLight(0xadcaff, 0x696370, 1.06);
  const moon = new T.DirectionalLight(0xb3d8ff, 1.68);
  moon.position.set(13, 17, -22);
  root.add(sky, moon, moon.target);
  const forge = makeForge();
  forge.position.set(-8.1, 0, -0.6);
  forge.rotation.y = 0.72;
  root.add(forge);
  const temple = makeTemple();
  temple.root.position.z = -36;
  root.add(temple.root);
  const block = new T.BoxGeometry();
  const stone = new Batch(block, surface('rock', 0xeeeeee, 0.5));
  const iron = new Batch(block, surface('iron', 0x929798, 0.49));
  const brass = new Batch(new T.CylinderGeometry(0.5, 0.5, 1, 24), surface('iron', 0xfab567, 0.65));
  const ashlar = new Batch(new T.CylinderGeometry(0.45, 0.5, 1, 24), surface('rock', 0xdfdada, 1.18));
  const lining = new Batch(
    new T.CylinderGeometry(0.5, 0.5, 1, 30),
    new T.MeshBasicMaterial({ color: 0x8bdeef }),
  );
  const paving = surface('path', 0xc8c6c7);
  paving.roughness = 0.34;
  const ground = surface('soil', 0x8b9475);
  const trim = new Batch(block, surface('rock', 0x9c9889, 0.33));
  for (const s of [-1, 1])
    for (let i = 0; i < 75; i++) {
      const z = 14 - i * 0.64;
      if (z < -5.85 && z > -22.2) continue;
      trim.add(
        s * (z < -22 ? 2.26 : 2.04) + r() * 0.12,
        0.001,
        z,
        0.33,
        0.046 + r() * 0.095,
        0.6,
        r() * 0.07,
        0,
        0.08 * r(),
        0.61 + 0.33 * r(),
      );
    }
  trim.mount(root);
  function floor(
    width: number,
    from: number,
    to: number,
    y: number,
    mat: T.MeshStandardMaterial,
    scale: number,
  ) {
    const length = to - from;
    const g = new T.PlaneGeometry(width, length, Math.ceil(width * 3), Math.ceil(length * 2));
    const { uv, position: p } = g.attributes;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = (to + from) / 2 - p.getY(i);
      const outer = Math.abs(x) / (width * 0.5);
      if (mat === paving && width < 5)
        p.setX(i, x + Math.pow(outer, 5) * (0.15 * Math.sin(1.4 * z) + r() * 0.34 - 0.17));
      p.setZ(
        i,
        mat === ground
          ? Math.max(0, Math.abs(x) - 2) * (0.025 + 0.021 * Math.sin(2 * z + x)) + 0.053 * r()
          : 0.012 * r() - 0.01,
      );
      uv.setXY(i, x / scale, -z / scale);
    }
    g.computeVertexNormals();
    const path = new T.Mesh(g, mat);
    path.rotation.x = -Math.PI / 2;
    path.position.set(0, y, (from + to) * 0.5);
    root.add(path);
  }
  floor(28, -6, 23, -0.066, ground, 3.7);
  floor(28, -43, -22, -0.066, ground, 3.7);
  floor(4.12, -6, 22, 0, paving, 3.4);
  floor(5.3, -22, -6, 0, paving, 3.4);
  floor(4.55, -35, -22, 0, paving, 3.4);
  for (const z of [-4, -24]) stone.add(0, -3.65, z, 24, 7.1, 4);
  for (let i = 0; i < 16; i++) {
    const z = -6.5 - i;
    stone.add(0, -0.58, z, 5.3, 1.1, 1);
    for (const s of [-1, 1]) {
      stone.add(2.49 * s, 0.14, z, 0.44, 0.38, 0.99, r() * 0.033, 0, 0.03 * r(), 0.72 + r() * 0.27);
      if (i % 4 !== 0)
        stone.add(2.49 * s, 0.45, z, 0.36, 0.3, 0.99, r() * 0.025, 0, 0.03 * r(), 0.72 + r() * 0.27);
      stone.add(2.49 * s, 0.659, z, 0.48, 0.12, 0.99, 0, 0, 0.012 * r());
    }
  }
  const haze = canvasMap(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'white');
    g.addColorStop(0.24, '#ffffff87');
    g.addColorStop(0.62, '#ffffff22');
    g.addColorStop(1, '#ffffff00');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  function shadow(x: number, z: number, w: number, l: number, alpha: number) {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(w, l),
      new T.MeshBasicMaterial({
        map: haze,
        color: 0x070811,
        transparent: true,
        depthWrite: false,
        opacity: alpha,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.009, z);
    root.add(mesh);
  }
  shadow(0, -29, 5, 4, 0.94);
  shadow(-4, 0, 6, 13, 0.91);
  shadow(3.6, -3.6, 6, 5, 0.87);
  for (const x of [-2.44, 2.44]) for (let i = 0; i < 8; i++) shadow(x, -7 - i * 2, 2.4, 5, 0.89);
  function point(x: number, y: number, z: number, c: number, power: number, range: number) {
    const l = new T.PointLight(c, power, range);
    l.position.set(x, y, z);
    root.add(l);
    return l;
  }
  function glow(
    parent: T.Group,
    x: number,
    y: number,
    z: number,
    color: number,
    w: number,
    h: number,
    alpha: number,
  ) {
    const spr = new T.Sprite(
      new T.SpriteMaterial({
        map: haze,
        color,
        transparent: true,
        opacity: alpha,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    spr.position.set(x, y, z);
    spr.scale.set(w, h, 1);
    parent.add(spr);
    return spr;
  }
  // Rain pools settle between uneven stones. Reflect the nearby torch lights.
  const puddles = new Batch(
    new T.CircleGeometry(1, 21),
    new T.MeshStandardMaterial({
      color: 0x314351,
      roughness: 0.13,
      metalness: 0.18,
      opacity: 0.52,
      transparent: true,
      depthWrite: false,
      normalMap: surface('rock', 0xffffff, 0.62).normalMap,
      normalScale: new T.Vector2(0.042, 0.042),
    }),
  );
  const wet = seed(483);
  for (let i = 0; i < 36; i++) {
    const x = (wet() - 0.5) * 3.7,
      z = 11 - wet() * 40;
    for (let j = 0; j < 4; j++)
      puddles.add(
        x + 0.45 * wet() - 0.21,
        0.005 + j * 0.0003,
        z + 0.21 * wet(),
        0.064 + 0.38 * wet(),
        0.04 + 0.22 * wet(),
        1,
        wet(),
        -Math.PI / 2,
      );
  }
  puddles.mount(root);
  const fires: T.Group[] = [];
  const tongue = canvasMap(128, 256, (c) => {
    const fill = c.createLinearGradient(0, 244, 0, 4);
    fill.addColorStop(0, '#fff6b8');
    fill.addColorStop(0.32, '#ffcd5a');
    fill.addColorStop(0.75, '#ff6615bb');
    fill.addColorStop(1, '#ff370000');
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(68, 248);
    c.bezierCurveTo(13, 241, 12, 193, 28, 153);
    c.bezierCurveTo(35, 190, 46, 172, 37, 124);
    c.bezierCurveTo(23, 77, 84, 57, 50, 0);
    c.bezierCurveTo(115, 66, 42, 94, 93, 155);
    c.quadraticCurveTo(103, 140, 94, 104);
    c.bezierCurveTo(108, 128, 134, 237, 68, 248);
    c.fill();
  });
  function flame(x: number, y: number, z: number, k = 1) {
    const fire = new T.Group();
    root.add(fire);
    fire.position.set(x, y, z);
    fire.scale.setScalar(k);
    fires.push(fire);
    glow(fire, 0, 0.2, 0, 0xff670c, 3.4, 3.6, 0.61);
    for (let i = 0; i < 7; i++) {
      const ember = glow(
        fire,
        (r() - 0.5) * 0.32,
        0.18 + r() * 0.13,
        (r() - 0.5) * 0.23,
        0xffe7b2,
        0.16 + r() * 0.15,
        0.3 + r() * 0.7,
        0.78,
      );
      ember.material.map = tongue;
    }
  }
  for (let i = 0; i <= 4; i++) {
    const z = -6 - 4 * i;
    for (const s of [-1, 1]) {
      const x = s * 2.49;
      stone.add(x, 0.56, z, 0.61, 1.18, 0.61);
      stone.add(x, 1.16, z, 0.74, 0.16, 0.74);
      stone.add(x, 0.26, z, 0.76, 0.47, 0.76);
      if ((i + s + 1) % 2 === 0) {
        brass.add(x, 1.33, z, 0.32, 0.25, 0.32);
        brass.add(x, 1.46, z, 0.53, 0.1, 0.53);
        for (let j = 0; j < 8; j++)
          iron.add(
            x + 0.222 * Math.sin(0.785 * j),
            1.57,
            z + 0.222 * Math.cos(0.785 * j),
            0.026,
            0.31,
            0.035,
            j * 0.785,
            0.21,
          );
        flame(x, 1.52, z);
        if ((s === -1) !== (i === 2)) point(x - s * 0.18, 1.92, z, 0xff8736, 20, 7);
      }
    }
  }
  const hearth = new T.Vector3(2.13, 1.15, 3.55).applyEuler(forge.rotation).add(forge.position);
  flame(hearth.x, hearth.y - 0.19, hearth.z, 1.65);
  const furnace = point(hearth.x + 0.28, 1.56, hearth.z + 0.38, 0xff842b, 46, 9);
  for (let i = 0; i < 5; i++) {
    const x = field.homeX - 0.29 * Math.sin(i * 0.76),
      z = field.homeZ - 0.82 * i;
    ashlar.add(x, 0.47, z, 0.72, 0.96, 0.72);
    for (const y of [0.13, 0.83, 1]) brass.add(x, y, z, 0.77, 0.095, 0.77);
    if (i === 0) lining.add(x, 0.92, z, 0.76, 0.06, 0.76);
  }
  const beacon = glow(root, field.homeX, 1.13, field.homeZ, 0x48bfff, 1.7, 1.7, 0.82);
  point(field.homeX, 1.22, field.homeZ, 0x76ddff, 3, 3);
  const tx = field.trapX,
    tz = field.trapZ;
  ashlar.add(tx, 0.3, tz, 2.05, 0.64, 2.05);
  brass.add(tx, 0.65, tz, 1.64, 0.12, 1.64);
  iron.add(tx + 0.2, 1.29, tz, 0.52, 1.39, 0.76);
  for (const s of [-1, 1]) {
    const y = 1.43 + s * 0.49;
    iron.add(tx - 0.22, y, tz, 1.11, 0.43, 0.46);
    for (let j = 0; j < 10; j++)
      brass.add(tx - 0.68 + j * 0.066, y, tz, 0.69, 0.051, 0.69, 0, 0, Math.PI / 2);
    lining.add(tx - 0.76, y, tz, 0.63, 0.069, 0.63, 0, 0, Math.PI / 2);
    brass.add(tx - 0.84, y, tz, 0.68, 0.088, 0.68, 0, 0, Math.PI / 2);
    glow(root, tx - 0.93, y, tz, 0x7eeaff, 1.2, 1.2, 0.55);
  }
  const trap = point(tx - 1.24, 1.5, tz, 0x6addff, 6, 5);
  const arcs = new T.Group();
  root.add(arcs);
  for (let i = 0; i < 7; i++) {
    const pts = Array.from(
      { length: 15 },
      (_, j) =>
        new T.Vector3(
          tx - 0.94 - r() * 0.23 - 0.73 * Math.sin((j * Math.PI) / 14),
          0.91 + j * 0.073,
          tz + 0.39 * (r() - 0.5),
        ),
    );
    arcs.add(
      new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: 0xb1f9ff })),
    );
  }
  for (const [w, h, y] of [
    [2.34, 0.18, 0.08],
    [1.86, 0.21, 0.26],
    [1.23, 0.88, 0.76],
    [1.7, 0.2, 1.22],
  ]) {
    ashlar.add(0, y, field.altar, w, h, w);
  }
  for (const y of [0.43, 1.03, 1.36])
    brass.add(0, y, field.altar, y > 1.3 ? 1.5 : 1.26, 0.086, y > 1.3 ? 1.5 : 1.26);
  const core = new T.Group();
  root.add(core);
  core.add(
    new T.Mesh(
      new T.IcosahedronGeometry(0.243, 1),
      new T.MeshStandardMaterial({
        emissive: 0xff730d,
        emissiveIntensity: 2.3,
        color: 0xffad3a,
        flatShading: true,
      }),
    ),
  );
  const band = surface('iron', 0xf4c785, 0.45);
  for (let i = 0; i < 3; i++) {
    const ring = new T.Mesh(new T.TorusGeometry(0.28 + 0.038 * i, 0.03, 7, 32), band);
    ring.rotation.set(0.55 + i, i * 0.63, i * 0.82);
    core.add(ring);
  }
  glow(core, 0, 0, 0, 0xff7309, 2.7, 2.7, 0.85);
  const lamp = point(0, 2, -29, 0xff8c31, 17, 6);
  const gate = point(0, 4, -32.8, 0xff691f, 46, 11);
  for (const b of [ashlar, iron, brass, lining, stone]) b.mount(root);
  const sparks = new T.BufferGeometry(),
    positions = new Float32Array(3 * 120);
  sparks.setAttribute('position', new T.BufferAttribute(positions, 3));
  root.add(
    new T.Points(
      sparks,
      new T.PointsMaterial({
        color: 0xffab49,
        size: 0.037,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    ),
  );
  const mist = Array.from({ length: 27 }, (_, i) =>
    glow(
      root,
      (i % 2 ? 1 : -1) * (5 + r() * 16),
      -4 + r() * 6,
      13 - r() * 48,
      0x83abcf,
      9 + r() * 17,
      1 + r() * 6,
      0.14 + r() * 0.27,
    ),
  );
  return {
    root,
    core,
    haze,
    animate(t: number, awake: boolean, pull: number) {
      water(t);
      temple.animate(t, awake);
      core.rotation.set(t * 0.68, t * 1.21, 0.5);
      lamp.position.copy(core.position);
      lamp.intensity = core.scale.x < 1 ? 2.7 : 14 + Math.sin(t * 5);
      gate.intensity = awake ? 187 : 42;
      beacon.visible = core.position.x !== field.homeX || core.scale.x < 1;
      trap.intensity = 5 + pull * 58;
      arcs.visible = pull > 0;
      arcs.position.x = -0.09 * Math.sin(t * 75);
      furnace.intensity = 42 + 3 * Math.cos(t * 12);
      fires.forEach((fire, i) => {
        fire.rotation.z = Math.sin(t * 6 + i) * 0.13;
        for (let j = 1; j < fire.children.length; j++) {
          const flame = fire.children[j] as T.Sprite;
          flame.scale.y = 0.51 + 0.18 * Math.sin(t * (8 + j) + i + j) + 0.14 * Math.cos(j + t * 6);
          flame.position.y = 0.47 * flame.scale.y;
          flame.material.rotation = 0.23 * Math.sin(6 * t + j);
        }
      });
      mist.forEach((v, i) => {
        v.position.x = (i % 2 ? 1 : -1) * (5 + ((i * 7.431) % 16)) + 1.3 * Math.sin(i + t * 0.31);
      });
      for (let i = 0; i < 120; i++) {
        const v = fires[i % fires.length].position,
          k = (i * 0.618 + t * 0.46) % 1;
        positions[3 * i] = v.x + 0.23 * Math.sin(i + 5 * k) + k * 0.5;
        positions[3 * i + 1] = v.y + k * k * 1.92;
        positions[3 * i + 2] = v.z + 0.24 * Math.cos(5 * k + i);
      }
      sparks.attributes.position.needsUpdate = true;
    },
  };
}
