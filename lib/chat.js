// Le serveur du chat. La clé d'API reste ici : elle n'arrive jamais dans le navigateur.
// Fournisseur : Groq (API compatible OpenAI, réponse en flux). Variables : GROQ_API_KEY, GROQ_MODEL (optionnel).
import { WHO, W, buildPrompt } from '../astra/js/crew.js';

export const DEFAULT_MODEL = 'openai/gpt-oss-120b';
// Les limites de Groq valent pour tout le compte et sont comptées modèle par modèle :
// quand le premier est saturé, on passe au petit frère. Sans effet si GROQ_MODEL est défini.
export const BACKUP_MODEL = 'openai/gpt-oss-20b';
// Vitesse choisie par la personne. Plus c'est rapide, moins le modèle réfléchit, moins ça coûte de tokens.
export const SPEED = { low: ['high', 4000], medium: ['medium', 2000], high: ['low', 1000] };
export const aiReady = (env) => !!(env && env.GROQ_API_KEY);

// Ne garde de la requête que ce qui est attendu : personnages connus, textes bornés.
export function clean(body) {
  const b = body && typeof body === 'object' ? body : {};
  const who = [...new Set((Array.isArray(b.who) ? b.who : []).filter((i) => typeof i === 'string' && W[i]))].slice(0, WHO.length);
  const msgs = (Array.isArray(b.messages) ? b.messages : [])
    .filter((m) => m && typeof m.t === 'string' && m.t.trim() && (m.w === 'me' || W[m.w]))
    .slice(-24)
    .map((m) => ({ w: m.w, t: m.t.slice(0, 4000) }));
  const name = String((b.room && b.room.name) ?? '').replace(/[\r\n"]+/g, ' ').trim().slice(0, 40) || 'channel';
  const dm = !!(b.room && b.room.dm === true) && who.length === 1;
  // auto : personne n'a écrit, la bande discute toute seule (jamais en message privé)
  return { room: { name, dm }, who, msgs, auto: b.auto === true && !dm, launch: b.launch === true && !dm, story: b.story === true && !dm, speed: Object.hasOwn(SPEED, String(b.speed)) ? b.speed : 'medium' };
}

// Ouvre la réponse chez Groq. Renvoie { ok: false, status, message } ou { ok: true, stream }
// où stream produit le texte morceau par morceau.
export async function open(env, input, signal, fetchImpl = fetch) {
  const r = await ask(env, input, signal, fetchImpl, env.GROQ_MODEL || DEFAULT_MODEL);
  return !r.ok && r.status === 429 && !env.GROQ_MODEL ? ask(env, input, signal, fetchImpl, BACKUP_MODEL) : r;
}
async function ask(env, input, signal, fetchImpl, model) {
  const p = buildPrompt(input.room, input.who, input.msgs, { auto: input.auto, launch: input.launch, story: input.story, speed: input.speed });
  const [effort, max] = input.auto ? ['low', 1000] : SPEED[input.speed] || SPEED.medium;
  const payload = {
    model, stream: true, stream_options: { include_usage: true }, temperature: input.auto ? 0.9 : 0.6,
    // Le budget couvre aussi la réflexion du modèle : trop court, la réponse arrive vide.
    max_completion_tokens: max,
    messages: [{ role: 'system', content: p.system }, { role: 'user', content: p.user }],
  };
  // Les personnages réfléchissent avant de répondre ; moins quand ils bavardent entre eux.
  if (/gpt-oss/.test(model)) payload.reasoning_effort = effort;
  let r;
  try {
    r = await fetchImpl(`${env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1'}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.GROQ_API_KEY}` },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (e) {
    return { ok: false, status: 504, message: e && e.name === 'AbortError' ? 'timed out' : 'provider unreachable' };
  }
  if (!r.ok || !r.body) {
    const j = await r.json().catch(() => null);
    return { ok: false, status: r.status, message: String((j && j.error && (j.error.message || j.error)) || `HTTP ${r.status}`).slice(0, 300) };
  }
  // use.tokens : le compte exact donné par Groq à la fin ; à défaut (réponse coupée), une estimation.
  const use = { tokens: 0, guess: Math.ceil((p.system.length + p.user.length) / 4) };
  async function* stream() {
    const dec = new TextDecoder();
    let buf = '';
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const d = line.slice(5).trim();
        if (d === '[DONE]') return;
        let j; try { j = JSON.parse(d); } catch { continue; }
        const n = (j.usage || j.x_groq?.usage)?.total_tokens; if (n > 0) use.tokens = n;
        const t = j.choices?.[0]?.delta?.content; if (t) { use.guess += t.length / 4; yield t; }
      }
    }
  }
  return { ok: true, stream: stream(), use };
}
