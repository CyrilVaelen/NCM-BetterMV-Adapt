// 花坛喷泉。池底封面与双层花坛保留原始色调，喷流按出水时刻的压力做弹道运动。
import { addGarden } from './fountainGarden.ts';
import { arcLanding, fountainEnergy, FountainWater, type ArcLaunchEvent } from './fountainWater.ts';
import * as THREE from 'three';
import type { FrameCtx, MvScene, SceneInit, Shot } from './types.ts';
import { clamp01, inOutCubic, lerp, rng } from './types.ts';
import { blendCameraPose, poseLookAt, stableShotSeed } from './cameraBlend.ts';
import { LyricRig } from './lyricRig.ts';
import { voiceFaces } from './lyricBlock.ts';
import { lastIndex, type Music } from '../director/music.ts';
import type { Palette } from '../render/palette.ts';
import { colorFromHsl, extractCoverTone, linearVec3FromHsl, tuneCoverStop } from './coverTone.ts';

// 旋律最短间隔 85ms，最长寿命 3.876s，加上内外圈飞行时差约 1.04s；另有 21 条底鼓涟漪。
const MAX_RIPPLES = 80;
/** 单个池面涟漪最长生命周期上界（秒），用于历史事件二分扫描快速截止 */
const MAX_RIPPLE_LIFE = 4.8;
/** 花坛双层花海最大并发底鼓环形绽放光浪数量（覆盖 1.72s 寿命内全部 220ms 间隔底鼓） */
const MAX_KICK_WAVES = 8;
/** 水池水面半径与池底琉璃封面半径（世界单位） */
const POOL_RADIUS = 8.55;
const MEDALLION_RADIUS = 5.32;
const CAM_FOV = 48;

interface SplashRippleEvent {
  /** 涟漪起始时刻（秒） */
  t: number;
  /** 池面世界坐标 X */
  x: number;
  /** 池面世界坐标 Z */
  z: number;
  /** 最大扩散半径 */
  maxRadius: number;
  /** 振幅（已烘焙激发时刻段落情绪增益，生命周期内恒定不跳变） */
  amp: number;
  /** 衰减时间常数 */
  tau: number;
  /** 空间波数 */
  freq: number;
  /** 完整平滑消隐寿命（秒），到达时包络严格连续归零 */
  life: number;
}

/** 计算专辑封面整体感知明度（0..1），使天幕、庭院环境光与石材明暗完全贴合封面气质 */
function computeCoverLuminance(pixels: Uint8ClampedArray, fallbackLight: boolean): number {
  if (!pixels || pixels.length < 16) return fallbackLight ? 0.68 : 0.28;
  const totalPx = pixels.length >> 2;
  const step = Math.max(1, Math.floor(totalPx / 2048));
  let sum = 0;
  let count = 0;
  for (let p = 0; p < totalPx; p += step) {
    const idx = p << 2;
    const r = pixels[idx] / 255;
    const g = pixels[idx + 1] / 255;
    const b = pixels[idx + 2] / 255;
    sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    count++;
  }
  return count > 0 ? sum / count : 0.35;
}

/** 预提取全曲抛物线水拱发射事件、落水涟漪与花坛底鼓光浪时间轴（100% 确定性纯函数） */
function buildFountainEvents(music: Music, seed: number): {
  arcEvents: ArcLaunchEvent[];
  ripples: SplashRippleEvent[];
  rippleTimes: Float64Array;
  kickWaveTimes: Float64Array;
} {
  const random = rng((seed ^ 0x5f09a41c) >>> 0);
  const arcEvents: ArcLaunchEvent[] = [];
  const ripples: SplashRippleEvent[] = [];
  const kickWaves: number[] = [];

  const sectionGainAt = (eventT: number): number => {
    const clampedT = Math.max(0, Math.min(Math.max(0, music.duration - 1e-3), eventT));
    return 0.72 + 0.35 * fountainEnergy(music.section(clampedT));
  };

  const leadHits = music.roleHits('lead', 0, music.duration);
  const synthHits = music.roleHits('synthStab', 0, music.duration);
  const keyHits = music.hitsBetween('keys', 0, music.duration);
  const bassHits = music.roleHits('bassStab', 0, music.duration);

  const melodicRaw: Array<{ t: number; s: number; ring: number }> = [];
  for (const [t, s] of leadHits) if (s >= 0.18) melodicRaw.push({ t, s: s * 1.08, ring: 0 });
  for (const [t, s] of synthHits) if (s >= 0.18) melodicRaw.push({ t, s: s * 0.96, ring: 1 });
  for (const [t, s] of keyHits) if (s >= 0.20) melodicRaw.push({ t, s: s * 0.90, ring: 0 });
  if (melodicRaw.length < 16) {
    for (const [t, s] of bassHits) if (s >= 0.20) melodicRaw.push({ t, s: s * 0.85, ring: 1 });
    for (const [t, s] of music.a.hits.accent ?? []) if (s >= 0.22) melodicRaw.push({ t, s: s * 0.85, ring: 0 });
  }
  melodicRaw.sort((a, b) => a.t - b.t);

  let lastT = -1;
  let seq = 0;
  for (const item of melodicRaw) {
    if (item.t - lastT < 0.085) continue;
    lastT = item.t;
    const pitch = music.pitchAt(item.t);
    const note = ((pitch.note % 12) + 12) % 12;
    const ring = (seq + item.ring) % 2;
    seq++;
    const amp = Math.min(1.2, 0.48 + 0.65 * item.s);
    const event = { t: item.t, note, amp, ring };
    arcEvents.push(event);
    const { x, z, t: landT } = arcLanding(music, event);
    const tau = 0.78 + 0.24 * random();
    ripples.push({
      t: landT,
      x, z,
      maxRadius: 2.5 + 1.5 * item.s + 0.4 * random(),
      amp: (0.44 + 0.42 * item.s) * sectionGainAt(landT),
      tau,
      freq: 5.6 + 1.8 * random(),
      life: tau * 3.8,
    });
  }

  // 底鼓在池心主水柱基座激起宽幅扩张重力波，并同步触发双层花坛环形绽放光浪
  let lastKickRipple = -1;
  for (const [t, s] of music.a.hits.kick ?? []) {
    if (s < 0.26 || t - lastKickRipple < 0.22) continue;
    lastKickRipple = t;
    kickWaves.push(t);
    const tau = 1.08;
    ripples.push({
      t,
      x: (random() - 0.5) * 0.35,
      z: (random() - 0.5) * 0.35,
      maxRadius: 7.8,
      amp: (0.56 + 0.36 * s) * sectionGainAt(t),
      tau,
      freq: 3.6,
      life: tau * 4.2,
    });
  }

  ripples.sort((a, b) => a.t - b.t);
  return {
    arcEvents,
    ripples,
    rippleTimes: Float64Array.from(ripples, r => r.t),
    kickWaveTimes: Float64Array.from(kickWaves),
  };
}

// ── 程序化高精度几何体构建 ─────────────────────────────────────────────────────────────────────────────────────────

/** 构建单朵双层 11 瓣杯状曲面花朵几何体（含内圈 5 瓣、外圈 6 瓣与中心花蕊，带自定义 aPetal 属性） */
function buildSculptedFlowerGeometry(): THREE.InstancedBufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const petalMeta: number[] = []; // x: u(-1..1), y: v(0..1 根到尖), z: 层级(0外瓣, 1内瓣, 2花蕊)
  const indices: number[] = [];

  const addPetal = (angle: number, length: number, width: number, lift: number, curl: number, layer: number) => {
    const base = positions.length / 3;
    const rows = 4; // 0..3
    const cols = 3; // 左、中脊、右
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);

    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      // 花瓣宽度呈饱满水滴形：中部鼓起、尖端柔润收拢
      const wProfile = Math.sin(Math.pow(v, 0.72) * Math.PI * 0.92) * width + 0.018 * (1 - v);
      // 纵向杯状托举与尖端优雅微卷
      const radial = 0.035 + v * length;
      const yCurve = lift * Math.sin(v * Math.PI * 0.68) - curl * v * v * v + 0.02;

      for (let c = 0; c < cols; c++) {
        const u = (c / (cols - 1)) * 2 - 1; // -1, 0, +1
        // 横向内凹成碗状花瓣，拒绝扁平纸片感
        const cup = (1 - u * u) * -0.022 * Math.sin(v * Math.PI) + Math.abs(u) * 0.018 * (1 - v * 0.4);
        const lx = radial * ca - u * wProfile * sa;
        const lz = radial * sa + u * wProfile * ca;
        const ly = yCurve + cup;
        positions.push(lx, ly, lz);

        // 光滑解析法线（略微向外上方舒展，强化边缘次表面透光）
        const nx = ca * 0.32 - sa * u * 0.28;
        const nz = sa * 0.32 + ca * u * 0.28;
        const ny = 0.88 - 0.25 * v;
        const inv = 1 / Math.hypot(nx, ny, nz);
        normals.push(nx * inv, ny * inv, nz * inv);
        petalMeta.push(u, v, layer);
      }
    }

    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const i0 = base + r * cols + c;
        const i1 = i0 + 1;
        const i2 = i0 + cols;
        const i3 = i2 + 1;
        indices.push(i0, i2, i1, i1, i2, i3);
      }
    }
  };

  // 外圈 6 瓣舒展托底
  for (let k = 0; k < 6; k++) {
    addPetal((k / 6) * Math.PI * 2, 0.22, 0.105, 0.095, 0.038, 0);
  }
  // 内圈 5 瓣杯状错位簇拥
  for (let k = 0; k < 5; k++) {
    addPetal((k / 5) * Math.PI * 2 + 0.31, 0.165, 0.086, 0.135, 0.015, 1);
  }

  // 中心饱满花蕊冠（6 边形微凸圆顶）
  const centerIdx = positions.length / 3;
  positions.push(0, 0.085, 0);
  normals.push(0, 1, 0);
  petalMeta.push(0, 0, 2);
  const stamenSegs = 6;
  for (let k = 0; k <= stamenSegs; k++) {
    const a = (k / stamenSegs) * Math.PI * 2;
    positions.push(Math.cos(a) * 0.052, 0.052, Math.sin(a) * 0.052);
    normals.push(Math.cos(a) * 0.45, 0.89, Math.sin(a) * 0.45);
    petalMeta.push(0, 1, 2);
  }
  for (let k = 0; k < stamenSegs; k++) {
    indices.push(centerIdx, centerIdx + 1 + k + 1, centerIdx + 1 + k);
  }

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('aPetal', new THREE.Float32BufferAttribute(petalMeta, 3));
  geo.setIndex(indices);
  return geo;
}

