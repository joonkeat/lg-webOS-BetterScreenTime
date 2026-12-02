'use strict';
/*
 * Better Screen time — background service for rooted LG webOS 6.
 * Started at boot by /var/lib/webosbrew/init.d/screentime (see scripts/install.sh).
 *
 * - Watches the foreground app (applicationManager) and the panel power state.
 * - Counts "kid watching" time: apps marked Kid always count, apps marked Auto are
 *   checked by sampling screen frames through a cartoon detector.
 * - When the interval is reached it pauses playback and brings the quiz app forward,
 *   and keeps it forward until the quiz is passed or a parent enters the PIN.
 * - Talks to the quiz app over HTTP on 127.0.0.1 only.
 * Node 12 compatible.
 */
var http = require('http');
var os = require('os');
var url = require('url');
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var luna = require('./luna');
var classifier = require('./classifier');
var png = require('./png');
var jpegDecode = null;
try { jpegDecode = require('./vendor/jpeg-decoder'); } catch (e) { /* optional */ }

var VERSION = '1.8.0';
var APP_ID = process.env.ST_APP_ID || 'com.betterscreentime.tv';
var PORT = parseInt(process.env.ST_PORT || '47800', 10);
var TICK_MS = parseInt(process.env.ST_TICK_MS || '5000', 10);
var DEFAULT_WEB_PORT = parseInt(process.env.ST_WEB_PORT || '8686', 10);
var CAPTURE_PATH = process.env.ST_CAPTURE_PATH || '/tmp/screentime_frame';
// Test hooks (not used on the TV): speed up time and sampling.
var TIME_SCALE = parseFloat(process.env.ST_TIME_SCALE || '1');
var SAMPLE_SEC_OVERRIDE = process.env.ST_SAMPLE_SEC ? parseFloat(process.env.ST_SAMPLE_SEC) : 0;
function sampleSec() { return SAMPLE_SEC_OVERRIDE || config.detect.sampleSec; }
// Fast snapshots for the first minute of a streaming app, and whenever its menus come back
// after (protected) video: that is when the profile can be seen.
var BURST_SEC = parseFloat(process.env.ST_BURST_SEC || '2');
var BURST_MS = parseInt(process.env.ST_BURST_MS || '60000', 10);

// ---------- logging ----------
// Recent log lines from the service and from the TV app, kept in memory for the
// phone/browser "Logs" page (and still printed to /tmp/screentime.log).
var LOGS = { service: [], app: [] };
var logSeq = 0;
function pushLog(src, level, msg, t) {
  var e = { seq: ++logSeq, t: t || Date.now(), src: src, level: level || 'info', msg: String(msg).slice(0, 2000) };
  var arr = LOGS[src];
  arr.push(e);
  if (arr.length > 800) arr.shift();
  return e;
}
process.on('uncaughtException', function (e) {
  try { log('CRASH: ' + (e && e.stack ? e.stack : e), 'error'); } catch (x) { /* ignore */ }
  process.exit(1);
});
function log(msg, level) {
  pushLog('service', level, msg);
  console.log(new Date().toISOString() + ' ' + (level && level !== 'info' ? level.toUpperCase() + ' ' : '') + msg);
}

// ---------- storage ----------
// Create a folder and its parents. Works on Node 8 (webOS 6 builds differ: some
// ship Node 8, which has no {recursive: true} and throws EEXIST for existing folders).
function mkdirp(dir) {
  try { if (fs.statSync(dir).isDirectory()) return; } catch (e) { /* missing */ }
  mkdirp(path.dirname(dir));
  try { fs.mkdirSync(dir); } catch (e) { if (e.code !== 'EEXIST') throw e; }
}
function pickDataDir() {
  var candidates = process.env.ST_DATA_DIR ? [process.env.ST_DATA_DIR] : ['/home/root/.screentime', '/media/developer/.screentime', '/var/lib/screentime'];
  var problems = [];
  for (var i = 0; i < candidates.length; i++) {
    try {
      mkdirp(candidates[i]);
      fs.accessSync(candidates[i], fs.constants.W_OK);
      var probe = path.join(candidates[i], '.write-test');
      fs.writeFileSync(probe, 'ok'); fs.unlinkSync(probe);
      return candidates[i];
    } catch (e) { problems.push(candidates[i] + ': ' + (e.code || e.message)); }
  }
  throw new Error('no writable data dir (' + problems.join('; ') + ')');
}
var DATA_DIR = pickDataDir();
var CONFIG_FILE = path.join(DATA_DIR, 'config.json');
var STATE_FILE = path.join(DATA_DIR, 'state.json');
var SAMPLES_FILE = path.join(DATA_DIR, 'samples.json');

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}
function writeJson(file, obj) {
  var tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj));
  fs.renameSync(tmp, file);
}

var SYSTEM_APPS = /^(com\.webos\.app\.(home|homeshell|launcher|discovery|notificationcenter|settings|inputcommon|tvhotkey|channelsetting|softwareupdate|voice|livemenu|accessibility|scheduler|membership|customersupport|care365|tips|connectionwizard|btspeakerapp|ism|miracast-overlay|volume)|com\.webos\.surfacemanager|com\.webos\.service\..*|com\.lge\.app\..*setting.*|org\.webosbrew\..*)$/;

var DEFAULT_RULES = {
  'youtube.leanback.v4': 'auto',
  'netflix': 'auto',
  'com.disney.disneyplus-prod': 'auto'
};

var KNOWN_NAMES = {
  'youtube.leanback.v4': 'YouTube',
  'netflix': 'Netflix',
  'com.disney.disneyplus-prod': 'Disney+',
  'amazon': 'Prime Video',
  'com.webos.app.livetv': 'Live TV',
  'com.webos.app.hdmi1': 'HDMI 1', 'com.webos.app.hdmi2': 'HDMI 2',
  'com.webos.app.hdmi3': 'HDMI 3', 'com.webos.app.hdmi4': 'HDMI 4',
  'com.webos.app.browser': 'Web Browser',
  'com.apple.appletv': 'Apple TV',
  'spotify-beehive': 'Spotify'
};

function defaultConfig() {
  return {
    setupDone: false,
    pinSalt: '',
    pinHash: '',
    profiles: [{ id: 'p1', name: 'Kid', age: 7, level: 0 }],
    activeProfile: 'p1',
    intervalMin: 30,
    questionCount: 3,
    loseStarOnWrong: false,
    // how a lock ends: 'quiz' (answer), 'either' (answer or wait), 'wait' (screen break only)
    unlockBy: 'quiz',
    waitMin: 3,
  // monitoring: on/off, and optionally only inside schedules (days + start/end, TV local time)
  monitor: { enabled: true, scheduled: false, schedules: [] },     // a wrong answer takes an earned star back (stops random guessing)
    subjects: { maths: true, english: true, science: true, general: true, logic: true },
    breakResetMin: 20,           // 0 = never reset on a break
    appRules: Object.assign({}, DEFAULT_RULES),
    otherApps: 'auto',          // rule for apps without an explicit rule: 'auto' | 'kid' | 'adult'
    detect: { sensitivity: 0, unsure: 'adult', sampleSec: 15, autoLearn: true },
    pinLength: 0,               // digits in the PIN, so PIN pads can check it as soon as it is complete
    web: { enabled: true, port: DEFAULT_WEB_PORT }   // phone/browser access on the home network
  };
}

function defaultState() {
  return {
    watchedSec: 0,
    locked: false,
    lockedAt: 0,
    lockedApp: null,
    pausedUntil: 0,
    lastKidAt: 0,
    history: [],               // recent question keys (no-repeat)
    stats: {},                 // per skill {asked, wrong}
    seenApps: {},              // appId -> lastSeen ms
    protectedApps: {},         // appId -> true once its video captured as protected (black)
    model: null,               // learned detector model
    log: []                    // recent events for the parent
  };
}

var config = Object.assign(defaultConfig(), readJson(CONFIG_FILE, {}));
config.detect = Object.assign(defaultConfig().detect, config.detect || {});
config.monitor = Object.assign(defaultConfig().monitor, config.monitor || {});
if (!Array.isArray(config.monitor.schedules)) config.monitor.schedules = [];
config.subjects = Object.assign(defaultConfig().subjects, config.subjects || {});
config.web = Object.assign(defaultConfig().web, config.web || {});
var state = Object.assign(defaultState(), readJson(STATE_FILE, {}));
var samples = readJson(SAMPLES_FILE, []);
if (!state.protectedApps) state.protectedApps = {};

