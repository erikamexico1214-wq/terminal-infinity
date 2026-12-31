// A photographer walks through the finished building: one picture per place, from the points where a player stands.
//   node test/tour/run.mjs --out dir [--size 960x540] [--q high] [--seed 7] [--page index.html] [--only hub,lounge]
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs'; import path from 'node:path'; import { serve } from '../../tools/serve.mjs'; import { GL_ARGS } from '../../tools/gl.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'), a = process.argv.slice(2), opt = { out: '.cache/tour', size: '960x540', q: 'high', seed: '7', page: 'index.html', only: '', patience: '200' }; while (a.length) opt[a.shift().slice(2)] = a.shift();
const [w, h] = opt.size.split('x').map(Number), only = opt.only ? new Set(opt.only.split(',')) : null, T0 = Date.now(), say = (...m) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...m); mkdirSync(opt.out, { recursive: true });
/** name, module, [x, z] in the module's own metres, [x, y, z] looked at, stage (crystals taken), extra script */
export const SHOTS = [
  ['hub-machine', 'hub', [5.6, 1.4], [-1.5, 1.5, 0]], ['hub-dome', 'hub', [-6.5, 5], [2, 7.5, -3]], ['hub-close', 'hub', [0.9, .5], [-2.6, 1.35, 0]], ['gate-a', 'gate_a', [-9, 1.6], [10, 1.7, -1]], ['gate-a-seats', 'gate_a', [2, 5.2], [-4, 1.1, 11]], ['gate-a-window', 'gate_a', [0, 8.6], [3, 1.7, 14]], ['gate-b', 'gate_b', [9, -2], [-9, 1.7, 2]], ['transit', 'transit', [-10, 2.6], [8, 1.5, 0]], ['junction', 'junction', [-7, 1], [6, 2, -4]],
  ['bridge', 'bridge', [0, 9], [0, 1.7, -12]], ['baggage', 'baggage', [-7, 5], [2, 1, -8]], ['baggage-belt', 'baggage', [0, -6.8], [0, .8, -10.5]], ['dutyfree', 'dutyfree', [-9, 2], [4, 1.4, -4]], ['dutyfree-aisle', 'dutyfree', [2, -5], [6, 1.3, -9]], ['lounge', 'lounge', [0, 4], [-4, 1.3, 11]], ['lounge-piano', 'lounge', [4, 6.5], [-2, 1.1, 9]], ['security', 'security', [-8, 3], [5, 1.4, -2]], ['security-arch', 'security', [-3.5, 0], [4, 1.4, 0]],
  ['gate-inf', 'gate_inf', [6, 1], [-2, 1.6, -11]], ['jetway', 'jetway', [-8, 0], [10, 1.4, 0]],
];
const srv = await serve(), browser = await chromium.launch({ args: GL_ARGS }); let bad = 0;
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } }); page.on('pageerror', e => { bad++; say('pageerror', e.stack?.slice(0, 500)); }); page.on('console', m => { if (m.type() === 'error') say('error', m.text().slice(0, 300)); });
  await page.goto(`http://127.0.0.1:${srv.port}/${opt.page}?debug&seed=${opt.seed}`); await page.waitForFunction('globalThis.__ready || globalThis.__failed', null, { timeout: +opt.patience * 1000 }); if (await page.evaluate('globalThis.__failed')) throw new Error(await page.evaluate('globalThis.__failed')); say('ready', await page.evaluate("(globalThis.__marks || []).join(', ')"));
  await page.evaluate(q => { globalThis.__hold = true; gov.setMode(q); document.getElementById('ui').style.display = 'none'; game.start(game.seed); game.state = 'play'; game.player.frozen = false; }, opt.q);
  for (const [name, mod, from, to, stage = 0] of SHOTS) {
    if (only && !only.has(name) && !only.has(mod)) continue;
    const info = await page.evaluate(([mod, from, to]) => {
      const g = game, w = g.world, at = w.locate(mod, g.player.pos.x, g.player.pos.z) || (() => { for (let i = 1; i < 16; i++) if (w.moduleAt(i, 0) === mod) return [i, 0]; for (let i = 0; i < 16; i++) if (w.moduleAt(i, 4) === mod) return [i, 4]; return mod === 'bridge' ? [0, 2] : null; })(); if (!at) return 'no ' + mod;
      const rot = w.turnOf(mod, ...at), c = Math.cos(rot), s = Math.sin(rot), W = p => [at[0] * 24 + p[0] * c + p[1] * s, at[1] * 24 - p[0] * s + p[1] * c], F = W(from), L = W([to[0], to[2]]), d = Math.hypot(L[0] - F[0], L[1] - F[1]);
      g.pipe.look.fade.w = 0; g.pipe.look.strain = 0; g.state = 'play'; g.player.place(F[0], F[1], Math.atan2(-(L[0] - F[0]), -(L[1] - F[1])), Math.atan2(to[1] - 1.64, d)); g.settle(); for (let i = 0; i < 40; i++) g.update(1 / 30, null); g.signs?.flush?.(); for (let i = 0; i < 14; i++) { g.update(1 / 60, null); g.render(1 / 60); }
      return { clear: +w.clearance(g.player.pos.x, g.player.pos.z).toFixed(2), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, people: g.travellers.list.length };
    }, [mod, from, to]);
    await page.screenshot({ path: path.join(opt.out, name + '.png'), timeout: 90000 }); say(name, JSON.stringify(info));
  }
} catch (e) { bad++; say('harness', e.message.slice(0, 600)); } finally { await browser.close(); srv.close(); } process.exit(bad ? 1 : 0);
