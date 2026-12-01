"""Render mockups.html, walk the DOM, and emit Figma Plugin API build scripts (chunked)."""
import json, math, re, sys
from playwright.sync_api import sync_playwright

WALK_JS = r"""
() => {
  function hexA(c){const m=c.match(/[\d.]+/g); if(!m) return ['#000000',1]; const [r,g,b]=m.map(Number); const a=m.length>3?Number(m[3]):1;
    return ['#'+[r,g,b].map(v=>Math.round(v).toString(16).padStart(2,'0')).join(''), a];}
  // strip rotating transforms, remember them
  for (const el of document.querySelectorAll('.board *')) {
    const t = getComputedStyle(el).transform;
    if (t && t.startsWith('matrix(')) { const m=t.slice(7,-1).split(',').map(Number);
      if (Math.abs(m[1])>1e-4) { el.dataset.rot=JSON.stringify(m); el.style.transform='none'; } }
  }
  function walk(el, ox, oy){
    const cs=getComputedStyle(el);
    if(cs.display==='none'||cs.visibility==='hidden') return [];
    const r=el.getBoundingClientRect();
    const tag=el.tagName.toLowerCase();
    if(tag==='svg'){
      const cl=el.cloneNode(true); const [hx,a]=hexA(cs.color);
      cl.setAttribute('width', r.width); cl.setAttribute('height', r.height);
      cl.removeAttribute('class');
      let s=cl.outerHTML.replaceAll('currentColor', hx);
      if(a<1) s=s.replace('<svg ', `<svg stroke-opacity="${a}" `);
      return [{t:'s',svg:s,x:r.left-ox,y:r.top-oy,w:r.width,h:r.height}];
    }
    const bgc=cs.backgroundColor, bgi=cs.backgroundImage;
    const bw=[cs.borderTopWidth,cs.borderRightWidth,cs.borderBottomWidth,cs.borderLeftWidth].map(parseFloat);
    const hasBg=!/rgba\(0, 0, 0, 0\)|transparent/.test(bgc);
    const visual = hasBg || bgi!=='none' || bw.some(v=>v>0) || cs.boxShadow!=='none' || (cs.backdropFilter&&cs.backdropFilter!=='none')
      || cs.overflow==='hidden' || el.classList.contains('board') || parseFloat(cs.opacity)<1 || el.dataset.rot || (cs.filter&&cs.filter!=='none');
    let node=null, nox=ox, noy=oy;
    if(visual){
      node={t:'f', n:(el.dataset.name || (el.className && typeof el.className==='string' ? el.className.split(' ')[0] : tag)),
        x:r.left-ox,y:r.top-oy,w:r.width,h:r.height, bgc, bgi, bw,
        bc:[cs.borderTopColor,cs.borderRightColor,cs.borderBottomColor,cs.borderLeftColor], bs:cs.borderTopStyle,
        rad:[cs.borderTopLeftRadius,cs.borderTopRightRadius,cs.borderBottomRightRadius,cs.borderBottomLeftRadius],
        sh:cs.boxShadow, bf:cs.backdropFilter||'none', fl:cs.filter||'none', op:parseFloat(cs.opacity), clip:cs.overflow==='hidden',
        outline: (cs.outlineStyle!=='none' && parseFloat(cs.outlineWidth)>0) ? [parseFloat(cs.outlineWidth), cs.outlineColor, parseFloat(cs.outlineOffset)] : null,
        rot: el.dataset.rot ? JSON.parse(el.dataset.rot) : null };
      nox=r.left; noy=r.top;
    }
    const kids=[];
    for(const c of el.childNodes){
      if(c.nodeType===3){
        const raw=c.textContent.replace(/\s+/g,' '); if(!raw.trim()) continue;
        const range=document.createRange(); range.selectNodeContents(c);
        const rects=[...range.getClientRects()].filter(q=>q.width>0); if(!rects.length) continue;
        const b=range.getBoundingClientRect();
        let txt=raw.trim(); if(cs.textTransform==='uppercase') txt=txt.toUpperCase();
        const lines=new Set(rects.map(q=>Math.round(q.top))).size;
        kids.push({t:'x',c:txt,x:b.left-nox,y:b.top-noy,w:b.width,h:b.height,wrap:lines>1,
          fs:parseFloat(cs.fontSize),fw:parseInt(cs.fontWeight),ls:parseFloat(cs.letterSpacing)||0,col:cs.color,al:cs.textAlign,
          mono: /monospace|Menlo/.test(cs.fontFamily)});
      } else if(c.nodeType===1) kids.push(...walk(c,nox,noy));
    }
    if(node){ node.ch=kids; return [node]; }
    return kids;
  }
  return [...document.querySelectorAll('.board')].map(b=>walk(b, b.getBoundingClientRect().left, b.getBoundingClientRect().top)[0]);
}
"""

