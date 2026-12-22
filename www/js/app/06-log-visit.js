// the visit form, joint visits, order form, follow-up automation
// (part of the UltraMed app script — the files under js/app load in order and share one global scope)
// ---- LOG VISIT ----
function renderLogHistory(){
  const el = document.getElementById('logHistory');
  if(!el) return;
  lvSavedNoteRefresh(); // (a refresh round redraws only this list on the visit form: the saved customer's note follows its save here too)
  const list = [...visibleVisits()].sort((a,b)=>(b.ts||0)-(a.ts||0) || b.date.localeCompare(a.date)).slice(0,12);
  if(!list.length){ el.innerHTML = '<div class="empty">No visits logged yet.</div>'; return; }
  el.innerHTML = list.map(v=>{
    const c = clinics.find(x=>x.id===v.clinicId);
    return `<div class="card" style="padding:10px 14px;">
      <div class="row-between">
        <div>
          <div class="clinic-name" style="font-size:13.5px;">${v.callOnly?(CHANNEL_LABELS[v.channel]||'📞')+' ':''}${v.orderOnly?'🛒 ':''}<span dir="auto">${esc(clinicNameOf(v.clinicId, v))}</span></div>
          <div class="clinic-sub">${fmtDate(v.date)} · ${esc(v.rep)}${jointTag(v)}${v.orderTaken?' · '+money(v.orderTotal):''}${rxShortHTML(v)}</div>
        </div>
        ${canEditVisit(v)?`<button class="chip small" onclick="openEditVisit('${jsArg(v.id)}')">${I('pencil')}</button>`:''}
      </div>
    </div>`;
  }).join('');
}
// Who a visit can be filed under. A supervisor visits clinics too, so his own
// name always comes first — whether or not "Also sells" is switched on.
function logAsOptions(){
  return currentUser.role==='supervisor' ? [currentUser.name, ...REPS.filter(r=>r!==currentUser.name)] : [currentUser.name];
}
// Everyone who can be the second person on a joint visit: the sellers plus
// the supervisors (a joint visit with the supervisor is the common case).
function jointPeople(){
  const sups = staff.filter(s=>s.role==='supervisor').map(s=>s.name);
  return [...REPS, ...sups.filter(n=>!REPS.includes(n))];
}
function prepLogView(qClinicId){
  _logFormGen++; setLogFormBusy(false); setNewCustBusy(false); // a new form: never locked by a save of an earlier one (saveVisit, saveNewCustomer)
  _lvNewSaved = null; // …nor showing a customer an earlier form saved
  renderLogHistory();
  const asOpts = logAsOptions();
  logAsRep = asOpts.includes(logAsRep) ? logAsRep : (REPS.includes(currentUser.name) || !REPS.length ? currentUser.name : REPS[0]);
  const wrap = document.getElementById('logAsWrap');
  if(currentUser.role==='supervisor'){
    wrap.style.display = 'block';
    document.getElementById('logAsChips').innerHTML = asOpts.map(r=>`<div class="chip ${logAsRep===r?'on':''}" onclick="setLogAsRep('${jsArg(r)}')">${esc(r)}</div>`).join('');
  } else {
    wrap.style.display = 'none';
  }
  jointReps = [];
  renderJointChips();
  selectedClinicId = qClinicId || null;
  selectedDoctorIds = [];
  rxOn = false; rxDrafts.log = Object.create(null); // a new form starts at "No", nothing typed (drawn by renderClinicSelect below)
  newClinicMode = false;
  document.getElementById('clinicSearchLog').value='';
  document.getElementById('newClinicFields').style.display='none';
  document.getElementById('newClinicName').value='';
  document.getElementById('newClinicContact').value='';
  document.getElementById('newClinicPhone').value='';
  { const a = document.getElementById('newClinicAsk'); if(a) a.innerHTML = ''; }
  renderClinicSelect(qClinicId||null);

  document.getElementById('prodSearchLog').value='';
  selectedProducts = [];
  draftOrders = [];
  renderProductChips();

  noOrderReason = null;
  visitMood = null; renderMoodChips();
  visitPhotos = [];
  renderVisitPhotos();
  setOrder(false);
  document.getElementById('noOrderOther').value='';
  document.getElementById('visitNotes').value='';

  const qd = document.getElementById('quickDates');
  const opts = [{l:'+3 days', d:3},{l:'+1 week', d:7},{l:'+2 weeks', d:14},{l:'+1 month', d:30}];
  qd.innerHTML = opts.map(o=>`<button data-days="${o.d}" onclick="pickQuickDate(${o.d})">${o.l}</button>`).join('');
  document.getElementById('followUpDate').value='';
  lvClearFlags();
  lvPaint();
}
function setLogAsRep(r){
  logAsRep = r;
  jointReps = jointReps.filter(x => x !== r);   // the one logging is not her own colleague
  renderClinicSelect();
  document.getElementById('logAsChips').querySelectorAll('.chip').forEach(c=>c.classList.toggle('on', c.textContent===r));
  renderJointChips();
  lvPaint();
}
// ---- JOINT (DOUBLE) VISITS ----
function renderJointChips(){
  const el = document.getElementById('jointChips');
  const wrap = document.getElementById('jointWrap');
  if(!el) return;
  const options = jointPeople().filter(r=>r!==logAsRep);
  if(wrap) wrap.style.display = options.length ? 'block' : 'none';
  jointReps = jointReps.filter(r => options.includes(r));
  el.innerHTML = `<div class="chip small ${!jointReps.length?'on':''}" role="checkbox" aria-checked="${!jointReps.length}" onclick="setJointRep(null)">Solo</div>`
    + options.map(r=>`<div class="chip small ${jointReps.includes(r)?'on':''}" role="checkbox" aria-checked="${jointReps.includes(r)}" onclick="setJointRep('${jsArg(r)}')">🤝 ${esc(r)}</div>`).join('');
}
// "Solo" clears the colleagues; a colleague's chip adds or takes off that person (v132: as many as were there)
function setJointRep(r){
  if(r == null) jointReps = [];
  else { const i = jointReps.indexOf(r); if(i >= 0) jointReps.splice(i, 1); else jointReps.push(r); }
  renderJointChips(); lvPaint();
}
// ---- AN EVENT (v132, the owner's request of 3 Dec) ----
// A visit that is not at a clinic: a conference, an exhibition, an open day — over one day or several. Each day is
// one field visit (his rule: every day counts as a visit), saved as its own visit record under one eventId
// (UMCore.eventVisits), so every count of field visits — the KPI's visits a day, the home, the week, the e-mail —
// takes it as it is. Optional: the clinic it was held with (its last visit moves to the event's last day). The days
// are those that happened (the last one today at the latest, at most 14, from at most 62 days back: eventCheck).
// Who attended: a rep always herself; the supervisor picks (himself first when he was there) — the first is the one
// it is logged under, the others are on it as on a joint visit.
let _evt = { people: [], clinicId: null, busy: false };
function openEventLog(){
  const me = currentUser.name, t = todayStr();
  _evt = { people: [me], clinicId: null, busy: false };
  showModal(`
    <h3 style="margin-top:0;" data-ic="calendar">Log an event</h3>
    <p style="color:var(--muted); font-size:13px; margin-top:-6px;">A conference, an exhibition or another event instead of a clinic. Each day of it counts as one field visit for everyone who attended.</p>
    <label for="evtName">Event name</label>
    <input type="text" id="evtName" dir="auto" maxlength="120" placeholder="e.g. a dental congress or exhibition">
    <label for="evtPlace">Place <span class="lv-soft">(optional)</span></label>
    <input type="text" id="evtPlace" dir="auto" maxlength="120" placeholder="Hotel, hall, city…">
    <div class="evt-dates">
      <div><label for="evtFrom">First day</label><input type="date" id="evtFrom" value="${esc(t)}" max="${esc(t)}" oninput="evtDaysNote()"></div>
      <div><label for="evtTo">Last day</label><input type="date" id="evtTo" value="${esc(t)}" max="${esc(t)}" oninput="evtDaysNote()"></div>
    </div>
    <div class="ap-note" id="evtDays"></div>
    <label>Who attended</label>
    <div class="chip-row" id="evtPeople"></div>
    <label for="evtClinicSearch">Held with a clinic? <span class="lv-soft">(optional)</span></label>
    <input type="text" id="evtClinicSearch" placeholder="Search clinics..." oninput="renderEvtClinics()" style="margin-bottom:8px;">
    <div id="evtClinicPick"></div>
    <label for="evtNotes">Notes</label>
    <textarea id="evtNotes" dir="auto" placeholder="What happened at the event, who you met, what to follow up…"></textarea>
    <button class="btn" id="evtSave" onclick="saveEventLog()">Save event</button>
  `);
  renderEvtPeople(); renderEvtClinics(); evtDaysNote();
}
function evtPeopleOptions(){ return currentUser.role === 'supervisor' ? jointPeople() : [currentUser.name].concat(jointPeople().filter(r => r !== currentUser.name)); }
function renderEvtPeople(){
  const el = document.getElementById('evtPeople'); if(!el) return;
  const me = currentUser.name, mine = currentUser.role !== 'supervisor';
  el.innerHTML = evtPeopleOptions().map(r => { const on = _evt.people.includes(r), lock = mine && r === me;
    return `<div class="chip small ${on ? 'on' : ''}" role="checkbox" aria-checked="${on}"${lock ? ' aria-disabled="true"' : ` onclick="evtTogglePerson('${jsArg(r)}')"`}>${r === me ? '' : '🤝 '}${esc(r)}</div>`; }).join('');
}
function evtTogglePerson(r){
  if(currentUser.role !== 'supervisor' && r === currentUser.name) return;   // a rep logs the events she attended
  const i = _evt.people.indexOf(r); if(i >= 0) _evt.people.splice(i, 1); else _evt.people.push(r);
  renderEvtPeople(); evtDaysNote();
}
// "3 days — 3 field visits for each person who attended", or what is wrong with the dates, as they are typed
function evtDaysNote(){
  const el = document.getElementById('evtDays'); if(!el) return;
  const ck = UMCore.eventCheck({ name: 'x', from: (document.getElementById('evtFrom') || {}).value, to: (document.getElementById('evtTo') || {}).value, attendees: ['x'] }, todayStr());
  const e = ck.errors[0];
  el.className = 'ap-note' + (e ? ' warn' : ' ok');
  el.textContent = e ? evtErrText(e) : (ck.days.length === 1 ? '1 day — counts as 1 field visit for each person who attended' : `${ck.days.length} days — count as ${ck.days.length} field visits for each person who attended`);
}
function evtErrText(e){
  return { 'name-missing': 'Enter the event name', 'from-missing': 'Pick the first day', 'to-missing': 'Pick the last day', 'to-before-from': 'The last day is before the first day',
    'to-future': 'Log the days that have happened — the last day is today at the latest', 'from-too-old': 'The first day is more than 62 days ago',
    'too-long': 'An event is at most 14 days', 'nobody': 'Pick who attended' }[e.kind] || 'Check the event';
}
function renderEvtClinics(){
  const el = document.getElementById('evtClinicPick'); if(!el) return;
  if(_evt.clinicId){
    const c = clinics.find(x => x.id === _evt.clinicId);
    if(c){ el.innerHTML = `<div class="card pick-sel"><div class="row-between"><div style="display:flex; align-items:center; gap:11px; min-width:0;"><span class="cls cls-${clsKey(c.cls)}">${esc(c.cls||'-')}</span><div class="clinic-name" dir="auto">${esc(c.name)}</div></div>
      <button class="del" onclick="_evt.clinicId=null; renderEvtClinics();" aria-label="Remove the clinic">&times;</button></div></div>`; return; }
    _evt.clinicId = null;
  }
  const q = ((document.getElementById('evtClinicSearch') || {}).value || '').toLowerCase().trim();
  if(!q){ el.innerHTML = `<div style="color:var(--muted); font-size:12.5px;">None — a general event. Type to find a clinic it was held with.</div>`; return; }
  let pool = clinics.filter(c => c && c.cls !== 'Closed' && String(c.name || '').toLowerCase().includes(q));
  if(currentUser.role !== 'supervisor') pool = pool.filter(c => c.rep === currentUser.name);
  pool = pool.sort((a, b) => String(a.name).localeCompare(String(b.name))).slice(0, 8);
  el.innerHTML = pool.length ? `<div class="lrows">` + pool.map(c => `
    <div class="lrow clickable" role="button" tabindex="0" onclick="_evt.clinicId='${jsArg(c.id)}'; renderEvtClinics();" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click();}">
      <span class="cls cls-${clsKey(c.cls)}">${esc(c.cls||'-')}</span>
      <div class="lr-t"><div class="clinic-name" dir="auto">${esc(c.name)}</div><div class="clinic-sub">${esc(c.rep||'')}</div></div>
      <svg class="svgi lr-go" aria-hidden="true"><use href="#i-chev"/></svg>
    </div>`).join('') + `</div>` : `<div style="color:var(--muted); font-size:13px;">No clinic matches.</div>`;
}
async function saveEventLog(){
  if(_evt.busy){ showToast('Already saving…'); return; }
  const val = id => ((document.getElementById(id) || {}).value || '').trim();
  const ck = UMCore.eventCheck({ name: val('evtName'), place: val('evtPlace'), from: val('evtFrom'), to: val('evtTo'), attendees: _evt.people }, todayStr());
  if(ck.errors.length){
    const e = ck.errors[0], f = { name: 'evtName', from: 'evtFrom', to: 'evtTo' }[e.field];
    showToast('⚠️ ' + evtErrText(e)); if(f){ const x = document.getElementById(f); if(x) x.focus(); } return;
  }
  const me = currentUser.name, sup = currentUser.role === 'supervisor';
  const rep = sup ? (ck.attendees.includes(me) ? me : ck.attendees.find(r => evtPeopleOptions().includes(r))) : me;
  if(!rep || (!sup && !ck.attendees.includes(me))){ showToast('⚠️ Pick who attended'); return; }
  const recs = UMCore.eventVisits({ eventId: uid(), name: ck.name, place: ck.place, days: ck.days, clinicId: _evt.clinicId, rep,
    withReps: ck.attendees.filter(r => r !== rep), notes: val('evtNotes'), ts: Date.now() });
  const c = _evt.clinicId ? clinics.find(x => x.id === _evt.clinicId) : null, last = recs[recs.length - 1].date;
  const was = c ? c.lastVisit : null, moveLast = !!c && (!c.lastVisit || c.lastVisit < last);
  _evt.busy = true; const btn = document.getElementById('evtSave'); if(btn){ btn.disabled = true; btn.textContent = trOf('Saving…') || 'Saving…'; }
  try{
    visits.push(...recs);
    if(moveLast) c.lastVisit = last;                             // the clinic it was held with: seen on the event's last day
    const [vs, cs] = await Promise.all([persistFor('visits'), moveLast ? persistTold('clinics') : Promise.resolve(null)]);
    const vo = vs.outcome || {};
    if(!(vs.ok || sentSince('visits', vs)) && (vo.denied || vo.tooLarge)){
      // refused, or this month's visits too large: the event is in no list and never uploads — it comes off, the sheet keeps what was typed
      const ids = new Set(recs.map(r => r.id)); visits = visits.filter(v => !(v && ids.has(v.id)));
      const putBack = moveLast && c.lastVisit === last && !!(cs && cs.ok);   // its "last visit" was saved with the event that did not land
      if(moveLast && c.lastVisit === last) c.lastVisit = was;
      showToast(visitSaveMsg(vs, null), 9000);
      renderAll();
      if(putBack) persistTold('clinics');                          // …put back, in the background (its own notices say if that fails)
      return;
    }
    closeModal();
    saveToastAll([[vs, 'visits'], [cs, 'clinics']], recs.length === 1 ? 'Event logged — 1 day counted as a field visit' : `Event logged — ${recs.length} days counted as field visits`);
    renderAll();
  } finally {
    _evt.busy = false; const b2 = document.getElementById('evtSave'); if(b2){ b2.disabled = false; b2.textContent = trOf('Save event') || 'Save event'; }
  }
}
function renderClinicSelect(qClinicId){
  if(qClinicId!==undefined && qClinicId!==null) selectedClinicId = qClinicId;
  const q = (document.getElementById('clinicSearchLog').value||'').toLowerCase().trim();
  const listEl = document.getElementById('clinicPickList');
  const cardEl = document.getElementById('selectedClinicCard');

  if(selectedClinicId){
    const c = clinics.find(x=>x.id===selectedClinicId);
    if(c){
      listEl.style.display='none';
      document.getElementById('newClinicBtn').style.display='none';
      cardEl.style.display='block';
      cardEl.innerHTML = `<div class="card">
        <div class="row-between">
          <div style="display:flex; align-items:center; gap:11px;">
            <span class="cls cls-${clsKey(c.cls)}">${esc(c.cls||'-')}</span>
            <div>
              <div class="clinic-name">${esc(c.name)}</div>
              <div class="clinic-sub">${esc(c.rep||'')}${c.account?' · '+esc(c.account):''}${c.isNew?' · 🆕 New customer':''}</div>
            </div>
          </div>
          <button class="chip small" onclick="clearClinicPick()">Change</button>
        </div>
        ${sellHintLine(c)}
      </div>${lvSavedCustomerHTML(c)}`;
      renderDoctorPick(c);
      lvPaint();
      return;
    }
  }
  cardEl.style.display='none'; cardEl.innerHTML = ''; // (nothing of the clinic picked before — its saved-customer note — stays behind, hidden)
  if(newClinicMode){ // a new customer being typed (a redraw meanwhile — "Logging as" changed): its fields stay, never the list beside them
    listEl.style.display='none';
    document.getElementById('newClinicBtn').style.display='none';
    lvNewCustomerHint();
    renderRxStep();
    return;
  }
  listEl.style.display='block';
  document.getElementById('newClinicBtn').style.display='block';
  // Step 2 stays visible with a hint, so the numbered steps never skip 1 → 3.
  document.getElementById('doctorPickWrap').style.display='block';
  document.getElementById('doctorPickChips').innerHTML =
    `<div style="color:var(--muted); font-size:13px; padding:2px 0 4px;">Pick the clinic in step 1 first — its doctors will appear here to tap.</div>`;
  document.getElementById('docTipLink').innerHTML = '';
  renderRxStep();

  const mine = clinics.filter(c=>c.rep===logAsRep && c.cls!=='Closed');
  const others = currentUser.role==='supervisor' ? clinics.filter(c=>c.rep!==logAsRep && c.cls!=='Closed') : [];
  const filt = c => c.name.toLowerCase().includes(q);
  let list = [...mine.filter(filt).sort((a,b)=>a.name.localeCompare(b.name)),
              ...others.filter(filt).sort((a,b)=>a.name.localeCompare(b.name))];
  if(!q) list = list.slice(0,8);
  if(list.length===0){
    listEl.innerHTML = `<div class="card" style="color:var(--muted); font-size:13.5px; margin:0;">No clinic matches "${esc(q)}". Add it as a new customer below.</div>`;
    lvPaint();
    return;
  }
  // rows as in Recent Activity: the class badge, the name, "2 doctors · owner", a chevron
  listEl.innerHTML = `<div class="lrows">` + list.map(c=>`
    <div class="lrow clickable" role="button" tabindex="0" onclick="pickClinic('${jsArg(c.id)}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();pickClinic('${jsArg(c.id)}');}">
      <span class="cls cls-${clsKey(c.cls)}">${esc(c.cls||'-')}</span>
      <div class="lr-t">
        <div class="clinic-name">${esc(c.name)}</div>
        <div class="clinic-sub">${(c.doctors||[]).length} doctor${(c.doctors||[]).length===1?'':'s'}${c.rep!==logAsRep?' · '+esc(c.rep):''}</div>
      </div>
      <svg class="svgi lr-go" aria-hidden="true"><use href="#i-chev"/></svg>
    </div>`).join('') + `</div>` + (!q && (mine.length+others.length)>8 ? `<div class="lv-more">Search to see all ${mine.length+others.length} clinics</div>` : '');
  lvPaint();
}
function clsColor(cls){
  return {A:'#34C759',B:'#57B85D',C:'#FF9500',D:'#C7C7CC',F:'#FF3B30'}[cls] || '#C7C7CC';
}
function pickClinic(id){
  selectedClinicId = id;
  newClinicMode = false;
  document.getElementById('newClinicFields').style.display='none';
  renderClinicSelect();
}
// The single strongest suggestion, shown while the visit is being logged.
function sellHintLine(c){
  const g = clinicSellGuide(c.id);
  const top = g.lapsed[0] || g.upsell[0] || g.cross[0];
  if(!top) return '';
  const tag = g.lapsed[0] ? 'Re-order' : g.upsell[0] ? 'Up-sell' : 'Cross-sell';
  return `<div style="margin-top:10px; padding-top:9px; border-top:1px dashed var(--line); font-size:12.5px; line-height:1.45;">
    <span style="font-weight:800; font-size:10px; letter-spacing:.06em; color:var(--muted); text-transform:uppercase;">${tag}</span>
    <div style="font-weight:700;">${esc(top.product)}</div>
    <div style="color:var(--muted); font-size:11.5px;">${esc(top.reason)}</div>
  </div>`;
}
function clearClinicPick(){
  selectedClinicId = null;
  selectedDoctorIds = [];
  _lvNewSaved = null; // a customer saved here stays on the list (it is real): the form no longer points at it
  rxClearDraft('log'); // the pads typed were for that clinic's people
  document.getElementById('clinicSearchLog').value='';
  renderClinicSelect();
}
function startNewClinic(){
  newClinicMode = true;
  selectedClinicId = null;
  document.getElementById('newClinicFields').style.display='block';
  document.getElementById('clinicPickList').style.display='none';
  document.getElementById('newClinicBtn').style.display='none';
  document.getElementById('newClinicClsChips').innerHTML = ['A','B','C','D','F'].map(c=>`<div class="chip small" data-cls="${c}" onclick="pickModalCls(this)">${c}</div>`).join('');
  document.getElementById('newClinicAcctChips').innerHTML = ACCOUNT_TYPES.map(a=>`<div class="chip small" data-acct="${a}" onclick="pickModalCls(this)">${a}</div>`).join('');
  lvNewCustomerHint();
  renderRxStep(); // a new customer has no people on file yet: only "the clinic (no one person)"
  lvPaint();
}
// Step 2 while a new customer is typed: how its people come — the customer saved first ("Save customer"), then tapped or added there.
function lvNewCustomerHint(){
  document.getElementById('doctorPickWrap').style.display='block';
  document.getElementById('doctorPickChips').innerHTML =
    `<div style="color:var(--muted); font-size:13px; padding:2px 0 4px;">Tap “Save customer” in step 1 first — then add the people you met here.</div>`;
  document.getElementById('docTipLink').innerHTML = '';
}
function cancelNewClinic(){
  newClinicMode = false;
  rxClearDraft('log');
  { const a = document.getElementById('newClinicAsk'); if(a) a.innerHTML = ''; } // its sales question goes with it
  document.getElementById('newClinicFields').style.display='none';
  renderClinicSelect();
}
function renderDoctorPick(c){
  const wrap = document.getElementById('doctorPickWrap');
  const chips = document.getElementById('doctorPickChips');
  const tip = document.getElementById('docTipLink');
  wrap.style.display='block';
  const docs = c.doctors||[];
  // the contact person typed with a customer this form saved: offered as a person met (the same "Add doctor" sheet,
  // the name filled in) — never made a doctor by itself (it may be the receptionist or the manager)
  const sug = lvContactSuggestion(c);
  chips.innerHTML = docs.map(d=>{
    const pb = SPECIALTY_PLAYBOOK[d.title];
    return `<div class="chip small ${selectedDoctorIds.includes(d.id)?'on':''}" onclick="pickDoctorSeen('${jsArg(d.id)}')">${pb?pb.icon+' ':''}${esc(d.name)}</div>`;
  }).join('') + (sug ? `<div class="chip small lv-sug" id="lvContactSug" data-name="${esc(sug)}" onclick="openQuickAddDoctor('${jsArg(c.id)}', this.dataset.name)"><span>+ Add</span> <span dir="auto">${esc(sug)}</span></div>` : '')
    + `<div class="chip small" onclick="openQuickAddDoctor('${jsArg(c.id)}')">+ Add doctor</div>`;
  const d = docs.find(x=>x.id===selectedDoctorIds[selectedDoctorIds.length-1]);
  if(d && d.title && SPECIALTY_PLAYBOOK[d.title]){
    const pb = SPECIALTY_PLAYBOOK[d.title];
    tip.innerHTML = `<div class="card clickable" style="margin-top:10px; background:${pb.color}14; border-inline-start:4px solid ${pb.color};" onclick="openPlaybook('${jsArg(d.title)}')">
      <div style="font-size:12px; font-weight:700; color:${pb.color}; text-transform:uppercase; letter-spacing:.05em;">${pb.icon} ${esc(d.title)}</div>
      <div style="font-size:13px; margin-top:5px; line-height:1.5;">${esc(pb.lead[0])}</div>
      <div style="font-size:12.5px; color:${pb.color}; font-weight:600; margin-top:6px;">Open full playbook ›</div>
    </div>`;
  } else { tip.innerHTML=''; }
  renderRxStep(); // one block per person met
  lvPaint();
}
function pickDoctorSeen(id){
  if(selectedDoctorIds.includes(id)){
    selectedDoctorIds = selectedDoctorIds.filter(x=>x!==id);
    rxDropPerson('log', id); // a person un-tapped takes the pads typed for them along (like a deselected product)
  }
  else selectedDoctorIds.push(id);
  const c = clinics.find(x=>x.id===selectedClinicId);
  if(c) renderDoctorPick(c);
}
// Who was met, by name as well as by record id (v119): a doctor record that
// is later lost can be put back from the visits that met them.
function visitDoctorNames(clinicId, ids){
  const c = clinics.find(x => x && x.id === clinicId), out = {};
  (ids || []).forEach(id => { const d = c && (c.doctors || []).find(x => x && x.id === id); if(d && d.name) out[id] = d.name; });
  return Object.keys(out).length ? out : null;
}
// name: filled in for the person offered in step 2 (the contact typed with a new customer) — saved only by "Save doctor"
function openQuickAddDoctor(clinicId, name){
  showModal(`
    <h3 style="margin-top:0;" data-ic="stethoscope">Add doctor</h3>
    <input type="text" id="newDocName" dir="auto" placeholder="Doctor name" value="${esc(name || '')}">
    <label>Specialty</label>
    <div class="chip-row" id="newDocTitleChips">${SPECIALTIES.map(t=>`<div class="chip small" data-title="${t}" onclick="pickDocTitle(this)">${SPECIALTY_PLAYBOOK[t].icon} ${t}</div>`).join('')}</div>
    <button class="btn" onclick="quickAddDoctorSave('${jsArg(clinicId)}')">Save doctor</button>
  `);
}
async function quickAddDoctorSave(clinicId){
  // Adds the doctor and selects them as "who you met" — the reason the user
  // opened this sheet mid-logging. Stays open if validation failed, or if the
  // doctor's save can never land as it is (addDoctor takes them back off the
  // clinic then: the sheet keeps the name typed, the toast says why).
  const r = await addDoctor(clinicId);
  if(r && r.ids.length){
    r.ids.forEach(id => { if(!selectedDoctorIds.includes(id)) selectedDoctorIds.push(id); }); // new AND already-listed ones
    closeModal();
    renderClinicSelect();
  }
}
function quickLogFrom(clinicId){ switchView('log'); prepLogView(clinicId); }
function onClinicPick(){}
function renderProductChips(){
  const q = (document.getElementById('prodSearchLog').value||'').toLowerCase();
  const chips = document.getElementById('productChips');
  const list = products.filter(p=>p.name.toLowerCase().includes(q) || (p.brand||'').toLowerCase().includes(q));
  if(!list.length){ chips.innerHTML = `<div style="color:var(--muted); font-size:13px; padding:6px 0;">No products match.</div>`; return; }
  const byBrand = {};
  list.forEach(p=>{ const b = p.brand||'Other'; (byBrand[b]=byBrand[b]||[]).push(p); });
  const brands = Object.keys(byBrand).sort((a,b)=>byBrand[b].length-byBrand[a].length || a.localeCompare(b));
  brands.forEach(b=>byBrand[b].sort((x,y)=>x.name.localeCompare(y.name)));
  chips.innerHTML = brands.map(b=>`
    <div class="chip-brand-group">
      <div class="chip-brand-label"><span class="swatch" style="background:${brandColor(b)}"></span>${esc(b)}</div>
      <div class="chip-row">
        ${byBrand[b].map(p=>`<div class="chip small withimg ${selectedProducts.includes(productKey(p))?'on':''}" data-id="${productKey(p)}" onclick="toggleProductChip('${jsArg(productKey(p))}')">${prodThumb(p,'pthumb')}<span>${esc(p.name)}</span></div>`).join('')}
      </div>
    </div>`).join('');
  lvPaint();
}
function toggleProductChip(id){
  if(selectedProducts.includes(id)){
    selectedProducts = selectedProducts.filter(x=>x!==id);
    draftOrders.forEach(o=>{ if(o.qty) delete o.qty[id]; }); // a deselected product leaves the order too
  }
  else { selectedProducts.push(id); }
  renderProductChips();
  if(orderTaken) renderOrders();
}
function renderNoOrderChips(){
  document.getElementById('noOrderChips').innerHTML = NO_ORDER_REASONS.map(r=>`<div class="chip small ${noOrderReason===r?'on':''}" onclick="pickNoOrderReason('${jsArg(r)}')">${r}</div>`).join('');
}
function pickNoOrderReason(r){
  noOrderReason = (noOrderReason===r) ? null : r;
  renderNoOrderChips();
  lvPaint();
}
function setOrder(val){
  orderTaken = val;
  document.getElementById('orderYes').classList.toggle('on', val);
  document.getElementById('orderNo').classList.toggle('on', !val);
  document.getElementById('orderItemsWrap').style.display = val ? 'block' : 'none';
  document.getElementById('noOrderWrap').style.display = val ? 'none' : 'block';
  if(!val) renderNoOrderChips();
  if(val){
    if(draftOrders.length===0) draftOrders = [newDraftOrder()];
    renderOrders();
  }
  lvPaint();
}
function newDraftOrder(){
  const o = {id:uid(), qty:{}, discountPct:0, notes:''};
  selectedProducts.forEach(pid=>{ o.qty[pid]=1; });
  return o;
}
function addAnotherOrder(){
  draftOrders.push(newDraftOrder());
  renderOrders();
}
function removeDraftOrder(oid){
  draftOrders = draftOrders.filter(o=>o.id!==oid);
  if(draftOrders.length===0) draftOrders = [newDraftOrder()];
  renderOrders();
}
// An amount of the form in the screen's language: "9.81 KD" in English (harness-read), "9.81 د.ك" in Arabic, the
// figure kept left to right inside the Arabic line.
function moneyUi(n){ return money(n); }   // money() itself follows the language now (one formatter)
function orderGross(o){ return UMCore.orderGross(o, products); }
function orderNet(o){ return UMCore.orderNet(o, products); }
function renderOrders(){
  const wrap = document.getElementById('ordersContainer');
  if(selectedProducts.length===0){
    wrap.innerHTML = `<div class="card" style="color:var(--muted); font-size:13px;">Select products above first, then set quantities and discount here.</div>`;
    updateOrderTotalDisplay();
    return;
  }
  wrap.innerHTML = draftOrders.map((o,idx)=>{
    const gross = orderGross(o);
    const net = orderNet(o); // the same rounded figure the saved order carries
    const disc = Math.round((gross-net)*1000)/1000;
    return `<div class="card">
      <div class="row-between" style="margin-bottom:8px;">
        <strong style="font-size:14px;">Order ${idx+1}</strong>
        ${draftOrders.length>1?`<button class="del" onclick="removeDraftOrder('${jsArg(o.id)}')">&times;</button>`:''}
      </div>
      ${(()=>{
        const opsByBrand = {};
        selectedProducts.forEach(pid=>{
          const p = findProduct(pid);
          if(!p) return;
          const b = p.brand||'Other';
          (opsByBrand[b]=opsByBrand[b]||[]).push(p);
        });
        const obBrands = Object.keys(opsByBrand).sort((a,b)=>opsByBrand[b].length-opsByBrand[a].length || a.localeCompare(b));
        obBrands.forEach(b=>opsByBrand[b].sort((x,y)=>x.name.localeCompare(y.name)));
        return obBrands.map(b=>`
          <div class="chip-brand-label" style="margin-top:10px;"><span class="swatch" style="background:${brandColor(b)}"></span>${esc(b)}</div>
          ${opsByBrand[b].map(p=>{
            const key = productKey(p);
            const q = o.qty[key]||0;
            return `<div class="qty-row">
              ${prodThumb(p,'pthumb')}
              <div class="pname">${esc(p.name)}<br><span style="color:var(--muted); font-size:12px;">${p.price!=null?money(p.price)+' each':'no price'}</span></div>
              <div class="stepper">
                <button type="button" onclick="bumpQty('${jsArg(o.id)}','${jsArg(key)}',-1)" ${q<=0?'disabled':''} aria-label="less">−</button>
                <input class="val" type="number" inputmode="numeric" pattern="[0-9]*" min="0" max="9999" step="1" value="${numAttr(q)||0}" id="q-${esc(o.id)}-${slugify(key)}" aria-label="quantity"
                  onfocus="this.select()" oninput="setQtyLive('${jsArg(o.id)}','${jsArg(key)}',this.value)" onchange="setQty('${jsArg(o.id)}','${jsArg(key)}',this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault(); this.blur();}">
                <button type="button" onclick="bumpQty('${jsArg(o.id)}','${jsArg(key)}',1)" aria-label="more">+</button>
              </div>
            </div>`;
          }).join('')}`).join('');
      })()}
      <div style="padding:12px 0 4px; border-top:1px solid var(--line);">
        <div style="font-size:14px; font-weight:600; margin-bottom:2px;">Discount</div>
        <div class="disc-chips">
          ${DISCOUNT_PRESETS.map(d=>`<div class="chip ${(o.discountPct||0)===d?'on':''}" data-pct="${d}" onclick="setDraftDiscount('${jsArg(o.id)}',${d})">${d===0?'None':d+'%'}</div>`).join('')}
          <input class="disc-other ${DISCOUNT_PRESETS.includes(o.discountPct||0)?'':'on'}" type="number" inputmode="decimal" min="0" max="100" step="0.5" placeholder="Other %" aria-label="other discount percent"
            value="${DISCOUNT_PRESETS.includes(o.discountPct||0)?'':numAttr(o.discountPct)}" onchange="setDraftDiscountTyped('${jsArg(o.id)}',this)" onkeydown="if(event.key==='Enter'){event.preventDefault(); this.blur();}">
        </div>
      </div>
      <div style="font-size:13px; color:var(--muted); padding-top:10px;">
        <div class="row-between"><span>Subtotal</span><span>${moneyUi(gross)}</span></div>
        <div class="row-between"><span>Discount (${o.discountPct||0}%)</span><span style="color:var(--coral-ink);">− ${moneyUi(disc)}</span></div>
        <div class="row-between" style="color:var(--ink); font-weight:700; margin-top:4px;"><span>Net</span><span>${moneyUi(net)}</span></div>
      </div>
      <input type="text" placeholder="Order notes (optional)" dir="auto" value="${esc(o.notes)}" oninput="setDraftNotes('${jsArg(o.id)}',this.value)" style="margin-top:10px;">
    </div>`;
  }).join('');
  updateOrderTotalDisplay();
}
// Discount presets offered as one-tap chips (any other percentage can be typed).
const DISCOUNT_PRESETS = [0,5,10,15,20,25,30,40];
function bumpQty(oid,pid,delta){
  const o = draftOrders.find(x=>x.id===oid); if(!o) return;
  o.qty[pid] = Math.max(0, (o.qty[pid]||0) + delta);
  renderOrders();
}
// A quantity typed straight into the box: whole units, never negative, capped
// so a stray keypress cannot turn 12 into 12000 unnoticed.
function cleanQty(val){
  let n = Number(String(val).trim());
  if(!isFinite(n)) n = Number(String(val).replace(/[^\d.]/g, '')); // "12 pcs" → 12
  n = Math.floor(n);
  if(!isFinite(n) || n < 0) return 0; // a minus sign is never a quantity
  return Math.min(9999, n);
}
// While typing: keep the field focused, refresh the money lines only.
function setQtyLive(oid,pid,val){
  const o = draftOrders.find(x=>x.id===oid); if(!o) return;
  if(String(val).trim()==='') return; // mid-edit (cleared to retype) — wait for the final value
  o.qty[pid] = cleanQty(val);
  refreshOrderTotalsOnly();
  updateOrderTotalDisplay();
}
// On leaving the field: settle the value IN PLACE. Rebuilding the card here
// would swallow the tap that caused the blur (the +, a chip, the next box).
function setQty(oid,pid,val){
  const o = draftOrders.find(x=>x.id===oid); if(!o) return;
  const q = o.qty[pid] = cleanQty(val);
  const el = document.getElementById('q-'+oid+'-'+slugify(pid));
  if(el){
    if(el.value !== String(q)) el.value = q;
    const minus = el.previousElementSibling; if(minus && minus.tagName==='BUTTON') minus.disabled = q<=0;
  }
  refreshOrderTotalsOnly();
}
// The typed "Other %" box: apply in place (chips unlit, box lit) — same reason.
function setDraftDiscountTyped(oid, inputEl){
  const o = draftOrders.find(x=>x.id===oid); if(!o) return;
  const raw = String(inputEl.value).trim();
  o.discountPct = raw==='' ? 0 : Math.min(100, Math.max(0, parseFloat(raw)||0)); // an emptied box is "no discount" — never a hidden one
  inputEl.value = o.discountPct;
  const preset = DISCOUNT_PRESETS.includes(o.discountPct);
  inputEl.classList.toggle('on', !preset);
  if(preset) inputEl.value = '';
  inputEl.parentElement.querySelectorAll('.chip').forEach(c=>c.classList.toggle('on', preset && Number(c.dataset.pct)===o.discountPct));
  refreshOrderTotalsOnly();
}
function setDraftDiscount(oid,val){
  const o = draftOrders.find(x=>x.id===oid); if(!o) return;
  o.discountPct = Math.min(100, Math.max(0, parseFloat(val)||0));
  renderOrders();
}
function setDraftNotes(oid,val){
  const o = draftOrders.find(x=>x.id===oid); if(!o) return;
  o.notes = val;
}
function refreshOrderTotalsOnly(){
  draftOrders.forEach((o,idx)=>{
    const card = document.getElementById('ordersContainer').children[idx];
    if(!card) return;
    const gross = orderGross(o), net = orderNet(o), disc = Math.round((gross-net)*1000)/1000;
    const box = card.querySelector('div[style*="font-size:13px"]');
    if(box){
      box.innerHTML = `<div class="row-between"><span>Subtotal</span><span>${moneyUi(gross)}</span></div>
        <div class="row-between"><span>Discount (${o.discountPct||0}%)</span><span style="color:var(--coral-ink);">− ${moneyUi(disc)}</span></div>
        <div class="row-between" style="color:var(--ink); font-weight:700; margin-top:4px;"><span>Net</span><span>${moneyUi(net)}</span></div>`;
    }
  });
  updateOrderTotalDisplay();
}
function updateOrderTotalDisplay(){
  const total = draftOrders.reduce((s,o)=>s+orderNet(o),0);
  document.getElementById('orderTotalDisplay').textContent = moneyUi(total);
  lvPaint();
}
function pickQuickDate(days){
  document.querySelectorAll('#quickDates button').forEach(b=>b.classList.toggle('on', parseInt(b.dataset.days)===days));
  const d = new Date(); d.setDate(d.getDate()+days);
  document.getElementById('followUpDate').value = localDateStr(d);
  lvPaint();
}