/** 构建单簇 5 叶弧形舒展草本绿植衬底几何体 */
function buildFoliageClusterGeometry(): THREE.InstancedBufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const leafUv: number[] = []; // u, v
  const indices: number[] = [];

  const blades = 5;
  for (let b = 0; b < blades; b++) {
    const base = positions.length / 3;
    const angle = (b / blades) * Math.PI * 2 + (b % 2) * 0.22;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const len = 0.34 + (b % 3) * 0.06;
    const wid = 0.085;
    const archH = 0.16 + (b % 2) * 0.05;

    const rows = 5;
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      // 叶片中部舒展饱满，叶尖自然收尖至 0，彻底消除方形截断感
      const w = Math.sin(Math.pow(v, 0.62) * Math.PI) * wid * (1 - 0.15 * v);
      const dist = 0.02 + v * len;
      const y = archH * Math.sin(v * Math.PI * 0.76) - 0.045 * v * v;
      for (let s = -1; s <= 1; s += 2) {
        const lx = dist * ca - s * w * sa;
        const lz = dist * sa + s * w * ca;
        positions.push(lx, y, lz);
        const nx = ca * 0.25 - sa * s * 0.28;
        const nz = sa * 0.25 + ca * s * 0.28;
        const ny = 0.90;
        const inv = 1 / Math.hypot(nx, ny, nz);
        normals.push(nx * inv, ny * inv, nz * inv);
        leafUv.push(s * 0.5 + 0.5, v);
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      const i0 = base + r * 2;
      indices.push(i0, i0 + 2, i0 + 1, i0 + 1, i0 + 2, i0 + 3);
    }
  }

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(leafUv, 2));
  geo.setIndex(indices);
  return geo;
}

/** 构建单朵微弧面水滴形飘飞花瓣几何体（配合片元有机花瓣轮廓裁剪，消除多边形硬边） */
function buildSinglePetalGeometry(): THREE.InstancedBufferGeometry {
  const positions = [
    -0.052, 0.006, -0.068,
     0.052, 0.006, -0.068,
    -0.056, 0.016,  0.000,
     0.056, 0.016,  0.000,
    -0.048, -0.006, 0.068,
     0.048, -0.006, 0.068,
  ];
  const uvs = [0, 0, 1, 0, 0, 0.5, 1, 0.5, 0, 1, 1, 1];
  const indices = [0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5];
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 构建双层环绕石砌花坛与水池边沿旋转体几何体（从池壁 r=8.32 起步，彻底消除 r=0 极点退化三角形） */
function buildCourtyardStoneGeometry(): THREE.BufferGeometry {
  // 轮廓点：[radius, y, zone]  zone: 1=水池挑檐石栏, 2=隐藏洗墙灯槽, 3=花坛坡面植壤, 4=外围庭院石坪
  const profile: Array<[number, number, number]> = [
    [8.32, -0.38, 1],
    [8.46, -0.04, 1],
    [8.46, 0.22, 1],
    [8.43, 0.24, 1],
    [8.37, 0.26, 1],
    [8.36, 0.30, 1],
    [8.36, 0.38, 1],
    [8.40, 0.42, 1],
    [8.47, 0.43, 1],
    [8.92, 0.43, 1],
    [8.98, 0.41, 2],
    [9.06, 0.34, 3], // 一层花海内沿
    [11.78, 0.68, 3], // 一层花海外沿微抬坡面
    [11.88, 0.72, 1],
    [11.96, 1.06, 2], // 二层阶梯隐藏灯带
    [12.16, 1.16, 1],
    [12.30, 1.02, 3], // 二层花海内沿
    [15.82, 1.38, 3], // 二层花海外沿环抱坡面
    [16.05, 1.42, 1],
    [16.32, 0.92, 1],
    [16.55, -0.12, 4],
    [28.0, -0.18, 4],
    [56.0, -0.24, 4],
  ];

  const radialSegs = 192;
  const positions: number[] = [];
  const normals: number[] = [];
  const zones: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < profile.length; i++) {
    const [r, y, zone] = profile[i];
    const prev = profile[Math.max(0, i - 1)];
    const next = profile[Math.min(profile.length - 1, i + 1)];
    const dr = next[0] - prev[0];
    const dy = next[1] - prev[1];
    // 轮廓切线 (dr, dy) 的上外法线为 (-dy, dr)
    let nr = -dy;
    let ny = dr;
    const nl = Math.hypot(nr, ny) || 1;
    nr /= nl;
    ny /= nl;

    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const theta = u * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);
      positions.push(r * ct, y, r * st);
      normals.push(nr * ct, ny, nr * st);
      zones.push(zone);
      uvs.push(u * 12, r * 0.25);
    }
  }

  const ringStride = radialSegs + 1;
  for (let i = 0; i < profile.length - 1; i++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = i * ringStride + s;
      const b = a + ringStride;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aZone', new THREE.Float32BufferAttribute(zones, 1));
  geo.setIndex(indices);
  return geo;
}

// 池水、石材与植物共用的着色器函数。

const GLSL_NOISE = /* glsl */ `
float safePow(float b, float e) {
  return pow(max(b, 1e-5), e);
}
vec3 safeNorm(vec3 v) {
  float l = length(v);
  return l > 1e-5 ? v / l : vec3(0.0, 1.0, 0.0);
}
float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm3(vec2 p) {
  float v = 0.0;
  v += 0.55 * vnoise(p);
  v += 0.30 * vnoise(p * 2.07 + vec2(1.7, 9.2));
  v += 0.15 * vnoise(p * 4.13 + vec2(8.3, 2.8));
  return v;
}
// 双层平滑干涉水底光学焦散网（连续液态光网，无孤立噪点）
float waterCausticNet(vec2 p, float t) {
  vec2 q1 = p * 2.15 + vec2(t * 0.42, -t * 0.31);
  vec2 q2 = vec2(p.x * 1.65 - p.y * 1.48, p.x * 1.48 + p.y * 1.65) - vec2(t * 0.36, t * 0.44);
  float w1 = abs(sin(q1.x + 0.65 * sin(q1.y * 1.3)) + cos(q1.y + 0.65 * cos(q1.x * 1.2)));
  float w2 = abs(sin(q2.x + 0.55 * cos(q2.y * 1.4)) + cos(q2.y - 0.55 * sin(q2.x * 1.3)));
  float c1 = 1.0 - smoothstep(0.0, 0.52, w1 * 0.5);
  float c2 = 1.0 - smoothstep(0.0, 0.56, w2 * 0.5);
  return safePow(c1 * 0.58 + c2 * 0.42, 2.2);
}
`;

