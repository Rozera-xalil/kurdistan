import * as THREE from 'three'
import { clamp, sm, RM } from './util'

/**
 * Builds the whole WebGL world (sky, terrain, clouds, flag, dust, camera rig).
 * Returns null when WebGL is unavailable. `onFail` is called if a shader fails.
 */
export function createFlagScene(canvas, { onFail } = {}) {
  let R = null
  try {
    R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  } catch (e) {
    return null
  }

  // three r128 reports shader problems through console.error -> switch to the CSS flag
  const nativeError = console.error
  console.error = (...a) => {
    try { if (/WebGLProgram|Shader Error|VALIDATE_STATUS/i.test(String(a[0]))) onFail && onFail() } catch (_) {}
    nativeError.apply(console, a)
  }

  let zk = 1, T = 0, last = performance.now(), pS = 0, swell = 0, disposed = false

/* noise (JS side, for terrain) */
const hs = (x, y) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let fx = x - i, fy = y - j; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return (hs(i, j) * (1 - fx) + hs(i + 1, j) * fx) * (1 - fy) + (hs(i, j + 1) * (1 - fx) + hs(i + 1, j + 1) * fx) * fy; };
const fbm = (x, y, o = 5) => { let v = 0, a = .5; for (let i = 0; i < o; i++) { v += a * vn(x, y); x = x * 2.03 + 7.1; y = y * 2.03 + 3.3; a *= .5; } return v; };
const PKS=[[-95,60,20,26],[110,50,24,30],[-130,-30,26,38],[20,-140,30,46],[60,110,20,22],[-80,-50,22,40],[85,-70,26,44]];
let GR=null,GN=0;const GS=600;
const H=(x,z)=>{if(!GR)return 0;const u=clamp((x+GS/2)/GS*(GN-1),0,GN-1.001),v=clamp((z+GS/2)/GS*(GN-1),0,GN-1.001),i=u|0,j=v|0,a=u-i,b=v-j,k=j*GN+i;
  return (GR[k]*(1-a)+GR[k+1]*a)*(1-b)+(GR[k+GN]*(1-a)+GR[k+GN+1]*a)*b;};

const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(44, 1, .5, 2000);
scene.fog = new THREE.Fog(0xe0aa72, 50, 300);
const U = { t: { value: 0 }, wind: { value: .5 }, sd: { value: new THREE.Vector3(-.25, .1, -.95).normalize() }, sz: { value: 0 }, m: { value: new THREE.Vector2() }, pr: { value: 1 } };
const NZ = `float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n(p);p=p*2.03+7.1;a*=.5;}return v;}`;

