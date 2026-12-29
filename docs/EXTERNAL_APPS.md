# Building apps for Haus Marks

Haus Marks can host two kinds of "apps" alongside its own tabs:

1. **Home Assistant panels and add-ons.** Anything in your Home Assistant sidebar (dashboards, Energy, Map, History, Frigate, Node-RED, Music Assistant…). Pin them in **Settings → Apps → Home Assistant panels**. On tablets and wall displays they become tabs in the side rail and open full page, already signed in, with Home Assistant's own sidebar hidden. On phones they're in the **Apps** tab. Nothing to build.
2. **Haus Marks apps.** Your own small web apps (a chore chart, a family message board, a grocery list, a kiosk for the guest room…) that can live as a **tab**, a **popup** or a **dashboard widget**, follow Haus Marks's light/dark theme, and read or control the Home Assistant entities you allow.

This guide covers the second kind.

---

## 1. What an app is

A Haus Marks app is a static website plus a manifest file:

```
my-app/
├── glasshouse-app.json   ← the manifest (required)
├── index.html            ← full-page view, used for "tab" and "popup"
├── widget.html           ← optional compact view for dashboard tiles
├── glasshouse-sdk.js     ← the SDK (copy it from this repo: public/glasshouse-sdk.js)
├── style.css
└── icon.png              ← optional, square, at least 192×192
```

There's no build step, framework or account required. Any HTML/CSS/JS works, and so does the output of a bundler (Vite, Next static export, …) as long as the manifest and SDK are reachable.

A complete working example is in [`public/examples/hello-glass/`](../public/examples/hello-glass). The web version of Haus Marks serves it, and **Settings → Apps → Install the example app** installs it in one tap.

[`public/apps/shopping-list/`](../public/apps/shopping-list) is a real one: the household shopping list, with its own [setup steps](SHOPPING_LIST.md).

## 2. Where to host it

The easiest place is **Home Assistant itself**. Anything in Home Assistant's `www` folder is served at `/local/`:

```
/config/www/glass-apps/my-app/glasshouse-app.json
        → http://homeassistant.local:8123/local/glass-apps/my-app/glasshouse-app.json
```

