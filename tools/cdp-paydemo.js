/* cdp-paydemo.js — capture la page de démo USSD (zéro dépendance) */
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
  const send = (m, p) => new Promise(res => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method: m, params: p || {} })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: process.argv[2] });
  await sleep(2500);
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
  fs.writeFileSync('/tmp/ecom-shots/pay-demo.jpg', Buffer.from(r.result.data, 'base64'));
  console.log('capture: pay-demo');
  ws.close();
}
main().catch(e => { console.error('ERREUR:', e.message); process.exit(1); });
