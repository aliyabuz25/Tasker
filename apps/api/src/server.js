import Fastify from 'fastify';
import { Server as SocketIOServer } from 'socket.io';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import path from 'node:path';
import { createDb, uuid, nowIso } from './db.js';
import { createWhatsApp } from './whatsapp.js';
import { otpCode, hashOtp, verifyOtpHash, encryptKey, safeDecrypt as decryptKey, isEncrypted, sanitizePayload, createRateLimiter } from './security.js';
import { sttConfig, sttConfigs, transcribe, fixTranscript, STT_PRESETS } from './parse.js';
import { initPush, publicKey, pushToUser, allowedEndpoint } from './push.js';
import { parseMessage, repeatTimes, cleanRepeat, cleanSubtasks, cleanDuration, norm, detectProvider, envConfig, testModel, listModels, explainError, cleanKey, DEFAULT_MODEL } from './parse.js';

const { JWT_SECRET, PORT = 3000 } = process.env;
const SQLITE_PATH = process.env.SQLITE_PATH || (process.env.DATABASE_URL?.startsWith('sqlite:') ? process.env.DATABASE_URL.slice(7) : './data/leyla.sqlite');
if (!JWT_SECRET) { console.error('JWT_SECRET is required'); process.exit(1); }

const pool = createDb(SQLITE_PATH);
const tx = pool.tx;
const app = Fastify({ logger: true, bodyLimit: 12 * 1024 * 1024, trustProxy: true });
const authLimiter = createRateLimiter({ windowMs: 5 * 60e3, max: 15 });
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
  if (socket.data.uid) socket.join('user:' + socket.data.uid);
});
const emitToUser = (uid, event, payload) => {
  try { io.to('user:' + uid).emit(event, payload); } catch {}
};
const wa = createWhatsApp(path.join(path.dirname(path.resolve(SQLITE_PATH)), 'wa-auth'), app.log);

const fail = (code, msg) => Object.assign(new Error(msg), { statusCode: code });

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
  "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' ws: wss: http: https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

app.addHook('onSend', async (req, reply, payload) => {
  const p = req.url.split('?')[0];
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

app.addHook('preValidation', async (req) => {
  const p = req.url.split('?')[0];
  if (p === '/phpmyadmin' || p.startsWith('/phpmyadmin/')) {
    const ip = String(req.ip || '');
    const isLocal = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
    if (!isLocal && process.env.ALLOW_PUBLIC_ADMINER !== '1') {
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
  if (p === '/auth/request' || p === '/auth/verify' || p === '/auth/setup-admin') {
    const key = `${p}:${req.ip}:${normPhone(req.body?.phone)}`;
    if (!authLimiter(key)) throw fail(429, 'Çox sayda cəhd edildi. Bir neçə dəqiqə sonra yenidən yoxlayın.');
  }
});

app.setErrorHandler((err, req, reply) => {
  if (err.statusCode) return reply.code(err.statusCode).send({ error: err.message });
  if (err.code === 'ERR_SQLITE_ERROR' || /constraint failed/i.test(err.message || '')) return reply.code(400).send({ error: err.message });
  req.log.error(err); reply.code(500).send({ error: 'server error' });
});

const normPhone = p => String(p || '').replace(/[^\d+]/g, '');

app.get('/health', async () => ({ ok: true, service: 'leyla-api', db: 'sqlite' }));
const WEB_OUT = path.resolve(process.env.WEB_OUT_DIR || new URL('../../web/out', import.meta.url).pathname);
const HAS_NEXT = fs.existsSync(path.join(WEB_OUT, 'index.html'));
const UI = HAS_NEXT ? path.join(WEB_OUT, 'index.html') : new URL('../public/index.html', import.meta.url);
app.get('/', async (req, reply) => reply.type('text/html; charset=utf-8').send(fs.readFileSync(UI)));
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
  const row = (await pool.query("select count(*) as n from members where role='owner'")).rows[0];
  return { needs_setup: Number(row?.n || 0) === 0 };
});

app.post('/auth/setup-admin', async (req) => {
  const companyName = String(req.body?.company_name || '').trim();
  const fullName = String(req.body?.full_name || '').trim();
  const phone = normPhone(req.body?.phone);
  if (companyName.length < 2) throw fail(400, 'Şirkət adı düzgün deyil');
  if (fullName.length < 2) throw fail(400, 'Ad Soyad düzgün deyil');
  if (phone.length < 7) throw fail(400, 'Telefon nömrəsi düzgün deyil');

  const result = await tx(null, async (c) => {
    const owners = (await c.query("select count(*) as n from members where role='owner'")).rows[0];
    if (Number(owners?.n || 0) > 0) {
      throw fail(403, 'Sistem artıq qurulub. İlk admin qeydiyyatı birdəfəlikdir və bağlanıb.');
    }
    const uid = uuid();
    const cid = uuid();
    const user = (await c.query('insert into profiles(id, full_name, phone) values ($1, $2, $3) returning *', [uid, fullName, phone])).rows[0];
    const company = (await c.query('insert into companies(id, name) values ($1, $2) returning *', [cid, companyName])).rows[0];
    await c.query('insert into members(company_id, user_id, role) values ($1, $2, $3)', [cid, uid, 'owner']);
    await c.query('insert into projects(id, company_id, name, created_by) values ($1, $2, $3, $4)', [uuid(), cid, 'Ümumi', uid]);
    return { user, company };
  });

  return { token: jwt.sign({ sub: result.user.id }, JWT_SECRET, { expiresIn: '30d' }), ...result };
});

app.post('/auth/request', async (req) => {
  const phone = normPhone(req.body?.phone);
  if (phone.length < 7) throw fail(400, 'Telefon nömrəsi düzgün deyil');
  const owners = Number((await pool.query("select count(*) as n from members where role='owner'")).rows[0]?.n || 0);
  if (owners > 0 && process.env.ALLOW_SELF_SIGNUP !== '1') {
    const ex = (await pool.query('select id from profiles where phone=$1', [phone])).rows[0];
    if (!ex) throw fail(403, 'Bu nömrə sistemdə qeydiyyatdan keçməyib. Admin tərəfindən əlavə edilməlisiniz.');
  }
  const code = otpCode();
  const codeHash = hashOtp(phone, code);
  await pool.query(`insert into otp_codes(phone,code,expires_at) values ($1,$2,$3)
                    on conflict (phone) do update set code=excluded.code, expires_at=excluded.expires_at, attempts=0`, [phone, codeHash, nowIso(5 * 60e3)]);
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
  return { sent: true, via_whatsapp: true };
});

app.post('/auth/verify', async (req) => {
  const phone = normPhone(req.body?.phone), code = String(req.body?.code || '').trim();
  if (!/^\d{6}$/.test(code)) throw fail(401, 'Kod yanlışdır və ya vaxtı keçib. Yeni kod istəyin.');
  const o = (await pool.query('update otp_codes set attempts=attempts+1 where phone=$1 returning code, expires_at, attempts', [phone])).rows[0];
  if (!o || new Date(o.expires_at) < new Date() || o.attempts > 5 || !verifyOtpHash(phone, code, o.code)) {
    if (o && o.attempts >= 5) await pool.query('delete from otp_codes where phone=$1', [phone]);
    throw fail(401, 'Kod yanlışdır və ya vaxtı keçib. Yeni kod istəyin.');
  }
  await pool.query('delete from otp_codes where phone=$1', [phone]);
  const user = await tx(null, async c => {
    const ex = await c.query('select * from profiles where phone=$1', [phone]);
    if (ex.rows[0]) return ex.rows[0];
    const owners = Number((await c.query("select count(*) as n from members where role='owner'")).rows[0]?.n || 0);
    if (owners > 0 && process.env.ALLOW_SELF_SIGNUP !== '1') {
      throw fail(403, 'Bu nömrə sistemdə qeydiyyatdan keçməyib. Admin tərəfindən əlavə edilməlisiniz.');
    }
    const name = req.body?.full_name || phone;
    return (await c.query('insert into profiles(id, full_name, phone) values ($1, $2, $3) returning *', [uuid(), name, phone])).rows[0];
  });
  return { token: jwt.sign({ sub: user.id }, JWT_SECRET, { expiresIn: '30d' }), user };
});

app.addHook('preHandler', async (req) => {
  const path = req.url.split('?')[0];
  if (path === '/' || path.startsWith('/_next/') || path.startsWith('/avatars/') || path.startsWith('/health') || path.startsWith('/auth/') || path === '/push/key' || path === '/phpmyadmin' || path.startsWith('/phpmyadmin/') || STATIC[path]) return;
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
  user: (await c.query('select * from profiles where id=$1', [req.uid])).rows[0],
  companies: (await c.query('select c.id, c.name, m.role, m.branch_id from members m join companies c on c.id=m.company_id where m.user_id=$1', [req.uid])).rows,
})));