def rnd(v, d=2):
    return round(v, d)

def parse_color(s):
    m = re.findall(r"[\d.]+", s)
    if not m: return None
    r, g, b = [float(x) / 255 for x in m[:3]]
    a = float(m[3]) if len(m) > 3 else 1.0
    return rnd(r, 4), rnd(g, 4), rnd(b, 4), rnd(a, 3)

def split_top(s):
    out, depth, cur = [], 0, ""
    for ch in s:
        if ch == "(": depth += 1
        if ch == ")": depth -= 1
        if ch == "," and depth == 0:
            out.append(cur.strip()); cur = ""
        else:
            cur += ch
    if cur.strip(): out.append(cur.strip())
    return out

def inv(M):
    (a, b, c), (d, e, f) = M
    det = a * e - b * d
    if abs(det) < 1e-9: det = 1e-9
    ia, ib, id_, ie = e / det, -b / det, -d / det, a / det
    return [[rnd(ia, 4), rnd(ib, 4), rnd(-(ia * c + ib * f), 4)], [rnd(id_, 4), rnd(ie, 4), rnd(-(id_ * c + ie * f), 4)]]

def stops_of(parts):
    res = []
    for p in parts:
        m = re.match(r"(rgba?\([^)]*\))\s*([\d.]+%)?", p)
        if not m: continue
        col = parse_color(m.group(1))
        pos = float(m.group(2)[:-1]) / 100 if m.group(2) else None
        res.append([col, pos])
    n = len(res)
    for i, s in enumerate(res):
        if s[1] is None: s[1] = 0 if i == 0 else (1 if i == n - 1 else i / (n - 1))
    out = []
    for col, pos in res:
        out.append({"position": rnd(min(max(pos, 0), 1), 4), "color": {"r": col[0], "g": col[1], "b": col[2], "a": col[3]}})
    return out

