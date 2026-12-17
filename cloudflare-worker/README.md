# CONFA Telegram Bot — Cloudflare Worker

Бот работает через Telegram webhook на Cloudflare Workers. Данные хранятся в Cloudflare D1. Отдельный VPS и Firebase не нужны.

## 1. Установить Wrangler

```bash
npm install -g wrangler
wrangler login
```

## 2. Создать D1

Из корня репозитория:

```bash
cd cloudflare-worker
wrangler d1 create confa-bot
```

Скопируй выданный `database_id` в `wrangler.toml` вместо `REPLACE_WITH_D1_DATABASE_ID`.

Создай таблицы:

```bash
wrangler d1 execute confa-bot --remote --file= schema.sql
```

Если Wrangler сообщает об ошибке из-за пробела после `--file=`, используй:

```bash
wrangler d1 execute confa-bot --remote --file=schema.sql
```

## 3. Добавить секреты

```bash
wrangler secret put BOT_TOKEN
wrangler secret put WEBHOOK_SECRET
```

Для `WEBHOOK_SECRET` используй случайную строку из латинских букв и цифр длиной 32–64 символа. Не публикуй её.

## 4. Опубликовать Worker

```bash
wrangler deploy
```

Сохрани URL Worker из вывода команды. Он будет выглядеть примерно так:
`https://confa-telegram-bot.<account>.workers.dev`

## 5. Установить Telegram webhook

Подставь URL Worker, токен бота и тот же WEBHOOK_SECRET:

```bash
curl -X POST "https://api.telegram.org/bot<TOKEN>/setWebhook" \
  -d "url=https://<worker-url>/telegram" \
  -d "secret_token=<WEBHOOK_SECRET>"
```

Проверить состояние webhook:

```bash
curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"
```

Проверить Worker: открой `https://<worker-url>/health`, ответ должен быть `ok`.

## Возможности первой версии

- Создание заказа: клиент, телефон, категория, описание, адрес, сумма.
- Список активных и закрытых заказов.
- Закрытие заказа кнопкой.
- Добавление расходов.
- Статистика по заказам и расходам.
- Данные пользователей разделены по Telegram ID.

Секреты не добавляй в Git. Старую реализацию в папке `bot/` пока оставили как архив; Cloudflare-версия находится в `cloudflare-worker/`.
