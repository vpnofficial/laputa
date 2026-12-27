-- PostgreSQL 15+. The public RPC is the only Data API entry point.
-- The user's auth ID, email, and credentials are never part of a social response.
begin;
create schema if not exists planner_social_private;
revoke all on schema planner_social_private from public, anon, authenticated;
set local search_path = planner_social_private, pg_catalog, pg_temp;

create table if not exists profiles (
  id uuid primary key default gen_random_uuid(),
  account uuid unique not null references auth.users(id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_]{3,24}$'),
  name text not null check (char_length(name) between 1 and 40),
  window_start timestamptz not null default now(),
  writes integer not null default 0,
  searches integer not null default 0
);
create table if not exists friendships (
  sender uuid not null references profiles(id) on delete cascade,
  recipient uuid not null references profiles(id) on delete cascade,
  accepted boolean not null default false,
  primary key (sender, recipient), check (sender <> recipient)
);
create unique index if not exists single_friendship on friendships
  (least(sender,recipient), greatest(sender,recipient));
create index if not exists received_requests on friendships(recipient);

create table if not exists posts (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references profiles(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 280),
  created timestamptz not null default clock_timestamp()
);
create index if not exists author_feed on posts(author,created desc);
create table if not exists likes (
  post_id uuid not null references posts(id) on delete cascade,
  person_id uuid not null references profiles(id) on delete cascade,
  primary key (post_id,person_id)
);
create index if not exists person_likes on likes(person_id);

create table if not exists rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('focus','project')),
  title text not null check (char_length(title) between 1 and 110),
  created timestamptz not null default clock_timestamp(),
  updated timestamptz not null default clock_timestamp(),
  deadline date,
  minutes integer,
  started bigint, -- Unix milliseconds for the shared clock
  remaining integer,
  check (case when kind='focus' then minutes is not null and minutes between 1 and 180
    and remaining is not null and remaining between 0 and minutes*60000 and deadline is null
    else minutes is null and remaining is null and started is null end)
);
create index if not exists owned_rooms on rooms(owner_id);
create table if not exists members (
  room_id uuid not null references rooms(id) on delete cascade,
  person_id uuid not null references profiles(id) on delete cascade,
  joined boolean not null default false,
  added timestamptz not null default clock_timestamp(),
  primary key (room_id,person_id)
);
create index if not exists person_rooms on members(person_id);
create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  position bigint generated always as identity,
  room_id uuid not null references rooms(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  due date,
  status text not null default 'todo' check (status in ('todo','doing','done')),
  assignee uuid,
  foreign key (room_id,assignee) references members(room_id,person_id) on delete set null (assignee)
);
create index if not exists assigned_tasks on tasks(room_id,assignee);

-- No direct client access, including if this schema is later exposed by mistake.
alter table profiles enable row level security;
alter table friendships enable row level security;
alter table posts enable row level security;
alter table likes enable row level security;
alter table rooms enable row level security;
alter table members enable row level security;
alter table tasks enable row level security;
revoke all on all tables in schema planner_social_private from public, anon, authenticated;
revoke all on all sequences in schema planner_social_private from public, anon, authenticated;

create or replace function ms(stamp timestamptz) returns bigint language sql immutable strict as $$
  select floor(extract(epoch from stamp)*1000)::bigint
$$;
create or replace function label(value jsonb, max_length integer) returns text language plpgsql immutable as $$
declare result text;
begin
  if jsonb_typeof(value)='string' then
    result := btrim(regexp_replace(value #>> '{}',
      U&'[\0001-\0008\000B-\001F\007F\202A-\202E\2066-\2069]','','g'), E' \t\n\r');
  end if;
  if result is null or char_length(result) not between 1 and max_length then
    raise exception 'متن یا طول آن معتبر نیست.';
  end if;
  return result;
end;
$$;
create or replace function handle(value jsonb) returns text language plpgsql immutable as $$
declare result text;
begin
  result := lower(regexp_replace(label(value,25),'^@',''));
  if result !~ '^[a-z0-9_]{3,24}$' then raise exception 'شناسه باید ۳ تا ۲۴ حرف انگلیسی، عدد یا زیرخط داشته باشد.'; end if;
  return result;
end;
$$;
create or replace function day_value(value text) returns date language plpgsql stable as $$
begin
  if coalesce(value,'')='' then return null; end if;
  if value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'تاریخ معتبر نیست.'; end if;
  return value::date;
