export interface Env {
  DB: D1Database;
  BOT_TOKEN: string;
  WEBHOOK_SECRET: string;
}

type TgMessage = {
  message_id: number;
  chat: { id: number; type?: "private" | "group" | "supergroup" | "channel"; title?: string };
  from?: { id: number; first_name?: string };
  text?: string;
};

type TgUpdate = {
  message?: TgMessage;
  callback_query?: {
    id: string;
    from: { id: number };
    message?: { message_id: number; chat: { id: number } };
    data?: string;
  };
};

type FlowState =
  | "order_client"
  | "order_phone"
  | "order_category"
  | "order_description"
  | "order_address"
  | "order_price"
  | "expense_category"
  | "expense_amount"
  | "expense_note";

type FlowData = Record<string, string | number>;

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

async function send(env: Env, chatId: number, text: string, replyMarkup?: unknown, parseMode?: "HTML") {
  return telegram(env, "sendMessage", {
    chat_id: chatId,
    text,
    reply_markup: replyMarkup,
    ...(parseMode ? { parse_mode: parseMode } : {}),
  });
}

const menu = {
  inline_keyboard: [
    [{ text: "📦 Новый заказ", callback_data: "menu:new_order" }, { text: "📋 Активные", callback_data: "menu:active" }],
    [{ text: "✅ Закрытые", callback_data: "menu:closed" }, { text: "📊 Статистика", callback_data: "menu:stats" }],
    [{ text: "💸 Расходы", callback_data: "menu:expenses" }],
  ],
};

const navigation = {
  cancel: { text: "✖️ Отмена", callback_data: "nav:cancel" },
  back: { text: "⬅️ Назад", callback_data: "nav:back" },
  skip: { text: "⏭ Пропустить", callback_data: "nav:skip" },
};

function flowKeyboard(state: FlowState) {
  const rows: { text: string; callback_data: string }[][] = [];
  if (state === "order_category") {
    rows.push(
      [{ text: "Услуга", callback_data: "value:Услуга" }, { text: "Монтаж", callback_data: "value:Монтаж" }],
      [{ text: "Ремонт", callback_data: "value:Ремонт" }, { text: "Другое", callback_data: "value:Другое" }],
    );
  }
  if (state === "expense_category") {
    rows.push(
      [{ text: "Транспорт", callback_data: "value:Транспорт" }, { text: "Топливо", callback_data: "value:Топливо" }],
      [{ text: "Расходники", callback_data: "value:Расходники" }, { text: "Другое", callback_data: "value:Другое" }],
    );
  }

  const optional = ["order_phone", "order_description", "order_address", "expense_note"].includes(state);
  const hasPrevious = !["order_client", "expense_category"].includes(state);
  const controls: { text: string; callback_data: string }[] = [];
  if (hasPrevious) controls.push(navigation.back);
  if (optional) controls.push(navigation.skip);
  controls.push(navigation.cancel);
  rows.push(controls);

  return { inline_keyboard: rows };
}

const prompts: Record<FlowState, string> = {
  order_client: "📦 <b>Новый заказ · 1/6</b>\n\nКак зовут клиента?",
  order_phone: "📦 <b>Новый заказ · 2/6</b>\n\nНомер телефона клиента. Поле необязательное.",
  order_category: "📦 <b>Новый заказ · 3/6</b>\n\nВыбери категорию или напиши свою:",
  order_description: "📦 <b>Новый заказ · 4/6</b>\n\nКратко опиши заказ. Поле необязательное.",
  order_address: "📦 <b>Новый заказ · 5/6</b>\n\nУкажи адрес. Поле необязательное.",
  order_price: "📦 <b>Новый заказ · 6/6</b>\n\nСтоимость в рублях. Введи только число:",
  expense_category: "💸 <b>Новый расход · 1/3</b>\n\nВыбери категорию:",
  expense_amount: "💸 <b>Новый расход · 2/3</b>\n\nВведи сумму в рублях:",
  expense_note: "💸 <b>Новый расход · 3/3</b>\n\nДобавь комментарий. Поле необязательное:",
};

async function promptState(env: Env, chatId: number, state: FlowState) {
  return send(env, chatId, prompts[state], flowKeyboard(state), "HTML");
}

async function setState(db: D1Database, userId: number, state: FlowState, data: FlowData = {}) {
  await db.prepare(`INSERT INTO user_states (user_id, state, data)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET state=excluded.state, data=excluded.data`)
    .bind(userId, state, JSON.stringify(data)).run();
}