// 1. 暮色云层与远处天光。
const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vDir = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyHorizon;
uniform vec3 uMistGlow;
uniform float uTime;
uniform float uCoverMood;
varying vec3 vDir;
${GLSL_NOISE}
void main() {
  vec3 d = safeNorm(vDir);
  float elev = max(0.0,d.y);
  // 暮色天光留出暗部，让逆光水珠和林梢的轮廓可见。
  vec3 horizon = mix(vec3(0.22,0.22,0.27), uSkyHorizon, 0.52);
  vec3 mid = mix(vec3(0.026,0.052,0.102),uSkyMid,0.48);
  vec3 top = mix(vec3(0.008,0.015,0.043),uSkyTop,0.42);
  vec3 col = mix(horizon,mid,smoothstep(-0.08,0.30,elev));
  col = mix(col,top,smoothstep(0.12,0.57,elev));
  vec2 uv = d.xy * vec2(3.5,9.5) + vec2(d.z*1.8 + uTime*0.009,1.65);
  float clouds = fbm3(uv + fbm3(uv*0.6));
  float veil = smoothstep(0.31,0.88,clouds + 0.19*fbm3(uv*3.4));
  col *= 0.56 + 0.35*veil;
  vec3 sun = safeNorm(vec3(-0.48,0.14,-0.92));
  float g = max(0.0,dot(d,sun));
  col += mix(vec3(0.98,0.51,0.28),uMistGlow,0.35)
       * (0.24*safePow(g,14.0) + 0.42*safePow(g,135.0)) * (0.35+0.65*veil);
  col += mix(uMistGlow,vec3(0.84,0.82,0.88),0.45)*veil*exp(-elev*5.0)*0.16;
  col *= 0.66 + 0.25*uCoverMood;
  // 树干之间的林下阴影向远处雾色过渡，遮住庭院地面尽头。
  col = mix(mix(top,mid,0.34)*0.32, col, smoothstep(0.0,0.095,elev));
  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(10.0)), 1.0);
}
`;

// 2. 双层环形石砌花坛、湿润水岸石栏与隐藏洗墙灯带
const STONE_VERT = /* glsl */ `
attribute float aZone;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec2 vUv;
varying float vZone;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vec3 wn = mat3(modelMatrix) * normal;
  float nl = length(wn);
  vNormal = nl > 1e-5 ? wn / nl : vec3(0.0, 1.0, 0.0);
  vUv = uv;
  vZone = aZone;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const STONE_FRAG = /* glsl */ `
uniform vec3 uStoneDark;
uniform vec3 uStoneLight;
uniform vec3 uFoliageDeep;
uniform vec3 uWaterGlow;
uniform vec3 uPetalBright;
uniform float uTime;
uniform float uKickPunch;
uniform vec4 uKickWaves0;
uniform vec4 uKickWaves1;
uniform float uSidechain;
uniform vec4 uChroma0;
uniform vec4 uChroma1;
uniform vec4 uChroma2;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec2 vUv;
varying float vZone;
${GLSL_NOISE}

float evalKickRing(float r, float age, float invWidth, float decay) {
  if (age <= 0.0 || age >= 1.72) return 0.0;
  float waveR = 8.4 + age * 6.5;
  float dR = (r - waveR) * invWidth;
  float env = smoothstep(0.0, 0.025, age) * (1.0 - smoothstep(1.25, 1.72, age));
  return exp(-dR * dR) * exp(-age * decay) * env;
}

float evalKickWaves(float r, vec4 w0, vec4 w1, float invWidth, float decay) {
  float sum = evalKickRing(r, w0.x, invWidth, decay)
            + evalKickRing(r, w0.y, invWidth, decay)
            + evalKickRing(r, w0.z, invWidth, decay)
            + evalKickRing(r, w0.w, invWidth, decay)
            + evalKickRing(r, w1.x, invWidth, decay)
            + evalKickRing(r, w1.y, invWidth, decay)
            + evalKickRing(r, w1.z, invWidth, decay)
            + evalKickRing(r, w1.w, invWidth, decay);
  return min(sum, 1.35);
}

float chromaAtIdx(int idx) {
  if (idx < 4) return idx == 0 ? uChroma0.x : idx == 1 ? uChroma0.y : idx == 2 ? uChroma0.z : uChroma0.w;
  if (idx < 8) return idx == 4 ? uChroma1.x : idx == 5 ? uChroma1.y : idx == 6 ? uChroma1.z : uChroma1.w;
  return idx == 8 ? uChroma2.x : idx == 9 ? uChroma2.y : idx == 10 ? uChroma2.z : uChroma2.w;
}

float chromaByAngle(float ang) {
  float normA = fract(ang / 6.2831853 + 1.0) * 12.0;
  float fl = floor(normA);
  int idx = int(mod(fl, 12.0));
  int nextIdx = int(mod(fl + 1.0, 12.0));
  return mix(chromaAtIdx(idx), chromaAtIdx(nextIdx), fract(normA));
}

void main() {
  float r = length(vWorldPos.xz);
  float ang = atan(vWorldPos.z, vWorldPos.x);
  vec2 surface = vWorldPos.xz + vWorldPos.y * vec2(0.54,0.74);
  float grain = fbm3(surface * 8.2) + 0.35*vnoise(surface * 95.0);

  vec3 N = safeNorm(vNormal);
  vec3 V = safeNorm(cameraPosition - vWorldPos);
  vec3 L = safeNorm(vec3(0.0, 4.5, 0.0) - vWorldPos);
  float ndl = clamp(dot(N, L), 0.0, 1.0);

  vec3 baseCol = mix(uStoneDark, uStoneLight, 0.35 + 0.45 * clamp(N.y, 0.0, 1.0));
  baseCol = mix(baseCol,vec3(0.15,0.14,0.13),0.42) * (0.38 + 0.76*grain);
  float block = fract(ang * 48.0 / 6.2831853);
  float joint = 1.0 - smoothstep(0.003,0.017,min(block,1.0-block));
  baseCol *= (1.0 - 0.61*joint) * (0.78 + 0.28*hash21(vec2(floor(ang*48.0/6.2831853),1.3)));
  baseCol *= 0.46 + 0.54*smoothstep(0.03,0.40,vWorldPos.y);

  // 紧邻水池的挑檐石栏（r < 8.85）带有水雾浸润的湿石镜面光泽，与水面反光自然呼应
  if (vZone < 1.5 && r < 8.95) {
    vec3 skyKey = safeNorm(vec3(0.12, 0.68, -0.72));
    vec3 H = safeNorm(skyKey + V);
    float wetSpec = safePow(max(0.0, dot(N, H)), 28.0) * clamp(N.y, 0.0, 1.0);
    baseCol *= 0.90; // 湿润石材底色微沉，高光清亮
    baseCol += mix(vec3(0.95, 0.97, 1.0), uPetalBright, 0.25) * wetSpec * 0.28;
  }

  // 花坛植壤苔藓层（zone == 3）
  if (vZone > 2.5 && vZone < 3.5) {
    baseCol = mix(uFoliageDeep * 0.58, uStoneDark * 0.72, 0.28) * (0.82 + 0.35 * grain);
  }

  // 外围庭院环形石砖拼缝（zone == 4）
  if (vZone > 3.5) {
    float ringSeam = smoothstep(0.94, 0.995, cos(r * 5.2));
    float radSeam = smoothstep(0.96, 0.998, cos(ang * 24.0));
    baseCol *= 1.0 - 0.24 * max(ringSeam, radSeam);
    float fadeOut = 1.0 - 0.72*smoothstep(18.0, 48.0, r);
    baseCol *= fadeOut;
  }

  // 喷泉水光对石栏内壁的漫反射与水波焦散映照
  float poolLight = exp(-max(0.0, r - 8.4) * 0.36) * (0.35 + 0.65 * ndl);
  baseCol += mix(vec3(0.88, 0.94, 1.0), uWaterGlow, 0.55) * poolLight * (0.028 + 0.025 * uKickPunch)*(0.42+grain) * uSidechain;

  // 隐藏式阶梯洗墙灯带（zone == 2）与 12 音阶径向嵌灯槽
  float coveMask = 1.0 - clamp(abs(vZone - 2.0), 0.0, 1.0);
  float chromaVal = chromaByAngle(ang);
  float radialSlot = safePow(clamp(0.5 + 0.5 * cos(ang * 12.0), 0.0, 1.0), 18.0)
                   * smoothstep(8.5, 9.0, r) * (1.0 - smoothstep(15.6, 16.3, r));
  vec3 ledCol = mix(uWaterGlow, uPetalBright, 0.45);
  baseCol += ledCol * coveMask * (0.06 + 0.06 * chromaVal + 0.06 * uKickPunch) * uSidechain;
  float lamp = pow(max(0.0,0.5-0.5*cos(ang*24.0)),3.0);
  baseCol += vec3(0.32,0.17,0.054)*lamp*exp(-abs(r-16.0)*0.76);
  baseCol += ledCol * radialSlot * (0.025 + 0.14 * chromaVal) * (1.0 - clamp(abs(vZone - 1.0), 0.0, 1.0));

  // 底鼓向外扩散的多重环形流光波掠过双层石砌花坛（8 槽并发，新底鼓绝不截断旧光浪）
  float ringGlow = evalKickWaves(r, uKickWaves0, uKickWaves1, 1.0 / 0.85, 1.35);
  baseCol += uPetalBright * ringGlow * 0.062;

  gl_FragColor = vec4(clamp(baseCol, vec3(0.0), vec3(10.0)), 1.0);
}
`;

