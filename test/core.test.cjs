'use strict';
const test = require('node:test');
const assert = require('node:assert');
const core = require('../src/core.js');

const {
  parsePostLink, planScenes, maxSceneSecFor, framePlan, CHECKLIST, gradeScene, MAX_REDOS,
  newSceneState, recordCheck, canRedo, useRedo, needsSideBySide, keepAnyway,
  canApprove, canPasteAudio, sceneCostCount
} = core;

const allTrue = { shot: true, position: true, colour: true, text: true };
const failing = (s) => recordCheck(s, gradeScene({ ...allTrue, colour: false }));
const passing = (s) => recordCheck(s, gradeScene(allTrue));
const exhausted = () => {
  let s = newSceneState(1);
  s = failing(s); s = useRedo(s);
  s = failing(s); s = useRedo(s);
  return failing(s);
};
const state = (status) => ({ ...newSceneState(1), status });

/* ---------- parsePostLink ---------- */

test('parsePostLink recognises platforms', () => {
  const cases = [
    ['https://youtu.be/abc', 'youtube'],
    ['https://www.youtube.com/watch?v=abc', 'youtube'],
    ['https://m.youtube.com/shorts/abc', 'youtube'],
    ['https://www.tiktok.com/@a/video/1', 'tiktok'],
    ['https://vm.tiktok.com/xyz', 'tiktok'],
    ['https://www.instagram.com/reel/abc/', 'instagram'],
    ['https://x.com/a/status/1', 'x'],
    ['https://twitter.com/a/status/1', 'x'],
    ['https://mobile.twitter.com/a/status/1', 'x'],
    ['https://www.facebook.com/watch/?v=1', 'facebook'],
    ['https://fb.watch/abc', 'facebook'],
    ['http://example.com/post', 'other']
  ];
  for (const [url, platform] of cases) {
    const r = parsePostLink(url);
    assert.strictEqual(r.ok, true, url);
    assert.strictEqual(r.platform, platform, url);
  }
});

test('parsePostLink does not match look-alike domains', () => {
  assert.strictEqual(parsePostLink('https://notyoutube.com/x').platform, 'other');
  assert.strictEqual(parsePostLink('https://youtube.com.evil.example/x').platform, 'other');
  assert.strictEqual(parsePostLink('https://fakex.com/x').platform, 'other');
});

test('parsePostLink trims whitespace and accepts http', () => {
  const r = parsePostLink('   http://youtu.be/abc \n');
  assert.deepStrictEqual([r.ok, r.platform], [true, 'youtube']);
});

test('parsePostLink rejects empty and non-string input', () => {
  for (const v of ['', '   ', null, undefined, 42, {}]) {
    const r = parsePostLink(v);
    assert.strictEqual(r.ok, false);
    assert.ok(typeof r.reason === 'string' && r.reason.length > 0);
  }
});

test('parsePostLink rejects non-http(s) schemes and junk', () => {
  for (const v of ['ftp://youtu.be/a', 'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,hi', 'youtu.be/abc', 'not a url']) {
    const r = parsePostLink(v);
    assert.strictEqual(r.ok, false, v);
    assert.ok(r.reason.length > 0, v);
  }
});

test('parsePostLink rejects localhost, .localhost and .local', () => {
  for (const v of ['http://localhost/a', 'http://localhost:3000/a', 'http://LOCALHOST./a', 'http://app.localhost/a', 'http://printer.local/a']) {
    assert.strictEqual(parsePostLink(v).ok, false, v);
  }
});

test('parsePostLink rejects private and loopback IPs', () => {
  const bad = [
    'http://127.0.0.1/a', 'http://127.255.255.254/a', 'http://10.0.0.5/a', 'http://10.255.1.1/a',
    'http://192.168.1.1/a', 'http://172.16.0.1/a', 'http://172.20.5.5/a', 'http://172.31.255.255/a',
    'http://169.254.169.254/latest/meta-data', 'http://[::1]/a', 'http://[::1]:8080/a',
    'http://[::ffff:127.0.0.1]/a', 'http://[fd00::1]/a', 'http://[fe80::1]/a'
  ];
  for (const v of bad) {
    const r = parsePostLink(v);
    assert.strictEqual(r.ok, false, v);
    assert.ok(r.reason.length > 0, v);
  }
});

