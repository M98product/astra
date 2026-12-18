import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, evaluate, lookalike, quantumScore, MAX_UINT } from '../lib/analyze.js';
import { _setFetch } from '../lib/chain.js';
import { handle } from '../lib/router.js';

const ME = '0x1111111111111111111111111111111111111111';
const FRIEND = '0xabcd000000000000000000000000000000001234';
const TWIN = '0xabcdffffffffffffffffffffffffffffffff1234';
const SPENDER = '0x2222222222222222222222222222222222222222';
const pad = (h) => h.replace(/^0x/, '').padStart(64, '0');
const approve = (sp, amt) => '0x095ea7b3' + pad(sp) + pad(amt.toString(16));

test('decode approve', () => {
  const d = decode(approve(SPENDER, MAX_UINT));
  assert.equal(d.fn, 'approve');
  assert.equal(d.args.spender, SPENDER);
  assert.equal(d.args.amount, MAX_UINT.toString());
});

test('lookalike detects poisoning', () => {
  assert.equal(lookalike(FRIEND, TWIN), true);
  assert.equal(lookalike(FRIEND, FRIEND), false);
  assert.equal(lookalike(FRIEND, SPENDER), false);
});

test('plain transfer to known address is safe', () => {
  const r = evaluate({ from: ME, to: FRIEND, value: '1000', data: '0x', toCode: '0x', balance: '1000000', sim: { ok: true }, known: [FRIEND] });
  assert.equal(r.level, 'safe');
});

test('poisoned address is blocked', () => {
  const r = evaluate({ from: ME, to: TWIN, value: '1000', data: '0x', toCode: '0x', balance: '1000000', sim: { ok: true }, known: [FRIEND] });
  assert.equal(r.level, 'danger');
  assert.ok(r.findings.some((f) => f.code === 'POISON'));
});

test('unlimited approval to an EOA is blocked', () => {
  const r = evaluate({ from: ME, to: SPENDER, value: '0', data: approve(SPENDER, MAX_UINT), toCode: '0x60', spenderCode: '0x', sim: { ok: true } });
  assert.equal(r.level, 'danger');
  assert.ok(r.findings.some((f) => f.code === 'APPROVE_EOA'));
  assert.ok(r.findings.some((f) => f.code === 'UNLIMITED'));
});

test('setApprovalForAll is blocked', () => {
  const data = '0xa22cb465' + pad(SPENDER) + pad('1');
  assert.equal(evaluate({ from: ME, to: SPENDER, data, toCode: '0x60' }).level, 'danger');
});

test('failed simulation and insufficient funds', () => {
  const r = evaluate({ from: ME, to: FRIEND, value: '5000', data: '0x', toCode: '0x', balance: '10', sim: { ok: false, error: 'insufficient funds' }, known: [FRIEND] });
  assert.ok(r.findings.some((f) => f.code === 'NO_FUNDS'));
  assert.ok(r.findings.some((f) => f.code === 'SIM_FAIL'));
});

test('quantum score: unused key scores higher than exposed key', () => {
  const fresh = quantumScore({ nonce: 0, balance: '0', isContract: false });
  const used = quantumScore({ nonce: 3, balance: '100', isContract: false });
  assert.ok(fresh.score > used.score);
  assert.ok(fresh.score < 100);
});

test('router: rpc proxy refuses non-whitelisted methods', async () => {
  const out = await handle('rpc', {}, {}, 't1', { method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'eth_sign', params: [] } });
  assert.equal(out.body.error.code, -32601);
});

test('router: analyze gathers facts through RPC', async () => {
  _setFetch(async (url, opts) => {
    if (String(url).includes('/api/v2/')) return { ok: false, json: async () => null };
    const { method } = JSON.parse(opts.body);
    const result = { eth_getCode: '0x', eth_getBalance: '0xde0b6b3a7640000', eth_estimateGas: '0x5208' }[method];
    return { ok: true, json: async () => ({ jsonrpc: '2.0', id: 1, result }) };
  });
  const out = await handle('analyze', {}, {}, 't2', { method: 'POST', body: { net: 'testnet', from: ME, to: TWIN, value: '1000', known: [FRIEND] } });
  assert.equal(out.status, 200);
  assert.equal(out.body.result.level, 'danger');
  assert.equal(out.body.result.facts.chainId, 46630);
});

test('router: chat without key says so', async () => {
  const out = await handle('chat', {}, {}, 't3', { method: 'POST', body: { messages: [{ role: 'user', content: 'salut' }] } });
  assert.equal(out.status, 503);
});
