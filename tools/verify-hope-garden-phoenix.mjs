// Analyze the user's MP3 and render its embedded cover with the selected scene forced on.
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
const baseline = process.argv.includes('--before');
const sceneName = process.argv.includes('--phoenix') ? 'phoenix' : 'fountain';
const out = path.resolve('../state/hope-garden-phoenix-20261112', sceneName, baseline ? 'before' : 'after');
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
  const summary = await page.evaluate(async sceneName => {
    const [{ prepareSong, styleFor, yieldToPage }, { MvPlayer }, { loadFonts }] = await Promise.all([
      import('/src/app/prepare.ts'), import('/src/app/player.ts'), import('/src/render/text.ts'),
    ]);
    const cover = new Image(); cover.src = '/hope-cover'; await cover.decode();
    const [audio] = await Promise.all([fetch('/hope-audio').then(r => r.arrayBuffer()), loadFonts('/fonts/')]);
    const song = await prepareSong({ id: 27713942, name: "Hope There's Someone", artists: ['Avicii'], audio, cover, lyric: null }, { pause: yieldToPage });
    const player = new MvPlayer(document.getElementById('stage'), 1); player.hud.visible = false;
    player.load(song, styleFor(song, 'pulse'), new Set(), { scene: sceneName, variants: [sceneName === 'phoenix' ? 'stage' : 'courtyard'] }, 'none', 0, 17);
    await player.warm(yieldToPage);
    window.PROBE = { player, song, frame(t) {
      const shot = player.frame(t, 1 / 30), gl = player.engine.renderer.getContext(); gl.finish();
      const current = player.loadedScenes[sceneName];
      const colors = sceneName === 'phoenix' ? ['uFireMid', 'uSmokeWarm'] : ['uSkyMid', 'uWaterGlow', 'uPetalPrimary', 'uFoliageDeep'];
      return { t, label: shot.section.label, scene: shot.scene,
        colors: colors.map(k => current.uniforms[k].value.toArray()),
        png: player.engine.renderer.domElement.toDataURL('image/png').split(',')[1] };
    } };
    return { duration: song.duration, bpm: song.analysis.bpm, paletteMono: song.palette.mono,
      sections: song.analysis.sections, downbeats: song.analysis.downbeats };
  }, sceneName);
  const frames = [];
  for (const t of [125, 281.17, 322]) {
    const { png, ...frame } = await page.evaluate(t => window.PROBE.frame(t), t);
    const name = `${sceneName}-${t.toFixed(2)}s.png`;
    await fs.writeFile(path.join(out, name), Buffer.from(png, 'base64'));
    frames.push({ ...frame, file: name });
  }
  if (errors.length) throw new Error(errors.join('\n'));
  if (!frames.every(f => f.scene === sceneName) || !summary.paletteMono) throw new Error('Expected the selected scene and actual monochrome cover');
  if (!baseline && !frames[0].colors.every(c => Math.max(...c) - Math.min(...c) > 0.005)) throw new Error('Expected colorful scene stops');
  const report = { input, sha256: createHash('sha256').update(audio).digest('hex'), cover: 'embedded image', lyric: 'none found alongside audio', summary, frames, errors,
    limit: 'Fresh local analysis and forced scene in headless Edge; not a running NetEase playback.' };
  await fs.writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ duration: summary.duration, bpm: summary.bpm, paletteMono: summary.paletteMono, frames }, null, 2));
} finally { await browser?.close(); await app.close(); }
