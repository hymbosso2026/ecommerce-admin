/* ============================================================
   cinetpay.js — passerelle de paiement CinetPay (zéro dépendance)
   · Si les clés CINETPAY_APIKEY / CINETPAY_SITEID / CINETPAY_SECRET_KEY
     sont définies  -> VRAI paiement CinetPay (production ou sandbox selon
     l'activation côté CinetPay).
   · Sinon           -> SANDBOX INTERNE qui reproduit exactement le parcours
     réel : initialisation -> USSD push (#126#...) -> confirmation
     automatique -> statut PAYÉ. Aucun débit réel.
   · Tables SQLite `payments` : idempotent, webhook vérifié (x-token).
   ============================================================ */
'use strict';

const crypto = require('crypto');

const LIVE = !!(
  process.env.CINETPAY_APIKEY && process.env.CINETPAY_SITEID
);
const PROD = process.env.CINETPAY_PRODUCTION === '1' || process.env.CINETPAY_PRODUCTION === 'true';
const CONF = {
  apikey: process.env.CINETPAY_APIKEY || '',
  siteId: process.env.CINETPAY_SITEID || '',
  secretKey: process.env.CINETPAY_SECRET_KEY || '',
  notifyUrl: process.env.CINETPAY_NOTIFY_URL || '',
  /* v2 : sandbox par défaut, production avec CINETPAY_PRODUCTION=1.
     (ou surcharge explicite via CINETPAY_BASE_URL) */
  apiBase: process.env.CINETPAY_BASE_URL ||
    (PROD ? 'https://checkout.cinetpay.com/v2' : 'https://api-checkout.cinetpay.com/v2')
};

/* ---------- helpers génériques ---------- */
function httpPostJson(url, body) {
  const https = require('https');
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const u = new URL(url);
    const req = https.request({
      hostname: u.hostname,
      port: 443,
      path: u.pathname + u.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data)
      },
      timeout: 30000
    }, (res) => {
      let out = '';
      res.on('data', (c) => { out += c; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(out) }); }
        catch (e) { resolve({ status: res.statusCode, data: { raw: out } }); }
      });
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.on('error', reject);
    req.write(data);
    req.end(req);
  });
}

function txId() {
  return 'CP-' + new Date().getFullYear() + '-' +
    crypto.randomBytes(4).toString('hex').toUpperCase();
}

/* ---------- stockage SQLite (payments) ---------- */
function ensureTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS payments (
      id            TEXT PRIMARY KEY,
      order_id      TEXT NOT NULL,
      amount        REAL NOT NULL,
      currency      TEXT NOT NULL DEFAULT 'XAF',
      method        TEXT NOT NULL,
      phone         TEXT,
      status        TEXT NOT NULL DEFAULT 'PENDING',
      payment_url   TEXT,
      ussd_code     TEXT,
      gateway       TEXT NOT NULL DEFAULT 'sandbox',
      raw           TEXT,
      created_at    INTEGER NOT NULL,
      updated_at    INTEGER NOT NULL
    );
  `);
}

function insertPayment(db, p) {
  ensureTable(db);
  const now = Date.now();
  db.prepare(`
    INSERT INTO payments (id, order_id, amount, currency, method, phone, status,
                          payment_url, ussd_code, gateway, raw, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(p.id, p.orderId, p.amount, p.currency, p.method, p.phone, p.status,
         p.paymentUrl || null, p.ussdCode || null, p.gateway, JSON.stringify(p.raw || {}), now, now);
}

function updatePayment(db, id, patch) {
  const row = db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
  if (!row) return null;
  const p = {
    status: patch.status !== undefined ? patch.status : row.status,
    payment_url: patch.paymentUrl !== undefined ? patch.paymentUrl : row.payment_url,
    ussd_code: patch.ussdCode !== undefined ? patch.ussdCode : row.ussd_code,
    raw: patch.raw !== undefined ? JSON.stringify(patch.raw) : row.raw,
    updated_at: Date.now()
  };
  db.prepare(`
    UPDATE payments SET status = ?, payment_url = ?, ussd_code = ?, raw = ?, updated_at = ?
    WHERE id = ?
  `).run(p.status, p.payment_url, p.ussd_code, p.raw, p.updated_at, id);
  return db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
}

function findPayment(db, id) {
  ensureTable(db);
  return db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
}

function findPaymentByOrder(db, orderId) {
  ensureTable(db);
  return db.prepare('SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC').get(orderId);
}

