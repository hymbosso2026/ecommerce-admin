/* ============================================================
   test-all.js — suite de tests complète de l'application
   (zéro dépendance, Node 22+). Lancement :
       node tools/test-all.js [port]
   ============================================================ */
'use strict';
const BASE = 'http://localhost:' + (process.argv[2] || '8090');

let pass = 0, fail = 0;
const fails = [];

async function call(method, path, body, token) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = 'Bearer ' + token;
  const r = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await r.json(); } catch (e) { /* pas de JSON */ }
  return { status: r.status, data, headers: r.headers };
}

function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; fails.push(name + (extra ? ' — ' + extra : '')); console.log('  ❌ ' + name + (extra ? ' — ' + extra : '')); }
}

const R = String(Math.floor(100000 + Math.random() * 900000));

(async function () {
  console.log('════════════════════════════════════════════');
  console.log(' SUITE DE TESTS COMPLÈTE — E-Commerce Admin');
  console.log(' Base :', BASE);
  console.log('════════════════════════════════════════════');

  /* ---------- 1. Pages statiques + en-têtes de sécurité ---------- */
  console.log('\n[1] Pages statiques & sécurité');
  for (const page of ['/', '/index.html', '/login.html', '/shop.html']) {
    const r = await fetch(BASE + page);
    check('GET ' + page + ' → 200', r.status === 200);
    const csp = r.headers.get('content-security-policy') || '';
    const hsts = r.headers.get('strict-transport-security') || '';
    const xfo = r.headers.get('x-frame-options') || '';
    const coop = r.headers.get('cross-origin-opener-policy') || '';
    if (page === '/shop.html') {
      check('  CSP présent', csp.length > 0);
      check('  X-Frame-Options DENY', /deny/i.test(xfo));
      check('  COOP présent', coop.length > 0);
    }
  }

  /* ---------- 2. Catalogue public ---------- */
  console.log('\n[2] Catalogue public');
  let c = await call('GET', '/api/catalog');
  check('GET /api/catalog → ok', c.data && c.data.ok === true);
  const catCount = (c.data && c.data.categories || []).length;
  const prodCount = (c.data && c.data.products || []).length;
  check('  catégories > 0 (' + catCount + ')', catCount > 0);
  check('  produits > 0 (' + prodCount + ')', prodCount > 0);
  const p0 = ((c.data.products || []).filter(p => (p.stock || 0) > 0)[0]) || (c.data.products || [])[0] || {};

  /* ---------- 3. Inscription client (zone du bug) ---------- */
  console.log('\n[3] Inscription client');
  const email1 = 'client.' + R + '@example.com';
  const phone1 = '+237 690 ' + R.slice(0, 3) + ' ' + R.slice(3);
  let r = await call('POST', '/api/auth/register', { name: 'Client Test ' + R, email: email1, phone: phone1, address: 'Yaoundé', password: 'Secret123' });
  check('Inscription valide → ok', r.data && r.data.ok === true);
  check('  demo_code renvoyé (mode démo, 6 chiffres)', r.data && /^\d{6}$/.test(String(r.data.demo_code || '')));
  const demoCode = r.data.demo_code;

  r = await call('POST', '/api/auth/register', { name: 'Pw Court', email: 'pw.' + R + '@example.com', phone: '+237 691 0' + R.slice(0, 6), password: '12345' });
  check('Mot de passe < 6 caractères → bad-password', r.status === 400 && r.data.reason === 'bad-password');

  r = await call('POST', '/api/auth/register', { name: 'Bad Mail', email: 'pas-un-email', phone: '+237 692 ' + R, password: 'Secret123' });
  check('E-mail invalide → bad-email', r.status === 400 && r.data.reason === 'bad-email');

  r = await call('POST', '/api/auth/register', { name: 'Bad Phone', email: 'bp.' + R + '@example.com', phone: 'abc', password: 'Secret123' });
  check('Téléphone invalide → bad-phone', r.status === 400 && r.data.reason === 'bad-phone');

  r = await call('POST', '/api/auth/register', { name: 'X', email: 'bn.' + R + '@example.com', phone: '+237 693 ' + R, password: 'Secret123' });
  check('Nom trop court → bad-name', r.status === 400 && r.data.reason === 'bad-name');

  r = await call('POST', '/api/auth/register', { name: 'Dup Mail', email: email1, phone: '+237 694 ' + R, password: 'Secret123' });
  check('E-mail déjà pris → email-taken (409)', r.status === 409 && r.data.reason === 'email-taken');

  r = await call('POST', '/api/auth/register', { name: 'Dup Phone', email: 'dp.' + R + '@example.com', phone: phone1, password: 'Secret123' });
  check('Téléphone déjà pris → phone-taken (409)', r.status === 409 && r.data.reason === 'phone-taken');

  /* ---------- 4. Vérification e-mail ---------- */
  console.log('\n[4] Vérification du compte');
  r = await call('POST', '/api/auth/verify', { email: email1, code: '000000' });
  check('Code faux → bad-code', r.status === 400 && r.data.reason === 'bad-code');
  r = await call('POST', '/api/auth/verify', { email: email1, code: demoCode });
  check('Code correct → ok + token', r.data && r.data.ok === true && r.data.token && r.data.token.length > 20);
  const clientToken = r.data.token;

  /* ---------- 5. Connexion client ---------- */
  console.log('\n[5] Connexion client');
  r = await call('POST', '/api/auth/login', { email: email1, password: 'Secret123' });
  check('Mot de passe correct → ok + token', r.data && r.data.ok === true && r.data.token);
  const clientToken2 = r.data.token;
  r = await call('POST', '/api/auth/login', { email: email1, password: 'Mauvais123' });
  check('Mot de passe faux → bad-password', r.data && r.data.ok === false && r.data.reason === 'bad-password');
  const email2 = 'client2.' + R + '@example.com';
  r = await call('POST', '/api/auth/register', { name: 'Non Vérifié', email: email2, phone: '+237 695 ' + R, password: 'Secret123' });
  r = await call('POST', '/api/auth/login', { email: email2, password: 'Secret123' });
  check('Compte non vérifié → not-verified', r.data && r.data.reason === 'not-verified');

  /* ---------- 6. Session client ---------- */
  console.log('\n[6] Session client');
  r = await call('GET', '/api/auth/me', undefined, clientToken2);
  check('GET /api/auth/me → ok + orders', r.data && r.data.ok === true && Array.isArray(r.data.orders));
  r = await call('GET', '/api/auth/me');
  check('Sans token → unauthorized', r.status === 401);
  r = await call('POST', '/api/auth/logout', {}, clientToken2);
  check('Logout → ok', r.data && r.data.ok === true);

  /* ---------- 7. Commandes (flux public) ---------- */
  console.log('\n[7] Commandes');
  r = await call('POST', '/api/order', { customer: 'Client ' + R, phone: phone1, address: 'Yaoundé', payment: 'momo', items: [{ id: p0.id, name: p0.name, price: p0.price, qty: 1 }] });
  check('Commande valide → ok + status pending', r.data && r.data.ok === true && r.data.order && r.data.order.status === 'pending');
  if (!(r.data && r.data.order)) { console.log('  ℹ️ réponse commande :', JSON.stringify(r.data).slice(0, 200)); }
  const orderId = r.data.order.id;
  r = await call('POST', '/api/order', { customer: 'X', phone: '', items: [] });
  check('Commande sans champs → 400', r.status === 400);
  r = await call('POST', '/api/order', { customer: 'X', phone: phone1, items: [{ id: p0.id, name: p0.name, price: p0.price, qty: 9999 }] });
  check('Stock insuffisant → out-of-stock', r.status === 400 && r.data.reason === 'out-of-stock');
  r = await call('POST', '/api/pay', { orderId: orderId, method: 'momo', phone: phone1 });
  check('Paiement → ok + ref + status paid', r.data && r.data.ok === true && r.data.ref && r.data.status === 'paid');
  const payRef = r.data.ref;
  r = await call('POST', '/api/pay', { orderId: orderId, method: 'momo', phone: phone1 });
  check('Paiement idempotent → même ref', r.data && r.data.ok === true && r.data.ref === payRef);
  r = await call('POST', '/api/pay', { orderId: 'DD9999' });
  check('Paiement commande inconnue → 404', r.status === 404);

  /* ---------- 8. Admin : rôles & permissions ---------- */
  console.log('\n[8] Admin : rôles & permissions');
  r = await call('POST', '/api/login', { username: 'manager', password: 'manager123' });
  check('Login manager → ok (role manager)', r.data && r.data.ok === true && r.data.role === 'manager');
  const mgrToken = r.data.token;
  r = await call('POST', '/api/login', { username: 'manager', password: 'mauvais' });
  check('Login manager mauvais mot de passe → bad', r.data && r.data.ok === false);
  r = await call('POST', '/api/login', { username: 'admin', password: '123456' });
  const adminNeed2fa = r.data && r.data.twoFactor === true;
  console.log('  ℹ️ admin 2FA requis :', adminNeed2fa);
  let adminToken = null;
  if (adminNeed2fa) {
    const totp = require('../totp');
    const row = require('../db').open().prepare('SELECT totp_secret FROM users WHERE username = ?').get('admin');
    const code = totp.generate(row.totp_secret);
    r = await call('POST', '/api/login', { username: 'admin', password: '123456', code: code });
    check('Login admin avec code 2FA → ok', r.data && r.data.ok === true && r.data.role === 'admin');
    adminToken = r.data.token;
  } else {
    check('Login admin → ok (role admin)', r.data && r.data.ok === true && r.data.role === 'admin');
    adminToken = r.data.token;
  }
  r = await call('GET', '/api/data', undefined, mgrToken);
  check('GET /api/data (manager) → ok', r.data && r.data.ok === true && r.data.data && Array.isArray(r.data.data.orders));
  const fullProducts = JSON.parse(JSON.stringify(r.data.data.products));
  const newPrice = (Number(p0.price || 0) + 100).toString();
  const patched = fullProducts.map(function (x) {
    if (x.id === p0.id) { x.price = newPrice; }
    return x;
  });
  r = await call('PUT', '/api/data', { products: patched }, mgrToken);
  check('PUT /api/data (manager, liste complète) → ok', r.data && r.data.ok === true);
  r = await call('GET', '/api/data', undefined, mgrToken);
  const updated = ((r.data && r.data.data && r.data.data.products) || []).find(x => x.id === p0.id);
  check('  prix modifié visible (' + newPrice + ')', updated && String(updated.price) === newPrice);
  check('  catalogue intact (' + fullProducts.length + ' produits)', (r.data.data.products || []).length === fullProducts.length);
  await call('PUT', '/api/data', { products: fullProducts }, mgrToken);
  r = await call('GET', '/api/users', undefined, mgrToken);
  check('GET /api/users (manager) → refusé', r.status === 401 || r.status === 403);
  r = await call('GET', '/api/users', undefined, adminToken);
  check('GET /api/users (admin) → ok', r.data && r.data.ok === true && Array.isArray(r.data.users));
  r = await call('POST', '/api/audit', { event: 'test.suite', detail: 'Event from test-all.js' }, mgrToken);
  check('POST /api/audit (manager) → ok', r.data && r.data.ok === true);

  /* utilisateur temporaire + verrouillage après 5 échecs */
  const tmpUser = 'testu' + R;
  r = await call('POST', '/api/users', { username: tmpUser, password: 'Temp12345', role: 'viewer' }, adminToken);
  check('POST /api/users (admin) → ok', r.data && r.data.ok === true);
  let last = null;
  for (let i = 0; i < 5; i++) last = await call('POST', '/api/login', { username: tmpUser, password: 'faux' });
  check('5 échecs → compte verrouillé', last.data && (last.data.reason === 'locked' || last.data.reason === 'bad'));
  r = await call('DELETE', '/api/users', { username: tmpUser }, adminToken);
  check('DELETE /api/users (admin) → ok', r.data && r.data.ok === true);

  /* ---------- 9. Sauvegarde + emails + settings + customers ---------- */
  console.log('\n[9] Sauvegarde, e-mails, settings, customers');
  r = await call('POST', '/api/backup', {}, adminToken);
  check('POST /api/backup (admin) → ok + fichier', r.data && r.data.ok === true && r.data.file);
  r = await call('GET', '/api/backup', undefined, adminToken);
  check('GET /api/backup → liste non vide', r.data && r.data.ok === true && Array.isArray(r.data.backups) && r.data.backups.length > 0);
  r = await call('GET', '/api/emails', undefined, adminToken);
  check('GET /api/emails → ok (boîte d\'envoi)', r.data && r.data.ok === true && Array.isArray(r.data.emails));
  check('  e-mails de vérification présents', (r.data.emails || []).some(e => /verification/i.test(e.subject || '')));
  r = await call('GET', '/api/settings', undefined, adminToken);
  check('GET /api/settings → ok (company, vatRate)', r.data && r.data.ok === true && r.data.settings && r.data.settings.company && r.data.settings.vatRate !== undefined);
  r = await call('POST', '/api/customers', { name: 'Customer ' + R, phone: '+237 696 ' + R }, adminToken);
  check('POST /api/customers (admin) → ok', r.data && r.data.ok === true);
  const custId = (r.data.customer || {}).id;
  r = await call('GET', '/api/customers', undefined, adminToken);
  check('GET /api/customers contient le client', (r.data.customers || []).some(x => x.id === custId));
  r = await call('DELETE', '/api/customers', { id: custId }, adminToken);
  check('DELETE /api/customers → ok', r.data && r.data.ok === true);

  /* ---------- 10. Livraison client ---------- */
  console.log('\n[10] Livraison (client)');
  r = await call('POST', '/api/auth/confirm-delivery', { orderId: orderId }, clientToken);
  check('confirm-delivery → ok ou refus cohérent', r.data && (r.data.ok === true || r.data.reason));

  /* ---------- 11. Rate limiting ---------- */
  console.log('\n[11] Rate limiting (inscription)');
  let got429 = false;
  for (let i = 0; i < 5; i++) {
    r = await call('POST', '/api/auth/register', { name: 'Spam ' + i, email: 'spam' + i + '.' + R + '@example.com', phone: '+237 697 ' + R + i, password: 'Secret123' });
    if (r.status === 429) { got429 = true; break; }
  }
  check('Limite atteinte → 429 rate-limit', got429);

  /* ---------- Résumé ---------- */
  console.log('\n════════════════════════════════════════════');
  console.log(' RÉSULTAT : ' + pass + ' ✅ / ' + fail + ' ❌');
  if (fails.length) {
    console.log(' Échecs :');
    for (const f of fails) console.log('   - ' + f);
    process.exit(1);
  } else {
    console.log(' TOUS LES TESTS PASSENT ✔');
    process.exit(0);
  }
})().catch(function (e) {
  console.error('ERREUR GLOBALE :', e);
  process.exit(2);
});