// Taught snapshots come in two kinds. Video frames teach the cartoon model ("does it look
// like a cartoon"). Menu frames of protected apps (Netflix, Disney+ profile and browse
// screens) only teach profile recognition: a Kids browse screen and a grown-up one look
// alike to the cartoon model, and mixing them in would only confuse it.
var KNOWN_PROTECTED = /^(netflix|com\.disney\.|amazon|com\.amazon|primevideo|com\.apple\.appletv|hbo|max|com\.hbo)/i;
var NEVER_PROTECTED = /youtube/i; // its video captures normally; a long black scene shouldn't change that
function isProtectedApp(appId) { return !!appId && (!!state.protectedApps[appId] || KNOWN_PROTECTED.test(appId)); }
function isMenuSample(x) { return x.source ? x.source === 'menu' : isProtectedApp(x.app); }
var CAP_VIDEO = 200, CAP_MENU = 200, CAP_AUTO = 100;
// Keep the newest of each kind within its cap (about 2.5 KB per snapshot, ~1.3 MB at most).
function trimSamples() {
  var nV = 0, nM = 0, nA = 0, keep = [];
  for (var i = samples.length - 1; i >= 0; i--) {
    var x = samples[i];
    if (x.auto) { if (nA++ < CAP_AUTO) keep.push(x); }
    else if (isMenuSample(x)) { if (nM++ < CAP_MENU) keep.push(x); }
    else if (nV++ < CAP_VIDEO) keep.push(x);
  }
  samples = keep.reverse();
}
function addSample(x) { samples.push(x); trimSamples(); }

var saveTimer = null;
function saveState(now) {
  if (now) { clearTimeout(saveTimer); saveTimer = null; writeJson(STATE_FILE, state); return; }
  if (saveTimer) return;
  saveTimer = setTimeout(function () { saveTimer = null; writeJson(STATE_FILE, state); }, 15000);
}
var configVersion = 0;
function saveConfig() { configVersion++; writeJson(CONFIG_FILE, config); }

function event(msg) {
  state.log.unshift({ t: Date.now(), msg: msg });
  if (state.log.length > 60) state.log.length = 60;
  log(msg);
}

// ---------- runtime ----------
var rt = {
  fgApp: null,
  power: 'Active',
  lastTick: Date.now(),
  smoother: new classifier.Smoother(6),
  detectApp: null,
  lastSampleAt: 0,
  lastFeatures: null,
  lastLogit: null,
  sampling: false,
  captureVariant: null,
  captureError: null,
  lastRelaunchAt: 0,
  teach: null,               // {label, remaining, nextAt}
  pinFails: 0,
  pinLockUntil: 0,
  tokens: {},                // token -> expiry
  lastFrame: null,           // {img, t, app} last captured frame, downscaled, kept in memory
  relaunchTries: 0,
  detectSeenAt: 0,
  sessionProtected: false,   // this app's video has been black (protected) this session
  protectedRun: 0,
  teachNote: null,
  burstUntil: 0,
  recentMenu: [],            // unprotected frames of the current session: {t, app, f, thumb}
  autoPending: [],           // confident frames waiting to be self-learned
  autoTaken: 0,
  sessionCorrected: false,
  sessionOverride: null,     // true/false: a parent (or the "who's watching" answer) decided
  lastBasis: null,           // 'profile' | 'look' for the last usable frame
  lastMatch: null,
  asking: null,              // {app, t}: the TV is asking "who's watching?"
  askedThisSession: false
};

function appName(id) { return KNOWN_NAMES[id] || id; }

function ruleFor(appId) {
  if (!appId) return 'ignore';
  if (appId === APP_ID) return 'ignore';
  if (config.appRules[appId]) return config.appRules[appId];
  if (SYSTEM_APPS.test(appId)) return 'ignore';
  if (/kids/i.test(appId)) return 'kid';
  return config.otherApps || 'auto';
}

function intervalSec() { return Math.max(1, config.intervalMin) * 60; }

// ---------- frame capture + detection ----------
var CAPTURE_VARIANTS = [
  { method: 'DISPLAY', format: 'PNG', ext: '.png' },
  { method: 'DISPLAY', format: 'JPEG', ext: '.jpg' },
  { method: 'SCREEN', format: 'PNG', ext: '.png' },
  { method: 'SCREEN', format: 'JPEG', ext: '.jpg' }
];

function decodeFile(file) {
  var buf = fs.readFileSync(file);
  if (buf[0] === 0x89 && buf[1] === 0x50) return png.decode(buf);
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    if (!jpegDecode) throw new Error('JPEG decoder missing');
    return jpegDecode(buf, { useTArray: true, formatAsRGBA: true });
  }
  throw new Error('unknown image format');
}

function captureOnce(variant) {
  var file = CAPTURE_PATH + variant.ext;
  try { fs.unlinkSync(file); } catch (e) { /* ignore */ }
  return luna.call('luna://com.webos.service.capture/executeOneShot', {
    path: file, method: variant.method, format: variant.format, width: 320, height: 180
  }, 6000).then(function (res) {
    if (!res || res.returnValue === false) throw new Error((res && (res.errorText || res.errorCode)) || 'capture failed');
    return decodeFile(file);
  });
}

function capture() {
  if (rt.captureVariant) return captureOnce(rt.captureVariant);
  // Find a capture variant that works on this firmware.
  var i = 0;
  function next(lastErr) {
    if (i >= CAPTURE_VARIANTS.length) return Promise.reject(lastErr || new Error('no capture method works'));
    var v = CAPTURE_VARIANTS[i++];
    return captureOnce(v).then(function (img) {
      rt.captureVariant = v;
      log('capture works with ' + v.method + '/' + v.format);
      return img;
    }, next);
  }
  return next();
}

function currentModel() { return state.model || classifier.DEFAULT_MODEL; }

function sampleFrame(appId) {
  if (rt.sampling) return;
  rt.sampling = true;
  rt.lastSampleAt = Date.now();
  capture().then(function (img) {
    rt.captureError = null;
    var f = classifier.extract(img);
    rt.lastFeatures = f;
    keepFrame(img, appId);
    if (rt.fgApp !== appId) return; // app changed meanwhile
    if (ruleFor(appId) === 'auto' || (rt.teach && rt.teach.app === appId)) ensureSession(appId); // this frame belongs to this app's session
    if (f.unknown) {
      // Protected video (Netflix, Disney+...) captures as black. Don't let it wipe out
      // what was decided from the app's own menus (profile picker, browse rows), which
      // are not protected: keep that decision while the video plays.
      rt.lastLogit = null;
      rt.protectedRun++;
      if (rt.protectedRun >= 3 && !state.protectedApps[appId] && !NEVER_PROTECTED.test(appId)) { state.protectedApps[appId] = true; saveState(); log(appName(appId) + ': video is protected, its taught menus will only be used for profiles'); }
      if (rt.detectApp === appId) rt.sessionProtected = true;
    } else {
      if (rt.protectedRun > 0) { rt.burstUntil = Date.now() + BURST_MS; log('menus back after protected video: fast snapshots'); }
      rt.protectedRun = 0;
      var th = classifier.thumb(img);
      rt.recentMenu.push({ t: Date.now(), app: appId, f: f, thumb: th });
      rt.recentMenu = rt.recentMenu.filter(function (m) { return Date.now() - m.t < 3 * 60000; }).slice(-24);
      // Recognise the profile from this app's taught screens first; fall back to "does it look like a cartoon".
      var m = classifier.profileMatch(samples.filter(function (x) { return x.app === appId; }), th);
      rt.lastMatch = m;
      var z;
      if (m.z !== null) { z = m.z; rt.lastBasis = 'profile'; }
      else { z = classifier.logit(currentModel(), f) + (config.detect.sensitivity || 0) * 0.75; rt.lastBasis = 'look'; }
      rt.lastLogit = z;
      var before = rt.smoother.state;
      rt.smoother.push(z);
      if (rt.smoother.state !== before) {
        log('detector: ' + appName(appId) + ' is now ' + (rt.smoother.state ? 'KIDS (counting)' : 'GROWN-UP (not counting)') +
          ' \u2014 average of last ' + rt.smoother.values.length + ' snapshots ' + (rt.smoother.avg || 0).toFixed(2) + ', latest ' + z.toFixed(2) + ' (' + rt.lastBasis + ')');
      }
      considerAuto(appId, f, th, m, z);
      f = Object.assign({}, f, { thumb: th });
    }
    if (rt.teach && f.unknown) {
      rt.teach.black = (rt.teach.black || 0) + 1;
      if (rt.teach.black >= 2) {
        // Protected playback: learn from the menu frames seen just before it instead.
        var nm = appName(appId);
        var n = learnFromRecentMenus(appId, rt.teach.label);
        rt.teachNote = n
          ? { t: Date.now(), app: nm, kind: 'learned', msg: 'Learned from ' + n + ' snapshot' + (n === 1 ? '' : 's') + ' of ' + nm + '\u2019s menus taken before the video started. This session is set to ' + (rt.teach.label === 'kid' ? 'kids.' : 'grown-up.') }
          : { t: Date.now(), app: nm, kind: 'set', msg: 'Set to ' + (rt.teach.label === 'kid' ? 'kids' : 'grown-up') + ' for this session. ' + nm + '\u2019s video is protected, so to learn the profile, press this while its menus (browse screen) are on the TV.' };
        event('Teaching on protected video (' + nm + '): ' + (n ? 'learned from ' + n + ' menu snapshots' : 'no menu snapshots, session set only'));
        rt.teach = null;
      }
    }
    if (rt.teach && rt.teach.remaining > 0 && !f.unknown && rt.teach.app === appId) {
      rt.teachNote = null;
      if (rt.teach.app === appId && rt.detectApp === appId) rt.sessionOverride = rt.teach.label === 'kid';
      var th2 = f.thumb; var f2 = Object.assign({}, f); delete f2.thumb;
      addSample({ t: Date.now(), app: appId, label: rt.teach.label, features: f2, thumb: th2, source: isProtectedApp(appId) ? 'menu' : 'video' });
      writeJson(SAMPLES_FILE, samples);
      rt.teach.remaining--;
      if (rt.teach.remaining <= 0) {
        event('Teaching finished (' + rt.teach.label + ')');
        rt.teach = null;
        retrain();
      }
    }
  }).catch(function (e) {
    if (rt.captureError !== e.message) log('capture failed: ' + e.message, 'warn');
    rt.captureError = e.message;
  }).then(function () { rt.sampling = false; });
}

