/* ============================================================
   server.js — E-Commerce Admin · real backend (zero dependencies)
   · Static file server for the Vue 3 app + customer storefront
   · REST API backed by SQLite (db.js):
       POST   /api/login        { username, password } -> { ok, token, user, role }
       POST   /api/logout       (token) -> { ok }
       GET    /api/data         (token) -> { categories, products, orders }
       PUT    /api/data         (token, partial) -> { ok }   [admin, manager]
       GET    /api/audit        (token) -> [ events ]
       POST   /api/audit        (token, { event, detail }) -> { ok }
       POST   /api/password     (token, { current, next }) -> { ok }
       GET    /api/users        (token) -> [ users ]         [admin]
       POST   /api/users        (token, { username, password, role }) -> { ok }  [admin]
       PUT    /api/users        (token, { username, role?, password? }) -> { ok }[admin]
       DELETE /api/users        (token, { username }) -> { ok }            [admin]
       POST   /api/backup       (token) -> { ok, file }     [admin]
       GET    /api/backup       (token) -> [ files ]        [admin]
       GET    /api/backup/download?name=… (token)           [admin]
       POST   /api/order        (public, rate-limited) -> { ok, order }
       PATCH  /api/order        (token, { id, status })     [admin, manager, cashier]
   · Security server-side : salted SHA-256, lockout 5 essais/5 min,
     sessions 30 min (glissant), audit serveur, rate limiting par IP,
     SQL parametre, validation des entrees, roles (admin/manager/cashier/viewer),
     sauvegardes automatiques (14 conservees).
   Usage : node server.js [--reset]
   ============================================================ */
'use strict';

const http = require('http');
const https = require('https');
const net = require('net');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const dbMod = require('./db');
const totpMod = require('./totp');
const smtpMod = require('./smtp');
const payMod = require('./cinetpay');

/* ---------------- passerelle de paiement CinetPay ----------------
   LIVE  : les clés CINETPAY_* sont définies -> vrai paiement.
   SANDBOX (défaut) : aucune clé -> parcours complet simulé sans débit
   (mêmes statuts, même webhook, idempotent), parfait pour la démo. */
const PAY_BASE_URL = process.env.PAY_BASE_URL ||
  'https://ecommerce-admin-3hsr.onrender.com';

/* Marque la commande PAYÉE quand le paiement est confirmé (idempotent). */
function settlePaidPayment(payId, source) {
  const row = payMod.findPayment(db, payId);
  if (!row) return null;
  const order = dbMod.findOrder(db, row.order_id);
  if (!order) return null;
  const ref = payId;
  if (!order.paymentRef) {
    const updated = dbMod.markOrderPaid(db, row.order_id, ref, row.method);
    dbMod.audit(db, 'gateway', 'payment.settled', 'Payment ' + ref + ' (' + row.method + ', ' + source + ') confirmed for order ' + row.order_id + '.');
    notify({
      type: 'payment-receipt',
      to: (updated.phone || 'customer') + ' (' + (updated.customer || '') + ')',
      subject: 'Receipt for order ' + row.order_id + ' — ' + ref,
      body: 'Dear ' + (updated.customer || 'customer') + ',\n\nPayment received: ' + ref + '.\nMethod: ' + row.method + '.\nOrder ' + row.order_id + ' (¥' + updated.amount + ') is now PAID.\n\nThank you.\n— ' + dbMod.getSettings(db).company
    });
    console.log('[api] paiement confirmé :', row.method, ref, row.order_id, '(' + source + ')');
    return updated;
  }
  return order;
}

const ROOT = __dirname;
const PORT = process.env.PORT || 8080;
const RESET = process.argv.includes('--reset');

const SESSION_MS = 30 * 60 * 1000;   // 30 minutes
const LOCK_LIMIT = 5;
const LOCK_MS = 5 * 60 * 1000;
const PWD_MIN = 6;
const BODY_LIMIT = 2 * 1024 * 1024;  // 2 Mo
const BACKUP_DIR = path.join(ROOT, 'data', 'backups');
const BACKUP_KEEP = 14;
const BACKUP_EVERY_MS = 6 * 60 * 60 * 1000;  // 6 heures

const db = dbMod.open();
if (RESET) dbMod.reset(db);

/* ---------------- emails réels (multi-canal) ----------------
   Canal 1 (principal) : Brevo API sur HTTPS/443 — chiffré, jamais bloqué
   par les pare-feux de Render (les ports SMTP 587/465 y sont interdits).
   Canal 2 (secours)   : SMTP classique (Brevo 2525, Gmail 587, etc.).
   Canal 3 (garantie)  : boîte d'envoi interne — aucun message jamais perdu.
   Exemple : SMTP_HOST=smtp.gmail.com SMTP_PORT=587 SMTP_USER=moncompte@gmail.com
             SMTP_PASS="mot de passe d'application" node server.js           */
const SMTP = {
  host: process.env.SMTP_HOST || '',
  port: Number(process.env.SMTP_PORT) || 587,
  secure: process.env.SMTP_SECURE === '1' || process.env.SMTP_SECURE === 'true',
  user: process.env.SMTP_USER || '',
  pass: process.env.SMTP_PASS || '',
  from: process.env.SMTP_FROM || process.env.SMTP_USER || '',
  fromName: process.env.SMTP_FROM_NAME || ''
};
/* Règle Gmail : on ne peut envoyer qu'au nom du compte authentifié (sinon
   rejet 550). Si SMTP_FROM ≠ SMTP_USER, on force SMTP_USER automatiquement
   pour que l'envoi ne puisse jamais être refusé pour cette raison. */
if (SMTP.from && SMTP.user && SMTP.from.toLowerCase() !== SMTP.user.toLowerCase()) {
  console.warn('[smtp] SMTP_FROM (' + SMTP.from + ') differe de SMTP_USER (' + SMTP.user + ') — envoi force avec SMTP_USER (regle Gmail).');
  SMTP.from = SMTP.user;
}
const smtpConfigured = Boolean(SMTP.host && SMTP.user && SMTP.pass);

/* Brevo API (canal HTTPS, port 443 — autorisé partout, chiffré de bout en bout) */
const BREVO = {
  key: process.env.BREVO_API_KEY || ''
};
const brevoConfigured = Boolean(BREVO.key);

/* EmailJS (canal HTTPS, port 443 — envoie depuis Gmail, AUCUNE vérif téléphone) */
const EMAILJS = {
  serviceId: process.env.EMAILJS_SERVICE_ID || '',
  templateId: process.env.EMAILJS_TEMPLATE_ID || '',
  publicKey: process.env.EMAILJS_PUBLIC_KEY || '',
  privateKey: process.env.EMAILJS_PRIVATE_KEY || ''
};
const emailjsConfigured = Boolean(EMAILJS.serviceId && EMAILJS.templateId && EMAILJS.publicKey);

/* Résultat du dernier envoi (diagnostic temps réel) */
let lastSmtp = null; // { at, ok, to, via, error }

/* Détaille les erreurs agrégées (ex. AggregateError de TLS) pour le diagnostic */
function smtpErrMsg(err) {
  if (!err) return 'inconnu';
  if (err.name === 'AggregateError' && err.errors && err.errors.length) {
    return 'AggregateError[' + err.errors.map(function (e) { return (e && e.message) || String(e); }).join(' ; ') + ']';
  }
  return err.message || String(err);
}

/* Sonde la connectivité TCP vers le serveur SMTP (diagnostic) */
function tcpProbe(host, port, ms) {
  return new Promise(function (resolve) {
    var t0 = Date.now();
    var sock;
    try {
      sock = net.connect({ host: host, port: port });
    } catch (e) {
      return resolve({ host: host, port: port, result: 'fail', error: e.message });
    }
    sock.setTimeout(ms || 7000, function () { sock.destroy(); resolve({ host: host, port: port, result: 'timeout' }); });
    sock.once('connect', function () {
      var d = Date.now() - t0;
      sock.destroy();
      resolve({ host: host, port: port, result: 'ok', ms: d });
    });
    sock.once('error', function (e) { resolve({ host: host, port: port, result: 'fail', error: e.message }); });
  });
}

