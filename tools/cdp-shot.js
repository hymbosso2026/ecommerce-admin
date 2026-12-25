/* cdp-shot.js — capture du checkout via CDP (zéro dépendance, Node 22+ WebSocket natif) */
'use strict';
const CDP_HTTP = 'http://127.0.0.1:9222';
const URL_APP = process.argv[2] || 'http://localhost:8123/shop.html';
const OUT_DIR = process.argv[3] || '.';
const fs = require('fs');

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function main() {
  const list = await (await fetch(CDP_HTTP + '/json/list')).json();
  let target = list.find(t => t.type === 'page');
  if (!target) target = await (await fetch(CDP_HTTP + '/json/new?about:blank', { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method) events.push(m);
  };
  await new Promise(r => ws.onopen = r);
  const send = (method, params) => new Promise((resolve) => {
    const id = ++seq; pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: URL_APP });
  await sleep(3000);

  async function evalJs(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
    return r.result && r.result.result && r.result.result.value;
  }
  async function waitFor(expr, tries) {
    for (let i = 0; i < (tries || 40); i++) {
      if (await evalJs(expr)) return true;
      await sleep(250);
    }
    return false;
  }
  async function shot(name) {
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
    fs.writeFileSync(OUT_DIR + '/' + name + '.jpg', Buffer.from(r.result.data, 'base64'));
    console.log('capture:', name);
  }

  await waitFor("document.querySelector('.pc-add')");
  await sleep(400);
  // ajouter au panier puis ouvrir le checkout
  await evalJs("document.querySelector('.pc-add').click()");
  await sleep(300);
  await evalJs("document.querySelector('.cart-btn').click()");
  await sleep(500);
  await evalJs("[...document.querySelectorAll('button')].find(b => b.className.includes('btn-gold')).click()");
  await waitFor("document.querySelector('.pay-grid')");
  await sleep(400);
  await shot('checkout-momo');

  await evalJs("document.querySelector('.pay-brand.pay-card').click()");
  await sleep(400);
  await shot('checkout-card');

  await evalJs("document.querySelector('.pay-brand.pay-orange').click()");
  await sleep(400);
  await shot('checkout-orange');

  await evalJs("document.querySelector('.pay-brand.pay-cash').click()");
  await sleep(300);
  await shot('checkout-cash');

  ws.close();
  console.log('OK');
}
main().catch(e => { console.error('ERREUR:', e.message); process.exit(1); });