/* sky: gradient, dramatic clouds, sun with corona + rays */
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform float t;uniform vec3 sd;varying vec3 vD;${NZ}
void main(){vec3 rd=normalize(vD);float y=rd.y,s=max(dot(rd,sd),0.);
 vec3 c=mix(vec3(1.,.74,.45),vec3(.5,.6,.74),smoothstep(0.,.18,y));c=mix(c,vec3(.07,.16,.36),smoothstep(.12,.7,y));
 vec2 p=rd.xz/(abs(y)+.12)*.9+vec2(t*.004,0.);float cl=smoothstep(.45,.8,fbm(p*1.3))*smoothstep(.02,.25,y);
 c=mix(c,mix(vec3(.28,.26,.3),vec3(1.,.82,.55),pow(s,3.)*1.2+.15*(1.-y)),cl*.85);
 c+=vec3(1.,.7,.35)*(pow(s,6.)*.5+pow(s,40.)*.8)+vec3(1.,.92,.7)*smoothstep(.9994,.9998,s)*3.;
 vec3 u=normalize(cross(sd,vec3(0.,1.,0.))),v=cross(u,sd);float a=atan(dot(rd,v),dot(rd,u));
 c+=vec3(1.,.75,.4)*pow(abs(sin(a*9.+t*.03)),24.)*pow(s,10.)*.3;
 gl_FragColor=vec4(c,1.);}` }));
sky.renderOrder = -1; scene.add(sky);

/* terrain: warped ridged multifractal + thermal erosion + baked shadows, shaded per pixel */
GN=innerWidth<700?288:448; const cs=GS/(GN-1); GR=new Float32Array(GN*GN);
const rdg=(x,z,o)=>{let v=0,a=.5,w=1;for(let k=0;k<o;k++){const q=1-Math.abs(2*vn(x,z)-1),s=q*q*w;v+=s*a;w=Math.min(1,s*2.2);x=x*2.07+3.1;z=z*2.07+7.7;a*=.5;}return v;};
for(let j=0;j<GN;j++)for(let i=0;i<GN;i++){const x=-GS/2+i*cs,z=-GS/2+j*cs,r=Math.hypot(x,z);
  const wx=x+(fbm(x*.008,z*.008,3)-.5)*60,wz=z+(fbm(x*.008+5,z*.008+3,3)-.5)*60;
  let h=-14+(()=>{const th=Math.atan2(z,x),re=r*(1+.28*Math.sin(3*th+1.2)+.14*Math.sin(5*th+.4)+.1*Math.sin(8*th+2)+(fbm(x*.02,z*.02,3)-.5)*.5);
    if(re>125)return 0;const f=Math.max(0,1-re/125);return 108*Math.pow(Math.max(0,1-Math.max(re-3,0)/125),1.75)+rdg(x*.07+2,z*.07,5)*24*Math.pow(f,.8)*sm(0,25,re)+rdg(x*.2,z*.2,4)*5*f*sm(0,25,re);})()+rdg(wx*.010,wz*.010,5)*58*sm(25,170,r)+rdg(wx*.03+9,wz*.03,4)*24*sm(14,90,r)+(fbm(x*.15,z*.15)-.5)*2;
  for(const [a,b,s,hh] of PKS){const d=((x-a)**2+(z-b)**2)/(s*s);if(d>9)continue;h+=hh*Math.exp(-d)*(.7+.7*rdg(x*.05+a,z*.05+b,3));}
  GR[j*GN+i]=h;}
{const d=new Float32Array(GN*GN),T=2.4,nb=[1,-1,GN,-GN];
 for(let it=0;it<12;it++){d.fill(0);for(let j=1;j<GN-1;j++)for(let i=1;i<GN-1;i++){const c=j*GN+i;for(const o of nb){const df=GR[c]-GR[c+o];if(df>T){const m=(df-T)*.2;d[c]-=m;d[c+o]+=m;}}}for(let c=0;c<d.length;c++)GR[c]+=d[c];}}
const gp=new Float32Array(GN*GN*3),gn=new Float32Array(GN*GN*3),ga=new Float32Array(GN*GN*2),sdv=V3s(-.25,.16,-.95);
function V3s(x,y,z){const l=Math.hypot(x,y,z);return [x/l,y/l,z/l];}
const G=(i,j)=>GR[clamp(j,0,GN-1)*GN+clamp(i,0,GN-1)];
for(let j=0;j<GN;j++)for(let i=0;i<GN;i++){const c=j*GN+i,x=-GS/2+i*cs,z=-GS/2+j*cs,h=GR[c];
  gp[c*3]=x;gp[c*3+1]=h;gp[c*3+2]=z;
  let nx=(G(i-1,j)-G(i+1,j))/(2*cs),nz=(G(i,j-1)-G(i,j+1))/(2*cs);const nl=Math.hypot(nx,1,nz);gn[c*3]=nx/nl;gn[c*3+1]=1/nl;gn[c*3+2]=nz/nl;
  let lit=1;for(let s=1;s<=34;s++){const t=s*cs*2.6,px=x+sdv[0]*t,pz=z+sdv[2]*t,py=h+2+sdv[1]*t;if(Math.abs(px)>GS/2||Math.abs(pz)>GS/2)break;
    const dh=py-H(px,pz);if(dh<0){lit=Math.min(lit,Math.max(0,1+dh/(t*.08+1)));if(lit<=0)break;}}
  const av=(G(i-4,j)+G(i+4,j)+G(i,j-4)+G(i,j+4))/4;
  ga[c*2]=lit;ga[c*2+1]=clamp(1+(h-av)*.07,.45,1.1);}
const ix=new Uint32Array((GN-1)*(GN-1)*6);let q=0;for(let j=0;j<GN-1;j++)for(let i=0;i<GN-1;i++){const a=j*GN+i;ix.set([a,a+GN,a+1,a+1,a+GN,a+GN+1],q);q+=6;}
const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(gp,3));geo.setAttribute('normal',new THREE.BufferAttribute(gn,3));geo.setAttribute('aux',new THREE.BufferAttribute(ga,2));geo.setIndex(new THREE.BufferAttribute(ix,1));geo.computeBoundingSphere();
scene.add(new THREE.Mesh(geo,new THREE.ShaderMaterial({uniforms:U,
 vertexShader:'attribute vec2 aux;varying vec3 vW,vN;varying vec2 vA;void main(){vW=position;vN=normal;vA=aux;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
 fragmentShader:`uniform float t;uniform vec3 sd;varying vec3 vW,vN;varying vec2 vA;${NZ}
