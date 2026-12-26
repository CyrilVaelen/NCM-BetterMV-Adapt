// 花坛喷泉的水路。每个喷口共用一份位置、落点和出水记录，水束、飞沫、倒影与池面共用同一条轨迹。
import * as THREE from 'three';
import { clamp01, lerp, rng, smooth } from './types.ts';
import { lastIndex, type Music } from '../director/music.ts';
import type { Section } from '../types.ts';

const TAU = 2 * Math.PI;
const RATE = 32;
const MAX_AGE = 2.5;
// 最长飞行时间外再留两侧插值样本，另留 0.5 秒给触水后的溅射。
const SAMPLES = RATE * (MAX_AGE + 0.5) + 3;
const CENTER_COUNT = 19;

export interface ArcLaunchEvent {
  t: number;
  note: number;
  ring: number;
  amp: number;
}

export function fountainEnergy(section: Section): number {
  const label = section.label;
  const drive = label === 'drop' ? 1 : label === 'chorus' ? 0.90
    : label === 'build' || label === 'pre' ? 0.68
    : label === 'intro' || label === 'break' || label === 'outro' ? 0.32 : 0.48;
  return clamp01(drive * 0.65 + section.energy * 0.35);
}

// 阀门在段落边界渐变。短段落在相邻两个边界各自只用半段时间。
function pressureAt(music: Music, t: number): number {
  const i = music.sectionIndex(t);
  const sections = music.a.sections;
  const s = sections[i];
  if (!s) return 0.48;
  const energy = fountainEnergy(s);
  const half = (a: Section, b: Section) => Math.min(0.72, (a.end - a.start) / 2, (b.end - b.start) / 2);
  if (i > 0 && t < (s.start + s.end) / 2) {
    const prev = sections[i - 1];
    const w = half(prev, s);
    if (w > 0 && t < s.start + w) return lerp(fountainEnergy(prev), energy, smooth(0.5 + (t - s.start) / (2 * w)));
  } else if (i + 1 < sections.length) {
    const next = sections[i + 1];
    const w = half(s, next);
    if (w > 0 && t > s.end - w) return lerp(energy, fountainEnergy(next), smooth(0.5 + (t - s.end) / (2 * w)));
  }
  return energy;
}

function makeNozzles() {
  const jets: { x: number; z: number; endX: number; endZ: number; radius: number; angle: number }[] = [];
  const ring = (count: number, start: number, end: number, offset: number, turn: number, radius: number) => {
    for (let i = 0; i < count; i++) {
      const a = i * TAU / count + offset;
      jets.push({ x: start * Math.cos(a), z: start * Math.sin(a),
        endX: end * Math.cos(a + turn), endZ: end * Math.sin(a + turn), radius, angle: a });
    }
  };
  ring(1, 0, 0, 0, 0, 0.138);
  ring(6, 0.52, 1.42, 0, 0, 0.072);
  ring(12, 1.10, 2.34, TAU / 24, 0, 0.047);
  ring(12, 6.75, 1.92, 0, 0.52, 0.054);
  ring(12, 4.45, 6.72, TAU / 24, -0.44, 0.041);
  ring(36, 7.86, 6.38, 0, 0, 0.034);
  return jets;
}
const jets = makeNozzles();

function arcFlight(slot: number, energy: number, beat: number): number {
  const wave = Math.sin(beat * 0.63 - jets[slot + CENTER_COUNT].angle * 2);
  return slot < 12 ? 1.02 + 0.62 * energy + 0.075 * wave : 0.74 + 0.51 * energy - 0.064 * wave;
}

export function arcLanding(music: Music, event: ArcLaunchEvent) {
  const slot = event.ring * 12 + event.note;
  const jet = jets[slot + CENTER_COUNT];
  // 与顶点着色器使用相同时间格、相同线性插值，旋律水包的峰值抵达水面时触发涟漪。
  const tick = Math.floor(event.t * RATE);
  const flight = (t: number) => {
    const sampleT = Math.min(t, music.duration);
    return arcFlight(slot, pressureAt(music, sampleT), music.beatPos(sampleT));
  };
  const duration = lerp(flight(tick / RATE), flight((tick + 1) / RATE), event.t * RATE - tick);
  return { x: jet.endX, z: jet.endZ, t: event.t + duration };
}

