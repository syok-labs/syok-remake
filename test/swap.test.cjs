'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { planSwaps, describeSwapPlan, runSwaps, TERRITORY_TEXT } = require('../src/swap.js');

const clips = [{ sceneId: 1, videoUrl: 'https://x/a.mp4' }, { sceneId: 2, videoUrl: 'https://x/b.mp4' }, { sceneId: 3 }];
const noSleep = () => Promise.resolve();

test('planSwaps builds the exact router form, in field order, Model A', () => {
  const jobs = planSwaps(clips, 'https://x/char.png');
  assert.strictEqual(jobs.length, 2);
  assert.strictEqual(jobs[0].path, '/v1/effects/modal/h3/swap?model=ref2va');
  assert.deepStrictEqual(Object.keys(jobs[0].form), ['video', 'photo', 'consent', 'territory', 'margin', 'resolution', 'start', 'length']);
  assert.deepStrictEqual(jobs[0].form.video, { url: 'https://x/a.mp4' });
  assert.deepStrictEqual(jobs[0].form.photo, { url: 'https://x/char.png' });
  assert.strictEqual(jobs[0].form.consent, 'yes');
  assert.strictEqual(jobs[0].form.length, '5');
});

test('planSwaps: no character image gives no jobs; length is capped at 6 s', () => {
  assert.deepStrictEqual(planSwaps(clips, ''), []);
  assert.strictEqual(planSwaps(clips, 'c', { length: 30 })[0].form.length, '6');
});

test('describeSwapPlan gives counts only, no price', () => {
  const d = describeSwapPlan(planSwaps(clips, 'c'));
  assert.strictEqual(d.swaps, 2);
  assert.ok(!/\$|\bRM\s?\d|\d\s?USD|price|\bcost/i.test(d.text));
  assert.match(describeSwapPlan([]).text, /No clips/);
});

test('runSwaps rejects unless confirmed === true and makes zero calls', async () => {
  const jobs = planSwaps(clips, 'c');
  for (const v of [undefined, false, 'true', 1]) {
    let calls = 0;
    await assert.rejects(runSwaps(jobs, () => { calls++; return {}; }, v === undefined ? {} : { confirmed: v }), /confirmation/);
    assert.strictEqual(calls, 0);
  }
  await assert.rejects(runSwaps(jobs, () => ({})), /confirmation/);
});

test('runSwaps happy path: swap, status ready, generate, status done, save', async () => {
  const log = [];
  let st = 0;
  const api = async (path, init) => {
    log.push(init.method + ' ' + path);
    if (path.startsWith('/v1/effects/modal/h3/swap')) return { job: 'aaaaaaaaaaaaaaaa' };
    if (path.includes('/status/')) { st++; return st === 1 ? { check: { state: 'running' } } : st === 2 ? { check: { state: 'ready' } } : { check: { state: 'ready' }, swap: { state: 'done' } }; }
    if (path.includes('/generate/')) return { job: 'aaaaaaaaaaaaaaaa' };
    if (path.includes('/save/')) return { url: 'https://r2/x.mp4' };
    throw new Error('unexpected ' + path);
  };
  const r = await runSwaps(planSwaps([clips[0]], 'c'), api, { confirmed: true, sleep: noSleep });
  assert.strictEqual(r[0].ok, true);
  assert.deepStrictEqual(r[0].saved, { url: 'https://r2/x.mp4' });
  assert.strictEqual(log.length, 6);
  assert.ok(log.some((l) => l.startsWith('POST /v1/effects/modal/h3/generate/aaaaaaaaaaaaaaaa')));
});

test('territory block is shown plainly and stops every later clip', async () => {
  let calls = 0;
  const api = async () => { calls++; return { error: 'territory', message: 'x' }; };
  const r = await runSwaps(planSwaps(clips, 'c'), api, { confirmed: true, sleep: noSleep });
  assert.strictEqual(calls, 1);
  assert.strictEqual(r.length, 2);
  assert.ok(r.every((x) => !x.ok && x.error === TERRITORY_TEXT));
  assert.match(TERRITORY_TEXT, /US, EU, UK, South Korea/);
});

test('a failed swap is reported for that clip and the next clip still runs', async () => {
  let n = 0;
  const api = async (path) => {
    if (path.startsWith('/v1/effects/modal/h3/swap')) return ++n === 1 ? { error: 'bad photo' } : { job: 'bbbbbbbbbbbbbbbb' };
    if (path.includes('/status/')) return { check: { state: 'ready' }, swap: { state: 'done' } };
    return { ok: 1 };
  };
  const r = await runSwaps(planSwaps(clips, 'c'), api, { confirmed: true, sleep: noSleep });
  assert.deepStrictEqual([r[0].ok, r[0].error, r[1].ok], [false, 'bad photo', true]);
});

test('a job that never finishes times out instead of hanging', async () => {
  const api = async (path) => (path.includes('/swap') && !path.includes('/status/') ? { job: 'cccccccccccccccc' } : { check: { state: 'running' } });
  const r = await runSwaps(planSwaps([clips[0]], 'c'), api, { confirmed: true, sleep: noSleep, maxPolls: 3 });
  assert.strictEqual(r[0].ok, false);
  assert.match(r[0].error, /too long/);
});

const jobApi = (statuses, calls) => async (path) => {
  calls.push(path);
  if (path.includes('/status/')) { const s = statuses.shift(); if (s instanceof Error) throw s; return s; }
  if (path.includes('/generate/')) return { ok: true };
  if (path.includes('/save/')) return { file: { url: 'u' } };
  return { job: 'dddddddddddddddd' };
};

test('brief failed status reads do not end a running job, and the paid step is asked once', async () => {
  const calls = [];
  const st = [new Error('network'), { error: 'Modal took too long to answer.' }, { check: { state: 'ready' } }, new Error('network'), { swap: { state: 'done' } }];
  const r = await runSwaps(planSwaps([clips[0]], 'c'), jobApi(st, calls), { confirmed: true, sleep: noSleep });
  assert.strictEqual(r[0].ok, true);
  assert.strictEqual(calls.filter((p) => p.includes('/generate/')).length, 1);
});

test('six failed status reads in a row give up, warn that the job may still run, and never start the paid step', async () => {
  const calls = [];
  const r = await runSwaps(planSwaps([clips[0]], 'c'), jobApi(Array.from({ length: 6 }, () => new Error('network')), calls), { confirmed: true, sleep: noSleep });
  assert.strictEqual(r[0].ok, false);
  assert.match(r[0].error, /may still be running/);
  assert.strictEqual(calls.filter((p) => p.includes('/generate/')).length, 0);
});

test('a slow first check of 17 minutes is still waited for', async () => {
  const calls = [];
  const st = Array.from({ length: 204 }, () => ({ check: { state: 'running' } })).concat([{ check: { state: 'ready' } }, { swap: { state: 'done' } }]);
  const r = await runSwaps(planSwaps([clips[0]], 'c'), jobApi(st, calls), { confirmed: true, sleep: noSleep });
  assert.strictEqual(r[0].ok, true);
});

test('the engine\'s own failure message is shown', async () => {
  const calls = [];
  const r = await runSwaps(planSwaps([clips[0]], 'c'), jobApi([{ check: { state: 'error', message: 'No person was found.' } }], calls), { confirmed: true, sleep: noSleep });
  assert.strictEqual(r[0].error, 'No person was found.');
});
