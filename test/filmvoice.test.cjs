const { test } = require('node:test'); const assert = require('node:assert');
const V = require('../src/filmvoice.js'), F = require('../src/film.js');
const R = 24000;
// Makes "speech": tone for each sentence (seconds), pauses between; inner = a short breath inside each sentence.
function rec(says, gap, inner, noise) { const o = []; let seed = 7; const hiss = () => (noise ? ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * noise : 0); const sil = (s) => { for (let i = 0; i < s * R; i++) o.push(hiss()); }, tone = (s) => { for (let i = 0; i < s * R; i++) o.push(Math.sin(i / 8) * 0.4 + hiss()); };
  sil(0.3); says.forEach((s, i) => { if (i) sil(Array.isArray(gap) ? gap[i - 1] : gap); if (inner) { tone(s * 0.4); sil(inner); tone(s * 0.6); } else tone(s); }); sil(0.4); return Float32Array.from(o); }
const L = (a) => a.map((n) => 'x'.repeat(n)); const lens = (c) => c.map((s) => +(s[1] - s[0]).toFixed(1));
test('one recording is cut at its long pauses, not at the short breaths inside a sentence', () => {
  assert.deepStrictEqual(lens(V.cut(rec([2, 1, 3, 1.5], 0.9, 0.25), R, L([30, 15, 45, 22]))), [2.3, 1.3, 3.3, 1.8]);
  assert.deepStrictEqual(lens(V.cut(rec([2, 1, 3], 0.7, 0, 0.004), R, L([30, 15, 45]))), [2, 1, 3], 'a little hiss does not matter');
});
test('when a breath is as long as a pause, the written length decides', () => {
  assert.deepStrictEqual(lens(V.cut(rec([4, 1, 4], 0.5, 0.5), R, L([60, 15, 60]))), [4.5, 1.5, 4.5]);
});
test('no sound, or fewer pauses than sentences, gives null and never a wrong cut', () => {
  assert.strictEqual(V.cut(new Float32Array(R), R, L([5, 5])), null); assert.strictEqual(V.cut(rec([5], 0), R, L([10, 10, 10])), null);
  assert.deepStrictEqual(lens(V.cut(rec([2], 0), R, L([10]))), [2]);
});
const film = () => F.readPlan(JSON.stringify({ title: 'Fruit', look: 'pop', pictures: [{ name: 'durian', draw: 'green' }], scenes: [{ kind: 'title', seconds: 3, say: 'Hello there', big: 'Guess' }, { kind: 'question', seconds: 4, say: 'Spiky and smelly', big: 'One?', picture: 0 }, { kind: 'reveal', seconds: 3, say: 'The king of fruits.', big: "It's a durian!", picture: 0 }] }), { seconds: 15 });
test('scenes grow to fit their sentence, others keep their time, and the film on screen is not changed', () => {
  const f = film(), was = JSON.stringify(f), g = V.fit(f, [9, 0.5, 0]); assert.strictEqual(JSON.stringify(f), was);
  assert.ok(g.scenes[0].end - g.scenes[0].start >= 9.7); assert.ok(Math.abs((g.scenes[1].end - g.scenes[1].start) - (f.scenes[1].end - f.scenes[1].start)) < 0.04);
  assert.strictEqual(g.seconds, g.scenes[2].end); assert.ok(Math.abs(g.seconds * 30 - Math.round(g.seconds * 30)) < 1e-6); assert.throws(() => V.fit(f, [130, 0, 0]), /two minutes/);
});
test('an answer scene says the answer, once', () => {
  const f = film(); assert.deepStrictEqual(V.script(f), ['Hello there', 'Spiky and smelly', "It's a durian! The king of fruits."]);
  f.scenes[2].say = 'Yes, durian it is.'; assert.strictEqual(V.script(f)[2], 'Yes, durian it is.'); f.scenes[0].say = ''; assert.strictEqual(V.script(f)[0], 'Guess');
  f.scenes[0].say = '[music]'; assert.strictEqual(V.script(f)[0], '', 'nothing to say, like in the router'); f.scenes[0].say = 'Hi <laugh> you'; assert.strictEqual(V.script(f)[0], 'Hi you');
});
const buf = (x) => ({ sampleRate: R, numberOfChannels: 1, duration: x.length / R, getChannelData: () => x });
test('every sentence starts inside its own scene, and none runs into the next', async () => {
  const f = film(), lines = V.script(f); lines[1] = '';
  const r = await V.place(f, lines, ['a'], true, async () => buf(rec([2, 6], 0.9)));
  assert.strictEqual(r.parts.length, 2); [0, 2].forEach((s, k) => { const p = r.parts[k], sc = r.film.scenes[s]; assert.ok(p.at > sc.start && p.at + p.data.length / p.rate <= sc.end + 0.001); });
  const e = await V.place(f, V.script(f), ['a', 'b', 'c'], false, async () => buf(rec([1], 0))); assert.strictEqual(e.parts.length, 3);
  await assert.rejects(V.place(f, V.script(f), ['a'], true, async () => buf(new Float32Array(R))), /pauses/);
});
test('own recording: the film grows to its length; too long or empty is refused', () => {
  const f = film(), r = V.own(f, buf(rec([20], 0)), F.retime); assert.ok(r.film.seconds >= 20.7 && Number.isInteger(r.film.seconds)); assert.strictEqual(r.film.scenes.at(-1).end, r.film.seconds); assert.strictEqual(f.seconds, 15);
  assert.throws(() => V.own(f, buf({ length: R * 121 })), /two minutes/); assert.throws(() => V.own(f, buf({ length: 100 })), /empty/);
});
test('language codes', () => { assert.strictEqual(V.code('Bahasa Melayu'), 'ms'); assert.strictEqual(V.code('\u4E2D\u6587 (Chinese)'), 'zh'); assert.strictEqual(V.code('?'), 'en'); });
