# WhatsApp Channel Posting API

A lightweight Node.js backend that receives structured post content (e.g. from an **n8n workflow**) and publishes it as a formatted text message to your **WhatsApp Channel**.

> [!WARNING]
> Meta's official WhatsApp Business API does **not** support posting to Channels.
> This project uses [Baileys](https://github.com/WhiskeySockets/Baileys), an unofficial library
> that connects the same way WhatsApp Web / Linked Devices does. It works reliably and is widely
> used, but it is **not sanctioned by Meta** — use your own judgment on risk tolerance for the
> account you link.

---

## Features

- 🚀 **Simple REST API** — one `POST` endpoint to publish to your channel
- 🔄 **Dual format support** — accepts both a simple `{ title, content, footer }` body and the native n8n AI-node output format
- 🔐 **API-key authentication** — secured via `x-api-key` header
- ♻️ **Auto-reconnect** — recovers from network hiccups automatically
- ✍️ **Markdown → WhatsApp formatting** — converts `**bold**`, `_italic_`, `~~strike~~`, headings, and bullet lists into WhatsApp-native formatting

---

## Quick Start

### 1. Install

```bash
git clone https://github.com/<your-username>/whatsapp-channel-api.git
cd whatsapp-channel-api
npm install
cp .env.example .env
```

Edit `.env`:

| Variable | Description |
|---|---|
| `API_KEY` | A long random secret. n8n sends this in the `x-api-key` header. |
| `CHANNEL_JID` | Leave the placeholder for now — you'll fill it in step 3. |
| `PORT` | Server port (default `3000`). |
| `BAILEYS_LOG_LEVEL` | `silent` \| `error` \| `warn` \| `info` \| `debug` \| `trace` |

### 2. First Run — Link Your WhatsApp Account

```bash
npm start
```

A **QR code** will print in your terminal. On the phone whose WhatsApp account **administers your Channel**, go to:

> **WhatsApp → Settings → Linked Devices → Link a Device** and scan it.

Once connected you'll see `[whatsapp] connected` in the logs. Your session is saved to the `./auth` folder — you won't need to scan again unless you delete that folder or get logged out.

> [!CAUTION]
> **Keep the `./auth` folder private.** It grants full access to that WhatsApp account.
> It is already included in `.gitignore` — never commit it.

### 3. Find Your Channel's JID

While the server is running, get your channel's invite link from the WhatsApp app (**Channel → ⋮ → Share → Copy Link**). It looks like:

```
https://whatsapp.com/channel/0029Vaf0HPMLdQeZsp3XRp2T
```

The part after `/channel/` is the invite code. Call:

```bash
curl "http://localhost:3000/api/channel/lookup?invite=0029Vaf0HPMLdQeZsp3XRp2T" \
  -H "x-api-key: <your API_KEY>"
```

The response includes an `id` field like `120363XXXXXXXXXX@newsletter` — copy that into `CHANNEL_JID` in your `.env`, then restart the server.

---

## API Reference

### Health Check

```
GET /api/health
```

No authentication required. Returns:

```json
{ "ok": true, "whatsappConnected": true }
```

---

### Send a Post

```
POST /api/channel/post
```

**Headers:**

| Header | Value |
|---|---|
| `Content-Type` | `application/json` |
| `x-api-key` | Your `API_KEY` from `.env` |

The endpoint accepts **two body formats** — it auto-detects which one you're using.

#### Format A — Simple (title / content / footer)

```json
{
  "title": "New Blog Post",
  "content": "We just shipped **v2.0**!\n\n- Faster load times\n- New dashboard\n- Bug fixes",
  "footer": "Read more on our site"
}
```

| Field | Required | Description |
|---|---|---|
| `title` | No | Rendered **bold** as the first line |
| `content` | **Yes** | Main body text. Supports `**bold**`, `_italic_`, `~~strike~~`, `# Heading`, `- bullet` |
| `footer` | No | Rendered _italic_ as the last line |

#### Format B — n8n AI-Node Output

If your n8n workflow's AI node produces an `output` object, you can send it directly — no extra transform node needed.

```json
{
  "output": {
    "topic": "Model Context Protocol (MCP)",
    "post": "Want to connect your AI app to any tool or database?\n\n• MCP makes that possible\n• Build once, use everywhere",
    "language": "English",
    "hashtags": ["#MCP", "#AIDevelopment", "#DevTools"],
    "call_to_action": "Try the minimal Python MCP server example to get started."
  }
}
```

| Field | Maps to | Description |
|---|---|---|
| `output.topic` | Title (bold) | Post title |
| `output.post` | Content (body) | Main post text |
| `output.language` | _(ignored)_ | Informational only |
| `output.hashtags` | Footer line 1 | Joined with spaces, e.g. `#MCP #AIDevelopment` |
| `output.call_to_action` | Footer line 2 | Appended below hashtags in italic |

**Response:**

```json
{ "ok": true, "messageId": "ABCDEF123456" }
```

> [!NOTE]
> WhatsApp text messages are capped at **4,096 characters**. Longer content is rejected with a `400` error.

---

### Lookup Channel JID

```
GET /api/channel/lookup?invite=<invite_code>
```

Returns the channel metadata including its JID. See [step 3](#3-find-your-channels-jid).

---

## n8n Integration

In your n8n workflow, add an **HTTP Request** node as the final step:

| Setting | Value |
|---|---|
| Method | `POST` |
| URL | `http://<your-server-host>:3000/api/channel/post` |
| Headers | `x-api-key` = your API key |

### Option 1 — Send AI-node output directly

Set the request body to send the full output from your AI node:

```json
{
  "output": {{ $json.output }}
}
```

### Option 2 — Map fields manually

```json
{
  "title": "{{ $json.title }}",
  "content": "{{ $json.body }}",
  "footer": "{{ $json.sourceUrl }}"
}
```

> [!TIP]
> If n8n and this API run in separate Docker containers/hosts, use the appropriate internal
> hostname/IP instead of `localhost`, and make sure the port is reachable from n8n's network.

---

## Testing with cURL

### Simple format

```bash
curl -X POST http://localhost:3000/api/channel/post \
  -H "Content-Type: application/json" \
  -H "x-api-key: <your API_KEY>" \
  -d '{
    "title": "Test Post",
    "content": "Hello from the API!\n\n- Point one\n- Point two",
    "footer": "Sent via curl"
  }'
```

### n8n output format

```bash
curl -X POST http://localhost:3000/api/channel/post \
  -H "Content-Type: application/json" \
  -H "x-api-key: <your API_KEY>" \
  -d '{
    "output": {
      "topic": "Test Post from n8n",
      "post": "This is a test message.\n\n- Bullet one\n- **Bold text**",
      "language": "English",
      "hashtags": ["#Test", "#n8n", "#WhatsApp"],
      "call_to_action": "Let us know if this works!"
    }
  }'
```

---

## Project Structure

```
whatsapp-channel-api/
├── server.js          # Express server & API routes
├── whatsapp.js        # Baileys socket, connection management, send helpers
├── formatter.js       # Markdown → WhatsApp text formatting converter
├── package.json
├── .env.example       # Template — copy to .env and fill in your values
├── .gitignore
├── auth/              # (auto-created) Baileys session data — NEVER commit
└── README.md
```

---

## Production Notes

- **Process manager** — run with `pm2`, `systemd`, or Docker (`restart: unless-stopped`). The WebSocket needs to stay alive continuously.
- **HTTPS** — put it behind a reverse proxy (nginx / Caddy) if n8n calls over the public internet, since the API key travels in a plain header.
- **Backup** — back up the `./auth` folder after the first successful connection.
- **Logged out?** — if you see `Logged out` in the logs, delete `./auth` and re-scan the QR code.
- **Rate limiting** — avoid bursts of posts in a tight loop. WhatsApp can flag accounts for spam-like automated behavior.

---

## License

MIT
