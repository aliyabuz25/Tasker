// PWA + web push API (L-012/L-013). Needs DEV_SHOW_OTP=1.
const API = process.env.API || 'http://localhost:3000';
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, type: r.headers.get('content-type'), body: await r.json().catch(() => ({})) };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const sfx = Date.now().toString().slice(-6), phone = '+99452' + sfx + '1';
const { body: rq } = await call('POST', '/auth/request', { phone });
const t = (await call('POST', '/auth/verify', { phone, code: rq.dev_code, full_name: 'Push User' })).body.token;

for (const [p, type] of [['/manifest.webmanifest', 'manifest'], ['/sw.js', 'javascript'], ['/icon-192.png', 'image/png'], ['/icon-512.png', 'image/png']]) {
  const r = await fetch(API + p); ok(r.status === 200 && r.headers.get('content-type').includes(type), `${p} served without login`);
}
const m = await (await fetch(API + '/manifest.webmanifest')).json();
ok(m.display === 'standalone' && m.icons.some(i => i.sizes === '512x512'), 'manifest is installable');
const key = (await call('GET', '/push/key')).body.publicKey;
ok(/^[A-Za-z0-9_-]{80,}$/.test(key || ''), 'VAPID public key available');
ok((await call('POST', '/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'a', auth: 'b' } })).status === 401, 'subscribe needs login');
ok((await call('POST', '/push/subscribe', { endpoint: 'http://169.254.169.254/latest', keys: { p256dh: 'a', auth: 'b' } }, t)).status === 400, 'non-push endpoint refused (SSRF)');
ok((await call('POST', '/push/subscribe', { endpoint: 'https://evil.example/push', keys: { p256dh: 'a', auth: 'b' } }, t)).status === 400, 'unknown push host refused');
const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/leyla-test-' + sfx, keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } };
ok((await call('POST', '/push/subscribe', sub, t)).body.ok, 'browser subscription stored');
ok((await call('POST', '/push/test', {}, t)).status === 200, 'test push attempted without crashing');
ok((await call('POST', '/push/unsubscribe', { endpoint: sub.endpoint }, t)).body.ok, 'unsubscribe');
console.log('ALL PASSED');