exception when datetime_field_overflow or invalid_datetime_format then raise exception 'تاریخ معتبر نیست.';
end;
$$;
create or replace function person(person_id uuid) returns jsonb language sql stable as $$
  select jsonb_build_object('id',id,'name',name,'username',username) from profiles where id=person_id
$$;
create or replace function contacts(me uuid) returns table(other_id uuid, relation text) language sql stable as $$
  select case when sender=me then recipient else sender end,
    case when accepted then 'friends' when sender=me then 'sent' else 'incoming' end
  from friendships where sender=me or recipient=me
$$;

-- A pending invitation carries only the summary. Project tasks and the roster
-- are evaluated only for members who have already joined the room.
create or replace function room_data(r rooms, joined boolean) returns jsonb language sql stable as $$
  select jsonb_build_object('id',r.id,'title',r.title,'kind',r.kind,'owner',person(r.owner_id),
      'created',ms(r.created),'deadline',coalesce(to_char(r.deadline,'YYYY-MM-DD'),''),'minutes',r.minutes)
    || case when not joined then '{}'::jsonb else
      jsonb_build_object('started',r.started,'remaining',r.remaining,'updated',ms(r.updated),
        'members',coalesce((select jsonb_agg(person(m.person_id) order by m.person_id=r.owner_id desc, m.added,m.person_id)
          from members m where m.room_id=r.id and m.joined),'[]'),
        'pending',coalesce((select jsonb_agg(person(m.person_id) order by m.added,m.person_id)
          from members m where m.room_id=r.id and not m.joined),'[]'),
        'tasks',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'status',t.status,
          'due',coalesce(to_char(t.due,'YYYY-MM-DD'),''),'assignee',coalesce(t.assignee::text,'')) order by t.position)
          from tasks t where t.room_id=r.id),'[]')) end
$$;
create or replace function snapshot(me uuid) returns jsonb language sql stable as $$
  with links as materialized (select * from contacts(me)),
  feed as (select p.* from posts p where p.author=me or p.author in
    (select other_id from links where relation='friends') order by p.created desc,p.id limit 100),
  mine as (select r,m.joined from members m join rooms r on r.id=m.room_id where m.person_id=me)
  select jsonb_build_object('user',person(me),
    'friends',coalesce((select jsonb_agg(person(other_id) order by other_id) from links where relation='friends'),'[]'),
    'sent',coalesce((select jsonb_agg(person(other_id) order by other_id) from links where relation='sent'),'[]'),
    'incoming',coalesce((select jsonb_agg(person(other_id) order by other_id) from links where relation='incoming'),'[]'),
    'posts',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'author',person(p.author),
      'message',p.message,'time',ms(p.created),'likes',(select count(*) from likes where post_id=p.id),
      'liked',exists(select 1 from likes where post_id=p.id and person_id=me)) order by p.created desc,p.id) from feed p),'[]'),
    'invites',coalesce((select jsonb_agg(room_data(r,joined) order by (r).created desc,(r).id) from mine where not joined),'[]'),
    'rooms',coalesce((select jsonb_agg(room_data(r,joined) order by (r).created desc,(r).id) from mine where joined),'[]'),
    'serverTime',ms(clock_timestamp()))
$$;

create or replace function friendship_action(me uuid, cmd text, target uuid) returns void language plpgsql as $$
begin
  if target=me or not exists(select 1 from profiles where id=target) then raise exception 'کاربر پیدا نشد.'; end if;
  case cmd
    when 'request' then
      if (select count(*) from friendships where sender=me and not accepted)>=60 then
        raise exception 'تعداد درخواست‌های باز به حد مجاز رسیده.';
      end if;
      insert into friendships(sender,recipient) values(me,target) on conflict do nothing;
      if not found then raise exception 'درخواست ثبت شده یا قبلاً دوست شده‌اید.'; end if;
    when 'accept' then
      if (select count(*) from contacts(me) where relation='friends')>=200 or
         (select count(*) from contacts(target) where relation='friends')>=200 then
        raise exception 'تعداد دوستان به حد مجاز رسیده.';
      end if;
      update friendships set accepted=true where sender=target and recipient=me and not accepted;
    when 'decline' then delete from friendships where sender=target and recipient=me and not accepted;
    when 'withdraw' then delete from friendships where sender=me and recipient=target and not accepted;
    when 'remove' then
      delete from friendships where accepted and ((sender=me and recipient=target) or (sender=target and recipient=me));
      if not found then raise exception 'این دوستی دیگر فعال نیست.'; end if;
      -- Revoke both active and pending access to each other's rooms atomically.
      update rooms r set updated=clock_timestamp() where exists (select 1 from members m where m.room_id=r.id
        and ((r.owner_id=me and m.person_id=target) or (r.owner_id=target and m.person_id=me)));
      delete from members m using rooms r where r.id=m.room_id and
        ((r.owner_id=me and m.person_id=target) or (r.owner_id=target and m.person_id=me));
      return;
    else raise exception 'درخواست معتبر نیست.';
  end case;
  if not found then raise exception 'این درخواست دیگر فعال نیست.'; end if;
