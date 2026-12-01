"""Walk live Glass House screens (web build) and emit Figma build scripts, reusing extract.py's converter."""
import json, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, '/home/claude/mock')
import extract_lib as X
X.BUDGET = 36000

KEY = 'glass-home/settings/v1'
BASE = 'http://127.0.0.1:8099'
S = {'onboarded': True, 'demoMode': True, 'screensaverMinutes': 0}
SCREENS = [
  ('10 Dashboard · Wall · Dark', 1280, 800, '/', {**S, 'theme': 'dark'}, None),
  ('11 Dashboard · Wall · Light', 1280, 800, '/', {**S, 'theme': 'light'}, None),
  ('12 Edit layout · hold to drag', 1280, 800, '/', {**S, 'theme': 'dark'}, 'edit'),
  ('13 Button group settings', 1280, 800, '/', {**S, 'theme': 'dark'}, 'group'),
  ('14 Calendar · Wall', 1280, 800, '/calendar', {**S, 'theme': 'dark'}, None),
  ('15 New event', 1280, 800, '/calendar', {**S, 'theme': 'dark'}, 'newevent'),
  ('16 Cameras · Wall', 1280, 800, '/cameras', {**S, 'theme': 'dark'}, None),
  ('17 Screensaver · door status', 1280, 800, '/', {**S, 'theme': 'dark', 'screensaverMinutes': 0.03}, 'wait'),
  ('20 Phone · Onboarding', 412, 915, '/', {'theme': 'light'}, None),
  ('21 Phone · Home', 412, 915, '/', {**S, 'theme': 'dark'}, None),
  ('22 Phone · Cameras', 412, 915, '/cameras', {**S, 'theme': 'dark'}, None),
  ('23 Phone · Calendar · Light', 412, 915, '/calendar', {**S, 'theme': 'light'}, None),
  ('24 Phone · Settings · Tabs', 412, 915, '/settings', {**S, 'theme': 'dark'}, 'tabs'),
  ('25 Phone · Can\'t connect', 412, 915, '/', {**S, 'demoMode': False, 'haUrl': 'http://192.168.1.50:8123', 'haToken': 'x', 'theme': 'dark'}, 'wait'),
]

MARK = """(name) => { const r=document.getElementById('root'); r.classList.add('board'); r.dataset.name=name; }"""

def main():
    raw = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        for name, w, h, path, st, act in SCREENS:
            ctx = b.new_context(viewport={'width': w, 'height': h})
            ctx.add_init_script(f"localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps(st))})")
            pg = ctx.new_page(); pg.goto(BASE + path, wait_until='networkidle'); pg.wait_for_timeout(1500)
            if act == 'edit': pg.get_by_label('Edit layout').first.click(); pg.wait_for_timeout(600)
            if act == 'group':
                pg.get_by_label('Edit layout').first.click(); pg.wait_for_timeout(500)
                pg.mouse.wheel(0, 700); pg.wait_for_timeout(400)
                pg.locator('[aria-label="Tile settings"]').last.click(); pg.wait_for_timeout(700)
            if act == 'newevent':
                pg.get_by_text('Event', exact=True).first.click(); pg.wait_for_timeout(600)
                pg.get_by_placeholder('Title').fill('Pick up groceries'); pg.wait_for_timeout(200)
            if act == 'tabs': pg.get_by_text('Tabs', exact=True).first.click(); pg.wait_for_timeout(500)
            if act == 'wait': pg.wait_for_timeout(3500)
            pg.evaluate(MARK, name)
            pg.screenshot(path=f'/home/claude/mock/app_{len(raw):02d}.png')
            raw += pg.evaluate(X.WALK_JS)
            ctx.close()
        b.close()
    boards = [X.compact(X.convert(r)) for r in raw]
    # lay out on a new area below the original boards: wall row, then phone row
    xs, ys = [], []
    x = 0; y = 3800
    for i, bd in enumerate(boards):
        if i == 8: x = 0; y += 1000
        xs.append(x); ys.append(y); x += bd['w'] + 120
    out = []
    for i, bd in enumerate(boards):
        for kind, payload in X.plan_board(bd, xs[i], ys[i], i):
            out.append((i, kind, payload))
    for j, (i, kind, payload) in enumerate(out):
        if kind == 'board':
            tbl = X.intern(payload); data = json.dumps(payload, separators=(',', ':'), ensure_ascii=False)
            js = X.INTERP + f"const IC={json.dumps(X.ICONS, ensure_ascii=False)};\nconst T={tbl};\nconst D={data};\nconst root=build(D,figma.currentPage);\nreturn {{boardId:root.id,name:root.name,placeholders:Object.fromEntries(created),errs}};"
        else:
            P = {k: sub for k, sub in payload}; tbl = X.intern(P); data = json.dumps(P, separators=(',', ':'), ensure_ascii=False)
            js = (X.INTERP + f"const IC={json.dumps(X.ICONS, ensure_ascii=False)};\nconst T={tbl};\nconst P={data};\nconst IDS=__IDS__;\nconst done=[];\n"
                  "for(const k of Object.keys(P)){const ph=await figma.getNodeByIdAsync(IDS[k]); if(!ph||!ph.parent){errs.push('missing '+k);continue;}\n"
                  "const par=ph.parent; const idx=par.children.indexOf(ph); const n=build(P[k],par); par.insertChild(idx,n); ph.remove(); done.push(n.id);}\n"
                  "return {done,placeholders:Object.fromEntries(created),errs};")
        fn = f'/home/claude/mock/app_call_{j:02d}_b{i}_{kind}.js'
        open(fn, 'w').write(js)
        print(fn.split('/')[-1], len(js))

main()