app.patch('/me', async req => tx(req.uid, async c =>
  (await c.query(`update profiles set full_name=coalesce($2,full_name), language=coalesce($3,language), timezone=coalesce($4,timezone) where id=$1 returning *`,
    [req.uid, req.body?.full_name, req.body?.language, req.body?.timezone])).rows[0]));

app.post('/companies', async req => tx(req.uid, async c => {
  const existingOwners = Number((await c.query("select count(*) as n from members where role='owner'")).rows[0]?.n || 0);
  if (existingOwners > 0) {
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
  const ph = normPhone(phone);
  if (!ph) throw fail(400, 'phone required');
  let p = (await c.query('select * from profiles where phone=$1', [ph])).rows[0];
  if (!p) p = (await c.query('insert into profiles(id,full_name,phone) values ($1,$2,$3) returning *', [uuid(), full_name || ph, ph])).rows[0];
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
  return { ok: true };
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
  let whatsapp_sent = false;
  try {
    await wa.sendText(target.phone, `${title}\n${subtitle}`);
    whatsapp_sent = true;
  } catch {}
  return { ok: true, user: target, whatsapp_sent, socket_sent: true };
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
  const durationMin = cleanDuration(b.duration_min);
  const status = ['todo', 'in_progress', 'review', 'done'].includes(b.status) ? b.status : 'todo';
  const priority = ['low', 'normal', 'high', 'urgent'].includes(b.priority) ? b.priority : 'normal';
  const subtasks = cleanSubtasks(b.subtasks);
  const repeat = !b.parent_task_id ? cleanRepeat(b.repeat) : null;
  const alarms = Array.isArray(b.alarms) ? b.alarms.slice(0, 6) : [];
  const dueDates = (repeat && b.due_at) ? repeatTimes(b.due_at, repeat) : [b.due_at || null];
  const created = [];

  for (const dueIso of dueDates) {
    const t = (await c.query(
      `insert into tasks(id,company_id,project_id,parent_task_id,title,description,status,priority,due_at,duration_min,created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *`,
      [uuid(), pr.company_id, b.project_id, b.parent_task_id || null, title, b.description || null, status, priority, dueIso, durationMin, req.uid]
    )).rows[0];
    await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'created',$3)", [t.id, req.uid, { title: t.title, duration_min: durationMin, repeat }]);
    for (const u of validAssignees) {
      await c.query('insert into task_assignees(id,task_id,user_id,assigned_by) values ($1,$2,$3,$4)', [uuid(), t.id, u, req.uid]);
    }
    for (const subTitle of subtasks) {
      await c.query(
        `insert into tasks(id,company_id,project_id,parent_task_id,title,status,priority,due_at,created_by)
         values ($1,$2,$3,$4,$5,'todo','normal',$6,$7)`,
        [uuid(), pr.company_id, b.project_id, t.id, subTitle, dueIso, req.uid]
      );
      await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'subtask_added',$3)", [t.id, req.uid, { title: subTitle }]);
    }
    if (dueIso && alarms.length) {
      const targetUsers = validAssignees.length ? validAssignees : [req.uid];
      const baseMs = new Date(dueIso).getTime();
      const cutoffMs = Date.now() - 60e3;
      for (const al of alarms) {
        const offsetMin = Number(al?.offset_min);
        if (!Number.isFinite(offsetMin) || offsetMin < -1440 || offsetMin > 1440) continue;
        const remindMs = baseMs + offsetMin * 60e3;
        if (remindMs <= cutoffMs) continue;
        const remindIso = new Date(remindMs).toISOString();
        const note = al?.label ? `${t.title} · ${String(al.label).slice(0, 60)}` : t.title;
        for (const u of targetUsers) {
          await c.query(
            'insert into reminders(id,task_id,user_id,created_by,note,remind_at) values ($1,$2,$3,$4,$5,$6)',
            [uuid(), t.id, u, req.uid, note, remindIso]
          );
        }
      }
      await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'reminder_set',$3)", [t.id, req.uid, { count: alarms.length }]);
    }
    created.push(t);
  }
  return created.length > 1 ? { ...created[0], created_count: created.length } : created[0];
}));

