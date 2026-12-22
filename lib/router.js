// Les routes /api/<op>. Utilisé par la fonction Vercel (api/[op].js) et par le serveur local.
import { aiReady, clean, open, DEFAULT_MODEL } from './chat.js';

const fail = (status, code, message) => ({ status, body: { ok: false, error: { code, message } } });

// Limite sur une minute glissante, par visiteur puis par IP (par instance : suffit contre l'abus ordinaire).
const hits = new Map();
function limited(ip, perMin) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > perMin;
}

// Budget de tokens par jour et par visiteur, remis à zéro à minuit UTC. Gardé en mémoire, par instance :
// c'est un frein, pas un coffre-fort. Le vrai plafond de dépense se règle dans la console Groq.
// Un visiteur = un identifiant aléatoire créé par son navigateur. Deux personnes sur le même wifi ont donc
// chacune leur budget. L'IP garde un plafond bien plus haut, contre ceux qui effaceraient leur navigateur en boucle.
export const DAY_TOKENS = 30000;
export const PER_IP = 10;
const spent = new Map();
let day = '';
const cap = (env) => { const n = Number(env.TOKENS_PER_DAY); return n > 0 ? n : DAY_TOKENS; };
function used(ip) {
  const d = new Date().toISOString().slice(0, 10);
  if (d !== day) { day = d; spent.clear(); }
  return spent.get(ip) || 0;
}
export const _reset = () => { hits.clear(); spent.clear(); };

// Le texte, puis un séparateur (\u001e) et le compteur de tokens en JSON.
async function* metered(r, who, ip, limit) {
  try { yield* r.stream; }
  finally { const n = Math.ceil(r.use.tokens || r.use.guess); for (const k of new Set([who, ip])) spent.set(k, used(k) + n); }
  yield '\u001e' + JSON.stringify({ used: used(who), limit });
}

// Renvoie { status, body } (JSON) ou { status: 200, stream } (texte en flux).
export async function handle(op, env, ip, ctx = {}) {
  const who = /^[a-f0-9]{32}$/.test(ctx.visitor || '') ? 'v:' + ctx.visitor : ip;
  if (op === 'status') return { status: 200, body: { ok: true, ai: aiReady(env), model: env.GROQ_MODEL || DEFAULT_MODEL, tokens: { used: used(who), limit: cap(env) } } };
  if (op !== 'chat') return fail(404, 'OP', 'Unknown route.');
  if (ctx.method !== 'POST') return fail(405, 'METHOD', 'POST only.');
  const perMin = Number(env.CHAT_LIMIT_PER_MIN || 12);
  if (limited(who, perMin) || (who !== ip && limited(ip, perMin * PER_IP))) return fail(429, 'RATE', 'Too many messages at once. Try again in a minute.');
  if (!aiReady(env)) return fail(503, 'NO_AI', 'The crew isn’t plugged in yet: the server is missing its GROQ_API_KEY.');
  const input = clean(ctx.body);
  if (!input.who.length) return fail(400, 'WHO', 'Nobody is in this channel.');
  if (!input.auto && (!input.msgs.length || input.msgs.at(-1).w !== 'me')) return fail(400, 'MESSAGES', 'Empty message.');
  // Les bavardages automatiques s'arrêtent à 60 % : le reste est gardé pour les vraies questions.
  if (who !== ip && used(ip) >= cap(env) * PER_IP) return fail(429, 'NETWORK', 'This internet connection has used a lot of tokens today. Try again tomorrow, or from another network.');
  if (used(who) >= cap(env) * (input.auto ? 0.6 : 1)) return fail(429, 'TOKENS', 'You’ve used all your tokens for today.');
  const r = await open(env, input, ctx.signal, ctx.fetch);
  if (!r.ok) {
    console.error('groq', r.status, r.message);
    return r.status === 429
      ? fail(429, 'BUSY', 'The crew is talking to a lot of people right now. This isn’t your own limit: try again in a minute.')
      : fail(502, 'AI', 'The crew couldn’t answer. Try again in a moment.');
  }
  return { status: 200, stream: metered(r, who, ip, cap(env)) };
}