/** 以绝对曲时为索引的环形缓存。正常播放只补新的采样列，任意跳转可从曲目分析结果重建。 */
export class FountainWater {
  private readonly data = new Float32Array(jets.length * SAMPLES * 4);
  private readonly texture = new THREE.DataTexture(this.data, SAMPLES, jets.length, THREE.RGBAFormat, THREE.FloatType);
  private readonly head = { value: 0 };
  private readonly chroma = new Float32Array(12);
  private readonly accents = new Float32Array(24);
  private readonly times: Float64Array;
  private lastTick = -Infinity;

  constructor(scene: THREE.Scene, uniforms: Record<string, THREE.IUniform>, private music: Music,
    private events: ArcLaunchEvent[], private soft: boolean, seed: number) {
    this.times = Float64Array.from(events, e => e.t);
    const shared = { ...uniforms, uPressure: { value: this.texture }, uHead: this.head };
    const endpoints = new THREE.InstancedBufferAttribute(Float32Array.from(
      jets.flatMap(j => [j.x, j.z, j.endX, j.endZ])), 4);
    const sizes = new THREE.InstancedBufferAttribute(Float32Array.from(jets, j => j.radius), 1);
    const add = (name: string, geo: THREE.InstancedBufferGeometry, vert: string, frag: string, order: number) => {
      geo.setAttribute('aEnds', endpoints);
      geo.setAttribute('aRadius', sizes);
      geo.instanceCount = jets.length;
      const mat = new THREE.ShaderMaterial({
        vertexShader: WATER_COMMON + vert, fragmentShader: frag, uniforms: shared,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      });
      mat.forceSinglePass = true;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      scene.add(mesh);
    };
    const ribbon = buildRibbon();
    add('水流倒影', ribbon, '#define REFLECTED\n' + STREAM_VERT, REFLECTION_FRAG, 4);
    add('喷口与落水', buildPatches(), CONTACT_VERT, CONTACT_FRAG, 5);
    add('喷泉水束', ribbon, STREAM_VERT, STREAM_FRAG, 6);
    const random = rng(seed ^ 0x80b2a6);
    add('回落水珠', buildDrops(random, 512), DROP_VERT, DROP_FRAG, 7);
    // 高水柱滞空时间长，单独补足其采样数，外圈无需承担相同开销。
    const plume = buildDrops(random, 1120);
    add('池心飞沫', plume, DROP_VERT, DROP_FRAG, 7);
    plume.instanceCount = 7;
    this.update(0);
  }

  update(t: number): void {
    const tick = Math.floor(t * RATE);
    this.head.value = ((t * RATE) % SAMPLES + SAMPLES) % SAMPLES;
    if (tick === this.lastTick) return;
    const first = tick < this.lastTick ? tick - SAMPLES + 2 : Math.max(tick - SAMPLES + 2, this.lastTick + 2);
    for (let i = first; i <= tick + 1; i++) {
      this.writeSample(i / RATE, ((i % SAMPLES) + SAMPLES) % SAMPLES);
    }
    this.lastTick = tick;
    this.texture.needsUpdate = true;
  }

