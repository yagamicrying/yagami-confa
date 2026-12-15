export type JobStatus = 'new' | 'progress' | 'done' | 'cancelled'
export type Job = {
  id: string; workspaceId?: string; name: string; phone: string; address: string; price: number
  category: string; date: string; deadline: string; status: JobStatus
  note: string; assignee: string; createdAt: string
}
export type Expense = { id: string; workspaceId: string; title: string; amount: number; date: string; note: string }
export type Workspace = { id: string; name: string; members: string[]; inviteCode?: string }
export type AppData = {
  jobs: Job[]
  expenses: Expense[]
  categories: string[]
  workDays: string[]
  offDays: string[]
  calendarDays?: Record<string, { workDays: string[]; offDays: string[] }>
  workspace: Workspace
  workspaces: Workspace[]
}
