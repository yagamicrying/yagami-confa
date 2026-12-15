import type { AppData } from './types'

const KEY = 'confa-data-v1'
const today = new Date().toISOString().slice(0, 10)
const initial: AppData = {
  jobs: [],
  categories: ['Уборка снега', 'Очистка крыши', 'Уборка территории', 'Другое'],
  workDays: [], offDays: [],
  workspace: { id: 'local-team', name: 'Моя команда', members: ['Вы', 'Друг'] },
}
export function loadData(): AppData {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...initial, ...JSON.parse(raw) as AppData }
  } catch { /* use clean local state */ }
  return { ...initial, workDays: [today] }
}
export function saveData(data: AppData) { localStorage.setItem(KEY, JSON.stringify(data)) }