// Keep a small copy of the last frame for the phone page (nearest-neighbour to <= 320 px wide).
function keepFrame(img, appId) {
  var scale = Math.max(1, Math.ceil(img.width / 320));
  var w = Math.floor(img.width / scale), h = Math.floor(img.height / scale);
  var out = new Uint8Array(w * h * 4);
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      var si = ((y * scale) * img.width + x * scale) * 4, di = (y * w + x) * 4;
      out[di] = img.data[si]; out[di + 1] = img.data[si + 1]; out[di + 2] = img.data[si + 2]; out[di + 3] = 255;
    }
  }
  rt.lastFrame = { img: { width: w, height: h, data: out }, t: Date.now(), app: appId, png: null };
}

// Label the menu frames seen in this session (before protected video started).
function learnFromRecentMenus(appId, label) {
  var recent = rt.recentMenu.filter(function (m) { return m.app === appId && Date.now() - m.t < 3 * 60000; }).slice(-12);
  recent.forEach(function (m) { samples.push({ t: m.t, app: appId, label: label, features: m.f, thumb: m.thumb, source: 'menu' }); });
  trimSamples();
  if (recent.length) { writeJson(SAMPLES_FILE, samples); retrain(); }
  if (rt.detectApp === appId) rt.sessionOverride = label === 'kid';
  rt.recentMenu = rt.recentMenu.filter(function (m) { return m.app !== appId; }); // don't label the same frames twice
  return recent.length;
}

// A decision belongs to one session in one app (see kidWatching).
function ensureSession(appId) {
  var now = Date.now();
  if (rt.detectApp !== appId || now - rt.detectSeenAt > 5 * 60000) newSession(appId);
  rt.detectSeenAt = now;
}

// Self-learning: when the detector is very sure and nobody corrects it, keep a few of the
// session's frames as extra examples. Held back for AUTO_HOLD_MS so a grown-up has time to
// correct; a correction throws them away. Never on its own guesses that were unsure.
var AUTO_HOLD_MS = parseInt(process.env.ST_AUTO_HOLD_MS || '', 10) || 10 * 60000;
var AUTO_GAP_MS = parseInt(process.env.ST_AUTO_GAP_MS || '', 10) || 20000;
var AUTO_PER_SESSION = 4;
function considerAuto(appId, f, th, m, z) {
  if (!config.detect.autoLearn || rt.teach || rt.sessionOverride !== null || rt.sessionCorrected) return;
  if (ruleFor(appId) !== 'auto' || rt.detectApp !== appId || rt.smoother.state === null) return;
  if (rt.autoPending.length + rt.autoTaken >= AUTO_PER_SESSION) return;
  var label = rt.smoother.state ? 'kid' : 'adult';
  var sure;
  if (m && m.z !== null) sure = Math.abs(m.z) >= 1.4 && m.nearest !== null && m.nearest <= 30;   // clearly one profile (ratio >= 2)
  else sure = !isProtectedApp(appId) && Math.abs(z) >= 2.5 && Math.abs(rt.smoother.avg || 0) >= 2; // clear cartoon / live action
  if (!sure || (z > 0) !== rt.smoother.state) return;
  var last = rt.autoPending[rt.autoPending.length - 1];
  if (last && Date.now() - last.t < AUTO_GAP_MS) return;
  if (last && classifier.thumbDist(last.thumb, th) < 6) return; // same screen again
  rt.autoPending.push({ t: Date.now(), app: appId, label: label, features: f, thumb: th, source: isProtectedApp(appId) ? 'menu' : 'video', auto: true });
}
function commitAuto(all) {
  if (!rt.autoPending.length) return 0;
  var now = Date.now(), done = [], wait = [];
  rt.autoPending.forEach(function (x) { (now - x.t >= AUTO_HOLD_MS || (all && now - x.t >= 2 * 60000) ? done : wait).push(x); });
  rt.autoPending = all ? [] : wait;
  if (!done.length) return 0;
  done.forEach(function (x) { samples.push(x); });
  rt.autoTaken += done.length;
  trimSamples(); writeJson(SAMPLES_FILE, samples);
  event('Self-learned ' + done.length + ' snapshot' + (done.length === 1 ? '' : 's') + ' of ' + appName(done[0].app) + ' as ' + (done[0].label === 'kid' ? 'kids' : 'grown-up') + ' (nobody corrected it)');
  retrain();
  return done.length;
}
// A grown-up corrected this session: drop what it was about to learn, and any self-learned
// snapshots of this app from the last half hour that disagree.
function discardAuto(appId, label) {
  rt.autoPending = []; rt.sessionCorrected = true;
  var before = samples.length, since = Date.now() - 30 * 60000;
  samples = samples.filter(function (x) { return !(x.auto && x.app === appId && x.t >= since && x.label !== label); });
  if (samples.length !== before) { writeJson(SAMPLES_FILE, samples); event('Dropped ' + (before - samples.length) + ' self-learned snapshots of ' + appName(appId) + ' after a correction'); retrain(); }
}

function newSession(appId) {
  commitAuto(true);
  rt.autoTaken = 0; rt.sessionCorrected = false;
  if (rt.detectApp) log('detector: new session for ' + appName(appId));
  rt.detectApp = appId; rt.smoother.reset(); rt.sessionProtected = false; rt.protectedRun = 0;
  rt.sessionOverride = null; rt.askedThisSession = false; rt.lastBasis = null;
  rt.burstUntil = Date.now() + BURST_MS;
}

// "Who's watching?" on the TV, when protected video plays and nothing could be seen.
function startAsk(appId) {
  rt.asking = { app: appId, t: Date.now() };
  rt.askedThisSession = true;
  event('Asking who is watching ' + appName(appId));
  rt.relaunchTries = 0;
  rt.lastRelaunchAt = Date.now();
  pauseMedia().then(showQuiz);
}

function retrain() {
  var r = classifier.train(samples.filter(function (x) { return !isMenuSample(x); }));
  if (!r.ok && state.model) { state.model = null; saveState(true); event('Cartoon model back to built-in rules (needs 5+ video snapshots of each)'); }
  if (r.ok) {
    state.model = r.model;
    event('Detector trained on ' + r.nKid + ' kid + ' + r.nAdult + ' grown-up frames (' + Math.round(r.accuracy * 100) + '% fit)');
    saveState(true);
  }
  return r;
}