function publicView(row) {
  if (!row) return null;
  return {
    id: row.id, orderId: row.order_id, amount: row.amount, currency: row.currency,
    method: row.method, status: row.status, paymentUrl: row.payment_url,
    ussdCode: row.ussd_code, gateway: row.gateway
  };
}

/* ---------- simulateur interne (même contrat que la vraie API) ---------- */
function sandboxInit(db, p) {
  const id = txId();
  insertPayment(db, {
    id: id, orderId: p.orderId, amount: p.amount, currency: p.currency,
    method: p.method, phone: p.phone, status: 'PENDING', gateway: 'sandbox',
    ussdCode: p.method === 'momo' ? '#126#12*10*' + p.phone + '*' + p.amount + '#'
                                  : '#144#1*1*' + p.phone + '*' + p.amount + '#',
    raw: { simulated: true, note: 'Sandbox interne — reproduit le parcours CinetPay sans débit réel.' }
  });
  console.log('[pay] sandbox :', id, p.method, p.amount, p.currency, p.phone);
  return {
    code: '201',
    data: {
      payment_token: id,
      payment_url: p.baseUrl + '/pay-demo/' + id,
      ussd_code: '#126#12*10*' + p.phone + '*' + p.amount + '#'
    }
  };
}

/* Simulation de l'utilisateur qui confirme sur son téléphone :
   après quelques secondes, la passerelle notifie le webhook
   => le statut passe ACCEPTED. */
function sandboxAutoConfirm(db, id, delayMs, onConfirm) {
  setTimeout(() => {
    try {
      updatePayment(db, id, { status: 'ACCEPTED', raw: { simulated: true, confirmed: Date.now() } });
      console.log('[pay] sandbox confirmé :', id);
      if (onConfirm) onConfirm(id);
    } catch (e) { console.error('[pay] sandbox erreur :', e.message); }
  }, delayMs || 9000);
}

/* ---------- vraie passerelle CinetPay ---------- */
async function liveInit(p) {
  const body = {
    apikey: CONF.apikey,
    site_id: CONF.siteId,
    transaction_id: txId(),
    amount: p.amount,
    currency: p.currency,
    description: p.description || ('Commande ' + p.orderId),
    notify_url: CONF.notifyUrl,
    return_url: p.baseUrl + '/shop.html',
    channels: p.method === 'momo' ? 'MOBILE_MONEY' : 'ALL',
    customer_name: p.customerName || '',
    customer_surname: '',
    customer_email: '',
    customer_phone_number: p.phone,
    customer_address: '',
    customer_city: 'Douala',
    customer_country: 'CM',
    customer_state: '',
    customer_zip_code: ''
  };
  return await httpPostJson(CONF.apiBase + '/payment', body);
}

async function liveCheckStatus(transactionId) {
  const body = {
    apikey: CONF.apikey,
    site_id: CONF.siteId,
    transaction_id: transactionId
  };
  return await httpPostJson(CONF.apiBase + '/payment/check', body);
}

/* Vérifie la signature du webhook CinetPay (x-token = HMAC-SHA256
   de la réponse sérialisée, signée par le secret key). */
function verifyWebhookSignature(body) {
  if (!CONF.secretKey) return false;
  try {
    const sorted = Object.keys(body).sort().reduce((acc, k) => {
      if (k !== 'x-token') acc[k] = body[k];
      return acc;
    }, {});
    const str = Object.values(sorted).map(v => String(v)).join('');
    const hmac = crypto.createHmac('sha256', CONF.secretKey).update(str).digest('hex');
    const given = String(body['x-token'] || '');
    return hmac.length > 0 && crypto.timingSafeEqual(
      Buffer.from(hmac.padEnd(given.length).slice(0, given.length)),
      Buffer.from(given.padEnd(hmac.length).slice(0, hmac.length))
    );
  } catch (e) { return false; }
}

module.exports = {
  LIVE: LIVE,
  CONF: CONF,
  ensureTable: ensureTable,
  insertPayment: insertPayment,
  updatePayment: updatePayment,
  findPayment: findPayment,
  findPaymentByOrder: findPaymentByOrder,
  publicView: publicView,
  sandboxInit: sandboxInit,
  sandboxAutoConfirm: sandboxAutoConfirm,
  liveInit: liveInit,
  liveCheckStatus: liveCheckStatus,
  verifyWebhookSignature: verifyWebhookSignature,
  txId: txId
};
