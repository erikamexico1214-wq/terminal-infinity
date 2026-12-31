// Headless screenshots with software WebGL2.
// node tools/shot.mjs <page path> --out a.png [--size 960x540] [--wait "window.__ready"] [--eval "js"]... [--timeout 90] [--dpr 1]
// Several --eval/--out pairs run in order on the same page. An --eval may be async; its return value is printed.
import { createRequire } from 'node:module'; import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
export const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'];
const a = process.argv.slice(2), page = a.shift(), steps = []; let size = [960, 540], wait = 'window.__ready', timeout = 90, dpr = 1;
while (a.length) { const k = a.shift(), v = a.shift(); if (k === '--out') steps.push(['out', v]); else if (k === '--eval') steps.push(['eval', v]); else if (k === '--size') size = v.split('x').map(Number); else if (k === '--wait') wait = v; else if (k === '--timeout') timeout = +v; else if (k === '--dpr') dpr = +v; }
const srv = await serve(), b = await chromium.launch({ args: GL_ARGS });
let fail = 0;
try {
  const p = await b.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: dpr });
  p.on('console', m => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warning' || process.env.VERBOSE) console.log(`[${m.type()}]`, t.slice(0, 1500)); });
  let broken; const crash = new Promise((_, no) => { broken = no; }); crash.catch(() => {}); p.on('pageerror', e => { fail = 1; console.log('[pageerror]', e.stack?.slice(0, 1500) || e.message); if (process.env.FAIL_FAST) broken(new Error('page error, giving up')); });
  await p.goto(`http://127.0.0.1:${srv.port}/${page.replace(/^\//, '')}`);
  await Promise.race([p.waitForFunction(wait, null, { timeout: timeout * 1000 }), crash]);
  for (const [k, v] of steps) { if (k === 'eval') { const r = await p.evaluate(v); if (r !== undefined) console.log('=>', typeof r === 'string' ? r : JSON.stringify(r)); } else { await p.screenshot({ path: v, timeout: timeout * 1000 }); console.log('saved', v); } }
} catch (e) { fail = 1; console.log('[harness]', e.message.slice(0, 800)); } finally { await b.close(); srv.close(); }
process.exit(fail);
