-- Haus Marks accounts: each user's settings and dashboards (src/account/ProfileSync.tsx).
-- settings = { shared: {...}, phone: {...}, hub: {...} } (see src/account/profile.ts)

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  settings jsonb,
  dashboards jsonb,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Owners read their profile" on public.profiles;
create policy "Owners read their profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Owners add their profile" on public.profiles;
create policy "Owners add their profile" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Owners update their profile" on public.profiles;
create policy "Owners update their profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "Owners delete their profile" on public.profiles;
create policy "Owners delete their profile" on public.profiles
  for delete to authenticated using ((select auth.uid()) = user_id);

-- reuses the touch function from the ha_homes migration
drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.ha_homes_touch();