// ---- The form's summary panel, the step marks and the phone's rail (redesign, module 2) ----
// Everything shown is the form's own state — the values saveVisitNow reads — repainted on every change. Nothing is
// worked out here: the order total is the form's own "Visit total (after discount)", the pads its own total
// (rxDraftTotal), an order counts once a line has a quantity (as saveVisitNow saves it).
function lvState(){
  const val = id => { const e = document.getElementById(id); return e ? (e.value || '').trim() : ''; };
  const c = selectedClinicId ? clinics.find(x => x.id === selectedClinicId) : null;
  const rep = currentUser.role === 'supervisor' ? logAsRep : currentUser.name;
  return {
    c, isNew: !!newClinicMode, newName: newClinicMode ? val('newClinicName') : '',
    docs: c ? (c.doctors || []).filter(d => selectedDoctorIds.includes(d.id)).map(d => d.name) : [],
    prods: selectedProducts.map(id => productName(id)).filter(Boolean),
    pads: rxOn && rxReady() ? rxDraftTotal('log', rxRecipients('log') || []) : 0,
    order: !!orderTaken, total: (document.getElementById('orderTotalDisplay') || {}).textContent || '',
    hasItems: !!orderTaken && draftOrders.some(o => Object.keys(o.qty || {}).some(pid => (o.qty[pid] || 0) > 0 && selectedProducts.includes(pid))),
    reason: orderTaken ? '' : (noOrderReason || ''), reasonTyped: orderTaken || noOrderReason ? '' : val('noOrderOther'),
    follow: val('followUpDate'), notes: val('visitNotes'), photos: (typeof visitPhotos !== 'undefined' && visitPhotos ? visitPhotos.length : 0), mood: visitMood,
    rep, joint: jointReps.filter(x => x && x !== rep) };
}
// What saveVisitNow requires in the form's present state: the clinic (a new customer: its name), and who was met
// (not asked for a new customer — no one is on file yet).
function lvRequired(s){ return s.isNew ? [{ step: 1, ok: !!s.newName }] : [{ step: 1, ok: !!s.c }, { step: 2, ok: s.docs.length > 0 }]; }
function lvPaint(){
  const box = document.getElementById('lvSumRows');
  if(!box || typeof currentUser === 'undefined' || !currentUser) return;
  let s; try{ s = lvState(); }catch(e){ return; }
  const none = '<span class="lv-none" data-notr>—</span>', sep = '<span data-notr> · </span>';
  const names = (arr, max) => arr.slice(0, max).map(n => `<span dir="auto">${esc(n)}</span>`).join(`<span data-notr>${uiLang === 'ar' ? '،' : ','} </span>`) + (arr.length > max ? ` <small data-notr>+${arr.length - max}</small>` : '');
  const row = (key, icon, label, v) => `<div class="lv-row" data-sum="${key}"><span class="ic" aria-hidden="true">${I(icon)}</span><span class="k">${label}</span><span class="v">${v || none}</span></div>`;
  const mood = s.mood ? (VISIT_MOODS.find(m => m[0] === s.mood) || [])[1] : '';
  const extras = [mood ? `<span>${mood}</span>` : '', s.notes ? `<span dir="auto">${esc(s.notes.length > 70 ? s.notes.slice(0, 70) + '…' : s.notes)}</span>` : '', s.photos ? `<span>${s.photos} photo${s.photos === 1 ? '' : 's'}</span>` : ''].filter(Boolean).join(sep);
  let when = '';
  if(s.follow){ try{ when = `<span data-notr>${esc(new Date(s.follow + 'T00:00:00').toLocaleDateString(uiLocale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}</span>`; }catch(e){ when = `<span data-notr>${esc(s.follow)}</span>`; } }
  box.innerHTML =
    row('clinic', 'building', 'Clinic', s.c ? `<span dir="auto">${esc(s.c.name)}</span>` : s.newName ? `<span dir="auto">${esc(s.newName)}</span><span class="lv-pill">New customer</span>` : '')
    + row('people', 'users', 'People met', s.docs.length ? names(s.docs, 3) : '')
    + row('products', 'package', 'Products', s.prods.length ? names(s.prods, 2) : '')
    + row('rx', 'pill', 'Prescriptions', s.pads > 0 ? `<span>${rxPadsText(s.pads)}</span>` : '')
    + row('order', 'cart', 'Order', s.order ? (s.hasItems ? `<span data-sum-total>${esc(s.total)}</span>` : '') : `<span>No order</span>${s.reason ? sep + `<span>${esc(s.reason)}</span>` : s.reasonTyped ? sep + `<span dir="auto">${esc(s.reasonTyped)}</span>` : ''}`)
    + row('follow', 'calendar', 'Next visit', when)
    + row('extras', 'camera', 'Notes & photos', extras)
    + row('who', 'pencil', 'Logging as', `<span>${esc(s.rep || '')}</span>${s.joint.length ? sep + `<span>Joint with</span> ${names(s.joint, 3)}` : ''}`);
  const req = lvRequired(s), n = req.filter(r => r.ok).length, m = req.length;
  const bar = document.getElementById('lvProgBar'); if(bar) bar.style.width = (m ? Math.round(n / m * 100) : 0) + '%';
  const pt = document.getElementById('lvProgText'); if(pt){ const w = `${n} of ${m} required steps done`; if(pt.dataset.w !== w){ pt.dataset.w = w; pt.textContent = w; } pt.dataset.n = n; pt.dataset.m = m; }
  // the step marks (cards and rail): filled once the step holds an answer
  const done = { 1: s.isNew ? !!s.newName : !!s.c, 2: s.docs.length > 0, 3: s.prods.length > 0, 4: s.pads > 0, 5: s.order ? s.hasItems : !!(s.reason || s.reasonTyped), 6: !!s.follow, 7: !!(s.notes || s.photos || s.mood) };
  document.querySelectorAll('#view-log .lv-step[data-step]').forEach(el => { const ok = !!done[el.dataset.step]; el.classList.toggle('done', ok); if(ok && el.classList.contains('err')) lvClearFlags(Number(el.dataset.step)); });
  document.querySelectorAll('#lvRail .lv-dot').forEach(b => b.classList.toggle('done', !!done[b.dataset.go]));
  // "Who did you meet?" is asked for a clinic on the list, not for a new customer
  const t2 = document.getElementById('lvTag2');
  if(t2){ const w = s.isNew ? 'Optional' : 'Required'; if(t2.dataset.w !== w){ t2.dataset.w = w; t2.textContent = w; t2.classList.toggle('req', !s.isNew); } }
  const sr = document.getElementById('lvSearch1'); if(sr) sr.style.display = (s.c || s.isNew) ? 'none' : '';
  const who = document.getElementById('lvWho');
  if(who){ const a = document.getElementById('logAsWrap'), j = document.getElementById('jointWrap'); who.style.display = ((a && a.style.display !== 'none') || (j && j.style.display !== 'none')) ? '' : 'none'; }
  lvSavedNoteRefresh();
}
let _lvPaintT = 0;
function lvPaintSoon(){ clearTimeout(_lvPaintT); _lvPaintT = setTimeout(lvPaint, 0); }
// The phone's rail: a tap goes to the step.
function lvGo(n){ const el = document.querySelector(`#view-log .lv-step[data-step="${n}"]`); if(el){ try{ el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }catch(e){ el.scrollIntoView(); } } }
// A save that stopped at a check: the step says why, beside the toast (what is checked is saveVisitNow's own).
function lvFlag(step, text){
  const el = document.querySelector(`#view-log .lv-step[data-step="${step}"]`), note = document.getElementById('lvErr' + step);
  if(!el || !note) return;
  note.innerHTML = `${I('alert')}<span>${esc(text)}</span>`; note.hidden = false; el.classList.add('err');
  try{ el.scrollIntoView({ block: 'center' }); }catch(e){}
}
function lvClearFlags(step){
  (step ? [step] : [1, 2]).forEach(k => { const el = document.querySelector(`#view-log .lv-step[data-step="${k}"]`), note = document.getElementById('lvErr' + k);
    if(el) el.classList.remove('err'); if(note){ note.hidden = true; note.innerHTML = ''; } });
}
// every tap and keystroke in the form repaints the summary (after the form's own handler has run)
(function(){ const v = document.getElementById('view-log'); if(v) ['input', 'change', 'click'].forEach(t => v.addEventListener(t, lvPaintSoon)); })();

