/* Syok Remake, "My avatar": the face check on a borrowed phone, for a person whose own camera is broken.
   Their page locks a small picture of the video and the face numbers of the video with a new key, and makes a link that works once, for 10
   minutes. The borrowed phone opens it without signing in, shows the picture and a plain warning, does the live check, compares there, and
   sends back only a locked yes. The key stands in the link after the #, which a browser never sends to a server; so the router only carries
   notes it cannot read, and the face in front of the borrowed phone never leaves that phone. MIT licence. */
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var d = node ? factory(require('./avatar.js'), require('./avatarcheck.js'), require('./avatarface.js')) : factory(root.SyokRemakeAvatar, root.SyokRemakeAvatarCheck, root.SyokRemakeAvatarFace);
  if (node) module.exports = d;
  if (root && d) root.SyokRemakeOtherPhone = d;
})(typeof window !== 'undefined' ? window : null, function (A, C, F) {
  'use strict';
  if (!A || !C || !F) return null;
  var PAGE = 'https://syok-ai.com/syok-remake/face/', ROUTE = '/v1/effects/remake/face';
  var HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.workers\.dev$/, PIECE = /^[A-Za-z0-9_-]{22}$/, THUMB = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{20,60000}$/;
  var crypt = function () { return globalThis.crypto; };

  /* ---------- locking ---------- */
  function b64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function bytes(t) { var s = atob(t.replace(/-/g, '+').replace(/_/g, '/')), o = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
  function newKey() { return b64(crypt().getRandomValues(new Uint8Array(16))); }
  function use(key) { return crypt().subtle.importKey('raw', bytes(key), 'AES-GCM', false, ['encrypt', 'decrypt']); }
  function how(iv, kind) { return { name: 'AES-GCM', iv: iv, additionalData: new TextEncoder().encode('syok-avatar-' + kind) }; } // a note of one kind never opens as the other
  function seal(key, kind, value) {
    var iv = crypt().getRandomValues(new Uint8Array(12));
    return use(key).then(function (k) { return crypt().subtle.encrypt(how(iv, kind), k, new TextEncoder().encode(JSON.stringify(value))); }).then(function (c) {
      var o = new Uint8Array(12 + c.byteLength); o.set(iv); o.set(new Uint8Array(c), 12); return b64(o);
    });
  }
  function unseal(key, kind, text) {
    return use(key).then(function (k) { var x = bytes(String(text)); return crypt().subtle.decrypt(how(x.subarray(0, 12), kind), k, x.subarray(12)); }).then(function (p) { return JSON.parse(new TextDecoder().decode(p)); });
  }
  function print(t) { return crypt().subtle.digest('SHA-256', new TextEncoder().encode(t)).then(function (d) { return Array.prototype.map.call(new Uint8Array(d), function (x) { return x.toString(16).padStart(2, '0'); }).join(''); }); }
  function pack(v) { return b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); }
  function unpack(t) { var x = bytes(t); if (x.length !== 512) throw new Error('not face numbers'); return new Float32Array(x.buffer); }

  function link(o) { return PAGE + '#w=' + o.host + '&t=' + o.token + '&k=' + o.key; }
  function readLink(hash) {
    var p = new URLSearchParams(String(hash || '').replace(/^#/, '')), o = { host: p.get('w') || '', token: p.get('t') || '', key: p.get('k') || '' };
    return HOST.test(o.host) && PIECE.test(o.token) && PIECE.test(o.key) ? o : null;
  }

  /* ---------- on the person's own phone ---------- */
  var OLD = 'Your router needs an update first. Open Syok AI, choose Providers, then press Update on the card Your router.';
  /** env: api, later, clear, now. given: { seconds, prints, thumb }. tell({ s: 'ready', link, until } | { s: 'opened' } | { s: 'yes' } | { s: 'gone', text }).
      -> { end() } */
  function ask(env, given, tell) {
    var over = false, timer = 0, key = newKey(), f = '', until = 0, now = env.now || Date.now;
    function stop(v) { if (over) return; over = true; env.clear(timer); if (f) env.api(ROUTE + '?f=' + f, { method: 'DELETE' }).catch(function () { /* it ends by itself */ }); if (v) tell(v); }
    function look() {
      if (over) return;
      if (now() >= until) return stop({ s: 'gone', text: 'The 10 minutes are over. Make a new link.' });
      env.api(ROUTE + '?f=' + f).then(function (r) {
        if (over) return;
        if (r.state === 'gone') return stop({ s: 'gone', text: 'That link has ended. Make a new one.' });
        if (r.state !== 'done') { if (r.state === 'opened') tell({ s: 'opened' }); return again(); }
        return unseal(key, 'answer', r.answer).then(function (a) { if (a && a.same === true) stop({ s: 'yes' }); else throw new Error('no'); }).catch(function () { stop({ s: 'gone', text: 'The answer could not be read. Make a new link.' }); });
      }, function () { again(); }); // no connection for a moment
    }
    function again() { if (!over) timer = env.later(look, 3000); }
    seal(key, 'hello', { v: 1, seconds: given.seconds, thumb: given.thumb, prints: given.prints.map(pack) }).then(function (hello) {
      if (over) return null;
      return env.api(ROUTE, { method: 'POST', body: JSON.stringify({ hello: hello }) });
    }).then(function (r) {
      if (!r) return;
      if (!HOST.test(r.host) || !PIECE.test(r.token)) throw new Error('not a link');
      return print(r.token).then(function (x) { f = x; if (over) { over = false; stop(); return; } until = now() + 600000; tell({ s: 'ready', link: link({ host: r.host, token: r.token, key: key }) }); again(); });
    }).catch(function (e) { stop({ s: 'gone', text: e && (e.status === 404 || e.status === 405) ? OLD : 'The link could not be made just now. Try again in a minute.' }); });
    return { end: function () { stop(); } };
  }
  /** The small picture shown on the borrowed phone, from a video that is open. */
  function thumb(doc, v) {
    var k = Math.min(1, 240 / Math.max(v.videoWidth, v.videoHeight)), c = doc.createElement('canvas');
    c.width = Math.max(1, Math.round(v.videoWidth * k)); c.height = Math.max(1, Math.round(v.videoHeight * k));
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.7);
  }

  /* ---------- on the borrowed phone ---------- */
  var GONE = 'This link has ended or was used already. Ask for a new one on the other phone.';
  var WARN = [
    ['en', 'Only go on if this is your own video and you are making this yourself, on your other phone next to you.', 'Did somebody send you this link or ask you to do this? Close it. They could make a fake video of you.'],
    ['ms', 'Teruskan hanya jika ini video anda sendiri dan anda sendiri yang membuatnya pada telefon anda yang satu lagi, di sebelah anda.', 'Ada orang menghantar pautan ini atau menyuruh anda? Tutup. Mereka boleh membuat video palsu anda.'],
    ['zh-CN', '只有这是您自己的影片，而且是您本人正在用身边的另一部手机制作时，才可以继续。', '是别人发给您这个链接，或者叫您这样做的吗？请关闭。他们可能会用您的脸制作假影片。']
  ];
  function mount(host, deps) {
    deps = deps || {};
    var doc = host.ownerDocument, win = doc.defaultView, at = readLink(deps.hash !== undefined ? deps.hash : win.location.hash);
    var fetchFn = deps.fetch || win.fetch.bind(win), cam = null, coming = null, hello = null, done = false, facing = 'user';
    host.innerHTML = '<div class="rmk-av rmk-av-far"><h1 class="rmk-h1">Show that it is you</h1>' +
      '<div class="rmk-av-farask" hidden><img class="rmk-av-farpic" alt="A picture from the video that will be changed"><p class="rmk-av-p">This video will be made to say new words.</p>' + WARN.map(function (w) { return '<div class="rmk-av-warn" lang="' + w[0] + '"><p>' + w[1] + '</p><p><b>' + w[2] + '</b></p></div>'; }).join('') +
        '<label class="rmk-av-tick"><input type="checkbox" class="rmk-av-farme"> <span>This is my own video, I am 18 or older, and I am making this myself.</span></label>' +
        '<p class="rmk-av-p">The camera looks at you for about 10 seconds. The comparing happens on this phone. Only a yes goes back to the other phone, and no picture is kept.</p>' +
        '<button type="button" class="rmk-btn rmk-primary rmk-av-fargo" disabled>Start the face check</button></div>' +
      '<div class="rmk-av-stage" hidden><div class="rmk-av-frame"><video class="rmk-av-live" autoplay muted playsinline aria-label="Your camera"></video><svg class="rmk-av-guide" preserveAspectRatio="none" aria-hidden="true" focusable="false"><ellipse/></svg></div>' +
        '<div class="rmk-av-say"><p class="rmk-av-prompt" role="status" aria-live="assertive"></p><p class="rmk-av-hint" role="status" aria-live="polite"></p></div>' +
        '<div class="rmk-av-row"><button type="button" class="rmk-btn rmk-av-flip">Switch camera</button><button type="button" class="rmk-btn rmk-av-cancel">Cancel</button></div></div>' +
      '<p class="rmk-av-state rmk-av-farsay" role="status" aria-live="polite"></p></div>';
    var box = host.firstChild, off = [];
    function q(s) { return box.querySelector(s); }
    function on(t, ev, fn) { t.addEventListener(ev, fn); off.push(function () { t.removeEventListener(ev, fn); }); }
    function say(t) { q('.rmk-av-farsay').textContent = t; }
    function view(name) { q('.rmk-av-farask').hidden = name !== 'ask'; q('.rmk-av-stage').hidden = name !== 'live'; }
    function post(o) {
      o.t = at.token;
      return fetchFn('https://' + at.host + '/h/remakeface', { method: 'POST', body: JSON.stringify(o), credentials: 'omit', referrerPolicy: 'no-referrer' }).then(function (r) { if (!r.ok) throw Object.assign(new Error('no'), { status: r.status }); return r.json(); });
    }
    function wrong(e) { return e && e.status === 404 ? GONE : e && e.status === 429 ? 'Too many tries. Wait a minute, then open the link again.' : 'No connection just now. Check the internet on this phone, then open the link again.'; }
    function back(text) { cam = null; coming = null; view('ask'); say(text); q('.rmk-av-fargo').disabled = !q('.rmk-av-farme').checked; }
    function open() {
      if (!at) { view(''); say('This link is not complete. Make a new one on the other phone.'); return Promise.resolve(); }
      say('Opening\u2026');
      return post({ op: 'open' }).then(function (r) { return unseal(at.key, 'hello', r.hello).catch(function () { throw Object.assign(new Error('key'), { status: 404 }); }); }).then(function (h) {
        if (!h || h.v !== 1 || !THUMB.test(h.thumb) || !Array.isArray(h.prints)) throw Object.assign(new Error('note'), { status: 404 });
        hello = { prints: h.prints.map(unpack) }; q('.rmk-av-farpic').src = h.thumb; view('ask'); say('');
      }).catch(function (e) { view(''); say(wrong(e)); });
    }
    function shape(w, h) {
      if (!w) return; var g = C.guide(w, h), e = q('.rmk-av-guide ellipse');
      q('.rmk-av-guide').setAttribute('viewBox', '0 0 ' + w + ' ' + h); ['cx', 'cy', 'rx', 'ry'].forEach(function (k) { e.setAttribute(k, g[k]); });
      q('.rmk-av-frame').style.aspectRatio = w + ' / ' + h; q('.rmk-av-frame').style.setProperty('--av-ratio', String(w / h));
    }
    function start() {
      if (!hello || cam || coming || done || !q('.rmk-av-farme').checked) return;
      var me = coming = {}; q('.rmk-av-fargo').disabled = true; say('Getting the face check ready\u2026 (the first time takes a little longer)');
      (deps.loadPrinter || F.loadPrinter)(doc).then(function (p) { if (coming !== me || cam) return; coming = null; say(''); live(p); }, function () { if (coming === me) back('The face check could not be loaded. Check the internet on this phone and try again.'); });
    }
    function live(p) {
      view('live'); q('.rmk-av-live').classList.toggle('rmk-av-backcam', facing !== 'user');
      var me = cam = A.record({
        getMedia: deps.getMedia || function (c) { var m = win.navigator.mediaDevices; return m && m.getUserMedia ? m.getUserMedia(c) : Promise.reject(Object.assign(new Error('no camera'), { name: 'NoMedia' })); },
        loadTracker: deps.loadTracker || A.loadTracker, video: q('.rmk-av-live'), facing: facing, print: p, only: true, random: deps.random || Math.random,
        now: deps.now || function () { return win.performance.now(); }, later: deps.later || function (fn, ms) { return win.setTimeout(fn, ms); }, clear: deps.clear || function (id) { win.clearTimeout(id); },
        tell: function (v) {
          if (cam && cam !== me) return;
          if (v.s === 'camera') q('.rmk-av-prompt').textContent = 'Waiting for the camera. Press Allow if the browser asks.';
          else if (v.s === 'loading') q('.rmk-av-prompt').textContent = 'Getting the face check ready\u2026';
          else if (v.s === 'prompt') { shape(v.width, v.height); if (q('.rmk-av-prompt').textContent !== v.text) q('.rmk-av-prompt').textContent = v.text; if (q('.rmk-av-hint').textContent !== (v.hint || '')) q('.rmk-av-hint').textContent = v.hint || ''; }
          else if (v.s === 'comparing') { q('.rmk-av-prompt').textContent = 'Comparing the two faces\u2026'; q('.rmk-av-hint').textContent = ''; }
          else if (v.s === 'error') back(v.text);
          else if (v.s === 'seen') compared(v.prints, v.turned);
        }
      });
      me.again = function () { live(p); };
    }
    function compared(prints, turned) {
      var r = F.verdict(hello.prints, prints, turned);
      if (!r.ok) return back(r.why === 'other' ? 'This does not look like the person in the video, so nothing was sent. If it is you, try again in good light, without a hat or dark glasses.' : 'Your face was not seen clearly enough. Find better light and try again.');
      cam = null; done = true; view(''); say('Sending the answer\u2026'); send(0);
    }
    function send(n) {
      return seal(at.key, 'answer', { same: true }).then(function (b) { return post({ op: 'answer', box: b }); }).then(function () { hello = null; say('Yes, it is you. Carry on with the other phone. You can close this page.'); }, function (e) {
        if (!(e && e.status === 404) && n < 2) { (deps.later || function (fn, ms) { win.setTimeout(fn, ms); })(function () { send(n + 1); }, 2000); return; }
        done = false; back(wrong(e));
      });
    }
    function stop(text) { var c = cam; cam = null; coming = null; if (c) c.cancel(); if (c || text !== undefined) back(text || ''); }
    on(q('.rmk-av-farme'), 'change', function () { q('.rmk-av-fargo').disabled = !q('.rmk-av-farme').checked || !!coming; });
    on(q('.rmk-av-fargo'), 'click', start);
    on(q('.rmk-av-cancel'), 'click', function () { stop(''); });
    on(q('.rmk-av-flip'), 'click', function () { if (!cam) return; var again = cam.again; cam.cancel(); cam = null; facing = facing === 'user' ? 'environment' : 'user'; again(); });
    function leave() { if (cam || coming) stop('The face check was stopped because you left this page.'); }
    on(doc, 'visibilitychange', function () { if (doc.hidden) leave(); });
    on(win, 'pagehide', leave);
    var opened = open();
    return { opened: opened, destroy: function () { leave(); off.forEach(function (f) { f(); }); host.textContent = ''; } };
  }
  return { PAGE: PAGE, ROUTE: ROUTE, OLD: OLD, GONE: GONE, WARN: WARN, newKey: newKey, seal: seal, unseal: unseal, pack: pack, unpack: unpack, link: link, readLink: readLink, ask: ask, thumb: thumb, mount: mount };
});
