import * as T from 'three';
import { LIGHT_DIR, installFog } from '../render/fog.js';
import { LightPool } from '../render/lights.js';
import { BANK, BEARING, ELEMENTS, HUB, rng } from '../sim/layout.js';
import { Flames, makeMist, makeMotes, makeRain } from './fx.js';
import { makeHome } from './home.js';
import { RIVER, heightAt, makeForest, makeGround, makeRiver, softDisc } from './land.js';
import { makeSite, STYLES } from './site.js';
import { makeSky, skyLight } from './sky.js';
import { Masonry } from './temple.js';
import { surface } from './surfaces.js';

/** The Hollow Castle: a silhouette on the peaks, always in view between the first two roads. */
function castle() {
  const g = new T.Group();
  const m = new Masonry(),
    lit = new Masonry();
  const spire = (x: number, z: number, r: number, h: number) => {
    m.shaft(0x8a90a0, x, z, [[r * 1.1, -20], [r, 0], [r, h], [r * 1.25, h + 1], [r * 1.25, h + 2.4], [r * 0.95, h + 2.5], [0.05, h + 2.5 + r * 4]], 8);
    for (let i = 0; i < 3; i++) lit.block(0xff3a1c, x + (i - 1) * r * 0.5, h * (0.45 + 0.2 * i), z + r * 1.02, 0.35, 1.3, 0.2);
  };
  spire(0, 0, 4, 30);
  spire(-9, 3, 2.6, 17);
  spire(8, 2, 3, 21);
  spire(-16, 6, 2.2, 10);
  spire(16, 6, 2.4, 12);
  m.block(0x8a90a0, 0, -2, 4, 34, 22, 6);
  m.addTo(g, surface('wall', 0xffffff, 0.1), 'Hollow castle');
  lit.addTo(g, new T.MeshBasicMaterial({ color: new T.Color(3, 1.2, 1) }), 'Castle windows');
  return g;
}

export function makeWorld(renderer: T.WebGLRenderer) {
  installFog();
  const scene = new T.Scene();
  const fog = new T.FogExp2(0x1c2c44, 0.0165);
  scene.fog = fog;
  const { dome, uniforms: sky } = makeSky();
  scene.add(dome);
  const night = skyLight(renderer, 0),
    morning = skyLight(renderer, 1);
  scene.environment = night.texture;
  scene.environmentIntensity = 1;
  const ambient = new T.HemisphereLight(0x8fb4ee, 0x3a3a4a, 0.62);
  const moon = new T.DirectionalLight(0xaacbff, 2.5);
  moon.castShadow = true;
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.035;
  moon.shadow.radius = 2.4;
  const cam = moon.shadow.camera;
  cam.left = cam.bottom = -19;
  cam.right = cam.top = 19;
  cam.near = 1;
  cam.far = 95;
  scene.add(ambient, moon, moon.target);
  const lights = new LightPool(scene, 10);
  const flames = new Flames();
  const haze = softDisc();
  scene.add(makeGround(), makeRiver());
  const forest = makeForest(scene);
  const sites = ELEMENTS.map((e, i) => {
    const s = makeSite(i, e, lights, flames);
    scene.add(s.root);
    return s;
  });
  const home = makeHome(scene, lights, flames);
  scene.add(flames.build());
  const rain = makeRain();
  scene.add(rain.mesh);
  const r = rng(5);
  const mist = makeMist(
    Array.from({ length: 64 }, (_, i) => {
      const a = r() * 6.283,
        d = i < 40 ? HUB + 3 + r() * (BANK - HUB - 5) : BANK + 4 + r() * 24;
      const x = Math.sin(a) * d,
        z = -Math.cos(a) * d;
      const y = i < 40 ? RIVER + 1.6 + r() * 3 : heightAt(x, z) + 0.7 + r() * 1.2;
      return [x, y, z, 6 + r() * 8, 1.3 + r() * 2.4];
    }),
  );
  scene.add(mist.mesh);
  const spores = ELEMENTS.map((e, i) => {
    const m = makeMotes(70, (q) => {
      const u = (q() - 0.5) * 20,
        d = 31 + q() * 16,
        c = Math.cos(BEARING[i]),
        s = Math.sin(BEARING[i]);
      return [u * c + d * s, 0.2 + q() * 3, u * s - d * c];
    }, STYLES[e].torch, 0.05, 'drift');
    scene.add(m.mesh);
    return m;
  });
  const keep = castle();
  keep.position.set(58, 27, -104);
  keep.rotation.y = -0.5;
  scene.add(keep);

  const tint = { fogNight: new T.Color(0x1c2c44), fogDawn: new T.Color(0x9c8a86), moon: new T.Color(0xaacbff), sun: new T.Color(0xffb070) };
  const shadowAt = new T.Vector3();
  return {
    scene,
    fog,
    sky,
    ambient,
    moon,
    lights,
    flames,
    forest,
    sites,
    home,
    haze,
    rain,
    mist,
    spores,
    tint,
    setDawn(k: number) {
      sky.uDawn.value = k;
      fog.density = 0.0165 - 0.0095 * k;
      fog.color.copy(tint.fogNight).lerp(tint.fogDawn, k);
      moon.color.copy(tint.moon).lerp(tint.sun, k);
      moon.intensity = 2.5 + 2.4 * k;
      ambient.intensity = 0.62 + 0.9 * k;
      ambient.color.set(0x8fb4ee).lerp(new T.Color(0xffd9b8), k);
      const env = k > 0.4 ? morning.texture : night.texture;
      if (scene.environment !== env) scene.environment = env;
      scene.environmentIntensity = k > 0.4 ? 0.2 + 0.8 * k : 1 - k;
    },
    /** Keep the moon's shadow map centred just ahead of the hero, snapped to texels to stop shimmer. */
    aim(x: number, z: number) {
      const texel = 38 / moon.shadow.mapSize.x;
      shadowAt.set(Math.round(x / texel) * texel, 0, Math.round(z / texel) * texel);
      moon.target.position.copy(shadowAt);
      moon.position.copy(shadowAt).addScaledVector(LIGHT_DIR, 48);
    },
  };
}
export type World = ReturnType<typeof makeWorld>;
