// 同场景连续切镜（含单开「暗涌水廊」与全场景池）的相机连续性与纯函数进度条跳转（seek）回归测试。
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import * as THREE from 'three';

const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 为无头 Node 环境提供最小 Canvas 2D 桩，使 3D 歌词纹理与印章生成在单元测试中可完整运行
if (typeof globalThis.document === 'undefined') {
  const makeCtx2d = (canvas) => ({
    canvas,
    font: '16px sans-serif',
    fillStyle: '#fff',
    strokeStyle: '#000',
    lineWidth: 1,
    textBaseline: 'alphabetic',
    textAlign: 'left',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    save() {},
    restore() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    fill() {},
    stroke() {},
    clip() {},
    scale() {},
    translate() {},
    rotate() {},
    setTransform() {},
    drawImage() {},
    fillText() {},
    strokeText() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
    getImageData(_x, _y, w, h) {
      return { data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h };
    },
    putImageData() {},
    measureText(str) {
      const len = Array.from(String(str ?? '')).length;
      return {
        width: Math.max(8, len * 24),
        actualBoundingBoxAscent: 22,
        actualBoundingBoxDescent: 6,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: Math.max(8, len * 24),
      };
    },
  });
  globalThis.document = {
    createElement(tag) {
      if (tag === 'canvas') {
        const c = {
          width: 64,
          height: 64,
          style: {},
          getContext(kind) {
            return kind === '2d' ? makeCtx2d(c) : null;
          },
        };
        return c;
      }
      return { style: {}, appendChild() {}, removeChild() {}, setAttribute() {} };
    },
    fonts: { add() {}, load: async () => [] },
  };
}

let vite;
let mods;

before(async () => {
  vite = await createServer({
    root: PROJECT,
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  });
  const load = (p) => vite.ssrLoadModule(p);
  const [
    musicMod,
    lyricsMod,
    directorMod,
    styleMod,
    engineMod,
    armillaryMod,
    catalogMod,
    blendMod,
    reliefMod,
    shatterMod,
    dioramaMod,
    bokehMod,
    tunnelMod,
    driveMod,
    kaleidoMod,
    flipMod,
    ringsMod,
    posterMod,
    ridgesMod,
    halftoneMod,
    particlesMod,
    typewallMod,
    inkMod,
    armSceneMod,
    cardsMod,
    debugMod,
    subdivideMod,
    alignMod,
    scopeMod,
    vinylMod,
    cloudsMod,
    cityMod,
    auroraMod,
    canvasMod,
    pillarsMod,
    rippleMod,
    channelMod,
    orbMod,
    mengerMod,
    sierpinskiMod,
    cantorMod,
    papercutMod,
    rainMod,
    lanternsMod,
    neonMod,
    underwaterMod,
    sunsetMod,
    phoenixMod,
    velvetMod,
    fountainMod,
    starryMod,
    laserMod,
    blackholeMod,
    cathedralMod,
    highwayMod,
    pavilionMod,
    eclipseMod,
  ] = await Promise.all([
    load('/src/director/music.ts'),
    load('/src/director/lyrics.ts'),
    load('/src/director/director.ts'),
    load('/src/style/style.ts'),
    load('/src/render/engine.ts'),
    load('/src/sigil/armillary.ts'),
    load('/src/scenes/catalog.ts'),
    load('/src/scenes/cameraBlend.ts'),
    load('/src/scenes/relief.ts'),
    load('/src/scenes/shatter.ts'),
    load('/src/scenes/diorama.ts'),
    load('/src/scenes/bokeh.ts'),
    load('/src/scenes/tunnel.ts'),
    load('/src/scenes/drive.ts'),
    load('/src/scenes/kaleido.ts'),
    load('/src/scenes/flip.ts'),
    load('/src/scenes/rings.ts'),
    load('/src/scenes/poster.ts'),
    load('/src/scenes/ridges.ts'),
    load('/src/scenes/halftone.ts'),
    load('/src/scenes/particles.ts'),
    load('/src/scenes/typewall.ts'),
    load('/src/scenes/ink.ts'),
    load('/src/scenes/armillary.ts'),
    load('/src/scenes/cards.ts'),
    load('/src/scenes/debug.ts'),
    load('/src/scenes/subdivide.ts'),
    load('/src/scenes/align.ts'),
    load('/src/scenes/scope.ts'),
    load('/src/scenes/vinyl.ts'),
    load('/src/scenes/clouds.ts'),
    load('/src/scenes/city.ts'),
    load('/src/scenes/aurora.ts'),
    load('/src/scenes/canvas.ts'),
    load('/src/scenes/pillars.ts'),
    load('/src/scenes/ripple.ts'),
    load('/src/scenes/channel.ts'),
    load('/src/scenes/orb.ts'),
    load('/src/scenes/menger.ts'),
    load('/src/scenes/sierpinski.ts'),
    load('/src/scenes/cantor.ts'),
    load('/src/scenes/papercut.ts'),
    load('/src/scenes/rain.ts'),
    load('/src/scenes/lanterns.ts'),
    load('/src/scenes/neon.ts'),
    load('/src/scenes/underwater.ts'),
    load('/src/scenes/sunset.ts'),
    load('/src/scenes/phoenix.ts'),
    load('/src/scenes/velvet.ts'),
    load('/src/scenes/fountain.ts'),
    load('/src/scenes/starry.ts'),
    load('/src/scenes/laser.ts'),
    load('/src/scenes/blackhole.ts'),
    load('/src/scenes/cathedral.ts'),
    load('/src/scenes/highway.ts'),
    load('/src/scenes/pavilion.ts'),
    load('/src/scenes/eclipse.ts'),
  ]);
  mods = {
    Music: musicMod.Music,
    LyricTrack: lyricsMod.LyricTrack,
    Director: directorMod.Director,
    linkSameSceneShots: directorMod.linkSameSceneShots,
    toTimedShot: directorMod.toTimedShot,
    planShots: directorMod.planShots,
    STYLES: styleMod.STYLES,
    defaultFx: engineMod.defaultFx,
    armillarySpec: armillaryMod.armillarySpec,
    SCENES: catalogMod.SCENES,
    blendCameraPose: blendMod.blendCameraPose,
    poseLookAt: blendMod.poseLookAt,
    sameSceneBlend: blendMod.sameSceneBlend,
    Relief: reliefMod.Relief,
    Shatter: shatterMod.Shatter,
    Diorama: dioramaMod.Diorama,
    Bokeh: bokehMod.Bokeh,
    Tunnel: tunnelMod.Tunnel,
    Drive: driveMod.Drive,
    Kaleido: kaleidoMod.Kaleido,
    Flip: flipMod.Flip,
    Rings: ringsMod.Rings,
    Poster: posterMod.Poster,
    Ridges: ridgesMod.Ridges,
    Halftone: halftoneMod.Halftone,
    Particles: particlesMod.Particles,
    TypeWall: typewallMod.TypeWall,
    Ink: inkMod.Ink,
    ArmillaryScene: armSceneMod.ArmillaryScene,
    CardsScene: cardsMod.CardsScene,
    DebugScene: debugMod.DebugScene,
    SubdivideScene: subdivideMod.SubdivideScene,
    AlignScene: alignMod.AlignScene,
    ScopeScene: scopeMod.ScopeScene,
    Vinyl: vinylMod.Vinyl,
    Clouds: cloudsMod.Clouds,
    City: cityMod.City,
    Aurora: auroraMod.Aurora,
    CanvasScene: canvasMod.CanvasScene,
    Pillars: pillarsMod.Pillars,
    Ripple: rippleMod.Ripple,
    Channel: channelMod.Channel,
    Orb: orbMod.Orb,
    Menger: mengerMod.Menger,
    Sierpinski: sierpinskiMod.Sierpinski,
    Cantor: cantorMod.Cantor,
    PaperCut: papercutMod.PaperCut,
    RainScene: rainMod.RainScene,
    LanternScene: lanternsMod.LanternScene,
    NeonScene: neonMod.NeonScene,
    UnderwaterScene: underwaterMod.UnderwaterScene,
    SunsetScene: sunsetMod.SunsetScene,
    PhoenixScene: phoenixMod.PhoenixScene,
    VelvetScene: velvetMod.VelvetScene,
    FountainScene: fountainMod.FountainScene,
    StarryScene: starryMod.StarryScene,
    LaserScene: laserMod.LaserScene,
    buildHarmonicCoverRecolorScheme: laserMod.buildHarmonicCoverRecolorScheme,
    recolorCoverPixels: laserMod.recolorCoverPixels,
    evalLeadExponentialBreath: laserMod.evalLeadExponentialBreath,
    softKneeLimit: laserMod.softKneeLimit,
    evalLaserRadianceLimit: laserMod.evalLaserRadianceLimit,
    LEAD_EXP_SLOPE: laserMod.LEAD_EXP_SLOPE,
    BlackHoleScene: blackholeMod.BlackHoleScene,
    CathedralScene: cathedralMod.CathedralScene,
    HighwayScene: highwayMod.HighwayScene,
    PavilionScene: pavilionMod.PavilionScene,
    EclipseScene: eclipseMod.EclipseScene,
  };
});

after(async () => {
  if (vite) await vite.close();
});

/** 构造具有代表性段落起伏（含非整数小节余拍与加速段）的测试歌曲分析数据。 */
function buildMockFixture() {
  const { Music, LyricTrack, armillarySpec } = mods;
  const duration = 98;
  const bpm = 120;
  const beatLen = 60 / bpm;
  const meter = 4;
  const beats = [];
  const beatInBar = [];
  const tempo = [];
  const downbeats = [];
  for (let i = 0; i * beatLen <= duration; i++) {
    const t = +(i * beatLen).toFixed(4);
    beats.push(t);
    beatInBar.push(i % meter);
    tempo.push(bpm);
    if (i % meter === 0) downbeats.push(t);
  }
  // 故意构造含“4.5 小节”（如 verse 8..17s，末尾剩半小节余拍）与“build 升入 drop”的段落，复现切点边界场景
  const sections = [
    { start: 0, end: 8, label: 'intro', energy: 0.28, group: 0, vocal: false },
    { start: 8, end: 17, label: 'verse', energy: 0.46, group: 1, vocal: true },
    { start: 17, end: 33, label: 'build', energy: 0.62, group: 2, vocal: true },
    { start: 33, end: 57, label: 'drop', energy: 0.92, group: 3, vocal: false },
    { start: 57, end: 74, label: 'chorus', energy: 0.78, group: 4, vocal: true },
    { start: 74, end: 88, label: 'bridge', energy: 0.42, group: 5, vocal: true },
    { start: 88, end: duration, label: 'outro', energy: 0.25, group: 6, vocal: false },
  ];
  const envFps = 30;
  const envLen = Math.ceil(duration * envFps);
  const makeCurve = (base, amp, freq) => {
    const arr = new Float32Array(envLen);
    for (let i = 0; i < envLen; i++) {
      const t = i / envFps;
      const sec = sections.find((s) => t >= s.start && t < s.end) ?? sections[sections.length - 1];
      arr[i] = Math.max(0.02, Math.min(1, base * sec.energy + amp * (0.5 + 0.5 * Math.sin(t * freq))));
    }
    return arr;
  };
  const kicks = [];
  const snares = [];
  const hats = [];
  const accents = [];
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    kicks.push([b, 0.85]);
    if (i % 2 === 1) snares.push([b, 0.75]);
    if (i % meter === 0) accents.push([b, 0.9]);
    hats.push([b + beatLen * 0.5, 0.55]);
  }
  const analysis = {
    version: 1,
    duration,
    bpm,
    namedBpm: bpm,
    meter,
    beats,
    beatInBar,
    tempo,
    downbeats,
    sections,
    hits: { kick: kicks, snare: snares, hat: hats, accent: accents },
    env: {
      fps: envFps,
      rms: makeCurve(0.85, 0.15, 2.3),
      low: makeCurve(0.8, 0.2, 1.9),
      mid: makeCurve(0.7, 0.2, 3.1),
      high: makeCurve(0.55, 0.2, 4.7),
      onset: makeCurve(0.4, 0.25, 6.2),
    },
  };
  const music = new Music(analysis);

  const lines = [];
  for (let s = 4; s < duration - 6; s += 5.5) {
    const w0 = { text: '暗涌', start: s, end: s + 1.2 };
    const w1 = { text: '流光', start: s + 1.25, end: s + 2.6 };
    const w2 = { text: '夜色', start: s + 2.65, end: s + 4.1 };
    lines.push({
      start: s,
      end: s + 4.2,
      text: '暗涌流光夜色',
      timedWords: true,
      translation: 'Velvet current in the night',
      words: [w0, w1, w2],
    });
  }
  const lyrics = new LyricTrack(lines);

  const coverSize = 32;
  const coverPixels = new Uint8ClampedArray(coverSize * coverSize * 4);
  for (let y = 0; y < coverSize; y++) {
    for (let x = 0; x < coverSize; x++) {
      const o = (y * coverSize + x) * 4;
      const cx = x / coverSize - 0.5;
      const cy = y / coverSize - 0.5;
      const r = Math.hypot(cx, cy);
      coverPixels[o] = r < 0.28 ? 225 : 24;
      coverPixels[o + 1] = r < 0.28 ? 145 : 32;
      coverPixels[o + 2] = r < 0.28 ? 72 : 58;
      coverPixels[o + 3] = 255;
    }
  }
  const cover = new THREE.DataTexture(coverPixels, coverSize, coverSize, THREE.RGBAFormat);
  cover.needsUpdate = true;

  const palette = {
    ink: new THREE.Color(0.03, 0.04, 0.06),
    paper: new THREE.Color(0.94, 0.92, 0.88),
    signal: new THREE.Color(0.92, 0.52, 0.22),
    accent: new THREE.Color(0.24, 0.62, 0.88),
    light: false,
    backdrop: new THREE.Color(0.03, 0.04, 0.06),
    graphic: true,
    complexity: 0.12,
    mono: false,
    css: { ink: '#080a0f', paper: '#f0ebe0', signal: '#eb8538', accent: '#3d9ee0' },
  };

  const sampleRate = 8000;
  const totalSamples = sampleRate * 12;
  const left = new Int16Array(totalSamples);
  const right = new Int16Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    left[i] = Math.round(Math.sin(i * 0.09) * 14000);
    right[i] = Math.round(Math.cos(i * 0.09) * 14000);
  }
  const stereo = { left, right, rate: sampleRate };

  const init = {
    cover,
    coverPixels,
    coverSize,
    palette,
    music,
    lyrics,
    aspect: 16 / 9,
    title: '暗涌水廊测试曲',
    artists: ['BetterMV'],
    stereo,
    xyMusic: false,
    armillary: armillarySpec(analysis, 1001),
    seed: 0x9e3779b9,
  };

  return { analysis, music, lyrics, palette, cover, init };
}

/** 计算两个单位四元数之间的最小旋转夹角（弧度，0..π）。 */
function quatAngle(a, b) {
  const dot = Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w));
  return 2 * Math.acos(dot);
}

/** 计算两个四元数（忽略 ±q 符号）的分量欧氏差。 */
function quatComponentDiff(a, b) {
  const sign = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1;
  return Math.hypot(a.x - sign * b.x, a.y - sign * b.y, a.z - sign * b.z, a.w - sign * b.w);
}

test('cameraBlend 基础算子：poseLookAt 与最短球面弧插值在切点严格连续', () => {
  const { poseLookAt, blendCameraPose, sameSceneBlend, linkSameSceneShots } = mods;
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const refCam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 500);
  refCam.up.set(0, 0, 1);
  refCam.position.set(4.2, -7.5, 3.1);
  refCam.lookAt(0.5, 0.1, 0);
  poseLookAt(pos, quat, 4.2, -7.5, 3.1, 0.5, 0.1, 0, 0, 0, 1);
  assert.ok(pos.distanceTo(refCam.position) < 1e-9);
  assert.ok(quatComponentDiff(quat, refCam.quaternion) < 1e-9);

  // 构造两个反号四元数机位，验证跨越 cutStart 前后 0.1ms 无翻滚跳变
  const sec = { start: 0, end: 16, label: 'chorus', energy: 0.8, group: 0, vocal: true };
  const s1 = { index: 0, start: 0, end: 8, scene: 'velvet', variant: 'platter', section: sec, sectionIndex: 0, seed: 11, short: false };
  const s2 = { index: 1, start: 8, end: 16, scene: 'velvet', variant: 'sanctuary', section: sec, sectionIndex: 0, seed: 22, short: false };
  linkSameSceneShots([s1, s2]);

  const evalTest = (t, s, outPos, outQuat) => {
    if (s.variant === 'platter') {
      poseLookAt(outPos, outQuat, 0.5, 3.8, -t * 2.3 + 2.4, 0, 0.5, -t * 2.3 - 3.5);
      return 48;
    }
    poseLookAt(outPos, outQuat, -1.6, 0.72, -t * 2.3 + 4.8, 0.2, 2.6, -t * 2.3 - 10.5);
    outQuat.set(-outQuat.x, -outQuat.y, -outQuat.z, -outQuat.w); // 故意反号测试双覆盖最短弧保护
    return 54;
  };

  const cam = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 500);
  blendCameraPose(evalTest, 8 - 1e-4, s1, cam, 1.5);
  const beforePos = cam.position.clone();
  const beforeQuat = cam.quaternion.clone();
  const beforeFov = cam.fov;

  blendCameraPose(evalTest, 8 + 1e-4, s2, cam, 1.5);
  assert.ok(cam.position.distanceTo(beforePos) < 0.005, '切点前后位置必须平滑衔接');
  assert.ok(quatAngle(cam.quaternion, beforeQuat) < 0.002, '切点前后朝向四元数必须走最短弧平滑衔接');
  assert.ok(Math.abs(cam.fov - beforeFov) < 0.01, '切点前后 FOV 必须平滑衔接');
  assert.equal(sameSceneBlend(9.8, s2, 1.5), null, '超出平滑窗口后应完全收敛至目标机位');
});

