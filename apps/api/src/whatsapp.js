import { cleanPhone } from './phone.js';
import fs from 'node:fs';
import path from 'node:path';
import makeWASocket, { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } from '@whiskeysockets/baileys';
import QRCode from 'qrcode';

const silentLogger = {
  level: 'silent',
  trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {},
  child() { return silentLogger; },
};

export function createWhatsApp(authDir, log) {
  let sock = null;
  let status = 'disconnected';
  let qrDataUrl = null;
  let phone = null;
  let lastError = null;
  let connecting = false;

  const toJid = raw => {
    const digits = (cleanPhone(raw) || String(raw || '')).replace(/[^\d]/g, '');
    return digits.length >= 7 ? `${digits}@s.whatsapp.net` : null;
  };

  async function connect() {
    if (connecting || status === 'connected') return getStatus();
    connecting = true;
    lastError = null;
    try {
      fs.mkdirSync(authDir, { recursive: true });
      const { state, saveCreds } = await useMultiFileAuthState(authDir);
      const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: [2, 3000, 1015901307] }));

      sock = makeWASocket({
        version,
        auth: state,
        logger: silentLogger,
        printQRInTerminal: false,
        browser: ['Tasker', 'Chrome', '1.0'],
      });

      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;
        if (qr) {
          status = 'qr';
          qrDataUrl = await QRCode.toDataURL(qr, { width: 260, margin: 1 }).catch(() => null);
        }
        if (connection === 'open') {
          status = 'connected';
          qrDataUrl = null;
          phone = sock?.user?.id?.split(':')[0] || null;
          log?.info({ phone }, 'WhatsApp connected');
        }
        if (connection === 'close') {
          const code = lastDisconnect?.error?.output?.statusCode;
          const loggedOut = code === DisconnectReason.loggedOut;
          status = 'disconnected';
          qrDataUrl = null;
          phone = null;
          sock = null;
          if (loggedOut) {
            fs.rmSync(authDir, { recursive: true, force: true });
            lastError = 'WhatsApp sessiyası bağlandı. Yenidən QR oxudun.';
          } else {
            lastError = lastDisconnect?.error?.message || null;
            setTimeout(() => connect().catch(() => {}), 4000);
          }
        }
      });
    } catch (e) {
      lastError = e.message;
      status = 'disconnected';
    } finally {
      connecting = false;
    }
    return getStatus();
  }

  async function disconnect() {
    try { await sock?.logout(); } catch {}
    sock = null;
    status = 'disconnected';
    qrDataUrl = null;
    phone = null;
    lastError = null;
    fs.rmSync(authDir, { recursive: true, force: true });
    return getStatus();
  }

  async function sendText(rawPhone, text) {
    if (status !== 'connected' || !sock) return false;
    const jid = toJid(rawPhone);
    if (!jid) return false;
    await sock.sendMessage(jid, { text: String(text || '') });
    return true;
  }

  async function sendDocument(rawPhone, buffer, fileName, caption = '', mimetype = '') {
    if (status !== 'connected' || !sock) return false;
    const jid = toJid(rawPhone);
    if (!jid) return false;
    const name = String(fileName || 'report.txt');
    const mime = mimetype || (name.endsWith('.pdf') ? 'application/pdf' : 'text/plain; charset=utf-8');
    await sock.sendMessage(jid, {
      document: buffer,
      mimetype: mime,
      fileName: name,
      ...(caption ? { caption } : {}),
    });
    return true;
  }

  function getStatus() {
    return { status, qr_data_url: qrDataUrl, phone, last_error: lastError };
  }

  // Auto-reconnect on boot if a previous session exists
  if (fs.existsSync(path.join(authDir, 'creds.json'))) {
    connect().catch(() => {});
  }

  return { connect, disconnect, sendText, sendDocument, getStatus };
}
