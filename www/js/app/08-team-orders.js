// team management, phone orders, call log, edit visit
// (part of the UltraMed app script — the files under js/app load in order and share one global scope)
// ---- TEAM MANAGEMENT ----
function openStaffForm(idx){
  const editing = idx!==undefined && staff[idx];
  const s = editing ? staff[idx] : {name:'', role:'rep', email:'', av:AVATARS[staff.length % AVATARS.length]};
  showModal(`
    <h3 style="margin-top:0;" data-ic="users">${editing?'Edit':'Add'} team member</h3>
    <label>Name (as shown in the app)</label>
    <input type="text" id="sfName" value="${esc(s.name)}" placeholder="e.g. Sara">
    <label>Login email</label>
    <input type="email" id="sfEmail" value="${esc(s.email)}" placeholder="name@ultramed-kw.com">
    <label>Role</label>
    <div class="chip-row" id="sfRole">
      <div class="chip small ${s.role==='rep'?'on':''}" data-role="rep" onclick="pickModalCls(this)">🦷 Sales Rep</div>
      <div class="chip small ${s.role==='supervisor'?'on':''}" data-role="supervisor" onclick="pickModalCls(this)">⭐ Supervisor</div>
    </div>
    <label>Also sells (own clinics and target)</label>
    <div class="chip-row" id="sfSells">
      <div class="chip small ${s.sells!==false?'on':''}" onclick="this.classList.toggle('on')">🎯 Yes — counts like a rep</div>
    </div>
    <div style="color:var(--muted); font-size:11.5px; margin:-4px 0 8px;">For a supervisor who carries accounts: appears in targets, scorecards and clinic assignment. Reps always count.</div>
    <button class="btn" onclick="saveStaff(${editing?idx:-1})">Save</button>
    ${editing?`<button class="btn ghost" onclick="removeStaff(${idx})">Remove from team</button>`:''}
  `);
}
// Every record that points at a team member by name follows a rename: the
// owner of a clinic and the owner before a handover, visits, tasks, plans,
// events, the month target and its archived months, the ERP salesman
// mappings. Run only once the team list holds the new name (saveStaff), or by
// the supervisor's tap on "Finish the rename" (round 3). → [[outcome, key]…]
function renameRepInLists(prevName, name){
  return holdRefresh(async () => {
    // every visit renamed must be the cloud's: a past month on screen from the phone's store is read first (v126
    // review), and so are the visits of the phone's copy before a read of this session committed them (review 2: an
    // early open's window, a start without a connection); not read, the visits are left as they are and "Finish the
    // rename" offers them later (the note stays)
    let visitsOk = true;
    if(visitsUnread()){ try{ await refreshTombs(); await visitsReadFirst(); }catch(e){} }
    if(keptMonthsOnScreen()){ try{ await visitsConfirmKept(); }catch(e){} }
    visitsOk = !keptMonthsOnScreen() && !visitsUnread();
    // Keep existing records pointing at this person — the owner, and the owner
    // before a handover: the earlier months of a handed-over clinic count for
    // prevRep — left on the old name, they counted for nobody on the team and
    // closed months moved (v123)
    clinics.forEach(c=>{ if(c.rep===prevName) c.rep = name; if(c.prevRep===prevName) c.prevRep = name; });
    if(visitsOk) visits.forEach(v=>{ if(v.rep===prevName) v.rep = name; });
    tasks.forEach(t=>{ if(t.rep===prevName) t.rep = name; });
    Object.keys(dayPlans).forEach(d=>{
      if(dayPlans[d] && dayPlans[d][prevName]){
        const moved = dayPlans[d][prevName], have = dayPlans[d][name] || [];
        const ids = new Set(have.map(planEntryId));
        dayPlans[d][name] = have.concat(moved.filter(e=>!ids.has(planEntryId(e)))); // never two copies of a plan
        delete dayPlans[d][prevName];
        tomb('dayPlans', d+'|'+prevName);
      }
    });
    if(visitsOk) visits.forEach(v=>{ if(v.withRep===prevName) v.withRep = name; if(Array.isArray(v.withReps) && v.withReps.includes(prevName)) v.withReps = v.withReps.map(r => r === prevName ? name : r); });
    events.forEach(e=>{ if(e.rep===prevName) e.rep = name; });
    // the month target and its archived months
    if(targets[prevName] && !targets[name]){ targets[name] = targets[prevName]; delete targets[prevName]; }
    Object.keys(targets._history||{}).forEach(m=>{ const h = targets._history[m]; if(h && h[prevName] && !h[name]){ h[name] = h[prevName]; delete h[prevName]; } });
    // ERP salesman → rep mappings
    erpPeriods().forEach(pp=>{ Object.keys(pp.repMap||{}).forEach(k=>{ if(pp.repMap[k]===prevName) pp.repMap[k]=name; }); });
    Object.keys(erpSales.repMapGlobal||{}).forEach(k=>{ if(erpSales.repMapGlobal[k]===prevName) erpSales.repMapGlobal[k]=name; });
    if(logAsRep===prevName) logAsRep = name;
    if(clinicRepFilter===prevName) clinicRepFilter = name;
    if(reportRepFilter===prevName) reportRepFilter = name;
    if(calRepFilter===prevName) calRepFilter = name;
    const keys = ['clinics', 'visits', 'tasks', 'dayPlans', 'events', 'targets', 'erpSales']; // (literal keys below: tests/rules scans every write target)
    const got = await Promise.all([persistTold('clinics'), visitsOk ? persistTold('visits') : Promise.resolve({ ok: false }), persistTold('tasks'), persistTold('dayPlans'), persistTold('events'), persistTold('targets'), persistTold('erpSales')]);
    if(got[0] && (got[0].ok || (got[0].outcome && got[0].outcome.queued)) && typeof ownerSeenRename === 'function') ownerSeenRename(prevName, name); // (v129)
    return got.map((r, i) => [r, keys[i]]);
  });
}
// A rename that was started is noted on the phone (round 3: um_renamePending
// { from, to, at }) until the team list AND the other lists have it. The team
// list is saved first; when its answer does not come in time and it lands
// only after the app was closed, the team list has the new name and every
// other list keeps the old one — her clinics, visits and target were on a
// name the team no longer had. At the next read from the cloud the supervisor
// is told and offered "Finish the rename" (one tap, the same rename as
// above). Nothing renames itself.
const RENAME_NOTE = 'um_renamePending';
let _renameRunning = 0;
function renameNote(){ try{ const o = JSON.parse(localStorage.getItem(RENAME_NOTE) || 'null'); return o && o.from && o.to ? o : null; }catch(e){ return null; } }
function setRenameNote(from, to){ try{ localStorage.setItem(RENAME_NOTE, JSON.stringify({ from, to, at: Date.now() })); }catch(e){} }
function clearRenameNote(){ try{ localStorage.removeItem(RENAME_NOTE); }catch(e){} const b = document.getElementById('renameBanner'); if(b) b.remove(); }
// How many records still carry a name
function renameLeftovers(from){
  const hist = (targets && targets._history) || {};
  return clinics.filter(c => c && (c.rep === from || c.prevRep === from)).length
    + (typeof hiddenPlaceholderClinics !== 'undefined' ? hiddenPlaceholderClinics.filter(c => c && (c.rep === from || c.prevRep === from)).length : 0)
    + visits.filter(v => v && UMCore.repWasThere(v, from)).length
    + tasks.filter(t => t && t.rep === from).length
    + events.filter(e => e && e.rep === from).length
    + Object.keys(dayPlans || {}).filter(d => dayPlans[d] && dayPlans[d][from]).length
    + (targets && targets[from] ? 1 : 0) + Object.keys(hist).filter(m => hist[m] && hist[m][from]).length;
}
// After every refresh (loadAllNow): is a rename this phone started half done?
function checkPendingRename(){
  const note = renameNote(), bar = document.getElementById('renameBanner');
  if(!note || !currentUser || currentUser.role !== 'supervisor'){ if(bar) bar.remove(); return; }
  if(_renameRunning) return;
  // judged only from lists the cloud sent now, with nothing of this phone's still waiting for them
  if(['staff', 'clinics', 'visits', 'tasks', 'dayPlans', 'events', 'targets'].some(k => _loadFailed[k] || _mirrorUsed[k] || outboxHas(k))) return;
  const hasTo = staff.some(x => x.name === note.to), hasFrom = staff.some(x => x.name === note.from);
  // the team list did not take the new name (nothing was renamed), or someone on the team carries the old one: nothing to finish
  if(!hasTo || hasFrom){ clearRenameNote(); return; }
  const left = renameLeftovers(note.from);
  if(!left){ clearRenameNote(); return; } // finished
  const text = `⚠️ The rename of "${note.from}" to "${note.to}" was not finished: the team list has the new name, ${left} records (clinics, visits, tasks, plans, targets) still have the old one.`;
  let el = bar;
  if(!el){
    el = document.createElement('div');
    el.id = 'renameBanner'; el.setAttribute('role', 'alert'); el.setAttribute('data-notr', '');
    el.style.cssText = 'position:fixed; top:0; left:0; right:0; z-index:9999; background:#7A4B00; color:#fff; padding:10px 14px; font-size:13px; line-height:1.5; text-align:center; box-shadow:0 2px 12px rgba(0,0,0,.4);';
    document.body.appendChild(el);
  }
  const html = `<span>${esc(trOf(text) || text)}</span> <button onclick="finishPendingRename()" style="margin-inline-start:10px; background:#fff; color:#7A4B00; border:0; border-radius:8px; padding:5px 12px; font-weight:700;">${esc(trOf('Finish the rename') || 'Finish the rename')}</button>`;
  if(el.innerHTML !== html) el.innerHTML = html;
}
async function finishPendingRename(){
  if(!requireAdmin()) return;
  const note = renameNote();
  if(!note || _renameRunning) return;
  if(!staff.some(x => x.name === note.to) || staff.some(x => x.name === note.from)){ clearRenameNote(); return; }
  _renameRunning++;
  let pairs;
  try{ pairs = await renameRepInLists(note.from, note.to); }
  finally{ _renameRunning--; }
  // the note goes only when every list has landed; otherwise the banner comes back after the next refresh
  if(pairs.every(([r, k]) => r && (r.ok === true || sentSince(k, r)))) clearRenameNote();
  saveToastAll(pairs, '✅ Rename finished');
  renderAll();
  checkPendingRename();
}
async function saveStaff(idx){
  if(!requireAdmin()) return;
  const name = document.getElementById('sfName').value.trim();
  const email = document.getElementById('sfEmail').value.trim().toLowerCase();
  const roleEl = document.querySelector('#sfRole .chip.on');
  const role = roleEl ? roleEl.dataset.role : 'rep';
  const sells = role==='supervisor' && !!document.querySelector('#sfSells .chip.on');
  if(!name){ showToast('Enter a name'); return; }
  if(!email || !email.includes('@')){ showToast('Enter a valid email'); return; }
  const clash = staff.find((s,i)=>i!==idx && (s.name.toLowerCase()===name.toLowerCase() || s.email===email));
  if(clash){ showToast('That name or email is already used'); return; }
  const was = staff.map(s => Object.assign({}, s)); // the team list as it is, put back if the save does not land
  const prevName = idx >= 0 ? staff[idx].name : null;
  const renaming = idx >= 0 && prevName !== name;
  if(idx>=0) staff[idx] = {...staff[idx], name, email, role, sells};
  else staff.push({name, email, role, sells, av:AVATARS[staff.length % AVATARS.length]});
  refreshStaff();
  const saved = staff.map(s => Object.assign({}, s));
  // The team list first, by its compare-and-set; the other lists are renamed
  // only once it has landed (v123 review): renamed first, a team list refused
  // ("Changed on another device") left clinics, visits and targets on a name
  // the team list did not have — the renamed rep saw none of her clinics and
  // no target, and her sales counted for nobody. Refused: nothing changes.
  // A save with no answer in time that lands later renames them then (onLate).
  const renameLists = () => renaming ? renameRepInLists(prevName, name) : Promise.resolve([]);
  const landedAll = pairs => pairs.every(([x, k]) => x && (x.ok === true || sentSince(k, x)));
  const late = () => {
    staff = saved.map(s => Object.assign({}, s)); refreshStaff();
    setRenameNote(prevName, name); _renameRunning++;
    renameLists().then(pairs => { if(landedAll(pairs)) clearRenameNote(); saveToastAll(pairs, '✅ Team updated'); renderAll(); }).finally(() => { _renameRunning--; });
  };
  if(renaming){ setRenameNote(prevName, name); _renameRunning++; } // on the phone until the team list and the other lists have the new name (round 3)
  let r;
  try{ r = await persistTold('staff', renaming ? { onLate: late } : undefined); }
  finally{ if(renaming) _renameRunning--; }
  if(!r.ok){
    // not saved, nothing renamed: the note goes — unless no answer came in time: the save may still land,
    // here (onLate above) or after the app was closed (the note is then read at the next start)
    if(renaming && !(r.outcome && r.outcome.timeout)) clearRenameNote();
    staff = was; refreshStaff(); // not saved: the screen shows the team list as the cloud has it
    closeModal();
    saveToast(r, 'staff', ''); // what that save did (refused on another device, no answer yet, no connection)
    renderGate(); renderAll(); openAdminPanel(); setAdminTab('staff');
    return;
  }
  if(renaming) _renameRunning++;
  let renamed;
  try{ renamed = await renameLists(); }
  finally{ if(renaming) _renameRunning--; }
  if(renaming && landedAll(renamed)) clearRenameNote();
  closeModal();
  saveToastAll([[r, 'staff']].concat(renamed), '✅ Team updated'); // "updated" only when the team list and every renamed list landed
  renderGate();
  renderAll();
  openAdminPanel(); setAdminTab('staff');
}
async function removeStaff(idx){
  if(!requireAdmin()) return;
  const s = staff[idx];
  if(!s) return;
  if(staff.filter(x=>x.role==='supervisor').length===1 && s.role==='supervisor'){
    showToast('Keep at least one supervisor'); return;
  }
  const cCount = clinics.filter(c=>c.rep===s.name).length;
  showModal(`
    <h3 style="margin-top:0;" data-ic="alert" data-tone="danger">Remove ${esc(s.name)}?</h3>
    ${cCount?`<div class="card" style="background:var(--amber-dim); margin-bottom:12px;"><strong>${cCount}</strong> clinic${cCount===1?'':'s'} assigned to ${esc(s.name)} will become unassigned. Reassign them from the Territory tab afterwards.</div>`:''}
    <p style="color:var(--muted); font-size:13px;">Their past visits stay in the records. Their login must be removed separately in Firebase.</p>
    <button class="btn" style="background:var(--coral);" onclick="confirmRemoveStaff(${idx})">Yes, remove</button>
    <button class="btn secondary" onclick="openStaffForm(${idx})">Cancel</button>
  `);
}
async function confirmRemoveStaff(idx){
  if(!requireAdmin()) return;
  const s = staff[idx];
  if(!s) return;
  staff.splice(idx,1);
  refreshStaff();
  const r = await persistTold('staff');
  closeModal();
  saveToast(r, 'staff', `${s.name} removed`);
  renderGate();
  renderAll();
  openAdminPanel(); setAdminTab('staff');
}