test('parsePostLink allows public IPs next to the private ranges', () => {
  for (const v of ['http://172.15.0.1/a', 'http://172.32.0.1/a', 'http://192.169.1.1/a', 'http://11.0.0.1/a', 'http://8.8.8.8/a', 'http://169.255.0.1/a']) {
    const r = parsePostLink(v);
    assert.strictEqual(r.ok, true, v);
    assert.strictEqual(r.platform, 'other', v);
  }
});

/* ---------- planScenes ---------- */

const covers = (scenes, dur) => {
  assert.strictEqual(scenes[0].start, 0);
  assert.strictEqual(scenes[scenes.length - 1].end, dur);
  scenes.forEach((s, i) => {
    assert.strictEqual(s.id, i + 1);
    if (i > 0) assert.strictEqual(s.start, scenes[i - 1].end, 'no gaps');
    assert.ok(s.end > s.start);
  });
};

test('planScenes with no cuts is one scene', () => {
  assert.deepStrictEqual(planScenes(5, []), [{ id: 1, start: 0, end: 5 }]);
  assert.deepStrictEqual(planScenes(5), [{ id: 1, start: 0, end: 5 }]);
});

test('planScenes splits at cuts and numbers from 1', () => {
  assert.deepStrictEqual(planScenes(10, [4]), [
    { id: 1, start: 0, end: 4 },
    { id: 2, start: 4, end: 10 }
  ]);
});

test('planScenes handles unsorted and duplicate cuts', () => {
  const a = planScenes(12, [8, 4, 4, 8, 4.04]);
  const b = planScenes(12, [4, 8]);
  assert.deepStrictEqual(a, b);
  assert.strictEqual(a.length, 3);
  covers(a, 12);
});

test('planScenes ignores cuts at or outside 0..duration and junk', () => {
  const r = planScenes(6, [0, -1, 6, 7, 100, NaN, Infinity, 'x', null, 3]);
  assert.deepStrictEqual(r, [{ id: 1, start: 0, end: 3 }, { id: 2, start: 3, end: 6 }]);
});

test('planScenes merges a scene shorter than 1.0s into its neighbour', () => {
  // middle short scene (0.5s) merges into the shorter neighbour (next: 2.5s < 3s)
  assert.deepStrictEqual(planScenes(6, [3, 3.5]), [{ id: 1, start: 0, end: 3 }, { id: 2, start: 3, end: 6 }]);
  // previous neighbour is shorter (2s < 3.5s) -> merges backward
  assert.deepStrictEqual(planScenes(6, [2, 2.5]), [{ id: 1, start: 0, end: 2.5 }, { id: 2, start: 2.5, end: 6 }]);
  // tie (3s each side) -> previous
  assert.deepStrictEqual(planScenes(6.5, [3, 3.5]), [{ id: 1, start: 0, end: 3.5 }, { id: 2, start: 3.5, end: 6.5 }]);
  // first scene short -> merges forward
  assert.deepStrictEqual(planScenes(6, [0.5]), [{ id: 1, start: 0, end: 6 }]);
  // last scene short -> merges backward
  assert.deepStrictEqual(planScenes(6, [5.5]), [{ id: 1, start: 0, end: 6 }]);
  // exactly 1.0s is kept
  assert.deepStrictEqual(planScenes(6, [1]), [{ id: 1, start: 0, end: 1 }, { id: 2, start: 1, end: 6 }]);
});

test('planScenes merges chains of short scenes with no gaps', () => {
  const r = planScenes(10, [2, 2.3, 2.6, 2.9]);
  covers(r, 10);
  r.forEach((s) => assert.ok(s.end - s.start >= 1 - 1e-9));
});