void main(){vec3 rd=normalize(vW-cameraPosition);float dist=distance(vW,cameraPosition),lod=1.-smoothstep(120.,420.,dist);
 float rk=smoothstep(.2,.6,1.-vN.y);
 vec2 q=vW.xz*.55;float f0=fbm(q);vec2 g1=vec2(fbm(q+vec2(.15,0.))-f0,fbm(q+vec2(0.,.15))-f0)/.15;
 vec2 q2=vW.xz*.12;float h0=fbm(q2);vec2 g2=vec2(fbm(q2+vec2(.6,0.))-h0,fbm(q2+vec2(0.,.6))-h0)/.6;
 vec3 N=normalize(vN+vec3(g1.x*.5+g2.x*.9,0.,g1.y*.5+g2.y*.9)*(.25+rk)*lod);
 float slope=1.-N.y,alt=vW.y+(fbm(vW.xz*.06)-.5)*14.;
 float rn=fbm(vW.xz*.3+vW.y*.1),strata=mix(.5,.5+.5*sin(vW.y*2.2+fbm(vW.xz*.05)*9.),lod);
 float gul=mix(.5,fbm(vec2(atan(vW.z,vW.x)*18.,vW.y*.06)),lod);vec3 rock=mix(vec3(.27,.23,.2),vec3(.58,.5,.42),rn*.7+strata*.3)*(.7+.6*gul);
 vec3 scree=mix(vec3(.42,.38,.34),vec3(.5,.46,.4),rn);
 vec3 grass=mix(vec3(.15,.2,.07),vec3(.32,.28,.14),fbm(vW.xz*.08));
 vec3 col=mix(rock,scree,smoothstep(.12,.3,slope)*(1.-smoothstep(.3,.5,slope))*.6);
 col=mix(col,grass,(1.-smoothstep(.18,.3,slope))*(1.-smoothstep(20.,48.,alt)));
 float sn=smoothstep(30.,46.,alt)*(1.-smoothstep(.34,.6,slope+(rn-.5)*.2+(gul-.5)*.3));
 col=mix(col,mix(vec3(.66,.77,.95),vec3(.97,.97,1.),smoothstep(.3,.85,N.y)),sn);
 float diff=max(dot(N,sd),0.)*vA.x;
 vec3 amb=mix(vec3(.3,.24,.18),vec3(.42,.52,.72),N.y*.5+.5)*1.3;
 col*=vec3(1.,.74,.46)*2.3*diff+amb*vA.y;
 col=1.-exp(-col*1.2);
 vec3 fc=mix(vec3(.56,.64,.8),vec3(1.,.74,.46),pow(max(dot(rd,sd),0.),3.)*.9+.1);
 float f=1.-exp(-dist*.0036);f+=(1.-exp(-dist*.012))*exp(-max(vW.y-6.,0.)*.07)*.6;
 gl_FragColor=vec4(mix(col,fc,clamp(f,0.,1.)),1.);}`})));
const sun = new THREE.DirectionalLight(0xffd29a, 2.4), fill = new THREE.DirectionalLight(0xffc88a, .75);
fill.position.set(-.6, .5, .7); scene.add(sun, fill, new THREE.HemisphereLight(0x9db8e0, 0x6a5a3a, .8));

/* cloud sheets between the peaks */
[[6, 0], [16, 1], [27, 2], [42, 3]].forEach(([y, k]) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: Object.assign({ k: { value: k } }, U), transparent: true, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vW;void main(){vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}',
    fragmentShader: `uniform float t,k;uniform vec3 sd;varying vec3 vW;${NZ}
