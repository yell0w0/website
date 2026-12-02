/*
 * vault-crypto.js — turns your moves into a key and encrypts/decrypts the vault.
 *
 * Everything here uses the browser's built-in Web Crypto API (crypto.subtle),
 * so there are no third-party libraries involved in the security.
 *
 * 1. Key derivation (PBKDF2-SHA256, 600,000 rounds):
 *    password ("e2e4 g8f6 ...") + random salt  ->  256-bit AES key
 *    The many rounds make each guess slow (~0.5 s), so trying millions of
 *    board positions takes an attacker far longer.
 *    The salt is random per save, so two vaults with the same moves still
 *    get different keys, and precomputed guess tables are useless.
 *
 * 2. Encryption (AES-256-GCM):
 *    key + random IV + your content  ->  ciphertext + authentication tag
 *    GCM also detects tampering and wrong keys: decrypting with the wrong
 *    moves fails outright instead of producing garbage.
 *
 * The salt, IV and iteration count are not secret; they are stored next to
 * the ciphertext in vault.json so the browser can redo the same steps.
 */
(function () {
  'use strict';

  var ITERATIONS = 600000;
  var enc = new TextEncoder();
  var dec = new TextDecoder();

  function toBase64(bytes) {
    var s = '';
    var CHUNK = 0x8000; // avoid call-stack limits on large files
    for (var i = 0; i < bytes.length; i += CHUNK) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(s);
  }

  function fromBase64(str) {
    var bin = atob(str);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function deriveKey(password, salt, iterations) {
    var baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: iterations },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /** Encrypt any JSON-able object. Returns the object to save as vault.json. */
  async function encryptVault(password, content) {
    var salt = crypto.getRandomValues(new Uint8Array(16));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var key = await deriveKey(password, salt, ITERATIONS);
    var plaintext = enc.encode(JSON.stringify(content));
    var ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, plaintext));
    return {
      format: 'chess-vault',
      version: 1,
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: ITERATIONS, salt: toBase64(salt) },
      cipher: { name: 'AES-GCM', iv: toBase64(iv) },
      data: toBase64(ciphertext)
    };
  }

  function WrongPasswordError() {
    this.name = 'WrongPasswordError';
    this.message = 'Wrong moves';
  }
  WrongPasswordError.prototype = Object.create(Error.prototype);

  /** Decrypt a vault.json object. Throws WrongPasswordError on wrong moves. */
  async function decryptVault(password, vault) {
    if (!vault || vault.format !== 'chess-vault' || vault.version !== 1) {
      throw new Error('This file is not a chess vault.');
    }
    var key = await deriveKey(password, fromBase64(vault.kdf.salt), vault.kdf.iterations);
    var plaintext;
    try {
      plaintext = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64(vault.cipher.iv) },
        key,
        fromBase64(vault.data)
      );
    } catch (e) {
      throw new WrongPasswordError();
    }
    return JSON.parse(dec.decode(plaintext));
  }

  window.VaultCrypto = {
    encryptVault: encryptVault,
    decryptVault: decryptVault,
    WrongPasswordError: WrongPasswordError,
    toBase64: toBase64,
    fromBase64: fromBase64
  };
})();
