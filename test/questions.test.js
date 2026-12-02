// Validates every skill in every band: well-formed options, no duplicates, no NaN/undefined,
// and estimates how many distinct questions each age band has.
'use strict';
var vm = require('vm');
var fs = require('fs');
var path = require('path');

var dir = path.join(__dirname, '..', 'app', 'js', 'q');
var files = ['util.js', 'svg.js', 'maths.js', 'english.js', 'science.js', 'general.js', 'logic.js', 'engine.js'];
var ctx = { console: console, Math: Math };
ctx.globalThis = ctx;
vm.createContext(ctx);
files.forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }); });
var QT = ctx.QT;

var errors = [], warnings = [];
var R = QT.makeRandom(QT.seeded(42));
var perBand = [{}, {}, {}, {}];
var fewOptions = {};

QT.skills.forEach(function (sk) {
  sk.bands.forEach(function (band) {
    var keys = {};
    for (var i = 0; i < 3000; i++) {
      var q;
      try { q = sk.gen(band, R); } catch (e) { errors.push(sk.id + ' b' + band + ' threw ' + e.message); break; }
      if (!q) continue;
      var opts = [String(q.answer)].concat((q.wrong || []).map(String));
      var uniq = opts.filter(function (o, j) { return opts.indexOf(o) === j; });
      if (uniq.length < 4) fewOptions[sk.id + ' b' + band] = (fewOptions[sk.id + ' b' + band] || 0) + 1;
      if (uniq.length < 3) errors.push(sk.id + ' b' + band + ' only ' + uniq.length + ' options: ' + JSON.stringify(q));
      opts.forEach(function (o) { if (/undefined|NaN|null|\[object/.test(o) || o === '') errors.push(sk.id + ' b' + band + ' bad option "' + o + '" in ' + q.prompt); });
      if (!q.prompt || /undefined|NaN/.test(q.prompt)) errors.push(sk.id + ' bad prompt ' + q.prompt);
      if ((q.wrong || []).map(String).indexOf(String(q.answer)) >= 0) errors.push(sk.id + ' answer among wrong: ' + q.prompt);
      if (!q.key) errors.push(sk.id + ' missing key');
      keys[q.key] = 1;
      perBand[band][q.key] = 1;
    }
  });
});

// Engine run: 200 quiz questions per band with all subjects
for (var age = 4; age <= 12; age += 2) {
  var hist = [];
  var quiz = QT.createQuiz({ age: age, level: 0, history: hist, random: QT.seeded(age) });
  var seenKeys = {}, dup = 0;
  for (var n = 0; n < 300; n++) {
    var q = quiz.next();
    if (!q) { errors.push('engine returned null at age ' + age); break; }
    if (seenKeys[q.key]) dup++;
    seenKeys[q.key] = 1;
    if (q.options[q.correctIndex] !== q.answer) errors.push('engine bad correctIndex ' + q.key);
  }
  console.log('age ' + age + ' (band ' + quiz.band + '): 300 questions, repeats: ' + dup);
}

Object.keys(fewOptions).forEach(function (k) { warnings.push(k + ': ' + fewOptions[k] + '/3000 with <4 options'); });
console.log('\nDistinct questions per band (sampled):');
perBand.forEach(function (b, i) { console.log('  ' + QT.BAND_NAMES[i] + ': ' + Object.keys(b).length); });
console.log('Skills: ' + QT.skills.length);
if (warnings.length) { console.log('\nWarnings:'); warnings.forEach(function (w) { console.log('  ' + w); }); }
if (errors.length) {
  console.log('\nERRORS (' + errors.length + '):');
  errors.slice(0, 40).forEach(function (e) { console.log('  ' + e); });
  process.exit(1);
}
console.log('\nAll question checks passed.');
