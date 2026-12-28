import * as T from 'three';
import { resolve, track } from '../assets.js';

export type Surface =
  | 'leather' | 'rock' | 'wall' | 'cloth' | 'roof' | 'wood' | 'iron' | 'path' | 'bark' | 'soil' | 'cliff';
const ROUGH: Partial<Record<Surface, number>> = { path: 0.62, iron: 0.42, leather: 0.62, cloth: 0.95, roof: 0.6 };
const textures = new Map<string, T.Texture>();

export function texture(path: string, normal: boolean, repeat = 1) {
  const key = path + '@' + repeat;
  const old = textures.get(key);
  if (old) return old;
  const tex = new T.Texture();
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.setScalar(repeat);
  tex.anisotropy = 8;
  if (!normal) tex.colorSpace = T.SRGBColorSpace;
  // Copies at another scale share one GPU upload.
  const base = [...textures.entries()].find(([k]) => k.startsWith(path + '@'))?.[1];
  textures.set(key, tex);
  if (base) {
    tex.source = base.source;
    if (base.image) tex.needsUpdate = true;
    waiting.get(path)?.push(tex);
    return tex;
  }
  waiting.set(path, [tex]);
  void track(resolve(path).then((url) => new T.ImageLoader().loadAsync(url))).then((image) => {
    if (!image) return;
    tex.source.data = image;
    for (const t of waiting.get(path) ?? []) t.needsUpdate = true;
  });
  return tex;
}
const waiting = new Map<string, T.Texture[]>();

/** Shared clock and weather for every custom material. */
export const weather = {
  time: { value: 0 },
  wet: { value: 1 },
  wind: { value: 1 },
};

type Patch = (shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, T.IUniform> }) => void;
export function patch(mat: T.Material, key: string, fn: Patch) {
  const before = mat.onBeforeCompile;
  const old = mat.customProgramCacheKey();
  mat.onBeforeCompile = (s, r) => {
    before.call(mat, s, r);
    fn(s as never);
  };
  mat.customProgramCacheKey = () => old + '|' + key;
}

/**
 * Scanned colour maps carry their own cavity detail. Derive micro-roughness from it instead of
 * shipping a third map per material, and fade the normal map where rain has filled the surface.
 */
export function surface(kind: Surface, color = 0xffffff, repeat = 1) {
  const stem = 'textures/night/' + kind;
  const mat = new T.MeshStandardMaterial({
    color,
    map: texture(stem + '.webp', false, repeat),
    normalMap: texture(stem + '-n.webp', true, repeat),
    roughness: ROUGH[kind] ?? 0.88,
    metalness: kind === 'iron' ? 0.72 : 0,
  });
  mat.normalScale.setScalar(kind === 'cloth' ? 0.45 : kind === 'path' ? 1.35 : 1.1);
  mat.envMapIntensity = 1;
  // The cloth scan is raw linen. Keep its weave, drop its dye, so any colour can be put on it.
  if (kind === 'cloth')
    patch(mat, 'undyed', (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <map_fragment>',
        `vec3 dye=diffuseColor.rgb;
        #include <map_fragment>
        diffuseColor.rgb=dye*clamp(dot(diffuseColor.rgb/max(dye,vec3(.001)),vec3(.3,.4,.3))*1.45,0.,1.25);`,
      );
    });
  patch(mat, 'grit', (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      #ifdef USE_MAP
        float grit = dot(sampledDiffuseColor.rgb, vec3(.33));
        roughnessFactor = clamp(roughnessFactor * mix(1.22, .72, smoothstep(.02, .4, grit)), .06, 1.);
      #endif`,
    );
  });
  return mat;
}

/** GLSL value noise used by puddles, terrain and mist. */
export const NOISE = /* glsl */ `
float hash21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return .55*vnoise(p)+.28*vnoise(p*2.1+7.)+.17*vnoise(p*4.3+19.);}
float puddle(vec2 p){return smoothstep(.62,.76,.72*vnoise(p*.85+3.1)+.28*vnoise(p*3.1));}
`;

/** Rain-soaked cobbles: standing water collects by a world-space mask shared with the reflection pass. */
export function wetPath(scaleHint = 1) {
  const mat = surface('path', 0xc8c6c7, scaleHint);
  mat.roughness = 0.5;
  patch(mat, 'wet', (s) => {
    s.uniforms.uTime = weather.time;
    s.uniforms.uWet = weather.wet;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWet;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWet=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWet; uniform float uTime,uWet; float pool;
        ${NOISE}
        vec2 ripples(vec2 p){vec2 sum=vec2(0.);for(int i=0;i<2;i++){vec2 q=p*(2.3+float(i)*1.4)+float(i)*5.3;vec2 c=floor(q);
          float h=hash21(c);float t=fract(uTime*(.8+h*.5)+h*7.);vec2 o=fract(q)-.5-(vec2(h,hash21(c+3.))-.5)*.5;
          float r=length(o);float w=sin(38.*(r-t*.42))*smoothstep(.09,0.,abs(r-t*.42))*(1.-t);sum+=o/max(r,.01)*w;}return sum;}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        pool=puddle(vWet.xz)*uWet;
        diffuseColor.rgb*=mix(1.,.62,.55*uWet)*mix(1.,.36,pool);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(.85,roughnessFactor,uWet),.045,pool);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {vec3 flatN=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);vec2 rp=ripples(vWet.xz)*.16*uWet;
        vec3 wn=normalize((viewMatrix*vec4(rp.x,1.,rp.y,0.)).xyz);normal=normalize(mix(normal,wn,pool*.96));}`,
      );
  });
  return mat;
}

/** Bends foliage by height above its root, with a slow gust travelling across the valley. */
export function sway(mat: T.Material, amount: number, mode: 'height' | 'card' = 'height') {
  patch(mat, 'sway' + amount + mode, (s) => {
    s.uniforms.uTime = weather.time;
    s.uniforms.uWind = weather.wind;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime,uWind;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 root=vec3(instanceMatrix[3].xyz);
          float gust=sin(uTime*1.1+root.x*.23+root.z*.17)*.6+sin(uTime*2.7+root.x*.9+position.y*2.)*.28;
          float bend=${mode === 'card' ? 'length(position.xz)*.5+position.y*.12' : 'position.y*position.y'};
          transformed.xz+=vec2(.8,.45)*gust*bend*${amount.toFixed(3)}*uWind;
        #endif`,
      );
  });
}