// Double-tap guard: repeated saves created duplicate visit rows in the field
// (verified against real exported data). It holds until the save settles —
// v122: it was 4 seconds, and a save still on its way after that (a slow
// cloud; a photo upload with no signal) let a second tap file the visit twice.
// It belongs to the form being saved: that form is locked and says "Saving
// the visit…" until the save settles (nothing can be added to it and lost),
// while a NEW form — opened meanwhile — saves at once (the visits saves queue
// one after another anyway). The form generation moves with every new form.
let _logFormGen = 0;
const _visitSaveBusy = new Set(); // generations of the forms being saved
function setLogFormBusy(on){
  const view = document.getElementById('view-log');
  if(!view) return;
  if(on && document.activeElement && view.contains(document.activeElement) && document.activeElement.blur) document.activeElement.blur(); // no more typing into the form being saved
  view.classList.toggle('log-saving', !!on);
  view.setAttribute('aria-busy', on ? 'true' : 'false');
  let note = document.getElementById('logSavingNote');
  if(on && !note){
    const btn = [...view.querySelectorAll('button')].find(b => (b.getAttribute('onclick') || '').trim() === 'saveVisit()');
    if(btn){ btn.insertAdjacentHTML('afterend', '<div id="logSavingNote" class="log-saving-note" role="status">⏳ Saving the visit…</div>'); note = document.getElementById('logSavingNote'); }
  }
  if(!on && note) note.remove();
}
async function saveVisit(confirmed){
  const gen = _logFormGen;
  if(_visitSaveBusy.has(gen)){ showToast('Already saving…'); return; }
  _visitSaveBusy.add(gen);
  setLogFormBusy(true);
  try{ await saveVisitNow(gen, typeof confirmed === 'string' ? confirmed : ''); }
  finally{ _visitSaveBusy.delete(gen); if(gen === _logFormGen) setLogFormBusy(false); }
}
async function saveVisitNow(gen, confirmed){
  let clinicId = selectedClinicId;
  // A rep files visits under their own name only — "logging as" is a
  // supervisor control, enforced here too so no stale screen can bypass it.
  // Marking a colleague as joint stays open to everyone: both were there.
  const rep = currentUser.role === 'supervisor' ? logAsRep : currentUser.name;
  const joint = jointReps.filter(x => x && x !== rep);   // every colleague who was there (v132: several)
  if(currentUser.role === 'supervisor' && !logAsOptions().includes(rep)){ showToast('Choose which rep you are logging for'); return; }
  if(newClinicMode){
    // the new customer typed in step 1 and not saved yet ("Save customer" not tapped): the same path —
    // the name, the "+ Add clinic" sales check (v123 review), then the clinic saved first on its own
    const nc = lvNewClinicDraft(rep);
    if(!nc) return;
    if(!await lvCreateNewClinic(nc, confirmed, 'saveVisit')) return; // the clinic first: refused or too large → no visit either, the form keeps everything (round 4)
    clinicId = nc.id;
  }
  if(!clinicId){ lvFlag(1, 'Pick a clinic first'); showToast('Pick a clinic first'); return; }
  // Who did you meet is required: a visit without the doctor's name can't be
  // followed up or verified. New inline-created clinics are exempt (no roster
  // yet) — the picker offers "+ Add doctor" for everyone else.
  if(!newClinicMode && selectedDoctorIds.length === 0){
    const cRef = clinics.find(x=>x.id===clinicId);
    const need = (cRef && (cRef.doctors||[]).length) ? '👨‍⚕️ Pick who you met — required' : '👨‍⚕️ Add the doctor you met first (+ Add doctor)';
    lvFlag(2, need);
    showToast(need);
    return;
  }
  const followUp = document.getElementById('followUpDate').value || null;
  let savedOrders = [], orderTotal = 0, grossTotal = 0, discountTotal = 0;
  if(orderTaken){
    draftOrders.forEach(o=>{
      const items = [];
      Object.keys(o.qty).forEach(pid=>{
        const q = o.qty[pid]||0;
        if(q>0 && selectedProducts.includes(pid)) items.push({productId:pid, qty:q});
      });
      if(items.length===0) return;
      const oq = {...o, qty: Object.fromEntries(items.map(it=>[it.productId, it.qty]))}; // only what is being saved
      const gross = orderGross(oq);
      const net = orderNet(oq);
      savedOrders.push({id:o.id, items, discountPct:o.discountPct||0, gross:Math.round(gross*1000)/1000, discountAmount:Math.round((gross-net)*1000)/1000, total:net, notes:o.notes||''});
      grossTotal += gross; discountTotal += (gross-net); orderTotal += net;
    });
  }
  const allItems = savedOrders.flatMap(o=>o.items);
  const visit = {id:uid(), clinicId, rep, withRep: joint[0] || null, ...(joint.length ? { withReps: joint.slice() } : {}), date:todayStr(), ts:Date.now(), products: selectedProducts.slice(), orderTaken: savedOrders.length>0, orders: savedOrders, orderItems: allItems, orderGross: Math.round(grossTotal*1000)/1000, orderDiscount: Math.round(discountTotal*1000)/1000, orderTotal: Math.round(orderTotal*1000)/1000, doctorId: selectedDoctorIds[0]||null, doctorIds: selectedDoctorIds.slice(), nextFollowUp: followUp, notes: document.getElementById('visitNotes').value.trim(),
    noOrderReason: (savedOrders.length===0) ? (noOrderReason || document.getElementById('noOrderOther').value.trim() || null) : null};
  const metNames = visitDoctorNames(clinicId, visit.doctorIds); if(metNames) visit.doctorNames = metNames; // v119: a lost doctor record can come back from its visits
  if(visitMood) visit.mood = visitMood;                // the doctor's satisfaction, as the rep read it (optional)
  // Photos (v122): the visit never waits for an upload. It carries each
  // thumbnail inline, marked "waiting to upload" (with this phone's mark)
  // until the cloud holds the full photo; the full photos are kept on this
  // phone before the visit is saved, and uploaded in the background once it
  // is (keepVisitPhotos / photoMark, 12).
  const shots = visitPhotos.slice();
  if(shots.length) visit.photos = shots.map(ph => photoMark(ph.id, ph.thumb));
  // Prescription pads given: only what was typed for the people met (or the
  // clinic), whole pads, known types — cleaned by the one save path. "Yes"
  // with every count at 0 stores nothing, like an order with no items. An
  // old cached core.js (no helpers) saves the visit without them.
  if(rxOn && rxReady()){
    const rx = UMCore.cleanVisitRx(rxDraftLines('log'), { types: rxTypes(), doctorIds: visit.doctorIds });
    if(rx.length) visit.rx = rx;
  }
  const clinic = clinics.find(c=>c.id===clinicId);
  visits.push(visit);
  const was = clinic ? { lastVisit: clinic.lastVisit, nextFollowUp: clinic.nextFollowUp } : null; // put back if the visit cannot be saved (v123)
  if(clinic){ clinic.lastVisit = todayStr(); clinic.nextFollowUp = followUp; }
  // The full photos go to the phone at the same time as the visit is saved
  // (they were only in this page's memory: a save that takes a while on a
  // weak link must not hold them there, and the visit never waits for them).
  const keeping = shots.length ? keepVisitPhotos(visit.id, shots, { upload: false }) : null;

  // This save's own outcome, read the moment its visits write settles: the
  // offline queue may send visits again while the follow-up step runs, and
  // that later save is not this one (persistFor / sentSince, 04).
  const [vs, cs] = await Promise.all([persistFor('visits'), persistTold('clinics')]);
  // Refused by the security rules, or this month's visits too large for the
  // cloud (v123): the visit is in no list and can never upload as it is. It
  // comes off the screen's lists, the form keeps everything typed (nothing
  // is lost), and the message says "not saved" — never "saved on this device".
  const vo = vs.outcome || {};
  if(!(vs.ok || sentSince('visits', vs)) && (vo.denied || vo.tooLarge)){ await visitNotSaved(vs, cs, { visit, keeping, shots, clinicId, clinic, was }); return; }
  const kept = keeping ? await keeping : null;
  shots.forEach(ph => photoUpload(ph.id, ph.full)); // in the background, once the visit is saved or queued
  if(clinic) await scheduleFollowUp(clinic, followUp, rep);
  if(navigator.vibrate) navigator.vibrate(12); // a small physical "saved" cue in the field
  const msg = visitSaveMsg(vs, kept);
  showToast(msg, kept ? 4500 : undefined);
  renderAll();
  // Today only from this same form: a new form opened meanwhile (or another
  // screen) is left where the person is.
  if(gen === undefined || (gen === _logFormGen && activeView === 'log')) switchView('today');
}
// A visit the cloud can never take as it is — refused by the security rules,
// or this month's visits too large for the cloud (v123): it is in no list and
// never uploads. It comes off the screen's lists, the form keeps everything
// typed (nothing is lost), and the message says "not saved" — never "saved on
// this device". cs: the clinic save that ran beside it.
async function visitNotSaved(vs, cs, x){
  visits = visits.filter(v => v && v.id !== x.visit.id);
  if(x.keeping){ await x.keeping.catch(() => null); x.shots.forEach(ph => photoForget(ph.id)); } // its photos stay in the form, not on the phone for a visit that does not exist
  let putBack = false;
  if(newClinicMode && x.clinicId){
    if(cs && cs.ok){ // the new clinic itself was saved: the form now points at it, so a retry never adds it twice
      const nc = clinics.find(c => c && c.id === x.clinicId);
      _lvNewSaved = { gen: _logFormGen, id: x.clinicId, contact: (nc && nc.contact) || '', r: cs }; // shown as "Save customer" shows it
      ['newClinicName', 'newClinicContact', 'newClinicPhone'].forEach(id => { const e = document.getElementById(id); if(e) e.value = ''; });
      pickClinic(x.clinicId);
    }
    else { clinics = clinics.filter(c => c && c.id !== x.clinicId); }
  } else if(x.clinic && x.was){
    x.clinic.lastVisit = x.was.lastVisit; x.clinic.nextFollowUp = x.was.nextFollowUp;
    putBack = !!(cs && cs.ok); // its "last visit" was saved with the visit that did not land
  }
  showToast(visitSaveMsg(vs, null), 9000);
  renderAll();
  if(putBack) persistTold('clinics'); // …put back, in the background (its own notices say if that fails)
}
// What a visit save (or a photo added to a visit) did, in the toast. Without
// photos: exactly the messages it always had.
function visitSaveMsg(vs, kept, added){
  const saved = vs.ok || sentSince('visits', vs); // queued here, sent by the queue meanwhile = saved
  const o = vs.outcome || {};
  // never "kept on this phone, uploads by itself" for a save that cannot land as it is (v123)
  if(!saved && o.denied) return added ? '🔒 Photo not added — not allowed (ask the supervisor)' : '🔒 Visit not saved — not allowed (ask the supervisor). What you typed is still on this screen.';
  if(!saved && o.tooLarge) return added ? "🛑 Photo not added — this month's visits are too large for the cloud (too many photos)"
    : "🛑 Visit not saved — this month's visits are too large for the cloud (too many photos). What you typed is still on this screen: remove some photos from this month's visits, then save again.";
  const onPhone = !saved && !!(vs.outcome && vs.outcome.queued && vs.outcome.mirrored);
  // no access to the team's data (signed out): kept on this phone, it uploads after the next sign-in (v123 review)
  if(onPhone && o.noAccess && !added) return '🔒 Visit kept on this phone — no access to the team\'s data right now (signed out?). It uploads by itself after you sign in again';
  // A photo added to a visit already saved: only that change is in memory (the red bar says until when)
  if(!saved && !onPhone && added) return "⚠️ This phone's storage is full — the photo was added only in the app's memory: keep the app open and connected until it says Saved";
  if(!saved && !onPhone) return '⚠️ The visit was not saved to the cloud or on this device (storage full) — keep the app open until the connection is back';
  if(kept === 'mem') return "⚠️ This phone's storage is full — the photo is only in the app's memory: keep the app open until it uploads";
  if(!kept) return saved ? visitSavedMsg() : '📴 Visit saved on this device — it uploads by itself when the connection is back';
  if(added) return saved ? '📸 Photo added — it uploads in the background and stays on this phone until it does' : '📴 Photo added on this phone — it uploads automatically when back online';
  return saved ? '✅ Visit saved — its photos upload in the background and stay on this phone until they do' : '📴 Visit and its photos saved on this phone — they upload automatically when back online';
}

