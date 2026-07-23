require('dotenv').config();
const express = require('express');
const { startSocket, isReady, waitUntilReady, sendTextMessage, getChannelMetadataByInvite } = require('./whatsapp');
const { buildWhatsAppMessage } = require('./formatter');

const app = express();
app.use(express.json({ limit: '1mb' }));

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.API_KEY;
const CHANNEL_JID = process.env.CHANNEL_JID; // e.g. 120363XXXXXXXXXX@newsletter

if (!API_KEY) {
  console.error('FATAL: API_KEY is not set in .env');
  process.exit(1);
}
if (!CHANNEL_JID) {
  console.error('FATAL: CHANNEL_JID is not set in .env');
  process.exit(1);
}

// --- Auth middleware ---
function requireApiKey(req, res, next) {
  const key = req.header('x-api-key');
  if (!key || key !== API_KEY) {
    return res.status(401).json({ ok: false, error: 'Invalid or missing x-api-key header' });
  }
  next();
}

// --- Health check (no auth, useful for uptime monitors / n8n testing) ---
app.get('/api/health', (req, res) => {
  res.json({ ok: true, whatsappConnected: isReady() });
});

// --- Main endpoint: n8n posts finished content here ---
// Accepts BOTH formats:
//   1) Original:  { title, content, footer }
//   2) n8n node:  { output: { topic, post, language, hashtags, call_to_action } }
app.post('/api/channel/post', requireApiKey, async (req, res) => {
  let title, content, footer;
  const body = req.body || {};

  if (body.output && typeof body.output === 'object') {
    // --- n8n output format ---
    const { topic, post, hashtags, call_to_action } = body.output;
    title = topic || '';
    content = post || '';

    // Build footer from hashtags + call_to_action
    const footerParts = [];
    if (Array.isArray(hashtags) && hashtags.length) {
      footerParts.push(hashtags.join(' '));
    }
    if (call_to_action && typeof call_to_action === 'string' && call_to_action.trim()) {
      footerParts.push(call_to_action.trim());
    }
    footer = footerParts.join('\n') || '';
  } else {
    // --- Original format ---
    ({ title, content, footer } = body);
  }

  if (!content || typeof content !== 'string' || !content.trim()) {
    return res.status(400).json({ ok: false, error: '"content" (or "output.post") is required and must be a non-empty string' });
  }

  const message = buildWhatsAppMessage({ title, content, footer });

  if (message.length > 4096) {
    return res.status(400).json({ ok: false, error: 'Message exceeds WhatsApp text length limit (4096 chars)' });
  }

  try {
    await waitUntilReady(15000);
    const result = await sendTextMessage(CHANNEL_JID, message);
    return res.json({ ok: true, messageId: result?.key?.id || null });
  } catch (err) {
    console.error('[post] send failed:', err);
    return res.status(502).json({ ok: false, error: 'Failed to send message to WhatsApp channel', detail: err.message });
  }
});

// --- Helper endpoint: look up a channel's JID from its invite code ---
// e.g. GET /api/channel/lookup?invite=0029Vaf0HPMLdQeZsp3XRp2T
app.get('/api/channel/lookup', requireApiKey, async (req, res) => {
  const { invite } = req.query;
  if (!invite) {
    return res.status(400).json({ ok: false, error: 'Provide ?invite=<code from your channel invite link>' });
  }
  try {
    await waitUntilReady(15000);
    const metadata = await getChannelMetadataByInvite(invite);
    return res.json({ ok: true, metadata });
  } catch (err) {
    console.error('[lookup] failed:', err);
    return res.status(502).json({ ok: false, error: 'Failed to fetch channel metadata', detail: err.message });
  }
});

async function main() {
  await startSocket();
  app.listen(PORT, () => {
    console.log(`[server] listening on port ${PORT}`);
  });
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
