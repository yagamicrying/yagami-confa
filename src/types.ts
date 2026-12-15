export type JobStatus = 'new' | 'progress' | 'done' | 'cancelled'
export type Job = {
  id: string; name: string; phone: string; address: string; price: number
  category: string; date: string; deadline: string; status: JobStatus
  note: string; assignee: string; createdAt: string
}
export type Workspace = { id: string; name: string; members: string[] }
export type AppData = { jobs: Job[]; categories: string[]; workDays: string[]; offDays: string[]; workspace: Workspace }