/* Syok Remake, the main screen in three steps: 1 link and change, 2 check the words, 3 your video.
   Everything here is free by design: the words come only from the user's FREE AI connections (X-Syok-Mode: free), the pictures only from
   the free picture makers (freeOnly), and the film is drawn on the user's own device. The one paid path is "Real footage": clips on the
   user's own Modal app, one press on a button with its price at a time, sent only by sendClip() below (rules in realfilm.js). */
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
  var SLOW = 'The free picture maker took too long.';
  function inTime(ask, ms, words) {
    var t, c = new AbortController();
    return Promise.race([ask(c.signal), new Promise(function (ok, bad) {
      t = setTimeout(function () { var e = new Error(words || 'The free AI took too long. Press Write my version to try again.'); e.status = 408; bad(e); c.abort(); }, ms);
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
      return inTime(function (signal) { return api('/v1/chat', { method: 'POST', signal: signal, headers: { 'X-Syok-Mode': 'free', 'X-Syok-Ceiling': 'free', 'X-Syok-Skills': 'off' }, body: JSON.stringify({ bare: true, privateChat: true, suits: 'general', maxTokens: ROOM, temperature: 0.3, messages: [{ role: 'system', content: c.system }, { role: 'user', content: c.user }] }) }); }, o.look2 || 25000)
        .then(function (r) { var now = film.readPlan(String((r && r.text) || ''), Object.assign({}, o, { last: false })); if (first.renamed && !now.renamed) now.renamed = first.renamed; return film.better(first, now) ? now : first; }).catch(function () { return first; });
    }
    return ask('', wait[0]).catch(function (e) {
      if (e && e.status && e.status !== 408) throw e; // the service said no: asking again would not help
      if (e && e.status) { if (slow) slow(); return ask('', wait[1], true); }
      return ask('\nYour last reply could not be used' + (/English/.test(String(e && e.message)) ? ': "english" and "draw" were not in English' : /direction/.test(String(e && e.message)) ? ': a direction for the maker stood in "say" or "big". Only the words in quotation marks are spoken' : '') + '. Do not ask anything. Send only the complete JSON object.', wait[1], true);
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
    var RF = deps.real || null, real = null, now = 0, clipUrl = '', bytes = {}, stopping = false; // real: { ids, shots }, the clips of this film; now: the clip on the screen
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
        '<p class="rmk-note">Free: with a YouTube link or your own clip, your free Google Gemini connection first watches the video to learn how it is built. Then your free AI connections write new words. The new video is drawn from scratch, with no people and no words or pictures from the original.</p>' +
      '</section>' +
      '<section class="rmk-fcard" data-step="2" aria-label="Step 2 of 3: check the words" hidden>' +
        '<p class="rmk-fhelp">Change anything you like. For each part, the first box is the big text and the second is the sentence at the bottom. The free AI can get facts wrong, so check them.</p><p class="rmk-fhelp rmk-fsrc" hidden></p><p class="rmk-fhelp rmk-fidea" hidden></p><p class="rmk-fhelp rmk-fcannot" hidden></p><div class="rmk-frows"></div>' +
        '<div class="rmk-fvoicebox"><label class="rmk-flabel" for="' + uid + 'v">Voice</label><select class="rmk-fvoice" id="' + uid + 'v"></select>' +
        '<input type="file" class="rmk-fsound" accept="audio/*" aria-label="Your sound file" hidden><p class="rmk-note rmk-fvnote"></p></div>' +
        '<fieldset class="rmk-fhow" hidden><legend>How should it look?</legend><div class="rmk-fcards">' +
          '<label class="rmk-fpick"><input type="radio" name="' + uid + 'h" value="drawn" checked><b>Drawn film</b><span>Free. Ready in about 1 to 2 minutes.</span></label>' +
          '<label class="rmk-fpick"><input type="radio" name="' + uid + 'h" value="real"><b>Real footage</b><span>Looks filmed. Uses your own Modal credit.</span><span class="rmk-fwhy" hidden></span></label></div>' +
          '<div class="rmk-fpay" hidden><dl><div><dt class="rmk-fp1"></dt><dd class="rmk-fp1c"></dd></div><div class="rmk-fpall"><dt class="rmk-fp2"></dt><dd class="rmk-fp2c"></dd></div></dl>' +
          '<p class="rmk-note">An estimate, not a bill. Animals, things and places only, no people.</p>' +
          '<label class="rmk-ftick"><input type="checkbox" class="rmk-foutside"> <span class="rmk-foutsidet"></span></label><label class="rmk-ftick"><input type="checkbox" class="rmk-fread"> I have read the price</label>' +
          '<p class="rmk-note rmk-fconn" role="status" hidden></p></div></fieldset>' +
        '<div class="rmk-frow"><button type="button" class="rmk-btn rmk-fback">Back</button><button type="button" class="rmk-btn rmk-fagain">Write again</button>' +
        '<button type="button" class="rmk-btn rmk-primary rmk-fmake">Make the video</button><button type="button" class="rmk-btn rmk-primary rmk-ftest" hidden>Make 1 test clip</button></div>' +
        '<p class="rmk-note">Pictures come from free picture makers, and the video is made in this browser. Keep this page open while it works.</p></section>' +
      '<section class="rmk-fcard" data-step="clip" aria-label="Step 3 of 3: your clips" hidden>' +
        '<div class="rmk-fout"><video class="rmk-fclip" controls playsinline></video><div><h2 class="rmk-fch"></h2><p class="rmk-fhelp rmk-fct"></p><p class="rmk-note rmk-fcn"></p><div class="rmk-frow rmk-fnums" role="group" aria-label="Your clips" hidden></div>' +
        '<div class="rmk-frow rmk-fcol"><button type="button" class="rmk-btn rmk-primary rmk-frest"></button><button type="button" class="rmk-btn rmk-primary rmk-fjoin"></button><button type="button" class="rmk-btn rmk-fcheck">Check again (free)</button>' +
        '<button type="button" class="rmk-btn rmk-fretry"></button><button type="button" class="rmk-btn rmk-fdrawn">Use the free drawn film</button></div></div></div></section>' +
      '<section class="rmk-fcard" data-step="3" aria-label="Step 3 of 3: your video" hidden>' +
        '<div class="rmk-fout"><video class="rmk-fvideo" controls playsinline></video><div><h2 class="rmk-ftitle"></h2><p class="rmk-note rmk-finfo"></p>' +
        '<div class="rmk-frow"><a class="rmk-btn rmk-primary rmk-fdown">Download MP4</a><button type="button" class="rmk-btn rmk-fwords">Change the words</button><button type="button" class="rmk-btn rmk-fnew">New video</button></div>' +
        '<div class="rmk-fmore"><label class="rmk-flabel" for="' + uid + 'l">Try another look</label><div class="rmk-frow"><select class="rmk-flook2" id="' + uid + 'l">' + opts(Object.keys(F.LOOKS).map(function (k) { return [k, F.LOOKS[k].label]; }), '') + '</select><button type="button" class="rmk-btn rmk-fredo">Make it</button></div></div></div></div></section>' +
      '<div class="rmk-fprog" hidden><progress max="1" value="0" aria-label="Making the video"></progress><button type="button" class="rmk-btn rmk-sm rmk-fstop">Stop</button></div>';
    var q = function (s) { return host.querySelector(s); }, st = deps.status;
    var lk = q('.rmk-flink'); lk.innerHTML = '<label class="rmk-flabel" for="' + esc(deps.link.id) + '">Post link</label>'; lk.insertAdjacentHTML('beforeend', '<div class="rmk-fref"><button type="button" class="rmk-btn rmk-fplus" aria-label="Add your own clip as the original" title="Add your own clip">+</button></div>' +
      '<input type="file" class="rmk-fclipin" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" aria-label="Your own clip" hidden>' +
      '<div class="rmk-fmine" hidden><span class="rmk-fmname"></span><button type="button" class="rmk-btn rmk-sm rmk-fmoff" aria-label="Remove your clip">Remove</button></div><p class="rmk-note rmk-fmnote" hidden></p>');
    q('.rmk-fref').appendChild(deps.link); var canClip = !!(deps.saveVideo && deps.orders && deps.orders.newId && deps.reader && deps.reader.watchClip); q('.rmk-fplus').hidden = !canClip;
    deps.link.placeholder = canClip ? 'Paste a link, or + your own clip' : 'Paste a post link (optional)';
    host.appendChild(st); st.hidden = false;

    function say(t) { st.textContent = t; }
    /** On a phone the message line and the next step are often off the screen: bring them there. Does nothing when they can be seen. */
    function bring(el) { if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }
    function step(n) {
      Array.prototype.forEach.call(host.querySelectorAll('[data-step]'), function (s) { s.hidden = s.getAttribute('data-step') !== String(n); });
      Array.prototype.forEach.call(host.querySelectorAll('.rmk-fsteps li'), function (li, i) { if (i === (n === 'clip' ? 3 : n) - 1) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); li.classList.toggle('rmk-fdone', i < (n === 'clip' ? 3 : n) - 1); });
      if (n !== 3) { try { q('.rmk-fvideo').pause(); } catch (e) { /* no video yet */ } }
      if (n !== 'clip') { try { q('.rmk-fclip').pause(); } catch (e) { /* no clip yet */ } }
      if (n === 2) drawHow();
      bring(q('.rmk-fsteps')); mark();
    }
    function lock(on) { Array.prototype.forEach.call(host.querySelectorAll('.rmk-fcard button, .rmk-fcard select, .rmk-fcard textarea, .rmk-fcard input'), function (b) { b.disabled = on; }); deps.link.disabled = on; if (!on && RF) drawHow(); }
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
      if (wantVoice && a.some(function (x) { return x[0] === wantVoice; })) { was = wantVoice; wantVoice = ''; sel.setAttribute('data-picked', '1'); }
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
    function getVoice(film) {
      var v = VO ? q('.rmk-fvoice').value : 'none', id = v.split(':')[0], plain = { film: film, parts: [], note: '', paid: false };
      if (id === 'none' || !id) return Promise.resolve(plain);
      return K.canSound().then(function (can) {
        if (can) return speak(film, v, id, plain);
        plain.note = ' No voice: this browser cannot add sound to a video. Update this phone or browser, or use Chrome or Edge on a computer.'; return plain;
      });
    }
    function speak(film, v, id, plain) {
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
      order = deps.orders.makeFilm(Object.assign({ id: order ? order.id : nextId, createdAt: order && order.createdAt, link: last && last.link, film: real ? Object.assign({}, film, { real: real }) : film, frames: order ? order.frames : [], video: order && order.video }, extra || {}), Date.now(), Math.random());
      var o = order; if (!o) return Promise.resolve(null);
      saving++; tail = tail.then(function () { return deps.saveOrder(o); }).catch(function () { return null; }).then(function (x) { saving--; if (o === order) filmKept = !!x; return x; }); mark(); // one after another: two saves of one film at once could remove each other's file
      return tail;
    }
    // ---------- what is open, kept in the user's own storage: nothing is lost by a reload ----------
    var tail = Promise.resolve(), armed = false, timer = 0, wantVoice = '', lastOpen = '', noted = '', notes = Promise.resolve(), saving = 0, filmKept = false; // noted: what the storage has confirmed
    function shown() { var el = host.querySelector('[data-step]:not([hidden])'); return el ? el.getAttribute('data-step') : '1'; }
    function nowOpen() {
      var w = { v: 1, id: film && order ? order.id : '', step: shown(), link: deps.link.value.trim().slice(0, 2000), change: q('.rmk-fchange').value.slice(0, 4000), len: q('.rmk-flen').value, shape: q('.rmk-fshape').value, look: q('.rmk-flook').value, lang: q('.rmk-flang').value,
        how: chosen() ? 'real' : 'drawn', voice: VO && q('.rmk-fvoice').value !== 'file' ? q('.rmk-fvoice').value : '', making: !!busy && !real, words: null, clip: mine && mine.fid ? { id: mine.id, fid: mine.fid, name: mine.name, used: mine.used } : null };
      if (film) w.words = film.scenes.map(function (s, i) { function v(k, n) { var el = host.querySelector('.rmk-frows [data-i="' + i + '"][data-k="' + k + '"]' + (n == null ? '' : '[data-n="' + n + '"]')); return el ? el.value.slice(0, 200) : ''; } return { big: v('big'), say: v('say'), items: (s.items || []).map(function (x, n) { return v('item', n); }) }; });
      return w;
    }
    /** Something changed: write it down a moment later, or at once when the page goes. */
    function mark() { if (!armed || !deps.saveOpen) return; clearTimeout(timer); timer = setTimeout(function () { flush(false); }, deps.pause || 1200); }
    function flush(leaving) {
      if (!armed || !deps.saveOpen) return; clearTimeout(timer); timer = 0;
      var w = nowOpen(), s = JSON.stringify(w); if (s === lastOpen) return; lastOpen = s; w.at = Date.now();
      function put() { return Promise.resolve(deps.saveOpen(w, leaving)).then(function (ok) { if (ok) noted = s; else if (lastOpen === s) lastOpen = ''; }, function () { if (lastOpen === s) lastOpen = ''; }); }
      if (leaving) put(); else notes = notes.then(put); // one after another, so a late answer never puts an older note on top; when the page goes there is no time to wait
    }
    function arm() { armed = true; }
    /** Puts everything back as it was. got: { open, order } from the storage. */
    function restore(got) {
      if (armed || busy || writing || film) { arm(); return false; } // the user has already started something here
      var w = got && got.open, o = got && got.order; arm(); if (!w) return false;
      var c = w.clip; if (canClip && !mine && c && /^[rob][a-f0-9]{32}$/.test(c.fid || '') && /^r[a-z0-9]{6,20}$/.test(c.id || '')) { mine = { id: c.id, fid: c.fid, name: String(c.name || 'clip').slice(0, 80), used: c.used === true, going: null }; drawMine(); }
      function put(sel, v) { var el = q(sel); if (typeof v === 'string' && Array.prototype.some.call(el.options, function (x) { return x.value === v; })) el.value = v; }
      if (o && o.film && !(w.step === '3' && o.video && !(Date.now() - w.at < 36e5))) { // a finished video from earlier stays under All tasks
        wantVoice = String(w.voice || ''); if (!api.open(o, true)) return false;
        last.o = { change: String(w.change || ''), language: String(w.lang || '') };
        put('.rmk-flook', w.look); put('.rmk-flang', w.lang); q('.rmk-fchange').value = String(w.change || '').slice(0, 4000); deps.link.value = String(w.link || o.link || '').slice(0, 2000);
        if (w.at >= o.updatedAt && Array.isArray(w.words) && w.words.length === film.scenes.length) { w.words.forEach(function (x, i) { var s = film.scenes[i]; ['big', 'say'].forEach(function (k) { if (x && typeof x[k] === 'string') s[k] = x[k].slice(0, k === 'big' ? 60 : 140); }); (s.items || []).forEach(function (it, n) { if (x && x.items && typeof x.items[n] === 'string') s.items[n] = x.items[n].slice(0, 40); }); }); rows(); }
        if (w.how === 'real' || w.how === 'drawn') pickHow(w.how);
        if (w.step === '1') step(1);
        else if (w.step === '3' && o.video) { show(o.video.url, undefined, { film: Object.assign({}, film, { footage: !!(real && real.made) }), parts: [] }, (o.frames[0] || {}).src);
          deps.fetch(o.video.url).then(function (r) { if (!r.ok) throw new Error('gone'); return r.blob(); }).then(function (b) { if (order === o && shown() === '3') { url = URL.createObjectURL(b); q('.rmk-fdown').href = url; } }).catch(function () { /* the button opens the saved video itself */ });
        }
        else if (w.step === '2') step(2);
        if (!busy) say((w.making && w.step === '2' ? 'The page was closed while the video was being made. Everything else is still here: press Make the video to start again.' : 'Opened where you left off.') + (w.step === '1' || shown() === 'clip' ? '' : ' For a new one, press ' + (w.step === '3' ? 'New video' : 'Back') + '.'));
        if (busy == null && real && real.shots[now].state === 'sent') checkClip();
        return true;
      }
      if (!(w.step === '3' && o) && (w.link || w.change || mine)) { // before the words, or the film itself could not be saved
        put('.rmk-flen', w.len); put('.rmk-fshape', w.shape); put('.rmk-flook', w.look); put('.rmk-flang', w.lang); q('.rmk-fchange').value = String(w.change || '').slice(0, 4000); deps.link.value = String(w.link || '').slice(0, 2000); say('Opened where you left off.'); return true;
      }
      return false;
    }

    // ---------- the user's own clip as the original: kept in their own storage, watched by their own Google Gemini ----------
    var mine = null, nextId = ''; // mine: { id (of the film it will belong to), fid, name, used, going (a promise while it is being saved) }
    var FREE_NOTE = 'Kept in your own Syok storage. When you press Write my version, your own Google Gemini watches it to learn only how it is built, and the copy at Google is deleted right after. On Google\u2019s free plan Google may use what it sees to improve its products, so nothing private. With a link as well, your clip is the one that is followed.';
    function drawMine() { q('.rmk-fmine').hidden = q('.rmk-fmnote').hidden = !mine; if (!mine) return; q('.rmk-fmname').textContent = 'Your clip: ' + mine.name + (mine.going ? ' (saving\u2026)' : ''); q('.rmk-fmnote').textContent = FREE_NOTE; }
    function takeClip(file) {
      if (!file || busy || writing) return Promise.resolve();
      var name = String(file.name || 'clip').slice(0, 80);
      if (!/^video\//.test(file.type) && !/\.(mp4|mov|m4v|webm)$/i.test(file.name || '')) { say('That is not a video. Choose an MP4, MOV or WebM clip.'); return Promise.resolve(); }
      if (file.size > 90 * 1024 * 1024) { say('That clip is over 90 MB. Use a shorter or smaller copy.'); return Promise.resolve(); }
      if (!/^video\/(mp4|webm|quicktime)$/.test(file.type)) { // the storage and Google know these three; an .m4v is an MP4
        var kind = (/\.(mp4|mov|m4v|webm)$/i.exec(file.name || '') || [])[1]; if (!kind) { say('This kind of video cannot be read. Save it as an MP4 and add it again.'); return Promise.resolve(); }
        file = new Blob([file], { type: /mov/i.test(kind) ? 'video/quicktime' : /webm/i.test(kind) ? 'video/webm' : 'video/mp4' });
      }
      dropMine(); var m = mine = { id: deps.orders.newId(Date.now(), Math.random()), fid: '', name: name, used: false, going: null };
      say('Saving your clip to your Syok storage\u2026');
      m.going = deps.saveVideo(m.id, file).then(function (v) {
        m.going = null; m.fid = v.fid; if (mine !== m) { forget(v.fid); return; } // removed while it was on its way
        arm(); mark(); drawMine(); if (!writing) say('Your clip is ready. Say what should be different, then press Write my version.');
      }, function (e) { m.going = null; if (mine !== m) return; mine = null; drawMine(); say('Your clip could not be saved: ' + msg(e)); });
      drawMine(); return m.going;
    }
    function forget(fid) { if (fid && deps.dropVideo) Promise.resolve(deps.dropVideo(fid)).catch(function () { /* stays in the storage */ }); }
    /** Taken off the screen. A clip no film was written from is deleted; one with a film stays with that film. */
    function dropMine() { var m = mine; mine = null; if (m && !m.used) forget(m.fid); drawMine(); }
    function watchMine() {
      var m = mine, key = 'clip:' + m.fid; if (watched[key]) return Promise.resolve(watched[key]);
      return inTime(function () { return deps.reader.watchClip(m.fid, deps.api); }, 240000).then(function (w) { if (w.ok) watched[key] = w; return w; }, function () { return { ok: false, error: 'Google Gemini did not finish watching in time.' }; });
    }
    /** The prompt enhancer: a free AI fills in what a short wish leaves open. Never stops the work; without an answer the wish goes on as it is. */
    function clearer(o) {
      var p = F.enhancePrompt && F.enhancePrompt(o); if (!p) return Promise.resolve();
      return freeChat({ maxTokens: 1800, temperature: 0.4, messages: [{ role: 'system', content: p.system }, { role: 'user', content: p.user }] }, 25000).then(function (t) { o.brief = F.readBrief(t); }, function () { /* the user's own words are enough */ });
    }
    /** How the original is built. One video is watched once: Write again uses the same notes. Never stops the work. */
    function watch(link) {
      if (watched[link]) return Promise.resolve(watched[link]);
      return inTime(function () { return deps.reader.watchYouTube(link, deps.api); }, 70000).then(function (w) { if (w.ok) watched[link] = w; return w; }, function () { return { ok: false, error: 'Google Gemini did not finish watching in time.' }; });
    }
    /** Step 2 says what was followed, so it can be compared with the original. */
    function source(o) {
      var idea = q('.rmk-fidea'); idea.hidden = !(o && o.brief); idea.textContent = o && o.brief ? 'Your idea, made clearer for the writer: ' + o.brief : '';
      var no = q('.rmk-fcannot'), t = [];
      if (F.wantsPerson && F.wantsPerson(q('.rmk-fchange').value)) t.push('Remake never copies a person or a voice from another video, so a drawn character speaks here. To be the presenter yourself, open My avatar in the menu.');
      if (film && film.renamed) t.push('Real people do not say invented things here, so a name was changed: ' + film.renamed + '.');
      no.hidden = !t.length; no.textContent = t.join(' ');
      var n = o && film && film.follows ? o.notes : null, el = q('.rmk-fsrc'); el.hidden = !n;
      el.textContent = n ? 'Built like the original (' + (n.format ? n.format + ', ' : '') + n.scenes.length + ' parts in ' + Math.round(n.seconds) + ' s): yours has ' + film.scenes.length + ' parts in ' + film.seconds + ' s, in the same order and with a similar rhythm.' + (film.scenes.length < n.scenes.length ? ' Some parts were joined or left out to fit.' : '') : '';
    }

    function write() {
      var link = deps.link.value.trim(), change = q('.rmk-fchange').value.trim(), my = ++seq;
      if (!link && !mine && change.length < 8) { say('Paste a link, or describe the video you want in the box.'); q('.rmk-fchange').focus({ preventScroll: true }); bring(st); return Promise.resolve(); }
      var o = { change: change, seconds: +q('.rmk-flen').value || 30, aspect: q('.rmk-fshape').value, look: q('.rmk-flook').value, language: q('.rmk-flang').value };
      var plan = link && deps.reader ? deps.reader.readPlan(link, {}) : null, tube = !!plan && plan.ok && plan.platform === 'youtube', own = mine;
      arm(); lock(true); writing = true; say(own ? (own.going ? 'Saving your clip first\u2026' : 'Your own Google Gemini is watching your clip (usually under a minute)\u2026') : tube ? 'Your free Google Gemini is watching the original (usually under a minute)\u2026' : link ? 'Reading the link (free)\u2026' : 'Writing your version (free)\u2026'); bring(st);
      return askFree(deps.api).then(function () { return own && own.going; }).then(function () {
        if (own && mine !== own) throw new Error('Your clip could not be saved. Add it again, or write without it.');
        if (own) say('Your own Google Gemini is watching your clip (usually under a minute)\u2026');
        return Promise.all([link && deps.reader ? deps.reader.readYouTube(link, deps.api) : { ok: false }, own ? watchMine() : tube ? watch(plan.canonicalUrl) : { ok: false, error: '' }]);
      }).then(function (both) {
        var r = both[0], w = both[1];
        if (my !== seq) return;
        if (w.ok) {
          if (!+q('.rmk-flen').value) o.seconds = F.lengthLike(w.notes.seconds);
          o.notes = w.notes; o.build = F.follow(w.notes, o.seconds);
          if (!o.build) w = { ok: false, error: '' }; // nothing to follow in it
        }
        if (own && !w.ok) {
          if (change.length < 8 && !r.ok) { say('Your clip could not be watched. ' + (w.error ? w.error + ' ' : '') + 'Describe the video in the box, then press Write my version. Nothing was charged.'); lock(false); q('.rmk-fchange').focus(); return; }
          o.note = 'Your clip could not be watched, so this uses only your description. ' + (w.error ? w.error + ' ' : '');
        } else if (link && !r.ok && !w.ok) {
          // Only YouTube titles can be read for free. Any other link still works from the user's own words.
          if (change.length < 8) { say((plan && plan.platform === 'youtube' ? r.error + ' ' : 'This link cannot be read for free. ') + 'Describe the video in the box, then press Write my version. Nothing was charged.'); lock(false); q('.rmk-fchange').focus(); return; }
          o.note = 'The link itself could not be read, so this uses only your description. ';
        }
        if (!+q('.rmk-flen').value && F.scriptSeconds) o.seconds = F.scriptSeconds(change) || o.seconds;
        if (r.ok) o.title = r.title;
        if (!own && tube && r.ok && !w.ok) o.note = 'How the video is built could not be read, so this follows only its title. ' + (w.error ? w.error + ' ' : '');
        last = { link: plan && plan.canonicalUrl && /^https:/.test(plan.canonicalUrl) ? plan.canonicalUrl : '', o: o };
        say((w.ok ? 'Watched it: ' + (w.notes.format || 'done') + '. ' : r.ok ? 'Found: \u201C' + r.title + '\u201D. ' : o.note || '') + 'Writing your version (free, usually under a minute)\u2026');
        return clearer(o).then(function () { return my === seq ? writePlan(deps.api, F, o, function () { if (my === seq) say('The free AI is slow right now. Trying once more\u2026'); }) : null; }).then(function (f) {
          if (my !== seq || !f) return;
          film = f; order = null; real = null; bytes = {}; now = 0; rows(); source(o); loadVoices(); step(2); lock(false); say((o.note || '') + 'Your words are ready. Check them, then press Make the video.');
          if (own) { if (!own.used) nextId = own.id; own.used = true; } // the first film written from a clip owns it: deleting that film deletes the clip
          var first = own && nextId, kept = store(); nextId = ''; if (own) flush();
          return kept.then(function (x) { if (first && !x) own.used = false; return x; }); // no film was saved: the clip is still free to be removed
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
            return (saved ? Promise.resolve(saved) : inTime(function (signal) { return deps.api('/v1/media', { method: 'POST', signal: signal, body: JSON.stringify({ kind: 'image', freeOnly: true, raw: true, aspect: '1:1', maker: job.place ? 'builtin' : undefined, prompt: job.place ? F.placePrompt(spec, other) : F.picturePrompt(spec, other) }) }); }, 90000, SLOW).then(function (r) { return toBlob(String((r && r.url) || ''), deps.fetch); }, function (e) { e.no = refused(e); return new Promise(function (ok, bad) { setTimeout(function () { e.busy = !e.no; bad(e); }, tries > 0 && !e.no ? deps.pause || 2500 : 0); }); }))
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
      if (real && real.made) { order = null; real = null; bytes = {}; now = 0; } // the filmed version was paid for: it stays under All tasks, and this becomes a film of its own
      var ctl = new AbortController(), t0 = Date.now(); busy = ctl;
      lock(true); q('.rmk-fprog').hidden = false; q('progress').value = 0; bring(st);
      var awake = stayAwake();
      var size = K.SIZES[film.aspect], got, vo;
      return K.canMake(size[0], size[1]).then(function (able) {
        if (!able) throw new Error(K.NOT_ABLE);
        return getPictures(film, ctl.signal);
      }).then(function (g) {
        got = g; if (!ctl.signal.aborted && deps.saveOpen) store({ frames: keepPictures(got.list) }); // the pictures are kept as soon as they exist
        return ctl.signal.aborted ? { film: film, parts: [], note: '', paid: false } : getVoice(film);
      }).then(function (x) {
        vo = x; if (ctl.signal.aborted) { var ab = new Error('Stopped.'); ab.name = 'AbortError'; throw ab; } say('Making the video in this browser\u2026 keep this page open.');
        return K.makeVideo(vo.film, got.list, { film: F, muxer: deps.muxer, voice: vo.parts }, function (x) { q('progress').value = x; }, ctl.signal);
      }).then(function (v) {
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(v.blob); unsaved = true; show(url, v.hasSound, vo, v.poster); q('.rmk-fprog').hidden = true; // the video exists: there is nothing left to stop
        var missed = got.missed ? ' ' + got.missed + ' of ' + got.total + ' pictures could not be made for free' + (got.plan ? ' because picture making is not part of your Syok plan' : ' just now') + ', so those scenes use words only.' + (got.plan ? '' : ' Press Make it to try again.') : '';
        var done = 'Your video is ready (' + Math.round((Date.now() - t0) / 1000) + ' s to make).' + (vo.paid ? ' The voice used your paid plan; the rest was free.' : ' Only free plans were used.') + vo.note + missed;
        return keepVideo(v.blob, done, keepPictures(got.list));
      }).catch(function (e) {
        say(e && e.name === 'AbortError' ? 'Stopped. Your words are still here.' : awake.left() ? 'The video stopped because this page was left while it was being made. Your words are still here: press Make the video again and stay on this page. (' + msg(e) + ')' : msg(e));
      }).then(function () { awake.end(); busy = null; lock(false); q('.rmk-fprog').hidden = true; });
    }
    /** The finished video goes into the user's own storage; when that fails it says to download it. */
    function keepVideo(blob, done, frames) {
      say(done);
      if (!deps.saveVideo || !deps.orders) return;
      return store(frames ? { frames: frames } : {}).then(function (o) {
        if (!o) { say(done + ' It could not be saved to your storage, so please download it.'); bring(st); return; }
        say(done + ' Saving it to your Syok storage\u2026');
        var old = order.video;
        return deps.saveVideo(order.id, blob).then(function (vid) {
          return store({ video: vid }).then(function (ok) {
            if (!ok) { if (deps.dropVideo) Promise.resolve(deps.dropVideo(vid.fid)).catch(function () {}); say(done + ' It could not be saved to your storage, so please download it.'); bring(st); return; }
            if (old && old.fid !== vid.fid && deps.dropVideo) Promise.resolve(deps.dropVideo(old.fid)).catch(function () { /* the old copy stays; the new one is safe */ });
            unsaved = false; say(done + ' Saved under All tasks.');
          });
        }, function (e) { say(done + ' It could not be saved to your storage (' + msg(e) + '), so please download it.'); bring(st); });
      });
    }
    function show(from, sound, vo, poster) {
      q('.rmk-fmore').hidden = !!vo.film.footage;
      if (poster) q('.rmk-fvideo').poster = poster; else q('.rmk-fvideo').removeAttribute('poster'); // an iPhone shows an empty box until play is pressed
      q('.rmk-fvideo').src = from; q('.rmk-ftitle').textContent = film.title;
      q('.rmk-finfo').textContent = Math.round(vo.film.seconds) + ' s, ' + film.aspect + ', MP4' + (sound === false ? ', no sound (this browser cannot add music)' : sound ? (vo.parts.length ? ', with voice and music' : ', with music') : '');
      var a = q('.rmk-fdown'); a.href = from; a.setAttribute('download', fileName(film.title)); q('.rmk-flook2').value = film.look; step(3);
    }
    // ---------- real footage: clips on the user's own Modal app ----------
    var conn = null; // what the free check said: { ok, why, text }
    function chosen() { var r = host.querySelector('.rmk-fhow input[value="real"]'); return !!(RF && !q('.rmk-fhow').hidden && r.checked && !r.disabled); }
    function pickHow(v) { host.querySelector('.rmk-fhow input[value="' + v + '"]').checked = true; drawHow(); }
    function ready() { return real ? real.shots.filter(function (s) { return s.state === 'done'; }).length : 0; }
    function waiting() { return real ? real.shots.filter(function (s) { return s.state === 'wait'; }).length : 0; }
    function drawHow() {
      if (!RF || !film) return;
      var no = RF.why(film), r = host.querySelector('.rmk-fhow input[value="real"]'); q('.rmk-fhow').hidden = false; r.disabled = !!no; if (no && r.checked) host.querySelector('.rmk-fhow input[value="drawn"]').checked = true;
      q('.rmk-fwhy').hidden = !no; q('.rmk-fwhy').textContent = no;
      var on = chosen(), n = on ? (real ? real.ids : RF.pick(film)).length : 0, have = !!real && real.shots.some(function (s) { return s.state !== 'wait'; });
      Array.prototype.forEach.call(host.querySelectorAll('.rmk-fpick'), function (l) { l.classList.toggle('rmk-fon', l.querySelector('input').checked); });
      q('.rmk-fpay').hidden = !on; q('.rmk-fmake').hidden = on; q('.rmk-ftest').hidden = !on; q('.rmk-fagain').hidden = on; q('.rmk-ftest').textContent = have ? 'Go to my clips' : 'Make 1 test clip';
      if (!on) return;
      q('.rmk-fp1').textContent = 'First, 1 test clip (' + RF.SECONDS + ' seconds)'; q('.rmk-fp1c').textContent = RF.price(1); q('.rmk-fpall').hidden = n < 2;
      q('.rmk-fp2').textContent = 'Whole film: ' + n + ' clips, ' + n * RF.SECONDS + ' seconds'; q('.rmk-fp2c').textContent = RF.price(n); q('.rmk-foutsidet').textContent = RF.TICK;
      if (!conn) connection();
    }
    /** Free: asks only the router whether MiniMax H3 is offered here and connected. */
    function connection() {
      var box = q('.rmk-fconn');
      return RF.ready(deps.api).then(function (c) {
        conn = c.why === 'other' ? null : c; box.hidden = c.ok; box.textContent = c.ok ? '' : c.text + ' ';
        if (c.why === 'key') { var a = host.ownerDocument.createElement('a'); a.href = '/app/?page=providers'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open Providers (new tab)'; box.appendChild(a); conn = null; }
        if (c.ok) RF.filesThere(deps.api).then(function (there) { if (there === false && chosen()) { box.hidden = false; box.textContent = RF.FIRST; } });
        return c;
      });
    }
    function freeChat(body, ms) {
      return inTime(function (signal) { return deps.api('/v1/chat', { method: 'POST', signal: signal, headers: { 'X-Syok-Mode': 'free', 'X-Syok-Ceiling': 'free', 'X-Syok-Skills': 'off' }, body: JSON.stringify(Object.assign({ bare: true, privateChat: true, suits: 'general' }, body)) }); }, ms).then(function (r) { return String((r && r.text) || ''); });
    }
    function askPlan(p, n) {
      var usable = null; // complete, only not as good as asked: better than nothing when the free AI does not answer again
      function ask(extra, left) {
        return freeChat({ maxTokens: ROOM, temperature: 0.5, messages: [{ role: 'system', content: p.system + extra }, { role: 'user', content: p.user }] }, left ? 60000 : 100000).then(function (t) { return RF.readPlan(t, n, p.about); }).catch(function (e) {
          if (e && e.shots) usable = e.shots;
          if (!left || (e && e.status && e.status !== 408)) { if (usable) return usable; throw e; } return ask('\nYour last reply could not be used: ' + msg(e) + ' Send only the complete JSON object, in English, without any person.', left - 1);
        });
      }
      return ask('', 2);
    }
    /** "Try this clip again" gets new words first, or the same fault would be paid for twice. The old words stay when no new ones come. */
    function planAgain(i) {
      say(name(i) + ': planning it in another way (free)\u2026'); var f = film, s = real.shots[i];
      return askPlan(RF.againPrompt(film, real, i), 1).then(function (x) { if (film === f && real && real.shots[i] === s) { s.photo = x[0].photo; s.action = x[0].action; } }, function () { /* the old words stay */ });
    }
    /** What each clip shows, written once by a free AI, before anything is paid. */
    function planClips() {
      if (real) return Promise.resolve();
      var ids = RF.pick(film), p = RF.planPrompt(film, ids, (last && last.o) || {}), f = film;
      return askPlan(p, ids.length).then(function (shots) { if (film === f) real = { ids: ids, shots: shots.map(function (s) { return { photo: s.photo, action: s.action, state: 'wait', job: '', url: '', note: '' }; }) }; });
    }
    /** A free start picture without people or lettering: up to four tries. */
    function startPicture(shot) {
      var tall = film.aspect !== '16:9';
      function one(left, bad) {
        if (stopping) return Promise.reject(Object.assign(new Error('Stopped.'), { name: 'AbortError' }));
        if (!left) return Promise.reject(new Error(bad || 'The free picture makers did not answer. Nothing was sent to Modal.'));
        return inTime(function (signal) { return deps.api('/v1/media', { method: 'POST', signal: signal, body: JSON.stringify({ kind: 'image', freeOnly: true, raw: true, aspect: film.aspect, maker: 'builtin', prompt: RF.photoPrompt(shot, tall) }) }); }, 60000, SLOW).then(function (r) { return toBlob(String((r && r.url) || ''), deps.fetch); }).then(function (src) { return RF.crop(src, tall, host.ownerDocument); }).then(function (pic) {
          function look(tries) { return freeChat({ maxTokens: 1500, temperature: 0, messages: [{ role: 'system', content: RF.LOOK_AT.system }, { role: 'user', content: RF.LOOK_AT.user }], image: pic, images: [pic] }, 45000).then(RF.readLook, function () { return 'unknown'; }).then(function (x) { return x === 'unknown' && tries > 1 && !stopping ? look(tries - 1) : x; }); }
          return look(3).then(function (seen) {
            if (!seen) return pic;
            if (seen === 'unknown') throw new Error('The free check for people in the start picture did not answer, so nothing was sent to Modal. Try again in a minute.');
            return one(left - 1, seen === 'people' ? 'The start pictures kept showing a person, and real footage is for animals, things and places. Nothing was sent to Modal. Change the words and try again.' : 'The start pictures kept showing lettering. Nothing was sent to Modal. Press the button again to try once more.');
          });
        }, function (e) { return new Promise(function (ok) { setTimeout(ok, deps.pause || 2500); }).then(function () { return one(left - 1, bad || 'The start picture could not be made (' + msg(e) + '). Nothing was sent to Modal.'); }); });
      }
      return one(4, '');
    }
    function keepClips() { return store().then(function (o) { return !!o; }, function () { return false; }); }
    function name(i) { return i ? 'Clip ' + (i + 1) : 'Your test clip'; }
    function tellClip(i) { return function (t) { say(name(i) + ': ' + t + '\u2026 this can take a few minutes. Keep this page open; if it closes, open this film again from All tasks.'); }; }
    /** The only place that spends. Called from a press on "Make 1 test clip", "Make the other ..." or "Try this clip again". */
    function sendClip(i, press) {
      var shot = real.shots[i]; now = i; say(name(i) + ': making its start picture (free)\u2026');
      return startPicture(shot).then(function (pic) {
        if (stopping) throw Object.assign(new Error('Stopped.'), { name: 'AbortError' });
        say(name(i) + ': sending it to your Modal (' + RF.price(1) + ')\u2026'); delete bytes[i];
        return RF.send(shot, pic, { sleep: deps.sleep, paid: press === true, outside: q('.rmk-foutside').checked, api: deps.api, keep: keepClips });
      }).then(function () { return shot.state === 'sent' ? RF.follow(shot, { api: deps.api, keep: keepClips, tell: tellClip(i), sleep: deps.sleep }) : shot; });
    }
    /** One clip after another, never two at once; the first one that is not ready ends the row. */
    function sendRow(list) {
      return list.reduce(function (p, i) { return p.then(function (go) { return !go || stopping ? false : sendClip(i, true).then(function (s) { return s.state === 'done'; }); }); }, Promise.resolve(true));
    }
    function working(job) {
      busy = { abort: function () { stopping = true; say('Stopping: no other clip will be sent. A clip that was already sent is paid, so it is still finished and kept.'); q('.rmk-fstop').disabled = true; } };
      stopping = false; lock(true); q('.rmk-fprog').hidden = false; q('.rmk-fstop').disabled = false; q('progress').removeAttribute('value'); bring(st); var awake = stayAwake(), end = '';
      return Promise.resolve().then(job).then(function (t) { end = t || ''; }, function (e) { end = e && e.name === 'AbortError' ? 'Stopped. Nothing more was sent.' : msg(e); }).then(function () {
        awake.end(); busy = null; lock(false); q('.rmk-fprog').hidden = true; if (real && real.shots.some(function (s) { return s.state !== 'wait'; }) && host.querySelector('[data-step="3"]').hidden) showClips(); else if (host.querySelector('[data-step="3"]').hidden) step(2); if (end) say(end); bring(st);
      });
    }
    function ticked() {
      if (q('.rmk-foutside').checked && q('.rmk-fread').checked) return true;
      if (q('[data-step="2"]').hidden) step(2); say('Tick both boxes first: where you are, and that you have read the price. Nothing was sent.'); q(q('.rmk-foutside').checked ? '.rmk-fread' : '.rmk-foutside').focus(); return false;
    }
    /** Everything that can be checked for free is checked before the first cent. */
    function pay(list, again) {
      if (busy || !film || !RF) return Promise.resolve();
      if (!ticked()) return Promise.resolve();
      return working(function () {
        say('Checking your Modal connection (free)\u2026');
        if (RF.why(film)) throw new Error(RF.why(film));
        return connection().then(function (c) {
          if (!c.ok) throw new Error(c.text + ' Nothing was sent.');
          if (!deps.orders || !deps.saveOrder) throw new Error('Real footage keeps its clips in your Syok storage, which is not connected. Nothing was sent.');
          return K.canMake.apply(K, K.SIZES[film.aspect]);
        }).then(function (able) { if (!able) throw new Error(K.NOT_ABLE); return askFree(deps.api); }).then(function (a) {
          if (!a.pictures) throw new Error('Picture making is not part of your Syok plan, and every clip starts from a picture. Nothing was sent.');
          if (!real) say('Planning the clips (free)\u2026'); return planClips();
        }).then(function () { return again ? planAgain(list()[0]) : null; }).then(function () { return sendRow(list()); }).then(function () {
          var s = real.shots[now]; if (s.state !== 'done' || s.note) return s.note || 'Stopped. Nothing more was sent.';
          if (ready() === real.shots.length && real.shots.length > 1) return join();
          return stopping ? 'Stopped. ' + ready() + ' of ' + real.shots.length + ' clips are ready.' : real.shots.length > 1 ? 'Your clip is ready. Watch it before you decide about the rest.' : 'Your clip is ready.';
        });
      });
    }
    function clipBytes(i) {
      var s = real.shots[i]; if (bytes[i]) return Promise.resolve(bytes[i]);
      function get() { return deps.fetch(s.url, { credentials: 'omit', referrerPolicy: 'no-referrer' }).then(function (r) { if (!r.ok) throw new Error('This clip could not be opened.'); return r.blob(); }); }
      // Clips stay three days in the storage. When one is gone, Modal is asked for it again: that is free.
      return get().catch(function (e) { if (!s.job) throw e; return RF.follow(s, { api: deps.api, keep: keepClips, sleep: deps.sleep }).then(function () { if (s.state !== 'done') throw new Error(s.note || msg(e)); return get(); }); }).then(function (b) { bytes[i] = b; return b; });
    }
    function showClips() {
      if (real.shots[now].state === 'wait') { var got = real.shots.map(function (x) { return x.state === 'done'; }).lastIndexOf(true); now = got >= 0 ? got : real.shots.findIndex(function (x) { return x.state !== 'wait'; }); }
      var n = real.shots.length, s = real.shots[now], have = ready(), left = waiting(), v = q('.rmk-fclip'), mine = now;
      step('clip'); if (clipUrl) { URL.revokeObjectURL(clipUrl); clipUrl = ''; } v.removeAttribute('src'); v.hidden = s.state !== 'done';
      q('.rmk-fch').textContent = s.state !== 'done' ? name(now) + (s.state === 'sent' ? ' is still being made' : s.state === 'unsure' ? ' may have started' : ' did not come out') : have === 1 ? 'Your test clip is ready' : have + ' of ' + n + ' clips are ready';
      q('.rmk-fct').textContent = !left ? '' : s.state === 'done' ? 'Like it? The other ' + (left === 1 ? 'clip is made next.' : left + ' clips are made one after another. You can stop after any clip.') : '';
      q('.rmk-fcn').textContent = s.note;
      function b(sel, on, t) { q(sel).hidden = !on; if (t) q(sel).textContent = t; }
      b('.rmk-frest', left > 0 && have > 0 && s.state !== 'sent', 'Make the other ' + left + ' (' + RF.price(left) + ')'); b('.rmk-fjoin', have > 1 || (have === 1 && n === 1), (have < n ? 'Make the film from these ' + have : 'Make the film') + ' (free)');
      q('.rmk-fjoin').classList.toggle('rmk-primary', !left); b('.rmk-fcheck', s.state === 'sent'); b('.rmk-fretry', s.state !== 'sent' && s.state !== 'wait', 'Try this clip again (' + RF.price(1) + ')');
      var made = real.shots.map(function (x, i) { return i; }).filter(function (i) { return real.shots[i].state !== 'wait'; }), nums = q('.rmk-fnums'); nums.hidden = made.length < 2;
      nums.innerHTML = made.map(function (i) { return '<button type="button" class="rmk-btn rmk-sm" data-clip="' + i + '" aria-pressed="' + (i === now) + '" aria-label="Show clip ' + (i + 1) + '">' + (i + 1) + '</button>'; }).join('');
      if (s.state === 'done') clipBytes(now).then(function (x) { if (mine !== now || !real || real.shots[mine] !== s) return; clipUrl = URL.createObjectURL(x); v.src = clipUrl; }, function (e) { q('.rmk-fcn').textContent = msg(e); });
    }
    /** The film of the ready clips, with all their words and the voice. Free, in this browser. */
    function join() {
      var t0 = Date.now(), f = RF.filmOf(film, real), ids = real.shots.map(function (s, i) { return i; }).filter(function (i) { return real.shots[i].state === 'done'; }), reel, vo, sig = { get aborted() { return stopping; } };
      say('Opening your clips\u2026');
      return Promise.all(ids.map(clipBytes)).then(function (b) {
        return Promise.all([RF.openReel(ids.map(function (i, k) { return { shot: i, blob: b[k] }; }), host.ownerDocument), Promise.all(b.map(function (x) { return x.arrayBuffer().then(function (y) { return K.decodeSound(y); }).catch(function () { return null; }); })), getVoice(f)]);
      }).then(function (x) {
        reel = x[0]; vo = x[2]; var own = q('.rmk-fvoice').value === 'file', sounds = own ? [] : RF.spans(vo.film).map(function (sp) { var d = x[1][ids.indexOf(sp.shot)]; if (!d) return null; var m = d.getChannelData(0); return { at: sp.from, data: m.slice(0, Math.floor((sp.to - sp.from) * d.sampleRate)), rate: d.sampleRate, soft: 0.8 }; }).filter(Boolean);
        say('Putting the film together in this browser (free)\u2026 keep this page open.'); q('progress').value = 0;
        return K.makeVideo(vo.film, [], { film: F, muxer: deps.muxer, voice: vo.parts.concat(sounds), frame: function (ctx, W, H, t) { return RF.draw(ctx, W, H, vo.film, t, reel, F); } }, function (p) { q('progress').value = p; }, sig);
      }).then(function (v) {
        if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(v.blob); unsaved = true; show(url, v.hasSound, vo, v.poster); q('.rmk-fprog').hidden = true;
        var done = 'Your film is ready (' + Math.round((Date.now() - t0) / 1000) + ' s to put together). The clips used your own Modal credit; the rest was ' + (vo.paid ? 'free, except the voice on your paid plan.' : 'free.') + vo.note;
        real.made = true;
        return keepVideo(v.blob, done, (v.poster ? [{ atSeconds: 200, src: v.poster }] : []).concat((order ? order.frames : []).filter(function (x) { return x.atSeconds !== 200; })).slice(0, 12)); // 200: the film's own picture, never one of the drawn things
      }).finally(function () { if (reel) reel.close(); });
    }
    /** A clip that was sent earlier (the page was closed, or it took long): looking is free. */
    function checkClip() {
      if (busy || !real) return Promise.resolve();
      return working(function () { return RF.follow(real.shots[now], { api: deps.api, keep: keepClips, tell: tellClip(now), sleep: deps.sleep }).then(function (s) { return s.state === 'done' ? 'Your clip is ready.' : s.note; }); });
    }
    function wire(sel, ev, fn) { q(sel).addEventListener(ev, fn); }
    wire('.rmk-fwrite', 'click', write); wire('.rmk-fagain', 'click', write); wire('.rmk-fback', 'click', function () { step(1); say(''); });
    ['input', 'change'].forEach(function (ev) { host.addEventListener(ev, function () { arm(); mark(); }); deps.link.addEventListener(ev, function () { arm(); mark(); }); });
    // A finished edit also goes into the film itself, so All tasks has the same words.
    wire('.rmk-frows', 'change', function () { if (busy || !film) return; takeEdits(); store(); });
    wire('.rmk-fhow', 'change', function (e) { if (e.target.name !== uid + 'h') return; drawHow(); say(chosen() ? 'Real footage starts with 1 test clip. Read the price, tick both boxes, then press ' + q('.rmk-ftest').textContent + '. Nothing is spent before that.' : 'Check the words, then press Make the video.'); });
    wire('.rmk-ftest', 'click', function () { takeEdits(); if (real && real.shots.some(function (s) { return s.state !== 'wait'; })) { showClips(); return; } return pay(function () { return [0]; }); });
    wire('.rmk-frest', 'click', function () { return pay(function () { return real.shots.map(function (s, i) { return i; }).filter(function (i) { return real.shots[i].state === 'wait'; }); }); });
    wire('.rmk-fretry', 'click', function () { var i = now; return pay(function () { return [i]; }, true); });
    wire('.rmk-fnums', 'click', function (e) { var b = e.target.closest('[data-clip]'); if (b && !busy) { now = +b.getAttribute('data-clip'); showClips(); } });
    wire('.rmk-fcheck', 'click', checkClip); wire('.rmk-fjoin', 'click', function () { if (!busy) return working(join); });
    wire('.rmk-fdrawn', 'click', function () { step(2); pickHow('drawn'); say('Press Make the video for the free drawn film. Your clips stay with this film.'); });
    wire('.rmk-fmake', 'click', function () { takeEdits(); return make(); });
    wire('.rmk-fvoice', 'change', function () { q('.rmk-fvoice').setAttribute('data-picked', '1'); voiceNote(); });
    wire('.rmk-fstop', 'click', function () { if (busy) busy.abort(); });
    wire('.rmk-fwords', 'click', function () { rows(); step(2); say('Change the words, then press Make the video.'); });
    wire('.rmk-fredo', 'click', function () { film.look = q('.rmk-flook2').value; make(); });
    wire('.rmk-fdown', 'click', function () { unsaved = false; });
    wire('.rmk-fplus', 'click', function () { q('.rmk-fclipin').click(); });
    wire('.rmk-fclipin', 'change', function () { var f = this.files && this.files[0]; this.value = ''; return takeClip(f); });
    wire('.rmk-fmoff', 'click', function () { dropMine(); arm(); mark(); say('Your clip was removed.'); });
    wire('.rmk-fnew', 'click', function () { unsaved = false; film = null; order = null; last = null; real = null; bytes = {}; now = 0; deps.link.value = ''; q('.rmk-fchange').value = ''; dropMine(); step(1); say(''); deps.link.focus(); });
    deps.link.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); q('.rmk-fchange').focus(); } });

    var api = {
      restore: restore, flush: function () { if (timer) flush(true); }, arm: arm,
      /** true when everything on this screen is already written down: leaving loses nothing. */
      safe: function () { return !!(armed && deps.saveOpen && !timer && !saving && (!film || filmKept) && noted && noted === JSON.stringify(nowOpen())); },
      /** Opens a film saved earlier, with its words and pictures. */
      open: function (o, quiet) {
        if (busy || writing) { say('Something is still being made. Please wait or press Stop first.'); return false; }
        try { film = F.readPlan(o.film, { seconds: o.film.seconds, aspect: o.film.aspect, look: o.film.look, saved: true }); } catch (e) { say(msg(e)); return false; }
        if (!quiet) dropMine(); order = o; filmKept = true; last = { link: o.link, o: {} }; q('.rmk-flen').value = String(film.seconds); q('.rmk-fshape').value = film.aspect; deps.link.value = o.link || '';
        (o.frames || []).forEach(function (f) { var at = f.atSeconds, s = film.pictures[at], pl = (film.places || [])[at - 100]; if (pl) pics['place|' + pl.draw] = f.src; if (s) pics[s.name + '|' + s.draw] = f.src; });
        real = RF ? RF.readSaved(o.film.real, film) : null; bytes = {}; now = 0;
        if (real) for (var i = 0; i < real.shots.length; i++) if (real.shots[i].state !== 'wait') { now = i; if (real.shots[i].state === 'sent') break; }
        rows(); source(null); loadVoices(); step(2); pickHow(real ? 'real' : 'drawn'); say('Opened. Change the words, then press Make the video.');
        if (real && real.shots[now].state !== 'wait') { showClips(); say('Opened with its clips.'); if (real.shots[now].state === 'sent' && !quiet) checkClip(); }
        if (!quiet) { arm(); mark(); }
        return true;
      },
      linkArrived: function () { if (!busy && !writing) { step(1); say('Your link is in the box. Say what should be different, then press Write my version.'); q('.rmk-fchange').focus(); } },
      busy: function () { return !!busy; },
      /** A finished video that is neither in the user's storage nor downloaded yet: it goes when the page goes. */
      unsaved: function () { return unsaved || !!(mine && mine.going); }
    };
    return api;
  }
  return { mount: mount, writePlan: writePlan, askFree: askFree, fileName: fileName };
});