// Is a kid watching right now? true / false
// ---------- monitoring schedule ----------
// The TV's clock: webOS keeps the time zone in its settings service, and Node's own idea of
// local time is often UTC there. Ask the system for the offset now and then.
var tz = { offsetMin: -new Date().getTimezoneOffset(), source: 'node', name: '', checkedAt: 0 };
function refreshClock() {
  tz.checkedAt = Date.now();
  return luna.call('luna://com.palm.systemservice/time/getSystemTime', {}).then(function (r) {
    if (!r || r.returnValue === false) return;
    var off = null;
    if (r.offset && typeof r.offset.value === 'number') off = r.offset.value;
    else if (r.localtime && typeof r.utc === 'number') {
      var lt = r.localtime, asUtc = Date.UTC(lt.year, lt.month - 1, lt.day, lt.hour, lt.minute, lt.second);
      off = Math.round((asUtc / 1000 - r.utc) / 60 / 15) * 15;
    }
    if (off === null || Math.abs(off) > 14 * 60) return;
    if (off !== tz.offsetMin || tz.source !== 'tv') log('clock: TV time zone ' + (r.timezone || '') + ' UTC' + (off >= 0 ? '+' : '-') + pad2(Math.floor(Math.abs(off) / 60)) + ':' + pad2(Math.abs(off) % 60));
    tz.offsetMin = off; tz.source = 'tv'; tz.name = r.timezone || '';
  }).catch(function () {});
}
function pad2(n) { return (n < 10 ? '0' : '') + n; }
// Local day of week (0 = Sunday) and minute of day, from the TV's offset.
function localParts(t) {
  var d = new Date(t + tz.offsetMin * 60000);
  return { day: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
function parseHm(s) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); if (!m) return null; var v = (+m[1]) * 60 + (+m[2]); return +m[1] < 24 && +m[2] < 60 ? v : null; }
function fmtHm(v) { return pad2(Math.floor(v / 60) % 24) + ':' + pad2(v % 60); }
var DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// A schedule's days are the days it starts on. End before start runs past midnight into the
// next day; end equal to start means the whole day.
function inSchedule(sc, p) {
  var a = parseHm(sc.start), b = parseHm(sc.end);
  if (a === null || b === null) return false;
  var today = sc.days.indexOf(p.day) >= 0, yesterday = sc.days.indexOf((p.day + 6) % 7) >= 0;
  if (a === b) return today;
  if (a < b) return today && p.min >= a && p.min < b;
  return (today && p.min >= a) || (yesterday && p.min < b);
}
function monitorActiveAt(t) {
  var m = config.monitor;
  if (!m.enabled) return false;
  if (!m.scheduled || !m.schedules.length) return true;
  var p = localParts(t);
  return m.schedules.some(function (sc) { return inSchedule(sc, p); });
}
var monCache = { min: -1, active: true, next: null };
function monitorStatus() {
  var now = Date.now(), minute = Math.floor(now / 60000);
  if (monCache.min === minute && monCache.ver === configVersion) return monCache;
  var active = monitorActiveAt(now), next = null, m = config.monitor;
  if (m.enabled && m.scheduled && m.schedules.length) {
    for (var i = 1; i <= 8 * 1440; i++) {
      var t = (minute + i) * 60000;
      if (monitorActiveAt(t) !== active) { var p = localParts(t); next = { t: t, day: p.day, time: fmtHm(p.min), daysAway: Math.floor((t + tz.offsetMin * 60000) / 86400000) - Math.floor((now + tz.offsetMin * 60000) / 86400000) }; break; }
    }
  }
  monCache = { min: minute, ver: configVersion, active: active, next: next };
  return monCache;
}
function monitorPublic() {
  var st = monitorStatus(), m = config.monitor, p = localParts(Date.now()), text;
  if (!m.enabled) text = 'Monitoring is off';
  else if (!m.scheduled || !m.schedules.length) text = 'Monitoring all the time';
  else if (!st.next) text = st.active ? 'Monitoring all the time' : 'Outside the schedule';
  else {
    var when = st.next.daysAway === 0 ? st.next.time : st.next.daysAway === 1 ? 'tomorrow ' + st.next.time : DAY_SHORT[st.next.day] + ' ' + st.next.time;
    text = st.active ? 'Monitoring until ' + when : 'Not monitoring · starts ' + when;
  }
  return { enabled: m.enabled, scheduled: m.scheduled, active: st.active, text: text, next: st.next,
    now: DAY_SHORT[p.day] + ' ' + fmtHm(p.min), tzSource: tz.source, tzName: tz.name, offsetMin: tz.offsetMin };
}

function kidWatching(appId) {
  var rule = ruleFor(appId);
  if (rule === 'kid') return true;
  if (rule === 'adult' || rule === 'ignore') return false;
  // auto: a decision belongs to one "session" in one app. It survives the quiz, Home and
  // short trips elsewhere, but not a different app or being away for more than 5 minutes
  // (someone else may be watching by then).
  var now = Date.now();
  ensureSession(appId);
  if (rt.sessionOverride !== null) return rt.sessionOverride;
  if (rt.smoother.state === null) {
    if (config.detect.unsure === 'ask') {
      if (rt.protectedRun >= 2 && !rt.askedThisSession && !state.locked && !rt.asking) startAsk(appId);
      return false;
    }
    return config.detect.unsure === 'kid';
  }
  return rt.smoother.state;
}

// ---------- media control ----------
var pausedPipelines = [];
function pauseMedia() {
  pausedPipelines = [];
  return luna.call('luna://com.webos.media/getActivePipelines', {}).then(function (res) {
    var list = Array.isArray(res) ? res : (res.pipelines || res.result || []);
    if (!Array.isArray(list)) list = [];
    var calls = list.filter(function (p) { return p && p.id && p.appId !== APP_ID; })
      .map(function (p) {
        pausedPipelines.push(p.id);
        return luna.call('luna://com.webos.media/pause', { mediaId: p.id });
      });
    return Promise.all(calls);
  }).catch(function () { /* best effort */ });
}
function resumeMedia() {
  var ids = pausedPipelines; pausedPipelines = [];
  return Promise.all(ids.map(function (id) { return luna.call('luna://com.webos.media/play', { mediaId: id }); })).catch(function () {});
}

function launch(appId, params) {
  return luna.call('luna://com.webos.applicationManager/launch', { id: appId, params: params || {} }).then(function (r) {
    var failed = r && r.returnValue === false;
    log('launch ' + appId + (failed ? ' FAILED: ' + (r.errorText || r.errorCode || 'unknown') : ' ok'), failed ? 'warn' : 'info');
    return r;
  });
}

// Bring the quiz forward. If repeated launches don't make it the foreground app
// (e.g. the web app is stuck in the background), close it and start it fresh.
function showQuiz() {
  rt.relaunchTries++;
  if (rt.relaunchTries > 3) {
    rt.relaunchTries = 0;
    log('quiz did not come to the front after 3 launches, restarting the app', 'warn');
    return luna.call('luna://com.webos.applicationManager/closeByAppId', { id: APP_ID }).then(function (r) {
      log('closeByAppId ' + (r && r.returnValue === false ? 'FAILED: ' + (r.errorText || '') : 'ok'));
      return new Promise(function (res) { setTimeout(res, 1200); });
    }).then(function () { return launch(APP_ID, { mode: 'quiz' }); });
  }
  return launch(APP_ID, { mode: 'quiz' });
}

// ---------- lock / unlock ----------
function lock(reason) {
  if (state.locked) return;
  state.locked = true;
  state.lockedAt = Date.now();
  state.lockedApp = rt.fgApp && rt.fgApp !== APP_ID ? rt.fgApp : state.lockedApp;
  // The way out is fixed when the lock starts, so changing the setting mid-break changes nothing.
  state.unlockBy = config.unlockBy || 'quiz';
  state.waitEndsAt = state.unlockBy === 'quiz' ? 0 : Date.now() + Math.round((config.waitMin || 3) * 60000 / TIME_SCALE);
  event('Locked (' + reason + ') during ' + appName(state.lockedApp) + (state.waitEndsAt ? ' \u00b7 ' + (state.unlockBy === 'wait' ? 'screen break' : 'quiz or wait') + ' ' + config.waitMin + ' min' : ''));
  saveState(true);
  rt.relaunchTries = 0;
  pauseMedia().then(showQuiz);
  rt.lastRelaunchAt = Date.now();
}

// Monitoring was switched off by a grown-up: let go of the quiz or the question.
// (When a schedule simply ends, a quiz that's already up still has to be answered.)
function stopHolding(why) {
  if (state.locked && !config.monitor.enabled) unlock(why);
  if (rt.asking) { var app = rt.asking.app; rt.asking = null; event('Stopped asking who\u2019s watching (' + why + ')'); launch(app).then(function () { setTimeout(resumeMedia, 1500); }); }
}

