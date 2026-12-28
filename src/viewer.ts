import * as T from 'three';
import { Pipeline, TIERS } from './render/pipeline.js';
import { makeWorld } from './art/world.js';
import { makeSmith } from './art/actors.js';
import { weather } from './art/surfaces.js';
import { progress } from './assets.js';
const canvas = document.createElement('canvas');
document.getElementById('game')!.append(canvas);
canvas.style.cssText = 'width:100%;height:100%';
const pipe = new Pipeline(canvas);
const w = makeWorld(pipe.renderer);
const q = new URLSearchParams(location.search);
pipe.setTier(TIERS[Number(q.get('t') ?? 3)]);
pipe.resize(innerWidth, innerHeight);
const n = (k: string, d: number) => Number(q.get(k) ?? d);
const hero = makeSmith();
hero.root.position.set(n('hx', 0), 0, n('hz', 9));
hero.root.rotation.y = n('hy', Math.PI);
w.scene.add(hero.root);
const cam = new T.PerspectiveCamera(n('fov', 55), innerWidth / innerHeight, 0.08, 260);
cam.position.set(n('x', 0.6), n('y', 1.9), n('z', 12.6));
cam.rotation.set(n('p', -0.063), n('yaw', 0), 0, 'YXZ');
cam.updateMatrixWorld();
w.setDawn(n('dawn', 0));
(window as never as Record<string, unknown>).go = () => {
  weather.time.value = 12;
  const R = n('r', 0);
  hero.animate(12, n('sp', 0), 0.3, false, 0, 0);
  for (let i = 0; i < 12; i++) w.lights.update(cam.position, hero.root.position, 0.2);
  w.sites.forEach((s) => s.animate(12, false));
  for (let i = 0; i < 40; i++)
    w.home.animate(12, 0.1, { stored: [0, 1, 2, 3, 4].map((v) => v < R), traps: [0, 1, 2, 3, 4].map((v) => v < R), ready: -1, cool: [0, 0, 0, 0, 0], restored: R, victim: [], dawn: n('dawn', 0) });
  w.aim(hero.root.position.x, hero.root.position.z);
  pipe.render(w.scene, cam);
  return JSON.stringify(pipe.renderer.info.render);
};
(window as never as Record<string, unknown>).progress = progress;
import * as C from './art/creatures.js';
if (q.get('zoo')) {
  const put = (o: T.Object3D, x: number, z: number, r = 0.3) => { o.position.set(x, o.position.y, z - 5); o.rotation.y = r; w.scene.add(o); };
  hero.root.visible = false;
  [0, 1, 2, 3, 4].forEach((k) => { const i = C.makeImp(k); i.animate(12, { run: k % 2, gait: 0.3, dangle: k === 3 }); put(i.root, -2.4 + k * 0.9, 9.4); });
  const rib = C.makeImp(4, true); rib.animate(12, {}); put(rib.root, 2.2, 9.6);
  const k = C.makeKnight(); k.animate(12, { speed: 0 }); put(k.root, -3.2, 6.4);
  const l = C.makeLiquidKnight(); l.animate(12, { speed: 0 }); put(l.root, -1.2, 6.8);
  const s = C.makeStag(); s.animate(12, { speed: 0 }); put(s.root, 1.2, 6, 0.9);
  const K = C.makeKing(); K.form(5, true); K.animate(12, { speed: 0, gait: 0, raise: 0, kneel: 0, lift: 0, open: 1 }); put(K.root, 5.3, 4.5, -0.3);
  const Q = C.makeQueen(); Q.animate(12, { speed: 0, pose: 0.9 }); put(Q.root, 0, 1);
  const g = C.makeSister(); g.animate(12, 'awake'); put(g.root, 3, 9.6);
  const S = C.makeSerpent(); S.fly(new T.Vector3(-3, 4.4, -2), 12); w.scene.add(S.root);
  const b = C.makeBlade(); b.root.position.set(3.7, 0.6, 5); w.scene.add(b.root);
  for (let i = 0; i < 6; i++) { const L = new T.PointLight(0xffe0c0, 14, 14); L.position.set(-5 + i * 2, 3.4, 6.5); if (i % 2) w.scene.add(L); }
}