app.get('/tasks', async req => tx(req.uid, async c => {
  const { project_id = null, mine = null, parent = null } = req.query;
  return (await c.query(`
    select t.*, coalesce((select json_group_array(json_object('user_id',a.user_id,'name',p.full_name))
                          from task_assignees a join profiles p on p.id=a.user_id where a.task_id=t.id and a.state='active'),'[]') as assignees,
           (select count(*) from tasks s where s.parent_task_id=t.id and s.status <> 'cancelled') as sub_total,
           (select count(*) from tasks s where s.parent_task_id=t.id and s.status = 'done') as sub_done
      from tasks t join members m on m.company_id=t.company_id and m.user_id=$1
     where ${VISIBLE}
       and ($2 is null or t.project_id=$2)
       and ($3 is null or exists (select 1 from task_assignees a where a.task_id=t.id and a.user_id=$1 and a.state='active'))
       and (($4 is null and t.parent_task_id is null) or t.parent_task_id=$4)
     order by (t.due_at is null), t.due_at, t.created_at desc`, [req.uid, project_id, mine, parent])).rows;
}));

app.get('/tasks/:id', async req => tx(req.uid, async c => {
  await taskCompany(c, req.uid, req.params.id);
  const t = (await c.query('select * from tasks where id=$1', [req.params.id])).rows[0];
  t.assignees = (await c.query(`select a.user_id, p.full_name, a.state, a.handed_off_to, a.created_at, a.ended_at from task_assignees a join profiles p on p.id=a.user_id where a.task_id=$1 order by a.created_at`, [t.id])).rows;
  t.subtasks = (await c.query('select id,title,status,due_at from tasks where parent_task_id=$1 order by created_at', [t.id])).rows;
  return t;
}));

app.patch('/tasks/:id', async req => tx(req.uid, async c => {
  await taskCompany(c, req.uid, req.params.id);
  const b = req.body || {};
  const old = (await c.query('select * from tasks where id=$1', [req.params.id])).rows[0];
  const nextStatus = b.status ?? old.status;
  const nextDue = Object.prototype.hasOwnProperty.call(b, 'due_at') ? (b.due_at || null) : old.due_at;
  const nextDuration = b.duration_min != null ? cleanDuration(b.duration_min) : null;
  const completedAt = nextStatus !== old.status ? (nextStatus === 'done' ? nowIso() : null) : old.completed_at;
  const t = (await c.query(`update tasks set title=coalesce($2,title), description=coalesce($3,description), status=coalesce($4,status),
       priority=coalesce($5,priority), due_at=$6, updated_at=$7, completed_at=$8, duration_min=coalesce($9,duration_min) where id=$1 returning *`,
     [req.params.id, b.title, b.description, b.status, b.priority, nextDue, nowIso(), completedAt, nextDuration])).rows[0];
  if (t.status !== old.status) {
    await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'status_changed',$3)", [t.id, req.uid, { from: old.status, to: t.status }]);
    if (t.status === 'done' || t.status === 'cancelled') await c.query('delete from reminders where task_id=$1 and sent_at is null', [t.id]);
  }
  if (t.due_at !== old.due_at) await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'due_changed',$3)", [t.id, req.uid, { from: old.due_at, to: t.due_at }]);
  if (t.title !== old.title || t.description !== old.description || t.priority !== old.priority) await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'updated',$3)", [t.id, req.uid, { title: t.title, priority: t.priority }]);
  return t;
}));

app.post('/tasks/:id/assign', async req => tx(req.uid, async c => {
  const co = await taskCompany(c, req.uid, req.params.id);
  await assertUserInCompany(c, co, req.body?.user_id);
  await c.query('insert into task_assignees(id,task_id,user_id,assigned_by) values ($1,$2,$3,$4) on conflict do nothing', [uuid(), req.params.id, req.body.user_id, req.uid]);
  return { ok: true };
}));