function unlock(how) {
  if (!state.locked) return;
  var back = state.lockedApp;
  state.locked = false;
  state.waitEndsAt = 0;
  state.watchedSec = 0;
  state.lastKidAt = Date.now();
  event('Unlocked by ' + how);
  saveState(true);
  // keep the detector's decision: the same show is coming back
  if (back) {
    launch(back).then(function () { setTimeout(resumeMedia, 1500); });
  }
}

// ---------- main tick ----------
function tick() {
  var now = Date.now();
  if (rt.autoPending.length) commitAuto(false);
  var dt = Math.min(30, (now - rt.lastTick) / 1000) * TIME_SCALE;
  rt.lastTick = now;

  var screenOn = !rt.power || /^Active$/i.test(rt.power);

  if (rt.asking && !monitorStatus().active) stopHolding('the schedule ended');
  if (state.locked && state.waitEndsAt && now >= state.waitEndsAt) {
    event('Break timer finished' + (state.unlockBy === 'either' ? ' before the quiz was done' : ''));
    unlock('break timer');
  }
  if (state.locked || rt.asking) {
    // Keep the quiz (or the "who's watching" question) in front.
    if (rt.fgApp === APP_ID) rt.relaunchTries = 0;
    var holdApp = state.locked ? state.lockedApp : rt.asking.app;
    if (holdApp && holdApp === rt.detectApp) rt.detectSeenAt = now;
    if (screenOn && rt.fgApp && rt.fgApp !== APP_ID && now - rt.lastRelaunchAt > 2500) {
      rt.lastRelaunchAt = now;
      // If the child jumped to another content app, return there after the quiz.
      if (state.locked && ruleFor(rt.fgApp) !== 'ignore') state.lockedApp = rt.fgApp;
      log((state.locked ? 'locked' : 'asking') + ' but ' + rt.fgApp + ' is in front, showing the app again');
      pauseMedia().then(showQuiz);
    }
    return;
  }
  if (!screenOn || !rt.fgApp) return;
  if (now - tz.checkedAt > 10 * 60000) refreshClock();

  // Monitoring off, or outside the schedule: nothing is checked or counted.
  var mon = monitorStatus().active;
  if (mon !== rt.monitorActive) {
    if (rt.monitorActive !== undefined) {
      event(mon ? 'Monitoring started' + (config.monitor.scheduled ? ' (schedule)' : '') : (config.monitor.enabled ? 'Monitoring paused until the next schedule' : 'Monitoring turned off'));
      if (mon) state.watchedSec = 0; // a fresh interval when monitoring starts
    }
    rt.monitorActive = mon;
  }
  // A grown-up teaching the detector still gets snapshots outside the schedule.
  if (!mon && !rt.teach) { saveState(false); return; }

  var fg = rt.fgApp;
  if (fg !== APP_ID && fg) {
    state.seenApps[fg] = now;
  }

  var rule = ruleFor(fg);
  // Teaching mode samples any non-system app regardless of rule.
  var wantSample = mon ? (rule === 'auto' || (rt.teach && rule !== 'ignore')) : rule !== 'ignore';
  var every = rt.teach ? Math.min(6, sampleSec()) : (now < rt.burstUntil && rule === 'auto' ? Math.min(BURST_SEC, sampleSec()) : sampleSec());
  if (wantSample && now - rt.lastSampleAt >= every * 1000) {
    sampleFrame(fg);
  }

  if (!mon) { saveState(false); return; }
  if (state.pausedUntil > now) return;
  if (rt.teach) return; // a parent is teaching the detector: don't count or lock meanwhile

  if (kidWatching(fg)) {
    state.watchedSec += dt;
    state.lastKidAt = now;
    if (state.watchedSec >= intervalSec()) lock('time limit');
  } else if (config.breakResetMin > 0 && state.watchedSec > 0 && now - state.lastKidAt > config.breakResetMin * 60000) {
    state.watchedSec = 0;
    event('Timer reset after a break');
  }
  saveState(false);
}

// ---------- PIN ----------
var TOKEN_TTL = 60 * 60000; // sessions last an hour after the last use
// PINs are never stored. We keep a random salt and PBKDF2-SHA256(salt, PIN). A short PIN
// can still be brute-forced by someone who can read config.json (that needs root), so the
// iteration count is about making that slower, not impossible; the real protection on the
// TV is the 5-tries lockout. Older installs used salted SHA-256: those PINs still work and
// are moved to PBKDF2 the first time they're entered.
var PIN_ITER = 20000; // ~50-100 ms on a webOS 6 TV
function hashPin(pin, salt, algo, iter) {
  if (algo === 'pbkdf2-sha256') return crypto.pbkdf2Sync(String(pin), salt, iter || PIN_ITER, 32, 'sha256').toString('hex');
  return crypto.createHash('sha256').update(salt + ':' + pin).digest('hex'); // pre-1.8
}
function sameHex(a, b) {
  var x = Buffer.from(String(a), 'hex'), y = Buffer.from(String(b), 'hex');
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}
function setPin(pin) {
  config.pinSalt = crypto.randomBytes(16).toString('hex');
  config.pinAlgo = 'pbkdf2-sha256';
  config.pinIter = PIN_ITER;
  config.pinHash = hashPin(pin, config.pinSalt, config.pinAlgo, config.pinIter);
  config.pinLength = pin.length;
  saveConfig();
}
function checkPin(pin) {
  var now = Date.now();
  if (rt.pinLockUntil > now) return { ok: false, lockedFor: Math.ceil((rt.pinLockUntil - now) / 1000) };
  if (config.pinHash && sameHex(hashPin(String(pin || ''), config.pinSalt, config.pinAlgo, config.pinIter), config.pinHash)) {
    rt.pinFails = 0;
    if (config.pinAlgo !== 'pbkdf2-sha256') { setPin(String(pin)); log('PIN storage upgraded to PBKDF2'); }
    if (config.pinLength !== String(pin).length) { config.pinLength = String(pin).length; saveConfig(); }
    var token = crypto.randomBytes(12).toString('hex');
    rt.tokens[token] = now + TOKEN_TTL;
    return { ok: true, token: token };
  }
  rt.pinFails++;
  if (rt.pinFails >= 5) { rt.pinFails = 0; rt.pinLockUntil = now + 5 * 60000; event('Too many wrong PINs, PIN locked for 5 min'); }
  return { ok: false, lockedFor: rt.pinLockUntil > now ? Math.ceil((rt.pinLockUntil - now) / 1000) : 0 };
}
function tokenOk(t) {
  var exp = rt.tokens[t];
  if (!exp) return false;
  if (exp < Date.now()) { delete rt.tokens[t]; return false; }
  rt.tokens[t] = Date.now() + TOKEN_TTL;
  return true;
}

