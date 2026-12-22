// Les routes /api/<op>. Utilisé par la fonction Vercel (api/[op].js) et par le serveur local.
import { aiReady, clean, open, DEFAULT_MODEL } from './chat.js';

const fail = (status, code, message) => ({ status, body: { ok: false, error: { code, message } } });

// Limite par IP sur une minute glissante (par instance : suffit contre l'abus ordinaire).
const hits = new Map();
function limited(ip, perMin) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > perMin;
}
export const _reset = () => hits.clear();

// Renvoie { status, body } (JSON) ou { status: 200, stream } (texte en flux).
export async function handle(op, env, ip, ctx = {}) {
  if (op === 'status') return { status: 200, body: { ok: true, ai: aiReady(env), model: env.GROQ_MODEL || DEFAULT_MODEL } };
  if (op !== 'chat') return fail(404, 'OP', 'Route inconnue.');
  if (ctx.method !== 'POST') return fail(405, 'METHOD', 'POST uniquement.');
  if (limited(ip, Number(env.CHAT_LIMIT_PER_MIN || 12))) return fail(429, 'RATE', 'Trop de messages d’un coup. Réessaie dans une minute.');
  if (!aiReady(env)) return fail(503, 'NO_AI', 'La bande n’est pas encore branchée : il manque la clé GROQ_API_KEY sur le serveur.');
  const input = clean(ctx.body);
  if (!input.who.length) return fail(400, 'WHO', 'Aucun personnage dans ce salon.');
  if (!input.msgs.length || input.msgs.at(-1).w !== 'me') return fail(400, 'MESSAGES', 'Message vide.');
  const r = await open(env, input, ctx.signal, ctx.fetch);
  if (!r.ok) {
    console.error('groq', r.status, r.message);
    return r.status === 429
      ? fail(429, 'BUSY', 'La bande est débordée. Réessaie dans un instant.')
      : fail(502, 'AI', 'La bande n’a pas pu répondre. Réessaie dans un instant.');
  }
  return { status: 200, stream: r.stream };
}
