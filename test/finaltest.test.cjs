'use strict';
const test = require('node:test');
const assert = require('node:assert');
const FT = require('../src/finaltest.js');

const clip = new Blob(['VIDEOBYTES'], { type: 'video/mp4' });
const photo = new Blob(['PHOTOBYTES'], { type: 'image/png' });
clip.name = 'mine.mp4'; photo.name = 'char.png';
const noSleep = () => Promise.resolve();

function rig(over) {
  over = over || {};
  const calls = [], raws = [];
  const id = 'abcdef0123456789';
  const api = async (p, o) => {
    calls.push([p, o && o.method]);
    if (over.api) { const r = await over.api(p, o, calls); if (r !== undefined) return r; }
    if (p === '/v1/effects/modal/h3/health') return { ok: true, weights: 'ready' };
    if (p === '/v1/qwen/video') return { taskId: 'task-1' };
    if (p.indexOf('/v1/qwen/video/') === 0) return { state: 'done', videoUrl: 'https://x/wan.mp4' };
    if (p.indexOf('/status/') > 0) return calls.filter((c) => c[0] === p).length < 2 ? { check: { state: 'working' } } : { check: { state: 'ready' }, swap: { state: 'done' } };
    if (p.indexOf('/generate/') > 0) return { ok: true };
    if (p.indexOf('/save/') > 0) return { file: { url: 'https://r2/final.mp4', name: 'final.mp4' } };
    throw new Error('unexpected ' + p);
  };
  const apiRaw = async (p, o) => {
    raws.push([p, o]);
    if (over.raw) return over.raw(p, o);
    return { ok: true, status: 200, json: async () => ({ job: id }) };
  };
  const deps = { api, apiRaw, grabFrames: async () => ['data:image/jpeg;base64,AA', 'data:image/jpeg;base64,BB'] };
  return { deps, calls, raws };
}
const files = { clip, photo };

test('refuses unless confirmed === true and makes zero calls', async () => {
  for (const v of [undefined, false, 'true', 1]) {
    const r = rig();
    await assert.rejects(FT.runFinalTest(r.deps, files, { includeWan: true, confirmed: v }), /confirmation/);
    assert.strictEqual(r.calls.length, 0);
    assert.strictEqual(r.raws.length, 0);
  }
});

test('buildSwapForm: exact field names and order, fixed values, length 4', () => {
  const fd = FT.buildSwapForm(clip, photo);
  assert.deepStrictEqual(Array.from(fd.keys()), ['video', 'photo', 'consent', 'territory', 'margin', 'resolution', 'start', 'length']);
  assert.strictEqual(fd.get('consent'), 'yes');
  assert.strictEqual(fd.get('territory'), 'yes');
  assert.strictEqual(fd.get('margin'), 'normal');
  assert.strictEqual(fd.get('resolution'), '480p');
  assert.strictEqual(fd.get('start'), '0');
  assert.strictEqual(fd.get('length'), '4');
  assert.strictEqual(fd.get('video').name, 'mine.mp4');
});

test('describeCost contains exactly the verified numbers and no others', () => {
  const d = FT.describeCost({ wanResolution: '720P', wanSeconds: 5, includeWan: true });
  const t = d.text;
  for (const s of ['$0.015/s', '$0.036/s', '$0.07/s', '$0.18', '$0.40', '$0.70', '$0.58']) assert.ok(t.includes(s), s);
  assert.deepStrictEqual(Array.from(new Set(t.match(/\$\d+(\.\d+)?/g))).sort(), ['$0.015', '$0.036', '$0.07', '$0.18', '$0.40', '$0.58', '$0.70'].sort());
  assert.match(t, /bill was not read/);
  assert.match(t, /720p and audio are untested/);
  const n = FT.describeCost({ wanResolution: '720P', wanSeconds: 5, includeWan: false }).text;
  assert.ok(n.includes('$0.40') && !n.includes('$0.58'));
});

