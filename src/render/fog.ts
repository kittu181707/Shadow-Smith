import * as T from 'three';
// Height fog with light scattered toward the moon (or the sunrise). Patching the shared chunk once
// gives every built-in material, sprite and particle the same air.
export const LIGHT_DIR = new T.Vector3(0.36, 0.43, -0.83).normalize();
export function installFog() {
  const C = T.ShaderChunk;
  C.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vFogView;\n#endif`;
  C.fog_vertex = `#ifdef USE_FOG\n vFogView = mvPosition.xyz;\n#endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; varying vec3 vFogView;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear; uniform float fogFar;
    #endif
    vec4 airAt(vec3 view){
      #ifdef FOG_EXP2
      vec3 w=(vec4(view,0.)*viewMatrix).xyz; float dist=length(w); vec3 dir=w/max(dist,.001);
      float fall=.085; float dy=w.y*fall;
      float h=exp(-max(-6.,cameraPosition.y)*fall)*(abs(dy)<.001?1.:(1.-exp(-dy))/dy);
      float amount=1.-exp(-dist*fogDensity*clamp(h,0.,5.)-pow(dist*fogDensity*.62,2.));
      float s=pow(max(dot(dir,vec3(${LIGHT_DIR.toArray().map((v) => v.toFixed(4)).join(',')})),0.),7.);
      return vec4(fogColor*(1.+1.9*s),clamp(amount,0.,1.));
      #else
      return vec4(fogColor,smoothstep(fogNear,fogFar,length(view)));
      #endif
    }
  #endif`;
  C.fog_fragment = `#ifdef USE_FOG
    vec4 air=airAt(vFogView);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,air.rgb,air.a);
  #endif`;
}
