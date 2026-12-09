-- Apply after announcements.sql (which provides is_strict_publisher).
begin;

create table if not exists public.exam_holidays (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) <= 60 and name ~ '[^[:space:]]'),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  greeting text not null check (char_length(greeting) <= 240 and greeting ~ '[^[:space:]]'),
  constraint exam_holidays_valid_period check (
    starts_at >= timestamptz '2000-01-01 00:00:00+08'
    and ends_at <= timestamptz '9999-12-31 23:59:00+08'
    and starts_at < ends_at
  )
);

create index if not exists exam_holidays_starts_at_idx on public.exam_holidays (starts_at);
create index if not exists exam_holidays_ends_at_idx on public.exam_holidays (ends_at);

alter table public.exam_holidays enable row level security;
revoke all on public.exam_holidays from anon, authenticated;
grant select, insert (name, starts_at, ends_at, greeting),
  update (name, starts_at, ends_at, greeting), delete on public.exam_holidays to authenticated;

drop policy if exists exam_holidays_publisher on public.exam_holidays;
create policy exam_holidays_publisher on public.exam_holidays
  for all to authenticated
  using (
    (select public.is_strict_publisher())
    and exists (select 1 from public.profiles where id = (select auth.uid()) and deleted_at is null)
  )
  with check (
    (select public.is_strict_publisher())
    and exists (select 1 from public.profiles where id = (select auth.uid()) and deleted_at is null)
  );

-- The public board can schedule its next refresh without exposing future greetings.
create or replace function public.current_exam_holidays()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'active', coalesce((
      select jsonb_agg(
        jsonb_build_object('name', name, 'starts_at', starts_at, 'ends_at', ends_at, 'greeting', greeting)
        order by starts_at, id
      )
      from public.exam_holidays
      where starts_at <= now() and now() < ends_at
    ), '[]'::jsonb),
    'next_start', (select min(starts_at) from public.exam_holidays where starts_at > now())
  );
$$;

revoke all on function public.current_exam_holidays() from public;
grant execute on function public.current_exam_holidays() to anon, authenticated;

commit;
