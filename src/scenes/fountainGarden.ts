import * as THREE from 'three';
import { rng } from './types.ts';

// 远景按世界坐标布置，机位绕池时，近树、远树和灯柱有不同的视差。
export function addGarden(scene: THREE.Scene, uniforms: Record<string, THREE.IUniform>, seed: number, noise: string) {
  const random = rng(seed ^ 0x5e47a2);
  const centers: number[] = [], sizes: number[] = [];
  const cluster = (x: number, y: number, z: number, w: number, h: number, taper: number) => {
    centers.push(x, y, z, random());
    sizes.push(w, h, taper);
  };
  for (const [radius, count] of [[38, 82], [25, 58], [19, 95]]) {
    for (let i = 0; i < count; i++) {
      const a = (i + random() * 0.75) * 2 * Math.PI / count;
      const r = radius + random() * 3.5;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (radius === 19) {
        const h = 1.45 + 1.35 * random();
        cluster(x, h/2 - 0.26, z, 1.9 + random(), h/2 + 0.48, 0);
      } else {
        const h = (radius === 38 ? 5.6 : 3.9) + 4.1 * random() + 2.4 * Math.sin(a*5.0 + radius);
        if (i % 4 === 0 && radius === 25) {
          cluster(x, h*0.55, z, 0.8 + 0.6*random(), h*0.72, 0.74);
        } else {
          cluster(x, h*0.26, z, 0.12 + random()*0.14, h*0.45, -1);
          const width = 2.5 + 2.2*random();
          for (let j = 0; j < 7; j++) {
            const theta = j * 2.4;
            const spread = j/6;
            const size = width * (0.43 + 0.30 * random());
            cluster(x + Math.sin(theta)*width*spread, h*(0.76 - 0.30*spread + 0.12*random()),
              z + Math.cos(theta)*width*spread, size, size * (0.6 + 0.44*random()), 0.04);
          }
        }
      }
    }
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  geo.setAttribute('aCenter',new THREE.InstancedBufferAttribute(new Float32Array(centers),4));
  geo.setAttribute('aSize',new THREE.InstancedBufferAttribute(new Float32Array(sizes),3));
  geo.instanceCount = centers.length / 4;
  const trees = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms, vertexShader: TREE_VERT, fragmentShader: noise + TREE_FRAG, toneMapped: false, side: THREE.DoubleSide,
  }));
  trees.frustumCulled = false;
  scene.add(trees);

  // 黄铜灯座、磨砂玻璃与灯帽共用一条截面，光晕另绘，不遮挡前景。
  const profile = [[0.22,0], [0.22,0.09], [0.14,0.15], [0.11,0.20], [0.09,0.63],
    [0.17,0.70], [0.19,0.75], [0.13,0.78], [0.15,1.16], [0.22,1.18], [0.23,1.22], [0.04,1.35], [0,1.43]];
  const lampGeo = new THREE.LatheGeometry(profile.map(([x,y])=>new THREE.Vector2(x,y)),12);
  const lampCount = 24;
  const lamps = new THREE.InstancedMesh(lampGeo, new THREE.ShaderMaterial({
    uniforms, vertexShader: LAMP_VERT, fragmentShader: LAMP_FRAG, toneMapped: false,
  }), lampCount);
  const haloMat = new THREE.ShaderMaterial({
    vertexShader: HALO_VERT, fragmentShader: HALO_FRAG, uniforms,
    toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.7,3.7),haloMat,lampCount);
  for (let j = 0; j < lampCount; j++) {
    const angle = (j+0.5)*2*Math.PI/lampCount;
    const x = 15.99*Math.cos(angle), z = 15.99*Math.sin(angle);
    lamps.setMatrixAt(j,new THREE.Matrix4().makeTranslation(x,1.38,z));
    halos.setMatrixAt(j,new THREE.Matrix4().makeTranslation(x,2.35,z));
  }
  halos.renderOrder = 3;
  scene.add(lamps,halos);
}

