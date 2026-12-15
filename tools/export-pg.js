/* ============================================================
   export-pg.js — migration SQLite → PostgreSQL (zero deps)
   Génère data/pg-migration.sql :
     · schéma complet en dialecte PostgreSQL (JSONB, BIGSERIAL)
     · toutes les données (utilisateurs, produits, commandes,
       clients CRM, paramètres, e-mails, audit) en INSERT sûrs
   Usage : node --no-warnings tools/export-pg.js
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const SRC = path.join(__dirname, '..', 'data', 'ecommerce.db');
const OUT = path.join(__dirname, '..', 'data', 'pg-migration.sql');

const db = new DatabaseSync(SRC, { readOnly: true });
const L = [];

const q = s => "'" + String(s == null ? '' : s).replace(/'/g, "''") + "'";

function header() {
  L.push('-- ===============================================================');
  L.push('-- E-Commerce Admin · migration SQLite -> PostgreSQL');
  L.push('-- Genere le ' + new Date().toISOString() + ' par tools/export-pg.js');
  L.push('-- Import :  psql -U votre_utilisateur -d votre_base -f data/pg-migration.sql');
  L.push('-- ===============================================================');
  L.push('');
  L.push('BEGIN;');
  L.push('');
}

function schema() {
  L.push('CREATE TABLE IF NOT EXISTS users (');
  L.push('  username    TEXT PRIMARY KEY,');
  L.push('  salt        TEXT NOT NULL,');
  L.push('  hash        TEXT NOT NULL,');
  L.push('  role        TEXT NOT NULL DEFAULT \'admin\',');
  L.push('  totp_secret TEXT NOT NULL DEFAULT \'\',');
  L.push('  fails       INTEGER NOT NULL DEFAULT 0,');
  L.push('  lock_until  BIGINT NOT NULL DEFAULT 0,');
  L.push('  created     BIGINT NOT NULL,');
  L.push('  updated     BIGINT NOT NULL');
  L.push(');');
  L.push('');
  L.push('CREATE TABLE IF NOT EXISTS sessions (');
  L.push('  token_hash  TEXT PRIMARY KEY,');
  L.push('  username    TEXT NOT NULL,');
  L.push('  created     BIGINT NOT NULL,');
  L.push('  expires     BIGINT NOT NULL');
  L.push(');');
  L.push('');
  L.push('CREATE TABLE IF NOT EXISTS categories (');
  L.push('  id    TEXT PRIMARY KEY,');
  L.push('  name  TEXT NOT NULL');
  L.push(');');
  L.push('');
  L.push('CREATE TABLE IF NOT EXISTS products (');
  L.push('  id    TEXT PRIMARY KEY,');
  L.push('  data  JSONB NOT NULL');
  L.push(');');
  L.push('');
  L.push('CREATE TABLE IF NOT EXISTS orders (');
  L.push('  id    TEXT PRIMARY KEY,');
  L.push('  data  JSONB NOT NULL');
  L.push(');');
  L.push('');
  L.push('CREATE TABLE IF NOT EXISTS audit (');
  L.push('  seq    BIGSERIAL PRIMARY KEY,');
  L.push('  time   BIGINT NOT NULL,');
  L.push('  "user" TEXT NOT NULL,');
  L.push('  event  TEXT NOT NULL,');
  L.push('  detail TEXT NOT NULL DEFAULT \'\'');
  L.push(');');
  L.push('');
  L.push('CREATE TABLE IF NOT EXISTS customers (');
  L.push('  id    TEXT PRIMARY KEY,');
  L.push('  data  JSONB NOT NULL');
  L.push(');');
  L.push('');
  L.push('CREATE TABLE IF NOT EXISTS settings (');
  L.push('  key   TEXT PRIMARY KEY,');
  L.push('  data  JSONB NOT NULL');
  L.push(');');
  L.push('');
  L.push('CREATE TABLE IF NOT EXISTS emails (');
  L.push('  seq   BIGSERIAL PRIMARY KEY,');
  L.push('  data  JSONB NOT NULL');
  L.push(');');
  L.push('');
}

function rows(sql, cols, table) {
  const list = db.prepare(sql).all();
  if (!list.length) return;
  const colList = cols.join(', ');
  for (const r of list) {
    const vals = cols.map(c => {
      if (c === 'data') return q(JSON.stringify(JSON.parse(r[c])));
      return q(r[c]);
    }).join(', ');
    L.push('INSERT INTO ' + table + ' (' + colList + ') VALUES (' + vals + ');');
  }
  L.push('');
}

function data() {
  rows('SELECT username, salt, hash, role, totp_secret, fails, lock_until, created, updated FROM users ORDER BY username',
    ['username', 'salt', 'hash', 'role', 'totp_secret', 'fails', 'lock_until', 'created', 'updated'], 'users');
  rows('SELECT id, name FROM categories ORDER BY id', ['id', 'name'], 'categories');
  rows('SELECT id, data FROM products ORDER BY id', ['id', 'data'], 'products');
  rows('SELECT id, data FROM orders ORDER BY id', ['id', 'data'], 'orders');
  rows('SELECT seq, time, "user", event, detail FROM audit ORDER BY seq',
    ['seq', 'time', '"user"', 'event', 'detail'], 'audit');
  rows('SELECT id, data FROM customers ORDER BY id', ['id', 'data'], 'customers');
  rows('SELECT key, data FROM settings', ['key', 'data'], 'settings');
  rows('SELECT seq, data FROM emails ORDER BY seq', ['seq', 'data'], 'emails');
  /* Les sessions actives sont volontairement omises (jetons ephemeres). */
}

function footer() {
  L.push('COMMIT;');
  L.push('');
  L.push('-- Sequences a realigner (audit/emails)');
  L.push("SELECT setval(pg_get_serial_sequence('audit','seq'), (SELECT COALESCE(MAX(seq),1) FROM audit));");
  L.push("SELECT setval(pg_get_serial_sequence('emails','seq'), (SELECT COALESCE(MAX(seq),1) FROM emails));");
  L.push('');
}

header();
schema();
data();
footer();

fs.writeFileSync(OUT, L.join('\n'), 'utf8');
db.close();
console.log('[export-pg] OK ->', OUT, '(' + Math.round(fs.statSync(OUT).size / 1024) + ' KB)');
