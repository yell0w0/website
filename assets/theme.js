/*
 * theme.js: light/dark theme.
 * Loaded in <head> so the right colours apply before the page paints.
 * Uses your saved choice if you've clicked the toggle, otherwise your
 * device setting (and follows it if it changes).
 */
(function () {
  'use strict';

  var KEY = 'theme';
  var root = document.documentElement;
  var lightQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

  function saved() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function system() {
    return lightQuery && lightQuery.matches ? 'light' : 'dark';
  }
  function apply(theme) {
    root.setAttribute('data-theme', theme);
    var bg = '#1e2028'; // browser bar matches the grey top bar in both themes
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) metas[i].setAttribute('content', bg);
    updateButtons();
  }
  function updateButtons() {
    var label = root.getAttribute('data-theme') === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
    var buttons = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-label', label);
      buttons[i].setAttribute('title', label);
    }
  }

  apply(saved() || system());

  if (lightQuery && lightQuery.addEventListener) {
    lightQuery.addEventListener('change', function () { if (!saved()) apply(system()); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    apply(root.getAttribute('data-theme'));
    var buttons = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('click', function () {
        var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem(KEY, next); } catch (e) { /* private mode: still switch */ }
        apply(next);
      });
    }
  });
})();
