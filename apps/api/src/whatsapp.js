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

  // a phone has been linked once, even if the connection is down at this moment
  const isLinked = () => {
    try { return Boolean(JSON.parse(fs.readFileSync(path.join(authDir, 'creds.json'), 'utf8')).me); } catch { return false; }
  };

  async function connect() {
    if (connecting || sock) return getStatus();   // one socket at a time: a second one would replace the QR being scanned
    connecting = true;
    lastError = null;
    try {
      fs.mkdirSync(authDir, { recursive: true });
      const { state, saveCreds } = await useMultiFileAuthState(authDir);
      const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: [2, 3000, 1015901307] }));

      const mine = sock = makeWASocket({
        version,
        auth: state,
        logger: silentLogger,
        printQRInTerminal: false,
        browser: ['Tasker', 'Chrome', '1.0'],
      });

      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('connection.update', async (update) => {
        if (mine !== sock) return;   // an old socket, already replaced or unlinked
        const { connection, lastDisconnect, qr } = update;
        if (qr) {
          status = 'qr';
          const url = await QRCode.toDataURL(qr, { width: 260, margin: 1 }).catch(() => null);
          if (mine === sock && status === 'qr') qrDataUrl = url;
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
    const old = sock;
    sock = null;
    try { await old?.logout(); } catch { try { old?.end(); } catch {} }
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
    return { status, linked: status === 'connected' || isLinked(), qr_data_url: qrDataUrl, phone, last_error: lastError };
  }

  // Auto-reconnect on boot if a previous session exists
  if (fs.existsSync(path.join(authDir, 'creds.json'))) {
    connect().catch(() => {});
  }

  return { connect, disconnect, sendText, sendDocument, getStatus };
}
