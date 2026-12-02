/* Quiz engine: picks skills for the child's age band, avoids repeats, adapts to weak spots. */
(function (root) {
  'use strict';
  var QT = root.QT;

  // opts: {age, level, subjects:{maths:true,...}, history:[keys], stats:{skill:{asked,wrong}}, random}
  QT.createQuiz = function (opts) {
    var R = QT.makeRandom(opts.random);
    var band = QT.bandForAge(opts.age || 7, opts.level || 0);
    var subjects = Object.keys(QT.SUBJECTS).filter(function (s) { return !opts.subjects || opts.subjects[s]; });
    if (!subjects.length) subjects = ['maths'];
    var seen = {};
    (opts.history || []).forEach(function (k) { seen[k] = true; });
    var stats = opts.stats || {};
    var lastSubject = null, lastSkill = null;

    var bySubject = {};
    subjects.forEach(function (s) {
      bySubject[s] = QT.skills.filter(function (sk) { return sk.subject === s && sk.bands.indexOf(band) >= 0; });
    });
    subjects = subjects.filter(function (s) { return bySubject[s].length; });

    function weightOf(sk) {
      var w = sk.weight || 1;
      var st = stats[sk.id];
      if (st && st.asked >= 3) w *= 1 + 2 * (st.wrong / st.asked); // practise weak skills more
      if (sk.id === lastSkill) w *= 0.15;
      return w;
    }
    function pickWeighted(list) {
      var total = 0, ws = list.map(function (x) { var w = weightOf(x); total += w; return w; });
      var r = R.rnd() * total;
      for (var i = 0; i < list.length; i++) { r -= ws[i]; if (r <= 0) return list[i]; }
      return list[list.length - 1];
    }

    function build(sk, q) {
      var wrong = [];
      (q.wrong || []).forEach(function (w) {
        w = String(w);
        if (w !== String(q.answer) && wrong.indexOf(w) < 0) wrong.push(w);
      });
      wrong = R.shuffle(wrong).slice(0, 3);
      if (wrong.length < 1) return null;
      var options = R.shuffle(wrong.concat([String(q.answer)]));
      return {
        key: q.key, skill: sk.id, subject: sk.subject, band: band,
        prompt: q.prompt, picture: q.picture || null, explain: q.explain || null,
        options: options, correctIndex: options.indexOf(String(q.answer)), answer: String(q.answer)
      };
    }

    function next() {
      var fallback = null;
      for (var attempt = 0; attempt < 60; attempt++) {
        var subjPool = subjects.length > 1 ? subjects.filter(function (s) { return s !== lastSubject; }) : subjects;
        var subj = R.pick(subjPool);
        var sk = pickWeighted(bySubject[subj]);
        var q = null;
        try { q = sk.gen(band, R); } catch (e) { q = null; }
        if (!q) continue;
        var built = build(sk, q);
        if (!built) continue;
        if (!fallback) fallback = built;
        if (seen[built.key]) continue;
        seen[built.key] = true;
        lastSubject = subj; lastSkill = sk.id;
        return built;
      }
      if (fallback) { lastSubject = fallback.subject; lastSkill = fallback.skill; }
      return fallback;
    }

    return { band: band, next: next, subjects: subjects };
  };
})(typeof window !== 'undefined' ? window : globalThis);
