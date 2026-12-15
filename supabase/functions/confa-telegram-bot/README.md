# CONFA Telegram bot

The Telegram bot lives in `supabase/functions/confa-telegram-bot` and uses the same workspace tables as the Mini App schema.

## Features
- Orders: list recent orders and change their status.
- Create orders through a guided chat flow (customer, address, price, date, note).
- Expenses: list recent expenses and add a new expense.
- Calendar: view scheduled orders and work/off days for the current month.
- Crew: list members in the active workspace.
- Finance: completed-order revenue, expenses, and net result for the current month.
- Inline menu and slash commands.

## Required secrets
Never commit real credentials. Set these in the Supabase project:
```sh
supabase secrets set TELEGRAM_BOT_TOKEN="YOUR_ROTATED_BOT_TOKEN"
supabase secrets set TELEGRAM_WEBHOOK_SECRET="A_LONG_RANDOM_SECRET"
supabase secrets set SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
supabase secrets set SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY"
```

Rotate any bot token that has been pasted into a chat, issue, commit, or other shared location via @BotFather before deployment.

## Deploy
1. Apply `supabase/schema.sql`, then `supabase/bot-schema.sql` in the Supabase SQL editor.
2. Install Supabase CLI and link the project: `supabase link --project-ref YOUR_PROJECT_REF`.
3. Deploy: `supabase functions deploy confa-telegram-bot --no-verify-jwt`.
4. Set the secrets above.
5. Set \`VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co\` in the Mini App build environment and rebuild/redeploy the Mini App.\n6. Register the webhook (replace values; do not commit this URL or token):
```sh
curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=$SUPABASE_URL/functions/v1/confa-telegram-bot" \
  -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
```

## Commands
`/start`, `/menu`, `/orders`, `/neworder`, `/expenses`, `/addexpense`, `/calendar`, `/team`, `/summary`, `/help`, `/cancel`.

## Important synchronization note
The bot writes to the shared relational tables (`jobs`, `expenses`, `workspace_days`, `workspace_members`). The current Mini App still uses per-user Telegram CloudStorage in `src/storage.ts`; it does not yet read/write these shared tables. Therefore true live two-way synchronization is not active until the Mini App is migrated to the same authenticated Supabase API. This bot backend is the server-side foundation; do not treat deployment alone as completing Mini App sync.
