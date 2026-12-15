/* ============================================================
   crypto.js — pure-JS SHA-256 + random hex helpers
   Works fully offline (file://, http://localhost) so the
   security module never depends on a network or on
   Web Crypto availability.
   ============================================================ */
(function (global) {
  'use strict';

  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function utf8Bytes(str) {
    if (global.TextEncoder) return Array.prototype.slice.call(new global.TextEncoder().encode(str));
    var out = [];
    var s = unescape(encodeURIComponent(str));
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i) & 0xff);
    return out;
  }

  function sha256(str) {
    var bytes = utf8Bytes(String(str));
    var s = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ];
    var len = bytes.length;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    var bitLen = len * 8;
    bytes.push(0, 0, 0, 0); // high 32 bits (len < 512 MB, always 0)
    bytes.push((bitLen >>> 24) & 0xff, (bitLen >>> 16) & 0xff, (bitLen >>> 8) & 0xff, bitLen & 0xff);

    var w = new Array(64);
    for (var b = 0; b < bytes.length; b += 64) {
      var i;
      for (i = 0; i < 16; i++) {
        var off = b + i * 4;
        w[i] = ((bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3]) >>> 0;
      }
      for (i = 16; i < 64; i++) {
        var s0w = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1w = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0w + w[i - 7] + s1w) >>> 0;
      }
      var a = s[0], b0 = s[1], c0 = s[2], d0 = s[3], e0 = s[4], f0 = s[5], g0 = s[6], h0 = s[7];
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e0, 6) ^ rotr(e0, 11) ^ rotr(e0, 25);
        var ch = (e0 & f0) ^ (~e0 & g0);
        var temp1 = (h0 + S1 + ch + K[i] + w[i]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b0) ^ (a & c0) ^ (b0 & c0);
        var temp2 = (S0 + maj) >>> 0;
        h0 = g0;
        g0 = f0;
        f0 = e0;
        e0 = (d0 + temp1) >>> 0;
        d0 = c0;
        c0 = b0;
        b0 = a;
        a = (temp1 + temp2) >>> 0;
      }
      s[0] = (s[0] + a) >>> 0;
      s[1] = (s[1] + b0) >>> 0;
      s[2] = (s[2] + c0) >>> 0;
      s[3] = (s[3] + d0) >>> 0;
      s[4] = (s[4] + e0) >>> 0;
      s[5] = (s[5] + f0) >>> 0;
      s[6] = (s[6] + g0) >>> 0;
      s[7] = (s[7] + h0) >>> 0;
    }

    var hex = '';
    for (var k = 0; k < 8; k++) hex += ('00000000' + s[k].toString(16)).slice(-8);
    return hex;
  }

  function randomHex(bytes) {
    var out = '';
    var cryptoObj = global.crypto || global.msCrypto;
    if (cryptoObj && cryptoObj.getRandomValues) {
      var buf = new Uint8Array(bytes);
      cryptoObj.getRandomValues(buf);
      for (var i = 0; i < buf.length; i++) out += ('0' + buf[i].toString(16)).slice(-2);
    } else {
      for (var j = 0; j < bytes * 2; j++) out += Math.floor(Math.random() * 16).toString(16);
    }
    return out;
  }

  global.CryptoUtil = { sha256: sha256, randomHex: randomHex };
})(window);
