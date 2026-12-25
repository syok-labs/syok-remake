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

test('sites with no reader are refused plainly, with or without a key, and never ask for one', () => {
  for (const u of ['https://x.com/a/status/1', 'https://www.facebook.com/watch/?v=1', 'https://www.linkedin.com/posts/a', 'https://www.xiaohongshu.com/explore/a', 'https://example.com/clip']) {
    for (const keys of [{}, { scraper: true }]) {
      const p = readPlan(u, keys);
      assert.strictEqual(p.ok, false, u);
      assert.strictEqual(p.canRun, false);
      assert.match(p.reason, /cannot be read yet/);
      assert.match(p.reason, /a key would not help/);
      assert.match(p.reason, /nothing was charged/);
    }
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

const { checkLink, saveScraperKey, readYouTube, readFrames } = require('../src/linkreader.js');
const fakeApi = (services, log) => async (path, opts) => {
  if (log) log.push([path, opts && opts.method, opts && opts.body]);
  if (path === '/v1/effects/keys') return Array.isArray(services) ? services : { services };
  throw new Error('unexpected ' + path);
};

test('checkLink: bad link is refused without asking the keys route', async () => {
  const log = [];
  const p = await checkLink('nope', fakeApi([], log));
  assert.strictEqual(p.ok, false);
  assert.strictEqual(log.length, 0);
});

test('checkLink: TikTok with Apify not connected cannot run, with it connected can', async () => {
  const off = await checkLink('https://www.tiktok.com/@a/video/1', fakeApi([{ provider: 'apify', connected: false }]));
  assert.strictEqual(off.canRun, false);
  assert.deepStrictEqual(off.keys, { scraper: false });
  const on = await checkLink('https://www.tiktok.com/@a/video/1', fakeApi({}, null) && fakeApi([{ provider: 'apify', connected: true }]));
  assert.strictEqual(on.canRun, true);
  assert.deepStrictEqual(on.keys, { scraper: true });
});

test('checkLink: keys list may be an array or {services}; other providers do not count', async () => {
  const a = await checkLink('https://www.tiktok.com/@a/video/1', fakeApi([{ provider: 'magichour', connected: true }]));
  assert.strictEqual(a.canRun, false);
  const b = await checkLink('https://www.tiktok.com/@a/video/1', fakeApi({ services: [{ provider: 'apify', connected: true }] }.services));
  assert.strictEqual(b.canRun, true);
  const c = await checkLink('https://www.tiktok.com/@a/video/1', fakeApi([{ provider: 'apify', connected: 'true' }]));
  assert.strictEqual(c.canRun, false, 'only a real true counts');
});

test('checkLink: if the keys route fails, say so honestly and fetch nothing', async () => {
  const p = await checkLink('https://youtu.be/abc', async () => { throw new Error('offline'); });
  assert.strictEqual(p.ok, false);
  assert.ok(/Could not check your connected keys/.test(p.reason));
  assert.ok(/nothing was charged/i.test(p.reason));
});

test('saveScraperKey: too short or empty is refused before any call', async () => {
  const log = [];
  for (const t of ['', '   ', 'short', undefined, null, 5, 'x'.repeat(301)]) {
    const r = await saveScraperKey(fakeApi([], log), t);
    assert.strictEqual(r.ok, false);
  }
  assert.strictEqual(log.length, 0);
});

test('saveScraperKey: sends the trimmed token to the apify slot and reports ok', async () => {
  const log = [];
  const r = await saveScraperKey(fakeApiPut(log), '  apify_api_abcdef123  ');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(log[0][0], '/v1/effects/keys/apify');
  assert.strictEqual(log[0][1], 'PUT');
  assert.deepStrictEqual(JSON.parse(log[0][2]), { apiKey: 'apify_api_abcdef123' });
});
function fakeApiPut(log) { return async (path, opts) => { log.push([path, opts.method, opts.body]); return { ok: true }; }; }

test('saveScraperKey: a rejected token gives the router message, never the token itself', async () => {
  const secret = 'apify_api_SECRETSECRET';
  const r = await saveScraperKey(async () => { throw new Error("Apify didn't accept that token."); }, secret);
  assert.strictEqual(r.ok, false);
  assert.ok(/didn't accept/.test(r.error));
  assert.ok(!r.error.includes(secret));
  const r2 = await saveScraperKey(async () => { throw new Error('boom ' + secret); }, secret);
  assert.strictEqual(r2.ok, false);
  assert.ok(!r2.error.includes(secret), 'the token is removed even if a message echoes it');
  assert.ok(r2.error.length <= 200);
});

test('readYouTube: posts the canonical link only, returns title and channel', async () => {
  const log = [];
  const api = async (path, opts) => { log.push([path, opts.method, opts.body]); return { ok: true, title: 'T', author: 'A', thumbnail: 'x' }; };
  const r = await readYouTube('https://youtu.be/jNQXAC9IVRw?si=zzz', api);
  assert.deepStrictEqual(r, { ok: true, title: 'T', author: 'A' });
  assert.strictEqual(log.length, 1);
  assert.strictEqual(log[0][0], '/v1/effects/remake/read');
  assert.ok(!log[0][2].includes('zzz'));
});

test('readYouTube: other platforms and bad links make no call', async () => {
  let n = 0;
  const api = async () => { n++; return {}; };
  for (const l of ['https://www.tiktok.com/@a/video/1', 'nope', 'http://localhost/watch?v=jNQXAC9IVRw']) assert.strictEqual((await readYouTube(l, api)).ok, false);
  assert.strictEqual(n, 0);
});

test('readYouTube: a failing route or odd answer gives a plain message', async () => {
  assert.strictEqual((await readYouTube('https://youtu.be/jNQXAC9IVRw', async () => { throw new Error('boom'); })).error, 'boom');
  assert.strictEqual((await readYouTube('https://youtu.be/jNQXAC9IVRw', async () => ({ nope: 1 }))).ok, false);
});

test('readFrames: posts the canonical link and count (max 6), keeps only clean base64 frames', async () => {
  const log = [];
  const api = async (path, opts) => { log.push([path, JSON.parse(opts.body)]); return { ok: true, durationSeconds: 60, frames: [{ atSeconds: 12, jpegBase64: 'QUJD' }, { atSeconds: 24, jpegBase64: '<script>' }, { atSeconds: 36, jpegBase64: 'REVG' }] }; };
  const r = await readFrames('https://youtu.be/jNQXAC9IVRw?si=zzz', api, 99);
  assert.strictEqual(log.length, 1);
  assert.strictEqual(log[0][0], '/v1/effects/remake/frames');
  assert.strictEqual(log[0][1].count, 6);
  assert.ok(!JSON.stringify(log[0][1]).includes('zzz'));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.frames.length, 2);
  assert.ok(r.frames.every((f) => f.src.startsWith('data:image/jpeg;base64,')));
});

test('readFrames: other platforms make no call; failures and empty answers give plain messages', async () => {
  let n = 0;
  assert.strictEqual((await readFrames('https://www.tiktok.com/@a/video/1', async () => { n++; })).ok, false);
  assert.strictEqual(n, 0);
  assert.strictEqual((await readFrames('https://youtu.be/jNQXAC9IVRw', async () => { throw new Error('The cloud browser is not set up'); })).error, 'The cloud browser is not set up');
  assert.strictEqual((await readFrames('https://youtu.be/jNQXAC9IVRw', async () => ({ ok: true, frames: [] }))).ok, false);
});
