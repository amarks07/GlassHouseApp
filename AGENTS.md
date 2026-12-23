This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Project: Haus Marks

Home Assistant dashboard app (Android phone + tablet, also runs on web). See README for features.

- **Breakpoints** (`src/layout/useLayoutMetrics.ts`): phone = shortest side < 600dp (so it stays a phone when rotated; 2 columns fixed, tab bar, bottom sheets, portrait-locked except camera view); tablet < 1000dp wide; wall ≥ 1000dp (side rail, centered popups). Tablets/wall use the global 2–16 column setting. Stored layouts record the column count they were made at (`layoutCols`) and are rescaled with `scaleLayout()`; widgets receive their footprint normalized to 8-column units.
- **Layouts** (`src/state/dashboards.tsx`): the wall layout is the source of truth; phone/tablet layouts are derived via `reflow()` until the user edits them, then stored per breakpoint.
- **Grid math** lives in `src/layout/engine.ts` (pure, no React) and is covered by `tests/engine.test.mjs` — keep it that way.
- **Glass**: Android `BlurView` only blurs content inside a `BlurTargetView`. The background is the single blur target (root `_layout.tsx`); all glass is rendered outside it via `<Glass>` which reads the target ref from `BlurTargetContext`. Don't render popups in a native `Modal` — they'd lose the blur. Use `SheetHost` (`useSheets().open(...)`).
- **Gestures** use react-native-gesture-handler v3 hooks (`usePanGesture`, `useTapGesture`, `GestureDetector`) with `runOnJS: true`. Don't reorder views while a gesture is active (it cancels the gesture) — the grid renders tiles in a stable order.
- **React Compiler is on**: no `useRef(...).current` reads during render (use `useState(() => new Animated.Value())`), no synchronous `setState` in effects, no `Date.now()` in render.
- **Entities**: subscribe with `useEntity` / `useEntities` (fine-grained); `useAllEntities` only for lists/pickers. Service calls go through `useHass().callService`, which also drives the demo house in `src/ha/demo.ts`.
- `expo install` needs network access to api.expo.dev; when that's blocked use `EXPO_OFFLINE=1 npx expo install <pkg>`.

- **External apps** (`src/apps/`): manifest validation and permission checks are pure (`manifest.ts`, tested). The host bridge (`bridge.ts`) must check every request against the app's permissions; never pass the HA token or URL to an app. Apps run in `AppFrame` (WebView on native, sandboxed iframe on web, origin-checked). The SDK (`public/glasshouse-sdk.js`) and docs (`docs/EXTERNAL_APPS.md`) define the protocol; keep all three in sync.
- **Accessibility is a requirement**: every control ≥ 44dp, a role and label on icon-only buttons, `accessibilityState` for toggles/selection, headings via `T v="hero|title"`, WCAG AA contrast in light and dark, and animations through `Enter` (respects reduce motion).
- **Sign-in & profiles**: the Home Assistant login is the only login (`src/ha/auth.ts`: OAuth with refresh tokens stored as `settings.haAuth`; long-lived tokens are the Advanced fallback). Use `accessTokenFor(settings)` for REST outside React (background tasks) and `useHass().apiGet/apiSend` inside; never read `settings.haToken` directly. The home (`src/account/`): keys in the `input_text.haus_marks_home` helper (made by the first admin) → `ha-profile` Edge Function → one Supabase `profiles` row per home (RLS), shared by everyone. Each person's own look/touch settings and Home dashboard live in `settings.people[haUserId]` (`src/people/household.ts`, `PERSONAL_KEYS`); `useSettings().settings` already shows the active person's, `update()` routes them, and sync code uses `raw`/`updateRaw`. Off without `EXPO_PUBLIC_SUPABASE_*` keys (never commit them or the service_role key). A new setting is shared by the whole home unless you add it to `PERSONAL_KEYS`, `PER_KIND_KEYS` or `LOCAL_KEYS`. The demo house is a test fixture only (`EXPO_PUBLIC_DEMO_HOUSE=1` or Jest; `src/state/flags.ts`). App tests use `tests/utils/fakeSupabase.ts` and `fakeHa.ts`. Setup: `docs/ACCOUNTS.md`.
- **Android Auto** (`src/car/`): no React and no providers there, because the car starts the app with nothing mounted. Rows and actions are pure (`model.ts`, tested); at most 6 rows, and never put state in a row's title (cars count that as a new screen and stop the app after a few). Opening, unlocking and disarming ask first. Guide: `docs/ANDROID_AUTO.md`.
