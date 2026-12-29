/* Syok Remake UI. UMD module: window.SyokRemakeUI.mount(containerEl, deps) -> { destroy() }.
   deps.header: the host page draws the shared Syok header (top bar) itself. Then this UI draws no top bar and no show/hide button of its own,
   and the host uses the returned pane, place(), search(), busy() and dark(); deps.onPlace() says one of them changed, deps.onHelp() opens Help.
   Without deps.header the UI keeps its own show/hide button.
   deps = { api, apiRaw, reader } and may be undefined (preview). This file makes no network calls itself:
   the link check and key save go through deps.api via SyokRemakeLinkReader, and only when deps.api is given.
   All sample data below is fake. Pair it with remake.css (every class there starts with rmk-). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyokRemakeUI = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SAMPLE = {
    tasks: [
      { id: 1, name: 'Coffee shop morning reel', status: 'checking' },
      { id: 2, name: 'Sneaker unboxing', status: 'done' },
      { id: 3, name: 'Travel vlog intro', status: 'waiting' },
      { id: 4, name: 'Recipe in 30 seconds', status: 'done' },
      { id: 5, name: 'Gym day montage', status: 'waiting' }
    ],
    starters: [
      ['Product spotlight', 'Show one product in three clean shots', 'Studio team', 128, '3 / 13'],
      ['Morning routine', 'A calm start to the day, scene by scene', 'Daily lab', 96, '4 / 9'],
      ['Before and after', 'Two states, one smooth transition', 'Motion crew', 85, '2 / 6'],
      ['Street food tour', 'Quick cuts through a night market', 'Roam club', 77, '5 / 12'],
      ['Tiny tutorial', 'Teach one trick in fifteen seconds', 'Learn bits', 64, '3 / 7'],
      ['Fitness reset', 'High energy workout in short beats', 'Move team', 59, '6 / 10'],
      ['Home makeover', 'A room changes while the music builds', 'Nest works', 51, '4 / 8'],
      ['Pet moments', 'Cute loops with a gentle story', 'Paws lab', 43, '3 / 5']
    ],
    assets: {
      Projects: ['Spring launch reel', 'Cafe promo', 'Weekend vlog'],
      Tasks: ['Coffee shop morning reel', 'Sneaker unboxing', 'Travel vlog intro'],
      Characters: [],
      'My voices': [],
      'Upload history': ['clip-01.mp4', 'photo-02.png', 'voice-03.wav']
    },
    inspiration: [
      ['Saved link one', 'example.com/post/aaa111', 'Video'],
      ['Saved link two', 'example.com/post/bbb222', 'Photo'],
      ['Saved link three', 'example.com/post/ccc333', 'Video']
    ],
    scenes: [
      { time: '0:00 - 0:04', state: 'pass' },
      { time: '0:04 - 0:09', state: 'pass' },
      { time: '0:09 - 0:13', state: 'fail' },
      { time: '0:13 - 0:18', state: 'pass' }
    ]
  };

  var STATUS_LABEL = { done: 'Done', checking: 'Checking', waiting: 'Waiting' };
  var REAL = { tasks: [], starters: [], assets: { Projects: [], Tasks: [], Characters: [], 'My voices': [], 'Upload history': [] }, inspiration: [], scenes: [] };
  var NAV = [['remake', 'Home'], ['shots', 'My shot list'], ['starters', 'Templates'], ['assets', 'My assets'], ['inspiration', 'My inspiration']];
  /* logo file sits in assets/ beside this script's folder (src/ in this repository, app/ on syok-ai.com) */
  var LOGO = (function () { try { return new URL('../assets/remake-logo.webp', document.currentScript.src).href; } catch (e) { return 'assets/remake-logo.webp'; } })();
  var LS_SIDE = 'syok_remake_side_hidden';
  function icon(d) { return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + d + '</svg>'; }
  var NAV_ICONS = { remake: icon('<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>'), shots: icon('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'),
    starters: icon('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'),
    assets: icon('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'), inspiration: icon('<path d="M6 4h12v16l-6-4-6 4z"/>'),
    style: icon('<path d="M6 4h12v16l-6-4-6 4z"/>'), avatar: icon('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>') };
  var PANEL_ICON = icon('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>');
  var TABS = ['Projects', 'Tasks', 'Characters', 'My voices', 'Upload history'];
  var MENU = ['My orders', 'Connections & API keys', 'Language', 'Theme', 'Help'];
  /* Saved and Mine are kept in this browser only (localStorage), shared with the Templates page */
  var LS_SAVED = 'syok_remake_saved', LS_USED = 'syok_remake_used';
  function lsIds(k) { try { var a = JSON.parse(window.localStorage.getItem(k) || '[]'); return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && /^[a-z0-9-]+$/.test(x); }) : []; } catch (e) { return []; } }
  function lsPut(k, a) { try { window.localStorage.setItem(k, JSON.stringify(a.slice(0, 200))); } catch (e) { /* storage off: nothing is kept */ } }
  function lsToggle(k, id) { var a = lsIds(k), i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else a.unshift(id); lsPut(k, a); }
  function lsFront(k, id) { var a = lsIds(k).filter(function (x) { return x !== id; }); a.unshift(id); lsPut(k, a); }
  var LS_LANG = 'syok_remake_script_lang';
  var LANGS = ['English', 'Bahasa Melayu', '\u4E2D\u6587 (Chinese)', 'Bahasa Indonesia', '\u65E5\u672C\u8A9E (Japanese)', '\uD55C\uAD6D\uC5B4 (Korean)', 'Espa\u00F1ol', 'Fran\u00E7ais', 'Portugu\u00EAs', 'T\u00FCrk\u00E7e'];
  var LS_KEYS = ['syok_access_token', 'syok_refresh_token', 'syok_token_expiry'];
  var FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function mount(container, deps) {
    deps = deps || {};
    /* Signed in (api given): no sample data anywhere, only the user's real remakes. Signed out: the labelled sample layout. */
    var real = !!(deps.api || deps.apiRaw) && !deps.sample;
    var data = deps.sample || (real ? REAL : SAMPLE);
    var ordersMod = deps.orders || (typeof window !== 'undefined' && window.SyokRemakeOrders) || null;
    var orders = [], curOrder = null;
    var uid = 'rmk' + Math.floor(Math.random() * 1e6);
    var state = {
      aspect: '9:16', length: 'auto', tab: 'Projects', favs: {},
      scenes: data.scenes.map(function (s) { return { time: s.time, state: s.state, redo: 2, kept: false }; })
    };
    var modal = null;
    var cleanups = [];

    function on(target, ev, fn, opts) {
      target.addEventListener(ev, fn, opts);
      cleanups.push(function () { target.removeEventListener(ev, fn, opts); });
    }

    /* ---------- markup ---------- */
    var navList = deps.layout === 'workspace' && typeof window !== 'undefined' && window.SyokExplainerRenderUI && window.SyokExplainerRender ? NAV.concat([['style', 'My style']]) : NAV;
    /* My avatar (src/avatarui.js) is offered on the workspace page only when its files are loaded */
    var AvatarUI = deps.layout === 'workspace' && typeof window !== 'undefined' && window.SyokAvatarUI || null, avatarUI = null, avatarHost = null;
    if (AvatarUI) navList = navList.concat([['avatar', 'My avatar']]);
    var navHtml = navList.map(function (n) {
      return '<button type="button" class="rmk-nav-btn" data-route="' + n[0] + '" title="' + n[1] + '">' + NAV_ICONS[n[0]] + '<span class="rmk-nav-label">' + n[1] + '</span></button>';
    }).join('');
    var taskHtml = data.tasks.map(function (t) {
      return '<li><a class="rmk-task-link" href="#/task/' + t.id + '" data-task="' + t.id + '">' +
        '<span class="rmk-dot rmk-s-' + t.status + '" aria-hidden="true"></span>' +
        '<span class="rmk-task-name">' + esc(t.name) + '</span>' +
        '<span class="rmk-sr">' + STATUS_LABEL[t.status] + '</span></a></li>';
    }).join('');
    var menuHtml = MENU.concat([(deps.api || deps.apiRaw) ? 'Log out' : 'Sign in']).map(function (m) { return '<button type="button" role="menuitem" data-menu="' + esc(m) + '">' + esc(m) + '</button>'; }).join('');

    /* Starter covers borrow the picture of a film style with a similar feel (just a look sample); the gradient stays behind as the fallback */
    var STARTER_LOOK = { 'Product spotlight': 'macbook-3d-showcase', 'Morning routine': 'teded-editorial-cutout', 'Before and after': 'finance-diorama-3d',
      'Street food tour': 'geohistory-map-chronicle', 'Tiny tutorial': 'anatomy-orbit-tutorial', 'Fitness reset': 'product-hunt-teaser',
      'Home makeover': 'realdata-3d-columns', 'Pet moments': 'illustrated-civilization-story' };
    function coverStyle(name) {
      var id = STARTER_LOOK[name];
      return id ? ' style="background-image:url(https://syok-labs.github.io/explainer-video/cards/' + id + '.webp),linear-gradient(145deg,var(--rmk-ph1),var(--rmk-ph2));background-size:cover;background-position:center"' : '';
    }
    var cardsHtml = data.starters.map(function (s, i) {
      return '<article class="rmk-card" data-i="' + i + '">' +
        '<div class="rmk-cover" aria-hidden="true"' + coverStyle(s[0]) + '><span class="rmk-count">' + esc(s[4]) + '</span>' +
        '<button type="button" class="rmk-btn rmk-sm rmk-primary rmk-use" data-use="' + i + '" aria-label="Use starter ' + esc(s[0]) + '">Use</button></div>' +
        '<button type="button" class="rmk-card-open" data-open="' + i + '" aria-haspopup="dialog">' + esc(s[0]) + '</button>' +
        '<p class="rmk-desc">' + esc(s[1]) + '</p>' +
        '<span class="rmk-author"><span>' + esc(s[2]) + '</span><span class="rmk-star" aria-hidden="true">★</span><span>' + s[3] + '<span class="rmk-sr"> stars</span></span></span>' +
        '</article>';
    }).join('');

    var tabsHtml = TABS.map(function (t) {
      return '<button type="button" role="tab" class="rmk-chip" data-tab="' + esc(t) + '" id="' + uid + '-tab-' + TABS.indexOf(t) + '" aria-controls="' + uid + '-tabpanel">' + esc(t) + '</button>';
    }).join('');

    var inspoHtml = data.inspiration.map(function (r) {
      return '<li class="rmk-li"><span class="rmk-ref-thumb" aria-hidden="true"></span><span class="rmk-li-t">' + esc(r[0]) +
        '<small>' + esc(r[1]) + ' · ' + esc(r[2]) + '</small></span><button type="button" class="rmk-btn rmk-sm" aria-label="Remake ' + esc(r[0]) + '">Remake</button></li>';
    }).join('');

    /* true preview = mounted with no deps at all (no api). In app mode the paid steps are the Final test card only
       (Remake and Approve and release are still preview buttons that send nothing), and it shows the cost first. */
    var isApp = !!(deps.api || deps.apiRaw);
    var PREVIEW_LINE = 'Preview: this is the layout with sample data. Nothing is generated or charged yet.';
    var APP_LINE = 'Free steps run on their own. Paid steps only run from the Final test card or from My shot list, after you confirm, and the cost is always shown first.';
    var MARK = '<img class="rmk-mark" src="' + esc(LOGO) + '" alt="" width="24" height="24">';
    var BARLINKS = [['Features', 'features'], ['How it works', 'how'], ['Open source', 'open-source'], ['FAQ', 'faq'], ['Your own keys', 'keys']];
    var SITE = 'https://syok-ai.com/syok-remake';
    var barHtml =
      '<button type="button" class="rmk-icon-btn rmk-burger" aria-label="Open menu" aria-controls="' + uid + '-side" aria-expanded="false">☰</button>' +
      '<a class="rmk-brand" href="' + SITE + '" target="_blank" rel="noopener noreferrer">' + MARK + 'Syok Remake</a>' +
      '<nav class="rmk-bar-nav" aria-label="Syok Remake site"><ul>' + BARLINKS.map(function (l) {
        return '<li><a href="' + SITE + '#' + l[1] + '" target="_blank" rel="noopener noreferrer">' + l[0] + '</a></li>';
      }).join('') + '</ul></nav>' +
      '<div class="rmk-bar-right"><span class="rmk-bar-chip" lang="en">EN</span>' +
      '<a class="rmk-bar-gh" href="https://github.com/syok-labs/syok-remake" target="_blank" rel="noopener noreferrer">GitHub</a></div>';
    var TILTS = [[4, 12, -9, '#7c3aed,#6366f1'], [17, 50, 6, '#a855f7,#ec4899'], [31, 8, -4, '#6366f1,#22d3ee'], [46, 56, 8, '#4c1d95,#a855f7'], [60, 10, -7, '#312e81,#7c3aed'], [74, 54, 5, '#c084fc,#6366f1'], [86, 14, 9, '#7c3aed,#6366f1']];
    var collageHtml = '<div class="rmk-collage" aria-hidden="true">' + TILTS.map(function (t) {
      return '<div class="rmk-tilt" style="left:' + t[0] + '%;top:' + t[1] + '%;transform:rotate(' + t[2] + 'deg)"><div class="rmk-tilt-img" style="background:linear-gradient(145deg,' + t[3] + ')"></div><i></i><i class="rmk-s"></i></div>';
    }).join('') + '</div>';

    /* Explainer film styles (metadata + links only, from explainer-video, MIT; see NOTICE.md). Optional: shown only when src/explainer-styles.js is loaded. */
    var EXS = (typeof window !== 'undefined' && window.SyokRemakeExplainerStyles) || [];
    var EXDEMO = 'https://syok-labs.github.io/explainer-video/demos/';
    var EXCARD = 'https://syok-labs.github.io/explainer-video/cards/';
    EXS = EXS.filter(function (x) { return x && /^[a-z0-9-]+$/.test(x.id) && typeof x.demo === 'string' && x.demo.indexOf(EXDEMO) === 0; });
    var exCats = []; EXS.forEach(function (x) { if (exCats.indexOf(x.category) < 0) exCats.push(x.category); });
    var exFound = 0;
    function exCards(cat, term, list) {
      var t = (term || '').trim().toLowerCase(), saved = lsIds(LS_SAVED);
      var keep = list === 'saved' ? saved : list === 'mine' ? lsIds(LS_USED) : null;
      var hit = EXS.filter(function (x) {
        return (!keep || keep.indexOf(x.id) >= 0) && (!cat || x.category === cat) &&
          (!t || (x.title + ' ' + x.tagline + ' ' + x.category + ' ' + x.id).toLowerCase().indexOf(t) >= 0);
      });
      if (keep) hit.sort(function (a, b) { return keep.indexOf(a.id) - keep.indexOf(b.id); });
      exFound = hit.length;
      return hit.map(function (x) {
        var on = saved.indexOf(x.id) >= 0;
        var dots = (x.palette || []).filter(function (c) { return /^#[0-9A-Fa-f]{6}$/.test(c); }).map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('');
        /* every style card shows its real card picture (from explainer-video). The colour strip only appears in place of a
           picture that cannot load, so a card is never blank. */
        return '<article class="rmk-wscard"><div class="rmk-wsimg"><img class="rmk-eximg" loading="lazy" alt="" src="' + EXCARD + esc(x.id) + '.webp" onerror="var p=this.nextElementSibling;if(p)p.hidden=false;this.remove()">' +
          '<div class="rmk-expal" aria-hidden="true" hidden>' + dots + '</div>' +
          '<button type="button" class="rmk-wssave" data-exsave="' + esc(x.id) + '" aria-pressed="' + on + '" aria-label="' + (on ? 'Remove from Saved: ' : 'Save the look ') + esc(x.title) + '">' + (on ? '\u2605' : '\u2606') + '</button>' +
          '<a class="rmk-wsprev" href="' + esc(x.demo) + '" target="_blank" rel="noopener noreferrer" aria-label="Preview ' + esc(x.title) + ' (opens its public demo page)">Preview</a>' +
          '<button type="button" class="rmk-wsuse" data-exuse="' + esc(x.id) + '" aria-label="Use the look ' + esc(x.title) + '">Use</button></div>' +
          '<h3>' + esc(x.title) + '</h3><p class="rmk-wsdesc">' + esc(x.tagline) + '</p>' +
          '<p class="rmk-wsby"><span class="rmk-wsav" aria-hidden="true">S</span>' + esc(x.category) + '</p></article>';
      }).join('') || '<p class="rmk-note">' + (t || cat ? 'No styles match.' : list === 'saved' ? 'Nothing saved yet. Press the star on a style to keep it here. Saved in this browser only.' :
        list === 'mine' ? 'No styles used yet. Styles you pick with Use show up here. Kept in this browser only.' : 'No styles match.') + '</p>';
    }
    var exHtml = EXS.length ? '<section class="rmk-ex rmk-wscomm" aria-labelledby="' + uid + '-h-ex"><h2 id="' + uid + '-h-ex">Explainer film styles</h2>' +
      '<p class="rmk-note">' + EXS.length + ' film looks from explainer-video (MIT, by Crazy Mei). Preview opens the style\u2019s public demo page. Use only notes it for your remake: nothing is generated or charged.</p>' +
      '<div class="rmk-wstop"><div class="rmk-wstabs" role="tablist" aria-label="Templates">' +
      '<button type="button" role="tab" aria-selected="true" class="rmk-wstab" data-wslist="">Community</button>' +
      '<button type="button" role="tab" aria-selected="false" class="rmk-wstab" data-wslist="saved">Saved</button>' +
      '<button type="button" role="tab" aria-selected="false" class="rmk-wstab" data-wslist="mine">Mine</button></div>' +
      '<input class="rmk-wssearch" type="search" aria-label="Search templates" placeholder="Search name, topic or ID"></div>' +
      '<div class="rmk-wschips" role="group" aria-label="Category"><button type="button" class="rmk-wschip" data-wscat="" aria-pressed="true">All</button>' +
      exCats.map(function (c) { return '<button type="button" class="rmk-wschip" data-wscat="' + esc(c) + '" aria-pressed="false">' + esc(c) + '</button>'; }).join('') + '</div>' +
      '<p class="rmk-note rmk-wscount" role="status" aria-live="polite"></p>' +
      '<div class="rmk-wsgrid"></div></section>' : '';

    container.innerHTML =
      '<div class="rmk-app" data-rmk-root>' +
      '<aside class="rmk-side" id="' + uid + '-side" aria-label="Syok Remake sidebar">' +
        '<div class="rmk-side-head"><button type="button" class="rmk-icon-btn rmk-collapse" aria-label="Hide sidebar" title="Hide sidebar (Ctrl+B)" aria-keyshortcuts="Control+B Meta+B">' + PANEL_ICON + '</button></div>' +
        '<nav class="rmk-nav" aria-label="Main">' + navHtml + '</nav>' +
        '<h2 class="rmk-tasks-h">All tasks</h2>' +
        '<ul class="rmk-tasks" aria-label="All tasks">' + taskHtml + '</ul>' +
        (real ? '<p class="rmk-note rmk-tasks-empty">No remakes yet. The ones you make are saved here.</p>' : '') +
        '<div class="rmk-acct-wrap">' +
          '<div class="rmk-menu" role="menu" aria-label="Account" hidden>' + menuHtml + '</div>' +
          '<button type="button" class="rmk-acct-btn" aria-haspopup="menu" aria-expanded="false" aria-label="Account menu">' +
          '<span class="rmk-avatar" aria-hidden="true">S</span><span class="rmk-acct-name">Account</span></button>' +
        '</div>' +
      '</aside>' +
      '<button type="button" class="rmk-scrim" aria-label="Close menu" tabindex="-1"></button>' +
      '<div class="rmk-col">' +
        '<header class="rmk-bar">' + barHtml + '</header>' +
        '<main class="rmk-main" id="' + uid + '-main" tabindex="-1">' +
          /* 1 remake */
          '<section class="rmk-panel rmk-home" data-panel="remake" aria-labelledby="' + uid + '-h-remake">' +
            '<div class="rmk-hero">' + collageHtml +
              '<div class="rmk-hero-in">' +
                '<p class="rmk-kicker">Preview</p>' +
                '<h1 class="rmk-h1" id="' + uid + '-h-remake">Turn a post you like into your own remake</h1>' +
                '<p class="rmk-sub">Paste a link. The check is free and plans the scenes. Anything paid runs on your own keys and asks you first.</p>' +
                '<ul class="rmk-plats" aria-label="Links it can read"><li>YouTube</li><li>TikTok</li><li>Instagram</li></ul>' +
                '<div class="rmk-herobar"><label class="rmk-sr" for="' + uid + '-link">Post link</label>' +
                '<input class="rmk-input rmk-link" id="' + uid + '-link" type="url" inputmode="url" autocomplete="off" placeholder="Paste a post link">' +
                '<button type="button" class="rmk-btn rmk-primary rmk-check" disabled>Check the link</button></div>' +
                '<p class="rmk-fileline">Have the video? <button type="button" class="rmk-file-btn">Use a video file (free)</button>' +
                '<input class="rmk-videofile" type="file" accept="video/*,image/*" hidden aria-label="Choose a video file or picture"></p>' +
                '<p class="rmk-ownlist">No link? <button type="button" class="rmk-ownlist-btn">Use my own shot list</button></p>' +
              '</div>' +
            '</div>' +
            '<p class="rmk-note rmk-modeline">' + (isApp ? APP_LINE : PREVIEW_LINE) + '</p>' +
            '<p class="rmk-note rmk-exchip" role="status" hidden><img class="rmk-exchip-i" alt="" width="64" height="86" hidden><span class="rmk-exchip-t"></span> <button type="button" class="rmk-btn rmk-sm rmk-exclear">Clear</button></p>' +
            '<div class="rmk-card-box">' +
              '<div class="rmk-ref-row"><span class="rmk-label">Reference</span><span class="rmk-ref-thumb rmk-ref-main" aria-hidden="true"></span>' +
              '<button type="button" class="rmk-btn rmk-sm rmk-addref">Add reference</button>' +
              '<input class="rmk-refile" type="file" accept="image/*" hidden aria-label="Choose a reference picture"></div>' +
              '<div class="rmk-face-host"></div>' +
              '<div class="rmk-row"><button type="button" class="rmk-btn rmk-character" aria-haspopup="listbox">Character</button></div>' +
              '<div class="rmk-row" role="group" aria-label="Aspect ratio"><span class="rmk-label">Aspect</span>' +
                ['9:16', '1:1', '16:9'].map(function (a) { return '<button type="button" class="rmk-chip" data-aspect="' + a + '" aria-pressed="false">' + a + '</button>'; }).join('') + '</div>' +
              '<div class="rmk-row" role="group" aria-label="Length"><span class="rmk-label">Length</span>' +
                ['auto', '15s', '30s'].map(function (a) { return '<button type="button" class="rmk-chip" data-length="' + a + '" aria-pressed="false">' + a + '</button>'; }).join('') + '</div>' +
              '<form class="rmk-keyform" hidden aria-label="Connect your Apify token">' +
                '<label class="rmk-label" for="' + uid + '-apify">Your Apify token</label>' +
                '<input class="rmk-input rmk-keyinput" id="' + uid + '-apify" type="password" autocomplete="off" spellcheck="false" placeholder="Paste your Apify token">' +
                '<div class="rmk-row"><button type="submit" class="rmk-btn rmk-primary rmk-keysave">Save token</button>' +
                '<a class="rmk-keylink" href="https://console.apify.com/account/integrations" target="_blank" rel="noopener noreferrer">Where do I find it?</a></div>' +
                '<p class="rmk-note rmk-keynote">Your own Apify account pays for each read (the free plan includes about $5 a month). Set a usage limit in Apify first. Syok checks the token with a free call and stores it encrypted.</p>' +
              '</form>' +
              '<p class="rmk-note rmk-keybooknote">Keys for link reading (Apify) and memory (Hindsight) are kept in your Key book (Settings).</p>' +
            '</div>' +
            '<div class="rmk-modes" role="group" aria-label="Mode">' +
              ['Remake a video', 'Create from an idea', 'Swap the character'].map(function (m, i) { return '<button type="button" class="rmk-chip" data-mode="' + i + '" aria-pressed="' + (i === 0) + '">' + m + '</button>'; }).join('') + '</div>' +
            '<p class="rmk-status" role="status" aria-live="polite"></p>' +
            '<div class="rmk-refs" hidden>' +
              '<button type="button" class="rmk-btn rmk-getframes">Get reference frames</button>' +
              '<button type="button" class="rmk-btn rmk-primary rmk-social" hidden>Read this video with my Apify account</button>' +
              '<p class="rmk-note rmk-socialnote" hidden>Your own Apify account fetches the video and pays for it from your Apify credit. The Apify run is capped at US$0.05 a press; Apify may also bill a little extra to store and send the video file. Frames are then taken in this browser. Only use videos you have the right to use.</p>' +
              '<p class="rmk-note rmk-framesnote">Opens the video page in your own cloud browser and takes a few pictures of it. It uses a few of your free cloud-browser minutes. The video file and its sound are not downloaded.</p>' +
              '<div class="rmk-strip" aria-label="Reference frames"></div>' +
              '<p class="rmk-plan"></p>' +
              '<div class="rmk-memory" hidden>' +
                '<h2 class="rmk-label">Memory (Hindsight)</h2>' +
                '<p class="rmk-note rmk-memstatus" role="status" aria-live="polite">Optional. Uses your own Hindsight key from the Key book. Nothing runs until you press a button.</p>' +
                '<div class="rmk-row"><button type="button" class="rmk-btn rmk-memshow">Show what Remake remembers</button>' +
                '<button type="button" class="rmk-btn rmk-memremember">Remember this plan</button></div>' +
                '<div class="rmk-row rmk-memconfirm" hidden><button type="button" class="rmk-btn rmk-primary rmk-memyes">Yes, store it (under 1 cent)</button></div>' +
                '<ul class="rmk-list rmk-memnotes" aria-label="Remembered notes"></ul>' +
              '</div>' +
            '</div>' +
            '<details class="rmk-final">' +
              '<summary class="rmk-label">Final test (one small paid test)</summary>' +
              '<p class="rmk-note">Your own short clip and one character picture. Nothing paid runs until you tick the box and press the button.</p>' +
              '<div class="rmk-final-conn" hidden><p class="rmk-note rmk-final-conn-text" role="status" aria-live="polite"></p>' +
                '<div class="rmk-row rmk-final-conn-actions" hidden><a class="rmk-btn rmk-sm" href="/app/?lib=syok-swap" target="_blank" rel="noopener">Open Syok Swap (new tab)</a>' +
                '<button type="button" class="rmk-btn rmk-sm rmk-final-conn-again">Check again</button></div></div>' +
              '<label class="rmk-field">Your source clip<input type="file" class="rmk-final-clip" accept="video/*"></label>' +
              '<label class="rmk-field">Character picture<input type="file" class="rmk-final-photo" accept="image/*"></label>' +
              '<label class="rmk-check"><input type="checkbox" class="rmk-final-wan"> Also make one 5 s Wan 720P clip first (about $0.18)</label>' +
              '<ul class="rmk-list rmk-final-cost" aria-label="What this costs"></ul>' +
              '<label class="rmk-check"><input type="checkbox" class="rmk-final-consent"> I understand this spends my own Alibaba and Modal credits. <span class="rmk-final-consent-cost"></span></label>' +
              '<div class="rmk-row"><button type="button" class="rmk-btn rmk-primary rmk-final-run" disabled>Run the final test</button></div>' +
              '<p class="rmk-note rmk-final-note" role="status" aria-live="polite"></p>' +
              '<ul class="rmk-list rmk-final-steps" aria-label="Progress"></ul>' +
              '<p class="rmk-note rmk-final-err" role="alert"></p>' +
              '<video class="rmk-final-video" controls playsinline hidden></video>' +
            '</details>' +
          '</section>' +
          /* own shot list */
          '<section class="rmk-panel" data-panel="shots" aria-labelledby="' + uid + '-h-shots" hidden>' +
            '<h1 class="rmk-h1" id="' + uid + '-h-shots">My shot list</h1><div class="rmk-sl-host"></div></section>' +
          /* 2 starters */
          '<section class="rmk-panel" data-panel="starters" aria-labelledby="' + uid + '-h-starters" hidden>' +
            '<h1 class="rmk-h1" id="' + uid + '-h-starters">Templates</h1>' + (cardsHtml ? '<div class="rmk-grid">' + cardsHtml + '</div>' : '') + exHtml + '</section>' +
          /* 3 assets */
          '<section class="rmk-panel" data-panel="assets" aria-labelledby="' + uid + '-h-assets" hidden>' +
            '<h1 class="rmk-h1" id="' + uid + '-h-assets">My assets</h1>' +
            '<p class="rmk-note">Stored in your own cloud storage</p>' +
            '<div class="rmk-tabs" role="tablist" aria-label="Asset types">' + tabsHtml + '</div>' +
            '<div class="rmk-tabpanel" role="tabpanel" id="' + uid + '-tabpanel" tabindex="0"></div></section>' +
          /* 4 inspiration */
          '<section class="rmk-panel" data-panel="inspiration" aria-labelledby="' + uid + '-h-inspiration" hidden>' +
            '<h1 class="rmk-h1" id="' + uid + '-h-inspiration">My inspiration</h1>' +
            '<div class="rmk-tools"><input class="rmk-input" type="search" aria-label="Search saved links" placeholder="Search saved links">' +
            '<select class="rmk-select" aria-label="Date filter"><option>Any date</option><option>Last 7 days</option><option>Last 30 days</option></select>' +
            '<select class="rmk-select" aria-label="Platform"><option>All platforms</option><option>Video sites</option><option>Photo sites</option></select>' +
            '<button type="button" class="rmk-btn">Import links</button></div>' +
            '<ul class="rmk-list rmk-inspo-list">' + inspoHtml + '</ul>' +
            (real ? '<p class="rmk-note rmk-inspo-empty">No links yet. Every link you check on the Remake page is kept here.</p>' : '') + '</section>' +
          /* 5 task */
          '<section class="rmk-panel" data-panel="task" aria-labelledby="' + uid + '-h-task" hidden>' +
            '<div class="rmk-task-head"><h1 class="rmk-h1" id="' + uid + '-h-task"></h1><span class="rmk-pill rmk-task-status"></span></div>' +
            '<div class="rmk-order-info" hidden></div>' +
            '<ol class="rmk-timeline" aria-label="Scenes"></ol>' +
            '<button type="button" class="rmk-btn rmk-primary rmk-approve" disabled>Approve and release</button>' +
            '<p class="rmk-status rmk-task-msg" role="status" aria-live="polite"></p></section>' +
        '</main>' +
      '</div>' +
      '<div class="rmk-overlay" hidden></div>' +
      '</div>';

    var app = container.querySelector('[data-rmk-root]');
    var q = function (sel, r) { return (r || app).querySelector(sel); };
    var qa = function (sel, r) { return Array.prototype.slice.call((r || app).querySelectorAll(sel)); };
    var overlay = q('.rmk-overlay'), filmUI = null;
    app.classList.add('rmk-light'); /* light by default, like Claude; Account > Theme switches to dark */
    var header = !!deps.header; /* the host page draws the shared Syok header: no top bar or show/hide button of our own */
    if (header) app.classList.add('rmk-hdr');
    /* tells the host that the place, the pane or the theme changed */
    function moved() { if (deps.onPlace) { try { deps.onPlace(); } catch (e) { /* the header must never break the tool */ } } }
    /* Workspace layout (Popost-style tool page, syok-ai.com/syok-remake/workspace/): one slim bar, a big heading and one big prompt card.
       Only a look: the same elements, handlers and rules as the app layout. The app keeps its own layout (deps.layout is not set there). */
    if (deps.layout === 'workspace') {
      app.classList.add('rmk-ws', 'rmk-light');
      var wsH = q('.rmk-h1'); if (wsH) wsH.textContent = 'Let\u2019s remake a viral video';
      var wsB = q('.rmk-check'); if (wsB) wsB.setAttribute('aria-label', 'Check the link');
      /* the sidebar stays open on a wide screen (Popost-style); on a phone it is the off-canvas menu again */
      var wsBar = q('.rmk-bar .rmk-burger'); if (wsBar) wsBar.classList.add('rmk-ws-burger');
      /* the extra controls move into one "Options" row under the prompt card, the way the card keeps them tidy */
      var wsHome = q('[data-panel="remake"]'), wsBox = q('.rmk-card-box'), wsModes = q('.rmk-modes'), wsHero = q('.rmk-hero');
      if (wsHome && wsBox && wsModes && wsHero) {
        var wsOpts = document.createElement('details'); wsOpts.className = 'rmk-ws-opts';
        wsOpts.innerHTML = '<summary>Character, size and length</summary>';
        wsOpts.appendChild(wsBox); wsOpts.appendChild(wsModes);
        wsHero.parentNode.insertBefore(wsOpts, wsHero.nextSibling);
        /* the token form must be seen when a link asks for it, so it does not stay inside the closed fold */
        var wsKey = q('.rmk-keyform'); if (wsKey) wsOpts.parentNode.insertBefore(wsKey, wsOpts.nextSibling);
      }
      /* My style: the Render panel (free MP4 from a film style on the user's own GitHub Actions; token kept in memory only) */
      if (navList.some(function (n) { return n[0] === 'style'; })) {
        var stPanel = document.createElement('section'); stPanel.className = 'rmk-panel'; stPanel.setAttribute('data-panel', 'style'); stPanel.hidden = true;
        stPanel.setAttribute('aria-labelledby', uid + '-h-style');
        stPanel.innerHTML = '<h1 class="rmk-h1" id="' + uid + '-h-style">My Style</h1>';
        q('.rmk-main').appendChild(stPanel);
        try {
          var rnHost = document.createElement('div'); stPanel.appendChild(rnHost);
          window.SyokExplainerRenderUI.mount(rnHost, { styles: EXS, deps: deps, preselect: new URLSearchParams(location.search).get('style') });
        } catch (e) { /* the panel is optional: the page works without it */ }
      }
      if (AvatarUI) {
        var avPanel = document.createElement('section'); avPanel.className = 'rmk-panel'; avPanel.setAttribute('data-panel', 'avatar'); avPanel.hidden = true;
        avPanel.setAttribute('aria-label', 'My avatar');
        avatarHost = document.createElement('div'); avPanel.appendChild(avatarHost); q('.rmk-main').appendChild(avPanel);
      }
      if (wsHome && wsBox) { homeLayout(wsHome, wsOpts); tidyHome(wsHome); }
      if (wsHome) filmHome(wsHome);
    }

    /* The three-step film screen (src/filmui.js) replaces the old check, options and Final test controls on the workspace page.
       The link box and status line are MOVED into it, so the trending list, a link from the front page and saved remakes keep using them. */
    function filmHome(home) {
      var W = typeof window !== 'undefined' ? window : {}, UI = deps.filmUI || W.SyokRemakeFilmUI, FM = deps.film || W.SyokRemakeFilm, MK = deps.filmMake || W.SyokRemakeFilmMake, MX = deps.muxer || W.Mp4Muxer;
      var om = deps.orders || W.SyokRemakeOrders, rd = deps.linkReader || W.SyokRemakeLinkReader;
      if (!UI || !FM || !MK || !MX || !deps.api) return;
      var col = q('.rmk-hm-main', home) || home, linkEl = q('.rmk-link', home), st = q('.rmk-status', home), h1 = q('.rmk-h1', home);
      Array.prototype.slice.call(col.children).forEach(function (el) { el.hidden = true; });
      var fin = q('.rmk-final', home); if (fin) fin.classList.add('rmk-gone');
      var box = document.createElement('div'), hostEl = document.createElement('div'); box.className = 'rmk-film-wrap';
      box.appendChild(h1); box.appendChild(hostEl); col.insertBefore(box, col.firstChild);
      filmUI = UI.mount(hostEl, { api: deps.api, link: linkEl, status: st, reader: rd, film: FM, make: MK, real: deps.realFilm || W.SyokRemakeRealFilm, muxer: MX, voice: deps.filmVoice || W.SyokRemakeFilmVoice, langs: LANGS, lang: function () { return scriptLang(); },
        fetch: deps.fetch || (W.fetch && W.fetch.bind(W)), orders: real && deps.apiRaw ? om : null,
        saveOrder: function (o) { return saveOrder(o); }, saveOpen: real && deps.apiRaw && om && om.saveOpen ? function (w, leaving) { return om.saveOpen(deps.apiRaw, w, leaving); } : null,
        saveVideo: real && deps.apiRaw && om ? function (id, blob) { return om.saveVideo(deps.apiRaw, id, blob); } : null,
        dropVideo: function (fid) { return om.drop(deps.apiRaw, fid); } });
    }

    /* Workspace Home shows each control once: the toolbar in the link box covers the file, shot list and character buttons.
       The elements stay in the page (the menu and toolbar use them); only the second copy is hidden. */
    function tidyHome(home) {
      ['.rmk-fileline', '.rmk-ownlist', '.rmk-character', '.rmk-modes', '.rmk-keybooknote'].forEach(function (sel) {
        var el = q(sel, home); if (el) el.hidden = true;
      });
      var note = q('.rmk-modeline', home); note.parentNode.appendChild(note); /* last, under the folds */
      /* Aspect and Length as two small dropdowns; they press the (hidden) chips, so there is one place that sets the value */
      var picks = document.createElement('div'); picks.className = 'rmk-ws-picks';
      ['aspect', 'length'].forEach(function (kind) {
        var chips = Array.prototype.slice.call(home.querySelectorAll('[data-' + kind + ']'));
        if (!chips.length) return;
        var wrap = document.createElement('label'); wrap.className = 'rmk-ws-pick';
        var name = document.createElement('span'); name.textContent = kind === 'aspect' ? 'Aspect' : 'Length';
        var sel = document.createElement('select'); sel.className = 'rmk-ws-' + kind;
        chips.forEach(function (c) { var o = document.createElement('option'); o.value = c.getAttribute('data-' + kind); o.textContent = o.value; sel.appendChild(o); });
        on(sel, 'change', function () { chips.forEach(function (c) { if (c.getAttribute('data-' + kind) === sel.value) c.click(); }); });
        wrap.appendChild(name); wrap.appendChild(sel); picks.appendChild(wrap);
        chips[0].parentNode.hidden = true;
      });
      var refRow = q('.rmk-ref-row', home); refRow.parentNode.insertBefore(picks, refRow.nextSibling);
      var label = q('.rmk-ref-row .rmk-label', home); if (label) label.textContent = 'Character picture';
      if (isApp) q('.rmk-modeline', home).textContent = 'Nothing paid runs until you confirm it, and the cost is shown first.' +
        (savesVideo() ? ' Videos you add are saved to your Syok storage (up to 90 MB).' : '');
      q('.rmk-socialnote', home).textContent = 'Uses your own Apify account and credit: each run is capped at US$0.05, and Apify may add a little for storing and sending the video. Only use videos you have the right to use.';
      var mem = q('.rmk-memory', home), fold = document.createElement('details');
      fold.className = 'rmk-ws-mem';
      fold.innerHTML = '<summary class="rmk-label">Memory (optional)</summary>';
      q('h2', mem).remove();
      while (mem.firstChild) fold.appendChild(mem.firstChild);
      mem.appendChild(fold);
    }

    /* the same condition as the save itself: a signed-in page with storage and the orders module */
    function savesVideo() { return !!(real && deps.apiRaw && (deps.orders || (typeof window !== 'undefined' && window.SyokRemakeOrders))); }

    /* Home on the workspace page: the toolbar inside the link box and the "trending" column beside it */
    function homeLayout(home, opts) {
      var bar = q('.rmk-herobar', home); if (!bar) return;
      var tb = document.createElement('div'); tb.className = 'rmk-tb';
      tb.innerHTML = '<button type="button" class="rmk-tb-btn rmk-tb-plus" data-tb="plus" aria-label="Add your own video or picture" title="Add your own video or picture">+</button>' +
        '<span class="rmk-tb-src"><button type="button" class="rmk-tb-btn" data-tb="source" aria-haspopup="menu" aria-expanded="false">' + icon('<path d="M9 8H7a4 4 0 0 0 0 8h2M15 8h2a4 4 0 0 1 0 8h-2M8 12h8"/>') + 'Reference sources <b aria-hidden="true">*</b></button>' +
        '<span class="rmk-tb-menu" role="menu" aria-label="Reference sources" hidden>' +
          '<button type="button" role="menuitem" data-src="link">Paste a post link</button>' +
          '<button type="button" role="menuitem" data-src="file">Use my own video file (free' + (savesVideo() ? ', saved to your Syok storage, up to 90 MB' : '') + ')</button>' +
          '<button type="button" role="menuitem" data-src="inspiration">Pick from My inspiration</button>' +
          (deps.shotListUI || (typeof window !== 'undefined' && window.SyokRemakeShotListUI) ? '<button type="button" role="menuitem" data-src="shots">Use my own shot list</button>' : '') + '</span></span>' +
        '<button type="button" class="rmk-tb-btn" data-tb="character">' + icon('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 15-5 16 0"/>') + 'Character</button>' +
        '<button type="button" class="rmk-tb-btn" data-tb="auto">' + icon('<path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M8 15v4"/>') + '<span class="rmk-tb-sum"></span></button>';
      bar.appendChild(tb);
      var menuEl = tb.querySelector('.rmk-tb-menu'), srcBtn = tb.querySelector('[data-tb="source"]');
      function srcMenu(open) { menuEl.hidden = !open; srcBtn.setAttribute('aria-expanded', String(open)); }
      function showOption(sel) {
        if (!opts) return;
        opts.open = true;
        var el = q(sel, opts); if (!el) return;
        if (el.scrollIntoView) el.scrollIntoView({ block: 'center' });
        el.focus({ preventScroll: true });
      }
      on(tb, 'click', function (e) {
        var src = e.target.closest('[data-src]');
        if (src) {
          srcMenu(false);
          var k = src.getAttribute('data-src');
          if (k === 'link') q('.rmk-link').focus(); else if (k === 'file') q('.rmk-videofile').click(); else go(k);
          return;
        }
        var btn = e.target.closest('[data-tb]'); if (!btn) return;
        var what = btn.getAttribute('data-tb');
        if (what !== 'source') srcMenu(false);
        if (what === 'plus') q('.rmk-videofile').click();
        else if (what === 'source') srcMenu(menuEl.hidden);
        else if (what === 'character') showOption('.rmk-addref');
        else showOption('.rmk-ws-aspect');
      });
      on(document, 'click', function (e) { if (!menuEl.hidden && !e.target.closest('.rmk-tb-src')) srcMenu(false); });
      on(document, 'keydown', function (e) { if (e.key === 'Escape' && !menuEl.hidden) { srcMenu(false); srcBtn.focus(); } });

      var col = document.createElement('div'); col.className = 'rmk-hm-main';
      while (home.firstChild) col.appendChild(home.firstChild);
      home.appendChild(col);
      home.classList.add('rmk-hm');
      trendColumn(home);
    }

    /* "What's trending now": a list a weekly job writes (deps.trendingUrl). Only shown when the host gives the address.
       Every link and picture address is checked against the platforms' own hosts before it is used. */
    function trendColumn(home) {
      if (!deps.trendingUrl) return;
      var NAMES = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram' };
      var LINKS = { youtube: /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//, tiktok: /^https:\/\/(www\.)?tiktok\.com\//, instagram: /^https:\/\/(www\.)?instagram\.com\// };
      var PICS = /^https:\/\/([a-z0-9-]+\.)*(ytimg\.com|tiktokcdn\.com|tiktokcdn-us\.com|cdninstagram\.com|fbcdn\.net|raw\.githubusercontent\.com)\//;
      var AVATARS = /^https:\/\/yt3\.(ggpht|googleusercontent)\.com\//;
      var box = document.createElement('aside'); box.className = 'rmk-trend'; box.setAttribute('aria-label', 'What is trending now');
      box.innerHTML = '<button type="button" class="rmk-tr-h" aria-expanded="true">Whats Trending Now <span aria-hidden="true">\u25BE</span></button>' +
        '<div class="rmk-tr-body"><div class="rmk-tr-chips" role="group" aria-label="Platform">' +
        Object.keys(NAMES).map(function (k, i) { return '<button type="button" class="rmk-tr-chip" data-plat="' + k + '" aria-pressed="' + (i === 0) + '">' + NAMES[k] + '</button>'; }).join('') +
        '</div><p class="rmk-note rmk-tr-note" role="status">Loading the list\u2026</p><div class="rmk-tr-grid"></div>' +
        '<p class="rmk-note rmk-tr-legal" hidden>Data from YouTube. <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">YouTube Terms</a> \u00b7 <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google Privacy Policy</a></p></div>';
      home.appendChild(box);
      /* picks.txt: one link per line. Only the video id is taken from a line, and the player address is built here. */
      var picks = null;
      var PICK = {
        tiktok: [/^https:\/\/(?:www\.)?tiktok\.com\/(@[A-Za-z0-9._]{1,40})\/video\/(\d{5,25})(?:[\/?#]\S*)?$/, function (m) { return { url: 'https://www.tiktok.com/' + m[1] + '/video/' + m[2], embed: 'https://www.tiktok.com/player/v1/' + m[2] }; }],
        instagram: [/^https:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9._]{1,40}\/)?(reel|reels|p)\/([A-Za-z0-9_-]{5,40})(?:[\/?#]\S*)?$/, function (m) { var k = m[1] === 'p' ? 'p' : 'reel'; return { url: 'https://www.instagram.com/' + k + '/' + m[2] + '/', embed: 'https://www.instagram.com/' + k + '/' + m[2] + '/embed/' }; }]
      };
      function parsePicks(text) {
        var out = { tiktok: [], instagram: [] }, seen = {};
        String(text || '').split('\n').forEach(function (line) {
          Object.keys(PICK).forEach(function (k) {
            var m = PICK[k][0].exec(line.trim()); if (!m) return;
            var x = PICK[k][1](m); if (seen[x.url] || out[k].length >= 8) return;
            seen[x.url] = 1; out[k].push(x);
          });
        });
        return out;
      }
      function paintPicks() {
        var list = picks ? picks[plat] : [];
        note.textContent = !picks ? 'Loading the list\u2026' : list.length ? 'Our picks, shown in ' + NAMES[plat] + '\u2019s own player.' : 'No ' + NAMES[plat] + ' picks yet.';
        box.querySelector('.rmk-tr-legal').hidden = true;
        grid.className = 'rmk-tr-grid rmk-tr-picks';
        if (fitter) fitter.disconnect();
        grid.innerHTML = list.map(function (x, i) {
          return '<article class="rmk-tr-card"><div class="rmk-tr-frame"><iframe class="rmk-tr-embed rmk-tr-' + plat + '" src="' + esc(x.embed) + '" title="' + NAMES[plat] + ' pick ' + (i + 1) + '" loading="lazy" allow="fullscreen" ' + (plat === 'instagram' ? 'scrolling="no" ' : '') +
            'sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>' +
            '<button type="button" class="rmk-btn rmk-sm rmk-tr-use" data-url="' + esc(x.url) + '" aria-label="Remake ' + NAMES[plat] + ' pick ' + (i + 1) + '">Remake this</button></article>';
        }).join('');
        Array.prototype.forEach.call(grid.querySelectorAll('.rmk-tr-frame'), function (fr) { fitEmbed(fr); if (fitter) fitter.observe(fr); });
      }
      /* The platforms' players will not draw below about 325px wide, so each is drawn at that size and scaled into a YouTube-sized card.
         TikTok is fitted whole (nothing cut); Instagram fills the width and its lower text is cut off. */
      function fitEmbed(frame) {
        var f = frame.firstChild, w = frame.clientWidth, h = frame.clientHeight;
        if (!w || !h) return;
        var tt = f.classList.contains('rmk-tr-tiktok'), k = tt ? Math.min(w / 325, h / 578) : w / 326;
        var fw = tt ? 325 : 326, fh = tt ? 578 : Math.ceil(h / k);
        f.style.width = fw + 'px'; f.style.height = fh + 'px';
        f.style.transform = 'translateX(' + ((w - fw * k) / 2) + 'px) scale(' + k + ')';
      }
      var fitter = window.ResizeObserver ? new window.ResizeObserver(function (es) { es.forEach(function (e) { fitEmbed(e.target); }); }) : null;
      var data = null, plat = 'youtube', grid = box.querySelector('.rmk-tr-grid'), note = box.querySelector('.rmk-tr-note');
      var body = box.querySelector('.rmk-tr-body'), head = box.querySelector('.rmk-tr-h');
      function num(n) { n = Number(n); if (!(n >= 0) || !isFinite(n)) return ''; return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n)); }
      function items(k) {
        /* a list older than 30 days is not shown (YouTube's storage limit), for example when the weekly job stopped */
        var at = data ? Date.parse(data.updated) : NaN;
        var a = data && Array.isArray(data[k]) && Date.now() - at < 30 * 864e5 ? data[k] : [];
        return a.filter(function (x) { return x && typeof x.url === 'string' && LINKS[k].test(x.url) && typeof x.thumb === 'string' && PICS.test(x.thumb); }).slice(0, 30);
      }
      function paint() {
        if (plat !== 'youtube') { paintPicks(); return; }
        grid.className = 'rmk-tr-grid';
        var list = items(plat), day = data && typeof data.updated === 'string' && /^\d{4}-\d{2}-\d{2}/.test(data.updated) ? data.updated.slice(0, 10) : '';
        note.textContent = list.length ? 'Most viewed short videos of the past week. Updated weekly' + (day ? ', last on ' + day : '') + '.'
          : 'No YouTube list yet. It appears after the weekly update has run.';
        box.querySelector('.rmk-tr-legal').hidden = !list.length;
        grid.innerHTML = list.map(function (x) {
          var title = String(x.title || NAMES[plat] + ' video').slice(0, 140), views = num(x.views), likes = num(x.likes);
          return '<article class="rmk-tr-card"><a class="rmk-tr-pic" href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer" aria-label="Watch ' + esc(title) + ' on ' + NAMES[plat] + '">' +
            '<img loading="lazy" referrerpolicy="no-referrer" alt="" src="' + esc(x.thumb) + '">' + (views ? '<span class="rmk-tr-views">\u25B7 ' + views + '</span>' : '') + '</a>' +
            '<h3>' + esc(title) + '</h3><p class="rmk-tr-by">' + (typeof x.avatar === 'string' && AVATARS.test(x.avatar) ? '<img loading="lazy" referrerpolicy="no-referrer" alt="" src="' + esc(x.avatar) + '">' : '') + '<span>' + esc(String(x.author || '').slice(0, 60)) + '</span>' + (likes ? '<span>\u2661 ' + likes + '</span>' : '') + '</p>' +
            '<button type="button" class="rmk-btn rmk-sm rmk-tr-use" data-url="' + esc(x.url) + '" aria-label="Remake ' + esc(title) + '">Remake this</button></article>';
        }).join('');
      }
      on(box, 'click', function (e) {
        if (e.target.closest('.rmk-tr-h')) { body.hidden = !body.hidden; head.setAttribute('aria-expanded', String(!body.hidden)); return; }
        var c = e.target.closest('[data-plat]');
        if (c) { plat = c.getAttribute('data-plat'); qa('[data-plat]', box).forEach(function (b) { b.setAttribute('aria-pressed', String(b === c)); }); if (plat !== 'youtube' || data) paint(); return; }
        var u = e.target.closest('.rmk-tr-use'); if (!u) return;
        var input = q('.rmk-link'); input.value = u.getAttribute('data-url'); input.dispatchEvent(new Event('input', { bubbles: true }));
        input.scrollIntoView({ block: 'center' }); if (filmUI) filmUI.linkArrived(); else input.focus({ preventScroll: true });
      });
      (deps.fetch || window.fetch.bind(window))(deps.trendingUrl, { credentials: 'omit' })
        .then(function (r) { if (!r.ok) throw new Error('none'); return r.json(); })
        .then(function (j) { data = j || {}; if (plat === 'youtube') paint(); }, function () { data = {}; if (plat === 'youtube') paint(); });
      if (!deps.picksUrl) picks = parsePicks('');
      else (deps.fetch || window.fetch.bind(window))(deps.picksUrl, { credentials: 'omit', cache: 'no-cache' })
        .then(function (r) { if (!r.ok) throw new Error('none'); return r.text(); })
        .then(function (t) { picks = parsePicks(t); if (plat !== 'youtube') paint(); }, function () { picks = parsePicks(''); if (plat !== 'youtube') paint(); });
    }
    var link = q('.rmk-link');
    var check = q('.rmk-check');
    var statusEl = q('[data-panel="remake"] .rmk-status');
    var acctBtn = q('.rmk-acct-btn');
    var menu = q('.rmk-menu');
    var burger = q('.rmk-burger');

    /* ---------- routing ---------- */
    function parseRoute() {
      var h = (location.hash || '').replace(/^#\/?/, '');
      var parts = h.split('/');
      var name = parts[0] || 'remake';
      if (name === 'task') return { name: 'task', id: /^r[a-z0-9]{6,20}$/.test(parts[1] || '') ? parts[1] : (parseInt(parts[1], 10) || 1) };
      if (navList.some(function (n) { return n[0] === name; })) return { name: name };
      return { name: 'remake' };
    }
    /* ---------- real remakes (signed in): list, pictures and the order page all come from the saved orders ---------- */
    function orderThumb(o) { var t = ordersMod.thumb(o); return t ? '<img class="rmk-ref-thumb rmk-order-thumb" alt="" loading="lazy" src="' + esc(t) + '">' : ''; }
    function paintOrders() {
      if (!real || !ordersMod) return;
      var r = parseRoute();
      q('.rmk-tasks').innerHTML = orders.map(function (o) {
        return '<li><a class="rmk-task-link" href="#/task/' + o.id + '" data-task="' + o.id + '"' + (r.name === 'task' && r.id === o.id ? ' aria-current="page"' : '') + '>' +
          '<span class="rmk-dot rmk-s-' + (o.status === 'planned' || o.status === 'made' ? 'done' : 'checking') + '" aria-hidden="true"></span>' +
          '<span class="rmk-task-name">' + esc(o.title) + '</span><span class="rmk-sr">' + esc(ordersMod.statusLabel(o)) + '</span></a></li>';
      }).join('');
      q('.rmk-tasks-empty').hidden = orders.length > 0;
      moved(); /* a remake's name may have just arrived */
      q('.rmk-inspo-list').innerHTML = orders.map(function (o) {
        return '<li class="rmk-li">' + orderThumb(o) + '<span class="rmk-li-t">' + esc(o.title) + '<small>' + (o.link ? esc(o.link.replace(/^https:\/\/(www\.)?/, '').slice(0, 60)) + ' \u00B7 ' + esc(o.platform) : o.film ? 'Your own idea' : o.platform === 'avatar' ? 'My avatar, marked AI' : 'Your video file') + '</small></span>' +
          '<a class="rmk-btn rmk-sm" href="#/task/' + o.id + '" aria-label="Open remake ' + esc(o.title) + '">Open</a></li>';
      }).join('');
      q('.rmk-inspo-empty').hidden = orders.length > 0;
      if (typeof renderTabs === 'function') renderTabs();
      if (r.name === 'task') renderTask(r.id);
    }
    function loadOrders() {
      if (!real || !ordersMod || !deps.apiRaw) return Promise.resolve();
      return ordersMod.list(deps.apiRaw, deps.fetch || window.fetch.bind(window)).then(function (a) { orders = a; paintOrders(); }, function (e) {
        var em = q('.rmk-tasks-empty'); if (em) { em.hidden = false; em.textContent = String((e && e.message) || 'Could not load your remakes.').slice(0, 160); }
      });
    }
    function saveOrder(o) {
      if (!real || !ordersMod || !deps.apiRaw || !o) return Promise.resolve(null);
      orders = [o].concat(orders.filter(function (x) { return x.id !== o.id; })); curOrder = o; paintOrders();
      return ordersMod.save(deps.apiRaw, o).then(function () { return o; }, function (e) {
        statusEl.textContent += ' This remake could not be saved to your storage: ' + String((e && e.message) || 'unknown error').slice(0, 140);
        return null;
      });
    }
    /* a film made with the three steps: watch, download, change the words, delete */
    function filmOrder(o, info, tl) {
      tl.innerHTML = '';
      info.innerHTML = (o.video ? '<video class="rmk-order-video" controls playsinline preload="metadata" src="' + esc(o.video.url) + '#t=0.001"></video>' : '') +
        '<p class="rmk-note">' + ordersMod.clock(o.durationSec) + ' long' + (o.link ? ' \u00B7 <a href="' + esc(o.link) + '" target="_blank" rel="noopener noreferrer">Open the original</a>' : '') + (o.video ? '' : ' \u00B7 The words are saved. The video is not made yet.') + '</p>' +
        '<p class="rmk-row">' + (o.video ? '<button type="button" class="rmk-btn rmk-primary rmk-order-down">Download MP4</button> ' : '') + '<button type="button" class="rmk-btn rmk-order-words">Change the words</button> <button type="button" class="rmk-btn rmk-order-del">Delete this remake</button></p>' +
        (o.video ? '<p class="rmk-note">Anyone you give the video\u2019s web address to can watch it.</p>' : '');
      var dl = q('.rmk-order-down', info);
      if (dl) dl.onclick = function () {
        dl.disabled = true;
        (deps.fetch || window.fetch.bind(window))(o.video.url).then(function (r) { if (!r.ok) throw new Error('no file'); return r.blob(); }).then(function (b) {
          var a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = (o.title.replace(/[^\w .-]+/g, '').trim().slice(0, 50) || 'My video') + '.mp4'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
        }).catch(function () { q('.rmk-task-msg').textContent = 'The saved video could not be downloaded. Press play, or try again in a minute.'; }).then(function () { dl.disabled = false; });
      };
      var w = q('.rmk-order-words', info);
      if (!filmUI) w.hidden = true;
      w.onclick = function () { var ok = filmUI.open(o); go('remake'); if (ok) curOrder = o; };
      q('.rmk-order-del', info).onclick = function () { deleteOrder(this, o); };
    }
    /* a video made on My avatar: watch, open, delete */
    function avatarOrder(o, info, tl) {
      tl.innerHTML = '';
      info.innerHTML = '<video class="rmk-order-video" controls playsinline preload="metadata" src="' + esc(o.video.url) + '#t=0.001"></video>' +
        '<p class="rmk-note">Marked AI. <a href="' + esc(o.video.url) + '" target="_blank" rel="noopener noreferrer">Open your saved video</a>. Anyone you give this web address to can watch it.</p>' +
        '<p class="rmk-row"><button type="button" class="rmk-btn rmk-order-del">Delete this remake</button></p>';
      q('.rmk-order-del', info).onclick = function () { deleteOrder(this, o); };
    }
    function deleteOrder(b, o) {
      if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Press again to delete for good'; return; }
      b.disabled = true;
      ordersMod.remove(deps.apiRaw, o.id).then(function () { orders = orders.filter(function (x) { return x.id !== o.id; }); if (curOrder && curOrder.id === o.id) curOrder = null; paintOrders(); go('remake'); statusEl.textContent = 'Remake deleted from your storage.'; },
        function (e) { b.disabled = false; q('.rmk-task-msg').textContent = String((e && e.message) || 'Could not delete.').slice(0, 160); });
    }
    function renderOrder(id) {
      var o = orders.filter(function (x) { return x.id === id; })[0];
      var info = q('.rmk-order-info'), tl = q('.rmk-timeline'), pill = q('.rmk-task-status');
      info.hidden = false; q('.rmk-approve').hidden = true; q('.rmk-task-msg').textContent = '';
      if (!o) {
        q('#' + uid + '-h-task').textContent = 'Remake not found';
        pill.textContent = ''; pill.className = 'rmk-pill rmk-task-status'; tl.innerHTML = '';
        info.innerHTML = '<p class="rmk-note">This remake is not in your storage (it may still be loading, or it was deleted). <a href="#/remake">Start a new one</a>.</p>';
        return;
      }
      q('#' + uid + '-h-task').textContent = o.title;
      pill.textContent = ordersMod.statusLabel(o); pill.className = 'rmk-pill rmk-task-status ' + (o.status === 'planned' || o.status === 'made' ? 'rmk-pass' : 'rmk-fail');
      if (o.film) { filmOrder(o, info, tl); return; }
      if (o.platform === 'avatar') { avatarOrder(o, info, tl); return; }
      var th = ordersMod.thumb(o);
      info.innerHTML = (th ? '<img class="rmk-order-cover" alt="" src="' + esc(th) + '">' : '') +
        '<p class="rmk-note">' + (o.author ? 'By ' + esc(o.author) + ' \u00B7 ' : '') + (o.link ? esc(o.platform) : 'Your video file') + (o.durationSec ? ' \u00B7 ' + ordersMod.clock(o.durationSec) + ' long' : '') +
        (o.link ? ' \u00B7 <a href="' + esc(o.link) + '" target="_blank" rel="noopener noreferrer">Open the original</a>' : '') + '</p>' +
        (o.video ? '<video class="rmk-order-video" controls playsinline preload="metadata" src="' + esc(o.video.url) + '#t=0.001"></video>' +
          '<p class="rmk-note"><a href="' + esc(o.video.url) + '" target="_blank" rel="noopener noreferrer">Open your saved video</a>. Anyone you give this web address to can watch it.</p>' : '') +
        '<p class="rmk-note">' + (!o.link ? (o.status === 'planned' ? o.scenes.length + ' scenes planned from ' + o.frames.length + ' reference frames. No clip has been made or charged.'
          : o.frames.length + ' reference frames are saved. There is no scene plan: a plan needs a video of 3 minutes or less.')
          : o.status === 'planned' ? o.scenes.length + ' scenes planned from ' + o.frames.length + ' reference frames. ' + (filmUI ? 'Reopen it to make a finished video.' : 'No clip has been made or charged.')
          : filmUI ? 'The link is checked. Reopen it to make your version.' : 'The link is checked. Next: reopen it and press \u201CGet reference frames\u201D to plan the scenes.') + '</p>' +
        '<p class="rmk-row">' + (o.link ? '<button type="button" class="rmk-btn rmk-primary rmk-order-reopen">Reopen on the Remake page</button> ' : '') + '<button type="button" class="rmk-btn rmk-order-del">Delete this remake</button></p>';
      tl.innerHTML = o.scenes.map(function (sc, i) {
        var f = ordersMod.frameFor(o, sc);
        return '<li class="rmk-scene"><div class="rmk-scene-top"><span class="rmk-time">Scene ' + (i + 1) + ' \u00B7 ' + ordersMod.clock(sc.start) + ' - ' + ordersMod.clock(sc.end) + '</span>' +
          '<span class="rmk-pill">Planned</span></div>' + (f ? '<img class="rmk-order-frame" alt="Nearest reference frame for scene ' + (i + 1) + '" src="' + esc(f) + '">' : '') + '</li>';
      }).join('');
      if (o.link) q('.rmk-order-reopen', info).onclick = function () { link.value = o.link; link.dispatchEvent(new Event('input', { bubbles: true })); curOrder = o; go('remake'); if (filmUI) filmUI.linkArrived(); else link.focus(); };
      q('.rmk-order-del', info).onclick = function () { deleteOrder(this, o); };
    }
    function renderTask(id) {
      if (real) { renderOrder(id); return; }
      var t = data.tasks.filter(function (x) { return x.id === id; })[0] || data.tasks[0];
      q('#' + uid + '-h-task').textContent = t.name;
      var all = state.scenes.every(function (s) { return s.state === 'pass'; });
      var pill = q('.rmk-task-status');
      pill.textContent = all ? 'Ready to approve' : STATUS_LABEL[t.status];
      pill.className = 'rmk-pill rmk-task-status ' + (all ? 'rmk-pass' : 'rmk-fail');
      q('.rmk-timeline').innerHTML = state.scenes.map(function (s, i) {
        var pass = s.state === 'pass';
        return '<li class="rmk-scene" data-scene="' + i + '">' +
          '<div class="rmk-scene-top"><span class="rmk-time">Scene ' + (i + 1) + ' · ' + esc(s.time) + '</span>' +
          '<span class="rmk-pill ' + (pass ? 'rmk-pass' : 'rmk-fail') + '">' + (pass ? (s.kept ? 'Pass (kept)' : 'Pass') : 'Fail') + '</span></div>' +
          '<div class="rmk-frames">' +
            '<div class="rmk-frame"><span class="rmk-label">Original</span><div class="rmk-ph rmk-grey" aria-hidden="true"></div></div>' +
            '<div class="rmk-frame"><span class="rmk-label">New first and last</span><div class="rmk-frame-pair"><div class="rmk-ph" aria-hidden="true"></div><div class="rmk-ph" aria-hidden="true"></div></div></div>' +
          '</div>' +
          (pass ? '' : '<div class="rmk-scene-actions"><button type="button" class="rmk-btn" data-redo="' + i + '"' + (s.redo < 1 ? ' disabled' : '') + '>Redo · ' + s.redo + ' left</button>' +
            '<button type="button" class="rmk-btn" data-keep="' + i + '">Keep anyway</button></div>') +
          '</li>';
      }).join('');
      q('.rmk-approve').disabled = !all;
    }
    function route() {
      var r = parseRoute();
      qa('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== r.name; });
      qa('.rmk-nav-btn').forEach(function (b) {
        if (b.getAttribute('data-route') === r.name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      });
      qa('.rmk-task-link').forEach(function (a) {
        if (r.name === 'task' && a.getAttribute('data-task') === String(r.id)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      });
      if (r.name === 'task') renderTask(r.id);
      if (r.name === 'shots') openShots();
      if (avatarUI) avatarUI.shown(r.name === 'avatar'); else if (r.name === 'avatar') openAvatar();
      if (sheetClose) sheetClose(); /* Back and Forward leave no pop-up over another page */
      if (modal) modal.close();
      closeDrawer();
      q('.rmk-main').scrollTop = 0;
      moved();
    }
    function go(name) { location.hash = '#/' + name; }
    /* built the first time it is opened; a job sent earlier is then found again in the user's storage */
    function openAvatar() {
      if (!AvatarUI || !avatarHost) return;
      avatarUI = AvatarUI.mount(avatarHost, {
        api: real ? deps.api : null, apiRaw: real ? deps.apiRaw : null, fetch: deps.fetch, orders: real && deps.apiRaw ? ordersMod : null,
        voice: deps.filmVoice || window.SyokRemakeFilmVoice, lang: function () { return scriptLang(); },
        saveOrder: function (o) {
          var prev = curOrder, saving = saveOrder(o); curOrder = prev; // it must not become the remake being worked on at Home
          return saving.then(function (sv) { if (!sv) { orders = orders.filter(function (x) { return x.id !== o.id; }); paintOrders(); } return sv; });
        },
        removeOrder: function (id) { return ordersMod.remove(deps.apiRaw, id).then(function () { orders = orders.filter(function (x) { return x.id !== id; }); paintOrders(); }); }
      });
      avatarUI.shown(true);
    }
    on(window, 'hashchange', route);

    qa('.rmk-nav-btn').forEach(function (b) {
      on(b, 'click', function () { closeDrawer(); go(b.getAttribute('data-route')); });
    });

    /* ---------- sidebar show / hide ---------- */
    var mobile = function () { return window.matchMedia('(max-width: 699px)').matches; };
    function closeDrawer() {
      var was = app.classList.contains('rmk-open');
      app.classList.remove('rmk-open');
      if (mobile()) burger.setAttribute('aria-expanded', 'false');
      if (was) moved();
    }
    function paneOpen() { return mobile() ? app.classList.contains('rmk-open') : !app.classList.contains('rmk-collapsed'); }
    function toggleSide() {
      if (mobile()) {
        var open = app.classList.toggle('rmk-open');
        burger.setAttribute('aria-expanded', String(open));
        q('.rmk-collapse').setAttribute('aria-label', 'Close menu');
        if (open) { var f = q('.rmk-nav-btn'); if (f) f.focus(); } else if (!header) burger.focus();
      } else {
        setSide(!app.classList.contains('rmk-collapsed'));
        try { window.localStorage.setItem(LS_SIDE, app.classList.contains('rmk-collapsed') ? '1' : ''); } catch (e) { /* storage off: not remembered */ }
        if (!header) (app.classList.contains('rmk-collapsed') ? burger : q('.rmk-collapse')).focus();
      }
      moved();
    }
    /* hidden = gone completely; the button in the top bar (the shared header's, or our own) brings it back */
    function setSide(hidden) {
      var b = q('.rmk-collapse'), word = hidden ? 'Show sidebar' : 'Hide sidebar';
      app.classList.toggle('rmk-collapsed', hidden);
      burger.setAttribute('aria-expanded', String(!hidden));
      burger.setAttribute('aria-label', hidden ? word : 'Open menu');
      b.setAttribute('aria-label', word); b.setAttribute('title', word + ' (Ctrl+B)');
    }
    if (!mobile()) { try { if (window.localStorage.getItem(LS_SIDE) === '1') setSide(true); } catch (e) { /* storage off */ } }
    else { q('.rmk-collapse').setAttribute('aria-label', 'Close menu'); }
    on(document, 'keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'b' || e.key === 'B')) {
        /* inside the Syok app this sits in a panel: a closed panel must not take the key */
        if (!app.getClientRects().length || window.getComputedStyle(app).visibility === 'hidden') return;
        e.preventDefault(); toggleSide();
      }
    });
    on(burger, 'click', toggleSide);
    on(q('.rmk-collapse'), 'click', function () { if (mobile()) { closeDrawer(); burger.focus(); } else toggleSide(); });
    on(q('.rmk-scrim'), 'click', function () { closeDrawer(); if (!header) burger.focus(); });

    /* ---------- small dialog used by the account menu ---------- */
    function scriptLang() { try { var v = window.localStorage.getItem(LS_LANG); return LANGS.indexOf(v) >= 0 ? v : 'English'; } catch (e) { return 'English'; } }
    var sheetClose = null;
    function sheet(title, html) {
      if (sheetClose) sheetClose();
      var d = document.createElement('div'); d.className = 'rmk-sheet';
      d.innerHTML = '<div class="rmk-sheet-box" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><div class="rmk-sheet-head"><h2>' + esc(title) + '</h2>' +
        '<button type="button" class="rmk-icon-btn rmk-sheet-x" aria-label="Close">\u2715</button></div><div class="rmk-sheet-body">' + html + '</div></div>';
      app.appendChild(d);
      closeDrawer();
      function close() { d.remove(); document.removeEventListener('keydown', esc2); if (sheetClose === close) sheetClose = null; }
      sheetClose = close;
      function esc2(e) { if (e.key === 'Escape') close(); }
      document.addEventListener('keydown', esc2);
      d.addEventListener('click', function (e) {
        if (e.target === d || e.target.closest('.rmk-sheet-x') || e.target.closest('[data-sheet-close]')) { close(); return; }
        if (e.target.closest('[data-sheet-apify]')) {
          close(); go('remake');
          var kf = q('.rmk-keyform'); if (kf) { kf.hidden = false; if (kf.scrollIntoView) kf.scrollIntoView({ block: 'center' }); var ki = q('.rmk-keyinput'); if (ki) ki.focus(); }
        }
      });
      d.addEventListener('change', function (e) {
        if (!e.target.classList.contains('rmk-langsel')) return;
        try { window.localStorage.setItem(LS_LANG, e.target.value); } catch (err) { /* ignore */ }
        paintSummary();
        q('.rmk-sheet-note', d).textContent = 'Saved: ' + e.target.value + '. Used when the AI writes a script in the Render panel. The page itself is in English only so far.';
      });
      q('.rmk-sheet-x', d).focus();
    }

    /* ---------- account menu ---------- */
    function closeMenu(refocus) {
      menu.hidden = true; acctBtn.setAttribute('aria-expanded', 'false');
      if (refocus) acctBtn.focus();
    }
    on(acctBtn, 'click', function () {
      var open = menu.hidden;
      menu.hidden = !open; acctBtn.setAttribute('aria-expanded', String(open));
      if (open) q('[role="menuitem"]', menu).focus();
    });
    on(menu, 'click', function (e) {
      var b = e.target.closest('[data-menu]'); if (!b) return;
      closeMenu(true);
      menuAction(b.getAttribute('data-menu'));
    });
    function menuAction(name) {
      if (name === 'Theme') {
        var light = app.classList.toggle('rmk-light');
        statusEl.textContent = 'Theme: ' + (light ? 'light' : 'dark') + '.';
        moved();
      } else if (name === 'My orders') {
        var rows = qa('.rmk-task-link').map(function (a) {
          return '<li><a href="' + esc(a.getAttribute('href')) + '" data-sheet-close>' + esc(q('.rmk-task-name', a).textContent) + '</a><span>' + esc((q('.rmk-sr', a) || {}).textContent || '') + '</span></li>';
        }).join('');
        sheet('My orders', '<p>Every remake you start is an order. Open one to see its scenes and status.</p>' +
          (rows ? '<ul class="rmk-sheet-list">' + rows + '</ul>' : '<p>No orders yet. Check a link on the Remake page to start one.</p>') +
          '<p>Syok Remake itself charges nothing: paid steps run on your own keys. Your Syok plan and payments are under Billing.</p>' +
          '<p><a class="rmk-btn" href="/app/?door=account">Open Billing in Syok</a></p>');
      } else if (name === 'Connections & API keys') {
        sheet('Connections & API keys', '<p>Syok Remake runs on your own keys. They are kept in your Key book in Syok, never in this page.</p>' +
          '<ul class="rmk-sheet-list">' +
          '<li><span><b>Apify</b><br>Reads TikTok and Instagram links</span><button type="button" class="rmk-btn rmk-sm" data-sheet-apify>Connect here</button></li>' +
          '<li><span><b>Hindsight</b><br>Remembers your past plans (optional)</span><a class="rmk-btn rmk-sm" href="/app/?page=secrets">Open Secrets Manager</a></li>' +
          '<li><span><b>Wan clips</b><br>Paid. Uses your own Qwen (Alibaba) key</span><a class="rmk-btn rmk-sm" href="/app/?page=providers">Open Providers</a></li>' +
          '<li><span><b>Character swap</b><br>Paid. Uses your own MiniMax H3 app on Modal</span><a class="rmk-btn rmk-sm" href="/app/?lib=syok-swap">Open Syok Swap</a></li>' +
          '<li><span><b>GitHub token</b><br>Free film render. Typed in the Render panel each time, never stored</span></li></ul>' +
          (isApp ? '' : '<p>Sign in first: keys can only be saved to your own account.</p>'));
      } else if (name === 'Language') {
        var cur = scriptLang();
        sheet('Language', '<label for="' + uid + '-lang">Language the AI writes your film script in</label>' +
          '<select id="' + uid + '-lang" class="rmk-input rmk-langsel">' + LANGS.map(function (l) { return '<option' + (l === cur ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('') + '</select>' +
          '<p class="rmk-sheet-note" role="status">Saved in this browser. Used when the AI writes a script in the Render panel. The page itself is in English only so far.</p>');
      } else if (name === 'Help') {
        if (header && deps.onHelp) { closeDrawer(); deps.onHelp(); return; }
        window.open('https://syok-ai.com/syok-remake/#faq', '_blank', 'noopener');
        statusEl.textContent = 'Help: opened the FAQ in a new tab.';
      } else if (name === 'Log out') {
        /* the page does the full sign-out (same as the Syok app's Log out) when it can; otherwise only this site's sign-in is cleared */
        if (typeof deps.signOut === 'function') { statusEl.textContent = 'Logging out\u2026'; deps.signOut(); }
        else {
          try { LS_KEYS.forEach(function (k) { window.localStorage.removeItem(k); }); } catch (err) { /* ignore */ }
          statusEl.textContent = 'Logged out.';
          window.location.href = '/';
        }
      } else if (name === 'Sign in') {
        /* the page can sign in in place (a small window, without leaving Remake); otherwise the normal sign-in link */
        if (!(typeof deps.signIn === 'function' && deps.signIn())) window.location.href = '/app/?return=' + encodeURIComponent('/syok-remake/workspace/');
      }
    }
    on(menu, 'keydown', function (e) {
      var items = qa('[role="menuitem"]', menu), i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
      else if (e.key === 'Escape') { e.stopPropagation(); closeMenu(true); }
      else if (e.key === 'Tab') closeMenu(false);
    });
    on(document, 'click', function (e) { if (!menu.hidden && !e.target.closest('.rmk-acct-wrap')) closeMenu(false); });

    /* ---------- composer ---------- */
    function syncChips() {
      qa('[data-aspect]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-aspect') === state.aspect)); });
      qa('[data-length]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-length') === state.length)); });
      var sa = q('.rmk-ws-aspect'), sl = q('.rmk-ws-length');
      if (sa) sa.value = state.aspect;
      if (sl) sl.value = state.length;
      paintSummary();
    }
    function paintSummary() {
      var el = q('.rmk-tb-sum'); if (el) el.textContent = (state.length === 'auto' ? 'Auto count' : state.length) + ' / ' + state.aspect + ' / ' + scriptLang();
    }
    syncChips();
    on(link, 'input', function () { check.disabled = link.value.trim() === ''; });
    qa('[data-aspect]').forEach(function (b) { on(b, 'click', function () { state.aspect = b.getAttribute('data-aspect'); syncChips(); }); });
    qa('[data-length]').forEach(function (b) { on(b, 'click', function () { state.length = b.getAttribute('data-length'); syncChips(); }); });
    qa('[data-mode]').forEach(function (b) {
      on(b, 'click', function () {
        qa('[data-mode]').forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      });
    });
    on(q('.rmk-character'), 'click', function () { refFile.click(); statusEl.textContent = 'Pick a picture of your character, or make a face sheet here.'; });

    /* ---------- character reference: ONE entry point (setReference) used by an uploaded picture and by the face sheet ---------- */
    var reference = null; // {source, primary:{id,name,src}, extras:[...]}; the swap step takes reference.primary.src as its character image
    var refThumb = q('.rmk-ref-main');
    function setReference(ref) {
      reference = ref || null;
      if (reference && reference.primary) {
        refThumb.style.backgroundImage = 'url("' + reference.primary.src + '")';
        refThumb.style.backgroundSize = 'cover';
        refThumb.setAttribute('role', 'img'); refThumb.removeAttribute('aria-hidden');
        refThumb.setAttribute('aria-label', 'Character reference: ' + reference.primary.name);
      } else { refThumb.style.backgroundImage = ''; refThumb.setAttribute('aria-hidden', 'true'); refThumb.removeAttribute('role'); refThumb.removeAttribute('aria-label'); }
      if (typeof deps.onReference === 'function') deps.onReference(reference);
    }
    var refFile = q('.rmk-refile');
    on(q('.rmk-addref'), 'click', function () { refFile.click(); });
    function takePicture(f) {
      if (!/^image\//.test(f.type)) { statusEl.textContent = 'That file is not a picture.'; return; }
      var fr = new FileReader();
      fr.onload = function () {
        setReference({ source: 'upload', primary: { id: 'upload', name: f.name, src: String(fr.result) }, extras: [] });
        statusEl.textContent = 'Reference picture set: ' + f.name + '. Nothing was sent or charged.';
      };
      fr.onerror = function () { statusEl.textContent = 'That picture could not be read.'; };
      fr.readAsDataURL(f);
    }
    on(refFile, 'change', function () {
      var f = refFile.files && refFile.files[0];
      if (!f) return;
      takePicture(f);
      refFile.value = '';
    });
    var faceUI = null, FaceUI = deps.faceUI || (typeof window !== 'undefined' && window.SyokFaceUI) || null;
    if (FaceUI && q('.rmk-face-host')) {
      faceUI = FaceUI.mount(q('.rmk-face-host'), {
        gnmModule: deps.gnmModule, gnmBase: deps.gnmBase, loadGnm: deps.loadGnm,
        onUseReference: function (ref) { setReference(ref); }
      });
    }
    /* ---------- my own shot list: its own screen (src/shotlist-ui.js) ---------- */
    var shotUI = null, ShotUI = deps.shotListUI || (typeof window !== 'undefined' && window.SyokRemakeShotListUI) || null;
    /* started on the first visit, so the link mode makes no extra calls */
    function openShots() { if (!shotUI && ShotUI) shotUI = ShotUI.mount(q('.rmk-sl-host'), { api: real ? deps.api : null, apiRaw: real ? deps.apiRaw : null, fetch: deps.fetch }); }
    if (!ShotUI) { q('.rmk-ownlist').hidden = true; q('[data-route="shots"]').hidden = true; }
    on(q('.rmk-ownlist-btn'), 'click', function () { go('shots'); });
    var reader = deps.reader || (typeof window !== 'undefined' && window.SyokRemakeLinkReader) || null;
    var keyForm = q('.rmk-keyform');
    var keyInput = q('.rmk-keyinput');
    var checkSeq = 0;
    var refs = q('.rmk-refs');
    var strip = q('.rmk-strip');
    var planEl = q('.rmk-plan');
    var pipe = deps.pipeline || (typeof window !== 'undefined' && window.SyokRemakePipeline) || null;
    var getFrames = q('.rmk-getframes');
    var tasksMod = deps.tasks || (typeof window !== 'undefined' && window.SyokRemakeTasks) || null;
    var vframes = deps.videoFrames || (typeof window !== 'undefined' && window.SyokRemakeVideoFrames) || null;
    var socialBtn = q('.rmk-social');
    var videoInput = q('.rmk-videofile');
    if (!vframes) q('.rmk-fileline').hidden = true;
    var mem = deps.memory || (typeof window !== 'undefined' && window.SyokRemakeMemory) || null;
    var memBox = q('.rmk-memory');
    var memStatus = q('.rmk-memstatus');
    var memNotes = q('.rmk-memnotes');
    var memConfirm = q('.rmk-memconfirm');
    var lastPlan = null;
    var lastTitle = '';
    var memBusy = false;
    function resetMemory() {
      lastPlan = null; memBox.hidden = true; memConfirm.hidden = true; memNotes.textContent = '';
      memStatus.textContent = 'Optional. Uses your own Hindsight key from the Key book. Nothing runs until you press a button.';
    }
    var PART_NAMES = { caption: 'caption', frames: 'frames', video: 'video file' };
    // Which way of getting frames the box below offers: 'browser' (YouTube), 'social' (own Apify), 'file'.
    function showRefs(kind) {
      var yt = kind === 'browser', so = kind === 'social';
      getFrames.hidden = !yt; q('.rmk-framesnote').hidden = !yt;
      socialBtn.hidden = !so; q('.rmk-socialnote').hidden = !so;
      refs.hidden = false;
    }
    function clearFrames() { refs.hidden = true; strip.textContent = ''; planEl.textContent = ''; resetMemory(); }
    function describePlan(plan) {
      var parts = ['caption', 'frames', 'video'].filter(function (k) { return plan.gets[k] && plan.gets[k] !== 'needs_key'; }).map(function (k) { return PART_NAMES[k]; });
      return 'Link understood (' + plan.platform + '). Can be read: ' + (parts.join(', ') || 'nothing yet') + '.' +
        (plan.note ? ' ' + plan.note : '') + ' Nothing was fetched or charged.';
    }
    on(link, 'input', function () { checkSeq++; curOrder = null; keyForm.hidden = true; lastTitle = ''; clearFrames(); });
    on(check, 'click', function () {
      if (!deps.api || !reader) {
        statusEl.textContent = 'Preview only: nothing was sent. Aspect ' + state.aspect + ', length ' + state.length + '.';
        return;
      }
      var my = ++checkSeq;
      check.disabled = true;
      statusEl.textContent = 'Checking the link and your connected keys…';
      reader.checkLink(link.value, deps.api).then(function (plan) {
        if (my !== checkSeq) return; // the link changed meanwhile
        check.disabled = link.value.trim() === '';
        if (!plan.ok) { keyForm.hidden = true; statusEl.textContent = plan.reason; return; }
        keyForm.hidden = plan.canRun || !(plan.missing && plan.missing.length);
        var social = (plan.platform === 'tiktok' || plan.platform === 'instagram') && vframes && reader.readSocialVideo && deps.apiRaw;
        statusEl.textContent = plan.canRun ? describePlan(plan) : plan.note;
        if (social && plan.canRun) {
          statusEl.textContent = 'Link understood (' + plan.platform + '). Press “Read this video with my Apify account” below, or use a video file (free). Nothing was fetched or charged.';
          showRefs('social');
        } else if (social) statusEl.textContent += ' Or use a video file instead (free, no key).';
        if (!keyForm.hidden) keyInput.focus();
        if (plan.canRun && plan.platform === 'youtube' && reader.readYouTube) {
          statusEl.textContent = 'Reading the YouTube video details (free)…';
          reader.readYouTube(link.value, deps.api).then(function (r) {
            if (my !== checkSeq) return;
            lastTitle = r.ok ? r.title : '';
            if (r.ok && real && ordersMod) {
              var prev = orders.filter(function (x) { return x.link === plan.canonicalUrl; })[0];
              if (prev) curOrder = prev;
              else { var no = ordersMod.make({ title: r.title, author: r.author, link: plan.canonicalUrl, platform: plan.platform, style: exStyle ? exStyle.id : '' }, Date.now(), Math.random()); if (no) saveOrder(no); }
            }
            statusEl.textContent = r.ok
              ? 'YouTube video: “' + r.title + '” by ' + r.author + '. Press “Get reference frames” below for pictures from the video (its sound is not read). Nothing was charged.'
              : r.error;
            if (r.ok) showRefs('browser'); else refs.hidden = true;
          });
        }
      });
    });
    on(getFrames, 'click', function () {
      if (!deps.api || !reader || !reader.readFrames) return;
      var my = checkSeq;
      getFrames.disabled = true;
      statusEl.textContent = 'Taking reference frames in your cloud browser… this can take up to a minute.';
      reader.readFrames(link.value, deps.api, 4).then(function (r) {
        getFrames.disabled = false;
        if (my !== checkSeq) return;
        strip.textContent = ''; planEl.textContent = ''; resetMemory();
        if (!r.ok) { statusEl.textContent = r.error; return; }
        showFrames(r, link.value, 'Nothing was charged.');
      });
    });
    function showFrames(r, fromLink, chargeLine) {
        r.frames.forEach(function (f) {
          var img = document.createElement('img');
          img.src = f.src; img.alt = 'Frame at ' + f.atSeconds + ' seconds'; img.className = 'rmk-frame';
          strip.appendChild(img);
        });
        if (pipe && r.scenes && r.scenes.length) planEl.textContent = 'Clip plan: ' + pipe.describePlan(pipe.planClips(r.scenes, r.frames, {})).text;
        if (pipe && r.scenes && r.scenes.length) planEl.textContent += ' After each clip: the character swap (Model A; not available in the US, EU, UK or South Korea), then an AI check on 4 points with up to 2 redos, then your Approve.';
        if (tasksMod && r.scenes && r.scenes.length && r.durationSeconds > 0) {
          planEl.textContent += ' ' + tasksMod.describeLength(tasksMod.lengthCheck({ durationSec: r.durationSeconds, scenes: r.scenes }), r.scenes.length);
        }
        if (mem && r.scenes && r.scenes.length) {
          lastPlan = { title: lastTitle, link: fromLink, scenes: r.scenes, durationSeconds: r.durationSeconds };
          memBox.hidden = false;
        }
        statusEl.textContent = r.frames.length + ' reference frames taken from the video (' + Math.round(r.durationSeconds) + ' s long)' +
          (r.sceneCount ? ', which would be ' + r.sceneCount + ' scenes of up to 5 s' : '') + '. The remake itself is not built yet. ' + chargeLine;
        if (real && ordersMod && curOrder && r.scenes && r.scenes.length) {
          var up = ordersMod.withPlan(curOrder, r, Date.now());
          if (up) saveOrder(up).then(function (sv) { if (sv) statusEl.textContent += ' Saved under All tasks.'; });
        }
    }
    // Frames from a video that is already in this browser (the user's file, or the one Apify fetched).
    function framesFrom(blob, fromLink, chargeLine) {
      var my = checkSeq;
      statusEl.textContent = 'Taking reference frames on this device…';
      return vframes.fromBlob(blob, 4).then(function (r) {
        if (my !== checkSeq) return false;
        if (!r.ok) { statusEl.textContent = r.error + ' ' + chargeLine; return false; }
        showFrames(r, fromLink, chargeLine);
        return r;
      });
    }
    // Signed in: the picked file's pictures, plan and the video itself go into the user's own storage.
    function saveFileRemake(file, r, title, my) {
      var o = ordersMod.make({ title: title, author: '', link: '', platform: 'file', style: exStyle ? exStyle.id : '' }, Date.now(), Math.random());
      if (o) o = ordersMod.withPlan(o, r, Date.now());
      if (!o) return Promise.resolve();
      function say(t) { if (my === checkSeq) statusEl.textContent += t; }
      var missed = '';
      say(' Saving the video to your Syok storage\u2026');
      uploading++;
      var finished = function () { uploading--; };
      var work = ordersMod.saveVideo(deps.apiRaw, o.id, file).then(function (v) { o.video = v; }, function (e) {
        missed = ' The video itself was not saved: ' + String((e && e.message) || 'unknown error').slice(0, 160);
      }).then(function () {
        var prev = curOrder;
        var saving = saveOrder(o);
        if (my !== checkSeq) curOrder = prev; // the user has moved on: do not make this their current remake
        return saving.then(function (sv) {
          if (!sv) { // never leave a video that no remake points to
            orders = orders.filter(function (x) { return x.id !== o.id; }); if (curOrder === o) curOrder = null; paintOrders();
            return o.video ? ordersMod.drop(deps.apiRaw, o.video.fid).catch(function () {}) : null;
          }
          say((o.video ? ' Saved under All tasks, with the video.' : ' Saved under All tasks.') + missed);
        });
      });
      work.then(finished, finished);
      return work;
    }
    var uploading = 0;
    if (real && ordersMod && deps.apiRaw) q('.rmk-fileline').appendChild(document.createTextNode(' The video is saved to your Syok storage (up to 90 MB).'));
    on(q('.rmk-file-btn'), 'click', function () { videoInput.click(); });
    on(videoInput, 'change', function () {
      var f = videoInput.files && videoInput.files[0];
      if (!f) return;
      if (/^image\//.test(f.type)) { takePicture(f); videoInput.value = ''; return; }
      var fromLink = link.value.trim();
      var my = ++checkSeq; // anything still running for the link is now out of date
      check.disabled = fromLink === '';
      curOrder = null; keyForm.hidden = true; clearFrames();
      lastTitle = String(f.name || 'My video').replace(/\.[^.]*$/, '').slice(0, 120);
      showRefs('file');
      var keep = !!(real && ordersMod && deps.apiRaw), title = lastTitle;
      framesFrom(f, fromLink, keep ? 'Nothing was charged.' : 'The file stayed on this device; nothing was uploaded or charged.').then(function (r) {
        if (!r && my === checkSeq) refs.hidden = true;
        videoInput.value = '';
        if (r && keep) return saveFileRemake(f, r, title || 'My video', my);
      });
    });
    on(socialBtn, 'click', function () {
      if (!deps.apiRaw || !reader || !reader.readSocialVideo) return;
      var my = checkSeq;
      socialBtn.disabled = true;
      strip.textContent = ''; planEl.textContent = ''; resetMemory();
      statusEl.textContent = 'Your Apify account is fetching the video… this can take a minute or two.';
      reader.readSocialVideo(link.value, deps.apiRaw).then(function (r) {
        if (my !== checkSeq) { socialBtn.disabled = false; return; }
        if (!r.ok) { socialBtn.disabled = false; statusEl.textContent = r.error; return; }
        lastTitle = r.caption.split('\n')[0].trim() || (r.platform === 'tiktok' ? 'TikTok video' : 'Instagram video');
        if (real && ordersMod) {
          var prev = orders.filter(function (x) { return x.link === r.link; })[0];
          if (prev) curOrder = prev;
          else curOrder = ordersMod.make({ title: lastTitle, author: '', link: r.link, platform: r.platform, style: exStyle ? exStyle.id : '' }, Date.now(), Math.random()); // saved once, with the scene plan
        }
        framesFrom(r.blob, r.link, 'The video was read with your Apify account.').then(function () { socialBtn.disabled = false; });
      });
    });
    function memFail(r) {
      memStatus.textContent = /Key book/.test(r.error || '') ? 'Memory is not connected. ' + r.error + ' Nothing was charged.' : r.error;
    }
    on(q('.rmk-memshow'), 'click', function () {
      if (!deps.api || !mem || memBusy) return;
      memBusy = true; memConfirm.hidden = true; memNotes.textContent = '';
      memStatus.textContent = 'Looking in your Hindsight notes… (a read costs a tiny fraction of a cent)';
      mem.recallNotes(deps.api, (lastPlan && lastPlan.title) || 'previous remakes').then(function (r) {
        memBusy = false;
        if (!r.ok) { memFail(r); return; }
        if (!r.notes.length) { memStatus.textContent = 'Nothing remembered yet.'; return; }
        memStatus.textContent = 'Remake remembers ' + r.notes.length + ' note' + (r.notes.length === 1 ? '' : 's') + ':';
        r.notes.forEach(function (n) {
          var li = document.createElement('li'); li.className = 'rmk-li';
          var sp = document.createElement('span'); sp.className = 'rmk-li-t'; sp.textContent = n.text;
          li.appendChild(sp); memNotes.appendChild(li);
        });
      });
    });
    on(q('.rmk-memremember'), 'click', function () {
      if (!mem || !lastPlan) return;
      var r = mem.planRetainText(lastPlan);
      memStatus.textContent = 'This stores a short note about this plan (' + r.length + ' characters) in your own Hindsight memory. It costs under 1 cent from your Hindsight credit. Press the button below to go ahead.';
      memConfirm.hidden = false;
    });
    on(q('.rmk-memyes'), 'click', function () {
      if (!deps.api || !mem || !lastPlan || memBusy) return;
      memBusy = true; memConfirm.hidden = true;
      memStatus.textContent = 'Storing the note…';
      mem.retainNote(deps.api, mem.planRetainText(lastPlan), 'Syok Remake plan', true).then(function (r) {
        memBusy = false;
        if (!r.ok) { memFail(r); return; }
        memStatus.textContent = 'Stored. This used under 1 cent of your Hindsight credit.';
      });
    });
    /* ---------- final test card: nothing runs until the button is pressed with both files and the consent box ---------- */
    var FT = deps.finalTest || (typeof window !== 'undefined' && window.SyokRemakeFinalTest) || null;
    var finalReady = !!(deps.api && deps.apiRaw && FT);
    var fClip = q('.rmk-final-clip'), fPhoto = q('.rmk-final-photo'), fWan = q('.rmk-final-wan'), fConsent = q('.rmk-final-consent');
    var fRun = q('.rmk-final-run'), fNote = q('.rmk-final-note'), fSteps = q('.rmk-final-steps'), fErr = q('.rmk-final-err');
    var fConsentCost = q('.rmk-final-consent-cost'), fVideo = q('.rmk-final-video'), fCost = q('.rmk-final-cost'), fBusy = false, fDone = false;
    var fFold = q('.rmk-final'), fConn = q('.rmk-final-conn'), fConnText = q('.rmk-final-conn-text'), fConnActions = q('.rmk-final-conn-actions');
    var swapReady = false, swapChecking = false;
    /* Say up front when the swap app is not connected, and keep Run off until the free check passes. */
    function checkConnection() {
      if (!finalReady || swapReady || swapChecking || !fFold.open) return;
      swapChecking = true; fConn.hidden = false; fConnActions.hidden = true; fConnText.textContent = 'Free check: is your swap app connected\u2026';
      FT.checkSwapReady(deps.api).then(function (c) {
        swapChecking = false; swapReady = !!c.ok; fConn.hidden = swapReady;
        if (!c.ok) { fConnText.textContent = 'The test cannot run yet. ' + c.message + ' Nothing was charged.'; fConnActions.hidden = false; }
        finalButton();
      });
    }
    function finalCost() {
      fCost.innerHTML = '';
      fConsentCost.textContent = '';
      if (!FT) return;
      var dc = FT.describeCost({ wanResolution: '720P', wanSeconds: 5, includeWan: fWan.checked });
      fConsentCost.textContent = 'About $' + dc.totalUsd.toFixed(2) + ', I will be stopped at $' + dc.stopLimitUsd.toFixed(2) + '.';
      dc.lines.forEach(function (t) {
        var li = document.createElement('li'); li.className = 'rmk-li';
        var sp = document.createElement('span'); sp.className = 'rmk-li-t'; sp.textContent = t;
        li.appendChild(sp); fCost.appendChild(li);
      });
    }
    function finalButton() {
      fRun.disabled = !(finalReady && swapReady && !fBusy && !fDone && fClip.files && fClip.files[0] && fPhoto.files && fPhoto.files[0] && fConsent.checked);
      fNote.textContent = finalReady ? '' : 'Open this on syok-ai.com to run it';
    }
    [fClip, fPhoto, fConsent].forEach(function (el) { on(el, 'change', finalButton); });
    on(fWan, 'change', function () { finalCost(); });
    on(fFold, 'toggle', checkConnection);
    on(q('.rmk-final-conn-again'), 'click', checkConnection);
    if (typeof document !== 'undefined') on(document, 'visibilitychange', function () { if (!document.hidden) checkConnection(); });
    finalCost(); finalButton();
    on(fRun, 'click', function () {
      if (!finalReady || fBusy || fDone || !fConsent.checked || !fClip.files[0] || !fPhoto.files[0]) return;
      fBusy = true; fErr.textContent = ''; fSteps.innerHTML = ''; fVideo.hidden = true; finalButton();
      FT.runFinalTest({ api: deps.api, apiRaw: deps.apiRaw, pipeline: pipe, swap: deps.swap || (typeof window !== 'undefined' && window.SyokRemakeSwap) || null },
        { clip: fClip.files[0], photo: fPhoto.files[0] },
        { confirmed: true, includeWan: fWan.checked, wanResolution: '720P', onStage: function (s) {
          var li = document.createElement('li'); li.className = 'rmk-li';
          var sp = document.createElement('span'); sp.className = 'rmk-li-t'; sp.textContent = s.text; li.appendChild(sp); fSteps.appendChild(li);
        } }).then(function (r) {
        fBusy = false;
        if (r.ok) { fDone = true; fVideo.src = r.savedUrl; fVideo.hidden = false; }
        else fErr.textContent = r.error + ' Nothing more was started. Nothing was retried.';
        finalButton();
      }, function (e) { fBusy = false; fErr.textContent = String((e && e.message) || e); finalButton(); });
    });
    on(keyForm, 'submit', function (ev) {
      ev.preventDefault();
      if (!deps.api || !reader) return;
      var btn = q('.rmk-keysave');
      btn.disabled = true;
      statusEl.textContent = 'Checking your Apify token…';
      reader.saveScraperKey(deps.api, keyInput.value).then(function (r) {
        btn.disabled = false;
        if (r.ok) {
          keyInput.value = '';
          keyForm.hidden = true;
          statusEl.textContent = 'Apify token connected. Press Check the link again.';
        } else {
          statusEl.textContent = r.error;
        }
      });
    });

    /* ---------- assets tabs ---------- */
    function renderTabs() {
      qa('[data-tab]').forEach(function (b) {
        var sel = b.getAttribute('data-tab') === state.tab;
        b.setAttribute('aria-selected', String(sel));
        b.tabIndex = sel ? 0 : -1;
      });
      var rows = real && state.tab === 'Tasks' ? orders.map(function (o) { return o.title; }) : (data.assets[state.tab] || []);
      var pane = q('.rmk-tabpanel');
      pane.setAttribute('aria-labelledby', uid + '-tab-' + TABS.indexOf(state.tab));
      pane.innerHTML = rows.length
        ? '<ul class="rmk-list">' + rows.map(function (r) {
            var ro = real ? orders.filter(function (o) { return o.title === r; })[0] : null;
            return '<li class="rmk-li">' + (ro ? orderThumb(ro) : '<span class="rmk-ref-thumb" aria-hidden="true"></span>') + '<span class="rmk-li-t">' + esc(r) + '</span>' +
              (ro ? '<a class="rmk-btn rmk-sm" href="#/task/' + ro.id + '">Open</a>' : '') + '</li>';
          }).join('') + '</ul>'
        : '<div class="rmk-empty">Nothing in ' + esc(state.tab) + ' yet.</div>';
    }
    qa('[data-tab]').forEach(function (b) {
      on(b, 'click', function () { state.tab = b.getAttribute('data-tab'); renderTabs(); });
      on(b, 'keydown', function (e) {
        var i = TABS.indexOf(state.tab), n = null;
        if (e.key === 'ArrowRight') n = (i + 1) % TABS.length;
        else if (e.key === 'ArrowLeft') n = (i - 1 + TABS.length) % TABS.length;
        if (n !== null) { e.preventDefault(); state.tab = TABS[n]; renderTabs(); qa('[data-tab]')[n].focus(); }
      });
    });
    renderTabs();

    /* ---------- task actions ---------- */
    on(q('.rmk-timeline'), 'click', function (e) {
      var redo = e.target.closest('[data-redo]'), keep = e.target.closest('[data-keep]');
      var r = parseRoute();
      if (redo) { var s = state.scenes[+redo.getAttribute('data-redo')]; if (s.redo > 0) s.redo -= 1; renderTask(r.id); }
      else if (keep) { var k = state.scenes[+keep.getAttribute('data-keep')]; k.state = 'pass'; k.kept = true; renderTask(r.id); }
    });
    on(q('.rmk-approve'), 'click', function () {
      q('.rmk-task-msg').textContent = 'Preview only: nothing was released.';
    });

    /* ---------- explainer film styles ---------- */
    var exStyle = null, wsRepaint;
    var exBox = q('.rmk-wscomm'), exChip = q('.rmk-exchip');
    function paintChip() {
      if (!exChip) return;
      exChip.hidden = !exStyle;
      if (exStyle) {
        lsFront(LS_USED, exStyle.id); if (wsRepaint) wsRepaint();
        q('.rmk-exchip-t', exChip).textContent = 'Style chosen: ' + exStyle.title + '. Nothing is generated or charged by this.';
        var ci = q('.rmk-exchip-i', exChip); if (ci) { ci.src = 'https://syok-labs.github.io/explainer-video/cards/' + exStyle.id + '.webp'; ci.hidden = false; }
        exChip.classList.remove('rmk-flash'); void exChip.offsetWidth; exChip.classList.add('rmk-flash');
        if (exChip.scrollIntoView) exChip.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
    /* ?style=<id> (from the Templates page "Use") notes that look, like the Use button does */
    if (deps.layout === 'workspace' && EXS.length) {
      try {
        var wsQs = new URLSearchParams(location.search).get('style');
        if (wsQs && /^[a-z0-9-]+$/.test(wsQs)) { exStyle = EXS.filter(function (x) { return x.id === wsQs; })[0] || null; paintChip(); }
      } catch (e) { /* no search params: nothing to note */ }
    }
    if (exBox) {
      var exList = '', exCat = '', exGrid = q('.rmk-wsgrid', exBox), exQ = q('.rmk-wssearch', exBox), exCount = q('.rmk-wscount', exBox);
      var exPaint = function () {
        exGrid.innerHTML = exCards(exCat, exQ.value, exList);
        var term = exQ.value.trim();
        exCount.textContent = (exList === 'saved' ? 'Saved: ' : exList === 'mine' ? 'Used by you: ' : '') + exFound + (exFound === 1 ? ' style' : ' styles') + (term ? ' match \u201C' + term + '\u201D' : '') + '.';
      };
      var exPressed = function (attr, state, btn) {
        qa('[' + attr + ']', exBox).forEach(function (b) { b.setAttribute(state, String(b === btn)); });
      };
      wsRepaint = exPaint; exPaint();
      on(exBox, 'click', function (e) {
        var l = e.target.closest('[data-wslist]');
        if (l) { exList = l.getAttribute('data-wslist'); exPressed('data-wslist', 'aria-selected', l); exPaint(); return; }
        var c = e.target.closest('[data-wscat]');
        if (c) { exCat = c.getAttribute('data-wscat'); exPressed('data-wscat', 'aria-pressed', c); exPaint(); return; }
        var sv = e.target.closest('[data-exsave]');
        if (sv) {
          /* repainting replaces the button: put the keyboard focus back on the same star */
          var sid = sv.getAttribute('data-exsave'); lsToggle(LS_SAVED, sid); exPaint();
          var again = q('[data-exsave="' + sid + '"]', exBox); if (again) again.focus({ preventScroll: true });
          return;
        }
        var u = e.target.closest('[data-exuse]'); if (!u) return;
        var id = u.getAttribute('data-exuse');
        exStyle = EXS.filter(function (x) { return x.id === id; })[0] || null;
        var rnSel = q('.rmk-rn-style'); if (rnSel && exStyle) rnSel.value = exStyle.id;
        go('remake'); paintChip();
      });
      on(exQ, 'input', exPaint);
      on(exQ, 'keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); exPaint(); if (exCount.scrollIntoView) exCount.scrollIntoView({ block: 'nearest' }); } });
      on(document, 'keydown', function (e) {
        if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || !exQ.offsetParent) return;
        var a = document.activeElement, tag = a && a.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (a && a.isContentEditable)) return;
        e.preventDefault(); exQ.focus();
      });
    }
    if (q('.rmk-exclear')) on(q('.rmk-exclear'), 'click', function () { exStyle = null; paintChip(); });

    /* ---------- starters modal ---------- */
    if (q('.rmk-grid')) on(q('.rmk-grid'), 'click', function (e) {
      var use = e.target.closest('[data-use]');
      if (use) { go('remake'); return; }
      var open = e.target.closest('[data-open]');
      if (open) openModal(+open.getAttribute('data-open'), open);
    });

    function openModal(i, opener) {
      var s = data.starters[i], slide = 0;
      overlay.hidden = false;
      overlay.innerHTML =
        '<div class="rmk-modal" role="dialog" aria-modal="true" aria-labelledby="' + uid + '-mt">' +
        '<button type="button" class="rmk-icon-btn rmk-modal-x" aria-label="Close preview">✕</button>' +
        '<div class="rmk-slides"><div class="rmk-slide" data-i="0" role="group" aria-roledescription="slide"><span>Slide 1</span></div>' +
          '<div class="rmk-arrows"><button type="button" class="rmk-icon-btn rmk-prev" aria-label="Previous slide">←</button>' +
          '<div class="rmk-dots">' + [0, 1, 2].map(function (d) { return '<button type="button" class="rmk-dotbtn" data-dot="' + d + '" aria-label="Go to slide ' + (d + 1) + '"></button>'; }).join('') + '</div>' +
          '<span class="rmk-ind" role="status" aria-live="polite">1 / 3</span>' +
          '<button type="button" class="rmk-icon-btn rmk-next" aria-label="Next slide">→</button></div></div>' +
        '<div class="rmk-info"><h2 id="' + uid + '-mt">' + esc(s[0]) + '</h2>' +
          '<div class="rmk-author-row"><span class="rmk-author"><span>' + esc(s[2]) + '</span><span class="rmk-star" aria-hidden="true">★</span><span>' + s[3] + ' stars</span></span>' +
          '<button type="button" class="rmk-icon-btn rmk-fav" aria-pressed="false" aria-label="Favourite this starter">☆</button></div>' +
          '<div class="rmk-about">' +
            [['About', s[1]], ['Use cases', 'Short social clips, product teasers, quick explainers.'], ['How to use', 'Pick the starter, add your link or idea, check the scenes.'], ['Output', 'An editable remake with ' + s[4].split(' / ')[0] + ' scenes, ready to review.']].map(function (r) {
              return '<div class="rmk-about-row"><h3>' + r[0] + '</h3><p>' + esc(r[1]) + '</p></div>';
            }).join('') + '</div>' +
          '<div class="rmk-modal-actions"><button type="button" class="rmk-btn rmk-copy">Copy starter content</button>' +
          '<button type="button" class="rmk-btn rmk-primary rmk-use-starter">Use starter</button></div>' +
          '<p class="rmk-status rmk-modal-msg" role="status" aria-live="polite"></p></div></div>';
      var dlg = q('.rmk-modal', overlay);
      var favBtn = q('.rmk-fav', overlay);
      function paint() {
        var sl = q('.rmk-slide', overlay);
        sl.setAttribute('data-i', slide); sl.innerHTML = '<span>Slide ' + (slide + 1) + '</span>';
        q('.rmk-ind', overlay).textContent = (slide + 1) + ' / 3';
        qa('[data-dot]', overlay).forEach(function (d) { d.setAttribute('aria-current', String(+d.getAttribute('data-dot') === slide)); });
      }
      function setFav() {
        var f = !!state.favs[i];
        favBtn.setAttribute('aria-pressed', String(f)); favBtn.textContent = f ? '★' : '☆';
      }
      paint(); setFav();
      function close() {
        overlay.removeEventListener('keydown', onKey, true);
        overlay.hidden = true; overlay.innerHTML = ''; modal = null;
        if (opener && document.contains(opener)) opener.focus();
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); }
        else if (e.key === 'Tab') {
          var f = qa(FOCUSABLE, dlg).filter(function (el) { return el.offsetParent !== null; });
          if (!f.length) return;
          var first = f[0], last = f[f.length - 1];
          if (!dlg.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
          else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }
      overlay.addEventListener('keydown', onKey, true);
      modal = { close: close };
      q('.rmk-modal-x', overlay).onclick = close;
      overlay.onclick = function (e) { if (e.target === overlay) close(); };
      q('.rmk-prev', overlay).onclick = function () { slide = (slide + 2) % 3; paint(); };
      q('.rmk-next', overlay).onclick = function () { slide = (slide + 1) % 3; paint(); };
      qa('[data-dot]', overlay).forEach(function (d) { d.onclick = function () { slide = +d.getAttribute('data-dot'); paint(); }; });
      favBtn.onclick = function () { state.favs[i] = !state.favs[i]; setFav(); };
      q('.rmk-use-starter', overlay).onclick = function () { opener = null; close(); go('remake'); q('.rmk-link').focus(); };
      q('.rmk-copy', overlay).onclick = function () {
        var msg = q('.rmk-modal-msg', overlay), text = s[0] + ' - ' + s[1];
        var ok = function () { msg.textContent = 'Copied.'; }, bad = function () { msg.textContent = 'Copy is not available here.'; };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, bad); else bad();
        } catch (err) { bad(); }
      };
      q('.rmk-modal-x', overlay).focus();
    }

    /* ---------- what the shared header asks about (deps.header) ---------- */
    function ordersSheet() { menuAction('My orders'); }
    function navName(route) { var n = navList.filter(function (x) { return x[0] === route; })[0]; return n ? n[1] : 'Home'; }
    /* where the person is; the last entry is the current page */
    function place() {
      var r = parseRoute();
      if (r.name !== 'task') return [{ t: navName(r.name) }];
      var list = real ? orders : data.tasks, t = list.filter(function (x) { return x.id === r.id; })[0] || (real ? null : list[0]);
      return [{ t: 'All tasks', run: ordersSheet }, { t: t ? (t.title || t.name) : 'Remake' }];
    }
    function search() {
      var out = [];
      navList.forEach(function (n) { if (n[0] !== 'shots' || ShotUI) out.push({ t: n[1], s: 'Page', k: n[0], run: function () { go(n[0]); } }); });
      (real ? orders : data.tasks).slice(0, 100).forEach(function (t) { out.push({ t: t.title || t.name, s: 'Task', k: 'remake order', run: function () { go('task/' + t.id); } }); });
      data.starters.forEach(function (x, i) { out.push({ t: x[0], s: 'Template', k: x[1], run: function () { go('starters'); setTimeout(function () { var b = q('[data-open="' + i + '"]'); if (b) b.click(); }, 0); } }); });
      EXS.forEach(function (x) {
        out.push({ t: x.title, s: 'Template', k: x.id + ' ' + x.category + ' ' + x.tagline, run: function () {
          go('starters');
          if (exBox) { exList = ''; exCat = ''; exQ.value = x.title; exPressed('data-wslist', 'aria-selected', q('[data-wslist=""]', exBox)); exPressed('data-wscat', 'aria-pressed', q('[data-wscat=""]', exBox)); exPaint(); }
        } });
      });
      [['My orders', 'My orders'], ['Connections & API keys', 'Connections & API keys'], ['Language', 'Language'], ['Theme', 'Theme: light or dark']].forEach(function (a) {
        out.push({ t: a[1], s: 'Action', k: 'settings', run: function () { menuAction(a[0]); } });
      });
      return out;
    }
    /* true only when leaving now would lose work: something is being made or saved, or typed words are not used yet */
    var editedLine = null;
    on(app, 'input', function (e) { if (e.target.closest('.rmk-frows')) editedLine = e.target; });
    function busy() {
      if (uploading > 0 || (filmUI && (filmUI.busy() || (filmUI.unsaved && filmUI.unsaved()))) || (shotUI && shotUI.busy && shotUI.busy()) || (avatarUI && avatarUI.busy())) return true;
      if (filmUI && filmUI.safe && filmUI.safe()) return false; /* written down in the user's storage */
      var change = q('.rmk-fchange'); if (!change) return false;
      var step = q('.rmk-film [data-step]:not([hidden])'); step = step ? step.getAttribute('data-step') : '1';
      if (step === '3') return false; /* the video is made and safe (see unsaved above): its words are saved */
      if (editedLine && editedLine.isConnected) return true;
      return step === '1' && !!(change.value.trim() || link.value.trim());
    }

    /* ---------- start ---------- */
    if (!location.hash) { try { history.replaceState(null, '', '#/remake'); } catch (e) { location.hash = '#/remake'; } }
    route();
    loadOrders();
    if (filmUI && filmUI.flush) window.addEventListener('pagehide', function () { if (filmUI) filmUI.flush(); });
    if (!takePendingLink()) comeBack(); else if (filmUI && filmUI.arm) filmUI.arm();

    /* After a reload the film that was open is opened again, from the user's own storage. */
    function comeBack() {
      if (!filmUI || !filmUI.restore || !real || !deps.apiRaw || !ordersMod || !ordersMod.readOpen) return;
      ordersMod.readOpen(deps.apiRaw, deps.fetch || window.fetch.bind(window)).then(function (got) { if (filmUI.restore(got) && got.order) curOrder = got.order; }, function () { filmUI.arm(); });
    }

    /* A link typed in the box on the front page (same browser, within the last hour) is put in the box here. Used once,
       and nothing runs by itself. */
    function takePendingLink() {
      if (deps.layout !== 'workspace' || !deps.api) return;
      var p = null;
      try {
        var raw = window.localStorage.getItem('syok_remake_pending_link');
        if (!raw) return;
        window.localStorage.removeItem('syok_remake_pending_link');
        p = JSON.parse(raw);
      } catch (e) { return; }
      if (!p || typeof p.u !== 'string' || p.u.length > 2000 || !/^https?:\/\/\S+$/i.test(p.u) || !(Date.now() - p.t >= 0 && Date.now() - p.t < 3600000)) return;
      var input = q('.rmk-link');
      input.value = p.u; input.dispatchEvent(new Event('input', { bubbles: true }));
      if (filmUI) filmUI.linkArrived(); else q('[data-panel="remake"] .rmk-status').textContent = 'Your link from the front page is here. Press the arrow to check it. Nothing has run yet.';
      return true;
    }

    return {
      getReference: function () { return reference; },
      pane: { open: paneOpen, toggle: toggleSide, width: function () { return q('.rmk-side').getBoundingClientRect().width; } },
      place: place, search: search, busy: busy,
      dark: function () { return !app.classList.contains('rmk-light'); },
      destroy: function () {
        if (faceUI) faceUI.destroy();
        if (shotUI) shotUI.destroy();
        if (avatarUI) avatarUI.destroy();
        if (modal) modal.close();
        cleanups.forEach(function (fn) { fn(); });
        cleanups = [];
        container.innerHTML = '';
      }
    };
  }

  return { mount: mount, sample: SAMPLE };
});
