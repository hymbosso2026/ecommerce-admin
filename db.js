/* ============================================================
   db.js — server-side database (SQLite via node:sqlite, zero deps)
   Tables: users, sessions, categories, products, orders, audit,
           customers, settings, emails
   Seeds the exact same demo dataset as js/data.js (first run).
   Usage:  const db = require('./db').open();  db.reset() re-seeds.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = path.join(__dirname, 'data', 'ecommerce.db');
const ACCOUNT_LOCK_MS = 5 * 60 * 1000;

/* ---------------- seed dataset (same as js/data.js) ---------------- */
const YEAR = 2026;

const SKU_PREFIX = {
  c01: 'ELC', c02: 'CLT', c03: 'FNB', c04: 'HML',
  c05: 'BTY', c06: 'SPT', c07: 'BOK', c08: 'TOY'
};

function P(id, name, cat, o, d, st, cost, lead, desc) {
  return {
    id: id, name: name, categoryId: cat,
    originalPrice: o, discountPrice: d, stock: st,
    cost: cost, leadDays: lead, description: desc,
    sku: (SKU_PREFIX[cat] || 'GEN') + '-' + id.slice(1),
    image: ''
  };
}

const CATEGORIES = [
  { id: 'c01', name: 'Electronics' },
  { id: 'c02', name: 'Clothing' },
  { id: 'c03', name: 'Food & Beverage' },
  { id: 'c04', name: 'Home & Living' },
  { id: 'c05', name: 'Beauty' },
  { id: 'c06', name: 'Sports' },
  { id: 'c07', name: 'Books' },
  { id: 'c08', name: 'Toys' }
];

const PRODUCTS = [
  P('p0001', 'Wireless Noise-Cancelling Headphones', 'c01', 1299, 899, 120, 520, 10, 'Over-ear headphones with active noise cancelling, 40h battery life and hi-res audio.'),
  P('p0002', 'Smart Watch Pro', 'c01', 1599, 1299, 86, 780, 12, 'AMOLED display, GPS, heart-rate monitoring and 14-day battery life.'),
  P('p0003', 'Mechanical Keyboard RGB', 'c01', 599, 429, 200, 240, 8, 'Hot-swappable switches, per-key RGB lighting and aluminum frame.'),
  P('p0004', '4K Action Camera', 'c01', 2199, 1799, 54, 1150, 14, 'Waterproof 4K/60fps camera with electronic stabilisation.'),
  P('p0005', 'Portable Bluetooth Speaker', 'c01', 399, 299, 160, 165, 6, 'IPX7 waterproof speaker with 360\u00b0 sound and 20h playtime.'),
  P('p0006', '10000mAh Power Bank', 'c01', 199, 129, 300, 72, 5, 'Ultra-slim power bank with 22.5W fast charging and dual ports.'),
  P('p0007', "Men's Cotton Oxford Shirt", 'c02', 299, 199, 150, 105, 7, 'Classic-fit oxford shirt in breathable 100% cotton.'),
  P('p0008', "Women's Wool Coat", 'c02', 999, 759, 60, 430, 12, 'Elegant mid-length coat in double-faced wool blend.'),
  P('p0009', 'Classic Denim Jacket', 'c02', 599, 459, 90, 260, 9, 'Timeless denim jacket, stone-washed and garment-dyed.'),
  P('p0010', 'Running Sneakers', 'c02', 699, 539, 110, 300, 10, 'Lightweight running shoes with responsive foam cushioning.'),
  P('p0011', 'Casual Hoodie', 'c02', 259, 189, 140, 98, 6, 'Soft fleece-lined hoodie with kangaroo pocket.'),
  P('p0012', 'Yunnan Arabica Coffee Beans 500g', 'c03', 129, 89, 400, 48, 5, 'Medium-roast single-origin beans with floral, fruity notes.'),
  P('p0013', 'Handmade Matcha Set', 'c03', 199, 159, 80, 85, 8, 'Ceremonial-grade matcha with bamboo whisk and bowl.'),
  P('p0014', 'Premium Raw Honey 1kg', 'c03', 99, 69, 210, 36, 4, 'Unfiltered wildflower honey, 100% natural.'),
  P('p0015', 'Gift Chocolate Box', 'c03', 159, 119, 95, 66, 5, 'Assorted dark chocolate pralines in a gift box.'),
  P('p0016', 'Scented Soy Candle Set', 'c04', 169, 129, 180, 70, 6, 'Set of 3 hand-poured candles with wooden wicks.'),
  P('p0017', 'Memory Foam Pillow', 'c04', 199, 149, 220, 82, 7, 'Ergonomic contour pillow with cooling gel layer.'),
  P('p0018', 'Nordic Table Lamp', 'c04', 299, 229, 70, 128, 9, 'Minimalist bedside lamp with warm dimmable light.'),
  P('p0019', 'Stainless Cookware Set', 'c04', 899, 699, 45, 420, 15, '10-piece cookware set with triple-layer non-stick coating.'),
  P('p0020', 'Vitamin C Serum 30ml', 'c05', 269, 199, 130, 110, 6, 'Brightening serum with 15% vitamin C and hyaluronic acid.'),
  P('p0021', 'Hydrating Face Mask 10pcs', 'c05', 149, 109, 260, 58, 4, 'Deep-hydration sheet masks with aloe and ceramides.'),
  P('p0022', 'Rose Essential Oil', 'c05', 199, 159, 88, 88, 7, 'Pure steam-distilled rose oil for aromatherapy and skincare.'),
  P('p0023', 'Yoga Mat Pro', 'c06', 179, 129, 150, 68, 5, 'Non-slip 6mm TPE mat with alignment guide lines.'),
  P('p0024', 'Adjustable Dumbbell Set', 'c06', 899, 749, 32, 470, 15, '2-in-1 adjustable dumbbells, 2.5\u201325kg per hand.'),
  P('p0025', 'Camping Tent 4-Person', 'c06', 799, 599, 28, 360, 12, 'Waterproof double-layer tent, sets up in 3 minutes.'),
  P('p0026', 'The Design of Everyday Things', 'c07', 89, 59, 75, 32, 5, 'The classic book on user-centred design by Don Norman.'),
  P('p0027', 'Clean Code Handbook', 'c07', 99, 79, 120, 44, 5, 'A handbook of agile software craftsmanship principles.'),
  P('p0028', "Children's Picture Book Set", 'c07', 159, 119, 60, 66, 8, 'Set of 5 illustrated storybooks for ages 3\u20138.'),
  P('p0029', 'Building Blocks 1000pcs', 'c08', 399, 299, 85, 170, 10, 'Creative brick set compatible with major brands.'),
  P('p0030', 'Remote Control Racing Car', 'c08', 459, 349, 40, 210, 12, '1:16 scale RC car, 40km/h, 30-min battery life.'),
  P('p0031', 'Plush Bear 60cm', 'c08', 129, 89, 150, 48, 6, 'Super-soft plush teddy bear, 60cm, hypoallergenic.')
];