Copy your folder there with the File editor or Samba add-on, VS Code add-on, or `scp`. Then add the app in Haus Marks with that URL. No restart is needed. (Files in `/local/` are readable by anyone on your network, so don't put secrets in your app. Haus Marks gives it data at runtime instead.)

Any other web server works too, such as a NAS, a Raspberry Pi, or GitHub Pages. For the web version of Haus Marks the server must allow being framed. The Android app has no such restriction.

## 3. The manifest: `glasshouse-app.json`

```json
{
  "manifestVersion": 1,
  "id": "com.yourname.chores",
  "name": "Chores",
  "description": "Who's doing what this week.",
  "version": "1.2.0",
  "author": "Your Name",
  "icon": "icon.png",
  "color": "#34c759",
  "entry": "index.html",
  "widget": { "url": "widget.html", "sizes": [[2, 2], [4, 2]] },
  "modes": ["tab", "popup", "widget"],
  "permissions": {
    "entities": ["todo.chores", "sensor.chore_*", "person.*"],
    "services": ["todo.add_item", "todo.update_item"],
    "cameras": false
  }
}
```

| Field | Required | Notes |
| --- | --- | --- |
| `manifestVersion` | yes | Always `1`. |
| `id` | yes | Reverse-DNS, lowercase, unique: `com.yourname.chores`. Installing an app with the same id replaces (updates) it. |
| `name` | yes | Up to 40 characters. Shown on tabs, so shorter is better (aim for ≤ 12). |
| `version` | yes | Your own version string. |
| `entry` | yes | The full-page view. Relative URLs resolve against the manifest's URL. |
| `modes` | yes | Any of `"tab"`, `"popup"`, `"widget"`. |
| `widget` | if `widget` mode | `url` plus `sizes`: tile sizes as `[columns, rows]` on the standard 8-column grid, from 1 to 8. The first size is the default. |
| `permissions` | yes | See below. Use empty lists for a read-nothing app. |
| `description`, `author` | no | Shown when installing. |
| `icon` | no | An image URL (square PNG/SVG), or the name of a built-in Haus Marks icon such as `"sparkles"`, `"calendar"` or `"bulb"`. |
| `color` | no | `#rrggbb`, the icon tile's background. |

Haus Marks validates the manifest when you add it and lists every problem at once.

## 4. Permissions

When installing, people see exactly what an app is asking for, in plain language, and the app gets nothing else:

- **`entities`**: entity ids the app may read, and target with services. `*` works inside a part (`sensor.washer_*`, `light.*`) but `*` on its own is rejected.
- **`services`**: `domain.service` or `domain.*`. Every service call must name its `entity_id`, and each one must match `entities`. Calls targeting `area_id`, `device_id` or `entity_id: "all"` are refused. `homeassistant.*`, `hassio.*` and `shell_command.*` are never allowed.
- **`cameras`**: `true` lets the app open a camera full screen through Haus Marks.

The app never sees the Home Assistant token, URL or any entity outside its list.

## 5. The SDK

Include the SDK and wait for `ready()`:

```html
<script src="glasshouse-sdk.js"></script>
<script>
  GlassHouse.ready().then(async (ctx) => {
    // ctx = { appId, mode: 'tab' | 'popup' | 'widget', size: { w, h } (widgets), theme, demo, locale }

    const off = GlassHouse.subscribe(['sensor.washer_status'], (s) => {
      document.querySelector('#washer').textContent = s.state;
    });

    document.querySelector('#add').onclick = () =>
      GlassHouse.callService('todo', 'add_item', { entity_id: 'todo.chores', item: 'Fold laundry' });
  });
</script>
```

| Call | Returns | Notes |
| --- | --- | --- |
| `GlassHouse.ready()` | context | Call first. Also applies the theme (see below). Rejects after 10 s if the page isn't running inside Haus Marks. |
| `GlassHouse.getStates(ids?)` | `{ [entity_id]: { entity_id, state, attributes, last_changed } }` | Only entities you're allowed to see. Omit `ids` for all of them. |
| `GlassHouse.subscribe(ids, onState)` | `unsubscribe()` | Calls `onState` right away with the current state, then on every change. |
| `GlassHouse.subscribeTodo(entityId, onItems)` | `unsubscribe()` | The items of a to-do list you're allowed to see: calls `onItems([{ uid, summary, status, due?, description? }])` right away and after every change (`status` is `needs_action` or `completed`). Its `.ready` promise rejects if the list can't be opened. Nothing is sent in demo mode. |
| `GlassHouse.callService(domain, service, data)` | `true` | `data.entity_id` is required. Rejects with the reason if not permitted. |
| `GlassHouse.openCamera(entityId)` | `true` | Needs `"cameras": true`. |
| `GlassHouse.notify(title, message?)` | `true` | A short Haus Marks message that closes after 15 s. |
| `GlassHouse.close()` | `true` | Closes the app when it's a popup. |
| `GlassHouse.onTheme(cb)` | — | Light/dark switched. |

In **demo mode** (the sample house) everything works against the demo devices, and `ctx.demo` is `true`.

### Theme

`ready()` sets CSS variables on `<html>` and keeps them updated when the user switches light/dark:

```css
body { color: var(--gh-text); font-family: var(--gh-font); background: transparent; }
.card { background: var(--gh-surface); border: 1px solid var(--gh-border); border-radius: var(--gh-radius); }
.muted { color: var(--gh-text-dim); }
.primary { background: var(--gh-accent); color: #fff; }
```

Available: `--gh-text`, `--gh-text-dim`, `--gh-surface`, `--gh-surface-strong`, `--gh-border`, `--gh-accent`, `--gh-success`, `--gh-warning`, `--gh-danger`, `--gh-radius`, `--gh-font`. `html[data-gh-scheme="dark" | "light"]` is set too. **Keep your page background transparent** so the Haus Marks glass and background show through.

### Protocol (if you'd rather not use the SDK)

Messages are JSON. App → Haus Marks: `{ "gh": 1, "id": "r1", "type": "getStates", "payload": { … } }`, sent with `window.ReactNativeWebView.postMessage(JSON.stringify(msg))` in the Android app, or `window.parent.postMessage(msg, '*')` on the web. Replies are `{ "gh": 1, "id": "r1", "ok": true, "result": … }` or `{ …, "ok": false, "error": "…" }`. Events are `{ "gh": 1, "event": "state" | "theme" | "todo", "payload": … }`, delivered by calling `window.__glassHouseReceive(msg)` (Android) or by `postMessage` from the parent (web). The request types are the SDK calls above: `ready`, `getStates`, `subscribe`, `unsubscribe`, `subscribeTodo`, `unsubscribeTodo`, `callService`, `openCamera`, `notify`, `close`.

## 6. Designing for Haus Marks

Apps should feel like part of Haus Marks and be usable by everyone in the house:

- **Touch first.** Every control should be at least 44×44 px with 8 px between targets. Wall tablets are used at arm's length, often in passing.
- **Accessible.** Use real `<button>`s and labels. Give icon-only buttons an `aria-label`, use `aria-pressed` for toggles and `aria-live="polite"` for values that update. Show a visible `:focus-visible` outline. Text must meet WCAG AA contrast (4.5:1, or 3:1 for large text) in both themes, so test light *and* dark. Respect `prefers-reduced-motion`. Don't convey state with color alone.
- **Readable at a distance.** Body text 15 px or more; key numbers big.
- **Widgets are glanceable.** One job, no scrolling. Lay out for the sizes you list. `ctx.size` tells you the tile's footprint.
- **Fast.** Load quickly and work offline-ish. Show your own loading state; Haus Marks shows a spinner until the page loads.
- **Transparent background, no outer margins in widgets.** Haus Marks draws the tile and its rounded glass.
- **Links to other sites** open in the browser rather than inside the app (Android).

## 7. Installing, updating and removing

- **Install:** Settings → Apps → Add an app → paste the manifest URL (or the manifest JSON, with absolute URLs) → review permissions → Install.
- **Update:** change your files. Pages always load fresh. If the manifest changes (new permissions, sizes, name), tap **Update** next to the app and Haus Marks re-reads it.
- **Tab:** apps with `"tab"` mode can be shown as a side-rail tab on tablets and wall displays (toggle per app), and are always in the Apps tab. Reorder or hide them in Settings → Tabs.
- **Widget:** edit a dashboard → Add widget → App widget → pick the app.
- **Remove:** Settings → Apps → Remove (tap twice). Its widgets show "not installed".

## 8. Checklist

- [ ] `glasshouse-app.json` validates (Haus Marks tells you if not)
- [ ] Only the entities and services you need, with explicit `entity_id`s in every call
- [ ] Page background transparent; colors from `--gh-*`; checked in light and dark
- [ ] All controls ≥ 44 px, labeled, keyboard/screen-reader friendly, visible focus
- [ ] Widget fits each listed size without scrolling
- [ ] Works in demo mode (`ctx.demo`) for a quick try