end;
$$;

create or replace function post_action(me uuid, cmd text, b jsonb) returns void language plpgsql as $$
declare pid uuid;
begin
  if cmd='post' then
    if (select count(*) from posts where author=me)>=500 then raise exception 'تعداد پست‌ها به حد مجاز رسیده.'; end if;
    insert into posts(author,message) values(me,label(b->'message',280));
  elsif cmd='delete-post' then
    delete from posts where id=(b->>'id')::uuid and author=me;
    if not found then raise exception 'فقط نویسنده می‌تواند نوشتهٔ خودش را حذف کند.'; end if;
  elsif cmd='like' then
    select id into pid from posts where id=(b->>'id')::uuid and
      (author=me or author in (select other_id from contacts(me) where relation='friends')) for key share;
    if not found then raise exception 'این نوشته در دسترس نیست.'; end if;
    delete from likes where post_id=pid and person_id=me;
    if not found then insert into likes(post_id,person_id) values(pid,me); end if;
  end if;
end;
$$;

create or replace function add_task(rid uuid, task jsonb) returns void language plpgsql as $$
begin
  insert into tasks(room_id,title,due,status) values(rid,label(task->'title',160),day_value(task->>'due'),
    coalesce(task->>'status','todo'));
end;
$$;

create or replace function invite(me uuid, b jsonb) returns uuid language plpgsql as $$
declare
  rid uuid;
  guests uuid[];
  duration integer;
  item jsonb;
begin
  if jsonb_typeof(b->'guests') is distinct from 'array' then raise exception 'یک دوست انتخاب کن.'; end if;
  if jsonb_array_length(b->'guests') not between 1 and 15 then raise exception 'بین ۱ تا ۱۵ دوست انتخاب کن.'; end if;
  select array_agg(distinct g::uuid) into guests from jsonb_array_elements_text(b->'guests') as users(g);
  if cardinality(guests)<>(select count(*) from contacts(me) where relation='friends' and other_id=any(guests)) then
    raise exception 'فقط می‌توانی دوستانت را دعوت کنی.';
  end if;
  if b ? 'room' then
    select id into rid from rooms where id=(b->>'room')::uuid and owner_id=me for update;
    if not found then raise exception 'اتاق در دسترس نیست.'; end if;
    update rooms set updated=clock_timestamp() where id=rid;
  else
    if (select count(*) from rooms where owner_id=me)>=40 then raise exception 'تعداد اتاق‌ها به حد مجاز رسیده.'; end if;
    if b->>'kind'='focus' then
      if jsonb_typeof(b->'minutes') is distinct from 'number' or b->>'minutes' !~ '^[0-9]{1,3}$' then
        raise exception 'مدت جلسه معتبر نیست.';
      end if;
      duration := (b->>'minutes')::integer;
      if duration not between 1 and 180 then raise exception 'مدت جلسه باید بین ۱ تا ۱۸۰ دقیقه باشد.'; end if;
      insert into rooms(owner_id,kind,title,minutes,remaining) values(me,'focus',label(b->'title',110),duration,duration*60000)
        returning id into rid;
    elsif b->>'kind'='project' then
      if jsonb_typeof(b->'tasks') is distinct from 'array' then raise exception 'فهرست کارها معتبر نیست.'; end if;
      if jsonb_array_length(b->'tasks')>120 then raise exception 'حداکثر ۱۲۰ کار برای هر پروژه مجاز است.'; end if;
      insert into rooms(owner_id,kind,title,deadline) values(me,'project',label(b->'title',110),day_value(b->>'deadline'))
        returning id into rid;
      for item in select value from jsonb_array_elements(b->'tasks') loop perform add_task(rid,item); end loop;
    else raise exception 'نوع اتاق معتبر نیست.';
    end if;
    insert into members(room_id,person_id,joined) values(rid,me,true);
  end if;
  insert into members(room_id,person_id) select rid,guest from unnest(guests) as guest on conflict do nothing;
  if (select count(*) from members where room_id=rid)>16 then raise exception 'هر اتاق حداکثر ۱۶ عضو دارد.'; end if;
  return rid;