def gradient(g, w, h):
    w = max(w, 1); h = max(h, 1)
    name = g[: g.index("(")]
    body = g[g.index("(") + 1: -1]
    parts = split_top(body)
    if name == "linear-gradient":
        ang = 180.0
        if not parts[0].startswith("rgb"):
            a = parts.pop(0)
            if a.endswith("deg"): ang = float(a[:-3])
            elif a.startswith("to "):
                ang = {"to top": 0, "to right": 90, "to bottom": 180, "to left": 270}.get(a, 180)
        t = math.radians(ang)
        dx, dy = math.sin(t), -math.cos(t)
        L = abs(w * dx) + abs(h * dy)
        cx, cy = w / 2, h / 2
        S = ((cx - dx * L / 2) / w, (cy - dy * L / 2) / h)
        E = ((cx + dx * L / 2) / w, (cy + dy * L / 2) / h)
        ax, ay = E[0] - S[0], E[1] - S[1]
        bx, by = (-dy * L) / w, (dx * L) / h
        M = [[ax, bx, S[0] - 0.5 * bx], [ay, by, S[1] - 0.5 * by]]
        return {"type": "GRADIENT_LINEAR", "gradientTransform": inv(M), "gradientStops": stops_of(parts)}
    if name in ("radial-gradient", "conic-gradient"):
        cxp, cyp, shape = 0.5, 0.5, "ellipse"
        if not parts[0].startswith("rgb"):
            spec = parts.pop(0)
            if "circle" in spec: shape = "circle"
            m = re.search(r"at ([\d.\-]+)% ([\d.\-]+)%", spec)
            if m: cxp, cyp = float(m.group(1)) / 100, float(m.group(2)) / 100
        cx, cy = cxp * w, cyp * h
        fx, fy = max(cx, w - cx), max(cy, h - cy)
        if shape == "circle":
            rx = ry = math.hypot(fx, fy)
        else:
            rx, ry = fx * math.sqrt(2), fy * math.sqrt(2)
        if name == "conic-gradient":
            rx = ry = min(w, h) / 2
        ax, by = 2 * rx / w, 2 * ry / h
        M = [[ax, 0, cxp - 0.5 * ax], [0, by, cyp - 0.5 * by]]
        if name == "conic-gradient":
            # CSS starts at top; rotate gradient space -90deg around center
            c, s = 0, -1
            R = [[c, -s, 0], [s, c, 0]]
            # compose M * T(0.5) * R * T(-0.5)
            def mul(A, B):
                return [[A[0][0]*B[0][0]+A[0][1]*B[1][0], A[0][0]*B[0][1]+A[0][1]*B[1][1], A[0][0]*B[0][2]+A[0][1]*B[1][2]+A[0][2]],
                        [A[1][0]*B[0][0]+A[1][1]*B[1][0], A[1][0]*B[0][1]+A[1][1]*B[1][1], A[1][0]*B[0][2]+A[1][1]*B[1][2]+A[1][2]]]
            T1 = [[1, 0, 0.5], [0, 1, 0.5]]; T2 = [[1, 0, -0.5], [0, 1, -0.5]]
            M = mul(M, mul(T1, mul(R, T2)))
            return {"type": "GRADIENT_ANGULAR", "gradientTransform": inv(M), "gradientStops": stops_of(parts)}
        return {"type": "GRADIENT_RADIAL", "gradientTransform": inv(M), "gradientStops": stops_of(parts)}
    return None

def solid(c):
    col = parse_color(c)
    if not col or col[3] == 0: return None
    return {"type": "SOLID", "color": {"r": col[0], "g": col[1], "b": col[2]}, "opacity": col[3]}

def shadows(s):
    if s == "none": return []
    out = []
    for p in split_top(s):
        m = re.match(r"(rgba?\([^)]*\))\s+([\-\d.]+)px\s+([\-\d.]+)px\s+([\-\d.]+)px(?:\s+([\-\d.]+)px)?(\s+inset)?", p)
        if not m: continue
        col = parse_color(m.group(1))
        out.append({"type": "INNER_SHADOW" if m.group(6) else "DROP_SHADOW",
                    "color": {"r": col[0], "g": col[1], "b": col[2], "a": col[3]},
                    "offset": {"x": float(m.group(2)), "y": float(m.group(3))},
                    "radius": float(m.group(4)), "spread": float(m.group(5) or 0),
                    "visible": True, "blendMode": "NORMAL"})
    return out

