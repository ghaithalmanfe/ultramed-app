// professional report, master report, PDF and XLSX export
// (part of the UltraMed app script — the files under js/app load in order and share one global scope)
// ---- PROFESSIONAL REPORT ----
// The settings document's defaults (the evaluation targets; the KPI and alert settings fill their own): what a key the
// cloud's document lacks reads as — never an earlier edit in memory that did not land (alerts review F7, loadAllNow)
const BENCHMARKS_DEFAULTS = {coverage:75, priority:90, conversion:25, tasks:85};
let BENCHMARKS = Object.assign({}, BENCHMARKS_DEFAULTS);
function periodLabel(){
  const wm = reportCustom && UMCore.wholeMonthOf(reportCustom.from, reportCustom.to);
  if(wm) return monthLabel(wm);
  if(reportCustom) return `${fmtDate(reportCustom.from)} – ${fmtDate(reportCustom.to)}`;
  return reportRange===7?'This Week':reportRange===30?'This Month':reportRange===90?'This Quarter':'All Time';
}
function computeScoreForVisits(repName, visitList){ return UMCore.computeScoreForVisits(repName, visitList, clinics); }
function computePrevPeriodScore(repName){
  const wm = reportCustom && UMCore.wholeMonthOf(reportCustom.from, reportCustom.to);
  if(wm){ // a whole month: against the whole month before it
    const pm = getMonthDates(localDateStr(new Date(+wm.slice(0,4), +wm.slice(5,7)-2, 1)));
    return computeScoreForVisits(repName, UMCore.filterVisitsByRange(visits, pm[0], pm[pm.length-1]));
  }
  if(reportCustom){
    // Compare against the window of the same length immediately before "from".
    const len = daysBetween(reportCustom.from, reportCustom.to) + 1;
    const prevEnd = new Date(reportCustom.from+'T00:00:00'); prevEnd.setDate(prevEnd.getDate()-1);
    const prevStart = new Date(prevEnd); prevStart.setDate(prevStart.getDate()-len+1);
    const prevVisits = UMCore.filterVisitsByRange(visits, localDateStr(prevStart), localDateStr(prevEnd));
    return computeScoreForVisits(repName, prevVisits);
  }
  if(reportRange===9999) return null;
  const p = UMCore.periodBounds(reportRange, todayStr(), true);
  const prevVisits = UMCore.filterVisitsByRange(visits, p.from, p.to);
  return computeScoreForVisits(repName, prevVisits);
}
function buildNarrative(rep, s, prev){
  const overdue = clinics.filter(c=>c.rep===rep && c.cls!=='Closed' && followStatus(c.nextFollowUp)==='overdue').length;
  const repTasks = tasks.filter(t=>t.rep===rep);
  const tasksDone = repTasks.filter(t=>t.done).length;
  const taskPct = repTasks.length ? Math.round(tasksDone/repTasks.length*100) : 0;

  const metrics = [
    {key:'coverage', label:'Clinic coverage', val:s.coveragePct, target:BENCHMARKS.coverage,
      good:`Strong clinic coverage — ${s.covered} of ${s.assignedCount} assigned clinics visited (${s.coveragePct}%).`,
      opp:`Only ${s.covered} of ${s.assignedCount} assigned clinics were visited (${s.coveragePct}%, target ${BENCHMARKS.coverage}%).`,
      action:`Block time for the ${Math.max(s.assignedCount-s.covered,0)} clinic${Math.max(s.assignedCount-s.covered,0)===1?'':'s'} not yet visited this period — even a short check-in keeps the relationship active.`},
    {key:'priority', label:'Priority (A/B) coverage', val:s.priorityPct, target:BENCHMARKS.priority,
      good:`Excellent focus on top-tier accounts — ${s.priorityCovered} of ${s.priorityAssignedCount} A/B class clinics covered (${s.priorityPct}%).`,
      opp:`${s.priorityAssignedCount-s.priorityCovered} of the highest-value (A/B class) clinics went unvisited this period.`,
      action:`Prioritize A/B class clinics at the start of each week — they represent the highest-value accounts, so a missed visit there costs more than a missed visit elsewhere.`},
    {key:'conversion', label:'Conversion rate', val:s.conversion, target:BENCHMARKS.conversion,
      good:`High conversion — ${s.conversion}% of visits led to an order, generating ${money(s.revenue)}.`,
      opp:`${s.conversion}% of visits converted to an order (target ${BENCHMARKS.conversion}%).`,
      action:`Lead with a specific product or bundle recommendation rather than a general catalog walkthrough — a concrete ask converts better than open browsing.`},
    {key:'tasks', label:'Task completion', val:taskPct, target:BENCHMARKS.tasks,
      good:`Reliable follow-through — ${tasksDone} of ${repTasks.length} tasks completed (${taskPct}%).`,
      opp:`${repTasks.length-tasksDone} open tasks are still pending (${taskPct}% completion).`,
      action:`Clear open tasks at the start of each day before new ones pile on top.`},
  ];

  if(!repTasks.length) metrics.pop(); // no tasks given: nothing to say about them
  const strengths = metrics.filter(m=>m.val>=m.target).sort((a,b)=>(b.val-b.target)-(a.val-a.target));
  const opportunities = metrics.filter(m=>m.val<m.target).sort((a,b)=>(a.val-a.target)-(b.val-b.target));
  if(overdue===0){ strengths.unshift({label:'Follow-up discipline', good:`Zero overdue follow-ups — nothing is falling through the cracks.`}); }
  else{ opportunities.unshift({label:'Overdue follow-ups', opp:`${overdue} follow-up${overdue===1?' is':'s are'} currently overdue.`, action:`Clear these first — overdue follow-ups are the easiest lost deals to prevent.`}); }

  let headline;
  if(strengths.length){
    const top = strengths[0];
    headline = `This period, ${rep}'s standout strength is ${top.label.toLowerCase()} — ${top.good.charAt(0).toLowerCase()+top.good.slice(1)}`;
  } else {
    headline = `This is a rebuilding period for ${rep}. The numbers below point to exactly where a small shift in focus will pay off fastest.`;
  }

  let trendHtml = '';
  if(prev){
    const visitDelta = prev.visits ? Math.round((s.visits-prev.visits)/prev.visits*100) : (s.visits>0?100:0);
    const revDelta = prev.revenue ? Math.round((s.revenue-prev.revenue)/prev.revenue*100) : (s.revenue>0?100:0);
    if(s.visits>0 || prev.visits>0){
      const dir = visitDelta>=0 ? 'up' : 'down';
      const arrow = visitDelta>=0 ? '▲' : '▼';
      trendHtml = `<div class="pr-trend ${dir}">${arrow} Visits ${dir} ${Math.abs(visitDelta)}% vs. the previous period · Sales ${revDelta>=0?'up':'down'} ${Math.abs(revDelta)}%</div>`;
    }
  }

  return {headline, strengths, opportunities, trendHtml};
}
function prKpiGrid(s){
  return `<div class="pr-kpi-grid">
    <div class="pr-kpi"><div class="n">${s.visits}</div><div class="l">Visits</div></div>
    <div class="pr-kpi"><div class="n">${money(s.revenue)}</div><div class="l">Sales</div></div>
    <div class="pr-kpi"><div class="n">${s.conversion}%</div><div class="l">Conversion</div></div>
    <div class="pr-kpi"><div class="n">${s.coveragePct}%</div><div class="l">Coverage</div></div>
  </div>`;
}
function renderRepReportSection(rep){
  const s = computeRepScore(rep);
  const prev = computePrevPeriodScore(rep);
  const n = buildNarrative(rep, s, prev);
  return `
  <div class="pr-rep-section">
    <div class="pr-rep-head">
      <div class="stamp">${esc(initials(rep))}</div>
      <div>
        <h2>${esc(rep)}</h2>
        <div class="sub">Sales Representative — ${periodLabel()}</div>
      </div>
    </div>
    ${prKpiGrid(s)}
    ${n.trendHtml}
    <div class="pr-headline">${n.headline}</div>

    <div class="pr-block-title">Strengths</div>
    ${n.strengths.length ? n.strengths.map(x=>`<div class="pr-list-item"><div class="pr-icon good">✓</div><div>${x.good}</div></div>`).join('') : `<div class="pr-list-item"><div class="pr-icon opp">!</div><div>No metric is above target yet this period — see growth opportunities below for where to focus.</div></div>`}

    <div class="pr-block-title">Growth opportunities</div>
    ${n.opportunities.length ? n.opportunities.map(x=>`<div class="pr-list-item"><div class="pr-icon opp">!</div><div>${x.opp}${x.action?`<div class="pr-action">→ ${x.action}</div>`:''}</div></div>`).join('') : `<div class="pr-list-item"><div class="pr-icon good">✓</div><div>Every tracked metric is at or above target this period — excellent, consistent work.</div></div>`}
  </div>`;
}
function renderProDoc(){
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-US',{weekday:'long', year:'numeric', month:'long', day:'numeric'});
  const repsToShow = currentUser.role==='supervisor' ? REPS : [currentUser.name];
  let teamBox = '';
  if(currentUser.role==='supervisor'){
    const base = reportVisitsBase();
    const totalVisits = base.length;
    const totalRevenue = base.reduce((s,v)=>s+(v.orderTotal||0),0);
    const totalOrders = base.filter(v=>v.orderTaken).length;
    const totalOverdue = clinics.filter(c=>c.cls!=='Closed' && followStatus(c.nextFollowUp)==='overdue').length;
    teamBox = `<div class="pr-team-box">
      <div class="kpi-grid">
        <div class="kpi"><div class="n">${totalVisits}</div><div class="l">Team Visits</div></div>
        <div class="kpi"><div class="n">${money(totalRevenue)}</div><div class="l">Team Sales</div></div>
        <div class="kpi"><div class="n">${totalOrders}</div><div class="l">Orders Taken</div></div>
        <div class="kpi"><div class="n">${totalOverdue}</div><div class="l">Overdue (Team)</div></div>
      </div>
    </div>`;
  }
  document.getElementById('prDoc').innerHTML = `
    <div class="pr-letterhead">
      <div class="brand">UltraMed</div>
      <h1>Field Performance Report</h1>
      <div class="meta">${periodLabel()} · Generated ${dateStr}</div>
    </div>
    ${teamBox}
    ${(()=>{
      const b = reportRangeBounds();
      const coach = UMCore.coachInsights({ erpMtd: erpMtdMap(),from:b.from, to:b.to, today:todayStr(),
        repFilter: currentUser.role==='supervisor' ? 'all' : currentUser.name,
        visits, clinics, targets: coachTargets(), dayPlans});
      const levLabel = {act:'DO NOW', watch:'WATCH', good:'WORKING'};
      const levColor = {act:'#C0392B', watch:'#B9770E', good:'#1E8449'};
      return `<div style="margin:18px 0;">
        <h2 style="font-size:15px; margin:0 0 8px;">Recommended actions</h2>
        ${coach.map(i=>`<div style="padding:8px 0; border-bottom:1px solid #eee; font-size:12.5px; line-height:1.55;">
          <strong>${i.icon} ${esc(i.title)}</strong>
          <span style="font-size:10px; font-weight:800; color:${levColor[i.level]}; letter-spacing:.05em;"> ${levLabel[i.level]}</span><br>
          ${esc(i.detail)}
        </div>`).join('')}
      </div>`;
    })()}
    ${(()=>{ // Top products discussed in this period — what the field is actually pitching
      const base = reportVisitsBase(); const counts = {};
      base.forEach(v=>(v.products||[]).forEach(pid=>{ counts[pid]=(counts[pid]||0)+1; }));
      const top = Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,6);
      return top.length?`<div style="margin:18px 0;">
        <h2 style="font-size:15px; margin:0 0 8px;">Top products discussed</h2>
        <table class="pr-tbl"><tr><th>Product</th><th>Times discussed</th></tr>
        ${top.map(([pid,n])=>`<tr><td>${esc(productName(pid))}</td><td>${n}</td></tr>`).join('')}</table>
      </div>`:'';
    })()}
    ${(()=>{ // ERP-verified figures when an imported sales period overlaps this report
      const b = reportRangeBounds();
      const p = erpPeriods().find(x=> b.from ? (x.to >= b.from && (!b.to || x.from <= b.to)) : true);
      if(!p) return '';
      const rec = UMCore.reconcileErp({rows: erpViewRows(p), visits, clinics, erpMap, repMap: p.repMap||{}, from: p.from, to: p.to});
      if(!rec.perRep.length) return '';
      return `<div style="margin:18px 0;">
        <h2 style="font-size:15px; margin:0 0 8px;">ERP-verified sales (${fmtDate(p.from)} – ${fmtDate(p.to)})</h2>
        <table class="pr-tbl"><tr><th>Rep</th><th>ERP net</th><th>Invoices</th><th>Returned</th><th>Visit→invoice link</th></tr>
        ${rec.perRep.map(r=>`<tr><td>${esc(r.rep)}</td><td>${money(r.erp.net)}</td><td>${r.erp.invoices}</td><td>${money(r.erp.returns)}</td><td>${r.linkagePct}%</td></tr>`).join('')}</table>
        <div style="color:#8a8a85; font-size:11.5px; margin-top:4px;">Source: EXceed ERP sales detail, reconciled against visits logged in UltraMed Field Ops.</div>
      </div>`;
    })()}
    ${repsToShow.map(renderRepReportSection).join('')}
    <div class="pr-footer">Prepared from live UltraMed Field Ops data · ${dateStr}</div>
  `;
}

