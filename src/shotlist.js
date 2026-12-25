/* Syok Remake: "Use my own shot list". Pure functions, no DOM, no network.
   Turns a typed table, a CSV file or plain numbered text into rows, says row by row in plain English what is wrong, splits a
   shot that is longer than one clip into visible parts (never cut silently), and gives normal Remake scenes (src/tasks.js).
   Everything here is untrusted input: sizes, rows and text lengths are capped, and the page escapes whatever it shows. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else root.SyokRemakeShotList = factory(root.SyokRemakeCore);
})(typeof self !== 'undefined' ? self : this, function (core) {
  'use strict';
  var MAX_CLIP_SEC = core.maxSceneSecFor('wan');   // the longest clip the engine makes (5 s)
  var MIN_CLIP_SEC = 1;
  var LIMITS = Object.freeze({ fileBytes: 200000, textChars: 200000, shots: 60, scenes: 60, totalSec: 180,
    title: 80, name: 60, action: 500, camera: 150, sound: 300, pictureBytes: 10 * 1024 * 1024, pictureName: 120 });
  var FIELDS = ['name', 'action', 'seconds', 'camera', 'sound', 'first', 'last'];
  var LABEL = { name: 'shot name', action: 'what happens', seconds: 'seconds', camera: 'camera', sound: 'dialogue or sound note', first: 'first picture', last: 'last picture' };
  var IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']; // the picture types src/visioncheck.js accepts
  // Prices per unit, Alibaba Singapore (International), read on Alibaba's own model pages. Clips: 720P, both Wan flash models cost the same.
  var PRICES = Object.freeze({ clipPerSecond: 0.036, picture: 0.035 });

  /* ---------- small helpers ---------- */
  function clean(s) {
    return String(s === undefined || s === null ? '' : s).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
  }
  function line(s) { return clean(s).replace(/\s+/g, ' ').trim(); }
  function plain(s) { return line(s).replace(/<br\s*\/?>/gi, ' ').replace(/\*\*|__/g, '').trim(); } // table cells copied from a document
  function short(s, n) { s = line(s); return s.length > n ? s.slice(0, n) + '\u2026' : s; }
  function round1(n) { return Math.round(n * 10) / 10; }
  function blankRow(key) { return { key: key || '', name: '', action: '', seconds: '', camera: '', sound: '', first: null, last: null, firstName: '', lastName: '', parts: null }; }
  function newKey(rnd) { return 'k' + Math.floor(rnd * 2176782336).toString(36); }
  function isBlank(r) { return !line(r.name) && !line(r.action) && !line(r.seconds) && !line(r.camera) && !line(r.sound) && !r.first && !r.last && !line(r.firstName) && !line(r.lastName); }

  /* ---------- seconds: 5, 5s, "4,5 sec", 0:05, 1 min, or a time range 0:12-0:18 ---------- */
  var CLOCK = '(?:\\d{1,2}:)?\\d{1,2}:\\d{2}(?:[.,]\\d+)?';
  var DASH = '\\s*(?:-|\u2013|\u2014|to)\\s*';
  function clock(t) { return t.replace(',', '.').split(':').reduce(function (a, p) { return a * 60 + Number(p); }, 0); }
  function parseSeconds(v) {
    var t = line(v).toLowerCase().replace(/^(?:~|about|approx\.?)\s*/, '');
    if (!t) return { ok: false, empty: true };
    var m = new RegExp('^(' + CLOCK + ')' + DASH + '(' + CLOCK + ')$').exec(t), sec;
    if (m) {
      sec = clock(m[2]) - clock(m[1]);
      return sec > 0 ? { ok: true, sec: round1(sec), range: true } : { ok: false, reason: 'The end time is not after the start time.' };
    }
    if (new RegExp('^' + CLOCK + '$').test(t)) sec = clock(t);
    else if ((m = /^(\d+(?:[.,]\d+)?)\s*(?:s|sec|secs|second|seconds|saat|")?$/.exec(t))) sec = Number(m[1].replace(',', '.'));
    else if ((m = /^(\d+(?:[.,]\d+)?)\s*(?:m|min|mins|minute|minutes|minit)$/.exec(t))) sec = Number(m[1].replace(',', '.')) * 60;
    else if (/^\d+(?:[.,]\d+)?\s*(?:-|\u2013|\u2014|to)\s*\d+/.test(t)) return { ok: false, reason: '\u201C' + short(v, 20) + '\u201D could mean two things. Type one number, for example 4.' };
    else return { ok: false, reason: '\u201C' + short(v, 20) + '\u201D is not a length. Type a number of seconds, for example 4.' };
    return { ok: true, sec: round1(sec) };
  }

  /* ---------- a table file: CSV, semicolons, tabs, or a table copied from a document (| a | b |) ---------- */
  function sniff(text) {
    var first = text.split('\n').filter(function (l) { return l.trim(); })[0] || '', best = ',', n = 0;
    [',', ';', '\t'].forEach(function (d) {
      var c = first.replace(/"[^"]*"/g, '').split(d).length - 1;
      if (c > n) { n = c; best = d; }
    });
    return best;
  }
  function parseDelimited(text, delim) {
    var rows = [], row = [], cell = '', quoted = false, openLine = 0, ln = 1, i, c;
    for (i = 0; i < text.length; i++) {
      c = text[i];
      if (c === '\n') ln++;
      if (quoted) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c;
      } else if (c === '"' && cell.trim() === '') { quoted = true; cell = ''; openLine = ln; }
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return { rows: rows, openQuote: quoted ? openLine : 0 };
  }
  function pipeRow(l) {
    return l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(function (c) { return c.replace(/\\\|/g, '|'); });
  }
  function pipeTables(text) { // groups of consecutive lines that start with |
    var out = [], cur = null;
    text.split('\n').forEach(function (l) {
      if (/^\s*\|/.test(l)) { if (!cur) { cur = []; out.push(cur); } if (!/^\s*\|?[\s:|-]+$/.test(l)) cur.push(pipeRow(l)); }
      else cur = null;
    });
    return out.filter(function (t) { return t.length; });
  }

  /* ---------- forgiving header names ---------- */
  var NAMES = {
    name: ['shot', 'shot no', 'shot number', 'shot name', 'shot id', 'no', 'number', 'id', 'name', 'title', 'scene', 'scene no', 'scene number', 'clip', 'nama', 'babak', ''],
    action: ['what happens', 'action', 'what', 'description', 'desc', 'visual', 'visuals', 'picture description', 'content', 'story', 'event', 'on screen', 'what we see', 'prompt', 'aksi', 'keterangan'],
    seconds: ['seconds', 'second', 'secs', 'sec', 's', 'duration', 'length', 'time', 'timing', 'timecode', 'dur', 'runtime', 'masa', 'saat', 'tempoh'],
    camera: ['camera', 'framing', 'camera framing', 'shot size', 'shot type', 'size', 'angle', 'camera angle', 'camera movement', 'movement', 'move', 'lens', 'composition', 'kamera'],
    sound: ['dialogue', 'dialog', 'sound', 'audio', 'sound note', 'sound notes', 'dialogue or sound note', 'dialogue sound', 'dialogue or sound', 'voice', 'voice over', 'voiceover', 'vo', 'v o', 'music', 'sfx', 'line', 'lines', 'bunyi'],
    first: ['first picture', 'first image', 'first frame', 'start picture', 'start image', 'start frame', 'opening picture', 'picture', 'image', 'pictures', 'images', 'gambar'],
    last: ['last picture', 'last image', 'last frame', 'end picture', 'end image', 'end frame', 'closing picture']
  };
  var WORDS = [['first', /\b(first|start|opening)\b.*\b(picture|image|frame|photo)\b/], ['last', /\b(last|end|ending|closing)\b.*\b(picture|image|frame|photo)\b/],
    ['seconds', /\b(seconds?|secs?|duration|length|timecode|time)\b/], ['camera', /\b(camera|framing|angle|lens)\b/], ['sound', /\b(dialogue?|sound|audio|music|voice)\b/],
    ['action', /\b(what happens|action|description|visuals?|happens)\b/], ['name', /^(shot|scene)\b.{0,12}$/]];
  function headerField(h) {
    h = plain(h);
    if (h === '#') return 'name';
    var k = h.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(), i;
    if (!k) return '';
    for (i = 0; i < FIELDS.length; i++) if (NAMES[FIELDS[i]].indexOf(k) >= 0) return FIELDS[i];
    for (i = 0; i < WORDS.length; i++) if (k.length <= 40 && WORDS[i][1].test(k)) return WORDS[i][0];
    return '';
  }
  // Film scripts often head the "what happens" column "Picture": with no other such column, that is what it means.
  function mapHeader(cells) {
    var map = cells.map(headerField);
    if (map.indexOf('action') < 0) {
      for (var i = 0; i < cells.length; i++) if (/^(pictures?|images?|gambar)$/i.test(plain(cells[i]))) { map[i] = 'action'; break; }
    }
    return map;
  }
  function rowsFromTable(table, notes) {
    table = table.filter(function (r) { return r.some(function (c) { return line(c); }); });
    if (!table.length) return [];
    var map = mapHeader(table[0]), known = map.filter(Boolean);
    var distinct = known.filter(function (f, i) { return known.indexOf(f) === i; });
    var hasHeader = distinct.length >= 2 || (table[0].length === 1 && known.length === 1);
    if (hasHeader) {
      var lost = table[0].filter(function (h, i) { return !map[i] && line(h); }).map(function (h) { return '\u201C' + short(plain(h), 30) + '\u201D'; });
      if (lost.length) notes.push('Not used, because Remake has no place for ' + (lost.length === 1 ? 'it' : 'them') + ': ' + lost.slice(0, 6).join(', ') + (lost.length > 6 ? ' and ' + (lost.length - 6) + ' more' : '') + '.');
      if (known.indexOf('action') < 0) notes.push('No column says what happens. Name one column \u201CWhat happens\u201D (or Action, Description, Visual).');
      table = table.slice(1);
    } else {
      map = FIELDS.slice();
      notes.push('No header row was recognised, so the columns were read in this order: ' + FIELDS.map(function (f) { return LABEL[f]; }).join(', ') + '. Check every row.');
    }
    var extra = 0;
    var rows = table.map(function (cells) {
      var r = blankRow();
      cells.forEach(function (c, i) {
        var f = map[i], v = plain(c);
        if (!v) return;
        if (i >= map.length) { extra++; return; }
        if (!f) return;
        if (f === 'first') f = 'firstName'; else if (f === 'last') f = 'lastName';
        r[f] = r[f] ? r[f] + ' / ' + v : v; // two columns for the same thing (Dialogue and Sound) are joined, not dropped
      });
      return r;
    }).filter(function (r) { return !isBlank(r); });
    if (extra) notes.push(extra + ' cell' + (extra === 1 ? ' is' : 's are') + ' past the last column and ' + (extra === 1 ? 'was' : 'were') + ' not used. A comma inside a sentence needs quote marks around the sentence.');
    return rows;
  }
  function tooBig(text) {
    return text.length > LIMITS.textChars ? 'That is too long (' + Math.round(text.length / 1000) + ' thousand characters; the most is ' + LIMITS.textChars / 1000 + ' thousand). Nothing was read.' : '';
  }
  function finish(rows, notes, what) {
    if (!rows.length) return { ok: false, rows: [], notes: notes, error: 'No shots were found in ' + what + '.' };
    if (rows.length > LIMITS.shots) return { ok: false, rows: [], notes: notes, error: 'That has ' + rows.length + ' shots; the most is ' + LIMITS.shots + ' in one list. Split it into two lists. Nothing was read.' };
    return { ok: true, rows: rows, notes: notes, error: '' };
  }
  function parseTables(text, notes) {
    var tables = pipeTables(text), good = tables.filter(function (t) { return mapHeader(t[0]).indexOf('action') >= 0; });
    var use = good.length ? good : tables.slice(0, 1), rows = [];
    use.forEach(function (t) { rows = rows.concat(rowsFromTable(t, notes)); });
    if (tables.length > use.length || /^\s*[^|\s]/m.test(text)) notes.push('Only the shot table was read. The other text and tables around it were left out.');
    return rows;
  }
  function parseCsv(input) {
    var text = clean(input), notes = [], big = tooBig(text);
    if (big) return { ok: false, rows: [], notes: [], error: big };
    if (!text.trim()) return { ok: false, rows: [], notes: [], error: 'There is nothing to read yet. Paste a CSV or choose a file.' };
    if (pipeTables(text).some(function (t) { return t.length > 1 && t[0].length > 1; })) return finish(parseTables(text, notes), notes, 'that table');
    var p = parseDelimited(text, sniff(text));
    if (p.openQuote) return { ok: false, rows: [], notes: [], error: 'A quote mark (") opened on line ' + p.openQuote + ' is never closed, so the rows after it run together. Close it and try again.' };
    return finish(rowsFromTable(p.rows, notes), notes, 'that CSV');
  }
  /* what a chosen file holds: bytes -> text, or a plain reason */
  function fileText(name, bytes) {
    if (bytes.length > LIMITS.fileBytes) return { ok: false, error: 'That file is too big (' + Math.round(bytes.length / 1000) + ' KB; the most is ' + LIMITS.fileBytes / 1000 + ' KB). Nothing was read.' };
    if (!bytes.length) return { ok: false, error: 'That file is empty.' };
    if (/\.(xlsx?|ods|numbers)$/i.test(name) || (bytes[0] === 0x50 && bytes[1] === 0x4b)) return { ok: false, error: 'That is a spreadsheet file, not a CSV. In your spreadsheet choose Save as or Download, then CSV, and pick that file.' };
    var enc = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8', text = new TextDecoder(enc).decode(bytes);
    if (text.indexOf('\ufffd') >= 0) text = new TextDecoder('windows-1252').decode(bytes); // older Excel files
    if (text.indexOf('\u0000') >= 0) return { ok: false, error: 'That file is not text, so it cannot be a CSV.' };
    return { ok: true, text: text };
  }

  /* ---------- plain numbered text: one shot per line or block ---------- */
  var DUR = '(?:' + CLOCK + DASH + CLOCK + '|\\d+(?:[.,]\\d+)?\\s*(?:seconds|second|secs|sec|s))';
  var START = /^\s*(?:[-*]\s+)?(?:\*\*)?(?:(?:shot|scene|babak)\s*#?\s*([0-9]{1,3}[a-z]?)\s*(?:[.):\-\u2013\u2014]\s*|\s+|$)|#?([0-9]{1,3}[a-z]?)\s*[.):\-\u2013\u2014]\s+)(.*)$/i;
  var LABELS = /(^|[\n.,;|]\s*)(camera|framing|angle|dialogue|dialog|sound|audio|music|seconds|duration|length|time|first (?:picture|image|frame)|last (?:picture|image|frame)|what happens|action)\s*:\s*/gi;
  function readBlock(name, body) {
    var r = blankRow(), text;
    r.name = line(name);
    text = body.replace(LABELS, function (all, pre, label) { return (pre.indexOf('.') >= 0 ? '.' : '') + '\n\u0001' + label.toLowerCase() + '\u0002'; });
    var lines = text.split('\n'), cur = 'action';
    lines.forEach(function (l) {
      var m = /^\u0001([^\u0002]+)\u0002(.*)$/.exec(l), v = m ? m[2] : l;
      if (m) cur = headerField(m[1]);
      v = plain(v); if (!v) return;
      var k = cur === 'first' ? 'firstName' : cur === 'last' ? 'lastName' : cur;
      if (k !== 'action') v = v.replace(/[;|]$/, '').trim();
      if (k !== 'action' && k !== 'sound') v = v.replace(/\.$/, '');
      r[k] = r[k] ? r[k] + ' ' + v : v;
      if (k === 'seconds') cur = 'action';
    });
    if (!r.seconds) { // a length in brackets anywhere, or on its own at the very start or end
      [new RegExp('\\s*[\\[(]\\s*(' + DUR + ')\\s*[\\])]\\s*', 'i'), new RegExp('^(' + DUR + ')\\s*[,:;|.\u2013\u2014-]\\s+', 'i'), new RegExp('\\s*[,;|\u2013\u2014-]\\s*(' + DUR + ')\\.?$', 'i')].some(function (re) {
        var m = re.exec(r.action);
        if (!m) return false;
        r.seconds = line(m[1]); r.action = line(r.action.slice(0, m.index) + ' ' + r.action.slice(m.index + m[0].length)).replace(/ +([.,;:])/g, '$1').replace(/^[-:\u2013\u2014,.]\s*/, '');
        return true;
      });
    }
    return r;
  }
  function parseText(input) {
    var text = clean(input), notes = [], big = tooBig(text);
    if (big) return { ok: false, rows: [], notes: [], error: big };
    if (!text.trim()) return { ok: false, rows: [], notes: [], error: 'There is nothing to read yet. Type or paste your shots first.' };
    if (pipeTables(text).some(function (t) { return t.length > 1 && t[0].length > 1; })) return finish(parseTables(text, notes), notes, 'that table');
    var lines = text.split('\n'), rows = [], cur = null, before = 0;
    if (lines.some(function (l) { return START.test(l); })) {
      lines.forEach(function (l) {
        var m = START.exec(l);
        if (m) { cur = { name: m[1] || m[2], body: m[3] }; rows.push(cur); }
        else if (cur) cur.body += '\n' + l;
        else if (l.trim()) before++;
      });
      if (before) notes.push(before + ' line' + (before === 1 ? '' : 's') + ' before the first numbered shot ' + (before === 1 ? 'was' : 'were') + ' left out.');
    } else {
      var blocks = text.split(/\n\s*\n/).filter(function (b) { return b.trim(); });
      var perBlock = blocks.length > 1 && blocks.some(function (b) { return b.trim().indexOf('\n') >= 0; });
      (perBlock ? blocks : lines.filter(function (l) { return l.trim(); })).forEach(function (b, i) { rows.push({ name: String(i + 1), body: b }); });
      notes.push('No shot numbers were found, so each ' + (perBlock ? 'block' : 'line') + ' was read as one shot.');
    }
    return finish(rows.map(function (r) { return readBlock(r.name, r.body); }), notes, 'that text');
  }

  /* ---------- parts: a shot longer than one clip ---------- */
  function splitSeconds(sec, max) {
    return core.planScenes(sec, [], { maxSceneSec: max || MAX_CLIP_SEC }).map(function (s) { return round1(s.end - s.start); });
  }

  /* ---------- the row-by-row check ----------
     level 'error' stops the list from going on; 'note' only tells. */
  function checkRows(rows) {
    var items = [], seen = {}, total = 0, scenes = 0, errors = 0, notes = 0, n = 0, list = [];
    rows.forEach(function (r, index) {
      var it = { index: index, row: r, blank: isBlank(r), problems: [], seconds: 0, parts: [], name: '' };
      items.push(it);
      if (it.blank) return;
      n++;
      function bad(field, text) { it.problems.push({ level: 'error', field: field, text: text }); errors++; }
      function note(field, text) { it.problems.push({ level: 'note', field: field, text: text }); notes++; }
      it.name = line(r.name) || String(n);
      if (line(r.name)) { var low = it.name.toLowerCase(); if (seen[low]) note('name', 'Another shot is also called \u201C' + short(it.name, 20) + '\u201D. That works, but it is easy to mix them up.'); seen[low] = 1; }
      ['name', 'action', 'camera', 'sound'].forEach(function (f) {
        var len = line(r[f]).length;
        if (len > LIMITS[f]) bad(f, 'The ' + LABEL[f] + ' is too long: ' + len + ' characters, the most is ' + LIMITS[f] + '. Shorten it.');
      });
      if (!line(r.action)) bad('action', 'Say what happens in this shot.');
      ['first', 'last'].forEach(function (f) {
        var nm = line(r[f + 'Name']);
        if (!nm || r[f]) return;
        note(f, /^https?:/i.test(nm) ? 'The ' + LABEL[f] + ' is a web link. Remake does not open links from a list: save the picture and choose the file here.'
          : 'Your list names the picture \u201C' + short(nm, 40) + '\u201D. Choose that file here, or go on without it.');
      });
      var s = parseSeconds(r.seconds);
      if (s.empty) { it.seconds = MAX_CLIP_SEC; note('seconds', 'No length was given, so ' + MAX_CLIP_SEC + ' s (one clip) is used.'); }
      else if (!s.ok) { bad('seconds', s.reason); return; }
      else it.seconds = s.sec;
      if (it.seconds < MIN_CLIP_SEC) { bad('seconds', 'A shot must be at least ' + MIN_CLIP_SEC + ' second long.'); return; }
      if (it.seconds > LIMITS.totalSec) { bad('seconds', 'A shot cannot be longer than ' + LIMITS.totalSec + ' seconds.'); return; }
      if (r.parts && r.parts.length > 1) {
        it.parts = r.parts.map(function (p, i) {
          var ps = parseSeconds(p.seconds), sec = ps.ok ? ps.sec : 0, act = line(p.action) || line(r.action);
          if (!ps.ok || sec < MIN_CLIP_SEC || sec > MAX_CLIP_SEC) bad('part' + i, 'Part ' + (i + 1) + ' must be ' + MIN_CLIP_SEC + ' to ' + MAX_CLIP_SEC + ' seconds long.');
          if (act.length > LIMITS.action) bad('part' + i, 'The text of part ' + (i + 1) + ' is too long: ' + act.length + ' characters, the most is ' + LIMITS.action + '.');
          return { seconds: sec, action: act };
        });
        it.seconds = round1(it.parts.reduce(function (a, p) { return a + p.seconds; }, 0));
      } else it.parts = splitSeconds(it.seconds).map(function (sec) { return { seconds: sec, action: line(r.action) }; });
      if (it.parts.length > 1) note('seconds', 'One clip is at most ' + MAX_CLIP_SEC + ' s, so this ' + it.seconds + ' s shot is made in ' + it.parts.length + ' parts. Change them below if you like.');
      total = round1(total + it.seconds); scenes += it.parts.length;
    });
    if (!n) list.push('Add at least one shot.');
    if (n > LIMITS.shots) list.push('There are ' + n + ' shots; the most is ' + LIMITS.shots + ' in one list. Split it into two lists.');
    if (scenes > LIMITS.scenes) list.push('With the long shots split there are ' + scenes + ' clips; the most is ' + LIMITS.scenes + ' in one list. Split it into two lists.');
    if (total > LIMITS.totalSec) list.push('The shots add up to ' + total + ' s; the most is ' + LIMITS.totalSec + ' s in one list. Shorten some shots or split it into two lists.');
    return { items: items, shots: n, scenes: scenes, totalSec: total, errors: errors, notes: notes, list: list, ok: !errors && !list.length };
  }

  /* ---------- rows -> normal Remake scenes, and back ---------- */
  function media(p) { return p && p.url ? { url: p.url, by: p.by === 'drawn' ? 'drawn' : 'you' } : null; }
  function toScenes(check) {
    if (!check || !check.ok) throw new Error('The shot list still has problems to fix.');
    var at = 0, out = [];
    check.items.forEach(function (it) {
      if (it.blank) return;
      it.parts.forEach(function (p, i) {
        var end = round1(at + p.seconds), lastPart = i === it.parts.length - 1;
        out.push({ id: it.row.key + '-' + (i + 1), start: at, end: end, note: p.action, own: { shot: it.name, part: i + 1, parts: it.parts.length,
          camera: line(it.row.camera), sound: line(it.row.sound), first: i === 0 ? media(it.row.first) : null, last: lastPart ? media(it.row.last) : null } });
        at = end;
      });
    });
    return out;
  }
  function toRows(scenes) {
    var rows = [], cur = null;
    scenes.forEach(function (s) {
      var key = String(s.id).replace(/-\d+$/, ''), sec = round1(s.end - s.start);
      if (!cur || cur.key !== key) {
        cur = blankRow(key); rows.push(cur);
        cur.name = s.own.shot; cur.action = s.note; cur.camera = s.own.camera; cur.sound = s.own.sound; cur.first = s.own.first; cur.parts = []; cur.sum = 0;
      }
      cur.parts.push({ seconds: String(sec), action: s.note }); cur.sum = round1(cur.sum + sec);
      if (s.own.last) cur.last = s.own.last;
    });
    rows.forEach(function (r) { r.seconds = String(r.sum); delete r.sum; if (r.parts.length < 2) r.parts = null; });
    return rows;
  }
  /* A changed list keeps every clip that was already made; src/tasks.js marks it out of date when its shot changed. */
  function keepWork(scenes, old) {
    var by = {};
    (old || []).forEach(function (s) { by[s.id] = s; });
    return scenes.map(function (s) {
      var o = by[s.id], n = {}, k;
      if (!o) return s;
      for (k in o) n[k] = o[k];
      n.start = s.start; n.end = s.end; n.note = s.note; n.own = {};
      for (k in s.own) n.own[k] = s.own[k];
      n.own.from = o.own.from;
      return n;
    });
  }

  /* ---------- what one press of Generate would do (free, no call) ---------- */
  function prompt(s) {
    return (s.note.replace(/[.\s]+$/, '') + '.' + (s.own.camera ? ' Camera: ' + s.own.camera.replace(/[.\s]+$/, '') + '.' : '') + (s.own.part > 1 ? ' Continue the same moment.' : '')).slice(0, 700);
  }
  function startOf(scenes, i, chosen) {
    var s = scenes[i];
    if (s.own.first) return s.own.first.by === 'drawn' ? 'drawn' : 'yours';
    if (s.own.part === 1) return 'draw';
    var p = scenes[i - 1];
    return p && (p.clip || (chosen && chosen[p.id])) ? 'follow' : 'wait';
  }
  function plan(scenes, chosen) {
    var steps = [], waiting = [];
    scenes.forEach(function (s, i) {
      if (!chosen[s.id]) return;
      var st = startOf(scenes, i, chosen);
      if (st === 'follow' && !scenes[i - 1].clip && waiting.indexOf(scenes[i - 1].id) >= 0) st = 'wait';
      if (st === 'wait') { waiting.push(s.id); return; }
      steps.push({ id: s.id, index: i, start: st });
    });
    var pics = steps.filter(function (x) { return x.start === 'draw'; }).length;
    return { steps: steps, waiting: waiting, clips: steps.length, pictures: pics, cost: cost(steps.length, pics) };
  }
  function cost(clips, pictures) {
    var c = clips * MAX_CLIP_SEC * PRICES.clipPerSecond, p = pictures * PRICES.picture;
    return { clipsUsd: c, picturesUsd: p, totalUsd: c + p };
  }
  function money(n) { return '$' + (Math.round(n * 100 + 1e-6) / 100).toFixed(2); }

  var EXAMPLE_CSV = '\ufeffShot,What happens,Seconds,Camera,Dialogue or sound,First picture,Last picture\r\n' +
    '1,A baker opens the shop door before sunrise,4,"Wide, still",Door bell rings,,\r\n' +
    '2,"Hands knead dough on a floured table, slowly",12,"Close-up, slow push in",Soft radio music,,\r\n' +
    '3,Golden bread comes out of the oven,5,"Medium, from the side","Baker: ""Just in time.""",,\r\n';
  var EXAMPLE_TEXT = '1. A baker opens the shop door before sunrise (4s). Camera: wide, still. Sound: door bell\n' +
    '2. Hands knead dough on a floured table (12s). Camera: close-up, slow push in\n3. Golden bread comes out of the oven (5s)';

  return { MAX_CLIP_SEC: MAX_CLIP_SEC, MIN_CLIP_SEC: MIN_CLIP_SEC, LIMITS: LIMITS, FIELDS: FIELDS, LABEL: LABEL, IMAGE_TYPES: IMAGE_TYPES, PRICES: PRICES,
    EXAMPLE_CSV: EXAMPLE_CSV, EXAMPLE_TEXT: EXAMPLE_TEXT, blankRow: blankRow, newKey: newKey, isBlank: isBlank, parseSeconds: parseSeconds, parseCsv: parseCsv, parseText: parseText,
    fileText: fileText, headerField: headerField, splitSeconds: splitSeconds, checkRows: checkRows, toScenes: toScenes, toRows: toRows, keepWork: keepWork,
    prompt: prompt, startOf: startOf, plan: plan, cost: cost, money: money };
});
