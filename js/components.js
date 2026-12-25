/* ============================================================
   components.js — all UI components of the admin console
   toast & confirm services · layout · dashboard · 6 modules
   ============================================================ */
(function () {
  'use strict';

  var VueGlobal = window.Vue;
  var reactive = VueGlobal.reactive;

  var PALETTE = ['#007a5e', '#ce1126', '#fcd116', '#0ea5e9', '#8b5cf6', '#f97316', '#ec4899', '#64748b'];

  /* ============================================================
     Export helpers — CSV (UTF-8 BOM, opens in Excel) and
     Excel XML (SpreadsheetML, real .xls, no dependencies)
     ============================================================ */
  function csvCell(v) {
    v = String(v == null ? '' : v);
    if (/[",\n\r]/.test(v)) v = '"' + v.split('"').join('""') + '"';
    return v;
  }
  function toCSV(rows) {
    return '\uFEFF' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  }
  function downloadFile(name, mime, content) {
    var blob = new Blob([content], { type: mime });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
  }
  function xlsXml(sheetName, rows) {
    function cell(v, type) {
      var t = type || (typeof v === 'number' ? 'Number' : 'String');
      return '<Cell><Data ss:Type="' + t + '">' + String(v).split('&').join('&amp;')
        .split('<').join('&lt;').split('>').join('&gt;') + '</Data></Cell>';
    }
    var table = rows.map(function (r, ri) {
      var cells = r.map(function (v) { return cell(v); }).join('');
      var style = ri === 0 ? ' ss:StyleID="sHdr"' : '';
      return '<Row' + style + '>' + cells + '</Row>';
    }).join('');
    return '<?xml version="1.0"?>' +
      '<?mso-application progid="Excel.Sheet"?>' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ' +
      'xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
      '<Styles><Style ss:ID="sHdr"><Font ss:Bold="1" ss:Color="#FFFFFF"/>' +
      '<Interior ss:Color="#007A5E" ss:Pattern="Solid"/></Style></Styles>' +
      '<Worksheet ss:Name="' + sheetName + '"><Table>' + table + '</Table></Worksheet>' +
      '</Workbook>';
  }
  function exportCSV(sheet, rows) {
    downloadFile(sheet + '.csv', 'text/csv;charset=utf-8', toCSV(rows));
  }
  function exportExcel(sheet, rows) {
    downloadFile(sheet + '.xls', 'application/vnd.ms-excel', xlsXml(sheet, rows));
  }
  function printInvoice(order, t, settings, onAssign) {
    var w = window.open('', '_blank');
    if (!w) return;
    var pad = function (n) { return String(n).padStart(2, '0'); };
    var d = new Date();
    var stamp = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    var s = settings || {};
    var company = s.company || 'NKWEMI Store SARL';
    var vatRate = Number(s.vatRate) || 0;
    var total = Number(order.amount || 0);
    var vat = Math.round(total * vatRate / (100 + vatRate) * 100) / 100;
    var ht = Math.round((total - vat) * 100) / 100;
    var invoiceNo = order.invoiceNo;
    if (!invoiceNo) {
      var counter = Math.max(1000, Math.floor(Number(s.invoiceCounter) || 1000));
      invoiceNo = 'INV-' + d.getFullYear() + '-' + String(counter).padStart(4, '0');
      if (onAssign) onAssign(invoiceNo, counter + 1);
    }
    var paymentLabel = { momo: t('shop.payMoMo'), om: t('shop.payOm'), card: t('shop.payCard'), cash: t('shop.payCash') }[order.payment] || (order.payment || '—');
    var esc = window.UI.escapeHtml;
    var lines = (order.items || []).map(function (l) {
      return '<tr><td>' + esc(l.productName) + '</td><td style="text-align:center">' + l.qty + '</td>' +
        '<td style="text-align:right">¥' + Number(l.price).toFixed(2) + '</td>' +
        '<td style="text-align:right">¥' + (Number(l.price) * Number(l.qty)).toFixed(2) + '</td></tr>';
    }).join('');
    var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(t('invoice.title')) + ' — ' + esc(invoiceNo) + '</title>' +
      '<style>body{font-family:Arial,sans-serif;color:#14211c;margin:0;padding:28px}' +
      '.inv{max-width:720px;margin:0 auto;border:2px solid #007a5e;border-radius:10px;padding:26px}' +
      '.head{display:flex;justify-content:space-between;border-bottom:3px solid #fcd116;padding-bottom:14px;margin-bottom:18px}' +
      'h1{color:#007a5e;margin:0;font-size:26px}h2{color:#007a5e;margin:16px 0 8px;font-size:14px;text-transform:uppercase}' +
      '.row{display:flex;justify-content:space-between;margin:4px 0;font-size:13px}' +
      'table{width:100%;border-collapse:collapse;margin-top:12px}th{background:#007a5e;color:#fff;padding:8px;text-align:left}' +
      'td{border-bottom:1px solid #e2e8f0;padding:8px;font-size:13px}.total{font-weight:bold;color:#ce1126;text-align:right}' +
      '.foot{margin-top:22px;text-align:center;color:#64748b;font-size:11px}' +
      '.banner{background:#007a5e;color:#fff;border-radius:8px;padding:10px 14px;margin-top:16px;text-align:center;font-weight:bold}' +
      '.muted{color:#64748b;font-size:12px}' +
      '@media print{body{padding:0}.inv{border:none}}</style></head><body><div class="inv">' +
      '<div class="head"><div><h1>★ ' + esc(company) + '</h1>' +
      '<p class="muted" style="margin:2px 0 0">' + esc(t('invoice.company')) + ' : ' + esc(s.address || '') + '<br>' +
      esc(t('settings.phone')) + ' : ' + esc(s.phone || '') + ' · ' + esc(s.email || '') + '</p></div>' +
      '<div style="text-align:right"><b style="font-size:18px;color:#007a5e">' + esc(t('invoice.title')) + '</b><br>' +
      '<b>' + esc(t('invoice.invoiceNo')) + ' :</b> ' + esc(invoiceNo) + '<br><b>' + esc(t('invoice.date')) + ' :</b> ' + esc(order.time || stamp) + '</div></div>' +
      '<div class="row"><span><b>' + esc(t('invoice.customer')) + ' :</b> ' + esc(order.customer || '—') + ' (' + esc(order.phone || '—') + ')</span>' +
      '<span><b>' + esc(t('invoice.status')) + ' :</b> ' + esc(order.status || '—') + '</span></div>' +
      '<div class="row"><span><b>' + esc(t('invoice.payment')) + ' :</b> ' + esc(paymentLabel) + '</span>' +
      '<span><b>' + esc(t('invoice.order')) + ' :</b> ' + esc(order.id) + '</span></div>' +
      (order.paymentRef
        ? '<div class="row"><span><b>' + esc(t('shop.payRef')) + ' :</b> ' + esc(order.paymentRef) + '</span>' +
          '<span><b>' + esc(t('invoice.status')) + ' :</b> ' + esc(t('shop.paidBadge')) + '</span></div>'
        : '') +
      '<h2>' + esc(t('invoice.item')) + '</h2>' +
      '<table><thead><tr><th>' + esc(t('invoice.item')) + '</th><th style="text-align:center">' + esc(t('invoice.qty')) + '</th>' +
      '<th style="text-align:right">' + esc(t('invoice.price')) + '</th><th style="text-align:right">' + esc(t('invoice.total')) + '</th></tr></thead>' +
      '<tbody>' + lines + '</tbody></table>' +
      '<div style="margin-top:14px;font-size:14px">' +
      '<div class="row"><span></span><span><b>' + esc(t('invoice.subtotal')) + ' :</b> ¥' + ht.toFixed(2) + '</span></div>' +
      '<div class="row"><span></span><span><b>' + esc(t('invoice.vat')) + ' (' + vatRate + '%) :</b> ¥' + vat.toFixed(2) + '</span></div>' +
      '<div class="row" style="font-size:18px"><span></span><span class="total">' + esc(t('invoice.total')) + ' TTC : ¥' + total.toFixed(2) + '</span></div></div>' +
      '<div class="banner">' + esc(t('invoice.thx')) + '</div>' +
      '<div class="foot">' + esc(s.rc || '') + ' · ' + esc(s.niu || '') + '<br>' + esc(t('invoice.printed')) + ' : ' + esc(t('app.name')) + ' · ' + esc(stamp) + '<br>' + esc(t('invoice.legal')) + '</div></div>' +
      '<script>window.onload = function () { window.print(); }<\/script></body></html>';
    w.document.open();
    w.document.write(html);
    w.document.close();
  }

  function cssVar(name) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name);
    v = (v || '').trim();
    return v || undefined;
  }

  /* ============================================================
     Toast service — stacked notifications, top-right
     ============================================================ */
  var ToastHub = (function () {
    var items = reactive([]);
    var seq = 0;
    function push(message, type) {
      var id = ++seq;
      items.push({ id: id, message: message, type: type || 'info' });
      if (items.length > 5) items.splice(0, items.length - 5);
      setTimeout(function () {
        var i = items.findIndex(function (t) { return t.id === id; });
        if (i > -1) items.splice(i, 1);
      }, 3200);
    }
    return { items: items, push: push };
  })();

  /* ============================================================
     Confirm service — promise-based confirmation dialog
     ============================================================ */
  var ConfirmHub = (function () {
    var state = reactive({ visible: false, title: '', message: '', danger: false, resolve: null });
    function open(opts) {
      opts = opts || {};
      state.title = opts.title || '';
      state.message = opts.message || '';
      state.danger = !!opts.danger;
      state.visible = true;
      return new Promise(function (res) { state.resolve = res; });
    }
    function close(result) {
      state.visible = false;
      if (typeof state.resolve === 'function') state.resolve(result);
    }
    return { state: state, open: open, close: close };
  })();

  window.UI.toast = ToastHub.push;
  window.UI.confirm = ConfirmHub.open;
  window.ConfirmHub = ConfirmHub;

  /* ============================================================
     Formula service — official recognized formula modal (BI)
     Every computed business figure can be opened to show the
     official formula + real substitution + result.
     ============================================================ */
  var FormulaHub = (function () {
    var state = reactive({ visible: false, title: '', official: '', vars: [], steps: [], result: '' });
    function open(data) {
      state.title = (data && data.title) || '';
      state.official = (data && data.official) || '';
      state.vars = (data && data.vars) || [];
      state.steps = (data && data.steps) || [];
      state.result = (data && data.result) || '';
      state.visible = true;
    }
    function close() { state.visible = false; }
    return { state: state, open: open, close: close };
  })();
  window.FormulaHub = FormulaHub;
  window.showFormula = FormulaHub.open;

  function registerComponents(app) {
    /* Global helpers available in every component */
    app.mixin({
      methods: {
        t: function (k, p) { return window.I18N.t(k, p); },
        icon: function (n, s) { return window.UI.icon(n, s); },
        fmtMoney: function (n) { return window.UI.fmtMoney(n); },
        fmtDateTime: function (s) { return window.UI.fmtDateTime(s); },
        statusText: function (s) { return this.t('st.' + s); },
        statusCls: function (s) { return 'badge-' + s; },
        lang: function () { return window.I18N.state.lang; },
        setLang: function (l) { window.I18N.setLocale(l); }
      }
    });

    /* ------------------------------------------------------------
       Toast host
       ------------------------------------------------------------ */
    app.component('toast-host', {
      template:
        '<div class="toast-stack">' +
          '<transition-group name="toast">' +
            '<div v-for="item in ToastHub.items" :key="item.id" class="toast" :class="\'toast-\' + item.type">' +
              '<span class="toast-icon" v-html="icon(item.type === \'success\' ? \'check\' : (item.type === \'error\' ? \'alert\' : \'info\'), 17)"></span>' +
              '<span>{{ item.message }}</span>' +
            '</div>' +
          '</transition-group>' +
        '</div>',
      data: function () { return { ToastHub: ToastHub }; }
    });

    /* ------------------------------------------------------------
       Confirm dialog host
       ------------------------------------------------------------ */
    app.component('confirm-host', {
      template:
        '<teleport to="body">' +
          '<transition name="modal">' +
            '<div v-if="Hub.state.visible" class="modal-overlay" @mousedown.self="Hub.close(false)">' +
              '<div class="modal modal-sm" role="dialog" aria-modal="true">' +
                '<div class="confirm-body">' +
                  '<div class="confirm-icon" :class="{ \'is-danger\': Hub.state.danger }" v-html="icon(Hub.state.danger ? \'alert\' : \'info\', 26)"></div>' +
                  '<h3 class="confirm-title">{{ Hub.state.title }}</h3>' +
                  '<p class="confirm-message">{{ Hub.state.message }}</p>' +
                '</div>' +
                '<footer class="modal-foot">' +
                  '<button class="btn btn-ghost" type="button" @click="Hub.close(false)">{{ t(\'common.cancel\') }}</button>' +
                  '<button class="btn" :class="Hub.state.danger ? \'btn-danger\' : \'btn-primary\'" type="button" @click="Hub.close(true)">' +
                    '{{ Hub.state.danger ? t(\'common.delete\') : t(\'common.confirm\') }}' +
                  '</button>' +
                '</footer>' +
              '</div>' +
            '</div>' +
          '</transition>' +
        '</teleport>',
      data: function () { return { Hub: ConfirmHub }; }
    });

    /* ------------------------------------------------------------
       Formula modal host — official formula + substitution + result
       ------------------------------------------------------------ */
    app.component('formula-host', {
      template:
        '<teleport to="body">' +
          '<transition name="modal">' +
            '<div v-if="Hub.state.visible" class="modal-overlay" @mousedown.self="Hub.close()">' +
              '<div class="modal formula-modal" role="dialog" aria-modal="true">' +
                '<header class="modal-head">' +
                  '<h3><span class="fm-title-icon" v-html="icon(\'sigma\', 16)"></span>{{ Hub.state.title }}</h3>' +
                  '<button class="icon-btn" type="button" @click="Hub.close()" v-html="icon(\'close\')"></button>' +
                '</header>' +
                '<div class="modal-body">' +
                  '<div class="formula-sec-title">{{ t(\'anal.official\') }}</div>' +
                  '<div class="formula-box">{{ Hub.state.official }}</div>' +
                  '<div class="formula-sec-title">{{ t(\'anal.vars\') }}</div>' +
                  '<div class="formula-vars">' +
                    '<div v-for="(v, i) in Hub.state.vars" :key="i" class="formula-var">' +
                      '<span class="fv-sym">{{ v.sym }}</span>' +
                      '<span class="fv-label">{{ v.label }}</span>' +
                      '<b class="fv-value">{{ v.value }}</b>' +
                    '</div>' +
                  '</div>' +
                  '<div class="formula-sec-title">{{ t(\'anal.steps\') }}</div>' +
                  '<ol class="formula-steps">' +
                    '<li v-for="(s, i) in Hub.state.steps" :key="i">{{ s }}</li>' +
                  '</ol>' +
                  '<div class="formula-result"><span>{{ t(\'anal.result\') }}</span><b>{{ Hub.state.result }}</b></div>' +
                  '<div class="formula-note">100% {{ t(\'anal.computed\') }}</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</transition>' +
        '</teleport>',
      data: function () { return { Hub: FormulaHub }; }
    });

    /* ------------------------------------------------------------
       Reusable modal window (teleported to body, ESC to close)
       ------------------------------------------------------------ */
    app.component('modal-box', {
      props: { visible: Boolean, title: String, width: { type: String, default: '540px' } },
      emits: ['close'],
      template:
        '<teleport to="body">' +
          '<transition name="modal">' +
            '<div v-if="visible" class="modal-overlay" @mousedown.self="requestClose">' +
              '<div class="modal" :style="{ width: width, maxWidth: \'94vw\' }" role="dialog" aria-modal="true">' +
                '<header class="modal-head">' +
                  '<h3>{{ title }}</h3>' +
                  '<button class="icon-btn" type="button" :title="t(\'common.close\')" @click="requestClose" v-html="icon(\'close\')"></button>' +
                '</header>' +
                '<div class="modal-body"><slot></slot></div>' +
                '<footer class="modal-foot" v-if="$slots.footer"><slot name="footer"></slot></footer>' +
              '</div>' +
            '</div>' +
          '</transition>' +
        '</teleport>',
      mounted: function () { document.addEventListener('keydown', this.onKey); },
      beforeUnmount: function () { document.removeEventListener('keydown', this.onKey); },
      methods: {
        onKey: function (e) { if (e.key === 'Escape' && this.visible) this.requestClose(); },
        requestClose: function () { this.$emit('close'); }
      }
    });

    /* ------------------------------------------------------------
       Pagination bar with page windowing
       ------------------------------------------------------------ */
    app.component('table-pagination', {
      props: { total: Number, page: Number, pageSize: Number },
      emits: ['update:page', 'update:pageSize'],
      computed: {
        pages: function () { return Math.max(1, Math.ceil((this.total || 0) / this.pageSize)); },
        start: function () { return this.total === 0 ? 0 : (this.page - 1) * this.pageSize + 1; },
        end: function () { return Math.min(this.total, this.page * this.pageSize); },
        window: function () {
          var pages = this.pages, cur = this.page, out = [], i;
          if (pages <= 7) {
            for (i = 1; i <= pages; i++) out.push(i);
            return out;
          }
          out.push(1);
          if (cur > 3) out.push('…');
          for (i = Math.max(2, cur - 1); i <= Math.min(pages - 1, cur + 1); i++) out.push(i);
          if (cur < pages - 2) out.push('…');
          out.push(pages);
          return out;
        }
      },
      template:
        '<div class="pagination">' +
          '<span class="pagination-info">{{ start }}–{{ end }} / {{ total }}</span>' +
          '<div class="pagination-controls">' +
            '<select class="select select-sm" :value="pageSize" @change="$emit(\'update:pageSize\', Number($event.target.value))">' +
              '<option v-for="s in [5, 10, 20]" :key="s" :value="s">{{ s }} {{ t(\'common.page\') }}</option>' +
            '</select>' +
            '<button class="page-btn" type="button" :disabled="page <= 1" @click="$emit(\'update:page\', page - 1)" v-html="icon(\'chevron-left\', 15)"></button>' +
            '<template v-for="p in window" :key="p">' +
              '<span v-if="p === \'…\'" class="page-ellipsis">…</span>' +
              '<button v-else class="page-btn" :class="{ active: p === page }" type="button" @click="$emit(\'update:page\', p)">{{ p }}</button>' +
            '</template>' +
            '<button class="page-btn" type="button" :disabled="page >= pages" @click="$emit(\'update:page\', page + 1)" v-html="icon(\'chevron-right\', 15)"></button>' +
          '</div>' +
        '</div>'
    });

    /* ------------------------------------------------------------
       Sidebar — brand, single dashboard item, two collapsible
       groups (Management / Statistics), active highlighting
       ------------------------------------------------------------ */
    app.component('app-sidebar', {
      props: { active: String, collapsed: Boolean, role: String },
      emits: ['select'],
      data: function () {
        var stars = [];
        for (var i = 0; i < 10; i++) {
          stars.push({
            left: 6 + ((i * 37) % 80),
            top: 2 + ((i * 53) % 88),
            size: 6 + (i % 3) * 3,
            tw: (2.6 + (i % 4) * 0.7).toFixed(2) + 's',
            twd: ((i * 0.9) % 4).toFixed(2) + 's',
            dr: (10 + (i % 5) * 2).toFixed(2) + 's'
          });
        }
        return { openFlags: { management: true, statistics: true, administration: true }, stars: stars };
      },
      computed: {
        groups: function () {
          var groups = [
            {
              key: 'management',
              label: this.t('menu.management'),
              items: [
                { key: 'categories', icon: 'category', label: this.t('menu.categories') },
                { key: 'products', icon: 'product', label: this.t('menu.products') },
                { key: 'orders', icon: 'order', label: this.t('menu.orders') },
                { key: 'customers', icon: 'user', label: this.t('menu.customers') }
              ]
            },
            {
              key: 'statistics',
              label: this.t('menu.statistics'),
              items: [
                { key: 'sales', icon: 'sales', label: this.t('menu.sales') },
                { key: 'ordersChart', icon: 'pie', label: this.t('menu.ordersChart') }
              ]
            },
            {
              key: 'intelligence',
              label: this.t('menu.intelligence'),
              items: [
                { key: 'analytics', icon: 'chart', label: this.t('menu.analytics') },
                { key: 'security', icon: 'shield', label: this.t('menu.security') }
              ]
            }
          ];
          if (this.role === 'admin') {
            groups.push({
              key: 'administration',
              label: 'Administration',
              items: [
                { key: 'users', icon: 'user', label: this.t('menu.users') },
                { key: 'settings', icon: 'building', label: this.t('menu.settings') },
                { key: 'emails', icon: 'mail', label: this.t('menu.emails') }
              ]
            });
          } else if (this.role === 'manager') {
            groups.push({
              key: 'administration',
              label: 'Administration',
              items: [
                { key: 'emails', icon: 'mail', label: this.t('menu.emails') }
              ]
            });
          }
          return groups;
        }
      },
      methods: {
        select: function (group, item) {
          this.openFlags[group.key] = true;
          this.$emit('select', item.key);
        }
      },
      template:
        '<aside class="sidebar" :class="{ collapsed: collapsed }">' +
          '<div class="stars-layer">' +
            '<span v-for="(s, i) in stars" :key="i" class="star star-soft"' +
              ' :style="{ left: s.left + \'%\', top: s.top + \'%\', width: s.size + \'px\', height: s.size + \'px\', \'--tw\': s.tw, \'--twd\': s.twd, \'--dr\': s.dr }"></span>' +
          '</div>' +
          '<div class="sidebar-brand">' +
            '<div class="brand-logo">&#9733;</div>' +
            '<div class="brand-text"><strong>{{ t(\'app.name\') }}</strong><span>{{ t(\'app.tagline\') }}</span></div>' +
          '</div>' +
          '<nav class="sidebar-nav">' +
            '<button class="nav-item" :class="{ active: active === \'dashboard\' }" type="button" @click="$emit(\'select\', \'dashboard\')" :title="t(\'menu.dashboard\')">' +
              '<span class="nav-icon" v-html="icon(\'dashboard\')"></span><span class="nav-label">{{ t(\'menu.dashboard\') }}</span>' +
            '</button>' +
            '<div v-for="group in groups" :key="group.key" class="nav-group">' +
              '<button class="nav-group-title" type="button" @click="openFlags[group.key] = !openFlags[group.key]" :title="group.label">' +
                '<span class="nav-group-label">{{ group.label }}</span>' +
                '<span class="nav-chevron" :class="{ open: openFlags[group.key] }" v-html="icon(\'chevron-down\', 14)"></span>' +
              '</button>' +
              '<transition name="collapse">' +
                '<div v-show="openFlags[group.key]" class="nav-group-items">' +
                  '<button v-for="item in group.items" :key="item.key" class="nav-item" :class="{ active: active === item.key }" type="button" @click="select(group, item)" :title="item.label">' +
                    '<span class="nav-icon" v-html="icon(item.icon)"></span><span class="nav-label">{{ item.label }}</span>' +
                  '</button>' +
                '</div>' +
              '</transition>' +
            '</div>' +
          '</nav>' +
          '<div class="sidebar-foot"><span class="sidebar-version">v3.1</span></div>' +
        '</aside>'
    });

    /* ------------------------------------------------------------
       Topbar — system name, live date/time, smart global search,
       locale switch, theme toggle, administrator chip, logout
       ------------------------------------------------------------ */
    app.component('app-topbar', {
      props: { user: String, role: String, dateText: String, timeText: String, theme: String, categories: Array, products: Array, orders: Array },
      emits: ['toggle-sidebar', 'toggle-theme', 'logout', 'search-select'],
      data: function () {
        return {
          searchQ: '',
          searchOpen: false,
          langs: [
            { code: 'en', label: 'EN' },
            { code: 'zh', label: '中文' },
            { code: 'fr', label: 'FR' }
          ]
        };
      },
      computed: {
        initial: function () { return (this.user || 'A').slice(0, 1).toUpperCase(); },
        roleLabel: function () {
          var map = {
            admin: this.t('users.roleAdmin'),
            manager: this.t('users.roleManager'),
            cashier: this.t('users.roleCashier'),
            viewer: this.t('users.roleViewer')
          };
          return map[this.role] || this.t('topbar.role');
        },
        results: function () {
          var q = String(this.searchQ || '').trim().toLowerCase();
          if (!q) return [];
          var out = [];
          (this.categories || []).forEach(function (c) {
            if (c.name.toLowerCase().indexOf(q) > -1 || c.id.toLowerCase().indexOf(q) > -1) {
              out.push({ type: 'category', id: c.id, label: c.name, sub: c.id, icon: 'category', target: 'categories' });
            }
          });
          (this.products || []).forEach(function (p) {
            if (p.name.toLowerCase().indexOf(q) > -1 || p.id.toLowerCase().indexOf(q) > -1) {
              out.push({ type: 'product', id: p.id, label: p.name, sub: p.id, icon: 'product', target: 'products' });
            }
          });
          (this.orders || []).forEach(function (o) {
            if (String(o.id).toLowerCase().indexOf(q) > -1) {
              out.push({ type: 'order', id: o.id, label: o.id, sub: o.status, icon: 'order', target: 'orders' });
            }
          });
          out.sort(function (a, b) {
            var sa = a.label.toLowerCase().indexOf(q) === 0 ? 0 : 1;
            var sb = b.label.toLowerCase().indexOf(q) === 0 ? 0 : 1;
            return sa - sb;
          });
          return out.slice(0, 8);
        }
      },
      methods: {
        hl: function (label) {
          var q = String(this.searchQ || '').trim().toLowerCase();
          var text = String(label);
          if (!q) return window.UI.escXml(text);
          var i = text.toLowerCase().indexOf(q);
          if (i < 0) return window.UI.escXml(text);
          return window.UI.escXml(text.slice(0, i)) + '<mark>' +
            window.UI.escXml(text.slice(i, i + q.length)) + '</mark>' +
            window.UI.escXml(text.slice(i + q.length));
        },
        pick: function (r) {
          this.searchQ = '';
          this.searchOpen = false;
          this.$emit('search-select', r);
        }
      },
      template:
        '<header class="topbar">' +
          '<div class="topbar-left">' +
            '<button class="icon-btn" type="button" :title="t(\'menu.toggle\')" @click="$emit(\'toggle-sidebar\')" v-html="icon(\'menu\', 19)"></button>' +
            '<span class="topbar-brand"><span class="brand-dot"></span><strong>{{ t(\'app.name\') }}</strong></span>' +
            '<span class="topbar-sep"></span>' +
            '<span class="topbar-meta"><span class="tb-icon" v-html="icon(\'calendar\', 14)"></span>{{ dateText }}</span>' +
            '<span class="topbar-meta topbar-time"><span class="tb-icon" v-html="icon(\'clock\', 14)"></span>{{ timeText }}</span>' +
            '<div class="global-search">' +
              '<span class="gs-icon" v-html="icon(\'search\', 15)"></span>' +
              '<input class="gs-input" v-model="searchQ" :placeholder="t(\'search.ph\')"' +
                ' @focus="searchOpen = true" @blur="searchOpen = false"' +
                ' @keydown.esc="searchQ = \'\'; searchOpen = false"' +
                ' @keydown.enter="results.length && pick(results[0])">' +
              '<button v-if="searchQ" class="gs-clear" type="button" @mousedown.prevent="searchQ = \'\'" v-html="icon(\'close\', 13)"></button>' +
              '<div v-if="searchOpen && searchQ" class="gs-dropdown">' +
                '<div v-if="!results.length" class="gs-empty">{{ t(\'search.noResults\') }}</div>' +
                '<button v-for="(r, i) in results" :key="r.type + r.id" type="button" class="gs-item" @mousedown.prevent="pick(r)">' +
                  '<span class="gs-item-icon" v-html="icon(r.icon, 15)"></span>' +
                  '<span class="gs-item-text"><b v-html="hl(r.label)"></b><i>{{ r.sub }}</i></span>' +
                '</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="topbar-right">' +
            '<div class="lang-switch" role="group">' +
              '<button v-for="l in langs" :key="l.code" type="button" :class="{ active: lang() === l.code }" @click="setLang(l.code)">{{ l.label }}</button>' +
            '</div>' +
            '<button class="icon-btn" type="button" :title="t(\'theme.toggle\')" @click="$emit(\'toggle-theme\')" v-html="icon(theme === \'dark\' ? \'sun\' : \'moon\')"></button>' +
            '<div class="user-chip">' +
              '<span class="avatar">{{ initial }}</span>' +
              '<span class="user-meta"><b>{{ user }}</b><i>{{ roleLabel }}</i></span>' +
            '</div>' +
            '<button class="btn btn-gold btn-sm" type="button" @click="$emit(\'open-store\')">' +
              '<span class="btn-icon" v-html="icon(\'cart\', 15)"></span>{{ t(\'shop.openStore\') }}' +
            '</button>' +
            '<button class="btn btn-ghost btn-sm" type="button" @click="$emit(\'logout\')">' +
              '<span class="btn-icon" v-html="icon(\'logout\', 15)"></span>{{ t(\'topbar.logout\') }}' +
            '</button>' +
          '</div>' +
        '</header>'
    });

    /* ------------------------------------------------------------
       Dashboard — stat cards, revenue trend chart, recent orders
       ------------------------------------------------------------ */
    app.component('view-dashboard', {
      props: { categories: Array, products: Array, orders: Array, user: String, theme: String },
      emits: ['navigate'],
      computed: {
        hasEcharts: function () { return !!window.echarts; },
        catCount: function () { return this.categories.length; },
        prodCount: function () { return this.products.length; },
        orderCount: function () { return this.orders.length; },
        revenue: function () {
          return this.orders.reduce(function (s, o) { return s + (Number(o.amount) || 0); }, 0);
        },
        monthTotals: function () {
          var m = {};
          this.orders.forEach(function (o) {
            var k = String(o.time || '').slice(0, 7);
            m[k] = (m[k] || 0) + (Number(o.amount) || 0);
          });
          return m;
        },
        revenueDelta: function () {
          var now = new Date();
          var cur = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
          var prevD = new Date(now.getFullYear(), now.getMonth() - 1, 1);
          var prev = prevD.getFullYear() + '-' + String(prevD.getMonth() + 1).padStart(2, '0');
          var c = this.monthTotals[cur] || 0, p = this.monthTotals[prev] || 0;
          if (p === 0) return null;
          return Math.round(((c - p) / p) * 100);
        },
        trend6: function () {
          var byMonth = this.monthTotals;
          var keys = Object.keys(byMonth).sort();
          var end = new Date();
          if (keys.length) {
            var last = new Date(keys[keys.length - 1] + '-01T00:00:00');
            if (!isNaN(last.getTime())) end = last;
          }
          var fmt = new Intl.DateTimeFormat(window.UI.localeTag(), { month: 'short' });
          var out = [];
          for (var i = 5; i >= 0; i--) {
            var d = new Date(end.getFullYear(), end.getMonth() - i, 1);
            var k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
            out.push({ label: fmt.format(d), value: byMonth[k] || 0 });
          }
          return out;
        },
        recentOrders: function () {
          return this.orders.slice().sort(function (a, b) {
            return String(b.time).localeCompare(String(a.time));
          }).slice(0, 5);
        },
        health: function () {
          if (!window.Analytics) return null;
          return window.Analytics.compute(this.categories, this.products, this.orders);
        }
      },
      mounted: function () {
        var self = this;
        this.raf = requestAnimationFrame(function () { self.$nextTick(function () { self.render(); }); });
        window.addEventListener('resize', this.onResize);
      },
      beforeUnmount: function () {
        if (this.raf) cancelAnimationFrame(this.raf);
        window.removeEventListener('resize', this.onResize);
        if (this.chart) { this.chart.dispose(); this.chart = null; }
      },
      watch: {
        theme: function () {
          var self = this;
          this.$nextTick(function () { self.render(); });
        }
      },
      methods: {
        onResize: function () { if (this.chart) this.chart.resize(); },
        render: function () {
          if (!this.hasEcharts || !this.$refs.trendEl) return;
          if (this.chart) { this.chart.dispose(); this.chart = null; }
          var axis = cssVar('--chart-axis') || '#94a3b8';
          var split = cssVar('--chart-split') || '#e2e8f0';
          this.chart = window.echarts.init(this.$refs.trendEl);
          this.chart.setOption({
            color: ['#007a5e'],
            grid: { left: 8, right: 10, top: 24, bottom: 4, containLabel: true },
            tooltip: {
              trigger: 'axis',
              formatter: function (p) { return p[0].name + '<br/>' + window.UI.fmtMoney(p[0].value); }
            },
            xAxis: {
              type: 'category',
              data: this.trend6.map(function (m) { return m.label; }),
              axisTick: { show: false },
              axisLine: { lineStyle: { color: axis } },
              axisLabel: { color: axis }
            },
            yAxis: { type: 'value', splitLine: { lineStyle: { color: split } }, axisLabel: { color: axis } },
            series: [{
              type: 'bar',
              data: this.trend6.map(function (m) { return m.value; }),
              barWidth: '46%',
              itemStyle: {
                borderRadius: [6, 6, 0, 0],
                color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: '#007a5e' },
                  { offset: 1, color: '#59c6a6' }
                ])
              }
            }]
          });
        }
      },
      template:
        '<div class="view">' +
          '<div class="view-head">' +
            '<div><h2>{{ t(\'dash.title\') }}</h2><p>{{ t(\'dash.welcome\') }} <b>{{ user }}</b> — {{ t(\'dash.subtitle\') }}</p></div>' +
          '</div>' +
          '<div class="stat-grid">' +
            '<div class="stat-card">' +
              '<div class="stat-top"><span class="stat-icon-tile tile-green" v-html="icon(\'category\', 20)"></span></div>' +
              '<div><div class="stat-value">{{ catCount }}</div><div class="stat-label">{{ t(\'dash.categories\') }}</div></div>' +
            '</div>' +
            '<div class="stat-card">' +
              '<div class="stat-top"><span class="stat-icon-tile tile-cyan" v-html="icon(\'product\', 20)"></span></div>' +
              '<div><div class="stat-value">{{ prodCount }}</div><div class="stat-label">{{ t(\'dash.products\') }}</div></div>' +
            '</div>' +
            '<div class="stat-card">' +
              '<div class="stat-top"><span class="stat-icon-tile tile-gold" v-html="icon(\'order\', 20)"></span></div>' +
              '<div><div class="stat-value">{{ orderCount }}</div><div class="stat-label">{{ t(\'dash.orders\') }}</div></div>' +
            '</div>' +
            '<div class="stat-card">' +
              '<div class="stat-top">' +
                '<span class="stat-icon-tile tile-red" v-html="icon(\'wallet\', 20)"></span>' +
                '<span v-if="revenueDelta !== null" class="delta" :class="revenueDelta >= 0 ? \'up\' : \'down\'">' +
                  '{{ revenueDelta >= 0 ? \'+\' : \'\' }}{{ revenueDelta }}%' +
                '</span>' +
              '</div>' +
              '<div><div class="stat-value">{{ fmtMoney(revenue) }}</div><div class="stat-label">{{ t(\'dash.revenue\') }} · {{ t(\'dash.vsLastMonth\') }}</div></div>' +
            '</div>' +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="card">' +
              '<div class="card-head"><h3>{{ t(\'dash.trendTitle\') }}</h3></div>' +
              '<div class="card-body">' +
                '<div v-if="hasEcharts" ref="trendEl" class="chart-box chart-sm"></div>' +
                '<div v-else class="chart-fallback">{{ t(\'stat.noData\') }}</div>' +
              '</div>' +
            '</div>' +
            '<div class="card">' +
              '<div class="card-head">' +
                '<h3>{{ t(\'dash.recentOrders\') }}</h3>' +
                '<button class="btn-link" type="button" @click="$emit(\'navigate\', \'orders\')">{{ t(\'dash.viewAll\') }} →</button>' +
              '</div>' +
              '<table v-if="recentOrders.length" class="table table-sm">' +
                '<thead><tr><th>{{ t(\'order.no\') }}</th><th>{{ t(\'order.amount\') }}</th><th>{{ t(\'order.status\') }}</th></tr></thead>' +
                '<tbody>' +
                  '<tr v-for="o in recentOrders" :key="o.id">' +
                    '<td class="mono muted">{{ o.id }}</td>' +
                    '<td class="price">{{ fmtMoney(o.amount) }}</td>' +
                    '<td><span class="badge" :class="statusCls(o.status)">{{ statusText(o.status) }}</span></td>' +
                  '</tr>' +
                '</tbody>' +
              '</table>' +
              '<div v-else class="empty-state"><span class="empty-icon" v-html="icon(\'order\', 26)"></span><p>{{ t(\'common.empty\') }}</p></div>' +
            '</div>' +
          '</div>' +
          '<div v-if="health" class="card health-card">' +
            '<div class="health-score">' +
              '<div class="health-ring" :class="health.healthLabel" :style="{ \'--pct\': health.health }"><b>{{ health.health }}</b><span>/100</span></div>' +
              '<div><h3>{{ t(\'health.title\') }}</h3><p>{{ t(\'health.\' + health.healthLabel) }}</p></div>' +
            '</div>' +
            '<div class="health-stats">' +
              '<div class="health-stat"><span class="hs-icon hs-red" v-html="icon(\'alert\', 15)"></span><b>{{ health.outStock.length }}</b><span>{{ t(\'health.outStock\') }}</span></div>' +
              '<div class="health-stat"><span class="hs-icon hs-gold" v-html="icon(\'bell\', 15)"></span><b>{{ health.restock.length }}</b><span>{{ t(\'health.restock\') }}</span></div>' +
              '<div class="health-stat"><span class="hs-icon hs-blue" v-html="icon(\'clock\', 15)"></span><b>{{ health.slow.length }}</b><span>{{ t(\'health.slow\') }}</span></div>' +
              '<div class="health-stat"><span class="hs-icon hs-green" v-html="icon(\'wallet\', 15)"></span><b>{{ fmtMoney(health.totalProfit) }}</b><span>{{ t(\'health.profit\') }}</span></div>' +
            '</div>' +
            '<button class="btn btn-primary btn-sm" type="button" @click="$emit(\'navigate\', \'analytics\')">{{ t(\'health.view\') }} →</button>' +
          '</div>' +
        '</div>'
    });

    /* ------------------------------------------------------------
       Feature 3 — Category management (CRUD + pagination)
       ------------------------------------------------------------ */
    app.component('view-categories', {
      props: { categories: Array, products: Array, role: String },
      data: function () {
        return { page: 1, pageSize: 5, modal: false, editingId: null, form: { name: '' }, formError: '' };
      },
      computed: {
        canEdit: function () { return this.role === 'admin' || this.role === 'manager'; },
        pages: function () { return Math.max(1, Math.ceil(this.categories.length / this.pageSize)); },
        rows: function () {
          var s = (this.page - 1) * this.pageSize;
          return this.categories.slice(s, s + this.pageSize);
        }
      },
      watch: {
        'categories.length': function () { this.page = Math.min(this.page, this.pages); }
      },
      methods: {
        countOf: function (id) {
          return this.products.filter(function (p) { return p.categoryId === id; }).length;
        },
        dotStyle: function (id) {
          return { background: 'hsl(' + window.UI.hueOf(id) + ',65%,55%)' };
        },
        exportRows: function () {
          var head = ['ID', 'Name', 'Products'];
          var body = this.categories.map(function (c) {
            return [c.id, c.name, this.products.filter(function (p) { return p.categoryId === c.id; }).length];
          }.bind(this));
          return [head].concat(body);
        },
        doCsv: function () { exportCSV('categories', this.exportRows()); window.UI.toast(this.t('export.done'), 'success'); },
        doExcel: function () { exportExcel('categories', this.exportRows()); window.UI.toast(this.t('export.done'), 'success'); },
        openAdd: function () {
          this.form = { name: '' };
          this.editingId = null;
          this.formError = '';
          this.modal = true;
        },
        openEdit: function (row) {
          this.form = { name: row.name };
          this.editingId = row.id;
          this.formError = '';
          this.modal = true;
        },
        save: function () {
          var name = String(this.form.name || '').trim();
          if (!name) { this.formError = this.t('cat.nameRequired'); return; }
          if (this.editingId) {
            var row = this.categories.find(function (c) { return c.id === this.editingId; }.bind(this));
            if (row) row.name = name;
            window.UI.toast(this.t('toast.updated'), 'success');
          } else {
            this.categories.push({ id: window.UI.genId(this.categories, 'c', 4), name: name });
            window.UI.toast(this.t('toast.added'), 'success');
          }
          this.modal = false;
          this.$emit('changed');
        },
        remove: function (row) {
          var self = this;
          window.UI.confirm({
            title: this.t('common.deleteTitle'),
            message: this.t('common.deleteMsg') + ' 「' + row.name + '」',
            danger: true
          }).then(function (ok) {
            if (!ok) return;
            var i = self.categories.indexOf(row);
            if (i > -1) self.categories.splice(i, 1);
            self.page = Math.min(self.page, self.pages);
            window.UI.toast(self.t('toast.deleted'), 'success');
            self.$emit('changed');
          });
        }
      },
      template:
        '<div class="view">' +
          '<div class="view-head">' +
            '<div><h2>{{ t(\'cat.title\') }}</h2><p>{{ t(\'cat.subtitle\') }}</p></div>' +
            '<div class="toolbar">' +
              '<button class="btn btn-ghost btn-sm" type="button" @click="doCsv"><span class="btn-icon" v-html="icon(\'download\', 14)"></span>{{ t(\'export.csv\') }}</button>' +
              '<button class="btn btn-ghost btn-sm" type="button" @click="doExcel"><span class="btn-icon" v-html="icon(\'download\', 14)"></span>{{ t(\'export.excel\') }}</button>' +
              '<button v-if="canEdit" class="btn btn-primary" type="button" @click="openAdd"><span class="btn-icon" v-html="icon(\'plus\', 16)"></span>{{ t(\'common.add\') }}</button>' +
            '</div>' +
          '</div>' +
          '<p v-if="!canEdit" class="role-note"><span v-html="icon(\'info\', 14)"></span>{{ t(\'export.readOnly\') }}</p>' +
          '<div class="card">' +
            '<table class="table">' +
              '<thead><tr><th>{{ t(\'common.id\') }}</th><th>{{ t(\'cat.name\') }}</th><th class="ta-c">{{ t(\'cat.count\') }}</th><th class="ta-r">{{ t(\'common.actions\') }}</th></tr></thead>' +
              '<tbody>' +
                '<tr v-for="row in rows" :key="row.id">' +
                  '<td class="mono muted">{{ row.id }}</td>' +
                  '<td><span class="cat-chip"><span class="cat-dot" :style="dotStyle(row.id)"></span>{{ row.name }}</span></td>' +
                  '<td class="ta-c">{{ countOf(row.id) }}</td>' +
                  '<td class="ta-r">' +
                    '<template v-if="canEdit">' +
                      '<button class="icon-btn" type="button" :title="t(\'common.edit\')" @click="openEdit(row)" v-html="icon(\'edit\', 16)"></button>' +
                      '<button class="icon-btn danger" type="button" :title="t(\'common.delete\')" @click="remove(row)" v-html="icon(\'trash\', 16)"></button>' +
                    '</template>' +
                    '<span v-else class="muted">—</span>' +
                  '</td>' +
                '</tr>' +
                '<tr v-if="!rows.length"><td colspan="4"><div class="empty-state"><span class="empty-icon" v-html="icon(\'category\', 26)"></span><p>{{ t(\'common.empty\') }}</p></div></td></tr>' +
              '</tbody>' +
            '</table>' +
            '<table-pagination :total="categories.length" v-model:page="page" v-model:page-size="pageSize"></table-pagination>' +
          '</div>' +
          '<modal-box :visible="modal" :title="editingId ? t(\'cat.editTitle\') : t(\'cat.addTitle\')" @close="modal = false">' +
            '<div class="form">' +
              '<div>' +
                '<label class="form-label">{{ t(\'cat.name\') }}</label>' +
                '<input class="input" v-model="form.name" :placeholder="t(\'cat.namePh\')" @keyup.enter="save">' +
                '<p class="form-error" v-if="formError"><span v-html="icon(\'alert\', 14)"></span>{{ formError }}</p>' +
              '</div>' +
            '</div>' +
            '<template #footer>' +
              '<button class="btn btn-ghost" type="button" @click="modal = false">{{ t(\'common.cancel\') }}</button>' +
              '<button class="btn btn-primary" type="button" @click="save">{{ t(\'common.save\') }}</button>' +
            '</template>' +
          '</modal-box>' +
        '</div>'
    });

    /* ------------------------------------------------------------
       Feature 4 — Product management (filter, CRUD, details)
       ------------------------------------------------------------ */
    app.component('view-products', {
      props: { categories: Array, products: Array, highlightId: String, role: String },
      data: function () {
        return {
          page: 1, pageSize: 6, filter: 'all', modal: false, editingId: null, details: null,
          form: { name: '', categoryId: '', originalPrice: null, discountPrice: null, stock: null, cost: null, leadDays: null, description: '', sku: '', image: '' },
          formError: '',
          uploading: false
        };
      },
      computed: {
        canEdit: function () { return this.role === 'admin' || this.role === 'manager'; },
        filtered: function () {
          var self = this;
          if (this.filter === 'all') return this.products;
          return this.products.filter(function (p) { return p.categoryId === self.filter; });
        },
        pages: function () { return Math.max(1, Math.ceil(this.filtered.length / this.pageSize)); },
        rows: function () {
          var s = (this.page - 1) * this.pageSize;
          return this.filtered.slice(s, s + this.pageSize);
        },
        art: function () {
          if (!this.details) return '';
          return window.UI.productArt(this.details.name, this.details.id);
        }
      },
      watch: {
        filter: function () { this.page = 1; },
        'filtered.length': function () { this.page = Math.min(this.page, this.pages); }
      },
      methods: {
        catName: function (id) {
          var c = this.categories.find(function (x) { return x.id === id; });
          return c ? c.name : '—';
        },
        thumb: function (p) {
          if (p.image) {
            return '<img class="thumb-img" src="' + window.UI.escapeHtml(p.image) + '" alt="">';
          }
          return window.UI.productThumb(p.name, p.id);
        },
        thumbLarge: function (p) {
          if (p.image) {
            return '<img class="detail-img" src="' + window.UI.escapeHtml(p.image) + '" alt="">';
          }
          return window.UI.productArt(p.name, p.id);
        },
        pickImage: function (ev) {
          var file = ev.target.files && ev.target.files[0];
          if (!file) return;
          var self = this;
          var reader = new FileReader();
          reader.onload = function () {
            var dataUrl = String(reader.result || '');
            if (window.API && window.API.mode === 'server') {
              self.uploading = true;
              window.API.uploadImage(dataUrl).then(function (r) {
                self.uploading = false;
                if (r && r.ok) {
                  self.form.image = r.url;
                  window.UI.toast(self.t('products.imageUploaded'), 'success');
                } else {
                  window.UI.toast(self.t('import.error'), 'error');
                }
              });
            } else {
              if (dataUrl.length > 220 * 1024) {
                window.UI.toast(self.t('products.uploadHint'), 'info');
                return;
              }
              self.form.image = dataUrl;
              window.UI.toast(self.t('products.imageUploaded'), 'success');
            }
          };
          reader.readAsDataURL(file);
          ev.target.value = '';
        },
        clearImage: function () { this.form.image = ''; },
        downloadTemplate: function () {
          downloadFile('products-template.csv', 'text/csv;charset=utf-8',
            '\ufeffname,category,price,cost,stock,sku,leadDays\n' +
            'Wireless Mouse,Electronics,59,25,100,ELC-5001,5\n' +
            'Office Chair,Home & Living,320,180,30,HML-5002,12\n');
          window.UI.toast(this.t('export.done'), 'success');
        },
        pickImport: function (ev) {
          var file = ev.target.files && ev.target.files[0];
          if (!file) return;
          var self = this;
          var reader = new FileReader();
          reader.onload = function () {
            var text = String(reader.result || '');
            var imported = self.parseCsv(text);
            if (imported === 0) {
              window.UI.toast(self.t('import.error'), 'error');
            } else {
              window.UI.toast(imported + ' ' + self.t('import.done'), 'success');
              self.$emit('changed');
            }
          };
          reader.readAsText(file, 'utf-8');
          ev.target.value = '';
        },
        parseCsv: function (text) {
          var self = this;
          var lines = text.replace(/^\ufeff/, '').split(/\r?\n/).filter(function (l) {
            return l.trim().length > 0;
          });
          var count = 0;
          for (var i = 0; i < lines.length; i++) {
            var cells = lines[i].split(',').map(function (c) { return c.trim().replace(/^"|"$/g, ''); });
            if (i === 0 && /name/i.test(cells[0] || '')) continue;
            var name = cells[0];
            if (!name) continue;
            var catName = (cells[1] || '').trim();
            var price = Number(cells[2]);
            var cost = Number(cells[3]);
            var stock = Math.max(0, Math.floor(Number(cells[4]) || 0));
            var sku = String(cells[5] || '').trim();
            var lead = Math.min(90, Math.max(1, Math.floor(Number(cells[6]) || 7)));
            if (!(price > 0)) continue;
            if (!(cost > 0)) cost = Math.round(price * 0.6 * 100) / 100;
            if (cost > price) cost = price;
            var cat = this.categories.find(function (c) {
              return String(c.name).toLowerCase() === catName.toLowerCase();
            });
            var categoryId;
            if (cat) {
              categoryId = cat.id;
            } else if (catName) {
              categoryId = window.UI.genId(this.categories, 'c', 2);
              this.categories.push({ id: categoryId, name: catName });
            } else {
              categoryId = this.categories.length ? this.categories[0].id : 'c01';
            }
            var product = {
              id: window.UI.genId(this.products, 'p', 4),
              name: name,
              categoryId: categoryId,
              originalPrice: price,
              discountPrice: price,
              stock: stock,
              cost: cost,
              leadDays: lead,
              description: 'Imported from CSV.',
              sku: sku || (window.UI.genId([], 'SKU', 4)),
              image: '',
              createdAt: new Date().toISOString().slice(0, 10)
            };
            this.products.push(product);
            count += 1;
          }
          return count;
        },
        dotStyle: function (id) {
          return { background: 'hsl(' + window.UI.hueOf(id) + ',65%,55%)' };
        },
        stockBadge: function (st) {
          if (st <= 0) return { cls: 'badge-cancelled', txt: this.t('prod.outStock') };
          if (st < 10) return { cls: 'badge-pending', txt: this.t('prod.lowStock') };
          return { cls: 'badge-completed', txt: this.t('prod.inStock') };
        },
        openAdd: function () {
          this.form = { name: '', categoryId: this.categories.length ? this.categories[0].id : '', originalPrice: null, discountPrice: null, stock: null, cost: null, leadDays: 7, description: '', sku: '', image: '' };
          this.editingId = null;
          this.formError = '';
          this.modal = true;
        },
        openEdit: function (row) {
          this.form = {
            name: row.name, categoryId: row.categoryId,
            originalPrice: row.originalPrice, discountPrice: row.discountPrice,
            stock: row.stock, cost: row.cost, leadDays: row.leadDays || 7,
            description: row.description || '',
            sku: row.sku || '',
            image: row.image || ''
          };
          this.editingId = row.id;
          this.formError = '';
          this.modal = true;
        },
        showDetails: function (row) { this.details = row; },
        exportRows: function () {
          var head = ['ID', 'SKU', 'Name', 'Category', 'Original price', 'Sale price', 'Stock', 'Unit cost', 'Lead days'];
          var body = this.products.map(function (p) {
            return [p.id, p.sku || '', p.name, this.catName(p.categoryId), p.originalPrice, p.discountPrice, p.stock, p.cost, p.leadDays || 7];
          }.bind(this));
          return [head].concat(body);
        },
        doCsv: function () { exportCSV('products', this.exportRows()); window.UI.toast(this.t('export.done'), 'success'); },
        doExcel: function () { exportExcel('products', this.exportRows()); window.UI.toast(this.t('export.done'), 'success'); },
        save: function () {
          var f = this.form;
          var name = String(f.name || '').trim();
          if (!name) { this.formError = this.t('prod.nameRequired'); return; }
          if (!f.categoryId) { this.formError = this.t('prod.categoryRequired'); return; }
          var op = Number(f.originalPrice), dp = Number(f.discountPrice), st = Number(f.stock);
          var cost = Number(f.cost), lead = Number(f.leadDays);
          if (!(op > 0) || !(dp > 0)) { this.formError = this.t('prod.priceInvalid'); return; }
          if (dp > op) { this.formError = this.t('prod.discLower'); return; }
          if (!Number.isInteger(st) || st < 0) { this.formError = this.t('prod.stockInvalid'); return; }
          if (!(cost > 0) || cost > dp) { this.formError = this.t('prod.costInvalid'); return; }
          if (!Number.isInteger(lead) || lead < 1 || lead > 90) { this.formError = this.t('prod.leadInvalid'); return; }
          var payload = {
            name: name, categoryId: f.categoryId,
            originalPrice: op, discountPrice: dp, stock: st,
            cost: cost, leadDays: lead,
            description: String(f.description || '').trim(),
            sku: String(f.sku || '').trim(),
            image: String(f.image || '')
          };
          if (this.editingId) {
            var row = this.products.find(function (p) { return p.id === this.editingId; }.bind(this));
            if (row) Object.assign(row, payload);
            window.UI.toast(this.t('toast.updated'), 'success');
          } else {
            payload.id = window.UI.genId(this.products, 'p', 4);
            payload.createdAt = new Date().toISOString().slice(0, 10);
            this.products.push(payload);
            window.UI.toast(this.t('toast.added'), 'success');
          }
          this.modal = false;
          this.$emit('changed');
        },
        remove: function (row) {
          var self = this;
          window.UI.confirm({
            title: this.t('common.deleteTitle'),
            message: this.t('common.deleteMsg') + ' 「' + row.name + '」',
            danger: true
          }).then(function (ok) {
            if (!ok) return;
            var i = self.products.indexOf(row);
            if (i > -1) self.products.splice(i, 1);
            self.page = Math.min(self.page, self.pages);
            window.UI.toast(self.t('toast.deleted'), 'success');
            self.$emit('changed');
          });
        }
      },
      template:
        '<div class="view">' +
          '<div class="view-head">' +
            '<div><h2>{{ t(\'prod.title\') }}</h2><p>{{ t(\'prod.subtitle\') }}</p></div>' +
            '<div class="toolbar">' +
              '<select class="select" v-model="filter">' +
                '<option value="all">{{ t(\'common.all\') }}</option>' +
                '<option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>' +
              '</select>' +
              '<button v-if="canEdit" class="btn btn-ghost btn-sm" type="button" @click="downloadTemplate"><span class="btn-icon" v-html="icon(\'download\', 14)"></span>{{ t(\'import.template\') }}</button>' +
              '<button v-if="canEdit" class="btn btn-ghost btn-sm" type="button" @click="$refs.csvInput.click()"><span class="btn-icon" v-html="icon(\'upload\', 14)"></span>{{ t(\'import.title\') }}</button>' +
              '<input ref="csvInput" type="file" accept=".csv,text/csv" style="display:none" @change="pickImport">' +
              '<button class="btn btn-ghost btn-sm" type="button" @click="doCsv"><span class="btn-icon" v-html="icon(\'download\', 14)"></span>{{ t(\'export.csv\') }}</button>' +
              '<button class="btn btn-ghost btn-sm" type="button" @click="doExcel"><span class="btn-icon" v-html="icon(\'download\', 14)"></span>{{ t(\'export.excel\') }}</button>' +
              '<button v-if="canEdit" class="btn btn-primary" type="button" @click="openAdd"><span class="btn-icon" v-html="icon(\'plus\', 16)"></span>{{ t(\'common.add\') }}</button>' +
            '</div>' +
          '</div>' +
          '<p v-if="!canEdit" class="role-note"><span v-html="icon(\'info\', 14)"></span>{{ t(\'export.readOnly\') }}</p>' +
          '<div class="card">' +
            '<table class="table">' +
              '<thead><tr><th>{{ t(\'common.id\') }}</th><th>{{ t(\'products.sku\') }}</th><th>{{ t(\'prod.name\') }}</th><th>{{ t(\'prod.category\') }}</th><th class="ta-r">{{ t(\'prod.discPrice\') }}</th><th class="ta-c">{{ t(\'prod.stock\') }}</th><th class="ta-r">{{ t(\'common.actions\') }}</th></tr></thead>' +
              '<tbody>' +
                '<tr v-for="p in rows" :key="p.id" :class="{ \'row-flash\': highlightId === p.id }">' +
                  '<td class="mono muted">{{ p.id }}</td>' +
                  '<td class="mono muted">{{ p.sku || \'—\' }}</td>' +
                  '<td><span class="cell-name"><span class="thumb" v-html="thumb(p)"></span>{{ p.name }}</span></td>' +
                  '<td><span class="cat-chip"><span class="cat-dot" :style="dotStyle(p.categoryId)"></span>{{ catName(p.categoryId) }}</span></td>' +
                  '<td class="ta-r price">{{ fmtMoney(p.discountPrice) }}</td>' +
                  '<td class="ta-c">{{ p.stock }}</td>' +
                  '<td class="ta-r">' +
                    '<button class="icon-btn" type="button" :title="t(\'common.details\')" @click="showDetails(p)" v-html="icon(\'eye\', 16)"></button>' +
                    '<template v-if="canEdit">' +
                      '<button class="icon-btn" type="button" :title="t(\'common.edit\')" @click="openEdit(p)" v-html="icon(\'edit\', 16)"></button>' +
                      '<button class="icon-btn danger" type="button" :title="t(\'common.delete\')" @click="remove(p)" v-html="icon(\'trash\', 16)"></button>' +
                    '</template>' +
                  '</td>' +
                '</tr>' +
                '<tr v-if="!rows.length"><td colspan="7"><div class="empty-state"><span class="empty-icon" v-html="icon(\'product\', 26)"></span><p>{{ filter === \'all\' ? t(\'common.empty\') : t(\'prod.emptyFilter\') }}</p></div></td></tr>' +
              '</tbody>' +
            '</table>' +
            '<table-pagination :total="filtered.length" v-model:page="page" v-model:page-size="pageSize"></table-pagination>' +
          '</div>' +
          '<modal-box :visible="modal" :title="editingId ? t(\'prod.editTitle\') : t(\'prod.addTitle\')" width="620px" @close="modal = false">' +
            '<div class="form">' +
              '<div class="form-grid">' +
                '<div class="full">' +
                  '<label class="form-label">{{ t(\'prod.name\') }}</label>' +
                  '<input class="input" v-model="form.name" :placeholder="t(\'prod.namePh\')">' +
                '</div>' +
                '<div>' +
                  '<label class="form-label">{{ t(\'prod.category\') }}</label>' +
                  '<select class="select" v-model="form.categoryId">' +
                    '<option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>' +
                  '</select>' +
                '</div>' +
                '<div>' +
                  '<label class="form-label">{{ t(\'products.sku\') }}</label>' +
                  '<input class="input" v-model="form.sku" placeholder="ELC-0001">' +
                '</div>' +
                '<div>' +
                  '<label class="form-label">{{ t(\'prod.stock\') }}</label>' +
                  '<input class="input" type="number" min="0" step="1" v-model="form.stock">' +
                '</div>' +
                '<div>' +
                  '<label class="form-label">{{ t(\'prod.origPrice\') }}</label>' +
                  '<input class="input" type="number" min="0" step="0.01" v-model="form.originalPrice">' +
                '</div>' +
                '<div>' +
                  '<label class="form-label">{{ t(\'prod.discPrice\') }}</label>' +
                  '<input class="input" type="number" min="0" step="0.01" v-model="form.discountPrice">' +
                '</div>' +
                '<div>' +
                  '<label class="form-label">{{ t(\'prod.cost\') }}</label>' +
                  '<input class="input" type="number" min="0" step="0.01" v-model="form.cost">' +
                '</div>' +
                '<div>' +
                  '<label class="form-label">{{ t(\'prod.leadDays\') }}</label>' +
                  '<input class="input" type="number" min="1" max="90" step="1" v-model="form.leadDays">' +
                '</div>' +
                '<div class="full">' +
                  '<label class="form-label">{{ t(\'products.uploadImage\') }}</label>' +
                  '<div class="image-upload" @click="$refs.imgInput.click()">' +
                    '<span v-if="form.image" class="iu-preview"><img :src="form.image" alt=""></span>' +
                    '<span v-else class="iu-placeholder"><span v-html="icon(\'upload\', 22)"></span>{{ uploading ? \'…\' : t(\'products.uploadHint\') }}</span>' +
                    '<button v-if="form.image" class="icon-btn danger iu-clear" type="button" title="×" @click.stop="clearImage">×</button>' +
                  '</div>' +
                  '<input ref="imgInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none" @change="pickImage">' +
                '</div>' +
                '<div class="full">' +
                  '<label class="form-label">{{ t(\'prod.desc\') }}</label>' +
                  '<textarea class="textarea" v-model="form.description" :placeholder="t(\'prod.descPh\')"></textarea>' +
                '</div>' +
              '</div>' +
              '<p class="form-error" v-if="formError"><span v-html="icon(\'alert\', 14)"></span>{{ formError }}</p>' +
            '</div>' +
            '<template #footer>' +
              '<button class="btn btn-ghost" type="button" @click="modal = false">{{ t(\'common.cancel\') }}</button>' +
              '<button class="btn btn-primary" type="button" @click="save">{{ t(\'common.save\') }}</button>' +
            '</template>' +
          '</modal-box>' +
          '<modal-box :visible="!!details" :title="t(\'prod.detailsTitle\')" width="700px" @close="details = null">' +
            '<div v-if="details" class="product-detail">' +
              '<div class="product-art" v-html="thumbLarge(details)"></div>' +
              '<div class="product-info">' +
                '<h3>{{ details.name }}</h3>' +
                '<ul class="info-list">' +
                  '<li><span>{{ t(\'common.id\') }}</span><b class="mono">{{ details.id }}</b></li>' +
                  '<li><span>{{ t(\'products.sku\') }}</span><b class="mono">{{ details.sku || \'—\' }}</b></li>' +
                  '<li><span>{{ t(\'prod.category\') }}</span><b>{{ catName(details.categoryId) }}</b></li>' +
                  '<li><span>{{ t(\'prod.origPrice\') }}</span><b class="strike muted">{{ fmtMoney(details.originalPrice) }}</b></li>' +
                  '<li><span>{{ t(\'prod.discPrice\') }}</span><b class="price">{{ fmtMoney(details.discountPrice) }}</b></li>' +
                  '<li><span>{{ t(\'prod.stock\') }}</span><b>{{ details.stock }} <span class="badge" :class="stockBadge(details.stock).cls">{{ stockBadge(details.stock).txt }}</span></b></li>' +
                  '<li><span>{{ t(\'prod.cost\') }}</span><b class="muted">{{ fmtMoney(details.cost) }}</b></li>' +
                  '<li><span>{{ t(\'prod.leadDays\') }}</span><b>{{ details.leadDays || 7 }} days</b></li>' +
                '</ul>' +
                '<p class="product-desc"><span>{{ t(\'prod.desc\') }}</span>{{ details.description || \'—\' }}</p>' +
              '</div>' +
            '</div>' +
          '</modal-box>' +
        '</div>'
    });

    /* ------------------------------------------------------------
       Feature 5 — Order management (search on demand, details)
       ------------------------------------------------------------ */
    app.component('view-orders', {
      props: { orders: Array, highlightId: String, role: String },
      data: function () {
        return { searchInput: '', applied: '', statusFilter: 'all', page: 1, pageSize: 8, details: null, settings: {} };
      },
      mounted: function () {
        var self = this;
        if (window.API && window.API.mode === 'server') {
          window.API.settingsGet().then(function (r) {
            if (r && r.settings) self.settings = r.settings;
          });
        } else {
          this.settings = window.Store.load('settings', window.SeedData.settings);
        }
      },
      computed: {
        canDelete: function () { return this.role === 'admin' || this.role === 'manager'; },
        canStatus: function () { return this.role === 'admin' || this.role === 'manager' || this.role === 'cashier'; },
        filtered: function () {
          var q = this.applied.toLowerCase();
          var self = this;
          return this.orders.filter(function (o) {
            var matchQ = !q || String(o.id).toLowerCase().indexOf(q) > -1;
            var matchS = self.statusFilter === 'all' || o.status === self.statusFilter;
            return matchQ && matchS;
          });
        },
        pages: function () { return Math.max(1, Math.ceil(this.filtered.length / this.pageSize)); },
        rows: function () {
          var s = (this.page - 1) * this.pageSize;
          return this.filtered.slice(s, s + this.pageSize);
        }
      },
      watch: {
        applied: function () { this.page = 1; },
        statusFilter: function () { this.page = 1; },
        'filtered.length': function () { this.page = Math.min(this.page, this.pages); }
      },
      methods: {
        applySearch: function () { this.applied = String(this.searchInput || '').trim(); },
        resetSearch: function () { this.searchInput = ''; this.applied = ''; this.statusFilter = 'all'; },
        showDetails: function (row) { this.details = row; },
        lineTotal: function (l) { return (Number(l.price) || 0) * (Number(l.qty) || 0); },
        exportRows: function () {
          var head = ['Order', 'Amount', 'Time', 'Status', 'Customer', 'Phone', 'Items'];
          var body = this.orders.map(function (o) {
            return [o.id, o.amount, o.time, o.status, o.customer || '', o.phone || '', (o.items || []).length];
          });
          return [head].concat(body);
        },
        doCsv: function () { exportCSV('orders', this.exportRows()); window.UI.toast(this.t('export.done'), 'success'); },
        doExcel: function () { exportExcel('orders', this.exportRows()); window.UI.toast(this.t('export.done'), 'success'); },
        printInv: function (row) {
          var self = this;
          printInvoice(row, this.t, this.settings, function (invoiceNo, counter) {
            row.invoiceNo = invoiceNo;
            var updated = Object.assign({}, self.settings, { invoiceCounter: counter });
            if (window.API && window.API.mode === 'server') {
              window.API.settingsPut(updated);
            } else {
              window.Store.save('settings', updated);
            }
            self.settings = updated;
            self.$emit('changed');
          });
        },
        setStatus: function (row, status) {
          if (window.API && window.API.mode === 'server') {
            var self = this;
            window.API.orderPatch(row.id, status).then(function (r) {
              if (r && r.ok) {
                row.status = status;
                window.UI.toast(self.t('toast.updated'), 'success');
                self.$emit('changed');
              }
            });
          } else {
            row.status = status;
            window.UI.toast(this.t('toast.updated'), 'success');
            this.$emit('changed');
          }
        },
        remove: function (row) {
          var self = this;
          window.UI.confirm({
            title: this.t('common.deleteTitle'),
            message: this.t('common.deleteMsg') + ' 「' + row.id + '」',
            danger: true
          }).then(function (ok) {
            if (!ok) return;
            var i = self.orders.indexOf(row);
            if (i > -1) self.orders.splice(i, 1);
            self.page = Math.min(self.page, self.pages);
            window.UI.toast(self.t('toast.deleted'), 'success');
            self.$emit('changed');
          });
        }
      },
      template:
        '<div class="view">' +
          '<div class="view-head">' +
            '<div><h2>{{ t(\'order.title\') }}</h2><p>{{ t(\'order.subtitle\') }}</p></div>' +
            '<div class="toolbar">' +
              '<input class="input" v-model="searchInput" :placeholder="t(\'order.searchPh\')" @keyup.enter="applySearch">' +
              '<button class="btn btn-primary" type="button" @click="applySearch"><span class="btn-icon" v-html="icon(\'search\', 15)"></span>{{ t(\'common.search\') }}</button>' +
              '<button class="btn btn-ghost" type="button" @click="resetSearch">{{ t(\'common.reset\') }}</button>' +
              '<select class="select" v-model="statusFilter">' +
                '<option value="all">{{ t(\'common.all\') }}</option>' +
                '<option value="pending">{{ t(\'st.pending\') }}</option>' +
                '<option value="paid">{{ t(\'st.paid\') }}</option>' +
                '<option value="shipped">{{ t(\'st.shipped\') }}</option>' +
                '<option value="completed">{{ t(\'st.completed\') }}</option>' +
                '<option value="cancelled">{{ t(\'st.cancelled\') }}</option>' +
              '</select>' +
              '<button class="btn btn-ghost btn-sm" type="button" @click="doCsv"><span class="btn-icon" v-html="icon(\'download\', 14)"></span>{{ t(\'export.csv\') }}</button>' +
              '<button class="btn btn-ghost btn-sm" type="button" @click="doExcel"><span class="btn-icon" v-html="icon(\'download\', 14)"></span>{{ t(\'export.excel\') }}</button>' +
            '</div>' +
          '</div>' +
          '<div class="card">' +
            '<table class="table">' +
              '<thead><tr><th>{{ t(\'order.no\') }}</th><th class="ta-r">{{ t(\'order.amount\') }}</th><th>{{ t(\'order.time\') }}</th><th>{{ t(\'order.status\') }}</th><th class="ta-r">{{ t(\'common.actions\') }}</th></tr></thead>' +
              '<tbody>' +
                '<tr v-for="o in rows" :key="o.id" :class="{ \'row-flash\': highlightId === o.id }">' +
                  '<td><span class="mono muted">{{ o.id }}</span><div v-if="o.paymentRef" class="muted mono ref-chip">{{ o.paymentRef }}</div></td>' +
                  '<td class="ta-r price">{{ fmtMoney(o.amount) }}</td>' +
                  '<td class="muted">{{ fmtDateTime(o.time) }}</td>' +
                  '<td><span class="badge" :class="statusCls(o.status)">{{ statusText(o.status) }}</span></td>' +
                  '<td class="ta-r">' +
                    '<button class="icon-btn" type="button" :title="t(\'common.details\')" @click="showDetails(o)" v-html="icon(\'eye\', 16)"></button>' +
                    '<button class="icon-btn" type="button" :title="t(\'invoice.print\')" @click="printInv(o)" v-html="icon(\'print\', 16)"></button>' +
                    '<button v-if="canDelete" class="icon-btn danger" type="button" :title="t(\'common.delete\')" @click="remove(o)" v-html="icon(\'trash\', 16)"></button>' +
                  '</td>' +
                '</tr>' +
                '<tr v-if="!rows.length"><td colspan="5"><div class="empty-state"><span class="empty-icon" v-html="icon(\'order\', 26)"></span><p>{{ t(\'common.empty\') }}</p></div></td></tr>' +
              '</tbody>' +
            '</table>' +
            '<table-pagination :total="filtered.length" v-model:page="page" v-model:page-size="pageSize"></table-pagination>' +
          '</div>' +
          '<modal-box :visible="!!details" :title="t(\'order.detailsTitle\')" width="680px" @close="details = null">' +
            '<div v-if="details">' +
              '<div class="order-summary">' +
                '<div><span>{{ t(\'order.no\') }}</span><b class="mono">{{ details.id }}</b></div>' +
                '<div><span>{{ t(\'order.status\') }}</span><b><span class="badge" :class="statusCls(details.status)">{{ statusText(details.status) }}</span></b></div>' +
                '<div><span>{{ t(\'order.time\') }}</span><b>{{ fmtDateTime(details.time) }}</b></div>' +
                '<div><span>{{ t(\'order.items\') }}</span><b>{{ details.items.length }} {{ t(\'common.items\') }}</b></div>' +
                '<div v-if="details.customer"><span>{{ t(\'invoice.customer\') }}</span><b>{{ details.customer }} · {{ details.phone }}</b></div>' +
                '<div v-if="details.paymentRef"><span>{{ t(\'shop.payRef\') }}</span><b class="mono">{{ details.paymentRef }} <span class="badge badge-paid">{{ details.paymentMethod || details.payment }}</span></b></div>' +
              '</div>' +
              '<table class="table table-sm">' +
                '<thead><tr><th>{{ t(\'order.product\') }}</th><th class="ta-r">{{ t(\'order.unitPrice\') }}</th><th class="ta-c">{{ t(\'order.qty\') }}</th><th class="ta-r">{{ t(\'order.subtotal\') }}</th></tr></thead>' +
                '<tbody>' +
                  '<tr v-for="(l, li) in details.items" :key="li">' +
                    '<td>{{ l.productName }}</td>' +
                    '<td class="ta-r muted">{{ fmtMoney(l.price) }}</td>' +
                    '<td class="ta-c">{{ l.qty }}</td>' +
                    '<td class="ta-r">{{ fmtMoney(lineTotal(l)) }}</td>' +
                  '</tr>' +
                  '<tr class="order-total-row"><td colspan="3" class="ta-r">{{ t(\'order.total\') }}</td><td class="ta-r price">{{ fmtMoney(details.amount) }}</td></tr>' +
                '</tbody>' +
              '</table>' +
              '<div v-if="canStatus" class="order-status-actions">' +
                '<span class="muted">{{ t(\'order.status\') }}:</span>' +
                '<button v-for="st in [\'paid\',\'pending\',\'shipped\',\'delivered\',\'completed\',\'cancelled\']" :key="st"' +
                  ' class="btn btn-sm" :class="details.status === st ? \'btn-primary\' : \'btn-ghost\'" type="button" @click="setStatus(details, st)">{{ statusText(st) }}</button>' +
              '</div>' +
              '<div class="order-actions"><button class="btn btn-primary" type="button" @click="printInv(details)"><span class="btn-icon" v-html="icon(\'print\', 15)"></span>{{ t(\'invoice.print\') }}</button></div>' +
            '</div>' +
          '</modal-box>' +
        '</div>'
    });

    /* ------------------------------------------------------------
       Feature 5b — User management (admin only, multi-role)
       ------------------------------------------------------------ */
    app.component('view-users', {
      props: { role: String },
      data: function () {
        return {
          users: [], loading: true, modal: false, editing: null,
          form: { username: '', password: '', role: 'viewer' }, formError: '',
          roles: [
            { value: 'admin', label: '' },
            { value: 'manager', label: '' },
            { value: 'cashier', label: '' },
            { value: 'viewer', label: '' }
          ]
        };
      },
      computed: {
        canManage: function () { return this.role === 'admin'; }
      },
      mounted: function () {
        this.refresh();
      },
      methods: {
        refresh: function () {
          var self = this;
          this.loading = true;
          if (window.API && window.API.mode === 'server') {
            window.API.usersList().then(function (r) {
              self.users = (r && r.users) || [];
              self.loading = false;
            });
          } else {
            var acc = window.Store.load('account', null);
            this.users = acc ? [{ username: acc.username, role: 'admin', created: acc.created, updated: acc.updated }] : [];
            this.loading = false;
          }
        },
        roleLabel: function (r) {
          var map = {
            admin: this.t('users.roleAdmin'),
            manager: this.t('users.roleManager'),
            cashier: this.t('users.roleCashier'),
            viewer: this.t('users.roleViewer')
          };
          return map[r] || r;
        },
        fmtDate: function (ts) {
          if (!ts) return '—';
          var d = new Date(ts);
          var pad = function (n) { return String(n).padStart(2, '0'); };
          return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
        },
        openAdd: function () {
          this.form = { username: '', password: '', role: 'viewer' };
          this.editing = null;
          this.formError = '';
          this.modal = true;
        },
        openEdit: function (row) {
          this.form = { username: row.username, password: '', role: row.role };
          this.editing = row;
          this.formError = '';
          this.modal = true;
        },
        save: function () {
          var self = this;
          var u = String(this.form.username || '').trim();
          var p = String(this.form.password || '');
          var role = this.form.role;
          if (!u || (!this.editing && !p)) { this.formError = this.t('users.fillAll'); return; }
          if (p && p.length < 6) { this.formError = this.t('users.need6'); return; }
          if (window.API && window.API.mode === 'server') {
            var done = function (r) {
              if (!r || !r.ok) {
                self.formError = (r && r.reason === 'exists') ? self.t('users.exists')
                  : (r && r.reason === 'cant-demote-self') ? self.t('users.cantDemote') : self.t('users.fillAll');
                return;
              }
              self.modal = false;
              window.UI.toast(self.editing ? self.t('users.updated') : self.t('users.created'), 'success');
              self.refresh();
            };
            if (this.editing) {
              var fields = { role: role };
              if (p) fields.password = p;
              window.API.userUpdate(u, fields).then(done);
            } else {
              window.API.userCreate(u, p, role).then(done);
            }
          } else {
            this.modal = false;
            window.UI.toast(this.t('users.adminOnly'), 'info');
          }
        },
        remove: function (row) {
          var self = this;
          window.UI.confirm({
            title: this.t('common.deleteTitle'),
            message: this.t('common.deleteMsg') + ' 「' + row.username + '」',
            danger: true
          }).then(function (ok) {
            if (!ok) return;
            if (window.API && window.API.mode === 'server') {
              window.API.userDelete(row.username).then(function (r) {
                if (!r || !r.ok) {
                  window.UI.toast(r && r.reason === 'cant-delete-self' ? self.t('users.cantDeleteSelf') : self.t('users.adminOnly'), 'error');
                  return;
                }
                window.UI.toast(self.t('users.deleted'), 'success');
                self.refresh();
              });
            }
          });
        }
      },
      template:
        '<div class="view">' +
          '<div class="view-head">' +
            '<div><h2>{{ t(\'users.title\') }}</h2><p>{{ t(\'users.subtitle\') }}</p></div>' +
            '<button v-if="canManage" class="btn btn-primary" type="button" @click="openAdd"><span class="btn-icon" v-html="icon(\'plus\', 16)"></span>{{ t(\'users.addTitle\') }}</button>' +
          '</div>' +
          '<div class="card">' +
            '<table class="table">' +
              '<thead><tr><th>{{ t(\'users.username\') }}</th><th>{{ t(\'users.role\') }}</th><th>{{ t(\'users.twofa\') }}</th><th>{{ t(\'users.createdAt\') }}</th><th>{{ t(\'users.lastActive\') }}</th><th class="ta-r">{{ t(\'common.actions\') }}</th></tr></thead>' +
              '<tbody>' +
                '<tr v-for="u in users" :key="u.username">' +
                  '<td><span class="cell-name"><span class="thumb thumb-user" v-html="icon(\'user\', 14)"></span><b>{{ u.username }}</b></span></td>' +
                  '<td><span class="badge" :class="\'badge-role-\' + u.role">{{ roleLabel(u.role) }}</span></td>' +
                  '<td><span class="badge" :class="u.totp ? \'badge-completed\' : \'badge-muted\'"><span v-html="icon(u.totp ? \'shield\' : \'shieldOff\', 11)"></span>{{ u.totp ? t(\'users.twofaOn\') : t(\'users.twofaOff\') }}</span></td>' +
                  '<td class="muted">{{ fmtDate(u.created) }}</td>' +
                  '<td class="muted">{{ fmtDate(u.updated) }}</td>' +
                  '<td class="ta-r">' +
                    '<template v-if="canManage">' +
                      '<button class="icon-btn" type="button" :title="t(\'common.edit\')" @click="openEdit(u)" v-html="icon(\'edit\', 16)"></button>' +
                      '<button class="icon-btn danger" type="button" :title="t(\'common.delete\')" @click="remove(u)" v-html="icon(\'trash\', 16)"></button>' +
                    '</template>' +
                  '</td>' +
                '</tr>' +
                '<tr v-if="!loading && !users.length"><td colspan="6"><div class="empty-state"><span class="empty-icon" v-html="icon(\'user\', 26)"></span><p>{{ t(\'common.empty\') }}</p></div></td></tr>' +
              '</tbody>' +
            '</table>' +
          '</div>' +
          '<modal-box :visible="modal" :title="editing ? t(\'users.editTitle\') : t(\'users.addTitle\')" width="460px" @close="modal = false">' +
            '<div class="form">' +
              '<div>' +
                '<label class="form-label">{{ t(\'users.username\') }}</label>' +
                '<input class="input" v-model="form.username" :disabled="!!editing">' +
              '</div>' +
              '<div>' +
                '<label class="form-label">{{ t(\'users.role\') }}</label>' +
                '<select class="select" v-model="form.role">' +
                  '<option v-for="r in roles" :key="r.value" :value="r.value">{{ roleLabel(r.value) }}</option>' +
                '</select>' +
              '</div>' +
              '<div>' +
                '<label class="form-label">{{ t(\'users.password\') }}</label>' +
                '<input class="input" type="password" v-model="form.password" :placeholder="editing ? t(\'users.passwordPh\') : t(\'users.passwordPh\')">' +
              '</div>' +
              '<p class="form-error" v-if="formError"><span v-html="icon(\'alert\', 14)"></span>{{ formError }}</p>' +
            '</div>' +
            '<template #footer>' +
              '<button class="btn btn-ghost" type="button" @click="modal = false">{{ t(\'common.cancel\') }}</button>' +
              '<button class="btn btn-primary" type="button" @click="save">{{ t(\'common.save\') }}</button>' +
            '</template>' +
          '</modal-box>' +
        '</div>'
    });

    /* ------------------------------------------------------------
       Feature 5c — Customer management (light CRM, admin/manager
       edit, all roles can browse)
       ------------------------------------------------------------ */
    app.component('view-customers', {
      props: { orders: Array, role: String },
      data: function () {
        return {
          customers: [], loading: true, modal: false, editing: null, details: null,
          form: { name: '', phone: '', email: '', address: '' }, formError: ''
        };
      },
      computed: {
        canEdit: function () { return this.role === 'admin' || this.role === 'manager'; },
        history: function () {
          var self = this;
          if (!this.details) return [];
          return this.orders.filter(function (o) {
            return o.customerId === self.details.id || o.phone === self.details.phone;
          }).slice(0, 20);
        }
      },
      mounted: function () { this.refresh(); },
      methods: {
        refresh: function () {
          var self = this;
          this.loading = true;
          if (window.API && window.API.mode === 'server') {
            window.API.customersList().then(function (r) {
              self.customers = (r && r.customers) || [];
              self.loading = false;
            });
          } else {
            this.customers = window.Store.load('customers', window.SeedData.customers);
            this.loading = false;
          }
        },
        ordersOf: function (c) {
          return this.orders.filter(function (o) {
            return o.customerId === c.id || o.phone === c.phone;
          }).length;
        },
        spentOf: function (c) {
          return this.orders.filter(function (o) {
            return o.customerId === c.id || o.phone === c.phone;
          }).reduce(function (s, o) { return s + (Number(o.amount) || 0); }, 0);
        },
        fmtDate: function (ts) {
          if (!ts) return '—';
          var d = new Date(ts);
          var pad = function (n) { return String(n).padStart(2, '0'); };
          return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
        },
        openAdd: function () {
          this.form = { name: '', phone: '', email: '', address: '' };
          this.editing = null;
          this.formError = '';
          this.modal = true;
        },
        openEdit: function (row) {
          this.form = { name: row.name, phone: row.phone || '', email: row.email || '', address: row.address || '' };
          this.editing = row;
          this.formError = '';
          this.modal = true;
        },
        save: function () {
          var self = this;
          var name = String(this.form.name || '').trim();
          if (!name) { this.formError = this.t('customers.fillAll'); return; }
          var fields = {
            name: name,
            phone: String(this.form.phone || '').trim(),
            email: String(this.form.email || '').trim(),
            address: String(this.form.address || '').trim()
          };
          var done = function () {
            self.modal = false;
            window.UI.toast(self.editing ? self.t('customers.updatedOk') : self.t('customers.createdOk'), 'success');
            self.refresh();
          };
          if (window.API && window.API.mode === 'server') {
            var call = this.editing
              ? window.API.customerUpdate(this.editing.id, fields)
              : window.API.customerCreate(fields);
            call.then(function (r) {
              if (r && r.ok) done();
              else { self.formError = self.t('customers.fillAll'); }
            });
          } else {
            if (this.editing) {
              Object.assign(this.editing, fields);
            } else {
              this.customers.push(Object.assign({ id: window.UI.genId(this.customers, 'cu', 3), created: Date.now() }, fields));
            }
            window.Store.save('customers', this.customers);
            done();
          }
        },
        remove: function (row) {
          var self = this;
          window.UI.confirm({
            title: this.t('common.deleteTitle'),
            message: this.t('common.deleteMsg') + ' 「' + row.name + '」',
            danger: true
          }).then(function (ok) {
            if (!ok) return;
            if (window.API && window.API.mode === 'server') {
              window.API.customerDelete(row.id).then(function (r) {
                if (r && r.ok) {
                  window.UI.toast(self.t('customers.deletedOk'), 'success');
                  self.refresh();
                }
              });
            } else {
              var i = self.customers.indexOf(row);
              if (i > -1) self.customers.splice(i, 1);
              window.Store.save('customers', self.customers);
              window.UI.toast(self.t('customers.deletedOk'), 'success');
            }
          });
        }
      },
      template:
        '<div class="view">' +
          '<div class="view-head">' +
            '<div><h2>{{ t(\'customers.title\') }}</h2><p>{{ t(\'customers.subtitle\') }}</p></div>' +
            '<button v-if="canEdit" class="btn btn-primary" type="button" @click="openAdd"><span class="btn-icon" v-html="icon(\'plus\', 16)"></span>{{ t(\'customers.addTitle\') }}</button>' +
          '</div>' +
          '<p v-if="!canEdit" class="role-note"><span v-html="icon(\'info\', 14)"></span>{{ t(\'export.readOnly\') }}</p>' +
          '<div class="card">' +
            '<table class="table">' +
              '<thead><tr><th>{{ t(\'customers.name\') }}</th><th>{{ t(\'customers.phone\') }}</th><th>{{ t(\'customers.email\') }}</th><th class="ta-c">{{ t(\'customers.ordersCount\') }}</th><th class="ta-r">{{ t(\'customers.totalSpent\') }}</th><th>{{ t(\'customers.created\') }}</th><th class="ta-r">{{ t(\'common.actions\') }}</th></tr></thead>' +
              '<tbody>' +
                '<tr v-for="c in customers" :key="c.id">' +
                  '<td><span class="cell-name"><span class="thumb thumb-user" v-html="icon(\'user\', 14)"></span><b>{{ c.name }}</b></span></td>' +
                  '<td class="mono muted">{{ c.phone || \'—\' }}</td>' +
                  '<td class="muted">{{ c.email || \'—\' }}</td>' +
                  '<td class="ta-c"><span class="badge badge-info">{{ ordersOf(c) }}</span></td>' +
                  '<td class="ta-r price">{{ fmtMoney(spentOf(c)) }}</td>' +
                  '<td class="muted">{{ fmtDate(c.created) }}</td>' +
                  '<td class="ta-r">' +
                    '<button class="icon-btn" type="button" :title="t(\'common.details\')" @click="details = c" v-html="icon(\'eye\', 16)"></button>' +
                    '<template v-if="canEdit">' +
                      '<button class="icon-btn" type="button" :title="t(\'common.edit\')" @click="openEdit(c)" v-html="icon(\'edit\', 16)"></button>' +
                      '<button class="icon-btn danger" type="button" :title="t(\'common.delete\')" @click="remove(c)" v-html="icon(\'trash\', 16)"></button>' +
                    '</template>' +
                  '</td>' +
                '</tr>' +
                '<tr v-if="!loading && !customers.length"><td colspan="7"><div class="empty-state"><span class="empty-icon" v-html="icon(\'user\', 26)"></span><p>{{ t(\'common.empty\') }}</p></div></td></tr>' +
              '</tbody>' +
            '</table>' +
          '</div>' +
          '<modal-box :visible="modal" :title="editing ? t(\'customers.editTitle\') : t(\'customers.addTitle\')" width="480px" @close="modal = false">' +
            '<div class="form">' +
              '<div><label class="form-label">{{ t(\'customers.name\') }}</label><input class="input" v-model="form.name"></div>' +
              '<div><label class="form-label">{{ t(\'customers.phone\') }}</label><input class="input" v-model="form.phone"></div>' +
              '<div><label class="form-label">{{ t(\'customers.email\') }}</label><input class="input" v-model="form.email"></div>' +
              '<div><label class="form-label">{{ t(\'customers.address\') }}</label><input class="input" v-model="form.address"></div>' +
              '<p class="form-error" v-if="formError"><span v-html="icon(\'alert\', 14)"></span>{{ formError }}</p>' +
            '</div>' +
            '<template #footer>' +
              '<button class="btn btn-ghost" type="button" @click="modal = false">{{ t(\'common.cancel\') }}</button>' +
              '<button class="btn btn-primary" type="button" @click="save">{{ t(\'common.save\') }}</button>' +
            '</template>' +
          '</modal-box>' +
          '<modal-box :visible="!!details" :title="details ? details.name : \'\'" width="640px" @close="details = null">' +
            '<div v-if="details" class="form">' +
              '<ul class="info-list">' +
                '<li><span>{{ t(\'customers.phone\') }}</span><b class="mono">{{ details.phone || \'—\' }}</b></li>' +
                '<li><span>{{ t(\'customers.email\') }}</span><b>{{ details.email || \'—\' }}</b></li>' +
                '<li><span>{{ t(\'customers.address\') }}</span><b>{{ details.address || \'—\' }}</b></li>' +
                '<li><span>{{ t(\'customers.totalSpent\') }}</span><b class="price">{{ fmtMoney(spentOf(details)) }}</b></li>' +
              '</ul>' +
              '<h3 class="sub-title">{{ t(\'customers.history\') }} ({{ history.length }})</h3>' +
              '<table v-if="history.length" class="table table-sm">' +
                '<thead><tr><th>{{ t(\'invoice.order\') }}</th><th>{{ t(\'invoice.date\') }}</th><th class="ta-r">{{ t(\'invoice.total\') }}</th><th>{{ t(\'invoice.status\') }}</th></tr></thead>' +
                '<tbody><tr v-for="o in history" :key="o.id">' +
                  '<td class="mono muted">{{ o.id }}</td>' +
                  '<td class="muted">{{ o.time }}</td>' +
                  '<td class="ta-r price">{{ fmtMoney(o.amount) }}</td>' +
                  '<td><span class="badge" :class="statusCls(o.status)">{{ t(\'st.\' + o.status) }}</span></td>' +
                '</tr></tbody>' +
              '</table>' +
              '<p v-else class="muted">{{ t(\'common.empty\') }}</p>' +
            '</div>' +
          '</modal-box>' +
        '</div>'
    });

    /* ------------------------------------------------------------
       Feature 5d — Company settings (legal info, VAT, invoices)
       ------------------------------------------------------------ */
    app.component('view-settings', {
      props: { role: String },
      data: function () {
        return { form: {}, saved: false, loaded: false };
      },
      computed: {
        canEdit: function () { return this.role === 'admin'; }
      },
      mounted: function () {
        var self = this;
        if (window.API && window.API.mode === 'server') {
          window.API.settingsGet().then(function (r) {
            if (r && r.settings) { self.form = r.settings; self.loaded = true; }
          });
        } else {
          this.form = Object.assign({}, window.Store.load('settings', window.SeedData.settings));
          this.loaded = true;
        }
      },
      methods: {
        save: function () {
          var self = this;
          var s = this.form;
          if (window.API && window.API.mode === 'server') {
            window.API.settingsPut(s).then(function (r) {
              if (r && r.ok) {
                self.form = r.settings;
                window.UI.toast(self.t('settings.saved'), 'success');
              }
            });
          } else {
            window.Store.save('settings', s);
            window.UI.toast(this.t('settings.saved'), 'success');
          }
        }
      },
      template:
        '<div class="view">' +
          '<div class="view-head">' +
            '<div><h2>{{ t(\'settings.title\') }}</h2><p>{{ t(\'settings.subtitle\') }}</p></div>' +
            '<button v-if="canEdit" class="btn btn-primary" type="button" @click="save"><span class="btn-icon" v-html="icon(\'check\', 15)"></span>{{ t(\'common.save\') }}</button>' +
          '</div>' +
          '<p v-if="!canEdit" class="role-note"><span v-html="icon(\'info\', 14)"></span>{{ t(\'settings.adminOnly\') }}</p>' +
          '<div class="grid-2">' +
            '<div class="card">' +
              '<div class="card-head"><h3><span class="tb-icon" v-html="icon(\'building\', 15)"></span>{{ t(\'settings.company\') }}</h3></div>' +
              '<div class="card-body"><div class="form">' +
                '<div><label class="form-label">{{ t(\'settings.company\') }}</label><input class="input" v-model="form.company" :disabled="!canEdit"></div>' +
                '<div><label class="form-label">{{ t(\'settings.owner\') }}</label><input class="input" v-model="form.owner" :disabled="!canEdit"></div>' +
                '<div><label class="form-label">{{ t(\'settings.address\') }}</label><input class="input" v-model="form.address" :disabled="!canEdit"></div>' +
                '<div><label class="form-label">{{ t(\'settings.phone\') }}</label><input class="input" v-model="form.phone" :disabled="!canEdit"></div>' +
                '<div><label class="form-label">{{ t(\'settings.email\') }}</label><input class="input" v-model="form.email" :disabled="!canEdit"></div>' +
              '</div></div>' +
            '</div>' +
            '<div class="card">' +
              '<div class="card-head"><h3><span class="tb-icon" v-html="icon(\'shield\', 15)"></span>{{ t(\'settings.legal\') }}</h3></div>' +
              '<div class="card-body"><div class="form">' +
                '<div><label class="form-label">{{ t(\'settings.rc\') }}</label><input class="input" v-model="form.rc" :disabled="!canEdit"></div>' +
                '<div><label class="form-label">{{ t(\'settings.niu\') }}</label><input class="input" v-model="form.niu" :disabled="!canEdit"></div>' +
                '<div><label class="form-label">{{ t(\'settings.vatRate\') }}</label><input class="input" type="number" min="0" max="50" step="0.01" v-model="form.vatRate" :disabled="!canEdit">' +
                '<p class="muted" style="margin:4px 0 0;font-size:12px">{{ t(\'settings.vatHint\') }}</p></div>' +
                '<div><label class="form-label">{{ t(\'settings.invoiceCounter\') }}</label><input class="input" type="number" min="0" step="1" v-model="form.invoiceCounter" :disabled="!canEdit"></div>' +
                '<div><label class="form-label">{{ t(\'settings.currency\') }}</label><input class="input" v-model="form.currency" :disabled="!canEdit"></div>' +
              '</div></div>' +
            '</div>' +
          '</div>' +
        '</div>'
    });

    /* ------------------------------------------------------------
       Feature 5e — Email outbox (simulated SMTP-ready notifications)
       ------------------------------------------------------------ */
    app.component('view-emails', {
      props: { role: String },
      data: function () {
        return { emails: [], loading: true, preview: null };
      },
      computed: {
        canManage: function () { return this.role === 'admin' || this.role === 'manager'; }
      },
      mounted: function () { this.refresh(); },
      methods: {
        refresh: function () {
          var self = this;
          this.loading = true;
          if (window.API && window.API.mode === 'server') {
            window.API.emailsList().then(function (r) {
              self.emails = (r && r.emails) || [];
              self.loading = false;
            });
          } else {
            this.emails = window.Store.load('emails', window.SeedData.emails);
            this.loading = false;
          }
        },
        typeLabel: function (ty) {
          var map = {
            system: this.t('emails.tSystem'),
            'order-confirm': this.t('emails.tOrder'),
            'payment-receipt': this.t('emails.tReceipt'),
            'low-stock': this.t('emails.tLow'),
            info: this.t('emails.tInfo')
          };
          return map[ty] || ty;
        },
        typeCls: function (ty) {
          return ty === 'low-stock' ? 'badge-pending' : (ty === 'order-confirm' || ty === 'payment-receipt' ? 'badge-completed' : 'badge-info');
        },
        fmtDate: function (ts) {
          if (!ts) return '—';
          var d = new Date(ts);
          var pad = function (n) { return String(n).padStart(2, '0'); };
          return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
        },
        clearAll: function () {
          var self = this;
          window.UI.confirm({
            title: this.t('emails.clear'),
            message: this.t('common.deleteMsg'),
            danger: true
          }).then(function (ok) {
            if (!ok) return;
            if (window.API && window.API.mode === 'server') {
              window.API.emailsClear().then(function () {
                self.emails = [];
                window.UI.toast(self.t('emails.cleared'), 'success');
              });
            } else {
              self.emails = [];
              window.Store.save('emails', []);
              window.UI.toast(self.t('emails.cleared'), 'success');
            }
          });
        }
      },
      template:
        '<div class="view">' +
          '<div class="view-head">' +
            '<div><h2>{{ t(\'emails.title\') }}</h2><p>{{ t(\'emails.subtitle\') }}</p></div>' +
            '<button v-if="canManage" class="btn btn-ghost danger-text" type="button" @click="clearAll"><span class="btn-icon" v-html="icon(\'trash\', 15)"></span>{{ t(\'emails.clear\') }}</button>' +
          '</div>' +
          '<div class="card">' +
            '<table class="table">' +
              '<thead><tr><th>{{ t(\'emails.type\') }}</th><th>{{ t(\'emails.to\') }}</th><th>{{ t(\'emails.subject\') }}</th><th>{{ t(\'invoice.date\') }}</th><th class="ta-r">{{ t(\'common.actions\') }}</th></tr></thead>' +
              '<tbody>' +
                '<tr v-for="e in emails" :key="e.id">' +
                  '<td><span class="badge" :class="typeCls(e.type)">{{ typeLabel(e.type) }}</span></td>' +
                  '<td class="muted">{{ e.to }}</td>' +
                  '<td><b>{{ e.subject }}</b></td>' +
                  '<td class="muted">{{ fmtDate(e.time) }}</td>' +
                  '<td class="ta-r"><button class="icon-btn" type="button" :title="t(\'emails.preview\')" @click="preview = e" v-html="icon(\'eye\', 16)"></button></td>' +
                '</tr>' +
                '<tr v-if="!loading && !emails.length"><td colspan="5"><div class="empty-state"><span class="empty-icon" v-html="icon(\'mail\', 26)"></span><p>{{ t(\'emails.empty\') }}</p></div></td></tr>' +
              '</tbody>' +
            '</table>' +
          '</div>' +
          '<modal-box :visible="!!preview" :title="preview ? preview.subject : \'\'" width="560px" @close="preview = null">' +
            '<div v-if="preview" class="form">' +
              '<ul class="info-list">' +
                '<li><span>{{ t(\'emails.to\') }}</span><b>{{ preview.to }}</b></li>' +
                '<li><span>{{ t(\'emails.type\') }}</span><b>{{ typeLabel(preview.type) }}</b></li>' +
                '<li><span>{{ t(\'invoice.date\') }}</span><b>{{ fmtDate(preview.time) }}</b></li>' +
              '</ul>' +
              '<div class="email-body">{{ preview.body }}</div>' +
            '</div>' +
          '</modal-box>' +
        '</div>'
    });

    /* ------------------------------------------------------------
       Feature 6a — Sales statistics (monthly bar chart)
       ------------------------------------------------------------ */
    app.component('view-sales', {
      props: { orders: Array, theme: String },
      computed: {
        hasEcharts: function () { return !!window.echarts; },
        monthly: function () {
          var totals = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
          this.orders.forEach(function (o) {
            var m = parseInt(String(o.time || '').slice(5, 7), 10);
            if (m >= 1 && m <= 12) totals[m - 1] += Number(o.amount) || 0;
          });
          var fmt = new Intl.DateTimeFormat(window.UI.localeTag(), { month: 'short' });
          return totals.map(function (v, i) {
            return { label: fmt.format(new Date(2026, i, 1)), value: v };
          });
        },
        annualTotal: function () {
          return this.monthly.reduce(function (s, m) { return s + m.value; }, 0);
        },
        best: function () {
          var b = { value: 0, label: '—' };
          this.monthly.forEach(function (m) { if (m.value > b.value) b = m; });
          return b;
        },
        avg: function () { return this.annualTotal / 12; }
      },
      mounted: function () {
        var self = this;
        this.raf = requestAnimationFrame(function () { self.$nextTick(function () { self.render(); }); });
        window.addEventListener('resize', this.onResize);
      },
      beforeUnmount: function () {
        if (this.raf) cancelAnimationFrame(this.raf);
        window.removeEventListener('resize', this.onResize);
        if (this.chart) { this.chart.dispose(); this.chart = null; }
      },
      watch: {
        theme: function () {
          var self = this;
          this.$nextTick(function () { self.render(); });
        }
      },
      methods: {
        onResize: function () { if (this.chart) this.chart.resize(); },
        render: function () {
          if (!this.hasEcharts || !this.$refs.chartEl) return;
          if (this.chart) { this.chart.dispose(); this.chart = null; }
          var axis = cssVar('--chart-axis') || '#94a3b8';
          var split = cssVar('--chart-split') || '#e2e8f0';
          this.chart = window.echarts.init(this.$refs.chartEl);
          this.chart.setOption({
            color: ['#007a5e'],
            grid: { left: 10, right: 16, top: 34, bottom: 6, containLabel: true },
            tooltip: {
              trigger: 'axis',
              axisPointer: { type: 'shadow' },
              formatter: function (p) { return p[0].name + '<br/>' + window.UI.fmtMoney(p[0].value); }
            },
            xAxis: {
              type: 'category',
              data: this.monthly.map(function (m) { return m.label; }),
              axisTick: { show: false },
              axisLine: { lineStyle: { color: axis } },
              axisLabel: { color: axis }
            },
            yAxis: {
              type: 'value',
              splitLine: { lineStyle: { color: split } },
              axisLabel: {
                color: axis,
                formatter: function (v) { return v >= 1000 ? (v / 1000) + 'k' : v; }
              }
            },
            series: [{
              name: this.t('stat.salesAmount'),
              type: 'bar',
              data: this.monthly.map(function (m) { return m.value; }),
              barWidth: '48%',
              itemStyle: {
                borderRadius: [6, 6, 0, 0],
                color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: '#007a5e' },
                  { offset: 1, color: '#59c6a6' }
                ])
              }
            }]
          });
        }
      },
      template:
        '<div class="view">' +
          '<div class="view-head"><div><h2>{{ t(\'stat.salesTitle\') }}</h2><p>{{ t(\'stat.salesSubtitle\') }}</p></div></div>' +
          '<div class="kpi-strip">' +
            '<div class="kpi-card"><span class="stat-label">{{ t(\'stat.totalAnnual\') }}</span><div class="stat-value">{{ fmtMoney(annualTotal) }}</div></div>' +
            '<div class="kpi-card"><span class="stat-label">{{ t(\'stat.bestMonth\') }}</span><div class="stat-value">{{ best.label }}</div></div>' +
            '<div class="kpi-card"><span class="stat-label">{{ t(\'stat.avgMonthly\') }}</span><div class="stat-value">{{ fmtMoney(avg) }}</div></div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-body">' +
              '<div v-if="hasEcharts" ref="chartEl" class="chart-box"></div>' +
              '<div v-else class="chart-fallback">{{ t(\'stat.noData\') }}</div>' +
            '</div>' +
          '</div>' +
        '</div>'
    });

    /* ------------------------------------------------------------
       Feature 6b — Order statistics (pie chart by category)
       ------------------------------------------------------------ */
    app.component('view-orders-chart', {
      props: { categories: Array, orders: Array, theme: String },
      computed: {
        hasEcharts: function () { return !!window.echarts; },
        pieData: function () {
          var map = {};
          this.orders.forEach(function (o) {
            (o.items || []).forEach(function (it) {
              var k = it.categoryId || 'none';
              map[k] = (map[k] || 0) + (Number(it.price) || 0) * (Number(it.qty) || 0);
            });
          });
          var self = this;
          return Object.keys(map).map(function (k) {
            return { id: k, name: self.catName(k), value: map[k] };
          }).sort(function (a, b) { return b.value - a.value; });
        },
        total: function () {
          return this.pieData.reduce(function (s, d) { return s + d.value; }, 0);
        },
        totalOrders: function () { return this.orders.length; },
        itemsSold: function () {
          return this.orders.reduce(function (s, o) {
            return s + (o.items || []).reduce(function (s2, l) { return s2 + (Number(l.qty) || 0); }, 0);
          }, 0);
        },
        topCategory: function () { return this.pieData.length ? this.pieData[0].name : '—'; }
      },
      mounted: function () {
        var self = this;
        this.raf = requestAnimationFrame(function () { self.$nextTick(function () { self.render(); }); });
        window.addEventListener('resize', this.onResize);
      },
      beforeUnmount: function () {
        if (this.raf) cancelAnimationFrame(this.raf);
        window.removeEventListener('resize', this.onResize);
        if (this.chart) { this.chart.dispose(); this.chart = null; }
      },
      watch: {
        theme: function () {
          var self = this;
          this.$nextTick(function () { self.render(); });
        }
      },
      methods: {
        catName: function (id) {
          var c = this.categories.find(function (x) { return x.id === id; });
          return c ? c.name : this.t('common.unknown');
        },
        pal: function (i) { return PALETTE[i % PALETTE.length]; },
        percent: function (v) {
          return this.total ? ((v / this.total) * 100).toFixed(1) : '0.0';
        },
        onResize: function () { if (this.chart) this.chart.resize(); },
        render: function () {
          if (!this.hasEcharts || !this.$refs.chartEl) return;
          if (this.chart) { this.chart.dispose(); this.chart = null; }
          var surface = cssVar('--surface') || '#ffffff';
          var textC = cssVar('--text') || '#182236';
          var text2 = cssVar('--text-2') || '#5b6a86';
          this.chart = window.echarts.init(this.$refs.chartEl);
          this.chart.setOption({
            color: PALETTE,
            title: {
              text: window.UI.fmtMoney(this.total),
              subtext: this.t('order.amount'),
              left: 'center',
              top: '40%',
              textStyle: { color: textC, fontSize: 20, fontWeight: 800 },
              subtextStyle: { color: text2, fontSize: 11 }
            },
            tooltip: {
              trigger: 'item',
              formatter: function (p) {
                return p.name + '<br/>' + window.UI.fmtMoney(p.value) + ' (' + p.percent + '%)';
              }
            },
            series: [{
              type: 'pie',
              radius: ['52%', '74%'],
              center: ['50%', '50%'],
              avoidLabelOverlap: true,
              itemStyle: { borderRadius: 8, borderColor: surface, borderWidth: 3 },
              label: { show: false },
              emphasis: { label: { show: true, fontWeight: 700, formatter: '{b}\n{d}%' } },
              data: this.pieData.map(function (d) { return { name: d.name, value: d.value }; })
            }]
          });
        }
      },
      template:
        '<div class="view">' +
          '<div class="view-head"><div><h2>{{ t(\'stat.ordersTitle\') }}</h2><p>{{ t(\'stat.ordersSubtitle\') }}</p></div></div>' +
          '<div class="kpi-strip">' +
            '<div class="kpi-card"><span class="stat-label">{{ t(\'stat.totalOrders\') }}</span><div class="stat-value">{{ totalOrders }}</div></div>' +
            '<div class="kpi-card"><span class="stat-label">{{ t(\'stat.itemsSold\') }}</span><div class="stat-value">{{ itemsSold }}</div></div>' +
            '<div class="kpi-card"><span class="stat-label">{{ t(\'stat.topCategory\') }}</span><div class="stat-value">{{ topCategory }}</div></div>' +
          '</div>' +
          '<div class="grid-2 cols-chart">' +
            '<div class="card">' +
              '<div class="card-body">' +
                '<div v-if="hasEcharts" ref="chartEl" class="chart-box"></div>' +
                '<div v-else class="chart-fallback">{{ t(\'stat.noData\') }}</div>' +
              '</div>' +
            '</div>' +
            '<div class="card">' +
              '<div class="card-head"><h3>{{ t(\'stat.legend\') }}</h3></div>' +
              '<ul v-if="pieData.length" class="legend-list">' +
                '<li v-for="(d, i) in pieData" :key="d.id">' +
                  '<span class="legend-dot" :style="{ background: pal(i) }"></span>' +
                  '<span class="legend-name">{{ d.name }}</span>' +
                  '<span class="legend-val">{{ fmtMoney(d.value) }}</span>' +
                  '<span class="legend-pct">{{ percent(d.value) }}%</span>' +
                '</li>' +
              '</ul>' +
              '<div v-else class="empty-state"><span class="empty-icon" v-html="icon(\'pie\', 26)"></span><p>{{ t(\'common.empty\') }}</p></div>' +
            '</div>' +
          '</div>' +
        '</div>'
    });
    /* ------------------------------------------------------------
       Feature 7 — Business Intelligence (hot products, slow
       movers, profit, replenishment forecasting with official
       formulas: SS / ROP / EOQ — clickable ⓘ proof)
       ------------------------------------------------------------ */
    app.component('view-analytics', {
      props: { categories: Array, products: Array, orders: Array, theme: String },
      computed: {
        hasEcharts: function () { return !!window.echarts; },
        bi: function () {
          if (!window.Analytics) return null;
          return window.Analytics.compute(this.categories, this.products, this.orders);
        },
        hotNames: function () { return (this.bi && this.bi.hot.map(function (r) { return r.name; })) || []; },
        hotUnits: function () { return (this.bi && this.bi.hot.map(function (r) { return r.units; })) || []; }
      },
      mounted: function () {
        var self = this;
        this.raf = requestAnimationFrame(function () { self.$nextTick(function () { self.render(); }); });
        window.addEventListener('resize', this.onResize);
      },
      beforeUnmount: function () {
        if (this.raf) cancelAnimationFrame(this.raf);
        window.removeEventListener('resize', this.onResize);
        if (this.chart) { this.chart.dispose(); this.chart = null; }
      },
      watch: {
        theme: function () {
          var self = this;
          this.$nextTick(function () { self.render(); });
        }
      },
      methods: {
        onResize: function () { if (this.chart) this.chart.resize(); },
        info: function (row, key) { window.showFormula(row[key]); },
        catName: function (id) {
          var c = this.categories.find(function (x) { return x.id === id; });
          return c ? c.name : '—';
        },
        statusBadge: function (s) {
          if (s === 'out') return { cls: 'badge-cancelled', txt: this.t('anal.out') };
          if (s === 'reorder') return { cls: 'badge-pending', txt: this.t('anal.reorder') };
          return { cls: 'badge-completed', txt: this.t('anal.ok') };
        },
        render: function () {
          if (!this.hasEcharts || !this.$refs.chartEl || !this.bi) return;
          if (this.chart) { this.chart.dispose(); this.chart = null; }
          var axis = cssVar('--chart-axis') || '#94a3b8';
          var split = cssVar('--chart-split') || '#e2e8f0';
          this.chart = window.echarts.init(this.$refs.chartEl);
          this.chart.setOption({
            color: ['#d4a800'],
            grid: { left: 10, right: 34, top: 8, bottom: 6, containLabel: true },
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
            xAxis: {
              type: 'value',
              axisLine: { lineStyle: { color: axis } },
              axisLabel: { color: axis },
              splitLine: { lineStyle: { color: split } }
            },
            yAxis: {
              type: 'category',
              data: this.hotNames,
              axisTick: { show: false },
              axisLine: { lineStyle: { color: axis } },
              axisLabel: { color: axis, width: 150, overflow: 'truncate' }
            },
            series: [{
              name: this.t('anal.units'),
              type: 'bar',
              data: this.hotUnits,
              barWidth: '52%',
              label: { show: true, position: 'right', color: axis },
              itemStyle: {
                borderRadius: [0, 6, 6, 0],
                color: new window.echarts.graphic.LinearGradient(0, 0, 1, 0, [
                  { offset: 0, color: '#d4a800' },
                  { offset: 1, color: '#fcd116' }
                ])
              }
            }]
          });
        }
      },
      template:
        '<div class="view">' +
          '<div class="view-head">' +
            '<div><h2>{{ t(\'anal.title\') }}</h2><p>{{ t(\'anal.subtitle\') }}</p></div>' +
          '</div>' +
          '<div v-if="bi" class="kpi-strip kpi-4">' +
            '<div class="kpi-card"><span class="stat-label">{{ t(\'anal.profit\') }}</span><div class="stat-value price">{{ fmtMoney(bi.totalProfit) }}</div></div>' +
            '<div class="kpi-card"><span class="stat-label">{{ t(\'anal.margin\') }}</span><div class="stat-value">{{ bi.totalMargin.toFixed(1) }}%</div></div>' +
            '<div class="kpi-card"><span class="stat-label">{{ t(\'anal.topSeller\') }}</span><div class="stat-value kpi-small">{{ bi.topSeller ? bi.topSeller.name : \'—\' }}</div></div>' +
            '<div class="kpi-card"><span class="stat-label">{{ t(\'anal.restockAlerts\') }}</span><div class="stat-value">{{ bi.restock.length }}</div></div>' +
          '</div>' +
          '<div class="grid-2 cols-chart">' +
            '<div class="card">' +
              '<div class="card-head"><h3>{{ t(\'anal.popular\') }}</h3></div>' +
              '<div class="card-body">' +
                '<div v-if="hasEcharts && bi.hot.length" ref="chartEl" class="chart-box chart-sm"></div>' +
                '<div v-else class="chart-fallback">{{ t(\'common.empty\') }}</div>' +
              '</div>' +
            '</div>' +
            '<div class="card">' +
              '<div class="card-head"><h3>{{ t(\'anal.hotList\') }}</h3></div>' +
              '<table v-if="bi.hot.length" class="table table-sm">' +
                '<thead><tr><th>#</th><th>{{ t(\'prod.name\') }}</th><th class="ta-c">{{ t(\'anal.units\') }}</th><th class="ta-r">{{ t(\'anal.formula\') }}</th></tr></thead>' +
                '<tbody>' +
                  '<tr v-for="(r, i) in bi.hot" :key="r.id">' +
                    '<td class="muted">{{ i + 1 }}</td>' +
                    '<td>{{ r.name }}</td>' +
                    '<td class="ta-c"><b>{{ r.units }}</b></td>' +
                    '<td class="ta-r">' +
                      '<button class="info-btn" type="button" :title="t(\'anal.formula\')" @click="info(r, \'fProfit\')">ⓘ</button>' +
                      '<button class="info-btn" type="button" @click="info(r, \'fMargin\')">%</button>' +
                    '</td>' +
                  '</tr>' +
                '</tbody>' +
              '</table>' +
              '<div v-else class="empty-state"><span class="empty-icon" v-html="icon(\'chart\', 26)"></span><p>{{ t(\'common.empty\') }}</p></div>' +
            '</div>' +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="card">' +
              '<div class="card-head"><h3>{{ t(\'anal.slowTitle\') }}</h3><span class="card-tip">{{ t(\'anal.slowDesc\') }}</span></div>' +
              '<table v-if="bi.slow.length" class="table table-sm">' +
                '<thead><tr><th>{{ t(\'prod.name\') }}</th><th class="ta-c">{{ t(\'prod.stock\') }}</th><th class="ta-r">{{ t(\'anal.turnover\') }}</th><th class="ta-r">{{ t(\'anal.formula\') }}</th></tr></thead>' +
                '<tbody>' +
                  '<tr v-for="r in bi.slow" :key="r.id">' +
                    '<td>{{ r.name }}</td>' +
                    '<td class="ta-c muted">{{ r.stock }}</td>' +
                    '<td class="ta-r"><b>{{ r.turnover.toFixed(2) }}</b></td>' +
                    '<td class="ta-r"><button class="info-btn" type="button" @click="info(r, \'fTurnover\')">ⓘ</button></td>' +
                  '</tr>' +
                '</tbody>' +
              '</table>' +
              '<div v-else class="empty-state"><span class="empty-icon" v-html="icon(\'check\', 26)"></span><p>{{ t(\'anal.noSlow\') }}</p></div>' +
            '</div>' +
            '<div class="card">' +
              '<div class="card-head"><h3>{{ t(\'anal.profitTitle\') }}</h3><span class="card-tip">{{ t(\'anal.profitDesc\') }}</span></div>' +
              '<div class="profit-table-scroll">' +
                '<table v-if="bi.rows.length" class="table table-sm">' +
                  '<thead><tr><th>{{ t(\'prod.name\') }}</th><th class="ta-r">{{ t(\'anal.revenue\') }}</th><th class="ta-r">{{ t(\'anal.profit\') }}</th><th class="ta-r">{{ t(\'anal.margin\') }}</th><th class="ta-r">{{ t(\'anal.formula\') }}</th></tr></thead>' +
                  '<tbody>' +
                    '<tr v-for="r in bi.rows.slice(0, 8)" :key="r.id">' +
                      '<td>{{ r.name }}</td>' +
                      '<td class="ta-r muted">{{ fmtMoney(r.revenue) }}</td>' +
                      '<td class="ta-r price">{{ fmtMoney(r.profit) }}</td>' +
                      '<td class="ta-r"><b :class="r.marginPct >= 0 ? \'pos\' : \'neg\'">{{ r.marginPct.toFixed(1) }}%</b></td>' +
                      '<td class="ta-r"><button class="info-btn" type="button" @click="info(r, \'fMargin\')">ⓘ</button></td>' +
                    '</tr>' +
                  '</tbody>' +
                '</table>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-head"><h3>{{ t(\'anal.replenTitle\') }}</h3><span class="card-tip">{{ t(\'anal.replenDesc\') }}</span></div>' +
            '<table v-if="bi.planning.length" class="table table-sm">' +
              '<thead><tr><th>{{ t(\'prod.name\') }}</th><th class="ta-c">{{ t(\'prod.stock\') }}</th><th class="ta-c">{{ t(\'anal.status\') }}</th><th class="ta-c">{{ t(\'anal.daily\') }}</th><th class="ta-c">L</th><th class="ta-c">{{ t(\'anal.cover\') }}</th><th class="ta-r">ROP ⓘ</th><th class="ta-r">SS ⓘ</th><th class="ta-r">EOQ ⓘ</th><th class="ta-r">{{ t(\'anal.recQty\') }}</th></tr></thead>' +
              '<tbody>' +
                '<tr v-for="r in bi.planning.slice(0, 12)" :key="r.id">' +
                  '<td>{{ r.name }}</td>' +
                  '<td class="ta-c"><b>{{ r.stock }}</b></td>' +
                  '<td class="ta-c"><span class="badge" :class="statusBadge(r.status).cls">{{ statusBadge(r.status).txt }}</span></td>' +
                  '<td class="ta-c muted">{{ r.daily.toFixed(1) }}</td>' +
                  '<td class="ta-c muted">{{ r.leadDays }}</td>' +
                  '<td class="ta-c muted">{{ r.daysCover >= 9999 ? \'∞\' : r.daysCover.toFixed(0) }}</td>' +
                  '<td class="ta-r">{{ Math.ceil(r.rop) }} <button class="info-btn" type="button" @click="info(r, \'fRop\')">ⓘ</button></td>' +
                  '<td class="ta-r">{{ Math.ceil(r.safetyStock) }} <button class="info-btn" type="button" @click="info(r, \'fSafety\')">ⓘ</button></td>' +
                  '<td class="ta-r">{{ Math.ceil(r.eoq) }} <button class="info-btn" type="button" @click="info(r, \'fEoq\')">ⓘ</button></td>' +
                  '<td class="ta-r"><span class="rec-qty">{{ r.recQty }}</span></td>' +
                '</tr>' +
              '</tbody>' +
            '</table>' +
            '<div v-else class="empty-state"><span class="empty-icon" v-html="icon(\'check\', 26)"></span><p>{{ t(\'anal.noRestock\') }}</p></div>' +
          '</div>' +
        '</div>'
    });

    /* ------------------------------------------------------------
       Feature 8 — Security Center (password hashing, lockout,
       session timeout, audit trail, data protection)
       ------------------------------------------------------------ */
    app.component('view-security', {
      props: { role: String },
      data: function () {
        return {
          form: { current: '', next: '', confirm: '' },
          error: '',
          logs: (window.API && window.API.mode === 'server')
            ? window.API.auditCache
            : (window.Security ? window.Security.auditLog() : []),
          backups: [],
          backupBusy: false,
          twofa: { enabled: false, secret: '', account: '', otpauth: '', code: '', busy: false, showSetup: false, showDisable: false }
        };
      },
      mounted: function () {
        var self = this;
        if (window.API && window.API.mode === 'server') {
          window.API.auditLog().then(function (l) { self.logs = l; });
          this.refreshBackups();
          this.refresh2fa();
        }
      },
      computed: {
        pwdMin: function () { return window.Security ? window.Security.PWD_MIN : 6; },
        lockTries: function () { return window.Security ? window.Security.LOCK_LIMIT : 5; },
        lockMin: function () { return window.Security ? Math.round(window.Security.LOCK_MS / 60000) : 5; },
        sessionMin: function () { return window.Security ? Math.round(window.Security.SESSION_MS / 60000) : 30; },
        recentLogs: function () { return this.logs.slice(0, 30); },
        canBackup: function () { return this.role === 'admin'; },
        isServer: function () { return !!(window.API && window.API.mode === 'server'); }
      },
      methods: {
        logTime: function (ts) {
          var d = new Date(ts);
          var pad = function (n) { return String(n).padStart(2, '0'); };
          return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
        },
        refresh2fa: function () {
          var self = this;
          if (!(window.API && window.API.mode === 'server')) return;
          window.API.twoFactorStatus().then(function (r) {
            if (r && r.ok) self.twofa.enabled = !!r.enabled;
          }).catch(function () { /* ignore */ });
        },
        start2fa: function () {
          var self = this;
          this.twofa.busy = true;
          window.API.twoFactorSetup().then(function (r) {
            self.twofa.busy = false;
            if (r && r.ok) {
              self.twofa.secret = r.secret;
              self.twofa.otpauth = r.otpauth;
              self.twofa.account = r.account;
              self.twofa.code = '';
              self.twofa.showSetup = true;
              window.API.auditLog().then(function (l) { self.logs = l; });
            }
          });
        },
        confirm2fa: function () {
          var self = this;
          var code = String(this.twofa.code || '').replace(/\D/g, '');
          if (!/^\d{6}$/.test(code)) {
            window.UI.toast(this.t('sec.2faBadCode'), 'error');
            return;
          }
          this.twofa.busy = true;
          window.API.twoFactorEnable(this.twofa.secret, code).then(function (r) {
            self.twofa.busy = false;
            if (r && r.ok) {
              self.twofa.enabled = true;
              self.twofa.showSetup = false;
              self.twofa.secret = '';
              self.twofa.code = '';
              window.UI.toast(self.t('sec.2faDone'), 'success');
              window.API.auditLog().then(function (l) { self.logs = l; });
            } else {
              window.UI.toast(self.t('sec.2faBadCode'), 'error');
            }
          });
        },
        cancel2fa: function () {
          this.twofa.showSetup = false;
          this.twofa.secret = '';
          this.twofa.code = '';
        },
        confirmDisable2fa: function () {
          var self = this;
          var code = String(this.twofa.code || '').replace(/\D/g, '');
          if (!/^\d{6}$/.test(code)) {
            window.UI.toast(this.t('sec.2faBadCode'), 'error');
            return;
          }
          this.twofa.busy = true;
          window.API.twoFactorDisable(code).then(function (r) {
            self.twofa.busy = false;
            if (r && r.ok) {
              self.twofa.enabled = false;
              self.twofa.showDisable = false;
              self.twofa.code = '';
              window.UI.toast(self.t('sec.2faDisabled'), 'success');
              window.API.auditLog().then(function (l) { self.logs = l; });
            } else {
              window.UI.toast(self.t('sec.2faBadCode'), 'error');
            }
          });
        },
        copySecret: function () {
          var self = this;
          var done = function () { window.UI.toast(self.t('sec.2faCopied'), 'success'); };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(this.twofa.secret).then(done).catch(done);
          } else {
            var ta = document.createElement('textarea');
            ta.value = this.twofa.secret;
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ }
            ta.remove();
          }
        },
        refreshBackups: function () {
          var self = this;
          if (!(window.API && window.API.mode === 'server')) return;
          window.API.backupList().then(function (r) {
            self.backups = (r && r.backups) || [];
          }).catch(function () { /* admin only */ });
        },
        createBackup: function () {
          var self = this;
          this.backupBusy = true;
          window.API.backupCreate().then(function (r) {
            self.backupBusy = false;
            if (r && r.ok) {
              window.UI.toast(self.t('sec.backupDone'), 'success');
              self.refreshBackups();
            }
          });
        },
        fmtBackup: function (b) {
          var d = new Date(b.created);
          var pad = function (n) { return String(n).padStart(2, '0'); };
          return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
        },
        sizeText: function (b) {
          if (b.size > 1024 * 1024) return (b.size / 1024 / 1024).toFixed(2) + ' MB';
          return (b.size / 1024).toFixed(1) + ' KB';
        },
        downloadBackup: function (b) {
          if (window.API && window.API.mode === 'server') {
            var token = '';
            try {
              token = JSON.parse(sessionStorage.getItem('ea_session') || '{}').token || '';
            } catch (e) { /* ignore */ }
            var a = document.createElement('a');
            a.href = '/api/backup/download?name=' + encodeURIComponent(b.name);
            a.download = b.name;
            if (token) a.href += '&token=' + encodeURIComponent(token);
            document.body.appendChild(a);
            a.click();
            a.remove();
          }
        },
        exportMyData: function () {
          var session = null;
          try { session = JSON.parse(sessionStorage.getItem('ea_session') || 'null'); } catch (e) { session = null; }
          var payload = {
            exportedAt: new Date().toISOString(),
            profile: { username: session ? session.user : 'admin', role: session ? session.role : 'admin' },
            audit: this.logs,
            note: 'Personal data export (compliance).'
          };
          downloadFile('my-data.json', 'application/json', JSON.stringify(payload, null, 2));
          window.UI.toast(this.t('sec.exportDataDone'), 'success');
        },
        deleteMyData: function () {
          var self = this;
          window.UI.confirm({
            title: this.t('sec.deleteData'),
            message: this.t('sec.deleteData') + ' — ' + this.t('common.deleteMsg'),
            danger: true
          }).then(function (ok) {
            if (!ok) return;
            self.logs = [];
            if (window.API && window.API.mode === 'server') {
              window.API.audit('data.purge.request', 'User requested audit history deletion.');
              window.API.auditCache = [];
            } else {
              window.Security.audit('data.purge.request', 'User requested audit history deletion.');
            }
            window.UI.toast(self.t('sec.deleteDataDone'), 'success');
          });
        },
        change: function () {
          this.error = '';
          var cur = String(this.form.current || '');
          var next = String(this.form.next || '');
          var confirm = String(this.form.confirm || '');
          if (!cur || !next || !confirm) { this.error = this.t('sec.fillAll'); return; }
          if (next.length < this.pwdMin) { this.error = this.t('sec.need6'); return; }
          if (next !== confirm) { this.error = this.t('sec.mismatch'); return; }
          var self = this;
          function done(res) {
            if (!res || !res.ok) {
              if (res && res.reason === 'current') self.error = self.t('sec.currentWrong');
              else self.error = self.t('sec.need6');
              return;
            }
            self.form = { current: '', next: '', confirm: '' };
            if (window.API && window.API.mode === 'server') {
              window.API.auditLog().then(function (l) { self.logs = l; });
            } else {
              self.logs = window.Security.auditLog();
            }
            window.UI.toast(self.t('sec.changedOk'), 'success');
          }
          var res = window.Security.changePassword(cur, next);
          if (res && typeof res.then === 'function') {
            res.then(done);
          } else {
            done(res);
          }
        }
      },
      template:
        '<div class="view">' +
          '<div class="view-head"><div><h2>{{ t(\'sec.title\') }}</h2><p>{{ t(\'sec.subtitle\') }}</p></div></div>' +
          '<div class="sec-grid">' +
            '<div class="card sec-card"><span class="sec-icon sec-gold" v-html="icon(\'key\', 20)"></span><h3>{{ t(\'sec.hash\') }}</h3><p>{{ t(\'sec.hashD\') }}</p></div>' +
            '<div class="card sec-card"><span class="sec-icon sec-red" v-html="icon(\'lock\', 20)"></span><h3>{{ t(\'sec.lock\') }}</h3><p>{{ t(\'sec.lockD\', { tries: lockTries, min: lockMin }) }}</p></div>' +
            '<div class="card sec-card"><span class="sec-icon sec-blue" v-html="icon(\'clock\', 20)"></span><h3>{{ t(\'sec.session\') }}</h3><p>{{ t(\'sec.sessionD\', { min: sessionMin }) }}</p></div>' +
            '<div class="card sec-card"><span class="sec-icon sec-green" v-html="icon(\'shield\', 20)"></span><h3>{{ t(\'sec.xss\') }}</h3><p>{{ t(\'sec.xssD\') }}</p></div>' +
          '</div>' +
          '<div v-if="isServer" class="card">' +
            '<div class="card-head"><h3><span class="tb-icon" v-html="icon(\'shield\', 15)"></span>{{ t(\'sec.2faTitle\') }}</h3>' +
              '<span class="badge" :class="twofa.enabled ? \'badge-completed\' : \'badge-muted\'">{{ twofa.enabled ? t(\'sec.2faOn\').split(\' — \')[0] : t(\'sec.2faOff\').split(\' — \')[0] }}</span>' +
            '</div>' +
            '<div class="card-body">' +
              '<p class="muted" style="margin:0 0 12px">{{ t(\'sec.2faDesc\') }}</p>' +
              '<div v-if="!twofa.showSetup && !twofa.showDisable">' +
                '<p v-if="twofa.enabled" class="muted"><span v-html="icon(\'check\', 13)"></span>{{ t(\'sec.2faOn\') }}</p>' +
                '<p v-else class="muted"><span v-html="icon(\'shieldOff\', 13)"></span>{{ t(\'sec.2faOff\') }}</p>' +
                '<button v-if="!twofa.enabled" class="btn btn-primary btn-sm" type="button" :disabled="twofa.busy" @click="start2fa">' +
                  '<span class="btn-icon" v-html="icon(\'shield\', 14)"></span>{{ t(\'sec.2faEnable\') }}</button>' +
                '<button v-else class="btn btn-ghost btn-sm danger-text" type="button" @click="twofa.showDisable = true; twofa.code = \'\'">' +
                  '<span class="btn-icon" v-html="icon(\'shieldOff\', 14)"></span>{{ t(\'sec.2faDisable\') }}</button>' +
              '</div>' +
              '<div v-if="twofa.showSetup" class="otp-setup">' +
                '<p class="muted">{{ t(\'sec.2faHow\') }}</p>' +
                '<label class="form-label">{{ t(\'sec.2faSecret\') }} <span class="muted">({{ twofa.account }})</span></label>' +
                '<div class="otp-secret-row">' +
                  '<code class="otp-secret">{{ twofa.secret }}</code>' +
                  '<button class="icon-btn" type="button" :title="t(\'common.edit\')" @click="copySecret" v-html="icon(\'copy\', 16)"></button>' +
                '</div>' +
                '<label class="form-label">{{ t(\'sec.2faCode\') }}</label>' +
                '<input class="input otp-input" style="letter-spacing:.4em" v-model="twofa.code" inputmode="numeric" maxlength="6" :placeholder="t(\'login.2faPh\')">' +
                '<div class="otp-actions">' +
                  '<button class="btn btn-primary" type="button" :disabled="twofa.busy" @click="confirm2fa">{{ t(\'sec.2faConfirm\') }}</button>' +
                  '<button class="btn btn-ghost" type="button" @click="cancel2fa">{{ t(\'sec.2faCancel\') }}</button>' +
                '</div>' +
              '</div>' +
              '<div v-if="twofa.showDisable" class="otp-setup">' +
                '<p class="muted">{{ t(\'sec.2faDisablePh\') }}</p>' +
                '<input class="input otp-input" style="letter-spacing:.4em" v-model="twofa.code" inputmode="numeric" maxlength="6" :placeholder="t(\'login.2faPh\')">' +
                '<div class="otp-actions">' +
                  '<button class="btn btn-primary" type="button" :disabled="twofa.busy" @click="confirmDisable2fa">{{ t(\'sec.2faDisable\') }}</button>' +
                  '<button class="btn btn-ghost" type="button" @click="twofa.showDisable = false; twofa.code = \'\'">{{ t(\'sec.2faCancel\') }}</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="card">' +
              '<div class="card-head"><h3>{{ t(\'sec.change\') }}</h3></div>' +
              '<div class="card-body">' +
                '<div class="form">' +
                  '<div><label class="form-label">{{ t(\'sec.current\') }}</label><input class="input" type="password" v-model="form.current" autocomplete="current-password"></div>' +
                  '<div><label class="form-label">{{ t(\'sec.new\') }}</label><input class="input" type="password" v-model="form.next" autocomplete="new-password"></div>' +
                  '<div><label class="form-label">{{ t(\'sec.confirm\') }}</label><input class="input" type="password" v-model="form.confirm" autocomplete="new-password"></div>' +
                  '<p class="form-error" v-if="error"><span v-html="icon(\'alert\', 14)"></span>{{ error }}</p>' +
                  '<button class="btn btn-primary" type="button" @click="change"><span class="btn-icon" v-html="icon(\'key\', 15)"></span>{{ t(\'sec.changeBtn\') }}</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="card">' +
              '<div class="card-head"><h3>{{ t(\'sec.protectTitle\') }}</h3></div>' +
              '<div class="card-body">' +
                '<ul class="protect-list">' +
                  '<li><span v-html="icon(\'check\', 15)"></span>{{ t(\'sec.protect1\') }}</li>' +
                  '<li><span v-html="icon(\'check\', 15)"></span>{{ t(\'sec.protect2\') }}</li>' +
                  '<li><span v-html="icon(\'check\', 15)"></span>{{ t(\'sec.protect3\') }}</li>' +
                  '<li><span v-html="icon(\'check\', 15)"></span>{{ t(\'sec.protect4\') }}</li>' +
                '</ul>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-head"><h3><span class="tb-icon" v-html="icon(\'database\', 15)"></span>{{ t(\'sec.backup\') }}</h3><span v-if="!isServer" class="card-tip">{{ t(\'sec.localOnly\') }}</span></div>' +
            '<div class="card-body">' +
              '<p class="muted" style="margin:0 0 10px">{{ t(\'sec.backupDesc\') }}</p>' +
              '<p class="muted" style="margin:0 0 12px;font-size:12.5px"><span v-html="icon(\'clock\', 13)"></span>{{ t(\'sec.backupAuto\') }}</p>' +
              '<div v-if="isServer && canBackup">' +
                '<button class="btn btn-primary btn-sm" type="button" :disabled="backupBusy" @click="createBackup">' +
                  '<span class="btn-icon" v-html="icon(\'download\', 14)"></span>{{ t(\'sec.backupNow\') }}</button>' +
                '<div v-if="backups.length" class="backup-list">' +
                  '<div v-for="b in backups.slice(0, 6)" :key="b.name" class="backup-item">' +
                    '<span class="mono muted">{{ b.name }}</span>' +
                    '<span class="muted">{{ fmtBackup(b) }} · {{ sizeText(b) }}</span>' +
                    '<button class="icon-btn" type="button" :title="t(\'sec.backupDownload\')" @click="downloadBackup(b)" v-html="icon(\'download\', 15)"></button>' +
                  '</div>' +
                '</div>' +
                '<p v-else class="muted">{{ t(\'sec.backupEmpty\') }}</p>' +
              '</div>' +
              '<p v-else-if="isServer" class="muted">{{ t(\'users.adminOnly\') }}</p>' +
            '</div>' +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="card">' +
              '<div class="card-head"><h3><span class="tb-icon" v-html="icon(\'shield\', 15)"></span>{{ t(\'sec.exportData\') }}</h3></div>' +
              '<div class="card-body">' +
                '<p class="muted">{{ t(\'sec.privacy\') }}</p>' +
                '<button class="btn btn-ghost btn-sm" type="button" @click="exportMyData"><span class="btn-icon" v-html="icon(\'download\', 14)"></span>{{ t(\'sec.exportData\') }}</button>' +
                '<button class="btn btn-ghost btn-sm danger-text" type="button" @click="deleteMyData"><span class="btn-icon" v-html="icon(\'trash\', 14)"></span>{{ t(\'sec.deleteData\') }}</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-head"><h3>{{ t(\'sec.logTitle\') }}</h3><span class="card-tip">{{ recentLogs.length }} {{ t(\'common.items\') }}</span></div>' +
            '<table v-if="recentLogs.length" class="table table-sm">' +
              '<thead><tr><th>{{ t(\'sec.logTime\') }}</th><th>{{ t(\'sec.logEvent\') }}</th><th>{{ t(\'sec.logDetail\') }}</th></tr></thead>' +
              '<tbody>' +
                '<tr v-for="(l, i) in recentLogs" :key="i">' +
                  '<td class="mono muted">{{ logTime(l.time) }}</td>' +
                  '<td><span class="badge" :class="l.event.indexOf(\'failed\') > -1 || l.event.indexOf(\'locked\') > -1 ? \'badge-cancelled\' : \'badge-completed\'">{{ l.event }}</span></td>' +
                  '<td class="muted">{{ l.detail }}</td>' +
                '</tr>' +
              '</tbody>' +
            '</table>' +
            '<div v-else class="empty-state"><span class="empty-icon" v-html="icon(\'shield\', 26)"></span><p>{{ t(\'common.empty\') }}</p></div>' +
          '</div>' +
        '</div>'
    });
  }

  window.registerComponents = registerComponents;
})();
