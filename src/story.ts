import type { CutId } from './sim/saga.js';
import { ANVIL, BED, DOOR, toWorld } from './sim/layout.js';

type V = [number, number, number];
export type Shot = { until: number; from: V; to: V; look: V; look2?: V; fov?: number; text?: string; speaker?: string; title?: string; sub?: string };

export const TITLES: [string, string, string][] = [
  ['I', 'The Forgotten Forge', 'Temple of Iron'],
  ['II', 'The Whispering Hills', 'Temple of Helium'],
  ['III', 'The Temple of Thunder', 'Temple of Copper'],
  ['IV', 'The Weeping Mountain', 'Temple of Gallium'],
  ['V', 'The Temple of Eternal Night', 'Temple of Neon'],
];
const RESTORED = [
  'The forge draws breath. Father’s old machines begin to turn.',
  'The windmill wakes. Lanterns climb into the dark above the cottage.',
  'Copper lamps come on, one by one, around the village square.',
  'Silver runs through the forge like water finding its way home.',
  'The inscription burns through the dust. It has been the shape of a sword all along.',
];
const BEATS: [string, string][] = [
  ['Three knocks at the door.', 'Nobody there. Only something small, running, with a red ribbon in its hair.'],
  ['Three knocks again.', 'It takes an apple. Only ever the one.'],
  ['It is back, and tonight it steals nothing.', 'It sits beside your sister’s bed until the bell stops ringing.'],
  ['Knock. Knock. Knock.', 'Your sister used to knock three times, whenever she came home from playing.'],
  ['The rune light shows it plainly.', 'It is her shadow. All of them are somebody’s shadow. That is why you never hurt them.'],
];