// 3. 真实光学镜面反光水池 + 三维喷泉摇曳倒影 + 水底琉璃封面清澈折射与焦散
const BASIN_VERT = /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const BASIN_FRAG = /* glsl */ `
uniform sampler2D uCover;
uniform int uZero;
uniform int uRippleCount;
uniform float uTime;
uniform float uFlow;
uniform float uKickPunch;
uniform float uHatSparkle;
uniform float uCenterSurge;
uniform float uSectionEnergy;
uniform float uSidechain;
uniform float uCoverMood;
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyHorizon;
uniform vec3 uMistGlow;
uniform vec3 uWaterDeep;
uniform vec3 uWaterGlow;
uniform vec3 uFoamWhite;
uniform vec3 uPetalPrimary;
uniform vec3 uPetalBright;
uniform vec4 uRippleA[${MAX_RIPPLES}]; // x, z, age, amp
uniform vec4 uRippleB[${MAX_RIPPLES}]; // maxRadius, freq, tau, life
uniform vec4 uChroma0;
uniform vec4 uChroma1;
uniform vec4 uChroma2;
varying vec3 vWorldPos;
${GLSL_NOISE}

float chromaAtIdx(int idx) {
  if (idx < 4) return idx == 0 ? uChroma0.x : idx == 1 ? uChroma0.y : idx == 2 ? uChroma0.z : uChroma0.w;
  if (idx < 8) return idx == 4 ? uChroma1.x : idx == 5 ? uChroma1.y : idx == 6 ? uChroma1.z : uChroma1.w;
  return idx == 8 ? uChroma2.x : idx == 9 ? uChroma2.y : idx == 10 ? uChroma2.z : uChroma2.w;
}

float chromaByAngle(float ang) {
  float normA = fract(ang / 6.2831853 + 1.0) * 12.0;
  float fl = floor(normA);
  int idx = int(mod(fl, 12.0));
  int nextIdx = int(mod(fl + 1.0, 12.0));
  return mix(chromaAtIdx(idx), chromaAtIdx(nextIdx), fract(normA));
}

// Trowbridge-Reitz GGX 微表面水面镜面高光分布函数
float ggxDistribution(vec3 N, vec3 H, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float ndh = max(0.0, dot(N, H));
  float denom = ndh * ndh * (a2 - 1.0) + 1.0;
  return a2 / max(3.14159265 * denom * denom, 1e-4);
}

// 多尺度真实液态水面重力波与微风细浪解析梯度场（平滑连续，切分出真实横向水波倒影条）
vec2 evalPoolLiquidWaves(vec2 xz, float r, float flow) {
  vec2 g = vec2(0.0);
  // 1) 主交叉液态涌浪（形成温润饱满的波面起伏）
  float p1 = xz.x * 1.85 + xz.y * 2.95 - flow * 2.35;
  g += vec2(1.85, 2.95) * cos(p1) * 0.0155;
  float p2 = -xz.x * 2.35 + xz.y * 3.30 - flow * 2.75;
  g += vec2(-2.35, 3.30) * cos(p2) * 0.0135;

  // 2) 池心主喷泉持续激起的径向荡漾环形水波
  vec2 radDir = r > 1e-3 ? xz / r : vec2(1.0, 0.0);
  float centerWave = cos(r * 5.2 - flow * 4.4) * smoothstep(0.25, 1.4, r) * exp(-r * 0.14);
  g += radDir * centerWave * (0.024 + 0.026 * uCenterSurge);

  // 3) 中高频微风鳞浪（为天光与喷泉反光赋予灵动细碎的液面闪烁，无任何静态颗粒感）
  float p3 = xz.x * 5.4 + xz.y * 7.8 + flow * 3.6;
  g += vec2(5.4, 7.8) * cos(p3) * 0.0046;
  float p4 = -xz.x * 7.2 + xz.y * 9.6 - flow * 4.2;
  g += vec2(-7.2, 9.6) * cos(p4) * 0.0034;
  return g;
}

void main() {
  vec2 xz = vWorldPos.xz;
  float r = length(xz);

  // 1. 构建真实三维液态水波梯度与法线（环境涌浪 + 水拱落水同心波包，纯靠法线高光与折射呈现，零粉笔白圈）
  float waveActivity = 0.43 + 0.18 * uSectionEnergy;
  vec2 grad = evalPoolLiquidWaves(xz, r, uFlow) * waveActivity;
  vec2 chop = vec2(vnoise(xz * 9.0 + uTime * 1.6), vnoise(xz.yx * 13.0 - uTime * 2.2));
  grad += (chop-0.5)*0.03;
  float splashFoam = 0.0;
  float waveCurvature = 0.0;

  for (int i = uZero; i < ${MAX_RIPPLES}; i++) {
    if (i >= uRippleCount) break;
    vec4 ra = uRippleA[i];
    if (ra.w <= 0.0005) continue;
    vec4 rb = uRippleB[i];
    float life = max(rb.w, 0.5);
    if (ra.z <= 0.0 || ra.z >= life) continue;

    vec2 dVec = xz - ra.xy;
    float dist = length(dVec);
    if (dist > rb.x + 0.85) continue;

    // 真实扩散波前包络：圆润的 2~3 圈同心水波凹凸，寿命尾段平滑归零以彻底杜绝截断瞬灭
    float rad = rb.x * (1.0 - exp(-ra.z / max(0.25, rb.z * 0.95)));
    float packetW = 0.34 + 0.26 * (rad / max(rb.x, 0.5));
    float dFront = dist - rad;

    if (abs(dFront) < packetW * 3.35) {
      float tailFade = 1.0 - smoothstep(0.68, 1.0, clamp(ra.z / life, 0.0, 1.0));
      float env = ra.w * exp(-(dFront * dFront) / (packetW * packetW))
                * exp(-ra.z / (rb.z * 1.45))
                * tailFade
                * smoothstep(0.0, 0.03, ra.z)
                * smoothstep(0.0, 0.14, dist);

      float phase = dFront * rb.y * 1.25;
      float waveCos = cos(phase);
      float waveSin = sin(phase);
      vec2 dir = dVec / max(dist, 1e-4);
      // 仅写入三维波面斜率，由真实光线反射与池底折射自然显现晶莹水环
      grad += dir * (waveCos * rb.y * 0.011 * env);
      waveCurvature += waveSin * env;
    }

    // 仅在水柱刚落入池面的极小核心点 (dist < 0.26m, age < 0.26s) 产生转瞬即逝的清透水花微沫
    if (ra.z < 0.26 && dist < 0.26) {
      float splashFade = 1.0 - smoothstep(0.18, 0.26, ra.z);
      float dropSplash = (1.0 - smoothstep(0.04, 0.24, dist)) * exp(-ra.z * 11.0) * splashFade * ra.w;
      splashFoam += dropSplash * 0.55;
    }
  }

  vec3 N = safeNorm(vec3(-grad.x, 1.0, -grad.y));
  vec3 V = safeNorm(cameraPosition - vWorldPos);
  float ndv = clamp(dot(N, V), 0.02, 1.0);

  // 2. 清澈深水斯涅尔折射（Snell's Refraction + 微光学色散 + 双层流动水底焦散光网）
  vec3 refr = refract(-V, N, 0.75);
  float waterDepth = 0.62;
  vec2 refrOffset = refr.xz * (waterDepth / max(0.26, -refr.y)) + grad * 0.32;
  vec2 floorXZ = xz + refrOffset;
  float rFloor = length(floorXZ);

  // 池底深翠/暗琉璃石底与流动水波焦散
  float floorDetail = fbm3(floorXZ * 1.6);
  vec3 floorCol = uWaterDeep * (0.48 + 0.28 * floorDetail);

  if (rFloor < ${MEDALLION_RADIUS.toFixed(2)} + 0.26) {
    vec2 baseUv = vec2(
      floorXZ.x / (${(MEDALLION_RADIUS * 2).toFixed(2)}) + 0.5,
      0.5 - floorXZ.y / (${(MEDALLION_RADIUS * 2).toFixed(2)})
    );
    // 水波斜率引发的细微清澈光学色散（波纹划过时边缘泛起晶莹水光折射感）
    vec2 disp = grad * 0.018;
    vec3 coverTex = vec3(
      texture2D(uCover, clamp(baseUv + disp, 0.004, 0.996)).r,
      texture2D(uCover, clamp(baseUv,        0.004, 0.996)).g,
      texture2D(uCover, clamp(baseUv - disp, 0.004, 0.996)).b
    );

    float innerMask = 1.0 - smoothstep(${MEDALLION_RADIUS.toFixed(2)} - 0.06, ${MEDALLION_RADIUS.toFixed(2)} + 0.03, rFloor);
    // 精致双圈水晶金属压环（无粗糙黑缝，完整保留专辑封面通透细腻质感）
    float ringBezel = exp(-safePow(abs(rFloor - ${MEDALLION_RADIUS.toFixed(2)}) / 0.055, 2.0))
                    + 0.48 * exp(-safePow(abs(rFloor - (${MEDALLION_RADIUS.toFixed(2)} - 0.20)) / 0.035, 2.0));

    // 水波凹凸带来的池底明暗聚光感，并对浅亮封面自动做水深浸润衰减，杜绝池心泛白过曝并突显水面波光反光
    float crestFocus = 1.0 + clamp(waveCurvature * 0.24, -0.16, 0.26);
    float coverWaterGain = mix(0.65, 0.40, uCoverMood) * (0.84 + 0.16 * uSidechain + 0.08 * uCenterSurge);
    vec3 medallionCol = coverTex * crestFocus * coverWaterGain;
    floorCol = mix(floorCol, medallionCol, innerMask);
    floorCol += mix(vec3(0.92, 0.96, 1.0), uPetalBright, 0.45) * ringBezel * (0.42 + 0.28 * uKickPunch);
  }

  // 池底柔和流动的水波光学焦散网 + 喷嘴水下射灯柔光
  float caustics = waterCausticNet(floorXZ, uFlow);
  float centerLamp = exp(-rFloor * rFloor * 0.34) * (0.28 + 0.52 * uCenterSurge) * mix(1.0, 0.42, uCoverMood);
  float cAngVal = chromaByAngle(atan(floorXZ.y, floorXZ.x));
  float ringLamp = (exp(-safePow(abs(rFloor - 6.75) / 0.62, 2.0)) + 0.75 * exp(-safePow(abs(rFloor - 4.45) / 0.55, 2.0)))
                 * (0.18 + 0.50 * cAngVal) * mix(1.0, 0.62, uCoverMood);

  vec3 crispAqua = mix(vec3(0.84, 0.93, 1.0), uWaterGlow, 0.42);
  floorCol += crispAqua * caustics * (0.042 + 0.052 * uCenterSurge + 0.04 * cAngVal) * mix(1.0, 0.68, uCoverMood) * uSidechain;
  floorCol += mix(uWaterGlow, crispAqua, 0.35) * (centerLamp * 0.12 + ringLamp * 0.085) * uSidechain;

  // 比尔-朗伯定律（Beer-Lambert）清澈水体透射吸收：视角越倾斜水程越长，呈现深邃通透的液态层次
  float opticalPath = waterDepth / max(0.28, -refr.y);
  vec3 waterTint = mix(uWaterDeep * 0.76, uWaterDeep * 1.10 + vec3(0.01, 0.025, 0.04), 0.45);
  float transmit = exp(-opticalPath * 0.32);
  vec3 underWater = mix(waterTint, floorCol, transmit);

  // 3. 根据液面法线求天光与岸边倒影。
  vec3 R = reflect(-V, N);
  vec3 reflDir = safeNorm(vec3(R.x, max(0.025, R.y), R.z));

  // 3a) 倒映天空渐变、流云与前方月华/霞光亮带
  float rElev = clamp(reflDir.y, 0.0, 1.0);
  vec3 reflSky = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.32, rElev));
  reflSky = mix(reflSky, uSkyTop, smoothstep(0.24, 0.82, rElev));
  float rAz = atan(reflDir.x, -reflDir.z);
  float rClouds = fbm3(vec2(rAz * 2.2 + uFlow * 0.035, rElev * 3.8 - uFlow * 0.015));
  reflSky += mix(uSkyHorizon, uMistGlow, 0.55) * smoothstep(0.40, 0.84, rClouds) * (1.0 - smoothstep(0.55, 0.95, rElev)) * 0.36;
  // 增强天空反射中的通透天光银辉，确保深暗封面下水面依然有清晰镜面反光对比
  vec3 skySheenCol = mix(vec3(0.76, 0.84, 0.96), mix(uMistGlow, vec3(1.0), 0.48), 0.62);
  float backSlope = clamp(-grad.y * 4.5 + length(grad) * 1.8, 0.0, 1.0);
  reflSky = mix(reflSky * 0.36, skySheenCol * 0.31, 0.11 + 0.67 * backSlope);

  // 镜像水束由同一喷口的弹道单独投影到池面。
  // 池边花坛和灯具的近岸倒影
  float tBankPlane = 0.85 / max(0.08, reflDir.y);
  vec2 bankHitXZ = xz + reflDir.xz * tBankPlane;
  float bankHitR = length(bankHitXZ);
  float bankMask = smoothstep(8.2, 9.6, bankHitR) * (1.0 - smoothstep(14.5, 18.0, bankHitR));
  vec3 bankReflCol = mix(uPetalPrimary, uPetalBright, 0.5 + 0.5 * sin(atan(bankHitXZ.y, bankHitXZ.x) * 7.0));
  vec3 reflTotal = mix(reflSky, bankReflCol * 0.18, bankMask * 0.74);

  // 反射射线与灯柱所在圆柱面相交。波面法线改变灯影的长度和左右偏移。
  vec2 along = reflDir.xz / max(0.001,length(reflDir.xz));
  float b = dot(xz,along);
  float run = sqrt(max(0.0,b*b+15.99*15.99-r*r))-b;
  vec2 hit = xz+along*run;
  float height = run*reflDir.y / max(0.001,length(reflDir.xz));
  float dLamp = abs(fract(atan(hit.y,hit.x)*24.0/6.2831853)-0.5);
  float glint = exp(-dLamp*dLamp*280.0 - (height-2.35)*(height-2.35)*5.5);
  float halo = exp(-dLamp*dLamp*37.0 - (height-2.35)*(height-2.35)*1.4);
  reflTotal += vec3(1.0,0.53,0.21)*(glint*1.05 + halo*0.20);

  // 改良液态水体菲涅尔系数：正视清澈透出池底封面，斜视与波浪背面平滑涌现清亮镜面反光
  float schlick = safePow(1.0 - ndv, 4.2);
  float fresnel = clamp(0.052 + 0.86 * schlick + 0.07 * backSlope, 0.04, 0.94);
  vec3 col = mix(underWater, reflTotal, fresnel);

  // 水面天光和近场灯光的镜面高光。
  // 光源 A：前方天际主霞光/月光（驱动平视与斜视波光大道）
  vec3 L_horizon = safeNorm(vec3(0.16, 0.40, -0.90));
  vec3 H_horizon = safeNorm(L_horizon + V);
  // 光源 B：庭院前上方晴空/月华漫射主光（专为 crown 俯视与 orbit 中景提供波面与涟漪月牙高光！）
  vec3 L_zenith = safeNorm(vec3(-0.14, 0.80, -0.58));
  vec3 H_zenith = safeNorm(L_zenith + V);
  // 光源 C：池心冲天发光水柱近场点光源（让每一圈同心涟漪朝向池心的波坡闪耀灵动水光！）
  vec3 fountainLightPos = vec3(0.0, 2.6 + 2.2 * uCenterSurge, 0.0);
  vec3 L_fountain = safeNorm(fountainLightPos - vWorldPos);
  vec3 H_fountain = safeNorm(L_fountain + V);

  float specSharp = ggxDistribution(N, H_horizon, 0.065) * 0.22
                  + ggxDistribution(N, H_zenith, 0.075) * 0.20
                  + ggxDistribution(N, H_fountain, 0.095) * (0.12 + 0.24 * uCenterSurge) * exp(-r * 0.14);
  float specSilky = ggxDistribution(N, H_horizon, 0.24) * 0.12
                  + ggxDistribution(N, H_zenith, 0.26) * 0.14;

  // 仅在存在波面起伏与涟漪斜率时绽放灵动碎银波光，避免平水死白遮挡池底封面
  float waveSparkleGate = 0.32 + 0.68 * smoothstep(0.008, 0.055, length(grad));
  vec3 specTint = mix(vec3(0.96, 0.985, 1.0), uMistGlow, 0.22);
  col += specTint * (min(specSharp, 1.2) * waveSparkleGate * 0.45 + min(specSilky*0.12, 0.12)) * (0.78 + 0.28 * uHatSparkle);

  // 水拱落点中心瞬时清透水花微沫
  if (splashFoam > 0.002) {
    col += vec3(0.95, 0.98, 1.0) * min(splashFoam, 0.85);
  }

  // 池沿石壁内侧水深微暗角与弯液面高光边（Meniscus Rim）
  float meniscus = exp(-safePow(abs(r - 8.42) / 0.06, 2.0));
  col += specTint * meniscus * 0.18;
  col *= 1.0 - 0.22 * smoothstep(8.05, 8.55, r);

  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(10.0)), 1.0);
}
`;