function extractEmail(s) {
  const m = String(s || '').match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  return m ? m[0] : '';
}

/* Canal 0 (principal) : EmailJS (HTTPS/443, expéditeur = votre Gmail). */
function emailjsSend(mail) {
  return new Promise(function (resolve, reject) {
    const payload = JSON.stringify({
      service_id: EMAILJS.serviceId,
      template_id: EMAILJS.templateId,
      user_id: EMAILJS.publicKey,
      ...(EMAILJS.privateKey ? { accessToken: EMAILJS.privateKey } : {}),
      template_params: {
        to_email: mail.to,
        subject: mail.subject || '',
        message: String(mail.body || '').replace(/\r?\n/g, '<br>')
      }
    });
    const req = https.request({
      hostname: 'api.emailjs.com',
      port: 443,
      path: '/api/v1.0/email/send',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      },
      timeout: 30000
    }, function (res) {
      let data = '';
      res.on('data', function (c) { data += c; });
      res.on('end', function () {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve({ ok: true, via: 'emailjs' });
        else reject(new Error('EmailJS ' + res.statusCode + ' : ' + data.slice(0, 400)));
      });
    });
    req.on('timeout', function () { req.destroy(new Error('EmailJS timeout')); });
    req.on('error', reject);
    req.end(payload);
  });
}

/* Canal 1 : Brevo API (HTTPS/443). Renvoie une promesse. */
function brevoSend(mail) {
  return new Promise(function (resolve, reject) {
    var payload = JSON.stringify({
      sender: { name: SMTP.fromName || 'NKWEMI Store', email: SMTP.from || SMTP.user },
      to: [{ email: mail.to }],
      subject: mail.subject || '',
      textContent: mail.body || ''
    });
    var req = https.request({
      hostname: 'api.brevo.com',
      port: 443,
      path: '/v3/smtp/email',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': BREVO.key,
        'Content-Length': Buffer.byteLength(payload)
      },
      timeout: 30000
    }, function (res) {
      var data = '';
      res.on('data', function (c) { data += c; });
      res.on('end', function () {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve({ ok: true, via: 'brevo-api' });
        else reject(new Error('Brevo API ' + res.statusCode + ' : ' + data.slice(0, 400)));
      });
    });
    req.on('timeout', function () { req.destroy(new Error('Brevo API timeout')); });
    req.on('error', reject);
    req.end(payload);
  });
}

/* notify() = boîte d'envoi interne (toujours, garantie) + envoi réel
   multi-canal : EmailJS d'abord, puis Brevo, puis SMTP, avec UNE tentative. */
function smtpDeliver(addr, rec, attempt) {
  const trySmtp = function () {
    return smtpMod.sendMail(SMTP, { to: addr, subject: rec.subject || '', body: rec.body || '' })
      .then(function (r) { return { ok: true, via: 'smtp' }; });
  };
  const tryBrevo = function () {
    return brevoSend({ to: addr, subject: rec.subject || '', body: rec.body || '' })
      .then(function (r) { return { ok: true, via: 'brevo-api' }; });
  };
  const doSend = function () {
    if (emailjsConfigured) return emailjsSend({ to: addr, subject: rec.subject || '', body: rec.body || '' });
    if (brevoConfigured) return tryBrevo();
    if (smtpConfigured) return trySmtp();
    return Promise.reject(new Error('aucun canal email configuré'));
  };
  doSend()
    .then(function (r) {
      lastSmtp = { at: Date.now(), ok: true, to: addr, via: r && r.via, error: null };
      dbMod.logFile('email', 'EMAIL OK (' + r.via + ') -> ' + addr + ' (' + (rec.type || 'info') + ')' + (attempt > 1 ? ' [apres ' + attempt + ' essais]' : ''));
    })
    .catch(function (err) {
      const msg = smtpErrMsg(err);
      dbMod.logFile('email', 'EMAIL FAIL ' + addr + ' (essai ' + attempt + ') : ' + msg);
      if (attempt < 2) setTimeout(function () { smtpDeliver(addr, rec, attempt + 1); }, 10000);
      else lastSmtp = { at: Date.now(), ok: false, to: addr, via: 'all', error: msg };
    });
}
function notify(rec) {
  const stored = dbMod.insertEmail(db, rec);
  if ((emailjsConfigured || brevoConfigured || smtpConfigured) && rec.to) {
    const addr = extractEmail(rec.to);
    if (addr) smtpDeliver(addr, rec, 1);
  }
  return stored;
}

/* ---------------- sauvegardes automatiques ---------------- */
function backupNow() {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const name = 'backup-' + stamp + '.db';
    fs.copyFileSync(path.join(ROOT, 'data', 'ecommerce.db'), path.join(BACKUP_DIR, name));
    const files = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith('backup-')).sort();
    while (files.length > BACKUP_KEEP) {
      fs.unlinkSync(path.join(BACKUP_DIR, files.shift()));
    }
    console.log('[backup] ' + name + ' (' + files.length + ' conservees)');
    return name;
  } catch (e) {
    console.warn('[backup] echec :', e.message);
    return null;
  }
}
backupNow();
setInterval(backupNow, BACKUP_EVERY_MS);

/* ---------------- rate limiting par IP ---------------- */
const rateBuckets = {};
// Derrière un reverse proxy (Nginx), on se fie à X-Forwarded-For uniquement
// si TRUST_PROXY=1. Nginx ajoute la vraie IP du client en DERNIÈRE position,
// ce qui empêche l'usurpation d'IP par le client.
const TRUST_PROXY = process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true';
function clientIp(req) {
  if (TRUST_PROXY && req.headers['x-forwarded-for']) {
    const parts = String(req.headers['x-forwarded-for']).split(',');
    const ip = parts[parts.length - 1].trim();
    if (ip) return ip;
  }
  return req.socket.remoteAddress || 'unknown';
}
function rateLimit(req, key, limit, windowMs) {
  const ip = clientIp(req);
  const now = Date.now();
  const bucketKey = key + '|' + ip;
  const bucket = rateBuckets[bucketKey] || (rateBuckets[bucketKey] = []);
  while (bucket.length && bucket[0] <= now - windowMs) bucket.shift();
  if (bucket.length >= limit) return false;
  bucket.push(now);
  if (bucket.length > 200) bucket.shift();
  return true;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

/* ---------------- HTTP helpers ---------------- */
/* En-têtes de sécurité appliqués à TOUTES les réponses (OWASP). */
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'X-XSS-Protection': '1; mode=block',
  'Content-Security-Policy':
    "default-src 'self'; " +
    "img-src 'self' data: blob:; " +
    "style-src 'self' 'unsafe-inline'; " +
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'; " +
    "connect-src 'self'; " +
    "font-src 'self' data:; " +
    "frame-ancestors 'none'; " +
    "base-uri 'self'; " +
    "form-action 'self'"
};

function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  }, SEC_HEADERS));
  res.end(body);
}

