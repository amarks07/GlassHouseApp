# Haus Marks

A touch-first Home Assistant dashboard for Android phones, tablets and wall displays, with an Apple-style glass look. Set the dashboard grid to 2–16 columns in Settings; the selected count applies across phone, tablet, and wall displays.

Built with React Native + Expo (TypeScript).

| Wall / tablet landscape | Light controls (room or one bulb) | Edit mode (drag & resize) |
| --- | --- | --- |
| ![](docs/screenshots/wall-dashboard.jpg) | ![](docs/screenshots/light-controls.jpg) | ![](docs/screenshots/edit-drag.jpg) |

| Phone | Phone light sheet | Settings |
| --- | --- | --- |
| ![](docs/screenshots/phone-home.jpg) | ![](docs/screenshots/phone-light-sheet.jpg) | ![](docs/screenshots/settings.jpg) |

Design mockups: [Figma](https://www.figma.com/design/ZqFOnp08ueWhTBQcE58bcA)

## Features

- **One sign-in: your Home Assistant account.** Enter your Home Assistant address and sign in on Home Assistant's own login page (any login provider, 2FA included). The screen shows who signed in before you go on. Access renews itself, so there's no token to paste or replace (a long-lived token still works under Advanced, and Settings shows when it expires). If the sign-in or token stops working, a full screen asks you to sign in again or paste a new token. **Sign out** (Settings → Home Assistant) revokes the device's access and returns to the sign-in screen. With a Supabase project set up, each Home Assistant user's settings and dashboards follow them to every device (phones and wall hubs keep their own display settings). No separate account is needed. Setup: [docs/ACCOUNTS.md](docs/ACCOUNTS.md).
- **Connection states.** A full-screen page covers the app while it starts (**Starting Haus Marks**), while it reconnects after the connection drops (**Reconnecting…**, shown only if it lasts over 1.5 s) and when Home Assistant can't be reached (**Disconnected**, with the reason, **Try again**, and **Connection settings**). Each has its own icon and message. A ping every 30 s catches connections that die quietly (Wi-Fi drops, the device sleeps). If nothing is configured you get a **Set up connection** prompt. Settings always stays reachable.
- **Confirmations.** Deleting or resetting anything (dashboards, layouts, widgets, schedules, pop-ups, rooms, calendar events, apps, people, photos) asks first.
- **Loading spinners** on tiles, camera feeds and panel popups while they load, and on any light, lock, cover or scene while Home Assistant confirms a command.
- **Doors & gates from relays.** Settings → Doors & gates turns a garage opener, gate or door strike wired to a Z-Wave or Zigbee relay into one garage door. Pick how it's driven (one button that opens and closes, separate open and close relays with an optional stop, or a relay held on while open), the relay(s), and the contact or tilt sensor that says where it is (plus an optional fully-open sensor for Opening / Closing). It's saved to Home Assistant as a template cover helper (needs an administrator token), so it works in every widget, on the Security tab, in garage automation, Home Assistant automations and voice assistants. With one relay, Open only presses when the sensor says closed and Close only when it says open, so a press can't send the door the wrong way.
- **Close the garage when armed.** Security → When armed → "Close the garage when armed" saves a Home Assistant automation that closes the chosen garage doors and gates when the security mode switches to the modes you pick (Away and Night by default). Doors already closed are left alone.
- **Garage automation by GPS (phone app).** Settings → Garage automation opens your garage when you arrive home and closes it when you leave, even with the app closed. Choose which garage doors it controls (nothing happens until you pick at least one), use Home Assistant's home zone or your current spot as home, and choose the trigger distance. For safety, arriving only opens the door if the phone saw you leave and you were gone a minimum time (2–30 min), and it only opens a closed door or closes an open one. Recent arrivals and departures are listed with what happened. Needs location set to "Allow all the time".
- **Calendar tab.** A month view with a colored dot per person, an agenda for the selected day and the two weeks after it, and filter chips to show or hide each calendar. Add events (title, calendar, all-day or timed, start and end dates picked on a calendar, location, notes) and delete them; changes go to Google through Home Assistant. Multiple people's Google calendars sync through Home Assistant's Google Calendar integration: add it once per person, then name and color each calendar in Settings → Calendars.
- **Screensaver.** The interface fades away so only your background (shaded), the clock, weather and door status remain. Chips show every lock and garage/door/gate cover, with anything unlocked or open listed first in red.
- **One app for the whole home, a look for each person.** Everyone signs in with their own Home Assistant account; dashboards, schedules and settings are shared, and each person keeps their own theme, background, glass and Home dashboard. A tablet set up as the home hub (Settings → People & home hub) shows everyone in a person switcher at the top right of Home, and Home Assistant's face recognition (Frigate 0.16+, Double Take, CompreFace…) can switch to whoever walks up until the screen sleeps. See [docs/ACCOUNTS.md](docs/ACCOUNTS.md).
- **Wake on walk-up.** The screen leaves the screensaver as soon as someone walks up (tablet camera or an HA motion/presence sensor), plus an optional chime for anyone walking by.
- **Thermostat.** Heat / cool / auto / fan modes, fan auto/on/off, presets and heat-to/cool-to ranges on the tile and in a full thermostat popup; choose which controls the tile shows; schedules with a day timeline and a one-tap weekday plan (wake, away, home, sleep).
- **Alarm.** Tall icon buttons for Off / Home / Away / Night and arming schedules. Alarm and thermostat schedules are saved to Home Assistant as automations, so they run even if the tablet is off (needs an administrator token).
- **Rooms skip device settings.** Status LEDs, IR lights and other entities Home Assistant marks as config or diagnostic don't show up as room lights, and each room shows one feed per physical camera.
- **Camera recordings.** Opening a camera shows its recordings: full screen on phones with the list below (the expand button turns just the video sideways), a large popup on tablets and computers with the list on the right (landscape) or below (portrait). The list shows the camera you're viewing; tick **All cameras** to see every camera's recordings in one list, each with its camera's name. Recordings run down a timeline grouped by day (newest first; camera-storage days load as you scroll), with a **Saved** filter; tap a clip and it plays where the live view was; pinch to zoom (up to 5×) on live video and recordings, drag while zoomed, double-tap to zoom in or out; **Back to live** returns. Recordings come from your recordings folder (a NAS share added to Home Assistant's media, chosen in Settings → Recordings; each camera's sub-folder or files are matched by name, files that name no camera show only under All cameras, and the time comes from the file name) and from the cameras' own SD cards / NVR through the Reolink integration (watch only, Fast or HD). In the folder, the trash deletes a clip (after asking) and the star saves it: it moves into a `Saved` folder beside it that the clean-up skips. New recordings are saved into that folder by Home Assistant itself (Settings → Recordings → **Save new recordings**, on by default once a folder is chosen): one automation per camera (`glass_house_record_*`) runs `camera.record` when the camera detects a person, vehicle, animal, visitor or package (motion on cameras without those), into `<folder>/<Camera>/<yyyy>/<mm>/<dd>/<Camera>_<yyyymmddHHMMSS>.mp4`, and keeps adding clips while the detection lasts. Clips start at least 15 seconds before the detection (**Start 15 seconds before**, on by default): the app turns on Home Assistant's *Preload camera stream* for each recorded camera and opens it, so Home Assistant already holds those seconds. Battery cameras are left out because an open stream would drain them. By default it only records while the camera's Reolink *Record* switch is on, so it follows the Security tab. The folder must be under Home Assistant's media (network storage added as *Media*). Keeping a clip uses one small script, shown in Settings → Recordings with its `configuration.yaml` lines (`shell_command.glass_house_recording`, plus `delete_old_reolink_recordings` pointed at the same script so the nightly clean-up skips saved clips).
- **Camera controls (spotlight, siren, listen, talk).** Buttons along the bottom of a camera's live view, shown per camera from what Home Assistant offers for it — the entities on the camera's device and the camera's own capabilities — not from a list of models, so any Reolink camera (wired, battery through a Home Hub or NVR, doorbell, floodlight camera) gets what it actually has. **Spotlight** toggles the camera's floodlight light. **Siren** sounds the camera's siren (after asking) and **Stop siren** stops it. **Listen** plays the camera's microphone. **Talk** opens a two-way WebRTC session through Home Assistant (your microphone to the camera's speaker, the camera back to you; **Talking/Muted** mutes you, **End** hangs up); it shows when Home Assistant reports two-way audio for the camera. A camera with a speaker that Home Assistant isn't offering talk for yet gets a Talk button that explains the setup (Labs → *Two-way audio*, Reolink Protocol RTSP; plus https in a browser). If Home Assistant has a stream for a camera but keeps it turned off, **Turn on live view** turns it on. Cameras Home Assistant only gets snapshots from (battery cameras connected straight to Home Assistant) say so: their video and sound reach the Reolink app through Reolink's own connection, which Home Assistant doesn't have, so there's nothing to listen to or talk through here.
- **Detection alerts (Security tab).** Push notifications when a Reolink camera detects a person, vehicle, animal, doorbell press, package or motion, sent by Home Assistant so they arrive with Haus Marks closed. They go to **Haus Marks itself** — no Home Assistant app needed: turn on **This device** on each phone or tablet, which keeps that device's Expo push token in a Home Assistant text helper (`input_text.haus_marks_push_<device>`); the automations send to every such device through a `rest_command` (`haus_marks_push`, a one-time `configuration.yaml` addition the card shows) that posts to Expo's push service. Phones with the Home Assistant app (`notify.mobile_app_*`) can be picked too and get a snapshot. Tapping an alert opens that camera's live view in Haus Marks. Choose which detections and cameras alert, whether only while the cameras are on (armed, and nobody home with phone locations on), and a per-camera quiet time. Saved as one automation per camera (`glass_house_detect_*`); **Send a test** checks delivery.
- **Push setup for builds.** Android push goes through Firebase Cloud Messaging: put the Firebase project's `google-services.json` in the project root (picked up by `app.config.js`) and upload the FCM V1 service-account key to EAS (`eas credentials` → Android → Google Service Account Key for FCM V1). The build also needs its EAS project id (`eas init`).
- **Phone locations without another app.** On each phone, Security → **Report this phone's location** makes a home / away entity in Home Assistant (`input_select.glass_house_phone_<name>`, shown as "Adam's phone") and keeps it up to date from an OS geofence around your Home zone, even with Haus Marks closed (needs location "Allow all the time"). Leaving, the phone is on mobile data, so it needs an address that works from anywhere: the server address itself when it is a public https name, otherwise the **away-from-home address** (Settings → Home Assistant, https only, e.g. DuckDNS; only shown when needed). Arriving, it tries home first. A report that can't get through is retried when the app opens. These phones count as people for the Security tab's phone locations.
- **Night schedule (Security tab).** Bedtime and wake-up times, the nights it runs and what to switch to in the morning (Home or Off). Saved as two Home Assistant automations: bedtime arms Night unless the house is set to Away, and wake-up only switches back if it's still Night (a wake-up after midnight runs the next morning). Kept off the regular schedule list.
- **Lock doors when armed (Security tab).** Optionally lock chosen doors whenever the security mode is armed into one of your "on" modes (saved as `glass_house_lock_on_arm`). Homes with cameras or locks but no alarm panel get the Haus Marks security mode added automatically, so recording schedules work either way.
- **Cameras & presence (Security tab).** Reolink recording and push notifications follow the security mode: on in the modes you pick (default Away and Night), off when it's Off. Cameras keep streaming, so live view still works. With **Use phone locations** on (the Home Assistant app on your phones, via `person.*`), recording and push stay off while anyone is home. The first person home can turn the mode off (or arm Home), and once everyone has been gone for a few minutes it arms Away. Away schedules are skipped while someone is home; other schedules always run. All of it is saved to Home Assistant as automations (`glass_house_camera_alerts`, `glass_house_presence`). It uses the Reolink integration's per-camera *Record* and *Push notifications* switches, found through the entity registry, and you can choose per camera. Homes without an alarm panel can add a **Haus Marks security** mode helper (`input_select.glass_house_security`) from the tab.
- **Organize rooms in the app.** Rooms tab → pencil: add, rename and delete rooms and move devices between them (Home Assistant areas; needs an administrator token).
- **Wake-up screen.** Choose which tab opens when the screen wakes.
- **Motion.** Page content animates in and out when switching tabs and dashboards; calendar events animate out/in when filters change.
- **Widget group, Widget list and Light sliders.** The add menu leads with three combined types (Scenes and the old Light list are folded in; existing tiles keep working). Tap any empty outlined spot in edit mode to add a widget there. Widget list: a vertical list of locks, garage doors, switches and scenes, each row with its name, state and action (like the Security tab's locks; only things that need a look are highlighted). Light sliders: the Rooms tab's side-by-side vertical sliders on a tile.
- **Aerial screensaver.** Settings → Display & app → Screensaver style → Aerial: Apple TV–style flyover videos with a slow cross-fade, the place name and your clock. Apple has no official API; Haus Marks reads the public catalog Apple hosts for Apple TV / macOS (sylvan.apple.com, the same source the open-source Aerial apps use), re-checks it weekly or monthly so new videos appear on their own, and can cache watched videos on the tablet. A self-hosted copy of the catalog can be used instead. Web browsers can't read Apple's catalog (CORS), so it's an Android-app feature unless you host a copy.
- **Photo slideshow screensaver.** Settings → Display & app → Screensaver style → Photos. Use pictures added on the device (resized and stored locally), a Home Assistant media folder (connect a NAS in HA under Settings → System → Storage → Add network storage → Media), or a direct WebDAV / web-folder link to the NAS with optional username and password. Cross-fades with a slow zoom (off with reduce motion), shuffle, interval, fill or whole-photo, and an optional clock + door-status bar.
- **Pop-ups & chimes.** Show a camera when the doorbell rings, or a message when the washer finishes (any entity, any state change), with optional chime and auto-close. On a hub tablet, a welcome chime plays when someone walks up and there are unread Home Assistant notifications or today's events nobody has looked at; it notices people with the tablet's front camera (analyzed on the device, never saved) or a Home Assistant motion/presence sensor, with quiet hours and a cooldown.
- **Apps tab and Home Assistant panels as tabs.** Pin anything from your Home Assistant sidebar (dashboards, Energy, Map, History, Frigate, Node-RED, other add-ons) as a tab in the tablet/desktop side rail; it opens full page, signed in, with Home Assistant's own sidebar hidden. Everything is also in the Apps tab.
- **Haus Marks apps.** Install your own web apps from a `glasshouse-app.json` link (Home Assistant's `/local/` folder is the easiest host). They run as tabs, popups or dashboard widgets, follow the light/dark theme, and can only see and control the entities you approve at install. Settings → Apps has step-by-step instructions and a QR code that opens the illustrated install guide (`docs/apps-guide.html`, also served by the web build at `/apps-guide.html`). Developers: see [docs/EXTERNAL_APPS.md](docs/EXTERNAL_APPS.md) and the example in `public/examples/hello-glass/`.
- **Shopping list.** A Haus Marks app for the household's shared list (Home Assistant's `todo.shopping_list`), as a tab or a dashboard tile. HausMarks recipes can add ingredients to it. Setup: [docs/SHOPPING_LIST.md](docs/SHOPPING_LIST.md).
- **Notifications.** Home Assistant notifications appear behind a bell with an unread badge; dismiss them from the app.
- **Motion that means something.** Tiles rise in one after another when the app opens or wakes, and slide in individually from the side when you swipe between tabs or change dashboard. With the system's reduce-motion setting on, they simply fade in.
- **Light and dark mode.** Choose System, Light or Dark in Settings → Display & app (or on the setup screen).
- **Resizable tile grid.** 8 × ∞ on wall displays, 4 on tablets in portrait, 2 on phones. Tiles can be any size (2×4, 4×2, 3×2, …). Each screen size keeps its own arrangement; screen sizes you haven't customized follow the wall layout automatically.
- **Organize it for me.** In edit mode, one tap arranges every widget into a tidy grid. Related widgets are grouped and small tiles pair up to fill gaps, and the whole arrangement sits centered on the screen, horizontally and vertically. In the preview, tap a widget to mark it high priority (it gets bigger and moves up front), hold and drag to change the order, then Save.
- **Touch editing.** Press and hold on empty space (or tap the pencil) to edit. Press and hold a tile, then drag to move it (the others reflow; a quick swipe still scrolls), drag its corner to resize, tap − to remove, or tap the tile for its settings.
- **Every widget works the same way.** Tap does its action (on/off, lock/unlock, open/close, run) and press-and-hold opens its details, including on the switches and buttons inside a widget. Thermostats and cameras have no single action, so a tap opens their controls; weather and panel widgets open their widget settings on a hold. App widgets handle their own touches. A lock or door that is already moving ignores taps until it gets there.
- **Size-aware widgets:**
  - Light: on/off, brightness, presets
  - Light list: each light with its own toggle
  - Camera: live view and snapshots
  - Lock: tap to lock or unlock; the round lock on the right shows its state
  - Garage door / cover: tap to open or close; the door picture shows at every size
  - Climate: setpoint and mode
  - Weather + clock, with an hourly forecast for today and/or the week (Auto, Today, Week, Both or Off; bigger tiles show more)
  - Scenes
  - Button group: your own buttons in a Scenes-style tile. Each button toggles a device, runs a scene or script, calls any service (with optional JSON data), or opens a panel, with its own label, icon and color.
  - Panel / app: opens any Home Assistant panel, add-on or URL in a popup window
  - Generic entity

  Every widget changes its internal layout to fit its footprint.
- **Light controls for the whole room or one bulb.** The light popup has scope chips (All lights or one light) that decide what the brightness slider, color wheel, color temperature and presets affect. Every light also gets its own row with a toggle and brightness slider.
- **Backgrounds.** Eight gradient presets or your own photos, with blur and dim, plus four glass styles, a **Minimized glass** option (borderless frosted: no edge line, heavier frost, a soft shadow and no sheen, instead of the liquid edge) and a solid "reduce transparency" mode.
- **Display options for wall tablets.** Open fullscreen on launch (hides the Android status and navigation bars), keep the screen awake, a screensaver clock when idle, and an orientation lock.
- **Phone navigation.** A floating glass tab bar; swipe sideways on any page to move between tabs (dashboards change only from their chips; sideways scrollers like Light sliders scroll instead). Popups are bottom sheets you swipe down to close. Phones stay upright except while a camera is open, keep a clear band at the top for the status bar and camera cutout, and always use 2 columns. Tablets get a side rail and centered glass windows.
- **Apps & tabs.** One list in Settings → Apps & tabs for Haus Marks's pages, Home Assistant panels and installed apps: **On** makes a panel available (in the Apps tab), **Tab** puts it in the tab bar or side rail on this device, and press-and-hold drags it into order.
- **Cameras tab.** Every camera's live view at once (one per row on phones, two or three on bigger screens); "Edit order" rearranges them, and the full-screen viewer follows the same order.
- **Live camera tiles.** Camera tiles (Home, Cameras, Rooms) play live video without opening them. They use Reolink's lighter *Fluent* sub stream when Home Assistant has it, and the full-screen view switches to *Clear*. Snapshot-only entities ("Snapshots fluent/clear") play their camera's stream instead, and the Cameras tab shows one tile per physical camera (grouped by Home Assistant device). A snapshot shows until the first frame plays. Nothing streams on pages beside the current one, behind the screensaver or with the app in the background, and a stream that drops is fetched again with back-off. Turn it off in Settings → Display & app → **Live camera tiles** to go back to refreshing snapshots.
- **Grid columns that rescale.** Changing the column count (tablets and wall displays) scales the existing layout to fill the new width instead of leaving tiles on the old grid.
- **Sensible defaults per device.** Tablets and desktops start as a hub (fullscreen, keep awake, screensaver after 5 minutes); phones start with the status bar visible, normal sleep and no screensaver.
- **Demo mode** with a sample house, so you can try everything before connecting a server.

## Accessibility

Haus Marks aims for WCAG 2.2 AA in both light and dark mode:

- Screen-reader labels, roles and states on every control
- Touch targets of at least 44–48dp
- Headings for page titles
- Text that scales with the system font size
- Button colors checked for contrast
- Motion that follows the system's reduce-motion setting

`design/a11y-audit.py` runs axe-core against every screen of the web build at phone and wall sizes, plus a touch-target check. Run it after UI changes.

## Run it

```bash
npm install
npm run web          # quick look in a browser (demo mode)
npx expo start       # then press "a" for an Android device/emulator
```

The app uses native modules (blur, video, WebView, gesture handler), so on a real device use a **development build**. Do one of the following:

- With Android Studio installed: `npx expo run:android`
- In the cloud, no Android SDK needed: `npx eas-cli@latest build -p android --profile development`, then install the APK it links to.

### Install on your phone and tablet (no Play Store)

```bash
npx eas-cli@latest login
npm run build:apk     # EAS "preview" profile → a standalone APK
```

Open the link EAS prints on each device and install the APK (allow "install unknown apps" for your browser). The same APK works on both.

### Android Auto

Garage doors, the alarm and locks on your car's screen. Cars only show it when Haus Marks is installed from Google Play, which can stay private and invite only: see [docs/ANDROID_AUTO.md](docs/ANDROID_AUTO.md).

### Shipping an update

On GitHub: **Actions → Release Android app → Run workflow**, pick **patch**, **minor** or **major** (or type an exact version), and run it. It needs an `EXPO_TOKEN` repository secret (make one at https://expo.dev/settings/access-tokens).

The workflow runs typecheck, lint and tests, raises the version in `app.json` and `package.json`, commits it to `main` with a `vX.Y.Z` tag, builds the APK on EAS, waits for it and publishes it as a GitHub release with notes from the merged PRs. EAS raises the Android version code on every build, so the new APK installs over the old one and settings stay. The bump is pushed only after the build succeeds; to retry a release whose earlier run failed after tagging, type the current version. The first run links the Expo project (`eas init`) and commits its id to `app.json`. Locally, `node scripts/bump-version.mjs patch` does just the version bump.

Installed apps check the latest release on launch, every 6 hours and when they come back to the front. When there is a newer version, a glass banner offers **Update** (downloads the APK in the browser, then Android installs it) or **Later** (hidden until the next version). **Settings → About → Updates** always shows the status, the release notes and a **Check for updates** button. Apps installed before this feature need one manual install of the new APK.

The web build (`npm run build:web`) writes `dist/version.json` with a build id. A running web app polls it and offers **Reload** when a new build is deployed.

### Connect Home Assistant

1. In Home Assistant: your profile → **Security** → **Long-lived access tokens** → **Create token**.
2. In the app: **Settings → Home Assistant**. Enter your server address (e.g. `http://homeassistant.local:8123` or your Nabu Casa URL), paste the token, then tap **Connect**.

Rooms come from your Home Assistant areas. The default dashboard references demo entity IDs (`light.living_room`, `camera.front_door`, …); tap a tile in edit mode to point it at your own entities, or add new widgets.

Plain `http://` on your local network is allowed (cleartext traffic is enabled for Android).

## Project layout

```
src/
  app/            Expo Router screens: index (dashboard), rooms, cameras, security, settings
  grid/           DashboardGrid: absolute-positioned tiles, drag / resize / remove
  layout/         engine.ts (pure grid math, unit tested), breakpoints + metrics
  widgets/        one component per widget type + registry (sizes, domains)
  sheets/         popups: light controls, camera, HA panel (WebView), add widget, tile settings
  ha/             Home Assistant connection (home-assistant-js-websocket), entity store, demo house (test builds only)
  state/          persisted settings and dashboards (AsyncStorage)
  shell/          navigation shell (tab bar / side rail), fullscreen + keep-awake, screensaver
  components/     Glass surface, background, controls (slider, toggle, chips…), color wheel
tests/            node:test unit tests for the layout engine
```

How the glass works: Android's `BlurView` can only blur what's inside a `BlurTargetView`. The background lives in a single target at the root of the app, and every glass surface (tiles, nav, popups) renders outside it and blurs it. Popups render in the same view tree (not a native modal) so they can blur it too.

## Checks

```bash
npm run typecheck
npm run lint
npm test
```

## Roadmap

- Sign in with your Home Assistant account (OAuth) as an alternative to a token
- Android notifications with action buttons (e.g. "Close garage") via a push relay
- Home-screen widgets (Android Glance)
- Sync dashboards and settings through Home Assistant so every tablet matches
- Live video on large camera tiles (HLS / WebRTC)