void main(){vec3 rd=normalize(vW-cameraPosition);float dc=distance(vW,cameraPosition);
 vec2 p=vW.xz*.011+vec2(t*.006*(1.+k*.3),k*9.);float c=fbm(p)*.75+fbm(p*3.1+4.)*.35;
 float a=smoothstep(.52,.86,c)*smoothstep(8.,50.,dc)*(1.-smoothstep(150.,330.,dc))*.8;
 float s=max(dot(rd,sd),0.);vec3 col=mix(vec3(.62,.66,.76)*(.7+.1*k),vec3(1.,.86,.62),pow(s,2.)*.9+.25);
 col+=vec3(1.,.7,.4)*pow(s,12.)*.8;gl_FragColor=vec4(col,a);}` }));
  m.position.y = y; scene.add(m);
});

/* the flag: 3:2 cloth, wind-driven folds, stitching, sleeve, backlit translucency, 21-ray sun */
const topY = H(0, 0), FW = 12, FH = 8;
const flagMat = new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide,
  vertexShader: `uniform float t,wind;varying vec2 vUv;varying vec3 vNw,vWp;varying float vD;
#define W ${FW}.
#define H ${FH}.
vec3 P(vec2 u){float k=smoothstep(0.,.3,u.x)*.7+u.x*.3;
 float z=sin(u.x*5.5-t*2.+u.y*1.4)*.85+sin(u.x*9.5-t*3.1-u.y*2.2+1.3)*.35+sin(u.y*3.2+t*1.3+u.x*2.)*.3;
 z+=sin(u.x*21.-t*4.4+u.y*7.)*.09+sin(u.x*15.-t*3.3-u.y*12.)*.07+sin(u.x*40.-t*6.+u.y*19.)*.02;
 z*=k*wind*1.25;
 return vec3((u.x-.5)*W-z*z*.08,(u.y-.5)*H+sin(u.x*4.6-t*1.9)*.2*k*wind-u.x*u.x*.45*(1.-.4*min(wind,1.)),z);}
void main(){vUv=uv;float e=.002;vec3 p=P(uv),a=P(uv+vec2(e,0.)),b=P(uv+vec2(0.,e));
 vNw=mat3(modelMatrix)*normalize(cross(a-p,b-p));vec4 w=modelMatrix*vec4(p,1.);vWp=w.xyz;vD=p.z;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: `uniform float t,sz;uniform vec3 sd;varying vec2 vUv;varying vec3 vNw,vWp;varying float vD;
void main(){
 vec2 q=(vUv-.5)*vec2(1.5,1.);
 vec3 red=vec3(.86,.1,.14),grn=vec3(.1,.5,.22),wht=vec3(.95,.94,.9),gold=vec3(.99,.73,.08);
 vec3 c=mix(grn,wht,smoothstep(.331,.336,vUv.y));c=mix(c,red,smoothstep(.664,.669,vUv.y));
 float r=length(q),ang=atan(q.x,q.y),s=fract(ang/6.2831853*21.+.5),d=abs(s-.5)*2.;
 float edge=r-(.138+.107*max(1.-d*1.1,0.)),mask=1.-smoothstep(-.002,.002,edge);
 c=mix(c,gold*(.82+.3*(1.-d)),mask);
 float bd=min(min(vUv.y,1.-vUv.y),1.-vUv.x);
 float th=smoothstep(.004,.001,abs(vUv.y-.3335))+smoothstep(.004,.001,abs(vUv.y-.6665))+smoothstep(.004,.0015,abs(bd-.012))*step(.5,fract(vUv.x*70.+vUv.y*70.));
 c*=1.-.22*th;c*=1.-.07*smoothstep(.02,.006,bd);c*=mix(.7,1.,smoothstep(0.,.015,vUv.x));
 vec3 N=normalize(vNw),V=normalize(cameraPosition-vWp);if(dot(N,V)<0.)N=-N;
 float weave=.94+.06*sin(vUv.x*900.)*sin(vUv.y*600.),ndl=dot(N,sd);
 vec3 sun=vec3(1.,.76,.48)*max(ndl,0.)*2.2;
 float fill=max(dot(N,normalize(vec3(.35,.45,.8))),0.)*.9;
 vec3 sky=mix(vec3(.22,.18,.15),vec3(.38,.48,.7),N.y*.5+.5)*.9;
 float ao=.6+.4*smoothstep(-.9,.7,vD);
 vec3 tr=vec3(1.,.72,.38)*pow(max(-ndl,0.),1.2)*1.3;
 float fres=pow(1.-max(dot(N,V),0.),3.);
 vec3 lit=c*((sun+fill*vec3(1.,.92,.8)+sky)*ao*weave+tr)+vec3(1.,.8,.5)*fres*.14*(.4+max(-ndl,0.))+vec3(1.,.8,.3)*.2*sz*mask;
 gl_FragColor=vec4(1.-exp(-lit*1.25),1.);}` });
