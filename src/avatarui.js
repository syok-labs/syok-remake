/* Syok Remake, "My avatar": the screen. Three steps and a result. The logic is in src/avatar.js, the camera check in
   src/avatarcheck.js. There is on purpose no upload, link or file box for the video: only a recording made here and now, or one of the
   made-up presenters of src/avatar.js.
   Every outside word goes in with textContent. MIT licence. */
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var d = node ? factory(require('./avatar.js'), require('./avatarcheck.js')) : factory(root.SyokRemakeAvatar, root.SyokRemakeAvatarCheck);
  if (node) module.exports = d;
  if (root && d) root.SyokAvatarUI = d;
})(typeof window !== 'undefined' ? window : null, function (A, C) {
  'use strict';
  if (!A || !C) return null; // without its two other files the screen is not offered
  var TICK_ME = 'This is me, and I am 18 or older. I will not use it to fool anyone.';
  var TICK_MADE_UP = 'I am 18 or older. This presenter is not a real person, and I will not use the video to fool anyone.';
  var COST = 'Runs on your own Modal account. Not measured yet: we expect about US$0.09 to US$0.24 a video, and about US$0.85 at the very most, because it is stopped after 20 minutes. Modal bills you directly.';
  var TICK_COST = 'I accept this cost on my own Modal account.';
  var VOICE_NOTE = 'Cantonese is read by Google\u2019s free voice, a limited number of times a day. When it is used up, record your voice.';

  function mount(host, deps) {
    deps = deps || {};
    var doc = host.ownerDocument, win = doc.defaultView, uid = 'av' + Math.random().toString(36).slice(2, 7);
    var random = deps.random || Math.random, real = !!(deps.api && deps.apiRaw);
    var fetchFn = deps.fetch || (win.fetch && win.fetch.bind(win));
    host.innerHTML = '<div class="rmk-av">' +
      '<h1 class="rmk-h1" id="' + uid + 'h">My avatar</h1>' +
      '<p class="rmk-av-lead">A talking video of you: your own short recording, saying new words. It is a made video, never a live one.</p>' +
      '<section class="rmk-fcard rmk-av-card" data-av="video" aria-labelledby="' + uid + 'h1"><h2 class="rmk-h2" id="' + uid + 'h1">1. Your video</h2>' +
        '<div class="rmk-av-who" hidden><h3 class="rmk-av-h3">A made-up presenter</h3><p class="rmk-av-p">Not a real person. No camera and no face check needed.</p><div class="rmk-av-faces" role="group" aria-label="Made-up presenters"></div><h3 class="rmk-av-h3">Or yourself</h3></div>' +
        '<p class="rmk-av-p">Only a video of yourself, recorded here and now.</p>' +
        '<div class="rmk-av-row rmk-av-start"><label class="rmk-av-pick">Sentence to read in <select class="rmk-av-lang"></select></label><button type="button" class="rmk-btn rmk-primary rmk-av-rec">Record now</button></div>' +
        '<div class="rmk-av-stage" hidden>' +
          '<div class="rmk-av-frame"><video class="rmk-av-live" autoplay muted playsinline aria-label="Your camera, shown like a mirror"></video>' +
            '<svg class="rmk-av-guide" viewBox="0 0 1280 720" preserveAspectRatio="none" aria-hidden="true" focusable="false"><ellipse cx="640" cy="360" rx="230" ry="310"/></svg></div>' +
          '<div class="rmk-av-say"><p class="rmk-av-prompt" role="status" aria-live="assertive"></p><p class="rmk-av-sentence" hidden></p><p class="rmk-av-hint" role="status" aria-live="polite"></p></div>' +
          '<div class="rmk-av-row"><button type="button" class="rmk-btn rmk-primary rmk-av-done" hidden disabled>Stop recording</button><button type="button" class="rmk-btn rmk-av-cancel">Cancel</button><span class="rmk-av-clock"></span></div>' +
        '</div>' +
        '<div class="rmk-av-review" hidden><video class="rmk-av-take" controls playsinline aria-label="Your recording"></video>' +
          '<div class="rmk-av-row"><button type="button" class="rmk-btn rmk-primary rmk-av-use">Use this video</button><button type="button" class="rmk-btn rmk-av-again">Record again</button></div></div>' +
        '<p class="rmk-av-state rmk-av-s1" role="status" aria-live="polite"></p>' +
      '</section>' +
      '<section class="rmk-fcard rmk-av-card" data-av="words" aria-labelledby="' + uid + 'h2"><h2 class="rmk-h2" id="' + uid + 'h2">2. The new words</h2>' +
        '<div class="rmk-av-row rmk-av-ways" role="radiogroup" aria-labelledby="' + uid + 'h2">' +
          '<label class="rmk-av-way"><input type="radio" name="' + uid + 'w" value="type" checked> Type them</label>' +
          '<label class="rmk-av-way"><input type="radio" name="' + uid + 'w" value="own"> Record my voice</label></div>' +
        '<div class="rmk-av-typed"><label class="rmk-sr" for="' + uid + 't">The new words</label><textarea class="rmk-input rmk-av-text" id="' + uid + 't" rows="3" maxlength="' + A.MAX_CHARS + '" placeholder="What should you say? Up to 15 seconds."></textarea>' +
          '<div class="rmk-av-row"><label class="rmk-av-pick">Voice language <select class="rmk-av-vlang"></select></label><span class="rmk-av-est"></span><button type="button" class="rmk-btn rmk-av-listen">Listen</button></div>' +
          '<p class="rmk-av-fine">' + VOICE_NOTE + '</p></div>' +
        '<div class="rmk-av-own" hidden><p class="rmk-av-p">Microphone only, up to 15 seconds.</p>' +
          '<div class="rmk-av-row"><button type="button" class="rmk-btn rmk-av-mic">Record my voice</button></div></div>' +
        '<audio class="rmk-av-audio" controls hidden aria-label="The new words"></audio>' +
        '<p class="rmk-av-state rmk-av-s2" role="status" aria-live="polite"></p>' +
      '</section>' +
      '<section class="rmk-fcard rmk-av-card" data-av="make" aria-labelledby="' + uid + 'h3"><h2 class="rmk-h2" id="' + uid + 'h3">3. Make it</h2>' +
        '<label class="rmk-av-tick"><input type="checkbox" class="rmk-av-me"> <span class="rmk-av-metext">' + TICK_ME + '</span></label>' +
        '<p class="rmk-av-p rmk-av-cost">' + COST + '</p>' +
        '<label class="rmk-av-tick"><input type="checkbox" class="rmk-av-pay"> <span>' + TICK_COST + '</span></label>' +
        '<p class="rmk-av-state rmk-av-health" role="status" aria-live="polite"></p>' +
        '<div class="rmk-av-row"><button type="button" class="rmk-btn rmk-primary rmk-av-make" disabled>Make my video</button><button type="button" class="rmk-btn rmk-av-recheck" hidden>Check again</button></div>' +
        '<p class="rmk-av-need"></p>' +
        '<div class="rmk-av-job" hidden><p class="rmk-av-jobtext" role="status" aria-live="polite"></p>' +
          '<div class="rmk-av-row"><button type="button" class="rmk-btn rmk-av-check" hidden>Check again</button><button type="button" class="rmk-btn rmk-av-drop" hidden>Delete this job</button></div></div>' +
      '</section>' +
      '<section class="rmk-fcard rmk-av-card rmk-av-result" aria-labelledby="' + uid + 'h4" hidden><h2 class="rmk-h2" id="' + uid + 'h4" tabindex="-1">Your video <span class="rmk-av-ai">Marked AI</span></h2>' +
        '<div class="rmk-av-pair"><figure class="rmk-av-before"><figcaption>Before</figcaption><video controls playsinline></video></figure><figure class="rmk-av-after"><figcaption>After</figcaption><video controls playsinline preload="metadata"></video></figure></div>' +
        '<p class="rmk-av-fine rmk-av-kept"></p><p class="rmk-av-fine">Anyone you give the video\u2019s web address to can watch it.</p>' +
        '<div class="rmk-av-row"><button type="button" class="rmk-btn rmk-primary rmk-av-down">Download</button><button type="button" class="rmk-btn rmk-av-change">Change the words</button><button type="button" class="rmk-btn rmk-av-delete">Delete</button></div>' +
        '<p class="rmk-av-state rmk-av-s4" role="status" aria-live="polite"></p>' +
      '</section></div>';

    var box = host.firstChild;
    function q(s) { return box.querySelector(s); }
    function text(s, t) { var el = q(s); if (el.textContent !== t) el.textContent = t; }
    function show(s, on) { q(s).hidden = !on; }
    var listeners = [];
    function on(target, ev, fn) { target.addEventListener(ev, fn); listeners.push(function () { target.removeEventListener(ev, fn); }); }

    var take = null, video = null, audio = null; // take: just recorded; video: chosen with "Use this video"
    var cam = null, mic = null, making = 0, health = { state: real ? 'wait' : 'none' }, ready = false, asking = false, view = { s: 'none', text: '' }, urls = {}, gone = false;
    function url(key, blob) { if (urls[key]) win.URL.revokeObjectURL(urls[key]); urls[key] = blob ? win.URL.createObjectURL(blob) : ''; return urls[key]; }
    function src(el, u) { if (u) el.src = u; else { el.removeAttribute('src'); try { el.load(); } catch (e) { /* nothing to unload */ } } }

    function options(sel, value) { A.LANGS.forEach(function (l) { var o = doc.createElement('option'); o.value = l[0]; o.textContent = l[1]; sel.appendChild(o); }); sel.value = value; }
    var first = A.defaultLang(deps.lang ? deps.lang() : '', doc.documentElement.lang);
    options(q('.rmk-av-lang'), first); options(q('.rmk-av-vlang'), first);

    var getMedia = deps.getMedia || function (c) {
      var m = win.navigator.mediaDevices; if (!m || !m.getUserMedia) return Promise.reject(Object.assign(new Error('no camera'), { name: 'NoMedia' }));
      return m.getUserMedia(c);
    };
    var Recorder = deps.Recorder || win.MediaRecorder;
    var canType = deps.canType || function (t) { return !!(Recorder && Recorder.isTypeSupported && Recorder.isTypeSupported(t)); };
    var later = deps.later || function (fn, ms) { return win.setTimeout(fn, ms); }, clear = deps.clear || function (id) { win.clearTimeout(id); };
    var now = deps.now || function () { return win.performance.now(); };
    var decode = deps.decode || function (x) {
      var AC = win.AudioContext || win.webkitAudioContext; if (!AC) return Promise.reject(new Error('This browser cannot open the sound.'));
      var bytes = typeof x === 'string' ? fetchFn(x).then(function (r) { return r.arrayBuffer(); }) : x.arrayBuffer();
      return bytes.then(function (b) { var ac = new AC(); return new Promise(function (ok, bad) { ac.decodeAudioData(b, ok, bad); }).finally(function () { if (ac.close) ac.close(); }); });
    };

    var job = A.jobs({
      api: deps.api, apiRaw: deps.apiRaw, fetch: fetchFn, orders: deps.orders, saveOrder: deps.saveOrder, removeOrder: deps.removeOrder,
      store: deps.store || (real ? A.makeStore(deps.apiRaw, fetchFn) : null), sleep: deps.sleep, limit: deps.limit, random: random,
      tell: function (v) { if (gone) return; var was = view.s; view = v; if (v.s === 'done' && was !== 'done') paintResult(); if (v.s !== 'done') show('.rmk-av-result', false); paint(); }
    });

    /* ---------- what can be pressed, and why not ---------- */
    function missing() {
      var a = [];
      if (!video) a.push('your video (step 1)');
      if (!audio) a.push('the new words (step 2)');
      if (!q('.rmk-av-me').checked || !q('.rmk-av-pay').checked) a.push('both ticks');
      return a;
    }
    function canMake() { return real && ready && !missing().length && (health.state === 'ready' || health.state === 'first') && !job.active(); }
    function paint() {
      q('.rmk-av-make').disabled = !canMake();
      var h = q('.rmk-av-health');
      h.textContent = !real ? 'Open this on syok-ai.com and sign in to make it.' : health.state === 'wait' ? 'Checking your Modal connection (free)\u2026' : health.text || '';
      if (health.state === 'key' || health.state === 'old') { var a = doc.createElement('a'); a.href = '/app/?page=providers'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open Providers (new tab)'; h.appendChild(doc.createTextNode(' ')); h.appendChild(a); }
      show('.rmk-av-recheck', real && (health.state === 'fail' || health.state === 'key' || health.state === 'old'));
      var need = missing(); text('.rmk-av-need', need.length && !job.active() ? 'Still needed: ' + need.join(', ') + '.' : '');
      var s = view.s; show('.rmk-av-job', s !== 'done' && !!view.text);
      text('.rmk-av-jobtext', view.text || '');
      q('.rmk-av-job').className = 'rmk-av-job' + (s === 'running' || s === 'sending' ? ' rmk-av-busy' : '') + (s === 'failed' || s === 'unsure' ? ' rmk-av-bad' : '');
      show('.rmk-av-check', s === 'paused');
      show('.rmk-av-drop', s === 'running' || s === 'paused' || s === 'unsure');
      var drop = q('.rmk-av-drop'); if (drop.getAttribute('data-sure') !== '1') drop.textContent = dropWord();
    }
    /* without a job number there is nothing to delete on Modal: only the note goes */
    function dropWord() { var r = job && job.record(); return r && r.job ? 'Delete this job' : 'Forget this job'; }
    function clearTicks() { q('.rmk-av-me').checked = false; q('.rmk-av-pay').checked = false; }

    /* ---------- step 1 ---------- */
    function stage(mode) { // 'start' | 'live' | 'review'
      show('.rmk-av-start', mode === 'start'); show('.rmk-av-stage', mode === 'live'); show('.rmk-av-review', mode === 'review');
    }
    /* the made-up presenters: offered only where the page says so */
    var picking = 0;
    function who() { // what the first tick says always fits the video that would be sent
      text('.rmk-av-metext', video && video.presenter ? TICK_MADE_UP : TICK_ME);
      Array.prototype.forEach.call(box.querySelectorAll('.rmk-av-face'), function (b) { b.setAttribute('aria-pressed', String(!!video && video.presenter === b.getAttribute('data-id'))); });
    }
    function choose(id) {
      cameraOff(); box.querySelector('[data-av="video"]').classList.remove('rmk-av-on'); take = null; src(q('.rmk-av-take'), url('take', null));
      var my = ++picking, before = video; video = null; clearTicks(); idle('Loading the presenter\u2026'); who();
      A.presenter(fetchFn, id).then(function (v) { if (gone || my !== picking) return; video = v; clearTicks(); who(); idle(''); }, function (e) { if (gone || my !== picking) return; video = before; clearTicks(); who(); idle(e.message + (before ? ' Your earlier video is still chosen.' : '')); });
    }
    if (deps.presenters) {
      show('.rmk-av-who', true); text('.rmk-av-lead', 'A video of a presenter or of yourself, saying new words. It is a made video, never a live one.');
      A.PRESENTERS.forEach(function (p) {
        var b = doc.createElement('button'), i = doc.createElement('img'), s = doc.createElement('span');
        b.type = 'button'; b.className = 'rmk-av-face'; b.setAttribute('data-id', p.id); b.setAttribute('aria-pressed', 'false');
        i.src = A.PRESENTER_BASE + p.id + '.jpg'; i.alt = ''; i.width = 210; i.height = 280; s.textContent = p.name; b.appendChild(i); b.appendChild(s);
        on(b, 'click', function () { choose(p.id); }); q('.rmk-av-faces').appendChild(b);
      });
    }
    function cameraOff() { if (cam) { cam.cancel(); cam = null; } }
    function idle(message) { stage('start'); var mine = video && !video.presenter; text('.rmk-av-rec', mine ? 'Record again' : 'Record now'); text('.rmk-av-s1', message || (mine ? 'Your video is ready (' + Math.round(video.seconds) + ' s).' : video ? 'The presenter is ready: ' + video.name + '.' : '')); paint(); }
    function record() {
      if (cam) return;
      picking++; voiceOff();
      take = null; src(q('.rmk-av-take'), url('take', null));
      var line = A.sentence(q('.rmk-av-lang').value, random);
      stage('live'); text('.rmk-av-s1', ''); text('.rmk-av-sentence', line); show('.rmk-av-sentence', false); show('.rmk-av-done', false);
      q('.rmk-av-sentence').setAttribute('lang', { zh: 'zh-CN', yue: 'zh-HK' }[q('.rmk-av-lang').value] || q('.rmk-av-lang').value);
      var me = cam = A.record({
        getMedia: getMedia, loadTracker: deps.loadTracker || A.loadTracker, Recorder: Recorder, canType: canType, video: q('.rmk-av-live'), now: now, later: later, clear: clear, random: random,
        tell: function (v) {
          if (gone || (cam && cam !== me)) return;
          if (v.s === 'camera') { text('.rmk-av-prompt', 'Waiting for your camera and microphone. Press Allow if your browser asks.'); text('.rmk-av-hint', ''); text('.rmk-av-clock', ''); }
          else if (v.s === 'loading') text('.rmk-av-prompt', 'Getting the face check ready\u2026');
          else if (v.s === 'prompt' || v.s === 'speak') {
            shape(v.width, v.height);
            var speak = v.s === 'speak';
            text('.rmk-av-prompt', speak ? 'Now look at the camera and read this aloud:' : v.text);
            show('.rmk-av-sentence', speak); show('.rmk-av-done', speak); q('.rmk-av-done').disabled = !v.canStop;
            text('.rmk-av-hint', v.hint || (speak && !v.canStop ? 'Recording. The stop button turns on after ' + A.MIN_VIDEO + ' seconds.' : ''));
            text('.rmk-av-clock', speak ? Math.floor(v.seconds) + ' / ' + A.MAX_VIDEO + ' s' : '');
            box.querySelector('[data-av="video"]').classList.toggle('rmk-av-on', speak);
          } else if (v.s === 'review') {
            cam = null; take = v; box.querySelector('[data-av="video"]').classList.remove('rmk-av-on');
            stage('review'); src(q('.rmk-av-take'), url('take', v.blob)); q('.rmk-av-use').disabled = !v.ok; q('.rmk-av-use').focus();
          } else if (v.s === 'error') {
            cam = null; box.querySelector('[data-av="video"]').classList.remove('rmk-av-on'); idle(v.text); q('.rmk-av-rec').focus();
          }
        }
      });
      if (q('.rmk-av-cancel').focus) q('.rmk-av-cancel').focus();
    }
    var shaped = '';
    /** The oval is drawn in the frame's own pixels: exactly the one the check uses. */
    function shape(w, h) {
      var k = w + 'x' + h; if (k === shaped || !w) return; shaped = k;
      var g = C.guide(w, h), e = q('.rmk-av-guide ellipse');
      q('.rmk-av-guide').setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      e.setAttribute('cx', g.cx); e.setAttribute('cy', g.cy); e.setAttribute('rx', g.rx); e.setAttribute('ry', g.ry);
      q('.rmk-av-frame').style.aspectRatio = w + ' / ' + h; q('.rmk-av-frame').style.setProperty('--av-ratio', String(w / h));
    }
    on(q('.rmk-av-rec'), 'click', record);
    on(q('.rmk-av-again'), 'click', record);
    on(q('.rmk-av-done'), 'click', function () { if (cam) cam.done(); });
    on(q('.rmk-av-cancel'), 'click', function () { cameraOff(); box.querySelector('[data-av="video"]').classList.remove('rmk-av-on'); idle(''); q('.rmk-av-rec').focus(); });
    on(q('.rmk-av-use'), 'click', function () {
      if (!take || !take.ok) return;
      video = take; take = null; src(q('.rmk-av-take'), url('take', null)); clearTicks(); who();
      idle('');
    });

    /* ---------- step 2 ---------- */
    function way() { return box.querySelector('input[name="' + uid + 'w"]:checked').value; }
    function setAudio(a, note) {
      audio = a; var el = q('.rmk-av-audio'); src(el, url('audio', a ? a.blob : null)); el.hidden = !a;
      text('.rmk-av-s2', note || (a ? 'The new words are ready (' + a.seconds.toFixed(1) + ' s).' : '')); paint();
    }
    function voiceOff() { if (mic) { mic.cancel(); mic = null; text('.rmk-av-mic', 'Record my voice'); text('.rmk-av-s2', ''); } }
    function estimateLine() {
      var t = q('.rmk-av-text').value.trim(), n = A.estimate(t);
      text('.rmk-av-est', t ? 'about ' + Math.max(1, Math.round(n)) + ' seconds' + (n > A.MAX_AUDIO ? ' (too long, the most is ' + A.MAX_AUDIO + ')' : '') : '');
      q('.rmk-av-est').classList.toggle('rmk-av-over', n > A.MAX_AUDIO);
      q('.rmk-av-listen').disabled = !t || n > A.MAX_AUDIO || !!making || !real || !deps.voice;
    }
    function typedChanged() { making = 0; setAudio(null, real ? (q('.rmk-av-text').value.trim() ? 'Press Listen: the free voice is made so you can check it.' : '') : 'The free AI voice needs you to be signed in on syok-ai.com. You can record your voice here.'); text('.rmk-av-listen', 'Listen'); estimateLine(); }
    on(q('.rmk-av-text'), 'input', typedChanged);
    on(q('.rmk-av-vlang'), 'change', typedChanged);
    on(q('.rmk-av-listen'), 'click', function () {
      if (audio) { var p = q('.rmk-av-audio').play(); if (p && p.catch) p.catch(function () {}); return; }
      if (making) return;
      var my = making = (deps.random || Math.random)() + 1; estimateLine(); text('.rmk-av-s2', 'Making the free voice\u2026');
      A.speak({ api: deps.api, voice: deps.voice, decode: decode }, q('.rmk-av-text').value, q('.rmk-av-vlang').value).then(function (a) {
        if (gone || making !== my) return;
        making = 0; setAudio(a, 'The new words are ready (' + a.seconds.toFixed(1) + ' s)' + (a.label ? ', voice: ' + a.label : '') + '.'); estimateLine();
        var p = q('.rmk-av-audio').play(); if (p && p.catch) p.catch(function () {});
      }, function (e) { if (gone || making !== my) return; making = 0; estimateLine(); text('.rmk-av-s2', String((e && e.message) || 'The voice could not be made.').slice(0, 220)); });
    });
    on(box.querySelector('.rmk-av-ways'), 'change', function () {
      voiceOff(); making = 0; setAudio(null); estimateLine();
      show('.rmk-av-typed', way() === 'type'); show('.rmk-av-own', way() === 'own');
    });
    on(q('.rmk-av-mic'), 'click', function () {
      if (mic) { mic.done(); return; }
      cameraOff(); if (!q('.rmk-av-stage').hidden) idle('');
      setAudio(null, 'Waiting for your microphone\u2026');
      if (!Recorder) { text('.rmk-av-s2', A.cameraWords(null, 'microphone')); return; }
      var me = mic = A.recordVoice({
        getMedia: getMedia, Recorder: Recorder, canType: canType, decode: decode, later: later, clear: clear,
        tell: function (v) {
          if (gone || (mic && mic !== me)) return;
          if (v.s === 'recording') { text('.rmk-av-s2', 'Recording. Speak now, then press Stop.'); text('.rmk-av-mic', 'Stop'); return; }
          mic = null; text('.rmk-av-mic', v.s === 'done' ? 'Record again' : 'Record my voice');
          if (v.s === 'done') setAudio({ blob: v.blob, seconds: v.seconds }); else text('.rmk-av-s2', v.text);
        }
      });
    });

    /* ---------- step 3 ---------- */
    on(q('.rmk-av-me'), 'change', paint);
    on(q('.rmk-av-pay'), 'change', paint);
    function checkHealth() {
      if (!real || asking) return Promise.resolve();
      asking = true; health = { state: 'wait' }; paint();
      var found = ready ? Promise.resolve() : job.restore().then(function (ok) { ready = ok; });
      return found.then(function () { return A.health(deps.api); }).then(function (h) {
        asking = false; if (gone) return;
        health = ready ? h : { state: 'fail', text: 'Your Syok storage could not be read just now, and a video that is already running is noted there.' }; paint();
      });
    }
    /* The first press only starts the download of the model files. Asked quietly once a minute (free) until they are there; at most 90 minutes. */
    var waiting = 0;
    function waitForFiles(n) {
      clear(waiting); if (gone) return;
      if (n >= 90) { if (view.text === A.LOADING) { view = { s: 'notice', text: 'The files take longer than usual. Press Make my video again to look: nothing is charged while they are missing.' }; paint(); } return; }
      waiting = later(function () {
        A.health(deps.api).then(function (h) {
          if (gone || job.active() || view.text !== A.LOADING) return;
          if (h.state !== 'ready') return waitForFiles(n + 1);
          health = h; view = { s: 'notice', text: 'The files are ready. Tick both boxes again and press Make my video.' }; paint();
        });
      }, 60000);
    }
    on(q('.rmk-av-recheck'), 'click', checkHealth);
    on(q('.rmk-av-make'), 'click', function () {
      if (!canMake()) return;
      var go = { paid: true, consent: q('.rmk-av-me').checked && q('.rmk-av-pay').checked };
      url('before', video.blob); // "Before" is always the recording that was sent for this result
      var sent = job.send(video.blob, audio.blob, go);
      clearTicks(); paint(); // one press, one request: the next one needs both ticks again
      sent.then(function () { if (view.text === A.LOADING) waitForFiles(0); }); sent.catch(function (e) { view = { s: 'notice', text: String((e && e.message) || e).slice(0, 220) }; paint(); });
    });
    on(q('.rmk-av-check'), 'click', function () { job.follow(); });
    function twice(b, word, fn) {
      var say = typeof word === 'function' ? word : function () { return word; };
      on(b, 'click', function () {
        if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Press again to delete for good'; return; }
        b.removeAttribute('data-sure'); b.textContent = say(); fn();
      });
      on(b, 'blur', function () { b.removeAttribute('data-sure'); b.textContent = say(); });
    }
    twice(q('.rmk-av-drop'), dropWord, function () { job.remove(); });
    twice(q('.rmk-av-delete'), 'Delete', function () { job.remove(); });

    /* ---------- result ---------- */
    function paintResult() {
      show('.rmk-av-result', true);
      var before = q('.rmk-av-before'); before.hidden = !urls.before; var bv = before.querySelector('video');
      if (urls.before && bv.getAttribute('src') !== urls.before) bv.src = urls.before;
      var av = q('.rmk-av-after video'); if (av.getAttribute('src') !== view.url) av.src = view.url;
      q('.rmk-av-pair').classList.toggle('rmk-av-one', !urls.before);
      text('.rmk-av-kept', view.text || ''); text('.rmk-av-s4', '');
    }
    on(q('.rmk-av-change'), 'click', function () {
      q('.rmk-av-text').value = ''; clearTicks(); making = 0; voiceOff(); setAudio(null); estimateLine(); text('.rmk-av-listen', 'Listen');
      show('.rmk-av-result', false);
      text('.rmk-av-s2', video ? '' : 'Your recording is not kept after a reload. Record your video again in step 1.');
      (way() === 'type' ? q('.rmk-av-text') : q('.rmk-av-mic')).focus();
    });
    on(q('.rmk-av-down'), 'click', function () {
      var b = q('.rmk-av-down'), from = view.url; if (!from) return; b.disabled = true; text('.rmk-av-s4', '');
      fetchFn(from).then(function (r) { if (!r.ok) throw new Error('no file'); return r.blob(); }).then(function (blob) {
        var a = doc.createElement('a'), u = win.URL.createObjectURL(blob); a.href = u; a.download = 'My avatar video (AI).' + (/webm/.test(blob.type) ? 'webm' : 'mp4');
        doc.body.appendChild(a); a.click(); a.remove(); later(function () { win.URL.revokeObjectURL(u); }, 60000);
      }).catch(function () { text('.rmk-av-s4', 'The video could not be downloaded. Press play, or try again in a minute.'); }).then(function () { b.disabled = false; });
    });

    /* ---------- leaving ---------- */
    /** The screen is left: camera and microphone off, players paused. A sent job goes on. */
    function leave() {
      if (cam) { cameraOff(); box.querySelector('[data-av="video"]').classList.remove('rmk-av-on'); idle('The recording was stopped because you left this screen.'); }
      voiceOff();
      Array.prototype.forEach.call(box.querySelectorAll('video, audio'), function (m) { try { if (!m.paused) m.pause(); } catch (e) { /* nothing playing */ } });
    }
    on(doc, 'visibilitychange', function () { if (doc.hidden && (cam || mic)) leave(); });
    on(win, 'pagehide', leave);

    stage('start'); estimateLine(); paint();
    return {
      shown: function (isShown) { if (!isShown) { leave(); return Promise.resolve(); } return health.state === 'ready' ? Promise.resolve() : checkHealth(); },
      /* true when leaving the page now would lose something */
      busy: function () { return !!(cam || mic || job.busy() || ((take || (video && !video.presenter)) && view.s !== 'running' && view.s !== 'done' && view.s !== 'paused')); },
      destroy: function () { leave(); gone = true; clear(waiting); job.close(); listeners.forEach(function (f) { f(); }); Object.keys(urls).forEach(function (k) { url(k, null); }); host.textContent = ''; }
    };
  }
  return { mount: mount, TICK_ME: TICK_ME, TICK_MADE_UP: TICK_MADE_UP, COST: COST, VOICE_NOTE: VOICE_NOTE };
});
