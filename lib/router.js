// All /api/<op> routes. Shared by the Vercel function (api/[op].js) and the local dev server.
import { net, NETS, RPC_ALLOWED, rawRpc, rpc, isAddr, isSig, rpcUrl } from './chain.js';
import { analyzeTx, analyzeSig, evaluate } from './analyze.js';
import { chat, aiReady, cleanMessages } from './ai.js';

const ok = (body) => ({ status: 200, body: { ok: true, ...body } });
const fail = (status, code, message) => ({ status, body: { ok: false, error: { code, message } } });

// Per-IP sliding window (per serverless instance; good enough to stop casual abuse).
const hits = new Map();
function limited(ip, bucket, perMin) {
  const k = `${bucket}:${ip}`, now = Date.now();
  const arr = (hits.get(k) || []).filter((t) => now - t < 60000);
  arr.push(now); hits.set(k, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > perMin;
}

function knownList(x) { return Array.isArray(x) ? x.filter(isAddr).slice(0, 200) : []; }

export async function handle(op, q, env, ip, ctx = {}) {
  const body = ctx.body && typeof ctx.body === 'object' ? ctx.body : {};
  const n = net(q.net || body.net);
  const perMin = Number(env.RATE_LIMIT_PER_MIN || 120);
  if (limited(ip, 'all', perMin)) return fail(429, 'RATE', 'Too many requests. Try again in a minute.');

  try {
    switch (op) {
      case 'status':
        return ok({
          ai: aiReady(env),
          networks: Object.values(NETS).map((x) => ({ key: x.key, name: x.name, cluster: x.cluster, customRpc: rpcUrl(x, env) !== x.rpc })),
        });

      // JSON-RPC passthrough for the in-browser wallet (read methods + broadcasting signed txs).
      case 'rpc': {
        if (ctx.method !== 'POST') return fail(405, 'METHOD', 'POST only.');
        const reqs = Array.isArray(ctx.body) ? ctx.body : [ctx.body];
        if (!reqs.length || reqs.length > 20) return fail(400, 'BATCH', 'Invalid JSON-RPC batch.');
        for (const r of reqs) {
          if (!r || typeof r.method !== 'string' || !RPC_ALLOWED.has(r.method)) {
            return { status: 200, body: { jsonrpc: '2.0', id: r && r.id, error: { code: -32601, message: `Method not allowed: ${r && r.method}` } } };
          }
        }
        const j = await rawRpc(n, env, Array.isArray(ctx.body) ? reqs : reqs[0]);
        return { status: 200, body: j };
      }

      case 'analyze': {
        if (ctx.method !== 'POST') return fail(405, 'METHOD', 'POST only.');
        const known = knownList(body.known);
        if (body.signature) {
          if (!isSig(body.signature)) return fail(400, 'SIG', 'Invalid transaction signature.');
          const r = await analyzeSig(n, env, body.signature, known);
          return r ? ok({ result: r }) : fail(404, 'NOT_FOUND', `Transaction not found on ${n.name}.`);
        }
        if (typeof body.tx !== 'string' || body.tx.length > 3000) return fail(400, 'TX', 'Paste a base64 transaction.');
        if (body.user && !isAddr(body.user)) return fail(400, 'ADDR', 'Invalid wallet address.');
        let r;
        try { r = await analyzeTx(n, env, body.tx.trim(), body.user, known); }
        catch (e) { if (e && e.code == null && !/RPC/.test(e.message)) return fail(400, 'TX', 'This is not a valid Solana transaction (base64 expected).'); throw e; }
        return ok({ result: r });
      }

      // Pure rule engine on facts supplied by the client (used by the demo: no chain access).
      case 'evaluate': {
        if (ctx.method !== 'POST') return fail(405, 'METHOD', 'POST only.');
        const f = body.facts && typeof body.facts === 'object' ? body.facts : {};
        const str = (x) => (typeof x === 'string' ? x.slice(0, 200) : null);
        const num = (x) => (/^\d{1,30}$/.test(String(x ?? '')) ? String(x) : null);
        const ix = (Array.isArray(f.ix) ? f.ix : []).slice(0, 64).map((x) => {
          const o = {}; if (!x || typeof x !== 'object') return o;
          for (const k of ['program', 'type', 'from', 'to', 'account', 'owner', 'source', 'dest', 'delegate', 'kind', 'newAuthority', 'current', 'mint']) if (str(x[k])) o[k] = str(x[k]);
          for (const k of ['lamports', 'amount']) if (num(x[k])) o[k] = num(x[k]);
          if (Number.isInteger(x.decimals)) o.decimals = x.decimals;
          return o;
        });
        const r = evaluate({
          user: str(f.user), payer: str(f.payer), ix, unknownPrograms: (Array.isArray(f.unknownPrograms) ? f.unknownPrograms : []).filter(isAddr).slice(0, 8),
          lookups: f.lookups === true, balance: num(f.balance),
          sim: f.sim && typeof f.sim.ok === 'boolean' ? { ok: f.sim.ok, err: str(f.sim.err), post: num(f.sim.post) } : null,
          known: knownList(f.known),
        });
        return ok({ result: r });
      }

      case 'account': {
        if (!isAddr(q.address)) return fail(400, 'ADDR', 'Invalid address.');
        const [bal, sigs] = await Promise.all([
          rpc(n, env, 'getBalance', [q.address, { commitment: 'confirmed' }]),
          rpc(n, env, 'getSignaturesForAddress', [q.address, { limit: 15 }]).catch(() => null),
        ]);
        const txs = Array.isArray(sigs) ? sigs.map((t) => ({ signature: t.signature, time: t.blockTime ? t.blockTime * 1000 : null, ok: !t.err, memo: t.memo || null })) : null;
        return ok({ balance: String(bal && bal.value != null ? bal.value : 0), txs });
      }

      case 'chat': {
        if (ctx.method !== 'POST') return fail(405, 'METHOD', 'POST only.');
        if (limited(ip, 'chat', Number(env.CHAT_LIMIT_PER_MIN || 12))) return fail(429, 'RATE', 'Astra Core is catching its breath. Try again in a minute.');
        if (!aiReady(env)) return fail(503, 'NO_AI', 'Astra Core is not configured on this server yet (GROQ_API_KEY).');
        const messages = cleanMessages(body.messages);
        if (!messages.length || messages[messages.length - 1].role !== 'user') return fail(400, 'MESSAGES', 'Empty message.');
        const r = await chat(env, messages, body.context);
        return r.ok ? ok({ text: r.text }) : fail(502, 'AI', `Astra Core is unavailable (${r.message}).`);
      }

      default:
        return fail(404, 'OP', 'Unknown route.');
    }
  } catch (e) {
    const msg = e && e.name === 'AbortError' ? `${n.name} is not responding (timed out).` : `${n.name} network error: ${(e && e.message) || e}`;
    return fail(502, 'UPSTREAM', msg);
  }
}