// ---- STANDALONE ORDER (no field visit) ----
let soClinicId = null, soItems = {}, soDiscount = 0;
function openStandaloneOrder(prefillClinicId){
  soClinicId = prefillClinicId || null;
  soItems = {}; soDiscount = 0;
  soNewClinicMode = false;
  showModal(`
    <h3 style="margin-top:0;">${I('cart')} Add order</h3>
    <p style="color:var(--muted); font-size:13px; margin-top:-6px;"><span>For phone or remote orders — logged in the app as an order, not as a field visit.</span> <span>Orders logged in the app are not invoiced sales: sales come from the ERP files only.</span></p>
    <label>Clinic</label>
    <input type="text" id="soClinicSearch" placeholder="Search clinics..." oninput="renderSoClinics()" style="margin-bottom:8px;">
    <div id="soClinicPick"></div>
    <button class="btn secondary small" id="soNewClinicBtn" onclick="startSoNewClinic()">+ Add a new customer</button>
    <div id="soNewClinicFields" style="display:none; margin-top:10px;">
      <input type="text" id="soNewClinicName" placeholder="Clinic / customer name">
      <input type="tel" id="soNewClinicPhone" placeholder="Phone (optional)" style="margin-top:8px;">
      <div id="soNewClinicAsk"></div>
      <label>Class</label>
      <div class="chip-row" id="soNewClinicClsChips"></div>
      <button class="btn ghost" onclick="cancelSoNewClinic()">Cancel</button>
    </div>
    <label>Date</label>
    <input type="date" id="soDate" value="${todayStr()}" max="${todayStr()}">
    <label>Products</label>
    <input type="text" id="soProdSearch" placeholder="Search products..." oninput="renderSoProducts()" style="margin-bottom:8px;">
    <div class="chip-row" id="soProdChips" style="max-height:160px; overflow-y:auto;"></div>
    <div id="soQtyWrap"></div>
    <label>Discount</label>
    <div class="chip-row" id="soDiscChips">
      ${DISCOUNT_PRESETS.map(d=>`<div class="chip small ${d===0?'on':''}" onclick="setSoDiscount(this,${d})">${d===0?'None':d+'%'}</div>`).join('')}
    </div>
    <div id="soTotal" class="card" style="background:var(--teal-dim); margin-top:12px;"></div>
    <label>Notes</label>
    <textarea id="soNotes" placeholder="PO number, delivery instructions, who called..."></textarea>
    <button class="btn" onclick="saveStandaloneOrder()">Save order</button>
  `);
  renderSoClinics(); renderSoProducts(); renderSoQty();
}
let soNewClinicMode = false;
function startSoNewClinic(){
  soNewClinicMode = true;
  soClinicId = null;
  document.getElementById('soNewClinicFields').style.display='block';
  document.getElementById('soClinicPick').style.display='none';
  document.getElementById('soNewClinicBtn').style.display='none';
  document.getElementById('soNewClinicClsChips').innerHTML =
    ['A','B','C','D','F'].map(c=>`<div class="chip small" data-cls="${c}" onclick="pickModalCls(this)">${c}</div>`).join('');
}
function cancelSoNewClinic(){
  soNewClinicMode = false;
  document.getElementById('soNewClinicFields').style.display='none';
  document.getElementById('soClinicPick').style.display='';
  document.getElementById('soNewClinicBtn').style.display='';
  renderSoClinics();
}
function renderSoClinics(){
  const q = (document.getElementById('soClinicSearch')?.value||'').toLowerCase().trim();
  const el = document.getElementById('soClinicPick');
  if(soClinicId){
    const c = clinics.find(x=>x.id===soClinicId);
    if(c){
      el.innerHTML = `<div class="card pick-sel"><div class="row-between"><div style="display:flex; align-items:center; gap:11px; min-width:0;"><span class="cls cls-${clsKey(c.cls)}">${esc(c.cls||'-')}</span><div class="clinic-name">${esc(c.name)}</div></div>
        <button class="del" onclick="soClinicId=null; renderSoClinics();" aria-label="Change">&times;</button></div></div>`;
      return;
    }
  }
  let pool = clinics.filter(c=>c.cls!=='Closed');
  if(currentUser.role!=='supervisor') pool = pool.filter(c=>c.rep===currentUser.name);
  if(q) pool = pool.filter(c=>c.name.toLowerCase().includes(q));
  pool = pool.sort((a,b)=>a.name.localeCompare(b.name)).slice(0, q?12:6);
  el.innerHTML = pool.length ? `<div class="lrows">` + pool.map(c=>`
    <div class="lrow clickable" role="button" tabindex="0" onclick="soClinicId='${jsArg(c.id)}'; renderSoClinics();" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click();}">
      <span class="cls cls-${clsKey(c.cls)}">${esc(c.cls||'-')}</span>
      <div class="lr-t"><div class="clinic-name">${esc(c.name)}</div><div class="clinic-sub">${esc(c.rep||'')}</div></div>
      <svg class="svgi lr-go" aria-hidden="true"><use href="#i-chev"/></svg>
    </div>`).join('') + `</div>` : `<div style="color:var(--muted); font-size:13px;">No clinic matches.</div>`;
}
function renderSoProducts(){
  const q = (document.getElementById('soProdSearch')?.value||'').toLowerCase().trim();
  let list = products;
  if(q) list = list.filter(p=>p.name.toLowerCase().includes(q) || (p.brand||'').toLowerCase().includes(q));
  list = list.slice(0, q?40:14);
  document.getElementById('soProdChips').innerHTML = list.map(p=>
    `<div class="chip small ${soItems[productKey(p)]?'on':''}" data-key="${esc(productKey(p))}" onclick="toggleSoProduct('${jsArg(productKey(p))}')">${esc(p.name)}</div>`).join('');
}
function toggleSoProduct(id){
  if(soItems[id]) delete soItems[id]; else soItems[id] = 1;
  renderSoProducts(); renderSoQty();
}
function renderSoQty(){
  const ids = Object.keys(soItems);
  const wrap = document.getElementById('soQtyWrap');
  wrap.innerHTML = ids.length ? `<label>Quantities</label><div class="card">` + ids.map(id=>{
    const p = findProduct(id);
    if(!p) return '';
    return `<div class="qty-row">
      <div class="pname">${esc(p.name)}<br><span style="color:var(--muted); font-size:11.5px;">${p.price!=null?money(p.price)+' each':'no price'}</span></div>
      <input type="number" inputmode="numeric" pattern="[0-9]*" min="0" max="9999" step="1" value="${numAttr(soItems[id])}" onfocus="this.select()" oninput="setSoQty('${jsArg(id)}', this.value)" onchange="settleSoQty('${jsArg(id)}', this)" onkeydown="if(event.key==='Enter'){event.preventDefault(); this.blur();}">
    </div>`;
  }).join('') + `</div>` : '';
  renderSoTotal();
}
function setSoQty(id, val){
  if(String(val).trim()==='') return; // mid-edit — keep the line until a number arrives
  const n = cleanQty(val);
  if(n===0) delete soItems[id]; else soItems[id] = n;
  renderSoTotal();
}
// Leaving the box: an emptied or zero box means "no more of this" — the line
// goes and its chip unlights, in place (no rebuild that would eat the next tap).
function settleSoQty(id, inputEl){
  const n = cleanQty(inputEl.value);
  if(n===0){
    delete soItems[id];
    const row = inputEl.closest('.qty-row'); if(row) row.remove();
    const chip = document.querySelector(`#soProdChips .chip[data-key="${CSS.escape(id)}"]`); if(chip) chip.classList.remove('on');
    const wrap = document.getElementById('soQtyWrap'); if(wrap && !wrap.querySelector('.qty-row')) wrap.innerHTML = '';
  } else { soItems[id] = n; inputEl.value = n; }
  renderSoTotal();
}
function setSoDiscount(el, d){
  soDiscount = d;
  el.parentElement.querySelectorAll('.chip').forEach(c=>c.classList.remove('on'));
  el.classList.add('on');
  renderSoTotal();
}
function soTotals(){ return UMCore.orderTotals(soItems, soDiscount, products); }
function renderSoTotal(){
  const el = document.getElementById('soTotal');
  if(!el) return;
  const t = soTotals();
  el.innerHTML = `
    <div class="row-between" style="font-size:13px;"><span>Subtotal</span><span>${money(t.gross)}</span></div>
    ${soDiscount?`<div class="row-between" style="font-size:12.5px; color:var(--coral-ink); margin-top:4px;"><span>Discount (${soDiscount}%)</span><span>− ${money(t.disc)}</span></div>`:''}
    <div class="row-between" style="margin-top:6px; padding-top:6px; border-top:1px solid var(--line); font-weight:700;"><span>Order total</span><span>${money(t.net)}</span></div>`;
}
async function saveStandaloneOrder(confirmed){
  let soNewCreated = false;
  // Every check first, the new customer last (round 4): it was put on the list before "Add at
  // least one product" stopped the save, and the next Save took it for an existing customer —
  // the clinics list was never saved, and the order pointed at a clinic no other phone had.
  if(soNewClinicMode && !document.getElementById('soNewClinicName').value.trim()){ showToast('Enter the customer name'); return; }
  if(!soNewClinicMode && !soClinicId){ showToast('Pick a clinic first'); return; }
  if(!Object.keys(soItems).some(id => soItems[id] > 0)){ showToast('Add at least one product'); return; }
  if(soNewClinicMode){
    const name = document.getElementById('soNewClinicName').value.trim();
    const dup = clinics.find(c=>c.name.toLowerCase()===name.toLowerCase());
    if(dup){ soClinicId = dup.id; showToast('Customer already exists — using it'); }
    else {
      const clsEl = document.querySelector('#soNewClinicClsChips .chip.on');
      const nc = normalizeClinic({id:uid(), name, rep: currentUser.name,
        cls: clsEl?clsEl.dataset.cls:null, market:null, notes:'', account:null,
        isNew:true, addedOn:todayStr(), contact:'',
        phone: document.getElementById('soNewClinicPhone').value.trim()});
      // the same sales check as "+ Add clinic" (v123 review): nothing is saved until it passes
      const askBox = document.getElementById('soNewClinicAsk');
      const chk = newClinicSalesCheck(nc, typeof confirmed === 'string' ? confirmed : '', 'saveStandaloneOrder', "document.getElementById('soNewClinicAsk').innerHTML=''");
      if(!chk.ok){ if(askBox) askBox.innerHTML = newClinicAskCard(chk.html); showToast('⚠️ Not saved — this clinic name needs a check first (see under the name)', 6000); return; }
      if(askBox) askBox.innerHTML = '';
      clinics.push(nc);
      soNewCreated = await saveNewClinicFirst(nc, 'soNewClinicAsk'); // the customer first: refused or too large → no order either
      if(!soNewCreated){ renderAll(); return; }
      soClinicId = nc.id;
    }
  }
  if(!soClinicId){ showToast('Pick a clinic first'); return; }
  // Snapshot name and unit price so the order keeps its true value even if the
  // catalog price changes later.
  const items = Object.keys(soItems).filter(id=>soItems[id]>0).map(id=>{
    const p = findProduct(id);
    return {productId:id, qty:soItems[id], unitPrice: p&&p.price!=null ? p.price : null, name: p?p.name:''};
  });
  const date = document.getElementById('soDate').value || todayStr();
  const notes = document.getElementById('soNotes').value.trim();
  const t = soTotals();
  const clinic = clinics.find(c=>c.id===soClinicId);
  const rep = currentUser.role==='supervisor' ? (clinic?clinic.rep:currentUser.name) : currentUser.name;
  const order = {id:uid(), items, discountPct:soDiscount, gross:t.gross, discountAmount:t.disc, total:t.net, notes};
  visits.push({
    id:uid(), clinicId:soClinicId, rep, date, orderOnly:true,
    products:items.map(i=>i.productId), orderTaken:true, orders:[order], orderItems:items,
    orderGross:t.gross, orderDiscount:t.disc, orderTotal:t.net,
    nextFollowUp:null, notes
  });
  const vs = await persistFor('visits'), cs = soNewCreated || null; // (the new customer was saved first)
  soNewClinicMode = false;
  closeModal();
  // what the save did — "saved" only when it landed
  saveToastAll([[vs, 'visits'], [cs, 'clinics']], soNewCreated ? `🌟 New customer added · 🛒 Order saved — ${money(t.net)}` : `🛒 Order saved — ${money(t.net)}`);
  renderAll();
}