const ORDER_SPECS = [
  [1, 8, [[0, 1], [5, 2]], 'completed'],
  [1, 15, [[10, 1]], 'completed'],
  [1, 23, [[18, 1], [3, 1]], 'cancelled'],
  [2, 5, [[1, 1]], 'completed'],
  [2, 14, [[4, 2], [8, 1]], 'completed'],
  [2, 27, [[12, 3]], 'completed'],
  [3, 6, [[16, 2]], 'completed'],
  [3, 18, [[2, 1], [22, 1]], 'completed'],
  [3, 29, [[19, 1], [20, 2]], 'shipped'],
  [4, 9, [[6, 1], [7, 1]], 'completed'],
  [4, 17, [[13, 1]], 'completed'],
  [4, 25, [[23, 1], [24, 1]], 'completed'],
  [5, 4, [[9, 2]], 'completed'],
  [5, 16, [[11, 1], [14, 1]], 'completed'],
  [5, 28, [[25, 1]], 'completed'],
  [6, 7, [[15, 3]], 'completed'],
  [6, 19, [[16, 1], [17, 2]], 'completed'],
  [6, 30, [[26, 1]], 'completed'],
  [7, 10, [[21, 1]], 'completed'],
  [7, 21, [[27, 1], [28, 1]], 'shipped'],
  [7, 26, [[5, 1]], 'completed'],
  [8, 3, [[29, 2]], 'completed'],
  [8, 13, [[0, 1], [8, 1]], 'completed'],
  [8, 24, [[15, 1], [6, 1]], 'cancelled'],
  [9, 5, [[1, 2]], 'completed'],
  [9, 15, [[18, 1]], 'completed'],
  [9, 26, [[10, 1], [20, 1]], 'completed'],
  [10, 6, [[2, 2], [4, 1]], 'completed'],
  [10, 18, [[9, 1], [14, 2]], 'completed'],
  [10, 29, [[22, 1]], 'shipped'],
  [11, 8, [[12, 1], [19, 1]], 'completed'],
  [11, 19, [[24, 1]], 'completed'],
  [11, 28, [[0, 1], [16, 2]], 'pending'],
  [12, 3, [[3, 1], [28, 1]], 'paid'],
  [12, 9, [[7, 1], [15, 1]], 'completed'],
  [12, 12, [[25, 2]], 'pending'],
  [12, 13, [[10, 1]], 'paid']
];

