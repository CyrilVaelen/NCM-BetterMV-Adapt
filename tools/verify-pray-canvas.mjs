// Verify the finale with the user's local Pray audio and its embedded ASCEND cover.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import ffmpeg from 'ffmpeg-static';
import { loadSettings, startServer } from '../exporter/server.mjs';

const before = process.argv.includes('--before');
const mode = process.argv.includes('--ink') ? 'ink' : 'pulse';
const input = 'E:/MP3/ILLENIUM3/Ascend/Pray.mp3';
const out = path.resolve('../state/pray-canvas-stability-20261112', (before ? 'before' : 'after') + (mode === 'ink' ? '-ink' : ''));
await fs.mkdir(out, { recursive: true });
const coverFile = path.join(out, 'cover.jpg');
execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', input, '-map', '0:v:0', '-frames:v', '1', '-c:v', 'copy', coverFile], { windowsHide: true });
const [audio, cover, settings] = await Promise.all([fs.readFile(input), fs.readFile(coverFile), loadSettings()]);
const app = await startServer({ settings: { ...settings, port: 5239, jobDir: path.join(out, 'jobs'), outputDir: out } });
let browser;
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  await context.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== app.baseUrl) return r.abort();
    if (u.pathname === '/pray-audio') return r.fulfill({ body: audio, contentType: 'audio/mpeg' });
    if (u.pathname === '/pray-cover') return r.fulfill({ body: cover, contentType: 'image/jpeg' });
    return r.continue();
  });
  const page = await context.newPage(); page.setDefaultTimeout(240000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(app.baseUrl + '/tools/lead-preview.html');
  const summary = await page.evaluate(async mode => {
    const [{ prepareSong, styleFor, yieldToPage }, { MvPlayer }, { loadFonts }] = await Promise.all([
      import('/src/app/prepare.ts'), import('/src/app/player.ts'), import('/src/render/text.ts'),
    ]);
    const cover = new Image(); cover.src = '/pray-cover'; await cover.decode();
    const [audio] = await Promise.all([fetch('/pray-audio').then(r => r.arrayBuffer()), loadFonts('/fonts/')]);
    const song = await prepareSong({ id: 0, name: 'Pray', artists: ['ILLENIUM', 'Kameron Alexander'], audio, cover, lyric: null }, { pause: yieldToPage });
    const player = new MvPlayer(document.getElementById('stage'), 1); player.hud.visible = false;
    player.load(song, styleFor(song, mode), new Set(), { scene: 'canvas', variants: ['high'] }, 'none', 0, 17);
    await player.warm(yieldToPage);
    window.PROBE = { player, song,
      frame(t) {
        const shot = player.frame(t, 1 / 30), gl = player.engine.renderer.getContext(); gl.finish();
        return { scene: shot.scene, t, png: player.engine.renderer.domElement.toDataURL('image/png').split(',')[1] };
      },
      fixed(t, flow) {
        player.frame(t, 1 / 30);
        const plate = player.loadedScenes.canvas;
        plate.u.uVoice.value = 0.9; plate.u.uAttack.value = 0.8; plate.u.uFlow.value = flow;
        const renderer = player.engine.renderer; renderer.setRenderTarget(null);
        renderer.render(plate.scene, plate.camera); renderer.getContext().finish();
        return renderer.domElement.toDataURL('image/png');
      },
    };
    return { duration: song.duration, bpm: song.analysis.bpm, sections: song.analysis.sections };
  }, mode);
  const samples = [];
  for (const t of [285, 287, 289, 291, 293]) {
    const { png, ...meta } = await page.evaluate(t => window.PROBE.frame(t), t);
    if (meta.scene !== 'canvas') throw new Error('Expected forced canvas scene');
    const file = `canvas-${t}s.png`; await fs.writeFile(path.join(out, file), Buffer.from(png, 'base64'));
    samples.push({ ...meta, file });
  }
  const fixed = await page.evaluate(async () => {
    const one = window.PROBE.fixed(289, 0), two = window.PROBE.fixed(289, 8);
    const im1 = new Image(), im2 = new Image(); im1.src = one; im2.src = two; await Promise.all([im1.decode(), im2.decode()]);
    const c = document.createElement('canvas'); c.width = im1.width; c.height = im1.height; const x = c.getContext('2d');
    x.drawImage(im1, 0, 0); const a = x.getImageData(0, 0, c.width, c.height).data;
    x.clearRect(0, 0, c.width, c.height); x.drawImage(im2, 0, 0); const b = x.getImageData(0, 0, c.width, c.height).data;
    let sum = 0, changed = 0; for (let i = 0; i < a.length; i += 4) {
      const d = Math.abs(a[i] - b[i]) + Math.abs(a[i+1] - b[i+1]) + Math.abs(a[i+2] - b[i+2]);
      sum += d; if (d > 6) changed++;
    }
    return { one, two, meanDifference: sum / (c.width * c.height * 3), changedPixels: changed, width: c.width, height: c.height };
  });
  for (const key of ['one', 'two']) await fs.writeFile(path.join(out, `fixed-${key}.png`), Buffer.from(fixed[key].split(',')[1], 'base64'));
  if (errors.length) throw new Error(errors.join('\n'));
  if (!before && fixed.changedPixels !== 0) throw new Error(`Held pose and paint moved with uFlow: ${fixed.changedPixels} pixels`);
  let clip;
  if (process.argv.includes('--clip')) {
    clip = path.join(out, 'pray-finale-preview.mp4');
    const encoder = spawn(ffmpeg, ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', '20', '-i', 'pipe:0',
      '-ss', '287', '-i', input, '-map', '0:v:0', '-map', '1:a:0', '-t', '2.5', '-c:v', 'libx264',
      '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', clip],
    { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
    let encoderErrors = ''; encoder.stderr.on('data', data => { encoderErrors += data; });
    const done = once(encoder, 'close');
    for (let frame = 0; frame < 50; frame++) {
      const rendered = await page.evaluate(t => window.PROBE.frame(t), 287 + frame / 20);
      if (!encoder.stdin.write(Buffer.from(rendered.png, 'base64'))) await once(encoder.stdin, 'drain');
    }
    encoder.stdin.end();
    if ((await done)[0] !== 0) throw new Error(encoderErrors || 'Video encoding failed');
  }
  const { one, two, ...metrics } = fixed;
  const report = { input, sha256: createHash('sha256').update(audio).digest('hex'), cover: 'embedded ASCEND artwork', lyric: null,
    summary, samples, fixedFlowComparison: metrics, clip, errors, limitation: 'Forced canvas in headless Edge, not running NetEase playback' };
  await fs.writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ duration: summary.duration, fixedFlowComparison: metrics, samples }, null, 2));
} finally { await browser?.close(); await app.close(); }
