// An Arabic screen is Arabic: every step of the sweep opened in Arabic by the supervisor, and no English sentence or
// label left on it. What stays in English on purpose is left out: clinics', doctors' and people's names, products and
// brands, what a person typed (notes, requests, captions), file and system names (ERP, DSR, Excel…), and the printed
// report, which has its own language button. If a new text ships with no Arabic in js/i18n.js, this harness is red.
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const { STEPS } = require('./tools/sweep-steps.js');
const { WWW, launchOpts, blockFirebase } = require('./_env.js');
const { G, seed } = require('./fixtures/main-screen-data.js');
const PORT = 8488;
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
  for(const [who, role] of [[G, 'supervisor'], ['Mariam', 'rep']]){
    seed(cloud, {});
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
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
    }, { lang: 'ar', staff: cloud.staff });
    await page.goto(`http://localhost:${PORT}/index.html`);
    await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
    await sleep(300);
    await page.evaluate(async ({ who, role }) => { await selectUser(who, role); }, { who, role }); await sleep(1500);
    const left = new Map(), latinNames = new Set(); let opened = 0;
    for(const s of STEPS.filter(x => !x.gate && !/pro-report|lightbox|product-detail|^chat|^memories/.test(x.name))){
      const js = (s.pre || '') + ";document.querySelectorAll('.lightbox').forEach(l => l.classList.remove('show')); try{ hideProReport(); }catch(e){} try{ closeModal(); }catch(e){};" + (s.js || `switchView('${s.view}')`);
      await page.evaluate(async c => { try{ const r = (0, eval)(c); if(r && r.then) await r; }catch(e){} }, js); await sleep(Math.max(350, s.wait || 0));
      opened++;
      (await page.evaluate(() => {   // a team name alone or beside Arabic words (v144); inside a longer Latin name it is data
        const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while(w.nextNode()){ const e = w.currentNode.parentElement; if(!e || /^(SCRIPT|STYLE|TEXTAREA)$/.test(e.tagName) || !e.getClientRects().length) continue;
          const t = w.currentNode.data.replace(/\s+/g, ' ').replace(/«[^»]*»/g, '«»').trim();   // «…»: words to type in a file, as they are typed
          if(/(^|[^A-Za-z.' ] ?)(Mariam|Renova|Dr\. Ghaith)(?! ?[A-Za-z])/.test(t)) out.push(t.slice(0, 90)); }
        return out;
      })).forEach(t => latinNames.add(s.name + ': ' + t));
      (await page.evaluate(() => {
        const names = []; const add = x => { if(x && String(x).length > 1) names.push(String(x)); };
        clinics.forEach(c => { add(c.name); add(c.name.slice(0, 9)); add(c.contact); add(c.area); add(c.notes); (c.doctors || []).forEach(d => { add(d.name); add(d.notes); }); });
        visits.forEach(v => { add(v.notes); (v.contacts || []).forEach(p => add(p.name)); });
        tasks.forEach(t => add(t.text)); events.forEach(e => { add(e.title); add(e.text); add(e.notes); add(e.brand); });
        products.forEach(p => { add(p.name); add(p.brand); add(p.cat); (p.tags || []).forEach(add); }); REPS.forEach(add);
        names.sort((a, b) => b.length - a.length);
        const sys = /\b(ERP|DSR|CSV|Excel|xlsx|PDF|UltraMed|WhatsApp|Google|Maps|Instagram|VIP|SKU|KPI|GPS|PowerPoint|JSON|Firebase|iPhone|Safari|Chrome|Android|Fatoorah|Drive|Curaprox|Intensiv|Ortho|Strips?|Waterpik|TePe|Philips|Sonicare|ProtectiveClean|Beverly|Hills|Formula|Perfect|White|Rep|Owner|Ghaith|Example|Sample|SINV\S*|New|Perio|Plus|Swingle|Handpiece|Zoom|Kit|fast moving products|prescription|Lamia|Asked for the new brush catalogue; bring samples next time)\b/gi;
        const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while(w.nextNode()){
          const e = w.currentNode.parentElement; if(!e || /^(SCRIPT|STYLE|OPTION|TEXTAREA)$/.test(e.tagName) || e.closest('[data-notr], .memory-card, .mem-card') || !e.getClientRects().length) continue;
          const raw = w.currentNode.data.replace(/\s+/g, ' ').trim(); if(!/[A-Za-z]{3}/.test(raw)) continue;
          let x = raw; for(const n of names) if(x.includes(n)) x = x.split(n).join(' ');
          x = x.replace(/https?:\S+|\S+@\S+/g, ' ').replace(sys, ' ');
          if(/[A-Za-z]{3}/.test(x)) out.push(raw.slice(0, 120));
        }
        return out;
      })).forEach(t => { if(!left.has(t)) left.set(t, s.name); });
    }
    check(`${opened} screens opened in Arabic by the ${role}: no English sentence or label left on any of them`, opened > 50 && left.size === 0, [...left].map(([t, n]) => n + ': ' + t));
    check(`the team's names are Arabic on every screen of the ${role}`, latinNames.size === 0, [...latinNames]);
    // the tags inside a clinic's name line, which the translator leaves alone
    const tags = await page.evaluate(() => { closeModal(); visits.push({ id: 'zz1', ts: Date.now(), date: todayStr(), rep: 'Mariam', clinicId: clinics[0].id, orderOnly: true, orderTaken: true, orderTotal: 5, products: [], contacts: [] }); openVisitLog(); return [...document.querySelectorAll('.clinic-name .rep-tag')].map(x => x.textContent); });
    check('the visit log: a phone order\'s tag is in Arabic too', tags.length > 0 && tags.every(t => !/[A-Za-z]{3}/.test(t)), [...new Set(tags)]);
    // one word for one thing
    const D = await page.evaluate(() => ['target', 'Orders taken', 'Behind pace', 'Sales Rep'].map(x => UMI18N.tr(x)));
    check('sales words: target = تارغت, order = أوردر, a rep = مندوب', /تارغت/.test(D[0]) && /أوردر/.test(D[1]) && /تارغت/.test(D[2]) && /مندوب(?!ة)/.test(D[3]), D);
    check('no page error', errors.length === 0, errors);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(results.join('\n')); console.log(failed ? failed + ' CHECK(S) FAILED' : 'ALL CHECKS PASSED'); process.exit(failed ? 1 : 0);
})().catch(e => { console.log(results.join('\n')); console.log('HARNESS ERROR ' + e.message); process.exit(1); });