test('planScenes keeps a lone scene even if shorter than 1.0s', () => {
  assert.deepStrictEqual(planScenes(0.5, []), [{ id: 1, start: 0, end: 0.5 }]);
});

test('planScenes splits scenes longer than 8.0s into equal parts', () => {
  assert.deepStrictEqual(planScenes(8, []), [{ id: 1, start: 0, end: 8 }]); // exactly 8 stays
  assert.deepStrictEqual(planScenes(10, []), [{ id: 1, start: 0, end: 5 }, { id: 2, start: 5, end: 10 }]);
  const r = planScenes(24, []);
  assert.strictEqual(r.length, 3);
  r.forEach((s) => assert.strictEqual(s.end - s.start, 8));
  const odd = planScenes(17, []);
  assert.strictEqual(odd.length, 3);
  covers(odd, 17);
  odd.forEach((s) => assert.ok(s.end - s.start <= 8.0001));
  const sizes = odd.map((s) => Math.round((s.end - s.start) * 10));
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, 'parts equal to within 0.1s');
});

test('planScenes rounds times to 0.1', () => {
  const r = planScenes(10.04, [3.33, 3.34]);
  covers(r, 10);
  r.forEach((s) => {
    assert.strictEqual(s.start, Math.round(s.start * 10) / 10);
    assert.strictEqual(s.end, Math.round(s.end * 10) / 10);
  });
  assert.deepStrictEqual(planScenes(10, [3.33]).map((s) => s.end), [3.3, 10]);
});

test('planScenes accepts 180 and throws above it', () => {
  const r = planScenes(180, []);
  covers(r, 180);
  assert.strictEqual(r.length, 23); // ceil(180/8)
  r.forEach((s) => assert.ok(s.end - s.start <= 8.0001));
  assert.throws(() => planScenes(181, []), /exceed/);
  assert.throws(() => planScenes(180.1, []), /exceed/);
});

test('planScenes throws for bad durations', () => {
  for (const v of [0, -5, NaN, Infinity, '10', null, undefined, {}]) {
    assert.throws(() => planScenes(v, []), Error, String(v));
  }
});

test('planScenes always covers 0..duration with no gaps (sweep)', () => {
  for (const dur of [1, 3.7, 9, 25.5, 60, 180]) {
    const cuts = [0.5, 1.2, 5, 5, 9.9, 14, 30, 59.95];
    const r = planScenes(dur, cuts);
    covers(r, dur);
    r.forEach((s) => assert.ok(s.end - s.start <= 8.0001));
  }
});

/* ---------- framePlan ---------- */

test('framePlan gives first/last frame times', () => {
  assert.deepStrictEqual(framePlan([{ id: 1, start: 0, end: 4 }, { id: 2, start: 4, end: 10.5 }]), [
    { id: 1, firstAt: 0.1, lastAt: 3.9 },
    { id: 2, firstAt: 4.1, lastAt: 10.4 }
  ]);
});

test('framePlan rounds to 0.1 and works on planScenes output', () => {
  const plan = framePlan(planScenes(20, [7]));
  plan.forEach((p) => {
    assert.strictEqual(p.firstAt, Math.round(p.firstAt * 10) / 10);
    assert.strictEqual(p.lastAt, Math.round(p.lastAt * 10) / 10);
    assert.ok(p.firstAt <= p.lastAt);
  });
  assert.strictEqual(plan[0].firstAt, 0.1);
});

test('framePlan keeps firstAt <= lastAt for very short scenes, inside the scene', () => {
  for (const [start, end] of [[0, 0.1], [0, 0.2], [0, 0.5], [3, 3.1], [2, 2.15]]) {
    const [p] = framePlan([{ id: 9, start, end }]);
    assert.strictEqual(p.id, 9);
    assert.ok(p.firstAt <= p.lastAt, `${start}-${end}`);
    assert.ok(p.firstAt >= start && p.lastAt <= end, `${start}-${end}`);
  }
  assert.deepStrictEqual(framePlan([{ id: 1, start: 0, end: 0.2 }]), [{ id: 1, firstAt: 0.1, lastAt: 0.1 }]);
});

