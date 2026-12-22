import test from 'node:test';
import assert from 'node:assert/strict';
import { WHO, buildPrompt, parse, coin } from '../astra/js/crew.js';
import { clean, open } from '../lib/chat.js';
import { handle, _reset } from '../lib/router.js';

const sse = (parts) => new Response(new ReadableStream({ start(c) {
  const e = new TextEncoder();
  for (const p of parts) c.enqueue(e.encode(p));
  c.close();
} }), { status: 200 });
const delta = (t, extra = {}) => `data: ${JSON.stringify({ choices: [{ delta: { content: t, ...extra } }] })}\n\n`;
const read = async (s) => { let o = ''; for await (const t of s) o += t; return o; };
const env = { GROQ_API_KEY: 'k' };
const body = { room: { name: 'ideas' }, who: ['zest', 'abel'], messages: [{ w: 'me', t: 'Any idea?' }] };

test('la bande : neuf personnages, ids uniques', () => {
  assert.equal(WHO.length, 9);
  assert.equal(new Set(WHO.map((w) => w.id)).size, 9);
});

test('parse : découpe par [[Nom]] et ignore un marqueur en cours d’écriture', () => {
  assert.deepEqual(parse('[[Zest]]\nUn quiz.\n\n[[abel]]\nMoins cher.', ['zest', 'abel']), [{ w: 'zest', t: 'Un quiz.' }, { w: 'abel', t: 'Moins cher.' }]);
  assert.deepEqual(parse('[[Zest]]\nUn quiz.\n[[Ab', ['zest', 'abel']), [{ w: 'zest', t: 'Un quiz.' }]);
  assert.deepEqual(parse('Sans marqueur', ['abel']), [{ w: 'abel', t: 'Sans marqueur' }]);
  assert.deepEqual(parse('[[Inconnu]] salut', ['zest']), [{ w: 'zest', t: 'salut' }]);
});

test('buildPrompt : @Nom force qui répond, un message privé n’a qu’une voix', () => {
  const a = buildPrompt({ name: 'ideas' }, ['zest', 'abel'], [{ w: 'me', t: '@abel how many?' }]);
  assert.deepEqual(a.call, ['abel']);
  assert.match(a.system, /Reply only as: Abel\./);
  assert.match(buildPrompt({ name: 'Coco', dm: true }, ['coco'], [{ w: 'me', t: 'hi' }]).system, /Only Coco replies\./);
});

test('clean : ne garde que les personnages connus et borne les textes', () => {
  const c = clean({ room: { name: 'a\nb'.padEnd(80, 'x'), dm: true }, who: ['zest', 'zest', 'pirate', 7], messages: [{ w: 'pirate', t: 'x' }, { w: 'me', t: 'y'.repeat(9000) }, { w: 'me', t: '  ' }] });
  assert.deepEqual(c.who, ['zest']);
  assert.equal(c.room.dm, true);
  assert.ok(c.room.name.length <= 40 && !c.room.name.includes('\n'));
  assert.equal(c.msgs.length, 1);
  assert.equal(c.msgs[0].t.length, 4000);
  assert.equal(c.auto, false);
  assert.deepEqual(clean(null), { room: { name: 'channel', dm: false }, who: [], msgs: [], auto: false });
  assert.equal(clean({ auto: true, who: ['zest', 'abel'] }).auto, true);
  assert.equal(clean({ auto: true, who: ['zest'], room: { dm: true } }).auto, false);
});

test('open : lit le flux, même coupé au milieu d’une ligne, et ignore le raisonnement', async () => {
  let sent;
  const whole = delta('[[Zest]]\n') + delta('', { reasoning: 'je réfléchis' }) + delta('Un quiz.') + 'data: [DONE]\n\n';
  const f = async (url, o) => { sent = { url, body: JSON.parse(o.body), auth: o.headers.authorization }; return sse([whole.slice(0, 37), whole.slice(37, 90), whole.slice(90)]); };
  const r = await open(env, clean(body), undefined, f);
  assert.equal(await read(r.stream), '[[Zest]]\nUn quiz.');
  assert.equal(sent.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(sent.auth, 'Bearer k');
  assert.equal(sent.body.model, 'openai/gpt-oss-120b');
  assert.equal(sent.body.reasoning_effort, 'medium');
  assert.equal(sent.body.stream, true);
  assert.match(sent.body.messages[0].content, /Zest[\s\S]*Abel/);
  assert.match(sent.body.messages[1].content, /The person: Any idea\?/);
});

test('open : un autre modèle ne reçoit pas reasoning_effort ; une erreur du fournisseur est rapportée', async () => {
  let sent;
  await open({ ...env, GROQ_MODEL: 'autre/modele' }, clean(body), undefined, async (u, o) => { sent = JSON.parse(o.body); return sse([]); });
  assert.equal(sent.model, 'autre/modele');
  assert.equal('reasoning_effort' in sent, false);
  const r = await open(env, clean(body), undefined, async () => new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401 }));
  assert.deepEqual(r, { ok: false, status: 401, message: 'bad key' });
});