function readBody(req, cb) {
  let size = 0;
  const chunks = [];
  req.on('data', function (chunk) {
    size += chunk.length;
    if (size > BODY_LIMIT) {
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', function () {
    try {
      cb(null, JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
    } catch (e) {
      cb({ status: 400, message: 'Invalid JSON body.' }, null);
    }
  });
  req.on('error', function () {
    cb({ status: 413, message: 'Body too large.' }, null);
  });
}

function bearerToken(req) {
  const h = req.headers['authorization'] || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

/* Renvoie la session valide (avec renouvellement glissant) ou null. */
function auth(req) {
  const token = bearerToken(req);
  if (!token || token.length !== 64) return null;
  const row = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(dbMod.sha256(token));
  if (!row) return null;
  const now = Date.now();
  if (row.expires < now) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(row.token_hash);
    return null;
  }
  db.prepare('UPDATE sessions SET expires = ? WHERE token_hash = ?').run(now + SESSION_MS, row.token_hash);
  const user = db.prepare('SELECT role FROM users WHERE username = ?').get(row.username);
  return { username: row.username, role: user ? user.role : 'viewer' };
}

/* Renvoie true si le role a le droit, sinon 403 et false */
function guard(res, sess, roles) {
  if (!sess) { json(res, 401, { ok: false, reason: 'unauthorized' }); return false; }
  if (roles.indexOf(sess.role) < 0) { json(res, 403, { ok: false, reason: 'forbidden' }); return false; }
  return true;
}

/* ---------------- API : auth ---------------- */
function handleLogin(req, res, body) {
  if (!rateLimit(req, 'login', 10, 60 * 1000)) {
    return json(res, 429, { ok: false, reason: 'rate-limit' });
  }
  const username = String((body && body.username) || '').trim().slice(0, 60);
  const password = String((body && body.password) || '').slice(0, 200);
  if (!username || !password) {
    return json(res, 400, { ok: false, reason: 'empty' });
  }
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  const now = Date.now();
  if (!user) {
    return json(res, 200, { ok: false, reason: 'bad', attemptsLeft: null, remainingMs: 0 });
  }
  if (user.lock_until > now) {
    return json(res, 200, { ok: false, reason: 'locked', attemptsLeft: 0, remainingMs: user.lock_until - now });
  }
  if (dbMod.sha256(user.salt + password) !== user.hash) {
    let fails = user.fails + 1;
    let lockUntil = 0;
    let reason = 'bad';
    let attemptsLeft = LOCK_LIMIT - fails;
    if (fails >= LOCK_LIMIT) {
      lockUntil = now + LOCK_MS;
      fails = 0;
      reason = 'locked';
      attemptsLeft = 0;
      dbMod.audit(db, username, 'login.locked', 'Account locked for 5 minutes after ' + LOCK_LIMIT + ' failed attempts.');
    } else {
      dbMod.audit(db, username, 'login.failed', 'Failed login attempt #' + fails + ' of ' + LOCK_LIMIT + '.');
    }
    db.prepare('UPDATE users SET fails = ?, lock_until = ? WHERE username = ?').run(fails, lockUntil, username);
    return json(res, 200, { ok: false, reason: reason, attemptsLeft: attemptsLeft, remainingMs: reason === 'locked' ? LOCK_MS : 0 });
  }
  db.prepare('UPDATE users SET fails = 0, lock_until = 0 WHERE username = ?').run(username);
  /* Deuxième facteur (TOTP) — si activé, le mot de passe seul ne suffit plus. */
  if (user.totp_secret && user.totp_secret.length >= 16) {
    const code = String((body && body.code) || '').replace(/\D/g, '');
    if (!code) {
      return json(res, 200, { ok: false, reason: '2fa-required', twoFactor: true, username: username });
    }
    if (!totpMod.verify(user.totp_secret, code)) {
      dbMod.audit(db, username, 'login.2fa_failed', 'Failed two-factor authentication code.');
      return json(res, 200, { ok: false, reason: '2fa-bad', attemptsLeft: null, remainingMs: 0 });
    }
    dbMod.audit(db, username, 'login.2fa_ok', 'Two-factor authentication passed.');
  }
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token_hash, username, created, expires) VALUES (?,?,?,?)')
    .run(dbMod.sha256(token), username, now, now + SESSION_MS);
  dbMod.audit(db, username, 'login.success', 'Successful login (' + user.role + ').');
  console.log('[api] login OK :', username, '(' + user.role + ')');
  return json(res, 200, { ok: true, user: username, role: user.role, token: token, sessionMs: SESSION_MS });
}

function handleLogout(req, res) {
  const sess = auth(req);
  if (!sess) return json(res, 401, { ok: false, reason: 'unauthorized' });
  const token = bearerToken(req);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(dbMod.sha256(token));
  dbMod.audit(db, sess.username, 'logout', 'User logged out.');
  return json(res, 200, { ok: true });
}

/* ---------------- API : authentification a deux facteurs (TOTP) ---------------- */
function handle2faStatus(req, res) {
  const sess = auth(req);
  if (!sess) return json(res, 401, { ok: false, reason: 'unauthorized' });
  return json(res, 200, { ok: true, enabled: dbMod.getTotpSecret(db, sess.username).length >= 16 });
}

function handle2faSetup(req, res) {
  const sess = auth(req);
  if (!sess) return json(res, 401, { ok: false, reason: 'unauthorized' });
  if (dbMod.getTotpSecret(db, sess.username).length >= 16) {
    return json(res, 200, { ok: false, reason: 'already-enabled' });
  }
  const secret = totpMod.generateSecret();
  const settings = dbMod.getSettings(db);
  const uri = totpMod.otpauthUri(secret, sess.username, settings.company || 'E-Commerce Admin');
  dbMod.audit(db, sess.username, '2fa.setup', 'Two-factor setup started (code not yet verified).');
  return json(res, 200, { ok: true, secret: secret, otpauth: uri, account: sess.username });
}

function handle2faEnable(req, res, body) {
  const sess = auth(req);
  if (!sess) return json(res, 401, { ok: false, reason: 'unauthorized' });
  const secret = String((body && body.secret) || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  const code = String((body && body.code) || '').replace(/\D/g, '');
  if (secret.length < 16 || !/^[0-9]{6}$/.test(code)) {
    return json(res, 400, { ok: false, reason: 'bad-fields' });
  }
  if (!totpMod.verify(secret, code)) {
    return json(res, 200, { ok: false, reason: 'bad-code' });
  }
  dbMod.setTotpSecret(db, sess.username, secret);
  dbMod.audit(db, sess.username, '2fa.enabled', 'Two-factor authentication ENABLED (TOTP).');
  return json(res, 200, { ok: true });
}

function handle2faDisable(req, res, body) {
  const sess = auth(req);
  if (!sess) return json(res, 401, { ok: false, reason: 'unauthorized' });
  const secret = dbMod.getTotpSecret(db, sess.username);
  if (secret.length < 16) return json(res, 200, { ok: false, reason: 'not-enabled' });
  const code = String((body && body.code) || '').replace(/\D/g, '');
  if (!totpMod.verify(secret, code)) {
    return json(res, 200, { ok: false, reason: 'bad-code' });
  }
  dbMod.setTotpSecret(db, sess.username, '');
  dbMod.audit(db, sess.username, '2fa.disabled', 'Two-factor authentication DISABLED.');
  return json(res, 200, { ok: true });
}

/* ---------------- API : donnees ---------------- */
function handleGetData(req, res) {
  const sess = auth(req);
  if (!sess) return json(res, 401, { ok: false, reason: 'unauthorized' });
  return json(res, 200, { ok: true, data: dbMod.allData(db) });
}

function handlePutData(req, res, body) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin', 'manager'])) return;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json(res, 400, { ok: false, reason: 'bad-body' });
  }
  const keys = ['categories', 'products', 'orders'];
  let saved = 0;
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(body, key)) continue;
    const list = body[key];
    if (!Array.isArray(list)) return json(res, 400, { ok: false, reason: 'bad-' + key });
    if (list.length > 5000) return json(res, 400, { ok: false, reason: 'too-many-' + key });
    dbMod.replaceData(db, key, list);
    saved += 1;
  }
  if (saved === 0) return json(res, 400, { ok: false, reason: 'no-data' });
  dbMod.audit(db, sess.username, 'data.saved', 'Data updated on the server (' + keys.filter(k => body[k] !== undefined).join(', ') + ').');
  if (body.products && Array.isArray(body.products)) {
    const low = body.products.filter(p => (Number(p.stock) || 0) > 0 && (Number(p.stock) || 0) <= 5);
    for (const p of low.slice(0, 10)) {
      notify({
        type: 'low-stock',
        to: dbMod.getSettings(db).email,
        subject: 'Low stock alert — ' + p.name + ' (' + p.sku + ')',
        body: p.name + ' has only ' + p.stock + ' unit(s) left. Reorder point reached — please replenish soon.\nSKU: ' + p.sku + ' · Category: ' + p.categoryId
      });
    }
  }
  return json(res, 200, { ok: true, saved: saved });
}

