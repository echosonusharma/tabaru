/* Tabaru landing page: overlay demo, calculator, new-tab replica.
   The demo mirrors the extension's real behaviour:
   - exact substring match in title+url ranks first (earliest hit on top)
   - everything else is ranked by Levenshtein distance against keywords
   - nothing is hidden while you type, results are only re-ordered */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ───────────── demo data ───────────── */

  var TABS = [
    { t: 'PR #142 · fix weather cache TTL', u: 'https://github.com/echosonusharma/tabaru/pull/142', src: 'open', w: 1, active: true, c: '#238636', l: 'G' },
    { t: 'Pull requests · echosonusharma', u: 'https://github.com/pulls', src: 'open', w: 1, c: '#238636', l: 'G' },
    { t: 'Design review · Figma', u: 'https://www.figma.com/file/tabaru-theme', src: 'open', w: 1, c: '#a259ff', l: 'F' },
    { t: 'Flexbox · MDN Web Docs', u: 'https://developer.mozilla.org/en-US/docs/Web/CSS/flex', src: 'open', w: 2, c: '#2a6fdb', l: 'M' },
    { t: 'The Rust async book', u: 'https://rust-lang.github.io/async-book/', src: 'open', w: 2, c: '#d3541f', l: 'R' },
    { t: 'PR review checklist · Notion', u: 'https://www.notion.so/team/review-checklist', src: 'recent', c: '#666', l: 'N' },
    { t: 'Pulling changes · git docs', u: 'https://git-scm.com/docs/git-pull', src: 'recent', c: '#f05133', l: 'g' },
    { t: 'Pod lifecycle · Kubernetes', u: 'https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/', src: 'recent', c: '#326ce5', l: 'K' }
  ];

  var BOOKMARKS = [
    { f: 'Docs', h: 200, t: 'MDN Web Docs', u: 'https://developer.mozilla.org/' },
    { f: 'Docs', h: 200, t: 'The Rust async book', u: 'https://rust-lang.github.io/async-book/' },
    { f: 'Docs', h: 200, t: 'Project docs · Notion', u: 'https://www.notion.so/team/project-docs' },
    { f: 'Dev tools', h: 150, t: 'Tabaru on GitHub', u: 'https://github.com/echosonusharma/tabaru' },
    { f: 'Dev tools', h: 150, t: 'Design review · Figma', u: 'https://www.figma.com/file/tabaru-theme' },
    { f: 'Reading', h: 30, t: 'Hacker News', u: 'https://news.ycombinator.com/' },
    { f: 'Reading', h: 30, t: 'Lobsters', u: 'https://lobste.rs/' }
  ];

  var COMMANDS = [
    { key: 's', label: 'Search', desc: 'Search the web or navigate to a domain', needsKw: true },
    { key: 'b', label: 'Bookmarks', desc: 'Search through your bookmarks', needsKw: true, custom: true },
    { key: 'd', label: 'Close duplicates', desc: 'Close duplicate tabs across all windows', needsKw: false },
    { key: 'c', label: 'Close matching', desc: 'Close every tab whose title or URL contains the keyword', needsKw: true },
    { key: 'sv', label: 'Save session', desc: "Snapshot the current window's tabs under a name", needsKw: true },
    { key: 'op', label: 'Open session', desc: 'Restore a saved session by name in a new window', needsKw: true, picker: true }
  ];

  var sessions = ['work', 'reading', 'trip-planning'];

  var STOP = ['a', 'an', 'and', 'the', 'of', 'in', 'on', 'to', 'for', 'is', 'it', 'at', 'by', 'or', 'as', 'be', 'with', 'from'];

  /* ───────────── search engine (same rules as the extension) ───────────── */

  function domain(u) {
    try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; }
  }

  function keywords(item) {
    var out = {};
    item.t.toLowerCase().split(/[^a-z0-9]+/).forEach(function (w) {
      if (w.length > 1 && STOP.indexOf(w) === -1) out[w] = 1;
    });
    try {
      var url = new URL(item.u);
      var host = url.hostname.replace(/^www\./, '').split('.')[0];
      if (host) out[host] = 1;
      url.pathname.split('/').forEach(function (p) {
        if (p.length > 1 && STOP.indexOf(p) === -1) out[p.toLowerCase()] = 1;
      });
    } catch (e) { /* not a URL */ }
    return Object.keys(out);
  }

  function lev(a, b) {
    var m = a.length, n = b.length, row = [], i, j, prev, tmp;
    if (!m) return n;
    if (!n) return m;
    for (j = 0; j <= m; j++) row[j] = j;
    for (i = 1; i <= n; i++) {
      prev = row[0];
      row[0] = i;
      for (j = 1; j <= m; j++) {
        tmp = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (b[i - 1] === a[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return row[m];
  }

  function rank(query, items) {
    var q = query.toLowerCase();
    if (!q) return items.slice();
    var scored = items.map(function (it, i) {
      var full = (it.t + ' ' + it.u).toLowerCase();
      var idx = full.indexOf(q);
      if (idx !== -1) return { it: it, fts: 1, idx: idx, ld: 0, i: i };
      var kws = keywords(it);
      var ld = kws.length ? Math.min.apply(null, kws.map(function (k) { return lev(q, k); })) : Infinity;
      return { it: it, fts: 0, idx: Infinity, ld: ld, i: i };
    });
    scored.sort(function (a, b) {
      if (a.fts !== b.fts) return b.fts - a.fts;
      if (a.fts === 1) return (a.idx - b.idx) || (a.i - b.i);
      return (a.ld - b.ld) || (a.i - b.i);
    });
    return scored.map(function (s) { return s.it; });
  }

  /* ───────────── calculator (same grammar as the extension) ───────────── */

  var FUNCS = { sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, log: Math.log, log2: Math.log2, log10: Math.log10, exp: Math.exp };
  var CONSTS = { pi: Math.PI, e: Math.E, tau: Math.PI * 2 };

  function tokenize(s) {
    var toks = [], i = 0, c, j;
    while (i < s.length) {
      c = s[i];
      if (c === ' ' || c === '\t' || c === ',') { i++; continue; }
      if ((c >= '0' && c <= '9') || c === '.') {
        j = i;
        while (j < s.length && ((s[j] >= '0' && s[j] <= '9') || s[j] === '.')) j++;
        toks.push({ t: 'n', v: parseFloat(s.slice(i, j)) });
        i = j;
      } else if (c >= 'a' && c <= 'z') {
        j = i;
        while (j < s.length && ((s[j] >= 'a' && s[j] <= 'z') || (s[j] >= '0' && s[j] <= '9'))) j++;
        toks.push({ t: 'id', v: s.slice(i, j) });
        i = j;
      } else if (s.slice(i, i + 2) === '**') { toks.push({ t: 'op', v: '**' }); i += 2; }
      else if (c === '^') { toks.push({ t: 'op', v: '**' }); i++; }
      else if ('+-*/%'.indexOf(c) !== -1) { toks.push({ t: 'op', v: c }); i++; }
      else if (c === '(') { toks.push({ t: 'lp' }); i++; }
      else if (c === ')') { toks.push({ t: 'rp' }); i++; }
      else throw new Error('bad char');
    }
    toks.push({ t: 'eof' });
    return toks;
  }

  function evaluate(src) {
    var toks = tokenize(src.toLowerCase()), p = 0;
    function peek() { return toks[p]; }
    function next() { return toks[p++]; }
    function isOp(v) { return peek().t === 'op' && peek().v === v; }

    function expr() {
      var v = term();
      while (isOp('+') || isOp('-')) { var o = next().v; var r = term(); v = o === '+' ? v + r : v - r; }
      return v;
    }
    function term() {
      var v = power();
      while (isOp('*') || isOp('/') || isOp('%')) {
        var o = next().v; var r = power();
        v = o === '*' ? v * r : o === '/' ? v / r : v % r;
      }
      return v;
    }
    function power() {
      var b = unary();
      if (isOp('**')) { next(); return Math.pow(b, power()); }
      return b;
    }
    function unary() {
      if (isOp('-')) { next(); return -unary(); }
      if (isOp('+')) { next(); return unary(); }
      return atom();
    }
    function atom() {
      var t = next();
      if (t.t === 'n') return t.v;
      if (t.t === 'lp') { var v = expr(); if (next().t !== 'rp') throw new Error('rp'); return v; }
      if (t.t === 'id') {
        if (CONSTS.hasOwnProperty(t.v)) return CONSTS[t.v];
        if (FUNCS.hasOwnProperty(t.v)) {
          if (next().t !== 'lp') throw new Error('lp');
          var a = expr();
          if (next().t !== 'rp') throw new Error('rp');
          return FUNCS[t.v](a);
        }
      }
      throw new Error('unexpected');
    }

    var out = expr();
    if (peek().t !== 'eof') throw new Error('trailing');
    return out;
  }

  function mathResult(q) {
    var s = q.trim().replace(/(\d),(?=\d)/g, '$1');
    if (!s || !/[-+*/%^(]/.test(s.replace(/^[-+]/, '')) && !/[a-z]\(/i.test(s)) return null;
    try {
      var n = evaluate(s);
      if (typeof n !== 'number' || !isFinite(n)) return null;
      return { expr: s, display: String(parseFloat(n.toPrecision(10))) };
    } catch (e) { return null; }
  }

  /* ───────────── overlay replica ───────────── */

  var input = $('q');
  var body = $('ov-body');
  var hints = $('ov-hints');
  var ovIcon = $('ov-icon');
  var sel = 0;
  var rows = [];          // actionable rows for the current view: { run: fn }
  var toastTimer = null;
  var copied = false;

  function icon(id, cls) { return '<svg class="' + (cls || '') + '" aria-hidden="true"><use href="#' + id + '"/></svg>'; }

  function tabRow(tab, i) {
    var cls = 'ov-item' + (tab.active ? ' active' : '') + (tab.src === 'recent' ? ' recent' : '');
    var badge = '';
    if (tab.src === 'recent') badge = '<div class="badge hist" title="Recently closed tab">' + icon('i-history') + '<span>Recently Closed</span></div>';
    else if (tab.w === 2) badge = '<div class="badge" title="In another window">' + icon('i-window') + '<span>Other Window</span></div>';
    return '<li id="opt' + i + '" class="' + cls + '" role="option" data-i="' + i + '">' +
      '<span class="fav" style="background:' + tab.c + '" aria-hidden="true">' + esc(tab.l) + '</span>' +
      '<div class="ov-info"><span class="ov-title">' + esc(tab.t) + '</span><span class="ov-url">' + esc(domain(tab.u)) + '</span></div>' + badge + '</li>';
  }

  function cmdRow(c, i) {
    return '<li id="opt' + i + '" class="ov-item" role="option" data-i="' + i + '">' +
      '<div class="cmd-ico">' + icon('i-command') + '</div>' +
      '<div class="ov-info"><span class="ov-title">' + esc(c.label) + '</span><span class="ov-url">' + esc(c.desc) + '</span></div>' +
      '<kbd class="cmd-key">!' + esc(c.key) + '</kbd></li>';
  }

  function previewBlock(action, kw) {
    return '<div class="ov-preview"><div class="cmd-ico">' + icon('i-command') + '</div>' +
      '<div class="txt"><span class="act">' + esc(action) + '</span><span class="kw">' + esc(kw) + '</span></div><kbd class="cmd-key">↵</kbd></div>';
  }

  function hintHtml(mode) {
    var k = function (s) { return '<kbd>' + s + '</kbd>'; };
    if (mode === 'action') return '<span>' + k('↵') + ' run</span><span>' + k('esc') + ' clear</span>';
    if (mode === 'command') return '<span>' + k('↑') + ' ' + k('↓') + ' history</span><span>' + k('↵') + ' execute</span><span>' + k('esc') + ' clear</span>';
    return '<span>' + k('↑') + ' ' + k('↓') + ' navigate</span><span>' + k('↵') + ' open</span><span>' + k('esc') + ' clear</span>';
  }

  function toast(msg) {
    hints.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { hints.innerHTML = hintHtml(currentMode); }, 2200);
  }

  var currentMode = 'normal';

  function render(keepSel) {
    var q = input.value;
    var html = '';
    rows = [];
    var cmdMode = false;
    currentMode = 'normal';

    var m;
    if (q.charAt(0) === '!') {
      if ((m = /^!(\S*)$/.exec(q))) {
        /* suggesting commands */
        var f = m[1].toLowerCase();
        var list = !f ? COMMANDS : COMMANDS.filter(function (c) { return c.key.indexOf(f) === 0 || c.label.toLowerCase().indexOf(f) !== -1; });
        cmdMode = true;
        if (!list.length) {
          html = '<div class="ov-empty">No such command. Type ! to see them all.</div>';
        } else {
          html = '<div class="ov-count">Available Commands</div><ul class="ov-list" role="listbox" aria-label="Commands">' +
            list.map(function (c, i) { rows.push({ run: function () { setQuery('!' + c.key + ' '); } }); return cmdRow(c, i); }).join('') + '</ul>';
        }
      } else if ((m = /^!(\S+)\s(.*)$/.exec(q)) && COMMANDS.some(function (c) { return c.key === m[1].toLowerCase(); })) {
        cmdMode = true;
        var cmd = COMMANDS.filter(function (c) { return c.key === m[1].toLowerCase(); })[0];
        var kw = m[2].trim();
        html = commandBody(cmd, kw);
      } else {
        cmdMode = true;
        html = '<div class="ov-empty">No such command. Type ! to see them all.</div>';
      }
    } else {
      var math = mathResult(q);
      var ranked = rank(q, TABS);
      if (math) {
        html += '<div class="ov-math" id="opt0" role="option" data-i="0" title="Click to copy"><span class="eq">=</span><span class="expr">' + esc(math.expr) + '</span><span>=</span><span class="val">' + esc(math.display) + '</span>' + (copied ? '<span class="copied">Copied!</span>' : '') + '</div>';
        rows.push({ run: function () { copyText(math.display); } });
      }
      var offset = rows.length;
      html += '<div class="ov-count">' + ranked.length + ' result' + (ranked.length !== 1 ? 's' : '') + '</div><ul class="ov-list" role="listbox" aria-label="Tabs">' +
        ranked.map(function (t, i) {
          rows.push({ run: function () { toast(t.src === 'recent' ? 'Demo: Tabaru would restore this tab' : 'Demo: Tabaru would switch to this tab'); } });
          return tabRow(t, i + offset);
        }).join('') + '</ul>';
    }

    if (cmdMode && !html) html = '';
    body.innerHTML = html;
    input.classList.toggle('is-cmd', cmdMode);
    ovIcon.innerHTML = '<use href="#' + (cmdMode ? 'i-command' : 'i-search') + '"/>';
    hints.innerHTML = hintHtml(currentMode);

    sel = keepSel ? Math.min(sel, Math.max(rows.length - 1, 0)) : 0;
    paintSel();
  }

  function commandBody(cmd, kw) {
    if (cmd.custom) return bookmarkBody(kw);

    var h = '';
    if (cmd.picker) {
      currentMode = 'command';
      var preview = kw ? previewBlock(cmd.label, kw) : '';
      if (kw) rows.push({ run: function () { toast('Demo: Tabaru would open the "' + kw + '" session in a new window'); }, preview: true });
      var offset = rows.length;
      h += preview;
      if (sessions.length) {
        h += '<div class="ov-count">Saved sessions</div><ul class="ov-list" role="listbox" aria-label="Saved sessions">' +
          sessions.map(function (s, i) {
            rows.push({ run: function () { setQuery('!op ' + s); } });
            return '<li id="opt' + (i + offset) + '" class="ov-item" role="option" data-i="' + (i + offset) + '"><div class="cmd-ico">' + icon('i-history') + '</div><div class="ov-info"><span class="ov-title">' + esc(s) + '</span></div>' +
              '<button type="button" class="ov-del" data-del="' + esc(s) + '" aria-label="Delete session ' + esc(s) + '">×</button></li>';
          }).join('') + '</ul>';
      } else if (!kw) {
        h += '<div class="ov-panel"><div class="cmd-ico">' + icon('i-command') + '</div><p>' + esc(cmd.desc) + '</p><em>No saved sessions yet. Try !sv work</em></div>';
      }
      return h;
    }

    if (cmd.needsKw === false) {
      currentMode = 'action';
      rows.push({ run: function () { toast('Demo: Tabaru would close the duplicate tabs'); } });
      return previewBlock(cmd.label, cmd.desc);
    }

    currentMode = 'command';
    if (!kw) {
      return '<div class="ov-panel"><div class="cmd-ico">' + icon('i-command') + '</div><p>' + esc(cmd.desc) + '</p><em>Type a keyword to continue</em></div>';
    }
    var action = cmd.label;
    if (cmd.key === 's') action = /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(kw) ? 'Navigate to' : 'Search the web for';
    rows.push({ run: function () { toast('Demo: Tabaru would run "!' + cmd.key + ' ' + kw + '"'); } });
    return previewBlock(action, kw);
  }

  function bookmarkBody(kw) {
    currentMode = 'bookmark';
    var list = BOOKMARKS;
    if (kw) {
      var q = kw.toLowerCase();
      list = BOOKMARKS.filter(function (b) {
        return (b.t + ' ' + b.u).toLowerCase().indexOf(q) !== -1 ||
          keywords({ t: b.t, u: b.u }).some(function (k) { return lev(q, k) <= 2; });
      });
    }
    if (!list.length) return '<div class="ov-empty">No bookmarks found</div>';

    var seen = [], groups = {};
    list.forEach(function (b) { if (!groups[b.f]) { groups[b.f] = []; seen.push(b.f); } groups[b.f].push(b); });

    var idx = 0;
    var out = '<div class="ov-count">' + list.length + ' bookmark' + (list.length !== 1 ? 's' : '') + '</div><ul class="ov-list" role="listbox" aria-label="Bookmarks">';
    seen.forEach(function (f) {
      var g = groups[f];
      out += '<li class="folder" style="--h:' + g[0].h + '" role="presentation"><i></i><span>' + esc(f) + '</span><span>' + g.length + '</span></li>';
      g.forEach(function (b) {
        rows.push({ run: function () { toast('Demo: Tabaru would open ' + domain(b.u)); } });
        out += '<li id="opt' + idx + '" class="ov-item" role="option" data-i="' + idx + '"><span class="fav" style="background:hsl(' + b.h + ',45%,38%)" aria-hidden="true">' + esc(b.t.charAt(0)) + '</span>' +
          '<div class="ov-info"><span class="ov-title">' + esc(b.t) + '</span><span class="ov-url">' + esc(domain(b.u)) + '</span></div></li>';
        idx++;
      });
    });
    return out + '</ul>';
  }

  function paintSel() {
    var items = body.querySelectorAll('[data-i]');
    for (var i = 0; i < items.length; i++) {
      var on = Number(items[i].getAttribute('data-i')) === sel;
      items[i].classList.toggle('selected', on);
      items[i].setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) {
        input.setAttribute('aria-activedescendant', items[i].id);
        var list = items[i].closest('.ov-list');
        if (list) {
          var top = items[i].offsetTop, bottom = top + items[i].offsetHeight;
          if (top < list.scrollTop) list.scrollTop = top - 4;
          else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 4;
        }
      }
    }
  }

  function setQuery(v) {
    input.value = v;
    copied = false;
    render(false);
    input.focus({ preventScroll: true });
  }

  function copyText(text) {
    try {
      navigator.clipboard.writeText(text).then(done, done);
    } catch (e) { done(); }
    function done() {
      copied = true;
      render(true);
      setTimeout(function () { copied = false; if (input.value === text || mathResult(input.value)) render(true); }, 1400);
    }
  }

  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-expanded', 'true');
  input.setAttribute('aria-controls', 'ov-body');
  input.addEventListener('input', function () { copied = false; render(false); });

  input.addEventListener('keydown', function (e) {
    var n = rows.length;
    if (e.key === 'ArrowDown' && n) { e.preventDefault(); sel = (sel + 1) % n; paintSel(); }
    else if (e.key === 'ArrowUp' && n) { e.preventDefault(); sel = (sel - 1 + n) % n; paintSel(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (rows[sel]) rows[sel].run(); }
    else if (e.key === 'Escape') { setQuery(''); }
  });

  body.addEventListener('click', function (e) {
    var del = e.target.closest('[data-del]');
    if (del) {
      var name = del.getAttribute('data-del');
      sessions = sessions.filter(function (s) { return s !== name; });
      render(true);
      return;
    }
    var item = e.target.closest('[data-i]');
    if (!item) return;
    sel = Number(item.getAttribute('data-i'));
    paintSel();
    if (rows[sel]) rows[sel].run();
    input.focus({ preventScroll: true });
  });

  function jumpTo(q) {
    var stage = $('search');
    if (stage && stage.getBoundingClientRect().top < 0) stage.scrollIntoView();
    setQuery(q);
  }

  document.addEventListener('click', function (e) {
    var chip = e.target.closest && e.target.closest('[data-q]');
    if (!chip) return;
    jumpTo(chip.getAttribute('data-q'));
  });

  render(false);

  /* ───────────── new tab replica ───────────── */

  var nt = $('nt'), bg = $('nt-bg'), fx = $('nt-fx');
  if (!nt || !bg || !fx) return;

  var bgx = bg.getContext('2d'), fxx = fx.getContext('2d');
  var W = 0, H = 0, D = 1;
  var effect = 'stars', wallpaper = 'gradient', clock = '24h';
  var parts = [], flash = 0, nextBolt = 0;
  var life = null, lifeAcc = 0, lifeStill = 0;
  var CELL = 14;

  function fit() {
    var r = nt.getBoundingClientRect();
    D = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    [bg, fx].forEach(function (c) { c.width = W * D; c.height = H * D; });
    bgx.setTransform(D, 0, 0, D, 0, 0);
    fxx.setTransform(D, 0, 0, D, 0, 0);
    seedParts();
    seedLife();
    paintBg();
    frame(0);
  }

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function seedParts() {
    var n = effect === 'stars' ? 110 : effect === 'rain' ? 130 : effect === 'storm' ? 210 : effect === 'snow' ? 90 : effect === 'fog' ? 6 : 0;
    parts = [];
    for (var i = 0; i < n; i++) {
      parts.push({ x: rnd(0, W), y: rnd(0, H), s: rnd(0.4, 1), o: rnd(0, 6.28), r: rnd(0.6, 1.7) });
    }
  }

  function seedLife() {
    if (wallpaper !== 'life') { life = null; return; }
    var cols = Math.ceil(W / CELL), rowsN = Math.ceil(H / CELL);
    life = { cols: cols, rows: rowsN, cur: new Uint8Array(cols * rowsN), nxt: new Uint8Array(cols * rowsN) };
    for (var i = 0; i < life.cur.length; i++) life.cur[i] = Math.random() < 0.24 ? 1 : 0;
    lifeStill = 0;
  }

  function stepLife() {
    var L = life, c = L.cols, r = L.rows, changed = 0, alive = 0;
    for (var y = 0; y < r; y++) {
      for (var x = 0; x < c; x++) {
        var n = 0;
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            if (dx || dy) n += L.cur[((y + dy + r) % r) * c + ((x + dx + c) % c)];
          }
        }
        var i = y * c + x, v = L.cur[i];
        var nv = v ? (n === 2 || n === 3 ? 1 : 0) : (n === 3 ? 1 : 0);
        L.nxt[i] = nv;
        if (nv !== v) changed++;
        alive += nv;
      }
    }
    var t = L.cur; L.cur = L.nxt; L.nxt = t;
    lifeStill = changed < 4 ? lifeStill + 1 : 0;
    if (!alive || lifeStill > 25) seedLife();
  }

  function paintBg() {
    bgx.clearRect(0, 0, W, H);
    if (wallpaper === 'gradient') {
      var g = bgx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#243b55');
      g.addColorStop(1, '#0d1117');
      bgx.fillStyle = g;
    } else {
      bgx.fillStyle = wallpaper === 'solid' ? '#161b24' : '#0d1117';
    }
    bgx.fillRect(0, 0, W, H);
    if (wallpaper === 'life' && life) {
      bgx.fillStyle = 'rgba(255,255,255,0.32)';
      for (var y = 0; y < life.rows; y++) {
        for (var x = 0; x < life.cols; x++) {
          if (life.cur[y * life.cols + x]) bgx.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
        }
      }
    }
  }

  function drawFx(t, dt) {
    fxx.clearRect(0, 0, W, H);
    var i, p;
    if (effect === 'stars') {
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        fxx.fillStyle = 'rgba(255,255,255,' + (0.25 + 0.75 * Math.abs(Math.sin(t * 0.0006 * (0.5 + p.s) + p.o))).toFixed(3) + ')';
        fxx.beginPath(); fxx.arc(p.x, p.y, p.r, 0, 6.283); fxx.fill();
      }
    } else if (effect === 'rain' || effect === 'storm') {
      var heavy = effect === 'storm';
      fxx.strokeStyle = heavy ? 'rgba(190,210,255,0.55)' : 'rgba(190,210,255,0.4)';
      fxx.lineWidth = 1;
      fxx.beginPath();
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        var len = 10 + p.s * 14, slant = heavy ? 0.45 : 0.18;
        fxx.moveTo(p.x, p.y); fxx.lineTo(p.x - len * slant, p.y + len);
        p.y += dt * (0.5 + p.s * (heavy ? 0.9 : 0.6)); p.x -= dt * slant * 0.5;
        if (p.y > H) { p.y = -20; p.x = rnd(0, W + 40); }
        if (p.x < -20) p.x = W + 10;
      }
      fxx.stroke();
      if (heavy) {
        if (t > nextBolt) { flash = 1; nextBolt = t + rnd(2200, 5200); }
        if (flash > 0.01) { fxx.fillStyle = 'rgba(255,255,255,' + (flash * 0.28).toFixed(3) + ')'; fxx.fillRect(0, 0, W, H); flash *= 0.9; }
      }
    } else if (effect === 'snow') {
      fxx.fillStyle = 'rgba(255,255,255,0.85)';
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        fxx.beginPath(); fxx.arc(p.x + Math.sin(t * 0.001 * p.s + p.o) * 12, p.y, p.r * 1.5, 0, 6.283); fxx.fill();
        p.y += dt * 0.04 * (0.5 + p.s);
        if (p.y > H + 4) { p.y = -4; p.x = rnd(0, W); }
      }
    } else if (effect === 'fog') {
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        var r = 120 + p.r * 80, cx = ((p.x + t * 0.012 * (0.4 + p.s)) % (W + 2 * r)) - r, cy = (p.y * 0.7) + H * 0.2;
        var g = fxx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, 'rgba(200,210,220,0.18)'); g.addColorStop(1, 'rgba(200,210,220,0)');
        fxx.fillStyle = g; fxx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
  }

  var last = 0, running = false, visible = true, raf = 0;

  function frame(t) {
    var dt = Math.min(t - last, 60) || 16;
    last = t;
    drawFx(t, dt);
    if (wallpaper === 'life' && life && !reduceMotion) {
      lifeAcc += dt;
      if (lifeAcc > 140) { lifeAcc = 0; stepLife(); paintBg(); }
    }
  }

  function loop(t) {
    frame(t);
    raf = running ? requestAnimationFrame(loop) : 0;
  }

  function sync() {
    var want = !reduceMotion && visible && !document.hidden && (effect !== 'none' || wallpaper === 'life');
    if (want && !running) { running = true; raf = requestAnimationFrame(loop); }
    else if (!want && running) { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
    if (!want) frame(0);
  }

  function radio(name, fn) {
    var els = document.querySelectorAll('input[name="' + name + '"]');
    for (var i = 0; i < els.length; i++) {
      els[i].addEventListener('change', function (e) { if (e.target.checked) fn(e.target.value); });
    }
  }

  radio('fx', function (v) { effect = v; seedParts(); sync(); });
  radio('wp', function (v) { wallpaper = v; seedLife(); paintBg(); sync(); });
  radio('clock', function (v) { clock = v; tick(); });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; sync(); }).observe(nt);
  }
  document.addEventListener('visibilitychange', sync);
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(nt); else window.addEventListener('resize', fit);

  /* greeting, clock, date */
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function tick() {
    var d = new Date(), h = d.getHours();
    $('nt-greet').textContent = h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening';
    var shown = clock === '12h' ? (h % 12 || 12) + ':' + pad(d.getMinutes()) + ' ' + (h < 12 ? 'AM' : 'PM') : pad(h) + ':' + pad(d.getMinutes());
    $('nt-time').textContent = shown;
    $('nt-date').textContent = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  }
  tick();
  setInterval(tick, 15000);

  fit();
  sync();
})();
