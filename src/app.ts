import * as T from 'three';
import { progress } from './assets.js';
import { Governor, Pipeline, TIERS } from './render/pipeline.js';
import { HUB, rng } from './sim/layout.js';
import { IDLE, NAMES, Saga } from './sim/saga.js';
import { Stage } from './stage.js';
import { Hud, make } from './ui/hud.js';
import { Controls } from './ui/input.js';
import { clock, load, store, streak, today, type Run } from './ui/save.js';
import { Sound } from './ui/sound.js';
import { TITLES } from './story.js';
import { CREDITS } from './art/credits.js';

const MODS = [
  ['Blood moon', 'Everything that hunts you is a little faster.'],
  ['Empty pockets', 'No coins and no flares tonight.'],
  ['Thick weather', 'Fog has come down over the whole valley.'],
  ['Restless locks', 'Tumblers turn faster than they should.'],
];

function firstTier() {
  const cores = navigator.hardwareConcurrency || 4;
  const phone = matchMedia('(pointer: coarse)').matches;
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    gpu = String(gl?.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    /* unknown machine: start in the middle and let the governor decide */
  }
  if (/swiftshader|llvmpipe|basic render/i.test(gpu)) return 0;
  if (/RTX|Radeon (RX|Pro)|GTX 1[06]|Apple M\d/i.test(gpu)) return 3;
  if (phone) return cores >= 8 ? 1 : 0;
  if (/Intel/i.test(gpu)) return 1;
  return cores >= 8 ? 2 : 1;
}