// ---------- config validation ----------
function applyConfigPatch(p) {
  if (p.profiles && Array.isArray(p.profiles) && p.profiles.length) {
    config.profiles = p.profiles.slice(0, 8).map(function (pr, i) {
      return {
        id: String(pr.id || ('p' + (i + 1))),
        name: String(pr.name || 'Kid').slice(0, 24),
        age: clampInt(pr.age, 3, 14, 7),
        level: clampInt(pr.level, -1, 1, 0)
      };
    });
    if (!config.profiles.some(function (x) { return x.id === config.activeProfile; })) config.activeProfile = config.profiles[0].id;
  }
  if (p.activeProfile && config.profiles.some(function (x) { return x.id === p.activeProfile; })) config.activeProfile = p.activeProfile;
  if (p.intervalMin !== undefined) config.intervalMin = [15, 30, 45, 60].indexOf(+p.intervalMin) >= 0 ? +p.intervalMin : config.intervalMin;
  if (p.questionCount !== undefined) config.questionCount = clampInt(p.questionCount, 1, 10, 3);
  if (p.loseStarOnWrong !== undefined) config.loseStarOnWrong = !!p.loseStarOnWrong;
  if (['quiz', 'either', 'wait'].indexOf(p.unlockBy) >= 0) config.unlockBy = p.unlockBy;
  if (p.waitMin !== undefined) config.waitMin = clampInt(p.waitMin, 1, 10, 3);
  if (p.subjects) Object.keys(config.subjects).forEach(function (k) { if (k in p.subjects) config.subjects[k] = !!p.subjects[k]; });
  if (!Object.keys(config.subjects).some(function (k) { return config.subjects[k]; })) config.subjects.maths = true;
  if (p.breakResetMin !== undefined) config.breakResetMin = [0, 10, 20, 30, 60].indexOf(+p.breakResetMin) >= 0 ? +p.breakResetMin : config.breakResetMin;
  if (p.appRules) Object.keys(p.appRules).forEach(function (id) {
    var r = p.appRules[id];
    if (r === null || r === 'default') delete config.appRules[id];
    else if (['kid', 'adult', 'auto'].indexOf(r) >= 0) config.appRules[id] = r;
  });
  if (p.otherApps && ['kid', 'adult', 'auto'].indexOf(p.otherApps) >= 0) config.otherApps = p.otherApps;
  if (p.monitor) {
    var m = config.monitor;
    if (p.monitor.enabled !== undefined) m.enabled = !!p.monitor.enabled;
    if (p.monitor.scheduled !== undefined) m.scheduled = !!p.monitor.scheduled;
    if (Array.isArray(p.monitor.schedules)) {
      m.schedules = p.monitor.schedules.slice(0, 6).map(function (sc, i) {
        var days = (Array.isArray(sc.days) ? sc.days : []).map(Number).filter(function (d, j, arr) { return d >= 0 && d <= 6 && arr.indexOf(d) === j; }).sort();
        return { id: String(sc.id || ('s' + Date.now().toString(36) + i)).slice(0, 24), days: days, start: parseHm(sc.start) === null ? '09:00' : fmtHm(parseHm(sc.start)), end: parseHm(sc.end) === null ? '21:00' : fmtHm(parseHm(sc.end)) };
      }).filter(function (sc) { return sc.days.length; });
    }
    configVersion++;
    if (!monitorActiveAt(Date.now())) stopHolding(m.enabled ? 'the schedule' : 'monitoring turned off');
  }
  if (p.detect) {
    if (p.detect.sensitivity !== undefined) config.detect.sensitivity = clampInt(p.detect.sensitivity, -3, 3, 0);
    if (['kid', 'adult', 'ask'].indexOf(p.detect.unsure) >= 0) config.detect.unsure = p.detect.unsure;
    if (p.detect.autoLearn !== undefined) { config.detect.autoLearn = !!p.detect.autoLearn; if (!config.detect.autoLearn) rt.autoPending = []; }
  }
  saveConfig();
}
function clampInt(v, lo, hi, dflt) {
  v = parseInt(v, 10);
  if (isNaN(v)) return dflt;
  return Math.max(lo, Math.min(hi, v));
}

function publicConfig() {
  var c = JSON.parse(JSON.stringify(config));
  delete c.pinHash; delete c.pinSalt; delete c.pinAlgo; delete c.pinIter;
  c.hasPin = !!config.pinHash;
  c.pinLength = config.pinLength || 4;
  return c;
}

function profileCounts() {
  var out = {};
  samples.forEach(function (x) {
    if (!x.thumb || !x.app || !isMenuSample(x)) return;
    var k = appName(x.app);
    out[k] = out[k] || { kid: 0, adult: 0, auto: 0, id: x.app };
    out[k][x.label === 'kid' ? 'kid' : 'adult']++;
    if (x.auto) out[k].auto++;
  });
  return out;
}

function publicState(opts) {
  opts = opts || {};
  var now = Date.now();
  var apps = {};
  Object.keys(state.seenApps).forEach(function (id) { apps[id] = true; });
  Object.keys(config.appRules).forEach(function (id) { apps[id] = true; });
  var appList = Object.keys(apps).filter(function (id) { return id !== APP_ID && !SYSTEM_APPS.test(id); }).map(function (id) {
    return { id: id, name: appName(id), rule: config.appRules[id] || null, effective: ruleFor(id), lastSeen: state.seenApps[id] || 0 };
  }).sort(function (a, b) { return b.lastSeen - a.lastSeen; });
  var video = samples.filter(function (s) { return !isMenuSample(s); });
  var nKid = video.filter(function (s) { return s.label === 'kid'; }).length;
  return {
    version: VERSION,
    now: now,
    config: publicConfig(),
    watchedSec: Math.round(state.watchedSec),
    intervalSec: intervalSec(),
    locked: state.locked,
    lockedApp: state.lockedApp ? { id: state.lockedApp, name: appName(state.lockedApp) } : null,
    pausedUntil: state.pausedUntil > now ? state.pausedUntil : 0,
    fgApp: rt.fgApp ? { id: rt.fgApp, name: appName(rt.fgApp), rule: ruleFor(rt.fgApp) } : null,
    power: rt.power,
    detector: {
      model: state.model ? 'learned' : 'default',
      accuracy: state.model ? state.model.accuracy : null,
      lastLogit: rt.lastLogit,
      kidNow: rt.smoother.state,
      avg: rt.smoother.avg === undefined ? null : rt.smoother.avg,
      features: rt.lastFeatures,
      captureMethod: rt.captureVariant ? rt.captureVariant.method + '/' + rt.captureVariant.format : null,
      captureError: rt.captureError,
      samples: { kid: nKid, adult: video.length - nKid, auto: samples.filter(function (s) { return s.auto; }).length, menu: samples.length - video.length },
      autoPending: rt.autoPending.length,
      protectedVideo: !!(rt.lastFeatures && rt.lastFeatures.unknown),
      sessionApp: rt.detectApp ? appName(rt.detectApp) : null,
      basis: rt.sessionOverride !== null ? 'override' : rt.smoother.state === null ? 'unsure' : rt.lastBasis === 'profile' ? 'profile' : (rt.sessionProtected ? 'menus' : 'video'),
      sessionKid: rt.sessionOverride !== null ? rt.sessionOverride : rt.smoother.state,
      fast: Date.now() < rt.burstUntil,
      lastMatch: rt.lastMatch ? { nearest: rt.lastMatch.nearest === null ? null : Math.round(rt.lastMatch.nearest), why: rt.lastMatch.why || null } : null,
      profiles: profileCounts(),
      teachNote: rt.teachNote && Date.now() - rt.teachNote.t < 15 * 60000 ? rt.teachNote : null,
      teaching: rt.teach ? { label: rt.teach.label, remaining: rt.teach.remaining } : null
    },
    history: opts.lite ? undefined : state.history,
    stats: opts.lite ? undefined : state.stats,
    web: webStatus(),
    unlockBy: state.locked ? (state.unlockBy || 'quiz') : null,
    waitLeftMs: state.locked && state.waitEndsAt ? Math.max(0, state.waitEndsAt - Date.now()) : null,
    monitor: monitorPublic(),
    lastFrameAt: rt.lastFrame ? rt.lastFrame.t : 0,
    lastFrameApp: rt.lastFrame ? appName(rt.lastFrame.app) : null,
    apps: appList,
    log: state.log.slice(0, 20),
    asking: rt.asking ? { id: rt.asking.app, name: appName(rt.asking.app), since: rt.asking.t } : null,
    pinLockedFor: rt.pinLockUntil > now ? Math.ceil((rt.pinLockUntil - now) / 1000) : 0
  };
}

// ---------- HTTP API ----------
function send(res, code, obj) {
  var body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise(function (resolve) {
    var chunks = [], size = 0;
    req.on('data', function (c) { size += c.length; if (size < 65536) chunks.push(c); });
    req.on('end', function () {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch (e) { resolve({}); }
    });
  });
}