// ---- Step 1's new customer: "Save customer" (owner's report, 17 Nov) ----
// A new customer typed in step 1 was made only by "Save visit" (the clinic first, then the visit), so step 2 could
// never list or add its people: it said "Pick the clinic in step 1 first". "Save customer" saves it now, on its own,
// through the same path as "Save visit" — the name (required, new), the "+ Add clinic" sales check (a question is
// asked in the card under the name, nothing saved before the answer), then the clinic saved first on its own
// (saveNewClinicFirst, round 4: refused or too large, it comes off the list and the form keeps everything typed).
// Saved, or kept on this phone and queued (no connection: said so), the form shows it as if it had been picked from
// the list: step 2 lists its people and "+ Add doctor" — and, as for any clinic on the list, someone met is required
// then; nothing typed or attached in the other steps is cleared by the save. "Save visit" without "Save customer" is
// as before. The contact person typed is the clinic's contact: it is offered in step 2 as a person met (the "Add
// doctor" sheet with the name filled in), never made a doctor by itself.
// (_lvNewSaved, 02: the customer this form saved — declared with the form's other state)
// The clinic step 1 holds, as it is saved: the one shape for both ways. rep: whose it is — a rep's own, the
// supervisor's "Logging as". → the clinic, or null (no name, or the name taken: said in step 1 and the toast)
function lvNewClinicDraft(rep){
  const name = document.getElementById('newClinicName').value.trim();
  if(!name){ lvFlag(1, 'Enter a clinic name'); showToast('Enter a clinic name'); return null; }
  const dup = clinics.find(c=>c.name.toLowerCase()===name.toLowerCase());
  if(dup){ lvFlag(1, 'A clinic with this name already exists'); showToast('A clinic with this name already exists'); return null; }
  const clsEl = document.querySelector('#newClinicClsChips .chip.on');
  const acctEl = document.querySelector('#newClinicAcctChips .chip.on');
  return normalizeClinic({id:uid(), name, rep,
    cls: clsEl?clsEl.dataset.cls:null, market:null, notes:'',
    account: acctEl?acctEl.dataset.acct:null, isNew:true, addedOn:todayStr(),
    contact: document.getElementById('newClinicContact').value.trim(),
    phone: document.getElementById('newClinicPhone').value.trim()});
}
// The sales check, then the clinic saved first, on its own. retry: the function the question's buttons call with the
// answer ('saveVisit' / 'saveNewCustomer'). → the save's outcome when the form may go on (saved, or kept on this phone
// and queued), else null: nothing saved, the form keeps everything typed, the box under the name says why.
async function lvCreateNewClinic(nc, confirmed, retry){
  const askBox = document.getElementById('newClinicAsk');
  const chk = newClinicSalesCheck(nc, confirmed, retry, "document.getElementById('newClinicAsk').innerHTML=''");
  if(!chk.ok){
    if(askBox){ askBox.innerHTML = newClinicAskCard(chk.html); try{ askBox.scrollIntoView({ block: 'center' }); }catch(e){} }
    showToast('⚠️ Not saved — this clinic name needs a check first (see under the name)', 6000);
    return null;
  }
  if(askBox) askBox.innerHTML = '';
  clinics.push(nc);
  const r = await saveNewClinicFirst(nc, 'newClinicAsk');
  if(!r){ renderAll(); return null; }
  return r;
}
// One save of a form at a time, the visit's guard (_visitSaveBusy): a second tap of "Save customer", or "Save visit"
// while it runs, says "Already saving…" — a double tap never makes two clinics.
async function saveNewCustomer(confirmed){
  const gen = _logFormGen;
  if(_visitSaveBusy.has(gen)){ showToast('Already saving…'); return; }
  if(!newClinicMode) return; // the form shows a clinic already: nothing typed to save
  _visitSaveBusy.add(gen);
  setNewCustBusy(true);
  try{ await saveNewCustomerNow(gen, typeof confirmed === 'string' ? confirmed : ''); }
  finally{ _visitSaveBusy.delete(gen); if(gen === _logFormGen) setNewCustBusy(false); }
}
async function saveNewCustomerNow(gen, confirmed){
  const rep = currentUser.role === 'supervisor' ? logAsRep : currentUser.name; // a rep's new clinic is hers
  if(currentUser.role === 'supervisor' && !logAsOptions().includes(rep)){ showToast('Choose which rep you are logging for'); return; }
  const nc = lvNewClinicDraft(rep);
  if(!nc) return;
  const r = await lvCreateNewClinic(nc, confirmed, 'saveNewCustomer');
  if(!r) return;
  // the customer is real now (saved, or kept on this phone and queued); a form opened meanwhile is left as it is
  if(gen !== _logFormGen || !newClinicMode){ saveToast(r, 'clinics', '🌟 New customer saved'); return; }
  _lvNewSaved = { gen, id: nc.id, contact: nc.contact || '', r };
  ['newClinicName', 'newClinicContact', 'newClinicPhone'].forEach(id => { const e = document.getElementById(id); if(e) e.value = ''; }); // it is the clinic on the card now
  pickClinic(nc.id); // as if picked from the list: step 2 lists its people
  saveToast(r, 'clinics', '🌟 New customer saved — now tap who you met in step 2');
}
// While "Save customer" runs: the new customer's fields and "Logging as" take no taps (the save takes what was typed
// when it was tapped — nothing typed meanwhile is lost); the rest of the form stays open.
function setNewCustBusy(on){
  const view = document.getElementById('view-log'), f = document.getElementById('newClinicFields');
  if(!view) return;
  if(on && f && document.activeElement && f.contains(document.activeElement) && document.activeElement.blur) document.activeElement.blur();
  view.classList.toggle('nc-saving', !!on);
  if(f) f.setAttribute('aria-busy', on ? 'true' : 'false');
  const note = document.getElementById('newCustSavingNote');
  if(on && !note){ const btn = document.getElementById('newClinicSaveBtn'); if(btn) btn.insertAdjacentHTML('afterend', '<div id="newCustSavingNote" class="log-saving-note" role="status">⏳ Saving the customer…</div>'); }
  if(!on && note) note.remove();
}
function lvSavedLanded(s){ return !!(s && s.r && (s.r.ok === true || sentSince('clinics', s.r))); }
// What became of this form's customer save: 'saved' (it reached the cloud), 'kept' (on this phone and queued: it
// uploads by itself) — or, the queued clinics list then refused or found too large, 'parked-refused' /
// 'parked-noAccess' / 'blocked' (kept on this phone, not sent: the red bar says why).
function lvSavedState(s){
  if(lvSavedLanded(s)) return 'saved';
  if(_saveBlocked.has('clinics')) return 'blocked';
  const p = _saveParked.get('clinics');
  return p ? 'parked-' + p : 'kept';
}
function lvSavedFor(c){ const s = _lvNewSaved; return s && c && s.gen === _logFormGen && s.id === c.id ? s : null; }
// Under the customer this form saved: what its save did, in that save's own words. Nothing else: once saved, the
// form is simply in the picked-clinic state ("Change" as for any clinic) — nothing of the visit typed or attached so
// far (products, the order, notes, photos) is cleared by anything here.
function lvSavedCustomerHTML(c){
  const s = lvSavedFor(c);
  if(!s) return '';
  const st = lvSavedState(s);
  return `<div class="lv-saved" id="lvSavedNote" role="status" data-state="${st}">${lvSavedNoteInner(s, st)}</div>`;
}
function lvSavedNoteInner(s, st){
  const words = st === 'saved' ? '✅ New customer saved.' : st === 'blocked' ? tooLargeText({ key: 'clinics', kept: true })
    : st === 'parked-refused' ? PARKED_REFUSED : st === 'parked-noAccess' ? PARKED_NO_ACCESS
    : ((saveFailText(s.r, 'clinics') || [])[0] || '📴 Saved on this device — uploads automatically when back online');
  return `<span>${esc(words)}</span>` + (st === 'saved' || st === 'kept' ? ' <span>Now tap who you met in step 2.</span>' : '');
}
// The note follows its save: kept on this phone, it says "saved" once the queue has sent it (or why it was not sent).
function lvSavedNoteRefresh(){
  const el = document.getElementById('lvSavedNote'), s = _lvNewSaved;
  if(!el || !s) return;
  const st = lvSavedState(s);
  if(el.dataset.state !== st){ el.dataset.state = st; el.innerHTML = lvSavedNoteInner(s, st); }
}
// The contact person typed with the customer this form saved, while someone of that name is not on its list yet.
function lvContactSuggestion(c){
  const s = lvSavedFor(c);
  if(!s || !s.contact) return '';
  const listed = new Set((c.doctors || []).map(d => d && UMCore.normDoctorName(d.name)).filter(Boolean));
  const names = UMCore.splitDoctorNames(s.contact);
  return names.some(n => !listed.has(UMCore.normDoctorName(n))) ? s.contact : '';
}

