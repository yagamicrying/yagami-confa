# CONFA

CONFA — Telegram Mini App for managing service orders, crew workspaces, calendar days, and operating expenses.

## Stack
- React + TypeScript + Vite
- Telegram Web Apps bridge and Telegram CloudStorage
- Supabase schema starter in `supabase/schema.sql`

## Development
```bash
npm install
npm run dev
npm run build
```

## Brand assets
- `public/confa-mark.svg` — avatar / application icon.
- `public/confa-banner.svg` — horizontal CONFA banner.
- Interface uses the brand's electric blue mark with a graphite and marble-white application surface.

## Current functionality
- Create and edit customer orders, set statuses, assignees, dates, and service categories.
- Calendar with order markers and work/off-day markers.
- Multiple locally managed crews; create, switch, and delete workspaces.
- Track crew expenses such as transport, fuel, and materials. Net revenue is calculated as completed-order revenue minus recorded expenses.
- Telegram profile name is used as the current local assignee.
- Data is stored in Telegram CloudStorage when opened inside Telegram, with localStorage as a fallback.

## Important: team collaboration
Telegram CloudStorage is private to each Telegram user. It does not share orders or crew membership with another account. The current crew switcher and expense ledger are therefore personal/local workspaces, not live multi-user teams. The SQL schema includes the starting tables for expenses and invitation tokens, but a trusted server-side Telegram initData verification flow, Supabase Auth mapping, membership policies, and invite redemption endpoint still need to be deployed before real invitations and cross-device shared access can work. Do not expose a Supabase service-role key in the frontend.

## Telegram setup
1. Create a bot with BotFather.
2. Host the app over HTTPS.
3. Set the Mini App URL in BotFather.
4. Configure Supabase and implement/deploy the trusted Telegram authentication bridge before enabling shared customer data.


## Telegram bot and shared data

The Telegram bot backend is in `supabase/functions/confa-telegram-bot`. The Mini App shared-data endpoint is in `supabase/functions/confa-sync`. Both use the same Supabase workspace, order, expense, calendar, and membership tables.

For deployment instructions and bot commands, see `supabase/functions/confa-telegram-bot/README.md`. Apply both `supabase/schema.sql` and `supabase/bot-schema.sql` before deploying. Configure `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` as Supabase function secrets. Set `VITE_SUPABASE_URL` in the Mini App build environment.

The shared sync endpoint validates Telegram Mini App `initData` server-side. The Mini App retains localStorage and Telegram CloudStorage as fallbacks. Shared server data is loaded when the Mini App starts; writes from the Mini App and bot go to the same Supabase tables. Changes made in the bot become visible in the Mini App on its next shared-data load/reopen. The current implementation does not yet include live push updates while the Mini App remains open.