test('framePlan of empty list is empty', () => {
  assert.deepStrictEqual(framePlan([]), []);
});

/* ---------- checklist and grading ---------- */

test('CHECKLIST is the four names and frozen', () => {
  assert.deepStrictEqual([...CHECKLIST], ['Shot type', 'Subject position', 'Main colour', 'On-screen text']);
  assert.ok(Object.isFrozen(CHECKLIST));
  assert.throws(() => { 'use strict'; CHECKLIST.push('x'); }, TypeError);
});

test('gradeScene passes when all four are true', () => {
  assert.deepStrictEqual(gradeScene(allTrue), { pass: true, failed: [] });
});

test('gradeScene lists failed checks by checklist name, in order', () => {
  assert.deepStrictEqual(gradeScene({ shot: false, position: true, colour: true, text: true }), { pass: false, failed: ['Shot type'] });
  assert.deepStrictEqual(gradeScene({ shot: true, position: false, colour: true, text: true }).failed, ['Subject position']);
  assert.deepStrictEqual(gradeScene({ shot: true, position: true, colour: false, text: true }).failed, ['Main colour']);
  assert.deepStrictEqual(gradeScene({ shot: true, position: true, colour: true, text: false }).failed, ['On-screen text']);
  assert.deepStrictEqual(gradeScene({ shot: false, position: false, colour: false, text: false }), { pass: false, failed: [...CHECKLIST] });
});

test('gradeScene throws if any of the four is missing or not boolean', () => {
  assert.throws(() => gradeScene({ shot: true, position: true, colour: true }), Error);
  assert.throws(() => gradeScene({ shot: true, position: true, colour: true, text: 'yes' }), Error);
  assert.throws(() => gradeScene({ shot: 1, position: true, colour: true, text: true }), Error);
  assert.throws(() => gradeScene({}), Error);
  assert.throws(() => gradeScene(null), Error);
  assert.throws(() => gradeScene(undefined), Error);
});

/* ---------- redo rules ---------- */

test('MAX_REDOS is 2', () => {
  assert.strictEqual(MAX_REDOS, 2);
});

test('newSceneState shape', () => {
  assert.deepStrictEqual(newSceneState(3), { id: 3, redosUsed: 0, status: 'pending', lastGrade: null, keptAnyway: false });
});

test('recordCheck returns a new state with pass/fail and lastGrade', () => {
  const s0 = newSceneState(1);
  const g = gradeScene(allTrue);
  const s1 = recordCheck(s0, g);
  assert.strictEqual(s1.status, 'pass');
  assert.deepStrictEqual(s1.lastGrade, g);
  assert.strictEqual(s1.id, 1);
  const bad = gradeScene({ ...allTrue, text: false });
  const s2 = recordCheck(s0, bad);
  assert.strictEqual(s2.status, 'fail');
  assert.deepStrictEqual(s2.lastGrade, { pass: false, failed: ['On-screen text'] });
});

test('recordCheck rejects a non-grade', () => {
  assert.throws(() => recordCheck(newSceneState(1), null), Error);
  assert.throws(() => recordCheck(newSceneState(1), { pass: 'yes' }), Error);
});