// ---- FOLLOW-UP AUTOMATION: auto-task + auto-schedule ----
const AUTO_FOLLOWUP_NOTE = '📅 Follow-up due';
async function scheduleFollowUp(clinic, dateStr, rep){
  // Clear out any previous auto-scheduled entry for this clinic (only ones we
  // created — manually-planned entries for the same clinic are left alone).
  Object.keys(dayPlans).forEach(d=>{
    const dayObj = dayPlans[d];
    if(dayObj && dayObj[rep]){
      dayObj[rep] = dayObj[rep].filter(e => !(planEntryId(e)===clinic.id && planEntryNote(e)===AUTO_FOLLOWUP_NOTE));
    }
  });
  tasks.forEach(t => { if(t.kind==='followup' && t.clinicId===clinic.id && t.rep===rep && !t.done) tomb('tasks', t.id); });
  tasks = tasks.filter(t => !(t.kind==='followup' && t.clinicId===clinic.id && t.rep===rep && !t.done));
  if(dateStr){
    dayPlans[dateStr] = dayPlans[dateStr] || {};
    dayPlans[dateStr][rep] = dayPlans[dateStr][rep] || [];
    const already = dayPlans[dateStr][rep].some(e=>planEntryId(e)===clinic.id);
    if(!already) dayPlans[dateStr][rep].push({id: clinic.id, note: AUTO_FOLLOWUP_NOTE});
    tasks.push({id:uid(), text:'Follow up: '+clinic.name, done:false, created:todayStr(), rep, dueDate:dateStr, clinicId:clinic.id, kind:'followup'});
  }
  await Promise.all([persist('tasks'), persist('dayPlans')]);
}
function confirmFollowUp(clinicId){
  const c = clinics.find(x=>x.id===clinicId);
  if(!c) return;
  showModal(`
    <h3 style="margin-top:0;" data-ic="calendar">${esc(c.name)}</h3>
    <p style="color:var(--muted); font-size:13px; margin-top:-6px;"><span>${statusLabel(c.nextFollowUp)}</span>. <span>What's the next step?</span></p>
    <button class="btn" onclick="closeModal(); quickLogFrom('${jsArg(c.id)}')">${I('check')} Log the visit now</button>
    <button class="btn secondary" onclick="openRescheduleFollowUp('${jsArg(c.id)}')">${I('calendar')} Not yet — reschedule</button>
    <button class="btn ghost" onclick="clearFollowUp('${jsArg(c.id)}')">Clear — no longer needed</button>
  `);
}
function openRescheduleFollowUp(clinicId){
  const c = clinics.find(x=>x.id===clinicId);
  if(!c) return;
  showModal(`
    <h3 style="margin-top:0;" data-ic="calendar">Reschedule follow-up</h3>
    <p style="color:var(--muted); font-size:13px; margin-top:-6px;">${esc(c.name)}</p>
    <div class="quickdate" id="rfQuickDates">
      ${[{l:'+3 days',d:3},{l:'+1 week',d:7},{l:'+2 weeks',d:14},{l:'+1 month',d:30}].map(o=>`<button data-days="${o.d}" onclick="pickRescheduleDate(${o.d})">${o.l}</button>`).join('')}
    </div>
    <input type="date" id="rfDate">
    <button class="btn" onclick="saveReschedule('${jsArg(clinicId)}')">Save new date</button>
  `);
}
function pickRescheduleDate(days){
  document.querySelectorAll('#rfQuickDates button').forEach(b=>b.classList.toggle('on', parseInt(b.dataset.days)===days));
  const d = new Date(); d.setDate(d.getDate()+days);
  document.getElementById('rfDate').value = localDateStr(d);
}
async function saveReschedule(clinicId){
  const c = clinics.find(x=>x.id===clinicId);
  if(!c) return;
  const val = document.getElementById('rfDate').value;
  if(!val){ showToast('Pick a date'); return; }
  c.nextFollowUp = val;
  const r = await persistTold('clinics');
  await scheduleFollowUp(c, val, c.rep);
  closeModal();
  saveToast(r, 'clinics', 'Follow-up rescheduled');
  renderAll();
}
async function clearFollowUp(clinicId){
  const c = clinics.find(x=>x.id===clinicId);
  if(!c) return;
  c.nextFollowUp = null;
  const r = await persistTold('clinics');
  await scheduleFollowUp(c, null, c.rep);
  closeModal();
  saveToast(r, 'clinics', 'Follow-up cleared');
  renderAll();
}

