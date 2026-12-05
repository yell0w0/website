/*
 * app.js — wires the board, the crypto and the page together.
 *
 * Views:
 *   lock-view     the chessboard (unlock, or set a new position)
 *   content-view  your decrypted notes and files
 *   edit-view     edit notes/files, then encrypt & download vault.json
 *
 * Nothing ever leaves your browser. "Saving" means downloading a new
 * vault.json which you then upload to the site's repository yourself.
 */
(function () {
  'use strict';

  var MIN_MOVES = 6;
  var RECOMMENDED_MOVES = 8;
  var SIZE_WARN_BYTES = 25 * 1024 * 1024;

  var $ = function (id) { return document.getElementById(id); };

  var state = {
    mode: 'unlock',      // 'unlock' | 'set1' | 'set2'
    after: null,         // 'create' | 'change' — what happens after setting a position
    pending: null,       // first entry of a new position, waiting for confirmation
    password: null,      // the moves string, kept in memory only while unlocked
    prevPassword: null,  // the old moves while a position change is unsaved
    content: null,       // { notes, files: [{name, type, size, data}], updated }
    vault: null,         // a vault loaded from a file or just saved this session
    draftFiles: [],
    dirty: false
  };

  var board = new window.ChessBoard($('board'), { onChange: updateMoveCount });

  // ---------------------------------------------------------------- helpers

  function show(view) {
    ['lock-view', 'content-view', 'edit-view'].forEach(function (id) { $(id).hidden = id !== view; });
    window.scrollTo(0, 0);
  }

  function setStatus(el, msg, isError) {
    el.textContent = msg || '';
    el.classList.toggle('error', !!isError);
  }

  function updateMoveCount(b) {
    var n = (b || board).moves.length;
    $('move-count').textContent = n === 0 ? 'No moves yet' : n + (n === 1 ? ' move' : ' moves');
    $('undo-btn').disabled = n === 0;
  }

  function formatBytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }

  function setBusy(busy) {
    board.setDisabled(busy);
    ['undo-btn', 'reset-btn', 'primary-btn', 'cancel-btn', 'save-btn', 'change-pos-btn', 'edit-cancel-btn'].forEach(function (id) {
      $(id).disabled = busy;
    });
    if (!busy) updateMoveCount();
  }

  async function loadVaultFromSite() {
    try {
      var res = await fetch('vault.json', { cache: 'no-store' });
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      return null; // e.g. opened as a local file (file://), where fetch is blocked
    }
  }

  // ------------------------------------------------------------ board modes

  function setMode(mode) {
    state.mode = mode;
    board.reset();
    var title = $('board-title'), hint = $('board-hint'), primary = $('primary-btn');
    $('cancel-btn').hidden = mode === 'unlock';
    $('more').hidden = mode !== 'unlock';
    if (mode === 'unlock') {
      title.textContent = 'Vault';
      hint.textContent = 'Play your secret moves, then press Unlock.';
      primary.textContent = 'Unlock';
    } else if (mode === 'set1') {
      title.textContent = 'Choose your secret moves';
      hint.textContent = 'Move pieces anywhere (no chess rules needed). Use at least ' + MIN_MOVES +
        ' moves; ' + RECOMMENDED_MOVES + '+ is better. Avoid well-known openings. Then press Next.';
      primary.textContent = 'Next';
    } else if (mode === 'set2') {
      title.textContent = 'Confirm your secret moves';
      hint.textContent = 'Play exactly the same moves again, in the same order.';
      primary.textContent = 'Confirm';
    }
  }

  async function onPrimary() {
    var status = $('lock-status');
    var pw = board.password();

    if (state.mode === 'unlock') {
      if (!pw) return setStatus(status, 'Make some moves first.', true);
      setBusy(true);
      setStatus(status, 'Checking…');
      var vault = state.vault || await loadVaultFromSite();
      if (!vault) {
        setBusy(false);
        return setStatus(status, 'There is no vault.json on this site yet. Open "More options" to create one.', true);
      }
      try {
        var content = await window.VaultCrypto.decryptVault(pw, vault);
        state.password = pw;
        state.content = normalizeContent(content);
        state.vault = vault;
        setStatus(status, '');
        setBusy(false);
        showContent();
      } catch (e) {
        setBusy(false);
        board.reset();
        if (e instanceof window.VaultCrypto.WrongPasswordError) setStatus(status, 'Not quite. Try again.', true);
        else setStatus(status, e.message || 'Could not read the vault.', true);
      }
      return;
    }

    if (state.mode === 'set1') {
      if (board.moves.length < MIN_MOVES) {
        return setStatus(status, 'Use at least ' + MIN_MOVES + ' moves (you have ' + board.moves.length + ').', true);
      }
      state.pending = pw;
      setStatus(status, board.moves.length < RECOMMENDED_MOVES ? 'OK, though ' + RECOMMENDED_MOVES + '+ moves would be stronger.' : '');
      setMode('set2');
      return;
    }

    if (state.mode === 'set2') {
      if (pw !== state.pending) {
        state.pending = null;
        setMode('set1');
        return setStatus(status, "That didn't match. Let's start again.", true);
      }
      state.pending = null;
      state.password = pw;
      setStatus(status, '');
      if (state.after === 'create') {
        state.content = { notes: '', files: [] };
        openEditor('Position set. Add your notes and files, then press "Encrypt & download".');
      } else {
        state.dirty = true;
        openEditor('New position set. Press "Encrypt & download" to save the vault with it.', true);
      }
    }
  }

  function onCancelSetting() {
    setStatus($('lock-status'), '');
    state.pending = null;
    if (state.after === 'change') {
      openEditor(null, true);
    } else {
      setMode('unlock');
    }
  }

  function normalizeContent(c) {
    return {
      notes: (c && typeof c.notes === 'string') ? c.notes : '',
      files: (c && Array.isArray(c.files)) ? c.files : [],
      updated: c && c.updated
    };
  }

  // ---------------------------------------------------------- content view

  var objectUrls = [];
  function revokeUrls() { objectUrls.forEach(URL.revokeObjectURL); objectUrls = []; }

  function fileUrl(f) {
    var blob = new Blob([window.VaultCrypto.fromBase64(f.data)], { type: f.type || 'application/octet-stream' });
    var url = URL.createObjectURL(blob);
    objectUrls.push(url);
    return url;
  }

  function showContent(notice) {
    revokeUrls();
    var c = state.content;
    var html = window.renderMarkdown(c.notes);
    $('notes').innerHTML = html || '<p class="empty">Nothing here yet. Press Edit to add notes or files.</p>';

    var list = $('attachments');
    list.innerHTML = '';
    c.files.forEach(function (f) {
      var li = document.createElement('li');
      var left = document.createElement('div');
      var url = fileUrl(f);
      var a = document.createElement('a');
      a.href = url;
      a.download = f.name;
      a.textContent = f.name;
      left.appendChild(a);
      if (/^image\//.test(f.type)) {
        var img = document.createElement('img');
        img.src = url;
        img.alt = f.name;
        left.appendChild(img);
      }
      var meta = document.createElement('span');
      meta.className = 'file-meta';
      meta.textContent = formatBytes(f.size || 0);
      li.appendChild(left);
      li.appendChild(meta);
      list.appendChild(li);
    });
    $('attachments-wrap').hidden = c.files.length === 0;
    $('updated').textContent = c.updated ? 'Last saved ' + new Date(c.updated).toLocaleString() : '';

    var n = $('save-notice');
    n.hidden = !notice;
    n.innerHTML = notice || '';
    show('content-view');
  }

  function lock() {
    if (state.dirty && !confirm('You have unsaved changes. Lock anyway?')) return;
    revokeUrls();
    state.password = null;
    state.prevPassword = null;
    state.content = null;
    state.dirty = false;
    $('notes').innerHTML = '';
    $('attachments').innerHTML = '';
    setMode('unlock');
    setStatus($('lock-status'), 'Locked.');
    show('lock-view');
  }

  // --------------------------------------------------------------- editor

  function openEditor(notice, keepDraft) {
    if (!keepDraft) {
      $('notes-input').value = state.content.notes;
      state.draftFiles = state.content.files.slice();
    }
    var n = $('edit-notice');
    n.hidden = !notice;
    n.textContent = notice || '';
    setStatus($('edit-status'), '');
    renderDraftFiles();
    show('edit-view');
  }

  function renderDraftFiles() {
    var list = $('edit-files');
    list.innerHTML = '';
    var total = 0;
    state.draftFiles.forEach(function (f, i) {
      total += f.size || 0;
      var li = document.createElement('li');
      var name = document.createElement('span');
      name.textContent = f.name + ' ';
      var meta = document.createElement('span');
      meta.className = 'file-meta';
      meta.textContent = formatBytes(f.size || 0);
      name.appendChild(meta);
      var rm = document.createElement('button');
      rm.type = 'button';
      rm.textContent = 'Remove';
      rm.addEventListener('click', function () {
        state.draftFiles.splice(i, 1);
        state.dirty = true;
        renderDraftFiles();
      });
      li.appendChild(name);
      li.appendChild(rm);
      list.appendChild(li);
    });
    var info = state.draftFiles.length ? 'Total: ' + formatBytes(total) + '.' : 'No files.';
    if (total > SIZE_WARN_BYTES) info += ' That is large: the vault downloads in full every time you unlock. Consider keeping big files elsewhere.';
    $('size-info').textContent = info;
  }

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () {
        resolve({
          name: file.name,
          type: file.type || 'application/octet-stream',
          size: file.size,
          data: window.VaultCrypto.toBase64(new Uint8Array(r.result))
        });
      };
      r.onerror = function () { reject(r.error); };
      r.readAsArrayBuffer(file);
    });
  }

  async function onAddFiles(e) {
    var files = Array.prototype.slice.call(e.target.files || []);
    e.target.value = '';
    for (var i = 0; i < files.length; i++) {
      state.draftFiles.push(await readFile(files[i]));
    }
    if (files.length) state.dirty = true;
    renderDraftFiles();
  }

  function download(obj, filename) {
    var blob = new Blob([JSON.stringify(obj)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  async function onSave() {
    var status = $('edit-status');
    setBusy(true);
    setStatus(status, 'Encrypting…');
    try {
      var content = {
        notes: $('notes-input').value,
        files: state.draftFiles.slice(),
        updated: new Date().toISOString()
      };
      var vault = await window.VaultCrypto.encryptVault(state.password, content);
      download(vault, 'vault.json');
      state.content = content;
      state.vault = vault; // so Lock → Unlock in this tab uses the new version
      state.dirty = false;
      state.prevPassword = null;
      state.after = null;
      setBusy(false);
      showContent('<strong>vault.json downloaded.</strong> Upload it to the root of your website repository ' +
        '(replacing the old one) to publish this version. Until then the live site still has the previous version.');
    } catch (e) {
      setBusy(false);
      setStatus(status, 'Could not encrypt: ' + (e.message || e), true);
    }
  }

  function onEditCancel() {
    if (state.dirty && !confirm('Discard your changes?')) return;
    state.dirty = false;
    state.draftFiles = [];
    if (state.after === 'create') return lock();
    // Cancelled after "Change position": go back to the old moves.
    if (state.prevPassword) { state.password = state.prevPassword; state.prevPassword = null; }
    state.after = null;
    showContent();
  }

  // ---------------------------------------------------------- open a file

  function onOpenFile(e) {
    var file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var v = JSON.parse(r.result);
        if (v.format !== 'chess-vault') throw new Error();
        state.vault = v;
        setStatus($('lock-status'), 'Loaded "' + file.name + '". Play your moves to unlock it.');
      } catch (err) {
        setStatus($('lock-status'), 'That file is not a vault.json.', true);
      }
    };
    r.readAsText(file);
  }

  // ---------------------------------------------------------------- wiring

  $('primary-btn').addEventListener('click', onPrimary);
  $('undo-btn').addEventListener('click', function () { board.undo(); });
  $('reset-btn').addEventListener('click', function () { board.reset(); setStatus($('lock-status'), ''); });
  $('cancel-btn').addEventListener('click', onCancelSetting);

  $('create-btn').addEventListener('click', function () {
    state.after = 'create';
    $('more').open = false;
    setStatus($('lock-status'), '');
    setMode('set1');
  });
  $('open-file-btn').addEventListener('click', function () { $('open-file-input').click(); });
  $('open-file-input').addEventListener('change', onOpenFile);

  $('edit-btn').addEventListener('click', function () { state.after = null; openEditor(); });
  $('lock-btn').addEventListener('click', lock);

  $('notes-input').addEventListener('input', function () { state.dirty = true; });
  $('add-files-btn').addEventListener('click', function () { $('add-files-input').click(); });
  $('add-files-input').addEventListener('change', onAddFiles);
  $('save-btn').addEventListener('click', onSave);
  $('edit-cancel-btn').addEventListener('click', onEditCancel);
  $('change-pos-btn').addEventListener('click', function () {
    state.after = 'change';
    if (!state.prevPassword) state.prevPassword = state.password;
    setStatus($('lock-status'), '');
    setMode('set1');
    show('lock-view');
  });

  window.addEventListener('beforeunload', function (e) {
    if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
  });

  if (!window.crypto || !window.crypto.subtle) {
    setStatus($('lock-status'), 'This browser can’t do encryption here. Use the https:// version of the site.', true);
    $('primary-btn').disabled = true;
  }

  setMode('unlock');

  // Say so up front when the site has no vault yet.
  loadVaultFromSite().then(function (v) {
    if (!v && !state.vault && state.mode === 'unlock') {
      $('board-hint').textContent = 'No vault has been set up yet. Create one below.';
      $('more').open = true;
    }
  });
})();