var routes = {
  'GET /api/state': function (b, q) { return publicState({ lite: q.lite === '1' }); },

  'GET /api/info': function () {
    return { version: VERSION, setupDone: !!config.setupDone, pinLength: config.pinLength || 4, port: web.port, appId: APP_ID, appDir: path.resolve(__dirname, '..') };
  },

  'GET /api/logs': function (b, q) {
    var since = parseInt(q.since || '0', 10) || 0;
    function f(arr) { return arr.filter(function (e) { return e.seq > since; }); }
    return { ok: true, lastSeq: logSeq, service: f(LOGS.service), app: f(LOGS.app) };
  },

  // The TV app ships its console, errors and lifecycle events here.
  'POST /api/applog': function (b) {
    (Array.isArray(b.entries) ? b.entries : []).slice(0, 200).forEach(function (e) {
      pushLog('app', ['info', 'warn', 'error', 'debug'].indexOf(e.level) >= 0 ? e.level : 'info', e.msg, typeof e.t === 'number' ? e.t : Date.now());
    });
    return { ok: true };
  },

  'POST /api/web': function (b) {
    if (!tokenOk(b.token)) return { ok: false, error: 'auth' };
    var port = b.port === undefined ? config.web.port : parseInt(b.port, 10);
    var bad = portProblem(port);
    if (bad) return { ok: false, error: bad };
    config.web.port = port;
    if (b.enabled !== undefined) config.web.enabled = !!b.enabled;
    saveConfig();
    event('Phone access ' + (config.web.enabled ? 'on port ' + port : 'turned off'));
    setTimeout(startLan, 300); // after this reply has gone out
    return { ok: true, port: port, enabled: config.web.enabled };
  },

  'POST /api/setup': function (b) {
    if (config.setupDone && config.pinHash) return { ok: false, error: 'already set up' };
    if (!/^\d{4,8}$/.test(String(b.pin || ''))) return { ok: false, error: 'PIN must be 4-8 digits' };
    setPin(String(b.pin));
    applyConfigPatch(b.config || {});
    config.setupDone = true;
    saveConfig();
    event('Setup completed');
    return { ok: true, token: checkPin(b.pin).token };
  },

  'POST /api/pin/verify': function (b) { return checkPin(b.pin); },

  'POST /api/pin/change': function (b) {
    if (!tokenOk(b.token)) return { ok: false, error: 'auth' };
    if (!/^\d{4,8}$/.test(String(b.pin || ''))) return { ok: false, error: 'PIN must be 4-8 digits' };
    setPin(String(b.pin)); saveConfig(); event('PIN changed');
    return { ok: true };
  },

  'POST /api/config': function (b) {
    if (!tokenOk(b.token)) return { ok: false, error: 'auth' };
    applyConfigPatch(b.patch || {});
    return { ok: true, config: publicConfig() };
  },

  'POST /api/result': function (b) {
    if (b.key) {
      state.history.push(String(b.key).slice(0, 80));
      if (state.history.length > 1500) state.history.splice(0, state.history.length - 1500);
    }
    if (b.skill) {
      var s = state.stats[b.skill] || (state.stats[b.skill] = { asked: 0, wrong: 0 });
      s.asked++; if (!b.correct) s.wrong++;
      // decay so old mistakes fade
      if (s.asked > 40) { s.asked = Math.round(s.asked * 0.75); s.wrong = Math.round(s.wrong * 0.75); }
    }
    saveState(false);
    return { ok: true };
  },

  'POST /api/quiz/passed': function (b) {
    if (!state.locked) return { ok: true, wasLocked: false };
    event('Quiz passed: ' + (b.correct || '?') + ' right out of ' + (b.asked || '?') + ' answered' + (b.lost ? ', ' + b.lost + ' star' + (b.lost === 1 ? '' : 's') + ' lost to wrong answers' : ''));
    unlock('quiz');
    return { ok: true };
  },

  'POST /api/unlock': function (b) {
    if (!tokenOk(b.token)) return { ok: false, error: 'auth' };
    if (b.pauseMinutes) {
      var until;
      if (b.pauseMinutes === 'today') { var d = new Date(); d.setHours(23, 59, 59, 0); until = d.getTime(); }
      else until = Date.now() + clampInt(b.pauseMinutes, 1, 24 * 60, 60) * 60000;
      state.pausedUntil = until;
      event('Tracking paused by parent until ' + new Date(until).toLocaleTimeString());
    }
    if (state.locked) unlock('parent PIN');
    else { state.watchedSec = 0; saveState(true); }
    return { ok: true };
  },

  'POST /api/resume-tracking': function (b) {
    if (!tokenOk(b.token)) return { ok: false, error: 'auth' };
    state.pausedUntil = 0; saveState(true); event('Tracking resumed');
    return { ok: true };
  },

  'POST /api/lock-now': function (b) {
    if (!tokenOk(b.token)) return { ok: false, error: 'auth' };
    if (!state.lockedApp && b.returnTo) state.lockedApp = b.returnTo;
    lock('parent test');
    return { ok: true };
  },

  'POST /api/teach': function (b) {
    if (!tokenOk(b.token)) return { ok: false, error: 'auth' };
    if (b.label !== 'kid' && b.label !== 'adult') return { ok: false, error: 'label' };
    if (!b.returnTo) {
      // Taught from a phone: sample whatever is on the TV right now.
      if (!rt.fgApp || rt.fgApp === APP_ID || ruleFor(rt.fgApp) === 'ignore') {
        return { ok: false, error: 'Nothing is playing on the TV. Start a show first.' };
      }
    }
    rt.teach = { label: b.label, remaining: clampInt(b.frames, 3, 30, 10), app: b.returnTo || rt.fgApp };
    if (!b.returnTo) {
      // A parent saying what's on right now is also a correction for this session.
      if (rt.detectApp !== rt.fgApp) newSession(rt.fgApp);
      rt.sessionOverride = b.label === 'kid';
      discardAuto(rt.fgApp, b.label);
      if (rt.protectedRun >= 1) {
        // Protected video is playing: learn from the menus seen before it, right away.
        var nm = appName(rt.fgApp);
        var n = learnFromRecentMenus(rt.fgApp, b.label);
        rt.teach = null;
        rt.teachNote = n
          ? { t: Date.now(), app: nm, kind: 'learned', msg: 'Learned from ' + n + ' snapshot' + (n === 1 ? '' : 's') + ' of ' + nm + '\u2019s menus taken before the video started. This session is set to ' + (b.label === 'kid' ? 'kids.' : 'grown-up.') }
          : { t: Date.now(), app: nm, kind: 'set', msg: 'Set to ' + (b.label === 'kid' ? 'kids' : 'grown-up') + ' for this session. ' + nm + '\u2019s video is protected, so to learn the profile, press this while its menus (browse screen) are on the TV.' };
        event('Correction on ' + nm + ': ' + b.label + (n ? ', learned from ' + n + ' menu snapshots' : ''));
        return { ok: true, learned: n, protected: true };
      }
    }
    rt.lastSampleAt = 0;
    event('Teaching started: ' + b.label + ' (' + appName(rt.teach.app) + ')');
    if (b.returnTo) launch(b.returnTo);
    return { ok: true };
  },

  // Answer to "who's watching?". "A kid" needs no PIN (it only makes time count);
  // "A grown-up" needs a PIN session. The answer also teaches the detector.
  'POST /api/who': function (b) {
    if (!rt.asking) return { ok: false, error: 'not asking' };
    if (b.who !== 'kid' && b.who !== 'adult') return { ok: false, error: 'who' };
    if (b.who === 'adult' && !tokenOk(b.token)) return { ok: false, error: 'auth' };
    var app = rt.asking.app;
    rt.asking = null;
    discardAuto(app, b.who);
    var n = learnFromRecentMenus(app, b.who);
    rt.sessionOverride = b.who === 'kid';
    event('Who\u2019s watching ' + appName(app) + ': ' + (b.who === 'kid' ? 'a kid' : 'a grown-up') + (n ? ' (learned from ' + n + ' menu snapshots)' : ''));
    launch(app).then(function () { setTimeout(resumeMedia, 1500); });
    return { ok: true, learned: n };
  },

  'POST /api/teach/reset': function (b) {
    if (!tokenOk(b.token)) return { ok: false, error: 'auth' };
    var what = b.what || 'all', before = samples.length, msg;
    if (what === 'cartoon') { samples = samples.filter(isMenuSample); msg = 'Cartoon model reset (menu snapshots for profiles kept)'; }
    else if (what === 'profiles') {
      if (!b.app) return { ok: false, error: 'app' };
      samples = samples.filter(function (x) { return !(isMenuSample(x) && (x.app === b.app || appName(x.app) === b.app)); });
      msg = 'Profiles for ' + appName(b.app) + ' reset';
    }
    else if (what === 'auto') { samples = samples.filter(function (x) { return !x.auto; }); rt.autoPending = []; msg = 'Self-learned snapshots removed'; }
    else if (what === 'all') { samples = []; rt.autoPending = []; rt.recentMenu = []; msg = 'Detector reset to defaults'; }
    else return { ok: false, error: 'what' };
    writeJson(SAMPLES_FILE, samples);
    state.model = null; retrain(); saveState(true);
    rt.teach = null; rt.sessionOverride = null;
    event(msg + ' (' + (before - samples.length) + ' snapshots removed)');
    return { ok: true, removed: before - samples.length };
  },

  'POST /api/debug/capture': function () {
    return capture().then(function (img) {
      var f = classifier.extract(img);
      keepFrame(img, rt.fgApp);
      try { fs.writeFileSync(path.join(DATA_DIR, 'last_capture.png'), png.encode({ width: img.width, height: img.height, data: new Uint8Array(img.data) })); } catch (e) { /* ignore */ }
      return { ok: true, width: img.width, height: img.height, features: f, logit: f.unknown ? null : classifier.logit(currentModel(), f) };
    }, function (e) { return { ok: false, error: e.message }; });
  }
};

