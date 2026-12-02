'use strict';
// "Is this a cartoon?" heuristic on a single captured frame.
// Animation tends to have large flat colour areas, crisp outlines, few distinct
// colours and high saturation; live action has fine texture and noise everywhere.
// The default weights are a starting guess. Parents can "teach" the detector with
// real frames from their TV, and a small logistic regression replaces the defaults.

var FEATURES = ['flat', 'texture', 'strong', 'palette', 'sat', 'lumaStd'];

// Box-downsample RGBA image to at most maxW wide. Returns {w,h,r,g,b} Float32 planes.
function downsample(img, maxW) {
  var scale = Math.max(1, Math.ceil(img.width / maxW));
  var w = Math.floor(img.width / scale), h = Math.floor(img.height / scale);
  var n = w * h;
  var R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
  var d = img.data, iw = img.width, area = scale * scale;
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      var sr = 0, sg = 0, sb = 0;
      for (var dy = 0; dy < scale; dy++) {
        var row = ((y * scale + dy) * iw + x * scale) * 4;
        for (var dx = 0; dx < scale; dx++) {
          var o = row + dx * 4;
          sr += d[o]; sg += d[o + 1]; sb += d[o + 2];
        }
      }
      var i = y * w + x;
      R[i] = sr / area; G[i] = sg / area; B[i] = sb / area;
    }
  }
  return { w: w, h: h, r: R, g: G, b: B };
}

function extract(img) {
  // Crop 5% border (letterbox bars, app chrome) before analysis.
  var s = downsample(img, 192);
  var w = s.w, h = s.h;
  var x0 = Math.floor(w * 0.05), x1 = w - x0, y0 = Math.floor(h * 0.05), y1 = h - y0;
  var Y = new Float32Array(w * h);
  var sumY = 0, sumY2 = 0, sumSat = 0, cnt = 0;
  var hist = {};
  var x, y, i;
  for (y = y0; y < y1; y++) {
    for (x = x0; x < x1; x++) {
      i = y * w + x;
      var r = s.r[i], g = s.g[i], b = s.b[i];
      var yy = 0.299 * r + 0.587 * g + 0.114 * b;
      Y[i] = yy;
      sumY += yy; sumY2 += yy * yy;
      var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      sumSat += mx > 0 ? (mx - mn) / mx : 0;
      var key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      hist[key] = (hist[key] || 0) + 1;
      cnt++;
    }
  }
  var meanY = sumY / cnt;
  var lumaStd = Math.sqrt(Math.max(0, sumY2 / cnt - meanY * meanY));

  // Black / blank frame (DRM-protected video often captures as black).
  if (lumaStd < 5 || cnt < 100) {
    return { unknown: true, reason: meanY < 20 ? 'black frame' : 'blank frame', meanY: meanY, lumaStd: lumaStd };
  }

  var flat = 0, texture = 0, strong = 0, gcnt = 0;
  for (y = y0; y < y1 - 1; y++) {
    for (x = x0; x < x1 - 1; x++) {
      i = y * w + x;
      var gr = Math.abs(Y[i + 1] - Y[i]) + Math.abs(Y[i + w] - Y[i]);
      if (gr < 3) flat++;
      else if (gr < 40) texture++;
      else strong++;
      gcnt++;
    }
  }
  var counts = Object.keys(hist).map(function (k) { return hist[k]; }).sort(function (a, b) { return b - a; });
  var top = 0;
  for (i = 0; i < Math.min(24, counts.length); i++) top += counts[i];

  return {
    unknown: false,
    flat: flat / gcnt,
    texture: texture / gcnt,
    strong: strong / gcnt,
    palette: top / cnt,
    sat: sumSat / cnt,
    lumaStd: lumaStd / 128,
    meanY: meanY
  };
}

