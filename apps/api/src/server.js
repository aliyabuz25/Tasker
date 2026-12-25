import Fastify from 'fastify';
import { Server as SocketIOServer } from 'socket.io';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import path from 'node:path';
import { createDb, uuid, nowIso } from './db.js';
import { createWhatsApp } from './whatsapp.js';
import { sampleSecrets, otpCode, hashOtp, verifyOtpHash, encryptKey, safeDecrypt as decryptKey, isEncrypted, sanitizePayload, createRateLimiter } from './security.js';
import { sttConfig, sttConfigs, transcribe, fixTranscript, isNoise, mendSpeech, STT_PRESETS } from './parse.js';
import { chatLang, chatText, shiftLabel, ruleText, allDayText } from './chat-lang.js';
import { synthesize } from './tts.js';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { cleanPhone, guestSpace, isGuest, profileByPhone } from './phone.js';
import { cleanProgram, dayAlarms, programDays, progressOf } from './programs.js';
import { initPush, publicKey, pushToUser, allowedEndpoint } from './push.js';
import { createPresence } from './presence.js';
import { taskOps, cleanAlarms, alarmsFrom, SCOPES } from './task-ops.js';
import { cleanColor, cleanEnergy, cleanIcon, cleanRule, dayKey, foldSeries, isDay, endOfDay } from './series.js';
import { freeOn, translateFree } from './translate.js';
import { suggestSteps, translateTexts, surelyAz, parseMessage, onlyThem, localIso, cleanReminders, cleanStyle, remindersOf, repeatTimes, cleanRepeat, gapOf, cleanSubtasks, cleanDuration, norm, detectProvider, envConfig, testModel, listModels, explainError, cleanKey, DEFAULT_MODEL, EFFORTS } from './parse.js';

const { JWT_SECRET, PORT = 3000 } = process.env;
const SQLITE_PATH = process.env.SQLITE_PATH || (process.env.DATABASE_URL?.startsWith('sqlite:') ? process.env.DATABASE_URL.slice(7) : './data/leyla.sqlite');
if (!JWT_SECRET?.trim()) { console.error('JWT_SECRET is required'); process.exit(1); }
const samples = sampleSecrets(process.env);
if (samples.length) { console.error(`${samples.join(' and ')} still has the public sample value. Set a long random one (openssl rand -hex 32) and start again.`); process.exit(1); }

const pool = createDb(SQLITE_PATH);
const tx = pool.tx;
const app = Fastify({ logger: true, bodyLimit: 12 * 1024 * 1024, trustProxy: 'loopback, linklocal, uniquelocal' });   // only a proxy on our own network may name the client address
const authLimiter = createRateLimiter({ windowMs: 5 * 60e3, max: 15 });
const joinLimiter = createRateLimiter({ windowMs: 60 * 60e3, max: 10 });   // per address: the phone is free text, so it is not part of the key
const skipLimiter = createRateLimiter({ windowMs: 60 * 60e3, max: 20 });
const apiLimiter = createRateLimiter({ windowMs: 60e3, max: 180 });
const ALLOWED_ORIGINS = new Set(
  String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);
const isAllowedOrigin = (origin, host) => {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const u = new URL(origin);
    if (host && u.host === host) return true;
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  } catch {
    return false;
  }
};
const io = new SocketIOServer(app.server, {
  cors: {
    origin: (origin, cb) => cb(null, !origin || isAllowedOrigin(origin, null)),
    credentials: true,
  },
  path: '/socket.io/',
});
io.use((socket, next) => {
  const tok = socket.handshake.auth?.token || String(socket.handshake.headers?.authorization || '').replace(/^Bearer /, '');
  try {
    socket.data.uid = jwt.verify(tok, JWT_SECRET, { algorithms: ['HS256'] }).sub;
    next();
  } catch {
    next(new Error('unauthorized'));
  }
});
io.on('connection', (socket) => {
  const { uid } = socket.data;
  if (!uid) return;
  socket.join('user:' + uid);
  // pages from before this feature never say "here": connected is enough for them
  presence.seen(uid, socket.id);
  socket.on('here', on => { if (on === false) presence.hidden(uid, socket.id); else presence.seen(uid, socket.id); });
  socket.on('online', async () => {   // the page asks for the list, also when its team has changed
    try { const people = await colleagues(uid); socket.emit('online', people.filter(presence.isOnline)); } catch (e) { app.log.warn(`online: ${e.message}`); }
  });
  socket.on('disconnect', () => presence.gone(uid, socket.id));
});
const emitToUser = (uid, event, payload) => {
  try { io.to('user:' + uid).emit(event, payload); } catch {}
};
// only people who share a company see each other
const colleagues = async uid => (await pool.query('select distinct o.user_id from members m join members o on o.company_id=m.company_id where m.user_id=$1', [uid])).rows.map(r => r.user_id);
const presence = createPresence({
  ...(+process.env.PRESENCE_GONE_MS ? { goneMs: +process.env.PRESENCE_GONE_MS } : {}),
  onChange: async uid => {
    try { for (const id of await colleagues(uid)) emitToUser(id, 'presence', { id: uid, online: presence.isOnline(uid) }); } catch (e) { app.log.warn(`presence: ${e.message}`); }
  },
});
const wa = createWhatsApp(path.join(path.dirname(path.resolve(SQLITE_PATH)), 'wa-auth'), app.log);

// owners who really signed up; a guest (somebody who skipped the sign-in) owns only a space of their own
const REAL_OWNER = "role='owner' and user_id not in (select id from profiles where phone like 'guest-%')";
const hasOwner = async c => Boolean((await c.query(`select 1 from members where ${REAL_OWNER} limit 1`, [])).rowCount);
const guestOf = async (c, uid) => guestSpace((await c.query('select phone from profiles where id=$1', [uid])).rows[0]?.phone);
const SKIP_OPEN = process.env.ALLOW_SKIP_LOGIN !== '0';
// guests must not write to people from the company's WhatsApp number
const waSend = wa.sendText;
wa.sendText = async (phone, text) => !isGuest(phone) ? waSend(phone, text) : (await hasOwner(pool)) || !phone.split(':')[1] ? false : waSend(phone.split(':')[1], text);

const fail = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, reason });

app.addHook('onRequest', async (req, reply) => {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin, req.headers.host)) {
    reply.header('access-control-allow-origin', origin);
    reply.header('vary', 'Origin');
    reply.header('access-control-allow-headers', 'authorization, content-type');
    reply.header('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') return reply.code(204).send();
  } else if (req.method === 'OPTIONS') {
    return reply.code(403).send();
  }
});

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob:",
  "connect-src 'self' ws: wss: http: https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

app.addHook('onSend', async (req, reply, payload) => {
  const p = req.url.split('?')[0];
  if (typeof payload === 'string' && payload.includes('guest-') && /json/.test(String(reply.getHeader('content-type')))) payload = payload.replace(/guest-[0-9a-f-]{36}:/g, '');
  reply.removeHeader('x-powered-by');
  reply.header('x-content-type-options', 'nosniff');
  reply.header('referrer-policy', 'strict-origin-when-cross-origin');
  reply.header('permissions-policy', 'camera=(self), microphone=(self), geolocation=()');
  reply.header('cross-origin-opener-policy', 'same-origin');
  if (req.headers['x-forwarded-proto'] === 'https') {
    reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
  }
  if (p !== '/phpmyadmin' && !p.startsWith('/phpmyadmin/')) {
    reply.header('x-frame-options', 'DENY');
    reply.header('content-security-policy', CSP_HEADER);
  }
  return payload;
});

// The database panel has no login of its own, so it only opens on this machine. The socket address cannot be faked;
// a forwarding header means the request came through a proxy or tunnel; the Host check stops DNS rebinding.
const FORWARDED = ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'cf-connecting-ip', 'via'];
const isLocalRequest = req => /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(req.socket?.remoteAddress || '')
  && !FORWARDED.some(h => req.headers[h] !== undefined)
  && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || '');
// the matched route, not the raw URL: "/%70hpmyadmin" or "/auth/%76erify" must meet the same checks
const routePath = req => { const u = req.routeOptions?.url; return u && !u.includes('*') ? u : req.url.split('?')[0]; };

app.addHook('preValidation', async (req) => {
  const p = routePath(req);
  if (p === '/phpmyadmin' || p.startsWith('/phpmyadmin/')) {
    if (!isLocalRequest(req) && process.env.ALLOW_PUBLIC_ADMINER !== '1') {
      throw fail(403, 'Adminer yalnız lokal bağlantıdan əlçatandır.');
    }
    return;
  }
  if (!p.startsWith('/_next/') && !p.startsWith('/avatars/') && p !== '/' && p !== '/health') {
    if (!apiLimiter(req.ip || 'unknown')) throw fail(429, 'Çox sayda sorğu göndərildi.');
  }
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizePayload(req.body);
  }
  if (p === '/auth/request' || p === '/auth/verify' || p === '/auth/setup-admin' || p === '/auth/reset') {
    const key = `${p}:${req.ip}:${cleanPhone(req.body?.phone)}`;
    if (!authLimiter(key)) throw fail(429, 'Çox sayda cəhd edildi. Bir neçə dəqiqə sonra yenidən yoxlayın.');
  }
  if (p === '/auth/skip' && !skipLimiter(req.ip || 'unknown')) throw fail(429, 'Çox sayda cəhd edildi. Bir neçə dəqiqə sonra yenidən yoxlayın.');
  if (p === '/auth/join' && !joinLimiter(req.ip || 'unknown')) throw fail(429, 'Çox sayda cəhd edildi. Bir neçə dəqiqə sonra yenidən yoxlayın.');
});

app.setErrorHandler((err, req, reply) => {
  if (err.statusCode) return reply.code(err.statusCode).send({ error: err.message, ...(err.reason ? { reason: err.reason } : {}) });
  if (err.code === 'ERR_SQLITE_ERROR' || /constraint failed/i.test(err.message || '')) return reply.code(400).send({ error: err.message });
  req.log.error(err); reply.code(500).send({ error: 'server error' });
});


