// node tools/build.mjs            both builds
//   dist/terminal-infinity.html   one file with everything inside: double-click it, no server, no network
//   dist/site/                    the same game as a small set of files for a web server
import { build } from 'esbuild'; import { readFile, writeFile, mkdir, rm, cp, readdir } from 'node:fs/promises'; import path from 'node:path';
const root = path.dirname(path.dirname(new URL(import.meta.url).pathname)), at = (...p) => path.join(root, ...p), kb = n => (n / 1024).toFixed(0) + ' KB';
const walk = async (d, base = d) => (await Promise.all((await readdir(d, { withFileTypes: true })).map(e => e.isDirectory() ? walk(path.join(d, e.name), base) : path.relative(base, path.join(d, e.name))))).flat();
const files = (await walk(at('assets'))).filter(f => !/LICENSE|\.md$|\.txt$/i.test(f)).sort(), html = await readFile(at('index.html'), 'utf8');
const bundle = async minify => (await build({ entryPoints: [at('src/main.js')], bundle: true, format: 'esm', target: 'es2022', minify, legalComments: 'inline', write: false, logLevel: 'warning', charset: 'utf8' })).outputFiles[0].text;
const strip = s => s.replace(/<script type="importmap">.*?<\/script>\n?/s, ''), tag = /<script type="module" src="\/src\/main\.js"><\/script>/, safe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
if (!tag.test(html)) throw new Error('index.html has no entry script'); const read = f => readFile(at('assets', f)), out = at('dist'), site = at('dist/site');
await rm(out, { recursive: true, force: true }); await mkdir(site, { recursive: true }); const notice = await readFile(at('CREDITS.md'), 'utf8').catch(() => '');

// ---- one file
const all = []; let raw = 0; for (const f of files) { const b = await read(f); raw += b.length; all.push(`${JSON.stringify(f)}:"${b.toString('base64')}"`); }
const code = safe(await bundle(true)), one = strip(html).replace(tag, () => `<script>globalThis.__ASSETS={${all.join(',\n')}}</script>\n<script type="module">${code}</script>`);
await writeFile(path.join(out, 'terminal-infinity.html'), one);

// ---- a site: pictures, voices and fonts as they are; geometry and animation as JSON
const packs = {}, group = f => f.startsWith('mod/') ? 'data/rooms.json' : f.startsWith('humans/') ? 'data/people.json' : 'data/things.json', records = {}; let n = 0;
for (const f of files) { if (f.endsWith('.tpk')) { const g = group(f); packs[f] = g; (records[g] ??= []).push(JSON.stringify({ path: f, data: (await read(f)).toString('base64') })); } else { await mkdir(path.dirname(path.join(site, 'assets', f)), { recursive: true }); await cp(at('assets', f), path.join(site, 'assets', f)); n++; } }
await mkdir(path.join(site, 'data'), { recursive: true }); for (const [g, r] of Object.entries(records)) { await writeFile(path.join(site, g), `[\n${r.join(',\n')}\n]\n`); n++; }
await writeFile(path.join(site, 'app.js'), await bundle(false)); await writeFile(path.join(site, 'index.html'), strip(html).replace(tag, `<script>globalThis.__PACKS = ${JSON.stringify(packs)};</script>\n<script type="module" src="app.js"></script>`)); if (notice) await writeFile(path.join(site, 'credits.txt'), notice);
console.log(`${files.length} assets, ${kb(raw)}; one file: ${kb(Buffer.byteLength(one))}; site: ${n + 3} files`);
