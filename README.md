# The Shadow Smith

Five sacred temples. Five stolen elements. One sword to break a curse.

A third-person heist adventure that runs in the browser. The Hollow King has taken every shadow in the valley and your little sister will not wake. Steal five elements from their guardians, defend them at home, forge the Dawnblade and cut the curse. A first play takes about 15 to 25 minutes.

![Sneaking up on the sentry](docs/bridge.jpg)

| | |
| --- | --- |
| ![The Iron Knight asleep on his throne](docs/throne.jpg) | ![Sunlight in the Weeping Mountain](docs/gallium.jpg) |
| ![The captured shadows gather at the anvil](docs/forge.jpg) | ![The Hollow King](docs/king.jpg) |

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # rules, plus a bot that finishes the whole campaign
npm run build    # static site in dist/, ready for any web host
```

`dist/` uses relative paths, so it works from a domain root, a sub-folder or a zip upload. The download is about 11 MB, and the game starts once it has loaded.

## Play

| Control | Action |
| --- | --- |
| WASD | Move. The camera swings round behind you |
| Mouse or left and right arrows | Turn the camera |
| Shift, Space | Sprint, jump |
| C | Sneak. Brace against wind. Pour under gates |
| E | Interact, steal, fire a trap |
| Click or J | Swing |
| F | Throw a coin or a flare |
| Q | Look back while fleeing |
| Esc or P, M | Pause, mute |

Gamepads and touch screens work too.

**The night.** Each temple is a robbery, an escape and a defence. What endangers you there protects you at home: iron draws iron, so the magnet that nearly kills you becomes your first trap. Trapped demons are caught, never killed. While you are out, the bell on your pack may ring, and you choose whether to run home or trust your traps.

**Tonight's raid.** One temple with one twist, the same for everyone on a given date. Best times and streaks are kept on your device.

## How it is made

- [`src/sim`](src/sim): every rule, with no rendering. It steps at a fixed 1/120 s, so all screens play the same night.
- [`src/art`](src/art): the valley, temples, creatures and effects. `cast.ts` drives every humanoid skeleton from one gait, and simulates capes.
- [`src/render`](src/render): lighting, height fog, wet-ground reflections, ambient occlusion, bloom and the film grade. Quality adapts to the machine.
- [`src/ui`](src/ui): interface, input, sound and saves.
- [`src/story.ts`](src/story.ts): all story text and every camera shot.
- [`tools`](tools): how the character files were converted and compressed.

### Sandbox Studio

`src/game.ts` and `src/night-raid.ts` mount the same game inside a Genesys project. Copy `src` and `assets` into a fresh Studio project, add `three` and one **Night Raid** component at the world root, then press Play. The web build is the tested one. The Studio adapter has only been type-checked against Genesys 21.0.1.

## Credits

Characters are adapted from work by mohsenmousavi2313, DJMaesen, DM-913, LasquetiSpice, zcxsad1, 3dhdscan, Boooooop, Loïc Norgeot and Model Thomas, used under CC BY 4.0. The sister is built on the CC0 MakeHuman base mesh. Links and changes are listed in [docs/credits.md](docs/credits.md) and in the game's Credits menu. Materials are [CC0 from Poly Haven](docs/materials.md).
