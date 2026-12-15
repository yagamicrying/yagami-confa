import { createClient } from 'npm:@supabase/supabase-js@2.49.1'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')!
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,x-telegram-init-data', 'access-control-allow-methods': 'GET,POST,OPTIONS' }
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'content-type': 'application/json' } })

async function telegramUser(initData: string) {
  const params = new URLSearchParams(initData)
  const hash = params.get('hash')
  if (!hash) return null
  params.delete('hash')
  const authDate = Number(params.get('auth_date'))
  if (!Number.isFinite(authDate) || Date.now() / 1000 - authDate > 86400) return null
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k,v]) => k + '=' + v).join('\n')
  const enc = new TextEncoder()
  const secretKey = await crypto.subtle.importKey('raw', enc.encode(botToken), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const secret = await crypto.subtle.sign('HMAC', secretKey, enc.encode('WebAppData'))
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(check)))
  const expected = [...digest].map(x => x.toString(16).padStart(2, '0')).join('')
  let mismatch = expected.length ^ hash.length
  for (let i=0; i<Math.min(expected.length, hash.length); i++) mismatch |= expected.charCodeAt(i) ^ hash.charCodeAt(i)
  if (mismatch) return null
  try {
    const user = JSON.parse(params.get('user') ?? 'null')
    return user && Number.isSafeInteger(user.id) ? user : null
  } catch { return null }
}
async function context(user: any) {
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username || 'Пользователь Telegram'
  const { data: profileId, error: pe } = await db.rpc('confa_bot_ensure_profile', { p_telegram_id: user.id, p_display_name: name })
  if (pe || !profileId) throw pe ?? new Error('Profile not found')
  const { data, error } = await db.from('workspace_members').select('workspace_id,workspaces(id,name)')
    .eq('profile_id', profileId).order('joined_at').limit(1).maybeSingle()
  if (error || !data) throw error ?? new Error('Workspace not found')
  return { profileId, workspaceId: data.workspace_id, workspaceName: (data as any).workspaces?.name ?? 'Моя бригада', displayName: name }
}
const validDate = (v: any) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null
const str = (v: any) => typeof v === 'string' ? v : ''
async function getData(c: any) {
  const [j,e,cat,days,members] = await Promise.all([
    db.from('jobs').select('*').eq('workspace_id',c.workspaceId),
    db.from('expenses').select('*').eq('workspace_id',c.workspaceId),
    db.from('categories').select('name').eq('workspace_id',c.workspaceId),
    db.from('workspace_days').select('day,day_type').eq('workspace_id',c.workspaceId),
    db.from('workspace_members').select('profiles(display_name)').eq('workspace_id',c.workspaceId),
  ])
  for (const r of [j,e,cat,days,members]) if (r.error) throw r.error
  const workspace = { id:c.workspaceId, name:c.workspaceName, members:(members.data ?? []).map((m:any)=>m.profiles?.display_name).filter(Boolean) }
  return { data: {
    jobs:(j.data ?? []).map((x:any)=>({ id:x.client_ref, workspaceId:c.workspaceId, name:x.customer_name, phone:x.phone ?? '', address:x.address, price:Number(x.price), category:x.service_name ?? 'Другое', date:x.scheduled_date ?? '', deadline:x.deadline ?? '', status:x.status, note:x.note ?? '', assignee:x.assignee_id === c.profileId ? c.displayName : '', createdAt:x.created_at })),
    expenses:(e.data ?? []).map((x:any)=>({ id:x.client_ref, workspaceId:c.workspaceId, title:x.title, amount:Number(x.amount), date:x.spent_on, note:x.note ?? '' })),
    categories:(cat.data ?? []).map((x:any)=>x.name),
    workDays:(days.data ?? []).filter((x:any)=>x.day_type === 'work').map((x:any)=>x.day),
    offDays:(days.data ?? []).filter((x:any)=>x.day_type === 'off').map((x:any)=>x.day),
    workspace, workspaces:[workspace],
  }}
}
async function putData(c:any, body:any) {
  const cats = [...new Set((Array.isArray(body.categories) ? body.categories : []).filter((x:any)=>typeof x === 'string' && x.trim()).map((x:string)=>x.trim()))]
  for (const name of cats) {
    const { error } = await db.from('categories').upsert({ workspace_id:c.workspaceId, name }, { onConflict:'workspace_id,name' })
    if (error) throw error
  }
  const jobs = (Array.isArray(body.jobs) ? body.jobs : []).filter((x:any)=>x && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.address === 'string').map((x:any)=>({
    workspace_id:c.workspaceId, client_ref:x.id, customer_name:x.name, phone:str(x.phone), address:x.address,
    price:Number.isFinite(Number(x.price)) && Number(x.price)>=0 ? Number(x.price):0, service_name:str(x.category),
    scheduled_date:validDate(x.date), deadline:/^\d{2}:\d{2}$/.test(str(x.deadline))?x.deadline:null,
    status:['new','progress','done','cancelled'].includes(x.status)?x.status:'new', note:str(x.note)||null, created_by:c.profileId,
  }))
  for(let i=0;i<jobs.length;i+=100){const {error}=await db.from('jobs').upsert(jobs.slice(i,i+100),{onConflict:'workspace_id,client_ref'});if(error)throw error}
  const expenses=(Array.isArray(body.expenses)?body.expenses:[]).filter((x:any)=>x&&typeof x.id==='string'&&typeof x.title==='string'&&Number(x.amount)>0).map((x:any)=>({
    workspace_id:c.workspaceId,client_ref:x.id,title:x.title,amount:Number(x.amount),spent_on:validDate(x.date)??new Date().toISOString().slice(0,10),note:str(x.note)||null,created_by:c.profileId,
  }))
  for(let i=0;i<expenses.length;i+=100){const {error}=await db.from('expenses').upsert(expenses.slice(i,i+100),{onConflict:'workspace_id,client_ref'});if(error)throw error}
  const work=(Array.isArray(body.workDays)?body.workDays:[]).filter(validDate)
  const off=(Array.isArray(body.offDays)?body.offDays:[]).filter(validDate)
  const dayRows=[...work.map((day:string)=>({workspace_id:c.workspaceId,day,day_type:'work'})),...off.map((day:string)=>({workspace_id:c.workspaceId,day,day_type:'off'}))]
  if(dayRows.length){const {error}=await db.from('workspace_days').upsert(dayRows,{onConflict:'workspace_id,day'});if(error)throw error}
}
Deno.serve(async req => {
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
  if(req.method!=='GET'&&req.method!=='POST')return reply({error:'Method not allowed'},405)
  const user=await telegramUser(req.headers.get('x-telegram-init-data')??'')
  if(!user)return reply({error:'Invalid Telegram initData'},401)
  try {
    const c=await context(user)
    if(req.method==='POST')await putData(c,await req.json())
    return reply(await getData(c))
  } catch(err) { console.error('CONFA sync failed',err); return reply({error:'Sync failed'},500) }
})
