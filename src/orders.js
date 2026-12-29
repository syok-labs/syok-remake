/* Syok Remake: the user's real remakes ("orders"), saved as small JSON files in their own Syok cloud storage
   (the same file store the Files page shows, folder "Syok Remake orders"). No sample data here: an order only
   exists after the user checked a real link. Nothing is kept on the user's computer.
   Network calls go through the apiRaw function the page passes in; this file stores no token. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyokRemakeOrders = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var FOLDER = 'Syok Remake orders', VERSION = 1, MAX_ORDERS = 50, MAX_FRAME = 620000, MAX_JSON = 3000000;
  /* a video the user picked themselves is kept beside its order; the store takes at most 90 MB a file */
  var VIDEO_FOLDER = 'Syok Remake videos', MAX_VIDEO = 90 * 1024 * 1024;
  var VIDEO_EXT = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
  var NAME_RE = /^(.*)__(r[a-z0-9]{6,20})(?: \(\d+\))?\.json$/;
  var STATUS = { checked: 'Link checked', planned: 'Scene plan ready', words: 'Words ready', made: 'Video ready' };

  function str(s, n) { return typeof s === 'string' ? s.slice(0, n) : ''; }
  function num(n) { return typeof n === 'number' && isFinite(n) && n >= 0 ? n : 0; }
  function newId(now, rnd) { return 'r' + Math.floor(now).toString(36) + Math.floor(rnd * 1679616).toString(36); }
  function videoId(link) {
    var m = /(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/.exec(String(link || ''));
    return m ? m[1] : '';
  }
  function httpLink(l) { l = str(l, 2048); return /^https:\/\/[^\s<>"']+$/.test(l) ? l : ''; }
  function cleanFrame(f) {
    if (!f || typeof f.src !== 'string' || f.src.length > MAX_FRAME || !/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(f.src)) return null;
    return { atSeconds: num(f.atSeconds), src: f.src };
  }
  function cleanScene(s) {
    if (!s) return null;
    var a = num(s.start != null ? s.start : s.startSec), b = num(s.end != null ? s.end : s.endSec);
    return b > a ? { start: a, end: b } : null;
  }
  function cleanVideo(v) {
    if (!v || !/^[A-Za-z0-9_-]{1,80}$/.test(v.fid || '') || !httpLink(v.url)) return null;
    return { fid: v.fid, url: httpLink(v.url), size: num(v.size) };
  }
  /* the plan of a film made here; the film module checks every field again when it is opened */
  function cleanFilm(f) {
    if (!f || typeof f !== 'object' || !Array.isArray(f.scenes) || !f.scenes.length || f.scenes.length > 16) return null;
    var s = JSON.stringify(f);
    return s.length <= 20000 ? JSON.parse(s) : null;
  }
  /* strict: anything that is not a well-formed order becomes null */
  function clean(o) {
    if (!o || typeof o !== 'object' || o.v !== VERSION || !/^r[a-z0-9]{6,20}$/.test(o.id || '')) return null;
    var file = o.platform === 'file'; // the user's own video file: there is no link
    var film = o.platform === 'film' ? cleanFilm(o.film) : null; // a film made here: the original link is optional
    if (o.platform === 'film' && !film) return null;
    var avatar = o.platform === 'avatar'; // a video made on My avatar: no link, and only with its saved video
    if (avatar && !cleanVideo(o.video)) return null;
    var link = file || avatar ? '' : httpLink(o.link), title = str(o.title, 300).trim();
    if ((!link && !file && !film && !avatar) || !title) return null;
    var scenes = (Array.isArray(o.scenes) ? o.scenes : []).slice(0, 60).map(cleanScene).filter(Boolean);
    var frames = (Array.isArray(o.frames) ? o.frames : []).slice(0, 12).map(cleanFrame).filter(Boolean);
    var video = file || film || avatar ? cleanVideo(o.video) : null;
    var out = { v: VERSION, id: o.id, title: title, author: str(o.author, 120), link: link, platform: str(o.platform, 20) || 'other',
      createdAt: num(o.createdAt), updatedAt: num(o.updatedAt), durationSec: num(o.durationSec), scenes: scenes, frames: frames,
      style: /^[a-z0-9-]{1,60}$/.test(o.style || '') ? o.style : '', status: scenes.length ? 'planned' : 'checked' };
    if (video) out.video = video;
    if (film) { out.film = film; out.scenes = []; out.status = video ? 'made' : 'words'; }
    if (avatar) { out.scenes = []; out.frames = []; out.status = 'made'; }
    return out;
  }
  function make(o, now, rnd) {
    return clean({ v: VERSION, id: newId(now, rnd), title: o.title, author: o.author, link: o.link, platform: o.platform, createdAt: now, updatedAt: now, style: o.style });
  }
  function makeFilm(o, now, rnd) {
    return clean({ v: VERSION, id: o.id || newId(now, rnd), title: o.film.title, author: '', link: o.link, platform: 'film', createdAt: o.createdAt || now, updatedAt: now, durationSec: o.film.seconds, frames: o.frames, film: o.film, video: o.video });
  }
  function withPlan(order, r, now) {
    return clean({ v: VERSION, id: order.id, title: order.title, author: order.author, link: order.link, platform: order.platform, createdAt: order.createdAt,
      updatedAt: now, durationSec: r.durationSeconds, scenes: r.scenes, frames: r.frames, style: order.style, video: order.video });
  }
  function parse(text) {
    if (typeof text !== 'string' || text.length > MAX_JSON) return null;
    try { return clean(JSON.parse(text)); } catch (e) { return null; }
  }
  function statusLabel(o) { return o.platform === 'file' && o.status !== 'planned' ? 'Pictures saved' : STATUS[o.status] || STATUS.checked; }
  /* a real picture for every order: its first reference frame, else the video's own public thumbnail */
  function thumb(o) {
    if (o.frames && o.frames.length) return o.frames[0].src;
    var v = videoId(o.link);
    return v ? 'https://i.ytimg.com/vi/' + v + '/mqdefault.jpg' : '';
  }
  /* every planned scene gets a picture: the reference frame nearest to where the scene starts */
  function frameFor(o, scene) {
    var best = null, d = Infinity;
    (o.frames || []).forEach(function (f) { var x = Math.abs(f.atSeconds - scene.start); if (x < d) { d = x; best = f; } });
    return best ? best.src : '';
  }
  function fileName(o) { return (o.title.replace(/[^\w .-]+/g, '_').trim().slice(0, 40) || 'Remake') + '__' + o.id + '.json'; }
  function clock(sec) { sec = Math.round(sec); return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2); }

  function allFiles(apiRaw) {
    return Promise.resolve(apiRaw('/v1/store/files')).then(function (r) {
      if (!r || !r.ok) throw new Error('Could not list your saved remakes (' + (r ? r.status : 'no answer') + ').');
      return r.json();
    }).then(function (j) { return j.files || []; });
  }
  function listFiles(apiRaw) {
    return allFiles(apiRaw).then(function (all) {
      var out = [];
      all.forEach(function (f) {
        if (!f || f.kind === 'folder' || f.folder !== FOLDER) return;
        var m = NAME_RE.exec(f.name || '');
        if (m && typeof f.url === 'string' && /^https:\/\//.test(f.url)) out.push({ id: m[2], fid: f.id, url: f.url, at: num(f.createdAt) });
      });
      return out.sort(function (a, b) { return b.at - a.at; });
    });
  }
  /* newest file per order id, each read and strictly checked; unreadable files are skipped, never shown as empty rows */
  function list(apiRaw, fetchFn) {
    return listFiles(apiRaw).then(function (files) {
      var seen = {}, pick = [];
      files.forEach(function (f) { if (!seen[f.id]) { seen[f.id] = 1; pick.push(f); } });
      return Promise.all(pick.slice(0, MAX_ORDERS).map(function (f) {
        return Promise.resolve(fetchFn(f.url)).then(function (r) { return r && r.ok ? r.text() : ''; }).then(function (t) {
          var o = parse(t); return o && o.id === f.id ? o : null;
        }, function () { return null; });
      }));
    }).then(function (a) {
      return a.filter(Boolean).sort(function (x, y) { return (y.updatedAt || y.createdAt) - (x.updatedAt || x.createdAt); });
    });
  }
  function save(apiRaw, order) {
    var o = clean(order);
    if (!o) return Promise.reject(new Error('That remake could not be saved: it has no title or link.'));
    var body = JSON.stringify(o);
    if (body.length > MAX_JSON) { o.frames = o.frames.slice(0, 2); body = JSON.stringify(o); }
    return Promise.resolve(apiRaw('/v1/store/files?folder=' + encodeURIComponent(FOLDER) + '&name=' + encodeURIComponent(fileName(o)),
      { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: body })).then(function (r) {
      if (!r || !r.ok) return Promise.resolve(r && r.json ? r.json() : {}).catch(function () { return {}; }).then(function (j) {
        throw new Error(String((j && (j.message || j.error)) || 'Saving failed (' + (r ? r.status : 'no answer') + ').').slice(0, 200));
      });
      return r.json();
    }).then(function (j) {
      var keep = j && j.file && j.file.id;
      /* one file per order: remove the older copies of the same order */
      return listFiles(apiRaw).then(function (files) {
        return Promise.all(files.filter(function (f) { return f.id === o.id && f.fid !== keep; }).map(function (f) {
          return Promise.resolve(apiRaw('/v1/store/files/' + encodeURIComponent(f.fid), { method: 'DELETE' })).catch(function () {});
        }));
      }).catch(function () {}).then(function () { return o; });
    });
  }
  /* the video itself, into the user's own storage; its name starts with the order id, so deleting the order finds it */
  function saveVideo(apiRaw, id, blob) {
    if (!blob || !blob.size) return Promise.reject(new Error('The video file is empty.'));
    if (blob.size > MAX_VIDEO) return Promise.reject(new Error('It is over 90 MB, the most your storage takes in one file.'));
    var ext = VIDEO_EXT[blob.type] || (/\.(mp4|webm|mov|m4v|mkv|avi)$/i.exec(blob.name || '') || [0, 'mp4'])[1].toLowerCase();
    return Promise.resolve(apiRaw('/v1/store/files?folder=' + encodeURIComponent(VIDEO_FOLDER) + '&name=' + encodeURIComponent(id + '.' + ext),
      { method: 'PUT', headers: { 'Content-Type': blob.type || 'application/octet-stream' }, body: blob })).then(function (r) {
      return Promise.resolve(r && r.json ? r.json() : {}).catch(function () { return {}; }).then(function (j) {
        var v = r && r.ok && j.file ? cleanVideo({ fid: j.file.id, url: j.file.url, size: blob.size }) : null;
        if (!v) throw new Error(String((j && (j.message || j.error)) || 'Saving failed (' + (r ? r.status : 'no answer') + ').').slice(0, 200));
        return v;
      });
    });
  }
  /* What was open, in one small file in the user's own storage: a reload, a crash or another computer goes on from there.
     Its name never looks like a remake's, so it is not a row under All tasks. */
  var OPEN_RE = /^Open now(?: \(\d+\))?\.json$/, openFid = '';
  function saveOpen(apiRaw, what, leaving) {
    var body = JSON.stringify(what); if (body.length > 60000) return Promise.resolve(false); // the most a browser still sends while the page goes
    return Promise.resolve(apiRaw('/v1/store/files?folder=' + encodeURIComponent(FOLDER) + '&name=' + encodeURIComponent('Open now.json'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: !!leaving })).then(function (r) {
      return r && r.ok ? r.json() : null;
    }).then(function (j) {
      var old = openFid; if (!j || !j.file) return false; openFid = j.file.id;
      return old && old !== openFid ? Promise.resolve(drop(apiRaw, old)).then(function () { return true; }, function () { return true; }) : true;
    });
  }
  /* -> { open, order }: what was open, and its remake when there is one. null when there is nothing. */
  function readOpen(apiRaw, fetchFn) {
    return allFiles(apiRaw).then(function (all) {
      var mine = all.filter(function (f) { return f && f.kind !== 'folder' && f.folder === FOLDER && OPEN_RE.test(f.name || '') && /^https:\/\//.test(f.url || ''); }).sort(function (a, b) { return num(b.createdAt) - num(a.createdAt); });
      if (!mine.length) return null;
      openFid = mine[0].id; mine.slice(1).forEach(function (f) { Promise.resolve(drop(apiRaw, f.id)).catch(function () {}); });
      return Promise.resolve(fetchFn(mine[0].url)).then(function (r) { return r && r.ok ? r.text() : ''; }).then(function (t) {
        var w = null; try { w = JSON.parse(t); } catch (e) { w = null; } if (!w || typeof w !== 'object' || w.v !== 1) return null;
        var f = all.filter(function (x) { var m = x && x.kind !== 'folder' && x.folder === FOLDER && NAME_RE.exec(x.name || ''); return m && m[2] === w.id && /^https:\/\//.test(x.url || ''); }).sort(function (a, b) { return num(b.createdAt) - num(a.createdAt); })[0];
        if (!f) return { open: w, order: null };
        return Promise.resolve(fetchFn(f.url)).then(function (r) { return r && r.ok ? r.text() : ''; }).then(function (x) { var o = parse(x); return { open: w, order: o && o.id === w.id ? o : null }; });
      });
    });
  }
  function drop(apiRaw, fid) { return Promise.resolve(apiRaw('/v1/store/files/' + encodeURIComponent(fid), { method: 'DELETE' })); }
  /* the order's own files and its video; the video goes first, so a failed delete leaves the order there to try again */
  function remove(apiRaw, id) {
    return allFiles(apiRaw).then(function (all) {
      var videos = all.filter(function (f) { return f && f.kind !== 'folder' && f.folder === VIDEO_FOLDER && String(f.name || '').indexOf(id + '.') === 0 || f.folder === VIDEO_FOLDER && String(f.name || '').indexOf(id + ' (') === 0; });
      return Promise.all(videos.map(function (f) {
        return drop(apiRaw, f.id).then(function (r) { if (!r || (!r.ok && r.status !== 404)) throw new Error('Could not delete the saved video. Try again.'); });
      })).then(function () { return listFiles(apiRaw); }).then(function (files) {
        return Promise.all(files.filter(function (f) { return f.id === id; }).map(function (f) { return drop(apiRaw, f.fid); }));
      });
    });
  }
  return { newId: newId, saveOpen: saveOpen, readOpen: readOpen, FOLDER: FOLDER, VIDEO_FOLDER: VIDEO_FOLDER, saveVideo: saveVideo, drop: drop, make: make, makeFilm: makeFilm, withPlan: withPlan, parse: parse, clean: clean, statusLabel: statusLabel, thumb: thumb, frameFor: frameFor,
    fileName: fileName, clock: clock, videoId: videoId, list: list, save: save, remove: remove };
});
