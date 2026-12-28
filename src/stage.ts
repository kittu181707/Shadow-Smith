import * as T from 'three';
import { makeBlade, makeImp, makeKing, makeSister, makeSmith, type Imp } from './art/creatures.js';
import { CORE_COLOR, makeCore } from './art/home.js';
import { canvasMap } from './art/land.js';
import { makeScenery } from './art/scenery.js';
import { surface, weather } from './art/surfaces.js';
import { makeWorld } from './art/world.js';
import type { Pipeline } from './render/pipeline.js';
import { ANVIL, BEARING, BED, DOOR, HOUSE, HUB, MILL, SOCKETS, TRAPS, clamp, lerp, pushHouse, rng, siteAt, toLocal, toWorld, wrap } from './sim/layout.js';
import { CUT_TIME, PACE, type Raider, type Saga } from './sim/saga.js';
import { Helium, Iron, Neon } from './sim/temples.js';
import { shots } from './story.js';

const smooth = (t: number) => t * t * (3 - 2 * t);
const UP = Math.PI / 2;

/** Everything you see: turns the state of the saga into actors, light and camera. */
export class Stage {
  readonly camera = new T.PerspectiveCamera(55, 1, 0.08, 260);
  readonly world: ReturnType<typeof makeWorld>;
  private scenery: ReturnType<typeof makeScenery>;
  private hero = makeSmith();
  private blade = makeBlade();
  private cores: ReturnType<typeof makeCore>[];
  private coreLamp;
  private imps = new Map<number, Imp>();
  private spare: Imp[][] = [[], [], [], [], []];
  private ribbon = makeImp(4, true);
  private sister = makeSister();
  private king = makeKing();
  private crowd: Imp[];
  private blobs: T.InstancedMesh;
  private heroLamp;
  private bed = new T.Group();
  private wisps: T.Points;
  private sparks: { p: T.Points; v: Float32Array; life: Float32Array; next: number };
  private herShadow = new T.Group();
  private herArm: T.Mesh;
  private jarImps: Imp[];
  private time = 0;
  private run = 0;
  private low = 0;
  private shake = 0;
  private pos = new T.Vector3();
  private look = new T.Vector3();
  private eye = new T.Vector3(0, 2, 12);
  private aim = new T.Vector3();
  private swept = 0;
  private lastMode = '';
  private silver: T.MeshStandardMaterial;
  private skins = new Map<T.Mesh, T.Material>();
  private poured = false;
  private kingLift = 0;
  dawn = 0;
  reduceMotion = false;

