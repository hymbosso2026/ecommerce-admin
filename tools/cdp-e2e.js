/* cdp-e2e.js — test de bout en bout du paiement par carte (zéro dépendance) */
'use strict';
const fs = require('fs');
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
async function main() {
  const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
  const target = list.find(t => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let seq = 0; const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  await new Promise(r => ws.onopen = r);
  const send = (method, params) => new Promise(res => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result.result.value;
  const waitFor = async (expr) => { for (let i = 0; i < 40; i++) { if (await evalJs(expr)) return true; await sleep(250); } return false; };
  const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); fs.writeFileSync('/tmp/ecom-shots/' + n + '.jpg', Buffer.from(r.result.data, 'base64')); console.log('capture:', n); };

  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: 'http://localhost:8123/shop.html' });
  await sleep(3000);
  await waitFor("document.querySelector('.pc-add')");
  await evalJs("document.querySelector('.pc-add').click()");
  await sleep(300);
  await evalJs("document.querySelector('.cart-btn').click()");
  await sleep(500);
  await evalJs("[...document.querySelectorAll('button')].find(b => b.className.includes('btn-gold')).click()");
  await waitFor("document.querySelector('.pay-grid')");

  // Paiement par carte : remplir + valider
  await evalJs("document.querySelector('.pay-brand.pay-card').click()");
  await sleep(300);
  await evalJs(`(() => {
    const set = (sel, val) => { const el = document.querySelector(sel); el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); };
    set('.shop-modal input[placeholder=""]', 'x'); return true; })()`);
  // remplissage via Vue : utiliser les inputs du formulaire dans l'ordre (name, phone, address, cardNo, cardExp, cardCvv)
  await evalJs(`(() => {
    const inputs = [...document.querySelectorAll('.shop-form input')];
    const set = (el, val) => { el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); };
    // name, phone, address
    set(inputs[0], 'Test Client');
    set(inputs[1], '691234567');
    set(inputs[2], 'Douala, Cameroon');
    // card fields are 3 more inputs (cardNo, cardExp, cardCvv)
    const cardInputs = [...document.querySelectorAll('.pay-details input')];
    set(cardInputs[0], '4111111111111111');
    set(cardInputs[1], '1228');
    set(cardInputs[2], '123');
    return inputs.length + '/' + cardInputs.length;
  })()`);
  await sleep(500);
  await shot('e2e-filled');
  await evalJs("document.querySelector('.btn-pay').click()");
  await waitFor("document.querySelector('.shop-success, .pay-brand')");
  await sleep(2500);
  await shot('e2e-success');
  console.log('E2E terminé');
  ws.close();
}
main().catch(e => { console.error('ERREUR:', e.message); process.exit(1); });
