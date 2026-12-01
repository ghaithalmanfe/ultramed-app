// The month just closed on the main screen (v131, the owner's report of 1 Dec: "on the first day of the month I can no
// longer see last month on the main screen — it only asks me to upload the new month's data, and everything of last
// month disappears"). While the running month has no sales figure of the view's people, a card keeps the month just
// closed on the home — its final figure against its own target, each person, the verdict in a closed month's words —
// and opens its whole screen: every card drawn for that month by the same code paths (execDashboard for the month,
// monthAchievement as of its last day, its own DSR target), "Back to this month" on a phone too, the Month reports
// opening it as well. Red on 8ccbb07 (no such card, no such view). Invented data (fixtures/main-screen-data.js), a fixed
// clock, a fake cloud, no network.
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const { WWW, launchOpts, blockFirebase } = require('./_env.js');
const D = require('./fixtures/main-screen-data.js');
const { G, M, R, seed, filePeriods, setFiles } = D;
const PORT = 8314;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const f = path.join(WWW, req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0]);
  fs.readFile(f, (e, d) => { if(e){ res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'text/plain' }); res.end(d); });
});
const results = []; let failed = 0;
function check(name, ok, info){ results.push((ok ? '✅' : '❌') + ' ' + name + (info !== undefined ? '  → ' + JSON.stringify(info).slice(0, 600) : '')); if(!ok) failed++; }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const near = (a, b) => a != null && b != null && Math.abs(a - b) < 0.011;

