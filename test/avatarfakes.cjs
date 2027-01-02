'use strict';
/* Fakes for "My avatar": a storage, the router, a camera, a recorder, a face tracker and a clock. No network, no camera. */
const { face } = require('./avatarface.cjs');

function storage(o) {
  o = o || {}; let n = 0; const files = [], log = [];
  const apiRaw = async (p, x) => {
    const method = (x && x.method) || 'GET'; log.push(method + ' ' + p.split('?')[0]);
    if (method === 'PUT') {
      if (o.fail && o.fail(p)) return { ok: false, status: 507, json: async () => ({}) };
      const u = new URL('https://s.test' + p), id = 'f' + (++n);
      const f = { id, name: u.searchParams.get('name'), folder: u.searchParams.get('folder'), url: 'https://s.test/' + id, createdAt: n, body: x.body };
      files.push(f); return { ok: true, status: 200, json: async () => ({ file: f }) };
    }
    if (method === 'DELETE') { const id = p.split('/').pop(), i = files.findIndex((f) => f.id === id); if (i >= 0) files.splice(i, 1); return { ok: true, status: 200 }; }
    return { ok: true, status: 200, json: async () => ({ files }) };
  };
  const fetch = async (url) => { const f = files.find((x) => x.url === url); return { ok: true, text: async () => String(f && f.body), blob: async () => new Blob(['mp4'], { type: 'video/mp4' }), arrayBuffer: async () => new ArrayBuffer(8) }; };
  const saved = () => files.filter((f) => f.folder === 'Syok Remake avatar').map((f) => JSON.parse(f.body));
  return { apiRaw, fetch, files, log, saved };
}

const httpError = (status, message, data) => Object.assign(new Error(message || 'x'), { status, data: data || { error: message } });
const DONE = { kind: 'lips', check: { state: 'ready' }, swap: { state: 'done' } };
/** routes: { health, post, status (a list or a function), save, del } */
function router(routes) {
  routes = routes || {}; const calls = [];
  const give = async (v, x) => { if (typeof v === 'function') v = await v(x); if (v instanceof Error) throw v; return v; };
  let at = 0;
  const api = async (p, x) => {
    const method = (x && x.method) || 'GET'; calls.push({ p, method, body: x && x.body, headers: (x && x.headers) || {} });
    if (p === '/v1/effects/modal/lips/health') return give(routes.health || { lips: { ready: true, seconds: 15 } });
    if (p === '/v1/effects/modal/lips') return give(routes.post || { job: 'abcdef0123456789', state: 'queued' }, x);
    if (p.startsWith('/v1/effects/modal/lips/status/')) { const s = routes.status; return give(Array.isArray(s) ? s[Math.min(at++, s.length - 1)] : s || DONE); }
    if (p.startsWith('/v1/effects/modal/lips/save/')) return give(routes.save || { file: { url: 'https://s.test/out.mp4', name: 'out.mp4' } });
    if (p.startsWith('/v1/effects/modal/lips/job/')) return give(routes.del || { ok: true });
    if (p === '/v1/keys/free-only') return give(routes.free || { ok: true, voices: true });
    if (p === '/v1/voice/say') return give(routes.say || { free: true, label: 'Google Gemini', clips: ['data:audio/wav;base64,QUJD'] });
    throw httpError(404, 'Not found');
  };
  const posts = () => calls.filter((c) => c.method === 'POST' && c.p === '/v1/effects/modal/lips');
  return { api, calls, posts };
}

const audioBuffer = (seconds, level, rate) => { rate = rate || 24000; const d = new Float32Array(Math.round(rate * seconds)).fill(level === undefined ? 0.3 : level); return { sampleRate: rate, numberOfChannels: 1, duration: seconds, getChannelData: () => d }; };

/** A clock whose timers run when it is moved on. */
function clock() {
  let t = 1000, n = 0; const timers = new Map();
  return {
    now: () => t, later: (fn, ms) => { timers.set(++n, { at: t + ms, fn }); return n; }, clear: (id) => timers.delete(id),
    async run(ms) {
      const end = t + ms;
      for (;;) {
        await new Promise((r) => setImmediate(r));
        let next = null; for (const [id, x] of timers) if (x.at <= end && (!next || x.at < next[1].at)) next = [id, x];
        if (!next) break; timers.delete(next[0]); t = Math.max(t, next[1].at); next[1].fn();
      }
      t = end;
    }
  };
}

/** Camera, recorder and face tracker. `rig.pose` says what the tracker sees: front, left, right, up, none. */
function camera(o) {
  o = o || {};
  const rig = { pose: 'front', tracks: [], recorders: [], asked: [], detected: 0, loads: 0 };
  rig.live = () => rig.tracks.filter((t) => !t.stopped).length;
  rig.getMedia = async (c) => {
    rig.asked.push(c); if (o.deny) throw Object.assign(new Error('x'), { name: o.deny });
    const tracks = (c.video ? [1, 2] : [1]).map(() => { const t = { stopped: false, stop() { t.stopped = true; } }; rig.tracks.push(t); return t; });
    return { getTracks: () => tracks };
  };
  rig.Recorder = class { constructor(stream, opts) { this.opts = opts; this.mimeType = opts.mimeType || ''; this.state = 'inactive'; rig.recorders.push(this); }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; setImmediate(() => { if (this.ondataavailable) this.ondataavailable({ data: new Blob(['x'.repeat(10)]) }); if (this.onstop) this.onstop(); }); } };
  const poses = { front: {}, left: { left: 30 }, right: { left: -30 }, up: { up: 25 } };
  rig.loadTracker = async () => { rig.loads++; if (o.noTracker) throw new Error('blocked'); return { detect: () => { rig.detected++; return rig.pose === 'none' ? [] : [face(poses[rig.pose])]; } }; };
  return rig;
}
/** Waits until every locking or unlocking that was started is over (they run beside the test, so a fixed time is never sure). */
let locking = 0; const subtle = Object.getPrototypeOf(globalThis.crypto.subtle);
for (const k of ['importKey', 'encrypt', 'decrypt', 'digest']) { const real = subtle[k]; subtle[k] = function () { locking++; return real.apply(this, arguments).finally(() => { locking--; }); }; }
async function settle() { for (let quiet = 0; quiet < 30;) { await new Promise((r) => setImmediate(r)); quiet = locking ? 0 : quiet + 1; } }
module.exports = { settle, storage, router, httpError, audioBuffer, clock, camera, DONE };
