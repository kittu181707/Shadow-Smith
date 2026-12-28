import * as T from 'three';
import { NOISE, weather } from '../art/surfaces.js';
import { BEARING, COURT } from '../sim/layout.js';
import { LIGHT_DIR } from './fog.js';

export type Tier = {
  name: string;
  /** Rendered pixels per frame we are willing to shade. */
  budget: number;
  msaa: number;
  shadow: number;
  lights: number;
  /** Ambient occlusion and wet-ground reflections. */
  contact: 0 | 1 | 2;
  bloom: number;
  foliage: number;
};
export const TIERS: Tier[] = [
  { name: 'Low', budget: 0.55e6, msaa: 0, shadow: 512, lights: 4, contact: 0, bloom: 3, foliage: 0.35 },
  { name: 'Medium', budget: 0.95e6, msaa: 0, shadow: 1024, lights: 6, contact: 1, bloom: 4, foliage: 0.6 },
  { name: 'High', budget: 1.55e6, msaa: 2, shadow: 1536, lights: 8, contact: 1, bloom: 5, foliage: 0.85 },
  { name: 'Ultra', budget: 3.7e6, msaa: 4, shadow: 2048, lights: 10, contact: 2, bloom: 5, foliage: 1 },
];

const VERT = 'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}';
const HEAD = 'precision highp float; varying vec2 vUv;';

