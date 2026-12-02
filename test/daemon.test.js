// End-to-end test of the daemon against a fake luna-send.
'use strict';
var fs = require('fs');
var path = require('path');
var http = require('http');
var cp = require('child_process');
var png = require('../app/daemon/png');

var DIR = '/tmp/stmock';
var PORT = 47801;
var WEB = 47901;
cp.execSync('rm -rf ' + DIR + ' && mkdir -p ' + DIR + '/data');
fs.chmodSync(path.join(__dirname, 'mock-luna-send'), 0o755);

// --- synthetic frames ---
function img(w, h, fn) {
  var d = new Uint8Array(w * h * 4);
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) { var c = fn(x, y); var o = (y * w + x) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; }
  return { width: w, height: h, data: d };
}
var seed = 7; function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
function cartoon(variant) {
  return img(320, 180, function (x, y) {
    var dx = x - 110 - variant * 20, dy = y - 95;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (Math.abs(d - 50) < 2) return [20, 20, 20];             // outline
    if (d < 50) return [250, 200, 40];                           // yellow character
    if (Math.abs(x - 230) < 2 && y > 40 && y < 150) return [20, 20, 20];
    if (x > 230 && y > 40 && y < 150) return [230, 60, 90];
    return y < 120 ? [90, 170, 245] : [80, 200, 90];             // sky & grass
  });
}
function live(variant) {
  return img(320, 180, function (x, y) {
    var n = (rnd() - 0.5) * 60;
    var base = 90 + 60 * Math.sin(x / (17 + variant)) * Math.cos(y / 23) + y * 0.2;
    return [base + n, base * 0.85 + n * 0.9, base * 0.7 + n * 0.8].map(function (v) { return Math.max(0, Math.min(255, Math.round(v))); });
  });
}
fs.writeFileSync(DIR + '/cartoon.png', png.encode(cartoon(0)));
fs.writeFileSync(DIR + '/cartoon2.png', png.encode(cartoon(2)));
fs.writeFileSync(DIR + '/live.png', png.encode(live(0)));
fs.writeFileSync(DIR + '/live2.png', png.encode(live(5)));
// Streaming-app browse screens: the menu and top bar stay the same for a profile, the tiles change.
function menu(kind, variant) {
  var r = (variant + 1) * 7919;
  function rr() { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff; }
  var tiles = [];
  for (var t = 0; t < 8; t++) tiles.push(kind === 'kid' ? [rr() * 255, 120 + rr() * 135, rr() * 255] : [40 + rr() * 80, 40 + rr() * 70, 40 + rr() * 60]);
  return img(320, 180, function (x, y) {
    if (x < 48) return kind === 'kid' ? (y % 30 < 10 && x > 14 && x < 34 ? [255, 255, 255] : [235, 90, 160]) : (y % 30 < 10 && x > 14 && x < 34 ? [120, 120, 120] : [18, 18, 18]);
    if (y < 26) return kind === 'kid' ? [250, 200, 40] : [10, 10, 10];
    var col = Math.floor((x - 48) / 68), row = Math.floor((y - 26) / 77);
    var c = tiles[Math.min(7, row * 4 + col)];
    if (kind === 'adult') { var n = (rr() - 0.5) * 50; return [c[0] + n, c[1] + n, c[2] + n].map(function (v) { return Math.max(0, Math.min(255, v)); }); }
    return c;
  });
}
for (var mv = 0; mv < 4; mv++) {
  fs.writeFileSync(DIR + '/kidsmenu' + mv + '.png', png.encode(menu('kid', mv)));
  fs.writeFileSync(DIR + '/adultmenu' + mv + '.png', png.encode(menu('adult', mv + 10)));
}
fs.writeFileSync(DIR + '/black.png', png.encode(img(320, 180, function () { return [0, 0, 0]; })));

function set(f, v) { fs.writeFileSync(DIR + '/' + f, v); }
function get(f) { try { return fs.readFileSync(DIR + '/' + f, 'utf8').trim(); } catch (e) { return ''; } }
set('fg', 'com.webos.app.home'); set('frame', 'live'); set('calls.log', '');

