/* Maths: generated questions (effectively unlimited, never the same twice in a row). */
(function (root) {
  'use strict';
  var QT = root.QT;
  var S = QT.svg;
  var F = QT.fmt;
  var M = 'maths';

  function numQ(key, prompt, ans, R, opts) {
    return {
      key: key, prompt: prompt, answer: F(ans),
      wrong: QT.nearNumbers(R, ans, opts).map(F),
      explain: opts && opts.explain, picture: opts && opts.picture
    };
  }

  var NAMES = QT.list('Mia|Leo|Sara|Ben|Ava|Sam|Lily|Max|Nora|Kai|Zoe|Theo|Emma|Noah|Ruby|Finn|Maya|Jack|Chloe|Ethan|Dara|Sophea|Rithy|Mei');
  var THINGS = QT.list('apples|stickers|marbles|cookies|pencils|balloons|books|shells|cards|stamps|grapes|toy cars');

  // ---------- Band 0 (ages 4-5) ----------
  QT.addSkill({ id: 'count', subject: M, bands: [0, 1], weight: 1.4, gen: function (b, R) {
    var n = R.int(b === 0 ? 2 : 6, b === 0 ? 10 : 15);
    var kind = R.pick(['star', 'heart', 'apple', 'fish', 'ball']);
    var color = R.pick(['yellow', 'red', 'blue', 'green', 'purple', 'pink']);
    var nm = S.ITEM_NAMES[kind][1];
    return numQ('count:' + n + kind, 'How many ' + nm + ' can you count?', n, R, { min: 1, picture: S.count(n, kind, S.COLORS[color]) });
  } });

  QT.addSkill({ id: 'add10', subject: M, bands: [0], weight: 1.4, gen: function (b, R) {
    var a = R.int(0, 9), c = R.int(1, 10 - a);
    if (a === 0) a = 1;
    var s = a + c;
    if (s > 10) { c = 10 - a; s = 10; }
    return numQ('add10:' + a + '+' + c, a + ' + ' + c + ' = ?', s, R, { min: 0, max: 15 });
  } });

  QT.addSkill({ id: 'sub10', subject: M, bands: [0], weight: 1.2, gen: function (b, R) {
    var a = R.int(2, 10), c = R.int(1, a);
    return numQ('sub10:' + a + '-' + c, a + ' − ' + c + ' = ?', a - c, R, { min: 0, max: 12 });
  } });

  QT.addSkill({ id: 'nextnum', subject: M, bands: [0, 1], gen: function (b, R) {
    var max = b === 0 ? 20 : 100;
    var n = R.int(1, max - 1);
    var after = R.chance(0.6);
    var ans = after ? n + 1 : n - 1;
    if (ans < 0) { ans = n + 1; after = true; }
    return numQ('next:' + n + after, 'What number comes ' + (after ? 'after' : 'just before') + ' ' + n + '?', ans, R, { min: 0 });
  } });

  QT.addSkill({ id: 'biggest', subject: M, bands: [0, 1], gen: function (b, R) {
    var max = b === 0 ? 20 : 100;
    var nums = R.sample(Array.from({ length: max }, function (_, i) { return i + 1; }), 4);
    var big = R.chance(0.6);
    var ans = big ? Math.max.apply(null, nums) : Math.min.apply(null, nums);
    return {
      key: 'biggest:' + nums.slice().sort().join(',') + big,
      prompt: 'Which number is the ' + (big ? 'biggest' : 'smallest') + '?',
      answer: String(ans), wrong: nums.filter(function (x) { return x !== ans; }).map(String)
    };
  } });

  var SHAPE_NAMES = ['circle', 'square', 'rectangle', 'triangle', 'oval', 'pentagon', 'hexagon', 'octagon', 'star', 'heart', 'diamond'];
  QT.addSkill({ id: 'shapename', subject: M, bands: [0, 1], gen: function (b, R) {
    var pool = b === 0 ? ['circle', 'square', 'rectangle', 'triangle', 'oval', 'star', 'heart', 'diamond'] : SHAPE_NAMES;
    var s = R.pick(pool);
    return { key: 'shape:' + s, prompt: 'What is the name of this shape?', picture: S.shape(s), answer: s, wrong: R.sample(pool, 3, [s]) };
  } });

  // ---------- Band 1 (ages 6-7) ----------
  QT.addSkill({ id: 'add20', subject: M, bands: [1], weight: 1.3, gen: function (b, R) {
    var a = R.int(3, 15), c = R.int(2, 20 - a);
    return numQ('add20:' + a + '+' + c, a + ' + ' + c + ' = ?', a + c, R, { min: 0 });
  } });
  QT.addSkill({ id: 'sub20', subject: M, bands: [1], weight: 1.2, gen: function (b, R) {
    var a = R.int(8, 20), c = R.int(2, a - 1);
    return numQ('sub20:' + a + '-' + c, a + ' − ' + c + ' = ?', a - c, R, { min: 0 });
  } });
  QT.addSkill({ id: 'add2d', subject: M, bands: [1, 2], gen: function (b, R) {
    var a, c;
    if (b === 1) { a = R.int(1, 8) * 10 + R.int(0, 5); c = R.int(1, 9 - Math.floor(a / 10)) * 10 + R.int(0, 4); }
    else { a = R.int(25, 89); c = R.int(15, 99 - Math.floor(a / 10)); }
    return numQ('add2d:' + a + '+' + c, a + ' + ' + c + ' = ?', a + c, R, { min: 0 });
  } });
  QT.addSkill({ id: 'sub2d', subject: M, bands: [1, 2], gen: function (b, R) {
    var a = R.int(30, 99), c = b === 1 ? R.int(1, Math.floor(a / 10) - 1) * 10 + R.int(0, a % 10) : R.int(11, a - 5);
    return numQ('sub2d:' + a + '-' + c, a + ' − ' + c + ' = ?', a - c, R, { min: 0 });
  } });
  QT.addSkill({ id: 'skipcount', subject: M, bands: [1, 2], gen: function (b, R) {
    var step = R.pick(b === 1 ? [2, 5, 10] : [3, 4, 6, 25, 50, 100]);
    var start = step * R.int(0, 6);
    var seq = [0, 1, 2, 3].map(function (i) { return start + i * step; });
    return numQ('skip:' + step + ':' + start, 'What comes next?  ' + seq.map(F).join(', ') + ', ___', start + 4 * step, R, { min: 0, step: step, explain: 'Count on in ' + step + 's.' });
  } });
  QT.addSkill({ id: 'timeoclock', subject: M, bands: [1], gen: function (b, R) {
    var h = R.int(1, 12), half = R.chance(0.5);
    var names = function (hh, hf) { return hf ? 'half past ' + hh : hh + " o'clock"; };
    var ans = names(h, half);
    var wrong = [names(h, !half), names(h % 12 + 1, half), names(h === 1 ? 12 : h - 1, half), names((h + 5) % 12 + 1, !half)];
    var seen = {}; seen[ans] = 1;
    wrong = wrong.filter(function (w) { if (seen[w]) return false; seen[w] = 1; return true; }).slice(0, 3);
    return { key: 'clock1:' + h + half, prompt: 'What time does the clock show?', picture: S.clock(h, half ? 30 : 0), answer: ans, wrong: wrong };
  } });
  QT.addSkill({ id: 'doublehalf', subject: M, bands: [1, 2], gen: function (b, R) {
    var dbl = R.chance(0.5);
    var n = b === 1 ? R.int(1, 10) : R.int(6, 50);
    if (dbl) return numQ('dbl:' + n, 'What is double ' + n + '?', n * 2, R, { min: 0 });
    return numQ('half:' + n * 2, 'What is half of ' + n * 2 + '?', n, R, { min: 0 });
  } });
  QT.addSkill({ id: 'placevalue', subject: M, bands: [1, 2], gen: function (b, R) {
    if (b === 1) {
      var n = R.int(11, 99);
      var tens = R.chance(0.5);
      return numQ('pv:' + n + tens, 'How many ' + (tens ? 'tens' : 'ones') + ' are in ' + n + '?', tens ? Math.floor(n / 10) : n % 10, R, { min: 0, max: 9 });
    }
    var m = R.int(1, 9) * 100 + R.int(1, 9) * 10 + R.int(1, 9);
    var place = R.pick(['hundreds', 'tens', 'ones']);
    var digit = place === 'hundreds' ? Math.floor(m / 100) : place === 'tens' ? Math.floor(m / 10) % 10 : m % 10;
    var val = place === 'hundreds' ? digit * 100 : place === 'tens' ? digit * 10 : digit;
    var wrong = [Math.floor(m / 100) * 100, (Math.floor(m / 10) % 10) * 10, m % 10, digit, digit * 10, digit * 100, digit * 1000].filter(function (x, i, a) { return x !== val && a.indexOf(x) === i; });
    return { key: 'pv3:' + m + place, prompt: 'What is the value of the ' + place + ' digit in ' + m + '?', answer: F(val), wrong: wrong.slice(0, 3).map(F) };
  } });
  QT.addSkill({ id: 'evenodd', subject: M, bands: [1, 2], gen: function (b, R) {
    var even = R.chance(0.5);
    var max = b === 1 ? 30 : 200;
    var pick = function (wantEven) { var x; do { x = R.int(1, max); } while ((x % 2 === 0) !== wantEven); return x; };
    var ans = pick(even);
    var wrong = [];
    while (wrong.length < 3) { var w = pick(!even); if (wrong.indexOf(w) < 0) wrong.push(w); }
    return { key: 'eo:' + ans + even, prompt: 'Which number is ' + (even ? 'EVEN' : 'ODD') + '?', answer: String(ans), wrong: wrong.map(String), explain: even ? 'Even numbers end in 0, 2, 4, 6 or 8.' : 'Odd numbers end in 1, 3, 5, 7 or 9.' };
  } });
  QT.addSkill({ id: 'sides', subject: M, bands: [1, 2], gen: function (b, R) {
    var t = R.pick([['triangle', 3], ['square', 4], ['rectangle', 4], ['pentagon', 5], ['hexagon', 6], ['octagon', 8]]);
    var corners = R.chance(0.4);
    return numQ('sides:' + t[0] + corners, 'How many ' + (corners ? 'corners' : 'sides') + ' does ' + QT.aOrAn(t[0]) + ' have?', t[1], R, { min: 2, max: 10 });
  } });
  QT.addSkill({ id: 'wordadd', subject: M, bands: [1, 2], weight: 1.2, gen: function (b, R) {
    var who = R.pick(NAMES), thing = R.pick(THINGS);
    var a = b === 1 ? R.int(3, 12) : R.int(15, 60), c = b === 1 ? R.int(2, 8) : R.int(8, 40);
    if (R.chance(0.5)) {
      return numQ('wadd:' + a + '+' + c, who + ' has ' + a + ' ' + thing + ' and gets ' + c + ' more. How many ' + thing + ' does ' + who + ' have now?', a + c, R, { min: 0 });
    }
    var big = a + c;
    return numQ('wsub:' + big + '-' + c, who + ' has ' + big + ' ' + thing + ' and gives away ' + c + '. How many are left?', a, R, { min: 0 });
  } });

  // ---------- Band 2 (ages 8-9) ----------
  QT.addSkill({ id: 'times', subject: M, bands: [1, 2, 3], weight: 1.5, gen: function (b, R) {
    var a = b === 1 ? R.pick([2, 5, 10]) : R.int(2, 12), c = b === 1 ? R.int(1, 10) : R.int(2, 12);
    if (R.chance(0.5)) { var t = a; a = c; c = t; }
    return numQ('times:' + Math.min(a, c) + 'x' + Math.max(a, c), a + ' × ' + c + ' = ?', a * c, R, { min: 0, step: Math.min(a, c) });
  } });
  QT.addSkill({ id: 'divide', subject: M, bands: [2, 3], weight: 1.2, gen: function (b, R) {
    var d = R.int(2, b === 2 ? 10 : 12), q = R.int(2, 12);
    return numQ('div:' + d * q + '/' + d, d * q + ' ÷ ' + d + ' = ?', q, R, { min: 1 });
  } });
  QT.addSkill({ id: 'missingfactor', subject: M, bands: [2, 3], gen: function (b, R) {
    var a = R.int(2, 12), c = R.int(2, 12);
    return numQ('mf:' + a + 'x' + c, '___ × ' + c + ' = ' + a * c, a, R, { min: 1 });
  } });
  QT.addSkill({ id: 'add3d', subject: M, bands: [2, 3], gen: function (b, R) {
    var a = R.int(120, b === 2 ? 600 : 4000), c = R.int(45, b === 2 ? 399 : 3000);
    if (R.chance(0.5)) return numQ('add3:' + a + '+' + c, F(a) + ' + ' + F(c) + ' = ?', a + c, R, { min: 0, step: 10 });
    var big = a + c;
    return numQ('sub3:' + big + '-' + c, F(big) + ' − ' + F(c) + ' = ?', a, R, { min: 0, step: 10 });
  } });
  QT.addSkill({ id: 'time5', subject: M, bands: [2], gen: function (b, R) {
    var h = R.int(1, 12), m = R.pick([5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
    function say(hh, mm) {
      var next = hh % 12 + 1;
      if (mm === 15) return 'quarter past ' + hh;
      if (mm === 30) return 'half past ' + hh;
      if (mm === 45) return 'quarter to ' + next;
      if (mm < 30) return mm + ' minutes past ' + hh;
      return (60 - mm) + ' minutes to ' + next;
    }
    var digital = function (hh, mm) { return hh + ':' + (mm < 10 ? '0' : '') + mm; };
    var useDigital = R.chance(0.5);
    var f = useDigital ? digital : say;
    var ans = f(h, m);
    // Typical mistakes: hour off by one, minutes misread, hands swapped.
    var cands = [f(h % 12 + 1, m), f(h === 1 ? 12 : h - 1, m), f(h, m === 55 ? 50 : m + 5), f(h, m === 5 ? 10 : m - 5)];
    if (h * 5 % 60 !== 0 && m / 5 !== h) cands.unshift(f(m / 5, h * 5 % 60));
    if (m !== 30 && 60 - m !== m) cands.push(f(h, 60 - m));
    var wrong = [];
    cands.forEach(function (c) { if (c !== ans && wrong.indexOf(c) < 0) wrong.push(c); });
    return { key: 'clock5:' + h + ':' + m + useDigital, prompt: 'What time does the clock show?', picture: S.clock(h, m), answer: ans, wrong: wrong.slice(0, 3), explain: 'The short hand shows the hour, the long red hand shows the minutes.' };
  } });
  QT.addSkill({ id: 'money', subject: M, bands: [2, 3], gen: function (b, R) {
    var pay = R.pick(b === 2 ? [5, 10, 20] : [10, 20, 50]);
    var cents = R.pick([0, 25, 50, 75, 5 * R.int(1, 19)]);
    var dollars = R.int(1, pay - 1);
    var cost = dollars * 100 + cents;
    if (cost >= pay * 100) cost = pay * 100 - 25;
    var change = pay * 100 - cost;
    var fm = function (c) { return '$' + Math.floor(c / 100) + '.' + ('0' + c % 100).slice(-2); };
    var wrong = [change + 100, change - 100, change + 50, change - 50, change + 10].filter(function (x) { return x > 0 && x !== change; });
    var item = R.pick(['a book', 'a toy', 'a lunch box', 'a T-shirt', 'a puzzle', 'some paint', 'a ball']);
    return { key: 'money:' + pay + ':' + cost, prompt: 'You buy ' + item + ' for ' + fm(cost) + ' and pay with $' + pay + '. How much change do you get?', answer: fm(change), wrong: R.shuffle(wrong).slice(0, 3).map(fm) };
  } });
  QT.addSkill({ id: 'fracshape', subject: M, bands: [1, 2, 3], gen: function (b, R) {
    var den = R.pick(b === 1 ? [2, 3, 4] : [2, 3, 4, 5, 6, 8]);
    var num = b === 1 ? 1 : R.int(1, den - 1);
    var kind = R.chance(0.5) ? 'pie' : 'bar';
    var ans = num + '/' + den;
    var wrong = [(den - num) + '/' + den, num + '/' + (den + 1), den + '/' + num, (num + 1) + '/' + den, '1/' + num].filter(function (x, i, a) { return x !== ans && a.indexOf(x) === i && x !== '1/1'; });
    return { key: 'fshape:' + num + '/' + den + kind, prompt: 'What fraction of the shape is coloured?', picture: S.fraction(num, den, kind), answer: ans, wrong: wrong.slice(0, 3), explain: num + ' of the ' + den + ' equal parts are coloured.' };
  } });
  QT.addSkill({ id: 'fracof', subject: M, bands: [2, 3], gen: function (b, R) {
    var den = R.pick([2, 3, 4, 5, 10]), num = b === 2 ? 1 : R.int(1, den - 1), k = R.int(2, 12);
    var whole = den * k;
    return numQ('fof:' + num + '/' + den + 'of' + whole, 'What is ' + num + '/' + den + ' of ' + whole + '?', num * k, R, { min: 1 });
  } });
  QT.addSkill({ id: 'round', subject: M, bands: [2, 3], gen: function (b, R) {
    var to = R.pick(b === 2 ? [10, 100] : [10, 100, 1000]);
    var n = R.int(to + 1, to * 99);
    if (n % to === 0) n += 1;
    var ans = Math.round(n / to) * to;
    var wrong = R.shuffle([ans - to, ans + to, ans + 2 * to, Math.round(n / (to * 10)) * to * 10, Math.round(n / (to / 10)) * (to / 10), ans - 2 * to]).filter(function (x, i, a) { return x !== ans && x > 0 && x !== n && a.indexOf(x) === i; });
    return { key: 'round:' + n + ':' + to, prompt: 'Round ' + F(n) + ' to the nearest ' + F(to) + '.', answer: F(ans), wrong: wrong.slice(0, 3).map(F) };
  } });
  QT.addSkill({ id: 'perimeter', subject: M, bands: [2, 3], gen: function (b, R) {
    var w = R.int(3, 15), h = R.int(2, 10);
    if (w === h) w++;
    var area = b === 3 && R.chance(0.5);
    var ans = area ? w * h : 2 * (w + h);
    return numQ((area ? 'area:' : 'peri:') + w + 'x' + h, 'What is the ' + (area ? 'AREA' : 'PERIMETER') + ' of this rectangle?', ans, R, {
      min: 1, picture: S.rect(w, h, 'cm'),
      explain: area ? 'Area = length × width = ' + w + ' × ' + h + '.' : 'Perimeter = add all four sides: ' + w + ' + ' + h + ' + ' + w + ' + ' + h + '.'
    });
  } });
  QT.addSkill({ id: 'wordmul', subject: M, bands: [2, 3], weight: 1.2, gen: function (b, R) {
    var thing = R.pick(['bags of 6 apples', 'boxes of 8 crayons', 'packs of 4 juice boxes', 'rows of 7 chairs', 'teams of 5 players', 'plates of 9 dumplings', 'tables with 6 seats']);
    var per = parseInt(thing.match(/\d+/)[0], 10);
    var n = R.int(3, b === 2 ? 9 : 15);
    if (R.chance(0.5)) {
      return numQ('wmul:' + thing + n, 'There are ' + n + ' ' + thing + '. How many ' + thing.split(' ').pop() + ' altogether?', n * per, R, { min: 1, step: per });
    }
    var total = n * per;
    return numQ('wdiv:' + thing + n, total + ' ' + thing.split(' ').pop() + ' are shared into ' + thing.replace(/ of \d+.*| with \d+.*/, '') + ' of ' + per + '. How many ' + thing.split(' ')[0] + ' are there?', n, R, { min: 1 });
  } });

  // ---------- Band 3 (ages 10-12) ----------
  QT.addSkill({ id: 'mulbig', subject: M, bands: [3], weight: 1.2, gen: function (b, R) {
    var a = R.int(12, 99), c = R.chance(0.6) ? R.int(3, 9) : R.int(11, 25);
    return numQ('mulbig:' + a + 'x' + c, a + ' × ' + c + ' = ?', a * c, R, { min: 0, step: c > 9 ? 10 : a });
  } });
  QT.addSkill({ id: 'longdiv', subject: M, bands: [3], gen: function (b, R) {
    var d = R.int(3, 12), q = R.int(12, 99);
    return numQ('ldiv:' + d * q + '/' + d, F(d * q) + ' ÷ ' + d + ' = ?', q, R, { min: 1 });
  } });
  function gcd(a, b) { return b ? gcd(b, a % b) : a; }
  QT.addSkill({ id: 'fracadd', subject: M, bands: [3], gen: function (b, R) {
    var den = R.pick([3, 4, 5, 6, 7, 8, 9, 10, 12]);
    var a = R.int(1, den - 2), c = R.int(1, den - 1 - a);
    var sub = R.chance(0.35);
    if (sub) { var t = a + c; a = t; }
    var n = sub ? a - c : a + c;
    var simp = function (x, y) { var g = gcd(x, y); return (x / g) + '/' + (y / g); };
    var ans = simp(n, den);
    var wrong = [n + '/' + (den * 2), simp(n + 1, den), simp(Math.max(1, n - 1), den), (sub ? a + c : Math.abs(a - c) || 1) + '/' + den, n + '/' + (den + den)]
      .filter(function (x, i, arr) { return x !== ans && arr.indexOf(x) === i && x !== n + '/' + den; });
    return { key: 'fadd:' + a + (sub ? '-' : '+') + c + '/' + den, prompt: a + '/' + den + (sub ? ' − ' : ' + ') + c + '/' + den + ' = ?  (simplest form)', answer: ans, wrong: wrong.slice(0, 3), explain: 'Same bottom number: just ' + (sub ? 'subtract' : 'add') + ' the top numbers, then simplify.' };
  } });
  QT.addSkill({ id: 'fracsimplify', subject: M, bands: [3], gen: function (b, R) {
    var den = R.int(3, 12), num = R.int(1, den - 1);
    if (gcd(num, den) !== 1) { num = 1; }
    var k = R.int(2, 6);
    var ans = num + '/' + den;
    var wrong = [(num + 1) + '/' + den, num + '/' + (den + 1), (num * 2) + '/' + (den * 3), den + '/' + num, (num * k) + '/' + den].filter(function (x, i, a) { return x !== ans && a.indexOf(x) === i; });
    return { key: 'fsimp:' + num * k + '/' + den * k, prompt: 'Simplify ' + (num * k) + '/' + (den * k) + '.', answer: ans, wrong: wrong.slice(0, 3), explain: 'Divide the top and bottom by ' + k + '.' };
  } });
  QT.addSkill({ id: 'percent', subject: M, bands: [3], gen: function (b, R) {
    var p = R.pick([10, 20, 25, 50, 75, 5, 30, 40]);
    var base = R.pick([20, 40, 60, 80, 100, 120, 200, 240, 300, 400, 500, 800]);
    var ans = p * base / 100;
    if (ans !== Math.round(ans)) { base = 100; ans = p; }
    return numQ('pct:' + p + 'of' + base, 'What is ' + p + '% of ' + base + '?', ans, R, { min: 0, step: Math.max(1, base / 20) });
  } });
  QT.addSkill({ id: 'decimals', subject: M, bands: [3], gen: function (b, R) {
    var kind = R.int(0, 2);
    var fmt = function (x) { return String(Math.round(x * 1000) / 1000); };
    if (kind === 0) {
      var a = R.int(11, 99) / 10, c = R.int(11, 99) / 10;
      var ans = Math.round((a + c) * 10) / 10;
      return { key: 'dadd:' + a + '+' + c, prompt: a + ' + ' + c + ' = ?', answer: fmt(ans), wrong: [ans + 1, ans - 0.1, ans + 0.1, ans * 10, ans + 0.01].map(fmt).filter(function (x, i, arr) { return x !== fmt(ans) && arr.indexOf(x) === i; }).slice(0, 3) };
    }
    var n = R.int(11, 999) / 100, m = R.pick([10, 100, 1000]);
    var div = kind === 2;
    var res = div ? n / m : n * m;
    var alts = [n * m * 10, n * m / 10, n / m * 10, n / m / 10, n * m, n / m].map(fmt);
    return { key: 'dm:' + n + (div ? '/' : 'x') + m, prompt: n + (div ? ' ÷ ' : ' × ') + m + ' = ?', answer: fmt(res), wrong: alts.filter(function (x, i, arr) { return x !== fmt(res) && arr.indexOf(x) === i; }).slice(0, 3) };
  } });
  QT.addSkill({ id: 'bodmas', subject: M, bands: [3], gen: function (b, R) {
    var a = R.int(2, 12), c = R.int(2, 9), d = R.int(2, 9);
    var form = R.int(0, 2), prompt, ans, naive;
    if (form === 0) { prompt = a + ' + ' + c + ' × ' + d; ans = a + c * d; naive = (a + c) * d; }
    else if (form === 1) { prompt = '(' + a + ' + ' + c + ') × ' + d; ans = (a + c) * d; naive = a + c * d; }
    else { prompt = a * d + ' − ' + c + ' × ' + d; ans = a * d - c * d; naive = (a * d - c) * d; }
    var wrong = [naive, ans + d, ans - c].filter(function (x, i, arr) { return x !== ans && arr.indexOf(x) === i; });
    for (var k = 1; wrong.length < 3; k++) if (wrong.indexOf(ans + k) < 0) wrong.push(ans + k);
    return { key: 'bodmas:' + prompt, prompt: prompt + ' = ?', answer: F(ans), wrong: wrong.map(F), explain: 'Brackets first, then × and ÷, then + and −.' };
  } });
  QT.addSkill({ id: 'algebra', subject: M, bands: [3], weight: 1.2, gen: function (b, R) {
    var x = R.int(2, 15), form = R.int(0, 2), a = R.int(2, 9), c = R.int(1, 20), prompt;
    if (form === 0) prompt = 'x + ' + c + ' = ' + (x + c);
    else if (form === 1) prompt = a + 'x = ' + a * x;
    else prompt = a + 'x + ' + c + ' = ' + (a * x + c);
    return numQ('alg:' + prompt, 'Find x:   ' + prompt, x, R, { min: 0 });
  } });
  QT.addSkill({ id: 'angles', subject: M, bands: [3], gen: function (b, R) {
    if (R.chance(0.6)) {
      var p = R.int(25, 95), q = R.int(20, 160 - p - 5);
      return numQ('ang:' + p + ',' + q, 'Two angles of a triangle are ' + p + '° and ' + q + '°. What is the third angle?', 180 - p - q, R, { min: 1, step: 10, explain: 'Angles in a triangle add up to 180°.' });
    }
    var s = R.int(15, 165);
    return numQ('angline:' + s, 'Two angles on a straight line. One is ' + s + '°. What is the other?', 180 - s, R, { min: 1, step: 10, explain: 'Angles on a straight line add up to 180°.' });
  } });
  QT.addSkill({ id: 'mean', subject: M, bands: [3], gen: function (b, R) {
    var n = R.pick([3, 4, 5]), avg = R.int(4, 30);
    var nums = [], total = avg * n;
    for (var i = 0; i < n - 1; i++) nums.push(Math.max(1, avg + R.int(-4, 4)));
    var last = total - nums.reduce(function (s, v) { return s + v; }, 0);
    if (last < 1) { nums = []; for (var j = 0; j < n; j++) nums.push(avg); last = avg; nums.pop(); }
    nums.push(last);
    return numQ('mean:' + nums.join(','), 'What is the average (mean) of ' + nums.join(', ') + '?', avg, R, { min: 0, explain: 'Add them up (' + total + ') and divide by ' + n + '.' });
  } });
  QT.addSkill({ id: 'negative', subject: M, bands: [3], gen: function (b, R) {
    var a = R.int(-12, 5), c = R.int(3, 15);
    var sub = R.chance(0.4);
    var ans = sub ? a - c : a + c;
    var show = function (x) { return x < 0 ? '(−' + (-x) + ')' : String(x); };
    return numQ('neg:' + a + (sub ? '-' : '+') + c, show(a) + (sub ? ' − ' : ' + ') + c + ' = ?', ans, R, { min: -50 });
  } });
  QT.addSkill({ id: 'prime', subject: M, bands: [3], gen: function (b, R) {
    var primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
    var comps = [4, 6, 8, 9, 10, 12, 14, 15, 16, 18, 21, 22, 25, 27, 33, 35, 39, 45, 49, 51, 55, 57, 63, 65, 69, 77, 81, 85, 87, 91, 93, 95];
    var p = R.pick(primes);
    return { key: 'prime:' + p, prompt: 'Which of these is a PRIME number?', answer: String(p), wrong: R.sample(comps, 3).map(String), explain: 'A prime number can only be divided evenly by 1 and itself.' };
  } });
  QT.addSkill({ id: 'squares', subject: M, bands: [3], gen: function (b, R) {
    var n = R.int(2, 15);
    if (R.chance(0.3) && n <= 10) return numQ('cube:' + n, n + '³ = ?  (' + n + ' cubed)', n * n * n, R, { min: 1 });
    if (R.chance(0.4)) return numQ('sqrt:' + n, 'What is the square root of ' + n * n + '?', n, R, { min: 1 });
    return numQ('sq:' + n, n + '² = ?  (' + n + ' squared)', n * n, R, { min: 1, step: n });
  } });
  QT.addSkill({ id: 'units', subject: M, bands: [2, 3], gen: function (b, R) {
    var u = R.pick([
      ['m', 'cm', 100], ['km', 'm', 1000], ['kg', 'g', 1000], ['L', 'mL', 1000], ['hours', 'minutes', 60], ['minutes', 'seconds', 60], ['days', 'hours', 24], ['weeks', 'days', 7]
    ]);
    var n = b === 2 ? R.int(2, 9) : R.pick([R.int(2, 15), R.int(2, 9) + 0.5]);
    if (u[2] === 7 || u[2] === 24) n = Math.floor(n);
    var ans = n * u[2];
    return numQ('unit:' + n + u[0], 'How many ' + u[1] + ' are in ' + n + ' ' + u[0] + '?', ans, R, { min: 1, step: u[2] / 2 });
  } });
  QT.addSkill({ id: 'ratio', subject: M, bands: [3], gen: function (b, R) {
    var a = R.int(1, 5), c = R.int(1, 5);
    if (a === c) c++;
    var k = R.int(2, 8);
    var things = R.pick([['red', 'blue', 'beads'], ['boys', 'girls', 'children'], ['cats', 'dogs', 'pets'], ['apples', 'oranges', 'fruits']]);
    return numQ('ratio:' + a + ':' + c + 'x' + k, 'The ratio of ' + things[0] + ' to ' + things[1] + ' is ' + a + ' : ' + c + '. There are ' + a * k + ' ' + things[0] + '. How many ' + things[1] + ' are there?', c * k, R, { min: 1, step: c });
  } });
})(typeof window !== 'undefined' ? window : globalThis);
