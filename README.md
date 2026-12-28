# Shadow Smith

**Checkpoint 03 · The Iron Heist**
A solo, third-person heist in The Sandbox Studio. An eclipse has put your sister to sleep. You need five stolen elements to forge the Dawnblade. Tonight you go after iron.

![Sneaking behind the sentry on the bridge](docs/lift.png)

Boot placement follows distance traveled, with distinct walk, crouch, sprint and air poses. Rain, wet stone and the guard’s lantern frame the approach. Wear headphones for the footsteps, cloth, coin, lock and forge. Five sound recordings generated with Sound are mixed in the game using Web Audio. The terrain, armour and buildings use [locally packaged CC0 materials](docs/materials.md).

## Play the checkpoint

Use **Play** in Studio, then **Begin heist**. At the bridge press F to throw a coin over the right parapet. Hold C and move along the middle of the bridge, passing behind the distracted sentry. Press E within reach to lift his key. Stay low until you clear him. On the far side, use E at the seal, then press E each time the moving needle enters the highlighted band. Three mistakes or a full alert meter ends the run. When the guardian wakes, the camera turns you toward home. Sprint across the bridge and stop by the magnet. Wait until the thief enters its field, trigger the magnet and take the core to the blue socket by the forge. Listen for the three knocks.

| Control | Action |
| --- | --- |
| WASD / mouse | Move relative to the camera / look around. Drag if pointer lock is unavailable. |
| Shift / Space | Sprint / jump |
| F / C | Throw a coin near the bridge / hold to sneak |
| E | Lift the key, open the seal, set a pin, trigger the magnet or bank the core when prompted |
| Q | Hold to look back during the escape |
| P / M | Pause or resume / toggle effects |
| Enter | Start, resume or retry on a menu |

| At the altar | Looking back during the escape |
| --- | --- |
| ![Setting the iron seal](docs/altar.png) | ![The pursuer on the bridge](docs/chase.png) |

[See the end of this checkpoint](docs/finish.png). All captures are from the running Studio build in Edge. Its performance overlay is visible.

## Set up a second Studio workspace

The public branch contains the original TypeScript, code models, licensed textures, tests and screenshots. Each collaborator supplies the Studio starter and SDK locally. The existing local Shadow-Smith project is already configured.

1. In Sandbox Studio, create a fresh **3rd Person Movement** project with the default scene. This checkpoint was built with Genesys 21.0.1, Node 24.24.0 and pnpm. Open this repository in a separate folder.
2. Copy this repository’s `src`, `assets/textures/night`, `assets/audio/iron` and `test` folders into the fresh project, merging the directories and replacing the starter `src/game.ts`. Keep Studio's other generated files. Run `pnpm build` at the project root, then reopen the project in Studio to register the game classes.
3. In the default scene add one **Night Raid** component as a world root, name it **Nightfall** and set its position to **(0, 8, 0)**. Keep its rotation zero and scale one. Leave the default game mode override empty. Set Directional Light intensity to **1.1**, Sky brightness to **0.2** and Sky environment map intensity to **0.22**. Add a single **Fog** node in exponential mode with colour `#6483a1` and density **0.016**. Save. The custom node generates the valley, forge and actors.
4. Press **Play**. For browser testing from that project run `pnpm dev --hot-reload` and use its local address. Run `pnpm test` for the simulation tests.

## Scope

This is a short desktop review build with one element, one pursuer and one trap. The first successful heist takes around half a minute on the direct route. This checkpoint resets on retry. The remaining temples, full story, final fight, leaderboard and mobile controls are future work.

### Code map

- [Heist rules and movement](src/heist.ts) and [tests](test/heist.test.ts)
- [Studio game mode](src/game.ts) and [camera and scene component](src/night-raid.ts)
- [Sound mix](src/foley.ts) and [sentry](src/art/sentry.ts)
- [Models and valley](src/art) and [interface, input and effects](src/interface.ts)
