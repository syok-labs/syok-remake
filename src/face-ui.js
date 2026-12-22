/* Syok Remake: the "Face reference sheet" panel. UMD module: window.SyokFaceUI.mount(containerEl, deps) -> { destroy(), getSheet() }.
   deps (all optional): gnmModule ("gnm/gnm.mjs") and gnmBase ("gnm/data/"), both resolved against the page address;
   loadGnm() -> Promise<{head, makeRng}> (replaces the loading, used by tests); onUseReference(ref).
   NOTHING from GNM is requested until the user presses "Make the sheet". No network call is made except that load of this site's own files.
   "Use as character reference" only hands pictures to onUseReference; it never starts a swap or any generation. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./facesheet.js'), require('./facecam.js'));
  else root.SyokFaceUI = factory(root.SyokFaceSheet, root.SyokFaceCam);
})(typeof self !== 'undefined' ? self : this, function (Sheet, Cam) {
  'use strict';

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pretty(s) { return String(s).replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); }); }
  var CELL_W = 256, CELL_H = 320;

  function mount(container, deps) {
    deps = deps || {};
    var uid = 'rmkf' + Math.floor(Math.random() * 1e6);
    var gnmPromise = null, last = null, busy = false, cleanups = [];

    function on(t, ev, fn) { t.addEventListener(ev, fn); cleanups.push(function () { t.removeEventListener(ev, fn); }); }
    function opt(list, sel) { return list.map(function (v) { return '<option value="' + v + '"' + (v === sel ? ' selected' : '') + '>' + esc(pretty(v)) + '</option>'; }).join(''); }

    container.innerHTML =
      '<details class="rmk-face">' +
        '<summary class="rmk-face-sum">Face reference sheet (3D head)</summary>' +
        '<div class="rmk-face-body">' +
          '<p class="rmk-note">Keeps one face the same from scene to scene. Pick a head, and this draws it from five angles plus a few expressions. ' +
          'It is a <strong>reference render of a 3D head, not a photo</strong>: grey skin, no hair, no skin texture. The first time you press the button it downloads about 32 MB (from this site only), then it runs in your browser. Free: nothing is generated or charged.</p>' +
          '<div class="rmk-face-grid">' +
            '<label class="rmk-label" for="' + uid + '-g">Gender</label><select class="rmk-select rmk-face-gender" id="' + uid + '-g">' + opt(Sheet.GENDERS, 'female') + '</select>' +
            '<label class="rmk-label" for="' + uid + '-e">Ethnicity</label><select class="rmk-select rmk-face-eth" id="' + uid + '-e">' + opt(Sheet.ETHNICITIES, 'asian') + '</select>' +
            '<label class="rmk-label" for="' + uid + '-s">Random seed</label>' +
            '<span class="rmk-face-seedrow"><input class="rmk-input rmk-face-seed" id="' + uid + '-s" type="number" min="0" max="2147483647" step="1" value="1">' +
            '<button type="button" class="rmk-btn rmk-sm rmk-face-dice">New random</button></span>' +
          '</div>' +
          '<fieldset class="rmk-face-expr"><legend class="rmk-label">Expressions in the bottom row (up to ' + Sheet.MAX_EXPRESSIONS + ')</legend>' +
            Sheet.EXPRESSION_LABELS.map(function (l) {
              return '<label class="rmk-face-chip"><input type="checkbox" value="' + l + '"' + (Sheet.DEFAULT_EXPRESSIONS.indexOf(l) >= 0 ? ' checked' : '') + '><span>' + esc(pretty(l)) + '</span></label>';
            }).join('') +
          '</fieldset>' +
          '<div class="rmk-row"><button type="button" class="rmk-btn rmk-primary rmk-face-make">Make the sheet</button></div>' +
          '<p class="rmk-face-msg rmk-face-status" role="status" aria-live="polite"></p>' +
          '<div class="rmk-face-out" hidden>' +
            '<canvas class="rmk-face-canvas" role="img" aria-label="Face reference sheet: five angles and several expressions of a 3D head"></canvas>' +
            '<div class="rmk-row"><button type="button" class="rmk-btn rmk-face-dl-sheet">Download the sheet (PNG)</button>' +
            '<button type="button" class="rmk-btn rmk-primary rmk-face-use">Use as character reference</button></div>' +
            '<p class="rmk-note rmk-face-usenote">Use as character reference puts the front view in the Reference box above (the other views and the sheet travel with it). Nothing is generated and nothing is charged.</p>' +
            '<div class="rmk-row rmk-face-views" role="group" aria-label="Download one view"></div>' +
          '</div>' +
        '</div>' +
      '</details>';

    function q(sel) { return container.querySelector(sel); }
    var statusEl = q('.rmk-face-status'), out = q('.rmk-face-out'), canvas = q('.rmk-face-canvas'), makeBtn = q('.rmk-face-make');
    var seedEl = q('.rmk-face-seed'), viewsEl = q('.rmk-face-views');
    function setStatus(t) { statusEl.textContent = t; }

    function abs(rel) { return new URL(rel, (typeof document !== 'undefined' && document.baseURI) || location.href).href; }
    function loadGnm() {
      if (gnmPromise) return gnmPromise;
      if (deps.loadGnm) gnmPromise = Promise.resolve().then(deps.loadGnm);
      else {
        var modUrl = abs(deps.gnmModule || 'gnm/gnm.mjs'), base = abs(deps.gnmBase || 'gnm/data/');
        gnmPromise = import(modUrl).then(function (m) { return m.loadGnmHead(base).then(function (head) { return { head: head, makeRng: m.makeRng }; }); });
      }
      gnmPromise.catch(function () { gnmPromise = null; }); // a failed load can be tried again
      return gnmPromise;
    }

    function choices() {
      var ex = Array.prototype.slice.call(container.querySelectorAll('.rmk-face-expr input:checked')).map(function (i) { return i.value; });
      return { gender: q('.rmk-face-gender').value, ethnicity: q('.rmk-face-eth').value, seed: seedEl.value, expressions: ex.slice(0, Sheet.MAX_EXPRESSIONS) };
    }
    on(container.querySelector('.rmk-face-expr'), 'change', function (e) {
      var checked = container.querySelectorAll('.rmk-face-expr input:checked');
      if (checked.length > Sheet.MAX_EXPRESSIONS) { e.target.checked = false; setStatus('Up to ' + Sheet.MAX_EXPRESSIONS + ' expressions fit on the sheet.'); }
    });
    on(q('.rmk-face-dice'), 'click', function () { seedEl.value = String(1 + Math.floor(Math.random() * 999999)); });

    function viewCanvas(v) {
      var c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(v.rgba), v.width, v.height), 0, 0);
      return c;
    }
    function drawSheet(result) {
      var L = Sheet.layoutSheet({ cellW: CELL_W, cellH: CELL_H, poses: Cam.VIEWS.length, expressions: result.options.expressions.length });
      canvas.width = L.width; canvas.height = L.height;
      var g = canvas.getContext('2d');
      g.fillStyle = '#f4f3f7'; g.fillRect(0, 0, L.width, L.height);
      g.fillStyle = '#241f3a'; g.textBaseline = 'middle';
      g.font = '600 20px system-ui, sans-serif'; g.textAlign = 'left';
      g.fillText('Syok Remake - face reference sheet', L.header.x, L.header.h / 2 - 8);
      g.font = '13px system-ui, sans-serif'; g.fillStyle = '#5a5475';
      var o = result.options;
      g.fillText(pretty(o.gender) + ', ' + pretty(o.ethnicity) + ', seed ' + o.seed + '. Left and right are the subject\'s own.', L.header.x, L.header.h / 2 + 14);
      g.textAlign = 'center'; g.fillStyle = '#241f3a'; g.font = '13px system-ui, sans-serif';
      var poses = result.views.filter(function (v) { return v.kind === 'pose'; }), exprs = result.views.filter(function (v) { return v.kind === 'expression'; });
      L.cells.forEach(function (cell) {
        var v = (cell.kind === 'pose' ? poses : exprs)[cell.index];
        g.imageSmoothingQuality = 'high';
        g.drawImage(result.canvases[v.id], cell.x, cell.y, cell.w, cell.h);
        g.fillText(pretty(v.label), cell.labelX, cell.labelY);
      });
      g.textAlign = 'left'; g.fillStyle = '#5a5475'; g.font = '12px system-ui, sans-serif';
      g.fillText(Sheet.NOTE, L.footer.x, L.footer.y + L.footer.h / 2);
    }

    function toPng(c) { return new Promise(function (res, rej) { c.toBlob(function (b) { b ? res(b) : rej(new Error('Could not make the PNG.')); }, 'image/png'); }); }
    function download(blob, name) {
      var a = document.createElement('a'), url = URL.createObjectURL(blob);
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    }

    function render() {
      if (busy) return;
      busy = true; makeBtn.disabled = true; out.hidden = true;
      var wasLoaded = !!gnmPromise;
      setStatus(wasLoaded ? 'Drawing the head…' : 'Downloading the 3D head (about 32 MB, once)… this can take a minute on a slow connection.');
      var want;
      try { want = Sheet.normalise(choices()); } catch (e) { busy = false; makeBtn.disabled = false; setStatus(e.message); return; }
      loadGnm().then(function (g) {
        setStatus('Drawing the head…');
        // let the browser paint the status before the heavy loop
        return new Promise(function (r) { setTimeout(r, 30); }).then(function () {
          return Sheet.renderSheet(g.head, { makeRng: g.makeRng }, want, function (d, t) { setStatus('Drawing view ' + d + ' of ' + t + '…'); });
        });
      }).then(function (result) {
        result.canvases = {};
        result.views.forEach(function (v) { result.canvases[v.id] = viewCanvas(v); });
        drawSheet(result);
        last = result;
        viewsEl.innerHTML = '';
        result.views.forEach(function (v) {
          var b = document.createElement('button');
          b.type = 'button'; b.className = 'rmk-btn rmk-sm'; b.textContent = 'Download ' + pretty(v.label);
          b.addEventListener('click', function () { toPng(result.canvases[v.id]).then(function (blob) { download(blob, Sheet.fileName(result.options, v.id)); }); });
          viewsEl.appendChild(b);
        });
        out.hidden = false;
        setStatus('Done. ' + result.views.length + ' pictures drawn in your browser. This is a 3D reference render, not the swapped face. Nothing was generated or charged.');
      }).catch(function (e) {
        setStatus('The sheet could not be made: ' + (e && e.message ? e.message : e) + '. Nothing was charged.');
      }).then(function () { busy = false; makeBtn.disabled = false; });
    }
    on(makeBtn, 'click', render);

    on(q('.rmk-face-dl-sheet'), 'click', function () {
      if (!last) return;
      toPng(canvas).then(function (blob) { download(blob, Sheet.fileName(last.options, 'sheet')); });
    });

    on(q('.rmk-face-use'), 'click', function () {
      if (!last) return;
      var result = last, ids = result.views.map(function (v) { return v.id; });
      var pics = ids.map(function (id) { return { id: id, name: Sheet.fileName(result.options, id), src: result.canvases[id].toDataURL('image/png') }; });
      pics.push({ id: 'sheet', name: Sheet.fileName(result.options, 'sheet'), src: canvas.toDataURL('image/png') });
      var ref = { source: 'face-sheet', primary: pics[0], extras: pics.slice(1), settings: result.options };
      if (deps.onUseReference) deps.onUseReference(ref);
      setStatus('Front view set as the character reference (with ' + (pics.length - 1) + ' more pictures). Nothing was generated or charged.');
    });

    return {
      getSheet: function () { return last; },
      destroy: function () { cleanups.forEach(function (f) { f(); }); cleanups = []; container.innerHTML = ''; }
    };
  }

  return { mount: mount, CELL_W: CELL_W, CELL_H: CELL_H };
});
