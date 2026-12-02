'use strict';
// Thin wrapper around the luna-send CLI (available as root on rooted webOS).
// Node 12 compatible (webOS 6 ships Node 12).
var childProcess = require('child_process');

var LUNA_SEND = process.env.ST_LUNA_SEND || 'luna-send';

function parseJson(text) {
  text = String(text || '').trim();
  if (!text) return null;
  // luna-send may print several lines; take the last JSON-looking one
  var lines = text.split('\n');
  for (var i = lines.length - 1; i >= 0; i--) {
    var l = lines[i].trim();
    if (l.charAt(0) === '{') {
      try { return JSON.parse(l); } catch (e) { /* keep looking */ }
    }
  }
  try { return JSON.parse(text); } catch (e) { return null; }
}

// One-shot call. Resolves with the parsed response (never rejects; errors become {returnValue:false}).
function call(uri, params, timeoutMs) {
  timeoutMs = timeoutMs || 8000;
  return new Promise(function (resolve) {
    var args = ['-n', '1', '-w', String(timeoutMs), uri, JSON.stringify(params || {})];
    childProcess.execFile(LUNA_SEND, args, { timeout: timeoutMs + 2000 }, function (err, stdout, stderr) {
      var res = parseJson(stdout);
      if (!res) {
        res = { returnValue: false, errorText: (err && err.message) || String(stderr || 'no response') };
      }
      resolve(res);
    });
  });
}

// Long-lived subscription. onMessage is called for each JSON response.
// Automatically restarts if luna-send exits. Returns {stop()}.
function subscribe(uri, params, onMessage, log) {
  var stopped = false;
  var child = null;
  var restartDelay = 2000;

  function start() {
    if (stopped) return;
    var p = Object.assign({}, params || {}, { subscribe: true });
    try {
      child = childProcess.spawn(LUNA_SEND, ['-i', uri, JSON.stringify(p)]);
    } catch (e) {
      if (log) log('subscribe spawn failed ' + uri + ': ' + e.message);
      setTimeout(start, restartDelay);
      return;
    }
    var buf = '';
    child.stdout.on('data', function (d) {
      buf += d.toString();
      var idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        var line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (line.charAt(0) !== '{') continue;
        try { onMessage(JSON.parse(line)); } catch (e) { /* ignore bad line */ }
      }
    });
    child.on('error', function (e) { if (log) log('subscribe error ' + uri + ': ' + e.message); });
    child.on('exit', function () {
      child = null;
      if (!stopped) {
        if (log) log('subscription ended, restarting: ' + uri);
        setTimeout(start, restartDelay);
      }
    });
  }
  start();
  return {
    stop: function () { stopped = true; if (child) child.kill(); }
  };
}

module.exports = { call: call, subscribe: subscribe, parseJson: parseJson };
