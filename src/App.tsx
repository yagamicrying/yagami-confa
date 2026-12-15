import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Check, ChevronLeft, ChevronRight, ClipboardList, Clock3, Filter, MapPin, Plus, Search, Settings, Snowflake, Tags, Trash2, Users, Wallet, X, Layers3 } from 'lucide-react'
import type { AppData, Expense, Job, JobStatus, Workspace } from './types'
import { loadCloudData, loadData, saveData } from './storage'

type Tab = 'orders' | 'calendar' | 'team'
const statusLabels: Record<JobStatus, string> = { new: 'Новая', progress: 'В работе', done: 'Выполнена', cancelled: 'Отменена' }
const money = (n: number) => new Intl.NumberFormat('ru-RU').format(n) + ' ₽'
const dateLabel = (s: string) => s ? new Date(s + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : 'Без даты'
const iso = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
const greeting = () => {
  const hour = new Date().getHours()
  if (hour < 5) return 'Доброй ночи'
  if (hour < 12) return 'Доброе утро'
  if (hour < 18) return 'Добрый день'
  return 'Добрый вечер'
}
const telegramFirstName = () => {
  const user = window.Telegram?.WebApp?.initDataUnsafe?.user
  return user?.first_name || (user?.username ? '@' + user.username : 'на связи')
}
const telegramUser = () => {
  const user = window.Telegram?.WebApp?.initDataUnsafe?.user
  return user?.username ? '@' + user.username : user?.first_name || 'Мой профиль'
}
const blankForm = (assignee = telegramUser()) => ({ name: '', phone: '', address: '', price: '', category: 'Уборка снега', date: iso(new Date()), deadline: '', note: '', assignee })

declare global { interface Window { Telegram?: { WebApp?: { ready: () => void; expand: () => void; initData?: string; initDataUnsafe?: { user?: { id?: number; username?: string; first_name?: string; last_name?: string } }; CloudStorage?: { getItem: (key: string, callback: (error: Error | null, value: string) => void) => void; setItem: (key: string, value: string, callback?: (error: Error | null, stored: boolean) => void) => void } } } } }

export default function App() {
  const [data, setData] = useState<AppData>(() => loadData())
  const changedRef = useRef(false)
  useEffect(() => {
    let alive = true
    loadCloudData().then(remote => { if (alive && remote && !changedRef.current) setData(remote) }).catch(() => { if (alive) setNotice('Не удалось загрузить облачные данные. Локальные данные сохранены.') })
    return () => { alive = false }
  }, [])

  const [tab, setTab] = useState<Tab>('orders')
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<Job | null>(null)
  const [form, setForm] = useState(blankForm())
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | JobStatus>('all')
  const [month, setMonth] = useState(() => new Date())
  const [selectedDay, setSelectedDay] = useState(iso(new Date()))
  const [categoryDraft, setCategoryDraft] = useState('')
  const [showCategories, setShowCategories] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showExpenseModal, setShowExpenseModal] = useState(false)
  const [expenseDraft, setExpenseDraft] = useState({ title: 'Транспорт', amount: '', date: iso(new Date()), note: '' })
  const [showTeamModal, setShowTeamModal] = useState(false)
  const [teamDraft, setTeamDraft] = useState('')
  const [teamToDelete, setTeamToDelete] = useState(false)
  const [notice, setNotice] = useState('')
  const [showExpenseHistory, setShowExpenseHistory] = useState(false)

  const update = (next: AppData) => { changedRef.current = true; setData(next); saveData(next) }
  const currentUser = telegramUser()
  const teamJobs = useMemo(() => data.jobs.filter(j => (j.workspaceId ?? data.workspace.id) === data.workspace.id), [data.jobs, data.workspace.id])
  const teamExpenses = useMemo(() => (data.expenses ?? []).filter(e => e.workspaceId === data.workspace.id), [data.expenses, data.workspace.id])
  const calendar = data.calendarDays?.[data.workspace.id] ?? { workDays: data.workDays, offDays: data.offDays }
  const active = teamJobs.filter(j => j.status === 'new' || j.status === 'progress')
  const completed = teamJobs.filter(j => j.status === 'done')
  const gross = completed.reduce((sum, job) => sum + job.price, 0)
  const costs = teamExpenses.reduce((sum, expense) => sum + expense.amount, 0)
  const net = gross - costs

  const openNew = () => { setEditing(null); setForm(blankForm()); setModal(true) }
  const openEdit = (job: Job) => {
    setEditing(job)
    setForm({ name: job.name, phone: job.phone, address: job.address, price: String(job.price), category: job.category, date: job.date, deadline: job.deadline, note: job.note, assignee: job.assignee })
    setModal(true)
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const price = Number(form.price)
    if (!form.name.trim() || !form.address.trim() || !Number.isFinite(price) || price < 0) return
    const job: Job = { ...form, id: editing?.id ?? crypto.randomUUID(), workspaceId: data.workspace.id, name: form.name.trim(), price, status: editing?.status ?? 'new', createdAt: editing?.createdAt ?? new Date().toISOString() }
    update({ ...data, jobs: editing ? data.jobs.map(j => j.id === editing.id ? job : j) : [job, ...data.jobs] })
    setModal(false)
  }
  const jobs = useMemo(() => teamJobs.filter(j => (filter === 'all' || j.status === filter) && [j.name, j.phone, j.address, j.category].join(' ').toLocaleLowerCase('ru-RU').includes(query.trim().toLocaleLowerCase('ru-RU'))).sort((a,b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.deadline || '99:99').localeCompare(b.deadline || '99:99')), [teamJobs, filter, query])
  const monthStart = new Date(month.getFullYear(), month.getMonth(), 1)
  const offset = (monthStart.getDay() + 6) % 7
  const daysCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const calendarCells = [...Array(offset).fill(null), ...Array.from({ length: daysCount }, (_, i) => iso(new Date(month.getFullYear(), month.getMonth(), i + 1)))]
  const selectedJobs = useMemo(() => teamJobs.filter(j => j.date === selectedDay).sort((a,b) => a.deadline.localeCompare(b.deadline)), [teamJobs, selectedDay])

  const toggleDay = (day: string, type: 'work' | 'off') => {
    const current = type === 'work' ? calendar.workDays : calendar.offDays
    const other = type === 'work' ? calendar.offDays : calendar.workDays
    const next = current.includes(day) ? current.filter(d => d !== day) : [...current, day]
    const nextCalendar = type === 'work'
      ? { workDays: next, offDays: other.filter(d => d !== day) }
      : { offDays: next, workDays: other.filter(d => d !== day) }
    update({ ...data, calendarDays: { ...(data.calendarDays ?? {}), [data.workspace.id]: nextCalendar } })
  }
  const addCategory = () => {
    const value = categoryDraft.trim()
    if (value && !data.categories.includes(value)) update({ ...data, categories: [...data.categories, value] })
    setCategoryDraft('')
  }
  const addExpense = (e: React.FormEvent) => {
    e.preventDefault()
    const amount = Number(expenseDraft.amount)
    if (!expenseDraft.title.trim() || !Number.isFinite(amount) || amount <= 0) return
    const expense: Expense = { id: crypto.randomUUID(), workspaceId: data.workspace.id, title: expenseDraft.title.trim(), amount, date: expenseDraft.date, note: expenseDraft.note.trim() }
    update({ ...data, expenses: [expense, ...(data.expenses ?? [])] })
    setExpenseDraft({ title: 'Транспорт', amount: '', date: iso(new Date()), note: '' })
    setShowExpenseModal(false)
  }
  const createTeam = (e: React.FormEvent) => {
    e.preventDefault()
    const name = teamDraft.trim()
    if (!name) return
    const team: Workspace = { id: crypto.randomUUID(), name, members: [currentUser] }
    update({ ...data, workspace: team, workspaces: [...(data.workspaces ?? [data.workspace]), team], calendarDays: { ...(data.calendarDays ?? {}), [team.id]: { workDays: [], offDays: [] } } })
    setTeamDraft('')
    setShowTeamModal(false)
    setTab('team')
  }
  const switchTeam = (id: string) => {
    const team = data.workspaces.find(w => w.id === id)
    if (team) update({ ...data, workspace: team })
  }
  const deleteTeam = () => {
    const remaining = data.workspaces.filter(w => w.id !== data.workspace.id)
    const nextTeams = remaining.length ? remaining : [{ id: crypto.randomUUID(), name: 'Моя бригада', members: [currentUser] }]
    const calendarDays = { ...(data.calendarDays ?? {}) }; delete calendarDays[data.workspace.id]; update({ ...data, workspace: nextTeams[0], workspaces: nextTeams, jobs: data.jobs.filter(j => (j.workspaceId ?? data.workspace.id) !== data.workspace.id), expenses: data.expenses.filter(e => e.workspaceId !== data.workspace.id), calendarDays })
    setTeamToDelete(false)
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><img src="/confa-mark.svg" alt=""/></div><span>CONFA</span></div>
      <div className="workspace-switch"><div className="workspace-avatar"><Layers3 size={17}/></div><div><b>{data.workspace.name}</b><span>Рабочая бригада</span></div><ChevronRight size={16}/></div>
      <div className="nav-caption">РАБОЧЕЕ</div>
      <button className={tab === 'orders' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('orders')}><ClipboardList size={18}/>Заказы<span className="nav-count">{active.length}</span></button>
      <button className={tab === 'calendar' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('calendar')}><CalendarDays size={18}/>Календарь</button>
      <button className={tab === 'team' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('team')}><Users size={18}/>Команда</button>
      <div className="sidebar-bottom"><div className="profile"><div className="profile-avatar">{currentUser.slice(0,1).toUpperCase()}</div><div><b>{currentUser}</b><span>Telegram</span></div></div></div>
    </aside>

    <main className="main">
      <header className="topbar"><div className="brand-word">CONFA</div><div className="top-actions"><button className="icon-btn" onClick={() => setShowCategories(true)} title="Категории услуг" aria-label="Категории услуг"><Tags size={18}/></button><button className="icon-btn" onClick={() => setShowSettings(true)} title="Настройки" aria-label="Настройки"><Settings size={18}/></button><button className="primary-btn" onClick={openNew}><Plus size={17}/> Новая заявка</button></div></header>
      {tab === 'orders' && <section className="page">
        <div className="page-heading"><div><h1>Заказы</h1></div><button className="primary-btn mobile-add" onClick={openNew}><Plus size={17}/> Создать заявку</button></div>
        <div className="stats-grid">
          <div className="stat-card"><span>Активные заявки</span><b>{active.length}</b><small>В работе и ожидают</small><div className="stat-icon blue"><ClipboardList size={19}/></div></div>
          <div className="stat-card"><span>Выполнено</span><b>{completed.length}</b><small>Закрытые заказы</small><div className="stat-icon neutral"><Check size={19}/></div></div>
          <div className="stat-card revenue-card"><div className="revenue-head"><span>Прибыль</span><button className="expense-add" onClick={() => setShowExpenseModal(true)}><Plus size={14}/> Расход</button></div><b>{money(net)}</b><small>Выручка {money(gross)} · Расходы {money(costs)}</small><div className="stat-icon cyan"><Wallet size={19}/></div></div>
        </div>
        <section className="finance-strip"><div className="finance-title"><div><b>Расходы бригады</b><span>Транспорт, материалы и другие затраты</span></div><button className="secondary-btn" onClick={() => setShowExpenseModal(true)}><Plus size={15}/> Добавить расход</button></div>
          {teamExpenses.length ? <><button className="expense-history-toggle" onClick={() => setShowExpenseHistory(v => !v)}>{showExpenseHistory ? 'Скрыть историю' : 'История расходов'} · {teamExpenses.length}</button>{showExpenseHistory && <div className="expense-list">{teamExpenses.slice(0,6).map(expense => <div className="expense-row" key={expense.id}><div><b>{expense.title}</b><span>{dateLabel(expense.date)}{expense.note ? ' · '+expense.note : ''}</span></div><strong>− {money(expense.amount)}</strong><button className="remove-expense" aria-label="Удалить расход" onClick={() => update({ ...data, expenses: data.expenses.filter(e => e.id !== expense.id) })}><Trash2 size={15}/></button></div>)}</div>}</> : <div className="expense-empty">Расходов пока нет.</div>}
        </section>
        <div className="section-toolbar"><div><h2>Список заявок</h2><span>{jobs.length} {jobs.length === 1 ? 'заказ' : 'заказов'}</span></div><div className="toolbar-controls"><label className="search-box"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Клиент, адрес или услуга"/></label><label className="filter-box"><Filter size={15}/><select value={filter} onChange={e => setFilter(e.target.value as typeof filter)}><option value="all">Все статусы</option><option value="new">Новые</option><option value="progress">В работе</option><option value="done">Выполнены</option><option value="cancelled">Отменены</option></select></label></div></div>
        <div className="orders-list">{jobs.length ? jobs.map(job => <article className="order-card" key={job.id} role="button" tabIndex={0} aria-label={`Открыть заявку: ${job.name}`} onClick={() => openEdit(job)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEdit(job) } }}><div className="order-date"><b>{job.date ? new Date(job.date + 'T12:00:00').getDate() : '—'}</b><span>{job.date ? new Date(job.date + 'T12:00:00').toLocaleDateString('ru-RU', { month: 'short' }) : 'дата'}</span></div><div className="order-main"><div className="order-title-row"><h3>{job.name}</h3><span className={'status status-' + job.status}>{statusLabels[job.status]}</span></div><div className="order-meta"><span><MapPin size={13}/>{job.address}</span><span><Snowflake size={13}/>{job.category}</span><span><Clock3 size={13}/>{job.deadline || 'Время не указано'}</span></div></div><div className="order-side"><b>{money(job.price)}</b><span>{job.assignee}</span></div><ChevronRight className="order-chevron" size={17}/></article>) : <div className="empty-state"><div className="empty-icon"><ClipboardList size={24}/></div><h3>Заявок пока нет</h3><button className="primary-btn" onClick={openNew}><Plus size={16}/> Создать заявку</button></div>}</div>
      </section>}

      {tab === 'calendar' && <section className="page calendar-page"><div className="page-heading"><div><h1>Календарь</h1></div></div><div className="calendar-layout"><div className="calendar-panel"><div className="calendar-head"><h2>{month.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</h2><div className="month-actions"><button className="icon-btn" aria-label="Предыдущий месяц" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth()-1, 1))}><ChevronLeft size={18}/></button><button className="icon-btn today-btn" onClick={() => { setMonth(new Date()); setSelectedDay(iso(new Date())) }}>Сегодня</button><button className="icon-btn" aria-label="Следующий месяц" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth()+1, 1))}><ChevronRight size={18}/></button></div></div><div className="calendar-grid">{['ПН','ВТ','СР','ЧТ','ПТ','СБ','ВС'].map(d => <div className="weekday" key={d}>{d}</div>)}{calendarCells.map((day, i) => day ? <button key={day} onClick={() => setSelectedDay(day)} aria-label={dateLabel(day)} className={'day-cell ' + (selectedDay === day ? 'selected ' : '') + (day === iso(new Date()) ? 'today ' : '') + (calendar.offDays.includes(day) ? 'day-off ' : calendar.workDays.includes(day) ? 'day-work ' : teamJobs.some(j => j.date === day) ? 'day-has-jobs ' : '')}><span>{Number(day.slice(-2))}</span></button> : <div key={'blank'+i}/>)}</div></div><div className="day-panel"><div className="day-panel-head"><h2>{dateLabel(selectedDay)}</h2><p>{selectedJobs.length} заявок</p></div><div className="day-actions"><button className={calendar.workDays.includes(selectedDay) ? 'day-action chosen' : 'day-action'} onClick={() => toggleDay(selectedDay, 'work')}><Check size={15}/> Рабочий день</button><button className={calendar.offDays.includes(selectedDay) ? 'day-action chosen' : 'day-action'} onClick={() => toggleDay(selectedDay, 'off')}>Выходной</button></div><div className="day-jobs">{selectedJobs.length ? selectedJobs.map(j => <button className="mini-job" key={j.id} onClick={() => openEdit(j)}><span className={'mini-status status-' + j.status}/><span><b>{j.name}</b><small>{j.address}</small></span><strong>{money(j.price)}</strong></button>) : <div className="day-empty">Нет заказов</div>}</div><button className="secondary-btn full" onClick={() => { setForm({ ...blankForm(), date: selectedDay }); setEditing(null); setModal(true) }}><Plus size={16}/> Добавить заказ</button></div></div></section>}

      {tab === 'team' && <section className="page"><div className="page-heading"><div><h1>Команды</h1></div><button className="primary-btn" onClick={() => setShowTeamModal(true)}><Plus size={16}/> Новая бригада</button></div>
        <div className="team-card"><div className="team-card-top"><div className="team-symbol"><Users size={21}/></div><div><div className="eyebrow">ТЕКУЩАЯ БРИГАДА</div><h2>{data.workspace.name}</h2><p>{data.workspace.members.length} участник · {teamJobs.length} заявок</p></div><button className="secondary-btn danger-outline" onClick={() => setTeamToDelete(true)}><Trash2 size={15}/> Удалить</button></div>
          <div className="team-switcher"><label className="field"><span>Переключить бригаду</span><select value={data.workspace.id} onChange={e => switchTeam(e.target.value)}>{data.workspaces.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label></div>
          <div className="member-list">{data.workspace.members.map((member,i) => <div className="member-row" key={member}><div className={'member-avatar avatar-'+i}>{member.replace('@','').slice(0,1).toUpperCase()}</div><div><b>{member}</b><span>{i === 0 ? 'Ваш Telegram-профиль' : 'Участник'}</span></div><span className="member-online">Владелец</span></div>)}</div>
          <div className="invite-note"><Users size={18}/><div><b>Приглашение участников</b><p>Личные бригады сохраняются в Telegram CloudStorage. Совместный доступ с других аккаунтов появится после подключения общей базы.</p></div></div>
        </div>
      </section>}
    </main>

    {modal && <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) setModal(false) }}><form className="modal" onSubmit={submit}><div className="modal-head"><div><div className="eyebrow">{editing ? 'ИЗМЕНЕНИЕ ЗАЯВКИ' : 'НОВЫЙ ЗАКАЗ'}</div><h2>{editing ? 'Карточка клиента' : 'Новая заявка'}</h2></div><button type="button" className="icon-btn" onClick={() => setModal(false)}><X size={19}/></button></div><div className="form-grid"><label className="field span-2"><span>ФИО клиента *</span><input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Иванов Иван Иванович"/></label><label className="field"><span>Номер телефона</span><input type="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="+7 900 000-00-00"/></label><label className="field"><span>Стоимость, ₽</span><input type="number" min="0" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} placeholder="2500"/></label><label className="field span-2"><span>Адрес выполнения *</span><input required value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} placeholder="Улица, дом, ориентир"/></label><label className="field"><span>Услуга</span><select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{data.categories.map(c => <option key={c}>{c}</option>)}</select></label><label className="field"><span>Исполнитель</span><select value={form.assignee} onChange={e => setForm({ ...form, assignee: e.target.value })}>{data.workspace.members.map(m => <option key={m}>{m}</option>)}</select></label><label className="field"><span>Дата выполнения</span><input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })}/></label><label className="field"><span>Время / дедлайн</span><input type="time" value={form.deadline} onChange={e => setForm({ ...form, deadline: e.target.value })}/></label><label className="field span-2"><span>Комментарий</span><textarea rows={3} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder="Детали заказа, пожелания клиента..."/></label></div>{editing && <div className="status-edit"><span>Статус заявки</span><select value={editing.status} onChange={e => { const status = e.target.value as JobStatus; setEditing({ ...editing, status }) }}>{Object.entries(statusLabels).map(([v,l]) => <option value={v} key={v}>{l}</option>)}</select></div>}<div className="modal-footer"><button type="button" className="secondary-btn" onClick={() => setModal(false)}>Отмена</button><button className="primary-btn" type="submit">{editing ? 'Сохранить изменения' : 'Создать заявку'}</button></div></form></div>}

    {showExpenseModal && <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) setShowExpenseModal(false) }}><form className="modal compact" onSubmit={addExpense}><div className="modal-head"><div><div className="eyebrow">ФИНАНСЫ БРИГАДЫ</div><h2>Новый расход</h2></div><button type="button" className="icon-btn" onClick={() => setShowExpenseModal(false)}><X size={19}/></button></div><div className="form-grid"><label className="field span-2"><span>Статья расхода</span><select value={expenseDraft.title} onChange={e => setExpenseDraft({ ...expenseDraft, title: e.target.value })}><option>Транспорт</option><option>Топливо</option><option>Материалы</option><option>Инструменты</option><option>Питание</option><option>Другое</option></select></label><label className="field span-2"><span>Сумма, ₽</span><input required type="number" min="1" value={expenseDraft.amount} onChange={e => setExpenseDraft({ ...expenseDraft, amount: e.target.value })} placeholder="500"/></label><label className="field span-2"><span>Дата</span><input type="date" value={expenseDraft.date} onChange={e => setExpenseDraft({ ...expenseDraft, date: e.target.value })}/></label><label className="field span-2"><span>Комментарий</span><input value={expenseDraft.note} onChange={e => setExpenseDraft({ ...expenseDraft, note: e.target.value })} placeholder="Например, поездка на объект"/></label></div><div className="modal-footer"><button type="button" className="secondary-btn" onClick={() => setShowExpenseModal(false)}>Отмена</button><button className="primary-btn" type="submit">Добавить расход</button></div></form></div>}

    {showCategories && <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) setShowCategories(false) }}><div className="modal compact"><div className="modal-head"><div><div className="eyebrow">УСЛУГИ</div><h2>Категории услуг</h2></div><button className="icon-btn" onClick={() => setShowCategories(false)}><X size={19}/></button></div><div className="category-list">{data.categories.map(c => <div className="category-row" key={c}><span>{c}</span><button className="text-danger" onClick={() => { if (data.jobs.some(j => j.category === c)) { setNotice('Категория используется в заявках. Сначала измените услугу в этих заказах.'); return } if (data.categories.length === 1) { setNotice('Нужна хотя бы одна категория.'); return } update({ ...data, categories: data.categories.filter(x => x !== c) }) }}>Удалить</button></div>)}</div><div className="inline-add"><input value={categoryDraft} onChange={e => setCategoryDraft(e.target.value)} onKeyDown={e => e.key === 'Enter' && addCategory()} placeholder="Новая категория"/><button className="primary-btn" onClick={addCategory}><Plus size={16}/></button></div></div></div>}

    {showSettings && <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) setShowSettings(false) }}><div className="modal compact"><div className="modal-head"><div><div className="eyebrow">CONFA</div><h2>Настройки</h2></div><button className="icon-btn" onClick={() => setShowSettings(false)}><X size={19}/></button></div><div className="settings-profile"><div className="profile-avatar">{currentUser.slice(0,1).toUpperCase()}</div><div><b>{currentUser}</b><span>Профиль Telegram</span></div></div><div className="settings-row"><span>Хранение</span><b>{window.Telegram?.WebApp?.CloudStorage ? 'Telegram CloudStorage' : 'Локальное устройство'}</b></div><div className="settings-row"><span>Активная бригада</span><b>{data.workspace.name}</b></div></div></div>}

    {showTeamModal && <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) setShowTeamModal(false) }}><form className="modal compact" onSubmit={createTeam}><div className="modal-head"><div><div className="eyebrow">НОВАЯ БРИГАДА</div><h2>Создать команду</h2></div><button type="button" className="icon-btn" onClick={() => setShowTeamModal(false)}><X size={19}/></button></div><label className="field"><span>Название бригады</span><input autoFocus required value={teamDraft} onChange={e => setTeamDraft(e.target.value)} placeholder="Например, Север"/></label><div className="modal-footer"><button type="button" className="secondary-btn" onClick={() => setShowTeamModal(false)}>Отмена</button><button className="primary-btn" type="submit">Создать</button></div></form></div>}

    {teamToDelete && <div className="overlay"><div className="modal compact"><div className="modal-head"><div><div className="eyebrow">УДАЛЕНИЕ БРИГАДЫ</div><h2>Удалить «{data.workspace.name}»?</h2></div><button className="icon-btn" onClick={() => setTeamToDelete(false)}><X size={19}/></button></div><p className="confirm-copy">Бригада, её заказы и расходы будут удалены. Если это последняя бригада, CONFA создаст пустую «Мою бригаду».</p><div className="modal-footer"><button className="secondary-btn" onClick={() => setTeamToDelete(false)}>Отмена</button><button className="primary-btn danger-btn" onClick={deleteTeam}>Удалить бригаду</button></div></div></div>}

    {notice && <div className="toast-message" onClick={() => setNotice('')}>{notice}</div>}
    <nav className="mobile-nav"><button className={tab==='orders'?'active':''} onClick={() => setTab('orders')}><ClipboardList size={19}/>Заказы</button><button className={tab==='calendar'?'active':''} onClick={() => setTab('calendar')}><CalendarDays size={19}/>Календарь</button><button className={tab==='team'?'active':''} onClick={() => setTab('team')}><Users size={19}/>Команды</button></nav>
  </div>
}
