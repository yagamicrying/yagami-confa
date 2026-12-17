export interface Env {
  DB: D1Database;
  BOT_TOKEN: string;
  WEBHOOK_SECRET: string;
}

type TgMessage = {
  message_id: number;
  chat: { id: number };
  from?: { id: number; first_name?: string };
  text?: string;
};

type TgUpdate = {
  message?: TgMessage;
  callback_query?: {
    id: string;
    from: { id: number };
    message?: { chat: { id: number } };
    data?: string;
  };
};

const api = (env: Env, method: string) => `https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`;

async function telegram(env: Env, method: string, payload: Record<string, unknown>) {
  const response = await fetch(api(env, method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) console.error("Telegram API error", method, await response.text());
  return response;
}

async function send(env: Env, chatId: number, text: string, replyMarkup?: unknown) {
  return telegram(env, "sendMessage", {
    chat_id: chatId,
    text,
    reply_markup: replyMarkup,
  });
}

const menu = {
  keyboard: [
    [{ text: "📦 Новый заказ" }, { text: "📋 Активные" }],
    [{ text: "✅ Закрытые" }, { text: "📊 Статистика" }],
    [{ text: "💸 Расходы" }],
  ],
  resize_keyboard: true,
};

async function setState(db: D1Database, userId: number, state: string, data: unknown = {}) {
  await db.prepare(`INSERT INTO user_states (user_id, state, data)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET state=excluded.state, data=excluded.data`)
    .bind(userId, state, JSON.stringify(data)).run();
}

async function getState(db: D1Database, userId: number) {
  return db.prepare("SELECT state, data FROM user_states WHERE user_id = ?")
    .bind(userId).first<{ state: string; data: string }>();
}

async function clearState(db: D1Database, userId: number) {
  await db.prepare("DELETE FROM user_states WHERE user_id = ?").bind(userId).run();
}

async function handleText(env: Env, msg: TgMessage) {
  const chatId = msg.chat.id;
  const userId = msg.from?.id;
  const text = (msg.text || "").trim();
  if (!userId) return;

  if (text === "/start") {
    await clearState(env.DB, userId);
    await send(env, chatId, "CONFA — учёт заказов и расходов. Выбери действие:", menu);
    return;
  }

  const state = await getState(env.DB, userId);
  if (state) {
    const data = JSON.parse(state.data || "{}") as Record<string, unknown>;

    if (state.state === "order_client") {
      data.client = text;
      await setState(env.DB, userId, "order_phone", data);
      await send(env, chatId, "Телефон клиента:");
      return;
    }
    if (state.state === "order_phone") {
      data.phone = text;
      await setState(env.DB, userId, "order_category", data);
      await send(env, chatId, "Категория заказа: услуга, монтаж, ремонт или другое.");
      return;
    }
    if (state.state === "order_category") {
      data.category = text;
      await setState(env.DB, userId, "order_description", data);
      await send(env, chatId, "Краткое описание заказа:");
      return;
    }
    if (state.state === "order_description") {
      data.description = text;
      await setState(env.DB, userId, "order_address", data);
      await send(env, chatId, "Адрес:");
      return;
    }
    if (state.state === "order_address") {
      data.address = text;
      await setState(env.DB, userId, "order_price", data);
      await send(env, chatId, "Стоимость в рублях (только число):");
      return;
    }
    if (state.state === "order_price") {
      const price = Number(text.replace(",", ".").replace(/\s/g, ""));
      if (!Number.isFinite(price) || price < 0) {
        await send(env, chatId, "Введи корректную сумму числом:");
        return;
      }
      const id = crypto.randomUUID();
      await env.DB.prepare(`INSERT INTO orders
        (id, user_id, client, phone, category, description, address, price, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', datetime('now'))`)
        .bind(id, userId, data.client, data.phone, data.category, data.description, data.address, price).run();
      await clearState(env.DB, userId);
      await send(env, chatId, `Заказ сохранён. №${id.slice(0, 8)}\nКлиент: ${data.client}\nСтоимость: ${price} ₽`, menu);
      return;
    }
    if (state.state === "expense_amount") {
      const amount = Number(text.replace(",", ".").replace(/\s/g, ""));
      if (!Number.isFinite(amount) || amount <= 0) {
        await send(env, chatId, "Введи корректную сумму числом:");
        return;
      }
      data.amount = amount;
      await setState(env.DB, userId, "expense_note", data);
      await send(env, chatId, "Комментарий к расходу (или отправь —):");
      return;
    }
    if (state.state === "expense_category") {
      data.category = text;
      await setState(env.DB, userId, "expense_amount", data);
      await send(env, chatId, "Сумма расхода в рублях:");
      return;
    }
    if (state.state === "expense_note") {
      await env.DB.prepare("INSERT INTO expenses (id, user_id, category, amount, note, created_at) VALUES (?, ?, ?, ?, ?, datetime('now'))")
        .bind(crypto.randomUUID(), userId, data.category, data.amount, text === "—" ? "" : text).run();
      await clearState(env.DB, userId);
      await send(env, chatId, "Расход сохранён.", menu);
      return;
    }
  }

  if (text === "📦 Новый заказ") {
    await setState(env.DB, userId, "order_client");
    await send(env, chatId, "Имя клиента:");
  } else if (text === "💸 Расходы") {
    await setState(env.DB, userId, "expense_category");
    await send(env, chatId, "Категория расхода: транспорт, топливо, расходники или другое.");
  } else if (text === "📋 Активные" || text === "✅ Закрытые") {
    const status = text === "📋 Активные" ? "active" : "closed";
    const rows = await env.DB.prepare("SELECT id, client, description, price FROM orders WHERE user_id = ? AND status = ? ORDER BY created_at DESC LIMIT 20")
      .bind(userId, status).all<{ id: string; client: string; description: string; price: number }>();
    if (!rows.results.length) {
      await send(env, chatId, "Заказов пока нет.", menu);
      return;
    }
    for (const row of rows.results) {
      const buttons = status === "active" ? [[{ text: "Закрыть заказ", callback_data: `close:${row.id}` }]] : undefined;
      await send(env, chatId, `Заказ ${row.id.slice(0, 8)}\nКлиент: ${row.client}\n${row.description}\nСумма: ${row.price} ₽`, buttons ? { inline_keyboard: buttons } : undefined);
    }
  } else if (text === "📊 Статистика") {
    const stats = await env.DB.prepare(`SELECT
      SUM(CASE WHEN status='closed' THEN 1 ELSE 0 END) AS closed_count,
      SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active_count,
      SUM(CASE WHEN status='closed' THEN price ELSE 0 END) AS revenue
      FROM orders WHERE user_id = ?`).bind(userId)
      .first<{ closed_count: number | null; active_count: number | null; revenue: number | null }>();
    const expenses = await env.DB.prepare("SELECT SUM(amount) AS total FROM expenses WHERE user_id = ?")
      .bind(userId).first<{ total: number | null }>();
    const revenue = stats?.revenue || 0;
    const cost = expenses?.total || 0;
    await send(env, chatId, `Статистика за всё время\nЗакрыто заказов: ${stats?.closed_count || 0}\nАктивных: ${stats?.active_count || 0}\nВыручка: ${revenue} ₽\nРасходы: ${cost} ₽\nРазница: ${revenue - cost} ₽`, menu);
  } else {
    await send(env, chatId, "Выбери действие в меню.", menu);
  }
}

async function handleCallback(env: Env, update: TgUpdate) {
  const query = update.callback_query;
  if (!query?.data || !query.message) return;
  const chatId = query.message.chat.id;
  const userId = query.from.id;
  if (query.data.startsWith("close:")) {
    const id = query.data.slice(6);
    const result = await env.DB.prepare("UPDATE orders SET status='closed', closed_at=datetime('now') WHERE id=? AND user_id=? AND status='active'")
      .bind(id, userId).run();
    await telegram(env, "answerCallbackQuery", { callback_query_id: query.id, text: result.meta.changes ? "Заказ закрыт" : "Заказ не найден" });
    await send(env, chatId, result.meta.changes ? "Заказ переведён в закрытые." : "Не удалось закрыть заказ.", menu);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health") return new Response("ok");
    if (url.pathname !== "/telegram") return new Response("Not found", { status: 404 });
    if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
      return new Response("Unauthorized", { status: 401 });
    }
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    const update = await request.json<TgUpdate>();
    if (update.callback_query) await handleCallback(env, update);
    else if (update.message) await handleText(env, update.message);
    return new Response("ok");
  },
};