// ---- REPORT FILE EXPORT: save & share without printing ----
// Collects the :root palette and every pr-/kpi-/stamp rule from the page's own
// stylesheet, so the exported file looks exactly like the on-screen document.
function collectReportCss(){
  let out = '';
  const want = sel => /\.pr|\.proreport|\.kpi|\.stamp/.test(sel) || sel.trim() === ':root';
  for(const sheet of document.styleSheets){
    let rules; try{ rules = sheet.cssRules; }catch(e){ continue; }
    if(!rules) continue;
    for(const r of rules){ if(r.selectorText && want(r.selectorText)) out += r.cssText + '\n'; }
  }
  return out;
}
function wrapReportDoc(title, bodyHtml){
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
body{margin:0; padding:0; background:#fff; color:#1A1A18; font-family:'Avenir Next','Segoe UI',system-ui,-apple-system,sans-serif; -webkit-print-color-adjust:exact; print-color-adjust:exact;}
${collectReportCss()}
.proreport{display:block; background:#fff;}
@media print{ .pr-doc{padding:0;} }
</style></head><body><div class="proreport active"><div class="pr-doc">${bodyHtml}</div></div></body></html>`;
}
function reportFileName(prefix){
  const b = reportRangeBounds();
  const range = b.from ? `${b.from}_to_${b.to || todayStr()}` : 'all-time';
  return `${prefix}-${range}-${reportLang.toUpperCase()}${reportFormat==='summary'?'-1page':''}.html`;
}
// ==== MASTER MANAGEMENT REPORT (bilingual EN/AR, full + one-pager) ====
let reportLang = 'en';       // 'en' | 'ar'
let reportFormat = 'full';   // 'full' | 'summary'

const REPORT_I18N = {
en: {
  title:'Field Performance Report', brandName:'UltraMed', confidential:'Confidential — for internal management use only',
  preparedBy:'Prepared by', generated:'Generated', period:'Period', team:'Whole team',
  s_exec:'Executive summary', s_chart:'Sales week by week', s_targets:'Targets & month-end forecast',
  s_brands:'Brand performance', s_recon:'Visits ↔ invoices reconciliation', s_returns:'Returns analysis',
  s_coverage:'Field coverage', s_reco:'Recommendations', s_plan:'Plan for the coming period',
  rep:'Rep', target:'Target', achieved:'Achieved', pace:'Pace', forecast:'Month-end forecast', status:'Status',
  st_hit:'Target achieved', st_on:'On pace', st_behind:'Behind', brandCol:'Brand', invoiced:'Invoiced', ach:'Ach.',
  officialNote:'Achieved figures are the official DSR numbers where available; otherwise ERP invoices.',
  linkage:'Visit→invoice linkage', matched:'Visited & invoiced', pipeline:'Visited, awaiting invoice',
  noVisit:'Invoiced with no logged visit', retTotal:'Total returned', retCount:'return lines',
  s_foc:'Free goods — deal bonuses & samples', s_activity:'Team activity — field & contact',
  focItemsGiven:'Items given', focUnits:'units', focValueLbl:'Value at gross price',
  focDealHead:'Deal bonuses (buy X, get Y free)', focSampleHead:'Samples & marketing (no sale attached)',
  focDealExplain:'Free units that were part of a paid invoice — the customer bought, and these came with the deal. A cost of the sale, not a giveaway.',
  focSampleExplain:'Free units on an all-free document or under a marketing brand — a marketing investment given without a sale.',
  focNoDeal:'No deal bonuses in this period.', focNoSample:'No samples or marketing goods in this period.',
  colCalls:'Calls / contact', colFollowOrders:'Orders logged (follow-up)', colErpSales:'Sales (ERP)',
  capActivity:(w)=>`Every rep's field work in ${w}: real visits, phone/remote contact, doctors met, and orders they logged for follow-up. Sales come only from the uploaded ERP files.`,
  actNote:'“Orders logged” is what reps note during a visit for follow-up — it is NOT the sales figure. Official sales are the “Sales (ERP)” column, from the files the supervisor uploads.',
  execNoErp:'No ERP/DSR sales file has been uploaded for this period yet — sales figures below await the upload. Field activity is shown in full.',
  awaitErp:'awaiting ERP upload', st_await:'Awaiting ERP', kAwaitErp:'Sales — awaiting ERP',
  focTotal:'Given out free',
  focNote:'Lines filed under a Marketing brand/account, plus invoice lines shipped with quantity but zero net (bonus goods).',
  colClinic:'Clinic / customer', colProduct:'Product', colDate:'Date', colQty:'Qty', colValue:'Value',
  colReason:'Justification', colModel:'Working model',
  s_buyers:'Accounts with & without sales', boughtLbl:'Accounts that bought', notBoughtLbl:'No sales yet', colInv:'Invoices',
  capTargets:'Official monthly target vs achieved sales for each rep, with pace and month-end forecast.',
  capBuyers:(w)=>`Every account with at least one invoice in the sales files — ${w}.`,
  capNonBuyers:(w)=>`Active accounts with no invoice yet — ${w} — with the working model and the reason recorded per clinic.`,
  thisMonth:'this month', lastFileMonth:(m)=>`${m} (no sales file for this month yet)`,
  buyersRecon:(a,b,c,t)=>`Month's sales: clinics ${a} + online / channels ${b} + ignored accounts ${c} = ${t}. Online / channel and ignored accounts count for the salesman who issued them; they are not in the clinic lists.`,
  buyersPeople:(list)=>`By person: ${list}.`, notInTargets:'not in the targets table',
  capRetDetail:(w)=>`Each returned item in the period ${w}: which clinic returned it, when, its value, and the recorded justification.`,
  capRetBrand:'Total returned value grouped by brand (top 5).',
  capRetCust:'Total returned value grouped by clinic (top 5).',
  capFoc:(w)=>`Goods issued without revenue in the period ${w} — marketing-brand lines and zero-net bonus lines — with the clinic that received them and the justification.`,
  capRecon:'How well the logged visits explain the invoices: matched sales, visits awaiting an invoice, and invoices with no logged visit.',
  capCov:(w)=>`Every active clinic NOT visited between ${w}, with its last visit ever and why it needs attention.`,
  retValueCol:'Returned value', contLabel:'(continued)', colType:'Type',
  focDealLbl:'Bonus within deals', focSampleLbl:'Samples & marketing',
  focDealPill:'Deal bonus', focSamplePill:'Sample',
  rxModel:'Prescription model', directModel:'Direct sales', reasonedLbl:'Reasons recorded',
  buyersNote:'Prescription-model clinics create pharmacy demand even without direct invoices — a recorded reason turns every quiet account into a plan, not a problem.',
  byBrand:'By brand', byCustomer:'By customer', covered:'Clinics covered', needVisit:'Not visited this period',
  covRecon:(v,n,t)=>`${v} visited + ${n} not visited = ${t} active clinics — every clinic is accounted for.`,
  covLast:'Last visit', covWhy:'Priority', covNever:'never',
  covReason:{'overdue':'Follow-up overdue','due-today':'Follow-up due today','missed-plan':'Planned but missed','never-visited':'Never visited','dormant':'Quiet 30+ days','due-soon':'Follow-up this week','not-covered':'Not in this window'},
  overdue:'Overdue follow-ups', doNow:'Immediate action', watch:'Monitor', working:'Performing well',
  planIntro:'Auto-drafted from the most urgent findings — edit in the meeting and assign owners:',
  noData:'No data available for this period.', kd:'KD', week:'Week', total:'Total',
  kVisits:'Field visits', kSales:'Achieved sales', ofTarget:'of target', kSalesLogged:'Orders logged in the app', kCoverage:'Coverage', kReturns:'Returned', retDocs:'return invoices', kContacts:'Contacts seen',
  execClosed:(ach,goal,pct)=>`The month closed at <b>${ach}</b> of the <b>${goal}</b> target (<b>${pct}%</b>).`,
  execTeam:(ach,goal,pct,fc)=>`The team has delivered <b>${ach}</b> of the <b>${goal}</b> monthly target (<b>${pct}%</b>). At the current pace the month is projected to close at <b>${fc}</b>.`,
  execStar:(rep,amt)=>`Standout performer: <b>${rep}</b> with ${amt}.`,
  execRisk:(txt)=>`Main risk to address: ${txt}`,
},
ar: {
  title:'تقرير الأداء الميداني', brandName:'ألترا ميد — UltraMed', confidential:'سرّي — للاستخدام الإداري الداخلي فقط',
  preparedBy:'إعداد', generated:'تاريخ الإصدار', period:'الفترة', team:'كامل الفريق',
  s_exec:'الملخص التنفيذي', s_chart:'المبيعات أسبوعاً بأسبوع', s_targets:'الأهداف وتوقع نهاية الشهر',
  s_brands:'أداء البراندات', s_recon:'مطابقة الزيارات مع الفواتير', s_returns:'تحليل المرتجعات',
  s_coverage:'التغطية الميدانية', s_reco:'التوصيات', s_plan:'خطة الفترة القادمة',
  rep:'المندوبة', target:'الهدف', achieved:'المحقق', pace:'الوتيرة', forecast:'توقع نهاية الشهر', status:'الحالة',
  st_hit:'تم تحقيق الهدف', st_on:'ضمن الوتيرة', st_behind:'دون الوتيرة', brandCol:'البراند', invoiced:'المفوتر', ach:'التحقيق',
  officialNote:'أرقام المحقق هي الأرقام الرسمية من ملف DSR حيثما توفرت، وإلا فمن فواتير ERP.',
  linkage:'ربط الزيارات بالفواتير', matched:'زارت وفوترت', pipeline:'زارت وتنتظر الفاتورة',
  noVisit:'فواتير بدون زيارة مسجلة', retTotal:'إجمالي المرتجع', retCount:'سطر مرتجعات',
  s_foc:'البضاعة المجانية — بونص الصفقات والعينات', s_activity:'نشاط الفريق — الميداني والتواصل',
  focItemsGiven:'الكمية الموزعة', focUnits:'وحدة', focValueLbl:'قيمتها بسعر البيع',
  focDealHead:'بونص الصفقات (اشترِ X واحصل على Y مجاناً)', focSampleHead:'عينات وماركتنغ (بلا بيع مرتبط)',
  focDealExplain:'وحدات مجانية ضمن فاتورة مدفوعة — العميل اشترى، وهذه جاءت مع الصفقة. تكلفة بيع، وليست هدية.',
  focSampleExplain:'وحدات مجانية على مستند كله مجاني أو تحت براند الماركتنغ — استثمار تسويقي دون بيع مقابل.',
  focNoDeal:'لا بونص صفقات في هذه الفترة.', focNoSample:'لا عينات أو بضاعة ماركتنغ في هذه الفترة.',
  colCalls:'مكالمات / تواصل', colFollowOrders:'أوردرات مسجّلة (متابعة)', colErpSales:'المبيعات (ERP)',
  capActivity:(w)=>`عمل كل مندوبة الميداني في ${w}: الزيارات الفعلية، التواصل الهاتفي، الأطباء المقابَلون، والأوردرات المسجّلة للمتابعة. المبيعات من ملفات ERP المرفوعة فقط.`,
  actNote:'«الأوردرات المسجّلة» هي ما تدوّنه المندوبة أثناء الزيارة لغرض المتابعة — وهي ليست رقم المبيعات. المبيعات الرسمية في عمود «المبيعات (ERP)» من الملفات التي يرفعها المشرف.',
  execNoErp:'لم يُرفع ملف مبيعات ERP/DSR لهذه الفترة بعد — أرقام المبيعات أدناه بانتظار الرفع. النشاط الميداني معروض بالكامل.',
  awaitErp:'بانتظار رفع ERP', st_await:'بانتظار ERP', kAwaitErp:'المبيعات — بانتظار ERP',
  focTotal:'الكمية الموزعة مجاناً',
  focNote:'السطور المسجلة تحت براند/حساب الماركتنغ، وسطور الفواتير التي خرجت بكمية وصافي صفر (بضاعة مجانية).',
  colClinic:'العيادة / العميل', colProduct:'المنتج', colDate:'التاريخ', colQty:'الكمية', colValue:'القيمة',
  colReason:'المبرر / السبب', colModel:'طريقة التعامل',
  s_buyers:'الحسابات المشترية وغير المشترية', boughtLbl:'حسابات اشترت', notBoughtLbl:'بدون مبيعات بعد', colInv:'عدد الفواتير',
  capTargets:'الهدف الشهري الرسمي مقابل المبيعات المحققة لكل مندوبة، مع الوتيرة وتوقع نهاية الشهر.',
  capBuyers:(w)=>`كل حساب لديه فاتورة واحدة على الأقل في ملفات المبيعات — ${w}.`,
  capNonBuyers:(w)=>`الحسابات النشطة بلا فواتير بعد — ${w} — مع طريقة التعامل والسبب المسجل لكل عيادة.`,
  thisMonth:'هذا الشهر', lastFileMonth:(m)=>`${m} (لا يوجد ملف مبيعات لهذا الشهر بعد)`,
  buyersRecon:(a,b,c,t)=>`مبيعات الشهر: العيادات ${a} + أونلاين / قنوات ${b} + حسابات متجاهَلة ${c} = ${t}. حسابات الأونلاين / القنوات والحسابات المتجاهَلة تُحسب لمن أصدر فاتورتها، ولا تظهر في قوائم العيادات.`,
  buyersPeople:(list)=>`حسب الشخص: ${list}.`, notInTargets:'غير مدرج في جدول الأهداف',
  capRetDetail:(w)=>`كل صنف مرتجع في الفترة ${w}: العيادة التي أرجعته، التاريخ، القيمة، والمبرر المسجل.`,
  capRetBrand:'إجمالي قيمة المرتجعات حسب البراند (أعلى 5).',
  capRetCust:'إجمالي قيمة المرتجعات حسب العيادة (أعلى 5).',
  capFoc:(w)=>`البضاعة الصادرة دون إيراد في الفترة ${w} — سطور براند الماركتنغ والبونص بصافي صفر — مع العيادة المستلمة والمبرر.`,
  capRecon:'مدى تفسير الزيارات المسجلة للفواتير: مبيعات مطابقة، زيارات تنتظر فاتورة، وفواتير بلا زيارة مسجلة.',
  capCov:(w)=>`كل عيادة نشطة لم تُزَر بين ${w}، مع آخر زيارة لها على الإطلاق وسبب حاجتها للمتابعة.`,
  retValueCol:'قيمة المرتجع', contLabel:'(تكملة)', colType:'النوع',
  focDealLbl:'بونص ضمن صفقات', focSampleLbl:'عينات وماركتنغ',
  focDealPill:'بونص صفقة', focSamplePill:'عينة',
  rxModel:'نظام وصفات ℞', directModel:'بيع مباشر', reasonedLbl:'أسباب مسجلة',
  buyersNote:'عيادات نظام الوصفات تصنع طلباً في الصيدليات حتى بدون فواتير مباشرة — وتسجيل السبب يحوّل كل حساب هادئ إلى خطة عمل، لا مشكلة.',
  byBrand:'حسب البراند', byCustomer:'حسب العميل', covered:'عيادات مغطاة', needVisit:'لم تُزَر هذه الفترة',
  covRecon:(v,n,t)=>`${v} مُزارة + ${n} غير مُزارة = ${t} عيادة نشطة — كل عيادة محسوبة.`,
  covLast:'آخر زيارة', covWhy:'الأولوية', covNever:'لم تُزَر أبداً',
  covReason:{'overdue':'متابعة متأخرة','due-today':'متابعة اليوم','missed-plan':'مخططة ولم تتم','never-visited':'لم تُزَر أبداً','dormant':'هادئة +30 يوم','due-soon':'متابعة هذا الأسبوع','not-covered':'خارج هذه الفترة'},
  overdue:'متابعات متأخرة', doNow:'أولوية فورية', watch:'قيد المتابعة', working:'أداء جيد',
  planIntro:'مسودة آلية من أكثر النتائج إلحاحاً — تُناقش في الاجتماع ويُحدد مسؤول لكل بند:',
  noData:'لا تتوفر بيانات لهذه الفترة.', kd:'د.ك', week:'الأسبوع', total:'الإجمالي',
  kVisits:'زيارات ميدانية', kSales:'المبيعات المحققة', ofTarget:'من التارغت', kSalesLogged:'الطلبات المسجّلة بالتطبيق', kCoverage:'التغطية', kReturns:'المرتجع', retDocs:'فاتورة مرتجع', kContacts:'جهات اتصال',
  execClosed:(ach,goal,pct)=>`أقفل الشهر على <b>${ach}</b> من تارقت <b>${goal}</b> (بنسبة <b>${pct}%</b>).`,
  execTeam:(ach,goal,pct,fc)=>`حقق الفريق <b>${ach}</b> من الهدف الشهري البالغ <b>${goal}</b> (بنسبة <b>${pct}%</b>). وبالوتيرة الحالية يُتوقع إقفال الشهر عند <b>${fc}</b>.`,
  execStar:(rep,amt)=>`الأداء الأبرز: <b>${rep}</b> بمبيعات ${amt}.`,
  execRisk:(txt)=>`أهم خطر يجب معالجته: ${txt}`,
},
};
function mrMoney(n, lang){
  const v = UMCore.groupThousands((Math.round((n||0)*1000)/1000).toFixed(3));   // grouped, as every screen writes an amount
  return lang==='ar' ? `<span class="num">${v}</span> د.ك` : `${v} KD`;
}
// Localized coach sentences rebuilt from each insight's structured data.
// Administrative register on purpose: recommendations are phrased impersonally
// (يُوصى بـ / يُقترح) with no gendered or direct-address imperatives, so the
// report reads professionally in front of management.
const AR_COACH = {
  followups: d=>`${d.count} متابعة متأخرة (${(d.names||[]).join('، ')}) — يُوصى بجدولتها أولاً؛ الزيارة الموعودة أقرب فرصة بيع.`,
  dormant: d=>`${d.count} عيادة مهمة بلا نشاط لأكثر من 30 يوماً (${(d.names||[]).join('، ')}) — يُوصى بإدراجها في خطة الأسبوع.`,
  missed: d=>`${d.count} زيارة مخططة لم تُنفَّذ خلال آخر أسبوعين — يُوصى بإعادة جدولتها.`,
  target: d=> d.state==='hit' ? `${d.rep}: تم تحقيق الهدف الشهري (${UMCore.groupThousands(d.mtd.toFixed(3))} من ${UMCore.groupThousands(d.goal.toFixed(3))} د.ك) — فرصة مناسبة للتوسع في منتجات جديدة.`
    : d.state==='behind' ? `${d.rep}: الإنجاز دون الهدف (${UMCore.groupThousands(d.mtd.toFixed(3))} من ${UMCore.groupThousands(d.goal.toFixed(3))} د.ك) — المطلوب ≈${UMCore.groupThousands(String(d.perDay))} د.ك يومياً لبقية ${d.daysLeft} يوماً.`
    : `${d.rep}: الأداء ضمن وتيرة الهدف (${UMCore.groupThousands(d.mtd.toFixed(3))} من ${UMCore.groupThousands(d.goal.toFixed(3))} د.ك) — يُوصى بالحفاظ على الإيقاع الحالي.`,
  conversion: d=> d.state==='low' ? `نسبة التحويل منخفضة: ${d.pct}% فقط من الزيارات تنتهي بطلب — يُوصى بمراجعة أدلة البيع وطرح الطلب قبل مغادرة العيادة.`
    : `نسبة تحويل قوية: ${d.pct}% من الزيارات بطلب — التوسع في عدد الزيارات هو أسرع مسار للنمو.`,
  contacts: d=> d.state==='low' ? `متوسط ${d.perVisit} جهة اتصال للزيارة — يُوصى باستهداف طبيبين أو أكثر في كل عيادة؛ كل طبيب إضافي عميل محتمل دون تكلفة.`
    : `تغطية ممتازة: ${d.perVisit} جهة اتصال في الزيارة الواحدة.`,
  stuck: d=>`${d.count} عيادة تمت زيارتها 3 مرات أو أكثر دون أي طلب (${(d.names||[]).join('، ')}) — يُوصى بتغيير أسلوب العرض أو ترتيب زيارة مشتركة.`,
  concentration: d=>`${d.share}% من المبيعات من عميل واحد (${d.name}) — يُوصى بتنمية 2–3 حسابات إضافية لتوزيع المخاطر.`,
  jointcoach: d=>`${d.top} بنسبة إغلاق ${d.topPct}% مقابل ${d.lowPct}% لدى ${d.low} — يُوصى بترتيب زيارات مشتركة لنقل الخبرة مباشرة.`,
  allgood: ()=>`لا مؤشرات خطر في هذه الفترة — يُوصى بالحفاظ على الإيقاع الحالي مع زيادة عدد الزيارات وجهات الاتصال.`,
};
function mrCoachText(i, lang){
  if(lang !== 'ar') return i.title + (i.detail ? ' — ' + i.detail : '');
  const k = i.key && i.key.indexOf('target-') === 0 ? 'target' : i.key;
  const f = AR_COACH[k];
  return f ? f(i.data || {}) : (i.title + (i.detail ? ' — ' + i.detail : ''));
}
const MASTER_REPORT_CSS = `
.mr-doc{max-width:780px; margin:0 auto; padding:26px 26px 60px; background:#fff; color:#1C231E;
  font-family:'Avenir Next','Segoe UI','SF Arabic','Noto Kufi Arabic',Tahoma,system-ui,sans-serif; font-size:13.5px; line-height:1.7;}
.mr-doc .num{direction:ltr; unicode-bidi:embed;}
.mr-doc.mr-pdf{padding:0; max-width:none;}
.mr-block{margin:0 0 24px;}
.mr-brandbar{display:flex; align-items:center; justify-content:space-between; gap:14px; padding:2px 4px 12px;}
.mr-brandbar img{height:34px; width:auto;}
.mr-brandbar .tb{font-size:10px; font-weight:800; letter-spacing:.18em; color:#0B3D22;}
.mr-cover{background:linear-gradient(135deg,#0B3D22 0%,#11512E 55%,#17663A 100%); color:#fff;
  border-radius:16px; padding:30px 26px 20px; text-align:center; margin:0 0 26px;}
.mr-cover .b{font-size:11.5px; font-weight:800; letter-spacing:.18em; text-transform:uppercase; color:#9FD8B4;}
.mr-cover h1{font-family:Georgia,'Times New Roman',serif; font-size:29px; margin:8px 0 6px; color:#fff;}
.mr-cover .meta{color:#CFE7D6; font-size:12.5px;}
.mr-cover-kpis{display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin-top:18px;}
@media (max-width:560px){ .mr-cover-kpis{grid-template-columns:repeat(2,1fr);} .mr-kpis{grid-template-columns:repeat(2,1fr);} }
.mr-cover-kpis .ck{background:rgba(255,255,255,.13); border:1px solid rgba(255,255,255,.16); border-radius:11px; padding:10px 6px;}
.mr-cover-kpis .n{font-size:15.5px; font-weight:800; color:#fff; white-space:nowrap;}
.mr-cover-kpis .l{font-size:10px; color:#CFE7D6; margin-top:2px; line-height:1.35;}
.mr-conf{font-size:10px; color:#9CC7AA; letter-spacing:.06em; margin-top:14px; text-transform:uppercase;}
.mr-sec{margin:0 0 10px; display:flex; align-items:center; gap:10px; border-bottom:2px solid #E3EBE4; padding-bottom:7px; page-break-after:avoid; break-after:avoid;}
.mr-sec .no{font-family:Georgia,serif; font-size:12.5px; color:#fff; background:#0B3D22; font-weight:700;
  min-width:24px; height:24px; line-height:24px; text-align:center; border-radius:7px; flex-shrink:0;}
.mr-sec h2{font-family:Georgia,serif; font-size:17.5px; margin:0; color:#12241A;}
.mr-exec{background:#F4F7F4; border-inline-start:4px solid #0B3D22; border-radius:8px; padding:14px 18px; font-size:14px;}
.mr-tbl{width:100%; border-collapse:collapse; font-size:12.5px; margin:8px 0 4px;}
.mr-tbl th{background:#0B3D22; color:#EAF3EC; font-weight:700; text-align:start; padding:8px 10px; border:1px solid #0B3D22; font-size:11.5px; line-height:1.45;}
.mr-tbl td{padding:7px 10px; border:1px solid #E7EBE7; vertical-align:top;}
.mr-tbl tbody tr:nth-child(even) td{background:#F5F8F5;}
.mr-tbl thead{display:table-header-group;}
.mr-pill{display:inline-block; border-radius:999px; padding:1px 10px; font-size:11px; font-weight:700; white-space:nowrap;}
.mr-pill.g{background:#DFF1E4; color:#186A3B;} .mr-pill.o{background:#FBEDD3; color:#8A5A00;} .mr-pill.r{background:#FADDD7; color:#A93226;}
.mr-note{color:#7C877E; font-size:11.5px; margin:4px 0 0;}
.mr-cap{color:#41564A; font-size:11.5px; font-weight:600; margin:10px 0 2px; padding-inline-start:8px; border-inline-start:3px solid #9FD8B4;}
.mr-reco{border:1px solid #E7EBE7; border-radius:10px; padding:10px 14px; margin-bottom:8px; font-size:13px; background:#FDFEFD;}
.mr-reco.act{border-inline-start:4px solid #C0392B;} .mr-reco.watch{border-inline-start:4px solid #B9770E;} .mr-reco.good{border-inline-start:4px solid #1E8449;}
.mr-reco .lv{font-size:10px; font-weight:800; letter-spacing:.06em; text-transform:uppercase;}
.mr-reco.act .lv{color:#C0392B;} .mr-reco.watch .lv{color:#B9770E;} .mr-reco.good .lv{color:#1E8449;}
.mr-plan li{margin-bottom:7px;}
.mr-chart{direction:ltr;}
.mr-kpis{display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin:10px 0;}
.mr-kpi{background:#F4F7F4; border-radius:10px; padding:12px 8px; text-align:center; border:1px solid #E3EBE4;}
.mr-kpi .n{font-size:18px; font-weight:800; color:#0B3D22;}
.mr-kpi .l{font-size:10.5px; color:#6E7A70; margin-top:2px;}
.mr-foot{margin-top:30px; border-top:2px solid #0B3D22; padding-top:10px; color:#8A948C; font-size:11px; display:flex; justify-content:space-between; gap:10px;}
h3.mr-rep{font-size:14px; margin:12px 0 4px;}
@media print{
  @page{size:A4; margin:12mm;}
  .mr-doc{padding:0; max-width:none;}
  .mr-block{break-inside:avoid; page-break-inside:avoid;}
  .mr-block.long{break-inside:auto; page-break-inside:auto;}
  .mr-sec{page-break-after:avoid;}
  .mr-tbl tr{break-inside:avoid; page-break-inside:avoid;}
  .mr-cover{border-radius:12px; -webkit-print-color-adjust:exact; print-color-adjust:exact;}
}
`;
function mrChartSvg(trend, lang){
  if(!trend.length) return '';
  const repsList = [...new Set(trend.flatMap(w=>Object.keys(w.byRep)))].sort();
  if(!repsList.length) return '';
  const colors = ['#0B3D22','#C98A1E','#5E5CE6','#A93226'];
  const W=660, H=230, padL=46, padB=34, padT=16;
  const max = Math.max(1, ...trend.map(w=>Math.max(...repsList.map(r=>w.byRep[r]||0))));
  const iw = (W-padL-10)/trend.length;
  const bw = Math.min(26, (iw-14)/repsList.length);
  let bars='', labels='', grid='';
  for(let g=0; g<=3; g++){
    const val = max*g/3, y = H-padB-(H-padB-padT)*g/3;
    grid += `<line x1="${padL}" y1="${y}" x2="${W-6}" y2="${y}" stroke="#E7EBE7"/>`+
      `<text x="${padL-6}" y="${y+4}" font-size="9" fill="#8A948C" text-anchor="end">${Math.round(val)}</text>`;
  }
  trend.forEach((w,i)=>{
    const x0 = padL + i*iw + (iw - bw*repsList.length)/2;
    repsList.forEach((r,j)=>{
      const v = w.byRep[r]||0;
      const h = Math.max(0, (H-padB-padT)*v/max);
      bars += `<rect x="${x0+j*bw}" y="${H-padB-h}" width="${bw-3}" height="${h}" rx="2" fill="${colors[j%colors.length]}"/>`;
    });
    const lbl = w.from.slice(8,10)+'/'+w.from.slice(5,7);
    labels += `<text x="${padL+i*iw+iw/2}" y="${H-padB+14}" font-size="9.5" fill="#6E7A70" text-anchor="middle">${lbl}</text>`;
  });
  const legend = repsList.map((r,j)=>`<rect x="${padL+j*110}" y="${H-10}" width="9" height="9" rx="2" fill="${colors[j%colors.length]}"/><text x="${padL+j*110+13}" y="${H-2}" font-size="10" fill="#3C4A40">${esc(r)}</text>`).join('');
  return `<div class="mr-chart"><svg viewBox="0 0 ${W} ${H+6}" style="width:100%; height:auto;">${grid}${bars}${labels}${legend}</svg></div>`;
}
function buildMasterReportBody(lang, format){
  const mtd = erpMtdMap(); // the month's lines of everyone, once for the whole report (each figure worked them out again, v126 speed)
  const L = REPORT_I18N[lang] || REPORT_I18N.en;
  const rtl = lang === 'ar';
  const b = reportRangeBounds();
  const today = todayStr();
  const RM = reportMonthData(mtd); // the month this report's targets, sales and brands belong to
  const m = getMonthDates(RM.today);
  const daysInMonth = m.length;
  const repFilter = currentUser.role === 'supervisor' ? reportRepFilter : currentUser.name;
  const repsList = repFilter === 'all' ? REPS.slice() : [repFilter];
  // Per-rep sales files live as SEPARATE overlapping periods (Mariam's and
  // Renova's uploads), so every period touching the range must be merged —
  // picking one period silently dropped the other rep's invoices from the
  // whole report. Import-time overlap absorption already dedupes rows per
  // salesman, so concatenating here cannot double-count.
  const ps = erpPeriods().filter(x => b.from ? (x.to >= b.from && (!b.to || x.from <= b.to)) : true);
  const repMapAll = {};
  let allRows = [];
  ps.forEach(x => { Object.assign(repMapAll, x.repMap || {}); allRows = allRows.concat(erpViewRows(x)); });
  // Canonical sales set — the SAME rule every other figure uses, so the cover
  // headline, returns, FOC, and trend all agree with the buyers list and the
  // per-rep month-to-date numbers:
  //   • territory attribution (sales credited to the clinic's owner rep, not
  //     whoever's name is on the invoice), and
  //   • clinic sales only (online/channel accounts and supervisor-ignored
  //     customers excluded).
  // The old salesman-based sum over raw rows double-counted channel revenue and
  // mis-credited territory sales, so the big cover number came out too high.
  const match = erpMatchFn();
  const rows = allRows.filter(r => {
    if(!UMCore.inRange(r.date, b.from, b.to)) return false;
    const mc = match((r.customer||'').trim());
    if(mc.ignored || mc.channel) return false;
    const rrep = UMCore.erpRowRep(r, clinics, erpMap, repMapAll, match);
    if(!rrep) return false;
    if(repFilter !== 'all' && rrep !== repFilter) return false;
    return true;
  });
  const psFrom = ps.length ? ps.map(x=>x.from).sort()[0] : null;
  const psTo = ps.length ? ps.map(x=>x.to).sort().slice(-1)[0] : null;
  // Reconcile over the REPORT window (clamped to the uploaded data span), so
  // the linkage table matches the period in the header and every other section.
  const recFrom = b.from ? (psFrom && psFrom > b.from ? psFrom : b.from) : psFrom;
  const recTo = b.to ? (psTo && psTo < b.to ? psTo : b.to) : psTo;
  const rec = ps.length ? UMCore.reconcileErp({rows: allRows, visits, clinics, erpMap, repMap: repMapAll, from: recFrom, to: recTo, isExchange: isExchangeLine}) : null;
  const trend = ps.length ? UMCore.erpWeeklyTrend(rows, repMapAll) : [];
  const coach = UMCore.coachInsights({ erpMtd: mtd,from: b.from, to: b.to, today, repFilter, visits, clinics, targets: coachTargets(mtd), dayPlans});
  const cov = UMCore.clinicCoverage({from: b.from || m[0], to: b.to || today, today, repFilter, visits, clinics, dayPlans});
  const returns = UMCore.returnsAnalysis(rows, {clinics, erpMap, isExchange: isExchangeLine}); // branches unified; exchanges excluded
  const dateStr = new Date().toLocaleDateString(rtl ? 'ar' : 'en-US', {year:'numeric', month:'long', day:'numeric'});
  const AR_PERIODS = {'This Week':'هذا الأسبوع','This Month':'هذا الشهر','This Quarter':'هذا الربع','All Time':'كل الفترة'};
  const periodTxt = rtl ? (AR_PERIODS[periodLabel()] || periodLabel()) : periodLabel();
  // Every table carries a caption saying exactly WHAT it shows and for WHICH
  // dates — a table that continues onto another PDF page must still be
  // identifiable on its own.
  const winTxt = (b.from || b.to) ? `${b.from?fmtDate(b.from):'…'} – ${b.to?fmtDate(b.to):fmtDate(today)}` : (rtl?'كل الفترة':'all time');
  const cap = t => `<div class="mr-cap">${t}</div>`;
  let secNo = 0;
  // Each numbered section renders as a self-contained .mr-block so both the
  // PDF paginator and the browser's print engine keep a heading glued to its
  // content instead of splitting them across pages.
  const secHead = (title) => `<div class="mr-sec"><span class="no">${(++secNo)}</span><h2>${title}</h2></div>`;
  const block = (title, inner, cls) => `<section class="mr-block${cls?' '+cls:''}">${secHead(title)}${inner}</section>`;
  const contBlock = (inner) => `<section class="mr-block">${inner}</section>`;

  // Per-rep target math, shared by exec summary and the targets table.
  const tstats = repsList.map(rep => {
    const t = RM.targets[rep] || {};
    if(!(t.revenue > 0)) return null;
    const bm = RM.of(rep);
    if(bm.basis !== 'erp') return { rep, goal: t.revenue, ach: null, src: null, fc: null, pace: null, state: 'nodata' };
    // Pace/forecast run on WORKING days (Sun–Thu) at the winning source's
    // as-of day, so a mid-month upload isn't measured against the calendar.
    const mStart = RM.today.slice(0,7) + '-01';
    const monthEnd = RM.today.slice(0,7) + '-' + String(daysInMonth).padStart(2,'0');
    const totalWork = UMCore.workingDaysBetween(mStart, monthEnd);
    const worked = Math.max(1, RM.past ? totalWork : UMCore.workingDaysBetween(mStart, bm.asOf || today)); // a month that is over closed at its figure;
    const fc = Math.round(bm.amount / worked * totalWork * 1000) / 1000;
    // the one pace rule (UMCore.paceOf): judged on the exact value, its percentage cut to a whole one on its word's side
    // (89.7 % prints 89 % and Behind — until the alerts review this table rounded first: 90 % and On pace)
    const P = typeof UMCore.paceOf === 'function' ? UMCore.paceOf(bm.amount, t.revenue, worked, totalWork) : null;
    const pace = P ? P.pct : Math.floor(bm.amount / (t.revenue * worked / totalWork) * 100);
    const state = bm.amount >= t.revenue ? 'hit' : P ? (P.state === 'behind' ? 'behind' : 'on') : pace >= 90 ? 'on' : 'behind';
    return { rep, goal: t.revenue, ach: bm.amount, src: bm.src, asOf: bm.asOf || null, fc, pace, state };
  }).filter(Boolean);

  // Team sums across every rep in scope — the report must always show the
  // COMBINED number for both reps, not just per-rep lines.
  const goalSum = tstats.reduce((s,x)=>s+x.goal,0), achSum = tstats.reduce((s,x)=>s+(x.ach||0),0), fcSum = tstats.reduce((s,x)=>s+(x.fc||0),0);
  const anyOfficial = tstats.some(x=>x.ach!=null);
  // the team's pace by the same rule (paceFor — the Today card's Team line): the sums to the latest day the people's
  // files reach. (Until 17 Nov the Total row's Pace column carried the % of the target instead.)
  const teamP = anyOfficial ? paceFor(achSum, goalSum, RM.past ? RM.today : tstats.reduce((m, x) => x.ach != null && x.asOf && (!m || x.asOf > m) ? x.asOf : m, null)) : null;

  // 1 — executive summary
  let exec = '';
  if(tstats.length && anyOfficial){
    exec += `<p style="margin:0 0 6px;">${(RM.past ? L.execClosed : L.execTeam)(mrMoney(achSum,lang), mrMoney(goalSum,lang), goalSum?Math.round(achSum/goalSum*100):0, mrMoney(fcSum,lang))}</p>`;
    const star = tstats.slice().filter(x=>x.ach!=null).sort((a,b)=>b.ach-a.ach)[0];
    if(star && star.ach > 0) exec += `<p style="margin:0 0 6px;">${L.execStar(esc(star.rep), mrMoney(star.ach,lang))}</p>`;
  } else if(tstats.length){
    exec += `<p style="margin:0 0 6px;">${L.execNoErp}</p>`;
  }
  const risk = coach.find(i=>i.level==='act');
  if(risk) exec += `<p style="margin:0;">${L.execRisk(esc(mrCoachText(risk, lang)))}</p>`;
  if(!exec) exec = `<p style="margin:0;">${L.noData}</p>`;

  const targetsTbl = tstats.length ? `${cap(L.capTargets)}<table class="mr-tbl"><thead><tr><th>${L.rep}</th><th>${L.target}</th><th>${L.achieved}</th><th>${L.pace}</th><th>${L.forecast}</th><th>${L.status}</th></tr></thead><tbody>
    ${tstats.map(x=>x.ach==null
      ? `<tr><td><b>${esc(x.rep)}</b></td><td>${mrMoney(x.goal,lang)}</td><td colspan="3"><span class="mr-note">${L.awaitErp}</span></td><td><span class="mr-pill o">${L.st_await}</span></td></tr>`
      : `<tr><td><b>${esc(x.rep)}</b></td><td>${mrMoney(x.goal,lang)}</td><td>${mrMoney(x.ach,lang)} <span class="mr-note num">${esc(x.src||'')}</span></td><td><span class="num">${x.pace}%</span></td><td>${mrMoney(x.fc,lang)}</td>
      <td><span class="mr-pill ${x.state==='hit'?'g':x.state==='on'?'g':'r'}">${x.state==='hit'?L.st_hit:x.state==='on'?L.st_on:L.st_behind}</span></td></tr>`).join('')}
    ${tstats.length>1&&anyOfficial?`<tr style="border-top:2px solid #022917;"><td><b>${L.total}</b></td><td><b>${mrMoney(goalSum,lang)}</b></td><td><b>${mrMoney(achSum,lang)}</b></td><td><span class="num"><b>${teamP && teamP.pct != null ? teamP.pct + '%' : '—'}</b></span></td><td><b>${mrMoney(fcSum,lang)}</b></td><td>${teamP ? `<span class="mr-pill ${teamP.state === 'behind' ? 'r' : 'g'}">${teamP.state === 'reached' ? L.st_hit : teamP.state === 'behind' ? L.st_behind : L.st_on}</span>` : ''}</td></tr>`:''}
    </tbody></table><div class="mr-note">${L.officialNote}</div>` : `<p class="mr-note">${L.noData}</p>`;

  const brandParts = repsList.map(rep=>{
    const t = RM.targets[rep]||{}; const bt = t.brands||{};
    const items = Object.entries(bt).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]);
    if(!items.length) return '';
    // Target per brand from the DSR, achieved per brand from the ERP sales files only.
    const eb = erpBrandRange(rep, m[0], RM.today);
    const bm = RM.of(rep), bCut = bm.basis === 'erp' ? (RM.past ? RM.today : bm.asOf) : null;   // a brand is judged by the one pace rule to the day her figure runs to
    return `<h3 class="mr-rep">${esc(rep)}</h3><table class="mr-tbl">
      <thead><tr><th>${L.brandCol}</th><th>${L.target} (DSR)</th><th>${L.achieved} (${esc(bm.basis === 'erp' ? bm.src : 'ERP')})</th><th>${L.ach}</th></tr></thead><tbody>
      ${items.map(([br,tg])=>{
        const a = Math.round((eb.byBrand[UMCore.normBrand(br)]||0)*1000)/1000;
        const pct = Math.round(a/tg*100), P = paceFor(a, tg, bCut);   // (until 17 Nov: green from 60 %, orange from 25 %, whatever the day)
        return `<tr><td>${esc(br)}</td><td><span class="num">${amt2(tg, 0)}</span></td><td><span class="num">${amt2(a)}</span></td>
          <td><span class="mr-pill ${!P ? 'o' : P.state === 'behind' ? 'r' : 'g'}"${P ? ` data-pace="${P.state}"` : ''}><span class="num">${pct}%</span></span></td></tr>`;
      }).join('')}</tbody></table>`;
  }).filter(Boolean);

  // Per-rep FIELD ACTIVITY — every rep gets credit for the work they do:
  // real field visits, phone/remote contact, contacts met, and the orders they
  // logged FOR FOLLOW-UP (clearly marked as not the sales figure). Sales stay
  // in their own column, sourced only from the uploaded ERP/DSR files.
  const periodVisits = UMCore.filterVisitsByRange(visits, b.from, b.to).filter(v=>repsList.includes(v.rep) || UMCore.visitWith(v).some(r => repsList.includes(r)));
  const fieldVisitsN = UMCore.fieldVisitsOf(periodVisits).length; // the activity table's team total
  const actReps = repsList.slice();
  const actRows = actReps.map(r=>{
    const pv = periodVisits.filter(v=>UMCore.repWasThere(v, r));
    const field = UMCore.fieldVisitsOf(pv);
    const led = periodVisits.filter(v=>v.rep===r);
    return {
      rep: r,
      visits: field.length,
      calls: led.filter(v=>v.callOnly).length,
      contacts: field.reduce((a,v)=>a+UMCore.contactCount(v),0),
      loggedOrders: led.filter(v=>v.orderTaken).length,
      erp: erpRevenueForRange(b.from, b.to, r),
    };
  });
  const actTotals = actRows.reduce((t,x)=>({visits:t.visits+x.visits, calls:t.calls+x.calls, contacts:t.contacts+x.contacts, loggedOrders:t.loggedOrders+x.loggedOrders, erp:(t.erp||0)+(x.erp||0)}),{visits:0,calls:0,contacts:0,loggedOrders:0,erp:0});
  // a joint visit sits in both reps' rows but is ONE visit for the team — the total row agrees with the cover KPI
  const teamField = UMCore.fieldVisitsOf(periodVisits);
  actTotals.visits = teamField.length;
  actTotals.contacts = teamField.reduce((a,v)=>a+UMCore.contactCount(v),0);
  const anyErpAct = actRows.some(x=>x.erp!=null);
  const actSec = `${cap(L.capActivity(winTxt))}
    <table class="mr-tbl"><thead><tr>
      <th>${L.rep}</th><th>${L.kVisits}</th><th>${L.colCalls}</th><th>${L.kContacts}</th><th>${L.colFollowOrders}</th><th>${L.colErpSales}</th>
    </tr></thead><tbody>
    ${actRows.map(x=>`<tr><td><b>${esc(x.rep)}</b></td>
      <td><span class="num">${x.visits}</span></td>
      <td><span class="num">${x.calls}</span></td>
      <td><span class="num">${x.contacts}</span></td>
      <td><span class="num">${x.loggedOrders}</span></td>
      <td>${x.erp!=null?mrMoney(x.erp,lang):'<span class="mr-note">'+L.awaitErp+'</span>'}</td></tr>`).join('')}
    ${actReps.length>1?`<tr style="border-top:2px solid #022917;"><td><b>${L.total}</b></td>
      <td><span class="num"><b>${actTotals.visits}</b></span></td>
      <td><span class="num"><b>${actTotals.calls}</b></span></td>
      <td><span class="num"><b>${actTotals.contacts}</b></span></td>
      <td><span class="num"><b>${actTotals.loggedOrders}</b></span></td>
      <td><b>${anyErpAct?mrMoney(actTotals.erp,lang):'—'}</b></td></tr>`:''}
    </tbody></table>
    <div class="mr-note">${L.actNote}</div>`;

  const reconSec = rec && rec.perRep.length ? `${cap(L.capRecon)}<table class="mr-tbl">
    <thead><tr><th>${L.rep}</th><th>${L.linkage}</th><th>${L.matched}</th><th>${L.pipeline}</th><th>${L.noVisit}</th></tr></thead><tbody>
    ${rec.perRep.filter(r=>repsList.includes(r.rep)).map(r=>`<tr><td><b>${esc(r.rep)}</b></td>
      <td><span class="num">${r.linkagePct}%</span></td><td><span class="num">${r.matched.length}</span></td>
      <td><span class="num">${r.visitedNoInvoice.length}</span></td>
      <td><span class="num">${r.invoicedNoVisit.length}</span> (${mrMoney(r.invoicedNoVisit.reduce((s,x)=>s+x.net,0),lang)})</td></tr>`).join('')}
    </tbody></table>` : `<p class="mr-note">${L.noData}</p>`;

  // Every return line named to its clinic — "who returned what, when" is the
  // question the meeting actually asks; the brand/customer roll-up follows it.
  const retDetail = (returns.detail||[]).slice(0, 20);
  const noteFor = (kind, d) => { const n = erpNotes[kind+'|'+(d.doc||'')+'|'+(d.product||'')]; return n ? n.text : ''; };
  const exch = returns.exchange || {total:0, count:0};
  const retSec = (returns.count || exch.count) ? `<p style="margin:4px 0;">${L.retTotal}: <b>${mrMoney(returns.total,lang)}</b> (<span class="num">${returns.count}</span> ${L.retCount}${returns.docCount?` · <span class="num">${returns.docCount}</span> ${L.retDocs}`:''})</p>
    ${exch.count?`<p style="margin:4px 0;">${lang==='ar'?'التبديل (استبدال بضاعة — غير محسوب في المرتجعات)':'Exchanges (stock swap — excluded from returns)'}: <b>${mrMoney(exch.total,lang)}</b> (<span class="num">${exch.count}</span>)</p>`:''}
    ${cap(L.capRetDetail(winTxt))}
    <table class="mr-tbl"><thead><tr><th>${L.colClinic}</th><th>${L.colProduct}</th><th>${L.colDate}</th><th>${L.colValue}</th><th>${L.colReason}</th></tr></thead><tbody>
    ${retDetail.map(d=>`<tr><td>${esc(d.customer)}</td><td>${esc(d.product||d.brand)}${d.qty?` <span class="num">×${d.qty}</span>`:''}</td><td>${fmtDate(d.date)}</td><td>${mrMoney(d.amount,lang)}</td><td>${esc(noteFor('ret', d))||'<span class="mr-note">—</span>'}</td></tr>`).join('')}
    ${returns.detail.length>20?`<tr><td colspan="5"><span class="mr-note">+${returns.detail.length-20}</span></td></tr>`:''}
    </tbody></table>
    ${cap(L.capRetBrand)}
    <table class="mr-tbl"><thead><tr><th>${L.brandCol}</th><th>${L.retValueCol}</th></tr></thead><tbody>
    ${returns.byBrand.slice(0,5).map(x=>`<tr><td>${esc(x.name)}</td><td>${mrMoney(x.amount,lang)}</td></tr>`).join('')}</tbody></table>
    ${cap(L.capRetCust)}
    <table class="mr-tbl"><thead><tr><th>${L.colClinic}</th><th>${L.retValueCol}</th></tr></thead><tbody>
    ${returns.byCustomer.slice(0,5).map(x=>`<tr><td>${esc(x.name)}</td><td>${mrMoney(x.amount,lang)}</td></tr>`).join('')}</tbody></table>` : `<p class="mr-note">${L.noData}</p>`;

  // Marketing & free-of-charge goods: what left the warehouse with no revenue,
  // and which clinic received it.
  const foc = UMCore.focAnalysis(rows);
  // Deal bonuses (free goods inside a paying invoice) are a cost of the sale;
  // samples/marketing are an investment — the report never mixes the two.
  const focAll = UMCore.focLinesAnnotated(rows).map(r=>{
    const key = 'foc|'+(r.doc||'')+'|'+(r.product||'');
    const n = erpNotes[key];
    return Object.assign({}, r, { kind: (n && n.kind) || r.kindDefault, note: n ? n.text : '' });
  }).sort((a,b)=>(b.gross||0)-(a.gross||0));
  const focDeal = focAll.filter(r=>r.kind==='deal'), focSample = focAll.filter(r=>r.kind==='sample');
  const sumG = a=>Math.round(a.reduce((s,r)=>s+(r.gross||0),0)*1000)/1000;
  const focQty = a=>a.reduce((s,r)=>s+(r.qty||0),0);
  const focTable = (lines) => `<table class="mr-tbl"><thead><tr><th>${L.colClinic}</th><th>${L.colProduct}</th><th>${L.colDate}</th><th>${L.colValue}</th><th>${L.colReason}</th></tr></thead><tbody>
    ${lines.slice(0,15).map(r=>`<tr><td>${esc(r.customer||'—')}</td><td>${esc(r.product||r.brand)}${r.qty?` <span class="num">×${r.qty}</span>`:''}</td><td>${fmtDate(r.date)}</td><td>${mrMoney(r.gross||0,lang)}</td><td>${esc(r.note)||'<span class="mr-note">—</span>'}</td></tr>`).join('')}
    ${lines.length>15?`<tr><td colspan="5"><span class="mr-note">+${lines.length-15}</span></td></tr>`:''}
    </tbody></table>`;
  // Two distinct stories, never mixed: bonuses that are part of a paid deal
  // (buy-X-get-Y), vs samples/marketing given with no sale attached.
  const focSec = foc.count ? `
    <h3 class="mr-rep">🤝 ${L.focDealHead}</h3>
    <div class="mr-cap">${L.focDealExplain}</div>
    ${focDeal.length ? `<p style="margin:4px 0; font-size:12.5px;">${L.focItemsGiven}: <b><span class="num">${focQty(focDeal)}</span></b> ${L.focUnits} · ${L.focValueLbl}: <b>${mrMoney(sumG(focDeal),lang)}</b></p>${focTable(focDeal)}` : `<p class="mr-note">${L.focNoDeal}</p>`}
    <h3 class="mr-rep">🎁 ${L.focSampleHead}</h3>
    <div class="mr-cap">${L.focSampleExplain}</div>
    ${focSample.length ? `<p style="margin:4px 0; font-size:12.5px;">${L.focItemsGiven}: <b><span class="num">${focQty(focSample)}</span></b> ${L.focUnits} · ${L.focValueLbl}: <b>${mrMoney(sumG(focSample),lang)}</b></p>${focTable(focSample)}` : `<p class="mr-note">${L.focNoSample}</p>`}`
    : `<p class="mr-note">${L.noData}</p>`;

  // Who bought vs who didn't — counts plus every non-buying account with its
  // working model and the reason the team recorded, framed as pipeline.
  const dash = erpDashData(repFilter);
  const dashBuyers = dash.buyers.filter(b=>!b.channel);
  // the month the card reads (v115): this month, or the last month with a sales file — said
  const dashMonth = !dash.ms ? '' : dash.ms.current ? L.thisMonth
    : L.lastFileMonth(new Date(dash.ms.month + '-01T00:00:00').toLocaleDateString(rtl ? 'ar-KW-u-nu-latn' : 'en-US', {month:'long', year:'numeric'}));
  const dashParts = !dash.ms ? null : repFilter !== 'all' ? (dash.ms.people[0] || {clinics:0, channels:0, ignored:0, total:0}) : dash.ms.totals;
  // everyone the files credit, so the buyers total can be read against the targets table above
  const dashPeople = dash.ms && repFilter === 'all' && dash.ms.people.length > 1 ? ' ' + L.buyersPeople(dash.ms.people.map(p =>
    `${esc(p.rep)} ${mrMoney(p.total, lang)}${tstats.some(x => x.rep === p.rep) ? '' : ' (' + L.notInTargets + ')'}`).join(' · ')) : '';
  const buySec = dash.hasData ? `<div class="mr-kpis">
      <div class="mr-kpi"><div class="n"><span class="num">${dashBuyers.length}</span></div><div class="l">${L.boughtLbl}</div></div>
      <div class="mr-kpi"><div class="n"><span class="num">${dash.nonBuyers.length}</span></div><div class="l">${L.notBoughtLbl}</div></div>
      <div class="mr-kpi"><div class="n"><span class="num">${dash.nonBuyers.filter(x=>clinicIsRx(x.c)).length}</span></div><div class="l">${L.rxModel}</div></div>
      <div class="mr-kpi"><div class="n"><span class="num">${dash.nonBuyers.filter(x=>x.c.noSaleReason).length}</span></div><div class="l">${L.reasonedLbl}</div></div>
    </div>
    <h3 class="mr-rep">${L.boughtLbl} (${dashBuyers.length})</h3>
    ${cap(L.capBuyers(dashMonth))}
    <table class="mr-tbl"><thead><tr><th>${L.colClinic}</th><th>${L.rep}</th><th>${L.colInv}</th><th>${L.colValue}</th></tr></thead><tbody>
    ${dashBuyers.slice(0,25).map(b=>`<tr><td>${esc(b.name)}</td><td>${esc(b.rep||'')}</td><td><span class="num">${b.invoices}</span></td><td>${mrMoney(b.net,lang)}</td></tr>`).join('')}
    ${dashBuyers.length>25?`<tr><td colspan="4"><span class="mr-note">+${dashBuyers.length-25}</span></td></tr>`:''}
    </tbody></table>${dashParts ? `<div class="mr-note">${L.buyersRecon(mrMoney(dashParts.clinics,lang), mrMoney(dashParts.channels,lang), mrMoney(dashParts.ignored,lang), mrMoney(dashParts.total,lang))}${dashPeople}</div>` : ''}
    <h3 class="mr-rep">${L.notBoughtLbl} (${dash.nonBuyers.length})</h3>
    ${cap(L.capNonBuyers(dashMonth))}
    <table class="mr-tbl"><thead><tr><th>${L.colClinic}</th><th>${L.rep}</th><th>${L.colModel}</th><th>${L.colReason}</th></tr></thead><tbody>
    ${dash.nonBuyers.slice(0,40).map(x=>`<tr><td>${esc(x.c.name)}</td><td>${esc(x.c.rep||'')}</td>
      <td>${clinicIsRx(x.c)?`<span class="mr-pill g">${L.rxModel}</span>${clinicIsDirect(x.c)?' + '+L.directModel:''}`:clinicIsDirect(x.c)?L.directModel:'—'}</td>
      <td>${esc(x.c.noSaleReason||'')||'<span class="mr-note">—</span>'}</td></tr>`).join('')}
    ${dash.nonBuyers.length>40?`<tr><td colspan="4"><span class="mr-note">+${dash.nonBuyers.length-40}</span></td></tr>`:''}
    </tbody></table><div class="mr-note">${L.buyersNote}</div>` : `<p class="mr-note">${L.noData}</p>`;

  const covSec = `<div class="mr-kpis">
    <div class="mr-kpi"><div class="n"><span class="num">${cov.stats.visitedCount}/${cov.stats.totalClinics}</span></div><div class="l">${L.covered} (<span class="num">${cov.stats.coveragePct}%</span>)</div></div>
    <div class="mr-kpi"><div class="n"><span class="num">${cov.stats.needsCount}</span></div><div class="l">${L.needVisit}</div></div>
    <div class="mr-kpi"><div class="n"><span class="num">${clinics.filter(c=>c.cls!=='Closed' && repsList.includes(c.rep) && followStatus(c.nextFollowUp)==='overdue').length}</span></div><div class="l">${L.overdue}</div></div>
    <div class="mr-kpi"><div class="n"><span class="num">${actTotals.contacts}</span></div><div class="l">${L.kContacts}</div></div>
  </div>
  <div class="mr-note">${L.covRecon(cov.stats.visitedCount, cov.stats.needsCount, cov.stats.totalClinics)}</div>
  ${cov.needsVisit.length?`${cap(L.capCov(winTxt))}<table class="mr-tbl"><thead><tr><th>${L.colClinic}</th><th>${L.rep}</th><th>${L.covLast}</th><th>${L.covWhy}</th></tr></thead><tbody>
    ${cov.needsVisit.slice(0,25).map(c=>`<tr><td>${esc(c.name)} <span class="num">${esc(c.cls||'')}</span></td><td>${esc(c.rep||'')}</td>
      <td>${c.lastVisit?fmtDate(c.lastVisit):L.covNever}</td><td>${L.covReason[c.reasons[0].key]||''}</td></tr>`).join('')}
    ${cov.needsVisit.length>25?`<tr><td colspan="4"><span class="mr-note">+${cov.needsVisit.length-25}</span></td></tr>`:''}
    </tbody></table>`:''}`;

  const recoItems = coach.map(i=>`<div class="mr-reco ${i.level}"><span class="lv">${i.level==='act'?L.doNow:i.level==='watch'?L.watch:L.working}</span><br>${i.icon} ${esc(mrCoachText(i, lang))}</div>`);
  const planItems = coach.filter(i=>i.level!=='good');
  const planSec = planItems.length ? `<p class="mr-note" style="margin-bottom:8px;">${L.planIntro}</p>
    <ol class="mr-plan">${planItems.map(i=>`<li>☐ ${esc(mrCoachText(i, lang))}</li>`).join('')}</ol>` : `<p class="mr-note">${L.noData}</p>`;

  // Headline numbers on the cover so the report says something before page 2.
  // Headline "achieved sales": the ERP sales of the period written above it, person by person — the Report tab's own
  // figure. (It was always the running month's, whatever the period.) The % of target only beside a whole month.
  let officialSum = 0, officialAny = false;
  repsList.forEach(rep => { const o = erpRevenueForRange(b.from, b.to, rep); if(o != null){ officialSum += o; officialAny = true; } });
  const erpSalesVal = officialAny ? Math.round(officialSum*1000)/1000 : null;
  const callsN = periodVisits.filter(v=>v.callOnly).length;
  const loggedOrdersN = periodVisits.filter(v=>v.orderTaken).length;
  const brandBar = `<div class="mr-brandbar"><img src="${LOGO_DATAURI}" alt="UltraMed"><div class="tb">CLINICAL SALES TEAM</div></div>`;
  const cover = `<div class="mr-cover">
    <div class="b">${L.brandName}</div><h1>${L.title}</h1>
    <div class="meta">${L.period}: ${periodTxt} <span class="num">(${winTxt})</span>${repFilter!=='all'?' · '+esc(repFilter):' · '+L.team} &nbsp;·&nbsp; ${L.generated}: ${dateStr} &nbsp;·&nbsp; ${L.preparedBy}: ${esc(currentUser.name||'')}</div>
    <div class="mr-cover-kpis">
      <div class="ck"><div class="n"><span class="num">${fieldVisitsN}</span></div><div class="l">${L.kVisits}</div></div>
      <div class="ck"><div class="n">${erpSalesVal!=null?mrMoney(erpSalesVal,lang):'—'}</div><div class="l">${erpSalesVal!=null?L.kSales:L.kAwaitErp}${erpSalesVal!=null&&goalSum>0&&RM.whole?` · <span class="num">${Math.round(achSum/goalSum*100)}%</span> ${L.ofTarget}`:''}</div></div>
      <div class="ck"><div class="n"><span class="num">${cov.stats.coveragePct}%</span></div><div class="l">${L.kCoverage} (<span class="num">${cov.stats.visitedCount}/${cov.stats.totalClinics}</span>)</div></div>
      <div class="ck"><div class="n">${mrMoney(returns.total,lang)}</div><div class="l">${L.kReturns}</div></div>
    </div>
    <div class="mr-conf">${L.confidential}</div></div>`;
  const foot = `<div class="mr-foot"><span>${L.brandName} · UltraMed Field Ops</span><span>${L.confidential}</span></div>`;

  if(format === 'summary'){
    return `<div class="mr-doc" dir="${rtl?'rtl':'ltr'}">${brandBar}${cover}
      ${block(L.s_exec, `<div class="mr-exec">${exec}</div>`)}
      ${trend.length>1?block(L.s_chart, mrChartSvg(trend,lang)):''}
      ${block(L.s_targets, targetsTbl)}
      ${block(L.s_reco, coach.filter(i=>i.level==='act').slice(0,3).map(i=>`<div class="mr-reco act"><span class="lv">${L.doNow}</span><br>${i.icon} ${esc(mrCoachText(i,lang))}</div>`).join('') || `<p class="mr-note">${L.noData}</p>`)}
      ${foot}</div>`;
  }
  // Narrative order: results first (summary → targets → trend), then the
  // customer story (who bought / who didn't and why), then product detail
  // (brands), then leakage (returns, free goods), then process health
  // (reconciliation, coverage), and finally actions (recommendations, plan).
  return `<div class="mr-doc" dir="${rtl?'rtl':'ltr'}">${brandBar}${cover}
    ${block(L.s_exec, `<div class="mr-exec">${exec}</div>`)}
    ${block(L.s_targets, targetsTbl)}
    ${trend.length>1?block(L.s_chart, mrChartSvg(trend,lang)):''}
    ${block(L.s_activity, actSec, 'long')}
    ${block(L.s_buyers, buySec, 'long')}
    ${brandParts.length?block(L.s_brands, brandParts[0])+brandParts.slice(1).map(contBlock).join(''):''}
    ${block(L.s_returns, retSec, 'long')}
    ${block(L.s_foc, focSec, 'long')}
    ${block(L.s_recon, reconSec, 'long')}
    ${block(L.s_coverage, covSec, 'long')}
    ${block(L.s_reco, recoItems[0]||`<p class="mr-note">${L.noData}</p>`)}${recoItems.slice(1).map(contBlock).join('')}
    ${block(L.s_plan, planSec)}
    ${foot}</div>`;
}
function buildMasterReportHtml(lang, format){
  const L = REPORT_I18N[lang] || REPORT_I18N.en;
  return `<!doctype html><html lang="${lang}" dir="${lang==='ar'?'rtl':'ltr'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${L.title} — UltraMed</title>
<style>body{margin:0; background:#fff; -webkit-print-color-adjust:exact; print-color-adjust:exact;}${MASTER_REPORT_CSS}</style>
</head><body>${buildMasterReportBody(lang, format)}</body></html>`;
}
function ensureMrCss(){
  if(document.getElementById('mrCss')) return;
  const st = document.createElement('style');
  st.id = 'mrCss';
  st.textContent = MASTER_REPORT_CSS;
  document.head.appendChild(st);
}

