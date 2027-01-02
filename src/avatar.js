/* Syok Remake, "My avatar": a talking VIDEO made from the person's own live recording and new words, on their OWN Modal app.
   This file holds the logic (recording, voice, sending, polling, saving); the screen is src/avatarui.js and the camera check is
   src/avatarcheck.js. Nothing is sent without paid === true and consent === true, which only a press with both ticks gives. A job is
   written down in the person's storage BEFORE it is sent and is never sent again by itself. MIT licence. */
(function (root, factory) {
  var d = factory(typeof module === 'object' && module.exports ? require('./avatarcheck.js') : root.SyokRemakeAvatarCheck);
  if (typeof module === 'object' && module.exports) module.exports = d;
  if (root) root.SyokRemakeAvatar = d;
})(typeof window !== 'undefined' ? window : null, function (C) {
  'use strict';
  var BASE = '/v1/effects/modal/lips', FOLDER = 'Syok Remake avatar', FILE = 'My avatar job.json';
  var JOB = /^[A-Za-z0-9_-]{6,64}$/, URL_OK = /^https:\/\/[^\s"'<>]{1,600}$/;
  var MIN_VIDEO = 5, MAX_VIDEO = 15, MIN_AUDIO = 1, MAX_AUDIO = 15, MAX_CHARS = 300, KEPT_DAYS = 3;
  var MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
  var VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';

  var UPDATE = 'Your Modal app needs an update before it can make My avatar videos. Open Providers, GPU, Modal: press Remove beside Syok Swap (MiniMax H3), then press Connect Modal again.';
  var CONNECT = 'Connect Modal first: one press on the Providers page.';
  var FIRST = 'First time only: about 15 GB of files download to your Modal account, about half an hour.';
  var LOADING = 'Modal is still downloading the files to your account. Nothing was started and no graphics card was used. Keep this page open: your recording stays here, and this page tells you when the files are ready.';
  var MAYBE = 'No clear answer came, so this video may have started on your Modal account. It is not sent again by itself. Look at Modal before you press Make my video again: a second press may be billed twice.';
  var NO_CARD = 'No graphics card time was used: a refused face stops at the face check.';

  /* ---------- the sentences to read ---------- */
  var LANGS = [['en', 'English'], ['ms', 'Bahasa Melayu'], ['zh', '\u666E\u901A\u8BDD (Mandarin)'], ['yue', '\u5EE3\u6771\u8A71 (Cantonese)']];
  var SENTENCES = {
    en: ['Today I woke up early, made a cup of tea and watched the morning from my window.', 'On weekends I like to walk to the market and buy fresh fruit for my family.', 'The bus was a little late this morning, but I still reached the office on time.', 'My favourite meal is a warm bowl of soup on a rainy evening at home.', 'I am reading a sentence aloud so that this recording shows my own face and voice.', 'After lunch we took a short walk around the park and talked about our plans.', 'Please remember to close the window before you leave, because it may rain later.', 'I usually check my messages in the morning and reply to the important ones first.', 'The library near my house is quiet, bright and a good place to study.', 'Last night I cooked rice with vegetables and there was enough for everyone.', 'I would like to learn something new this year, maybe how to swim properly.', 'The shop at the corner opens at eight and sells very good bread.', 'My phone battery was almost empty, so I charged it while I had breakfast.', 'It is a sunny day, so I will hang the washing outside before noon.', 'We planted a few herbs in small pots and now they are growing well.', 'On the way home I stopped to buy a drink because the weather was very hot.', 'I keep my keys on the table by the door so that I can find them.', 'This evening I will call my friend and ask how the new job is going.', 'The children next door were playing happily in the garden all afternoon.', 'Before going to bed I like to tidy the room and prepare my clothes.'],
    ms: ['Pagi ini saya bangun awal, membancuh teh dan melihat matahari naik dari tingkap rumah.', 'Pada hujung minggu saya suka pergi ke pasar untuk membeli buah segar buat keluarga.', 'Bas lambat sedikit pagi ini, tetapi saya masih sampai ke pejabat tepat pada masanya.', 'Makanan kegemaran saya ialah semangkuk sup panas pada waktu petang yang hujan.', 'Saya membaca ayat ini dengan kuat supaya rakaman ini menunjukkan muka dan suara saya sendiri.', 'Selepas makan tengah hari kami berjalan sekejap di taman sambil berbual tentang rancangan kami.', 'Tolong ingat tutup tingkap sebelum keluar kerana mungkin akan hujan nanti.', 'Biasanya saya membaca mesej pada waktu pagi dan membalas yang penting dahulu.', 'Perpustakaan dekat rumah saya sunyi, terang dan sesuai untuk belajar.', 'Malam tadi saya memasak nasi dengan sayur dan cukup untuk semua orang.', 'Tahun ini saya ingin belajar sesuatu yang baharu, mungkin berenang dengan betul.', 'Kedai di simpang itu buka pukul lapan dan menjual roti yang sangat sedap.', 'Bateri telefon saya hampir habis, jadi saya mengecasnya sambil bersarapan.', 'Hari ini cerah, jadi saya akan menyidai kain di luar sebelum tengah hari.', 'Kami menanam beberapa pokok herba dalam pasu kecil dan sekarang ia tumbuh subur.', 'Dalam perjalanan pulang saya singgah membeli air kerana cuaca sangat panas.', 'Saya letak kunci di atas meja dekat pintu supaya senang dicari.', 'Petang ini saya akan menelefon kawan dan bertanya tentang kerja barunya.', 'Budak-budak jiran sebelah bermain dengan gembira di halaman sepanjang petang.', 'Sebelum tidur saya suka mengemas bilik dan menyediakan pakaian untuk esok.'],
    zh: ['\u4ECA\u5929\u6211\u8D77\u5F97\u5F88\u65E9\uFF0C\u6CE1\u4E86\u4E00\u676F\u8336\uFF0C\u5728\u7A97\u8FB9\u770B\u4E86\u4E00\u4F1A\u513F\u98CE\u666F\u3002', '\u5468\u672B\u6211\u559C\u6B22\u53BB\u5E02\u573A\uFF0C\u7ED9\u5BB6\u91CC\u4EBA\u4E70\u4E00\u4E9B\u65B0\u9C9C\u7684\u6C34\u679C\u3002', '\u4ECA\u5929\u65E9\u4E0A\u516C\u4EA4\u8F66\u665A\u4E86\u4E00\u70B9\uFF0C\u4E0D\u8FC7\u6211\u8FD8\u662F\u51C6\u65F6\u5230\u4E86\u516C\u53F8\u3002', '\u4E0B\u96E8\u7684\u665A\u4E0A\uFF0C\u6211\u6700\u559C\u6B22\u5728\u5BB6\u91CC\u559D\u4E00\u7897\u70ED\u6C64\u3002', '\u6211\u6B63\u5728\u5927\u58F0\u8BFB\u8FD9\u53E5\u8BDD\uFF0C\u8BA9\u8FD9\u6BB5\u5F55\u50CF\u8BB0\u5F55\u6211\u81EA\u5DF1\u7684\u8138\u548C\u58F0\u97F3\u3002', '\u5403\u5B8C\u5348\u996D\u4EE5\u540E\uFF0C\u6211\u4EEC\u5728\u516C\u56ED\u91CC\u6563\u6B65\uFF0C\u804A\u4E86\u804A\u63A5\u4E0B\u6765\u7684\u8BA1\u5212\u3002', '\u51FA\u95E8\u4EE5\u524D\u8BF7\u8BB0\u5F97\u5173\u7A97\uFF0C\u56E0\u4E3A\u7B49\u4E00\u4E0B\u53EF\u80FD\u4F1A\u4E0B\u96E8\u3002', '\u6211\u901A\u5E38\u65E9\u4E0A\u770B\u6D88\u606F\uFF0C\u5148\u56DE\u590D\u6BD4\u8F83\u91CD\u8981\u7684\u90A3\u51E0\u6761\u3002', '\u6211\u5BB6\u9644\u8FD1\u7684\u56FE\u4E66\u9986\u53C8\u5B89\u9759\u53C8\u660E\u4EAE\uFF0C\u5F88\u9002\u5408\u770B\u4E66\u3002', '\u6628\u5929\u665A\u4E0A\u6211\u7172\u4E86\u996D\u3001\u7092\u4E86\u9752\u83DC\uFF0C\u5927\u5BB6\u90FD\u5403\u5F97\u5F88\u9971\u3002', '\u4ECA\u5E74\u6211\u60F3\u5B66\u4E00\u70B9\u65B0\u4E1C\u897F\uFF0C\u4E5F\u8BB8\u662F\u597D\u597D\u5B66\u4F1A\u6E38\u6CF3\u3002', '\u8857\u89D2\u90A3\u5BB6\u5E97\u516B\u70B9\u5F00\u95E8\uFF0C\u5356\u7684\u9762\u5305\u975E\u5E38\u597D\u5403\u3002', '\u6211\u7684\u624B\u673A\u5FEB\u6CA1\u7535\u4E86\uFF0C\u6240\u4EE5\u6211\u4E00\u8FB9\u5403\u65E9\u9910\u4E00\u8FB9\u5145\u7535\u3002', '\u4ECA\u5929\u5929\u6C14\u5F88\u597D\uFF0C\u6211\u8981\u5728\u4E2D\u5348\u4EE5\u524D\u628A\u8863\u670D\u667E\u5230\u5916\u9762\u3002', '\u6211\u4EEC\u5728\u5C0F\u82B1\u76C6\u91CC\u79CD\u4E86\u51E0\u68F5\u9999\u8349\uFF0C\u73B0\u5728\u957F\u5F97\u5F88\u4E0D\u9519\u3002', '\u56DE\u5BB6\u7684\u8DEF\u4E0A\u5929\u6C14\u5F88\u70ED\uFF0C\u6211\u505C\u4E0B\u6765\u4E70\u4E86\u4E00\u676F\u996E\u6599\u3002', '\u6211\u628A\u94A5\u5319\u653E\u5728\u95E8\u53E3\u7684\u684C\u5B50\u4E0A\uFF0C\u8FD9\u6837\u5F88\u5BB9\u6613\u627E\u5230\u3002', '\u4ECA\u5929\u665A\u4E0A\u6211\u8981\u6253\u7535\u8BDD\u7ED9\u670B\u53CB\uFF0C\u95EE\u95EE\u65B0\u5DE5\u4F5C\u600E\u4E48\u6837\u3002', '\u9694\u58C1\u7684\u5C0F\u670B\u53CB\u4E00\u4E2A\u4E0B\u5348\u90FD\u5728\u9662\u5B50\u91CC\u5F00\u5FC3\u5730\u73A9\u3002', '\u7761\u89C9\u4EE5\u524D\u6211\u559C\u6B22\u6536\u62FE\u623F\u95F4\uFF0C\u628A\u660E\u5929\u7684\u8863\u670D\u51C6\u5907\u597D\u3002'],
    yue: ['\u4ECA\u65E5\u6211\u597D\u65E9\u8D77\u8EAB\uFF0C\u6C96\u5497\u676F\u8336\uFF0C\u55BA\u7A97\u908A\u7747\u5497\u4E00\u9663\u98A8\u666F\u3002', '\u79AE\u62DC\u5C3E\u6211\u937E\u610F\u53BB\u8857\u5E02\uFF0C\u8CB7\u5572\u65B0\u9BAE\u751F\u679C\u4FFE\u5C4B\u4F01\u4EBA\u98DF\u3002', '\u4ECA\u671D\u5DF4\u58EB\u9072\u5497\u5C11\u5C11\uFF0C\u4E0D\u904E\u6211\u90FD\u4ECD\u7136\u6E96\u6642\u8FD4\u5230\u516C\u53F8\u3002', '\u843D\u96E8\u5605\u591C\u665A\uFF0C\u6211\u6700\u937E\u610F\u55BA\u5C4B\u4F01\u98F2\u7897\u71B1\u8FA3\u8FA3\u5605\u6E6F\u3002', '\u6211\u800C\u5BB6\u5927\u8072\u8B80\u7DCA\u5462\u53E5\u8AAA\u8A71\uFF0C\u7B49\u5462\u6BB5\u7247\u9304\u4F4F\u6211\u81EA\u5DF1\u5605\u6A23\u540C\u8072\u3002', '\u98DF\u5B8C\u664F\u665D\u4E4B\u5F8C\uFF0C\u6211\u54CB\u55BA\u516C\u5712\u884C\u5497\u4E00\u9663\uFF0C\u50BE\u5497\u4E0B\u672A\u4F86\u5605\u8A08\u5283\u3002', '\u51FA\u9580\u53E3\u4E4B\u524D\u8A18\u4F4F\u95DC\u7A97\uFF0C\u56E0\u70BA\u7B49\u9663\u53EF\u80FD\u6703\u843D\u96E8\u3002', '\u6211\u901A\u5E38\u671D\u65E9\u7747\u8A0A\u606F\uFF0C\u8986\u5497\u91CD\u8981\u5605\u55F0\u5E7E\u500B\u5148\u3002', '\u6211\u5C4B\u4F01\u9644\u8FD1\u9593\u5716\u66F8\u9928\u53C8\u975C\u53C8\u5149\u731B\uFF0C\u597D\u9069\u5408\u6EAB\u66F8\u3002', '\u5C0B\u665A\u6211\u7172\u5497\u98EF\u3001\u7092\u5497\u83DC\uFF0C\u500B\u500B\u90FD\u98DF\u5F97\u597D\u98FD\u3002', '\u4ECA\u5E74\u6211\u60F3\u5B78\u5572\u65B0\u5622\uFF0C\u53EF\u80FD\u4FC2\u597D\u597D\u54C1\u5B78\u8B58\u6E38\u6C34\u3002', '\u8857\u89D2\u55F0\u9593\u92EA\u516B\u9EDE\u958B\u9580\uFF0C\u5572\u9EB5\u5305\u771F\u4FC2\u597D\u597D\u98DF\u3002', '\u6211\u90E8\u96FB\u8A71\u5C31\u5605\u51A7\u96FB\uFF0C\u6240\u4EE5\u6211\u4E00\u908A\u98DF\u65E9\u9910\u4E00\u908A\u53C9\u96FB\u3002', '\u4ECA\u65E5\u5929\u6C23\u597D\u597D\uFF0C\u6211\u8981\u55BA\u664F\u665D\u4E4B\u524D\u6656\u597D\u5572\u886B\u3002', '\u6211\u54CB\u55BA\u7D30\u82B1\u76C6\u7A2E\u5497\u5E7E\u68F5\u9999\u8349\uFF0C\u800C\u5BB6\u751F\u5F97\u5E7E\u597D\u3002', '\u8FD4\u5C4B\u4F01\u9014\u4E2D\u5929\u6C23\u597D\u71B1\uFF0C\u6211\u505C\u4F4E\u8CB7\u5497\u676F\u5622\u98F2\u3002', '\u6211\u5C07\u689D\u9396\u5319\u653E\u55BA\u9580\u53E3\u5F35\u6AAF\u5EA6\uFF0C\u5481\u5C31\u597D\u5BB9\u6613\u6435\u5230\u3002', '\u4ECA\u665A\u6211\u8981\u6253\u96FB\u8A71\u4FFE\u670B\u53CB\uFF0C\u554F\u4E0B\u4F62\u4EFD\u65B0\u5DE5\u9EDE\u6A23\u3002', '\u9694\u9694\u5C4B\u5572\u7D30\u8DEF\u6210\u500B\u4E0B\u665D\u90FD\u55BA\u5712\u5165\u9762\u73A9\u5F97\u597D\u958B\u5FC3\u3002', '\u8A13\u89BA\u4E4B\u524D\u6211\u937E\u610F\u57F7\u4E0B\u9593\u623F\uFF0C\u6E96\u5099\u597D\u807D\u65E5\u8457\u5605\u886B\u3002']
  };
  /** Which of the four to offer first: the language the person picked for scripts, else the page's own. */
  function defaultLang(picked, page) {
    var p = String(page || '').toLowerCase();
    if (/^yue|^zh-(hk|mo)/.test(p)) return 'yue';
    if (picked === 'Bahasa Melayu' || /^ms/.test(p)) return 'ms';
    if (/Chinese/.test(picked || '') || /^zh/.test(p)) return 'zh';
    return 'en';
  }
  function sentence(lang, random) { var a = SENTENCES[lang] || SENTENCES.en; return a[Math.floor(random() * a.length) % a.length]; }

  /* ---------- made-up presenters ---------- */
  /* Nobody here exists: the picture was made by Z-Image-Turbo and moved by Wan 2.2 (both Apache-2.0), see NOTICE.md. No real person may
     ever be added to this list. */
  var PRESENTER_BASE = '/assets/remake-presenters/', PRESENTERS = [{ id: 'newsreader-maroon', name: 'Newsreader, maroon tudung', seconds: MAX_VIDEO }];
  /** The moving clip of one presenter, from this site only. -> a take like a recording has, with `presenter` set. */
  function presenter(fetchFn, id) {
    var p = PRESENTERS.filter(function (x) { return x.id === id; })[0]; if (!p) return Promise.reject(new Error('That presenter is not here any more.'));
    return within(Promise.resolve().then(function () { return fetchFn(PRESENTER_BASE + p.id + '.mp4'); }).then(function (r) { if (!r.ok) throw new Error('no file'); return r.blob(); }), 60000).then(function (b) {
      if (!b.size || !/^video\/mp4/.test(b.type)) throw new Error('not a video');
      return { blob: b, seconds: p.seconds, ok: true, presenter: p.id, name: p.name };
    }).catch(function () { throw new Error('The presenter could not be loaded. Check your connection and try again.'); });
  }

  /* ---------- small helpers ---------- */
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function within(p, ms) { var t; return Promise.race([p, new Promise(function (ok, bad) { t = setTimeout(function () { bad(Object.assign(new Error('No answer came in time.'), { status: 0 })); }, ms); })]).finally(function () { clearTimeout(t); }); }
  function clean(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n); }
  function said(e, or) { return clean((e && e.data && e.data.message) || (e && e.message) || or || 'Something went wrong.', 220); }
  function noKey(e) { return !!(e && ((e.data && e.data.error === 'no_key') || e.code === 'no_key')); }
  function cameraWords(e, what) {
    var n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'The ' + what + ' is blocked. Allow it for this site in your browser, then try again.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No ' + what + ' was found on this device.';
    if (n === 'NotReadableError' || n === 'AbortError') return 'The ' + what + ' could not be started. Another app may be using it. Close it and try again.';
    return 'The ' + what + ' could not be used here. Try an up to date Chrome, Safari or Edge.';
  }
  var VIDEO_TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  var AUDIO_TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'];
  function pickType(list, can) { for (var i = 0; i < list.length; i++) if (can(list[i])) return list[i]; return ''; }
  function stopTracks(stream) { if (stream) stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { /* gone */ } }); }

  /* ---------- the face check's model, fetched only when asked for ---------- */
  var trackerLoad = null, USAGE = 'https://odml.pa.googleapis.com/';
  /** MediaPipe 1.5.0 sends usage figures (task, timings) to Google by itself and has no switch for it. They are not wanted: the request is
      answered here with "no", which also makes the library stop trying. Every other request goes on as before. */
  function blockUsageReports(scope) {
    var real = scope.fetch; if (!real || real.syokNoReports) return;
    var guarded = function (input) {
      var u = String(input && input.url || input);
      return u.indexOf(USAGE) === 0 ? Promise.resolve(new scope.Response(null, { status: 403 })) : real.apply(this || scope, arguments);
    };
    guarded.syokNoReports = true; scope.fetch = guarded;
  }
  /* The exact files this page may run (npm @mediapipe/tasks-vision 1.5.0, Apache-2.0) and the face model. The browser itself compares
     each download with its fingerprint and refuses anything else, so a changed file on the other server can never run here. */
  var PINNED = {
    code: [VISION + '/vision_bundle.mjs', 'sha256-hBJD+ubodaq8FO4VeO24yj63GKqikUaF3tua0Zil5D4=', 'text/javascript'],
    loader: [VISION + '/wasm/vision_wasm_internal.js', 'sha256-Z7StZ5RJcSs3EfKXmlgPiTmA4F5szsdMiRSQlDh+2LQ=', 'text/javascript'],
    engine: [VISION + '/wasm/vision_wasm_internal.wasm', 'sha256-GaUhI/EwEbwQZVbVxA9d7aki4BIg67msypsscpK9ASI=', 'application/wasm'],
    model: [MODEL, 'sha256-ZBhOIpsmMQe8K4BMZiXbE0H/K7cxh0sLzC/mVE4Lyf8=', 'application/octet-stream']
  };
  function pinned(f) {
    return fetch(f[0], { integrity: f[1], mode: 'cors', credentials: 'omit' }).then(function (r) { if (!r.ok) throw new Error('A file of the face check did not arrive.'); return r.arrayBuffer(); });
  }
  /** -> Promise of { detect(video, t) -> list of faces }. The picture never leaves the page. */
  function loadTracker() {
    blockUsageReports(globalThis);
    if (!trackerLoad) {
      trackerLoad = Promise.all([pinned(PINNED.code), pinned(PINNED.loader), pinned(PINNED.engine), pinned(PINNED.model)]).then(function (got) {
        var u = [PINNED.code, PINNED.loader, PINNED.engine].map(function (f, i) { return URL.createObjectURL(new Blob([got[i]], { type: f[2] })); });
        return import(u[0]).then(function (v) {
          function make(delegate) { return v.FaceLandmarker.createFromOptions({ wasmLoaderPath: u[1], wasmBinaryPath: u[2] }, { baseOptions: { modelAssetBuffer: new Uint8Array(got[3].slice(0)), delegate: delegate }, runningMode: 'VIDEO', numFaces: 2 }); }
          return make('GPU').catch(function () { return make('CPU'); });
        }).finally(function () { u.forEach(function (x) { URL.revokeObjectURL(x); }); });
      }).then(function (lm) { var last = 0; return { detect: function (video, t) { last = Math.max(t, last + 1); return lm.detectForVideo(video, last).faceLandmarks || []; } }; }); // its clock may only go forward
      trackerLoad.catch(function () { trackerLoad = null; }); // the next press tries again
    }
    return trackerLoad;
  }
  var NO_TRACKER = 'The face check could not be loaded, so no video can be recorded. Check your internet connection (an ad blocker can stop it too) and try again.';

  /* ---------- one live video recording ---------- */
  /** env: getMedia(constraints), loadTracker(), Recorder, canType(type), video, now(), later(fn, ms), clear(id), random(), tell(state),
      facing ('user' or 'environment'), print(video, face, w, h) -> Promise of face numbers, only. With only (the face check of an uploaded
      video) nothing is recorded and no microphone is asked for; the end is { s: 'seen', prints, turned } in place of 'review'.
      turned: the very frames that counted as the two head moves; prints: the frames that ended every other step, and looks taken after the
      moves (while the sentence is read, one every 0.7 s and the last frame). So whoever moved the head is always among them: nobody can step in for a moment.
      -> { cancel(), done() }. The camera is off again before 'review' or 'error' is told. */
  function record(env) {
    var over = false, stream = null, rec = null, tracker = null, timer = 0, chunks = [], started = 0, blank = 0, check = C.session(C.prompts(env.random)), passed = false, looks = [], turns = [], after = 0, lastLook = -1e9, seenAt = 0, dropped = false, newest = null;
    function off() { env.clear(timer); stopTracks(stream); stream = null; if (env.video) env.video.srcObject = null; }
    function end(state) { if (over) return; over = true; if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.ondataavailable = null; try { rec.stop(); } catch (e) { /* already stopped */ } } off(); chunks = []; if (state) env.tell(state); }
    function fail(text) { end({ s: 'error', text: text }); }
    function finish() {
      if (over || !rec || rec.state === 'inactive') return;
      var seconds = (env.now() - started) / 1000; if (seconds < MIN_VIDEO) return;
      env.clear(timer);
      if (env.print) looks.push(newest ? env.print(env.video, newest.face, newest.w, newest.h) : null); // and the last frame; without one clear face there it is a no
      var type = rec.mimeType || chunks.length && chunks[0].type || 'video/webm';
      rec.onstop = function () {
        if (over) return; over = true; off();
        var blob = new Blob(chunks, { type: type.split(';')[0] }); chunks = [];
        if (!blob.size) { env.tell({ s: 'error', text: 'Nothing was recorded. Try again.' }); return; }
        compare(function (p, turned) { env.tell({ s: 'review', blob: blob, seconds: Math.min(MAX_VIDEO, seconds), ok: passed, prints: p, turned: turned }); });
      };
      rec.stop();
    }
    function begin() {
      var type = pickType(VIDEO_TYPES, env.canType), o = { videoBitsPerSecond: 2500000, audioBitsPerSecond: 128000 }; if (type) o.mimeType = type;
      rec = new env.Recorder(stream, o);
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onerror = function () { fail('The recording stopped by itself. Try again.'); };
      started = env.now(); rec.start(500);
    }
    /** The camera is off: the numbers of every look are waited for. One that failed ends the try. */
    function compare(then) {
      env.tell({ s: 'comparing' });
      within(Promise.all([Promise.all(looks), Promise.all(turns)]), 30000).then(function (p) { if (!p[0].every(Boolean) || !p[1].every(Boolean)) throw new Error('a look failed'); if (!dropped) then(p[0], p[1]); }).catch(function () { if (!dropped) env.tell({ s: 'error', text: 'The face check stopped working. Try again.' }); });
    }
    function seen() { over = true; off(); compare(function (p, turned) { env.tell({ s: 'seen', prints: p, turned: turned }); }); }
    function frame() {
      if (over) return;
      var v = env.video, w = v.videoWidth, h = v.videoHeight;
      if (!(w && h)) { if (!blank) blank = env.now(); else if (env.now() - blank > 15000) return fail('No picture came from the camera. Close other apps that use it and try again.'); }
      else {
        blank = 0;
        var t = env.now(), faces, r;
        try { faces = tracker.detect(v, t); } catch (e) { return fail('The face check stopped working. Try again.'); }
        newest = faces.length === 1 ? { face: faces[0], w: w, h: h } : null; var was = check.phase; r = C.step(check, faces, w, h, t);
        if (r.phase === 'failed') return fail(r.fail + (env.only ? ' Press Start the face check to try again.' : ' Press Record now to try again.'));
        if (env.print && r.phase !== 'failed') {
          // a step only ends on a frame with one good face
          if (r.phase !== was) { lastLook = t; (was === 'turn' ? turns : looks).push(env.print(v, faces[0], w, h)); }
          else if (r.phase === 'speak' && faces.length === 1 && (env.only ? !C.problem(faces, w, h) && Math.abs(C.yaw(faces[0], w) - 0.5) < 0.12 && t - lastLook >= 250 : t - lastLook >= 700)) { lastLook = t; after++; // while recording every look counts, however the head is turned
            looks.push(env.print(v, faces[0], w, h)); }
          if (env.only && r.phase === 'speak' && r.passed) {
            if (!seenAt) seenAt = t;
            if (after >= 3) return seen();
            if (t - seenAt > 8000) return fail('Your face was not seen clearly enough. Find better light and try again.');
          }
        }
        if (!env.only && r.phase === 'speak') { passed = r.passed; if (!rec) { try { begin(); } catch (e) { return fail('This browser cannot record video here. Try an up to date Chrome, Safari or Edge.'); } } }
        var secs = rec ? (env.now() - started) / 1000 : 0;
        if (secs >= MAX_VIDEO - 0.2) return finish(); // a moment early, so the file is never over 15 s
        env.tell({ s: r.phase === 'speak' && !env.only ? 'speak' : 'prompt', text: r.prompt || 'Keep looking at the camera', hint: r.hint, width: w, height: h, seconds: secs, canStop: secs >= MIN_VIDEO });
      }
      timer = env.later(frame, 60);
    }
    env.tell({ s: 'camera' });
    var wantCamera = Promise.resolve().then(function () { return env.getMedia({ video: { facingMode: env.facing === 'environment' ? { ideal: 'environment' } : 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } }, audio: !env.only }); }).then(function (s) {
      if (over) { stopTracks(s); return; }
      stream = s;
      if (!env.only && !env.Recorder) throw Object.assign(new Error('no recorder'), { name: 'NoRecorder' });
      s.getTracks().forEach(function (t) { t.onended = function () { fail(env.only ? 'The camera was switched off. Try again.' : 'The camera or microphone was switched off. Try again.'); }; });
      env.video.muted = true; env.video.srcObject = s; var p = env.video.play && env.video.play(); if (p && p.catch) p.catch(function () {});
      env.tell({ s: 'loading' });
    }).catch(function (e) { fail(cameraWords(e, env.only ? 'camera' : 'camera and microphone')); });
    var wantTracker = wantCamera.then(function () { if (over) return null;
      timer = env.later(function () { fail(NO_TRACKER); }, 60000); // a download that never ends must not leave the camera on
      return env.loadTracker().then(function (x) { env.clear(timer); tracker = x; }, function () { fail(NO_TRACKER); });
    });
    wantTracker.then(function () { if (!over && tracker && stream) frame(); });
    return { cancel: function () { dropped = true; end(null); }, done: finish };
  }

  /* ---------- a video the person already has ---------- */
  var MAX_BYTES = 60 * 1000 * 1000;
  /** A file opened in a player of its own, never shown. -> { video, seek(seconds), close() } */
  function openVideo(doc, blob) {
    var v = doc.createElement('video'), u = URL.createObjectURL(blob), off = false;
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    function close() { if (off) return; off = true; v.removeAttribute('src'); try { v.load(); } catch (e) { /* nothing to unload */ } URL.revokeObjectURL(u); }
    function when(ev, start, ms) {
      return within(new Promise(function (ok, no) {
        function end(f) { return function () { v.removeEventListener(ev, good); v.removeEventListener('error', wrong); f(); }; }
        var good = end(ok), wrong = end(function () { no(new Error('not readable')); });
        v.addEventListener(ev, good); v.addEventListener('error', wrong); start();
      }), ms);
    }
    function seek(t) { return when('seeked', function () { v.currentTime = t; }, 15000); }
    return when('loadeddata', function () { v.src = u; v.load(); }, 30000).then(function () {
      return isFinite(v.duration) ? null : seek(1e7).then(function () { return seek(0); }); // some recordings say their length only at the end
    }).then(function () { return { video: v, seek: seek, close: close }; }, function (e) { close(); throw e; });
  }

  /* ---------- the new words ---------- */
  /** About how long typed words take to say. */
  function estimate(text) {
    var t = clean(text, 2000), cjk = (t.match(/[\u3400-\u9fff]/g) || []).length;
    var words = t.replace(/[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/g, ' ').split(/\s+/).filter(function (x) { return /[0-9A-Za-z\u00c0-\u024f]/.test(x); });
    var long = words.reduce(function (a, w) { return a + Math.max(1, w.length / 7); }, 0);
    return cjk / 4 + long / 2.4;
  }
  /** Mono samples -> a small 16-bit WAV file. */
  function wav(samples, rate) {
    while (rate >= 44100) { var half = new Float32Array(Math.floor(samples.length / 2)); for (var k = 0; k < half.length; k++) half[k] = (samples[2 * k] + samples[2 * k + 1]) / 2; samples = half; rate = rate / 2; }
    var n = samples.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    function put(at, s) { for (var i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); }
    put(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put(36, 'data'); v.setUint32(40, n * 2, true);
    for (var i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
    return new Blob([buf], { type: 'audio/wav' });
  }
  function sound(samples, rate) {
    var seconds = samples.length / rate, top = 0; for (var i = 0; i < samples.length; i++) { var a = Math.abs(samples[i]); if (a > top) top = a; }
    if (seconds < MIN_AUDIO) throw new Error('That is under 1 second. Say or type a little more.');
    if (seconds > MAX_AUDIO + 0.05) throw new Error('That is ' + seconds.toFixed(1) + ' seconds. The most is 15. Use fewer words.');
    if (top < 0.01) throw new Error('The sound is silent. Check the microphone and try again.');
    return { blob: wav(samples, rate), seconds: Math.min(MAX_AUDIO, seconds) };
  }
  function mono(buf) {
    var a = buf.getChannelData(0); if (buf.numberOfChannels < 2) return a;
    var b = buf.getChannelData(1), o = new Float32Array(a.length); for (var i = 0; i < a.length; i++) o[i] = (a[i] + b[i]) / 2; return o;
  }
  /** The typed words in the free AI voice. env: api, voice (src/filmvoice.js), decode(dataUrlOrBlob) -> AudioBuffer. */
  function speak(env, text, lang) {
    var VO = env.voice, line = VO.script({ scenes: [{ say: clean(text, MAX_CHARS) }], pictures: [] })[0];
    if (!line) return Promise.reject(new Error('Type the words first.'));
    if (estimate(line) > MAX_AUDIO) return Promise.reject(new Error('That is too long for 15 seconds. Use fewer words.'));
    return env.api('/v1/keys/free-only').then(function (r) {
      if (!r || r.ok !== true || r.voices !== true) throw new Error('Your Syok router needs its update first. Open the Syok app once, then try again, or record your voice.');
      return within(env.api('/v1/voice/say', { method: 'POST', body: JSON.stringify({ lines: [line], lang: lang, source: 'auto', voice: '', freeOnly: true }) }), 120000);
    }).then(function (r) {
      if (!r || !Array.isArray(r.clips) || !r.clips.length) throw new Error((r && r.message) || 'No voice came back. You can record your voice.');
      if (r.free !== true) throw new Error('Syok could not confirm that this voice was free.');
      return Promise.all(r.clips.map(env.decode)).then(function (bufs) {
        var parts = bufs.map(mono), rate = bufs[0].sampleRate, all = new Float32Array(parts.reduce(function (a, p) { return a + p.length; }, 0)), at = 0;
        parts.forEach(function (p) { all.set(p, at); at += p.length; });
        var q = VO.quiet(all, rate); // the silence before and after is cut off
        if (q.last > q.first) all = all.subarray(Math.max(0, Math.floor((q.first - 0.1) * rate)), Math.ceil((q.last + 0.2) * rate));
        var out = sound(all, rate); out.label = clean(r.label, 80); return out;
      });
    });
  }
  /** The person's own voice, up to 15 s. env: getMedia, Recorder, canType, decode, later, clear, tell(state). -> { cancel(), done() } */
  function recordVoice(env) {
    var over = false, stream = null, rec = null, timer = 0, chunks = [];
    function off() { env.clear(timer); stopTracks(stream); stream = null; }
    function fail(text) { if (over) return; over = true; off(); env.tell({ s: 'error', text: text }); }
    function finish() { if (over || !rec || rec.state === 'inactive') return; env.clear(timer); rec.stop(); }
    Promise.resolve().then(function () { return env.getMedia({ audio: true }); }).then(function (s) {
      if (over) { stopTracks(s); return; }
      stream = s;
      var type = pickType(AUDIO_TYPES, env.canType);
      rec = new env.Recorder(s, type ? { mimeType: type } : {});
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onerror = function () { fail('The recording stopped by itself. Try again.'); };
      rec.onstop = function () {
        if (over) return; off();
        var blob = new Blob(chunks, { type: (rec.mimeType || 'audio/webm').split(';')[0] });
        env.decode(blob).then(function (b) {
          if (over) return;
          var x = mono(b); if (b.duration > MAX_AUDIO) x = x.subarray(0, Math.floor(MAX_AUDIO * b.sampleRate)); // the stop comes a moment late
          var out = sound(x, b.sampleRate); over = true; env.tell({ s: 'done', blob: out.blob, seconds: out.seconds });
        }).catch(function (e) { fail(e && /second|silent/.test(e.message) ? e.message : 'The recording could not be read. Try again.'); });
      };
      rec.start(500); timer = env.later(finish, MAX_AUDIO * 1000); env.tell({ s: 'recording' });
    }).catch(function (e) { fail(cameraWords(e, 'microphone')); });
    return { cancel: function () { if (over) return; over = true; if (rec && rec.state !== 'inactive') { rec.onstop = null; try { rec.stop(); } catch (e) { /* stopped */ } } off(); }, done: finish };
  }

  /* ---------- the person's own Modal app ---------- */
  /** Free. -> { state: 'ready' | 'first' | 'old' | 'key' | 'fail', text, seconds } */
  function health(api) {
    return within(api(BASE + '/health'), 60000).then(function (h) {
      if (h && h.error === 'no_key') return { state: 'key', text: CONNECT };
      var l = h && h.lips; if (!l || typeof l !== 'object') return { state: 'old', text: UPDATE };
      return { state: l.ready === false ? 'first' : 'ready', text: l.ready === false ? FIRST : '', seconds: Number(l.seconds) || 0 };
    }).catch(function (e) {
      if (noKey(e)) return { state: 'key', text: CONNECT };
      return { state: 'fail', text: 'Syok could not check your Modal connection just now.' };
    });
  }

  function hex() { var a = new Uint8Array(16); globalThis.crypto.getRandomValues(a); return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  /** One upload, built as one Blob, because the page's own calls set a JSON type unless one is given. */
  function form(video, audio) {
    var line = 'syok-avatar-' + hex(), ext = /mp4|m4v/.test(video.type) ? 'mp4' : /quicktime/.test(video.type) ? 'mov' : 'webm', parts = [];
    [['video', video, 'video.' + ext, video.type || 'video/webm'], ['audio', audio, 'audio.wav', 'audio/wav']].forEach(function (f) {
      parts.push('--' + line + '\r\nContent-Disposition: form-data; name="' + f[0] + '"; filename="' + f[2] + '"\r\nContent-Type: ' + f[3] + '\r\n\r\n', f[1], '\r\n');
    });
    parts.push('--' + line + '\r\nContent-Disposition: form-data; name="consent"\r\n\r\nyes\r\n--' + line + '--\r\n');
    var type = 'multipart/form-data; boundary=' + line;
    return { type: type, body: new Blob(parts, { type: type }) };
  }

  /** What is kept about a job: no picture and no sound. Every field is checked again when it is read. */
  function readRecord(x) {
    if (!x || typeof x !== 'object' || x.v !== 1 || ['sending', 'sent', 'done'].indexOf(x.state) < 0) return null;
    var r = { v: 1, state: x.state, job: JOB.test(x.job || '') ? x.job : '', at: Number(x.at) || 0, url: URL_OK.test(x.url || '') ? x.url : '', kept: x.kept === true, order: /^r[a-z0-9]{6,20}$/.test(x.order || '') ? x.order : '' };
    if (r.state === 'sent' && !r.job) r.state = 'sending';
    if (r.state === 'done' && !r.url) r.state = r.job ? 'sent' : 'sending';
    return r;
  }
  /** One small file in the person's own storage. */
  function makeStore(apiRaw, fetchFn) {
    function mine() {
      return Promise.resolve(apiRaw('/v1/store/files')).then(function (r) { if (!r || !r.ok) throw new Error('Your Syok storage could not be read.'); return r.json(); }).then(function (j) {
        return (j.files || []).filter(function (f) { return f && f.kind !== 'folder' && f.folder === FOLDER && /^My avatar job(?: \(\d+\))?\.json$/.test(f.name || ''); }).sort(function (a, b) { return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0); });
      });
    }
    function drop(f) { return Promise.resolve(apiRaw('/v1/store/files/' + encodeURIComponent(f.id), { method: 'DELETE' })); }
    var tail = Promise.resolve();
    function queued(fn) { var p = tail.then(fn, fn); tail = p.catch(function () {}); return p; } // one after another: two writes could remove each other's file
    return {
      read: function () {
        return queued(function () {
          return mine().then(function (a) {
            if (!a.length || !URL_OK.test(a[0].url || '')) return null;
            return Promise.resolve(fetchFn(a[0].url)).then(function (r) { if (!r.ok) throw new Error('Your Syok storage could not be read.'); return r.text(); }).then(function (t) { try { return readRecord(JSON.parse(t)); } catch (e) { return null; } });
          });
        });
      },
      /* -> true only when the storage really has it */
      write: function (rec) {
        return queued(function () {
          return Promise.resolve(apiRaw('/v1/store/files?folder=' + encodeURIComponent(FOLDER) + '&name=' + encodeURIComponent(FILE), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rec) })).then(function (r) {
            return r && r.ok ? r.json() : null;
          }).then(function (j) {
            if (!j || !j.file) return false;
            return mine().then(function (a) { return Promise.all(a.filter(function (f) { return f.id !== j.file.id; }).map(drop)); }).then(function () { return true; }, function () { return true; });
          }).catch(function () { return false; });
        });
      },
      clear: function () { return queued(function () { return mine().then(function (a) { return Promise.all(a.map(drop)); }).catch(function () {}); }); }
    };
  }

  /** The one job of this screen. env: api, store, fetch, orders, apiRaw, saveOrder, sleep, now, random, limit, tell(view).
      view: { s: 'none' | 'sending' | 'unsure' | 'running' | 'paused' | 'failed' | 'notice' | 'done', text, url, kept } */
  function jobs(env) {
    var rec = null, turn = 0, sending = false, following = false, view = { s: 'none', text: '' };
    var wait = env.sleep || sleep, now = env.now || Date.now;
    function tell(v) { view = v; env.tell(v); return v; }
    function copy() { return JSON.parse(JSON.stringify(rec)); }
    function keep() { return Promise.resolve(env.store.write(copy())); }
    function keepWell(left) { var mine = rec; return keep().then(function (ok) { return ok || left < 2 || rec !== mine ? ok : wait(1500).then(function () { return keepWell(left - 1); }); }); }
    function forget() { rec = null; return Promise.resolve(env.store.clear()); }
    function path(p) { return BASE + p + encodeURIComponent(rec.job); }

    function doneView(note) { return tell({ s: 'done', url: rec.url, kept: rec.kept, text: (rec.kept ? 'Saved for good under All tasks.' : 'Kept in your Syok storage for 3 days. Download it to keep it.') + (note || '') }); }
    /** A lasting copy, the same way other remakes keep their video. Not getting one is not a failure. */
    function lasting() {
      var O = env.orders; if (!O || !env.saveOrder || !env.apiRaw) return Promise.resolve();
      var mine = rec, id = mine.order || O.newId(now(), (env.random || Math.random)());
      return Promise.resolve(env.fetch(mine.url)).then(function (r) { if (!r.ok) throw new Error('no file'); return r.blob(); }).then(function (b) {
        return O.saveVideo(env.apiRaw, id, b.type ? b : new Blob([b], { type: 'video/mp4' }));
      }).then(function (video) {
        var order = O.clean({ v: 1, id: id, title: 'My avatar video', platform: 'avatar', createdAt: now(), updatedAt: now(), video: video });
        return Promise.resolve(order && env.saveOrder(order)).then(function (saved) {
          if (!saved) return O.drop(env.apiRaw, video.fid).catch(function () {});
          mine.order = id; mine.url = video.url; mine.kept = true;
        });
      }).catch(function () {});
    }
    function save(my, left) {
      return within(env.api(path('/save/'), { method: 'POST', body: '{}' }), 180000).then(function (r) {
        var u = r && r.file && r.file.url; if (!URL_OK.test(u || '')) throw new Error('Your storage did not give a link.');
        if (my !== turn) return;
        rec.state = 'done'; rec.url = u; rec.kept = false; rec.at = now();
        return keepWell(3).then(function () { return lasting(); }).then(function () { if (my !== turn) return; return keepWell(3).then(function () { following = false; doneView(); }); });
      }).catch(function (e) {
        if (my !== turn) return;
        if (left > 0) return wait(4000).then(function () { return save(my, left - 1); });
        following = false; tell({ s: 'paused', text: 'The video is ready on Modal but could not be copied to your storage (' + said(e) + '). Press Check again: that is free.' });
      });
    }
    /** Reads the job until it ends. Reading is free. */
    function follow() {
      if (!rec || !rec.job || following) return Promise.resolve();
      var my = turn, misses = 0, n = 0; following = true;
      function stop(v) { following = false; tell(v); }
      function end(text) { return forget().then(function () { stop({ s: 'failed', text: text }); }); }
      function miss() { if (my !== turn) return; if (++misses >= 6) return stop({ s: 'paused', text: 'The job could not be read just now. Press Check again: that is free.' }); return wait(5000).then(step); }
      function step() {
        if (my !== turn) return;
        if (++n > 1440) return stop({ s: 'paused', text: 'This takes very long. Press Check again later: that is free.' });
        return within(env.api(path('/status/')), 90000).then(function (s) {
          if (my !== turn) return;
          var c = s && s.check, w = s && s.swap; if (!s || s.kind !== 'lips' || !c || !w) throw new Error('The answer could not be read.');
          misses = 0;
          if (c.state === 'error') return end(clean(c.message || 'The face was refused.', 220) + ' ' + NO_CARD);
          if (w.state === 'error') return end(clean(w.message || 'The video could not be made.', 220));
          if (w.state === 'done') { tell({ s: 'running', text: 'Saving your video' }); return save(my, 2); }
          tell({ s: 'running', text: c.state === 'queued' || c.state === 'running' ? 'Checking your face (no graphics card yet)' : w.state === 'generating' ? 'Making your video' : 'Waiting for the graphics card' });
          return wait(4000).then(step);
        }, function (e) { if (my !== turn) return; if (e && e.status === 404) return end('Modal no longer has this job.'); return miss(); }).catch(miss);
      }
      tell({ s: 'running', text: 'Checking your face (no graphics card yet)' });
      return Promise.resolve(step());
    }

    /** Sends ONE job. Never repeats itself. go: { paid: true, consent: true } from a press with both ticks. */
    function send(video, audio, go) {
      if (!go || go.paid !== true || go.consent !== true) return Promise.reject(new Error('Nothing was sent: this needs your press with both ticks.'));
      if (!video || !audio) return Promise.reject(new Error('Nothing was sent: record your video and the new words first.'));
      if (sending || following || view.s === 'running' || view.s === 'paused') return Promise.reject(new Error('A video is already being made.'));
      var f = form(video, audio), my = ++turn; sending = true;
      tell({ s: 'sending', text: 'Sending to your Modal account' });
      rec = { v: 1, state: 'sending', job: '', at: now(), url: '', kept: false, order: '' }; // written first: a page closed during the send cannot say whether it started
      function stop(v) { sending = false; tell(v); }
      return keep().then(function (ok) {
        if (my !== turn) { sending = false; return; }
        if (!ok) { rec = null; return stop({ s: 'notice', text: 'Your Syok storage could not note this job, so nothing was sent and nothing was charged. Try again.' }); }
        var mine = rec, asked = env.api(BASE, { method: 'POST', body: f.body, headers: { 'Content-Type': f.type } }), late = false;
        // an answer after the time limit still counts: the job is paid for, so it is written down and followed
        asked.then(function (r) { if (late && rec === mine && my === turn && r && JOB.test(r.job || '')) { mine.state = 'sent'; mine.job = r.job; keep(); follow(); } }, function () { /* said below */ });
        function maybe() { return stop({ s: 'unsure', text: MAYBE }); }
        return within(asked, env.limit || 180000).then(function (r) {
          if (!r || !JOB.test(r.job || '')) return maybe();
          rec.state = 'sent'; rec.job = r.job; sending = false;
          return keepWell(3).then(function () { follow(); });
        }, function (e) {
          late = true;
          var st = e && e.status, d = (e && e.data) || {}, words = said(e);
          function nothing(text, s) { return forget().then(function () { stop({ s: s || 'notice', text: text }); }); }
          if (st === 409 && d.weights === 'downloading') return nothing(LOADING);
          if (noKey(e)) return nothing(CONNECT + ' Nothing was sent.');
          if (st >= 400 && st < 500 && st !== 408 && !/may (still )?have started/i.test(words)) return nothing(words + ' Nothing was started.', 'failed');
          return maybe(); // 5xx, a lost connection or a time limit
        });
      });
    }
    /** After a reload: finds the job again. Reading only, nothing is sent. */
    function restore() {
      var my = turn;
      return env.store.read().then(function (r) {
        if (my !== turn) return true;
        if (!r) return true;
        rec = r;
        if (r.state === 'sending') tell({ s: 'unsure', text: MAYBE });
        else if (r.state === 'sent') follow();
        else if (!r.kept && now() - r.at > KEPT_DAYS * 86400000) return forget().then(function () { return true; });
        else doneView();
        return true;
      }, function () { return false; });
    }
    /** Takes the job away: on Modal, the note, and the saved copy. -> false when Modal did not answer (nothing is lost). */
    function remove() {
      if (!rec || sending) return Promise.resolve(false);
      var mine = rec; turn++; following = false;
      var gone = mine.job ? env.api(path('/job/'), { method: 'DELETE' }).then(function () { return true; }, function (e) { return !!(e && e.status === 404); }) : Promise.resolve(true);
      return gone.then(function (ok) {
        if (!ok) { tell({ s: 'paused', text: 'Modal did not answer, so nothing was deleted. Try again, or press Check again.' }); return false; }
        var copyGone = mine.order && env.orders && env.removeOrder ? Promise.resolve(env.removeOrder(mine.order)).catch(function () {}) : Promise.resolve();
        return copyGone.then(forget).then(function () { tell({ s: 'none', text: mine.job ? 'Deleted. If a temporary copy was made in your own storage, it goes by itself within 3 days.' : 'The note was removed. If a job did start, it is still on your Modal account.' }); return true; });
      });
    }
    return { send: send, follow: follow, restore: restore, remove: remove, view: function () { return view; }, busy: function () { return sending; }, active: function () { return sending || following || view.s === 'running' || view.s === 'paused'; }, record: function () { return rec && copy(); }, close: function () { turn++; following = false; } };
  }

  return { BASE: BASE, FOLDER: FOLDER, MIN_VIDEO: MIN_VIDEO, MAX_VIDEO: MAX_VIDEO, MAX_AUDIO: MAX_AUDIO, MAX_CHARS: MAX_CHARS, UPDATE: UPDATE, CONNECT: CONNECT, FIRST: FIRST, LOADING: LOADING, MAYBE: MAYBE, NO_CARD: NO_CARD, NO_TRACKER: NO_TRACKER,
    PRESENTERS: PRESENTERS, PRESENTER_BASE: PRESENTER_BASE, presenter: presenter, openVideo: openVideo, MAX_BYTES: MAX_BYTES,
    MODEL: MODEL, VISION: VISION, PINNED: PINNED, LANGS: LANGS, SENTENCES: SENTENCES, defaultLang: defaultLang, sentence: sentence, pickType: pickType, VIDEO_TYPES: VIDEO_TYPES, cameraWords: cameraWords, loadTracker: loadTracker, blockUsageReports: blockUsageReports,
    record: record, recordVoice: recordVoice, estimate: estimate, wav: wav, speak: speak, health: health, form: form, readRecord: readRecord, makeStore: makeStore, jobs: jobs };
});