/* ---------------- API : catalogue public (vitrine) ---------------- */
function handleCatalogGet(req, res) {
  if (!rateLimit(req, 'catalog', 60, 60 * 1000)) {
    return json(res, 429, { ok: false, reason: 'rate-limit' });
  }
  const all = dbMod.allData(db);
  return json(res, 200, { ok: true, categories: all.categories, products: all.products });
}

/* ---------------- API : commandes (vitrine) ---------------- */
function handleOrderCreate(req, res, body) {
  if (!rateLimit(req, 'order', 20, 60 * 1000)) {
    return json(res, 429, { ok: false, reason: 'rate-limit' });
  }
  const customer = String((body && body.customer) || '').slice(0, 120).trim();
  const phone = String((body && body.phone) || '').slice(0, 40).trim();
  const address = String((body && body.address) || '').slice(0, 300).trim();
  const payment = String((body && body.payment) || 'cash').slice(0, 40);
  const items = (body && Array.isArray(body.items)) ? body.items.slice(0, 100) : [];
  if (!customer || !phone || items.length === 0) {
    return json(res, 400, { ok: false, reason: 'missing-fields' });
  }
  let amount = 0;
  const lines = [];
  for (const it of items) {
    const id = String(it.id || '').slice(0, 60);
    const name = String(it.name || '').slice(0, 200);
    const price = Math.max(0, Number(it.price) || 0);
    const qty = Math.min(999, Math.max(1, Math.floor(Number(it.qty) || 1)));
    if (!id) continue;
    amount += price * qty;
    lines.push({ productId: id, productName: name, price: price, qty: qty });
  }
  if (lines.length === 0) return json(res, 400, { ok: false, reason: 'missing-fields' });
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const ts = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) +
    ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes());
  const id = 'DD' + now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) +
    String(Date.now()).slice(-6);
  /* Commande toujours créée "pending" : elle passe "paid" quand la passerelle
     confirme le paiement (POST /api/pay), comme dans un vrai commerce. */
  const status = 'pending';
  const order = {
    id: id, amount: Math.round(amount * 100) / 100, time: ts, status: status,
    customer: customer, phone: phone, address: address, payment: payment, items: lines
  };
  try {
    dbMod.insertOrder(db, order);
  } catch (e) {
    if (e && e.code === 'OUT_OF_STOCK') {
      dbMod.audit(db, 'customer', 'order.rejected', 'Order rejected — out of stock: ' + e.item.name + ' (available ' + e.item.available + ').');
      return json(res, 400, { ok: false, reason: 'out-of-stock', item: e.item });
    }
    throw e;
  }
  dbMod.audit(db, 'customer', 'order.created', 'Order ' + id + ' placed (' + customer + ', ¥' + order.amount + ').');
  notify({
    type: 'order-confirm',
    to: phone + ' (' + customer + ')',
    subject: 'Order ' + id + ' confirmed — thank you ' + customer + '!',
    body: 'Dear ' + customer + ',\n\nYour order ' + id + ' (' + lines.length + ' item(s), ¥' + order.amount + ') has been received.\nPayment: ' + payment + '.\n\nThank you for shopping with us.\n— ' + dbMod.getSettings(db).company
  });
  console.log('[api] commande client :', id, '¥' + order.amount);
  return json(res, 200, { ok: true, order: order });
}

/* ---------------- comptes clients (vitrine) ---------------- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9][0-9 ]{5,19}$/;
const CLIENT_SESSION_MS = 30 * 24 * 60 * 60 * 1000; /* 30 jours — compte mémorisé */

function clientFromReq(req) {
  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const row = dbMod.findClientSession(db, token);
  if (!row) return null;
  return dbMod.getAccount(db, row.account_id);
}

/* Inscription client : e-mail + téléphone uniques, mot de passe salé+hashé,
   code de confirmation envoyé par e-mail (boîte d'envoi, prête SMTP). */
function handleAuthRegister(req, res, body) {
  if (!rateLimit(req, 'register', 10, 60 * 1000)) return json(res, 429, { ok: false, reason: 'rate-limit' });
  const name = String((body && body.name) || '').trim().slice(0, 80);
  const email = String((body && body.email) || '').trim().toLowerCase().slice(0, 120);
  const phone = String((body && body.phone) || '').trim().slice(0, 40);
  const address = String((body && body.address) || '').trim().slice(0, 200);
  const password = String((body && body.password) || '');
  if (name.length < 2) return json(res, 400, { ok: false, reason: 'bad-name' });
  if (!EMAIL_RE.test(email)) return json(res, 400, { ok: false, reason: 'bad-email' });
  if (!PHONE_RE.test(phone)) return json(res, 400, { ok: false, reason: 'bad-phone' });
  if (password.length < 6) return json(res, 400, { ok: false, reason: 'bad-password' });
  const created = dbMod.createAccount(db, { name: name, email: email, phone: phone, address: address, password: password });
  if (!created.ok) return json(res, 409, created);
  const row = dbMod.findAccountByEmail(db, email);
  dbMod.audit(db, 'customer', 'account.register', 'New client account ' + email + ' (' + phone + ').');
  notify({
    type: 'verify-email',
    to: email + ' (' + name + ')',
    subject: 'Confirm your account — verification code',
    body: 'Dear ' + name + ',\n\nWelcome! Your verification code is ' + row.verify_code + '.\nEnter it in the shop to activate your account.\n\n— ' + dbMod.getSettings(db).company
  });
  console.log('[api] inscription client :', email);
  const resp = { ok: true, account: created.account };
  /* Démo locale (aucun canal e-mail configuré) : on renvoie le code
     pour que la vérification reste possible sans boîte mail.
     En production (EmailJS/Brevo/SMTP configurés), le code reste privé. */
  if (!emailjsConfigured && !brevoConfigured && !smtpConfigured) resp.demo_code = row.verify_code;
  return json(res, 200, resp);
}

function handleAuthVerify(req, res, body) {
  if (!rateLimit(req, 'verify', 10, 60 * 1000)) return json(res, 429, { ok: false, reason: 'rate-limit' });
  const email = String((body && body.email) || '').trim().toLowerCase();
  const code = String((body && body.code) || '').trim();
  if (!EMAIL_RE.test(email) || !code) return json(res, 400, { ok: false, reason: 'missing-fields' });
  const v = dbMod.verifyAccount(db, email, code);
  if (!v.ok) return json(res, 400, v);
  /* Connexion automatique après vérification (compte mémorisé 30 jours). */
  const token = crypto.randomBytes(32).toString('hex');
  dbMod.insertClientSession(db, token, v.account.id, Date.now() + CLIENT_SESSION_MS);
  dbMod.audit(db, 'customer', 'account.verified', 'Account ' + email + ' verified by e-mail code.');
  notify({
    type: 'welcome',
    to: email,
    subject: 'Welcome aboard ' + v.account.name + '!',
    body: 'Dear ' + v.account.name + ',\n\nYour account is now active. You can log in at any time and track your orders.\n\n— ' + dbMod.getSettings(db).company
  });
  return json(res, 200, { ok: true, token: token, account: v.account });
}

function handleAuthLogin(req, res, body) {
  if (!rateLimit(req, 'client-login', 10, 60 * 1000)) return json(res, 429, { ok: false, reason: 'rate-limit' });
  const email = String((body && body.email) || '').trim().toLowerCase();
  const password = String((body && body.password) || '');
  if (!email || !password) return json(res, 400, { ok: false, reason: 'missing-fields' });
  const r = dbMod.accountLogin(db, email, password);
  if (!r.ok) return json(res, 401, r);
  const token = crypto.randomBytes(32).toString('hex');
  dbMod.insertClientSession(db, token, r.account.id, Date.now() + CLIENT_SESSION_MS);
  dbMod.audit(db, 'customer', 'account.login', 'Client ' + email + ' logged in.');
  return json(res, 200, { ok: true, token: token, account: r.account });
}