// ==== REAL PDF EXPORT (no libraries, fully offline) ====
// The report is laid out at a fixed pixel width, split into pages at block
// boundaries (so a heading never separates from its table), each page is
// rasterized via SVG <foreignObject> → canvas → JPEG, and the JPEGs are
// assembled by hand into a valid multi-page A4 PDF. The browser does the
// text shaping, so Arabic and emoji come out exactly as on screen.
const PDF_LAYOUT = {
  pageW: 595.28, pageH: 841.89,   // A4 in PDF points
  marginX: 36, marginTop: 34, marginBottom: 46,
  contentPx: 720,                 // CSS px width the report is laid out at
  scale: 2,                       // raster oversampling for crisp text
};
function pdfPtPerPx(){ return (PDF_LAYOUT.pageW - PDF_LAYOUT.marginX*2) / PDF_LAYOUT.contentPx; }
function pdfPageContentPx(){ return Math.floor((PDF_LAYOUT.pageH - PDF_LAYOUT.marginTop - PDF_LAYOUT.marginBottom) / pdfPtPerPx()); }
// Serialize a set of report blocks into standalone XHTML (styles inlined —
// page CSS does not reach inside an SVG image).
function pdfPageXhtml(blockEls, dir){
  const wrap = document.createElement('div');
  wrap.setAttribute('xmlns','http://www.w3.org/1999/xhtml');
  const style = document.createElement('style');
  style.textContent = 'div{box-sizing:border-box;}' + MASTER_REPORT_CSS;
  wrap.appendChild(style);
  const doc = document.createElement('div');
  doc.className = 'mr-doc mr-pdf';
  if(dir) doc.setAttribute('dir', dir);
  blockEls.forEach(el=>doc.appendChild(el.cloneNode(true)));
  wrap.appendChild(doc);
  return new XMLSerializer().serializeToString(wrap);
}
function pdfRasterize(xhtml, w, h, scale){
  return new Promise((resolve, reject)=>{
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="${w}" height="${h}">${xhtml}</foreignObject></svg>`;
    const img = new Image();
    img.onload = ()=>{
      try{
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(w*scale); canvas.height = Math.round(h*scale);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas);
      }catch(e){ reject(e); }
    };
    img.onerror = ()=>reject(new Error('SVG rasterization failed'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
// Split any section taller than a page into continuation sections BEFORE
// pagination: each continuation re-states the section title ("… (continued)")
// and clones the table header, so no PDF page ever shows orphan rows that
// belong to nothing. Canvas slicing stays only as a fallback for non-table
// content.
function pdfSplitLongSections(root, maxH, contLabel){
  const secs = [...root.querySelectorAll('section.mr-block')];
  for(let i = 0; i < secs.length; i++){
    let sec = secs[i], guard = 0;
    while(sec.getBoundingClientRect().height > maxH && guard++ < 40){
      const secTop = sec.getBoundingClientRect().top;
      const target = [...sec.querySelectorAll('table.mr-tbl')].find(t =>
        t.tBodies[0] && t.tBodies[0].rows.length > 2 &&
        t.getBoundingClientRect().bottom - secTop > maxH);
      if(!target) break;
      const title = (sec.querySelector('.mr-sec h2') || sec.querySelector('.mr-cap') || {}).textContent || '';
      const cont = document.createElement('section');
      cont.className = 'mr-block';
      const capD = document.createElement('div');
      capD.className = 'mr-cap';
      capD.textContent = (title ? title + ' ' : '') + contLabel;
      const t2 = target.cloneNode(false);
      if(target.tHead) t2.appendChild(target.tHead.cloneNode(true));
      const tb2 = document.createElement('tbody');
      t2.appendChild(tb2);
      cont.appendChild(capD);
      cont.appendChild(t2);
      sec.after(cont);
      // Whatever follows the split table (notes, further tables) moves with
      // the continuation, then rows move until the original section fits.
      let after = target.nextSibling;
      while(after){ const n = after; after = after.nextSibling; cont.appendChild(n); }
      const tb = target.tBodies[0];
      let moved = 0;
      while(sec.getBoundingClientRect().height > maxH && tb.rows.length > 2){
        tb2.insertBefore(tb.rows[tb.rows.length-1], tb2.firstChild);
        moved++;
      }
      if(!moved){ cont.remove(); break; }
      sec = cont; // the continuation itself may still overflow — keep going
    }
  }
}
async function buildMasterReportPdf(lang, format){
  ensureMrCss();
  const dir = lang==='ar' ? 'rtl' : 'ltr';
  const host = document.createElement('div');
  host.style.cssText = `position:fixed; left:-10000px; top:0; width:${PDF_LAYOUT.contentPx}px; background:#fff;`;
  host.innerHTML = buildMasterReportBody(lang, format);
  const root = host.firstElementChild;
  root.classList.add('mr-pdf');
  document.body.appendChild(host);
  try{
    const pageHpx = pdfPageContentPx();
    // 48 = grouping buffer + the section's own bottom margin, so a split
    // section never re-enters the canvas-slice path over pure whitespace.
    pdfSplitLongSections(root, pageHpx - 48, (REPORT_I18N[lang]||REPORT_I18N.en).contLabel);
    const rootTop = root.getBoundingClientRect().top;
    const blocks = [...root.children].map(el=>{
      const r = el.getBoundingClientRect();
      const mb = parseFloat(getComputedStyle(el).marginBottom)||0;
      return {el, top: r.top-rootTop, bottom: r.bottom-rootTop+mb};
    }).filter(b=>b.bottom-b.top > 0.5);
    // Group blocks into pages at block boundaries; a block taller than one
    // page is rasterized alone and sliced. Grouping leaves a small buffer so
    // a rounding difference between the DOM measure and the SVG re-render
    // never clips the last row of a page.
    const groupHpx = pageHpx - 16;
    const pages = [];
    let cur = null;
    blocks.forEach(b=>{
      if(b.bottom-b.top > pageHpx){ if(cur){ pages.push(cur); cur=null; } pages.push({slice:b}); return; }
      if(cur && b.bottom - cur.start > groupHpx){ pages.push(cur); cur = null; }
      if(!cur) cur = {list:[b], start:b.top};
      else cur.list.push(b);
    });
    if(cur) pages.push(cur);
    const SCALE = PDF_LAYOUT.scale;
    const jpegs = [];
    for(const pg of pages){
      if(pg.slice){
        // Never cut a table row / card in half: page cuts snap to the nearest
        // element bottom above the limit. Blind fixed-height slicing was
        // losing half-rows at the bottom and top of every PDF page.
        const H = Math.ceil(pg.slice.bottom-pg.slice.top);
        const blockTop = pg.slice.el.getBoundingClientRect().top;
        const cutSet = new Set();
        pg.slice.el.querySelectorAll('tr, li, p, h2, h3, .mr-sec, .mr-reco, .mr-kpis, .mr-note, .mr-exec, svg').forEach(n=>{
          const r = n.getBoundingClientRect();
          if(r.height > 0) cutSet.add(Math.round(r.bottom - blockTop));
        });
        const cuts = [...cutSet].sort((a,b)=>a-b);
        const lastContent = cuts.length ? cuts[cuts.length-1] : H;
        const canvas = await pdfRasterize(pdfPageXhtml([pg.slice.el], dir), PDF_LAYOUT.contentPx, H+8, SCALE);
        let y0 = 0;
        while(y0 < H){
          if(y0 >= lastContent) break; // only trailing margin left — no blank page for it
          let end = Math.min(y0 + groupHpx, H);
          if(end < H){
            let safe = null;
            for(const c of cuts){ if(c <= end && c >= y0 + 60) safe = c; }
            if(safe !== null) end = safe; // fall back to a hard cut only when no boundary fits
          }
          const sh = Math.round((end - y0) * SCALE);
          if(sh < 8*SCALE) break; // ignore a sliver of trailing margin
          const c2 = document.createElement('canvas');
          c2.width = canvas.width; c2.height = sh;
          const ctx = c2.getContext('2d');
          ctx.fillStyle='#ffffff'; ctx.fillRect(0,0,c2.width,c2.height);
          ctx.drawImage(canvas, 0, Math.round(y0*SCALE), canvas.width, sh, 0, 0, canvas.width, sh);
          jpegs.push({data:c2.toDataURL('image/jpeg',0.92), pw:c2.width, ph:c2.height});
          y0 = end;
        }
      } else {
        const last = pg.list[pg.list.length-1];
        const h = Math.ceil(last.bottom-pg.start)+8;
        const canvas = await pdfRasterize(pdfPageXhtml(pg.list.map(x=>x.el), dir), PDF_LAYOUT.contentPx, h, SCALE);
        jpegs.push({data:canvas.toDataURL('image/jpeg',0.92), pw:canvas.width, ph:canvas.height});
      }
    }
    if(!jpegs.length) throw new Error('empty report');
    return assemblePdf(jpegs);
  } finally {
    document.body.removeChild(host);
  }
}
// Hand-rolled PDF: one JPEG XObject per page + a Helvetica footer with the
// page number. Layout numbers are PDF points (72/inch), origin bottom-left.
function assemblePdf(jpegs){
  const {pageW, pageH, marginX, marginTop, scale} = PDF_LAYOUT;
  const k = pdfPtPerPx();
  const bin = str=>{ const u=new Uint8Array(str.length); for(let i=0;i<str.length;i++) u[i]=str.charCodeAt(i)&0xFF; return u; };
  const chunks=[]; let pos=0; const offsets=[];
  const push = d=>{ const u = typeof d==='string' ? bin(d) : d; chunks.push(u); pos += u.length; };
  const obj = (num, body)=>{ offsets[num]=pos; push(num+' 0 obj\n'+body+'\nendobj\n'); };
  push('%PDF-1.4\n%âãÏÓ\n');
  const n = jpegs.length;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${jpegs.map((_,i)=>(4+i*3)+' 0 R').join(' ')}] /Count ${n} >>`);
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  jpegs.forEach((pg,i)=>{
    const imgBytes = bin(atob(pg.data.split(',')[1]));
    const W = pageW - marginX*2;
    const H = (pg.ph/scale) * k;
    const y = pageH - marginTop - H;
    const pn = `${i+1} / ${n}`;
    let st = `0.86 0.90 0.87 RG 0.8 w ${marginX} 32 m ${(pageW-marginX).toFixed(2)} 32 l S\n`;
    st += `q ${W.toFixed(2)} 0 0 ${H.toFixed(2)} ${marginX} ${y.toFixed(2)} cm /Im${i} Do Q\n`;
    st += `BT /F1 8.5 Tf 0.45 0.51 0.46 rg 1 0 0 1 ${marginX} 21 Tm (UltraMed Field Ops) Tj ET\n`;
    st += `BT /F1 8.5 Tf 0.45 0.51 0.46 rg 1 0 0 1 ${(pageW-marginX-pn.length*4.8).toFixed(2)} 21 Tm (${pn}) Tj ET\n`;
    obj(4+i*3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im${i} ${6+i*3} 0 R >> /Font << /F1 3 0 R >> >> /Contents ${5+i*3} 0 R >>`);
    offsets[5+i*3]=pos;
    push(`${5+i*3} 0 obj\n<< /Length ${st.length} >>\nstream\n${st}endstream\nendobj\n`);
    offsets[6+i*3]=pos;
    push(`${6+i*3} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pg.pw} /Height ${pg.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`);
    push(imgBytes);
    push('\nendstream\nendobj\n');
  });
  const maxObj = 3+n*3;
  const xrefPos = pos;
  let xref = `xref\n0 ${maxObj+1}\n0000000000 65535 f \n`;
  for(let i=1;i<=maxObj;i++) xref += String(offsets[i]).padStart(10,'0')+' 00000 n \n';
  push(xref);
  push(`trailer\n<< /Size ${maxObj+1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);
  return new Blob(chunks, {type:'application/pdf'});
}
function reportPdfName(){ return reportFileName('UltraMed-Report').replace(/\.html$/, '.pdf'); }
async function downloadReportPdf(){
  showToast('Building the PDF…');
  try{
    const blob = await buildMasterReportPdf(reportLang, reportFormat);
    const ok = tryDownload(reportPdfName(), blob, 'application/pdf');
    if(!ok) throw new Error('download blocked');
    showToast('⬇️ PDF saved');
  }catch(e){
    console.error('pdf export failed', e);
    // Very old WebViews can't rasterize foreignObject — print-to-PDF fallback.
    showToast('Could not build the PDF here — opening print instead');
    if(!document.getElementById('proreport').classList.contains('active')) showProReport();
    setTimeout(()=>window.print(), 300);
  }
}
function setMrLang(l){ reportLang = l; if(document.getElementById('proreport').classList.contains('active')) showProReport(); }
function setMrFormat(f){ reportFormat = f; if(document.getElementById('proreport').classList.contains('active')) showProReport(); }
function buildReportFileHtml(){
  return buildMasterReportHtml(reportLang, reportFormat);
}
function downloadReportFile(){
  const ok = tryDownload(reportFileName('UltraMed-Report'), buildReportFileHtml(), 'text/html;charset=utf-8;');
  showToast(ok ? '⬇️ Report saved — opens in any browser' : 'Could not save the file');
}
async function shareReportFile(){
  // Share the real PDF when the platform can; fall back to the HTML file.
  try{
    const blob = await buildMasterReportPdf(reportLang, reportFormat);
    const file = new File([blob], reportPdfName(), {type: 'application/pdf'});
    if(navigator.canShare && navigator.canShare({files: [file]})){
      await navigator.share({files: [file], title: 'UltraMed Field Performance Report'});
      return;
    }
    if(tryDownload(reportPdfName(), blob, 'application/pdf')){
      showToast('Sharing not available here — PDF saved instead');
      return;
    }
  }catch(e){
    if(e && e.name === 'AbortError') return;
    console.error('pdf share failed', e);
  }
  await shareHtmlFile(reportFileName('UltraMed-Report'), buildReportFileHtml(), 'UltraMed Field Performance Report');
}
async function shareHtmlFile(filename, html, title){
  try{
    const file = new File([html], filename, {type: 'text/html'});
    if(navigator.canShare && navigator.canShare({files: [file]})){
      await navigator.share({files: [file], title});
      return;
    }
  }catch(e){ if(e && e.name === 'AbortError') return; }
  const ok = tryDownload(filename, html, 'text/html;charset=utf-8;');
  showToast(ok ? 'Sharing not available here — saved as a file instead' : 'Could not share or save');
}
function buildErpReconFileHtml(id){
  const p = erpPeriods().find(x=>x.id===id);
  if(!p) return null;
  const rec = UMCore.reconcileErp({rows: erpViewRows(p), visits, clinics, erpMap, repMap: p.repMap||{}, from: p.from, to: p.to});
  const dateStr = new Date().toLocaleDateString('en-US',{year:'numeric', month:'long', day:'numeric'});
  const sec = r => `
  <div class="pr-rep-section">
    <div class="pr-rep-head"><div class="stamp">${esc(initials(r.rep))}</div>
      <div><h2>${esc(r.rep)}</h2><div class="sub">ERP reconciliation — ${fmtDate(p.from)} – ${fmtDate(p.to)}</div></div></div>
    <table class="pr-tbl">
      <tr><th>ERP net sales</th><td>${money(r.erp.net)}</td></tr>
      <tr><th>— from clinics / customers</th><td>${money(r.erp.clinicNet)}</td></tr>
      <tr><th>— from online / channels</th><td>${money(r.erp.channelNet)}</td></tr>
      <tr><th>Invoices</th><td>${r.erp.invoices}</td></tr>
      <tr><th>Returned value</th><td>${money(r.erp.returns)}</td></tr>
      <tr><th>Visits logged (deduped)</th><td>${r.app.visits}</td></tr>
      <tr><th>Visit→invoice linkage</th><td>${r.linkagePct}%</td></tr>
    </table>
    ${r.matched.length?`<div class="pr-block-title">✅ Visited AND invoiced</div>
      <table class="pr-tbl"><tr><th>Clinic</th><th>Visits</th><th>Net</th></tr>
      ${r.matched.map(m=>`<tr><td>${esc(m.clinicName)}</td><td>${m.visits}</td><td>${money(m.net)}</td></tr>`).join('')}</table>`:''}
    ${r.visitedNoInvoice.length?`<div class="pr-block-title">🕓 Visited, no invoice yet (pipeline)</div>
      <table class="pr-tbl"><tr><th>Clinic</th><th>Visits</th></tr>
      ${r.visitedNoInvoice.map(m=>`<tr><td>${esc(m.clinicName)}</td><td>${m.visits}</td></tr>`).join('')}</table>`:''}
    ${r.invoicedNoVisit.length?`<div class="pr-block-title">⚠️ Invoiced with no logged visit</div>
      <table class="pr-tbl"><tr><th>Customer</th><th>Net</th></tr>
      ${r.invoicedNoVisit.map(m=>`<tr><td>${esc(m.customer)}</td><td>${money(m.net)}</td></tr>`).join('')}</table>`:''}
  </div>`;
  const body = `
    <div class="pr-letterhead"><div class="brand">UltraMed</div>
      <h1>Sales Reconciliation Report</h1>
      <div class="meta">${fmtDate(p.from)} – ${fmtDate(p.to)} · ERP invoices vs field visits · Generated ${dateStr}</div></div>
    ${rec.perRep.map(sec).join('') || '<div class="empty">No team rows in this period.</div>'}
    <div class="pr-footer">Prepared from EXceed ERP data reconciled with UltraMed Field Ops · ${dateStr}</div>`;
  return wrapReportDoc('UltraMed Sales Reconciliation', body);
}
function downloadErpReconFile(id){
  const p = erpPeriods().find(x=>x.id===id);
  const html = buildErpReconFileHtml(id);
  if(!p || !html) return;
  const ok = tryDownload(`UltraMed-Reconciliation-${p.from}_to_${p.to}.html`, html, 'text/html;charset=utf-8;');
  showToast(ok ? '⬇️ Reconciliation report saved' : 'Could not save the file');
}
async function shareErpReconFile(id){
  const p = erpPeriods().find(x=>x.id===id);
  const html = buildErpReconFileHtml(id);
  if(!p || !html) return;
  await shareHtmlFile(`UltraMed-Reconciliation-${p.from}_to_${p.to}.html`, html, 'UltraMed Sales Reconciliation');
}
function showProReport(){
  ensureMrCss();
  document.getElementById('prDoc').innerHTML = buildMasterReportBody(reportLang, reportFormat);
  const langBtns = document.getElementById('prLangBtns');
  if(langBtns) langBtns.innerHTML = `
    <button class="print ${reportLang==='en'?'':'off'}" onclick="setMrLang('en')">EN</button>
    <button class="print ${reportLang==='ar'?'':'off'}" onclick="setMrLang('ar')">عربي</button>
    <button class="print ${reportFormat==='full'?'':'off'}" onclick="setMrFormat('full')">${reportLang==='ar'?'كامل':'Full'}</button>
    <button class="print ${reportFormat==='summary'?'':'off'}" onclick="setMrFormat('summary')">${reportLang==='ar'?'صفحة واحدة':'1-page'}</button>`;
  document.getElementById('proreport').classList.add('active');
  // The report replaces the app on screen — without this it renders below
  // the whole app and only appears after a very long scroll.
  document.getElementById('app').style.display = 'none';
  document.getElementById('bottomNav').style.display = 'none';
  window.scrollTo(0,0);
}
function hideProReport(){
  document.getElementById('proreport').classList.remove('active');
  document.getElementById('app').style.display = 'block';
  document.getElementById('bottomNav').style.display = 'flex';
}


function csvEscape(v){ return UMCore.csvEscape(v); }
// One row per visit (or per order within a visit). Type distinguishes real
// field visits from phone orders and call logs so counts in Excel stay honest.
function visitTypeLabel(v){
  if(v.orderOnly) return 'Phone/remote order';
  if(v.callOnly) return 'Call';
  if(UMCore.isEventVisit(v)) return 'Event (a field visit for each day)';
  return 'Field visit';
}
function rowsToCsv(rows){ return rows.map(r=>r.map(csvEscape).join(',')).join('\n'); }
function buildVisitsCSV(range){
  const rows = [['Date','Rep','Joint With','Type','Channel','Clinic','Class','Contacts Seen','Order #','Products Discussed','Order Items','Subtotal (KD)','Discount %','Discount (KD)','Net Total (KD)','Order Notes','No-Order Reason','Next Follow-up','Visit Notes','Prescription pads given','Prescription pads detail','Invoice status','Invoice No.','Invoice date','Invoiced (KD)']];
  const links = orderLinks(), invCells = v => { const l = v.orderTaken ? links.get(v.id) : null; // sales are the invoices: which one this order became
    return !l ? ['', '', '', ''] : l.status === 'invoiced' ? ['Invoiced', l.docs.map(d => d.doc).join('; '), l.docs[0].date, l.net.toFixed(3)] : [l.status === 'none' ? 'Not invoiced' : 'Waiting', '', '', '']; };
  const base = visibleVisits(); // reps export only their own book
  const inRange = range ? UMCore.filterVisitsByRange(base, range.from, range.to) : base;
  // The export must MATCH the statistics: double-saved duplicates collapse
  // here exactly like they do in every count and report.
  const list = UMCore.dedupeVisits(inRange).unique;
  [...list].sort((a,b)=>a.date.localeCompare(b.date)).forEach(v=>{
    const c = clinics.find(x=>x.id===v.clinicId);
    const cname = clinicNameOf(v.clinicId, v);
    // Doctors picked on the visit — and for call logs, the person called.
    let seen = contactNames(v,c);
    if(!seen && v.callOnly && v.contactName) seen = v.contactName + (v.contactRole?' ('+v.contactRole+')':'');
    const channel = v.callOnly ? (v.channel||'call') : '';
    const type = visitTypeLabel(v);
    const prodNames = (v.products||[]).map(pid=>productName(pid)).filter(Boolean).join('; ');
    // Prescription pads given on the visit: the total and who got which form —
    // on the visit's first row only, like its notes (field visits only).
    const pads = rxPadsOf(v), padsCell = pads || '', padsDetail = pads ? rxTextOf(v, c) : '';
    const orders = v.orders||[];
    if(orders.length===0){
      rows.push([v.date, v.rep, UMCore.visitWith(v).join(' + '), type, channel, cname, c?c.cls||'':'', seen, '', prodNames, '', '', '', '', '0.000', '', v.noOrderReason||'', v.nextFollowUp||'', v.notes||'', padsCell, padsDetail].concat(invCells(v)));
    } else {
      orders.forEach((o,i)=>{
        const items = (o.items||[]).map(it=>orderItemName(it)+' x'+it.qty).join('; ');
        rows.push([v.date, v.rep, UMCore.visitWith(v).join(' + '), type, channel, cname, c?c.cls||'':'', i===0?seen:'', i+1, i===0?prodNames:'', items, (o.gross||0).toFixed(3), o.discountPct||0, (o.discountAmount||0).toFixed(3), (o.total||0).toFixed(3), o.notes||'', '', i===0?(v.nextFollowUp||''):'', i===0?(v.notes||''):'', i===0?padsCell:'', i===0?padsDetail:''].concat(i===0?invCells(v):['','','','']));
      });
    }
  });
  return rows;
}
function buildClinicsCSV(){
  const rows = [['Clinic','Rep','Class','Account Type','Working Model','New Customer','Total Visits','Calls','Orders','Sales — ERP invoices (KD)','Orders logged (KD)','Last Visit','Next Follow-up','Status','Contact','Phone','Doctors','No-sales Reason','Profile Notes']];
  const erpBy = Object.create(null); // each clinic's invoices in the sales files uploaded, returns taken off
  UMCore.erpAttributedRows(digestData()).forEach(x => { if(x.clinicId) erpBy[x.clinicId] = (erpBy[x.clinicId] || 0) + x.r.net; });
  const anyErp = erpPeriods().length > 0;
  clinics.filter(c=>canViewClinic(c)).forEach(c=>{
    const docStr = (c.doctors||[]).map(d=>d.name+(d.title?' ('+d.title+')':'')).join('; ');
    // Compute from the visit log itself — c.lastVisit can go stale when a
    // visit is edited or deleted after the fact.
    const vs = visits.filter(v=>v.clinicId===c.id);
    const lastVisit = vs.reduce((m,v)=>v.date>m?v.date:m, c.lastVisit||'');
    const fieldCount = UMCore.fieldVisitsOf(vs).length;
    const callCount = vs.filter(v=>v.callOnly).length;
    const orderCount = vs.filter(v=>v.orderTaken).length;
    const rev = vs.reduce((s,v)=>s+(v.orderTotal||0),0);
    rows.push([c.name, c.rep||'', c.cls||'', c.account||'', clinicIsRx(c)?(clinicIsDirect(c)?'Prescription + Direct sales':'Prescription'):clinicIsDirect(c)?'Direct sales':'', c.isNew?'Yes':'No', fieldCount, callCount, orderCount, anyErp ? (erpBy[c.id] || 0).toFixed(3) : '', rev.toFixed(3), lastVisit||'', c.nextFollowUp||'', followStatus(c.nextFollowUp), c.contact||'', c.phone||'', docStr, c.noSaleReason||'', c.profileNotes||'']);
  });
  return rows;
}
function buildTasksCSV(range){
  const rows = [['Task','Rep','Status','Created','Due']];
  let list = visibleTasks();
  if(range) list = list.filter(t=>UMCore.inRange(t.created, range.from, range.to) || UMCore.inRange(t.dueDate, range.from, range.to));
  list.forEach(t=>{ rows.push([t.text, t.rep||'', t.done?'Done':'Open', t.created||'', t.dueDate||'']); });
  return rows;
}
function buildScorecardCSV(range){
  const rows = [['Rep','Visits','Orders','Sales — ERP invoices (KD)','Orders logged (KD)','Orders invoiced','Conversion %','Clinics Covered','Assigned Clinics','Coverage %','Priority Covered','Priority Assigned','Priority Coverage %','Overdue Follow-ups','Tasks Done','Tasks Total']];
  (currentUser.role==='supervisor' ? REPS : [currentUser.name]).forEach(r=>{
    // no range = everything (the export sheet's own choice), never the Report tab's current window
    const s = UMCore.computeRepScore(r, {visits: range ? UMCore.filterVisitsByRange(visits, range.from, range.to) : visits, clinics, tasks, today: todayStr()});
    const erp = erpRevenueForRange(range ? range.from : null, range ? range.to : null, r), fnl = UMCore.orderFunnel(orderData(), { from: range && range.from, to: range && range.to, rep: r, links: orderLinks() });
    rows.push([s.rep, s.visits, s.orders, erp != null ? erp.toFixed(3) : '', s.revenue.toFixed(3), fnl.invoiced, s.conversion, s.covered, s.assignedCount, s.coveragePct, s.priorityCovered, s.priorityAssignedCount, s.priorityPct, s.overdue, s.tasksDone, s.tasksTotal]);
  });
  return rows;
}
function buildDoctorsCSV(){
  const rows = [['Clinic','Rep','Doctor','Title']];
  clinics.filter(c=>canViewClinic(c)).sort((a,b)=>a.name.localeCompare(b.name)).forEach(c=>{
    (c.doctors||[]).forEach(d=>{ rows.push([c.name, c.rep||'', d.name, d.title||'']); });
  });
  return rows;
}
// ---- REAL .XLSX EXPORT ----
// CSVs opened in Excel auto-parse dates into wide "00:00:00" datetimes that
// render as #### in the default column width. A real workbook fixes it for
// good: text dates stay 'YYYY-MM-DD', every column is pre-sized to its
// content, the header row is bold and frozen. Built by hand (an xlsx is just
// a zip of XML parts, stored uncompressed) — no libraries.
const _crcTable = (()=>{ const t=new Uint32Array(256); for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c = c&1 ? 0xEDB88320 ^ (c>>>1) : c>>>1; t[n]=c; } return t; })();
function _crc32(u8){ let c=0xFFFFFFFF; for(let i=0;i<u8.length;i++) c = _crcTable[(c ^ u8[i]) & 0xFF] ^ (c>>>8); return (c ^ 0xFFFFFFFF) >>> 0; }
function _xmlEsc(v){ return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,''); }
function _colRef(i){ let r=''; i++; while(i>0){ r = String.fromCharCode(65 + ((i-1)%26)) + r; i = Math.floor((i-1)/26); } return r; }
function makeXlsx(rows, sheetName){
  const enc = new TextEncoder();
  const widths = [];
  rows.forEach(r=>r.forEach((v,i)=>{ const L = String(v==null?'':v).length; if(!widths[i] || L>widths[i]) widths[i]=L; }));
  const cols = widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${Math.min(45, Math.max(9, w+2))}" customWidth="1"/>`).join('');
  const body = rows.map((r,ri)=>{
    const cells = r.map((v,ci)=>{
      const ref = _colRef(ci)+(ri+1);
      if(typeof v === 'number' && isFinite(v)) return `<c r="${ref}" s="${ri===0?1:0}"><v>${v}</v></c>`;
      const sv = String(v==null?'':v);
      if(sv === '') return '';
      return `<c r="${ref}" s="${ri===0?1:0}" t="inlineStr"><is><t xml:space="preserve">${_xmlEsc(sv)}</t></is></c>`;
    }).join('');
    return `<row r="${ri+1}">${cells}</row>`;
  }).join('');
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${body}</sheetData></worksheet>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`;
  const parts = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${_xmlEsc((sheetName||'Sheet1').slice(0,31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', styles],
    ['xl/worksheets/sheet1.xml', sheet],
  ];
  // STORE-only zip
  const chunks = []; const central = []; let offset = 0;
  parts.forEach(([name, text])=>{
    const nameB = enc.encode(name), data = enc.encode(text), crc = _crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 0, true); lh.setUint32(10, 0, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
    lh.setUint16(26, nameB.length, true); lh.setUint16(28, 0, true);
    chunks.push(new Uint8Array(lh.buffer), nameB, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true); ch.setUint32(12, 0, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
    ch.setUint16(28, nameB.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nameB);
    offset += 30 + nameB.length + data.length;
  });
  const centralSize = central.reduce((a,c)=>a+c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, parts.length, true); end.setUint16(10, parts.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  const total = offset + centralSize + 22;
  const out = new Uint8Array(total); let pos = 0;
  [...chunks, ...central, new Uint8Array(end.buffer)].forEach(c=>{ out.set(c, pos); pos += c.length; });
  return out;
}
function downloadXlsx(filename, rows, sheetName){
  const bytes = makeXlsx(rows, sheetName);
  return tryDownload(filename, new Blob([bytes], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
function tryDownload(filename, content, mime, keepMs){
  try{
    // Excel needs a UTF-8 BOM to read Arabic clinic/doctor names correctly —
    // without it every non-ASCII cell turns into mojibake.
    const isCsv = !mime || mime.indexOf('csv') !== -1;
    if(isCsv && typeof content === 'string' && content.charCodeAt(0) !== 0xFEFF) content = '\ufeff' + content;
    const blob = content instanceof Blob ? content : new Blob([content], {type: mime || 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(()=>URL.revokeObjectURL(url), keepMs || 2000); // a large file (the full backup) can take a while to start on a phone
    return true;
  }catch(e){ console.error('download failed', e); return false; }
}
function exportRange(){
  const from = document.getElementById('expFrom')?.value || '';
  const to = document.getElementById('expTo')?.value || '';
  if(!from && !to) return null;
  return {from: from || null, to: to || null};
}
function exportSuffix(){
  const r = exportRange();
  return r ? `-${r.from||'start'}-to-${r.to||'today'}` : '';
}
function setExportPreset(days){
  const to = todayStr();
  if(days===0){ document.getElementById('expFrom').value=''; document.getElementById('expTo').value=''; }
  else{
    document.getElementById('expFrom').value = UMCore.periodBounds(days, to).from;
    document.getElementById('expTo').value = to;
  }
}
function openExport(){
  showModal(`
    <h3 style="margin-top:0;" data-ic="database" data-sections>Export &amp; backups</h3>
    <p style="color:var(--muted); font-size:13px; margin-top:-6px;">Downloads as CSV for Excel/Sheets or email. If a download doesn't start, use "Copy instead."</p>

    <div class="card" style="margin-bottom:14px;">
      <div style="font-weight:700; font-size:13.5px; margin-bottom:6px;">📅 Date range for exports</div>
      <p style="color:var(--muted); font-size:12px; margin:0 0 8px;">Applies to Visits, Scorecard and Tasks. Leave empty to export everything.</p>
      <div class="chip-row" style="margin-bottom:8px;">
        <div class="chip small" onclick="setExportPreset(7)">Last 7 days</div>
        <div class="chip small" onclick="setExportPreset(30)">This month</div>
        <div class="chip small" onclick="setExportPreset(90)">This quarter</div>
        <div class="chip small" onclick="setExportPreset(0)">Everything</div>
      </div>
      <div style="display:flex; gap:10px;">
        <div style="flex:1;"><label style="font-size:12px;">From</label><input type="date" id="expFrom"></div>
        <div style="flex:1;"><label style="font-size:12px;">To</label><input type="date" id="expTo"></div>
      </div>
    </div>

    <div class="export-section">
      <h4>Visits (full log, with order values)</h4>
      <div class="export-actions">
        <button class="btn secondary" onclick="downloadXlsx('ultramed-visits'+exportSuffix()+'.xlsx', buildVisitsCSV(exportRange()), 'Visits'); showToast('Downloading visits Excel')">Download Excel</button>
        <button class="btn secondary" onclick="showExportText('visitsExportText', rowsToCsv(buildVisitsCSV(exportRange())))">Copy instead</button>
      </div>
      <textarea class="export-textarea" id="visitsExportText" readonly></textarea>
    </div>

    <div class="export-section">
      <h4>Clinics (current status)</h4>
      <div class="export-actions">
        <button class="btn secondary" onclick="downloadXlsx('ultramed-clinics.xlsx', buildClinicsCSV(), 'Clinics'); showToast('Downloading clinics Excel')">Download Excel</button>
        <button class="btn secondary" onclick="showExportText('clinicsExportText', rowsToCsv(buildClinicsCSV()))">Copy instead</button>
      </div>
      <textarea class="export-textarea" id="clinicsExportText" readonly></textarea>
    </div>

    <div class="export-section">
      <h4>Doctors directory</h4>
      <div class="export-actions">
        <button class="btn secondary" onclick="downloadXlsx('ultramed-doctors.xlsx', buildDoctorsCSV(), 'Doctors'); showToast('Downloading doctors Excel')">Download Excel</button>
        <button class="btn secondary" onclick="showExportText('docsExportText', rowsToCsv(buildDoctorsCSV()))">Copy instead</button>
      </div>
      <textarea class="export-textarea" id="docsExportText" readonly></textarea>
    </div>

    <div class="export-section">
      <h4>Performance scorecard</h4>
      <div class="export-actions">
        <button class="btn secondary" onclick="downloadXlsx('ultramed-scorecard'+exportSuffix()+'.xlsx', buildScorecardCSV(exportRange()), 'Scorecard'); showToast('Downloading scorecard Excel')">Download Excel</button>
        <button class="btn secondary" onclick="showExportText('scoreExportText', rowsToCsv(buildScorecardCSV(exportRange())))">Copy instead</button>
      </div>
      <textarea class="export-textarea" id="scoreExportText" readonly></textarea>
    </div>

    <div class="export-section">
      <h4>Tasks</h4>
      <div class="export-actions">
        <button class="btn secondary" onclick="downloadXlsx('ultramed-tasks'+exportSuffix()+'.xlsx', buildTasksCSV(exportRange()), 'Tasks'); showToast('Downloading tasks Excel')">Download Excel</button>
        <button class="btn secondary" onclick="showExportText('tasksExportText', rowsToCsv(buildTasksCSV(exportRange())))">Copy instead</button>
      </div>
      <textarea class="export-textarea" id="tasksExportText" readonly></textarea>
    </div>

    ${currentUser.role==='supervisor'?`<div class="section-title" style="margin-top:4px;">Full backup to this device</div>
    <p style="color:var(--muted); font-size:12.5px; margin-top:-4px;">The daily backups below stay inside the same database as the data and keep only part of it. This takes everything — clinics, doctors, visits, sales files, targets, team, settings and the daily backups themselves — in one file you keep outside the app.</p>
    <button class="btn" style="margin:6px 0 14px;" onclick="openFullBackup()">💾 <span>Full backup — count and download everything</span></button>
    <div class="section-title" style="margin-top:4px;">Automatic backups</div>
    <p style="color:var(--muted); font-size:12.5px; margin-top:-4px;">Once a day a snapshot of the clinics, products, tasks and this month's visits is saved automatically, inside the same database. If those ever look wrong, you can restore an earlier day here.</p>
    <button class="btn" style="margin:6px 0 10px;" onclick="openClinicRecovery()">🔎 <span>Find missing clinics — brings back clinics only</span></button>
    <div id="backupList"><div style="color:var(--muted); font-size:13px;">Loading backups...</div></div>`:''}
  `);
  if(currentUser.role==='supervisor') renderBackupsList();
}
function showExportText(id, content){
  const el = document.getElementById(id);
  el.value = content;
  el.style.display = 'block';
  el.select();
  try{ document.execCommand('copy'); showToast('Copied — paste into a sheet'); }
  catch(e){ navigator.clipboard.writeText(content).then(()=>showToast('Copied — paste into a sheet')).catch(()=>showToast('Select the text above and copy manually')); }
}
async function renderBackupsList(){
  const el = document.getElementById('backupList');
  try{
    const list = await window.storage.list('snap_', true);
    const dates = (list && list.keys || []).map(k=>k.replace('snap_','')).sort().reverse();
    let html = '';
    for(const d of dates){
      let info = '';
      try{
        const res = await window.storage.get('snap_'+d, true);
        const snap = res ? UMCore.safeParse(res.value, null) : null;
        if(snap) info = `${(snap.clinics||[]).length} clinics · ${(snap.visits||[]).length} visits` + (snap.slim && snap.slim.photos ? ` · ${Number(snap.slim.photos)||0} photos without a preview` : '')
          + (snap.keptBeforeRestore ? ` · the data as it was before restoring the backup of ${esc(String(snap.keptBeforeRestore).slice(0, 10))}` : ''); // the copy a whole-day Restore kept first (v123 review)
      }catch(e){}
      html += `
      <div class="card row-between">
        <span>${esc(d)} <span style="color:var(--muted); font-size:11.5px;">${info}</span></span>
        <button class="btn secondary small" style="width:auto; margin:0;" onclick="restoreSnapshot('${jsArg(d)}')">Restore</button>
      </div>`;
    }
    if(!html) html = `<div style="color:var(--muted); font-size:13px;">No backups yet — one will be created automatically today.</div>`;
    // This phone's last daily backup that did not save (v123): said here, never only in the console.
    const sf = typeof snapFailInfo === 'function' ? snapFailInfo() : null;
    if(sf && sf.day === todayStr()){
      const why = sf.why === 'tooLarge' ? `Today's backup was not saved from this phone: it is too large for the cloud (${Math.round((sf.bytes || 0) / 1024)} KB, even without the photo previews). Take a Full backup above.`
        : sf.why === 'refused' ? "Today's backup was not saved from this phone: not allowed (ask the supervisor)."
        : "Today's backup was not saved from this phone yet — it tries again within the hour.";
      html = `<div class="card" style="border-inline-start:4px solid var(--coral); font-size:13px; margin-bottom:8px;">⚠️ ${esc(trOf(why) || why)}</div>` + html;
    } else if(!dates.includes(todayStr()) && typeof snapshotBlockedWhy === 'function' && snapshotBlockedWhy()){
      // Today has no backup yet and this phone is not taking one (round 3: it said nothing): why, and what ends it
      const why = snapshotBlockedWhy() === 'queued'
        ? "Today's backup has not been taken yet, and this phone is not taking it: changes on this phone are still waiting to upload. It is taken once they have uploaded — or by another phone of the team."
        : "Today's backup has not been taken yet, and this phone is not taking it: not every list on it came from the cloud (a read failed, or a list is shown from this phone's copy). It is taken once everything has loaded from the cloud — or by another phone of the team.";
      html = `<div class="card" data-snap-held style="border-inline-start:4px solid var(--amber); font-size:13px; margin-bottom:8px;">⚠️ ${esc(trOf(why) || why)}</div>` + html;
    }
    // Copies kept on THIS device — the last resort if every cloud backup is bad.
    const devRows = [['um_mirror_prev:clinics','A copy kept before the last big change','prev'],
                     ['um_mirror:clinics','The last copy this device saw','cur']]
      .map(([k,label,which])=>{
        let n = 0;
        try{ const arr = UMCore.safeParse(localStorage.getItem(k), null); n = Array.isArray(arr)?arr.length:0; }catch(e){}
        return n ? `<div class="card row-between">
          <span>📱 ${label} <span style="color:var(--muted); font-size:11.5px;">(${n} clinics)</span></span>
          <button class="btn secondary small" style="width:auto; margin:0;" onclick="restoreDeviceClinics('${jsArg(which)}')">Restore</button>
        </div>` : '';
      }).join('');
    el.innerHTML = html + devRows;
  }catch(e){
    el.innerHTML = `<div style="color:var(--muted); font-size:13px;">Couldn't load backups right now.</div>`;
  }
}
// ---- Full backup to this device (v120, supervisor) ----
// The daily backups (snap_*) sit in the same database as the data and keep
// only part of it (clinics, products, tasks, this month's visits, the list of
// sales files): they do not survive the loss of the project itself, and the
// team list, targets, account links, sales lines, older months' visits… are
// not in them at all. This reads EVERY document of the cloud collection — the
// daily backups too — straight from the server, part by part, and writes one
// file on the phone as it goes (UMCore.backupBuilder: each value exactly as
// stored, a manifest with every part's size, sha256 and record counts, one
// integrity code — scripts/backup/verify.js checks it). The text is folded
// into the file every megabyte, so the page never holds the whole account in
// its memory (a 47 MB account in a 128 MB JS heap: tests/e2e/full-backup.e2e.js). It writes nothing to the cloud. A part that cannot be read gives NO
// file and names the part; this phone's changes the cloud does not have yet
// (the outbox) are shown, and kept apart in the file. Supervisor only — the
// button, and every function below. The app has no way to restore this file:
// scripts/backup/restore.js puts it into a TEST cloud only.
let _fullBackup = null, _fullBackupRun = 0;
// The full backup file this sign-in last handed to the browser (the whole-day Restore asks for one, v123):
// { by, at, docHash, savedAt } — the file itself, not a later read (round 4: a new read cleared the
// file in memory but not the time of the earlier download, and the restore then counted the newer
// read — never downloaded — as the file on this device)
let _fullBackupSaved = null;
const BK_PAGE_MS = 90000, BK_GET_MS = 60000, BK_LIST_MS = 90000, BK_AHEAD = 4, BK_FOLD = 1048576;
const BK_UNIT_AR = { visits: 'زيارة', clinics: 'عيادة', doctors: 'طبيب', tasks: 'مهمة', entries: 'سجل', plans: 'خطة', files: 'ملف',
  accounts: 'حساب', people: 'شخص', products: 'منتج', types: 'نوع', guides: 'دليل', notes: 'ملاحظة', items: 'عنصر',
  deletes: 'عملية حذف', photos: 'صورة', messages: 'رسالة', memories: 'ذكرى', days: 'يوم' };
