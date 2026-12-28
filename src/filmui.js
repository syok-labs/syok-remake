/* Syok Remake, the main screen in three steps: 1 link and change, 2 check the words, 3 your video.
   Everything here is free by design: the words come only from the user's FREE AI connections (X-Syok-Mode: free), the pictures only from
   the free picture makers (freeOnly), and the film is drawn on the user's own device. There is no paid path in this file. */
(function (root, factory) {
  var d = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = d;
  if (root) root.SyokRemakeFilmUI = d;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null), function (root) {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function msg(e, or) { return String((e && e.message) || or || 'Something went wrong.').slice(0, 220); }
  function clock(s) { s = Math.round(s); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function fileName(t) { return (String(t).replace(/[^\w .-]+/g, '').trim().slice(0, 50) || 'My video') + '.mp4'; }

  /** A free AI that is slow must not leave the page waiting for minutes. Nothing is heard from a request that was given up. */
  function inTime(ask, ms) {
    var t, c = new AbortController();
    return Promise.race([ask(c.signal), new Promise(function (ok, bad) {
      t = setTimeout(function () { var e = new Error('The free AI took too long. Press Write my version to try again.'); e.status = 408; bad(e); c.abort(); }, ms);
    })]).finally(function () { clearTimeout(t); });
  }
  /** The words, from the user's free AI connections only. One more try when the reply is not usable or does not come: the free AIs count
      requests by the minute, so when the first one was full, the second try is usually answered in seconds. */
  /** Room for the reply. Without it a free AI stops at about 3,000 tokens, thinking included, in the middle of a long film (4,400 were used for ten scenes). More than this
      and Groq's free plan (8,000 a minute, the question included) refuses the request. */
  var ROOM = 5000;
  function writePlan(api, film, o, slow) {
    var p = film.planPrompt(o), wait = o.wait || [45000, 100000];
    function ask(extra, ms, last) {
      return inTime(function (signal) {
        return api('/v1/chat', { method: 'POST', signal: signal, headers: { 'X-Syok-Mode': 'free', 'X-Syok-Ceiling': 'free', 'X-Syok-Skills': 'off' }, body: JSON.stringify({ bare: true, privateChat: true, suits: 'general', maxTokens: ROOM, temperature: 0.5, messages: [{ role: 'system', content: p.system + extra }, { role: 'user', content: p.user }] }) });
      }, ms).then(function (r) { return film.readPlan(String((r && r.text) || ''), Object.assign({}, o, { last: last })); });
    }
    /** One more free look at a story, to correct who is shown, how it moves and the spelling. Without a usable answer the first plan stays. */
    function checked(first) {
      var c = film.checkPrompt && film.checkPrompt(first, o); if (!c || o.check === false) return first;
      return inTime(function (signal) { return api('/v1/chat', { method: 'POST', signal: signal, headers: { 'X-Syok-Mode': 'free', 'X-Syok-Ceiling': 'free', 'X-Syok-Skills': 'off' }, body: JSON.stringify({ bare: true, privateChat: true, suits: 'general', maxTokens: ROOM, temperature: 0.3, messages: [{ role: 'system', content: c.system }, { role: 'user', content: c.user }] }) }); }, 45000)
        .then(function (r) { var now = film.readPlan(String((r && r.text) || ''), Object.assign({}, o, { last: false })); return film.better(first, now) ? now : first; }).catch(function () { return first; });
    }
    return ask('', wait[0]).catch(function (e) {
      if (e && e.status && e.status !== 408) throw e; // the service said no: asking again would not help
      if (e && e.status) { if (slow) slow(); return ask('', wait[1], true); }
      return ask('\nYour last reply could not be used' + (/English/.test(String(e && e.message)) ? ': "english" and "draw" were not in English' : '') + '. Do not ask anything. Send only the complete JSON object.', wait[1], true);
    }).then(checked);
  }

  /** Asked before anything runs. Only an up-to-date personal router, which honours "free only" for words AND pictures, says yes.
      An older router, or Syok's shared one, would ignore the switch and could use a paid key, so then nothing is sent at all. */
  function askFree(api) {
    return api('/v1/keys/free-only').then(function (r) {
      if (!r || r.ok !== true || r.chat !== true) throw new Error('no');
      return { pictures: r.pictures === true, voices: r.voices === true };
    }).catch(function (e) {
      if (e && (e.status === 401 || e.status === 429 || e.status >= 500)) throw e;
      throw new Error('Syok could not confirm that only free AI would be used, so nothing was sent. Open the Syok app once to let your router update, then try again.');
    });
  }

  function toBlob(src, fetchFn) {
    if (/^data:image\//.test(src)) return Promise.resolve(src);
    if (!/^https:\/\//.test(src)) return Promise.reject(new Error('No picture came back.'));
    return fetchFn(src).then(function (r) { if (!r.ok) throw new Error('The picture could not be opened.'); return r.blob(); }).then(function (b) { return URL.createObjectURL(b); });
  }

  /** deps: api, link (the page's link input), status (its status line), reader, film, make, muxer, orders, saveOrder, saveVideo, lang(), fetch */
  function mount(host, deps) {
    var F = deps.film, K = deps.make, uid = 'rf' + Math.random().toString(36).slice(2, 7);
    var film = null, order = null, pics = {}, busy = null, writing = false, seq = 0, url = '', unsaved = false, last = null, watched = {}, lang = (deps.lang && deps.lang()) || 'English';
    var LANGS = deps.langs || ['English'];
    function opts(a, sel) { return a.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === sel ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join(''); }
    host.className = 'rmk-film';
    host.innerHTML =
      '<ol class="rmk-fsteps" aria-label="Steps"><li aria-current="step">Link and change</li><li>Check the words</li><li>Your video</li></ol>' +
      '<section class="rmk-fcard" data-step="1" aria-label="Step 1 of 3: link and change">' +
        '<div class="rmk-flink"></div>' +
        '<label class="rmk-flabel" for="' + uid + 'c">What should be different?</label>' +
        '<textarea class="rmk-fchange" id="' + uid + 'c" rows="3" maxlength="600" placeholder="Example: same guessing game, but with tropical fruits: durian, rambutan, mangosteen"></textarea>' +
        '<div class="rmk-frow"><select class="rmk-flook" aria-label="Look">' + opts([['', 'Look: pick for me']].concat(Object.keys(F.LOOKS).map(function (k) { return [k, F.LOOKS[k].label]; })), '') + '</select>' +
        '<select class="rmk-fshape" aria-label="Shape">' + opts([['9:16', '9:16 tall'], ['16:9', '16:9 wide']], '9:16') + '</select>' +
        '<select class="rmk-flen" aria-label="Length">' + opts([['', 'Length: auto']].concat(F.LENGTHS.map(function (n) { return [String(n), n + ' s']; })), '') + '</select>' +
        '<select class="rmk-flang" aria-label="Language">' + opts(LANGS.map(function (l) { return [l, l]; }), lang) + '</select>' +
        '<button type="button" class="rmk-btn rmk-primary rmk-fwrite">Write my version</button></div>' +
        '<p class="rmk-note">Free: with a YouTube link, your free Google Gemini connection first watches the video to learn how it is built. Then your free AI connections write new words. The new video is drawn from scratch, with no people and no words or pictures from the original.</p>' +
      '</section>' +
      '<section class="rmk-fcard" data-step="2" aria-label="Step 2 of 3: check the words" hidden>' +
        '<p class="rmk-fhelp">Change anything you like. For each part, the first box is the big text and the second is the sentence at the bottom. The free AI can get facts wrong, so check them.</p><p class="rmk-fhelp rmk-fsrc" hidden></p><div class="rmk-frows"></div>' +
        '<div class="rmk-fvoicebox"><label class="rmk-flabel" for="' + uid + 'v">Voice</label><select class="rmk-fvoice" id="' + uid + 'v"></select>' +
        '<input type="file" class="rmk-fsound" accept="audio/*" aria-label="Your sound file" hidden><p class="rmk-note rmk-fvnote"></p></div>' +
        '<div class="rmk-frow"><button type="button" class="rmk-btn rmk-fback">Back</button><button type="button" class="rmk-btn rmk-fagain">Write again</button>' +
        '<button type="button" class="rmk-btn rmk-primary rmk-fmake">Make the video</button></div>' +
        '<p class="rmk-note">Pictures come from free picture makers, and the video is made in this browser. Keep this page open while it works.</p></section>' +
      '<section class="rmk-fcard" data-step="3" aria-label="Step 3 of 3: your video" hidden>' +
        '<div class="rmk-fout"><video class="rmk-fvideo" controls playsinline></video><div><h2 class="rmk-ftitle"></h2><p class="rmk-note rmk-finfo"></p>' +
        '<div class="rmk-frow"><a class="rmk-btn rmk-primary rmk-fdown">Download MP4</a><button type="button" class="rmk-btn rmk-fwords">Change the words</button><button type="button" class="rmk-btn rmk-fnew">New video</button></div>' +
        '<label class="rmk-flabel" for="' + uid + 'l">Try another look</label><div class="rmk-frow"><select class="rmk-flook2" id="' + uid + 'l">' + opts(Object.keys(F.LOOKS).map(function (k) { return [k, F.LOOKS[k].label]; }), '') + '</select><button type="button" class="rmk-btn rmk-fredo">Make it</button></div></div></div></section>' +
      '<div class="rmk-fprog" hidden><progress max="1" value="0" aria-label="Making the video"></progress><button type="button" class="rmk-btn rmk-sm rmk-fstop">Stop</button></div>';
    var q = function (s) { return host.querySelector(s); }, st = deps.status;
    var lk = q('.rmk-flink'); lk.innerHTML = '<label class="rmk-flabel" for="' + esc(deps.link.id) + '">Post link</label>'; lk.appendChild(deps.link); deps.link.placeholder = 'Paste a post link (optional)';
    host.appendChild(st); st.hidden = false;

    function say(t) { st.textContent = t; }
    /** On a phone the message line and the next step are often off the screen: bring them there. Does nothing when they can be seen. */
    function bring(el) { if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }
    function step(n) {
      Array.prototype.forEach.call(host.querySelectorAll('[data-step]'), function (s) { s.hidden = s.getAttribute('data-step') !== String(n); });
      Array.prototype.forEach.call(host.querySelectorAll('.rmk-fsteps li'), function (li, i) { if (i === n - 1) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); li.classList.toggle('rmk-fdone', i < n - 1); });
      if (n !== 3) { try { q('.rmk-fvideo').pause(); } catch (e) { /* no video yet */ } }
      bring(q('.rmk-fsteps'));
    }
    function lock(on) { Array.prototype.forEach.call(host.querySelectorAll('.rmk-fcard button, .rmk-fcard select, .rmk-fcard textarea, .rmk-fcard input'), function (b) { b.disabled = on; }); deps.link.disabled = on; }
    function rows() {
      q('.rmk-frows').innerHTML = film.scenes.map(function (s, i) {
        return '<div class="rmk-fline"><span class="rmk-ftime">' + clock(s.start) + ' to ' + clock(s.end) + '</span>' +
          '<input class="rmk-input" data-i="' + i + '" data-k="big" maxlength="60" aria-label="Big text ' + (i + 1) + '" value="' + esc(s.big) + '">' +
          '<textarea class="rmk-input" rows="2" data-i="' + i + '" data-k="say" maxlength="140" aria-label="Sentence ' + (i + 1) + '">' + esc(s.say) + '</textarea>' +
          (s.items || []).map(function (it, k) { return '<input class="rmk-input rmk-fitem" data-i="' + i + '" data-k="item" data-n="' + k + '" maxlength="40" aria-label="Scene ' + (i + 1) + ' item ' + (k + 1) + '" value="' + esc(it) + '">'; }).join('') + '</div>';
      }).join('');
    }
    // ---------- voice ----------
    var VO = deps.voice, voices = null, said = { key: '', got: null };
    var RULES = 'Free on Google\u2019s free plan. Google may use these words and the sound to improve its products, so nothing private. In the EU, UK, Switzerland, Norway, Iceland and Liechtenstein you need a Google key with billing on.';
    function src(id) { return voices && voices.sources.filter(function (s) { return s.id === id; })[0]; }
    function langOf() { return VO ? VO.code((last && last.o && last.o.language) || q('.rmk-flang').value) : 'en'; }
    /** Asked once, when step 2 opens. An older router, or none that can speak: only "No voice" and "My own sound file". */
    function loadVoices() {
      if (!VO) { q('.rmk-fvoicebox').hidden = true; return Promise.resolve(); }
      if (voices) { drawVoices(); return Promise.resolve(); }
      drawVoices();
      return deps.api('/v1/voice/sources').then(function (r) { if (r && Array.isArray(r.sources) && Array.isArray(r.autoFree)) { voices = r; drawVoices(); } }).catch(function () { /* the two choices that need no router stay */ });
    }
    function drawVoices() {
      var sel = q('.rmk-fvoice'), was = sel.getAttribute('data-picked') ? sel.value : '', a = [], lang = langOf(), g = src('gemini'), built = src('builtin');
      var auto = voices && voices.autoFree.some(function (id) { return id !== 'builtin' || (built && built.langs || []).indexOf(lang) >= 0; });
      if (auto) a.push(['auto', 'Free AI voice']);
      a.push(['none', 'No voice, only music']);
      if (g && g.connected) (g.voices || []).forEach(function (v) { a.push(['gemini:' + v.id, 'Google Gemini: ' + v.name]); });
      if (src('fish') && src('fish').connected) a.push(['fish', 'Fish Audio: free model, personal use only']);
      if (src('speechma') && src('speechma').connected) a.push(['speechma', 'Speechma: your paid plan']);
      a.push(['file', 'My own sound file']);
      sel.innerHTML = opts(a, a.some(function (x) { return x[0] === was; }) ? was : a[0][0]); voiceNote();
    }
    function voiceNote() {
      var v = q('.rmk-fvoice').value, id = v.split(':')[0], n = q('.rmk-fvnote'); q('.rmk-fsound').hidden = v !== 'file';
      var first = id === 'auto' && voices ? voices.autoFree[0] : id;
      n.textContent = first === 'gemini' ? RULES : first === 'builtin' ? 'Free, inside your own daily Cloudflare allowance.' : first === 'speechma' ? 'This one uses your own paid Speechma plan.' : first === 'fish' ? 'Fish Audio\u2019s free plan is for personal use only, not for videos that earn money.'
        : first === 'file' ? 'Choose a sound up to two minutes long, for example one you recorded. The video grows to its length.' : voices && !(src('gemini') || {}).connected ? 'For a free voice, connect Google Gemini on the Providers page of Syok.' : '';
    }
    function decode(from) {
      return Promise.resolve(typeof from === 'string' ? deps.fetch(from).then(function (r) { return r.arrayBuffer(); }) : from.arrayBuffer()).then(function (b) { return K.decodeSound(b); });
    }
    /** -> { film, parts, note, paid }. Without a usable voice the video is still made, and the note says why. */
    function getVoice() {
      var v = VO ? q('.rmk-fvoice').value : 'none', id = v.split(':')[0], plain = { film: film, parts: [], note: '', paid: false };
      if (id === 'none' || !id) return Promise.resolve(plain);
      return K.canSound().then(function (can) {
        if (can) return speak(v, id, plain);
        plain.note = ' No voice: this browser cannot add sound to a video. Update this phone or browser, or use Chrome or Edge on a computer.'; return plain;
      });
    }
    function speak(v, id, plain) {
      if (id === 'file') {
        var file = q('.rmk-fsound').files && q('.rmk-fsound').files[0];
        if (!file) return Promise.reject(new Error('Choose your sound file first, or pick another voice.'));
        if (file.size > 30e6) return Promise.reject(new Error('That sound file is over 30 MB. Use a smaller one.'));
        return decode(file).catch(function () { throw new Error('That file could not be opened as a sound. Try an MP3, M4A or WAV file.'); }).then(function (b) { var o = VO.own(film, b, F.retime); return { film: o.film, parts: o.parts, note: '', paid: false }; });
      }
      var lines = VO.script(film), pays = id === 'speechma', body = { lines: lines.filter(Boolean), lang: langOf(), source: id, voice: v.split(':')[1] || '', freeOnly: !pays }, key = JSON.stringify(body);
      if (!body.lines.length) return Promise.resolve(plain);
      say('Making the voice (' + (pays ? 'your Speechma plan' : 'free') + ')\u2026');
      return (said.key === key ? Promise.resolve(said.got) : askFree(deps.api).then(function (a) {
        if (!a.voices) throw new Error('Your Syok router needs its update first. Open the Syok app once, then try again.');
        return deps.api('/v1/voice/say', { method: 'POST', body: key });
      })).then(function (r) {
        if (!r || !Array.isArray(r.clips) || !r.clips.length) throw new Error((r && r.message) || 'No voice came back.');
        if (!pays && r.free !== true) throw new Error('Syok could not confirm that this voice was free.');
        said = { key: key, got: r };
        return VO.place(film, lines, r.clips, r.joined === true, decode).then(function (p) {
          var other = id !== 'auto' && r.source !== id;
          return { film: p.film, parts: p.parts, paid: r.free !== true, note: ' Voice: ' + r.label + '.' + (other ? ' Your choice did not answer: ' + (((r.attempts || [])[0] || {}).message || '') : '') };
        });
      }).catch(function (e) { return { film: film, parts: [], paid: false, note: ' No voice this time: ' + msg(e) }; });
    }
    function takeEdits() {
      Array.prototype.forEach.call(q('.rmk-frows').querySelectorAll('input, textarea'), function (el) {
        var s = film.scenes[+el.getAttribute('data-i')], k = el.getAttribute('data-k'), v = el.value.replace(/\s+/g, ' ').trim();
        if (k === 'item') s.items[+el.getAttribute('data-n')] = v; else s[k] = v;
      });
    }
    function store(extra) {
      if (!deps.orders || !deps.saveOrder || !film) return Promise.resolve(null);
      order = deps.orders.makeFilm(Object.assign({ id: order && order.id, createdAt: order && order.createdAt, link: last && last.link, film: film, frames: order ? order.frames : [], video: order && order.video }, extra || {}), Date.now(), Math.random());
      return order ? deps.saveOrder(order) : Promise.resolve(null);
    }

    /** How the original is built. One video is watched once: Write again uses the same notes. Never stops the work. */
    function watch(link) {
      if (watched[link]) return Promise.resolve(watched[link]);
      return inTime(function () { return deps.reader.watchYouTube(link, deps.api); }, 70000).then(function (w) { if (w.ok) watched[link] = w; return w; }, function () { return { ok: false, error: 'Google Gemini did not finish watching in time.' }; });
    }
    /** Step 2 says what was followed, so it can be compared with the original. */
    function source(o) {
      var n = o && film && film.follows ? o.notes : null, el = q('.rmk-fsrc'); el.hidden = !n;
      el.textContent = n ? 'Built like the original (' + (n.format ? n.format + ', ' : '') + n.scenes.length + ' parts in ' + Math.round(n.seconds) + ' s): yours has ' + film.scenes.length + ' parts in ' + film.seconds + ' s, in the same order and with a similar rhythm.' + (film.scenes.length < n.scenes.length ? ' Some parts were joined or left out to fit.' : '') : '';
    }

    function write() {
      var link = deps.link.value.trim(), change = q('.rmk-fchange').value.trim(), my = ++seq;
      if (!link && change.length < 8) { say('Paste a link, or describe the video you want in the box.'); q('.rmk-fchange').focus({ preventScroll: true }); bring(st); return Promise.resolve(); }
      var o = { change: change, seconds: +q('.rmk-flen').value || 30, aspect: q('.rmk-fshape').value, look: q('.rmk-flook').value, language: q('.rmk-flang').value };
      var plan = link && deps.reader ? deps.reader.readPlan(link, {}) : null, tube = !!plan && plan.ok && plan.platform === 'youtube';
      lock(true); writing = true; say(tube ? 'Your free Google Gemini is watching the original (usually under a minute)\u2026' : link ? 'Reading the link (free)\u2026' : 'Writing your version (free)\u2026'); bring(st);
      return askFree(deps.api).then(function () { return link && deps.reader ? Promise.all([deps.reader.readYouTube(link, deps.api), tube ? watch(plan.canonicalUrl) : { ok: false, error: '' }]) : [{ ok: false }, { ok: false, error: '' }]; }).then(function (both) {
        var r = both[0], w = both[1];
        if (my !== seq) return;
        if (w.ok) {
          if (!+q('.rmk-flen').value) o.seconds = F.lengthLike(w.notes.seconds);
          o.notes = w.notes; o.build = F.follow(w.notes, o.seconds);
          if (!o.build) w = { ok: false, error: '' }; // nothing to follow in it
        }
        if (link && !r.ok && !w.ok) {
          // Only YouTube titles can be read for free. Any other link still works from the user's own words.
          if (change.length < 8) { say((plan && plan.platform === 'youtube' ? r.error + ' ' : 'This link cannot be read for free. ') + 'Describe the video in the box, then press Write my version. Nothing was charged.'); lock(false); q('.rmk-fchange').focus(); return; }
          o.note = 'The link itself could not be read, so this uses only your description. ';
        }
        if (r.ok) o.title = r.title;
        if (tube && r.ok && !w.ok) o.note = 'How the video is built could not be read, so this follows only its title. ' + (w.error ? w.error + ' ' : '');
        last = { link: plan && plan.canonicalUrl && /^https:/.test(plan.canonicalUrl) ? plan.canonicalUrl : '', o: o };
        say((w.ok ? 'Watched it: ' + (w.notes.format || 'done') + '. ' : r.ok ? 'Found: \u201C' + r.title + '\u201D. ' : o.note || '') + 'Writing your version (free, usually under a minute)\u2026');
        return writePlan(deps.api, F, o, function () { if (my === seq) say('The free AI is slow right now. Trying once more\u2026'); }).then(function (f) {
          if (my !== seq) return;
          film = f; order = null; rows(); source(o); loadVoices(); step(2); lock(false); say((o.note || '') + 'Your words are ready. Check them, then press Make the video.');
          return store();
        });
      }).catch(function (e) { if (my !== seq) return; lock(false); say('The words could not be written: ' + msg(e) + ' Nothing was charged.'); }).then(function () { if (my === seq) writing = false; });
    }

    function getPictures(f, signal) {
      var used = {}, ink = F.LOOKS[f.look].ink, missed = 0, shown = [], jobs; shown.places = [];
      f.scenes.forEach(function (s) { if (s.picture >= 0) used[s.picture] = 1; if (s['with'] >= 0) used[s['with']] = 1; });
      // The things first, then the places behind them: without a place there is still the plain stage.
      jobs = Object.keys(used).map(function (k) { return { k: k, spec: f.pictures[k], key: f.pictures[k].name + '|' + f.pictures[k].draw }; });
      (f.places || []).forEach(function (p, k) { if (p.draw && f.scenes.some(function (s) { return s.place === k && s.move; })) jobs.push({ k: k, spec: p, key: 'place|' + p.draw, place: true }); });
      var need = jobs.some(function (j) { return !pics[j.key]; });
      return (need ? askFree(deps.api).then(function (a) { return a.pictures; }) : Promise.resolve(true)).then(draw);
      function draw(free) {
        var at = 0, all = jobs; // two at a time: a film has up to ten pictures, and each takes about ten seconds
        function next() { return at < jobs.length && !signal.aborted ? one(jobs[at], at++).then(next) : Promise.resolve(); }
        return Promise.all([next(), next()]).then(function () { return { list: shown, missed: missed, total: Object.keys(used).length, plan: !free }; });
        function one(job, n) {
          var spec = job.spec, key = job.key, k = job.k, into = job.place ? shown.places : shown;
          if (free) say('Drawing picture ' + (n + 1) + ' of ' + all.length + ' (free)\u2026');
          var spare = null; // a picture on a dull background is hard to cut out cleanly: ask once more, and keep it only for when nothing better comes
          var other = 0, more = 2; // other words after a picture that could not be used, or words that were refused (that costs nothing: two extra tries); a busy picture maker is asked the same again
          function get(tries) {
            var saved = pics[key];
            if (!saved && !free) { if (!job.place) missed++; return Promise.resolve(); }
            return (saved ? Promise.resolve(saved) : deps.api('/v1/media', { method: 'POST', body: JSON.stringify({ kind: 'image', freeOnly: true, raw: true, aspect: '1:1', maker: job.place ? 'builtin' : undefined, prompt: job.place ? F.placePrompt(spec, other) : F.picturePrompt(spec, other) }) }).then(function (r) { return toBlob(String((r && r.url) || ''), deps.fetch); }, function (e) { e.no = refused(e); return new Promise(function (ok, bad) { setTimeout(function () { e.busy = !e.no; bad(e); }, tries > 0 && !e.no ? deps.pause || 2500 : 0); }); }))
              .then(function (src) { return (job.place ? K.preparePlace(src) : K.preparePicture(src, ink, null, F.screenOf(spec))).then(function (x) {
                if (x.murky && !saved && !spare && tries > 0 && !signal.aborted) { spare = { src: src, x: x }; other++; return get(tries - 1); }
                pics[key] = src; into[k] = x;
              }); })
              .catch(function (e) { delete pics[key]; if (!e.busy) other++; var left = e.no && more-- > 0 ? tries : tries - 1; if (left >= 0 && !signal.aborted) return get(left); if (spare) { pics[key] = spare.src; into[k] = spare.x; } else if (!job.place) missed++; });
          }
          return get(job.place ? 1 : 2);
        }
      }
    }
    /** Did a picture maker refuse the words themselves? Then the same words will never work. */
    function refused(e) { try { return /nsfw|\b8007\b|content.?policy|safety (filter|system)/i.test(JSON.stringify((e.data && e.data.attempts) || '')); } catch (x) { return false; } }
    /** Small JPEG copies, so a saved film can be opened again with the same pictures. */
    function keepPictures(list) {
      return list.map(function (p, i) {
        if (!p) return null;
        var c = document.createElement('canvas'), k = Math.min(1, 560 / Math.max(p.w, p.h)); c.width = Math.round(p.w * k) + 40; c.height = Math.round(p.h * k) + 40;
        var g = c.getContext('2d'); g.fillStyle = p.back || '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(p.image, 20, 20, c.width - 40, c.height - 40);
        return { atSeconds: i, src: c.toDataURL('image/jpeg', 0.9) };
      }).concat((list.places || []).map(function (p, i) { // places are kept behind the pictures: 100 and on
        if (!p) return null;
        var c = document.createElement('canvas'), k = Math.min(1, 720 / Math.max(p.w, p.h)); c.width = Math.round(p.w * k); c.height = Math.round(p.h * k); c.getContext('2d').drawImage(p.image, 0, 0, c.width, c.height);
        return { atSeconds: 100 + i, src: c.toDataURL('image/jpeg', 0.85) };
      })).filter(Boolean);
    }

    /** A phone turns its screen off after half a minute, which stops the work: keep it on until the video is ready. */
    function stayAwake() {
      var d = host.ownerDocument, nav = d.defaultView && d.defaultView.navigator, held = null, over = false, left = false;
      function ask() {
        if (over || d.hidden || !nav || !nav.wakeLock) return;
        nav.wakeLock.request('screen').then(function (l) { if (over) l.release().catch(function () {}); else held = l; }, function () { /* not allowed (battery saver): the note on the page still says to stay here */ });
      }
      function seen() { if (d.hidden) left = true; else ask(); } // the browser takes the lock back when the page is left
      d.addEventListener('visibilitychange', seen); ask();
      return { left: function () { return left; }, end: function () { over = true; d.removeEventListener('visibilitychange', seen); if (held) held.release().catch(function () {}); } };
    }

    function make() {
      if (busy || !film) return Promise.resolve();
      if (VO && q('.rmk-fvoice').value === 'file' && !(q('.rmk-fsound').files || [])[0]) { step(2); say('Choose your sound file first, or pick another voice.'); q('.rmk-fsound').focus(); return Promise.resolve(); }
      var ctl = new AbortController(), t0 = Date.now(); busy = ctl;
      lock(true); q('.rmk-fprog').hidden = false; q('progress').value = 0; bring(st);
      var awake = stayAwake();
      var size = K.SIZES[film.aspect], got, vo;
      return K.canMake(size[0], size[1]).then(function (able) {
        if (!able) throw new Error(K.NOT_ABLE);
        return getPictures(film, ctl.signal);
      }).then(function (g) {
        got = g; return ctl.signal.aborted ? { film: film, parts: [], note: '', paid: false } : getVoice();
      }).then(function (x) {
        vo = x; if (ctl.signal.aborted) { var ab = new Error('Stopped.'); ab.name = 'AbortError'; throw ab; } say('Making the video in this browser\u2026 keep this page open.');
        return K.makeVideo(vo.film, got.list, { film: F, muxer: deps.muxer, voice: vo.parts }, function (x) { q('progress').value = x; }, ctl.signal);
      }).then(function (v) {
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(v.blob); unsaved = true; show(url, v.hasSound, vo, v.poster); q('.rmk-fprog').hidden = true; // the video exists: there is nothing left to stop
        var missed = got.missed ? ' ' + got.missed + ' of ' + got.total + ' pictures could not be made for free' + (got.plan ? ' because picture making is not part of your Syok plan' : ' just now') + ', so those scenes use words only.' + (got.plan ? '' : ' Press Make it to try again.') : '';
        var done = 'Your video is ready (' + Math.round((Date.now() - t0) / 1000) + ' s to make).' + (vo.paid ? ' The voice used your paid plan; the rest was free.' : ' Only free plans were used.') + vo.note + missed;
        say(done);
        if (!deps.saveVideo || !deps.orders) return;
        return store({ frames: keepPictures(got.list) }).then(function (o) {
          if (!o) { say(done + ' It could not be saved to your storage, so please download it.'); bring(st); return; }
          say(done + ' Saving it to your Syok storage\u2026');
          var old = order.video;
          return deps.saveVideo(order.id, v.blob).then(function (vid) {
            return store({ video: vid }).then(function (ok) {
              if (!ok) { if (deps.dropVideo) Promise.resolve(deps.dropVideo(vid.fid)).catch(function () {}); say(done + ' It could not be saved to your storage, so please download it.'); bring(st); return; }
              if (old && old.fid !== vid.fid && deps.dropVideo) Promise.resolve(deps.dropVideo(old.fid)).catch(function () { /* the old copy stays; the new one is safe */ });
              unsaved = false; say(done + ' Saved under All tasks.');
            });
          }, function (e) { say(done + ' It could not be saved to your storage (' + msg(e) + '), so please download it.'); bring(st); });
        });
      }).catch(function (e) {
        say(e && e.name === 'AbortError' ? 'Stopped. Your words are still here.' : awake.left() ? 'The video stopped because this page was left while it was being made. Your words are still here: press Make the video again and stay on this page. (' + msg(e) + ')' : msg(e));
      }).then(function () { awake.end(); busy = null; lock(false); q('.rmk-fprog').hidden = true; });
    }
    function show(from, sound, vo, poster) {
      if (poster) q('.rmk-fvideo').poster = poster; else q('.rmk-fvideo').removeAttribute('poster'); // an iPhone shows an empty box until play is pressed
      q('.rmk-fvideo').src = from; q('.rmk-ftitle').textContent = film.title;
      q('.rmk-finfo').textContent = Math.round(vo.film.seconds) + ' s, ' + film.aspect + ', MP4' + (sound === false ? ', no sound (this browser cannot add music)' : sound ? (vo.parts.length ? ', with voice and music' : ', with music') : '');
      var a = q('.rmk-fdown'); a.href = from; a.setAttribute('download', fileName(film.title)); q('.rmk-flook2').value = film.look; step(3);
    }
    function wire(sel, ev, fn) { q(sel).addEventListener(ev, fn); }
    wire('.rmk-fwrite', 'click', write); wire('.rmk-fagain', 'click', write); wire('.rmk-fback', 'click', function () { step(1); say(''); });
    wire('.rmk-fmake', 'click', function () { takeEdits(); return make(); });
    wire('.rmk-fvoice', 'change', function () { q('.rmk-fvoice').setAttribute('data-picked', '1'); voiceNote(); });
    wire('.rmk-fstop', 'click', function () { if (busy) busy.abort(); });
    wire('.rmk-fwords', 'click', function () { rows(); step(2); say('Change the words, then press Make the video.'); });
    wire('.rmk-fredo', 'click', function () { film.look = q('.rmk-flook2').value; make(); });
    wire('.rmk-fdown', 'click', function () { unsaved = false; });
    wire('.rmk-fnew', 'click', function () { unsaved = false; film = null; order = null; last = null; deps.link.value = ''; q('.rmk-fchange').value = ''; step(1); say(''); deps.link.focus(); });
    deps.link.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); q('.rmk-fchange').focus(); } });

    return {
      /** Opens a film saved earlier, with its words and pictures. */
      open: function (o) {
        if (busy || writing) { say('Something is still being made. Please wait or press Stop first.'); return false; }
        try { film = F.readPlan(o.film, { seconds: o.film.seconds, aspect: o.film.aspect, look: o.film.look, saved: true }); } catch (e) { say(msg(e)); return false; }
        order = o; last = { link: o.link, o: {} }; q('.rmk-flen').value = String(film.seconds); q('.rmk-fshape').value = film.aspect; deps.link.value = o.link || '';
        (o.frames || []).forEach(function (f) { var at = f.atSeconds, s = film.pictures[at], pl = (film.places || [])[at - 100]; if (pl) pics['place|' + pl.draw] = f.src; if (s) pics[s.name + '|' + s.draw] = f.src; });
        rows(); source(null); loadVoices(); step(2); say('Opened. Change the words, then press Make the video.'); return true;
      },
      linkArrived: function () { if (!busy && !writing) { step(1); say('Your link is in the box. Say what should be different, then press Write my version.'); q('.rmk-fchange').focus(); } },
      busy: function () { return !!busy; },
      /** A finished video that is neither in the user's storage nor downloaded yet: it goes when the page goes. */
      unsaved: function () { return unsaved; }
    };
  }
  return { mount: mount, writePlan: writePlan, askFree: askFree, fileName: fileName };
});
