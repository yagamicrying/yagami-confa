export interface Env {
  CONFA_DATA: KVNamespace;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
}
type Job = { id:string; name:string; phone:string; address:string; price:number; category:string; date:string; deadline:string; status:'new'|'progress'|'done'|'cancelled'; note:string; assignee:string; createdAt:string; workspaceId:string };
type AppData = { jobs:Job[]; expenses:any[]; categories:string[]; workDays:string[]; offDays:string[]; workspace:any; workspaces:any[] };
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-headers':'content-type,x-telegram-init-data','access-control-allow-methods':'GET,POST,OPTIONS'}});
const esc=(v:unknown)=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const money=(n:number)=>new Intl.NumberFormat('ru-RU').format(n)+' ₽';
const today=()=>new Date().toISOString().slice(0,10);
function empty(user:any):AppData { const w={id:String(user.id),name:'Моя бригада',members:[[user.first_name,user.last_name].filter(Boolean).join(' ')||user.username||'Пользователь']}; return {jobs:[],expenses:[],categories:['Уборка снега','Очистка крыши','Уборка территории','Другое'],workDays:[],offDays:[],workspace:w,workspaces:[w]}; }
async function verifyInitData(raw:string,token:string) {
  const p=new URLSearchParams(raw), hash=p.get('hash'); if(!hash)return null; p.delete('hash');
  const auth=Number(p.get('auth_date')); if(!Number.isFinite(auth)||Date.now()/1000-auth>86400)return null;
  const check=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n');
  const enc=new TextEncoder(), base=await crypto.subtle.importKey('raw',enc.encode(token),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const secret=await crypto.subtle.sign('HMAC',base,enc.encode('WebAppData'));
  const key=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const digest=new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(check)));
  const expected=[...digest].map(x=>x.toString(16).padStart(2,'0')).join('');
  if(expected!==hash)return null;
  try { const u=JSON.parse(p.get('user')||'null'); return u&&Number.isSafeInteger(u.id)?u:null; } catch{return null;}
}
async function load(env:Env,id:number,user:any):Promise<AppData>{return await env.CONFA_DATA.get<AppData>('user:'+id,'json')??empty(user);}
async function save(env:Env,id:number,data:AppData){await env.CONFA_DATA.put('user:'+id,JSON.stringify(data));}
async function tg(env:Env,method:string,body:any){const r=await fetch('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return r.json<any>();}
const menu={inline_keyboard:[[{text:'➕ Создать заявку',callback_data:'create'},{text:'📋 Активные заявки',callback_data:'list'}]]};
async function say(env:Env,chat:number,text:string,markup:any=menu){return tg(env,'sendMessage',{chat_id:chat,text,parse_mode:'HTML',reply_markup:markup});}
async function setSession(env:Env,id:number,state:any){await env.CONFA_DATA.put('session:'+id,JSON.stringify(state),{expirationTtl:3600});}
async function getSession(env:Env,id:number){return await env.CONFA_DATA.get<any>('session:'+id,'json');}
async function botUpdate(env:Env,u:any){
 const m=u.message, cb=u.callback_query, from=m?.from??cb?.from; if(!from)return;
 const chat=m?.chat?.id??cb?.message?.chat?.id, id=from.id; const data=await load(env,id,from);
 if(cb){await tg(env,'answerCallbackQuery',{callback_query_id:cb.id}); const a=cb.data;
  if(a==='home')return say(env,chat,'CONFA — заявки',menu);
  if(a==='create'){await setSession(env,id,{step:'name',draft:{}});return say(env,chat,'Новая заявка. Напиши имя клиента:');}
  if(a==='list'){const active=data.jobs.filter(j=>j.status==='new'||j.status==='progress');if(!active.length)return say(env,chat,'Активных заявок нет.');for(const j of active)await say(env,chat,'<b>'+esc(j.name)+'</b> · '+money(j.price)+'\n'+esc(j.address)+'\nСтатус: '+(j.status==='new'?'Новая':'В работе'),{inline_keyboard:[[{text:'✅ Закрыть заявку',callback_data:'close:'+j.id}]]});return;}
  if(a.startsWith('close:')){const job=data.jobs.find(j=>j.id===a.slice(6));if(!job)return say(env,chat,'Заявка не найдена.');job.status='done';await save(env,id,data);return say(env,chat,'Заявка <b>'+esc(job.name)+'</b> закрыта.',menu);}
 }
 const text=String(m?.text??'').trim(); if(!text)return;
 if(text==='/start'||text==='/menu')return say(env,chat,'CONFA — управление заявками. Выбери действие:',menu);
 if(text==='/cancel'){await env.CONFA_DATA.delete('session:'+id);return say(env,chat,'Действие отменено.',menu);}
 const s=await getSession(env,id);if(!s)return say(env,chat,'Нажми кнопку в меню.',menu);
 if(s.step==='name'){s.draft.name=text;s.step='address';await setSession(env,id,s);return say(env,chat,'Укажи адрес объекта:');}
 if(s.step==='address'){s.draft.address=text;s.step='price';await setSession(env,id,s);return say(env,chat,'Укажи стоимость в рублях (числом):');}
 if(s.step==='price'){const price=Number(text.replace(',','.').replace(/\s/g,''));if(!Number.isFinite(price)||price<0)return say(env,chat,'Введи корректную сумму, например 8500:');s.draft.price=price;s.step='note';await setSession(env,id,s);return say(env,chat,'Комментарий или «-», если нет:');}
 if(s.step==='note'){const j:Job={id:crypto.randomUUID(),workspaceId:String(id),name:s.draft.name,address:s.draft.address,price:s.draft.price,phone:'',category:'Другое',date:today(),deadline:'',status:'new',note:text==='-'?'':text,assignee:'',createdAt:new Date().toISOString()};data.jobs.unshift(j);await save(env,id,data);await env.CONFA_DATA.delete('session:'+id);return say(env,chat,'Заявка создана и сохранена.',menu);}
}
export default { async fetch(req:Request,env:Env):Promise<Response>{
 const url=new URL(req.url);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'content-type,x-telegram-init-data','access-control-allow-methods':'GET,POST,OPTIONS'}});
 if(url.pathname==='/telegram/webhook'&&req.method==='POST'){if(req.headers.get('x-telegram-bot-api-secret-token')!==env.TELEGRAM_WEBHOOK_SECRET)return new Response('Unauthorized',{status:401});try{await botUpdate(env,await req.json());return new Response('ok');}catch(e){console.error(e);return new Response('error',{status:500});}}
 if(url.pathname==='/api/sync'){const user=await verifyInitData(req.headers.get('x-telegram-init-data')||'',env.TELEGRAM_BOT_TOKEN);if(!user)return json({error:'Unauthorized'},401);if(req.method==='GET')return json({data:await load(env,user.id,user)});if(req.method==='POST'){const body=await req.json<AppData>();if(!body||!Array.isArray(body.jobs)||!Array.isArray(body.expenses))return json({error:'Invalid payload'},400);await save(env,user.id,body);return json({ok:true});}}
 if(url.pathname==='/health')return json({ok:true,service:'CONFA Telegram bot'});
 return new Response('Not found',{status:404});
 }};