test('states are never mutated', () => {
  const s0 = newSceneState(1);
  const snap0 = JSON.stringify(s0);
  const s1 = failing(s0);
  assert.notStrictEqual(s1, s0);
  assert.strictEqual(JSON.stringify(s0), snap0);

  const snap1 = JSON.stringify(s1);
  const s2 = useRedo(s1);
  assert.notStrictEqual(s2, s1);
  assert.strictEqual(JSON.stringify(s1), snap1);

  const ex = exhausted();
  const snapEx = JSON.stringify(ex);
  const kept = keepAnyway(ex);
  assert.notStrictEqual(kept, ex);
  assert.strictEqual(JSON.stringify(ex), snapEx);

  // a grade passed in is not shared by reference
  const g = gradeScene({ ...allTrue, shot: false });
  const s3 = recordCheck(s0, g);
  g.failed.push('tamper');
  assert.deepStrictEqual(s3.lastGrade.failed, ['Shot type']);
});

test('canRedo only for failed scenes with fewer than 2 redos', () => {
  assert.strictEqual(canRedo(newSceneState(1)), false); // pending
  assert.strictEqual(canRedo(passing(newSceneState(1))), false);
  assert.strictEqual(canRedo(state('kept')), false);
  assert.strictEqual(canRedo(failing(newSceneState(1))), true);
});

test('useRedo adds one redo and goes back to pending', () => {
  const s = useRedo(failing(newSceneState(1)));
  assert.strictEqual(s.redosUsed, 1);
  assert.strictEqual(s.status, 'pending');
});

test('useRedo throws unless a redo is allowed', () => {
  assert.throws(() => useRedo(newSceneState(1)), Error);
  assert.throws(() => useRedo(passing(newSceneState(1))), Error);
  assert.throws(() => useRedo(exhausted()), Error);
});

test('redo cap is exactly 2', () => {
  let s = failing(newSceneState(1));
  assert.strictEqual(canRedo(s), true);
  assert.strictEqual(needsSideBySide(s), false);
  s = failing(useRedo(s)); // redosUsed 1
  assert.strictEqual(s.redosUsed, 1);
  assert.strictEqual(canRedo(s), true);
  assert.strictEqual(needsSideBySide(s), false);
  s = failing(useRedo(s)); // redosUsed 2
  assert.strictEqual(s.redosUsed, 2);
  assert.strictEqual(canRedo(s), false);
  assert.strictEqual(needsSideBySide(s), true);
  assert.throws(() => useRedo(s), Error);
});

test('needsSideBySide requires status fail and 2 redos used', () => {
  assert.strictEqual(needsSideBySide(newSceneState(1)), false);
  assert.strictEqual(needsSideBySide({ ...newSceneState(1), redosUsed: 2 }), false); // pending
  assert.strictEqual(needsSideBySide({ ...newSceneState(1), redosUsed: 2, status: 'pass' }), false);
  assert.strictEqual(needsSideBySide(exhausted()), true);
});

test('keepAnyway only after fail with redos used up', () => {
  const kept = keepAnyway(exhausted());
  assert.strictEqual(kept.keptAnyway, true);
  assert.strictEqual(kept.status, 'kept');
  assert.strictEqual(kept.redosUsed, 2);
  assert.throws(() => keepAnyway(newSceneState(1)), Error);
  assert.throws(() => keepAnyway(failing(newSceneState(1))), Error); // redo still available
  assert.throws(() => keepAnyway(passing(newSceneState(1))), Error);
  assert.throws(() => keepAnyway(kept), Error);
  assert.throws(() => keepAnyway({ ...newSceneState(1), redosUsed: 2 }), Error); // pending
});

test('recordCheck on a kept scene throws', () => {
  assert.throws(() => recordCheck(keepAnyway(exhausted()), gradeScene(allTrue)), Error);
});

/* ---------- gates and counts ---------- */

test('canApprove needs a non-empty list where every scene is pass or kept', () => {
  assert.strictEqual(canApprove([]), false);
  assert.strictEqual(canApprove(undefined), false);
  assert.strictEqual(canApprove([state('pass')]), true);
  assert.strictEqual(canApprove([state('pass'), state('kept')]), true);
  assert.strictEqual(canApprove([state('kept')]), true);
});

