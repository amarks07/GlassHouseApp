-- Haus Marks accounts: each user's Home Assistant link (src/account).
-- Run once in the Supabase dashboard (SQL Editor) or with `supabase db push`.

create table if not exists public.ha_homes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  ha_url text not null,
  ha_remote_url text,
  -- null when the owner turned off "Keep the access token in my account"
  ha_token text,
  keep_token boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Only the signed-in owner can see or change their row. The app uses the publishable
-- (anon) key, so these policies are what keeps one user's token from another.
alter table public.ha_homes enable row level security;

drop policy if exists "Owners read their home" on public.ha_homes;
create policy "Owners read their home" on public.ha_homes
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Owners add their home" on public.ha_homes;
create policy "Owners add their home" on public.ha_homes
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Owners update their home" on public.ha_homes;
create policy "Owners update their home" on public.ha_homes
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "Owners delete their home" on public.ha_homes;
create policy "Owners delete their home" on public.ha_homes
  for delete to authenticated using ((select auth.uid()) = user_id);

create or replace function public.ha_homes_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists ha_homes_touch on public.ha_homes;
create trigger ha_homes_touch before update on public.ha_homes
  for each row execute function public.ha_homes_touch();
