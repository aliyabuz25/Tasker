// Small security helpers: OTP codes, AI key encryption at rest, SSRF guard for owner-supplied endpoints.
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

// The sample values are in a public repository: with one of them anybody could sign a session for any user.
export const sampleSecrets = env => ['JWT_SECRET', 'AI_KEY_SECRET'].filter(k => /^\s*change-me/i.test(env[k] || ''));

export const otpCode = () => String(crypto.randomInt(100000, 1000000));

export function hashOtp(phone, code) {
  const key = process.env.JWT_SECRET || 'tasker-otp-secret';
  return crypto.createHmac('sha256', key).update(`${phone}:${code}`).digest('hex');
}

export function verifyOtpHash(phone, code, storedHash) {
  if (!storedHash || typeof code !== 'string' || !/^\d{6}$/.test(code)) return false;
  const candidate = Buffer.from(hashOtp(phone, code), 'hex');
  const expected = Buffer.from(String(storedHash), 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

// Secret: AI_KEY_SECRET; falls back to a key derived from JWT_SECRET so existing installs keep working.
const secret = () => crypto.createHash('sha256').update('leyla-ai-key:' + (process.env.AI_KEY_SECRET || process.env.JWT_SECRET || '')).digest();
export const isEncrypted = v => typeof v === 'string' && v.startsWith('enc:v1:');
export function encryptKey(plain) {
  if (plain == null || plain === '' || isEncrypted(plain)) return plain || null;
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', secret(), iv);
  const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return 'enc:v1:' + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}
// never let a bad secret take chat down: an undecryptable key behaves like "no key" (rules parser)
export function safeDecrypt(stored, log) {
  try { return decryptKey(stored); } catch (e) { log?.error?.('AI key cannot be decrypted (AI_KEY_SECRET changed?)'); return null; }
}
export function decryptKey(stored) {
  if (!isEncrypted(stored)) return stored || null;            // legacy plaintext row (migrated on start)
  const b = Buffer.from(stored.slice(7), 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', secret(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
  return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}
export class BlockedEndpoint extends Error {}
export async function checkEndpoint(url, { allowPrivate = process.env.AI_ALLOW_PRIVATE === '1', lookup = dns.lookup } = {}) {
  let u; try { u = new URL(url); } catch { throw new BlockedEndpoint('Endpoint ünvanı düzgün deyil'); }
  if (!/^https?:$/.test(u.protocol)) throw new BlockedEndpoint('Endpoint http(s) ilə başlamalıdır');
  if (allowPrivate) return;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (addrs.some(a => isPrivateIp(a.address)) || /^(localhost|metadata\.google\.internal)$/i.test(host))
    throw new BlockedEndpoint('Bu ünvan daxili şəbəkəyə aiddir və təhlükəsizlik üçün bağlıdır. Lokal model (Ollama) üçün serverdə AI_ALLOW_PRIVATE=1 qoyun.');
}

const SKIP_SANITIZE_KEYS = new Set(['api_key', 'audio', 'data', 'token', 'password', 'base_url', 'endpoint', 'p256dh', 'auth']);

export function sanitizeText(v) {
  if (typeof v !== 'string') return v;
  return v
    .replace(/\u0000/g, '')
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<\s*(script|iframe|object|embed|style|link|meta|base)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*\/?\s*(script|iframe|object|embed|svg|math|form|input|button|textarea|select|style|link|meta|base)\b[^>]*>/gi, '')
    .replace(/\b(on[a-z]{2,20})\s*=\s*(['"`]?)[\s\S]*?\2(?=\s|>|$)/gi, '')
    .replace(/\b(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/gi, '');
}

export function sanitizePayload(val, depth = 0) {
  if (depth > 8 || val == null) return val;
  if (typeof val === 'string') return sanitizeText(val);
  if (Array.isArray(val)) return val.map((item) => sanitizePayload(item, depth + 1));
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = SKIP_SANITIZE_KEYS.has(k) ? v : sanitizePayload(v, depth + 1);
    }
    return out;
  }
  return val;
}

export function createRateLimiter({ windowMs = 5 * 60e3, max = 15 } = {}) {
  const hits = new Map();
  return function check(key) {
    const now = Date.now();
    if (hits.size > 5000) {
      for (const [k, arr] of hits) {
        const fresh = arr.filter((t) => now - t < windowMs);
        if (fresh.length) hits.set(k, fresh);
        else hits.delete(k);
      }
    }
    const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) return false;
    arr.push(now);
    hits.set(key, arr);
    return true;
  };
}