// 4. GPU 实例化双层立体透光花簇着色器
const FLOWER_VERT = /* glsl */ `
attribute vec3 aPetal;      // u(-1..1), v(0..1), layer(0外瓣,1内瓣,2花蕊)
attribute vec4 aInstPos;    // xyz: 花朵世界坐标, w: 尺寸缩放
attribute vec4 aInstStyle;  // x: 朝向角, y: 色彩混合权重, z: 微风相位, w: 径向归一化层级
uniform float uTime;
uniform float uKickPunch;
uniform vec4 uKickWaves0;
uniform vec4 uKickWaves1;
uniform float uSectionEnergy;
varying vec3 vPetal;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec2 vColorSeed;

float evalFlowerKickRing(float r, float age) {
  if (age <= 0.0 || age >= 1.72) return 0.0;
  float waveR = 8.4 + age * 6.5;
  float dR = (r - waveR) / 0.95;
  float env = smoothstep(0.0, 0.025, age) * (1.0 - smoothstep(1.25, 1.72, age));
  return exp(-dR * dR) * exp(-age * 1.25) * env;
}

float evalFlowerKickWaves(float r, vec4 w0, vec4 w1) {
  float sum = evalFlowerKickRing(r, w0.x)
            + evalFlowerKickRing(r, w0.y)
            + evalFlowerKickRing(r, w0.z)
            + evalFlowerKickRing(r, w0.w)
            + evalFlowerKickRing(r, w1.x)
            + evalFlowerKickRing(r, w1.y)
            + evalFlowerKickRing(r, w1.z)
            + evalFlowerKickRing(r, w1.w);
  return min(sum, 1.35);
}

void main() {
  vPetal = aPetal;
  vColorSeed = vec2(aInstStyle.y, aInstStyle.w);

  float r = length(aInstPos.xz);
  float waveBloom = evalFlowerKickWaves(r, uKickWaves0, uKickWaves1);

  vec3 lp = position;
  if (aPetal.z < 1.5) {
    float openAmt = 0.03 * uSectionEnergy + 0.06 * waveBloom + 0.015 * uKickPunch;
    lp.xz *= 1.0 + openAmt * aPetal.y;
    lp.y -= openAmt * 0.04 * aPetal.y * aPetal.y;
  }
  lp *= aInstPos.w * (1.0 + 0.09 * waveBloom);

  float yaw = aInstStyle.x;
  float cy = cos(yaw), sy = sin(yaw);
  vec3 rp = vec3(lp.x * cy - lp.z * sy, lp.y, lp.x * sy + lp.z * cy);
  vec3 rn = vec3(normal.x * cy - normal.z * sy, normal.y, normal.x * sy + normal.z * cy);

  float tilt = 0.54 * sin(aInstStyle.z + 1.2);
  rp.xy = mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt)) * rp.xy;
  rn.xy = mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt)) * rn.xy;
  float breeze = 0.021 + 0.016 * uSectionEnergy;
  float sx = sin(uTime * 1.45 + aInstStyle.z + aInstPos.x * 0.35) * breeze * (0.35 + rp.y * 2.5);
  float sz = cos(uTime * 1.22 + aInstStyle.z * 1.3 + aInstPos.z * 0.35) * breeze * (0.35 + rp.y * 2.5);

  vec3 wp = aInstPos.xyz + rp + vec3(sx, 0.025 * waveBloom, sz);
  vWorldPos = wp;
  float rnl = length(rn);
  vNormalW = rnl > 1e-5 ? rn / rnl : vec3(0.0, 1.0, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const FLOWER_FRAG = /* glsl */ `
uniform vec3 uCoverDeep;
uniform vec3 uPetalPrimary;
uniform vec3 uPetalBright;
uniform vec3 uPetalAccent;
uniform vec3 uWaterGlow;
uniform vec4 uKickWaves0;
uniform vec4 uKickWaves1;
uniform float uHatSparkle;
uniform float uSidechain;
uniform float uSectionEnergy;
varying vec3 vPetal;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec2 vColorSeed;
${GLSL_NOISE}

float evalPetalKickRing(float r, float age) {
  if (age <= 0.0 || age >= 1.72) return 0.0;
  float waveR = 8.4 + age * 6.5;
  float dR = (r - waveR) / 0.95;
  float env = smoothstep(0.0, 0.025, age) * (1.0 - smoothstep(1.25, 1.72, age));
  return exp(-dR * dR) * exp(-age * 1.25) * env;
}

float evalPetalKickWaves(float r, vec4 w0, vec4 w1) {
  float sum = evalPetalKickRing(r, w0.x)
            + evalPetalKickRing(r, w0.y)
            + evalPetalKickRing(r, w0.z)
            + evalPetalKickRing(r, w0.w)
            + evalPetalKickRing(r, w1.x)
            + evalPetalKickRing(r, w1.y)
            + evalPetalKickRing(r, w1.z)
            + evalPetalKickRing(r, w1.w);
  return min(sum, 1.35);
}

void main() {
  float u = vPetal.x;
  float v = vPetal.y;
  float layer = vPetal.z;

  vec3 N = safeNorm(vNormalW);
  vec3 V = safeNorm(cameraPosition - vWorldPos);
  vec3 toCenter = vec3(0.0, 2.6, 0.0) - vWorldPos;
  vec3 L = safeNorm(toCenter);

  float r = length(vWorldPos.xz);
  float waveGlow = evalPetalKickWaves(r, uKickWaves0, uKickWaves1);

  vec3 col;
  if (layer > 1.5) {
    col = mix(uPetalBright, vec3(1.0, 0.94, 0.76), 0.48) * (0.38 + 0.12 * uSectionEnergy + 0.16 * waveGlow);
  } else {
    vec3 speciesCol = vColorSeed.x < 0.56
      ? mix(uPetalPrimary, uPetalAccent, vColorSeed.x / 0.56)
      : mix(uPetalAccent, uPetalBright, (vColorSeed.x - 0.56) / 0.44);
    float bloomVar = 0.51 + 0.61 * fract(vColorSeed.x * 13.7 + vColorSeed.y * 5.3);

    float cupAo = 0.36 + 0.64 * smoothstep(0.02, 0.68, v);
    float edgeSoft = smoothstep(0.55, 0.98, abs(u));
    float vein = 0.92 + 0.08 * cos(u * 18.0);
    vec3 baseRoot = mix(uCoverDeep * 0.72, speciesCol, 0.32 + 0.14 * layer);
    vec3 tipCol = mix(speciesCol, uPetalBright, 0.15 + 0.19 * layer + 0.17 * edgeSoft);
    col = mix(baseRoot, tipCol, smoothstep(0.10, 0.92, v)) * vein * cupAo * bloomVar;

    float ndl = clamp(dot(N, L), 0.0, 1.0);
    float backTrans = clamp(dot(-N, L), 0.0, 1.0) * (0.28 + 0.72 * v);
    float rim = safePow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.5) * smoothstep(0.15, 0.85, v);
    float fountainFalloff = exp(-max(0.0, r - 8.6) * 0.16);

    float lightGain = 0.19 + 0.40 * ndl + 0.36 * backTrans * fountainFalloff;
    col *= lightGain * uSidechain;
    col += mix(speciesCol, uPetalBright, 0.48) * (rim * 0.09 + backTrans * 0.09 * fountainFalloff + waveGlow * 0.16);
  }
  float sector = atan(vWorldPos.z,vWorldPos.x);
  float lamp = pow(max(0.0,0.5-0.5*cos(24.0*sector)),3.0)*exp(-abs(16.0-r)*0.76);
  col = mix(col,mix(uCoverDeep*0.24,vec3(0.42,0.23,0.15),0.62),0.6*lamp);
  col *= 0.50 + 0.70 * fbm3(vWorldPos.xz * 3.7);
  col *= 0.81 + 0.19*smoothstep(2.0,9.0,length(cameraPosition-vWorldPos));
  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(10.0)), 1.0);
}
`;

// 5. GPU 实例化草本弧形绿植衬底着色器
const FOLIAGE_VERT = /* glsl */ `
attribute vec4 aInstPos;
attribute vec2 aInstRot; // x: yaw, y: phase
uniform float uTime;
uniform float uSectionEnergy;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vWorldPos;