app.get('/health', async () => ({ ok: true, service: 'leyla-api', db: 'sqlite' }));
const WEB_OUT = path.resolve(process.env.WEB_OUT_DIR || new URL('../../web/out', import.meta.url).pathname);
const HAS_NEXT = fs.existsSync(path.join(WEB_OUT, 'index.html'));
const UI = HAS_NEXT ? path.join(WEB_OUT, 'index.html') : new URL('../public/index.html', import.meta.url);
app.get('/', async (req, reply) => reply.type('text/html; charset=utf-8').header('cache-control', 'no-cache').send(fs.readFileSync(UI)));
const MIME_MAP = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8' };
if (HAS_NEXT) {
  app.get('/_next/*', async (req, reply) => {
    const rel = req.url.split('?')[0].replace(/^\/+/, '');
    const full = path.resolve(WEB_OUT, rel);
    if (!full.startsWith(WEB_OUT + path.sep) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return reply.code(404).send('not found');
    return reply.type(MIME_MAP[path.extname(full)] || 'application/octet-stream').header('cache-control', 'public, max-age=31536000, immutable').send(fs.readFileSync(full));
  });
  app.get('/avatars/*', async (req, reply) => {
    const rel = req.url.split('?')[0].replace(/^\/+/, '');
    const full = path.resolve(WEB_OUT, rel);
    if (!full.startsWith(WEB_OUT + path.sep) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return reply.code(404).send('not found');
    return reply.type(MIME_MAP[path.extname(full)] || 'image/svg+xml').header('cache-control', 'public, max-age=86400').send(fs.readFileSync(full));
  });
}
// PWA files (L-012)
const STATIC = { '/manifest.webmanifest': 'application/manifest+json', '/sw.js': 'text/javascript; charset=utf-8', '/icon-192.png': 'image/png', '/icon-512.png': 'image/png', '/icon.svg': 'image/svg+xml' };
for (const [path, type] of Object.entries(STATIC))
  app.get(path, async (req, reply) => reply.type(type).header('cache-control', path === '/sw.js' ? 'no-cache' : 'public, max-age=86400')
    .send(fs.readFileSync(new URL('../public' + path, import.meta.url))));

app.get('/auth/setup-status', async () => {
  return { needs_setup: !(await hasOwner(pool)), skip: SKIP_OPEN };
});

// Skipping the sign-in, for now (ALLOW_SKIP_LOGIN=0 closes it): a new space of one's own, as its owner. It opens nobody else's data.
const GUEST = { az: ['Qonaq', 'Şirkətim'], tr: ['Misafir', 'Şirketim'], en: ['Guest', 'My company'], ru: ['Гость', 'Моя компания'] };
app.post('/auth/skip', async (req) => {
  if (!SKIP_OPEN) throw fail(403, 'Girişsiz davam etmək bağlıdır.');
  const said = String(req.headers['accept-language'] || '').slice(0, 2), lang = GUEST[said] ? said : 'en', [name, company] = GUEST[lang];
  const uid = uuid(), cid = uuid();
  await tx(null, async c => {
    await c.query('insert into profiles(id, full_name, phone, language) values ($1,$2,$3,$4)', [uid, name, `guest-${uid}:`, lang]);
    await c.query('insert into companies(id, name) values ($1,$2)', [cid, company]);
    await c.query("insert into members(company_id, user_id, role) values ($1,$2,'owner')", [cid, uid]);
    await c.query('insert into projects(id, company_id, name, created_by) values ($1,$2,$3,$4)', [uuid(), cid, 'Ümumi', uid]);
  });
  return { token: jwt.sign({ sub: uid }, JWT_SECRET, { expiresIn: '365d' }) };   // a guest has no other way back in
});

app.post('/auth/setup-admin', async (req) => {
  const companyName = String(req.body?.company_name || '').trim();
  const fullName = String(req.body?.full_name || '').trim();
  const phone = cleanPhone(req.body?.phone);
  if (companyName.length < 2) throw fail(400, 'Şirkət adı düzgün deyil');
  if (fullName.length < 2) throw fail(400, 'Ad Soyad düzgün deyil');
  if (!phone) throw fail(400, 'Telefon nömrəsi düzgün deyil');
  const teams = [...new Set((Array.isArray(req.body?.branches) ? req.body.branches : []).map(b => String(b ?? '').trim().slice(0, 60)).filter(Boolean))].slice(0, 20);

  const result = await tx(null, async (c) => {
    if (await hasOwner(c)) {
      throw fail(403, 'Sistem artıq qurulub. İlk admin qeydiyyatı birdəfəlikdir və bağlanıb.');
    }
    const uid = uuid();
    const cid = uuid();
    const user = (await c.query('insert into profiles(id, full_name, phone) values ($1, $2, $3) returning *', [uid, fullName, phone])).rows[0];
    const company = (await c.query('insert into companies(id, name) values ($1, $2) returning *', [cid, companyName])).rows[0];
    await c.query('insert into members(company_id, user_id, role) values ($1, $2, $3)', [cid, uid, 'owner']);
    await c.query('insert into projects(id, company_id, name, created_by) values ($1, $2, $3, $4)', [uuid(), cid, 'Ümumi', uid]);
    for (const name of teams) await c.query('insert into branches(id, company_id, name) values ($1, $2, $3)', [uuid(), cid, name]);
    return { user, company };
  });

  return { token: jwt.sign({ sub: result.user.id }, JWT_SECRET, { expiresIn: '30d' }), ...result };
});

// Starts the whole system over (curl -X POST -H "x-reset-token: …" https://site/auth/reset). The same token works every
// time, and the old database is copied next to the new one first. The token comes from RESET_TOKEN on the server; without it, the one whose
// SHA-256 is written here. A hash of 32 random bytes gives nothing away. Empty the constant to close the address.
const RESET_SHA256 = '23f932acc97118f2c12e3bf65f5164e8d4e4b8632d902786f1f659e3c3773532';
const sha = v => createHash('sha256').update(String(v || '')).digest();
const RESET_TOKEN = String(process.env.RESET_TOKEN || '').trim();
if (RESET_TOKEN && RESET_TOKEN.length < 32) app.log.warn('RESET_TOKEN is shorter than 32 characters, so /auth/reset stays closed');
const resetSha = RESET_TOKEN ? (RESET_TOKEN.length >= 32 ? sha(RESET_TOKEN) : null) : Buffer.from(process.env.RESET_SHA256 ?? RESET_SHA256, 'hex');
app.post('/auth/reset', async (req) => {
  if (resetSha?.length !== 32) throw fail(404, 'not found');
  if (!timingSafeEqual(sha(req.headers['x-reset-token']), resetSha)) throw fail(403, 'wrong reset token');
  const backup = `backup-${nowIso().replace(/[:.]/g, '-')}.sqlite`;
  await pool.reset(path.join(path.dirname(path.resolve(SQLITE_PATH)), backup));
  io.disconnectSockets(true);
  req.log.warn({ backup }, 'the database was reset');
  return { ok: true, backup, next: 'Open the site now and create the admin account.' };
});

const OTP_MS = 5 * 60e3, RESEND_MS = 30e3;
app.post('/auth/request', async (req) => {
  const phone = cleanPhone(req.body?.phone);
  if (!phone) throw fail(400, 'Telefon nömrəsi düzgün deyil');
  if (await hasOwner(pool) && process.env.ALLOW_SELF_SIGNUP !== '1') {
    const ex = await profileByPhone(pool, phone);
    if (!ex) throw fail(403, 'Bu nömrə sistemdə qeydiyyatdan keçməyib. Admin tərəfindən əlavə edilməlisiniz.', 'not_registered');
  }
  // a code that left a moment ago still counts: going back and forth must not send a row of WhatsApp messages
  const last = (await pool.query('select expires_at from otp_codes where phone=$1', [phone])).rows[0];
  const left = last ? new Date(last.expires_at) - Date.now() : 0, wait = left - (OTP_MS - RESEND_MS);
  if (wait > 0) return { sent: true, via_whatsapp: true, expires_in: Math.ceil(left / 1000), resend_in: Math.ceil(wait / 1000) };
  const code = otpCode();
  const codeHash = hashOtp(phone, code);
  await pool.query(`insert into otp_codes(phone,code,expires_at) values ($1,$2,$3)
                    on conflict (phone) do update set code=excluded.code, expires_at=excluded.expires_at, attempts=0`, [phone, codeHash, nowIso(OTP_MS)]);
  let viaWhatsapp = false;
  try {
    viaWhatsapp = await wa.sendText(
      phone,
      `Tasker giriş kodunuz: *${code}*\nBu kod 5 dəqiqə ərzində etibarlıdır. Kodu heç kimlə paylaşmayın.`
    );
  } catch (e) {
    req.log.warn(`WhatsApp OTP send failed for ${phone}: ${e?.message || e}`);
  }
  if (!viaWhatsapp) {
    await pool.query('delete from otp_codes where phone=$1', [phone]);
    throw fail(503, 'WhatsApp bağlantısı aktiv deyil. Admin ayarlarından WhatsApp qoşulmalıdır.');
  }
  return { sent: true, via_whatsapp: true, expires_in: OTP_MS / 1000, resend_in: RESEND_MS / 1000 };
});

app.post('/auth/verify', async (req) => {
  const phone = cleanPhone(req.body?.phone), code = String(req.body?.code || '').trim();
  if (!/^\d{6}$/.test(code)) throw fail(401, 'Kod yanlışdır və ya vaxtı keçib. Yeni kod istəyin.');
  const o = (await pool.query('update otp_codes set attempts=attempts+1 where phone=$1 returning code, expires_at, attempts', [phone])).rows[0];
  if (!o || new Date(o.expires_at) < new Date() || o.attempts > 5 || !verifyOtpHash(phone, code, o.code)) {
    if (o && o.attempts >= 5) await pool.query('delete from otp_codes where phone=$1', [phone]);
    else if (o && new Date(o.expires_at) >= new Date()) throw fail(401, `Kod yanlışdır. Qalan cəhd: ${5 - o.attempts}`);
    throw fail(401, 'Kod yanlışdır və ya vaxtı keçib. Yeni kod istəyin.');
  }
  await pool.query('delete from otp_codes where phone=$1', [phone]);
  const user = await tx(null, async c => {
    const ex = await profileByPhone(c, phone);
    if (ex) return ex;
    if (await hasOwner(c) && process.env.ALLOW_SELF_SIGNUP !== '1') {
      throw fail(403, 'Bu nömrə sistemdə qeydiyyatdan keçməyib. Admin tərəfindən əlavə edilməlisiniz.');
    }
    const name = req.body?.full_name || phone;
    return (await c.query('insert into profiles(id, full_name, phone) values ($1, $2, $3) returning *', [uuid(), name, phone])).rows[0];
  });
  // remember: false is somebody else's computer
  return { token: jwt.sign({ sub: user.id }, JWT_SECRET, { expiresIn: req.body?.remember === false ? '12h' : '30d' }), user };
});

// Signing up from outside: a person asks to join and an owner decides. Nothing is sent to the number until then, so the form
// cannot be used to message strangers; that the number is theirs is proved later by the sign-in code.
app.post('/auth/join', async (req) => {
  const fullName = String(req.body?.full_name || '').trim().slice(0, 80), note = String(req.body?.note || '').trim().slice(0, 300);
  const phone = cleanPhone(req.body?.phone);
  if (fullName.length < 2) throw fail(400, 'Ad Soyad düzgün deyil');
  if (!phone) throw fail(400, 'Telefon nömrəsi düzgün deyil');
  const owners = await tx(null, async c => {
    const owners = (await c.query(`select distinct user_id from members where ${REAL_OWNER}`)).rows.map(o => o.user_id);
    if (!owners.length) throw fail(403, 'Sistem hələ qurulmayıb');
    const ex = await profileByPhone(c, phone);
    if (ex && (await c.query('select 1 from members where user_id=$1 limit 1', [ex.id])).rowCount) throw fail(409, 'Bu nömrə artıq qeydiyyatdadır. Daxil olun.', 'registered');
    if (Number((await c.query('select count(*) as n from join_requests')).rows[0].n) >= 200) throw fail(429, 'Hazırda çox sayda müraciət var. Sonra yenidən yoxlayın.');
    // a second request for the same number changes nothing: anybody could type it
    const made = (await c.query('insert into join_requests(id,phone,full_name,note,lang) values ($1,$2,$3,$4,$5) on conflict (phone) do nothing', [uuid(), phone, fullName, note || null, chatLang(String(req.headers['accept-language'] || '').slice(0, 2))])).rowCount;
    return made ? owners : [];
  });
  for (const uid of owners) {
    emitToUser(uid, 'join', { full_name: fullName });
    pushToUser(pool, uid, { title: '👋 Qoşulma müraciəti', body: fullName, tag: 'join', url: '/' }, req.log).catch(() => {});
  }
  return { sent: true };
});

app.addHook('preHandler', async (req) => {
  const path = routePath(req);
  if (path === '/' || path.startsWith('/_next/') || path.startsWith('/avatars/') || path.startsWith('/health') || path.startsWith('/auth/') || path === '/push/key' || path === '/ring' || path === '/phpmyadmin' || path.startsWith('/phpmyadmin/') || STATIC[path]) return;
  const h = req.headers.authorization || '';
  try { req.uid = jwt.verify(h.replace(/^Bearer /, ''), JWT_SECRET, { algorithms: ['HS256'] }).sub; } catch { throw fail(401, 'unauthorized'); }
});

const ADMINER_URL = (process.env.ADMINER_URL || '').replace(/\/+$/, '');
const ADMINER_UI = new URL('../public/adminer.html', import.meta.url);

app.all('/phpmyadmin', async (req, reply) => {
  if (!ADMINER_URL) return reply.type('text/html; charset=utf-8').send(fs.readFileSync(ADMINER_UI));
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '?sqlite=&username=&db=' + encodeURIComponent(SQLITE_PATH);
  const target = ADMINER_URL + '/' + qs;
  const headers = { ...req.headers }; delete headers.host;
  const init = { method: req.method, headers, redirect: 'manual', signal: AbortSignal.timeout(4000) };
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.body != null) init.body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  try {
    const up = await fetch(target, init);
    reply.code(up.status);
    for (const [k, v] of up.headers) if (!['transfer-encoding', 'content-encoding', 'content-length'].includes(k.toLowerCase())) reply.header(k, v);
    return reply.send(Buffer.from(await up.arrayBuffer()));
  } catch (e) {
    req.log.warn({ err: e.message }, 'AdminerEvo unreachable');
    if (req.method === 'GET' && !req.url.includes('?')) return reply.type('text/html; charset=utf-8').send(fs.readFileSync(ADMINER_UI));
    return reply.code(502).send({ error: 'AdminerEvo hazır deyil (port 8080)' });
  }
});
app.post('/phpmyadmin/api/query', async (req) => {
  if (ADMINER_URL) throw fail(404, 'use adminer');
  const sql = String(req.body?.sql || '').trim();
  if (!sql) throw fail(400, 'SQL boş');
  const t0 = Date.now();
  const r = await pool.query(sql, Array.isArray(req.body?.params) ? req.body.params : []);
  return { rows: r.rows, rowCount: r.rowCount, ms: Date.now() - t0 };
});
app.get('/phpmyadmin/api/meta', async () => {
  if (ADMINER_URL) throw fail(404, 'use adminer');
  const ver = (await pool.query('select sqlite_version() as v')).rows[0]?.v || '';
  const tables = (await pool.query("select name, sql from sqlite_master where type='table' and name not like 'sqlite_%' order by name")).rows;
  const out = [];
  for (const t of tables) {
    const count = (await pool.query(`select count(*) as c from "${t.name.replace(/"/g, '""')}"`)).rows[0]?.c || 0;
    const cols = (await pool.query(`pragma table_info("${t.name.replace(/"/g, '""')}")`)).rows;
    out.push({ name: t.name, count, cols, sql: t.sql });
  }
  const size = fs.existsSync(SQLITE_PATH) ? fs.statSync(SQLITE_PATH).size : 0;
  return { path: SQLITE_PATH, size, version: ver, tables: out };
});
app.get('/phpmyadmin/api/download', async (req, reply) => {
  if (ADMINER_URL) throw fail(404, 'use adminer');
  if (!fs.existsSync(SQLITE_PATH)) throw fail(404, 'db not found');
  return reply.type('application/x-sqlite3').header('content-disposition', 'attachment; filename="tasker.sqlite"').send(fs.readFileSync(SQLITE_PATH));
});

const memberOf = async (c, uid, company) => (await c.query('select role from members where company_id=$1 and user_id=$2', [company, uid])).rows[0];
// Employees see tasks they created, are/were assigned to, or that someone in their branch is working on (L-006)
const VISIBLE = `(m.role <> 'employee' or t.created_by=$1
        or exists (select 1 from task_assignees a where a.task_id=t.id and a.user_id=$1)
        or (m.branch_id is not null and exists (select 1 from task_assignees a join members am on am.user_id=a.user_id and am.company_id=t.company_id
                                                where a.task_id=t.id and a.state='active' and am.branch_id=m.branch_id)))`;
async function taskCompany(c, uid, taskId) {
  const t = (await c.query(`select t.company_id from tasks t join members m on m.company_id=t.company_id and m.user_id=$1
                             where t.id=$2 and ${VISIBLE}`, [uid, taskId])).rows[0];
  if (!t) throw fail(404, 'task not found');
  return t.company_id;
}
async function assertBranch(c, company, branch) {
  if (branch && !(await c.query('select 1 from branches where id=$1 and company_id=$2', [branch, company])).rowCount) throw fail(400, 'branch is not in this company');
}
async function assertUserInCompany(c, company, user) {
  if (!(await memberOf(c, user, company))) throw fail(400, 'user is not a member of this company');
}

app.get('/me', async req => tx(req.uid, async c => ({
  guest: Boolean(await guestOf(c, req.uid)),
  user: (await c.query('select * from profiles where id=$1', [req.uid])).rows[0],
  companies: (await c.query('select c.id, c.name, m.role, m.branch_id from members m join companies c on c.id=m.company_id where m.user_id=$1', [req.uid])).rows,
})));

app.patch('/me', async req => tx(req.uid, async c =>
  (await c.query(`update profiles set full_name=coalesce($2,full_name), language=coalesce($3,language), timezone=coalesce($4,timezone), energy_limit=case when $5=1 then $6 else energy_limit end, tour_seen=case when $7=1 then 1 else tour_seen end where id=$1 returning *`,
    [req.uid, req.body?.full_name, req.body?.language, req.body?.timezone, Object.hasOwn(req.body || {}, 'energy_limit') ? 1 : 0, +req.body?.energy_limit >= 1 ? Math.min(Math.round(+req.body.energy_limit), 200) : null, req.body?.tour_seen === true ? 1 : 0])).rows[0]));

app.post('/companies', async req => tx(req.uid, async c => {
  if (await hasOwner(c)) {
    const isOwner = (await c.query("select 1 from members where user_id=$1 and role='owner' limit 1", [req.uid])).rows[0];
    if (!isOwner) throw fail(403, 'Yalnız şirkət sahibi yeni şirkət yarada bilər');
  }
  const name = String(req.body?.name || '').trim();
  if (name.length < 2) throw fail(400, 'Şirkət adı düzgün deyil');
  const co = (await c.query('insert into companies(id,name) values ($1,$2) returning *', [uuid(), name])).rows[0];
  await c.query("insert into members(company_id,user_id,role) values ($1,$2,'owner')", [co.id, req.uid]);
  return co;
}));
app.patch('/companies/:id', async req => tx(req.uid, async c => {
  const m = await memberOf(c, req.uid, req.params.id);
  if (!m || m.role !== 'owner') throw fail(403, 'only owner can rename company');
  const name = String(req.body?.name || '').trim();
  if (name.length < 2) throw fail(400, 'Şirkət adı düzgün deyil');
  return (await c.query('update companies set name=$2 where id=$1 returning *', [req.params.id, name])).rows[0];
}));

app.post('/companies/:id/branches', async (req) => tx(req.uid, async c => {
  const m = await memberOf(c, req.uid, req.params.id);
  if (!m || m.role === 'employee') throw fail(403, 'owner or manager only');
  const name = String(req.body?.name || '').trim();
  if (!name) throw fail(400, 'branch name required');
  return (await c.query('insert into branches(id,company_id,name) values ($1,$2,$3) returning *', [uuid(), req.params.id, name])).rows[0];
}));
app.get('/companies/:id/branches', async req => tx(req.uid, async c => {
  if (!(await memberOf(c, req.uid, req.params.id))) throw fail(404, 'not found');
  return (await c.query('select * from branches where company_id=$1 order by name', [req.params.id])).rows;
}));

app.post('/companies/:id/members', async req => tx(req.uid, async c => {
  const m = await memberOf(c, req.uid, req.params.id);
  if (!m || m.role === 'employee') throw fail(403, 'owner or manager only');
  const { phone, full_name, role = 'employee', branch_id = null } = req.body || {};
  if (!['employee', 'manager', 'owner'].includes(role)) throw fail(400, 'bad role');
  if (role !== 'employee' && m.role !== 'owner') throw fail(403, 'only the owner can add managers or owners');
  await assertBranch(c, req.params.id, branch_id);
  const number = cleanPhone(phone), ph = (await guestOf(c, req.uid)) + number;
  if (!number) throw fail(400, 'Telefon nömrəsi düzgün deyil');
  let p = await profileByPhone(c, ph);
  if (!p) p = (await c.query('insert into profiles(id,full_name,phone,language) select $1,$2,$3,language from profiles where id=$4 returning *', [uuid(), String(full_name || '').trim().slice(0, 80) || number, ph, req.uid])).rows[0];
  const cur = await memberOf(c, p.id, req.params.id);
  if (cur && cur.role !== 'employee' && m.role !== 'owner') throw fail(403, 'only the owner can change a manager or owner');
  if (cur?.role === 'owner' && role !== 'owner' && p.id === req.uid) throw fail(400, 'owner cannot demote themselves');
  await c.query(`insert into members(company_id,user_id,branch_id,role) values ($1,$2,$3,$4)
                 on conflict (company_id,user_id) do update set branch_id=excluded.branch_id, role=excluded.role`, [req.params.id, p.id, branch_id, role]);
  return p;
}));
app.get('/companies/:id/members', async req => tx(req.uid, async c => {
  if (!(await memberOf(c, req.uid, req.params.id))) throw fail(404, 'not found');
  return (await c.query(`select p.id, p.full_name, p.phone, m.role, m.branch_id from members m join profiles p on p.id=m.user_id where m.company_id=$1 order by p.full_name`, [req.params.id])).rows;
}));
app.delete('/companies/:id/members/:userId', async req => tx(req.uid, async c => {
  const m = await memberOf(c, req.uid, req.params.id);
  if (!m || m.role !== 'owner') throw fail(403, 'only owner can remove members');
  if (req.params.userId === req.uid) throw fail(400, 'owner cannot remove themselves');
  await c.query('delete from members where company_id=$1 and user_id=$2', [req.params.id, req.params.userId]);
  await c.query('delete from reminders where user_id=$1 and sent_at is null and task_id in (select id from tasks where company_id=$2)', [req.params.userId, req.params.id]);
  for (const p of (await c.query('select id from programs where company_id=$1', [req.params.id])).rows) {
    await c.query('delete from program_members where program_id=$1 and user_id=$2', [p.id, req.params.userId]);
    await c.query('delete from reminders where series=$1 and sent_at is null', [programSeries(p.id, req.params.userId)]);
  }
  return { ok: true };
}));
// People who asked to join. The form does not know the companies, so every owner sees the requests and takes the person into their own company.
const ownerOnly = async (c, req) => {
  if ((await memberOf(c, req.uid, req.params.id))?.role !== 'owner') throw fail(403, 'Müraciətlərə yalnız şirkət sahibi baxa bilər');
  return !(await guestOf(c, req.uid));   // the requests are for the real owners
};
const WELCOME = {
  az: n => `Tasker: “${n}” komandasına qoşulma müraciətiniz qəbul olundu. Bu nömrə ilə daxil ola bilərsiniz.`,
  tr: n => `Tasker: “${n}” ekibine katılma başvurunuz onaylandı. Bu numarayla giriş yapabilirsiniz.`,
  en: n => `Tasker: your request to join “${n}” was approved. You can sign in with this number.`,
  ru: n => `Tasker: ваша заявка на вступление в «${n}» одобрена. Вы можете войти с этим номером.`,
};
app.get('/companies/:id/join-requests', async req => tx(req.uid, async c => {
  if (!(await ownerOnly(c, req))) return [];
  return (await c.query('select id, full_name, phone, note, created_at from join_requests order by created_at', [])).rows;
}));
app.post('/companies/:id/join-requests/:requestId', async req => {
  const { role = 'employee', branch_id = null, approve } = req.body || {};
  if (typeof approve !== 'boolean') throw fail(400, 'approve must be true or false');
  const done = await tx(req.uid, async c => {
    if (!(await ownerOnly(c, req))) throw fail(404, 'Bu müraciətə artıq baxılıb');
    const j = (await c.query('delete from join_requests where id=$1 returning *', [req.params.requestId])).rows[0];
    if (!j) throw fail(404, 'Bu müraciətə artıq baxılıb');
    if (!approve) return null;
    if (!['employee', 'manager'].includes(role)) throw fail(400, 'bad role');
    await assertBranch(c, req.params.id, branch_id);
    let p = await profileByPhone(c, j.phone);
    if (!p) p = (await c.query('insert into profiles(id,full_name,phone,language) values ($1,$2,$3,$4) returning *', [uuid(), j.full_name, j.phone, j.lang])).rows[0];
    // they may have been added by hand in the meantime; then their role stays
    await c.query('insert into members(company_id,user_id,branch_id,role) values ($1,$2,$3,$4) on conflict (company_id,user_id) do nothing', [req.params.id, p.id, branch_id, role]);
    return { lang: j.lang, company: (await c.query('select name from companies where id=$1', [req.params.id])).rows[0].name,
      member: (await c.query('select p.id, p.full_name, p.phone, m.role, m.branch_id from members m join profiles p on p.id=m.user_id where m.company_id=$1 and m.user_id=$2', [req.params.id, p.id])).rows[0] };
  });
  if (!done) return { ok: true };
  const told = await wa.sendText(done.member.phone, (WELCOME[done.lang] || WELCOME.az)(done.company)).catch(e => { req.log.warn(`WhatsApp welcome failed: ${e?.message || e}`); return false; });
  return { ok: true, member: done.member, told: Boolean(told) };
});
// A personal one-time sign-in link, so a new person needs no code. Whoever holds it becomes that person, so: an owner may make
// one for anybody in the company, a manager only for employees, and never for someone who also belongs to another owner's company.
// Owners and managers may also make one for themselves (to open their own account on another device); that one lives an hour.
const mayInvite = async (c, by, company, target) => {
  const me = await memberOf(c, by, company);
  if (by === target) return Boolean(me) && me.role !== 'employee';
  const them = await memberOf(c, target, company);
  if (!me || !them || !(me.role === 'owner' || (me.role === 'manager' && them.role === 'employee'))) return false;
  return !(await c.query(`select 1 from members m where m.user_id=$1 and m.company_id<>$2
    and not exists (select 1 from members o where o.company_id=m.company_id and o.user_id=$3 and o.role='owner')`, [target, company, by])).rowCount;
};
const linkHash = t => createHash('sha256').update(String(t || '')).digest('hex');
app.post('/companies/:id/members/:userId/invite', async req => tx(req.uid, async c => {
  const { id, userId } = req.params;
  if (!(await mayInvite(c, req.uid, id, userId))) throw fail(403, 'Bu adam üçün giriş linki yarada bilməzsiniz');
  const token = randomBytes(32).toString('base64url'), expires_at = nowIso(userId === req.uid ? 3600e3 : 7 * 864e5);
  await c.query(`insert into login_links(user_id,company_id,created_by,hash,expires_at) values ($1,$2,$3,$4,$5)
    on conflict (user_id) do update set company_id=excluded.company_id, created_by=excluded.created_by, hash=excluded.hash, expires_at=excluded.expires_at`, [userId, id, req.uid, linkHash(token), expires_at]);
  return { token, expires_at };
}));
// { token } shows whose link it is; { token, enter: true } signs in and uses the link up
app.post('/auth/invite', async req => tx(null, async c => {
  const l = (await c.query('select * from login_links where hash=$1', [linkHash(req.body?.token)])).rows[0];
  // checked again now: the person may have been removed or promoted since the link was made
  if (!l || new Date(l.expires_at) < new Date() || !(await mayInvite(c, l.created_by, l.company_id, l.user_id))) throw fail(403, 'Bu link artıq işləmir. Admindən yeni link istəyin.');
  const user = (await c.query('select * from profiles where id=$1', [l.user_id])).rows[0];
  if (req.body?.enter !== true) return { full_name: user.full_name, company: (await c.query('select name from companies where id=$1', [l.company_id])).rows[0]?.name };
  await c.query('delete from login_links where user_id=$1', [l.user_id]);
  return { token: jwt.sign({ sub: user.id }, JWT_SECRET, { expiresIn: '30d' }), user };
}));
app.post('/companies/:id/members/:userId/notify-test', async req => tx(req.uid, async c => {
  const m = await memberOf(c, req.uid, req.params.id);
  if (!m || m.role !== 'owner') throw fail(403, 'only owner can send test notifications');
  const target = (await c.query('select p.id, p.full_name, p.phone from members mb join profiles p on p.id=mb.user_id where mb.company_id=$1 and mb.user_id=$2', [req.params.id, req.params.userId])).rows[0];
  if (!target) throw fail(404, 'member not found');
  const title = String(req.body?.title || `Tasker Test · ${target.full_name}`).slice(0, 140);
  const subtitle = String(req.body?.subtitle || `Admin tərəfindən test bildirişi · ${target.full_name}`).slice(0, 240);
  emitToUser(target.id, 'alarm', {
    id: 'test-' + Date.now(),
    title,
    subtitle,
    due_at: nowIso(),
    phase: 'start',
  });
  const devices = await pushToUser(pool, target.id, { title, body: subtitle, tag: 'test', url: '/' }, req.log);
  const whatsapp_sent = Boolean(await wa.sendText(target.phone, `${title}\n${subtitle}`).catch(() => false));
  return { ok: true, user: target, whatsapp_sent, devices };
}));

// Tell people about the tasks they were given: chat, live screen, push and WhatsApp. Routes only note them here;
// the message leaves after the request succeeded, one per person, so a failed save never announces a task.
const noteAssigned = (req, task, userIds, plan = {}) => {
  for (const u of new Set(userIds || [])) if (u !== req.uid) (req.assigned ||= []).push({ u, task: { ...plan, ...task, reminders: remindersOf(plan) } });
};
app.addHook('onResponse', async (req, reply) => {
  if (!req.assigned?.length || reply.statusCode >= 300) return;
  try {
    const lang = chatLang(String(req.body?.lang || req.headers['accept-language'] || '').slice(0, 2)), T = chatText(lang);
    const by = (await pool.query('select full_name from profiles where id=$1', [req.uid])).rows[0]?.full_name || '';
    for (const uid of new Set(req.assigned.map(x => x.u))) {
      const mine = req.assigned.filter(x => x.u === uid).map(x => x.task), first = new Map();
      for (const t of mine) { const f = first.get(t.title); if (f) f.n++; else first.set(t.title, { t, n: 1 }); }   // a repeated task is one line
      const title = `📋 ${T.assigned(by)}`;
      const text = [...first.values()].slice(0, 10).map(({ t, n }) => `“${t.title}”${n > 1 ? ` ×${n}` : ''}\n${whenLine(t, lang)}${t.description ? `\n${String(t.description).slice(0, 300)}` : ''}`).join('\n\n');
      await tx(null, c => say(c, mine[0].company_id, uid, `${title}\n${text}`, { kind: 'system' }));
      emitToUser(uid, 'assigned', { title, body: text });
      pushToUser(pool, uid, { title, body: text, tag: 't' + mine[0].id, url: '/' }, req.log).catch(() => {});
      const phone = (await pool.query('select phone from profiles where id=$1', [uid])).rows[0]?.phone;
      if (phone) wa.sendText(phone, `${title}\n${text}`).catch(e => req.log.warn(`WhatsApp assignment message failed: ${e?.message || e}`));
    }
  } catch (e) { req.log.error(e, 'assignment notice'); }
});

// The same way back: whoever gave a task hears that it is finished, with the proof if there is one.
function noteDone(req, id, uid, proof = null) {
  const known = (req.finished ||= []).find(x => x.id === id);
  if (known) known.proof ||= proof; else req.finished.push({ id, uid, proof });
}
app.addHook('onResponse', async (req, reply) => {
  if (!req.finished?.length || reply.statusCode >= 300) return;
  try {
    const uid = req.finished[0].uid, by = (await pool.query('select full_name from profiles where id=$1', [uid])).rows[0]?.full_name || '', to = new Map();
    for (const x of req.finished) {
      const t = (await pool.query('select id, title, company_id, created_by from tasks where id=$1', [x.id])).rows[0];
      const gave = (await pool.query("select assigned_by from task_assignees where task_id=$1 and user_id=$2 and state='active'", [x.id, uid])).rows.map(r => r.assigned_by);
      for (const u of new Set([t.created_by, ...gave])) if (u && u !== uid) to.set(u, [...(to.get(u) || []), { ...t, proof: x.proof }]);
    }
    for (const [u, tasks] of to) {
      const p = (await pool.query('select p.phone, p.language from profiles p join members m on m.user_id=p.id and m.company_id=$2 where p.id=$1', [u, tasks[0].company_id])).rows[0];
      if (!p) continue;   // no longer in the company
      const T = chatText(chatLang(p.language)), title = `✅ ${T.finished(by)}`;
      const text = tasks.slice(0, 10).map(t => [`“${t.title}”`, t.proof?.note ? `💬 ${t.proof.note}` : '', t.proof?.photo ? `📷 ${T.photo}` : ''].filter(Boolean).join('\n')).join('\n\n') + (tasks.length > 10 ? `\n+${tasks.length - 10}` : '');
      await tx(null, c => say(c, tasks[0].company_id, u, `${title}\n${text}`, { kind: 'system' }));
      emitToUser(u, 'assigned', { title, body: text });
      pushToUser(pool, u, { title, body: text, tag: 'done-' + tasks[0].id, url: '/' }, req.log).catch(() => {});
      if (p.phone) wa.sendText(p.phone, `${title}\n${text}`).catch(e => req.log.warn(`WhatsApp completion message failed: ${e?.message || e}`));
    }
  } catch (e) { req.log.error(e, 'completion notice'); }
});
// finish a task and hand in the proof; for a task that is already done the proof is added to it
app.post('/tasks/:id/complete', { bodyLimit: 10 * 1024 * 1024 }, async req => {
  const image = cleanImage(req.body?.image), note = String(req.body?.note || '').trim().slice(0, 1000) || null, id = req.params.id;
  return tx(req.uid, async c => {
    const co = await taskCompany(c, req.uid, id), role = (await memberOf(c, req.uid, co)).role;
    if (!(await canChange(c, req.uid, id, role))) throw fail(403, 'Bu tapşırığı dəyişməyə icazəniz yoxdur');
    const t = (await c.query('select status from tasks where id=$1', [id])).rows[0];
    if (t.status === 'cancelled') throw fail(400, 'Silinmiş tapşırıq tamamlana bilməz');
    if (note || image) {
      if ((await c.query('select count(*) as n from task_proofs where task_id=$1', [id])).rows[0].n >= 20) throw fail(400, 'Bir tapşırığa ən çox 20 sübut əlavə etmək olar');
      await c.query('insert into task_proofs(id,task_id,user_id,note,mime,data) values ($1,$2,$3,$4,$5,$6)', [uuid(), id, req.uid, note, image?.mime, image?.bytes]);
      noteDone(req, id, req.uid, { note, photo: Boolean(image) });
    }
    if (t.status !== 'done') await changeTask(c, req, id, { status: 'done' }, { co, role, uid: req.uid });
    return { ok: true, status: 'done', proofs: await proofsOf(c, id) };
  });
});
const proofsOf = async (c, id) => (await c.query('select x.id, x.user_id, p.full_name, x.note, x.mime is not null as photo, x.created_at from task_proofs x join profiles p on p.id=x.user_id where x.task_id=$1 order by x.created_at', [id])).rows;
app.get('/tasks/:id/proofs/:proof', async req => tx(req.uid, async c => {
  await taskCompany(c, req.uid, req.params.id);
  const r = (await c.query('select mime, data from task_proofs where id=$1 and task_id=$2 and mime is not null', [req.params.proof, req.params.id])).rows[0];
  if (!r) throw fail(404, 'not found');
  return { mime: r.mime, data: Buffer.from(r.data).toString('base64') };
}));

app.post('/projects', async req => tx(req.uid, async c => {
  const { company_id, name, description, branch_id } = req.body || {};
  if (!(await memberOf(c, req.uid, company_id))) throw fail(403, 'not a member');
  await assertBranch(c, company_id, branch_id);
  return (await c.query('insert into projects(id,company_id,branch_id,name,description,created_by) values ($1,$2,$3,$4,$5,$6) returning *', [uuid(), company_id, branch_id || null, name, description || null, req.uid])).rows[0];
}));
app.get('/projects', async req => tx(req.uid, async c =>
  (await c.query(`select p.* from projects p join members m on m.company_id=p.company_id and m.user_id=$1
                  where ($2 is null or p.company_id=$2) order by p.created_at desc`, [req.uid, req.query.company_id || null])).rows));

app.post('/tasks', async req => tx(req.uid, async c => {
  const b = req.body || {};
  const pr = (await c.query('select company_id from projects where id=$1', [b.project_id])).rows[0];
  if (!pr || !(await memberOf(c, req.uid, pr.company_id))) throw fail(404, 'project not found');
  if (b.parent_task_id) {
    const par = (await c.query('select project_id from tasks where id=$1', [b.parent_task_id])).rows[0];
    if (!par || par.project_id !== b.project_id) throw fail(400, 'parent task must be in the same project');
  }
  if (!b.title || !String(b.title).trim()) throw fail(400, 'title required');
  const title = String(b.title).trim();
  const assigneeIds = Array.isArray(b.assignees) ? b.assignees : (Array.isArray(b.assignee_ids) ? b.assignee_ids : []);
  const validAssignees = [];
  for (const u of [...new Set(assigneeIds)]) {
    await assertUserInCompany(c, pr.company_id, u);
    validAssignees.push(u);
  }
  const rule = b.parent_task_id || !b.due_at ? null : cleanRule(b.repeat);
  const x = {
    uid: req.uid, company_id: pr.company_id, project_id: b.project_id, title, description: b.description || null, due_at: b.due_at || null, duration_min: cleanDuration(b.duration_min),
    status: ['todo', 'in_progress', 'review', 'done'].includes(b.status) ? b.status : 'todo', priority: ['low', 'normal', 'high', 'urgent'].includes(b.priority) ? b.priority : 'normal',
    icon: cleanIcon(b.icon) || (b.parent_task_id ? null : taskIcon(title)), color: cleanColor(b.color), energy: cleanEnergy(b.energy), all_day: Boolean(b.all_day && b.due_at),
    assignees: validAssignees, subtasks: cleanSubtasks(b.subtasks), alarms: b.all_day ? [] : cleanAlarms(b.alarms),
  };
  if (x.due_at && isNaN(new Date(x.due_at))) throw fail(400, 'bad due_at');
  if (rule) {
    const made = await createSeries(c, x, rule);
    if (!made.length) throw fail(400, 'Bu təkrar qaydası heç bir günə düşmür');
    for (const t of made) noteAssigned(req, t, validAssignees);
    return { ...made[0], created_count: made.length };
  }
  if (b.parent_task_id && ['future', 'all'].includes(b.scope)) {   // a step for every occurrence of a repeating task
    const rows = await scoped(c, b.parent_task_id, b.scope, tpl => ({ ...tpl, subtasks: cleanSubtasks([...(tpl.subtasks || []), title]) }));
    let mine = null;
    for (const p of rows) { const t = await insertTask(c, { ...x, parent_task_id: p.id, due_at: p.due_at, all_day: p.all_day }); if (p.id === b.parent_task_id) mine = t; }
    return mine;
  }
  const t = await insertTask(c, { ...x, parent_task_id: b.parent_task_id || null });
  if (!b.parent_task_id) noteAssigned(req, t, validAssignees);
  return t;
}));

// the same tasks once more: { ids, days?: ['YYYY-MM-DD'] }. Without days one copy at the same time
app.post('/tasks/copy', async req => tx(req.uid, async c => {
  const ids = [...new Set(Array.isArray(req.body?.ids) ? req.body.ids : [])], days = [...new Set(Array.isArray(req.body?.days) ? req.body.days : [])];
  if (!ids.length) throw fail(400, 'ids required');
  const made = await copyTasks(c, ids, days, req.uid, id => taskCompany(c, req.uid, id));
  for (const t of made) noteAssigned(req, t, (await c.query("select user_id from task_assignees where task_id=$1 and state='active'", [t.id])).rows.map(r => r.user_id));
  return { tasks: made };
}));

// push several tasks by the same number of minutes ("something came up, everything half an hour later")
app.post('/tasks/shift', async req => tx(req.uid, async c => {
  const by = Math.round(+req.body?.minutes), ids = [...new Set(Array.isArray(req.body?.ids) ? req.body.ids : [])].slice(0, 200);
  if (!by || Math.abs(by) > 525600 || !ids.length) throw fail(400, 'ids and minutes required');
  let n = 0;
  for (const id of ids) {
    const co = await taskCompany(c, req.uid, id), role = (await memberOf(c, req.uid, co)).role;
    if (!(await canChange(c, req.uid, id, role))) throw fail(403, 'Bu tapşırığı dəyişməyə icazəniz yoxdur');
    const t = (await c.query('select * from tasks where id=$1', [id])).rows[0];
    if (!t.due_at || t.all_day || ['done', 'cancelled'].includes(t.status)) continue;
    n += await changeTask(c, req, id, { due_at: new Date(+new Date(t.due_at) + by * 60e3).toISOString(), postpone: true }, { co, role, uid: req.uid });
  }
  return { moved: n };
}));

app.get('/tasks', async req => tx(req.uid, async c => {
  const { project_id = null, mine = null, parent = null } = req.query;
  return (await c.query(`
    select t.*, k.no, sr.rule, coalesce((select json_group_array(json_object('user_id',a.user_id,'name',p.full_name))
                          from task_assignees a join profiles p on p.id=a.user_id where a.task_id=t.id and a.state='active'),'[]') as assignees,
           (select count(*) from tasks s where s.parent_task_id=t.id and s.status <> 'cancelled') as sub_total,
           (select count(*) from tasks s where s.parent_task_id=t.id and s.status = 'done') as sub_done,
           (select count(*) from task_events e where e.task_id=t.id and e.type='comment') as comment_count,
           (select count(*) from task_proofs e where e.task_id=t.id) as proof_count
      from tasks t join members m on m.company_id=t.company_id and m.user_id=$1
      left join (select id, row_number() over (partition by company_id order by created_at, id) as no from tasks where parent_task_id is null) k on k.id=t.id
      left join task_series sr on sr.id=t.series_id and sr.ended=0
     where ${VISIBLE}
       and ($2 is null or t.project_id=$2)
       and ($3 is null or exists (select 1 from task_assignees a where a.task_id=t.id and a.user_id=$1 and a.state='active'))
       and (($4 is null and t.parent_task_id is null) or t.parent_task_id=$4)
     order by (t.due_at is null), t.due_at, t.created_at desc`, [req.uid, project_id, mine, parent])).rows;
}));

app.get('/tasks/:id', async req => tx(req.uid, async c => {
  await taskCompany(c, req.uid, req.params.id);
  const t = (await c.query('select t.*, sr.rule from tasks t left join task_series sr on sr.id=t.series_id and sr.ended=0 where t.id=$1', [req.params.id])).rows[0];
  t.assignees = (await c.query(`select a.user_id, p.full_name, a.state, a.handed_off_to, a.created_at, a.ended_at from task_assignees a join profiles p on p.id=a.user_id where a.task_id=$1 order by a.created_at`, [t.id])).rows;
  t.proofs = await proofsOf(c, t.id);
  t.subtasks = (await c.query('select id,title,status,due_at from tasks where parent_task_id=$1 order by created_at', [t.id])).rows;
  return t;
}));

// body: the fields that change, plus for a repeating task scope: 'one' (default) | 'future' | 'all'; repeat: a rule, or null to stop repeating from here on
app.patch('/tasks/:id', async req => tx(req.uid, async c => {
  const co = await taskCompany(c, req.uid, req.params.id), b = req.body || {}, set = {};
  const role = (await memberOf(c, req.uid, co)).role, id = req.params.id;
  for (const k of ['title', 'description', 'status', 'priority', 'duration_min', 'due_at', 'color', 'icon', 'energy', 'all_day']) if (Object.hasOwn(b, k) && b[k] !== undefined) set[k] = b[k];
  if (typeof set.title === 'string') set.title = set.title.trim();
  if (set.due_at && isNaN(new Date(set.due_at))) throw fail(400, 'bad due_at');
  if (set.status && !['todo', 'in_progress', 'review', 'done', 'cancelled'].includes(set.status)) throw fail(400, 'bad status');
  if (set.priority && !['low', 'normal', 'high', 'urgent'].includes(set.priority)) throw fail(400, 'bad priority');
  if (Object.keys(set).length) await changeTask(c, req, id, set, { co, role, uid: req.uid }, b.scope);
  if (Object.hasOwn(b, 'repeat')) {
    const rule = b.repeat === null ? null : cleanRule(b.repeat);
    if (b.repeat && !rule) throw fail(400, 'Təkrar qaydası düzgün deyil');
    await setRule(c, id, req.uid, rule);
  }
  return (await c.query('select t.*, sr.rule from tasks t left join task_series sr on sr.id=t.series_id and sr.ended=0 where t.id=$1', [id])).rows[0];
}));

// a task that moves takes its reminders along ("30 minutes before" stays 30 minutes before);
// a repeating one ("every morning at 9") keeps its hour and moves by whole days
async function moveReminders(c, taskId, from, to) {
  const delta = from && to ? new Date(to) - new Date(from) : 0;
  if (!delta) return;
  const rows = (await c.query(`select id, remind_at, (select count(distinct s.remind_at) from reminders s where s.series=r.series) as times,
    (select (julianday(max(s.remind_at)) - julianday(min(s.remind_at))) / max(count(distinct s.remind_at) - 1, 1) from reminders s where s.series=r.series) as gap_days
    from reminders r where task_id=$1 and sent_at is null`, [taskId])).rows;
  for (const r of rows) await c.query('update reminders set remind_at=$2 where id=$1', [r.id, new Date(new Date(r.remind_at).getTime() + (r.times > 1 && r.gap_days > 0.99 ? Math.trunc(delta / 864e5) * 864e5 : delta)).toISOString()]);
}
// One place that saves reminders, with a task or on their own. list: cleanReminders(); users: who gets those without their own user_ids.
// Times already past are left out. Returns the reminders that were saved.
async function saveReminders(c, { list, users, co, taskId = null, note, uid, personal = false }) {
  const cutoff = Date.now() - 60e3, saved = [];
  let rows = 0;
  // one that says nothing about its sound rings like the others of its task
  const like = taskId ? (await c.query('select sound, nag from reminders where task_id=$1 order by created_at desc limit 1', [taskId])).rows[0] : null;
  for (const r of list) {
    const times = repeatTimes(r.remind_at, r.repeat).filter(at => at.getTime() > cutoff);
    if (!times.length) continue;
    const people = [...new Set(r.user_ids || users)], series = uuid();
    if ((rows += times.length * people.length) > 2000) throw fail(400, 'Xatırlatma sayı çoxdur. Təkrarı və ya adam sayını azaldın.');
    for (const u of people) {
      await assertUserInCompany(c, co, u);
      for (const at of times)
        await c.query('insert into reminders(id,task_id,user_id,created_by,note,remind_at,series,personal,sound,nag) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [uuid(), taskId, u, uid, note || null, at.toISOString(), series, personal || r.user_ids ? 1 : 0, r.sound ?? like?.sound ?? null, (r.nag ?? like?.nag) ? 1 : 0]);
    }
    if (r.repeat?.days) { saved.push({ ...r, series }); continue; }   // a run on several days stays as it was set, its hours that are past included
    saved.push({ ...r, remind_at: times[0].toISOString(), repeat: r.repeat && times.length > 1 ? { ...r.repeat, count: times.length } : null, series });
  }
  if (taskId && saved.length) await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'reminder_set',$3)", [taskId, uid, { remind_at: saved[0].remind_at, repeat: saved[0].repeat, count: saved.length }]);
  return saved;
}
const PAST = 'Xatırlatma vaxtı artıq keçib. Yeni vaxt seçin.';

// someone who joins a task gets the reminders still ahead; someone who leaves it gets no more (its creator keeps them)
async function joinTask(c, req, taskId, uid) {
  const t = (await c.query('select * from tasks where id=$1', [taskId])).rows[0];
  const ahead = (await c.query('select note, remind_at, max(sound) as sound, max(nag) as nag, max(series) as series, max(user_id=$2) as has from reminders where task_id=$1 and sent_at is null and personal=0 group by remind_at, note', [taskId, uid])).rows;
  for (const x of ahead) if (!x.has) await c.query('insert into reminders(id,task_id,user_id,created_by,note,remind_at,series,sound,nag) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [uuid(), taskId, uid, req.uid, x.note, x.remind_at, x.series, x.sound, x.nag]);
  noteAssigned(req, t, [uid]);
}
const leaveTask = (c, taskId, uid) => c.query('delete from reminders where task_id=$1 and user_id=$2 and sent_at is null and not exists (select 1 from tasks where id=$1 and created_by=$2)', [taskId, uid]);

const { insertTask, createSeries, extendAll, setRule, changeTask, scoped, copyTasks } = taskOps({ fail, saveReminders, moveReminders, joinTask, leaveTask, assertUserInCompany, noteDone });

app.post('/tasks/:id/assign', async req => tx(req.uid, async c => {
  const co = await taskCompany(c, req.uid, req.params.id);
  await assertUserInCompany(c, co, req.body?.user_id);
  const u = req.body.user_id;
  for (const t of await scoped(c, req.params.id, req.body.scope, tpl => ({ ...tpl, assignees: [...new Set([...(tpl.assignees || []), u])] }))) {
    const r = await c.query('insert into task_assignees(id,task_id,user_id,assigned_by) values ($1,$2,$3,$4) on conflict do nothing', [uuid(), t.id, u, req.uid]);
    if (r.rowCount) await joinTask(c, req, t.id, u);
  }
  return { ok: true };
}));

app.delete('/tasks/:id/assign/:userId', async req => tx(req.uid, async c => {
  const co = await taskCompany(c, req.uid, req.params.id);
  const m = await memberOf(c, req.uid, co);
  if (!m || m.role === 'employee') throw fail(403, 'owner or manager only');
  const u = req.params.userId;
  for (const t of await scoped(c, req.params.id, req.query.scope, tpl => ({ ...tpl, assignees: (tpl.assignees || []).filter(x => x !== u) }))) {
    const r = await c.query("update task_assignees set state='removed', ended_at=$3 where task_id=$1 and user_id=$2 and state='active'", [t.id, u, nowIso()]);
    if (!r.rowCount) continue;
    await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'unassigned',$3)", [t.id, req.uid, { user_id: u }]);
    await leaveTask(c, t.id, u);
  }
  return { ok: true };
}));

// An assignee hands the task to someone else; history keeps both
app.post('/tasks/:id/handoff', async req => tx(req.uid, async c => {
  const co = await taskCompany(c, req.uid, req.params.id);
  await assertUserInCompany(c, co, req.body?.to);
  const r = await c.query("update task_assignees set state='handed_off', handed_off_to=$3, ended_at=$4 where task_id=$1 and user_id=$2 and state='active'", [req.params.id, req.uid, req.body.to, nowIso()]);
  if (!r.rowCount) throw fail(403, 'only an active assignee can hand off this task');
  await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'handed_off',$3)", [req.params.id, req.uid, { user_id: req.uid, to: req.body.to }]);
  const added = await c.query('insert into task_assignees(id,task_id,user_id,assigned_by) values ($1,$2,$3,$4) on conflict do nothing', [uuid(), req.params.id, req.body.to, req.uid]);
  if (added.rowCount) await joinTask(c, req, req.params.id, req.body.to);
  await leaveTask(c, req.params.id, req.uid);
  return { ok: true };
}));

