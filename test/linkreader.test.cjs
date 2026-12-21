'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { readPlan, ROUTES } = require('../src/linkreader.js');

test('YouTube short link is cleaned, and works with no key', () => {
  const p = readPlan('https://youtu.be/jNQXAC9IVRw?si=abc#t=5', {});
  assert.strictEqual(p.ok, true);
  assert.strictEqual(p.platform, 'youtube');
  assert.strictEqual(p.canonicalUrl, 'https://www.youtube.com/watch?v=jNQXAC9IVRw');
  assert.strictEqual(p.canRun, true);
  assert.strictEqual(p.gets.caption, 'oembed');
  assert.strictEqual(p.gets.frames, 'browser');
  assert.strictEqual(p.gets.video, 'needs_key');
  assert.deepStrictEqual(p.missing, ['video']);
  assert.strictEqual(p.note, '');
});

test('YouTube watch link keeps only the video id', () => {
  const p = readPlan('https://www.youtube.com/watch?v=abc123&list=PL1&utm_source=x&t=9s#frag', {});
  assert.strictEqual(p.canonicalUrl, 'https://www.youtube.com/watch?v=abc123');
});

test('TikTok with no key cannot run and says so honestly', () => {
  const p = readPlan('https://www.tiktok.com/@a/video/1?_t=z&_r=1', {});
  assert.strictEqual(p.canonicalUrl, 'https://www.tiktok.com/@a/video/1');
  assert.strictEqual(p.canRun, false);
  assert.strictEqual(p.gets.caption, 'browser');
  assert.strictEqual(p.gets.frames, 'needs_key');
  assert.ok(/Apify key/.test(p.note));
  assert.ok(/nothing was charged/i.test(p.note));
});

test('TikTok and Instagram run once the user has a scraper key', () => {
  for (const u of ['https://www.tiktok.com/@a/video/1', 'https://www.instagram.com/reel/DOE/?igsh=q']) {
    const p = readPlan(u, { scraper: true });
    assert.strictEqual(p.canRun, true);
    assert.strictEqual(p.gets.video, 'scraper');
    assert.deepStrictEqual(p.missing, []);
    assert.strictEqual(p.note, '');
  }
});

test('Instagram tracking parameter is removed', () => {
  assert.strictEqual(readPlan('https://www.instagram.com/reel/DOE/?igsh=q', {}).canonicalUrl, 'https://www.instagram.com/reel/DOE/');
});

test('platforms that were never tested promise nothing, and warn even with a key', () => {
  for (const u of ['https://x.com/a/status/1', 'https://www.facebook.com/watch/?v=1', 'https://example.com/clip']) {
    const none = readPlan(u, {});
    assert.strictEqual(none.tested, false);
    assert.strictEqual(none.canRun, false);
    assert.strictEqual(none.gets.caption, 'needs_key');
    const withKey = readPlan(u, { scraper: true });
    assert.strictEqual(withKey.canRun, true);
    assert.ok(/not been tested/.test(withKey.note));
  }
});

test('only a real true counts as a connected key', () => {
  for (const keys of [undefined, null, {}, { scraper: 'yes' }, { scraper: 1 }, { scraper: false }]) {
    assert.strictEqual(readPlan('https://www.tiktok.com/@a/video/1', keys).canRun, false);
  }
});

test('bad and private links are refused with the reason from the core check', () => {
  for (const u of ['', 'nope', 'ftp://x.com/a', 'http://127.0.0.1/a', 'http://localhost/a', 'http://192.168.1.5/a']) {
    const p = readPlan(u, { scraper: true });
    assert.strictEqual(p.ok, false);
    assert.strictEqual(p.platform, null);
    assert.ok(p.reason.length > 0);
  }
});

test('other sites keep their own parameters but lose tracking ones', () => {
  const p = readPlan('https://example.com/p?id=5&utm_source=a&fbclid=z#x', {});
  assert.strictEqual(p.canonicalUrl, 'https://example.com/p?id=5');
});

test('route table covers every platform the core can return', () => {
  for (const k of ['youtube', 'tiktok', 'instagram', 'x', 'facebook', 'other']) {
    assert.ok(ROUTES[k], k);
  }
});