// ---- CALL / REMOTE FOLLOW-UP LOG ----
// Phone calls, WhatsApp, anything that isn't a field visit but is still
// real work — gives it a place to be recorded and counted, instead of
// being invisible just because it didn't happen at a clinic.
let clClinicId = null, clDoctorId = null;
function openCallLog(prefillClinicId){
  clClinicId = prefillClinicId || null;
  clDoctorId = null;
  clNewClinicMode = false;
  showModal(`
    <h3 style="margin-top:0;">${I('phone')} Log a call / follow-up</h3>
    <p style="color:var(--muted); font-size:13px; margin-top:-6px;">For phone calls, WhatsApp, or anything that isn't a field visit — counted as real work, not a clinic visit.</p>
    <label>Channel</label>
    <div class="chip-row" id="clChannelChips">
      ${[['call','📞 Call'],['whatsapp','💬 WhatsApp'],['email','✉️ Email'],['other','💭 Other']].map(([k,l],i)=>`<div class="chip small ${i===0?'on':''}" data-ch="${k}" onclick="pickModalCls(this)">${l}</div>`).join('')}
    </div>
    <label>Clinic</label>
    <input type="text" id="clClinicSearch" placeholder="Search clinics..." oninput="renderClClinics()" style="margin-bottom:8px;">
    <div id="clClinicPick"></div>
    <button class="btn secondary small" id="clNewClinicBtn" onclick="startClNewClinic()">+ Add a new customer</button>
    <div id="clNewClinicFields" style="display:none; margin-top:10px;">
      <input type="text" id="clNewClinicName" placeholder="Clinic / customer name">
      <input type="tel" id="clNewClinicPhone" placeholder="Phone (optional)" style="margin-top:8px;">
      <div id="clNewClinicAsk"></div>
      <label>Class</label>
      <div class="chip-row" id="clNewClinicClsChips"></div>
      <button class="btn ghost" onclick="cancelClNewClinic()">Cancel</button>
    </div>
    <div id="clDoctorWrap"></div>
    <label>Who did you speak with?</label>
    <input type="text" id="clContactName" placeholder="Name (doctor, receptionist, procurement...)">
    <div class="row-between" style="gap:10px; margin-top:8px;">
      <input type="text" id="clContactRole" placeholder="Their role (optional)">
      <input type="tel" id="clContactPhone" placeholder="Phone (optional)">
    </div>
    <label>What happened?</label>
    <textarea id="clNotes" placeholder="e.g. Called to confirm delivery date, followed up on a pending order..."></textarea>
    <label>Next follow-up (optional)</label>
    <div class="quickdate" id="clQuickDates">
      ${[{l:'+3 days',d:3},{l:'+1 week',d:7},{l:'+2 weeks',d:14},{l:'+1 month',d:30}].map(o=>`<button data-days="${o.d}" onclick="pickClQuickDate(${o.d})">${o.l}</button>`).join('')}
    </div>
    <input type="date" id="clFollowUp">
    <button class="btn" onclick="saveCallLog()">Save</button>
  `);
  renderClClinics();
}
let clNewClinicMode = false;
function startClNewClinic(){
  clNewClinicMode = true;
  clClinicId = null; clDoctorId = null;
  document.getElementById('clNewClinicFields').style.display='block';
  document.getElementById('clClinicPick').style.display='none';
  document.getElementById('clNewClinicBtn').style.display='none';
  document.getElementById('clDoctorWrap').innerHTML='';
  document.getElementById('clNewClinicClsChips').innerHTML =
    ['A','B','C','D','F'].map(c=>`<div class="chip small" data-cls="${c}" onclick="pickModalCls(this)">${c}</div>`).join('');
}
function cancelClNewClinic(){
  clNewClinicMode = false;
  document.getElementById('clNewClinicFields').style.display='none';
  document.getElementById('clClinicPick').style.display='';
  document.getElementById('clNewClinicBtn').style.display='';
  renderClClinics();
}
function renderClClinics(){
  const q = (document.getElementById('clClinicSearch')?.value||'').toLowerCase().trim();
  const el = document.getElementById('clClinicPick');
  if(clClinicId){
    const c = clinics.find(x=>x.id===clClinicId);
    if(c){
      el.innerHTML = `<div class="card pick-sel"><div class="row-between"><div style="display:flex; align-items:center; gap:11px; min-width:0;"><span class="cls cls-${clsKey(c.cls)}">${esc(c.cls||'-')}</span><div class="clinic-name">${esc(c.name)}</div></div>
        <button class="del" onclick="clClinicId=null; clDoctorId=null; renderClClinics();" aria-label="Change">&times;</button></div></div>`;
      renderClDoctors();
      return;
    }
  }
  let pool = clinics.filter(c=>c.cls!=='Closed');
  if(currentUser.role!=='supervisor') pool = pool.filter(c=>c.rep===currentUser.name);
  if(q) pool = pool.filter(c=>c.name.toLowerCase().includes(q));
  pool = pool.sort((a,b)=>a.name.localeCompare(b.name)).slice(0, q?12:6);
  el.innerHTML = pool.length ? `<div class="lrows">` + pool.map(c=>`
    <div class="lrow clickable" role="button" tabindex="0" onclick="clClinicId='${jsArg(c.id)}'; renderClClinics();" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click();}">
      <span class="cls cls-${clsKey(c.cls)}">${esc(c.cls||'-')}</span>
      <div class="lr-t"><div class="clinic-name">${esc(c.name)}</div><div class="clinic-sub">${esc(c.rep||'')}</div></div>
      <svg class="svgi lr-go" aria-hidden="true"><use href="#i-chev"/></svg>
    </div>`).join('') + `</div>` : `<div style="color:var(--muted); font-size:13px;">No clinic matches.</div>`;
  document.getElementById('clDoctorWrap').innerHTML = '';
}
function renderClDoctors(){
  const wrap = document.getElementById('clDoctorWrap');
  const c = clinics.find(x=>x.id===clClinicId);
  if(!c || !(c.doctors||[]).length){ wrap.innerHTML=''; return; }
  wrap.innerHTML = `<label>Doctor (optional)</label><div class="chip-row">${c.doctors.map(d=>`<div class="chip small ${clDoctorId===d.id?'on':''}" onclick="clDoctorId=(clDoctorId==='${jsArg(d.id)}'?null:'${jsArg(d.id)}'); renderClDoctors();">${esc(d.name)}</div>`).join('')}</div>`;
}
function pickClQuickDate(days){
  document.querySelectorAll('#clQuickDates button').forEach(b=>b.classList.toggle('on', parseInt(b.dataset.days)===days));
  const d = new Date(); d.setDate(d.getDate()+days);
  document.getElementById('clFollowUp').value = localDateStr(d);
}
const CHANNEL_LABELS = {call:'📞 Call', whatsapp:'💬 WhatsApp', email:'✉️ Email', other:'💭 Other'};
async function saveCallLog(confirmed){
  let newClinicCreated = false;
  if(clNewClinicMode){
    const name = document.getElementById('clNewClinicName').value.trim();
    if(!name){ showToast('Enter the customer name'); return; }
    if(!document.getElementById('clNotes').value.trim()){ showToast('Add a quick note about the call'); return; } // before any clinic is made
    const dup = clinics.find(c=>c.name.toLowerCase()===name.toLowerCase());
    if(dup){ clClinicId = dup.id; showToast('Customer already exists — using it'); }
    else {
      const clsEl = document.querySelector('#clNewClinicClsChips .chip.on');
      const nc = normalizeClinic({id:uid(), name, rep: currentUser.name,
        cls: clsEl?clsEl.dataset.cls:null, market:null, notes:'', account:null,
        isNew:true, addedOn:todayStr(), contact:'',
        phone: document.getElementById('clNewClinicPhone').value.trim()});
      // the "+ Add clinic" sales check, as the order form does (round 3: the call log made
      // clinics without it — a rep's new customer took another person's invoices, closed months
      // too): nothing is saved until it passes; a rep is stopped and the form keeps what she typed
      const askBox = document.getElementById('clNewClinicAsk');
      const chk = newClinicSalesCheck(nc, typeof confirmed === 'string' ? confirmed : '', 'saveCallLog', "document.getElementById('clNewClinicAsk').innerHTML=''");
      if(!chk.ok){ if(askBox) askBox.innerHTML = newClinicAskCard(chk.html); showToast('⚠️ Not saved — this clinic name needs a check first (see under the name)', 6000); return; }
      if(askBox) askBox.innerHTML = '';
      clinics.push(nc);
      if(!await saveNewClinicFirst(nc, 'clNewClinicAsk')){ renderAll(); return; } // the customer first: refused or too large → no call either
      clClinicId = nc.id;
      newClinicCreated = true;
    }
  }
  if(!clClinicId){ showToast('Pick a clinic first'); return; }
  const notes = document.getElementById('clNotes').value.trim();
  if(!notes){ showToast('Add a quick note about the call'); return; }
  const clinic = clinics.find(c=>c.id===clClinicId);
  const rep = currentUser.role==='supervisor' ? (clinic?clinic.rep:currentUser.name) : currentUser.name;
  const followUp = document.getElementById('clFollowUp').value || null;
  const channelEl = document.querySelector('#clChannelChips .chip.on');
  const channel = channelEl ? channelEl.dataset.ch : 'call';
  const contactName = document.getElementById('clContactName').value.trim();
  const contactRole = document.getElementById('clContactRole').value.trim();
  const contactPhone = document.getElementById('clContactPhone').value.trim();
  visits.push({id:uid(), clinicId:clClinicId, rep, date:todayStr(), ts:Date.now(), callOnly:true, channel, doctorId:clDoctorId||null,
    contactName: contactName||null, contactRole: contactRole||null, contactPhone: contactPhone||null,
    notes, nextFollowUp:followUp});
  if(clinic && followUp) clinic.nextFollowUp = followUp;
  const [vs, cs] = await Promise.all([persistFor('visits'), (clinic || newClinicCreated) ? persistTold('clinics') : Promise.resolve(null)]);
  if(clinic && followUp) await scheduleFollowUp(clinic, followUp, rep);
  clNewClinicMode = false;
  closeModal();
  saveToastAll([[vs, 'visits'], [newClinicCreated ? cs : null, 'clinics']], newClinicCreated ? '🌟 New customer added + '+CHANNEL_LABELS[channel]+' logged' : CHANNEL_LABELS[channel]+' logged');
  renderAll();
}

