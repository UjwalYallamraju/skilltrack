# SkillTrack – CodeTantra trainer upskilling tracker

Live site: https://skilltrack-ruby.vercel.app

## What's in here
| Path | What it is |
|---|---|
| `app/` | The website (React + Vite + Tailwind). Talks to Supabase directly. |
| `app/src/lib/supabase.js` | Supabase URL + publishable key, Clerk publishable key, allowed email domain |
| `supabase/schema.sql` | Database tables, security rules, sign-up domain check, views. Safe to re-run. |
| `supabase/functions/leetcode-sync/index.ts` | Edge Function that pulls public LeetCode stats + recent solved problems |
| `supabase/schedule.sql` | Runs the sync every 30 minutes (pg_cron) |
| `supabase/make-admin.sql` | Promote a user to admin |
| `supabase/migrations/002_groups.sql` | Groups: tables, group leads, and "see only your groups" rules |
| `supabase/migrations/003_clerk.sql` | Switch sign-in to Clerk: text user ids, `ensure_profile()`, rules on Clerk tokens |

## What the site does (LeetCode only)
- **Trainers** (leads and admins): everyone's count today, streak, last 7 days, total solved, last solved and sync problems.
  On top: a **Last week** summary (who hit every day, who missed days, who solved nothing, leave, not linked) and the **This week** leaderboard with milestones.
  **Sync everyone** pulls fresh numbers from LeetCode for the people on the page.
- **My LeetCode** (trainers and group leads): sync, log a problem, calendar, topics, leave and recent problems.
- **Trainer page**: numbers, calendar (leave and holidays shown dashed), daily target with a Medium+ part, topics practised and gaps, leave, recent problems.
- **Reports**: monthly report (CSV / PDF) and trends.
- **Settings**: members (daily target, Medium+, role), groups and group leads, holidays and the leaderboard switch (admins).

## Rules
- Daily targets count on **working days**: Monday–Friday, not holidays, not the trainer's leave days. Streaks skip those days too.
- A day is "on target" when the trainer solved their daily target and, if set, at least that many Medium or Hard problems.
- An admin's own LeetCode progress is private: only that admin sees it, on **My progress** (their own target, sync, calendar, topics, leave). The database enforces this (`can_see_progress()`, migration 009): other admins, group leads and teammates can't read, change or sync an admin's problems, totals, streak or leave. Admins never appear in Trainers, the Daily table, Reports or the leaderboard.
- Trainers and leads can add their own leave; leads can add leave for people in their groups.
- The LeetCode sync runs every 30 minutes (`supabase/schedule.sql`). LeetCode's public API only returns each person's last 20 accepted solutions, so a person who solves more than 20 between syncs can have some missed; **Sync** / **Sync everyone** or **Log problem** fill gaps.
- Topics come from LeetCode's tags on each problem; older problems get topics filled in a few at a time by the sync.
- Only the schedule or a signed-in user can trigger the sync. The schedule sends a secret stored in `private.settings` (not reachable through the website's API); the Sync buttons send the user's Clerk token, and the function checks it: anyone can sync themselves, group leads their members, admins everyone.
- The website loads data page by page (1,000 rows at a time), so Supabase's row limit never cuts history short.

## Database changes
Run the files in `supabase/migrations/` in order in the Supabase SQL Editor. `006_leetcode_plus.sql` adds leave, holidays, Medium+ targets, topics and sync status; `007_secure_sync.sql` adds the schedule's secret; `008` the website-errors table; `009` makes admins' own progress private. Nothing is deleted: the old goals, notes and follow-ups tables are still there, just unused by the site.

## Change the website
```bash
cd app
npm install
npm run dev      # local preview at http://localhost:5173
npm run build    # output in app/dist
```

## Deploy
Vercel builds this repo automatically on every push to `main`
(Root Directory `app`, Framework Vite, build `npm run build`, output `dist`).

## Sign-in (Clerk)
- Clerk app **SkillTrack** (development instance: up to 100 users, 100 emails/month). A production instance needs a custom domain; move to it if you get one.
- Sign-up: email + password, email verified by code, first and last name required.
- Access mode → Allowlist: `*@codetantra.in` (the database also refuses other domains).
- Sessions → Customize session token: `{"role": "authenticated", "email": "{{user.primary_email_address}}", "name": "{{user.full_name}}"}`
- Supabase → Authentication → Third-Party Auth → Clerk: `https://cuddly-glowworm-2300.clerk.accounts.dev`
- On first sign-in the app calls `ensure_profile()`, which creates the profile (or re-links a pre-Clerk profile with the same email).

## Supabase settings used
- Edge Functions → leetcode-sync → "Verify JWT with legacy secret": OFF

## Health (admins: Settings → Health)
- **LeetCode sync:** whether the 30-minute sync is working, who is failing and why, and a "Sync everyone now" button. Leads and admins also get a red warning on the Trainers page if nothing has synced for 2 hours or half the team is failing.
- **Website errors:** crashes and failed data loads people hit, with page, browser and details (table `client_errors`; trainers can add errors but only admins can read or clear them). At most 10 reports per page load. A crashed page shows a "Something went wrong" screen with Reload instead of a blank page.

## Performance notes
- Streaks are worked out day by day, stopping at the first missed working day. Measured with 100 trainers and 6 months of problems: about 15 ms for the whole team; about 0.6 s only if every trainer had a 2-year unbroken streak. A one-query rewrite gave identical results but was slower for normal teams, so it wasn't adopted. Revisit if the team grows past a few hundred people.

## Automatic checks and deploys (GitHub Actions)
- **Tests** (`.github/workflows/ci.yml`): every pull request and every push to main runs `npm test` (the calculation tests in `app/src/lib/insights.test.js`) and a production build. Merge only when it's green.
- **Supabase** (`.github/workflows/supabase.yml`): when files in `supabase/migrations/` or `supabase/functions/` change on main, it applies new database changes (`supabase db push`) and redeploys the sync function. It needs two repository secrets, added once under GitHub > Settings > Secrets and variables > Actions:
  - `SUPABASE_ACCESS_TOKEN`: create one at supabase.com/dashboard/account/tokens
  - `SUPABASE_DB_PASSWORD`: your database password (Supabase > Project Settings > Database; reset it there if you don't know it)
  Until both exist, the workflow only prints a reminder.
- New database changes go in a new file, `supabase/migrations/008_<what>.sql`, `009_…` and so on. Never edit a file that has already been applied. Migrations 002–007 are recorded as applied in `supabase_migrations.schema_migrations`.
- Run the tests locally with `cd app && npm install && npm test`.

