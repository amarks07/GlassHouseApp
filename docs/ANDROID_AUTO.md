# Android Auto

Haus Marks has its own car screen: garage doors and gates, the alarm (or security mode) and locks.

- Google draws the screen from its own templates, so it's a plain list rather than the glass look.
- Closing, locking and turning the alarm on take one tap. Opening, unlocking and turning the alarm off ask first.
- A list can be limited to six rows while driving. With more devices than that, locks (then doors) move into their own list.
- The car uses your **Away from home** address first (Settings → Home Assistant), then the home one. Without an address that works away from home, it only works in the driveway.
- It works with the phone locked, using the sign-in saved on the phone.

Android Auto only shows this kind of app in a real car when it was installed from Google Play. The APK from GitHub has the same code, but the car won't list it.

## Private release on Google Play

The internal testing track is invite only: up to 100 people by email, not searchable, no Google review.

### Once

1. **Build the first bundle.** GitHub → Actions → **Release to Google Play (private)** → Run workflow. Download `google-play-bundle` from the finished run and unzip it.
2. **Create the app** in [Play Console](https://play.google.com/console): **Create app**, name *Haus Marks*, type *App*, *Free*.
3. **Keep the same signing key** (recommended). By default Google makes a new key, and phones with the GitHub version would have to uninstall it before installing from Play. To avoid that, before the first release open the Play app signing page, choose **Change key**, and provide a copy of the existing key, following the steps there. To get the key, run `npx eas-cli@latest credentials -p android`, choose the *play* profile, then *credentials.json* → *Download credentials from EAS*. Never commit those files.
4. **Release it**: Testing → **Internal testing** → Create new release → upload the `.aab` → roll out. Play Console may ask you to fill in declarations first, such as why the app uses background location (telling Home Assistant when you come and go).
5. **Invite people**: Internal testing → Testers → add an email list, then send them the join link.

### Every update

Run **Release Android app** for a new version number, then **Release to Google Play (private)**. To skip the manual upload, add a Google service account key as the `PLAY_SERVICE_ACCOUNT_JSON` repository secret ([how to make one](https://github.com/expo/fyi/blob/main/creating-google-service-account.md)).

Copies installed from Play don't check GitHub for updates; Play updates them. Wall tablets can stay on the GitHub APK.

## Trying it without a car

Install the APK on a phone, turn on Android Auto's developer mode, and run Google's [Desktop Head Unit](https://developer.android.com/training/cars/testing/dhu).

## Code

- `src/car/model.ts`: which rows show and what a tap does (pure, tested)
- `src/car/link.ts`: the car's own Home Assistant connection (no React screens are mounted in the car)
- `src/car/register.android.ts`: turns rows into Android Auto templates
- `plugins/withAndroidAuto.js`: declares the smart home ("iot") car category
- `scripts/car-icons.mjs`: redraws `assets/images/car/`