void main() {
  vUv = uv;
  vec3 lp = position * aInstPos.w;
  float cy = cos(aInstRot.x), sy = sin(aInstRot.x);
  vec3 rp = vec3(lp.x * cy - lp.z * sy, lp.y, lp.x * sy + lp.z * cy);
  vec3 rn = vec3(normal.x * cy - normal.z * sy, normal.y, normal.x * sy + normal.z * cy);

  float sway = sin(uTime * 1.25 + aInstRot.y + aInstPos.x * 0.3) * (0.03 + 0.025 * uSectionEnergy) * uv.y;
  vec3 wp = aInstPos.xyz + rp + vec3(sway, 0.0, sway * 0.7);
  vWorldPos = wp;
  float rnl = length(rn);
  vNormalW = rnl > 1e-5 ? rn / rnl : vec3(0.0, 1.0, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const FOLIAGE_FRAG = /* glsl */ `
uniform vec3 uFoliageDeep;
uniform vec3 uFoliageRim;
uniform vec3 uWaterGlow;
uniform float uSidechain;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vWorldPos;
${GLSL_NOISE}

void main() {
  vec3 N = safeNorm(vNormalW);
  vec3 V = safeNorm(cameraPosition - vWorldPos);
  vec3 L = safeNorm(vec3(0.0, 3.0, 0.0) - vWorldPos);
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  float rim = safePow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.6);
  float r = length(vWorldPos.xz);
  float poolReach = exp(-max(0.0, r - 8.6) * 0.18);

  vec3 col = mix(uFoliageDeep, uFoliageRim, smoothstep(0.05, 0.92, vUv.y));
  col *= (0.31 + 0.45 * ndl) * uSidechain * (0.58 + 0.66 * vnoise(vWorldPos.xz*6.0));
  col += mix(uFoliageRim, uWaterGlow, 0.45) * rim * 0.085 * poolReach;
  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(8.0)), 1.0);
}
`;

// 沿微风缓慢落下的花瓣。
const PETAL_DRIFT_VERT = /* glsl */ `
attribute vec4 aDriftSeed; // x: baseRadius, y: baseAngle, z: heightSpan, w: phase
uniform float uTime;
uniform float uSectionEnergy;
varying vec2 vUv;
varying float vTint;
varying float vFade;

void main() {
  vUv = uv;
  vTint = fract(aDriftSeed.w * 19.7);

  float cycle = fract(uTime * (0.073 + 0.036 * vTint) + aDriftSeed.w);
  vFade = sin(cycle * 3.14159265) * (0.35 + 0.65 * uSectionEnergy);

  float ang = aDriftSeed.y + cycle * 0.43 + 0.06 * sin(uTime * 0.7 + aDriftSeed.w * 12.0);
  float rad = mix(aDriftSeed.x, aDriftSeed.x * 0.68, cycle) + 0.45 * sin(uTime * 0.9 + aDriftSeed.w * 8.0);
  float y = 0.62 + (1.0 - cycle) * aDriftSeed.z * 0.64 + 0.18 * sin(uTime * 1.6 + aDriftSeed.w * 20.0);

  float rx = uTime * 1.8 + aDriftSeed.w * 30.0;
  float rz = uTime * 1.3 + aDriftSeed.w * 17.0;
  float cx = cos(rx), sx = sin(rx);
  float cz = cos(rz), sz = sin(rz);
  vec3 p = position * (0.50 + 0.35 * vTint);
  p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
  p = vec3(p.x * cz - p.y * sz, p.x * sz + p.y * cz, p.z);

  vec3 wp = vec3(cos(ang) * rad, y, sin(ang) * rad) + p;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  vFade *= smoothstep(2.2, 5.2, -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;

const PETAL_DRIFT_FRAG = /* glsl */ `
uniform vec3 uPetalPrimary;
uniform vec3 uPetalBright;
uniform vec3 uPetalAccent;
uniform float uSidechain;
varying vec2 vUv;
varying float vTint;
varying float vFade;
${GLSL_NOISE}

void main() {
  if (vFade < 0.02) discard;
  float px = (vUv.x - 0.5) * 2.0;
  float py = vUv.y;
  float halfW = sin(safePow(clamp(py, 0.001, 1.0), 0.68) * 3.14159265);
  float petalMask = 1.0 - smoothstep(halfW * 0.72, max(halfW, 0.01), abs(px));
  if (petalMask < 0.05) discard;

  vec3 base = vTint < 0.5 ? mix(uPetalPrimary, uPetalBright, vTint * 2.0) : mix(uPetalAccent, uPetalBright, (vTint - 0.5) * 2.0);
  vec3 col = mix(base, uPetalBright, vUv.y * 0.55) * (0.95 + 0.22 * uSidechain);
  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), clamp(vFade * petalMask * 0.86, 0.0, 0.90));
}
`;

// ── 场景主类 ───────────────────────────────────────────────────────────────────────────────────────────────────────

export class FountainScene implements MvScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private readonly rig: LyricRig;
  private readonly soft: boolean;

  private readonly water: FountainWater;
  private readonly ripples: SplashRippleEvent[];
  private readonly rippleTimes: Float64Array;
  private readonly kickWaveTimes: Float64Array;
  private readonly kickWaveSlotBuf = new Float32Array(MAX_KICK_WAVES);
  private readonly rippleA = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4());
  private readonly rippleB = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4());

  private readonly rawKickTimes: Float64Array;
  private readonly rawKickVals: Float64Array;
  private readonly rawHatTimes: Float64Array;
  private readonly rawHatVals: Float64Array;
  private readonly chromaBuf = new Float32Array(12);

  readonly uniforms: Record<string, THREE.IUniform>;

  constructor(private init: SceneInit, look: 'pulse' | 'ballad' = 'pulse') {
    this.soft = look === 'ballad';
    this.camera = new THREE.PerspectiveCamera(CAM_FOV, init.aspect, 0.15, 420);

    const { palette, music } = init;
    const seed = init.seed ?? 20261101;
    const random = rng((seed ^ 0x9e3779b9) >>> 0);

    // 1. 提取专辑封面色相、饱和度与整体明度气质（实现 100% 跟随封面色彩与明暗）
    const tone = extractCoverTone(init);
    const meanLum = computeCoverLuminance(init.coverPixels, palette.light);
    const coverMood = clamp01((meanLum - 0.16) / 0.56); // 0=深邃星夜封面, 0.5=梦幻暮色, 1=清透明亮花园

    const mkLin = (stop: typeof tone.mid, minL: number, maxL: number, minS: number, maxS: number, bias = 0) => {
      const c = tuneCoverStop(stop, tone, minL, maxL, minS, maxS, bias);
      return linearVec3FromHsl(c.h, c.s, c.l);
    };

    // Monochrome artwork supplies brightness but no useful hue: use a garden-at-dusk palette for the environment.
    const skyTop = tone.mono ? linearVec3FromHsl(235, 0.48, lerp(0.10, 0.28, coverMood)) : mkLin(tone.dark, lerp(0.055, 0.28, coverMood), lerp(0.10, 0.38, coverMood), 0.38, 0.72, -8);
    const skyMid = tone.mono ? linearVec3FromHsl(250, 0.48, lerp(0.20, 0.48, coverMood)) : mkLin(tone.midDark, lerp(0.13, 0.44, coverMood), lerp(0.22, 0.58, coverMood), 0.45, 0.80, -2);
    const skyHorizon = tone.mono ? linearVec3FromHsl(285, 0.46, lerp(0.36, 0.68, coverMood)) : mkLin(tone.mid, lerp(0.26, 0.64, coverMood), lerp(0.38, 0.78, coverMood), 0.52, 0.88, 6);
    const mistGlow = tone.mono ? linearVec3FromHsl(310, 0.32, lerp(0.70, 0.86, coverMood)) : mkLin(tone.highlight, lerp(0.60, 0.78, coverMood), lerp(0.76, 0.90, coverMood), 0.48, 0.86, 8);

    const waterDeep = tone.mono ? linearVec3FromHsl(210, 0.56, lerp(0.08, 0.20, coverMood)) : mkLin(tone.dark, lerp(0.05, 0.16, coverMood), lerp(0.09, 0.24, coverMood), 0.42, 0.74, -6);
    const waterGlow = tone.mono ? linearVec3FromHsl(194, 0.62, 0.70) : mkLin(tone.bright, 0.62, 0.80, 0.58, 0.92, 4);
    const foamWhite = linearVec3FromHsl(tone.mono ? 195 : tone.highHue, tone.mono ? 0.16 : 0.22, 0.94);

    // 花坛三色花海色板（主色、高光奶油亮瓣、邻近和谐辅色）+ 与封面色调微融的自然草本绿叶
    const petalPrimary = tone.mono ? linearVec3FromHsl(326, 0.60, 0.62) : mkLin(tone.mid, 0.48, 0.66, 0.58, 0.92, 0);
    const petalBright = tone.mono ? linearVec3FromHsl(344, 0.55, 0.84) : mkLin(tone.highlight, 0.76, 0.90, 0.42, 0.85, 10);
    const analogousShift = ((tone.mainHue >= 280 || tone.mainHue <= 50) ? 26 : -26);
    const petalAccent = tone.mono ? linearVec3FromHsl(280, 0.50, 0.65) : mkLin(tone.bright, 0.54, 0.72, 0.58, 0.92, analogousShift);

    const leafHueDelta = ((tone.deepHue - 142 + 540) % 360) - 180;
    const leafHue = tone.mono ? 145 : (142 + leafHueDelta * 0.085 + 360) % 360;
    const foliageDeep = linearVec3FromHsl(leafHue, 0.42, lerp(0.11, 0.22, coverMood));
    const foliageRim = linearVec3FromHsl((leafHue - 10 + 360) % 360, 0.48, lerp(0.28, 0.46, coverMood));

    const stoneDark = linearVec3FromHsl(tone.mono ? 30 : tone.deepHue, tone.mono ? 0.12 : 0.16, lerp(0.08, 0.22, coverMood));
    const stoneLight = linearVec3FromHsl(tone.mono ? 35 : tone.mainHue, tone.mono ? 0.14 : 0.20, lerp(0.18, 0.42, coverMood));

    this.scene.background = colorFromHsl(tone.mono ? 235 : tone.deepHue, 0.45, lerp(0.06, 0.30, coverMood));

    // 2. 预构建确定性音乐事件
    const ev = buildFountainEvents(music, seed);
    this.ripples = ev.ripples;
    this.rippleTimes = ev.rippleTimes;
    this.kickWaveTimes = ev.kickWaveTimes;

    const kicks = music.a.hits.kick ?? [];
    this.rawKickTimes = Float64Array.from(kicks, h => h[0]);
    this.rawKickVals = Float64Array.from(kicks, h => h[1]);

    const hats = music.a.hits.hat ?? [];
    this.rawHatTimes = Float64Array.from(hats, h => h[0]);
    this.rawHatVals = Float64Array.from(hats, h => h[1]);

    this.uniforms = {
      uCover: { value: init.cover },
      uZero: { value: 0 },
      uRippleCount: { value: 0 },
      uTime: { value: 0 },
      uFlow: { value: 0 },
      uKickPunch: { value: 0 },
      uKickWaves0: { value: new THREE.Vector4(-1, -1, -1, -1) },
      uKickWaves1: { value: new THREE.Vector4(-1, -1, -1, -1) },
      uHatSparkle: { value: 0 },
      uCenterSurge: { value: 0.3 },
      uSectionEnergy: { value: 0.5 },
      uSidechain: { value: 1.0 },
      uCoverMood: { value: coverMood },
      uViewHeight: { value: 720 },
      uSkyTop: { value: skyTop },
      uSkyMid: { value: skyMid },
      uSkyHorizon: { value: skyHorizon },
      uMistGlow: { value: mistGlow },
      uWaterDeep: { value: waterDeep },
      uWaterGlow: { value: waterGlow },
      uFoamWhite: { value: foamWhite },
      uCoverDeep: { value: tone.mono ? linearVec3FromHsl(280, 0.45, 0.22) : mkLin(tone.dark, 0.16, 0.28, 0.45, 0.78, -6) },
      uPetalPrimary: { value: petalPrimary },
      uPetalBright: { value: petalBright },
      uPetalAccent: { value: petalAccent },
      uFoliageDeep: { value: foliageDeep },
      uFoliageRim: { value: foliageRim },
      uStoneDark: { value: stoneDark },
      uStoneLight: { value: stoneLight },
      uChroma0: { value: new THREE.Vector4(0.15, 0.15, 0.15, 0.15) },
      uChroma1: { value: new THREE.Vector4(0.15, 0.15, 0.15, 0.15) },
      uChroma2: { value: new THREE.Vector4(0.15, 0.15, 0.15, 0.15) },
      uRippleA: { value: this.rippleA },
      uRippleB: { value: this.rippleB },
    };

    // 3. 天幕穹顶
    const skyGeo = new THREE.SphereGeometry(220, 48, 28);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.frustumCulled = false;
    skyMesh.renderOrder = -20;
    this.scene.add(skyMesh);
    addGarden(this.scene, this.uniforms, seed, GLSL_NOISE);

    // 4. 双层环形石砌花坛与庭院基座
    const stoneGeo = buildCourtyardStoneGeometry();
    const stoneMat = new THREE.ShaderMaterial({
      vertexShader: STONE_VERT,
      fragmentShader: STONE_FRAG,
      uniforms: this.uniforms,
      toneMapped: false,
    });
    const stoneMesh = new THREE.Mesh(stoneGeo, stoneMat);
    stoneMesh.renderOrder = 0;
    this.scene.add(stoneMesh);

    // 5. 圆形镜面水池（含水下琉璃封面折射与涟漪倒影）
    const basinGeo = new THREE.CircleGeometry(POOL_RADIUS, 128);
    basinGeo.rotateX(-Math.PI / 2);
    const basinMat = new THREE.ShaderMaterial({
      vertexShader: BASIN_VERT,
      fragmentShader: BASIN_FRAG,
      uniforms: this.uniforms,
      toneMapped: false,
    });
    const basinMesh = new THREE.Mesh(basinGeo, basinMat);
    basinMesh.renderOrder = 1;
    this.scene.add(basinMesh);

    // 6. 双层花坛坡面采样辅助函数（一层 r∈[9.18, 11.68]，二层 r∈[12.42, 15.68]）
    const bedHeightAt = (r: number, tier: 0 | 1): number => {
      if (tier === 0) return lerp(0.35, 0.67, clamp01((r - 9.06) / (11.78 - 9.06)));
      return lerp(1.03, 1.37, clamp01((r - 12.30) / (15.82 - 12.30)));
    };

    // 6a. 实例化绿植衬底（3000 簇）
    const foliageCount = 3000;
    const foliageGeo = buildFoliageClusterGeometry();
    const folPos = new Float32Array(foliageCount * 4);
    const folRot = new Float32Array(foliageCount * 2);
    for (let i = 0; i < foliageCount; i++) {
      const tier: 0 | 1 = i < 1350 ? 0 : 1;
      const u = random();
      const r = tier === 0 ? lerp(9.12, 11.72, Math.sqrt(u)) : lerp(12.38, 15.72, Math.sqrt(u));
      const theta = (i * 2.39996323) + (random() - 0.5) * 0.14;
      const y = bedHeightAt(r, tier) - 0.01;
      folPos[i * 4] = Math.cos(theta) * r;
      folPos[i * 4 + 1] = y;
      folPos[i * 4 + 2] = Math.sin(theta) * r;
      folPos[i * 4 + 3] = 0.85 + 0.55 * random();
      folRot[i * 2] = random() * Math.PI * 2;
      folRot[i * 2 + 1] = random() * 20;
    }
    foliageGeo.setAttribute('aInstPos', new THREE.InstancedBufferAttribute(folPos, 4));
    foliageGeo.setAttribute('aInstRot', new THREE.InstancedBufferAttribute(folRot, 2));
    foliageGeo.instanceCount = foliageCount;
    const foliageMesh = new THREE.Mesh(
      foliageGeo,
      new THREE.ShaderMaterial({
        vertexShader: FOLIAGE_VERT,
        fragmentShader: FOLIAGE_FRAG,
        uniforms: this.uniforms,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    foliageMesh.frustumCulled = false;
    foliageMesh.renderOrder = 2;
    this.scene.add(foliageMesh);

    // 6b. 实例化双层立体透光花簇（4200 朵，采用黄金角螺旋错落排布，繁茂自然无网格感）
    const flowerCount = 4200;
    const flowerGeo = buildSculptedFlowerGeometry();
    const flwPos = new Float32Array(flowerCount * 4);
    const flwStyle = new Float32Array(flowerCount * 4);
    for (let i = 0; i < flowerCount; i++) {
      const tier: 0 | 1 = i < 1950 ? 0 : 1;
      const u = random();
      const r = tier === 0 ? lerp(9.16, 11.68, Math.pow(u, 0.58)) : lerp(12.42, 15.68, Math.pow(u, 0.58));
      const theta = i * 2.39996323 + (random() - 0.5) * 0.12;
      const patch = Math.sin(theta * 13 + r * 2.4) * Math.cos(theta * 6 - r * 2.6);
      const y = bedHeightAt(r, tier) + 0.115 + 0.083 * random() + 0.065 * patch;
      // 让同片小花丛的品种色彩自然成簇过渡，同时混入闪烁亮瓣
      const patchColor = 0.50 + 0.32 * Math.sin(theta * 9.0 + (tier === 0 ? 0.0 : 1.7) + r * 1.2) + 0.30 * patch;
      const colorMix = clamp01(patchColor * 0.72 + random() * 0.28);

      flwPos[i * 4] = Math.cos(theta) * r;
      flwPos[i * 4 + 1] = y;
      flwPos[i * 4 + 2] = Math.sin(theta) * r;
      flwPos[i * 4 + 3] = (tier === 0 ? 0.72 : 0.82) * (0.54 + 0.78 * random() + patch * 0.16);

      flwStyle[i * 4] = random() * Math.PI * 2;
      flwStyle[i * 4 + 1] = colorMix;
      flwStyle[i * 4 + 2] = random() * Math.PI * 2;
      flwStyle[i * 4 + 3] = tier === 0 ? (r - 9.16) / 2.52 : (r - 12.42) / 3.26;
    }
    flowerGeo.setAttribute('aInstPos', new THREE.InstancedBufferAttribute(flwPos, 4));
    flowerGeo.setAttribute('aInstStyle', new THREE.InstancedBufferAttribute(flwStyle, 4));
    flowerGeo.instanceCount = flowerCount;
    const flowerMesh = new THREE.Mesh(
      flowerGeo,
      new THREE.ShaderMaterial({
        vertexShader: FLOWER_VERT,
        fragmentShader: FLOWER_FRAG,
        uniforms: this.uniforms,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    flowerMesh.frustumCulled = false;
    flowerMesh.renderOrder = 3;
    this.scene.add(flowerMesh);

    this.water = new FountainWater(this.scene, this.uniforms, music, ev.arcEvents, this.soft, seed);

    // 少量风吹落瓣，避免遮挡水流。
    const driftCount = 52;
    const driftGeo = buildSinglePetalGeometry();
    const driftSeeds = new Float32Array(driftCount * 4);
    for (let i = 0; i < driftCount; i++) {
      driftSeeds[i * 4] = lerp(7.8, 15.6, random());
      driftSeeds[i * 4 + 1] = random() * Math.PI * 2;
      driftSeeds[i * 4 + 2] = 3.2 + 4.5 * random();
      driftSeeds[i * 4 + 3] = random();
    }
    driftGeo.setAttribute('aDriftSeed', new THREE.InstancedBufferAttribute(driftSeeds, 4));
    driftGeo.instanceCount = driftCount;
    const driftMesh = new THREE.Mesh(
      driftGeo,
      new THREE.ShaderMaterial({
        vertexShader: PETAL_DRIFT_VERT,
        fragmentShader: PETAL_DRIFT_FRAG,
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    driftMesh.frustumCulled = false;
    driftMesh.renderOrder = 9;
    this.scene.add(driftMesh);

    // 10. 歌词排版：搭配柔和暗底 scrim 落于画面中下部清澈水池视觉区，不遮挡中心冲天水舞
    const lyricPalette: Palette = {
      ...palette,
      ink: colorFromHsl(tone.deepHue, tone.mono ? 0.04 : 0.48, 0.06),
      paper: new THREE.Color('#fffdf9'),
      signal: colorFromHsl(tone.highHue, tone.mono ? 0.16 : 0.88, 0.74),
      light: coverMood > 0.55,
    };
    this.rig = new LyricRig(lyricPalette, 'caption');
    this.rig.faces = voiceFaces(look, seed);
    this.scene.add(this.rig.group);

    this.resize(init.aspect);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  setViewport(_width: number, height: number, _pixelRatio: number): void {
    this.uniforms.uViewHeight.value = Math.max(1, height);
  }

  /** 带 26ms 柔顺起音阻尼的纯函数瞬态脉冲求值 */
  private evalPulse(times: Float64Array, vals: Float64Array, t: number, decay: number): number {
    if (!times.length) return 0;
    const i = lastIndex(times, t);
    if (i < 0) return 0;
    const one = (idx: number): number => {
      if (idx < 0 || idx >= times.length) return 0;
      const age = t - times[idx];
      if (age < 0) return 0;
      const v = vals[idx] ?? 0;
      if (age < 0.026) {
        const u = age / 0.026;
        return v * u * u * (3 - 2 * u);
      }
      return v * Math.exp(-(age - 0.026) / decay);
    };
    return Math.max(one(i), one(i - 1));
  }

  /** 计算单个喷泉庭院机位在时刻 t 的目标姿态（纯函数）。 */
  private evalCameraPose(t: number, s: Shot, pos: THREE.Vector3, quat: THREE.Quaternion): void {
    const span = Math.max(0.8, s.end - s.start);
    const k = clamp01((t - s.start) / span);
    const e = inOutCubic(k);
    const dir = (stableShotSeed(s) & 1) === 0 ? 1 : -1;
    const variant = s.variant || 'courtyard';

    if (variant === 'orbit') {
      // 中景环池巡礼：沿正面宽幅圆弧平滑巡游，尽览双层发光花海、对称水拱与池底封面
      const theta = lerp(-0.68 * dir, 0.68 * dir, e);
      const rad = 16.4 - 0.9 * Math.sin(k * Math.PI);
      const y = 4.65 + 0.35 * Math.sin(t * 0.25);
      poseLookAt(pos, quat, Math.sin(theta) * rad, y, Math.cos(theta) * rad, Math.sin(theta) * 0.6, 1.55, 0);
    } else if (variant === 'skim') {
      // 低角度掠水穿拱：贴近内圈花沿与波光池面滑行，仰望晶莹的抛物线水拱在头顶交织
      const theta = lerp(-0.42 * dir, 0.36 * dir, e);
      const rad = lerp(10.4, 8.7, e);
      const y = 1.12 + 0.08 * Math.sin(t * 0.32);
      poseLookAt(pos, quat, Math.sin(theta) * rad, y, Math.cos(theta) * rad, 0, 2.45 + 0.15 * Math.sin(t * 0.24), -0.8);
    } else if (variant === 'crown') {
      // 斜高机位花冠俯瞰：圆形琉璃封面、12 重放射抛物线水拱与双层花海构成盛开的光之曼陀罗
      const theta = lerp(-0.34 * dir, 0.34 * dir, e);
      const rad = lerp(11.6, 9.8, e);
      const y = lerp(13.2, 14.4, Math.sin(k * Math.PI));
      poseLookAt(pos, quat, Math.sin(theta) * rad, y, Math.cos(theta) * rad, 0, 0.94, -0.35);
    } else {
      // courtyard（花畔平视微仰）：前景柔焦摇曳发光花簇，中景冲天水幕与镜面倒影，纵深感极强
      const theta = lerp(-0.26 * dir, 0.26 * dir, e);
      const rad = lerp(15.1, 14.1, e);
      const y = 2.55 + 0.12 * Math.sin(t * 0.26);
      poseLookAt(pos, quat, Math.sin(theta) * rad, y, Math.cos(theta) * rad, 0, 2.70 + 0.12 * Math.sin(t * 0.2), -0.4);
    }
  }

  /** 四组电影级丝滑镜头机位（courtyard / orbit / skim / crown），同场景切镜时平滑衔接 */
  private updateCamera(t: number, shot: Shot): void {
    blendCameraPose((time, s, pos, quat) => this.evalCameraPose(time, s, pos, quat), t, shot, this.camera, 1.45);
  }

  update(ctx: FrameCtx): void {
    const { t, music, shot, fx } = ctx;
    this.updateCamera(t, shot);

    const beat = music.at(t);
    const fg = music.foregroundAt(t);
    const lowEnv = music.env('low', t);
    const highEnv = music.env('high', t);

    const kickPulse = this.evalPulse(this.rawKickTimes, this.rawKickVals, t, 0.24);
    const hatPulse = this.evalPulse(this.rawHatTimes, this.rawHatVals, t, 0.14);

    // 收集最近 MAX_KICK_WAVES 次强底鼓距今的时间（驱动双层花坛并发扩散绽放光浪，新底鼓绝不截断旧光浪）
    this.kickWaveSlotBuf.fill(-1);
    let kwCount = 0;
    for (let k = lastIndex(this.kickWaveTimes, t); k >= 0 && kwCount < MAX_KICK_WAVES; k--) {
      const age = t - this.kickWaveTimes[k];
      if (age <= 0) continue;
      if (age >= 1.72) break;
      this.kickWaveSlotBuf[kwCount++] = age;
    }

    // 段落情绪基准：主歌/间奏静谧涌泉，铺垫逐级蓄势，副歌/Drop 盛大音乐喷泉全开
    const energy = fountainEnergy(shot.section);

    const phaseBreath = 0.92 + 0.14 * Math.sin(beat.phase * Math.PI);
    const sidechain = clamp01(phaseBreath - 0.10 * kickPulse + 0.12 * lowEnv);
    const hatSparkle = clamp01(hatPulse * 0.85 + highEnv * 0.48);

    // 更新音级颜色和喷口的出水记录。
    music.chromaAt(t, this.chromaBuf);
    let maxC = 0.001;
    for (let k = 0; k < 12; k++) if (this.chromaBuf[k] > maxC) maxC = this.chromaBuf[k];
    const normChroma = (k: number) => clamp01((this.chromaBuf[k] / maxC) * (0.35 + 0.65 * this.chromaBuf[k]));

    const centerSurge = clamp01(0.22 + 0.56 * energy + 0.34 * kickPulse + 0.26 * fg.level);
    this.water.update(t);

    // 只传入仍在扩散的涟漪，尾段由着色器渐隐。
    let rCount = 0;
    for (let i = lastIndex(this.rippleTimes, t); i >= 0 && rCount < MAX_RIPPLES; i--) {
      const rp = this.ripples[i];
      const age = t - rp.t;
      if (age <= 0) continue;
      if (age >= MAX_RIPPLE_LIFE) break;
      if (age >= rp.life) continue;
      this.rippleA[rCount].set(rp.x, rp.z, age, rp.amp);
      this.rippleB[rCount].set(rp.maxRadius, rp.freq, rp.tau, rp.life);
      rCount++;
    }
    for (let i = rCount; i < MAX_RIPPLES; i++) {
      this.rippleA[i].set(0, 0, 0, 0);
      this.rippleB[i].set(0, 0, 0, 0);
    }

    // 同步全局着色器参数。
    const u = this.uniforms;
    u.uRippleCount.value = rCount;
    u.uTime.value = t;
    u.uFlow.value = t * 0.85 + music.foregroundMotion(t, 0.25) * 0.22;
    u.uKickPunch.value = clamp01(kickPulse);
    const kw = this.kickWaveSlotBuf;
    (u.uKickWaves0.value as THREE.Vector4).set(kw[0], kw[1], kw[2], kw[3]);
    (u.uKickWaves1.value as THREE.Vector4).set(kw[4], kw[5], kw[6], kw[7]);
    u.uHatSparkle.value = hatSparkle;
    u.uCenterSurge.value = centerSurge;
    u.uSectionEnergy.value = energy;
    u.uSidechain.value = sidechain;
    (u.uChroma0.value as THREE.Vector4).set(normChroma(0), normChroma(1), normChroma(2), normChroma(3));
    (u.uChroma1.value as THREE.Vector4).set(normChroma(4), normChroma(5), normChroma(6), normChroma(7));
    (u.uChroma2.value as THREE.Vector4).set(normChroma(8), normChroma(9), normChroma(10), normChroma(11));

    // 压低高光拖尾，保留水珠的明暗层次。
    fx.impact = 0;
    fx.invert = 0;
    fx.duotone = 0;
    fx.glitch = Math.min(fx.glitch, 0.06);
    fx.zoom = Math.min(fx.zoom, 0.045);
    fx.bloom = (this.soft ? 0.21 : 0.19) + 0.06 * centerSurge + 0.03 * hatSparkle;
    fx.vignette = 0.40;
    fx.grain = 0.013;
    fx.ca = Math.min(fx.ca, 0.08);
    fx.echo = Math.min(fx.echo, 0.04);

    // 水池下沿保留歌词区域。
    this.rig.update(this.camera, ctx.lyrics, t, ctx.aspect, energy * 0.8);
  }
}
