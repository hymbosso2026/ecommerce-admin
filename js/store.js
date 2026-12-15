/* ============================================================
   store.js — localStorage persistence layer
   All CRUD operations are synchronised with localStorage so
   that no data is lost when the browser is refreshed.
   ============================================================ */
(function (global) {
  'use strict';

  var PREFIX = 'ea_';

  function load(key, seed) {
    try {
      var raw = localStorage.getItem(PREFIX + key);
      if (raw) {
        var val = JSON.parse(raw);
        if (Array.isArray(val)) return val;
        if (val && typeof val === 'object') return val;
      }
    } catch (e) { /* corrupted storage — fall back to seed data */ }
    var data = (typeof seed === 'function') ? seed() : seed;
    save(key, data);
    return data;
  }

  function save(key, value) {
    if (window.API && window.API.mode === 'server') {
      // mode serveur : le backend est la source de verite (mise a jour debouncee)
      window.API.remoteSave(key, value);
    }
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch (e) {
      console.warn('Store.save failed for "' + key + '"', e);
    }
  }

  global.Store = { load: load, save: save };
})(window);
