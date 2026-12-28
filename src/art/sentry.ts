import * as T from 'three';
import { makeThief } from './actors.js';
import { seed } from './wilds.js';
import { field, clamp, type Heist } from '../heist.js';

export function makeWatch(root: T.Group, haze: T.Texture) {
  const guard = makeThief(),
    body = guard.root;
  body.scale.setScalar(1.025);
  root.add(body);
  const lamp = new T.PointLight(0xffad51, 10, 5);
  lamp.position.set(0.46, 1.23, 0.41);
  body.add(lamp);
  const lens = new T.Mesh(
    new T.CylinderGeometry(0.078, 0.078, 0.22, 8),
    new T.MeshBasicMaterial({ color: 0xffdc9c }),
  );
  lamp.add(lens);
  const light = new T.Sprite(
    new T.SpriteMaterial({
      map: haze,
      color: 0xff903d,
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  light.scale.setScalar(1.45);
  lamp.add(light);
  const brass = new T.MeshStandardMaterial({
    color: 0xffb542,
    emissive: 0xf18a22,
    emissiveIntensity: 0.76,
    roughness: 0.25,
    metalness: 0.71,
  });
  const key = new T.Group();
  body.add(key);
  key.position.set(-0.17, 1, -0.22);
  const hoop = new T.Mesh(new T.TorusGeometry(0.06, 0.014, 6, 14), brass);
  const stem = new T.Mesh(new T.BoxGeometry(0.03, 0.18, 0.03), brass);
  stem.position.y = -0.14;
  const teeth = new T.Mesh(new T.BoxGeometry(0.077, 0.049, 0.036), brass);
  teeth.position.set(0.03, -0.21, 0);
  key.add(hoop, stem, teeth);
  const coin = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 0.014, 12), brass);
  root.add(coin);
  const wedge = new T.BufferGeometry(),
    p: number[] = [],
    c: number[] = [];
  for (let j = 0; j < 48; j++) {
    p.push(0, 0, 0);
    c.push(0.92, 0.61, 0.2);
    for (const u of [j, j + 1]) {
      const a = (u / 48 - 0.5) * 1.296;
      p.push(9 * Math.sin(a), 0, 9 * Math.cos(a));
      c.push(0.43, 0.18, 0.042);
    }
  }
  wedge.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  wedge.setAttribute('color', new T.Float32BufferAttribute(c, 3));
  const cone = new T.Mesh(
    wedge,
    new T.MeshBasicMaterial({
      side: T.DoubleSide,
      transparent: true,
      vertexColors: true,
      opacity: 0.19,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  const shadow = new T.Mesh(
    new T.PlaneGeometry(2, 1.75),
    new T.MeshBasicMaterial({
      map: haze,
      transparent: true,
      depthWrite: false,
      color: 0x060911,
      opacity: 0.95,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  root.add(cone, shadow);
  const r = seed(357);
  const rain = new T.BufferGeometry(),
    drops = new Float32Array(460 * 6);
  const origins = Float32Array.from({ length: 460 * 3 }, () => r());
  rain.setAttribute('position', new T.BufferAttribute(drops, 3));
  const streaks = new T.LineSegments(
    rain,
    new T.LineBasicMaterial({ color: 0xa9cee7, transparent: true, opacity: 0.16, depthWrite: false }),
  );
  streaks.frustumCulled = false;
  root.add(streaks);
  const start = new T.Vector3();
  let lastLure = 0;
  return (h: Heist, t: number) => {
    if (h.lure > lastLure) start.set(h.x, 1.34, h.z);
    lastLure = h.lure;
    const u = clamp((10.5 - h.lure) / 0.44, 0, 1);
    coin.visible = u < 1;
    coin.position.lerpVectors(start, new T.Vector3(2.47, 1.13, h.guardZ), u);
    coin.position.y += 1.74 * Math.sin(Math.PI * u);
    coin.rotation.z = u * 18;
    const alarm = h.phase === 'escape' || h.phase === 'safe' || h.phase === 'won';
    const collapse = alarm ? clamp((field.grace + 0.88 - h.thiefDelay) * 2.5, 0, 1) : 0;
    body.position.set(h.guardX + collapse * 0.23, 0.005 + collapse * 0.22, h.guardZ);
    body.rotation.set(collapse * 1.49, h.guardYaw, 0, 'YXZ');
    guard.animate(t, alarm ? 0 : h.guardSpeed);
    key.visible = !h.hasKey;
    key.rotation.set(0, t * 1.5, 0.14 * Math.sin(t * 3));
    lamp.intensity = alarm ? 0 : 9 + h.exposure * 7;
    light.visible = lens.visible = !alarm;
    cone.visible = !alarm && h.phase === 'approach';
    cone.position.set(h.guardX, 0.024, h.guardZ);
    cone.rotation.y = h.guardYaw;
    shadow.position.set(h.guardX, 0.019, h.guardZ);
    // Clip each ray against the parapets, even when looking sideways at a coin.
    const vertices = wedge.attributes.position;
    for (let j = 0; j < 48; j++) {
      for (let k = 0; k < 2; k++) {
        const a = ((j + k) / 48 - 0.5) * 1.296;
        const lateral = Math.sin(a + h.guardYaw);
        const edge = (lateral > 0 ? 2.29 : -2.29) - h.guardX;
        const d = Math.min(9, Math.abs(lateral) < 0.001 ? 9 : edge / lateral);
        vertices.setXYZ(j * 3 + k + 1, d * Math.sin(a), 0, d * Math.cos(a));
      }
    }
    vertices.needsUpdate = true;
    cone.material.opacity = 0.27 + h.exposure * 0.31;
    for (let i = 0; i < 460; i++) {
      const j = i * 6,
        ix = i * 3;
      const y = 10 - ((origins[ix + 1] * 10 + t * (7 + 3 * origins[ix])) % 10);
      const x = origins[ix] * 23 - 11.5 - y * 0.12,
        z = origins[ix + 2] * 52 - 36;
      drops[j] = x;
      drops[j + 1] = y;
      drops[j + 2] = z;
      drops[j + 3] = x + 0.017;
      drops[j + 4] = y - 0.135;
      drops[j + 5] = z + 0.009;
    }
    rain.attributes.position.needsUpdate = true;
  };
}
