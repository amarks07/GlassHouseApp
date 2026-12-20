# Signing in and the shared home

**One sign-in:** the Home Assistant account is the Haus Marks account. There is no separate
email or password, and no demo house outside test builds.

## Signing in (`src/ha/auth.ts`, `src/shell/Onboarding.tsx`)

1. Enter the Home Assistant address (bare hosts try port 8123, then 80). The app checks that
   something answers like Home Assistant (`/api/` → 401).
2. **Sign in with Home Assistant** opens Home Assistant's own login page (OAuth / IndieAuth, with
   PKCE when the server offers it), the same way Home Assistant's own apps sign in. 2FA and every
   login provider work, because Home Assistant handles the login.
3. The screen shows who signed in (`auth/current_user`: name and Owner / Administrator / User) and
   warns when that user isn't an administrator (saving schedules and automations needs one).

The access token lasts 30 minutes and renews itself with the refresh token, which lasts until it's
revoked. So a signed-in device never needs a new token. **Sign out** (Settings → Home Assistant)
revokes it. The person can also remove it in Home Assistant under their profile → Security →
Refresh tokens. If it's revoked, the app shows **Sign in to Home Assistant again**.

**Advanced: use a long-lived access token** is still on the sign-in screen. Settings → Home
Assistant shows when that token expires and turns red 14 days ahead. If Home Assistant refuses it
(expired or deleted), a full screen explains how to make a new token and takes it in place.

### The redirect (one-time setup, already in the repo)

Home Assistant only sends the user back to an address that the app's `client_id` page lists.

- **Android** uses `hausmarks://auth-callback`. That address is listed by
  [`docs/oauth/client.html`](oauth/client.html). By default the app uses the page's
  raw.githubusercontent.com address. Home Assistant fetches that page once when someone signs in,
  so the Home Assistant server needs internet access.
- **GitHub Pages:** to show a nicer name on the login page, turn on GitHub Pages for `/docs` and
  set `EXPO_PUBLIC_HA_CLIENT_ID=https://amarks07.github.io/GlassHouseApp/oauth/client.html` in
  the EAS environment.
- **Web build** uses its own address (`/auth-callback`), which needs no listing. Browsers also need
  Home Assistant to allow the web app's origin (`http: cors_allowed_origins`) for the token
  request.

## The home's saved settings (Supabase, optional)

Without Supabase keys, everything works and settings stay on each device. With keys, **the whole
app is shared by everyone in the home**: everyone signs in with their own Home Assistant account,
sees the same dashboards, schedules and settings, and keeps only their own look and Home
dashboard.

- **One saved home per Home Assistant.** The first administrator to sign in makes a random
  **id + key** and stores it in a Home Assistant text helper, *Haus Marks home*
  (`input_text.haus_marks_home`, shown as a password). Every Home Assistant user can read it, so
  every device in the home opens the same saved home. Until an administrator has signed in once,
  other users see "An administrator … needs to sign in to Haus Marks once" and their settings stay
  on their device. Anyone with a Home Assistant account in the home can open (and change) the
  saved home; that's the point. Deleting the helper and signing in again starts a new one.
- The `ha-profile` Edge Function (`supabase/functions/ha-profile`) makes sure a Supabase user
  `<id>@ha-users.invalid` exists with that key as its password. The app then signs in with it.
  Nobody types anything, and no email is ever sent.
- `src/account/ProfileSync.tsx` + `profile.ts` keep the `profiles` row (one per home) up to date:
  - **Shared** settings (schedules, alerts, apps, calendars, thermostats…) are the same on every
    device.
  - **Each person's own** (`settings.people`, by Home Assistant user id, `src/people/household.ts`):
    theme, background, blur, dim, glass, reduce transparency, haptics, press-and-hold and swipe
    settings, and their Home dashboard. Changing these in Settings changes them for the person
    using the device; everyone else keeps theirs.
  - **Per device kind** settings (screensaver, fullscreen, columns, chimes…) are kept once for
    phones and once for wall hubs.
  - **This device only**: the Home Assistant sign-in itself, whether it's the home hub, the push
    and location helpers, the garage geofence, and photos stored on the device. Which dashboard
    is open is per device too.
- Saved 1.5 s after a change, merged with whatever another device saved meanwhile (setting by
  setting, person by person, dashboard by dashboard), so two people changing their own look never
  undo each other. Read at sign-in and whenever the app comes back to the front. Signing out saves
  once more, then resets the device.

### The home hub

Settings → People & home hub → **This device is the home hub** (on by default on tablets, off on
phones). The hub shows a person switcher at the top right of Home (picture or initials, name,
and a menu of everyone in the home: Home Assistant people with a user, and anyone who has signed
in). Picking someone, or face recognition seeing them walk up, shows their look and Home
dashboard until the screen sleeps; then the hub goes back to the person signed in on it. Looks
made before accounts ("Themes by person") move to the account with the same name, and any left
over can be linked by hand.

### Setting up the Supabase project

1. Create a project at supabase.com.
2. **SQL Editor:** run `supabase/migrations/20261220000000_profiles.sql` (or `supabase db push`).
   It creates `profiles` with row-level security, so each home can only read and write its own row.
3. Deploy the function: `supabase functions deploy ha-profile`. It uses the `SUPABASE_URL` and
   `SUPABASE_SERVICE_ROLE_KEY` that Supabase gives every function.
4. **Authentication → Sign In / Providers:** you can turn off *Allow new users to sign up*. The
   function makes profiles with the admin API, so nobody needs to sign up.
5. **Project Settings → API keys:** copy the Project URL and the *publishable* (anon) key. Never
   put the secret / `service_role` key in the app.

### Putting the keys in a build

- Local dev and web: copy `.env.example` to `.env.local` and fill both values (`.env.local` is
  git-ignored).
- EAS builds don't upload git-ignored files, so add the keys as EAS environment variables
  (plaintext is fine, they're public values):

  ```bash
  npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_URL --value https://xxxx.supabase.co --environment preview --environment production --visibility plaintext
  npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value sb_publishable_xxx --environment preview --environment production --visibility plaintext
  ```

## Test builds

The demo house (`src/ha/demo.ts`) is a test fixture. It's only offered when
`EXPO_PUBLIC_DEMO_HOUSE=1` (set by CI's e2e build) and under Jest. App tests replace Supabase with
`tests/utils/fakeSupabase.ts` and Home Assistant with `tests/utils/fakeHa.ts`, which also answers
the sign-in endpoints.