  private writeSample(time: number, column: number): void {
    const m = this.music;
    const t = Math.max(0, Math.min(time, m.duration));
    const energy = pressureAt(m, t);
    const beat = m.beatPos(t);
    const kick = m.pulse('kick', t, 0.25);
    const snare = m.pulse('snare', t, 0.21);
    m.chromaAt(t, this.chroma);
    const low = m.env('low', t), mid = m.env('mid', t), high = m.env('high', t);

    this.accents.fill(0);
    for (let i = lastIndex(this.times, time + 0.08); i >= 0; i--) {
      const ev = this.events[i];
      const age = time - ev.t;
      if (age > 0.24) break;
      const slot = ev.ring * 12 + ev.note;
      const value = ev.amp * Math.exp(-Math.pow(age / (age < 0 ? 0.036 : 0.105), 2));
      this.accents[slot] = Math.max(value, this.accents[slot]);
    }

    for (let i = 0; i < jets.length; i++) {
      const a = jets[i].angle;
      const slot = i - CENTER_COUNT;
      const chroma = this.chroma[(slot + 24) % 12];
      let flight: number, flow: number, accent: number;
      if (slot < 0) {
        const wave = Math.sin(beat * 0.96 - a * 2);
        flight = i === 0 ? 1.28 + 0.79 * energy + 0.085 * kick + 0.10 * low
          : i <= 6 ? 1.04 + 0.59 * energy + 0.055 * kick + 0.095 * wave
          : 0.69 + 0.50 * energy + 0.045 * snare - 0.10 * wave;
        if (this.soft) flight *= 0.92;
        flow = i === 0 ? 0.85 + 0.15 * energy : 0.22 + 0.48 * energy + 0.14 * wave + 0.26 * chroma;
        accent = i <= 6 ? kick : snare;
      } else if (slot < 24) {
        const chase = 0.5 + 0.5 * Math.sin(beat * 1.12 + (slot < 12 ? -a : a) * 2);
        flight = arcFlight(slot, energy, beat);
        accent = this.accents[slot];
        flow = (0.11 + 0.83 * energy + 0.42 * chroma) * (0.26 + 0.74 * chase) + 0.6 * accent;
      } else {
        const wave = Math.sin(6 * a - beat * 1.18);
        const env = slot % 3 === 0 ? low : slot % 3 === 1 ? mid : high;
        flight = 0.53 + 0.34 * energy + 0.09 * wave + 0.055 * Math.cos(3 * a + beat * 0.89);
        flow = 0.12 + 0.38 * energy + 0.19 * wave + 0.27 * env + 0.16 * chroma + 0.24 * snare;
        accent = snare;
      }
      const p = (i * SAMPLES + column) * 4;
      this.data[p] = Math.min(MAX_AGE - 0.06, flight);
      this.data[p + 1] = clamp01(flow);
      this.data[p + 2] = clamp01(accent);
      this.data[p + 3] = energy;
    }
  }
}

function buildRibbon(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry();
  const pos: number[] = [], indices: number[] = [];
  const segments = 112;
  for (let i = 0; i <= segments; i++) {
    const age = MAX_AGE * i / segments;
    pos.push(-1, age, 0, 1, age, 0);
    const k = 2 * i;
    if (i < segments) indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(indices);
  return geo;
}

function buildPatches(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry();
  // 每个顶点的 z 标记喷口或落点。
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    -1,-1,0, 1,-1,0, 1,1,0, -1,1,0, -1,-1,1, 1,-1,1, 1,1,1, -1,1,1,
  ], 3));
  geo.setIndex([0,1,2,0,2,3,4,5,6,4,6,7]);
  return geo;
}

function buildDrops(random: () => number, count: number): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry();
  const pos: number[] = [], seeds: number[] = [], indices: number[] = [];
  for (let i = 0; i < count; i++) {
    const phase = random(), angle = TAU * random(), size = random(), spread = random();
    const splash = i < 65 ? 1 : 0;
    for (let k = 0; k < 4; k++) {
      pos.push(k % 2 * 2 - 1, k < 2 ? -1 : 1, splash);
      seeds.push(phase, angle, size, spread);
    }
    const k = 4 * i;
    indices.push(k, k+1, k+2, k+2, k+1, k+3);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aDrop', new THREE.Float32BufferAttribute(seeds, 4));
  geo.setIndex(indices);
  return geo;
}

const WATER_COMMON = /* glsl */ `
attribute vec4 aEnds;
attribute float aRadius;
uniform sampler2D uPressure;
uniform float uHead;
uniform float uTime;
uniform float uViewHeight;

// 顶点取样使用精确的整列索引，无需浮点纹理线性过滤扩展。
vec4 pressure(float age) {
  float x = mod(uHead - age * ${RATE}.0, ${SAMPLES}.0);
  int i = int(floor(x)) % ${SAMPLES};
  vec4 a = texelFetch(uPressure, ivec2(i, gl_InstanceID), 0);
  vec4 b = texelFetch(uPressure, ivec2((i + 1) % ${SAMPLES}, gl_InstanceID), 0);
  return mix(a, b, fract(x));
}

vec4 landing(float since) {
  float duration = pressure(since).x;
  duration = pressure(since + duration).x;
  return pressure(since + duration);
}

float jetSeed() { return fract(float(gl_InstanceID) * 0.618034 + 0.17); }
bool plume() { return gl_InstanceID < ${CENTER_COUNT}; }

// 水平分速度由喷口到落点的直线距离决定，竖直方向按重力加速度回落。
vec3 pathAt(float age, float flight) {
  float s = age / flight;
  vec2 p = mix(aEnds.xy, aEnds.zw, s);
  return vec3(p.x, 4.905 * age * (flight - age), p.y);
}
vec3 velocityAt(float age, float flight) {
  vec2 v = (aEnds.zw - aEnds.xy) / flight;
  return vec3(v.x, 4.905 * (flight - 2.0 * age), v.y);
}
vec3 surfaceProjection(vec3 p) {
  return mix(cameraPosition, p, cameraPosition.y / max(0.01, cameraPosition.y - p.y));
}
`;

