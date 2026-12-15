/* ============================================================
   api.js — dual-mode data layer
   · LOCAL  (file://)  : everything stays in the browser
     (localStorage + SHA-256 in JS) — zero setup demo mode.
   · SERVER (http://)  : real backend — SQLite database, REST API,
     server-side salted SHA-256, lockout, sessions, audit trail.
   In server mode this module:
     1. overrides window.Security with API-backed methods,
     2. routes Store.save('categories'|'products'|'orders') to the API,
     3. fetches the dataset BEFORE the admin app mounts,
     4. then loads js/admin.js.
   ============================================================ */
(function (global) {
  'use strict';

  var mode = (global.location.protocol === 'http:' || global.location.protocol === 'https:')
    ? 'server' : 'local';

  var session = null;
  try { session = JSON.parse(sessionStorage.getItem('ea_session') || 'null'); } catch (e) { session = null; }

  function token() {
    try {
      var s = JSON.parse(sessionStorage.getItem('ea_session') || 'null');
      return s && s.token ? s.token : null;
    } catch (e) { return null; }
  }

  function request(method, url, body) {
    var opts = { method: method, headers: {} };
    var t = token();
    if (t) opts.headers['Authorization'] = 'Bearer ' + t;
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return fetch(url, opts).then(function (resp) {
      if (resp.status === 401) {
        sessionStorage.removeItem('ea_session');
        global.location.replace('login.html');
        throw new Error('unauthorized');
      }
      return resp.json().catch(function () { return { ok: false }; });
    });
  }

  /* -------- API methods (server mode) -------- */
  function login(username, password, code) {
    var body = { username: username, password: password };
    if (code) body.code = String(code);
    return request('POST', '/api/login', body);
  }
  function twoFactorStatus() { return request('GET', '/api/2fa/status'); }
  function twoFactorSetup() { return request('POST', '/api/2fa/setup', {}); }
  function twoFactorEnable(secret, code) { return request('POST', '/api/2fa/enable', { secret: secret, code: code }); }
  function twoFactorDisable(code) { return request('POST', '/api/2fa/disable', { code: code }); }
  function changePassword(current, next) {
    return request('POST', '/api/password', { current: current, next: next });
  }
  function auditLog() {
    return request('GET', '/api/audit').then(function (r) {
      if (r && Array.isArray(r.logs)) API.auditCache = r.logs;
      return API.auditCache;
    });
  }
  function audit(event, detail) {
    request('POST', '/api/audit', { event: event, detail: detail }).catch(function () { /* non bloquant */ });
  }
  function endSession() {
    request('POST', '/api/logout', {}).catch(function () { /* ignore */ });
    sessionStorage.removeItem('ea_session');
  }
  function startSession(user, tkn, role) {
    try {
      sessionStorage.setItem('ea_session', JSON.stringify({ user: user, loginAt: Date.now(), token: tkn, role: role }));
    } catch (e) { /* unavailable */ }
  }

  /* -------- multi-utilisateurs (admin) -------- */
  function usersList() { return request('GET', '/api/users'); }
  function userCreate(username, password, role) {
    return request('POST', '/api/users', { username: username, password: password, role: role });
  }
  function userUpdate(username, fields) {
    return request('PUT', '/api/users', Object.assign({ username: username }, fields || {}));
  }
  function userDelete(username) {
    return request('DELETE', '/api/users', { username: username });
  }

  /* -------- sauvegardes (admin) -------- */
  function backupCreate() { return request('POST', '/api/backup', {}); }
  function backupList() { return request('GET', '/api/backup'); }

  /* -------- parametres entreprise (TVA, factures) -------- */
  function settingsGet() { return request('GET', '/api/settings'); }
  function settingsPut(settings) { return request('PUT', '/api/settings', settings); }

  /* -------- clients (CRM) -------- */
  function customersList() { return request('GET', '/api/customers'); }
  function customerCreate(customer) { return request('POST', '/api/customers', customer); }
  function customerUpdate(id, fields) { return request('PUT', '/api/customers', Object.assign({ id: id }, fields || {})); }
  function customerDelete(id) { return request('DELETE', '/api/customers', { id: id }); }

  /* -------- courriels (boite d'envoi) -------- */
  function emailsList() { return request('GET', '/api/emails'); }
  function emailsClear() { return request('DELETE', '/api/emails', {}); }

  /* -------- images produits -------- */
  function uploadImage(dataUrl) { return request('POST', '/api/upload', { data: dataUrl }); }

  /* -------- commandes (vitrine + caisse) -------- */
  function orderCreate(payload) { return request('POST', '/api/order', payload); }
  function orderPatch(id, status) { return request('PATCH', '/api/order', { id: id, status: status }); }
  function orderPay(orderId, method, phone) { return request('POST', '/api/pay', { orderId: orderId, method: method, phone: phone }); }

  /* -------- role courant -------- */
  function currentRole() {
    try {
      var s = JSON.parse(sessionStorage.getItem('ea_session') || 'null');
      return (s && s.role) || 'admin';
    } catch (e) { return 'admin'; }
  }
  function can(roles) {
    return (roles || []).indexOf(currentRole()) > -1;
  }

  /* -------- debounced remote save -------- */
  var saveTimer = null;
  var pending = null;
  function remoteSave(key, value) {
    if (key !== 'categories' && key !== 'products' && key !== 'orders') return;
    pending = pending || {};
    pending[key] = value;
    if (saveTimer) return;
    saveTimer = setTimeout(function () {
      saveTimer = null;
      var payload = pending;
      pending = null;
      request('PUT', '/api/data', payload).catch(function () { /* retry au prochain save */ });
    }, 400);
  }

  /* -------- bootstrap -------- */
  function init() {
    return Promise.all([
      request('GET', '/api/data').then(function (r) {
        if (!r || !r.data) throw new Error('no-data');
        try {
          localStorage.setItem('ea_categories', JSON.stringify(r.data.categories || []));
          localStorage.setItem('ea_products', JSON.stringify(r.data.products || []));
          localStorage.setItem('ea_orders', JSON.stringify(r.data.orders || []));
        } catch (e) { /* cache indisponible */ }
      }),
      auditLog()
    ]);
  }

  var API = {
    mode: mode,
    login: login,
    changePassword: changePassword,
    twoFactorStatus: twoFactorStatus,
    twoFactorSetup: twoFactorSetup,
    twoFactorEnable: twoFactorEnable,
    twoFactorDisable: twoFactorDisable,
    auditLog: auditLog,
    audit: audit,
    endSession: endSession,
    startSession: startSession,
    remoteSave: remoteSave,
    init: init,
    usersList: usersList,
    userCreate: userCreate,
    userUpdate: userUpdate,
    userDelete: userDelete,
    backupCreate: backupCreate,
    backupList: backupList,
    orderCreate: orderCreate,
    orderPatch: orderPatch,
    orderPay: orderPay,
    currentRole: currentRole,
    can: can,
    settingsGet: settingsGet,
    settingsPut: settingsPut,
    customersList: customersList,
    customerCreate: customerCreate,
    customerUpdate: customerUpdate,
    customerDelete: customerDelete,
    emailsList: emailsList,
    emailsClear: emailsClear,
    uploadImage: uploadImage,
    auditCache: []
  };
  global.API = API;

  /* -------- override Security en mode serveur -------- */
  if (mode === 'server' && global.Security) {
    var Base = global.Security;
    global.Security = {
      verify: function (u, p, code) { return API.login(u, p, code); },
      changePassword: function (c, n) { return API.changePassword(c, n); },
      auditLog: function () { return API.auditCache; },
      audit: function (e, d) { API.audit(e, d); },
      startSession: function (user, tkn, role) { API.startSession(user, tkn, role); },
      sessionCheck: Base.sessionCheck,
      endSession: function () { API.endSession(); },
      LOCK_LIMIT: Base.LOCK_LIMIT,
      LOCK_MS: Base.LOCK_MS,
      SESSION_MS: Base.SESSION_MS,
      PWD_MIN: Base.PWD_MIN
    };
  }

  /* -------- chargement de l'application admin -------- */
  function loadAdmin() {
    var s = document.createElement('script');
    s.src = 'js/admin.js';
    document.body.appendChild(s);
  }

  if (/index\.html(\?.*)?$/.test(global.location.pathname)) {
    if (mode === 'server') {
      init().then(loadAdmin).catch(function () {
        global.location.replace('login.html');
      });
    } else {
      loadAdmin();
    }
  }
})(window);
