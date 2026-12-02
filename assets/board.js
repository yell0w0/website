/*
 * board.js — a clickable chessboard that records the moves you make.
 *
 * It deliberately does NOT enforce chess rules: any piece can go to any
 * square. That makes the "password space" bigger and keeps the code small.
 * The only rule: clicking another piece of the same colour switches your
 * selection instead of capturing it.
 *
 * Each move is recorded as "from" + "to", e.g. "e2e4". Your password is
 * simply the list of moves joined with spaces, e.g. "e2e4 g8f6 d1h5".
 */
(function () {
  'use strict';

  var FILES = 'abcdefgh';
  var START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
  // Filled glyphs for both colours (styled white/black in CSS).
  // ︎ asks the browser for text style rather than an emoji.
  var GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
  var NAME = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

  function startPosition() {
    var pos = {};
    START.split('/').forEach(function (row, i) {
      var f = 0;
      for (var j = 0; j < row.length; j++) {
        var ch = row[j];
        if (/\d/.test(ch)) { f += Number(ch); }
        else { pos[FILES[f] + (8 - i)] = ch; f++; }
      }
    });
    return pos;
  }

  function isWhite(piece) { return piece === piece.toUpperCase(); }

  function Board(el, options) {
    this.el = el;
    this.onChange = (options && options.onChange) || function () {};
    this.squares = {};
    this.build();
    this.reset();
  }

  Board.prototype.build = function () {
    var self = this;
    this.el.innerHTML = '';
    for (var rank = 8; rank >= 1; rank--) {
      for (var f = 0; f < 8; f++) {
        var sq = FILES[f] + rank;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'square ' + ((f + rank) % 2 === 1 ? 'dark' : 'light');
        btn.dataset.square = sq;
        btn.addEventListener('click', function (e) {
          self.click(e.currentTarget.dataset.square);
        });
        this.el.appendChild(btn);
        this.squares[sq] = btn;
      }
    }
  };

  Board.prototype.reset = function () {
    this.position = startPosition();
    this.moves = [];
    this.selected = null;
    this.render();
    this.onChange(this);
  };

  Board.prototype.undo = function () {
    if (!this.moves.length) return;
    var moves = this.moves.slice(0, -1);
    this.position = startPosition();
    this.moves = [];
    for (var i = 0; i < moves.length; i++) this.apply(moves[i].slice(0, 2), moves[i].slice(2, 4));
    this.selected = null;
    this.render();
    this.onChange(this);
  };

  Board.prototype.apply = function (from, to) {
    this.position[to] = this.position[from];
    delete this.position[from];
    this.moves.push(from + to);
  };

  Board.prototype.click = function (sq) {
    var piece = this.position[sq];
    if (this.selected === null) {
      if (piece) this.selected = sq;
    } else if (this.selected === sq) {
      this.selected = null;
    } else if (piece && isWhite(piece) === isWhite(this.position[this.selected])) {
      this.selected = sq; // same colour: switch selection
    } else {
      this.apply(this.selected, sq);
      this.selected = null;
      this.render();
      this.onChange(this);
      return;
    }
    this.render();
  };

  Board.prototype.render = function () {
    for (var sq in this.squares) {
      var btn = this.squares[sq];
      var piece = this.position[sq];
      btn.innerHTML = '';
      btn.classList.toggle('selected', sq === this.selected);
      if (piece) {
        var span = document.createElement('span');
        span.className = 'piece ' + (isWhite(piece) ? 'w' : 'b');
        span.textContent = GLYPH[piece.toLowerCase()] + '︎';
        btn.appendChild(span);
      }
      if (sq[1] === '1') addCoord(btn, 'file', sq[0]);
      if (sq[0] === 'a') addCoord(btn, 'rank', sq[1]);
      btn.setAttribute('aria-label', sq + (piece ? ', ' + (isWhite(piece) ? 'white ' : 'black ') + NAME[piece.toLowerCase()] : ''));
      btn.setAttribute('aria-pressed', sq === this.selected ? 'true' : 'false');
    }
  };

  function addCoord(btn, kind, text) {
    var c = document.createElement('span');
    c.className = 'coord ' + kind;
    c.textContent = text;
    btn.appendChild(c);
  }

  /** The secret string that gets turned into an encryption key. */
  Board.prototype.password = function () {
    return this.moves.join(' ');
  };

  Board.prototype.setDisabled = function (disabled) {
    for (var sq in this.squares) this.squares[sq].disabled = disabled;
  };

  window.ChessBoard = Board;
})();