/* ---------------- clients (CRM) & parametres (seed) ---------------- */
const CUSTOMERS = [
  { id: 'cu001', name: 'Nkwemi Keyim Hymbosso', phone: '690112233', email: 'nkwemi.keyim@example.com', address: 'Yaoundé, Cameroon' },
  { id: 'cu002', name: 'Aïcha Njoya', phone: '677445566', email: 'aicha.njoya@example.com', address: 'Douala, Cameroon' },
  { id: 'cu003', name: 'Jean-Paul Mbarga', phone: '699778899', email: 'jp.mbarga@example.com', address: 'Bafoussam, Cameroon' },
  { id: 'cu004', name: 'Clarisse Fotso', phone: '655112233', email: 'clarisse.fotso@example.com', address: 'Yaoundé, Cameroon' },
  { id: 'cu005', name: 'Samuel Eto\'o B.', phone: '680334455', email: 's.etoobo@example.com', address: 'Douala, Cameroon' },
  { id: 'cu006', name: 'Mireille Abanda', phone: '651667788', email: 'm.abanda@example.com', address: 'Garoua, Cameroon' },
  { id: 'cu007', name: 'Patrick Ngannou', phone: '674990011', email: 'p.ngannou@example.com', address: 'Kribi, Cameroon' },
  { id: 'cu008', name: 'Diane Mballa', phone: '693223344', email: 'diane.mballa@example.com', address: 'Bamenda, Cameroon' }
];

const DEFAULT_SETTINGS = {
  company: 'NKWEMI Store SARL',
  owner: 'Nkwemi Keyim Hymbosso',
  address: 'Avenue Kennedy, Yaoundé, Cameroon',
  phone: '+237 690 00 00 00',
  email: 'contact@nkwemistore.cm',
  rc: 'RC/YAO/2026/A/0001',
  niu: 'M012345678901X',
  vatRate: 19.25,
  invoiceCounter: 1040,
  currency: 'FCFA'
};

/* Images de démonstration : montées automatiquement à chaque installation
   (les fichiers sont fournis dans data/uploads/, servis publiquement). */
if (fs.existsSync(path.join(__dirname, 'data', 'uploads', 'headphones.png'))) {
  PRODUCTS[0].image = 'data/uploads/headphones.png';
}
if (fs.existsSync(path.join(__dirname, 'data', 'uploads', 'smartwatch.png'))) {
  PRODUCTS[1].image = 'data/uploads/smartwatch.png';
}

function buildOrders() {
  var serial = 10000;
  var inv = 1000;
  return ORDER_SPECS.map(function (spec, idx) {
    var month = spec[0], day = spec[1], items = spec[2], status = spec[3];
    var lines = items.map(function (it) {
      var p = PRODUCTS[it[0]];
      return { productId: p.id, productName: p.name, categoryId: p.categoryId, price: p.discountPrice, qty: it[1] };
    });
    var amount = lines.reduce(function (sum, l) { return sum + l.price * l.qty; }, 0);
    serial += 1;
    var customer = CUSTOMERS[(idx * 3 + 1) % CUSTOMERS.length];
    var hour = String(9 + (serial * 7) % 12).padStart(2, '0');
    var minute = String((serial * 13) % 60).padStart(2, '0');
    var time = YEAR + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0') + ' ' + hour + ':' + minute;
    var hasInvoice = status === 'completed' || status === 'paid' || status === 'shipped';
    if (hasInvoice) inv += 1;
    return {
      id: 'DD' + YEAR + String(month).padStart(2, '0') + String(day).padStart(2, '0') + serial,
      amount: amount, time: time, status: status, items: lines,
      customer: customer.name,
      phone: customer.phone,
      customerId: customer.id,
      invoiceNo: hasInvoice ? 'INV-' + YEAR + '-' + String(inv).padStart(4, '0') : ''
    };
  });
}

