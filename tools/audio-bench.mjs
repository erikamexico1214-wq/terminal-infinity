// Renders the soundscape without speakers and measures it.
//   node tools/audio-bench.mjs [--only REGEX] [--out DIR] [--png] [--solo air,set,body,tone,voice]
//   node tools/audio-bench.mjs --recipes [all] [--only REGEX]
// Every situation in audio-scenes.mjs runs the real engine on an OfflineAudioContext in headless Chromium, one update() per
// video frame, and is written as a WAV (with --png also as a spectrogram). --recipes looks at the baked buffers instead:
// offset, ends, loop seams; 'all' lists the good ones too. Ends with 1 if anything clips, clicks, has an offset or got stuck.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
import { measure, seam, spectrogram, wav } from './audio-measure.mjs';
import { SCENES } from './audio-scenes.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const option = (name, otherwise) => {
  const i = process.argv.indexOf(name), value = process.argv[i + 1];
  return i < 0 ? otherwise : value === undefined || value.startsWith('--') ? true : value;
};
const out = option('--out', '.cache/audio'), only = new RegExp(option('--only', '.')), solo = option('--solo', '');
const PATIENCE = 150_000; // ms for one situation
const LOOPS = new RegExp('^(hvac|hum|rain|wind|tube.buzz|cry.[023]$|pad|machine.(hum|run)|carousel|xray|travelator|rollerbag|board|portal$'
  + '|home.(rain|fridge|clock)|line.(tone|noise)|field.(air|grass|leaves)'
  + '|car.(on|off|roll|squeal|air|horn)|radio.static)');

fs.mkdirSync(out, { recursive: true });
const server = await serve();
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const page = await browser.newPage();
page.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(`  [${m.type()}] ${m.text().slice(0, 400)}`));
page.on('pageerror', e => console.log('  [page]', e.stack?.slice(0, 900) ?? e.message));

const floats = base64 => {
  const b = Buffer.from(base64, 'base64');
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
const row = (name, ...cells) => console.log(name.padEnd(24), ...cells.map(([value, width]) => String(value).padStart(width)));
const complaints = list => list.filter(Boolean).join(', ');
let failures = 0;

async function open() {
  await page.goto(`http://127.0.0.1:${server.port}/test/audio.html`);
  await page.waitForFunction('window.__ready', null, { timeout: 60_000 });
}
/** Every recipe, as it comes out of the bank. */
async function recipes() {
  console.log('baked buffer'.padEnd(24), '  sec ch   peak LUFS-M   dc start   end   seam');
  const names = await page.evaluate('bench.recipes');
  for (const name of names.filter(n => only.test(n))) {
    const { ch } = await page.evaluate(n => bench.baked(n), name), channels = ch.map(floats), m = measure(channels);
    const loops = LOOPS.test(name), gap = loops ? Math.max(...channels.map(seam)) : 0;
    const ends = loops ? [gap > 6 && 'SEAM'] : [m.start > -40 && name !== 'car.cabin' && 'begins with a step', m.end > -55 && 'cut off'];
    const wrong = complaints([m.bad && 'NaN', m.dc > -60 && 'offset', m.peak > -0.5 && 'too loud', ...ends]);
    if (wrong) failures++;
    if (!wrong && option('--recipes') !== 'all') continue;
    row(name, [m.seconds, 5], [channels.length, 2], [m.peak, 6], [m.momentary, 6], [m.dc, 4], [m.start, 5], [m.end, 5], [loops ? gap : '-', 6], [wrong, 0]);
  }
  console.log(`${names.filter(n => only.test(n)).length} buffers checked`);
}
async function situations() {
  const report = {};
  console.log('situation'.padEnd(24), '  sec  peak  true  LUFS-I  LUFS-M   dc clicks nodes    cpu  update ms: median, 99 %');
  for (const [name, spec] of Object.entries(SCENES).filter(([n]) => only.test(n))) {
    const rendered = page.evaluate(([text, groups]) => bench.pcm(text, groups), [spec, solo]);
    const r = await Promise.race([rendered, new Promise(ok => setTimeout(ok, PATIENCE))]);
    if (!r) {
      failures++;
      row(name, ['STUCK at ' + await page.evaluate('benchAt()'), 0]);
      await open();
      continue;
    }
    const channels = [floats(r.L), floats(r.R)], m = measure(channels), file = path.join(out, solo ? `${name}.${solo}` : name);
    wav(`${file}.wav`, channels);
    if (option('--png', false)) spectrogram(`${file}.png`, channels[0].map((v, i) => (v + channels[1][i]) / 2), { marks: r.captions.map(c => c.at) });
    report[name] = { ...m, stats: r.stats, captions: r.captions };
    const clicks = m.steps.slice(0, 4).map(s => `click at ${s.at} s (${s.jump} dB)`);
    const wrong = complaints([m.bad && 'NaN', m.clip && `clips ${m.clip} times`, m.dc > -60 && 'offset', m.truePeak > -0.3 && 'too loud', ...clicks]);
    if (wrong) failures++;
    const { peakNodes, realtime, updateMedianMs, updateP99Ms } = r.stats, cpu = `${(realtime * 100).toFixed(1)}%`;
    row(name, [m.seconds, 5], [m.peak, 5], [m.truePeak, 5], [m.integrated, 7], [m.momentary, 7], [m.dc, 4], [m.steps.length, 6],
      [peakNodes, 5], [cpu, 6], [updateMedianMs, 7], [updateP99Ms, 6], [wrong, 0]);
  }
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
}

try {
  await open();
  if (option('--recipes', false)) await recipes();
  else await situations();
} catch (e) {
  failures++;
  console.log('[bench]', e.message.slice(0, 1500));
} finally {
  await browser.close();
  server.close();
}
process.exit(failures ? 1 : 0);