test('Director 镜头调度：消除段尾硬切碎镜、正确挂接同场景 prevSame 链并移除同场景甩镜干扰', () => {
  const { Director, planShots, toTimedShot, STYLES, SCENES, VelvetScene } = mods;
  const { music, lyrics, palette, cover, init } = buildMockFixture();
  const allSceneIds = SCENES.map((s) => s.id);

  // 1. 遍历全部 5 种母风格验证常规混排调度
  for (const style of Object.values(STYLES)) {
    const shots = planShots(music, style, 0x12345678, { graphic: true, lyrics: true });
    assert.ok(shots.length >= 6);
    for (let i = 0; i < shots.length; i++) {
      const sh = shots[i];
      if (!sh.run) {
        assert.ok(sh.end - sh.start >= 0.84, `风格 ${style.id} 存在非加速串的亚秒级残片镜头: ${sh.scene} len=${sh.end - sh.start}`);
      }
      if (i > 0 && shots[i - 1].scene === sh.scene) {
        assert.ok(sh.prevSame, `同场景连续镜头必须挂接 prevSame (${sh.scene})`);
        const expectedPrev = toTimedShot(shots[i - 1]);
        assert.equal(sh.prevSame.scene, expectedPrev.scene);
        assert.equal(sh.prevSame.variant, expectedPrev.variant);
        assert.equal(sh.prevSame.start, expectedPrev.start);
        assert.equal(sh.prevSame.end, expectedPrev.end);
      } else {
        assert.equal(sh.prevSame, undefined, `跨场景镜头不应挂接 prevSame`);
      }
    }
  }

  // 2. 验证用户单开「暗涌水廊」(velvet) 时的全曲同场景连续调度
  const offAllExceptVelvet = new Set(allSceneIds.filter((id) => id !== 'velvet'));
  const velvetShots = planShots(music, STYLES.velvet, 0xabcdef01, { graphic: false, lyrics: true }, offAllExceptVelvet);
  const velvetScene = new VelvetScene(init, 'velvet');
  const director = new Director(
    STYLES.velvet,
    velvetShots,
    { velvet: velvetScene },
    music,
    lyrics,
    palette,
    init.armillary,
    cover,
    false,
    [],
  );

  // 检查 build 段末尾（17..33s）暗涌水廊不会产生每拍碎切，且所有相邻 velvet 镜头无 whip 甩镜或故障跳变
  let velvetPairs = 0;
  for (let i = 1; i < director.shots.length; i++) {
    const prev = director.shots[i - 1];
    const curr = director.shots[i];
    if (prev.scene === 'velvet' && curr.scene === 'velvet') {
      velvetPairs++;
      assert.ok(curr.prevSame, '相邻暗涌水廊镜头必须挂接 prevSame');
      assert.equal(curr.run, undefined, '暗涌水廊在加速段应合并保持连续运镜，不产生每拍碎切');
      assert.ok(curr.end - curr.start >= 0.84, '暗涌水廊镜头时长不应存在亚秒碎切');
      const f = director.frame((curr.cutStart ?? curr.start) + 0.01, 1 / 60, 16 / 9);
      assert.equal(f.fx.smearX, 0, '同场景平滑切点不应叠加横向 whip 甩镜');
      assert.equal(f.fx.smearY, 0, '同场景平滑切点不应叠加纵向 whip 甩镜');
      assert.equal(f.fx.glitch, 0, '同场景平滑切点不应叠加 glitch 故障跳变');
    }
  }
  assert.ok(velvetPairs >= 3, '单开暗涌水廊时应形成多段同场景连续切镜链');

  // 3. 验证城市天际（City）跨城区远距同场景切镜由导演层施加柔和暗场呼吸衔接，避免飞穿摩天楼硬闪
  const citySec = music.a.sections[1];
  const cityShots = [
    { scene: 'city', start: 8, end: 12, section: citySec, sectionIndex: 1, variant: 'high', seed: 101 },
    { scene: 'city', start: 12, end: 17, section: citySec, sectionIndex: 1, variant: 'horizon', seed: 202 },
  ];
  const cityDirector = new Director(
    STYLES.pulse,
    cityShots,
    { city: new mods.City(init, 'pulse') },
    music,
    lyrics,
    palette,
    init.armillary,
    cover,
    false,
    [],
  );
  const cityCutFrame = cityDirector.frame(12.01, 1 / 60, 16 / 9);
  assert.ok(cityCutFrame.fx.fade > 0.85, 'City 跨城区远距同场景切镜切点应有柔和暗场呼吸遮蔽');
});

