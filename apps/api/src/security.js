// Small security helpers: OTP codes, AI key encryption at rest, SSRF guard for owner-supplied endpoints.
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

export const otpCode = () => String(crypto.randomInt(100000, 1000000));

// ── AES-256-GCM for ai_settings.api_key. Stored as "enc:v1:<base64 iv|tag|ciphertext>".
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

// ── SSRF guard: the server must not be steered at its own network by an owner-typed URL.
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
