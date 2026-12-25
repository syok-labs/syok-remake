/* Syok Remake UI for "Use my own shot list": the panel on the Remake page and the order page of such a remake.
   Mounted by src/remake-ui.js. All text from the user is escaped (esc) or set as a value; nothing is sent to an AI engine until
   the user ticks the consent box and presses Generate (or presses Check on one clip, twice). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyokRemakeShotListUI = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function why(e) { return String((e && e.message) || e || 'unknown error').slice(0, 200); }

  /* ctx: { q, uid, api, apiRaw, fetch, on, go, refresh, getOrder, putOrder(order)->Promise, aspect(), setAspect(a), style(), media } */
  function mount(ctx) {
    var w = typeof window !== 'undefined' ? window : {};
    var L = w.SyokRemakeShotList, T = w.SyokRemakeTasks, O = w.SyokRemakeOrders, R = w.SyokRemakeShotRun, V = w.SyokRemakeVisionCheck, C = w.SyokRemakeCore;
    var q = ctx.q, uid = ctx.uid, openBtn = q('.rmk-own-open');
    if (!openBtn || !L || !T || !O || !R) { if (openBtn) openBtn.hidden = true; return null; }
    var signedIn = !!(ctx.api && ctx.apiRaw), media = ctx.media || R, dead = false;
    var rows = [], editing = null, saving = false, way = 'type';
    var run = null;            // the running generation: { id, stop, text }
    var chosen = {}, lastMsg = {}; // per order id
    var panel = q('.rmk-own');

    function fresh() { return L.blankRow(L.newKey(Math.random())); }
    function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }

    /* ---------- the panel ---------- */
    panel.innerHTML =
      '<div class="rmk-own-head"><h2 id="' + uid + '-h-own" tabindex="-1">Use my own shot list</h2><button type="button" class="rmk-btn rmk-sm rmk-own-close">Close</button></div>' +
      '<p class="rmk-note">No link needed. Tell Remake your shots, check that it understood them, then go on. Nothing is made or charged here.</p>' +
      '<p class="rmk-note rmk-own-editing" hidden></p>' +
      '<label class="rmk-field">Name of your film<input class="rmk-input rmk-own-title" type="text" maxlength="' + L.LIMITS.title + '" placeholder="For example: The bakery at dawn"></label>' +
      '<div class="rmk-row rmk-own-ways" role="group" aria-label="How to give your shots">' +
        [['type', 'Type the shots'], ['csv', 'CSV file'], ['text', 'Paste text']].map(function (x) { return '<button type="button" class="rmk-chip" data-ownway="' + x[0] + '" aria-pressed="' + (x[0] === 'type') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="rmk-own-way" data-way="csv" hidden>' +
        '<p class="rmk-note">Save your spreadsheet as CSV. Column names are flexible: Action, Description or Visual all mean \u201CWhat happens\u201D.</p>' +
        '<div class="rmk-row"><button type="button" class="rmk-btn rmk-own-example">Download an example file</button><button type="button" class="rmk-btn rmk-own-pick">Choose a CSV file</button>' +
        '<input type="file" class="rmk-own-file" accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values" hidden aria-label="Choose a CSV file"></div>' +
        '<label class="rmk-field">Or paste the CSV here<textarea class="rmk-input rmk-own-csv" rows="6" spellcheck="false" placeholder="Shot,What happens,Seconds&#10;1,A baker opens the shop door,4"></textarea></label>' +
        '<button type="button" class="rmk-btn rmk-primary rmk-own-readcsv">Read the CSV</button></div>' +
      '<div class="rmk-own-way" data-way="text" hidden>' +
        '<p class="rmk-note">One shot per line, or one block per shot. Start each with its number. Seconds go in brackets.</p>' +
        '<label class="rmk-field">Your shots<textarea class="rmk-input rmk-own-text" rows="8" placeholder="' + esc(L.EXAMPLE_TEXT) + '"></textarea></label>' +
        '<button type="button" class="rmk-btn rmk-primary rmk-own-readtext">Read the text</button></div>' +
      '<p class="rmk-own-msg" role="status" aria-live="polite"></p>' +
      '<ul class="rmk-own-notes" aria-label="Notes about what was read"></ul>' +
      '<div class="rmk-own-table"><ol class="rmk-own-rows" aria-label="Your shots"></ol>' +
        '<div class="rmk-row"><button type="button" class="rmk-btn rmk-own-add">Add a shot</button>' +
        '<button type="button" class="rmk-btn rmk-own-pics">Add several pictures by file name</button><input type="file" class="rmk-own-picfiles" accept="' + L.IMAGE_TYPES.join(',') + '" multiple hidden aria-label="Choose several pictures"></div>' +
        '<div class="rmk-own-sum"><div class="rmk-own-total" role="status" aria-live="polite"></div>' +
        '<div class="rmk-row" role="group" aria-label="Picture shape"><span class="rmk-label">Picture shape</span>' +
          ['9:16', '1:1', '16:9'].map(function (a) { return '<button type="button" class="rmk-chip" data-ownaspect="' + a + '" aria-pressed="false">' + a + '</button>'; }).join('') + '</div>' +
        '<button type="button" class="rmk-btn rmk-primary rmk-own-go" disabled>Save these shots and go on</button>' +
        '<p class="rmk-note rmk-own-gonote">' + (signedIn ? 'Saved to your own Syok storage. Nothing is sent to an AI engine and nothing is charged.' : 'Preview: you can try the list here. Sign in to save it and make clips.') + '</p>' +
        '<p class="rmk-note rmk-own-err" role="alert"></p></div></div>';
    var rowsEl = q('.rmk-own-rows', panel), msg = q('.rmk-own-msg', panel), notesEl = q('.rmk-own-notes', panel), goBtn = q('.rmk-own-go', panel), errEl = q('.rmk-own-err', panel), titleEl = q('.rmk-own-title', panel);

    function field(i, f, label, ph, extra) {
      return '<label class="rmk-field rmk-own-f-' + f + '">' + label + '<input class="rmk-input" type="text" data-f="' + f + '" value="' + esc(rows[i][f]) + '" placeholder="' + esc(ph) + '"' + (extra || '') + '></label>';
    }
    function pic(i, f) {
      var p = rows[i][f], nm = f === 'first' ? 'First picture' : 'Last picture', src = p && (p.src || p.url);
      return '<div class="rmk-own-pic"><span class="rmk-own-piclabel">' + nm + ' <small>(optional)</small></span>' +
        (src ? '<img alt="' + nm + ' of shot ' + (i + 1) + '" src="' + esc(src) + '">' : '') +
        '<span class="rmk-row"><button type="button" class="rmk-btn rmk-sm" data-pick="' + f + '" aria-label="' + (p ? 'Change' : 'Choose') + ' the ' + nm.toLowerCase() + ' of shot ' + (i + 1) + '">' + (p ? 'Change' : 'Choose') + '</button>' +
        (p ? '<button type="button" class="rmk-btn rmk-sm" data-unpick="' + f + '" aria-label="Remove the ' + nm.toLowerCase() + ' of shot ' + (i + 1) + '">Remove</button>' : '') + '</span>' +
        (p && p.by === 'drawn' ? '<small>Drawn earlier. Remove it to have a new one drawn.</small>' : '') + (p && p.warn ? '<small>' + esc(p.warn) + '</small>' : '') + '</div>';
    }
    function rowHtml(i) {
      return '<li class="rmk-own-row" data-row="' + i + '"><div class="rmk-own-rowhead"><b>Shot ' + (i + 1) + '</b><button type="button" class="rmk-btn rmk-sm" data-del aria-label="Remove shot ' + (i + 1) + '">Remove</button></div>' +
        '<div class="rmk-own-fields">' + field(i, 'name', 'Name or number', String(i + 1)) +
        '<label class="rmk-field rmk-own-f-action">What happens<textarea class="rmk-input" rows="2" data-f="action" placeholder="A baker opens the shop door before sunrise">' + esc(rows[i].action) + '</textarea></label>' +
        field(i, 'seconds', 'Seconds', '4', ' inputmode="decimal"') + field(i, 'camera', 'Camera and framing', 'Wide, still') + field(i, 'sound', 'Dialogue or sound note', 'Door bell rings') + '</div>' +
        '<div class="rmk-own-picrow">' + pic(i, 'first') + pic(i, 'last') + '</div>' +
        '<ul class="rmk-own-problems" aria-label="Problems in shot ' + (i + 1) + '"></ul><div class="rmk-own-parts"></div></li>';
    }
    function partsHtml(i, it) {
      if (it.parts.length < 2) return '';
      return '<p class="rmk-label">Made in ' + it.parts.length + ' parts. Each part starts where the one before it ends.</p>' + it.parts.map(function (p, k) {
        var r = rows[i].parts && rows[i].parts[k];
        return '<div class="rmk-own-part"><b>Part ' + (k + 1) + '</b><label class="rmk-field">Seconds<input class="rmk-input" type="text" inputmode="decimal" data-part="' + k + '" data-pf="seconds" value="' + esc(r ? r.seconds : p.seconds) + '"></label>' +
          '<label class="rmk-field">What happens in this part<textarea class="rmk-input" rows="2" data-part="' + k + '" data-pf="action">' + esc(r ? r.action : p.action) + '</textarea></label></div>';
      }).join('');
    }
    var check = null;
    function paintCheck(keepParts) {
      check = L.checkRows(rows);
      check.items.forEach(function (it, i) {
        var li = rowsEl.children[i]; if (!li) return;
        li.classList.toggle('rmk-own-bad', it.problems.some(function (p) { return p.level === 'error'; }));
        q('.rmk-own-problems', li).innerHTML = it.problems.map(function (p) { return '<li class="rmk-own-' + p.level + '"><b>' + (p.level === 'error' ? 'Fix' : 'Note') + '</b> ' + esc(p.text) + '</li>'; }).join('');
        if (keepParts !== i) q('.rmk-own-parts', li).innerHTML = partsHtml(i, it);
      });
      var c = L.cost(check.scenes, check.items.reduce(function (n, it) { return n + (!it.blank && !it.row.first ? 1 : 0); }, 0));
      q('.rmk-own-total', panel).innerHTML = check.shots ? '<p><b>' + plural(check.shots, 'shot') + ', ' + plural(check.scenes, 'clip') + ', ' + check.totalSec + ' s in all.</b>' +
        (check.errors ? ' ' + plural(check.errors, 'thing') + ' to fix before you go on.' : check.list.length ? '' : ' Ready. Making everything later would cost about ' + L.money(c.totalUsd) + '; you choose what to make on the next page.') + '</p>' +
        check.list.map(function (t) { return '<p class="rmk-own-error">' + esc(t) + '</p>'; }).join('') : '<p>Fill in at least one shot.</p>';
      goBtn.disabled = saving || !signedIn || !check.ok;
    }
    function paintRows() { rowsEl.innerHTML = rows.map(function (r, i) { return rowHtml(i); }).join(''); paintCheck(); }
    function paintAspect() { Array.prototype.forEach.call(panel.querySelectorAll('[data-ownaspect]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-ownaspect') === ctx.aspect())); }); }
    function setWay(x) {
      way = x;
      Array.prototype.forEach.call(panel.querySelectorAll('[data-ownway]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-ownway') === x)); });
      Array.prototype.forEach.call(panel.querySelectorAll('[data-way]'), function (d) { d.hidden = d.getAttribute('data-way') !== x; });
      q('.rmk-own-table', panel).hidden = x !== 'type' && !rows.some(function (r) { return !L.isBlank(r); });
    }
    function open(focus) {
      if (!rows.length) { rows = [fresh(), fresh(), fresh()]; paintRows(); }
      panel.hidden = false; openBtn.setAttribute('aria-expanded', 'true'); paintAspect(); setWay(way);
      if (focus) { var h = q('h2', panel); if (panel.scrollIntoView) panel.scrollIntoView({ block: 'start' }); h.focus({ preventScroll: true }); }
    }
    function close() { panel.hidden = true; openBtn.setAttribute('aria-expanded', 'false'); openBtn.focus(); }
    function setEditing(o) {
      editing = o ? { id: o.id, createdAt: o.createdAt } : null;
      var e = q('.rmk-own-editing', panel); e.hidden = !o;
      e.innerHTML = o ? 'You are changing \u201C' + esc(o.title) + '\u201D. Clips you already made are kept. <button type="button" class="rmk-btn rmk-sm rmk-own-new">Start a new list instead</button>' : '';
    }
    function reset() { rows = [fresh(), fresh(), fresh()]; titleEl.value = ''; setEditing(null); msg.textContent = ''; notesEl.innerHTML = ''; errEl.textContent = ''; paintRows(); }

    ctx.on(openBtn, 'click', function () { if (panel.hidden) open(true); else close(); });
    ctx.on(q('.rmk-own-close', panel), 'click', close);

    /* ---------- reading CSV or text into the table (the table IS "what was understood") ---------- */
    function take(res, btn, label) {
      notesEl.innerHTML = '';
      if (!res.ok) { msg.textContent = res.error; return; }
      if (rows.some(function (r) { return !L.isBlank(r); }) && btn && btn.getAttribute('data-sure') !== '1') {
        btn.setAttribute('data-sure', '1'); btn.textContent = 'Press again to replace the shots below';
        msg.textContent = 'There are already shots in the table. Reading this replaces them.' + (editing ? ' Clips already made for them leave this remake; their files stay in your storage.' : ''); return;
      }
      if (btn) { btn.removeAttribute('data-sure'); btn.textContent = label; }
      rows = res.rows; rows.forEach(function (r) { r.key = L.newKey(Math.random()); });
      paintRows(); setWay(way);
      msg.textContent = plural(rows.length, 'shot') + ' read. ' + (check.errors ? plural(check.errors, 'thing') + ' to fix: look for the red lines below.' : 'Check below that Remake understood them.');
      notesEl.innerHTML = res.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');
    }
    var csvBtn = q('.rmk-own-readcsv', panel), textBtn = q('.rmk-own-readtext', panel), file = q('.rmk-own-file', panel), csvBox = q('.rmk-own-csv', panel), textBox = q('.rmk-own-text', panel);
    ctx.on(csvBtn, 'click', function () { take(L.parseCsv(csvBox.value), csvBtn, 'Read the CSV'); });
    ctx.on(textBtn, 'click', function () { take(L.parseText(textBox.value), textBtn, 'Read the text'); });
    ctx.on(q('.rmk-own-pick', panel), 'click', function () { file.click(); });
    ctx.on(file, 'change', function () {
      var f = file.files && file.files[0]; if (!f) return;
      file.value = ''; notesEl.innerHTML = '';
      if (f.size > L.LIMITS.fileBytes) { msg.textContent = L.fileText(f.name, { length: f.size }).error; return; }
      f.arrayBuffer().then(function (b) {
        var t = L.fileText(f.name, new Uint8Array(b));
        if (!t.ok) { msg.textContent = t.error; return; }
        csvBox.value = t.text.replace(/^\ufeff/, ''); take(L.parseCsv(t.text), csvBtn, 'Read the CSV');
      }).catch(function () { msg.textContent = 'That file could not be read.'; });
    });
    ctx.on(q('.rmk-own-example', panel), 'click', function () {
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([L.EXAMPLE_CSV], { type: 'text/csv' })); a.download = 'shot-list-example.csv';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      msg.textContent = 'Example file downloaded. Open it in any spreadsheet, change the rows, and save it as CSV.';
    });

    /* ---------- pictures ---------- */
    var picker = document.createElement('input'); picker.type = 'file'; picker.accept = L.IMAGE_TYPES.join(','); picker.hidden = true; picker.className = 'rmk-own-onepic'; picker.setAttribute('aria-label', 'Choose a picture'); panel.appendChild(picker);
    var pickFor = null;
    function readPicture(f) {
      if (L.IMAGE_TYPES.indexOf(f.type) < 0) return Promise.reject(new Error('\u201C' + f.name.slice(0, 60) + '\u201D is not a picture Remake can use. Use PNG, JPEG, WebP or GIF.'));
      if (f.size > L.LIMITS.pictureBytes) return Promise.reject(new Error('\u201C' + f.name.slice(0, 60) + '\u201D is over 10 MB. Choose a smaller picture.'));
      return media.toJpeg(f).catch(function () { throw new Error('\u201C' + f.name.slice(0, 60) + '\u201D could not be opened as a picture.'); }).then(function (p) {
        if (Math.min(p.w, p.h) < 360) throw new Error('\u201C' + f.name.slice(0, 60) + '\u201D is too small for a clip. Its shorter side needs at least 360 pixels.');
        var want = { '9:16': 9 / 16, '1:1': 1, '16:9': 16 / 9 }[ctx.aspect()], off = Math.abs(p.w / p.h / want - 1) > 0.15;
        return { src: p.src, by: 'you', warn: off ? 'Not ' + ctx.aspect() + ': the clip follows this picture\u2019s shape.' : '' };
      });
    }
    ctx.on(picker, 'change', function () {
      var f = picker.files && picker.files[0], to = pickFor; picker.value = '';
      if (!f || !to) return;
      errEl.textContent = '';
      readPicture(f).then(function (p) { if (rows.indexOf(to.row) < 0) return; to.row[to.f] = p; paintRows(); }, function (e) { msg.textContent = why(e); });
    });
    var many = q('.rmk-own-picfiles', panel);
    ctx.on(q('.rmk-own-pics', panel), 'click', function () { many.click(); });
    ctx.on(many, 'change', function () {
      var files = Array.prototype.slice.call(many.files || []), used = 0, unused = [], failed = []; many.value = '';
      function base(s) { return String(s || '').split(/[\\/]/).pop().trim().toLowerCase(); }
      files.reduce(function (p, f) {
        return p.then(function () {
          var hits = [];
          rows.forEach(function (r) { ['first', 'last'].forEach(function (k) { if (r[k + 'Name'] && base(r[k + 'Name']) === base(f.name)) hits.push([r, k]); }); });
          if (!hits.length) { unused.push(f.name.slice(0, 40)); return; }
          return readPicture(f).then(function (pic) { hits.forEach(function (h) { h[0][h[1]] = pic; used++; }); }, function (e) { failed.push(why(e)); });
        });
      }, Promise.resolve()).then(function () {
        paintRows();
        msg.textContent = plural(used, 'picture') + ' placed by file name.' + (unused.length ? ' No shot names ' + unused.slice(0, 4).join(', ') + (unused.length > 4 ? ' and ' + (unused.length - 4) + ' more' : '') + ', so ' + (unused.length === 1 ? 'it was' : 'they were') + ' not used.' : '') + (failed.length ? ' ' + failed.join(' ') : '');
      });
    });

    /* ---------- the table ---------- */
    function rowOf(el) { var li = el.closest('[data-row]'); return li ? +li.getAttribute('data-row') : -1; }
    ctx.on(rowsEl, 'input', function (e) {
      var i = rowOf(e.target), f = e.target.getAttribute('data-f'), k = e.target.getAttribute('data-part'); if (i < 0) return;
      var r = rows[i];
      if (f) {
        r[f] = e.target.value;
        if (f === 'seconds' || f === 'action') r.parts = null;
        paintCheck();
      } else if (k !== null) {
        var it = check.items[i];
        if (!r.parts) r.parts = it.parts.map(function (p) { return { seconds: String(p.seconds), action: p.action }; });
        r.parts[+k][e.target.getAttribute('data-pf')] = e.target.value;
        paintCheck(i);
        r.seconds = String(check.items[i].seconds); q('[data-f="seconds"]', rowsEl.children[i]).value = r.seconds;
      }
    });
    ctx.on(rowsEl, 'click', function (e) {
      var i = rowOf(e.target), b = e.target.closest('button'); if (i < 0 || !b || saving) return;
      if (b.hasAttribute('data-del')) { rows.splice(i, 1); if (!rows.length) rows.push(fresh()); paintRows(); }
      else if (b.getAttribute('data-pick')) { pickFor = { row: rows[i], f: b.getAttribute('data-pick') }; picker.click(); }
      else if (b.getAttribute('data-unpick')) { rows[i][b.getAttribute('data-unpick')] = null; paintRows(); }
    });
    ctx.on(q('.rmk-own-add', panel), 'click', function () {
      if (rows.length >= L.LIMITS.shots) { msg.textContent = 'The most is ' + L.LIMITS.shots + ' shots in one list.'; return; }
      rows.push(fresh()); rowsEl.insertAdjacentHTML('beforeend', rowHtml(rows.length - 1)); paintCheck();
      q('[data-f="action"]', rowsEl.lastElementChild).focus();
    });
    ctx.on(panel, 'click', function (e) {
      var a = e.target.closest('[data-ownaspect]'), m = e.target.closest('[data-ownway]');
      if (a) { ctx.setAspect(a.getAttribute('data-ownaspect')); paintAspect(); }
      if (m) setWay(m.getAttribute('data-ownway'));
      if (e.target.closest('.rmk-own-new')) reset();
    });

    /* ---------- save: pictures first, then the list, all in the user's own storage ---------- */
    ctx.on(goBtn, 'click', function () {
      paintCheck();
      if (saving || !signedIn || !check.ok) return;
      if (run) { errEl.textContent = 'Clips are being made right now. Save again when that is finished.'; return; }
      saving = true; goBtn.disabled = true; errEl.textContent = '';
      var now = Date.now(), id = editing ? editing.id : O.newId(now, Math.random()), jobs = [];
      check.items.forEach(function (it) { if (!it.blank) ['first', 'last'].forEach(function (f) { var p = it.row[f]; if (p && p.src && !p.url) jobs.push([it.row.key + '-' + f, p]); }); });
      jobs.reduce(function (p, j, n) {
        return p.then(function () { goBtn.textContent = 'Saving picture ' + (n + 1) + ' of ' + jobs.length + '\u2026'; return R.keepPicture(ctx, id, j[0], j[1].src).then(function (u) { j[1].url = u; }); });
      }, Promise.resolve()).then(function () {
        goBtn.textContent = 'Saving\u2026';
        var old = editing ? ctx.getOrder(id) : null;
        var order = O.makeOwn({ id: id, title: titleEl.value.trim() || 'My shot list', aspect: ctx.aspect(), style: ctx.style(), createdAt: editing && editing.createdAt, scenes: L.keepWork(L.toScenes(check), old && old.scenes) }, now);
        if (!order) throw new Error('This list could not be turned into scenes.');
        return ctx.putOrder(order);
      }).then(function () {
        saving = false; goBtn.textContent = 'Save these shots and go on';
        if (dead) return;
        delete chosen[id]; delete lastMsg[id];
        reset(); panel.hidden = true; openBtn.setAttribute('aria-expanded', 'false'); ctx.go('task/' + id);
      }).catch(function (e) {
        saving = false; goBtn.textContent = 'Save these shots and go on'; paintCheck();
        errEl.textContent = 'This list could not be saved: ' + why(e) + ' Your shots are still here. Nothing was charged.';
      });
    });

    /* ---------- the order page ---------- */
    var gen = document.createElement('section'); gen.className = 'rmk-own-gen'; gen.hidden = true; gen.setAttribute('aria-label', 'Make the clips');
    q('.rmk-timeline').parentNode.insertBefore(gen, q('.rmk-timeline').nextSibling);
    var shown = null;
    function clear() { gen.hidden = true; gen.innerHTML = ''; shown = null; }
    function picked(o) {
      if (!chosen[o.id]) { chosen[o.id] = {}; o.scenes.forEach(function (s, i) { if (!s.clip || T.isStale(s) || T.joinIsStale(s, o.scenes[i - 1])) chosen[o.id][s.id] = true; }); }
      return chosen[o.id];
    }
    function nameOf(s) { return 'Shot ' + s.own.shot + (s.own.parts > 1 ? ' \u00B7 part ' + s.own.part + ' of ' + s.own.parts : ''); }
    function sceneHtml(o, s, i) {
      var len = Math.round((s.end - s.start) * 10) / 10, stale = T.isStale(s), join = !stale && T.joinIsStale(s, o.scenes[i - 1]);
      function picHtml(p, label, none) {
        return '<figure>' + (p ? '<img alt="' + label + ' of ' + esc(nameOf(s)) + '" loading="lazy" src="' + esc(p.url) + '">' : '<div class="rmk-own-nopic">' + none + '</div>') +
          '<figcaption>' + label + (p ? (p.by === 'you' ? ' (yours)' : ' (drawn)') : '') + '</figcaption></figure>';
      }
      var state, g = s.lastGrade;
      if (!s.clip) state = ['', 'No clip yet'];
      else if (stale || join) state = ['rmk-fail', 'Out of date'];
      else if (s.status === 'pass') state = ['rmk-pass', 'Check passed'];
      else if (s.status === 'fail') state = ['rmk-fail', 'Check failed'];
      else state = ['', 'Not checked'];
      return '<li class="rmk-scene rmk-own-scene" data-own="' + esc(s.id) + '"><div class="rmk-scene-top"><span class="rmk-time">' + esc(nameOf(s)) + ' \u00B7 ' + O.clock(s.start) + ' - ' + O.clock(s.end) + ' (' + len + ' s)</span><span class="rmk-pill ' + state[0] + '">' + state[1] + '</span></div>' +
        '<p class="rmk-own-what">' + esc(s.note) + '</p>' + (s.own.camera ? '<p class="rmk-note">Camera: ' + esc(s.own.camera) + '</p>' : '') +
        (s.own.sound && s.own.part === 1 ? '<p class="rmk-note">Sound note (not made by Remake): ' + esc(s.own.sound) + '</p>' : '') +
        '<div class="rmk-own-pics2">' + picHtml(s.own.first, 'First picture', s.own.part > 1 ? 'Starts from the end of part ' + (s.own.part - 1) : 'Will be drawn from your words') +
        (s.own.part === s.own.parts ? picHtml(s.own.last, 'Last picture', 'None: the engine decides how it ends') : '') +
        (s.clip ? '<figure class="rmk-own-clipfig"><video controls playsinline preload="metadata" src="' + esc(s.clip.url) + '" aria-label="Clip of ' + esc(nameOf(s)) + '"></video><figcaption>Clip</figcaption></figure>' : '') + '</div>' +
        (s.clip ? '<p class="rmk-note">The engine always makes ' + L.MAX_CLIP_SEC + ' s, with no sound.' + (len < L.MAX_CLIP_SEC ? ' You planned ' + len + ' s: ' + (s.own.last ? 'speed it up a little when you edit, so it still ends on your last picture.' : 'keep the first ' + len + ' s when you edit.') : '') + '</p>' : '') +
        (s.clip && R.isTemporary(s.clip.url) ? '<p class="rmk-own-error">This clip is not in your storage. Its link works for about a day after it was made: <a href="' + esc(s.clip.url) + '" target="_blank" rel="noopener noreferrer">download it now</a>.</p>' : '') +
        (stale ? '<p class="rmk-own-error">The shot was changed after this clip was made. Tick it below to make it again.</p>' : join ? '<p class="rmk-own-error">The part before it was made again, so the two no longer join. Tick it below to make it again.</p>' : '') +
        (s.clip && g && s.status !== 'pending' && !stale ? '<p class="rmk-note">' + (g.pass ? 'The check found no problem.' : 'The check failed on: ' + esc(g.failed.join(', ')) + '.') + (g.unchecked && g.unchecked.length ? ' Not checked: ' + esc(g.unchecked.join(', ')) + '.' : '') + '</p>' : '') +
        '<div class="rmk-scene-actions">' + (s.clip ? '<button type="button" class="rmk-btn rmk-sm" data-owncheck="' + esc(s.id) + '">' + (s.status === 'pending' ? 'Check this clip' : 'Check again') + '</button>' : '') +
        '<label class="rmk-check"><input type="checkbox" data-ownpick="' + esc(s.id) + '"' + (picked(o)[s.id] ? ' checked' : '') + (run ? ' disabled' : '') + '> ' + (s.clip ? 'Make this clip again' : 'Make this clip') + '</label></div>' +
        '<p class="rmk-note rmk-own-checkmsg" role="status" aria-live="polite"></p></li>';
    }
    function genHtml(o) {
      var p = L.plan(o.scenes, picked(o)), busy = run && run.id === o.id, m = lastMsg[o.id] || '';
      var each = L.MAX_CLIP_SEC * L.PRICES.clipPerSecond;
      return '<h2>Make the clips</h2>' + (busy ? '<p role="status" aria-live="polite" class="rmk-own-progress">' + esc(run.text) + '</p><p class="rmk-note">Keep this page open until it is finished.</p><button type="button" class="rmk-btn rmk-own-stop"' + (run.stop ? ' disabled' : '') + '>' + (run.stop ? 'Stopping after this clip\u2026' : 'Stop after this clip') + '</button>' :
        '<ul class="rmk-list rmk-own-cost" aria-label="What this costs">' +
          '<li>' + plural(p.clips, 'clip') + ' of ' + L.MAX_CLIP_SEC + ' s, 720P: about ' + L.money(p.cost.clipsUsd) + ' (' + L.money(each) + ' each)</li>' +
          '<li>' + (p.pictures ? plural(p.pictures, 'missing first picture') + ' to draw: about ' + L.money(p.cost.picturesUsd) + ' ($' + L.PRICES.picture.toFixed(3) + ' each). Your own pictures are never drawn again.' : 'No picture to draw.') + '</li>' +
          '<li><b>Total: about ' + L.money(p.cost.totalUsd) + '</b>, billed by Alibaba to your own key. This is an estimate: free allowance and price changes are not counted.</li></ul>' +
        (!p.clips && !p.waiting.length ? '<p>Nothing is ticked. Tick a shot above to make its clip.</p>' : '') + (p.waiting.length ? '<p class="rmk-own-error">' + plural(p.waiting.length, 'ticked part') + ' cannot be made yet, because the part before has no clip. Tick that part too.</p>' : '') +
        '<label class="rmk-check"><input type="checkbox" class="rmk-own-consent"> I understand this spends my own Alibaba credits, about ' + L.money(p.cost.totalUsd) + '.</label>' +
        '<div class="rmk-row"><button type="button" class="rmk-btn rmk-primary rmk-own-run" disabled>Generate ' + plural(p.clips, 'clip') + '</button>' +
        (p.pictures ? '<button type="button" class="rmk-btn rmk-own-runpics" disabled>Only draw the ' + plural(p.pictures, 'missing picture') + ' first</button>' : '') + '</div>' +
        '<p class="rmk-note">Untick shots above to start small. It stops at the first problem and never tries a paid step twice.</p>') +
        (m ? '<p class="rmk-own-result" role="alert">' + esc(m) + '</p>' : '');
    }
    function paintGen(o) { if (shown === o.id && !dead) { gen.innerHTML = genHtml(o); gen.hidden = false; } }
    function renderOrder(o, info, tl) {
      shown = o.id;
      info.innerHTML = '<p class="rmk-note">From your own shot list \u00B7 ' + plural(o.scenes.length, 'clip') + ' \u00B7 ' + O.clock(o.durationSec) + ' long \u00B7 ' + esc(o.aspect) + '</p>' +
        '<p class="rmk-note">There is no original video here, so there is no comparison with an original and no original sound. Clips are silent; your dialogue and sound notes are kept with each shot. A check holds a clip against your own words and pictures.</p>' +
        '<p class="rmk-row"><button type="button" class="rmk-btn rmk-own-edit"' + (run ? ' disabled' : '') + '>Change the shot list</button> <button type="button" class="rmk-btn rmk-own-togen">Go to Make the clips</button> <button type="button" class="rmk-btn rmk-order-del"' + (run ? ' disabled' : '') + '>Delete this remake</button></p>';
      tl.innerHTML = o.scenes.map(function (s, i) { return sceneHtml(o, s, i); }).join('');
      paintGen(o);
      q('.rmk-own-togen', info).onclick = function () { gen.scrollIntoView({ block: 'start' }); };
      q('.rmk-own-edit', info).onclick = function () {
        rows = L.toRows(o.scenes); titleEl.value = o.title; ctx.setAspect(o.aspect); setEditing(o); way = 'type'; msg.textContent = ''; notesEl.innerHTML = ''; errEl.textContent = ''; paintRows();
        ctx.go('remake'); setTimeout(function () { if (!dead) open(true); }, 0);
      };
      q('.rmk-order-del', info).onclick = function () {
        var b = this; if (run) return;
        if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Press again to delete for good'; return; }
        b.disabled = true;
        O.removePictures(ctx.apiRaw, o.id).then(function () { return ctx.dropOrder(o); }).then(function () { if (editing && editing.id === o.id) reset(); },
          function (e) { b.disabled = false; q('.rmk-task-msg').textContent = why(e); });
      };
    }
    function repaint(id) { if (!dead && shown === id) ctx.refresh(); }

    ctx.on(q('.rmk-timeline'), 'change', function (e) {
      var id = e.target.getAttribute && e.target.getAttribute('data-ownpick'), o = shown && ctx.getOrder(shown);
      if (!id || !o || run) return;
      if (e.target.checked) picked(o)[id] = true; else delete picked(o)[id];
      paintGen(o);
    });
    ctx.on(gen, 'change', function (e) {
      if (!e.target.classList.contains('rmk-own-consent')) return;
      var o = ctx.getOrder(shown), p = o && L.plan(o.scenes, picked(o)), ready = signedIn && !run && e.target.checked && p && p.clips > 0;
      Array.prototype.forEach.call(gen.querySelectorAll('.rmk-own-run, .rmk-own-runpics'), function (b) { b.disabled = !ready; });
    });
    function leaving(e) { if (run) { e.preventDefault(); e.returnValue = ''; } }
    ctx.on(window, 'beforeunload', leaving);
    ctx.on(gen, 'click', function (e) {
      if (e.target.closest('.rmk-own-stop') && run) { run.stop = true; paintGen(ctx.getOrder(run.id)); return; }
      var b = e.target.closest('.rmk-own-run, .rmk-own-runpics'), o = shown && ctx.getOrder(shown), tick = q('.rmk-own-consent', gen);
      if (!b || b.disabled || !o || run || !signedIn || !tick || !tick.checked) return;
      var only = b.classList.contains('rmk-own-runpics') ? 'pictures' : '';
      run = { id: o.id, stop: false, text: 'Starting\u2026' }; lastMsg[o.id] = ''; ctx.refresh();
      R.run({ api: ctx.api, apiRaw: ctx.apiRaw, fetch: ctx.fetch, media: ctx.media }, o, { confirmed: true, chosen: picked(o), only: only, pollMs: ctx.pollMs,
        stopped: function () { return run.stop; },
        onStep: function (t) { run.text = t; var el = q('.rmk-own-progress', gen); if (el && shown === o.id) el.textContent = t; },
        onOrder: function (next) { next.updatedAt = Date.now(); next.scenes.forEach(function (s) { if (s.clip && !T.isStale(s)) delete picked(o)[s.id]; }); return ctx.putOrder(next).catch(function (err) { throw new Error('it is made, but the list could not be saved (' + why(err) + ')'); }); }
      }).then(function (r) {
        var done = [r.pictures ? plural(r.pictures, 'picture') + ' drawn' : '', r.clips ? plural(r.clips, 'clip') + ' made' : ''].filter(Boolean).join(' and ') || 'Nothing was made';
        return done + '. ' + (r.error ? 'It stopped at ' + r.error + (/[.!?)]$/.test(r.error) ? '' : '.') + ' Nothing after that was started and nothing was tried twice.' : r.stopped ? 'Stopped as you asked. The rest was not started.' : only ? 'Look at the pictures above before you generate the clips.' : 'Watch the clips above; they are not checked yet.') + (r.warnings.length ? ' ' + r.warnings.join(' ') : '');
      }, why).then(function (text) { run = null; lastMsg[o.id] = text; if (!dead && shown) ctx.refresh(); });
    });

    /* one clip against its own words and pictures; two presses, because it uses the user's own AI model */
    ctx.on(q('.rmk-timeline'), 'click', function (e) {
      var b = e.target.closest('[data-owncheck]'), o = shown && ctx.getOrder(shown); if (!b || !o || b.disabled) return;
      var id = b.getAttribute('data-owncheck'), li = b.closest('[data-own]'), note = q('.rmk-own-checkmsg', li), s = o.scenes.filter(function (x) { return x.id === id; })[0], i = o.scenes.indexOf(s);
      if (!V) { note.textContent = 'Not checked: the checker is not on this page.'; return; }
      if (run) { note.textContent = 'Wait until the clips are finished, then check.'; return; }
      if (b.getAttribute('data-sure') !== '1') {
        b.setAttribute('data-sure', '1'); b.textContent = 'Press again to check';
        note.textContent = 'This sends pictures of the clip' + (s.own.first && s.own.first.by === 'you' || s.own.last ? ', your own pictures' : '') + ' and your words to your own AI model. It uses that model\u2019s credit; Remake does not know its price.'; return;
      }
      b.disabled = true; note.textContent = 'Checking\u2026';
      var len = s.end - s.start, mine = { action: s.note, camera: s.own.camera, first: '', last: '' };
      function own(p) { return p && p.by === 'you' ? R.getBytes(ctx, p.url).then(media.toJpeg).then(function (x) { return x.src; }) : Promise.resolve(''); }
      // the clip runs 5 s; a last picture is reached at its very end, otherwise the planned length is what counts
      R.getBytes(ctx, s.clip.url).then(function (blob) { return media.framesAt(blob, s.own.last ? [L.MAX_CLIP_SEC / 2, L.MAX_CLIP_SEC] : [len / 2, len]); }).then(function (f) {
        return own(s.own.first).then(function (a) { mine.first = a; return own(s.own.last); }).then(function (z) { mine.last = z; return V.runShotCheck(ctx.api, mine, f, { confirmed: true }); });
      }).then(function (v) {
        if (!v.ok) throw new Error(v.error);
        var now = ctx.getOrder(o.id), cur = now && now.scenes[i];
        if (!cur || cur.id !== id || !cur.clip || cur.clip.url !== s.clip.url) throw new Error('The clip changed while it was being checked.');
        var next = T.recordVerdict(now, id, v); next.updatedAt = Date.now();
        return ctx.putOrder(next).then(function () { repaint(o.id); });
      }).catch(function (err) { if (dead) return; b.disabled = false; b.removeAttribute('data-sure'); b.textContent = 'Check this clip'; note.textContent = 'Not checked: ' + why(err); });
    });

    paintRows(); rows = []; rowsEl.innerHTML = '';
    return { renderOrder: renderOrder, clear: clear, open: open, busy: function () { return !!run; }, destroy: function () { dead = true; if (run) run.stop = true; } };
  }
  return { mount: mount };
});
