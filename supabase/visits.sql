-- ============================================================
-- 今日访问统计（HomeworkShower）
--
-- 两套指标：
--   · 今日访问人数（去重）：已登录按账号去重、未登录按设备去重，
--     并做了「同一台设备登录/退出」的合并，避免同一个人被算成两个。
--   · 今日访问量（不去重）：每次访问 +1。
--
-- 实现：
--   visit_events —— 每天每个「人」一行（person_key 去重），只用于算人数；
--   visit_hits   —— 每次访问一行，只用于算访问量。
--   两张表都开启 RLS 且不建任何策略，只能通过 SECURITY DEFINER 函数访问。
--
-- 幂等：可重复执行。
-- 依赖：schema.sql（profiles 等），无强耦合。
-- ============================================================

-- 旧版本（仅 visitor_key、按 type+key 去重）若存在则清掉，统一切到 person_key 模型。
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'visit_events'
      and column_name = 'visitor_key'
  ) then
    drop table public.visit_events;
  end if;
end $$;

create table if not exists public.visit_events (
  id bigint generated always as identity primary key,
  visit_date date not null default (((now() at time zone 'Asia/Shanghai'))::date),
  -- 'acct:<uid>' 或 'dev:<deviceId>'；同一天同一 person_key 只算一个人
  person_key text not null,
  visitor_type text not null check (visitor_type in ('account', 'device')),
  -- 该访问发生的设备标识（用于把“同一台设备登录前后”合并成一个人）
  device_key text,
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint visit_events_unique_person_per_day unique (visit_date, person_key)
);

comment on table public.visit_events is '每日访问去重记录：登录按账号、未登录按设备，并合并同一设备登录前后的计数';

create index if not exists visit_events_visit_date_idx on public.visit_events (visit_date);
create index if not exists visit_events_device_idx on public.visit_events (visit_date, device_key);

alter table public.visit_events enable row level security;
-- 不建任何策略：匿名与登录用户都不能直接读写，只能走下面的 SECURITY DEFINER 函数。

-- 每次访问一行，用于统计「今日访问量」（不去重）
create table if not exists public.visit_hits (
  id bigint generated always as identity primary key,
  visit_date date not null default (((now() at time zone 'Asia/Shanghai'))::date),
  visitor_type text not null check (visitor_type in ('account', 'device')),
  created_at timestamptz not null default now()
);
comment on table public.visit_hits is '每次访问 +1（不去重），用于统计今日访问量';
create index if not exists visit_hits_visit_date_idx on public.visit_hits (visit_date);
alter table public.visit_hits enable row level security;

-- 旧版本函数若存在先删掉：record_visit 旧返回 integer，create or replace 不能改返回类型。
drop function if exists public.record_visit(text, text, text);
drop function if exists public.today_visitor_count();

-- 记录一次访问，返回 { unique, total }：
--   unique —— 今日访问人数（去重）
--   total  —— 今日访问量（不去重）
create or replace function public.record_visit(
  p_type text,
  p_key text,
  p_device text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := ((now() at time zone 'Asia/Shanghai'))::date;
  v_device text := nullif(btrim(coalesce(p_device, '')), '');
  v_person text;
  v_linked text;
  v_unique integer;
  v_total integer;
begin
  if p_type not in ('account', 'device') then
    raise exception 'invalid visitor type: %', p_type;
  end if;

  -- 每次访问都 +1（无论是不是同一个人重复访问）
  insert into public.visit_hits (visit_date, visitor_type) values (v_today, p_type);

  if p_key is null or length(p_key) = 0 or length(p_key) > 128 then
    -- 没有可用标识：不影响访问量，人数按现状返回
    select count(*)::int into v_unique from public.visit_events where visit_date = v_today;
    select count(*)::int into v_total from public.visit_hits where visit_date = v_today;
    return jsonb_build_object('unique', v_unique, 'total', v_total);
  end if;

  if p_type = 'account' then
    v_person := 'acct:' || p_key;
    -- 同一个人先以游客身份访问、再登录：把同一台设备当天的“设备”记录删掉，避免算成两个
    if v_device is not null then
      delete from public.visit_events
        where visit_date = v_today and visitor_type = 'device' and device_key = v_device;
    end if;
    insert into public.visit_events (visit_date, person_key, visitor_type, device_key, user_id)
    values (v_today, v_person, 'account', v_device, auth.uid())
    on conflict (visit_date, person_key) do update
      set device_key = coalesce(excluded.device_key, public.visit_events.device_key);
  else
    -- 未登录：如果这台设备今天已经以某个账号出现过（登录后又退出），
    -- 就沿用那个账号的 person_key，不再多算一个人。
    if v_device is not null then
      select person_key into v_linked
        from public.visit_events
        where visit_date = v_today and visitor_type = 'account' and device_key = v_device
        limit 1;
    end if;
    if v_linked is null then
      v_person := 'dev:' || p_key;
      insert into public.visit_events (visit_date, person_key, visitor_type, device_key, user_id)
      values (v_today, v_person, 'device', v_device, null)
      on conflict (visit_date, person_key) do nothing;
    end if;
  end if;

  select count(*)::int into v_unique from public.visit_events where visit_date = v_today;
  select count(*)::int into v_total from public.visit_hits where visit_date = v_today;
  return jsonb_build_object('unique', v_unique, 'total', v_total);
end;
$$;

-- 只读：今日 { unique, total }，不上报（给轮询刷新用）
create or replace function public.today_visit_stats()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'unique', (select count(*)::int from public.visit_events where visit_date = ((now() at time zone 'Asia/Shanghai'))::date),
    'total', (select count(*)::int from public.visit_hits where visit_date = ((now() at time zone 'Asia/Shanghai'))::date)
  );
$$;

grant execute on function public.record_visit(text, text, text) to anon, authenticated;
grant execute on function public.today_visit_stats() to anon, authenticated;
