/* SVG pictures for questions (no emoji: the TV font may not have them). */
(function (root) {
  'use strict';
  var QT = root.QT = root.QT || {};
  var S = QT.svg = {};

  S.COLORS = {
    red: '#e5484d', blue: '#3e8ef7', green: '#30a46c', yellow: '#f5c518',
    orange: '#f76b15', purple: '#8e4ec6', pink: '#e93d82', brown: '#a0703c'
  };

  function wrap(w, h, body) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '">' + body + '</svg>';
  }

  function polygon(cx, cy, r, n, rot, fill) {
    var pts = [];
    for (var i = 0; i < n; i++) {
      var a = (rot || -Math.PI / 2) + i * 2 * Math.PI / n;
      pts.push((cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1));
    }
    return '<polygon points="' + pts.join(' ') + '" fill="' + fill + '" stroke="#fff" stroke-width="3"/>';
  }
  function star(cx, cy, r, fill) {
    var pts = [];
    for (var i = 0; i < 10; i++) {
      var rr = i % 2 ? r * 0.45 : r;
      var a = -Math.PI / 2 + i * Math.PI / 5;
      pts.push((cx + rr * Math.cos(a)).toFixed(1) + ',' + (cy + rr * Math.sin(a)).toFixed(1));
    }
    return '<polygon points="' + pts.join(' ') + '" fill="' + fill + '" stroke="#fff" stroke-width="2"/>';
  }
  function heart(cx, cy, r, fill) {
    var s = r / 10;
    return '<path transform="translate(' + (cx - 10 * s) + ',' + (cy - 9 * s) + ') scale(' + s + ')" d="M10 18 C-6 8 2 -4 10 4 C18 -4 26 8 10 18 Z" fill="' + fill + '" stroke="#fff" stroke-width="' + (1.5 / s) + '"/>';
  }
  function apple(cx, cy, r) {
    return '<circle cx="' + cx + '" cy="' + (cy + 2) + '" r="' + r * 0.85 + '" fill="#e5484d"/>' +
      '<rect x="' + (cx - 2) + '" y="' + (cy - r) + '" width="4" height="' + r * 0.4 + '" fill="#7a4a1e"/>' +
      '<ellipse cx="' + (cx + r * 0.3) + '" cy="' + (cy - r * 0.75) + '" rx="' + r * 0.3 + '" ry="' + r * 0.15 + '" fill="#30a46c"/>';
  }
  function fishShape(cx, cy, r) {
    return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + r * 0.8 + '" ry="' + r * 0.5 + '" fill="#f76b15"/>' +
      '<polygon points="' + (cx + r * 0.7) + ',' + cy + ' ' + (cx + r * 1.1) + ',' + (cy - r * 0.45) + ' ' + (cx + r * 1.1) + ',' + (cy + r * 0.45) + '" fill="#f76b15"/>' +
      '<circle cx="' + (cx - r * 0.4) + '" cy="' + (cy - r * 0.1) + '" r="' + r * 0.1 + '" fill="#111"/>';
  }

  S.item = function (kind, cx, cy, r, color) {
    color = color || S.COLORS.yellow;
    switch (kind) {
      case 'star': return star(cx, cy, r, color);
      case 'heart': return heart(cx, cy, r, color);
      case 'apple': return apple(cx, cy, r);
      case 'fish': return fishShape(cx, cy, r);
      case 'ball': return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r * 0.85 + '" fill="' + color + '" stroke="#fff" stroke-width="3"/>';
      case 'triangle': return polygon(cx, cy, r, 3, null, color);
      case 'square': return '<rect x="' + (cx - r * 0.75) + '" y="' + (cy - r * 0.75) + '" width="' + r * 1.5 + '" height="' + r * 1.5 + '" fill="' + color + '" stroke="#fff" stroke-width="3"/>';
      case 'circle': return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r * 0.85 + '" fill="' + color + '" stroke="#fff" stroke-width="3"/>';
      default: return '';
    }
  };

  S.ITEM_NAMES = { star: ['star', 'stars'], heart: ['heart', 'hearts'], apple: ['apple', 'apples'], fish: ['fish', 'fish'], ball: ['ball', 'balls'] };

  // Objects arranged in rows of up to 5.
  S.count = function (n, kind, color) {
    var perRow = 5, size = 90;
    var rows = Math.ceil(n / perRow);
    var w = Math.min(n, perRow) * size + 20, h = rows * size + 20;
    var body = '';
    for (var i = 0; i < n; i++) {
      var cx = 10 + size / 2 + (i % perRow) * size, cy = 10 + size / 2 + Math.floor(i / perRow) * size;
      body += S.item(kind, cx, cy, size * 0.4, color);
    }
    return wrap(w, h, body);
  };

  S.SHAPES = {
    circle: function () { return '<circle cx="100" cy="100" r="80" fill="#3e8ef7"/>'; },
    square: function () { return '<rect x="25" y="25" width="150" height="150" fill="#30a46c"/>'; },
    rectangle: function () { return '<rect x="10" y="50" width="180" height="100" fill="#f5c518"/>'; },
    triangle: function () { return polygon(100, 112, 90, 3, null, '#e5484d'); },
    oval: function () { return '<ellipse cx="100" cy="100" rx="90" ry="58" fill="#8e4ec6"/>'; },
    pentagon: function () { return polygon(100, 105, 88, 5, null, '#f76b15'); },
    hexagon: function () { return polygon(100, 100, 88, 6, 0, '#e93d82'); },
    octagon: function () { return polygon(100, 100, 88, 8, Math.PI / 8, '#e5484d'); },
    star: function () { return star(100, 105, 90, '#f5c518'); },
    heart: function () { return heart(100, 100, 85, '#e93d82'); },
    diamond: function () { return '<polygon points="100,10 170,100 100,190 30,100" fill="#3e8ef7"/>'; }
  };
  S.shape = function (name) { return wrap(200, 200, S.SHAPES[name]()); };

  S.clock = function (h, m) {
    var body = '<circle cx="110" cy="110" r="100" fill="#fff" stroke="#333" stroke-width="6"/>';
    for (var i = 1; i <= 12; i++) {
      var a = (i / 12) * 2 * Math.PI - Math.PI / 2;
      body += '<text x="' + (110 + 72 * Math.cos(a)).toFixed(1) + '" y="' + (110 + 72 * Math.sin(a) + 9).toFixed(1) + '" font-size="25" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#222">' + i + '</text>';
    }
    for (var t = 0; t < 60; t++) {
      if (t % 5 === 0) continue;
      var ta = (t / 60) * 2 * Math.PI - Math.PI / 2;
      body += '<circle cx="' + (110 + 95 * Math.cos(ta)).toFixed(1) + '" cy="' + (110 + 95 * Math.sin(ta)).toFixed(1) + '" r="1.6" fill="#888"/>';
    }
    var ma = (m / 60) * 2 * Math.PI - Math.PI / 2;
    var ha = (((h % 12) + m / 60) / 12) * 2 * Math.PI - Math.PI / 2;
    body += '<line x1="110" y1="110" x2="' + (110 + 45 * Math.cos(ha)).toFixed(1) + '" y2="' + (110 + 45 * Math.sin(ha)).toFixed(1) + '" stroke="#222" stroke-width="9" stroke-linecap="round"/>';
    body += '<line x1="110" y1="110" x2="' + (110 + 70 * Math.cos(ma)).toFixed(1) + '" y2="' + (110 + 70 * Math.sin(ma)).toFixed(1) + '" stroke="#e5484d" stroke-width="5" stroke-linecap="round"/>';
    body += '<circle cx="110" cy="110" r="7" fill="#222"/>';
    return wrap(220, 220, body);
  };

  // Fraction: shaded parts of a circle (pie) or bar.
  S.fraction = function (num, den, kind) {
    var body = '';
    if (kind === 'bar') {
      var w = 360 / den;
      for (var i = 0; i < den; i++) {
        body += '<rect x="' + (10 + i * w) + '" y="20" width="' + w + '" height="80" fill="' + (i < num ? '#3e8ef7' : '#fff') + '" stroke="#333" stroke-width="3"/>';
      }
      return wrap(380, 120, body);
    }
    for (var k = 0; k < den; k++) {
      var a0 = k / den * 2 * Math.PI - Math.PI / 2, a1 = (k + 1) / den * 2 * Math.PI - Math.PI / 2;
      var x0 = 110 + 95 * Math.cos(a0), y0 = 110 + 95 * Math.sin(a0), x1 = 110 + 95 * Math.cos(a1), y1 = 110 + 95 * Math.sin(a1);
      body += '<path d="M110,110 L' + x0.toFixed(1) + ',' + y0.toFixed(1) + ' A95,95 0 0 1 ' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' Z" fill="' + (k < num ? '#f76b15' : '#fff') + '" stroke="#333" stroke-width="3"/>';
    }
    return wrap(220, 220, body);
  };

  // Sequence of coloured shapes with a "?" box at the end.
  S.pattern = function (items) {
    var size = 100, body = '';
    items.forEach(function (it, i) {
      var cx = 10 + size / 2 + i * size, cy = 60;
      if (!it) {
        body += '<rect x="' + (cx - 38) + '" y="' + (cy - 38) + '" width="76" height="76" rx="10" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="10 6"/>' +
          '<text x="' + cx + '" y="' + (cy + 18) + '" font-size="52" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#fff">?</text>';
      } else {
        body += S.item(it.shape, cx, cy, 40, S.COLORS[it.color]);
      }
    });
    return wrap(items.length * size + 20, 120, body);
  };

  // Rectangle with labelled sides (perimeter / area).
  S.rect = function (wl, hl, unit) {
    var W = 260, H = Math.max(70, Math.min(170, 260 * hl / wl));
    var body = '<rect x="110" y="20" width="' + W + '" height="' + H + '" fill="#30a46c" stroke="#fff" stroke-width="4"/>' +
      '<text x="' + (110 + W / 2) + '" y="' + (20 + H + 40) + '" font-size="28" font-family="sans-serif" text-anchor="middle" fill="#fff">' + wl + ' ' + unit + '</text>' +
      '<text x="98" y="' + (20 + H / 2 + 10) + '" font-size="28" font-family="sans-serif" text-anchor="end" fill="#fff">' + hl + ' ' + unit + '</text>';
    return wrap(390, H + 70, body);
  };
})(typeof window !== 'undefined' ? window : globalThis);
