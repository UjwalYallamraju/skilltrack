-- SkillTrack 006: leave days and holidays, Medium+ daily targets, problem topics,
-- sync status, and a leaderboard switch. Safe to re-run. Deletes no data.

-- ---------- Leave days (per trainer) and holidays (everyone) ----------
create table if not exists public.leave_days (
  user_id    text not null references public.profiles (id) on delete cascade on update cascade,
  day        date not null,
  note       text check (char_length(note) <= 120),
  created_by text default public.current_uid(),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.leave_days enable row level security;
drop policy if exists leave_read on public.leave_days;
drop policy if exists leave_insert on public.leave_days;
drop policy if exists leave_delete on public.leave_days;
create policy leave_read   on public.leave_days for select to authenticated using (public.can_see(user_id));
create policy leave_insert on public.leave_days for insert to authenticated
  with check (user_id = public.current_uid() or public.can_review(user_id));
create policy leave_delete on public.leave_days for delete to authenticated
  using (user_id = public.current_uid() or public.can_review(user_id));
grant select, insert, delete on public.leave_days to authenticated;

create table if not exists public.holidays (
  day        date primary key,
  name       text not null default 'Holiday' check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);
alter table public.holidays enable row level security;
drop policy if exists holidays_read on public.holidays;
drop policy if exists holidays_admin on public.holidays;
create policy holidays_read  on public.holidays for select to authenticated using (true);
create policy holidays_admin on public.holidays for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.holidays to authenticated;

-- ---------- Medium+ part of the daily target ----------
alter table public.profiles add column if not exists min_medium int not null default 0;
alter table public.profiles drop constraint if exists profiles_min_medium_check;
alter table public.profiles add constraint profiles_min_medium_check check (min_medium between 0 and 10);

create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.current_uid() is null or public.is_admin() then
    return new;                                  -- admin / server: anything
  end if;
  if new.id = public.current_uid() then          -- myself: not role/targets/email
    new.role := old.role;
    new.daily_target := old.daily_target;
    new.min_medium := old.min_medium;
    new.email := old.email;
  else                                           -- a lead editing a member: targets only
    new.full_name := old.full_name;
    new.email := old.email;
    new.role := old.role;
    new.leetcode_username := old.leetcode_username;
  end if;
  if coalesce(current_setting('skilltrack.relink', true), '') <> 'on' then
    new.id := old.id;                            -- ids only change via ensure_profile()
  end if;
  return new;
end;
$$;

-- ---------- Topics and sync status ----------
alter table public.leetcode_solves add column if not exists tags text[];
alter table public.leetcode_stats add column if not exists last_attempt_at timestamptz;
alter table public.leetcode_stats add column if not exists sync_error text;
alter table public.leetcode_stats alter column synced_at drop not null;  -- a failed first sync has no success time

-- ---------- Leaderboard switch ----------
alter table public.app_settings add column if not exists show_leaderboard boolean not null default true;

-- ---------- Weekday streak: skips weekends, holidays and leave; needs the Medium+ part ----------
create or replace function public.leetcode_streak(p_user text)
returns int language plpgsql stable security definer set search_path = public as $$
declare
  d       date := public.local_today();
  target  int;
  mm      int;
  solved  int;
  harder  int;
  streak  int := 0;
  first   boolean := true;
  steps   int := 0;
begin
  select daily_target, min_medium into target, mm from public.profiles where id = p_user;
  if target is null or target = 0 then return 0; end if;
  loop
    steps := steps + 1;
    exit when steps > 4000;
    if extract(isodow from d) < 6
       and not exists (select 1 from public.holidays h where h.day = d)
       and not exists (select 1 from public.leave_days l where l.user_id = p_user and l.day = d) then
      select count(*), count(*) filter (where difficulty in ('Medium', 'Hard'))
        into solved, harder
        from public.leetcode_solves where user_id = p_user and solved_on = d;
      if solved >= target and harder >= least(mm, target) then
        streak := streak + 1;
      elsif not first then
        exit;
      end if;
      first := false;
    end if;
    d := d - 1;
  end loop;
  return streak;
end;
$$;

-- Same columns as before, plus sync status at the end
create or replace view public.leetcode_summary with (security_invoker = true) as
select p.id as user_id,
       p.full_name,
       p.leetcode_username,
       p.daily_target,
       (select count(*) from public.leetcode_solves s
          where s.user_id = p.id and s.solved_on = public.local_today())::int as today,
       (select count(*) from public.leetcode_solves s
          where s.user_id = p.id
            and s.solved_on > public.local_today() - 7)::int as last_7_days,
       public.leetcode_streak(p.id) as streak,
       coalesce(st.easy, 0) as easy,
       coalesce(st.medium, 0) as medium,
       coalesce(st.hard, 0) as hard,
       coalesce(st.easy + st.medium + st.hard, 0) as total,
       st.synced_at,
       st.last_attempt_at,
       st.sync_error
from public.profiles p
left join public.leetcode_stats st on st.user_id = p.id;
grant select on public.leetcode_summary to authenticated;
