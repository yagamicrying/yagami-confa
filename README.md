# CONFA

CONFA is a Telegram Mini App for small field-service teams to manage customers, jobs, deadlines, categories, and working days.

## Stack
- React + TypeScript + Vite
- Telegram Web Apps SDK (runtime bridge)
- Supabase-ready data layer (schema in `supabase/schema.sql`)
- Local demo persistence until Supabase credentials are configured

## Development
```bash
npm install
npm run dev
```

Create `.env` from `.env.example` and provide Supabase credentials to enable shared cloud storage.

## Telegram setup
1. Create a bot with BotFather.
2. Host the built app over HTTPS.
3. Set the Mini App URL in BotFather.
4. Configure Supabase and deploy a trusted Telegram initData verification endpoint before enabling shared production access.

## Current MVP
Customer/job CRUD, statuses, service categories, calendar with work/off days, filters, and group workspace UI. Local mode is intended for prototyping only; it is not multi-device synchronization.