// ---------- static files (phone / browser page) ----------
var WEB_DIR = path.join(__dirname, '..', 'web');
var SHARED = { '/js/icons.js': path.join(__dirname, '..', 'js', 'icons.js'), '/js/vendor/qrcode.js': path.join(__dirname, '..', 'js', 'vendor', 'qrcode.js') };
var MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
function serveStatic(pathname, res) {
  var file = SHARED[pathname];
  if (!file) {
    var rel = pathname === '/' ? '/index.html' : pathname;
    file = path.normalize(path.join(WEB_DIR, rel));
    if (file.indexOf(WEB_DIR) !== 0) { res.writeHead(403); res.end(); return; }
  }
  fs.readFile(file, function (err, data) {
    if (err) {
      // single-page app: unknown paths get the page
      if (pathname.indexOf('.') < 0) return serveStatic('/', res);
      res.writeHead(404); res.end('not found'); return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

function sendSnapshot(res) {
  if (!rt.lastFrame) { res.writeHead(404, { 'Cache-Control': 'no-store' }); res.end(); return; }
  if (!rt.lastFrame.png) rt.lastFrame.png = png.encode(rt.lastFrame.img);
  res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  res.end(rt.lastFrame.png);
}

// On the home network: only the PIN check and basic info are open; everything else needs
// a session token from the PIN, and the quiz's own endpoints can't be reached at all
// (so a phone can't mark a quiz as passed).
var LAN_OPEN = { 'POST /api/pin/verify': 1, 'GET /api/info': 1 };
var LAN_DENY = { 'POST /api/result': 1, 'POST /api/quiz/passed': 1, 'POST /api/applog': 1, 'POST /api/setup': 1 };

function handle(req, res, lan) {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  var u = url.parse(req.url, true);
  var pathname = u.pathname;
  var q = u.query || {};
  if (lan && pathname.indexOf('/api/') !== 0) {
    if (req.method !== 'GET') return send(res, 405, { ok: false });
    return serveStatic(pathname, res);
  }
  var key = req.method + ' ' + pathname;
  var token = req.headers['x-token'] || q.token;
  if (lan) {
    if (LAN_DENY[key]) return send(res, 403, { ok: false, error: 'only from the TV' });
    if (!LAN_OPEN[key] && !tokenOk(token)) return send(res, 401, { ok: false, error: 'auth' });
  }
  if (key === 'GET /api/snapshot') return sendSnapshot(res);
  var route = routes[key];
  if (!route) return send(res, 404, { ok: false, error: 'not found' });
  var p = req.method === 'POST' ? readBody(req) : Promise.resolve({});
  p.then(function (body) {
    if (token && !body.token) body.token = token;
    return route(body, q);
  })
    .then(function (out) { send(res, 200, out); })
    .catch(function (e) { log('route error: ' + e.stack, 'error'); send(res, 500, { ok: false, error: e.message }); });
}

var server = http.createServer(function (req, res) { handle(req, res, false); });

// ---------- phone / browser access on the home network ----------
var lanServer = null;
var web = { port: null, error: null, requested: null };
function portProblem(port) {
  if (!port || isNaN(port) || port < 1024 || port > 65535) return 'Port must be a number from 1024 to 65535';
  if (port === 8080) return 'Port 8080 is avoided (often used by other apps). Pick another.';
  if (port === PORT) return 'Port ' + PORT + ' is used internally. Pick another.';
  return null;
}
function lanAddresses() {
  var out = [];
  var ifs = {};
  try { ifs = os.networkInterfaces(); } catch (e) { log('could not read network interfaces: ' + e.message, 'warn'); }
  Object.keys(ifs).forEach(function (name) {
    (ifs[name] || []).forEach(function (a) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal) out.push(a.address);
    });
  });
  return out;
}
function webStatus() {
  var ips = lanAddresses();
  return {
    enabled: !!config.web.enabled, port: config.web.port, actualPort: web.port, error: web.error,
    urls: web.port ? ips.map(function (ip) { return 'http://' + ip + ':' + web.port; }) : []
  };
}
function startLan() {
  if (lanServer) {
    try { lanServer.close(); } catch (e) { /* ignore */ }
    // older Node keeps idle keep-alive connections open after close(): end them
    (lanServer._st_sockets || []).forEach(function (sock) { try { sock.destroy(); } catch (e) { /* ignore */ } });
    lanServer = null;
  }
  web.port = null; web.error = null;
  if (!config.web.enabled) { log('phone access is turned off'); return; }
  var wanted = config.web.port;
  var attempt = 0;
  function tryPort(port) {
    if (portProblem(port)) { tryPort(port + 1); return; }
    var srv = http.createServer(function (req, res) { handle(req, res, true); });
    srv._st_sockets = [];
    srv.on('connection', function (sock) {
      srv._st_sockets.push(sock);
      sock.on('close', function () { var i = srv._st_sockets.indexOf(sock); if (i >= 0) srv._st_sockets.splice(i, 1); });
    });
    srv.once('error', function (e) {
      if (e.code === 'EADDRINUSE' && attempt < 10) {
        attempt++;
        log('port ' + port + ' is busy, trying ' + (port + 1), 'warn');
        tryPort(port + 1);
      } else {
        web.error = 'Could not open port ' + port + ': ' + e.code;
        log(web.error, 'error');
      }
    });
    srv.listen(port, '0.0.0.0', function () {
      lanServer = srv;
      web.port = port;
      if (port !== wanted) web.error = 'Port ' + wanted + ' was busy, using ' + port + ' instead';
      log('phone access on ' + (lanAddresses().map(function (ip) { return 'http://' + ip + ':' + port; }).join(', ') || 'port ' + port));
    });
  }
  tryPort(wanted);
}

// ---------- start ----------
function start() {
  log('Better Screen time daemon ' + VERSION + ' starting, data in ' + DATA_DIR);
  refreshClock();
  // v1.5.1: menu snapshots no longer train the cartoon model. Retrain once from video snapshots only.
  if (samples.length) {
    var oldAcc = state.model ? Math.round(state.model.accuracy * 100) : null;
    trimSamples(); retrain();
    log('detector: ' + samples.filter(isMenuSample).length + ' menu snapshots used for profiles only; cartoon model ' + (state.model ? Math.round(state.model.accuracy * 100) + '% fit' : 'built-in') + (oldAcc !== null ? ' (was ' + oldAcc + '%)' : ''));
  }
  server.on('error', function (e) {
    log('cannot open 127.0.0.1:' + PORT + ' (' + e.code + ')' + (e.code === 'EADDRINUSE' ? ': another copy of the service is probably still running. Run scripts/restart.sh.' : ''), 'error');
    process.exit(2);
  });
  server.listen(PORT, '127.0.0.1', function () { log('listening on 127.0.0.1:' + PORT + ' (node ' + process.version + ', pid ' + process.pid + ')'); });
  startLan();

  luna.subscribe('luna://com.webos.applicationManager/getForegroundAppInfo', {}, function (m) {
    if (m && m.returnValue !== false && 'appId' in m) {
      if (m.appId !== rt.fgApp) {
        log('foreground: ' + (m.appId || '(none)'));
        rt.fgApp = m.appId || null;
        if (rt.fgApp && rt.fgApp !== APP_ID) {
          rt.lastSampleAt = Date.now() - (sampleSec() * 1000) + Math.min(1500, sampleSec() * 500); // first snapshot ~1.5 s after switching
          if (ruleFor(rt.fgApp) === 'auto') rt.burstUntil = Date.now() + BURST_MS;
        }
      }
    }
  }, log);

  luna.subscribe('luna://com.webos.service.tvpower/power/getPowerState', {}, function (m) {
    // states: "Active", "Active Standby", "Screen Off", "Suspend", ...
    if (m && m.state) rt.power = (m.state === 'Active' && !m.processing) ? 'Active' : m.state;
  }, log);

  // Fallback poll in case the subscription is not delivering.
  setInterval(function () {
    luna.call('luna://com.webos.applicationManager/getForegroundAppInfo', {}).then(function (m) {
      if (m && m.returnValue !== false && 'appId' in m) rt.fgApp = m.appId || null;
    });
  }, 20000);

  setInterval(function () {
    try { tick(); } catch (e) { log('tick error: ' + e.stack); }
  }, TICK_MS);

  // If we restart while locked (e.g. TV reboot), re-show the quiz once the TV is up.
  if (state.locked) setTimeout(function () { launch(APP_ID, { mode: 'quiz' }); }, 8000);

  process.on('SIGTERM', function () { saveState(true); process.exit(0); });
  process.on('SIGINT', function () { saveState(true); process.exit(0); });
}

if (require.main === module) start();
module.exports = { routes: routes, tick: tick, rt: rt, state: function () { return state; }, config: function () { return config; } };
