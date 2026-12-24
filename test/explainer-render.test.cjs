'use strict';
const test = require('node:test'), assert = require('node:assert');
const R = require('../src/explainer-render.js');
const styles = require('../src/explainer-styles.js');
const sid = styles[0].id;
const idea = 'Most people lose money on subscriptions they forgot about. The average household pays for four unused services. Cancel them in ten minutes and keep the savings. Here is how to find each one.';
const mkWords = (n) => Array.from({ length: n }, (_, i) => 'w' + i).join(' ');
const aiJson = (nBeats, perBeat) => JSON.stringify({ beats: Array.from({ length: nBeats }, (_, i) => ({ line: mkWords(perBeat), visual: 'shot ' + i })) });
const P = { idea, style: 'Clean Vector Explainer', aspect: '16:9', durationSec: 20 }; // target 50 words

/* ---- buildRenderRequest ---- */
const good = { styleId: sid, aspect: '16:9', mode: 'asis', script: '', voice: true, fps: 30 };
test('buildRenderRequest returns all-string inputs', () => {
  const r = R.buildRenderRequest(good, styles);
  assert.deepStrictEqual(r, { style: sid, aspect: '16:9', mode: 'asis', script: '', voice: 'true', fps: '30' });
  const c = R.buildRenderRequest({ ...good, mode: 'custom', script: 'Hello there.', voice: false, fps: 24, aspect: '9:16' }, styles);
  assert.deepStrictEqual(c, { style: sid, aspect: '9:16', mode: 'custom', script: 'Hello there.', voice: 'false', fps: '24' });
  for (const v of Object.values(c)) assert.strictEqual(typeof v, 'string');
});
test('buildRenderRequest validation errors are plain English', () => {
  const bad = (patch, re) => assert.throws(() => R.buildRenderRequest({ ...good, ...patch }, styles), re);
  bad({ styleId: 'nope' }, /film styles/);
  bad({ aspect: '1:1' }, /16:9/);
  bad({ fps: 60 }, /24 or 30/);
  bad({ mode: 'weird' }, /Mode must be/);
  bad({ voice: 'yes' }, /Voice must be/);
  bad({ mode: 'custom', script: '   ' }, /needs a script/);
  bad({ mode: 'custom', script: 'x'.repeat(4001) }, /limit is 4000/);
  assert.doesNotThrow(() => R.buildRenderRequest({ ...good, mode: 'custom', script: 'x'.repeat(4000) }, styles));
  assert.throws(() => R.buildRenderRequest(good, []), /film styles/);
});

/* ---- enhanceOffline ---- */
test('enhanceOffline: no network, short hook, timed beats, source offline', () => {
  const r = R.enhanceOffline(P);
  assert.strictEqual(r.source, 'offline');
  assert.ok(r.beats.length >= 3);
  assert.strictEqual(r.beats[0].startSec, 0);
  assert.ok(r.beats[0].line.split(' ').length <= 8);
  assert.strictEqual(r.beats[r.beats.length - 1].endSec, 20);
  for (let i = 1; i < r.beats.length; i++) assert.strictEqual(r.beats[i].startSec, r.beats[i - 1].endSec);
  assert.strictEqual(r.wordCount, r.script.split(' ').length);
  assert.ok(r.warnings.some((w) => /Offline draft/.test(w)));
});
test('enhanceOffline strips HTML and rejects empty / bad length', () => {
  const r = R.enhanceOffline({ ...P, idea: '<b>Bold</b> claim here. <script>alert(1)</script> Next point.' });
  assert.ok(!/[<>]/.test(JSON.stringify(r)));
  assert.throws(() => R.enhanceOffline({ ...P, idea: '  ' }), /idea/);
  assert.throws(() => R.enhanceOffline({ ...P, durationSec: 2 }), /Length/);
});
test('enhanceOffline warns when the idea is too short and trims when too long', () => {
  assert.ok(R.enhanceOffline({ ...P, idea: 'Short idea.' }).warnings.some((w) => /short/.test(w)));
  const long = R.enhanceOffline({ ...P, idea: Array(40).fill('This is a sentence with eight words in it.').join(' ') });
  assert.ok(long.wordCount <= 50);
  assert.ok(long.warnings.some((w) => /cut/.test(w)));
});

