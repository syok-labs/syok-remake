const test = require('node:test'); const assert = require('node:assert');
const { planClips, describePlan, runClips } = require('../src/pipeline.js');
const scenes = [{ id: 's1', start: 0, end: 5 }, { id: 's2', start: 5, end: 10 }, { id: 's3', start: 10, end: 15 }];
const frames = [{ src: 'data:image/jpeg;base64,AA' }, { src: 'data:image/jpeg;base64,BB' }];
test('planClips: scene i starts on frame i and ends on frame i+1 when there is one; scenes with no frame are skipped', () => {
  const j = planClips(scenes, frames, { prompt: 'x'.repeat(900) });
  assert.strictEqual(j.length, 2);
  assert.strictEqual(j[0].body.endImageUrl, frames[1].src);
  assert.strictEqual(j[1].body.endImageUrl, undefined);
  assert.strictEqual(j[0].body.duration, 5);
  assert.strictEqual(j[0].body.prompt.length, 700);
});
test('describePlan: counts only, never a made-up price', () => {
  const d = describePlan(planClips(scenes, frames));
  assert.strictEqual(d.clips, 2); assert.strictEqual(d.seconds, 10);
  assert.ok(!/\$|RM|USD/.test(d.text));
});
test('runClips refuses without confirmed:true and makes no call', async () => {
  let n = 0;
  await assert.rejects(runClips(planClips(scenes, frames), async () => { n++; }, {}), /confirmation/);
  await assert.rejects(runClips(planClips(scenes, frames), async () => { n++; }, { confirmed: 'yes' }), /confirmation/);
  assert.strictEqual(n, 0);
});
test('runClips with confirmation starts each clip, polls, and reports done / failed / not started per scene', async () => {
  const calls = []; let polls = 0;
  const api = async (p, o) => {
    calls.push(p);
    if (p === '/v1/qwen/video') return calls.filter((c) => c === p).length === 1 ? { taskId: 'task-aaaaaaaa' } : { error: 'no key' };
    polls++; return polls < 2 ? { state: 'working' } : { state: 'done', videoUrl: 'https://x/v.mp4' };
  };
  const r = await runClips(planClips(scenes, frames), api, { confirmed: true, sleep: async () => {}, pollMs: 1 });
  assert.deepStrictEqual(r.map((x) => x.ok), [true, false]);
  assert.strictEqual(r[0].videoUrl, 'https://x/v.mp4');
  assert.strictEqual(r[1].error, 'no key');
});
test('runClips gives up on a clip that never finishes', async () => {
  const api = async (p) => (p === '/v1/qwen/video' ? { taskId: 'task-bbbbbbbb' } : { state: 'working' });
  const r = await runClips(planClips(scenes, frames).slice(0, 1), api, { confirmed: true, sleep: async () => {}, maxPolls: 3 });
  assert.strictEqual(r[0].ok, false); assert.match(r[0].error, /too long/);
});
