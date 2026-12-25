const test = require('node:test'); const assert = require('node:assert');
const O = require('../src/orders.js');
const YT = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';
function store() {
  const files = []; let n = 0; const calls = [];
  const res = (ok, body, status) => ({ ok, status: status || (ok ? 200 : 500), json: async () => body, text: async () => JSON.stringify(body) });
  const apiRaw = async (path, opts) => {
    calls.push([path, opts && opts.method || 'GET']);
    const u = new URL('https://x' + path);
    if (u.pathname === '/v1/store/files' && (!opts || !opts.method)) return res(true, { files: files.map((f) => ({ id: f.id, name: f.name, folder: f.folder, url: f.url, kind: 'file', createdAt: f.at })) });
    if (u.pathname === '/v1/store/files' && opts.method === 'PUT') { const f = { id: 'f' + (++n), name: u.searchParams.get('name'), folder: u.searchParams.get('folder'), body: opts.body, at: n, mime: opts.headers['Content-Type'] }; f.url = 'https://media.example/m/' + f.id + '.json'; files.push(f); return res(true, { file: { id: f.id } }); }
    const m = /^\/v1\/store\/files\/(.+)$/.exec(u.pathname);
    if (m && opts.method === 'DELETE') { const i = files.findIndex((f) => f.id === m[1]); if (i >= 0) files.splice(i, 1); return res(true, {}); }
    return res(false, {}, 404);
  };
  const fetchFn = async (url) => { const f = files.find((x) => x.url === url); return f ? { ok: true, text: async () => f.body } : { ok: false, text: async () => '' }; };
  return { files, calls, apiRaw, fetchFn };
}
test('make: needs a real title and an https link; gives a YouTube thumbnail and the Link checked status', () => {
  assert.strictEqual(O.make({ title: '', link: YT }, 1e12, 0.5), null);
  assert.strictEqual(O.make({ title: 'x', link: 'javascript:alert(1)' }, 1e12, 0.5), null);
  const o = O.make({ title: 'Me at the zoo', author: 'jawed', link: YT, platform: 'youtube' }, 1e12, 0.5);
  assert.match(o.id, /^r[a-z0-9]{6,20}$/);
  assert.strictEqual(O.thumb(o), 'https://i.ytimg.com/vi/jNQXAC9IVRw/mqdefault.jpg');
  assert.strictEqual(O.statusLabel(o), 'Link checked');
});
test('withPlan: scenes and frames make it Scene plan ready; every scene gets the reference frame nearest to its start, so no scene is left without a picture', () => {
  const o = O.make({ title: 'T', link: YT, platform: 'youtube' }, 1e12, 0.1);
  const p = O.withPlan(o, { durationSeconds: 12, scenes: [{ id: 1, start: 0, end: 4 }, { id: 2, start: 4, end: 8 }, { id: 3, start: 8, end: 12 }], frames: [{ atSeconds: 3, src: 'data:image/jpeg;base64,QUJD' }, { atSeconds: 9, src: 'data:image/jpeg;base64,REVG' }] }, 1e12 + 5);
  assert.strictEqual(p.id, o.id); assert.strictEqual(O.statusLabel(p), 'Scene plan ready');
  assert.strictEqual(O.frameFor(p, p.scenes[0]), 'data:image/jpeg;base64,QUJD');
  assert.strictEqual(O.frameFor(p, p.scenes[1]), 'data:image/jpeg;base64,QUJD', 'frame at 3 s is nearest to the scene that starts at 4 s');
  assert.strictEqual(O.frameFor(O.make({ title: 'T', link: YT }, 1e12, 0.4), { start: 0, end: 4 }), '', 'no frames yet: no picture is invented');
  assert.strictEqual(O.frameFor(p, p.scenes[2]), 'data:image/jpeg;base64,REVG');
  assert.strictEqual(O.thumb(p), 'data:image/jpeg;base64,QUJD');
});
test('parse is strict: junk, wrong version, script-like frames and missing titles are refused', () => {
  assert.strictEqual(O.parse('nope'), null);
  assert.strictEqual(O.parse(JSON.stringify({ v: 2, id: 'rabcdef1', title: 't', link: YT })), null);
  assert.strictEqual(O.parse(JSON.stringify({ v: 1, id: 'rabcdef1', title: ' ', link: YT })), null);
  const o = O.parse(JSON.stringify({ v: 1, id: 'rabcdef1', title: 't', link: YT, scenes: [{ start: 0, end: 3 }], frames: [{ atSeconds: 1, src: 'data:text/html;base64,AAAA' }, { atSeconds: 1, src: 'https://evil.example/x.jpg' }] }));
  assert.strictEqual(o.frames.length, 0);
});
test('save then list: the order comes back from storage; saving again keeps one file per order', async () => {
  const s = store();
  const o = O.make({ title: 'Me at the zoo', link: YT, platform: 'youtube' }, 1e12, 0.3);
  await O.save(s.apiRaw, o);
  assert.strictEqual(s.files.length, 1); assert.strictEqual(s.files[0].folder, O.FOLDER); assert.strictEqual(s.files[0].mime, 'application/json');
  const p = O.withPlan(o, { durationSeconds: 8, scenes: [{ start: 0, end: 4 }, { start: 4, end: 8 }], frames: [] }, 1e12 + 9);
  await O.save(s.apiRaw, p);
  assert.strictEqual(s.files.length, 1, 'the older copy was removed');
  const got = await O.list(s.apiRaw, s.fetchFn);
  assert.strictEqual(got.length, 1); assert.strictEqual(got[0].title, 'Me at the zoo'); assert.strictEqual(got[0].scenes.length, 2);
});
test('list skips files that are not valid orders (no empty rows) and other folders; remove deletes the order', async () => {
  const s = store();
  const o = O.make({ title: 'Real one', link: YT, platform: 'youtube' }, 1e12, 0.7);
  await O.save(s.apiRaw, o);
  s.files.push({ id: 'bad', name: 'Broken__rzzzzzz1.json', folder: O.FOLDER, body: '{"v":1}', url: 'https://media.example/m/bad.json', at: 99 });
  s.files.push({ id: 'oth', name: O.fileName(o), folder: 'Other', body: JSON.stringify(o), url: 'https://media.example/m/oth.json', at: 98 });
  const got = await O.list(s.apiRaw, s.fetchFn);
  assert.deepStrictEqual(got.map((x) => x.title), ['Real one']);
  await O.remove(s.apiRaw, o.id);
  assert.deepStrictEqual((await O.list(s.apiRaw, s.fetchFn)).length, 0);
});
test('a failed save reports the storage message', async () => {
  await assert.rejects(O.save(async () => ({ ok: false, status: 403, json: async () => ({ message: 'Not enough space' }) }), O.make({ title: 'T', link: YT }, 1e12, 0.2)), /Not enough space/);
});

