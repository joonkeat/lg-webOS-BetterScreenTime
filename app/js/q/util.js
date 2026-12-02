/* Question library core: helpers + skill registry. Works in the TV browser and in Node tests. */
(function (root) {
  'use strict';
  var QT = root.QT = root.QT || {};
  QT.skills = QT.skills || [];

  // Bands: 0 = ages 4-5, 1 = 6-7, 2 = 8-9, 3 = 10-12
  QT.BAND_NAMES = ['Ages 4-5', 'Ages 6-7', 'Ages 8-9', 'Ages 10-12'];
  QT.bandForAge = function (age, level) {
    var b = age <= 5 ? 0 : age <= 7 ? 1 : age <= 9 ? 2 : 3;
    b += level || 0;
    return Math.max(0, Math.min(3, b));
  };

  QT.SUBJECTS = {
    maths: 'Maths', english: 'English', science: 'Science', general: 'General knowledge', logic: 'Logic & puzzles'
  };

  // skill: {id, subject, bands:[...], weight, gen(band, R) -> {key, prompt, answer, wrong[], picture?, explain?}}
  QT.addSkill = function (s) {
    s.weight = s.weight || 1;
    QT.skills.push(s);
  };

  // Random helpers bound to a source (Math.random by default; tests can seed).
  QT.makeRandom = function (rnd) {
    rnd = rnd || Math.random;
    var R = {
      rnd: rnd,
      int: function (lo, hi) { return lo + Math.floor(rnd() * (hi - lo + 1)); },
      pick: function (arr) { return arr[Math.floor(rnd() * arr.length)]; },
      chance: function (p) { return rnd() < p; },
      shuffle: function (arr) {
        var a = arr.slice();
        for (var i = a.length - 1; i > 0; i--) {
          var j = Math.floor(rnd() * (i + 1));
          var t = a[i]; a[i] = a[j]; a[j] = t;
        }
        return a;
      },
      sample: function (arr, n, exclude) {
        var pool = arr.filter(function (x) { return !exclude || exclude.indexOf(x) < 0; });
        return R.shuffle(pool).slice(0, n);
      }
    };
    return R;
  };

  // Seeded RNG (mulberry32) for tests.
  QT.seeded = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  QT.fmt = function (n) {
    if (typeof n !== 'number') return String(n);
    var neg = n < 0; n = Math.abs(n);
    var s = String(n);
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '−' : '') + parts.join('.');
  };

  // Plausible wrong numbers near the answer.
  QT.nearNumbers = function (R, ans, opts) {
    opts = opts || {};
    var min = opts.min === undefined ? 0 : opts.min;
    var spread = opts.spread || Math.max(3, Math.round(Math.abs(ans) * 0.2));
    var out = [];
    var cands = [ans + 1, ans - 1, ans + 2, ans - 2, ans + 10, ans - 10];
    if (opts.step) cands = [ans + opts.step, ans - opts.step, ans + 2 * opts.step, ans - 2 * opts.step].concat(cands);
    var s = String(Math.abs(ans));
    if (s.length >= 2) {
      var sw = s.slice(0, -2) + s.charAt(s.length - 1) + s.charAt(s.length - 2);
      cands.push((ans < 0 ? -1 : 1) * parseInt(sw, 10));
    }
    for (var i = 0; i < 6; i++) cands.push(ans + R.int(-spread, spread));
    cands = R.shuffle(cands.slice(0, opts.step ? 4 : 2)).concat(R.shuffle(cands.slice(opts.step ? 4 : 2)));
    for (var k = 0; k < cands.length && out.length < 3; k++) {
      var c = cands[k];
      if (c !== ans && c >= min && out.indexOf(c) < 0 && (opts.max === undefined || c <= opts.max)) out.push(c);
    }
    // Pad (alternating above/below) if constraints removed too many candidates.
    for (var bump = 1; out.length < 3 && bump < 200; bump++) {
      var d = ans + (bump % 2 ? 1 : -1) * Math.ceil(bump / 2);
      if (d !== ans && out.indexOf(d) < 0 && d >= min && (opts.max === undefined || d <= opts.max)) out.push(d);
    }
    for (var extra = 1; out.length < 3; extra++) { if (out.indexOf(ans + extra) < 0) out.push(ans + extra); }
    return out;
  };

  // Split a compact "a|b|c" list.
  QT.list = function (s) { return s.split('|').map(function (x) { return x.trim(); }).filter(Boolean); };

  // Add a fixed bank of multiple-choice questions as one skill.
  // rows: [prompt, answer, wrong1, wrong2, wrong3, explain?]
  QT.addBank = function (id, subject, bands, rows, weight) {
    QT.addSkill({
      id: id, subject: subject, bands: bands, weight: weight || 1, bankSize: rows.length,
      gen: function (band, R) {
        var i = R.int(0, rows.length - 1);
        var r = rows[i];
        return { key: id + ':' + i, prompt: r[0], answer: r[1], wrong: [r[2], r[3], r[4]].filter(function (x) { return x !== undefined && x !== null && x !== ''; }), explain: r[5] };
      }
    });
  };

  QT.cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  QT.aOrAn = function (w) { return (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w; };
})(typeof window !== 'undefined' ? window : globalThis);
