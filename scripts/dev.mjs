// Serveur local : sert astra/ et les routes /api/<op>, en lisant les clés dans .env.
// Usage : npm run dev   →   http://localhost:3000
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from '../lib/router.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(root, 'astra');
if (existsSync(path.join(root, '.env'))) {
  for (const line of readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.txt': 'text/plain' };
const port = Number(process.env.PORT || 3000);

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    let body;
    if (req.method === 'POST') { const chunks = []; for await (const c of req) chunks.push(c); try { body = JSON.parse(Buffer.concat(chunks).toString() || 'null'); } catch { body = null; } }
    const ctl = new AbortController();
    res.on('close', () => { if (!res.writableEnded) ctl.abort(); });
    const out = await handle(url.pathname.slice(5), process.env, req.socket.remoteAddress || 'local', { method: req.method, body, signal: ctl.signal, visitor: String(req.headers['x-visitor'] || '') });
    if (!out.stream) { res.writeHead(out.status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(out.body)); return; }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    try { for await (const t of out.stream) res.write(t); } catch { /* flux coupé */ }
    res.end();
    return;
  }
  let p = path.normalize(path.join(site, decodeURIComponent(url.pathname)));
  if (!p.startsWith(site)) { res.writeHead(403); res.end(); return; }
  let status = 200;
  try { if ((await stat(p)).isDirectory()) p = path.join(p, 'index.html'); }
  catch { if (existsSync(p + '.html')) p += '.html'; else { p = path.join(site, '404.html'); status = 404; } }
  try {
    const body = await readFile(p);
    res.writeHead(status, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('Introuvable'); }
}).listen(port, () => console.log(`Astra → http://localhost:${port}`));