// ---- EDIT A LOGGED VISIT ----
function openEditVisit(visitId){
  const v = visits.find(x=>x.id===visitId);
  if(!v){ showToast('Visit not found'); return; }
  if(!canEditVisit(v)){ showToast('You can only edit your own visits'); return; }
  const c = clinics.find(x=>x.id===v.clinicId);
  // an event's day (v132): its people and notes are the event's (every day of it), its days are fixed — no doctors, pads, photos, order or follow-up
  const ev = UMCore.isEventVisit(v), evDays = ev ? visits.filter(x => x && x.eventId === v.eventId) : [];
  showModal(`
    <h3 style="margin-top:0;" data-ic="pencil">Edit ${v.orderOnly?'order': ev ? 'event' : 'visit'}</h3>
    <p style="color:var(--muted); font-size:13px; margin-top:-6px;" dir="auto">${esc(c && !ev ? c.name : clinicLabel(v.clinicId, v))}</p>
    ${ev ? `<p style="color:var(--muted); font-size:12.5px; margin-top:-4px;">${esc(fmtDate(v.date))}${evDays.length > 1 ? ' · <span>' + esc(trOf('Changes to who attended and the notes apply to every day of the event.') || 'Changes to who attended and the notes apply to every day of the event.') + '</span>' : ''}</p>` : `
    <label>Date</label>
    <input type="date" id="evDate" value="${esc(v.date)}" max="${todayStr()}">`}
    ${!v.orderOnly && !v.callOnly ? `
    <label>${ev ? 'Who attended' : 'Joint visit with'}</label>
    <div class="chip-row" id="evJointChips"></div>` : ''}
    ${ev ? '' : `<label>Next follow-up</label>
    <input type="date" id="evFollow" value="${esc(v.nextFollowUp||'')}">`}
    <label>Notes</label>
    <textarea id="evNotes" dir="auto" placeholder="What happened on this visit...">${esc(v.notes||'')}</textarea>
    ${!v.orderOnly && !v.callOnly && !ev ? `
    <label>Who did you meet?</label>
    <div class="chip-row" id="editDocChips"></div>
    <label>Prescriptions given</label>
    <div id="evRx"></div>
    <label>Photos</label>
    <div class="photo-row" id="editPhotoRow"></div>` : ''}
    ${v.orderTaken?`
      <label>Order total (KD)</label>
      <input type="number" step="0.001" min="0" id="evTotal" value="${numAttr(v.orderTotal)||0}">
      <p style="color:var(--muted); font-size:12px; margin-top:6px;">Adjusts the recorded value. To change line items, delete and re-enter the order.</p>
    `:''}
    <button class="btn" onclick="saveEditVisit('${jsArg(v.id)}')">Save changes</button>
    ${(currentUser.role==='supervisor' || v.rep===currentUser.name) ? `<button class="btn ghost" onclick="confirmDeleteVisit('${jsArg(v.id)}')">Delete this ${v.orderOnly?'order': ev ? 'day' : 'visit'}</button>${ev && evDays.length > 1 ? `<button class="btn ghost" onclick="confirmDeleteVisit('${jsArg(v.id)}', true)">Delete the whole event (${evDays.length} days)</button>` : ''}` : `<div style="color:var(--muted); font-size:12px; text-align:center; margin-top:6px;">Only ${esc(v.rep)} or the supervisor can delete this visit.</div>`}
  `);
  window._editWith = UMCore.visitWith(v);
  if(!v.orderOnly && !v.callOnly) renderEditJoint(visitId);
  if(!v.orderOnly && !v.callOnly && !ev){
    window._editDocIds = Array.isArray(v.doctorIds) && v.doctorIds.length ? v.doctorIds.slice() : (v.doctorId ? [v.doctorId] : []);
    renderEditDocChips(visitId);
    rxEditInit(v); // the pads given, per person met (06)
    renderEditPhotos(visitId);
  }
}
// Who was with the one who logged it (v132: several): "Solo" clears, each colleague's chip adds or takes off that person
function renderEditJoint(visitId){
  const v = visits.find(x=>x.id===visitId), el = document.getElementById('evJointChips');
  if(!v || !el) return;
  const opts = jointPeople().filter(r => r !== v.rep).concat(window._editWith.filter(r => r !== v.rep && !jointPeople().includes(r)));   // someone off the team list now stays shown
  const none = !window._editWith.length;
  el.innerHTML = `<div class="chip small ${none ? 'on' : ''}" role="checkbox" aria-checked="${none}" onclick="toggleEditJoint('${jsArg(visitId)}', null)">${UMCore.isEventVisit(v) ? 'Nobody else' : 'Solo'}</div>`
    + opts.map(r => { const on = window._editWith.includes(r); return `<div class="chip small ${on ? 'on' : ''}" role="checkbox" aria-checked="${on}" onclick="toggleEditJoint('${jsArg(visitId)}', '${jsArg(r)}')">🤝 ${esc(r)}</div>`; }).join('');
}
function toggleEditJoint(visitId, r){
  if(r == null) window._editWith = [];
  else { const i = window._editWith.indexOf(r); if(i >= 0) window._editWith.splice(i, 1); else window._editWith.push(r); }
  renderEditJoint(visitId);
}
function renderEditDocChips(visitId){
  const v = visits.find(x=>x.id===visitId);
  const el = document.getElementById('editDocChips');
  if(!v || !el) return;
  const c = clinics.find(x=>x.id===v.clinicId);
  const docs = (c && c.doctors) || [];
  el.innerHTML = docs.length
    ? docs.map(d=>`<div class="chip small ${window._editDocIds.includes(d.id)?'on':''}" onclick="toggleEditDoc('${jsArg(visitId)}','${jsArg(d.id)}')">${esc(d.name)}</div>`).join('')
    : '<div style="color:var(--muted); font-size:12.5px;">No doctors on this clinic\'s profile yet — add them from the clinic page.</div>';
}
function toggleEditDoc(visitId, docId){
  if(window._editDocIds.includes(docId)){
    window._editDocIds = window._editDocIds.filter(x=>x!==docId);
    rxDropPerson('edit', docId); // their pads go with them, and the sheet says so
  }
  else window._editDocIds.push(docId);
  renderEditDocChips(visitId);
  renderRxEdit();
}
function renderEditPhotos(visitId){
  const v = visits.find(x=>x.id===visitId);
  const el = document.getElementById('editPhotoRow');
  if(!v || !el) return;
  el.dataset.visit = visitId; // repainted when one of its photos finishes uploading (photoLanded, 12)
  el.innerHTML = (v.photos||[]).map(p=>`<div class="ph-wrap">
      <img class="photo-thumb" src="${esc(safeImg(p.thumb))}" onclick="showLightbox('${jsArg(p.id)}','Visit photo')">
      <button class="ph-del" onclick="removeEditPhoto('${jsArg(visitId)}','${jsArg(p.id)}')">&times;</button>
    </div>`).join('') +
    `<div class="photo-add" onclick="addEditPhoto('${jsArg(visitId)}')">\u{1F4F7}<span>ADD</span></div>`;
  const prev = document.getElementById('editPhotoWait'); if(prev) prev.remove();
  const note = photoWaitHTML(v);
  if(note) el.insertAdjacentHTML('afterend', `<div id="editPhotoWait">${note}</div>`);
}
// The Edit sheet on screen is still this visit's: a save that settles after
// the person moved on to another visit's sheet must not paint this visit's
// photos into it, nor bind its ADD and × to this visit (v122).
function editSheetShows(visitId){ const el = document.getElementById('editPhotoRow'); return !!el && el.dataset.visit === visitId; }
function addEditPhoto(visitId){
  const v0 = visits.find(x=>x.id===visitId);
  if(!v0 || !canEditVisit(v0)) return;
  pickImage(async ({full, thumb})=>{
    // Like a new visit's photo (v122): on the visit at once, marked "waiting
    // to upload", the full photo kept on this phone and uploaded in the
    // background — the sheet never waits for the upload (with no signal it
    // never answered, and the photo was in no list).
    const v = visits.find(x=>x.id===visitId); // the list may have been refreshed while the photo was picked
    if(!v) return;
    const id = uid();
    v.photos = v.photos || [];
    v.photos.push(photoMark(id, thumb)); // waiting to upload, with this phone's mark (12)
    if(editSheetShows(visitId)) renderEditPhotos(visitId);
    const r = await persistFor('visits');
    // removed (×) while that save was on its way: never kept on the phone, never sent
    const onVisit = () => { const cur = visits.find(x=>x.id===visitId); return !!(cur && (cur.photos||[]).some(p => p && p.id === id)); };
    if(!onVisit()){ showToast('Photo removed'); return; }
    // refused by the rules, or the month too large for the cloud (v123): the photo is in no
    // list and can never upload as it is — taken back off the visit, said for what it is
    const ro = r.outcome || {};
    if(!(r.ok || sentSince('visits', r)) && (ro.denied || ro.tooLarge)){
      const cur = visits.find(x=>x.id===visitId);
      if(cur) cur.photos = (cur.photos||[]).filter(p => !(p && p.id === id));
      if(editSheetShows(visitId)) renderEditPhotos(visitId);
      showToast(visitSaveMsg(r, null, true), 7000);
      return;
    }
    const kept = await keepVisitPhotos(v.id, [{id, full}]);
    if(editSheetShows(visitId)) renderEditPhotos(visitId);
    showToast(onVisit() ? visitSaveMsg(r, kept, true) : 'Photo removed', 4500);
  }, true);
}
async function removeEditPhoto(visitId, photoId){
  const v = visits.find(x=>x.id===visitId);
  if(!v || !canEditVisit(v)) return;
  v.photos = (v.photos||[]).filter(p=>p.id!==photoId);
  photoForget(photoId); // still waiting to upload: never sent now
  if(typeof memOnlyLanded === 'function') memOnlyLanded(null); // off the red bar if it was only in memory — removed, never "Saved" (04)
  Promise.resolve().then(() => window.storage.delete('photo:'+photoId, true)).catch(()=>{}); // best effort, not awaited: with no signal it never answers (v122)
  if(editSheetShows(visitId)) renderEditPhotos(visitId); // gone from the sheet at once — its save can wait behind another one
  await persist('visits');
  if(editSheetShows(visitId)) renderEditPhotos(visitId);
}
async function saveEditVisit(visitId){
  const v = visits.find(x=>x.id===visitId);
  if(!v) return;
  if(!canEditVisit(v)){ showToast('Not allowed'); return; }
  const ev = UMCore.isEventVisit(v), dateEl = document.getElementById('evDate'), followEl = document.getElementById('evFollow');
  const newDate = dateEl ? dateEl.value : v.date;                 // an event's days are fixed (v132)
  if(!newDate){ showToast('Pick a date'); return; }
  const newNotes = document.getElementById('evNotes').value.trim();
  const newFollow = followEl ? (followEl.value || null) : (v.nextFollowUp || null);
  const prevFollow = v.nextFollowUp || null;
  const totalEl = document.getElementById('evTotal');
  const newTotal = totalEl ? parseFloat(totalEl.value) : null;
  const jointEl = document.getElementById('evJointChips');
  const prevWith = UMCore.visitWith(v), newWith = jointEl ? (window._editWith || []).filter(r => r && r !== v.rep) : prevWith;
  const withChanged = JSON.stringify(newWith) !== JSON.stringify(prevWith);
  const docsEl = document.getElementById('editDocChips');
  const prevDocIds = Array.isArray(v.doctorIds) && v.doctorIds.length ? v.doctorIds : (v.doctorId ? [v.doctorId] : []);
  const docsChanged = docsEl && JSON.stringify(window._editDocIds) !== JSON.stringify(prevDocIds);
  // Prescription pads given: what the sheet shows, through the one save path —
  // for the people marked as met and for anyone who already had pads on the
  // visit (the sheet shows them "not marked as met"; their pads leave only by
  // the explicit drop or a count set to 0); a type this phone does not know
  // stays under the name it was saved with. An old cached core.js leaves them as they are.
  const rxLive = !!(document.getElementById('evRx') && rxReady() && _rxEdit && _rxEdit.visitId === v.id);
  const prevRx = rxLive ? UMCore.visitRxLines(v) : [];
  const newRx = rxLive ? UMCore.cleanVisitRx(rxDraftLines('edit'), { types: rxTypes(), doctorIds: rxEditPeople(), keep: prevRx }) : prevRx;
  const rxChanged = rxLive && UMCore.rxSig(newRx) !== UMCore.rxSig(prevRx);
  const changed = newDate!==v.date || newNotes!==(v.notes||'') || newFollow!==(v.nextFollowUp||null) || withChanged || docsChanged || rxChanged || (totalEl && !isNaN(newTotal) && newTotal>=0 && Math.round(newTotal*1000)/1000!==v.orderTotal);
  if(changed){
    v.editHistory = v.editHistory || [];
    const was = {editedBy:currentUser.name, editedAt:Date.now(), prevDate:v.date, prevNotes:v.notes||'', prevFollowUp:v.nextFollowUp||null, prevTotal:v.orderTotal};
    if(rxChanged) was.prevRx = prevRx;                   // what was given before (shown in the edit history)
    if(docsChanged) was.prevDoctorIds = prevDocIds.slice(); // who was met before
    if(withChanged) was.prevWith = prevWith.slice();      // who was with them before (v132)
    v.editHistory.push(was);
  }
  const setWith = x => { x.withRep = newWith[0] || null; if(newWith.length) x.withReps = newWith.slice(); else delete x.withReps; };
  if(jointEl) setWith(v);
  // an event: who attended and the notes are the event's — every other day of it takes them too
  if(ev && (withChanged || newNotes !== (v.notes || ''))) visits.forEach(x => {
    if(!x || x === v || x.eventId !== v.eventId) return;
    const xw = UMCore.visitWith(x), xc = (withChanged && JSON.stringify(xw) !== JSON.stringify(newWith)) || newNotes !== (x.notes || '');
    if(!xc) return;
    (x.editHistory = x.editHistory || []).push({ editedBy: currentUser.name, editedAt: Date.now(), prevDate: x.date, prevNotes: x.notes || '', prevFollowUp: null, prevTotal: x.orderTotal, prevWith: xw });
    if(withChanged) setWith(x);
    x.notes = newNotes;
  });
  if(docsEl){ v.doctorIds = window._editDocIds.slice(); v.doctorId = v.doctorIds[0] || null;
    const metNames = visitDoctorNames(v.clinicId, v.doctorIds); if(metNames) v.doctorNames = Object.assign({}, v.doctorNames || {}, metNames); }
  if(rxChanged){ if(newRx.length) v.rx = newRx; else delete v.rx; } // never an empty list (absent = none)
  v.date = newDate;
  v.nextFollowUp = newFollow;
  v.notes = newNotes;
  if(totalEl){
    const n = newTotal;
    if(!isNaN(n) && n>=0){
      v.orderTotal = Math.round(n*1000)/1000;
      // an overridden total re-derives the discount, so gross − discount = net still holds in every export
      const gross = v.orderGross != null ? v.orderGross : (v.orders && v.orders.length===1 ? v.orders[0].gross : null);
      if(gross != null){
        const discAmt = Math.round(Math.max(0, gross - v.orderTotal)*1000)/1000;
        v.orderDiscount = discAmt;
        if(v.orders && v.orders.length===1){
          v.orders[0].total = v.orderTotal;
          v.orders[0].discountAmount = discAmt;
          v.orders[0].discountPct = gross > 0 ? Math.round(discAmt/gross*10000)/100 : 0;
        }
      } else if(v.orders && v.orders.length===1) v.orders[0].total = v.orderTotal;
    }
  }
  // Keep the clinic's rollup fields consistent with its remaining visits
  const clinic = clinics.find(c=>c.id===v.clinicId);
  const followChanged = newFollow !== (prevFollow || null);
  if(clinic){
    const cv = visits.filter(x=>x.clinicId===clinic.id && isFieldVisit(x));
    clinic.lastVisit = cv.length ? cv.map(x=>x.date).sort().slice(-1)[0] : null;
    if(v.nextFollowUp) clinic.nextFollowUp = v.nextFollowUp;
    else if(followChanged && (clinic.nextFollowUp||null) === (prevFollow||null)) clinic.nextFollowUp = null; // the follow-up this visit had set was cleared
  }
  // This save's own outcome, read the moment its visits write settles — the
  // offline queue may send visits again while the follow-up step below runs,
  // and that later save is not this one (persistFor / sentSince, 04).
  const [vs] = await Promise.all([persistFor('visits'), persist('clinics')]);
  // The auto-created follow-up task and day-plan entry follow the new date.
  if(clinic && followChanged) await scheduleFollowUp(clinic, v.nextFollowUp, v.rep);
  closeModal();
  // What the save actually did — always our own message (the offline notice
  // is shown at most once a minute, and "saved" must never cover a failure).
  // Queued here and sent by the queue meanwhile = saved.
  const outcome = vs.outcome;
  if(vs.ok || sentSince('visits', vs)) showToast('✅ Changes saved');
  else if(outcome.denied || outcome.tooLarge) saveToast(vs, 'visits', ''); // refused, or the month too large: never "kept, uploads by itself" (v123)
  else if(outcome.queued && outcome.mirrored) showToast('📴 Changes kept on this device — they upload automatically when back online');
  else showToast('⚠️ Changes not saved on this device (storage full) — keep the app open until they upload');
  renderAll();
  if(document.getElementById('vlBody')) renderVisitLog();
}
function showEditHistory(visitId){
  const v = visits.find(x=>x.id===visitId);
  if(!v || !v.editHistory || !v.editHistory.length) return;
  const c = clinics.find(x=>x.id===v.clinicId);
  // Who was met before an edit: names from the clinic's list, never dropped silently.
  const metWas = ids => (Array.isArray(ids) ? ids : []).map(id => {
    const d = ((c && c.doctors) || []).find(x => x && x.id === id);
    return d ? `<span dir="auto">${esc(d.name)}</span>` : '<span>A doctor no longer listed</span>';
  }).join(', ') || '<span>None</span>';
  showModal(`
    <h3 style="margin-top:0;" data-ic="clock">Edit history</h3>
    <p style="color:var(--muted); font-size:13px; margin-top:-6px;">What this visit looked like before each edit.</p>
    ${[...v.editHistory].reverse().map(h=>`<div class="card" style="margin-bottom:8px;">
      <div class="clinic-sub" style="margin-bottom:6px;">Edited by <strong>${esc(h.editedBy)}</strong> · ${fmtWhen(h.editedAt)}</div>
      <div style="font-size:13px;">Was: ${fmtDate(h.prevDate)}${h.prevTotal?' · '+money(h.prevTotal):''}${h.prevFollowUp?' · next follow-up '+fmtDate(h.prevFollowUp):''}</div>
      ${h.prevNotes?`<div style="font-size:12.5px; color:var(--muted); margin-top:4px;">"${esc(h.prevNotes)}"</div>`:''}
      ${Array.isArray(h.prevDoctorIds)?`<div style="font-size:12.5px; margin-top:6px;"><span>Doctors met were:</span> ${metWas(h.prevDoctorIds)}</div>`:''}
      ${Array.isArray(h.prevRx)?`<div style="font-size:12.5px; margin-top:6px;"><span>Prescriptions were:</span>${rxLinesHTML({ rx: h.prevRx }, c) || ' <span>None</span>'}</div>`:''}
    </div>`).join('')}
  `);
}
// whole: every day of the event this day belongs to (v132)
function confirmDeleteVisit(visitId, whole){
  const v = visits.find(x=>x.id===visitId);
  if(!v) return;
  const c = clinics.find(x=>x.id===v.clinicId), ev = UMCore.isEventVisit(v);
  const days = ev && whole ? visits.filter(x => x && x.eventId === v.eventId).map(x => x.date).sort() : null;
  showModal(`
    <h3 style="margin-top:0;" data-ic="alert" data-tone="danger">${days ? `Delete the whole event (${days.length} days)?` : `Delete this ${v.orderOnly?'order': ev ? 'day of the event' : 'visit'}?`}</h3>
    <div class="card" style="border-inline-start:4px solid var(--coral); margin-bottom:14px;">
      <div class="clinic-name" dir="auto">${esc(c && !ev ? c.name : clinicLabel(v.clinicId, v))}</div>
      <div class="clinic-sub">${days ? `${fmtDate(days[0])} – ${fmtDate(days[days.length - 1])}` : fmtDate(v.date)}${v.orderTaken?' · '+money(v.orderTotal):''} · ${esc(v.rep)}</div>
      ${rxLinesHTML(v, c)}
      ${v.notes?`<div dir="auto" style="font-size:12.5px; margin-top:6px;">${esc(v.notes)}</div>`:''}
    </div>
    <p style="color:var(--muted); font-size:13px;">It moves to the recycle bin and can be restored within ${BIN_DAYS} days.</p>
    <button class="btn" style="background:var(--coral);" onclick="deleteVisit('${jsArg(v.id)}'${days ? ', true' : ''})">Yes, delete it</button>
    <button class="btn secondary" onclick="openEditVisit('${jsArg(v.id)}')">Cancel</button>
  `);
}
async function deleteVisit(visitId, whole){
  const v = visits.find(x=>x.id===visitId);
  if(!v) return;
  if(currentUser.role!=='supervisor' && v.rep!==currentUser.name){ showToast('Not allowed'); return; }
  const clinicId = v.clinicId;
  const c = clinics.find(x=>x.id===clinicId);
  // every day of the event when asked (v132), else this one; each to the recycle bin and the delete log, as one visit is
  const gone = whole && UMCore.isEventVisit(v) ? visits.filter(x => x && x.eventId === v.eventId) : [v];
  if(!await moveManyToBin('visits', gone, x => `${UMCore.isEventVisit(x) ? clinicLabel(x.clinicId, x) : (c ? c.name : 'Visit')} — ${fmtDate(x.date)}`)) return;
  gone.forEach(x => tomb('visits', x.id));
  const goneIds = new Set(gone.map(x => x.id));
  visits = visits.filter(x=>!goneIds.has(x.id));
  const clinic = clinics.find(x=>x.id===clinicId);
  if(clinic){
    const cv = visits.filter(x=>x.clinicId===clinicId && isFieldVisit(x));
    clinic.lastVisit = cv.length ? cv.map(x=>x.date).sort().slice(-1)[0] : null;
  }
  const [vs, cs] = await Promise.all([persistFor('visits'), persistTold('clinics')]);
  closeModal();
  saveToastAll([[vs, 'visits'], [cs, 'clinics']], 'Moved to recycle bin');
  renderAll();
}

