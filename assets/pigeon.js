/*
 * pigeon.js: draws the pixel pigeon from pigeon-cli onto any
 * <canvas data-pigeon="nav|hero">, and plays its animations.
 * Frames come from pigeon-frames.js (window.PIGEON).
 *
 * Each frame is a grid of palette letters, one canvas pixel per cell;
 * CSS scales the canvas up with crisp, pixelated edges.
 */
(function () {
  'use strict';

  var P = window.PIGEON;
  if (!P) return;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // The pigeon's outline is near-black; on a dark page, lift it so it shows.
  var darkQuery = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
  var DARK_OUTLINE = '#5b6274';
  function colour(ch) {
    var theme = document.documentElement.getAttribute('data-theme');
    var dark = theme ? theme === 'dark' : !!(darkQuery && darkQuery.matches);
    return ch === 'K' && dark ? DARK_OUTLINE : P.palette[ch];
  }

  var IDLE = ['blink', 'glance', 'bob', 'peck', 'ruffle', 'curious', 'look', 'stare', 'blink', 'peck'];

  function Sprite(canvas, wide) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    canvas.width = wide ? P.wide : P.w;
    canvas.height = P.h;
    this.timer = null;
    this.idleTimer = null;
    this.playing = false;
    this.draw(P.still);
    var self = this;
    if (darkQuery && darkQuery.addEventListener) {
      darkQuery.addEventListener('change', function () { if (!self.playing) self.draw(P.still); });
    }
  }

  Sprite.prototype.draw = function (frameIndex) {
    var rows = P.frames[frameIndex];
    var ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (var y = 0; y < rows.length; y++) {
      var row = rows[y];
      for (var x = 0; x < row.length; x++) {
        var ch = row[x];
        if (ch === '.') continue;
        ctx.fillStyle = colour(ch);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  };

  /** Play a named animation, then return to the standing pose. */
  Sprite.prototype.play = function (name, done) {
    var steps = P.anims[name];
    if (!steps) return;
    var self = this;
    clearTimeout(this.timer);
    this.playing = true;
    var i = 0;
    (function next() {
      if (i >= steps.length) {
        self.draw(P.still);
        self.playing = false;
        if (done) done();
        return;
      }
      self.draw(steps[i][0]);
      self.timer = setTimeout(next, steps[i][1]);
      i++;
    })();
  };

  /** Every 9 to 20 seconds, do one small thing (like in the terminal). */
  Sprite.prototype.idle = function () {
    if (reduceMotion) return;
    var self = this;
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(function () {
      if (!self.playing && !document.hidden) self.play(IDLE[Math.floor(Math.random() * IDLE.length)]);
      self.idle();
    }, 9000 + Math.random() * 11000);
  };

  // Small pigeons (nav bar, project cards): idle, and cock their head on hover.
  Array.prototype.forEach.call(document.querySelectorAll('canvas[data-pigeon="nav"], canvas[data-pigeon="card"]'), function (c) {
    var sprite = new Sprite(c, false);
    sprite.idle();
    (c.closest('a') || c).addEventListener('mouseenter', function () {
      if (!sprite.playing && !reduceMotion) sprite.play('curious');
    });
  });

  // Project page pigeon: flies in, idles, and responds to the buttons.
  var heroCanvas = document.querySelector('canvas[data-pigeon="hero"]');
  if (heroCanvas) {
    var hero = new Sprite(heroCanvas, true);
    if (!reduceMotion) hero.play('arrive', function () { hero.play('look'); });
    hero.idle();
    var buttons = document.querySelectorAll('[data-pigeon-play]');
    Array.prototype.forEach.call(buttons, function (btn) {
      btn.addEventListener('click', function () {
        Array.prototype.forEach.call(buttons, function (b) { b.disabled = true; });
        hero.play(btn.getAttribute('data-pigeon-play'), function () {
          Array.prototype.forEach.call(buttons, function (b) { b.disabled = false; });
        });
      });
    });
  }

  // Copy buttons on code blocks.
  Array.prototype.forEach.call(document.querySelectorAll('.code'), function (block) {
    var btn = block.querySelector('button');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var text = block.querySelector('pre').textContent;
      navigator.clipboard.writeText(text).then(function () {
        btn.textContent = 'Copied';
        setTimeout(function () { btn.textContent = 'Copy'; }, 1500);
      });
    });
  });
})();
