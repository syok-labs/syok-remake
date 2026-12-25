'use strict';
/* Weekly "What's trending now" list for the Remake Home page: the most viewed short YouTube videos of the past
   7 days, from the official YouTube Data API with the repo owner's own key (YOUTUBE_API_KEY). Writes JSON.
   Without a key it writes nothing. Three API calls a run: search (1), videos (1), channels (1). */
const API = 'https://www.googleapis.com/youtube/v3/';
const MAX_SECONDS = 180; // YouTube Shorts run up to 3 minutes

function seconds(iso) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(iso || ''));
  return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0;
}

async function build({ key, fetch: f = fetch, now = Date.now(), region = 'MY', limit = 24 }) {
  async function get(path, params) {
    const r = await f(API + path + '?' + new URLSearchParams(params), { headers: { 'X-goog-api-key': key } });
    if (!r.ok) throw new Error('YouTube ' + path + ' answered ' + r.status);
    return r.json();
  }
  const found = await get('search', {
    part: 'snippet', type: 'video', q: '#shorts', videoDuration: 'short', order: 'viewCount', safeSearch: 'strict',
    regionCode: region, maxResults: '50', publishedAfter: new Date(now - 7 * 864e5).toISOString(),
  });
  const ids = (found.items || []).map((i) => i.id && i.id.videoId).filter(Boolean);
  if (!ids.length) throw new Error('YouTube returned no videos');
  const info = await get('videos', { part: 'snippet,statistics,contentDetails,status', id: ids.join(',') });
  const list = (info.items || [])
    .filter((v) => { const s = seconds(v.contentDetails && v.contentDetails.duration); return s > 0 && s <= MAX_SECONDS && (!v.status || v.status.privacyStatus === 'public'); })
    .sort((a, b) => Number(b.statistics.viewCount || 0) - Number(a.statistics.viewCount || 0))
    .slice(0, limit);
  if (!list.length) throw new Error('No short videos in the results');
  const channels = await get('channels', { part: 'snippet', id: [...new Set(list.map((v) => v.snippet.channelId))].join(',') });
  const avatars = new Map((channels.items || []).map((c) => [c.id, c.snippet.thumbnails && c.snippet.thumbnails.default && c.snippet.thumbnails.default.url]));
  return {
    updated: new Date(now).toISOString(),
    youtube: list.map((v) => {
      const t = v.snippet.thumbnails || {};
      return {
        url: 'https://www.youtube.com/shorts/' + v.id, title: v.snippet.title, author: v.snippet.channelTitle,
        avatar: avatars.get(v.snippet.channelId) || '', thumb: (t.high || t.medium || t.default || {}).url || '',
        views: Number(v.statistics.viewCount || 0), likes: Number(v.statistics.likeCount || 0),
      };
    }),
  };
}

module.exports = { build, seconds };

if (require.main === module) {
  const key = process.env.YOUTUBE_API_KEY, out = process.argv[2] || 'trending.json';
  if (!key) { console.log('No YOUTUBE_API_KEY secret yet: nothing to do.'); process.exit(0); }
  build({ key }).then((data) => {
    require('fs').writeFileSync(out, JSON.stringify(data));
    console.log('Wrote ' + data.youtube.length + ' videos.');
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