/** Scene -> contact pass (AO + reflections) -> bloom + moon shafts -> film grade. */
export class Pipeline {
  readonly renderer: T.WebGLRenderer;
  private main!: T.WebGLRenderTarget;
  private contact!: T.WebGLRenderTarget;
  private chain: T.WebGLRenderTarget[] = [];
  private up: T.WebGLRenderTarget[] = [];
  private shafts!: T.WebGLRenderTarget;
  private quad: T.Mesh;
  private flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private stage = new T.Scene();
  private width = 1;
  private height = 1;
  tier: Tier = TIERS[2];
  scale = 1;
  grade = {
    exposure: 1.12,
    bloom: 0.62,
    tint: new T.Color(1, 1, 1),
    lift: new T.Color(0.004, 0.009, 0.02),
    saturation: 1.08,
    vignette: 0.34,
    hurt: 0,
    dark: 0,
  };
  private mats: Record<'contact' | 'bright' | 'down' | 'up' | 'shaft' | 'film', T.ShaderMaterial>;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = T.NoToneMapping;
    this.renderer.outputColorSpace = T.LinearSRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.info.autoReset = false;
    const make = (fragmentShader: string, uniforms: Record<string, unknown>) =>
      new T.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: HEAD + fragmentShader,
        uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
    const v2 = () => new T.Vector2();
    this.mats = {
      contact: make(
        /* glsl */ `
        uniform sampler2D tColor,tDepth; uniform mat4 uProj,uInv,uView,uCam; uniform vec2 uSize; uniform float uTime,uWet,uSteps;
        ${NOISE}
        vec3 viewPos(vec2 uv){float z=texture2D(tDepth,uv).r;vec4 p=uInv*vec4(vec3(uv,z)*2.-1.,1.);return p.xyz/p.w;}
        float road(vec2 p){
          float r=length(p),m=smoothstep(6.1,5.7,r);
          float b[5];b[0]=${BEARING[0].toFixed(5)};b[1]=${BEARING[1].toFixed(5)};b[2]=${BEARING[2].toFixed(5)};b[3]=${BEARING[3].toFixed(5)};b[4]=${BEARING[4].toFixed(5)};
          for(int i=0;i<5;i++){float c=cos(b[i]),s=sin(b[i]);float u=p.x*c+p.y*s,d=p.x*s-p.y*c;
            m=max(m,smoothstep(2.3,1.95,abs(u))*step(0.,d)*step(d,${COURT.toFixed(1)}));}
          return m;}
        void main(){
          float depth=texture2D(tDepth,vUv).r; if(depth>=.99999){gl_FragColor=vec4(0.,0.,0.,1.);return;}
          vec3 p=viewPos(vUv); vec2 px=1./uSize;
          vec3 dx=viewPos(vUv+vec2(px.x,0.))-p,dx2=p-viewPos(vUv-vec2(px.x,0.));
          vec3 dy=viewPos(vUv+vec2(0.,px.y))-p,dy2=p-viewPos(vUv-vec2(0.,px.y));
          vec3 n=normalize(cross(abs(dx.z)<abs(dx2.z)?dx:dx2,abs(dy.z)<abs(dy2.z)?dy:dy2));
          float jitter=hash21(gl_FragCoord.xy+fract(uTime)*17.);
          float occ=0.; float radius=.62;
          for(int i=0;i<9;i++){float a=(float(i)+jitter)*2.39996;float r=(float(i)+.5)/9.;
            vec2 o=vec2(cos(a),sin(a))*r*radius*uProj[1][1]*.5/-p.z*vec2(uSize.y/uSize.x,1.);
            vec3 q=viewPos(vUv+o)-p;float l=length(q);
            occ+=max(0.,dot(n,q/max(l,.001))-.12)*smoothstep(radius*1.6,radius*.3,l);}
          float ao=1.-clamp(occ/9.*1.75,0.,.86);
          vec3 w=(uCam*vec4(p,1.)).xyz; vec3 refl=vec3(0.);
          float onRoad=road(w.xz)*smoothstep(.13,.06,abs(w.y))*smoothstep(26.,17.,-p.z)*uWet;
          if(onRoad>.02&&uSteps>0.){
            float pool=puddle(w.xz); vec3 eye=cameraPosition; vec3 dir=normalize(w-eye);
            float grain=(1.-pool);
            vec3 nw=normalize(vec3((vnoise(w.xz*9.)-.5)*.16*grain+(vnoise(w.xz*3.+uTime*.7)-.5)*.018,1.,(vnoise(w.xz*9.+31.)-.5)*.16*grain));
            vec3 rd=reflect(dir,nw); rd.y=abs(rd.y)+.01;
            vec3 rv=(uView*vec4(rd,0.)).xyz; float t=.12+jitter*.12; vec2 hit=vec2(-1.); float fade=0.;
            for(int i=0;i<22;i++){ if(float(i)>=uSteps)break;
              vec3 s=p+rv*t; if(s.z>-.05)break; vec4 c=uProj*vec4(s,1.);vec2 uv=c.xy/c.w*.5+.5;
              if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)break;
              float gap=viewPos(uv).z-s.z;
              if(gap>0.02&&gap<.35+t*.42){hit=uv;vec2 e=smoothstep(vec2(0.),vec2(.12),uv)*smoothstep(vec2(1.),vec2(.86),uv);fade=e.x*e.y;break;}
              hit=uv;fade=0.;t*=1.29; }
            float fres=.05+.95*pow(1.-max(dot(-dir,nw),0.),4.);
            if(fade>0.)refl=min(texture2D(tColor,hit).rgb,vec3(5.))*fade*fres*mix(.34,1.,pool)*onRoad;
          }
          gl_FragColor=vec4(refl,ao);
        }`,
        {
          tColor: null, tDepth: null, uProj: new T.Matrix4(), uInv: new T.Matrix4(), uView: new T.Matrix4(),
          uCam: new T.Matrix4(), uSize: v2(), uTime: 0, uWet: 1, uSteps: 16,
        },
      ),
      bright: make(
        `uniform sampler2D tColor; uniform vec2 uPx;
        vec3 s(vec2 o){vec3 c=texture2D(tColor,vUv+o*uPx).rgb; if(!(c.r+c.g+c.b>=0.))c=vec3(0.); c=min(c,vec3(24.));return c/(1.+max(c.r,max(c.g,c.b)));}
        void main(){vec3 c=(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.25;
         float m=max(c.r,max(c.g,c.b));c/=max(1.-m,.04);m=max(c.r,max(c.g,c.b));
         gl_FragColor=vec4(c*smoothstep(.42,1.5,m),1.);}`,
        { tColor: null, uPx: v2() },
      ),
      down: make(
        `uniform sampler2D tColor; uniform vec2 uPx;
        void main(){vec3 c=texture2D(tColor,vUv).rgb*4.;
         c+=texture2D(tColor,vUv+vec2(-1.,-1.)*uPx).rgb+texture2D(tColor,vUv+vec2(1.,-1.)*uPx).rgb+texture2D(tColor,vUv+vec2(-1.,1.)*uPx).rgb+texture2D(tColor,vUv+uPx).rgb;
         gl_FragColor=vec4(c/8.,1.);}`,
        { tColor: null, uPx: v2() },
      ),
      up: make(
        `uniform sampler2D tColor,tFine; uniform vec2 uPx;
        void main(){vec3 c=vec3(0.);
         c+=texture2D(tColor,vUv+vec2(-2.,0.)*uPx).rgb+texture2D(tColor,vUv+vec2(2.,0.)*uPx).rgb+texture2D(tColor,vUv+vec2(0.,2.)*uPx).rgb+texture2D(tColor,vUv+vec2(0.,-2.)*uPx).rgb;
         c+=2.*(texture2D(tColor,vUv+vec2(-1.,1.)*uPx).rgb+texture2D(tColor,vUv+vec2(1.,1.)*uPx).rgb+texture2D(tColor,vUv+vec2(-1.,-1.)*uPx).rgb+texture2D(tColor,vUv+vec2(1.,-1.)*uPx).rgb);
         gl_FragColor=vec4(c/12.*.86+texture2D(tFine,vUv).rgb,1.);}`,
        { tColor: null, tFine: null, uPx: v2() },
      ),
      shaft: make(
        `uniform sampler2D tDepth; uniform vec2 uSun; uniform float uPower;
        ${NOISE}
        void main(){float sum=0.;vec2 st=(uSun-vUv)/18.;vec2 q=vUv+st*hash21(gl_FragCoord.xy);
         if(uPower>.001)for(int i=0;i<18;i++){float open=step(.99999,texture2D(tDepth,clamp(q,0.,1.)).r);sum+=open*smoothstep(.75,0.,length((q-uSun)*vec2(1.6,1.)));q+=st;}
         gl_FragColor=vec4(vec3(sum/18.*uPower),1.);}`,
        { tDepth: null, uSun: v2(), uPower: 0 },
      ),
      film: make(
        /* glsl */ `
        uniform sampler2D tColor,tContact,tBloom,tShaft; uniform vec2 uPx; uniform float uTime,uExposure,uBloom,uSat,uVig,uContact,uFxaa,uHurt,uDark,uAspect;
        uniform vec3 uTint,uLift,uShaft;
        ${NOISE}
        vec3 aces(vec3 v){v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v;
          vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.432951)+.238081;v=a/b;
          return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.);}
        vec3 tap(vec2 uv){vec3 c=texture2D(tColor,uv).rgb;return c.r+c.g+c.b>=0.?c:vec3(0.);}
        float lum(vec3 c){c=c/(1.+c);return dot(c,vec3(.3,.59,.11));}
        void main(){
          vec3 c=tap(vUv);
          vec3 a=tap(vUv+vec2(-1.,-1.)*uPx),b=tap(vUv+vec2(1.,-1.)*uPx),d=tap(vUv+vec2(-1.,1.)*uPx),e=tap(vUv+uPx);
          if(uFxaa>.5){
            float lm=lum(c),la=lum(a),lb=lum(b),ld=lum(d),le=lum(e);
            float mn=min(lm,min(min(la,lb),min(ld,le))),mx=max(lm,max(max(la,lb),max(ld,le)));
            if(mx-mn>max(.012,mx*.11)){
              vec2 dir=vec2(-((la+lb)-(ld+le)),(la+ld)-(lb+le));
              float r=1./(min(abs(dir.x),abs(dir.y))+max((la+lb+ld+le)*.03,.004));
              dir=clamp(dir*r,-6.,6.)*uPx;
              vec3 x=.5*(tap(vUv+dir*(1./3.-.5))+tap(vUv+dir*(2./3.-.5)));
              vec3 y=x*.5+.25*(tap(vUv-dir*.5)+tap(vUv+dir*.5));float ly=lum(y);
              c=(ly<mn||ly>mx)?x:y;}
          } else {vec3 s=c+(c-(a+b+d+e)*.25)*.16;c=max(s,vec3(0.));}
          if(uContact>.5){
            vec4 k=vec4(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec4 q=texture2D(tContact,vUv+vec2(float(i),float(j))*uPx*2.);k+=q.r+q.a>=0.?q:vec4(0.,0.,0.,1.);}
            k/=9.;c=c*mix(1.,k.a,.82*smoothstep(2.6,.4,lum(c)*3.))+k.rgb;}
          c+=texture2D(tBloom,vUv).rgb*uBloom*.2+texture2D(tShaft,vUv).r*uShaft;
          vec2 q=(vUv-.5)*vec2(min(uAspect,1.6)/1.6,1.);
          c*=mix(1.,1.-smoothstep(.18,.92,length(q)*1.25),uVig);
          c=c*uTint*uExposure+uLift*.35; c*=1.-uDark;
          c=aces(c*1.65);
          float g=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(g),c,uSat);
          c=mix(c,vec3(g*.9+.12,g*.12,g*.1),uHurt*smoothstep(.15,.7,length(q)));
          c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
          c+=(hash21(gl_FragCoord.xy+fract(uTime*7.)*91.)-.5)*.022;
          gl_FragColor=vec4(c,1.);
        }`,
        {
          tColor: null, tContact: null, tBloom: null, tShaft: null, uPx: v2(), uTime: 0, uExposure: 1, uBloom: 1, uSat: 1,
          uVig: 0, uContact: 1, uFxaa: 0, uHurt: 0, uDark: 0, uAspect: 1.7, uTint: new T.Color(), uLift: new T.Color(), uShaft: new T.Color(),
        },
      ),
    };
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
    this.build();
  }

  shaftColor = new T.Color(0x9dc4ff);
  shaftPower = 0.2;

  setTier(tier: Tier, scale = this.scale) {
    this.tier = tier;
    this.scale = scale;
    this.build();
    this.resize(this.width, this.height);
  }
  private build() {
    for (const t of [this.main, this.contact, this.shafts, ...this.chain, ...this.up]) {
      t?.depthTexture?.dispose();
      t?.dispose();
    }
    const target = (depth = false, samples = 0) =>
      new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: depth, samples, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    this.main = target(true, this.tier.msaa);
    this.main.depthTexture = new T.DepthTexture(4, 4, T.UnsignedIntType);
    this.contact = target();
    this.shafts = target();
    this.chain = Array.from({ length: this.tier.bloom }, () => target());
    this.up = Array.from({ length: this.tier.bloom - 1 }, () => target());
  }
  resize(w: number, h: number) {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ratio = Math.min(dpr, Math.sqrt(this.tier.budget / (this.width * this.height))) * this.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
    const W = Math.max(2, Math.floor(this.width * ratio)),
      H = Math.max(2, Math.floor(this.height * ratio));
    this.main.setSize(W, H);
    const half = this.tier.contact === 2 ? 1 : 2;
    this.contact.setSize(Math.ceil(W / half), Math.ceil(H / half));
    this.shafts.setSize(Math.ceil(W / 4), Math.ceil(H / 4));
    this.chain.forEach((t, i) => t.setSize(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1))));
    this.up.forEach((t, i) => t.setSize(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1))));
  }
  private pass(mat: T.ShaderMaterial, to: T.WebGLRenderTarget | null) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.stage, this.flat);
  }
  private sun = new T.Vector3();
  render(scene: T.Scene, camera: T.PerspectiveCamera) {
    const { renderer: r, mats: m, main } = this;
    r.info.reset();
    r.setRenderTarget(main);
    r.render(scene, camera);
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    const depth = main.depthTexture;
    if (this.tier.contact) {
      const u = m.contact.uniforms;
      u.tColor.value = main.texture;
      u.tDepth.value = depth;
      u.uProj.value.copy(camera.projectionMatrix);
      u.uInv.value.copy(camera.projectionMatrixInverse);
      u.uView.value.copy(camera.matrixWorldInverse);
      u.uCam.value.copy(camera.matrixWorld);
      u.uSize.value.set(main.width, main.height);
      u.uTime.value = weather.time.value % 100;
      u.uWet.value = weather.wet.value;
      u.uSteps.value = this.tier.contact === 2 ? 22 : 16;
      this.flat.position.copy(camera.position);
      this.flat.updateMatrixWorld();
      this.pass(m.contact, this.contact);
    }
    // Moon shafts only exist where the sky is visible beside dark trees.
    this.sun.copy(LIGHT_DIR).multiplyScalar(150).add(camera.position).project(camera);
    const ahead = this.sun.z < 1;
    m.shaft.uniforms.tDepth.value = depth;
    m.shaft.uniforms.uSun.value.set(this.sun.x * 0.5 + 0.5, this.sun.y * 0.5 + 0.5);
    m.shaft.uniforms.uPower.value = ahead ? this.shaftPower : 0;
    this.pass(m.shaft, this.shafts);
    m.bright.uniforms.tColor.value = main.texture;
    m.bright.uniforms.uPx.value.set(1 / main.width, 1 / main.height);
    this.pass(m.bright, this.chain[0]);
    for (let i = 1; i < this.chain.length; i++) {
      const from = this.chain[i - 1];
      m.down.uniforms.tColor.value = from.texture;
      m.down.uniforms.uPx.value.set(1 / from.width, 1 / from.height);
      this.pass(m.down, this.chain[i]);
    }
    let coarse = this.chain[this.chain.length - 1];
    for (let i = this.up.length - 1; i >= 0; i--) {
      m.up.uniforms.tColor.value = coarse.texture;
      m.up.uniforms.tFine.value = this.chain[i].texture;
      m.up.uniforms.uPx.value.set(1 / coarse.width, 1 / coarse.height);
      this.pass(m.up, this.up[i]);
      coarse = this.up[i];
    }
    const f = m.film.uniforms,
      g = this.grade;
    f.tColor.value = main.texture;
    f.tContact.value = this.contact.texture;
    f.tBloom.value = coarse.texture;
    f.tShaft.value = this.shafts.texture;
    f.uPx.value.set(1 / main.width, 1 / main.height);
    f.uTime.value = weather.time.value % 100;
    f.uExposure.value = g.exposure;
    f.uBloom.value = g.bloom;
    f.uSat.value = g.saturation;
    f.uVig.value = g.vignette;
    f.uContact.value = this.tier.contact ? 1 : 0;
    f.uFxaa.value = this.tier.msaa ? 0 : 1;
    f.uHurt.value = g.hurt;
    f.uDark.value = g.dark;
    f.uAspect.value = camera.aspect;
    f.uTint.value.copy(g.tint);
    f.uLift.value.copy(g.lift);
    f.uShaft.value.copy(this.shaftColor);
    this.pass(m.film, null);
    r.shadowMap.autoUpdate = auto;
  }
  dispose() {
    for (const t of [this.main, this.contact, this.shafts, ...this.chain, ...this.up]) t.dispose();
    this.renderer.dispose();
  }
}

