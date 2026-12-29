# Signing in and people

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

## Where settings are kept

Settings and dashboards stay on each device; they don't copy from one device to another.
Everyone who uses a device shares its dashboards and settings. **Each person's own** settings
(`settings.people`, by Home Assistant user id, `src/people/household.ts`) are their theme,
background, blur, dim, glass, reduce transparency, haptics, press-and-hold and swipe settings,
and their Home dashboard. Changing these in Settings changes them for the person using the device;
everyone else keeps theirs.

Things that have to run with the app closed (schedules, the garage automation, camera rules) are
saved as automations in Home Assistant, so every device shows the same ones.

Signing out keeps the device's settings and dashboards for the next sign-in.

### The home hub

Settings → People & home hub → **This device is the home hub** (on by default on tablets, off on
phones). The hub shows a person switcher at the top right of Home (picture or initials, name,
and a menu of everyone in the home: Home Assistant people with a user, and anyone who has signed
in). Picking someone, or face recognition seeing them walk up, shows their look and Home
dashboard until the screen sleeps; then the hub goes back to the person signed in on it. Looks
made before accounts ("Themes by person") move to the account with the same name, and any left
over can be linked by hand.

## Test builds

The demo house (`src/ha/demo.ts`) is a test fixture. It's only offered when
`EXPO_PUBLIC_DEMO_HOUSE=1` (set by CI's e2e build) and under Jest. App tests replace Home Assistant with
`tests/utils/fakeHa.ts`, which also answers the sign-in endpoints.
