'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { recallNotes, planRetainText, retainNote, PATH } = require('../src/memory.js');

function fake(handler) {
  const calls = [];
  const api = async (path, opts) => { calls.push([path, opts]); return handler(path, opts); };
  return { api, calls };
}
const plan = { title: 'Me at the zoo', link: 'https://www.youtube.com/watch?v=jNQXAC9IVRw&si=abc&token=zzz', scenes: [{ start: 0, end: 5 }, { start: 5, end: 10, text: 'Elephants' }] };

test('recallNotes: OK returns up to 5 notes with text and type, one POST with the right body', async () => {
  const f = fake(() => ({ ok: true, results: Array.from({ length: 8 }, (_, i) => ({ text: 'note ' + i, type: 'world', context: 'c' })) }));
  const r = await recallNotes(f.api, 'Me at the zoo');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.notes.length, 5);
  assert.deepStrictEqual(r.notes[0], { text: 'note 0', type: 'world' });
  assert.strictEqual(f.calls.length, 1);
  assert.strictEqual(f.calls[0][0], PATH);
  assert.strictEqual(f.calls[0][1].method, 'POST');
  assert.deepStrictEqual(JSON.parse(f.calls[0][1].body), { action: 'recall', query: 'Me at the zoo' });
});

test('recallNotes: query is trimmed, limited to 500 chars, and defaults when empty', async () => {
  const f = fake(() => ({ ok: true, results: [] }));
  await recallNotes(f.api, '  ' + 'x'.repeat(900));
  assert.strictEqual(JSON.parse(f.calls[0][1].body).query.length, 500);
  await recallNotes(f.api, '   ');
  assert.strictEqual(JSON.parse(f.calls[1][1].body).query, 'previous remakes');
});

test('recallNotes: errors become {ok:false,error}, never throw', async () => {
  const f = fake(() => { throw new Error('Connect your Hindsight key in the Key book first.'); });
  assert.deepStrictEqual(await recallNotes(f.api, 'q'), { ok: false, error: 'Connect your Hindsight key in the Key book first.' });
  const g = fake(() => ({ ok: false }));
  assert.strictEqual((await recallNotes(g.api, 'q')).ok, false);
  const h = fake(() => { throw null; });
  const r = await recallNotes(h.api, 'q');
  assert.strictEqual(r.ok, false);
  assert.ok(r.error);
});

test('planRetainText: short plain text with title, scene count and one line per scene', () => {
  const t = planRetainText(plan);
  assert.ok(t.length <= 1500);
  assert.match(t, /Me at the zoo/);
  assert.match(t, /2 scenes/);
  assert.match(t, /Scene 1/);
  assert.match(t, /Scene 2.*Elephants/);
  assert.match(t, /youtube\.com\/watch\?v=jNQXAC9IVRw/);
});

test('planRetainText: no secrets or tracking parameters, and a hard limit of 1500 chars', () => {
  const t = planRetainText({
    title: 'T apify_api_SECRETSECRET1234 ' + 'a'.repeat(40),
    link: 'https://www.youtube.com/watch?v=jNQXAC9IVRw&si=abc&token=zzz',
    scenes: Array.from({ length: 200 }, (_, i) => ({ start: i, end: i + 5, text: 'x'.repeat(300) }))
  });
  assert.ok(t.length <= 1500);
  assert.ok(!/SECRETSECRET|token=|si=abc/.test(t), t);
  assert.ok(!/a{32}/.test(t));
  assert.match(planRetainText({}), /0 scenes/);
  assert.match(planRetainText(null), /0 scenes/);
});

test('retainNote refuses unless confirmed === true and makes ZERO api calls', async () => {
  const f = fake(() => ({ ok: true }));
  for (const c of [undefined, false, 'true', 1, null, {}]) {
    const r = await retainNote(f.api, 'note', 'ctx', c);
    assert.deepStrictEqual(r, { ok: false, needsConfirm: true, estCostUsd: 0.03, error: 'Confirm to store this note (under 1 cent from your Hindsight credit).' });
  }
  assert.strictEqual(f.calls.length, 0);
});

test('retainNote with confirmed === true sends exactly one POST with the right body', async () => {
  const f = fake(() => ({ ok: true, items: 2, tokens: 3000, estCostUsd: 0.03 }));
  const r = await retainNote(f.api, '  my note  ', 'Syok Remake plan', true);
  assert.deepStrictEqual(r, { ok: true, items: 2, tokens: 3000, estCostUsd: 0.03 });
  assert.strictEqual(f.calls.length, 1);
  assert.strictEqual(f.calls[0][0], PATH);
  assert.strictEqual(f.calls[0][1].method, 'POST');
  assert.deepStrictEqual(JSON.parse(f.calls[0][1].body), { action: 'retain', text: 'my note', context: 'Syok Remake plan' });
});

test('retainNote trims inputs to the limits and drops an empty context', async () => {
  const f = fake(() => ({ ok: true, items: 1, tokens: 10, estCostUsd: 0.001 }));
  await retainNote(f.api, 'word '.repeat(1000), 'ctx '.repeat(200), true);
  const b = JSON.parse(f.calls[0][1].body);
  assert.strictEqual(b.text.length, 1500);
  assert.strictEqual(b.context.length, 200);
  await retainNote(f.api, 'ok', '', true);
  assert.ok(!('context' in JSON.parse(f.calls[1][1].body)));
  const e = await retainNote(f.api, '   ', 'c', true);
  assert.strictEqual(e.ok, false);
  assert.strictEqual(f.calls.length, 2);
});

test('retainNote: errors become {ok:false,error}, never throw', async () => {
  const f = fake(() => { throw new Error('Connect your Hindsight key in the Key book first.'); });
  assert.deepStrictEqual(await retainNote(f.api, 'n', 'c', true), { ok: false, error: 'Connect your Hindsight key in the Key book first.' });
  const g = fake(() => ({ ok: false }));
  assert.strictEqual((await retainNote(g.api, 'n', 'c', true)).ok, false);
  const h = () => { throw new Error('sync boom'); };
  assert.strictEqual((await retainNote(h, 'n', 'c', true)).error, 'sync boom');
});

test('recallNotes: the 502 "Hindsight did not answer" (no bank yet) is an empty list, not an error', async () => {
  const msg = 'Hindsight did not answer. Nothing was changed.';
  const a = fake(() => { throw new Error(msg); });
  assert.deepStrictEqual(await recallNotes(a.api, 'q'), { ok: true, notes: [] });
  const b = fake(() => { const e = new Error(msg); e.status = 502; throw e; });
  assert.deepStrictEqual(await recallNotes(b.api, 'q'), { ok: true, notes: [] });
  // other statuses and other errors stay errors
  const c = fake(() => { const e = new Error(msg); e.status = 500; throw e; });
  assert.strictEqual((await recallNotes(c.api, 'q')).ok, false);
  const d = fake(() => { const e = new Error('The Hindsight key was rejected.'); e.status = 502; throw e; });
  assert.strictEqual((await recallNotes(d.api, 'q')).ok, false);
});

test('retainNote: the same 502 message on store is still an error (never hidden)', async () => {
  const f = fake(() => { throw new Error('Hindsight did not answer. Nothing was changed.'); });
  assert.deepStrictEqual(await retainNote(f.api, 'n', 'c', true), { ok: false, error: 'Hindsight did not answer. Nothing was changed.' });
});