def convert(n):
    if n["t"] == "x":
        col = parse_color(n["col"])
        d = {"t": "x", "c": n["c"], "x": rnd(n["x"], 1), "y": rnd(n["y"], 1), "fs": rnd(n["fs"], 2), "fw": n["fw"],
             "f": [{"type": "SOLID", "color": {"r": col[0], "g": col[1], "b": col[2]}, "opacity": col[3]}]}
        if n["ls"]: d["ls"] = rnd(n["ls"], 2)
        if n["wrap"]: d["w"] = rnd(n["w"] + 1, 1)
        if n.get("mono"): d["m"] = 1
        return d
    if n["t"] == "s":
        return {"t": "s", "svg": n["svg"], "x": rnd(n["x"], 1), "y": rnd(n["y"], 1)}
    w, h = n["w"], n["h"]
    fills = []
    if n["bgi"] != "none":
        for g in reversed(split_top(n["bgi"])):
            gg = gradient(g, w, h)
            if gg: fills.append(gg)
    sc = solid(n["bgc"])
    if sc: fills.insert(0, sc)
    d = {"t": "f", "n": n["n"], "x": rnd(n["x"], 1), "y": rnd(n["y"], 1), "w": rnd(w, 1), "h": rnd(h, 1)}
    if fills: d["f"] = fills
    bw = n["bw"]
    if any(v > 0 for v in bw):
        i = next(k for k, v in enumerate(bw) if v > 0)
        col = solid(n["bc"][i])
        if col:
            d["s"] = [col]
            d["sw"] = [rnd(v, 1) for v in bw]
            if n["bs"] == "dashed": d["dash"] = [6, 5]
    if n.get("outline"):
        ow, oc, off = n["outline"]
        col = solid(oc)
        if col and "s" not in d:
            d["s"] = [col]; d["sw"] = [ow] * 4; d["so"] = 1
    rad = []
    for v in n["rad"]:
        v = v.split(" ")[0]
        rad.append(rnd(float(v[:-1]) / 100 * min(w, h) if v.endswith("%") else float(v.replace("px","") or 0), 1))
    rad = [min(r, min(w, h) / 2) for r in rad]
    if any(rad): d["r"] = rad
    fx = shadows(n["sh"])
    m = re.search(r"blur\(([\d.]+)px\)", n["bf"])
    if m: fx.append({"type": "BACKGROUND_BLUR", "radius": float(m.group(1)), "visible": True})
    m = re.search(r"blur\(([\d.]+)px\)", n["fl"])
    if m: fx.append({"type": "LAYER_BLUR", "radius": float(m.group(1)), "visible": True})
    if fx: d["fx"] = fx
    if n["op"] < 1: d["o"] = n["op"]
    if n["clip"]: d["clip"] = 1
    if n.get("rot"):
        a, b, c, dd, e, f = n["rot"]
        ang = math.degrees(math.atan2(b, a))
        sc_ = math.hypot(a, b)
        d["rot"] = [rnd(-ang, 2), rnd(e, 1), rnd(f, 1), rnd(sc_, 3)]
    d["ch"] = [convert(c) for c in n.get("ch", [])]
    if not d["ch"]: del d["ch"]
    return d

