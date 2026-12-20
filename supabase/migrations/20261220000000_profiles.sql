-- Haus Marks profiles: each Home Assistant user's settings and dashboards
-- (src/account/ProfileSync.tsx). Run once in the Supabase SQL Editor, or `supabase db push`.
-- settings = { shared: {...}, phone: {...}, hub: {...} } (see src/account/profile.ts)
-- Profiles are opened by the ha-profile Edge Function's logins (supabase/functions/ha-profile).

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

create or replace function public.profiles_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.profiles_touch();
