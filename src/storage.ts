import type { AppData, Workspace } from './types'

const KEY = 'confa-data-v1'
const CHUNK_SIZE = 3500
const now = new Date()
const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
let cloudWriteQueue: Promise<void> = Promise.resolve()
const telegramUser = () => {
  const user = window.Telegram?.WebApp?.initDataUnsafe?.user
  return user?.username ? '@' + user.username : user?.first_name || 'Мой профиль'
}
const defaultWorkspace = (): Workspace => ({ id: 'local-team', name: 'Моя бригада', members: [telegramUser()] })
const initial = (): AppData => {
  const workspace = defaultWorkspace()
  return { jobs: [], expenses: [], categories: ['Уборка снега', 'Очистка крыши', 'Уборка территории', 'Другое'], workDays: [today], offDays: [], workspace, workspaces: [workspace] }
}

function migrate(raw: string | null): AppData | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<AppData>
    const defaults = initial()
    const oldWorkspace = parsed.workspace ?? defaults.workspace
    const members = (oldWorkspace.members ?? []).filter(m => m !== 'Друг' && m !== 'Вы')
    const self = telegramUser()
    if (!members.includes(self)) members.unshift(self)
    const workspace = { ...oldWorkspace, members: members.length ? members : [self] }
    const workspaces = parsed.workspaces?.length ? parsed.workspaces.map(w => { const clean = (w.members ?? []).filter(m => m !== 'Друг' && m !== 'Вы'); return { ...w, members: clean.length ? clean : [self] } }) : [workspace]
    const active = workspaces.find(w => w.id === workspace.id) ?? workspace
    return {
      ...defaults, ...parsed, workspace: active, workspaces: workspaces.some(w => w.id === active.id) ? workspaces : [active, ...workspaces],
      expenses: parsed.expenses ?? [], jobs: (parsed.jobs ?? []).map(j => ({ ...j, workspaceId: j.workspaceId ?? active.id })),
    }
  } catch { return null }
}

const cloud = () => window.Telegram?.WebApp?.CloudStorage
const syncUrl = () => import.meta.env.VITE_CONFA_API_URL ? import.meta.env.VITE_CONFA_API_URL.replace(/\/$/, '') + '/api/sync' : ''
async function remote(method: 'GET' | 'POST', data?: AppData): Promise<AppData | null> {
  const url = syncUrl()
  const initData = window.Telegram?.WebApp?.initData
  if (!url || !initData) return null
  const response = await fetch(url, { method, headers: { 'x-telegram-init-data': initData, ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) }, body: method === 'POST' ? JSON.stringify(data) : undefined })
  if (!response.ok) throw new Error('CONFA API error: ' + response.status)
  const result = await response.json() as { data?: unknown }
  return method === 'GET' ? migrate(JSON.stringify(result.data)) : null
}
const getItem = (key: string) => new Promise<string | null>(resolve => {
  cloud()?.getItem(key, (error, value) => resolve(error || !value ? null : value))
})
const setItem = (key: string, value: string) => new Promise<boolean>(resolve => {
  cloud()?.setItem(key, value, (error, stored) => resolve(!error && stored !== false))
})

export function loadData(): AppData {
  try { return migrate(localStorage.getItem(KEY)) ?? initial() } catch { return initial() }
}

export async function loadCloudData(): Promise<AppData | null> {
  try {
    const shared = await remote('GET')
    if (shared) {
      const hasSharedData = shared.jobs.length > 0 || shared.expenses.length > 0 || shared.workDays.length > 0 || shared.offDays.length > 0
      if (hasSharedData) return shared
      const local = (() => { try { return migrate(localStorage.getItem(KEY)) } catch { return null } })()
      if (local && (local.jobs.length || local.expenses.length || local.workDays.length || local.offDays.length)) {
        await remote('POST', local)
        return local
      }
      return shared
    }
  } catch (error) { console.error('CONFA shared load failed:', error) }
  if (!cloud()) return null
  const legacy = migrate(await getItem(KEY))
  if (legacy) return legacy
  const count = Number(await getItem(KEY + '-meta'))
  if (!Number.isInteger(count) || count < 1 || count > 1000) return null
  const chunks: string[] = []
  for (let i = 0; i < count; i++) {
    const chunk = await getItem(KEY + '-' + i)
    if (chunk === null) return null
    chunks.push(chunk)
  }
  return migrate(chunks.join(''))
}

export function saveData(data: AppData) {
  const serialized = JSON.stringify(data)
  try { localStorage.setItem(KEY, serialized) } catch { /* local storage may be unavailable */ }
  if (syncUrl() && window.Telegram?.WebApp?.initData) {
    cloudWriteQueue = cloudWriteQueue.then(async () => { try { await remote('POST', data) } catch (error) { console.error('CONFA shared save failed:', error) } })
    return
  }
  if (!cloud()) return

  // Serialize writes so rapid edits cannot finish out of order and overwrite newer data.
  cloudWriteQueue = cloudWriteQueue.then(async () => {
    const chunks = serialized.match(new RegExp('[\\\\s\\\\S]{1,' + CHUNK_SIZE + '}', 'g')) ?? ['']
    for (let i = 0; i < chunks.length; i++) {
      if (!await setItem(KEY + '-' + i, chunks[i])) return
    }
    await setItem(KEY + '-meta', String(chunks.length))
    await setItem(KEY, '')
  }).catch(() => undefined)
}