function handleAuthLogout(req, res) {
  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (token) dbMod.deleteClientSession(db, token);
  return json(res, 200, { ok: true });
}

/* Compte courant + historique de commandes du client connecté. */
function handleAuthMe(req, res) {
  const account = clientFromReq(req);
  if (!account) return json(res, 401, { ok: false, reason: 'unauthorized' });
  return json(res, 200, { ok: true, account: account, orders: dbMod.findOrdersByPhone(db, account.phone) });
}

/* Le client confirme la réception de sa commande → statut "delivered"
   (visible par l'administrateur, e-mail de livraison envoyé). */
function handleAuthDeliver(req, res, body) {
  if (!rateLimit(req, 'deliver', 10, 60 * 1000)) return json(res, 429, { ok: false, reason: 'rate-limit' });
  const account = clientFromReq(req);
  if (!account) return json(res, 401, { ok: false, reason: 'unauthorized' });
  const orderId = String((body && body.orderId) || '').trim().slice(0, 60);
  if (!orderId) return json(res, 400, { ok: false, reason: 'missing-fields' });
  const order = dbMod.findOrder(db, orderId);
  if (!order) return json(res, 404, { ok: false, reason: 'not-found' });
  if (order.phone !== account.phone) return json(res, 403, { ok: false, reason: 'forbidden' });
  if (order.status === 'pending' || order.status === 'cancelled') {
    return json(res, 400, { ok: false, reason: 'bad-status', status: order.status });
  }
  const updated = dbMod.markOrderDelivered(db, orderId);
  dbMod.audit(db, 'customer', 'order.delivered', 'Client ' + account.email + ' confirmed delivery of ' + orderId + '.');
  notify({
    type: 'delivery-confirm',
    to: account.email + ' (' + account.name + ')',
    subject: 'Delivery confirmed — ' + orderId,
    body: 'Dear ' + account.name + ',\n\nYour order ' + orderId + ' (¥' + order.amount + ') was marked DELIVERED.\nThank you for your trust!\n\n— ' + dbMod.getSettings(db).company
  });
  console.log('[api] livraison confirmée :', orderId);
  return json(res, 200, { ok: true, order: updated });
}

/* Paiement — passerelle CinetPay.
   · Sans clés CINETPAY_*  -> sandbox interne : le parcours est identique au
     réel (USSD push, statut PENDING puis ACCEPTED, webhook), sans débit.
   · Avec clés            -> vrai CinetPay (initialisation + webhook x-token).
   Idempotent : un paiement confirmé ne re-marque jamais la commande deux fois. */
function handlePayCreate(req, res, body) {
  if (!rateLimit(req, 'pay', 10, 60 * 1000)) {
    return json(res, 429, { ok: false, reason: 'rate-limit' });
  }
  const orderId = String((body && body.orderId) || '').trim().slice(0, 60);
  const method = String((body && body.method) || 'momo').trim().slice(0, 40);
  const phone = String((body && body.phone) || '').trim().slice(0, 40);
  if (!orderId) return json(res, 400, { ok: false, reason: 'missing-fields' });
  if (['momo', 'om', 'card'].indexOf(method) < 0) {
    return json(res, 400, { ok: false, reason: 'bad-method' });
  }
  const existing = dbMod.findOrder(db, orderId);
  if (!existing) return json(res, 404, { ok: false, reason: 'not-found' });
  if (existing.paymentRef) {
    /* Déjà payé : réponse idempotente (même référence). */
    return json(res, 200, { ok: true, ref: existing.paymentRef, status: existing.status, order: existing });
  }
  const baseUrl = req.headers['x-forwarded-proto'] && req.headers['x-forwarded-host']
    ? req.headers['x-forwarded-proto'] + '://' + req.headers['x-forwarded-host']
    : PAY_BASE_URL;
  const p = {
    orderId: orderId,
    amount: Math.round(Number(existing.amount) || 0),
    currency: 'XAF',
    method: method,
    phone: phone,
    customerName: existing.customer || '',
    description: 'Commande ' + orderId,
    baseUrl: baseUrl
  };
  if (!payMod.LIVE) {
    /* ---- SANDBOX : même contrat que CinetPay, zéro débit ---- */
    const init = payMod.sandboxInit(db, p);
    const id = init.data.payment_token;
    payMod.sandboxAutoConfirm(db, id, 9000, function (pid) {
      settlePaidPayment(pid, 'sandbox-webhook');
    });
    return json(res, 200, {
      ok: true, gateway: 'sandbox', id: id, status: 'PENDING',
      ussdCode: init.data.ussd_code,
      paymentUrl: baseUrl + '/pay-demo/' + id
    });
  }
  /* ---- LIVE : vraie initialisation CinetPay ---- */
  payMod.liveInit(p).then(function (r) {
    if (r.status === 201 && r.data && r.data.code === '201') {
      const tx = r.data.data;
      payMod.insertPayment(db, {
        id: tx.transaction_id, orderId: orderId, amount: p.amount,
        currency: p.currency, method: method, phone: phone, status: 'PENDING',
        gateway: 'cinetpay', paymentUrl: tx.payment_url, raw: tx
      });
      return json(res, 200, {
        ok: true, gateway: 'cinetpay', id: tx.transaction_id, status: 'PENDING',
        paymentUrl: tx.payment_url
      });
    }
    console.error('[pay] CinetPay init échec :', r.status, JSON.stringify(r.data));
    return json(res, 502, { ok: false, reason: 'gateway-error', detail: r.data });
  }).catch(function (e) {
    console.error('[pay] CinetPay init erreur :', e.message);
    return json(res, 502, { ok: false, reason: 'gateway-unreachable' });
  });
}

function handlePayStatus(req, res, body) {
  const id = String((body && body.id) || '').trim().slice(0, 80);
  if (!id) return json(res, 400, { ok: false, reason: 'missing-fields' });
  const row = payMod.findPayment(db, id);
  if (!row) return json(res, 404, { ok: false, reason: 'not-found' });
  if (row.gateway === 'sandbox') {
    return json(res, 200, { ok: true, payment: payMod.publicView(row) });
  }
  /* LIVE : interroge CinetPay puis synchronise. */
  payMod.liveCheckStatus(id).then(function (r) {
    if (r.status === 200 && r.data && r.data.code === '00' && r.data.data) {
      const st = String(r.data.data.status || '').toUpperCase();
      const mapped = st === 'ACCEPTED' ? 'ACCEPTED' : (st === 'REFUSED' || st === 'CANCELLED' ? 'REFUSED' : 'PENDING');
      payMod.updatePayment(db, id, { status: mapped, raw: r.data.data });
      if (mapped === 'ACCEPTED') settlePaidPayment(id, 'live-poll');
      const fresh = payMod.findPayment(db, id);
      return json(res, 200, { ok: true, payment: payMod.publicView(fresh) });
    }
    return json(res, 502, { ok: false, reason: 'gateway-error' });
  }).catch(function (e) {
    console.error('[pay] CinetPay statut erreur :', e.message);
    return json(res, 502, { ok: false, reason: 'gateway-unreachable' });
  });
}

/* Webhook CinetPay : la passerelle notifie ici le changement de statut.
   Sécurité : vérification de la signature x-token (HMAC-SHA256 du secret). */
