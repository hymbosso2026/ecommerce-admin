/* ============================================================
   login.js — administrator login page
   · Cameroon flag theme: green/red/gold + animated golden stars
   · Enter key quick login (form submit)
   · SHA-256 + salt verification, 5-attempt lockout, audit log
   · Two-factor authentication step (TOTP) when enabled
   · sessionStorage persistence + redirect to the main frame
   ============================================================ */
(function () {
  'use strict';

  var reactive = Vue.reactive;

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

  // Deterministic pseudo-random field of animated golden stars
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

  var App = {
    data: function () {
      return {
        form: { username: '', password: '', code: '' },
        twoFactor: false, twoFactorUser: '',
        showPwd: false, error: '', loading: false, shake: false,
        toasts: toasts, stars: buildStars(18)
      };
    },
    methods: {
      t: function (k, p) { return I18N.t(k, p); },
      icon: function (n, s) { return UI.icon(n, s); },
      lang: function () { return I18N.state.lang; },
      setLang: function (l) { I18N.setLocale(l); },
      triggerShake: function () {
        var self = this;
        this.shake = false;
        this.$nextTick(function () {
          self.shake = true;
          setTimeout(function () { self.shake = false; }, 450);
        });
      },
      backToPassword: function () {
        this.twoFactor = false;
        this.form.code = '';
        this.error = '';
      },
      submit: function () {
        if (this.loading) return;
        this.error = '';
        var u = String(this.form.username || '').trim();
        var p = String(this.form.password || '');
        var code = String(this.form.code || '').replace(/\D/g, '');
        if (!u || !p) {
          this.error = this.t('login.fillAll');
          this.triggerShake();
          return;
        }
        if (this.twoFactor && !/^\d{6}$/.test(code)) {
          this.error = this.t('login.2faNeed6');
          this.triggerShake();
          return;
        }
        this.loading = true;
        var self = this;
        function handle(res) {
          if (res && res.ok) {
            Security.startSession(res.user, res.token, res.role);
            toast(self.t('login.success'), 'success');
            setTimeout(function () { location.href = 'index.html'; }, 420);
          } else if (res && res.reason === '2fa-required') {
            self.loading = false;
            self.twoFactor = true;
            self.twoFactorUser = (res.username) || u;
            self.form.code = '';
            toast(self.t('login.2faTitle'), 'info');
            self.$nextTick(function () {
              var el = document.getElementById('lg-code');
              if (el) el.focus();
            });
          } else if (res && res.reason === '2fa-bad') {
            self.loading = false;
            self.error = self.t('login.2faBad');
            toast(self.error, 'error');
            self.triggerShake();
          } else {
            self.loading = false;
            if (res && res.reason === 'locked') {
              self.error = self.t('login.locked');
              toast(self.t('login.locked'), 'error');
            } else {
              self.error = (res && res.attemptsLeft > 0)
                ? self.t('login.error') + ' ' + self.t('login.attemptsLeft') + ': ' + res.attemptsLeft
                : self.t('login.error');
              toast(self.error, 'error');
            }
            self.triggerShake();
          }
        }
        var out = Security.verify(u, p, this.twoFactor ? code : undefined);
        if (out && typeof out.then === 'function') {
          out.then(handle);
        } else {
          setTimeout(function () { handle(out); }, 320);
        }
      }
    },
    template:
      '<div class="login-page">' +
        '<div class="login-bg">' +
          '<div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div>' +
        '</div>' +
        '<div class="stars-layer">' +
          '<span v-for="(s, i) in stars" :key="i" class="star" :class="{ \'star-soft\': i % 3 === 0 }"' +
            ' :style="{ left: s.left + \'%\', top: s.top + \'%\', width: s.size + \'px\', height: s.size + \'px\', \'--tw\': s.tw, \'--twd\': s.twd, \'--dr\': s.dr }"></span>' +
        '</div>' +
        '<div class="login-lang">' +
          '<button type="button" :class="{ active: lang() === \'en\' }" @click="setLang(\'en\')">EN</button>' +
          '<button type="button" :class="{ active: lang() === \'zh\' }" @click="setLang(\'zh\')">中文</button>' +
          '<button type="button" :class="{ active: lang() === \'fr\' }" @click="setLang(\'fr\')">FR</button>' +
        '</div>' +
        '<div class="login-card" :class="{ shake: shake }">' +
          '<div class="flag-stripe"></div>' +
          '<div class="login-brand">' +
            '<div class="brand-logo">&#9733;</div>' +
            '<h1>{{ twoFactor ? t(\'login.2faTitle\') : t(\'login.title\') }}</h1>' +
            '<p v-if="twoFactor">{{ t(\'login.2faHint\', { user: twoFactorUser }) }}</p>' +
            '<p v-else>{{ t(\'login.subtitle\') }}</p>' +
          '</div>' +
          '<form @submit.prevent="submit" novalidate>' +
            '<template v-if="!twoFactor">' +
              '<label class="login-label" for="lg-user">{{ t(\'login.username\') }}</label>' +
              '<div class="field">' +
                '<span class="field-icon" v-html="icon(\'user\', 17)"></span>' +
                '<input id="lg-user" class="input-dark" v-model="form.username" :placeholder="t(\'login.usernamePh\')" autocomplete="username">' +
              '</div>' +
              '<label class="login-label" for="lg-pwd">{{ t(\'login.password\') }}</label>' +
              '<div class="field">' +
                '<span class="field-icon" v-html="icon(\'lock\', 17)"></span>' +
                '<input id="lg-pwd" class="input-dark" :type="showPwd ? \'text\' : \'password\'" v-model="form.password" :placeholder="t(\'login.passwordPh\')" autocomplete="current-password">' +
                '<button class="pwd-toggle" type="button" :title="showPwd ? t(\'login.hidePwd\') : t(\'login.showPwd\')" @click="showPwd = !showPwd" v-html="icon(showPwd ? \'eye-off\' : \'eye\', 17)"></button>' +
              '</div>' +
            '</template>' +
            '<template v-else>' +
              '<div class="otp-chip"><span v-html="icon(\'shield\', 15)"></span>{{ t(\'login.2faUser\') }} <b>{{ twoFactorUser }}</b></div>' +
              '<label class="login-label" for="lg-code">{{ t(\'login.2faCode\') }}</label>' +
              '<div class="field">' +
                '<span class="field-icon" v-html="icon(\'key\', 17)"></span>' +
                '<input id="lg-code" class="input-dark otp-input" v-model="form.code" inputmode="numeric" maxlength="6" :placeholder="t(\'login.2faPh\')" autocomplete="one-time-code">' +
              '</div>' +
            '</template>' +
            '<p class="login-error"><span v-if="error" v-html="icon(\'alert\', 14)"></span>{{ error }}</p>' +
            '<button class="btn-login" type="submit" :disabled="loading">{{ loading ? t(\'login.loggingIn\') : (twoFactor ? t(\'login.2faVerify\') : t(\'login.submit\')) }}</button>' +
            '<button v-if="twoFactor" class="btn-back" type="button" @click="backToPassword">&#8592; {{ t(\'login.2faBack\') }}</button>' +
          '</form>' +
          '<div class="login-hint">{{ t(\'login.demoHint\') }}</div>' +
          '<div class="login-security-note"><span v-html="icon(\'shield\', 13)"></span>{{ twoFactor ? t(\'login.2faSecure\') : t(\'login.secure\') }}</div>' +
        '</div>' +
        '<div class="login-foot">{{ t(\'login.footer\') }}</div>' +
        '<div class="toast-stack">' +
          '<transition-group name="toast">' +
            '<div v-for="item in toasts" :key="item.id" class="toast" :class="\'toast-\' + item.type">' +
              '<span class="toast-icon" v-html="icon(item.type === \'success\' ? \'check\' : \'alert\', 17)"></span>' +
              '<span>{{ item.message }}</span>' +
            '</div>' +
          '</transition-group>' +
        '</div>' +
      '</div>'
  };

  Vue.createApp(App).mount('#app');
})();
