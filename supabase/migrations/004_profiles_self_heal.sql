-- 004: let a signed-in user recreate their own missing profile row, and
-- restore profile rows for any existing accounts that lost theirs.
--
-- Why: profiles rows are created by the on_auth_user_created trigger only at
-- sign-up. If they're deleted (e.g. by hand in the Table Editor) while the
-- auth account in Authentication -> Users remains, the user can still sign
-- in but has no profile, so saving preferences silently does nothing. The app
-- (JobContext.loadUserData) now recreates a missing row on sign-in; this
-- policy allows that insert, and only for the user's own id.
--
-- Safe to run more than once.

drop policy if exists "Users can create their own profile" on public.profiles;
create policy "Users can create their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- Backfill: one profile per auth user that doesn't have one, built the same
-- way as the sign-up trigger (handle_new_user).
insert into public.profiles (id, name, email)
select
  u.id,
  coalesce(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)),
  u.email
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);
