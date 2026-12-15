/* ============================================================
   totp.js — Two-Factor Authentication (RFC 6238, zero deps)
   · HMAC-SHA1 time-based one-time passwords (Google Authenticator)
   · 6 digits, 30-second window, ±1 step clock-skew tolerance
   · Base32 secret generation + otpauth:// URI
   ============================================================ */
'use strict';

const crypto = require('crypto');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(bytes) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function generateSecret(bytes) {
  return base32Encode(crypto.randomBytes(bytes || 20));
}

function hotp(secretBase32, counter) {
  const key = base32Decode(secretBase32);
  const buf = Buffer.alloc(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) {
    buf[i] = c & 255;
    c = Math.floor(c / 256);
  }
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code = ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, '0');
}

function totp(secretBase32, opts) {
  const step = (opts && opts.step) || 30;
  const digits = (opts && opts.digits) || 6;
  const counter = Math.floor(((opts && opts.now) || Date.now()) / 1000 / step);
  return hotp(secretBase32, counter).slice(-digits);
}

/* Vérifie le code sur la fenêtre courante + une fenêtre de chaque côté. */
function verify(secretBase32, code, opts) {
  const step = (opts && opts.step) || 30;
  const counter = Math.floor(((opts && opts.now) || Date.now()) / 1000 / step);
  const input = String(code || '').replace(/\D/g, '').slice(0, 6);
  if (!/^[0-9]{6}$/.test(input)) return false;
  for (let offset = -1; offset <= 1; offset++) {
    const c = counter + offset;
    if (c < 0) continue;
    const expected = hotp(secretBase32, c).slice(-((opts && opts.digits) || 6));
    // comparaison en temps constant
    const a = Buffer.from(expected);
    const b = Buffer.from(input);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  return false;
}

function otpauthUri(secretBase32, account, issuer) {
  const label = encodeURIComponent((issuer ? issuer + ':' : '') + account);
  return 'otpauth://totp/' + label +
    '?secret=' + secretBase32 +
    '&issuer=' + encodeURIComponent(issuer || 'ECommerceAdmin') +
    '&algorithm=SHA1&digits=6&period=30';
}

module.exports = { generateSecret, totp, verify, otpauthUri, base32Encode, base32Decode };