function handlePayWebhook(req, res, body) {
  if (!payMod.LIVE) return json(res, 403, { ok: false, reason: 'live-disabled' });
  if (!payMod.verifyWebhookSignature(body)) {
    dbMod.audit(db, 'gateway', 'payment.webhook.rejected', 'Webhook CinetPay rejeté — signature x-token invalide.');
    return json(res, 403, { ok: false, reason: 'bad-signature' });
  }
  const id = String(body.transaction_id || '').trim().slice(0, 80);
  const st = String(body.status || '').toUpperCase();
  if (!id) return json(res, 400, { ok: false, reason: 'missing-fields' });
  const row = payMod.findPayment(db, id);
  if (!row) return json(res, 404, { ok: false, reason: 'not-found' });
  const mapped = st === 'ACCEPTED' ? 'ACCEPTED' : (st === 'REFUSED' || st === 'CANCELLED' ? 'REFUSED' : 'PENDING');
  payMod.updatePayment(db, id, { status: mapped, raw: body });
  if (mapped === 'ACCEPTED') settlePaidPayment(id, 'live-webhook');
  return json(res, 200, { ok: true });
}

function handleOrderPatch(req, res, body) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin', 'manager', 'cashier'])) return;
  const id = String((body && body.id) || '').slice(0, 60);
  const status = String((body && body.status) || '').slice(0, 40);
  const allowed = ['paid', 'pending', 'shipped', 'completed', 'cancelled'];
  if (!id || allowed.indexOf(status) < 0) return json(res, 400, { ok: false, reason: 'bad-fields' });
  const order = dbMod.patchOrderStatus(db, id, status);
  if (!order) return json(res, 404, { ok: false, reason: 'not-found' });
  dbMod.audit(db, sess.username, 'order.status', 'Order ' + id + ' → ' + status + '.');
  if (status === 'paid' || status === 'completed') {
    notify({
      type: 'payment-receipt',
      to: (order.phone || 'customer') + ' (' + (order.customer || '') + ')',
      subject: 'Receipt for order ' + id,
      body: 'Dear ' + (order.customer || 'customer') + ',\n\nYour payment for order ' + id + ' (¥' + order.amount + ') has been received.\nStatus: ' + status + '.\n\nThank you.\n— ' + dbMod.getSettings(db).company
    });
  }
  return json(res, 200, { ok: true, order: order });
}

/* ---------------- API : parametres entreprise (TVA, factures) ---------------- */
function handleSettingsGet(req, res) {
  const sess = auth(req);
  if (!sess) return json(res, 401, { ok: false, reason: 'unauthorized' });
  return json(res, 200, { ok: true, settings: dbMod.getSettings(db), smtp: { configured: smtpConfigured, host: SMTP.host } });
}

function handleSettingsPut(req, res, body) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin'])) return;
  const s = body || {};
  const merged = dbMod.putSettings(db, {
    company: String(s.company || '').slice(0, 120),
    owner: String(s.owner || '').slice(0, 120),
    address: String(s.address || '').slice(0, 200),
    phone: String(s.phone || '').slice(0, 60),
    email: String(s.email || '').slice(0, 120),
    rc: String(s.rc || '').slice(0, 60),
    niu: String(s.niu || '').slice(0, 60),
    vatRate: Math.min(50, Math.max(0, Number(s.vatRate) || 0)),
    invoiceCounter: Math.max(0, Math.floor(Number(s.invoiceCounter) || 0)),
    currency: String(s.currency || 'FCFA').slice(0, 20)
  });
  dbMod.audit(db, sess.username, 'settings.saved', 'Company profile updated (VAT ' + merged.vatRate + '%).');
  return json(res, 200, { ok: true, settings: merged });
}

/* ---------------- API : diagnostic emails (admin) ---------------- */
/* Renvoie la fin du journal email du jour + le dernier résultat SMTP.
   Permet de vérifier en temps réel si les courriels partent vraiment. */
async function handleEmailLog(req, res) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin'])) return;
  let tail = [];
  try {
    const d = new Date();
    const name = 'email-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.log';
    const p = path.join(ROOT, 'data', 'logs', name);
    if (fs.existsSync(p)) {
      const lines = fs.readFileSync(p, 'utf8').split('\n').filter(Boolean);
      tail = lines.slice(-30);
    }
  } catch (e) {
    tail = ['lecture journal impossible : ' + e.message];
  }
  const probe = await Promise.all([
    tcpProbe('smtp.gmail.com', 587),
    tcpProbe('smtp.gmail.com', 465),
    tcpProbe('smtp-relay.brevo.com', 587),
    tcpProbe('smtp-relay.brevo.com', 2525),
    tcpProbe('smtp.sendgrid.net', 587),
    tcpProbe('api.resend.com', 443)
  ]);
  return json(res, 200, {
    ok: true,
    smtp: { configured: smtpConfigured, host: SMTP.host, port: SMTP.port, user: SMTP.user, from: SMTP.from },
    brevo: { configured: brevoConfigured },
    emailjs: { configured: emailjsConfigured },
    lastSmtp: lastSmtp,
    probe: probe,
    logTail: tail
  });
}

/* ---------------- API : clients (CRM) ---------------- */
function handleCustomersGet(req, res) {
  const sess = auth(req);
  if (!sess) return json(res, 401, { ok: false, reason: 'unauthorized' });
  return json(res, 200, { ok: true, customers: dbMod.listCustomers(db) });
}

function handleCustomersPost(req, res, body) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin', 'manager'])) return;
  const name = String((body && body.name) || '').trim().slice(0, 120);
  if (!name) return json(res, 400, { ok: false, reason: 'missing-fields' });
  const customer = {
    name: name,
    phone: String((body && body.phone) || '').trim().slice(0, 40),
    email: String((body && body.email) || '').trim().slice(0, 120),
    address: String((body && body.address) || '').trim().slice(0, 300),
    created: Date.now()
  };
  const id = dbMod.upsertCustomer(db, customer);
  dbMod.audit(db, sess.username, 'customer.created', 'Customer added: ' + name + '.');
  return json(res, 200, { ok: true, customer: Object.assign({ id: id }, customer) });
}

function handleCustomersPut(req, res, body) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin', 'manager'])) return;
  const id = String((body && body.id) || '').slice(0, 60);
  const name = String((body && body.name) || '').trim().slice(0, 120);
  if (!id || !name) return json(res, 400, { ok: false, reason: 'missing-fields' });
  const customers = dbMod.listCustomers(db);
  const existing = customers.find(c => c.id === id);
  if (!existing) return json(res, 404, { ok: false, reason: 'not-found' });
  const merged = Object.assign({}, existing, {
    name: name,
    phone: String((body && body.phone) || '').trim().slice(0, 40),
    email: String((body && body.email) || '').trim().slice(0, 120),
    address: String((body && body.address) || '').trim().slice(0, 300)
  });
  dbMod.upsertCustomer(db, merged);
  dbMod.audit(db, sess.username, 'customer.updated', 'Customer updated: ' + name + '.');
  return json(res, 200, { ok: true, customer: merged });
}

function handleCustomersDelete(req, res, body) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin', 'manager'])) return;
  const id = String((body && body.id) || '').slice(0, 60);
  if (!id) return json(res, 400, { ok: false, reason: 'missing-fields' });
  dbMod.deleteCustomer(db, id);
  dbMod.audit(db, sess.username, 'customer.deleted', 'Customer deleted: ' + id + '.');
  return json(res, 200, { ok: true });
}

/* ---------------- API : courriels (boite d'envoi simulee) ---------------- */
function handleEmailsGet(req, res) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin', 'manager'])) return;
  return json(res, 200, { ok: true, emails: dbMod.listEmails(db) });
}

function handleEmailsDelete(req, res) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin', 'manager'])) return;
  dbMod.clearEmails(db);
  dbMod.audit(db, sess.username, 'emails.cleared', 'Email outbox cleared.');
  return json(res, 200, { ok: true });
}

/* ---------------- API : upload d'images produits ---------------- */
function handleUpload(req, res, body) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin', 'manager'])) return;
  const data = String((body && body.data) || '');
  const m = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(data);
  if (!m) return json(res, 400, { ok: false, reason: 'bad-image' });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 40 || buf.length > 800 * 1024) {
    return json(res, 400, { ok: false, reason: 'image-size' });
  }
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const name = 'img-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.' + ext;
  const dir = path.join(ROOT, 'data', 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), buf);
  dbMod.audit(db, sess.username, 'product.image', 'Image uploaded: ' + name + ' (' + Math.round(buf.length / 1024) + ' KB).');
  return json(res, 200, { ok: true, url: '/data/uploads/' + name });
}