test('own video file: an order with no link is kept only for platform "file"; its video is saved beside it and deleted with it', async () => {
  assert.strictEqual(O.make({ title: 'x', link: '' }, 1e12, 0.5), null);
  const s = store();
  const base = s.apiRaw;
  const apiRaw = async (path, opts) => {
    const r = await base(path, opts);
    if (opts && opts.method === 'PUT') { const f = s.files[s.files.length - 1]; if (f.folder === O.VIDEO_FOLDER) return { ok: true, status: 201, json: async () => ({ file: { id: f.id, url: 'https://w.example/m/' + f.id + '.webm' } }) }; }
    return r;
  };
  let o = O.make({ title: 'My clip', link: '', platform: 'file' }, 1e12, 0.2);
  o = O.withPlan(o, { durationSeconds: 2, scenes: [{ start: 0, end: 2 }], frames: [] }, 1e12 + 1);
  o.video = await O.saveVideo(apiRaw, o.id, { size: 10, type: 'video/webm' });
  await O.save(apiRaw, o);
  assert.deepStrictEqual(s.files.map((f) => f.folder).sort(), [O.FOLDER, O.VIDEO_FOLDER].sort());
  const back = O.parse(s.files.find((f) => f.folder === O.FOLDER).body);
  assert.strictEqual(back.video.url, o.video.url);
  assert.strictEqual(O.withPlan(back, { durationSeconds: 2, scenes: [], frames: [] }, 1e12 + 2).video.fid, o.video.fid);
  await O.remove(apiRaw, o.id);
  assert.strictEqual(s.files.length, 0);
});
test('own video file: over 90 MB is refused before anything is sent; a script address is never kept', async () => {
  const s = store();
  await assert.rejects(O.saveVideo(s.apiRaw, 'rabcdef1', { size: 90 * 1024 * 1024 + 1, type: 'video/mp4' }), /over 90 MB/);
  assert.strictEqual(s.calls.length, 0);
  const o = O.parse(JSON.stringify({ v: 1, id: 'rabcdef1', title: 't', link: '', platform: 'file', video: { fid: 'f1', url: 'javascript:alert(1)' } }));
  assert.strictEqual(o.video, undefined);
});

test('a saved file remake with no scene plan is not called "Link checked"; deleting one never takes a video whose id only starts the same', async () => {
  const o = O.make({ title: 'Long clip', link: '', platform: 'file' }, 1e12, 0.6);
  assert.strictEqual(O.statusLabel(o), 'Pictures saved');
  const s = store();
  s.files.push({ id: 'a', folder: O.VIDEO_FOLDER, name: 'rabcdef1.mp4' }, { id: 'b', folder: O.VIDEO_FOLDER, name: 'rabcdef1 (2).mp4' }, { id: 'c', folder: O.VIDEO_FOLDER, name: 'rabcdef12.mp4' });
  await O.remove(s.apiRaw, 'rabcdef1');
  assert.deepStrictEqual(s.files.map((f) => f.id), ['c']);
});
