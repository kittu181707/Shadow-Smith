import * as T from 'three';
import type { Saga } from '../sim/saga.js';
import { HUB, THRONE, clamp, lerp, rng, toWorld } from '../sim/layout.js';
import { CONDUCTORS, Copper, DRAFTS, DRAW, FOCUS, GATES, Gallium, Helium, Iron, LAMPS, MILLS, Neon, PERCHES, ROD, SHUTTERS, throws } from '../sim/temples.js';
import { makeKnight, makeLiquidKnight, makeQueen, makeSentry, makeSerpent, makeStag } from './creatures.js';
import { Batch, canvasMap, crag } from './land.js';
import { bevelled, type Site } from './site.js';
import { NOISE, surface, weather } from './surfaces.js';
import type { World } from './world.js';

const UP = Math.PI / 2;
type Piece = { update(g: Saga, t: number, dt: number, here: boolean): void };
const hot = (r: number, g: number, b: number) => new T.MeshBasicMaterial({ color: new T.Color(r, g, b) });
const cyl = (top: number, bottom: number, h: number, n = 20) => new T.CylinderGeometry(top, bottom, h, n);

/** A column of moving light: updrafts, sunbeams. */
function shaftMaterial(color: T.ColorRepresentation, rise: number) {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    uniforms: { uTime: weather.time, uColor: { value: new T.Color(color) }, uPower: { value: 1 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vN,vV; void main(){vUv=uv;vec4 v=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-v.xyz;gl_Position=projectionMatrix*v;}',
    fragmentShader: `precision highp float; varying vec2 vUv; varying vec3 vN,vV; uniform float uTime,uPower; uniform vec3 uColor; ${NOISE}
      void main(){float rim=abs(dot(normalize(vN),normalize(vV)));float s=fbm(vec2(vUv.x*14.,vUv.y*2.2-uTime*${rise.toFixed(2)}));
      float a=pow(rim,1.6)*(.16+.75*smoothstep(.42,.8,s))*smoothstep(0.,.08,vUv.y)*smoothstep(1.,.6,vUv.y);gl_FragColor=vec4(uColor*a*uPower,1.);}`,
  });
}
const signs = (k: number) =>
  canvasMap(128, 128, (c) => {
    // Five constellations: k+1 stars joined by lines.
    const r = rng(k * 77 + 3);
    c.strokeStyle = c.fillStyle = 'white';
    c.lineWidth = 5;
    const pts = Array.from({ length: k + 1 }, (_, i) => {
      const a = (i / (k + 1)) * 6.283 - UP + 0.2 * r();
      return k ? [64 + 38 * Math.cos(a), 64 + 38 * Math.sin(a)] : [64, 64];
    });
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    if (k > 1) c.closePath();
    c.stroke();
    for (const [x, y] of pts) {
      c.beginPath();
      c.arc(x, y, 12, 0, 7);
      c.fill();
    }
    c.lineWidth = 4;
    c.beginPath();
    c.arc(64, 64, 58, 0, 7);
    c.stroke();
  });

