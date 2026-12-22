// Fonction Vercel : toutes les requêtes /api/<op> arrivent ici.
import { handle } from '../lib/router.js';

export default async function handler(req, res) {
  const op = String((req.query && req.query.op) || '');
  if (req.method !== 'GET' && req.method !== 'POST') { res.status(405).json({ ok: false, error: { code: 'METHOD', message: 'GET or POST only.' } }); return; }
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  // Si la personne ferme la page ou appuie sur Stop, on arrête aussi la requête au fournisseur.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 55000);
  res.on('close', () => { if (!res.writableEnded) ctl.abort(); });
  try {
    const out = await handle(op, process.env, ip, { method: req.method, body, signal: ctl.signal, visitor: String(req.headers['x-visitor'] || '') });
    res.setHeader('Cache-Control', 'no-store, no-transform');
    if (!out.stream) { res.status(out.status).json(out.body); return; }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('X-Accel-Buffering', 'no');
    try { for await (const t of out.stream) res.write(t); } catch { /* flux coupé : on rend ce qui est déjà parti */ }
    res.end();
  } finally { clearTimeout(timer); }
}
