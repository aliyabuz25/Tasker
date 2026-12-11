// Web push (L-013): VAPID keys kept in app_kv, subscriptions per user, endpoint host allowlist (no SSRF via fake endpoints).
import webpush from 'web-push';

const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /\.notify\.windows\.com$/, /^push\.services\.mozilla\.com$/];
export const allowedEndpoint = ep => { try { const u = new URL(ep); return u.protocol === 'https:' && PUSH_HOSTS.some(re => re.test(u.hostname)); } catch { return false; } };

let keys = null;
export async function initPush(pool, log) {
  const get = async k => (await pool.query('select v from app_kv where k=$1', [k])).rows[0]?.v;
  let pub = process.env.VAPID_PUBLIC_KEY || await get('vapid_public'), priv = process.env.VAPID_PRIVATE_KEY || await get('vapid_private');
  if (!pub || !priv) {
    ({ publicKey: pub, privateKey: priv } = webpush.generateVAPIDKeys());
    await pool.query("insert into app_kv(k,v) values ('vapid_public',$1),('vapid_private',$2) on conflict (k) do nothing", [pub, priv]);
    pub = await get('vapid_public'); priv = await get('vapid_private');   // another instance may have won the race
    log?.info('generated VAPID keys');
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@leyla.local', pub, priv);
  keys = { pub };
  return pub;
}
export const publicKey = () => keys?.pub;

// send to every subscription of a user; drop dead ones (404/410)
export async function pushToUser(pool, userId, payload, log) {
  if (!keys) return 0;
  const subs = (await pool.query('select * from push_subscriptions where user_id=$1', [userId])).rows;
  let sent = 0;
  for (const s of subs) {
    if (!allowedEndpoint(s.endpoint)) continue;
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600 });
      await pool.query('update push_subscriptions set last_ok_at=$2 where id=$1', [s.id, new Date().toISOString()]); sent++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await pool.query('delete from push_subscriptions where id=$1', [s.id]);
      else log?.warn(`push failed (${e.statusCode || e.message})`);
    }
  }
  return sent;
}
