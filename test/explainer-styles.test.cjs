'use strict';
const test = require('node:test'), assert = require('node:assert');
const d = require('../src/explainer-styles.js');
test('explainer styles: 132 unique, safe entries (metadata and links only)', () => {
  assert.strictEqual(d.length, 132);
  assert.strictEqual(new Set(d.map((x) => x.id)).size, 132);
  for (const x of d) {
    assert.deepStrictEqual(Object.keys(x).sort(), ['category', 'demo', 'id', 'palette', 'tagline', 'title']);
    assert.match(x.id, /^[a-z0-9-]+$/);
    assert.ok(x.title && x.tagline && x.category);
    assert.strictEqual(x.demo, 'https://syok-labs.github.io/explainer-video/demos/' + x.id + '/');
    assert.ok(x.palette.length >= 3 && x.palette.every((c) => /^#[0-9A-Fa-f]{6}$/.test(c)), x.id + ' palette');
  }
});
test('NOTICE.md credits explainer-video and carries the MIT notice', () => {
  const n = require('fs').readFileSync(require('path').join(__dirname, '..', 'NOTICE.md'), 'utf8');
  assert.match(n, /doorlessai\/explainer-video/); assert.match(n, /Copyright \(c\) 2026 Crazy Mei/); assert.match(n, /Permission is hereby granted/);
});
