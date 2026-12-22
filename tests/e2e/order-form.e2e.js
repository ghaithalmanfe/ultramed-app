// Order form (v88): quantities typed straight into the box, 40% and custom discounts, both order flows.
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const { WWW, launchOpts, salesFixture, blockFirebase } = require('./_env.js');
const PORT = 8222;
const MIME = {'.html':'text/html','.js':'text/javascript','.json':'application/json'};
const server = http.createServer((req,res)=>{ const f = path.join(WWW, req.url.split('?')[0]==='/'?'index.html':req.url.split('?')[0]); fs.readFile(f,(e,d)=>{ if(e){res.writeHead(404);res.end();return;} res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'text/plain'}); res.end(d); }); });
const cloud = { clinics: JSON.stringify(require('./fixtures/clinics.js')) }; // invented clinics: the app ships none since v121
const api = { get: async k => k in cloud ? cloud[k] : null, set: async (k, v) => { cloud[k] = v; return true; }, setMany: async e => { e.forEach(([k, v]) => { cloud[k] = v; }); return true; }, del: async k => { delete cloud[k]; return true; }, list: async p => Object.keys(cloud).filter(k => k.startsWith(p)) };
const results = []; let failed = 0;
function check(name, ok, info){ results.push((ok?'✅':'❌')+' '+name+(info!==undefined?'  → '+JSON.stringify(info).slice(0,400):'')); if(!ok) failed++; }
(async()=>{
  await new Promise(r=>server.listen(PORT,r));
  const browser = await chromium.launch(launchOpts());
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await blockFirebase(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if(m.type()==='error' && !/gstatic|firebase|net::ERR|Failed to load resource/i.test(m.text())) errors.push('console: '+m.text().slice(0,200)); });
  page.on('dialog', d => d.accept());
  await page.exposeFunction('__cGet', api.get); await page.exposeFunction('__cSet', api.set); await page.exposeFunction('__cDel', api.del); await page.exposeFunction('__cList', api.list); await page.exposeFunction('__cSetMany', api.setMany);
  await page.addInitScript(() => { window.storage = { get: async k => { const v = await window.__cGet(k); return v == null ? null : { value: v }; }, set: async (k, v) => window.__cSet(k, v), setMany: async e => window.__cSetMany(e), delete: async k => window.__cDel(k), list: async p => ({ keys: await window.__cList(p) }) }; });
  await page.goto(`http://localhost:${PORT}/index.html`); await page.waitForTimeout(250);
  await page.evaluate(async () => { await selectUser('Mariam', 'rep'); }); await page.waitForTimeout(300);
  const setup = await page.evaluate(() => {
    const c = clinics.find(x => x.rep === 'Mariam' && x.cls !== 'Closed');
    if(!c.doctors || !c.doctors.length) c.doctors = [{ id: 'd-t', name: 'Dr. Test', title: '' }];
    const ps = products.filter(p => p.price > 0).slice(0, 2).map(p => ({ key: productKey(p), price: p.price, name: p.name }));
    switchView('log'); prepLogView(c.id); pickClinic(c.id); selectedDoctorIds = [c.doctors[0].id];
    ps.forEach(p => toggleProductChip(p.key)); setOrder(true);
    return { clinicId: c.id, ps, oid: draftOrders[0].id, inputs: document.querySelectorAll('#ordersContainer input.val').length, keypad: [...document.querySelectorAll('#ordersContainer input.val')].map(i => i.getAttribute('inputmode')) };
  });
  check('each product line has a typed quantity box with the numeric keypad', setup.inputs === 2 && setup.keypad.every(k => k === 'numeric'), setup);
  const box = page.locator(`#q-${setup.oid}-${await page.evaluate(k => slugify(k), setup.ps[0].key)}`);
  // type 12 (select-all on focus, so the old "1" is replaced), then Enter
  await box.click(); await box.fill('12'); await page.waitForTimeout(80);
  const live = await page.evaluate(() => ({ total: document.getElementById('orderTotalDisplay').textContent, focused: document.activeElement && document.activeElement.classList.contains('val') }));
  check('typing updates the totals live without losing focus', live.focused && live.total === (12*setup.ps[0].price + setup.ps[1].price).toFixed(3) + ' KD', { live, expected: (12*setup.ps[0].price + setup.ps[1].price).toFixed(3) });
  await box.press('Enter'); await page.waitForTimeout(100);
  const after = await page.evaluate((a) => ({ q: draftOrders[0].qty[a.ps[0].key], shown: document.getElementById('q-' + a.oid + '-' + slugify(a.ps[0].key)).value, minus: document.querySelector('#ordersContainer .stepper button').disabled }), setup);
  check('Enter settles the value (12) and redraws the row', after.q === 12 && after.shown === '12' && after.minus === false, after);
  // + and − still work on top of a typed value
  await page.evaluate((a) => { bumpQty(a.oid, a.ps[0].key, 1); bumpQty(a.oid, a.ps[0].key, -3); }, setup);
  check('+ / − still work on top of a typed value (12 → 13 → 10)', (await page.evaluate((a) => draftOrders[0].qty[a.ps[0].key], setup)) === 10);
  // garbage / negative / decimal / huge values are cleaned
  const cleaned = await page.evaluate((a) => { const out = []; for(const v of ['-4', '2.9', '99999', 'abc', '']){ setQty(a.oid, a.ps[1].key, v); out.push(draftOrders[0].qty[a.ps[1].key]); } setQty(a.oid, a.ps[1].key, '3'); return out; }, setup);
  check('bad input is cleaned: negative→0, decimal→whole, huge→9999, letters→0, empty→0', JSON.stringify(cleaned) === JSON.stringify([0, 2, 9999, 0, 0]), cleaned);
  // a typed 0 drops the item from the saved order; 40% chip applies
  const disc = await page.evaluate((a) => { setDraftDiscount(a.oid, 40); const chips = [...document.querySelectorAll('#ordersContainer .disc-chips .chip')].map(c => c.textContent); const on = document.querySelector('#ordersContainer .disc-chips .chip.on').textContent; const gross = orderGross(draftOrders[0]); return { chips, on, gross, net: orderNet(draftOrders[0]), pct: draftOrders[0].discountPct }; }, setup);
  check('40% chip exists and applies (net = 60% of gross)', disc.chips.includes('40%') && disc.on === '40%' && disc.pct === 40 && Math.abs(disc.net - disc.gross*0.6) < 0.005, disc);
  const other = await page.evaluate((a) => { const inp = document.querySelector('#ordersContainer .disc-other'); inp.value = '12.5'; inp.dispatchEvent(new Event('change')); return { pct: draftOrders[0].discountPct, shown: document.querySelector('#ordersContainer .disc-other').value, anyChipOn: !!document.querySelector('#ordersContainer .disc-chips .chip.on') }; }, setup);
  check('any other percentage can be typed (12.5%) and stays shown', other.pct === 12.5 && other.shown === '12.5' && !other.anyChipOn, other);
  await page.evaluate((a) => { setDraftDiscount(a.oid, 40); setQty(a.oid, a.ps[1].key, '0'); }, setup);
  const saved = await page.evaluate(async (a) => { window._lastVisitSaveAt = 0; await saveVisit(); const v = visits[visits.length - 1]; return { items: v.orderItems, gross: v.orderGross, total: v.orderTotal, disc: v.orders[0].discountPct, cloud: JSON.parse(await (await window.storage.get('visits')).value).slice(-1)[0].orderTotal }; }, setup);
  const expGross = 10 * setup.ps[0].price;
  check('saved visit: only the non-zero line, 40% discount, totals to the cent, same in the cloud', saved.items.length === 1 && saved.items[0].qty === 10 && saved.disc === 40 && Math.abs(saved.gross - expGross) < 0.005 && Math.abs(saved.total - expGross*0.6) < 0.005 && saved.cloud === saved.total, { saved, expGross });
  // phone order flow: typed quantity, 40% chip
  const so = await page.evaluate(async (a) => {
    openStandaloneOrder ? openStandaloneOrder() : openPhoneOrder();
    await new Promise(r => setTimeout(r, 100));
    const chips = [...document.querySelectorAll('#modalInner .chip')].map(c => c.textContent);
    return { has40: chips.includes('40%') };
  }, setup).catch(e => ({ err: e.message }));
  check('phone-order form offers 40% too', so.has40 === true, so);
  // ---- the tap right after typing must not be swallowed (blur → no rebuild) ----
  await page.evaluate((a) => { closeModal(); switchView('log'); prepLogView(a.clinicId); pickClinic(a.clinicId); selectedDoctorIds = [clinics.find(c=>c.id===a.clinicId).doctors[0].id]; a.ps.forEach(p => toggleProductChip(p.key)); setOrder(true); }, setup);
  const oid2 = await page.evaluate(() => draftOrders[0].id);
  const slug0 = await page.evaluate(k => slugify(k), setup.ps[0].key);
  const b0 = page.locator(`#q-${oid2}-${slug0}`);
  await b0.tap(); await b0.fill('7');
  await page.locator(`#q-${oid2}-${slug0}`).locator('xpath=following-sibling::button[1]').tap(); await page.waitForTimeout(80);
  const tap1 = await page.evaluate((a) => ({ q: draftOrders[0].qty[a[0]], shown: document.getElementById('q-'+a[1]+'-'+a[2]).value, total: document.getElementById('orderTotalDisplay').textContent }), [setup.ps[0].key, oid2, slug0]);
  check('type 7 then tap + straight away → 8 (the tap is not swallowed)', tap1.q === 8 && tap1.shown === '8', tap1);
  await b0.tap(); await b0.fill('3');
  await page.locator('#ordersContainer .disc-chips .chip', { hasText: '40%' }).tap(); await page.waitForTimeout(80);
  const tap2 = await page.evaluate((k) => ({ q: draftOrders[0].qty[k], pct: draftOrders[0].discountPct, on: (document.querySelector('#ordersContainer .disc-chips .chip.on')||{}).textContent }), setup.ps[0].key);
  check('type 3 then tap the 40% chip straight away → both land', tap2.q === 3 && tap2.pct === 40 && tap2.on === '40%', tap2);
  const otherBox = page.locator('#ordersContainer .disc-other');
  await otherBox.tap(); await otherBox.fill('12.5');
  await page.locator('#ordersContainer .disc-chips .chip', { hasText: '20%' }).tap(); await page.waitForTimeout(80);
  const tap3 = await page.evaluate(() => ({ pct: draftOrders[0].discountPct, on: (document.querySelector('#ordersContainer .disc-chips .chip.on')||{}).textContent, otherVal: document.querySelector('#ordersContainer .disc-other').value, otherOn: document.querySelector('#ordersContainer .disc-other').classList.contains('on') }));
  check('type 12.5 in Other then tap the 20% chip → 20% wins, Other box cleared', tap3.pct === 20 && tap3.on === '20%' && tap3.otherVal === '' && !tap3.otherOn, tap3);
  await otherBox.tap(); await otherBox.fill('12.5'); await otherBox.press('Enter'); await page.waitForTimeout(60);
  const tap4 = await page.evaluate(() => ({ pct: draftOrders[0].discountPct, otherOn: document.querySelector('#ordersContainer .disc-other').classList.contains('on'), chipOn: !!document.querySelector('#ordersContainer .disc-chips .chip.on'), bg: getComputedStyle(document.querySelector('#ordersContainer .disc-other')).fontWeight }));
  check('a typed 12.5% shows as the selected discount (box lit, no chip lit)', tap4.pct === 12.5 && tap4.otherOn && !tap4.chipOn && tap4.bg === '700', tap4);
  // typed 0 then tap the next box: first box settles to 0 with − disabled, second box focused
  const slug1 = await page.evaluate(k => slugify(k), setup.ps[1].key);
  await b0.tap(); await b0.fill('0'); await page.locator(`#q-${oid2}-${slug1}`).tap(); await page.waitForTimeout(60);
  const tap5 = await page.evaluate((a) => ({ q: draftOrders[0].qty[a[0]], minusDisabled: document.getElementById('q-'+a[1]+'-'+a[2]).previousElementSibling.disabled, focusedSecond: document.activeElement && document.activeElement.id === 'q-'+a[1]+'-'+a[3] }), [setup.ps[0].key, oid2, slug0, slug1]);
  check('type 0 then tap the next box → − disabled in place, next box focused', tap5.q === 0 && tap5.minusDisabled && tap5.focusedSecond, tap5);
  // phone order: clear a quantity and leave → the line goes, nothing stale is saved
  const so2 = await page.evaluate(async (a) => {
    openStandaloneOrder(a.clinicId); await new Promise(r => setTimeout(r, 100));
    toggleSoProduct(a.ps[0].key); toggleSoProduct(a.ps[1].key);
    const inp = document.querySelector('#soQtyWrap input'); inp.focus(); inp.value = '5'; inp.dispatchEvent(new Event('input'));
    inp.value = ''; inp.dispatchEvent(new Event('input')); inp.dispatchEvent(new Event('change')); inp.blur();
    return { items: Object.assign({}, soItems), rows: document.querySelectorAll('#soQtyWrap .qty-row').length, chipsOn: document.querySelectorAll('#soProdChips .chip.on').length, total: document.getElementById('soTotal').innerText.replace(/\s+/g,' ') };
  }, setup);
  check('phone order: a cleared quantity drops the line (nothing stale saved), chip unlit, total updated', Object.keys(so2.items).length === 1 && so2.rows === 1 && so2.chipsOn === 1 && so2.total.includes((setup.ps[1].price).toFixed(3)), so2);
  // ---- follow-ups from the data-flow review ----
  const df = await page.evaluate(async (a) => {
    closeModal(); switchView('log'); prepLogView(a.clinicId); pickClinic(a.clinicId); selectedDoctorIds = [clinics.find(c=>c.id===a.clinicId).doctors[0].id];
    const p = products.find(x => x.price === 1.98) || products.filter(x=>x.price>0)[0]; const key = productKey(p);
    toggleProductChip(key); setOrder(true); const oid = draftOrders[0].id;
    setQty(oid, key, '2');
    const inp = document.querySelector('#ordersContainer .disc-other'); inp.value = '12.5'; inp.dispatchEvent(new Event('change'));
    const cardNet = [...document.querySelectorAll('#ordersContainer .row-between')].find(r => /Net/.test(r.innerText)).innerText.replace(/\s+/g,' ');
    const total = document.getElementById('orderTotalDisplay').textContent;
    const net = orderNet(draftOrders[0]);
    // cleared box → no discount, None lit
    inp.value = ''; inp.dispatchEvent(new Event('change'));
    const cleared = { pct: draftOrders[0].discountPct, none: (document.querySelector('#ordersContainer .disc-chips .chip.on')||{}).dataset };
    // Arabic: the dictionary walker rewrites the None chip's label to 'بدون' (setUiLang reloads the page, so mimic the walker here)
    document.querySelector('#ordersContainer .disc-chips .chip[data-pct="0"]').textContent = UMI18N && UMI18N.tr ? (UMI18N.tr('None') || 'بدون') : 'بدون';
    inp.value = '40'; inp.dispatchEvent(new Event('change'));
    inp.value = '0'; inp.dispatchEvent(new Event('change'));
    const ar = { pct: draftOrders[0].discountPct, onPct: (document.querySelector('#ordersContainer .disc-chips .chip.on')||{dataset:{}}).dataset.pct, label: (document.querySelector('#ordersContainer .disc-chips .chip.on')||{}).textContent };
    return { price: p.price, cardNet, total, net, cleared, ar };
  }, setup);
  check('the card\'s Net line, the order total and the saved arithmetic agree to the cent (1.98 × 2 at 12.5%)', df.cardNet.includes(df.net.toFixed(3)) && df.total === df.net.toFixed(3) + ' KD', df);
  check('clearing the Other box means no discount: 0% and the None chip lit', df.cleared.pct === 0 && df.cleared.none && df.cleared.none.pct === '0', df.cleared);
  check('Arabic UI: a typed preset lights its chip by value (label is translated)', df.ar.pct === 0 && df.ar.onPct === '0', df.ar);
  const ev = await page.evaluate(async (a) => {
    window._lastVisitSaveAt = 0; setDraftDiscount(draftOrders[0].id, 40); setQty(draftOrders[0].id, productKey(products.find(x=>x.price===a.price)), '12'); await saveVisit();
    const v = visits[visits.length-1]; openEditVisit(v.id); document.getElementById('evTotal').value = '20'; await saveEditVisit(v.id);
    return { gross: v.orderGross, disc: v.orderDiscount, total: v.orderTotal, o: v.orders[0], sum: Math.round((v.orderGross - v.orderDiscount)* 1000) / 1000 };
  }, { price: df.price });
  check('an edited order total re-derives the discount so gross − discount = net in every export', ev.sum === ev.total && ev.o.discountAmount === ev.disc && Math.abs(ev.o.discountPct - ev.disc/ev.gross*100) < 0.01, ev);
  // ======================= the redesigned visit form (module 2): summary panel, one Save button, the sidebar =======================
  const sum = await page.evaluate(async () => {
    switchView('log');
    const c = clinics.find(x => x.rep === 'Mariam' && x.cls !== 'Closed' && (x.doctors || []).length);
    const q = k => ((document.querySelector(`#lvSumRows [data-sum="${k}"] .v`) || {}).innerText || '').trim();
    const prog = () => { const e = document.getElementById('lvProgText'); return e ? [Number(e.dataset.n), Number(e.dataset.m)].join(' of ') : ''; };
    const wait = () => new Promise(r => setTimeout(r, 40));
    const empty = { clinic: q('clinic'), people: q('people'), prog: prog() };
    pickClinic(c.id); await wait();
    const one = { clinic: q('clinic'), prog: prog() };
    pickDoctorSeen(c.doctors[0].id);
    const ps = products.filter(p => p.price > 0).slice(0, 2); ps.forEach(p => toggleProductChip(productKey(p)));
    setRx(true); const t = rxActiveTypes()[0]; if(t){ rxPut('log', c.doctors[0].id, t.id, 3); renderRxStep(); }
    setOrder(true); setDraftDiscount(draftOrders[0].id, 20); await wait();
    const full = { clinic: q('clinic'), people: q('people'), rx: q('rx'), order: q('order'), form: document.getElementById('orderTotalDisplay').textContent.trim(), prog: prog(),
      name: c.name, doc: c.doctors[0].name, pads: rxDraftTotal('log', rxRecipients('log') || []), expected: Math.round((ps[0].price + ps[1].price) * 0.8 * 1000) / 1000 };
    setDraftDiscount(draftOrders[0].id, 0); await wait();
    const noDisc = { order: q('order'), form: document.getElementById('orderTotalDisplay').textContent.trim() };
    clearClinicPick(); startNewClinic(); await wait();
    const fresh = prog(); const nm = document.getElementById('newClinicName'); nm.value = 'Check Clinic'; nm.dispatchEvent(new Event('input', { bubbles: true })); await wait(); await wait();
    const named = { clinic: q('clinic'), prog: prog() };
    cancelNewClinic(); switchView('today');
    return { empty, one, full, noDisc, fresh, named };
  });
  check('Visit summary: it shows what the form holds — the clinic, who was met, the pads, the order total after discount (the form\'s own figure, and it follows the discount) — and "n of m required steps done" follows the form (0 of 2 → 1 of 2 → 2 of 2; a new customer: its name only, 0 of 1 → 1 of 1)',
    sum.empty.clinic === '—' && sum.empty.people === '—' && sum.empty.prog === '0 of 2' && sum.one.clinic.includes(sum.full.name) && sum.one.prog === '1 of 2'
    && sum.full.people.includes(sum.full.doc) && sum.full.pads === 3 && /3/.test(sum.full.rx) && sum.full.order === sum.full.form && parseFloat(sum.full.form) === sum.full.expected && sum.full.prog === '2 of 2'
    && sum.noDisc.order === sum.noDisc.form && parseFloat(sum.noDisc.form) > sum.full.expected && sum.fresh === '0 of 1' && sum.named.prog === '1 of 1' && sum.named.clinic.includes('Check Clinic'), sum);
  const saveBtns = async (w, h) => { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(200);
    return page.evaluate(() => { switchView('log');
      const all = [...document.querySelectorAll('#view-log button')].filter(b => (b.getAttribute('onclick') || '').trim() === 'saveVisit()');
      const vis = all.filter(b => b.offsetParent !== null && b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden');
      let fixed = false; for(let e = vis[0]; e && e !== document.body; e = e.parentElement) if(getComputedStyle(e).position === 'fixed') fixed = true;
      const r = vis[0] ? vis[0].getBoundingClientRect() : { height: 0, width: 0 };
      return { all: all.length, visible: vis.length, fixed, h: Math.round(r.height), w: Math.round(r.width), inSummary: !!(vis[0] && vis[0].closest('#logSummary')) }; }); };
  const b390 = await saveBtns(390, 844), b1440 = await saveBtns(1440, 900);
  check('Log a visit: exactly one visible Save visit button, in the flow (never fixed), in the summary panel — at 390 and at 1440', [b390, b1440].every(x => x.all === 1 && x.visible === 1 && !x.fixed && x.inSummary && x.h >= 44), { b390, b1440 });
  const nav = await page.evaluate(async () => {
    switchView('today');
    document.querySelectorAll('nav.bottom .nav-group > .nav-gh').forEach(b => navGroup(b, true));
    await new Promise(r => setTimeout(r, 150));
    const shown = e => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
    const scroll = document.querySelector('nav.bottom .nav-scroll'), sb = scroll.getBoundingClientRect();
    // a row counts for the part of it its scroll box shows
    const rows = [...scroll.querySelectorAll('button')].filter(shown).map(b => b.getBoundingClientRect()).filter(r => r.top < sb.bottom && r.bottom > sb.top).map(r => ({ top: Math.max(r.top, sb.top), bottom: Math.min(r.bottom, sb.bottom), left: r.left, right: r.right }));
    const under = sel => { const d = document.querySelector(sel); if(!shown(d)) return 0; const b = d.getBoundingClientRect(); return rows.filter(r => !(r.bottom <= b.top || r.top >= b.bottom || r.right <= b.left || r.left >= b.right)).length; };
    const out = { open: document.querySelectorAll('nav.bottom .nav-group.open').length, rows: rows.length, slogan: shown(document.querySelector('.na-tx')), tooth: shown(document.querySelector('.na-tooth')),
      underSlogan: under('.na-tx'), underTooth: under('.na-tooth'), navBottom: Math.round(sb.bottom), vh: innerHeight, vw: innerWidth };
    document.querySelectorAll('nav.bottom .nav-group.open:not(.has-active) > .nav-gh').forEach(b => navGroup(b));
    return out;
  });
  check('Sidebar at 1440 × 900 with every group open: no row runs under the slogan or the tooth (they show only in the room the rows leave), and the rows end inside the window', nav.vw === 1440 && nav.open >= 4 && nav.rows >= 12 && nav.underSlogan === 0 && nav.underTooth === 0 && nav.navBottom <= nav.vh, nav);
  await page.setViewportSize({ width: 390, height: 844 });
  check('no page errors', errors.length === 0, errors.slice(0, 4));
  console.log(results.join('\n')); console.log(failed ? `\n${failed} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
  await browser.close(); server.close();
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