test('canApprove is blocked while any scene is pending or failed', () => {
  assert.strictEqual(canApprove([state('pass'), state('pending')]), false);
  assert.strictEqual(canApprove([state('pass'), state('fail')]), false);
  assert.strictEqual(canApprove([state('pending')]), false);
  assert.strictEqual(canApprove([state('fail')]), false);
  assert.strictEqual(canApprove([state('pass'), state('kept'), state('fail'), state('pending')]), false);
});

test('canApprove works end to end through the redo flow', () => {
  const a = passing(newSceneState(1));
  let b = failing(newSceneState(2));
  assert.strictEqual(canApprove([a, b]), false);
  b = useRedo(b);
  assert.strictEqual(canApprove([a, b]), false); // pending again
  b = passing(b);
  assert.strictEqual(canApprove([a, b]), true);
  const c = keepAnyway(exhausted());
  assert.strictEqual(canApprove([a, b, c]), true);
});

test('canPasteAudio follows the same rule as canApprove', () => {
  const sets = [
    [], [state('pass')], [state('kept')], [state('pass'), state('kept')],
    [state('pending')], [state('fail')], [state('pass'), state('pending')], [state('pass'), state('fail')]
  ];
  for (const s of sets) assert.strictEqual(canPasteAudio(s), canApprove(s));
  assert.strictEqual(canPasteAudio([state('pass'), state('pending')]), false);
  assert.strictEqual(canPasteAudio([state('pass'), state('kept')]), true);
});

test('sceneCostCount counts pending scenes only', () => {
  assert.strictEqual(sceneCostCount([]), 0);
  assert.strictEqual(sceneCostCount([state('pending'), state('pending')]), 2);
  assert.strictEqual(sceneCostCount([state('pending'), state('pass'), state('fail'), state('kept')]), 1);
  assert.strictEqual(sceneCostCount([state('pass'), state('fail'), state('kept')]), 0);
  const s = useRedo(failing(newSceneState(1)));
  assert.strictEqual(sceneCostCount([s, passing(newSceneState(2))]), 1);
});

/* ---------- module shape ---------- */

test('module is UMD: browser global when there is no module', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'core.js'), 'utf8');
  const win = {};
  new Function('self', 'module', code).call(win, win, undefined);
  assert.strictEqual(typeof win.SyokRemakeCore, 'object');
  assert.strictEqual(typeof win.SyokRemakeCore.planScenes, 'function');
  assert.deepStrictEqual(win.SyokRemakeCore.planScenes(5, []), core.planScenes(5, []));
});

test('source has no network, secrets or dependencies', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'core.js'), 'utf8');
  assert.ok(!/require\(|fetch\(|XMLHttpRequest|process\.env/.test(code));
});

/* ---------- provider-aware scene length ---------- */
test('maxSceneSecFor: wan is 5, unknown providers use the default 8', () => {
  assert.strictEqual(maxSceneSecFor('wan'), 5);
  assert.strictEqual(maxSceneSecFor('somethingelse'), 8);
  assert.strictEqual(maxSceneSecFor(undefined), 8);
  assert.strictEqual(maxSceneSecFor('toString'), 8);
});
test('planScenes with maxSceneSec 5 splits a 12s scene into three parts of 4s', () => {
  const s = planScenes(12, [], { maxSceneSec: 5 });
  assert.deepStrictEqual(s.map(x => x.end - x.start), [4, 4, 4]);
  assert.ok(s.every(x => x.end - x.start <= 5));
});
test('planScenes with maxSceneSec 5 leaves a 5s scene whole and keeps the 8s default otherwise', () => {
  assert.strictEqual(planScenes(5, [], { maxSceneSec: 5 }).length, 1);
  assert.strictEqual(planScenes(12, []).length, 2);
});
test('planScenes rejects a bad maxSceneSec', () => {
  for (const v of [0, 0.5, 31, NaN, '5', Infinity]) {
    assert.throws(() => planScenes(10, [], { maxSceneSec: v }), /maxSceneSec/);
  }
});
