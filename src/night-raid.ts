import * as ENGINE from '@gnsx/genesys.js';
import * as T from 'three';
import { setResolver } from './assets.js';
import { boot } from './app.js';

// Literal paths keep Studio's packager aware of every file the game loads.
const FILES = [
  '@project/assets/textures/night/leather.webp', '@project/assets/textures/night/leather-n.webp',
  '@project/assets/textures/night/rock.webp', '@project/assets/textures/night/rock-n.webp',
  '@project/assets/textures/night/wall.webp', '@project/assets/textures/night/wall-n.webp',
  '@project/assets/textures/night/cloth.webp', '@project/assets/textures/night/cloth-n.webp',
  '@project/assets/textures/night/roof.webp', '@project/assets/textures/night/roof-n.webp',
  '@project/assets/textures/night/wood.webp', '@project/assets/textures/night/wood-n.webp',
  '@project/assets/textures/night/iron.webp', '@project/assets/textures/night/iron-n.webp',
  '@project/assets/textures/night/path.webp', '@project/assets/textures/night/path-n.webp',
  '@project/assets/textures/night/bark.webp', '@project/assets/textures/night/bark-n.webp',
  '@project/assets/textures/night/soil.webp', '@project/assets/textures/night/soil-n.webp',
  '@project/assets/textures/night/cliff.webp', '@project/assets/textures/night/cliff-n.webp',
  '@project/assets/models/smith.glb',
  '@project/assets/models/knight.glb',
  '@project/assets/models/king.glb',
  '@project/assets/models/mercury.glb',
  '@project/assets/models/sentry.glb',
  '@project/assets/models/dragon.glb',
  '@project/assets/models/imp.glb',
  '@project/assets/models/stag.glb',
  '@project/assets/models/queen.glb',
  '@project/assets/models/wings.glb',
  '@project/assets/models/sister.glb',
  '@project/assets/models/ram.glb',
  '@project/assets/models/skulls.glb',
  '@project/assets/audio/iron/pine.mp3', '@project/assets/audio/iron/fire.mp3', '@project/assets/audio/iron/pins.mp3',
  '@project/assets/audio/iron/boots.mp3', '@project/assets/audio/iron/cloth.mp3',
];

/** Runs the whole game inside a Sandbox Studio project, on its own canvas above the engine view. */
@ENGINE.GameClass()
export class NightRaid extends ENGINE.ThreeObjectNode {
  private game?: { dispose(): void };
  protected override buildObject(): T.Object3D {
    return new T.Group();
  }
  public advance(_delta: number, world: ENGINE.World) {
    if (this.game || !world.gameContainer) return;
    setResolver((path) => ENGINE.resolveAssetPathsInText(FILES.find((f) => f.endsWith(path)) ?? path));
    this.game = boot(world.gameContainer);
  }
  protected override disposeObject() {
    this.game?.dispose();
    this.game = undefined;
  }
}
