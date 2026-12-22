-- SkillTrack 009: an admin's own LeetCode progress is private.
-- Only that admin can see their solved problems, totals, streak and leave: not other admins,
-- not group leads, not teammates. Everyone else's visibility is unchanged. Deletes no data.

-- Can the signed-in user see this person's LeetCode progress?
create or replace function public.can_see_progress(p_user text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_user = public.current_uid()
      or (public.can_see(p_user)
          and not exists (select 1 from public.profiles where id = p_user and role = 'admin'));
$$;

-- ---------- solved problems ----------
drop policy if exists solves_read on public.leetcode_solves;
drop policy if exists solves_write on public.leetcode_solves;   -- was "for all", which also let any admin read every row
drop policy if exists solves_insert on public.leetcode_solves;
drop policy if exists solves_update on public.leetcode_solves;
drop policy if exists solves_delete on public.leetcode_solves;
create policy solves_read on public.leetcode_solves for select to authenticated
  using (public.can_see_progress(user_id));
create policy solves_insert on public.leetcode_solves for insert to authenticated
  with check (user_id = public.current_uid() or (public.is_admin() and public.can_see_progress(user_id)));
create policy solves_update on public.leetcode_solves for update to authenticated
  using (user_id = public.current_uid() or (public.is_admin() and public.can_see_progress(user_id)))
  with check (user_id = public.current_uid() or (public.is_admin() and public.can_see_progress(user_id)));
create policy solves_delete on public.leetcode_solves for delete to authenticated
  using (user_id = public.current_uid() or (public.is_admin() and public.can_see_progress(user_id)));

-- ---------- LeetCode totals ----------
drop policy if exists stats_read on public.leetcode_stats;
create policy stats_read on public.leetcode_stats for select to authenticated
  using (public.can_see_progress(user_id));

-- ---------- leave ----------
drop policy if exists leave_read on public.leave_days;
drop policy if exists leave_insert on public.leave_days;
drop policy if exists leave_delete on public.leave_days;
create policy leave_read on public.leave_days for select to authenticated
  using (public.can_see_progress(user_id));
create policy leave_insert on public.leave_days for insert to authenticated
  with check (user_id = public.current_uid() or (public.can_review(user_id) and public.can_see_progress(user_id)));
create policy leave_delete on public.leave_days for delete to authenticated
  using (user_id = public.current_uid() or (public.can_review(user_id) and public.can_see_progress(user_id)));

-- ---------- summary: only rows the viewer may see (the streak function bypasses row security) ----------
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
left join public.leetcode_stats st on st.user_id = p.id
where public.can_see_progress(p.id);
grant select on public.leetcode_summary to authenticated;