/** Steps detail down quickly when frames run long, and back up slowly when there is room. */
export class Governor {
  private slow = 0;
  private quick = 0;
  private avg = 16;
  private warm = 0;
  private raises = 2;
  level: number;
  scale = 1;
  auto = true;
  constructor(level: number) {
    this.level = level;
  }
  frame(ms: number): boolean {
    if (!this.auto || ms > 250) return false;
    if ((this.warm += ms) < 2500) return false;
    this.avg += (ms - this.avg) * 0.06;
    this.slow = this.avg > 21 ? this.slow + ms : 0;
    this.quick = this.avg < 17.2 ? this.quick + ms : 0;
    if (this.slow > 1300) {
      this.slow = 0;
      this.warm = 1200;
      if (this.scale > 0.8) this.scale -= 0.12;
      else if (this.level > 0) {
        this.level--;
        this.scale = 1;
      } else if (this.scale > 0.56) this.scale -= 0.1;
      else return false;
      this.avg = 16;
      return true;
    }
    if (this.quick > 14000 && this.raises > 0) {
      this.quick = 0;
      this.raises--;
      if (this.scale < 1) this.scale = Math.min(1, this.scale + 0.12);
      else if (this.level < 2) this.level++;
      else return false;
      return true;
    }
    return false;
  }
}
