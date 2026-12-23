// One number, one value: the same figure read off every screen that shows it, for the running month and for each of
// the 12 months of data, the whole team and each person, must be the same to the fils — and equal to the sum of the
// invented invoice lines and visits themselves (counted here on their own, not by the app's code). Months run from the
// 1st to their last day. If a change makes two screens disagree, this harness is red and the change does not ship.
// A year of visits, two visits to one clinic on one day, a double tap, a joint visit and a phone order included.
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const { WWW, launchOpts, blockFirebase } = require('./_env.js');
const { G, M, R, SM, MONTHS, files, seed } = require('./fixtures/main-screen-data.js');
const PORT = 8316;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const f = path.join(WWW, u === '/' ? 'index.html' : u);
  if(!f.startsWith(WWW)){ res.writeHead(403); res.end(); return; }
  fs.readFile(f, (e, d) => { if(e){ res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(d); });
});
const results = []; let failed = 0;
function check(name, ok, info){ results.push((ok ? '✅' : '❌') + ' ' + name + (info !== undefined ? '  → ' + JSON.stringify(info).slice(0, 1600) : '')); if(!ok) failed++; }
const sleep = ms => new Promise(r => setTimeout(r, ms));


const cents = x => Math.round(Number(String(x).replace(/[^0-9.-]/g, '')) * 1000);
const PPL = [G, M, R];

// amounts to the fils in every month: 3 screens rounding to 2 decimals would not agree with the lines
files.forEach((f, i) => f.rows.slice(0, 7).forEach((r, k) => { const x = (((i * 7 + k * 13) % 9) + 1) / 1000; r[5] = Math.round((r[5] + x) * 1000) / 1000; r[6] = Math.round((r[6] + x) * 1000) / 1000; }));