const BK_DAILY = { yes: 'In the daily backup', month: 'Daily backup: this month only', list: 'Daily backup: the list of files only, not their lines',
  no: 'Not in the daily backup', self: 'The daily backups themselves — in this file too' };
const BK_WHY = { timeout: 'no answer in time', error: 'the cloud refused or the connection dropped', gone: 'listed, then gone when read', 'not-text': 'not stored as text' };
function bkUnit(u){ return uiLang === 'ar' ? (BK_UNIT_AR[u] || u) : u; }
function bkSize(b){ return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
function bkNum(n){ return Number(n).toLocaleString('en-US'); }
// A file still held from an earlier read is dropped at every sign-in and
// sign-out (03-gate.js), and a read still running stops: nobody who signs in
// after the supervisor on the same phone gets his file.
function dropFullBackup(){ _fullBackup = null; _fullBackupRun++; _fullBackupSaved = null; }
// The sheet this run opened is still the one on screen.
function bkAlive(run){
  const back = document.getElementById('modalBack');
  return run === _fullBackupRun && !!document.getElementById('fullBackupBody') && !!back && back.classList.contains('show');
}
function bkBytes(s){ return typeof TextEncoder === 'function' ? new TextEncoder().encode(s) : UMCore.utf8Bytes(s); }
async function bkSha256(bytes){
  try{
    if(window.crypto && crypto.subtle && typeof crypto.subtle.digest === 'function'){
      const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      let h = '';
      for(let i = 0; i < d.length; i++) h += (d[i] < 16 ? '0' : '') + d[i].toString(16);
      return h;
    }
  }catch(e){}
  return UMCore.sha256Hex(bytes);   // an old WebView without crypto.subtle: the same SHA-256, from core.js
}
// The file, written as it is read: pieces of text folded into a Blob every
// megabyte (a Blob lives outside the page's JS memory).
function bkWriter(){
  const blobs = [];
  let strs = [], n = 0;
  return {
    push(s){ if(!s) return; strs.push(s); n += s.length; if(n >= BK_FOLD){ blobs.push(new Blob(strs)); strs = []; n = 0; } },
    blob(){ if(strs.length){ blobs.push(new Blob(strs)); strs = []; n = 0; } return new Blob(blobs, { type: 'application/json' }); }
  };
}
function bkProject(){
  const st = window.storage || {};
  if(st.kind === 'firestore' && FIREBASE_ENABLED) return FIREBASE_CONFIG.projectId;
  return st.kind === 'local' ? 'this browser only (no cloud)' : String(st.kind || 'unknown storage');
}
function bkFileName(){
  const d = new Date();
  return 'ultramed-full-backup-' + todayStr() + '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + '.json';
}
// Reads every document of the cloud, one at a time into take({key, value,
// updated}). The cloud adapter reads id ranges page by page (storage.scan,
// 01-config.js; UMCore.backupRanges covers every key once); any other store
// is listed, then read key by key, a few at a time (UMCore.backupReadOrder).
// Stops at the first part that cannot be read and returns {part, rest} —
// part: {key} | {range} | {list}, with why; rest: what was not read after it —
// or null when everything was read. Supervisor only.
async function readCloudForBackup(take, onProgress){
  if(!currentUser || currentUser.role !== 'supervisor') throw new Error('full backup: supervisor only');
  const st = window.storage;
  let n = 0;
  const got = async d => { await take(d); n++; if(onProgress) onProgress(n); };
  const why = e => /timeout/.test(String(e && e.message)) ? 'timeout' : 'error';
  if(typeof st.scan === 'function'){
    const ranges = UMCore.backupRanges();
    for(let i = 0; i < ranges.length; i++){
      const r = ranges[i];
      let after = null;
      for(;;){
        let page = null, err = null;
        for(let attempt = 0; attempt < 2 && !page; attempt++){   // one retry: a phone's connection drops for a moment
          if(attempt) await new Promise(res => setTimeout(res, 1500));
          try{ page = await withTimeout(st.scan({ from: r.from, to: r.to }, { after, limit: r.page }), BK_PAGE_MS); }catch(e){ err = e; page = null; }
        }
        if(!page) return { part: { range: r, why: why(err) }, rest: ranges.slice(i + 1) };
        const docs = page.docs || [];
        for(const d of docs){
          if(typeof d.value !== 'string') return { part: { key: d.key, why: 'not-text' }, rest: ranges.slice(i + 1) };
          await got(d);
        }
        if(docs.length < r.page) break;
        after = docs[docs.length - 1].key;
      }
    }
    return null;
  }
  let keys;
  try{ const l = await withTimeout(st.list('', true), BK_LIST_MS); keys = UMCore.backupReadOrder((l && l.keys) || []); }
  catch(e){ return { part: { list: true, why: why(e) }, rest: [] }; }
  let next = 0;
  const inflight = [];
  const pump = () => {
    while(inflight.length < BK_AHEAD && next < keys.length){
      const k = keys[next++];
      inflight.push({ k, p: withTimeout(st.get(k, true, { server: true }), BK_GET_MS).then(r => ({ r }), e => ({ e })) });
    }
  };
  pump();
  while(inflight.length){
    const { k, p } = inflight.shift();
    const { r, e } = await p;
    const rest = () => keys.slice(keys.indexOf(k) + 1);
    if(e) return { part: { key: k, why: why(e) }, rest: rest() };
    if(!r || r.value == null) return { part: { key: k, why: 'gone' }, rest: rest() };   // listed a moment ago, not readable now
    if(typeof r.value !== 'string') return { part: { key: k, why: 'not-text' }, rest: rest() };
    await got({ key: k, value: r.value, updated: typeof r.updated === 'number' ? r.updated : null });
    pump();
  }
  return null;
}
// This phone's changes the cloud does not have yet: every key in the outbox
// (its newest copy is on this phone only — um_mirror:<key>, the delete log in
// um_tombs), sales changes not saved, and (v122) the full visit photos this
// phone keeps until the cloud holds them — unless the read found them in the
// cloud (readKeys: the photo: keys the backup read; held: the photos this
// phone kept when the backup began). → [{key, from, value|null}]
function bkPending(readKeys, held, landedIds){
  const out = [], seen = new Set();
  outboxList().forEach(k => {
    if(seen.has(k)) return;
    seen.add(k);
    let v = null, from = null;
    try{
      if(k === 'tombs'){ v = localStorage.getItem('um_tombs'); from = 'um_tombs'; }
      else { v = mirrorGet(k); from = 'um_mirror:' + k; }
    }catch(e){}
    out.push({ key: k, from: v == null ? null : from, value: v == null ? null : String(v) });
  });
  if(_erpDirty && !seen.has('erpSales')){
    let v = null;
    try{ v = JSON.stringify(erpSales); }catch(e){}
    out.push({ key: 'erpSales', from: 'memory: sales changes not saved', value: v });
  }
  // the photos held when the backup began (held) and those held now; one this
  // phone no longer holds reached the cloud during the read and could not be
  // read again (landed: said so — it is not a change the cloud lacks), kept
  // from the copy taken at the start; one that landed during the read with no
  // copy here is listed too (landedIds), so the file never just leaves it out
  const photos = new Map();
  (held || []).forEach(r => { if(r && r.data) photos.set(r.id, r); });
  if(typeof _photoKept !== 'undefined') _photoKept.forEach(r => { if(r && r.data && !photos.has(r.id)) photos.set(r.id, r); });
  const holdsNow = id => typeof _photoKept !== 'undefined' && _photoKept.has(id) && !_photoKept.get(id).up;
  photos.forEach(r => {
    const k = 'photo:' + r.id;
    if(seen.has(k) || (readKeys && readKeys.has(k))) return;
    seen.add(k);
    if(!holdsNow(r.id)){ out.push({ key: k, from: "this phone's copy from when the backup began — it reached the cloud during the read and could not be read again", value: String(r.data), landed: true }); return; }
    out.push({ key: k, from: r.on === 'idb' ? 'IndexedDB um_photos' : r.on === 'ls' ? 'um_photo:' + r.id : 'memory: photo waiting to upload', value: String(r.data) });
  });
  (landedIds || []).forEach(id => {
    const k = 'photo:' + id;
    if(seen.has(k) || (readKeys && readKeys.has(k))) return;
    seen.add(k);
    out.push({ key: k, from: null, value: null, landed: true });
  });
  return out;
}
function bkWhy(w){ return w && BK_WHY[w] ? ` — <span>${esc(BK_WHY[w])}</span>` : ''; }
function bkPartLi(key, w){
  const label = UMCore.backupPartLabel(key);
  return `<li><span>${esc(label || 'Other document')}</span> <span data-notr dir="ltr">(${esc(key)})</span>${bkWhy(w)}</li>`;
}
function bkFailedHTML(res, err, n){
  const part = res && res.part, items = [], notRead = [];
  if(part){
    if(part.list) items.push(`<li><span>The list of the cloud's documents</span> <span data-notr dir="ltr">(list)</span>${bkWhy(part.why)}</li>`);
    else if(part.key != null) items.push(bkPartLi(part.key, part.why));
    else if(part.range && part.range.prefix) items.push(`<li><span>${esc(part.range.label)}</span> <span data-notr dir="ltr">(${esc(part.range.prefix)}…)</span>${bkWhy(part.why)}</li>`);
    else if(part.range){
      part.range.keys.forEach(k => items.push(bkPartLi(k)));
      items.push(`<li><span>and any other document kept between them</span>${bkWhy(part.why)}</li>`);
    }
    (res.rest || []).forEach(x => {
      if(typeof x === 'string') notRead.push(UMCore.backupPartLabel(x) || 'Other documents');
      else if(x.prefix) notRead.push(x.label);
      else x.keys.forEach(k => notRead.push(UMCore.backupPartLabel(k)));
    });
  }
  const later = [...new Set(notRead.filter(Boolean))];
  return `<div class="card" data-backup-failed style="margin-bottom:10px;">
      <div style="font-weight:700;">⚠️ <span>No backup file: the cloud could not be read completely.</span></div>
      ${items.length ? `<div style="font-size:12.5px; margin-top:6px;"><span>Could not be read:</span></div><ul style="margin:4px 0 0; padding-inline-start:18px; font-size:12.5px;">${items.join('')}</ul>` : ''}
      ${later.length ? `<div style="color:var(--muted); font-size:12px; margin-top:6px;"><span>Not read after it (the read stopped there):</span> ${later.map(l => `<span>${esc(l)}</span>`).join(' · ')}</div>` : ''}
      ${!part && err ? `<div style="color:var(--muted); font-size:12px; margin-top:4px;"><span>The read stopped on this phone:</span> <span data-notr dir="ltr">${esc(String((err && err.message) || err).slice(0, 160))}</span></div>` : ''}
      ${!part && !err && !n ? '<div style="color:var(--muted); font-size:12px; margin-top:4px;"><span>The cloud returned no documents.</span></div>' : ''}
      <div style="color:var(--muted); font-size:12px; margin-top:4px;"><span>Check the connection and try again. Nothing was changed.</span></div>
    </div>
    <button class="btn" onclick="openFullBackup()"><span>Try again</span></button>`;
}
function bkPendingHTML(pend, storeNotRead){
  const item = p => `<span>${esc(UMCore.backupPartLabel(p.key) || 'Other document')}</span> <span data-notr dir="ltr">(${esc(p.key)})</span>${p.value == null ? ' <span>(no copy on this phone)</span>' : ''}`;
  const waiting = pend.filter(p => !p.landed), landed = pend.filter(p => p.landed);
  let out = '';
  if(waiting.length) out += `<div class="card" data-backup-pending style="margin-bottom:10px; border-inline-start:4px solid var(--amber);">
      <div style="font-weight:700;">⚠️ <span>This phone has changes the cloud does not have yet:</span></div>
      <div style="margin-top:4px;">${waiting.map(item).join(' · ')}</div>
      <div style="color:var(--muted); font-size:12px; margin-top:4px;"><span>They are not part of the cloud copy. The file keeps this phone's copy of them apart, and a restore never writes them. Stay connected until they upload, then take the backup again.</span></div>
    </div>`;
  // a photo that reached the cloud while the backup read it (v122): not a change the cloud lacks
  if(landed.length) out += `<div class="card" data-backup-landed style="margin-bottom:10px; border-inline-start:4px solid var(--amber);">
      <div style="font-weight:700;">⚠️ <span>Reached the cloud while the backup was being read, and could not be read again:</span></div>
      <div style="margin-top:4px;">${landed.map(item).join(' · ')}</div>
      <div style="color:var(--muted); font-size:12px; margin-top:4px;"><span>The file keeps this phone's copy apart where there is one. Take the backup again to have them among the cloud's documents.</span></div>
    </div>`;
  // this phone's photo store did not answer: a photo still waiting on it is in no part of the file
  if(storeNotRead) out += `<div class="card" data-backup-store style="margin-bottom:10px; border-inline-start:4px solid var(--amber);">
      <div style="font-weight:700;">⚠️ <span>This phone's photo store did not answer:</span></div>
      <div style="color:var(--muted); font-size:12px; margin-top:4px;"><span>A photo still waiting on this phone may be missing from this file. Take the backup again later.</span></div>
    </div>`;
  return out;
}
function fullBackupLineHTML(s){
  const other = s.id === 'other', x = s.extra || {};
  const count = s.records == null ? '' : `<b>${bkNum(s.records)}</b>${s.unit ? ` <span data-notr>${esc(bkUnit(s.unit))}</span>` : ''}`;
  const facts = [];
  if(s.inside) facts.push('<span>Kept inside the clinics document</span>');
  else facts.push(`<span>Documents:</span> ${bkNum(s.docs)}`, `<span>Size:</span> <span data-notr>${bkSize(s.bytes)}</span>`);
  if(s.id === 'visits' && x.archivedMonths) facts.push(`<span>Past months:</span> ${bkNum(x.archivedMonths)}`);
  if(s.id === 'targets' && x.pastMonths) facts.push(`<span>Past months kept:</span> ${bkNum(x.pastMonths)}`);
  if(s.id === 'erpSales' && x.lines != null) facts.push(`<span>Invoice lines:</span> ${bkNum(x.lines)}`);
  if(s.id === 'erpSales' && x.staleChunks) facts.push(`<span>Earlier versions kept for a week:</span> ${bkNum(x.staleChunks)}`);
  if(s.id === 'snapshots' && x.oldest) facts.push(`<span>Days:</span> <span data-notr dir="ltr">${esc(x.oldest)} … ${esc(x.newest)}</span>`);
  if(s.updated) facts.push(`<span>Last change:</span> ${localDateStr(new Date(s.updated))}`);
  const warn = [];
  if(x.missingChunks) warn.push(`⚠️ <span>Parts of a sales file are missing from the cloud:</span> ${bkNum(x.missingChunks)}`);
  if(x.missingMonths && x.missingMonths.length) warn.push(`⚠️ <span>Months the visits list names whose document is not in the cloud:</span> <span data-notr dir="ltr">${x.missingMonths.map(esc).join(', ')}</span>`);
  if(s.unreadable && s.unreadable.length) warn.push(`⚠️ <span>Not in the expected form — kept in the file exactly as stored:</span> <span data-notr dir="auto">${s.unreadable.map(esc).join(', ')}</span>`);
  return `<div class="card" data-set="${esc(other ? 'other:' + s.key : s.id)}" style="padding:9px 12px; margin-bottom:6px;">
    <div class="row-between" style="gap:8px;">${other
      ? `<span style="font-weight:700;"><span data-notr dir="auto">${esc(s.key)}</span> <span style="font-weight:400; color:var(--muted); font-size:11.5px;">(<span>other document</span>)</span></span>`
      : `<span style="font-weight:700;">${esc(s.label)}</span>`}<span data-count style="white-space:nowrap;">${count}</span></div>
    <div style="color:var(--muted); font-size:11.5px; margin-top:2px;">${facts.join(' · ')}</div>
    <div style="font-size:11.5px; margin-top:2px;"><span>${BK_DAILY[s.daily] || BK_DAILY.no}</span></div>
    ${warn.map(w => `<div style="color:#B3261E; font-size:11.5px; margin-top:2px;">${w}</div>`).join('')}
  </div>`;
}
async function openFullBackup(){
  if(!requireAdmin()) return;
  const run = ++_fullBackupRun, by = currentUser.name;
  _fullBackup = null;
  showModal(`<h3 style="margin-top:0;" data-ic="download">💾 <span>Full backup</span></h3>
    <p style="color:var(--muted); font-size:12.5px; margin-top:-6px;"><span>This screen only reads — nothing in the cloud changes.</span></p>
    <div id="fullBackupBody" style="font-size:13px;"><div><span>Reading every record in the cloud…</span></div>
      <div style="color:var(--muted); font-size:12px; margin-top:4px;"><span>Documents read so far:</span> <b id="fullBackupCount">0</b></div></div>`);
  const startedAt = Date.now();
  const b = UMCore.backupBuilder({ app: APP_REV, project: bkProject(), takenAt: new Date(startedAt).toISOString(), takenBy: by });
  const w = bkWriter();
  const docHash = {}; // the sha256 of each document a whole-day Restore may replace, as this file holds it (round 3: restoreCover)
  w.push(b.head());
  let res = null, err = null, stopped = false;
  const readPhotos = new Set(); // the photo: documents the read found (a photo still kept on this phone is in the file once)
  // The photos this phone keeps as the read begins (v122): one that lands
  // while the cloud is read may already be past the photos' part of the read,
  // and gone from the phone by the end — it was in neither part of the file.
  if(typeof photoReadKept === 'function') await photoReadKept().catch(() => {}); // photos an earlier session left waiting here
  if(!bkAlive(run) || !currentUser || currentUser.name !== by) return;
  const heldAtStart = typeof _photoKept !== 'undefined' ? [..._photoKept.values()].filter(r => r && r.data && !r.up).map(r => ({ id: r.id, data: r.data, on: r.on })) : [];
  const storeNotRead = typeof _photoRead !== 'undefined' && !_photoRead; // said on the screen: what it keeps may be in no part of the file
  const landedAtStart = new Set(typeof _photoLanded !== 'undefined' ? _photoLanded : []);
  try{
    res = await readCloudForBackup(async d => {
      if(!bkAlive(run)){ stopped = true; throw new Error('the sheet was closed'); }
      if(String(d.key).startsWith('photo:')) readPhotos.add(String(d.key));
      const bytes = bkBytes(d.value), sha = await bkSha256(bytes);
      if(RESTORE_DOC_RE.test(String(d.key))) docHash[d.key] = sha;
      w.push(b.addDoc(d.key, d.value, d.updated, sha, bytes.length));
    }, n => { const el = document.getElementById('fullBackupCount'); if(el && run === _fullBackupRun) el.textContent = bkNum(n); });
  }catch(e){ err = e; if(!stopped) console.error('full backup: read', e); }
  if(!bkAlive(run) || !currentUser || currentUser.name !== by) return;   // closed, opened again, or someone else signed in
  const body = document.getElementById('fullBackupBody');
  if(err || res || !b.documents()){ body.innerHTML = bkFailedHTML(res, err, b.documents()); return; }
  // A photo held at the start that the read did not find and this phone no
  // longer waits on has landed meanwhile — as has any photo this phone saw land
  // during the read (read from a store that answered late, or a second tab's):
  // read now, it is one of the cloud's documents (else it is listed apart, below).
  const landedDuring = typeof _photoLanded !== 'undefined' ? [..._photoLanded].filter(id => !landedAtStart.has(id)) : [];
  const reread = heldAtStart.map(r => r.id).concat(landedDuring.filter(id => !heldAtStart.some(r => r.id === id)));
  for(const id of reread){
    const k = 'photo:' + id, now = typeof _photoKept !== 'undefined' ? _photoKept.get(id) : null;
    if(readPhotos.has(k) || (now && !now.up)) continue;
    let got = null;
    try{ got = await withTimeout(window.storage.get(k, true, { server: true }), BK_GET_MS); }catch(e){}
    if(!bkAlive(run) || !currentUser || currentUser.name !== by) return;
    if(!got || typeof got.value !== 'string') continue;
    readPhotos.add(k);
    const bytes = bkBytes(got.value);
    w.push(b.addDoc(k, got.value, typeof got.updated === 'number' ? got.updated : null, await bkSha256(bytes), bytes.length));
  }
  // this phone's changes the cloud does not have yet: kept apart, never mixed into the cloud copy
  const pend = bkPending(readPhotos, heldAtStart, landedDuring);
  w.push(b.pendingStart());
  for(const p of pend){
    const bytes = p.value == null ? null : bkBytes(p.value);
    w.push(b.addPending(p.key, p.from, p.value, bytes ? await bkSha256(bytes) : null, bytes ? bytes.length : 0));
  }
  const sha = await bkSha256(bkBytes(b.canonical()));
  w.push(b.tail(sha));
  const blob = w.blob();
  if(!bkAlive(run) || currentUser.name !== by) return;
  const inv = b.inventory();
  _fullBackup = { name: bkFileName(), blob, by, sha, documents: b.documents(), docHash, at: startedAt };
  body.innerHTML = `
    <div class="card" data-backup-summary style="margin-bottom:10px;">
      <div><span>Documents read:</span> <b>${bkNum(b.documents())}</b> · <span>File size:</span> <b data-notr>${bkSize(blob.size)}</b></div>
      <div style="color:var(--muted); font-size:12px; margin-top:4px;"><span>Every document of the cloud, the daily backups too, exactly as stored.</span></div>
      <div style="color:var(--muted); font-size:12px; margin-top:4px;"><span>Integrity code (sha256):</span> <span data-notr dir="ltr" style="font-family:monospace;">${esc(sha.slice(0, 16))}…</span></div>
    </div>
    ${bkPendingHTML(pend, storeNotRead)}
    <button class="btn" data-backup-download onclick="downloadFullBackup()">⬇️ <span>Download the backup file</span></button>
    <p style="color:var(--muted); font-size:12px; margin:4px 0 12px;"><span>Keep the file outside the app — Google Drive, e-mail or a computer. It holds customer, sales and team data: do not share it.</span></p>
    <div class="section-title" style="margin-top:4px;"><span>What the cloud holds</span></div>
    ${inv.sets.map(fullBackupLineHTML).join('')}`;
}
function downloadFullBackup(){
  if(!requireAdmin()) return;
  const b = _fullBackup;
  if(!b || b.by !== currentUser.name){ showToast('Read the cloud again before downloading'); return; }
  const ok = tryDownload(b.name, b.blob, 'application/json', 120000);
  // saved: recorded on the backup itself (a whole-day Restore that would replace today's backup asks for this first, v123)
  if(ok){ b.savedAt = Date.now(); _fullBackupSaved = { by: b.by, at: b.at, docHash: b.docHash, savedAt: b.savedAt }; }
  showToast(ok ? 'Download started — keep the file outside the app' : 'The file could not be prepared on this device — try again');
}
// ---- Missing clinics, from the daily backups (v116) ----
// A clinic a backup holds and the live list does not: listed with its owner
// and the last day a backup had it, and brought back on its own — the visits,
// tasks and sales files stay exactly as they are (the whole-day Restore below
// replaces this month's visits and the tasks too). Deleted in the app (recycle
// bin / delete log) = not ticked; nothing is written before the tap.
let _recov = null;
async function openClinicRecovery(){
  if(!requireAdmin()) return;
  if(_loadFailed.clinics || _mirrorUsed.clinics){ showToast('⚠️ The clinic list did not load from the cloud — check the connection and open this again'); return; }
  showModal(`<h3 style="margin-top:0;" data-ic="search">🔎 <span>Missing clinics</span></h3><div id="recovBody" style="color:var(--muted); font-size:13px;"><span>Reading the daily backups…</span></div>`);
  const snaps = [];
  try{
    const list = await window.storage.list('snap_', true);
    for(const k of (list && list.keys || [])){
      const res = await window.storage.get(k, true).catch(() => null);
      const snap = res ? UMCore.safeParse(res.value, null) : null;
      if(snap && Array.isArray(snap.clinics)) snaps.push({ date: k.replace('snap_', ''), clinics: snap.clinics });
    }
  }catch(e){ console.error('recovery: backups', e); }
  const body = document.getElementById('recovBody');
  if(!body) return;   // the sheet was closed meanwhile
  if(!snaps.length){ body.innerHTML = '<span>No backup could be read right now — check the connection and try again.</span>'; return; }
  const res = UMCore.clinicsMissingFromBackups(storedClinics(), snaps, {
    binIds: ((recycleBin && recycleBin.clinics) || []).map(x => x && x.id), tombIds: [...tombSet('clinics')], staff: staff.map(s => s.name) });
  _recov = { res, picked: new Set(res.missing.filter(m => !m.deleted).map(m => m.id)) };
  renderClinicRecovery();
}
function renderClinicRecovery(){
  const body = document.getElementById('recovBody');
  if(!body || !_recov) return;
  const r = _recov.res, drops = r.people.filter(p => p.most > p.now);
  const people = r.people.map(p => `<div class="row-between" data-person="${esc(p.rep)}" style="padding:4px 0; border-bottom:1px solid var(--line); ${p.most > p.now ? 'color:var(--coral-ink); font-weight:700;' : ''}">
      <span>${esc(p.rep)}</span><span><span>now</span> ${p.now} · <span>most in a backup</span> ${p.most}${p.mostDate ? ' (' + fmtDate(p.mostDate) + ')' : ''}</span></div>`).join('');
  const off = r.offTeam.map(n => `<div style="color:var(--amber-ink); font-size:12.5px; margin-top:4px;">⚠️ <b>${esc(n)}</b> · <span>not on the team list: clinics recorded under this name have no owner on the team until the name is added again exactly (Admin → Team).</span></div>`).join('');
  const why = m => m.deleted === 'bin' ? ' · <span>deleted in the app (recycle bin)</span>' : m.deleted === 'log' ? ' · <span>deleted in the app</span>' : '';
  const rows = r.missing.map(m => `<label style="display:flex; gap:10px; align-items:flex-start; padding:8px 2px; border-bottom:1px solid var(--line); font-size:13px;">
      <input type="checkbox" data-recov="${esc(m.id)}" ${_recov.picked.has(m.id) ? 'checked' : ''} onchange="recovToggle(this.dataset.recov, this.checked)">
      <span><b dir="auto">${esc(m.clinic.name || m.id)}</b><br><span style="color:var(--muted); font-size:12px;">${esc(m.clinic.rep || '—')} · <span>last in a backup</span> ${fmtDate(m.lastSeen)}${why(m)}</span></span></label>`).join('');
  body.style.color = '';
  body.innerHTML = `
    <div style="font-size:12.5px; color:var(--muted); margin-bottom:6px;"><span>Open clinics per person: now, and the most any daily backup had.</span></div>
    ${people}${off}
    <div class="section-title" style="margin-top:14px;"><span>In a backup, not in the list now</span> (${r.missing.length})</div>
    ${rows || `<div class="empty"><span>${drops.length ? 'No clinic is missing — the counts above changed because clinics moved to another owner or were closed.' : 'No clinic is missing.'}</span></div>`}
    ${r.missing.length ? `<div style="color:var(--muted); font-size:12px; margin:8px 0;"><span>Only the ticked clinics come back, as the backup holds them. Visits, tasks and sales files are not touched.</span></div>
    <button class="btn" id="recovGo" onclick="restoreMissingClinics()">♻️ <span>Bring back the ticked clinics</span> (<span id="recovN">${_recov.picked.size}</span>)</button>` : ''}
    <div id="recovNote" style="font-size:12.5px; margin-top:8px;"></div>`;
}
function recovToggle(id, on){
  if(!_recov) return;
  if(on) _recov.picked.add(id); else _recov.picked.delete(id);
  const n = document.getElementById('recovN'); if(n) n.textContent = _recov.picked.size;
}
async function restoreMissingClinics(){
  if(!requireAdmin() || !_recov) return;
  const pick = _recov.res.missing.filter(m => _recov.picked.has(m.id));
  if(!pick.length){ showToast('Nothing ticked'); return; }
  const btn = document.getElementById('recovGo'); if(btn) btn.disabled = true;
  const live = new Set(storedClinics().map(c => c && c.id));
  const back = pick.filter(m => !live.has(m.id)).map(m => normalizeClinic(JSON.parse(JSON.stringify(m.clinic))));
  const ids = back.map(c => c.id);
  // the delete log first — otherwise the next merge would remove them again
  await untombMany({ clinics: ids });
  clinics = clinics.concat(back); hidePlaceholderClinics();
  const idSet = new Set(ids), before = ((recycleBin && recycleBin.clinics) || []).length;
  if(recycleBin && recycleBin.clinics) recycleBin.clinics = recycleBin.clinics.filter(x => !(x && idSet.has(x.id)));
  const r = await persistFor('clinics');
  const rb = (recycleBin && recycleBin.clinics && recycleBin.clinics.length !== before) ? await persistTold('recycleBin') : null;
  renderAll();
  const note = document.getElementById('recovNote');
  const ok = r.ok || sentSince('clinics', r);
  const onPhone = !ok && !!(r.outcome && r.outcome.queued && r.outcome.mirrored && !r.outcome.tooLarge);
  const fail = ok || onPhone ? null : saveFailText(r, 'clinics'); // refused, too large, not saved: never "uploads when the connection is back"
  const msg = ok ? `✅ ${ids.length} <span>clinics are back in the list and saved.</span>` : onPhone ? `⚠️ ${ids.length} <span>clinics are back on this device; the save has not reached the cloud yet — it uploads when the connection is back.</span>`
    : `⚠️ <span>${esc(trOf((fail && fail[0]) || '') || (fail && fail[0]) || 'Not saved')}</span>`;
  if(ok && rb && !rb.ok) showToast(`✅ ${ids.length} clinics brought back — but the recycle bin was not updated: they may still show there. Do not restore them from the bin.`, 6000);
  else if(ok || onPhone) showToast(ok ? `✅ ${ids.length} clinics brought back` : '⚠️ Brought back on this device — not saved to the cloud yet', 4000);
  else saveToast(r, 'clinics', '');
  // the sheet as it is now: what is still missing, if anything
  await openClinicRecovery();
  const n2 = document.getElementById('recovNote'); if(n2) n2.innerHTML = msg; else if(note) note.innerHTML = msg;
}
// v121: a refresh on its way must not put the replaced lists back over a restore (holdRefresh, 04).
// v123 review: the lists are read again first — what the restore counts, keeps
// and removes is the cloud's as it is now, never an older copy on this phone,
// and a list that does not load stops it (restoreSnapshotNow).
async function restoreSnapshot(dateStr){
  if(!requireAdmin()) return;
  try{ await loadAll(); }catch(e){ console.warn('restore: the read before it', e); }
  const r = await holdRefresh(() => restoreSnapshotNow(dateStr));
  // a restore that stopped after its first write: the lists and their merge bases are read again from the cloud
  if(r === 'stopped'){ try{ await loadAll(); }catch(e){ console.warn('restore: the read after it stopped', e); } }
  return r;
}
// v123: the product catalog is no longer part of a whole-day restore (it
// replaced the catalog without saying so: prices, catalog additions and
// materials since that day were undone), and today's data is kept before
// anything changes — as today's backup.
// Round 3: a restore removes only what is kept somewhere it can be brought back
// from, said in its question, and checked against the cloud as it is now:
//  - today has no backup yet → the data as it is now becomes today's backup
//    first (created only if there is still none: never written over one);
//  - today's backup exists (the daily one, or the copy an earlier restore kept)
//    or it is today's own backup being restored (R3) → today's backup is never
//    replaced; each document the restore replaces must be, exactly as the
//    cloud holds it now, in the full backup saved to this device (its sha256
//    as the file holds it) — or, after a restore of this phone's that stopped
//    and put everything back, in the copy it kept as today's backup — else
//    nothing changes and a (new) full backup is asked for;
//  - the clinics, tasks and visits are read again right after the question,
//    and written only over exactly that (compare-and-set): a change made on
//    another phone in between stops the restore, and what it had written is
//    put back — nothing changed, said on the screen.
// (Until round 3 a full backup downloaded within the hour counted, and the
// question said the data as it is now was in it — false for a visit logged
// after it; a second restore of an earlier day wrote over the copy the first
// one had kept.)
const RESTORE_DOC_RE = /^(clinics|tasks|visits|visitsArch:\d{4}-\d{2})$/;
let _restoreKept = null; // { day, at, dateStr, hash: { key: sha256 } } — the documents this phone kept as today's backup before restoring
function restoreHHMM(t){ const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
async function restoreReadNow(keys){
  const out = {};
  await Promise.all(keys.map(async k => {
    const r = await withTimeout(window.storage.get(k, true, { server: true }), 15000);
    out[k] = r && r.value != null ? String(r.value) : null;
  }));
  return out;
}
async function restoreSha(str){ return str == null ? null : bkSha256(bkBytes(str)); }
// Where each document as it is now is kept, so the restore may replace it:
// → { ok, sources: [text…], missing: [key…] }
async function restoreCover(now, keys){
  const today = todayStr(), fb = fullBackupOnDevice();
  const sources = new Set(), missing = [];
  for(const k of keys){
    const cur = now[k];
    const h = await restoreSha(cur);
    if(_restoreKept && _restoreKept.day === today && Object.prototype.hasOwnProperty.call(_restoreKept.hash, k) && _restoreKept.hash[k] === h){ sources.add(`today's backup (the data as it was before your restore at ${restoreHHMM(_restoreKept.at)})`); continue; }
    if(fb && (fb.docHash[k] || null) === h){ sources.add(`the full backup saved to this device at ${restoreHHMM(fb.at)}`); continue; }
    missing.push(k);
  }
  return { ok: !missing.length, sources: [...sources], missing };
}
const RESTORE_KEY_NAME = { clinics: 'the clinics', tasks: 'the tasks', visits: "this month's visits" };
function restoreKeyName(k){ return RESTORE_KEY_NAME[k] || (/^visitsArch:/.test(k) ? "this month's visits" : k); }
// The full backup file saved to this device by this sign-in — only a file that was downloaded
// counts (round 4), never a read whose sheet was closed without Download.
function fullBackupOnDevice(){ return _fullBackupSaved && currentUser && _fullBackupSaved.by === currentUser.name ? _fullBackupSaved : null; }
function restoreAskFullBackup(sameDay, cover, saved){
  const changed = [...new Set(cover.missing.map(restoreKeyName))].join(', ');
  const why = saved
    ? `${changed} changed after the full backup on this device was made (at ${restoreHHMM(saved.at)}): what changed since is in no backup, and this restore would remove it.`
    : (sameDay ? "This restores today's own backup, so the data as it is now cannot be kept as today's backup — that would replace the very backup being restored."
      : "Today already has its backup (the daily one, or the data an earlier restore kept), and a restore never replaces it.");
  const held = _fullBackup && currentUser && _fullBackup.by === currentUser.name && !_fullBackup.savedAt ? _fullBackup : null;
  const unsaved = held ? `The full backup read at ${restoreHHMM(held.at)} was not downloaded to this device, so it does not count.` : '';
  showModal(`<h3 style="margin-top:0;" data-ic="download" data-tone="warn">💾 <span>First, a full backup to this device</span></h3>
    <p style="font-size:13px; line-height:1.6;"><span>${esc(trOf(why) || why)}</span></p>${unsaved ? `
    <p style="font-size:13px; line-height:1.6;"><span>${esc(trOf(unsaved) || unsaved)}</span></p>` : ''}
    <p style="font-size:13px; line-height:1.6;"><span>Save a full backup to this device now: it keeps everything as it is, today's backup too. Then tap Restore again.</span></p>
    <p style="color:var(--muted); font-size:12.5px;"><span>Nothing was changed.</span></p>
    <button class="btn" onclick="openFullBackup()">💾 <span>Full backup first</span></button>`);
}
async function restoreSnapshotNow(dateStr){
  if(!requireAdmin()) return; // a restore replaces the whole team's data
  // A backup of another month holds THAT month's visits: written over this
  // month, it would erase every visit the team logged since the 1st (v121).
  if(String(dateStr).slice(0, 7) !== todayStr().slice(0, 7)){
    showToast('This backup is from another month: restoring it would erase this month\'s visits. To bring back clinics, use "Find missing clinics".', 7000);
    return;
  }
  let snap;
  try{
    const res = await window.storage.get('snap_'+dateStr, true);
    if(!res){ showToast('Backup not found'); return; }
    snap = UMCore.safeParse(res.value, null);   // (no "__proto__" key reaches the restore, v129)
    if(!snap || typeof snap !== 'object') throw new Error('the backup is not a JSON object');
  }catch(e){ console.error(e); showToast('Restore failed — the backup could not be read'); return; }
  const today = todayStr(), todayKey = 'snap_' + today, monthKey = UMCore.visitsArchKey(today.slice(0, 7));
  // The lists it counts, keeps and replaces must be the cloud's (v123 review):
  // a read that failed, a list served from this phone's copy or a change still
  // waiting in the queue would make its counts wrong and the copy it keeps
  // empty — this month's visits were erased everywhere while the confirmation
  // promised a copy.
  const notRead = ['clinics', 'tasks', 'visits'].filter(k => _loadFailed[k] || _mirrorUsed[k] || outboxHas(k) || (k === 'visits' && typeof visitsUnread === 'function' && visitsUnread())); // (v126 review 2: the visits not read from the cloud this session)
  // a past month on screen that came from this phone's store (v126) is read from the cloud first: the copy the restore
  // keeps (today's backup) counts the visits of every month — asked for now, so a tap a moment later goes ahead
  if(!notRead.length && !_seedClinics && !_bootCrashed && typeof keptOnScreen === 'function' && keptOnScreen()){
    visitsConfirmKept().then(r => { if(r && r.changed) renderAll(); }).catch(() => {});
    showToast('Restore stopped — this phone first reads the past months again from the cloud (it is showing its own copy of them). Nothing was changed. Try again in a minute.', 8000);
    return;
  }
  if(notRead.length || _seedClinics || _bootCrashed){
    showToast('Restore stopped — the clinics, tasks or visits on this device did not all load from the cloud, or changes on this device have not reached it yet. Nothing was changed. Check the connection, then try again.', 8000);
    return;
  }
  // The documents it replaces, exactly as the cloud holds them now (round 3),
  // and whether today already has its backup.
  const keys = ['clinics', 'tasks', 'visits', monthKey];
  const sameDay = dateStr === today;
  let now;
  try{ now = await restoreReadNow(sameDay ? keys : keys.concat([todayKey])); }
  catch(e){ showToast('Restore stopped — the cloud could not be read just now. Nothing was changed.', 6000); return; }
  const hasToday = sameDay || now[todayKey] != null;
  delete now[todayKey];
  let cover = null;
  if(hasToday){
    cover = await restoreCover(now, keys);
    if(!cover.ok){ restoreAskFullBackup(sameDay, cover, fullBackupOnDevice()); return; }
  }
  // What the restore removes, said before anything changes (from the documents as read now).
  const P = s => { const v = UMCore.safeParse(s, null); return Array.isArray(v) ? v : []; };
  const held = list => new Set((Array.isArray(list) ? list : []).map(x => x && x.id));
  const hc = held(snap.clinics), ht = held(snap.tasks), hv = held(snap.visits);
  const goneC = P(now.clinics).filter(c => c && !hc.has(c.id)).length;
  const goneT = P(now.tasks).filter(t => t && !ht.has(t.id)).length;
  const goneV = P(now.visits).filter(v => v && !hv.has(v.id)).length;
  const ask = `Restore data from ${dateStr}? The clinics, tasks and this month's visits become that day's backup: ${goneC} clinics, ${goneT} tasks and ${goneV} visits of this month that it does not hold are removed. Past months' visits, the sales files and the product catalog stay as they are. `
    + (hasToday ? `Everything it replaces is, as it is now, in ${cover.sources.join(' or in ')} (checked just now). Today's backup stays as it is.` : 'First, the data as it is now is kept as today\'s backup.');
  if(!confirm(trOf(ask) || ask)) return;
  // Read again: a change made while the question was open stops it (nothing changed).
  let again;
  try{ again = await restoreReadNow(keys); }
  catch(e){ showToast('Restore stopped — the cloud could not be read just now. Nothing was changed.', 6000); return; }
  const moved = keys.filter(k => again[k] !== now[k]);
  if(moved.length){
    showToast(`Restore stopped — ${[...new Set(moved.map(restoreKeyName))].join(', ')} changed on another phone while the question was open. Nothing was changed. Tap Restore again to see the new counts.`, 8000);
    return;
  }
  // Today's data first (no backup yet today): created only if there is still none.
  // Measured like the daily backup (v123): above 900 KB the visits keep their
  // photo ids without previews; still too large for the cloud, it stops here.
  if(!hasToday){
    const liveNow = P(now.visits), monthNow = now[monthKey] != null ? P(now[monthKey]) : null;
    const keptVisits = monthNow ? UMCore.visitsAssemble(liveNow, { [today.slice(0, 7)]: monthNow }, today) : liveNow;
    const vp = UMCore.visitsPartition(visits, today); const visitsMonths = {}; Object.keys(vp.months).forEach(m => { visitsMonths[m] = vp.months[m].length; });
    const erpIndex = (!_loadFailed.erpSales && !_mirrorUsed.erpSales && !erpPeriods().some(p => p && p.rowsMissing)) ? UMCore.erpSplitForStorage(erpSales).index : undefined;
    const doc = { clinics: P(now.clinics), products, visits: keptVisits, visitsMonths, tasks: P(now.tasks), erpIndex, ts: new Date().toISOString(), keptBeforeRestore: dateStr };
    const keep = UMCore.snapshotPayload(doc, { slimAt: SNAP_SLIM_BYTES, max: DOC_MAX_BYTES });
    if(keep.tooLarge){ showToast(`Restore stopped — today's data is too large for a backup in the cloud (${Math.round(keep.bytes / 1024)} KB). Nothing was changed.`, 7000); return; }
    let made = false;
    try{
      const r = await storageUpdate('snap_' + today, cur => cur == null ? keep.str : null, 20000);
      made = r != null;
    }catch(e){ console.error('restore: keeping today\'s data', e); showToast('Restore stopped — today\'s data could not be kept first. Nothing was changed.', 6000); return; }
    if(!made){ showToast('Restore stopped — another phone saved today\'s backup a moment ago, and a restore never replaces it. Nothing was changed. Tap Restore again.', 8000); return; }
    snapDone(today); // today's backup exists now: a failure noted earlier today is over
    const hash = {}; for(const k of keys) hash[k] = await restoreSha(now[k]);
    _restoreKept = { day: today, at: Date.now(), dateStr, hash };
  }
  // The lists to write, and the memory to put back if the restore stops.
  const before = { clinics, visits, tasks, hidden: typeof hiddenPlaceholderClinics !== 'undefined' ? hiddenPlaceholderClinics : null };
  const putBack = () => { clinics = before.clinics; visits = before.visits; tasks = before.tasks; if(before.hidden && typeof hiddenPlaceholderClinics !== 'undefined') hiddenPlaceholderClinics = before.hidden; renderAll(); };
  const nextClinics = normalizeClinics(JSON.parse(JSON.stringify(snap.clinics || [])));
  // The backup holds the visits of ITS month; older months live in their own
  // archive documents and are kept as they are. A backup saved without the
  // photo previews (too large, v123) takes the preview this phone holds under
  // the same photo id.
  const snapVisits = typeof UMCore.fillSnapThumbs === 'function' ? UMCore.fillSnapThumbs(snap.visits, visits).visits : snap.visits;
  const nextVisits = UMCore.visitsAssemble(Array.isArray(snapVisits) ? snapVisits : [], visitsArchivesObj(), todayStr());
  const nextTasks = Array.isArray(snap.tasks) ? snap.tasks : [];
  const sets = { clinics: nextClinics.map(c => c.id), visits: nextVisits.map(v => v.id), tasks: nextTasks.map(t => t.id) };
  const revived = tombsOf(sets); // the deletes this restore clears: put back if it stops
  // [key, text being written, text before] — noted BEFORE each write, so a write whose
  // answer never came is checked too; put back in reverse if a later step stops
  const wrote = [];
  const kept = hasToday ? cover.sources.join(' or in ') : "today's backup (the data as it was before this restore)";
  // Round 4: a write whose answer did not come in time is UNKNOWN, never "unchanged" — its commit
  // may still be on its way (it landed after "Nothing was changed" and removed what the restore
  // was stopped for). Each write is followed (w.p: the write itself); once the restore stops, a
  // run of its writes writes nothing (cancelled), the document is written as it was all the same
  // (a commit still on its way then finds it changed and runs again), and a write that lands late
  // anyway is put back when it does — said on the screen.
  let cancelled = false;
  const follow = w => p => { w.p = p; w.settled = false; p.then(() => { w.settled = true; }, () => { w.settled = true; }); };
  const stop = async (why, e) => {
    if(e) console.error('restore stopped', e);
    cancelled = true;
    // every document it touched: as it was before (nothing to do), still what the restore wrote
    // (put back), or something else / no answer (it cannot be put back from here)
    let clean = true; const open = [];
    for(const w of wrote.slice().reverse()){
      const [k, str, prev] = w;
      const pending = !!(w.p && !w.settled); // no answer yet: it may still land
      let state = 'unknown';
      try{
        await storageUpdate(k, cur => {
          const c = cur == null ? null : String(cur);
          state = c === prev ? 'same' : c === str ? 'ours' : 'other';
          return (state === 'ours' || (state === 'same' && pending)) && prev != null ? prev : null;
        }, 15000);
        if(state === 'ours' && prev == null) state = 'other'; // there was no document before: nothing to write back
      }catch(e2){ state = 'unknown'; }
      if(pending) open.push(w);
      if(state !== 'same' && state !== 'ours') clean = false;
    }
    const tb = Object.keys(revived).length ? await retombMany(revived).catch(() => false) : true;
    putBack();
    if(!clean || !tb) showToast(why + ' Part of what it had written could not be put back (no connection?). The data as it was is in ' + kept + '. Check the connection, then tap Restore again.', 12000);
    else if(open.length) showToast(`${why} No answer from the cloud yet for ${[...new Set(open.map(w => restoreKeyName(w[0])))].join(', ')}: what the restore sent may still land — this phone puts it back if it does; keep the app open. The data as it was is in ${kept}.`, 12000);
    else showToast(why + ' Nothing was changed.', 8000);
    open.forEach(w => restoreFollowLate(w, clean && tb, kept)); // (not waited for)
    return 'stopped';
  };
  try{
    // Clear the delete log for every restored record FIRST — otherwise the
    // next merge or restart would silently delete them all over again.
    if(!await untombMany(sets)) return await stop('Restore stopped — the delete log could not be updated.');
    _seedClinics = false; _bootCrashed = false;
    // A restore writes that day's copy exactly as it was — over exactly the
    // documents checked above (compare-and-set): a change in between stops it.
    for(const [k, val] of [['clinics', nextClinics], ['tasks', nextTasks]]){
      const str = JSON.stringify(val);
      let changed = false;
      const w = [k, str, now[k]]; wrote.push(w);
      const r = await storageUpdate(k, cur => { if(cancelled) return null; changed = (cur == null ? null : String(cur)) !== now[k]; return changed ? null : str; }, 15000, follow(w));
      if(changed || r == null){ wrote.pop(); return await stop(`Restore stopped — ${restoreKeyName(k)} changed on another phone while it ran.`); } // (it wrote nothing there)
    }
    if(typeof hiddenPlaceholderClinics !== 'undefined') hiddenPlaceholderClinics = []; // memory holds exactly what was written
    clinics = nextClinics; hidePlaceholderClinics();
    tasks = nextTasks;
    visits = nextVisits;
    // (the live document as an authoritative save writes it: this month's visits of the backup, none of them deleted any more)
    const wv = ['visits', JSON.stringify(UMCore.visitsPartition(nextVisits, todayStr()).live), now.visits]; wrote.push(wv);
    try{ await persistVisits({ authoritative: true, expect: { live: now.visits }, cancelled: () => cancelled, onRaw: (key, p) => { if(key === 'visits') follow(wv)(p); } }); }
    catch(e){
      if(e && e.casChanged){ wrote.pop(); return await stop(`Restore stopped — ${restoreKeyName('visits')} changed on another phone while it ran.`); } // (the first write of the visits: nothing written)
      return await stop('Restore stopped — the visits could not be written.', e);
    }
    for(const [k, str] of wrote){ if(k !== 'visits'){ mirrorSave(k, str); setMergeBase(k, str); } } // the cloud now holds exactly this (the next merge's base)
    // The sales files stay as they are, always (v129, the security audit's C5): a daily backup is written by whichever
    // team login opens the app first that day, so its sales index could be anyone's — until v128 a phone holding no
    // sales file (none in the cloud, or its read had failed) put that index back, forged or older, as the supervisor's
    // own write. A lost sales index comes back from the nightly encrypted backup (docs/backup.md) or a new import.
    // Records the backup brought back to life leave the recycle bin, or a
    // later "Restore" there would push a second copy with the same id.
    let binChanged = false;
    [['clinics',clinics],['visits',visits]].forEach(([k,list])=>{
      const live = new Set(list.map(x=>x && x.id));
      const before = (recycleBin[k]||[]).length;
      recycleBin[k] = (recycleBin[k]||[]).filter(x=>!(x && live.has(x.id)));
      if(recycleBin[k].length !== before) binChanged = true;
    });
    const rb = binChanged ? await persistTold('recycleBin') : null;
    const bar = document.getElementById('wipeBanner'); if(bar) bar.remove();
    closeModal();
    renderAll();
    // the restore's own writes threw if they failed; the bin's save says what it did
    if(!rb || rb.ok) showToast(`✅ Restored ${dateStr} — ${clinics.length} clinics, ${visits.length} visits`);
    else showToast(`⚠️ Restored ${dateStr} — but the recycle bin was not updated: some restored records may still show there. Do not restore them from the bin.`, 8000);
    return 'restored';
  }catch(e){
    return await stop('Restore failed.', e);
  }
}
// A restore write that had no answer when the restore stopped (round 4): when it settles, a
// write that landed after all is put back (only over exactly what it wrote), and the screen says
// what became of it — "Nothing was changed" only once that is known.
async function restoreFollowLate(w, clean, kept){
  const [k, str, prev] = w, name = restoreKeyName(k);
  let res = null;
  try{ res = await w.p; }catch(e){ res = null; }
  if(res == null){ showToast(`The restore's write of ${name} did not land.` + (clean ? ' Nothing was changed.' : ''), 8000); return; }
  let state = 'unknown';
  try{
    await storageUpdate(k, cur => {
      const c = cur == null ? null : String(cur);
      state = c === prev ? 'same' : c === str ? 'ours' : 'other';
      return state === 'ours' && prev != null ? prev : null;
    }, 15000);
    if(state === 'ours' && prev == null) state = 'other';
  }catch(e){ state = 'unknown'; }
  if(state === 'same' || state === 'ours'){
    showToast(`The restore's write of ${name} reached the cloud late — it was put back.` + (clean ? ' Nothing was changed.' : ''), 9000);
    try{ await loadAll(); }catch(e){} // the screen and the merge bases: the cloud as it is now
  }
  else showToast(`The restore's write of ${name} reached the cloud late and could not be put back (no connection?). The data as it was is in ${kept}. Check the connection, then tap Restore again.`, 12000);
}
// "Restore from this phone's copy" (v123): the clinic list this phone kept is
// compared with the list, clinic by clinic (UMCore.deviceCopyDiff), and only
// the rows someone ticks are applied — a clinic the list no longer has comes
// back as the copy holds it; one that differs takes the copy's values for the
// fields listed and gets back the doctors only the copy has. Nothing is ticked
// at first. Until v123 the copy went back whole: owners, handovers and notes
// changed since were undone, and clinics deleted since came back.
let _devCopy = null;
const DEV_FIELD = { name: 'Name', rep: 'Owner', cls: 'Class', phone: 'Phone', contact: 'Contact', notes: 'Notes', profileNotes: 'Profile notes',
  account: 'Account', dealType: 'Deal type', noSaleReason: 'No-sale reason', prevRep: 'Owner before the handover', repSince: 'Owner since',
  shared: 'Shared account', sharedSince: 'Shared since', gov: 'Government', isNew: 'New clinic', addedOn: 'Added on' };
function devCopyVal(v){
  if(v == null || v === '') return '—';
  if(v === true) return '✓';
  if(v === false) return '✗';
  return typeof v === 'object' ? JSON.stringify(v).slice(0, 120) : String(v).slice(0, 160);
}
function devCopyRaw(which){
  const raw = which === 'prev' ? (function(){ try{ return localStorage.getItem('um_mirror_prev:clinics'); }catch(e){ return null; } })() : mirrorGet('clinics');
  const arr = UMCore.safeParse(raw, null);
  return Array.isArray(arr) ? arr.filter(c => c && typeof c === 'object' && c.id != null) : [];
}
function restoreDeviceClinics(which){
  if(!requireAdmin()) return;
  if(_loadFailed.clinics || _mirrorUsed.clinics){ showToast('⚠️ The clinic list did not load from the cloud — check the connection and open this again'); return; }
  const copy = devCopyRaw(which);
  if(!copy.length){ showToast('No usable copy on this device'); return; }
  const diff = UMCore.deviceCopyDiff(storedClinics(), copy, { binIds: ((recycleBin && recycleBin.clinics) || []).map(x => x && x.id), tombIds: [...tombSet('clinics')], doctorTombs: [...tombSet('doctors')] });
  _devCopy = { which, diff, picked: new Set() };
  showModal(`<h3 style="margin-top:0;" data-ic="refresh">📱 <span>This phone's copy of the clinic list</span></h3><div id="devCopyBody"></div>`);
  renderDeviceCopy();
}
function renderDeviceCopy(){
  const body = document.getElementById('devCopyBody');
  if(!body || !_devCopy) return;
  const d = _devCopy.diff;
  const box = id => `<input type="checkbox" data-devcopy="${esc(id)}" ${_devCopy.picked.has(id) ? 'checked' : ''} onchange="devCopyToggle(this.dataset.devcopy, this.checked)">`;
  const why = m => m.deleted === 'bin' ? ' · <span>deleted in the app (recycle bin)</span>' : m.deleted === 'log' ? ' · <span>deleted in the app</span>' : '';
  const missing = d.missing.map(m => `<label style="display:flex; gap:10px; align-items:flex-start; padding:8px 2px; border-bottom:1px solid var(--line); font-size:13px;">${box(m.id)}
      <span><b dir="auto">${esc(m.clinic.name || m.id)}</b><br><span style="color:var(--muted); font-size:12px;"><span dir="auto">${esc(m.clinic.rep || '—')}</span>${why(m)}</span></span></label>`).join('');
  const changed = d.changed.map(ch => `<label style="display:flex; gap:10px; align-items:flex-start; padding:8px 2px; border-bottom:1px solid var(--line); font-size:13px;">${box(ch.id)}
      <span><b dir="auto">${esc(ch.name)}</b>${ch.fields.map(f => `<br><span style="font-size:12px;"><span>${esc(DEV_FIELD[f.field] || f.field)}</span>: <span dir="auto" data-notr>${esc(devCopyVal(f.now))}</span> → <span dir="auto" data-notr>${esc(devCopyVal(f.copy))}</span></span>`).join('')}${ch.doctors.length ? `<br><span style="font-size:12px;"><span>Doctors only on this phone's copy:</span> <span dir="auto" data-notr>${ch.doctors.map(x => esc(x.name)).join(', ')}</span></span>` : ''}</span></label>`).join('');
  body.innerHTML = `
    <p style="color:var(--muted); font-size:12.5px; margin-top:-4px;"><span>Nothing changes until you tick a row and apply it. A ticked clinic takes this phone's copy for what is listed under it; everything else stays as the list has it now.</span></p>
    <div class="section-title"><span>Not in the list now</span> (${d.missing.length})</div>
    ${missing || '<div class="empty"><span>None</span></div>'}
    <div class="section-title" style="margin-top:12px;"><span>Different in the list now</span> (${d.changed.length})</div>
    ${changed || '<div class="empty"><span>None</span></div>'}
    ${d.changed.some(ch => ch.fields.some(f => ['rep', 'prevRep', 'repSince', 'shared', 'sharedSince'].includes(f.field))) ? '<div style="color:var(--amber-ink); font-size:12px; margin-top:8px;"><span>A change of owner, handover or shared account moves the sales the files credit to that clinic.</span></div>' : ''}
    ${(d.missing.length || d.changed.length) ? `<button class="btn" id="devCopyGo" style="margin-top:10px;" onclick="applyDeviceCopy()">♻️ <span>Apply the ticked rows</span> (<span id="devCopyN">${_devCopy.picked.size}</span>)</button>` : ''}
    <div id="devCopyNote" style="font-size:12.5px; margin-top:8px;"></div>`;
}
function devCopyToggle(id, on){
  if(!_devCopy) return;
  if(on) _devCopy.picked.add(id); else _devCopy.picked.delete(id);
  const n = document.getElementById('devCopyN'); if(n) n.textContent = _devCopy.picked.size;
}
async function applyDeviceCopy(){
  if(!requireAdmin() || !_devCopy) return;
  const st = _devCopy, d = st.diff;
  if(!st.picked.size){ showToast('Nothing ticked'); return; }
  const btn = document.getElementById('devCopyGo'); if(btn) btn.disabled = true;
  const r = await holdRefresh(async () => {
    const live = new Map(storedClinics().map(c => [c && c.id, c]));
    const back = d.missing.filter(m => st.picked.has(m.id) && !live.has(m.id)).map(m => dropTombedDoctors(normalizeClinic(JSON.parse(JSON.stringify(m.clinic)))));
    const ids = back.map(c => c.id);
    if(ids.length) await untombMany({ clinics: ids }); // the delete log first — otherwise the next merge would remove them again
    clinics = clinics.concat(back);
    let fields = 0;
    d.changed.filter(ch => st.picked.has(ch.id)).forEach(ch => {
      const c = live.get(ch.id);
      if(!c) return;
      ch.fields.forEach(f => { if(f.copy == null) delete c[f.field]; else c[f.field] = JSON.parse(JSON.stringify(f.copy)); fields++; });
      c.doctors = Array.isArray(c.doctors) ? c.doctors : [];
      ch.doctors.forEach(doc => { if(!c.doctors.some(x => x && x.id === doc.id)){ c.doctors.push(Object.assign({ title:'', phone:'', birthday:'', cadence:'', notes:'', handovers:[] }, JSON.parse(JSON.stringify(doc)))); fields++; } });
    });
    hidePlaceholderClinics();
    const idSet = new Set(ids), before = ((recycleBin && recycleBin.clinics) || []).length;
    if(recycleBin && recycleBin.clinics) recycleBin.clinics = recycleBin.clinics.filter(x => !(x && idSet.has(x.id)));
    const res = await persistFor('clinics', _seedClinics ? { allowSeed: true } : undefined);
    if(res.ok || sentSince('clinics', res)) _seedClinics = false;
    const rb = (recycleBin && recycleBin.clinics && recycleBin.clinics.length !== before) ? await persistTold('recycleBin') : null;
    return { res, rb, n: st.picked.size };
  });
  renderAll();
  const ok = r.res.ok || sentSince('clinics', r.res);
  // kept on this phone and queued (it uploads by itself) — or refused, too large, not saved: said for what it is (v123)
  const onPhone = !ok && !!(r.res.outcome && r.res.outcome.queued && r.res.outcome.mirrored && !r.res.outcome.tooLarge);
  const fail = ok || onPhone ? null : saveFailText(r.res, 'clinics');
  if(ok && r.rb && !r.rb.ok) showToast(`✅ ${r.n} clinics updated from this phone's copy — but the recycle bin was not updated: they may still show there. Do not restore them from the bin.`, 6000);
  else if(ok || onPhone) showToast(ok ? `✅ ${r.n} clinics updated from this phone's copy` : '⚠️ Changed on this device — not saved to the cloud yet', 4000);
  else saveToast(r.res, 'clinics', '');
  restoreDeviceClinics(st.which); // the sheet as it is now
  const note = document.getElementById('devCopyNote');
  if(note) note.innerHTML = ok ? `✅ ${r.n} <span>clinics updated from this phone's copy and saved.</span>`
    : onPhone ? `⚠️ ${r.n} <span>clinics changed on this device; the save has not reached the cloud yet — it uploads when the connection is back.</span>`
    : `⚠️ <span>${esc(trOf((fail && fail[0]) || '') || (fail && fail[0]) || 'Not saved')}</span>`;
}
// Boot-time wipe detector (supervisor): if today's clinic list is far smaller
// than a recent automatic backup, say so loudly and point at the restore.
// v123: listing the backups downloads every one of them (the cloud has no light
// listing), so they are read at most once a day on a phone — the counts are
// kept on the phone and the banner is shown again from them — and only for an
// account this phone has seen with 15 or more clinics: a small, new account is
// not a wiped one. (It ran after every refresh while the list was small.)
const WIPE_CHECK = 'um_wipeCheck', CLINICS_PEAK = 'um_clinicsPeak';
function storedClinicsPeak(){ try{ return parseInt(localStorage.getItem(CLINICS_PEAK) || '0', 10) || 0; }catch(e){ return 0; } }
// the most clinics this phone has seen: what it noted, and its two copies of the list
function clinicsPeak(){
  let n = storedClinicsPeak();
  ['um_mirror_prev:clinics', 'um_mirror:clinics'].forEach(k => { let a = null; try{ a = UMCore.safeParse(localStorage.getItem(k), null); }catch(e){} if(Array.isArray(a)) n = Math.max(n, a.length); });
  return n;
}
async function checkWipeBanner(){
  try{
    if(!currentUser || currentUser.role !== 'supervisor') return;
    if(_loadFailed.clinics || _mirrorUsed.clinics) return; // offline — no verdict
    const now = storedClinics().length;
    if(!_seedClinics && now > storedClinicsPeak()){ try{ localStorage.setItem(CLINICS_PEAK, String(now)); }catch(e){} }
    const healthy = clinics.length >= 15 && !_seedClinics;
    if(healthy) return;
    if(clinicsPeak() < 15) return; // never 15 here: a small account, not a wiped one
    const threshold = _seedClinics ? 15 : Math.max(15, clinics.length * 2);
    const day = todayStr();
    let seen = null; try{ seen = UMCore.safeParse(localStorage.getItem(WIPE_CHECK), null); }catch(e){}
    if(!(seen && seen.day === day && Array.isArray(seen.counts))){
      const list = await window.storage.list('snap_', true).catch(()=>null);
      if(!list) return; // unreachable: no verdict, asked again on a later refresh
      const dates = (list.keys || []).map(k=>k.replace('snap_','')).sort().reverse();
      const counts = [];
      for(const d of dates.slice(0, 4)){
        const res = await window.storage.get('snap_'+d, true).catch(()=>null);
        const snap = res ? UMCore.safeParse(res.value, null) : null;
        counts.push({ d, n: snap && Array.isArray(snap.clinics) ? snap.clinics.length : 0 });
      }
      seen = { day, counts };
      try{ localStorage.setItem(WIPE_CHECK, JSON.stringify(seen)); }catch(e){}
    }
    const best = seen.counts.find(x => x && x.n >= threshold);
    if(!best) return;
    let bar = document.getElementById('wipeBanner');
    if(!bar){
      bar = document.createElement('div');
      bar.id = 'wipeBanner';
      bar.className = 'sbar';   // the look is in index.html (status bars)
      document.body.appendChild(bar);
    }
    bar.innerHTML = `⚠️ The clinic list now (${clinics.length}) is much smaller than the backup of ${esc(best.d)} (${best.n} clinics) — the data is not lost.
      <button onclick="openExport()" style="margin-inline-start:10px; background:#fff; color:#8B1A0E; border:0; border-radius:999px; padding:6px 14px; font-weight:600; font-family:inherit; cursor:pointer;">Restore now</button>`;
  }catch(e){}
}
function copyReport(){
  let rv = reportVisitsBase();
  const fv = UMCore.fieldVisitsOf(rv, reportRepFilter === 'all' ? null : reportRepFilter); // the Report tab's own count
  if(reportRepFilter !== 'all') rv = rv.filter(v=>v.rep===reportRepFilter);
  const rangeLabel = periodLabel();
  let text = `UltraMed Visit Report — ${rangeLabel}${reportRepFilter!=='all' ? ' — '+reportRepFilter : ' — Team'}\n`;
  text += `Visits logged: ${fv.length}\n`;
  text += `Calls: ${rv.filter(v=>v.callOnly).length}\n`;
  text += `Contacts seen: ${fv.reduce((s,v)=>s+UMCore.contactCount(v),0)}\n`;
  text += `Orders taken: ${rv.filter(v=>v.orderTaken).length}\n`;
  text += `Orders logged in the app: ${UMCore.money(rv.reduce((s,v)=>s+(v.orderTotal||0),0))}\n`;   // the copied text is English: the core's own form
  text += `Clinics covered: ${new Set(rv.map(v=>v.clinicId)).size}\n\n`;
  const b = reportRangeBounds();
  const coach = UMCore.coachInsights({ erpMtd: erpMtdMap(),from:b.from, to:b.to, today:todayStr(), repFilter:reportRepFilter, visits, clinics, targets: coachTargets(), dayPlans});
  const actions = coach.filter(i=>i.level!=='good');
  if(actions.length){
    text += `Action list:\n`;
    actions.forEach(i=>{ text += `${i.level==='act'?'!!':'!'} ${i.title} — ${i.detail}\n`; });
    text += `\n`;
  }
  text += `Visit detail:\n`;
  [...rv].sort((a,b)=>b.date.localeCompare(a.date)).forEach(v=>{
    const c = clinics.find(x=>x.id===v.clinicId);
    const prodNames = (v.products||[]).map(pid=>productName(pid)).filter(Boolean).join(', ');
    text += `- ${fmtDate(v.date)} · ${clinicNameOf(v.clinicId, v)} (${v.rep})${v.orderTaken?' · '+UMCore.money(v.orderTotal):''}${prodNames?' · '+prodNames:''}\n`;
  });
  navigator.clipboard.writeText(text).then(()=>showToast('Report copied')).catch(()=>showToast('Could not copy'));
}

