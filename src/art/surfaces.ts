import * as ENGINE from '@gnsx/genesys.js';
import * as T from 'three';

// Literal Studio paths keep both the editor storage provider and the web packager aware of every map.
const maps = {
  leather: ['@project/assets/textures/night/leather.jpg', '@project/assets/textures/night/leather-n.jpg'],
  rock: ['@project/assets/textures/night/rock.jpg', '@project/assets/textures/night/rock-n.jpg'],
  wall: ['@project/assets/textures/night/wall.jpg', '@project/assets/textures/night/wall-n.jpg'],
  cloth: ['@project/assets/textures/night/cloth.jpg', '@project/assets/textures/night/cloth-n.jpg'],
  roof: ['@project/assets/textures/night/roof.jpg', '@project/assets/textures/night/roof-n.jpg'],
  wood: ['@project/assets/textures/night/wood.jpg', '@project/assets/textures/night/wood-n.jpg'],
  iron: ['@project/assets/textures/night/iron.jpg', '@project/assets/textures/night/iron-n.jpg'],
  path: ['@project/assets/textures/night/path.jpg', '@project/assets/textures/night/path-n.jpg'],
  bark: ['@project/assets/textures/night/bark.jpg', '@project/assets/textures/night/bark-n.jpg'],
  soil: ['@project/assets/textures/night/soil.jpg', '@project/assets/textures/night/soil-n.jpg'],
  cliff: ['@project/assets/textures/night/cliff.jpg', '@project/assets/textures/night/cliff-n.jpg'],
};
const textures = new Map<string, T.Texture>();
function texture(path: string, normal: boolean, repeat: number) {
  const key = path + '@' + repeat;
  const old = textures.get(key);
  if (old) return old;
  const tex = new T.Texture();
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.setScalar(repeat);
  tex.anisotropy = 4;
  if (!normal) tex.colorSpace = T.SRGBColorSpace;
  textures.set(key, tex);
  void ENGINE.resolveAssetPathsInText(path)
    .then((url) => new T.ImageLoader().loadAsync(url))
    .then((image) => {
      tex.image = image;
      tex.needsUpdate = true;
    })
    .catch((err: unknown) => console.error('Failed to load ' + path, err));
  return tex;
}
export function surface(kind: keyof typeof maps, color = 0xffffff, repeat = 1) {
  const [albedo, normal] = maps[kind];
  const mat = new T.MeshStandardMaterial({
    color,
    map: texture(albedo, false, repeat),
    normalMap: texture(normal, true, repeat),
    roughness: kind === 'path' ? 0.48 : kind === 'iron' ? 0.46 : kind === 'leather' ? 0.68 : 0.88,
    metalness: kind === 'iron' ? 0.66 : 0,
  });
  mat.normalScale.setScalar(kind === 'cloth' ? 0.45 : kind === 'path' ? 1.35 : 1);
  return mat;
}