end;
$$;

-- All room mutations lock the room row before reading permissions or the clock.
create or replace function control_clock(r rooms, cmd text) returns void language plpgsql as $$
declare
  stamp bigint := ms(clock_timestamp());
  remain integer := case when r.started is null then r.remaining else greatest(0,r.remaining-(stamp-r.started)) end;
begin
  case cmd
    when 'start' then
      if (select count(*) from members where room_id=r.id and joined)<2 then raise exception 'یک نفر دیگر باید دعوت را بپذیرد.'; end if;
      if r.started is not null and remain>0 then raise exception 'جلسه شروع شده.'; end if;
      update rooms set started=stamp,remaining=coalesce(nullif(remain,0),minutes*60000) where id=r.id;
    when 'pause' then
      if r.started is null then raise exception 'تایمر در حال اجرا نیست.'; end if;
      update rooms set started=null,remaining=remain where id=r.id;
    when 'reset' then update rooms set started=null,remaining=minutes*60000 where id=r.id;
    else raise exception 'دستور تایمر معتبر نیست.';
  end case;
end;
$$;

create or replace function room_action(me uuid, cmd text, b jsonb) returns uuid language plpgsql as $$
declare
  r rooms;
  admitted boolean;
  assigned uuid;
begin
  select * into r from rooms where id=(b->>'room')::uuid and exists
    (select 1 from members where room_id=rooms.id and person_id=me) for update;
  if not found then raise exception 'اتاق در دسترس نیست.'; end if;
  select joined into admitted from members where room_id=r.id and person_id=me;
  if cmd in ('join','dismiss') then
    if admitted is not false or not exists(select 1 from contacts(me) where relation='friends' and other_id=r.owner_id) then
      raise exception 'دعوت فعال نیست.';
    end if;
    if cmd='join' then update members set joined=true,added=clock_timestamp() where room_id=r.id and person_id=me;
    else delete from members where room_id=r.id and person_id=me; end if;
  elsif admitted is not true then raise exception 'به این اتاق دسترسی نداری.';
  elsif cmd in ('kick','clock','deadline','delete-task') and r.owner_id<>me then
    raise exception 'فقط میزبان اجازهٔ انجام این کار را دارد.';
  elsif cmd='leave' then
    if r.owner_id=me then delete from rooms where id=r.id; return null;
    else delete from members where room_id=r.id and person_id=me; end if;
  elsif cmd='kick' then
    delete from members where room_id=r.id and person_id=(b->>'id')::uuid and person_id<>me;
    if not found then raise exception 'امکان حذف این عضو وجود ندارد.'; end if;
  elsif cmd='clock' and r.kind='focus' then perform control_clock(r,b->>'command');
  elsif r.kind<>'project' then raise exception 'این دستور برای اتاق تمرکز مجاز نیست.';
  elsif cmd='deadline' then update rooms set deadline=day_value(b->>'deadline') where id=r.id;
  elsif cmd='add-task' then
    if (select count(*) from tasks where room_id=r.id)>=120 then raise exception 'حداکثر ۱۲۰ کار برای هر پروژه مجاز است.'; end if;
    perform add_task(r.id,b->'task');
  elsif cmd='delete-task' then
    delete from tasks where room_id=r.id and id=(b->>'id')::uuid;
    if not found then raise exception 'کار در دسترس نیست.'; end if;
  elsif cmd='change-task' then
    if b ? 'assignee' then
      if jsonb_typeof(b->'assignee')<>'string' then raise exception 'مسئول کار معتبر نیست.'; end if;
      assigned := nullif(b->>'assignee','')::uuid;
      if assigned is not null and not exists(select 1 from members where room_id=r.id and person_id=assigned and joined) then
        raise exception 'مسئول کار باید عضو اتاق باشد.';
      end if;
    end if;
    update tasks set title=case when b ? 'title' then label(b->'title',160) else title end,
      status=case when b ? 'status' then b->>'status' else status end,
      due=case when b ? 'due' then day_value(b->>'due') else due end,
      assignee=case when b ? 'assignee' then assigned else assignee end
      where room_id=r.id and id=(b->>'id')::uuid;
    if not found then raise exception 'کار در دسترس نیست.'; end if;
  else raise exception 'دستور اتاق معتبر نیست.';
  end if;
  update rooms set updated=clock_timestamp() where id=r.id;
  return case when cmd='join' then r.id end;
