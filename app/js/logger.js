/* TV app logger: copies console output, errors and webOS lifecycle events to the
   background service, where the phone/browser page shows them under Logs.
   Loaded first so it also catches errors in the other scripts. */
(function (root) {
  'use strict';
  var BASE = 'http://127.0.0.1:47800/api';
  if (root.location && /[?&]api=([^&]+)/.test(root.location.search)) BASE = decodeURIComponent(RegExp.$1);
  var queue = [];
  var MAX = 400;

  function str(v) {
    if (v instanceof Error) return v.message + (v.stack ? '\n' + v.stack.split('\n').slice(1, 4).join('\n') : '');
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v); } catch (e) { return String(v); }
  }
  function add(level, args) {
    queue.push({ t: Date.now(), level: level, msg: Array.prototype.map.call(args, str).join(' ') });
    if (queue.length > MAX) queue.splice(0, queue.length - MAX);
  }

  ['log', 'info', 'warn', 'error', 'debug'].forEach(function (k) {
    var orig = root.console && root.console[k] ? root.console[k].bind(root.console) : function () {};
    root.console[k] = function () {
      add(k === 'log' ? 'info' : k, arguments);
      orig.apply(null, arguments);
    };
  });

  root.addEventListener('error', function (e) {
    add('error', ['Uncaught ' + (e.message || 'error') + ' at ' + (e.filename || '?').split('/').pop() + ':' + e.lineno + ':' + e.colno]);
  });
  root.addEventListener('unhandledrejection', function (e) {
    add('error', ['Unhandled promise rejection: ' + str(e.reason)]);
  });

  // Lifecycle: the events that decide whether the app is visible.
  function life(name, extra) { add('info', ['[lifecycle] ' + name + (extra ? ' ' + extra : '') + ' (hidden=' + document.hidden + ', visibility=' + document.visibilityState + ')']); }
  document.addEventListener('visibilitychange', function () { life('visibilitychange'); });
  document.addEventListener('webOSLaunch', function (e) { life('webOSLaunch', str(e.detail || {})); });
  document.addEventListener('webOSRelaunch', function (e) { life('webOSRelaunch', str(e.detail || {})); });
  root.addEventListener('focus', function () { life('window focus'); });
  root.addEventListener('blur', function () { life('window blur'); });
  root.addEventListener('pagehide', function () { life('pagehide'); flush(); });

  function flush() {
    if (!queue.length) return;
    var batch = queue.splice(0, 150);
    var xhr = new XMLHttpRequest();
    xhr.open('POST', BASE + '/applog', true);
    xhr.timeout = 4000;
    xhr.setRequestHeader('Content-Type', 'application/json');
    function retry() { queue = batch.concat(queue).slice(-MAX); }
    xhr.onerror = retry; xhr.ontimeout = retry;
    xhr.onload = function () { if (xhr.status !== 200) retry(); };
    xhr.send(JSON.stringify({ entries: batch }));
  }
  setInterval(flush, 2000);

  var info = 'app start: ' + (root.navigator ? root.navigator.userAgent : '') + ' | url ' + root.location.href.split('?')[0].split('/').slice(-3).join('/');
  try { if (root.PalmSystem) info += ' | launchParams ' + root.PalmSystem.launchParams + ' | deviceInfo ' + root.PalmSystem.deviceInfo; } catch (e) { /* ignore */ }
  add('info', [info]);

  root.TVLog = { flush: flush };
})(window);
