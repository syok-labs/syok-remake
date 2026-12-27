const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const F = require('../src/film.js');
const DURS = [1.6, 2.4, 3, 5, 8, 12], TOGETHER = ['bump', 'chase', 'push', 'meet', 'land'];
const size = (w, h) => ({ w, h, r: h * 0.9 });
const SIZES = [size(0.1, 0.64), size(0.52, 0.2), size(0.3, 0.4)];
/** Every allowed move, length and pair of sizes. */
function each(fn) {
  for (const move of F.MOVES) for (const dur of DURS) for (const a of SIZES) for (const b of [null, ...SIZES]) {
    if (!b && TOGETHER.includes(move)) continue;
    fn(move, dur, a, b, [move, dur, 'a ' + a.w + 'x' + a.h, b ? 'b ' + b.w + 'x' + b.h : 'alone'].join(' '));
  }
}
const times = (dur) => { const t = []; for (let k = 0; k <= Math.floor(dur * 30 + 1e-6); k++) t.push(k / 30); return t; };

test('every pose of every move is a finite number, above the ground and never flat', () => {
  each((move, dur, a, b, id) => {
    const p = F.perform(move, dur, a, b);
    for (const t of times(dur)) {
      const now = p.at(t);
      assert.strictEqual(!!now.b, !!b, id + ' second thing at ' + t);
      for (const q of [now.a, now.b]) {
        if (!q) continue;
        for (const k of ['x', 'y', 'rot', 'sx', 'sy']) assert.ok(Number.isFinite(q[k]), id + ' ' + k + '=' + q[k] + ' at ' + t);
        assert.ok(q.y >= 0 && q.sx !== 0 && q.sy > 0, id + ' y ' + q.y + ' sx ' + q.sx + ' sy ' + q.sy + ' at ' + t);
      }
      if (now.burst) for (const k of ['x', 'y', 'k']) assert.ok(Number.isFinite(now.burst[k]), id + ' burst at ' + t);
    }
  });
});

test('nothing jerks between two frames, except where a chase starts a new lap', (tc) => {
  const worst = {}, bad = [];
  each((move, dur, a, b, id) => {
    const p = F.perform(move, dur, a, b), lap = dur / Math.max(1, Math.round(dur / 2.7)), w = worst[move] || (worst[move] = { x: 0, y: 0 });
    let last = null, was = 0;
    for (const t of times(dur)) {
      const now = p.at(t), n = Math.floor(t / lap + 1e-9), wrap = move === 'chase' && n !== was;
      if (last && !wrap) for (const who of ['a', 'b']) {
        if (!now[who]) continue;
        const dx = Math.abs(now[who].x - last[who].x), dy = Math.abs(now[who].y - last[who].y);
        w.x = Math.max(w.x, dx); w.y = Math.max(w.y, dy);
        if (dx >= 0.12 || dy >= 0.2) bad.push(id + ' ' + who + ' at ' + t.toFixed(3) + ' dx ' + dx.toFixed(3) + ' dy ' + dy.toFixed(3));
      }
      last = now; was = n;
    }
  });
  for (const m of F.MOVES) tc.diagnostic(m + ' dx ' + worst[m].x.toFixed(3) + ' dy ' + worst[m].y.toFixed(3));
  assert.deepStrictEqual(bad.slice(0, 8), [], bad.length + ' jumps');
});

test('the same call gives the same movement, sounds and dust', () => {
  each((move, dur, a, b, id) => {
    const p = F.perform(move, dur, a, b), q = F.perform(move, dur, a, b), ts = times(dur);
    const first = ts.map((t) => p.at(t));
    assert.deepStrictEqual(ts.map((t) => q.at(t)), first, id);
    assert.deepStrictEqual(ts.slice().reverse().map((t) => p.at(t)).reverse(), first, id + ' asked backwards');
    assert.deepStrictEqual([q.sounds, q.dust], [p.sounds, p.dust], id);
  });
});

test('each move ends where its name says', () => {
  each((move, dur, a, b, id) => {
    const p = F.perform(move, dur, a, b), end = p.at(dur - 1 / 30);
    if (['enter', 'fall', 'roll', 'fly', 'meet'].includes(move)) for (const q of [end.a, end.b]) if (q) assert.ok(Math.abs(q.x) < 0.5, id + ' x ' + q.x);
    if (move === 'leave') assert.ok(end.a.x > 0.5, id + ' x ' + end.a.x);
    if (move === 'land') assert.ok(end.a.y > end.b.y, id + ' a ' + end.a.y + ' b ' + end.b.y);
    if (move === 'tip') assert.ok(Math.abs(end.a.rot * (b ? -1 : 1) - 1.5) < 0.1, id + ' rot ' + end.a.rot);
  });
});

