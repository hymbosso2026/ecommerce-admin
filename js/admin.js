/* ============================================================
   admin.js — root application
   · main frame (topbar + collapsible sidebar + content area)
   · simulated routing with v-if (URL stays unchanged)
   · live clock · theme & locale · localStorage persistence
   ============================================================ */
(function () {
  'use strict';

  var VueGlobal = window.Vue;
  var ref = VueGlobal.ref;
  var computed = VueGlobal.computed;
  var watch = VueGlobal.watch;
  var onBeforeUnmount = VueGlobal.onBeforeUnmount;

  var session = null;
  try { session = JSON.parse(sessionStorage.getItem('ea_session') || 'null'); } catch (e) { session = null; }
  if (!session) { location.replace('login.html'); return; }

  // Data owned by the root, shared with all views
  var categories = VueGlobal.reactive(window.Store.load('categories', window.SeedData.categories));
  var products = VueGlobal.reactive(window.Store.load('products', window.SeedData.products));
  var orders = VueGlobal.reactive(window.Store.load('orders', window.SeedData.orders));

  // Migrate older saved data: guarantee unit cost + lead time for BI
  (function migrate() {
    var changed = false;
    products.forEach(function (p) {
      if (typeof p.cost !== 'number') { p.cost = Math.round((Number(p.discountPrice) || 0) * 0.62); changed = true; }
      if (typeof p.leadDays !== 'number') { p.leadDays = 7; changed = true; }
    });
    if (changed) window.Store.save('products', products);
  })();

  var VIEWS = {
    dashboard: 'view-dashboard',
    categories: 'view-categories',
    products: 'view-products',
    orders: 'view-orders',
    customers: 'view-customers',
    sales: 'view-sales',
    ordersChart: 'view-orders-chart',
    analytics: 'view-analytics',
    security: 'view-security',
    users: 'view-users',
    settings: 'view-settings',
    emails: 'view-emails'
  };

  var App = {
    setup: function () {
      var currentView = ref('dashboard');
      try {
        var initialView = location.hash ? location.hash.slice(1) : '';
        if (initialView && VIEWS[initialView]) currentView.value = initialView;
      } catch (e) { /* ignore */ }
      var sidebarCollapsed = ref(false);
      var theme = ref('light');
      var highlightId = ref('');
      try { theme.value = localStorage.getItem('ea_theme') || 'light'; } catch (e) { /* ignore */ }

      watch(theme, function (v) {
        document.documentElement.setAttribute('data-theme', v);
        try { localStorage.setItem('ea_theme', v); } catch (e) { /* ignore */ }
      }, { immediate: true });

      var clock = ref(new Date());
      var timer = setInterval(function () { clock.value = new Date(); }, 1000);
      var guard = setInterval(function () {
        if (window.Security && !window.Security.sessionCheck()) {
          location.replace('login.html');
        }
      }, 30000);
      onBeforeUnmount(function () { clearInterval(timer); clearInterval(guard); });

      var dateText = computed(function () {
        return new Intl.DateTimeFormat(window.UI.localeTag(), {
          year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'
        }).format(clock.value);
      });
      var timeText = computed(function () {
        return new Intl.DateTimeFormat(window.UI.localeTag(), {
          hour: '2-digit', minute: '2-digit', second: '2-digit'
        }).format(clock.value);
      });
      var view = computed(function () { return VIEWS[currentView.value] || 'view-dashboard'; });

      function navigate(key) { if (VIEWS[key]) currentView.value = key; }

      function handleSearchSelect(r) {
        if (!r || !VIEWS[r.target]) return;
        currentView.value = r.target;
        highlightId.value = r.id;
        window.UI.toast(window.I18N.t('search.found') + ' 「' + r.label + '」', 'info');
        setTimeout(function () { highlightId.value = ''; }, 4500);
      }

      function persistAll() {
        window.Store.save('categories', categories);
        window.Store.save('products', products);
        window.Store.save('orders', orders);
      }
      function requestLogout() {
        window.UI.confirm({
          title: window.I18N.t('topbar.confirmLogout'),
          message: window.I18N.t('topbar.logoutMsg')
        }).then(function (ok) {
          if (ok) {
            if (window.Security) {
              window.Security.audit('logout', 'User logged out.');
              window.Security.endSession();
            }
            sessionStorage.removeItem('ea_session');
            location.replace('login.html');
          }
        });
      }

      return {
        currentView: currentView,
        view: view,
        navigate: navigate,
        highlightId: highlightId,
        handleSearchSelect: handleSearchSelect,
        sidebarCollapsed: sidebarCollapsed,
        theme: theme,
        dateText: dateText,
        timeText: timeText,
        categories: categories,
        products: products,
        orders: orders,
        userName: (session && session.user) || 'admin',
        userRole: (session && session.role) || 'admin',
        openStore: function () {
          window.open('shop.html', '_blank');
        },
        persistAll: persistAll,
        requestLogout: requestLogout
      };
    },
    template:
      '<div class="admin-layout" :class="{ \'sidebar-collapsed\': sidebarCollapsed }">' +
        '<div class="flag-stripe flag-stripe-fixed"></div>' +
        '<app-sidebar :active="currentView" :collapsed="sidebarCollapsed" :role="userRole" @select="navigate"></app-sidebar>' +
        '<div class="admin-main">' +
          '<app-topbar :user="userName" :role="userRole" :date-text="dateText" :time-text="timeText" :theme="theme"' +
            ' :categories="categories" :products="products" :orders="orders"' +
            ' @toggle-sidebar="sidebarCollapsed = !sidebarCollapsed"' +
            ' @toggle-theme="theme = theme === \'dark\' ? \'light\' : \'dark\'"' +
            ' @open-store="openStore" @logout="requestLogout" @search-select="handleSearchSelect"></app-topbar>' +
          '<main class="admin-content">' +
            '<transition name="page" mode="out-in">' +
              '<component :is="view" :key="currentView" :categories="categories" :products="products" :orders="orders"' +
                ' :user="userName" :role="userRole" :theme="theme" :highlight-id="highlightId" @changed="persistAll" @navigate="navigate"></component>' +
            '</transition>' +
          '</main>' +
          '<footer class="admin-footer">{{ t(\'footer.text\') }}</footer>' +
        '</div>' +
        '<toast-host></toast-host>' +
        '<confirm-host></confirm-host>' +
        '<formula-host></formula-host>' +
      '</div>'
  };

  var app = VueGlobal.createApp(App);
  window.registerComponents(app);
  app.mount('#app');
})();
