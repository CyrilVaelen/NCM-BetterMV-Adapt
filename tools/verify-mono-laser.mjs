// Synthetic monochrome-cover Drop rendered in WebGL; no song audio is required.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';

const out = path.resolve('../state/mono-laser-20261112/render');
await fs.mkdir(out, { recursive: true });
const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { host: '127.0.0.1', port: 5188, strictPort: true } });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => {
    if (msg.type() === 'error' && !msg.text().includes('the server responded with a status of 404')) errors.push(msg.text());
  });
  await page.goto('http://127.0.0.1:5188/tools/lead-preview.html');
  await page.evaluate(async () => {
    const [THREE, { LaserScene }, { Music }, { LyricTrack }, { defaultFx }] = await Promise.all([
      import('/node_modules/three/build/three.module.js'), import('/src/scenes/laser.ts'),
      import('/src/director/music.ts'), import('/src/director/lyrics.ts'), import('/src/render/engine.ts'),
    ]);
    const duration = 32, bpm = 120, beats = Array.from({ length: 64 }, (_, i) => i * 0.5);
    const section = { start: 0, end: duration, label: 'drop', energy: 0.9 };
    const analysis = { version: 1, duration, bpm, meter: 4, beats, downbeats: beats.filter((_, i) => i % 4 === 0),
      beatInBar: beats.map((_, i) => i % 4), sections: [section], hits: { kick: beats.map(t => [t, 0.9]), snare: [] },
      env: { fps: 30, rms: new Float32Array(960).fill(0.8), low: new Float32Array(960).fill(0.8) } };
    const music = new Music(analysis), lyrics = new LyricTrack([]);
    const coverPixels = new Uint8ClampedArray(64 * 64 * 4);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const i = (y * 64 + x) * 4, value = Math.hypot(x - 32, y - 32) < 18 ? 205 : 35;
      coverPixels.set([value, value, value, 255], i);
    }
    const cover = new THREE.DataTexture(coverPixels, 64, 64, THREE.RGBAFormat); cover.needsUpdate = true;
    const palette = { ink: new THREE.Color(0.03, 0.03, 0.03), paper: new THREE.Color(0.9, 0.9, 0.9),
      signal: new THREE.Color(0.8, 0.8, 0.8), accent: new THREE.Color(0.4, 0.4, 0.4),
      backdrop: new THREE.Color(0.01, 0.01, 0.01), light: false, mono: true, graphic: true, complexity: 0.1,
      css: { ink: '#080808', paper: '#eeeeee', signal: '#cccccc', accent: '#777777' } };
    const scene = new LaserScene({ cover, coverPixels, coverSize: 64, palette, music, lyrics, aspect: 16 / 9, seed: 17 }, 'pulse');
    const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true, antialias: true });
    renderer.setSize(960, 540); document.body.replaceChildren(renderer.domElement);
    const shot = { scene: 'laser', start: 0, end: duration, variant: 'arena', seed: 17, section, sectionIndex: 0 };
    window.renderLaser = t => {
      scene.update({ t, dt: 1 / 60, shotT: t, shot, music, lyrics, palette, fx: defaultFx(), aspect: 16 / 9 });
      renderer.render(scene.scene, scene.camera); renderer.getContext().finish();
      return { png: renderer.domElement.toDataURL('image/png').split(',')[1], slot: scene.uniforms.uPalBase.value };
    };
  });
  const slots = [];
  for (const t of [0.25, 4.25, 8.25, 12.25]) {
    const frame = await page.evaluate(t => window.renderLaser(t), t);
    slots.push(frame.slot);
    await fs.writeFile(path.join(out, `frame-${t}.png`), Buffer.from(frame.png, 'base64'));
  }
  if (errors.length) throw new Error(errors.join('\n'));
  if (new Set(slots).size !== 4) throw new Error(`Expected four different color slots, got ${slots}`);
  console.log(JSON.stringify({ out, slots, errors }));
} finally {
  await browser?.close();
  await server.close();
}