const TREE_VERT = /* glsl */ `
attribute vec4 aCenter;
attribute vec3 aSize;
varying vec2 vLocal;
varying vec3 vWorld;
varying vec2 vSeed;
void main() {
  vLocal = position.xy;
  vSeed = vec2(aCenter.w, aSize.z);
  vec2 axis = normalize(vec2(aCenter.z,-aCenter.x));
  vWorld = aCenter.xyz + vec3(axis.x,0,axis.y)*position.x*aSize.x + vec3(0,position.y*aSize.y,0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.0);
}
`;

const TREE_FRAG = /* glsl */ `
uniform vec3 uSkyMid, uSkyHorizon, uFoliageDeep, uFoliageRim;
uniform float uCoverMood;
varying vec2 vLocal;
varying vec3 vWorld;
varying vec2 vSeed;
void main(){
  vec2 p = vLocal;
  float taper = vSeed.y;
  float r = length(vWorld.xz);
  vec3 haze = mix(vec3(0.045,0.062,0.105), uSkyHorizon,0.32);
  float fog = 0.05 + 0.49*smoothstep(17.0,46.0,r);
  vec3 col = vec3(0.009,0.008,0.009);
  if(taper < 0.0) {
    if(abs(p.x - 0.14*sin(p.y*2.7)) > 0.62 - 0.26*p.y) discard;
  } else {
    p.x /= max(0.15,1.0 - taper * (p.y*0.5 + 0.5));
    float d = length(p);
    if(d > 1.02) discard;
    vec2 q = vLocal*5.4 + vSeed.x*71.0;
    float bough = fbm3(q);
    float leaves = vnoise(q*6.5);
    float mass = 0.49*bough + 0.21*leaves;
    if(d > 0.46 + mass || (mass < 0.158 && d>0.57)) discard;
    float rim = smoothstep(0.48,0.96,d) * (0.48+0.46*p.y);
    float canopy = (0.09 + 0.52*mass + 0.38*vSeed.x) * (0.65+0.35*p.y);
    vec3 natural = mix(vec3(0.009,0.023,0.021),uFoliageDeep,0.38);
    col = natural * canopy + mix(uSkyMid,uFoliageRim,0.53) * (rim*0.17 + 0.12*bough*bough);
    float lamp = pow(max(0.0,0.5-0.5*cos(24.0*atan(vWorld.z,vWorld.x))),4.0);
    col += vec3(0.29,0.16,0.051) * lamp * exp(-abs(vWorld.y-2.1)*0.83 - abs(r-17.0)*0.42) * mass;
  }
  gl_FragColor = vec4(mix(col,haze,fog*(0.68+0.32*uCoverMood)),1.0);
}
`;

const LAMP_VERT = /* glsl */ `
varying vec3 vLocal, vNormal;
void main(){
  vLocal = position;
  vNormal = normal;
  gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position,1.0);
}
`;
const LAMP_FRAG = /* glsl */ `
varying vec3 vLocal, vNormal;
void main(){
  float y = vLocal.y;
  float post = smoothstep(0.80,0.96,cos(atan(vLocal.z,vLocal.x)*4.0));
  vec3 metal = vec3(0.085,0.054,0.035) * (0.54 + 0.56*vNormal.y + 0.3*vNormal.x);
  float glass = step(0.78,y)*(1.0-step(1.16,y));
  vec3 light = vec3(3.2,1.64,0.56) * (1.0 - 0.63*post);
  gl_FragColor = vec4(mix(metal,light,glass),1.0);
}
`;
const HALO_VERT = /* glsl */ `
varying vec2 vUv;
void main(){
  vUv = position.xy;
  vec4 mv = viewMatrix * instanceMatrix * vec4(0,0,0,1);
  mv.xy += position.xy;
  mv.z += 0.25;
  gl_Position = projectionMatrix * mv;
}
`;
const HALO_FRAG = /* glsl */ `
varying vec2 vUv;
void main(){
  float d = length(vUv);
  float glow = 0.65*exp(-d*5.2)+0.075*exp(-d*d*1.5);
  gl_FragColor = vec4(vec3(1.0,0.53,0.19),glow*(1.0-smoothstep(1.1,1.84,d)));
}
`;