app.get('/tasks/:id/events', async req => tx(req.uid, async c => {
  await taskCompany(c, req.uid, req.params.id);
  return (await c.query(`select e.id, e.type, e.data, e.created_at, p.full_name as actor from task_events e left join profiles p on p.id=e.actor_id where e.task_id=$1 order by e.id`, [req.params.id])).rows;
}));

app.post('/tasks/:id/comments', async req => tx(req.uid, async c => {
  await taskCompany(c, req.uid, req.params.id);
  const body = String(req.body?.body || '').trim().slice(0, 1000);
  if (!body) throw fail(400, 'comment body required');
  const row = (await c.query(
    "insert into task_events(task_id,actor_id,type,data) values ($1,$2,'comment',$3) returning id, type, data, created_at",
    [req.params.id, req.uid, { text: body }],
  )).rows[0];
  const prof = (await c.query('select full_name from profiles where id=$1', [req.uid])).rows[0];
  return { ...row, actor: prof?.full_name || null };
}));

// Reminders: a ping at a time. On its own ("take the medicine") or attached to a task (task_id); a task can have several.
// body: { note, remind_at, repeat?, task_id?, user_ids? | user_id? }; no user_ids: me, or with everyone: true all people on the task
app.post('/reminders', async req => tx(req.uid, async c => {
  const b = req.body || {};
  const co = b.task_id ? await taskCompany(c, req.uid, b.task_id) : await myCompany(c, req.uid);
  const list = cleanReminders([{ remind_at: b.remind_at, repeat: b.repeat, ...cleanStyle(b) }]);
  if (!list.length) throw fail(400, b.remind_at ? 'Xatırlatma vaxtı düzgün deyil' : 'remind_at required');
  const task = b.task_id ? (await c.query('select title, status from tasks where id=$1', [b.task_id])).rows[0] : null;
  if (task && ['done', 'cancelled'].includes(task.status)) throw fail(400, 'Bu tapşırıq bağlanıb, ona xatırlatma qoymaq olmaz');
  const note = String(b.note || task?.title || '').trim().slice(0, 500);
  let users = Array.isArray(b.user_ids) && b.user_ids.length ? b.user_ids : [b.user_id || req.uid];
  const everyone = Boolean(task && b.everyone);
  if (everyone) users = (await c.query("select user_id from task_assignees where task_id=$1 and state='active'", [b.task_id])).rows.map(r => r.user_id);
  if (!users.length) users = [req.uid];
  if (users.length > 50) throw fail(400, 'too many people');
  const saved = await saveReminders(c, { list, users, co, taskId: b.task_id || null, note, uid: req.uid, personal: !everyone });
  if (!saved.length) throw fail(400, PAST);
  const rows = (await c.query('select * from reminders where series=$1 order by remind_at', [saved[0].series])).rows;
  return { ...rows[0], count: rows.length };
}));
// of a repeating task only the nearest occurrence that still has reminders is listed
const NEAREST = `not exists (select 1 from reminders q join tasks n on n.id=q.task_id where t.series_id is not null and n.series_id=t.series_id and q.user_id=r.user_id and q.sent_at is null and n.due_at < t.due_at)`;
// mine (default); scope=all: also those I set for others; task_id: every reminder of a task I can see
app.get('/reminders', async req => tx(req.uid, async c => {
  const { task_id = null, scope = null } = req.query;
  if (task_id) await taskCompany(c, req.uid, task_id);
  return (await c.query(`select r.*, t.title as task_title, p.full_name as user_name, b.full_name as by_name
    from reminders r left join tasks t on t.id=r.task_id join profiles p on p.id=r.user_id join profiles b on b.id=r.created_by
    where r.sent_at is null and (($2 is not null and r.task_id=$2) or ($2 is null and (r.user_id=$1 or ($3='all' and r.created_by=$1)) and ${NEAREST})) order by r.remind_at`, [req.uid, task_id, scope])).rows;
}));

