-- One private, versioned backup per signed-in account. Safe to rerun.
begin;
create table if not exists public.planner_backups (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 6000000),
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);
alter table public.planner_backups enable row level security;
revoke all on public.planner_backups from public, anon, authenticated;
grant select, insert (payload), update (payload), delete on public.planner_backups to authenticated;
drop policy if exists planner_owner on public.planner_backups;
create policy planner_owner on public.planner_backups for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create or replace function public.planner_revision() returns trigger language plpgsql
  set search_path = '' as $$
begin
  new.updated_at := now();
  new.revision := gen_random_uuid();
  return new;
end;
$$;
drop trigger if exists planner_revision on public.planner_backups;
create trigger planner_revision before update on public.planner_backups
  for each row execute function public.planner_revision();
commit;