app.delete('/tasks/:id/assign/:userId', async req => tx(req.uid, async c => {
  const co = await taskCompany(c, req.uid, req.params.id);
  const m = await memberOf(c, req.uid, co);
  if (!m || m.role === 'employee') throw fail(403, 'owner or manager only');
  const r = await c.query("update task_assignees set state='removed', ended_at=$3 where task_id=$1 and user_id=$2 and state='active'", [req.params.id, req.params.userId, nowIso()]);
  if (r.rowCount) {
    await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'unassigned',$3)", [req.params.id, req.uid, { user_id: req.params.userId }]);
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
  await c.query('insert into task_assignees(id,task_id,user_id,assigned_by) values ($1,$2,$3,$4) on conflict do nothing', [uuid(), req.params.id, req.body.to, req.uid]);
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

app.post('/reminders', async req => tx(req.uid, async c => {
  const b = req.body || {};
  const co = b.task_id ? await taskCompany(c, req.uid, b.task_id) : await myCompany(c, req.uid);
  const targetUser = b.user_id || req.uid;
  if (targetUser !== req.uid) await assertUserInCompany(c, co, targetUser);
  if (!b.remind_at) throw fail(400, 'remind_at required');
  return (await c.query('insert into reminders(id,task_id,user_id,created_by,note,remind_at) values ($1,$2,$3,$4,$5,$6) returning *',
    [uuid(), b.task_id || null, targetUser, req.uid, b.note || null, b.remind_at])).rows[0];
}));
app.get('/reminders', async req => tx(req.uid, async c =>
  (await c.query('select * from reminders where user_id=$1 and sent_at is null order by remind_at', [req.uid])).rows));

app.delete('/reminders/:id', async req => tx(req.uid, async c => {
  const r = await c.query('delete from reminders where id=$1 and user_id=$2', [req.params.id, req.uid]);
  if (!r.rowCount) throw fail(404, 'reminder not found');
  return { ok: true };
}));

const myCompany = async (c, uid) => {
  const co = (await c.query("select company_id from members where user_id=$1 order by (role='owner') desc limit 1", [uid])).rows[0];
  if (!co) throw fail(400, 'join or create a company first');
  return co.company_id;
};
const companyMembers = async (c, co) => (await c.query(
  `select p.id, p.full_name, b.name as branch from members m join profiles p on p.id=m.user_id left join branches b on b.id=m.branch_id where m.company_id=$1`, [co])).rows;
const say = (c, co, uid, body, extra = {}) => c.query(
  `insert into messages(id,company_id,user_id,sender,kind,body,proposal,proposal_state) values ($1,$2,$3,'ai',$4,$5,$6,$7) returning *`,
  [uuid(), co, uid, extra.kind || 'ai', body, extra.proposal || null, extra.proposal ? 'pending' : null]).then(r => r.rows[0]);

app.get('/messages', async req => tx(req.uid, async c =>
  (await c.query("select * from (select * from messages where user_id=$1 order by created_at desc limit 100) x order by created_at, (sender='ai'), coalesce(CAST(json_extract(proposal,'$.batch_i') AS INTEGER), -1)", [req.uid])).rows));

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
  const lang = /^(az|tr|ru|en)$/.test(req.body?.lang || '') ? req.body.lang : '';
  // member names as a hint, so Whisper spells "Nurlana", "Aysel" the way the company writes them
  const names = (await pool.query(`select distinct p.full_name n from members m join profiles p on p.id=m.user_id where m.company_id=$1 limit 60`, [co]).catch(() => ({ rows: [] }))).rows.map(r => r.n).filter(Boolean);
  const VOCAB = { az: 'Tapşırığı tapşır, xatırlat, hesabat, anbar, filial, çərşənbə, sabah, saat. ', tr: 'Görev ata, hatırlat, rapor, depo, şube. ', ru: 'Задача, поручи, напомни, отчёт, склад, филиал. ' };
  const prompt = ((VOCAB[lang] || '') + (names.length ? names.join(', ') + '.' : '')).trim();
  let last;
  for (const cfg of cfgs) { // our own Whisper first; the company's key if it is down
    try { return { text: fixTranscript(await transcribe(cfg, audio, String(req.body?.mime || 'audio/webm'), lang, prompt), lang), source: cfg.source }; }
    catch (e) { last = e; req.log.warn({ source: cfg.source, err: e.message }, 'stt failed'); }
  }
  throw fail(502, explainError(last).error);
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
    const co = await myCompany(c, req.uid);
    const userMsg = (await c.query(`insert into messages(id,company_id,user_id,sender,kind,channel,body,has_image) values ($1,$2,$3,'user',$6,coalesce($4,'app'),$5,$7) returning *`,
      [uuid(), co, req.uid, req.body.channel, body, req.body.voice ? 'voice' : 'text', !!image])).rows[0];
    if (image) await c.query('insert into message_images(message_id,mime,data) values ($1,$2,$3)', [userMsg.id, image.mime, image.bytes]);
    return { co, members: await companyMembers(c, co), userMsg };
  });
  if (!image && REPLAN_ASK.test(norm(body).trim())) return [userMsg, await tx(req.uid, c => replanCard(c, co, req.uid, true))];
  return [userMsg, ...await draftCards(co, members, req.uid, body, userMsg.id, req.log, image)];
});

const REPLAN_ASK = /^(gecikenler|gecikenleri goster|gecikmis(ler| tapsiriqlar| isler)?|geciken tapsiriqlar|yeniden planla|replan|plani yenile|overdue|просроченные)[\s?!.]*$/;
// tasks this person should decide on: owner/manager see the company's, an employee only those they hold or created
const overdueFor = (c, uid, co) => c.query(`select t.id, t.title, t.due_at, t.postponed,
    coalesce((select json_group_array(p.full_name) from task_assignees a join profiles p on p.id=a.user_id where a.task_id=t.id and a.state='active'), '[]') as who
  from tasks t join members m on m.company_id=t.company_id and m.user_id=$1
  where t.company_id=$2 and t.parent_task_id is null and t.status in ('todo','in_progress','review') and t.due_at < $3
    and (m.role <> 'employee' or t.created_by=$1 or exists (select 1 from task_assignees a where a.task_id=t.id and a.user_id=$1 and a.state='active'))
  order by t.due_at limit 20`, [uid, co, nowIso()]).then(r => r.rows.map(x => ({ ...x, who: typeof x.who === 'string' ? JSON.parse(x.who) : x.who })));
async function replanCard(c, co, uid, asked) {
  const items = (await overdueFor(c, uid, co)).map(t => ({ id: t.id, title: t.title, due_at: new Date(t.due_at).toISOString(), postponed: t.postponed, who: t.who }));
  if (!items.length) return asked ? say(c, co, uid, 'Gecikmiş tapşırıq yoxdur 🎉') : null;
  return say(c, co, uid, `🔁 ${items.length} tapşırığın vaxtı keçib. Hər biri üçün seçin: tarixsizə at, yenidən planla, sil və ya tamamla.`, { kind: 'system', proposal: { kind: 'replan', items } });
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
    await c.query('update tasks set due_at=null, postponed=postponed+1, updated_at=$2 where id=$1', [req.params.id, nowIso()]);
    if (old !== null) await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'due_changed',$3)", [req.params.id, req.uid, { from: old, to: null }]);
    await c.query('delete from reminders where task_id=$1 and sent_at is null', [req.params.id]);
  } else if (action === 'reschedule') {
    to = due_at ? new Date(due_at) : nextSlot(old);
    if (isNaN(to)) throw fail(400, 'bad due_at');
    await c.query('update tasks set due_at=$2, postponed=postponed+1, updated_at=$3 where id=$1', [req.params.id, to, nowIso()]);
    await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'due_changed',$3)", [req.params.id, req.uid, { from: old, to: to.toISOString() }]);
    if (old) {
      const delta = to.getTime() - new Date(old).getTime();
      const rems = (await c.query('select id, remind_at from reminders where task_id=$1 and sent_at is null', [req.params.id])).rows;
      for (const r of rems) await c.query('update reminders set remind_at=$2 where id=$1', [r.id, new Date(new Date(r.remind_at).getTime() + delta).toISOString()]);
    }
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
const openTasks = (c, uid, co) => c.query(`select t.id, t.title, t.due_at, t.duration_min, t.created_by,
    coalesce((select json_group_array(a.user_id) from task_assignees a where a.task_id=t.id and a.state='active'), '[]') as assignee_ids
  from tasks t join members m on m.company_id=t.company_id and m.user_id=$1
  where t.company_id=$2 and t.status in ('todo','in_progress','review') and t.parent_task_id is null and ${VISIBLE}
    and (m.role <> 'employee' or t.created_by=$1 or exists (select 1 from task_assignees a where a.task_id=t.id and a.user_id=$1 and a.state='active'))
  order by (t.due_at is null), t.due_at, t.created_at desc limit 80`, [uid, co]).then(r => r.rows.map(x => ({ ...x, assignee_ids: typeof x.assignee_ids === 'string' ? JSON.parse(x.assignee_ids) : x.assignee_ids })));