/** Props and guardians for each road. Local axes: x = right, z = -distance. */
export function makeScenery(world: World) {
  const { sites, lights, flames: _f, haze } = world;
  void _f;
  const steel = surface('iron', 0x9aa2a8, 0.5),
    rock = surface('rock', 0xe0dccf, 0.6),
    wood = surface('wood', 0x9b8672, 0.6),
    brass = surface('iron', 0xf2b06a, 0.65);
  brass.metalness = 0.9;
  brass.roughness = 0.3;
  const cube = bevelled();
  const mesh = (parent: T.Object3D, g: T.BufferGeometry, m: T.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const o = new T.Mesh(g, m);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.castShadow = o.receiveShadow = !(m instanceof T.MeshBasicMaterial || m instanceof T.ShaderMaterial);
    parent.add(o);
    return o;
  };
  const box = (parent: T.Object3D, m: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const o = mesh(parent, cube, m, x, y, z);
    o.scale.set(w, h, d);
    return o;
  };
  const parts: { root: T.Group; far?: T.Object3D }[] = [];
  const group = (site: Site) => {
    const g = new T.Group();
    site.root.add(g);
    parts.push({ root: g });
    return g;
  };
  const spriteGlow = (parent: T.Object3D, x: number, y: number, z: number, color: T.Color, size: number) => {
    const s = new T.Sprite(new T.SpriteMaterial({ map: haze, color, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    parent.add(s);
    return s;
  };

  // --- I. Iron: sentry, throne, crane -----------------------------------------------------------
  const iron = ((): Piece => {
    const root = group(sites[0]);
    const guard = makeSentry();
    root.add(guard.root);
    const lantern = new T.Group();
    lantern.position.set(0, -0.24, 0.03);
    guard.hand.add(lantern);
    mesh(lantern, cyl(0.07, 0.07, 0.2, 8), hot(3.4, 1.9, 0.7), 0, 0, 0);
    mesh(lantern, cyl(0.02, 0.1, 0.08, 8), brass, 0, 0.14, 0);
    mesh(lantern, cyl(0.1, 0.09, 0.04, 8), brass, 0, -0.12, 0);
    spriteGlow(lantern, 0, 0, 0, new T.Color(1, 0.5, 0.2), 1.3);
    const lamp = lights.add(0.46, 1.3, 0.5, 0xffad51, 11, 6.5, guard.root);
    const key = new T.Group();
    key.position.set(-0.17, 1, -0.24);
    guard.root.add(key);
    const gold = new T.MeshStandardMaterial({ color: 0xffb542, emissive: 0xf18a22, emissiveIntensity: 1, roughness: 0.25, metalness: 0.7 });
    mesh(key, new T.TorusGeometry(0.06, 0.014, 6, 14), gold, 0, 0, 0);
    mesh(key, new T.BoxGeometry(0.03, 0.18, 0.03), gold, 0, -0.14, 0);
    mesh(key, new T.BoxGeometry(0.077, 0.049, 0.036), gold, 0.03, -0.21, 0);
    const cone = sightCone();
    root.add(cone.mesh);
    // Throne of fused swords
    const seat = new Batch(cube, steel, true, 99);
    seat.add(0, 0.35, -46.1, 2.6, 0.7, 1.6);
    seat.add(0, 0.9, -46.2, 1.9, 0.5, 1.2);
    for (let i = 0; i < 19; i++) {
      const a = (i / 18 - 0.5) * 2.2;
      seat.add(Math.sin(a) * 1.15, 2.1 + Math.cos(a) * 1, -46.7, 0.13, 3.4 + Math.cos(a) * 1.2, 0.05, 0, -0.08, -a * 0.62, 0.7 + (i % 3) * 0.2);
    }
    for (const s of [-1, 1]) seat.add(s * 1.05, 1.45, -45.9, 0.26, 0.22, 1.2);
    seat.mount(root);
    const knight = makeKnight();
    root.add(knight.root);
    const kl = lights.add(0, 2, -44.2, 0xff8a3a, 14, 6, root);
    // Crane: two masts, a beam and the great magnet on its chain.
    const rig = new Batch(cube, wood, true, 99);
    for (const s of [-1, 1]) {
      rig.add(s * 6.6, 3.1, -43, 0.34, 6.2, 0.34);
      rig.add(s * 6.6, 3.1, -41.4, 0.2, 5.2, 0.2, 0, 0.32);
    }
    rig.mount(root);
    const beam = new T.Group();
    root.add(beam);
    box(beam, wood, 0, 6.2, 0, 13.6, 0.32, 0.36);
    const trolley = new T.Group();
    beam.add(trolley);
    box(trolley, steel, 0, 6, 0, 0.7, 0.3, 0.6);
    const chain = mesh(trolley, cyl(0.035, 0.035, 1, 6), steel, 0, 5, 0);
    const magnet = new T.Group();
    trolley.add(magnet);
    mesh(magnet, new T.TorusGeometry(0.48, 0.17, 10, 24, Math.PI), steel, 0, 0, 0);
    const poles = hot(0.7, 1.7, 2.2);
    for (const s of [-1, 1]) {
      mesh(magnet, cyl(0.17, 0.17, 0.42, 14), steel, s * 0.48, -0.2, 0);
      mesh(magnet, cyl(0.175, 0.175, 0.1, 14), poles, s * 0.48, -0.44, 0);
      for (let i = 0; i < 4; i++) mesh(magnet, new T.TorusGeometry(0.2, 0.028, 6, 16), brass, s * 0.48, -0.08 - i * 0.07, 0, UP);
    }
    const marker = mesh(root, new T.RingGeometry(0.82, 0.92, 40), new T.MeshBasicMaterial({ color: new T.Color(0.6, 1.7, 2.2), transparent: true, opacity: 0.7, depthWrite: false }), 0, 0.03, 0, -UP);
    (marker.material as T.MeshBasicMaterial).depthTest = false;
    marker.renderOrder = 9;
    const coin = mesh(root, cyl(0.06, 0.06, 0.014, 12), gold, 0, -9, 0);
    let last = 0,
      from: [number, number] = [0, 0],
      fall = 0;
    return {
      update(g, t, _dt, here) {
        const tp = g.temple as Iron;
        const live = here && (g.stage === 'road' || g.stage === 'puzzle');
        const s = tp.guard;
        const u = here ? s?.u ?? 0 : 0,
          d = here ? s?.d ?? 22 : 22,
          yaw = here ? s?.yaw ?? 0 : 0;
        const gone = g.traps[0] && !live;
        guard.root.visible = here ? true : !g.traps[0];
        if (gone) guard.root.visible = false;
        fall += ((here && !live && g.stage !== 'road' ? 1 : 0) - fall) * 0.12;
        guard.root.position.set(u + fall * 0.3, fall * 0.18, -d);
        guard.root.rotation.set(fall * 1.5, yaw, 0, 'YXZ');
        guard.animate(t, live ? s.speed : 0);
        key.visible = !(here && tp.key);
        key.rotation.set(0, t * 1.5, 0.14 * Math.sin(t * 3));
        lantern.visible = fall < 0.5;
        // Hangs true whatever the arm is doing.
        lantern.quaternion.copy(guard.hand.quaternion).invert();
        lamp.power = fall < 0.5 && guard.root.visible ? 11 + g.exposure * 9 : 0;
        cone.set(live && g.stage === 'road', u, d, yaw, g.exposure, 2.29);
        if (here && s.lure > last) from = g.local;
        last = here ? s.lure : 0;
        const k = clamp((10.5 - last) / 0.44, 0, 1);
        coin.visible = here && last > 0 && k < 1;
        coin.position.set(lerp(from[0], 2.47, k), lerp(1.34, 1.1, k) + 1.7 * Math.sin(Math.PI * k), -lerp(from[1], 22, k));
        coin.rotation.z = k * 18;
        // Knight
        const chasing = here && g.stage === 'escape' && g.chaser.on;
        const open = here && 'open' in tp ? tp.open : g.traps[0] ? 1 : 0;
        knight.root.visible = here ? !g.traps[0] || (g.stage === 'bank' && !!g.victim[0]) : !g.traps[0];
        if (chasing || (here && g.victim[0] && g.stage === 'bank')) {
          const v = g.victim[0];
          const lx = v ? v.x : g.chaser.x,
            lz = v ? v.z : g.chaser.z;
          knight.root.position.set(lx, v ? 1.2 * (1.5 - v.t) : 0, lz);
          knight.root.rotation.set(0, v ? t * 3 : g.chaser.yaw, v ? 1.3 : 0);
          knight.animate(t, { speed: g.chaser.delay > 0 ? 0 : 5.9, gait: g.chaser.gait, glow: 1 });
          kl.power = 0;
        } else {
          const up = here && g.stage === 'take' ? clamp(g.stageTime / 2.5, 0, 1) : 0;
          knight.root.position.set(0, -0.02 + (1 - up) * 0.32, -lerp(45.75, 45, up));
          knight.root.rotation.set(0, 0, 0);
          knight.animate(t, { speed: 0, pose: 1 - up, glow: open });
          kl.power = open > 0.9 && here && g.carrying >= 0 ? 0 : 14;
        }
        const c = here && tp.crane ? tp.crane : { u: -4.6, d: 41, vu: 0, vd: 0, on: false, drop: 0 };
        const drop = c.drop > 0 ? Math.sin((1 - c.drop / 0.7) * Math.PI) : 0;
        beam.position.z = -c.d;
        trolley.position.x = c.u;
        const y = 4.6 - drop * 1.35;
        magnet.position.set(-c.vu * 0.16, y, c.vd * 0.16);
        chain.scale.y = 6 - y - 0.45;
        chain.position.y = (6 + y + 0.45) / 2;
        poles.color.setRGB(0.7, 1.7, 2.2).multiplyScalar(1 + drop * 3 + (c.on ? 0.6 : 0));
        marker.visible = c.on;
        marker.position.set(c.u, 0.035, -c.d);
        const ok = Math.hypot(c.u, c.d - THRONE) < 0.85;
        (marker.material as T.MeshBasicMaterial).color.setRGB(ok ? 0.5 : 0.7, ok ? 2.6 : 1.4, ok ? 1.2 : 2);
      },
    };
  })();

  // --- II. Helium: ledges, updrafts, mills, serpent ---------------------------------------------
  const helium = ((): Piece => {
    const root = group(sites[1]);
    const pale = surface('wall', 0xf4ecd9, 0.5);
    PERCHES.forEach(([u, d, y, r], i) => {
      mesh(root, cyl(r, r * 0.86, 0.36, 28), surface('rock', 0xf4ecd9, 1.4), u, y - 0.18, -d);
      mesh(root, cyl(r * 1.04, r * 1.04, 0.09, 28), brass, u, y - 0.36, -d);
      mesh(root, cyl(i === 3 ? 1.25 : 0.42, i === 3 ? 1.5 : 0.62, y, 14), pale, u, y / 2 - 0.36, -d);
    });
    // Bell tower crown
    const [bu, bd, by] = PERCHES[3];
    for (let i = 0; i < 4; i++) {
      const a = i * UP + UP / 2;
      mesh(root, cyl(0.09, 0.12, 2.8, 8), brass, bu + Math.sin(a) * 1.55, by + 1.4, -bd + Math.cos(a) * 1.55);
    }
    mesh(root, new T.ConeGeometry(2.25, 1.7, 8, 1, true), surface('roof', 0xd8d0c4, 1.5), bu, by + 3.6, -bd);
    const bell = mesh(root, new T.LatheGeometry([[0.02, 0.5], [0.16, 0.48], [0.22, 0.3], [0.27, 0.05], [0.4, -0.12], [0.37, -0.13]].map(([a, b]) => new T.Vector2(a, b)), 24), brass, bu, by + 2.5, -bd);
    const shafts = DRAFTS.map(([u, d, a, b]) => {
      const m = shaftMaterial(0xffdf9a, 0.9);
      const o = mesh(root, new T.CylinderGeometry(1.15, 1.25, b - a + 0.8, 28, 1, true), m, u, (a + b) / 2, -d);
      o.renderOrder = 6;
      return m;
    });
    const mills = MILLS.map((d) => {
      const g = new T.Group();
      g.position.set(0, 4.2, -d);
      root.add(g);
      const b = new Batch(cube, wood, true, 99);
      const cloth = surface('cloth', 0x8d7d62, 2);
      cloth.side = T.DoubleSide;
      for (let i = 0; i < 4; i++) {
        const a = i * UP;
        b.add(Math.sin(a) * 2.1, Math.cos(a) * 2.1, 0, 0.14, 4.1, 0.14, 0, 0, -a);
        for (let j = 0; j < 6; j++) {
          const q = 0.95 + j * 0.58;
          b.add(Math.sin(a) * q + Math.cos(a) * 0.32, Math.cos(a) * q - Math.sin(a) * 0.32, 0, 0.62, 0.05, 0.05, 0, 0, -a);
        }
        const s = mesh(g, new T.PlaneGeometry(0.58, 3), cloth, Math.sin(a) * 2.35 + Math.cos(a) * 0.33, Math.cos(a) * 2.35 - Math.sin(a) * 0.33, 0.03);
        s.rotation.z = -a;
      }
      b.mount(g);
      mesh(g, cyl(0.22, 0.22, 0.5, 14), brass, 0, 0, 0, UP);
      for (const s of [-1, 1]) box(root, wood, s * 4.75, 1.6, -d + 0.35, 0.3, 9, 0.3);
      box(root, wood, 0, 4.2, -d + 0.42, 9.6, 0.24, 0.24);
      return g;
    });
    // Giant floating flowers
    const petal = new T.MeshStandardMaterial({ color: 0xffd2a0, emissive: 0xc9622a, emissiveIntensity: 0.35, roughness: 0.55, side: T.DoubleSide });
    const leaf = new T.PlaneGeometry(1, 1, 6, 10);
    {
      const p = leaf.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const t = p.getY(i) + 0.5,
          u = p.getX(i) * 2;
        const w = 0.21 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)), 0.8);
        p.setXYZ(i, u * w, 0.16 * t + 0.42 * t * t + 0.1 * u * u * t, 0.1 + 0.6 * t - 0.24 * t * t * t);
      }
      leaf.computeVertexNormals();
    }
    const flowers = Array.from({ length: 9 }, (_, i) => {
      const f = new T.Group();
      for (let k = 0; k < 16; k++) {
        const ring = k < 9 ? 0 : 1;
        const l = mesh(f, leaf, petal, 0, 0, 0);
        l.rotation.set(ring ? -0.12 : 0.34, ((k % 9) / (ring ? 7 : 9)) * 6.283 + ring * 0.4, 0, 'YXZ');
        l.scale.setScalar(ring ? 0.72 : 1);
        l.castShadow = false;
      }
      mesh(f, new T.SphereGeometry(0.1, 14, 10), hot(3.4, 2.1, 0.8), 0, 0.12, 0);
      const s = i % 2 ? 1 : -1;
      f.userData = { x: s * (5 + ((i * 2.3) % 5)), y: 3 + ((i * 1.9) % 6), z: -(16 + i * 3.6) };
      root.add(f);
      return f;
    });
    const serpent = makeSerpent();
    world.scene.add(serpent.root);
    parts[parts.length - 1].far = serpent.root;
    const glowUnder = lights.add(0, -2.2, 1.5, 0xffb870, 34, 13, serpent.root);
    const v = new T.Vector3();
    return {
      update(g, t, _dt, here) {
        const tp = g.temple as Helium;
        mills.forEach((m, k) => (m.rotation.z = -(here && tp.blade ? tp.blade(k) : t * (k ? -1.25 : 1.05) + k)));
        shafts.forEach((m) => (m.uniforms.uPower.value = here && g.stage === 'puzzle' ? 1.1 : 0.35));
        bell.rotation.x = here && tp.gust?.t > 0 ? 0.35 * Math.sin(t * 9) : 0.04 * Math.sin(t);
        flowers.forEach((f, i) => {
          const p = f.userData as { x: number; y: number; z: number };
          f.position.set(p.x + Math.sin(t * 0.3 + i) * 0.6, p.y + Math.sin(t * 0.5 + i * 2) * 0.5, p.z);
          f.rotation.set(0.3 * Math.sin(t * 0.4 + i), t * 0.15 + i, 0);
        });
        const held = g.stage === 'bank' ? g.victim[1] : undefined;
        serpent.root.visible = !g.traps[1] || (here && !!held);
        glowUnder.power = here ? 34 : 0;
        if (!serpent.root.visible) return;
        if (here && tp.serpent) v.set(tp.serpent.x, tp.serpent.y, tp.serpent.z);
        else {
          const a = t * 0.3;
          v.set(Math.sin(a) * 10, 8 + 2 * Math.sin(a * 2), -43 + Math.cos(a) * 7);
          sites[1].root.localToWorld(v);
        }
        if (here && held) v.set(held.x, held.y + 1, held.z);
        serpent.fly(v, t);
      },
    };
  })();

  // --- III. Copper: conductors, drawbridge, stag ------------------------------------------------
  const copper = ((): Piece => {
    const root = group(sites[2]);
    const cu = surface('iron', 0xe08a5a, 0.7);
    cu.metalness = 0.95;
    cu.roughness = 0.28;
    const verdigris = surface('iron', 0x6fb8a0, 0.6);
    const jade = hot(0.9, 4, 2.8);
    const heads = CONDUCTORS.map(([u, d]) => {
      mesh(root, cyl(0.5, 0.72, 0.9, 8), surface('rock', 0xe6d2b4, 1.2), u, 0.45, -d);
      mesh(root, cyl(0.36, 0.42, 0.7, 20), cu, u, 1.2, -d);
      for (let j = 0; j < 4; j++) mesh(root, new T.TorusGeometry(0.42, 0.045, 8, 24), brass, u, 0.98 + j * 0.15, -d, UP);
      const h = new T.Group();
      h.position.set(u, 1.95, -d);
      root.add(h);
      mesh(h, new T.SphereGeometry(0.34, 20, 14), cu, 0, 0, 0);
      mesh(h, cyl(0.07, 0.16, 0.9, 12), verdigris, 0, 0, 0.55, UP);
      mesh(h, new T.SphereGeometry(0.1, 10, 8), jade, 0, 0, 1);
      return h;
    });
    const rays = CONDUCTORS.map(() => {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(20 * 3), 3));
      const group2 = [0, 1, 2].map(() => {
        const l = new T.Line(g.clone(), new T.LineBasicMaterial({ color: new T.Color(1.2, 5, 3.6), transparent: true, blending: T.AdditiveBlending }));
        l.frustumCulled = false;
        root.add(l);
        return l;
      });
      return group2;
    });
    // Rod by the bridge, and a sink the current is finally thrown into.
    const rodAt = (u: number, d: number, h: number) => {
      mesh(root, cyl(0.24, 0.34, 0.5, 8), surface('rock', 0xe6d2b4, 1.2), u, 0.25, -d);
      mesh(root, cyl(0.035, 0.06, h, 8), cu, u, h / 2, -d);
      return mesh(root, new T.SphereGeometry(0.16, 14, 10), cu.clone(), u, h, -d);
    };
    const rodBall = rodAt(ROD[0], ROD[1], 3.4);
    rodAt(7.4, 44, 2.2);
    const rodLamp = lights.add(ROD[0], 3.2, -ROD[1], 0x7dffd0, 0, 9, root);
    // Bells and turning gears about the porch.
    for (const s of [-1, 1]) {
      box(root, wood, s * 9.4, 2, -34.6, 0.26, 4, 0.26);
      box(root, wood, s * 8.6, 3.9, -34.6, 1.9, 0.2, 0.2);
      mesh(root, new T.LatheGeometry([[0.02, 0.6], [0.24, 0.56], [0.33, 0.3], [0.4, 0.05], [0.58, -0.16], [0.54, -0.18]].map(([a, b]) => new T.Vector2(a, b)), 26), verdigris, s * 8, 3.1, -34.6);
    }
    // Lifting span: two leaves of the bridge.
    const leaves = [-1, 1].map((s) => {
      const p = new T.Group();
      p.position.set(0, 0.06, -(DRAW + s * 1.75));
      root.add(p);
      const b = new Batch(cube, wood, true, 99);
      for (let i = 0; i < 5; i++) b.add(0, 0, s * (0.18 + i * 0.35), 4.3, 0.1, 0.33);
      for (const e of [-1, 1]) b.add(e * 1.8, -0.06, s * 0.87, 0.16, 0.1, 1.75);
      b.mount(p);
      return { p, s };
    });
    const stag = makeStag();
    world.scene.add(stag.root);
    parts[parts.length - 1].far = stag.root;
    const sl = lights.add(0, 3.4, 0, 0x6affd0, 10, 8, stag.root);
    const v = new T.Vector3();
    return {
      update(g, t, dt, here) {
        const tp = g.temple as Copper;
        const turns = here && tp.turn ? tp.turn : CONDUCTORS.map(([, , a]) => (g.traps[2] ? a : 0));
        const live = here ? tp.chain?.() ?? 0 : 0;
        const active = here && (g.stage === 'puzzle' || g.stage === 'take');
        heads.forEach((h, k) => {
          const [u, d] = CONDUCTORS[k];
          const [tu, td] = throws(k, turns[k]);
          const want = Math.atan2(tu - u, -(td - d));
          h.rotation.y += Math.atan2(Math.sin(want - h.rotation.y), Math.cos(want - h.rotation.y)) * Math.min(1, dt * 9);
          const on = active && k <= live;
          rays[k].forEach((l, n) => {
            l.visible = on && Math.random() > 0.1;
            if (!l.visible) return;
            const p = l.geometry.attributes.position;
            const wob = k < live ? 0.16 : 0.34;
            for (let j = 0; j < 20; j++) {
              const q = j / 19,
                w = Math.sin(q * Math.PI) * wob * (0.5 + n * 0.4);
              p.setXYZ(j, lerp(u, tu, q) + (Math.random() - 0.5) * w, lerp(1.95, k < live ? 1.95 : 1.2, q) + (Math.random() - 0.5) * w, -lerp(d, td, q) + (Math.random() - 0.5) * w);
            }
            p.needsUpdate = true;
          });
        });
        const up = here && g.stage === 'escape' ? 1 - (tp.bridge ?? 1) : 0;
        leaves.forEach(({ p, s }) => {
          p.visible = up > 0.01 || (here && g.stage === 'escape');
          p.rotation.x = s * up * 1.15;
        });
        rodLamp.power = here && tp.rod > 0 ? 60 * tp.rod : 0;
        (rodBall.material as T.MeshStandardMaterial).emissive.setRGB(0.3, 1.4, 1).multiplyScalar(here && g.stage === 'escape' && !tp.powered ? 0.5 + 0.5 * Math.sin(t * 6) : 0);
        const held = g.stage === 'bank' ? g.victim[2] : undefined;
        stag.root.visible = !g.traps[2] || (here && !!held);
        const kneel = here ? tp.kneel ?? 0 : 0;
        if (here && held) {
          stag.root.position.set(held.x, 0.2, held.z);
          stag.root.rotation.y = t * 0.6;
          stag.animate(t, { speed: 0, glow: 3 });
        } else if (here && g.chaser.on) {
          stag.root.position.set(g.chaser.x, 0, g.chaser.z);
          stag.root.rotation.y = g.chaser.yaw;
          stag.animate(t, { speed: g.chaser.delay > 0 ? 0 : 6, gait: g.chaser.gait * 0.9, pose: kneel, glow: 1 });
        } else {
          v.set(0, 0, -45);
          sites[2].root.localToWorld(v);
          stag.root.position.copy(v);
          stag.root.rotation.y = sites[2].root.rotation.y + 0.25 * Math.sin(t * 0.2);
          stag.animate(t, { speed: 0, pose: kneel, glow: 1 - kneel });
        }
        sl.power = stag.root.visible ? 10 * (1 - kneel) : 0;
      },
    };
  })();

  // --- IV. Gallium: crystals, shutters, focus, gates, liquid knight -----------------------------
  const gallium = ((): Piece => {
    const root = group(sites[3]);
    const crystal = new T.MeshStandardMaterial({ color: 0x5d86c8, emissive: 0x2b5fd0, emissiveIntensity: 0.9, roughness: 0.12, metalness: 0.1, flatShading: true });
    const gem = new Batch(new T.CylinderGeometry(0, 0.5, 1, 6, 1), crystal, false, 99);
    const r = rng(61);
    for (let i = 0; i < 26; i++) {
      const s = i % 2 ? 1 : -1,
        u = s * (8.8 + r() * 3.8),
        d = 32 + r() * 15;
      for (let k = 0; k < 4; k++) gem.add(u + (r() - 0.5) * 0.9, 0.2, -d + (r() - 0.5) * 0.9, 0.2 + r() * 0.25, 0.7 + r() * 1.9, 0.2 + r() * 0.25, r() * 6, (r() - 0.5) * 0.9, (r() - 0.5) * 0.9);
    }
    gem.mount(root);
    for (const s of [-1, 1]) lights.add(s * 9, 1.4, -38 - s * 3, 0x6fa4ff, 9, 8, root);
    const mirror = new T.MeshStandardMaterial({ color: 0xdfe9f7, metalness: 1, roughness: 0.06, envMapIntensity: 1.6 });
    for (const [u, d, a, b] of [[-4.6, 33.4, 1.6, 0.8], [5.2, 35.2, 1.3, 1.6], [-3.6, 45.2, 1.8, 0.9], [3.8, 43.6, 1.2, 1.2]]) {
      const m = mesh(root, new T.CircleGeometry(1, 36), mirror, u, 0.012, -d, -UP);
      m.scale.set(a, b, 1);
    }
    // Silver falls down the temple's face
    const fall = shaftMaterial(0xbcd4ff, -1.3);
    fall.uniforms.uPower.value = 0.9;
    for (const s of [-1, 1]) {
      const m = mesh(root, new T.CylinderGeometry(1.1, 1.4, 8.6, 16, 1, true, -UP, Math.PI), fall, s * 9.6, 4, -47.6);
      m.renderOrder = 6;
    }
    const cranks = SHUTTERS.map(([u, d]) => {
      mesh(root, cyl(0.3, 0.42, 1, 8), rock, u, 0.5, -d);
      const w = mesh(root, new T.TorusGeometry(0.34, 0.045, 8, 24), brass, u, 1.25, -d, 0.5);
      for (let i = 0; i < 3; i++) mesh(w, cyl(0.022, 0.022, 0.66, 6), brass, 0, 0, 0, 0, 0, (i * Math.PI) / 3);
      return w;
    });
    // Sunbeams fall from high openings to each shutter, then to the focus.
    const beamG = new T.CylinderGeometry(0.42, 0.62, 1, 18, 1, true);
    const beams = SHUTTERS.map(([u, d]) => {
      const m = shaftMaterial(0xffd28a, 0.12);
      m.uniforms.uPower.value = 0;
      const o = mesh(root, beamG, m, 0, 0, 0);
      const a = new T.Vector3(u * 1.75, 12.5, -d - 2),
        b = new T.Vector3(FOCUS[0], 0, -FOCUS[1]);
      o.position.copy(a).add(b).multiplyScalar(0.5);
      o.scale.y = a.distanceTo(b);
      o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), a.clone().sub(b).normalize());
      o.renderOrder = 6;
      return m;
    });
    const pool = mesh(root, new T.CircleGeometry(1.7, 40), new T.MeshBasicMaterial({ color: new T.Color(2.6, 1.7, 0.7), transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }), FOCUS[0], 0.03, -FOCUS[1], -UP);
    const sun = lights.add(FOCUS[0], 1.6, -FOCUS[1], 0xffc270, 0, 9, root);
    const guard = makeLiquidKnight();
    root.add(guard.root);
    const cone = sightCone();
    root.add(cone.mesh);
    const gates = GATES.map((d) => {
      const g = new T.Group();
      g.position.z = -d;
      root.add(g);
      const b = new Batch(cube, steel, true, 99);
      for (let i = -6; i <= 6; i++) b.add(i * 0.35, 1.75, 0, 0.075, 2.5, 0.09);
      for (const y of [0.55, 1.4, 2.4]) b.add(0, y, 0, 4.4, 0.1, 0.12);
      b.mount(g);
      for (const s of [-1, 1]) box(root, rock, s * 2.42, 1.9, -d, 0.5, 3.8, 0.6);
      box(root, rock, 0, 3.75, -d, 5.3, 0.55, 0.7);
      return g;
    });
    return {
      update(g, t, dt, here) {
        const tp = g.temple as Gallium;
        const open = here && Array.isArray(tp.open) ? tp.open : [0, 0, 0];
        cranks.forEach((w, k) => (w.rotation.z = open[k] * 9));
        let sum = 0;
        beams.forEach((m, k) => {
          m.uniforms.uPower.value += ((g.stage === 'escape' ? 0 : open[k] * 2.2) - m.uniforms.uPower.value) * Math.min(1, dt * 3);
          sum += m.uniforms.uPower.value / 6.6;
        });
        (pool.material as T.MeshBasicMaterial).opacity = sum * sum * 0.55;
        sun.power = sum * sum * 40;
        crystal.emissiveIntensity = 0.75 + 0.3 * Math.sin(t * 1.3);
        gates.forEach((q, k) => (q.position.y = (1 - (here && tp.gates ? tp.gates[k] : 0)) * 3.1));
        const held = g.stage === 'bank' ? g.victim[3] : undefined;
        guard.root.visible = !g.traps[3] || (here && !!held);
        const hunting = here && g.stage === 'puzzle' && tp.hunt;
        if (here && g.chaser.on) {
          const [lu, ld] = [g.chaser.x, g.chaser.z];
          q3.set(lu, 0, ld);
          root.worldToLocal(q3);
          guard.root.position.copy(q3);
          guard.root.rotation.y = g.chaser.yaw - sites[3].root.rotation.y;
          guard.animate(t, { speed: g.chaser.delay > 0 ? 0 : 5.4, gait: g.chaser.gait, pose: Math.max(tp.melt, 0.35 + 0.35 * Math.sin(t * 1.7)) });
        } else if (here && held) {
          q3.set(held.x, 0, held.z);
          root.worldToLocal(q3);
          guard.root.position.copy(q3);
          guard.animate(t, { speed: 0, pose: clamp(1.6 - held.t, 0, 1) });
        } else {
          const s = here && tp.guard ? tp.guard : undefined;
          guard.root.position.set(s?.u ?? 0, 0, -(s?.d ?? 43));
          guard.root.rotation.y = s?.yaw ?? 0;
          guard.animate(t, { speed: s?.speed ?? 0, pose: here ? tp.melt : 0 });
        }
        const s = here ? tp.guard : undefined;
        cone.set(!!s && here && g.stage === 'puzzle' && !hunting, s?.u ?? 0, s?.d ?? 0, s?.yaw ?? 0, g.exposure, 11);
      },
    };
  })();

  // --- V. Neon: lamps, orrery, queen ------------------------------------------------------------
  const neon = ((): Piece => {
    const root = group(sites[4]);
    const tube = hot(5, 0.7, 0.4);
    const dead = new T.Color(0.02, 0.01, 0.012);
    const maps = [0, 1, 2, 3, 4].map(signs);
    const lamps = LAMPS.map(([u, d], k) => {
      mesh(root, cyl(0.24, 0.36, 1.1, 8), rock, u, 0.55, -d);
      const bulb = new T.MeshBasicMaterial({ color: new T.Color() });
      mesh(root, new T.SphereGeometry(0.2, 18, 12), bulb, u, 1.32, -d);
      for (let i = 0; i < 3; i++) mesh(root, new T.TorusGeometry(0.27, 0.014, 6, 24), brass, u, 1.32, -d, 0, (i * Math.PI) / 3);
      const sign = new T.Sprite(new T.SpriteMaterial({ map: maps[k], transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
      sign.position.set(u, 2.35, -d);
      sign.scale.setScalar(0.85);
      root.add(sign);
      const halo = spriteGlow(root, u, 1.32, -d, new T.Color(1, 0.22, 0.12), 2.2);
      return { bulb, sign, halo, light: lights.add(u, 1.7, -d, 0xff4a30, 14, 8.5, root) };
    });
    // The celestial mechanism over the court: rings, and the order to follow.
    const sky = new T.Group();
    sky.position.set(0, 7.4, -40);
    sky.rotation.x = 0.35;
    root.add(sky);
    const rings = [2.3, 3.1, 3.9].map((R, i) => {
      const m = mesh(sky, new T.TorusGeometry(R, 0.05, 8, 72), i === 1 ? tube : brass, 0, 0, 0);
      mesh(m, new T.SphereGeometry(0.17, 12, 10), i === 1 ? brass : tube, R, 0, 0);
      return m;
    });
    const board = [0, 1, 2, 3, 4].map((k) => {
      const s = new T.Sprite(new T.SpriteMaterial({ map: maps[0], transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending }));
      s.position.set((k - 2) * 1.05, 7.3, -39.4);
      s.scale.setScalar(0.92);
      root.add(s);
      return s;
    });
    // Inscriptions run along the bridge parapets.
    const lines = [-1, 1].map((s) => {
      const c = new T.CatmullRomCurve3(Array.from({ length: 30 }, (_, i) => new T.Vector3(s * 2.24, 0.42 + 0.08 * Math.sin(i * 2.1), -(HUB + 0.6 + i * 0.57))));
      return mesh(root, new T.TubeGeometry(c, 150, 0.018, 5), tube, 0, 0, 0);
    });
    const queen = makeQueen();
    queen.root.scale.setScalar(1.25);
    world.scene.add(queen.root);
    parts[parts.length - 1].far = queen.root;
    const flare = new T.Group();
    world.scene.add(flare);
    mesh(flare, new T.IcosahedronGeometry(0.13, 1), hot(6, 1.6, 0.8), 0, 0.4, 0);
    spriteGlow(flare, 0, 0.4, 0, new T.Color(1, 0.35, 0.2), 2.6);
    const fl = lights.add(0, 0.9, 0, 0xff6a40, 26, 9, flare);
    let glow = 1;
    return {
      update(g, t, dt, here) {
        const tp = g.temple as Neon;
        const lit = here && Array.isArray(tp.lit) ? tp.lit : LAMPS.map(() => !g.traps[4]);
        const dark = here && tp.dark ? tp.dark : 0;
        glow += ((here && (g.stage === 'escape' || g.stage === 'take') ? 1 - dark : 1) - glow) * Math.min(1, dt * 4);
        sites[4].lit = glow;
        tube.color.setRGB(5, 0.7, 0.4).multiplyScalar(0.05 + 0.95 * glow * (0.92 + 0.08 * Math.sin(t * 23)));
        const near = here && (g.stage === 'puzzle' || g.stage === 'road');
        lamps.forEach((l, k) => {
          const on = lit[k] && glow > 0.3;
          l.bulb.color.setRGB(on ? 5.5 : dead.r, on ? 0.9 : dead.g, on ? 0.5 : dead.b);
          l.light.power += ((on ? 14 : 0) - l.light.power) * Math.min(1, dt * 7);
          l.halo.visible = on;
          l.sign.visible = near;
          (l.sign.material as T.SpriteMaterial).color.setRGB(on ? 2.2 : 0.25, on ? 0.9 : 0.1, on ? 0.6 : 0.1);
        });
        rings.forEach((r, i) => r.rotation.set(t * (0.12 + i * 0.05), t * 0.09 * (i - 1.5), 0));
        board.forEach((s, k) => {
          s.visible = here && g.stage === 'puzzle';
          if (!s.visible) return;
          const m = s.material as T.SpriteMaterial;
          m.map = maps[tp.order[k]];
          const n = tp.count;
          const p = k === n ? 2.6 + 0.8 * Math.sin(t * 5) : k < n ? 0.22 : 0.9;
          m.color.setRGB(p, p * 0.42, p * 0.28);
          s.scale.setScalar(k === n ? 1.15 : 0.85);
        });
        void lines;
        const held = g.stage === 'bank' ? g.victim[4] : undefined;
        queen.root.visible = !g.traps[4] || (here && !!held);
        const q = here && tp.queen ? tp.queen : undefined;
        if (here && held) queen.root.position.set(held.x, 0, held.z);
        else if (q) {
          queen.root.position.set(q.x, 0, q.z);
          queen.root.rotation.y = q.yaw;
        } else {
          q3.set(0, 0, -45);
          sites[4].root.localToWorld(q3);
          queen.root.position.copy(q3);
          queen.root.rotation.y = sites[4].root.rotation.y;
        }
        const run = here && g.stage === 'escape';
        queen.animate(t, { speed: q?.speed ?? 0, pose: run ? 1 : 0.35 + (q ? Math.min(0.4, q.speed * 0.15) : 0), raise: 0.25 });
        const dc = here ? tp.decoy : undefined;
        flare.visible = !!dc;
        if (dc) flare.position.set(dc.x, 0.1 * Math.sin(t * 9), dc.z);
        fl.power = dc ? 24 + 5 * Math.sin(t * 30) : 0;
      },
    };
  })();

  // --- Shared danger -----------------------------------------------------------------------------
  const danger = ((): Piece => {
    const { scene } = world;
    const N = 8;
    const ringM = () => new T.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
    const disc = new T.RingGeometry(0.93, 1, 48).rotateX(-UP),
      fill = new T.CircleGeometry(1, 40).rotateX(-UP),
      strip = new T.PlaneGeometry(1, 1).rotateX(-UP);
    const swordG = new T.ConeGeometry(0.075, 1.5, 4).rotateZ(-UP).scale(1, 1, 0.35);
    const slots = Array.from({ length: N }, () => {
      const g = new T.Group();
      scene.add(g);
      const a = mesh(g, disc, ringM(), 0, 0.03, 0),
        b = mesh(g, fill, ringM(), 0, 0.025, 0),
        c = mesh(g, strip, ringM(), 0, 0.03, 0);
      const swords = new T.Group();
      scene.add(swords);
      for (let i = 0; i < 4; i++) mesh(swords, swordG, steel, (i % 2) * -0.7, 0.55 + i * 0.26, (i - 1.5) * 0.22);
      const cart = new T.Group();
      scene.add(cart);
      box(cart, wood, 0, 0.72, 0, 1.5, 0.75, 1);
      for (const [x, z] of [[-0.5, 0.52], [0.5, 0.52], [-0.5, -0.52], [0.5, -0.52]]) mesh(cart, cyl(0.24, 0.24, 0.09, 14), steel, x, 0.24, z, UP);
      mesh(cart, crag(1, 7), hot(2.6, 0.7, 0.15), 0, 1.02, 0).scale.set(0.6, 0.28, 0.4);
      return { g, a, b, c, swords, cart };
    });
    const boltG = () => {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(26 * 6 * 3), 3));
      return g;
    };
    const boltMat = new T.MeshBasicMaterial({ color: new T.Color(5, 9, 11), transparent: true, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    const bolts = Array.from({ length: 3 }, () => {
      const m = new T.Mesh(boltG(), boltMat);
      m.frustumCulled = m.visible = false;
      scene.add(m);
      return { m, life: 0 };
    });
    const flash = lights.add(0, 4, 0, 0xbfe8ff, 0, 30);
    const shock = mesh(scene, new T.TorusGeometry(1, 0.13, 6, 44).rotateX(UP), hot(3, 1.4, 0.9), 0, 0.1, 0);
    let shockT = 1;
    const seen = new WeakSet<object>();
    return {
      update(g, _t, dt) {
        slots.forEach((s, k) => {
          const h = g.hazards[k];
          s.g.visible = !!h && h.t < h.warn;
          s.swords.visible = s.cart.visible = false;
          if (!h) return;
          const k2 = clamp(h.t / h.warn, 0, 1);
          const line = h.kind === 'sword' || h.kind === 'cart';
          s.a.visible = s.b.visible = !line;
          s.c.visible = line;
          const col = h.kind === 'bolt' ? [0.5, 2.2, 2] : h.kind === 'slam' ? [1.7, 0.34, 0.16] : [2.6, 0.8, 0.25];
          for (const m of [s.a, s.b, s.c]) (m.material as T.MeshBasicMaterial).color.setRGB(col[0], col[1], col[2]);
          s.g.position.set(h.x, 0.02, h.z);
          s.g.rotation.y = 0;
          if (!line) {
            s.a.scale.setScalar(h.r);
            s.b.scale.setScalar(h.r * k2);
            (s.b.material as T.MeshBasicMaterial).opacity = 0.12 + 0.24 * k2;
          } else {
            const len = Math.hypot(h.tx - h.x, h.tz - h.z);
            s.g.position.set((h.x + h.tx) / 2, 0.02, (h.z + h.tz) / 2);
            s.g.rotation.y = Math.atan2(-(h.tz - h.z), h.tx - h.x);
            s.c.scale.set(len * 0.8, 1, h.r * 1.1);
            (s.c.material as T.MeshBasicMaterial).opacity = (0.05 + 0.13 * k2) * (0.7 + 0.3 * Math.sin(k2 * 40));
            const fly = clamp((h.t - h.warn) / h.life, 0, 1);
            const o = h.kind === 'cart' ? s.cart : s.swords;
            o.visible = h.t > h.warn - 0.4;
            o.position.set(lerp(h.x, h.tx, fly), h.kind === 'cart' ? 0 : 0.1, lerp(h.z, h.tz, fly));
            o.rotation.y = s.g.rotation.y;
          }
          if (h.t >= h.warn && !seen.has(h)) {
            seen.add(h);
            if (h.kind === 'bolt') {
              const b = bolts.reduce((a, c) => (c.life < a.life ? c : a));
              b.life = 0.26;
              const p = b.m.geometry.attributes.position as T.BufferAttribute;
              let x = h.x,
                z = h.z,
                y = 0;
              for (let j = 0; j < 26; j++) {
                const nx = h.x + (Math.random() - 0.5) * (j > 24 ? 6 : 1.7),
                  nz = h.z + (Math.random() - 0.5) * (j > 24 ? 6 : 1.7),
                  ny = y + 1.15;
                const w = 0.085 * (1 - j / 34);
                const q = [x - w, y, z, x + w, y, z, nx + w, ny, nz, x - w, y, z, nx + w, ny, nz, nx - w, ny, nz];
                for (let e = 0; e < 6; e++) p.setXYZ(j * 6 + e, q[e * 3], q[e * 3 + 1], q[e * 3 + 2]);
                [x, y, z] = [nx, ny, nz];
              }
              p.needsUpdate = true;
              flash.position.set(h.x, 2.5, h.z);
              flash.power = 260;
              world.sky.uFlash.value = 1;
            } else if (h.kind === 'slam') {
              shockT = 0;
              shock.position.set(h.x, 0.1, h.z);
            }
          }
        });
        for (const b of bolts) {
          b.life -= dt;
          b.m.visible = b.life > 0 && Math.random() > 0.2;
        }
        flash.power *= Math.exp(-dt * 11);
        world.sky.uFlash.value *= Math.exp(-dt * 7);
        shockT += dt * 2.4;
        shock.visible = shockT < 1;
        shock.scale.set(0.5 + shockT * 3.2, 1 - shockT, 0.5 + shockT * 3.2);
      },
    };
  })();
  const q3 = new T.Vector3();
  const all = [iron, helium, copper, gallium, neon];

  /** The sentry's wedge of sight, clipped to the bridge. */
  function sightCone() {
    const g = new T.BufferGeometry(),
      p = new Float32Array(48 * 9),
      c = new Float32Array(48 * 9);
    for (let j = 0; j < 48; j++) c.set([0.8, 0.5, 0.16, 0.03, 0.012, 0.003, 0.03, 0.012, 0.003], j * 9);
    g.setAttribute('position', new T.BufferAttribute(p, 3));
    g.setAttribute('color', new T.BufferAttribute(c, 3));
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ side: T.DoubleSide, transparent: true, vertexColors: true, depthWrite: false, blending: T.AdditiveBlending }));
    m.frustumCulled = false;
    return {
      mesh: m,
      set(on: boolean, u: number, d: number, yaw: number, alarm: number, half: number) {
        m.visible = on;
        if (!on) return;
        m.position.set(u, 0.035, -d);
        m.rotation.y = yaw;
        m.material.opacity = 0.27 + alarm * 0.4;
        const v = g.attributes.position;
        for (let j = 0; j < 48; j++) {
          v.setXYZ(j * 3, 0, 0, 0);
          for (let k = 0; k < 2; k++) {
            const a = ((j + k) / 48 - 0.5) * 1.296,
              lat = Math.sin(a + yaw);
            const e = (lat > 0 ? half : -half) - u;
            const len = Math.min(half > 9 ? 8 : 9, Math.abs(lat) < 0.001 ? 9 : Math.max(0, e / lat));
            v.setXYZ(j * 3 + k + 1, len * Math.sin(a), 0, len * Math.cos(a));
          }
        }
        v.needsUpdate = true;
      },
    };
  }

  return {
    update(g: Saga, t: number, dt: number, eye: T.Vector3) {
      const active = g.stage === 'forge' || g.stage === 'invasion' || g.stage === 'king' || g.stage === 'heart' || g.stage === 'sever' ? -1 : g.chapter;
      all.forEach((p, i) => {
        // Far courts are lost in the fog: skip their machinery and sleeping guardians entirely.
        const here = i === active && g.mode !== 'title';
        const [cx, cz] = toWorld(i, 0, 41);
        const close = here || Math.hypot(eye.x - cx, eye.z - cz) < 36 || (i === 0 && g.mode === 'cut' && g.cut.id === 'intro');
        const { root, far } = parts[i];
        root.visible = close;
        far?.traverse((o) => o.layers.set(close ? 0 : 5));
        if (close) p.update(g, t, dt, here);
        else if (i === 4) sites[4].lit = 1;
      });
      danger.update(g, t, dt, true);
      sites.forEach((s, i) => s.animate(t, i === active && g.stage === 'escape'));
    },
  };
}
