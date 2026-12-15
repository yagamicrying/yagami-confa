-- Client IDs let the Mini App and Telegram bot refer to the same rows
-- without requiring browser-generated IDs to be PostgreSQL UUIDs.
alter table public.jobs add column if not exists client_ref text;
update public.jobs set client_ref = id::text where client_ref is null;
alter table public.jobs alter column client_ref set not null;
create unique index if not exists jobs_workspace_client_ref_uidx on public.jobs(workspace_id, client_ref);

alter table public.expenses add column if not exists client_ref text;
update public.expenses set client_ref = id::text where client_ref is null;
alter table public.expenses alter column client_ref set not null;
create unique index if not exists expenses_workspace_client_ref_uidx on public.expenses(workspace_id, client_ref);
