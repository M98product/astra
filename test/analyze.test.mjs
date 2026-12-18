import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate, lookalike, decodeAll } from '../lib/analyze.js';
import { b58encode, b58decode, isAddr, isSig, _setFetch } from '../lib/chain.js';
import { handle } from '../lib/router.js';

// Transactions built with @solana/web3.js and @solana/spl-token (see test/fixtures.json).
const FX = JSON.parse(readFileSync(new URL('./fixtures.json', import.meta.url)));
const code = (b64, extra = {}) => { const { tx, ix, unknownPrograms } = decodeAll(b64); return evaluate({ user: FX.user, payer: tx.payer, ix, unknownPrograms, lookups: tx.lookups > 0, ...extra }); };
const has = (r, c) => r.findings.some((f) => f.code === c);

test('base58 round trip and address checks', () => {
  const b = b58decode(FX.user); assert.equal(b.length, 32); assert.equal(b58encode(b), FX.user);
  assert.equal(isAddr(FX.user), true); assert.equal(isAddr('0x1234'), false);
  assert.equal(isSig(b58encode(new Uint8Array(64).fill(1))), true);
});

test('decodes a SOL transfer', () => {
  const { ix } = decodeAll(FX.transfer);
  assert.deepEqual([ix[0].program, ix[0].type, ix[0].to, ix[0].lamports], ['system', 'transfer', FX.friend, '50000000']);
});

test('decodes a v0 transaction', () => {
  const { tx, ix } = decodeAll(FX.v0);
  assert.equal(tx.version, 0); assert.equal(ix[0].type, 'transfer');
});

test('plain transfer to a known address is safe', () => {
  const r = code(FX.transfer, { known: [FX.friend], balance: '1000000000', sim: { ok: true, post: '949995000' } });
  assert.equal(r.level, 'safe');
});

test('token account ownership change is blocked', () => {
  const r = code(FX.owner); assert.equal(r.level, 'danger'); assert.ok(has(r, 'OWNER_CHANGE'));
});

test('unlimited delegate is blocked', () => {
  const r = code(FX.approve); assert.equal(r.level, 'danger'); assert.ok(has(r, 'UNLIMITED'));
});

test('system assign of the wallet is blocked', () => {
  assert.ok(has(code(FX.assign), 'ASSIGN'));
});

test('durable nonce is flagged', () => {
  assert.ok(has(code(FX.nonce), 'NONCE'));
});

test('poisoned address is blocked', () => {
  const twin = FX.friend.slice(0, 12) + (FX.friend[12] === 'a' ? 'b' : 'a') + FX.friend.slice(13);
  assert.equal(isAddr(twin), true);
  assert.equal(lookalike(FX.friend, twin), true);
  const r = evaluate({ user: FX.user, ix: [{ program: 'system', type: 'transfer', from: FX.user, to: twin, lamports: '1' }], known: [FX.friend] });
  assert.equal(r.level, 'danger'); assert.ok(has(r, 'POISON'));
});

test('hidden SOL outflow in simulation is blocked', () => {
  const r = code(FX.transfer, { balance: '2000000000', sim: { ok: true, post: '100000000' } });
  assert.ok(has(r, 'HIDDEN_OUTFLOW'));
});

test('router: rpc proxy refuses non-whitelisted methods', async () => {
  const out = await handle('rpc', {}, {}, 't1', { method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'requestAirdrop', params: [] } });
  assert.equal(out.body.error.code, -32601);
});

test('router: analyze simulates through RPC', async () => {
  _setFetch(async (url, opts) => {
    const { method } = JSON.parse(opts.body);
    const result = method === 'getBalance' ? { value: 1_000_000_000 } : { value: { err: null, accounts: [{ lamports: 949_995_000 }] } };
    return { ok: true, json: async () => ({ jsonrpc: '2.0', id: 1, result }) };
  });
  const out = await handle('analyze', {}, {}, 't2', { method: 'POST', body: { net: 'devnet', tx: FX.owner, user: FX.user } });
  assert.equal(out.status, 200);
  assert.equal(out.body.result.level, 'danger');
  assert.equal(out.body.result.facts.network, 'Solana Devnet');
});

test('unreachable RPC never yields a silent green light', async () => {
  _setFetch(async () => { throw new Error('offline'); });
  const out = await handle('analyze', {}, {}, 't5', { method: 'POST', body: { tx: FX.transfer, user: FX.user, known: [FX.friend] } });
  assert.equal(out.body.result.level, 'warn'); assert.ok(out.body.result.findings.some((f) => f.code === 'NO_SIM'));
});

test('router: garbage transaction is rejected', async () => {
  const out = await handle('analyze', {}, {}, 't4', { method: 'POST', body: { tx: 'hello' } });
  assert.equal(out.status, 400);
});

test('router: chat without key says so', async () => {
  const out = await handle('chat', {}, {}, 't3', { method: 'POST', body: { messages: [{ role: 'user', content: 'hi' }] } });
  assert.equal(out.status, 503);
});
