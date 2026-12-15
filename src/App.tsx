import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Check, ChevronLeft, ChevronRight, CirclePlus, ClipboardList, Clock3, Filter, MapPin, Menu, Plus, Search, Settings2, Snowflake, Users, X } from 'lucide-react'
import type { AppData, Job, JobStatus } from './types'
import { loadCloudData, loadData, saveData } from './storage'

type Tab = 'orders' | 'calendar' | 'team'
const statusLabels: Record<JobStatus, string> = { new: 'Новая', progress: 'В работе', done: 'Выполнена', cancelled: 'Отменена' }
const money = (n: number) => new Intl.NumberFormat('ru-RU').format(n) + ' ₽'
const dateLabel = (s: string) => s ? new Date(s + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : 'Без даты'
const iso = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
const blankForm = () => ({ name: '', phone: '', address: '', price: '', category: 'Уборка снега', date: iso(new Date()), deadline: '', note: '', assignee: 'Вы' })

declare global { interface Window { Telegram?: { WebApp?: { ready: () => void; expand: () => void; initDataUnsafe?: { user?: { first_name?: string } }; CloudStorage?: { getItem: (key: string, callback: (error: Error | null, value: string) => void) => void; setItem: (key: string, value: string, callback?: (error: Error | null, stored: boolean) => void) => void } } } } }

export default function App() {
  const [data, setData] = useState<AppData>(() => loadData())
  const changedRef = useRef(false)
  useEffect(() => {
    let alive = true
    loadCloudData().then(remote => { if (alive && remote && !changedRef.current) setData(remote) })
    return () => { alive = false }
  }, [])
  const [tab, setTab] = useState<Tab>('orders')
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<Job | null>(null)
  const [form, setForm] = useState(blankForm)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | JobStatus>('all')
  const [month, setMonth] = useState(() => new Date())
  const [selectedDay, setSelectedDay] = useState(iso(new Date()))
  const [categoryDraft, setCategoryDraft] = useState('')
  const [groupDraft, setGroupDraft] = useState('')
  const [showGroupEdit, setShowGroupEdit] = useState(false)
  const [showCategories, setShowCategories] = useState(false)

  const update = (next: AppData) => { changedRef.current = true; setData(next); saveData(next) }
  const openNew = () => { setEditing(null); setForm(blankForm()); setModal(true) }
  const openEdit = (job: Job) => {
    setEditing(job); setForm({ name: job.name, phone: job.phone, address: job.address, price: String(job.price), category: job.category, date: job.date, deadline: job.deadline, note: job.note, assignee: job.assignee }); setModal(true)
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim() || !form.address.trim()) return
    const job: Job = { ...form, id: editing?.id ?? crypto.randomUUID(), name: form.name.trim(), price: Number(form.price) || 0, status: editing?.status ?? 'new', createdAt: editing?.createdAt ?? new Date().toISOString() }
    update({ ...data, jobs: editing ? data.jobs.map(j => j.id === editing.id ? job : j) : [job, ...data.jobs] })
    setModal(false)
  }
  const changeStatus = (job: Job, status: JobStatus) => update({ ...data, jobs: data.jobs.map(j => j.id === job.id ? { ...j, status } : j) })
  const jobs = useMemo(() => data.jobs.filter(j => (filter === 'all' || j.status === filter) && [j.name, j.phone, j.address, j.category].join(' ').toLowerCase().includes(query.toLowerCase())).sort((a,b) => (a.date || '9999').localeCompare(b.date || '9999')), [data.jobs, filter, query])
  const active = data.jobs.filter(j => j.status === 'new' || j.status === 'progress')
  const completed = data.jobs.filter(j => j.status === 'done')
  const monthStart = new Date(month.getFullYear(), month.getMonth(), 1)
  const offset = (monthStart.getDay() + 6) % 7
  const daysCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const calendarCells = [...Array(offset).fill(null), ...Array.from({ length: daysCount }, (_, i) => iso(new Date(month.getFullYear(), month.getMonth(), i + 1)))]
  const selectedJobs = data.jobs.filter(j => j.date === selectedDay).sort((a,b) => a.deadline.localeCompare(b.deadline))
  const toggleDay = (day: string, type: 'work' | 'off') => {
    const other = type === 'work' ? data.offDays : data.workDays
    const current = type === 'work' ? data.workDays : data.offDays
    const next = current.includes(day) ? current.filter(d => d !== day) : [...current, day]
    update(type === 'work' ? { ...data, workDays: next, offDays: other.filter(d => d !== day) } : { ...data, offDays: next, workDays: other.filter(d => d !== day) })
  }
  const addCategory = () => {
    const value = categoryDraft.trim()
    if (value && !data.categories.includes(value)) update({ ...data, categories: [...data.categories, value] })
    setCategoryDraft('')
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Snowflake size={20}/></div><span>CONFA</span><small>WORKSPACE</small></div>
      <div className="workspace-switch"><div className="workspace-avatar">C</div><div><b>{data.workspace.name}</b><span>Командное пространство</span></div><ChevronRight size={16}/></div>
      <div className="nav-caption">РАБОЧЕЕ</div>
      <button className={tab === 'orders' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('orders')}><ClipboardList size={18}/>Заказы<span className="nav-count">{active.length}</span></button>
      <button className={tab === 'calendar' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('calendar')}><CalendarDays size={18}/>Календарь</button>
      <button className={tab === 'team' ? 'nav-item active' : 'nav-item'} onClick={() => setTab('team')}><Users size={18}/>Команда</button>
      <div className="sidebar-bottom"><div className="weather-card"><div className="weather-icon"><Snowflake size={19}/></div><div><b>Зимний сезон</b><span>Все задачи под контролем</span></div></div><div className="profile"><div className="profile-avatar">Y</div><div><b>{window.Telegram?.WebApp?.initDataUnsafe?.user?.first_name || 'Ваш профиль'}</b><span>Администратор</span></div><Menu size={17}/></div></div>
    </aside>

    <main className="main">
      <header className="topbar"><div className="breadcrumb">CONFA <span>/</span> {tab === 'orders' ? 'Заказы' : tab === 'calendar' ? 'Календарь' : 'Команда'}</div><div className="top-actions"><span className="online-dot"/>Все изменения сохранены <button className="icon-btn" onClick={() => setShowCategories(true)} title="Категории"><Settings2 size={18}/></button><button className="primary-btn" onClick={openNew}><Plus size={17}/> Новая заявка</button></div></header>
      {tab === 'orders' && <section className="page">
        <div className="page-heading"><div><div className="eyebrow">УПРАВЛЕНИЕ ЗАКАЗАМИ</div><h1>Заказы</h1><p>Все клиенты и задачи вашей команды в одном месте.</p></div><button className="primary-btn mobile-add" onClick={openNew}><Plus size={17}/> Создать заявку</button></div>
        <div className="stats-grid"><div className="stat-card"><span>Активные заявки</span><b>{active.length}</b><small>Требуют внимания</small><div className="stat-icon blue"><ClipboardList size={19}/></div></div><div className="stat-card"><span>Выполнено</span><b>{completed.length}</b><small>За всё время</small><div className="stat-icon green"><Check size={19}/></div></div><div className="stat-card"><span>Общая выручка</span><b>{money(completed.reduce((s,j) => s + j.price, 0))}</b><small>По закрытым заявкам</small><div className="stat-icon amber">₽</div></div></div>
        <div className="section-toolbar"><div><h2>Список заявок</h2><span>{jobs.length} {jobs.length === 1 ? 'заказ' : 'заказов'}</span></div><div className="toolbar-controls"><label className="search-box"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Клиент, адрес или услуга"/></label><label className="filter-box"><Filter size={15}/><select value={filter} onChange={e => setFilter(e.target.value as typeof filter)}><option value="all">Все статусы</option><option value="new">Новые</option><option value="progress">В работе</option><option value="done">Выполнены</option><option value="cancelled">Отменены</option></select></label></div></div>
        <div className="orders-list">{jobs.length ? jobs.map(job => <article className="order-card" key={job.id} onClick={() => openEdit(job)}><div className="order-date"><b>{job.date ? new Date(job.date + 'T12:00:00').getDate() : '—'}</b><span>{job.date ? new Date(job.date + 'T12:00:00').toLocaleDateString('ru-RU', { month: 'short' }) : 'дата'}</span></div><div className="order-main"><div className="order-title-row"><h3>{job.name}</h3><span className={'status status-' + job.status}>{statusLabels[job.status]}</span></div><div className="order-meta"><span><MapPin size={13}/>{job.address}</span><span><Snowflake size={13}/>{job.category}</span><span><Clock3 size={13}/>{job.deadline || 'Время не указано'}</span></div></div><div className="order-side"><b>{money(job.price)}</b><span>{job.assignee}</span></div><ChevronRight className="order-chevron" size={17}/></article>) : <div className="empty-state"><div className="empty-icon"><ClipboardList size={24}/></div><h3>Заявок пока нет</h3><p>Создайте первую заявку — она появится в этом списке.</p><button className="primary-btn" onClick={openNew}><Plus size={16}/> Создать заявку</button></div>}</div>
      </section>}
      {tab === 'calendar' && <section className="page"><div className="page-heading"><div><div className="eyebrow">ПЛАНИРОВАНИЕ</div><h1>Календарь</h1><p>Планируйте рабочие дни и распределяйте заказы.</p></div></div><div className="calendar-layout"><div className="calendar-panel"><div className="calendar-head"><div><h2>{month.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</h2><span>Выберите день, чтобы посмотреть задачи</span></div><div className="month-actions"><button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth()-1, 1))}><ChevronLeft size={18}/></button><button className="icon-btn" onClick={() => setMonth(new Date())}>Сегодня</button><button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth()+1, 1))}><ChevronRight size={18}/></button></div></div><div className="calendar-grid">{['ПН','ВТ','СР','ЧТ','ПТ','СБ','ВС'].map(d => <div className="weekday" key={d}>{d}</div>)}{calendarCells.map((day, i) => day ? <button key={day} onClick={() => setSelectedDay(day)} className={'day-cell ' + (selectedDay === day ? 'selected ' : '') + (day === iso(new Date()) ? 'today ' : '')}><span>{Number(day.slice(-2))}</span>{data.jobs.some(j => j.date === day) && <i className="day-dot"/>}{data.workDays.includes(day) && <em className="work-marker"/>}{data.offDays.includes(day) && <em className="off-marker"/>}</button> : <div key={'blank'+i}/>)}</div><div className="calendar-legend"><span><i className="legend-dot job-dot"/>Есть заказы</span><span><i className="legend-dot work-dot"/>Рабочий день</span><span><i className="legend-dot off-dot"/>Выходной</span></div></div><div className="day-panel"><div className="day-panel-head"><div className="eyebrow">ВЫБРАННАЯ ДАТА</div><h2>{dateLabel(selectedDay)}</h2><p>{selectedJobs.length} заявок на этот день</p></div><div className="day-actions"><button className={data.workDays.includes(selectedDay) ? 'day-action chosen' : 'day-action'} onClick={() => toggleDay(selectedDay, 'work')}><Check size={15}/> Рабочий день</button><button className={data.offDays.includes(selectedDay) ? 'day-action chosen' : 'day-action'} onClick={() => toggleDay(selectedDay, 'off')}>Выходной</button></div><div className="day-jobs">{selectedJobs.length ? selectedJobs.map(j => <button className="mini-job" key={j.id} onClick={() => openEdit(j)}><span className={'mini-status status-' + j.status}/><span><b>{j.name}</b><small>{j.address}</small></span><strong>{money(j.price)}</strong></button>) : <div className="day-empty">На этот день заказов нет.</div>}</div><button className="secondary-btn full" onClick={() => { setForm({ ...blankForm(), date: selectedDay }); setEditing(null); setModal(true) }}><Plus size={16}/> Добавить заказ на день</button></div></div></section>}
      {tab === 'team' && <section className="page"><div className="page-heading"><div><div className="eyebrow">ОБЩАЯ РАБОТА</div><h1>Команда</h1><p>Рабочее пространство и участники.</p></div></div><div className="team-card"><div className="team-card-top"><div className="team-symbol">C</div><div><div className="eyebrow">РАБОЧЕЕ ПРОСТРАНСТВО</div><h2>{data.workspace.name}</h2><p>{data.workspace.members.length} участника · {data.jobs.length} заявок</p></div><button className="secondary-btn" onClick={() => setShowGroupEdit(true)}>Настроить</button></div><div className="member-list">{data.workspace.members.map((m,i) => <div className="member-row" key={m}><div className={'member-avatar avatar-'+i}>{m.slice(0,1).toUpperCase()}</div><div><b>{m}</b><span>{i === 0 ? 'Владелец' : 'Участник'}</span></div><span className="member-online">В команде</span></div>)}</div><div className="invite-note"><Users size={18}/><div><b>Совместный доступ</b><p>Сейчас это демонстрационный режим на одном устройстве. Для приглашения друга и синхронизации между телефонами подключим Supabase и Telegram-авторизацию.</p></div></div></div></section>}
    </main>

    {modal && <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) setModal(false) }}><form className="modal" onSubmit={submit}><div className="modal-head"><div><div className="eyebrow">{editing ? 'ИЗМЕНЕНИЕ ЗАЯВКИ' : 'НОВЫЙ ЗАКАЗ'}</div><h2>{editing ? 'Карточка клиента' : 'Новая заявка'}</h2></div><button type="button" className="icon-btn" onClick={() => setModal(false)}><X size={19}/></button></div><div className="form-grid"><label className="field span-2"><span>ФИО клиента *</span><input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Иванов Иван Иванович"/></label><label className="field"><span>Номер телефона</span><input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="+7 900 000-00-00"/></label><label className="field"><span>Стоимость, ₽</span><input type="number" min="0" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} placeholder="2500"/></label><label className="field span-2"><span>Адрес выполнения *</span><input required value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} placeholder="Улица, дом, ориентир"/></label><label className="field"><span>Услуга</span><select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{data.categories.map(c => <option key={c}>{c}</option>)}</select></label><label className="field"><span>Исполнитель</span><select value={form.assignee} onChange={e => setForm({ ...form, assignee: e.target.value })}>{data.workspace.members.map(m => <option key={m}>{m}</option>)}</select></label><label className="field"><span>Дата выполнения</span><input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })}/></label><label className="field"><span>Время / дедлайн</span><input type="time" value={form.deadline} onChange={e => setForm({ ...form, deadline: e.target.value })}/></label><label className="field span-2"><span>Комментарий</span><textarea rows={3} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder="Детали заказа, пожелания клиента..."/></label></div>{editing && <div className="status-edit"><span>Статус заявки</span><select value={editing.status} onChange={e => { const status = e.target.value as JobStatus; setEditing({ ...editing, status }); update({ ...data, jobs: data.jobs.map(j => j.id === editing.id ? { ...j, status } : j) }) }}>{Object.entries(statusLabels).map(([v,l]) => <option value={v} key={v}>{l}</option>)}</select></div>}<div className="modal-footer"><button type="button" className="secondary-btn" onClick={() => setModal(false)}>Отмена</button><button className="primary-btn" type="submit">{editing ? 'Сохранить изменения' : 'Создать заявку'}</button></div></form></div>}

    {showCategories && <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) setShowCategories(false) }}><div className="modal compact"><div className="modal-head"><div><div className="eyebrow">НАСТРОЙКИ</div><h2>Категории услуг</h2></div><button className="icon-btn" onClick={() => setShowCategories(false)}><X size={19}/></button></div><div className="category-list">{data.categories.map(c => <div className="category-row" key={c}><span>{c}</span><button className="text-danger" onClick={() => update({ ...data, categories: data.categories.filter(x => x !== c) })}>Удалить</button></div>)}</div><div className="inline-add"><input value={categoryDraft} onChange={e => setCategoryDraft(e.target.value)} onKeyDown={e => e.key === 'Enter' && addCategory()} placeholder="Новая категория"/><button className="primary-btn" onClick={addCategory}><Plus size={16}/></button></div></div></div>}
    {showGroupEdit && <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) setShowGroupEdit(false) }}><div className="modal compact"><div className="modal-head"><div><div className="eyebrow">КОМАНДА</div><h2>Настройки группы</h2></div><button className="icon-btn" onClick={() => setShowGroupEdit(false)}><X size={19}/></button></div><label className="field"><span>Название команды</span><input value={groupDraft || data.workspace.name} onChange={e => setGroupDraft(e.target.value)}/></label><div className="modal-footer"><button className="secondary-btn" onClick={() => setShowGroupEdit(false)}>Отмена</button><button className="primary-btn" onClick={() => { if (groupDraft.trim()) update({ ...data, workspace: { ...data.workspace, name: groupDraft.trim() } }); setGroupDraft(''); setShowGroupEdit(false) }}>Сохранить</button></div></div></div>}
    <nav className="mobile-nav"><button className={tab==='orders'?'active':''} onClick={() => setTab('orders')}><ClipboardList size={19}/>Заказы</button><button className={tab==='calendar'?'active':''} onClick={() => setTab('calendar')}><CalendarDays size={19}/>Календарь</button><button className={tab==='team'?'active':''} onClick={() => setTab('team')}><Users size={19}/>Команда</button></nav>
  </div>
}