const WD_AZ = ['bazar', 'bazar ertəsi', 'çərşənbə axşamı', 'çərşənbə', 'cümə axşamı', 'cümə', 'şənbə'];
const repeatLabel = r => r.every === 'day' ? `${r.count} gün hər gün xatırlatma` : r.every === 'week' ? `hər həftə${r.weekdays ? ' (' + r.weekdays.map(w => WD_AZ[w]).join(', ') + ')' : ''}, ${r.count} xatırlatma` : `hər ay${r.month_day ? ' ' + r.month_day + '-i' : ''}, ${r.count} xatırlatma`;
const MON_AZ = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek'];
const dtAz = v => { if (!v) return null; const d = new Date(new Date(v).getTime() + 4 * 3600e3); return `${d.getUTCDate()} ${MON_AZ[d.getUTCMonth()]}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
// "🗓 8 dek, 18:00 · ⏰ 8 dek, 17:30 (hər həftə …)" for chat lines
const whenLine = d => [d.due_at ? `🗓 ${dtAz(d.due_at)}` : '🗓 tarixsiz', d.remind_at ? `⏰ ${dtAz(d.remind_at)}${d.repeat ? ' · ' + repeatLabel(d.repeat) : ''}` : null].filter(Boolean).join(' · ');
const fmtBaku = d => d ? new Date(new Date(d).getTime() + 4 * 3600e3).toISOString().slice(5, 16).replace('T', ' ').replace(/^(\d\d)-(\d\d)/, '$2.$1') : 'tarixsiz';
const ACTION_AZ = { shift: 'vaxtı dəyişəcək', cancel: 'silinəcək', complete: 'tamamlanmış sayılacaq' };
// where each task lands after a shift/move
function editPlan(e, tasks) {
  return e.task_ids.map(id => tasks.find(t => t.id === id)).filter(Boolean).map(t => {
    let to = null;
    if (e.action === 'shift') {
      if (e.shift_minutes) to = t.due_at ? new Date(new Date(t.due_at).getTime() + e.shift_minutes * 60e3).toISOString() : null;
      else if (e.due_at) {
        if (e.keep_time && t.due_at) { const nd = new Date(e.due_at), od = new Date(t.due_at), loc = x => new Date(x.getTime() + 4 * 3600e3);
          const a = loc(nd), b = loc(od); to = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate(), b.getUTCHours(), b.getUTCMinutes()) - 4 * 3600e3).toISOString(); }
        else to = e.due_at;
      }
    }
    return { id: t.id, title: t.title, from: t.due_at ? new Date(t.due_at).toISOString() : null, to };
  });
}

async function draftCards(co, members, uid, body, batch, log, image = null) {
  const cfg = (await aiConfig(co)) || envConfig();
  const { tasks, history, lastPick } = await tx(uid, async c => ({
    tasks: await openTasks(c, uid, co),
    // the last few lines of this chat (2 h), so "Nəyi xatırladım?" → "hesabatı" is read together with the request
    history: (await c.query(`select sender, body from messages where company_id=$1 and user_id=$2 and id <> $3 and created_at > $4
      and body is not null and body not like '⏰%' order by created_at desc limit 8`, [co, uid, batch, nowIso(-2 * 3600e3)])).rows.reverse().map(r => ({ who: r.sender === 'ai' ? 'Leyla' : 'Manager', text: r.body.slice(0, 300) })),
    // whom this sender assigned most recently, per person: picks the usual one of two people with the same name
    lastPick: new Map((await c.query(`select a.user_id, max(a.created_at) at from task_assignees a join tasks t on t.id=a.task_id
      where t.company_id=$1 and a.assigned_by=$2 group by a.user_id`, [co, uid])).rows.map(r => [r.user_id, +new Date(r.at)])),
  }));
  const drafts = await parseMessage(body, members, uid, log, cfg, tasks, history, image && { mime: image.mime, data: image.data });   // outside the transaction: may take seconds
  const n = drafts.length;
  return tx(uid, async c => {
    const out = [];
    for (const [i, draft] of drafts.entries()) {
      if (draft.kind === 'edit') {
        const items = editPlan(draft, tasks).filter(x => draft.action !== 'shift' || x.to);
        const proposal = { kind: 'edit', action: draft.action, items, source: draft.source, model: draft.model, ai_error: draft.ai_error, batch, batch_i: i, batch_n: n };
        const what = items.length ? `${items.length} tapşırıq ${ACTION_AZ[draft.action]}${draft.shift_minutes ? ` (${draft.shift_minutes > 0 ? '+' : ''}${draft.shift_minutes >= 1440 && draft.shift_minutes % 1440 === 0 ? draft.shift_minutes / 1440 + ' gün' : draft.shift_minutes % 60 === 0 ? draft.shift_minutes / 60 + ' saat' : draft.shift_minutes + ' dəq'})` : ''}. Yoxlayıb təsdiqləyin.`
          : draft.need === 'when' ? 'Hansı vaxta keçirim? Məsələn: "1 saat sürüşdür" və ya "sabaha keçir".' : 'Uyğun açıq tapşırıq tapmadım. Tapşırığın adını və ya kimin olduğunu yazın.';
        out.push(await say(c, co, uid, `Dəyişiklik: ${what}`, items.length ? { proposal } : {}));
        continue;
      }
      if (draft.kind === 'reply') { out.push(await say(c, co, uid, draft.text)); continue; }
      if (image) draft.from_image = true;
      draft.ambiguous ||= [];
      for (const a of draft.ambiguous) {   // two "Nurlan"s: take the one this sender assigned last; the card still lets them switch
        const best = a.ids.filter(id => lastPick.has(id)).sort((x, y) => lastPick.get(y) - lastPick.get(x))[0];
        if (best) { a.picked = best; if (!draft.assignee_ids.includes(best)) draft.assignee_ids.push(best); }
      }
      if (!draft.assignee_ids.length && !draft.ambiguous.length) draft.assignee_ids = [uid];   // nobody named -> my own task/reminder
      Object.assign(draft, { batch, batch_i: i, batch_n: n, icon: draft.icon || taskIcon(draft.title), conflicts: conflictsOf(draft, tasks, members) });
      const names = draft.assignee_ids.map(id => members.find(m => m.id === id)?.full_name);
      const ask = draft.ambiguous.map(a => a.picked ? `${a.name}: son seçiminizi götürdüm (${members.find(m => m.id === a.picked)?.full_name}), lazımsa kartda dəyişin.` : `${a.name} adlı ${a.ids.length} nəfər var, kartda kimin olduğunu seçin.`).join(' ');
      const head = n > 1 ? `Tapşırıq ${i + 1}/${n}` : 'Tapşırıq hazırdır';
      out.push(await say(c, co, uid, `${head}: “${draft.title}”${names.length ? ' → ' + names.join(', ') : ''}\n${whenLine(draft)}${ask || n === 1 ? '\n' + (ask || 'Təsdiqləyin.') : ''}`, { proposal: draft }));
    }
    return out;
  });
}

// L-025: the assignee already has an open task within an hour of this one, or the two lengths overlap
const CONFLICT_MIN = 60;
function conflictsOf(d, tasks, members) {
  if (!d.due_at) return [];
  const at = new Date(d.due_at).getTime(), end = at + (cleanDuration(d.duration_min) || 0) * 60e3, out = [];
  for (const t of tasks) {
    if (!t.due_at) continue;
    const ts = new Date(t.due_at).getTime(), te = ts + (t.duration_min || 0) * 60e3;
    if (Math.abs(ts - at) >= CONFLICT_MIN * 60e3 && !(ts < end && at < te)) continue;
    for (const u of d.assignee_ids) if ((t.assignee_ids || []).includes(u))
      out.push({ user_id: u, name: members.find(m => m.id === u)?.full_name || '', task_id: t.id, title: t.title, due_at: new Date(t.due_at).toISOString() });
  }
  return out.slice(0, 3);
}

// keyword icon when the AI gave none (rules, old drafts)
const ICONS = [[/hesabat|report|rapor|отч/i, '📊'], [/zəng|zeng|call|ara|звон/i, '📞'], [/anbar|ambar|depo|sayım|stok|склад/i, '📦'], [/iclas|toplant|meeting|görüş|встреч|совещ/i, '👥'],
  [/kassa|pul|ödəniş|odenis|bank|kiray|maaş|cash|оплат/i, '💰'], [/təmiz|temiz|yığış|clean|убор/i, '🧹'], [/imtahan|sertifikat|təlim|exam|training|экзам/i, '🎓'], [/çatdır|catdir|göndər|gonder|deliver|достав/i, '🚚'], [/vitrin|mağaza|magaza|store|витрин/i, '🛍️']];
const taskIcon = t => (ICONS.find(([re]) => re.test(t || '')) || [, '✅'])[1];
// turn one pending draft message into a task (+ assignees, reminders)
async function confirmDraft(c, m, edits, uid) {
  if (m.proposal?.kind === 'edit') return applyEdit(c, m, edits, uid);
  const d = { ...m.proposal, ...(edits || {}) };               // the card may edit title/assignees/due/reminder
  if (!d.title) throw fail(400, 'title required');
  if (!d.assignee_ids?.length) throw fail(400, `“${d.title}”: pick at least one person`);
  let pr = (await c.query("select id from projects where company_id=$1 and name='Ümumi' limit 1", [m.company_id])).rows[0];
  if (!pr) pr = (await c.query("insert into projects(id,company_id,name,created_by) values ($1,$2,'Ümumi',$3) returning id", [uuid(), m.company_id, uid])).rows[0];
  const icon = typeof d.icon === 'string' && [...d.icon].length <= 3 ? d.icon : taskIcon(d.title);
  const t = (await c.query(`insert into tasks(id,company_id,project_id,title,description,priority,due_at,created_by,icon,duration_min) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
    [uuid(), m.company_id, pr.id, d.title, d.description || null, d.priority || 'normal', d.due_at || null, uid, icon, cleanDuration(d.duration_min)])).rows[0];
  for (const u of d.assignee_ids) {
    await assertUserInCompany(c, m.company_id, u);
    await c.query('insert into task_assignees(id,task_id,user_id,assigned_by) values ($1,$2,$3,$4)', [uuid(), t.id, u, uid]);
  }
  // L-024: list items become subtasks; they carry the parent's assignees so the workers can tick them
  d.subtasks = cleanSubtasks(d.subtasks);
  for (const [i, title] of d.subtasks.entries()) {   // created_at + i ms keeps the list order
    const s = (await c.query(`insert into tasks(id,company_id,project_id,parent_task_id,title,due_at,created_by,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
      [uuid(), m.company_id, pr.id, t.id, title, d.due_at || null, uid, nowIso(i)])).rows[0];
    for (const u of d.assignee_ids) await c.query('insert into task_assignees(id,task_id,user_id,assigned_by) values ($1,$2,$3,$4)', [uuid(), s.id, u, uid]);
  }
  // repeating reminders (L-040 slice): every day/week/month, up to 60 reminder rows
  d.repeat = cleanRepeat(d.repeat);
  if (d.remind_at) {
    const first = new Date(d.remind_at);
    if (isNaN(first)) throw fail(400, 'bad reminder time');
    for (const at of repeatTimes(first, d.repeat))
      for (const u of new Set([uid, ...d.assignee_ids]))
        await c.query('insert into reminders(id,task_id,user_id,created_by,note,remind_at) values ($1,$2,$3,$4,$5,$6)', [uuid(), t.id, u, uid, d.title, at]);
    await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'reminder_set',$3)", [t.id, uid, { remind_at: d.remind_at, repeat: d.repeat }]);
  }
  await c.query("update messages set proposal_state='confirmed', proposal=$2 where id=$1", [m.id, { ...d, task_id: t.id }]);
  return { t, d };
}

// apply a confirmed change card; the card may untick tasks (edits.ids). Employees change only tasks they created or hold.
async function applyEdit(c, m, edits, uid) {
  const p = m.proposal, keep = Array.isArray(edits?.ids) ? new Set(edits.ids) : null;
  const items = p.items.filter(x => !keep || keep.has(x.id));
  if (!items.length) throw fail(400, 'heç bir tapşırıq seçilməyib');
  const role = (await memberOf(c, uid, m.company_id))?.role;
  const done = [];
  for (const x of items) {
    const co = await taskCompany(c, uid, x.id).catch(() => null);
    if (co !== m.company_id) continue;
    if (role === 'employee' && !(await c.query("select 1 from tasks t where t.id=$1 and (t.created_by=$2 or exists (select 1 from task_assignees a where a.task_id=t.id and a.user_id=$2 and a.state='active'))", [x.id, uid])).rowCount) continue;
    if (p.action === 'shift' && x.to) {
      const old = (await c.query('select due_at from tasks where id=$1', [x.id])).rows[0]?.due_at;
      const toMs = new Date(x.to).getTime(), baseMs = old ? new Date(old).getTime() : Date.now();
      await c.query('update tasks set due_at=$2, postponed = postponed + $3, updated_at=$4 where id=$1', [x.id, x.to, toMs > baseMs ? 1 : 0, nowIso()]);
      await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'due_changed',$3)", [x.id, uid, { from: old, to: x.to }]);
      if (old) {
        const delta = toMs - new Date(old).getTime();
        const rems = (await c.query('select id, remind_at from reminders where task_id=$1 and sent_at is null', [x.id])).rows;
        for (const r of rems) await c.query('update reminders set remind_at=$2 where id=$1', [r.id, new Date(new Date(r.remind_at).getTime() + delta).toISOString()]);
      }
    } else if (p.action === 'cancel') {
      const prevSt = (await c.query('select status from tasks where id=$1', [x.id])).rows[0]?.status;
      await c.query("update tasks set status='cancelled', updated_at=$2 where id=$1", [x.id, nowIso()]);
      if (prevSt !== 'cancelled') await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'status_changed',$3)", [x.id, uid, { from: prevSt, to: 'cancelled' }]);
      await c.query('delete from reminders where task_id=$1 and sent_at is null', [x.id]);
    } else if (p.action === 'complete') {
      const prevSt = (await c.query('select status from tasks where id=$1', [x.id])).rows[0]?.status;
      await c.query("update tasks set status='done', updated_at=$2, completed_at=$2 where id=$1", [x.id, nowIso()]);
      if (prevSt !== 'done') await c.query("insert into task_events(task_id,actor_id,type,data) values ($1,$2,'status_changed',$3)", [x.id, uid, { from: prevSt, to: 'done' }]);
      await c.query('delete from reminders where task_id=$1 and sent_at is null', [x.id]);
    } else continue;
    done.push(x);
  }
  if (!done.length) throw fail(403, 'Bu tapşırıqları dəyişməyə icazəniz yoxdur');
  await c.query("update messages set proposal_state='confirmed', proposal=$2 where id=$1", [m.id, { ...p, items: done }]);
  return { t: { title: `${done.length} tapşırıq ${ {shift: 'köçürüldü', cancel: 'silindi', complete: 'tamamlandı'}[p.action] }` }, d: {}, edited: done };
}

app.post('/messages/:id/confirm', async req => tx(req.uid, async c => {
  const m = (await c.query("select * from messages where id=$1 and user_id=$2 and proposal_state='pending'", [req.params.id, req.uid])).rows[0];
  if (!m) throw fail(404, 'no pending draft');
  const { t, d, edited } = await confirmDraft(c, m, req.body, req.uid);
  if (edited) return { edited, message: await say(c, m.company_id, req.uid, `✅ ${t.title}: ${edited.map(x => '“' + x.title + '”').join(', ')}`, { kind: 'system' }) };
  const msg = await say(c, m.company_id, req.uid, `✅ Yaradıldı: “${t.title}”${d.subtasks?.length ? ` · ☑ ${d.subtasks.length} addım` : ""}\n${whenLine(d)}`, { kind: "system" });
  return { task: t, message: msg };
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const batchId = req => { if (!UUID.test(req.params.batch)) throw fail(404, 'not found'); return req.params.batch; };
// L-021: accept every pending card of one message at once; body.edits = { [messageId]: { title, assignee_ids, due_at, remind_at } }
app.post('/messages/batch/:batch/confirm', async req => tx(req.uid, async c => {
  const ms = (await c.query("select * from messages where user_id=$1 and proposal_state='pending' and json_extract(proposal,'$.batch')=$2 order by CAST(json_extract(proposal,'$.batch_i') AS INTEGER)", [req.uid, batchId(req)])).rows;
  if (!ms.length) throw fail(404, 'no pending drafts');
  const made = [];
  for (const m of ms) made.push(await confirmDraft(c, m, req.body?.edits?.[m.id], req.uid));
  const created = made.filter(x => !x.edited), changed = made.filter(x => x.edited);
  const aIds = [...new Set(created.flatMap(x => x.d.assignee_ids || []))];
  const names = new Map(aIds.length ? (await c.query(`select id, full_name from profiles where id in (${aIds.map((_, i) => `$${i + 1}`).join(',')})`, aIds)).rows.map(r => [r.id, r.full_name]) : []);
  const lines = created.map(x => `• ${x.t.title}${x.d.assignee_ids?.length ? ' → ' + x.d.assignee_ids.map(id => names.get(id)).filter(Boolean).join(', ') : ''}\n   ${whenLine(x.d)}`);
  const msg = await say(c, ms[0].company_id, req.uid, [created.length ? `✅ ${created.length} tapşırıq yaradıldı:\n${lines.join('\n')}` : '', ...changed.map(x => `✅ ${x.t.title}`)].filter(Boolean).join('\n'), { kind: 'system' });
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
  const cards = await draftCards(co, members, req.uid, src.body, src.id, req.log, image);
  return edited ? [src, ...cards] : cards;
});

app.post('/messages/:id/reject', async req => tx(req.uid, async c => {
  const r = await c.query("update messages set proposal_state='rejected' where id=$1 and user_id=$2 and proposal_state='pending' returning company_id", [req.params.id, req.uid]);
  if (!r.rowCount) throw fail(404, 'no pending draft');
  return { ok: true };
}));

async function aiConfig(company) {
  const r = (await pool.query('select provider, base_url, api_key, model from ai_settings where company_id=$1', [company])).rows[0];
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
  return { ...det, api_key: b.api_key || (b.clear_key ? null : saved.api_key) || null, model: (b.model ?? saved.model) || DEFAULT_MODEL[det.provider] || null };
}

app.get('/companies/:id/ai', async req => tx(req.uid, async c => {
  await requireRole(c, req.uid, req.params.id, ['owner', 'manager']);
  const r = (await c.query('select provider, base_url, api_key, model, updated_at from ai_settings where company_id=$1', [req.params.id])).rows[0];
  const env = envConfig();
  return { provider: r?.provider || 'anthropic', base_url: r?.base_url || '', model: r?.model || '', key_masked: mask(decryptKey(r?.api_key)), has_key: !!r?.api_key,
           updated_at: r?.updated_at || null, active: r && (r.api_key || r.provider === 'openai') ? 'company' : env ? 'server' : 'rules',
           server_model: env?.model || null };
}));

app.put('/companies/:id/ai', async req => {
  await tx(req.uid, c => requireRole(c, req.uid, req.params.id, ['owner']));
  const cfg = await formConfig(req.params.id, req.body);
  await pool.query(`insert into ai_settings(company_id,provider,base_url,api_key,model,updated_by,updated_at) values ($1,$2,$3,$4,$5,$6,$7)
    on conflict (company_id) do update set provider=excluded.provider, base_url=excluded.base_url, api_key=excluded.api_key, model=excluded.model, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    [req.params.id, cfg.provider, cfg.base_url, encryptKey(cfg.api_key), cfg.model, req.uid, nowIso()]);
  return { ok: true, provider: cfg.provider, base_url: cfg.base_url, model: cfg.model, key_masked: mask(cfg.api_key) };
});

