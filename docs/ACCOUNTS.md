# Accounts (Supabase)

Haus Marks can ask people to sign in before they link their Home Assistant. The account keeps
the Home Assistant connection (server address, away-from-home address and, if the owner allows
it, the access token), so a new phone or wall tablet connects as soon as its owner signs in.

Accounts are **off until the build has Supabase keys**. Without them the app works exactly as
before (first-run setup asks for the server and token, no sign-in).

## How it works

- `src/account/supabase.ts` creates the Supabase client from `EXPO_PUBLIC_SUPABASE_URL` and
  `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (the older `EXPO_PUBLIC_SUPABASE_ANON_KEY` name works too).
  The session is kept in AsyncStorage on Android and refreshed while the app is in front.
- `src/account/AccountProvider.tsx` holds the session and syncs the `ha_homes` row:
  after sign-in it applies the account's home to the device; when the device connects to Home
  Assistant (first-run setup or Settings → Home Assistant) it saves the connection to the account.
- First screens (`gate()` in `src/account/logic.ts`): **Sign in** → **Link your Home Assistant** →
  the app. The demo house never needs an account.
- Settings → **Account**: who's signed in, sync status, *Keep the access token in my account*,
  change password, sign out (asks first; the device disconnects, the address stays filled in).
- Forgot password: **Email me a code** signs in with a one-time code, then set a new password in
  Settings → Account. No deep links needed.

## Setting up the Supabase project

1. Create a project at supabase.com.
2. **SQL Editor** → run `supabase/migrations/20261220000000_ha_homes.sql` (or `supabase db push`).
   It creates `ha_homes` with row-level security so each user can only read and write their own row.
3. **Authentication → Sign In / Providers → Email**: keep Email on. *Confirm email* can stay on;
   the app tells new users to open the link and then sign in.
4. **Authentication → Emails → Magic Link** template: add `{{ .Token }}` so the
   "Email me a code" email contains the code, e.g. `<p>Your Haus Marks code: {{ .Token }}</p>`.
5. **Project Settings → API keys**: copy the Project URL and the *publishable* (anon) key.
   Never use the secret / `service_role` key in the app.

## Putting the keys in a build

- Local dev and web: copy `.env.example` to `.env.local` and fill both values (`.env.local` is
  git-ignored).
- EAS builds don't upload git-ignored files, so add them as EAS environment variables
  (plaintext visibility is fine, they're public values):

  ```bash
  npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_URL --value https://xxxx.supabase.co --environment preview --environment production --visibility plaintext
  npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value sb_publishable_xxx --environment preview --environment production --visibility plaintext
  ```

## Security notes

- With *Keep the access token in my account* on, the Home Assistant long-lived token is stored in
  the `ha_homes` row, readable only by its owner through row-level security (and by anyone with
  the project's secret key). Turn it off to keep the token on each device only.
- Signing out clears the token from the device; a different account signing in on the same device
  never inherits the previous owner's connection.