// ── programs of the team: everybody in the company sees them, people join by themselves and tick their own days
const programSeries = (id, uid) => `program:${id}:${uid}`;
const programOf = async (c, uid, id) => {
  const p = (await c.query('select * from programs where id=$1', [id])).rows[0], m = p && await memberOf(c, uid, p.company_id);
  if (!m) throw fail(404, 'program not found');
  return { ...p, weekdays: p.weekdays ? String(p.weekdays).split(',').map(Number) : null, can_edit: p.created_by === uid || m.role !== 'employee' };
};
// the alarms still ahead of one person; a day that is ticked needs none. `day`: only that one
async function programAlarms(c, p, uid, day = null) {
  const series = programSeries(p.id, uid);
  for (const r of (await c.query('select id, remind_at from reminders where series=$1 and sent_at is null', [series])).rows) if (!day || dayKey(r.remind_at) === day) await c.query('delete from reminders where id=$1', [r.id]);
  if (!(await c.query('select 1 from program_members where program_id=$1 and user_id=$2 and alarms=1', [p.id, uid])).rowCount) return;
  const done = new Set((await c.query('select day from program_days where program_id=$1 and user_id=$2', [p.id, uid])).rows.map(r => r.day)), now = Date.now();
  for (const d of programDays(p)) if ((!day || d === day) && !done.has(d)) for (const at of dayAlarms(p, d)) if (+at > now)
    await c.query('insert into reminders(id,user_id,created_by,note,remind_at,series,personal) values ($1,$2,$2,$3,$4,$5,1)', [uuid(), uid, p.title, at.toISOString(), series]);
}
// somebody who deletes these alarms on the Alarms page or in the chat has switched them off
const alarmsDropped = async (c, series, uid) => { if (String(series || '').startsWith('program:')) await c.query('update program_members set alarms=0 where program_id=$1 and user_id=$2', [series.split(':')[1], uid]); };
async function listPrograms(c, uid, co, id = null) {
  const rows = (await c.query('select p.*, a.full_name as by_name from programs p join profiles a on a.id=p.created_by where p.company_id=$1 and ($2 is null or p.id=$2) order by p.end_day, p.created_at', [co, id])).rows;
  if (!rows.length) return [];
  const people = (await c.query('select m.*, u.full_name from program_members m join programs p on p.id=m.program_id join profiles u on u.id=m.user_id where p.company_id=$1 order by m.joined_at, u.full_name', [co])).rows;
  const ticks = new Map();
  for (const t of (await c.query('select d.* from program_days d join programs p on p.id=d.program_id where p.company_id=$1', [co])).rows) { const k = t.program_id + t.user_id; ticks.set(k, [...(ticks.get(k) || []), t.day]); }
  const role = (await memberOf(c, uid, co))?.role, today = dayKey(new Date());
  return rows.map(r => {
    const p = { ...r, weekdays: r.weekdays ? String(r.weekdays).split(',').map(Number) : null }, days = programDays(p), mine = people.find(m => m.program_id === p.id && m.user_id === uid);
    return { ...p, days, alarms_per_day: dayAlarms(p, days[0]).length, can_edit: p.created_by === uid || role !== 'employee', joined: Boolean(mine), alarms: Boolean(mine?.alarms), my_days: (ticks.get(p.id + uid) || []).sort(),
      people: people.filter(m => m.program_id === p.id).map(m => ({ user_id: m.user_id, name: m.full_name, ...progressOf(days, ticks.get(p.id + m.user_id) || [], today) })) };
  });
}
const programFields = p => [p.title, p.description, p.icon, p.color, p.start_day, p.end_day, p.weekdays?.join(',') || null, p.start_time, p.end_time, p.step_min];
async function createProgram(c, req, co, b) {
  const p = { ...cleanProgram(b), id: uuid() };
  if (p.end_day < dayKey(new Date())) throw fail(400, 'Bitmə günü artıq keçib');
  await c.query('insert into programs(id,company_id,created_by,title,description,icon,color,start_day,end_day,weekdays,start_time,end_time,step_min) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [p.id, co, req.uid, ...programFields(p)]);
  await c.query('insert into program_members(program_id,user_id) values ($1,$2)', [p.id, req.uid]);
  await programAlarms(c, p, req.uid);
  req.programs = { co, title: p.title };
  return p;
}
const programReply = async (c, req, p) => { req.programs ||= { co: p.company_id }; return (await listPrograms(c, req.uid, p.company_id, p.id))[0]; };
app.addHook('onResponse', async (req, reply) => {   // after the save: open pages of the company read the list again
  if (!req.programs || reply.statusCode >= 300) return;
  try {
    const { co, title } = req.programs, by = title && (await pool.query('select full_name from profiles where id=$1', [req.uid])).rows[0]?.full_name;
    for (const m of (await pool.query('select user_id from members where company_id=$1', [co])).rows) emitToUser(m.user_id, 'programs', title && m.user_id !== req.uid ? { title, by } : {});
  } catch (e) { req.log.warn(`programs: ${e.message}`); }
});

app.get('/programs', async req => tx(req.uid, async c => {
  const co = req.query.company_id || await myCompany(c, req.uid);
  if (!(await memberOf(c, req.uid, co))) throw fail(404, 'not found');
  return listPrograms(c, req.uid, co);
}));
app.post('/programs', async req => tx(req.uid, async c => {
  const co = req.body?.company_id || await myCompany(c, req.uid);
  if (!(await memberOf(c, req.uid, co))) throw fail(404, 'not found');
  return programReply(c, req, { ...(await createProgram(c, req, co, req.body)), company_id: co });
}));
app.patch('/programs/:id', async req => tx(req.uid, async c => {
  const old = await programOf(c, req.uid, req.params.id);
  if (!old.can_edit) throw fail(403, 'Proqramı yalnız onu yaradan və ya menecer dəyişə bilər');
  const p = { ...old, ...cleanProgram({ ...old, ...req.body }) };
  await c.query('update programs set title=$2, description=$3, icon=$4, color=$5, start_day=$6, end_day=$7, weekdays=$8, start_time=$9, end_time=$10, step_min=$11 where id=$1', [p.id, ...programFields(p)]);
  for (const m of (await c.query('select user_id from program_members where program_id=$1', [p.id])).rows) await programAlarms(c, p, m.user_id);
  return programReply(c, req, p);
}));
app.delete('/programs/:id', async req => tx(req.uid, async c => {
  const p = await programOf(c, req.uid, req.params.id);
  if (!p.can_edit) throw fail(403, 'Proqramı yalnız onu yaradan və ya menecer silə bilər');
  await c.query("delete from reminders where series like $1 and sent_at is null", [`program:${p.id}:%`]);
  await c.query('delete from programs where id=$1', [p.id]);
  req.programs = { co: p.company_id };
  return { ok: true };
}));
// join, or switch my alarms on and off: { alarms }
app.put('/programs/:id/me', async req => tx(req.uid, async c => {
  const p = await programOf(c, req.uid, req.params.id);
  await c.query('insert into program_members(program_id,user_id,alarms) values ($1,$2,$3) on conflict (program_id,user_id) do update set alarms=excluded.alarms', [p.id, req.uid, req.body?.alarms === false ? 0 : 1]);
  await programAlarms(c, p, req.uid);
  return programReply(c, req, p);
}));
// the ticked days stay, for somebody who comes back
app.delete('/programs/:id/me', async req => tx(req.uid, async c => {
  const p = await programOf(c, req.uid, req.params.id);
  await c.query('delete from program_members where program_id=$1 and user_id=$2', [p.id, req.uid]);
  await programAlarms(c, p, req.uid);
  return programReply(c, req, p);
}));
app.put('/programs/:id/days/:day', async req => tx(req.uid, async c => {
  const p = await programOf(c, req.uid, req.params.id), day = req.params.day;
  if (!(await c.query('select 1 from program_members where program_id=$1 and user_id=$2', [p.id, req.uid])).rowCount) throw fail(400, 'Əvvəlcə proqrama qoşulun');
  if (!programDays(p).includes(day)) throw fail(400, 'Bu gün proqramda yoxdur');
  if (day > dayKey(new Date())) throw fail(400, 'Gələcək günü indidən işarələmək olmaz');
  if (req.body?.done === false) await c.query('delete from program_days where program_id=$1 and user_id=$2 and day=$3', [p.id, req.uid, day]);
  else await c.query('insert into program_days(program_id,user_id,day) values ($1,$2,$3) on conflict do nothing', [p.id, req.uid, day]);
  await programAlarms(c, p, req.uid, day);
  return programReply(c, req, p);
}));

// all=1: the whole reminder (every repeat). Its author, or whoever may change the task, deletes it for everybody; others only for themselves.
app.delete('/reminders/:id', async req => tx(req.uid, async c => {
  const r = (await c.query('select * from reminders where id=$1 and sent_at is null', [req.params.id])).rows[0];
  let boss = r?.created_by === req.uid;
  if (r?.task_id && !boss) {
    const co = await taskCompany(c, req.uid, r.task_id).catch(() => null);
    boss = Boolean(co) && await canChange(c, req.uid, r.task_id, (await memberOf(c, req.uid, co)).role);
  }
  if (!r || (r.user_id !== req.uid && !boss)) throw fail(404, 'reminder not found');
  if (req.query.all && r.series) { await c.query('delete from reminders where series=$1 and sent_at is null and ($3=1 or user_id=$2)', [r.series, req.uid, boss ? 1 : 0]); await alarmsDropped(c, r.series, req.uid); }
  else await c.query('delete from reminders where id=$1', [r.id]);
  return { ok: true };
}));

// A reminder that has rung stays open until its person answers it: on any device, in the app or on the notification itself.
const RING_MS = Number(process.env.RING_AGAIN_MS || 5 * 60e3), RING_MAX = 6, DAY_MS = 864e5;
const OPEN_RING = "r.sent_at is not null and r.acked_at is null and r.sent_at > $2 and (t.id is null or t.status in ('todo','in_progress','review'))";
const ringOf = r => {
  const lang = chatLang(r.language), ping = chatText(lang).ping;
  return { ring: r.id, id: r.task_id || 'r-' + r.id, task_id: r.task_id, title: (r.note || r.task_title || ping).split('\n')[0], sound: r.sound || 'nudge', nag: Boolean(r.nag), due_at: r.remind_at, phase: 'start',
    subtitle: `${ping} | ${+new Date() - +new Date(r.remind_at) > 12 * 3600e3 ? dtIn(r.remind_at, lang) : new Date(r.remind_at).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Baku' })}` };
};
/** what rang in the last day and was not answered, the newest first; of one task or one series only the latest */
app.get('/reminders/ringing', async req => {
  const rows = (await pool.query(`select r.*, t.title as task_title, u.language from reminders r left join tasks t on t.id=r.task_id join profiles u on u.id=r.user_id where r.user_id=$1 and ${OPEN_RING} order by r.remind_at desc limit 100`, [req.uid, nowIso(-DAY_MS)])).rows;
  const seen = new Set();
  return rows.filter(r => { const k = r.task_id || r.series || r.id; return !seen.has(k) && seen.add(k); }).slice(0, 30).map(ringOf);
});
async function answerRing(req, id) {
  const { action, minutes, until } = req.body || {};
  if (!['ok', 'snooze', 'done'].includes(action)) throw fail(400, 'bad action');
  const res = await tx(req.uid, async c => {
    const r = (await c.query('select * from reminders where id=$1 and user_id=$2 and sent_at is not null', [id, req.uid])).rows[0];
    if (!r) throw fail(404, 'reminder not found');
    if (r.acked_at && action !== 'done') return { already: true };   // answered on another device a moment ago
    let again = null;
    if (action === 'snooze') {
      const at = until ? new Date(until) : new Date(Date.now() + Number(minutes) * 60e3);
      if (isNaN(at) || +at <= Date.now() || +at > Date.now() + 31 * DAY_MS) throw fail(400, 'Xatırlatma vaxtı düzgün deyil');
      again = at.toISOString();
      await c.query('insert into reminders(id,task_id,user_id,created_by,note,remind_at,series,personal,sound,nag) values ($1,$2,$3,$4,$5,$6,$7,1,$8,$9)', [uuid(), r.task_id, r.user_id, r.created_by, r.note, again, uuid(), r.sound, r.nag]);
    }
    if (action === 'done') {
      if (!r.task_id) throw fail(400, 'bad action');
      const co = await taskCompany(c, req.uid, r.task_id), role = (await memberOf(c, req.uid, co)).role;
      await changeTask(c, req, r.task_id, { status: 'done' }, { co, role, uid: req.uid });
    }
    const rings = (await c.query('update reminders set acked_at=$3, ring_at=null where user_id=$2 and sent_at is not null and acked_at is null and (id=$1 or task_id=$4 or series=$5) returning id', [id, req.uid, nowIso(), r.task_id, r.series])).rows.map(x => x.id);
    return { rings, again };
  });
  emitToUser(req.uid, 'alarm-off', { rings: [id, ...(res.rings || [])] });
  return { ok: true, ...res };
}
app.post('/reminders/:id/answer', async req => answerRing(req, req.params.id));
// The buttons on a notification: the service worker has no session, so the push brings a key for this one reminder, for a day.
// It is signed with another secret than the sessions, so it opens nothing else.
const RING_KEY = JWT_SECRET + ':ring';
const ringToken = r => jwt.sign({ sub: r.user_id, rid: r.id }, RING_KEY, { expiresIn: '1d' });
app.post('/ring', async req => {
  let key; try { key = jwt.verify(String(req.body?.token || ''), RING_KEY, { algorithms: ['HS256'] }); } catch { throw fail(401, 'unauthorized'); }
  req.uid = key.sub;
  return answerRing(req, key.rid);
});
// sound and "until answered" for the reminders of a task that are still ahead; whoever may not change the task sets it for themselves
app.put('/tasks/:id/alarm-style', async req => tx(req.uid, async c => {
  const co = await taskCompany(c, req.uid, req.params.id), style = cleanStyle(req.body);
  if (!Object.keys(style).length) throw fail(400, 'bad style');
  const boss = await canChange(c, req.uid, req.params.id, (await memberOf(c, req.uid, co)).role);
  const rows = boss ? await scoped(c, req.params.id, req.body.scope, t => ({ ...t, alarms: (t.alarms || []).map(a => ({ ...a, ...style })) })) : [{ id: req.params.id }];
  let n = 0;
  for (const t of rows) n += (await c.query('update reminders set sound=coalesce($2,sound), nag=coalesce($3,nag) where task_id=$1 and sent_at is null and ($4=1 or user_id=$5)', [t.id, style.sound ?? null, style.nag === undefined ? null : style.nag ? 1 : 0, boss ? 1 : 0, req.uid])).rowCount;
  return { changed: n };
}));

const myCompany = async (c, uid) => {
  const co = (await c.query("select company_id from members where user_id=$1 order by (role='owner') desc limit 1", [uid])).rows[0];
  if (!co) throw fail(400, 'join or create a company first');
  return co.company_id;
};
const companyMembers = async (c, co) => (await c.query(
  `select p.id, p.full_name, b.name as branch from members m join profiles p on p.id=m.user_id left join branches b on b.id=m.branch_id where m.company_id=$1`, [co])).rows;
const say = (c, co, uid, body, extra = {}) => c.query(
  `insert into messages(id,company_id,user_id,sender,kind,body,proposal,proposal_state,chat_id) values ($1,$2,$3,'ai',$4,$5,$6,$7,$8) returning *`,
  [uuid(), co, uid, extra.kind || 'ai', body, extra.proposal || null, extra.proposal ? 'pending' : null, extra.chat_id || null]).then(r => r.rows[0]);
// conversations: "new" starts one, an id continues one of my own, nothing = outside a conversation (older clients)
async function chatOf(c, uid, v) {
  if (!v) return null;
  if (v === 'new') return uuid();
  if (typeof v !== 'string' || !(await c.query('select 1 from messages where user_id=$1 and chat_id=$2 limit 1', [uid, v])).rowCount) throw fail(404, 'chat not found');
  return v;
}
app.get('/chats', async req => tx(req.uid, async c => (await c.query(`select m.chat_id as id, max(m.created_at) as last_at, count(*) as messages,
    sum(m.proposal_state='pending') as pending,
    (select substr(f.body, 1, 120) from messages f where f.user_id=$1 and f.chat_id=m.chat_id and f.sender='user' order by f.created_at limit 1) as title
  from messages m where m.user_id=$1 and m.chat_id is not null group by m.chat_id having title is not null order by last_at desc limit 60`, [req.uid])).rows));

app.get('/messages', async req => tx(req.uid, async c =>
  (await c.query("select * from (select * from messages where user_id=$1 and ($2 is null or chat_id=$2) order by created_at desc limit 300) x order by created_at, (sender='ai'), coalesce(CAST(json_extract(proposal,'$.batch_i') AS INTEGER), -1)", [req.uid, req.query?.chat_id || null])).rows));

// voice → text. The transcript goes back to the composer; the user checks it and sends it as a normal message (L-010/L-011)
const NO_STT = 'Səsi mətnə çevirmək üçün AI ayarlarında "Səs" bölməsinə Groq açarı yazın (pulsuz). İndilik telefon klaviaturasındakı 🎤 ilə yaza bilərsiniz.';
async function sttRow(company) {
  const r = (await pool.query('select stt_base_url, stt_api_key, stt_model from ai_settings where company_id=$1', [company])).rows[0];
  return r?.stt_api_key ? { base_url: r.stt_base_url, api_key: decryptKey(r.stt_api_key), model: r.stt_model } : null;
}
const companyStt = async co => sttConfig(await aiConfig(co), await sttRow(co));
// the mic asks first, so it does not record audio that cannot be turned into text
app.get('/transcribe/status', async req => {
  const co = await tx(req.uid, c => myCompany(c, req.uid));
  const cfg = await companyStt(co);
  return { server: !!cfg, source: cfg?.source || null, hint: cfg ? null : NO_STT };
});
// "Səs" settings (owner edits; managers can see)
app.get('/companies/:id/stt', async req => tx(req.uid, async c => {
  await requireRole(c, req.uid, req.params.id, ['owner', 'manager']);
  const r = (await c.query('select stt_base_url, stt_api_key, stt_model from ai_settings where company_id=$1', [req.params.id])).rows[0];
  const cfg = await companyStt(req.params.id);
  return { base_url: r?.stt_base_url || '', model: r?.stt_model || '', has_key: !!r?.stt_api_key, key_masked: mask(decryptKey(r?.stt_api_key)), active: cfg?.source || null };
}));
async function sttForm(company, b = {}) {
  const pre = STT_PRESETS[b.preset] || {};
  const base_url = String(b.base_url || pre.base_url || '').trim().replace(/\/+$/, '');
  const saved = await sttRow(company);
  const api_key = b.clear_key ? null : cleanKey(b.api_key) || saved?.api_key || null;
  return { base_url, api_key, model: String(b.model || pre.model || '').trim() || null };
}
app.put('/companies/:id/stt', async req => {
  await tx(req.uid, c => requireRole(c, req.uid, req.params.id, ['owner']));
  const f = await sttForm(req.params.id, req.body);
  if (!req.body?.clear_key && (!f.base_url || !f.api_key)) throw fail(400, 'Açar və ünvan lazımdır');
  if (f.base_url && !/^https?:\/\//.test(f.base_url)) throw fail(400, 'Ünvan https:// ilə başlamalıdır');
  await pool.query(`insert into ai_settings(company_id, stt_base_url, stt_api_key, stt_model, updated_by, updated_at) values ($1,$2,$3,$4,$5,$6)
    on conflict (company_id) do update set stt_base_url=excluded.stt_base_url, stt_api_key=excluded.stt_api_key, stt_model=excluded.stt_model, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    [req.params.id, f.base_url || null, encryptKey(f.api_key), f.model, req.uid, nowIso()]);
  return { ok: true, key_masked: mask(f.api_key) };
});
// 1 s of silence through the provider: proves key + endpoint
const SILENCE = (() => { const n = 16000, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); return b; })();
app.post('/companies/:id/stt/test', async req => {
  await tx(req.uid, c => requireRole(c, req.uid, req.params.id, ['owner']));
  const f = await sttForm(req.params.id, req.body);
  if (!f.base_url || !f.api_key) return { ok: false, error: 'Açar və ünvan lazımdır' };
  const t0 = Date.now();
  try { await transcribe({ ...f, model: f.model || 'whisper-1' }, SILENCE, 'audio/wav', 'az'); return { ok: true, ms: Date.now() - t0, model: f.model }; }
  catch (e) { return { ok: false, ...explainError(e) }; }
});

app.post('/transcribe', { bodyLimit: 12 * 1024 * 1024 }, async req => {
  const co = await tx(req.uid, c => myCompany(c, req.uid));
  const cfgs = sttConfigs(await aiConfig(co), await sttRow(co));
  if (!cfgs.length) throw fail(501, NO_STT);
  const audio = Buffer.from(String(req.body?.audio || ''), 'base64');
  if (audio.length < 200) throw fail(400, 'Səs yazısı boşdur');
  const lang = /^(az|tr|ru|en|de|fr)$/.test(req.body?.lang || '') ? req.body.lang : '';
  // member names as a hint, so Whisper spells "Nurlana", "Aysel" the way the company writes them
  const names = (await pool.query(`select distinct p.full_name n from members m join profiles p on p.id=m.user_id where m.company_id=$1 limit 60`, [co]).catch(() => ({ rows: [] }))).rows.map(r => r.n).filter(Boolean);
  const VOCAB = { az: 'Tapşırığı tapşır, xatırlat, hesabat, anbar, filial, çərşənbə, sabah, saat. ', tr: 'Görev ata, hatırlat, rapor, depo, şube. ', ru: 'Задача, поручи, напомни, отчёт, склад, филиал. ', en: 'Task, assign, remind me, report, stock, branch. ', de: 'Aufgabe, zuweisen, erinnere mich, Bericht, Lager, Filiale. ', fr: 'Tâche, attribue, rappelle-moi, rapport, stock, agence. ' };
  const prompt = ((VOCAB[lang] || '') + (names.length ? names.join(', ') + '.' : '')).trim();
  let last;
  for (const cfg of cfgs) { // our own Whisper first; the company's key if it is down
    for (let again = 0; again < 2; again++) {
      try {
        const text = fixTranscript(await transcribe(cfg, audio, String(req.body?.mime || 'audio/webm'), lang, prompt), lang);
        if (isNoise(text)) throw fail(422, 'Səs eşidilmədi. Mikrofona yaxın danışıb yenidən cəhd edin.');
        return { text, source: cfg.source };
      } catch (e) {
        if (e.statusCode === 422) throw e;
        last = e; req.log.warn({ source: cfg.source, err: e.message }, 'stt failed');
        if (!(e.status === 429 || e.status >= 500 || e instanceof TypeError)) break;   // a wrong key stays wrong
        await new Promise(r => setTimeout(r, 800));
      }
    }
  }
  throw fail(502, explainError(last).error);
});

// the words as they were heard → the words as they were meant. Without an AI, or when it is slow, the first hearing comes back.
const hearings = v => [...new Set((Array.isArray(v) ? v : []).map(t => String(t || '').trim().slice(0, MAX_TEXT)).filter(Boolean))].slice(0, 5);
app.post('/transcribe/fix', async req => {
  const heard = hearings(req.body?.heard), lang = chatLang(req.body?.lang);
  if (!heard.length) throw fail(400, 'Səs yazısı boşdur');
  const { co, members, titles } = await tx(req.uid, async c => {
    const co = await myCompany(c, req.uid);
    return { co, members: await companyMembers(c, co), titles: [...new Set((await openTasks(c, req.uid, co)).map(t => t.title))] };
  });
  const cfg = (await aiConfig(co)) || envConfig();
  if (!cfg) return { text: heard[0], mended: false };
  try { const text = await mendSpeech(cfg, heard, { lang, members, titles }); return { text, mended: text !== heard[0] }; }
  catch (e) { req.log.warn({ err: e.message }, 'speech was not mended'); return { text: heard[0], mended: false }; }
});

// Leyla's reply → speech (free neural voices, no key)
app.post('/tts', async (req, reply) => {
  let audio;
  try { audio = await synthesize(req.body?.text, String(req.body?.lang || 'az')); }
  catch (e) { req.log.warn({ err: e?.message || String(e) }, 'tts failed'); throw fail(502, 'Səsli cavab alınmadı. Bir az sonra yenidən cəhd edin.'); }
  if (!audio) return reply.code(204).send();
  return reply.type('audio/mpeg').header('cache-control', 'no-store').send(audio);
});

const MAX_TEXT = 2000;   // like Structured's limit: long requests are slow and less accurate
const IMG_MIME = ['image/jpeg', 'image/png', 'image/webp'];
// photo of a paper list → tasks: { mime, data: base64 }, at most 6 MB after decoding (the browser sends ≤1600 px JPEG)
function cleanImage(img) {
  if (!img) return null;
  if (!IMG_MIME.includes(img.mime) || typeof img.data !== 'string') throw fail(400, 'Şəkil JPEG, PNG və ya WebP olmalıdır');
  const data = img.data.replace(/^data:[^,]+,/, '');
  const bytes = Buffer.from(data, 'base64');
  if (!bytes.length || bytes.length > 6 * 1024 * 1024) throw fail(400, 'Şəkil çox böyükdür (maks. 6 MB)');
  return { mime: img.mime, data: bytes.toString('base64'), bytes };
}
app.post('/messages', { bodyLimit: 10 * 1024 * 1024 }, async req => {
  const image = cleanImage(req.body?.image);
  const body = String(req.body?.body || '').trim() || (image ? 'Şəkildəki tapşırıqları yarat' : '');
  if (!body) throw fail(400, 'body required');
  if (body.length > MAX_TEXT) throw fail(400, `Mesaj çox uzundur (${body.length}/${MAX_TEXT} simvol). Bir neçə mesaja bölün.`);
  const { co, members, userMsg } = await tx(req.uid, async c => {
    const co = await myCompany(c, req.uid), chat = await chatOf(c, req.uid, req.body?.chat_id);
    const userMsg = (await c.query(`insert into messages(id,company_id,user_id,sender,kind,channel,body,has_image,chat_id) values ($1,$2,$3,'user',$6,coalesce($4,'app'),$5,$7,$8) returning *`,
      [uuid(), co, req.uid, req.body.channel, body, req.body.voice ? 'voice' : 'text', !!image, chat])).rows[0];
    if (image) await c.query('insert into message_images(message_id,mime,data) values ($1,$2,$3)', [userMsg.id, image.mime, image.bytes]);
    return { co, members: await companyMembers(c, co), userMsg };
  });
  if (!image && REPLAN_ASK.test(norm(body).trim())) return [userMsg, await tx(req.uid, c => replanCard(c, co, req.uid, true, userMsg.chat_id, chatLang(req.body.lang)))];
  return [userMsg, ...await draftCards(co, members, req.uid, body, userMsg.id, req.log, image, chatLang(req.body.lang), userMsg.chat_id, req.body.voice ? hearings([body, ...(Array.isArray(req.body.heard) ? req.body.heard : [])]) : null)];
});

const REPLAN_ASK = /^(gecikenler|gecikenleri goster|gecikmis(ler| tapsiriqlar| isler)?|geciken tapsiriqlar|yeniden planla|replan|plani yenile|overdue|просроченные)[\s?!.]*$/;
// a missed day of a repeating task stops counting once a later day has come
const LAST_MISSED = `not exists (select 1 from tasks n where t.series_id is not null and n.series_id=t.series_id and n.due_at > t.due_at and n.status <> 'cancelled' and date(n.due_at,'+4 hours') <= date('now','+4 hours'))`;
// tasks this person should decide on: owner/manager see the company's, an employee only those they hold or created
const overdueFor = (c, uid, co) => c.query(`select t.id, t.title, t.due_at, t.postponed,
    coalesce((select json_group_array(p.full_name) from task_assignees a join profiles p on p.id=a.user_id where a.task_id=t.id and a.state='active'), '[]') as who
  from tasks t join members m on m.company_id=t.company_id and m.user_id=$1
  where t.company_id=$2 and t.parent_task_id is null and t.status in ('todo','in_progress','review') and t.due_at < $3 and ${LAST_MISSED}
    and (m.role <> 'employee' or t.created_by=$1 or exists (select 1 from task_assignees a where a.task_id=t.id and a.user_id=$1 and a.state='active'))
  order by t.due_at limit 20`, [uid, co, nowIso()]).then(r => r.rows.map(x => ({ ...x, who: typeof x.who === 'string' ? JSON.parse(x.who) : x.who })));
async function replanCard(c, co, uid, asked, chat_id = null, lang = 'az') {
  const items = (await overdueFor(c, uid, co)).map(t => ({ id: t.id, title: t.title, due_at: new Date(t.due_at).toISOString(), postponed: t.postponed, who: t.who }));
  if (!items.length) return asked ? say(c, co, uid, chatText(lang).noLate, { chat_id }) : null;
  return say(c, co, uid, chatText(lang).late(items.length), { kind: asked ? 'ai' : 'system', chat_id, proposal: { kind: 'replan', items } });
}
const canChange = async (c, uid, taskId, role) => role !== 'employee' || (await c.query(
  "select 1 from tasks t where t.id=$1 and (t.created_by=$2 or exists (select 1 from task_assignees a where a.task_id=t.id and a.user_id=$2 and a.state='active'))", [taskId, uid])).rowCount > 0;
// same Baku wall-clock time on the first later day that is still ahead; no old time: tomorrow 18:00
function nextSlot(old, now = new Date()) {
  if (old) { let d = new Date(old); do d = new Date(d.getTime() + 864e5); while (d <= now); return d; }
  const b = new Date(now.getTime() + 4 * 3600e3 + 864e5);
  return new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate(), 18, 0) - 4 * 3600e3);
}
const REPLAN_DONE = { inbox: 'tarixsizə atıldı', reschedule: 'yenidən planlandı', delete: 'silindi', complete: 'tamamlandı' };
app.post('/tasks/:id/replan', async req => tx(req.uid, async c => {
  const co = await taskCompany(c, req.uid, req.params.id);
  const { action, due_at, message_id } = req.body || {};
  if (!REPLAN_DONE[action]) throw fail(400, 'action: inbox | reschedule | delete | complete');
  if (!(await canChange(c, req.uid, req.params.id, (await memberOf(c, req.uid, co)).role))) throw fail(403, 'Bu tapşırığı dəyişməyə icazəniz yoxdur');
  const old = (await c.query('select due_at from tasks where id=$1', [req.params.id])).rows[0].due_at;
  let to = null;
  if (action === 'inbox') {
    await c.query('update tasks set due_at=null, all_day=0, detached=1, postponed=postponed+1, updated_at=$2 where id=$1', [req.params.id, nowIso()]);
    if (old !== null) await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'due_changed',$3)", [req.params.id, req.uid, { from: old, to: null }]);
    await c.query('delete from reminders where task_id=$1 and sent_at is null', [req.params.id]);
  } else if (action === 'reschedule') {
    to = due_at ? new Date(due_at) : nextSlot(old);
    if (isNaN(to)) throw fail(400, 'bad due_at');
    await c.query('update tasks set due_at=$2, postponed=postponed+1, detached=1, updated_at=$3 where id=$1', [req.params.id, to, nowIso()]);
    await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'due_changed',$3)", [req.params.id, req.uid, { from: old, to: to.toISOString() }]);
    await moveReminders(c, req.params.id, old, to);
  } else {
    const st = action === 'delete' ? 'cancelled' : 'done';
    const prevSt = (await c.query('select status from tasks where id=$1', [req.params.id])).rows[0]?.status;
    await c.query('update tasks set status=$2, updated_at=$3, completed_at=$4 where id=$1', [req.params.id, st, nowIso(), st === 'done' ? nowIso() : null]);
    if (prevSt !== st) await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'status_changed',$3)", [req.params.id, req.uid, { from: prevSt, to: st }]);
    await c.query('delete from reminders where task_id=$1 and sent_at is null', [req.params.id]);
  }
  if (message_id && UUID.test(message_id)) {   // tick the item on the chat card; the card closes when every item has a decision
    const m = (await c.query("select id, proposal from messages where id=$1 and user_id=$2 and json_extract(proposal,'$.kind')='replan'", [message_id, req.uid])).rows[0];
    if (m) {
      const items = m.proposal.items.map(x => x.id === req.params.id ? { ...x, done: action, to: to?.toISOString() || null } : x);
      await c.query('update messages set proposal=$2, proposal_state=$3 where id=$1', [m.id, { ...m.proposal, items }, items.every(x => x.done) ? 'confirmed' : 'pending']);
    }
  }
  const t = (await c.query('select * from tasks where id=$1', [req.params.id])).rows[0];
  return { task: t, action, label: REPLAN_DONE[action] };
}));

// parse a message into one or more draft cards (L-020); every card carries batch = id of the user's message
// open tasks the user can see, for "move/delete/complete these" messages (L-022)
const openTasks = (c, uid, co) => c.query(`select t.id, t.title, t.due_at, t.duration_min, t.created_by, t.priority, t.status, t.description, t.color, t.energy, t.all_day, t.series_id, sr.rule,
    (select count(*) from tasks k where k.parent_task_id=t.id and k.status <> 'cancelled') as steps,
    coalesce((select json_group_array(a.user_id) from task_assignees a where a.task_id=t.id and a.state='active'), '[]') as assignee_ids
  from tasks t join members m on m.company_id=t.company_id and m.user_id=$1 left join task_series sr on sr.id=t.series_id and sr.ended=0
  where t.company_id=$2 and t.status in ('todo','in_progress','review') and t.parent_task_id is null and ${VISIBLE}
    and (m.role <> 'employee' or t.created_by=$1 or exists (select 1 from task_assignees a where a.task_id=t.id and a.user_id=$1 and a.state='active'))
  order by (t.due_at is null), t.due_at, t.created_at desc limit 3000`, [uid, co]).then(r => r.rows.map(x => ({ ...x, assignee_ids: typeof x.assignee_ids === 'string' ? JSON.parse(x.assignee_ids) : x.assignee_ids })));
const WD_AZ = ['bazar', 'bazar ertəsi', 'çərşənbə axşamı', 'çərşənbə', 'cümə axşamı', 'cümə', 'şənbə'];
const repeatLabel = r => r.every === 'day' ? `${r.count} gün hər gün xatırlatma` : r.every === 'week' ? `hər həftə${r.weekdays ? ' (' + r.weekdays.map(w => WD_AZ[w]).join(', ') + ')' : ''}, ${r.count} xatırlatma` : `hər ay${r.month_day ? ' ' + r.month_day + '-i' : ''}, ${r.count} xatırlatma`;
const MON_AZ = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek'];
const dtIn = (v, lang) => { if (!v) return null; if (lang !== 'az') return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, { timeZone: 'Asia/Baku', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(v)); const d = new Date(new Date(v).getTime() + 4 * 3600e3); return `${d.getUTCDate()} ${MON_AZ[d.getUTCMonth()]}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
// "🗓 8 dek, 18:00 · ⏰ 8 dek, 17:30 (hər həftə …)" for chat lines
const gapLabel = (r, lang) => { const [m, h, d] = chatText(lang).units, times = repeatTimes(r.remind_at, r.repeat); return ` – ${dtIn(times.at(-1), lang)} · ${r.repeat.step || 1} ${r.repeat.every === 'hour' ? h : m} ×${r.repeat.count}${r.repeat.days > 1 ? ` · ${r.repeat.days} ${d}` : ''}`; };
const pingLine = (r, lang) => gapOf(r.repeat) ? `⏰ ${dtIn(r.remind_at, lang)}${gapLabel(r, lang)}` : `⏰ ${dtIn(r.remind_at, lang)}${r.repeat ? ' · ' + (lang === 'az' ? repeatLabel(r.repeat) : '×' + r.repeat.count) : ''}`;
// a task says when it is due and which reminders it has; a reminder only says when it comes
const whenLine = (d, lang = 'az') => [d.kind === 'reminder' ? null : `🗓 ${!d.due_at ? chatText(lang).noDate : d.all_day ? dtIn(d.due_at, lang).replace(/,? ?\S*\d\d:\d\d.*$/, '') + ' · ' + allDayText(lang) : dtIn(d.due_at, lang)}`, d.kind !== 'reminder' && cleanRule(d.repeat) ? `🔁 ${ruleText(cleanRule(d.repeat), lang)}` : null, ...remindersOf(d).map(r => pingLine(r, lang))].filter(Boolean).join(' · ');
const fmtBaku = d => d ? new Date(new Date(d).getTime() + 4 * 3600e3).toISOString().slice(5, 16).replace('T', ' ').replace(/^(\d\d)-(\d\d)/, '$2.$1') : 'tarixsiz';
// where each task lands after a shift/move
function editPlan(e, tasks) {
  const by = new Map(tasks.map(t => [t.id, t]));
  return e.task_ids.map(id => by.get(id)).filter(Boolean).map(t => {
    let to = e.set?.due_at || null;
    if (e.action === 'shift') {
      if (e.shift_minutes) to = t.due_at ? new Date(new Date(t.due_at).getTime() + e.shift_minutes * 60e3).toISOString() : null;
      else if (e.due_at) {
        if (e.keep_time && t.due_at) { const nd = new Date(e.due_at), od = new Date(t.due_at), loc = x => new Date(x.getTime() + 4 * 3600e3);
          const a = loc(nd), b = loc(od); to = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate(), b.getUTCHours(), b.getUTCMinutes()) - 4 * 3600e3).toISOString(); }
        else to = e.due_at;
      }
    }
    if (to && (e.set?.all_day ?? t.all_day)) to = endOfDay(to);
    if (to && t.due_at && +new Date(to) === +new Date(t.due_at)) to = null;   // the same time is no move
    return { id: t.id, title: t.title, from: t.due_at ? new Date(t.due_at).toISOString() : null, to, ...(t.ping && { ping: true }), ...(t.all_day && { all_day: true }), ...(t.series_id && t.rule && { series: true }) };
  });
}

// what stands on a card, so a later "make it an hour later" can give the whole card back
const isJob = x => !['reminder', 'program'].includes(x.kind);
const programLine = (p, lang) => { const day = d => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d + 'T00:00Z')); return `🗓 ${day(p.start_day)} – ${day(p.end_day)}${p.start_time ? ` · ${p.start_time}${p.end_time ? '–' + p.end_time : ''}` : ''}`; };
const draftFacts = p => !p ? '' : p.kind === 'program' ? `program ${JSON.stringify(programFields(p))}` : p.items ? p.items.slice(0, 20).map(x => `${p.action || p.kind} "${x.title}"${x.to ? ` to ${localIso(new Date(x.to)).slice(0, 16)}` : ''}`).join('; ') + (p.set ? ` ${JSON.stringify(p.set)}` : '') + (p.scope ? ` (${p.scope} of the repeating task)` : '') : [p.duration_min ? `${p.duration_min} min` : '', p.priority && p.priority !== 'normal' ? `priority ${p.priority}` : '', p.description ? `notes: ${String(p.description).slice(0, 400)}` : '',
  p.all_day ? 'all day' : '', p.repeat ? `repeats ${JSON.stringify(p.repeat)}` : '', p.color ? `color ${p.color}` : '', p.energy != null ? `energy ${p.energy}` : '', p.subtasks?.length ? `subtasks: ${p.subtasks.join('; ')}` : '', ...remindersOf(p).map(r => `reminder ${new Date(+new Date(r.remind_at) + 4 * 3600e3).toISOString().slice(0, 16)}+04:00${r.repeat ? ` ${JSON.stringify(r.repeat)}` : ''}`)].filter(Boolean).join(' | ');
// newest first in, oldest first out; as much of the conversation as fits
function fitHistory(rows, max = 14000) {
  let left = max;
  return rows.map(r => ({ who: r.sender === 'ai' ? 'Leyla' : 'Manager', at: r.created_at, text: [r.body.slice(0, 1500), draftFacts(r.proposal)].filter(Boolean).join(' | '),
    state: { pending: r.proposal?.kind === 'edit' ? 'change of an open task, not applied yet' : 'draft, not saved yet', confirmed: 'saved by the user', rejected: 'discarded' }[r.proposal_state] })).filter(h => (left -= h.text.length + 40) > 0).reverse();
}
// "do these three on other days" is one card with three moves, not three cards
function oneMove(drafts) {
  const moves = drafts.filter(d => d.kind === 'edit' && d.action === 'shift' && !d.need);
  if (moves.length < 2) return drafts;
  const last = new Map(moves.flatMap(e => e.task_ids.map(id => [id, e])));   // the same task twice: the later one counts
  const parts = moves.map(e => ({ ...e, task_ids: e.task_ids.filter(id => last.get(id) === e) }));
  const { shift_minutes, due_at, ...first } = moves[0];
  if (new Set(moves.map(e => e.scope || 'one')).size > 1) return drafts;
  return drafts.flatMap(d => (d === moves[0] ? [{ ...first, moves: parts }] : moves.includes(d) ? [] : [d]));
}
async function draftCards(co, members, uid, body, batch, log, image = null, lang = 'az', chat_id = null, heard = null) {
  const T = chatText(lang);
  let cfg = (await aiConfig(co)) || envConfig();
  if (cfg && heard) cfg = { ...cfg, heard };
  const { tasks, history, lastPick, pings, programs } = await tx(uid, async c => ({
    programs: await listPrograms(c, uid, co),
    tasks: await openTasks(c, uid, co),
    // this conversation, so "Nəyi xatırladım?" → "hesabatı" is read together with the request; without one, the last two hours
    history: fitHistory((await c.query(`select sender, body, proposal, proposal_state, created_at from messages where company_id=$1 and user_id=$2 and id <> $3 and chat_id is $5 and created_at > $4
      and body is not null and kind <> 'system' order by created_at desc, coalesce(CAST(json_extract(proposal,'$.batch_i') AS INTEGER), -1) desc limit 60`, [co, uid, batch, chat_id ? '' : nowIso(-2 * 3600e3), chat_id])).rows),
    pings: (await c.query(`select coalesce(r.series, r.id) as id, max(r.user_id=$1) as mine, r.task_id, r.note, max(r.nag) as nag, max(r.sound) as sound, min(r.remind_at) as remind_at, max(r.remind_at) as last, count(distinct r.remind_at) as n, t.title as task_title from reminders r left join tasks t on t.id=r.task_id
      where r.sent_at is null and (r.user_id=$1 or t.company_id=$2) and ${NEAREST} group by coalesce(r.series, r.id) order by mine desc, remind_at limit 200`, [uid, co])).rows,
    // whom this sender assigned most recently, per person: picks the usual one of two people with the same name
    lastPick: new Map((await c.query(`select a.user_id, max(a.created_at) at from task_assignees a join tasks t on t.id=a.task_id
      where t.company_id=$1 and a.assigned_by=$2 group by a.user_id`, [co, uid])).rows.map(r => [r.user_id, +new Date(r.at)])),
  }));
  if (cfg && programs.length) cfg = { ...cfg, programs };
  const seen = new Set(tasks.map(t => t.id)), saved = pings.filter(r => r.mine || seen.has(r.task_id));
  const folded = foldSeries(tasks).slice(0, 80);
  const drafts = onlyThem(oneMove(await parseMessage(body, members, uid, log, cfg, folded, history, image && { mime: image.mime, data: image.data }, lang, saved)), body, uid, tasks, members);   // outside the transaction: may take seconds
  const movable = [...tasks, ...saved.filter(r => !r.task_id).map(r => ({ id: r.id, title: String(r.note || '').split('\n')[0] || T.ping, due_at: r.remind_at, ping: true }))];
  const cards = drafts.filter(d => d.kind !== 'reply'), n = cards.length;
  return tx(uid, async c => {
    const out = [];
    // "make it 17:00": the corrected cards take the place of the unsaved ones from the previous turn
    let replaces = [];
    if (drafts.some(d => d.replaces_draft)) {
      const prev = (await c.query("select json_extract(proposal,'$.batch') b from messages where company_id=$1 and user_id=$2 and chat_id is $3 and proposal_state='pending' and coalesce(json_extract(proposal,'$.kind'),'reminder') in ('reminder','program') order by created_at desc limit 1", [co, uid, chat_id])).rows[0]?.b;
      if (prev) replaces = (await c.query("update messages set proposal_state='rejected' where user_id=$1 and proposal_state='pending' and json_extract(proposal,'$.batch')=$2 returning id", [uid, prev])).rows.map(r => r.id);
    }
    for (const draft of drafts) {
      const i = cards.indexOf(draft);
      if (draft.kind === 'edit') {
        const items = (draft.moves || [draft]).flatMap(e => editPlan(e, movable)).filter(x => draft.action !== 'shift' || (x.to && x.to !== x.from));
        // a second try at the same change takes the place of the first one, if that was not applied yet
        const old = items.length ? (await c.query("select id, proposal from messages where company_id=$1 and user_id=$2 and chat_id is $3 and proposal_state='pending' and json_extract(proposal,'$.kind')='edit' and json_extract(proposal,'$.batch') <> $4", [co, uid, chat_id, batch])).rows
          .filter(m => m.proposal.items.every(x => items.some(y => y.id === x.id))).map(m => m.id) : [];
        for (const id of old) await c.query("update messages set proposal_state='rejected' where id=$1", [id]);
        const proposal = { kind: 'edit', action: draft.action, items, ...(draft.set && { set: draft.set }), ...(items.some(x => x.series) && { scope: draft.scope || 'one' }), ...(old.length && { replaces: old }), source: draft.source, model: draft.model, ai_error: draft.ai_error, batch, batch_i: i, batch_n: n };
        if (!items.length && drafts.some(d => d.kind === 'reply')) continue;   // the model already said why
        const what = items.length ? T.edit(items.length, draft.action, shiftLabel(draft.shift_minutes, lang)) : draft.need === 'when' ? T.needWhen : T.noMatch;
        out.push(await say(c, co, uid, what, { chat_id, ...(items.length && { proposal }) }));
        continue;
      }
      if (draft.kind === 'reply') { out.push(await say(c, co, uid, draft.text, { chat_id })); continue; }
      if (draft.kind === 'program') {
        out.push(await say(c, co, uid, `${T.programReady}: “${draft.title}”\n${programLine(draft, lang)}${n === 1 ? '\n' + T.confirm : ''}`, { chat_id, proposal: { ...draft, ...(replaces.length && { replaces }), batch, batch_i: i, batch_n: n } }));
        continue;
      }
      if (image) draft.from_image = true;
      draft.ambiguous ||= [];
      for (const a of draft.ambiguous) {   // two "Nurlan"s: take the one this sender assigned last; the card still lets them switch
        const best = a.ids.filter(id => lastPick.has(id)).sort((x, y) => lastPick.get(y) - lastPick.get(x))[0];
        if (best) { a.picked = best; if (!draft.assignee_ids.includes(best)) draft.assignee_ids.push(best); }
      }
      const ping = draft.kind === 'reminder', of = ping && draft.task_id ? tasks.find(t => t.id === draft.task_id) : null;
      if (ping) Object.assign(draft, { task_id: of?.id || null, task_title: of?.title || null });
      if (!draft.assignee_ids.length && !draft.ambiguous.length) draft.assignee_ids = of?.assignee_ids?.length ? of.assignee_ids : [uid];   // nobody named: the people of that task, else me
      Object.assign(draft, { ...(replaces.length && { replaces }), batch, batch_i: i, batch_n: n, icon: draft.icon || (ping && taskIcon(draft.title) === '✅' ? '🔔' : taskIcon(draft.title)), ...(!ping && { conflicts: conflictsOf(draft, tasks, members) }) });
      const names = draft.assignee_ids.map(id => members.find(m => m.id === id)?.full_name);
      const ask = draft.ambiguous.map(a => a.picked ? T.lastPick(a.name, members.find(m => m.id === a.picked)?.full_name) : T.many(a.name, a.ids.length)).join(' ');
      const head = ping ? T.pingReady : cards.filter(isJob).length > 1 ? T.nth(cards.slice(0, i + 1).filter(isJob).length, cards.filter(isJob).length) : T.ready;
      out.push(await say(c, co, uid, `${head}: “${draft.title}”${names.length ? ' → ' + names.join(', ') : ''}\n${whenLine(draft, lang)}${ask || n === 1 ? '\n' + (ask || T.confirm) : ''}`, { proposal: draft, chat_id }));
    }
    return out;
  });
}

// L-025: the assignee already has an open task within an hour of this one, or the two lengths overlap
const CONFLICT_MIN = 60;
function conflictsOf(d, tasks, members) {
  if (!d.due_at || d.all_day) return [];
  const at = new Date(d.due_at).getTime(), end = at + (cleanDuration(d.duration_min) || 0) * 60e3, out = [];
  for (const t of tasks) {
    if (!t.due_at || t.all_day) continue;
    const ts = new Date(t.due_at).getTime(), te = ts + (t.duration_min || 0) * 60e3;
    if (Math.abs(ts - at) >= CONFLICT_MIN * 60e3 && !(ts < end && at < te)) continue;
    for (const u of d.assignee_ids) if ((t.assignee_ids || []).includes(u))
      out.push({ user_id: u, name: members.find(m => m.id === u)?.full_name || '', task_id: t.id, title: t.title, due_at: new Date(t.due_at).toISOString() });
  }
  return out.slice(0, 3);
}

// keyword icon when the AI gave none (rules, old drafts)
const ICONS = [[/hesabat|report|rapor|отч/i, '📊'], [/zəng|zeng|call|(?<!\p{L})ara(?!\p{L})|звон/iu, '📞'], [/anbar|ambar|depo|sayım|stok|склад/i, '📦'], [/iclas|toplant|meeting|görüş|встреч|совещ/i, '👥'],
  [/kassa|pul|ödəniş|odenis|bank|kiray|maaş|cash|оплат/i, '💰'], [/təmiz|temiz|yığış|clean|убор/i, '🧹'], [/imtahan|sertifikat|təlim|exam|training|экзам/i, '🎓'], [/çatdır|catdir|deliver|достав/i, '🚚'], [/göndər|gonder|gönder|отправ/i, '✉️'], [/vitrin|mağaza|magaza|store|витрин/i, '🛍️']];
const taskIcon = t => (ICONS.find(([re]) => re.test(t || '')) || [, '✅'])[1];
// turn one pending draft message into a task (+ assignees, reminders)
async function confirmDraft(c, m, edits, uid, req) {
  if (m.proposal?.kind === 'edit') return applyEdit(c, m, edits, uid, req);
  if (m.proposal?.kind === 'program') {
    const { kind: _k, batch: _b, ...changes } = edits || {}, p = await createProgram(c, req, m.company_id, { ...m.proposal, ...changes });
    await c.query("update messages set proposal_state='confirmed', proposal=$2 where id=$1", [m.id, { ...m.proposal, ...p, id: undefined, program_id: p.id }]);
    return { program: p };
  }
  // the card may edit title, people, due time and reminders; what it is and which task it belongs to come from the saved draft
  const { lang: _lang, as, kind: _kind, task_id: _task, remind_at, repeat, task_repeat, instead: _instead, ...changes } = edits || {};
  const d = { ...m.proposal, ...changes };
  const first = remindersOf(m.proposal)[0];
  d.reminders = 'reminders' in changes ? cleanReminders(changes.reminders)
    : remind_at === undefined && repeat === undefined ? remindersOf(m.proposal)
    : cleanReminders([{ remind_at: remind_at === undefined ? first?.remind_at : remind_at, repeat: repeat === undefined ? first?.repeat : repeat }]);   // a page opened before the update
  // the rule of a repeating task is a field of its own; `repeat` beside remind_at belongs to reminders
  d.repeat = d.kind === 'reminder' || m.proposal.remind_at ? null : task_repeat === undefined ? m.proposal.repeat : task_repeat;
  delete d.remind_at;
  if (d.kind === 'reminder') delete d.repeat;
  if (d.kind === 'reminder' && as === 'task') {   // "make it a task": it is due when the last ping comes
    const last = d.reminders.flatMap(r => repeatTimes(r.remind_at, r.repeat)).sort((a, b) => b - a)[0];
    Object.assign(d, { kind: undefined, task_title: undefined, due_at: changes.due_at || last?.toISOString() || null });
  }
  if (!d.title) throw fail(400, 'title required');
  if (!d.assignee_ids?.length) throw fail(400, `“${d.title}”: pick at least one person`);
  if (d.kind === 'reminder') {
    if (d.task_id) {
      const st = (await c.query('select status from tasks where id=$1 and company_id=$2', [d.task_id, m.company_id])).rows[0]?.status;
      if (!st || ['done', 'cancelled'].includes(st)) throw fail(400, 'Bu tapşırıq bağlanıb, ona xatırlatma qoymaq olmaz');
      await taskCompany(c, uid, d.task_id);
    }
    if (d.assignee_ids.length > 50) throw fail(400, 'too many people');
    const note = [d.title, d.description].filter(Boolean).join('\n').slice(0, 500);
    // the same words for the same person at the same minute would only ring twice ("aynı saatte her gün olsun" after a single one)
    const before = d.task_id ? [] : (await c.query('select id, user_id, remind_at, note from reminders where created_by=$1 and task_id is null and sent_at is null and coalesce(series, id) not like $2', [uid, 'program:%'])).rows.filter(r => norm(String(r.note || '').split('\n')[0]) === norm(d.title));
    d.reminders = await saveReminders(c, { list: d.reminders, users: d.assignee_ids, co: m.company_id, taskId: d.task_id || null, note, uid, personal: true });
    if (before.length) {
      const old = new Set(before.map(r => r.id)), key = r => r.user_id + +new Date(r.remind_at);
      const now = new Set((await c.query('select id, user_id, remind_at from reminders where created_by=$1 and task_id is null and sent_at is null', [uid])).rows.filter(r => !old.has(r.id)).map(key));
      for (const r of before) if (now.has(key(r))) await c.query('delete from reminders where id=$1', [r.id]);
    }
    if (!d.reminders.length) throw fail(400, PAST);
    if (d.instead) await c.query('delete from reminders where coalesce(series, id)=$1 and user_id=$2 and task_id is null and sent_at is null', [d.instead, uid]);
    await c.query("update messages set proposal_state='confirmed', proposal=$2 where id=$1", [m.id, d]);
    return { reminder: true, d };
  }
  let pr = (await c.query("select id from projects where company_id=$1 and name='Ümumi' limit 1", [m.company_id])).rows[0];
  if (!pr) pr = (await c.query("insert into projects(id,company_id,name,created_by) values ($1,$2,'Ümumi',$3) returning id", [uuid(), m.company_id, uid])).rows[0];
  for (const u of d.assignee_ids) await assertUserInCompany(c, m.company_id, u);
  d.subtasks = cleanSubtasks(d.subtasks);   // L-024: list items become steps
  const rule = d.due_at ? cleanRule(d.repeat) : null, all_day = Boolean(d.all_day && d.due_at);
  if (all_day) d.due_at = endOfDay(d.due_at);
  Object.assign(d, { all_day, repeat: rule });
  const x = { uid, company_id: m.company_id, project_id: pr.id, title: d.title, description: d.description || null, priority: d.priority || 'normal', due_at: d.due_at || null, duration_min: d.duration_min,
    icon: cleanIcon(d.icon) || taskIcon(d.title), color: cleanColor(d.color), energy: cleanEnergy(d.energy), all_day, assignees: d.assignee_ids, subtasks: d.subtasks };
  let t;
  if (rule) {   // a repeating task: every occurrence gets the reminders at the same distance
    const made = await createSeries(c, { ...x, alarms: alarmsFrom(d.reminders, d.due_at), remind_creator: !d.only_them }, rule);
    if (!made.length) throw fail(400, 'Bu təkrar qaydası heç bir günə düşmür');
    t = made[0]; d.due_at = t.due_at;
  } else {
    t = await insertTask(c, x);
    // the reminders asked for on the card, up to 60 pings each (L-040); a task without them has none
    d.reminders = await saveReminders(c, { list: d.reminders, users: d.only_them ? d.assignee_ids : [uid, ...d.assignee_ids], co: m.company_id, taskId: t.id, note: d.title, uid });
  }
  await c.query("update messages set proposal_state='confirmed', proposal=$2 where id=$1", [m.id, { ...d, task_id: t.id }]);
  return { t, d };
}

// the fields of a change card, saved the same way as from the task window; scope: which days of a repeating task
async function updateTask(c, req, id, set, ctx, scope) {
  const { no_date, repeat, ...rest } = set;
  if (no_date) rest.due_at = null;
  if (Object.keys(rest).length) await changeTask(c, req, id, rest, ctx, scope);
  if (repeat !== undefined) await setRule(c, id, ctx.uid, repeat);
}

// apply a confirmed change card; the card may untick tasks (edits.ids). Employees change only tasks they created or hold.
async function applyEdit(c, m, edits, uid, req) {
  const p = m.proposal, keep = Array.isArray(edits?.ids) ? new Set(edits.ids) : null;
  const items = p.items.filter(x => !keep || keep.has(x.id));
  if (!items.length) throw fail(400, 'heç bir tapşırıq seçilməyib');
  const role = (await memberOf(c, uid, m.company_id))?.role, scope = SCOPES.includes(edits?.scope) ? edits.scope : p.scope || 'one';
  const done = [], ctx = { co: m.company_id, role, uid };
  for (const x of items) {
    if (x.ping) {   // a reminder that stands on its own
      const rows = (await c.query('select id, remind_at from reminders where coalesce(series, id)=$1 and user_id=$2 and task_id is null and sent_at is null', [x.id, uid])).rows;
      if (!rows.length) continue;
      if (p.action === 'cancel') { for (const r of rows) await c.query('delete from reminders where id=$1', [r.id]); await alarmsDropped(c, x.id, uid); }
      else if (p.action === 'shift' && x.to) for (const r of rows) await c.query('update reminders set remind_at=$2 where id=$1', [r.id, new Date(+new Date(r.remind_at) + (+new Date(x.to) - +new Date(x.from))).toISOString()]);
      else continue;
      done.push(x); continue;
    }
    const co = await taskCompany(c, uid, x.id).catch(() => null);
    if (co !== m.company_id) continue;
    if (role === 'employee' && !(await c.query("select 1 from tasks t where t.id=$1 and (t.created_by=$2 or exists (select 1 from task_assignees a where a.task_id=t.id and a.user_id=$2 and a.state='active'))", [x.id, uid])).rowCount) continue;
    if ((await c.query('select status from tasks where id=$1', [x.id])).rows[0]?.status === 'cancelled') continue;
    if (p.action === 'shift' && x.to) await changeTask(c, req, x.id, { due_at: x.to, postpone: true }, ctx, scope);
    else if (p.action === 'update') await updateTask(c, req, x.id, p.set || {}, ctx, scope);
    else if (p.action === 'cancel') await changeTask(c, req, x.id, { status: 'cancelled' }, ctx, scope);
    else if (p.action === 'complete') await changeTask(c, req, x.id, { status: 'done' }, ctx);
    else continue;
    done.push(x);
  }
  if (!done.length) throw fail(403, 'Bu tapşırıqları dəyişməyə icazəniz yoxdur');
  await c.query("update messages set proposal_state='confirmed', proposal=$2 where id=$1", [m.id, { ...p, items: done, ...(p.scope && { scope }) }]);
  return { t: { title: chatText(edits?.lang).done(done.length, p.action) }, d: {}, edited: done };
}

const programSaid = (p, lang) => `${p.icon} ${chatText(lang).programSet(p.title)}\n${programLine(p, chatLang(lang))}`;
app.post('/messages/:id/confirm', async req => tx(req.uid, async c => {
  const m = (await c.query("select * from messages where id=$1 and user_id=$2 and proposal_state='pending'", [req.params.id, req.uid])).rows[0];
  if (!m) throw fail(404, 'no pending draft');
  const { t, d, edited, reminder, program } = await confirmDraft(c, m, req.body, req.uid, req);
  if (program) return { program, message: await say(c, m.company_id, req.uid, programSaid(program, req.body?.lang), { kind: 'system', chat_id: m.chat_id }) };
  if (reminder) return { reminders: d.reminders, message: await say(c, m.company_id, req.uid, `⏰ ${chatText(req.body?.lang).pingSet(d.title, d.task_title)}\n${whenLine(d, chatLang(req.body?.lang))}`, { kind: 'system', chat_id: m.chat_id }) };
  if (!edited) noteAssigned(req, t, d.assignee_ids, d);
  if (edited) return { edited, message: await say(c, m.company_id, req.uid, `✅ ${t.title}: ${edited.map(x => '“' + x.title + '”').join(', ')}`, { kind: 'system', chat_id: m.chat_id }) };
  const msg = await say(c, m.company_id, req.uid, `✅ ${chatText(req.body?.lang).created(t.title, d.subtasks?.length)}\n${whenLine(d, chatLang(req.body?.lang))}`, { kind: 'system', chat_id: m.chat_id });
  return { task: t, message: msg };
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const batchId = req => { if (!UUID.test(req.params.batch)) throw fail(404, 'not found'); return req.params.batch; };
// L-021: accept every pending card of one message at once; body.edits = { [messageId]: { title, assignee_ids, due_at, remind_at } }
app.post('/messages/batch/:batch/confirm', async req => tx(req.uid, async c => {
  const ms = (await c.query("select * from messages where user_id=$1 and proposal_state='pending' and json_extract(proposal,'$.batch')=$2 order by CAST(json_extract(proposal,'$.batch_i') AS INTEGER)", [req.uid, batchId(req)])).rows;
  if (!ms.length) throw fail(404, 'no pending drafts');
  const made = [];
  for (const m of ms) made.push(await confirmDraft(c, m, req.body?.edits?.[m.id], req.uid, req));
  const created = made.filter(x => x.t && !x.edited), pings = made.filter(x => x.reminder), changed = made.filter(x => x.edited);
  for (const x of created) noteAssigned(req, x.t, x.d.assignee_ids, x.d);
  const aIds = [...new Set(created.flatMap(x => x.d.assignee_ids || []))];
  const names = new Map(aIds.length ? (await c.query(`select id, full_name from profiles where id in (${aIds.map((_, i) => `$${i + 1}`).join(',')})`, aIds)).rows.map(r => [r.id, r.full_name]) : []);
  const lines = created.map(x => `• ${x.t.title}${x.d.assignee_ids?.length ? ' → ' + x.d.assignee_ids.map(id => names.get(id)).filter(Boolean).join(', ') : ''}\n   ${whenLine(x.d, chatLang(req.body?.lang))}`);
  const msg = await say(c, ms[0].company_id, req.uid, [created.length ? `✅ ${chatText(req.body?.lang).createdN(created.length)}\n${lines.join('\n')}` : '', ...made.filter(x => x.program).map(x => programSaid(x.program, req.body?.lang)), ...pings.map(x => `⏰ ${chatText(req.body?.lang).pingSet(x.d.title, x.d.task_title)}\n   ${whenLine(x.d, chatLang(req.body?.lang))}`), ...changed.map(x => `✅ ${x.t.title}`)].filter(Boolean).join('\n'), { kind: 'system', chat_id: ms[0].chat_id });
  return { tasks: created.map(x => x.t), message: msg };
}));

// L-021: drop the pending cards of one message and read it again.
// body.body (optional) = the request edited by the user ("Sorğunu düzəlt"); the photo, if any, is read again.
app.post('/messages/batch/:batch/regenerate', async req => {
  const edited = req.body?.body == null ? null : String(req.body.body).trim();
  if (edited !== null && !edited) throw fail(400, 'body required');
  if (edited && edited.length > MAX_TEXT) throw fail(400, `Mesaj çox uzundur (${edited.length}/${MAX_TEXT} simvol)`);
  const { co, members, src, image } = await tx(req.uid, async c => {
    let src = (await c.query("select * from messages where id=$1 and user_id=$2 and sender='user'", [batchId(req), req.uid])).rows[0];
    if (!src) throw fail(404, 'message not found');
    await c.query("update messages set proposal_state='rejected' where user_id=$1 and proposal_state='pending' and json_extract(proposal,'$.batch')=$2", [req.uid, src.id]);
    if (edited && edited !== src.body) src = (await c.query('update messages set body=$2 where id=$1 returning *', [src.id, edited])).rows[0];
    const img = src.has_image ? (await c.query('select mime, data from message_images where message_id=$1', [src.id])).rows[0] : null;
    return { co: src.company_id, members: await companyMembers(c, src.company_id), src, image: img && { mime: img.mime, data: Buffer.from(img.data).toString('base64') } };
  });
  const cards = await draftCards(co, members, req.uid, src.body, src.id, req.log, image, chatLang(req.body?.lang), src.chat_id);
  return edited ? [src, ...cards] : cards;
});

app.post('/messages/:id/reject', async req => tx(req.uid, async c => {
  const r = await c.query("update messages set proposal_state='rejected' where id=$1 and user_id=$2 and proposal_state='pending' returning company_id", [req.params.id, req.uid]);
  if (!r.rowCount) throw fail(404, 'no pending draft');
  return { ok: true };
}));

async function aiConfig(company) {
  const r = (await pool.query('select provider, base_url, api_key, model, effort from ai_settings where company_id=$1', [company])).rows[0];
  return r && (r.api_key || r.provider === 'openai') ? { ...r, api_key: decryptKey(r.api_key) } : null;
}
const mask = k => k ? (k.length > 12 ? k.slice(0, 7) + '…' + k.slice(-4) : '••••') : null;
async function requireRole(c, uid, company, roles) {
  const m = await memberOf(c, uid, company);
  if (!m) throw fail(404, 'not found');
  if (!roles.includes(m.role)) throw fail(403, 'Bu ayarı yalnız şirkət sahibi dəyişə bilər');
  return m;
}
// settings from the form, filling an empty key from the saved one
async function formConfig(company, b = {}) {
  b = { ...b, api_key: cleanKey(b.api_key) || undefined };
  const row = (await pool.query('select * from ai_settings where company_id=$1', [company])).rows[0];
  const saved = row ? { ...row, api_key: decryptKey(row.api_key) } : {};
  const det = detectProvider({ provider: b.provider || saved.provider, base_url: b.base_url ?? saved.base_url, api_key: b.api_key || saved.api_key });
  return { ...det, api_key: b.api_key || (b.clear_key ? null : saved.api_key) || null, model: (b.model ?? saved.model) || DEFAULT_MODEL[det.provider] || null,
    effort: EFFORTS.includes(b.effort ?? saved.effort) ? (b.effort ?? saved.effort) : null };
}

app.get('/companies/:id/ai', async req => tx(req.uid, async c => {
  await requireRole(c, req.uid, req.params.id, ['owner', 'manager']);
  const r = (await c.query('select provider, base_url, api_key, model, effort, updated_at from ai_settings where company_id=$1', [req.params.id])).rows[0];
  const env = envConfig();
  return { provider: r?.provider || 'anthropic', base_url: r?.base_url || '', model: r?.model || '', effort: r?.effort || '', key_masked: mask(decryptKey(r?.api_key)), has_key: !!r?.api_key,
           updated_at: r?.updated_at || null, active: r && (r.api_key || r.provider === 'openai') ? 'company' : env ? 'server' : 'rules',
           server_model: env?.model || null };
}));

app.put('/companies/:id/ai', async req => {
  await tx(req.uid, c => requireRole(c, req.uid, req.params.id, ['owner']));
  const cfg = await formConfig(req.params.id, req.body);
  await pool.query(`insert into ai_settings(company_id,provider,base_url,api_key,model,effort,updated_by,updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8)
    on conflict (company_id) do update set provider=excluded.provider, base_url=excluded.base_url, api_key=excluded.api_key, model=excluded.model, effort=excluded.effort, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    [req.params.id, cfg.provider, cfg.base_url, encryptKey(cfg.api_key), cfg.model, cfg.effort, req.uid, nowIso()]);
  return { ok: true, provider: cfg.provider, base_url: cfg.base_url, model: cfg.model, effort: cfg.effort, key_masked: mask(cfg.api_key) };
});

app.post('/companies/:id/ai/test', async req => {
  await tx(req.uid, c => requireRole(c, req.uid, req.params.id, ['owner']));
  const cfg = await formConfig(req.params.id, req.body);
  try {
    const r = await testModel(cfg);
    const models = await listModels(cfg).catch(() => []);   // step 4 of the wizard: offer what this key can use
    return { ...r, base_url: cfg.base_url, fixes: cfg.fixes, models };
  } catch (e) { return { ok: false, provider: cfg.provider, model: cfg.model, base_url: cfg.base_url, fixes: cfg.fixes, ...explainError(e, cfg, req.body?.lang) }; }
});

app.post('/companies/:id/ai/models', async req => {
  await tx(req.uid, c => requireRole(c, req.uid, req.params.id, ['owner']));
  const cfg = await formConfig(req.params.id, req.body);
  try { return { ok: true, models: await listModels(cfg, req.log) }; }
  catch (e) { return { ok: false, models: [], ...explainError(e, cfg, req.body?.lang) }; }
});

// steps for one job, suggested by the AI; nothing is saved here. { title, description?, hint?, have?: [titles], lang }
app.post('/ai/steps', async req => {
  const b = req.body || {}, lang = chatLang(b.lang), title = String(b.title || '').trim().slice(0, 300);
  if (!title) throw fail(400, 'title required');
  const cfg = (await aiConfig(await tx(req.uid, c => myCompany(c, req.uid)))) || envConfig();
  if (!cfg) throw fail(400, 'Süni intellekt qoşulmayıb. Ayarlardan qoşun.');
  try { return { steps: await suggestSteps(cfg, { title, description: String(b.description || '').slice(0, 2000), hint: String(b.hint || '').slice(0, 500), have: cleanSubtasks(b.have) }, lang) }; }
  catch (e) { req.log.warn({ err: e?.message }, 'step suggestions failed'); throw fail(502, chatText(lang).aiDown.trim() + ' ' + explainError(e, cfg, lang).error); }
});

// texts in the language of the reader. { texts: [..40], lang } -> { texts: [translation or null] }; what was translated once comes from the table
app.post('/translate', async req => {
  const list = req.body?.texts, lang = chatLang(req.body?.lang);
  if (!Array.isArray(list) || !list.length || list.length > 40 || list.some(t => typeof t !== 'string' || !t.trim() || t.length > 2000)) throw fail(400, 'texts required');
  const co = await tx(req.uid, c => myCompany(c, req.uid)), hash = list.map(t => createHash('sha256').update(t).digest('hex'));
  const known = new Map((await pool.query('select hash, text from translations where company_id=$1 and lang=$2 and hash in (select value from json_each($3))', [co, lang, JSON.stringify(hash)])).rows.map(r => [r.hash, r.text]));
  if (lang === 'az') list.forEach((t, i) => surelyAz(t) && known.set(hash[i], t));   // nothing to translate, also when an older answer reworded it
  const todo = [...new Set(hash)].filter(h => !known.has(h));
  if (todo.length) {
    const texts = todo.map(h => list[hash.indexOf(h)]);
    let out;
    // the free translator first; the company's AI, when there is one, only while that does not answer
    if (freeOn()) try {
      const spoken = (await pool.query('select distinct p.language from members m join profiles p on p.id=m.user_id where m.company_id=$1', [co])).rows.map(r => r.language).filter(Boolean);
      out = await translateFree(texts, lang, spoken);
    } catch (e) { req.log.warn({ err: e?.message }, 'free translation failed'); }
    if (!out) {
      const cfg = (await aiConfig(co)) || envConfig();
      if (!cfg) throw fail(503, 'Tərcümə hazırda işləmir. Bir azdan yenidən yoxlayın.');
      try { out = await translateTexts(cfg, texts, lang); }
      catch (e) { req.log.warn({ err: e?.message }, 'translation failed'); throw fail(502, chatText(lang).aiDown.trim() + ' ' + explainError(e, cfg, lang).error); }
    }
    for (const [i, h] of todo.entries()) if (out[i]) {
      known.set(h, out[i]);
      await pool.query('insert into translations(company_id, lang, hash, text) values ($1,$2,$3,$4) on conflict do nothing', [co, lang, h, out[i]]);
    }
  }
  return { texts: hash.map(h => known.get(h) ?? null) };
});

app.get('/push/key', async () => ({ publicKey: publicKey() }));
app.post('/push/subscribe', async req => {
  const b = req.body || {};
  if (!allowedEndpoint(b.endpoint) || !b.keys?.p256dh || !b.keys?.auth) throw fail(400, 'Bu brauzerin bildiriş ünvanı qəbul edilmir');
  await pool.query(`insert into push_subscriptions(user_id,endpoint,p256dh,auth,user_agent) values ($1,$2,$3,$4,$5)
    on conflict (endpoint) do update set user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth`,
    [req.uid, b.endpoint, b.keys.p256dh, b.keys.auth, String(req.headers['user-agent'] || '').slice(0, 200)]);
  return { ok: true };
});
app.post('/push/unsubscribe', async req => {
  await pool.query('delete from push_subscriptions where user_id=$1 and endpoint=$2', [req.uid, req.body?.endpoint]);
  return { ok: true };
});
app.post('/push/test', async req => ({ sent: await pushToUser(pool, req.uid, { title: 'Tasker', body: 'Bildirişlər işləyir ✓', tag: 'test', url: '/' }, req.log) }));

async function requireAnyOwner(req) {
  const co = await tx(req.uid, c => myCompany(c, req.uid));
  await tx(req.uid, async c => {
    await requireRole(c, req.uid, co, ['owner']);
    if (await guestOf(c, req.uid) && await hasOwner(c)) throw fail(403, 'WhatsApp-ı idarə etmək üçün hesabınızla daxil olun.');
  });
}
app.get('/whatsapp/status', async req => {
  await requireAnyOwner(req);
  return wa.getStatus();
});
app.post('/whatsapp/connect', async req => {
  await requireAnyOwner(req);
  return wa.connect();
});
app.post('/whatsapp/disconnect', async req => {
  await requireAnyOwner(req);
  return wa.disconnect();
});
app.post('/whatsapp/test', async req => {
  await requireAnyOwner(req);
  const ph = cleanPhone(req.body?.phone);
  const text = String(req.body?.text || 'Tasker WhatsApp bildirişi işləyir ✓');
  if (!ph) throw fail(400, 'Telefon nömrəsi düzgün deyil');
  const sent = await wa.sendText(ph, text);
  if (!sent) throw fail(400, 'WhatsApp qoşulmayıb');
  return { ok: true };
});
app.post('/whatsapp/document', async req => {
  await requireAnyOwner(req);
  const ph = cleanPhone(req.body?.phone);
  const fileName = String(req.body?.fileName || 'report.txt').replace(/[^\w.\-]/g, '_');
  const caption = String(req.body?.caption || '');
  const mimetype = String(req.body?.mimetype || '');
  const buf = req.body?.data
    ? Buffer.from(String(req.body.data), 'base64')
    : Buffer.from(String(req.body?.content || ''), 'utf8');
  if (!ph) throw fail(400, 'Telefon nömrəsi düzgün deyil');
  const sent = await wa.sendDocument(ph, buf, fileName, caption, mimetype);
  if (!sent) throw fail(400, 'WhatsApp qoşulmayıb');
  return { ok: true, fileName };
});

let delivering = false;
async function deliverReminders() {
  if (delivering) return;
  delivering = true;
  try {
    const now = nowIso(), day = nowIso(-DAY_MS);
    const DUE = 'sent_at is null and remind_at <= $1', AGAIN = 'nag=1 and acked_at is null and ring_at <= $1 and sent_at > $2';
    if (!(await pool.query(`select 1 from reminders where (${DUE}) or (${AGAIN}) limit 1`, [now, day])).rowCount) return;
    const COLS = `select r.*, t.company_id, t.title as task_title, t.status as task_status, b.full_name as by_name, b.language as by_language, u.language, u.phone, u.full_name as user_name
      from reminders r left join tasks t on t.id=r.task_id left join profiles b on b.id=r.created_by left join profiles u on u.id=r.user_id`;
    const rings = [], silent = [];
    // everything is written first and sent after the commit: a failed save can neither ring twice nor be lost
    await tx(null, async c => {
      const companyOf = async r => r.company_id || (await c.query("select company_id from members where user_id=$1 order by (role='owner') desc limit 1", [r.user_id])).rows[0]?.company_id;
      const closed = r => ['done', 'cancelled'].includes(r.task_status);
      const due = (await c.query(`${COLS} where r.sent_at is null and r.remind_at <= $1 order by r.remind_at limit 200`, [now])).rows;
      const latest = new Map(due.map(r => [r.user_id + (r.series || r.id), r.id]));   // after a pause of the server a series rings once, not once per missed hour
      for (const r of due) {
        if (closed(r) || latest.get(r.user_id + (r.series || r.id)) !== r.id) { await c.query('update reminders set sent_at=$2, acked_at=$2 where id=$1', [r.id, now]); continue; }
        await c.query('update reminders set sent_at=$2, rang=1, ring_at=$3 where id=$1', [r.id, now, r.nag ? nowIso(RING_MS) : null]);
        // which task it belongs to (unless the text already says so) and, for a ping from somebody else, who set it
        const ping = chatText(chatLang(r.language)).ping;   // in the language of the person who gets it
        const text = [r.note || r.task_title || ping, r.task_title && !r.note?.includes(r.task_title) ? `📋 ${r.task_title}` : '', !r.task_id && r.created_by !== r.user_id && r.by_name ? `— ${r.by_name}` : ''].filter(Boolean).join('\n');
        const co = await companyOf(r);
        if (co) await say(c, co, r.user_id, `⏰ ${ping}: ${text}`, { kind: 'system' });
        rings.push({ r, ping, text, n: 1 });
      }
      for (const r of (await c.query(`${COLS} where r.nag=1 and r.acked_at is null and r.ring_at <= $1 and r.sent_at > $2 order by r.ring_at limit 200`, [now, day])).rows) {
        if (closed(r)) { await c.query('update reminders set acked_at=$2, ring_at=null where id=$1', [r.id, now]); continue; }
        if (r.rang >= RING_MAX) {   // nobody answers: whoever set it for them should know
          await c.query('update reminders set ring_at=null where id=$1', [r.id]);
          if (r.created_by === r.user_id) continue;
          const text = `🔕 ${chatText(chatLang(r.by_language)).noAnswer(r.user_name, (r.note || r.task_title || '').split('\n')[0])}`, co = await companyOf(r);
          if (co && await memberOf(c, r.created_by, co)) { await say(c, co, r.created_by, text, { kind: 'system' }); silent.push({ uid: r.created_by, text, id: r.id }); }
          continue;
        }
        await c.query('update reminders set rang=rang+1, ring_at=$2 where id=$1', [r.id, nowIso(RING_MS)]);
        rings.push({ r, ping: chatText(chatLang(r.language)).ping, text: r.note || r.task_title || '', n: r.rang + 1 });
      }
    });
    for (const { r, ping, text, n } of rings) {
      const T = chatText(chatLang(r.language));
      emitToUser(r.user_id, 'alarm', { ...ringOf(r), n });
      pushToUser(pool, r.user_id, { title: `⏰ ${ping}`, body: text, tag: 'ring-' + (r.task_id || r.series || r.id), url: '/', ring: ringToken(r), stay: true, silent: r.sound === 'silent',
        actions: [{ action: 'snooze', title: T.ringLater }, r.task_id ? { action: 'done', title: T.ringDone } : { action: 'ok', title: T.ringOk }] }, app.log, { TTL: 4 * 3600, urgency: 'high' }).catch(() => {});
      // the phone messenger is not flooded: the first ring and one more
      if (r.phone && (n === 1 || n === 3)) wa.sendText(r.phone, `⏰ ${ping}: ${text}`).catch(e => app.log.warn(`WhatsApp reminder failed: ${e?.message || e}`));
    }
    for (const x of silent) {
      emitToUser(x.uid, 'assigned', { title: x.text, body: '' });
      pushToUser(pool, x.uid, { title: 'Tasker', body: x.text, tag: 'silent-' + x.id, url: '/' }, app.log).catch(() => {});
    }
  } catch (e) { app.log.error(e, 'reminder worker'); } finally { delivering = false; }
}
setInterval(deliverReminders, Number(process.env.REMINDER_POLL_MS || 5_000));

// L-043: once a day at REPLAN_HOUR (Baku, default 9; -1 = off) everyone with overdue tasks gets one Replan card in chat + a push
const REPLAN_HOUR = Number(process.env.REPLAN_HOUR ?? 9);
let replanDay = null;
async function replanPrompts() {
  const b = new Date(Date.now() + 4 * 3600e3), day = b.toISOString().slice(0, 10);
  if (REPLAN_HOUR < 0 || b.getUTCHours() < REPLAN_HOUR || replanDay === day) return;
  try {
    const since = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()) - 4 * 3600e3).toISOString();
    const now = nowIso();
    const people = (await pool.query(`select m.company_id, m.user_id from members m where exists (select 1 from tasks t where t.company_id=m.company_id and t.due_at < $2 and ${LAST_MISSED}
        and t.parent_task_id is null and t.status in ('todo','in_progress','review'))
      and not exists (select 1 from messages x where x.user_id=m.user_id and x.company_id=m.company_id and json_extract(x.proposal,'$.kind')='replan' and x.created_at >= $1)`, [since, now])).rows;
    for (const p of people) {
      const msg = await tx(null, c => replanCard(c, p.company_id, p.user_id, false));
      if (msg) pushToUser(pool, p.user_id, { title: '🔁 Gecikmiş tapşırıqlar', body: `${msg.proposal.items.length} tapşırıq üçün qərar lazımdır`, tag: 'replan', url: '/' }, app.log).catch(() => {});
    }
    replanDay = day;
  } catch (e) { app.log.error(e, 'replan worker'); }
}
setInterval(replanPrompts, 60_000);

// repeating tasks: keep the days ahead filled
const fillSeries = () => tx(null, c => extendAll(c)).catch(e => app.log.error(e, 'series worker'));
await fillSeries();
setInterval(fillSeries, 3600e3);

// one-time migration: encrypt AI keys still stored as plaintext
for (const r of (await pool.query('select company_id, api_key from ai_settings where api_key is not null')).rows)
  if (!isEncrypted(r.api_key)) await pool.query('update ai_settings set api_key=$2 where company_id=$1', [r.company_id, encryptKey(r.api_key)]);

await initPush(pool, app.log);
await app.listen({ port: Number(PORT), host: '0.0.0.0' });