app.post('/companies/:id/ai/test', async req => {
  await tx(req.uid, c => requireRole(c, req.uid, req.params.id, ['owner']));
  const cfg = await formConfig(req.params.id, req.body);
  try {
    const r = await testModel(cfg);
    const models = await listModels(cfg).catch(() => []);   // step 4 of the wizard: offer what this key can use
    return { ...r, base_url: cfg.base_url, fixes: cfg.fixes, models };
  } catch (e) { return { ok: false, provider: cfg.provider, model: cfg.model, base_url: cfg.base_url, fixes: cfg.fixes, ...explainError(e, cfg) }; }
});

app.post('/companies/:id/ai/models', async req => {
  await tx(req.uid, c => requireRole(c, req.uid, req.params.id, ['owner']));
  const cfg = await formConfig(req.params.id, req.body);
  try { return { ok: true, models: await listModels(cfg) }; }
  catch (e) { return { ok: false, models: [], ...explainError(e, cfg) }; }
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
app.post('/push/test', async req => ({ sent: await pushToUser(pool, req.uid, { title: 'Leyla', body: 'Bildirişlər işləyir ✓', tag: 'test' }, req.log) }));

async function requireAnyOwner(req) {
  const co = await tx(req.uid, c => myCompany(c, req.uid));
  await tx(req.uid, c => requireRole(c, req.uid, co, ['owner']));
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
  const ph = normPhone(req.body?.phone);
  const text = String(req.body?.text || 'Tasker WhatsApp bildirişi işləyir ✓');
  if (ph.length < 7) throw fail(400, 'Telefon nömrəsi düzgün deyil');
  const sent = await wa.sendText(ph, text);
  if (!sent) throw fail(400, 'WhatsApp qoşulmayıb');
  return { ok: true };
});
app.post('/whatsapp/document', async req => {
  await requireAnyOwner(req);
  const ph = normPhone(req.body?.phone);
  const fileName = String(req.body?.fileName || 'report.txt').replace(/[^\w.\-]/g, '_');
  const caption = String(req.body?.caption || '');
  const mimetype = String(req.body?.mimetype || '');
  const buf = req.body?.data
    ? Buffer.from(String(req.body.data), 'base64')
    : Buffer.from(String(req.body?.content || ''), 'utf8');
  if (ph.length < 7) throw fail(400, 'Telefon nömrəsi düzgün deyil');
  const sent = await wa.sendDocument(ph, buf, fileName, caption, mimetype);
  if (!sent) throw fail(400, 'WhatsApp qoşulmayıb');
  return { ok: true, fileName };
});

async function deliverReminders() {
  try {
    await tx(null, async c => {
      const now = nowIso();
      const due = (await c.query(`select r.*, t.company_id from reminders r left join tasks t on t.id=r.task_id
                                  where r.sent_at is null and r.remind_at <= $1 order by r.remind_at limit 50`, [now])).rows;
      for (const r of due) {
        const co = r.company_id || (await c.query("select company_id from members where user_id=$1 order by (role='owner') desc limit 1", [r.user_id])).rows[0]?.company_id;
        if (co) await say(c, co, r.user_id, `⏰ Xatırlatma: ${r.note || 'tapşırıq'}`, { kind: 'system' });
        pushToUser(pool, r.user_id, { title: '⏰ Xatırlatma', body: r.note || 'tapşırıq', tag: 'r' + r.id, url: '/' }, app.log).catch(() => {});
        emitToUser(r.user_id, 'alarm', {
          id: r.task_id || ('r-' + r.id),
          title: r.note || 'Xatırlatma',
          subtitle: `Xatırlatma | ${new Date(r.remind_at).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' })}`,
          due_at: r.remind_at,
          phase: 'start',
        });
        const uPhone = (await c.query('select phone from profiles where id=$1', [r.user_id])).rows[0]?.phone;
        if (uPhone) wa.sendText(uPhone, `⏰ Xatırlatma: ${r.note || 'tapşırıq'}`).catch(() => {});
        await c.query('update reminders set sent_at=$2 where id=$1', [r.id, now]);
      }
    });
  } catch (e) { app.log.error(e, 'reminder worker'); }
}
setInterval(deliverReminders, Number(process.env.REMINDER_POLL_MS || 30_000));

// L-043: once a day at REPLAN_HOUR (Baku, default 9; -1 = off) everyone with overdue tasks gets one Replan card in chat + a push
const REPLAN_HOUR = Number(process.env.REPLAN_HOUR ?? 9);
let replanDay = null;
async function replanPrompts() {
  const b = new Date(Date.now() + 4 * 3600e3), day = b.toISOString().slice(0, 10);
  if (REPLAN_HOUR < 0 || b.getUTCHours() < REPLAN_HOUR || replanDay === day) return;
  try {
    const since = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()) - 4 * 3600e3).toISOString();
    const now = nowIso();
    const people = (await pool.query(`select m.company_id, m.user_id from members m where exists (select 1 from tasks t where t.company_id=m.company_id and t.due_at < $2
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

// one-time migration: encrypt AI keys still stored as plaintext
for (const r of (await pool.query('select company_id, api_key from ai_settings where api_key is not null')).rows)
  if (!isEncrypted(r.api_key)) await pool.query('update ai_settings set api_key=$2 where company_id=$1', [r.company_id, encryptKey(r.api_key)]);

await initPush(pool, app.log);
await app.listen({ port: Number(PORT), host: '0.0.0.0' });
