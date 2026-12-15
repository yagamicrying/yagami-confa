-- CONFA Telegram bot sessions and trusted server-side profile bootstrap.
-- Apply after supabase/schema.sql. Never expose the service-role key to the client.

create table if not exists public.telegram_bot_sessions (
  telegram_id bigint primary key,
  state text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.telegram_bot_sessions enable row level security;

create or replace function public.confa_bot_ensure_profile(
  p_telegram_id bigint,
  p_display_name text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile_id uuid;
  v_workspace_id uuid;
begin
  insert into public.profiles(telegram_id, display_name)
  values (p_telegram_id, coalesce(nullif(trim(p_display_name), ''), 'Пользователь Telegram'))
  on conflict (telegram_id) do update
    set display_name = excluded.display_name
  returning id into v_profile_id;

  if not exists (
    select 1 from public.workspace_members where profile_id = v_profile_id
  ) then
    insert into public.workspaces(name, owner_id)
    values ('Моя бригада', v_profile_id)
    returning id into v_workspace_id;

    insert into public.workspace_members(workspace_id, profile_id, role)
    values (v_workspace_id, v_profile_id, 'owner');
  end if;

  return v_profile_id;
end;
$$;

revoke all on function public.confa_bot_ensure_profile(bigint, text) from public, anon, authenticated;
grant execute on function public.confa_bot_ensure_profile(bigint, text) to service_role;

-- Stable client IDs allow the Mini App and bot to update the same records.
alter table public.jobs add column if not exists client_ref text;
update public.jobs set client_ref = id::text where client_ref is null;
alter table public.jobs alter column client_ref set default gen_random_uuid()::text;
alter table public.jobs alter column client_ref set not null;
create unique index if not exists jobs_workspace_client_ref_uidx on public.jobs(workspace_id, client_ref);

alter table public.expenses add column if not exists client_ref text;
update public.expenses set client_ref = id::text where client_ref is null;
alter table public.expenses alter column client_ref set default gen_random_uuid()::text;
alter table public.expenses alter column client_ref set not null;
create unique index if not exists expenses_workspace_client_ref_uidx on public.expenses(workspace_id, client_ref);
