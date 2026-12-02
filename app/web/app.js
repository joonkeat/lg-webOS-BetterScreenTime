/* Better Screen time: phone & browser page, served by the TV's background service. */
(function () {
  'use strict';
  var icon = window.icon;
  var root = document.getElementById('root');
  var S = {
    token: null, info: null, st: null, tab: 'home', logs: [], logSeq: 0, logFilter: 'all', errorsOnly: false,
    timers: [], frameAt: 0
  };
  try { S.token = localStorage.getItem('st_token'); } catch (e) { /* private mode */ }

  // ---------- helpers ----------
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { add(el, x); }); return; }
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  function ico(name, size) { return h('span', { class: 'ico', html: icon(name, size || 20) }); }
  function clock(t) { return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function ago(t) {
    var s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return s + ' s ago';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    return clock(t);
  }
  var toastTimer;
  function toast(msg, kind) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.className = 'show' + (kind ? ' ' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = ''; }, 2200);
  }
  function api(method, path, body) {
    var opts = { method: method, headers: { 'Content-Type': 'application/json' } };
    if (S.token) opts.headers['X-Token'] = S.token;
    if (body) opts.body = JSON.stringify(body);
    return fetch('/api' + path, opts).then(function (r) {
      if (r.status === 401) { signOut('Your session ended. Enter the PIN again.'); throw new Error('auth'); }
      return r.json();
    });
  }
  function every(ms, fn) { S.timers.push(setInterval(function () { if (!document.hidden) fn(); }, ms)); }
  function clearTimers() { S.timers.forEach(clearInterval); S.timers = []; }

  // Segmented control: one sliding thumb, options never swap places.
  function segmented(values, labels, value, onPick, extraClass) {
    var el = h('div', { class: 'seg ' + (extraClass || ''), role: 'radiogroup' });
    var thumb = h('span', { class: 'seg-thumb' });
    el.appendChild(thumb);
    var btns = values.map(function (v, i) {
      var b = h('button', { type: 'button', role: 'radio', class: 'seg-opt', onclick: function () {
        if (v === value) return;
        value = v; place(); onPick(v);
      } }, labels[i]);
      el.appendChild(b);
      return b;
    });
    function place() {
      var i = values.indexOf(value);
      btns.forEach(function (b, j) { b.setAttribute('aria-checked', j === i ? 'true' : 'false'); b.classList.toggle('on', j === i); });
      el.style.setProperty('--n', values.length);
      el.style.setProperty('--i', Math.max(0, i));
      thumb.style.opacity = i < 0 ? '0' : '1';
    }
    place();
    el.set = function (v) { value = v; place(); };
    return el;
  }
  function fmtLeft(ms) { var t = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') + t % 60; }
  function stepper(value, min, max, fmt, onChange) {
    var val = h('span', { class: 'step-val' }, fmt(value));
    function go(d) {
      var n = Math.max(min, Math.min(max, value + d));
      if (n === value) return;
      value = n; val.textContent = fmt(value);
      val.classList.remove('tick-up', 'tick-down'); void val.offsetWidth; val.classList.add(d > 0 ? 'tick-up' : 'tick-down');
      onChange(value);
    }
    return h('div', { class: 'stepper' },
      h('button', { type: 'button', class: 'step-btn', 'aria-label': 'Less', onclick: function () { go(-1); }, html: icon('chevron-left', 20) }),
      val,
      h('button', { type: 'button', class: 'step-btn', 'aria-label': 'More', onclick: function () { go(1); }, html: icon('chevron-right', 20) }));
  }
  function row(label, hint, control) {
    return h('div', { class: 'row' }, h('div', { class: 'row-label' }, h('div', null, label), hint ? h('div', { class: 'hint' }, hint) : null), control);
  }

  function saveConfig(patch, msg) {
    return api('POST', '/config', { patch: patch }).then(function (r) {
      if (r.ok) { S.st.config = r.config; toast(msg || 'Saved'); }
      else toast(r.error || 'Could not save', 'bad');
      return r;
    }).catch(function () {});
  }

  // ---------- sign in ----------
  function signOut(msg) {
    S.token = null;
    try { localStorage.removeItem('st_token'); } catch (e) { /* ignore */ }
    clearTimers();
    login(msg);
  }

  // Keypad shared by sign-in and Change PIN: checks itself once the last digit is in.
  var keyHandler = null;
  document.addEventListener('keydown', function (e) { if (keyHandler) keyHandler(e); });
  function pinPad(len, onFull) {
    var pin = '', busy = false;
    var dots = h('div', { class: 'dots' });
    for (var i = 0; i < len; i++) dots.appendChild(h('span'));
    var note = h('p', { class: 'pin-note' }, '');
    function render() { Array.prototype.forEach.call(dots.children, function (d, i) { d.className = i < pin.length ? 'on' : ''; }); }
    function press(d) {
      if (busy || pin.length >= len) return;
      pin += d; render(); note.textContent = ''; note.className = 'pin-note';
      if (pin.length === len) { busy = true; setTimeout(function () { onFull(pin, api); }, 160); }
    }
    function del() { if (!busy) { pin = pin.slice(0, -1); render(); } }
    var pad = h('div', { class: 'keypad' });
    [1, 2, 3, 4, 5, 6, 7, 8, 9].forEach(function (d) { pad.appendChild(h('button', { type: 'button', class: 'key', onclick: function () { press(d); } }, String(d))); });
    pad.appendChild(h('span'));
    pad.appendChild(h('button', { type: 'button', class: 'key', onclick: function () { press(0); } }, '0'));
    pad.appendChild(h('button', { type: 'button', class: 'key icon-key', 'aria-label': 'Delete', onclick: del, html: icon('delete', 26) }));
    keyHandler = function (e) { if (/^[0-9]$/.test(e.key)) press(+e.key); else if (e.key === 'Backspace') del(); };
    var api = {
      dots: dots, note: note, pad: pad,
      checking: function (on) { dots.classList.toggle('checking', on); },
      fail: function (msg) {
        pin = ''; busy = false; render();
        note.textContent = msg; note.className = 'pin-note bad';
        dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake');
      },
      reset: function (msg) { pin = ''; busy = false; render(); note.textContent = msg || ''; note.className = 'pin-note'; },
      note: note
    };
    return api;
  }

  function login(msg) {
    var pp = pinPad((S.info && S.info.pinLength) || 4, function (pin, k) {
      k.checking(true);
      fetch('/api/pin/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: pin }) })
        .then(function (r) { return r.json(); })
        .then(function (r) {
          k.checking(false);
          if (r.ok) {
            S.token = r.token;
            try { localStorage.setItem('st_token', r.token); } catch (e) { /* ignore */ }
            keyHandler = null;
            start();
            return;
          }
          k.fail(r.lockedFor ? 'Too many tries. Try again in ' + Math.ceil(r.lockedFor / 60) + ' min.' : 'Wrong PIN');
        }, function () { k.checking(false); k.fail('Can’t reach the TV'); });
    });
    if (msg) { pp.note.textContent = msg; pp.note.className = 'pin-note bad'; }
    root.innerHTML = '';
    root.className = 'login';
    root.appendChild(h('main', { class: 'login-card enter' },
      h('div', { class: 'login-mark', html: icon('tv', 28) }),
      h('h1', null, 'Better Screen time'),
      h('p', { class: 'muted' }, 'Enter the parent PIN'),
      pp.dots, pp.note, pp.pad));
  }

  // Bottom sheet with a keypad (Change PIN).
  function pinSheet(title, sub, onDone, len, alt) {
    var prevHandler = keyHandler;
    var scrim = h('div', { class: 'scrim' });
    function close() { scrim.classList.add('out'); keyHandler = prevHandler; setTimeout(function () { scrim.remove(); }, 260); }
    var pp = pinPad(len || 4, function (pin, k) { onDone(pin, k, close); });
    var titleEl = h('div', { class: 'sheet-title' }, title), subEl = h('p', { class: 'muted' }, sub);
    var sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'sheet-grab' }), titleEl, subEl, pp.dots, pp.note, pp.pad,
      alt ? h('button', { type: 'button', class: 'btn quiet block', onclick: function () { close(); alt.fn(); } }, alt.label) : null,
      h('button', { type: 'button', class: 'btn quiet block', onclick: close }, 'Cancel'));
    scrim.appendChild(sheet);
    scrim.addEventListener('click', function (e) { if (e.target === scrim) close(); });
    document.body.appendChild(scrim);
    return { setText: function (t, s2) { titleEl.textContent = t; subEl.textContent = s2; }, close: close };
  }

  function notSetUp() {
    root.className = 'login';
    root.innerHTML = '';
    root.appendChild(h('main', { class: 'login-card enter' },
      h('div', { class: 'login-mark', html: icon('tv', 28) }),
      h('h1', null, 'Finish setup on the TV'),
      h('p', { class: 'muted' }, 'Open Better Screen time on the TV, create the parent PIN, then come back here.'),
      h('button', { type: 'button', class: 'btn primary', onclick: boot }, 'Check again')));
  }

  // ---------- shell ----------
  var TABS = [
    ['home', 'Home', 'house'], ['settings', 'Settings', 'sliders-horizontal'],
    ['detect', 'Detection', 'scan-eye'], ['logs', 'Logs', 'terminal']
  ];
  var shell = {};
  function start() {
    document.onkeydown = null;
    clearTimers();
    refresh().then(function () {
      buildShell();
      show(location.hash.replace('#', '') || 'home');
      every(3000, function () { refresh().then(update); });
    });
  }
  function refresh() {
    return api('GET', '/state?lite=1').then(function (st) { S.st = st; return st; });
  }
  // This page ships with the TV app; the background service only picks up a new version
  // after restart.sh or a reboot. Say so plainly instead of showing half-working controls.
  var PAGE_VERSION = '1.8.0';
  function serviceOutdated() { return S.info && S.info.version && S.info.version !== PAGE_VERSION; }
  function outdatedNote() {
    return h('section', { class: 'card outdated', role: 'alert' },
      h('div', { class: 'outdated-title' }, ico('circle-alert', 20), h('span', null, 'Restart the TV\u2019s service to finish updating')),
      h('p', { class: 'hint' }, 'The app is ' + PAGE_VERSION + ' but the service still running is ' + S.info.version + ', so new settings won\u2019t work yet. Over SSH run:'),
      h('code', { class: 'restart-cmd' }, 'sh ' + (S.info.appDir || '/media/developer/apps/usr/palm/applications/com.betterscreentime.tv') + '/scripts/restart.sh'),
      h('p', { class: 'hint' }, 'Or turn the TV fully off and on. Then reload this page.'));
  }
  function buildShell() {
    root.className = 'app';
    root.innerHTML = '';
    shell.pill = h('div', { class: 'pill' });
    shell.main = h('main', { class: 'content' });
    function navItems(cls) {
      return TABS.map(function (t) {
        var a = h('a', { href: '#' + t[0], class: cls, 'data-tab': t[0], onclick: function (e) { e.preventDefault(); show(t[0]); } }, ico(t[2], 22), h('span', null, t[1]));
        return a;
      });
    }
    shell.side = h('nav', { class: 'sidebar', 'aria-label': 'Sections' },
      h('div', { class: 'brand' }, ico('tv', 22), h('span', null, 'Better Screen time')),
      navItems('side-link'),
      h('button', { type: 'button', class: 'side-link signout', onclick: function () { signOut(); } }, ico('log-out', 22), h('span', null, 'Sign out')));
    shell.tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Sections' }, navItems('tab'));
    shell.top = h('header', { class: 'topbar' },
      h('div', { class: 'top-title' }, h('span', { class: 'top-name' }), shell.pill),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Sign out', onclick: function () { signOut(); }, html: icon('log-out', 20) }));
    root.appendChild(shell.side);
    root.appendChild(h('div', { class: 'column' }, shell.top, shell.main));
    root.appendChild(shell.tabbar);
    updatePill();
  }
  function profile() {
    var c = S.st.config;
    return c.profiles.filter(function (p) { return p.id === c.activeProfile; })[0] || c.profiles[0];
  }
  function statusOf() {
    var st = S.st;
    if (st.locked && st.unlockBy === 'wait') return { cls: 'quiz', text: 'Screen break' + (st.waitLeftMs !== null ? ' \u00b7 ' + fmtLeft(st.waitLeftMs) + ' left' : '') };
    if (st.locked) return { cls: 'quiz', text: 'Quiz on the TV' + (st.unlockBy === 'either' && st.waitLeftMs !== null ? ' \u00b7 or ' + fmtLeft(st.waitLeftMs) : '') };
    if (st.pausedUntil) return { cls: 'paused', text: 'Paused until ' + clock(st.pausedUntil) };
    if (st.monitor && !st.monitor.enabled) return { cls: 'off', text: 'Monitoring off' };
    if (st.monitor && !st.monitor.active) return { cls: 'off', text: 'Outside the schedule' };
    if (st.power && st.power !== 'Active') return { cls: 'off', text: 'TV screen off' };
    var fg = st.fgApp;
    if (!fg || fg.rule === 'ignore') return { cls: 'idle', text: 'Not counting' };
    if (st.asking) return { cls: 'quiz', text: 'Asking who\u2019s watching' };
    var sk = st.detector.sessionKid;
    var counting = fg.rule === 'kid' || (fg.rule === 'auto' && (sk === true || ((sk === null || sk === undefined) && st.config.detect.unsure === 'kid')));
    return counting ? { cls: 'counting', text: 'Counting · ' + fg.name } : { cls: 'idle', text: 'Not counting · ' + fg.name };
  }
  function updatePill() {
    var s = statusOf();
    shell.pill.className = 'pill ' + s.cls;
    if (shell.pill.textContent !== s.text) shell.pill.textContent = s.text;
    shell.top.querySelector('.top-name').textContent = profile().name;
  }

  var views = {};
  var current = null;
  function show(tab) {
    if (!views[tab]) tab = 'home';
    S.tab = tab;
    if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
    Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (a) {
      a.classList.toggle('on', a.getAttribute('data-tab') === tab);
      if (a.getAttribute('data-tab') === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    shell.main.innerHTML = '';
    if (serviceOutdated()) shell.main.appendChild(outdatedNote());
    current = views[tab]();
    current.el.classList.add('enter');
    shell.main.appendChild(current.el);
    window.scrollTo(0, 0);
  }
  function update() {
    updatePill();
    if (current && current.update) current.update();
  }

  // ---------- Home ----------
  views.home = function () {
    var el = h('div', { class: 'view' });

    // Kids' time: the one big number
    var num = h('span', { class: 'big-num' }), of = h('span', { class: 'big-of' });
    var fill = h('div', { class: 'meter-fill' });
    var sub = h('p', { class: 'card-sub' });
    var unlock = h('button', { type: 'button', class: 'btn primary block', onclick: function () {
      api('POST', '/unlock', {}).then(function (r) { toast(r.ok ? 'TV unlocked' : (r.error || 'Failed'), r.ok ? '' : 'bad'); refresh().then(update); });
    } }, ico('lock-open', 20), 'Unlock the TV now');
    var hero = h('section', { class: 'card hero' },
      h('div', { class: 'card-label' }, 'Kids’ time so far'),
      h('div', { class: 'big' }, h('span', { class: 'roll' }, num), of),
      h('div', { class: 'meter' }, fill), sub, unlock);

    // What's on the TV now, with teaching
    var img = h('img', { class: 'shot-img', alt: 'Latest snapshot of the TV screen' });
    var shotEmpty = h('div', { class: 'shot-empty' }, ico('camera', 28), h('span', null, 'No snapshot yet'));
    var verdict = h('span', { class: 'verdict' });
    var appName = h('div', { class: 'now-app' }), appMeta = h('div', { class: 'hint' });
    var basisNote = h('div', { class: 'basis' });
    var teachBox = h('div', { class: 'teach' });
    var tv = h('section', { class: 'card' },
      h('div', { class: 'card-label' }, 'On the TV now'),
      h('div', { class: 'shot' }, shotEmpty, img, verdict),
      basisNote,
      h('div', { class: 'now' }, h('div', null, appName, appMeta),
        h('button', { type: 'button', class: 'btn quiet small', onclick: snapshotNow }, ico('camera', 18), 'Snapshot')),
      teachBox);
    img.onload = function () { img.classList.add('loaded'); shotEmpty.style.display = 'none'; };

    function snapshotNow() {
      toast('Taking a snapshot…');
      api('POST', '/debug/capture', {}).then(function (r) {
        if (!r.ok) toast('Capture failed: ' + r.error, 'bad');
        refresh().then(update);
      });
    }
    function teach(label) {
      api('POST', '/teach', { label: label, frames: 10 }).then(function (r) {
        if (!r.ok) { toast(r.error || 'Could not start', 'bad'); return; }
        toast(label === 'kid' ? 'Learning this as a kids show' : 'Learning this as a grown-up show');
        refresh().then(update);
      });
    }

    // Pause for grown-ups
    var pauseSeg = segmented(['30', '60', '180', 'today'], ['30 min', '1 hour', '3 hours', 'Today'], null, function (v) {
      api('POST', '/unlock', { pauseMinutes: v === 'today' ? 'today' : +v }).then(function () { toast('Paused for grown-ups'); refresh().then(update); });
    });
    var pausedLine = h('div', { class: 'paused-line' });
    var pause = h('section', { class: 'card' },
      h('div', { class: 'card-label' }, 'Grown-ups watching?'),
      h('p', { class: 'card-sub tight' }, 'Stop counting for a while'),
      pauseSeg, pausedLine);

    var activity = h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('div', { class: 'card-label' }, 'Recent activity'),
        h('a', { href: '#logs', class: 'link', onclick: function (e) { e.preventDefault(); S.logFilter = 'activity'; show('logs'); } }, 'See all')),
      h('div', { class: 'list' }));

    var askTitle = h('div', { class: 'ask-title' });
    function answerWho(who) {
      api('POST', '/who', { who: who }).then(function (r) { toast(r.ok ? (who === 'kid' ? 'Kids session: counting' : 'Grown-up session: not counting') : (r.error || 'Failed'), r.ok ? '' : 'bad'); refresh().then(update); });
    }
    var askCard = h('section', { class: 'card ask' }, askTitle,
      h('p', { class: 'card-sub' }, 'The show is paused until someone answers.'),
      h('div', { class: 'pair' },
        h('button', { type: 'button', class: 'btn', onclick: function () { answerWho('kid'); } }, ico('smile', 18), 'A kid'),
        h('button', { type: 'button', class: 'btn', onclick: function () { answerWho('adult'); } }, ico('tv', 18), 'A grown-up')));
    var grid = h('div', { class: 'home-grid' }, h('div', { class: 'col-a' }, askCard, hero, tv), h('div', { class: 'col-b' }, pause, activity));
    el.appendChild(grid);

    var lastNum = null;
    function upd() {
      var st = S.st;
      var used = Math.floor(st.watchedSec / 60), total = Math.floor(st.intervalSec / 60);
      if (lastNum !== null && lastNum !== used) { num.classList.remove('roll-in'); void num.offsetWidth; num.classList.add('roll-in'); }
      lastNum = used;
      num.textContent = String(used);
      of.textContent = 'of ' + total + ' min';
      fill.style.width = Math.min(100, Math.round(st.watchedSec / st.intervalSec * 100)) + '%';
      hero.classList.toggle('locked', !!st.locked);
      hero.classList.toggle('paused', !!st.pausedUntil);
      sub.textContent = st.locked && st.unlockBy === 'wait' ? 'Screen break on the TV. It unlocks by itself in ' + fmtLeft(st.waitLeftMs || 0) + '.'
        : st.locked && st.unlockBy === 'either' ? 'The quiz is on the TV. It unlocks when your child gets them right, or by itself in ' + fmtLeft(st.waitLeftMs || 0) + '.'
        : st.locked ? 'The quiz is on the TV. Your child is answering questions.'
        : st.pausedUntil ? 'Paused for grown-ups until ' + clock(st.pausedUntil) + '.'
        : st.monitor && !st.monitor.active ? st.monitor.text + '.'
        : 'A quiz starts at ' + total + ' minutes of kids’ shows.' + (st.monitor && st.monitor.scheduled && st.monitor.next ? ' ' + st.monitor.text + '.' : '');
      unlock.style.display = st.locked ? '' : 'none';

      var d = st.detector, fg = st.fgApp;
      var quizUp = fg && fg.id === ((S.info && S.info.appId) || 'com.betterscreentime.tv');
      if (quizUp) {
        appName.textContent = st.locked && st.unlockBy === 'wait' ? 'Screen break on the TV' : st.locked ? 'Quiz is on the TV' : st.asking ? 'Asking who\u2019s watching' : 'Better Screen time is open';
        appMeta.textContent = st.locked && st.lockedApp ? st.lockedApp.name + ' is paused behind it' : st.asking ? st.asking.name + ' is paused behind it' : 'Settings on the TV';
      } else {
        appName.textContent = fg ? fg.name : 'Nothing playing';
        appMeta.textContent = fg ? ({ auto: 'Auto-detect', kid: 'Always counts', adult: 'Never counts', ignore: 'Not a show' }[fg.rule] || '') + (st.lastFrameAt ? ' · snapshot ' + ago(st.lastFrameAt) : '') : '';
      }
      if (st.lastFrameAt && st.lastFrameAt !== S.frameAt) {
        S.frameAt = st.lastFrameAt;
        img.classList.remove('loaded');
        img.src = '/api/snapshot?token=' + encodeURIComponent(S.token) + '&t=' + st.lastFrameAt;
      }
      var v = d.features && d.features.unknown ? ['unknown', 'Black frame (protected)'] : d.lastLogit === null || d.lastLogit === undefined ? null : d.lastLogit > 0 ? ['kid', 'Looks like a cartoon'] : ['adult', 'Looks like live action'];
      if (quizUp) v = null;
      // The label shows the decision that counts (smoothed over the last snapshots), not the
      // latest snapshot on its own, so it always agrees with the pill and the timer.
      var dec = d.sessionKid;
      if (v && fg && fg.rule === 'auto' && v[0] !== 'unknown') {
        v = dec === true ? ['kid', 'Kids show \u00b7 counting'] : dec === false ? ['adult', 'Grown-up show \u00b7 not counting'] : ['unknown', 'Not sure yet'];
      }
      verdict.className = 'verdict' + (v ? ' ' + v[0] : ' hidden');
      verdict.textContent = v ? v[1] : '';

      // Protected video: say what the decision rests on instead of just "black frame".
      // Say what the decision for this session rests on.
      basisNote.innerHTML = '';
      basisNote.className = 'basis';
      if (!quizUp && fg && fg.rule === 'auto') {
        var sk = d.sessionKid, msg = null, cls = 'unsure', icn = 'scan-eye';
        var verdictWord = sk ? 'Counting.' : 'Not counting.';
        if (d.basis === 'override') {
          cls = sk ? 'kid' : 'adult'; icn = 'check';
          msg = 'Set by you for this ' + fg.name + ' session: ' + (sk ? 'kids' : 'grown-up') + '. ' + verdictWord;
        } else if (d.basis === 'profile') {
          cls = sk ? 'kid' : 'adult';
          msg = 'Recognised the ' + (sk ? 'kids' : 'grown-up') + ' profile from ' + fg.name + '’s menus. ' + verdictWord;
        } else if (d.protectedVideo && d.basis === 'menus' && sk !== null) {
          cls = sk ? 'kid' : 'adult';
          msg = fg.name + '’s video is protected, so the detector goes by what its menus looked like: ' + (sk ? 'kids content. ' : 'grown-up content. ') + verdictWord;
        } else if (d.protectedVideo) {
          icn = 'circle-alert';
          var then = st.config.detect.unsure === 'ask' ? 'the TV asks who’s watching.' : st.config.detect.unsure === 'kid' ? 'counting.' : 'not counting.';
          msg = fg.name + '’s video is protected and its menus weren’t seen this time. Until it knows: ' + then;
        }
        // Latest snapshot disagrees with the decision: say so, instead of looking contradictory.
        if (!msg && d.basis === 'video' && typeof d.lastLogit === 'number' && sk !== null && (d.lastLogit > 0) !== sk) {
          cls = 'unsure'; icn = 'info';
          msg = 'The latest snapshot looks like ' + (d.lastLogit > 0 ? 'a cartoon' : 'live action') + ', but the last few snapshots together still say ' +
            (sk ? 'kids show' : 'grown-up show') + '. It switches once most of them agree (about a minute), so one odd frame can\u2019t flip it.';
        }
        if (msg) { basisNote.className = 'basis ' + cls; add(basisNote, [ico(icn, 18), h('span', null, msg)]); }
        if (d.protectedVideo) verdict.textContent = 'Protected video';
      }

      // The TV is asking "who's watching?": answer from here too.
      askCard.style.display = st.asking ? '' : 'none';
      if (st.asking) askTitle.textContent = 'The TV is asking who’s watching ' + st.asking.name;

      teachBox.innerHTML = '';
      if (d.teachNote) add(teachBox, h('p', { class: 'basis ' + (d.teachNote.kind === 'learned' ? 'ok' : 'unsure') }, ico(d.teachNote.kind === 'learned' ? 'check' : 'info', 18), h('span', null, d.teachNote.msg)));
      if (d.teaching) {
        var n = 10, left = d.teaching.remaining, doneN = Math.max(0, n - left);
        var bar = h('div', { class: 'teach-dots' });
        for (var i = 0; i < n; i++) bar.appendChild(h('span', { class: i < doneN ? 'on' : '' }));
        add(teachBox, [h('div', { class: 'teach-title' }, 'Learning this as a ' + (d.teaching.label === 'kid' ? 'kids' : 'grown-up') + ' show'), bar,
          h('div', { class: 'hint' }, 'Keep it playing. ' + left + ' snapshot' + (left === 1 ? '' : 's') + ' to go.')]);
      } else {
        add(teachBox, [h('div', { class: 'hint teach-q' }, 'Is this right? Teach the detector what’s playing:'),
          h('div', { class: 'pair' },
            h('button', { type: 'button', class: 'btn', onclick: function () { teach('kid'); } }, ico('smile', 18), 'Kids show'),
            h('button', { type: 'button', class: 'btn', onclick: function () { teach('adult'); } }, ico('tv', 18), 'Grown-up show'))]);
      }

      pauseSeg.set(null);
      pausedLine.innerHTML = '';
      if (st.pausedUntil) {
        add(pausedLine, [h('span', null, 'Paused until ' + clock(st.pausedUntil)),
          h('button', { type: 'button', class: 'btn quiet small', onclick: function () {
            api('POST', '/resume-tracking', {}).then(function () { toast('Counting again'); refresh().then(update); });
          } }, ico('play', 18), 'Resume')]);
      }

      var list = activity.querySelector('.list');
      list.innerHTML = '';
      (st.log || []).slice(0, 5).forEach(function (e) {
        list.appendChild(h('div', { class: 'act-row' }, h('span', { class: 'act-time' }, clock(e.t)), h('span', null, e.msg)));
      });
      if (!(st.log || []).length) list.appendChild(h('p', { class: 'hint' }, 'Nothing yet today.'));
    }
    upd();
    return { el: el, update: upd };
  };

  // ---------- Settings ----------
  var BANDS = ['ages 4–5', 'ages 6–7', 'ages 8–9', 'ages 10–12'];
  function band(age, level) { var b = age <= 5 ? 0 : age <= 7 ? 1 : age <= 9 ? 2 : 3; return BANDS[Math.max(0, Math.min(3, b + (level || 0)))]; }
  var SUBJECTS = [['maths', 'Maths'], ['english', 'English'], ['science', 'Science'], ['general', 'General knowledge'], ['logic', 'Logic & puzzles']];

  views.settings = function () {
    var c = JSON.parse(JSON.stringify(S.st.config));
    var p = c.profiles.filter(function (x) { return x.id === c.activeProfile; })[0] || c.profiles[0];
    function saveProfile() { saveConfig({ profiles: c.profiles }); }
    var bandHint = h('div', { class: 'hint' }, 'Questions for ' + band(p.age, p.level));
    function updBand() { bandHint.textContent = 'Questions for ' + band(p.age, p.level); }

    var name = h('input', { class: 'input', type: 'text', maxlength: '24', value: p.name, 'aria-label': 'Child’s name', onchange: function () {
      p.name = name.value.trim() || 'Kid'; name.value = p.name; saveProfile();
    } });
    var chips = h('div', { class: 'chips' }, SUBJECTS.map(function (sj) {
      var chip = h('button', { type: 'button', class: 'chip' + (c.subjects[sj[0]] ? ' on' : ''), 'aria-pressed': String(!!c.subjects[sj[0]]), onclick: function () {
        var on = Object.keys(c.subjects).filter(function (k) { return c.subjects[k]; });
        if (c.subjects[sj[0]] && on.length === 1) { toast('Keep at least one subject', 'bad'); return; }
        c.subjects[sj[0]] = !c.subjects[sj[0]];
        chip.classList.toggle('on', c.subjects[sj[0]]); chip.setAttribute('aria-pressed', String(c.subjects[sj[0]]));
        saveConfig({ subjects: c.subjects });
      } }, h('span', { class: 'chip-check', html: icon('check', 16) }), sj[1]);
      return chip;
    }));

    var monitor = monitorCard(c);
    var child = h('section', { class: 'card' }, h('h2', null, 'Child'),
      row('Name', null, name),
      row('Age', null, stepper(p.age, 3, 14, String, function (v) { p.age = v; updBand(); saveProfile(); })),
      h('div', { class: 'row stack' }, h('div', { class: 'row-label' }, h('div', null, 'Difficulty'), bandHint),
        segmented([-1, 0, 1], ['Easier', 'Just right', 'Harder'], p.level, function (v) { p.level = v; updBand(); saveProfile(); })));

    var unlockHint = h('div', { class: 'hint' });
    var waitRow = row('Break timer', 'Unlocks by itself when it runs out', stepper(c.waitMin || 3, 1, 10, function (n) { return n + ' min'; }, function (v) { c.waitMin = v; updUnlock(); saveConfig({ waitMin: v }); }));
    function updUnlock() {
      var m = c.unlockBy || 'quiz', w = (c.waitMin || 3) + ' min';
      unlockHint.textContent = m === 'quiz' ? 'Every question has to be answered right' : m === 'either' ? 'Answer the questions, or stay away for ' + w + ', whichever comes first' : 'No questions: a ' + w + ' screen break with a countdown on the TV';
      waitRow.style.display = m === 'quiz' ? 'none' : '';
    }
    updUnlock();
    var quiz = h('section', { class: 'card' }, h('h2', null, 'Quiz'),
      h('div', { class: 'row stack' }, h('div', { class: 'row-label' }, h('div', null, 'Quiz every'), h('div', { class: 'hint' }, 'minutes of kids’ shows')),
        segmented([15, 30, 45, 60], ['15', '30', '45', '60'], c.intervalMin, function (v) { saveConfig({ intervalMin: v }); })),
      h('div', { class: 'row stack' }, h('div', { class: 'row-label' }, h('div', null, 'To unlock'), unlockHint),
        segmented(['quiz', 'either', 'wait'], ['Quiz', 'Quiz or wait', 'Wait only'], c.unlockBy || 'quiz', function (v) { c.unlockBy = v; updUnlock(); saveConfig({ unlockBy: v }); })),
      waitRow,
      row('Questions to unlock', 'All need to be right', stepper(c.questionCount, 1, 10, String, function (v) { saveConfig({ questionCount: v }); })),
      h('div', { class: 'row stack' }, h('div', { class: 'row-label' }, h('div', null, 'Wrong answers'), h('div', { class: 'hint' }, 'Lose a star: each wrong answer takes an earned star back, so tapping at random can\u2019t unlock the TV')),
        segmented([false, true], ['Just try again', 'Lose a star'], !!c.loseStarOnWrong, function (v) { saveConfig({ loseStarOnWrong: v }, v ? 'Wrong answers now take a star back' : 'Saved'); })),
      h('div', { class: 'row stack' }, h('div', { class: 'row-label' }, h('div', null, 'Timer resets after a break of')),
        segmented([0, 10, 20, 30, 60], ['Never', '10', '20', '30', '60 min'], c.breakResetMin, function (v) { saveConfig({ breakResetMin: v }); })),
      h('div', { class: 'row stack' }, h('div', { class: 'row-label' }, h('div', null, 'Subjects')), chips),
      h('div', { class: 'row' }, h('div', { class: 'row-label' }, h('div', null, 'Try it out'), h('div', { class: 'hint' }, 'Shows the quiz on the TV now')),
        h('button', { type: 'button', class: 'btn small', onclick: function () {
          api('POST', '/lock-now', {}).then(function (r) { toast(r.ok ? 'Quiz is on the TV' : (r.error || 'Failed'), r.ok ? '' : 'bad'); refresh().then(update); });
        } }, ico('lock', 18), 'Test the lock')));

    // Phone access: port and on/off
    var w = S.st.web;
    var port = h('input', { class: 'input port', type: 'number', inputmode: 'numeric', min: '1024', max: '65535', value: String(w.port), 'aria-label': 'Port' });
    var portNote = h('div', { class: 'hint' }, 'From 1024 to 65535, not 8080');
    var applyPort = h('button', { type: 'button', class: 'btn small', onclick: function () {
      var n = parseInt(port.value, 10);
      api('POST', '/web', { port: n }).then(function (r) {
        if (!r.ok) { portNote.textContent = r.error; portNote.className = 'hint bad'; return; }
        portNote.textContent = 'Moving to port ' + n + '…';
        // the page lives on the old port: follow it
        setTimeout(function () { location.href = location.protocol + '//' + location.hostname + ':' + n + '/#settings'; }, 1500);
      });
    } }, 'Apply');
    var access = h('section', { class: 'card' }, h('h2', null, 'Phone access'),
      row('Address', null, h('code', { class: 'addr' }, location.host)),
      h('div', { class: 'row' }, h('div', { class: 'row-label' }, h('div', null, 'Port'), portNote), h('div', { class: 'inline' }, port, applyPort)),
      w.error ? h('p', { class: 'hint warn' }, w.error) : null,
      h('div', { class: 'row' }, h('div', { class: 'row-label' }, h('div', null, 'Turn off phone access'), h('div', { class: 'hint' }, 'Turn it back on from the TV')),
        h('button', { type: 'button', class: 'btn small danger', onclick: function () {
          if (!confirm('Turn off phone access? This page will stop working until you turn it on again on the TV.')) return;
          api('POST', '/web', { enabled: false }).then(function () { toast('Phone access off'); });
        } }, ico('power', 18), 'Turn off')));

    var security = h('section', { class: 'card' }, h('h2', null, 'Parent PIN'),
      h('div', { class: 'row' }, h('div', { class: 'row-label' }, h('div', null, 'Change the PIN'), h('div', { class: 'hint' }, 'Used on the TV and here')),
        h('button', { type: 'button', class: 'btn small', onclick: changePin }, ico('key-round', 18), 'Change')));

    return { el: h('div', { class: 'view two' }, h('div', { class: 'col-a' }, monitor.el, child, quiz), h('div', { class: 'col-b' }, access, security)), update: monitor.update };
  };

  // ---------- monitoring & schedules ----------
  var DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'], DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function daysText(days) {
    var k = days.slice().sort().join('');
    if (k === '0123456') return 'Every day';
    if (k === '12345') return 'School days';
    if (k === '06') return 'Weekends';
    return days.slice().sort().map(function (d) { return DAY_NAMES[d]; }).join(', ');
  }
  function hmMin(v) { var m = /^(\d\d):(\d\d)$/.exec(v || ''); return m ? +m[1] * 60 + +m[2] : 0; }
  function spanText(sc) {
    var a = hmMin(sc.start), b = hmMin(sc.end);
    if (a === b) return 'All day';
    return sc.start + ' \u2013 ' + sc.end + (b < a ? ' (next day)' : '');
  }
  function monitorCard(c) {
    if (!c.monitor || !S.st.monitor) {
      return { el: h('section', { class: 'card' }, h('h2', null, 'Monitoring'),
        h('p', { class: 'hint warn' }, 'Needs the updated service. Run restart.sh on the TV (see the note at the top), then reload this page.')), update: function () {} };
    }
    var m = c.monitor;
    var status = h('div', { class: 'mon-status' });
    var list = h('div', { class: 'sched-list' });
    var schedPart = h('div', { class: 'sched-part' });
    function save(patch, msg) { return saveConfig({ monitor: patch }, msg).then(function (r) { if (r && r.ok && r.config.monitor) { m = r.config.monitor; render(); refresh().then(update); } }); }
    var onOff = segmented([true, false], ['On', 'Off'], m.enabled, function (v) {
      if (!v && !confirm('Turn monitoring off? Nothing is counted and no quizzes appear until you turn it on again.')) { onOff.set(true); return; }
      save({ enabled: v }, v ? 'Monitoring on' : 'Monitoring off');
    });
    var when = segmented([false, true], ['All the time', 'On a schedule'], m.scheduled, function (v) { save({ scheduled: v }); });
    function render() {
      schedPart.style.display = m.enabled ? '' : 'none';
      list.innerHTML = '';
      list.style.display = m.scheduled ? '' : 'none';
      if (m.scheduled) {
        m.schedules.forEach(function (sc, i) {
          list.appendChild(h('button', { type: 'button', class: 'sched-row', onclick: function () { scheduleSheet(sc, i); } },
            h('span', { class: 'sched-days' }, daysText(sc.days)), h('span', { class: 'sched-time' }, spanText(sc)), ico('chevron-right', 18)));
        });
        if (!m.schedules.length) list.appendChild(h('p', { class: 'hint' }, 'No schedule yet, so it monitors all the time. Add one below.'));
        if (m.schedules.length < 6) list.appendChild(h('button', { type: 'button', class: 'btn small', onclick: function () { scheduleSheet(null, -1); } }, ico('plus', 18), 'Add schedule'));
      }
      upd();
    }
    function upd() {
      var mp = S.st.monitor;
      if (!mp) return;
      status.className = 'mon-status ' + (mp.active ? 'on' : 'off');
      status.innerHTML = '';
      add(status, [h('span', null, mp.text), m.scheduled && m.enabled ? h('span', { class: 'mon-now' }, 'TV time ' + mp.now) : null]);
    }
    function scheduleSheet(sc, idx) {
      var cur = sc ? JSON.parse(JSON.stringify(sc)) : { days: [0, 6], start: '09:00', end: '21:00' };
      var scrim = h('div', { class: 'scrim' });
      function close() { scrim.classList.add('out'); setTimeout(function () { scrim.remove(); }, 260); }
      var dayBtns = DAY_LETTERS.map(function (l, d) {
        return h('button', { type: 'button', class: 'day', 'aria-label': DAY_NAMES[d], onclick: function () {
          var i = cur.days.indexOf(d);
          if (i >= 0) cur.days.splice(i, 1); else cur.days.push(d);
          paint();
        } }, l);
      });
      var presets = [['Every day', [0, 1, 2, 3, 4, 5, 6]], ['School days', [1, 2, 3, 4, 5]], ['Weekends', [0, 6]]].map(function (pr) {
        return h('button', { type: 'button', class: 'chip', onclick: function () { cur.days = pr[1].slice(); paint(); } }, pr[0]);
      });
      var start = h('input', { class: 'input time', type: 'time', value: cur.start, 'aria-label': 'Start time', oninput: function () { cur.start = start.value || cur.start; paint(); } });
      var end = h('input', { class: 'input time', type: 'time', value: cur.end, 'aria-label': 'End time', oninput: function () { cur.end = end.value || cur.end; paint(); } });
      var note = h('p', { class: 'hint sheet-note' });
      var saveBtn = h('button', { type: 'button', class: 'btn primary', onclick: function () {
        var all = m.schedules.slice();
        if (idx >= 0) all[idx] = cur; else all.push(cur);
        save({ schedules: all, scheduled: true }, 'Schedule saved').then(close);
      } }, 'Save schedule');
      function paint() {
        dayBtns.forEach(function (b, d) { var on = cur.days.indexOf(d) >= 0; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
        presets.forEach(function (b, i) { var k = [[0, 1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5], [0, 6]][i].join(); b.classList.toggle('on', cur.days.slice().sort().join() === k); });
        var a = hmMin(cur.start), b = hmMin(cur.end);
        note.textContent = !cur.days.length ? 'Pick at least one day' : a === b ? 'Same start and end: monitors the whole day' : b < a ? 'Ends the next morning at ' + cur.end : daysText(cur.days) + ', ' + cur.start + ' to ' + cur.end;
        note.classList.toggle('bad', !cur.days.length);
        saveBtn.disabled = !cur.days.length;
      }
      var sheet = h('div', { class: 'sheet sched-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': sc ? 'Edit schedule' : 'New schedule' },
        h('div', { class: 'sheet-grab' }),
        h('div', { class: 'sheet-title' }, sc ? 'Edit schedule' : 'New schedule'),
        h('div', { class: 'field-label' }, 'Repeat'),
        h('div', { class: 'days' }, dayBtns),
        h('div', { class: 'chips presets' }, presets),
        h('div', { class: 'times' },
          h('label', null, h('span', { class: 'field-label' }, 'Start'), start),
          h('label', null, h('span', { class: 'field-label' }, 'End'), end)),
        note,
        h('div', { class: 'sheet-actions' },
          sc ? h('button', { type: 'button', class: 'btn danger', onclick: function () {
            var all = m.schedules.slice(); all.splice(idx, 1);
            save({ schedules: all }, 'Schedule deleted').then(close);
          } }, ico('trash-2', 18), 'Delete') : h('span'),
          h('button', { type: 'button', class: 'btn', onclick: close }, 'Cancel'),
          saveBtn));
      scrim.appendChild(sheet);
      scrim.addEventListener('click', function (e) { if (e.target === scrim) close(); });
      document.body.appendChild(scrim);
      paint();
    }
    var el = h('section', { class: 'card' }, h('h2', null, 'Monitoring'),
      h('div', { class: 'row stack' }, h('div', { class: 'row-label' }, h('div', null, 'Monitoring'), h('div', { class: 'hint' }, 'Off: nothing is counted and no quizzes appear')), onOff),
      status,
      h('div', { class: 'sched-part-wrap' }, schedPart));
    schedPart.appendChild(h('div', { class: 'row stack' }, h('div', { class: 'row-label' }, h('div', null, 'When'), h('div', { class: 'hint' }, 'For example only at weekends, or after school')), when));
    schedPart.appendChild(list);
    render();
    return { el: el, update: upd };
  }

  // New PINs default to 6 digits (a million combinations instead of ten thousand).
  function changePin(len) {
    len = typeof len === 'number' ? len : 6;
    var first = null, sub = len + ' digits, used on the TV and here';
    var sh = pinSheet('New PIN', sub, function (pin, k, close) {
      if (first === null) { first = pin; sh.setText('Enter it once more', 'Just to be sure'); k.reset(); return; }
      if (pin !== first) { first = null; sh.setText('New PIN', sub); k.fail('The PINs didn’t match. Start again.'); return; }
      k.checking(true);
      api('POST', '/pin/change', { pin: pin }).then(function (r) {
        k.checking(false);
        if (r.ok) { close(); toast('PIN changed'); S.info.pinLength = len; }
        else k.fail(r.error || 'Could not change the PIN');
      });
    }, len, { label: len === 6 ? 'Use 4 digits instead' : 'Use 6 digits (safer)', fn: function () { changePin(len === 6 ? 4 : 6); } });
  }

  // ---------- Detection ----------
  views.detect = function () {
    var c = JSON.parse(JSON.stringify(S.st.config));
    var RULES = ['auto', 'kid', 'adult'], LABELS = ['Auto', 'Always', 'Never'];
    var apps = h('section', { class: 'card' }, h('h2', null, 'Which apps count'),
      h('p', { class: 'card-sub' }, 'Auto checks a snapshot every 15 seconds for cartoons. Always and Never skip the check.'));
    S.st.apps.forEach(function (a) {
      apps.appendChild(h('div', { class: 'row stack' }, h('div', { class: 'row-label' }, h('div', null, a.name), a.lastSeen ? h('div', { class: 'hint' }, 'Seen ' + ago(a.lastSeen)) : null),
        segmented(RULES, LABELS, c.appRules[a.id] || c.otherApps, function (v) { var p = { appRules: {} }; p.appRules[a.id] = v; saveConfig(p); })));
    });
    apps.appendChild(h('div', { class: 'row stack' }, h('div', { class: 'row-label' }, h('div', null, 'Any other app'), h('div', { class: 'hint' }, 'Apps without their own rule')),
      segmented(RULES, LABELS, c.otherApps, function (v) { saveConfig({ otherApps: v }); })));

    var SENS = ['Very relaxed', 'Relaxed', 'A bit relaxed', 'Normal', 'A bit strict', 'Strict', 'Very strict'];
    var sensLabel = h('div', { class: 'hint' }, SENS[c.detect.sensitivity + 3]);
    var slider = h('input', { type: 'range', min: '-3', max: '3', step: '1', value: String(c.detect.sensitivity), class: 'slider', 'aria-label': 'Sensitivity',
      oninput: function () { sensLabel.textContent = SENS[+slider.value + 3]; },
      onchange: function () { saveConfig({ detect: { sensitivity: +slider.value } }); } });
    var tune = h('section', { class: 'card' }, h('h2', null, 'Fine-tuning'),
      h('div', { class: 'row stack' }, h('div', { class: 'row-label' }, h('div', null, 'Sensitivity'), sensLabel), slider,
        h('div', { class: 'scale' }, h('span', null, 'Fewer quizzes'), h('span', null, 'More quizzes'))),
      h('div', { class: 'row stack' }, h('div', { class: 'row-label' }, h('div', null, 'When the detector isn’t sure'), h('div', { class: 'hint' }, 'For example protected video that captures as black')),
        segmented(['adult', 'kid', 'ask'], ['Don’t count', 'Count it', 'Ask on TV'], c.detect.unsure, function (v) { saveConfig({ detect: { unsure: v } }); })),
      h('div', { class: 'row stack' }, h('div', { class: 'row-label' }, h('div', null, 'Self-learning'), h('div', { class: 'hint' }, 'When it\u2019s very sure and nobody corrects it within 10 minutes, it keeps a few snapshots as examples')),
        segmented([true, false], ['On', 'Off'], c.detect.autoLearn !== false, function (v) { saveConfig({ detect: { autoLearn: v } }); })));

    var stats = h('div', { class: 'kv-list' });
    function resetBtn(label, body, question, done) {
      return h('button', { type: 'button', class: 'btn small danger', onclick: function () {
        if (!confirm(question)) return;
        api('POST', '/teach/reset', body).then(function (r) {
          toast(r && r.ok ? done + (r.removed ? ' \u00b7 ' + r.removed + ' removed' : '') : 'Could not reset');
          refresh().then(update);
        });
      } }, ico('rotate-ccw', 18), label);
    }
    var resets = h('div', { class: 'reset-list' },
      h('div', { class: 'row' }, h('div', { class: 'row-label' }, h('div', null, 'Cartoon model'), h('div', { class: 'hint' }, 'Forget the video snapshots. Profiles stay.')),
        resetBtn('Reset', { what: 'cartoon' }, 'Forget the video snapshots taught for the cartoon model? Netflix and Disney+ profiles are kept.', 'Cartoon model reset')),
      h('div', { class: 'row' }, h('div', { class: 'row-label' }, h('div', null, 'Self-learned'), h('div', { class: 'hint' }, 'Remove only what it learned by itself')),
        resetBtn('Remove', { what: 'auto' }, 'Remove the snapshots the detector learned by itself? What you taught is kept.', 'Self-learned removed')),
      h('div', { class: 'row' }, h('div', { class: 'row-label' }, h('div', null, 'Start over'), h('div', { class: 'hint' }, 'Forget everything, profiles too')),
        resetBtn('Reset all', { what: 'all' }, 'Forget everything the detector was taught, including Netflix and Disney+ profiles?', 'Detector reset')));
    var model = h('section', { class: 'card' }, h('h2', null, 'Detector'), stats, resets);
    function upd() {
      var d = S.st.detector;
      var cap = d.captureError ? ['bad', 'Not working: ' + d.captureError] : d.features && d.features.unknown ? ['warn', 'Black frames (protected video)'] : d.captureMethod ? ['good', 'Working'] : ['', 'Not tried yet'];
      var acc = d.model === 'learned' ? Math.round((d.accuracy || 0) * 100) : null;
      stats.innerHTML = '';
      [['Cartoon model', d.model === 'learned' ? 'Learned from your shows' : 'Built-in rules'],
        ['Agrees with your labels', acc === null ? '\u2014' : acc + '%', acc === null ? '' : acc >= 85 ? 'good' : acc >= 70 ? '' : 'warn'],
        ['Video snapshots', d.samples.kid + ' kids \u00b7 ' + d.samples.adult + ' grown-up'],
        ['Self-learned', (d.samples.auto || 0) + (d.autoPending ? ' \u00b7 ' + d.autoPending + ' waiting' : '')],
        ['Screen capture', cap[1], cap[0]]].forEach(function (r) {
        stats.appendChild(h('div', { class: 'kv' }, h('span', { class: 'kv-k' }, r[0]), h('span', { class: 'kv-v ' + (r[2] || '') }, r[1])));
      });
      var profs = d.profiles || {};
      Object.keys(profs).forEach(function (app) {
        var pc = profs[app], ready = pc.kid >= 2 && pc.adult >= 2;
        stats.appendChild(h('div', { class: 'kv' }, h('span', { class: 'kv-k' }, app + ' profiles'),
          h('span', { class: 'kv-v ' + (ready ? 'good' : 'warn') }, pc.kid + ' kids \u00b7 ' + pc.adult + ' grown-up' + (ready ? '' : ' (needs 2 of each)'),
            h('button', { type: 'button', class: 'link-btn', 'aria-label': 'Reset ' + app + ' profiles', onclick: function () {
              if (!confirm('Forget the ' + app + ' profile snapshots? You\u2019ll teach its Kids and grown-up browse screens again.')) return;
              api('POST', '/teach/reset', { what: 'profiles', app: pc.id || app }).then(function () { toast(app + ' profiles reset'); refresh().then(update); });
            } }, 'Reset'))));
      });
      if (acc !== null && acc < 70) stats.appendChild(h('p', { class: 'hint' }, 'Below 70%: some taught snapshots don\u2019t look clearly like cartoons or live action. Reset the cartoon model and teach a few clear examples of each.'));
      if (d.model !== 'learned') stats.appendChild(h('p', { class: 'hint' }, 'Teach it 5 kids and 5 grown-up snapshots while video plays (YouTube works best) and it learns your shows.'));
      stats.appendChild(h('p', { class: 'hint' }, 'Netflix and Disney+: teach while each profile\u2019s browse screen is on the TV. Those snapshots are only used to recognise the profile.'));
    }
    upd();
    return { el: h('div', { class: 'view two' }, h('div', { class: 'col-a' }, apps), h('div', { class: 'col-b' }, model, tune)), update: upd };
  };

  // ---------- Logs ----------
  views.logs = function () {
    var out = h('div', { class: 'log-out', role: 'log', 'aria-live': 'off' });
    var count = h('span', { class: 'hint' });
    var live = true;
    var filter = segmented(['all', 'app', 'service', 'activity'], ['All', 'TV app', 'Service', 'Activity'], S.logFilter, function (v) { S.logFilter = v; render(); });
    var errChip = h('button', { type: 'button', class: 'chip small' + (S.errorsOnly ? ' on' : ''), onclick: function () {
      S.errorsOnly = !S.errorsOnly; errChip.classList.toggle('on', S.errorsOnly); render();
    } }, h('span', { class: 'chip-check', html: icon('check', 14) }), 'Problems only');
    var liveChip = h('button', { type: 'button', class: 'chip small on', onclick: function () {
      live = !live; liveChip.classList.toggle('on', live);
    } }, h('span', { class: 'chip-check', html: icon('check', 14) }), 'Live');

    function rows() {
      if (S.logFilter === 'activity') return (S.st.log || []).map(function (e) { return { t: e.t, src: 'activity', level: 'info', msg: e.msg }; });
      return S.logs.filter(function (e) {
        if (S.logFilter !== 'all' && e.src !== S.logFilter) return false;
        if (S.errorsOnly && e.level !== 'warn' && e.level !== 'error') return false;
        return true;
      }).slice().reverse();
    }
    function line(e) {
      return (new Date(e.t).toLocaleTimeString([], { hour12: false }) + '.' + ('00' + (e.t % 1000)).slice(-3)) + ' ' + (e.src === 'app' ? 'TV  ' : e.src === 'service' ? 'SVC ' : 'ACT ') + (e.level || 'info').toUpperCase().padEnd(5) + ' ' + e.msg;
    }
    function render() {
      var list = rows();
      out.innerHTML = '';
      list.slice(0, 400).forEach(function (e) {
        out.appendChild(h('div', { class: 'log-line ' + (e.level || 'info') },
          h('span', { class: 'lt' }, new Date(e.t).toLocaleTimeString([], { hour12: false })),
          h('span', { class: 'ls src-' + e.src }, e.src === 'app' ? 'TV' : e.src === 'service' ? 'SVC' : 'ACT'),
          h('span', { class: 'lm' }, e.msg)));
      });
      if (!list.length) out.appendChild(h('p', { class: 'hint empty' }, S.logs.length ? 'Nothing matches the filter.' : 'Waiting for log lines…'));
      count.textContent = list.length + ' line' + (list.length === 1 ? '' : 's') + ', newest first';
    }
    function fetchLogs() {
      if (!live) return Promise.resolve();
      return api('GET', '/logs?since=' + S.logSeq).then(function (r) {
        if (!r.ok) return;
        var fresh = r.service.concat(r.app).sort(function (a, b) { return a.seq - b.seq; });
        if (fresh.length || r.lastSeq !== S.logSeq) {
          S.logs = S.logs.concat(fresh).slice(-1600);
          S.logSeq = r.lastSeq;
          render();
        }
      });
    }
    function copyAll() {
      var text = rows().slice().reverse().map(line).join('\n');
      var done = function () { toast('Copied ' + rows().length + ' lines'); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done);
      else { var ta = h('textarea', { class: 'offscreen' }); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('Copy failed', 'bad'); } ta.remove(); }
    }
    function download() {
      var text = rows().slice().reverse().map(line).join('\n');
      var a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: 'screentime-log-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.txt' });
      document.body.appendChild(a); a.click(); a.remove();
    }
    var el = h('div', { class: 'view logs' },
      h('section', { class: 'card log-card' },
        h('div', { class: 'log-tools' }, filter,
          h('div', { class: 'log-actions' }, errChip, liveChip,
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Copy', title: 'Copy', onclick: copyAll, html: icon('copy', 20) }),
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Download', title: 'Download', onclick: download, html: icon('download', 20) }))),
        count, out));
    render();
    fetchLogs();
    var t = setInterval(function () { if (!document.hidden && S.tab === 'logs') fetchLogs(); }, 2000);
    S.timers.push(t);
    return { el: el, update: function () { if (S.logFilter === 'activity') render(); } };
  };

  // ---------- boot ----------
  function boot() {
    fetch('/api/info').then(function (r) { return r.json(); }).then(function (info) {
      S.info = info;
      if (!info.setupDone) return notSetUp();
      if (!S.token) return login();
      api('GET', '/state?lite=1').then(function () { start(); }, function () {});
    }, function () { login('Can’t reach the TV'); });
  }
  window.addEventListener('hashchange', function () { if (S.st && root.className === 'app') show(location.hash.replace('#', '')); });
  boot();
})();
