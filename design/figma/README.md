# Figma mock sync

The Figma file (`ZqFOnp08ueWhTBQcE58bcA`) is updated from the real app, not redrawn by hand:
`extract_app.py` opens each screen of the web build in Playwright, walks the DOM and emits
Figma Plugin API scripts (`scripts/app_call_*.js`) that rebuild every screen as editable
frames, text, vector icons, gradients, background blurs and shadows.

Screens (also as images in `../screens/`): wall dashboard dark/light, edit layout, button group
settings, calendar, new event, cameras, screensaver with door status, and phone onboarding,
home, cameras, calendar (light), tabs settings and the can't-connect state.

## Run

1. `npx expo export -p web --output-dir dist` and serve `dist` on `http://127.0.0.1:8099`.
2. `python3 design/figma/extract_app.py` (regenerates `scripts/`; boards land below the original mocks at y = 3800).
3. Run the scripts in order with the Figma MCP `use_figma` tool. A `*_board.js` call returns
   `placeholders`; replace `__IDS__` in the following `*_fill.js` calls for that board with that
   JSON before running them.

25 calls in total; the Figma Starter plan's MCP call limit may need to reset (or the plan upgraded) first.
