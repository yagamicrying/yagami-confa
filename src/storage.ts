import type { AppData } from './types'

const KEY = 'confa-data-v1'
const CHUNK_SIZE = 3500
const today = new Date().toISOString().slice(0, 10)
const initial: AppData = {
  jobs: [],
  categories: ['Уборка снега', 'Очистка крыши', 'Уборка территории', 'Другое'],
  workDays: [today],
  offDays: [],
  workspace: { id: 'local-team', name: 'Моя команда', members: ['Вы', 'Друг'] },
}

function parse(raw: string | null): AppData | null {
  if (!raw) return null
  try { return { ...initial, ...JSON.parse(raw) as AppData } } catch { return null }
}

const cloud = () => window.Telegram?.WebApp?.CloudStorage
const getItem = (key: string) => new Promise<string | null>(resolve => {
  cloud()?.getItem(key, (error, value) => resolve(error || !value ? null : value))
})
const setItem = (key: string, value: string) => new Promise<boolean>(resolve => {
  cloud()?.setItem(key, value, (error, stored) => resolve(!error && stored !== false))
})

export function loadData(): AppData {
  try {
    const local = parse(localStorage.getItem(KEY))
    return local ?? initial
  } catch { return initial }
}

export async function loadCloudData(): Promise<AppData | null> {
  if (!cloud()) return null
  // Read legacy single-key data first for users upgrading from the initial build.
  const legacy = parse(await getItem(KEY))
  if (legacy) return legacy

  const countRaw = await getItem(KEY + '-meta')
  const count = Number(countRaw)
  if (!Number.isInteger(count) || count < 1 || count > 1000) return null
  const chunks: string[] = []
  for (let i = 0; i < count; i++) {
    const chunk = await getItem(KEY + '-' + i)
    if (chunk === null) return null
    chunks.push(chunk)
  }
  return parse(chunks.join(''))
}

export function saveData(data: AppData) {
  const serialized = JSON.stringify(data)
  try { localStorage.setItem(KEY, serialized) } catch { /* local storage may be unavailable */ }
  if (!cloud()) return

  // Telegram CloudStorage limits the size of an individual value.
  const chunks = serialized.match(new RegExp('[\\s\\S]{1,' + CHUNK_SIZE + '}', 'g')) ?? ['']
  void (async () => {
    for (let i = 0; i < chunks.length; i++) {
      if (!await setItem(KEY + '-' + i, chunks[i])) return
    }
    await setItem(KEY + '-meta', String(chunks.length))
    // Remove the old single-key record after the chunked copy is safely stored.
    await setItem(KEY, '')
  })()
}