test('in a bump the two touch and then the second one is pushed to the right; once in a short scene', () => {
  each((move, dur, a, b, id) => {
    if (move !== 'bump') return;
    const p = F.perform(move, dur, a, b), near = (a.w + b.w) / 2, hits = p.sounds.filter((s) => s.kind === 'hit').map((s) => s.t);
    // Asked at the very moment of each knock: between two frames they can close in and part again.
    for (const h of hits) { const now = p.at(h + 1e-9); assert.ok(now.b.x - now.a.x <= near * 0.95, id + ' apart at the knock ' + (now.b.x - now.a.x)); }
    const before = p.at(0), at = p.at(hits[0] + 1e-9), after = p.at(hits[0] + 0.45);
    assert.ok(before.b.x - before.a.x > near, id + ' already touching at the start');
    assert.ok(after.b.x > at.b.x + 0.05, id + ' pushed from ' + at.b.x + ' to ' + after.b.x);
    if (dur <= 5) assert.strictEqual(hits.length, 1, id);
  });
});

test('all sounds and dust are inside the scene, and every sound can be played', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/filmmake.js'), 'utf8');
  const body = /var DO = \{([\s\S]*?)\n\s*\};/.exec(src.slice(src.indexOf('function makeSound')))[1];
  const known = new Set([...body.matchAll(/(\w+): function/g)].map((m) => m[1])), used = new Set();
  each((move, dur, a, b, id) => {
    const p = F.perform(move, dur, a, b);
    for (const s of p.sounds) { assert.ok(s.t >= 0 && s.t < dur, id + ' sound ' + s.kind + ' at ' + s.t); used.add(s.kind); }
    for (const d of p.dust) assert.ok(d.t >= 0 && d.t < dur && Number.isFinite(d.x), id + ' dust at ' + d.t);
  });
  assert.ok(used.size > 5);
  assert.deepStrictEqual([...used].filter((k) => !known.has(k)), []);
});

// Part: reading the plan
const PICS = [{ name: 'cup', draw: 'a cup' }, { name: 'egg', draw: 'white egg' }, { name: 'none', draw: '' }];
const scene = (o) => Object.assign({ kind: 'fact', seconds: 3, say: 'words', big: 'Big', picture: 0 }, o);
const read = (scenes, o) => F.readPlan({ title: 't', pictures: PICS, scenes }, Object.assign({ seconds: 60 }, o)).scenes;

test('a move the AI got wrong is repaired', () => {
  for (const move of ['dance', '', 5, null, {}, ['jump'], '__proto__', 'constructor']) {
    for (const s of read([scene({ move }), scene({ move }), scene({ move })])) assert.ok(F.MOVES.includes(s.move) && !TOGETHER.includes(s.move), String(move) + ' -> ' + s.move);
  }
});
test('"with" never points to itself, outside the list or to a picture that cannot be drawn', () => {
  for (const w of [0, 2, 3, 99, -1, 1.5, '1', null]) for (const s of read([scene({ with: w }), scene({ with: w }), scene({ with: w })])) assert.strictEqual(s.with, -1, 'with ' + w);
  assert.strictEqual(read([scene({ with: 1, move: 'bump' }), scene({}), scene({})])[0].with, 1);
});
test('a move for two becomes a move for one when there is no second thing', () => {
  for (const move of TOGETHER) for (const w of [undefined, 0, 2, 99]) {
    const s = read([scene({ move, with: w }), scene({ picture: 1, move: 'stand' }), scene({ move: 'stand' })])[0];
    assert.ok(F.MOVES.includes(s.move) && !TOGETHER.includes(s.move), move + ' -> ' + s.move);
  }
});
test('rounds of a game and lists never get a move', () => {
  for (const move of ['jump', 'bump', undefined]) {
    const got = read(['question', 'reveal', 'list', 'fact'].map((kind) => scene({ kind, move, with: 1, items: ['one', 'two'] })));
    assert.deepStrictEqual(got.map((s) => s.kind), ['question', 'reveal', 'list', 'fact']);
    for (const s of got.slice(0, 3)) { assert.strictEqual(s.move, ''); assert.strictEqual(s.with, -1); }
    assert.ok(got[3].move);
  }
});
test('the same move never comes twice in a row, and at most one scene in four stands still', () => {
  for (const move of [...F.MOVES, undefined]) for (const w of [undefined, 1]) {
    const got = read(Array.from({ length: 16 }, () => scene({ move, with: w }))).map((s) => s.move);
    got.forEach((m, i) => { assert.ok(m, String(move)); if (i) assert.notStrictEqual(m, got[i - 1], move + ': ' + got.join(' ')); });
    assert.ok(got.filter((m) => m === 'stand').length <= 4, got.join(' '));
  }
});
test('a reply without any move still moves; a saved film without moves opens as it was', () => {
  const plan = ['title', 'fact', 'number', 'fact', 'end'].map((kind, i) => scene({ kind, picture: i % 2 }));
  for (const s of read(plan)) assert.ok(F.MOVES.includes(s.move), s.kind);
  for (const s of read(plan, { saved: true })) assert.strictEqual(s.move, '');
  assert.deepStrictEqual(F.moveSounds(F.readPlan({ pictures: PICS, scenes: plan }, { saved: true }), PICS.map(() => ({ w: 10, h: 10 }))), []);
});

