/* Client for the background service (127.0.0.1) and the webOS Luna bus. */
(function (root) {
  'use strict';
  var BASE = 'http://127.0.0.1:47800/api';
  if (root.location && /[?&]api=([^&]+)/.test(root.location.search)) BASE = decodeURIComponent(RegExp.$1);

  function request(method, path, body, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open(method, BASE + path, true);
      xhr.timeout = timeoutMs || 6000;
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.onload = function () {
        try { resolve(JSON.parse(xhr.responseText)); } catch (e) { reject(new Error('bad response')); }
      };
      xhr.onerror = function () { reject(new Error('service unreachable')); };
      xhr.ontimeout = function () { reject(new Error('service timeout')); };
      xhr.send(body ? JSON.stringify(body) : null);
    });
  }

  var API = root.API = {
    state: function () { return request('GET', '/state'); },
    post: function (path, body, timeoutMs) { return request('POST', path, body || {}, timeoutMs); }
  };

  // Luna call from the web app (used only to install the service through Homebrew Channel).
  API.luna = function (uri, params) {
    return new Promise(function (resolve) {
      if (typeof root.PalmServiceBridge === 'undefined') { resolve({ returnValue: false, errorText: 'not on webOS' }); return; }
      var bridge = new root.PalmServiceBridge();
      bridge.onservicecallback = function (msg) {
        try { resolve(JSON.parse(msg)); } catch (e) { resolve({ returnValue: false, errorText: String(msg) }); }
      };
      bridge.call(uri, JSON.stringify(params || {}));
      API._bridges = (API._bridges || []).concat([bridge]); // keep a reference until callback
    });
  };

  API.appDir = function () {
    var href = String(root.location.href);
    return decodeURIComponent(href.replace(/^file:\/\//, '').replace(/\/[^/]*(\?.*)?$/, ''));
  };

  // Run one of the app's scripts as root through Homebrew Channel. Resolves with
  // {ok, out} where out is the script's stdout + stderr.
  API.runScript = function (name) {
    var cmd = 'SCREENTIME_CALLER=app /bin/sh "' + API.appDir() + '/scripts/' + name + '" 2>&1';
    console.log('exec ' + name);
    return API.luna('luna://org.webosbrew.hbchannel.service/exec', { command: cmd }).then(function (r) {
      var out = String(r.stdoutString || '') + String(r.stderrString || '');
      if (!out && r.returnValue === false) out = r.errorText || ('error ' + (r.errorCode || ''));
      console.log('exec ' + name + ' -> ' + (r.returnValue === false ? 'failed' : 'ok') + '\n' + out);
      return { ok: r.returnValue !== false, out: out, raw: r };
    });
  };
  API.installService = function () { return API.runScript('install.sh'); };
})(window);
