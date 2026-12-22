'use strict';
// Sheet logic that needs no 3D data: options, layout, file names. Run: node --test test/facesheet.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/facesheet.js');

test('normalise fills defaults and keeps valid choices', () => {
  const o = S.normalise({});
  assert.equal(o.gender, 'female'); assert.equal(o.ethnicity, 'asian'); assert.equal(o.seed, 1);
  assert.deepEqual(o.expressions, ['happy', 'surprise', 'wink_left', 'smile_wide']);
  const p = S.normalise({ gender: 'male', ethnicity: 'black', seed: 99, expressions: ['snarl'] });
  assert.deepEqual([p.gender, p.ethnicity, p.seed, p.expressions], ['male', 'black', 99, ['snarl']]);
});

test('normalise refuses unknown labels and cleans odd numbers', () => {
  assert.throws(() => S.normalise({ gender: 'robot' }), /Unknown gender/);
  assert.throws(() => S.normalise({ ethnicity: 'x' }), /Unknown ethnicity/);
  assert.throws(() => S.normalise({ expressions: ['sulk'] }, ['happy', 'surprise']), /Unknown expression: sulk/);
  assert.equal(S.normalise({ seed: -5 }).seed, 0);
  assert.equal(S.normalise({ seed: 'abc' }).seed, 1);
  assert.equal(S.normalise({ seed: 12.9 }).seed, 12);
  assert.equal(S.normalise({ seed: 1e12 }).seed, 2147483647);
});

test('expressions are de-duplicated and capped at six', () => {
  const o = S.normalise({ expressions: ['happy', 'happy', 'a', 'b', 'c', 'd', 'e', 'f', 'g'] });
  assert.equal(o.expressions.length, 6); assert.equal(o.expressions[0], 'happy'); assert.equal(o.expressions[1], 'a');
  assert.deepEqual(S.normalise({ expressions: [] }).expressions, []);
});

test('each expression gets its own stable seed that does not depend on the other expressions', () => {
  assert.equal(S.expressionSeed(5, 'happy'), S.expressionSeed(5, 'happy'));
  assert.notEqual(S.expressionSeed(5, 'happy'), S.expressionSeed(5, 'surprise'));
  assert.notEqual(S.expressionSeed(5, 'happy'), S.expressionSeed(6, 'happy'));
  const v = S.expressionSeed(2147483647, 'wink_left'); assert.ok(Number.isInteger(v) && v >= 0 && v < 4294967296);
});

test('layout: five poses and four expressions sit inside the sheet, never overlap, and rows are centred', () => {
  const L = S.layoutSheet({ poses: 5, expressions: 4 });
  assert.equal(L.cells.length, 9);
  for (const c of L.cells) {
    assert.ok(c.x >= 0 && c.y >= L.header.h && c.x + c.w <= L.width && c.y + c.h <= L.footer.y, 'cell inside');
    assert.ok(c.labelY > c.y + c.h && c.labelY < L.footer.y, 'label under the cell');
  }
  for (let i = 0; i < L.cells.length; i++) for (let j = i + 1; j < L.cells.length; j++) {
    const a = L.cells[i], b = L.cells[j];
    assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, 'cells ' + i + ' and ' + j + ' overlap');
  }
  const row2 = L.cells.filter((c) => c.kind === 'expression');
  const left = row2[0].x, right = L.width - (row2[3].x + row2[3].w);
  assert.ok(Math.abs(left - right) <= 1, 'expression row is centred');
  assert.ok(L.footer.y + L.footer.h <= L.height);
});

test('layout copes with no expressions, one pose, and gives whole numbers', () => {
  const a = S.layoutSheet({ poses: 5, expressions: 0 });
  assert.equal(a.cells.length, 5);
  const b = S.layoutSheet({ poses: 1, expressions: 1 });
  assert.equal(b.cells.length, 2);
  for (const L of [a, b]) { assert.ok(Number.isInteger(L.width) && Number.isInteger(L.height)); L.cells.forEach((c) => assert.ok(Number.isInteger(c.x) && Number.isInteger(c.y))); }
});

test('file names are safe, stable and tell the settings apart', () => {
  const o = { gender: 'female', ethnicity: 'middle_eastern', seed: 42 };
  assert.equal(S.fileName(o, 'sheet'), 'syok-face-ref_female-middle-eastern-s42_sheet.png');
  assert.equal(S.fileName(o, 'expr-wink_left'), 'syok-face-ref_female-middle-eastern-s42_expr-wink-left.png');
  assert.equal(S.fileName(o), S.fileName(o, 'sheet'));
  assert.notEqual(S.fileName(o, 'front'), S.fileName({ ...o, seed: 43 }, 'front'));
  for (const id of ['../../etc/passwd', 'a b/c\\d', '', '日本']) assert.match(S.fileName(o, id), /^[a-z0-9._-]+$/);
  assert.match(S.fileName(o, '../../x'), /^[^/\\]+$/);
});