// Part: drawing
/** A 2d context that draws nothing: it counts save and restore, keeps where each picture lands, and refuses a negative radius as a real canvas does. */
function fake() {
  let m = [1, 0, 0, 1, 0, 0], path = [], window_ = null;
  const stack = [], log = { save: 0, restore: 0, images: [] }, props = {};
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const box = (pts) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const own = {
    save() { log.save++; stack.push([m.slice(), window_]); },
    restore() { log.restore++; assert.ok(stack.length, 'restore without save'); [m, window_] = stack.pop(); },
    setTransform(...v) { m = v; },
    translate(x, y) { m = mul(m, [1, 0, 0, 1, x, y]); },
    rotate(r) { m = mul(m, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]); },
    scale(x, y) { m = mul(m, [x, 0, 0, y, 0, 0]); },
    beginPath() { path = []; },
    moveTo(x, y) { path.push([x, y]); },
    arcTo(a, b, c, d) { path.push([a, b], [c, d]); },
    clip() { window_ = box(path); },
    arc(x, y, r) { assert.ok(!(r < 0), 'arc radius ' + r); },
    ellipse(x, y, rx, ry) { assert.ok(!(rx < 0) && !(ry < 0), 'ellipse radius ' + rx + ' ' + ry); },
    measureText: (s) => ({ width: s.length * 10 }),
    drawImage(image, x, y, w, h) {
      for (const v of [x, y, w, h]) assert.ok(Number.isFinite(v), 'drawImage ' + [x, y, w, h]);
      const pts = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([px, py]) => [m[0] * px + m[2] * py + m[4], m[1] * px + m[3] * py + m[5]]);
      log.images.push({ image, box: box(pts), window: window_ });
    }
  };
  const ctx = new Proxy(own, { get: (o, k) => (k in o ? o[k] : k in props ? props[k] : () => {}), set: (o, k, v) => { props[k] = v; return true; } });
  return { ctx, log };
}
const pic = (w, h, name) => ({ image: { name }, shape: { name }, w, h });
const film = (moves, aspect) => F.retime({ v: 1, title: 't', seconds: 60, aspect: aspect || '9:16', look: 'sunny', pictures: PICS,
  scenes: moves.map((move) => ({ kind: 'fact', seconds: 3, say: 'words here', big: 'Big', small: '', picture: 0, with: 1, move, items: [] })) });

test('every move can be drawn with both pictures, one or the other, and save and restore stay balanced', () => {
  const one = pic(100, 640, 'a'), two = pic(520, 200, 'b');
  for (const [W, H] of [[1080, 1920], [1920, 1080]]) for (const pics of [[one, two], [two, one], [one], [one, null], [null, two]]) {
    const f = film(F.MOVES);
    for (const s of f.scenes) for (const t of [s.start, (s.start + s.end) / 2, s.end - 1 / 30]) {
      const { ctx, log } = fake();
      F.drawFilm(ctx, W, H, f, t, pics);
      assert.strictEqual(log.save, log.restore, s.move + ' at ' + t);
      assert.strictEqual(log.images.length, pics.filter(Boolean).length, s.move + ' at ' + t + ': pictures drawn');
    }
    assert.ok(F.moveSounds(f, pics).every((x) => x.t >= 0 && x.t < f.seconds));
  }
});

test('the first frame already shows a part of the thing that comes in', () => {
  for (const move of ['enter', 'fall']) for (const [W, H] of [[1080, 1920], [1920, 1080]]) for (const a of [pic(100, 640, 'a'), pic(520, 200, 'a'), pic(300, 300, 'a')]) for (const pics of [[a, pic(300, 300, 'b')], [a]]) {
    for (const n of [1, 5, 16]) { // long, middle and short first scenes
      const f = film([move, ...Array(n - 1).fill('stand')]), { ctx, log } = fake();
      F.drawFilm(ctx, W, H, f, 0, pics);
      const hit = log.images.find((i) => i.image.name === 'a'), [x0, y0, x1, y1] = hit.box, [l, t, r, b] = hit.window;
      const seen = Math.max(0, Math.min(x1, r, W) - Math.max(x0, l, 0)) * Math.max(0, Math.min(y1, b, H) - Math.max(y0, t, 0));
      assert.ok(seen > 0, move + ' ' + W + 'x' + H + ' ' + a.w + 'x' + a.h + ' picture ' + hit.box.map(Math.round) + ' window ' + hit.window.map(Math.round));
    }
  }
});

