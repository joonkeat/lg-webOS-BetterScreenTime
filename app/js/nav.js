/* Remote-control focus navigation for webOS (arrow keys, OK, Back, digits, colour keys). */
(function (root) {
  'use strict';
  var KEY = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 461, ESC: 27, BACKSPACE: 8,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406
  };
  var Nav = root.Nav = { KEY: KEY, scope: document, current: null, handlers: {} };

  function visible(el) {
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  Nav.focusables = function () {
    var list = Array.prototype.slice.call(Nav.scope.querySelectorAll('[data-focus]'));
    return list.filter(function (el) { return visible(el) && !el.disabled && !el.classList.contains('disabled'); });
  };

  Nav.focus = function (el) {
    if (!el) return;
    if (Nav.current && Nav.current !== el) {
      Nav.current.classList.remove('focused');
    }
    Nav.current = el;
    el.classList.add('focused');
    if (el.scrollIntoView) {
      var r = el.getBoundingClientRect();
      if (r.top < 80 || r.bottom > window.innerHeight - 40) el.scrollIntoView({ block: 'center' });
    }
  };

  Nav.setScope = function (container, initial) {
    Nav.scope = container || document;
    if (Nav.current) Nav.current.classList.remove('focused');
    Nav.current = null;
    var list = Nav.focusables();
    Nav.focus(initial || list.filter(function (e) { return e.hasAttribute('data-autofocus'); })[0] || list[0]);
  };

  Nav.refocus = function () {
    var list = Nav.focusables();
    if (Nav.current && list.indexOf(Nav.current) >= 0) return;
    Nav.focus(list[0]);
  };

  function center(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

  Nav.move = function (dir) {
    var list = Nav.focusables();
    if (!Nav.current || list.indexOf(Nav.current) < 0) { Nav.focus(list[0]); return; }
    var cr = Nav.current.getBoundingClientRect(), c = center(cr);
    var best = null, bestScore = Infinity;
    list.forEach(function (el) {
      if (el === Nav.current) return;
      var r = el.getBoundingClientRect(), p = center(r);
      // gap between the two boxes across the axis of movement (0 when they overlap)
      var xGap = Math.max(0, r.left - cr.right, cr.left - r.right);
      var yGap = Math.max(0, r.top - cr.bottom, cr.top - r.bottom);
      var primary, secondary;
      if (dir === 'left') { if (r.right > cr.left + 4) return; primary = cr.left - r.right; secondary = yGap + Math.abs(p.y - c.y) * 0.1; }
      if (dir === 'right') { if (r.left < cr.right - 4) return; primary = r.left - cr.right; secondary = yGap + Math.abs(p.y - c.y) * 0.1; }
      if (dir === 'up') { if (r.bottom > cr.top + 4) return; primary = cr.top - r.bottom; secondary = xGap + Math.abs(p.x - c.x) * 0.1; }
      if (dir === 'down') { if (r.top < cr.bottom - 4) return; primary = r.top - cr.bottom; secondary = xGap + Math.abs(p.x - c.x) * 0.1; }
      var score = primary + secondary * 3;
      if (score < bestScore) { bestScore = score; best = el; }
    });
    if (best) Nav.focus(best);
  };

  Nav.on = function (name, fn) { Nav.handlers[name] = fn; };
  Nav.clearHandlers = function () { Nav.handlers = {}; };

  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    var el = Nav.current;
    var active = document.activeElement;
    var inInput = !!(active && active.tagName === 'INPUT');
    var h = Nav.handlers;

    if (k === KEY.BACK || k === KEY.ESC || (k === KEY.BACKSPACE && !inInput)) {
      e.preventDefault();
      if (h.back) h.back();
      return;
    }
    if (k >= 48 && k <= 57 && !inInput) { if (h.digit) { e.preventDefault(); h.digit(k - 48); } return; }
    if (k >= 96 && k <= 105 && !inInput) { if (h.digit) { e.preventDefault(); h.digit(k - 96); } return; }
    if (k >= KEY.RED && k <= KEY.BLUE) { if (h.colour) { e.preventDefault(); h.colour(k - KEY.RED); } return; }

    if (inInput) {
      if (k === KEY.ENTER || k === KEY.UP || k === KEY.DOWN) {
        e.preventDefault(); active.blur(); active.dispatchEvent(new Event('change'));
        if (k !== KEY.ENTER) Nav.move(k === KEY.UP ? 'up' : 'down');
      }
      return; // let the input handle left/right/typing
    }
    var adj = el && el.getAttribute('data-adjust') !== null;
    if (k === KEY.LEFT) { e.preventDefault(); if (adj) el.dispatchEvent(new CustomEvent('adjust', { detail: -1 })); else Nav.move('left'); return; }
    if (k === KEY.RIGHT) { e.preventDefault(); if (adj) el.dispatchEvent(new CustomEvent('adjust', { detail: 1 })); else Nav.move('right'); return; }
    if (k === KEY.UP) { e.preventDefault(); Nav.move('up'); return; }
    if (k === KEY.DOWN) { e.preventDefault(); Nav.move('down'); return; }
    if (k === KEY.ENTER && el) { e.preventDefault(); el.click(); }
  }, true);

  // Magic Remote pointer: hovering focuses.
  document.addEventListener('mouseover', function (e) {
    var t = e.target.closest ? e.target.closest('[data-focus]') : null;
    if (t && Nav.scope.contains(t)) Nav.focus(t);
  });
})(window);
