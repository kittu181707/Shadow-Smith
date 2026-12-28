import * as T from 'three';
import { LIGHT_DIR } from '../render/fog.js';
import { NOISE, weather } from './surfaces.js';

/** One dome carries stars, drifting cloud, the scarred moon, storm flashes and finally the sunrise. */
export function makeSky() {
  const uniforms = {
    uTime: weather.time,
    uDawn: { value: 0 },
    uFlash: { value: 0 },
    uCurse: { value: 0 },
    uDir: { value: LIGHT_DIR },
  };
  const mat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `varying vec3 vDir; void main(){vDir=position; vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.); gl_Position=p.xyww;}`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec3 vDir; uniform float uTime,uDawn,uFlash,uCurse; uniform vec3 uDir;
      ${NOISE}
      void main(){
        vec3 d=normalize(vDir); float up=max(d.y,0.); float m=dot(d,uDir);
        vec3 night=mix(vec3(.034,.066,.125),vec3(.0045,.009,.026),pow(up,.42));
        night+=vec3(.05,.075,.115)*pow(max(m,0.),5.)*.9;
        vec3 dawn=mix(vec3(1.5,.62,.24),vec3(.13,.25,.52),pow(up,.42));
        dawn+=vec3(1.6,.75,.28)*pow(max(m,0.),6.);
        // Clouds are projected on a flat layer so they compress toward the horizon.
        vec2 q=d.xz/(up+.13); float t=uTime*.012;
        float c=fbm(q*1.15+vec2(t,t*.4))*.65+fbm(q*3.4+vec2(-t*1.3,t))*.35;
        float cover=smoothstep(.43,.78,c)*smoothstep(.0,.16,up);
        float edge=fbm(q*1.15+vec2(t,t*.4)+uDir.xz*.09);
        float lit=pow(max(m,0.),3.);
        // Stars
        vec2 sp=vec2(atan(d.x,d.z)*62.,d.y*88.); vec2 cell=floor(sp); float h=hash21(cell);
        float star=smoothstep(.11,.0,length(fract(sp)-vec2(.3)-.4*vec2(h,fract(h*31.))))*step(.88,h)*(.5+.5*sin(uTime*(1.+h*3.)+h*40.));
        night+=vec3(.75,.88,1.)*star*(1.-cover)*smoothstep(.04,.3,up)*1.1;
        // Moon with a bite taken out of it by the curse
        float disc=smoothstep(.99905,.99925,m);
        vec3 right=normalize(cross(vec3(0.,1.,0.),uDir)); vec3 top=cross(uDir,right);
        vec2 mp=vec2(dot(d,right),dot(d,top))/.0425;
        float seas=fbm(mp*2.2+4.)*.75+fbm(mp*7.)*.25;
        vec3 moon=vec3(1.75,2.05,2.35)*mix(.5,1.15,smoothstep(.3,.62,seas))*(1.-.35*dot(mp,mp));
        float bite=smoothstep(.96,1.04,length(mp-vec2(1.55-1.5*uCurse,.42*(1.-uCurse))));
        moon=mix(vec3(.16,.02,.03)*(1.+uCurse),moon,bite);
        night=mix(night,moon,disc*(1.-cover*.7));
        night+=vec3(.34,.44,.58)*(pow(max(m,0.),420.)*.42+pow(max(m,0.),46.)*.13)*(1.-uCurse*.6);
        night+=vec3(.7,.09,.05)*uCurse*(pow(max(m,0.),260.)*.8+pow(max(m,0.),14.)*.11);
        vec3 cloudN=mix(vec3(.013,.021,.038),vec3(.22,.28,.37),lit*(.35+.65*smoothstep(.5,.3,edge)));
        night=mix(night,cloudN,cover*.82)+vec3(.45,.55,.75)*uFlash*(.25+cover);
        float sun=smoothstep(.9982,.9992,m);
        dawn=mix(dawn,mix(vec3(.75,.38,.33),vec3(2.4,1.25,.55),lit),cover*.6)+vec3(9.,6.2,3.6)*sun;
        gl_FragColor=vec4(mix(night,dawn,uDawn),1.);
      }`,
  });
  const dome = new T.Mesh(new T.SphereGeometry(1, 32, 20), mat);
  dome.frustumCulled = false;
  dome.renderOrder = 900; // drawn last among opaque so hidden sky is never shaded
  return { dome, uniforms };
}

/** Image-based light: the same sky plus a ring of torch-lit stone, blurred for every roughness. */
export function skyLight(renderer: T.WebGLRenderer, dawn: number) {
  const scene = new T.Scene();
  const { dome, uniforms } = makeSky();
  dome.scale.setScalar(40);
  uniforms.uDawn.value = dawn;
  scene.add(dome);
  const ground = new T.Mesh(
    new T.CylinderGeometry(20, 20, 7, 24, 1, true),
    new T.MeshBasicMaterial({ color: new T.Color(0.012, 0.016, 0.024).lerp(new T.Color(0.2, 0.13, 0.08), dawn), side: T.BackSide }),
  );
  scene.add(ground);
  if (dawn < 0.5)
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7;
      const fire = new T.Mesh(new T.SphereGeometry(0.8), new T.MeshBasicMaterial({ color: new T.Color(6, 2, 0.5) }));
      fire.position.set(Math.sin(a) * 14, -0.6, Math.cos(a) * 14);
      scene.add(fire);
    }
  const gen = new T.PMREMGenerator(renderer);
  const out = gen.fromScene(scene, 0.03, 0.1, 100);
  gen.dispose();
  return out;
}
