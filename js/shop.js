/* ============================================================
   shop.js — customer storefront (Vitrine client)
   · product grid + category filter + cart + checkout
   · server mode: catalogue from /api/catalog, order via /api/order
   · local mode : seed data + localStorage (shared with the console)
   ============================================================ */
(function () {
  'use strict';

  var VueGlobal = window.Vue;
  var reactive = VueGlobal.reactive;
  var toRefs = VueGlobal.toRefs;

  var session = null;
  try { session = JSON.parse(sessionStorage.getItem('ea_session') || 'null'); } catch (e) { session = null; }

  var mode = (window.API && window.API.mode === 'server') ? 'server' : 'local';

  function loadCart() {
    try {
      var raw = sessionStorage.getItem('ea_cart');
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return [];
  }
  function saveCart(cart) {
    try { sessionStorage.setItem('ea_cart', JSON.stringify(cart)); } catch (e) { /* ignore */ }
  }
  /* Compte client mémorisé (localStorage → reste connecté les prochaines fois). */
  function loadClient() {
    try {
      var raw = localStorage.getItem('ea_client');
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return null;
  }
  function saveClient(c) {
    try { localStorage.setItem('ea_client', JSON.stringify(c)); } catch (e) { /* ignore */ }
  }
  function clearClient() {
    try { localStorage.removeItem('ea_client'); } catch (e) { /* ignore */ }
  }

  var toasts = reactive([]);
  var seq = 0;
  function toast(message, type) {
    var id = ++seq;
    toasts.push({ id: id, message: message, type: type || 'info' });
    if (toasts.length > 4) toasts.splice(0, toasts.length - 4);
    setTimeout(function () {
      var i = toasts.findIndex(function (t) { return t.id === id; });
      if (i > -1) toasts.splice(i, 1);
    }, 3200);
  }

  function buildStars(count) {
    var stars = [];
    for (var i = 0; i < count; i++) {
      var r1 = (i * 7919) % 97;
      var r2 = (i * 6271) % 89;
      var r3 = (i * 104729) % 100;
      stars.push({
        left: 2 + (r1 * 0.95),
        top: 2 + (r2 * 0.85),
        size: 6 + (i % 5) * 3,
        tw: (2.4 + (i % 4) * 0.6).toFixed(2) + 's',
        twd: ((i * 0.7) % 4).toFixed(2) + 's',
        dr: (9 + (i % 6) * 1.8).toFixed(2) + 's'
      });
    }
    return stars;
  }

  function makeOrderId() {
    var d = new Date();
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return 'DD' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + String(Date.now()).slice(-6);
  }

  var App = {
    data: function () {
      return {
        loading: true,
        categories: [],
        products: [],
        filter: 'all',
        cart: loadCart(),
        cartOpen: false,
        checkout: false,
        checkoutBusy: false,
        form: { name: '', phone: '', address: '', payment: 'momo', walletPhone: '', cardNo: '', cardExp: '', cardCvv: '' },
        formError: '',
        success: null,
        toasts: toasts,
        stars: buildStars(16),
        client: loadClient(),
        accountMenu: false,
        authOpen: false,
        authMode: 'login',
        authBusy: false,
        authError: '',
        loginForm: { email: '', password: '' },
        registerForm: { name: '', email: '', phone: '', address: '', password: '', password2: '' },
        verifyForm: { email: '', code: '' },
        demoCode: '',
        myOrders: [],
        myOrdersOpen: false,
        myOrdersBusy: false
      };
    },
    computed: {
      filtered: function () {
        var self = this;
        if (this.filter === 'all') return this.products;
        return this.products.filter(function (p) { return p.categoryId === self.filter; });
      },
      cartCount: function () {
        return this.cart.reduce(function (s, l) { return s + l.qty; }, 0);
      },
      cartTotal: function () {
        return this.cart.reduce(function (s, l) { return s + l.price * l.qty; }, 0);
      }
    },
    mounted: function () {
      var self = this;
      if (mode === 'server') {
        fetch('/api/catalog').then(function (r) {
          return r.json();
        }).then(function (r) {
          self.categories = r.categories || [];
          self.products = r.products || [];
          self.loading = false;
        }).catch(function () {
          self.categories = window.SeedData.categories;
          self.products = window.SeedData.products;
          self.loading = false;
        });
      } else {
        this.categories = window.Store.load('categories', window.SeedData.categories);
        this.products = window.Store.load('products', window.SeedData.products);
        this.loading = false;
      }
      /* Lien direct ?auth=login|register (pour démos et raccourcis). */
      var q = new URLSearchParams(location.search);
      var a = q.get('auth');
      if (a === 'register' || a === 'login') { this.authMode = a; this.authOpen = true; }
      if (this.client) this.refreshMyOrders();
    },
    methods: {
      t: function (k) { return window.I18N.t(k); },
      icon: function (n, s) { return window.UI.icon(n, s); },
      lang: function () { return window.I18N.state.lang; },
      setLang: function (l) { window.I18N.setLocale(l); },
      thumb: function (p) {
        if (p.image) return '<img class="thumb-img" src="' + window.UI.escapeHtml(p.image) + '" alt="">';
        return window.UI.productThumb(p.name, p.id);
      },
      catName: function (id) {
        var c = this.categories.find(function (x) { return x.id === id; });
        return c ? c.name : '—';
      },
      fmtMoney: function (n) { return window.UI.fmtMoney(n); },
      qtyOf: function (id) {
        var l = this.cart.find(function (x) { return x.id === id; });
        return l ? l.qty : 0;
      },
      addToCart: function (p) {
        var l = this.cart.find(function (x) { return x.id === p.id; });
        if (l) l.qty += 1;
        else this.cart.push({ id: p.id, name: p.name, price: p.discountPrice, qty: 1 });
        saveCart(this.cart);
        toast(this.t('shop.added') + ' — ' + p.name, 'success');
      },
      changeQty: function (id, delta) {
        var l = this.cart.find(function (x) { return x.id === id; });
        if (!l) return;
        l.qty += delta;
        if (l.qty <= 0) this.cart = this.cart.filter(function (x) { return x.id !== id; });
        saveCart(this.cart);
      },
      openCheckout: function () {
        if (!this.cart.length) return;
        this.formError = '';
        if (this.client && this.client.account) {
          this.form.name = this.form.name || this.client.account.name || '';
          this.form.phone = this.form.phone || this.client.account.phone || '';
          this.form.address = this.form.address || this.client.account.address || '';
        }
        this.checkout = true;
      },
      payLabel: function (k) {
        return k === 'momo' ? this.t('shop.payMoMo') : k === 'om' ? this.t('shop.payOm') : k === 'card' ? this.t('shop.payCard') : this.t('shop.payCash');
      },
      setPayment: function (k) {
        this.form.payment = k;
        if ((k === 'momo' || k === 'om') && !this.form.walletPhone && this.form.phone) this.form.walletPhone = this.form.phone;
      },
      fmtCardInput: function () {
        var d = String(this.form.cardNo || '').replace(/\D/g, '').slice(0, 16);
        this.form.cardNo = d.replace(/(\d{4})(?=\d)/g, '$1 ');
      },
      fmtExpInput: function () {
        var d = String(this.form.cardExp || '').replace(/\D/g, '').slice(0, 4);
        if (d.length > 2) d = d.slice(0, 2) + '/' + d.slice(2);
        this.form.cardExp = d;
      },
      luhnOk: function (s) {
        var d = String(s || '').replace(/\D/g, '');
        if (d.length !== 16) return false;
        var sum = 0, alt = false;
        for (var i = d.length - 1; i >= 0; i--) {
          var n = parseInt(d.charAt(i), 10);
          if (alt) { n *= 2; if (n > 9) n -= 9; }
          sum += n; alt = !alt;
        }
        return sum % 10 === 0;
      },
      expOk: function () {
        var m = /^(\d{2})\/(\d{2})$/.exec(String(this.form.cardExp || '').trim());
        if (!m) return false;
        var mm = parseInt(m[1], 10), yy = parseInt(m[2], 10);
        if (mm < 1 || mm > 12) return false;
        var now = new Date(), thisYear = now.getFullYear() % 100, thisMonth = now.getMonth() + 1;
        return yy > thisYear || (yy === thisYear && mm >= thisMonth);
      },
      cleanPhone: function (raw) {
        var p = String(raw || '').replace(/[\s\-().]/g, '');
        p = p.replace(/^\+?237/, '').replace(/^0/, '');
        return /^6\d{8}$/.test(p) ? p : '';
      },
      placeOrder: function () {
        var name = String(this.form.name || '').trim();
        var phone = String(this.form.phone || '').trim();
        var pay = this.form.payment;
        var walletPhone = '', cardLast4 = '';
        if (!name || !phone) { this.formError = this.t('shop.fillAll'); return; }
        if (pay === 'momo' || pay === 'om') {
          walletPhone = this.cleanPhone(this.form.walletPhone || this.form.phone);
          if (!walletPhone) { this.formError = this.t('shop.phoneInvalid'); return; }
        } else if (pay === 'card') {
          var digits = String(this.form.cardNo || '').replace(/\D/g, '');
          if (!this.luhnOk(digits)) { this.formError = this.t('shop.cardInvalid'); return; }
          if (!this.expOk()) { this.formError = this.t('shop.cardExpired'); return; }
          if (!/^\d{3}$/.test(String(this.form.cardCvv || ''))) { this.formError = this.t('shop.cvvInvalid'); return; }
          cardLast4 = digits.slice(-4);
        }
        this.checkoutBusy = true;
        var self = this;
        var payload = {
          customer: name,
          phone: phone,
          address: String(this.form.address || '').trim(),
          payment: pay,
          walletPhone: walletPhone || undefined,
          cardLast4: cardLast4 || undefined,
          items: this.cart.map(function (l) { return { id: l.id, name: l.name, price: l.price, qty: l.qty }; })
        };
        var finish = function (order) {
          self.checkoutBusy = false;
          self.checkout = false;
          self.success = order;
          self.cart = [];
          saveCart([]);
          if (mode === 'local') self.afterOrderLocal(payload);
          toast(self.t('shop.orderOk'), 'success');
        };
        if (mode === 'server') {
          fetch('/api/order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          }).then(function (r) { return r.json(); }).then(function (r) {
            if (r && r.ok) {
              var order = r.order;
              if (payload.payment !== 'cash' && window.API && window.API.orderPay) {
                /* Paiement via la passerelle (MoMo / Orange / carte) :
                   PENDING -> le client confirme (USSD ou page carte) -> PAID. */
                window.API.orderPay(order.id, payload.payment, walletPhone || phone).then(function (p) {
                  if (p && p.ok && p.status === 'ACCEPTED') {
                    order.status = 'paid';
                    order.paymentRef = p.id;
                    order.paymentMethod = payload.payment;
                    finish(order);
                  } else if (p && p.ok && p.status === 'PENDING') {
                    order.status = 'paid-pending';
                    order.paymentRef = p.id;
                    order.paymentMethod = payload.payment;
                    order.ussdCode = p.ussdCode;
                    order.paymentUrl = p.paymentUrl;
                    finish(order);
                    self.pollPayment(order, p.id);
                    if (p.gateway === 'sandbox' && p.paymentUrl) {
                      try { window.open(p.paymentUrl, '_blank', 'width=460,height=660'); } catch (e) { /* bloqueur de pop-up */ }
                    }
                  } else {
                    finish(order);
                  }
                }).catch(function () { finish(order); });
              } else {
                finish(order);
              }
            } else if (r && r.reason === 'out-of-stock') {
              self.checkoutBusy = false;
              self.formError = self.t('shop.outStock') + (r.item ? ' — ' + r.item.name : '');
            } else {
              self.checkoutBusy = false;
              self.formError = self.t('shop.fillAll');
            }
          }).catch(function () {
            self.checkoutBusy = false;
            self.formError = self.t('shop.fillAll');
          });
        } else {
          /* Mode local : vérifie le stock avant de vendre. */
          var products = window.Store.load('products', window.SeedData.products);
          var insufficient = null;
          for (var i = 0; i < payload.items.length; i++) {
            var it = payload.items[i];
            var prod = products.find(function (x) { return x.id === it.id; });
            if (prod && (Number(prod.stock) || 0) < it.qty) { insufficient = prod; break; }
          }
          if (insufficient) {
            this.checkoutBusy = false;
            this.formError = this.t('shop.outStock') + ' — ' + insufficient.name;
            return;
          }
          var orders = window.Store.load('orders', window.SeedData.orders);
          var now = new Date();
          var pad = function (n) { return String(n).padStart(2, '0'); };
          var paidNow = payload.payment !== 'cash';
          var order = {
            id: makeOrderId(),
            amount: payload.items.reduce(function (s, l) { return s + l.price * l.qty; }, 0),
            time: now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes()),
            status: paidNow ? 'paid' : 'pending',
            customer: payload.customer,
            phone: payload.phone,
            address: payload.address,
            payment: payload.payment,
            paymentRef: paidNow ? ('PAY-' + now.getFullYear() + '-' + String(Math.floor(100000 + Math.random() * 900000))) : '',
            paymentMethod: payload.payment,
            invoiceNo: '',
            items: payload.items.map(function (l) {
              return { productId: l.id, productName: l.name, price: l.price, qty: l.qty };
            })
          };
          orders.unshift(order);
          window.Store.save('orders', orders);
          finish(order);
        }
      },
      afterOrderLocal: function (payload) {
        var customers = window.Store.load('customers', window.SeedData.customers);
        var existing = customers.find(function (c) { return c.phone === payload.phone; });
        if (existing) {
          existing.updated = Date.now();
        } else {
          customers.push({
            id: 'cu' + Date.now().toString().slice(-8),
            name: payload.customer,
            phone: payload.phone,
            email: '',
            address: payload.address,
            created: Date.now()
          });
        }
        window.Store.save('customers', customers);
        /* Décrément du stock (mode local). */
        var products = window.Store.load('products', window.SeedData.products);
        payload.items.forEach(function (it) {
          var prod = products.find(function (x) { return x.id === it.id; });
          if (prod) prod.stock = Math.max(0, (Number(prod.stock) || 0) - it.qty);
        });
        window.Store.save('products', products);
        var emails = window.Store.load('emails', window.SeedData.emails);
        emails.unshift({
          id: 'EM' + Date.now(),
          time: Date.now(),
          type: 'order-confirm',
          to: payload.phone + ' (' + payload.customer + ')',
          subject: 'Order confirmed — thank you ' + payload.customer + '!',
          body: 'Dear ' + payload.customer + ',\n\nYour order has been received. Payment: ' + payload.payment + '.\n\nThank you for shopping with us.'
        });
        window.Store.save('emails', emails);
      },
      openReceipt: function () {
        var o = this.success;
        if (!o) return;
        var rows = (o.items || []).map(function (l) {
          return '<tr><td>' + window.UI.escapeHtml(l.productName || l.name || '') + '</td>' +
            '<td style="text-align:center">' + (l.qty || 1) + '</td>' +
            '<td style="text-align:right">¥' + window.UI.escapeHtml(String(l.price)) + '</td>' +
            '<td style="text-align:right">¥' + ((Number(l.price) || 0) * (Number(l.qty) || 1)).toFixed(2) + '</td></tr>';
        }).join('');
        var html =
          '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>' + this.t('shop.receipt') + ' ' + window.UI.escapeHtml(o.id) + '</title>' +
          '<style>body{font-family:Segoe UI,Arial,sans-serif;color:#10241c;margin:32px auto;max-width:560px;padding:0 16px}' +
          'h1{font-size:18px;margin:0 0 2px}h2{font-size:13px;color:#557;font-weight:600;margin:0 0 18px}' +
          'table{width:100%;border-collapse:collapse;font-size:13px}th,td{border-bottom:1px solid #dde;padding:7px 6px;text-align:left}' +
          '.r{text-align:right}.m{font-size:12px;color:#667;margin:4px 0}.tot{font-size:15px;font-weight:800}' +
          '.ok{display:inline-block;background:#e6f7ef;color:#0e8a5f;border-radius:999px;padding:3px 12px;font-size:12px;font-weight:700}' +
          '.btn{background:#007a5e;color:#fff;border:none;border-radius:8px;padding:9px 18px;font-size:13px;cursor:pointer;margin-top:14px}' +
          '@media print{.btn{display:none}}</style></head><body>' +
          '<h1>&#9733; E-Commerce Admin</h1>' +
          '<h2>' + this.t('shop.receipt') + '</h2>' +
          '<p class="m">' + this.t('shop.orderNo') + ' <b>' + window.UI.escapeHtml(o.id) + '</b></p>' +
          '<p class="m">' + this.t('shop.customer') + ' : <b>' + window.UI.escapeHtml(o.customer || '') + '</b></p>' +
          '<p class="m">' + this.t('shop.phone') + ' : ' + window.UI.escapeHtml(o.phone || '') + ' · ' + this.t('shop.pay') + ' : ' + window.UI.escapeHtml(o.payment || '') + '</p>' +
          (o.paymentRef ? '<p class="m">' + this.t('shop.payRef') + ' <span class="ok">' + window.UI.escapeHtml(o.paymentRef) + '</span></p>' : '') +
          '<table><thead><tr><th>' + this.t('shop.item') + '</th><th style="text-align:center">' + this.t('shop.qty') + '</th><th class="r">' + this.t('shop.unit') + '</th><th class="r">' + this.t('shop.subtotal') + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
          '<p class="m r tot">' + this.t('shop.total') + ' : ¥' + window.UI.escapeHtml(String(Number(o.amount) || 0)) + '</p>' +
          '<button class="btn" type="button" onclick="window.print()">' + this.t('shop.print') + '</button>' +
          '</body></html>';
        var w = window.open('', '_blank');
        if (w) { w.document.write(html); w.document.close(); }
      },
      resetShop: function () {
        this.success = null;
        this.form = { name: '', phone: '', address: '', payment: 'momo', walletPhone: '', cardNo: '', cardExp: '', cardCvv: '' };
        this.formError = '';
      },
      /* Surveille la confirmation de la passerelle puis marque la commande PAYÉE. */
      pollPayment: function (order, id) {
        var self = this, tries = 0;
        (function tick() {
          if (tries++ > 40) return;
          setTimeout(function () {
            if (!self.success || self.success.id !== order.id) return;
            fetch('/api/pay/status', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: id })
            }).then(function (r) { return r.json(); }).then(function (d) {
              if (d && d.ok && d.payment) {
                if (d.payment.status === 'ACCEPTED') {
                  self.success = Object.assign({}, self.success, { status: 'paid', paymentRef: id });
                } else if (d.payment.status === 'REFUSED') {
                  self.success = Object.assign({}, self.success, { status: 'payment-failed' });
                } else {
                  tick();
                }
              } else { tick(); }
            }).catch(tick);
          }, 2500);
        })();
      },
      /* ================= compte client ================= */
      openAuth: function (mode) {
        this.authMode = mode || 'login';
        this.authError = '';
        this.authOpen = true;
      },
      closeAuth: function () {
        this.authOpen = false;
        this.authError = '';
      },
      apiAuth: function (path, payload, token) {
        var headers = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = 'Bearer ' + token;
        return fetch(path, { method: 'POST', headers: headers, body: JSON.stringify(payload || {}) });
      },
      doLogin: function () {
        var self = this;
        if (!this.loginForm.email || !this.loginForm.password) {
          this.authError = this.t('shop.fillAll'); return;
        }
        this.authBusy = true;
        this.authError = '';
        this.apiAuth('/api/auth/login', this.loginForm).then(function (r) { return r.json(); }).then(function (r) {
          self.authBusy = false;
          if (r && r.ok) {
            self.client = { token: r.token, account: r.account, loginAt: Date.now() };
            saveClient(self.client);
            self.authOpen = false;
            self.loginForm = { email: '', password: '' };
            toast(self.t('shop.loginOk') + ' — ' + r.account.name, 'success');
            self.refreshMyOrders();
          } else if (r && r.reason === 'not-verified') {
            self.authError = self.t('shop.notVerified');
          } else if (r && (r.reason === 'bad-password' || r.reason === 'not-found')) {
            self.authError = self.t('shop.wrongLogin');
          } else if (r && r.reason === 'locked') {
            self.authError = self.t('shop.locked');
          } else if (r && r.reason === 'rate-limit') {
            self.authError = self.t('shop.rateLimit');
          } else {
            self.authError = self.t('shop.wrongLogin');
          }
        }).catch(function () {
          self.authBusy = false;
          self.authError = self.t('shop.serverDown');
        });
      },
      doRegister: function () {
        var self = this;
        var f = this.registerForm;
        if (!f.name || f.name.trim().length < 2) {
          this.authError = this.t('shop.nameMin'); return;
        }
        if (!f.email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(f.email).trim())) {
          this.authError = this.t('shop.emailBad'); return;
        }
        if (!f.phone || !/^\+?[0-9][0-9 ]{5,19}$/.test(String(f.phone).trim())) {
          this.authError = this.t('shop.phoneBad'); return;
        }
        if (!f.password) {
          this.authError = this.t('shop.pwRequired'); return;
        }
        if (f.password.length < 6) {
          this.authError = this.t('shop.pwMin'); return;
        }
        if (f.password !== f.password2) {
          this.authError = this.t('shop.pwMismatch'); return;
        }
        this.authBusy = true;
        this.authError = '';
        this.apiAuth('/api/auth/register', f).then(function (r) { return r.json(); }).then(function (r) {
          self.authBusy = false;
          if (r && r.ok) {
            self.verifyForm.email = f.email;
            self.verifyForm.code = r.demo_code || '';
            self.demoCode = r.demo_code || '';
            self.authMode = 'verify';
            self.authError = '';
            toast(self.t('shop.verifySent'), 'success');
          } else if (r && r.reason === 'email-taken') {
            self.authError = self.t('shop.emailTaken');
          } else if (r && r.reason === 'phone-taken') {
            self.authError = self.t('shop.phoneTaken');
          } else if (r && r.reason === 'bad-password') {
            self.authError = self.t('shop.pwMin');
          } else if (r && r.reason === 'bad-name') {
            self.authError = self.t('shop.nameMin');
          } else if (r && r.reason === 'bad-email') {
            self.authError = self.t('shop.emailBad');
          } else if (r && r.reason === 'bad-phone') {
            self.authError = self.t('shop.phoneBad');
          } else if (r && r.reason === 'rate-limit') {
            self.authError = self.t('shop.rateLimit');
          } else {
            self.authError = self.t('shop.badForm');
          }
        }).catch(function () {
          self.authBusy = false;
          self.authError = self.t('shop.serverDown');
        });
      },
      doVerify: function () {
        var self = this;
        if (!this.verifyForm.email || !this.verifyForm.code) {
          this.authError = this.t('shop.fillAll'); return;
        }
        this.authBusy = true;
        this.authError = '';
        this.apiAuth('/api/auth/verify', this.verifyForm).then(function (r) { return r.json(); }).then(function (r) {
          self.authBusy = false;
          if (r && r.ok) {
            self.client = { token: r.token, account: r.account, loginAt: Date.now() };
            saveClient(self.client);
            self.authOpen = false;
            self.verifyForm = { email: '', code: '' };
            self.registerForm = { name: '', email: '', phone: '', address: '', password: '', password2: '' };
            self.demoCode = '';
            toast(self.t('shop.welcome') + ' — ' + r.account.name, 'success');
            self.refreshMyOrders();
          } else if (r && r.reason === 'bad-code') {
            self.authError = self.t('shop.badCode');
          } else if (r && r.reason === 'rate-limit') {
            self.authError = self.t('shop.rateLimit');
          } else {
            self.authError = self.t('shop.badCode');
          }
        }).catch(function () {
          self.authBusy = false;
          self.authError = self.t('shop.serverDown');
        });
      },
      doLogout: function () {
        var self = this;
        var token = this.client ? this.client.token : '';
        if (token) {
          this.apiAuth('/api/auth/logout', {}, token).catch(function () { /* best effort */ });
        }
        clearClient();
        this.client = null;
        this.myOrders = [];
        this.myOrdersOpen = false;
        toast(self.t('shop.logoutOk'), 'info');
      },
      refreshMyOrders: function () {
        var self = this;
        if (!this.client) return;
        fetch('/api/auth/me', { headers: { 'Authorization': 'Bearer ' + this.client.token } })
          .then(function (r) { return r.json(); })
          .then(function (r) {
            if (r && r.ok) {
              self.myOrders = r.orders || [];
              if (r.account) {
                self.client.account = r.account;
                saveClient(self.client);
              }
            } else if (r && r.reason === 'unauthorized') {
              clearClient();
              self.client = null;
            }
          }).catch(function () { /* hors ligne : on garde la session */ });
      },
      openMyOrders: function () {
        this.myOrdersOpen = true;
        this.refreshMyOrders();
      },
      confirmDelivery: function (o) {
        var self = this;
        if (!this.client) return;
        this.myOrdersBusy = true;
        this.apiAuth('/api/auth/confirm-delivery', { orderId: o.id }, this.client.token)
          .then(function (r) { return r.json(); })
          .then(function (r) {
            self.myOrdersBusy = false;
            if (r && r.ok) {
              toast(self.t('shop.deliveredOk'), 'success');
              self.refreshMyOrders();
            } else {
              toast(self.t('shop.deliveryFail'), 'error');
            }
          }).catch(function () {
            self.myOrdersBusy = false;
            toast(self.t('shop.deliveryFail'), 'error');
          });
      },
      orderStatusText: function (s) { return this.t('st.' + s); },
      canConfirm: function (o) { return o.status === 'paid' || o.status === 'shipped'; },
      goAdmin: function () { location.href = 'index.html'; }
    },
    template:
      '<div class="shop-page">' +
        '<div class="flag-stripe"></div>' +
        '<div class="stars-layer">' +
          '<span v-for="(s, i) in stars" :key="i" class="star" :class="{ \'star-soft\': i % 3 === 0 }"' +
            ' :style="{ left: s.left + \'%\', top: s.top + \'%\', width: s.size + \'px\', height: s.size + \'px\', \'--tw\': s.tw, \'--twd\': s.twd, \'--dr\': s.dr }"></span>' +
        '</div>' +
        '<header class="shop-top">' +
          '<div class="shop-brand"><span class="brand-logo">&#9733;</span>' +
            '<div><strong>{{ t(\'app.name\') }}</strong><i>{{ t(\'shop.subtitle\') }}</i></div></div>' +
          '<div class="shop-top-right">' +
            '<div class="lang-switch" role="group">' +
              '<button type="button" :class="{ active: lang() === \'en\' }" @click="setLang(\'en\')">EN</button>' +
              '<button type="button" :class="{ active: lang() === \'zh\' }" @click="setLang(\'zh\')">中文</button>' +
              '<button type="button" :class="{ active: lang() === \'fr\' }" @click="setLang(\'fr\')">FR</button>' +
            '</div>' +
            '<template v-if="client">' +
              '<div class="account-chip" @click="accountMenu = !accountMenu">' +
                '<span class="btn-icon" v-html="icon(\'user\', 15)"></span>{{ client.account.name }}<span class="caret">▾</span>' +
              '</div>' +
              '<div v-if="accountMenu" class="account-menu" @click.self="accountMenu = false">' +
                '<button type="button" @click="accountMenu = false; openMyOrders()"><span class="btn-icon" v-html="icon(\'box\', 14)"></span>{{ t(\'shop.myOrders\') }}</button>' +
                '<button type="button" @click="accountMenu = false; doLogout()"><span class="btn-icon" v-html="icon(\'logout\', 14)"></span>{{ t(\'shop.logout\') }}</button>' +
              '</div>' +
            '</template>' +
            '<template v-else>' +
              '<button class="btn btn-ghost btn-sm" type="button" @click="openAuth(\'login\')"><span class="btn-icon" v-html="icon(\'user\', 14)"></span>{{ t(\'shop.login\') }}</button>' +
              '<button class="btn btn-outline btn-sm" type="button" @click="openAuth(\'register\')">{{ t(\'shop.register\') }}</button>' +
            '</template>' +
            '<button class="btn btn-ghost btn-sm" type="button" @click="goAdmin">{{ t(\'shop.admin\') }}</button>' +
            '<button class="btn btn-primary btn-sm cart-btn" type="button" @click="cartOpen = true">' +
              '<span class="btn-icon" v-html="icon(\'cart\', 15)"></span>{{ t(\'shop.cart\') }}<span v-if="cartCount" class="cart-badge">{{ cartCount }}</span>' +
            '</button>' +
          '</div>' +
        '</header>' +
        '<section class="shop-hero">' +
          '<h1>★ {{ t(\'app.name\') }}</h1>' +
          '<p>{{ t(\'shop.subtitle\') }} — {{ t(\'app.tagline\') }}</p>' +
        '</section>' +
        '<section class="shop-body">' +
          '<div class="shop-filters">' +
            '<button class="chip" :class="{ active: filter === \'all\' }" type="button" @click="filter = \'all\'">{{ t(\'common.all\') }}</button>' +
            '<button v-for="c in categories" :key="c.id" class="chip" :class="{ active: filter === c.id }" type="button" @click="filter = c.id">{{ c.name }}</button>' +
          '</div>' +
          '<div v-if="loading" class="empty-state"><span class="empty-icon" v-html="icon(\'cart\', 26)"></span><p>…</p></div>' +
          '<div v-else class="shop-grid">' +
            '<div v-for="p in filtered" :key="p.id" class="product-card">' +
              '<div class="pc-thumb" v-html="thumb(p)"></div>' +
              '<div class="pc-body">' +
                '<div class="pc-cat">{{ catName(p.categoryId) }}</div>' +
                '<h3>{{ p.name }}</h3>' +
                '<div class="pc-price"><span class="pc-old">¥{{ p.originalPrice }}</span><b>¥{{ p.discountPrice }}</b></div>' +
                '<button class="btn btn-primary btn-sm pc-add" type="button" @click="addToCart(p)">' +
                  '<span class="btn-icon" v-html="icon(\'cart\', 14)"></span>{{ t(\'shop.cart\') }}' +
                  '<span v-if="qtyOf(p.id)" class="cart-badge">{{ qtyOf(p.id) }}</span>' +
                '</button>' +
              '</div>' +
            '</div>' +
            '<div v-if="!filtered.length" class="empty-state shop-empty"><span class="empty-icon" v-html="icon(\'product\', 26)"></span><p>{{ t(\'common.empty\') }}</p></div>' +
          '</div>' +
        '</section>' +
        '<transition name="fade">' +
          '<div v-if="cartOpen" class="cart-overlay" @click.self="cartOpen = false">' +
            '<aside class="cart-drawer">' +
              '<div class="cart-head"><h3><span v-html="icon(\'cart\', 17)"></span>{{ t(\'shop.cart\') }} ({{ cartCount }})</h3>' +
                '<button class="icon-btn" type="button" @click="cartOpen = false" v-html="icon(\'close\', 16)"></button></div>' +
              '<div class="cart-body">' +
                '<div v-if="!cart.length" class="empty-state"><span class="empty-icon" v-html="icon(\'cart\', 26)"></span><p>{{ t(\'shop.empty\') }}</p></div>' +
                '<div v-for="l in cart" :key="l.id" class="cart-line">' +
                  '<div class="cart-line-name"><b>{{ l.name }}</b><span class="muted">¥{{ l.price }}</span></div>' +
                  '<div class="cart-line-ctrl">' +
                    '<button class="qty-btn" type="button" @click="changeQty(l.id, -1)">−</button>' +
                    '<span>{{ l.qty }}</span>' +
                    '<button class="qty-btn" type="button" @click="changeQty(l.id, 1)">+</button>' +
                    '<span class="cart-line-total">{{ fmtMoney(l.price * l.qty) }}</span>' +
                  '</div>' +
                '</div>' +
              '</div>' +
              '<div class="cart-foot">' +
                '<div class="cart-total"><span>{{ t(\'shop.total\') }}</span><b>{{ fmtMoney(cartTotal) }}</b></div>' +
                '<button class="btn btn-gold" type="button" :disabled="!cart.length" @click="openCheckout">' +
                  '<span class="btn-icon" v-html="icon(\'wallet\', 15)"></span>{{ t(\'shop.checkout\') }}</button>' +
              '</div>' +
            '</aside>' +
          '</div>' +
        '</transition>' +
        '<transition name="fade">' +
          '<div v-if="checkout" class="cart-overlay" @click.self="checkout = false">' +
            '<div class="shop-modal">' +
              '<div class="cart-head"><h3><span v-html="icon(\'wallet\', 17)"></span>{{ t(\'shop.checkout\') }}</h3>' +
                '<button class="icon-btn" type="button" @click="checkout = false" v-html="icon(\'close\', 16)"></button></div>' +
              '<div class="shop-form">' +
                '<label class="form-label">{{ t(\'shop.name\') }}</label>' +
                '<input class="input" v-model="form.name">' +
                '<label class="form-label">{{ t(\'shop.phone\') }}</label>' +
                '<input class="input" v-model="form.phone">' +
                '<label class="form-label">{{ t(\'shop.address\') }}</label>' +
                '<input class="input" v-model="form.address">' +
                '<label class="form-label">{{ t(\'shop.pay\') }}</label>' +
                '<div class="pay-grid">' +
                  '<label class="pay-brand pay-mtn" :class="{ active: form.payment === \'momo\' }" @click="setPayment(\'momo\')">' +
                    '<input type="radio" value="momo" v-model="form.payment">' +
                    '<span class="pay-logo">M</span>' +
                    '<span class="pay-txt"><b>{{ t(\'shop.payMoMo\') }}</b><i>MoMo · MTN</i></span>' +
                    '<span class="pay-check" v-html="icon(\'check\', 12)"></span>' +
                  '</label>' +
                  '<label class="pay-brand pay-orange" :class="{ active: form.payment === \'om\' }" @click="setPayment(\'om\')">' +
                    '<input type="radio" value="om" v-model="form.payment">' +
                    '<span class="pay-logo">O</span>' +
                    '<span class="pay-txt"><b>{{ t(\'shop.payOm\') }}</b><i>Orange</i></span>' +
                    '<span class="pay-check" v-html="icon(\'check\', 12)"></span>' +
                  '</label>' +
                  '<label class="pay-brand pay-card" :class="{ active: form.payment === \'card\' }" @click="setPayment(\'card\')">' +
                    '<input type="radio" value="card" v-model="form.payment">' +
                    '<span class="pay-logo" v-html="icon(\'card\', 17)"></span>' +
                    '<span class="pay-txt"><b>{{ t(\'shop.payCard\') }}</b><i>Visa · Mastercard</i></span>' +
                    '<span class="pay-check" v-html="icon(\'check\', 12)"></span>' +
                  '</label>' +
                  '<label class="pay-brand pay-cash" :class="{ active: form.payment === \'cash\' }" @click="setPayment(\'cash\')">' +
                    '<input type="radio" value="cash" v-model="form.payment">' +
                    '<span class="pay-logo" v-html="icon(\'wallet\', 17)"></span>' +
                    '<span class="pay-txt"><b>{{ t(\'shop.payCash\') }}</b><i>{{ t(\'shop.cashShort\') }}</i></span>' +
                    '<span class="pay-check" v-html="icon(\'check\', 12)"></span>' +
                  '</label>' +
                '</div>' +
                '<div v-if="form.payment === \'momo\' || form.payment === \'om\'" class="pay-details">' +
                  '<label class="form-label">{{ t(\'shop.walletPhone\') }}</label>' +
                  '<div class="phone-row"><span class="phone-prefix">+237</span><input class="input" inputmode="numeric" placeholder="6XX XX XX XX" v-model="form.walletPhone"></div>' +
                  '<p class="pay-hint"><span v-html="icon(\'smartphone\', 13)"></span>{{ t(\'shop.ussdHint\') }}</p>' +
                '</div>' +
                '<div v-if="form.payment === \'card\'" class="pay-details">' +
                  '<label class="form-label">{{ t(\'shop.cardNo\') }}</label>' +
                  '<div class="card-input"><span class="card-prefix" v-html="icon(\'card\', 15)"></span><input class="input" inputmode="numeric" placeholder="1234 5678 9012 3456" maxlength="19" v-model="form.cardNo" @input="fmtCardInput"></div>' +
                  '<div class="card-row">' +
                    '<div><label class="form-label">{{ t(\'shop.cardExp\') }}</label><input class="input" inputmode="numeric" placeholder="MM/YY" maxlength="5" v-model="form.cardExp" @input="fmtExpInput"></div>' +
                    '<div><label class="form-label">{{ t(\'shop.cardCvv\') }}</label><input class="input" type="password" inputmode="numeric" placeholder="•••" maxlength="3" v-model="form.cardCvv"></div>' +
                  '</div>' +
                  '<p class="pay-hint"><span v-html="icon(\'shield\', 13)"></span>{{ t(\'shop.cardHint\') }}</p>' +
                '</div>' +
                '<div v-if="form.payment === \'cash\'" class="pay-details">' +
                  '<p class="pay-hint"><span v-html="icon(\'info\', 13)"></span>{{ t(\'shop.cashHint\') }}</p>' +
                '</div>' +
                '<div class="pay-secure"><span v-html="icon(\'lock\', 13)"></span>{{ t(\'shop.securePay\') }}<span class="demo-badge">{{ t(\'shop.demoMode\') }}</span></div>' +
                '<p class="form-error" v-if="formError"><span v-html="icon(\'alert\', 14)"></span>{{ formError }}</p>' +
                '<div class="checkout-total">{{ t(\'shop.total\') }} : <b>{{ fmtMoney(cartTotal) }}</b></div>' +
                '<button class="btn btn-primary btn-pay" type="button" :disabled="checkoutBusy" @click="placeOrder">' +
                  '<span class="btn-icon" v-html="icon(\'lock\', 15)"></span>{{ checkoutBusy ? \'…\' : t(\'shop.payNow\') + \' \' + fmtMoney(cartTotal) }}</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</transition>' +
        '<transition name="fade">' +
          '<div v-if="authOpen" class="cart-overlay" @click.self="closeAuth">' +
            '<div class="shop-modal">' +
              '<div class="cart-head"><h3><span v-html="icon(\'user\', 17)"></span>{{ authMode === \'register\' ? t(\'shop.register\') : authMode === \'verify\' ? t(\'shop.verifyTitle\') : t(\'shop.login\') }}</h3>' +
                '<button class="icon-btn" type="button" @click="closeAuth" v-html="icon(\'close\', 16)"></button></div>' +
              '<div class="shop-form">' +
                '<template v-if="authMode === \'login\'">' +
                  '<label class="form-label">{{ t(\'shop.email\') }}</label>' +
                  '<input class="input" type="email" v-model="loginForm.email">' +
                  '<label class="form-label">{{ t(\'shop.password\') }}</label>' +
                  '<input class="input" type="password" v-model="loginForm.password" @keyup.enter="doLogin">' +
                  '<p class="form-error" v-if="authError"><span v-html="icon(\'alert\', 14)"></span>{{ authError }}</p>' +
                  '<button class="btn btn-primary" type="button" :disabled="authBusy" @click="doLogin">' +
                    '<span class="btn-icon" v-html="icon(\'key\', 15)"></span>{{ authBusy ? \'…\' : t(\'shop.login\') }}</button>' +
                  '<button class="btn btn-ghost btn-sm" type="button" @click="authMode = \'register\'">{{ t(\'shop.noAccount\') }} → {{ t(\'shop.register\') }}</button>' +
                '</template>' +
                '<template v-else-if="authMode === \'register\'">' +
                  '<label class="form-label">{{ t(\'shop.name\') }}</label>' +
                  '<input class="input" v-model="registerForm.name">' +
                  '<label class="form-label">{{ t(\'shop.email\') }}</label>' +
                  '<input class="input" type="email" v-model="registerForm.email">' +
                  '<label class="form-label">{{ t(\'shop.phone\') }}</label>' +
                  '<input class="input" v-model="registerForm.phone">' +
                  '<label class="form-label">{{ t(\'shop.address\') }}</label>' +
                  '<input class="input" v-model="registerForm.address">' +
                  '<label class="form-label">{{ t(\'shop.password\') }}</label>' +
                  '<input class="input" type="password" v-model="registerForm.password">' +
                  '<label class="form-label">{{ t(\'shop.confirmPassword\') }}</label>' +
                  '<input class="input" type="password" v-model="registerForm.password2">' +
                  '<p class="muted form-hint">{{ t(\'shop.pwHint\') }}</p>' +
                  '<p class="form-error" v-if="authError"><span v-html="icon(\'alert\', 14)"></span>{{ authError }}</p>' +
                  '<button class="btn btn-primary" type="button" :disabled="authBusy" @click="doRegister">' +
                    '<span class="btn-icon" v-html="icon(\'check\', 15)"></span>{{ authBusy ? \'…\' : t(\'shop.register\') }}</button>' +
                  '<button class="btn btn-ghost btn-sm" type="button" @click="authMode = \'login\'">← {{ t(\'shop.haveAccount\') }}</button>' +
                '</template>' +
                '<template v-else>' +
                  '<p class="muted verify-note"><span v-html="icon(\'mail\', 15)"></span>{{ t(\'shop.verifyHint\') }}</p>' +
                  '<div v-if="demoCode" class="demo-code-box">' +
                    '<span class="muted">{{ t(\'shop.demoCodeHint\') }}</span>' +
                    '<div class="demo-code">{{ demoCode }}</div>' +
                  '</div>' +
                  '<label class="form-label">{{ t(\'shop.email\') }}</label>' +
                  '<input class="input" type="email" v-model="verifyForm.email">' +
                  '<label class="form-label">{{ t(\'shop.verifyCode\') }}</label>' +
                  '<input class="input otp-input" maxlength="6" v-model="verifyForm.code">' +
                  '<p class="form-error" v-if="authError"><span v-html="icon(\'alert\', 14)"></span>{{ authError }}</p>' +
                  '<button class="btn btn-primary" type="button" :disabled="authBusy" @click="doVerify">' +
                    '<span class="btn-icon" v-html="icon(\'shield\', 15)"></span>{{ authBusy ? \'…\' : t(\'shop.confirm\') }}</button>' +
                  '<button class="btn btn-ghost btn-sm" type="button" @click="authMode = \'register\'">← {{ t(\'shop.backToRegister\') }}</button>' +
                '</template>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</transition>' +
        '<transition name="fade">' +
          '<div v-if="myOrdersOpen" class="cart-overlay" @click.self="myOrdersOpen = false">' +
            '<aside class="cart-drawer orders-drawer">' +
              '<div class="cart-head"><h3><span v-html="icon(\'box\', 17)"></span>{{ t(\'shop.myOrders\') }} ({{ myOrders.length }})</h3>' +
                '<button class="icon-btn" type="button" @click="myOrdersOpen = false" v-html="icon(\'close\', 16)"></button></div>' +
              '<div class="cart-body">' +
                '<div v-if="!myOrders.length" class="empty-state"><span class="empty-icon" v-html="icon(\'box\', 26)"></span><p>{{ t(\'shop.noOrders\') }}</p></div>' +
                '<div v-for="o in myOrders" :key="o.id" class="myorder-card">' +
                  '<div class="myorder-top"><span class="mono muted">{{ o.id }}</span>' +
                    '<span class="badge" :class="\'badge-\' + o.status">{{ orderStatusText(o.status) }}</span></div>' +
                  '<div class="myorder-mid"><b>{{ fmtMoney(o.amount) }}</b><span class="muted">{{ o.time }}</span></div>' +
                  '<div v-if="o.paymentRef" class="muted mono ref-chip">{{ o.paymentRef }}</div>' +
                  '<button v-if="canConfirm(o)" class="btn btn-gold btn-sm" type="button" :disabled="myOrdersBusy" @click="confirmDelivery(o)">' +
                    '<span class="btn-icon" v-html="icon(\'check\', 13)"></span>{{ t(\'shop.confirmDelivery\') }}</button>' +
                '</div>' +
              '</div>' +
            '</aside>' +
          '</div>' +
        '</transition>' +
        '<transition name="fade">' +
          '<div v-if="success" class="cart-overlay">' +
            '<div class="shop-modal shop-success">' +
              '<div class="success-star">&#9733;</div>' +
              '<h2>{{ t(\'shop.orderOk\') }}</h2>' +
              '<p class="mono muted">{{ t(\'shop.orderNo\') }} {{ success.id }}</p>' +
              '<p class="muted">{{ t(\'invoice.total\') }} : <b>{{ fmtMoney(success.amount) }}</b> · {{ payLabel(success.payment) }}</p>' +
              '<div v-if="success.status === \'paid-pending\'" class="pay-wait">' +
                '<div class="pay-spin"></div>' +
                '<p class="pay-wait-title">{{ t(\'shop.payWaiting\') }}</p>' +
                '<p class="pay-wait-sub">{{ t(\'shop.payWaitingSub\') }}</p>' +
                '<div v-if="success.ussdCode" class="ussd-chip">{{ success.ussdCode }}</div>' +
                '<a v-if="success.paymentUrl" class="btn btn-ghost btn-sm" :href="success.paymentUrl" target="_blank" rel="noopener"><span class="btn-icon" v-html="icon(\'smartphone\', 14)"></span>{{ t(\'shop.payOpenDemo\') }}</a>' +
              '</div>' +
              '<p v-else-if="success.status === \'payment-failed\'" class="muted pay-failed"><span v-html="icon(\'alert\', 14)"></span>{{ t(\'shop.payFailed\') }}</p>' +
              '<p v-else-if="success.paymentRef" class="muted"><span class="badge badge-completed">{{ t(\'shop.paidBadge\') }}</span> {{ t(\'shop.payRef\') }} <span class="mono">{{ success.paymentRef }}</span></p>' +
              '<p class="muted email-note"><span v-html="icon(\'mail\', 15)"></span>{{ t(\'shop.emailSent\') }}</p>' +
              '<button class="btn btn-ghost btn-sm" type="button" @click="openReceipt"><span class="btn-icon" v-html="icon(\'print\', 14)"></span>{{ t(\'shop.receipt\') }}</button>' +
              '<button class="btn btn-primary" type="button" @click="resetShop">{{ t(\'shop.backToStore\') }}</button>' +
            '</div>' +
          '</div>' +
        '</transition>' +
        '<div class="toast-stack">' +
          '<transition-group name="toast">' +
            '<div v-for="item in toasts" :key="item.id" class="toast" :class="\'toast-\' + item.type">' +
              '<span class="toast-icon" v-html="icon(item.type === \'success\' ? \'check\' : \'alert\', 17)"></span>' +
              '<span>{{ item.message }}</span>' +
            '</div>' +
          '</transition-group>' +
        '</div>' +
        '<footer class="shop-foot">{{ t(\'footer.text\') }}</footer>' +
      '</div>'
  };

  VueGlobal.createApp(App).mount('#app');
})();
