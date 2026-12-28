// Turns source models into small web assets: metal-rough materials, 1K WebP maps, meshopt geometry.
// Usage: node tools/pack-models.mjs <folder of source .glb files> [name ...]
// Needs: npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, metalRough, meshopt, prune, resample, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, statSync } from 'node:fs';

export const MODELS = {
  // name: [source id, keep animations, triangle ratio, texture edge]
  smith: ['60e84691', [], 1, 1024],
  knight: ['9d912e0f', [], 1, 1024],
  king: ['4e61da8b', [], 1, 1024],
  mercury: ['98a655cb', [], 1, 512],
  sentry: ['b7bba7ed', [], 0.7, 1024],
  dragon: ['eca98cf6', ['Flying'], 0.8, 1024],
  imp: ['4cb82518', [], 1, 1024],
  stag: ['2205809f', [], 1, 1024],
  queen: ['113c6242', [], 0.62, 1024],
  ram: ['2803d969', [], 0.42, 1024],
  skulls: ['2938b823', [], 1, 512, ['25_wolf', '09_cougar', '15_caribou', '24_bear', '33_deer']],
  wings: ['917b4019', [], 0.8, 1024],
};
const [src, ...only] = process.argv.slice(2);
const out = new URL('../assets/models/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
for (const [name, [id, clips, ratio, edge, pick]] of Object.entries(MODELS)) {
  if (only.length && !only.includes(name)) continue;
  const doc = await io.read(`${src}/${id}.glb`);
  for (const a of doc.getRoot().listAnimations()) if (!clips.includes(a.getName())) a.dispose();
  if (pick)
    for (const n of doc.getRoot().listNodes()) {
      if (!n.getMesh()) continue;
      const k = pick.findIndex((p) => n.getName().startsWith(p));
      if (k < 0) n.dispose();
      else n.setName('skull_' + k);
    }
  // Whole bodies are often exported as "transparent", which draws eyeballs over eyelids.
  for (const m of doc.getRoot().listMaterials()) if (m.getAlphaMode() === 'BLEND') m.setAlphaMode('MASK').setAlphaCutoff(0.42);
  const steps = [metalRough(), dedup(), prune({ keepAttributes: false }), resample({ tolerance: 0.001 }), weld()];
  if (!doc.getRoot().listSkins().length && !pick) steps.splice(3, 0, flatten(), join());
  if (ratio < 1) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.002 }));
  steps.push(prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [edge, edge], quality: 80 }), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  await doc.transform(...steps);
  await io.write(out + name + '.glb', doc);
  const tri = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  console.log(name.padEnd(9), (statSync(out + name + '.glb').size / 1024).toFixed(0) + ' KB', tri + ' tris');
}