/* ---------------- API : utilisateurs (admin) ---------------- */
function handleUsersGet(req, res) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin'])) return;
  return json(res, 200, { ok: true, users: dbMod.listUsers(db) });
}

function handleUsersPost(req, res, body) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin'])) return;
  const username = String((body && body.username) || '').trim().slice(0, 60);
  const password = String((body && body.password) || '').slice(0, 200);
  const role = String((body && body.role) || 'viewer').slice(0, 20);
  if (!username || password.length < PWD_MIN) return json(res, 400, { ok: false, reason: 'bad-fields' });
  if (!/^[a-zA-Z0-9_.\-]{2,60}$/.test(username)) return json(res, 400, { ok: false, reason: 'bad-username' });
  if (dbMod.ROLES.indexOf(role) < 0) return json(res, 400, { ok: false, reason: 'bad-role' });
  const exists = db.prepare('SELECT 1 FROM users WHERE username = ?').get(username);
  if (exists) return json(res, 200, { ok: false, reason: 'exists' });
  dbMod.createUser(db, username, password, role);
  dbMod.audit(db, sess.username, 'user.created', 'Account "' + username + '" created with role ' + role + '.');
  return json(res, 200, { ok: true });
}

function handleUsersPut(req, res, body) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin'])) return;
  const username = String((body && body.username) || '').trim().slice(0, 60);
  const target = db.prepare('SELECT 1 FROM users WHERE username = ?').get(username);
  if (!target) return json(res, 404, { ok: false, reason: 'not-found' });
  const fields = {};
  if (body.role != null) {
    const role = String(body.role).slice(0, 20);
    if (dbMod.ROLES.indexOf(role) < 0) return json(res, 400, { ok: false, reason: 'bad-role' });
    if (username === sess.username && role !== 'admin') {
      return json(res, 400, { ok: false, reason: 'cant-demote-self' });
    }
    fields.role = role;
  }
  if (body.password) {
    if (String(body.password).length < PWD_MIN) return json(res, 400, { ok: false, reason: 'bad-password' });
    fields.password = String(body.password).slice(0, 200);
  }
  if (!fields.role && !fields.password) return json(res, 400, { ok: false, reason: 'no-fields' });
  dbMod.updateUser(db, username, fields);
  dbMod.audit(db, sess.username, 'user.updated', 'Account "' + username + '" updated.');
  return json(res, 200, { ok: true });
}

function handleUsersDelete(req, res, body) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin'])) return;
  const username = String((body && body.username) || '').trim().slice(0, 60);
  if (username === sess.username) return json(res, 400, { ok: false, reason: 'cant-delete-self' });
  const target = db.prepare('SELECT 1 FROM users WHERE username = ?').get(username);
  if (!target) return json(res, 404, { ok: false, reason: 'not-found' });
  dbMod.deleteUser(db, username);
  dbMod.audit(db, sess.username, 'user.deleted', 'Account "' + username + '" deleted.');
  return json(res, 200, { ok: true });
}

/* ---------------- API : sauvegardes (admin) ---------------- */
function handleBackupCreate(req, res) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin'])) return;
  const name = backupNow();
  if (!name) return json(res, 500, { ok: false, reason: 'backup-failed' });
  dbMod.audit(db, sess.username, 'backup.created', 'Manual backup ' + name + '.');
  return json(res, 200, { ok: true, file: name });
}

function handleBackupList(req, res) {
  const sess = auth(req);
  if (!guard(res, sess, ['admin'])) return;
  let files = [];
  try {
    files = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith('backup-')).sort().reverse()
      .map(f => {
        const st = fs.statSync(path.join(BACKUP_DIR, f));
        return { name: f, size: st.size, created: st.mtimeMs };
      });
  } catch (e) { /* pas encore de dossier */ }
  return json(res, 200, { ok: true, backups: files });
}

function handleBackupDownload(req, res) {
  const raw = req.url.split('?')[1] || '';
  const params = {};
  raw.split('&').forEach(function (kv) {
    const parts = kv.split('=');
    if (parts.length === 2) params[parts[0]] = decodeURIComponent(parts[1]);
  });
  let sess = auth(req);
  if (!sess && params.token && /^[0-9a-f]{64}$/.test(params.token)) {
    const row = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(dbMod.sha256(params.token));
    if (row && row.expires >= Date.now()) {
      const user = db.prepare('SELECT role FROM users WHERE username = ?').get(row.username);
      sess = { username: row.username, role: user ? user.role : 'viewer' };
    }
  }
  if (!guard(res, sess, ['admin'])) return;
  const name = String(params.name || '').trim();
  if (!/^backup-[0-9TZ\-]+\.db$/.test(name)) return json(res, 400, { ok: false, reason: 'bad-name' });
  const file = path.join(BACKUP_DIR, name);
  if (!file.startsWith(BACKUP_DIR) || !fs.existsSync(file)) {
    return json(res, 404, { ok: false, reason: 'not-found' });
  }
  res.writeHead(200, Object.assign({
    'Content-Type': 'application/octet-stream',
    'Content-Length': fs.statSync(file).size,
    'Content-Disposition': 'attachment; filename="' + name + '"'
  }, SEC_HEADERS));
  fs.createReadStream(file).pipe(res);
}

/* ---------------- API : audit & mot de passe ---------------- */
function handleAuditGet(req, res) {
  const sess = auth(req);
  if (!sess) return json(res, 401, { ok: false, reason: 'unauthorized' });
  return json(res, 200, { ok: true, logs: dbMod.auditLog(db, 200) });
}

function handleAuditPost(req, res, body) {
  const sess = auth(req);
  if (!sess) return json(res, 401, { ok: false, reason: 'unauthorized' });
  const event = String((body && body.event) || '').slice(0, 60);
  const detail = String((body && body.detail) || '').slice(0, 400);
  if (!event) return json(res, 400, { ok: false, reason: 'no-event' });
  dbMod.audit(db, sess.username, event, detail);
  return json(res, 200, { ok: true });
}

