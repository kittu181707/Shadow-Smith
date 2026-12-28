import * as ENGINE from '@gnsx/genesys.js';
import { NightRaid } from './night-raid.js';

/** Single-player input and camera belong to the active diorama. */
@ENGINE.GameClass()
export class ShadowSmithMode extends ENGINE.GameMode {
  public override initialize(options?: ENGINE.GameModeOptions): void {
    super.initialize({
      ...options,
      playerControllerFactory: async () => ENGINE.DefaultPlayerController.create({ noPointerLock: true }),
    });
  }
  public override tickPrePhysics(dt: number): void {
    super.tickPrePhysics(dt);
    if (!this.isPlaying()) return;
    const world = this.getWorld();
    if (!world?.gameContainer) return;
    for (const scene of world.getNodes(NightRaid)) scene.advance(dt, world);
  }
}
export function main(
  container: HTMLElement,
  options?: Partial<ENGINE.BaseGameLoopOptions>,
): ENGINE.IGameLoop {
  return new ENGINE.BaseGameLoop(container, { ...options, defaultGameModeClass: ShadowSmithMode });
}
