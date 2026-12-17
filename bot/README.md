# CONFA Telegram Bot

A standalone Python bot for personal order and expense tracking. It uses its own Firestore collections and does not read or modify the Mini App's current storage.

## Features
- Create orders with client, phone, category, description, address and amount.
- Browse active and closed orders, newest first.
- Open an order card and close it.
- Record expenses by category.
- Monthly revenue, expenses and net difference.

## Setup
1. Create a bot with [@BotFather](https://t.me/BotFather) and copy its token.
2. Create a Firebase project and enable Cloud Firestore.
3. Create a Firebase service account and download its JSON key.
4. Install Python 3.10+ and dependencies:
   ```bash
   cd bot
   python -m venv .venv
   source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
   pip install -r requirements.txt
   ```
5. Set environment variables from `.env.example`. For local development, create `.env` in the `bot` folder. Do not commit credentials.
6. Run `python main.py`.

## Firestore layout
```
confa_bot_users/{telegram_user_id}/orders/{order_id}
confa_bot_users/{telegram_user_id}/expenses/{expense_id}
```

Each Telegram account sees its own records. Set `ADMIN_IDS` to a comma-separated allowlist of Telegram numeric user IDs before deployment. For production, run the bot continuously on a server or worker that supports long polling.

## Note
The Mini App remains unchanged. This bot currently stores data separately in Firestore.