/* ---- enhancePrompt ---- */
test('enhancePrompt uses AI output (fences stripped) when word count is within 15%', async () => {
  const calls = [];
  const chat = async (m) => { calls.push(m); return '```json\n' + aiJson(5, 10) + '\n```'; };
  const r = await R.enhancePrompt(P, { chat });
  assert.strictEqual(r.source, 'ai'); assert.strictEqual(calls.length, 1);
  assert.strictEqual(r.wordCount, 50); assert.strictEqual(r.beats.length, 5);
  assert.deepStrictEqual(r.warnings, []);
  assert.strictEqual(r.beats[4].endSec, 20);
  assert.match(calls[0][1].content, /50 words/);
});
const beatsOf = (counts) => JSON.stringify({ beats: counts.map((n, i) => ({ line: mkWords(n), visual: 'v' + i })) });
test('enhancePrompt: 43 words (-14%) passes, 42 (-16%) is repaired once', async () => {
  let n = 0;
  const ok = await R.enhancePrompt(P, { chat: async () => { n++; return beatsOf([8, 9, 9, 9, 8]); } });
  assert.strictEqual(ok.source, 'ai'); assert.strictEqual(ok.wordCount, 43); assert.strictEqual(n, 1);
  const replies = [beatsOf([8, 9, 9, 8, 8]), beatsOf([10, 10, 10, 10, 10])]; let k = 0;
  const fixed = await R.enhancePrompt(P, { chat: async (m) => { if (k) assert.match(m[1].content, /had 42 words/); return replies[k++]; } });
  assert.strictEqual(fixed.source, 'ai'); assert.strictEqual(fixed.wordCount, 50); assert.strictEqual(k, 2);
  assert.ok(fixed.warnings.some((w) => /rewritten once/.test(w)));
});
test('enhancePrompt falls back offline when AI stays off-target, is not JSON, or throws', async () => {
  const off = await R.enhancePrompt(P, { chat: async () => aiJson(5, 4) });
  assert.strictEqual(off.source, 'offline'); assert.match(off.warnings[0], /AI step skipped/);
  const junk = await R.enhancePrompt(P, { chat: async () => 'Sure! Here is your script.' });
  assert.strictEqual(junk.source, 'offline');
  const boom = await R.enhancePrompt(P, { chat: async () => { throw new Error('rate limited'); } });
  assert.strictEqual(boom.source, 'offline'); assert.match(boom.warnings[0], /rate limited/);
  assert.strictEqual((await R.enhancePrompt(P, {})).source, 'offline');
  assert.strictEqual((await R.enhancePrompt(P)).source, 'offline');
});
test('enhancePrompt repairs JSON wrapped in prose and never returns HTML', async () => {
  const body = JSON.stringify({ beats: [1, 2, 3, 4, 5].map((i) => ({ line: '<b>' + mkWords(10) + '</b><img src=x onerror=1>', visual: '<i>v</i>' + i })) });
  const r = await R.enhancePrompt(P, { chat: async () => 'Here you go: ' + body + ' Enjoy!' });
  assert.strictEqual(r.source, 'ai');
  assert.ok(!/[<>]/.test(JSON.stringify(r)));
});
test('enhancePrompt rejects bad input with plain English', async () => {
  await assert.rejects(R.enhancePrompt({ ...P, idea: '' }, {}), /idea/);
  await assert.rejects(R.enhancePrompt({ ...P, durationSec: 9999 }, {}), /Length/);
});

