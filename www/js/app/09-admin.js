// admin panel, full visit log, photos, missing-clinic finder, manage clinics
// (part of the UltraMed app script — the files under js/app load in order and share one global scope)
// ---- ADMIN PANEL (supervisor only) ----
function requireAdmin(){
  if(!currentUser || currentUser.role!=='supervisor'){ showToast('Supervisor only'); return false; }
  return true;
}
function openAdminPanel(){
  if(!requireAdmin()) return;
  showModal(`
    <h3 style="margin-top:0;">${I('settings')} Admin panel</h3>
    <p style="color:var(--muted); font-size:13px; margin-top:-6px;">Supervisor tools — team oversight and data management.</p>
    <div class="chip-row" style="margin-bottom:14px;">
      <div class="chip small on" id="apTabTeam" onclick="setAdminTab('team')">Team</div>
      <div class="chip small" id="apTabTerritory" onclick="setAdminTab('territory')">Territory</div>
      <div class="chip small" id="apTabPrices" onclick="setAdminTab('prices')">Catalog</div>
      <div class="chip small" id="apTabData" onclick="setAdminTab('data')">Data</div>
      <div class="chip small" id="apTabMail" onclick="setAdminTab('mail')">📧 Email reports</div>
    </div>
    <div id="apBody"></div>
    <button class="btn secondary" onclick="closeModal(); openExport();">Export &amp; backups</button>
    <button class="btn" onclick="closeModal()">Done</button>
  `);
  setAdminTab('team');
}
function setAdminTab(tab){
  if(tab==='staff' || tab==='bin') tab = tab==='staff' ? 'team' : 'data';
  ['team','territory','prices','data','mail'].forEach(t=>{
    const el = document.getElementById('apTab'+t.charAt(0).toUpperCase()+t.slice(1));
    if(el) el.classList.toggle('on', t===tab);
  });
  const body = document.getElementById('apBody');
  if(!body) return;
  if(tab==='team'){ body.innerHTML = adminTeamHTML(); renderAdminStaff(); }
  if(tab==='territory'){ body.innerHTML = adminTerritoryHTML(); renderAdminTerritory(); }
  if(tab==='prices'){ body.innerHTML = adminPricesHTML(); renderAdminPrices(); }
  if(tab==='data'){ body.innerHTML = adminDataHTML(); }
  if(tab==='mail'){ body.innerHTML = adminMailHTML(); refreshMailStatus(); }
}
// -- Email reports tab: the automatic morning / end-of-day digests --
// The digests are sent by GitHub Actions; "send now" is that workflow's Run button.
const MAIL_WORKFLOW_URL = 'https://github.com/ghaithalmanfe/ultramed-app/actions/workflows/daily-report.yml';
function adminMailHTML(){
  const people = staff.filter(s=>s && s.email);
  return `
    <p style="color:var(--muted); font-size:13px; margin-top:0;" dir="auto">${uiLang === 'ar' ? `يُرسَل تلقائيًا ملخصان كل يوم عمل (الأحد–الخميس): <b>الصباح 07:30</b> و<b>نهاية اليوم 18:30</b> بتوقيت الكويت. كل مندوبة تستلم يومها، والمشرف يستلم الفريق. الأرقام هي نفسها التي تظهر في شاشة اليوم.` : `Two digests are sent by themselves every working day (Sunday–Thursday): <b>the morning one at 07:30</b> and <b>the end-of-day one at 18:30</b>, Kuwait time. Each rep gets her own day and the supervisor gets the team. The figures are the very ones the Today screen shows.`}</p>
    <div class="card" id="mailStatusCard"><div style="color:var(--muted); font-size:13px;">⏳ Reading the sending status…</div></div>
    <div class="section-title">Recipients</div>
    <div class="card">${people.length ? people.map(s=>`<div class="report-line"><span>${esc(s.name)} <span style="color:var(--muted); font-size:11.5px;">· ${s.role==='supervisor'?'the team':'her day'}</span></span><span class="v" dir="ltr" style="font-size:12px;">${esc(s.email)}</span></div>`).join('') : '<div class="empty">No e-mail addresses in the team list — add them in the Team tab.</div>'}</div>
    <div class="section-title">Preview</div>
    <div class="chip-row" style="margin-bottom:10px;">
      <div class="chip small" onclick="previewDigest('morning')">☀️ The morning digest (team)</div>
      <div class="chip small" onclick="previewDigest('evening')">🌙 The evening digest (team)</div>
      ${REPS.map(r=>`<div class="chip small" onclick="previewDigest('evening','${jsArg(r)}')">🌙 ${esc(r)}</div>`).join('')}
    </div>
    <div class="section-title">Send now</div>
    <a class="btn secondary" id="mailSendNow" href="${MAIL_WORKFLOW_URL}" target="_blank" rel="noopener">▶️ Send now from GitHub</a>
    <div id="mailSendResult" style="font-size:12.5px; color:var(--muted); margin-top:6px;" dir="auto">${uiLang === 'ar' ? `تفتح صفحة الإرسال في GitHub: اضغط <b>Run workflow</b> واختر morning أو evening. بعد دقيقة يظهر الإرسال في البطاقة أعلاه.` : `This opens the sending page on GitHub: tap <b>Run workflow</b> and choose morning or evening. A minute later the send shows in the card above.`}</div>`;
}
async function refreshMailStatus(){
  const el = document.getElementById('mailStatusCard');
  if(!el) return;
  let log = null;
  try{ const r = await withTimeout(window.storage.get('mailLog', true), 8000); log = r ? UMCore.safeParse(r.value, null) : null; }catch(e){}
  if(!document.getElementById('mailStatusCard')) return;
  if(!log || !log.last){
    el.innerHTML = `<div style="font-weight:700; font-size:13.5px;">No report has been sent yet</div>
      <div style="color:var(--muted); font-size:12.5px; margin-top:4px;" dir="auto">${uiLang === 'ar' ? `الإرسال يبدأ بعد إضافة أربعة أسرار في GitHub (Settings ← Secrets and variables ← Actions): بيانات دخول للقراءة، مفتاح Resend، وعنوان المرسل. ثم جرّب "أرسل الآن".` : `Sending starts once four secrets are added on GitHub (Settings → Secrets and variables → Actions): a sign-in to read with, a Resend key and the sender's address. Then try "Send now".`}</div>`;
    return;
  }
  const L = log.last;
  const when = new Date(L.at).toLocaleString(uiLocale(), { timeZone: 'Asia/Kuwait', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  el.innerHTML = `<div style="font-weight:700; font-size:13.5px;">Last sent: ${L.kind==='morning'?'☀️ morning':'🌙 evening'} — ${when}${L.manual?' (by hand)':''}</div>
    <div style="font-size:12.5px; margin-top:4px;">${L.sent} ${L.sent===1?'message arrived':'messages arrived'}${L.failed?` · <span style="color:var(--coral-ink);">${L.failed} failed</span>`:''}</div>
    ${(L.to||[]).map(t=>`<div class="report-line" style="font-size:12px;"><span>${esc(t.name||'')} <span dir="ltr" style="color:var(--muted);">${esc(t.to)}</span></span><span class="v">${t.ok?'✅':'❌ '+esc(t.error||'')}</span></div>`).join('')}
    ${(log.history||[]).length>1?`<div style="color:var(--muted); font-size:11.5px; margin-top:6px;">${(log.history||[]).slice(1,6).map(h=>`${h.kind==='morning'?'☀️':'🌙'} ${h.today} · ${h.sent}✅${h.failed?' '+h.failed+'❌':''}`).join(' · ')}</div>`:''}`;
}
function previewDigest(kind, rep){
  const d = UMCore.dailyDigest({ kind, data: digestData(), reps: REPS, rep: rep || null });
  showModal(`
    <h3 style="margin-top:0;" data-ic="chat">${kind==='morning'?'☀️':'🌙'} ${esc(d.subject)}</h3>
    <p style="color:var(--muted); font-size:12.5px; margin-top:-6px;" dir="auto">${uiLang === 'ar' ? `هكذا تصل الرسالة بالضبط، بأرقام هذه اللحظة.` : `This is exactly how the message arrives, with the figures of this moment.`}</p>
    <div class="card" style="background:#fff; color:#111; max-height:60vh; overflow:auto;">${d.html}</div>
    <button class="btn secondary" onclick="openAdminPanel(); setAdminTab('mail')">Back</button>
  `);
}
// -- Team tab (performance + roster management in one place) --
function adminTeamHTML(){
  const mtd = erpMtdMap(); // every person's month figure and the team's: one pass of the month's lines (v126 speed)
  return `<div id="apStaffList"></div>
    <button class="btn secondary" onclick="openStaffForm()">+ Add team member</button>
    <div class="section-title">Evaluation targets</div>
    <p style="color:var(--muted); font-size:12.5px; margin-top:-6px;">These targets drive every rep's scorecard, the coaching guidance under it, and the professional report — set them once here and they apply team-wide.</p>
    <div class="card">
      <label>Clinic coverage target (%)</label>
      <input type="number" min="0" max="100" id="bmCoverage" value="${BENCHMARKS.coverage}">
      <label>Priority (A/B) clinic coverage target (%)</label>
      <input type="number" min="0" max="100" id="bmPriority" value="${BENCHMARKS.priority}">
      <label>Conversion rate target (%)</label>
      <input type="number" min="0" max="100" id="bmConversion" value="${BENCHMARKS.conversion}">
      <label>Task completion target (%)</label>
      <input type="number" min="0" max="100" id="bmTasks" value="${BENCHMARKS.tasks}">
      <button class="btn secondary small" onclick="saveBenchmarks()">Save targets</button>
    </div>
    <div class="section-title">Monthly targets per rep</div>
    <p style="color:var(--muted); font-size:12.5px; margin-top:-6px;">Set a monthly sales and/or visit goal for each rep. Progress bars appear on their Today screen and reset every month. Leave 0 to hide.</p>
    <div class="card">
      ${REPS.map((r,i)=>{
        const t = targets[r] || {};
        const tp = targetPct(r, mtd);
        return `<div style="font-weight:700; font-size:13.5px; margin:${i?'14px':'0'} 0 4px;">${esc(r)}${tp?` <span style="font-weight:600; font-size:12px; color:var(--muted);">· ${tp.pct}% achieved this month (${money(tp.amount)})</span>`:''}</div>
        <div style="display:flex; gap:10px;">
          <div style="flex:1;"><label style="font-size:12px;">Sales (KD)</label><input type="number" min="0" id="tgRev${i}" value="${t.revenue||0}"></div>
          <div style="flex:1;"><label style="font-size:12px;">Visits</label><input type="number" min="0" id="tgVis${i}" value="${t.visits||0}"></div>
        </div>`;
      }).join('')}
      ${(()=>{ const tt = teamTargetNow(mtd); return tt.pct != null ? `<div style="margin-top:14px; padding-top:10px; border-top:1px solid var(--line); font-weight:700; font-size:13.5px;">Team total <span style="font-weight:600; font-size:12px; color:var(--muted);">· ${tt.pct}% achieved this month (${money(tt.ach)} of ${money(tt.goal)})</span></div>` : ''; })()}
      <button class="btn secondary small" style="margin-top:12px;" onclick="saveTargets()">Save monthly targets</button>
    </div>`;
}
async function saveTargets(){
  const clamp = v => Math.max(0, parseFloat(v)||0);
  REPS.forEach((r,i)=>{
    targets[r] = Object.assign({}, targets[r] || {}, {
      month: todayStr().slice(0, 7), // set by hand this month
      revenue: clamp(document.getElementById('tgRev'+i).value),
      visits: Math.round(clamp(document.getElementById('tgVis'+i).value)),
    });
  });
  const r = await persistTold('targets');
  saveToast(r, 'targets', '🎯 Monthly targets saved'); // "saved" only when it landed
  renderTargetCard();
}
async function saveBenchmarks(){
  const clamp = v => Math.max(0, Math.min(100, parseInt(v)||0));
  const r = await persistSettings({ // the KPI and alert settings saved in the same document stay; not landed → not in force (04-sync.js)
    coverage: clamp(document.getElementById('bmCoverage').value),
    priority: clamp(document.getElementById('bmPriority').value),
    conversion: clamp(document.getElementById('bmConversion').value),
    tasks: clamp(document.getElementById('bmTasks').value),
  });
  saveToast(r, 'benchmarks', '✅ Evaluation targets updated');
  if(document.getElementById('scorecards')) renderScorecards();
}
function renderAdminStaff(){
  const el = document.getElementById('apStaffList');
  if(!el) return;
  el.innerHTML = adminTeamStatsHTML();
}
function adminTeamStatsHTML(){
  const today = todayStr();
  const wk = new Date(); wk.setDate(wk.getDate()-7);
  const mo = today.slice(0,7)+'-01';
  let html = '';
  REPS.forEach((r,ri)=>{
    const rVisits = visits.filter(v=>v.rep===r);
    const wkV = rVisits.filter(v=>new Date(v.date+'T00:00:00')>=wk);
    const moV = rVisits.filter(v=>v.date>=mo && v.date<=today);
    const moRev = moV.reduce((s,v)=>s+(v.orderTotal||0),0);
    const myClinics = clinics.filter(c=>c.rep===r && c.cls!=='Closed');
    const covered = new Set(moV.map(v=>v.clinicId)).size;
    const coverage = myClinics.length ? Math.round(covered/myClinics.length*100) : 0;
    const overdue = myClinics.filter(c=>followStatus(c.nextFollowUp)==='overdue').length;
    const openTasks = tasks.filter(t=>t.rep===r && !t.done).length;
    const last = rVisits.length ? rVisits.map(v=>v.date).sort().slice(-1)[0] : null;
    const daysSince = last ? daysBetween(last, today) : null;
    const stale = daysSince===null || daysSince>3;
    const person = staff.find(s=>s.name===r);
    html += `<div class="card" style="margin-bottom:10px; border-inline-start:4px solid ${stale?'var(--coral)':'var(--sage)'};">
      <div class="row-between" style="margin-bottom:4px;">
        <div class="clinic-name">${esc(r)}${person&&person.role==='supervisor'?` <span class="rep-tag">${trOf('supervisor')||'supervisor'}</span>`:''}</div>
        <button class="chip small" style="flex-shrink:0;" onclick="openStaffForm(${staff.indexOf(person)})">Edit</button>
      </div>
      <div class="row-between" style="margin-bottom:10px;">
        <span class="clinic-sub">${person?esc(person.email):''}</span>
        <span class="badge ${stale?'overdue':'done'}">${last?('Last visit '+fmtDate(last)):'No visits yet'}</span>
      </div>
      <div class="kpi-grid" style="margin-bottom:0;">
        <div class="kpi"><div class="n">${wkV.length}</div><div class="l">Visits this week</div></div>
        <div class="kpi"><div class="n">${moV.length}</div><div class="l">Visits this month</div></div>
        <div class="kpi"><div class="n">${money(moRev)}</div><div class="l">Orders logged this month</div></div>
        <div class="kpi"><div class="n">${coverage}%</div><div class="l">Coverage this month</div></div>
        <div class="kpi"><div class="n">${myClinics.length}</div><div class="l">Clinics assigned</div></div>
        <div class="kpi"><div class="n" style="${overdue?'color:var(--coral-ink);':''}">${overdue}</div><div class="l">Overdue follow-ups</div></div>
      </div>
      ${openTasks?`<div style="font-size:12.5px; color:var(--muted); margin-top:8px;">${openTasks} open task${openTasks===1?'':'s'}</div>`:''}
    </div>`;
  });
  // Everyone else on the roster (a supervisor with "Also sells" switched off)
  // still needs a card with Edit — that is where it is switched back on.
  staff.forEach(s=>{
    if(REPS.includes(s.name)) return;
    html += `<div class="card" style="margin-bottom:10px; border-inline-start:4px solid var(--line);">
      <div class="row-between" style="margin-bottom:4px;">
        <div class="clinic-name">${esc(s.name)} <span class="rep-tag">${esc(s.role)}</span></div>
        <button class="chip small" style="flex-shrink:0;" onclick="openStaffForm(${staff.indexOf(s)})">Edit</button>
      </div>
      <div class="clinic-sub">${esc(s.email||'')}</div>
      <div style="font-size:12.5px; color:var(--muted); margin-top:6px;">Not selling — Edit → “Also sells” gives them clinics, a target and a scorecard.</div>
    </div>`;
  });
  const unassigned = clinics.filter(c=>!c.rep || !REPS.includes(c.rep)).length;
  if(unassigned) html += `<div class="card" style="background:var(--amber-dim);"><strong>${unassigned}</strong> clinic${unassigned===1?'':'s'} not assigned to any rep — see Territory tab.</div>`;
  return html;
}
// -- Territory tab (reassign clinics between reps) --
function adminTerritoryHTML(){
  return `
    <p style="color:var(--muted); font-size:12.5px; margin-top:0;">Move a clinic to a different rep. Visit history stays with the clinic.</p>
    <div class="card" style="margin-bottom:10px; border-inline-start:4px solid var(--teal);">
      <div style="font-weight:700; font-size:13.5px;">${I('download')} Upload a clinic distribution</div>
      <div style="color:var(--muted); font-size:12px; margin:2px 0 8px;">Excel or CSV with an <b data-notr>Account</b> column and a <b data-notr>Now with</b> (or New rep / Owner) column. "Mariam + Ghaith" = shared. You see every change before it is saved.</div>
      <input type="file" id="apDistFile" accept=".xlsx,.xls,.csv" onchange="distFilePicked(this)">
    </div>
    <input type="text" id="apTerrSearch" placeholder="Search clinics..." oninput="renderAdminTerritory()" style="margin-bottom:10px;">
    <div class="chip-row" style="margin-bottom:10px;" id="apTerrFilter">
      <div class="chip small on" data-f="all" onclick="setTerrFilter(this,'all')">All</div>
      ${REPS.map(r=>`<div class="chip small" data-f="${esc(r)}" onclick="setTerrFilter(this,'${jsArg(r)}')">${esc(r)}</div>`).join('')}
      <div class="chip small" data-f="__none" onclick="setTerrFilter(this,'__none')">Unassigned</div>
    </div>
    <div id="apTerrBody"></div>`;
}
let terrFilter = 'all';
function setTerrFilter(el, val){
  terrFilter = val;
  el.parentElement.querySelectorAll('.chip').forEach(c=>c.classList.remove('on'));
  el.classList.add('on');
  renderAdminTerritory();
}
function renderAdminTerritory(){
  const q = (document.getElementById('apTerrSearch')?.value||'').toLowerCase().trim();
  let list = clinics.filter(c=>c.cls!=='Closed');
  if(terrFilter==='__none') list = list.filter(c=>!c.rep || !REPS.includes(c.rep));
  else if(terrFilter!=='all') list = list.filter(c=>c.rep===terrFilter);
  if(q) list = list.filter(c=>c.name.toLowerCase().includes(q));
  list = list.sort((a,b)=>a.name.localeCompare(b.name));
  const total = list.length;
  list = list.slice(0,40);
  const el = document.getElementById('apTerrBody');
  if(!el) return; // the sheet was closed (or another tab opened) before the save finished
  if(!list.length){ el.innerHTML = `<div class="empty">No clinics match.</div>`; return; }
  el.innerHTML = list.map(c=>{
    const vCount = visits.filter(v=>v.clinicId===c.id).length;
    const parts = [`<span>${vCount} visit${vCount===1?'':'s'}</span>`,
      c.rep&&REPS.includes(c.rep) ? `<span>currently ${esc(c.rep)}</span>` : '<span>currently</span> <span style="color:var(--coral-ink);">unassigned</span>',
      c.repSince&&c.prevRep ? `<span>since ${fmtDate(c.repSince)} (before: ${esc(c.prevRep)})</span>` : '',
      c.shared ? `<span><b>shared</b> – each invoice counts for whoever issued it${c.sharedSince?' (from '+fmtDate(c.sharedSince)+')':''}</span>` : ''].filter(Boolean);
    return `<div class="card" style="margin-bottom:8px; border-inline-start:4px solid ${clsColor(c.cls)};">
      <div class="clinic-name">${esc(c.name)}</div>
      <div class="clinic-sub" style="margin-bottom:8px;">${parts.join('<span data-notr> · </span>')}</div>
      <div class="chip-row">
        ${REPS.map(r=>`<div class="chip small ${c.rep===r?'on':''}" onclick="reassignClinic('${jsArg(c.id)}','${jsArg(r)}')">${esc(r)}</div>`).join('')}
        <div class="chip small ${c.shared?'on':''}" onclick="toggleSharedClinic('${jsArg(c.id)}')" title="Hospitals, the ministry, universities: sales go to whoever issues the invoice">${I('users')} Shared</div>
        <div class="chip small ${UMCore.isGovClinic(c)?'on':''}" onclick="toggleGovClinic('${jsArg(c.id)}')" title="Government account: must be visited every week">${I('building')} Gov</div>
      </div>
    </div>`;
  }).join('') + (total>40 ? `<div style="text-align:center; color:var(--muted); font-size:12.5px; padding:6px;">Showing 40 of ${total} — type a clinic name above to find the others</div>` : '');
}
// A shared account (hospital, ministry, university…): from the 1st of the
// current month each invoice counts for the team member who issued it
// (UMCore.clinicSharedOn); earlier months keep the owner's figures.
async function toggleSharedClinic(clinicId){
  if(!requireAdmin()) return;
  const c = clinics.find(x=>x.id===clinicId);
  if(!c) return;
  if(c.shared){ c.shared = false; c.sharedSince = null; }
  else { c.shared = true; c.sharedSince = todayStr().slice(0, 7) + '-01'; }
  const r = await persistTold('clinics');
  if(r.ok || (r.outcome && r.outcome.queued)) ownerSeenTake('clinic', c.id); // (this phone's own change: never listed as made elsewhere, v129)
  saveToast(r, 'clinics', c.shared ? `${c.name}: shared – sales by invoice issuer from ${fmtDate(c.sharedSince)}` : `${c.name}: back to its owner`);
  renderAdminTerritory();
  renderAll();
}
// ---- Clinic distribution upload: read → show every change → save on tap ----
let _distPlan = null;
async function distFilePicked(input){
  const f = input && input.files && input.files[0];
  if(!f) return;
  try{
    const sheets = /\.(xlsx|xls)$/i.test(f.name)
      ? await UMCore.readXlsx(await f.arrayBuffer())
      : [{ name: f.name, rows: UMCore.parseCsvText(await f.text()) }];
    openDistributionPreview(sheets);
  }catch(e){ showToast('❌ Could not open this file — save it as Excel (.xlsx) or CSV and retry'); }
}
function openDistributionPreview(sheets){
  if(!requireAdmin()) return;
  const dist = UMCore.parseDistribution(sheets, REPS);
  if(dist.error){ showToast('❌ No "Account" + "Now with" columns found in this file'); return false; }
  const plan = UMCore.planDistribution(dist, clinics, erpMap, todayStr().slice(0, 7) + '-01');
  _distPlan = plan;
  const own = x => x.shared ? `${esc(x.to)} <span class="chip small on" style="padding:1px 6px;">shared</span>` : esc(x.to);
  const line = x => `<div style="font-size:12.5px; padding:3px 0; border-bottom:1px solid var(--line, #eee);"><b>${esc(x.clinic)}</b>${x.clinic!==x.account?` <span style="color:var(--muted);">(file: ${esc(x.account)})</span>`:''}<br><span dir="ltr">${x.from ? esc(x.from) : '<span>unassigned</span>'}${x.wasShared?' <span>(shared)</span>':''} → ${own(x)}</span></div>`;
  const miss = plan.missing.map(x => `<div style="font-size:12.5px; padding:2px 0;">${esc(x.account)} <span style="color:var(--muted);"><span dir="ltr">→ ${esc(x.owners.join(' + '))}</span> · <span>${x.shared ? 'not in the app: its invoices already count for whoever issues them' : 'not in the app — add the clinic or check the name'}</span></span></div>`).join('');
  const amb = plan.ambiguous.map(x => `<div style="font-size:12.5px; padding:2px 0;">${esc(x.account)} <span style="color:var(--muted);">— several clinics look alike (${esc((x.candidates || []).join(', '))}); set it by hand below</span></div>`).join('');
  showModal(`
    <h3 style="margin-top:0;">${I('download')} Clinic distribution — check before saving</h3>
    <div style="color:var(--muted); font-size:12.5px; margin:-4px 0 10px;">Changes count from ${fmtDate(plan.since)}: this month's sales go to the new owner, earlier months stay with the previous one. Shared = each invoice counts for whoever issued it. Targets are not changed.</div>
    <div class="card"><b>${plan.changes.length} change${plan.changes.length===1?'':'s'}</b>${plan.changes.length ? plan.changes.map(line).join('') : '<div style="color:var(--muted); font-size:12.5px;">The app already matches this file.</div>'}</div>
    <div style="color:var(--muted); font-size:12px; margin:6px 0;"><span>${plan.same.length} clinic${plan.same.length===1?'':'s'} already as in the file.</span>${dist.badOwners.length ? ` <span>${dist.badOwners.length} row(s) skipped — owner not on the team:</span> <span dir="auto">${dist.badOwners.map(b=>esc(b.account)+' ('+esc(b.owner)+')').join(', ')}</span>.` : ''}</div>
    ${amb ? `<div class="nudge" style="margin-top:6px;"><b>Not moved — check by hand</b>${amb}</div>` : ''}
    ${miss ? `<div class="card" style="margin-top:6px;"><b>Not in the app (${plan.missing.length})</b>${miss}</div>` : ''}
    <div style="display:flex; gap:8px; margin-top:12px;">
      ${plan.changes.length ? `<button class="btn" onclick="applyDistributionUpload()">💾 Save ${plan.changes.length} change${plan.changes.length===1?'':'s'}</button>` : ''}
      <button class="btn secondary" onclick="closeModal()">${plan.changes.length ? 'Cancel' : 'Close'}</button>
    </div>`);
  return true;
}
async function applyDistributionUpload(){
  if(!requireAdmin() || !_distPlan) return;
  const plan = _distPlan; _distPlan = null;
  const before = JSON.stringify(clinics);
  const n = UMCore.applyDistributionPlan(plan, clinics, REPS);
  const was = new Map((UMCore.safeParse(before, []) || []).map(c => [String(c && c.id), JSON.stringify(ownerPick(c || {}))]));
  const moved = clinics.filter(c => c && was.get(String(c.id)) !== JSON.stringify(ownerPick(c))).map(c => c.id);
  const r = await persistTold('clinics');
  if(r.ok || (r.outcome && r.outcome.queued)) moved.forEach(id => ownerSeenTake('clinic', id)); // (v129)
  if(!r.ok){
    clinics = JSON.parse(before);
    mirrorSave('clinics', JSON.stringify(storedClinics())); // the phone's copy too: a queued save must never upload the distribution later
    const o = r.outcome || {}, why = (o.denied || o.tooLarge) ? (saveFailText(r, 'clinics') || [''])[0] : 'The clinic list could not be saved to the cloud — nothing was changed. Check the connection and upload the file again.';
    showModal(`<h3 style="margin-top:0;">❌ Not saved</h3><div style="font-size:13px;">${esc(trOf(why) || why)}</div><button class="btn" style="margin-top:12px;" onclick="closeModal()">OK</button>`);
    return;
  }
  renderAll();
  showModal(`<h3 style="margin-top:0;">✅ Distribution saved</h3>
    <div style="font-size:13px;">${n} clinic${n===1?'':'s'} updated from ${fmtDate(plan.since)}. The Today card, reports and e-mails now count each clinic's sales for its new owner.</div>
    <div style="display:flex; gap:8px; margin-top:12px;"><button class="btn" onclick="openAdminPanel(); setAdminTab('territory');">Back to Territory</button><button class="btn secondary" onclick="closeModal()">Done</button></div>`);
}
async function reassignClinic(clinicId, newRep){
  if(!requireAdmin()) return;
  const c = clinics.find(x=>x.id===clinicId);
  if(!c || c.rep===newRep) return;
  const prev = c.rep;
  // A handover counts from the 1st of the current month: this month's sales
  // go to the new owner, earlier months stay with the previous one (ERP lines
  // are attributed by date, see UMCore.clinicRepOn).
  const since = todayStr().slice(0, 7) + '-01';
  if(prev && REPS.includes(prev) && prev !== newRep){
    if(c.prevRep && c.repSince === since && c.prevRep !== newRep){ /* re-done within the month: keep the original previous owner */ }
    else if(c.prevRep && c.repSince === since && c.prevRep === newRep){ c.prevRep = null; c.repSince = null; } // handed back: no handover
    else { c.prevRep = prev; c.repSince = since; }
  }
  c.rep = newRep;
  const r = await persistTold('clinics');
  if(r.ok || (r.outcome && r.outcome.queued)) ownerSeenTake('clinic', c.id); // (this phone's own change: never listed as made elsewhere, v129)
  saveToast(r, 'clinics', `${c.name} → ${newRep}${c.repSince?` (from ${fmtDate(c.repSince)})`:''}`);
  renderAdminTerritory();
  renderAll();
}
// -- Data tab = health checks + recycle bin --
function adminDataHTML(){
  const n = binCount();
  return `
    <div class="chip-row" style="margin-bottom:12px;">
      <div class="chip small on" id="apDataHealth" onclick="setDataSub('health')">Health checks</div>
      <div class="chip small" id="apDataBin" onclick="setDataSub('bin')">Recycle bin${n?' ('+n+')':''}</div>
    </div>
    <div id="apDataBody">${adminHealthHTML()}</div>`;
}
function setDataSub(sub){
  const h = document.getElementById('apDataHealth'), b = document.getElementById('apDataBin');
  if(h) h.classList.toggle('on', sub==='health');
  if(b) b.classList.toggle('on', sub==='bin');
  const body = document.getElementById('apDataBody');
  if(body) body.innerHTML = sub==='health' ? adminHealthHTML() : adminBinHTML();
}
function dupProductIds(){
  const counts = {};
  products.forEach(p=>{ counts[p.id]=(counts[p.id]||0)+1; });
  return Object.entries(counts).filter(([id,n])=>n>1).map(([id,n])=>`${id} (×${n})`);
}
function adminHealthHTML(){
  const active = clinics.filter(c=>c.cls!=='Closed');
  const never = active.filter(c=>!visits.some(v=>v.clinicId===c.id));
  const noFollow = active.filter(c=>!c.nextFollowUp);
  const overdue = active.filter(c=>followStatus(c.nextFollowUp)==='overdue');
  const noClass = active.filter(c=>!c.cls);
  const noContact = active.filter(c=>!c.contact && !c.phone && !(c.doctors||[]).length);
  // the clinic list's own rule (v129, UMCore.possibleDuplicateClinics): one line per group of look-alike names —
  // until then only Latin letters were compared, so every two clinics named in Arabic counted as a duplicate
  const byIdA = new Map(active.map(c=>[String(c.id), c]));
  const dupes = UMCore.possibleDuplicateClinics(active).groups.map(g => g.map(id => (byIdA.get(id) || {}).name).filter(Boolean).join(' / '));
  const row = (label, items, color) => {
    const n = items.length;
    return `<div class="card" style="margin-bottom:8px; ${n?'border-inline-start:4px solid '+color+';':''}">
      <div class="row-between">
        <div style="flex:1;">
          <div class="clinic-name">${label}</div>
          ${n?`<div style="font-size:12px; color:var(--muted); margin-top:5px;">${esc(items.slice(0,4).map(x=>typeof x==='string'?x:x.name).join(', '))}${n>4?' +'+(n-4)+' more':''}</div>`:'<div class="clinic-sub">All good ✅</div>'}
        </div>
        <strong style="${n?'color:'+color+';':'color:var(--sage-ink);'} font-size:19px;">${n}</strong>
      </div>
    </div>`;
  };
  return `
    <p style="color:var(--muted); font-size:12.5px; margin-top:0;">Gaps worth fixing. Numbers count active clinics only.</p>
    ${row('Never visited', never, 'var(--coral-ink)')}
    ${row('Overdue follow-ups', overdue, 'var(--coral-ink)')}
    ${row('No follow-up date set', noFollow, 'var(--amber-ink)')}
    ${row('No class assigned (A–F)', noClass, 'var(--amber-ink)')}
    ${row('No contact or doctor on file', noContact, 'var(--amber-ink)')}
    ${row('Possible duplicate clinics', dupes, 'var(--amber-ink)')}
    ${row('Products sharing a product code', dupProductIds(), 'var(--coral-ink)')}
    <div class="card" style="background:var(--teal-dim); margin-top:10px;">
      <div class="row-between"><span style="font-size:13px;">Active clinics</span><strong>${active.length}</strong></div>
      <div class="row-between" style="font-size:12.5px; color:var(--muted); margin-top:4px;"><span>Closed</span><span>${clinics.length-active.length}</span></div>
      <div class="row-between" style="font-size:12.5px; color:var(--muted); margin-top:2px;"><span>Total visits logged</span><span>${visits.length}</span></div>
      <div class="row-between" style="font-size:12.5px; color:var(--muted); margin-top:2px;"><span>Products in catalog</span><span>${products.length}</span></div>
    </div>`;
}
// -- Prices tab --
function adminPricesHTML(){
  return `
    <p style="color:var(--muted); font-size:12.5px; margin-top:0;">Update a price and it applies to all future orders. Past orders keep their original value.</p>
    <input type="text" id="apPriceSearch" placeholder="Search product or brand..." oninput="renderAdminPrices()" style="margin-bottom:10px;">
    <div id="apPriceBody"></div>`;
}
function renderAdminPrices(){
  const q = (document.getElementById('apPriceSearch')?.value||'').toLowerCase().trim();
  let list = products;
  if(q) list = list.filter(p=>p.name.toLowerCase().includes(q) || (p.brand||'').toLowerCase().includes(q));
  list = list.slice(0, q?60:25);
  const el = document.getElementById('apPriceBody');
  if(!list.length){ el.innerHTML = `<div class="empty">No products match.</div>`; return; }
  el.innerHTML = list.map(p=>`
    <div class="qty-row">
      <div class="pname">${esc(p.name)}<br><span style="color:var(--muted); font-size:11.5px;">${esc(p.brand||'')} · ${esc(p.id)}</span></div>
      <input type="number" step="0.001" min="0" value="${numAttr(p.price)}" onchange="updateProductPrice('${jsArg(productKey(p))}', this.value)" style="width:82px;">
    </div>`).join('') + (!q && products.length>25 ? `<div style="text-align:center; color:var(--muted); font-size:12.5px; padding:8px;">Showing 25 of ${products.length} — search to find others</div>` : '');
}
async function updateProductPrice(key, val){
  if(!requireAdmin()) return;
  const p = findProduct(key);
  if(!p) return;
  const n = parseFloat(val);
  if(isNaN(n) || n<0){ showToast('Enter a valid price'); return; }
  p.price = Math.round(n*1000)/1000;
  const r = await persistTold('products');
  if(r.ok) ownerSeenTake('price', key); // (v129)
  saveToast(r, 'products', `${p.name.slice(0,28)} → ${money(p.price)}`);
}

// ---- FULL VISIT LOG ----
let visitLogRange = 30;
function openVisitLog(){
  visitLogRange = 30;
  showModal(`
    <h3 style="margin-top:0;" data-ic="clipboard">${currentUser.role==='supervisor'?'Team visit log':'My visit log'}</h3>
    <p style="color:var(--muted); font-size:13px; margin-top:-6px;">Every visit you've logged, newest first.</p>
    <div class="chip-row" style="margin-bottom:12px;">
      <div class="chip small" id="vlWeek" onclick="setVisitLogRange(7)">This week</div>
      <div class="chip small on" id="vlMonth" onclick="setVisitLogRange(30)">This month</div>
      <div class="chip small" id="vlQuarter" onclick="setVisitLogRange(90)">Quarter</div>
      <div class="chip small" id="vlAll" onclick="setVisitLogRange(9999)">All time</div>
    </div>
    <input type="text" id="vlSearch" placeholder="Search clinic or notes..." oninput="renderVisitLog()" style="margin-bottom:12px;">
    <div id="vlSummary"></div>
    <div id="vlBody"></div>
    <button class="btn secondary" onclick="openPhotoGallery()">${I('camera')} Photo gallery</button>
    <button class="btn secondary" onclick="copyVisitLog()">Copy log as text</button>
    <button class="btn" onclick="closeModal()">Done</button>
  `);
  renderVisitLog();
}
function setVisitLogRange(days){
  visitLogRange = days;
  ['vlWeek','vlMonth','vlQuarter','vlAll'].forEach(id=>{
    const el = document.getElementById(id);
    if(el) el.classList.remove('on');
  });
  const map = {7:'vlWeek',30:'vlMonth',90:'vlQuarter',9999:'vlAll'};
  const active = document.getElementById(map[days]);
  if(active) active.classList.add('on');
  renderVisitLog();
}
function visitLogRows(){
  let rows = visibleVisits();
  if(visitLogRange!==9999){
    const from = UMCore.periodBounds(visitLogRange, todayStr()).from;
    rows = rows.filter(v=>v.date >= from);
  }
  const q = (document.getElementById('vlSearch')?.value||'').toLowerCase().trim();
  if(q){
    rows = rows.filter(v=>{
      const c = clinics.find(x=>x.id===v.clinicId);
      return (c && c.name.toLowerCase().includes(q)) || (v.notes||'').toLowerCase().includes(q)
        || (rxPadsOf(v) > 0 && rxTextOf(v, c).toLowerCase().includes(q)); // the prescription types and who got them
    });
  }
  return rows.sort((a,b)=>b.date.localeCompare(a.date));
}
function renderVisitLog(){
  const rows = visitLogRows(), links = orderLinks(); // each order's invoice
  const fieldVisits = UMCore.fieldVisitsOf(rows); // a double tap is one visit, as on every other screen
  const orderOnly = rows.filter(v=>v.orderOnly);
  const calls = rows.filter(v=>v.callOnly);
  const orders = rows.filter(v=>v.orderTaken);
  const revenue = rows.reduce((s,v)=>s+(v.orderTotal||0),0);
  const uniqueClinics = new Set(rows.map(v=>v.clinicId)).size;
  const pads = rows.reduce((s,v)=>s+rxPadsOf(v),0); // the rows listed below (field visits only carry them)
  document.getElementById('vlSummary').innerHTML = `
    <div class="card" style="background:var(--teal-dim); margin-bottom:12px;">
      <div class="row-between"><span style="font-size:13px;">Field visits</span><strong>${fieldVisits.length}</strong></div>
      ${pads?`<div class="row-between" style="font-size:12.5px; color:var(--muted); margin-top:4px;"><span>${I('pill')} <span>Prescription pads given</span></span><span>${pads}</span></div>`:''}
      ${orderOnly.length?`<div class="row-between" style="font-size:12.5px; color:var(--muted); margin-top:4px;"><span>Phone/remote orders</span><span>${orderOnly.length}</span></div>`:''}
      ${calls.length?`<div class="row-between" style="font-size:12.5px; color:var(--muted); margin-top:4px;"><span>${I('phone')} Calls logged</span><span>${calls.length}</span></div>`:''}
      <div class="row-between" style="font-size:12.5px; color:var(--muted); margin-top:4px;"><span>Contacts seen</span><span>${fieldVisits.reduce((s,v)=>s+UMCore.contactCount(v),0)}</span></div>
      <div class="row-between" style="font-size:12.5px; color:var(--muted); margin-top:4px;"><span>Clinics covered</span><span>${uniqueClinics}</span></div>
      <div class="row-between" style="font-size:12.5px; color:var(--muted); margin-top:2px;"><span>Orders taken</span><span>${orders.length}</span></div>
      <div class="row-between" style="font-size:12.5px; color:var(--muted); margin-top:2px;"><span>Orders logged in the app</span><span>${money(revenue)}</span></div>
    </div>`;
  const el = document.getElementById('vlBody');
  if(rows.length===0){
    el.innerHTML = `<div class="empty">No visits in this period.</div>`;
    return;
  }
  let html = '', lastDate = '';
  rows.forEach(v=>{
    if(v.date !== lastDate){
      lastDate = v.date;
      const d = new Date(v.date+'T00:00:00');
      html += `<div class="doc-group-head">${d.toLocaleDateString(uiLocale(),{weekday:'short', month:'short', day:'numeric'})}</div>`;
    }
    const c = clinics.find(x=>x.id===v.clinicId);
    const prods = (v.products||[]).map(id=>productName(id)).filter(Boolean);
    const canEdit = canEditVisit(v);
    html += `<div class="card" style="margin-bottom:8px; border-inline-start:4px solid ${clsColor(c?c.cls:null)};">
      <div class="row-between">
        <div style="flex:1; cursor:pointer;" onclick="${v.clinicId ? `closeModal(); openClinicDetail('${jsArg(v.clinicId)}')` : ''}">
          <div class="clinic-name" dir="auto">${esc(c && !UMCore.isEventVisit(v) ? c.name : clinicLabel(v.clinicId, v))}${v.orderOnly?` <span class="rep-tag">${trOf('order only')||'order only'}</span>`:''}${v.callOnly?` <span class="rep-tag">${trOf(CHANNEL_LABELS[v.channel]||'📞 Call')||CHANNEL_LABELS[v.channel]||'📞 Call'}</span>`:''}</div>
          <div class="clinic-sub">${v.orderTaken?'🛒 '+money(v.orderTotal):(v.callOnly?(v.contactName?'With '+esc(v.contactName)+(v.contactRole?' ('+esc(v.contactRole)+')':''):'Call logged'):'Visit only')}${currentUser.role==='supervisor'?' · '+esc(v.rep):''}${jointTag(v)}</div>
          ${contactNames(v,c)?`<div style="font-size:12px; color:var(--muted); margin-top:4px;">👥 ${esc(contactNames(v,c))}</div>`:''}
          ${v.orderTaken?orderLinkHTML(links.get(v.id)):''}
          ${rxLinesHTML(v,c)}
          ${prods.length?`<div style="font-size:12px; color:var(--muted); margin-top:5px;">${esc(prods.slice(0,3).join(', '))}${prods.length>3?' +'+(prods.length-3)+' more':''}</div>`:''}
          ${v.notes?`<div dir="auto" style="font-size:12.5px; margin-top:6px; padding-top:6px; border-top:1px dashed var(--line);">${esc(v.notes)}</div>`:''}
          ${(v.photos&&v.photos.length)?`<div class="photo-row">${v.photos.map(ph=>`<img class="photo-thumb" src="${esc(safeImg(ph.thumb))}" data-cap="${esc(c?c.name:'Visit photo')}" onclick="event.stopPropagation(); showLightbox('${jsArg(ph.id)}', this.dataset.cap)">`).join('')}</div>${photoWaitHTML(v)}`:''}
        </div>
        ${canEdit?`<button class="chip small" style="flex-shrink:0; margin-inline-start:8px;" onclick="event.stopPropagation(); openEditVisit('${jsArg(v.id)}')">Edit</button>`:''}
      </div>
    </div>`;
  });
  el.innerHTML = html;
}
// ---- PHOTO GALLERY ----
function openPhotoGallery(){
  const withPhotos = visibleVisits().filter(v=>v.photos && v.photos.length).sort((a,b)=>b.date.localeCompare(a.date));
  const cname = id => clinicLabel(id);
  // v122: a photo still waiting to upload, or lost before it did ({lost: true}),
  // has no full photo in the cloud — marked, and the line does not promise "full size"
  const all = withPhotos.flatMap(v => v.photos.filter(Boolean));
  const nWait = all.filter(p => p.pending).length, nLost = all.filter(p => p.lost && !p.pending).length;
  const stateOf = ph => ph.pending ? 'waiting' : ph.lost ? 'lost' : '';
  const tile = (v, ph) => { const img = `<img src="${esc(safeImg(ph.thumb))}" style="width:100%; aspect-ratio:1; object-fit:cover; border-radius:10px; cursor:pointer;" data-cap="${esc(cname(v.clinicId) + ' · ' + fmtDate(v.date))}" onclick="showLightbox('${jsArg(ph.id)}', this.dataset.cap)">`, st = stateOf(ph);
    return st ? `<div data-photo-state="${st}" style="position:relative;">${img}<span aria-hidden="true" style="position:absolute; top:4px; inset-inline-start:4px; font-size:13px; line-height:1; padding:3px; border-radius:8px; background:rgba(255,255,255,.88); pointer-events:none;">${st === 'waiting' ? '⏳' : '⚠️'}</span></div>` : img; };
  showModal(`
    <h3 style="margin-top:0;">${I('camera')} Visit photos</h3>
    <p style="color:var(--muted); font-size:13px; margin-top:-6px;">${all.length} photo${all.length===1?'':'s'} across ${withPhotos.length} visit${withPhotos.length===1?'':'s'}. ${(nWait || nLost) ? 'Tap any photo to view it.' : 'Tap any photo to view it full size.'}</p>
    ${nWait ? '<p style="color:var(--amber-ink); font-size:12.5px; margin-top:-4px;">⏳ marks a photo still waiting to upload — until it arrives, other phones show only its small preview.</p>' : ''}
    ${nLost ? '<p style="color:var(--coral-ink); font-size:12.5px; margin-top:-4px;">⚠️ marks a photo lost before it uploaded — only its small preview is kept.</p>' : ''}
    ${withPhotos.length===0 ? '<div class="empty">No photos yet — attach them when logging a visit.</div>' :
      withPhotos.map(v=>`
        <div style="margin-bottom:14px;">
          <div style="font-size:12.5px; font-weight:700; margin-bottom:6px;">${fmtDate(v.date)} · ${esc(cname(v.clinicId))}${currentUser.role==='supervisor'?' · '+esc(v.rep):''}${jointTag(v)}</div>
          <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:6px;">
            ${v.photos.filter(Boolean).map(ph=>tile(v, ph)).join('')}
          </div>
          ${photoWaitHTML(v)}
        </div>`).join('')}
    <button class="btn" onclick="closeModal()">Done</button>
  `);
}
function copyVisitLog(){
  const rows = visitLogRows();
  const label = visitLogRange===7?'This week':visitLogRange===30?'This month':visitLogRange===90?'This quarter':'All time';
  let text = `UltraMed Visit Log — ${label} — ${currentUser.role==='supervisor'?'Team':currentUser.name}\n\n`;
  rows.forEach(v=>{
    const c = clinics.find(x=>x.id===v.clinicId);
    text += `${v.date} · ${clinicNameOf(v.clinicId, v)}${v.orderTaken?' · '+money(v.orderTotal):''}${currentUser.role==='supervisor'?' · '+v.rep:''}\n`;
    if(v.notes) text += `   ${v.notes}\n`;
    if(rxPadsOf(v)) text += `   Prescription pads: ${rxTextOf(v, c)}\n`;
  });
  text += `\nTotal: ${rows.length} visits · ${money(rows.reduce((s,v)=>s+(v.orderTotal||0),0))}`;
  navigator.clipboard.writeText(text).then(()=>showToast('📋 Log copied')).catch(()=>showToast('Could not copy'));
}

function renderDoctorRows(c){
  if(!c.doctors.length) return `<div style="color:var(--muted); font-size:13px;">No doctors added yet.</div>`;
  return c.doctors.map(d=>{
    const pb = SPECIALTY_PLAYBOOK[d.title];
    return `<div class="doc-row row-between">
      <div style="display:flex; align-items:center; gap:10px;">
        <div style="width:34px; height:34px; border-radius:50%; background:${pb?pb.color+'1F':'var(--paper)'}; display:flex; align-items:center; justify-content:center; font-size:16px;">${pb?pb.icon:'👤'}</div>
        <div><div class="dname">${esc(d.name)}</div>${d.title?`<div class="dsub" style="color:${pb?pb.color:'var(--muted)'}; font-weight:600;">${esc(d.title)}</div>`:''}${docBadges(d)}</div>
      </div>
      <div style="display:flex; align-items:center; gap:4px;">
        ${canViewClinic(c)?`<button class="chip small" onclick="event.stopPropagation(); _drBack=null; openDoctorRecord('${jsArg(c.id)}','${jsArg(d.id)}')">${I('pencil')} Card</button>`:''}
        ${pb?`<button class="chip small" onclick="event.stopPropagation(); openPlaybook('${jsArg(d.title)}')">Tips</button>`:''}
        <button class="del" onclick="removeDoctor('${jsArg(c.id)}','${jsArg(d.id)}')">&times;</button>
      </div>
    </div>`;
  }).join('');
}
// Adds every name typed in the box ("Dr. A, Dr. B" is two doctors, never one),
// reuses a record that already exists for that person instead of creating a
// twin, and returns the ids involved so the caller can select them.
function addDoctorsToClinic(c, input, title){
  const names = UMCore.splitDoctorNames(input);
  const ids = []; let added = 0, reused = 0;
  names.forEach(name => {
    const key = UMCore.normDoctorName(name);
    let d = (c.doctors || []).find(x => UMCore.normDoctorName(x.name) === key);
    if(d){ reused++; if(title && !d.title) d.title = title; }
    else { d = { id: uid(), name, title: title || '', phone:'', birthday:'', cadence:'', notes:'', handovers:[] }; c.doctors.push(d); added++; }
    ids.push(d.id);
  });
  return { ids, added, reused };
}
async function addDoctor(clinicId){
  const name = document.getElementById('newDocName').value.trim();
  if(!name){ showToast('Enter a doctor name'); return null; }
  const tEl = document.querySelector('#newDocTitleChips .chip.on');
  const title = tEl ? tEl.dataset.title : '';
  const c = clinics.find(x=>x.id===clinicId);
  if(!c || !canViewClinic(c)){ showToast('🔒 Not your clinic'); return null; }
  const had = new Set((c.doctors || []).map(d => d && d.id));
  const r = addDoctorsToClinic(c, name, title);
  if(!r.ids.length){ showToast('Enter a doctor name'); return null; }
  const saved = r.added ? await persistTold('clinics') : null;
  if(saved && !saveGoesOn(saved)){
    // a doctor whose save can never land as it is (refused, too large — or refused before any write) is not left on
    // the clinic as if added, nor picked as met: off it again (never saved: no delete log), the name typed stays in
    // the box, the toast says why
    const cc = clinics.find(x => x && x.id === clinicId) || c;
    cc.doctors = (cc.doctors || []).filter(d => d && had.has(d.id));
    const dl = document.getElementById('docListInModal'); if(dl) dl.innerHTML = renderDoctorRows(cc);
    saveToast(saved, 'clinics');
    return null;
  }
  // The clinic-detail sheet has this list; the quick-add sheet from Log visit doesn't
  const dl = document.getElementById('docListInModal');
  if(dl) dl.innerHTML = renderDoctorRows(c);
  document.getElementById('newDocName').value='';
  document.querySelectorAll('#newDocTitleChips .chip').forEach(c=>c.classList.remove('on'));
  const msg = r.added === 0 ? `👤 ${r.reused === 1 ? 'This doctor is already on the list — selected' : r.reused + ' doctors already on the list — selected'}`
    : r.added > 1 ? `🤝 ${r.added} doctors added${r.reused ? ` · ${r.reused} already listed` : ''}`
    : title ? '🤝 Doctor added — relationships compound'
    : '🤝 Added — tag their specialty in the Playbook so they count there';
  if(saved) saveToast(saved, 'clinics', msg); else showToast(msg); // "added" only when the save landed
  return r;
}
async function removeDoctor(clinicId, docId){
  const c = clinics.find(x=>x.id===clinicId);
  if(!c || !canViewClinic(c)){ showToast('🔒 Not your clinic'); return; }
  c.doctors = c.doctors.filter(d=>d.id!==docId);
  tomb('doctors', clinicId + '|' + docId); // a stale copy of the clinic (this device or another) must not bring the doctor back
  await persist('clinics');
  const dl = document.getElementById('docListInModal'); if(dl) dl.innerHTML = renderDoctorRows(c);
}
async function saveProfileNotes(clinicId){
  const c = clinics.find(x=>x.id===clinicId);
  if(!c || !canViewClinic(c)){ showToast('🔒 Not your clinic'); return; }
  c.profileNotes = document.getElementById('profileNotesEdit').value.trim();
  const r = await persistTold('clinics');
  saveToast(r, 'clinics', '📝 Saved — future you will thank you');
}
async function addToPlan(clinicId){
  const today = todayStr(), me = currentUser.name;
  dayPlans[today] = dayPlans[today] || {};
  // One entry per clinic, in the shape the plan picker stores ({id, note, at}: `at` =
  // when it was planned, for the KPI). Entries are objects, so a Set of them never
  // matched a bare id and a clinic already planned was listed twice.
  const list = dayPlans[today][me] || [];
  if(!list.some(e => planEntryId(e) === clinicId)) list.push({ id: clinicId, note: '', at: Date.now() });
  dayPlans[today][me] = list;
  const r = await persistTold('dayPlans');
  closeModal();
  msPlanChanged();
  saveToast(r, 'dayPlans', 'Added to today\'s plan');
}
// Resolve a clinic name for display even after the clinic was deleted: the
// live list first, then the name stamped on the visit at delete time, then
// the recycle bin — "Unknown" only when the name is truly gone.
function clinicLabel(id, v){ return clinicNameOf(id, v); }
// Deleting a clinic stamps its name onto its logged visits, so their history
// stays readable forever — even after the recycle bin is purged.
async function stampVisitClinicName(id, name){
  let changed = false;
  visits.forEach(v=>{ if(v.clinicId===id && !v.clinicName){ v.clinicName = name; changed = true; } });
  if(changed) await persist('visits');
}
async function deleteClinic(id){
  if(!requireAdmin()) return;
  const c = clinics.find(x=>x.id===id);
  if(!c) return;
  const vCount = visits.filter(v=>v.clinicId===id).length;
  // An ERP account linked here by hand would then count at no clinic (each
  // invoice for whoever issued it) — said before the delete, not after.
  const nLinks = erpHandLinksTo([id]).length;
  showModal(`
    <h3 style="margin-top:0;" data-ic="alert" data-tone="danger">Remove ${esc(c.name)}?</h3>
    ${vCount?`<div class="card" style="background:var(--amber-dim); margin-bottom:12px;">This clinic has <strong>${vCount}</strong> logged visit${vCount===1?'':'s'}. They stay in your reports.</div>`:''}
    ${nLinks?`<div class="card" style="background:var(--amber-dim); border-inline-start:4px solid var(--amber); margin-bottom:12px; font-size:13px; line-height:1.55;"><span>ERP accounts linked to this clinic by hand:</span> <strong>${nLinks}</strong>. <span>Once it is removed their invoices count for the salesman who issued them — move them first from the clinic card.</span></div>`:''}
    <p style="color:var(--muted); font-size:13px;">It moves to the recycle bin and can be restored within ${BIN_DAYS} days.</p>
    <button class="btn" style="background:var(--coral);" onclick="confirmDeleteClinic('${jsArg(id)}')">Yes, remove</button>
    <button class="btn secondary" onclick="openClinicDetail('${jsArg(id)}')">Cancel</button>
  `);
}
async function confirmDeleteClinic(id){
  const r = await removeClinicToBin(id);
  if(r.missing || r.bin === false) return; // no safety copy → no delete
  closeModal();
  renderAll();
  if(document.getElementById('clinicList')) renderClinics();
  saveToast(r.told, 'clinics', 'Moved to recycle bin');
}
// The one way a clinic leaves the list (the delete sheet, and Undo of an ERP
// account move that made a branch): a safety copy in the recycle bin first —
// none, no delete — its name stamped on its visits, the team's delete log,
// then the merged save. Says what landed: { ok } | { queued } (on this device,
// uploads by itself) | { bin: false } (nothing removed) | { missing }.
async function removeClinicToBin(id){
  const c = clinics.find(x=>x.id===id);
  if(!c) return { ok: false, missing: true };
  if(!await moveToBin('clinics', c, c.name)) return { ok: false, bin: false };
  await stampVisitClinicName(id, c.name);
  tomb('clinics', id);
  if(typeof forgetKeptClinic === 'function') forgetKeptClinic(id);
  clinics = clinics.filter(x=>x.id!==id);
  delete _persistInfo.clinics;
  const told = await persistTold('clinics');
  return { ok: told.ok, queued: !told.ok && !!told.outcome.queued && !told.outcome.tooLarge, told }; // told: that save's own outcome (saveToast)
}
// ERP accounts linked by hand to any of these clinics: once a clinic is gone
// their invoices count for the salesman who issued them — said before a delete.
function erpHandLinksTo(ids){
  const set = ids instanceof Set ? ids : new Set(ids);
  return Object.keys(erpMap || {}).filter(k => set.has(erpMap[k])).sort();
}

// ---- MISSING-CLINIC FINDER ----
// When backups can't bring a clinic back, the app still knows its name from
// somewhere: the recycle bin, the names stamped on its visits, or the
// customers inside the uploaded invoice files (no clinic list ships with the
// code since v121 — it is public). This
// screen shows every name the system has ever seen that is NOT in the current
// list, and restores whichever ones the supervisor ticks — history intact
// where the original id survives.
function _mcNorm(s){ return String(s||'').toLowerCase().replace(/[^a-z0-9؀-ۿ ]+/g,' ').replace(/\s+/g,' ').trim(); }
function missingClinicCandidates(){
  const out = [];
  const seen = new Set();
  const haveNames = new Set(storedClinics().map(c=>_mcNorm(c.name)));
  const haveIds = new Set(storedClinics().map(c=>c.id));
  const take = (cand)=>{ const n=_mcNorm(cand.name); if(!n || haveNames.has(n) || seen.has(n) || isPlaceholderClinic(cand)) return; seen.add(n); out.push(cand); };
  // 1. the recycle bin — full clinic objects, deliberately deleted or swept there in the chaos
  (((recycleBin||{}).clinics)||[]).forEach(b=>{
    if(!b || haveIds.has(b.id)) return;
    take({src:'bin', label:'🗑️ In the recycle bin', obj:b, name:b.name, rep:b.rep||'', key:'bin:'+b.id});
  });
  // 2. names stamped on visits whose clinic no longer exists — history rejoins on restore
  const stamped = Object.create(null);
  visits.forEach(v=>{
    if(!v || !v.clinicId || haveIds.has(v.clinicId) || !v.clinicName) return;
    const s = (stamped[v.clinicId] = stamped[v.clinicId] || {name:v.clinicName, n:0, rep:v.rep||''}); s.n++;
  });
  Object.keys(stamped).forEach(id=>{
    const s = stamped[id];
    take({src:'visits', label:`🚗 ${s.n} visits logged under it`, id, name:s.name, rep:s.rep, key:'vis:'+id});
  });
  // 3. invoice customers that match no clinic (may include non-clinic accounts — unticked by default)
  const custs = {};
  const match = erpMatchFn();
  erpPeriods().forEach(p=>erpViewRows(p).forEach(r=>{
    const cu = (r.customer||'').trim(); if(!cu) return;
    const key = _mcNorm(cu); if(!key || custs[key]) { if(custs[key]) custs[key].n++; return; }
    const m = match(cu);
    if(m.clinicId || m.ignored || m.channel){ custs[key] = {skip:true, n:1}; return; }
    custs[key] = {name:cu, n:1, rep: UMCore.erpRowRep(r, clinics, erpMap, p.repMap||{}, match) || ''};
  }));
  Object.values(custs).forEach(cu=>{ if(!cu.skip) take({src:'erp', label:`🧾 An invoice customer (${cu.n} lines)`, name:cu.name, rep:cu.rep, key:'erp:'+_mcNorm(cu.name)}); });
  return out;
}
let _mcCands = [], _mcChecked = new Set();
function openMissingClinics(){
  if(!requireAdmin()) return;
  _mcCands = missingClinicCandidates();
  // bin / visits candidates are almost certainly real clinics — pre-ticked
  _mcChecked = new Set(_mcCands.filter(x=>x.src!=='erp').map(x=>x.key));
  const ORDER = {bin:0, visits:1, erp:2};
  _mcCands.sort((a,b)=>ORDER[a.src]-ORDER[b.src] || a.name.localeCompare(b.name));
  showModal(`
    <h3 style="margin-top:0;" data-ic="search">🔍 Missing clinics</h3>
    <p style="color:var(--muted); font-size:12.5px; margin-top:-6px;">Every name the app knows that is not on your list now. Tick what you want back — invoice customers are not ticked by themselves, as some may not be clinics.</p>
    ${_mcCands.length ? `
    <div class="chip-row" style="margin:8px 0;">
      <div class="chip small" onclick="_mcCands.forEach(x=>_mcChecked.add(x.key)); renderMcList();">Tick all</div>
      <div class="chip small" onclick="_mcChecked.clear(); renderMcList();">Untick all</div>
    </div>
    <div id="mcList" style="max-height:300px; overflow-y:auto;"></div>
    <label style="margin-top:10px; font-size:12px;">Rep for the clinics with no known rep</label>
    <div class="chip-row" id="mcRep">${REPS.map((r,i)=>`<div class="chip small ${i===0?'on':''}" data-rep="${esc(r)}" onclick="pickModalRep(this)">${esc(r)}</div>`).join('')}</div>
    <button class="btn" style="margin-top:10px;" onclick="restoreTickedMissingClinics()">✅ Bring back the ticked (<span id="mcCount">0</span>)</button>`
    : `<div class="card" style="margin-top:8px;">🏆 No name is missing — everything the app knows is on your list.</div>`}
    <button class="btn secondary" style="margin-top:8px;" onclick="closeModal()">Close</button>
  `);
  renderMcList();
}
function renderMcList(){
  const el = document.getElementById('mcList');
  if(!el) return;
  el.innerHTML = _mcCands.map(x=>`
    <div class="row-between" style="padding:7px 4px; border-bottom:1px solid var(--line);">
      <label style="display:flex; align-items:center; gap:10px; flex:1; font-size:13px;">
        <input type="checkbox" ${_mcChecked.has(x.key)?'checked':''} onchange="if(this.checked)_mcChecked.add('${jsArg(x.key)}'); else _mcChecked.delete('${jsArg(x.key)}'); const c=document.getElementById('mcCount'); if(c)c.textContent=_mcChecked.size;">
        <span><b>${esc(x.name)}</b><br><span style="color:var(--muted); font-size:11px;">${x.label}${x.rep?' · '+esc(x.rep):''}</span></span>
      </label>
    </div>`).join('');
  const c = document.getElementById('mcCount');
  if(c) c.textContent = _mcChecked.size;
}
// Its own name: 13-exports.js has the backups sheet's restoreMissingClinics,
// and one global scope means the later file's function answered this button
// (and returned without a word) until v121.
async function restoreTickedMissingClinics(){
  if(!requireAdmin()) return;
  const picked = _mcCands.filter(x=>_mcChecked.has(x.key));
  if(!picked.length){ showToast('Nothing is ticked'); return; }
  const repEl = document.querySelector('#mcRep .chip.on');
  const fallbackRep = repEl ? repEl.dataset.rep : (REPS[0]||'');
  const live = new Set(storedClinics().map(c => c && c.id)), back = [];
  picked.forEach(x=>{
    const rep = x.rep || fallbackRep;
    if(x.src==='bin'){
      if(live.has(x.obj.id)) return;
      const clean = Object.assign({}, x.obj); delete clean._deletedAt; delete clean._label;
      back.push(normalizeClinic(clean));
    } else if(x.src==='visits'){
      if(!live.has(x.id)) back.push(normalizeClinic({id:x.id, name:x.name, rep, cls:'B', notes:'رجعت من سجل الزيارات', addedOn:todayStr()}));
    } else {
      back.push(normalizeClinic({id:uid(), name:x.name, rep, cls:'B', notes:'أُنشئت من عملاء الفواتير', addedOn:todayStr()}));
    }
  });
  if(!back.length){ showToast('Everything you ticked is on the list now'); openMissingClinics(); return; }
  return holdRefresh(async () => {
    // the delete log first — otherwise the next merge would remove them again
    await untombMany({ clinics: back.map(c => c.id) });
    clinics = clinics.concat(back);
    const ids = new Set(back.map(c => c.id)), before = ((recycleBin && recycleBin.clinics) || []).length;
    if(recycleBin && recycleBin.clinics) recycleBin.clinics = recycleBin.clinics.filter(b => !(b && ids.has(b.id)));
    const r = await persistFor('clinics');
    const rb = (recycleBin && recycleBin.clinics && recycleBin.clinics.length !== before) ? await persistTold('recycleBin') : null;
    closeModal();
    renderAll();
    if(document.getElementById('clinicList')) renderClinics();
    const ok = r.ok || sentSince('clinics', r), o = r.outcome || {};
    if(ok && rb && !rb.ok) showToast(`✅ ${back.length} clinics are back — but the recycle bin was not updated, so they may still show there. Do not restore them from the bin`, 6000);
    else if(ok || (o.queued && o.mirrored && !o.tooLarge)) showToast(ok ? `✅ ${back.length} clinics are back` : `⚠️ ${back.length} clinics are back on this device — they have not reached the cloud yet and upload when the connection is back`, 4000);
    else saveToast(r, 'clinics', ''); // refused, too large, not saved: said for what it is
  });
}

// ---- MANAGE CLINICS: bulk import from Excel/CSV + bulk delete ----
let _clinicImport = null;     // parsed preview {rows:[{data, dup, include}], defaultRep}
let _mgSelected = new Set();  // ids picked for bulk delete
function openManageClinics(){
  if(!requireAdmin()) return;
  _clinicImport = null; _mgSelected = new Set();
  showModal(`
    <h3 style="margin-top:0;">${I('settings')} Manage clinics</h3>
    <button class="btn" style="margin:6px 0 4px; background:var(--teal);" onclick="openMissingClinics()">🔍 Missing clinics — check and bring back</button>
    <div class="section-title" style="margin-top:6px;">📥 Import clinics from Excel / CSV</div>
    <p style="color:var(--muted); font-size:12.5px; margin:0 0 8px;">Any sheet works: Arabic or English headers (اسم العيادة، رقم الهاتف، المندوبة…) — or just a plain list of names with phone numbers next to them. Duplicates are detected by name.</p>
    <label style="font-size:12px;">Assign imported clinics to</label>
    <div class="chip-row" id="ciRepChips" style="margin-bottom:8px;">${REPS.map((r,i)=>`<div class="chip small ${i===0?'on':''}" data-rep="${esc(r)}" onclick="pickModalRep(this)">${esc(r)}</div>`).join('')}</div>
    <p style="color:var(--muted); font-size:11.5px; margin:0 0 8px;">Used when the sheet has no rep column — a rep column in the file wins.</p>
    <input type="file" id="clinicSheet" accept=".xlsx,.xls,.csv,text/csv" onchange="handleClinicSheet(this)">
    <div id="ciPreview" style="margin-top:10px;"></div>

    <div class="section-title" style="margin-top:22px;">🗑️ Bulk delete</div>
    <p style="color:var(--muted); font-size:12.5px; margin:0 0 8px;">Deleted clinics go to the recycle bin (restorable for ${typeof BIN_DAYS!=='undefined'?BIN_DAYS:30} days). Their visit history stays in the log.</p>
    <input type="text" id="mgSearch" placeholder="Search clinics…" oninput="renderMgList()">
    <div class="chip-row" style="margin:8px 0;">
      <div class="chip small" onclick="mgSelectVisible(true)">Select all shown</div>
      <div class="chip small" onclick="mgSelectVisible(false)">Clear selection</div>
    </div>
    <div id="mgList" style="max-height:280px; overflow-y:auto;"></div>
    <button class="btn" style="background:var(--coral); margin-top:10px;" onclick="bulkDeleteClinics()">Delete selected (<span id="mgCount">0</span>)</button>
  `);
  renderMgList();
}
function mgVisible(){
  const q = (document.getElementById('mgSearch')?.value||'').toLowerCase().trim();
  return clinics.filter(c=>!q || c.name.toLowerCase().includes(q));
}
function renderMgList(){
  const el = document.getElementById('mgList');
  if(!el) return;
  el.innerHTML = mgVisible().sort((a,b)=>a.name.localeCompare(b.name)).map(c=>`
    <div class="row-between" style="padding:8px 4px; border-bottom:1px solid var(--line);">
      <label style="display:flex; align-items:center; gap:10px; flex:1; font-size:13.5px;">
        <input type="checkbox" ${_mgSelected.has(c.id)?'checked':''} onchange="mgToggle('${jsArg(c.id)}', this.checked)">
        <span><b>${esc(c.name)}</b> <span style="color:var(--muted); font-size:11.5px;">· ${esc(c.rep||'—')} · ${c.cls||'—'} · ${visits.filter(v=>v.clinicId===c.id).length} visits</span></span>
      </label>
    </div>`).join('') || '<div class="empty">No clinics match.</div>';
  const cnt = document.getElementById('mgCount');
  if(cnt) cnt.textContent = _mgSelected.size;
}
function mgToggle(id, on){ if(on) _mgSelected.add(id); else _mgSelected.delete(id); const c=document.getElementById('mgCount'); if(c) c.textContent=_mgSelected.size; }
function mgSelectVisible(on){ mgVisible().forEach(c=>{ if(on) _mgSelected.add(c.id); else _mgSelected.delete(c.id); }); renderMgList(); }
async function bulkDeleteClinics(){
  if(!requireAdmin()) return;
  if(!_mgSelected.size){ showToast('Nothing selected'); return; }
  // the same warning as the single delete: ERP accounts linked by hand to these
  // clinics would then count for whoever issued each invoice — named first
  const links = erpHandLinksTo(_mgSelected), t = s => trOf(s) || s;
  const warn = links.length ? `⚠️ ${t('ERP accounts linked by hand to the selected clinics:')} ${links.length}\n` + links.slice(0, 8).map(n => '• ' + (n.trim() || '(no name)')).join('\n')
    + (links.length > 8 ? `\n• … +${links.length - 8}` : '') + `\n${t('Once they are removed their invoices count for the salesman who issued them — move them first from the clinic card.')}\n\n` : '';
  if(!confirm(warn + `Delete ${_mgSelected.size} clinic(s)? They move to the recycle bin and can be restored for a while.`)) return;
  const removed = new Set(), _mgAsked = _mgSelected.size;
  for(const id of _mgSelected){
    const c = clinics.find(x=>x.id===id);
    if(!c) continue;
    if(!await moveToBin('clinics', c, c.name)) break; // the bin is unreachable: stop here, nothing else is deleted
    await stampVisitClinicName(id, c.name); tomb('clinics', id); removed.add(id);
  }
  if(removed.size < _mgSelected.size) showToast(`⚠️ ${removed.size} of ${_mgSelected.size} moved to the bin — retry the rest when the connection is back`);
  clinics = clinics.filter(c=>!removed.has(c.id));
  _mgSelected = new Set();
  if(!removed.size){ renderMgList(); return; }
  const r = await persistTold('clinics', {allowShrink:true}); // explicit, confirmed bulk delete
  renderMgList(); renderAll();
  if(document.getElementById('clinicList')) renderClinics();
  if(removed.size === _mgAsked) saveToast(r, 'clinics', '🗑️ Moved to recycle bin');
  else if(!(r.ok || sentSince('clinics', r))) saveToast(r, 'clinics', ''); // (the "some moved" notice above stays when the save landed)
}
async function handleClinicSheet(input){
  const f = input.files && input.files[0];
  if(!f) return;
  const prev = document.getElementById('ciPreview');
  prev.innerHTML = '<div style="color:var(--muted); font-size:13px;">Reading file…</div>';
  try{
    let rows = null;
    if(/\.(xlsx|xls)$/i.test(f.name)){
      const sheets = await UMCore.readXlsx(await f.arrayBuffer());
      // pick the sheet that yields the most clinics
      let best = null;
      for(const sh of sheets){
        const r = UMCore.parseClinicRows(sh.rows);
        if(!r.error && (!best || r.clinics.length > best.clinics.length)) best = r;
      }
      if(!best){ prev.innerHTML = '<div style="color:var(--coral-ink); font-size:13px;">No clinic names recognized in this file.</div>'; return; }
      rows = best;
    } else {
      const text = await f.text();
      rows = UMCore.parseClinicRows(UMCore.parseCsvText(text));
      if(rows.error){ prev.innerHTML = '<div style="color:var(--coral-ink); font-size:13px;">No clinic names recognized in this file.</div>'; return; }
    }
    const norm = n => UMCore.normClinicName(n);
    const existing = new Map(clinics.map(c=>[norm(c.name), c]));
    const list = rows.clinics.map(d=>({data:d, dup: existing.get(norm(d.name)) || null, include: true}));
    _clinicImport = { rows: list };
    const dups = list.filter(x=>x.dup).length;
    prev.innerHTML = `
      <div class="card" style="background:var(--teal-dim);">
        <div style="font-weight:700; font-size:13.5px;">Found ${list.length} clinics — ${list.length-dups} new · ${dups} already exist</div>
        <div style="font-size:12px; color:var(--muted); margin-top:3px;">Existing clinics are skipped; tick "update" to refresh their phone & contact from the sheet.</div>
        <label style="display:flex; gap:8px; align-items:center; font-size:12.5px; margin-top:8px;"><input type="checkbox" id="ciUpdateDups"> Update phone/contact for existing clinics</label>
      </div>
      <div style="max-height:220px; overflow-y:auto; margin-top:8px;">
        ${list.slice(0,60).map((x,i)=>`
          <div class="row-between" style="padding:7px 4px; border-bottom:1px solid var(--line); font-size:13px;">
            <label style="display:flex; gap:9px; align-items:center; flex:1;">
              <input type="checkbox" checked onchange="_clinicImport.rows[${i}].include=this.checked">
              <span><b>${esc(x.data.name)}</b><span style="color:var(--muted); font-size:11.5px;"> ${x.data.phone?'· '+esc(x.data.phone):''}${x.data.rep?' · '+esc(x.data.rep):''}${x.data.cls?' · '+x.data.cls:''}</span></span>
            </label>
            ${x.dup?'<span class="rep-tag" style="flex-shrink:0;">exists</span>':'<span style="color:var(--sage-ink); font-size:11px; flex-shrink:0;">new</span>'}
          </div>`).join('')}
        ${list.length>60?`<div style="color:var(--muted); font-size:12px; text-align:center; padding:6px;">+${list.length-60} more (all included)</div>`:''}
      </div>
      <div id="ciAsk"></div>
      <button class="btn" style="margin-top:10px;" onclick="commitClinicImport()">Add clinics</button>`;
  }catch(e){
    console.error(e);
    prev.innerHTML = '<div style="color:var(--coral-ink); font-size:13px;">Could not read this file — save it as .xlsx or .csv and retry.</div>';
  }
}
async function commitClinicImport(confirmed){
  if(!requireAdmin() || !_clinicImport) return;
  const repEl = document.querySelector('#ciRepChips .chip.on');
  const defaultRep = repEl ? repEl.dataset.rep : REPS[0];
  const updateDups = !!document.getElementById('ciUpdateDups')?.checked;
  const repByLower = new Map(REPS.map(r=>[r.toLowerCase(), r]));
  // the clinics it adds, first on their own: the sales check reads them before any is on the list (round 3)
  const add = [];
  _clinicImport.rows.forEach(x=>{
    if(!x.include || x.dup) return;
    const d = x.data, rep = repByLower.get((d.rep||'').toLowerCase()) || defaultRep;
    add.push(normalizeClinic({id:uid(), name:d.name, rep, cls:d.cls, market:d.market,
      account:d.account, phone:d.phone, contact:d.contact, notes:'', isNew:false, addedOn:todayStr()}));
  });
  const ask = document.getElementById('ciAsk');
  const chk = bulkClinicSalesCheck(add, typeof confirmed === 'string' ? confirmed : '', 'commitClinicImport', "document.getElementById('ciAsk').innerHTML=''",
    'To keep those sales where they count now, untick those clinics and add the rest.');
  if(!chk.ok){ if(ask) ask.innerHTML = newClinicAskCard(chk.html); else showToast('⚠️ Not saved — these clinic names need a check first', 6000); return; }
  let added = 0, updated = 0, skipped = 0;
  _clinicImport.rows.forEach(x=>{
    if(!x.include){ skipped++; return; }
    const d = x.data;
    if(x.dup){
      if(updateDups){
        if(d.phone) x.dup.phone = d.phone;
        if(d.contact) x.dup.contact = d.contact;
        updated++;
      } else skipped++;
      return;
    }
  });
  add.forEach(c => { clinics.push(c); added++; });
  const r = await persistTold('clinics');
  closeModal();
  renderAll();
  if(document.getElementById('clinicList')) renderClinics();
  saveToast(r, 'clinics', `✅ ${added} added${updated?` · ${updated} updated`:''}${skipped?` · ${skipped} skipped`:''}`);
}


// ---- Clinic owners and prices changed outside the supervisor's screens (v129, the security audit's C4) ----
// The rules let any team login write the clinic list and the catalog whole, so a rep's direct write could move another
// rep's clinic — and its sales lines with it, closed months included — mark a clinic shared or government, or change a
// price; the app's own screens let only the supervisor do these. Until those decisions have a supervisor-only document
// (a data-model change and a rules change the owner publishes), the supervisor's phone keeps what it last saw of them
// (um_ownerSeen, this phone only: each clinic's owner, previous owner, handover month, shared and government marks,
// each product's price) and, after every read of the cloud, says what changed since other than by his own taps here
// (ownerSeenTake): "Put back" (asked first) saves the earlier value again, "Keep" takes the new one. Nothing is
// written without his tap; a clinic or product it has not seen before is only noted.
const OWNER_SEEN = 'um_ownerSeen';
const OWNER_FIELDS = ['rep', 'prevRep', 'repSince', 'shared', 'sharedSince', 'gov'];
const OWNER_FIELD_LABEL = { rep: 'Owner', prevRep: 'Previous owner', repSince: 'Handover from', shared: 'Shared account', sharedSince: 'Shared from', gov: 'Government account', price: 'Price' };
let _ownerDiffs = [], _ownerAsk = null, _ownerSig = '[]', _ownerSeenMem = null, _ownerSeenGen = 0, _ownerWalked = null;
function ownerVal(v){ return v === undefined || v === '' ? null : v; }
function ownerPick(c){ const o = {}; OWNER_FIELDS.forEach(f => { o[f] = ownerVal(c[f]); }); return o; }
function priceVal(p){ return p && p.price != null && p.price !== '' && isFinite(Number(p.price)) ? Number(p.price) : null; }
// read from the phone once a session, then kept in memory (a quiet 20-second round parses nothing — speed-rounds R1)
function ownerSeenLoad(){
  if(_ownerSeenMem) return _ownerSeenMem;
  let o = null; try{ o = UMCore.safeParse(localStorage.getItem(OWNER_SEEN), null); }catch(e){}
  if(!o || typeof o !== 'object' || !o.clinics || typeof o.clinics !== 'object' || !o.prices || typeof o.prices !== 'object') return null;
  const seen = { v: 1, clinics: Object.create(null), prices: Object.create(null) };
  Object.keys(o.clinics).forEach(k => { const c = o.clinics[k]; if(c && typeof c === 'object') seen.clinics[k] = c; });
  Object.keys(o.prices).forEach(k => { seen.prices[k] = o.prices[k]; });
  return (_ownerSeenMem = seen);
}
function ownerSeenSave(seen){ _ownerSeenMem = seen; _ownerSeenGen++; try{ localStorage.setItem(OWNER_SEEN, JSON.stringify({ v: 1, clinics: seen.clinics, prices: seen.prices })); }catch(e){} }
// the supervisor's own change landed: this phone sees it as it is now (never a change that came from elsewhere)
function ownerSeenTake(kind, id){
  const seen = ownerSeenLoad(); if(!seen) return;
  if(kind === 'clinic'){ const c = clinics.find(x => x && String(x.id) === String(id)); if(c) seen.clinics[String(id)] = ownerPick(c); }
  else { const p = findProduct(id); if(p) seen.prices[String(productKey(p))] = priceVal(p); }
  ownerSeenSave(seen);
  _ownerDiffs = _ownerDiffs.filter(d => !(d.kind === kind && d.id === String(kind === 'price' ? (findProduct(id) ? productKey(findProduct(id)) : id) : id)));
  renderOwnerWatch();
}
function ownerSeenRename(prevName, name){
  const seen = ownerSeenLoad(); if(!seen) return;
  Object.keys(seen.clinics).forEach(k => { const o = seen.clinics[k]; if(o.rep === prevName) o.rep = name; if(o.prevRep === prevName) o.prevRep = name; });
  ownerSeenSave(seen);
}
function ownerWatch(){
  // another person signed in on this page: the card of the supervisor's session goes with him
  if(!currentUser || currentUser.role !== 'supervisor'){ _ownerDiffs = []; _ownerSig = '[]'; _ownerWalked = null; _ownerSeenMem = null; renderOwnerWatch(); return; }
  // only lists read from the cloud this refresh (never this phone's copy, never a read that failed)
  if(_loadFailed.clinics || _mirrorUsed.clinics || _loadFailed.products || _mirrorUsed.products) return;
  // a quiet round (v126 speed): the very lists the last look read, no save of this phone since, nothing new seen —
  // nothing to look at again (a list taken anew is another object; a save of this phone moves _localGen)
  const w = _ownerWalked;
  if(w && w.c === clinics && w.p === products && w.gen === _localGen && w.seen === _ownerSeenGen && w.who === currentUser.name) return;
  let seen = ownerSeenLoad(); const fresh = !seen;
  if(!seen) seen = { v: 1, clinics: Object.create(null), prices: Object.create(null) };
  const diffs = []; let grew = false;
  clinics.forEach(c => {
    if(!c || c.id == null) return;
    const k = String(c.id), now = ownerPick(c), was = seen.clinics[k];
    if(!was){ seen.clinics[k] = now; grew = true; return; }
    OWNER_FIELDS.forEach(f => { const a = ownerVal(was[f]); if(JSON.stringify(a) !== JSON.stringify(now[f])) diffs.push({ kind: 'clinic', id: k, name: c.name, field: f, was: a, now: now[f] }); });
  });
  (products || []).forEach(p => {
    if(!p) return;
    const k = String(productKey(p)), now = priceVal(p);
    if(!Object.prototype.hasOwnProperty.call(seen.prices, k)){ seen.prices[k] = now; grew = true; return; }
    const was = ownerVal(seen.prices[k]);
    if(was !== now) diffs.push({ kind: 'price', id: k, name: p.name, field: 'price', was, now });
  });
  if(fresh || grew) ownerSeenSave(seen);
  _ownerWalked = { c: clinics, p: products, gen: _localGen, seen: _ownerSeenGen, who: currentUser.name };
  // a round that finds what the last one found changes nothing on the page (v126 speed: a quiet round draws nothing)
  const sig = JSON.stringify(diffs);
  if(sig === _ownerSig) return;
  _ownerSig = sig;
  _ownerDiffs = diffs;
  renderOwnerWatch();
  if(document.getElementById('modalBack').classList.contains('show') && document.querySelector('#modalInner [data-ownerwatch]')) openOwnerWatch();
}
function ownerShow(field, v){
  if(v == null) return '—';
  if(field === 'price') return money(v);
  if(field === 'shared' || field === 'gov') return v ? 'yes' : 'no';
  if(field === 'repSince' || field === 'sharedSince') return fmtDate(v);
  return String(v);
}
function ownerGroups(){
  const by = new Map();
  _ownerDiffs.forEach(d => { const k = d.kind + '|' + d.id; if(!by.has(k)) by.set(k, { kind: d.kind, id: d.id, name: d.name, rows: [] }); by.get(k).rows.push(d); });
  return [...by.values()];
}
function renderOwnerWatch(){
  const el = document.getElementById('ownerWatch'); if(!el) return;
  const n = ownerGroups().length;
  if(!currentUser || currentUser.role !== 'supervisor' || !n){ if(el.style.display !== 'none' || el.innerHTML) { el.style.display = 'none'; el.innerHTML = ''; } return; }
  el.style.display = '';
  el.innerHTML = `<div class="card" style="border-inline-start:4px solid var(--amber-ink, #8a5a00); margin-bottom:10px;">
    <div class="row-between" style="gap:10px; align-items:flex-start;">
      <div style="flex:1; min-width:0;"><div class="clinic-name"><span>Clinic owners or prices changed outside your screens</span> (${n})</div>
        <div class="clinic-sub"><span>Changed since this phone last saw them — on another device, or written directly. Nothing was changed back.</span></div></div>
      <button class="chip small" onclick="openOwnerWatch()">Review</button>
    </div></div>`;
}
function openOwnerWatch(){
  if(!requireAdmin()) return;
  const groups = ownerGroups();
  const rows = groups.map(g => {
    const key = g.kind + '|' + g.id, asking = _ownerAsk === key;
    const lines = g.rows.map(d => `<div style="font-size:12.5px;"><span>${OWNER_FIELD_LABEL[d.field] || d.field}</span>: <bdi>${esc(ownerShow(d.field, d.was))}</bdi> → <b><bdi>${esc(ownerShow(d.field, d.now))}</bdi></b></div>`).join('');
    const acts = asking
      ? `<div style="font-size:12.5px; margin-top:6px;"><span>Put back what this phone saw before? The list is saved again with it.</span></div>
         <div style="display:flex; gap:6px; margin-top:6px; flex-wrap:wrap;"><button class="chip small" data-k="${esc(key)}" onclick="ownerPutBack(this.dataset.k, true)">↩️ <span>Yes, put it back</span></button><button class="chip small" onclick="_ownerAsk=null; openOwnerWatch()"><span>Cancel</span></button></div>`
      : `<div style="display:flex; gap:6px; margin-top:6px; flex-wrap:wrap;"><button class="chip small" data-k="${esc(key)}" onclick="ownerPutBack(this.dataset.k)">↩️ <span>Put back</span></button><button class="chip small" data-k="${esc(key)}" onclick="ownerKeep(this.dataset.k)"><span>Keep</span></button></div>`;
    return `<div class="card" style="margin-bottom:8px;"><div class="clinic-name" dir="auto">${esc(g.name || g.id)}</div><div class="clinic-sub"><span>${g.kind === 'price' ? 'Product' : 'Clinic'}</span></div>${lines}${acts}</div>`;
  }).join('');
  showModal(`<h3 style="margin-top:0;" data-ic="shield" data-tone="warn" data-ownerwatch="1"><span>Changed outside your screens</span></h3>
    <p style="font-size:12.5px; color:var(--muted); line-height:1.55;"><span>Any team login can write the clinic list and the catalog. These owners, handovers, shared or government marks and prices changed since this phone last saw them, other than by your own taps here.</span></p>
    ${rows || '<div class="empty"><span>Nothing changed outside your screens.</span></div>'}
    ${groups.length ? `<button class="btn secondary" onclick="ownerKeepAll()">Keep all</button>` : ''}
    <button class="btn" onclick="closeModal()">Close</button>`);
}
async function ownerPutBack(key, confirmed){
  if(!requireAdmin()) return;
  const [kind, id] = [key.slice(0, key.indexOf('|')), key.slice(key.indexOf('|') + 1)];
  if(!confirmed){ _ownerAsk = key; openOwnerWatch(); return; }
  _ownerAsk = null;
  const seen = ownerSeenLoad(); if(!seen){ openOwnerWatch(); return; }
  if(kind === 'clinic'){
    const c = clinics.find(x => x && String(x.id) === id), was = seen.clinics[id];
    if(!c || !was){ showToast('This changed since you were asked — nothing was changed', 4000); openOwnerWatch(); return; }
    OWNER_FIELDS.forEach(f => { c[f] = ownerVal(was[f]); });
    const r = await persistTold('clinics');
    saveToast(r, 'clinics', `↩️ ${c.name}: put back as this phone saw it`, 4000);
    if(r.ok) _ownerDiffs = _ownerDiffs.filter(d => !(d.kind === 'clinic' && d.id === id));
  } else {
    const p = (products || []).find(x => x && String(productKey(x)) === id);
    if(!p || !Object.prototype.hasOwnProperty.call(seen.prices, id)){ showToast('This changed since you were asked — nothing was changed', 4000); openOwnerWatch(); return; }
    p.price = ownerVal(seen.prices[id]);
    const r = await persistTold('products');
    saveToast(r, 'products', `↩️ ${p.name}: price put back`, 4000);
    if(r.ok) _ownerDiffs = _ownerDiffs.filter(d => !(d.kind === 'price' && d.id === id));
  }
  renderOwnerWatch(); renderAll(); openOwnerWatch();
}
function ownerKeep(key){
  if(!requireAdmin()) return;
  const [kind, id] = [key.slice(0, key.indexOf('|')), key.slice(key.indexOf('|') + 1)];
  ownerSeenTake(kind === 'price' ? 'price' : 'clinic', id);
  openOwnerWatch();
}
function ownerKeepAll(){
  if(!requireAdmin()) return;
  ownerGroups().forEach(g => ownerSeenTake(g.kind === 'price' ? 'price' : 'clinic', g.id));
  closeModal();
  showToast('✅ Kept — this phone now sees them as they are', 3500);
}
