-- One revision per account. JSON objects keep their app format, but each list
-- entry is independently indexed. A save updates only rows that changed.
begin;
create table if not exists public.planner_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  settings jsonb not null check (jsonb_typeof(settings) = 'object')
);
create table if not exists public.planner_items (
  user_id uuid not null references public.planner_workspaces(user_id) on delete cascade,
  section text not null check (section in ('planner.tasks','planner.habits','planner.projects',
    'planner.categories','notes','calendar','maps.maps','finance.rows','finance.loans','finance.goals','ambience.library')),
  item_id text not null check (item_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  position integer not null check (position > 0),
  content jsonb not null check (jsonb_typeof(content)='object' and content ? 'id' and content->>'id'=item_id),
  primary key (user_id,section,item_id)
);
alter table public.planner_workspaces enable row level security;
alter table public.planner_items enable row level security;
revoke all on public.planner_workspaces, public.planner_items from public, anon, authenticated;
grant select on public.planner_workspaces, public.planner_items to authenticated;
drop policy if exists planner_owner on public.planner_workspaces;
create policy planner_owner on public.planner_workspaces for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists planner_owner on public.planner_items;
create policy planner_owner on public.planner_items for select to authenticated using ((select auth.uid()) = user_id);

-- All changes go through a single transaction. p_account is a client guard
-- against a sign-in switch while a tab is saving, never an authorization source.
create or replace function public.planner_workspace(p_account uuid, p_action text,
  p_revision uuid default null, p_payload jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ws public.planner_workspaces%rowtype;
  doc jsonb;
  list jsonb;
  k text;
  loc text[];
  result jsonb;
  rowset record;
begin
  if me is null or p_account is distinct from me then raise exception 'planner_account_changed' using errcode='42501'; end if;
  if p_action is null or p_action not in ('head','read','save','delete') then raise exception 'planner_invalid_action'; end if;
  if p_action in ('save','delete') then
    perform pg_advisory_xact_lock(hashtextextended('planner:'||me::text,0));
  end if;
  select * into ws from public.planner_workspaces where user_id=me for share;
  if p_action in ('save','delete') and ws.revision is distinct from p_revision then
    raise exception 'planner_conflict';
  end if;
  if p_action='delete' then
    delete from public.planner_workspaces where user_id=me;
    return jsonb_build_object('revision',null);
  elsif p_action='save' then
    if (p_payload->>'version') is distinct from '1' or jsonb_typeof(p_payload->'planner') is distinct from 'object'
      or jsonb_typeof(p_payload#>'{planner,tasks}') is distinct from 'array'
      or jsonb_typeof(p_payload#>'{planner,categories}') is distinct from 'array'
      or jsonb_typeof(p_payload#>'{planner,habits}') is distinct from 'array'
      or octet_length(p_payload::text)>6000000 then raise exception 'planner_invalid_data'; end if;
    doc := p_payload;
    insert into public.planner_workspaces(user_id,settings) values(me,'{}') on conflict do nothing;
    foreach k in array array['planner.tasks','planner.habits','planner.projects','planner.categories',
      'notes','calendar','maps.maps','finance.rows','finance.loans','finance.goals','ambience.library'] loop
      loc := string_to_array(k,'.');
      list := doc #> loc;
      if list is not null then
        if jsonb_typeof(list)<>'array' or jsonb_array_length(list)>30000 then raise exception 'planner_invalid_data'; end if;
        if exists (select 1 from jsonb_array_elements(list) e group by e->>'id' having count(*)>1) then
          raise exception 'planner_duplicate_item';
        end if;
        doc := jsonb_set(doc,loc,'[]');
      end if;
      delete from public.planner_items i where i.user_id=me and i.section=k
        and not exists (select from jsonb_array_elements(list) a where a->>'id'=i.item_id);
      insert into public.planner_items as i(user_id,section,item_id,position,content)
        select me,k,a->>'id',n,a from jsonb_array_elements(list) with ordinality r(a,n)
        on conflict (user_id,section,item_id) do update set position=excluded.position, content=excluded.content
        where i.position<>excluded.position or i.content<>excluded.content;
    end loop;
    update public.planner_workspaces set settings=doc,revision=gen_random_uuid(),updated_at=clock_timestamp()
      where user_id=me returning * into ws;
  end if;
  result := jsonb_build_object('revision',ws.revision,'updated_at',ws.updated_at,
    'finance',coalesce(ws.settings ? 'finance',false),'media',coalesce(ws.settings->'mediaIncluded','false'));
  if p_action='read' and ws.user_id is not null then
    doc := ws.settings;
    for rowset in select section,jsonb_agg(content order by position) as items
      from public.planner_items where user_id=me group by section loop
      doc := jsonb_set(doc,string_to_array(rowset.section,'.'),rowset.items);
    end loop;
    result := result || jsonb_build_object('payload',doc);
  end if;
  return result;
end;
$$;
revoke all on function public.planner_workspace(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.planner_workspace(uuid,text,uuid,jsonb) to authenticated;
commit;