function handlePassword(req, res, body) {
  const sess = auth(req);
  if (!sess) return json(res, 401, { ok: false, reason: 'unauthorized' });
  const current = String((body && body.current) || '').slice(0, 200);
  const next = String((body && body.next) || '').slice(0, 200);
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(sess.username);
  if (!user) return json(res, 401, { ok: false, reason: 'unauthorized' });
  if (dbMod.sha256(user.salt + current) !== user.hash) {
    return json(res, 200, { ok: false, reason: 'current' });
  }
  if (next.length < PWD_MIN) {
    return json(res, 200, { ok: false, reason: 'short', min: PWD_MIN });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('UPDATE users SET salt = ?, hash = ?, updated = ? WHERE username = ?')
    .run(salt, dbMod.sha256(salt + next), Date.now(), sess.username);
  dbMod.audit(db, sess.username, 'password.changed', 'Password updated with a new random salt (SHA-256).');
  return json(res, 200, { ok: true });
}

/* Page de démo /pay-demo/:id — simule le push USSD MTN/Orange
   puis confirme automatiquement le paiement (sandbox uniquement). */
function servePayDemo(req, res, id) {
  if (payMod.LIVE) { res.writeHead(404); res.end('404'); return; }
  const row = payMod.findPayment(db, id);
  if (!row) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('404 Not Found'); return; }
  const brand = row.method === 'om'
    ? { name: 'Orange Money', color: '#ff7900', code: '#144#1*1*' + row.phone + '*' + row.amount + '#' }
    : { name: 'MTN Mobile Money', color: '#ffcb05', code: '#126#12*10*' + row.phone + '*' + row.amount + '#' };
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${brand.name} — Démonstration</title>
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: system-ui, Arial, sans-serif; background: #0f1a15; color: #eaf2ee;
       min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
.card { background: #16241e; border: 1px solid #2b4438; border-radius: 18px; padding: 32px 28px;
        width: min(420px, 100%); text-align: center; box-shadow: 0 20px 60px rgba(0,0,0,.5); }
.badge { display: inline-block; background: ${brand.color}; color: ${brand.color === '#ffcb05' ? '#14161a' : '#fff'};
         font-weight: 800; padding: 8px 18px; border-radius: 99px; font-size: 14px; margin-bottom: 18px; }
h1 { font-size: 20px; margin-bottom: 6px; }
.sub { color: #9db8ab; font-size: 13px; margin-bottom: 24px; }
.phone { background: #0c1512; border: 1px solid #2b4438; border-radius: 14px; padding: 18px;
         font-family: monospace; font-size: 15px; line-height: 2; text-align: left; }
.phone .dim { color: #5f7a6c; } .phone b { color: #fcd116; }
.ussd { font-size: 19px; font-weight: 800; color: #fcd116; margin: 8px 0; }
.status { display: flex; align-items: center; justify-content: center; gap: 10px; font-size: 14px; margin-top: 22px; }
.spin { width: 18px; height: 18px; border: 3px solid #2b4438; border-top-color: #fcd116;
        border-radius: 50%; animation: sp 0.8s linear infinite; }
@keyframes sp { to { transform: rotate(360deg); } }
.ok { color: #4ade80; font-weight: 800; font-size: 17px; }
.amount { font-size: 30px; font-weight: 900; color: #fcd116; }
footer { margin-top: 24px; font-size: 11px; color: #5f7a6c; }
</style></head><body>
<div class="card">
  <div class="badge">${brand.name} · MODE DÉMO</div>
  <h1>Demande de validation envoyée</h1>
  <div class="sub">Transaction ${row.id} · ${row.order_id}</div>
  <div class="amount">${row.amount.toLocaleString('fr-FR')} ${row.currency}</div>
  <div class="phone">
    <div class="dim">Composez pour confirmer :</div>
    <div class="ussd">${brand.code}</div>
    <div class="dim">puis validez avec votre code secret ${brand.name}.</div>
  </div>
  <div class="status" id="st"><span class="spin"></span> En attente de confirmation…</div>
  <footer>Aucun débit réel — cette page reproduit le parcours exact de la passerelle CinetPay.<br>
  Le statut se met à jour automatiquement.</footer>
</div>
<script>
setInterval(function () {
  fetch('/api/pay/status', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: '${row.id}' }) }).then(function (r) { return r.json(); }).then(function (d) {
    if (d && d.ok && d.payment && d.payment.status === 'ACCEPTED') {
      document.getElementById('st').innerHTML = '<span class="ok">✓ Paiement confirmé — merci !</span>';
      setTimeout(function () { window.close(); }, 4000);
    }
  }).catch(function () {});
}, 2000);
</script></body></html>`;
  res.writeHead(200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, SEC_HEADERS));
  res.end(html);
}

/* ---------------- static files ---------------- */
function serveStatic(req, res, urlPath) {
  if (urlPath === '/') urlPath = '/login.html';
  // Sensitive paths are never served: database, backups, server code, dotfiles.
  // Only /data/uploads (product images) stays public.
  const isUpload = /^\/data\/uploads\/[A-Za-z0-9._-]+$/.test(urlPath);
  const blocked = /^\/data(\/|$)|^\/server\.js$|^\/db\.js$|^\/node_modules(\/|$)|(^|\/)\./;
  if (!isUpload && blocked.test(urlPath)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }
  const file = path.normalize(path.join(ROOT, urlPath));
  if (!file.startsWith(ROOT)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(file, function (err, data) {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found'); return;
    }
    res.writeHead(200, Object.assign({
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'
    }, SEC_HEADERS));
    res.end(data);
  });
}

/* ---------------- router ---------------- */
const ROUTES = {
  'POST /api/login': handleLogin,
  'POST /api/logout': handleLogout,
  'GET /api/2fa/status': handle2faStatus,
  'POST /api/2fa/setup': handle2faSetup,
  'POST /api/2fa/enable': handle2faEnable,
  'POST /api/2fa/disable': handle2faDisable,
  'GET /api/data': handleGetData,
  'PUT /api/data': handlePutData,
  'GET /api/audit': handleAuditGet,
  'POST /api/audit': handleAuditPost,
  'POST /api/password': handlePassword,
  'GET /api/users': handleUsersGet,
  'POST /api/users': handleUsersPost,
  'PUT /api/users': handleUsersPut,
  'DELETE /api/users': handleUsersDelete,
  'POST /api/backup': handleBackupCreate,
  'GET /api/backup': handleBackupList,
  'GET /api/backup/download': handleBackupDownload,
  'GET /api/catalog': handleCatalogGet,
  'POST /api/order': handleOrderCreate,
  'PATCH /api/order': handleOrderPatch,
  'POST /api/pay': handlePayCreate,
  'POST /api/pay/status': handlePayStatus,
  'POST /api/pay/webhook': handlePayWebhook,
  'POST /api/auth/register': handleAuthRegister,
  'POST /api/auth/verify': handleAuthVerify,
  'POST /api/auth/login': handleAuthLogin,
  'POST /api/auth/logout': handleAuthLogout,
  'GET /api/auth/me': handleAuthMe,
  'POST /api/auth/confirm-delivery': handleAuthDeliver,
  'GET /api/settings': handleSettingsGet,
  'GET /api/email-log': handleEmailLog,
  'PUT /api/settings': handleSettingsPut,
  'GET /api/customers': handleCustomersGet,
  'POST /api/customers': handleCustomersPost,
  'PUT /api/customers': handleCustomersPut,
  'DELETE /api/customers': handleCustomersDelete,
  'GET /api/emails': handleEmailsGet,
  'DELETE /api/emails': handleEmailsDelete,
  'POST /api/upload': handleUpload
};

/* ---------------- journalisation des erreurs (fichier) ---------------- */
process.on('uncaughtException', function (e) {
  dbMod.logFile('server', 'UNCAUGHT: ' + (e && e.stack ? e.stack : String(e)));
  console.error('[server] uncaught exception:', e);
});
process.on('unhandledRejection', function (r) {
  dbMod.logFile('server', 'UNHANDLED REJECTION: ' + String(r && (r.stack || r)));
  console.error('[server] unhandled rejection:', r);
});

http.createServer(function (req, res) {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath.startsWith('/pay-demo/')) {
    return servePayDemo(req, res, urlPath.slice('/pay-demo/'.length));
  }
  if (urlPath.startsWith('/api/')) {
    const handler = ROUTES[req.method + ' ' + urlPath];
    if (!handler) return json(res, 404, { ok: false, reason: 'not-found' });
    if (req.method === 'GET') return handler(req, res);
    return readBody(req, function (err, body) {
      if (err) return json(res, err.status, { ok: false, reason: 'bad-body', message: err.message });
      return handler(req, res, body);
    });
  }
  serveStatic(req, res, urlPath);
}).listen(PORT, function () {
  console.log('==============================================');
  console.log('  E-Commerce Admin — serveur actif (v3.3)');
  console.log('  Frontend : http://localhost:' + PORT + '/login.html');
  console.log('  Boutique  : http://localhost:' + PORT + '/shop.html');
  console.log('  API       : http://localhost:' + PORT + '/api/...');
  console.log('  Comptes   : admin/123456 · manager/manager123 · cashier/cashier123 · viewer/viewer123');
  console.log('  Base      : data/ecommerce.db (SQLite) — sauvegardes auto 14j');
  console.log('  Securite  : 2FA TOTP · CSP · limite de debit · audit fichier');
  console.log('==============================================');
  dbMod.logFile('server', 'START pid=' + process.pid + ' port=' + PORT + ' node=' + process.version);
});