const STREAM_VERT = /* glsl */ `
varying vec4 vStream;
varying vec4 vLight;
varying vec3 vWorld;
void main() {
  float age = position.y;
  vec4 state = pressure(age);
  float s = age / state.x;
  vec3 p = pathAt(min(age, state.x), state.x);
  vec3 v = velocityAt(age, state.x);
  float seed = jetSeed();
  float c = plume() ? 1.0 : 0.0;
  float flow = state.y;
  float width = aRadius * (0.54 + 0.59 * flow) * (1.0 + s * (1.4 + 2.7 * c));
  float time = (uTime - age) * 23.0 + seed * 86.0;
  p.xz += vec2(sin(time), cos(time * 1.23)) * width * 0.18 * smoothstep(0.0, 0.5, s);
  vec3 viewDir = normalize(cameraPosition - p);
  vec3 across = cross(v, viewDir);
  vec3 side = across / max(length(across), 0.001);
  float pixel = max(0.001, length(cameraPosition - p) / (projectionMatrix[1][1] * uViewHeight));
  vStream = vec4(position.x, s, age, seed);
  vLight = vec4(flow, state.z, c, clamp(width / (1.8 * pixel), 0.0, 1.0));
#ifdef REFLECTED
  p.y = -p.y;
  p = surfaceProjection(p);
  vec2 transverse = normalize(vec2(viewDir.z, -viewDir.x) + vec2(0.00001));
  p.xz += transverse * position.x * (width + 0.16 + 0.28 * sin(3.14159 * min(1.0,s)));
  p.y = 0.002;
#else
  p += side * position.x * max(width, pixel * 1.8);
#endif
  if (s > 1.0) p.y = -0.005;
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const NOISE = /* glsl */ `
float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031,0.1030,0.0973));
  q += dot(q,q.yzx + 33.33);
  return fract((q.x+q.y)*q.z);
}
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);
}
`;

const STREAM_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uWaterGlow, uFoamWhite, uWaterDeep;
varying vec4 vStream;
varying vec4 vLight;
varying vec3 vWorld;
${NOISE}
void main() {
  float x = vStream.x, s = vStream.y, age = vStream.z;
  float flow = vLight.x, pulse = vLight.y, c = vLight.z;
  float decay = 1.0 - smoothstep(0.24 - 0.13*c, 0.98 - 0.585*c, s);
  if(decay < 0.005 || vWorld.y < 0.0) discard;
  vec2 q = vec2(x * 3.7 + vStream.w * 83.0, (age - uTime) * 20.0);
  float n = noise2(q) * 0.65 + noise2(q*2.73) * 0.35;
  float breakup = smoothstep(0.06,0.56 - 0.23*c,s);
  float d = abs(x + 0.34 * (n - 0.5));
  float edge = 1.0 - smoothstep(0.18 + 0.18*n, 1.0, d);
  float body = mix(0.78 + 0.22*n, smoothstep(0.21, 0.80, n), breakup);
  float alpha = edge * body * decay * (0.28 + 0.56 * flow) * vLight.w;
  alpha *= smoothstep(0.02, 0.26, flow) * smoothstep(0.5, 1.9, distance(cameraPosition,vWorld));
  float sheen = smoothstep(0.44,0.87,n + 0.14*x);
  float glint = exp(-35.0*pow(abs(x - 0.38 + (n-0.5)*0.8), 2.0));
  vec3 deep = mix(uWaterDeep, uWaterGlow, 0.26 + 0.36 * exp(-age*6.0));
  vec3 col = mix(deep, uFoamWhite, 0.16 + 0.68*sheen + 0.12*c);
  col += uFoamWhite * (glint * (0.30 + sheen) + 0.34 * pulse + 0.16 * flow);
  gl_FragColor = vec4(col, alpha);
}
`;