/** The outline of a thing as drawStage puts it on the stage: [left, right, top] in parts of the stage. */
function outline(q, z, W, H) {
  const w = z.w * W, h = z.r * W, sh = H * 0.86, x = q.x * W, pts = [];
  const at = (px, py) => { const c = Math.cos(q.rot), n = Math.sin(q.rot); return [px * c - py * n, px * n + py * c]; };
  for (const [px, py] of [[-0.5, 0], [0.5, 0], [-0.5, -1], [0.5, -1]]) {
    if (q.mid) { const r = Math.min(w, h) / 2; pts.push([x + Math.sign(px) * r, -h / 2 + (py ? -r : r)]); } // round things: they roll
    else if (q.edge) { const p = at((px - q.edge * 0.4) * w, py * h); pts.push([x + q.edge * 0.4 * w + p[0], p[1]]); }
    else { const p = at(px * w * Math.abs(q.sx), py * h * q.sy); pts.push([x + p[0], p[1]]); }
  }
  return { left: Math.min(...pts.map((p) => p[0])) / W, right: Math.max(...pts.map((p) => p[0])) / W, top: -Math.min(...pts.map((p) => p[1])) / sh + q.y };
}
test('nothing is cut off by the edge once it is on stage: tall, wide and square things, alone and together, tall and wide films', () => {
  const shapes = [[300, 420], [340, 300], [700, 200], [120, 640], [500, 500]], worst = {};
  for (const [W, H] of [[918, 816], [806, 767], [400, 380]]) for (const move of F.MOVES) for (const A of shapes) for (const B of [null, ...shapes]) for (const dur of [2.4, 4, 8]) {
    if (!B && ['bump', 'chase', 'push', 'meet', 'land'].includes(move)) continue;
    const pics = [{ w: A[0], h: A[1] }, B && { w: B[0], h: B[1] }], film = { scenes: [{ kind: 'title', start: 0, end: 1, picture: -1, with: -1, move: '' }, { kind: 'fact', move, picture: 0, with: B ? 1 : -1, start: 1, end: 1 + dur }] };
    const p = F.played(film, 1, pics, W, H), from = move === 'leave' ? 0 : dur * 0.62, to = move === 'leave' ? dur * 0.4 : dur;
    for (let t = from; t <= to; t += 1 / 15) {
      const now = p.show.at(t); if (move === 'chase') continue; // they run in and out on purpose
      for (const [q, z] of [[now.a, p.A], [now.b, p.B]]) { if (!q || !z) continue; const o = outline(q, z, W, H); const by = Math.max(-0.5 - o.left, o.right - 0.5, o.top - 1); if (!worst[move] || by > worst[move][0]) worst[move] = [by, [move, W, A, B, dur, t.toFixed(2)].join(' ')]; }
    }
  }
  const bad = Object.values(worst).filter((x) => x[0] >= 0.03); assert.deepStrictEqual(bad.map((x) => x[0].toFixed(3) + ' ' + x[1]), []);
});
test('the sounds of the movements are passed on to the sound maker', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/filmmake.js'), 'utf8');
  assert.match(src, /makeSound\(film, 0, deps\.voice, F\.moveSounds \? F\.moveSounds\(film, pics\) : \[\]\)/);
  const pics = [{ w: 300, h: 400 }, { w: 300, h: 300 }], film = { scenes: [{ kind: 'fact', move: 'bump', picture: 0, with: 1, start: 0, end: 4 }, { kind: 'fact', move: 'jump', picture: 0, with: -1, start: 4, end: 8 }] }, got = F.moveSounds(film, pics);
  assert.ok(got.some((x) => x.kind === 'hit' && x.t < 4)); assert.ok(got.some((x) => x.kind === 'jump' && x.t > 4 && x.t < 8)); assert.ok(got.every((x) => x.t >= 0 && x.t < 8)); assert.deepStrictEqual(F.moveSounds(film, []), []);
});

test('a ball that rolled in does not freeze, and it turns as far as it rolls', () => {
  const a = { w: 0.5, h: 0.5, r: 0.5 }, p = F.perform('roll', 4, a, null); let far = 0, turned = 0;
  for (let t = 2.6; t < 3.9; t += 0.1) { const x = p.at(t).a, y = p.at(t + 0.1).a, dx = y.x - x.x, dr = y.rot - x.rot; far = Math.max(far, Math.abs(dx)); turned = Math.max(turned, Math.abs(dr - dx / a.w * 2)); assert.ok(Math.abs(x.x) < 0.1); }
  assert.ok(far > 0.004, 'stands still: ' + far); assert.ok(turned < 0.02, 'slides instead of rolling: ' + turned);
});
