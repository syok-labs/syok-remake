/* Syok Remake: "My shot list". Start from the user's own shots and pictures instead of a post link.
   This file: read a pasted or opened list, match pictures to shots by file name, keep the list in the user's own Syok
   storage, and make the clips one at a time. No DOM here (src/shotlist-ui.js is the screen).
   Money rules: nothing runs unless the caller passes confirmed === true; a paid call is never repeated by itself; the list is
   saved BEFORE each paid call and again as soon as the job code arrives, so a closed page can pick the clip up without paying twice. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyokRemakeShotList = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var VERSION = 1, MAX_SHOTS = 60, MAX_PROMPT = 2000, MAX_JSON = 1000000, MAX_LISTS = 50, MAX_TAKES = 12;
  var FOLDER = 'Syok Remake shot lists', CLIP_FOLDER = 'Syok Remake clips', PIC_FOLDER = 'Syok Remake shot pictures';
  var RATIOS = ['16:9', '9:16', '1:1'], RESOLUTIONS = ['720p', '480p'];
  var STATUSES = ['ready', 'starting', 'making', 'check', 'kept', 'failed'];

  /* One entry per video engine. To add or change an engine, change it here only.
     usdPerClip is a measured number (25 Dec 2026: three 5 s clips at 720p used $0.88 of Modal credit), never a guess. */
  var ENGINES = {
    ltx: { label: 'LTX-2 on your own Modal GPU', provider: 'modal', model: 'ltx-i2v', seconds: [3, 5], usdPerClip: 0.29,
      costNote: 'About $0.29 a clip, measured on 5 s clips at 720p. Shorter clips and 480p were not measured. It comes out of your own Modal credit.' }
  };
  var ENGINE = 'ltx';

  function str(s, n) { return typeof s === 'string' ? s.slice(0, n) : ''; }
  function num(n) { return typeof n === 'number' && isFinite(n) && n >= 0 ? n : 0; }
  function plain(s) { return String(s == null ? '' : s).replace(/<br\s*\/?>/gi, ' ').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim(); }

  /* ---------- 1. reading a list ---------- */
  /* "0:35-0:42" -> 7, "5", "5s", "5 sec" -> 5; anything else -> 0 (not given) */
  function readSeconds(text) {
    var t = plain(text).replace(/[\u2012-\u2015\u2212]/g, '-');
    var CL = '(?:(\\d+):)?(\\d{1,3}):(\\d{2}(?:\\.\\d+)?)';
    var m = new RegExp('^' + CL + '\\s*(?:-|to)\\s*' + CL + '$', 'i').exec(t);
    if (m) {
      var a = (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3], b = (+m[4] || 0) * 3600 + +m[5] * 60 + +m[6];
      return b > a ? Math.round((b - a) * 10) / 10 : 0;
    }
    m = /^(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)?\.?$/i.exec(t);
    return m && +m[1] > 0 && +m[1] <= 600 ? +m[1] : 0;
  }
  function clipSeconds(want) {
    var opts = ENGINES[ENGINE].seconds, i;
    for (i = 0; i < opts.length; i++) if (want && want <= opts[i]) return opts[i];
    return opts[opts.length - 1];
  }

  var COLUMNS = [
    ['prompt', ['prompt', 'motion', 'motion prompt', 'video prompt', 'what happens', 'action', 'description', 'shot description', 'visual', 'visuals', 'picture', 'scene description']],
    ['label', ['#', 'no', 'no.', 'number', 'id', 'shot', 'shot id', 'shot no', 'shot no.', 'shot number', 'shot #']],
    ['time', ['seconds', 'sec', 'secs', 'duration', 'length', 'time', 'timecode']],
    ['first', ['first picture', 'first frame', 'first image', 'start picture', 'start frame', 'start image', 'ff', 'first']],
    ['last', ['last picture', 'last frame', 'last image', 'end picture', 'end frame', 'end image', 'lf', 'last']]
  ];
  function mapHeader(cells) {
    var names = cells.map(function (c) { return plain(c).toLowerCase(); }), map = {}, used = {};
    COLUMNS.forEach(function (c) {
      c[1].some(function (n) {
        var i = names.indexOf(n);
        if (i < 0 || used[i]) return false;
        map[c[0]] = i; used[i] = true; return true;
      });
    });
    map.unused = names.filter(function (n, i) { return n && !used[i]; });
    return map;
  }
  /* quoted CSV or tab-separated cells (what a spreadsheet puts on the clipboard) */
  function splitRows(text, sep) {
    var rows = [], row = [], cell = '', q = false, i, c;
    for (i = 0; i < text.length; i++) {
      c = text.charAt(i);
      if (q) { if (c === '"') { if (text.charAt(i + 1) === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && cell === '') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    row.push(cell); rows.push(row);
    return rows.filter(function (r) { return r.some(function (x) { return x.trim() !== ''; }); });
  }
  function pipeRow(line) { return line.trim().replace(/^\|/, '').replace(/\|$/, '').replace(/\\\|/g, '\u0001').split('|').map(function (c) { return c.replace(/\u0001/g, '|'); }); }

  /* finds the table in the text, if there is one: {map, rows} */
  function findTable(text) {
    var lines = text.split('\n'), i, map, rows;
    for (i = 0; i < lines.length - 1; i++) {
      if (lines[i].trim().charAt(0) !== '|' || !/^\s*\|?[\s:|-]*-[\s:|-]*$/.test(lines[i + 1])) continue;
      map = mapHeader(pipeRow(lines[i]));
      if (map.prompt === undefined) continue;
      rows = [];
      for (i += 2; i < lines.length && lines[i].trim().charAt(0) === '|'; i++) rows.push(pipeRow(lines[i]));
      return { map: map, rows: rows };
    }
    var head = lines[0], seps = ['\t', ',', ';'];
    for (i = 0; i < seps.length; i++) {
      if (head.indexOf(seps[i]) < 0) continue;
      rows = splitRows(text, seps[i]);
      map = mapHeader(rows[0]);
      if (map.prompt !== undefined) return { map: map, rows: rows.slice(1) };
    }
    return null;
  }

  function newShot(label, prompt, want) {
    return { key: '', label: label, prompt: prompt, wantSec: want || 0, seconds: clipSeconds(want), first: null, last: null, firstName: '', lastName: '',
      status: 'ready', job: '', takes: [], pick: -1, error: '' };
  }
  /* returns {ok, shots, notes[], error}. Nothing is dropped silently: whatever was not used is said in notes. */
  function parse(text) {
    text = String(text == null ? '' : text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    if (!text) return { ok: false, shots: [], notes: [], error: 'Paste your shots first, or open a file.' };
    var table = findTable(text), shots = [], notes = [], skipped = 0;
    if (table) {
      var m = table.map, get = function (r, k) { return m[k] === undefined ? '' : plain(r[m[k]]); };
      table.rows.forEach(function (r) {
        var p = get(r, 'prompt');
        if (!p) { if (r.some(function (c) { return plain(c); })) skipped++; return; }
        var s = newShot(get(r, 'label').slice(0, 40) || String(shots.length + 1), p, readSeconds(get(r, 'time')));
        s.firstName = get(r, 'first').slice(0, 200); s.lastName = get(r, 'last').slice(0, 200);
        shots.push(s);
      });
      if (skipped) notes.push(skipped + (skipped === 1 ? ' row has' : ' rows have') + ' no description, so ' + (skipped === 1 ? 'it was' : 'they were') + ' left out.');
      if (m.unused.length) notes.push('Columns not used: ' + m.unused.join(', ') + '.');
    } else {
      if (/^\s*\|/m.test(text)) return { ok: false, shots: [], notes: [], error: 'This table has no column that says what happens in the shot. Name one column \u201CPrompt\u201D and try again.' };
      text.split('\n').forEach(function (line) {
        var t = plain(line.replace(/^\s*[-*\u2022]\s+/, ''));
        if (!t) return;
        var label = '', want = 0, h = /^((?:[a-z0-9]+[_-])*(?:shot|sh)\s*\.?\s*\d+[a-z]?|\d+[a-z]?)\s*[.:)\-\u2013\u2014]\s+(.+)$/i.exec(t);
        if (h) { label = h[1]; t = h[2]; }
        var e = /\s*[([](\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?)[)\]]\.?$/i.exec(t);
        if (e && e.index > 0) { want = readSeconds(e[1]); t = t.slice(0, e.index); }
        shots.push(newShot(label || String(shots.length + 1), t, want));
      });
    }
    if (!shots.length) return { ok: false, shots: [], notes: notes, error: 'No shots were found in that text.' };
    if (shots.length > MAX_SHOTS) return { ok: false, shots: [], notes: notes, error: 'That is ' + shots.length + ' shots. One list holds up to ' + MAX_SHOTS + ': split it by scene or episode.' };
    var seen = {};
    shots.forEach(function (s) {
      var base = s.label, n = 2;
      while (seen[s.label.toLowerCase()]) s.label = base + ' (' + n++ + ')';
      if (s.label !== base) notes.push('Two shots are called \u201C' + base + '\u201D, so one is now \u201C' + s.label + '\u201D.');
      seen[s.label.toLowerCase()] = true;
      if (s.prompt.length > MAX_PROMPT) { s.prompt = s.prompt.slice(0, MAX_PROMPT); notes.push('Shot ' + s.label + ': the description was cut at ' + MAX_PROMPT + ' letters, the most the engine takes.'); }
    });
    return { ok: true, shots: shots, notes: notes, error: '' };
  }

  /* reading a changed list again: a shot with the same name keeps its pictures and clips; a shot that is gone stays only if it has clips */
  function mergeShots(oldShots, fresh) {
    var by = {}, out;
    (oldShots || []).forEach(function (s) { by[s.label.toLowerCase()] = s; });
    out = fresh.map(function (n) {
      var o = by[n.label.toLowerCase()];
      if (!o) return n;
      delete by[n.label.toLowerCase()];
      o.prompt = n.prompt; o.wantSec = n.wantSec; o.seconds = n.seconds; o.firstName = n.firstName; o.lastName = n.lastName;
      return o;
    });
    var left = Object.keys(by).map(function (k) { return by[k]; }).filter(function (s) { return s.takes.length || s.job || s.temp; });
    return { shots: out.concat(left), keptOld: left.map(function (s) { return s.label; }) };
  }

  /* ---------- 2. matching pictures to shots by file name ---------- */
  function baseName(n) { return String(n || '').replace(/^.*[\\/]/, '').trim(); }
  /* FILM_S1E01_SC04_SH07_FF_v05.jpg -> {shot:'7', ep:'1e1', sc:'4', which:'first', version:5, clean:true} */
  function readName(name) {
    var n = baseName(name).replace(/\.[a-z0-9]{2,5}$/i, ''), S = '(?:^|[\\s_.\\-])', E = '(?=[\\s_.\\-]|$)', m;
    var out = { shot: '', ep: '', sc: '', which: '', version: 0, clean: true };
    m = new RegExp(S + '(?:shot|sh)[\\s_.\\-]?0*(\\d+[a-z]?)' + E, 'i').exec(n) || /^0*(\d+[a-z]?)(?=[\s_.\-]|$)/i.exec(n);
    if (m) out.shot = m[1].toLowerCase();
    m = new RegExp(S + 's0*(\\d+)e0*(\\d+)' + E, 'i').exec(n); if (m) out.ep = m[1] + 'e' + m[2];
    m = new RegExp(S + '(?:sc|scene)[\\s_.\\-]?0*(\\d+)' + E, 'i').exec(n); if (m) out.sc = m[1];
    m = new RegExp(S + '(ff|first|start|lf|last|end)' + E + '(.*)$', 'i').exec(n);
    if (m) {
      out.which = /^(ff|first|start)$/i.test(m[1]) ? 'first' : 'last';
      out.clean = /^(?:[\s_.\-]*(?:frame|picture|image))?(?:[\s_.\-]*v?\d+)?$/i.test(m[2]); // FF_v02 is clean, FF_wetsrc_v01 is a working copy
    }
    m = new RegExp(S + 'v0*(\\d+)' + E, 'i').exec(n); if (m) out.version = +m[1];
    return out;
  }
  function shotKey(label) {
    var r = readName(label), m;
    if (!r.shot) { m = /(\d+[a-z]?)\s*$/i.exec(label); r.shot = m ? m[1].replace(/^0+(?=\d)/, '').toLowerCase() : ''; }
    return r;
  }
  /* files: [{name}]. Returns {picks:[{shot, label, which, index}], unmatched:[names], notes:[text]}.
     A file named in the list itself wins. Otherwise shot number + FF/LF decides, the newest version wins, working copies come last. */
  function matchPictures(shots, files) {
    var picks = [], used = {}, notes = [], info = files.map(function (f) { return readName(f.name); });
    shots.forEach(function (s) {
      var k = shotKey(s.label);
      ['first', 'last'].forEach(function (which) {
        var want = baseName(which === 'first' ? s.firstName : s.lastName).toLowerCase(), best = -1, others = [];
        files.forEach(function (f, i) {
          if (want && (baseName(f.name).toLowerCase() === want || baseName(f.name).toLowerCase().replace(/\.[a-z0-9]+$/, '') === want)) { best = i; others = []; want = '\u0000'; return; }
          if (want === '\u0000') return;
          var r = info[i];
          if (!k.shot || r.shot !== k.shot || (r.which || 'first') !== which) return;
          if ((k.ep && r.ep && k.ep !== r.ep) || (k.sc && r.sc && k.sc !== r.sc)) return;
          others.push(i);
          var b = best >= 0 ? info[best] : null;
          if (!b || (r.clean && !b.clean) || (r.clean === b.clean && r.version > b.version)) best = i;
        });
        if (best < 0) return;
        /* the same shot number from two episodes or scenes: never guess which one is meant */
        var mix = others.some(function (i) { return info[i].ep !== info[best].ep || info[i].sc !== info[best].sc; });
        if (mix) { others.forEach(function (i) { used[i] = 1; }); notes.push('Shot ' + s.label + ': pictures from more than one scene or episode fit the ' + which + ' picture, so none was placed. Choose it on the shot.'); return; }
        others.forEach(function (i) { used[i] = 1; });
        used[best] = 1; picks.push({ shot: s, label: s.label, which: which, index: best });
        if (others.length > 1) notes.push('Shot ' + s.label + ': ' + others.length + ' files fit the ' + which + ' picture, used ' + baseName(files[best].name) + '.');
      });
    });
    return { picks: picks, notes: notes, unmatched: files.filter(function (f, i) { return !used[i]; }).map(function (f) { return baseName(f.name); }) };
  }

  /* ---------- 3. checks and cost ---------- */
  function ratioOff(pic, ratio) {
    if (!pic || !pic.w || !pic.h) return false;
    var p = ratio.split(':');
    return Math.abs(pic.w / pic.h / (p[0] / p[1]) - 1) > 0.03;
  }
  /* blocking problems and warnings for one shot */
  function checkShot(s, list) {
    var block = [], warn = [], max = Math.max.apply(null, ENGINES[ENGINE].seconds);
    if (!s.first) block.push('Add the first picture.');
    if (s.prompt.trim().length < 3) block.push('Say what happens in this shot.');
    if (s.wantSec > max) warn.push('Your list says ' + s.wantSec + ' s, but this engine stops at ' + max + ' s. Split the shot in two if you need all of it.');
    if (ratioOff(s.first, list.ratio) || ratioOff(s.last, list.ratio)) warn.push('A picture is not ' + list.ratio + ', so its edges will be cut off.');
    return { ok: !block.length, block: block, warn: warn };
  }
  /* shots the "make all" button would make: complete, and never made or tried before */
  function toMake(list) { return list.shots.filter(function (s) { return s.status === 'ready' && !s.takes.length && !s.job && checkShot(s, list).ok; }); }
  function cost(n) {
    var usd = Math.round(n * ENGINES[ENGINE].usdPerClip * 100) / 100;
    return { clips: n, usd: usd, text: n ? n + (n === 1 ? ' clip' : ' clips') + ', about $' + usd.toFixed(2) + '.' : 'No clips to make.' };
  }

  /* ---------- 4. the saved list ---------- */
  function newId(now, rnd) { return 's' + Math.floor(now).toString(36) + Math.floor(rnd * 1679616).toString(36); }
  function make(title, now, rnd) { return { v: VERSION, id: newId(now, rnd), title: title || 'My shot list', ratio: '16:9', resolution: '720p', createdAt: now, updatedAt: now, nextKey: 1, shots: [] }; }
  function giveKeys(list) { list.shots.forEach(function (s) { if (!s.key) s.key = 'k' + list.nextKey++; }); return list; }
  function https(u) { u = str(u, 2048); return /^https:\/\/[^\s<>"']+$/.test(u) ? u : ''; }
  function cleanPic(p) { var u = p && https(p.url); return u ? { name: str(p.name, 200), url: u, w: num(p.w), h: num(p.h) } : null; }
  function cleanShot(s) {
    if (!s || typeof s !== 'object' || !/^k\d{1,6}$/.test(s.key || '')) return null;
    var secs = ENGINES[ENGINE].seconds, takes = (Array.isArray(s.takes) ? s.takes : []).slice(-MAX_TAKES).map(function (t) { var u = t && https(t.url); return u ? { url: u, n: num(t.n) } : null; }).filter(Boolean);
    var o = { key: s.key, label: str(s.label, 60) || s.key, prompt: str(s.prompt, MAX_PROMPT), wantSec: num(s.wantSec), seconds: secs.indexOf(s.seconds) >= 0 ? s.seconds : secs[secs.length - 1],
      first: cleanPic(s.first), last: cleanPic(s.last), firstName: str(s.firstName, 200), lastName: str(s.lastName, 200),
      status: STATUSES.indexOf(s.status) >= 0 ? s.status : 'ready', job: /^[A-Za-z0-9_-]{4,600}$/.test(s.job || '') ? s.job : '', takes: takes,
      pick: typeof s.pick === 'number' && s.pick >= 0 && s.pick < takes.length ? Math.floor(s.pick) : takes.length - 1, error: str(s.error, 400) };
    if (o.job) o.status = 'making';
    else if (o.status === 'starting' || o.status === 'making') { o.status = 'failed'; o.error = 'The page was closed while this clip was starting. It may already have been charged: look at your Modal usage before you make it again.'; }
    else if ((o.status === 'check' || o.status === 'kept') && !takes.length) o.status = 'ready';
    return o;
  }
  function clean(l) {
    if (!l || typeof l !== 'object' || l.v !== VERSION || !/^s[a-z0-9]{6,20}$/.test(l.id || '')) return null;
    var seen = {}, shots = (Array.isArray(l.shots) ? l.shots : []).slice(0, MAX_SHOTS + 40).map(cleanShot).filter(function (s) { if (!s || seen[s.key]) return false; seen[s.key] = 1; return true; });
    var top = shots.reduce(function (a, s) { return Math.max(a, +s.key.slice(1)); }, 0);
    return { v: VERSION, id: l.id, title: str(l.title, 120).trim() || 'My shot list', ratio: RATIOS.indexOf(l.ratio) >= 0 ? l.ratio : '16:9', resolution: RESOLUTIONS.indexOf(l.resolution) >= 0 ? l.resolution : '720p',
      createdAt: num(l.createdAt), updatedAt: num(l.updatedAt), nextKey: Math.max(top + 1, num(l.nextKey)), shots: shots };
  }
  /* what is written to storage: the plain fields only, never picture data or a clip still in memory */
  function serialize(list) {
    return JSON.stringify(list, function (k, v) { return k === 'src' || k === 'temp' ? undefined : v; });
  }
  function parseSaved(text) {
    if (typeof text !== 'string' || text.length > MAX_JSON) return null;
    try { return clean(JSON.parse(text)); } catch (e) { return null; }
  }
  function safeName(s, n) { return String(s).replace(/[^\w .-]+/g, '_').trim().slice(0, n) || 'x'; }

  function put(apiRaw, folder, name, type, body) {
    return Promise.resolve(apiRaw('/v1/store/files?folder=' + encodeURIComponent(folder) + '&name=' + encodeURIComponent(name), { method: 'PUT', headers: { 'Content-Type': type }, body: body })).then(function (r) {
      if (r && r.ok) return r.json();
      return Promise.resolve(r && r.json ? r.json() : {}).catch(function () { return {}; }).then(function (j) {
        throw new Error(String((j && (j.message || j.error)) || 'Saving failed (' + (r ? r.status : 'no answer') + ').').slice(0, 200));
      });
    }).then(function (j) {
      var f = (j && j.file) || {};
      if (!https(f.url)) throw new Error('Your storage did not answer with a link.');
      return f;
    });
  }
  function dataToBlob(d) {
    var m = /^data:([a-z]+\/[a-z0-9.+-]+)(?:;[a-z0-9=.+-]+)*;base64,(.*)$/i.exec(d || '');
    if (!m) throw new Error('The file could not be read.');
    var bin = atob(m[2]), b = new Uint8Array(bin.length), i;
    for (i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return new Blob([b], { type: m[1].toLowerCase() });
  }
  var FILE_RE = /__(s[a-z0-9]{6,20})(?: \(\d+\))?\.json$/;
  function listFiles(apiRaw) {
    return Promise.resolve(apiRaw('/v1/store/files')).then(function (r) {
      if (!r || !r.ok) throw new Error('Could not open your saved shot lists (' + (r ? r.status : 'no answer') + ').');
      return r.json();
    }).then(function (j) {
      return (j.files || []).filter(function (f) { return f && f.kind !== 'folder' && f.folder === FOLDER && FILE_RE.test(f.name || '') && https(f.url); })
        .map(function (f) { return { id: FILE_RE.exec(f.name)[1], fid: f.id, url: f.url, at: num(f.createdAt) }; })
        .sort(function (a, b) { return b.at - a.at; });
    });
  }
  function loadAll(apiRaw, fetchFn) {
    return listFiles(apiRaw).then(function (files) {
      var seen = {}, pick = files.filter(function (f) { if (seen[f.id]) return false; seen[f.id] = 1; return true; }).slice(0, MAX_LISTS);
      return Promise.all(pick.map(function (f) {
        return Promise.resolve(fetchFn(f.url)).then(function (r) { return r && r.ok ? r.text() : ''; }).then(function (t) { var l = parseSaved(t); return l && l.id === f.id ? l : null; }, function () { return null; });
      })).then(function (a) {
        var good = a.filter(Boolean).sort(function (x, y) { return y.updatedAt - x.updatedAt; });
        return { lists: good, unreadable: pick.length - good.length };
      });
    });
  }
  /* pictures first (each once), then the list, then the older copies of the same list are removed */
  function save(apiRaw, list, now) {
    var pics = [];
    list.shots.forEach(function (s) { [s.first, s.last].forEach(function (p) { if (p && !p.url && p.src) pics.push([s, p]); }); });
    return pics.reduce(function (p, x) {
      return p.then(function () {
        var b = dataToBlob(x[1].src);
        return put(apiRaw, PIC_FOLDER, safeName(list.title, 24) + '_' + safeName(x[0].label, 16) + '_' + safeName(x[1].name.replace(/\.[^.]*$/, ''), 30) + '.jpg', b.type, b).then(function (f) { x[1].url = f.url; });
      });
    }, Promise.resolve()).then(function () {
      list.updatedAt = now;
      return put(apiRaw, FOLDER, safeName(list.title, 40) + '__' + list.id + '.json', 'application/json', serialize(list));
    }).then(function (f) {
      return listFiles(apiRaw).then(function (files) {
        return Promise.all(files.filter(function (x) { return x.id === list.id && x.fid !== f.id; }).map(function (x) {
          return Promise.resolve(apiRaw('/v1/store/files/' + encodeURIComponent(x.fid), { method: 'DELETE' })).catch(function () {});
        }));
      }).catch(function () {});
    }).then(function () { return list; });
  }
  function remove(apiRaw, id) {
    return listFiles(apiRaw).then(function (files) {
      return Promise.all(files.filter(function (f) { return f.id === id; }).map(function (f) {
        return Promise.resolve(apiRaw('/v1/store/files/' + encodeURIComponent(f.fid), { method: 'DELETE' })).then(function (r) { if (!r || !r.ok) throw new Error('Could not delete it. Try again.'); });
      }));
    });
  }

  /* ---------- 5. making clips ---------- */
  function buildBody(shot, list, first, last) {
    var e = ENGINES[ENGINE], b = { provider: e.provider, model: e.model, prompt: shot.prompt.trim(), images: [first], aspect: list.ratio, resolution: list.resolution, duration: shot.seconds,
      raw: true /* the user's own words are sent exactly as written, not rewritten by the prompt helper */ };
    if (last) b.lastImage = last;
    return b;
  }
  /* answers that end a job for good; anything else (a dropped connection, a busy server) keeps the job so it can be asked again for free */
  function isFinal(msg) { return /couldn't make this one|finished but sent no|refused this one|isn't valid/i.test(msg); }
  function msgOf(e) { return String((e && e.message) || e || 'Unknown error').slice(0, 240); }

  /* d = { api, apiRaw, picture(pic) -> Promise<data URL>, save() -> Promise, changed(shot), sleep, pollMs, maxPolls } */
  function storeTake(shot, list, d, dataUrl) {
    var n = shot.takes.reduce(function (a, t) { return Math.max(a, t.n); }, 0) + 1;
    return Promise.resolve().then(function () {
      if (/^https:\/\//.test(dataUrl)) return { url: dataUrl };
      return put(d.apiRaw, CLIP_FOLDER, safeName(list.title, 30) + '_' + safeName(shot.label, 20) + '_take' + n + '.mp4', 'video/mp4', dataToBlob(dataUrl));
    }).then(function (f) {
      shot.takes = shot.takes.concat([{ url: f.url, n: n }]).slice(-MAX_TAKES);
      shot.pick = shot.takes.length - 1; shot.status = 'check'; shot.job = ''; shot.error = ''; delete shot.temp;
      d.changed(shot);
      return d.save().then(function () { return true; }, function (e) { shot.error = 'The clip is saved in My Files, but the list could not be saved: ' + msgOf(e); d.changed(shot); return false; });
    }, function (e) {
      shot.temp = dataUrl; shot.status = 'check';
      shot.error = 'The clip is made but could not be saved: ' + msgOf(e) + ' Download it now, or press \u201CSave again\u201D. It is not charged again.';
      d.changed(shot);
      return false;
    });
  }
  /* free: asks how an already started clip is doing until it is ready */
  function follow(shot, list, d) {
    var wait = d.sleep || function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); }, n = 0, bad = 0, max = d.maxPolls || 480;
    function pause(msg) { shot.error = msg; d.changed(shot); return false; }
    function ask() {
      return Promise.resolve().then(function () { return d.api('/v1/gen/job?job=' + encodeURIComponent(shot.job), { method: 'GET' }); }).then(function (r) {
        bad = 0;
        if (r && r.url) return storeTake(shot, list, d, r.url);
        return again();
      }, function (e) {
        if (isFinal(msgOf(e))) {
          shot.job = ''; shot.status = 'failed'; shot.error = msgOf(e); d.changed(shot);
          return d.save().then(function () { return false; }, function () { return false; });
        }
        if (++bad >= 5) return pause('Could not ask how this clip is doing: ' + msgOf(e) + ' It is still kept. Press \u201CCheck again\u201D, which is free.');
        return again();
      });
    }
    function again() {
      if (++n >= max) return pause('This clip is taking very long. It is still kept. Press \u201CCheck again\u201D later, which is free.');
      return wait(d.pollMs || 5000).then(ask);
    }
    shot.status = 'making'; shot.error = ''; d.changed(shot);
    return ask();
  }
  /* one paid clip. Resolves true when the clip is made and saved, false when it stopped (shot.error says why). */
  function makeOne(shot, list, d) {
    var before = shot.status, body;
    function halt(msg) { shot.status = shot.takes.length ? before : 'ready'; shot.error = msg + ' Nothing was started or charged.'; d.changed(shot); return false; }
    var c = checkShot(shot, list);
    if (!c.ok) return Promise.resolve(halt(c.block.join(' ')));
    if (shot.job || shot.temp) return Promise.resolve(halt('This shot still has a clip on the way.'));
    shot.error = ''; shot.status = 'starting'; d.changed(shot);
    return Promise.resolve().then(function () { return Promise.all([d.picture(shot.first), shot.last ? d.picture(shot.last) : '']); }).then(function (p) {
      body = JSON.stringify(buildBody(shot, list, p[0], p[1]));
      return d.save();
    }).then(function () { return true; }, function (e) { return halt(msgOf(e)); }).then(function (go) {
      if (!go) return false;
      return Promise.resolve().then(function () { return d.api('/v1/gen/run', { method: 'POST', body: body }); }).then(function (r) {
        if (r && r.url) return storeTake(shot, list, d, r.url);
        if (!r || !r.job) throw new Error('No clip and no job code came back.');
        shot.job = r.job; shot.status = 'making'; d.changed(shot);
        return d.save().catch(function () { /* the page still holds the job; follow() saves again at the end */ }).then(function () { return follow(shot, list, d); });
      }).catch(function (e) {
        var sure = e && (e.code === 'no_key' || e.status === 400 || e.status === 401 || e.status === 429);
        shot.status = !sure ? 'failed' : shot.takes.length ? before : 'ready'; // surely not charged: the shot can simply be made later
        shot.error = msgOf(e) + (sure ? ' Nothing was charged.' : ' It may have started: look at your Modal usage before you make it again.');
        d.changed(shot);
        return d.save().then(function () { return false; }, function () { return false; });
      });
    });
  }
  /* one after another; stops at the first shot that does not finish, or when control.stop is set */
  function makeAll(shots, list, d, opts) {
    if (!opts || opts.confirmed !== true) return Promise.reject(new Error('Clips use your own Modal credit and need your confirmation first. Nothing was started.'));
    var control = opts.control || {}, done = 0;
    function next(i) {
      if (i >= shots.length) return { done: done, stopped: '' };
      if (control.stop) return { done: done, stopped: 'you' };
      return makeOne(shots[i], list, d).then(function (ok) {
        if (!ok) return { done: done, stopped: 'error', label: shots[i].label };
        done++; return next(i + 1);
      });
    }
    return Promise.resolve().then(function () { return next(0); });
  }

  return {
    ENGINES: ENGINES, ENGINE: ENGINE, RATIOS: RATIOS, RESOLUTIONS: RESOLUTIONS, MAX_SHOTS: MAX_SHOTS, MAX_PROMPT: MAX_PROMPT, FOLDER: FOLDER, CLIP_FOLDER: CLIP_FOLDER, PIC_FOLDER: PIC_FOLDER,
    parse: parse, readSeconds: readSeconds, clipSeconds: clipSeconds, newShot: newShot, mergeShots: mergeShots, readName: readName, matchPictures: matchPictures,
    checkShot: checkShot, toMake: toMake, cost: cost, make: make, giveKeys: giveKeys, clean: clean, serialize: serialize, parseSaved: parseSaved,
    loadAll: loadAll, save: save, remove: remove, buildBody: buildBody, storeTake: storeTake, follow: follow, makeOne: makeOne, makeAll: makeAll
  };
});