export function shots(id: CutId, chapter: number): Shot[] {
  const c = chapter;
  const w = (u: number, y: number, d: number): V => {
    const [x, z] = toWorld(c, u, d);
    return [x, y, z];
  };
  switch (id) {
    case 'intro':
      return [
        { until: 5, from: [0.9, 1.45, 5.5], to: [0.35, 1.4, 5.1], look: [-3.3, 1, 5.3], fov: 44, text: 'Every evening your little sister sat by the forge and watched you work.' },
        { until: 9.2, from: [-2.35, 1.2, 4.55], to: [-2.6, 1.18, 4.6], look: [-4.35, 1.02, 4.7], fov: 30, speaker: 'Your sister', text: '“When will you make a sword that can cut a shadow?”  You laughed. Every time.' },
        { until: 14.2, from: [3.4, 3.2, 9], to: [2.6, 3.5, 7.6], look: [0, 4.6, -14], look2: [6, 9, -40], fov: 46, text: 'Until the evening the village bells rang by themselves.' },
        { until: 19.4, from: [-0.9, 1.1, -7.5], to: [-0.6, 0.95, -9.4], look: [0.8, 6.4, -30], look2: [1, 7.6, -30], fov: 50, text: 'The Hollow King rose from under the forest and took every shadow in the valley.' },
        { until: 23.8, from: [1.6, 0.75, 3.4], to: [2.4, 0.85, 1.6], look: [0.4, 0.6, -4], fov: 48, text: 'He made them his little demons, and sent them out to steal.' },
        { until: 28, from: [-3.3, 1.75, 4.6], to: [-3.7, 1.5, 4.1], look: [BED[0], 0.62, BED[1]], fov: 36, text: 'Without a shadow, a person falls asleep and does not wake. Even her.' },
        { until: 33, from: [1.8, 2.6, 6.4], to: [0.59, 1.74, 12.6], look: [0, 5, -30], look2: [0.59, 1.2, -30], fov: 54, text: 'One blade can cut the curse, forged from five stolen elements. So you will steal them back.' },
      ];
    case 'arrive':
      return [{ until: 9, from: w(-5, 8.5, 21), to: w(-2.4, 5.4, 25), look: w(0, 8.6, 50), look2: w(0, 6, 50), fov: 50, title: TITLES[c][1], sub: TITLES[c][0] + '   ·   ' + TITLES[c][2] }];
    case 'restore':
      return [{ until: 9, from: [5.6, 4.6, 8.4], to: [2.2, 3.4, 9.6], look: [-4.6, 2.4, 1.2], fov: 48, text: RESTORED[c] }];
    case 'beat': {
      const [dx, dz] = DOOR;
      const door: Shot[] = [
        { until: 5, from: [-3.6, 1.3, 7.9], to: [-4, 1.2, 7.5], look: [dx, 0.8, dz], fov: 38, text: BEATS[c][0] },
        { until: 9, from: [-1.4, 1, 7.4], to: [-0.6, 1.1, 7.8], look: [-5, 0.55, 5.6], look2: [-3, 0.5, 8.6], fov: 42, text: BEATS[c][1] },
      ];
      const bed: Shot[] = [
        { until: 4.4, from: [-1.8, 1.7, 5], to: [-2.5, 1.4, 4.6], look: [BED[0], 0.7, BED[1]], fov: 40, text: BEATS[c][0] },
        { until: 9, from: [-3.4, 1.05, 4.1], to: [-3.6, 1, 3.9], look: [-4.8, 0.7, 2.7], fov: 34, text: BEATS[c][1] },
      ];
      return c === 2 || c === 4 ? bed : door;
    }
    case 'forged':
      return [
        { until: 5, from: [ANVIL[0] + 2.3, 1.9, ANVIL[1] + 2.3], to: [ANVIL[0] + 1.7, 1.6, ANVIL[1] + 1.9], look: [ANVIL[0], 1.2, ANVIL[1]], fov: 40, text: 'Iron for the blade. Helium for its weight. Copper for its lightning. Gallium for its will. Neon, to see by.' },
        { until: 9, from: [ANVIL[0] + 1.5, 1.05, ANVIL[1] + 1.6], to: [ANVIL[0] + 1.15, 1.05, ANVIL[1] + 1.35], look: [ANVIL[0] - 0.35, 0.92, ANVIL[1]], fov: 38, text: 'The little shadow comes to the anvil, and ties its ribbon to the hilt.' },
        { until: 12, from: [ANVIL[0] + 1.1, 0.75, ANVIL[1] + 2], to: [ANVIL[0] + 1.25, 0.9, ANVIL[1] + 2.5], look: [ANVIL[0] - 0.4, 1.75, ANVIL[1] - 0.7], fov: 44, title: 'The Dawnblade', sub: 'The only sword that can cut a shadow' },
      ];
    case 'king':
      return [
        { until: 3.4, from: [2.2, 1, 4.2], to: [1.8, 1.1, 2.6], look: [0, 3.4, -18], look2: [0, 4.4, -18], fov: 48, text: 'He has come for the sword himself.' },
        { until: 7, from: [-1.1, 1.05, -9.6], to: [-0.8, 1.35, -8], look: [0, 3.1, -17], fov: 52, title: 'The Hollow King', sub: 'Every form he wears is one you have already robbed' },
      ];
    case 'dawn':
      return [
        { until: 4.6, from: [3.2, 1.6, 6.8], to: [2.8, 2.2, 7.6], look: [0, 2.6, 0], fov: 50 },
        { until: 10, from: [3.2, 5.2, 11.4], to: [1.6, 7.8, 14], look: [0, 6, -14], look2: [3, 10, -40], fov: 54, text: 'The stolen shadows go home.' },
        { until: 16, from: [-1.5, 10.5, 21], to: [-4, 9, 19], look: [2, 6, -20], look2: [6, 9, -40], fov: 54, text: 'The moon slips away. For the first time in all this night, the sun rises.' },
        { until: 21, from: [-2.6, 1.7, 4.9], to: [-3, 1.5, 4.6], look: [BED[0], 0.6, BED[1]], fov: 38, text: 'Her bed is empty.' },
        { until: 25, from: [-5.9, 1.62, 5.5], to: [-5.75, 1.6, 5.3], look: [-4.1, 1.52, 4], fov: 32, text: 'Knock.   Knock.   Knock.' },
        { until: 29, from: [-5.05, 1.2, 4.95], to: [-5.3, 1.16, 4.9], look: [DOOR[0], 0.98, DOOR[1]], fov: 29, speaker: 'Your sister', text: '“Did you finally make it?”' },
        { until: 32, from: [-7.3, 1.5, 5.6], to: [-7.2, 1.5, 5.5], look: [-5.75, 1.54, 5.78], fov: 34, text: '“I did.”' },
        { until: 38, from: [-4.6, 1.9, 5], to: [-4.15, 2.3, 4.9], look: [DOOR[0] - 0.1, 0.45, DOOR[1] + 0.45], fov: 38, text: 'She looks down at her shadow. It waves at you.   She has not moved.' },
      ];
    default:
      return [];
  }
}