test('全场景（40 场景）同场景连续切镜 60fps 相机连续性与随机进度条 Seek 纯函数一致性', () => {
  const m = mods;
  const { music, lyrics, palette, init } = buildMockFixture();
  const sceneSpecs = [
    ['velvet', () => new m.VelvetScene(init, 'velvet'), ['lounge', 'skim', 'platter', 'gallery', 'skim', 'lounge']],
    ['sunset', () => new m.SunsetScene(init, 'pulse'), ['horizon', 'beam', 'drift', 'halo', 'horizon']],
    ['phoenix', () => new m.PhoenixScene(init, 'pulse'), ['stage', 'soar', 'sonic', 'altar', 'stage']],
    ['underwater', () => new m.UnderwaterScene(init, 'pulse'), ['canyon', 'dive', 'orbit', 'abyss', 'canyon']],
    ['blackhole', () => new m.BlackHoleScene(init, 'pulse'), ['observatory', 'glide', 'horizon', 'astrolabe', 'observatory']],
    ['cathedral', () => new m.CathedralScene(init, 'pulse'), ['sanctuary', 'aisle', 'organ', 'soar', 'sanctuary']],
    ['highway', () => new m.HighwayScene(init, 'pulse'), ['cockpit', 'chase', 'bridge', 'warp', 'cockpit']],
    ['pavilion', () => new m.PavilionScene(init, 'pulse'), ['pavilion', 'water', 'eaves', 'zenith', 'pavilion']],
    ['eclipse', () => new m.EclipseScene(init, 'pulse'), ['canyon', 'corona', 'ridge', 'abyss', 'canyon']],
    ['aurora', () => new m.Aurora(init, 'pulse'), ['wide', 'lake', 'up', 'wide']],
    ['fountain', () => new m.FountainScene(init, 'pulse'), ['courtyard', 'orbit', 'skim', 'crown', 'courtyard']],
    ['starry', () => new m.StarryScene(init, 'pulse'), ['mirror', 'glide', 'zenith', 'astrolabe', 'mirror']],
    ['laser', () => new m.LaserScene(init, 'pulse'), ['arena', 'rig', 'booth', 'tunnel', 'arena']],
    ['clouds', () => new m.Clouds(init, 'pulse'), ['over', 'rise', 'skim', 'over']],
    ['clouds-ink', () => new m.Clouds(init, 'ink'), ['over', 'rise', 'skim', 'over']],
    ['pillars', () => new m.Pillars(init, 'pulse', init.seed), ['orbit', 'top', 'low', 'orbit']],
    ['lanterns', () => new m.LanternScene(init), ['shore', 'rise', 'wide', 'shore']],
    ['ridges', () => new m.Ridges(init, 'pulse'), ['front', 'low', 'drift', 'front']],
    ['ridges-ink', () => new m.Ridges(init, 'ink'), ['front', 'low', 'drift', 'front']],
    ['neon', () => new m.NeonScene(init), ['walk', 'low', 'up', 'walk']],
    ['channel', () => new m.Channel(init, 'pulse'), ['axis', 'roll', 'wall', 'axis']],
    ['menger', () => new m.Menger(init, 'pulse'), ['glide', 'look', 'glide', 'look']],
    ['sierpinski', () => new m.Sierpinski(init, 'pulse'), ['glide', 'look', 'glide', 'look']],
    ['cantor', () => new m.Cantor(init, 'pulse'), ['glide', 'look', 'glide', 'look']],
    ['canvas', () => new m.CanvasScene(init, 'pulse', init.seed), ['high', 'chase', 'side', 'front', 'high']],
    ['canvas-ink', () => new m.CanvasScene(init, 'ink', init.seed), ['high', 'chase', 'side', 'high']],
    ['drive', () => new m.Drive(init), ['push', 'roll', 'push', 'roll']],
    ['tunnel', () => new m.Tunnel(init, 'pulse'), ['rush', 'roll', 'wall', 'rush']],
    ['orb', () => new m.Orb(init, 'pulse'), ['wide', 'orbit', 'close', 'wide']],
    ['ripple', () => new m.Ripple(init, 'pulse'), ['face', 'tilt', 'low', 'face']],
    ['subdivide', () => new m.SubdivideScene(init, 'pulse'), ['ball', 'ball', 'ball']],
    ['rings', () => new m.Rings(init, 'pulse'), ['front', 'tilt', 'front', 'tilt']],
    ['diorama', () => new m.Diorama(init), ['drift', 'push', 'truck', 'tilt', 'pullback', 'drift']],
    ['vinyl', () => new m.Vinyl(init, 'pulse'), ['tilt', 'groove', 'top', 'tilt']],
    ['bokeh', () => new m.Bokeh(init), ['haze', 'focus', 'orbit', 'rise', 'haze']],
    ['particles', () => new m.Particles(init, 'pulse'), ['hold', 'burst', 'vortex', 'rain', 'hold']],
    ['relief', () => new m.Relief(init), ['fly', 'crane', 'side', 'dive', 'low', 'rise', 'fly']],
    ['shatter', () => new m.Shatter(init), ['wall', 'wall-close', 'wall-dutch', 'wall-edge', 'swarm-a', 'swarm-d', 'swarm-b', 'swarm-c', 'wall']],
    ['halftone', () => new m.Halftone(init, 'pulse'), ['in', 'pan', 'out', 'fine', 'in']],
    ['rain', () => new m.RainScene(init), ['pane', 'close', 'clear', 'pane']],
    ['papercut', () => new m.PaperCut(init), ['turn', 'bloom', 'turn', 'bloom']],
    ['scope', () => new m.ScopeScene(init), ['wave', 'xy', 'wave', 'xy']],
    ['flip', () => new m.Flip(init, 'pulse'), ['wave', 'burst', 'wave', 'burst']],
    ['align', () => new m.AlignScene(init), ['swing', 'swing', 'swing']],
    ['kaleido', () => new m.Kaleido(init, 'pulse'), ['petal', 'spiral', 'petal', 'spiral']],
    ['ink', () => new m.Ink(init, init.title), ['scroll', 'bloom', 'mist', 'scroll']],
    ['crystal', () => new m.ArmillaryScene(init), ['orbit', 'gather', 'orbit']],
    ['debug', () => new m.DebugScene(init), ['low', 'orbit', 'top', 'low']],
    ['typewall', () => new m.TypeWall(init), ['stack', 'split', 'solo', 'stack']],
    ['poster', () => new m.Poster(init, 'pulse'), ['stack', 'slab', 'split', 'stack']],
    ['cards', () => new m.CardsScene(init), ['stack', 'stack']],
    // City 近距同走廊机位验证平滑，跨城区远距切镜由导演层施加暗场呼吸保护防穿楼
    ['city-canyon', () => new m.City(init, 'pulse'), ['canyon', 'canyon', 'canyon']],
  ];
  const KNOWN_SCENES = sceneSpecs;

  // 精心挑选一组奇偶与高位交替翻转的种子，确保 side = random() < 0.5 ? -1 : 1 在相邻镜头间发生正负切换
  const seeds = [0x00000001, 0xfffffffe, 0x13579bdf, 0xea864202, 0x31415926, 0xcafe0001, 0x77777777, 0x88888888, 0x12348765];
  const shotDur = 5.0;
  const dt = 1 / 60;
  const sec = music.a.sections[3];

  for (const [label, createScene, variants] of KNOWN_SCENES) {
    const sceneId = label.split('-')[0];
    const scene = createScene();
    const shots = variants.map((variant, i) => ({
      index: i,
      start: 12 + i * shotDur,
      end: 12 + (i + 1) * shotDur,
      scene: sceneId,
      variant,
      section: sec,
      sectionIndex: 3,
      seed: seeds[i % seeds.length],
      short: false,
    }));
    m.linkSameSceneShots(shots);

    // 1. 切点前后 ±2 帧（60fps）逐步推进，断言切点帧不发生视角瞬移
    for (let i = 1; i < shots.length; i++) {
      const prevShot = shots[i - 1];
      const currShot = shots[i];
      const cut = currShot.start;

      const evalAt = (time, sh) => {
        const fx = m.defaultFx();
        scene.update({
          t: time,
          dt,
          shotT: time - sh.start,
          shot: sh,
          music,
          lyrics,
          palette,
          fx,
          aspect: 16 / 9,
        });
        return {
          pos: scene.camera.position.clone(),
          quat: scene.camera.quaternion.clone(),
          fov: scene.camera.fov,
        };
      };

      const pPre2 = evalAt(cut - 2 * dt, prevShot);
      const pPre1 = evalAt(cut - dt, prevShot);
      const pCut = evalAt(cut, currShot);
      const pPost1 = evalAt(cut + dt, currShot);

      const baseStepPos = pPre1.pos.distanceTo(pPre2.pos);
      const cutStepPos = pCut.pos.distanceTo(pPre1.pos);
      const postStepPos = pPost1.pos.distanceTo(pCut.pos);

      const cutStepAng = quatAngle(pCut.quat, pPre1.quat);
      const postStepAng = quatAngle(pPost1.quat, pCut.quat);
      const cutStepFov = Math.abs(pCut.fov - pPre1.fov);

      // Cards 是全曲唯一片头单镜（不参与连切），Poster 为平面网格排版（静态正交般机位），其余全部严格校验连续性
      if (label !== 'cards') {
        const posLimit = Math.max(1.2, baseStepPos * 3.5);
        assert.ok(
          cutStepPos <= posLimit && postStepPos <= posLimit,
          `[${label}] ${prevShot.variant} -> ${currShot.variant} 切点发生相机位置瞬移: cutStep=${cutStepPos.toFixed(4)} postStep=${postStepPos.toFixed(4)} (limit=${posLimit.toFixed(4)})`,
        );
        assert.ok(
          cutStepAng <= 0.14 && postStepAng <= 0.14,
          `[${label}] ${prevShot.variant} -> ${currShot.variant} 切点发生相机朝向瞬移: cutAng=${cutStepAng.toFixed(4)}rad postAng=${postStepAng.toFixed(4)}rad`,
        );
        assert.ok(
          cutStepFov <= 4.5,
          `[${label}] ${prevShot.variant} -> ${currShot.variant} 切点发生 FOV 突变: dFov=${cutStepFov.toFixed(4)}`,
        );
      }
    }

    // 2. 验证纯函数进度条任意 Seek 一致性（顺序求值 vs 逆序乱序求值误差 < 1e-9）
    const probeTimes = [
      { t: shots[0].start + 1.2, shot: shots[0] },
      { t: shots[1].start + 0.02, shot: shots[1] },
      { t: shots[1].start + 0.55, shot: shots[1] },
      { t: shots[shots.length - 1].start + 0.35, shot: shots[shots.length - 1] },
      { t: shots[shots.length - 1].start + 2.4, shot: shots[shots.length - 1] },
    ];
    const forwardPoses = probeTimes.map(({ t, shot }) => {
      scene.update({ t, dt, shotT: t - shot.start, shot, music, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
      return {
        pos: scene.camera.position.clone(),
        quat: scene.camera.quaternion.clone(),
        fov: scene.camera.fov,
      };
    });
    for (let idx = probeTimes.length - 1; idx >= 0; idx--) {
      const { t, shot } = probeTimes[idx];
      scene.update({ t, dt, shotT: t - shot.start, shot, music, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
      const ref = forwardPoses[idx];
      assert.ok(
        scene.camera.position.distanceTo(ref.pos) < 1e-9,
        `[${label}] 随机跳转 seek 后相机位置不一致 (t=${t})`,
      );
      assert.ok(
        quatComponentDiff(scene.camera.quaternion, ref.quat) < 1e-9,
        `[${label}] 随机跳转 seek 后相机朝向不一致 (t=${t})`,
      );
      assert.ok(
        Math.abs(scene.camera.fov - ref.fov) < 1e-9,
        `[${label}] 随机跳转 seek 后相机 FOV 不一致 (t=${t})`,
      );
    }
  }
});

test('LaserScene 激光舞台：圆锥激光发射源位于顶部桁架且 DJ 挥手动作幅度收敛自然', () => {
  const m = mods;
  const { music, lyrics, palette, init } = buildMockFixture();
  const laser = new m.LaserScene(init, 'pulse');

  // 1. 验证激光发射机位：顶部桁架而非专辑封面正中央 (y=8.6)
  assert.ok(
    laser.uniforms.uConePitch.value < -0.15,
    `uConePitch 初始值应为顶部桁架下倾角 (< -0.15)，实测为 ${laser.uniforms.uConePitch.value}`,
  );

  let coneMeshFound = false;
  laser.scene.traverse((obj) => {
    if (obj.material && obj.material.vertexShader && obj.material.vertexShader.includes('aConeSpec')) {
      coneMeshFound = true;
      assert.ok(
        !obj.material.vertexShader.includes('8.6'),
        '激光圆锥顶点着色器不应包含中心封面高度 8.6',
      );
      assert.ok(
        obj.material.vertexShader.includes('18.05'),
        '激光圆锥顶点着色器应发射自舞台顶部桁架机位 (y=18.05)',
      );
    }
  });
  assert.ok(coneMeshFound, '应找到激光圆锥网格对象');

  // 2. 验证 DJ 挥舞动作收敛与全运镜稳定性：在所有镜头变体（arena, tunnel, booth, rig）与曲目全段落连续采样，手臂绝不出现伸直成棍 (>175°) 或狂甩指挥家姿态 (shoulderZ > 1.6 rad)
  const dj = laser.djNodes;
  const variants = ['arena', 'tunnel', 'booth', 'rig'];
  for (const variant of variants) {
    for (let secIdx = 0; secIdx < music.a.sections.length; secIdx++) {
      const sec = music.a.sections[secIdx];
      const shot = {
        index: secIdx,
        start: sec.start,
        end: sec.end,
        scene: 'laser',
        variant,
        section: sec,
        sectionIndex: secIdx,
        seed: 12345 + secIdx,
        short: false,
      };

      const duration = sec.end - sec.start;
      const steps = Math.max(10, Math.floor(duration * 10));
      for (let step = 0; step < steps; step++) {
        const t = sec.start + (step / steps) * duration;
        laser.update({
          t,
          dt: 0.1,
          shotT: t - shot.start,
          shot,
          music,
          lyrics,
          palette,
          fx: m.defaultFx(),
          aspect: 16 / 9,
        });

        // 验证相机机位与朝向数值合法（无 NaN/无穷大）
        assert.ok(!Number.isNaN(laser.camera.position.x), `[${variant}] 相机 X 坐标不应为 NaN (t=${t})`);
        assert.ok(!Number.isNaN(laser.camera.position.y), `[${variant}] 相机 Y 坐标不应为 NaN (t=${t})`);
        assert.ok(!Number.isNaN(laser.camera.fov), `[${variant}] 相机 FOV 不应为 NaN (t=${t})`);

        // 检查右手（严禁绕 Z 轴向左右两侧横撇抬手，必须沿 X 轴往正前上方抬举）
        const rShZ = dj.shoulderR.rotation.z;
        const rElBend = Math.hypot(dj.elbowR.rotation.x, dj.elbowR.rotation.z);
        assert.ok(
          Math.abs(rShZ) < 0.25,
          `[${variant}:${sec.label}] DJ 右肩禁止向侧面外展挥手 (|rShZ|=${Math.abs(rShZ).toFixed(3)} >= 0.25) (t=${t.toFixed(2)})`,
        );
        assert.ok(
          rElBend > 0.6,
          `[${variant}:${sec.label}] DJ 右肘应保持自然屈肘 (rElBend=${rElBend.toFixed(3)} <= 0.6)，不应伸直成棍 (t=${t.toFixed(2)})`,
        );

        // 检查左手（严禁绕 Z 轴向左右两侧横撇抬手）
        const lShZ = dj.shoulderL.rotation.z;
        const lElBend = Math.hypot(dj.elbowL.rotation.x, dj.elbowL.rotation.z);
        assert.ok(
          Math.abs(lShZ) < 0.25,
          `[${variant}:${sec.label}] DJ 左肩禁止向侧面外展挥手 (|lShZ|=${Math.abs(lShZ).toFixed(3)} >= 0.25) (t=${t.toFixed(2)})`,
        );
        assert.ok(
          lElBend > 0.6,
          `[${variant}:${sec.label}] DJ 左肘应保持自然屈肘 (lElBend=${lElBend.toFixed(3)} <= 0.6)，不应伸直成棍 (t=${t.toFixed(2)})`,
        );
      }
    }
  }
});

test('LaserScene 激光舞台：极端音频工况（超高速 BPM 200 / 极慢 BPM 50 / 极端连续底鼓军鼓冲击 / 随机跳转）动作与发射源稳健性', () => {
  const m = mods;
  const bpmCases = [200, 50];
  for (const bpm of bpmCases) {
    const { lyrics, palette, init } = buildMockFixture();
    const duration = 60;
    const beatLen = 60 / bpm;
    const beats = [];
    const downbeats = [];
    for (let i = 0; i * beatLen <= duration; i++) {
      const t = +(i * beatLen).toFixed(4);
      beats.push(t);
      if (i % 4 === 0) downbeats.push(t);
    }
    const sections = [
      { start: 0, end: 15, label: 'build', energy: 0.7, group: 0, vocal: false },
      { start: 15, end: 45, label: 'drop', energy: 1.0, group: 1, vocal: false },
      { start: 45, end: duration, label: 'outro', energy: 0.3, group: 2, vocal: false },
    ];
    const kicks = beats.map((b) => [b, 1.0]);
    const snares = beats.filter((_, i) => i % 2 === 1).map((b) => [b, 1.0]);
    const mockMusic = new m.Music({
      duration,
      bpm,
      namedBpm: bpm,
      meter: 4,
      beats,
      beatInBar: beats.map((_, i) => i % 4),
      tempo: beats.map(() => bpm),
      downbeats,
      sections,
      hits: { kick: kicks, snare: snares },
      roles: {
        kick: kicks,
        snare: snares,
        synthStab: kicks,
        lead: kicks,
      },
      env: {
        kick: new Float32Array(Math.ceil(duration * 30)).fill(0.9),
        bass: new Float32Array(Math.ceil(duration * 30)).fill(0.95),
        snare: new Float32Array(Math.ceil(duration * 30)).fill(0.85),
        vocal: new Float32Array(Math.ceil(duration * 30)).fill(0.1),
        chroma: new Float32Array(Math.ceil(duration * 30) * 12).fill(0.5),
      },
    });

    const laser = new m.LaserScene({ ...init, music: mockMusic }, 'pulse');
    const dj = laser.djNodes;
    const variants = ['arena', 'tunnel', 'booth', 'rig'];

    for (const variant of variants) {
      const shot = {
        index: 0,
        start: 0,
        end: duration,
        scene: 'laser',
        variant,
        section: sections[1],
        sectionIndex: 1,
        seed: 9999,
        short: false,
      };

      const testTimes = [
        ...Array.from({ length: 30 }, (_, i) => 15 + i * 0.9),
        25.0, 16.0, 38.0, 18.5, 42.0,
      ];

      for (const t of testTimes) {
        laser.update({
          t,
          dt: 0.05,
          shotT: t - shot.start,
          shot,
          music: mockMusic,
          lyrics,
          palette,
          fx: m.defaultFx(),
          aspect: 16 / 9,
        });

        assert.ok(!Number.isNaN(laser.camera.position.x), `相机 X 坐标不应为 NaN`);
        assert.ok(!Number.isNaN(laser.camera.position.y), `相机 Y 坐标不应为 NaN`);
        assert.ok(!Number.isNaN(laser.camera.fov), `相机 FOV 不应为 NaN`);

        const rShZ = dj.shoulderR.rotation.z;
        const lShZ = dj.shoulderL.rotation.z;
        assert.ok(Math.abs(rShZ) < 0.25, `极端工况下 DJ 右肩禁止往侧面抬手 (|rShZ|=${Math.abs(rShZ).toFixed(3)} >= 0.25)`);
        assert.ok(Math.abs(lShZ) < 0.25, `极端工况下 DJ 左肩禁止往侧面抬手 (|lShZ|=${Math.abs(lShZ).toFixed(3)} >= 0.25)`);

        const rElBend = Math.hypot(dj.elbowR.rotation.x, dj.elbowR.rotation.z);
        const lElBend = Math.hypot(dj.elbowL.rotation.x, dj.elbowL.rotation.z);
        assert.ok(rElBend >= 0.65 && rElBend <= 1.35, `极端工况下 DJ 右肘屈曲度异常 (${rElBend.toFixed(3)})`);
        assert.ok(lElBend >= 0.65 && lElBend <= 1.35, `极端工况下 DJ 左肘屈曲度异常 (${lElBend.toFixed(3)})`);

        assert.ok(dj.shoulderR.rotation.x < -0.5, `DJ 右臂大臂应往前方抬起 (rotX=${dj.shoulderR.rotation.x.toFixed(3)})`);
        assert.ok(dj.shoulderL.rotation.x < -0.5, `DJ 左臂大臂应往前方抬起 (rotX=${dj.shoulderL.rotation.x.toFixed(3)})`);

        // 当右手完全抬起律动时，验证三维运动学坐标严格满足“往前往上抬，而非往左往右抬”
        if (laser.djArmRaiseR > 0.85) {
          dj.root.updateMatrixWorld(true);
          const invSpine = dj.spine.matrixWorld.clone().invert();
          const shLocal = new THREE.Vector3().setFromMatrixPosition(dj.shoulderR.matrixWorld).applyMatrix4(invSpine);
          const wristLocal = new THREE.Vector3().setFromMatrixPosition(dj.handR.matrixWorld).applyMatrix4(invSpine);
          const dx = wristLocal.x - shLocal.x;
          const dy = wristLocal.y - shLocal.y;
          const dz = wristLocal.z - shLocal.z;
          assert.ok(dz > 0.28, `DJ 抬手时手腕必须位于肩部正前方 (dz=${dz.toFixed(3)} <= 0.28)`);
          assert.ok(dy > 0.08, `DJ 抬手时手腕必须往肩部上方抬起 (dy=${dy.toFixed(3)} <= 0.08)`);
          assert.ok(Math.abs(dx) < 0.06, `DJ 抬手时严禁往左右两侧横撇 (|dx|=${Math.abs(dx).toFixed(3)} >= 0.06)`);
        }
      }
    }
  }
});

test('LaserScene 激光舞台：Drop 能量骤降时强度与光束动态回落 & 激光颜色严格绑定每句歌词开头切换', () => {
  const m = mods;
  const { music, lyrics, palette, init } = buildMockFixture();

  // 1. 验证 Drop 能量动态回落逻辑（如《Nothing Ever After》3:25 处能量暴跌场景）
  const duration = 60;
  const bpm = 120;
  const beatLen = 60 / bpm; // 0.5s
  const beats = [];
  const downbeats = [];
  for (let i = 0; i * beatLen <= duration; i++) {
    const t = +(i * beatLen).toFixed(4);
    beats.push(t);
    if (i % 4 === 0) downbeats.push(t);
  }
  const sections = [
    { start: 0, end: 10, label: 'verse', energy: 0.5, group: 0, vocal: true },
    { start: 10, end: 40, label: 'drop', energy: 0.95, group: 1, vocal: false },
    { start: 40, end: duration, label: 'outro', energy: 0.3, group: 2, vocal: false },
  ];
  const envFps = 30;
  const envLen = Math.ceil(duration * envFps);
  const lowArr = new Float32Array(envLen).fill(0.85); // 默认高能
  const rmsArr = new Float32Array(envLen).fill(0.90);
  // 在 25s ~ 32s 模拟 Drop 段内能量骤降（low 暴跌至 0.08，rms 降至 0.42）
  for (let i = Math.round(25 * envFps); i < Math.round(32 * envFps); i++) {
    lowArr[i] = 0.08;
    rmsArr[i] = 0.42;
  }
  const kicks = beats.map((b) => [b, (b >= 25 && b < 32) ? 0 : 0.9]); // 能量骤降时底鼓停歇
  const snares = beats.filter((_, i) => i % 2 === 1).map((b) => [b, (b >= 25 && b < 32) ? 0 : 0.8]);

  const dropTestMusic = new m.Music({
    version: 1,
    duration,
    bpm,
    namedBpm: bpm,
    meter: 4,
    beats,
    beatInBar: beats.map((_, i) => i % 4),
    tempo: beats.map(() => bpm),
    downbeats,
    sections,
    hits: { kick: kicks, snare: snares },
    roles: { kick: kicks, snare: snares, synthStab: kicks, lead: kicks },
    env: {
      fps: envFps,
      rms: rmsArr,
      low: lowArr,
      mid: new Float32Array(envLen).fill(0.5),
      high: new Float32Array(envLen).fill(0.4),
      onset: new Float32Array(envLen).fill(0.3),
    },
  });

  // 构造明确起止的两句歌词：第一句 [12.0s, 17.0s]，第二句 [19.0s, 24.0s]
  const lyricLines = [
    { start: 12.0, end: 17.0, text: '第一句开唱到结尾', timedWords: true, words: [{ text: '开唱', start: 12.0, end: 13.5 }, { text: '结尾', start: 15.0, end: 17.0 }] },
    { start: 19.0, end: 24.0, text: '第二句换色再开唱', timedWords: true, words: [{ text: '换色', start: 19.0, end: 20.5 }, { text: '再唱', start: 22.0, end: 24.0 }] },
  ];
  const lyricTrack = new m.LyricTrack(lyricLines);

  const laser = new m.LaserScene({ ...init, music: dropTestMusic, lyrics: lyricTrack }, 'pulse');
  const dropShot = {
    index: 1,
    start: 10,
    end: 40,
    scene: 'laser',
    variant: 'arena',
    section: sections[1],
    sectionIndex: 1,
    seed: 1234,
    short: false,
  };

  const updateAt = (t) => {
    laser.update({
      t,
      dt: 0.05,
      shotT: t - dropShot.start,
      shot: dropShot,
      music: dropTestMusic,
      lyrics: lyricTrack,
      palette,
      fx: m.defaultFx(),
      aspect: 16 / 9,
    });
  };

  // (1) 测试 Drop 高能爆发期 (t = 15.0s)
  updateAt(15.0);
  const powerClimax = laser.uniforms.uDropPower.value;
  assert.ok(powerClimax >= 0.85, `Drop 高潮期 dropPower 应处于高位 (>=0.85)，实测为 ${powerClimax.toFixed(3)}`);

  // (2) 测试 Drop 能量骤降期 (t = 28.0s，模拟 3:25 处低频塌缩与底鼓停顿)
  updateAt(28.0);
  const powerDrop = laser.uniforms.uDropPower.value;
  assert.ok(
    powerDrop >= 0.35 && powerDrop <= 0.48,
    `Drop 能量骤降时 dropPower 应动态回落至 0.35~0.48 范围，实测为 ${powerDrop.toFixed(3)}`,
  );
  assert.ok(
    powerDrop < powerClimax * 0.65,
    `Drop 骤降期功率相比高潮期应有明显回落 (powerDrop=${powerDrop.toFixed(3)}, powerClimax=${powerClimax.toFixed(3)})`,
  );

  // (3) 测试无 low/rms 的 mock 音频保底兼容性
  const mockNoEnvMusic = new m.Music({
    version: 1,
    duration,
    bpm,
    namedBpm: bpm,
    meter: 4,
    beats,
    beatInBar: beats.map((_, i) => i % 4),
    tempo: beats.map(() => bpm),
    downbeats,
    sections,
    hits: { kick: kicks, snare: snares },
    roles: { kick: kicks, snare: snares, synthStab: kicks, lead: kicks },
    env: { kick: new Float32Array(10), snare: new Float32Array(10) }, // 无 low/rms
  });
  laser.update({
    t: 28.0,
    dt: 0.05,
    shotT: 18.0,
    shot: dropShot,
    music: mockNoEnvMusic,
    lyrics: lyricTrack,
    palette,
    fx: m.defaultFx(),
    aspect: 16 / 9,
  });
  assert.equal(laser.uniforms.uDropPower.value, 1.0, '无 low/rms 包络的 mock 音频应安全保底为 1.0');

  // 2. 验证激光颜色切换时机严格绑定每句歌词开头时间戳
  // 采样第一句歌词开头时刻 (t = 12.0s)
  updateAt(12.0);
  const colorAtLine0Start = laser.uniforms.uLaserPrimary.value.clone();
  const palBaseLine0Start = laser.uniforms.uPalBase.value;

  // 采样第一句歌词中途时刻 (t = 13.5s、t = 15.0s、t = 16.5s)
  // 无论期间军鼓如何击打，颜色槽必须严格保持恒定不变
  for (const midT of [13.5, 15.0, 16.5]) {
    updateAt(midT);
    const colorMid = laser.uniforms.uLaserPrimary.value;
    const palBaseMid = laser.uniforms.uPalBase.value;
    assert.equal(
      palBaseMid,
      palBaseLine0Start,
      `在第一句歌词唱诵中途 (t=${midT}s)，色彩基槽 uPalBase 应绝对锁定在句首色彩，不得突变跳色`,
    );
    assert.ok(
      colorMid.distanceTo(colorAtLine0Start) < 1e-4,
      `在第一句歌词唱诵中途 (t=${midT}s)，主激光色彩 uLaserPrimary 应与句首一致`,
    );
  }

  // 采样第二句歌词开头时刻 (t = 19.0s)
  updateAt(19.0);
  const palBaseLine1Start = laser.uniforms.uPalBase.value;
  assert.notEqual(
    palBaseLine1Start,
    palBaseLine0Start,
    `第二句歌词开头时刻 (t=19.0s) 应精准推进切换为下一个色槽`,
  );

  // 采样第二句歌词中途时刻 (t = 21.0s、t = 23.0s)
  for (const midT of [21.0, 23.0]) {
    updateAt(midT);
    const palBaseMid = laser.uniforms.uPalBase.value;
    assert.equal(
      palBaseMid,
      palBaseLine1Start,
      `在第二句歌词唱诵中途 (t=${midT}s)，色彩槽应锁定在第二句句首色彩`,
    );
  }

  // 3. 验证纯音乐（无歌词 lines: []）时按 4 小节乐句下拍推进
  const emptyLyricTrack = new m.LyricTrack([]);
  laser.update({
    t: 0.1,
    dt: 0.05,
    shotT: 0.1,
    shot: { ...dropShot, section: sections[0] },
    music: dropTestMusic,
    lyrics: emptyLyricTrack,
    palette,
    fx: m.defaultFx(),
    aspect: 16 / 9,
  });
  const colorBar0 = laser.uniforms.uPalBase.value;
  // 在前 3 个小节内（t < 8.0s），纯音乐不应高频跳切
  laser.update({
    t: 3.5,
    dt: 0.05,
    shotT: 3.5,
    shot: { ...dropShot, section: sections[0] },
    music: dropTestMusic,
    lyrics: emptyLyricTrack,
    palette,
    fx: m.defaultFx(),
    aspect: 16 / 9,
  });
  assert.equal(laser.uniforms.uPalBase.value, colorBar0, '纯音乐前 4 小节内应保持稳步色相，不因节拍高频跳变');
});

test('Challenger 2 对抗实证：100次随机跨越 Seek 幂等性、无歌词 Fallback 稳态与极端声学稳定性压测', () => {
  const m = mods;
  const fixture = buildMockFixture();
  const { music, lyrics, palette, init } = fixture;

  const getShotAt = (t) => {
    const secIdx = music.sectionIndex(t);
    const sec = music.a.sections[secIdx] ?? music.a.sections[0];
    return {
      index: secIdx,
      start: sec.start,
      end: sec.end,
      scene: 'laser',
      variant: 'arena',
      section: sec,
      sectionIndex: secIdx,
      seed: 9988,
      short: false,
    };
  };

  const makeCtx = (scene, t, customMusic = music, customLyrics = lyrics) => {
    const shot = getShotAt(t);
    return {
      t,
      dt: 0.05,
      shotT: t - shot.start,
      shot,
      music: customMusic,
      lyrics: customLyrics,
      palette,
      fx: m.defaultFx(),
      aspect: 16 / 9,
    };
  };

  // -------------------------------------------------------------
  // 实证压测 1：随机 Seek 幂等性检验（100 次跨时间段随机跨越）
  // -------------------------------------------------------------
  // 断言：同一时间戳 t 无论经过何种 Seek 路径到达，其计算出的 dropPower 与 activeUnisonSlot 必须完全相等（严格纯函数 f(t)，零状态残留）
  const persistentLaser = new m.LaserScene({ ...init, music, lyrics }, 'pulse');

  // 线性同余随机数发生器，确保 100 次压测结果具有严格可重现性
  let seed = 123456789;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 生成 100 个随机 Seek 目标时间戳（全面覆盖 intro, verse, build, drop, chorus, bridge, outro 以及边界点）
  const testTimestamps = [];
  // 注入关键结构性边界点
  testTimestamps.push(0.0, 0.05, 7.99, 8.0, 8.01, 16.99, 17.0, 25.0, 32.99, 33.0, 33.01, 56.99, 57.0, 73.99, 74.0, 87.99, 88.0, 97.9);
  // 注入歌词起止边界点
  for (const line of lyrics.lines.slice(0, 5)) {
    testTimestamps.push(line.start, line.start + 0.01, line.end, line.end + 0.5, line.end + 1.25);
  }
  // 补足至 100 个随机分布时间戳
  while (testTimestamps.length < 100) {
    const t = +(rand() * (music.duration - 0.2)).toFixed(4);
    testTimestamps.push(t);
  }

  for (let idx = 0; idx < testTimestamps.length; idx++) {
    const targetT = testTimestamps[idx];

    // 基准 1：独立全新实例在 targetT 下的计算结果（绝对单点标准）
    const freshLaser = new m.LaserScene({ ...init, music, lyrics }, 'pulse');
    freshLaser.update(makeCtx(freshLaser, targetT));

    const expectedDropPower = freshLaser.uniforms.uDropPower.value;
    const expectedPalBase = freshLaser.uniforms.uPalBase.value;
    const expectedPalSpan = freshLaser.uniforms.uPalSpan.value;
    const expectedSheetSpread = freshLaser.uniforms.uSheetSpread.value;
    const expectedLaserPrimary = freshLaser.uniforms.uLaserPrimary.value.clone();
    const expectedBeamPower0 = freshLaser.beamStyleAttr.array[0];
    const expectedBeamMix0 = freshLaser.beamStyleAttr.array[1];

    // 路径扰动：让持久实例先经历 5 次随机跳跃（前跳、后跳、跨段大范围跳跃），制造潜在的时序状态污染
    for (let jump = 0; jump < 5; jump++) {
      const noisyT = +(rand() * (music.duration - 0.2)).toFixed(4);
      persistentLaser.update(makeCtx(persistentLaser, noisyT));
    }

    // 最终跳转到目标 targetT 进行求值
    persistentLaser.update(makeCtx(persistentLaser, targetT));

    const actualDropPower = persistentLaser.uniforms.uDropPower.value;
    const actualPalBase = persistentLaser.uniforms.uPalBase.value;
    const actualPalSpan = persistentLaser.uniforms.uPalSpan.value;
    const actualSheetSpread = persistentLaser.uniforms.uSheetSpread.value;
    const actualLaserPrimary = persistentLaser.uniforms.uLaserPrimary.value;
    const actualBeamPower0 = persistentLaser.beamStyleAttr.array[0];
    const actualBeamMix0 = persistentLaser.beamStyleAttr.array[1];

    // 严格断言零状态残留
    assert.ok(
      Math.abs(actualDropPower - expectedDropPower) < 1e-6,
      `[Seek 幂等性测试 #${idx}] t=${targetT}s 处 uDropPower 出现跨帧状态残留: actual=${actualDropPower}, expected=${expectedDropPower}`,
    );
    assert.equal(
      actualPalBase,
      expectedPalBase,
      `[Seek 幂等性测试 #${idx}] t=${targetT}s 处 uPalBase 色槽不一致: actual=${actualPalBase}, expected=${expectedPalBase}`,
    );
    assert.equal(
      actualPalSpan,
      expectedPalSpan,
      `[Seek 幂等性测试 #${idx}] t=${targetT}s 处 uPalSpan 渐变跨度不一致: actual=${actualPalSpan}, expected=${expectedPalSpan}`,
    );
    assert.ok(
      Math.abs(actualSheetSpread - expectedSheetSpread) < 1e-6,
      `[Seek 幂等性测试 #${idx}] t=${targetT}s 处 uSheetSpread 张角不一致: actual=${actualSheetSpread}, expected=${expectedSheetSpread}`,
    );
    assert.ok(
      actualLaserPrimary.distanceTo(expectedLaserPrimary) < 1e-5,
      `[Seek 幂等性测试 #${idx}] t=${targetT}s 处 uLaserPrimary 色彩向量不一致: dist=${actualLaserPrimary.distanceTo(expectedLaserPrimary)}`,
    );
    assert.ok(
      Math.abs(actualBeamPower0 - expectedBeamPower0) < 1e-5,
      `[Seek 幂等性测试 #${idx}] t=${targetT}s 处 beamStyle[0] 功率不一致: actual=${actualBeamPower0}, expected=${expectedBeamPower0}`,
    );
    assert.ok(
      Math.abs(actualBeamMix0 - expectedBeamMix0) < 1e-5,
      `[Seek 幂等性测试 #${idx}] t=${targetT}s 处 beamStyle[1] 颜色混合不一致: actual=${actualBeamMix0}, expected=${expectedBeamMix0}`,
    );
  }

  // -------------------------------------------------------------
  // 实证压测 2：纯音乐（无歌词 lines: []）稳态与节奏呼吸检验
  // -------------------------------------------------------------
  // 验证在纯音乐（lines: []）Drop 段落中，颜色槽位是否严格按 4 小节乐句下拍稳定推进，
  // 且在 32 秒内变色频率在合理乐理区间（120BPM 时约每 8 秒换一次色，共 3 次），绝无军鼓高频乱闪。
  const pureDropDuration = 32;
  const pureDropBpm = 120;
  const pureDropBeatLen = 60 / pureDropBpm; // 0.5s
  const pureDropBeats = [];
  const pureDropDownbeats = [];
  const aggressiveKicks = [];
  const aggressiveSnares = [];
  for (let i = 0; i * pureDropBeatLen <= pureDropDuration; i++) {
    const t = +(i * pureDropBeatLen).toFixed(4);
    pureDropBeats.push(t);
    if (i % 4 === 0) pureDropDownbeats.push(t);
    aggressiveKicks.push([t, 1.0]);
    // 注入密集的军鼓滚奏与切分重击（每半拍一击，测试军鼓是否会引发乱闪）
    aggressiveSnares.push([t + pureDropBeatLen * 0.5, 1.0]);
  }
  const pureDropMusic = new m.Music({
    version: 1,
    duration: pureDropDuration,
    bpm: pureDropBpm,
    namedBpm: pureDropBpm,
    meter: 4,
    beats: pureDropBeats,
    beatInBar: pureDropBeats.map((_, i) => i % 4),
    tempo: pureDropBeats.map(() => pureDropBpm),
    downbeats: pureDropDownbeats,
    sections: [{ start: 0, end: pureDropDuration, label: 'drop', energy: 0.95, group: 0, vocal: false }],
    hits: { kick: aggressiveKicks, snare: aggressiveSnares },
    roles: { kick: aggressiveKicks, snare: aggressiveSnares },
    env: {
      fps: 30,
      low: new Float32Array(pureDropDuration * 30).fill(0.85),
      rms: new Float32Array(pureDropDuration * 30).fill(0.90),
    },
  });

  const emptyLyrics = new m.LyricTrack([]);
  const pureDropLaser = new m.LaserScene({ ...init, music: pureDropMusic, lyrics: emptyLyrics }, 'pulse');
  const pureDropShot = {
    index: 0,
    start: 0,
    end: pureDropDuration,
    scene: 'laser',
    variant: 'arena',
    section: pureDropMusic.a.sections[0],
    sectionIndex: 0,
    seed: 5566,
    short: false,
  };

  // 在 32 秒纯乐 Drop 中，以 60 FPS (dt = 0.01667s) 高频连续推进，总计 1920 帧，检测色彩跳变事件
  const fps = 60;
  const frameDt = 1 / fps;
  const transitions = [];
  let prevSlot = null;

  for (let t = 0.0; t < pureDropDuration; t += frameDt) {
    const curT = +t.toFixed(4);
    pureDropLaser.update({
      t: curT,
      dt: frameDt,
      shotT: curT,
      shot: pureDropShot,
      music: pureDropMusic,
      lyrics: emptyLyrics,
      palette,
      fx: m.defaultFx(),
      aspect: 16 / 9,
    });
    const curSlot = pureDropLaser.uniforms.uPalBase.value;

    if (prevSlot === null) {
      prevSlot = curSlot;
    } else if (curSlot !== prevSlot) {
      transitions.push({ t: curT, from: prevSlot, to: curSlot });
      prevSlot = curSlot;
    }
  }

  // 断言 1：在 32 秒纯乐 Drop 区间内，色彩跳变次数必须严格处于合理乐理区间（在 120BPM 下每 8 秒换一次色，32 秒内切换 3 次）
  assert.equal(
    transitions.length,
    3,
    `纯乐 Drop 在 32 秒内变色次数应精准为 3 次 (实际检测到 ${transitions.length} 次)，杜绝军鼓高频乱闪。切换时点: ${JSON.stringify(transitions.map(x => x.t))}`,
  );

  // 断言 2：每次变色时点必须严格与 4 小节下拍对齐 (t 为 8.0s 的倍数点：8s, 16s, 24s, 32s)，误差不超过 1 帧
  for (const trans of transitions) {
    const expectedTimes = [8.0, 16.0, 24.0, 32.0];
    const isMatched = expectedTimes.some((et) => Math.abs(trans.t - et) <= frameDt * 1.5);
    assert.ok(
      isMatched,
      `变色时点 t=${trans.t}s 必须严格对齐 4 小节下拍周期点 (8s, 16s, 24s, 32s)`,
    );
  }

  // 断言 3：验证各乐句内部（如 0.5s~7.5s, 8.5s~15.5s, 16.5s~23.5s, 24.5s~31.5s），即使面对密集军鼓重击，色槽恒定不变
  for (const phraseWindow of [[0.5, 7.5], [8.5, 15.5], [16.5, 23.5], [24.5, 31.5]]) {
    const [wStart, wEnd] = phraseWindow;
    pureDropLaser.update({
      t: wStart,
      dt: 0.05,
      shotT: wStart,
      shot: pureDropShot,
      music: pureDropMusic,
      lyrics: emptyLyrics,
      palette,
      fx: m.defaultFx(),
      aspect: 16 / 9,
    });
    const slotStart = pureDropLaser.uniforms.uPalBase.value;

    for (let checkT = wStart + 0.5; checkT <= wEnd; checkT += 0.5) {
      pureDropLaser.update({
        t: checkT,
        dt: 0.05,
        shotT: checkT,
        shot: pureDropShot,
        music: pureDropMusic,
        lyrics: emptyLyrics,
        palette,
        fx: m.defaultFx(),
        aspect: 16 / 9,
      });
      assert.equal(
        pureDropLaser.uniforms.uPalBase.value,
        slotStart,
        `在乐句内部 [${wStart}s, ${wEnd}s] 的 t=${checkT}s 处，色槽必须严格稳定，不受连续军鼓干扰`,
      );
    }
  }

  // -------------------------------------------------------------
  // 实证压测 3：缺少声学包络 / 极端边界稳定性检验
  // -------------------------------------------------------------
  // Case 3.1: 完全缺失 low/rms 包络的 mock 音频
  const noEnvAnalysis = {
    ...music.a,
    env: { fps: 30 }, // 无 low, rms
  };
  const noEnvMusic = new m.Music(noEnvAnalysis);
  const robustLaser = new m.LaserScene({ ...init, music: noEnvMusic, lyrics: emptyLyrics }, 'pulse');

  // 无论在 drop 还是 chorus，均安全保底，不抛异常，不出现 NaN
  robustLaser.update(makeCtx(robustLaser, 35.0, noEnvMusic, emptyLyrics)); // Drop 段
  assert.equal(robustLaser.uniforms.uDropPower.value, 1.0, '缺少 low/rms 包络时 Drop 状态 dropPower 应安全保底为 1.0');

  robustLaser.update(makeCtx(robustLaser, 60.0, noEnvMusic, emptyLyrics)); // Chorus 段
  assert.equal(robustLaser.uniforms.uDropPower.value, 0.84, '缺少 low/rms 包络时 Chorus 状态 dropPower 应安全保底为 0.84');

  // Case 3.2: 空 Float32Array 包络防御 (low/rms 长度为 0)
  const emptyArrayAnalysis = {
    ...music.a,
    env: {
      fps: 30,
      low: new Float32Array(0),
      rms: new Float32Array(0),
    },
  };
  const emptyArrayMusic = new m.Music(emptyArrayAnalysis);
  robustLaser.update(makeCtx(robustLaser, 35.0, emptyArrayMusic, emptyLyrics));
  assert.equal(robustLaser.uniforms.uDropPower.value, 1.0, '包络数组长度为 0 时应安全保底为 1.0');

  // Case 3.3: 能量为 0 与超常能量边界值防御
  const zeroEnergySec = { start: 0, end: 10, label: 'drop', energy: 0.0, group: 0, vocal: false };
  const zeroEnergyShot = { ...getShotAt(5.0), section: zeroEnergySec };
  robustLaser.update({
    t: 5.0,
    dt: 0.05,
    shotT: 5.0,
    shot: zeroEnergyShot,
    music,
    lyrics: emptyLyrics,
    palette,
    fx: m.defaultFx(),
    aspect: 16 / 9,
  });
  const zeroEnergyPower = robustLaser.uniforms.uDropPower.value;
  assert.ok(
    Number.isFinite(zeroEnergyPower) && zeroEnergyPower >= 0.35 && zeroEnergyPower <= 1.0,
    `sec.energy=0 边界下 dropPower 必须为有效有限数值，实测为 ${zeroEnergyPower}`,
  );

  // Case 3.4: 极端 Drop 能量衰减下外围光束淡出至 discard 门限检查
  // 构造极端低能 Drop 音频 (lowEnv = 0, rmsEnv = 0, kicks = 0)
  const deadLowArr = new Float32Array(music.a.env.fps * 20).fill(0);
  const deadRmsArr = new Float32Array(music.a.env.fps * 20).fill(0);
  const deadDropMusic = new m.Music({
    ...music.a,
    duration: 20,
    sections: [{ start: 0, end: 20, label: 'drop', energy: 0.8, group: 0, vocal: false }],
    hits: { kick: [], snare: [], hat: [], accent: [] },
    roles: { kick: [], snare: [] },
    env: { fps: 30, low: deadLowArr, rms: deadRmsArr },
  });
  const deadDropShot = {
    index: 0,
    start: 0,
    end: 20,
    scene: 'laser',
    variant: 'arena',
    section: deadDropMusic.a.sections[0],
    sectionIndex: 0,
    seed: 4321,
    short: false,
  };
  robustLaser.update({
    t: 10.0,
    dt: 0.05,
    shotT: 10.0,
    shot: deadDropShot,
    music: deadDropMusic,
    lyrics: emptyLyrics,
    palette,
    fx: m.defaultFx(),
    aspect: 16 / 9,
  });
  const deadDropPower = robustLaser.uniforms.uDropPower.value;
  assert.equal(
    deadDropPower,
    0.35,
    `在低频与 RMS 完全为 0 且无底鼓冲击时，dropPower 应下潜至理论硬保底 0.35 (实测 ${deadDropPower})`,
  );

  // 验证全部 152 束高密对称激光（含左右各 32 束加密下射水面反射长廊）中，外围光束在 dropPower=0.35 时已完全衰减至 0 (触发 discard)
  const beamCount = robustLaser.beamStyleAttr.count / 2;
  assert.equal(beamCount, 152, '全面加密后单束激光本体数量应为 152 束');
  assert.equal(robustLaser.sheetStyleAttr.count / 2, 12, '扫描光幕本体数量应为 12 座');
  assert.equal(robustLaser.coneSpecAttr.count / 2, 2, '旋转锥笼本体应为 2 层');

  // 验证全部 152 束发射口坐标均不落在中央专辑封面可视盘面内部 (|x| < 7.5 && y ∈ [2.6, 17.6] && z <= -51.5)
  const beamStarts = robustLaser.beamStartAttr.array;
  for (let bIdx = 0; bIdx < beamCount; bIdx++) {
    const bx = beamStarts[bIdx * 4];
    const by = beamStarts[bIdx * 4 + 1];
    const bz = beamStarts[bIdx * 4 + 2];
    const insideCoverCenter = Math.abs(bx) < 7.5 && by > 2.6 && by < 17.6 && bz <= -51.5;
    assert.ok(!insideCoverCenter, `光束 #${bIdx} 发射点 (${bx}, ${by}, ${bz}) 不得位于专辑封面内部`);
  }

  const beamStyles = robustLaser.beamStyleAttr.array;
  let hasZeroedOuterBeam = false;
  let hasActiveCoreBeam = false;
  for (let bIdx = 0; bIdx < beamCount; bIdx++) {
    const power = beamStyles[bIdx * 4];
    assert.ok(Number.isFinite(power) && power >= 0, `光束 #${bIdx} 的功率必须为非负有限数，实测 ${power}`);
    if (power < 1e-4) {
      hasZeroedOuterBeam = true;
    } else {
      hasActiveCoreBeam = true;
    }
  }
  assert.ok(hasZeroedOuterBeam, '在 dropPower=0.35 极限衰减下，外围光束应平滑淡出至 0');
  assert.ok(hasActiveCoreBeam, '在 dropPower=0.35 极限衰减下，中央核心光束应保留柔和光感');

  // 验证高能 Drop 炸场期间单束激光具备强烈明暗追光对比度（同帧亮束峰值与暗侧底噪比 > 8:1）
  pureDropLaser.update({
    t: 2.0, // 正拍重击时刻
    dt: frameDt,
    shotT: 2.0,
    shot: pureDropShot,
    music: pureDropMusic,
    lyrics: emptyLyrics,
    palette,
    fx: m.defaultFx(),
    aspect: 16 / 9,
  });
  let maxBeamP = 0;
  let minBeamP = Infinity;
  for (let bIdx = 0; bIdx < beamCount; bIdx++) {
    const p = pureDropLaser.beamStyleAttr.array[bIdx * 4];
    if (p > maxBeamP) maxBeamP = p;
    if (p < minBeamP) minBeamP = p;
  }
  assert.ok(
    maxBeamP > 1.0 && minBeamP < 0.12 && maxBeamP / Math.max(1e-4, minBeamP) > 8.0,
    `高能 Drop 应呈现鲜明的追光亮灭反差 (max=${maxBeamP.toFixed(3)}, min=${minBeamP.toFixed(3)})`,
  );

  // 验证 cueMode=1（t=4.0s 圆锥隧道段）左右两侧高空向下射的激光已加密至 32+32=64 束，且全部精准穿过 y=0 水面以激发 V 形镜面折返反射束
  pureDropLaser.update({
    t: 4.0,
    dt: frameDt,
    shotT: 4.0,
    shot: pureDropShot,
    music: pureDropMusic,
    lyrics: emptyLyrics,
    palette,
    fx: m.defaultFx(),
    aspect: 16 / 9,
  });
  let corridorBounceCount = 0;
  for (let bIdx = 70; bIdx < 134; bIdx++) {
    const startY = pureDropLaser.beamStartAttr.array[bIdx * 4 + 1];
    const endY = pureDropLaser.beamEndAttr.array[bIdx * 4 + 1];
    const p = pureDropLaser.beamStyleAttr.array[bIdx * 4];
    if (startY > 10.0 && endY < -5.0 && p > 0.20) {
      corridorBounceCount++;
    }
  }
  assert.equal(corridorBounceCount, 64, `圆锥隧道段左右两侧应有全部 64 束 (32+32) 下射激光激活并触发水面镜面反射，实测 ${corridorBounceCount} 束`);
});

test('花坛喷泉与星空：极限高密度琶音与双踩底鼓下旧涟漪绝不因新涟漪产生而瞬灭及跨段连续性验证', () => {
  const m = mods;
  const fixture = buildMockFixture();
  const { lyrics, palette, init } = fixture;

  // 构造极限压力音频：每 50ms 触发一次强主旋律/琶音（持续打满 82ms/85ms 冷却下限），每 220ms 触发一次满强度底鼓，并在 t=10s 处发生 drop -> break 段落骤降切换
  const dur = 16;
  const bpm = 138;
  const beatLen = 60 / bpm;
  const beats = [];
  const downbeats = [];
  for (let i = 0; i * beatLen <= dur; i++) {
    const bt = +(i * beatLen).toFixed(4);
    beats.push(bt);
    if (i % 4 === 0) downbeats.push(bt);
  }

  const denseLead = [];
  const denseSynth = [];
  for (let t = 0.2; t <= 12.5; t += 0.05) {
    const ts = +t.toFixed(4);
    denseLead.push([ts, 0.95]);
    denseSynth.push([+(ts + 0.025).toFixed(4), 0.92]);
  }
  const denseKicks = [];
  for (let t = 0.2; t <= 12.5; t += 0.22) {
    denseKicks.push([+t.toFixed(4), 0.96]);
  }

  const denseSections = [
    { start: 0, end: 10, label: 'drop', energy: 0.96, group: 0, vocal: false },
    { start: 10, end: dur, label: 'break', energy: 0.24, group: 1, vocal: false },
  ];
  const envFrames = dur * 30;
  const pitchNotes = new Float32Array(envFrames);
  for (let i = 0; i < envFrames; i++) pitchNotes[i] = 60 + (i % 12);

  const denseMusic = new m.Music({
    ...fixture.music.a,
    duration: dur,
    bpm,
    namedBpm: bpm,
    meter: 4,
    beats,
    beatInBar: beats.map((_, i) => i % 4),
    tempo: beats.map(() => bpm),
    downbeats,
    sections: denseSections,
    hits: {
      ...fixture.music.a.hits,
      kick: denseKicks,
      keys: denseLead,
      accent: denseLead,
    },
    roles: {
      ...fixture.music.a.roles,
      kick: denseKicks,
      lead: denseLead,
      synthStab: denseSynth,
    },
  });

  const smoothstepGlsl = (e0, e1, x) => {
    const u = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return u * u * (3 - 2 * u);
  };

  const verifySceneRipples = (sceneName, sceneInst, tailStartNorm) => {
    const dt = 1 / 60;
    // 追踪所有曾经出现过的涟漪：key -> { birthT, life, amp, lastAge, retired }
    const tracked = new Map();
    let peakConcurrent = 0;

    for (let step = 12; step <= Math.floor(15.5 / dt); step++) {
      const t = +(step * dt).toFixed(6);
      const secIdx = t < 10 ? 0 : 1;
      const sec = denseSections[secIdx];
      const shot = {
        index: secIdx,
        start: sec.start,
        end: sec.end,
        scene: sceneName,
        variant: sceneName === 'fountain' ? 'courtyard' : 'mirror',
        section: sec,
        sectionIndex: secIdx,
        seed: 20261104,
        short: false,
      };
      sceneInst.update({
        t,
        dt,
        shotT: t - sec.start,
        shot,
        music: denseMusic,
        lyrics,
        palette,
        fx: m.defaultFx(),
        aspect: 16 / 9,
      });

      const rCount = sceneInst.uniforms.uRippleCount.value;
      const rA = sceneInst.uniforms.uRippleA.value;
      const rB = sceneInst.uniforms.uRippleB.value;
      if (rCount > peakConcurrent) peakConcurrent = rCount;

      const presentKeys = new Set();
      for (let i = 0; i < rCount; i++) {
        const x = rA[i].x;
        const z = rA[i].y;
        const age = rA[i].z;
        const amp = rA[i].w;
        const life = rB[i].w;
        assert.ok(age > 0 && age < life, `[${sceneName}] 活跃槽位 #${i} age=${age} 必须处于 (0, ${life}) 内`);
        const birthT = Math.round((t - age) * 1000);
        const key = `${birthT}:${x.toFixed(3)}:${z.toFixed(3)}`;
        presentKeys.add(key);

        const prev = tracked.get(key);
        if (!prev) {
          tracked.set(key, { birthT: t - age, life, amp, lastAge: age, retired: false });
        } else {
          assert.ok(!prev.retired, `[${sceneName}] 已自然消散的涟漪 ${key} 不应再次闪现`);
          assert.ok(
            Math.abs(amp - prev.amp) < 1e-6,
            `[${sceneName}] t=${t.toFixed(3)}s 涟漪 ${key} 基础振幅不应随新涟漪或切段跳变 (${prev.amp} -> ${amp})`,
          );
          prev.lastAge = age;
        }
      }

      // 检查上一帧仍存活、本帧消失的涟漪：必须是自然走完寿命且尾段包络已平滑归零，绝不能因新涟漪挤出而中途瞬灭
      for (const [key, info] of tracked.entries()) {
        if (!info.retired && !presentKeys.has(key)) {
          const expectedAgeNow = t - info.birthT;
          assert.ok(
            expectedAgeNow >= info.life - 2e-3,
            `[${sceneName}] 旧涟漪 ${key} 在 t=${t.toFixed(3)}s 被提前挤出瞬灭！当前年龄 ${expectedAgeNow.toFixed(3)}s < 寿命 ${info.life.toFixed(3)}s (并发=${rCount})`,
          );
          const prevTail = 1.0 - smoothstepGlsl(tailStartNorm, 1.0, info.lastAge / info.life);
          assert.ok(
            prevTail < 0.01,
            `[${sceneName}] 涟漪 ${key} 回收前一帧的尾段淡出权重必须趋近 0 (实测 ${prevTail.toFixed(5)})`,
          );
          info.retired = true;
        }
      }
    }

    assert.ok(
      peakConcurrent > 20,
      `[${sceneName}] 高密度压测应激发超过旧上限(14)的并发涟漪数，实测峰值并发=${peakConcurrent}`,
    );
  };

  const fountain = new m.FountainScene({ ...init, music: denseMusic, lyrics }, 'pulse');
  verifySceneRipples('fountain', fountain, 0.68);

  // 水柱、飞沫和倒影应复用同一份出水记录；验证涟漪与实际弹道的时间和坐标一致。
  const sprayUniforms = scene => scene.scene.getObjectByName('喷泉水束').material.uniforms;
  const streams = fountain.scene.getObjectByName('喷泉水束');
  const ends = streams.geometry.getAttribute('aEnds');
  for (const name of ['回落水珠', '水流倒影', '喷口与落水']) {
    const obj = fountain.scene.getObjectByName(name);
    assert.equal(obj.geometry.getAttribute('aEnds'), ends);
    assert.equal(obj.material.uniforms.uPressure.value, sprayUniforms(fountain).uPressure.value);
  }
  const launches = fountain.water.events.filter(e => e.t > 9.3 && e.t < 10.8);
  assert.ok(launches.length > 0);
  for (const e of launches) {
    fountain.water.update(e.t);
    const { uHead, uPressure } = sprayUniforms(fountain);
    const { data, width } = uPressure.value.image;
    const jet = 19 + e.ring * 12 + e.note;
    const x = uHead.value, i = Math.floor(x);
    const sample = k => data[(jet * width + k % width) * 4];
    const landingT = e.t + sample(i) + (x - i) * (sample(i + 1) - sample(i));
    assert.ok(fountain.ripples.some(r => Math.abs(r.t - landingT) < 1e-5 &&
      Math.hypot(r.x - ends.getZ(jet), r.z - ends.getW(jet)) < 1e-5), '水包应在实际落水处激起涟漪');
  }

  const starry = new m.StarryScene({ ...init, music: denseMusic, lyrics }, 'pulse');
  verifySceneRipples('starry', starry, 0.74);

  // 验证花坛喷泉的双层花海底鼓环形绽放光浪同样支持多波并发且平滑走完 1.72s 寿命，不因 0.22s 新底鼓而瞬灭
  const trackedKickWaves = new Map();
  const dt = 1 / 60;
  for (let step = 12; step <= Math.floor(6.0 / dt); step++) {
    const t = +(step * dt).toFixed(6);
    const shot = {
      index: 0,
      start: 0,
      end: 10,
      scene: 'fountain',
      variant: 'courtyard',
      section: denseSections[0],
      sectionIndex: 0,
      seed: 20261104,
      short: false,
    };
    fountain.update({
      t,
      dt,
      shotT: t,
      shot,
      music: denseMusic,
      lyrics,
      palette,
      fx: m.defaultFx(),
      aspect: 16 / 9,
    });
    const w0 = fountain.uniforms.uKickWaves0.value;
    const w1 = fountain.uniforms.uKickWaves1.value;
    const ages = [w0.x, w0.y, w0.z, w0.w, w1.x, w1.y, w1.z, w1.w].filter((a) => a > 0);
    const activeWaveKeys = new Set();
    for (const age of ages) {
      const kKey = Math.round((t - age) * 100);
      activeWaveKeys.add(kKey);
      trackedKickWaves.set(kKey, { birthT: t - age, lastAge: age, retired: false });
    }
    for (const [kKey, info] of trackedKickWaves.entries()) {
      if (!info.retired && !activeWaveKeys.has(kKey)) {
        const nowAge = t - info.birthT;
        assert.ok(
          nowAge >= 1.72 - 2e-3,
          `[fountain] 花坛底鼓光浪 ${kKey} 在 age=${nowAge.toFixed(3)}s 被提前截断消失（寿命应为 1.72s）`,
        );
        info.retired = true;
      }
    }
  }

  // 随机跨越 Seek 幂等性验证
  for (const checkT of [1.35, 4.82, 8.95, 10.02, 13.4]) {
    const secIdx = checkT < 10 ? 0 : 1;
    const sec = denseSections[secIdx];
    const mkShot = (scName) => ({
      index: secIdx,
      start: sec.start,
      end: sec.end,
      scene: scName,
      variant: scName === 'fountain' ? 'orbit' : 'glide',
      section: sec,
      sectionIndex: secIdx,
      seed: 7788,
      short: false,
    });

    const freshF = new m.FountainScene({ ...init, music: denseMusic, lyrics }, 'pulse');
    freshF.update({ t: checkT, dt: 0.05, shotT: checkT - sec.start, shot: mkShot('fountain'), music: denseMusic, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
    fountain.update({ t: 14.8, dt: 0.05, shotT: 4.8, shot: mkShot('fountain'), music: denseMusic, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
    fountain.update({ t: 0.05, dt: 0.05, shotT: 0.05, shot: mkShot('fountain'), music: denseMusic, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
    fountain.update({ t: checkT, dt: 0.05, shotT: checkT - sec.start, shot: mkShot('fountain'), music: denseMusic, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
    assert.equal(sprayUniforms(fountain).uHead.value, sprayUniforms(freshF).uHead.value);
    assert.deepEqual(sprayUniforms(fountain).uPressure.value.image.data, sprayUniforms(freshF).uPressure.value.image.data,
      '回拖后，仍在空中的水滴应保留原有的发射速度和流量');
    assert.equal(fountain.uniforms.uRippleCount.value, freshF.uniforms.uRippleCount.value, `Fountain Seek 幂等性 rCount @ t=${checkT}`);
    for (let i = 0; i < freshF.uniforms.uRippleCount.value; i++) {
      const a = fountain.uniforms.uRippleA.value[i];
      const b = freshF.uniforms.uRippleA.value[i];
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z, a.w - b.w) < 1e-6);
    }

    const freshS = new m.StarryScene({ ...init, music: denseMusic, lyrics }, 'pulse');
    freshS.update({ t: checkT, dt: 0.05, shotT: checkT - sec.start, shot: mkShot('starry'), music: denseMusic, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
    starry.update({ t: 15.2, dt: 0.05, shotT: 5.2, shot: mkShot('starry'), music: denseMusic, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
    starry.update({ t: 0.1, dt: 0.05, shotT: 0.1, shot: mkShot('starry'), music: denseMusic, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
    starry.update({ t: checkT, dt: 0.05, shotT: checkT - sec.start, shot: mkShot('starry'), music: denseMusic, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
    assert.equal(starry.uniforms.uRippleCount.value, freshS.uniforms.uRippleCount.value, `Starry Seek 幂等性 rCount @ t=${checkT}`);
    for (let i = 0; i < freshS.uniforms.uRippleCount.value; i++) {
      const a = starry.uniforms.uRippleA.value[i];
      const b = freshS.uniforms.uRippleA.value[i];
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z, a.w - b.w) < 1e-6);
    }
  }
});

test('LaserScene 激光舞台：依据封面原色调同色系微调（绝不跨色系乱跳红/绿）、保持内容明度与色块连贯且全场激光同步联动', () => {
  const m = mods;
  const { music, lyrics, init } = buildMockFixture();

  const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const srgbToOklab = (r, g, b) => {
    const lr = toLinear(r);
    const lg = toLinear(g);
    const lb = toLinear(b);
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m1 = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    return [
      0.2104542553 * l + 0.793617785 * m1 - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m1 + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m1 - 0.808675766 * s,
    ];
  };
  const circHueDiffDeg = (h1, h2) => {
    let d = ((h1 - h2 + Math.PI) % (Math.PI * 2));
    if (d < 0) d += Math.PI * 2;
    return (Math.abs(d - Math.PI) * 180) / Math.PI;
  };

  // 构造 48x48 复合封面：
  // 1) 大面积连贯色块 A（深绯红至亮绯红光影渐变）
  // 2) 次级色块 D（横跨 atan2 ±π 分支切口的青蓝渐变，严苛检验零分支切口裂纹）
  // 3) 银白发丝 / 纯白标题与深炭黑阴影（检验画面无彩色内容不被染花）
  const W = 48;
  const H = 48;
  const srcPixels = new Uint8ClampedArray(W * H * 4);
  const regionAIndices = [];
  const regionDIndices = [];
  const neutralIndices = [];

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const o = idx * 4;
      const u = x / (W - 1);
      const v = y / (H - 1);
      if (y < 28) {
        const shade = 0.52 + 0.44 * u;
        srcPixels[o] = Math.round(224 * shade);
        srcPixels[o + 1] = Math.round((26 + 14 * v) * shade);
        srcPixels[o + 2] = Math.round((48 - 10 * v) * shade);
        srcPixels[o + 3] = 255;
        regionAIndices.push(idx);
      } else if (y < 40) {
        const shade = 0.58 + 0.36 * u;
        srcPixels[o] = Math.round(18 * shade);
        srcPixels[o + 1] = Math.round((192 - 16 * v) * shade);
        srcPixels[o + 2] = Math.round((168 + 26 * v) * shade);
        srcPixels[o + 3] = 255;
        regionDIndices.push(idx);
      } else {
        const g = x < 16 ? 246 : x < 32 ? 196 : 20;
        srcPixels[o] = g;
        srcPixels[o + 1] = g;
        srcPixels[o + 2] = x < 32 && x >= 16 ? g + 2 : g;
        srcPixels[o + 3] = 255;
        neutralIndices.push(idx);
      }
    }
  }
  const srcSnapshot = new Uint8ClampedArray(srcPixels);

  const origLabs = Array.from({ length: W * H }, (_, idx) => {
    const o = idx * 4;
    return srgbToOklab(srcPixels[o] / 255, srcPixels[o + 1] / 255, srcPixels[o + 2] / 255);
  });

  const calcMeanHue = (pixels, indices) => {
    let cosS = 0;
    let sinS = 0;
    const hues = [];
    for (const idx of indices) {
      const o = idx * 4;
      const lab = srgbToOklab(pixels[o] / 255, pixels[o + 1] / 255, pixels[o + 2] / 255);
      const h = Math.atan2(lab[2], lab[1]);
      cosS += Math.cos(h);
      sinS += Math.sin(h);
      hues.push(h);
    }
    const meanH = Math.atan2(sinS, cosS);
    let maxSpread = 0;
    for (const h of hues) {
      const d = circHueDiffDeg(h, meanH);
      if (d > maxSpread) maxSpread = d;
    }
    return { meanH, maxSpread };
  };

  const origStatsA = calcMeanHue(srcPixels, regionAIndices);
  const origStatsD = calcMeanHue(srcPixels, regionDIndices);

  // 遍历 16 组不同随机播放种子，验证严格围绕原色调做克制同色系微调
  const seenPrimaryLasers = [];
  for (let sIdx = 0; sIdx < 16; sIdx++) {
    const testSeed = (0x13579bdf + sIdx * 0x9e3779b9) >>> 0;
    const scheme = m.buildHarmonicCoverRecolorScheme(srcPixels, false, testSeed);
    assert.equal(scheme.enabled, true);
    assert.equal(scheme.monoTint, false);
    assert.ok(
      Math.abs(scheme.hueShiftDeg) >= 6.0 && Math.abs(scheme.hueShiftDeg) <= 16.0,
      `同色系微调角必须严格收敛在 ±[6°, 16°] 区间内，实测 ${scheme.hueShiftDeg.toFixed(2)}°`,
    );

    const recolored = m.recolorCoverPixels(srcPixels, scheme);
    // 1. 原始像素缓冲区绝不可被污染
    assert.deepEqual(srcPixels, srcSnapshot, '微调必须只生成临时副本，不得就地修改原始 coverPixels');

    // 2. 逐像素验证画面内容感知明度 L 恒定（只微调色调，不改明暗轮廓）
    for (let idx = 0; idx < W * H; idx++) {
      const o = idx * 4;
      const newLab = srgbToOklab(recolored[o] / 255, recolored[o + 1] / 255, recolored[o + 2] / 255);
      const dL = Math.abs(newLab[0] - origLabs[idx][0]);
      assert.ok(
        dL < 0.016,
        `[seed#${sIdx}] 像素 #${idx} 感知明度 L 必须保持不变: origL=${origLabs[idx][0].toFixed(4)}, newL=${newLab[0].toFixed(4)}`,
      );
    }

    // 3. 验证无彩色前景（白发、白字、暗影）保持洁净中性，不被染色
    for (const idx of neutralIndices) {
      const o = idx * 4;
      const newLab = srgbToOklab(recolored[o] / 255, recolored[o + 1] / 255, recolored[o + 2] / 255);
      const newC = Math.hypot(newLab[1], newLab[2]);
      assert.ok(newC < 0.016, `[seed#${sIdx}] 无彩色像素 #${idx} 微调后应保持洁净中性灰白，实测 C=${newC.toFixed(4)}`);
    }

    // 4. 验证同色系锚定与大色块拓扑连贯性（不跳异色系、不分裂）
    const statsA = calcMeanHue(recolored, regionAIndices);
    const statsD = calcMeanHue(recolored, regionDIndices);
    assert.ok(statsA.maxSpread < 12.0, `[seed#${sIdx}] 原大色块 A 微调后必须保持单一连贯（离散度=${statsA.maxSpread.toFixed(2)}°）`);
    assert.ok(statsD.maxSpread < 12.0, `[seed#${sIdx}] 跨 ±π 切口色块 D 微调后必须连贯无裂纹（离散度=${statsD.maxSpread.toFixed(2)}°）`);

    const driftA = circHueDiffDeg(statsA.meanH, origStatsA.meanH);
    const driftD = circHueDiffDeg(statsD.meanH, origStatsD.meanH);
    assert.ok(
      driftA >= 4.5 && driftA <= 20.0,
      `[seed#${sIdx}] 色块 A 应围绕原色调细腻微调且绝不跨色系跳变，实测偏移=${driftA.toFixed(2)}°`,
    );
    assert.ok(
      driftD >= 3.5 && driftD <= 20.0,
      `[seed#${sIdx}] 色块 D 应围绕原色调细腻微调且绝不跨色系跳变，实测偏移=${driftD.toFixed(2)}°`,
    );

    // 5. 验证激光主色与着色器 Uniform 完整同步
    if (sIdx < 6) {
      const customCover = new THREE.DataTexture(srcPixels, W, H, THREE.RGBAFormat);
      customCover.needsUpdate = true;
      const laserScene = new m.LaserScene(
        { ...init, cover: customCover, coverPixels: srcPixels, music, lyrics, seed: testSeed },
        'pulse',
      );
      assert.equal(laserScene.uniforms.uRecolorExtra.value.x, 1);
      assert.ok(Math.abs(laserScene.uniforms.uRecolorParams.value.z - scheme.deltaHueRad) < 1e-6);

      const lp = laserScene.pal.laserPrimary;
      const lpSrgb = [Math.pow(lp.x, 1 / 2.2), Math.pow(lp.y, 1 / 2.2), Math.pow(lp.z, 1 / 2.2)];
      const lpLab = srgbToOklab(lpSrgb[0], lpSrgb[1], lpSrgb[2]);
      const lpHue = Math.atan2(lpLab[2], lpLab[1]);
      const distToCover = Math.min(circHueDiffDeg(lpHue, statsA.meanH), circHueDiffDeg(lpHue, statsD.meanH));
      assert.ok(distToCover < 20.0, `[seed#${sIdx}] 激光颜色必须紧密跟随微调后的封面色调（误差=${distToCover.toFixed(1)}°）`);
      seenPrimaryLasers.push(lp.clone());
    }
  }

  let maxLaserDiff = 0;
  for (let i = 0; i < seenPrimaryLasers.length; i++) {
    for (let j = i + 1; j < seenPrimaryLasers.length; j++) {
      const d = seenPrimaryLasers[i].distanceTo(seenPrimaryLasers[j]);
      if (d > maxLaserDiff) maxLaserDiff = d;
    }
  }
  assert.ok(
    maxLaserDiff > 0.02 && maxLaserDiff < 0.55,
    `不同播放种子下激光颜色应在原色调同色系内呈现柔和微差而非跨色系剧变，实测最大差=${maxLaserDiff.toFixed(3)}`,
  );

  // 6. 专项回归：绿色调 MV 封面在 24 组随机种子下必须全程保持翠绿/青绿同色系，绝不突然跳出红色/紫色！
  const greenCover = new Uint8ClampedArray(W * H * 4);
  const greenIdxList = [];
  for (let idx = 0; idx < W * H; idx++) {
    const o = idx * 4;
    const shade = 0.45 + 0.50 * ((idx % W) / (W - 1));
    greenCover[o] = Math.round(28 * shade);
    greenCover[o + 1] = Math.round(212 * shade);
    greenCover[o + 2] = Math.round(108 * shade);
    greenCover[o + 3] = 255;
    greenIdxList.push(idx);
  }
  const origGreenHue = calcMeanHue(greenCover, greenIdxList).meanH;
  for (let k = 0; k < 24; k++) {
    const seedG = (0x517cc1b7 + k * 0x9e3779b9) >>> 0;
    const scG = m.buildHarmonicCoverRecolorScheme(greenCover, false, seedG);
    const recG = m.recolorCoverPixels(greenCover, scG);
    const newGreenHue = calcMeanHue(recG, greenIdxList).meanH;
    const greenDrift = circHueDiffDeg(newGreenHue, origGreenHue);
    assert.ok(
      greenDrift >= 5.0 && greenDrift <= 18.0,
      `[green#${k}] 绿色封面微调后必须保持绿色系（严禁跳成红色），实测相对原绿色相偏移=${greenDrift.toFixed(2)}°`,
    );
  }

  // 7. 黑白无彩色封面保护：不强行染色，保持与全曲黑白基调一致
  const monoScheme = m.buildHarmonicCoverRecolorScheme(srcPixels, true, 12345);
  assert.equal(monoScheme.enabled, false, '黑白无彩色封面应禁用彩色染色以保持全曲灰阶统一');

  // 8. 《This Is Goodbye》类蓝-青-紫天空 + 发光白门封面：保持原蓝青色系、白门洁净、两侧灯塔 6 槽饱满无灰米色
  const skyCover = new Uint8ClampedArray(W * H * 4);
  const portalIndices = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const o = idx * 4;
      const cx = (x / (W - 1)) - 0.5;
      const cy = (y / (H - 1)) - 0.55;
      if (Math.hypot(cx * 1.2, cy) < 0.24) {
        skyCover[o] = 228;
        skyCover[o + 1] = 241;
        skyCover[o + 2] = 254;
        skyCover[o + 3] = 255;
        portalIndices.push(idx);
      } else if (y < 18) {
        skyCover[o] = 68;
        skyCover[o + 1] = 52;
        skyCover[o + 2] = 218;
        skyCover[o + 3] = 255;
      } else if (y < 34) {
        skyCover[o] = 36;
        skyCover[o + 1] = 132;
        skyCover[o + 2] = 242;
        skyCover[o + 3] = 255;
      } else {
        skyCover[o] = 24;
        skyCover[o + 1] = 216;
        skyCover[o + 2] = 236;
        skyCover[o + 3] = 255;
      }
    }
  }
  for (let k = 0; k < 8; k++) {
    const seedK = (0x2468ace1 + k * 0x85ebca6b) >>> 0;
    const sc = m.buildHarmonicCoverRecolorScheme(skyCover, false, seedK);
    const rec = m.recolorCoverPixels(skyCover, sc);
    for (const pIdx of portalIndices) {
      const o = pIdx * 4;
      const lab = srgbToOklab(rec[o] / 255, rec[o + 1] / 255, rec[o + 2] / 255);
      assert.ok(Math.hypot(lab[1], lab[2]) < 0.025, `[sky#${k}] 发光白门必须保持洁净高光白`);
    }
    const skyTex = new THREE.DataTexture(skyCover, W, H, THREE.RGBAFormat);
    skyTex.needsUpdate = true;
    const ls = new m.LaserScene({ ...init, cover: skyTex, coverPixels: skyCover, music, lyrics, seed: seedK }, 'pulse');
    for (let slot = 0; slot < 6; slot++) {
      const c = ls.pal.laserPalette[slot];
      const sr = Math.pow(c.x, 1 / 2.2);
      const sg = Math.pow(c.y, 1 / 2.2);
      const sb = Math.pow(c.z, 1 / 2.2);
      const vmax = Math.max(sr, sg, sb);
      const sat = (vmax - Math.min(sr, sg, sb)) / Math.max(1e-4, vmax);
      assert.ok(sat >= 0.32, `[sky#${k}] 灯塔与激光槽位 #${slot} 应保持纯净饱满色彩 (sat=${sat.toFixed(2)})`);
    }
  }
});

test('LaserScene 激光舞台：激光强度 E 随 Lead 强度 I 的指数呼吸曲线 (y=e^x) 与高频全场突然变黑爆切验证', () => {
  const m = mods;
  const fixture = buildMockFixture();
  const { lyrics, palette, init } = fixture;
  const emptyLyrics = new m.LyricTrack([]);

  // 1. 验证纯数学指数呼吸曲线 E(I) = c * e^(k * I) 的等步长恒定倍率与严格二阶正凸性
  const levels = [0.0, 0.25, 0.50, 0.75, 1.0];
  const expectedStepRatio = Math.exp(m.LEAD_EXP_SLOPE * 0.25);
  const curveVals = levels.map((lv) => m.evalLeadExponentialBreath(lv));
  for (let i = 1; i < curveVals.length; i++) {
    const ratio = curveVals[i] / curveVals[i - 1];
    assert.ok(
      Math.abs(ratio - expectedStepRatio) < 1e-6,
      `evalLeadExponentialBreath 等步长比值应恒等于 e^(0.25*k)=${expectedStepRatio.toFixed(4)}，实测 ${ratio.toFixed(4)}`,
    );
  }
  assert.ok(
    curveVals[4] / curveVals[0] > 6.0,
    `Lead 从 0 到 1 的指数呼吸总动态比应超过 6.0x，实测 ${(curveVals[4] / curveVals[0]).toFixed(3)}x`,
  );

  // 2. 验证真实场景更新中单束激光、扫描光幕、双环锥笼功率随 env.lead 严格呈指数函数增长（无封顶削平）
  const dur = 20;
  const bpm = 128;
  const beatLen = 60 / bpm;
  const beats = [];
  const downbeats = [];
  const kicks = [];
  for (let i = 0; i * beatLen <= dur; i++) {
    const bt = +(i * beatLen).toFixed(4);
    beats.push(bt);
    if (i % 4 === 0) downbeats.push(bt);
    kicks.push([bt, 0.90]);
  }
  const envFps = 30;
  const envLen = dur * envFps;
  const lowArr = new Float32Array(envLen).fill(0.88);
  const rmsArr = new Float32Array(envLen).fill(0.90);

  const sampleAtLead = (leadVal, checkT, variant = 'arena') => {
    const leadArr = new Float32Array(envLen).fill(leadVal);
    const leadAtkArr = new Float32Array(envLen).fill(0);
    const leadMusic = new m.Music({
      version: 1,
      duration: dur,
      bpm,
      namedBpm: bpm,
      meter: 4,
      beats,
      beatInBar: beats.map((_, i) => i % 4),
      tempo: beats.map(() => bpm),
      downbeats,
      sections: [{ start: 0, end: dur, label: 'drop', energy: 0.94, group: 0, vocal: false }],
      hits: { kick: kicks, snare: [], leads: [] },
      roles: { kick: kicks, snare: [], lead: [] },
      env: { fps: envFps, low: lowArr, rms: rmsArr, lead: leadArr, leadAttack: leadAtkArr },
    });
    const ls = new m.LaserScene({ ...init, music: leadMusic, lyrics: emptyLyrics, seed: 202607 }, 'pulse');
    const sec = leadMusic.a.sections[0];
    ls.update({
      t: checkT,
      dt: 1 / 60,
      shotT: checkT,
      shot: {
        index: 0,
        start: 0,
        end: dur,
        scene: 'laser',
        variant,
        section: sec,
        sectionIndex: 0,
        seed: 202607,
        short: false,
      },
      music: leadMusic,
      lyrics: emptyLyrics,
      palette,
      fx: m.defaultFx(),
      aspect: 16 / 9,
    });
    let maxBeam = 0;
    for (let b = 0; b < 152; b++) {
      const p = ls.beamStyleAttr.array[b * 4];
      if (p > maxBeam) maxBeam = p;
    }
    let maxSheet = 0;
    for (let s = 0; s < 12; s++) {
      const p = ls.sheetStyleAttr.array[s * 4 + 1];
      if (p > maxSheet) maxSheet = p;
    }
    const outerCone = ls.coneSpecAttr.array[2];
    return {
      maxBeam,
      maxSheet,
      outerCone,
      uLeadBreath: ls.uniforms.uLeadBreath.value,
    };
  };

  // 在正拍点采样 arena 阵型（光幕+单束）与 tunnel 阵型（锥笼+侧廊单束）
  const checkT = +(4 * beatLen).toFixed(4);
  const arenaSamples = levels.map((lv) => sampleAtLead(lv, checkT, 'arena'));
  const tunnelSamples = levels.map((lv) => sampleAtLead(lv, checkT, 'tunnel'));

  for (let i = 1; i < levels.length; i++) {
    const beamRatio = arenaSamples[i].maxBeam / arenaSamples[i - 1].maxBeam;
    const sheetRatio = arenaSamples[i].maxSheet / arenaSamples[i - 1].maxSheet;
    const coneRatio = tunnelSamples[i].outerCone / tunnelSamples[i - 1].outerCone;
    assert.ok(
      Math.abs(beamRatio - expectedStepRatio) < 0.02,
      `单束激光功率随 Lead 步进 [${levels[i - 1]}->${levels[i]}] 应遵循 y=e^x 比例 ${expectedStepRatio.toFixed(3)}，实测 ${beamRatio.toFixed(3)}`,
    );
    assert.ok(
      Math.abs(sheetRatio - expectedStepRatio) < 0.02,
      `扫描光幕功率随 Lead 步进 [${levels[i - 1]}->${levels[i]}] 应遵循 y=e^x 比例 ${expectedStepRatio.toFixed(3)}，实测 ${sheetRatio.toFixed(3)}`,
    );
    assert.ok(
      Math.abs(coneRatio - expectedStepRatio) < 0.02,
      `旋转锥笼功率随 Lead 步进 [${levels[i - 1]}->${levels[i]}] 应遵循 y=e^x 比例 ${expectedStepRatio.toFixed(3)}，实测 ${coneRatio.toFixed(3)}`,
    );
  }
  // 验证二阶差分为正（严格指数上凹呼吸：高强度区间增幅显著大于低强度区间增幅）
  const lowDeltaBeam = arenaSamples[1].maxBeam - arenaSamples[0].maxBeam;
  const highDeltaBeam = arenaSamples[4].maxBeam - arenaSamples[3].maxBeam;
  assert.ok(
    highDeltaBeam > lowDeltaBeam * 3.5,
    `指数函数呼吸高段跃升 (${highDeltaBeam.toFixed(3)}) 必须显著强于低段变化 (${lowDeltaBeam.toFixed(3)})`,
  );

  // 3. 验证高频“全场突然变黑”（Full-Stage Snap Blackout）次数、瞬切陡峭度与正拍满功率释放
  const blackoutMusic = new m.Music({
    version: 1,
    duration: 24,
    bpm: 128,
    namedBpm: 128,
    meter: 4,
    beats: Array.from({ length: 52 }, (_, i) => +(i * beatLen).toFixed(4)),
    beatInBar: Array.from({ length: 52 }, (_, i) => i % 4),
    tempo: Array.from({ length: 52 }, () => 128),
    downbeats: Array.from({ length: 13 }, (_, i) => +(i * 4 * beatLen).toFixed(4)),
    sections: [
      { start: 0, end: 8 * beatLen, label: 'build', energy: 0.72, group: 0, vocal: false },
      { start: 8 * beatLen, end: 24, label: 'drop', energy: 0.95, group: 1, vocal: true },
    ],
    hits: {
      kick: Array.from({ length: 52 }, (_, i) => [+(i * beatLen).toFixed(4), 0.92]),
      snare: Array.from({ length: 26 }, (_, i) => [+((i * 2 + 1) * beatLen).toFixed(4), 0.85]),
      accent: [[+(12 * beatLen + 0.23).toFixed(4), 0.90], [+(20 * beatLen + 0.23).toFixed(4), 0.92]],
    },
    roles: {
      kick: Array.from({ length: 52 }, (_, i) => [+(i * beatLen).toFixed(4), 0.92]),
      synthStab: [[+(16 * beatLen + 0.23).toFixed(4), 0.88]],
    },
    env: {
      fps: 30,
      low: new Float32Array(24 * 30).fill(0.88),
      rms: new Float32Array(24 * 30).fill(0.90),
      lead: Float32Array.from({ length: 24 * 30 }, (_, idx) => 0.5 + 0.5 * Math.sin(idx * 0.25)),
    },
  });

  const blackoutLaser = new m.LaserScene({ ...init, music: blackoutMusic, lyrics, seed: 8899 }, 'pulse');
  const dtScan = 1 / 120; // 120 FPS 高时间分辨率扫描
  let dropBlackoutCount = 0;
  let buildBlackoutCount = 0;
  let inBlackout = false;
  let sharpTransitions = 0;
  let prevBo = 0;
  let minBloomInBlackout = 1;
  let maxLaserPowerInFullCut = 0;
  let minWashPowerInFullCut = Infinity;

  for (let t = 0.05; t < 20.0; t += dtScan) {
    const curT = +t.toFixed(5);
    const secIdx = blackoutMusic.sectionIndex(curT);
    const sec = blackoutMusic.a.sections[secIdx];
    const fx = m.defaultFx();
    blackoutLaser.update({
      t: curT,
      dt: dtScan,
      shotT: curT - sec.start,
      shot: {
        index: secIdx,
        start: sec.start,
        end: sec.end,
        scene: 'laser',
        variant: 'arena',
        section: sec,
        sectionIndex: secIdx,
        seed: 8899,
        short: false,
      },
      music: blackoutMusic,
      lyrics,
      palette,
      fx,
      aspect: 16 / 9,
    });
    const bo = blackoutLaser.uniforms.uBlackout.value;
    if (bo - prevBo > 0.35) sharpTransitions++;
    if (!inBlackout && bo >= 0.95) {
      inBlackout = true;
      if (sec.label === 'drop') dropBlackoutCount++;
      else if (sec.label === 'build') buildBlackoutCount++;
    } else if (inBlackout && bo <= 0.15) {
      inBlackout = false;
    }
    if (bo >= 0.999) {
      if (fx.bloom < minBloomInBlackout) minBloomInBlackout = fx.bloom;
      for (let b = 0; b < 152; b++) {
        maxLaserPowerInFullCut = Math.max(maxLaserPowerInFullCut, blackoutLaser.beamStyleAttr.array[b * 4]);
      }
      for (let s = 0; s < 12; s++) {
        maxLaserPowerInFullCut = Math.max(maxLaserPowerInFullCut, blackoutLaser.sheetStyleAttr.array[s * 4 + 1]);
      }
      for (let sc = 0; sc < 12; sc++) {
        maxLaserPowerInFullCut = Math.max(maxLaserPowerInFullCut, blackoutLaser.scanWingAttr.array[sc * 4 + 3]);
      }
      maxLaserPowerInFullCut = Math.max(
        maxLaserPowerInFullCut,
        blackoutLaser.coneSpecAttr.array[2],
        blackoutLaser.coneSpecAttr.array[6],
      );
      let frameMaxWash = 0;
      for (let w = 0; w < 24; w++) {
        frameMaxWash = Math.max(frameMaxWash, blackoutLaser.washStateAttr.array[w * 4]);
      }
      if (frameMaxWash < minWashPowerInFullCut) minWashPowerInFullCut = frameMaxWash;
    }
    prevBo = bo;
  }

  assert.ok(
    dropBlackoutCount >= 18,
    `16 秒 Drop 区间内应触发高频瞬时激光归零切光 (>=18 次)，实测 ${dropBlackoutCount} 次`,
  );
  assert.ok(
    buildBlackoutCount >= 6,
    `Build 蓄能段应触发密集加速激光切零 (>=6 次)，实测 ${buildBlackoutCount} 次`,
  );
  assert.ok(
    sharpTransitions >= 20,
    `激光归零切入必须为毫秒级利落瞬切而非拖泥带水，实测陡峭跳变帧数=${sharpTransitions}`,
  );
  assert.ok(
    maxLaserPowerInFullCut < 1e-4,
    `切光瞬间 (uBlackout=1) 全部四套激光强度必须归零，实测残留峰值=${maxLaserPowerInFullCut}`,
  );
  assert.ok(
    minBloomInBlackout >= 0.18 && minWashPowerInFullCut > 0.25,
    `切光瞬间绝不硬黑全屏：后期泛光与舞台氛围灯必须保持自然常亮 (minBloom=${minBloomInBlackout.toFixed(4)}, minWash=${minWashPowerInFullCut.toFixed(4)})`,
  );

  // 验证每个小节正拍落点（downbeats）黑场已 100% 瞬开归零（确保重拍瞬间激光满功率炸裂）
  for (let bar = 2; bar <= 10; bar++) {
    const downT = +(bar * 4 * beatLen).toFixed(4);
    const secIdx = blackoutMusic.sectionIndex(downT);
    const sec = blackoutMusic.a.sections[secIdx];
    blackoutLaser.update({
      t: downT,
      dt: 1 / 60,
      shotT: downT - sec.start,
      shot: {
        index: secIdx,
        start: sec.start,
        end: sec.end,
        scene: 'laser',
        variant: 'arena',
        section: sec,
        sectionIndex: secIdx,
        seed: 8899,
        short: false,
      },
      music: blackoutMusic,
      lyrics: emptyLyrics,
      palette,
      fx: m.defaultFx(),
      aspect: 16 / 9,
    });
    assert.equal(
      blackoutLaser.uniforms.uBlackout.value,
      0,
      `小节正拍落点 t=${downT}s 处黑场必须瞬开归零以释放最强激光冲击，实测 uBlackout=${blackoutLaser.uniforms.uBlackout.value}`,
    );
  }

  // 4. 验证 uBlackout 与 uLeadBreath 跨时间轴随机 Seek 幂等性
  for (const seekT of [1.76, 3.68, 7.38, 11.12, 14.89, 18.62]) {
    const secIdx = blackoutMusic.sectionIndex(seekT);
    const sec = blackoutMusic.a.sections[secIdx];
    const shot = {
      index: secIdx,
      start: sec.start,
      end: sec.end,
      scene: 'laser',
      variant: 'arena',
      section: sec,
      sectionIndex: secIdx,
      seed: 8899,
      short: false,
    };
    const fresh = new m.LaserScene({ ...init, music: blackoutMusic, lyrics, seed: 8899 }, 'pulse');
    fresh.update({ t: seekT, dt: 0.05, shotT: seekT - sec.start, shot, music: blackoutMusic, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });

    blackoutLaser.update({ t: 19.4, dt: 0.05, shotT: 19.4 - sec.start, shot, music: blackoutMusic, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
    blackoutLaser.update({ t: 0.3, dt: 0.05, shotT: 0.3, shot, music: blackoutMusic, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
    blackoutLaser.update({ t: seekT, dt: 0.05, shotT: seekT - sec.start, shot, music: blackoutMusic, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });

    assert.ok(Math.abs(blackoutLaser.uniforms.uBlackout.value - fresh.uniforms.uBlackout.value) < 1e-6);
    assert.ok(Math.abs(blackoutLaser.uniforms.uLeadBreath.value - fresh.uniforms.uLeadBreath.value) < 1e-6);
  }
});

test('激光舞台：舞台体积烟雾氛围灯(图一)与交叉几何平面扫描激光(图二)及封面/灯塔常亮不黑验证', async () => {
  const m = mods;
  const fixture = buildMockFixture();
  const { music, lyrics, palette, init } = fixture;

  const ls = new m.LaserScene({ ...init, music, lyrics, seed: 20261104 }, 'pulse');

  // 1. 验证实例总数与空间避让：24 组氛围灯与 12 座交叉扇形扫描激光均严格位于中央专辑封面可视盘面外部
  assert.equal(ls.washStateAttr.count / 2, 24, '舞台体积烟雾氛围灯本体应为 24 组 (12 横条灯 + 12 摇头染色灯)');
  assert.equal(ls.scanStyleAttr.count / 2, 12, '交叉几何扇形扫描激光本体应为 12 座');

  for (let i = 0; i < 24; i++) {
    const wx = ls.washOriginAttr.array[i * 4];
    const wy = ls.washOriginAttr.array[i * 4 + 1];
    const wz = ls.washOriginAttr.array[i * 4 + 2];
    const insideCover = Math.abs(wx) < 7.5 && wy > 2.6 && wy < 17.6 && wz <= -51.5;
    assert.ok(!insideCover, `氛围灯 #${i} (${wx}, ${wy}, ${wz}) 不得遮挡中央专辑封面内部`);
  }
  for (let i = 0; i < 12; i++) {
    const sx = ls.scanOriginAttr.array[i * 4];
    const sy = ls.scanOriginAttr.array[i * 4 + 1];
    const sz = ls.scanOriginAttr.array[i * 4 + 2];
    const insideCover = Math.abs(sx) < 7.5 && sy > 2.6 && sy < 17.6 && sz <= -51.5;
    assert.ok(!insideCover, `扫描激光 #${i} (${sx}, ${sy}, ${sz}) 不得位于中央专辑封面内部`);
  }

  // 2. 验证交叉扇形扫描激光精确命中镜头视锥中央交叉区、正交几何、三轴动态扫描运动与随机 Seek 幂等性
  const sec0 = music.a.sections[0];
  const shot0 = {
    index: 0,
    start: sec0.start,
    end: sec0.end,
    scene: 'laser',
    variant: 'arena',
    section: sec0,
    sectionIndex: 0,
    seed: 20261104,
    short: false,
  };
  ls.update({ t: 1.0, dt: 1 / 60, shotT: 1.0, shot: shot0, music, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
  const axisT1 = Float32Array.from(ls.scanAxisAttr.array.slice(0, 48));
  const wingT1 = Float32Array.from(ls.scanWingAttr.array.slice(0, 48));

  // 验证全部 12 座扇形扫描激光朝 +Z 观众席正前方投射，且在场地中段 z=-26m 平面处 100% 落在相机取景框核心区内交叉
  for (let i = 0; i < 12; i++) {
    const ox = ls.scanOriginAttr.array[i * 4];
    const oy = ls.scanOriginAttr.array[i * 4 + 1];
    const oz = ls.scanOriginAttr.array[i * 4 + 2];
    const ax = ls.scanAxisAttr.array[i * 4];
    const ay = ls.scanAxisAttr.array[i * 4 + 1];
    const az = ls.scanAxisAttr.array[i * 4 + 2];
    const wx = ls.scanWingAttr.array[i * 4];
    const wy = ls.scanWingAttr.array[i * 4 + 1];
    const wz = ls.scanWingAttr.array[i * 4 + 2];

    assert.ok(az > 0.72, `扇形扫描激光 #${i} 必须朝向相机前景 (+Z)，实测 az=${az}`);
    const orthoDot = Math.abs(ax * wx + ay * wy + az * wz);
    assert.ok(orthoDot < 1e-4, `扇形扫描激光 #${i} 的 Axis 与 Wing 必须严格正交，实测 dot=${orthoDot}`);

    const rayT = (-26.0 - oz) / az;
    const hitX = ox + ax * rayT;
    const hitY = oy + ay * rayT;
    assert.ok(
      Math.abs(hitX) < 13.5 && hitY > 2.2 && hitY < 16.8,
      `扇形扫描激光 #${i} 在中场 z=-26m 截面应命中屏幕黄金可视区，实测 (${hitX.toFixed(2)}, ${hitY.toFixed(2)})`,
    );
  }

  ls.update({ t: 2.2, dt: 1 / 60, shotT: 2.2, shot: shot0, music, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
  const axisT2 = Float32Array.from(ls.scanAxisAttr.array.slice(0, 48));
  const wingT2 = Float32Array.from(ls.scanWingAttr.array.slice(0, 48));

  let scanVecDelta = 0;
  for (let i = 0; i < 12; i++) {
    scanVecDelta += Math.abs(axisT2[i * 4] - axisT1[i * 4])
                  + Math.abs(axisT2[i * 4 + 1] - axisT1[i * 4 + 1])
                  + Math.abs(wingT2[i * 4 + 1] - wingT1[i * 4 + 1]);
    const colorSlot = ls.scanStyleAttr.array[i * 4];
    assert.ok(colorSlot >= 0 && colorSlot <= 5.0, `扫描激光 #${i} 色槽必须严格落在封面同源 6 槽色板 [0,5] 内，实测 ${colorSlot}`);
  }
  assert.ok(scanVecDelta > 0.25, `交叉几何扇形扫描激光必须具备明显的动态横扫/俯仰/滚转轨迹，实测向量位移=${scanVecDelta.toFixed(4)}`);

  for (let i = 0; i < 24; i++) {
    const wPower = ls.washStateAttr.array[i * 4];
    const wSlot = ls.washStateAttr.array[i * 4 + 1];
    assert.ok(wPower > 0.20, `氛围灯 #${i} 应持续提供饱满体积烟雾氛围光，实测 ${wPower}`);
    assert.ok(wSlot >= 0 && wSlot <= 5.0, `氛围灯 #${i} 色槽必须严格落在封面同源 6 槽色板 [0,5] 内，实测 ${wSlot}`);
  }

  // Seek 幂等性校验
  const lsFresh = new m.LaserScene({ ...init, music, lyrics, seed: 20261104 }, 'pulse');
  lsFresh.update({ t: 2.2, dt: 1 / 60, shotT: 2.2, shot: shot0, music, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
  for (let k = 0; k < 48; k++) {
    assert.ok(Math.abs(ls.scanAxisAttr.array[k] - lsFresh.scanAxisAttr.array[k]) < 1e-6);
    assert.ok(Math.abs(ls.scanWingAttr.array[k] - lsFresh.scanWingAttr.array[k]) < 1e-6);
    assert.ok(Math.abs(ls.scanStyleAttr.array[k] - lsFresh.scanStyleAttr.array[k]) < 1e-6);
  }
  for (let k = 0; k < 96; k++) {
    assert.ok(Math.abs(ls.washStateAttr.array[k] - lsFresh.washStateAttr.array[k]) < 1e-6);
  }

  // 3. 着色器源码级保证：中央专辑封面主屏 (LED_MAIN_FRAG) 与两侧 12 半音颜色显示台 (LED_TOWER_FRAG) 绝不乘 uBlackout 硬变黑
  const fsMod = await import('node:fs/promises');
  const pathMod = await import('node:path');
  const laserSrc = await fsMod.readFile(pathMod.resolve('src/scenes/laser.ts'), 'utf8');
  const mainFragMatch = laserSrc.match(/const LED_MAIN_FRAG\s*=\s*\/\* glsl \*\/\s*`([\s\S]*?)`;/);
  const towerFragMatch = laserSrc.match(/const LED_TOWER_FRAG\s*=\s*\/\* glsl \*\/\s*`([\s\S]*?)`;/);
  const washFragMatch = laserSrc.match(/const ATMOS_WASH_FRAG\s*=\s*\/\* glsl \*\/\s*`([\s\S]*?)`;/);
  assert.ok(mainFragMatch && towerFragMatch && washFragMatch, '应能定位 LED_MAIN_FRAG / LED_TOWER_FRAG / ATMOS_WASH_FRAG 着色器');
  assert.ok(!/1\.0\s*-\s*(?:0\.\d+\s*\*\s*)?uBlackout/.test(mainFragMatch[1]), 'LED_MAIN_FRAG 专辑封面主屏严禁被 uBlackout 压黑');
  assert.ok(!/1\.0\s*-\s*(?:0\.\d+\s*\*\s*)?uBlackout/.test(towerFragMatch[1]), 'LED_TOWER_FRAG 两侧颜色显示台严禁被 uBlackout 压黑');
  assert.ok(!/uBlackout/.test(washFragMatch[1]), 'ATMOS_WASH_FRAG 舞台体积氛围灯严禁被 uBlackout 硬切黑');
});

test('激光舞台防过曝保护：C1 软膝点保色辐射限幅、极端多鼓重合瞬态压缩与后期高光护眼压限验证', async () => {
  const m = mods;
  const { lyrics, palette, init } = buildMockFixture();

  // 1. 验证 softKneeLimit 在膝点以下 1:1 保真、膝点处 C1 一阶导连续、超强输入严格收敛于 limit 以下
  assert.equal(m.softKneeLimit(0.35, 0.50, 0.90), 0.35);
  assert.equal(m.softKneeLimit(0.50, 0.50, 0.90), 0.50);
  const eps = 1e-5;
  const slopeLeft = (m.softKneeLimit(0.50, 0.50, 0.90) - m.softKneeLimit(0.50 - eps, 0.50, 0.90)) / eps;
  const slopeRight = (m.softKneeLimit(0.50 + eps, 0.50, 0.90) - m.softKneeLimit(0.50, 0.50, 0.90)) / eps;
  assert.ok(Math.abs(slopeLeft - 1.0) < 1e-4 && Math.abs(slopeRight - 1.0) < 1e-3, '软膝点处斜率应连续等于 1');
  const extremeOut = m.softKneeLimit(20.0, 0.50, 0.90);
  assert.ok(extremeOut > 0.88 && extremeOut < 0.90, `极端超限输入应平滑渐近至上限 0.90 以下，实测 ${extremeOut}`);

  // 2. 验证 evalLaserRadianceLimit 按最大通道等比压缩，100% 保持原色彩比例不漂白偏色
  const [lr, lg, lb] = m.evalLaserRadianceLimit(0.24, 1.92, 2.40, 0.54, 0.94);
  assert.ok(lb < 0.94 && lb > 0.80, `峰值通道应被收敛至 0.94 以下，实测 ${lb}`);
  assert.ok(Math.abs(lr / lb - 0.10) < 1e-6 && Math.abs(lg / lb - 0.80) < 1e-6, '限幅前后 RGB 色相比值必须严格不变');

  // 3. 构造极端过曝压力测试（Drop 正拍同时命中 Kick=1.0 + Snare=1.0 + SynthStab=1.0 + Lead=1.0 + Low/RMS=1.0）
  const dur = 16;
  const bpm = 128;
  const beatLen = 60 / bpm;
  const beats = Array.from({ length: 35 }, (_, i) => +(i * beatLen).toFixed(4));
  const downbeats = beats.filter((_, i) => i % 4 === 0);
  const fullHits = beats.map((bt) => [bt, 1.0]);
  const envLen = dur * 30;
  const ones = new Float32Array(envLen).fill(1.0);
  const stressMusic = new m.Music({
    version: 1,
    duration: dur,
    bpm,
    namedBpm: bpm,
    meter: 4,
    beats,
    beatInBar: beats.map((_, i) => i % 4),
    tempo: beats.map(() => bpm),
    downbeats,
    sections: [{ start: 0, end: dur, label: 'drop', energy: 1.0, group: 0, vocal: false }],
    hits: { kick: fullHits, snare: fullHits, accent: fullHits, leads: fullHits },
    roles: { kick: fullHits, snare: fullHits, synthStab: fullHits, lead: fullHits },
    env: { fps: 30, low: ones, rms: ones, lead: ones, leadAttack: ones },
  });

  const ls = new m.LaserScene({ ...init, music: stressMusic, lyrics, seed: 20261105 }, 'pulse');
  const sec = stressMusic.a.sections[0];
  const checkT = +(4 * beatLen).toFixed(4);
  const fx = m.defaultFx();
  ls.update({
    t: checkT,
    dt: 1 / 60,
    shotT: checkT,
    shot: {
      index: 0,
      start: 0,
      end: dur,
      scene: 'laser',
      variant: 'arena',
      section: sec,
      sectionIndex: 0,
      seed: 20261105,
      short: false,
    },
    music: stressMusic,
    lyrics,
    palette,
    fx,
    aspect: 16 / 9,
  });

  let maxBeam = 0;
  for (let i = 0; i < 152; i++) maxBeam = Math.max(maxBeam, ls.beamStyleAttr.array[i * 4]);
  let maxScan = 0;
  for (let i = 0; i < 12; i++) maxScan = Math.max(maxScan, ls.scanWingAttr.array[i * 4 + 3]);
  let maxWash = 0;
  let maxWashStrobe = 0;
  for (let i = 0; i < 24; i++) {
    maxWash = Math.max(maxWash, ls.washStateAttr.array[i * 4]);
    maxWashStrobe = Math.max(maxWashStrobe, ls.washStateAttr.array[i * 4 + 2]);
  }

  assert.ok(maxBeam <= 4.60, `极端全满重音撞车下单束功率应受控 <=4.60（由片元 limitLaserRadiance 进一步软压至 <0.94 HDR），实测 ${maxBeam.toFixed(3)}`);
  assert.ok(maxScan <= 3.60, `极端全满重音撞车下扫描扇功率应受控 <=3.60，实测 ${maxScan.toFixed(3)}`);
  assert.ok(maxWash < 0.96 && maxWashStrobe < 0.92, `极端高能下氛围灯与频闪应自动退避防叠加过曝 (${maxWash.toFixed(3)}, ${maxWashStrobe.toFixed(3)})`);
  assert.ok(fx.bloom <= 0.24, `极端高能下后期 Bloom 必须收敛 <=0.24 防止全屏泛白，实测 ${fx.bloom.toFixed(4)}`);
  assert.ok(fx.exposure >= 0.90 && fx.exposure < 0.96, `极端高能下应触发动态高光护眼微降曝光 [0.90, 0.96)，实测 ${fx.exposure.toFixed(4)}`);

  // 4. 着色器源码级保证：6 大加法混合发光着色器全部接入 limitLaserRadiance 保色软限幅器，且扫描扇面内腔上限受控 (<0.22)
  const fsMod = await import('node:fs/promises');
  const pathMod = await import('node:path');
  const laserSrc = await fsMod.readFile(pathMod.resolve('src/scenes/laser.ts'), 'utf8');
  for (const shaderName of ['SHEET_FRAG', 'BEAM_FRAG', 'CONE_FRAG', 'CRYO_FRAG', 'ATMOS_WASH_FRAG', 'SCAN_LASER_FRAG']) {
    const mFrag = laserSrc.match(new RegExp(`const ${shaderName}\\s*=\\s*\\/\\* glsl \\*\\/\\s*\`([\\s\\S]*?)\`;`));
    assert.ok(mFrag, `应能定位着色器 ${shaderName}`);
    assert.ok(
      mFrag[1].includes('limitLaserRadiance('),
      `${shaderName} 必须使用 limitLaserRadiance 保色软限幅防止过曝泛白`,
    );
  }
});

test('Music 瞬态提取校准：真实音色与主奏起音回拨检测器延迟，且保持合成测试夹具兼容', () => {
  const m = mods;
  const nEnv = 401;
  const zeroEnv = () => new Float32Array(nEnv);
  const leadAttackEnv = zeroEnv();
  leadAttackEnv[101] = 0.85; // 1.010 s 峰值 -> 回拨 12 ms 后应落在 0.998 s

  const nTimbre = 241; // 60 fps * 4 s
  const zeroTimbre = () => new Float32Array(nTimbre);
  const synthStab = zeroTimbre();
  const melodyAttack = zeroTimbre();
  synthStab[61] = 0.8;    // 61 / 60 = 1.0167 s -> 回拨 15 ms 后应落在 1.002 s
  melodyAttack[61] = 0.8;

  const analysis = {
    version: 14,
    duration: 4,
    bpm: 120,
    meter: 4,
    beats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    beatInBar: [0, 1, 2, 3, 0, 1, 2, 3],
    tempo: Array(8).fill(120),
    downbeats: [0, 2],
    sections: [{ start: 0, end: 4, label: 'drop', energy: 1, group: 0, vocal: false }],
    env: {
      fps: 100,
      rms: zeroEnv(),
      low: zeroEnv(),
      mid: zeroEnv(),
      high: zeroEnv(),
      onset: zeroEnv(),
      lead: zeroEnv(),
      leadAttack: leadAttackEnv,
      leadBrightness: zeroEnv(),
    },
    hits: { kick: [[1.0, 1]], snare: [], hat: [], accent: [] },
    timbre: {
      fps: 60,
      bands: 8,
      hz: new Float32Array(8),
      spectrum: new Float32Array(nTimbre * 8),
      synthStab,
      bassStab: zeroTimbre(),
      lead: zeroTimbre(),
      leadAttack: zeroTimbre(),
      melodyAttack,
      leadPresence: zeroTimbre(),
      confidence: zeroTimbre(),
      brightness: new Float32Array(nTimbre).fill(0.5),
    },
  };

  const calibrated = new m.Music(analysis);
  const stabs = calibrated.hitsBetween('synthStab', 0.95, 1.05);
  const leads = calibrated.hitsBetween('leads', 0.95, 1.05);
  assert.equal(stabs.length, 1);
  assert.equal(stabs[0][0], 1.002, '真实音色瞬态峰值应扣除 15 ms 检测器延迟对齐 1.000 s 节拍');
  assert.equal(leads.length, 1);
  assert.equal(leads[0][0], 0.998, '主奏瞬态峰值应扣除 12 ms 检测器延迟对齐 1.000 s 节拍');
});

test('LaserScene 激光舞台：黑白/单调灰封面下注入红蓝紫白粉高能激光且主屏严格保持黑白不染色', () => {
  const m = mods;
  const { music, lyrics, init } = buildMockFixture();

  // 构造模拟 fuze 风格的 48x48 黑白水泥素描/单调灰度封面
  const W = 48;
  const H = 48;
  const monoPixels = new Uint8ClampedArray(W * H * 4);
  for (let idx = 0; idx < W * H; idx++) {
    const o = idx * 4;
    const grey = Math.round(110 + 35 * Math.sin(idx * 0.17));
    monoPixels[o] = grey;
    monoPixels[o + 1] = grey;
    monoPixels[o + 2] = grey;
    monoPixels[o + 3] = 255;
  }
  const monoCoverTex = new THREE.DataTexture(monoPixels, W, H, THREE.RGBAFormat);
  monoCoverTex.needsUpdate = true;

  const monoPalette = {
    ...init.palette,
    mono: true,
  };

  // 测试 12 组不同播放种子
  for (let s = 0; s < 12; s++) {
    const testSeed = (0x9e3779b9 + s * 0x1234567) >>> 0;
    const laserScene = new m.LaserScene(
      {
        ...init,
        cover: monoCoverTex,
        coverPixels: monoPixels,
        palette: monoPalette,
        music,
        lyrics,
        seed: testSeed,
      },
      'pulse',
    );

    // 1. 封面本身严格保持原始黑白，绝不启用染色
    assert.equal(
      laserScene.uniforms.uRecolorExtra.value.x,
      0,
      '黑白封面必须保持 uRecolorExtra.x === 0，着色器直通原始灰度而不染色',
    );

    // 2. 激光色板 6 槽必须包含红、蓝、紫、白、粉等高冲击力色彩
    const pal = laserScene.pal;
    assert.equal(pal.laserPalette.length, 6);

    let hasRed = false;
    let hasBlue = false;
    let hasViolet = false;
    let hasWhite = false;
    let hasPink = false;

    for (let i = 0; i < 6; i++) {
      const v = pal.laserPalette[i];
      const r = Math.pow(v.x, 1 / 2.2);
      const g = Math.pow(v.y, 1 / 2.2);
      const b = Math.pow(v.z, 1 / 2.2);

      if (r > 0.82 && g < 0.28 && b < 0.35) hasRed = true;
      if (b > 0.82 && r < 0.32) hasBlue = true;
      if (b > 0.82 && r > 0.48 && g < 0.30) hasViolet = true;
      if (r > 0.82 && b > 0.45 && g < 0.35) hasPink = true;
      // 纯白/冷白中性高光激光（高明度且三通道相近无偏色）
      if (r > 0.78 && g > 0.78 && b > 0.78 && Math.abs(r - g) < 0.05 && Math.abs(r - b) < 0.05) hasWhite = true;
    }

    assert.ok(hasRed, `[seed#${s}] 激光色板必须包含高冲击力红色激光`);
    assert.ok(hasBlue, `[seed#${s}] 激光色板必须包含宝石蓝色激光`);
    assert.ok(hasViolet, `[seed#${s}] 激光色板必须包含赛博紫色激光`);
    assert.ok(hasWhite, `[seed#${s}] 激光色板必须包含爆闪高光纯白激光`);
    assert.ok(hasPink, `[seed#${s}] 激光色板必须包含高能霓虹粉色激光`);

    // 3. 验证主激光与副激光具有高穿透力与饱和度
    const lp = pal.laserPrimary;
    const lpR = Math.pow(lp.x, 1 / 2.2);
    const lpG = Math.pow(lp.y, 1 / 2.2);
    const lpB = Math.pow(lp.z, 1 / 2.2);
    const lpV = Math.max(lpR, lpG, lpB);
    const lpSat = (lpV - Math.min(lpR, lpG, lpB)) / Math.max(1e-4, lpV);
    assert.ok(lpSat > 0.60, `[seed#${s}] 主激光应具有高饱和度电音视觉冲击力 (sat=${lpSat.toFixed(2)})`);

    // 4. 盲眼灯应保持致盲级高能白光
    assert.ok(pal.blinderWarm.x > 0.90 && pal.blinderWarm.y > 0.90 && pal.blinderWarm.z > 0.90);
  }
});

test('黑白封面高潮交替呈现单色和协调双色，保持节拍与跳转一致', () => {
  const m = mods;
  const { init } = buildMockFixture();
  const pixels = new Uint8ClampedArray(16 * 16 * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([128, 128, 128, 255], i);
  const cover = new THREE.DataTexture(pixels, 16, 16, THREE.RGBAFormat);
  const section = { start: 0, end: 32, label: 'drop', energy: 0.9 };
  const beats = Array.from({ length: 64 }, (_, i) => i * 0.5);
  const music = new m.Music({
    version: 1, duration: 32, bpm: 120, meter: 4, beats,
    downbeats: beats.filter((_, i) => i % 4 === 0),
    beatInBar: beats.map((_, i) => i % 4), sections: [section],
    hits: { kick: [], snare: [] }, env: { fps: 30, rms: new Float32Array(960).fill(0.7) },
  });
  const longLyrics = new m.LyricTrack([{ start: 0, end: 31, words: [], text: 'long phrase' }]);
  for (const label of ['drop', 'chorus']) {
    section.label = label;
    for (const lyrics of [longLyrics, new m.LyricTrack([])]) {
    for (const variant of ['arena', 'tunnel']) {
      const palette = { ...init.palette, mono: true };
      const scene = new m.LaserScene({ ...init, cover, coverPixels: pixels, palette, music, lyrics, seed: 17 }, 'pulse');
      const shot = { scene: 'laser', start: 0, end: 32, variant, seed: 17, section, sectionIndex: 0 };
      const at = (t) => {
        scene.update({ t, dt: 1 / 60, shotT: t, shot, music, lyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
        const span = scene.uniforms.uPalSpan.value;
        assert.ok(span === 0 || span === 1, 'should use a single color or a narrow adjacent-color gradient');
        if (span === 1) assert.ok(scene.uniforms.uLaserPrimary.value.distanceTo(scene.uniforms.uLaserSecondary.value) > 0.05);
        return `${scene.uniforms.uPalBase.value}:${span}`;
      };
      const slots = [0.1, 4.1, 8.1, 12.1, 16.1, 20.1].map(at);
      assert.equal(new Set(slots).size, 6, '12 小节应使用六个不同色彩组合');
      assert.ok(slots[0].endsWith(':0') && slots[1].endsWith(':1') && slots[2].endsWith(':0'), 'single and multi-color cues must alternate');
      assert.equal(at(1.9), slots[0], '双小节内不随每拍变化');
      assert.equal(at(3.99), slots[0]);
      assert.equal(at(4), slots[1], '应在真实小节首拍切换');
      assert.equal(at(20.1), slots[5], '跳转后颜色应一致');
      assert.equal(scene.uniforms.uRecolorExtra.value.x, 0, '灰阶封面仍应保持原色');
    }
    }
  }
  // A 60 BPM half-time grid represents the same phrase as 120 BPM: switch on each downbeat.
  section.label = 'chorus';
  const halfBeats = Array.from({ length: 32 }, (_, i) => i);
  const halfMusic = new m.Music({
    version: 1, duration: 32, bpm: 60, meter: 4, beats: halfBeats,
    downbeats: halfBeats.filter((_, i) => i % 4 === 0), beatInBar: halfBeats.map((_, i) => i % 4),
    sections: [section], hits: { kick: [], snare: [] }, env: { fps: 30, rms: new Float32Array(960).fill(0.7) },
  });
  const palette = { ...init.palette, mono: true };
  const halfScene = new m.LaserScene({ ...init, cover, coverPixels: pixels, palette, music: halfMusic, lyrics: longLyrics, seed: 17 }, 'pulse');
  const shot = { scene: 'laser', start: 0, end: 32, variant: 'arena', seed: 17, section, sectionIndex: 0 };
  const halfAt = t => {
    halfScene.update({ t, dt: 1 / 60, shotT: t, shot, music: halfMusic, lyrics: longLyrics, palette, fx: m.defaultFx(), aspect: 16 / 9 });
    return `${halfScene.uniforms.uPalBase.value}:${halfScene.uniforms.uPalSpan.value}`;
  };
  assert.equal(halfAt(0.1), halfAt(3.99));
  assert.equal(new Set([0.1, 4.1, 8.1, 12.1].map(halfAt)).size, 4, 'half-time analysis must still show four colors in 16 seconds');
});

test('晚霞水台为黑白封面提供多色天空且保留原画，彩色封面仍沿用原有取色', async () => {
  const { init } = buildMockFixture();
  const monoPixels = new Uint8ClampedArray(32 * 32 * 4);
  for (let i = 0; i < monoPixels.length; i += 4) monoPixels.set([120, 120, 120, 255], i);
  const original = Uint8ClampedArray.from(monoPixels);
  const cover = new THREE.DataTexture(monoPixels, 32, 32, THREE.RGBAFormat);
  const monoInit = { ...init, cover, coverPixels: monoPixels, palette: { ...init.palette, mono: true } };
  const mono = new mods.SunsetScene(monoInit, 'pulse');
  assert.equal(mono.uniforms.uCover.value, cover, 'the original cover texture must remain on the water');
  assert.deepEqual(monoPixels, original, 'the source cover pixels must not be recolored');
  const names = ['uSkyUpper', 'uSkyMid', 'uSkyVivid', 'uSkyWarm', 'uSkyAfterglow'];
  const sky = names.map(name => mono.uniforms[name].value);
  for (const color of sky) assert.ok(Math.max(color.x, color.y, color.z) - Math.min(color.x, color.y, color.z) > 0.1);
  assert.ok(sky[0].z > sky[0].x && sky[0].x > sky[0].y, 'upper sky should be violet');
  assert.ok(sky[4].x > sky[4].y && sky[4].y > sky[4].z, 'horizon should be warm');
  const again = new mods.SunsetScene(monoInit, 'pulse');
  for (const name of names) assert.ok(mono.uniforms[name].value.distanceTo(again.uniforms[name].value) < 1e-10);

  const { extractCoverTone, tuneCoverStop, linearVec3FromHsl } = await vite.ssrLoadModule('/src/scenes/coverTone.ts');
  const tone = extractCoverTone(init);
  assert.equal(tone.mono, false);
  const colored = new mods.SunsetScene(init, 'pulse');
  const expected = tuneCoverStop(tone.mid, tone, 0.68, 0.74, 0.68, 0.90, 3);
  assert.ok(colored.uniforms.uSkyVivid.value.distanceTo(linearVec3FromHsl(expected.h, expected.s, expected.l)) < 1e-10,
    'colored-cover sunset should retain its cover-derived palette');
});

test('花园喷泉与涅槃舞台为黑白封面添加环境色，并保留原图和彩色封面取色', async () => {
  const { init } = buildMockFixture();
  const pixels = new Uint8ClampedArray(32 * 32 * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([120, 120, 120, 255], i);
  const before = Uint8ClampedArray.from(pixels);
  const cover = new THREE.DataTexture(pixels, 32, 32, THREE.RGBAFormat);
  const monoInit = { ...init, cover, coverPixels: pixels, palette: { ...init.palette, mono: true } };
  const fountain = new mods.FountainScene(monoInit, 'pulse');
  const phoenix = new mods.PhoenixScene(monoInit, 'pulse');
  assert.equal(fountain.uniforms.uCover.value, cover);
  assert.equal(phoenix.uniforms.uCover.value, cover);
  assert.deepEqual(pixels, before, 'the original grayscale cover must remain unchanged');
  const u = fountain.uniforms;
  assert.ok(u.uWaterGlow.value.z > u.uWaterGlow.value.x, 'fountain water should have a blue tint');
  assert.ok(u.uPetalPrimary.value.x > u.uPetalPrimary.value.y, 'flowers should have pink hues');
  assert.ok(u.uFoliageRim.value.y > u.uFoliageRim.value.x, 'foliage should retain natural greens');
  const p = phoenix.uniforms;
  assert.ok(p.uFireMid.value.x > p.uFireMid.value.y && p.uFireMid.value.y > p.uFireMid.value.z, 'fire should be warm');
  assert.ok(p.uLeadA.value[1].x > p.uLeadA.value[1].z, 'main lead should be warm');
  assert.ok(p.uLeadB.value[1].z > p.uLeadB.value[1].y, 'second lead should be violet');
  const again = new mods.PhoenixScene(monoInit, 'pulse');
  assert.ok(p.uLeadB.value[1].distanceTo(again.uniforms.uLeadB.value[1]) < 1e-10);

  const { extractCoverTone, tuneCoverStop, linearVec3FromHsl } = await vite.ssrLoadModule('/src/scenes/coverTone.ts');
  const tone = extractCoverTone(init);
  assert.equal(tone.mono, false);
  const coloredPhoenix = new mods.PhoenixScene(init, 'pulse');
  const expected = tuneCoverStop(tone.mid, tone, 0.52, 0.60, 0.85, 0.99, 0);
  assert.ok(coloredPhoenix.uniforms.uFireMid.value.distanceTo(linearVec3FromHsl(expected.h, expected.s, expected.l)) < 1e-10);
  const coloredFountain = new mods.FountainScene(init, 'pulse');
  const expectedWater = tuneCoverStop(tone.bright, tone, 0.62, 0.80, 0.58, 0.92, 4);
  assert.ok(coloredFountain.uniforms.uWaterGlow.value.distanceTo(linearVec3FromHsl(expectedWater.h, expectedWater.s, expectedWater.l)) < 1e-10);
});

test('LaserScene 激光舞台：主舞台平台面积增大以承托所有氛围灯，杜绝任何氛围灯在平台外悬空', () => {
  const m = mods;
  const { music, lyrics, init } = buildMockFixture();
  const laserScene = new m.LaserScene(init, 'pulse');

  // 1. 寻找主舞台平台 Mesh
  let stageRiserMesh = null;
  laserScene.scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.BoxGeometry) {
      const p = obj.geometry.parameters;
      if (Math.abs(p.height - 1.82) < 0.05 && p.width > 20.0) {
        stageRiserMesh = obj;
      }
    }
  });

  assert.ok(stageRiserMesh, '场景中必须存在主舞台平台 stageRiser');
  const geo = stageRiserMesh.geometry.parameters;
  const halfW = geo.width * 0.5;
  const halfD = geo.depth * 0.5;
  const pos = stageRiserMesh.position;
  const minX = pos.x - halfW;
  const maxX = pos.x + halfW;
  const minZ = pos.z - halfD;
  const maxZ = pos.z + halfD;

  assert.ok(geo.width >= 50.0, `主舞台平台宽度必须大幅拓宽 (>= 50m)，实际为 ${geo.width}m`);
  assert.ok(geo.depth >= 9.8, `主舞台平台纵深必须充足 (>= 9.8m)，实际为 ${geo.depth}m`);

  // 2. 检查所有高度为 Y (STAGE_DECK_H 附近) 的台唇及两侧延伸氛围灯条 (kind=1)
  const washSpecs = laserScene.washSpecs;
  assert.ok(washSpecs && washSpecs.length >= 12, '必须定义氛围灯 washSpecs 规格列表');
  const lipWashFixtures = washSpecs.filter((w) => w.kind === 1);
  assert.equal(lipWashFixtures.length, 12, '必须包含 12 组台唇与两侧延伸横排双管氛围灯条');

  for (let i = 0; i < lipWashFixtures.length; i++) {
    const f = lipWashFixtures[i];
    // 灯条半宽约 0.62m
    const lampHalfLen = 0.62;
    assert.ok(
      f.x - lampHalfLen >= minX && f.x + lampHalfLen <= maxX,
      `氛围灯 #${i} (x=${f.x}) 必须完全处于舞台平台横向范围内 [${minX.toFixed(2)}, ${maxX.toFixed(2)}]，绝不可在平台外悬空`
    );
    assert.ok(
      f.z >= minZ && f.z <= maxZ,
      `氛围灯 #${i} (z=${f.z}) 必须坐落在舞台平台纵向表面内 [${minZ.toFixed(2)}, ${maxZ.toFixed(2)}]`
    );
    assert.ok(
      Math.abs(f.y - (1.82 + 0.28)) < 0.05,
      `氛围灯 #${i} 高度必须在舞台顶面正常底座高度处 (y=2.10)，实际为 ${f.y}`
    );
  }
});






