// Minimal static server for development and headless tests.  node tools/serve.mjs [port] [root]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const TYPES = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript', '.json':'application/json', '.css':'text/css', '.webp':'image/webp', '.png':'image/png', '.jpg':'image/jpeg', '.mp3':'audio/mpeg', '.woff2':'font/woff2', '.tpk':'application/octet-stream', '.txt':'text/plain' };
export function serve(port = 0, root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))) {
  const srv = http.createServer((q, r) => {
    let p = path.normalize(path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)));
    if (!p.startsWith(root)) { r.writeHead(403); return r.end(); }
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
    fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end('404'); } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(d); });
  });
  return new Promise(ok => srv.listen(port, '127.0.0.1', () => ok({ port: srv.address().port, close: () => srv.close() })));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) serve(+process.argv[2] || 8080, process.argv[3]).then(s => console.log(`http://127.0.0.1:${s.port}/`));