  constructor(readonly pipe: Pipeline) {
    this.world = makeWorld(pipe.renderer);
    const { scene, lights, haze } = this.world;
    this.scenery = makeScenery(this.world);
    scene.add(this.hero.root);
    // The blade replaces the hammer in the same hand once it is forged.
    this.blade.root.position.set(0, -0.075, 0.05);
    this.blade.root.rotation.x = -UP;
    this.hero.hand.add(this.blade.root);
    this.silver = new T.MeshStandardMaterial({ color: 0xe4edfa, metalness: 1, roughness: 0.06, side: T.DoubleSide, envMapIntensity: 1.7 });
    this.cores = CORE_COLOR.map((_, i) => {
      const c = makeCore(i, haze);
      scene.add(c.root);
      return c;
    });
    this.coreLamp = lights.add(0, 0, 0, 0xffffff, 0, 7);
    this.heroLamp = lights.add(0, 0, 0, 0xffc58a, 0, 6.5);
    scene.add(this.ribbon.root, this.sister.root, this.king.root);
    this.crowd = Array.from({ length: 9 }, (_, i) => {
      const m = makeImp(i % 5);
      m.root.visible = false;
      scene.add(m.root);
      return m;
    });
    this.jarImps = this.world.home.jars.map((_, i) => {
      const m = makeImp(i % 5);
      m.root.scale.setScalar(0.36);
      scene.add(m.root);
      return m;
    });
    // Contact shadows for every body.
    this.blobs = new T.InstancedMesh(
      new T.PlaneGeometry(1, 1).rotateX(-UP),
      new T.MeshBasicMaterial({ map: haze, color: 0x05070d, transparent: true, opacity: 0.85, depthWrite: false }),
      24,
    );
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = 1;
    scene.add(this.blobs);
    this.buildBed();
    const r = rng(9);
    // Freed shadows streaming home at the end.
    const n = 900,
      p = new Float32Array(n * 3),
      s = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) s[i] = r();
    const wg = new T.BufferGeometry();
    wg.setAttribute('position', new T.BufferAttribute(p, 3));
    wg.setAttribute('seed', new T.BufferAttribute(s, 3));
    this.wisps = new T.Points(
      wg,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { k: { value: 0 }, uTime: weather.time, uH: { value: 800 } },
        vertexShader: `attribute vec3 seed; uniform float k,uTime,uH; varying float vA; void main(){
          float t=clamp(k*1.5-seed.x*.5,0.,1.); float a=seed.y*6.283; float d=mix(1.,14.+seed.z*42.,t);
          vec3 p=vec3(sin(a+t*1.4)*d,2.4+sin(t*3.14)*(6.+seed.z*8.)+sin(uTime*3.+seed.x*30.)*.3,cos(a+t*1.4)*d);
          vec4 v=viewMatrix*vec4(p,1.); vA=smoothstep(0.,.06,t)*smoothstep(1.,.85,t); gl_PointSize=clamp(uH*.28/-v.z,2.,40.); gl_Position=projectionMatrix*v;}`,
        fragmentShader: 'precision mediump float; varying float vA; void main(){vec2 q=(gl_PointCoord-.5)*2.; float r=length(q*vec2(1.,1.3)); float a=smoothstep(1.,.35,r)*vA; float e=smoothstep(.16,.08,length(q-vec2(.25,-.2)))+smoothstep(.16,.08,length(q-vec2(-.25,-.2))); gl_FragColor=vec4(mix(vec3(.03,.025,.05),vec3(2.4,2.2,1.6),e),a*.85);}',
      }),
    );
    this.wisps.frustumCulled = this.wisps.visible = false;
    scene.add(this.wisps);
    const m = 220,
      sg = new T.BufferGeometry();
    sg.setAttribute('position', new T.BufferAttribute(new Float32Array(m * 3).fill(-99), 3));
    const sp = new T.Points(sg, new T.PointsMaterial({ color: new T.Color(5, 2.2, 0.7), size: 0.035, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    sp.frustumCulled = false;
    scene.add(sp);
    this.sparks = { p: sp, v: new Float32Array(m * 3), life: new Float32Array(m), next: 0 };
    // The last image: a shadow that waves by itself.
    const shape = canvasMap(128, 256, (c) => {
      c.fillStyle = 'white';
      c.beginPath();
      c.arc(64, 40, 25, 0, 7);
      c.fill();
      c.beginPath();
      c.moveTo(52, 60);
      c.lineTo(76, 60);
      c.lineTo(102, 210);
      c.lineTo(26, 210);
      c.fill();
      c.fillRect(46, 205, 11, 46);
      c.fillRect(70, 205, 11, 46);
      c.beginPath();
      c.moveTo(50, 70);
      c.lineTo(26, 140);
      c.lineTo(36, 143);
      c.lineTo(60, 84);
      c.fill();
    });
    const dark = new T.MeshBasicMaterial({ map: shape, color: 0x0b0810, transparent: true, opacity: 0.82, depthWrite: false });
    const flat = new T.Mesh(new T.PlaneGeometry(0.75, 1.5).translate(0, 0.72, 0), dark);
    this.herArm = new T.Mesh(new T.PlaneGeometry(0.07, 0.46).translate(0, 0.21, 0), new T.MeshBasicMaterial({ color: 0x0b0810, transparent: true, opacity: 0.82, depthWrite: false }));
    this.herArm.position.set(0.1, 1.06, 0.002);
    this.herShadow.add(flat, this.herArm);
    this.herShadow.rotation.x = -UP;
    this.herShadow.visible = false;
    scene.add(this.herShadow);
  }
  private buildBed() {
    const g = this.bed;
    g.position.set(BED[0], 0, BED[1]);
    g.rotation.y = HOUSE.yaw;
    const wood = surface('wood', 0xa88a6c, 1),
      cloth = surface('cloth', 0xffffff, 2);
    cloth.color.setRGB(0.6, 0.55, 0.47);
    const quilt = surface('cloth', 0xffffff, 3);
    quilt.color.setRGB(0.3, 0.07, 0.06);
    const add = (w: number, h: number, d: number, m: T.Material, x: number, y: number, z: number) => {
      const o = new T.Mesh(new T.BoxGeometry(w, h, d, 18, 4, 14), m);
      if (m !== wood) {
        const p = o.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
          // Round every edge, then let it sag and crease like bedding.
          const u = Math.abs(p.getX(i) / w) * 2,
            q = Math.abs(p.getZ(i) / d) * 2;
          const y = p.getY(i) / h + 0.5;
          const soft = 1 - Math.pow(Math.max(u, 0), 9) * 0.45 - Math.pow(q, 6) * 0.5;
          p.setY(i, (y * Math.max(0.12, soft) - 0.5) * h + (y > 0.4 ? 0.012 * Math.sin(p.getX(i) * 17 + p.getZ(i) * 9) + 0.007 * Math.sin(p.getZ(i) * 41 - p.getX(i) * 13) : 0));
        }
        o.geometry.computeVertexNormals();
      }
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      g.add(o);
    };
    for (const x of [-0.8, 0.8]) for (const z of [-0.36, 0.36]) add(0.09, x < 0 ? 0.95 : 0.6, 0.09, wood, x, x < 0 ? 0.47 : 0.3, z);
    add(1.66, 0.12, 0.78, wood, 0, 0.34, 0);
    add(0.05, 0.4, 0.7, wood, -0.8, 0.72, 0);
    add(1.56, 0.14, 0.72, cloth, 0, 0.46, 0);
    add(0.36, 0.11, 0.5, cloth, -0.58, 0.57, 0);
    add(1.12, 0.29, 0.86, quilt, 0.24, 0.645, 0);
    this.world.scene.add(g);
  }
  burst(x: number, y: number, z: number, count: number, power = 3) {
    const s = this.sparks,
      p = s.p.geometry.attributes.position as T.BufferAttribute;
    for (let i = 0; i < count; i++) {
      const k = (s.next = (s.next + 1) % s.life.length),
        a = Math.random() * 6.28,
        q = Math.random() * power;
      p.setXYZ(k, x, y, z);
      s.v.set([Math.cos(a) * q, 1 + Math.random() * power, Math.sin(a) * q], k * 3);
      s.life[k] = 0.4 + Math.random() * 0.7;
    }
  }
  kick(k: number) {
    if (!this.reduceMotion) this.shake = Math.min(0.6, this.shake + k);
  }
  handle(cue: string, g: Saga) {
    const { flash } = this.world.home;
    switch (cue) {
      case 'trap': {
        const i = g.victim.findIndex((v) => v);
        if (i >= 0) flash[i] = 1.4;
        this.kick(0.22);
        break;
      }
      case 'thunder':
        this.kick(0.3);
        break;
      case 'slam':
        this.kick(0.42);
        break;
      case 'roar':
        this.kick(0.35);
        break;
      case 'hurt':
        this.kick(0.22);
        break;
      case 'hammer':
        this.kick(0.12);
        this.burst(ANVIL[0], 0.95, ANVIL[1], 46, 3.4);
        break;
      case 'bonk':
      case 'capture':
        this.burst(g.x + Math.sin(g.face), 0.7, g.z + Math.cos(g.face), 14, 2);
        break;
      case 'strip':
        this.burst(g.king.x, 2.6, g.king.z, 70, 5);
        this.kick(0.4);
        break;
      case 'cut':
        this.burst(g.king.x, 2, g.king.z, 160, 7);
        this.kick(0.5);
        break;
      case 'sword':
        this.kick(0.08);
        break;
      default:
    }
  }

  draw(g: Saga, dt: number) {
    const paused = g.paused;
    const step = paused ? 0 : dt;
    this.time += step;
    const t = this.time;
    weather.time.value = t;
    const { world } = this;
    const cut = g.mode === 'cut' ? g.cut.id : undefined;
    const ct = g.cut.t;

    // Dawn runs on the ending's clock.
    const wantDawn = g.mode === 'won' && g.daily < 0 ? 1 : cut === 'dawn' ? smooth(clamp((ct - 7) / 8, 0, 1)) : 0;
    if (wantDawn !== this.dawn) {
      this.dawn = wantDawn;
      world.setDawn(wantDawn);
      world.rain.uniforms.uWet.value = 1 - wantDawn;
      weather.wet.value = 1 - 0.55 * wantDawn;
      world.mist.uniforms.uColor.value.set(0x35506f).lerp(new T.Color(0xd9a884), wantDawn);
      this.pipe.shaftColor.set(0x9dc4ff).lerp(new T.Color(0xffb060), wantDawn);
      this.pipe.shaftPower = 0.2 + 0.32 * wantDawn;
    }
    const late = g.stage === 'invasion' || g.stage === 'king' || g.stage === 'heart' || g.stage === 'sever' || cut === 'king' || (cut === 'intro' && ct > 14.2);
    world.sky.uCurse.value += ((late && this.dawn === 0 ? 1 : 0) - world.sky.uCurse.value) * Math.min(1, dt * 0.8);
    const storm = g.chapter === 2 && (g.stage === 'road' || g.stage === 'puzzle' || g.stage === 'escape') && g.mode !== 'cut';
    if (storm && Math.random() < dt * 0.12) world.sky.uFlash.value = 0.7;

    this.scenery.update(g, t, step, this.camera.position);
    this.heroPose(g, t, step);
    this.home(g, t, step);
    this.cast(g, t, step, cut, ct);
    this.shoot(g, dt, cut, ct);

    // Loose sparks
    const s = this.sparks,
      p = s.p.geometry.attributes.position as T.BufferAttribute;
    for (let i = 0; i < s.life.length; i++) {
      if (s.life[i] <= 0) continue;
      s.life[i] -= step;
      s.v[i * 3 + 1] -= 9 * step;
      if (s.life[i] <= 0) p.setY(i, -99);
      else {
        let y = p.getY(i) + s.v[i * 3 + 1] * step;
        if (y < 0.03) {
          y = 0.03;
          s.v[i * 3 + 1] *= -0.4;
        }
        p.setXYZ(i, p.getX(i) + s.v[i * 3] * step, y, p.getZ(i) + s.v[i * 3 + 2] * step);
      }
    }
    p.needsUpdate = true;

    world.lights.update(this.camera.position, cut ? this.look : this.hero.root.position, dt);
    const fx = cut ? this.look.x : g.x + Math.sin(g.yaw) * 5,
      fz = cut ? this.look.z : g.z - Math.cos(g.yaw) * 5;
    world.aim(clamp(fx, -60, 60), clamp(fz, -60, 60));
    world.sky.uTime.value = t;

    const grade = this.pipe.grade;
    grade.hurt += ((g.mode === 'down' ? 0.8 : g.safe > 0.5 && g.hp < 5 ? 0.5 : g.exposure * 0.3) - grade.hurt) * Math.min(1, dt * 6);
    const white = cut === 'dawn' && ct < 2.4 ? Math.max(0, 1 - ct / 2.4) : 0;
    grade.exposure = 1.12 + white * 9 - 0.16 * this.dawn;
    grade.saturation = 1.08 - (g.mode === 'down' ? 0.5 : 0);
    const edge = cut ? Math.max(1 - ct / 0.45, 1 - (CUT_TIME[cut] - ct) / 0.4, 0) : 0;
    grade.dark = Math.max(cut === 'wake' ? 0 : edge, g.mode === 'down' ? clamp(g.downTime * 0.5, 0, 0.45) : 0, 0);
    if (g.mode === 'title') grade.dark = 0;
    this.pipe.render(world.scene, this.camera);
  }

  private heroPose(g: Saga, t: number, dt: number) {
    const { hero } = this;
    const cut = g.mode === 'cut' ? g.cut.id : '';
    hero.root.visible = !(cut === 'intro' && g.cut.t > 9.2 && g.cut.t < 28);
    let { x, z, y, face, speed } = g;
    let reach = g.busy ? 0.87 : Math.sin(g.touch * 5.9);
    if (cut === 'intro') {
      [x, z] = g.cut.t < 9.3 ? [ANVIL[0] + 0.1, ANVIL[1] + 1.02] : [0, 9];
      face = g.cut.t < 9.3 ? Math.atan2(ANVIL[0] - x, ANVIL[1] - z) : Math.PI;
      if (g.cut.t < 5) reach = Math.max(0, Math.sin(t * 4.4));
      if (g.cut.t < 5 && Math.sin(t * 4.4) < -0.95 && Math.random() < 0.3) this.burst(ANVIL[0], 0.95, ANVIL[1], 8, 2);
    } else if (cut === 'forged') {
      [x, z] = [ANVIL[0] - 0.5, ANVIL[1] - 0.92];
      face = g.cut.t > 9 ? 0.75 : Math.atan2(ANVIL[0] - x, ANVIL[1] - z);
      reach = g.cut.t > 8.6 ? 1.6 * clamp((g.cut.t - 8.6) * 1.4, 0, 1) : 0.6;
    } else if (cut === 'dawn') {
      if (g.cut.t > 16) {
        // By her empty bed until the knocks, then face to face at the door.
        const met = g.cut.t > 25;
        [x, z] = met ? [DOOR[0] + 1.25, DOOR[1] + 1.43] : [-4.1, 4];
        face = met ? Math.atan2(DOOR[0] - x, DOOR[1] - z) : lerp(Math.atan2(BED[0] - x, BED[1] - z), Math.atan2(DOOR[0] - x, DOOR[1] - z), smooth(clamp((g.cut.t - 21.9) / 1.4, 0, 1)));
        reach = 0;
      }
      speed = 0;
    } else if (cut === 'beat' || cut === 'restore') {
      [x, z] = cut === 'beat' ? [4, 9] : [x, z];
    } else if (g.mode === 'title') {
      [x, z, face, speed] = [0, 9, Math.PI, 0];
    } else if (g.mode === 'won') {
      [x, z] = [DOOR[0] + 1.25, DOOR[1] + 1.43];
      face = Math.atan2(DOOR[0] - x, DOOR[1] - z);
    }
    const down = g.mode === 'down' ? clamp(g.downTime * 2.6, 0, 1) : 0;
    const float = g.stage === 'escape' && g.temple instanceof Helium && g.temple.light;
    hero.root.position.set(x, y + down * 0.16, z);
    hero.root.rotation.set(-down * 1.45 + (float ? 0.45 : 0), face, 0, 'YXZ');
    const swing = g.swing > 0 ? Math.sin((1 - g.swing / 0.46) * Math.PI) : 0;
    hero.rig.animate(t, g.mode === 'play' ? speed : 0, g.gait, g.sneak && !g.busy, float ? 0.6 : g.air ? Math.max(0.2, 0.5) : 0, reach + swing * 0.35);
    if (swing > 0) {
      const { spine, sides } = hero.rig,
        { arm, elbow } = sides[0];
      elbow.rotation.x -= 0.5 * Math.sin(Math.min(1, (1 - g.swing / 0.46) * 1.7) * Math.PI);
      const k = 1 - g.swing / 0.46;
      arm.rotation.x -= Math.sin(Math.min(1, k * 1.7) * Math.PI) * 2.3;
      spine.rotation.y += Math.sin(k * Math.PI * 2) * 0.5;
    }
    if (g.stumble > 0) hero.root.rotation.x += Math.sin(g.stumble * 9) * 0.25;
    // Gallium: the smith goes silver, then runs across the stones.
    const m = g.liquid;
    if (m > 0.05 !== this.poured) {
      this.poured = m > 0.05;
      for (const b of [...hero.body.meshes, ...hero.cloth]) {
        if (!this.skins.has(b)) this.skins.set(b, b.material as T.Material);
        b.material = this.poured ? this.silver : this.skins.get(b)!;
      }
    }
    hero.root.scale.set(1 + m * 0.75, 1 - m * 0.9, 1 + m * 0.75);
    hero.settle(t, 1.2 + speed * 1.5 + (float ? 5 : 0), float ? 3 : 0);
    this.blade.root.visible = g.hasBlade || (cut === 'dawn');
    hero.tool.visible = !this.blade.root.visible;
    // In the last temple you are the only light left.
    const alone = g.stage === 'escape' && g.temple instanceof Neon;
    const shine = alone ? (g.temple as Neon).decoy ? 0.15 : 1 : 0;
    this.heroLamp.position.set(x, y + 1.7, z);
    this.heroLamp.power += ((alone ? 24 * shine : 0.9) - this.heroLamp.power) * Math.min(1, dt * 6);
    this.heroLamp.color.set(alone ? 0xff7a50 : 0xffc58a);
  }
  private home(g: Saga, t: number, dt: number) {
    const h = this.world.home;
    const cut = g.mode === 'cut' ? g.cut.id : '';
    const past = cut === 'intro' && g.cut.t < 9.3;
    const nearTrap = g.stage === 'escape' ? g.chapter : -1;
    h.animate(t, Math.max(dt, 0.0001), {
      stored: g.stored,
      traps: g.traps,
      ready: nearTrap,
      cool: g.cool,
      restored: past ? 1 : g.mode === 'title' ? 0 : g.restored,
      victim: g.victim.map((v) => (v ? [v.x, v.y, v.z] : undefined)),
      dawn: this.dawn,
    });
    this.cores.forEach((c, i) => {
      c.animate(t);
      let on = true;
      let k = 1;
      const thief = g.raiders.find((r) => r.loot === i);
      const loose = g.loose.find((l) => l.core === i);
      if (cut === 'intro' || g.mode === 'title') on = false;
      else if (g.carrying === i) {
        c.root.position.set(g.x - 0.36 * Math.sin(g.face), 1.2 + g.y - g.liquid * 0.9, g.z - 0.36 * Math.cos(g.face));
        k = 0.62;
      } else if (g.hasBlade || cut === 'forged' || cut === 'dawn' || g.mode === 'won') on = g.daily >= 0;
      else if (thief) {
        c.root.position.set(thief.x, 1.12, thief.z);
        k = 0.62;
      } else if (loose) {
        c.root.position.set(loose.x, 0.4 + 0.08 * Math.sin(t * 5), loose.z);
        k = 0.7;
      } else if (g.stage === 'forge' && g.forge.beat >= 0) {
        // The five elements circle the anvil, sinking in one by one.
        const f = g.forge;
        on = i >= f.beat;
        const a = i * 1.257 + t * 0.5;
        const q = i === f.beat ? 0.55 + 0.45 * (1 - f.strike / 3) : 1;
        c.root.position.set(ANVIL[0] + Math.sin(a) * 1.05 * q, 1.55 + 0.1 * Math.sin(t * 2 + i), ANVIL[1] + Math.cos(a) * 1.05 * q);
        k = 0.5;
      } else if (g.stored[i]) c.root.position.set(SOCKETS[i][0], 1.46 + 0.05 * Math.sin(t * 2 + i), SOCKETS[i][1]);
      else if (g.lost[i]) c.root.position.set(8.6, 0.55, 10.2);
      else if (i === g.chapter && g.mode !== 'cut') on = this.untaken(g, i, c.root, t);
      else on = false;
      // A core right against the lens would fill the screen.
      c.root.visible = on && (g.carrying === i || c.root.position.distanceToSquared(this.camera.position) > 2.2);
      c.root.scale.setScalar(k);
    });
    const c = g.carrying >= 0 ? this.cores[g.carrying].root : g.stage === 'take' && this.cores[g.chapter].root.visible ? this.cores[g.chapter].root : undefined;
    this.coreLamp.power += ((c ? 13 : 0) - this.coreLamp.power) * Math.min(1, dt * 6);
    if (c) {
      this.coreLamp.position.copy(c.position);
      this.coreLamp.color.set(CORE_COLOR[g.carrying >= 0 ? g.carrying : g.chapter]);
    }
    const jarOn = g.traps[1];
    this.jarImps.forEach((m, i) => {
      m.root.visible = jarOn && g.stats.captures > i * 4 && this.dawn === 0 && !g.hasBlade;
      if (!m.root.visible) return;
      h.jars[i].getWorldPosition(m.root.position);
      m.root.position.y -= 0.15;
      m.root.rotation.y = t * 0.3 + i;
      m.animate(t + i, { sit: false, dangle: Math.sin(t * 0.5 + i) > 0.6 });
    });
  }
  /** Where a core waits before you have stolen it. */
  private untaken(g: Saga, i: number, o: T.Object3D, t: number) {
    const put = (u: number, y: number, d: number) => {
      const [x, z] = toWorld(i, u, d);
      o.position.set(x, y + 0.08 * Math.sin(t * 2.3), z);
    };
    const tp = g.temple;
    if (tp instanceof Iron) {
      if (g.stage !== 'take') return false;
      const k = clamp(tp.open * 1.2, 0, 1);
      put(0, lerp(1.9, 1.55, k), lerp(44.6, 43.4, k));
    } else if (i === 1) put(0.2, 11.7, 45);
    else if (i === 2) put(0, g.stage === 'take' ? 1.9 : 4.7, g.stage === 'take' ? 43.4 : 43.9);
    else if (i === 3) {
      if (g.stage !== 'take') return false;
      const s = (tp as unknown as { guard: { u: number; d: number } }).guard;
      put(s.u, 0.75, s.d);
    } else put(0, 1.75, 38.4);
    return true;
  }

  private cast(g: Saga, t: number, dt: number, cut: string | undefined, ct: number) {
    const { scene } = this.world;
    const mark: [number, number, number, number][] = [];
    if (this.hero.root.visible) mark.push([g.mode === 'title' ? 0 : this.hero.root.position.x, this.floorUnder(g), this.hero.root.position.z, 1.7 * (1 - clamp(g.y * 0.12, 0, 0.7))]);
    // Raiders
    const live = new Set<number>();
    for (const r of g.raiders) {
      live.add(r.id);
      let m = this.imps.get(r.id);
      if (!m) {
        m = this.spare[r.kind].pop() ?? makeImp(r.kind);
        m.root.visible = true;
        scene.add(m.root);
        this.imps.set(r.id, m);
      }
      this.poseRaider(m, r, t);
      mark.push([r.x, 0, r.z, 0.95]);
    }
    for (const [id, m] of this.imps)
      if (!live.has(id)) {
        m.root.visible = false;
        this.spare[m.kind].push(m);
        this.imps.delete(id);
      }

    // Sister
    const sis = this.sister;
    const bedside = [BED[0], BED[1]] as const;
    let herMode: 'asleep' | 'awake' = 'asleep';
    this.herShadow.visible = false;
    sis.root.visible = true;
    if (cut === 'intro' && ct < 9.3) {
      herMode = 'awake';
      sis.root.position.set(-4.35, 0, 4.7);
      sis.root.rotation.y = Math.atan2(ANVIL[0] + 4.35, ANVIL[1] + 0.8 - 4.7);
    } else if ((cut === 'dawn' && ct > 16) || (g.mode === 'won' && g.daily < 0)) {
      herMode = 'awake';
      sis.root.visible = ct > 25 || g.mode === 'won';
      sis.root.position.set(DOOR[0], 0, DOOR[1]);
      const hx = DOOR[0] + 1.25,
        hz = DOOR[1] + 1.43;
      sis.root.rotation.y = Math.atan2(hx - DOOR[0], hz - DOOR[1]);
      this.herShadow.visible = sis.root.visible && ct > 24.9;
      this.herShadow.position.set(DOOR[0], 0.03, DOOR[1]);
      this.herShadow.rotation.set(-UP, 0, 2.73);
      this.herArm.rotation.z = -0.9 + 0.45 * Math.sin(t * 7) * clamp(ct - 32.4, 0, 1);
    } else if (cut === 'dawn') sis.root.visible = ct < 16;
    if (herMode === 'asleep') {
      // Laid along the bed, head on the pillow.
      sis.root.position.set(bedside[0] - 0.02 * Math.cos(HOUSE.yaw), 0.455, bedside[1] + 0.02 * Math.sin(HOUSE.yaw));
      sis.root.rotation.y = HOUSE.yaw + UP;
    }
    sis.animate(t, herMode);
    if (herMode === 'asleep') sis.ribbon.visible = false;
    if (cut === 'dawn' && ct < 21) sis.ribbon.visible = false;

    this.ribbonBeat(g, t, dt, cut, ct);
    this.crowd.forEach((m) => (m.root.visible = false));
    if (cut === 'intro' && ct > 18.5 && ct < 24)
      this.crowd.forEach((m, i) => {
        const k = (ct - 18.8) * 3.4 - i * 0.9;
        m.root.visible = k > 0;
        m.root.position.set(-1.6 + (i % 3) * 1.1 + 0.2 * Math.sin(i * 7), 0, -11 + k);
        m.root.rotation.y = 0.12 * Math.sin(i * 5);
        m.animate(t + i, { run: 1, gait: k * 2 + i });
        mark.push([m.root.position.x, 0, m.root.position.z, 0.9]);
      });
    if (cut === 'forged')
      this.crowd.forEach((m, i) => {
        const a = 1.75 + i * 0.36;
        m.root.visible = ct > 2.5;
        const far = 2.35 + (i % 2) * 0.55;
        m.root.position.set(ANVIL[0] + Math.sin(a) * far, 0, ANVIL[1] + Math.cos(a) * far);
        m.root.rotation.y = a + Math.PI;
        m.animate(t + i * 0.7, { sit: i % 3 === 1 });
        mark.push([m.root.position.x, 0, m.root.position.z, 0.9]);
      });

    // The King
    const K = this.king,
      k = g.king;
    const rise = cut === 'intro' && ct > 14 && ct < 24;
    const inPlay = g.stage === 'king' || g.stage === 'heart' || g.stage === 'sever' || cut === 'king';
    K.root.visible = (rise || inPlay || (cut === 'dawn' && ct < 1.4)) && this.dawn === 0;
    if (K.root.visible) {
      if (rise) {
        const q = smooth(clamp((ct - 14.6) / 3.6, 0, 1));
        K.root.position.set(1, -9 + q * 9, -30);
        K.root.scale.setScalar(2.3);
        K.root.rotation.y = 0;
        K.form(5, true);
        K.animate(t, { speed: 0, gait: 0, raise: q > 0.9 ? 0.7 : 0, kneel: 0, lift: 0, open: 0.8 });
      } else {
        K.root.scale.setScalar(1);
        const walk = cut === 'king';
        const [ex, ez] = toWorld(0, 0, walk ? 24 - ct * 1.1 : 0);
        K.root.position.set(walk ? ex : k.x, 0, walk ? ez : k.z);
        K.root.rotation.y = walk ? 0 : k.yaw;
        K.form(Math.min(5, walk ? 0 : k.form), k.revealed);
        this.kingLift = k.lift;
        K.animate(t, { speed: walk ? 1.4 : k.speed, gait: walk ? ct * 0.6 : k.gait, raise: walk && ct > 4 ? 0.8 : k.raise, kneel: k.kneel, lift: this.kingLift, open: k.open * (1 - 0.7 * k.pull) });
        mark.push([K.root.position.x, 0, K.root.position.z, 4.2]);
      }
    }
    this.wisps.visible = cut === 'dawn' && ct > 0.6 && ct < 17;
    if (this.wisps.visible) (this.wisps.material as T.ShaderMaterial).uniforms.k.value = clamp((ct - 0.6) / 14, 0, 1);

    const m4 = new T.Matrix4();
    this.blobs.count = Math.min(24, mark.length);
    mark.slice(0, 24).forEach(([x, y, z, s], i) => this.blobs.setMatrixAt(i, m4.makeScale(s, 1, s).setPosition(x, y + 0.02, z)));
    this.blobs.instanceMatrix.needsUpdate = true;
  }
  private floorUnder(g: Saga) {
    const f = g.temple.floor?.(g) ?? 0;
    return f < -1 ? -20 : f;
  }
  private poseRaider(m: Imp, r: Raider, t: number) {
    m.root.position.set(r.x, r.y, r.z);
    m.root.rotation.set(0, r.yaw, 0);
    m.root.scale.setScalar(1);
    // Neon demons are nearly invisible until the fence lights them.
    if (r.state === 'down') {
      m.root.rotation.x = -Math.min(1.35, r.t * 6);
      m.root.position.y = 0.12;
    }
    if (r.state === 'caught') {
      if (r.trap < 0) {
        m.root.scale.setScalar(Math.max(0.02, 1.1 - r.t * 1.2));
        m.root.rotation.y = r.t * 14;
      } else if (r.trap === 0) {
        m.root.rotation.set(0, -BEARING[0] - UP, 1.2);
      } else if (r.trap === 1) m.root.scale.setScalar(Math.max(0.3, 1.1 - r.t * 0.8));
      else if (r.trap === 3) m.root.scale.set(1.1 + r.t * 0.4, Math.max(0.05, 1.1 - r.t * 0.7), 1.1 + r.t * 0.4);
      if (r.t > 2.2) m.root.scale.multiplyScalar(Math.max(0.01, (2.6 - r.t) / 0.4));
    }
    m.animate(t + r.id, {
      run: clamp(r.speed / 3, 0, 1),
      gait: r.gait,
      carry: r.loot >= 0,
      dangle: r.state === 'caught' || r.state === 'down',
      knock: r.state === 'grab' ? 1 : 0,
    });
  }
  /** The one with the ribbon. */
  private ribbonBeat(g: Saga, t: number, dt: number, cut: string | undefined, ct: number) {
    const m = this.ribbon,
      c = g.chapter;
    const at = (x: number, z: number, yaw: number) => {
      m.root.position.set(x, 0, z);
      m.root.rotation.y = yaw;
    };
    m.root.visible = false;
    if (cut === 'beat') {
      m.root.visible = true;
      if (c === 2 || c === 4) {
        at(BED[0] + 0.72, BED[1] + 0.5, Math.PI + 0.85 + (c === 4 ? 0.5 * Math.sin(t * 0.6) : 0));
        m.root.position.y = 0.05;
        m.animate(t, { sit: true });
      } else if (ct < 4.9) {
        const face = Math.atan2(HOUSE.x - DOOR[0], HOUSE.z - DOOR[1]) + 0.2;
        at(DOOR[0], DOOR[1], face);
        m.animate(t, { knock: ct > 2.9 && ct < 4.2 ? 1 : 0 });
      } else {
        const k = (ct - 4.9) * 2.6;
        at(DOOR[0] + k * 0.75, DOOR[1] + k * 0.6, 0.9);
        const stop = ct > 7.3 && c === 3;
        if (stop) at(DOOR[0] + 4.7, DOOR[1] + 3.7, 0.2);
        m.animate(t, { run: stop ? 0 : 1, gait: k * 2, carry: c === 1, wave: stop ? 1 : 0 });
      }
    } else if (cut === 'forged') {
      m.root.visible = ct > 3;
      const k = smooth(clamp((ct - 3.6) / 2, 0, 1));
      at(lerp(ANVIL[0] - 2.2, ANVIL[0] - 0.62, k), lerp(ANVIL[1] + 1.4, ANVIL[1] + 0.45, k), 1.9);
      m.animate(t, { run: k > 0 && k < 1 ? 0.7 : 0, gait: k * 6, knock: ct > 5.8 && ct < 8 ? 1 : 0 });
    } else if (g.mode === 'play' && (g.stage === 'raid' || g.stage === 'invasion')) {
      // It watches from the window during raids, and slips away if you come near.
      const r = g.ribbon;
      const near = Math.hypot(g.x - BED[0], g.z - BED[1]) < 3.4;
      r.t = clamp(r.t + dt * (near ? 1.5 : -0.4), 0, 2);
      m.root.visible = r.t < 1.6;
      at(BED[0] + 0.72 - r.t * 2.4, BED[1] + 0.5 + r.t * 2.4, near ? -0.8 : 0.9);
      m.animate(t, { sit: r.t === 0, run: near ? 1 : 0, gait: t * 4 });
    }
    void HUB;
  }

  // --- Camera -----------------------------------------------------------------------------------
  private shoot(g: Saga, dt: number, cut: string | undefined, ct: number) {
    const cam = this.camera;
    this.swept = Math.max(0, this.swept - dt);
    let fov = 55,
      roll = 0;
    if (cut && cut !== 'wake') {
      const list = shots(g.cut.id, g.chapter);
      let from = 0;
      const s = list.find((v) => {
        if (ct < v.until) return true;
        from = v.until;
        return false;
      }) ?? list[list.length - 1];
      const k = smooth(clamp((ct - from) / (Math.min(s.until, CUT_TIME[g.cut.id]) - from), 0, 1));
      this.eye.set(...s.from).lerp(this.pos.set(...s.to), k);
      this.look.set(...s.look);
      if (s.look2) this.look.lerp(this.pos.set(...s.look2), k);
      fov = s.fov ?? 50;
      this.lastMode = 'cut';
    } else if (g.mode === 'title') {
      const t = this.reduceMotion ? 0 : this.time;
      this.eye.set(-1.18 + 0.12 * Math.sin(t * 0.21), 1.72 + 0.05 * Math.sin(t * 0.33), 12.75);
      this.look.set(-1.12 + 0.16 * Math.sin(t * 0.17), 1.86, -8);
    } else if (g.mode === 'won') {
      const t = this.time * 0.06;
      this.eye.set(0.6 + 1.3 * Math.sin(t), 3.1 + 0.3 * Math.cos(t), 12.2);
      this.look.set(-1.6 + 0.4 * Math.sin(t), 2.7, -4);
      fov = 50;
    } else {
      const crane = g.temple instanceof Iron && g.temple.crane.on && g.stage === 'puzzle';
      const forging = g.stage === 'forge' && g.forge.beat >= 0;
      if (crane) {
        const c = (g.temple as Iron).crane;
        this.pos.set(...this.at3(g.chapter, c.u * 0.35, 7.9, 35.6));
        this.aim.set(...this.at3(g.chapter, c.u * 0.25, 0.9, 44));
        fov = 50;
        this.ease(dt, 4);
      } else if (forging) {
        this.pos.set(ANVIL[0] + 1.55, 1.75, ANVIL[1] - 1.75);
        this.aim.set(ANVIL[0] + 0.05, 0.98, ANVIL[1] + 0.05);
        fov = 44;
        this.ease(dt, 4);
      } else fov = this.follow(g, dt, cut === 'wake');
      if (g.speed > 4 && !this.reduceMotion) roll = 0.005 * this.run * Math.sin(g.gait * Math.PI);
      this.lastMode = 'play';
    }
    this.shake = Math.max(0, this.shake - dt * 1.4);
    const q = this.shake * this.shake * 0.5;
    cam.position.copy(this.eye);
    cam.position.x += (Math.random() - 0.5) * q;
    cam.position.y += (Math.random() - 0.5) * q;
    cam.up.set(Math.sin(roll), Math.cos(roll), 0);
    cam.lookAt(this.look);
    // Tall screens need a wider lens to keep the road in view.
    const wide = cam.aspect < 1 ? 1 + (1 - cam.aspect) * 0.5 : 1;
    const want = Math.min(88, fov * wide);
    if (Math.abs(cam.fov - want) > 0.02) {
      cam.fov = want;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }
  private at3(c: number, u: number, y: number, d: number): [number, number, number] {
    const [x, z] = toWorld(c, u, d);
    return [x, y, z];
  }
  private ease(dt: number, k: number) {
    const e = this.lastMode === 'cut' ? 1 : 1 - Math.exp(-dt * k);
    this.eye.lerp(this.pos, e);
    this.look.lerp(this.aim, e);
    this.swept = 0.7;
  }
  /** The over-the-shoulder camera from the first checkpoint, now aware of walls and heights. */
  private follow(g: Saga, dt: number, reveal: boolean) {
    this.run += ((g.mode !== 'play' ? 0 : clamp((g.speed - PACE.walk) / 3.87, 0, 1)) - this.run) * (1 - Math.exp(-dt * 6));
    this.low += (Number(g.sneak) - this.low) * (1 - Math.exp(-dt * 8));
    const run = this.run,
      low = this.low;
    const fleeing = g.stage === 'escape';
    const rear = (fleeing && g.rearView) || reveal;
    const base = g.yaw;
    const yaw = rear ? wrap(base + Math.PI) : base;
    const king = g.stage === 'king' || g.stage === 'heart' || g.stage === 'sever';
    const raid = g.stage === 'raid' || g.stage === 'invasion';
    const air = fleeing && g.temple instanceof Helium && g.temple.light;
    const zoom = reveal ? 7.1 : rear ? 5.4 : air ? 6.6 : king ? 6.2 : raid ? 5 : fleeing ? 4.8 : 3.65;
    const pitch = rear ? (reveal ? 0.16 : 0.08) : g.pitch + (king ? 0.07 : air ? 0.12 : 0);
    const vx = Math.sin(yaw),
      vz = -Math.cos(yaw);
    const focus = 1.49 + g.y - 0.19 * low - g.liquid * 0.8 + 0.021 * run * Math.sin(g.gait * 2 * Math.PI);
    const side = rear ? 0.85 : 0.59;
    const ox = g.x + side * Math.cos(yaw),
      oz = g.z + side * Math.sin(yaw);
    let arm = zoom;
    for (let a = 0.6; a <= zoom; a += 0.25) {
      const x = ox - vx * a,
        z = oz - vz * a;
      const [px, pz] = pushHouse(x, z, 0.35);
      if (px !== x || pz !== z) {
        arm = Math.max(1.1, a - 0.2);
        break;
      }
    }
    // Never let the lens sink into the temple front.
    {
      const site = siteAt(ox, oz);
      for (let a = 0.6; a <= arm; a += 0.25) {
        const [u, d] = toLocal(site, ox - vx * a, oz - vz * a);
        if (d > 47.4 && Math.abs(u) < 14) {
          arm = Math.max(1.1, a - 0.2);
          break;
        }
      }
    }
    const round: [number, number, number][] = [...TRAPS.map(([x, z]): [number, number, number] => [x, z, 1.1]), [MILL[0], MILL[1], 1.7]];
    for (const [u, d, r] of g.temple.solids?.(g) ?? []) if (r > 1.4) round.push([...toWorld(g.chapter, u, d), r * r * 0.8]);
    for (const [tx, tz, rr] of round) {
      const dx = ox - tx,
        dz = oz - tz,
        b = dx * -vx + dz * -vz,
        c = dx * dx + dz * dz - rr;
      const disc = b * b - c;
      if (disc > 0 && c > 0) {
        const hit = -b - Math.sqrt(disc);
        if (hit > 0.8 && hit < arm) arm = Math.max(1.1, hit);
      }
    }
    const y = Math.max(g.y > 0.5 ? 0.4 : 0.32, focus + arm * Math.tan(clamp(pitch, -0.12, 0.9)));
    this.pos.set(ox - vx * arm, y, oz - vz * arm);
    const lookPitch = reveal ? -0.02 : rear ? 0.05 : pitch;
    this.aim.set(this.pos.x + vx * 10 * Math.cos(lookPitch), this.pos.y - 10 * Math.sin(lookPitch), this.pos.z + vz * 10 * Math.cos(lookPitch));
    if (this.swept > 0 && this.lastMode === 'play') {
      const e = 1 - Math.exp(-dt * 9);
      this.eye.lerp(this.pos, e);
      this.look.lerp(this.aim, e);
    } else {
      this.eye.copy(this.pos);
      this.look.copy(this.aim);
    }
    return 55 + run * 6 - low * 3 + (air ? 5 : 0);
  }
}
