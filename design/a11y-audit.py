import json, collections, sys
from playwright.sync_api import sync_playwright
KEY='glass-home/settings/v1'
AXE=open('/home/claude/a11y/node_modules/axe-core/axe.min.js').read()
ROUTES=['/','/rooms','/cameras','/calendar','/security','/apps','/settings','/settings?section=alerts','/settings?section=apps','/settings?section=garage','/settings?section=tabs']
viol=collections.defaultdict(lambda: {'n':0,'impact':'','help':'','ex':set()})
small=collections.Counter(); small_ex={}
with sync_playwright() as p:
    b=p.chromium.launch()
    for (w,h) in [(412,915),(1280,800)]:
        for theme in ['dark','light']:
            ctx=b.new_context(viewport={'width':w,'height':h})
            ctx.add_init_script(f"localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps({'onboarded':True,'demoMode':True,'theme':theme,'screensaverMinutes':0}))})")
            pg=ctx.new_page()
            for r in ROUTES:
                pg.goto('http://127.0.0.1:8099'+r, wait_until='networkidle'); pg.wait_for_timeout(1300)
                pg.add_script_tag(content=AXE)
                res=pg.evaluate("""async () => { const r = await axe.run(document, { resultTypes: ['violations'], rules: { region: { enabled: false } } });
                  return r.violations.map(v => ({id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0,4).map(n => (n.target.join(' ') + ' :: ' + (n.html||'').slice(0,90)))})); }""")
                for v in res:
                    k=(v['id']); viol[k]['n']+=1; viol[k]['impact']=v['impact']; viol[k]['help']=v['help']
                    for n in v['nodes'][:2]: viol[k]['ex'].add(f"{w} {theme} {r} :: {n}")
                sm=pg.evaluate("""() => [...document.querySelectorAll('[role=button],[role=switch],[role=tab],[role=checkbox],button,a[href],input,[tabindex="0"]')]
                  .filter(e => { const s=getComputedStyle(e); if (s.visibility==='hidden'||s.display==='none') return false; const r=e.getBoundingClientRect(); return r.width>0 && r.height>0 && (r.width<44 || r.height<44) && r.top < innerHeight && r.bottom > 0; })
                  .map(e => { const r=e.getBoundingClientRect(); return (e.getAttribute('aria-label')||e.textContent||e.tagName).trim().slice(0,40)+' '+Math.round(r.width)+'x'+Math.round(r.height); })""")
                for s in sm:
                    name=s.rsplit(' ',1)[0]; small[name]+=1; small_ex[name]=f"{w} {r} {s}"
            ctx.close()
    b.close()
for k,v in sorted(viol.items(), key=lambda x:-x[1]['n']):
    print(f"\n## {k} [{v['impact']}] x{v['n']}: {v['help']}")
    for e in list(v['ex'])[:6]: print('   ', e)
print('\n## small targets (<44px):')
for k,c in small.most_common(40): print('  ', c, small_ex[k])
