/* Syok Remake: the user's real remakes ("orders"), saved as small JSON files in their own Syok cloud storage
   (the same file store the Files page shows, folder "Syok Remake orders"). No sample data here: an order only
   exists after the user checked a real link. Nothing is kept on the user's computer.
   Network calls go through the apiRaw function the page passes in; this file stores no token. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./tasks.js'));
  else root.SyokRemakeOrders = factory(root.SyokRemakeTasks);
})(typeof self !== 'undefined' ? self : this, function (tasks) {
  'use strict';
  var PICTURES = 'Syok Remake pictures', CLIPS = 'Syok Remake clips';
  var FOLDER = 'Syok Remake orders', VERSION = 1, MAX_ORDERS = 50, MAX_FRAME = 620000, MAX_JSON = 3000000;
  var NAME_RE = /^(.*)__(r[a-z0-9]{6,20})(?: \(\d+\))?\.json$/;
  var STATUS = { checked: 'Link checked', planned: 'Scene plan ready' };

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
  /* strict: anything that is not a well-formed order becomes null */
  function clean(o) {
    if (!o || typeof o !== 'object' || o.v !== VERSION || !/^r[a-z0-9]{6,20}$/.test(o.id || '')) return null;
    if (o.source === 'shotlist') return cleanOwn(o);
    var link = httpLink(o.link), title = str(o.title, 300).trim();
    if (!link || !title) return null;
    var scenes = (Array.isArray(o.scenes) ? o.scenes : []).slice(0, 60).map(cleanScene).filter(Boolean);
    var frames = (Array.isArray(o.frames) ? o.frames : []).slice(0, 6).map(cleanFrame).filter(Boolean);
    return { v: VERSION, id: o.id, title: title, author: str(o.author, 120), link: link, platform: str(o.platform, 20) || 'other',
      createdAt: num(o.createdAt), updatedAt: num(o.updatedAt), durationSec: num(o.durationSec), scenes: scenes, frames: frames,
      style: /^[a-z0-9-]{1,60}$/.test(o.style || '') ? o.style : '', status: scenes.length ? 'planned' : 'checked' };
  }
  /* a remake that starts from the user's own shot list: no link, no original video; its scenes are src/tasks.js scenes */
  function cleanOwn(o) {
    var title = str(o.title, 300).trim(), task = tasks ? tasks.fromShotList(o.scenes) : null;
    if (!title || !task) return null;
    return { v: VERSION, id: o.id, source: 'shotlist', title: title, author: '', link: '', platform: 'own shot list', createdAt: num(o.createdAt), updatedAt: num(o.updatedAt),
      durationSec: task.durationSec, scenes: task.scenes, frames: [], aspect: ['9:16', '1:1', '16:9'].indexOf(o.aspect) >= 0 ? o.aspect : '9:16',
      style: /^[a-z0-9-]{1,60}$/.test(o.style || '') ? o.style : '', status: 'planned' };
  }
  function makeOwn(o, now) {
    return clean({ v: VERSION, id: o.id, source: 'shotlist', title: o.title, scenes: o.scenes, aspect: o.aspect, style: o.style, createdAt: o.createdAt || now, updatedAt: now });
  }
  function make(o, now, rnd) {
    return clean({ v: VERSION, id: newId(now, rnd), title: o.title, author: o.author, link: o.link, platform: o.platform, createdAt: now, updatedAt: now, style: o.style });
  }
  function withPlan(order, r, now) {
    return clean({ v: VERSION, id: order.id, title: order.title, author: order.author, link: order.link, platform: order.platform, createdAt: order.createdAt,
      updatedAt: now, durationSec: r.durationSeconds, scenes: r.scenes, frames: r.frames, style: order.style });
  }
  function parse(text) {
    if (typeof text !== 'string' || text.length > MAX_JSON) return null;
    try { return clean(JSON.parse(text)); } catch (e) { return null; }
  }
  function statusLabel(o) {
    if (o.source === 'shotlist') {
      var made = o.scenes.filter(function (s) { return s.clip; }).length;
      return made ? made + ' of ' + o.scenes.length + ' clips made' : 'Shot list ready';
    }
    return STATUS[o.status] || STATUS.checked;
  }
  /* a real picture for every order: its first reference frame, else the video's own public thumbnail */
  function thumb(o) {
    if (o.source === 'shotlist') {
      for (var i = 0; i < o.scenes.length; i++) if (o.scenes[i].own.first) return o.scenes[i].own.first.url;
      return '';
    }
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

  function listFiles(apiRaw) {
    return Promise.resolve(apiRaw('/v1/store/files')).then(function (r) {
      if (!r || !r.ok) throw new Error('Could not list your saved remakes (' + (r ? r.status : 'no answer') + ').');
      return r.json();
    }).then(function (j) {
      var out = [];
      (j.files || []).forEach(function (f) {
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
  /* one file of an own-shot-list remake (a picture or a finished clip) in the user's own storage; gives back its address */
  function keepFile(apiRaw, folder, name, blob) {
    return Promise.resolve(apiRaw('/v1/store/files?folder=' + encodeURIComponent(folder) + '&name=' + encodeURIComponent(name),
      { method: 'PUT', headers: { 'Content-Type': blob.type }, body: blob })).then(function (r) {
      return Promise.resolve(r && r.json ? r.json() : {}).catch(function () { return {}; }).then(function (j) {
        var url = j && j.file && j.file.url;
        if (!r || !r.ok || !/^https:\/\//.test(url || '')) throw new Error(String((j && (j.message || j.error)) || 'Saving failed (' + (r ? r.status : 'no answer') + ').').slice(0, 200));
        return url;
      });
    });
  }
  /* the pictures of a deleted own-shot-list remake go with it; its finished clips stay in the user's files */
  function removePictures(apiRaw, id) {
    return Promise.resolve(apiRaw('/v1/store/files')).then(function (r) { return r && r.ok ? r.json() : {}; }).then(function (j) {
      return Promise.all((j.files || []).filter(function (f) { return f && f.kind !== 'folder' && f.folder === PICTURES && String(f.name).indexOf(id + '-') === 0; }).map(function (f) {
        return Promise.resolve(apiRaw('/v1/store/files/' + encodeURIComponent(f.id), { method: 'DELETE' })).catch(function () {});
      }));
    }).catch(function () {});
  }
  function remove(apiRaw, id) {
    return listFiles(apiRaw).then(function (files) {
      return Promise.all(files.filter(function (f) { return f.id === id; }).map(function (f) {
        return Promise.resolve(apiRaw('/v1/store/files/' + encodeURIComponent(f.fid), { method: 'DELETE' }));
      }));
    });
  }
  return { FOLDER: FOLDER, PICTURES: PICTURES, CLIPS: CLIPS, newId: newId, makeOwn: makeOwn, keepFile: keepFile, removePictures: removePictures, make: make, withPlan: withPlan, parse: parse, clean: clean, statusLabel: statusLabel, thumb: thumb, frameFor: frameFor,
    fileName: fileName, clock: clock, videoId: videoId, list: list, save: save, remove: remove };
});