const REFLECTION_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uWaterGlow;
varying vec4 vStream;
varying vec4 vLight;
varying vec3 vWorld;
${NOISE}
void main() {
  if (vStream.y > 1.0 || length(vWorld.xz) > 8.44) discard;
  vec2 v = normalize(cameraPosition.xz - vWorld.xz);
  vec2 q = vec2(dot(vWorld.xz,vec2(v.y,-v.x)),dot(vWorld.xz,v));
  float wave = noise2(q*vec2(6.0,27.0)+vec2(0.0,uTime*3.0));
  float flicker = noise2(q*vec2(13.0,56.0)-uTime*4.0);
  float d = vStream.x + (wave-0.5) * 1.8;
  float glancing = 1.0 - normalize(cameraPosition - vWorld).y;
  float a = exp(-d*d*8.0) * (1.0-smoothstep(0.58,1.0,abs(vStream.x)));
  a *= vLight.x * (0.08 + 0.55 * glancing) * smoothstep(0.21,0.89,flicker);
  a *= 1.0 - smoothstep(0.32, 1.0 - 0.44*vLight.z, vStream.y);
  gl_FragColor = vec4(mix(uWaterGlow,vec3(0.94,0.98,1.0),0.55),a);
}
`;

const DROP_VERT = /* glsl */ `
attribute vec4 aDrop;
varying vec2 vDisc;
varying vec3 vDrop;
void main(){
  float seed = jetSeed();
  float phase = fract(aDrop.x + seed*7.13);
  float angle = aDrop.y + seed*40.0;
  float size = aDrop.z, spread = aDrop.w;
  float c = plume() ? 1.0 : 0.0;
  vec2 dir = vec2(cos(angle),sin(angle));
  float delta = 0.963 + 0.054 * fract(aDrop.y * 7.42 + seed);
  float lifetime = (gl_InstanceID < 7 ? 2.5 : (plume() ? 1.55 : (gl_InstanceID < 31 ? 1.85 : (gl_InstanceID < 43 ? 1.4 : 1.08))));
  float age = fract(uTime / lifetime + phase) * lifetime;
  vec4 state;
  vec3 p, v;
  float opacity;
  float radius;
  // 水雾与可辨的水珠沿同一条轨迹扩散，避免雾层随着镜头平移。
  bool mist = aDrop.z < mix(0.055,0.12,c);
  if (position.z > 0.5) {
    // 水面二次溅射，不让粒子穿过池面后继续滑行。
    float flight = (0.13 + 0.28 * spread) * (0.72 + 0.28*c);
    age = fract(uTime / flight + phase) * flight;
    state = landing(age);
    float r = aRadius * (1.0 + 1.8 * size) + age * (0.38 + size);
    vec2 xz = aEnds.zw + dir * r;
    p = vec3(xz.x, 4.905 * age * (flight-age), xz.y);
    v = vec3(dir.x, 4.905 * (flight-2.0*age), dir.y);
    opacity = smoothstep(0.0,0.12,age/flight) * (1.0-smoothstep(0.80,1.0,age/flight));
    radius = 0.006 + 0.009 * size;
  } else {
    state = pressure(age);
    float flight = state.x * delta;
    float s = age / flight;
    if (s >= 1.0) { gl_Position = vec4(2.0,2.0,2.0,1.0); return; }
    p = pathAt(age,flight);
    v = velocityAt(age,flight);
    // 射流破碎后偏离中心线。主柱顶部向四周抛开，水拱下落时逐渐散成扇形。
    float drift = spread*spread * (0.30 + 0.50*c) * (0.65 + 0.35*state.w);
    p.xz += dir * (aRadius * (0.24 + spread) + drift * age * smoothstep(0.06,0.76,s));
    v.xz += dir * drift;
    opacity = smoothstep(0.02,0.36,s) * (1.0-smoothstep(0.94,1.0,s));
    opacity *= (0.88 - 0.46*spread) * (0.58 + 0.46*size);
    radius = (0.004 + 0.010 * size) * (0.80 + aRadius * 5.1);
  }
  if (mist) {
    radius = (0.11 + 0.26 * spread) * (0.65 + 0.65 * c);
    opacity *= mix(0.085,0.020,c) * (0.52 + 0.48 * spread);
    p.xz += dir*age*0.14;
  }
  vec4 mv = viewMatrix * vec4(p,1.0);
  vec2 velocity = (mat3(viewMatrix)*v).xy;
  float speed = length(velocity);
  vec2 along = speed > 0.001 ? velocity/speed : vec2(0,1);
  vec2 across = vec2(-along.y,along.x);
  float pixel = max(0.0001,-mv.z/(projectionMatrix[1][1]*uViewHeight));
  float w = max(radius, 1.36 * pixel);
  float h = w + min(0.125, speed * (0.006 + size*0.009));
  mv.xy += along * (position.y*h) + across * (position.x*w);
  float flow = smoothstep(0.04,0.33,state.y) * (0.25 + 0.62*state.y);
  vDisc = position.xy;
  vDrop = vec3(opacity * flow * sqrt(radius/w) * smoothstep(0.55,2.0,-mv.z),mist ? -1.0 : size,state.z);
  gl_Position = projectionMatrix * mv;
}
`;

const DROP_FRAG = /* glsl */ `
uniform vec3 uWaterGlow,uFoamWhite;
uniform float uHatSparkle;
varying vec2 vDisc;
varying vec3 vDrop;
void main(){
  float r2 = dot(vDisc,vDisc);
  if(r2>1.0) discard;
  if(vDrop.y < 0.0) {
    gl_FragColor = vec4(mix(uWaterGlow,uFoamWhite,0.36), vDrop.x*exp(-3.3*r2)*(1.0-r2));
    return;
  }
  float spec = exp(-4.5*dot(vDisc+vec2(0.26,0.18),vDisc+vec2(0.26,0.18)));
  vec3 col = mix(uWaterGlow,uFoamWhite,0.52+0.38*vDrop.y);
  col *= 0.38 + spec*(0.60+0.52*uHatSparkle) + 0.27*vDrop.z;
  gl_FragColor = vec4(col,vDrop.x*(1.0-smoothstep(0.12,1.0,r2)));
}
`;

const CONTACT_VERT = /* glsl */ `
varying vec2 vUv;
varying vec4 vContact;
void main() {
  float kind = position.z;
  vec4 state = kind > 0.5 ? landing(0.0) : pressure(0.0);
  float width = kind > 0.5 ? 0.57 + 4.0*aRadius : 0.32 + 2.6*aRadius;
  vec2 xz = mix(aEnds.xy,aEnds.zw,kind) + position.xy*width;
  vUv = position.xy;
  vContact = vec4(state.y,state.z,jetSeed(),kind);
  gl_Position = projectionMatrix * viewMatrix * vec4(xz.x,0.008,xz.y,1.0);
}
`;

const CONTACT_FRAG = /* glsl */ `
uniform vec3 uFoamWhite,uWaterGlow;
uniform float uTime;
varying vec2 vUv;
varying vec4 vContact;
${NOISE}
void main() {
  float r = length(vUv);
  if(r > 1.0) discard;
  float flow = vContact.x;
  float t = uTime + vContact.z * 23.0;
  vec2 grain = vUv * 13.0 - t*1.9;
  float eddy = noise2(grain) * 0.62 + noise2(grain*2.4+t*6.0)*0.38;
  if(vContact.w < 0.5) {
    // 喷嘴周围的暗金属圈、窄边高光与水下灯透光。
    float collar = 1.0 - smoothstep(0.23,0.27,r);
    float lip = 1.0 - smoothstep(0.0,0.05,abs(r-0.21));
    float light = exp(-5.4*r*r) * flow;
    vec3 col = mix(uWaterGlow,vec3(0.022,0.036,0.044),collar);
    col += vec3(0.62,0.53,0.37)*lip*(0.58+vUv.y*1.6);
    col += mix(uWaterGlow,uFoamWhite,0.45) * exp(-r*r*125.0)*flow*1.7;
    gl_FragColor = vec4(col,max(collar*0.93,light*0.49));
  } else {
    float d = r + (eddy-0.5)*0.23;
    float ring = sin(d*31.0 - t*12.0);
    float foam = exp(-d*d*12.0) * (0.34 + 0.87*eddy);
    float ripple = pow(max(0.0,ring),4.0)*(1.0-smoothstep(0.15,1.0,r))*0.36;
    float a = (foam + ripple) * clamp(flow + 0.46*vContact.y,0.0,1.0);
    vec3 col = mix(uWaterGlow,uFoamWhite,0.58+0.38*eddy)*(0.55+eddy);
    gl_FragColor = vec4(col,min(0.76*a,0.70));
  }
}
`;