const g = new THREE.Group(); g.scale.setScalar(3.6); g.position.set(22.1, topY + 40, 0); scene.add(g);
const flag = new THREE.Mesh(new THREE.PlaneGeometry(FW, FH, 160, 106), flagMat); flag.frustumCulled = false; g.add(flag);
const pole = new THREE.Mesh(new THREE.CylinderGeometry(.5, .75, 60, 24), new THREE.MeshPhongMaterial({ color: 0xdfe3e8, specular: 0xffffff, shininess: 120 }));
pole.position.set(0, topY + 27, 0); scene.add(pole);
const ball = new THREE.Mesh(new THREE.SphereGeometry(1.2, 28, 28), new THREE.MeshPhongMaterial({ color: 0xf0b93a, specular: 0xffffff, shininess: 90 }));
ball.position.set(0, topY + 57.8, 0); scene.add(ball);

/* light dust in the sun, pushed away by the pointer */
const NP = RM ? 120 : 800, pp = new Float32Array(NP * 3), ps = new Float32Array(NP);
for (let i = 0; i < NP; i++) { pp.set([(Math.random() - .5) * 90, (Math.random() - .5) * 50, (Math.random() - .5) * 90], i * 3); ps[i] = Math.random(); }
const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('s', new THREE.BufferAttribute(ps, 1));
const pts = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  vertexShader: `attribute float s;uniform float t,wind,pr;uniform vec2 m;varying float a;
void main(){vec3 p=position;p.y=mod(p.y+t*(.6+s)+25.,50.)-25.;p.x=mod(p.x+t*wind*(1.+s)+45.,90.)-45.;
 vec4 mv=modelViewMatrix*vec4(p,1.),c=projectionMatrix*mv;vec2 nd=c.xy/c.w;float dd=distance(nd,m);
 c.xy+=normalize(nd-m+.0001)*exp(-dd*6.)*.12*c.w;gl_Position=c;gl_PointSize=(2.+s*5.)*pr*(30./-mv.z);a=.25+.5*s;}`,
  fragmentShader: 'varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(1.,.85,.55,smoothstep(.5,0.,d)*a);}' }));
pts.frustumCulled = false; scene.add(pts);

