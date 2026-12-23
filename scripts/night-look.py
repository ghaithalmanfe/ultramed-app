# Generates the night look: for every rule of index.html's CSS that writes a fixed colour, the same rule for the night,
# its colours turned by role. Tokens are turned by hand (TOK).
import re,colorsys,sys
src=open('www/index.html').read()
A,B='/* NIGHT-LOOK:BEGIN','/* NIGHT-LOOK:END */'
if A in src: src=src[:src.index(A)]+src[src.index(B)+len(B)+1:]
i=src.index('<style'); i=src.index('>',i)+1; e=src.index('</style>',i); css=re.sub(r'/\*.*?\*/','',src[i:e],flags=re.S)
def parse(h):
    h=h[1:]; h=''.join(c*2 for c in h) if len(h) in(3,4) else h
    return [int(h[k:k+2],16) for k in(0,2,4)], (int(h[6:8],16)/255 if len(h)==8 else 1)
def hls(rgb): return colorsys.rgb_to_hls(*[x/255 for x in rgb])
def rgbs(h,l,s): return tuple(round(x*255) for x in colorsys.hls_to_rgb(h,l,s))
hx=lambda t:'#%02X%02X%02X'%t
def ink(rgb):
    h,l,s=hls(rgb)
    if l>.72: return None                      # light text stays
    if s<.28 or l<.2: return '#F2F6EE' if l<.32 else '#AEBBB2'
    if .2<h<.5: return '#BDEB62'               # brand greens
    return hx(rgbs(h,.74,min(1,s)))
def ground(rgb,a):
    h,l,s=hls(rgb)
    if l>.97 or (l>.88 and s<.35): return 'rgba(255,255,255,%.3g)'%(.07*(a if a<1 else 1))
    if l>.8: return 'rgba(%d,%d,%d,.16)'%rgbs(h,.6,min(1,s))
    return None
def line(rgb):
    h,l,s=hls(rgb); return 'rgba(255,255,255,.13)' if l>.7 else ('#BDEB62' if .2<h<.5 and l<.45 else None)
COL=re.compile(r'#[0-9A-Fa-f]{3,8}\b')
RG=re.compile(r'^rgba\((\d+), ?(\d+), ?(\d+), ?([\d.]+)\)( !important)?$')
out=[]
def rule(sel,body,wrap):
    if 'print' in wrap or re.search(r'proreport|\.pr-|\.deck|print|\.sidebar|\.side|\.lb(close|x)|lightbox|:root|@|\.login|#login|\.ms-hero|\.toast|\.svgi|\.ms-ring|\.ms-hbar|\.kpi-hero|\.trk\b',sel): return
    d=[]
    decls=[x.split(':',1) for x in re.split(r';(?![^(]*\))',body) if ':' in x]
    m={k.strip():v.strip() for k,v in decls}
    bg=m.get('background',m.get('background-color',''))
    bc=COL.findall(bg); solid=len(bc)==1 and 'gradient' not in bg and 'url' not in bg
    dark=False; brand=bool(re.search(r'var\(--(brand-primary|p-g[5-9]|p-green|green(-deep|-dark)?|teal|accent)\)',bg)) and 'gradient' not in bg
    if solid:
        rgb,a=parse(bc[0]); h,l,s=hls(rgb)
        if l<.42 and .22<h<.5 and s>.25: brand=True; d.append('background:#BDEB62')
        elif l<.72: dark=True
        else:
            g=ground(rgb,a)
            if g: d.append('background:'+g)
    elif bc and 'gradient' in bg and 'url' not in bg and all(hls(parse(c)[0])[1]>.8 for c in bc): d.append('background:rgba(255,255,255,.07)')
    elif bc: dark=True
    w=RG.match(bg)
    if w and min(map(int,w.groups()[:3]))>200 and float(w[4])>.4: d.append('background:rgba(255,255,255,.08)')
    for k in('color','fill','stroke'):
        v=m.get(k,''); c=COL.findall(v)
        if len(c)!=1 or v.strip()!=c[0] and not v.endswith('!important'): continue
        rgb,_=parse(c[0])
        if brand and k=='color': d.append(k+':#14271B')
        elif not dark:
            n=ink(rgb)
            if n: d.append(k+':'+n)
    for k,v in m.items():
        if k.startswith('border') and 'radius' not in k:
            c=COL.findall(v)
            if len(c)==1:
                n=line(parse(c[0])[0])
                if n: d.append(k+':'+v.replace(c[0],n).replace('!important','').strip())
    imp={k for k,v in m.items() if '!important' in v}
    d=[x+' !important' if x.split(':')[0] in imp else x for x in d]
    if d:
        sel=','.join(':root[data-look="night"] '+s.strip() for s in re.split(r',(?![^(]*\))',sel) if s.strip())
        t=sel+'{'+';'.join(d)+'}'
        out.append(wrap+'{'+t+'}' if wrap else t)
def walk(t,wrap=''):
    p=0
    while True:
        q=t.find('{',p)
        if q<0: return
        sel=t[p:q].strip(); n=1; r=q+1
        while n: n+= {'{':1,'}':-1}.get(t[r],0); r+=1
        body=t[q+1:r-1]
        if sel.startswith('@media'): walk(body,sel)
        elif not sel.startswith('@'): rule(sel,body,wrap)
        p=r
walk(css)
roots=''.join(re.findall(r':root\{([^}]*)\}',css.split('@media (prefers')[0])[:2] if False else [m for m in re.findall(r'(?m)^  :root\{([^}]*)\}',css)])
DAYT=';'.join(x.strip() for x in roots.split(';') if x.strip().startswith('--') and re.search(r'#|rgba|var\(',x) )
TOK=open('scripts/night-tokens.css').read()
TOK+='  /* the printed report and the photo viewer stay as they are by day */\n  :root[data-look="night"] #proreport{color-scheme:light;'+DAYT+'; color:var(--text-primary);}\n'
nl=A+' — written by a script from the rules above: the night look (data-look on <html>) */\n'+TOK+'\n'.join('  '+x for x in out)+'\n  '+B+'\n'
open('www/index.html','w').write(src[:e]+nl+src[e:]); print(len(out),len(nl))