// Hand-tuned prior: logit = sum w_k * (f_k - c_k)
var DEFAULT_MODEL = {
  kind: 'default',
  center: { flat: 0.42, texture: 0.40, strong: 0.06, palette: 0.55, sat: 0.35, lumaStd: 0.45 },
  weight: { flat: 5, texture: -6, strong: 6, palette: 4, sat: 3, lumaStd: 0 },
  bias: 0
};

function vec(f) { return FEATURES.map(function (k) { return f[k]; }); }

function logit(model, f) {
  var z = model.bias || 0;
  if (model.kind === 'learned') {
    var v = vec(f);
    for (var i = 0; i < v.length; i++) z += model.w[i] * (v[i] - model.mean[i]) / model.std[i];
  } else {
    FEATURES.forEach(function (k) { z += model.weight[k] * (f[k] - model.center[k]); });
  }
  return z;
}

// Train logistic regression on labelled samples [{features, label:'kid'|'adult'}].
function train(samples) {
  var X = [], yv = [];
  samples.forEach(function (s) {
    if (!s.features || s.features.unknown) return;
    X.push(vec(s.features)); yv.push(s.label === 'kid' ? 1 : 0);
  });
  var nKid = yv.filter(function (v) { return v === 1; }).length;
  var nAdult = yv.length - nKid;
  if (nKid < 5 || nAdult < 5) return { ok: false, nKid: nKid, nAdult: nAdult };
  var d = FEATURES.length, n = X.length;
  var mean = new Array(d).fill(0), std = new Array(d).fill(0);
  var i, j;
  for (i = 0; i < n; i++) for (j = 0; j < d; j++) mean[j] += X[i][j] / n;
  for (i = 0; i < n; i++) for (j = 0; j < d; j++) std[j] += Math.pow(X[i][j] - mean[j], 2) / n;
  for (j = 0; j < d; j++) std[j] = Math.sqrt(std[j]) || 1;
  var Z = X.map(function (row) { return row.map(function (v, k) { return (v - mean[k]) / std[k]; }); });
  // class weights to balance
  var wPos = n / (2 * nKid), wNeg = n / (2 * nAdult);
  var w = new Array(d).fill(0), b = 0, lr = 0.2, l2 = 0.02;
  for (var it = 0; it < 3000; it++) {
    var gw = new Array(d).fill(0), gb = 0;
    for (i = 0; i < n; i++) {
      var z = b;
      for (j = 0; j < d; j++) z += w[j] * Z[i][j];
      var p = 1 / (1 + Math.exp(-z));
      var cw = yv[i] ? wPos : wNeg;
      var err = (p - yv[i]) * cw;
      for (j = 0; j < d; j++) gw[j] += err * Z[i][j] / n;
      gb += err / n;
    }
    for (j = 0; j < d; j++) w[j] -= lr * (gw[j] + l2 * w[j]);
    b -= lr * gb;
  }
  var model = { kind: 'learned', w: w, b: 0, bias: b, mean: mean, std: std, trainedAt: Date.now(), n: n };
  var usable = samples.filter(function (s) { return s.features && !s.features.unknown; });
  var correct = 0;
  for (i = 0; i < n; i++) {
    var zz = logit(model, usable[i].features);
    if ((zz > 0 ? 1 : 0) === yv[i]) correct++;
  }
  model.accuracy = correct / n;
  return { ok: true, model: model, nKid: nKid, nAdult: nAdult, accuracy: model.accuracy };
}

// Rolling decision with hysteresis.
function Smoother(size) {
  this.size = size || 6;
  this.values = [];
  this.state = null; // null = unknown, true = kid, false = adult
}
Smoother.prototype.push = function (z) {
  if (z === null) { this.values.push(null); }
  else this.values.push(z);
  if (this.values.length > this.size) this.values.shift();
  var known = this.values.filter(function (v) { return v !== null; });
  if (!known.length) { this.state = null; return this.state; }
  var avg = known.reduce(function (a, v) { return a + v; }, 0) / known.length;
  this.avg = avg;
  if (this.state === null) this.state = avg > 0;
  else if (this.state && avg < -0.4) this.state = false;
  else if (!this.state && avg > 0.4) this.state = true;
  return this.state;
};
Smoother.prototype.reset = function () { this.values = []; this.state = null; this.avg = null; };