INTERP = r"""
const FW={300:'Light',400:'Regular',500:'Medium',600:'Semi Bold',700:'Bold',800:'Extra Bold'};
await Promise.all(['Light','Regular','Medium','Semi Bold','Bold'].map(s=>figma.loadFontAsync({family:'Inter',style:s})));
let mono=null; try{await figma.loadFontAsync({family:'Roboto Mono',style:'Regular'}); mono={family:'Roboto Mono',style:'Regular'};}catch(e){}
const created=[]; const errs=[];
function U(d){for(const k of ['f','s','fx','svg','sw','r']) if(typeof d[k]==='number' && !(k==='sw'||k==='r')) d[k]=T[d[k]]; return d;}
function rgb(h){return {r:parseInt(h.slice(1,3),16)/255,g:parseInt(h.slice(3,5),16)/255,b:parseInt(h.slice(5,7),16)/255};}
function P_(p){ if(typeof p==='string') return {type:'SOLID',color:rgb(p)};
  if(typeof p[0]==='string' && p[0][0]==='#') return {type:'SOLID',color:rgb(p[0]),opacity:p[1]};
  const [t,m,st]=p; const stops=[]; for(let i=0;i<st.length;i+=3){const c=rgb(st[i+1]); stops.push({position:st[i],color:{...c,a:st[i+2]}});}
  return {type:{L:'GRADIENT_LINEAR',R:'GRADIENT_RADIAL',A:'GRADIENT_ANGULAR'}[t],gradientTransform:[[m[0],m[1],m[2]],[m[3],m[4],m[5]]],gradientStops:stops}; }
function E_(e){ if(e[0]==='B') return {type:'BACKGROUND_BLUR',radius:e[1],visible:true}; if(e[0]==='Y') return {type:'LAYER_BLUR',radius:e[1],visible:true};
  return {type:e[0]==='I'?'INNER_SHADOW':'DROP_SHADOW',color:{...rgb(e[1]),a:e[2]},offset:{x:e[3],y:e[4]},radius:e[5],spread:e[6],visible:true,blendMode:'NORMAL'}; }
function S_(v){ if(typeof v==='string') return v; const [i,w,c,sw,op]=v;
  return `<svg ${op!=null?`stroke-opacity="${op}" `:''}viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${IC[i]}</svg>`; }
function build(d,parent){
  let n; U(d); if(d.f) d.f=d.f.map(P_); if(d.s) d.s=d.s.map(P_); if(d.fx) d.fx=d.fx.map(E_); if(d.svg!=null) d.svg=S_(d.svg);
  if(typeof d.r==='number') d.r=[d.r,d.r,d.r,d.r]; if(typeof d.sw==='number') d.sw=[d.sw,d.sw,d.sw,d.sw];
  if(d.t==='x'){
    n=figma.createText(); n.fontName=(d.m&&mono)?mono:{family:'Inter',style:FW[d.fw]||'Regular'};
    n.characters=d.c; n.fontSize=d.fs; if(d.ls) n.letterSpacing={unit:'PIXELS',value:d.ls}; n.fills=d.f;
    parent.appendChild(n);
    if(d.w){n.textAutoResize='HEIGHT'; n.resize(d.w,n.height);} else n.textAutoResize='WIDTH_AND_HEIGHT';
    n.x=d.x; n.y=d.y; return n;
  }
  if(d.t==='s'){ n=figma.createNodeFromSvg(d.svg); n.name='icon'; parent.appendChild(n); n.x=d.x; n.y=d.y; return n; }
  if(d.t==='p'){ n=figma.createRectangle(); n.name='__ph_'+d.k; n.resize(1,1); n.fills=[]; parent.appendChild(n); created.push([d.k,n.id]); return n; }
  n=figma.createFrame(); n.name=d.n||'frame'; parent.appendChild(n);
  n.resize(Math.max(d.w,0.01),Math.max(d.h,0.01)); n.x=d.x; n.y=d.y;
  n.fills=d.f||[]; n.clipsContent=!!d.clip;
  if(d.s){ n.strokes=d.s; n.strokeAlign=d.so?'OUTSIDE':'INSIDE'; const [t,r,b,l]=d.sw;
    if(t===r&&r===b&&b===l) n.strokeWeight=t; else {n.strokeTopWeight=t;n.strokeRightWeight=r;n.strokeBottomWeight=b;n.strokeLeftWeight=l;}
    if(d.dash) n.dashPattern=d.dash; }
  if(d.r){ [n.topLeftRadius,n.topRightRadius,n.bottomRightRadius,n.bottomLeftRadius]=d.r; }
  if(d.fx){ try{ n.effects=d.fx; }catch(e){ errs.push(String(e)); n.effects=d.fx.filter(x=>x.type!=='BACKGROUND_BLUR'); } }
  if(d.o!=null) n.opacity=d.o;
  for(const c of d.ch||[]) build(c,n);
  if(d.rot){ const [deg,tx,ty]=d.rot; const th=deg*Math.PI/180, co=Math.cos(th), si=Math.sin(th);
    const cx=d.x+d.w/2+tx, cy=d.y+d.h/2+ty;
    n.relativeTransform=[[co,si,cx-(co*d.w/2+si*d.h/2)],[-si,co,cy-(-si*d.w/2+co*d.h/2)]]; }
  return n;
}
"""

def hx(c):
    return "#%02x%02x%02x" % tuple(round(v*255) for v in (c["r"],c["g"],c["b"]))
def cpaint(p):
    if p["type"]=="SOLID":
        return hx(p["color"]) if p.get("opacity",1)>=0.999 else [hx(p["color"]), round(p["opacity"],3)]
    t={"GRADIENT_LINEAR":"L","GRADIENT_RADIAL":"R","GRADIENT_ANGULAR":"A"}[p["type"]]
    m=[round(v,3) for row in p["gradientTransform"] for v in row]
    st=[]
    for g in p["gradientStops"]:
        c=g["color"]; st += [round(g["position"],3), hx(c), round(c["a"],3)]
    return [t,m,st]
def cfx(e):
    if e["type"] in ("BACKGROUND_BLUR","LAYER_BLUR"): return ["B" if e["type"]=="BACKGROUND_BLUR" else "Y", e["radius"]]
    c=e["color"]
    return ["I" if e["type"]=="INNER_SHADOW" else "D", hx(c), round(c["a"],3), e["offset"]["x"], e["offset"]["y"], e["radius"], e["spread"]]