(async () => {
  await new Promise(r => server.listen(PORT, r));
  const browser = await chromium.launch(launchOpts());
  const cloud = {}; let writes = [];
  const api = {
    get: async k => k in cloud ? cloud[k] : null,
    set: async (k, v) => { writes.push(k); cloud[k] = v; return true; },
    del: async k => { writes.push('-' + k); delete cloud[k]; return true; },
    list: async p => Object.keys(cloud).filter(k => k.startsWith(p)),
    setMany: async entries => { entries.forEach(([k, v]) => { writes.push(k); cloud[k] = v; }); return true; },
  };
  const errors = [];
  let ctx = null, page = null;
  const boot = async (who, role, w, h, opts) => {
    opts = opts || {};
    if(ctx) await ctx.close();
    const phone = w < 600;
    ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone });
    await blockFirebase(ctx);
    await ctx.route(u => !/^(http:\/\/localhost[:/]|data:|blob:)/.test(u.href), r => r.abort());   // no network
    page = await ctx.newPage();
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if(m.type() === 'error' && !/gstatic|firebase|net::ERR/i.test(m.text())) errors.push('console: ' + m.text()); });
    page.on('dialog', d => d.dismiss().catch(() => {}));
    await page.exposeFunction('__cGet', api.get); await page.exposeFunction('__cSet', api.set);
    await page.exposeFunction('__cDel', api.del); await page.exposeFunction('__cList', api.list);
    await page.exposeFunction('__cSetMany', api.setMany);
    await page.addInitScript(({ lang, now }) => {
      try{ localStorage.setItem('ultramed_lang', lang || 'en'); }catch(e){}
      window.storage = {
        get: async k => { const v = await window.__cGet(k); return v == null ? null : { value: v }; },
        set: async (k, v) => window.__cSet(k, v), setMany: async e => window.__cSetMany(e),
        delete: async k => window.__cDel(k), list: async p => ({ keys: await window.__cList(p) }),
      };
      const off = new Date(now).getTime() - Date.now();
      const _D = Date; class FakeDate extends _D { constructor(...a){ if(a.length === 0) super(_D.now() + off); else super(...a); } static now(){ return _D.now() + off; } static parse(s){ return _D.parse(s); } static UTC(...a){ return _D.UTC(...a); } } window.Date = FakeDate;
    }, { lang: opts.lang, now: opts.now || '2026-11-01T10:00:00' });
    await page.goto(`http://localhost:${PORT}/index.html`); await sleep(250);
    await page.evaluate(async ({ who, role }) => { await selectUser(who, role); }, { who, role });
    await sleep(300); await page.evaluate(() => msWhenReady()); await sleep(150);
  };
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const act = (fn, arg) => page.evaluate(fn, arg).catch(e => { errors.push('a tap threw: ' + String(e && e.message || e).split('\n')[0]); return null; });
  const ready = () => ev(() => msWhenReady().then(() => true));
  const txt = s => ev(s => { const e = document.querySelector(s); return e ? (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim() : ''; }, s);
  const val = (k, scope) => ev(({ k, scope }) => { const e = document.querySelector(`${scope || '#view-today'} [data-ms="${k}"]`); return e ? (e.dataset.value === '' ? null : (isNaN(Number(e.dataset.value)) ? e.dataset.value : Number(e.dataset.value))) : undefined; }, { k, scope });
  const shownPrev = () => ev(() => { const e = document.getElementById('msPrev'); return !!e && e.style.display !== 'none' && !!e.querySelector('.ms-prev'); });
  const dash = o => ev(o => { const x = UMCore.execDashboard(digestData(), o); return { pct: x.achievement.pct, achieved: x.achievement.achieved, target: x.achievement.target, remaining: x.remaining, perDay: x.perDay.amount,
    closed: x.perDay.closed, visits: x.visits ? x.visits.count : null, orders: x.orders ? x.orders.count : null, growth: x.sameDays && x.sameDays.measured && x.sameDays.growth != null ? Math.round(x.sameDays.growth * 100) : null,
    people: x.achievement.people, byPerson: (x.byPerson || []).map(b => ({ rep: b.rep, amount: b.amount, target: b.target, pct: b.pct })) }; }, o);
  // each person's month figure as of the month's last day and that month's own target (Month by month's and the month report's)
  const closedFig = (rep, month) => ev(({ rep, month }) => { const d = Object.assign({}, digestData(), { today: monthEndOf(month) }), a = UMCore.monthAchievement(rep, d), t = UMCore.targetOf({ targets, today: todayStr() }, rep, month) || {};
    return { amount: a.amount, asOf: a.asOf, basis: a.basis, goal: t.revenue > 0 ? t.revenue : null }; }, { rep, month });
  const english = (sel) => ev((sel) => {
    const root = document.querySelector(sel || '#view-today'), left = [];
    if(!root) return ['(no such part on the screen: ' + sel + ')'];
    const ok = t => !/[A-Za-z]/.test(t.replace(/\b(?:ERP|DSR|KPI|[ABC])\b/g, ''));
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for(let n = walk.nextNode(); n; n = walk.nextNode()){
      const t = n.nodeValue.trim(), p = n.parentElement;
      if(!t || !p || p.closest('[dir="auto"], [data-notr], script, style') || p.closest('[style*="display: none"], [style*="display:none"], [hidden]')) continue;
      if(!ok(t)) left.push(t);
    }
    root.querySelectorAll('[aria-label],[placeholder],[title]').forEach(el => ['aria-label', 'placeholder', 'title'].forEach(a => { const v = el.getAttribute(a); if(v && !ok(v)) left.push(a + '=' + v); }));
    return [...new Set(left)];
  }, sel);
  // October's file covers the whole month (its lines run to 8 Oct in the invented data; the file reaches 31 Oct); no November file
  const octFull = () => { const P = filePeriods(); P.find(p => p.id === 'f2026-10').to = '2026-10-31'; setFiles(cloud, P); };

  // ======================= 1 November, the supervisor: the card of October =======================
  seed(cloud); octFull();
  await boot(G, 'supervisor', 1440, 900);
  const reps = await ev(() => REPS.slice());
  const oct = await dash({ rep: 'all', reps, month: '2026-10' });
  check('L1 1 Nov, no November sales file: the home keeps October on screen — a card of the month just closed', await shownPrev() && (await val('prev-month')) === '2026-10', await txt('#msPrev'));
  check('L1b … its figure is October\'s own: the % of the target, the amount and the target are execDashboard\'s for October (each person as of 31 Oct, October\'s DSR target)',
    (await val('prev-pct')) === oct.pct && near(await val('prev-sales'), oct.achieved) && near(await val('prev-goal'), oct.target), { card: [await val('prev-pct'), await val('prev-sales'), await val('prev-goal')], oct });
  const pv = await txt('#msPrev');
  check('L1c … in a closed month\'s words: "Target reached" or "Target not reached", never a pace word ("On pace", "Behind pace", "Ahead of pace")',
    /Target (not )?reached/.test(pv) && !/On pace|Behind pace|Ahead of pace/.test(pv), pv);
  check('L1d … each person of the team named with her own % of October', reps.every(r => pv.includes(r)), pv);
  check('L1e … and the running month still says it has no sales file (the November cards keep their words)', /No ERP sales file for this month yet/.test(await txt('#msSales')), (await txt('#msSales')).slice(0, 200));

  // ======================= "Show it on this screen": October's whole screen =======================
  writes = [];
  await act(() => { const b = [...document.querySelectorAll('#msPrev button')].find(x => /Show it on this screen/.test(x.textContent)); b.click(); }); await ready(); await sleep(200);
  const view = await ev(() => { const v = msView(); return { month: v.month, closed: v.closed }; });
  check('L2 the button opens October\'s screen: the view is the month just closed, the chip says so with the way back, the card of it is gone',
    view.closed && view.month === '2026-10' && (await val('viewing-month')) === '2026-10' && /Back to this month/.test(await txt('#msWhose')) && !(await shownPrev()), { view, chip: await txt('#msWhose') });
  const hero = { sales: await val('sales', '#msSales'), of: await val('of-target', '#msSales'), ach: await val('achievement', '#msSales'), rem: await val('remaining', '#msSales'), perday: await val('perday', '#msSales') };
  check('L2b … the target card is October\'s, the very figures of execDashboard for October: achieved, target, %, remaining',
    near(hero.sales, oct.achieved) && near(hero.of, oct.target) && hero.ach === oct.pct && near(hero.rem, oct.remaining), { hero, oct });
  const heroTx = await txt('#msSales');
  check('L2c … a month that is over has nothing to divide by: no amount a working day, "The month is over" instead of the working days left',
    hero.perday === null && oct.perDay === null && oct.closed === true && /The month is over/.test(heroTx) && !/Work Days? Left/.test(heroTx), heroTx.slice(0, 300));
  const lb = await ev(() => [...document.querySelectorAll('#targetCard .ms-person.ms-lb')].map(e => ({ r: e.dataset.person, s: e.querySelector('.det .s') ? e.querySelector('.det .s').textContent.replace(/\s+/g, ' ').trim() : '' })));
  const figs = {}; for(const r of reps) figs[r] = await closedFig(r, '2026-10');
  check('L3 the leaderboard is October\'s: each row\'s % and amount = her month figure as of 31 Oct against October\'s own target',
    lb.length === reps.length && lb.every(x => { const f = figs[x.r]; if(!f || !f.goal) return true; const pct = Math.round(f.amount / f.goal * 100); return x.s.includes(pct + '%') && x.s.includes(f.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })); }), { lb, figs });
  check('L3b … in a closed month\'s words, never a pace word', lb.every(x => /Target (not )?reached|Not final|no sales figure|no sales target/.test(x.s) && !/On pace|Behind pace|Ahead of pace/.test(x.s)), lb.map(x => x.s));
  const team = await txt('#targetCard .ms-person.team');
  check('L3c … the Team line too', /Target (not )?reached|Not final/.test(team) && !/On pace|Behind pace|Ahead of pace/.test(team), team);
  check('L4 the figure cards are October\'s: its field visits, the orders logged in the app in it (never called sales), its sales against September',
    (await val('month-visits', '#msKpis')) === oct.visits && (await val('month-orders', '#msKpis')) === oct.orders && (await val('month-growth', '#msKpis')) === oct.growth && /not invoiced sales/.test(await txt('#msKpis')),
    { visits: [await val('month-visits', '#msKpis'), oct.visits], orders: [await val('month-orders', '#msKpis'), oct.orders], growth: [await val('month-growth', '#msKpis'), oct.growth] });
  const st = await txt('#msStatus');
  check('L4b the pace card gives the verdict and opens October\'s report', /Target (not )?reached|Not final/.test(st) && !/On pace|Behind pace|Ahead of pace/.test(st) && /View detailed report/.test(st), st);
  const wk = await ev(() => { const b = document.querySelector('#msChart rect.bar.cur'); return b ? Number(b.dataset.v) : null; });
  check('L4c Sales Performance draws October\'s weeks: its last bar is October\'s figure', near(wk, oct.achieved), { wk, oct: oct.achieved });
  check('L4d nothing about acting now on a month that is over: no "customers to act on", no forecast, no "this week"',
    !/Customers to act on|Forecast|This week/.test(await txt('#msGrid')), '');
  // the ⓘ of the target card: no amount a working day for a month that is over
  const howS = await act(() => { msHow('sales'); const t = document.getElementById('modalInner').innerText.replace(/\s+/g, ' '); closeModal(); return t; });
  check('L4e the target card\'s ⓘ: the month is over — no "Needed per working day", no forecast; compared with the month before', /The month is over/.test(howS || '') && !/Needed per working day|Forecast for the month/.test(howS || '') && /Against the month before/.test(howS || ''), (howS || '').slice(0, 300));

  // ======================= a person's screen of October (from her leaderboard row) =======================
  await act(() => msOpenPerson('Mariam')); await ready(); await sleep(150);
  const om = await dash({ rep: M, reps: [M], month: '2026-10' });
  const kM = await ev(() => { const r = kpiRange('last'), d = Object.assign({}, digestData(), { today: todayStr() }); return UMCore.kpiScorecard(d, { rep: 'Mariam', from: r.from, to: r.to, settings: kpiSettings(), rows: UMCore.erpAttributedRows(digestData()) }).total; });
  const mV = await ev(() => { const v = msView(); return { month: v.month, closed: v.closed, rep: v.rep }; });
  check('L5 Mariam\'s screen opened from October\'s leaderboard stays on October, her own figures (execDashboard for her, October)',
    mV.closed && mV.month === '2026-10' && mV.rep === M && near(await val('sales', '#targetCard'), om.achieved) && (await val('achievement', '#targetCard')) === om.pct, { mV, sales: await val('sales', '#targetCard'), om });
  check('L5b … her KPI card is More → KPI scorecard → Last month (the very call)', (await val('kpi', '#msKpis')) === kM, { card: await val('kpi', '#msKpis'), kM });
  check('L5c … both ways back are there: to this month and to the team', /Back to this month/.test(await txt('#msWhose')) && /Back to the team/.test(await txt('#msWhose')), await txt('#msWhose'));
  await act(() => msOpenPerson(null)); await ready(); await sleep(120);

  // ======================= back to this month =======================
  await act(() => { const b = [...document.querySelectorAll('#msWhose button')].find(x => /Back to this month/.test(x.textContent)); b.click(); }); await ready(); await sleep(150);
  const back = await ev(() => { const v = msView(); return { month: v.month, closed: v.closed }; });
  check('L6 "Back to this month": November again — its words, the card of October again, no chip of a month',
    !back.closed && back.month === '2026-11' && /No ERP sales file for this month yet/.test(await txt('#msSales')) && await shownPrev() && (await val('viewing-month')) === undefined, back);
  check('L6b viewing wrote nothing to the cloud', writes.filter(k => !/^snap_|^auditLog/.test(k)).length === 0, writes);

  // ======================= the Month reports open it as well =======================
  await act(() => openMonthReports()); await sleep(150);
  const mr = await txt('#modalInner');
  check('L7 Month reports: "Show on the main screen: October 2026" at the top', /Show on the main screen: October 2026/.test(mr), mr.slice(0, 260));
  await act(() => document.querySelector('#modalInner [data-ms="show-prev"]').click()); await ready(); await sleep(150);
  check('L7b … it opens October on the main screen', await ev(() => msView().closed && msView().month === '2026-10'), '');

  // ======================= Arabic: the card and October's screen =======================
  await boot(G, 'supervisor', 1440, 900, { lang: 'ar' });
  const arCard = await english('#msPrev');
  check('L8 Arabic: the card of the month just closed has no English left', await shownPrev() && arCard.length === 0, arCard);
  await act(() => msShowMonth(msPrevMonth())); await ready(); await sleep(200);
  const arView = await english('#view-today');
  check('L8b Arabic: October\'s whole screen has no English left (its chip, its cards, its words)', arView.length === 0, arView.slice(0, 20));
  check('L8c Arabic: a month that is over says it in the team\'s words (انتهى الشهر، لم يتحقق / تحقق المستهدف)', /انتهى الشهر/.test(await txt('#msSales')) && /(تحقق|لم يتحقق) المستهدف|غير نهائي/.test(await txt('#msStatus')), [(await txt('#msSales')).slice(0, 120), await txt('#msStatus')]);

  // ======================= a rep's phone on 1 November =======================
  await boot(M, 'rep', 390, 844);
  const rCard = await txt('#msPrev'), rFig = await closedFig(M, '2026-10');
  check('L9 Mariam\'s phone on 1 Nov: her card of October, her own % — no one else\'s name or figure', await shownPrev() && (await val('prev-pct')) === Math.round(rFig.amount / rFig.goal * 100) && !rCard.includes(R) && !rCard.includes(G), { rCard, rFig });
  await act(() => { const b = [...document.querySelectorAll('#msPrev button')].find(x => /Show it on this screen/.test(x.textContent)); b.click(); }); await ready(); await sleep(200);
  const chipVisible = await ev(() => { const e = document.querySelector('#msWhose .ms-vmon'); if(!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  check('L9b … her October screen on the phone, the chip with "Back to this month" visible there', chipVisible && (await ev(() => msView().closed)), '');
  const tiny = await ev(() => [...document.querySelectorAll('#msWhose button, #msPrev button')].filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.height < 44 && !getComputedStyle(b, '::after').content.includes('"')); }).map(b => b.textContent.trim()));
  check('L9c … its buttons are thumb targets (44 px, or a larger hit area)', tiny.length === 0, tiny);

  // ======================= the card only while the running month has no sales figure =======================
  seed(cloud);
  await boot(G, 'supervisor', 1440, 900, { now: '2026-10-08T10:00:00' });
  check('L10 8 Oct with October\'s file: no card of September — the running month has its figure', !(await shownPrev()), await txt('#msPrev'));

  // ======================= October\'s files stop on 20 Oct: not final =======================
  seed(cloud); { const P = filePeriods(); P.find(p => p.id === 'f2026-10').to = '2026-10-20'; setFiles(cloud, P); }
  await boot(G, 'supervisor', 1440, 900);
  const part = await txt('#msPrev'), pState = await val('prev-state');
  check('L11 October\'s files stop on 20 Oct: the card never says "Target not reached" — not final (its last days may hold sales), unless the target is already reached',
    pState === 'partial' || pState === 'reached', { pState, part });
  check('L11b … and says where the files stop', /Sales files of the month just closed to/.test(part), part);

  // ======================= a choice of a month that is no longer the month just closed falls back =======================
  await act(() => { _msMon = '2026-09'; renderToday(); }); await ready();
  check('L12 a month two back (the day moved on) is never shown as "the month just closed": the running month comes back', await ev(() => !msView().closed && msView().month === '2026-11'), '');

  check('L13 no page errors', errors.length === 0, errors.slice(0, 5));
  await ctx.close(); await browser.close(); server.close();
  console.log(results.join('\n'));
  console.log(failed ? `\n${failed} CHECK(S) FAILED` : '\nALL CHECKS PASSED');   // the words tests/e2e/run-all.js reads
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