end;
$$;

-- Lock both parties in UUID order for friendship changes. Other writes serialize
-- on the acting profile, then on the relevant room. Polling never takes a lock.
create or replace function dispatch(cmd text, b jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,planner_social_private,pg_temp as $$
declare
  subject uuid := auth.uid();
  me uuid;
  target uuid;
  opened uuid;
  lookup text;
  changing_friendship boolean := cmd in ('request','accept','decline','withdraw','remove');
  stamp timestamptz := clock_timestamp();
  calls integer;
  lookups integer;
begin
  if subject is null then raise exception 'ابتدا وارد حساب خودت شو.'; end if;
  if cmd is null or jsonb_typeof(b) is distinct from 'object' or octet_length(b::text)>65536 then
    raise exception 'درخواست معتبر نیست یا حجم آن زیاد است.';
  end if;
  select id into me from profiles where account=subject;
  if cmd='logout' or (me is null and cmd='state') then
    return jsonb_build_object('user',null,'serverTime',ms(stamp));
  end if;
  if me is null and cmd='supabase' then
    if not (b ? 'username' and b ? 'name') then
      return jsonb_build_object('needsProfile',true,'serverTime',ms(stamp));
    end if;
    insert into profiles(account,username,name) values(subject,handle(b->'username'),label(b->'name',40))
      on conflict(account) do nothing;
    select id into me from profiles where account=subject;
  end if;
  if me is null then raise exception 'ابتدا نمایهٔ دوستان را بساز.'; end if;
  if cmd in ('state','supabase') then return snapshot(me); end if;
  if changing_friendship then
    target := (b->>'id')::uuid;
    perform id from profiles where id in (me,target) order by id for no key update;
  end if;
  update profiles set
    writes=case when window_start<=stamp-interval '1 minute' then 1 else writes+1 end,
    searches=(case when window_start<=stamp-interval '1 minute' then 0 else searches end)+(cmd='search')::integer,
    window_start=case when window_start<=stamp-interval '1 minute' then stamp else window_start end
    where id=me returning writes,searches into calls,lookups;
  if calls>150 or lookups>40 then raise exception 'درخواست‌های زیادی ثبت شده. کمی بعد دوباره تلاش کن.'; end if;
  if cmd='search' then
    lookup := handle(b->'username');
    return jsonb_build_object('found',(select person(id) from profiles where username=lookup),'serverTime',ms(clock_timestamp()));
  elsif changing_friendship then perform friendship_action(me,cmd,target);
  elsif cmd in ('post','like','delete-post') then perform post_action(me,cmd,b);
  elsif cmd='invite' then opened := invite(me,b);
  elsif cmd in ('join','dismiss','leave','kick','clock','deadline','add-task','change-task','delete-task') then
    opened := room_action(me,cmd,b);
  else raise exception 'دستور شناخته نشد.';
  end if;
  return snapshot(me) || case when opened is null then '{}'::jsonb else jsonb_build_object('roomId',opened) end;
exception
  when unique_violation then raise exception 'این شناسه قبلاً ثبت شده.';
  when invalid_text_representation or check_violation or not_null_violation or foreign_key_violation then
    raise exception 'اطلاعات واردشده معتبر نیست.';
end;
$$;

revoke all on all functions in schema planner_social_private from public, anon, authenticated;
grant usage on schema planner_social_private to authenticated;
grant execute on function planner_social_private.dispatch(text,jsonb) to authenticated;
create or replace function public.planner_social(action text, body jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$
  select planner_social_private.dispatch($1,$2)
$$;
revoke all on function public.planner_social(text,jsonb) from public, anon, authenticated;
grant execute on function public.planner_social(text,jsonb) to authenticated;
commit;
