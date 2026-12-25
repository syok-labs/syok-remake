'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { build, seconds } = require('../scripts/trending.cjs');

const video = (id, dur, views, privacy = 'public') => ({ id, contentDetails: { duration: dur }, status: { privacyStatus: privacy },
  statistics: { viewCount: String(views), likeCount: '7' }, snippet: { title: 't' + id, channelTitle: 'c', channelId: 'ch', thumbnails: { high: { url: 'https://i.ytimg.com/vi/' + id + '/hq.jpg' } } } });

test('durations', () => { assert.deepStrictEqual(['PT59S', 'PT3M', 'PT1H2S', 'P1DT1S', 'junk'].map(seconds), [59, 180, 3602, 86401, 0]); });

test('keeps public videos up to 3 minutes, most viewed first; the key goes in a header, not the address', async () => {
  const seen = [];
  const data = await build({ key: 'K', now: Date.parse('2026-12-28T00:00:00Z'), fetch: async (url, o) => {
    seen.push(url);
    assert.strictEqual(o.headers['X-goog-api-key'], 'K');
    const body = url.includes('/search?') ? { items: ['a', 'b', 'c', 'd'].map((id) => ({ id: { videoId: id } })) }
      : url.includes('/videos?') ? { items: [video('a', 'PT30S', 10), video('b', 'PT10M', 99), video('c', 'PT2M', 50), video('d', 'PT20S', 80, 'unlisted')] }
      : { items: [{ id: 'ch', snippet: { thumbnails: { default: { url: 'https://yt3.ggpht.com/x' } } } }] };
    return { ok: true, json: async () => body };
  } });
  assert.strictEqual(seen.length, 3);
  assert.ok(seen.every((u) => !u.includes('K=') && !u.includes('key=')));
  assert.ok(seen[0].includes('publishedAfter=2026-12-21'));
  assert.deepStrictEqual(data.youtube.map((v) => v.url), ['https://www.youtube.com/shorts/c', 'https://www.youtube.com/shorts/a']);
  assert.strictEqual(data.youtube[0].avatar, 'https://yt3.ggpht.com/x');
  assert.strictEqual(data.updated, '2026-12-28T00:00:00.000Z');
});

test('an API error stops the run, so the last list is not overwritten with nothing', async () => {
  await assert.rejects(build({ key: 'K', fetch: async () => ({ ok: false, status: 403 }) }), /403/);
  await assert.rejects(build({ key: 'K', fetch: async () => ({ ok: true, json: async () => ({ items: [] }) }) }), /no videos/);
});
