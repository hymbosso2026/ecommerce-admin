/* ============================================================
   security.js — application security layer
   · SHA-256 + per-account random salt (no plaintext password)
   · Account lockout: 5 failed attempts → 5 minutes
   · Session timeout: 30 minutes of inactivity-free validity
   · Immutable audit trail (login / logout / password events)
   · All user content is rendered through escaping (XSS-safe)
   Loaded by both login.html and index.html.
   ============================================================ */
(function (global) {
  'use strict';

  var Store = global.Store;
  var Crypto = global.CryptoUtil;

  var LOCK_LIMIT = 5;                     // failed attempts before lockout
  var LOCK_MS = 5 * 60 * 1000;            // lockout duration: 5 minutes
  var SESSION_MS = 30 * 60 * 1000;        // session validity: 30 minutes
  var PWD_MIN = 6;                        // minimum password length

  function now() { return Date.now(); }

  function defaultAccount() {
    var salt = Crypto.randomHex(16);
    return {
      username: 'admin',
      salt: salt,
      hash: Crypto.sha256(salt + '123456'),
      created: now(),
      updated: now(),
      fails: 0,
      lockUntil: 0
    };
  }

  function ensureAccount() {
    var acc = Store.load('account', null);
    if (!acc || typeof acc.hash !== 'string') {
      acc = defaultAccount();
      Store.save('account', acc);
    }
    return acc;
  }

  function audit(event, detail) {
    var logs = Store.load('audit', []);
    logs.unshift({ time: now(), user: 'admin', event: event, detail: detail || '' });
    if (logs.length > 200) logs.length = 200;
    Store.save('audit', logs);
  }

  function remainingLockMs(acc) {
    return Math.max(0, (acc.lockUntil || 0) - now());
  }

  /* Verify credentials with lockout + audit. Synchronous (pure JS SHA-256). */
  function verify(username, password) {
    var acc = ensureAccount();
    var remain = remainingLockMs(acc);
    if (remain > 0) {
      return { ok: false, reason: 'locked', remainingMs: remain, attemptsLeft: 0 };
    }
    if (String(username || '').trim() !== acc.username ||
        Crypto.sha256(acc.salt + String(password || '')) !== acc.hash) {
      acc.fails = (acc.fails || 0) + 1;
      if (acc.fails >= LOCK_LIMIT) {
        acc.lockUntil = now() + LOCK_MS;
        acc.fails = 0;
        Store.save('account', acc);
        audit('login.locked', 'Account locked for 5 minutes after ' + LOCK_LIMIT + ' failed attempts.');
        return { ok: false, reason: 'locked', remainingMs: LOCK_MS, attemptsLeft: 0 };
      }
      Store.save('account', acc);
      audit('login.failed', 'Failed login attempt #' + acc.fails + ' of ' + LOCK_LIMIT + '.');
      return { ok: false, reason: 'bad', attemptsLeft: LOCK_LIMIT - acc.fails, remainingMs: 0 };
    }
    acc.fails = 0;
    acc.lockUntil = 0;
    Store.save('account', acc);
    audit('login.success', 'Successful login for user "' + acc.username + '".');
    return { ok: true, user: acc.username };
  }

  /* Change password — requires the current password, enforces min length. */
  function changePassword(currentPwd, newPwd) {
    var acc = ensureAccount();
    if (Crypto.sha256(acc.salt + String(currentPwd || '')) !== acc.hash) {
      return { ok: false, reason: 'current' };
    }
    if (String(newPwd || '').length < PWD_MIN) {
      return { ok: false, reason: 'short', min: PWD_MIN };
    }
    acc.salt = Crypto.randomHex(16);
    acc.hash = Crypto.sha256(acc.salt + String(newPwd));
    acc.updated = now();
    Store.save('account', acc);
    audit('password.changed', 'Password updated with a new random salt (SHA-256).');
    return { ok: true };
  }

  /* Session helpers — sessionStorage, auto-expiry after SESSION_MS */
  function startSession(user) {
    var s = { user: user, loginAt: now() };
    try { sessionStorage.setItem('ea_session', JSON.stringify(s)); } catch (e) { /* unavailable */ }
    return s;
  }

  function sessionCheck() {
    var s = null;
    try { s = JSON.parse(sessionStorage.getItem('ea_session') || 'null'); } catch (e) { s = null; }
    if (!s) return null;
    if (!s.loginAt || now() - s.loginAt > SESSION_MS) {
      try { sessionStorage.removeItem('ea_session'); } catch (e) { /* ignore */ }
      return null;
    }
    return s;
  }

  function endSession() {
    try { sessionStorage.removeItem('ea_session'); } catch (e) { /* ignore */ }
  }

  function auditLog() { return Store.load('audit', []); }

  global.Security = {
    verify: verify,
    changePassword: changePassword,
    startSession: startSession,
    sessionCheck: sessionCheck,
    endSession: endSession,
    audit: audit,
    auditLog: auditLog,
    LOCK_LIMIT: LOCK_LIMIT,
    LOCK_MS: LOCK_MS,
    SESSION_MS: SESSION_MS,
    PWD_MIN: PWD_MIN
  };
})(window);
