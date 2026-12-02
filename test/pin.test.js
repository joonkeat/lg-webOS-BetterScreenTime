// PIN storage: new PINs use PBKDF2; PINs saved by older versions (salted SHA-256) still
// work and are upgraded the first time they're entered. Run: node test/pin.test.js
'use strict';
var fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), http = require('http');
var spawn = require('child_process').spawn;
var DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'st-pin-'));
var DATA = path.join(DIR, 'data'); fs.mkdirSync(DATA);
fs.writeFileSync(path.join(DIR, 'fg'), 'com.webos.app.home');
var salt = crypto.randomBytes(8).toString('hex');
fs.writeFileSync(path.join(DATA, 'config.json'), JSON.stringify({ setupDone: true, pinSalt: salt, pinHash: crypto.createHash('sha256').update(salt + ':' + '1357').digest('hex'), pinLength: 4 }));
var PORT = 47821, fails = 0, n = 0;
function ok(c, m) { n++; if (!c) fails++; console.log((c ? '  ✓ ' : '  ✗ FAIL ') + m); }
function post(p, b) {
  return new Promise(function (res, rej) {
    var d = JSON.stringify(b || {});
    var rq = http.request({ host: '127.0.0.1', port: PORT, path: '/api' + p, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(d) } }, function (r) {
      var c = ''; r.on('data', function (x) { c += x; }); r.on('end', function () { res(JSON.parse(c)); });
    });
    rq.on('error', rej); rq.end(d);
  });
}
function cfg() { return JSON.parse(fs.readFileSync(path.join(DATA, 'config.json'), 'utf8')); }
var dm = spawn(process.env.DAEMON_NODE || process.execPath, [path.join(__dirname, '..', 'app', 'daemon', 'daemon.js')], {
  env: Object.assign({}, process.env, { ST_LUNA_SEND: path.join(__dirname, 'mock-luna-send'), MOCK_DIR: DIR, ST_DATA_DIR: DATA, ST_PORT: String(PORT), ST_WEB_PORT: '47822', ST_CAPTURE_PATH: path.join(DIR, 'cap') }),
  stdio: 'ignore'
});
setTimeout(async function () {
  try {
    console.log('PIN storage');
    ok(!(await post('/pin/verify', { pin: '0000' })).ok, 'a wrong PIN is refused');
    var r = await post('/pin/verify', { pin: '1357' });
    ok(r.ok, 'a PIN saved by an older version still works');
    var c = cfg();
    ok(c.pinAlgo === 'pbkdf2-sha256' && c.pinIter >= 10000 && c.pinSalt.length === 32, 'and is moved to PBKDF2 (' + c.pinIter + ' rounds, 16-byte salt)');
    ok(JSON.stringify(c).indexOf('1357') < 0, 'the PIN itself is not in config.json');
    ok((await post('/pin/verify', { pin: '1357' })).ok, 'the upgraded PIN works');
    r = await post('/pin/change', { token: r.token, pin: '864209' });
    ok(r.ok && cfg().pinLength === 6, 'a 6-digit PIN can be set');
    ok((await post('/pin/verify', { pin: '864209' })).ok && !(await post('/pin/verify', { pin: '1357' })).ok, 'only the new PIN works');
    var st = await new Promise(function (res) { http.get('http://127.0.0.1:' + PORT + '/api/state', function (rs) { var x = ''; rs.on('data', function (d) { x += d; }); rs.on('end', function () { res(JSON.parse(x)); }); }); });
    ok(!('pinHash' in st.config) && !('pinSalt' in st.config) && !('pinAlgo' in st.config), 'the hash and salt never leave the service');
  } catch (e) { fails++; console.log('error', e.message); }
  dm.kill();
  console.log(fails ? fails + ' of ' + n + ' checks FAILED' : n + ' checks passed');
  process.exit(fails ? 1 : 0);
}, 1500);
