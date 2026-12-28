import * as ENGINE from '@gnsx/genesys.js';
import * as T from 'three';
import { makeWatch } from './art/sentry.js';
import { makeValley } from './art/valley.js';
import { makeSmith, makeThief } from './art/actors.js';
import { Heist, clamp, field } from './heist.js';
import { Interface } from './interface.js';

function createRaid() {
  const valley = makeValley(),
    hero = makeSmith(),
    thief = makeThief();
  const camera = new T.PerspectiveCamera(55, 1, 0.08, 240);
  const root = valley.root;
  root.add(hero.root, thief.root, camera);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1.99, 2.3),
    new T.MeshBasicMaterial({
      map: valley.haze,
      color: 0x040610,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.y = 0.64;
  const pursuerShadow = shadow.clone();
  root.add(shadow, pursuerShadow);
  const h = new Heist();
  const watch = makeWatch(root, valley.haze);
  let run = 0,
    lower = 0;
  let t = 0;
  function draw(dt: number) {
    if (!h.paused) t += dt;
    hero.root.position.set(h.x, h.y, h.z);
    hero.root.rotation.y = h.face;
    shadow.position.set(h.x, 0.018, h.z);
    hero.animate(t, h.ended ? 0 : h.speed, h.gait, h.sneak, h.y, h.picking ? 0.87 : Math.sin(h.touch * 5.9));
    watch(h, t);
    run += ((h.ended ? 0 : clamp((h.speed - field.walk) / 3.87, 0, 1)) - run) * (1 - Math.exp(-dt * 6));
    lower += (Number(h.sneak) - lower) * (1 - Math.exp(-dt * 8));
    const fov = 55 + run * 6 - lower * 3;
    if (Math.abs(camera.fov - fov) > 0.02) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const carrying = h.phase === 'escape' || h.phase === 'safe';
    thief.root.visible = carrying || (h.ended && !h.detected);
    pursuerShadow.visible = thief.root.visible;
    pursuerShadow.position.set(h.thiefX, 0.016, h.thiefZ);
    shadow.scale.x = 1 + h.y * 0.78;
    thief.root.position.set(h.thiefX, h.phase === 'safe' || h.phase === 'won' ? 1.28 : 0.03, h.thiefZ);
    thief.root.rotation.set(
      0,
      Math.atan2(h.x - h.thiefX, h.z - h.thiefZ),
      h.phase === 'safe' || h.phase === 'won' ? 1.45 : 0,
    );
    thief.animate(t, h.phase === 'escape' && h.thiefDelay <= 0 ? field.chase : 0);
    const core = valley.core;
    if (carrying) core.position.set(h.x - 0.33 * Math.sin(h.face), 1.18 + h.y, h.z - 0.33 * Math.cos(h.face));
    else if (h.phase === 'won') core.position.set(field.homeX, 1.48, field.homeZ);
    else core.position.set(0, 1.98 + 0.12 * Math.sin(2.3 * t), field.altar);
    core.scale.setScalar(carrying ? 0.64 : 1);
    valley.animate(t, thief.root.visible, h.pulling);
    const reveal = h.phase === 'escape' && h.thiefDelay > field.grace;
    const rear = h.phase === 'escape' && (h.rearView || reveal);
    const yaw = rear ? 0 : h.yaw;
    const zoom = reveal ? 7.1 : rear ? 5.4 : h.phase === 'escape' ? 4.8 : 3.65;
    const vx = Math.sin(yaw),
      vz = -Math.cos(yaw);
    let arm = zoom;
    if (vx > 0) arm = Math.min(arm, (h.x + 3.78) / vx);
    if (vz > 0) arm = Math.min(arm, (h.z + 33.05) / vz);
    arm = clamp(arm, 1.1, zoom);
    const close = h.phase === 'approach' ? clamp((field.altar + 8 - h.z) / 6, 0, 1) : 0;
    const focus = 1.49 + h.y * 0.55 - 0.19 * lower + 0.021 * run * Math.sin(h.gait * 2 * Math.PI);
    const pitch = h.phase === 'ready' ? 0.003 : reveal ? -0.072 : rear ? 0.08 : h.pitch - close * 0.062;
    camera.position.set(
      h.x + (h.phase === 'ready' ? -1.18 : rear ? 0.85 : (0.59 + close * 0.44) * Math.cos(yaw)) - vx * arm,
      focus + arm * Math.tan(rear ? 0.08 : h.pitch),
      h.z + (rear ? 0 : 0.59 * Math.sin(yaw)) - vz * arm,
    );
    camera.rotation.set(-pitch, -yaw, 0.005 * run * Math.sin(h.gait * Math.PI), 'YXZ');
    camera.updateMatrixWorld();
  }
  draw(0);
  return { root, camera, h, draw };
}

@ENGINE.GameClass()
export class NightRaid extends ENGINE.ThreeObjectNode {
  private level?: ReturnType<typeof createRaid>;
  private hud?: Interface;
  private release?: () => void;
  protected override buildObject(): T.Object3D {
    this.level = createRaid();
    return this.level.root;
  }
  public advance(delta: number, world: ENGINE.World) {
    const level = this.level;
    if (!level || !world.gameContainer) return;
    const { h, camera } = level;
    if (!this.hud) {
      world.pushViewTargetCamera(camera);
      this.release = () => world.removeViewTargetCamera(camera);
      this.hud = new Interface(world.gameContainer, h);
    }
    const ui = this.hud;
    const input = ui.input();
    let remaining = Math.min(0.1, delta);
    while (remaining > 0) {
      const d = Math.min(remaining, 1 / 60);
      const cue = h.step(d, input);
      if (cue) ui.sound(cue);
      input.jump = false;
      input.use = false;
      remaining -= d;
    }
    level.draw(Math.min(0.1, delta));
    ui.paint();
  }
  protected override disposeObject() {
    this.release?.();
    this.release = undefined;
    this.hud?.dispose();
    this.hud = undefined;
    this.level = undefined;
  }
}
