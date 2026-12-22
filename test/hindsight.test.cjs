const test = require('node:test');
const assert = require('node:assert');
const { saveHindsightKey } = require('../src/hindsight.js');

const SECRET = 'hs_live_SECRETSECRET123';
const json = (v) => JSON.stringify(v);

test('saveHindsightKey: trims, PUTs to the hindsight slot, returns only {ok:true}', async () => {
  const log = [];
  const api = async (path, opts) => { log.push([path, opts.method, opts.body]); return { ok: true, provider: 'hindsight', masked: 'hs_l…123' }; };
  const r = await saveHindsightKey(api, '  ' + SECRET + '  ');
  assert.deepStrictEqual(r, { ok: true });
  assert.strictEqual(log.length, 1);
  assert.strictEqual(log[0][0], '/v1/effects/keys/hindsight');
  assert.strictEqual(log[0][1], 'PUT');
  assert.deepStrictEqual(JSON.parse(log[0][2]), { apiKey: SECRET });
  assert.ok(!json(r).includes(SECRET));
});

test('saveHindsightKey: empty, too short, too long or not a string is refused before any call', async () => {
  const log = [];
  const api = async (p) => { log.push(p); return {}; };
  for (const t of ['', '   ', 'short', undefined, null, 5, 'x'.repeat(301)]) {
    const r = await saveHindsightKey(api, t);
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.error, 'Paste the whole Hindsight key first.');
  }
  assert.strictEqual(log.length, 0);
});

test('saveHindsightKey: a router error is passed on, without the key', async () => {
  const r = await saveHindsightKey(async () => { throw new Error("Hindsight didn't accept that key. Copy it again."); }, SECRET);
  assert.strictEqual(r.ok, false);
  assert.ok(/didn't accept/.test(r.error));
  assert.ok(!json(r).includes(SECRET));
});

test('saveHindsightKey: a router error that echoes the key has it removed, and is capped at 200 chars', async () => {
  const r = await saveHindsightKey(async () => { throw new Error('boom ' + SECRET + ' ' + SECRET); }, '  ' + SECRET + ' ');
  assert.strictEqual(r.ok, false);
  assert.ok(!json(r).includes(SECRET));
  assert.ok(r.error.length <= 200);
  const long = await saveHindsightKey(async () => { throw new Error('y'.repeat(500) + SECRET); }, SECRET);
  assert.ok(!json(long).includes(SECRET));
  assert.ok(long.error.length <= 200);
});

test('saveHindsightKey: an error with no message gives a friendly fallback, no key', async () => {
  for (const thrown of [new Error(''), undefined, 'text']) {
    const r = await saveHindsightKey(async () => { throw thrown; }, SECRET);
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.error, 'Hindsight did not accept that key.');
    assert.ok(!json(r).includes(SECRET));
  }
});

test('saveHindsightKey: key never appears in any output for success or failure paths', async () => {
  const outs = [];
  outs.push(await saveHindsightKey(async () => ({ ok: true, echo: SECRET }), SECRET));
  outs.push(await saveHindsightKey(async () => { throw new Error(SECRET); }, SECRET));
  outs.push(await saveHindsightKey(async () => { throw new Error('Bearer ' + SECRET); }, SECRET));
  outs.push(await saveHindsightKey(async () => ({}), 'short'));
  for (const o of outs) assert.ok(!json(o).includes(SECRET), json(o));
});
