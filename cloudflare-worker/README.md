# Cloudflare Worker

Эта папка содержит серверную часть CONFA: Telegram webhook, бизнес-логику и доступ к Cloudflare D1.

## Локальная разработка

Требования: Node.js 20+ и npm.

```bash
npm install
npx wrangler login
npm run dev
```

Для локального запуска создай файл `.dev.vars` в этой папке:

```dotenv
BOT_TOKEN=токен_из_BotFather
WEBHOOK_SECRET=случайная_строка_32-64_символа
```

Не коммить `.dev.vars` и никогда не публикуй секреты.

## Деплой

Проект публикуется через Cloudflare Workers Builds из GitHub:

- Root directory: `cloudflare-worker`
- Deploy command: `npm run deploy`
- Build command: оставить пустым

Worker и D1 binding описаны в `wrangler.toml`. Секреты `BOT_TOKEN` и `WEBHOOK_SECRET` задаются в Cloudflare Dashboard → Worker → Settings → Variables and Secrets.

## D1

База `confa-bot` уже создана, схема хранится в `schema.sql`.

Для новой среды:

```bash
npm run db:init
```

Команда применяет схему к удалённой D1. Не запускай её без необходимости на уже настроенной базе; SQL использует `IF NOT EXISTS`, но перед любыми изменениями схемы делай резервную копию.

## Telegram webhook

После деплоя Telegram должен отправлять обновления на:

```text
https://yagami-confa.yagamicrying.workers.dev/telegram
```

Webhook устанавливается один раз через Telegram Bot API методом `setWebhook`. В запросе передаётся тот же `WEBHOOK_SECRET`, который сохранён в Cloudflare. Проверка состояния — метод `getWebhookInfo`.

Проверка Worker:

```text
https://yagami-confa.yagamicrying.workers.dev/health
```

Ожидаемый ответ: `ok`.

## Текущие функции

- создание заказов;
- списки активных и закрытых заказов;
- закрытие заказа;
- учёт расходов;
- статистика по заказам и расходам;
- уведомления о новых заказах в Telegram-группах.

Данные заказов и расходов по-прежнему изолированы по Telegram user ID. Группы используются для уведомлений: каждый участник подключает уведомления отдельно командой `/connect` в нужной группе. Отключение — `/disconnect`. Бот отправляет в группу карточку нового заказа, созданного подключившимся пользователем.