/* ---- GitHub dispatch ---- */
const jres = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const inputs = R.buildRenderRequest(good, styles);
test('dispatchRender sends the exact request and never logs the token', async () => {
  const seen = [];
  const fetch = async (u, o) => { seen.push([u, o]); return jres(204, null); };
  const r = await R.dispatchRender(inputs, { token: 'T0KEN', fetch, now: () => 1000 });
  assert.strictEqual(r.dispatchedAt, 1000); assert.strictEqual(r.repo, 'syok-labs/syok-remake');
  const [url, o] = seen[0];
  assert.strictEqual(url, 'https://api.github.com/repos/syok-labs/syok-remake/actions/workflows/render.yml/dispatches');
  assert.strictEqual(o.method, 'POST');
  assert.strictEqual(o.headers.Authorization, 'Bearer T0KEN');
  assert.deepStrictEqual(JSON.parse(o.body), { ref: 'main', inputs });
  assert.ok(!JSON.stringify(r).includes('T0KEN'));
});
test('dispatchRender: 401/403/404/422 messages, missing token, bad repo', async () => {
  const run = (status) => R.dispatchRender(inputs, { token: 't', fetch: async () => jres(status, {}) });
  await assert.rejects(run(401), /did not accept the token/);
  await assert.rejects(run(403), /Actions write permission/);
  await assert.rejects(run(404), /render\.yml/);
  await assert.rejects(run(422), /inputs/);
  await assert.rejects(run(500), /500/);
  await assert.rejects(R.dispatchRender(inputs, { fetch: async () => jres(204) }), /No GitHub token/);
  await assert.rejects(R.dispatchRender(inputs, { token: 't', fetch: async () => jres(204), repo: 'bad repo' }), /owner\/name/);
  let called = false;
  await R.dispatchRender(inputs, { token: 't', repo: 'me/other', fetch: async (u) => { called = u.includes('/repos/me/other/'); return jres(204); } });
  assert.ok(called);
});
test('findRun picks the newest run after dispatch, retrying with injected sleep', async () => {
  const t0 = Date.parse('2026-12-24T10:00:10Z'); let n = 0; const sleeps = [];
  const fetch = async (u) => {
    assert.match(u, /actions\/runs\?event=workflow_dispatch&per_page=5$/);
    n++;
    if (n === 1) return jres(200, { workflow_runs: [{ id: 1, created_at: '2026-12-24T09:00:00Z', html_url: 'old' }] });
    return jres(200, { workflow_runs: [
      { id: 1, created_at: '2026-12-24T09:00:00Z', html_url: 'old' },
      { id: 7, created_at: '2026-12-24T10:00:12Z', html_url: 'u7' },
      { id: 8, created_at: '2026-12-24T10:00:20Z', html_url: 'u8' }] });
  };
  const r = await R.findRun({ token: 't', fetch, dispatchedAt: t0, sleep: async (ms) => { sleeps.push(ms); } });
  assert.deepStrictEqual(r, { runId: 8, url: 'u8' }); assert.strictEqual(sleeps.length, 1);
  await assert.rejects(R.findRun({ token: 't', fetch: async () => jres(200, { workflow_runs: [] }), dispatchedAt: t0, tries: 2, sleep: async () => {} }), /Actions tab/);
  await assert.rejects(R.findRun({ token: 't', fetch: async () => jres(404, {}), dispatchedAt: t0 }), /404/);
});
test('pollRun and releaseLink flow', async () => {
  const fetch = async (u) => {
    if (u.endsWith('/actions/runs/8')) return jres(200, { status: 'completed', conclusion: 'success', html_url: 'u8' });
    if (u.endsWith('/releases/tags/render-8')) return jres(200, { assets: [{ name: 'notes.txt', browser_download_url: 'x.txt' }, { name: 'film.MP4', browser_download_url: 'https://dl/film.mp4' }] });
    if (u.endsWith('/releases/tags/render-9')) return jres(200, { assets: [{ name: 'a.txt' }] });
    return jres(404, {});
  };
  assert.deepStrictEqual(await R.pollRun(8, { token: 't', fetch }), { status: 'completed', conclusion: 'success', url: 'u8' });
  assert.strictEqual(await R.releaseLink(8, { token: 't', fetch }), 'https://dl/film.mp4');
  await assert.rejects(R.releaseLink(9, { token: 't', fetch }), /no \.mp4/);
  await assert.rejects(R.releaseLink(10, { token: 't', fetch }), /404/);
  const q = await R.pollRun(5, { token: 't', fetch: async () => jres(200, { status: 'in_progress', conclusion: null, html_url: 'u' }) });
  assert.deepStrictEqual(q, { status: 'in_progress', conclusion: null, url: 'u' });
});
test('costNote wording', () => {
  assert.strictEqual(R.costNote('asis'), 'Free: runs on GitHub Actions in your public repo.');
  assert.strictEqual(R.costNote('custom'), 'Uses your own Syok key for one script rewrite (a few cents at most) plus the free render.');
});
