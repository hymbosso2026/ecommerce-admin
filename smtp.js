/* ============================================================
   smtp.js — client SMTP minimal, zéro dépendance (net/tls)
   Envoi d'emails réels : port 465 (TLS implicite) ou 587 (STARTTLS),
   authentification AUTH LOGIN. Compatible Gmail, Outlook, QQ, 163…
   ============================================================ */
'use strict';

const net = require('net');
const tls = require('tls');

function b64(s) { return Buffer.from(String(s), 'utf8').toString('base64'); }

/* Encodage MIME des sujets non-ASCII (français, chinois…) */
function mimeWord(s) {
  s = String(s);
  if (!s) return '';
  if (/^[\x20-\x7e]+$/.test(s)) return s;
  return '=?UTF-8?B?' + Buffer.from(s, 'utf8').toString('base64') + '?=';
}

function dotStuff(body) {
  return String(body).replace(/\r?\n/g, '\r\n').replace(/\r\n\./g, '\r\n..');
}

function connectSocket(cfg) {
  return new Promise(function (resolve, reject) {
    var sock;
    if (cfg.secure) {
      sock = tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host, rejectUnauthorized: cfg.rejectUnauthorized !== false });
      sock.once('secureConnect', function () { resolve(sock); });
    } else {
      sock = net.connect(cfg.port, cfg.host);
      sock.once('connect', function () { resolve(sock); });
    }
    sock.setTimeout(25000, function () { sock.destroy(); reject(new Error('SMTP timeout')); });
    sock.on('error', reject);
  });
}

/* Lecteur de réponses SMTP : aucun octet n'est perdu, même si la
   réponse arrive entre deux lectures (tampon persistant + file d'attente). */
function makeReader(socket) {
  var buf = '';
  var waiters = [];
  var onData = function (d) { buf += d.toString('utf8'); drain(); };
  var onClose = function () { rejectAll(new Error('SMTP connection closed')); };
  var onError = function (e) { rejectAll(e); };
  socket.on('data', onData);
  socket.on('close', onClose);
  socket.on('error', onError);
  function drain() {
    while (waiters.length && buf.indexOf('\r\n') >= 0) {
      var i = buf.indexOf('\r\n');
      var line = buf.slice(0, i);
      buf = buf.slice(i + 2);
      waiters.shift().resolve(line);
    }
  }
  function rejectAll(err) {
    var w = waiters;
    waiters = [];
    for (var k = 0; k < w.length; k++) w[k].reject(err);
  }
  return {
    readLine: function () {
      return new Promise(function (resolve, reject) {
        var i = buf.indexOf('\r\n');
        if (i >= 0) {
          var line = buf.slice(0, i);
          buf = buf.slice(i + 2);
          resolve(line);
        } else {
          waiters.push({ resolve: resolve, reject: reject });
        }
      });
    },
    readResponse: async function () {
      var line = await this.readLine();
      var last = line;
      while (/^\d{3}-/.test(line)) {
        line = await this.readLine();
        last = line;
      }
      return last;
    },
    detach: function () {
      socket.removeListener('data', onData);
      socket.removeListener('close', onClose);
      socket.removeListener('error', onError);
      rejectAll(new Error('SMTP reader détaché'));
    },
    upgradeTLS: function (cfg) {
      return new Promise(function (resolve, reject) {
        var sec = tls.connect({ socket: socket, servername: cfg.host, rejectUnauthorized: cfg.rejectUnauthorized !== false });
        sec.setTimeout(25000, function () { sec.destroy(); reject(new Error('SMTP TLS timeout')); });
        sec.once('secureConnect', function () { resolve(sec); });
        sec.on('error', reject);
      });
    }
  };
}

function expect(line, code) {
  if (!line || line.slice(0, 3) !== String(code)) {
    throw new Error('SMTP réponse inattendue: ' + line);
  }
}