test('routes : statut, refus, flux et limite par IP', async () => {
  _reset();
  const ok = async () => sse([delta('[[Abel]]\nDeux.'), 'data: [DONE]\n\n']);
  assert.deepEqual((await handle('status', {}, 'a')).body, { ok: true, ai: false, model: 'openai/gpt-oss-120b' });
  assert.equal((await handle('nope', env, 'a')).status, 404);
  assert.equal((await handle('chat', env, 'a', { method: 'GET' })).status, 405);
  assert.equal((await handle('chat', {}, 'a', { method: 'POST', body })).status, 503);
  assert.equal((await handle('chat', env, 'a', { method: 'POST', body: { ...body, who: ['pirate'] } })).status, 400);
  assert.equal((await handle('chat', env, 'a', { method: 'POST', body: { ...body, messages: [{ w: 'abel', t: 'x' }] } })).status, 400);
  const good = await handle('chat', env, 'b', { method: 'POST', body, fetch: ok });
  assert.equal(await read(good.stream), '[[Abel]]\nDeux.');
  const down = await handle('chat', env, 'b', { method: 'POST', body, fetch: async () => new Response('{}', { status: 500 }) });
  assert.equal(down.status, 502);
  assert.doesNotMatch(JSON.stringify(down.body), /500|groq/i);
  _reset();
  let last;
  for (let i = 0; i < 4; i++) last = await handle('chat', { ...env, CHAT_LIMIT_PER_MIN: '3' }, 'c', { method: 'POST', body, fetch: ok });
  assert.equal(last.status, 429);
});

test('la bande parle toute seule : accepté sans message, consignes dédiées', async () => {
  _reset();
  let sent;
  const f = async (u, o) => { sent = JSON.parse(o.body); return sse([delta('[[Zest]]\nHey Abel.'), 'data: [DONE]\n\n']); };
  const r = await handle('chat', env, 'd', { method: 'POST', body: { room: { name: 'ideas' }, who: ['zest', 'abel'], messages: [], auto: true }, fetch: f });
  assert.equal(await read(r.stream), '[[Zest]]\nHey Abel.');
  assert.match(sent.messages[0].content, /Nobody is writing right now\. Two of the characters/);
  assert.equal(sent.reasoning_effort, 'low');
  assert.match(sent.messages[1].content, /\(nothing yet\)/);
  assert.match(buildPrompt({ name: 'x' }, ['coco'], [], { auto: true }).system, /Coco thinks out loud/);
});

test('le coin : réglages vérifiés, et les consignes n’inventent rien', () => {
  assert.deepEqual(coin({}), { ca: '', ticker: '', chain: '', buyUrl: '', buyLabel: '' });
  const c = coin({ ca: ' 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU ', ticker: '$astra', chain: 'Solana', buyUrl: 'https://example.com/astra', buyLabel: '' });
  assert.deepEqual(c, { ca: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', ticker: 'ASTRA', chain: 'Solana', buyUrl: 'https://example.com/astra', buyLabel: 'Get the coin' });
  assert.equal(coin({ ca: '<script>', buyUrl: 'javascript:alert(1)', ticker: 'a b' }).ca + coin({ buyUrl: 'javascript:alert(1)' }).buyUrl + coin({ ticker: 'a b' }).ticker, '');
  const none = buildPrompt({ name: 'astra' }, ['abel'], [{ w: 'me', t: 'price?' }], { config: {} }).system;
  assert.match(none, /Contract address: not announced yet\./);
  assert.match(none, /never give financial advice or price predictions/);
  const set = buildPrompt({ name: 'astra' }, ['abel'], [{ w: 'me', t: 'ca?' }], { config: { ca: c.ca, ticker: 'astra', chain: 'Solana' } }).system;
  assert.match(set, /ticker \$ASTRA\) on Solana\. Contract address: 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU\./);
});
