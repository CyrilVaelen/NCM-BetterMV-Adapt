// Analyze the user's local MP3 and render its embedded cover in the real player with the laser scene forced on.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import ffmpeg from 'ffmpeg-static';
import { loadSettings, startServer } from '../exporter/server.mjs';

async function findAudio(dir) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const result = await findAudio(p); if (result) return result; }
    else if (e.name.toLowerCase() === "hope there's someone.mp3") return p;
  }
}
const input = await findAudio('E:/MP3');
if (!input) throw new Error('The specified MP3 was not found');
const out = path.resolve('../state/hope-laser-20261112');
await fs.mkdir(out, { recursive: true });
const coverFile = path.join(out, 'embedded-cover.jpg');
execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', input, '-map', '0:v:0', '-frames:v', '1', '-c:v', 'copy', coverFile], { windowsHide: true });
const [audio, cover, settings] = await Promise.all([fs.readFile(input), fs.readFile(coverFile), loadSettings()]);
const app = await startServer({ settings: { ...settings, port: 5238, jobDir: path.join(out, 'jobs'), outputDir: out } });
let browser;
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  await context.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== app.baseUrl) return r.abort();
    if (u.pathname === '/hope-audio') return r.fulfill({ body: audio, contentType: 'audio/mpeg' });
    if (u.pathname === '/hope-cover') return r.fulfill({ body: cover, contentType: 'image/jpeg' });
    return r.continue();
  });
  const page = await context.newPage(); page.setDefaultTimeout(240000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(app.baseUrl + '/tools/lead-preview.html');
  const summary = await page.evaluate(async () => {
    const [{ prepareSong, styleFor, yieldToPage }, { MvPlayer }, { loadFonts }] = await Promise.all([
      import('/src/app/prepare.ts'), import('/src/app/player.ts'), import('/src/render/text.ts'),
    ]);
    const cover = new Image(); cover.src = '/hope-cover'; await cover.decode();
    const [audio] = await Promise.all([fetch('/hope-audio').then(r => r.arrayBuffer()), loadFonts('/fonts/')]);
    const song = await prepareSong({ id: 27713942, name: "Hope There's Someone", artists: ['Avicii'], audio, cover, lyric: null }, { pause: yieldToPage });
    const player = new MvPlayer(document.getElementById('stage'), 1); player.hud.visible = false;
    player.load(song, styleFor(song, 'pulse'), new Set(), { scene: 'laser', variants: ['arena'] }, 'none', 0, 17);
    await player.warm(yieldToPage);
    window.PROBE = { player, song, frame(t) {
      const shot = player.frame(t, 1 / 30), gl = player.engine.renderer.getContext(); gl.finish();
      const laser = player.loadedScenes.laser;
      return { t, label: shot.section.label, scene: shot.scene, slot: laser.uniforms.uPalBase.value,
        span: laser.uniforms.uPalSpan.value, vividFallback: laser.pal.vividFallback,
        png: player.engine.renderer.domElement.toDataURL('image/png').split(',')[1] };
    } };
    return { duration: song.duration, bpm: song.analysis.bpm, paletteMono: song.palette.mono,
      sections: song.analysis.sections, downbeats: song.analysis.downbeats };
  });
  const sections = summary.sections.filter(s => ['drop', 'chorus'].includes(s.label) && s.end - s.start >= 8);
  if (!sections.length) throw new Error('Fresh song analysis found no sufficiently long Drop or Chorus');
  const frames = [];
  for (const [index, sec] of sections.entries()) {
    const bars = summary.downbeats.filter(t => t >= sec.start && t < sec.end);
    for (const bar of bars.slice(0, 4)) {
      const t = Math.min(bar + 0.23, sec.end - 0.05);
      const { png, ...frame } = await page.evaluate(t => window.PROBE.frame(t), t);
      const name = `section-${index}-${t.toFixed(2)}s.png`;
      await fs.writeFile(path.join(out, name), Buffer.from(png, 'base64'));
      frames.push({ ...frame, file: name });
    }
  }
  if (errors.length) throw new Error(errors.join('\n'));
  if (!frames.every(f => f.scene === 'laser' && f.vividFallback && [0, 1].includes(f.span))) throw new Error('Expected monochrome fallback laser stage throughout the sampled highs');
  if (!frames.some(f => f.span === 1) || !frames.some(f => f.span === 0)) throw new Error('Expected both single and simultaneous colors');
  if (!sections.some((_, i) => new Set(frames.filter(f => f.file.startsWith(`section-${i}-`)).map(f => `${f.slot}:${f.span}`)).size >= 3)) {
    throw new Error('Expected at least three different colors in one sampled section');
  }
  const report = { input, sha256: createHash('sha256').update(audio).digest('hex'), cover: 'embedded image', lyric: 'none found alongside audio', summary, frames, errors,
    limit: 'Fresh local analysis and forced laser in headless Edge; not a running NetEase playback.' };
  await fs.writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ duration: summary.duration, bpm: summary.bpm, paletteMono: summary.paletteMono, sections, frames }, null, 2));
} finally { await browser?.close(); await app.close(); }