// The doctor's satisfaction on this visit, as the rep read it: optional, one
// tap. Feeds "doctor satisfaction" in the weekly management deck.
const VISIT_MOODS = [['pleased', '😊 Pleased'], ['neutral', '😐 Neutral'], ['concerned', '😟 Concerned']];
let visitMood = null;
function renderMoodChips(){
  const el = document.getElementById('moodChips'); if(!el) return;
  el.innerHTML = VISIT_MOODS.map(([k, l]) => `<div class="chip small ${visitMood === k ? 'on' : ''}" onclick="pickMood('${jsArg(k)}')">${l}</div>`).join('');
}
function pickMood(k){ visitMood = visitMood === k ? null : k; renderMoodChips(); lvPaint(); }

// ---- PRESCRIPTIONS GIVEN (v114) ----
// The printed prescription forms left on a field visit, counted in PADS — the
// owner's unit (sheets per pad are not known, so nothing is ever converted).
// Step 4 of the form, "Prescriptions given?": No by default; on Yes one block
// per person met — or "the clinic (no one person)" for forms left at reception
// and for a new customer — and one row per active type, each with a stepper.
// Stored on the visit as v.rx = [{type, name, qty, doctorId|null}] by
// UMCore.cleanVisitRx; every screen reads it back through UMCore.visitRxLines
// and every figure is counted from UMCore.rxLedger: one path each, so the same
// pads are never counted twice. Calls and phone orders have no such step.
let rxOn = false;
// What is typed, per scope ('log' = the visit form, 'edit' = the edit sheet):
// { personKey: { typeId: pads } }. personKey '' = the clinic (no one person);
// its presence means its block is shown. Edited in place, so the 20-second
// refresh (which redraws only the history on this tab) never loses it.
const rxDrafts = { log: Object.create(null), edit: Object.create(null) };   // keyed by stored doctor ids: no prototype (v129)
// the edit sheet: { visitId, clinicId, names: {typeId: the name saved on the visit},
//   held: the people who already had pads on the visit when the sheet opened, in line order }
let _rxEdit = null;
const RX_STALE_MSG = 'Reopen the app to finish updating — prescriptions can be logged after that.';
// An old cached core.js (the v102 lesson) has none of the helpers: the step
// then says so and the visit still saves, without prescriptions.
function rxReady(){
  return typeof UMCore === 'object' && UMCore !== null &&
    ['visitRxLines', 'cleanVisitRx', 'rxTypeList', 'rxLedger'].every(f => typeof UMCore[f] === 'function');
}
// The supervisor's types (the owner's two printed forms until he saves his own).
function rxTypes(){ return rxReady() ? UMCore.rxTypeList(rxTypesDoc) : []; }
function rxActiveTypes(){ return rxTypes().filter(t => t.active); }
// A type's name on screen: its current name by id, else the name saved on the
// line. Type names are the printed forms' own names — data, always shown in a
// dir="auto" span so they are never translated (a type called "Other" must not
// turn into أخرى), the two built-in forms included.
function rxTypeNameOf(id, snapshot){
  if(rxReady() && typeof UMCore.rxTypeName === 'function') return UMCore.rxTypeName(id, rxTypes(), snapshot);
  return String(snapshot || 'Prescription');
}
function rxPadsText(n){ return n + (n === 1 ? ' pad' : ' pads'); }
const _rxHas = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
// Who got the pads: a doctor (data), the clinic, or a doctor no longer on the
// clinic's list — never dropped silently.
function rxWhoHTML(key, clinic){
  if(key === '' || key == null) return '<span>The clinic (no one person)</span>';
  const d = ((clinic && clinic.doctors) || []).find(x => x && x.id === key);
  return d ? `<span dir="auto">${esc(d.name)}</span>` : '<span>A doctor no longer listed</span>';
}
function rxClinic(scope){
  const id = scope === 'edit' ? (_rxEdit && _rxEdit.clinicId) : selectedClinicId;
  return id ? clinics.find(c => c.id === id) || null : null;
}
// The people who can be given pads in this scope, in the order met, then the
// clinic when its block was added (or, for a new customer, only the clinic).
// The edit sheet also keeps anyone who already had pads on the visit without
// being marked as met (rxEditUnmet). null = no clinic picked yet.
function rxRecipients(scope){
  const draft = rxDrafts[scope] || {};
  let keys;
  if(scope === 'edit') keys = [...new Set((window._editDocIds || []).filter(id => id != null && id !== '').map(String))].concat(rxEditUnmet());
  else if(newClinicMode) return [''];
  else if(!selectedClinicId || !clinics.some(c => c.id === selectedClinicId)) return null;
  else keys = [...new Set(selectedDoctorIds.map(String))];
  if(_rxHas(draft, '')) keys.push('');
  return keys;
}
function rxPrune(scope, recips){
  const draft = rxDrafts[scope], keep = new Set(recips || []);
  Object.keys(draft).forEach(k => { if(!keep.has(k)) delete draft[k]; });
}
function rxDraftTotal(scope, keys){
  const draft = rxDrafts[scope] || {};
  let n = 0;
  (keys || Object.keys(draft)).forEach(k => { const b = draft[k]; if(b) Object.keys(b).forEach(t => { n += Number(b[t]) || 0; }); });
  return n;
}
// The clinic changed (or the new-customer form was cancelled): the pads typed
// were for the previous clinic's people — dropped, and said so.
function rxClearDraft(scope){
  const had = rxDraftTotal(scope) > 0;
  rxDrafts[scope] = Object.create(null);
  if(had) showToast('Pads typed for the previous clinic were cleared');
}
// A person un-tapped takes the pads typed for them along, like a deselected
// product leaves the order — and says so.
function rxDropPerson(scope, id){
  const draft = rxDrafts[scope];
  if(!draft || !_rxHas(draft, id)) return;
  const had = Object.keys(draft[id] || {}).some(t => (Number(draft[id][t]) || 0) > 0);
  delete draft[id];
  if(had) showToast('Pads typed for that person were cleared');
}
function setRx(on){ rxOn = !!on; renderRxStep(); }
function rxNoteHTML(id, text, light){
  return `<div id="${id}" class="card" style="padding:9px 12px; margin-bottom:8px; font-size:12.5px; line-height:1.45; background:var(--amber-dim); color:var(--amber-ink);${light ? '' : ' box-shadow:none;'}">${text}</div>`;
}
// The visit form's step: Yes/No, then the blocks (or what to do first).
function renderRxStep(){ try{ renderRxStepNow(); } finally{ lvPaint(); } }
function renderRxStepNow(){
  const box = document.getElementById('rxBlocks');
  if(!box) return;
  const yes = document.getElementById('rxYes'), no = document.getElementById('rxNo');
  if(yes) yes.classList.toggle('on', rxOn);
  if(no) no.classList.toggle('on', !rxOn);
  const recips = rxRecipients('log');
  rxPrune('log', recips);
  box.style.display = rxOn ? 'block' : 'none';
  if(!rxOn){ box.innerHTML = ''; return; }
  const hint = t => `<div class="rx-hint" style="color:var(--muted); font-size:13px; padding:2px 0 8px;">${t}</div>`;
  if(!rxReady()){ box.innerHTML = rxNoteHTML('rxStaleNote', RX_STALE_MSG); return; }
  if(recips === null){ box.innerHTML = hint('Pick the clinic in step 1 first.'); return; }
  let html = '';
  if(_rxTypesRead === 'failed' && !rxTypesDoc) html += rxNoteHTML('rxTypesNote', 'Prescription types did not load — only the two built-in forms are shown. Reopen the app when you are online.');
  if(!rxActiveTypes().length) html += rxNoteHTML('rxNoActiveNote', 'No prescription type is active — ask the supervisor to add one.');
  if(!recips.length) html += hint('Tap who you met in step 2 first — each person gets their own count.');
  html += rxBlocksHTML('log', recips, rxClinic('log'));
  const foot = [];
  if(!newClinicMode && !recips.includes('')) foot.push(`<button type="button" class="chip small" id="rxAddClinic-log" onclick="rxAddClinic('log')">+ Left at the clinic (no one person)</button>`);
  if(currentUser && currentUser.role === 'supervisor') foot.push(`<button type="button" class="chip small" id="rxEditTypes" onclick="openRxTypes()">${I('pencil')} Edit types</button>`);
  if(foot.length) html += `<div class="chip-row" style="margin:2px 0 4px;">${foot.join('')}</div>`;
  html += `<div id="rxTotal-log" style="color:var(--ink); font-size:13.5px; font-weight:600; text-align:end; margin:4px 2px 2px;">${rxTotalHTML('log')}</div>`;
  box.innerHTML = html;
}
// One block per recipient, shared by the form and the edit sheet: a row per
// active type, plus any type this person already has pads of (a retired one
// marked so, one this phone does not know under the name saved on the visit).
function rxBlocksHTML(scope, recips, clinic){
  const list = rxTypes(), byId = {};
  list.forEach(t => { byId[t.id] = t; });
  const active = list.filter(t => t.active).map(t => t.id);
  const draft = rxDrafts[scope] || {};
  // the edit sheet: a doctor on the clinic's list who has pads on the visit but
  // is not marked as met says so ("A doctor no longer listed" says enough)
  const listed = new Set(((clinic && clinic.doctors) || []).filter(d => d && d.id != null).map(d => String(d.id)));
  const unmet = new Set(scope === 'edit' ? rxEditUnmet().filter(id => listed.has(id)) : []);
  return (recips || []).map(key => {
    const b = draft[key] || {};
    const ids = active.slice();
    Object.keys(b).forEach(id => { if(!ids.includes(id) && ((Number(b[id]) || 0) > 0 || !byId[id] || !byId[id].active)) ids.push(id); });
    return `<div class="card rx-doc" data-rx-scope="${scope}" data-rx-doc="${esc(key)}" style="padding:6px 12px 4px; margin-bottom:8px;">
      <div class="rx-who" style="font-weight:700; font-size:13.5px; padding:4px 0 2px; overflow-wrap:anywhere;">${rxWhoHTML(key, clinic)}${unmet.has(key) ? ' <span class="rx-unmet" style="color:var(--muted); font-weight:500; font-size:11.5px; white-space:nowrap;">(not marked as met)</span>' : ''}</div>
      ${ids.map(id => rxRowHTML(scope, key, id, byId[id], Number(b[id]) || 0)).join('')}
    </div>`;
  }).join('');
}
function rxRowHTML(scope, key, id, t, q){
  const name = t ? t.name : rxTypeNameOf(id, scope === 'edit' && _rxEdit ? _rxEdit.names[id] : '');
  return `<div class="qty-row" data-rx-type="${esc(id)}">
      <div class="pname" style="min-width:0; overflow-wrap:anywhere;"><span dir="auto">${esc(name)}</span>${t && !t.active ? ' <span style="color:var(--muted); font-size:11.5px; white-space:nowrap;">(retired)</span>' : ''}</div>
      <div class="stepper" style="flex-shrink:0;">
        <button type="button" class="rx-minus" onclick="rxBumpEl(this,-1)" ${q <= 0 ? 'disabled' : ''} aria-label="less">−</button>
        <input class="val rx-qty" type="number" inputmode="numeric" pattern="[0-9]*" min="0" max="999" step="1" value="${numAttr(q)||0}" id="${esc('rxq-' + scope + '-' + (key || '_') + '-' + id)}" aria-label="pads"
          onfocus="this.select()" oninput="rxSetLiveEl(this)" onchange="rxSettleEl(this)" onkeydown="if(event.key==='Enter'){event.preventDefault(); this.blur();}">
        <button type="button" class="rx-plus" onclick="rxBumpEl(this,1)" aria-label="more">+</button>
      </div>
    </div>`;
}
// The box, its minus button and the total are updated IN PLACE — rebuilding
// the block here would swallow the tap that follows (the +, the next box).
function rxCtx(el){
  const row = el && el.closest ? el.closest('[data-rx-type]') : null, blk = row ? row.closest('[data-rx-doc]') : null;
  return row && blk ? { scope: blk.dataset.rxScope, key: blk.dataset.rxDoc, type: row.dataset.rxType, row } : null;
}
function rxGet(scope, key, type){ const b = rxDrafts[scope] && rxDrafts[scope][key]; return b ? (Number(b[type]) || 0) : 0; }
function rxPut(scope, key, type, q){
  const draft = rxDrafts[scope]; if(!draft) return;
  (draft[key] || (draft[key] = Object.create(null)))[type] = q;
}
function rxRefresh(scope, row, q, rewrite){
  const input = row && row.querySelector('input.rx-qty'), minus = row && row.querySelector('button.rx-minus');
  if(rewrite && input && input.value !== String(q)) input.value = q;
  if(minus) minus.disabled = q <= 0;
  const tot = document.getElementById('rxTotal-' + scope);
  if(tot) tot.innerHTML = rxTotalHTML(scope);
  if(scope === 'log') lvPaintSoon();
}
function rxBump(scope, key, type, d, row){
  const q = UMCore.rxQty(rxGet(scope, key, type) + d);
  rxPut(scope, key, type, q);
  rxRefresh(scope, row, q, true);
}
function rxBumpEl(el, d){ const x = rxCtx(el); if(x) rxBump(x.scope, x.key, x.type, d, x.row); }
// While typing: keep the box as typed (focus, caret), follow the total only.
function rxSetLive(scope, key, type, val, row){
  if(String(val).trim() === '') return; // cleared to retype — wait for the final value
  const q = UMCore.rxQty(val);
  rxPut(scope, key, type, q);
  rxRefresh(scope, row, q, false);
}
function rxSetLiveEl(el){ const x = rxCtx(el); if(x) rxSetLive(x.scope, x.key, x.type, el.value, x.row); }
// On leaving the box: whole pads, never negative, at most 999 — shown as kept.
function rxSettle(scope, key, type, el, row){
  const q = UMCore.rxQty(el.value);
  rxPut(scope, key, type, q);
  rxRefresh(scope, row, q, true);
}
function rxSettleEl(el){ const x = rxCtx(el); if(x) rxSettle(x.scope, x.key, x.type, el, x.row); }
function rxTotalHTML(scope){
  const n = rxDraftTotal(scope, rxRecipients(scope) || []);
  return n > 0 ? `<span>Total</span> <b>${rxPadsText(n)}</b>` : '';
}
function rxAddClinic(scope){
  if(!_rxHas(rxDrafts[scope], '')) rxDrafts[scope][''] = {};
  if(scope === 'edit') renderRxEdit(); else renderRxStep();
}
// What was typed, as lines for UMCore.cleanVisitRx: current recipients only.
function rxDraftLines(scope){
  const draft = rxDrafts[scope] || {}, out = [];
  (rxRecipients(scope) || []).forEach(k => {
    const b = draft[k]; if(!b) return;
    Object.keys(b).forEach(t => { const q = Number(b[t]) || 0; if(q > 0) out.push({ type: t, qty: q, doctorId: k || null }); });
  });
  return out;
}
// ---- the edit sheet (08: openEditVisit / toggleEditDoc / saveEditVisit) ----
// Every person who has pads on the visit gets a block, also someone no longer
// marked as met (a phone on an older version un-tapped them, or a doctor record
// was merged or removed): shown "(not marked as met)" — or "A doctor no longer
// listed" — and kept on save. Their pads go only through the explicit drop
// (tap them as met, then un-tap: rxDropPerson, with its toast) or by setting
// the counts to 0 — never silently because the sheet did not show them.
function rxEditInit(v){
  _rxEdit = { visitId: v.id, clinicId: v.clinicId, names: {}, held: [] };
  rxDrafts.edit = Object.create(null);
  if(rxReady()) UMCore.visitRxLines(v).forEach(l => {
    const k = l.doctorId == null ? '' : String(l.doctorId);
    const b = rxDrafts.edit[k] || (rxDrafts.edit[k] = Object.create(null));
    b[l.type] = UMCore.rxQty((Number(b[l.type]) || 0) + l.qty);
    if(!_rxEdit.names[l.type] && l.name) _rxEdit.names[l.type] = l.name;
    if(k !== '' && !_rxEdit.held.includes(k)) _rxEdit.held.push(k);
  });
  renderRxEdit();
}
// People with pads on the visit who are not (or no longer) marked as met in
// the sheet, and whose pads were not dropped: their blocks stay.
function rxEditUnmet(){
  const met = new Set((window._editDocIds || []).filter(id => id != null).map(String)), draft = rxDrafts.edit || {};
  return ((_rxEdit && _rxEdit.held) || []).filter(id => !met.has(id) && _rxHas(draft, id));
}
// Whose lines an edit may keep (UMCore.cleanVisitRx doctorIds): the people met
// and everyone who already had pads on the visit.
function rxEditPeople(){
  const out = [...new Set((window._editDocIds || []).filter(id => id != null && id !== '').map(String))];
  ((_rxEdit && _rxEdit.held) || []).forEach(id => { if(!out.includes(id)) out.push(id); });
  return out;
}
function renderRxEdit(){
  const el = document.getElementById('evRx');
  if(!el) return;
  if(!rxReady()){ el.innerHTML = rxNoteHTML('rxStaleNote', RX_STALE_MSG, true); return; }
  const recips = rxRecipients('edit'); // the people met + anyone who still has pads on the visit
  rxPrune('edit', recips);
  let html = '';
  if(!rxActiveTypes().length) html += rxNoteHTML('rxNoActiveNote', 'No prescription type is active — ask the supervisor to add one.', true);
  if(!recips.length) html += `<div style="color:var(--muted); font-size:12.5px; padding:2px 0 6px;">Tap who you met above first — each person gets their own count.</div>`;
  html += rxBlocksHTML('edit', recips, rxClinic('edit'));
  if(!recips.includes('')) html += `<button type="button" class="chip small" id="rxAddClinic-edit" onclick="rxAddClinic('edit')">+ Left at the clinic (no one person)</button>`;
  html += `<div id="rxTotal-edit" style="font-size:13px; text-align:end; margin:4px 2px 2px;">${rxTotalHTML('edit')}</div>`;
  el.innerHTML = html;
}
// ---- how a visit's pads are shown in history ----
// Full lines, one per person: "💊 Dr. Huda Ali: Ortho care prescription ×5,
// Whitening prescription ×2". opts.only = one person's lines (without the name).
function rxLinesHTML(v, clinic, opts){
  opts = opts || {};
  if(!v || !rxReady()) return '';
  const only = _rxHas(opts, 'only');
  const lines = UMCore.visitRxLines(v).filter(l => !only || l.doctorId === opts.only);
  if(!lines.length) return '';
  const groups = [], at = {};
  lines.forEach(l => {
    const k = l.doctorId == null ? '' : '#' + l.doctorId;
    if(!at[k]){ at[k] = { key: l.doctorId == null ? '' : l.doctorId, items: [] }; groups.push(at[k]); }
    at[k].items.push(l);
  });
  return groups.map(g => `<div class="rx-hist" style="font-size:12.5px; color:var(--muted); margin-top:3px; overflow-wrap:anywhere;">${I('pill')} ${only ? '' : rxWhoHTML(g.key, clinic) + ': '}${g.items.map(l => `<span dir="auto">${esc(rxTypeNameOf(l.type, l.name))} ×${l.qty}</span>`).join(', ')}</div>`).join('');
}
// The pads of one visit in all (0 for calls, phone orders and visits without).
function rxPadsOf(v){ return rxReady() ? UMCore.visitRxLines(v).reduce((s, l) => s + l.qty, 0) : 0; }
// Short form for the one-line lists: '' or "N pads".
function rxShortText(v){ const n = rxPadsOf(v); return n > 0 ? rxPadsText(n) : ''; }
// The separator lives inside its own span, so the text before it ("No order")
// stays a text node of its own and is still translated.
function rxShortHTML(v){ const t = rxShortText(v); return t ? `<span class="rx-short"> · ${I('pill')}<span>${t}</span></span>` : ''; }
// The lines as one plain sentence (search, copy as text, the CSV): names by id.
function rxTextOf(v, clinic){
  if(!rxReady() || typeof UMCore.rxText !== 'function') return '';
  const c = clinic || clinics.find(x => x.id === v.clinicId);
  return UMCore.rxText(UMCore.visitRxLines(v), { list: rxTypes(), doctorName: id => { const d = ((c && c.doctors) || []).find(x => x && x.id === id); return d ? d.name : null; } });
}
