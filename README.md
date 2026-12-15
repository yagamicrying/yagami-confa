# CONFA

CONFA — Telegram Mini App for managing customer orders and crew work.

## Telegram bot (plain chat, no Mini App)

The bot provides two actions directly in Telegram:
- **➕ Создать заявку** — asks for client name, address, price and an optional note.
- **📋 Активные заявки** — lists open jobs with a **✅ Закрыть заявку** button.

The bot and Mini App use the same per-Telegram-user data record in Cloudflare KV. The Worker exposes:
- `POST /telegram/webhook` — Telegram bot updates.
- `GET/POST /api/sync` — Mini App shared data API, authenticated by Telegram Web App `initData`.

## Cloudflare setup (one time)

1. Create a KV namespace in Cloudflare Workers & Pages → KV, for example `CONFA_DATA`.
2. Copy its namespace ID into `wrangler.toml`, replacing `REPLACE_WITH_KV_NAMESPACE_ID`.
3. In Worker settings → Variables and Secrets, add these **secrets**:
   - `TELEGRAM_BOT_TOKEN` — the bot token from BotFather.
   - `TELEGRAM_WEBHOOK_SECRET` — a random secret string (at least 32 characters).
4. Set the Mini App build variable `VITE_CONFA_API_URL` to the Worker origin, e.g. `https://yagami-confa.<your-subdomain>.workers.dev`.
5. Deploy the Worker.
6. Register the webhook once by calling Telegram's `setWebhook` method with:
   - URL: `https://<your-worker-domain>/telegram/webhook`
   - `secret_token`: the exact value of `TELEGRAM_WEBHOOK_SECRET`
   - `allowed_updates`: `["message","callback_query"]`

Do not put the bot token in source files or commit it to GitHub. If a token has been pasted into a chat or committed, revoke it with BotFather and use a fresh one.

## Development

```bash
npm install
npm run dev
npm run build
```

The Mini App keeps Telegram CloudStorage/localStorage as fallback when it is opened outside the configured Telegram/Cloudflare shared-data flow.