/* ---------------- helpers ---------------- */
function sha256(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

/* ---------------- open + schema ---------------- */
function open() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      username    TEXT PRIMARY KEY,
      salt        TEXT NOT NULL,
      hash        TEXT NOT NULL,
      role        TEXT NOT NULL DEFAULT 'admin',
      totp_secret TEXT NOT NULL DEFAULT '',
      fails       INTEGER NOT NULL DEFAULT 0,
      lock_until  INTEGER NOT NULL DEFAULT 0,
      created     INTEGER NOT NULL,
      updated     INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash  TEXT PRIMARY KEY,
      username    TEXT NOT NULL,
      created     INTEGER NOT NULL,
      expires     INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS accounts (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      email       TEXT NOT NULL UNIQUE,
      phone       TEXT NOT NULL UNIQUE,
      address     TEXT NOT NULL DEFAULT '',
      salt        TEXT NOT NULL,
      hash        TEXT NOT NULL,
      verified    INTEGER NOT NULL DEFAULT 0,
      verify_code TEXT NOT NULL DEFAULT '',
      fails       INTEGER NOT NULL DEFAULT 0,
      lock_until  INTEGER NOT NULL DEFAULT 0,
      created     INTEGER NOT NULL,
      updated     INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS client_sessions (
      token_hash TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      created    INTEGER NOT NULL,
      expires    INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS categories (
      id    TEXT PRIMARY KEY,
      name  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS products (
      id    TEXT PRIMARY KEY,
      data  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id    TEXT PRIMARY KEY,
      data  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit (
      seq    INTEGER PRIMARY KEY AUTOINCREMENT,
      time   INTEGER NOT NULL,
      user   TEXT NOT NULL,
      event  TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS customers (
      id    TEXT PRIMARY KEY,
      data  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      data  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS emails (
      seq   INTEGER PRIMARY KEY AUTOINCREMENT,
      data  TEXT NOT NULL
    );
  `);
  migrate(db);
  seed(db);
  return db;
}

/* Migrations douces pour les bases existantes */
function migrate(db) {
  const cols = db.prepare('PRAGMA table_info(users)').all().map(r => r.name);
  if (!cols.includes('role')) {
    db.exec('ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT \'admin\'');
  }
  if (!cols.includes('totp_secret')) {
    db.exec('ALTER TABLE users ADD COLUMN totp_secret TEXT NOT NULL DEFAULT \'\'');
  }
}

const ROLES = ['admin', 'manager', 'cashier', 'viewer'];

function seed(db) {
  const n = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (n > 0) return;
  db.exec('BEGIN');
  try {
    const now = Date.now();
    const mk = function (username, password, role) {
      const salt = crypto.randomBytes(16).toString('hex');
      db.prepare('INSERT INTO users (username, salt, hash, role, fails, lock_until, created, updated) VALUES (?,?,?,?,0,0,?,?)')
        .run(username, salt, sha256(salt + password), role, now, now);
    };
    mk('admin', '123456', 'admin');
    mk('manager', 'manager123', 'manager');
    mk('cashier', 'cashier123', 'cashier');
    mk('viewer', 'viewer123', 'viewer');
    const insCat = db.prepare('INSERT INTO categories (id, name) VALUES (?,?)');
    for (const c of CATEGORIES) insCat.run(c.id, c.name);
    const insProd = db.prepare('INSERT INTO products (id, data) VALUES (?,?)');
    for (const p of PRODUCTS) insProd.run(p.id, JSON.stringify(p));
    const insOrd = db.prepare('INSERT INTO orders (id, data) VALUES (?,?)');
    for (const o of buildOrders()) insOrd.run(o.id, JSON.stringify(o));
    const insCus = db.prepare('INSERT INTO customers (id, data) VALUES (?,?)');
    for (const c of CUSTOMERS) insCus.run(c.id, JSON.stringify(Object.assign({ created: now }, c)));
    db.prepare('INSERT INTO settings (key, data) VALUES (?,?)')
      .run('company', JSON.stringify(DEFAULT_SETTINGS));
    db.prepare('INSERT INTO emails (data) VALUES (?)')
      .run(JSON.stringify({ id: 'EM' + Date.now(), time: now, type: 'system', to: DEFAULT_SETTINGS.email, subject: 'System ready', body: 'E-Commerce Admin server started. Email outbox active (simulation — SMTP-ready).' }));
    db.prepare('INSERT INTO audit (time, user, event, detail) VALUES (?,?,?,?)')
      .run(now, 'system', 'system.init', 'Database created and seeded (categories=' + CATEGORIES.length + ', products=' + PRODUCTS.length + ', orders=' + ORDER_SPECS.length + ', users=4, customers=' + CUSTOMERS.length + ').');
    db.exec('COMMIT');
    console.log('[db] base de donnees creee et remplie (demo data + 4 comptes).');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

function reset(db) {
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM sessions; DELETE FROM client_sessions; DELETE FROM accounts; DELETE FROM audit; DELETE FROM orders; DELETE FROM products; DELETE FROM categories; DELETE FROM users; DELETE FROM customers; DELETE FROM settings; DELETE FROM emails;');
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  seed(db);
  console.log('[db] base reinitialisee (admin / 123456).');
}

/* ---------------- data accessors ---------------- */
function allData(db) {
  return {
    categories: db.prepare('SELECT id, name FROM categories ORDER BY id').all()
      .map(r => ({ id: r.id, name: r.name })),
    products: db.prepare('SELECT data FROM products').all()
      .map(r => JSON.parse(r.data)),
    orders: db.prepare('SELECT data FROM orders').all()
      .map(r => JSON.parse(r.data))
  };
}

function replaceData(db, key, list) {
  db.exec('BEGIN');
  try {
    if (key === 'categories') {
      db.exec('DELETE FROM categories');
      const st = db.prepare('INSERT INTO categories (id, name) VALUES (?,?)');
      for (const c of list) {
        const id = String(c.id || '').slice(0, 40);
        const name = String(c.name || '').slice(0, 200);
        if (!id || !name) continue;
        st.run(id, name);
      }
    } else if (key === 'products' || key === 'orders') {
      const table = key === 'products' ? 'products' : 'orders';
      db.exec('DELETE FROM ' + table);
      const st = db.prepare('INSERT INTO ' + table + ' (id, data) VALUES (?,?)');
      for (const row of list) {
        const id = String(row && row.id || '').slice(0, 60);
        if (!id) continue;
        st.run(id, JSON.stringify(row));
      }
    } else {
      throw new Error('bad key');
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/* ---------------- journalisation fichier (compliance) ---------------- */
const LOG_DIR = path.join(__dirname, 'data', 'logs');

function logFile(category, line) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    const name = category + '-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.log';
    const ts = d.toISOString().replace('T', ' ').slice(0, 19);
    fs.appendFileSync(path.join(LOG_DIR, name), '[' + ts + '] ' + line + '\n');
  } catch (e) { /* ne jamais bloquer l'application pour un log */ }
}

function audit(db, user, event, detail) {
  db.prepare('INSERT INTO audit (time, user, event, detail) VALUES (?,?,?,?)')
    .run(Date.now(), String(user || 'system').slice(0, 60), String(event || '').slice(0, 60), String(detail || '').slice(0, 400));
  logFile('audit', 'user=' + String(user || 'system').slice(0, 60) + ' event=' + String(event || '').slice(0, 60) + ' ' + String(detail || '').slice(0, 400));
}

function auditLog(db, limit) {
  return db.prepare('SELECT time, user, event, detail FROM audit ORDER BY seq DESC LIMIT ?')
    .all(limit || 200);
}

/* ---------------- utilisateurs ---------------- */
function listUsers(db) {
  return db.prepare('SELECT username, role, totp_secret, created, updated FROM users ORDER BY username').all()
    .map(r => ({
      username: r.username,
      role: r.role,
      totp: !!(r.totp_secret && r.totp_secret.length >= 16),
      created: r.created,
      updated: r.updated
    }));
}

function getTotpSecret(db, username) {
  const row = db.prepare('SELECT totp_secret FROM users WHERE username = ?').get(username);
  return row ? row.totp_secret : '';
}

function setTotpSecret(db, username, secret) {
  db.prepare('UPDATE users SET totp_secret = ?, updated = ? WHERE username = ?')
    .run(String(secret || '').slice(0, 64), Date.now(), username);
}

function createUser(db, username, password, role) {
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('INSERT INTO users (username, salt, hash, role, fails, lock_until, created, updated) VALUES (?,?,?,?,0,0,?,?)')
    .run(username, salt, sha256(salt + password), role, Date.now(), Date.now());
}

function updateUser(db, username, fields) {
  if (fields.password) {
    const salt = crypto.randomBytes(16).toString('hex');
    db.prepare('UPDATE users SET hash = ?, salt = ?, updated = ? WHERE username = ?')
      .run(sha256(salt + fields.password), salt, Date.now(), username);
  }
  if (fields.role) {
    db.prepare('UPDATE users SET role = ?, updated = ? WHERE username = ?')
      .run(fields.role, Date.now(), username);
  }
}

function deleteUser(db, username) {
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM sessions WHERE username = ?').run(username);
    db.prepare('DELETE FROM users WHERE username = ?').run(username);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/* ---------------- comptes clients (vitrine) ---------------- */
function createAccount(db, f) {
  const email = String(f.email || '').trim().toLowerCase();
  const phone = String(f.phone || '').trim();
  if (db.prepare('SELECT id FROM accounts WHERE email = ?').get(email)) return { ok: false, reason: 'email-taken' };
  if (db.prepare('SELECT id FROM accounts WHERE phone = ?').get(phone)) return { ok: false, reason: 'phone-taken' };
  const id = 'ac' + String(Date.now()).slice(-8);
  const salt = crypto.randomBytes(16).toString('hex');
  const code = String(Math.floor(100000 + Math.random() * 900000));
  db.prepare('INSERT INTO accounts (id, name, email, phone, address, salt, hash, verified, verify_code, fails, lock_until, created, updated) VALUES (?,?,?,?,?,?,?,0,?,0,0,?,?)')
    .run(id, String(f.name || '').slice(0, 80), email, phone, String(f.address || '').slice(0, 200),
      salt, sha256(salt + String(f.password || '')), code, Date.now(), Date.now());
  return { ok: true, account: getAccount(db, id) };
}

function getAccount(db, id) {
  const row = db.prepare('SELECT id, name, email, phone, address, verified, verify_code, fails, lock_until, created, updated FROM accounts WHERE id = ?').get(id);
  if (!row) return null;
  const a = { id: row.id, name: row.name, email: row.email, phone: row.phone, address: row.address, verified: !!row.verified, created: row.created, updated: row.updated };
  return a;
}

function findAccountByEmail(db, email) {
  const row = db.prepare('SELECT id, name, email, phone, address, salt, hash, verified, verify_code, fails, lock_until FROM accounts WHERE email = ?')
    .get(String(email || '').trim().toLowerCase());
  return row || null;
}

function accountPublic(db, id) {
  const a = getAccount(db, id);
  if (a) {
    a.passwordHash = undefined;
  }
  return a;
}

function verifyAccount(db, email, code) {
  const row = findAccountByEmail(db, email);
  if (!row) return { ok: false, reason: 'not-found' };
  if (row.verified) return { ok: true, account: getAccount(db, row.id) };
  if (String(code || '').trim() !== String(row.verify_code)) return { ok: false, reason: 'bad-code' };
  db.prepare('UPDATE accounts SET verified = 1, verify_code = \'\', updated = ? WHERE id = ?').run(Date.now(), row.id);
  return { ok: true, account: getAccount(db, row.id) };
}

function resendAccountCode(db, email) {
  const row = findAccountByEmail(db, email);
  if (!row) return { ok: false, reason: 'not-found' };
  if (row.verified) return { ok: false, reason: 'already-verified' };
  const code = String(Math.floor(100000 + Math.random() * 900000));
  db.prepare('UPDATE accounts SET verify_code = ?, updated = ? WHERE id = ?').run(code, Date.now(), row.id);
  return { ok: true, code: code };
}

function accountLogin(db, email, password) {
  const row = findAccountByEmail(db, email);
  if (!row) return { ok: false, reason: 'not-found' };
  if (row.lock_until > Date.now()) return { ok: false, reason: 'locked' };
  if (!row.verified) return { ok: false, reason: 'not-verified' };
  if (sha256(row.salt + String(password || '')) !== row.hash) {
    const fails = row.fails + 1;
    const lock = fails >= 5 ? Date.now() + ACCOUNT_LOCK_MS : 0;
    db.prepare('UPDATE accounts SET fails = ?, lock_until = ? WHERE id = ?').run(fails, lock, row.id);
    return { ok: false, reason: 'bad-password', fails: fails };
  }
  db.prepare('UPDATE accounts SET fails = 0, lock_until = 0 WHERE id = ?').run(row.id);
  return { ok: true, account: getAccount(db, row.id) };
}

function insertClientSession(db, token, accountId, expires) {
  db.prepare('INSERT INTO client_sessions (token_hash, account_id, created, expires) VALUES (?,?,?,?)')
    .run(sha256(token), accountId, Date.now(), expires);
}

function findClientSession(db, token) {
  if (!token) return null;
  const row = db.prepare('SELECT account_id, expires FROM client_sessions WHERE token_hash = ?').get(sha256(token));
  if (!row) return null;
  if (row.expires < Date.now()) {
    db.prepare('DELETE FROM client_sessions WHERE token_hash = ?').run(sha256(token));
    return null;
  }
  return row;
}

function deleteClientSession(db, token) {
  db.prepare('DELETE FROM client_sessions WHERE token_hash = ?').run(sha256(String(token || '')));
}

function deleteClientSessionsForAccount(db, accountId) {
  db.prepare('DELETE FROM client_sessions WHERE account_id = ?').run(accountId);
}

function findOrdersByPhone(db, phone) {
  const rows = db.prepare('SELECT data FROM orders').all();
  const out = [];
  for (const r of rows) {
    const o = JSON.parse(r.data);
    if (o.phone === phone) out.push(o);
  }
  out.sort((a, b) => String(b.time).localeCompare(String(a.time)) || String(b.id).localeCompare(String(a.id)));
  return out;
}

function markOrderDelivered(db, id) {
  const row = db.prepare('SELECT data FROM orders WHERE id = ?').get(id);
  if (!row) return null;
  const o = JSON.parse(row.data);
  if (o.status !== 'delivered' && o.status !== 'completed') {
    o.status = 'delivered';
    o.deliveredAt = Date.now();
    db.prepare('UPDATE orders SET data = ? WHERE id = ?').run(JSON.stringify(o), id);
  }
  return o;
}

/* ---------------- commande (vitrine) ---------------- */
function findCustomerByPhone(db, phone) {
  if (!phone) return null;
  const rows = db.prepare('SELECT id, data FROM customers').all();
  for (const r of rows) {
    const c = JSON.parse(r.data);
    if (c.phone === phone) return c;
  }
  return null;
}

function insertOrder(db, order) {
  db.exec('BEGIN');
  try {
    /* Stock : vérification de disponibilité + décrément atomique. */
    const low = [];
    for (const line of (order.items || [])) {
      const row = db.prepare('SELECT data FROM products WHERE id = ?').get(line.productId);
      if (!row) continue; /* produits inconnus ignorés (items libres) */
      const p = JSON.parse(row.data);
      const stock = Math.max(0, Number(p.stock) || 0);
      if (stock < line.qty) {
        const err = new Error('out-of-stock');
        err.code = 'OUT_OF_STOCK';
        err.item = { productId: p.id, name: p.name, available: stock, requested: line.qty };
        throw err;
      }
      p.stock = stock - line.qty;
      p.updated = Date.now();
      db.prepare('UPDATE products SET data = ? WHERE id = ?').run(JSON.stringify(p), p.id);
      if (p.stock <= 5) low.push(p);
    }
    db.prepare('INSERT INTO orders (id, data) VALUES (?,?)').run(order.id, JSON.stringify(order));
    if (order.phone) {
      const existing = findCustomerByPhone(db, order.phone);
      if (existing) {
        existing.updated = Date.now();
        db.prepare('UPDATE customers SET data = ? WHERE id = ?').run(JSON.stringify(existing), existing.id);
      } else {
        const c = {
          id: 'cu' + String(Date.now()).slice(-8),
          name: order.customer || 'Customer',
          phone: order.phone,
          email: order.email || '',
          address: order.address || '',
          created: Date.now(),
          updated: Date.now()
        };
        db.prepare('INSERT INTO customers (id, data) VALUES (?,?)').run(c.id, JSON.stringify(c));
      }
    }
    db.exec('COMMIT');
    /* Alertes stock bas (hors transaction, non bloquantes). */
    for (const p of low.slice(0, 10)) {
      insertEmail(db, {
        type: 'low-stock',
        to: getSettings(db).email,
        subject: 'Low stock alert — ' + p.name + ' (' + p.sku + ')',
        body: p.name + ' fell to ' + p.stock + ' unit(s) after an order. Reorder point reached — please replenish soon.\nSKU: ' + p.sku
      });
    }
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return order;
}

function findOrder(db, id) {
  const row = db.prepare('SELECT data FROM orders WHERE id = ?').get(id);
  return row ? JSON.parse(row.data) : null;
}

function markOrderPaid(db, id, ref, method) {
  const row = db.prepare('SELECT data FROM orders WHERE id = ?').get(id);
  if (!row) return null;
  const o = JSON.parse(row.data);
  let changed = false;
  if (o.status !== 'paid' && o.status !== 'completed' && o.status !== 'shipped') {
    o.status = 'paid';
    changed = true;
  }
  if (!o.paymentRef) { o.paymentRef = String(ref || ''); changed = true; }
  if (!o.paymentMethod) { o.paymentMethod = String(method || o.payment || ''); changed = true; }
  if (changed) db.prepare('UPDATE orders SET data = ? WHERE id = ?').run(JSON.stringify(o), id);
  return o;
}

function patchOrderStatus(db, id, status) {
  const row = db.prepare('SELECT data FROM orders WHERE id = ?').get(id);
  if (!row) return null;
  const o = JSON.parse(row.data);
  o.status = status;
  db.prepare('UPDATE orders SET data = ? WHERE id = ?').run(JSON.stringify(o), id);
  return o;
}

/* ---------------- parametres (company, TVA, factures) ---------------- */
function getSettings(db) {
  const row = db.prepare('SELECT data FROM settings WHERE key = ?').get('company');
  if (!row) return Object.assign({}, DEFAULT_SETTINGS);
  return Object.assign({}, DEFAULT_SETTINGS, JSON.parse(row.data));
}

function putSettings(db, settings) {
  const merged = Object.assign({}, DEFAULT_SETTINGS, settings || {});
  db.prepare('INSERT OR REPLACE INTO settings (key, data) VALUES (?,?)')
    .run('company', JSON.stringify(merged));
  return merged;
}

/* ---------------- clients (CRM) ---------------- */
function listCustomers(db) {
  return db.prepare('SELECT data FROM customers').all().map(r => JSON.parse(r.data));
}

function upsertCustomer(db, customer) {
  const id = String(customer.id || ('cu' + Date.now()));
  db.prepare('INSERT OR REPLACE INTO customers (id, data) VALUES (?,?)')
    .run(id, JSON.stringify(Object.assign({ updated: Date.now() }, customer, { id: id })));
  return id;
}

function deleteCustomer(db, id) {
  db.prepare('DELETE FROM customers WHERE id = ?').run(String(id || ''));
}

/* ---------------- courriels (boite d'envoi simulee) ---------------- */
function insertEmail(db, email) {
  const rec = {
    id: 'EM' + Date.now() + Math.floor(Math.random() * 1000),
    time: Date.now(),
    type: email.type || 'info',
    to: String(email.to || '').slice(0, 120),
    subject: String(email.subject || '').slice(0, 200),
    body: String(email.body || '').slice(0, 2000)
  };
  db.prepare('INSERT INTO emails (data) VALUES (?)').run(JSON.stringify(rec));
  return rec;
}

function listEmails(db, limit) {
  return db.prepare('SELECT data FROM emails ORDER BY seq DESC LIMIT ?').all(limit || 200).map(r => JSON.parse(r.data));
}

function clearEmails(db) {
  db.exec('DELETE FROM emails');
}

module.exports = {
  open, reset, allData, replaceData, audit, auditLog, ROLES,
  listUsers, createUser, updateUser, deleteUser,
  getTotpSecret, setTotpSecret,
  insertOrder, patchOrderStatus, findOrder, markOrderPaid,
  createAccount, getAccount, accountPublic, findAccountByEmail, verifyAccount, resendAccountCode,
  accountLogin, insertClientSession, findClientSession, deleteClientSession, deleteClientSessionsForAccount,
  findOrdersByPhone, markOrderDelivered,
  getSettings, putSettings,
  listCustomers, upsertCustomer, deleteCustomer, findCustomerByPhone,
  insertEmail, listEmails, clearEmails,
  logFile,
  sha256
};
