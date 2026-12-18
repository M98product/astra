// Vercel serverless function: every /api/<op> request lands here.
import { handle } from '../lib/router.js';

export default async function handler(req, res) {
  const { op, ...query } = req.query || {};
  if (req.method !== 'GET' && req.method !== 'POST') { res.status(405).json({ ok: false, error: { code: 'METHOD', message: 'GET ou POST uniquement.' } }); return; }
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  const out = await handle(String(op || ''), query, process.env, ip, { method: req.method, headers: req.headers || {}, body });
  res.setHeader('Cache-Control', 'no-store');
  res.status(out.status).json(out.body);
}
