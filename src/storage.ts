import type { AppData } from './types'

const KEY = 'confa-data-v1'
const today = new Date().toISOString().slice(0, 10)
const initial: AppData = {
  jobs: [],
  categories: ['Уборка снега', 'Очистка крыши', 'Уборка территории', 'Другое'],
  workDays: [today],
  offDays: [],
  workspace: { id: 'local-team', name: 'Моя команда', members: ['Вы', 'Друг'] },
}

type TelegramCloudStorage = {
  getItem: (key: string, callback: (error: Error | null, value: string) => void) => void
  setItem: (key: string, value: string, callback?: (error: Error | null, stored: boolean) => void) => void
}
declare global {
  interface Window {
    Telegram?: { WebApp?: { CloudStorage?: TelegramCloudStorage } }
  }
}

const cloud = () => window.Telegram?.WebApp?.CloudStorage

function parse(raw: string | null): AppData | null {
  if (!raw) return null
  try { return { ...initial, ...JSON.parse(raw) as AppData } } catch { return null }
}

export function loadData(): AppData {
  try {
    const local = parse(localStorage.getItem(KEY))
    return local ?? initial
  } catch { return initial }
}

export async function loadCloudData(): Promise<AppData | null> {
  const api = cloud()
  if (!api) return null
  return new Promise(resolve => {
    api.getItem(KEY, (error, value) => {
      if (error || !value) return resolve(null)
      resolve(parse(value))
    })
  })
}

export function saveData(data: AppData) {
  const serialized = JSON.stringify(data)
  try { localStorage.setItem(KEY, serialized) } catch { /* storage may be unavailable */ }
  const api = cloud()
  if (api) api.setItem(KEY, serialized, () => { /* local copy remains as fallback */ })
}