function api(method, p, body) {
  return new Promise(function (resolve, reject) {
    var req = http.request({ host: '127.0.0.1', port: PORT, path: '/api' + p, method: method, headers: { 'Content-Type': 'application/json' } }, function (res) {
      var s = ''; res.on('data', function (c) { s += c; }); res.on('end', function () { resolve(JSON.parse(s)); });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}
function lan(method, p, body, token, port) {
  return new Promise(function (resolve, reject) {
    var headers = { 'Content-Type': 'application/json' };
    if (token) headers['X-Token'] = token;
    var req = http.request({ host: '127.0.0.1', port: port || WEB, path: p, method: method, headers: headers }, function (res) {
      var chunks = []; res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        var buf = Buffer.concat(chunks), json = null;
        try { json = JSON.parse(buf.toString()); } catch (e) { /* not json */ }
        resolve({ status: res.statusCode, type: res.headers['content-type'] || '', body: buf, json: json });
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}
var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
async function waitFor(fn, ms, label) {
  var t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(150); }
  throw new Error('timeout waiting for: ' + label);
}
var passed = 0;
function ok(cond, msg) { if (!cond) throw new Error('FAIL: ' + msg); passed++; console.log('  ✓ ' + msg); }

var daemon;
function startDaemon() {
  daemon = cp.spawn(process.env.DAEMON_NODE || 'node', [path.join(__dirname, '../app/daemon/daemon.js')], {
    env: Object.assign({}, process.env, {
      ST_LUNA_SEND: path.join(__dirname, 'mock-luna-send'), MOCK_DIR: DIR, ST_DATA_DIR: DIR + '/data',
      ST_PORT: String(PORT), ST_WEB_PORT: String(WEB), ST_TICK_MS: '200', ST_TIME_SCALE: '300', ST_SAMPLE_SEC: '0.6', ST_CAPTURE_PATH: DIR + '/cap', ST_AUTO_HOLD_MS: '1500', ST_AUTO_GAP_MS: '300'
    })
  });
  daemon.stdout.on('data', function (d) { if (process.env.VERBOSE) process.stdout.write('[daemon] ' + d); });
  daemon.stderr.on('data', function (d) { process.stdout.write('[daemon ERR] ' + d); });
}

(async function main() {
  try {
    startDaemon();
    await waitFor(async function () { try { await api('GET', '/state'); return true; } catch (e) { return false; } }, 5000, 'daemon up');

    console.log('Setup & PIN');
    var r = await api('POST', '/setup', { pin: '2468', config: { intervalMin: 15, questionCount: 3, profiles: [{ id: 'p1', name: 'Mia', age: 8, level: 0 }], detect: { autoLearn: false } } });
    ok(r.ok && r.token, 'setup returns token');
    var token = r.token;
    ok((await api('POST', '/setup', { pin: '1111' })).ok === false, 'setup cannot be repeated');
    ok((await api('POST', '/pin/verify', { pin: '2468' })).ok, 'correct PIN accepted');
    ok(!(await api('POST', '/config', { token: 'nope', patch: { intervalMin: 60 } })).ok, 'config change rejected without token');
    r = await api('POST', '/config', { token: token, patch: { detect: { unsure: 'adult' }, intervalMin: 15 } });
    ok(r.ok && r.config.detect.unsure === 'adult' && !r.config.pinHash, 'config saved, PIN hash never exposed');

    console.log('Grown-up content in Netflix does not count');
    set('frame', 'live'); set('fg', 'netflix');
    await sleep(3500);
    var st = await api('GET', '/state');
    ok(st.fgApp && st.fgApp.id === 'netflix', 'foreground app tracked (netflix)');
    ok(st.detector.lastLogit !== null && st.detector.lastLogit < 0, 'live-action frame scored as grown-up (' + (st.detector.lastLogit || 0).toFixed(2) + ')');
    ok(st.watchedSec === 0 && !st.locked, 'no kid time counted');

    console.log('Cartoon in Netflix counts and locks');
    set('frame', 'cartoon');
    await waitFor(async function () { return (await api('GET', '/state')).locked; }, 15000, 'lock');
    st = await api('GET', '/state');
    ok(st.locked && st.lockedApp.id === 'netflix', 'locked during netflix');
    await waitFor(async function () { return get('fg') === 'com.betterscreentime.tv'; }, 3000, 'quiz app launched');
    ok(/pause _mock1/.test(get('calls.log')), 'playback paused before showing quiz');

    console.log('Child presses Home while locked');
    set('fg', 'com.webos.app.home');
    await waitFor(async function () { return get('fg') === 'com.betterscreentime.tv'; }, 5000, 'quiz relaunched');
    ok(true, 'quiz brought back to front');
    set('fg', 'youtube.leanback.v4');
    await waitFor(async function () { return get('fg') === 'com.betterscreentime.tv'; }, 5000, 'quiz relaunched over youtube');
    st = await api('GET', '/state');
    ok(st.lockedApp.id === 'youtube.leanback.v4', 'will return to the app the child switched to');

    console.log('Lock survives a service restart (e.g. TV reboot)');
    daemon.kill('SIGTERM'); await sleep(500);
    startDaemon();
    await waitFor(async function () { try { await api('GET', '/state'); return true; } catch (e) { return false; } }, 5000, 'daemon back');
    ok((await api('GET', '/state')).locked, 'still locked after restart');
    token = (await api('POST', '/pin/verify', { pin: '2468' })).token;

    console.log('Quiz results and passing');
    await api('POST', '/result', { key: 'times:3x4', skill: 'times', correct: false });
    await api('POST', '/result', { key: 'add2d:12+30', skill: 'add2d', correct: true });
    set('calls.log', '');
    ok((await api('POST', '/quiz/passed', { correct: 3, asked: 4 })).ok, 'quiz passed');
    st = await api('GET', '/state');
    ok(!st.locked && st.watchedSec === 0, 'unlocked and timer reset');
    ok(st.history.indexOf('times:3x4') >= 0 && st.stats.times.wrong === 1, 'history & stats recorded');
    await waitFor(async function () { return get('fg') === 'youtube.leanback.v4'; }, 3000, 'returned to youtube');
    ok(true, 'returned to the show');

    console.log('Rules: adult app never counts, kid app always counts');
    await api('POST', '/config', { token: token, patch: { appRules: { netflix: 'adult', 'com.disney.disneyplus-prod': 'kid' } } });
    set('frame', 'cartoon'); set('fg', 'netflix');
    await sleep(1500);
    ok((await api('GET', '/state')).watchedSec === 0, 'netflix set to never-count is ignored even with cartoons');
    set('frame', 'live'); set('fg', 'com.disney.disneyplus-prod');
    await waitFor(async function () { return (await api('GET', '/state')).locked; }, 10000, 'lock on kid app');
    ok(true, 'Disney+ set to always-count locks even with live action');
    await api('POST', '/unlock', { token: token });
    ok(!(await api('GET', '/state')).locked, 'parent PIN unlock works');

    console.log('Parent pause');
    await api('POST', '/unlock', { token: token, pauseMinutes: 60 });
    await sleep(1500);
    st = await api('GET', '/state');
    ok(st.pausedUntil > Date.now() && st.watchedSec === 0 && !st.locked, 'tracking paused for an hour');
    await api('POST', '/resume-tracking', { token: token });
    ok((await api('GET', '/state')).pausedUntil === 0, 'tracking resumed');
    await api('POST', '/config', { token: token, patch: { appRules: { netflix: 'default', 'com.disney.disneyplus-prod': 'default' } } });
    set('fg', 'com.webos.app.home');

    console.log('Black (DRM) frames are "unknown"');
    set('frame', 'black'); set('fg', 'netflix');
    await sleep(2000);
    st = await api('GET', '/state');
    ok(st.detector.features && st.detector.features.unknown, 'black frame flagged unknown');
    ok(st.watchedSec === 0, 'unknown + "when unsure: don’t count" does not count');
    set('fg', 'com.webos.app.home');

    console.log('Teaching the detector');
    set('frame', 'cartoon2');
    r = await api('POST', '/teach', { token: token, label: 'kid', frames: 6, returnTo: 'youtube.leanback.v4' });
    ok(r.ok, 'teach (kid) started');
    await waitFor(async function () { return !(await api('GET', '/state')).detector.teaching; }, 15000, 'teach kid done');
    // pause tracking so teaching on a cartoon does not trigger a lock
    set('frame', 'live2');
    r = await api('POST', '/teach', { token: token, label: 'adult', frames: 6, returnTo: 'youtube.leanback.v4' });
    await waitFor(async function () { return !(await api('GET', '/state')).detector.teaching; }, 15000, 'teach adult done');
    st = await api('GET', '/state');
    ok(st.detector.model === 'learned' && st.detector.samples.kid >= 5 && st.detector.samples.adult >= 5, 'detector trained (' + Math.round(st.detector.accuracy * 100) + '% fit)');
    var vid0 = st.detector.samples.kid + st.detector.samples.adult, acc0 = st.detector.accuracy;
    set('frame', 'kidsmenu2');
    r = await api('POST', '/teach', { token: token, label: 'kid', frames: 4, returnTo: 'netflix' });
    await waitFor(async function () { return !(await api('GET', '/state')).detector.teaching; }, 15000, 'teach netflix menu');
    st = await api('GET', '/state');
    ok(st.detector.samples.kid + st.detector.samples.adult === vid0 && st.detector.samples.menu >= 4 && st.detector.accuracy === acc0, 'Netflix menu snapshots go to profiles only, the cartoon model is unchanged ' + JSON.stringify(st.detector.samples) + ' ' + vid0);
    r = await api('POST', '/teach/reset', { token: token, what: 'cartoon' });
    st = await api('GET', '/state');
    ok(r.ok && st.detector.model === 'default' && st.detector.samples.kid === 0 && st.detector.samples.menu >= 4, 'resetting the cartoon model keeps the profile snapshots');
    r = await api('POST', '/teach/reset', { token: token, what: 'profiles', app: 'netflix' });
    st = await api('GET', '/state');
    ok(r.ok && st.detector.samples.menu === 0, 'profiles can be reset for one app');
    ok(!(await api('POST', '/teach/reset', { token: token, what: 'everything?' })).ok, 'an unknown reset is refused');
    await api('POST', '/unlock', { token: token });

    console.log('Phone & browser access (home network)');
    r = await lan('GET', '/');
    ok(r.status === 200 && /text\/html/.test(r.type) && /Better Screen time/.test(r.body.toString()), 'web page served on the LAN port');
    r = await lan('GET', '/js/icons.js');
    ok(r.status === 200 && /lucide/i.test(r.body.toString()), 'shared icon set served');
    r = await lan('GET', '/../daemon/daemon.js');
    ok(r.status !== 200 || !/require\('http'\)/.test(r.body.toString()), 'no path traversal out of the web folder');
    r = await lan('GET', '/api/info');
    ok(r.json && r.json.setupDone && r.json.pinLength === 4, 'info is open and reports a 4-digit PIN');
    ok((await lan('GET', '/api/state')).status === 401, 'state needs the PIN on the LAN');
    ok((await lan('POST', '/api/config', { patch: { intervalMin: 60 } })).status === 401, 'config needs the PIN on the LAN');
    var webToken = (await lan('POST', '/api/pin/verify', { pin: '2468' })).json.token;
    ok(!!webToken, 'PIN sign-in from a phone');
    ok((await lan('POST', '/api/quiz/passed', {}, webToken)).status === 403, 'a phone can never mark the quiz as passed');
    ok((await lan('POST', '/api/result', { key: 'x' }, webToken)).status === 403, 'a phone cannot post quiz results');
    r = await lan('GET', '/api/state?lite=1', null, webToken);
    ok(r.status === 200 && r.json.web && r.json.web.actualPort === WEB && r.json.history === undefined, 'state over the LAN with a token (lite, includes web info)');
    r = await lan('POST', '/api/config', { patch: { questionCount: 4 } }, webToken);
    ok(r.json.ok && r.json.config.questionCount === 4, 'settings change from a phone');
    r = await lan('POST', '/api/config', { patch: { loseStarOnWrong: true } }, webToken);
    ok(r.json.ok && r.json.config.loseStarOnWrong === true, 'wrong answers can be set to take a star back');

    console.log('Teaching from the phone (no app switching)');
    set('fg', 'com.webos.app.home');
    await sleep(400);
    r = await lan('POST', '/api/teach', { label: 'kid' }, webToken);
    ok(!r.json.ok && /Nothing is playing/.test(r.json.error), 'teach refuses when nothing is playing');
    await api('POST', '/unlock', { token: token, pauseMinutes: 60 }); // don't lock during this part
    set('frame', 'cartoon'); set('fg', 'youtube.leanback.v4');
    await sleep(400);
    var before = (await api('GET', '/state')).detector.samples.kid;
    r = await lan('POST', '/api/teach', { label: 'kid', frames: 3 }, webToken);
    ok(r.json.ok, 'teach the show that is on the TV');
    await waitFor(async function () { return !(await api('GET', '/state')).detector.teaching; }, 15000, 'phone teach done');
    ok((await api('GET', '/state')).detector.samples.kid === before + 3, 'three kids snapshots added without leaving the show');
    r = await lan('GET', '/api/snapshot?token=' + webToken);
    ok(r.status === 200 && /image\/png/.test(r.type) && r.body[1] === 0x50, 'latest snapshot served as PNG');
    ok((await lan('GET', '/api/snapshot')).status === 401, 'snapshot needs the PIN');

    console.log('Logs');
    await api('POST', '/applog', { entries: [{ t: Date.now(), level: 'warn', msg: 'test-from-tv-app' }] });
    r = await lan('GET', '/api/logs?since=0', null, webToken);
    ok(r.json.ok && r.json.app.some(function (e) { return e.msg === 'test-from-tv-app' && e.level === 'warn'; }), 'TV app log lines reach the phone');
    ok(r.json.service.some(function (e) { return /foreground: youtube/.test(e.msg); }), 'service logs foreground changes');
    ok(r.json.service.some(function (e) { return /launch com\.betterscreentime\.tv ok/.test(e.msg); }), 'service logs app launches');
    ok((await lan('POST', '/api/applog', { entries: [] }, webToken)).status === 403, 'only the TV can write app logs');
    var since = r.json.lastSeq;
    r = await lan('GET', '/api/logs?since=' + since, null, webToken);
    ok(r.json.app.length === 0 || r.json.app.every(function (e) { return e.seq > since; }), 'incremental log fetch');

    console.log('Changing the port');
    r = await lan('POST', '/api/web', { port: 8080 }, webToken);
    ok(!r.json.ok && /8080/.test(r.json.error), '8080 is refused');
    r = await lan('POST', '/api/web', { port: 80 }, webToken);
    ok(!r.json.ok, 'ports under 1024 are refused');
    r = await lan('POST', '/api/web', { port: WEB + 1 }, webToken);
    ok(r.json.ok, 'port change accepted');
    await waitFor(async function () { try { return (await lan('GET', '/api/info', null, null, WEB + 1)).status === 200; } catch (e) { return false; } }, 4000, 'new port up');
    ok(true, 'page now answers on the new port');
    var oldGone = await lan('GET', '/api/info').then(function () { return false; }, function () { return true; });
    ok(oldGone, 'old port closed');
    // a busy port moves to the next free one
    var blocker = http.createServer().listen(WEB + 5, '0.0.0.0');
    await sleep(200);
    await lan('POST', '/api/web', { port: WEB + 5 }, webToken, WEB + 1);
    await sleep(1200);
    st = await api('GET', '/state');
    ok(st.web.actualPort === WEB + 6 && /busy/.test(st.web.error), 'busy port falls back to the next one (' + st.web.actualPort + ')');
    blocker.close();
    await api('POST', '/resume-tracking', { token: token });

    console.log('Protected video (Netflix): decide from the menus');
    await api('POST', '/config', { token: token, patch: { detect: { unsure: 'adult' }, appRules: { netflix: 'default' } } });
    set('fg', 'youtube.leanback.v4'); set('frame', 'live'); await sleep(800);
    set('frame', 'cartoon'); set('fg', 'netflix');                     // kids profile browse screen
    await waitFor(async function () { var d = (await api('GET', '/state')).detector; return d.sessionApp === 'Netflix' && d.basis !== 'override' && d.kidNow === true && !d.protectedVideo; }, 8000, 'menus read as kids');
    set('frame', 'black');                                              // playback starts: protected
    await waitFor(async function () { return (await api('GET', '/state')).detector.protectedVideo; }, 5000, 'protected frame seen');
    st = await api('GET', '/state');
    ok(st.detector.kidNow === true && (st.detector.basis === 'menus' || st.detector.basis === 'profile'), 'kids decision from the menus is kept during protected playback (' + st.detector.basis + ')');
    await waitFor(async function () { return (await api('GET', '/state')).locked; }, 10000, 'lock during protected kids playback');
    ok(true, 'kids time keeps counting through black frames and the quiz appears');
    await api('POST', '/unlock', { token: token });
    set('fg', 'netflix'); await sleep(1500);
    ok((await api('GET', '/state')).detector.kidNow === true, 'decision survives the quiz (same Netflix session)');
    set('fg', 'amazon'); await sleep(1500);                            // another app, only black frames
    var w0 = (await api('GET', '/state')).watchedSec;
    await sleep(1500);
    st = await api('GET', '/state');
    ok(st.detector.basis === 'unsure' && st.watchedSec === w0, 'a different app with only protected frames is not guessed (falls back to "when not sure")');
    r = await api('POST', '/teach', { token: token, label: 'kid', frames: 5 });
    await waitFor(async function () { return !!(await api('GET', '/state')).detector.teachNote; }, 8000, 'teach note');
    st = await api('GET', '/state');
    ok(!st.detector.teaching && /protected/.test(st.detector.teachNote.msg), 'teaching on protected video stops with an explanation');
    set('fg', 'com.webos.app.home');

    console.log('Profile recognition for protected apps (Netflix)');
    var WP = (await api('GET', '/state')).web.actualPort;
    // open another app and wait until the detector has really moved on (slow TVs take a moment)
    async function switchAway() {
      set('fg', 'youtube.leanback.v4');
      await waitFor(async function () { return (await api('GET', '/state')).detector.sessionApp === 'YouTube'; }, 8000, 'session moved to YouTube');
    }
    await api('POST', '/teach/reset', { token: token });
    await api('POST', '/config', { token: token, patch: { detect: { unsure: 'adult' } } });
    set('frame', 'live'); await switchAway();
    set('fg', 'netflix'); set('frame', 'kidsmenu0'); await sleep(700);
    ok((await api('GET', '/state')).detector.fast, 'fast snapshots when a streaming app opens');
    r = await lan('POST', '/api/teach', { label: 'kid', frames: 3 }, webToken, WP);
    set('frame', 'kidsmenu1');
    await waitFor(async function () { return !(await api('GET', '/state')).detector.teaching; }, 10000, 'teach kids menu');
    await switchAway();
    set('fg', 'netflix'); set('frame', 'adultmenu0'); await sleep(700);
    r = await lan('POST', '/api/teach', { label: 'adult', frames: 3 }, webToken, WP);
    set('frame', 'adultmenu1');
    await waitFor(async function () { return !(await api('GET', '/state')).detector.teaching; }, 10000, 'teach adult menu');
    st = await api('GET', '/state');
    ok(st.detector.profiles.Netflix && st.detector.profiles.Netflix.kid >= 2 && st.detector.profiles.Netflix.adult >= 2, 'Netflix profile screens learned (' + JSON.stringify(st.detector.profiles.Netflix) + ')');
    // unseen browse screens of each profile
    await api('POST', '/unlock', { token: token, pauseMinutes: 60 });
    await switchAway();
    set('fg', 'netflix'); set('frame', 'kidsmenu3');
    await waitFor(async function () { var d = (await api('GET', '/state')).detector; return d.basis === 'profile' && d.kidNow === true; }, 8000, 'kids profile recognised');
    ok(true, 'a new kids browse screen is recognised as the kids profile');
    set('frame', 'black'); await sleep(1500);
    st = await api('GET', '/state');
    ok(st.detector.sessionKid === true && st.detector.protectedVideo, 'kids decision carries into protected playback');
    await switchAway();
    set('fg', 'netflix'); set('frame', 'adultmenu3');
    await waitFor(async function () { var d = (await api('GET', '/state')).detector; return d.basis === 'profile' && d.kidNow === false; }, 8000, 'adult profile recognised');
    ok(true, 'a new grown-up browse screen is recognised as the grown-up profile');

    console.log('Correcting a mistake during protected playback');
    set('frame', 'black'); await sleep(1500);
    r = await lan('POST', '/api/teach', { label: 'kid' }, webToken, WP);
    st = await api('GET', '/state');
    ok(r.json.ok && r.json.protected && r.json.learned > 0 && st.detector.sessionKid === true && st.detector.basis === 'override', 'correction flips the session at once and learns from ' + r.json.learned + ' menu snapshots');
    await api('POST', '/teach/reset', { token: token });
    await api('POST', '/resume-tracking', { token: token });

    console.log('"Who\u2019s watching?" when nothing could be seen');
    await api('POST', '/config', { token: token, patch: { detect: { unsure: 'ask' } } });
    await switchAway();
    set('frame', 'black'); set('fg', 'netflix');                      // straight into playback, no menus
    await waitFor(async function () { return !!(await api('GET', '/state')).asking; }, 8000, 'asking');
    await waitFor(async function () { return get('fg') === 'com.betterscreentime.tv'; }, 4000, 'question on screen');
    ok(true, 'the TV asks who is watching');
    set('fg', 'com.webos.app.home');
    await waitFor(async function () { return get('fg') === 'com.betterscreentime.tv'; }, 5000, 'question back in front');
    ok(true, 'the question cannot be skipped with Home');
    r = await api('POST', '/who', { who: 'adult' });
    ok(!r.ok && r.error === 'auth', '"a grown-up" needs the PIN');
    r = await api('POST', '/who', { who: 'kid' });
    await waitFor(async function () { return get('fg') === 'netflix'; }, 4000, 'back to netflix');
    st = await api('GET', '/state');
    ok(r.ok && !st.asking && st.detector.sessionKid === true, '"a kid" answers it: back to the show, counting');
    await sleep(1500);
    ok(!(await api('GET', '/state')).asking, 'asked only once per session');
    await api('POST', '/config', { token: token, patch: { detect: { unsure: 'adult' } } });
    await api('POST', '/unlock', { token: token });
    set('fg', 'com.webos.app.home');

    console.log('App stuck in the background');
    set('stuck', '1'); set('calls.log', '');
    set('fg', 'netflix');
    await api('POST', '/lock-now', { token: token });
    await waitFor(async function () { return /close com\.betterscreentime\.tv/.test(get('calls.log')); }, 20000, 'close + relaunch');
    await waitFor(async function () { return get('fg') === 'com.betterscreentime.tv'; }, 5000, 'quiz in front after restart');
    ok(true, 'after 3 launches that don\u2019t show, the quiz app is closed and started fresh');
    await api('POST', '/unlock', { token: token });

    console.log('Self-learning');
    await api('POST', '/teach/reset', { token: token, what: 'all' });
    await api('POST', '/config', { token: token, patch: { detect: { autoLearn: true, unsure: 'adult' }, appRules: { 'youtube.leanback.v4': 'auto' } } });
    await api('POST', '/unlock', { token: token });
    await api('POST', '/resume-tracking', { token: token });
    set('fg', 'com.webos.app.home'); await sleep(600);
    set('frame', 'live'); set('fg', 'youtube.leanback.v4');
    await waitFor(async function () { var d = (await api('GET', '/state')).detector; return d.samples.auto > 0; }, 15000, 'self-learned live action');
    st = await api('GET', '/state');
    ok(st.detector.samples.auto > 0 && st.detector.samples.adult === st.detector.samples.auto, 'clear live action nobody corrected is self-learned as grown-up (' + st.detector.samples.auto + ')');
    ok(st.detector.samples.auto <= 4, 'at most 4 self-learned snapshots per session');
    r = await lan('POST', '/api/teach', { label: 'kid', frames: 3 }, webToken, WP);
    await waitFor(async function () { return !(await api('GET', '/state')).detector.teaching; }, 10000, 'correction');
    st = await api('GET', '/state');
    ok(st.detector.samples.auto === 0 && st.detector.autoPending === 0, 'a correction throws away the self-learned snapshots that disagree');
    await sleep(2500);
    ok((await api('GET', '/state')).detector.samples.auto === 0, 'nothing more is self-learned in a corrected session');
    r = await api('POST', '/config', { token: token, patch: { detect: { autoLearn: false } } });
    ok(r.config.detect.autoLearn === false, 'self-learning can be switched off');
    set('fg', 'com.webos.app.home');

    console.log('Monitoring on/off and schedules');
    await api('POST', '/config', { token: token, patch: { appRules: { 'youtube.leanback.v4': 'kid' } } });
    st = await api('GET', '/state');
    ok(st.monitor && st.monitor.tzSource === 'tv' && st.monitor.offsetMin === 480, 'uses the TV\u2019s time zone (UTC+8 from the system service)');
    ok(st.monitor.active && st.monitor.text === 'Monitoring all the time', 'monitoring is on all the time by default');
    r = await api('POST', '/config', { token: token, patch: { monitor: { enabled: false } } });
    ok(r.ok && r.config.monitor.enabled === false, 'monitoring can be switched off');
    set('fg', 'youtube.leanback.v4'); await sleep(400);
    var m0 = (await api('GET', '/state')).watchedSec; await sleep(1500);
    st = await api('GET', '/state');
    ok(st.watchedSec === m0 && !st.monitor.active && st.monitor.text === 'Monitoring is off', 'nothing counts while monitoring is off');
    r = await lan('POST', '/api/config', { patch: { monitor: { enabled: true } } }, webToken, WP);
    ok(r.json.ok, 'switched back on from the phone');
    await waitFor(async function () { return (await api('GET', '/state')).locked; }, 10000, 'lock with monitoring on');
    await api('POST', '/config', { token: token, patch: { monitor: { enabled: false } } });
    st = await api('GET', '/state');
    ok(!st.locked, 'turning monitoring off lets go of the quiz');
    function hm(v) { v = ((v % 1440) + 1440) % 1440; return (v < 600 ? '0' : '') + Math.floor(v / 60) + ':' + (v % 60 < 10 ? '0' : '') + v % 60; }
    var loc = new Date(Date.now() + 480 * 60000), nowMin = loc.getUTCHours() * 60 + loc.getUTCMinutes(), today = loc.getUTCDay();
    var others = [0, 1, 2, 3, 4, 5, 6].filter(function (d) { return d !== today && d !== (today + 6) % 7; });
    r = await api('POST', '/config', { token: token, patch: { monitor: { enabled: true, scheduled: true, schedules: [{ days: others, start: '00:00', end: '00:00' }, { days: [], start: '01:00', end: '02:00' }] } } });
    st = await api('GET', '/state');
    ok(r.config.monitor.schedules.length === 1, 'a schedule without days is dropped');
    ok(!st.monitor.active && /^Not monitoring · starts /.test(st.monitor.text), 'outside the schedule: not monitoring (' + st.monitor.text + ')');
    m0 = st.watchedSec; await sleep(1500);
    ok((await api('GET', '/state')).watchedSec === m0, 'nothing counts outside the schedule');
    set('frame', 'cartoon');
    r = await api('POST', '/teach', { token: token, label: 'kid', frames: 2 });
    await waitFor(async function () { return !(await api('GET', '/state')).detector.teaching; }, 10000, 'teach outside the schedule');
    ok((await api('GET', '/state')).watchedSec === m0, 'teaching still works outside the schedule, without counting');
    set('fg', 'youtube.leanback.v4');
    r = await api('POST', '/config', { token: token, patch: { monitor: { schedules: [{ days: [today], start: hm(nowMin - 30), end: hm(nowMin + 90) }] } } });
    st = await api('GET', '/state');
    ok(st.monitor.active && /^Monitoring until /.test(st.monitor.text), 'inside today\u2019s schedule: monitoring (' + st.monitor.text + ')');
    await waitFor(async function () { return (await api('GET', '/state')).watchedSec > 0; }, 5000, 'counting inside the schedule');
    ok(true, 'kids time counts inside the schedule');
    r = await api('POST', '/config', { token: token, patch: { monitor: { schedules: [{ days: [0, 1, 2, 3, 4, 5, 6], start: hm(nowMin - 60), end: hm(nowMin - 120) }] } } });
    ok((await api('GET', '/state')).monitor.active, 'an overnight schedule (end before start) runs past midnight');
    await api('POST', '/unlock', { token: token });
    await api('POST', '/config', { token: token, patch: { monitor: { scheduled: false } }, appRules: {} });
    await api('POST', '/config', { token: token, patch: { appRules: { 'youtube.leanback.v4': 'default' } } });
    set('fg', 'com.webos.app.home');

    console.log('Break timer');
    set('fg', 'youtube.leanback.v4'); await sleep(300);
    r = await api('POST', '/config', { token: token, patch: { unlockBy: 'wait', waitMin: 99 } });
    ok(r.config.unlockBy === 'wait' && r.config.waitMin === 10, 'break timer is limited to 1\u201310 minutes');
    await api('POST', '/config', { token: token, patch: { waitMin: 1, unlockBy: 'nonsense' } });
    ok((await api('GET', '/state')).config.unlockBy === 'wait', 'an unknown unlock mode is ignored');
    // 1 minute at time scale 300 = 200 ms
    await api('POST', '/config', { token: token, patch: { waitMin: 10 } });
    await api('POST', '/lock-now', { token: token });
    st = await api('GET', '/state');
    ok(st.locked && st.unlockBy === 'wait' && st.waitLeftMs > 0 && st.waitLeftMs <= 2000, 'screen break: locked with a countdown (' + st.waitLeftMs + ' ms at test speed)');
    await api('POST', '/config', { token: token, patch: { unlockBy: 'quiz' } });
    ok((await api('GET', '/state')).unlockBy === 'wait', 'changing the setting mid-break doesn\u2019t change the break on screen');
    await waitFor(async function () { return !(await api('GET', '/state')).locked; }, 6000, 'break timer unlock');
    st = await api('GET', '/state');
    ok(!st.locked && st.waitLeftMs === null && st.watchedSec === 0, 'the TV unlocks by itself when the break timer ends');
    await api('POST', '/config', { token: token, patch: { unlockBy: 'either', waitMin: 10 } });
    await api('POST', '/lock-now', { token: token });
    st = await api('GET', '/state');
    ok(st.locked && st.unlockBy === 'either' && st.waitLeftMs > 0, 'quiz or wait: locked with a countdown');
    r = await api('POST', '/quiz/passed', { correct: 3, asked: 3 });
    st = await api('GET', '/state');
    ok(!st.locked, 'quiz or wait: answering the quiz unlocks before the timer');
    await api('POST', '/lock-now', { token: token });
    await waitFor(async function () { return !(await api('GET', '/state')).locked; }, 6000, 'either timer unlock');
    ok(true, 'quiz or wait: the timer unlocks too');
    await api('POST', '/config', { token: token, patch: { unlockBy: 'quiz' } });
    await api('POST', '/lock-now', { token: token });
    st = await api('GET', '/state');
    ok(st.locked && st.unlockBy === 'quiz' && st.waitLeftMs === null, 'quiz only: no timer');
    await sleep(2500);
    ok((await api('GET', '/state')).locked, 'quiz only: stays locked until answered');
    await api('POST', '/unlock', { token: token });
    set('fg', 'com.webos.app.home');

    console.log('PIN brute-force protection');
    for (var i = 0; i < 5; i++) await api('POST', '/pin/verify', { pin: '0000' });
    r = await api('POST', '/pin/verify', { pin: '2468' });
    ok(!r.ok && r.lockedFor > 0, 'PIN locked for ' + r.lockedFor + 's after 5 wrong tries');

    console.log('\n' + passed + ' checks passed');
    daemon.kill(); process.exit(0);
  } catch (e) {
    console.error(e.message);
    if (daemon) daemon.kill();
    process.exit(1);
  }
})();