ICONS=[]
def csvg(svg):
    m=re.match(r'<svg(?: stroke-opacity="([\d.]+)")? viewBox="0 0 24 24" width="([\d.]+)" height="[\d.]+" fill="none" stroke="(#[0-9a-f]+)" stroke-width="([\d.]+)" stroke-linecap="round" stroke-linejoin="round">(.*)</svg>$', svg)
    if not m: return svg
    inner=m.group(5)
    if inner not in ICONS: ICONS.append(inner)
    out=[ICONS.index(inner), round(float(m.group(2)),1), m.group(3), float(m.group(4))]
    if m.group(1): out.append(float(m.group(1)))
    return out
def compact(n):
    for k in ("x","y","w","h"):
        if k in n: n[k]=round(n[k])
    if "fs" in n: n["fs"]=round(n["fs"],1)
    if "ls" in n: n["ls"]=round(n["ls"],1)
    if "f" in n: n["f"]=[cpaint(p) for p in n["f"]]
    if "s" in n: n["s"]=[cpaint(p) for p in n["s"]]
    if "fx" in n: n["fx"]=[cfx(e) for e in n["fx"]]
    if "r" in n: n["r"]=[round(v) for v in n["r"]]; n["r"]= n["r"][0] if len(set(n["r"]))==1 else n["r"]
    if "sw" in n: n["sw"]= n["sw"][0] if len(set(n["sw"]))==1 else n["sw"]
    if n.get("t")=="s": n["svg"]=csvg(n["svg"])
    for c in n.get("ch",[]): compact(c)
    return n

def size(o): return len(json.dumps(o, separators=(",", ":"), ensure_ascii=False))

def intern(obj):
    from collections import Counter
    cnt = Counter()
    def scan(n):
        if isinstance(n, dict):
            for k in ("f", "s", "fx", "svg"):
                if k in n: cnt[json.dumps(n[k], separators=(",", ":"))] += 1
            for c in n.get("ch", []): scan(c)
            for v in n.values():
                if isinstance(v, dict): scan(v)
    if isinstance(obj, dict) and "t" not in obj:
        for v in obj.values(): scan(v)
    else: scan(obj)
    table = [k for k, c in cnt.items() if c >= 2 and len(k) > 8]
    idx = {k: i for i, k in enumerate(table)}
    def rep(n):
        if isinstance(n, dict):
            for k in ("f", "s", "fx", "svg"):
                if k in n:
                    j = json.dumps(n[k], separators=(",", ":"))
                    if j in idx: n[k] = idx[j]
            for c in n.get("ch", []): rep(c)
    if isinstance(obj, dict) and "t" not in obj:
        for v in obj.values(): rep(v)
    else: rep(obj)
    return "[" + ",".join(table) + "]"


BUDGET = 75000

def plan_board(root, root_x, root_y, board_idx):
    """Returns list of call specs: first creates board (with placeholders), rest fill placeholders."""
    root = dict(root); root["x"] = root_x; root["y"] = root_y
    deferred = []  # (key, subtree)
    counter = [0]
    def shrink(node):
        # defer largest children until node fits budget
        while size(node) > BUDGET and node.get("ch"):
            idx = max((i for i, c in enumerate(node["ch"]) if c.get("t") != "p"), key=lambda i: size(node["ch"][i]), default=None)
            if idx is None: break
            child = node["ch"][idx]
            if size(child) > BUDGET and child.get("ch"):
                shrink(child)  # keep child as (smaller) shell inline
                continue
            k = f"{board_idx}_{counter[0]}"; counter[0] += 1
            deferred.append((k, child))
            node["ch"][idx] = {"t": "p", "k": k}
    shrink(root)
    calls = [("board", root)]
    # pack deferred into calls
    pack, cur = [], 0
    for k, sub in deferred:
        s = size(sub)
        if pack and cur + s > BUDGET:
            calls.append(("fill", pack)); pack, cur = [], 0
        pack.append((k, sub)); cur += s
    if pack: calls.append(("fill", pack))
    return calls

