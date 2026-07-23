const {
  default: makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  DisconnectReason,
} = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const P = require('pino');
const qrcode = require('qrcode-terminal');
const path = require('path');

const AUTH_DIR = path.join(__dirname, 'auth');
const logger = P({ level: process.env.BAILEYS_LOG_LEVEL || 'silent' });

let sock = null;
let isReady = false;
let connectPromiseResolve = null;
// Resolved once the socket reaches 'open' the first time after (re)start.
let readyPromise = new Promise((resolve) => {
  connectPromiseResolve = resolve;
});

async function startSocket() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    auth: state,
    logger,
    // We don't need incoming message history for a one-way posting bot.
    syncFullHistory: false,
    markOnlineOnConnect: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log('\nScan this QR code with the WhatsApp account that admins your Channel:\n');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'open') {
      isReady = true;
      console.log('[whatsapp] connected');
      if (connectPromiseResolve) {
        connectPromiseResolve();
        connectPromiseResolve = null;
      }
    }

    if (connection === 'close') {
      isReady = false;
      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
      const loggedOut = statusCode === DisconnectReason.loggedOut;

      console.log(`[whatsapp] connection closed (code: ${statusCode}). loggedOut=${loggedOut}`);

      if (!loggedOut) {
        // Reconnect for any reason other than an explicit logout
        // (network hiccup, restart request, etc.)
        setTimeout(() => startSocket().catch((e) => console.error('[whatsapp] reconnect failed', e)), 2000);
      } else {
        console.error('[whatsapp] Logged out. Delete the ./auth folder and restart to re-scan the QR code.');
      }
    }
  });

  return sock;
}

function getSocket() {
  if (!sock || !isReady) {
    throw Object.assign(new Error('WhatsApp client is not connected yet'), { code: 'WA_NOT_READY' });
  }
  return sock;
}

async function waitUntilReady(timeoutMs = 30000) {
  if (isReady) return;
  await Promise.race([
    readyPromise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Timed out waiting for WhatsApp connection')), timeoutMs)),
  ]);
}

/**
 * Sends a plain text message to a given JID (channel/newsletter, group, or user).
 */
async function sendTextMessage(jid, text) {
  const client = getSocket();
  return client.sendMessage(jid, { text });
}

/**
 * Fetches metadata for a channel using its invite code (the part after
 * https://whatsapp.com/channel/ in the channel's invite link).
 * Useful for confirming you have the right CHANNEL_JID.
 */
async function getChannelMetadataByInvite(inviteCode) {
  const client = getSocket();
  return client.newsletterMetadata('invite', inviteCode);
}

module.exports = {
  startSocket,
  getSocket,
  isReady: () => isReady,
  waitUntilReady,
  sendTextMessage,
  getChannelMetadataByInvite,
};