export function boot(container: HTMLElement) {
  const ends = new AbortController(),
    { signal } = ends;
  const save = load();
  const hud = new Hud(container);
  const saga = new Saga();
  const sound = new Sound();
  const set = save.settings;
  let pipe: Pipeline;
  try {
    pipe = new Pipeline(hud.view);
  } catch {
    hud.load.innerHTML = '<h1>The Shadow Smith</h1><p>This browser could not start WebGL 2.<br>Turn on hardware acceleration, or try Chrome, Edge or Firefox.</p>';
    return { dispose: () => hud.root.remove(), saga };
  }
  const guess = firstTier();
  const gov = new Governor(set.quality >= 0 ? set.quality : guess);
  gov.auto = set.quality < 0;
  const stage = new Stage(pipe);
  const controls = new Controls(hud.root, saga, set, signal);
  let menu: 'title' | 'pause' | 'won' | 'options' | 'keys' | 'records' | 'credits' | undefined = 'title';
  let saved = -1;
  let warm = 0,
    ready = false;

  // Portrait of home, shown while the bell rings.
  const insetTarget = new T.WebGLRenderTarget(256, 144, { samples: 0 });
  const insetCam = new T.PerspectiveCamera(46, 16 / 9, 0.3, 90);
  insetCam.position.set(4.6, 3.6, 7.6);
  insetCam.lookAt(-3.4, 1, 0.6);
  const insetScene = new T.Scene();
  const insetFlat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  insetScene.add(
    new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms: { t: { value: insetTarget.texture } },
        vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: 'varying vec2 v;uniform sampler2D t;void main(){vec3 c=texture2D(t,v).rgb*3.2;c=c/(1.+c);c=pow(c,vec3(1./2.2));float g=1.-.5*length(v-.5);gl_FragColor=vec4(c*vec3(1.08,.96,.88)*g,1.);}',
        depthTest: false,
      }),
    ),
  );
  let insetTick = 0;
  function portrait() {
    const r = pipe.renderer;
    if (insetTick++ % 5 === 0) {
      const auto = r.shadowMap.autoUpdate;
      r.shadowMap.autoUpdate = false;
      r.setRenderTarget(insetTarget);
      r.render(stage.world.scene, insetCam);
      r.shadowMap.autoUpdate = auto;
    }
    const box = hud.bell.getBoundingClientRect(),
      full = hud.root.getBoundingClientRect();
    r.setRenderTarget(null);
    r.setViewport(box.left - full.left, full.bottom - box.bottom, box.width, box.height);
    r.setScissor(box.left - full.left, full.bottom - box.bottom, box.width, box.height);
    r.setScissorTest(true);
    r.render(insetScene, insetFlat);
    r.setScissorTest(false);
    r.setViewport(0, 0, full.width, full.height);
  }

  function quality() {
    const tier = TIERS[gov.level];
    pipe.setTier(tier, gov.scale);
    stage.world.lights.limit(tier.lights);
    stage.world.forest.density(tier.foliage);
    const moon = stage.world.moon;
    if (moon.shadow.mapSize.x !== tier.shadow) {
      moon.shadow.mapSize.setScalar(tier.shadow);
      moon.shadow.map?.dispose();
      moon.shadow.map = null;
    }
  }
  function resize() {
    const w = hud.root.clientWidth || innerWidth,
      h = hud.root.clientHeight || innerHeight;
    pipe.resize(w, h);
    stage.camera.aspect = w / h;
    stage.camera.updateProjectionMatrix();
    for (const m of [stage.world.home.flies]) m.uniforms.uH.value = pipe.renderer.domElement.height * 0.9;
    for (const m of stage.world.spores) m.uniforms.uH.value = pipe.renderer.domElement.height * 0.9;
  }
  const options = () => {
    sound.volume = set.sound;
    sound.music = set.music;
    hud.showKeys = set.keys;
    stage.reduceMotion = set.calm || matchMedia('(prefers-reduced-motion: reduce)').matches;
  };

  // --- Menus --------------------------------------------------------------------------------------
  const p = hud.panel;
  const button = (label: string, act: () => void, alt = false) => {
    const b = document.createElement('button');
    b.className = 'go' + (alt ? ' alt' : '');
    b.textContent = label;
    b.addEventListener('click', act);
    return b;
  };
  const say = (tag: keyof HTMLElementTagNameMap, cls: string, words: string) => {
    const e = make(tag, cls, p);
    e.textContent = words;
    return e;
  };
  const row = (...b: HTMLElement[]) => {
    const r = make('div', 'ss-row', p);
    r.append(...b);
    b[0]?.focus({ preventScroll: true });
  };
  function show(which: typeof menu) {
    menu = which;
    controls.setActive(!which);
    p.hidden = !which;
    p.replaceChildren();
    if (!which) return;
    controls.unlock();
    const back = () => show(saga.mode === 'title' ? 'title' : saga.mode === 'won' ? 'won' : 'pause');
    if (which === 'title') {
      const day = today(),
        done = save.daily[day],
        run = streak(save.daily, day);
      say('p', 'kick', 'Five sacred temples   ·   Five stolen elements');
      say('h1', '', 'The Shadow Smith').style.maxWidth = '6em';
      say('p', 'copy', 'The Hollow King has taken every shadow in the valley, and your sister will not wake. One sword can cut the curse. Steal what it is made of. Keep it. Forge it.');
      const b: HTMLElement[] = [];
      if (save.chapter > 0) {
        b.push(button('Continue   ·   ' + (save.chapter < 5 ? NAMES[save.chapter] : 'The forge'), () => begin(save.chapter, save.clock)));
        b.push(button('New night', () => begin(0, 0), true));
      } else b.push(button('Begin   →', () => begin(0, 0)));
      b.push(button(done === undefined ? 'Tonight’s raid' : 'Tonight’s raid   ·   ' + clock(done), daily, true));
      b.push(button('Records', () => show('records'), true), button('Settings', () => show('options'), true), button('Controls', () => show('keys'), true), button('Credits', () => show('credits'), true));
      row(...b);
      if (run) say('p', 'copy', run + (run === 1 ? ' night' : ' nights') + ' in a row').style.marginTop = '1.2em';
    } else if (which === 'pause') {
      say('p', 'kick', TITLES[Math.min(4, saga.chapter)][0] + '   ·   ' + TITLES[Math.min(4, saga.chapter)][1]);
      say('h1', '', 'Paused');
      row(button('Resume   →', resume), button('Settings', () => show('options'), true), button('Controls', () => show('keys'), true), button('Quit to title', quit, true));
    } else if (which === 'won') won();
    else if (which === 'records') {
      say('p', 'kick', 'Your finest nights');
      say('h1', '', 'Records');
      board(save.runs);
      const days = Object.entries(save.daily).sort((a, b) => Number(b[0]) - Number(a[0])).slice(0, 7);
      if (days.length) {
        say('p', 'kick', 'Nightly raids');
        table(['Night', 'Time'], days.map(([d, t]) => [new Date(Number(d) * 86400000).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric' }), clock(t)]));
      }
      row(button('Back', back));
    } else if (which === 'options') {
      say('h1', '', 'Settings');
      const box = make('div', 'ss-opts', p);
      const field = (label: string, el: HTMLInputElement | HTMLSelectElement, on: () => void) => {
        const l = make('label', '', box);
        l.textContent = label;
        l.htmlFor = el.id = 'ss-' + label.toLowerCase().replace(/\W+/g, '-');
        el.addEventListener('input', () => {
          on();
          options();
          store(save);
        });
        box.append(el);
      };
      const q = document.createElement('select');
      ['Automatic', ...TIERS.map((t) => t.name)].forEach((n, i) => q.add(new Option(n, String(i - 1))));
      q.value = String(set.quality);
      field('Graphics', q, () => {
        set.quality = Number(q.value);
        gov.auto = set.quality < 0;
        gov.level = gov.auto ? guess : set.quality;
        gov.scale = 1;
        quality();
      });
      const range = (label: string, min: number, max: number, get: number, on: (v: number) => void) => {
        const r = document.createElement('input');
        Object.assign(r, { type: 'range', min: String(min), max: String(max), step: '0.05' });
        r.value = String(get);
        field(label, r, () => on(Number(r.value)));
      };
      range('Look speed', 0.3, 2.5, set.sensitivity, (v) => (set.sensitivity = v));
      range('Sound', 0, 1, set.sound, (v) => (set.sound = v));
      range('Music', 0, 1, set.music, (v) => (set.music = v));
      const check = (label: string, get: boolean, on: (v: boolean) => void) => {
        const c = document.createElement('input');
        c.type = 'checkbox';
        c.checked = get;
        c.style.justifySelf = 'start';
        field(label, c, () => on(c.checked));
      };
      check('Invert look', set.invert, (v) => (set.invert = v));
      check('Camera follows you', set.follow, (v) => (set.follow = v));
      check('Show keys on screen', set.keys, (v) => (set.keys = v));
      check('Calm camera', set.calm, (v) => (set.calm = v));
      row(button('Back', back));
    } else if (which === 'credits') {
      say('h1', '', 'Credits');
      say('p', 'copy', 'Shadow Smith by kittu181707 and vivekyarra');
      const licenceLink = make('a', '', p);
      licenceLink.href = 'https://creativecommons.org/licenses/by/4.0/';
      licenceLink.target = '_blank';
      licenceLink.rel = 'noopener';
      licenceLink.textContent = 'Creative Commons Attribution 4.0';
      licenceLink.style.color = 'inherit';
      const l = make('ul', 'ss-keys ss-credits', p);
      for (const [what, who, licence, link] of CREDITS) {
        const li = make('li', '', l);
        const a = make('a', '', li);
        a.href = link;
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = who;
        li.append('   ' + what + '   ·   ' + licence + ', adapted');
      }
      row(button('Back', back));
    } else if (which === 'keys') {
      say('h1', '', 'Controls');
      const l = make('ul', 'ss-keys', p);
      for (const [k, v] of [
        ['W A S D', 'Move'], ['Mouse, ← →', 'Turn the camera'], ['Shift', 'Sprint'], ['C', 'Sneak, brace, or pour'], ['Space', 'Jump'], ['E', 'Interact, steal, fire a trap'],
        ['Click / J', 'Swing the hammer'], ['F', 'Throw a coin or your glow'], ['Q', 'Look back while fleeing'], ['Esc / P', 'Pause'], ['M', 'Mute'], ['H', 'Show or hide the key list'], ['Gamepad', 'Fully supported'],
      ]) {
        const li = make('li', '', l);
        make('b', '', li).textContent = k;
        li.append(v);
      }
      row(button('Back', back));
    }
  }
  function table(head: string[], rows: string[][], me = -1) {
    const t = make('table', 'ss-board', p);
    const h = make('tr', '', t);
    head.forEach((v) => (make('th', '', h).textContent = v));
    rows.forEach((r, i) => {
      const tr = make('tr', i === me ? 'me' : '', t);
      r.forEach((v) => (make('td', '', tr).textContent = v));
    });
  }
  function board(runs: Run[], me = -1) {
    if (!runs.length) {
      say('p', 'copy', 'No finished nights yet.');
      return;
    }
    table(['', 'Time', 'Shadows', 'Flawless', 'Stolen back', 'Night'], runs.map((r, i) => [String(i + 1), clock(r.time), String(r.captures), r.flawless + ' / 5', String(r.steals), r.date]), me);
  }
  let place = -1;
  function record() {
    if (saga.daily >= 0) {
      const old = save.daily[saga.daily];
      if (old === undefined || saga.clock < old) save.daily[saga.daily] = saga.clock;
    } else {
      const run: Run = { time: saga.clock, captures: saga.stats.captures, flawless: saga.stats.flawless, steals: saga.stats.steals, date: new Date().toLocaleDateString() };
      save.runs = [...save.runs, run].sort((a, b) => a.time - b.time).slice(0, 10);
      place = save.runs.indexOf(run);
      save.finished = true;
      save.chapter = 0;
      save.clock = 0;
    }
    store(save);
  }
  function won() {
    if (saga.daily >= 0) {
      const best = save.daily[saga.daily];
      say('p', 'kick', 'Tonight’s raid   ·   ' + MODS[saga.mod][0]);
      say('h1', '', NAMES[saga.chapter] + ' secured');
      say('p', 'copy', `Home in ${clock(saga.clock)}. ${saga.clock <= best ? 'Your best tonight.' : 'Your best tonight is ' + clock(best) + '.'} ${saga.stats.falls ? '' : 'You were never caught.'} A new raid waits tomorrow.`);
      const share = button('Copy result', () => {
        const n = streak(save.daily, saga.daily);
        const words = `The Shadow Smith · Tonight’s raid\n${NAMES[saga.chapter]} · ${MODS[saga.mod][0]} · ${clock(best)}${saga.stats.falls ? '' : ' · uncaught'}\n${n} ${n === 1 ? 'night' : 'nights'} in a row`;
        void navigator.clipboard?.writeText(words).then(
          () => (share.textContent = 'Copied'),
          () => (share.textContent = 'Copying is blocked here'),
        );
      }, true);
      row(button('Raid again', daily), share, button('Title', quit, true));
      return;
    }
    say('p', 'kick', 'The curse is cut');
    say('h1', '', 'Morning');
    say('p', 'copy', `You finished the night in ${clock(saga.clock)}, set ${saga.stats.captures} shadows free and pulled off ${saga.stats.flawless} of 5 heists without a slip.`);
    board(save.runs.slice(0, 5), place);
    row(button('Another night', () => begin(0, 0)), button('Tonight’s raid', daily, true), button('Title', quit, true));
  }
  function begin(chapter: number, at: number) {
    // Practice runs differ; the clock carries over when you continue.
    saga.begin(chapter, 1 + Math.floor(Math.random() * 1e6));
    saga.clock = at;
    saved = chapter;
    play();
  }
  function daily() {
    saga.beginDaily(today());
    play();
  }
  function play() {
    sound.start();
    saga.paused = false;
    show(undefined);
    controls.lock();
  }
  function resume() {
    saga.paused = false;
    show(undefined);
    controls.lock();
  }
  function pause() {
    if (saga.mode === 'title' || saga.mode === 'won') return;
    saga.paused = true;
    show('pause');
  }
  function quit() {
    Object.assign(saga, new Saga());
    show('title');
  }
  controls.onMenu = () => {
    if (!menu) pause();
    else if (menu === 'pause') resume();
    else if (menu !== 'title' && menu !== 'won') show(saga.mode === 'title' ? 'title' : saga.mode === 'won' ? 'won' : 'pause');
  };
  hud.skip.addEventListener('click', () => saga.skip());
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.repeat) sound.muted = !sound.muted;
    if (e.code === 'KeyH' && !e.repeat) {
      hud.showKeys = set.keys = !set.keys;
      store(save);
    }
    if (saga.mode === 'cut' && !menu && !e.repeat && ['Space', 'Enter', 'KeyE'].includes(e.code)) saga.skip();
  }, { signal });
  // Leaving pointer lock with Escape swallows the key press, so treat it as a pause.
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && !menu && saga.mode === 'play' && !controls.touch) pause();
  }, { signal });
  addEventListener('blur', pause, { signal });
  document.addEventListener('visibilitychange', () => {
    sound.suspend(document.hidden);
    if (document.hidden) pause();
  }, { signal });
  const watch = new ResizeObserver(resize);
  watch.observe(hud.root);
  hud.view.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    pause();
  });

  // --- Loop ---------------------------------------------------------------------------------------
  let before = performance.now(),
    raf = 0,
    stopped = false,
    rest = 0;
  function frame(now: number) {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    const ms = now - before;
    before = now;
    tick(Math.min(0.1, ms / 1000));
    if (warm > 40 && !document.hidden && gov.frame(ms)) {
      quality();
      resize();
    }
  }
  function tick(dt: number) {
    // Sounds are fetched later, on the first click. That must never bring the loading screen back.
    const loading = warm < 3;
    if (loading) {
      hud.progress(Math.min(0.96, progress() * 0.96));
      // Nothing to see behind the loading screen, so leave the machine free to decode.
      if (!(ready ||= progress() >= 1)) return;
      warm++;
    } else if (warm++ === 3) hud.progress(1);
    // Fixed 1/120 steps: the same night on every screen.
    if (!menu && !saga.paused) {
      const i = controls.read(dt);
      rest = Math.min(0.1, rest + dt);
      let first = true;
      while (rest >= 1 / 120) {
        saga.step(1 / 120, first ? i : { ...i, use: false, jump: false, coin: false, strike: false });
        first = false;
        rest -= 1 / 120;
      }
      if (first) {
        // No step fitted into this frame: keep the button presses for the next one.
        for (const k of ['use', 'jump', 'coin', 'strike'] as const) held[k] ||= i[k];
      }
    }
    for (const c of saga.cues.splice(0)) {
      sound.cue(c);
      stage.handle(c, saga);
    }
    if (saga.daily < 0 && saga.mode === 'play') {
      const at = saga.stage === 'forge' ? 5 : saga.stage === 'road' ? saga.chapter : -1;
      if (at > saved) {
        saved = at;
        save.chapter = at;
        save.clock = saga.clock;
        store(save);
      }
    }
    if (saga.mode === 'won' && !menu) {
      record();
      show('won');
    }
    stage.world.fog.density = (0.0165 - 0.0095 * stage.dawn) * (saga.mod === 2 && saga.daily >= 0 ? 1.9 : 1);
    stage.draw(saga, dt);
    sound.update(saga, dt, !!menu);
    const inset = pipe.tier.contact > 0 && gov.level >= 2;
    hud.paint(saga, controls.touch, !!menu, inset);
    if (inset && !hud.bell.hidden && !menu && saga.mode === 'play' && Math.hypot(saga.x, saga.z) > HUB) portrait();
  }
  const held = { use: false, jump: false, coin: false, strike: false };
  const read = controls.read.bind(controls);
  controls.read = (dt) => {
    const i = read(dt);
    for (const k of ['use', 'jump', 'coin', 'strike'] as const) {
      i[k] ||= held[k];
      held[k] = false;
    }
    return i;
  };
  options();
  quality();
  resize();
  show('title');
  if (!new URLSearchParams(location.search).has('test')) raf = requestAnimationFrame(frame);
  return {
    saga, stage, hud, pipe, gov, tick, show, controls, loaded: progress,
    freeze() {
      stopped = true;
      cancelAnimationFrame(raf);
    },
    dispose() {
      stopped = true;
      cancelAnimationFrame(raf);
      ends.abort();
      watch.disconnect();
      controls.unlock();
      sound.dispose();
      pipe.dispose();
      hud.root.remove();
    },
  };
}
export { IDLE, rng };
