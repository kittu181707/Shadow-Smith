import * as T from 'three';
import { rng } from '../sim/layout.js';
import { NOISE, weather } from './surfaces.js';

const BILLBOARD = /* glsl */ `
  attribute vec3 iPos; attribute vec4 iTint; attribute vec3 iSize; // width, height, seed
  varying vec2 vUv; varying vec4 vTint; varying float vSeed; uniform float uTime;
`;

/** Every torch, brazier and hearth in one draw. Shape and colour come from scrolling noise. */
export class Flames {
  private pos: number[] = [];
  private size: number[] = [];
  private tint: number[] = [];
  private tintAttr!: T.InstancedBufferAttribute;
  private posAttr!: T.InstancedBufferAttribute;
  readonly group = new T.Group();
  count = 0;
  add(x: number, y: number, z: number, scale: number, color: number | T.Color = 0xff8a30) {
    const c = new T.Color(color);
    this.pos.push(x, y, z);
    this.size.push(0.85 * scale, 1.25 * scale, this.count * 1.731);
    this.tint.push(c.r, c.g, c.b, 1);
    return this.count++;
  }
  build() {
    const g = new T.InstancedBufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = this.count;
    this.posAttr = new T.InstancedBufferAttribute(new Float32Array(this.pos), 3);
    this.tintAttr = new T.InstancedBufferAttribute(new Float32Array(this.tint), 4);
    g.setAttribute('iPos', this.posAttr);
    g.setAttribute('iSize', new T.InstancedBufferAttribute(new Float32Array(this.size), 3));
    g.setAttribute('iTint', this.tintAttr);
    const base = { transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: weather.time } };
    const fire = new T.ShaderMaterial({
      ...base,
      vertexShader: `${BILLBOARD}
        void main(){vUv=uv;vTint=iTint;vSeed=iSize.z;
          vec3 right=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));
          vec3 p=iPos+right*position.x*iSize.x*1.9+vec3(0.,(position.y*1.28-.09)*iSize.y,0.);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `precision highp float; varying vec2 vUv; varying vec4 vTint; varying float vSeed; uniform float uTime; ${NOISE}
        void main(){
          if(vTint.a<.01)discard;
          vec2 p=vec2(vUv.x*2.-1.,vUv.y*1.12-.04); float t=uTime*1.5+vSeed*9.;
          float n=fbm(vec2(p.x*2.1+vSeed,p.y*2.3-t))*.62+fbm(vec2(p.x*5.2-vSeed,p.y*4.4-t*1.9))*.38;
          p.x+=(n-.5)*(.25+p.y*1.15); p.x*=1.5;
          float w=mix(.62,.02,pow(clamp(p.y,0.,1.),.8))*smoothstep(-.05,.13,p.y);
          float body=smoothstep(w,w*.12,abs(p.x));
          float heat=body*smoothstep(1.05,.16,p.y+(n-.45)*1.45)*vTint.a;
          float core=smoothstep(.42,1.,heat)*smoothstep(.85,.1,p.y);
          vec3 edge=vTint.rgb*vec3(1.,.5,.42),mid=vTint.rgb*vec3(1.15,1.,.9);
          vec3 c=mix(edge*.9,mid*3.1,smoothstep(.1,.68,heat)); c=mix(c,(vTint.rgb*.45+.62)*5.4,core);
          c*=mix(1.,.35,smoothstep(.09,.0,p.y));
          gl_FragColor=vec4(c*heat,1.);
        }`,
    });
    const halo = new T.ShaderMaterial({
      ...base,
      vertexShader: `${BILLBOARD}
        void main(){vUv=uv*2.-1.;vTint=iTint;vSeed=iSize.z;
          vec4 v=viewMatrix*vec4(iPos+vec3(0.,iSize.y*.36,0.),1.); float far=-v.z;
          v.xy+=vUv*iSize.y*(1.9+.05*sin(uTime*9.+vSeed*7.)); v.z+=.4;
          vTint.a*=smoothstep(75.,20.,far)*smoothstep(1.2,4.5,far);
          gl_Position=projectionMatrix*v;}`,
      fragmentShader: `precision highp float; varying vec2 vUv; varying vec4 vTint; varying float vSeed;
        void main(){float r=length(vUv);float a=pow(max(1.-r,0.),2.6)*vTint.a*.24;gl_FragColor=vec4(vTint.rgb*vec3(1.,.84,.8)*a*.8,1.);}`,
    });
    for (const m of [halo, fire]) {
      const mesh = new T.Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = m === fire ? 6 : 5;
      this.group.add(mesh);
    }
    return this.group;
  }
  power(i: number, a: number) {
    if (this.tintAttr.array[i * 4 + 3] === a) return;
    this.tintAttr.array[i * 4 + 3] = a;
    this.tintAttr.needsUpdate = true;
  }
  move(i: number, x: number, y: number, z: number) {
    this.posAttr.setXYZ(i, x, y, z);
    this.posAttr.needsUpdate = true;
  }
}

/** Rain that follows the camera. Wrapping happens on the GPU. */
export function makeRain() {
  const r = rng(357),
    n = 1500;
  const p = new Float32Array(n * 6),
    end = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const v = [r(), r(), r()];
    p.set([...v, ...v], i * 6);
    end[i * 2 + 1] = 1;
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(p, 3));
  g.setAttribute('tail', new T.BufferAttribute(end, 1));
  const uniforms = { uTime: weather.time, uWet: { value: 1 }, uWind: { value: 0.12 } };
  const m = new T.LineSegments(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms,
      vertexShader: `attribute float tail; uniform float uTime,uWind; varying float vA;
        void main(){vec3 box=vec3(26.,13.,26.);vec3 p=position*box;p.y-=uTime*(11.+position.x*4.);p.x+=uTime*uWind*9.;
          p=mod(p-cameraPosition,box)-box*.5+cameraPosition; p+=tail*vec3(-uWind*.4,.34,0.);
          vec4 v=viewMatrix*vec4(p,1.); vA=smoothstep(13.,3.,-v.z)*smoothstep(.4,1.4,-v.z)*(1.-tail*.8); gl_Position=projectionMatrix*v;}`,
      fragmentShader: 'precision mediump float; varying float vA; uniform float uWet; void main(){gl_FragColor=vec4(vec3(.36,.46,.6)*vA*.4*uWet,1.);}',
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 8;
  return { mesh: m, uniforms };
}

/** Drifting lights: fireflies at home, embers, spores, snow. One draw, all motion on the GPU. */
export function makeMotes(
  count: number,
  spot: (r: () => number) => [number, number, number],
  color: number,
  size: number,
  mode: 'firefly' | 'ember' | 'drift',
) {
  const r = rng(count * 7 + size * 1000);
  const p: number[] = [],
    s: number[] = [];
  for (let i = 0; i < count; i++) {
    p.push(...spot(r));
    s.push(r());
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('seed', new T.Float32BufferAttribute(s, 1));
  const uniforms = { uTime: weather.time, uColor: { value: new T.Color(color) }, uPower: { value: 1 }, uSize: { value: size }, uH: { value: 800 } };
  const motion = {
    firefly: 'p+=vec3(sin(uTime*.5+seed*40.),sin(uTime*.83+seed*21.)*.5,cos(uTime*.43+seed*33.))*.8; a=pow(.5+.5*sin(uTime*1.7+seed*60.),3.);',
    ember: 'float k=fract(uTime*(.16+seed*.2)+seed*9.); p+=vec3(sin(seed*50.+k*7.)*.35+k*.7,k*k*3.4,cos(seed*70.+k*6.)*.35); a=(1.-k)*smoothstep(0.,.08,k);',
    drift: 'float k=fract(uTime*(.03+seed*.03)+seed*9.); p+=vec3(sin(seed*50.+k*7.)*1.5,k*5.,cos(seed*70.+k*6.)*1.5); a=sin(k*3.1416)*.8;',
  }[mode];
  const mesh = new T.Points(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms,
      vertexShader: `attribute float seed; uniform float uTime,uSize,uH; varying float vA; void main(){vec3 p=position; float a=1.; ${motion}
        vec4 v=modelViewMatrix*vec4(p,1.); vA=a*smoothstep(60.,24.,-v.z); gl_PointSize=clamp(uSize*uH/-v.z,1.,26.); gl_Position=projectionMatrix*v;}`,
      fragmentShader: 'precision mediump float; varying float vA; uniform vec3 uColor; uniform float uPower; void main(){float r=length(gl_PointCoord-.5)*2.;float g=exp(-r*r*5.)-.0067;gl_FragColor=vec4(uColor*max(g,0.)*vA*uPower*3.,1.);}',
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return { mesh, uniforms };
}

/** Low mist lying in the gorge and courts: soft camera-facing sheets with moving density. */
export function makeMist(spots: [number, number, number, number, number][]) {
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = spots.length;
  g.setAttribute('iPos', new T.InstancedBufferAttribute(new Float32Array(spots.flatMap((s) => s.slice(0, 3))), 3));
  g.setAttribute('iSize', new T.InstancedBufferAttribute(new Float32Array(spots.flatMap((s, i) => [s[3], s[4], i * 0.37])), 3));
  const uniforms = { uTime: weather.time, uColor: { value: new T.Color(0x35506f) }, uPower: { value: 1 } };
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: `attribute vec3 iPos,iSize; varying vec2 vUv; varying float vS,vF; void main(){vUv=position.xy;vS=iSize.z;
        vec4 v=viewMatrix*vec4(iPos,1.); v.xy+=position.xy*iSize.xy; vF=smoothstep(2.,9.,-v.z)*smoothstep(80.,35.,-v.z); gl_Position=projectionMatrix*v;}`,
      fragmentShader: `precision highp float; varying vec2 vUv; varying float vS,vF; uniform float uTime,uPower; uniform vec3 uColor; ${NOISE}
        void main(){float n=fbm(vUv*vec2(2.2,1.3)+vec2(uTime*.05+vS*30.,vS*11.));
          float a=smoothstep(1.,.1,length(vUv))*smoothstep(.28,.8,n)*vF*.42*uPower; gl_FragColor=vec4(uColor,a);}`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, uniforms };
}