async function getState(db: D1Database, userId: number) {
  return db.prepare("SELECT state, data FROM user_states WHERE user_id = ?")
    .bind(userId).first<{ state: FlowState; data: string }>();
}

async function clearState(db: D1Database, userId: number) {
  await db.prepare("DELETE FROM user_states WHERE user_id = ?").bind(userId).run();
}

async function ensureGroupLinksTable(db: D1Database) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS group_links (
    chat_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    chat_title TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (chat_id, user_id)
  )`).run();
}

async function notifyLinkedGroups(env: Env, userId: number, message: string) {
  await ensureGroupLinksTable(env.DB);
  const links = await env.DB.prepare("SELECT DISTINCT chat_id FROM group_links WHERE user_id = ?")
    .bind(userId).all<{ chat_id: string }>();
  for (const link of links.results) {
    await send(env, Number(link.chat_id), message, undefined, "HTML");
  }
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] || char);
}

function money(value: number): string {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value);
}

const previousState: Partial<Record<FlowState, FlowState>> = {
  order_phone: "order_client",
  order_category: "order_phone",
  order_description: "order_category",
  order_address: "order_description",
  order_price: "order_address",
  expense_amount: "expense_category",
  expense_note: "expense_amount",
};

const menuActions = ["📦 Новый заказ", "📋 Активные", "✅ Закрытые", "📊 Статистика", "💸 Расходы"];

async function saveExpense(env: Env, userId: number, chatId: number, data: FlowData) {
  await env.DB.prepare("INSERT INTO expenses (id, user_id, category, amount, note, created_at) VALUES (?, ?, ?, ?, ?, datetime('now'))")
    .bind(crypto.randomUUID(), userId, data.category || "Другое", data.amount, data.note || "").run();
  await clearState(env.DB, userId);
  await send(env, chatId,
    `✅ <b>Расход сохранён</b>\n\nКатегория: ${escapeHtml(data.category || "Другое")}\nСумма: <b>${money(Number(data.amount))} ₽</b>${data.note ? `\nКомментарий: ${escapeHtml(data.note)}` : ""}`,
    menu, "HTML");
}

async function handleText(env: Env, msg: TgMessage) {
  const chatId = msg.chat.id;
  const userId = msg.from?.id;
  const text = (msg.text || "").trim();
  if (!userId) return;

  const command = text.split(/\\s/, 1)[0].split("@")[0].toLowerCase();
  const isGroup = msg.chat.type === "group" || msg.chat.type === "supergroup";

  if (isGroup && (command === "/connect" || command === "/disconnect")) {
    await ensureGroupLinksTable(env.DB);
    if (command === "/connect") {
      await env.DB.prepare(`INSERT INTO group_links (chat_id, user_id, chat_title)
        VALUES (?, ?, ?)
        ON CONFLICT(chat_id, user_id) DO UPDATE SET chat_title=excluded.chat_title`)
        .bind(String(chatId), userId, msg.chat.title || "Группа").run();
      await send(env, chatId,
        `🔔 <b>Уведомления CONFA подключены</b>\n\nЗаказы, которые создаёт пользователь, выполнивший /connect, будут приходить в эту группу.\n\nКаждому участнику, чьи заказы нужно показывать здесь, необходимо один раз отправить /connect.`,
        undefined, "HTML");
    } else {
      await env.DB.prepare("DELETE FROM group_links WHERE chat_id = ? AND user_id = ?")
        .bind(String(chatId), userId).run();
      await send(env, chatId, "🔕 Уведомления этого пользователя отключены для группы.");
    }
    return;
  }

  if (isGroup && command === "/start") {
    await send(env, chatId, "Я CONFA. Чтобы подключить уведомления о заказах этого аккаунта, отправь /connect. Отключить — /disconnect.");
    return;
  }

  if (text === "/start") {
    await clearState(env.DB, userId);
    await send(env, chatId, "👋 <b>CONFA</b>\nУчёт заказов, расходов и финансов.\n\nВыбери нужный раздел:", menu, "HTML");
    return;
  }

  let state = await getState(env.DB, userId);
  let data: FlowData = state ? JSON.parse(state.data || "{}") as FlowData : {};

  if (text === navigation.cancel.text && state) {
    await clearState(env.DB, userId);
    await send(env, chatId, "Действие отменено. Ты вернулся в главное меню.", menu);
    return;
  }

  if (text === navigation.back.text && state) {
    const previous = previousState[state.state];
    if (!previous) {
      await promptState(env, chatId, state.state);
      return;
    }
    await setState(env.DB, userId, previous, data);
    await promptState(env, chatId, previous);
    return;
  }

  if (text === navigation.skip.text && state) {
    const nextBySkip: Partial<Record<FlowState, FlowState>> = {
      order_phone: "order_category",
      order_description: "order_address",
      order_address: "order_price",
    };
    const next = nextBySkip[state.state];
    if (next) {
      if (state.state === "order_phone") data.phone = "";
      if (state.state === "order_description") data.description = "";
      if (state.state === "order_address") data.address = "";
      await setState(env.DB, userId, next, data);
      await promptState(env, chatId, next);
      return;
    }
    if (state.state === "expense_note") {
      await saveExpense(env, userId, chatId, data);
      return;
    }
  }

  // Main-menu actions always work, even in the middle of a form.
  if (menuActions.includes(text)) {
    if (state) await clearState(env.DB, userId);
    state = null;
    data = {};
  }

  if (state) {
    switch (state.state) {
      case "order_client":
        if (!text) {
          await promptState(env, chatId, state.state);
          return;
        }
        data.client = text;
        await setState(env.DB, userId, "order_phone", data);
        await promptState(env, chatId, "order_phone");
        return;

      case "order_phone":
        data.phone = text;
        await setState(env.DB, userId, "order_category", data);
        await promptState(env, chatId, "order_category");
        return;

      case "order_category":
        data.category = text;
        await setState(env.DB, userId, "order_description", data);
        await promptState(env, chatId, "order_description");
        return;

      case "order_description":
        data.description = text;
        await setState(env.DB, userId, "order_address", data);
        await promptState(env, chatId, "order_address");
        return;

      case "order_address":
        data.address = text;
        await setState(env.DB, userId, "order_price", data);
        await promptState(env, chatId, "order_price");
        return;

      case "order_price": {
        const price = Number(text.replace(",", ".").replace(/\s/g, ""));
        if (!Number.isFinite(price) || price < 0) {
          await send(env, chatId, "⚠️ Введи корректную сумму числом. Например: 12500", flowKeyboard("order_price"));
          return;
        }
        const id = crypto.randomUUID();
        await env.DB.prepare(`INSERT INTO orders
          (id, user_id, client, phone, category, description, address, price, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', datetime('now'))`)
          .bind(id, userId, data.client || "", data.phone || "", data.category || "", data.description || "", data.address || "", price).run();
        await clearState(env.DB, userId);
        const orderSummary = `🆕 <b>Новый заказ в CONFA</b>\n\n<b>№${id.slice(0, 8)}</b>\n👤 Клиент: ${escapeHtml(data.client)}\n🏷 Категория: ${escapeHtml(data.category)}\n💰 Сумма: <b>${money(price)} ₽</b>${data.phone ? `\n☎️ Телефон: ${escapeHtml(data.phone)}` : ""}${data.description ? `\n📝 Описание: ${escapeHtml(data.description)}` : ""}${data.address ? `\n📍 Адрес: ${escapeHtml(data.address)}` : ""}\n\nСоздал: ${escapeHtml(msg.from?.first_name || "Участник")}`;
        await send(env, chatId,
          `✅ <b>Заказ создан</b>\n\n<b>№${id.slice(0, 8)}</b>\nКлиент: ${escapeHtml(data.client)}\nКатегория: ${escapeHtml(data.category)}\nСумма: <b>${money(price)} ₽</b>`,
          menu, "HTML");
        await notifyLinkedGroups(env, userId, orderSummary);
        return;
      }

      case "expense_category":
        data.category = text;
        await setState(env.DB, userId, "expense_amount", data);
        await promptState(env, chatId, "expense_amount");
        return;

      case "expense_amount": {
        const amount = Number(text.replace(",", ".").replace(/\s/g, ""));
        if (!Number.isFinite(amount) || amount <= 0) {
          await send(env, chatId, "⚠️ Введи корректную сумму числом. Например: 850", flowKeyboard("expense_amount"));
          return;
        }
        data.amount = amount;
        await setState(env.DB, userId, "expense_note", data);
        await promptState(env, chatId, "expense_note");
        return;
      }

      case "expense_note":
        data.note = text === "—" ? "" : text;
        await saveExpense(env, userId, chatId, data);
        return;
    }
  }

  if (text === "📦 Новый заказ") {
    await setState(env.DB, userId, "order_client");
    await promptState(env, chatId, "order_client");
  } else if (text === "💸 Расходы") {
    await setState(env.DB, userId, "expense_category");
    await promptState(env, chatId, "expense_category");
  } else if (text === "📋 Активные" || text === "✅ Закрытые") {
    const status = text === "📋 Активные" ? "active" : "closed";
    const rows = await env.DB.prepare("SELECT id, client, phone, category, description, address, price, created_at FROM orders WHERE user_id = ? AND status = ? ORDER BY created_at DESC LIMIT 20")
      .bind(userId, status).all<{ id: string; client: string; phone: string; category: string; description: string; address: string; price: number; created_at: string }>();
    if (!rows.results.length) {
      await send(env, chatId, status === "active" ? "📭 <b>Активных заказов пока нет</b>" : "📭 <b>Закрытых заказов пока нет</b>", menu, "HTML");
      return;
    }
    await send(env, chatId, status === "active" ? "📋 <b>Активные заказы</b>" : "✅ <b>Закрытые заказы</b>", undefined, "HTML");
    for (const row of rows.results) {
      const card = [
        `<b>Заказ №${row.id.slice(0, 8)}</b>`,
        `👤 ${escapeHtml(row.client)}`,
        row.category ? `🏷 ${escapeHtml(row.category)}` : "",
        row.phone ? `☎️ ${escapeHtml(row.phone)}` : "",
        row.description ? `📝 ${escapeHtml(row.description)}` : "",
        row.address ? `📍 ${escapeHtml(row.address)}` : "",
        `💰 <b>${money(row.price)} ₽</b>`,
      ].filter(Boolean).join("\n");
      const buttons = status === "active" ? [[{ text: "✅ Закрыть заказ", callback_data: `close:${row.id}` }]] : undefined;
      await send(env, chatId, card, buttons ? { inline_keyboard: buttons } : undefined, "HTML");
    }
    await send(env, chatId, "Готово. Выбери следующий раздел:", menu);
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
    await send(env, chatId,
      `📊 <b>Финансовая сводка</b>\n<i>За всё время</i>\n\n📦 Заказы\n├ Активные: <b>${stats?.active_count || 0}</b>\n└ Закрытые: <b>${stats?.closed_count || 0}</b>\n\n💵 Финансы\n├ Выручка: <b>${money(revenue)} ₽</b>\n├ Расходы: <b>${money(cost)} ₽</b>\n└ Разница: <b>${money(revenue - cost)} ₽</b>`,
      menu, "HTML");
  } else {
    await send(env, chatId, "Выбери действие в главном меню.", menu);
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
    await telegram(env, "answerCallbackQuery", {
      callback_query_id: query.id,
      text: result.meta.changes ? "Заказ закрыт" : "Заказ не найден",
    });
    await send(env, chatId, result.meta.changes ? "✅ Заказ переведён в закрытые." : "⚠️ Не удалось закрыть заказ.", menu);
    return;
  }

  await telegram(env, "answerCallbackQuery", { callback_query_id: query.id });

  const menuLabels: Record<string, string> = {
    "menu:new_order": "📦 Новый заказ",
    "menu:active": "📋 Активные",
    "menu:closed": "✅ Закрытые",
    "menu:stats": "📊 Статистика",
    "menu:expenses": "💸 Расходы",
  };
  if (menuLabels[query.data]) {
    await handleText(env, { message_id: query.message.message_id, chat: { id: chatId }, from: { id: userId }, text: menuLabels[query.data] });
    return;
  }
  if (query.data === "nav:back" || query.data === "nav:skip" || query.data === "nav:cancel") {
    const label = query.data === "nav:back" ? navigation.back.text
      : query.data === "nav:skip" ? navigation.skip.text : navigation.cancel.text;
    await handleText(env, { message_id: query.message.message_id, chat: { id: chatId }, from: { id: userId }, text: label });
    return;
  }
  if (query.data.startsWith("value:")) {
    await handleText(env, { message_id: query.message.message_id, chat: { id: chatId }, from: { id: userId }, text: query.data.slice(6) });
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
