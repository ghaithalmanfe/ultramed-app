// A joint visit with several colleagues, and an event over several days (v132, the owner's request of 3 Dec:
// "let me put a joint visit with Renova and Mariam together, not only one of them" and "a visit may not be a clinic —
// it may be attending an event for several days"; his answers: each day of an event counts as one visit; an event held
// with a clinic names the clinic, a general one is filled in by hand). Checks the visit form's colleagues (several, each
// credited), Edit visit, the event sheet (its days, who attended, a partner clinic or none, the dates refused), each
// event day counted as a field visit for everyone on it, the screens that name it (visit log, recent activity, calendar —
// Arabic too), editing and deleting one day or the whole event, a save the rules refuse, and an older record still
// counted. Red on 94e6942 (one colleague only, no event). Invented data (fixtures/main-screen-data.js), a fixed clock,
// a fake cloud, no network.
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const { WWW, launchOpts, blockFirebase } = require('./_env.js');
const D = require('./fixtures/main-screen-data.js');
const { G, M, R, seed } = D;
const PORT = 8315;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const f = path.join(WWW, req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0]);
  fs.readFile(f, (e, d) => { if(e){ res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'text/plain' }); res.end(d); });
});
const results = []; let failed = 0;
function check(name, ok, info){ results.push((ok ? '✅' : '❌') + ' ' + name + (info !== undefined ? '  → ' + JSON.stringify(info).slice(0, 600) : '')); if(!ok) failed++; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  await new Promise(r => server.listen(PORT, r));
  const browser = await chromium.launch(launchOpts());
  const cloud = {}; let deny = null;
  let lock = Promise.resolve();
  const api = {
    get: async k => k in cloud ? cloud[k] : null,
    set: async (k, v) => { if(deny && deny.test(k)) return { __err: 'permission-denied' }; cloud[k] = v; return true; },
    del: async k => { if(deny && deny.test(k)) return { __err: 'permission-denied' }; delete cloud[k]; return true; },
    list: async p => Object.keys(cloud).filter(k => k.startsWith(p)),
    setMany: async entries => { if(deny && entries.some(([k]) => deny.test(k))) return { __err: 'permission-denied' }; entries.forEach(([k, v]) => { cloud[k] = v; }); return true; },
  };
  let release = null;
  const acquire = async () => { const prev = lock; let done; lock = new Promise(r => { done = r; }); await prev; release = done; };
  const errors = [];
  let ctx = null, page = null;
  const boot = async (who, role, w, h, opts) => {
    opts = opts || {};
    if(ctx) await ctx.close();
    const phone = w < 600;
    ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone });
    await blockFirebase(ctx);
    await ctx.route(u => !/^(http:\/\/localhost[:/]|data:|blob:)/.test(u.href), r => r.abort());
    page = await ctx.newPage();
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if(m.type() === 'error' && !/gstatic|firebase|net::ERR|Failed to load resource|insufficient permissions|permission-denied/i.test(m.text())) errors.push('console: ' + m.text()); });
    page.on('dialog', d => d.accept().catch(() => {}));
    await page.exposeFunction('__cGet', api.get); await page.exposeFunction('__cSet', api.set);
    await page.exposeFunction('__cDel', api.del); await page.exposeFunction('__cList', api.list);
    await page.exposeFunction('__cSetMany', api.setMany);
    await page.exposeFunction('__cAcquire', acquire); await page.exposeFunction('__cRelease', () => { if(release) release(); });
    await page.addInitScript(({ lang, now }) => {
      try{ localStorage.setItem('ultramed_lang', lang || 'en'); }catch(e){}
      const fail = r => { if(r && r.__err){ const e = new Error('Missing or insufficient permissions.'); e.code = r.__err; e.name = 'FirebaseError'; throw e; } return r; };
      window.storage = {
        get: async k => { const v = fail(await window.__cGet(k)); return v == null ? null : { value: v }; },
        set: async (k, v) => fail(await window.__cSet(k, v)), setMany: async e => fail(await window.__cSetMany(e)),
        delete: async k => fail(await window.__cDel(k)), list: async p => ({ keys: await window.__cList(p) }),
        update: async (k, fn) => { await window.__cAcquire(); try{ const cur = fail(await window.__cGet(k)); const next = fn(cur == null ? null : cur); if(next == null) return null; fail(await window.__cSet(k, next)); return next; } finally { await window.__cRelease(); } },
      };
      const off = new Date(now).getTime() - Date.now();
      const _D = Date; class FakeDate extends _D { constructor(...a){ if(a.length === 0) super(_D.now() + off); else super(...a); } static now(){ return _D.now() + off; } static parse(s){ return _D.parse(s); } static UTC(...a){ return _D.UTC(...a); } } window.Date = FakeDate;
      const _si = window.setInterval.bind(window);
      window.setInterval = (fn, ms, ...a) => ms === 20000 ? -1 : _si(fn, ms, ...a);   // no background round: the checks read what each tap did
    }, { lang: opts.lang, now: opts.now || '2026-10-08T10:00:00' });
    await page.goto(`http://localhost:${PORT}/index.html`); await sleep(250);
    await page.evaluate(async ({ who, role }) => { await selectUser(who, role); }, { who, role });
    await sleep(350); await page.evaluate(() => msWhenReady()); await sleep(120);
    await page.evaluate(() => { window.__toasts = []; const real = showToast; window.showToast = (m, ms) => { window.__toasts.push(String(m)); return real(m, ms); }; });
  };
  const ev = (fn, arg) => page.evaluate(fn, arg).catch(e => { errors.push('a read threw: ' + String(e && e.message || e).split('\n')[0]); return null; });   // (an older build lacks the helpers: its checks fail, the run goes on)
  const act = (fn, arg) => page.evaluate(fn, arg).catch(e => { errors.push('a tap threw: ' + String(e && e.message || e).split('\n')[0]); return null; });
  const toasts = () => ev(() => { const t = window.__toasts.slice(); window.__toasts = []; return t; });
  const txt = s => ev(s => { const e = document.querySelector(s); return e ? (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim() : ''; }, s);
  const cloudVisits = () => { const all = []; Object.keys(cloud).filter(k => k === 'visits' || /^visitsArch:/.test(k)).forEach(k => { try{ all.push(...JSON.parse(cloud[k])); }catch(e){} }); return all; };
  // the KPI scorecard's field visits of a person in a range (the one count the home, More → KPI and Month by month read)
  const kpiVisits = (rep, from, to) => ev(({ rep, from, to }) => { const d = Object.assign({}, digestData(), { today: todayStr() }); const c = UMCore.kpiScorecard(d, { rep, from, to, settings: kpiSettings(), rows: UMCore.erpAttributedRows(d) }); const it = c.items.find(x => x.key === 'visits'); return it && it.n ? it.n.count : null; }, { rep, from, to });

  // ======================= the visit form: Mariam and Renova together =======================
  seed(cloud);
  await boot(G, 'supervisor', 1440, 900);
  const before = { M: await kpiVisits(M, '2026-10-01', '2026-10-08'), R: await kpiVisits(R, '2026-10-01', '2026-10-08') };
  await act(() => { switchView('log'); prepLogView('m3'); pickClinic('m3'); pickDoctorSeen('m3d1'); setJointRep('Mariam'); setJointRep('Renova'); });
  const chips = await ev(() => [...document.querySelectorAll('#jointChips .chip')].map(c => ({ t: c.textContent.trim(), on: c.classList.contains('on') })));
  check('J1 the joint visit\'s chips take several colleagues: Mariam and Renova both on, "Solo" off', chips.find(c => /Mariam/.test(c.t)).on && chips.find(c => /Renova/.test(c.t)).on && !chips.find(c => c.t === 'Solo').on, chips);
  check('J1b the summary says who it is joint with: both names', /Joint with\s*Mariam.*Renova/.test(await txt('#lvSumRows [data-sum="who"]')), await txt('#lvSumRows [data-sum="who"]'));
  await act(async () => { document.getElementById('visitNotes').value = 'joint-three'; await saveVisit(); await new Promise(r => setTimeout(r, 300)); });
  const jv = await ev(() => JSON.parse(JSON.stringify(visits.find(v => v.notes === 'joint-three') || null)));
  const jc = cloudVisits().find(v => v.notes === 'joint-three');
  check('J2 saved with every colleague: withReps [Mariam, Renova], withRep its first (what an older app version reads) — in the cloud too',
    !!jv && jv.rep === G && jv.withRep === M && JSON.stringify(jv.withReps) === JSON.stringify([M, R]) && !!jc && JSON.stringify(jc.withReps) === JSON.stringify([M, R]), { jv: jv && [jv.rep, jv.withRep, jv.withReps], cloud: jc && jc.withReps });
  const after = { M: await kpiVisits(M, '2026-10-01', '2026-10-08'), R: await kpiVisits(R, '2026-10-01', '2026-10-08') };
  check('J3 it counts for each of them: Mariam\'s and Renova\'s field visits both one more (the KPI scorecard\'s count)', after.M === before.M + 1 && after.R === before.R + 1, { before, after });
  check('J3b the plan rule takes it for all three (the clinic counts as visited for each)', await ev(() => { const k = UMCore.planVisitKeys(visits); return ['Dr. Ghaith', 'Mariam', 'Renova'].every(r => k.has('2026-10-08|' + r + '|m3')); }), '');
  // Edit visit: the colleagues as chips — Renova taken off, then back
  const jid = jv ? jv.id : 'none';
  await act(v => openEditVisit(v), jid); await sleep(80);
  const ech = await ev(() => [...document.querySelectorAll('#evJointChips .chip')].map(c => ({ t: c.textContent.trim(), on: c.classList.contains('on') })));
  check('J4 Edit visit shows the colleagues as chips, both on', ech.filter(c => c.on).map(c => c.t.replace('🤝 ', '')).sort().join('+') === 'Mariam+Renova', ech);
  await act(async v => { toggleEditJoint(v, 'Renova'); await saveEditVisit(v); await new Promise(r => setTimeout(r, 250)); }, jid);
  const jv2 = await ev(id => JSON.parse(JSON.stringify(visits.find(v => v.id === id) || null)), jid);
  check('J4b Renova taken off: Mariam alone remains (withRep Mariam, withReps [Mariam]); the edit history keeps who it was', !!jv2 && jv2.withRep === M && JSON.stringify(jv2.withReps) === JSON.stringify([M]) && JSON.stringify(((jv2.editHistory || []).slice(-1)[0] || {}).prevWith) === JSON.stringify([M, R]), jv2 && [jv2.withRep, jv2.withReps, jv2.editHistory]);
  await act(async v => { openEditVisit(v); toggleEditJoint(v, 'Renova'); await saveEditVisit(v); await new Promise(r => setTimeout(r, 250)); }, jid);
  check('J4c …and back on', await ev(id => JSON.stringify(UMCore.visitWith(visits.find(v => v.id === id))), jid) === JSON.stringify([M, R]), '');
  // Renova's phone: the visit is hers to see and edit
  await boot(R, 'rep', 390, 844);
  check('J5 Renova\'s phone lists the joint visit and she may edit it (she was there)', await ev(() => { const v = visibleVisits().find(x => x.notes === 'joint-three'); return !!v && canEditVisit(v); }), '');
  check('J5b an older record (withRep only) still counts for its colleague', await ev(() => UMCore.repWasThere({ rep: 'Mariam', withRep: 'Renova' }, 'Renova')), '');

  // ======================= the event sheet =======================
  await boot(G, 'supervisor', 1440, 900);
  await act(() => { switchView('log'); });
  check('E0 Log a visit has an "Event" button beside Call and Order only', /Event/.test(await txt('#view-log .page-head .ph-a')), await txt('#view-log .page-head .ph-a'));
  const bM = await kpiVisits(M, '2026-10-01', '2026-10-08'), bG = await kpiVisits(G, '2026-10-01', '2026-10-08'), bR = await kpiVisits(R, '2026-10-01', '2026-10-08');
  await act(() => openEventLog()); await sleep(80);
  // the dates refused, said as they are typed
  await act(() => { document.getElementById('evtFrom').value = '2026-10-07'; document.getElementById('evtTo').value = '2026-10-09'; evtDaysNote(); });
  const future = await txt('#evtDays');
  await act(() => { document.getElementById('evtFrom').value = '2026-10-08'; document.getElementById('evtTo').value = '2026-10-06'; evtDaysNote(); });
  const backwards = await txt('#evtDays');
  await act(() => { document.getElementById('evtFrom').value = '2026-09-10'; document.getElementById('evtTo').value = '2026-09-30'; evtDaysNote(); });
  const tooLong = await txt('#evtDays');
  check('E1 the days that happened only: a last day after today, a last day before the first, more than 14 days — each said', /today at the latest/.test(future) && /before the first day/.test(backwards) && /at most 14 days/.test(tooLong), [future, backwards, tooLong]);
  await act(() => { document.getElementById('evtFrom').value = '2026-10-06'; document.getElementById('evtTo').value = '2026-10-08'; evtDaysNote(); });
  check('E1b three days: "3 days — count as 3 field visits for each person who attended"', /3 days — count as 3 field visits/.test(await txt('#evtDays')), await txt('#evtDays'));
  await toasts();
  await act(async () => { await saveEventLog(); });
  check('E1c no name: not saved, said', (await toasts()).some(t => /Enter the event name/.test(t)) && await ev(() => !visits.some(v => v.kind === 'event')), '');
  await act(() => { document.getElementById('evtName').value = 'Gulf Dental Expo'; document.getElementById('evtPlace').value = 'Hall 3'; evtTogglePerson('Mariam'); evtTogglePerson('Renova'); document.getElementById('evtNotes').value = 'expo-notes'; });
  const ppl = await ev(() => [...document.querySelectorAll('#evtPeople .chip.on')].map(c => c.textContent.replace('🤝 ', '').trim()));
  check('E2 who attended: Dr. Ghaith (himself first), Mariam and Renova', JSON.stringify(ppl.sort()) === JSON.stringify([G, M, R].sort()), ppl);
  await act(async () => { await saveEventLog(); await new Promise(r => setTimeout(r, 300)); });
  const evs = (await ev(() => JSON.parse(JSON.stringify(visits.filter(v => v.kind === 'event').sort((a, b) => a.date.localeCompare(b.date)))))) || [];
  check('E3 saved as one field visit per day: 3 records, one eventId, dated 6, 7 and 8 Oct, no clinic, logged under Dr. Ghaith with Mariam and Renova',
    evs.length === 3 && new Set(evs.map(v => v.eventId)).size === 1 && evs.map(v => v.date).join(',') === '2026-10-06,2026-10-07,2026-10-08' && evs.every(v => v.clinicId === null && v.rep === G && JSON.stringify(v.withReps) === JSON.stringify([M, R]) && v.event.name === 'Gulf Dental Expo' && v.event.place === 'Hall 3' && v.notes === 'expo-notes'),
    evs.map(v => [v.id, v.date, v.rep, v.withReps, v.clinicId]));
  check('E3b in the cloud too (the visits documents hold the three days)', cloudVisits().filter(v => v.kind === 'event').length === 3, cloudVisits().filter(v => v.kind === 'event').length);
  const aM = await kpiVisits(M, '2026-10-01', '2026-10-08'), aG = await kpiVisits(G, '2026-10-01', '2026-10-08'), aR = await kpiVisits(R, '2026-10-01', '2026-10-08');
  check('E4 each day counts as a field visit for everyone who attended: 3 more for each of the three (the KPI scorecard)', aM === bM + 3 && aG === bG + 3 && aR === bR + 3, { before: [bM, bG, bR], after: [aM, aG, aR] });
  const today = await ev(() => UMCore.homeVisitDays(visits, REPS, todayStr(), 10).today);
  const todayBefore = await ev(() => UMCore.homeVisitDays(visits.filter(v => v.kind !== 'event'), REPS, todayStr(), 10).today);
  check('E4b the home\'s "Today\'s Visits" (the team): today\'s event day once, whoever attended', today === todayBefore + 1, { today, todayBefore });
  // the screens name it
  await act(() => { switchView('log'); renderLogHistory(); });
  check('E5 the visit log names it: "Event: Gulf Dental Expo · day 3 of 3"', /Event: Gulf Dental Expo · day 3 of 3/.test(await txt('#logHistory')), (await txt('#logHistory')).slice(0, 200));
  await act(() => { switchView('today'); msOpenPerson('Dr. Ghaith'); }); await ev(() => msWhenReady()); await sleep(100);   // his own screen: the event is his latest
  check('E5b Recent Activity: "Event attended – Event: Gulf Dental Expo · day 3 of 3"', /Event attended\s*–\s*Event: Gulf Dental Expo · day 3 of 3/.test(await txt('#recentVisits')), (await txt('#recentVisits')).slice(0, 220));
  await act(() => { msOpenPerson(null); calSelected = '2026-10-07'; switchView('calendar'); renderCalendar(); }); await sleep(100);
  const cal = await txt('#calAgenda');
  check('E5c the calendar\'s 7 Oct: "EVENT DAY · Event: Gulf Dental Expo · day 2 of 3" with Mariam and Renova', /EVENT DAY/.test(cal) && /Event: Gulf Dental Expo · day 2 of 3/.test(cal) && /with Mariam, Renova/.test(cal), cal.slice(0, 300));
  // no phantom clinic anywhere a clinic is counted
  const ghost = await ev(() => { const D2 = UMCore.execDashboard(digestData(), { rep: 'all', reps: REPS }); const ins = UMCore.coachInsights({ from: '2026-10-01', to: todayStr(), today: todayStr(), repFilter: 'all', visits, clinics, targets: {}, dayPlans });
    return { visitedNoVisit: JSON.stringify(D2.activity || {}).includes('"null"'), stuck: ins.filter(i => i.key === 'stuck').map(i => i.detail) }; });
  check('E6 a general event is no clinic: no "null" clinic in the month\'s activity, none "visited 3+ times with no order"', !ghost.visitedNoVisit && !ghost.stuck.some(d => /null|Event/.test(d)), ghost);
  // Edit one day: notes and who attended are the event's — every day takes them
  const evId = i => (evs && evs[i] ? evs[i].id : 'none'), day2 = evId(1);
  await act(v => openEditVisit(v), day2); await sleep(80);
  const sheet = await txt('#modalInner');
  check('E7 Edit an event day: no date, doctors, pads, photos, order or follow-up — who attended and the notes, which apply to every day', !/Next follow-up|Who did you meet|Prescriptions given|Photos|Order total/.test(sheet) && /Who attended/.test(sheet) && /apply to every day of the event/.test(sheet) && !(await ev(() => !!document.getElementById('evDate'))), sheet.slice(0, 300));
  await act(async v => { toggleEditJoint(v, 'Renova'); document.getElementById('evNotes').value = 'expo-edited'; await saveEditVisit(v); await new Promise(r => setTimeout(r, 250)); }, day2);
  const evs2 = (await ev(() => JSON.parse(JSON.stringify(visits.filter(v => v.kind === 'event'))))) || [];
  check('E7b …every day of the event now has Mariam only and the new notes', evs2.length === 3 && evs2.every(v => JSON.stringify(D.core.visitWith(v)) === JSON.stringify([M]) && v.notes === 'expo-edited'), evs2.map(v => [v.date, v.withReps, v.notes]));
  check('E7c Renova no longer has those 3 visits', (await kpiVisits(R, '2026-10-01', '2026-10-08')) === bR, { now: await kpiVisits(R, '2026-10-01', '2026-10-08'), was: bR });
  // delete one day, then the whole event (to the recycle bin, in one save)
  await act(async v => { await deleteVisit(v); await new Promise(r => setTimeout(r, 250)); }, evId(0));
  check('E8 "Delete this day": that day only goes (2 left), to the recycle bin', await ev(() => visits.filter(v => v.kind === 'event').length) === 2 && await ev(id => (recycleBin.visits || []).some(x => x.id === id), evId(0)), '');
  await act(async v => { await deleteVisit(v, true); await new Promise(r => setTimeout(r, 250)); }, evId(2));
  check('E8b "Delete the whole event": every day left goes, each in the recycle bin; the cloud holds none of it', await ev(() => visits.filter(v => v.kind === 'event').length) === 0 && await ev(ids => ids.every(id => (recycleBin.visits || []).some(x => x.id === id)), (evs || []).map(v => v.id)) && cloudVisits().filter(v => v.kind === 'event').length === 0, cloudVisits().filter(v => v.kind === 'event').length);

  // ======================= with a clinic; a rep's own event =======================
  await boot(M, 'rep', 390, 844);
  await act(() => { switchView('log'); openEventLog(); });
  const repChips = await ev(() => [...document.querySelectorAll('#evtPeople .chip')].map(c => ({ t: c.textContent.trim(), on: c.classList.contains('on'), lock: c.getAttribute('aria-disabled') === 'true' })));
  check('E9 a rep\'s event: herself on and fixed (she logs the events she attended)', !!repChips && !!repChips[0] && repChips[0].t === 'Mariam' && repChips[0].on && repChips[0].lock, repChips);
  await act(() => { evtTogglePerson('Mariam'); });
  check('E9b …tapping herself does not take her off', await ev(() => _evt.people.includes('Mariam')), '');
  await act(() => { document.getElementById('evtName').value = 'Open day'; document.getElementById('evtFrom').value = '2026-10-08'; document.getElementById('evtTo').value = '2026-10-08';
    document.getElementById('evtClinicSearch').value = 'Opal'; renderEvtClinics(); });
  await act(() => { const r = document.querySelector('#evtClinicPick .lrow'); r.click(); });
  check('E10 a clinic it was held with: picked from her clinics', /Opal/.test(await txt('#evtClinicPick')), await txt('#evtClinicPick'));
  await act(async () => { await saveEventLog(); await new Promise(r => setTimeout(r, 300)); });
  const ov = await ev(() => JSON.parse(JSON.stringify(visits.find(v => v.kind === 'event' && v.event.name === 'Open day') || null)));
  check('E10b saved at that clinic, under her name; the clinic\'s last visit is the event\'s day', !!ov && ov.clinicId === 'm2' && ov.rep === M && await ev(() => clinics.find(c => c.id === 'm2').lastVisit) === '2026-10-08', ov && [ov.clinicId, ov.rep]);
  check('E10c the visit log names the event and its clinic', /Event: Open day · Opal Sample Dental Clinic/.test(await ev(() => { renderLogHistory(); return document.getElementById('logHistory').innerText; })), '');
  await act(() => { closeModal(); openClinicDetail('m2'); }); await sleep(120);
  check('E10d the clinic\'s own card lists the event day by its name', /Event: Open day/.test(await txt('#modalInner')), (await txt('#modalInner')).slice(0, 160));
  await act(() => closeModal());

  // ======================= Arabic =======================
  await boot(G, 'supervisor', 1440, 900, { lang: 'ar' });
  await act(() => { calSelected = '2026-10-08'; switchView('calendar'); renderCalendar(); }); await sleep(100);
  const calAr = await txt('#calAgenda');
  check('E11 Arabic: the calendar names the event day in Arabic («يوم إيڤنت» «إيڤنت: Open day»)', /يوم إيڤنت/.test(calAr) && /إيڤنت: Open day/.test(calAr), calAr.slice(0, 240));
  check('E11c Arabic: the calendar\'s other tags are Arabic too (no "VISITED", "CALL" or "ORDER" left)', !/\b(VISITED|CALL|ORDER)\b/.test(calAr), calAr.slice(0, 240));
  await act(() => { switchView('log'); openEventLog(); document.getElementById('evtFrom').value = '2026-10-06'; document.getElementById('evtTo').value = '2026-10-08'; evtDaysNote(); }); await sleep(80);
  const shAr = await txt('#modalInner');
  check('E11b Arabic: the event sheet is Arabic — «تسجيل إيڤنت», «من حضر», «3 أيام — تُحسب 3 زيارات ميدانية لكل من حضر»', /تسجيل إيڤنت/.test(shAr) && /من حضر/.test(shAr) && /3 أيام — تُحسب 3 زيارات ميدانية لكل من حضر/.test(shAr), shAr.slice(0, 300));

  // ======================= a save the rules refuse =======================
  await boot(G, 'supervisor', 1440, 900);
  await act(() => { switchView('log'); openEventLog(); document.getElementById('evtName').value = 'Refused expo'; document.getElementById('evtFrom').value = '2026-10-08'; document.getElementById('evtTo').value = '2026-10-08'; });
  deny = /^visits/;
  await toasts();
  await act(async () => { await saveEventLog(); await new Promise(r => setTimeout(r, 400)); });
  deny = null;
  const t = await toasts();
  check('E12 refused by the rules: the event is taken back off (no record), the sheet still holds what was typed, and the words say not saved',
    await ev(() => !visits.some(v => v.event && v.event.name === 'Refused expo')) && await ev(() => (document.getElementById('evtName') || {}).value) === 'Refused expo' && t.some(x => /not saved|Not allowed/i.test(x)), t);

  check('E13 no page errors', errors.length === 0, errors.slice(0, 5));
  await ctx.close(); await browser.close(); server.close();
  console.log(results.join('\n'));
  console.log(failed ? `\n${failed} CHECK(S) FAILED` : '\nALL CHECKS PASSED');   // the words tests/e2e/run-all.js reads
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