/* envoie un email ; cfg = {host, port, secure, user, pass, from} */
async function sendMail(cfg, mail) {
  var socket = await connectSocket(cfg);
  var reader = makeReader(socket);
  try {
    var line = await reader.readResponse();
    expect(line, 220);

    await socketWrite(socket, 'EHLO ecommerce-admin\r\n');
    var ehlo1 = await collectEhlo(reader);
    expect(ehlo1.last, 250);

    /* 587 : passage en TLS (STARTTLS) */
    if (!cfg.secure && ehlo1.lines.some(function (l) { return l.toUpperCase().indexOf('STARTTLS') >= 0; })) {
      await socketWrite(socket, 'STARTTLS\r\n');
      line = await reader.readResponse();
      expect(line, 220);
      reader.detach();
      socket = await reader.upgradeTLS(cfg);
      reader = makeReader(socket);
      await socketWrite(socket, 'EHLO ecommerce-admin\r\n');
      var ehlo2 = await collectEhlo(reader);
      expect(ehlo2.last, 250);
    }

    /* authentification AUTH LOGIN (la plus compatible) */
    if (cfg.user && cfg.pass) {
      await socketWrite(socket, 'AUTH LOGIN\r\n');
      line = await reader.readResponse();
      expect(line, 334);
      await socketWrite(socket, b64(cfg.user) + '\r\n');
      line = await reader.readResponse();
      expect(line, 334);
      await socketWrite(socket, b64(cfg.pass) + '\r\n');
      line = await reader.readResponse();
      expect(line, 235);
    }

    var from = cfg.from || cfg.user;
    await socketWrite(socket, 'MAIL FROM:<' + from + '>\r\n');
    line = await reader.readResponse();
    expect(line, 250);

    var to = String(mail.to || '').trim();
    if (!to) throw new Error('destinataire manquant');
    await socketWrite(socket, 'RCPT TO:<' + to + '>\r\n');
    line = await reader.readResponse();
    if (line.slice(0, 3) !== '250' && line.slice(0, 3) !== '251') throw new Error('SMTP RCPT refusé: ' + line);

    await socketWrite(socket, 'DATA\r\n');
    line = await reader.readResponse();
    expect(line, 354);

    var subject = mimeWord(mail.subject || '');
    var fromName = mimeWord(cfg.fromName || '');
    var headers =
      'From: ' + (fromName ? fromName + ' <' + from + '>' : from) + '\r\n' +
      'To: ' + to + '\r\n' +
      'Subject: ' + subject + '\r\n' +
      'Date: ' + new Date().toUTCString() + '\r\n' +
      'Message-ID: <' + Date.now() + '.' + Math.floor(Math.random() * 1e6) + '@ecommerce-admin>\r\n' +
      'MIME-Version: 1.0\r\n' +
      'Content-Type: text/plain; charset=utf-8\r\n' +
      'Content-Transfer-Encoding: 8bit\r\n\r\n';

    await socketWrite(socket, headers + dotStuff(mail.body || '') + '\r\n.\r\n');
    line = await reader.readResponse();
    if (line.slice(0, 3) !== '250') throw new Error('SMTP DATA refusé: ' + line);

    await socketWrite(socket, 'QUIT\r\n');
    try { socket.end(); } catch (e2) { /* ignore */ }
    return { ok: true, to: to };
  } catch (e) {
    try { socket.destroy(); } catch (e2) { /* ignore */ }
    throw e;
  }
}

function socketWrite(socket, text) {
  return new Promise(function (resolve, reject) {
    socket.write(text, function () { resolve(); });
  });
}

async function collectEhlo(reader) {
  var lines = [];
  var line = await reader.readLine();
  lines.push(line);
  while (/^\d{3}-/.test(line)) {
    line = await reader.readLine();
    lines.push(line);
  }
  return { lines: lines, last: lines[lines.length - 1] };
}

module.exports = { sendMail: sendMail };
