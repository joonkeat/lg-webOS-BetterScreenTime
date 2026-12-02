/* Better Screen time — TV app screens (v1.1 UI). */
(function (root) {
  'use strict';
  var QT = root.QT, API = root.API, Nav = root.Nav, icon = root.icon;
  var appEl = document.getElementById('app');
  var S = { server: null, token: null, screen: null, quiz: null, offline: false };

  // ---------- tiny DOM helper ----------
  function h(tag, attrs) {
    var el = document.createElement(tag);
    var kids = Array.prototype.slice.call(arguments, 2);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
    kids.forEach(function add(c) {
      if (c === null || c === undefined || c === false) return;
      if (Array.isArray(c)) { c.forEach(add); return; }
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return el;
  }
  function ico(name, size, cls) { return h('span', { class: 'ico-wrap', html: icon(name, size, cls) }); }
  function btn(label, onClick, cls, extra) {
    var a = { class: 'btn ' + (cls || ''), 'data-focus': true, onclick: onClick };
    if (extra) Object.keys(extra).forEach(function (k) { if (k !== 'icon') a[k] = extra[k]; });
    return h('div', a, extra && extra.icon ? ico(extra.icon, 34) : null, h('span', { class: 'btn-label' }, label));
  }
  // A form taller than the screen scrolls; a fade at the bottom says there's more.
  function markScrolling(scope) {
    Array.prototype.forEach.call(scope.querySelectorAll('.cols > .form'), function (f) {
      if (f.scrollHeight <= f.clientHeight + 2) return;
      f.classList.add('scrolls');
      var upd = function () { f.classList.toggle('at-end', f.scrollTop + f.clientHeight >= f.scrollHeight - 4); };
      f.addEventListener('scroll', upd); upd();
    });
  }
  function show(name, el, opts) {
    opts = opts || {};
    if (S.screen !== name) console.log('screen: ' + name);
    S.screen = name;
    Nav.clearHandlers();
    appEl.innerHTML = '';
    appEl.className = 'screen-' + name;
    el.classList.add('enter');
    appEl.appendChild(el);
    markScrolling(appEl);
    Nav.setScope(appEl, opts.focus || appEl.querySelector('[data-autofocus]') || appEl.querySelector('.form [data-focus]'));
    if (opts.back) Nav.on('back', opts.back);
  }
  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.className = 'show';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = ''; }, 1800);
  }
  function profile() {
    var c = S.server.config;
    return c.profiles.filter(function (p) { return p.id === c.activeProfile; })[0] || c.profiles[0];
  }
  function closeApp() {
    if (S.server && S.server.locked) return;
    try { window.close(); } catch (e) { /* ignore */ }
  }
  function mins(sec) { return Math.floor(sec / 60); }
  function clock(t) { return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  // ---------- server sync ----------
  function refresh() {
    return API.state().then(function (st) { S.server = st; S.offline = false; return st; },
      function (e) { S.offline = true; throw e; });
  }
  var lastRoute = 0;
  function route(reason, force) {
    var now = Date.now();
    if (!force && now - lastRoute < 1000) { console.debug('route(' + reason + ') skipped, ran ' + (now - lastRoute) + ' ms ago'); return; }
    lastRoute = now;
    refresh().then(function (st) {
      var next = !st.config.setupDone ? 'setup' : st.locked ? 'quiz' : st.asking ? 'who' : 'pin';
      console.log('route(' + reason + ') -> ' + next + (st.locked ? ' (locked during ' + (st.lockedApp ? st.lockedApp.name : '?') + ')' : ''));
      if (next === 'setup') return setupWelcome();
      if (next === 'quiz') return startQuiz(false);
      if (next === 'who') return whoScreen();
      pinScreen('Grown-ups only', 'Enter your PIN to open settings', function () { settingsScreen(); }, closeApp);
    }, function (e) { console.error('route(' + reason + '): service unreachable: ' + e.message); offlineScreen(); });
  }

  // With "handlesRelaunch", webOS only tells a running app that it was launched again.
  // The app has to bring itself to the front, otherwise it stays hidden in the background.
  function activate(why) {
    try {
      if (root.PalmSystem && typeof root.PalmSystem.activate === 'function') {
        root.PalmSystem.activate();
        console.log('PalmSystem.activate() (' + why + ')');
      } else console.warn('PalmSystem.activate not available (' + why + ')');
    } catch (e) { console.error('PalmSystem.activate failed: ' + e.message); }
  }

  // Watch for lock/unlock and keep live panels current while the app is open.
  setInterval(function () {
    if (document.hidden) return;
    API.state().then(function (st) {
      S.server = st; S.offline = false;
      var quizScreens = ['quiz', 'bypass', 'pin-bypass'];
      if (st.locked && quizScreens.indexOf(S.screen) < 0 && !(S.quiz && S.quiz.preview && S.screen === 'quiz')) startQuiz(false);
      if (st.locked && S.quiz && !S.quiz.preview && st.waitLeftMs !== null) S.quiz.waitEnd = Date.now() + st.waitLeftMs;
      // the wrong kind of lock screen is up (quiz vs screen break): rebuild it
      if (st.locked && S.screen === 'quiz' && S.quiz && !S.quiz.preview && (st.unlockBy === 'wait') !== !!S.quiz.breakOnly) startQuiz(false);
      if (st.asking && !st.locked && ['who', 'pin-who'].indexOf(S.screen) < 0) whoScreen();
      if (S.screen === 'offline') route();
      if (S.screen === 'settings') updateStatus();
      if (S.screen === 'apps') updateDetect();
    }, function () { S.offline = true; });
  }, 2000);

  // ---------- offline / install ----------
  // Service not reachable: install/start it, and show exactly what happened if it fails.
  var lastDetails = null;
  function offlineScreen() {
    var status = h('p', { class: 'muted status-line' }, lastDetails ? lastDetails.title : '');
    var details = h('pre', { class: 'diag' + (lastDetails ? '' : ' hidden') }, lastDetails ? lastDetails.text : '');
    var busy = false;
    function setDetails(title, text) {
      lastDetails = { title: title, text: text };
      status.textContent = title;
      // keep the newest lines: the TV can't scroll this
      var lines = String(text || '').replace(/\s+$/, '').split('\n');
      details.textContent = lines.slice(-40).join('\n');
      details.classList.toggle('hidden', !text);
      panel.classList.toggle('wide', !!text);
      details.scrollTop = details.scrollHeight; // newest lines in view
    }
    function waitForService(tries) {
      return API.state().then(function () { return true; }, function () {
        if (tries <= 0) return false;
        return new Promise(function (r) { setTimeout(r, 1000); }).then(function () { return waitForService(tries - 1); });
      });
    }
    function install() {
      if (busy) return;
      busy = true;
      setDetails('Installing and starting… (this takes up to 15 seconds)', '');
      API.installService().then(function (r) {
        return waitForService(15).then(function (up) {
          busy = false;
          if (up) { lastDetails = null; console.log('service is up'); route('installed', true); return; }
          if (!r.ok && /not on webOS|hbchannel|Unknown method|denied|not found/i.test(r.out)) {
            setDetails('Homebrew Channel could not run the installer. Over SSH run: sh ' + API.appDir() + '/scripts/install.sh', r.out);
            return;
          }
          return API.runScript('diag.sh').then(function (d) {
            setDetails('The service did not start. Details:', (r.out ? r.out.trim() + '\n\n' : '') + d.out);
          });
        });
      }, function (e) { busy = false; setDetails('Could not start the installer: ' + e.message, ''); });
    }
    function showDiag() {
      setDetails('Checking…', '');
      API.runScript('diag.sh').then(function (d) { setDetails('Diagnostics:', d.out || '(no output)'); });
    }
    var panel = h('div', { class: 'panel narrow center offline-panel' + (lastDetails && lastDetails.text ? ' wide' : '') },
      h('div', { class: 'hero-icon' }, ico('power', 64)),
      h('div', { class: 'title' }, 'Service not running'),
      h('p', { class: 'muted' }, 'After installing, it starts with the TV.'),
      h('div', { class: 'row' },
        btn('Install & start', install, 'primary', { 'data-autofocus': true }),
        btn('Try again', function () { route('retry', true); }),
        btn('Details', showDiag),
        btn('Close', closeApp, 'quiet')),
      status, details);
    show('offline', panel, { back: closeApp });
  }

  // ---------- PIN pad ----------
  // PIN pad: checks the PIN by itself as soon as the last digit is in. No OK key needed.
  function pinScreen(title, subtitle, onOk, onBack, opts) {
    opts = opts || {};
    var len = opts.create ? (opts.len || 6) : ((S.server && S.server.config && S.server.config.pinLength) || 4);
    var pin = '', busy = false;
    var dots = h('div', { class: 'pin-dots' });
    var msg = h('p', { class: 'pin-msg' }, '');
    for (var i = 0; i < len; i++) dots.appendChild(h('span'));
    function render() {
      Array.prototype.forEach.call(dots.children, function (d, i) { d.className = i < pin.length ? 'on' : ''; });
    }
    function press(d) {
      if (busy || pin.length >= len) return;
      pin += d; render(); msg.textContent = '';
      if (pin.length === len) { busy = true; setTimeout(submit, 180); } // let the last dot fill first
    }
    function del() { if (!busy) { pin = pin.slice(0, -1); render(); } }
    function fail(text) {
      pin = ''; busy = false; render();
      msg.textContent = text;
      dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake');
    }
    function submit() {
      if (opts.create) { var p = pin; pin = ''; busy = false; render(); onOk(p); return; }
      dots.classList.add('checking');
      API.post('/pin/verify', { pin: pin }).then(function (r) {
        dots.classList.remove('checking');
        if (r.ok) { S.token = r.token; console.log('PIN accepted'); onOk(r.token); return; }
        console.warn('PIN rejected' + (r.lockedFor ? ', locked for ' + r.lockedFor + 's' : ''));
        fail(r.lockedFor ? 'Too many tries. Wait ' + Math.ceil(r.lockedFor / 60) + ' min.' : 'Wrong PIN, try again');
      }, function (e) { dots.classList.remove('checking'); console.error('PIN check failed: ' + e.message); fail('Service not responding'); });
    }
    var pad = h('div', { class: 'pinpad' });
    [1, 2, 3, 4, 5, 6, 7, 8, 9].forEach(function (d) { pad.appendChild(btn(String(d), function () { press(d); }, 'key')); });
    pad.appendChild(h('div', { class: 'key-spacer' }));
    pad.appendChild(btn('0', function () { press(0); }, 'key'));
    pad.appendChild(h('div', { class: 'btn key icon-key', 'data-focus': true, onclick: del, html: icon('delete', 40) }));
    render();
    show(opts.screenName || 'pin', h('div', { class: 'panel pin-panel center' },
      h('div', { class: 'title' }, title), h('p', { class: 'muted' }, subtitle), dots, msg, pad,
      opts.alt || onBack ? h('div', { class: 'pin-links' },
        opts.alt ? btn(opts.alt.label, opts.alt.fn, 'link') : null,
        onBack ? btn(opts.backLabel || 'Cancel', onBack, 'link') : null) : null
    ), { back: onBack || function () {}, focus: pad.children[4] });
    Nav.on('digit', press);
    Nav.on('colour', function (c) { if (c === 0) del(); });
  }

  // ---------- Setup ----------
  // A miniature of the real quiz: shows what the app does instead of a logo.
  function quizPreview() {
    var opts = ['10', '12', '13', '11'];
    return h('div', { class: 'mini' },
      h('div', { class: 'mini-head' },
        h('span', { class: 'mini-title' }, 'Brain break!'),
        h('span', { class: 'mini-stars' }, ico('star', 26, 'filled'), ico('star', 26, 'filled'), ico('star', 26))),
      h('div', { class: 'mini-q' }, '7 + 5 = ?'),
      h('div', { class: 'mini-opts' }, opts.map(function (o, i) {
        return h('div', { class: 'mini-opt c' + i + (o === '12' ? ' right' : '') },
          h('span', { class: 'num', html: o === '12' ? icon('check', 18) : String(i + 1) }), o);
      })));
  }
  function setupWelcome() {
    show('setup', h('div', { class: 'welcome' },
      quizPreview(),
      h('div', { class: 'welcome-copy' },
        h('div', { class: 'title xl' }, 'Screen time, with a brain break'),
        h('p', null, 'During kids’ shows the TV pauses now and then for a few quick questions. Get them right and the show carries on.'),
        h('p', { class: 'muted' }, 'Grown-ups skip it with a PIN.'),
        btn('Get started', function () { setupPin(); }, 'primary big', { 'data-autofocus': true }))
    ), { back: closeApp });
  }
  // New PINs default to 6 digits; 4 is still allowed.
  function pinLenAlt(len, again) { return { label: len === 6 ? 'Use 4 digits instead' : 'Use 6 digits (safer)', fn: function () { again(len === 6 ? 4 : 6); } }; }
  function setupPin(len) {
    len = len || 6;
    pinScreen('Create a parent PIN', len + ' digits — keep it secret from the kids', function (p1) {
      pinScreen('Enter it once more', 'Just to be sure', function (p2) {
        if (p1 !== p2) { toast('The PINs didn’t match, try again'); setupPin(len); return; }
        setupSettings(p1);
      }, function () { setupPin(len); }, { create: true, len: len });
    }, setupWelcome, { create: true, len: len, alt: pinLenAlt(len, setupPin) });
  }
  function setupSettings(pin) {
    var draft = JSON.parse(JSON.stringify(S.server.config));
    var side = h('div', { class: 'side' },
      h('div', { class: 'card info-card' },
        h('div', { class: 'card-label' }, 'How it works'),
        h('div', { class: 'steps' },
          h('div', { class: 'step' }, ico('timer', 44), h('span', null, 'The TV counts time spent on kids\u2019 shows.')),
          h('div', { class: 'step' }, ico('graduation-cap', 44), h('span', null, 'When time is up, the show pauses for a few questions.')),
          h('div', { class: 'step' }, ico('play', 44), h('span', null, 'Every answer right, and the show carries on.')),
          h('div', { class: 'step' }, ico('lock-open', 44), h('span', null, 'Grown-ups can skip it any time with the PIN.')))),
      btn('Save & start', function () {
        API.post('/setup', { pin: pin, config: draft }).then(function (r) {
          if (!r.ok) { toast(r.error || 'Setup failed'); return; }
          S.token = r.token;
          refresh().then(function () { toast('All set'); settingsScreen(); });
        }, function () { toast('Service not responding'); });
      }, 'primary big block', { icon: 'check' }));
    show('setup2', h('div', { class: 'page' },
      h('div', { class: 'page-head' }, h('div', { class: 'title' }, 'Set up for your child')),
      h('div', { class: 'cols' }, settingsForm(draft, function () {}), side)
    ), { back: setupWelcome });
  }

  // ---------- Settings form (shared) ----------
  function choiceRow(label, values, labels, get, set, hint) {
    var valEl = h('span', { class: 'val' });
    var hintEl = hint ? h('small', null, typeof hint === 'function' ? hint() : hint) : null;
    function render() {
      var i = values.indexOf(get());
      valEl.textContent = labels ? labels[i] : String(values[i]);
      if (hintEl && typeof hint === 'function') hintEl.textContent = hint();
    }
    function step(d) {
      var i = values.indexOf(get());
      if (i < 0) i = 0;
      var n = Math.max(0, Math.min(values.length - 1, i + d));
      if (n === i) { row.classList.remove('bump'); void row.offsetWidth; row.classList.add('bump'); return; }
      set(values[n]); render();
      valEl.classList.remove('tick-l', 'tick-r'); void valEl.offsetWidth; valEl.classList.add(d > 0 ? 'tick-r' : 'tick-l');
    }
    var row = h('div', { class: 'setting', 'data-focus': true, 'data-adjust': true, onclick: function () { step(1); } },
      h('div', { class: 'label' }, label, hintEl),
      h('div', { class: 'chooser' },
        h('span', { class: 'arrow', html: icon('chevron-left', 30), onclick: function (e) { e.stopPropagation(); step(-1); } }),
        valEl,
        h('span', { class: 'arrow', html: icon('chevron-right', 30), onclick: function (e) { e.stopPropagation(); step(1); } })));
    row.addEventListener('adjust', function (e) { step(e.detail); });
    render();
    return row;
  }
  function range(a, b) { var r = []; for (var i = a; i <= b; i++) r.push(i); return r; }

  function settingsForm(c, onChange) {
    var p = c.profiles.filter(function (x) { return x.id === c.activeProfile; })[0] || c.profiles[0];
    // The input only takes focus (and opens the on-screen keyboard) when OK is pressed on its row.
    var nameInput = h('input', { type: 'text', value: p.name, maxlength: '24', class: 'text', onchange: function () { p.name = nameInput.value.trim() || 'Kid'; onChange({ profiles: c.profiles }); } });
    var subj = h('div', { class: 'chips' });
    Object.keys(QT.SUBJECTS).forEach(function (k) {
      var chip = h('div', { class: 'chip' + (c.subjects[k] ? ' on' : ''), 'data-focus': true, onclick: function () {
        var on = Object.keys(c.subjects).filter(function (s) { return c.subjects[s]; });
        if (c.subjects[k] && on.length === 1) { toast('Keep at least one subject'); return; }
        c.subjects[k] = !c.subjects[k];
        chip.className = 'chip' + (c.subjects[k] ? ' on' : '') + ' focused';
        onChange({ subjects: c.subjects });
      } }, h('span', { class: 'chip-check', html: icon('check', 26) }), QT.SUBJECTS[k]);
      subj.appendChild(chip);
    });
    function bandHint() { return 'Questions for ' + QT.BAND_NAMES[QT.bandForAge(p.age, p.level)].toLowerCase(); }
    var ageRow, levelRow;
    return h('div', { class: 'form' },
      h('div', { class: 'section-label' }, 'Child'),
      h('div', { class: 'setting', 'data-focus': true, onclick: function () { nameInput.focus(); } },
        h('div', { class: 'label' }, 'Name', h('small', null, 'Press OK to type')), nameInput),
      ageRow = choiceRow('Age', range(3, 14), null, function () { return p.age; }, function (v) { p.age = v; onChange({ profiles: c.profiles }); refreshHint(); }),
      levelRow = choiceRow('Difficulty', [-1, 0, 1], ['Easier', 'Just right', 'Harder'], function () { return p.level; }, function (v) { p.level = v; onChange({ profiles: c.profiles }); }, bandHint),
      h('div', { class: 'section-label' }, 'Quiz'),
      choiceRow('Quiz every', [15, 30, 45, 60], ['15 min', '30 min', '45 min', '60 min'], function () { return c.intervalMin; }, function (v) { c.intervalMin = v; onChange({ intervalMin: v }); }, 'of kids’ watching'),
      choiceRow('To unlock', ['quiz', 'either', 'wait'], ['Quiz', 'Quiz or wait', 'Wait only'], function () { return c.unlockBy || 'quiz'; }, function (v) { c.unlockBy = v; onChange({ unlockBy: v }); }, 'Wait: a screen break with a timer'),
      choiceRow('Break timer', range(1, 10), range(1, 10).map(function (n) { return n + ' min'; }), function () { return c.waitMin || 3; }, function (v) { c.waitMin = v; onChange({ waitMin: v }); }, 'for Quiz or wait, and Wait only'),
      choiceRow('Questions to unlock', range(1, 10), null, function () { return c.questionCount; }, function (v) { c.questionCount = v; onChange({ questionCount: v }); }, 'all need to be right'),
      choiceRow('Wrong answers', [false, true], ['Just try again', 'Lose a star'], function () { return !!c.loseStarOnWrong; }, function (v) { c.loseStarOnWrong = v; onChange({ loseStarOnWrong: v }); }, 'Lose a star stops random guessing'),
      choiceRow('Timer resets after a break of', [0, 10, 20, 30, 60], ['Never', '10 min', '20 min', '30 min', '60 min'], function () { return c.breakResetMin; }, function (v) { c.breakResetMin = v; onChange({ breakResetMin: v }); }),
      h('div', { class: 'section-label' }, 'Subjects'),
      subj
    );
    function refreshHint() { if (levelRow) levelRow.querySelector('small').textContent = bandHint(); }
  }

  function saveConfig(patch) {
    return API.post('/config', { token: S.token, patch: patch }).then(function (r) {
      if (r.ok) { S.server.config = r.config; toast('Saved'); }
      else if (r.error === 'auth') pinScreen('Session timed out', 'Enter your PIN again', function () { saveConfig(patch); settingsScreen(); }, closeApp);
    }, function () { toast('Couldn’t save, the service is offline'); });
  }

  // ---------- Settings ----------
  // ---------- Phone access (QR) ----------
  function qrSvg(text, px) {
    var qr = root.qrcode(0, 'M');
    qr.addData(text); qr.make();
    var n = qr.getModuleCount(), d = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + (c + 2) + ' ' + (r + 2) + 'h1v1h-1z';
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + px + '" height="' + px + '" viewBox="0 0 ' + (n + 4) + ' ' + (n + 4) + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#11152a"/></svg>';
  }
  function phoneUrl() {
    var w = S.server && S.server.web;
    return w && w.enabled && w.urls && w.urls.length ? w.urls[0] : null;
  }

  function phoneScreen() {
    var w = S.server.web, u = phoneUrl();
    var portInput = h('input', { type: 'number', min: '1024', max: '65535', value: String(w.port), class: 'text port', onchange: function () {
      var port = parseInt(portInput.value, 10);
      if (port === w.port) return;
      API.post('/web', { token: S.token, port: port }).then(function (r) {
        if (!r.ok) { toast(r.error || 'Could not change the port'); portInput.value = String(w.port); return; }
        toast('Phone access moved to port ' + r.port);
        setTimeout(function () { refresh().then(phoneScreen); }, 1200);
      });
    } });
    var left = h('div', { class: 'qr-card' }, u ? h('div', { class: 'qr', html: qrSvg(u, 380) }) : h('div', { class: 'qr off' }, ico('wifi', 96)));
    var right = h('div', { class: 'phone-copy' },
      h('div', { class: 'title' }, 'Manage from your phone'),
      h('p', { class: 'muted' }, u ? 'On the same Wi-Fi as the TV, scan the code or open:' : (w.enabled ? 'Waiting for the TV to join the network…' : 'Phone access is turned off.')),
      u ? h('div', { class: 'url' }, u.replace('http://', '')) : null,
      w.error ? h('p', { class: 'warn-line' }, ico('circle-alert', 30), w.error) : null,
      h('div', { class: 'form tight' },
        choiceRow('Phone access', [true, false], ['On', 'Off'], function () { return !!w.enabled; }, function (v) {
          API.post('/web', { token: S.token, enabled: v }).then(function (r) {
            if (!r.ok) { toast(r.error || 'Failed'); return; }
            toast(v ? 'Phone access on' : 'Phone access off');
            setTimeout(function () { refresh().then(phoneScreen); }, 1200);
          });
        }),
        h('div', { class: 'setting', 'data-focus': true, onclick: function () { portInput.focus(); } },
          h('div', { class: 'label' }, 'Port', h('small', null, 'Press OK to type. Any number from 1024, except 8080')), portInput)),
      btn('Back', settingsScreen, 'primary', { icon: 'chevron-left' }));
    show('phone', h('div', { class: 'phone-page' }, left, right), { back: settingsScreen });
  }

  var statusRefs = null;
  function updateStatus() {
    var st = S.server;
    if (!statusRefs || !st) return;
    var used = mins(st.watchedSec), total = mins(st.intervalSec);
    statusRefs.big.textContent = String(used);
    statusRefs.of.textContent = 'of ' + total + ' min';
    statusRefs.bar.style.width = Math.min(100, Math.round(st.watchedSec / st.intervalSec * 100)) + '%';
    var line;
    if (st.monitor && !st.monitor.active) line = st.monitor.text;
    else if (st.pausedUntil) line = 'Paused for grown-ups until ' + clock(st.pausedUntil);
    else if (st.locked) line = 'Quiz is on screen now';
    else line = 'Counts only while kids’ shows are on';
    statusRefs.line.textContent = line;
    statusRefs.card.classList.toggle('paused', !!st.pausedUntil);
    var u = phoneUrl();
    if (u !== statusRefs.url) {
      statusRefs.url = u;
      statusRefs.phone.innerHTML = '';
      statusRefs.phone.appendChild(u
        ? h('div', { class: 'phone-row' }, h('div', { class: 'qr small', html: qrSvg(u, 112) }),
            h('div', null, h('div', { class: 'phone-title' }, 'Manage from your phone'), h('div', { class: 'muted phone-url' }, u.replace('http://', ''))))
        : h('div', { class: 'phone-row muted' }, ico('wifi', 30), h('span', { class: 'phone-off' }, 'Phone access is off')));
    }
  }

  function settingsScreen() {
    var c = JSON.parse(JSON.stringify(S.server.config));
    var big = h('span', { class: 'big-num' }), of = h('span', { class: 'big-of' });
    var bar = h('div', { class: 'meter-fill' }), line = h('div', { class: 'muted status-line' });
    var card = h('div', { class: 'card status-card' },
      h('div', { class: 'card-label' }, 'Kids’ time so far'),
      h('div', { class: 'big' }, big, of),
      h('div', { class: 'meter' }, bar), line);
    var phone = h('div', { class: 'phone-slot' });
    card.appendChild(phone);
    statusRefs = { big: big, of: of, bar: bar, line: line, card: card, phone: phone, url: undefined };
    function action(label, ic, fn) { return btn(label, fn, 'action', { icon: ic }); }
    var side = h('div', { class: 'side' }, card,
      h('div', { class: 'actions' },
        action('Apps & cartoon detection', 'scan-eye', appsScreen),
        action('Monitoring', 'calendar-clock', monitorScreen),
        action('Pause', 'pause', pauseScreen),
        action('Phone access', 'smartphone', phoneScreen),
        action('Practice quiz', 'play', function () { startQuiz(true); }),
        action('Test the lock', 'lock', function () { API.post('/lock-now', { token: S.token }).then(refresh).then(function () { startQuiz(false); }); }),
        action('Change PIN', 'key-round', changePin),
        action('Activity log', 'scroll-text', logScreen)));
    show('settings', h('div', { class: 'page' },
      h('div', { class: 'page-head' }, h('div', { class: 'title' }, 'Settings'), btn('Done', closeApp, 'primary', { icon: 'check' })),
      h('div', { class: 'cols' }, settingsForm(c, saveConfig), side)
    ), { back: closeApp });
    updateStatus();
  }

  // ---------- Monitoring & schedules ----------
  var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var DAY_PRESETS = [['Every day', [0, 1, 2, 3, 4, 5, 6]], ['School days', [1, 2, 3, 4, 5]], ['Weekends', [0, 6]]];
  function daysText(days) {
    var k = days.slice().sort().join();
    for (var i = 0; i < DAY_PRESETS.length; i++) if (DAY_PRESETS[i][1].join() === k) return DAY_PRESETS[i][0];
    return days.slice().sort().map(function (d) { return DAY_NAMES[d]; }).join(', ');
  }
  function hmToMin(v) { var m = /^(\d\d):(\d\d)$/.exec(v || ''); return m ? +m[1] * 60 + +m[2] : 0; }
  function minToHm(v) { return (v < 600 ? '0' : '') + Math.floor(v / 60) + ':' + (v % 60 < 10 ? '0' : '') + v % 60; }
  function spanText(sc) {
    var a = hmToMin(sc.start), b = hmToMin(sc.end);
    return a === b ? 'All day' : sc.start + ' \u2013 ' + sc.end + (b < a ? ' (next day)' : '');
  }
  function monitorScreen() {
    var c = JSON.parse(JSON.stringify(S.server.config));
    if (!c.monitor || !S.server.monitor) {
      show('monitor', h('div', { class: 'panel narrow center' },
        h('div', { class: 'hero-icon' }, ico('refresh-cw', 60)),
        h('div', { class: 'title' }, 'Restart the service first'),
        h('p', { class: 'muted' }, 'The background service is still the previous version (' + (S.server.version || 'older') + '). Run scripts/restart.sh over SSH, or turn the TV fully off and on.'),
        btn('Back', settingsScreen, 'primary', { 'data-autofocus': true })), { back: settingsScreen });
      return;
    }
    var m = c.monitor;
    function save(patch, then) {
      API.post('/config', { token: S.token, patch: { monitor: patch } }).then(function (r) {
        if (r.ok) { S.server.config = r.config; toast('Saved'); refresh().then(then || monitorScreen); }
        else if (r.error === 'auth') pinScreen('Session timed out', 'Enter your PIN again', monitorScreen, closeApp);
      }, function () { toast('Couldn\u2019t save, the service is offline'); });
    }
    var form = h('div', { class: 'form' }, h('div', { class: 'section-label' }, 'Monitoring'),
      choiceRow('Monitoring', [true, false], ['On', 'Off'], function () { return m.enabled; }, function (v) { m.enabled = v; save({ enabled: v }); }, 'Off: nothing counts, no quizzes'));
    if (m.enabled) {
      form.appendChild(choiceRow('When', [false, true], ['All the time', 'On a schedule'], function () { return m.scheduled; }, function (v) { m.scheduled = v; save({ scheduled: v }); }));
      if (m.scheduled) {
        form.appendChild(h('div', { class: 'section-label' }, 'Schedules'));
        m.schedules.forEach(function (sc, i) {
          form.appendChild(h('div', { class: 'setting', 'data-focus': true, onclick: function () { scheduleEdit(m, i); } },
            h('div', { class: 'label' }, daysText(sc.days), h('small', null, 'Press OK to change')),
            h('div', { class: 'val sched-val' }, spanText(sc))));
        });
        if (!m.schedules.length) form.appendChild(h('p', { class: 'muted small form-note' }, 'No schedule yet, so it monitors all the time.'));
        if (m.schedules.length < 6) form.appendChild(btn('Add schedule', function () { scheduleEdit(m, -1); }, 'action add-sched', { icon: 'plus' }));
      }
    }
    var mp = S.server.monitor || {};
    var side = h('div', { class: 'side' },
      h('div', { class: 'card mon-card' + (mp.active ? ' on' : '') },
        h('div', { class: 'card-label' }, 'Right now'),
        h('div', { class: 'mon-text' }, mp.text || ''),
        h('div', { class: 'muted small' }, 'TV time ' + (mp.now || '') + (mp.tzName ? ' \u00b7 ' + mp.tzName : ''))),
      h('div', { class: 'card' },
        h('p', { class: 'muted small' }, 'Outside the schedule nothing is checked or counted. A quiz that\u2019s already on screen still has to be answered. Each time monitoring starts, the timer starts from zero.'),
        h('p', { class: 'muted small' }, 'End before start runs past midnight, e.g. 20:00 \u2013 07:00. You can also set this from your phone.')));
    show('monitor', h('div', { class: 'page' },
      h('div', { class: 'page-head' }, h('div', { class: 'title' }, 'Monitoring & schedule'), btn('Back', settingsScreen, 'primary', { icon: 'chevron-left' })),
      h('div', { class: 'cols' }, form, side)
    ), { back: settingsScreen });
  }
  function scheduleEdit(m, idx) {
    var cur = idx >= 0 ? JSON.parse(JSON.stringify(m.schedules[idx])) : { days: [0, 6], start: '09:00', end: '21:00' };
    var grid = range(0, 95).map(function (i) { return i * 15; });
    function times(v) { var list = grid.slice(); if (list.indexOf(v) < 0) { list.push(v); list.sort(function (a, b) { return a - b; }); } return list; }
    var startVals = times(hmToMin(cur.start)), endVals = times(hmToMin(cur.end));
    var note = h('div', { class: 'muted sched-note' });
    var days = h('div', { class: 'chips days-tv' });
    var presets = h('div', { class: 'chips' });
    function paint() {
      Array.prototype.forEach.call(days.children, function (ch, d) { ch.className = 'chip' + (cur.days.indexOf(d) >= 0 ? ' on' : '') + (ch.classList.contains('focused') ? ' focused' : ''); });
      Array.prototype.forEach.call(presets.children, function (ch, i) { ch.className = 'chip' + (DAY_PRESETS[i][1].join() === cur.days.slice().sort().join() ? ' on' : '') + (ch.classList.contains('focused') ? ' focused' : ''); });
      var a = hmToMin(cur.start), b = hmToMin(cur.end);
      note.textContent = !cur.days.length ? 'Pick at least one day' : a === b ? 'Same start and end: the whole day' : b < a ? 'Runs past midnight, ends ' + cur.end + ' the next day' : daysText(cur.days) + ', ' + cur.start + ' to ' + cur.end;
      note.classList.toggle('bad', !cur.days.length);
    }
    DAY_NAMES.forEach(function (n, d) {
      days.appendChild(h('div', { class: 'chip', 'data-focus': true, onclick: function () {
        var i = cur.days.indexOf(d); if (i >= 0) cur.days.splice(i, 1); else cur.days.push(d); paint();
      } }, h('span', { class: 'chip-check', html: icon('check', 26) }), n));
    });
    DAY_PRESETS.forEach(function (pr) {
      presets.appendChild(h('div', { class: 'chip', 'data-focus': true, onclick: function () { cur.days = pr[1].slice(); paint(); } }, h('span', { class: 'chip-check', html: icon('check', 26) }), pr[0]));
    });
    function saveIt() {
      if (!cur.days.length) { toast('Pick at least one day'); return; }
      var all = m.schedules.slice(); if (idx >= 0) all[idx] = cur; else all.push(cur);
      API.post('/config', { token: S.token, patch: { monitor: { schedules: all, scheduled: true } } }).then(function (r) {
        if (r.ok) { S.server.config = r.config; toast('Schedule saved'); refresh().then(monitorScreen); } else toast(r.error || 'Couldn\u2019t save');
      });
    }
    function del() {
      var all = m.schedules.slice(); all.splice(idx, 1);
      API.post('/config', { token: S.token, patch: { monitor: { schedules: all } } }).then(function (r) {
        if (r.ok) { S.server.config = r.config; toast('Schedule deleted'); refresh().then(monitorScreen); }
      });
    }
    var form = h('div', { class: 'form' },
      h('div', { class: 'section-label' }, 'Repeat on'), days, presets,
      h('div', { class: 'section-label' }, 'Time'),
      choiceRow('Start', startVals, startVals.map(minToHm), function () { return hmToMin(cur.start); }, function (v) { cur.start = minToHm(v); paint(); }, 'Left / right: 15 minutes'),
      choiceRow('End', endVals, endVals.map(minToHm), function () { return hmToMin(cur.end); }, function (v) { cur.end = minToHm(v); paint(); }),
      note);
    var side = h('div', { class: 'side' },
      h('div', { class: 'actions single' },
        btn('Save schedule', saveIt, 'action primary', { icon: 'check' }),
        idx >= 0 ? btn('Delete', del, 'action', { icon: 'trash-2' }) : null,
        btn('Cancel', monitorScreen, 'action', { icon: 'x' })));
    show('schedule', h('div', { class: 'page' },
      h('div', { class: 'page-head' }, h('div', { class: 'title' }, idx >= 0 ? 'Change schedule' : 'New schedule')),
      h('div', { class: 'cols' }, form, side)
    ), { back: monitorScreen });
    paint();
  }

  function changePin(len) {
    len = typeof len === 'number' ? len : 6;
    pinScreen('New PIN', len + ' digits', function (p1) {
      pinScreen('Enter it once more', 'Just to be sure', function (p2) {
        if (p1 !== p2) { toast('The PINs didn’t match'); settingsScreen(); return; }
        API.post('/pin/change', { token: S.token, pin: p1 }).then(function (r) { toast(r.ok ? 'PIN changed' : (r.error || 'Failed')); settingsScreen(); });
      }, settingsScreen, { create: true, len: len });
    }, settingsScreen, { create: true, len: len, alt: pinLenAlt(len, changePin) });
  }

  function pauseScreen() {
    function pause(m) {
      API.post('/unlock', { token: S.token, pauseMinutes: m }).then(refresh).then(function () { toast('Paused'); settingsScreen(); });
    }
    var paused = S.server.pausedUntil;
    show('pause', h('div', { class: 'panel narrow center' },
      h('div', { class: 'hero-icon' }, ico('pause', 60)),
      h('div', { class: 'title' }, 'Pause for grown-ups'),
      h('p', { class: 'muted' }, paused ? 'Paused until ' + clock(paused) + '.' : 'For when you’re watching something that looks like a cartoon.'),
      h('div', { class: 'seg' },
        btn('30 min', function () { pause(30); }, '', { 'data-autofocus': true }),
        btn('1 hour', function () { pause(60); }),
        btn('3 hours', function () { pause(180); }),
        btn('Rest of today', function () { pause('today'); })),
      paused ? btn('Resume now', function () {
        API.post('/resume-tracking', { token: S.token }).then(refresh).then(function () { toast('Tracking resumed'); settingsScreen(); });
      }, 'primary') : null,
      btn('Back', settingsScreen, 'link')
    ), { back: settingsScreen });
  }

  function logScreen() {
    var list = h('div', { class: 'log' });
    (S.server.log || []).slice(0, 10).forEach(function (e) {
      list.appendChild(h('div', { class: 'log-row' },
        h('span', { class: 'log-time' }, new Date(e.t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })),
        h('span', null, e.msg)));
    });
    if (!S.server.log.length) list.appendChild(h('p', { class: 'muted' }, 'Nothing has happened yet.'));
    show('log', h('div', { class: 'panel narrow' },
      h('div', { class: 'title' }, 'Activity log'), list, btn('Back', settingsScreen, 'primary')), { back: settingsScreen });
  }

  // ---------- Apps & detection ----------
  var detectRefs = null;
  var RULES = ['auto', 'kid', 'adult'];
  var RULE_LABELS = ['Auto-detect', 'Always count', 'Never count'];

  function updateDetect() {
    if (!detectRefs) return;
    var d = S.server.detector;
    detectRefs.model.textContent = d.model === 'learned' ? 'Learned from your shows \u00b7 ' + Math.round((d.accuracy || 0) * 100) + '% agree' : 'Built-in rules';
    detectRefs.taught.textContent = d.samples.kid + ' kids \u00b7 ' + d.samples.adult + ' grown-up' + (d.samples.auto ? ' \u00b7 ' + d.samples.auto + ' self-learned' : '');
    var cap, capCls = '';
    if (d.captureError) { cap = 'Not working: ' + d.captureError; capCls = 'bad'; }
    else if (d.features && d.features.unknown) { cap = 'Black frame (protected video)'; capCls = 'warn'; }
    else if (d.captureMethod) { cap = 'Working'; capCls = 'good'; }
    else cap = 'Not tried yet';
    detectRefs.capture.textContent = cap; detectRefs.capture.className = 'kv-val ' + capCls;
    var last = d.lastLogit;
    detectRefs.last.textContent = d.teaching ? 'Teaching… ' + d.teaching.remaining + ' snapshots left' : (last === null || last === undefined ? '—' : (last > 0 ? 'Looks like a cartoon' : 'Looks like live action'));
  }

  function appsScreen() {
    var c = JSON.parse(JSON.stringify(S.server.config));
    var rows = h('div', { class: 'form' }, h('div', { class: 'section-label' }, 'Which apps count'));
    S.server.apps.forEach(function (a) {
      rows.appendChild(choiceRow(a.name, RULES, RULE_LABELS, function () { return c.appRules[a.id] || c.otherApps; }, function (v) {
        c.appRules[a.id] = v; var patch = { appRules: {} }; patch.appRules[a.id] = v; saveConfig(patch);
      }));
    });
    rows.appendChild(choiceRow('Any other app', RULES, RULE_LABELS, function () { return c.otherApps; }, function (v) { c.otherApps = v; saveConfig({ otherApps: v }); }));
    rows.appendChild(h('div', { class: 'section-label' }, 'Detection'));
    rows.appendChild(choiceRow('Sensitivity', [-3, -2, -1, 0, 1, 2, 3], ['Very relaxed', 'Relaxed', 'A bit relaxed', 'Normal', 'A bit strict', 'Strict', 'Very strict'], function () { return c.detect.sensitivity; }, function (v) { c.detect.sensitivity = v; saveConfig({ detect: { sensitivity: v } }); }, 'Stricter counts more as kids’ shows'));
    rows.appendChild(choiceRow('When not sure', ['kid', 'adult', 'ask'], ['Count it', 'Don’t count', 'Ask who’s watching'], function () { return c.detect.unsure; }, function (v) { c.detect.unsure = v; saveConfig({ detect: { unsure: v } }); }, 'e.g. protected video that shows as black'));

    function kv(label) { var v = h('span', { class: 'kv-val' }); return { row: h('div', { class: 'kv' }, h('span', { class: 'kv-key' }, label), v), val: v }; }
    var m = kv('Detector'), t = kv('Snapshots taught'), cp = kv('Screen capture'), ls = kv('Last snapshot');
    detectRefs = { model: m.val, taught: t.val, capture: cp.val, last: ls.val };
    var lastApp = (S.server.apps.filter(function (a) { return a.lastSeen; })[0] || {}).id;
    function teach(label) {
      if (!lastApp) { toast('Open a streaming app first'); return; }
      API.post('/teach', { token: S.token, label: label, frames: 10, returnTo: lastApp }).then(function (r) {
        toast(r.ok ? 'Back to your show for about a minute…' : (r.error || 'Failed'));
      });
    }
    var side = h('div', { class: 'side' },
      h('div', { class: 'card' },
        h('div', { class: 'card-label' }, 'Cartoon detector'),
        m.row, t.row, cp.row, ls.row),
      h('div', { class: 'card' },
        h('div', { class: 'card-label' }, 'Teach it with your shows'),
        h('p', { class: 'muted small' }, 'Start a show, come back here and say what\u2019s playing. The TV goes back and takes 10 snapshots. With 5 of each it learns your shows.'),
        h('div', { class: 'pair' },
          btn('Kids show', function () { teach('kid'); }, 'action', { icon: 'smile' }),
          btn('Grown-up', function () { teach('adult'); }, 'action', { icon: 'tv' }))),
      h('div', { class: 'pair' },
        btn('Test', function () {
          toast('Taking a snapshot…');
          API.post('/debug/capture', {}, 15000).then(function (r) {
            toast(r.ok ? (r.features.unknown ? 'Snapshot was a ' + r.features.reason : (r.logit > 0 ? 'Looks like a cartoon' : 'Looks like live action') + ' (' + r.logit.toFixed(1) + ')') : 'Capture failed: ' + r.error);
            refresh().then(updateDetect);
          });
        }, 'action', { icon: 'camera' }),
        btn('Reset', function () { API.post('/teach/reset', { token: S.token }).then(function () { toast('Detector reset'); refresh().then(updateDetect); }); }, 'action', { icon: 'rotate-ccw' })),
    );
    show('apps', h('div', { class: 'page' },
      h('div', { class: 'page-head' }, h('div', { class: 'title' }, 'Apps & cartoon detection'), btn('Back', settingsScreen, 'primary', { icon: 'chevron-left' })),
      h('div', { class: 'cols' }, rows, side)
    ), { back: settingsScreen });
    updateDetect();
  }

  // ---------- Quiz ----------
  // The quiz frame (header, stars, card, footer) stays mounted; only the question inside it changes.
  function fmtLeft(ms) { var t = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') + t % 60; }
  // One ticker for the break countdown, on the quiz and on the break screen.
  function startWaitTicker(q, render) {
    if (q.ticker) clearInterval(q.ticker);
    q.ticker = setInterval(function () {
      if (S.quiz !== q || S.screen !== 'quiz') { clearInterval(q.ticker); return; }
      render(q.waitEnd - Date.now());
    }, 250);
    render(q.waitEnd - Date.now());
  }
  // Screen break: no questions, just a countdown. The service unlocks when it reaches zero.
  function breakScreen() {
    var st = S.server, p = profile();
    var q = S.quiz = { preview: false, breakOnly: true, waitEnd: Date.now() + (st.waitLeftMs || 0), total: (st.config.waitMin || 3) * 60000 };
    var num = h('div', { class: 'break-num' });
    var fill = h('div', { class: 'break-fill' });
    var done = h('div', { class: 'muted break-sub' }, 'Your show comes back when the timer reaches zero.');
    q.root = h('div', { class: 'break' },
      h('div', { class: 'break-icon', html: icon('coffee', 72) }),
      h('div', { class: 'break-title' }, 'Screen break, ' + p.name + '!'),
      h('div', { class: 'muted break-tip' }, 'Look away, stretch, have a drink of water.'),
      num,
      h('div', { class: 'break-bar' }, fill),
      done,
      h('div', { class: 'quiz-foot' }, btn('Grown-ups', parentBypass, 'link small', { icon: 'lock' })));
    show('quiz', q.root, { back: quizBack });
    startWaitTicker(q, function (left) {
      num.textContent = fmtLeft(left);
      fill.style.width = Math.max(0, Math.min(100, 100 - left / q.total * 100)) + '%';
      if (left <= 0) done.textContent = 'All done! Bringing your show back\u2026';
    });
  }
  function startQuiz(preview) {
    var st = S.server;
    if (!preview && st.locked && st.unlockBy === 'wait') return breakScreen();
    var p = profile();
    var needed = st.config.questionCount;
    var engine = QT.createQuiz({ age: p.age, level: p.level, subjects: st.config.subjects, history: st.history, stats: st.stats });
    var q = S.quiz = { preview: preview, needed: needed, correct: 0, asked: 0, engine: engine, busy: false };
    var either = !preview && st.locked && st.unlockBy === 'either' && st.waitLeftMs !== null;
    var waitChip = either ? h('div', { class: 'wait-chip' }, h('span', { html: icon('clock', 30) }), h('span', { class: 'wait-text' })) : null;

    q.stars = h('div', { class: 'stars' });
    for (var i = 0; i < needed; i++) q.stars.appendChild(h('span', { class: 'star', html: icon('star', 52) }));
    q.stage = h('div', { class: 'q-stage' });
    var header = h('div', { class: 'quiz-head' },
      h('div', null,
        h('div', { class: 'hello' }, preview ? 'Practice quiz' : 'Brain break, ' + p.name + '!'),
        h('div', { class: 'muted' }, 'Get ' + needed + ' right to keep watching' + (either ? ', or take a screen break' : '') + (st.config.loseStarOnWrong ? ' \u00b7 a wrong answer takes a star back' : ''))),
      waitChip, q.stars);
    var foot = h('div', { class: 'quiz-foot' },
      btn(preview ? 'End practice' : 'Grown-ups', preview ? settingsScreen : parentBypass, 'link small', { icon: preview ? 'x' : 'lock' }));
    q.root = h('div', { class: 'quiz' }, header, q.stage, foot);
    show('quiz', q.root, { back: quizBack });
    nextQuestion(true);
    if (either) {
      q.waitEnd = Date.now() + st.waitLeftMs;
      var wt = waitChip.querySelector('.wait-text');
      startWaitTicker(q, function (left) { wt.textContent = left > 0 ? 'or wait ' + fmtLeft(left) : 'Time\u2019s up!'; });
    }
  }
  function quizBack() { if (S.quiz && S.quiz.preview) settingsScreen(); /* a real quiz can't be left */ }

  function nextQuestion(first) {
    var q = S.quiz;
    var item = q.engine.next();
    q.current = item; q.busy = false; q.asked++;

    var optEls = [];
    // The answer slot is reserved from the start; before an answer it carries the controls hint.
    var feedback = h('div', { class: 'feedback' }, h('div', { class: 'fb-hint' }, 'Pick with the arrows and OK, keys 1\u2013' + item.options.length + ' or the coloured buttons'));
    var opts = h('div', { class: 'options n' + item.options.length }, item.options.map(function (o, i) {
      var el = h('div', { class: 'option c' + i, 'data-focus': true, onclick: function () { answer(i); } },
        h('span', { class: 'num' }, h('span', { class: 'num-digit' }, String(i + 1)), h('span', { class: 'num-mark' })),
        h('span', { class: 'txt' + (o.length > 22 ? ' long' : '') }, o));
      optEls.push(el);
      return el;
    }));
    var card = h('div', { class: 'q-card' + (first ? '' : ' slide-in') },
      h('div', { class: 'q-top' },
        h('div', { class: 'subject-tag s-' + item.subject }, QT.SUBJECTS[item.subject]),
        h('div', { class: 'prompt' + (item.prompt.length > 90 ? ' long' : item.prompt.length > 55 ? ' mid' : '') }, item.prompt),
        item.picture ? h('div', { class: 'picture', html: item.picture }) : null),
      opts, feedback);

    var old = q.stage.firstChild;
    if (old) {
      old.classList.add('slide-out');
      setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); }, 320);
    }
    q.stage.appendChild(card);
    Nav.setScope(q.root, optEls[0]);
    Nav.on('back', quizBack);
    Nav.on('digit', function (d) { if (d >= 1 && d <= item.options.length) { Nav.focus(optEls[d - 1]); answer(d - 1); } });
    Nav.on('colour', function (c) { if (c < item.options.length) { Nav.focus(optEls[c]); answer(c); } });

    function answer(i) {
      if (q.busy) return;
      q.busy = true;
      var right = i === item.correctIndex;
      API.post('/result', { key: item.key, skill: item.skill, correct: right }).catch(function () {});
      card.classList.add('answered');
      feedback.innerHTML = '';
      optEls[item.correctIndex].classList.add('right');
      optEls[item.correctIndex].querySelector('.num-mark').innerHTML = icon('check', 40);
      if (right) {
        q.correct++;
        var star = q.stars.children[q.correct - 1];
        if (star) star.classList.add('earned');
        feedback.appendChild(h('div', { class: 'fb good' }, pick(['Correct!', 'Great job!', 'Well done!', 'Brilliant!', 'You got it!', 'Super!'])));
        setTimeout(function () { if (q.correct >= q.needed) quizDone(); else nextQuestion(false); }, 1400);
      } else {
        optEls[i].classList.add('wrong');
        optEls[i].querySelector('.num-mark').innerHTML = icon('x', 40);
        // Optional penalty: a wrong answer takes the last earned star back, so guessing can't win.
        var lostStar = false;
        if (S.server.config.loseStarOnWrong && q.correct > 0) {
          var gone = q.stars.children[q.correct - 1];
          q.correct--; q.lost = (q.lost || 0) + 1; lostStar = true;
          if (gone) { gone.classList.remove('earned'); void gone.offsetWidth; gone.classList.add('lost'); }
        }
        var nb = btn('Next question', function () { nextQuestion(false); }, 'primary', { icon: 'chevron-right' });
        feedback.appendChild(h('div', { class: 'fb bad' },
          h('div', { class: 'fb-text' },
            h('div', null, 'Not quite — it’s ', h('b', null, item.answer), lostStar ? h('span', { class: 'lost-note' }, ' \u00b7 one star back') : null),
            item.explain ? h('div', { class: 'explain' }, item.explain) : null),
          nb));
        Nav.setScope(q.root, nb);
        Nav.on('back', quizBack);
      }
    }
  }

  function quizDone() {
    var q = S.quiz;
    var p = profile();
    var stars = h('div', { class: 'done-stars' });
    for (var i = 0; i < Math.min(q.needed, 10); i++) stars.appendChild(h('span', { class: 'star', style: 'animation-delay:' + (i * 90) + 'ms', html: icon('star', q.needed > 5 ? 64 : 96) }));
    var card = h('div', { class: 'q-card done slide-in' },
      stars,
      h('div', { class: 'title xl' }, 'Amazing, ' + p.name + '!'),
      h('p', { class: 'done-sub' }, q.preview ? 'Practice finished.' : 'All ' + q.needed + ' right. Back to your show…'));
    var old = q.stage.firstChild;
    if (old) { old.classList.add('slide-out'); setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); }, 320); }
    q.stage.appendChild(card);
    Nav.clearHandlers();
    Nav.setScope(card);
    S.screen = 'quizdone';
    q.root.classList.add('is-done');
    // Let the payoff hold before the show comes back.
    setTimeout(function () {
      if (q.preview) { settingsScreen(); return; }
      API.post('/quiz/passed', { correct: q.correct, asked: q.asked, lost: q.lost || 0 }).then(function () {
        setTimeout(function () { refresh().then(function (st) { if (!st.locked && S.screen === 'quizdone') closeApp(); }); }, 4000);
      }, function () {});
    }, 2200);
  }

  function parentBypass() {
    pinScreen('Grown-ups', 'Enter the parent PIN', function () {
      function go(m) { API.post('/unlock', { token: S.token, pauseMinutes: m }).then(function () { S.quiz = null; }); }
      show('bypass', h('div', { class: 'panel narrow center' },
        h('div', { class: 'hero-icon' }, ico('lock-open', 60)),
        h('div', { class: 'title' }, 'Unlock the TV'),
        btn('Unlock now', function () { go(0); }, 'primary big block', { 'data-autofocus': true }),
        h('div', { class: 'seg-label muted' }, 'Unlock and stop counting for'),
        h('div', { class: 'seg' },
          btn('1 hour', function () { go(60); }),
          btn('3 hours', function () { go(180); }),
          btn('Rest of today', function () { go('today'); })),
        h('div', { class: 'row' },
          btn('Settings', settingsScreen, 'link'),
          btn('Back to the quiz', function () { startQuiz(false); }, 'link'))
      ), { back: function () { startQuiz(false); } });
    }, function () { startQuiz(false); }, { screenName: 'pin-bypass', backLabel: 'Back to the quiz' });
  }

  // ---------- Who's watching? ----------
  // Shown when a protected app (Netflix, Disney+) plays and its menus weren't seen.
  function whoScreen() {
    var app = (S.server.asking && S.server.asking.name) || 'this';
    function answer(who, token) {
      API.post('/who', { who: who, token: token }).then(function (r) {
        if (!r.ok) { toast(r.error === 'auth' ? 'PIN needed' : (r.error || 'Try again')); return; }
        console.log('who\u2019s watching: ' + who);
      });
    }
    show('who', h('div', { class: 'who' },
      h('div', { class: 'title xl' }, 'Who\u2019s watching ' + app + '?'),
      h('p', { class: 'muted' }, 'The TV can\u2019t see this show, so it\u2019s asking once.'),
      h('div', { class: 'who-tiles' },
        h('div', { class: 'who-tile', 'data-focus': true, 'data-autofocus': true, onclick: function () { answer('kid'); } },
          h('div', { class: 'who-icon kid' }, ico('smile', 96)), h('div', { class: 'who-label' }, 'A kid'), h('div', { class: 'muted who-sub' }, 'Quiz breaks are on')),
        h('div', { class: 'who-tile', 'data-focus': true, onclick: function () {
          pinScreen('Grown-ups', 'Enter the parent PIN', function (token) { answer('adult', token); }, whoScreen, { screenName: 'pin-who', backLabel: 'Back' });
        } },
          h('div', { class: 'who-icon adult' }, ico('lock', 96)), h('div', { class: 'who-label' }, 'A grown-up'), h('div', { class: 'muted who-sub' }, 'Needs the PIN'))))
    , { back: function () {} });
  }

  // ---------- lifecycle ----------
  document.addEventListener('webOSRelaunch', function () { activate('relaunch'); route('relaunch', true); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) route('visible'); });
  route('start', true);

  root.STApp = { route: route, state: S }; // for debugging
})(window);
