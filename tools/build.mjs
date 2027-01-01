// node tools/build.mjs            both builds
//   dist/terminal-infinity.html   one file with everything inside: double-click it, no server, no network
//   dist/site/                    the same game as a small set of files for a web server
// --out dir: somewhere else than dist. --standins: use test/standins for source files that do not exist yet.
import { build } from 'esbuild'; import { readFile, writeFile, mkdir, rm, cp, readdir } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import path from 'node:path';
const root = path.dirname(path.dirname(new URL(import.meta.url).pathname)), at = (...p) => path.join(root, ...p), kb = n => (n / 1024).toFixed(0) + ' KB';
const walk = async (d, base = d) => (await Promise.all((await readdir(d, { withFileTypes: true })).map(e => e.isDirectory() ? walk(path.join(d, e.name), base) : path.relative(base, path.join(d, e.name))))).flat();
const files = (await walk(at('assets'))).filter(f => !/LICENSE|\.md$|\.txt$/i.test(f)).sort(), html = await readFile(at('index.html'), 'utf8');
const arg = process.argv.slice(2), standins = { name: 'standins', setup(b) {
  b.onResolve({ filter: /^\.\.?\// }, a => { const p = path.resolve(a.resolveDir, a.path); if (existsSync(p)) return null; const s = at('test/standins', p.endsWith('rooms/index.js') ? 'rooms.js' : path.basename(p)); return existsSync(s) ? { path: s } : null; });
  b.onResolve({ filter: /^\/(test|src)\// }, a => ({ path: at(a.path) }));
} };
const bundle = async minify => (await build({ entryPoints: [at('src/main.js')], bundle: true, format: 'esm', target: 'es2022', minify, legalComments: 'inline', write: false, plugins: arg.includes('--standins') ? [standins] : [], logLevel: 'warning', charset: 'utf8' })).outputFiles[0].text;
const strip = s => s.replace(/<script type="importmap">.*?<\/script>\n?/s, ''), tag = /<script type="module" src="\/src\/main\.js"><\/script>/, safe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
if (!tag.test(html)) throw new Error('index.html has no entry script'); const read = f => readFile(at('assets', f)), out = arg.includes('--out') ? path.resolve(arg[arg.indexOf('--out') + 1]) : at('dist'), site = path.join(out, 'site');
await rm(out, { recursive: true, force: true }); await mkdir(site, { recursive: true }); const notice = (await Promise.all(['CREDITS.md', 'assets/fonts/LICENSE-Inter.txt', 'assets/fonts/LICENSE-B612.txt', 'assets/voice/LICENSE-Kokoro.txt'].map(f => readFile(at(f), 'utf8')))).join('\n\n' + '='.repeat(80) + '\n\n');

// ---- one file
const all = []; let raw = 0; for (const f of files) { const b = await read(f); raw += b.length; all.push(`${JSON.stringify(f)}:"${b.toString('base64')}"`); }
const code = safe(await bundle(true)), one = strip(html).replace(tag, () => `<script>globalThis.__ASSETS={${all.join(',\n')}}</script>\n<script type="module">${code}</script>`);
await writeFile(path.join(out, 'terminal-infinity.html'), `${one.trimEnd()}\n<!--\n${notice.replace(/--/g, '- -')}\n-->\n`);

// ---- a site: pictures, voices and fonts as they are; geometry and animation as JSON
const packs = {}, group = f => f.startsWith('mod/') ? 'data/rooms.json' : f.startsWith('humans/') ? 'data/people.json' : 'data/things.json', records = {}; let n = 0;
for (const f of files) { if (f.endsWith('.tpk')) { const g = group(f); packs[f] = g; (records[g] ??= []).push(JSON.stringify({ path: f, data: (await read(f)).toString('base64') })); } else { await mkdir(path.dirname(path.join(site, 'assets', f)), { recursive: true }); await cp(at('assets', f), path.join(site, 'assets', f)); n++; } }
await mkdir(path.join(site, 'data'), { recursive: true }); for (const [g, r] of Object.entries(records)) { await writeFile(path.join(site, g), `[\n${r.join(',\n')}\n]\n`); n++; }
await writeFile(path.join(site, 'app.js'), await bundle(false)); await writeFile(path.join(site, 'index.html'), strip(html).replace(tag, `<script>globalThis.__PACKS = ${JSON.stringify(packs)};</script>\n<script type="module" src="app.js"></script>`)); if (notice) await writeFile(path.join(site, 'credits.txt'), notice);
console.log(`${files.length} assets, ${kb(raw)}; one file: ${kb(Buffer.byteLength(one))}; site: ${n + 3} files`);
