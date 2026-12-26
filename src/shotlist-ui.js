/* Syok Remake: the "My shot list" screen. window.SyokRemakeShotListUI.mount(host, {api, apiRaw, fetch}) -> {destroy, getList}.
   All rules and calls live in src/shotlist.js; this file only shows them. Without api and apiRaw it works as a planner: nothing is sent. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyokRemakeShotListUI = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var STATUS = { ready: 'Not made yet', starting: 'Starting\u2026', making: 'Being made\u2026', check: 'Look at it', kept: 'Kept', failed: 'Not made' };
  var TEMPLATE = 'Shot,Seconds,Prompt,First picture,Last picture\nSH01,5,"Slow push in. The woman lifts the lantern with her right hand, her left hand stays on the rock.",SH01_FF.jpg,SH01_LF.jpg\nSH02,3,"The camera stays still. Rain falls outside the cave. Nobody moves.",SH02_FF.jpg,\n';
  var EXAMPLE = 'SH01: Slow push in. The woman lifts the lantern with her right hand (5s)\nSH02: The camera stays still. Rain falls outside the cave (3s)';
  var MAX_SIDE = 1536;

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function readAs(file, how) {
    return new Promise(function (ok, bad) {
      var fr = new FileReader();
      fr.onload = function () { ok(String(fr.result)); };
      fr.onerror = function () { bad(new Error('That file could not be read.')); };
      fr[how](file);
    });
  }
  /* a picture file -> a JPEG of at most MAX_SIDE, so sending and storing it is quick */
  function readPicture(file) {
    return readAs(file, 'readAsDataURL').then(function (src) {
      return new Promise(function (ok, bad) {
        var im = new Image();
        im.onload = function () {
          var k = Math.min(1, MAX_SIDE / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
          var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
          ok({ name: file.name, src: c.toDataURL('image/jpeg', 0.92), w: c.width, h: c.height });
        };
        im.onerror = function () { bad(new Error(file.name + ' is not a picture this browser can open.')); };
        im.src = src;
      });
    });
  }

  function mount(host, deps) {
    deps = deps || {};
    var SL = deps.shotList || window.SyokRemakeShotList, live = !!(deps.api && deps.apiRaw), dead = false;
    var fetchFn = deps.fetch || window.fetch.bind(window);
    var list = SL.make('', Date.now(), Math.random()), saved = [], busy = false, control = null, connected = null, savedOnce = false;
    var uid = 'rmksl' + Math.floor(Math.random() * 1e6), eng = SL.ENGINES[SL.ENGINE];

    host.innerHTML =
      '<p class="rmk-note">No link needed. Paste your own shots, add a first picture for each one (a last picture is optional), and Remake turns each shot into a clip. Reading the list and placing pictures is free.</p>' +
      '<section class="rmk-sl-box rmk-sl-saved" hidden><h2 class="rmk-h2">Your saved shot lists</h2><ul class="rmk-list rmk-sl-lists"></ul></section>' +
      '<section class="rmk-sl-box" aria-labelledby="' + uid + '-h1"><h2 class="rmk-h2" id="' + uid + '-h1">1. Your shots</h2>' +
        '<label class="rmk-field"><span class="rmk-label">Name of this list</span><input class="rmk-input rmk-sl-title" maxlength="120" placeholder="For example: Episode 1, cave scene"></label>' +
        '<label class="rmk-field"><span class="rmk-label">Paste one shot per line, or a table copied from Excel, Google Sheets or a document</span><textarea class="rmk-input rmk-sl-text" rows="6" spellcheck="false"></textarea></label>' +
        '<div class="rmk-row"><button type="button" class="rmk-btn rmk-primary rmk-sl-read">Read my shots</button><button type="button" class="rmk-btn rmk-sl-open">Open a file</button>' +
        '<button type="button" class="rmk-btn rmk-sl-example">Show me an example</button><button type="button" class="rmk-btn rmk-sl-template">Download a blank table</button>' +
        '<input type="file" class="rmk-sl-file" accept=".csv,.tsv,.txt,.md,text/csv,text/plain,text/markdown" hidden aria-label="Choose a shot list file"></div>' +
        '<p class="rmk-status rmk-sl-msg" role="status" aria-live="polite"></p><ul class="rmk-sl-notes"></ul></section>' +
      '<section class="rmk-sl-box rmk-sl-work" hidden aria-labelledby="' + uid + '-h2"><h2 class="rmk-h2" id="' + uid + '-h2">2. Your pictures</h2>' +
        '<p class="rmk-note">Choose all your pictures at once. Files are placed by name: <b>SH07_FF</b> is the first picture of shot 7 and <b>SH07_LF</b> is its last picture. You can also choose a picture on each shot below.</p>' +
        '<div class="rmk-row"><button type="button" class="rmk-btn rmk-primary rmk-sl-pics">Add pictures</button><input type="file" class="rmk-sl-picfiles" accept="image/*" multiple hidden aria-label="Choose pictures"></div>' +
        '<p class="rmk-status rmk-sl-picmsg" role="status" aria-live="polite"></p><ul class="rmk-sl-picnotes rmk-sl-notes"></ul></section>' +
      '<section class="rmk-sl-box rmk-sl-work" hidden aria-labelledby="' + uid + '-h3"><h2 class="rmk-h2" id="' + uid + '-h3">3. Make the clips</h2>' +
        '<div class="rmk-row" role="group" aria-label="Shape"><span class="rmk-label">Shape</span>' + SL.RATIOS.map(function (r) { return '<button type="button" class="rmk-chip" data-slratio="' + r + '">' + r + '</button>'; }).join('') + '</div>' +
        '<div class="rmk-row" role="group" aria-label="Quality"><span class="rmk-label">Quality</span>' + SL.RESOLUTIONS.map(function (r) { return '<button type="button" class="rmk-chip" data-slres="' + r + '">' + r + '</button>'; }).join('') + '</div>' +
        '<p class="rmk-note rmk-sl-engine">Video engine: ' + esc(eng.label) + ' (clips of ' + eng.seconds.join(' or ') + ' s). <span class="rmk-sl-conn"></span></p>' +
        '<p class="rmk-note">' + esc(eng.costNote) + '</p>' +
        '<p class="rmk-sl-cost" role="status" aria-live="polite"></p>' +
        '<label class="rmk-check rmk-sl-okrow"><input type="checkbox" class="rmk-sl-ok"> I understand this uses my own Modal credit.</label>' +
        '<div class="rmk-row"><button type="button" class="rmk-btn rmk-primary rmk-sl-go" disabled>Make the clips</button><button type="button" class="rmk-btn rmk-sl-stop" hidden>Stop after this clip</button></div>' +
        '<p class="rmk-status rmk-sl-run" role="status" aria-live="polite"></p></section>' +
      '<ol class="rmk-sl-shots" aria-label="Your shots"></ol>' +
      '<div class="rmk-row rmk-sl-work" hidden><button type="button" class="rmk-btn rmk-sl-add">Add a shot</button><button type="button" class="rmk-btn rmk-sl-new">Start a new list</button><span class="rmk-note rmk-sl-savemsg" role="status" aria-live="polite"></span></div>' +
      '<input type="file" class="rmk-sl-one" accept="image/*" hidden aria-label="Choose one picture">';

    function q(s) { return host.querySelector(s); }
    function qa(s) { return Array.prototype.slice.call(host.querySelectorAll(s)); }
    function byKey(k) { return list.shots.filter(function (s) { return s.key === k; })[0]; }
    function say(sel, t) { if (!dead) q(sel).textContent = t; }
    function notes(sel, a) { q(sel).innerHTML = a.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join(''); }
    q('.rmk-sl-text').placeholder = EXAMPLE;

    /* ---------- saving: one save at a time, always the newest state ---------- */
    var chain = Promise.resolve(), timer = null;
    function saveNow() {
      if (!live) return Promise.resolve();
      clearTimeout(timer); timer = null;
      var mine = list;
      var p = chain.then(function () { say('.rmk-sl-savemsg', 'Saving\u2026'); return SL.save(deps.apiRaw, mine, Date.now()); }).then(function () {
        savedOnce = true; say('.rmk-sl-savemsg', 'Saved in your Syok storage.');
        saved = [mine].concat(saved.filter(function (l) { return l.id !== mine.id; })); paintSaved();
      });
      chain = p.catch(function (e) { say('.rmk-sl-savemsg', 'Not saved: ' + e.message); });
      return p;
    }
    function later() { if (!live || !list.shots.length) return; clearTimeout(timer); timer = setTimeout(function () { saveNow().catch(function () {}); }, 1500); }

    /* ---------- painting ---------- */
    function picHtml(s, which) {
      var p = s[which], name = which === 'first' ? 'First picture' : 'Last picture';
      return '<div class="rmk-sl-pic"><span class="rmk-label">' + name + (which === 'last' ? ' (optional)' : '') + '</span>' +
        '<button type="button" class="rmk-sl-slot" data-slpic="' + which + '" aria-label="' + (p ? 'Change' : 'Add') + ' the ' + name.toLowerCase() + ' of ' + esc(s.label) + '">' +
        (p ? '<img alt="' + name + ' of ' + esc(s.label) + ': ' + esc(p.name) + '" src="' + esc(p.src || p.url) + '">' : '<span aria-hidden="true">+</span>') + '</button>' +
        (p ? '<button type="button" class="rmk-sl-link" data-slclear="' + which + '" aria-label="Remove the ' + name.toLowerCase() + ' of ' + esc(s.label) + '">Remove</button>' : '') + '</div>';
    }
    function cardHtml(s) {
      var c = SL.checkShot(s, list), on = s.status === 'starting' || (s.status === 'making' && !s.error), take = s.takes[s.pick], src = s.temp || (take && take.url), lock = on ? ' disabled' : '';
      var pill = s.status === 'kept' ? 'rmk-pass' : s.status === 'failed' ? 'rmk-fail' : '';
      var acts = [];
      if (s.temp) acts.push('<a class="rmk-btn" href="' + esc(s.temp) + '" download="' + esc(s.label.replace(/[^\w-]+/g, '_')) + '.mp4">Download</a><button type="button" class="rmk-btn rmk-primary" data-slact="resave">Save again</button>');
      else if (s.job && !on) acts.push('<button type="button" class="rmk-btn rmk-primary" data-slact="follow">Check again</button>');
      else if (!on) {
        if (take && s.status !== 'kept') acts.push('<button type="button" class="rmk-btn rmk-primary" data-slact="keep">Keep this clip</button>');
        if (take && s.status === 'kept') acts.push('<button type="button" class="rmk-btn" data-slact="unkeep">Do not keep it</button>');
        if (live) acts.push('<button type="button" class="rmk-btn" data-slact="make"' + (c.ok && !busy && connected !== false ? '' : ' disabled') + '>' + (take || s.status === 'failed' ? 'Make it again' : 'Make only this clip') + '</button>');
      }
      return '<li class="rmk-scene rmk-sl-shot" data-slkey="' + s.key + '"><div class="rmk-scene-top"><input class="rmk-input rmk-sl-label" maxlength="60" aria-label="Shot name" value="' + esc(s.label) + '"' + lock + '>' +
        '<span class="rmk-pill ' + pill + '">' + STATUS[s.status] + '</span></div>' +
        '<label class="rmk-field"><span class="rmk-label">What happens in this shot</span><textarea class="rmk-input rmk-sl-prompt" rows="3" maxlength="' + SL.MAX_PROMPT + '"' + lock + '>' + esc(s.prompt) + '</textarea></label>' +
        '<div class="rmk-row" role="group" aria-label="Clip length">' + eng.seconds.map(function (n) { return '<button type="button" class="rmk-chip" data-slsec="' + n + '" aria-pressed="' + (s.seconds === n) + '"' + lock + '>' + n + ' s</button>'; }).join('') + '</div>' +
        '<div class="rmk-sl-media' + (on ? ' rmk-sl-locked' : '') + '">' + picHtml(s, 'first') + picHtml(s, 'last') +
          (src ? '<div class="rmk-sl-clip"><span class="rmk-label">Clip' + (take && !s.temp ? ', take ' + take.n : '') + '</span><video controls playsinline preload="metadata" src="' + esc(src) + '"></video>' +
            (s.takes.length > 1 && !s.temp ? '<div class="rmk-row">' + s.takes.map(function (t, i) { return '<button type="button" class="rmk-chip rmk-sl-take" data-sltake="' + i + '" aria-pressed="' + (i === s.pick) + '"' + lock + '>Take ' + t.n + '</button>'; }).join('') + '</div>' : '') + '</div>' : '') + '</div>' +
        '<ul class="rmk-sl-notes rmk-sl-warn">' + (s.takes.length ? [] : c.block).concat(c.warn).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
        (s.status === 'check' && src ? '<p class="rmk-note">Before you keep it: watch the faces, hands, bodies and clothes from start to end and compare them with your pictures.</p>' : '') +
        (on ? '<p class="rmk-note">This can take a few minutes, longer when your GPU was asleep. You can close the page: once it says \u201CBeing made\u201D, the clip is picked up when you open this list again.</p>' : '') +
        (s.error ? '<p class="rmk-sl-err" role="alert">' + esc(s.error) + '</p>' : '') +
        '<div class="rmk-row">' + acts.join('') + (on ? '' : '<button type="button" class="rmk-btn" data-slact="del">Remove shot</button>') + '</div></li>';
    }
    function paintCard(s) {
      if (dead) return;
      var old = q('[data-slkey="' + s.key + '"]'); if (!old) return;
      var box = document.createElement('ol'); box.innerHTML = cardHtml(s);
      old.parentNode.replaceChild(box.firstChild, old);
      paintRun();
    }
    function paintNotes(s) { // while typing: only the warnings, buttons and totals change, the text box is left alone
      var el = q('[data-slkey="' + s.key + '"]'), c = SL.checkShot(s, list); if (!el) return;
      el.querySelector('.rmk-sl-warn').innerHTML = (s.takes.length ? [] : c.block).concat(c.warn).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
      var b = el.querySelector('[data-slact="make"]'); if (b) b.disabled = !(c.ok && !busy && connected !== false);
      paintRun();
    }
    function paintRun() {
      if (dead) return;
      var todo = SL.toMake(list), c = SL.cost(todo.length), open = list.shots.filter(function (s) { return s.status === 'ready' && !SL.checkShot(s, list).ok; }).length;
      var kept = list.shots.filter(function (s) { return s.status === 'kept'; }).length;
      q('.rmk-sl-cost').textContent = c.text + (open ? ' ' + open + (open === 1 ? ' shot is' : ' shots are') + ' not ready yet (see the notes on ' + (open === 1 ? 'it' : 'them') + ').' : '') + (kept ? ' Kept so far: ' + kept + ' of ' + list.shots.length + '.' : '');
      var go = q('.rmk-sl-go');
      go.textContent = todo.length ? 'Make ' + todo.length + (todo.length === 1 ? ' clip' : ' clips') + ' (about $' + c.usd.toFixed(2) + ')' : 'Make the clips';
      go.disabled = !(live && !busy && todo.length && connected && q('.rmk-sl-ok').checked);
      q('.rmk-sl-stop').hidden = !(busy && control);
      q('.rmk-sl-conn').textContent = !live ? 'Open this on syok-ai.com and sign in to make clips.' : connected === null ? 'Checking your connection\u2026' : connected ? 'Connected.' :
        'Not connected yet: open Creative Studio in Syok, press the key button (\u201CYour providers\u201D) and add your Modal GPU.';
      qa('[data-slratio]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-slratio') === list.ratio)); b.disabled = busy; });
      qa('[data-slres]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-slres') === list.resolution)); b.disabled = busy; });
      ['.rmk-sl-read', '.rmk-sl-new', '.rmk-sl-pics'].forEach(function (x) { q(x).disabled = busy; });
      qa('[data-slopen], [data-sldel]').forEach(function (b) { b.disabled = busy; });
    }
    function paintAll() {
      if (dead) return;
      SL.giveKeys(list);
      q('.rmk-sl-shots').innerHTML = list.shots.map(cardHtml).join('');
      qa('.rmk-sl-work').forEach(function (e) { e.hidden = !list.shots.length; });
      paintRun();
    }
    function paintSaved() {
      if (dead) return;
      q('.rmk-sl-saved').hidden = !saved.length;
      q('.rmk-sl-lists').innerHTML = saved.map(function (l) {
        var k = l.shots.filter(function (s) { return s.status === 'kept'; }).length;
        return '<li class="rmk-li"><span class="rmk-li-t">' + esc(l.title) + '<small>' + l.shots.length + (l.shots.length === 1 ? ' shot' : ' shots') + ', ' + k + ' kept</small></span>' +
          (l.id === list.id ? '<span class="rmk-pill">Open now</span>' : '<button type="button" class="rmk-btn rmk-sm" data-slopen="' + l.id + '" aria-label="Open ' + esc(l.title) + '"' + (busy ? ' disabled' : '') + '>Open</button>') +
          '<button type="button" class="rmk-btn rmk-sm" data-sldel="' + l.id + '" aria-label="Delete ' + esc(l.title) + '"' + (busy ? ' disabled' : '') + '>Delete</button></li>';
      }).join('');
    }

    /* ---------- step 1: the list ---------- */
    function read() {
      if (busy) return;
      var r = SL.parse(q('.rmk-sl-text').value);
      if (!r.ok) { say('.rmk-sl-msg', r.error); notes('.rmk-sl-notes', r.notes); return; }
      var m = SL.mergeShots(list.shots, r.shots); list.shots = m.shots;
      if (m.keptOld.length) r.notes.push('Not in the new text but kept because they have clips: ' + m.keptOld.join(', ') + '.');
      if (!list.title) { list.title = q('.rmk-sl-title').value.trim() || 'My shot list'; }
      say('.rmk-sl-msg', r.shots.length + (r.shots.length === 1 ? ' shot' : ' shots') + ' read. Check them below. Nothing was charged.');
      notes('.rmk-sl-notes', r.notes);
      paintAll(); later();
    }
    q('.rmk-sl-read').addEventListener('click', read);
    q('.rmk-sl-title').addEventListener('input', function (e) { list.title = e.target.value.slice(0, 120); later(); });
    q('.rmk-sl-open').addEventListener('click', function () { q('.rmk-sl-file').click(); });
    q('.rmk-sl-file').addEventListener('change', function (e) {
      var f = e.target.files[0]; e.target.value = ''; if (!f) return;
      if (/\.(xlsx?|docx?|pdf|numbers|pages)$/i.test(f.name)) { say('.rmk-sl-msg', 'That kind of file cannot be read here. Open it, copy the table and paste it in the box, or save it as CSV first.'); return; }
      if (f.size > 2000000) { say('.rmk-sl-msg', 'That file is too big for a shot list (2 MB at most).'); return; }
      readAs(f, 'readAsText').then(function (t) { q('.rmk-sl-text').value = t; if (!q('.rmk-sl-title').value) { list.title = f.name.replace(/\.[^.]*$/, '').slice(0, 120); q('.rmk-sl-title').value = list.title; } read(); }, function (x) { say('.rmk-sl-msg', x.message); });
    });
    q('.rmk-sl-example').addEventListener('click', function () {
      var t = q('.rmk-sl-text');
      if (t.value.trim()) { say('.rmk-sl-msg', 'Empty the box first, so your own text is not replaced.'); return; }
      t.value = EXAMPLE; t.focus(); say('.rmk-sl-msg', 'This is an example. Change the words, then press \u201CRead my shots\u201D.');
    });
    q('.rmk-sl-template').addEventListener('click', function () {
      var a = document.createElement('a'), u = URL.createObjectURL(new Blob(['\uFEFF' + TEMPLATE], { type: 'text/csv' }));
      a.href = u; a.download = 'shot-list-template.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 1000);
      say('.rmk-sl-msg', 'The blank table is in your downloads. Fill it in Excel or Google Sheets, then press \u201COpen a file\u201D.');
    });

    /* ---------- step 2: pictures ---------- */
    q('.rmk-sl-pics').addEventListener('click', function () { q('.rmk-sl-picfiles').click(); });
    q('.rmk-sl-picfiles').addEventListener('change', function (e) {
      var files = Array.prototype.slice.call(e.target.files), mine = list; e.target.value = ''; if (!files.length || busy) return;
      var m = SL.matchPictures(list.shots, files), bad = [], placed = 0;
      say('.rmk-sl-picmsg', 'Placing the pictures\u2026');
      m.picks.reduce(function (p, x) {
        return p.then(function () { return readPicture(files[x.index]); }).then(function (pic) {
          x.shot[x.which] = pic; placed++;
        }, function (er) { bad.push(er.message); });
      }, Promise.resolve()).then(function () {
        if (mine !== list || dead) return;
        say('.rmk-sl-picmsg', placed + (placed === 1 ? ' picture' : ' pictures') + ' placed. Look at each shot to be sure it has the right one.');
        var un = m.unmatched;
        notes('.rmk-sl-picnotes', bad.concat(m.notes, un.length ? ['Not placed, because no shot fits the name: ' + un.slice(0, 8).join(', ') + (un.length > 8 ? ' and ' + (un.length - 8) + ' more' : '') + '. Choose those on the shot itself.'] : []));
        paintAll(); later();
      });
    });
    var slot = null;
    q('.rmk-sl-one').addEventListener('change', function (e) {
      var f = e.target.files[0], at = slot; e.target.value = ''; slot = null; if (!f || !at) return;
      readPicture(f).then(function (pic) { at.shot[at.which] = pic; paintCard(at.shot); later(); }, function (er) { say('.rmk-sl-picmsg', er.message); });
    });

    /* ---------- step 3: making ---------- */
    function dataOf(pic) {
      if (pic.src) return Promise.resolve(pic.src);
      return Promise.resolve(fetchFn(pic.url)).then(function (r) { if (!r.ok) throw new Error('The picture ' + pic.name + ' could not be opened from your storage.'); return r.blob(); })
        .then(function (b) { return readAs(b, 'readAsDataURL'); }).then(function (d) { return d.replace(/^data:[^;,]*/, /^data:image\//.test(d) ? '$&' : 'data:image/jpeg'); });
    }
    var run = { api: deps.api, apiRaw: deps.apiRaw, picture: dataOf, save: saveNow, changed: paintCard, sleep: deps.sleep, pollMs: deps.pollMs, maxPolls: deps.maxPolls };
    function lock(on, c) { busy = on; control = c || null; paintSaved(); list.shots.forEach(paintCard); paintRun(); }
    function start(shots, one) {
      if (busy || !live || !shots.length) return;
      var c = one ? null : { stop: false };
      lock(true, c);
      say('.rmk-sl-run', one ? 'Making ' + shots[0].label + '\u2026' : 'Making ' + shots.length + ' clips, one after another\u2026');
      SL.makeAll(shots, list, run, { confirmed: true, control: c || {} }).then(function (r) {
        if (dead) return;
        q('.rmk-sl-ok').checked = false; lock(false);
        say('.rmk-sl-run', r.stopped === 'error' ? 'Stopped at ' + r.label + ' after ' + r.done + ' finished. The reason is on that shot. The other shots were not started.' :
          r.stopped === 'you' ? 'Stopped as you asked. ' + r.done + ' finished.' : r.done + (r.done === 1 ? ' clip is' : ' clips are') + ' ready. Watch each one and keep or remake it. They are in My Files, folder \u201C' + SL.CLIP_FOLDER + '\u201D.');
      });
    }
    /* clips that were on the way when the page was closed: asking for them is free, so it happens by itself */
    function pickUp() {
      var open = list.shots.filter(function (s) { return s.job; }); if (!open.length || !live || busy) return;
      lock(true); say('.rmk-sl-run', 'Picking up ' + open.length + (open.length === 1 ? ' clip' : ' clips') + ' that ' + (open.length === 1 ? 'was' : 'were') + ' still being made (free)\u2026');
      open.reduce(function (p, s) { return p.then(function () { return dead ? null : SL.follow(s, list, run); }); }, Promise.resolve()).then(function () { if (!dead) { lock(false); say('.rmk-sl-run', 'Done checking.'); } });
    }
    q('.rmk-sl-ok').addEventListener('change', paintRun);
    q('.rmk-sl-go').addEventListener('click', function () { if (q('.rmk-sl-ok').checked && connected) start(SL.toMake(list)); });
    q('.rmk-sl-stop').addEventListener('click', function () { if (control) { control.stop = true; say('.rmk-sl-run', 'Will stop when the clip being made is finished.'); } });
    qa('[data-slratio]').forEach(function (b) { b.addEventListener('click', function () { list.ratio = b.getAttribute('data-slratio'); paintAll(); later(); }); });
    qa('[data-slres]').forEach(function (b) { b.addEventListener('click', function () { list.resolution = b.getAttribute('data-slres'); paintRun(); later(); }); });

    /* ---------- the shots ---------- */
    /* two presses for anything that spends money or removes something; the first press only changes the words on the button */
    function sure(b, words) {
      if (b.getAttribute('data-sure') === '1') return true;
      var was = b.textContent; b.setAttribute('data-sure', '1'); b.textContent = words;
      setTimeout(function () { if (b.isConnected) { b.removeAttribute('data-sure'); b.textContent = was; } }, 6000);
      return false;
    }
    var shotsEl = q('.rmk-sl-shots');
    shotsEl.addEventListener('input', function (e) {
      var li = e.target.closest('[data-slkey]'), s = li && byKey(li.getAttribute('data-slkey')); if (!s) return;
      if (e.target.classList.contains('rmk-sl-prompt')) s.prompt = e.target.value;
      else if (e.target.classList.contains('rmk-sl-label')) s.label = e.target.value.trim() || s.key;
      paintNotes(s); later();
    });
    shotsEl.addEventListener('click', function (e) {
      var b = e.target.closest('button'), li = b && b.closest('[data-slkey]'), s = li && byKey(li.getAttribute('data-slkey')); if (!s) return;
      var pic = b.getAttribute('data-slpic'), clr = b.getAttribute('data-slclear'), sec = b.getAttribute('data-slsec'), take = b.getAttribute('data-sltake'), act = b.getAttribute('data-slact');
      if (s.status === 'starting' || (s.status === 'making' && !s.error)) return;
      if (pic) { slot = { shot: s, which: pic }; q('.rmk-sl-one').click(); return; }
      if (clr) s[clr] = null;
      else if (sec) s.seconds = +sec;
      else if (take) { s.pick = +take; if (s.status === 'kept') s.status = 'check'; }
      else if (act === 'keep') { s.status = 'kept'; s.error = ''; }
      else if (act === 'unkeep') s.status = 'check';
      else if (act === 'make') { if (busy || !sure(b, 'Press again: uses about $' + eng.usdPerClip.toFixed(2))) return; start([s], true); return; }
      else if (act === 'follow') { if (busy) return; lock(true); SL.follow(s, list, run).then(function () { lock(false); }); return; }
      else if (act === 'resave') { if (busy) return; lock(true); SL.storeTake(s, list, run, s.temp).then(function () { lock(false); }); return; }
      else if (act === 'del') { if (busy || !sure(b, 'Press again to remove')) return; list.shots = list.shots.filter(function (x) { return x !== s; }); paintAll(); if (list.shots.length) later(); else if (savedOnce) saveNow().catch(function () {}); return; }
      else return;
      paintCard(s); later();
    });
    q('.rmk-sl-add').addEventListener('click', function () {
      if (list.shots.length >= SL.MAX_SHOTS) { say('.rmk-sl-savemsg', 'One list holds up to ' + SL.MAX_SHOTS + ' shots.'); return; }
      var n = list.shots.length + 1; while (list.shots.some(function (x) { return x.label === 'Shot ' + n; })) n++;
      var s = SL.newShot('Shot ' + n, '', 0); list.shots.push(s); SL.giveKeys(list);
      shotsEl.insertAdjacentHTML('beforeend', cardHtml(s)); paintRun(); shotsEl.lastChild.querySelector('.rmk-sl-prompt').focus();
    });

    /* ---------- open, new, delete ---------- */
    function show(l) {
      list = l; savedOnce = saved.indexOf(l) >= 0;
      q('.rmk-sl-title').value = l.title; q('.rmk-sl-text').value = ''; q('.rmk-sl-ok').checked = false;
      ['.rmk-sl-msg', '.rmk-sl-picmsg', '.rmk-sl-run', '.rmk-sl-savemsg'].forEach(function (x) { say(x, ''); }); notes('.rmk-sl-notes', []); notes('.rmk-sl-picnotes', []);
      paintSaved(); paintAll(); pickUp();
    }
    function leave() { return timer ? saveNow().catch(function () { throw new Error('This list could not be saved, so it stays open. Try again.'); }) : Promise.resolve(); }
    q('.rmk-sl-new').addEventListener('click', function () {
      var b = this; if (busy) return;
      if (!live && !sure(b, 'Press again: this list is not saved')) return;
      leave().then(function () { show(SL.make('', Date.now(), Math.random())); q('.rmk-sl-title').focus(); }, function (e) { say('.rmk-sl-savemsg', e.message); });
    });
    q('.rmk-sl-lists').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || busy) return;
      var o = b.getAttribute('data-slopen'), d = b.getAttribute('data-sldel');
      if (o) leave().then(function () { show(saved.filter(function (l) { return l.id === o; })[0]); }, function (x) { say('.rmk-sl-savemsg', x.message); });
      if (d && sure(b, 'Press again to delete')) {
        b.disabled = true; clearTimeout(timer); timer = null;
        chain = chain.then(function () { return SL.remove(deps.apiRaw, d); }).then(function () {
          saved = saved.filter(function (l) { return l.id !== d; });
          if (list.id === d) show(SL.make('', Date.now(), Math.random())); else paintSaved();
          say('.rmk-sl-msg', 'The list was deleted. Its clips and pictures stay in My Files.');
        }, function (x) { b.disabled = false; say('.rmk-sl-msg', x.message); });
      }
    });

    function guard(e) { if (busy || timer) { e.preventDefault(); e.returnValue = ''; } }
    window.addEventListener('beforeunload', guard);

    paintAll();
    if (live) {
      Promise.resolve(deps.api('/v1/gen/status', { method: 'GET' })).then(function (r) { connected = !!(r && r.providers && r.providers[eng.provider] && r.providers[eng.provider].connected); }, function () { connected = false; })
        .then(function () { if (!dead) { list.shots.forEach(paintCard); paintRun(); } });
      SL.loadAll(deps.apiRaw, fetchFn).then(function (r) {
        if (dead) return;
        saved = r.lists.filter(function (l) { return l.id !== list.id; }).concat(saved); paintSaved();
        if (r.unreadable) say('.rmk-sl-msg', r.unreadable + ' saved ' + (r.unreadable === 1 ? 'list' : 'lists') + ' could not be opened just now. Reload the page to try again.');
      }, function (e) { say('.rmk-sl-msg', e.message); });
    }
    return { getList: function () { return list; }, busy: function () { return !!(busy || timer); }, destroy: function () { dead = true; clearTimeout(timer); window.removeEventListener('beforeunload', guard); host.innerHTML = ''; } };
  }
  return { mount: mount, TEMPLATE: TEMPLATE, EXAMPLE: EXAMPLE };
});
