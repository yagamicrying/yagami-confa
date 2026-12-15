-- CONFA shared Telegram bot backend.
-- Apply after supabase/schema.sql. Never expose the service-role key to the client.

create table if not exists public.telegram_bot_sessions (
  telegram_id bigint primary key,
  state text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists jobs_workspace_created_idx on public.jobs(workspace_id, created_at desc);

-- A user can access only workspaces they belong to. The bot uses the service role
-- after validating Telegram updates through the webhook secret.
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
begin
  insert into profiles(telegram_id, display_name)
  values (p_telegram_id, coalesce(nullif(trim(p_display_name), ''), 'Пользователь Telegram'))
  on conflict (telegram_id) do update
    set display_name = excluded.display_name
  returning id into v_profile_id;

  if not exists (
    select 1 from workspace_members where profile_id = v_profile_id
  ) then
    insert into workspaces(name, owner_id)
    values ('Моя бригада', v_profile_id)
    returning id into strict v_profile_id;
    -- The profile id is re-read because workspace creation returns workspace id.
    select id into v_profile_id from profiles where telegram_id = p_telegram_id;
    insert into workspace_members(workspace_id, profile_id, role)
    select w.id, v_profile_id, 'owner'
    from workspaces w
    where w.owner_id = v_profile_id
    order by w.created_at desc
    limit 1;
  end if;

  return v_profile_id;
end;
$$;

revoke all on function public.confa_bot_ensure_profile(bigint, text) from public, anon, authenticated;
grant execute on function public.confa_bot_ensure_profile(bigint, text) to service_role;