(async () => {
  await new Promise(r => server.listen(PORT, r));
  const browser = await chromium.launch(launchOpts());
  const cloud = {};
  const api = {
    get: async k => k in cloud ? cloud[k] : null, set: async (k, v) => { cloud[k] = v; return true; },
    setMany: async e => { e.forEach(([k, v]) => { cloud[k] = v; }); return true; }, del: async k => { delete cloud[k]; return true; },
    list: async p => Object.keys(cloud).filter(k => k.startsWith(p)),
  };
  // the truth of the sales, from the lines: [date, document, 0, product, qty, net, net, 0, salesman, …]
  const sold = {}; files.forEach(f => { sold[f.m] = { all: 0 }; PPL.forEach(p => { sold[f.m][p] = 0; });
    f.rows.forEach(r => { const p = PPL.find(x => SM[x] === r[8]), c = Math.round(r[5] * 1000); sold[f.m][p] += c; sold[f.m].all += c; }); });
  const T = new Date('2026-10-07T12:00:00').getTime();
  const v = (id, ts, o) => Object.assign({ id, ts, date: '2026-10-07', rep: M, clinicId: 'm1', clinicName: 'Harbor Sample Dental Clinic', products: [], notes: '', contacts: [{ name: 'Dr. X', role: 'Dentist' }] }, o);
  const extraVisits = [v('n1', T), v('n2', T + 4000), v('n3', T + 4 * 3600000), v('n4', T, { rep: R, clinicId: 'r1', orderOnly: true, orderTaken: true, orderTotal: 50 })];
  for(const [who, role] of [[G, 'supervisor'], [M, 'rep']]){
    seed(cloud, { yearVisits: true, jointRenovaMariam: true, extraVisits });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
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
    }, { lang: 'en', staff: cloud.staff });
    await page.goto(`http://localhost:${PORT}/index.html`);
    await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
    await sleep(300);
    await page.evaluate(async ({ who, role }) => { await selectUser(who, role); }, { who, role }); await sleep(1500);
    const sup = role === 'supervisor', me = sup ? 'all' : who, tag = sup ? 'supervisor' : 'rep';
    const js = code => page.evaluate(async c => { const r = (0, eval)(c); return r && typeof r.then === 'function' ? await r : r; }, code);
    // the pieces of text of a screen, in order
    const words = sel => page.evaluate(s => { const o = [], el = document.querySelector(s); if(!el) return o; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while(w.nextNode()){ const x = w.currentNode.data.replace(/\s+/g, ' ').trim(); if(x && !/^(STYLE|SCRIPT)$/.test(w.currentNode.parentElement.tagName)) o.push(x); } return o; }, sel);
    const near = (t, label, d) => { const i = t.findIndex(x => typeof label === 'string' ? x === label : label.test(x)); return i < 0 ? undefined : t[i + d]; };
    const text = id => page.evaluate(i => document.getElementById(i).textContent, id);

    // the truth of the visits, from the records the app was given
    const recs = await js('visits.map(v => ({ id: v.id, ts: v.ts, date: v.date, rep: v.rep, withReps: UMCore.visitWith(v), clinicId: v.clinicId, order: !!v.orderTaken, total: v.orderTotal || 0, remote: !!(v.orderOnly || v.callOnly) }))');
    const truth = m => { const all = recs.filter(x => x.date.startsWith(m)), month = all.filter(x => sup || x.rep === who), one = x => !x.remote && x.id !== 'n2';
      const field = all.filter(x => one(x) && (sup || x.rep === who || x.withReps.includes(who))), led = month.filter(one);   // on a joint visit both were there; the order is its lead's
      return { visits: field.length, conv: led.length ? Math.round(led.filter(x => x.order).length / led.length * 100) : 0, logged: Math.round(month.reduce((s, x) => s + x.total, 0) * 1000), orders: month.filter(x => x.order).length }; };

    const ppl = await js('REPS'), personVisits = (m, p) => recs.filter(x => x.date.startsWith(m) && !x.remote && x.id !== 'n2' && (x.rep === p || x.withReps.includes(p))).length;
    // every month, the 1st to its last day
    const bad = [];
    for(const m of MONTHS){
      const t = truth(m), want = sold[m][me], put = (where, got, exp) => { if(got !== exp) bad.push([m, where, got, exp]); };
      await js(`closeModal(); switchView('reports'); if(!document.getElementById('repMonths').innerHTML) toggleReportCustom(); pickReportMonth('${m}')`);
      put('report sales', cents(await text('repRevenue')), want);
      put('report orders', +(await text('repOrders')), t.orders);
      put('report visits', +(await text('repVisits')), t.visits);
      if(sup){
        // one card per person and one for the team (v134: they were in four places)
        const cards = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#scorecards .score-card')].map(c => [c.dataset.rep, { sold: c.querySelector('[data-fig="sales"] .n').textContent, fn: [...c.querySelectorAll('.fn-r b')].map(b => +b.textContent), phone: +((c.querySelector('.fn-x') || { innerText: '' }).innerText.match(/\+(\d+) by phone/) || [0, 0])[1] }])));
        PPL.forEach(p => put('card sales ' + p, cents(cards[p].sold), sold[m][p]));
        put('team card visits', cards.team.fn[0], t.visits); put('team card orders', cards.team.fn[1] + cards.team.phone, t.orders); put('team card sales', cents(cards.team.sold), want);
        await js('showProReport()'); const pro = await words('#proreport');
        put('management report visits', +near(pro, 'Field visits', -1), t.visits);
        put('management report sales', cents(near(pro, /^Achieved sales/, -1)), want);
        const hist = await js(`monthCloseData('${m}').reduce((a, r) => a + (r.target || 0), 0)`);
        const tot = pro.indexOf('Total'); if(hist){ put('management report target', cents(pro[tot + 1]), hist * 1000); put('management report target table', cents(pro[tot + 2]), want); }
        await js(`hideProReport()`);
      }
      await js(`renderMonthClose('${m}')`); const close = await words('#modalSheet, .modal-sheet, #modalBody, .modal');
      const ach = close.map((x, i) => /Achieved \(ERP\)$/.test(x) && / KD$/.test(close[i + 1]) ? cents(close[i + 1]) : null).filter(x => x != null);
      put('month report sales', ach.reduce((a, b) => a + b, 0), want);
      put('month report visits', (await js(`monthCloseData('${m}').map(r => r.fieldVisits)`)).join(), (sup ? ppl : [who]).map(p => personVisits(m, p)).join());
      if(m < '2026-09') continue;   // the main screen shows the running month and the one before
      await js(`closeModal(); switchView('today'); msShowMonth('${m}')`); await js('msWhenReady()');
      const home = await words('#view-today');
      put('main screen sales', home.some(x => cents(x) === Math.round(want / 1000) * 1000 && /^[\d,]+$/.test(x)), true);
    }
    check(`${tag}: ${MONTHS.length} whole months — every screen shows the same sales, visits and orders, equal to the invoice lines and the visits`, !bad.length, bad.length ? bad.slice(0, 12) : MONTHS.map(m => [m, sold[m][me] / 1000, truth(m).visits]));

    // the running month, on every screen that shows it
    const N = '2026-10', t = truth(N), seen = {}, put = (name, where, val) => { (seen[name] = seen[name] || {})[where] = val; };
    put('sales', 'invoice lines', sold[N][me]); put('visits', 'records', t.visits); put('conversion', 'records', t.conv);
    await js(`closeModal(); switchView('today'); msShowMonth('${N}')`); await js('msWhenReady()'); let w = await words('#view-today');
    put('visits', 'main screen', sup ? +near(w, /^field visits?$/, -1) : parseInt((w.join(' ').match(/Visits (\d+) ?\/ ?\d+/) || [])[1])); put('conversion', 'main screen', parseInt(near(w, 'Conversion to an order', 1)));
    put('days left', 'main screen', parseInt(w.find(x => /Work Days? Left/.test(x))));
    if(sup) put('overdue', 'main screen', parseInt(w.find(x => /^\d+ overdue/.test(x))));
    await js(`switchView('reports'); setReportRange(30)`);
    put('sales', 'report', cents(await text('repRevenue'))); put('visits', 'report', +(await text('repVisits')));
    if(sup) put('overdue', 'report', +(await text('repOverdue')));
    // from visit to invoice: the visits of every other card, the orders of the conversion, never more invoices than orders
    const fn = await page.evaluate(() => [...document.querySelectorAll('#scorecards .fn-card:not([data-rep="team"])')].map(c => [c.dataset.rep, ...[...c.querySelectorAll('.fn-r b')].map(b => +b.textContent), (c.querySelector('.fn-x') || { innerText: '' }).innerText.replace(/\+\d+ by phone/, '').match(/\d+/g) || []]));
    const fnBad = fn.filter(([p, n, o, i, open]) => { const led = recs.filter(x => x.date.startsWith(N) && x.rep === p && !x.remote && x.id !== 'n2');
      return n !== personVisits(N, p) || o !== led.filter(x => x.order).length || i + open.reduce((a, x) => a + +x, 0) !== o; });
    check(`${tag}: from visit to invoice — each person's visits, orders, invoiced + waiting + not invoiced add up`, fn.length === (sup ? ppl.length : 1) && !fnBad.length, fn);
    await js(`setReportRange(9999)`); await js(`setReportRange(30)`);
    await js('openVisitLog(); setVisitLogRange && setVisitLogRange(30)').catch(() => {}); w = await words('#modalSheet, .modal-sheet, #modalBody, .modal');
    put('visits', 'visit log', +near(w, 'Field visits', 1));
    await js('closeModal(); openCoverageBoard(); setCovDays(30)'); w = await words('#modalSheet, .modal-sheet, #modalBody, .modal');
    put('sales', 'coverage', cents(near(w, 'Sales (ERP)', -1)));
    await js(`closeModal(); switchView('calendar'); calRangePreset('month')`); w = await words('#view-calendar');
    put('visits', 'calendar line', +(/^(\d+) visits, \d+ became orders$/.exec(await text('calHead')) || [])[1]);
    put('visits', 'calendar', +near(w, 'Visits', -1)); put('conversion', 'calendar', parseInt(near(w, 'Conversion', -1)));
    await js(`switchView('clanalysis')`); w = await words('#view-clanalysis');
    if(!sup){ await js(`_kpiRep = '${who}'; openKpiScorecard()`); const kp = await words('#modalSheet, .modal-sheet, #modalBody, .modal');
      put('visits', 'KPI scorecard', parseInt((kp.join(' ').match(/a day \((\d+) in/) || [])[1])); await js('closeModal()'); }
    put('days left', 'clinic analysis', parseInt(w.find(x => /working days? left/.test(x))));
    if(!sup) put('sales', 'clinic analysis', cents(near(w, 'ACHIEVED', -1) || near(w, /^Achieved$/i, -1)));
    if(sup){
      await js(`switchView('reports'); showProReport()`); w = await words('#proreport');
      put('sales', 'management report', cents(near(w, /^Achieved sales/, -1))); put('visits', 'management report', +near(w, 'Field visits', -1)); put('overdue', 'management report', +near(w, 'Overdue follow-ups', -1));
    }
    if(sup) for(const [days, name] of [[7, 'this week'], [90, 'this quarter'], [9999, 'all time']]){
      await js(`hideProReport(); switchView('reports'); setReportRange(${days})`); const kd = cents(await text('repRevenue')), n = +(await text('repVisits'));
      await js('showProReport()'); w = await words('#proreport');
      put('sales, ' + name, 'report', kd); put('sales, ' + name, 'management report', cents(near(w, /^Achieved sales/, -1)));
      put('visits, ' + name, 'report', n); put('visits, ' + name, 'management report', +near(w, 'Field visits', -1));
    }
    Object.keys(seen).forEach(k => { const vals = Object.values(seen[k]); check(`${tag}: ${/,/.test(k) ? '' : "this month's "}${k} — one value on ${vals.length} readings`, vals.length > 1 && vals.every(x => x === vals[0] && x === x), seen[k]); });
    check(`${tag}: no page error`, !errors.length, errors.length ? errors.slice(0, 5) : undefined);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(results.join('\n'));
  console.log(failed ? `\n${failed} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log(results.join('\n')); console.error('HARNESS ERROR', e); process.exit(1); });