// ---------- Profile recognition (for apps whose video is protected) ----------
// A 32x18 colour thumbnail of the whole screen. An app's menus look the same every time
// for the same profile (left menu, top bar, avatar, Kids branding), so comparing with
// taught thumbnails of that app recognises who is watching far better than "is it a cartoon".
var TW = 32, TH = 18;
function thumb(img) {
  var s = downsample(img, TW);
  var out = Buffer.alloc(TW * TH * 3);
  for (var y = 0; y < TH; y++) {
    for (var x = 0; x < TW; x++) {
      var sx = Math.min(s.w - 1, Math.floor(x * s.w / TW)), sy = Math.min(s.h - 1, Math.floor(y * s.h / TH));
      var i = sy * s.w + sx, o = (y * TW + x) * 3;
      out[o] = s.r[i]; out[o + 1] = s.g[i]; out[o + 2] = s.b[i];
    }
  }
  return out.toString('base64');
}
// Distance 0..255 between two thumbnails. The app's chrome (left menu and top bar,
// where the profile avatar and Kids branding sit) counts 75%; the rest of the screen,
// whose artwork changes from visit to visit, counts 25%.
function isChrome(x, y) { return x < TW * 0.16 || y < TH * 0.16; }
function thumbDist(a, b) {
  var A = Buffer.from(a, 'base64'), B = Buffer.from(b, 'base64');
  if (A.length !== B.length) return 255;
  var cs = 0, cn = 0, bs = 0, bn = 0;
  for (var y = 0; y < TH; y++) {
    for (var x = 0; x < TW; x++) {
      var o = (y * TW + x) * 3;
      var d = (Math.abs(A[o] - B[o]) + Math.abs(A[o + 1] - B[o + 1]) + Math.abs(A[o + 2] - B[o + 2])) / 3;
      if (isChrome(x, y)) { cs += d; cn++; } else { bs += d; bn++; }
    }
  }
  return 0.75 * (cs / cn) + 0.25 * (bs / bn);
}
// Compare with this app's taught screens. Decides only when one profile is clearly closer
// than the other (the profile picker looks the same for everyone, so it ends up a tie).
// Returns {z, nearest, why}: z > 0 kids, < 0 grown-up, null when it can't tell.
var MATCH_DIST = 45;
function profileMatch(appSamples, t) {
  var kid = 0, adult = 0, nk = Infinity, na = Infinity;
  appSamples.forEach(function (s) {
    if (!s.thumb) return;
    var d = thumbDist(s.thumb, t);
    if (s.label === 'kid') { kid++; if (d < nk) nk = d; } else { adult++; if (d < na) na = d; }
  });
  if (kid < 2 || adult < 2) return { z: null, kid: kid, adult: adult, nearest: null, why: 'needs 2+ of each' };
  var best = Math.min(nk, na), other = Math.max(nk, na);
  if (best > MATCH_DIST) return { z: null, kid: kid, adult: adult, nearest: best, why: 'nothing similar' };
  var ratio = (other + 4) / (best + 4);
  if (ratio < 1.6) return { z: null, kid: kid, adult: adult, nearest: best, why: 'looks like both' };
  var z = Math.min(3, Math.log(ratio) * 2);
  return { z: nk < na ? z : -z, kid: kid, adult: adult, nearest: best };
}

module.exports = { thumb: thumb, thumbDist: thumbDist, profileMatch: profileMatch, MATCH_DIST: MATCH_DIST, extract: extract, logit: logit, train: train, Smoother: Smoother, DEFAULT_MODEL: DEFAULT_MODEL, FEATURES: FEATURES };