/* directed camera: peaks -> clouds -> reveal -> orbit -> sun -> pull back */
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), Cf = V3(22.1, topY + 40, 0);
const O=(a,r,h)=>V3(Cf.x+Math.sin(a)*r,Cf.y+h,Cf.z+Math.cos(a)*r), lerp=(a,b,t)=>a+(b-a)*t, ez=x=>x*x*(3-2*x);
const ap=new THREE.CatmullRomCurve3([V3(-12,topY-20,170),V3(-46,topY-4,100),V3(-30,topY+20,80),O(.35,105,9),O(0,90,-12)],false,'centripetal');
let fovT=44;
function rig(p){
  const TAU=Math.PI*2;let fov=44;
  if(p<.4){ap.getPoint(p/.4,pos);look.lerpVectors(V3(-4,topY+34,0),Cf,sm(.08,.4,p));}
  else if(p<.72){const s=(p-.4)/.32,a=TAU*ez(s);pos.copy(O(a,90-21*Math.sin(Math.PI*s)+12*Math.sin(3*Math.PI*s),-12+48*Math.sin(Math.PI*s)));look.copy(Cf);}
  else if(p<.84){const s=ez((p-.72)/.12);pos.copy(O(TAU,lerp(90,36,s),lerp(-12,0,s)));look.copy(Cf);fov=lerp(44,28,s);}
  else{const s=ez((p-.84)/.16);pos.copy(O(TAU+s*2.4,lerp(36,270,s),lerp(0,150,s)));look.lerpVectors(Cf,V3(0,topY-10,0),s);fov=lerp(28,44,s);}
  if(Math.abs(fov-fovT)>.01){fovT=fov;cam.fov=fov;cam.updateProjectionMatrix();}
}
const pos = new THREE.Vector3(), look = new THREE.Vector3(), mt = { x: 0, y: 0 }, ms = { x: 0, y: 0 }; let gust = 0, beatI = -1, asp = 1

  /* ---------- per-frame update, driven from the Vue component ---------- */
  function update(now, { entered, t0, wind, scroll }) {
    const dt = Math.min((now - last) / 1000, .05); last = now; T += dt * (RM ? .2 : 1)
    const el = entered ? (now - t0) / 1000 : 0
    const rev = RM ? (entered ? 1 : 0) : sm(0, 1, el / 3.5), dolly = RM ? 1 : sm(0, 1, el / 6)
    pS += (scroll - pS) * Math.min(1, dt * (RM ? 20 : 3.2))
    const pC = clamp(pS / .82, 0, 1)
    const bi = Math.floor(pC * 7); if (bi !== beatI) { if (beatI >= 0) swell = .6; beatI = bi }
    ms.x += (mt.x - ms.x) * Math.min(1, dt * 3); ms.y += (mt.y - ms.y) * Math.min(1, dt * 3)
    gust *= Math.pow(.15, dt); swell *= Math.pow(.25, dt)
    U.wind.value += (.3 + wind * 1.2 + gust + Math.abs(scroll - pS) * 40 - U.wind.value) * Math.min(1, dt * 2)
    U.t.value = T; U.m.value.set(ms.x, ms.y)
    U.sz.value = sm(.68, .72, pC) * (1 - sm(.78, .82, pC))
    const sy = .09 + .11 * rev + .04 * pC; U.sd.value.set(-.25, sy, -.95).normalize(); sun.position.copy(U.sd.value).multiplyScalar(400)

    rig(pC)
    const k = zk * (asp < 1 ? 1 + (1 / asp - 1) * .55 : 1)
    pos.sub(look).multiplyScalar(k).add(look); pos.z += (1 - dolly) * 45
    pos.x += ms.x * 3 * (RM ? 0 : 1); pos.y += ms.y * 1.6 * (RM ? 0 : 1)
    if (!RM) { pos.x += Math.sin(T * .35) * 1.4; pos.y += Math.sin(T * .5 + 1) * .9 }
    pos.y = Math.max(pos.y, H(pos.x, pos.z) + 5)
    cam.position.copy(pos); { const ro = RM ? 0 : .04 * Math.sin(pC * 12.57) + ms.x * .02; cam.up.set(Math.sin(ro), Math.cos(ro), 0) } cam.lookAt(look)
    sky.position.copy(pos); pts.position.copy(pos)
    R.render(scene, cam)
    return { pS, rev, wind: U.wind.value, swell }
  }

  function resize() {
    const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, w < 700 ? 1.25 : 1.75)
    R.setPixelRatio(pr); R.setSize(w, h, false); asp = w / h; cam.aspect = asp; cam.updateProjectionMatrix(); U.pr.value = pr
  }
  const onMove = e => { const x = e.clientX / innerWidth * 2 - 1, y = -(e.clientY / innerHeight * 2 - 1); gust = Math.min(gust + Math.hypot(x - mt.x, y - mt.y) * 1.4, 1.2); mt.x = x; mt.y = y }
  const onWheel = e => { if (e.ctrlKey) { e.preventDefault(); zk = clamp(zk * (1 + e.deltaY * .004), .55, 1.4) } }
  let pd = 0
  const onTouch = e => { if (e.touches.length === 2) { const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); if (pd) zk = clamp(zk * pd / d, .55, 1.4); pd = d } }
  const onTouchEnd = () => { pd = 0 }
  const onLost = e => { e.preventDefault(); onFail && onFail() }
  addEventListener('resize', resize); addEventListener('pointermove', onMove)
  addEventListener('wheel', onWheel, { passive: false })
  addEventListener('touchmove', onTouch, { passive: true }); addEventListener('touchend', onTouchEnd)
  canvas.addEventListener('webglcontextlost', onLost)
  resize()

  function dispose() {
    if (disposed) return; disposed = true
    console.error = nativeError
    removeEventListener('resize', resize); removeEventListener('pointermove', onMove)
    removeEventListener('wheel', onWheel); removeEventListener('touchmove', onTouch); removeEventListener('touchend', onTouchEnd)
    canvas.removeEventListener('webglcontextlost', onLost)
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose() })
    R.dispose()
  }

  return { update, resize, dispose }
}
