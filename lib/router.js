// All /api/<op> routes. Shared by the Vercel function (api/[op].js) and the local dev server.
import { net, NETS, RPC_ALLOWED, rawRpc, rpc, scan, isAddr, isHash, big, rpcUrl } from './chain.js';
import { analyzeTx, analyzeHash, quantum, evaluate } from './analyze.js';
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
  if (limited(ip, 'all', perMin)) return fail(429, 'RATE', 'Trop de requêtes. Réessayez dans une minute.');

  try {
    switch (op) {
      case 'status':
        return ok({
          ai: aiReady(env),
          networks: Object.values(NETS).map((x) => ({ key: x.key, id: x.id, name: x.name, explorer: x.explorer, customRpc: rpcUrl(x, env) !== x.rpc })),
        });

      // JSON-RPC passthrough for the in-browser wallet (read methods + broadcasting signed txs).
      case 'rpc': {
        if (ctx.method !== 'POST') return fail(405, 'METHOD', 'POST uniquement.');
        const reqs = Array.isArray(ctx.body) ? ctx.body : [ctx.body];
        if (!reqs.length || reqs.length > 20) return fail(400, 'BATCH', 'Lot JSON-RPC invalide.');
        for (const r of reqs) {
          if (!r || typeof r.method !== 'string' || !RPC_ALLOWED.has(r.method)) {
            return { status: 200, body: { jsonrpc: '2.0', id: r && r.id, error: { code: -32601, message: `Méthode non autorisée : ${r && r.method}` } } };
          }
        }
        const j = await rawRpc(n, env, Array.isArray(ctx.body) ? reqs : reqs[0]);
        return { status: 200, body: j };
      }

      case 'analyze': {
        if (ctx.method !== 'POST') return fail(405, 'METHOD', 'POST uniquement.');
        const known = knownList(body.known);
        if (body.hash) {
          if (!isHash(body.hash)) return fail(400, 'HASH', 'Hash de transaction invalide.');
          const r = await analyzeHash(n, env, body.hash, known);
          return r ? ok({ result: r }) : fail(404, 'NOT_FOUND', `Transaction introuvable sur ${n.name}.`);
        }
        if (body.to && !isAddr(body.to)) return fail(400, 'ADDR', 'Adresse de destination invalide.');
        if (body.from && !isAddr(body.from)) return fail(400, 'ADDR', 'Adresse source invalide.');
        let value = 0n;
        try { value = BigInt(body.value || 0); } catch { return fail(400, 'VALUE', 'Montant invalide.'); }
        if (value < 0n) return fail(400, 'VALUE', 'Montant invalide.');
        const r = await analyzeTx(n, env, { from: body.from, to: body.to, value: value.toString(), data: body.data || '0x' }, known);
        return ok({ result: r });
      }

      // Pure rule engine on facts supplied by the client (used by the demo: no chain access).
      case 'evaluate': {
        if (ctx.method !== 'POST') return fail(405, 'METHOD', 'POST uniquement.');
        const f = body.facts && typeof body.facts === 'object' ? body.facts : {};
        const s = (x) => (typeof x === 'string' ? x.slice(0, 20000) : null);
        let value = '0';
        try { value = BigInt(f.value || 0).toString(); } catch { return fail(400, 'VALUE', 'Montant invalide.'); }
        const r = evaluate({
          from: s(f.from), to: s(f.to), value, data: s(f.data) || '0x', toCode: s(f.toCode), spenderCode: s(f.spenderCode),
          balance: /^\d+$/.test(String(f.balance || '')) ? String(f.balance) : null,
          sim: f.sim && typeof f.sim.ok === 'boolean' ? { ok: f.sim.ok, error: s(f.sim.error) } : null,
          toInfo: f.toInfo && typeof f.toInfo === 'object' ? { is_verified: f.toInfo.is_verified === true ? true : f.toInfo.is_verified === false ? false : undefined, is_scam: f.toInfo.is_scam === true } : null,
          known: knownList(f.known),
        });
        return ok({ result: r });
      }

      case 'quantum': {
        if (!isAddr(q.address)) return fail(400, 'ADDR', 'Adresse invalide.');
        return ok({ result: await quantum(n, env, q.address) });
      }

      case 'account': {
        if (!isAddr(q.address)) return fail(400, 'ADDR', 'Adresse invalide.');
        const [bal, nonce, txs] = await Promise.all([
          rpc(n, env, 'eth_getBalance', [q.address, 'latest']),
          rpc(n, env, 'eth_getTransactionCount', [q.address, 'latest']),
          scan(n, `/addresses/${q.address}/transactions`),
        ]);
        const list = txs && Array.isArray(txs.items) ? txs.items.slice(0, 15).map((t) => ({
          hash: t.hash, time: t.timestamp, ok: t.status === 'ok', value: t.value,
          from: t.from && t.from.hash, to: t.to && t.to.hash, method: t.method || null,
        })) : null;
        return ok({ balance: big(bal).toString(), nonce: Number(big(nonce)), txs: list });
      }

      case 'chat': {
        if (ctx.method !== 'POST') return fail(405, 'METHOD', 'POST uniquement.');
        if (limited(ip, 'chat', Number(env.CHAT_LIMIT_PER_MIN || 12))) return fail(429, 'RATE', 'Astra Core reprend son souffle. Réessayez dans une minute.');
        if (!aiReady(env)) return fail(503, 'NO_AI', "Astra Core n'est pas encore configuré sur ce serveur (variable XAI_API_KEY).");
        const messages = cleanMessages(body.messages);
        if (!messages.length || messages[messages.length - 1].role !== 'user') return fail(400, 'MESSAGES', 'Message vide.');
        const r = await chat(env, messages, body.context);
        return r.ok ? ok({ text: r.text }) : fail(502, 'AI', `Astra Core est indisponible (${r.message}).`);
      }

      default:
        return fail(404, 'OP', 'Route inconnue.');
    }
  } catch (e) {
    const msg = e && e.name === 'AbortError' ? `${n.name} ne répond pas (délai dépassé).` : `Erreur réseau ${n.name} : ${(e && e.message) || e}`;
    return fail(502, 'UPSTREAM', msg);
  }
}
