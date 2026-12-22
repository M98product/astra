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
  if (op !== 'chat') return fail(404, 'OP', 'Unknown route.');
  if (ctx.method !== 'POST') return fail(405, 'METHOD', 'POST only.');
  if (limited(ip, Number(env.CHAT_LIMIT_PER_MIN || 12))) return fail(429, 'RATE', 'Too many messages at once. Try again in a minute.');
  if (!aiReady(env)) return fail(503, 'NO_AI', 'The crew isn’t plugged in yet: the server is missing its GROQ_API_KEY.');
  const input = clean(ctx.body);
  if (!input.who.length) return fail(400, 'WHO', 'Nobody is in this channel.');
  if (!input.auto && (!input.msgs.length || input.msgs.at(-1).w !== 'me')) return fail(400, 'MESSAGES', 'Empty message.');
  const r = await open(env, input, ctx.signal, ctx.fetch);
  if (!r.ok) {
    console.error('groq', r.status, r.message);
    return r.status === 429
      ? fail(429, 'BUSY', 'The crew is swamped. Try again in a moment.')
      : fail(502, 'AI', 'The crew couldn’t answer. Try again in a moment.');
  }
  return { status: 200, stream: r.stream };
}
