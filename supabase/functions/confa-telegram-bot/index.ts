import { createClient } from 'npm:@supabase/supabase-js@2.49.1'

const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN')!
const WEBHOOK_SECRET = Deno.env.get('TELEGRAM_WEBHOOK_SECRET')!
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
const API = `https://api.telegram.org/bot${BOT_TOKEN}`

type TgUser = { id: number; first_name?: string; last_name?: string; username?: string }
type TgMessage = { message_id: number; text?: string; chat: { id: number }; from?: TgUser }
type Update = { message?: TgMessage; callback_query?: { id: string; data?: string; from: TgUser; message?: TgMessage } }

async function telegram(method: string, body: Record<string, unknown>) {
  const response = await fetch(`${API}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!result.ok) console.error('Telegram API error:', method, result.description)
  return result
}
const send = (chatId: number, text: string, reply_markup?: unknown) =>
  telegram('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', reply_markup })
const answerCallback = (id: string, text = '') =>
  telegram('answerCallbackQuery', { callback_query_id: id, text })
const keyboard = (rows: { text: string; callback_data: string }[][]) => ({
  inline_keyboard: rows.map(row => row.map(button => ({ ...button }))),
})
const esc = (value: unknown) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const money = (value: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(value) + ' ₽'
const date = (value?: string | null) => value ? new Date(value + 'T00:00:00').toLocaleDateString('ru-RU') : 'не назначена'

async function getWorkspace(telegramId: number, displayName: string) {
  const { data: profileId, error: profileError } = await supabase.rpc('confa_bot_ensure_profile', {
    p_telegram_id: telegramId, p_display_name: displayName,
  })
  if (profileError || !profileId) throw new Error(profileError?.message ?? 'Не удалось создать профиль')
  const { data: memberships, error } = await supabase.from('workspace_members')
    .select('workspace_id, role, workspaces(id,name)')
    .eq('profile_id', profileId)
    .order('joined_at', { ascending: true })
  if (error) throw error
  const membership = memberships?.[0] as any
  if (!membership) throw new Error('Пока нет доступной бригады')
  return { profileId, workspaceId: membership.workspace_id as string, workspaceName: membership.workspaces?.name as string }
}
async function setState(id: number, state: string, payload: Record<string, unknown> = {}) {
  await supabase.from('telegram_bot_sessions').upsert({ telegram_id: id, state, payload, updated_at: new Date().toISOString() })
}
async function getState(id: number) {
  const { data } = await supabase.from('telegram_bot_sessions').select('state,payload').eq('telegram_id', id).maybeSingle()
  return data ?? null
}
async function clearState(id: number) {
  await supabase.from('telegram_bot_sessions').delete().eq('telegram_id', id)
}
function mainMenu() {
  return keyboard([
    [{ text: '📋 Заказы', callback_data: 'orders' }, { text: '➕ Новый заказ', callback_data: 'new_order' }],
    [{ text: '💸 Расходы', callback_data: 'expenses' }, { text: '➕ Добавить расход', callback_data: 'new_expense' }],
    [{ text: '📅 Календарь', callback_data: 'calendar' }, { text: '👷 Бригада', callback_data: 'team' }],
    [{ text: '📊 Финансы', callback_data: 'summary' }],
  ])
}
async function showOrders(chatId: number, workspaceId: string) {
  const { data, error } = await supabase.from('jobs').select('*').eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false }).limit(12)
  if (error) throw error
  if (!data?.length) return send(chatId, 'Заказов пока нет.', mainMenu())
  for (const job of data) {
    const status = ({ new: 'Новый', progress: 'В работе', done: 'Завершён', cancelled: 'Отменён' } as Record<string,string>)[job.status] ?? job.status
    await send(chatId,
      `<b>${esc(job.customer_name)}</b> · ${money(Number(job.price))}\n📍 ${esc(job.address)}\n📅 ${date(job.scheduled_date)} ${esc(job.deadline ?? '')}\nСтатус: ${status}${job.note ? '\\n' + esc(job.note) : ''}`,
      keyboard([[{ text: '🆕 Новый', callback_data: `status:${job.id}:new` }, { text: '🔧 В работе', callback_data: `status:${job.id}:progress` }],
        [{ text: '✅ Завершён', callback_data: `status:${job.id}:done` }, { text: '✖️ Отменён', callback_data: `status:${job.id}:cancelled` }]]))
  }
}
async function showExpenses(chatId: number, workspaceId: string) {
  const { data, error } = await supabase.from('expenses').select('*').eq('workspace_id', workspaceId)
    .order('spent_on', { ascending: false }).limit(10)
  if (error) throw error
  if (!data?.length) return send(chatId, 'Расходов пока нет.', mainMenu())
  const total = data.reduce((sum, item) => sum + Number(item.amount), 0)
  const lines = data.map(item => `• ${esc(item.title)} — ${money(Number(item.amount))} · ${date(item.spent_on)}`)
  return send(chatId, `<b>Последние расходы</b>\n${lines.join('\n')}\n\nИтого в списке: <b>${money(total)}</b>`, mainMenu())
}
async function showCalendar(chatId: number, workspaceId: string) {
  const today = new Date()
  const from = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0, 10)
  const to = new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().slice(0, 10)
  const [{ data: jobs, error: jobsError }, { data: days, error: daysError }] = await Promise.all([
    supabase.from('jobs').select('customer_name,scheduled_date,deadline,status').eq('workspace_id', workspaceId).gte('scheduled_date', from).lte('scheduled_date', to).order('scheduled_date'),
    supabase.from('workspace_days').select('day,day_type').eq('workspace_id', workspaceId).gte('day', from).lte('day', to).order('day'),
  ])
  if (jobsError) throw jobsError
  if (daysError) throw daysError
  const lines = [
    ...(jobs ?? []).map(j => `• ${date(j.scheduled_date)} ${esc(j.deadline ?? '')} — ${esc(j.customer_name)}`),
    ...(days ?? []).map(d => `• ${date(d.day)} — ${d.day_type === 'work' ? 'Рабочий день' : 'Выходной'}`),
  ]
  return send(chatId, `<b>Календарь на текущий месяц</b>\n${lines.length ? lines.join('\n') : 'Записей пока нет.'}`, mainMenu())
}
async function showTeam(chatId: number, workspaceId: string, workspaceName: string) {
  const { data, error } = await supabase.from('workspace_members').select('role,profiles(display_name,telegram_id)')
    .eq('workspace_id', workspaceId)
  if (error) throw error
  const lines = (data ?? []).map((m: any) => `• ${esc(m.profiles?.display_name)} — ${m.role === 'owner' ? 'владелец' : 'участник'}`)
  return send(chatId, `<b>${esc(workspaceName)}</b>\n${lines.join('\n') || 'Участников нет.'}`, mainMenu())
}
async function showSummary(chatId: number, workspaceId: string) {
  const first = new Date(); first.setDate(1)
  const start = first.toISOString().slice(0, 10)
  const [{ data: jobs, error: je }, { data: expenses, error: ee }] = await Promise.all([
    supabase.from('jobs').select('price').eq('workspace_id', workspaceId).eq('status', 'done').gte('scheduled_date', start),
    supabase.from('expenses').select('amount').eq('workspace_id', workspaceId).gte('spent_on', start),
  ])
  if (je) throw je
  if (ee) throw ee
  const revenue = (jobs ?? []).reduce((s, j) => s + Number(j.price), 0)
  const costs = (expenses ?? []).reduce((s, e) => s + Number(e.amount), 0)
  return send(chatId, `<b>Финансы с начала месяца</b>\nВыручка по завершённым заказам: ${money(revenue)}\nРасходы: ${money(costs)}\n<b>Чистый результат: ${money(revenue - costs)}</b>`, mainMenu())
}
async function beginOrder(chatId: number, telegramId: number) {
  await setState(telegramId, 'order_name')
  return send(chatId, 'Создаём заказ. Напиши имя клиента:')
}
async function beginExpense(chatId: number, telegramId: number) {
  await setState(telegramId, 'expense_title')
  return send(chatId, 'Добавляем расход. Напиши название (например, топливо):')
}
async function handleText(message: TgMessage, workspace: { profileId: string; workspaceId: string }) {
  const chatId = message.chat.id, userId = message.from!.id, text = (message.text ?? '').trim()
  if (text.startsWith('/')) {
    if (/^\/(start|menu)(\s|$)/.test(text)) return send(chatId, 'CONFA — управление бригадой. Выбери раздел:', mainMenu())
    if (/^\/help/.test(text)) return send(chatId, 'Команды: /start, /orders, /neworder, /expenses, /addexpense, /calendar, /team, /summary, /cancel')
    if (/^\/orders/.test(text)) return showOrders(chatId, workspace.workspaceId)
    if (/^\/neworder/.test(text)) return beginOrder(chatId, userId)
    if (/^\/expenses/.test(text)) return showExpenses(chatId, workspace.workspaceId)
    if (/^\/addexpense/.test(text)) return beginExpense(chatId, userId)
    if (/^\/calendar/.test(text)) return showCalendar(chatId, workspace.workspaceId)
    if (/^\/team/.test(text)) return showTeam(chatId, workspace.workspaceId, 'Бригада')
    if (/^\/summary/.test(text)) return showSummary(chatId, workspace.workspaceId)
    if (/^\/cancel/.test(text)) { await clearState(userId); return send(chatId, 'Текущее действие отменено.', mainMenu()) }
  }
  const state = await getState(userId)
  if (!state) return send(chatId, 'Используй меню, чтобы выбрать действие.', mainMenu())
  const payload = (state.payload ?? {}) as Record<string, unknown>
  if (state.state === 'order_name') {
    await setState(userId, 'order_address', { customer_name: text })
    return send(chatId, 'Укажи адрес объекта:')
  }
  if (state.state === 'order_address') {
    await setState(userId, 'order_price', { ...payload, address: text })
    return send(chatId, 'Укажи стоимость заказа в рублях (числом):')
  }
  if (state.state === 'order_price') {
    const price = Number(text.replace(',', '.').replace(/\s/g, ''))
    if (!Number.isFinite(price) || price < 0) return send(chatId, 'Нужна корректная сумма, например 8500. Попробуй ещё раз:')
    await setState(userId, 'order_date', { ...payload, price })
    return send(chatId, 'Дата заказа в формате ГГГГ-ММ-ДД или «-», если дата пока неизвестна:')
  }
  if (state.state === 'order_date') {
    const scheduled_date = text === '-' ? null : text
    if (scheduled_date && !/^\d{4}-\d{2}-\d{2}$/.test(scheduled_date)) return send(chatId, 'Формат даты: 2026-12-15. Или отправь «-».')
    await setState(userId, 'order_note', { ...payload, scheduled_date })
    return send(chatId, 'Комментарий к заказу или «-»:')
  }
  if (state.state === 'order_note') {
    const { error } = await supabase.from('jobs').insert({
      workspace_id: workspace.workspaceId, customer_name: payload.customer_name, address: payload.address,
      price: payload.price, scheduled_date: payload.scheduled_date, note: text === '-' ? null : text,
      created_by: workspace.profileId, status: 'new',
    })
    if (error) throw error
    await clearState(userId)
    return send(chatId, 'Заказ создан и сохранён в общей базе CONFA.', mainMenu())
  }
  if (state.state === 'expense_title') {
    await setState(userId, 'expense_amount', { title: text })
    return send(chatId, 'Укажи сумму расхода в рублях:')
  }
  if (state.state === 'expense_amount') {
    const amount = Number(text.replace(',', '.').replace(/\s/g, ''))
    if (!Number.isFinite(amount) || amount <= 0) return send(chatId, 'Сумма должна быть больше нуля. Введи ещё раз:')
    await setState(userId, 'expense_note', { ...payload, amount })
    return send(chatId, 'Комментарий или «-»:')
  }
  if (state.state === 'expense_note') {
    const { error } = await supabase.from('expenses').insert({
      workspace_id: workspace.workspaceId, title: payload.title, amount: payload.amount,
      note: text === '-' ? null : text, created_by: workspace.profileId,
    })
    if (error) throw error
    await clearState(userId)
    return send(chatId, 'Расход сохранён в общей базе CONFA.', mainMenu())
  }
  await clearState(userId)
  return send(chatId, 'Сценарий сброшен. Открой меню ещё раз.', mainMenu())
}
async function handleCallback(update: NonNullable<Update['callback_query']>, workspace: { profileId: string; workspaceId: string; workspaceName: string }) {
  const chatId = update.message?.chat.id
  if (!chatId) return answerCallback(update.id, 'Открой личный чат с ботом')
  const action = update.data ?? ''
  await answerCallback(update.id)
  if (action === 'orders') return showOrders(chatId, workspace.workspaceId)
  if (action === 'new_order') return beginOrder(chatId, update.from.id)
  if (action === 'expenses') return showExpenses(chatId, workspace.workspaceId)
  if (action === 'new_expense') return beginExpense(chatId, update.from.id)
  if (action === 'calendar') return showCalendar(chatId, workspace.workspaceId)
  if (action === 'team') return showTeam(chatId, workspace.workspaceId, workspace.workspaceName)
  if (action === 'summary') return showSummary(chatId, workspace.workspaceId)
  if (action.startsWith('status:')) {
    const [, id, status] = action.split(':')
    if (!['new', 'progress', 'done', 'cancelled'].includes(status)) return
    const { error } = await supabase.from('jobs').update({ status, updated_at: new Date().toISOString() })
      .eq('id', id).eq('workspace_id', workspace.workspaceId)
    if (error) throw error
    return send(chatId, 'Статус заказа обновлён.', mainMenu())
  }
}
Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('CONFA Telegram webhook', { status: 200 })
  if (req.headers.get('x-telegram-bot-api-secret-token') !== WEBHOOK_SECRET) return new Response('Unauthorized', { status: 401 })
  try {
    const update = await req.json() as Update
    const from = update.message?.from ?? update.callback_query?.from
    if (!from) return new Response('ok')
    const displayName = [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || 'Пользователь Telegram'
    const workspace = await getWorkspace(from.id, displayName)
    if (update.callback_query) await handleCallback(update.callback_query, workspace)
    else if (update.message) await handleText(update.message, workspace)
    return new Response('ok')
  } catch (error) {
    console.error('CONFA bot update failed:', error)
    return new Response('Internal error', { status: 500 })
  }
})
