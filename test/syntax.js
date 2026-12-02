// Parse everything as ES2019 (Chromium 79 / Node 12 on webOS 6) and flag newer APIs.
var acorn;
try { acorn = require('acorn'); } catch (e) { console.log('Install acorn first: npm install'); process.exit(2); }
var fs = require('fs'), path = require('path');
var bad = 0;
function walk(d) { fs.readdirSync(d).forEach(function (f) { var p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.js$/.test(f)) check(p); }); }
function check(p) {
  var src = fs.readFileSync(p, 'utf8');
  try { acorn.parse(src, { ecmaVersion: 2019, sourceType: 'script', allowHashBang: true }); }
  catch (e) { bad++; console.log('SYNTAX ' + p + ': ' + e.message); }
  [/\.replaceAll\(/, /\.at\(-?\d/, /structuredClone/, /Array\.prototype\.findLast|\.findLast\(/, /Object\.hasOwn\(/, /\?\?=|\|\|=|&&=/].forEach(function (re) {
    if (re.test(src)) { bad++; console.log('API ' + p + ': ' + re); }
  });
}
walk(path.join(__dirname, '..', 'app'));
console.log(bad ? bad + ' problems' : 'ES2019-compatible: OK');
process.exit(bad ? 1 : 0);
