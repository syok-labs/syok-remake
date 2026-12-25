const test = require('node:test'); const assert = require('node:assert');
const S = require('../src/shotlist.js'); const O = require('../src/orders.js'); const R = require('../src/shotrun.js');
const row = (key, o) => Object.assign(S.blankRow(key), { action: 'Bread rises', seconds: '4' }, o);
const order = (rows) => O.makeOwn({ id: 'rabcdef1', title: 'Bakery', aspect: '9:16', scenes: S.toScenes(S.checkRows(rows)) }, 1e12);
const all = (o) => Object.fromEntries(o.scenes.map((s) => [s.id, true]));
function world(opt) {
  opt = opt || {}; const calls = [], saved = []; let n = 0;
  const blob = (t) => new Blob([t], { type: 'image/jpeg' });
  const api = async (p, o) => {
    const b = o.body ? JSON.parse(o.body) : null; calls.push([p, b]);
    if (p === '/v1/qwen/image') { if (opt.imageFails) throw new Error('Alibaba said: no'); return { url: 'https://r.oss.aliyuncs.com/p' + (++n) + '.png' }; }
    if (p === '/v1/qwen/video') { const v = calls.filter((c) => c[0] === p).length; if (opt.failClip === v) throw new Error('Alibaba said: busy'); return { taskId: 'task-0000' + v }; }
    return { state: 'done', videoUrl: 'https://r.oss.aliyuncs.com/' + p.split('/').pop() + '.mp4' };
  };
  const apiRaw = async (p, o) => {
    const u = new URL('https://x' + p);
    if (u.pathname === '/v1/qwen/proxy') return { ok: !opt.proxyFails, status: 502, blob: async () => blob('proxied:' + u.searchParams.get('url')) };
    if (opt.storeFails) return { ok: false, status: 403, json: async () => ({ message: 'Not enough space' }) };
    const f = { folder: u.searchParams.get('folder'), name: u.searchParams.get('name'), type: o.headers['Content-Type'] }; saved.push(f);
    return { ok: true, json: async () => ({ file: { id: 'f', url: 'https://media.example/m/' + saved.length } }) };
  };
  const fetchFn = async (u) => ({ ok: true, blob: async () => blob('own:' + u) });
  const media = { toJpeg: async (b) => ({ src: 'data:' + await b.text(), w: 720, h: 1280 }), framesAt: async (b, t) => t.map((x) => 'data:frame@' + x + ':' + b.type), toBlob: (d) => blob(d) };
  return { calls, saved, deps: { api, apiRaw, fetch: fetchFn, media }, starts: () => calls.filter((c) => c[0] === '/v1/qwen/video').map((c) => c[1]) };
}
const go = (w, o, x) => R.run(w.deps, o, Object.assign({ confirmed: true, chosen: all(o), sleep: async () => {} }, x));

test('refuses without confirmed:true and makes no call', async () => {
  const w = world(), o = order([row('a')]);
  await assert.rejects(go(w, o, { confirmed: 'yes' }), /Nothing was started/); assert.strictEqual(w.calls.length + w.saved.length, 0);
});
test('a shot with its own pictures uses both as they are: no picture is drawn', async () => {
  const w = world(), o = order([row('a', { first: { url: 'https://media.example/m/1', by: 'you' }, last: { url: 'https://media.example/m/2', by: 'you' } })]);
  const r = await go(w, o); assert.ok(r.ok, r.error); assert.strictEqual(w.calls.filter((c) => c[0] === '/v1/qwen/image').length, 0);
  assert.deepStrictEqual([w.starts()[0].imageUrl, w.starts()[0].endImageUrl], ['data:own:https://media.example/m/1', 'data:own:https://media.example/m/2']);
  assert.strictEqual(w.saved[0].folder, O.CLIPS); assert.strictEqual(w.saved[0].type, 'video/mp4'); assert.match(r.order.scenes[0].clip.url, /^https:\/\/media\.example/); assert.strictEqual(r.order.scenes[0].status, 'pending', 'made is not checked');
});
test('a missing first picture is drawn once in the chosen shape; the next part starts from the clip before it at the planned length', async () => {
  const w = world(), o = order([row('a', { seconds: '8' })]), saves = []; const r = await go(w, o, { onOrder: async (x) => { saves.push(x); } });
  assert.ok(r.ok, r.error); const pics = w.calls.filter((c) => c[0] === '/v1/qwen/image'); assert.strictEqual(pics.length, 1); assert.strictEqual(pics[0][1].size, '928*1664');
  assert.strictEqual(w.starts()[1].imageUrl, 'data:frame@4:video/mp4'); assert.strictEqual(r.order.scenes[0].own.first.by, 'drawn'); assert.strictEqual(saves.length, 3, 'saved after every paid step');
  const again = world(); await go(again, r.order, { chosen: { 'a-1': true } }); assert.strictEqual(again.calls.filter((c) => c[0] === '/v1/qwen/image').length, 0, 'a drawn picture is kept too');
});
test('only the pictures: no clip is started', async () => {
  const w = world(), r = await go(w, order([row('a'), row('b')]), { only: 'pictures' }); assert.ok(r.ok); assert.deepStrictEqual([r.pictures, r.clips, w.starts().length], [2, 0, 0]);
});
test('the first failure stops the run, nothing is tried twice, and what was made is kept', async () => {
  const w = world({ failClip: 2 }), r = await go(w, order([row('a'), row('b'), row('c')]));
  assert.strictEqual(r.ok, false); assert.match(r.error, /Shot 2: Alibaba said: busy/); assert.strictEqual(w.starts().length, 2); assert.deepStrictEqual(r.order.scenes.map((s) => !!s.clip), [true, false, false]); assert.ok(r.order.scenes[1].own.first);
  const p = world({ imageFails: true }), q = await go(p, order([row('a')])); assert.match(q.error, /Alibaba said: no/); assert.strictEqual(p.starts().length, 0);
});
test('storage full: the paid clip is not lost, its day-long link is kept and said', async () => {
  const w = world({ storeFails: true }), r = await go(w, order([row('a', { first: { url: 'https://media.example/m/1', by: 'you' } })]));
  assert.ok(r.ok); assert.ok(R.isTemporary(r.order.scenes[0].clip.url)); assert.match(r.warnings[0], /Not enough space.*download it now/);
});
test('if the list itself cannot be saved the run stops; Stop ends before the next shot', async () => {
  const w = world(), r = await go(w, order([row('a'), row('b')]), { onOrder: async () => { throw new Error('disk'); } }); assert.match(r.error, /disk/); assert.strictEqual(w.starts().length, 0);
  let n = 0; const s = world(), t = await go(s, order([row('a'), row('b')]), { stopped: () => n++ > 0 }); assert.ok(t.stopped); assert.strictEqual(s.starts().length, 1);
});