test('happy path with Wan: Wan first, then the swap, upload is multipart through apiRaw with the boundary header', async () => {
  const r = rig(); const stages = [];
  const out = await FT.runFinalTest(r.deps, files, { includeWan: true, confirmed: true, sleep: noSleep, pollMs: 1, onStage: (s) => stages.push(s.stage + ':' + s.state) });
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.savedUrl, 'https://r2/final.mp4');
  assert.strictEqual(out.wan.videoUrl, 'https://x/wan.mp4');
  assert.ok(out.swap.ok);
  assert.deepStrictEqual(stages, ['wan:start', 'wan:done', 'swap:start', 'saved:done']);
  assert.strictEqual(r.calls[0][0], '/v1/effects/modal/h3/health'); // free check first
  assert.strictEqual(r.calls[1][0], '/v1/qwen/video');
  assert.ok(r.calls.findIndex((c) => /generate\//.test(c[0])) > r.calls.findIndex((c) => /status\//.test(c[0])));
  assert.strictEqual(r.raws.length, 1);
  const [p, o] = r.raws[0];
  assert.strictEqual(p, '/v1/effects/modal/h3/swap?model=ref2va');
  assert.strictEqual(o.method, 'POST');
  assert.match(o.headers['Content-Type'], /^multipart\/form-data; boundary=/);
  const text = await o.body.text();
  const names = (text.match(/name="([a-z]+)"/g) || []).map((x) => x.slice(6, -1));
  assert.deepStrictEqual(names, ['video', 'photo', 'consent', 'territory', 'margin', 'resolution', 'start', 'length']);
  assert.ok(text.includes('VIDEOBYTES') && text.includes('PHOTOBYTES'));
  assert.strictEqual(r.calls.filter((c) => c[0] === '/v1/qwen/video').length, 1);
  assert.strictEqual(r.calls.filter((c) => /\/generate\//.test(c[0])).length, 1);
  assert.strictEqual(r.calls.filter((c) => /\/save\//.test(c[0])).length, 1);
});

test('without Wan, no Alibaba call is made', async () => {
  const r = rig();
  const out = await FT.runFinalTest(r.deps, files, { includeWan: false, confirmed: true, sleep: noSleep, pollMs: 1 });
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.wan, null);
  assert.ok(!r.calls.some((c) => /qwen/.test(c[0])));
});

test('a Wan failure stops everything: no swap upload, no retry', async () => {
  const r = rig({ api: async (p) => (p === '/v1/qwen/video' ? { error: 'no key' } : undefined) });
  const out = await FT.runFinalTest(r.deps, files, { includeWan: true, confirmed: true, sleep: noSleep, pollMs: 1 });
  assert.strictEqual(out.ok, false);
  assert.strictEqual(out.failedStage, 'wan');
  assert.strictEqual(out.error, 'no key');
  assert.strictEqual(r.raws.length, 0);
  assert.strictEqual(r.calls.filter((c) => c[0] === '/v1/qwen/video').length, 1);
});

test('a swap start failure stops at once and the upload is never repeated', async () => {
  const r = rig({ raw: async () => ({ ok: false, status: 500, json: async () => ({ error: 'Modal broke' }) }) });
  const out = await FT.runFinalTest(r.deps, files, { includeWan: false, confirmed: true, sleep: noSleep, pollMs: 1 });
  assert.strictEqual(out.ok, false);
  assert.strictEqual(out.failedStage, 'swap');
  assert.strictEqual(out.error, 'Modal broke');
  assert.strictEqual(r.raws.length, 1);
  assert.ok(!r.calls.some((c) => /generate\/|save\//.test(c[0])));
});

test('territory 451 on the upload stops with the plain message and nothing else is called', async () => {
  const r = rig({ raw: async () => ({ ok: false, status: 451, json: async () => ({ error: 'territory' }) }) });
  const out = await FT.runFinalTest(r.deps, files, { includeWan: false, confirmed: true, sleep: noSleep, pollMs: 1 });
  assert.strictEqual(out.ok, false);
  assert.match(out.error, /not available where you are/);
  assert.strictEqual(r.raws.length, 1);
  assert.deepStrictEqual(r.calls.map((c) => c[0]), ['/v1/effects/modal/h3/health']);
});

test('territory thrown by the status poll stops before the paid generate step', async () => {
  const r = rig({ api: async (p) => { if (/status\//.test(p)) { const e = new Error('territory'); e.status = 451; throw e; } } });
  const out = await FT.runFinalTest(r.deps, files, { includeWan: false, confirmed: true, sleep: noSleep, pollMs: 1 });
  assert.strictEqual(out.ok, false);
  assert.match(out.error, /not available where you are/);
  assert.ok(!r.calls.some((c) => /generate\//.test(c[0])));
});

test('a failed generate is not retried and nothing is saved', async () => {
  const r = rig({ api: async (p) => (/generate\//.test(p) ? { error: 'GPU busy' } : undefined) });
  const out = await FT.runFinalTest(r.deps, files, { includeWan: false, confirmed: true, sleep: noSleep, pollMs: 1 });
  assert.strictEqual(out.ok, false);
  assert.strictEqual(r.calls.filter((c) => /generate\//.test(c[0])).length, 1);
  assert.ok(!r.calls.some((c) => /save\//.test(c[0])));
});

test('missing files are refused before any call', async () => {
  const r = rig();
  await assert.rejects(FT.runFinalTest(r.deps, { clip }, { confirmed: true }), /Choose your source clip/);
  assert.strictEqual(r.calls.length + r.raws.length, 0);
});

test('swap app not connected: nothing paid starts, not even the ticked Wan clip', async () => {
  const r = rig({ api: async (p) => { if (/h3\/health$/.test(p)) { const e = new Error('Connect your MiniMax H3 Modal app first.'); e.status = 400; throw e; } } });
  const out = await FT.runFinalTest(r.deps, files, { confirmed: true, includeWan: true, sleep: noSleep });
  assert.strictEqual(out.ok, false);
  assert.strictEqual(out.failedStage, 'connect');
  assert.ok(/Connect your MiniMax H3 Modal app first\. Nothing was charged\./.test(out.error), out.error);
  assert.deepStrictEqual(r.calls.map((c) => c[0]), ['/v1/effects/modal/h3/health']);
  assert.strictEqual(r.raws.length, 0);
});

test('an unclear health answer counts as not connected', async () => {
  for (const answer of [{}, { error: 'x' }, null, { ok: 'yes' }]) {
    const r = rig({ api: async (p) => (/h3\/health$/.test(p) ? answer : undefined) });
    const out = await FT.runFinalTest(r.deps, files, { confirmed: true, includeWan: true, sleep: noSleep });
    assert.strictEqual(out.failedStage, 'connect');
    assert.strictEqual(r.calls.length, 1);
    assert.strictEqual(r.raws.length, 0);
  }
});

test('model files missing, downloading or unreported: nothing paid starts', async () => {
  for (const [answer, re] of [[{ ok: true, weights: 'missing' }, /setup is not finished/], [{ ok: true, weights: 'downloading' }, /still downloading/], [{ ok: true }, /setup is not finished/]]) {
    const r = rig({ api: async (p) => (/h3\/health$/.test(p) ? answer : undefined) });
    const out = await FT.runFinalTest(r.deps, files, { confirmed: true, includeWan: true, sleep: noSleep });
    assert.strictEqual(out.failedStage, 'connect');
    assert.match(out.error, re);
    assert.strictEqual(r.calls.length, 1);
    assert.strictEqual(r.raws.length, 0);
  }
});
