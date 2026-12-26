// The drawings and names a person looks at first (v144, the owner's "fix the look"): at night the day-by-day chart is
// readable and its key matches it, no amount lies on a line, a drawing never looks like a fall in Arabic, no date is cut
// off, a clinic's name is whole on a phone, the team's names are Arabic on Arabic screens, cards keep their gaps.
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const { WWW, launchOpts, blockFirebase } = require('./_env.js');
const { G, seed } = require('./fixtures/main-screen-data.js');
const PORT = 8317;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const f = path.join(WWW, u === '/' ? 'index.html' : u);
  if(!f.startsWith(WWW)){ res.writeHead(403); res.end(); return; }
  fs.readFile(f, (e, d) => { if(e){ res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(d); });
});
const results = []; let failed = 0;
function check(name, ok, info){ results.push((ok ? '✅' : '❌') + ' ' + name + (info !== undefined ? '  → ' + JSON.stringify(info).slice(0, 6000) : '')); if(!ok) failed++; }
const sleep = ms => new Promise(r => setTimeout(r, ms));


(async () => {
  await new Promise(r => server.listen(PORT, r));
  const browser = await chromium.launch(launchOpts());
  const cloud = {};
  const api = {
    get: async k => k in cloud ? cloud[k] : null, set: async (k, v) => { cloud[k] = v; return true; },
    setMany: async e => { e.forEach(([k, v]) => { cloud[k] = v; }); return true; }, del: async k => { delete cloud[k]; return true; },
    list: async p => Object.keys(cloud).filter(k => k.startsWith(p)),
  };
  for(const [lang, width] of [['ar', 1440], ['en', 1440], ['ar', 390]]){
    const who = G, role = 'supervisor', at = `${lang} ${width}: `, ar = lang === 'ar';
    seed(cloud, {});
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    await blockFirebase(ctx); await ctx.route(u => !/^(http:\/\/localhost[:/]|data:|blob:)/.test(u.href), r => r.abort());
    page.on('dialog', d => d.dismiss().catch(() => {}));
    await page.exposeFunction('__cGet', api.get); await page.exposeFunction('__cSet', api.set);
    await page.exposeFunction('__cDel', api.del); await page.exposeFunction('__cList', api.list); await page.exposeFunction('__cSetMany', api.setMany);
    await page.addInitScript(({ lang, staff }) => {
      try{ localStorage.setItem('ultramed_lang', lang); localStorage.setItem('ultramed_staff_cache', staff); }catch(e){}
      window.storage = { get: async k => { const v = await window.__cGet(k); return v == null ? null : { value: v }; }, set: async (k, v) => window.__cSet(k, v),
        setMany: async e => window.__cSetMany(e), delete: async k => window.__cDel(k), list: async p => ({ keys: await window.__cList(p) }) };
      const off = new Date('2026-10-08T10:00:00').getTime() - Date.now();
      const _D = Date; class FakeDate extends _D { constructor(...a){ if(a.length === 0) super(_D.now() + off); else super(...a); } static now(){ return _D.now() + off; } static parse(s){ return _D.parse(s); } static UTC(...a){ return _D.UTC(...a); } } window.Date = FakeDate;
    }, { lang, staff: cloud.staff });
    await page.goto(`http://localhost:${PORT}/index.html`);
    await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
    await sleep(300);
    await page.evaluate(async ({ who, role }) => { await selectUser(who, role); }, { who, role }); await sleep(1500);
    await page.evaluate(() => msWhenReady()); await sleep(400);
    if(width === 1440){
      const c = await page.evaluate(() => {
        const px = v => { const m = String(v).match(/[\d.]+/g).map(Number); return m.length > 3 ? m : [...m.slice(0, 3), 1]; };
        const bg = [28, 38, 34], lum = r => { const f = r.map(x => { x /= 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
        const con = v => { const p = px(v), over = [0, 1, 2].map(i => p[i] * p[3] + bg[i] * (1 - p[3])), a = lum(over), b = lum(bg); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
        const svg = document.querySelector('#msDaily svg[viewBox="0 0 640 236"]'), T = [...svg.querySelectorAll('text')], L = [...svg.querySelectorAll('line')].filter(l => l.getAttribute('y1') === l.getAttribute('y2'));
        const key = [...document.querySelectorAll('#msDaily .ms-keys i')].map(i => getComputedStyle(i)), draw = svg.querySelector('polyline');
        return { faint: T.map(t => [t.textContent, +con(getComputedStyle(t).fill).toFixed(1)]).filter(x => x[1] < 4.5),
          grid: Math.max(...L.map(l => con(getComputedStyle(l).stroke))),
          onLine: T.filter(t => t.classList.contains('ax')).filter(t => { const r = t.getBoundingClientRect(); return L.some(l => { const q = l.getBoundingClientRect(); return r.left < q.right - 1 && r.right > q.left + 1 && r.top < q.top && r.bottom > q.top; }); }).map(t => t.textContent),
          key: key[0].backgroundColor, drawn: getComputedStyle(draw).stroke, forecastKey: key[2] && key[2].backgroundColor,
          flipped: [...document.querySelectorAll('.ms-hdeco, .ms-spark')].filter(e => e.getClientRects().length && /matrix\(-1/.test(getComputedStyle(e).transform)).length };
      });
      check(at + 'every word and amount of the day-by-day chart is readable at night', c.faint.length === 0, c.faint);
      check(at + 'its lines stay behind the figures', c.grid < 2, c.grid);
      check(at + 'no amount lies on a line', c.onLine.length === 0, c.onLine);
      check(at + 'the key has the colour of what is drawn, and the forecast its own mark', c.key === c.drawn && c.forecastKey !== c.key, [c.key, c.drawn, c.forecastKey]);
      check(at + 'no small drawing is mirrored into a fall', c.flipped === 0, c.flipped);
    } else {
      const pad = await page.evaluate(() => { const c = document.getElementById('msNext'), r = c.getBoundingClientRect(); return Math.min(...[...c.querySelectorAll('.ms-ac')].map(a => { const q = a.getBoundingClientRect(); return Math.min(q.left - r.left, r.right - q.right); })); });
      check(at + 'the next actions keep clear of the card\'s edge', pad >= 12, pad);
    }
    await page.evaluate(() => switchView('reports')); await sleep(700);
    const t = await page.evaluate(() => { const s = document.querySelector('#chartsWrap svg[viewBox="0 0 320 125"]'), r = s.getBoundingClientRect(), T = [...s.querySelectorAll('text')], q = T.map(x => x.getBoundingClientRect()), a = document.getElementById('scorecards').getBoundingClientRect(), b = document.getElementById('chartsWrap').getBoundingClientRect();
      return { cut: T.filter((x, i) => q[i].left < r.left - 1 || q[i].right > r.right + 1).map(x => x.textContent), firstAtStart: document.documentElement.dir === 'rtl' ? q[0].left > q[q.length - 1].left : q[0].left < q[q.length - 1].left, gap: b.top - a.bottom,
        cards: [...document.querySelectorAll('#scorecards')].map(e => e.innerText).join(' '), chips: [...document.querySelectorAll('#view-reports .chip')].map(e => e.innerText).join(' '), coach: document.getElementById('coachCard').innerText }; });
    check(at + 'the trend: every date whole, the first one where reading starts', t.cut.length === 0 && t.firstAtStart, [t.cut, t.firstAtStart]);
    check(at + 'the person cards and the charts keep a gap', t.gap >= 10, t.gap);
    const latin = /Mariam|Renova|Dr\. Ghaith/;
    if(ar) check(at + 'Reports: the team\'s names are Arabic', /مريم/.test(t.chips) && !latin.test(t.chips + t.cards + t.coach), (t.chips + t.cards + t.coach).match(/.{0,30}(Mariam|Renova|Dr\. Ghaith).{0,20}/g));
    await page.evaluate(() => switchView('clinics')); await sleep(600);
    const cl = await page.evaluate(() => ({ n: document.querySelectorAll('#view-clinics .rank .rname').length, cut: [...document.querySelectorAll('#view-clinics .rank .rname')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent), text: document.getElementById('view-clinics').innerText }));
    check(at + 'a clinic\'s name in a ranking is whole', cl.n > 0 && cl.cut.length === 0, [cl.n, cl.cut]);
    if(ar) check(at + 'Clinics: the team\'s names are Arabic', !latin.test(cl.text), cl.text.match(/.{0,30}(Mariam|Renova|Dr\. Ghaith).{0,20}/g));
    // the person's chip is a choice, not its words: picked in Arabic, it stays picked and the visit is hers
    await page.evaluate(() => switchView('log')); await sleep(400);   // the screen's words are in its language by then
    const pick = await page.evaluate(() => { const chips = () => [...document.querySelectorAll('#logAsChips .chip')]; const i = chips().findIndex(c => /Mariam|مريم/.test(c.textContent)); chips()[i].click(); return { on: chips().map(c => c.classList.contains('on')), i, rep: logAsRep, text: chips()[i].textContent }; });
    check(at + 'Log a visit: the person tapped is the one marked and logged', pick.on[pick.i] && pick.on.filter(Boolean).length === 1 && pick.rep === 'Mariam' && (!ar || pick.text === 'مريم'), pick);
    if(ar){
      const kept = await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<span>Mariam Sample Clinic</span><span>Al Mariam</span>'; document.body.append(d); translateTree(d); const x = d.innerText || d.textContent; d.remove(); return x; });
      check(at + 'a clinic whose name holds a team name keeps it', /Mariam Sample Clinic/.test(kept) && /Al Mariam/.test(kept), kept);
    }
    if(ar){
      const typed = await page.evaluate(() => Object.keys(UMI18N.AR).filter(k => UMI18N.tr(k) !== UMI18N.AR[k]));
      check(at + 'a dictionary sentence is shown as written (a name to type in a file stays as it is typed)', typed.length === 0, typed.slice(0, 5));
    }
    check(at + 'no page error', errors.length === 0, errors);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(results.join('\n')); console.log(failed ? failed + ' CHECK(S) FAILED' : 'ALL CHECKS PASSED'); process.exit(failed ? 1 : 0);
})().catch(e => { console.log(results.join('\n')); console.log('HARNESS ERROR ' + e.message); process.exit(1); });
