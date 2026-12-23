/*
 * UltraMed Field Ops — core logic.
 *
 * Pure functions shared between the app (www/index.html, via <script src>)
 * and the automated tests (tests/, via require). Everything here must stay
 * free of DOM access and app globals: data comes in through parameters.
 */
(function(root, factory){
  if(typeof module === 'object' && module.exports){ module.exports = factory(); }
  else { root.UMCore = factory(); }
})(typeof self !== 'undefined' ? self : this, function(){
  'use strict';

  // ---- ids / formatting ----
  function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
  function localDateStr(d){
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  }
  // Local calendar date, NOT toISOString(): Kuwait is UTC+3, so the UTC date
  // is still "yesterday" between midnight and 3 AM local time.
  function todayStr(){ return localDateStr(new Date()); }
  // A list writes the same few dates many times (520 tasks, a year of visits): each one is formatted once (v126 speed;
  // toLocaleDateString is slow) — the same words, the date string is the key.
  var _fmtDates = new Map();
  function fmtDate(d){ var k = String(d), v = _fmtDates.get(k); if(v === undefined){ v = new Date(d + 'T00:00:00').toLocaleDateString('en-US',{month:'short', day:'numeric'}); if(_fmtDates.size > 4000) _fmtDates.clear(); _fmtDates.set(k, v); } return v; }
  function daysBetween(a,b){ return Math.round((new Date(b+'T00:00:00') - new Date(a+'T00:00:00')) / 86400000); }
  // A CR becomes &#13;: the HTML parser turns a raw CR (or CR LF) into a line
  // feed, so a name carried in a data-* attribute (an ERP cell can hold a
  // line break) would come back as another string — and be saved as another key.
  // A number is written as its digits (v129: it used to throw, so numeric fields were left unescaped); an empty value
  // (null, undefined, '', 0, false) is still ''.
  function esc(s){ return (typeof s === 'string' ? s : (typeof s === 'number' && s) ? String(s) : '').replace(/[&<>"'\r]/g, m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','\r':'&#13;'}[m])); }
  // A value carried inside the JavaScript of an inline handler — onclick="f('${jsArg(v)}')" (v129, the security
  // audit's C1). esc() is the wrong layer there: the HTML parser turns &#39; back into ' before the handler is
  // compiled, so an escaped quote still ended the string. jsArg writes every character that could end the string,
  // the attribute or the markup (\ ' " < > & line breaks) as a JavaScript \uXXXX escape, which the HTML parser leaves
  // alone and the handler reads back as the very same character. The text is String(v), as ${v} itself writes it.
  function jsArg(s){ return String(s).replace(/[\\'"<>&\r\n\u2028\u2029`]/g, function(c){ return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4); }); }
  // Only http(s) links are ever rendered as href — blocks javascript:/data: URI injection via saved fields.
  function safeUrl(u){ u=(u||'').trim(); return /^https?:\/\//i.test(u) ? u : ''; }
  // A product's picture: a plain http(s) link, or one of the app's own pictures (img/deck/p/…: the Intensiv and Univet
  // photos that ship with it, v139) — nothing else a phone may have stored reaches src="…".
  function productImg(u){ u=String(u||'').trim(); return safeUrl(u) || (/^img\/deck\/p\/[\w-]+\.(?:jpe?g|png|webp)$/i.test(u) ? u : ''); }
  // A stored photo preview is only ever the app's own canvas thumbnail (canvas.toDataURL: a base64 JPEG, PNG or WebP
  // data: URL); anything else is no picture (v129, the audit's C2: a preview went into src="…" as written).
  function safeImg(u){ u = u == null ? '' : String(u).trim(); return /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/i.test(u) ? u : ''; }
  // A clinic's class as a CSS token and a label: only the classes the app offers (A–F, Closed), else none.
  function clsKey(k){ return ['A', 'B', 'C', 'D', 'F', 'Closed'].indexOf(k) >= 0 ? k : 'none'; }
  // A stored number for value="…" or a sum: its number, or '' when it is not one (a text can never carry markup).
  function numAttr(x){ if(x == null || x === '') return ''; var n = Number(x); return isFinite(n) ? String(n) : ''; }
  // Initials as every avatar writes them (the home screen's rule, one helper for the leaderboard, the chat, the
  // sign-in tiles and the score cards): a title ("Dr.", "د.") is left out, then the first letters of up to two
  // words — "Dr. Ghaith" → "G", "Mariam Ali" → "MA"; a name that is only a title keeps its own first letter.
  function initials(n){
    var s = String(n == null ? '' : n).trim();
    var w = s.split(/\s+/).filter(function(x){ return x && !/^(dr|prof|mr|mrs|ms|د)\.?$/i.test(x); });
    return (w.length ? w : [s || '?']).slice(0, 2).map(function(x){ return x.charAt(0); }).join('').toUpperCase();
  }
  // An amount as people read it: to the fils (three decimals), thousands grouped ("12,989.00 KD"). The digits are toFixed's own
  // (the same rounding to the fils as before); only the grouping is added. Files and exports never use it — a CSV
  // or a spreadsheet writes the plain number (toFixed), so it stays machine-readable.
  function groupThousands(s){ var p = String(s).split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return p.join('.'); }
  // a stored amount that is text ("5.5", or anything a team member typed into a shared list) is read as its number, as
  // moneyWhole and moneyFils read it (v129: a text price stopped the Products screen, a text total the Reports screen)
  function money(n){ return groupThousands((Number(n)||0).toFixed(3))+' KD'; }
  function slugify(s){ return s.toLowerCase().replace(/[^a-z0-9]+/g,'-'); }

  // ---- calendar helpers ----
  function getWeekDates(anchor){
    const d = new Date(anchor+'T00:00:00');
    const start = new Date(d); start.setDate(d.getDate()-d.getDay());
    const dates = [];
    for(let i=0;i<7;i++){ const x=new Date(start); x.setDate(start.getDate()+i); dates.push(localDateStr(x)); }
    return dates;
  }
  // The work week is Sunday–Thursday; Friday and Saturday are the weekend.
  function isWorkday(dateStr){
    var g = new Date(dateStr + 'T00:00:00').getDay();
    return g !== 5 && g !== 6;
  }
  // Inclusive count of working days (Sun–Thu) between two ISO dates.
  function workingDaysBetween(fromStr, toStr){
    var n = 0;
    var d = new Date(fromStr + 'T00:00:00');
    var end = new Date(toStr + 'T00:00:00');
    while(d <= end){
      var g = d.getDay();
      if(g !== 5 && g !== 6) n++;
      d.setDate(d.getDate() + 1);
    }
    return n;
  }
  function getMonthDates(anchor){
    const d = new Date(anchor+'T00:00:00');
    const year = d.getFullYear(), month = d.getMonth();
    const lastDay = new Date(year, month+1, 0).getDate();
    const dates = [];
    for(let i=1;i<=lastDay;i++){ dates.push(localDateStr(new Date(year, month, i))); }
    return dates;
  }
  function followStatus(dateStr, today){
    if(!dateStr) return 'none';
    const diff = daysBetween(today || todayStr(), dateStr);
    if(diff < 0) return 'overdue';
    if(diff === 0) return 'today';
    return 'upcoming';
  }

  // ---- persistence helpers ----
  // One corrupt stored entry must not take the rest of the data down with it:
  // callers parse each key through this instead of a bare JSON.parse.
  // A key named "__proto__" (v129, the security audit's C3): JSON.parse keeps it as an ordinary own property, and code
  // that walks or copies such an object (the delete log's lists, a day's plan keys) would then write into
  // Object.prototype for every object of the page. No record of this app has one, so it is left out. The text is
  // searched first: a document without the word is parsed once, as before.
  function protoKeyless(k, v){ return k === '__proto__' ? undefined : v; }
  // keepProtoKeys: the ERP links document only (erpMap) — its keys are ERP customer names, and its code keeps an
  // account named "__proto__" as an own key (v113: read with hasOwnProperty, written with defineProperty; erp-links S2)
  function safeParse(raw, fallback, keepProtoKeys){
    if(raw === null || raw === undefined) return fallback;
    try{ return !keepProtoKeys && typeof raw === 'string' && raw.indexOf('"__proto__"') >= 0 ? JSON.parse(raw, protoKeyless) : JSON.parse(raw); }catch(e){ return fallback; }
  }

  // ---- CSV ----
  function csvEscape(v){
    if(v===null||v===undefined) return '';
    // A TAB, CR, VT or FF inside a value becomes a space (v129, the security audit's C8): a paste splits cells on TAB
    // and rows on CR, so a stored "Clinic<TAB>=2+3" made a cell of its own that the spreadsheet evaluated.
    let s = String(v).replace(/[\t\r\v\f]/g, ' ');
    // Neutralize spreadsheet formula injection (=CMD(), @SUM(), +/- payloads) at the start of the value and of every
    // line inside it, after any leading spaces, while leaving plain numbers like "+96512345678" or "-5.5" untouched.
    const risky = line => /^\s*[=@]/.test(line) || (/^\s*[+-]/.test(line) && !/^\s*[+-]\d+(\.\d+)?\s*$/.test(line));
    s = s.split('\n').map(line => risky(line) ? "'" + line : line).join('\n');
    if(s.includes(',')||s.includes('"')||s.includes('\n')) return '"'+s.replace(/"/g,'""')+'"';
    return s;
  }

  // ---- order math ----
  // order: {qty: {productId: count}, discountPct}
  function orderGross(order, products){
    let g = 0;
    Object.keys(order.qty).forEach(pid=>{
      // Keys may be plain ids or _key values ("ID#2" for duplicated catalog
      // ids) — same lookup order as the app's findProduct.
      const p = products.find(x=>(x._key||x.id)===pid) || products.find(x=>x.id===pid);
      const q = order.qty[pid]||0;
      if(p && p.price!=null) g += p.price*q;
    });
    return g;
  }
  function orderNet(order, products){
    const g = orderGross(order, products);
    return Math.round(g*(1-(order.discountPct||0)/100)*1000)/1000;
  }
  // items: {productKey: qty}. Keys match on _key first, then id (same lookup
  // as the app's findProduct). Returns rounded {gross, disc, net}.
  function orderTotals(items, discountPct, products){
    let gross = 0;
    Object.keys(items).forEach(id=>{
      const p = products.find(x=>(x._key||x.id)===id) || products.find(x=>x.id===id);
      if(p && p.price!=null) gross += p.price*items[id];
    });
    const net = gross*(1-(discountPct||0)/100);
    return {gross:Math.round(gross*1000)/1000, disc:Math.round((gross-net)*1000)/1000, net:Math.round(net*1000)/1000};
  }

  // ---- contacts ----
  // Healthcare professionals met during a visit. New visits record doctorIds
  // (multi-select); older ones carry a single doctorId; call logs a contactName.
  function contactCount(v){
    if(Array.isArray(v.doctorIds) && v.doctorIds.length) return v.doctorIds.length;
    if(v.doctorId) return 1;
    if(v.callOnly && v.contactName) return 1;
    return 0;
  }

  // ---- rep scoring ----
  // A "visit" means a real field visit — physical presence at the clinic.
  // Phone calls (callOnly) and remote orders (orderOnly) are separate
  // activities and never inflate the visit count.
  function isFieldVisit(v){ return !!v && !v.orderOnly && !v.callOnly; }
  // THE count of field visits, for every screen and report: no calls, no phone orders, a double tap once, a joint
  // visit that two of its people logged once. who: nobody
  // given = all of them; a name or a list of names = those one of them was on (a joint visit once for a list, and once
  // for each person asked about alone). Never count a filtered list on your own: numbers-agree.e2e.js compares screens.
  function fieldVisitsOf(list, who){
    var p = who == null ? null : [].concat(who);
    var all = dedupeVisits((list || []).filter(function(v){ return isFieldVisit(v) && (!p || p.some(function(r){ return repWasThere(v, r); })); })).unique, out = [], at = Object.create(null), twinned = {};
    var near = function(a, b){ return !Number(a.ts) || !Number(b.ts) || Math.abs(a.ts - b.ts) <= 3600000 || (repWasThere(a, b.rep) && repWasThere(b, a.rep)); };
    all.forEach(function(v){
      var k = v.clinicId && !isEventVisit(v) ? v.date + '|' + v.clinicId : null, same = k ? at[k] || (at[k] = []) : [];
      // the same joint visit logged by two of its people, each on their own phone: one visit (the record with the order
      // stays) — each names the other, or they were saved within an hour of each other; else two visits of that day
      var twin = same.find(function(i){ var o = out[i]; return o.rep !== v.rep && near(o, v) && (repWasThere(o, v.rep) || repWasThere(v, o.rep)) && !twinned[i]; });
      if(twin === undefined){ same.push(out.length); out.push(v); return; }
      twinned[twin] = 1; if(v.orderTaken && !out[twin].orderTaken) out[twin] = v;
    });
    return out;
  }
  // The colleagues on a joint visit beside the one who logged it (v132, the owner's request of 3 Dec: a joint visit
  // can name several — withReps; withRep stays its first, for older app versions, and is all an older record has).
  // An older app version that changed the colleague knows withRep only: when withRep is no longer the first of
  // withReps (changed, or removed), its choice stands and the list is not read.
  function visitWith(v){
    if(!v) return [];
    var out = [], add = function(r){ r = r == null ? '' : String(r); if(r && r !== v.rep && out.indexOf(r) < 0) out.push(r); };
    var w = Array.isArray(v.withReps) ? v.withReps.filter(function(r){ return r != null && r !== ''; }) : [];
    if(w.length && String(v.withRep || '') !== String(w[0])) w = [];
    w.forEach(add); add(v.withRep);
    return out;
  }
  // Everyone who was AT a visit counts it: the rep who logged it and every
  // colleague on a joint visit get credit in their own scorecard.
  function repWasThere(v, repName){ return !!v && repName != null && repName !== '' && (v.rep === repName || visitWith(v).indexOf(repName) >= 0); }
  // An event (v132): a visit that is not at a clinic — a conference, an exhibition — logged as one field visit per day
  // (the owner's rule of 3 Dec: each day counts as a visit), under one eventId; clinicId is its partner clinic or null.
  function isEventVisit(v){ return !!v && v.kind === 'event'; }
  // What a listed visit adds to its row only when it has it (v132): every colleague when more than one, an event's own
  // label in Arabic — so a row of an ordinary visit keeps exactly the shape it had.
  function visitRowExtras(v, clinicName){
    var w = visitWith(v), out = {};
    if(w.length > 1) out.withReps = w;
    if(isEventVisit(v)){ out.event = true; out.clinicAr = visitLabel(v, clinicName || '', true); }
    return out;
  }
  // Where a visit was, in words: its clinic's name, or the event's ("Event: <name> · day 2 of 3", then its partner clinic).
  function visitLabel(v, clinicName, ar){
    if(!isEventVisit(v)) return clinicName;
    var e = v.event || {}, n = String(e.name || '').trim(), days = Number(e.days) || 1, day = Number(e.day) || 1;
    return (ar ? 'إيڤنت: ' : 'Event: ') + (n || (ar ? 'بلا اسم' : 'no name')) + (days > 1 ? (ar ? ' · اليوم ' + day + ' من ' + days : ' · day ' + day + ' of ' + days) : '') + (clinicName ? ' · ' + clinicName : '');
  }
  // The event's days and what stops it being saved: a name, its first and last day (the last one today at the latest —
  // the days that happened —, at most 14 days, from at most 62 days back) and someone who attended.
  var EVENT_MAX_DAYS = 14, EVENT_BACK_DAYS = 62;
  function eventCheck(d, today){
    d = d || {};
    var errors = [], name = String(d.name || '').trim(), from = String(d.from || ''), to = String(d.to || ''), re = /^\d{4}-\d{2}-\d{2}$/, days = [];
    if(!name) errors.push({ field: 'name', kind: 'name-missing' });
    if(!re.test(from)) errors.push({ field: 'from', kind: 'from-missing' });
    if(!re.test(to)) errors.push({ field: 'to', kind: 'to-missing' });
    if(re.test(from) && re.test(to)){
      if(to < from) errors.push({ field: 'to', kind: 'to-before-from' });
      else if(to > today) errors.push({ field: 'to', kind: 'to-future' });
      else if(from < addDaysStr(today, -EVENT_BACK_DAYS)) errors.push({ field: 'from', kind: 'from-too-old' });
      else { for(var x = from; x <= to && days.length <= EVENT_MAX_DAYS; x = addDaysStr(x, 1)) days.push(x); if(days.length > EVENT_MAX_DAYS) errors.push({ field: 'to', kind: 'too-long' }); }
    }
    var people = Array.isArray(d.attendees) ? d.attendees.filter(function(r, i, a){ return r && a.indexOf(r) === i; }) : [];
    if(!people.length) errors.push({ field: 'attendees', kind: 'nobody' });
    return { errors: errors, days: errors.length ? [] : days, name: name, place: String(d.place || '').trim(), attendees: people };
  }
  // The event's visits: one field visit per day, each a whole visit record (no order, no doctor, no follow-up).
  function eventVisits(o){
    var w = (o.withReps || []).filter(function(r, i, a){ return r && r !== o.rep && a.indexOf(r) === i; }), days = o.days || [];
    return days.map(function(day, i){
      return { id: o.eventId + '-' + (i + 1), kind: 'event', eventId: o.eventId,
        event: { name: o.name, place: o.place || '', from: days[0], to: days[days.length - 1], day: i + 1, days: days.length },
        clinicId: o.clinicId || null, rep: o.rep, withRep: w[0] || null, withReps: w.slice(), date: day, ts: (o.ts || 0) + i,
        products: [], orderTaken: false, orders: [], orderItems: [], orderGross: 0, orderDiscount: 0, orderTotal: 0,
        doctorId: null, doctorIds: [], nextFollowUp: null, notes: o.notes || '', noOrderReason: '' };
    });
  }

  function computeScoreForVisits(repName, visitList, clinics){
    // Money and orders belong to the lead rep only, so a joint visit's sale is
    // never double-counted across two reps' revenue.
    const led = visitList.filter(v=>v.rep===repName);
    // Visit COUNT and coverage credit both reps who attended, de-duplicated so
    // an accidental double-tap never inflates the number.
    const attendedField = fieldVisitsOf(visitList, repName);
    const assigned = clinics.filter(c=>c.rep===repName && c.cls!=='Closed');
    const priorityAssigned = assigned.filter(c=>c.cls==='A'||c.cls==='B');
    // coverage: of her own clinics, those visited — a colleague's clinic seen on a joint visit never makes it more than 100 % (v134)
    const ownIds = new Set(assigned.map(c=>c.id));
    const coveredIds = new Set(attendedField.map(v=>v.clinicId).filter(id=>ownIds.has(id)));
    const priorityIds = new Set(priorityAssigned.map(c=>c.id));
    const priorityCovered = [...coveredIds].filter(id=>priorityIds.has(id)).length;
    const orders = led.filter(v=>v.orderTaken).length;
    const revenue = led.reduce((s,v)=>s+(v.orderTotal||0),0);
    const contacts = attendedField.reduce((s,v)=>s+contactCount(v),0);
    const ledFieldList = fieldVisitsOf(led), ledField = ledFieldList.length;
    const fieldOrders = ledFieldList.filter(v=>v.orderTaken).length;
    return {
      visits: attendedField.length, orders, revenue, contacts,
      calls: led.filter(v=>v.callOnly).length,
      remoteOrders: led.filter(v=>v.orderOnly).length,
      // Conversion = share of field visits that closed an order (not diluted by calls).
      conversion: ledField ? Math.round(fieldOrders/ledField*100) : 0,
      assignedCount: assigned.length, covered: coveredIds.size,
      coveragePct: assigned.length ? Math.round(coveredIds.size/assigned.length*100) : 0,
      priorityAssignedCount: priorityAssigned.length, priorityCovered,
      priorityPct: priorityAssigned.length ? Math.round(priorityCovered/priorityAssigned.length*100) : 0,
    };
  }
  // data: {visits, clinics, tasks, today} — visits already filtered to the report range.
  function computeRepScore(repName, data){
    const s = computeScoreForVisits(repName, data.visits, data.clinics);
    const overdue = data.clinics.filter(c=>c.rep===repName && c.cls!=='Closed' && followStatus(c.nextFollowUp, data.today)==='overdue').length;
    const repTasks = data.tasks.filter(t=>t.rep===repName);
    const tasksDone = repTasks.filter(t=>t.done).length;
    return Object.assign({rep: repName}, s, {
      overdue, tasksTotal: repTasks.length, tasksDone,
      taskPct: repTasks.length ? Math.round(tasksDone/repTasks.length*100) : 0
    });
  }
  // dates: iterable of 'YYYY-MM-DD' visit dates for one rep. Counts consecutive
  // days ending today; a not-yet-logged today doesn't break yesterday's streak.
  function calcStreak(dates, today){
    const days = dates instanceof Set ? dates : new Set(dates);
    if(!days.size) return 0;
    const d = new Date((today || todayStr()) + 'T00:00:00');
    let streak = 0;
    for(let i=0;i<365;i++){
      const key = localDateStr(d);
      if(days.has(key)) streak++;
      else if(i>0) break;
      d.setDate(d.getDate()-1);
    }
    return streak;
  }

  // ---- calendar ----
  // Everything happening on one date, filtered by rep ('all' = everyone).
  // data: {visits, clinics, tasks, events, dayPlans}
  //  - dayPlans[date][repName] = [{id: clinicId, note}] (legacy entries may be bare id strings)
  //  - events: {id, title, date, time, type, notes, rep} where rep 'all' = whole team
  // Returns {planned, visits, followUps, tasks, events, total}.
  function calendarDayItems(dateStr, repFilter, data){
    const wantRep = r => repFilter === 'all' || r === repFilter;
    const dayObj = (data.dayPlans || {})[dateStr] || {};
    const planned = [];
    Object.keys(dayObj).forEach(rep => {
      if(!wantRep(rep)) return;
      (dayObj[rep] || []).forEach(e => {
        const entry = typeof e === 'string' ? { id: e, note: '' } : e;
        planned.push({ rep, clinicId: entry.id, note: entry.note || '' });
      });
    });
    const visits = (data.visits || []).filter(v => v.date === dateStr && (wantRep(v.rep) || visitWith(v).some(wantRep)));
    const followUps = (data.clinics || []).filter(c =>
      c.nextFollowUp === dateStr && c.cls !== 'Closed' && wantRep(c.rep));
    const tasks = (data.tasks || []).filter(t =>
      t.dueDate === dateStr && !t.done && (wantRep(t.rep) || t.rep === 'Team'));
    const events = (data.events || []).filter(ev =>
      ev.date === dateStr && (ev.rep === 'all' || wantRep(ev.rep)));
    return {
      planned, visits, followUps, tasks, events,
      total: planned.length + visits.length + followUps.length + tasks.length + events.length
    };
  }

  // ---- date-range analytics ----
  // from/to are inclusive 'YYYY-MM-DD' strings; lexicographic compare is safe.
  function inRange(dateStr, from, to){
    if(!dateStr) return false;
    if(from && dateStr < from) return false;
    if(to && dateStr > to) return false;
    return true;
  }
  function filterVisitsByRange(visits, from, to){
    return (visits || []).filter(v => inRange(v.date, from, to));
  }
  // The one meaning of a report's period (the owner's rule: a month runs from the 1st to its last day, every month,
  // whatever its length). days is the chips' value: 30 = the calendar month, 90 = the calendar quarter, 7 = today and
  // the 6 days before it, 9999 = everything. The running month and quarter stop at today. prev: the same stretch of the
  // month / quarter before (the 1st to the same day, never past that month's end), or the 7 days before.
  function periodBounds(days, today, prev){
    if(days === 9999) return { from: null, to: null };
    var y = +today.slice(0, 4), m = +today.slice(5, 7) - 1, d = +today.slice(8, 10);
    if(days !== 30 && days !== 90){
      var back = prev ? days : 0;
      return { from: localDateStr(new Date(y, m, d - back - days + 1)), to: localDateStr(new Date(y, m, d - back)) };
    }
    var step = days === 30 ? 1 : 3, m0 = days === 30 ? m : m - m % 3;
    if(!prev) return { from: localDateStr(new Date(y, m0, 1)), to: today };
    var last = new Date(y, m - step + 1, 0).getDate();
    return { from: localDateStr(new Date(y, m0 - step, 1)), to: localDateStr(new Date(y, m - step, Math.min(d, last))) };
  }
  // 'YYYY-MM' when from–to is exactly one whole calendar month, else null
  function wholeMonthOf(from, to){
    if(!from || !to || from.slice(8) !== '01' || from.slice(0, 7) !== to.slice(0, 7)) return null;
    return +to.slice(8, 10) === new Date(+from.slice(0, 4), +from.slice(5, 7), 0).getDate() ? from.slice(0, 7) : null;
  }
  // Everything that happened (or is scheduled) between two dates, filtered by
  // rep ('all' = everyone). data: {visits, clinics, tasks, events, dayPlans}
  function rangeSummary(from, to, repFilter, data){
    const wantRep = r => repFilter === 'all' || r === repFilter;
    const vis = filterVisitsByRange(data.visits, from, to).filter(v => wantRep(v.rep));
    // the scorecard's and the main screen's rule: her visits = the field visits she was on (a joint one counts for each
    // of them, once for the team; a double tap is one), her conversion = the visits she logged that took an order
    const field = fieldVisitsOf(filterVisitsByRange(data.visits, from, to));
    const inR = filterVisitsByRange(data.visits, from, to);
    const fieldVisits = repFilter === 'all' ? field : fieldVisitsOf(inR, repFilter);
    const led = repFilter === 'all' ? field : fieldVisitsOf(inR.filter(v => v.rep === repFilter));
    const calls = vis.filter(v => v.callOnly);
    const orders = vis.filter(v => v.orderTaken);
    const revenue = vis.reduce((s, v) => s + (v.orderTotal || 0), 0);
    const discount = vis.reduce((s, v) => s + (v.orderDiscount || 0), 0);
    const contacts = fieldVisits.reduce((s, v) => s + contactCount(v), 0);
    const clinicsCovered = new Set(vis.map(v => v.clinicId)).size;
    let planned = 0;
    Object.keys(data.dayPlans || {}).forEach(d => {
      if(!inRange(d, from, to)) return;
      const dayObj = data.dayPlans[d];
      Object.keys(dayObj).forEach(rep => { if(wantRep(rep)) planned += (dayObj[rep] || []).length; });
    });
    const events = (data.events || []).filter(ev =>
      inRange(ev.date, from, to) && (ev.rep === 'all' || wantRep(ev.rep)));
    const followUpsDue = (data.clinics || []).filter(c =>
      c.cls !== 'Closed' && inRange(c.nextFollowUp, from, to) && wantRep(c.rep));
    const tasksDue = (data.tasks || []).filter(t =>
      !t.done && inRange(t.dueDate, from, to) && (wantRep(t.rep) || t.rep === 'Team'));
    // per-rep breakdown from the visits in range — visits mean FIELD visits,
    // consistent with the top-level fieldVisits and the scorecard.
    const byRep = Object.create(null);
    vis.forEach(v => {
      const r = byRep[v.rep] || (byRep[v.rep] = { rep: v.rep, visits: 0, led: 0, withOrder: 0, orders: 0, revenue: 0, contacts: 0 });
      if(v.orderTaken) r.orders++;
      r.revenue += v.orderTotal || 0;
    });
    Object.keys(byRep).forEach(n => {
      const r = byRep[n], hers = fieldVisitsOf(inR, n), own = fieldVisitsOf(inR.filter(v => v.rep === n));
      r.visits = hers.length; r.led = own.length; r.withOrder = own.filter(v => v.orderTaken).length;
      r.contacts = hers.reduce((s, v) => s + contactCount(v), 0);
    });
    return {
      totalActivity: vis.length, fieldVisits: fieldVisits.length, calls: calls.length,
      orders: orders.length, revenue, discount, contacts, clinicsCovered,
      conversion: led.length ? Math.round(led.filter(v => v.orderTaken).length / led.length * 100) : 0, // phone orders are not visits that ordered
      planned, events: events.length, followUpsDue: followUpsDue.length, tasksDue: tasksDue.length,
      perRep: Object.values(byRep).sort((a, b) => b.revenue - a.revenue),
    };
  }

  // ---- period comparison / targets / dormant clinics ----
  // Percentage change from prev to cur; a zero baseline reports 100% when
  // anything appeared (and 0% when both are zero) rather than dividing by zero.
  function pctDelta(cur, prev){
    if(!prev) return cur > 0 ? 100 : 0;
    return Math.round((cur - prev) / prev * 100);
  }
  // Planned visits whose day has passed with no matching visit logged by that
  // rep at that clinic on that day. Looks back `daysBack` days (default 14).
  // Returns [{date, rep, clinicId, note}], oldest first.
  // A planned clinic is visited when a FIELD visit there that day had the
  // person on it — the one who logged it or the colleague on a joint visit
  // alike. A call or a phone order is not a visit: the plan is of visits.
  // One rule for the Today screen's plan, the missed plans and the e-mail:
  // the keys 'date|person|clinicId' of the plans those visits fulfil.
  function planVisitKeys(visits){
    const visited = new Set();
    (visits || []).forEach(v => {
      if(!v || !isFieldVisit(v)) return;
      visited.add(v.date + '|' + v.rep + '|' + v.clinicId);
      visitWith(v).forEach(function(r){ visited.add(v.date + '|' + r + '|' + v.clinicId); });   // every colleague on a joint visit
    });
    return visited;
  }
  function missedPlans(dayPlans, visits, today, opts){
    const daysBack = (opts && opts.daysBack) || 14;
    const floor = new Date(today + 'T00:00:00');
    floor.setDate(floor.getDate() - daysBack);
    const floorStr = localDateStr(floor);
    const visited = planVisitKeys(visits);
    const out = [];
    Object.keys(dayPlans || {}).forEach(d => {
      if(d >= today || d < floorStr) return;
      const dayObj = dayPlans[d];
      Object.keys(dayObj || {}).forEach(rep => {
        (dayObj[rep] || []).forEach(e => {
          const clinicId = typeof e === 'string' ? e : e.id;
          const note = typeof e === 'string' ? '' : (e.note || '');
          if(!visited.has(d + '|' + rep + '|' + clinicId)) out.push({ date: d, rep, clinicId, note });
        });
      });
    });
    return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  }

  // Priority clinics that haven't seen any activity for `days`+ days (or ever).
  // Never-visited clinics rank first, then longest-quiet first.
  function dormantClinics(clinics, visits, today, opts){
    const days = (opts && opts.days) || 30;
    const classes = (opts && opts.classes) || ['A', 'B'];
    const lastByClinic = {};
    (visits || []).forEach(v => {
      if(v.date && (!lastByClinic[v.clinicId] || v.date > lastByClinic[v.clinicId])) lastByClinic[v.clinicId] = v.date;
    });
    return (clinics || [])
      .filter(c => c.cls !== 'Closed' && classes.includes(c.cls))
      .map(c => {
        const last = lastByClinic[c.id] || null;
        return { id: c.id, name: c.name, rep: c.rep, cls: c.cls, lastVisit: last, daysSince: last ? daysBetween(last, today) : null };
      })
      .filter(x => x.lastVisit === null || x.daysSince >= days)
      .sort((a, b) => (b.daysSince === null ? 99999 : b.daysSince) - (a.daysSince === null ? 99999 : a.daysSince));
  }

  // Turns the raw numbers of a period into a prioritized to-do list for the
  // supervisor: what to fix now ('act'), what to keep an eye on ('watch'),
  // and what is working and should be repeated ('good').
  // opts: {from, to, today, repFilter, visits, clinics, targets, dayPlans}
  // Returns [{level, icon, key, title, detail}], 'act' first.
  // ---- The one pace rule (alerts review F1) ----
  // A month target's pace: the month figure against an even share of the target over the working days (Sun–Thu) from
  // the 1st to the day the figure runs to (at least one), of the whole month's working days — 'hit' at the target,
  // 'ahead' from the full even share, 'on' from 90 % of it, 'behind' below. Judged on the exact value, never a rounded
  // one (89.7 % is behind); `pct` is that share cut to a whole percent and kept on its word's side (89.7 % → 89, never
  // 90), so no screen prints a percentage its word contradicts. The home's target card and pace card, the team's
  // leaderboard, the printed management report, the sales coach and the alerts center all judge by it (until v126
  // the home and the report rounded first: at 89.5–90 % they said "On pace" while the coach said "behind"); since the
  // owner's decision of 17 Nov (one pace rule everywhere, 90 %) every other verdict too: the home's forecast %
  // (execDashboard), Reports and the Admin sheets (paceFor, 11-erp.js), the daily e-mail's "at this pace" and the weekly
  // deck's "on pace to pass" (weeklyReport's paceRule).
  var TARGET_BEHIND = 0.9;
  function paceOf(ach, goal, done, total){
    ach = Number(ach); goal = Number(goal); total = Number(total);
    if(!(goal > 0) || !isFinite(ach) || !(total > 0)) return null;
    var expected = goal * Math.max(1, Number(done) || 0) / total, ratio = ach / expected, eps = 1e-9, on = Math.round(TARGET_BEHIND * 100);
    var state = ach >= goal ? 'hit' : ratio >= 1 - eps ? 'ahead' : ratio >= TARGET_BEHIND - eps ? 'on' : 'behind';
    var pct = Math.floor(ratio * 100 + eps);
    if(state === 'behind') pct = Math.min(pct, on - 1);
    else if(state === 'on') pct = Math.min(Math.max(pct, on), 99);
    else if(state === 'ahead') pct = Math.max(pct, 100);
    return { state: state, expected: expected, ratio: ratio, pct: pct, behindBelow: TARGET_BEHIND };
  }
  // The same rule for a person's month by dates (the coach and the alerts): the working days from the 1st to the ERP
  // cut-off against those of the whole month. state keeps the coach's words ('hit' | 'pace' | 'behind'; pace: the four
  // states); perDay: what is left, spread over the working days left, rounded up (all of it when none is left).
  function targetPace(goal, mtd, today, asOf){
    var mStart = today.slice(0, 7) + '-01';
    var daysInMonth = new Date(+today.slice(0, 4), +today.slice(5, 7), 0).getDate();
    var monthEnd = today.slice(0, 7) + '-' + ('0' + daysInMonth).slice(-2);
    var totalWork = workingDaysBetween(mStart, monthEnd);
    var workedSoFar = Math.max(1, workingDaysBetween(mStart, asOf || today));
    var P = paceOf(mtd, goal, workedSoFar, totalWork) || { state: 'behind', expected: 0, ratio: 0, pct: 0 };
    var daysLeft = totalWork - workedSoFar;
    return { state: P.state === 'hit' ? 'hit' : P.state === 'behind' ? 'behind' : 'pace', pace: P.state, pct: P.pct, ratio: P.ratio, expected: P.expected, behindBelow: TARGET_BEHIND,
      totalWork: totalWork, workedSoFar: workedSoFar, daysLeft: daysLeft, perDay: daysLeft > 0 ? Math.ceil((goal - mtd) / daysLeft) : Math.ceil(goal - mtd) };
  }
  function coachInsights(opts){
    const from = opts.from || null, to = opts.to || null;
    const today = opts.today, repFilter = opts.repFilter || 'all';
    const visits = opts.visits || [], clinics = opts.clinics || [];
    const targets = opts.targets || {}, dayPlans = opts.dayPlans || {};
    const wantRep = r => repFilter === 'all' || r === repFilter;
    const s = rangeSummary(from, to, repFilter, { visits, clinics, tasks: [], events: [], dayPlans });
    const vis = filterVisitsByRange(visits, from, to).filter(v => wantRep(v.rep));
    const field = vis.filter(v => !v.orderOnly && !v.callOnly);
    const out = [];
    const listNames = (names, max) => names.slice(0, max).join(', ') + (names.length > max ? ' +' + (names.length - max) + ' more' : '');

    // 1. Overdue follow-ups: promised visits are the easiest sales in the pipeline.
    const overdue = clinics.filter(c => c.cls !== 'Closed' && wantRep(c.rep) && c.nextFollowUp && c.nextFollowUp < today);
    if(overdue.length){
      out.push({ level: 'act', icon: '⏰', key: 'followups', data: { count: overdue.length, names: overdue.slice(0, 3).map(function(c){ return c.name; }) },
        title: overdue.length + ' overdue follow-up' + (overdue.length === 1 ? '' : 's'),
        detail: 'Visits already promised to: ' + listNames(overdue.map(c => c.name), 3) +
          '. A promised visit is the easiest sale — book these first.' });
    }

    // 2. Best clinics going quiet = revenue quietly leaking.
    const dorm = dormantClinics(clinics, visits, today, { days: 30 }).filter(c => wantRep(c.rep));
    if(dorm.length){
      out.push({ level: 'act', icon: '😴', key: 'dormant', data: { count: dorm.length, names: dorm.slice(0, 3).map(function(c){ return c.name; }) },
        title: dorm.length + ' top clinic' + (dorm.length === 1 ? '' : 's') + ' quiet for 30+ days',
        detail: listNames(dorm.map(c => c.name + ' (' + (c.daysSince === null ? 'never visited' : c.daysSince + 'd') + ')'), 3) +
          '. Class A/B clinics buy the most — put them in next week’s plan.' });
    }

    // 3. Plans that never became visits.
    const missed = missedPlans(dayPlans, visits, today, { daysBack: 14 }).filter(m => wantRep(m.rep));
    if(missed.length){
      out.push({ level: missed.length >= 3 ? 'act' : 'watch', icon: '📅', key: 'missed', data: { count: missed.length },
        title: missed.length + ' planned visit' + (missed.length === 1 ? '' : 's') + ' never happened',
        detail: 'Planned in the last 14 days but never logged. Reschedule or clear them under "Missed planned visits" on the Today screen so the plan stays real.' });
    }

    // 4. Monthly target pace, per rep with a sales target set.
    const mStart = today.slice(0, 7) + '-01';
    const daysInMonth = new Date(+today.slice(0, 4), +today.slice(5, 7), 0).getDate();
    const dayOfMonth = +today.slice(8, 10);
    const erpMtd = opts.erpMtd || {}; // {rep: {amount, asOf}} from uploaded sales files
    Object.keys(targets).filter(r => wantRep(r) && targets[r] && targets[r].revenue > 0).sort().forEach(rep => {
      const t = targets[rep];
      const goal = t.revenue;
      // Target tracking is measured ONLY by the uploaded ERP sales files
      // (owner's rule); the DSR supplies the target. No sales file yet → no
      // verdict on pace, just a prompt to upload one.
      const e = erpMtd[rep];
      const erp = !!(e && e.amount != null);
      const official = false;
      if(!erp) return;
      const mtd = e.amount;
      const src = ' (ERP sales files)';
      // Pace runs on WORKING days only (Sun–Thu; Fri/Sat weekend) so the
      // required daily amount is realistic for days actually worked —
      // targetPace, the one rule the alerts center uses too.
      const P = targetPace(goal, mtd, today, e.covered || e.asOf || today);
      const daysLeft = P.daysLeft;
      if(P.state === 'hit'){
        out.push({ level: 'good', icon: '🏆', key: 'target-' + rep, data: { rep: rep, mtd: mtd, goal: goal, state: 'hit', official: official },
          title: rep + ' already hit the monthly target',
          detail: money(mtd) + src + ' against a ' + money(goal) + ' goal. Everything from here is upside — a great week to push new products.' });
      } else if(P.state === 'behind'){
        const perDay = P.perDay;
        out.push({ level: 'act', icon: '🎯', key: 'target-' + rep, data: { rep: rep, mtd: mtd, goal: goal, perDay: perDay, daysLeft: daysLeft, state: 'behind', official: official },
          title: rep + ' is behind the monthly target',
          detail: money(mtd) + src + ' of ' + money(goal) + ' so far. Needs about ' + groupThousands(String(perDay)) + ' KD/day for the remaining ' + daysLeft +
            ' working day' + (daysLeft === 1 ? '' : 's') + ' (Sun–Thu) — steer the visits toward clinics that already order.' });
      } else {
        out.push({ level: 'good', icon: '🎯', key: 'target-' + rep, data: { rep: rep, mtd: mtd, goal: goal, state: 'pace', official: official },
          title: rep + ' is on pace for the monthly target',
          detail: money(mtd) + src + ' of ' + money(goal) + '. Keep the current rhythm and the target lands on its own.' });
      }
    });

    // 5. Conversion coaching — only once there are enough visits to mean anything.
    if(s.fieldVisits >= 5){
      if(s.conversion < 30){
        out.push({ level: 'act', icon: '🛒', key: 'conversion', data: { pct: s.conversion, state: 'low' },
          title: 'Low conversion: ' + s.conversion + '% of visits end with an order',
          detail: 'Lots of walking, little closing. Open the category selling guides before each visit and always ask for the order before leaving.' });
      } else if(s.conversion >= 60){
        out.push({ level: 'good', icon: '🛒', key: 'conversion', data: { pct: s.conversion, state: 'strong' },
          title: 'Strong closing: ' + s.conversion + '% of visits take an order',
          detail: 'The pitch works. The straightest line to more sales now is simply more visits to the same kind of clinics.' });
      }
    }

    // 6. Contacts met per visit — the multiplier that costs no extra driving.
    if(s.fieldVisits >= 5){
      const perVisit = Math.round(s.contacts / s.fieldVisits * 10) / 10;
      if(perVisit < 1){
        out.push({ level: 'watch', icon: '👥', key: 'contacts', data: { perVisit: perVisit, state: 'low' },
          title: 'Only ' + perVisit + ' contact' + (perVisit === 1 ? '' : 's') + ' met per visit',
          detail: 'Every extra doctor met in the same clinic is a free lead. Ask reception who else is in today — aim for 2+ per visit.' });
      } else if(perVisit >= 2){
        out.push({ level: 'good', icon: '👥', key: 'contacts', data: { perVisit: perVisit, state: 'strong' },
          title: perVisit + ' contacts met per visit — excellent coverage',
          detail: 'Meeting more people per clinic multiplies orders without extra driving. Keep it up.' });
      }
    }

    // 7. Clinics visited again and again with nothing to show for it.
    const byClinic = Object.create(null);
    field.forEach(v => {
      if(!v.clinicId || isEventVisit(v)) return;                    // an event's days are not visits to a clinic (v132)
      const b = byClinic[v.clinicId] || (byClinic[v.clinicId] = { n: 0, orders: 0 });
      b.n++; if(v.orderTaken) b.orders++;
    });
    const stuckIds = Object.keys(byClinic).filter(id => byClinic[id].n >= 3 && byClinic[id].orders === 0);
    if(stuckIds.length){
      const names = stuckIds.map(id => { const c = clinics.find(x => x.id === id); return c ? c.name : id; });
      out.push({ level: 'watch', icon: '🔁', key: 'stuck', data: { count: stuckIds.length, names: names.slice(0, 3) },
        title: stuckIds.length + ' clinic' + (stuckIds.length === 1 ? '' : 's') + ' visited 3+ times with no order',
        detail: listNames(names, 3) + '. Change the approach: different products, a different doctor, or a joint visit with the supervisor.' });
    }

    // 8. All the eggs in one basket.
    if(s.revenue > 0){
      const revByClinic = Object.create(null);
      vis.forEach(v => { if(v.clinicId) revByClinic[v.clinicId] = (revByClinic[v.clinicId] || 0) + (v.orderTotal || 0); });
      const ids = Object.keys(revByClinic).sort((a, b) => revByClinic[b] - revByClinic[a]);
      const share = Math.round(revByClinic[ids[0]] / s.revenue * 100);
      if(share >= 60 && ids.length > 1){
        const c = clinics.find(x => x.id === ids[0]);
        out.push({ level: 'watch', icon: '🥚', key: 'concentration', data: { share: share, name: c ? c.name : '' },
          title: share + '% of sales comes from one clinic',
          detail: (c ? c.name : 'One clinic') + ' carries this period. Great account — but grow 2-3 more A/B clinics so one slow month there can’t sink the numbers.' });
      }
    }

    // 9. One rep converts far better than another → pair them up (team view only).
    if(repFilter === 'all' && s.perRep.length >= 2){
      const enough = s.perRep.filter(r => r.led >= 5);
      if(enough.length >= 2){
        const conv = r => Math.round(r.withOrder / r.led * 100);
        const sorted = enough.slice().sort((a, b) => conv(b) - conv(a));
        const top = sorted[0], low = sorted[sorted.length - 1];
        if(conv(top) - conv(low) >= 25){
          out.push({ level: 'watch', icon: '🤝', key: 'jointcoach', data: { top: top.rep, low: low.rep, topPct: conv(top), lowPct: conv(low) },
            title: top.rep + ' converts at ' + conv(top) + '%, ' + low.rep + ' at ' + conv(low) + '%',
            detail: 'Send them on 2-3 joint visits: ' + low.rep + ' watches how ' + top.rep + ' asks for the order. Log them as joint visits so both get credit.' });
        }
      }
    }

    // 10. Decision maps: the coach can only steer what the team recorded.
    var withDocs = clinics.filter(function(c){ return c.cls !== 'Closed' && wantRep(c.rep) && (c.doctors || []).length; });
    var noDecider = withDocs.filter(function(c){ return !(c.doctors || []).some(function(d){ return d.influence === 'decider'; }); });
    if(noDecider.length){
      out.push({ level: 'watch', icon: '🧭', key: 'decision-map', data: { count: noDecider.length, names: noDecider.slice(0, 3).map(function(c){ return c.name; }) },
        title: noDecider.length + ' clinic' + (noDecider.length === 1 ? '' : 's') + ' with no known decision maker',
        detail: listNames(noDecider.map(function(c){ return c.name; }), 3) + '. Ask who signs the orders and mark them in the doctor card — then the next step appears on the clinic.' });
    }
    var staleDeciders = [];
    withDocs.forEach(function(c){
      (c.doctors || []).filter(function(d){ return d.influence === 'decider' && d.stage !== 'blocked'; }).forEach(function(d){
        var dates = vis.filter(function(v){ if(v.clinicId !== c.id) return false; var ids = (Array.isArray(v.doctorIds) && v.doctorIds.length) ? v.doctorIds : (v.doctorId ? [v.doctorId] : []); return ids.indexOf(d.id) >= 0; }).map(function(v){ return v.date; }).sort();
        var lv = dates.length ? dates[dates.length - 1] : null;
        if(!lv || daysBetween(lv, today) >= 45) staleDeciders.push(d.name + ' (' + c.name + ')');
      });
    });
    if(staleDeciders.length){
      out.push({ level: 'act', icon: '🤝', key: 'deciders-stale', data: { count: staleDeciders.length, names: staleDeciders.slice(0, 3) },
        title: staleDeciders.length + ' decision maker' + (staleDeciders.length === 1 ? '' : 's') + ' not met in 45+ days',
        detail: listNames(staleDeciders, 3) + '. These people sign the orders — put them in next week\u2019s plan.' });
    }

    if(!out.length){
      out.push({ level: 'good', icon: '✅', key: 'allgood', data: {},
        title: 'No red flags in this period',
        detail: 'Follow-ups done and top clinics covered. To grow from here: more visits, and 2+ contacts met per visit.' });
    }
    const rank = { act: 0, watch: 1, good: 2 };
    return out.sort((a, b) => rank[a.level] - rank[b.level]);
  }

  // ==== ERP IMPORT & RECONCILIATION ====
  // Parses EXceed ERP sales-detail exports (CSV export, or text copied/extracted
  // from the PDF report) into normalized line items, then reconciles them
  // against the visits logged in this app.

  var ERP_BRANDS = ['WATERPIK', 'FLASH', 'Philips Export BV', 'The Breath Co.', 'TEPE',
    'Hismile', 'UNDO', 'Univet', 'Beverly Hills Formula', 'Beverly Hills', 'Silonn',
    'EverSmile', 'Ultramed', 'Maintenance', 'Shenzhen', 'B&L Biotech', 'Intensiv',
    'Tepe - Marketing', 'Curasept', 'Spotlight'];
  // ERP "customers" that are sales channels, not clinics we visit.
  var ERP_CHANNELS = ['my fatoorah', 'individual - customers', 'customers -univet',
    'customers - univet', 'online customers', 'cash customer'];

  // "1,234.500" → 1234.5 · "(6.763-)" / "6.763-" / "(1.00-)" → negative · '' → 0
  function erpNum(s){
    if(typeof s === 'number') return s;
    s = String(s == null ? '' : s).replace(/,/g, '').trim();
    if(!s) return 0;
    var neg = s.charAt(0) === '(' || s.charAt(0) === '-' || /-\)?$/.test(s);
    s = s.replace(/[()\-]/g, '');
    var v = parseFloat(s);
    if(isNaN(v)) return 0;
    return neg ? -v : v;
  }
  // Accepts dd-mm-yyyy, dd/mm/yyyy, yyyy-mm-dd, or an Excel serial number
  // (raw .xlsx cells store dates as day counts) → ISO yyyy-mm-dd (or null).
  // opts.mdy: the text dates are month/day/year (a CSV saved on a US-locale
  // laptop) — decided per FILE by erpDateOrder, never guessed per row.
  function erpDate(s, opts){
    s = String(s || '').trim();
    var ok = function(y, mo, d){ return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? y + '-' + ('0'+mo).slice(-2) + '-' + ('0'+d).slice(-2) : null; };
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if(m) return ok(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/);
    if(m) return (opts && opts.mdy) ? ok(+m[3], +m[1], +m[2]) : ok(+m[3], +m[2], +m[1]);
    var n = Number(s);
    if(isFinite(n) && n >= 25569 && n <= 73415){ // 1970-01-01 .. 2100-12-31; a time of day never rolls to the next date
      var d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
      return d.toISOString().slice(0, 10);
    }
    return null;
  }
  // Day-first or month-first? Any value whose FIRST field exceeds 12 proves
  // day-first; any whose SECOND field exceeds 12 proves month-first. Day-first
  // (the ERP's own format) when nothing proves otherwise.
  function erpDateOrder(values){
    var mdy = false, dmy = false;
    (values || []).forEach(function(v){
      var m = String(v || '').trim().match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/);
      if(!m) return;
      if(+m[1] > 12) dmy = true;
      if(+m[2] > 12) mdy = true;
    });
    return mdy && !dmy ? { mdy: true } : { mdy: false };
  }
  // Minimal CSV parser that honors quoted fields (embedded commas/newlines).
  function parseCsvText(text){
    var rows = [], row = [], cur = '', inQ = false;
    for(var i = 0; i < text.length; i++){
      var ch = text[i];
      if(inQ){
        if(ch === '"'){ if(text[i+1] === '"'){ cur += '"'; i++; } else inQ = false; }
        else cur += ch;
      } else if(ch === '"') inQ = true;
      else if(ch === ','){ row.push(cur); cur = ''; }
      else if(ch === '\n' || ch === '\r'){
        if(ch === '\r' && text[i+1] === '\n') i++;
        row.push(cur); cur = '';
        if(row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else cur += ch;
    }
    if(cur !== '' || row.length){ row.push(cur); rows.push(row); }
    return rows;
  }
  // Finds which column is which by header keywords; tolerant of naming drift.
  function detectErpColumns(header){
    var idx = {};
    var find = function(res, avoid){
      for(var i = 0; i < header.length; i++){
        var h = String(header[i] || '').toLowerCase().trim();
        if(!h) continue;
        if(avoid && avoid.test(h)) continue;
        for(var j = 0; j < res.length; j++) if(res[j].test(h)) return i;
      }
      return -1;
    };
    idx.date = find([/^date$/, /invoice date/, /^date\b/], /stock|issue/);
    idx.doc = find([/invoice\s*#/, /^invoice/, /voucher/, /doc/]);
    idx.product = find([/^product/, /^item(?! code)/, /description/], /code/);
    idx.qty = find([/^qty/, /quantity/]);
    idx.gross = find([/gross/]);
    idx.salesman = find([/^name$/, /salesman/, /sales\s*person/, /sales\s*man/]);
    idx.sret = find([/return\s*amount/, /sales\s*return$/]);
    // The return's own discount ("Discount. Sales Ret") — without it a return
    // shows GROSS, i.e. bigger than the discounted order it reverses. The
    // patterns demand a return-stem token ("ret"/"return", end-anchored or
    // abbreviated) so "Retail Discount"-style headers can never false-match.
    idx.dsret = find([/disc\w*\.?\s*(sales\s*)?ret(urn)?s?\.?$/, /ret(urn)?s?\.?\s*disc/]);
    idx.net = find([/net\s*sales/, /^net/]);
    idx.brand = find([/brand/]);
    idx.customer = find([/customer/, /^account$/], /class/);
    idx.cls = find([/class/]);
    idx.remarks = find([/remark/, /^notes?$/, /reference/]);
    // Document kind ("SalesInvoice" / "SalesReturn") — a return is recognized
    // from this column too, so a future numbering scheme without the SRT
    // prefix still counts returns as returns.
    idx.type = find([/^type$/, /^doc(ument)?\s*type$/, /^transaction\s*type$/, /^voucher\s*type$/]);
    // The essentials without which reconciliation is meaningless:
    if(idx.date < 0 || idx.doc < 0 || idx.net < 0 || idx.salesman < 0) return null;
    return idx;
  }
  // CSV export → normalized rows. Returns {rows, skipped, error}.
  function parseErpCsv(text){
    var all = parseCsvText(String(text || ''));
    var headerAt = -1, cols = null;
    for(var i = 0; i < Math.min(all.length, 25); i++){
      var c = detectErpColumns(all[i]);
      if(c){ headerAt = i; cols = c; break; }
    }
    if(!cols) return { rows: [], skipped: 0, error: 'NO_HEADER' };
    var order = erpDateOrder(all.slice(headerAt + 1).map(function(l){ return l[cols.date]; }));
    var rows = [], skipped = 0, dropped = 0, inherited = 0;
    var last = null; // previous line's date/doc/customer/class/salesman, for grouped exports
    for(var r = headerAt + 1; r < all.length; r++){
      var line = all[r];
      var date = erpDate(line[cols.date], order);
      var doc = String(line[cols.doc] || '').trim();
      var product = String(cols.product >= 0 ? line[cols.product] || '' : '').trim();
      if((!date || !doc) && last && product && !String(line[cols.date] || '').trim() && !doc){
        // Grouped/report-style export: date and invoice number only on the
        // first line of each invoice — the following product lines inherit
        // them. A totals row has no product, so it is never inherited.
        date = last.date; doc = last.doc; inherited++;
        if(cols.customer >= 0 && !String(line[cols.customer] || '').trim()) line[cols.customer] = last.customer;
        if(cols.cls >= 0 && !String(line[cols.cls] || '').trim()) line[cols.cls] = last.cls;
        if(!String(line[cols.salesman] || '').trim()) line[cols.salesman] = last.salesman;
      }
      if(!date || !doc){ skipped++; if(product) dropped++; continue; }
      last = { date: date, doc: doc, customer: cols.customer >= 0 ? line[cols.customer] : '', cls: cols.cls >= 0 ? line[cols.cls] : '', salesman: line[cols.salesman] };
      var isRet = /^SRT|return/i.test(doc) ||
        (cols.type >= 0 && /return|credit\s*note/i.test(String(line[cols.type] || '')));
      var remarks = String(cols.remarks >= 0 ? line[cols.remarks] || '' : '').trim();
      rows.push({
        date: date, doc: doc,
        type: isRet ? 'return' : 'invoice',
        ref: isRet ? erpRefFromRemarks(remarks) : null,
        product: String(cols.product >= 0 ? line[cols.product] || '' : '').trim(),
        qty: cols.qty >= 0 ? erpNum(line[cols.qty]) : 0,
        gross: cols.gross >= 0 ? erpNum(line[cols.gross]) : 0,
        net: erpNum(line[cols.net]),
        sret: cols.sret >= 0 ? erpNum(line[cols.sret]) : 0,
        dsret: cols.dsret >= 0 ? erpNum(line[cols.dsret]) : 0,
        salesman: String(line[cols.salesman] || '').trim(),
        brand: String(cols.brand >= 0 ? line[cols.brand] || '' : '').trim(),
        customer: String(cols.customer >= 0 ? line[cols.customer] || '' : '').trim(),
        cls: String(cols.cls >= 0 ? line[cols.cls] || '' : '').trim(),
      });
    }
    return { rows: rows, skipped: skipped, dropped: dropped, inherited: inherited, mdy: !!order.mdy, error: rows.length ? null : 'NO_ROWS' };
  }
  // Text extracted/copied from the EXceed PDF sales report → normalized rows.
  function parseErpPdfText(text){
    var chunks = String(text || '').split(/(?=\d{2}[-\/]\d{2}[-\/]\d{4}\s+S(?:INV|RT)\d+)/);
    var pat = /(\(?[\d,]+\.\d{2}-?\)?)\s+([\d,]+\.\d{3})\s+([\d,]+\.\d{3})\s+([\d,]+\.\d{3})\s+([A-Za-z][A-Za-z .\-]*?)\s*(\(?[\d,]+\.\d{3}-?\)?)\s+(\(?[\d,]+\.\d{3}-?\)?)\s+(\(?[\d,]+\.\d{3}-?\)?)/;
    var rows = [];
    for(var i = 0; i < chunks.length; i++){
      var head = chunks[i].match(/^(\d{2}[-\/]\d{2}[-\/]\d{4})\s+(S(?:INV|RT)\d+)\s+(\d+)\s+([\s\S]*)/);
      if(!head) continue;
      var date = erpDate(head[1]), doc = head[2], rest = head[4];
      var m = rest.match(pat);
      if(!m || !date) continue;
      var tail = rest.slice(rest.indexOf(m[0]) + m[0].length).replace(/^\s+/, '');
      var brand = null;
      for(var b = 0; b < ERP_BRANDS.length; b++){
        if(tail.toUpperCase().indexOf(ERP_BRANDS[b].toUpperCase()) === 0){ brand = ERP_BRANDS[b]; break; }
      }
      var custRaw = brand ? tail.slice(brand.length) : tail;
      var cm = custRaw.replace(/\n/g, ' ').match(/^[A-Za-z&().\-' ,]+/);
      var custName = '';
      if(cm){
        // Trailing product-code fragments leak into the name run ("My Fatoorah WP",
        // "...W.L.L (Sup"); drop all-caps code tokens and unclosed parens from the end.
        var ctoks = cm[0].trim().split(/\s+/);
        while(ctoks.length > 1){
          var last = ctoks[ctoks.length - 1];
          if(/^[A-Z][A-Z\-]{0,6}$/.test(last) || /^\([A-Za-z]*$/.test(last)) ctoks.pop();
          else break;
        }
        custName = ctoks.join(' ').replace(/[ ,\-]+$/, '');
      }
      var cls = '';
      var clsList = ['Online Customers', 'Hypermarkets and Supermarkets', 'Clinics', 'Pharmacy', 'Pharmacies', 'Co-Op', 'Hospitals', 'Dental Centers'];
      var flat = chunks[i].replace(/\s+/g, ' ');
      for(var cci = 0; cci < clsList.length; cci++){ if(flat.indexOf(clsList[cci]) >= 0){ cls = clsList[cci]; break; } }
      rows.push({
        date: date, doc: doc, type: doc.indexOf('SRT') === 0 ? 'return' : 'invoice',
        product: rest.slice(0, rest.indexOf(m[0])).replace(/\s+/g, ' ').trim(),
        qty: erpNum(m[1]), gross: erpNum(m[2]), net: erpNum(m[8]), sret: erpNum(m[6]),
        salesman: m[5].trim(), brand: brand || '', customer: custName, cls: cls,
      });
    }
    return { rows: rows, skipped: 0, error: rows.length ? null : 'NO_ROWS' };
  }
  function parseErpFile(text){
    // Try CSV first (structured wins); fall back to the PDF text pattern.
    var csv = parseErpCsv(text);
    if(!csv.error) return csv;
    var pdf = parseErpPdfText(text);
    if(!pdf.error) return pdf;
    return { rows: [], skipped: 0, error: 'UNRECOGNIZED' };
  }

  function levenshtein(a, b){
    a = String(a); b = String(b);
    var prev = [], cur = [];
    for(var j = 0; j <= b.length; j++) prev[j] = j;
    for(var i = 1; i <= a.length; i++){
      cur = [i];
      for(var k = 1; k <= b.length; k++){
        cur[k] = Math.min(prev[k] + 1, cur[k-1] + 1, prev[k-1] + (a[i-1] === b[k-1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }
  // ERP salesman names rarely equal app rep names ("Ranova Sample Person" vs
  // "Renova"). Guess by comparing each name token with edit distance ≤ 2.
  // An ERP salesman name ("Ghaith Al Sample", "Ranova Sample Person") is
  // matched to an app rep by any name part: the rep's own name parts count
  // too, so "Dr. Ghaith" in the app still finds "Ghaith Al Sample" — titles
  // (Dr, Mr, Mrs) and parts under 3 letters never match on their own.
  var NAME_TITLES = { dr: 1, mr: 1, mrs: 1, ms: 1, miss: 1, eng: 1, prof: 1 };
  function nameParts(s){
    return String(s || '').toLowerCase().replace(/[^a-z؀-ۿ\s]+/g, ' ').split(/\s+/)
      .filter(function(t){ return t.length >= 3 && !NAME_TITLES[t]; });
  }
  function guessRepMap(salesmen, reps){
    var map = {};
    (salesmen || []).forEach(function(sm){
      var tokens = nameParts(sm);
      var best = null, bestD = 99;
      (reps || []).forEach(function(rep){
        var parts = nameParts(rep);
        if(!parts.length) parts = [String(rep).toLowerCase()];
        tokens.forEach(function(t){
          parts.forEach(function(p){
            var d = levenshtein(t, p);
            if(d < bestD && d <= 2){ best = rep; bestD = d; }
          });
        });
      });
      map[sm] = best;
    });
    return map;
  }
  function normClinicName(s){
    var stop = ['dental', 'center', 'centre', 'clinic', 'clinics', 'pharmacy', 'company',
      'co', 'wll', 'w.l.l', 'the', 'al', 'international', 'group', 'dr', 'medical', 'general', 'trading',
      'عيادة', 'عيادات', 'مركز', 'مجمع', 'مستشفى', 'مستوصف', 'صيدلية', 'دكتور', 'الدكتور', 'د'];
    return String(s || '').toLowerCase().replace(/[^a-z0-9؀-ۿ ]+/g, ' ')
      .split(/\s+/).filter(function(t){ return t && stop.indexOf(t) < 0; }).join(' ');
  }
  function isErpChannel(cust){
    var c = String(cust || '').toLowerCase();
    return ERP_CHANNELS.some(function(ch){ return c.indexOf(ch) >= 0; });
  }
  // A tie between clinics is NOT ambiguous when every candidate is a branch of
  // the same family — the invoice belongs to that clinic, counted ONCE under
  // its primary branch, whichever branch took delivery.
  function familyOfTie(ids, clinics, fams){
    var f = fams || clinicFamilies(clinics);
    var key = f.byClinic[ids[0]];
    if(!key) return null;
    for(var i = 1; i < ids.length; i++) if(f.byClinic[ids[i]] !== key) return null;
    var fam = f.fams[key];
    return { clinicId: fam.ids[0], channel: false, method: 'family', family: key, familyLabel: fam.label, branches: fam.count };
  }
  // Match one ERP customer name to an app clinic. erpMap overrides win.
  // Returns {clinicId, channel} — channel=true means "online/channel sale".
  // prep (optional): erpPrepClinics(clinics) — the same clinics' names already
  // normalized, for a caller matching many names against one list (the same
  // answers, without normalizing every clinic's name again for each name).
  function matchCustomer(cust, clinics, erpMap, prep){
    if(prep && prep.list !== clinics) prep = null;
    if(erpMap && Object.prototype.hasOwnProperty.call(erpMap, cust)){
      var v = erpMap[cust];
      return v === '@channel' ? { clinicId: null, channel: true, method: 'map' }
           : v === '@ignore' ? { clinicId: null, channel: false, ignored: true, method: 'map' }
           : { clinicId: v, channel: false, method: 'map' };
    }
    if(isErpChannel(cust)) return { clinicId: null, channel: true, method: 'channel' };
    var n = normClinicName(cust);
    if(!n) return { clinicId: null, channel: false, method: 'none' };
    var toks = n.split(' ');
    // Token-overlap scoring; collect EVERY clinic tied at the top score so two
    // branches of the same clinic ("Orion Salmiya" vs "Orion Hawally") are
    // never silently merged — a tie is reported as ambiguous, not guessed.
    var bestScore = 0, tied = [];
    (clinics || []).forEach(function(c, i){
      var ct = prep ? prep.toks[i] : normClinicName(c.name).split(' ');
      var ov = toks.filter(function(t){ return ct.indexOf(t) >= 0; }).length;
      var need = (toks.length === 1 || ct.length === 1) ? 1 : 2;
      if(ov < need) return;
      if(ov > bestScore){ bestScore = ov; tied = [c.id]; }
      else if(ov === bestScore){ tied.push(c.id); }
    });
    if(tied.length === 1) return { clinicId: tied[0], channel: false, method: 'token', score: bestScore };
    if(tied.length > 1){
      var famRes = familyOfTie(tied, clinics, prep ? prep.fams() : null);
      if(famRes) return famRes;
      return { clinicId: null, channel: false, ambiguous: true, candidates: tied, method: 'ambiguous' };
    }
    // No token match — try a de-spaced containment pass for spelling/spacing
    // variants ("Al-Noor" vs "Alnoor"), still branch-safe (unique winner only).
    var flat = n.replace(/ /g, '');
    if(flat.length >= 4){
      var fz = [];
      (clinics || []).forEach(function(c, i){
        var cf = prep ? prep.flat[i] : normClinicName(c.name).replace(/ /g, '');
        if(cf.length >= 4 && (cf.indexOf(flat) >= 0 || flat.indexOf(cf) >= 0)) fz.push(c.id);
      });
      if(fz.length === 1) return { clinicId: fz[0], channel: false, method: 'fuzzy' };
      if(fz.length > 1){
        var famFz = familyOfTie(fz, clinics, prep ? prep.fams() : null);
        if(famFz) return famFz;
        return { clinicId: null, channel: false, ambiguous: true, candidates: fz, method: 'ambiguous' };
      }
    }
    return { clinicId: null, channel: false, method: 'none' };
  }
  // A clinic list's names normalized once (matchCustomer's prep): the list
  // itself, each name's tokens and its de-spaced form, its families on demand.
  function erpPrepClinics(clinics){
    var list = clinics || [], fams = null, norm = list.map(function(c){ return normClinicName(c && c.name); });
    return { list: clinics, toks: norm.map(function(n){ return n.split(' '); }), flat: norm.map(function(n){ return n.replace(/ /g, ''); }),
      fams: function(){ return fams || (fams = clinicFamilies(list)); } };
  }
  // Branches of one clinic ("Orion Salmiya" / "Orion Hawally") form a FAMILY:
  // same rep, same distinctive first name-token (4+ chars, so "New X"/"New Y"
  // never merge on a generic word). Sales and returns are aggregated per
  // family so one clinic never LOOKS invoiced or returned twice just because
  // deliveries went to different branches. Visits/coverage stay per-branch.
  // Entity-type words: a clinic and a pharmacy sharing an owner's name are NOT
  // branches of each other, so the type signature is part of the family key.
  var FAMILY_TYPE_WORDS = ['clinic', 'clinics', 'pharmacy', 'pharmacies', 'hospital', 'center',
    'centre', 'dental', 'medical', 'polyclinic', 'lab',
    'عيادة', 'عيادات', 'صيدلية', 'مستشفى', 'مركز', 'مستوصف', 'مجمع', 'مختبر'];
  function familyTypeSig(name){
    var low = String(name || '').toLowerCase().replace(/[^a-z0-9؀-ۿ ]+/g, ' ').split(/\s+/);
    return FAMILY_TYPE_WORDS.filter(function(w){ return low.indexOf(w) >= 0; }).sort().join('+');
  }
  function clinicFamilies(clinics){
    var byKey = Object.create(null), byClinic = {}, fams = {};
    (clinics || []).forEach(function(c){
      if(!c.rep) return; // unassigned clinics never auto-cluster
      var tok = normClinicName(c.name).split(' ')[0] || '';
      if(tok.length < 4) return;
      var key = tok + '|' + c.rep + '|' + familyTypeSig(c.name);
      (byKey[key] = byKey[key] || []).push(c);
    });
    Object.keys(byKey).forEach(function(key){
      var group = byKey[key];
      if(group.length < 2) return;
      var ids = group.map(function(c){ return c.id; }).sort();
      var tok = key.split('|')[0];
      // Human label: the original word whose normalized form IS the family
      // token ("Orion"), never a noise word like "Dr." that norm discards.
      var lead = tok;
      var words = String(group[0].name || '').trim().split(/\s+/);
      for(var i = 0; i < words.length; i++){
        if(normClinicName(words[i]) === tok){ lead = words[i]; break; }
      }
      fams[key] = { key: key, label: lead, ids: ids, rep: group[0].rep || '', count: group.length };
      group.forEach(function(c){ byClinic[c.id] = key; });
    });
    return { byClinic: byClinic, fams: fams };
  }
  // Territory attribution: a sale to a KNOWN clinic belongs to the rep who
  // owns that clinic, whatever salesman name the ERP invoice carries. Only
  // when the customer isn't a matched clinic (channel / unmatched / ambiguous)
  // do we fall back to the file's salesman→rep mapping.
  // A clinic handed to another rep keeps its history: `repSince` (YYYY-MM-DD)
  // is the first day the new owner counts, and lines dated before it still
  // belong to `prevRep` — so last month's closed figures never move.
  function clinicRepOn(c, date){
    if(c.repSince && c.prevRep && date && date < c.repSince) return c.prevRep;
    return c.rep || null;
  }
  // A SHARED account (hospitals, the ministry, a university…) has no single
  // owner for sales: from `sharedSince` each invoice counts in full for the
  // team member who issued it (the file's salesman); earlier lines keep the
  // territory rule, so closed months never move.
  function clinicSharedOn(c, date){
    return !!(c && c.shared) && (!c.sharedSince || !date || date >= c.sharedSince);
  }
  // The person one ERP line counts for, given its customer's match (the
  // matchCustomer result): erpRowRep's rule, split out so a caller can match
  // each distinct name once and then credit every line (v113).
  // byId (optional): erpClinicIndex(clinics) — the clinic a match names found in a map made once for a pass, instead
  // of going over the list for every line (v126 speed, part 4: the first clinic with that id, as the loop finds it).
  function erpRepOfMatch(m, r, clinics, repMap, byId){
    if(m && m.clinicId){
      if(byId){
        var c = byId.get(m.clinicId);
        if(c){
          if(clinicSharedOn(c, r.date)) return (repMap || {})[r.salesman] || null;
          return clinicRepOn(c, r.date) || (repMap || {})[r.salesman] || null;
        }
        return (repMap || {})[r.salesman] || null;
      }
      for(var i = 0; i < (clinics || []).length; i++){
        if(clinics[i].id !== m.clinicId) continue;
        if(clinicSharedOn(clinics[i], r.date)) return (repMap || {})[r.salesman] || null;
        return clinicRepOn(clinics[i], r.date) || (repMap || {})[r.salesman] || null;
      }
    }
    return (repMap || {})[r.salesman] || null;
  }
  // A clinic list by id, for one pass over many lines: the FIRST clinic with each id (the one erpRepOfMatch's loop stops at).
  function erpClinicIndex(clinics){
    var m = new Map();
    (clinics || []).forEach(function(c){ if(c && !m.has(c.id)) m.set(c.id, c); });
    return m;
  }
  // match (optional): erpMatcher(clinics, erpMap) — a caller crediting many lines in one pass matches each distinct
  // name once (the same answer: matchCustomer's), instead of normalizing every clinic's name again for every line;
  // made for these very clinics, it also finds each match's clinic by id (its byId).
  function erpRowRep(r, clinics, erpMap, repMap, match){
    var name = (r.customer || '').trim();
    return erpRepOfMatch(match ? match(name) : matchCustomer(name, clinics, erpMap), r, clinics, repMap, match && match.clinics === clinics && match.byId ? match.byId() : null);
  }
  // Split a rep's monthly brand targets (from the uploaded DSR) across her
  // clinics: each clinic's share of a brand's target follows its share of that
  // brand's actual ERP sales history; brands nobody bought yet fall back to
  // clinic-class weights (A=3, B=2, C=1) so every clinic still gets a concrete
  // number to chase. Returns {byClinic: {clinicId: {total, byBrand}}, totals}.
  function allocateClinicTargets(opts){
    var reps = opts.rep ? [opts.rep] : null;
    var clinics = (opts.clinics || []).filter(function(c){
      return c.cls !== 'Closed' && (!reps || reps.indexOf(c.rep) >= 0);
    });
    var brandTargets = opts.brandTargets || {};
    var out = { byClinic: {}, totals: { target: 0 } };
    if(!clinics.length) return out;
    clinics.forEach(function(c){ out.byClinic[c.id] = { total: 0, byBrand: {} }; });
    // Brand sales per clinic from the ERP rows (invoice lines only).
    var salesByBrand = Object.create(null); // brand -> {clinicId: net}
    var match = erpMatcher(clinics, opts.erpMap); // each customer name once (v126 speed)
    (opts.erpRows || []).forEach(function(r){
      if(r.type === 'return') return;
      var m = match((r.customer || '').trim());
      if(!m.clinicId || !out.byClinic[m.clinicId]) return;
      var b = normBrand(r.brand);
      (salesByBrand[b] = salesByBrand[b] || Object.create(null))[m.clinicId] =
        (salesByBrand[b][m.clinicId] || 0) + Math.max(0, r.net || 0);
    });
    var clsW = { A: 3, B: 2, C: 1 };
    Object.keys(brandTargets).forEach(function(brand){
      var amount = brandTargets[brand];
      if(!(amount > 0)) return;
      var sales = salesByBrand[normBrand(brand)] || {};
      var weights = {}, wSum = 0;
      clinics.forEach(function(c){
        var w = sales[c.id] || 0;
        weights[c.id] = w; wSum += w;
      });
      if(wSum <= 0){
        clinics.forEach(function(c){ weights[c.id] = clsW[c.cls] || 1; });
        wSum = clinics.reduce(function(s2, c){ return s2 + weights[c.id]; }, 0);
      }
      clinics.forEach(function(c){
        var share = Math.round(amount * weights[c.id] / wSum * 1000) / 1000;
        if(share <= 0) return;
        out.byClinic[c.id].byBrand[brand] = share;
        out.byClinic[c.id].total = Math.round((out.byClinic[c.id].total + share) * 1000) / 1000;
      });
      out.totals.target = Math.round((out.totals.target + amount) * 1000) / 1000;
    });
    return out;
  }
  // Turn one brand's money gap into CONCRETE UNITS: "sell ~3x Cordless Plus
  // + 2x Cordless Freedom". Products the clinic already re-buys come first
  // (the easiest sale), then the market's best sellers, then the catalog as a
  // last resort. Unit prices are the REAL average invoice prices. The plan
  // always covers the gap (units are rounded up), and a small gap gets a
  // single product instead of a scatter of one-unit lines.
  // The lines of one list that a plan for a brand reads (invoices with a value and units, of that brand, naming a
  // product), in the list's order: worked out once per list and brand — a screen asks for a plan per clinic and brand
  // over the same year of lines (v126 speed; checked by the list's length, as erpWinsIndex). Nothing in it is handed out.
  var _unitLines = new WeakMap();
  function unitLinesOf(rows, target){
    var e = _unitLines.get(rows);
    if(!e || e.n !== rows.length){ e = { n: rows.length, by: new Map() }; _unitLines.set(rows, e); }
    var out = e.by.get(target);
    if(!out){
      out = [];
      rows.forEach(function(r){
        if(r.type === 'return' || !(r.net > 0) || !(r.qty > 0)) return;
        if(normBrand(r.brand) !== target) return;
        if(!(r.product || '').trim()) return;
        out.push(r);
      });
      e.by.set(target, out);
    }
    return out;
  }
  // The market's side of a plan (every line of the list, of that brand) is the same for every clinic a screen asks
  // about: summed once per list and brand, product by product in the order the lines first name them, each product's
  // lines kept beside its sums (v126 speed: the clinic analysis went over the year's lines once per clinic and brand).
  var _unitMarket = new WeakMap();
  function unitMarketOf(rows, target){
    var e = _unitMarket.get(rows);
    if(!e || e.n !== rows.length){ e = { n: rows.length, by: new Map() }; _unitMarket.set(rows, e); }
    var m = e.by.get(target);
    if(!m){
      m = { order: [], sums: new Map() };
      unitLinesOf(rows, target).forEach(function(r){
        var pn = (r.product || '').trim();
        var s = m.sums.get(pn);
        if(!s){ s = { q: 0, v: 0, lines: [] }; m.sums.set(pn, s); m.order.push(pn); }
        s.q += r.qty; s.v += r.net; s.lines.push(r);
      });
      e.by.set(target, m);
    }
    return m;
  }
  function unitSellPlan(opts){
    var target = normBrand(opts.brand);
    var gap = opts.gap || 0;
    if(!(gap > 0)) return [];
    var stats = Object.create(null);
    var add = function(rows, mine){
      (rows || []).forEach(function(r){
        if(r.type === 'return' || !(r.net > 0) || !(r.qty > 0)) return;
        if(normBrand(r.brand) !== target) return;
        var pn = (r.product || '').trim(); if(!pn) return;
        var a = stats[pn] || (stats[pn] = { q: 0, v: 0, mine: false });
        a.q += r.qty; a.v += r.net; if(mine) a.mine = true;
      });
    };
    add(Array.isArray(opts.clinicRows) ? unitLinesOf(opts.clinicRows, target) : opts.clinicRows, true); // (the same lines, in the same order)
    if(Array.isArray(opts.allRows)){
      // the very sums of adding the market's lines one by one after the clinic's: a product the clinic did not buy
      // starts at 0 and takes the market's lines in their order (its kept sums are exactly that); one it bought takes
      // them one by one after its own; the products join in the order the lines first name them
      var mk = unitMarketOf(opts.allRows, target);
      mk.order.forEach(function(pn){
        var s = mk.sums.get(pn), a = stats[pn];
        if(!a){ stats[pn] = { q: s.q, v: s.v, mine: false }; return; }
        s.lines.forEach(function(r){ a.q += r.qty; a.v += r.net; });
      });
    } else add(opts.allRows, false);
    var cands = Object.keys(stats).map(function(pn){
      var a = stats[pn];
      return { product: pn, price: Math.round(a.v / a.q * 1000) / 1000, popularity: a.q, mine: a.mine };
    }).filter(function(x){ return x.price > 0; });
    cands.sort(function(a, b){ return (b.mine ? 1 : 0) - (a.mine ? 1 : 0) || b.popularity - a.popularity; });
    if(!cands.length){
      cands = (opts.products || []).filter(function(pr){
        return normBrand(pr.brand) === target && pr.price > 0;
      }).slice(0, 2).map(function(pr){ return { product: pr.name, price: pr.price, popularity: 0, mine: false }; });
    }
    if(!cands.length) return [];
    var chosen = cands.slice(0, 3);
    // A gap smaller than ~1.5 of the best product's price: one product, no scatter.
    if(gap < chosen[0].price * 1.5) chosen = [chosen[0]];
    var popSum = chosen.reduce(function(s2, c){ return s2 + Math.max(1, c.popularity); }, 0);
    return chosen.map(function(c){
      var share = gap * Math.max(1, c.popularity) / popSum;
      var units = Math.max(1, Math.ceil(share / c.price));
      return { product: c.product, price: c.price, units: units,
        amount: Math.round(units * c.price * 1000) / 1000, mine: c.mine };
    });
  }
  // ==== CROSS-SELL / UP-SELL ====
  // Answers the two questions a rep has at the clinic door: what do they
  // already buy, and what should I sell them next? Every suggestion carries
  // its evidence — either this clinic's own re-order history, or how many
  // comparable clinics already buy the thing they are missing.
  function catKeyOf(s){ return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }

  // Invoice product names are free text; the catalog is the source of brand,
  // category and list price. Token overlap is enough to bridge the two.
  // A product's name and brand as tokens, kept beside the product and worked out again when either changes (v126 speed:
  // every invoice line's product was compared with every product of the catalog, each tokenized again each time).
  var _catToks = new WeakMap();
  // Words and numbers, a number cut from the letters it touches (v130: an invoice's "0.5mm" is the catalog's "0.5 mm" —
  // read as one word "5mm" it matched nothing, and the 0.5 mm brush's lines went to the 0.45 mm one)
  function catWords(s){ return String(s || '').toLowerCase().replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2').replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/); }
  function catTokensOf(pr){
    var e = _catToks.get(pr);
    if(e && e.n === pr.name && e.b === pr.brand) return e.t;
    var t = catWords((pr.name || '') + ' ' + (pr.brand || ''));
    _catToks.set(pr, { n: pr.name, b: pr.brand, t: t });
    return t;
  }
  function matchCatalogProduct(name, products){
    var nt = catWords(name).filter(Boolean);
    if(!nt.length) return null;
    var best = null, bestScore = 0;
    (products || []).forEach(function(pr){
      var pt = pr && typeof pr === 'object' ? catTokensOf(pr) : catWords((pr.name || '') + ' ' + (pr.brand || ''));
      var ov = nt.filter(function(t){ return pt.indexOf(t) >= 0; }).length;
      var score = ov / Math.max(1, Math.max(nt.length, Math.min(pt.length, nt.length + 2)));
      if(ov >= Math.min(2, nt.length) && score > bestScore){ best = pr; bestScore = score; }
    });
    return bestScore >= 0.5 ? best : null;
  }

  // The ERP part of the purchase lines crossSellPlan reads — every clinic's (the market), each line's product in the
  // catalog's words: from the lines, the customer matcher (each customer name once, v126 speed; the pass kept for these
  // very clinics and links, erpShareKept, or one of its own) and the catalog alone, whichever clinic the guide is for.
  function crossSellErpLines(erpRows, match, products){
    var memo = {}, lines = [], seen = Object.create(null); // seen: a product text's catalogInfo, its first answer (the same object)
    function catalogInfo(name){
      var k = catKeyOf(name);
      if(memo[k] !== undefined) return memo[k];
      var pr = matchCatalogProduct(name, products);
      return (memo[k] = pr ? { name: pr.name, cat: pr.cat || '', brand: pr.brand || '', price: pr.price || 0 } : null);
    }
    (erpRows || []).forEach(function(r){
      if(!r || r.type === 'return') return;
      if(!(r.net > 0) && !(r.qty > 0)) return;
      var m = match((r.customer || '').trim());
      if(!m.clinicId) return;
      var pn = (r.product || '').trim();
      if(!pn) return;
      var ci = pn in seen ? seen[pn] : (seen[pn] = catalogInfo(pn));
      lines.push({ clinicId: m.clinicId, product: (ci && ci.name) || pn,
        brand: normBrand(r.brand || (ci && ci.brand) || ''), cat: (ci && ci.cat) || '',
        qty: Math.max(0, r.qty || 0), net: Math.max(0, r.net || 0), date: r.date || '' });
    });
    return lines;
  }
  function crossSellPlan(opts){
    opts = opts || {};
    var clinics = opts.clinics || [];
    var products = opts.products || [];
    var today = opts.today || todayStr();
    var limit = opts.limit || 3;
    var out = { bought: [], upsell: [], cross: [], lapsed: [], catsBought: 0, lines: 0, net: 0 };
    var me = null;
    clinics.forEach(function(c){ if(c && c.id === opts.clinicId) me = c; });
    if(!me) return out;

    // Purchase lines: ERP invoices are authoritative; app-logged orders keep
    // the guide alive for clinics whose invoices have not been imported yet.
    // opts.erpLines: the ERP part made by crossSellErpLines from the very rows, clinics, links and catalog passed (a
    // caller showing the guides of several clinics of one state makes it once, v126 speed part 4) — else made here
    var lines = opts.erpLines ? opts.erpLines.slice() : crossSellErpLines(opts.erpRows, opts.share && opts.share.clinics === opts.clinics && opts.share.erpMap === opts.erpMap ? opts.share.match : erpMatcher(clinics, opts.erpMap), products);
    var byKey = Object.create(null);
    products.forEach(function(pr){ byKey[pr._key || pr.id] = pr; });
    (opts.visits || []).forEach(function(v){
      if(!v || !v.clinicId) return;
      (v.orders || []).forEach(function(o){
        (o.items || []).forEach(function(it){
          var pr = byKey[it.productId];
          if(!pr) return;
          lines.push({ clinicId: v.clinicId, product: pr.name, brand: normBrand(pr.brand || ''),
            cat: pr.cat || '', qty: it.qty || 0, net: (pr.price || 0) * (it.qty || 0), date: v.date || '' });
        });
      });
    });

    var mineByProduct = Object.create(null), myCat = Object.create(null), clinicCats = Object.create(null), catClinics = Object.create(null), marketByCat = Object.create(null);
    lines.forEach(function(l){
      var cat = l.cat;
      if(cat){
        (clinicCats[l.clinicId] = clinicCats[l.clinicId] || Object.create(null))[cat] = true;
        (catClinics[cat] = catClinics[cat] || Object.create(null))[l.clinicId] = true;
        var mc = marketByCat[cat] || (marketByCat[cat] = { qty: 0, net: 0, prods: Object.create(null) });
        mc.qty += l.qty; mc.net += l.net;
        var mp = mc.prods[l.product] || (mc.prods[l.product] = { qty: 0, net: 0, clinics: Object.create(null), brand: l.brand });
        mp.qty += l.qty; mp.net += l.net; mp.clinics[l.clinicId] = true;
      }
      if(l.clinicId !== me.id) return;
      out.lines++; out.net += l.net;
      var a = mineByProduct[l.product] || (mineByProduct[l.product] =
        { product: l.product, brand: l.brand, cat: cat, qty: 0, net: 0, last: '', times: 0 });
      a.qty += l.qty; a.net += l.net; a.times++;
      if(l.date > a.last) a.last = l.date;
      if(cat){
        var k = myCat[cat] || (myCat[cat] = { qty: 0, net: 0 });
        k.qty += l.qty; k.net += l.net;
      }
    });
    out.net = Math.round(out.net * 1000) / 1000;

    var myCats = Object.keys(myCat);
    out.catsBought = myCats.length;
    out.bought = Object.keys(mineByProduct).map(function(k){ return mineByProduct[k]; })
      .sort(function(a, b){ return b.net - a.net; })
      .map(function(b){ return { product: b.product, brand: b.brand, cat: b.cat,
        units: b.qty, net: Math.round(b.net * 1000) / 1000, lastDate: b.last, times: b.times }; })
      .slice(0, Math.max(limit, 5));

    // Cross-sell: a category comparable clinics buy and this one never has.
    // "Comparable" = same class, or overlapping buying profile.
    var cross = [];
    Object.keys(marketByCat).forEach(function(cat){
      if(myCat[cat]) return;
      var buyers = Object.keys(catClinics[cat] || {}).filter(function(id){ return id !== me.id; });
      var similar = buyers.filter(function(id){
        var peer = null;
        clinics.forEach(function(c){ if(c && c.id === id) peer = c; });
        if(peer && me.cls && peer.cls === me.cls) return true;
        var pc = clinicCats[id] || {};
        return myCats.some(function(c2){ return pc[c2]; });
      });
      if(!similar.length) return;
      var best = null;
      Object.keys(marketByCat[cat].prods).forEach(function(pn){
        var pp = marketByCat[cat].prods[pn];
        var score = Object.keys(pp.clinics).length * 2 + pp.qty;
        if(!best || score > best.score) best = { name: pn, brand: pp.brand, score: score, qty: pp.qty };
      });
      if(!best) return;
      var pr = matchCatalogProduct(best.name, products);
      cross.push({ product: best.name, brand: best.brand, cat: cat,
        price: pr ? pr.price || 0 : 0, peers: similar.length, marketNet: marketByCat[cat].net,
        reason: similar.length + ' comparable clinic' + (similar.length === 1 ? '' : 's') +
          ' buy ' + cat + ' — this one never has' });
    });
    cross.sort(function(a, b){ return b.peers - a.peers || b.marketNet - a.marketNet; });
    out.cross = cross.slice(0, limit);

    // Up-sell: a real price step inside a category they already buy, proven by
    // other clinics buying it.
    var ups = [];
    myCats.forEach(function(cat){
      var mineAvg = myCat[cat].qty > 0 ? myCat[cat].net / myCat[cat].qty : 0;
      if(!(mineAvg > 0)) return;
      var mc = marketByCat[cat];
      Object.keys(mc.prods).forEach(function(pn){
        if(mineByProduct[pn]) return;
        var pp = mc.prods[pn];
        var price = pp.qty > 0 ? pp.net / pp.qty : 0;
        if(!(price >= mineAvg * 1.25)) return;
        var buyers = Object.keys(pp.clinics).filter(function(id){ return id !== me.id; }).length;
        if(!buyers) return;
        ups.push({ product: pn, brand: pp.brand, cat: cat,
          price: Math.round(price * 1000) / 1000, from: Math.round(mineAvg * 1000) / 1000,
          buyers: buyers, lift: price / mineAvg,
          reason: 'They buy ' + cat + ' at about ' + money(Math.round(mineAvg * 1000) / 1000) +
            ' a unit — this is the step up, and ' + buyers + ' other clinic' + (buyers === 1 ? ' takes' : 's take') + ' it' });
      });
    });
    ups.sort(function(a, b){ return b.buyers - a.buyers || b.lift - a.lift; });
    out.upsell = ups.slice(0, limit);

    // Lapsed: a proven repeat purchase that stopped.
    var gapDays = opts.lapsedDays || 45;
    out.lapsed = out.bought.filter(function(b){
      return b.times >= 2 && b.lastDate && daysBetween(b.lastDate, today) >= gapDays;
    }).map(function(b){
      var d = daysBetween(b.lastDate, today);
      return { product: b.product, brand: b.brand, cat: b.cat, lastDate: b.lastDate,
        daysSince: d, units: b.units, times: b.times,
        reason: 'Bought ' + b.times + ' times, last ' + fmtDate(b.lastDate) + ' (' + d + ' days ago) — due a re-order' };
    }).sort(function(a, b){ return b.daysSince - a.daysSince; }).slice(0, limit);

    return out;
  }

  // ==== CONTACTS BULK IMPORT ====
  // One sheet with every contact in the market -> parsed, matched to the
  // right clinic automatically, specialties normalized, birthdays accepted in
  // any common shape (ISO, DD/MM/YYYY, or a raw Excel serial number).
  function parseDateLoose(v){
    if(v == null || v === '') return '';
    if(typeof v === 'number' || /^\d+(\.\d+)?$/.test(String(v).trim())){
      var n = parseFloat(v);
      if(n > 10000 && n < 80000){ // Excel serial (days since 1899-12-30)
        var d = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
        return d.toISOString().slice(0, 10);
      }
    }
    var str = String(v).trim();
    var iso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if(iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
    var dmy = str.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if(dmy){
      var y = +dmy[3]; if(y < 100) y += y > 30 ? 1900 : 2000;
      var mo = +dmy[2], da = +dmy[1];
      if(mo > 12 && da <= 12){ var tswp = mo; mo = da; da = tswp; } // MM/DD written the other way
      if(mo >= 1 && mo <= 12 && da >= 1 && da <= 31)
        return y + '-' + String(mo).padStart(2, '0') + '-' + String(da).padStart(2, '0');
    }
    return '';
  }
  var SPECIALTY_ALIASES = {
    'ortho': 'Orthodontist', 'orthodont': 'Orthodontist', 'تقويم': 'Orthodontist',
    'perio': 'Periodontist', 'لثة': 'Periodontist',
    'pedo': 'Pedodontist', 'اطفال': 'Pedodontist', 'أطفال': 'Pedodontist',
    'prostho': 'Prosthodontist', 'تركيبات': 'Prosthodontist',
    'endo': 'Endodontist', 'عصب': 'Endodontist', 'جذور': 'Endodontist',
    'surg': 'Oral Surgeon', 'جراح': 'Oral Surgeon',
    'hygien': 'Hygienist',
    'manager': 'Clinic Manager', 'مدير': 'Clinic Manager',
    'general': 'General Dentist', 'gp': 'General Dentist', 'عام': 'General Dentist', 'اسنان': 'General Dentist', 'أسنان': 'General Dentist',
  };
  function matchSpecialty(text, specialties){
    var t = String(text || '').toLowerCase().trim();
    if(!t) return '';
    for(var i = 0; i < (specialties || []).length; i++)
      if(specialties[i].toLowerCase() === t) return specialties[i];
    for(var k in SPECIALTY_ALIASES)
      if(t.indexOf(k) >= 0) return SPECIALTY_ALIASES[k];
    for(var j = 0; j < (specialties || []).length; j++)
      if(t.indexOf(specialties[j].toLowerCase().split(' ')[0]) >= 0) return specialties[j];
    return '';
  }
  // ==== CONTACT IMPORT (people sheets → doctors/hygienists) ====
  // The team's own spreadsheets are messy by nature: a title row above the
  // header, several people columns ("Doctor", "Dentist", "Hygienist"), a
  // phone column called "Contact Number", a name cell that also carries the
  // role and the clinic ("Lina Aline Hygenist"), abbreviations for clinics,
  // and the same person repeated across sheets. Everything below exists to
  // turn that into clean, de-duplicated contacts attached to the right clinic.
  var PERSON_HDR = /hygien|dentist|doctor|dr\.?\s|contact\s*name|^name$|physician|staff|person|طبيب|دكتور|^اسم$|اسم (الطبيب|الدكتور|الشخص|جهة الاتصال|الممرض)/i;
  var LOCATION_HDR = /location|area|address|branch|منطقة|موقع|عنوان|فرع/i;
  var PHONE_HDR = /phone|mobile|tel\b|whats|number|contact\s*(no|num)|هاتف|رقم|جوال|موبايل|واتس/i;
  var CLINIC_HDR = /clinic|center|centre|hospital|pharmacy|account|عيادة|مركز|مستشفى|صيدلية|جهة/i;
  var TITLE_HDR = /special|title|position|role|تخصص|لقب|وظيفة/i;
  var BIRTHDAY_HDR = /birth|b\.?day|dob|ميلاد/i;
  var NOTES_HDR = /note|remark|comment|feedback|action|ملاحظ|تقرير/i;
  var HYG_TOKEN = /\b(hyg\w*)\b/i;                       // hygienist, hygenist, hyginist, hygeinst…
  var CLINIC_WORD = /\b(clinic|clinics|center|centre|hospital|hosp|tower|pharmacy|dental|polyclinic|medical)\b/i;
  var PERSON_TITLE = /^(ms|mr|mrs|miss|dr|dra|d)\.?\s*/i;

  // Spelling variants and abbreviations the team uses for clinics in their own
  // sheets, expanded before a hint is matched against the app's clinics.
  var CLINIC_HINT_ALIASES = [
    [/\bnhc\b/g, 'nael hazeem sharq'],
    [/\bnael\s+(al\s*)?haze+m\b/g, 'nael hazeem sharq'],
    [/\balien\b/g, 'aline'],
    [/\bspecializrd\b/g, 'specialized'],
    [/\broyale?\s+h[ay]+a?t+\b/g, 'royale hayat hospital'],
    [/\bansan\b/g, 'asnan'],
    [/\bdaman\b/g, 'dasman'],
    [/\bhekma\b/g, 'al hekma dental center'],
    [/\b(al\s*)?seef(\s+hosp\w*)?\b/g, 'al seef hospital'],
    [/\bgrow\s+clinic\b/g, ' '],
    [/\bmoh\b/g, 'ministry of health'],
    [/\bhosp\b/g, 'hospital'],
    [/\basnan\s+co\b\.?/g, 'asnanco'],
  ];
  // Words that name a place, not a clinic — "Jahra" after a hygienist's name is where she works, not who she works for.
  var AREA_WORDS = ['jahra','salmiya','hawally','hawalli','farwaniya','fahaheel','fahahel','mangaf','mahboula','jabriya','sabah','salem','shaab','sharq','kuwait','city','egaila','fintas','avenues','mall','kipco','hamra','tijaria','riggae','bneid','beneid','gar','algar','alghar','qurain','mubarak','kabeer','ahmadi','jleeb','khaitan','rumaithiya','mishref','bayan','surra','qadsiya','adan','dasma','shuwaikh'];
  // Tokens that never identify a clinic on their own.
  var GENERIC_WORDS = ['hospital','clinic','clinics','center','centre','dental','medical','care','group','tower','plus','co','company','pharmacy','international','general','dr','al','the','of','polyclinic','services','service','new'];
  // A hint made only of these says nothing at all ("Dental", "Clinic", "H").
  var PURE_NOISE = ['dental','clinic','clinics','center','centre','hospital','medical','dr','al','the','of','and'];
  var NOT_A_PERSON = /^(no|none|n\/a|yes|close|closed|floater|nurse|hygienist|hygienists|filipino|filipina|arab|indian|partimer|part\s*timer|pharmacy|office|self|team|staff|reception|tbd|na|-)\b/i;
  function hintSaysSomething(h){
    var t = normClinicHint(h);
    if(t.length < 2 || /^ksa$/.test(t)) return false;
    var toks = t.split(' ').filter(Boolean);
    // "QX", "Dental 5" carry a real identifier; "H", "Dental", "Clinic" do not
    return toks.some(function(w){ return PURE_NOISE.indexOf(w) < 0 && (w.length >= 2 || /^\d$/.test(w)) && (w.length >= 2 || toks.length > 1); });
  }
  function isAreaHint(h){ var t = normClinicHint(h).split(' ').filter(Boolean); return t.length > 0 && t.every(function(w){ return AREA_WORDS.indexOf(w) >= 0 || /^\d+$/.test(w); }); }
  function distinctiveTokens(name){ return normClinicName(name).split(' ').filter(function(t){ return t && GENERIC_WORDS.indexOf(t) < 0; }); }
  function normClinicHint(s){
    var t = String(s || '').toLowerCase().replace(/[()"'’“”]/g, ' ').replace(/\s+/g, ' ').trim();
    CLINIC_HINT_ALIASES.forEach(function(a){ t = t.replace(a[0], a[1]); });
    return t.replace(/\s+/g, ' ').trim();
  }
  function normPerson(name){
    return String(name || '').toLowerCase().replace(PERSON_TITLE, '').replace(/[^a-z0-9؀-ۿ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function tidyPersonName(name){
    return String(name || '').replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim()
      .replace(/^(Ms|Mr|Mrs|Miss|Dr)\.?\s*/i, function(m, t){ return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() + '. '; })
      .replace(/\s+\.$/, '').trim();
  }
  function looksLikeName(s){
    var t = String(s || '').trim();
    if(!t || t.length > 60) return false;
    if(t.split(/\s+/).length > 8) return false;
    if(/[.!?;]\s+[A-Za-z]/.test(t) && t.length > 30) return false; // a sentence, not a name
    if(/^\d|\d{3,}/.test(t) || NOT_A_PERSON.test(t)) return false;   // "No Hygienist", "1 / Arab", "Floater", a phone number
    return /[A-Za-z؀-ۿ]{3}/.test(t);
  }
  // "Ms. Dima, Ms.Ruby and Ms.Mimi" → three people
  function splitPeople(cell){
    var t = String(cell || '').trim();
    if(!/(,|&|\band\b|\+)/i.test(t)) return [t];
    var parts = t.split(/\s*(?:,|&|\band\b|\+)\s*/i).map(function(x){ return x.trim(); }).filter(Boolean);
    if(parts.length < 2 || !parts.every(looksLikeName)) return [t];
    return parts;
  }
  // "Lina Aline Hygenist" → {name:'Lina', hint:'Aline', title:'Hygienist'}
  // "Dr Hala Example Hygenist Nael Hazem" → name 'Dr Hala Example', hint 'Nael Hazem'
  // "Dana El Sample Kuwait Hospital Hyg" → name 'Dana El Sample', hint 'Kuwait Hospital'
  function splitPersonHint(raw, clinics){
    var s = String(raw || '').replace(/[“”"]/g, ' ').replace(/\s+/g, ' ').trim();
    var m = s.match(HYG_TOKEN);
    if(!m) return { name: s, hint: '', title: '' };
    var before = s.slice(0, m.index).trim();
    var after = s.slice(m.index + m[0].length).trim();
    var m2 = after.match(HYG_TOKEN);                 // a second copy of the role → keep what precedes it
    if(m2) after = after.slice(0, m2.index).trim();
    var fill = /\b(cheif|chief|the|from)\b/gi;
    before = before.replace(fill, ' ').replace(/\s+/g, ' ').trim();
    after = after.replace(fill, ' ').replace(/\s+/g, ' ').trim();
    var name = before.replace(/[.,]+$/, '').trim(), hint = after, area = '';
    if(hint && isAreaHint(hint)){ area = hint; hint = ''; }      // "iane Bayan Hygenist Jahra" → Jahra is where, not who
    if(!name && after){                              // "Hygeinist Rana Sample Care" → the name follows the role
      var w = after.split(' '); name = w[0]; hint = w.slice(1).join(' ');
    } else if(!hint){
      var words = name.split(/\s+/);
      var ci = -1;
      for(var i = 0; i < words.length; i++) if(CLINIC_WORD.test(words[i])){ ci = i; break; }
      if(ci >= 0){                                   // "Rina. Bayside Clinic" / "Mia Asnan Tower"
        var cut = Math.max(1, ci - 1);
        hint = words.slice(cut).join(' '); name = words.slice(0, cut).join(' ');
      } else if(words.length >= 2){
        // "Lina Aline" / "Dr Rana Al Demo Moh": the shortest tail that names a clinic we know, or an abbreviation we expand
        for(var k = words.length - 1; k >= 1; k--){
          var tail = words.slice(k).join(' ');
          var aliased = normClinicHint(tail) !== tail.toLowerCase().replace(/\s+/g, ' ').trim();
          var mm = (clinics && clinics.length) ? matchCustomer(normClinicHint(tail), clinics, {}) : { clinicId: null };
          if(mm.clinicId || aliased){ hint = tail; name = words.slice(0, k).join(' '); break; }
        }
      }
    }
    name = name.replace(/[.,]+$/, '').trim();
    hint = hint.replace(/^[.,\-–]+|[.,\-–]+$/g, '').trim();
    if(hint && !hintSaysSomething(hint)) hint = '';   // "H", "Dental", "Clinic", "Ksa" say nothing
    if(CLINIC_WORD.test(name) && name.split(' ').length <= 2 && !PERSON_TITLE.test(name)) return { name: '', hint: name, area: area, title: 'Hygienist' }; // "Sen Clinic Hygenist": no person named
    return { name: name, hint: hint, area: area, title: 'Hygienist' };
  }
  function detectContactHeader(all){
    for(var i = 0; i < Math.min(all.length, 20); i++){
      var r = all[i] || [], cols = { people: [], phones: [], clinic: -1, location: -1, title: -1, birthday: -1, notes: -1 };
      for(var c = 0; c < r.length; c++){
        var h = String(r[c] || '').trim();
        if(!h || h.length > 40) continue;
        if(LOCATION_HDR.test(h)) { if(cols.location < 0) cols.location = c; }
        else if(PERSON_HDR.test(h) && !/^total/i.test(h)) cols.people.push({ col: c, title: /hygien/i.test(h) ? 'Hygienist' : '' });
        else if(PHONE_HDR.test(h)) cols.phones.push(c);
        else if(CLINIC_HDR.test(h)) { if(cols.clinic < 0) cols.clinic = c; }
        else if(TITLE_HDR.test(h)) { if(cols.title < 0) cols.title = c; }
        else if(BIRTHDAY_HDR.test(h)) { if(cols.birthday < 0) cols.birthday = c; }
        else if(NOTES_HDR.test(h)) { if(cols.notes < 0) cols.notes = c; }
      }
      if(cols.people.length && (cols.clinic >= 0 || cols.phones.length)) return { at: i, cols: cols, width: r.length };
    }
    return null;
  }
  // Rows → contacts. opts.clinics lets a role-and-clinic name cell be split.
  function parseContactRows(all, specialties, opts){
    if(!all || !all.length) return { contacts: [], skipped: 0, error: 'NO_ROWS' };
    var hdr = detectContactHeader(all);
    if(!hdr) return { contacts: [], skipped: 0, error: 'NO_HEADER' };
    var cols = hdr.cols, clinics = (opts && opts.clinics) || [];
    var headed = {};
    cols.people.forEach(function(p){ headed[p.col] = 1; }); cols.phones.forEach(function(c){ headed[c] = 1; });
    ['clinic', 'location', 'title', 'birthday', 'notes'].forEach(function(k){ if(cols[k] >= 0) headed[cols[k]] = 1; });
    // each people column pairs with the nearest phone column to its right
    cols.people.forEach(function(p, i){
      var next = cols.people[i + 1] ? cols.people[i + 1].col : Infinity;
      var right = cols.phones.filter(function(c){ return c > p.col && c < next; });
      p.phone = right.length ? right[0] : (cols.phones.filter(function(c){ return c > p.col; })[0] != null ? cols.phones.filter(function(c){ return c > p.col; })[0] : (cols.phones.length === 1 ? cols.phones[0] : -1));
    });
    // a "people" column whose cells are sentences is a report column, not names
    cols.people = cols.people.filter(function(p){
      var vals = all.slice(hdr.at + 1).map(function(r){ return String((r || [])[p.col] || '').trim(); }).filter(Boolean);
      if(!vals.length) return false;
      var ok = vals.filter(function(v){ return splitPeople(v).every(looksLikeName); }).length;
      return ok / vals.length >= 0.6;
    });
    if(!cols.people.length) return { contacts: [], skipped: 0, error: 'NO_HEADER' };
    var contacts = [], skipped = 0;
    for(var rI = hdr.at + 1; rI < all.length; rI++){
      var row = all[rI] || [];
      var clinic = cols.clinic >= 0 ? String(row[cols.clinic] || '').trim() : '';
      var area = cols.location >= 0 ? String(row[cols.location] || '').trim() : '';
      var extra = [];
      for(var x = 0; x < row.length; x++){
        var v = String(row[x] == null ? '' : row[x]).trim();
        if(!headed[x] && v && !/^\d+(\.\d+)?$/.test(v) && v.length <= 60) extra.push(v);
      }
      var any = false;
      cols.people.forEach(function(p){
        var cell = String(row[p.col] || '').trim();
        if(!cell) return;
        splitPeople(cell).forEach(function(raw){
        if(!looksLikeName(raw)) return;
        any = true;
        var name = raw, hint = clinic, title = p.title, rowArea = area;
        if(!clinic || HYG_TOKEN.test(raw)){
          var sp = splitPersonHint(raw, clinics);
          name = sp.name; if(!clinic) hint = sp.hint; if(sp.title) title = sp.title; if(!rowArea && sp.area) rowArea = sp.area;
        }
        if(!name) return;
        var notes = [];
        if(cols.notes >= 0 && String(row[cols.notes] || '').trim()) notes.push(String(row[cols.notes]).trim());
        extra.forEach(function(e){ if(notes.indexOf(e) < 0) notes.push(e); });
        var t = cols.title >= 0 ? matchSpecialty(row[cols.title], specialties) : '';
        contacts.push({
          name: tidyPersonName(name),
          clinic: hint,
          area: rowArea,
          phone: p.phone >= 0 ? cleanPhone(row[p.phone]) : '',
          title: t || (title && (specialties || []).indexOf(title) >= 0 ? title : ''),
          titleRaw: cols.title >= 0 ? String(row[cols.title] || '').trim() : '',
          birthday: cols.birthday >= 0 ? parseDateLoose(row[cols.birthday]) : '',
          notes: notes.join(' · '),
        });
        });
      });
      if(!any) skipped++;
    }
    return { contacts: contacts, skipped: skipped, error: contacts.length ? null : 'NO_ROWS' };
  }
  function phoneKey(phone){ var d = String(phone || '').replace(/\D/g, ''); return d.length >= 8 ? d.slice(-8) : ''; }
  function samePerson(a, b){
    var xa = normPerson(a).split(' ').filter(function(t){ return t.length >= 3; });
    var ya = normPerson(b).split(' ').filter(function(t){ return t.length >= 3; });
    if(!xa.length || !ya.length) return false;
    return xa.some(function(x){ return ya.some(function(y){
      var a = x.length <= y.length ? x : y, b = x.length <= y.length ? y : x;   // a is the shorter
      return x === y || (a.length >= 4 && b.indexOf(a) >= 0) || (a.length >= 3 && b.length >= 6 && b.indexOf(a) === 0)
        || (a.length >= 4 && levenshtein(x, y) <= 1) || (a.length >= 6 && levenshtein(x, y) <= 2);
    }); });
  }
  // Two people at the same clinic who merely share a family name ("Ahmed
  // Al-Sabah" / "Noura Al-Sabah") are two people: without a shared phone the
  // GIVEN name has to match as well (typo-tolerant, abbreviation-tolerant).
  function sameFirstName(a, b){
    var x = normPerson(a).split(' ').filter(function(t){ return t.length >= 3; })[0];
    var y = normPerson(b).split(' ').filter(function(t){ return t.length >= 3; })[0];
    if(!x || !y) return false;
    var sh = x.length <= y.length ? x : y, lo = x.length <= y.length ? y : x;
    return x === y || (sh.length >= 4 && lo.indexOf(sh) === 0) || (sh.length >= 4 && levenshtein(x, y) <= 1) || (sh.length >= 6 && levenshtein(x, y) <= 2);
  }
  function areaKey(a){ return String(a || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  // One record per person across every sheet: same phone + similar name, or
  // same first name at the same clinic when one side has no phone.
  // resolve(hint, area) → a stable key for the clinic (the matched app clinic id when known).
  function dedupeContacts(list, resolve){
    var key = function(c){ if(!c.clinic) return ''; return (resolve && resolve(c.clinic, c.area)) || ('h:' + normClinicName(normClinicHint(c.clinic))); };
    var out = [];
    list.forEach(function(c){
      var pk = phoneKey(c.phone), ck = key(c), hit = null;
      for(var i = 0; i < out.length && !hit; i++){
        var e = out[i], ek = phoneKey(e.phone);
        if(pk && ek && pk === ek && samePerson(e.name, c.name)) hit = e;
        else if(ck && key(e) === ck && samePerson(e.name, c.name) && sameFirstName(e.name, c.name) && (!pk || !ek || pk === ek)) hit = e;
      }
      if(!hit){ out.push(Object.assign({}, c)); return; }
      ['clinic', 'phone', 'title', 'birthday', 'area'].forEach(function(f){ if(!hit[f] && c[f]) hit[f] = c[f]; });
      if(c.notes) c.notes.split(' · ').forEach(function(n){ if(n && (hit.notes || '').indexOf(n) < 0) hit.notes = hit.notes ? hit.notes + ' · ' + n : n; });
      if(c.area && hit.area && areaKey(hit.area) !== areaKey(c.area) && areaKey(hit.notes || '').indexOf(areaKey(c.area)) < 0) hit.notes = (hit.notes ? hit.notes + ' · ' : '') + 'Also ' + c.area;
    });
    return out;
  }
  // ---- Day plans: three-way merge (this device's copy, the cloud copy, and
  // the copy this device last loaded or saved). A date|rep list this device
  // changed since then wins; every other list takes the cloud's version, so
  // a clinic removed from a plan on another device stays removed instead of
  // being resurrected by the next save from here. Without a base (first save
  // after an offline boot) it degrades to the old union: local lists win,
  // cloud fills in what is missing. `tombs` = Set of 'date|rep' keys whose
  // list this device deleted.
  // v123 review: a date|rep list changed on BOTH sides merges entry by entry
  // (planEntries3) — the list this device changed used to win whole, so a
  // clinic another phone added to the same day was lost.
  function mergeDayPlans3(local, cloud, base, tombs){
    var out = Object.create(null), recovered = 0;
    var tomb = tombs || { has: function(){ return false; } };
    var keysOf = function(o){ var ks = []; Object.keys(o || {}).forEach(function(d){ Object.keys(o[d] || {}).forEach(function(r){ ks.push(d + '|' + r); }); }); return ks; };
    var get = function(o, k){ var i = k.indexOf('|'), d = k.slice(0, i), r = k.slice(i + 1); return o && o[d] ? o[d][r] : undefined; };
    var same = function(a, b){ return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); };
    var all = {};
    keysOf(local).concat(keysOf(cloud), keysOf(base)).forEach(function(k){ all[k] = 1; });
    Object.keys(all).forEach(function(k){
      var L = get(local, k), C = get(cloud, k), B = base ? get(base, k) : undefined;
      var pick;
      if(!base){
        pick = (L && L.length) ? L : (tomb.has(k) ? undefined : C);
      } else {
        var localChanged = !same(L, B);
        if(!localChanged) pick = tomb.has(k) ? undefined : C;
        else if(Array.isArray(L) && Array.isArray(C) && !same(C, B)){ pick = planEntries3(L, C, Array.isArray(B) ? B : []); if(!same(pick, L)) recovered++; }
        else pick = L;
        if(!localChanged && JSON.stringify(pick === undefined ? null : pick) !== JSON.stringify(L === undefined ? null : L)) recovered++;
      }
      if(!pick || !pick.length) return;
      var i = k.indexOf('|'), d = k.slice(0, i), r = k.slice(i + 1);
      (out[d] = out[d] || Object.create(null))[r] = pick;
    });
    return { merged: out, recovered: recovered };
  }
  // One day's plan changed on two devices, entry by entry against the base
  // (entries are {id, note, at} or, older, a bare clinic id): an entry added on
  // either side stays, one removed on either side goes, an entry changed on the
  // other side only (its note) takes that change; this device's order first,
  // then what the other side added, in its order.
  function planEntries3(L, C, B){
    var key = function(e){ return e && typeof e === 'object' ? e.id : e; };
    var same = function(a, b){ return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); };
    var bm = {}, cm = {}, lm = {}, out = [], have = {};
    B.forEach(function(e){ var id = key(e); if(id != null && !(id in bm)) bm[id] = e; });
    C.forEach(function(e){ var id = key(e); if(id != null && !(id in cm)) cm[id] = e; });
    L.forEach(function(e){ var id = key(e); if(id != null && !(id in lm)) lm[id] = e; });
    L.forEach(function(e){
      var id = key(e);
      if(id == null || have[id]) return;
      if((id in bm) && !(id in cm)) return;              // removed on the other device
      var v = e;
      if((id in bm) && (id in cm) && same(e, bm[id]) && !same(cm[id], bm[id])) v = cm[id]; // changed there only
      out.push(v); have[id] = 1;
    });
    C.forEach(function(e){
      var id = key(e);
      if(id == null || have[id] || (id in bm)) return;   // already here, or removed on this device
      out.push(e); have[id] = 1;                          // added on the other device
    });
    return out;
  }
  // Recycle bin: union by id per kind (newest deletion wins) — a bin this
  // device never managed to load must not be replaced by its own defaults.
  function mergeRecycleBin(cloud, local){
    var out = {};
    ['clinics', 'products', 'visits'].forEach(function(k){
      var byId = {}, order = [];
      [(cloud || {})[k] || [], (local || {})[k] || []].forEach(function(list){
        list.forEach(function(x){
          if(!x || x.id == null) return;
          if(!byId[x.id]){ byId[x.id] = x; order.push(x.id); }
          else if((x._deletedAt || 0) > (byId[x.id]._deletedAt || 0)) byId[x.id] = x;
        });
      });
      out[k] = order.map(function(id){ return byId[id]; });
    });
    return out;
  }
  // Recycle bin, three ways (v123): against the bin as the cloud last showed
  // it to this phone (base), an entry added here or added on another phone is
  // kept, and one removed here or on another phone (restored, purged) stays
  // removed — every phone writes the whole bin on every delete, and the later
  // writer used to drop the other's entry (its undo gone for good). An entry
  // is its id + deletion time; one id deleted twice keeps the newest. No base
  // (the bin was never read here) → the union above.
  function mergeRecycleBin3(local, cloud, base){
    if(!base || typeof base !== 'object') return mergeRecycleBin(cloud, local);
    var out = {};
    var ek = function(x){ return x.id + '@' + (x._deletedAt || 0); };
    ['clinics', 'products', 'visits'].forEach(function(k){
      var has = function(o){ var s = Object.create(null); ((o || {})[k] || []).forEach(function(x){ if(x && x.id != null) s[ek(x)] = 1; }); return s; };
      var inB = has(base), inL = has(local), inC = has(cloud);
      var list = [], at = Object.create(null);
      var put = function(x){
        var i = at[x.id];
        if(i == null){ at[x.id] = list.length; list.push(x); }
        else if((x._deletedAt || 0) > (list[i]._deletedAt || 0)) list[i] = x;
      };
      ((local || {})[k] || []).forEach(function(x){ if(x && x.id != null && !(inB[ek(x)] && !inC[ek(x)])) put(x); });   // removed on another phone: stays removed
      ((cloud || {})[k] || []).forEach(function(x){ if(x && x.id != null && !(inB[ek(x)] && !inL[ek(x)])) put(x); });   // removed here: stays removed
      out[k] = list;
    });
    return out;
  }
  // A document of independent entries keyed by name (the ERP notes, v123),
  // three ways: an entry this phone changed or removed since the base wins;
  // every other takes the cloud's. No base → this phone's entries win and the
  // cloud's fill in. Keys are data (ERP document numbers, product names):
  // set as own properties, never through the prototype.
  function mergeKeyed3(local, cloud, base){
    var L = local || {}, C = cloud || {}, B = (base && typeof base === 'object') ? base : null;
    var own = function(o, k){ return Object.prototype.hasOwnProperty.call(o, k); };
    var out = {}, seen = Object.create(null), keys = [];
    [L, C, B || {}].forEach(function(o){ Object.keys(o).forEach(function(k){ if(!seen[k]){ seen[k] = 1; keys.push(k); } }); });
    keys.forEach(function(k){
      var v = B ? (sameValue(own(L, k) ? L[k] : undefined, own(B, k) ? B[k] : undefined) ? (own(C, k) ? C[k] : undefined) : (own(L, k) ? L[k] : undefined))
                : (own(L, k) ? L[k] : (own(C, k) ? C[k] : undefined));
      if(v !== undefined) Object.defineProperty(out, k, { value: v, enumerable: true, writable: true, configurable: true });
    });
    return out;
  }
  // A short, stable fingerprint of a record's stored form (53-bit cyrb53, as
  // text). While visits wait in the queue a phone keeps only id → fingerprint
  // of what the cloud last confirmed (a full copy would double what the visits
  // take on the phone): a record whose fingerprint is unchanged was not edited
  // here, so the cloud's copy of it is taken (v123).
  function recordHash(x){
    var s = JSON.stringify(x === undefined ? null : x), h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for(var i = 0; i < s.length; i++){ var ch = s.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  // "Restore from this phone's copy" (v123): what a clinic list this phone
  // kept would change, clinic by clinic — the restore applies only the rows
  // someone ticks (it used to put the old copy back whole: owners, handovers
  // and notes changed since were undone, and clinics deleted since came back).
  // → { missing: [{id, clinic, deleted: 'bin'|'log'|null}], changed: [{id,
  // name, fields: [{field, now, copy}], doctors: [doctor on the copy only]}] }.
  // The visit-derived dates are not compared (they follow the visits).
  // opts: binIds, tombIds (clinics deleted in the app), doctorTombs ('clinicId|doctorId').
  var COPY_SKIP = { id: 1, doctors: 1, lastVisit: 1, nextFollowUp: 1 };
  function deviceCopyDiff(live, copy, opts){
    opts = opts || {};
    var bin = Object.create(null), tomb = Object.create(null), dt = Object.create(null);
    (opts.binIds || []).forEach(function(id){ bin[id] = 1; });
    (opts.tombIds || []).forEach(function(id){ tomb[id] = 1; });
    (opts.doctorTombs || []).forEach(function(k){ dt[k] = 1; });
    var now = Object.create(null);
    (live || []).forEach(function(c){ if(c && c.id != null) now[c.id] = c; });
    var missing = [], changed = [], seen = Object.create(null);
    (copy || []).forEach(function(c){
      if(!c || c.id == null || seen[c.id]) return;
      seen[c.id] = 1;
      var cur = now[c.id];
      if(!cur){ missing.push({ id: c.id, clinic: c, deleted: bin[c.id] ? 'bin' : (tomb[c.id] ? 'log' : null) }); return; }
      var fields = [], ks = Object.create(null);
      Object.keys(c).concat(Object.keys(cur)).forEach(function(k){ ks[k] = 1; });
      Object.keys(ks).forEach(function(k){
        if(COPY_SKIP[k]) return;
        var a = cur[k], b = c[k];
        var empty = function(v){ return v == null || v === '' || v === false; };
        if(empty(a) && empty(b)) return;   // '', null, false and a missing field read the same on screen
        if(!sameValue(a, b)) fields.push({ field: k, now: a === undefined ? null : a, copy: b === undefined ? null : b });
      });
      var have = Object.create(null);
      (cur.doctors || []).forEach(function(d){ if(d && d.id != null) have[d.id] = 1; });
      var docs = (c.doctors || []).filter(function(d){ return d && d.id != null && d.name && !have[d.id] && !dt[c.id + '|' + d.id]; });
      if(fields.length || docs.length) changed.push({ id: c.id, name: cur.name || c.name || c.id, fields: fields, doctors: docs });
    });
    return { missing: missing, changed: changed };
  }
  // ---- Month achievement, computed from plain data ----
  // The SAME code serves the Today card, the reports and the daily e-mail, so
  // every figure the team sees is one figure. `data` = { today, targets,
  // erpSales (index with packed rows), clinics, erpMap, visits, tasks,
  // events, dayPlans }.
  function unpackErpRows(packed){ return (packed || []).map(function(a){ return { date: a[0], doc: a[1], type: a[2] ? 'return' : 'invoice', product: a[3], qty: a[4], gross: a[5], net: a[6], sret: a[7], salesman: a[8], brand: a[9], customer: a[10], cls: a[11], dsret: a[12] || 0, ref: a[13] || null }; }); }
  function erpPeriodsOf(es){ return (es && Array.isArray(es.periods)) ? es.periods.filter(function(p){ return p && !p.rowsMissing; }) : []; }
  function erpViewRowsOf(es, p, ctx){
    var policy = (es && es.returnPolicy) === 'erp' ? 'erp' : 'origin';
    return applyReturnPolicy(unpackErpRows(p.rows), policy, ctx);
  }
  // The returns context of the files that loaded, once per set of files (v126 speed: every month figure rebuilt it from
  // every line — 100–350 ms each on a slower phone with a heavy year). A file's rows are never edited in place, only
  // replaced (a new array: an upload, a purge, rows read again), so the same rows arrays at the same lengths are the
  // same lines; anything else builds it again. Read only (returnOrigin).
  var _erpCtxs = new WeakMap();
  function erpCtxOf(es){
    var ps = erpPeriodsOf(es), e = es && typeof es === 'object' ? _erpCtxs.get(es) : null;
    if(e && e.rows.length === ps.length && ps.every(function(p, i){ return p.rows === e.rows[i] && (p.rows || []).length === e.lens[i]; })) return e.ctx;
    var all = []; ps.forEach(function(p){ unpackErpRows(p.rows).forEach(function(r){ all.push(r); }); });
    var ctx = returnContext(all);
    if(es && typeof es === 'object') _erpCtxs.set(es, { rows: ps.map(function(p){ return p.rows; }), lens: ps.map(function(p){ return (p.rows || []).length; }), ctx: ctx });
    return ctx;
  }
  // Net ERP sales in a range per rep (null when no file covers the range).
  function erpRevenueRange(data, from, to, repFilter){
    var es = data.erpSales, ps = erpPeriodsOf(es).filter(function(p){ return (!from || p.to >= from) && (!to || p.from <= to); });
    if(!ps.length) return null;
    var ctx = erpCtxOf(es), sum = 0, match = erpMatcher(data.clinics || [], data.erpMap || {});
    ps.forEach(function(p){ erpViewRowsOf(es, p, ctx).forEach(function(r){
      if(!inRange(r.date, from, to)) return;
      var rep = erpRowRep(r, data.clinics || [], data.erpMap || {}, p.repMap || {}, match);
      if(!rep) return;
      if(repFilter !== 'all' && rep !== repFilter) return;
      sum += r.net; // DSR basis: every line of the rep's salesman, channels included
    }); });
    return Math.round(sum * 1000) / 1000;
  }
  function addDaysStr(d, n){ var x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return localDateStr(x); }
  // Month-to-date ERP sales per rep. `asOf` = the rep's latest invoice;
  // `covered` = the last day the uploaded files cover (a file covers every
  // salesman up to its last invoice date, even on a day this rep sold
  // nothing); `complete` = those files reach back to the start of the month
  // without a gap, so the ERP figure can stand on its own for the month.
  var ERP_GAP_DAYS = 3; // a weekend plus a holiday with no invoices is not a gap
  // The lines a month figure is made of, each with the person it counts for:
  // ONE pass, shared by erpMtd (the figure) and monthCustomerSales (the
  // Clinics screen's breakdown of it), so the two can never drift apart. The
  // saved files that overlap [from, to] and whose rows loaded, the returns
  // policy applied, lines dated from..to, each credited by erpRowRep's rule.
  // fn(r, p, who, m): who = null when the line counts for nobody in the team;
  // m = the line's customer match (matchCustomer).
  function erpMonthLines(data, from, to, fn){
    var es = data.erpSales, clinics = data.clinics || [], ctx = null, sh = erpShareOf(data);
    var match = sh ? sh.match : erpMatcher(clinics, data.erpMap || {}), byId = sh && sh.byId ? sh.byId() : match.byId ? match.byId() : null;
    erpPeriodsOf(es).filter(function(p){ return p.to >= from && p.from <= to; }).forEach(function(p){
      if(!sh) ctx = ctx || erpCtxOf(es);
      (sh ? sh.rows(p) : erpViewRowsOf(es, p, ctx)).forEach(function(r){
        if(r.date < from || r.date > to) return;
        var m = match((r.customer || '').trim());
        fn(r, p, erpRepOfMatch(m, r, clinics, p.repMap || {}, byId), m);
      });
    });
  }
  // A caller that reads these lines many times in one go (the management
  // dashboard: every month of the year, the months before, each customer)
  // hands its passes what does not change between them: each customer name's
  // match, the returns context, and every file's rows with the returns policy
  // applied — data.erpShare = erpShare(data). It serves only the very
  // erpSales, clinics and erpMap it was made from (erpShareOf); without one
  // every pass builds its own, as before. Nothing is kept between calls.
  function erpShare(data){
    var es = data.erpSales, ctx = null, views = new Map(), clinics = data.clinics || [], erpMap = data.erpMap || {}, prep = null, memo = Object.create(null), ids = null;
    return { es: es, clinics: data.clinics, erpMap: data.erpMap,
      match: function(name){ return memo[name] || (memo[name] = matchCustomer(name, clinics, erpMap, prep || (prep = erpPrepClinics(clinics)))); },
      rows: function(p){ var v = views.get(p); if(!v){ ctx = ctx || erpCtxOf(es); v = erpViewRowsOf(es, p, ctx); views.set(p, v); } return v; },
      byId: function(){ return ids || (ids = erpClinicIndex(clinics)); } };
  }
  function erpShareOf(data){
    var sh = data.erpShare;
    return sh && sh.es === data.erpSales && sh.clinics === data.clinics && sh.erpMap === data.erpMap ? sh : null;
  }
  // ---- The pass kept per data state (v126 speed, part 4) ----
  // erpShare's pass (each customer matched once, each file's lines with the returns policy applied) and what is worked
  // out from it alone — the clinics by id, every line of the files, the lines of each clinic, the attributed lines,
  // erpAccounts as of a day — kept from one tap to the next while the state they are of is the same: exactly what they
  // read, as text (erpStateKey) — the sales files (each file's id, dates, whether its rows loaded, its salesman map, and
  // its rows: the array, by a number given to it here, and its length — a file's rows are only ever replaced, never
  // edited in place), the returns policy, the clinics' id, name, owner, handover, sharing and class in list order, and
  // the account links. A rename, a handover, a new link, a new or purged file or another policy is another state, worked
  // out again; nothing is kept by time. One state at a time. The lists asked with are the ones it serves (erpShareOf);
  // the same state under other lists (a read that brought back the same texts) keeps what was worked out.
  var _rowsNo = typeof WeakMap === 'function' ? new WeakMap() : null, _rowsNoN = 0, _erpKept = null;
  function rowsNo(a){
    if(!a || typeof a !== 'object') return 0;
    var n = _rowsNo.get(a); if(!n){ n = ++_rowsNoN; _rowsNo.set(a, n); } return n;
  }
  function erpStateKey(data){
    if(!_rowsNo) return null; // (nothing kept)
    var es = data && data.erpSales, ps = es && Array.isArray(es.periods) ? es.periods : [], cl = (data && data.clinics) || [];
    return JSON.stringify([es && es.returnPolicy === 'erp' ? 1 : 0,
      ps.map(function(p){ return p ? [p.id, p.from, p.to, p.rowsMissing ? 1 : 0, rowsNo(p.rows), Array.isArray(p.rows) ? p.rows.length : -1, p.repMap || null] : null; }),
      cl.map(function(c){ return c ? [c.id, c.name, c.rep, c.prevRep, c.repSince, c.shared, c.sharedSince, c.cls] : null; }),
      (data && data.erpMap) || null]);
  }
  function erpShareKept(data){
    var key = erpStateKey(data);
    if(key == null) return erpShare(data);
    var k = _erpKept;
    if(!k || k.key !== key) k = _erpKept = { key: key, base: erpShare(data), sh: null, lines: null, byClinic: null, att: null, acc: Object.create(null) };
    if(k.sh && k.sh.es === data.erpSales && k.sh.clinics === data.clinics && k.sh.erpMap === data.erpMap) return k.sh;
    var b = k.base, clinics = data.clinics, ids = null;
    var match = function(name){ return b.match(name); };
    match.clinics = clinics; match.byId = function(){ return ids || (ids = erpClinicIndex(clinics)); };
    var sh = k.sh = { es: data.erpSales, clinics: data.clinics, erpMap: data.erpMap, kept: true, match: match, rows: b.rows, byId: match.byId };
    // every line of the files, in their order
    sh.lines = function(){
      if(!k.lines){ var all = []; erpPeriodsOf(b.es).forEach(function(p){ b.rows(p).forEach(function(r){ all.push(r); }); }); k.lines = all; }
      return k.lines;
    };
    // the lines of each clinic its customer matches (clinic id → lines, in the files' order)
    sh.byClinic = function(){
      if(!k.byClinic){ var by = Object.create(null); sh.lines().forEach(function(r){ var m = b.match((r.customer || '').trim()); if(m.clinicId) (by[m.clinicId] || (by[m.clinicId] = [])).push(r); }); k.byClinic = by; }
      return k.byClinic;
    };
    sh.attributed = function(){ return k.att || (k.att = erpAttributedRows({ erpSales: sh.es, clinics: sh.clinics, erpMap: sh.erpMap, erpShare: sh }, true)); };
    sh.accounts = function(today){ var t = String(today || ''); return k.acc[t] || (k.acc[t] = erpAccounts({ today: t, erpSales: sh.es, clinics: sh.clinics, erpMap: sh.erpMap, erpShare: sh }, true)); };
    return sh;
  }
  function erpMtd(data){
    var today = data.today, mStart = today.slice(0, 7) + '-01';
    var sums = {}, asOf = {}, spans = Object.create(null), curP = null, seen = {};
    // the days each file covers count for the people it holds lines of
    var flush = function(){
      if(curP) Object.keys(seen).forEach(function(rep){
        (spans[rep] = spans[rep] || []).push({ from: curP.from < mStart ? mStart : curP.from, to: curP.to > today ? today : curP.to });
      });
      seen = {};
    };
    erpMonthLines(data, mStart, today, function(r, p, rep){
      if(p !== curP){ flush(); curP = p; }
      if(!rep) return;
      sums[rep] = (sums[rep] || 0) + r.net;
      if(!asOf[rep] || r.date > asOf[rep]) asOf[rep] = r.date;
      seen[rep] = 1;
    });
    flush();
    var map = {};
    Object.keys(sums).forEach(function(rep){
      var sp = (spans[rep] || []).sort(function(a, b){ return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
      var complete = !!sp.length && sp[0].from <= addDaysStr(mStart, ERP_GAP_DAYS), end = sp.length ? sp[0].to : null;
      for(var i = 1; complete && i < sp.length; i++){
        if(sp[i].from > addDaysStr(end, ERP_GAP_DAYS + 1)) break; // a hole: coverage ends before it
        if(sp[i].to > end) end = sp[i].to;
      }
      map[rep] = { amount: Math.round(sums[rep] * 1000) / 1000, asOf: asOf[rep], covered: end || asOf[rep], complete: complete };
    });
    return map;
  }
  // Parts of a total, in KD to the fils (3 decimals), that add up to the total
  // as shown: each part is rounded to the fils, and the fils the rounding left
  // over or took too many go one by one to the largest parts, so a part of 0
  // stays 0. (The name is from the two-decimal days; harnesses use it.)
  function centsSplit(parts, total){
    var fils = parts.map(function(x){ return Math.round((Number(x) || 0) * 1000); });
    var left = Math.round((Number(total) || 0) * 1000) - fils.reduce(function(s, f){ return s + f; }, 0);
    var order = fils.map(function(x, i){ return i; }).sort(function(a, b){ return Math.abs(fils[b]) - Math.abs(fils[a]) || a - b; });
    var step = left > 0 ? 1 : -1;
    for(var k = 0; left !== 0 && k < order.length; k++){ if(fils[order[k]] !== 0){ fils[order[k]] += step; left -= step; } }
    if(left !== 0 && order.length) fils[order[0]] += left; // only a total that is not these parts' own sum gets here: the largest part takes it
    return fils.map(function(f){ return f / 1000; });
  }
  function erpMonthEnd(m){ var ds = getMonthDates(m + '-01'); return ds[ds.length - 1]; }
  // ---- Who bought in a month, on the month figure's own lines (v115) ----
  // The Clinics screen's ERP card lists the month's customers from the lines
  // erpMtd reads (erpMonthLines), so the card adds up to the month figure:
  // per person, clinics (linked to a clinic or not) + online / channels +
  // ignored accounts = monthAchievement, to the fils. Ignored accounts stay
  // out of the list (their invoices count in the month for the salesman who
  // issued them); lines that count for nobody in the team are in neither.
  // opts = { rep: a name | 'all' (default), month: 'YYYY-MM' (default: the
  //   month of data.today, to today; another month runs to its last day),
  //   fallback: true → when no saved file overlaps this month yet, the last
  //   month that has one, isExchange(r): true for a return line marked as an
  //   exchange (left out of the returned value), reps: [names] → with no
  //   `rep`, only the lines of these people (the management dashboard's team),
  //   brand: one brand (normBrand) → only that brand's lines, each(key, r,
  //   who, m): called for every line counted — key = its account's key in
  //   `accounts`, null for an ignored account (the dashboard's own sums and
  //   its drill-down read the lines through it) }.
  // Returns { month, from, to, current, fallback, files, missing, covered,
  //   last, accounts: [{ key, name, clinicId, channel, family, reps, net, ret,
  //   invoices, last }] (largest first), people: [{ rep, total, clinics,
  //   channels, ignored }] (largest first), totals: { total, clinics,
  //   channels, ignored }, mtd: erpMtd as of `to` }. `files` = files read,
  //   `missing` = files of the window whose rows did not load on this device
  //   (in no figure); `covered` = one person's "ERP to" date as the Today card
  //   gives it (monthAchievement), or the last day the files cover for 'all'.
  function monthCustomerSales(data, opts){
    data = data || {}; opts = opts || {};
    var es = data.erpSales, clinics = data.clinics || [], today = String(data.today || '');
    var cur = today.slice(0, 7), month = /^\d{4}-\d{2}$/.test(opts.month || '') ? opts.month : cur, fallback = false;
    var all = (es && Array.isArray(es.periods) ? es.periods : []).filter(function(p){ return p && p.from && p.to; });
    var over = function(p, a, b){ return p.to >= a && p.from <= b; };
    if(opts.fallback && month === cur && !all.some(function(p){ return over(p, cur + '-01', today); })){
      var latest = null;   // a file that did not load still says which month the files reach
      all.forEach(function(p){ if(p.from > today) return; var t = p.to > today ? today : p.to; if(!latest || t > latest) latest = t; });
      if(latest){ month = latest.slice(0, 7); fallback = true; }
    }
    var from = month + '-01', to = month === cur ? today : erpMonthEnd(month);
    var rep = opts.rep && opts.rep !== 'all' ? opts.rep : null;
    var only = !rep && Array.isArray(opts.reps) ? opts.reps : null;
    var brand = opts.brand && opts.brand !== 'all' ? normBrand(opts.brand) : null;
    var isEx = typeof opts.isExchange === 'function' ? opts.isExchange : function(){ return false; };
    var each = typeof opts.each === 'function' ? opts.each : null;
    var fams = clinicFamilies(clinics), acc = Object.create(null), keys = [], ppl = Object.create(null), names = [], last = null;
    erpMonthLines(data, from, to, function(r, p, who, m){
      if(!who || (rep && who !== rep) || (only && only.indexOf(who) < 0)) return;
      if(brand && normBrand(r.brand) !== brand) return;
      var kind = m.ignored ? 'ignored' : m.channel ? 'channels' : 'clinics';
      var pp = ppl[who];
      if(!pp){ pp = ppl[who] = { total: 0, clinics: 0, channels: 0, ignored: 0 }; names.push(who); }
      pp.total += r.net; pp[kind] += r.net;          // the same lines, in the same order, as erpMtd's sum
      if(m.ignored){ if(each) each(null, r, who, m); return; }
      // branch deliveries of one clinic family are ONE line, counted once; a
      // hand link (erpMap) stays its own line — the supervisor's un-merge tool
      var name = (r.customer || '').trim(), key = name || ERP_NO_NAME, label = key;
      var fam = (m.clinicId && m.method !== 'map') ? (m.family || fams.byClinic[m.clinicId]) : null;
      if(fam && fams.fams[fam]){ key = '@fam:' + fam; label = fams.fams[fam].label + ' (' + fams.fams[fam].count + ')'; } else fam = null;
      if(each) each(key, r, who, m);
      var a = acc[key];
      if(!a){ a = acc[key] = { key: key, name: label, clinicId: m.clinicId || null, channel: !!m.channel, family: fam, net: 0, ret: 0, docs: Object.create(null), last: '', people: Object.create(null), order: [] }; keys.push(key); }
      a.net += r.net; if(!isEx(r)) a.ret += returnValue(r); a.docs[r.doc] = 1;
      if(!erpOwn(a.people, who)){ a.people[who] = 0; a.order.push(who); }
      a.people[who] += r.net;
      if(r.date > a.last) a.last = r.date;
      if(!last || r.date > last) last = r.date;
    });
    var c2 = function(x){ return Math.round(x * 1000) / 1000; };
    var accounts = keys.map(function(k){ var a = acc[k];
      return { key: a.key, name: a.name, clinicId: a.clinicId, channel: a.channel, family: a.family,
        reps: a.order.slice().sort(function(x, y){ return a.people[y] - a.people[x] || erpCmp(x, y); }),
        net: c2(a.net), ret: c2(a.ret), invoices: Object.keys(a.docs).length, last: a.last }; })
      .sort(function(x, y){ return y.net - x.net || erpCmp(x.name, y.name); });
    var people = names.map(function(n){ var pp = ppl[n], total = c2(pp.total);   // erpMtd's own rounding
      var sp = centsSplit([pp.clinics, pp.channels, pp.ignored], total);
      return { rep: n, total: total, clinics: sp[0], channels: sp[1], ignored: sp[2] }; })
      .sort(function(x, y){ return y.total - x.total || erpCmp(x.rep, y.rep); });
    var cents = function(f){ return Math.round(people.reduce(function(s, x){ return s + Math.round(x[f] * 1000); }, 0)) / 1000; };
    var files = 0, missing = 0;
    all.forEach(function(p){ if(over(p, from, to)){ if(p.rowsMissing) missing++; else files++; } });
    // the window's month figures, once: the screen compares with them, and one
    // person's card is dated as the Today card dates her figure ("ERP to")
    var dTo = Object.assign({}, data, { today: to }), mtd = erpMtd(dTo);
    return { month: month, from: from, to: to, current: month === cur, fallback: fallback, files: files, missing: missing,
      covered: rep ? monthAchievement(rep, dTo, mtd).asOf : erpMonthCovered(dTo), last: last, accounts: accounts, people: people,
      totals: { total: cents('total'), clinics: cents('clinics'), channels: cents('channels'), ignored: cents('ignored') }, mtd: mtd };
  }
  // ---- Clinics a daily backup holds and the live list does not (v116) ----
  // current: the live clinic list as stored (placeholders included); snaps:
  // [{ date: 'YYYY-MM-DD', clinics: [...] }] in any order; opts = { binIds,
  // tombIds (deleted in the app: recycle bin / delete log), staff (names) }.
  // Returns { missing: [{ id, clinic (the newest backup copy), lastSeen,
  // deleted: 'bin' | 'log' | null }] (owner, then name), people: [{ rep, now,
  // most, mostDate }] (open clinics per owner now, and the most any backup had),
  // offTeam: owners of live or missing clinics who are not on the team list }.
  // The name the app itself wrote down for a clinic: the follow-up task a visit
  // sets reads "Follow up: <the clinic's name>" and carries the clinic's id
  // (06-log-visit.js). For clinics that lost their name (the August restore's
  // "⚠️ Restored clinic — rename me"), the newest such task gives it back: the
  // id links them, nothing is matched by spelling. → { clinicId: name }
  var FOLLOW_UP_TASK = 'Follow up: ';
  function clinicNamesFromTasks(tasks, ids){
    var want = Object.create(null), best = Object.create(null), out = Object.create(null);
    (ids || []).forEach(function(id){ if(id != null) want[id] = 1; });
    (Array.isArray(tasks) ? tasks : []).forEach(function(t){
      if(!t || t.kind !== 'followup' || t.clinicId == null || !want[t.clinicId] || typeof t.text !== 'string') return;
      if(t.text.indexOf(FOLLOW_UP_TASK) !== 0) return;
      var name = t.text.slice(FOLLOW_UP_TASK.length).trim(), at = String(t.created || '');
      if(!name || /rename me/i.test(name)) return;
      if(!best[t.clinicId] || at > best[t.clinicId].at) best[t.clinicId] = { at: at, name: name };
    });
    Object.keys(best).forEach(function(id){ out[id] = best[id].name; });
    return out;
  }
  // What giving clinics back would change in the sales figures: every ERP line
  // that would count for ANOTHER person once `add` joins the list (a name
  // starting to match an account; the rule of every figure, erpRowRep). A line
  // that only changes clinic for the same person is not a move.
  function erpAddClinicMoves(data, add, cache){
    data = data || {};
    var out = [];
    if(!(add || []).length) return out;
    var c0 = data.clinics || [], c1 = c0.concat(add), map = data.erpMap || {};
    // `cache` (an empty object the caller keeps): the lines grouped by account
    // and the matches before, read once for several checks on the SAME list
    var k = cache || {};
    var famKey = function(c){
      var tok = normClinicName(c && c.name).split(' ')[0] || '';
      return c && c.rep && tok.length >= 4 ? tok + '|' + c.rep + '|' + familyTypeSig(c.name) : null;
    };
    var normOf = function(s){ var t = normClinicName(s); return { toks: t ? t.split(' ') : [], flat: t.replace(/ /g, '') }; };
    if(!k.byName){
      k.byName = Object.create(null); k.names = []; k.norm = Object.create(null); k.fams = Object.create(null);
      erpEachLine(data.erpSales, function(r, p, n){ (k.byName[n] || (k.names.push(n), k.norm[n] = normOf(n), k.byName[n] = [])).push([r, p.repMap || {}]); });
      c0.forEach(function(c){ var f = famKey(c); if(f) k.fams[f] = 1; });
      k.m0 = erpMatcher(c0, map);
    }
    // matchCustomer can only answer differently for a name an added clinic
    // could take part in: a shared word (the token pass), one name inside the
    // other (the spelling pass) — unless the clinic joins a branch family, which
    // can change other names' answers: then every name is checked
    var X = add.map(function(c){ return normOf(c && c.name); });
    var all = add.some(function(c){ var f = famKey(c); return !!f && !!k.fams[f]; });
    var touches = function(nn){
      return X.some(function(x){
        if(nn.toks.some(function(t){ return x.toks.indexOf(t) >= 0; })) return true;
        return nn.flat.length >= 4 && x.flat.length >= 4 && (x.flat.indexOf(nn.flat) >= 0 || nn.flat.indexOf(x.flat) >= 0);
      });
    };
    // an account linked by hand (erpMap) to a returning clinic's own id counts at
    // no clinic while that id is missing from the list, and at the clinic once it
    // is back — the raw match is the same both times, so it is always checked
    var addIds = Object.create(null);
    add.forEach(function(c){ if(c && c.id != null) addIds[c.id] = 1; });
    var linkedHere = function(n){ return Object.prototype.hasOwnProperty.call(map, n) && addIds[map[n]] === 1; };
    var m1 = erpMatcher(c1, map);
    k.names.forEach(function(n){
      var linked = linkedHere(n);
      if(!all && !linked && !touches(k.norm[n])) return;
      var a = k.m0(n), b = m1(n);
      if(!linked && (a && a.clinicId) === (b && b.clinicId) && (a && a.method) === (b && b.method)) return;
      k.byName[n].forEach(function(x){
        var r = x[0], ra = erpRepOfMatch(a, r, c0, x[1]), rb = erpRepOfMatch(b, r, c1, x[1]);
        if(ra !== rb) out.push({ customer: n, date: r.date || null, from: ra, to: rb, net: Number(r.net) || 0 });
      });
    });
    return out;
  }
  // People a clinic's visits met whose record is gone from its doctor list
  // (most lost in August–September, before visits kept the names of the people
  // met): one entry per doctor id, with the visits that name it, newest first.
  // A doctor deleted in the app (delete log key "clinicId|doctorId") is not
  // lost. One pass over the visits. → { clinicId: [{ id, name, visits }] }
  function lostDoctors(clinics, visits, deleted){
    var byId = Object.create(null), have = Object.create(null), found = Object.create(null), out = Object.create(null);
    (clinics || []).forEach(function(c){
      if(!c || c.id == null) return;
      byId[c.id] = c; have[c.id] = Object.create(null);
      (Array.isArray(c.doctors) ? c.doctors : []).forEach(function(d){ if(d && d.id != null) have[c.id][d.id] = 1; });
    });
    var gone = function(k){ return !!deleted && (typeof deleted.has === 'function' ? deleted.has(k) : !!deleted[k]); };
    (visits || []).forEach(function(v){
      if(!v || v.clinicId == null || !byId[v.clinicId]) return;
      // the people met, and anyone a prescription line on the visit names
      var rxIds = (Array.isArray(v.rx) ? v.rx : []).map(function(x){ return x && x.doctorId; }).filter(function(x){ return x != null && x !== ''; });
      var cid = v.clinicId, ids = (Array.isArray(v.doctorIds) ? v.doctorIds : []).concat(v.doctorId ? [v.doctorId] : [], rxIds), seen = Object.create(null);
      ids.forEach(function(id){
        if(id == null || id === '' || seen[id] || have[cid][id] || gone(cid + '|' + id)) return;
        seen[id] = 1;
        var F = found[cid] || (found[cid] = Object.create(null));
        var e = F[id] || (F[id] = { id: id, name: '', visits: [] });
        e.visits.push({ id: v.id, date: v.date || '', rep: v.rep || '', notes: String(v.notes || '').trim() });
        if(!e.name && v.doctorNames && v.doctorNames[id]) e.name = String(v.doctorNames[id]);
      });
    });
    var desc = function(a, b){ return a < b ? 1 : a > b ? -1 : 0; };
    Object.keys(found).forEach(function(cid){
      out[cid] = Object.keys(found[cid]).map(function(id){
        var e = found[cid][id]; e.visits.sort(function(a, b){ return desc(a.date, b.date); }); return e;
      }).sort(function(a, b){ return desc(a.visits[0].date, b.visits[0].date); });
    });
    return out;
  }
  function clinicsMissingFromBackups(current, snaps, opts){
    opts = opts || {};
    var live = Object.create(null), bin = Object.create(null), log = Object.create(null), team = Object.create(null);
    (current || []).forEach(function(c){ if(c && c.id != null) live[c.id] = c; });
    (opts.binIds || []).forEach(function(id){ bin[id] = 1; });
    (opts.tombIds || []).forEach(function(id){ log[id] = 1; });
    (opts.staff || []).forEach(function(n){ if(n) team[n] = 1; });
    var open = function(c){ return c && c.cls !== 'Closed'; };
    var list = (snaps || []).filter(function(s){ return s && /^\d{4}-\d{2}-\d{2}$/.test(s.date || '') && Array.isArray(s.clinics); })
      .slice().sort(function(a, b){ return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var best = Object.create(null), seen = Object.create(null), most = Object.create(null);
    list.forEach(function(s){
      var n = Object.create(null);
      s.clinics.forEach(function(c){
        if(!c || c.id == null) return;
        best[c.id] = c; seen[c.id] = s.date;               // oldest → newest: the newest copy wins
        if(open(c) && c.rep) n[c.rep] = (n[c.rep] || 0) + 1;
      });
      Object.keys(n).forEach(function(r){ if(!most[r] || n[r] >= most[r].n) most[r] = { n: n[r], date: s.date }; });
    });
    var missing = Object.keys(best).filter(function(id){ return !live[id]; }).map(function(id){
      return { id: id, clinic: best[id], lastSeen: seen[id], deleted: bin[id] ? 'bin' : log[id] ? 'log' : null };
    }).sort(function(a, b){ return erpCmp(a.clinic.rep, b.clinic.rep) || erpCmp(String(a.clinic.name || '').toLowerCase(), String(b.clinic.name || '').toLowerCase()); });
    var now = Object.create(null);
    (current || []).forEach(function(c){ if(open(c) && c.rep) now[c.rep] = (now[c.rep] || 0) + 1; });
    var reps = Object.keys(now).concat(Object.keys(most).filter(function(r){ return !(r in now); }));
    var people = reps.map(function(r){ return { rep: r, now: now[r] || 0, most: most[r] ? most[r].n : 0, mostDate: most[r] ? most[r].date : null }; })
      .sort(function(a, b){ return (b.most - b.now) - (a.most - a.now) || erpCmp(a.rep, b.rep); });
    var owners = Object.create(null);
    (current || []).forEach(function(c){ if(c && c.rep) owners[c.rep] = 1; });
    missing.forEach(function(m){ if(m.clinic.rep) owners[m.clinic.rep] = 1; });
    var offTeam = opts.staff ? Object.keys(owners).filter(function(r){ return !team[r]; }).sort() : [];
    return { missing: missing, people: people, offTeam: offTeam };
  }
  // Invoices a team member issued at ANOTHER rep's clinic this month (shared
  // accounts excluded — those count for the issuer). They count for the
  // clinic's owner; this list is what the app shows so nobody is surprised.
  // Returns [{clinicId, clinic, issuer, owner, invoices, net, from, to,
  //   details: [{doc, date, net, items: [{product, brand, qty, net}]}]}].
  function crossInvoices(data){
    var today = data.today, mStart = today.slice(0, 7) + '-01', es = data.erpSales, clinics = data.clinics || [];
    var byId = {}; clinics.forEach(function(c){ byId[c.id] = c; });
    // each customer name matched once (the caller's shared pass, data.erpShare, when it has one)
    var out = Object.create(null), ctx = null, sh = erpShareOf(data), match = sh ? sh.match : erpMatcher(clinics, data.erpMap || {});
    erpPeriodsOf(es).filter(function(p){ return p.to >= mStart && p.from <= today; }).forEach(function(p){
      if(!sh) ctx = ctx || erpCtxOf(es);
      (sh ? sh.rows(p) : erpViewRowsOf(es, p, ctx)).forEach(function(r){
        if(r.date < mStart || r.date > today) return;
        var issuer = (p.repMap || {})[r.salesman];
        if(!issuer) return;
        var m = match((r.customer || '').trim());
        var c = m.clinicId && byId[m.clinicId];
        if(!c || clinicSharedOn(c, r.date)) return;
        var owner = clinicRepOn(c, r.date);
        if(!owner || owner === issuer) return;
        var k = c.id + '|' + issuer + '|' + owner;
        var a = out[k] || (out[k] = { clinicId: c.id, clinic: c.name, issuer: issuer, owner: owner, docs: Object.create(null), net: 0, from: r.date, to: r.date });
        var d = a.docs[r.doc] || (a.docs[r.doc] = { doc: r.doc, date: r.date, net: 0, items: [] });
        d.net += r.net; d.items.push({ product: r.product, brand: r.brand, qty: r.qty, net: r.net });
        a.net += r.net;
        if(r.date < a.from) a.from = r.date;
        if(r.date > a.to) a.to = r.date;
      });
    });
    return Object.keys(out).map(function(k){ var a = out[k];
      var details = Object.keys(a.docs).map(function(n){ var d = a.docs[n]; return { doc: d.doc, date: d.date, net: Math.round(d.net * 1000) / 1000, items: d.items }; })
        .sort(function(x, y){ return x.date < y.date ? -1 : x.date > y.date ? 1 : (x.doc < y.doc ? -1 : 1); });
      return { clinicId: a.clinicId, clinic: a.clinic, issuer: a.issuer, owner: a.owner, invoices: details.length, net: Math.round(a.net * 1000) / 1000, from: a.from, to: a.to, details: details }; })
      .sort(function(x, y){ return y.net - x.net; });
  }
  // ---- ERP lines with the person each counts for (shared by the weekly deck
  // and the KPI scorecard): one pass over every stored file.
  // Each distinct customer name is matched once (erpMatcher): the same answer
  // as matching every line, without the wait on a year of files.
  // A pass kept per data state (erpShareKept) gives its own list — the same lines, worked out once for that state; it is
  // only read (fresh: worked out here all the same).
  // ---- An order and its invoice (the owner's rule of 22 Dec) ----
  // An order logged on a visit says what was discussed and that the visit turned into an order; the sale itself is the
  // invoice. For each order (a visit or a phone order at a clinic) this finds the invoices of the same clinic dated
  // from the order's day to ORDER_INVOICE_DAYS later that carry an ordered product, or failing that an ordered brand.
  // An invoice belongs to ONE order: the one that names its product, not invoiced yet, the latest first.
  //   invoiced  – at least one invoice found
  //   none      – the sales files cover every one of those days and there is no such invoice
  //   waiting   – the days are not over, or no sales file covers them yet
  // Nothing here is a sales figure: achieved sales stay monthAchievement's, from the files alone.
  // data: digestData() + products [{id, _key, name, brand}]; opts {from, to, rep, days}.
  var ORDER_INVOICE_DAYS = 30;
  // The lines of a visit's orders, whatever its age: orders[].items, or the older orderItems — a list, or {product: quantity}.
  function orderLinesOf(v){
    var one = function(x){ return Array.isArray(x) ? x.filter(Boolean) : x && typeof x === 'object' ? Object.keys(x).filter(function(k){ return Number(x[k]) > 0; }).map(function(k){ return { productId: k, qty: Number(x[k]) }; }) : []; };
    var os = Array.isArray(v && v.orders) ? [].concat.apply([], v.orders.map(function(o){ return one(o && o.items); })) : [];
    return os.length ? os : one(v && v.orderItems);
  }
  function orderInvoices(data, opts){
    opts = opts || {};
    var span = opts.days || ORDER_INVOICE_DAYS, today = data.today, prod = Object.create(null);
    (data.products || []).forEach(function(p){ if(p.id != null) prod[p.id] = p; if(p._key != null) prod[p._key] = p; });
    var orders = [], byClinic = Object.create(null);
    (data.visits || []).forEach(function(v){
      if(!v || !v.orderTaken || !v.date) return;
      var names = Object.create(null), brands = Object.create(null);
      orderLinesOf(v).forEach(function(it){
        var p = prod[it.productId], n = productNameKey(p ? p.name : it.name), b = normBrand(p ? p.brand : it.brand || '');
        if(n) names[n] = 1; if(b) brands[b] = 1; });
      var o = { id: v.id, visit: v, rep: v.rep, clinicId: v.clinicId || null, date: v.date, until: addDaysStr(v.date, span), total: Number(v.orderTotal) || 0, names: Object.keys(names), brands: brands, docs: [] };
      orders.push(o); if(o.clinicId) (byClinic[o.clinicId] || (byClinic[o.clinicId] = [])).push(o);
    });
    var inv = Object.create(null), list = [];
    if(orders.length) erpAttributedRows(data).forEach(function(x){
      var r = x.r; if(!x.clinicId || !byClinic[x.clinicId] || r.type === 'return' || !(r.net > 0)) return;
      var k = x.clinicId + '|' + r.doc, i = inv[k] || (list.push(inv[k] = { doc: r.doc, date: r.date, clinicId: x.clinicId, net: 0, names: Object.create(null), brands: Object.create(null) }), inv[k]);
      i.net += r.net; var n = productNameKey(r.product), b = normBrand(r.brand); if(n) i.names[n] = 1; if(b) i.brands[b] = 1;
    });
    list.sort(function(a, b){ return a.date < b.date ? -1 : a.date > b.date ? 1 : a.doc < b.doc ? -1 : 1; }).forEach(function(i){
      var best = null, bs = 0, has = Object.keys(i.names);
      byClinic[i.clinicId].forEach(function(o){
        if(i.date < o.date || i.date > o.until) return;
        var same = o.names.some(function(n){ return i.names[n] || (n.length > 5 && has.some(function(h){ return h.length > 5 && ((' ' + h + ' ').indexOf(' ' + n + ' ') >= 0 || (' ' + n + ' ').indexOf(' ' + h + ' ') >= 0); })); });
        var sc = same ? 4 : Object.keys(o.brands).some(function(b){ return i.brands[b]; }) ? 1 : 0;
        if(!sc) return;
        if(!o.docs.length) sc += 2;
        if(!best || sc > bs || (sc === bs && (o.date > best.date || (o.date === best.date && (o.visit.ts || 0) > (best.visit.ts || 0))))){ best = o; bs = sc; }
      });
      if(best) best.docs.push({ doc: i.doc, date: i.date, net: erpR3(i.net), by: bs >= 4 ? 'product' : 'brand' });
    });
    var spans = erpPeriodsOf(data.erpSales).map(function(p){ return { from: p.from, to: p.to > today ? today : p.to }; }).sort(function(a, b){ return a.from < b.from ? -1 : 1; });
    var covered = function(a, b){ var d = a; spans.forEach(function(s){ if(s.from <= d && s.to >= d) d = addDaysStr(s.to, 1); }); return d > b; };
    return orders.filter(function(o){ return (!opts.from || o.date >= opts.from) && (!opts.to || o.date <= opts.to) && (!opts.rep || opts.rep === 'all' || o.rep === opts.rep); }).map(function(o){
      var n = o.docs.length;
      return { id: o.id, rep: o.rep, clinicId: o.clinicId, date: o.date, total: o.total, docs: o.docs, net: erpR3(o.docs.reduce(function(a, d){ return a + d.net; }, 0)),
        status: n ? 'invoiced' : o.clinicId && covered(o.date, o.until) ? 'none' : 'waiting', days: n ? daysBetween(o.date, o.docs[0].date) : null, until: o.until }; });
  }
  // How far each person's visits went: field visits she led -> those that ordered -> those whose order was invoiced.
  // The first two are the conversion every screen shows; phone orders are not visits and stay out.
  function orderFunnel(data, opts){
    opts = opts || {};
    var links = Object.create(null); (opts.links ? Array.from(opts.links.values()) : orderInvoices(data, opts)).forEach(function(l){ links[l.id] = l; }); // links: a caller's own pass, one for everyone
    var led = fieldVisitsOf((data.visits || []).filter(function(v){ return (!opts.from || v.date >= opts.from) && (!opts.to || v.date <= opts.to) && (!opts.rep || opts.rep === 'all' || v.rep === opts.rep); }));
    var out = { visits: led.length, orders: 0, invoiced: 0, waiting: 0, none: 0, conversion: null, days: null }, sum = 0;
    led.forEach(function(v){ if(!v.orderTaken) return; out.orders++; var l = links[v.id]; out[l ? l.status : 'waiting']++; if(l && l.days != null) sum += l.days; });
    if(out.visits) out.conversion = Math.round(out.orders / out.visits * 100);
    if(out.invoiced) out.days = Math.round(sum / out.invoiced);
    return out;
  }
  function erpAttributedRows(data, fresh){
    var es = data.erpSales, clinics = data.clinics || [], sh = erpShareOf(data), ctx = sh ? null : erpCtxOf(es), rows = [];
    if(sh && sh.attributed && !fresh) return sh.attributed();
    var match = sh ? sh.match : erpMatcher(clinics, data.erpMap || {}), byId = sh && sh.byId ? sh.byId() : match.byId ? match.byId() : null;
    erpPeriodsOf(es).forEach(function(p){ (sh ? sh.rows(p) : erpViewRowsOf(es, p, ctx)).forEach(function(r){
      var m = match((r.customer || '').trim());
      if(m.ignored) return;
      rows.push({ r: r, rep: erpRepOfMatch(m, r, clinics, p.repMap || {}, byId), clinicId: m.clinicId || null, channel: !!m.channel });
    }); });
    return rows;
  }
  // Wins in [from, to] from attributed rows: accounts with a first order ever
  // (in the stored files), accounts back after 60+ days, products bought by an
  // account for the first time, every invoice, and the free goods: samples
  // (documents with free lines only) and deals (free lines on a paid invoice).
  // Company-internal accounts in the ERP ("Marketing Philips", "Marketing and
  // Advertisement"): stock moved for marketing, never a customer win.
  var INTERNAL_ACCT_RE = /^\s*marketing\b|advertis/i;
  function isInternalAccount(name){ return INTERNAL_ACCT_RE.test(String(name || '')); }
  // The part of erpWinsInRange no range changes — each account's first paid line, each account × product's first
  // line, the dates of each account's paid lines — worked out once per list of lines (v126: the home's KPI months
  // ask for the wins of 7 periods per person on the same list, and each call went over every line of the year
  // again). Kept with the list (a WeakMap: it goes with the list) and its length; nothing in it is handed out.
  var _winsIdx = typeof WeakMap === 'function' ? new WeakMap() : null;
  function winsCustKey(x){ return x.clinicId ? 'c:' + x.clinicId : 'n:' + (x.r.customer || '').trim().toLowerCase(); }
  function erpWinsIndex(rows){
    var hit = _winsIdx && _winsIdx.get(rows);
    if(hit && hit.n === rows.length) return hit;
    var firstSeen = {}, prodSeen = {}, dates = {};
    rows.forEach(function(x){
      if(x.channel || !(x.r.net > 0) || x.r.type === 'return' || (!x.clinicId && isInternalAccount(x.r.customer))) return;
      var k = winsCustKey(x), pk = k + '|' + String(x.r.product || '').toLowerCase();
      if(!firstSeen[k] || x.r.date < firstSeen[k]) firstSeen[k] = x.r.date;
      if(!prodSeen[pk] || x.r.date < prodSeen[pk]) prodSeen[pk] = x.r.date;
      if(typeof x.r.date === 'string') (dates[k] || (dates[k] = [])).push(x.r.date);
    });
    Object.keys(dates).forEach(function(k){ dates[k].sort(); });
    var idx = { n: rows.length, firstSeen: firstSeen, prodSeen: prodSeen, dates: dates };
    if(_winsIdx) _winsIdx.set(rows, idx);
    return idx;
  }
  // an account's last paid line before `from` (its dates sorted) — what the pass over every line kept, the latest date < from
  function winsLastBefore(sorted, from){
    if(!sorted) return undefined;
    var lo = 0, hi = sorted.length; // the first index whose date is not before `from`
    while(lo < hi){ var mid = (lo + hi) >> 1; if(sorted[mid] < from) lo = mid + 1; else hi = mid; }
    return lo > 0 ? sorted[lo - 1] : undefined;
  }
  // The attributed lines of a list dated in [from, to], in the list's own order (v126 speed, part 4): the list's lines are
  // put in their month once (kept with the list and checked by its length, as erpWinsIndex), so a pass over a week or a
  // month looks at that month's lines instead of the year's. The very lines testing every line gives, in the same order:
  // a line whose date is not text is tested every time, and a text date can only pass the test in a month between the
  // range's own (its first 7 characters). loose: clinicInvoices' test, "not before `from` and not after `to`", else
  // "from ≤ date ≤ to". A range that is not text: every line tested, as before.
  // (erpRowsIn.off: every line tested — the reference tests/speed-core.test.js compares the index with)
  var _rowsIdx = typeof WeakMap === 'function' ? new WeakMap() : null;
  function erpRowsIn(rows, from, to, loose){
    var test = loose ? function(d){ return !(d < from) && !(d > to); } : function(d){ return d >= from && d <= to; };
    if(erpRowsIn.off || !_rowsIdx || typeof from !== 'string' || typeof to !== 'string' || !Array.isArray(rows)) return (rows || []).filter(function(x){ return test(x.r.date); });
    var ix = _rowsIdx.get(rows);
    if(!ix || ix.n !== rows.length){
      var by = Object.create(null), other = [];
      for(var i = 0; i < rows.length; i++){ var d = rows[i].r.date; if(typeof d === 'string'){ var k = d.slice(0, 7); (by[k] || (by[k] = [])).push(i); } else other.push(i); }
      ix = { n: rows.length, by: by, keys: Object.keys(by).sort(), other: other };
      _rowsIdx.set(rows, ix);
    }
    var fm = from.slice(0, 7), tm = to.slice(0, 7), lists = [];
    for(var j = 0; j < ix.keys.length; j++){ var key = ix.keys[j]; if(key >= fm && key <= tm) lists.push(ix.by[key]); }
    if(ix.other.length) lists.push(ix.other);
    var at = lists.length === 1 ? lists[0] : [].concat.apply([], lists).sort(function(a, b){ return a - b; }), out = [];
    for(var q = 0; q < at.length; q++){ var x = rows[at[q]]; if(test(x.r.date)) out.push(x); }
    return out;
  }
  function erpWinsInRange(rows, from, to, clinics){
    var byId = {}; (clinics || []).forEach(function(c){ byId[c.id] = c; });
    var custName = function(x){ return x.clinicId && byId[x.clinicId] ? byId[x.clinicId].name : (x.r.customer || '').trim(); };
    var custKey = winsCustKey;
    var W = erpWinsIndex(rows), firstSeen = W.firstSeen, prodSeen = W.prodSeen, lastBefore = {};
    Object.keys(W.dates).forEach(function(k){ var d = winsLastBefore(W.dates[k], from); if(d !== undefined) lastBefore[k] = d; });
    var wins = { newAccounts: {}, reactivated: {}, placements: {}, invoices: {} };
    var quiet = Object.create(null); // an account's days since its last paid line before `from`, once per account
    var quietDays = function(k){ return k in quiet ? quiet[k] : (quiet[k] = daysBetween(lastBefore[k], from)); };
    // free lines, by document: a free line on a document that also carries a
    // paid line is part of that deal (it is in the discount); a document with
    // free lines only is a sample — a seed, never a win (R16)
    var focDocs = {}, paidDoc = {};
    erpRowsIn(rows, from, to).filter(function(x){ return x.rep; }).forEach(function(x){
      var r = x.r, k = custKey(x), name = custName(x), pk = k + '|' + String(r.product || '').toLowerCase();
      var internal = !x.clinicId && isInternalAccount(r.customer);
      var inv = wins.invoices[r.doc] || (wins.invoices[r.doc] = { doc: r.doc, date: r.date, rep: x.rep, account: name, clinicId: x.clinicId || null, channel: x.channel, internal: internal, net: 0, gross: 0, lines: 0, brands: {}, items: {} });
      inv.net += r.net; inv.gross += Number(r.gross) || 0; inv.lines++; if(r.brand) inv.brands[normBrand(r.brand)] = 1;
      if(r.product && r.net > 0){ var it = inv.items[r.product] || (inv.items[r.product] = { product: String(r.product).trim(), brand: normBrand(r.brand), net: 0 }); it.net += r.net; }
      if(r.net > 0 && r.type !== 'return') paidDoc[r.doc] = 1;
      if(x.channel || internal) return;
      if(isFocRow(r)){ var fd = focDocs[r.doc] || (focDocs[r.doc] = { doc: r.doc, rep: x.rep, account: name, clinicId: x.clinicId || null, key: k, date: r.date, items: [], lines: [], gross: 0 });
        fd.items.push(r.product); fd.lines.push({ product: String(r.product || '').trim(), brand: normBrand(r.brand), qty: Number(r.qty) || 0, gross: Number(r.gross) || 0 }); fd.gross += Number(r.gross) || 0; return; }
      if(!(r.net > 0) || r.type === 'return') return;
      if(firstSeen[k] >= from && !wins.newAccounts[k]) wins.newAccounts[k] = { rep: x.rep, account: name, clinicId: x.clinicId || null, key: k, date: firstSeen[k], doc: r.doc, net: 0, products: {} };
      if(wins.newAccounts[k]){ var na = wins.newAccounts[k]; na.net += r.net; var np = na.products[r.product] || (na.products[r.product] = { product: String(r.product || '').trim(), brand: normBrand(r.brand), net: 0 }); np.net += r.net; }
      else if(lastBefore[k] && quietDays(k) >= 60 && !wins.reactivated[k]) wins.reactivated[k] = { rep: x.rep, account: name, clinicId: x.clinicId || null, key: k, date: r.date, doc: r.doc, lastBefore: lastBefore[k] };
      if(!wins.newAccounts[k] && prodSeen[pk] >= from && firstSeen[k] < from){
        var pl = wins.placements[pk] || (wins.placements[pk] = { rep: x.rep, account: name, clinicId: x.clinicId || null, key: k, product: r.product, brand: r.brand, date: r.date, doc: r.doc, net: 0 });
        pl.net += r.net;
      }
    });
    var vals = function(o){ return Object.keys(o).map(function(k){ return o[k]; }); };
    var rnd = function(n){ return Math.round(n * 1000) / 1000; };
    var samples = [], deals = [];
    vals(focDocs).forEach(function(f){ f.gross = rnd(f.gross); (paidDoc[f.doc] ? deals : samples).push(f); });
    var byDate = function(a, b){ return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.doc < b.doc ? -1 : 1); };
    return {
      newAccounts: vals(wins.newAccounts).map(function(x){ x.net = rnd(x.net); x.products = vals(x.products).map(function(p){ p.net = rnd(p.net); return p; }).sort(function(a, b){ return b.net - a.net; }); return x; }), reactivated: vals(wins.reactivated),
      placements: vals(wins.placements).map(function(x){ x.net = rnd(x.net); return x; }).sort(function(a, b){ return b.net - a.net; }),
      samples: samples.sort(byDate), deals: deals.sort(byDate),
      invoices: vals(wins.invoices).map(function(i){ i.net = rnd(i.net); i.gross = rnd(i.gross); i.brands = Object.keys(i.brands); i.items = vals(i.items).map(function(p){ p.net = rnd(p.net); return p; }).sort(function(a, b){ return b.net - a.net; }); return i; })
        .filter(function(i){ return !(i.internal && i.net === 0); })      // a zero-value move to a marketing account is not an invoice of the week
        .sort(function(a, b){ return b.net - a.net; })
    };
  }
  // ---- ERP ACCOUNT LINKS (v113): which branch an ERP account counts at ----
  // erpMap holds the links set by hand, { trimmed ERP customer name: clinicId |
  // '@channel' | '@ignore' }; every other name is matched by matchCustomer.
  // These helpers list every account of the saved files and preview a change of
  // link before anything is saved. Their lines are the rows monthAchievement
  // reads (the returns policy applied, files whose rows did not load skipped);
  // each line is credited by erpRepOfMatch (erpRowRep's rule) and each distinct
  // name is matched once per state, never once per line.
  var ERP_NO_NAME = '(no name)';      // the screens' label for a line with no customer: never an account
  function erpOwn(o, k){ return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function erpR3(x){ return Math.round(x * 1000) / 1000; }
  function erpCmp(a, b){ a = a == null ? '\uffff' : String(a); b = b == null ? '\uffff' : String(b); return a < b ? -1 : a > b ? 1 : 0; }
  function erpClinicById(clinics, id){
    for(var i = 0; i < (clinics || []).length; i++) if(clinics[i].id === id) return clinics[i];
    return null;
  }
  // Two spellings of one account: equal once lower-cased with every run of
  // non-letters / non-digits collapsed to one space.
  function erpNameKey(s){ return String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }
  // Every view row of the saved files, with its file and trimmed customer name.
  function erpEachLine(es, fn, sh){
    var ctx = sh ? null : erpCtxOf(es);
    erpPeriodsOf(es).forEach(function(p){
      (sh ? sh.rows(p) : erpViewRowsOf(es, p, ctx)).forEach(function(r){ fn(r, p, (r.customer || '').trim()); });
    });
  }
  // matchCustomer once per distinct name, for one state (clinics + erpMap).
  // One pass's matcher: each distinct customer name matched once, the clinics' names normalized once (erpPrepClinics) —
  // matchCustomer's very answers, for a pass over many lines against one clinic list and one link map that do not
  // change while it runs. A pass makes its own: nothing is kept between calls.
  function erpMatcher(clinics, erpMap){
    var memo = Object.create(null), prep = null, ids = null;
    var f = function(name){ return memo[name] || (memo[name] = matchCustomer(name, clinics, erpMap, prep || (prep = erpPrepClinics(clinics)))); };
    f.clinics = clinics; f.byId = function(){ return ids || (ids = erpClinicIndex(clinics)); };
    return f;
  }
  // The clinic a match counts at, or null — then each line counts for the
  // salesman who issued it. A link to a removed clinic counts at no clinic.
  function erpMatchClinic(m, clinics){ return m && m.clinicId && erpClinicById(clinics, m.clinicId) ? m.clinicId : null; }
  // A name's link or match in the screens' words: 'hand' | 'gone' (linked to a
  // removed clinic) | 'name' | 'family' | 'channel' | 'ignored' | 'ambiguous' | 'none'.
  function erpLinkStatus(m, clinics){
    if(m.method === 'map') return m.channel ? 'channel' : m.ignored ? 'ignored' : erpMatchClinic(m, clinics) ? 'hand' : 'gone';
    return m.method === 'channel' ? 'channel' : (m.method === 'token' || m.method === 'fuzzy') ? 'name'
      : m.method === 'family' ? 'family' : m.method === 'ambiguous' ? 'ambiguous' : 'none';
  }
  function erpLinkSide(m, clinics, value){
    var id = erpMatchClinic(m, clinics), c = id ? erpClinicById(clinics, id) : null;
    return { value: value, status: erpLinkStatus(m, clinics), clinicId: id, method: m.method || null, familyLabel: m.familyLabel || null,
      branches: m.branches || null, candidates: m.candidates ? m.candidates.slice() : null, closed: !!(c && c.cls === 'Closed') };
  }
  // { rep ('' = nobody in the team): net } → [{rep|null, net}], largest first.
  function erpPeopleList(o){
    return Object.keys(o).map(function(k){ return { rep: k || null, net: erpR3(o[k]) }; })
      .sort(function(x, y){ return y.net - x.net || erpCmp(x.rep, y.rep); });
  }
  // Does a line count in its own month's figure? erpMtd (as of the month's
  // last day) reads only the files that overlap the month, so a return that
  // the 'origin' policy dates back before its own file's first day counts in
  // no month. A preview's moves follow the same rule, so they always equal
  // the change in monthAchievement.
  function erpLineInMonthFigure(r, p){
    var mo = String(r.date || '').slice(0, 7);
    if(!/^\d{4}-\d{2}$/.test(mo)) return false;
    var first = mo + '-01', last = mo + '-' + String(new Date(+mo.slice(0, 4), +mo.slice(5, 7), 0).getDate()).padStart(2, '0');
    return p.to >= first && p.from <= last && r.date >= first && r.date <= last;
  }
  // Every ERP account (customer name) of the saved files: where it counts now
  // and why, its invoices and KD, and whom it counts for. data = { today,
  // clinics, erpMap, erpSales } (digestData()). Pure.
  // With a pass kept per data state (erpShareKept) the accounts of a day are its own — worked out once for that state and
  // day, and only read (fresh: worked out here all the same).
  function erpAccounts(data, fresh){
    data = data || {};
    var sh = erpShareOf(data);
    if(sh && sh.accounts && !fresh) return sh.accounts(data.today);
    var es = data.erpSales, clinics = data.clinics || [], erpMap = data.erpMap || {};
    var today = String(data.today || ''), mStart = today.slice(0, 7) + '-01';
    var match = sh ? sh.match : erpMatcher(clinics, erpMap), byId = sh && sh.byId ? sh.byId() : match.byId(), acc = Object.create(null), names = [], nameless = { lines: 0, net: 0 };
    erpEachLine(es, function(r, p, name){
      var net = Number(r.net) || 0;
      if(!name || name === ERP_NO_NAME){ nameless.lines++; nameless.net += net; return; }
      var a = acc[name];
      if(!a){ a = acc[name] = { lines: 0, inv: Object.create(null), ret: Object.create(null), net: 0, first: null, last: null, monthNet: 0, people: Object.create(null) }; names.push(name); }
      a.lines++; a.net += net;
      (r.type === 'return' ? a.ret : a.inv)[r.doc] = 1;
      if(r.date){ if(!a.first || r.date < a.first) a.first = r.date; if(!a.last || r.date > a.last) a.last = r.date; }
      if(r.date >= mStart && r.date <= today) a.monthNet += net;          // this month to date, as the month figures count it
      var rep = erpRepOfMatch(match(name), r, clinics, p.repMap || {}, byId) || '';
      a.people[rep] = (a.people[rep] || 0) + net;
    }, sh);
    var groups = Object.create(null);
    names.forEach(function(n){ var k = erpNameKey(n); if(k) (groups[k] = groups[k] || []).push(n); });
    var accounts = names.map(function(name){
      var a = acc[name], s = erpLinkSide(match(name), clinics, null), byHand = erpOwn(erpMap, name);
      return { name: name, link: byHand ? erpMap[name] : null, byHand: byHand, status: s.status, clinicId: s.clinicId, closed: s.closed,
        familyLabel: s.familyLabel, branches: s.branches, candidates: s.candidates,
        lines: a.lines, invoices: Object.keys(a.inv).length, returns: Object.keys(a.ret).length,
        net: erpR3(a.net), first: a.first, last: a.last, monthNet: erpR3(a.monthNet), people: erpPeopleList(a.people),
        internal: isInternalAccount(name), channelName: isErpChannel(name),
        variants: (groups[erpNameKey(name)] || []).filter(function(v){ return v !== name; }).sort() };
    });
    // the ones that need a link first (a removed clinic before all), then the most KD
    var rank = function(s){ return s === 'gone' ? 0 : (s === 'ambiguous' || s === 'none') ? 1 : 2; };
    accounts.sort(function(x, y){ return rank(x.status) - rank(y.status) || Math.abs(y.net) - Math.abs(x.net) || erpCmp(x.name, y.name); });
    // links no loaded line carries (they apply to future uploads); a link
    // stored for an empty name is reported on `nameless`, never listed
    var stale = Object.keys(erpMap).filter(function(k){ var t = k.trim(); return !acc[k] && t && t !== ERP_NO_NAME; }).sort()
      .map(function(k){ return { name: k, link: erpMap[k], status: erpLinkStatus(match(k), clinics) }; });
    var all = (es && Array.isArray(es.periods)) ? es.periods : [];
    return { accounts: accounts, nameless: { lines: nameless.lines, net: erpR3(nameless.net), link: erpOwn(erpMap, '') ? erpMap[''] : null },
      stale: stale, files: erpPeriodsOf(es).length, rowsMissing: all.filter(function(p){ return p && p.rowsMissing; }).length };
  }
  // What changes when one account's link changes, before anything is saved.
  // change = { name, to: clinicId | '@channel' | '@ignore' | null (= no link:
  // automatic matching), addClinic: a clinic not saved yet (the new branch),
  // which joins the clinic list of the "after" state }. opts = { settings }
  // (the KPI settings: the discount limits). Pure.
  //  months     this account's lines by month — only lines that count in a month
  //             figure (erpLineInMonthFigure, the rule of the moves), so a month
  //             row always agrees with the month figures
  //  outside    this account's lines that count in no month's figure (a return
  //             dated back to a month its own file does not cover)
  //  moves      every line whose person changes (this account and side effects),
  //             by month|from|to — only lines that count in a month figure, so
  //             for every month and person they equal the change in monthAchievement
  //  others     other accounts whose clinic changes (only a new branch can do that)
  //  limitFlips invoices whose discount check changes (within ↔ over, or in ↔ out)
  //  firstInvoice  names whose first paid invoice date changes (new-account wins follow it)
  //  firstProduct  name + product pairs whose first paid date changes (first-time-product wins)
  //             — both per NAME: an account and the branch named after it are one
  //             name, so a key that changes while its date does not is no change
  //  closedMonths  the closed months each kind of change reaches: { sales (moves),
  //             discount (limitFlips), wins (firstInvoice / firstProduct dates) }
  // Errors: NO_NAME, SAME, NO_CLINIC, NOT_A_CLINIC_ACCOUNT, CLOSED_CLINIC (a
  // Closed clinic is never a new target). On an error only `before` is filled
  // (not for NO_NAME); after and draft are null.
  function erpLinkPreview(data, change, opts){
    data = data || {}; change = change || {};
    var name = String(change.name == null ? '' : change.name).trim();
    var es = data.erpSales, clinics0 = data.clinics || [], map0 = data.erpMap || {};
    var month0 = String(data.today || '').slice(0, 7);
    var out = { error: null, name: name, before: null, after: null, draft: null, lines: 0, invoices: 0, net: 0, first: null, last: null,
      months: [], outside: { lines: 0, net: 0 }, people: [], moves: [], others: [], limitFlips: [], firstInvoice: [], firstProduct: [],
      closedMonths: { sales: [], discount: [], wins: [] }, ledger: { returns: 0, free: 0 } };
    if(!name || name === ERP_NO_NAME){ out.error = 'NO_NAME'; return out; }
    var sh = erpShareOf(data); // (the pass of this very state, when the caller has one: the same matches and lines)
    var match0 = sh ? sh.match : erpMatcher(clinics0, map0), from = erpOwn(map0, name) ? map0[name] : null;
    out.before = erpLinkSide(match0(name), clinics0, from);
    var to = change.to == null ? null : change.to;
    // a branch already in the list (saved by an earlier tap) is not added twice
    var add = change.addClinic && change.addClinic.id != null && !erpClinicById(clinics0, change.addClinic.id) ? change.addClinic : null;
    var clinics1 = add ? clinics0.concat([add]) : clinics0.slice();
    if(to === from){ out.error = 'SAME'; return out; }
    var special = to === '@channel' || to === '@ignore';
    if(to !== null && !special && (typeof to !== 'string' || !erpClinicById(clinics1, to))){ out.error = 'NO_CLINIC'; return out; }
    if(to !== null && !special && (isInternalAccount(name) || isErpChannel(name))){ out.error = 'NOT_A_CLINIC_ACCOUNT'; return out; }
    if(to !== null && !special && erpClinicById(clinics1, to).cls === 'Closed'){ out.error = 'CLOSED_CLINIC'; return out; }
    // every key is defined, never assigned: an account named "__proto__" is a
    // key like any other (assigning that key to a plain object is ignored)
    var map1 = {}, put = function(k, v){ Object.defineProperty(map1, k, { value: v, enumerable: true, writable: true, configurable: true }); };
    Object.keys(map0).forEach(function(k){ put(k, map0[k]); });
    if(to === null) delete map1[name]; else put(name, to);
    var match1 = erpMatcher(clinics1, map1), byIdA = sh && sh.byId ? sh.byId() : match0.byId(), byIdB = match1.byId();
    out.after = erpLinkSide(match1(name), clinics1, to);
    out.draft = { erpMap: map1, clinics: clinics1 };
    var acctInv = Object.create(null), acctNet = 0, months = Object.create(null), people = Object.create(null);
    var moves = Object.create(null), others = Object.create(null), othersList = [], att0 = [], att1 = [];
    var movedDocs = Object.create(null), movedKeys = Object.create(null);
    // (each customer's and product's spelling worked out once per text: the same keys and labels, v126 speed part 4)
    var custN = Object.create(null), prodL = Object.create(null), prodT = Object.create(null);
    var custOf = function(c){ var t = c || ''; if(typeof t !== 'string') return [t.trim().toLowerCase(), t.trim()]; return custN[t] || (custN[t] = [t.trim().toLowerCase(), t.trim()]); };
    erpEachLine(es, function(r, p, n){
      var repMap = p.repMap || {}, net = Number(r.net) || 0, mo = String(r.date || '').slice(0, 7);
      // an erpMap change to one name never changes how another name matches:
      // only a new clinic can, so without one the other lines keep their match
      var a = match0(n), b = (n === name || add) ? match1(n) : a;
      var ra = erpRepOfMatch(a, r, clinics0, repMap, byIdA), rb = b === a && !add ? ra : erpRepOfMatch(b, r, clinics1, repMap, byIdB);
      if(n === name){
        out.lines++; acctNet += net;
        if(r.type !== 'return') acctInv[r.doc] = 1;
        if(r.date){ if(!out.first || r.date < out.first) out.first = r.date; if(!out.last || r.date > out.last) out.last = r.date; }
        if(erpLineInMonthFigure(r, p)){
          var M = months[mo] || (months[mo] = { inv: Object.create(null), net: 0 });
          M.net += net; if(r.type !== 'return') M.inv[r.doc] = 1;
        } else { out.outside.lines++; out.outside.net += net; }
        people[rb || ''] = (people[rb || ''] || 0) + net;
        if(returnValue(r) > 0) out.ledger.returns++;
        if(isFocRow(r)) out.ledger.free++;
      } else if(add && n && n !== ERP_NO_NAME){
        var o = others[n];
        if(o === undefined){
          var sa = erpLinkSide(a, clinics0, null), sb = erpLinkSide(b, clinics1, null);
          o = others[n] = sa.status !== sb.status || sa.clinicId !== sb.clinicId
            ? { name: n, before: { status: sa.status, clinicId: sa.clinicId }, after: { status: sb.status, clinicId: sb.clinicId }, net: 0 } : null;
          if(o) othersList.push(o);
        }
        if(o) o.net += net;
      }
      if(ra !== rb && erpLineInMonthFigure(r, p)){
        var k = mo + '\u0001' + (ra || '') + '\u0001' + (rb || '');
        var v = moves[k] || (moves[k] = { month: mo, from: ra, to: rb, net: 0, inv: Object.create(null) });
        v.net += net; if(r.type !== 'return') v.inv[r.doc] = 1;
      }
      // the attributed rows of both states, in erpAttributedRows' shape
      if(!a.ignored) att0.push({ r: r, rep: ra, clinicId: a.clinicId || null, channel: !!a.channel });
      if(!b.ignored) att1.push({ r: r, rep: rb, clinicId: b.clinicId || null, channel: !!b.channel });
      // a line the change credits otherwise (counted or not, its clinic, a channel, its person): its document and its
      // account's keys are the only ones whose discount check or first dates can change (v126 speed, part 4)
      if(b !== a && (!!a.ignored !== !!b.ignored || (a.clinicId || null) !== (b.clinicId || null) || !!a.channel !== !!b.channel || ra !== rb)){
        movedDocs[r.doc] = 1;
        [a, b].forEach(function(m){ if(m.clinicId) movedKeys['c:' + m.clinicId] = 1; else movedKeys['n:' + custOf(r.customer)[0]] = 1; });
      }
    }, sh);
    out.invoices = Object.keys(acctInv).length; out.net = erpR3(acctNet); out.outside.net = erpR3(out.outside.net);
    out.months = Object.keys(months).sort().map(function(mo){ return { month: mo, invoices: Object.keys(months[mo].inv).length, net: erpR3(months[mo].net), closed: mo < month0 }; });
    out.people = erpPeopleList(people);
    out.moves = Object.keys(moves).map(function(k){ var v = moves[k];
      return { month: v.month, from: v.from, to: v.to, net: erpR3(v.net), invoices: Object.keys(v.inv).length, closed: v.month < month0 }; })
      .sort(function(x, y){ return erpCmp(x.month, y.month) || erpCmp(x.from, y.from) || erpCmp(x.to, y.to); });
    out.others = othersList.map(function(o){ o.net = erpR3(o.net); return o; })
      .sort(function(x, y){ return Math.abs(y.net) - Math.abs(x.net) || erpCmp(x.name, y.name); });
    // discount check: clinicInvoices on both states, compared by document (the
    // limits as weeklyReport reads them: the defaults, then the set values)
    var KS = {}; Object.keys(KPI_DEFAULTS).forEach(function(k){ KS[k] = KPI_DEFAULTS[k]; });
    var S = (opts && opts.settings) || {};
    Object.keys(S).forEach(function(k){ if(S[k] != null && S[k] !== '') KS[k] = S[k]; });
    var repSet = {}; att0.forEach(function(x){ if(x.rep) repSet[x.rep] = 1; }); att1.forEach(function(x){ if(x.rep) repSet[x.rep] = 1; });
    var reps = Object.keys(repSet);
    var byId = function(list){ var o = {}; list.forEach(function(c){ o[c.id] = c; }); return o; };
    var byId0 = byId(clinics0), byId1 = byId(clinics1);
    // only the documents with a line credited otherwise can change their check: the others are the same in both states
    // (erpLinkPreview.full: every document and account checked — the reference tests/speed-core.test.js compares with)
    var ofMoved = function(list){ return erpLinkPreview.full ? list : list.filter(function(x){ return movedDocs[x.r.doc] === 1; }); };
    var inv0 = clinicInvoices(ofMoved(att0), reps, '0000-01-01', '9999-12-31', byId0, KS), inv1 = clinicInvoices(ofMoved(att1), reps, '0000-01-01', '9999-12-31', byId1, KS);
    var was = Object.create(null), seen = Object.create(null), flips = [];
    var flip = function(i, b, a){ return { doc: i.doc, date: i.date, pct: i.pct, net: i.net, before: b ? { limit: b.limit, within: b.within } : null,
      after: a ? { limit: a.limit, within: a.within } : null, closed: String(i.date).slice(0, 7) < month0 }; };
    inv0.forEach(function(i){ was[i.doc] = i; });
    inv1.forEach(function(i){ seen[i.doc] = 1; var b = was[i.doc]; if(!b || b.within !== i.within) flips.push(flip(i, b, i)); });
    inv0.forEach(function(i){ if(!seen[i.doc]) flips.push(flip(i, i, null)); });
    out.limitFlips = flips.sort(function(x, y){ return erpCmp(x.date, y.date) || erpCmp(x.doc, y.doc); });
    // first paid invoice per account key, and per account key + product, with
    // erpWinsInRange's key and filter: new-account and first-time-product wins follow these dates
    // (only the accounts with a line credited otherwise: every other key has the same dates in both states, and the keys
    // kept are in the order the whole list gives them)
    var firstPaid = function(rows, ids){
      var acct = Object.create(null), prod = Object.create(null);
      rows.forEach(function(x){
        if(x.channel || !(x.r.net > 0) || x.r.type === 'return' || (!x.clinicId && isInternalAccount(x.r.customer))) return;
        var cn = x.clinicId ? null : custOf(x.r.customer);
        var k = x.clinicId ? 'c:' + x.clinicId : 'n:' + cn[0];
        if(movedKeys[k] !== 1 && !erpLinkPreview.full) return;
        var label = x.clinicId && ids[x.clinicId] ? ids[x.clinicId].name : (cn || custOf(x.r.customer))[1];
        if(!acct[k] || x.r.date < acct[k].date) acct[k] = { key: k, date: x.r.date, label: label, product: null };
        var pr = x.r.product, pt = String(pr || '');
        var pk = k + '\u0001' + (pt in prodL ? prodL[pt] : (prodL[pt] = pt.toLowerCase()));
        if(!prod[pk] || x.r.date < prod[pk].date) prod[pk] = { key: k, date: x.r.date, label: label, product: pt in prodT ? prodT[pt] : (prodT[pt] = String(pr || '').trim()) };
      });
      return { acct: acct, prod: prod };
    };
    // The keys whose first date changes, told per NAME (and product): an account
    // and the branch named after it are one name — when only the key changes and
    // the earliest date of that name does not, no win moves and nothing is said.
    var firstChanges = function(m0, m1, withProduct){
      var seen = Object.create(null), groups = Object.create(null), order = [], res = [];
      Object.keys(m0).concat(Object.keys(m1)).forEach(function(k){
        if(seen[k]) return; seen[k] = 1;
        var e = m1[k] || m0[k], d0 = m0[k] ? m0[k].date : null, d1 = m1[k] ? m1[k].date : null;
        if(d0 === d1) return;
        var g = e.label + '\u0001' + (withProduct ? String(e.product || '').toLowerCase() : '');
        if(!groups[g]){ groups[g] = []; order.push(g); }
        groups[g].push({ key: e.key, label: e.label, product: e.product, before: d0, after: d1 });
      });
      order.forEach(function(g){
        var es = groups[g], b = null, a = null, ka = null;
        es.forEach(function(x){ if(x.before && (!b || x.before < b)) b = x.before; if(x.after && (!a || x.after < a)){ a = x.after; ka = x.key; } });
        if(b === a) return;
        var o = { key: es.length === 1 ? es[0].key : (ka || es[0].key), label: es[0].label, before: b, after: a };
        if(withProduct) o.product = es[0].product;
        res.push(o);
      });
      return res.sort(function(x, y){ return erpCmp(x.after || x.before, y.after || y.before) || erpCmp(x.label, y.label) || erpCmp(x.product, y.product); });
    };
    var p0 = firstPaid(att0, byId0), p1 = firstPaid(att1, byId1);
    out.firstInvoice = firstChanges(p0.acct, p1.acct, false);
    out.firstProduct = firstChanges(p0.prod, p1.prod, true);
    // the closed months each kind of change reaches (the screen asks before any of them changes)
    var monthsOf = function(list){ var s = Object.create(null); list.forEach(function(m){ if(m && m < month0) s[m] = 1; }); return Object.keys(s).sort(); };
    var dm = function(d){ return d ? String(d).slice(0, 7) : null; };
    var winDates = [];
    out.firstInvoice.concat(out.firstProduct).forEach(function(x){ winDates.push(dm(x.before), dm(x.after)); });
    out.closedMonths = { sales: monthsOf(out.moves.map(function(m){ return m.month; })),
      discount: monthsOf(out.limitFlips.map(function(x){ return dm(x.date); })), wins: monthsOf(winDates) };
    return out;
  }
  // The branches offered first when an account moves (clinic ids, at most 8):
  // where it counts now, the rest of that clinic's branch family, what name
  // matching alone would pick, then the clinics whose first distinctive name
  // word is the account's (4+ letters). Closed clinics are left out, except
  // the one it counts at now. Pure.
  function erpBranchCandidates(name, clinics, erpMap){
    name = String(name == null ? '' : name).trim(); clinics = clinics || [];
    var out = [], seen = Object.create(null);
    var cur = erpMatchClinic(matchCustomer(name, clinics, erpMap || {}), clinics);
    var push = function(id){
      if(out.length >= 8 || id == null || seen[id]) return;
      var c = erpClinicById(clinics, id);
      if(!c || (c.cls === 'Closed' && id !== cur)) return;
      seen[id] = 1; out.push(id);
    };
    if(cur){
      push(cur);
      var fam = clinicFamilies(clinics), key = fam.byClinic[cur];
      if(key) fam.fams[key].ids.forEach(push);
    }
    var auto = matchCustomer(name, clinics, {});
    (auto.candidates || (auto.clinicId ? [auto.clinicId] : [])).forEach(push);
    var word = normClinicName(name).split(' ')[0] || '';
    if(word.length >= 4){
      clinics.filter(function(c){ return (normClinicName(c.name).split(' ')[0] || '') === word; })
        .sort(function(x, y){ return erpCmp(String(x.name || '').toLowerCase(), String(y.name || '').toLowerCase()) || erpCmp(x.id, y.id); })
        .forEach(function(c){ push(c.id); });
    }
    return out;
  }
  // ---- KPI SCORECARD (management's 10 measures, weights agreed Oct 2026) ----
  // Each item: score 0..1 (null = nothing to measure, its weight is then spread
  // over the others), the value shown, the target, and the detail behind it.
  var KPI_DEFAULTS = { visitsPerDay: 5, doctorsPerMonth: 60, discountA: 40, discountOther: 35, discountOpenDay: 40, openDays: [],
    rxGrowth: 0.15, newProducts: 5, newAccounts: 2, returnsMax: 0.02, responseHours: 24, workdaysPerMonth: 22 };
  // The KPI settings sheet's limits (v126): a number out of them — or not a number — is refused and its field named, and
  // nothing is saved (as the alert settings, alerts review F12). Until then such a number kept the old value without a
  // word under "✅ KPI settings saved". The limits are what the scorecard can use: a discount limit is a percentage,
  // returns are a share of sales, and a target of 0 visits, hours or growth would be divided by (a 0 placements or
  // accounts target already counted as 1).
  var KPI_LIMITS = { visitsPerDay: [1, 30], doctorsPerMonth: [1, 1000], discountA: [0, 100], discountOther: [0, 100], discountOpenDay: [0, 100],
    rxGrowth: [0.01, 5], newProducts: [1, 100], newAccounts: [1, 100], returnsMax: [0, 1], responseHours: [1, 720] };
  // What the sheet typed (raw: {key: text}, openDays: the text of the dates) → { ok, kpi (the settings to save, the
  // keys not typed kept from `cur`), bad: [{key, min, max}] (a number out of its limits or not a number), badDays:
  // [the parts of openDays that are not a date written 2026-10-15] }. Pure.
  function kpiSettingsCheck(raw, cur){
    raw = raw || {}; cur = cur || KPI_DEFAULTS;
    var out = {}, bad = [], badDays = [];
    Object.keys(KPI_DEFAULTS).forEach(function(k){
      if(!Object.prototype.hasOwnProperty.call(raw, k)){ out[k] = cur[k] != null ? cur[k] : KPI_DEFAULTS[k]; return; }
      if(k === 'openDays'){
        var days = [];
        String(raw[k] == null ? '' : raw[k]).split(/[,\s،]+/).map(function(x){ return x.trim(); }).filter(Boolean).forEach(function(x){
          var ok = /^\d{4}-\d{2}-\d{2}$/.test(x) && localDateStr(new Date(x + 'T00:00:00')) === x;
          if(ok){ if(days.indexOf(x) < 0) days.push(x); } else badDays.push(x);
        });
        out[k] = days;
        return;
      }
      var L = KPI_LIMITS[k], t = String(raw[k] == null ? '' : raw[k]).trim(), v = Number(t);
      if(L && !(t !== '' && isFinite(v) && v >= L[0] && v <= L[1])){ bad.push({ key: k, min: L[0], max: L[1] }); return; }
      out[k] = L ? v : (t !== '' && isFinite(v) ? v : cur[k]);
    });
    return { ok: !bad.length && !badDays.length, kpi: out, bad: bad, badDays: badDays };
  }
  var KPI_ITEMS = [
    ['sales', 'Sales achievement', 30], ['visits', 'Visits per day', 10], ['discipline', 'Daily plan & visit reports', 10],
    ['doctors', 'Doctors seen & decision makers', 10], ['discount', 'Discount within limits', 10], ['issues', 'Fewer problems (escalations, returns)', 10],
    ['rx', 'Prescription growth (My Fatoorah)', 5], ['gov', 'Government coverage every week', 5], ['newbiz', 'New products & new accounts', 5],
    ['response', 'Answering clients on time', 5]];
  // Government accounts: named MOH / ministry / Kuwait University / KOC / a
  // polyclinic, or marked by hand (c.gov); private hospitals are not.
  var GOV_RE = /(\bmoh\b|\bministry\b|kuwait university|\bkoc\b|polyclinic|مستوصف|وزارة)/i;
  function isGovClinic(c){ return !!c && (c.gov === true || (c.gov !== false && GOV_RE.test(c.name || ''))); }
  function kpiScorecard(data, opts){
    opts = opts || {};
    var rep = opts.rep, S = {}; Object.keys(KPI_DEFAULTS).forEach(function(k){ S[k] = KPI_DEFAULTS[k]; });
    Object.keys(opts.settings || {}).forEach(function(k){ if(opts.settings[k] != null && opts.settings[k] !== '') S[k] = opts.settings[k]; });
    var to = opts.to || data.today; if(to > data.today) to = data.today;
    var from = opts.from || to.slice(0, 7) + '-01';
    var clinics = data.clinics || [], byId = {}; clinics.forEach(function(c){ byId[c.id] = c; });
    var rows = opts.rows || erpAttributedRows(data);
    var mine = erpRowsIn(rows, from, to).filter(function(x){ return x.rep === rep; }); // (the lines of the range, in the list's order: v126 speed, part 4)
    var days = [], d; for(d = from; d <= to; d = addDaysStr(d, 1)) if(isWorkday(d)) days.push(d);
    var wd = Math.max(1, days.length), share = Math.min(1, wd / S.workdaysPerMonth);
    var clamp = function(x){ return Math.max(0, Math.min(1, x)); };
    var visits = (data.visits || []).filter(function(v){ return v && v.date >= from && v.date <= to; });
    var field = fieldVisitsOf(visits, rep);
    var led = field.filter(function(v){ return v.rep === rep; });
    var events = data.events || [];
    var items = {};
    // 1 sales: projected month-end achievement (70%) and brands on track (30%)
    var d2 = {}; for(var k in data) d2[k] = data[k]; d2.today = to;
    // opts.mtd: the month's lines of everyone as of `to`, worked out by the caller from these very lists (monthlyTrend: one
    // per month for every person) — the same erpMtd(d2); else worked out here
    var om = opts.mtd, mtdTo = om && om.today === to && om.erpSales === data.erpSales && om.clinics === data.clinics && om.erpMap === data.erpMap && om.map ? om.map : undefined;
    var t = targetOf(data, rep, to.slice(0, 7)), ach = monthAchievement(rep, d2, mtdTo);
    var dim = getMonthDates(to).length, day = parseInt(to.slice(8, 10), 10);
    if(t.revenue > 0){
      var pace = ach.amount / day * dim / t.revenue;
      var bt = t.brands || {}, bOk = 0, bN = 0, bm = {};
      erpRowsIn(rows, to.slice(0, 7) + '-01', to).forEach(function(x){ if(x.rep === rep){ var b = normBrand(x.r.brand); bm[b] = (bm[b] || 0) + x.r.net; } });
      Object.keys(bt).forEach(function(b){ if(!(bt[b] > 0)) return; bN++; if(((bm[normBrand(b)] || 0) / day * dim) / bt[b] >= 0.8) bOk++; });
      items.sales = { score: clamp(0.7 * Math.min(1, pace) + 0.3 * (bN ? bOk / bN : Math.min(1, pace))), value: Math.round(ach.amount / t.revenue * 100) + '% achieved · on pace for ' + Math.round(pace * 100) + '%',
        target: '100% of ' + Math.round(t.revenue).toLocaleString('en-US') + ' KD; every brand ≥ 80%', detail: bN ? bOk + ' of ' + bN + ' brands on pace for 80%+' : 'no brand targets' };
    } else items.sales = { score: null, value: '—', target: 'DSR target needed', detail: 'no target for this month' };
    // 2 visits per working day
    var vpd = field.length / wd;
    items.visits = { score: clamp(vpd / S.visitsPerDay), value: vpd.toFixed(1) + ' a day (' + field.length + ' in ' + wd + ' working days)', target: S.visitsPerDay + ' field visits a day', detail: '',
      n: { perDay: Number(vpd.toFixed(1)), count: field.length, workdays: wd } };
    // 3 daily discipline: the day's plan saved before the first visit; every visit report complete
    var plans = data.dayPlans || {}, pOk = 0, pN = 0;
    days.forEach(function(dt){
      var ent = (plans[dt] || {})[rep] || [], vToday = led.filter(function(v){ return v.date === dt; });
      if(!ent.length && !vToday.length) return;          // no plan and no visit: a day off, not a miss
      pN++;
      if(!ent.length) return;
      var firstV = vToday.reduce(function(m, v){ return v.ts && (!m || v.ts < m) ? v.ts : m; }, null);
      var firstP = ent.reduce(function(m, e){ return e && typeof e === 'object' && typeof e.at === 'number' && (!m || e.at < m) ? e.at : m; }, null); // older entries are plain ids (no time)
      if(!firstV || !firstP || firstP <= firstV) pOk++;   // no timestamp (older entries): a plan existed
    });
    var complete = function(v){ return ((v.doctorIds && v.doctorIds.length) || v.doctorId) && ((v.products && v.products.length) || v.orderTaken || v.noOrderReason || (v.notes && v.notes.trim())); };
    var rOk = led.filter(complete).length;
    var planPct = pN ? pOk / pN : null, repPct = led.length ? rOk / led.length : null;
    items.discipline = { score: planPct == null && repPct == null ? null : clamp(((planPct == null ? repPct : planPct) + (repPct == null ? planPct : repPct)) / 2),
      value: (planPct == null ? '—' : Math.round(planPct * 100) + '% days planned before the first visit') + ' · ' + (repPct == null ? '—' : Math.round(repPct * 100) + '% complete visit reports'),
      target: '100% / 100%', detail: (led.length - rOk) + ' report(s) missing doctors met or outcome' };
    // 4 doctors seen (unique) and decision makers known in key accounts
    var docs = {}; field.forEach(function(v){ (v.doctorIds && v.doctorIds.length ? v.doctorIds : (v.doctorId ? [v.doctorId] : [])).forEach(function(id){ docs[v.clinicId + '|' + id] = 1; }); });
    var met = Object.keys(docs).length, metT = Math.max(1, Math.round(S.doctorsPerMonth * share));
    var keyAcc = clinics.filter(function(c){ return c.rep === rep && c.cls === 'A'; });
    var withDm = keyAcc.filter(function(c){ return (c.doctors || []).some(function(x){ return x.influence === 'decider'; }); });
    items.doctors = { score: !field.length ? null : keyAcc.length ? clamp(0.6 * Math.min(1, met / metT) + 0.4 * withDm.length / keyAcc.length) : clamp(Math.min(1, met / metT)),
      value: met + ' doctors met · decision maker known in ' + withDm.length + ' of ' + keyAcc.length + ' A accounts', target: metT + ' doctors in the period; 100% decision makers',
      detail: keyAcc.filter(function(c){ return withDm.indexOf(c) < 0; }).map(function(c){ return c.name; }).slice(0, 6).join(', '),
      n: { met: met, goal: metT, deciders: withDm.length, keyAccounts: keyAcc.length } };
    // 5 discount: every invoice within its limit (A account / open day / others)
    // the same invoices as the deck's price page: a sample (an all-free document) is not a discount
    var invs = clinicInvoices(mine, [rep], from, to, byId, S);
    var over = invs.filter(function(i){ return !i.within; });
    var gT = invs.reduce(function(a, i){ return a + i.gross; }, 0), nT = invs.reduce(function(a, i){ return a + i.net; }, 0);
    items.discount = { score: invs.length ? clamp(1 - over.length / invs.length) : null,
      value: invs.length ? 'average ' + (gT > 0 ? ((gT - nT) / gT * 100).toFixed(1) : '0') + '% · ' + over.length + ' of ' + invs.length + ' invoices over the limit' : 'no invoices',
      target: 'A ≤ ' + S.discountA + '% · others ≤ ' + S.discountOther + '% · open days ≤ ' + S.discountOpenDay + '%',
      detail: over.slice(0, 5).map(function(i){ return i.doc + ' ' + i.account + ' ' + i.pct.toFixed(0) + '% (limit ' + i.limit + '%)'; }).join('; '), over: over };
    // 6 problems: escalations (a client went to someone else in the company) and returns
    var esc = events.filter(function(e){ return e && e.kind === 'issue' && e.type === 'escalation' && e.rep === rep && String(e.at || '').slice(0, 10) >= from && String(e.at || '').slice(0, 10) <= to; });
    var sold = mine.reduce(function(a, x){ return a + (x.r.type !== 'return' && x.r.net > 0 ? x.r.net : 0); }, 0);
    var ret = mine.reduce(function(a, x){ return a + (x.r.type === 'return' ? Math.abs(x.r.net) : 0); }, 0);
    var retPct = sold > 0 ? ret / sold : 0;
    var escPart = Math.max(0, 1 - 0.25 * esc.length), retPart = sold > 0 ? (retPct <= S.returnsMax ? 1 : Math.max(0, 1 - (retPct - S.returnsMax) / S.returnsMax)) : null;
    items.issues = { score: retPart == null ? (esc.length ? clamp(escPart) : null) : clamp(0.5 * escPart + 0.5 * retPart),
      value: esc.length + ' escalation' + (esc.length === 1 ? '' : 's') + ' · returns ' + (retPct * 100).toFixed(1) + '% of sales', target: '0 escalations · returns ≤ ' + (S.returnsMax * 100) + '%',
      detail: esc.slice(0, 4).map(function(e){ return (byId[e.clinicId] || {}).name + ': ' + (e.text || ''); }).join('; ') };
    // 7 prescriptions: My Fatoorah sales of this person vs the same days last month
    var rxNow = 0, rxPrev = 0, pf = addMonthsStr(from, -1), pt = addMonthsStr(to, -1);
    var rxOf = function(x){ return x.rep === rep && /my fatoorah/i.test(x.r.customer || ''); };
    erpRowsIn(rows, from, to).forEach(function(x){ if(rxOf(x)) rxNow += x.r.net; });
    erpRowsIn(rows, pf, pt).forEach(function(x){ if(rxOf(x) && !(x.r.date >= from && x.r.date <= to)) rxPrev += x.r.net; });
    var g = rxPrev > 0 ? (rxNow - rxPrev) / rxPrev : null;
    items.rx = { score: g == null ? (rxNow > 0 ? 1 : null) : clamp(0.5 + g / (2 * S.rxGrowth)),
      value: 'KD ' + groupThousands(String(Math.round(rxNow))) + (g == null ? '' : ' · ' + (g >= 0 ? '+' : '') + Math.round(g * 100) + '% on the same days last month'), target: '+' + Math.round(S.rxGrowth * 100) + '% a month', detail: '' };
    // 8 government accounts: every one visited every week
    var gov = clinics.filter(function(c){ return c.cls !== 'Closed' && isGovClinic(c) && (c.rep === rep || (c.sharedWith || []).indexOf(rep) >= 0); });
    var weeks = [], w0 = getWeekDates(from)[0];
    for(var ws = w0; ws <= to; ws = addDaysStr(ws, 7)){ var a = ws < from ? from : ws, b = addDaysStr(ws, 6) > to ? to : addDaysStr(ws, 6);
      var seen = gov.filter(function(c){ return field.some(function(v){ return v.clinicId === c.id && v.date >= a && v.date <= b; }); });
      weeks.push({ from: a, to: b, seen: seen.length, missing: gov.filter(function(c){ return seen.indexOf(c) < 0; }).map(function(c){ return c.name; }) }); }
    var cov = gov.length && weeks.length ? weeks.reduce(function(s2, w){ return s2 + w.seen / gov.length; }, 0) / weeks.length : null;
    var lastW = weeks[weeks.length - 1];
    items.gov = { score: cov, value: gov.length ? Math.round(cov * 100) + '% of ' + gov.length + ' government accounts visited per week' : 'no government accounts assigned',
      target: '100% every week', detail: lastW && lastW.missing.length ? 'this week still to visit: ' + lastW.missing.slice(0, 6).join(', ') : '' };
    // 9 new business: products bought by an account for the first time, and new accounts
    // opts.wins: the same range's wins a caller already worked out from these very lines and clinics (monthlyTrend: one
    // per month for every person, v126 speed) — else worked out here
    var wg = opts.wins, w = wg && wg.rows === rows && wg.from === from && wg.to === to && wg.clinics === clinics && wg.w ? wg.w : erpWinsInRange(rows, from, to, clinics);
    var pl = w.placements.filter(function(x){ return x.rep === rep; }), na = w.newAccounts.filter(function(x){ return x.rep === rep; });
    var plT = Math.max(1, Math.round(S.newProducts * share)), naT = Math.max(1, Math.round(S.newAccounts * share));
    items.newbiz = { score: clamp(0.5 * Math.min(1, pl.length / plT) + 0.5 * Math.min(1, na.length / naT)),
      value: pl.length + ' new product placement' + (pl.length === 1 ? '' : 's') + ' · ' + na.length + ' new account' + (na.length === 1 ? '' : 's'), target: plT + ' placements · ' + naT + ' new accounts',
      detail: pl.slice(0, 3).map(function(x){ return x.product + ' @ ' + x.account; }).concat(na.slice(0, 2).map(function(x){ return 'new: ' + x.account; })).join('; '),
      n: { placements: pl.length, placementsGoal: plT, accounts: na.length, accountsGoal: naT } };
    // 10 answering clients on time: requests closed within the agreed hours
    var reqs = events.filter(function(e){ return e && e.kind === 'issue' && e.type === 'request' && e.rep === rep && String(e.at || '').slice(0, 10) >= from && String(e.at || '').slice(0, 10) <= to; });
    var lim = S.responseHours * 3600000, nowMs = opts.nowMs || Date.now(), onTime = 0, late = 0, open = 0;
    reqs.forEach(function(e){ var t0 = Date.parse(e.at), t1 = e.resolvedAt ? Date.parse(e.resolvedAt) : null;
      if(t1 != null) (t1 - t0 <= lim ? onTime++ : late++); else if(requestOpenLate(e, lim, nowMs)) late++; else open++; });
    items.response = { score: onTime + late ? onTime / (onTime + late) : null, value: reqs.length ? onTime + ' of ' + (onTime + late) + ' answered within ' + S.responseHours + 'h' + (open ? ' · ' + open + ' open' : '') : 'no client requests logged',
      target: '100% within ' + S.responseHours + 'h', detail: '' };
    // stands: tracked, no target
    var stands = events.filter(function(e){ return e && e.kind === 'stand' && e.rep === rep && !e.removed; });
    var checked = stands.filter(function(e){ return (e.checks || []).some(function(c2){ return c2 >= from && c2 <= to; }) || (String(e.at || '').slice(0, 10) >= from && String(e.at || '').slice(0, 10) <= to); });
    // n: the numbers behind the words, for a screen that shows them (the main screen) — the same figures as `value` and `target`
    var list = KPI_ITEMS.map(function(it){ var x = items[it[0]]; return { key: it[0], label: it[1], weight: it[2], score: x.score, value: x.value, target: x.target, detail: x.detail || '', over: x.over, n: x.n || null }; });
    var wSum = list.reduce(function(a2, x){ return a2 + (x.score == null ? 0 : x.weight); }, 0);
    var total = wSum ? Math.round(list.reduce(function(a2, x){ return a2 + (x.score == null ? 0 : x.score * x.weight); }, 0) / wSum * 100) : null;
    return { rep: rep, from: from, to: to, workdays: wd, total: total, items: list, stands: { active: stands.length, checked: checked.length } };
  }
  // A client request still open is late once more than the agreed hours have passed since it was logged — the KPI
  // scorecard's rule (measure 10, "answering clients on time"), and the alerts center's (its request alert): one rule.
  function requestOpenLate(e, limMs, nowMs){ var t0 = Date.parse(e && e.at); return !!e && !e.resolvedAt && t0 > 0 && nowMs - t0 > limMs; }
  function addMonthsStr(d, n){ var x = new Date(d + 'T00:00:00'), day = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() + n); var last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); x.setDate(Math.min(day, last)); return localDateStr(x); }
  // ---- WEEKLY MANAGEMENT UPDATE (the Thursday deck) ----
  // Everything the deck shows, from the same data and the same rules as the
  // rest of the app: ERP lines credited by erpRowRep, month figures from
  // monthAchievement as of the week's last day, visits as logged. Pure.
  // opts: { end: 'YYYY-MM-DD' (last day of the week shown), reps: [...] }
  // The clinic invoices of some people in [a, b] — channel accounts, returns
  // and internal moves left out; free goods inside a deal count as discount —
  // each with its discount and the limit that applies to it (the supervisor's
  // KPI settings: A clinics, others, open days). Pure.
  function clinicInvoices(rows, reps, a, b, byId, KS){
    var inv = {};
    erpRowsIn(rows, a, b, true).forEach(function(x){ var r = x.r; if(!x.rep || reps.indexOf(x.rep) < 0 || x.channel || r.type === 'return' || (!x.clinicId && isInternalAccount(r.customer))) return; // (the lines of [a, b] in the list's order — its own test, loose)
      var i = inv[r.doc] || (inv[r.doc] = { doc: r.doc, date: r.date, rep: x.rep, clinicId: x.clinicId, account: x.clinicId && byId[x.clinicId] ? byId[x.clinicId].name : String(r.customer || '').trim(), gross: 0, net: 0 });
      i.gross += Number(r.gross) || 0; i.net += Number(r.net) || 0; });
    var list = Object.keys(inv).map(function(k){ return inv[k]; }).filter(function(i){ return i.gross > 0 && i.net > 0; });
    list.forEach(function(i){ i.gross = Math.round(i.gross * 1000) / 1000; i.net = Math.round(i.net * 1000) / 1000;
      i.pct = Math.round((i.gross - i.net) / i.gross * 1000) / 10; var c = i.clinicId && byId[i.clinicId];
      i.limit = (KS.openDays || []).indexOf(i.date) >= 0 ? KS.discountOpenDay : (c && c.cls === 'A' ? KS.discountA : KS.discountOther);
      i.within = i.pct <= i.limit + 0.05; });
    return list.sort(function(x, y){ return x.date < y.date ? -1 : x.date > y.date ? 1 : (x.doc < y.doc ? -1 : 1); });
  }
  // The gross-weighted discount of a list of clinic invoices and the share
  // within their limits; `over` names the ones above. Pure.
  function discountSummary(list){
    var g = list.reduce(function(t, i){ return t + i.gross; }, 0), n = list.reduce(function(t, i){ return t + i.net; }, 0);
    var within = list.filter(function(i){ return i.within; });
    return { invoices: list.length, within: within.length, gross: Math.round(g * 1000) / 1000, net: Math.round(n * 1000) / 1000, discount: g > 0 ? Math.round((g - n) / g * 1000) / 10 : null,
      withinLimit: list.length ? within.length / list.length : null, over: list.filter(function(i){ return !i.within; }).map(function(i){ return { doc: i.doc, date: i.date, rep: i.rep, account: i.account, pct: i.pct, limit: i.limit, gross: i.gross, net: i.net }; }) };
  }
  function weeklyReport(data, opts){
    var reps = (opts && opts.reps) || [];
    var KS = {}; Object.keys(KPI_DEFAULTS).forEach(function(k){ KS[k] = KPI_DEFAULTS[k]; });
    Object.keys((opts && opts.settings) || {}).forEach(function(k){ if(opts.settings[k] != null && opts.settings[k] !== '') KS[k] = opts.settings[k]; });
    var end = (opts && opts.end) || data.today;
    if(end > data.today) end = data.today;
    var from = getWeekDates(end)[0], to = end;                       // Sunday → the chosen day
    var pFrom = addDaysStr(from, -7), pTo = addDaysStr(to, -7);      // the same days a week earlier
    var mStart = to.slice(0, 7) + '-01';
    var d2 = {}; for(var k in data) d2[k] = data[k]; d2.today = to;   // month figures as of the week's end
    var es = data.erpSales, clinics = data.clinics || [];
    var byId = {}; clinics.forEach(function(c){ byId[c.id] = c; });
    var rows = erpAttributedRows(data);
    // Margin: the team's clinic invoices in a range (free goods inside a deal
    // count as discount; an all-free document is a sample, not a sale), the
    // gross-weighted discount and the share of invoices within their limit.
    var discountIn = function(a, b){ return discountSummary(clinicInvoices(rows, reps, a, b, byId, KS)); };
    var covered = function(a, b){ return erpPeriodsOf(es).some(function(p){ return p.to >= a && p.from <= b; }); };
    // a range counts for a person only when a file carrying that person's
    // salesman covers it (a file exported for one salesman says nothing of the others)
    var carries = function(p, rep){ return !p.repMap || !Object.keys(p.repMap).length || Object.keys(p.repMap).some(function(sm){ return p.repMap[sm] === rep; }); };
    var repCovered = function(a, b, rep){ return erpPeriodsOf(es).some(function(p){ return p.to >= a && p.from <= b && carries(p, rep); }); };
    // every day of [a, b] inside the files carrying this person's salesman (a
    // file starting on 1 Oct does not cover the week of 27 Sep – 3 Oct)
    var repCoveredFull = function(a, b, rep){
      var ps = erpPeriodsOf(es).filter(function(p){ return carries(p, rep) && p.to >= a && p.from <= b; })
        .sort(function(x, y){ return x.from < y.from ? -1 : x.from > y.from ? 1 : 0; });
      var cur = a;
      for(var i = 0; i < ps.length; i++){ if(ps[i].from > cur) return false; if(ps[i].to >= cur) cur = addDaysStr(ps[i].to, 1); if(cur > b) return true; }
      return cur > b;
    };
    // the last day of the week the sales files reach (null: no file for the week)
    var salesTo = erpPeriodsOf(es).reduce(function(m, p){ if(!(p.to >= from && p.from <= to)) return m; var t = p.to > to ? to : p.to; return !m || t > m ? t : m; }, null);
    // (the lines of a range in the list's order — a line outside it added 0: v126 speed, part 4)
    var sum = function(a, b, rep){ return Math.round(erpRowsIn(rows, a, b).reduce(function(s, x){ return s + (x.rep && (!rep || x.rep === rep) ? x.r.net : 0); }, 0) * 1000) / 1000; };
    var earliest = rows.reduce(function(m, x){ return !m || x.r.date < m ? x.r.date : m; }, null);
    // "new account", "back after 60+ days" and "new product placed" can only be
    // claimed for a person whose own files cover the 4 weeks before the period
    var winsOk = function(rep, start){ return repCoveredFull(addDaysStr(start, -28), addDaysStr(start, -1), rep); };
    var keepWins = function(w, start){ var ok = {}; var f = function(x){ if(!(x.rep in ok)) ok[x.rep] = winsOk(x.rep, start); return ok[x.rep]; };
      w.newAccounts = w.newAccounts.filter(f); w.reactivated = w.reactivated.filter(f); w.placements = w.placements.filter(f); return w; };
    var winsR = keepWins(erpWinsInRange(rows, from, to, clinics), from), invoices = winsR.invoices;
    var winsBlocked = reps.filter(function(r){ return !winsOk(r, from); });
    var rnd = function(n){ return Math.round(n * 1000) / 1000; };
    // visits of the week (and the month, for account coverage)
    var vis = (data.visits || []).filter(function(v){ return v && v.date >= from && v.date <= to; });
    var visM = (data.visits || []).filter(function(v){ return v && v.date >= mStart && v.date <= to && isFieldVisit(v); });
    var perRep = {};
    reps.forEach(function(rep){
      var mine = vis.filter(function(v){ return repWasThere(v, rep); }), led = mine.filter(function(v){ return v.rep === rep; });
      var field = fieldVisitsOf(mine);
      var docs = {}, prods = {}, clin = {};
      field.forEach(function(v){ if(v.clinicId) clin[v.clinicId] = 1; (v.doctorIds && v.doctorIds.length ? v.doctorIds : (v.doctorId ? [v.doctorId] : [])).forEach(function(id){ docs[v.clinicId + '|' + id] = 1; }); (v.products || []).forEach(function(p){ prods[p] = 1; }); });
      var aAll = clinics.filter(function(c){ return c.rep === rep && c.cls === 'A'; });
      var aSeen = aAll.filter(function(c){ return visM.some(function(v){ return v.clinicId === c.id && repWasThere(v, rep); }); });
      var t = targetOf(data, rep, to.slice(0, 7));
      var ach = monthAchievement(rep, d2);
      var dim = getMonthDates(to).length, day = parseInt(to.slice(8, 10), 10);
      perRep[rep] = {
        week: sum(from, to, rep), prevWeek: sum(pFrom, pTo, rep),
        mtd: ach.amount, mtdSrc: ach.src, target: t.revenue > 0 ? t.revenue : null,
        pct: t.revenue > 0 ? ach.amount / t.revenue : null,
        pace: t.revenue > 0 && day > 0 ? ach.amount / day * dim / t.revenue : null,   // the straight-line projection (calendar days; A3 only)
        // the month's verdict by the one pace rule (paceOf, the Today card's): an even share of the target over the working
        // days (Sun–Thu) to the day her files reach — { state, pct, done, total }; none without a sales file
        paceRule: t.revenue > 0 && ach.basis === 'erp' && ach.asOf ? (function(w){ var P = paceOf(ach.amount, t.revenue, w.done, w.total); return P ? { state: P.state, pct: P.pct, done: w.done, total: w.total, asOf: ach.asOf } : null; })(monthWorkdays(to.slice(0, 7), ach.asOf)) : null,
        fieldVisits: field.length, logged: fieldVisitsOf(led).length, calls: mine.filter(function(v){ return v.callOnly; }).length,
        phoneOrders: mine.filter(function(v){ return v.orderOnly; }).length,
        joint: field.filter(function(v){ return visitWith(v).length > 0; }).length,
        clinics: Object.keys(clin).length, doctorsMet: Object.keys(docs).length, productsPresented: Object.keys(prods).length,
        followUps: led.filter(function(v){ return v.nextFollowUp; }).length,
        orders: led.filter(function(v){ return v.orderTaken; }).length,
        orderValue: rnd(led.reduce(function(s, v){ return s + (v.orderTaken ? (v.orderTotal || 0) : 0); }, 0)),
        photos: led.reduce(function(s, v){ return s + ((v.photos || []).length); }, 0),
        aVisited: aSeen.length, aTotal: aAll.length,
        aMissing: aAll.filter(function(c){ return aSeen.indexOf(c) < 0; }).map(function(c){ return c.name; }),
        aMissingIds: aAll.filter(function(c){ return aSeen.indexOf(c) < 0; }).map(function(c){ return c.id; }),
        invoices: invoices.filter(function(i){ return i.rep === rep; }).length,
        invoicesValue: invoices.filter(function(i){ return i.rep === rep && !i.internal && i.net > 0.0005; }).length,
        weekCovered: repCovered(from, to, rep),
        discountMtd: discountSummary(clinicInvoices(rows, [rep], mStart, to, byId, KS)),
        govSites: Object.keys(clin).filter(function(id){ return isGovClinic(byId[id]); }).map(function(id){ return byId[id].name; })
      };
    });
    // brands: this week (team) and month-to-date vs the DSR brand targets
    var bw = {}, bm = {}, bt = {};
    erpRowsIn(rows, from < mStart ? from : mStart, to).forEach(function(x){ if(!x.rep || reps.indexOf(x.rep) < 0) return; var b = normBrand(x.r.brand);
      if(x.r.date >= from && x.r.date <= to) bw[b] = (bw[b] || 0) + x.r.net;
      if(x.r.date >= mStart && x.r.date <= to) bm[b] = (bm[b] || 0) + x.r.net; });
    reps.forEach(function(rep){ var br = targetOf(data, rep, to.slice(0, 7)).brands || {}; Object.keys(br).forEach(function(b){ var n = normBrand(b); bt[n] = (bt[n] || 0) + br[b]; }); });
    var pmStart = addMonthsStr(mStart, -1), pmEnd = addDaysStr(mStart, -1), pmCov = covered(pmStart, pmEnd), bp = {};
    erpRowsIn(rows, pmStart, pmEnd, true).forEach(function(x){ if(!x.rep || reps.indexOf(x.rep) < 0) return; var b = normBrand(x.r.brand); bp[b] = (bp[b] || 0) + x.r.net; });
    var brands = Object.keys(bw).concat(Object.keys(bt)).filter(function(b, i, a){ return a.indexOf(b) === i; })
      .map(function(b){ return { brand: b, week: rnd(bw[b] || 0), mtd: rnd(bm[b] || 0), target: bt[b] ? rnd(bt[b]) : null, prevMonth: pmCov ? rnd(bp[b] || 0) : null }; })
      .sort(function(a, b){ return b.week - a.week || b.mtd - a.mtd; });
    // week by week this month (Sunday-start weeks, clipped to the month)
    var weeks = [], w0 = getWeekDates(mStart)[0];
    for(var ws = w0; ws <= to; ws = addDaysStr(ws, 7)){
      var a = ws < mStart ? mStart : ws, b = addDaysStr(ws, 6) > to ? to : addDaysStr(ws, 6);
      var row = { from: a, to: b, byRep: {} }; reps.forEach(function(rep){ row.byRep[rep] = sum(a, b, rep); }); weeks.push(row);
    }
    // next week: plans and follow-ups; a key account still due carries what it
    // bought in the two months before this one (any person, our files)
    var p2From = addMonthsStr(mStart, -2), p2To = addDaysStr(mStart, -1), kd2 = {};
    erpRowsIn(rows, p2From, p2To).forEach(function(x){ if(x.clinicId && !x.channel) kd2[x.clinicId] = (kd2[x.clinicId] || 0) + x.r.net; });
    var nFrom = addDaysStr(getWeekDates(to)[0], 7), nTo = addDaysStr(nFrom, 6), next = {};
    reps.forEach(function(rep){
      var planned = [];
      Object.keys(data.dayPlans || {}).forEach(function(dt){ if(dt < nFrom || dt > nTo) return; ((data.dayPlans[dt] || {})[rep] || []).forEach(function(e){ var id = typeof e === 'string' ? e : e.id; if(byId[id]) planned.push({ date: dt, clinic: byId[id].name }); }); });
      var fu = clinics.filter(function(c){ return c.rep === rep && c.cls !== 'Closed' && c.nextFollowUp && c.nextFollowUp >= nFrom && c.nextFollowUp <= nTo; }).map(function(c){ return { date: c.nextFollowUp, clinic: c.name }; });
      var plannedIds = {}; Object.keys(data.dayPlans || {}).forEach(function(dt){ if(dt < nFrom || dt > nTo) return; ((data.dayPlans[dt] || {})[rep] || []).forEach(function(e){ plannedIds[typeof e === 'string' ? e : e.id] = 1; }); });
      var aInfo = perRep[rep].aMissingIds.map(function(id){ return { clinicId: id, name: byId[id].name, kd: rnd(kd2[id] || 0), planned: !!plannedIds[id] }; })
        .sort(function(x, y){ return y.kd - x.kd || (x.name < y.name ? -1 : 1); });
      next[rep] = { planned: planned.sort(function(x, y){ return x.date < y.date ? -1 : 1; }), followUps: fu.sort(function(x, y){ return x.date < y.date ? -1 : 1; }), aMissing: perRep[rep].aMissing, aMissingInfo: aInfo };
    });
    // the last 8 weeks (this one to the chosen day, the others Sunday–Saturday):
    // the same measures week by week, so this week can be read against them
    var history = [];
    for(var hi = 7; hi >= 0; hi--){
      var hs = addDaysStr(from, -7 * hi), he = hi === 0 ? to : addDaysStr(hs, 6), hcov = covered(hs, he);
      var hw = erpWinsInRange(rows, hs, he, clinics), mineW = function(x){ return reps.indexOf(x.rep) >= 0; };
      var hv = (data.visits || []).filter(function(v){ return v && v.date >= hs && v.date <= he; }); hv = fieldVisitsOf(hv, reps);
      var hByRep = {}, hDocs = {};
      var hRepCov = {};
      reps.forEach(function(rep){ hRepCov[rep] = hi === 0 ? repCovered(hs, he, rep) : repCoveredFull(hs, he, rep);   // this week may be partial: it can only understate
        hByRep[rep] = hcov && hRepCov[rep] ? sum(hs, he, rep) : null;
        hv.forEach(function(v){ if(!repWasThere(v, rep)) return; (v.doctorIds && v.doctorIds.length ? v.doctorIds : (v.doctorId ? [v.doctorId] : [])).forEach(function(id){ hDocs[v.clinicId + '|' + id] = 1; }); }); });
      var hInv = hw.invoices.filter(function(i){ return mineW(i) && i.net > 0; }), hAcc = {};
      hInv.forEach(function(i){ if(!i.channel) hAcc[i.account] = 1; });
      var newOk = hcov && reps.some(function(r){ return winsOk(r, hs); }); keepWins(hw, hs);
      history.push({ from: hs, to: he, current: hi === 0, covered: hcov,
        sales: hcov ? rnd(reps.reduce(function(a, rep){ return a + (hByRep[rep] || 0); }, 0)) : null, byRep: hByRep,
        invoices: hcov ? hInv.length : null, accounts: hcov ? Object.keys(hAcc).length : null,
        placements: newOk ? hw.placements.filter(mineW).length : null, newAccounts: newOk ? hw.newAccounts.filter(mineW).length : null,
        reactivated: newOk ? hw.reactivated.filter(mineW).length : null, samples: hcov ? hw.samples.filter(mineW).length : null,
        fieldVisits: hv.length, doctorsMet: Object.keys(hDocs).length, discount: hcov ? discountIn(hs, he).discount : null, repCovered: hRepCov });
    }
    // the week's best-selling products (team, invoices with a value; internal
    // marketing moves excluded) and the photos taken on the week's visits
    var pAgg = Object.create(null);
    erpRowsIn(rows, from, to, true).forEach(function(x){ var r = x.r; if(!x.rep || reps.indexOf(x.rep) < 0 || !(r.net > 0) || r.type === 'return' || (!x.clinicId && isInternalAccount(r.customer))) return;
      var k = String(r.product || '').trim(); if(!k || NON_PRODUCT_RE.test(r.brand || '') || NON_PRODUCT_RE.test(k)) return;   // services (inspection fees, delivery) are not best sellers
      var a = pAgg[k] || (pAgg[k] = { product: k, brand: normBrand(r.brand), qty: 0, net: 0, accounts: Object.create(null) });
      a.qty += Number(r.qty) || 0; a.net += r.net; a.accounts[x.clinicId || r.customer] = 1; });
    var products = Object.keys(pAgg).map(function(k){ var a = pAgg[k]; return { product: a.product, brand: a.brand, qty: a.qty, net: rnd(a.net), accounts: Object.keys(a.accounts).length, accountKeys: Object.keys(a.accounts) }; })
      .sort(function(a, b){ return b.net - a.net; });
    var photos = [];
    vis.slice().sort(function(a, b){ return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).forEach(function(v){
      (v.photos || []).forEach(function(ph){ if(ph && ph.id) photos.push({ id: ph.id, thumb: ph.thumb || null, date: v.date, rep: v.rep, clinic: (byId[v.clinicId] || {}).name || '—' }); }); });
    // margin this week, against the earlier weeks
    var margin = discountIn(from, to);
    var prevD = history.filter(function(h){ return !h.current && h.discount != null; });
    var prevSum = prevD.length ? discountIn(prevD[0].from, addDaysStr(from, -1)) : null;
    margin.avgPrev = prevSum && prevSum.discount != null ? prevSum.discount : null; margin.prevWeeks = prevD.length;
    margin.limits = { A: KS.discountA, other: KS.discountOther, openDay: KS.discountOpenDay };
    // expansion: the territory, the clinics buying (last 90 days), new this
    // month, and clinics visited this week that are not buying yet (pipeline)
    var since90 = addDaysStr(to, -89), buying = {};
    rows.forEach(function(x){ if(x.clinicId && !x.channel && x.r.net > 0 && x.r.type !== 'return' && x.r.date >= since90 && x.r.date <= to) buying[x.clinicId] = 1; });
    var territory = clinics.filter(function(c){ return c.cls !== 'Closed' && (reps.indexOf(c.rep) >= 0 || (c.sharedWith || []).some(function(r){ return reps.indexOf(r) >= 0; })); });
    var mWins = keepWins(erpWinsInRange(rows, mStart, to, clinics), mStart), monthNewOk = reps.some(function(r){ return winsOk(r, mStart); });
    var pipe = Object.create(null);
    vis.forEach(function(v){ if(!isFieldVisit(v) || !v.clinicId || buying[v.clinicId] || !byId[v.clinicId]) return;
      var p = pipe[v.clinicId] || (pipe[v.clinicId] = { clinic: byId[v.clinicId].name, rep: v.rep, visits: 0, last: v.date }); p.visits++; if(v.date > p.last) p.last = v.date; });
    var expansion = { territory: territory.length, active: territory.filter(function(c){ return buying[c.id]; }).length,
      newThisMonth: monthNewOk ? mWins.newAccounts.filter(function(x){ return reps.indexOf(x.rep) >= 0; }).map(function(x){ return { account: x.account, rep: x.rep, date: x.date, net: x.net }; }) : null,
      placementsThisMonth: monthNewOk ? mWins.placements.filter(function(x){ return reps.indexOf(x.rep) >= 0; }).length : null,
      pipeline: Object.keys(pipe).map(function(k){ return pipe[k]; }).sort(function(a, b){ return b.visits - a.visits || (a.clinic < b.clinic ? -1 : 1); }) };
    // satisfaction signals: accounts that ordered again, requests answered in
    // time, escalations, returns, and the doctors' mood on the visits
    var firstBuy = {};
    rows.forEach(function(x){ if(!x.clinicId || x.channel || !(x.r.net > 0) || x.r.type === 'return') return; if(!firstBuy[x.clinicId] || x.r.date < firstBuy[x.clinicId]) firstBuy[x.clinicId] = x.r.date; });
    var repeatAcc = {};
    rows.forEach(function(x){ if(x.clinicId && !x.channel && x.r.net > 0 && x.r.type !== 'return' && x.r.date >= from && x.r.date <= to && reps.indexOf(x.rep) >= 0 && firstBuy[x.clinicId] < from) repeatAcc[x.clinicId] = byId[x.clinicId] ? byId[x.clinicId].name : x.clinicId; });
    var evW = (data.events || []).filter(function(e){ return e && e.kind === 'issue' && reps.indexOf(e.rep) >= 0 && String(e.at || '').slice(0, 10) >= from && String(e.at || '').slice(0, 10) <= to; });
    var reqs = evW.filter(function(e){ return e.type === 'request'; });
    var hrs = function(a, b){ return (new Date(String(b).replace(' ', 'T')).getTime() - new Date(String(a).replace(' ', 'T')).getTime()) / 3600000; };
    var retNet = 0, saleNet = 0;
    rows.forEach(function(x){ if(!x.rep || reps.indexOf(x.rep) < 0 || x.r.date < from || x.r.date > to) return; if(x.r.type === 'return' || x.r.net < 0) retNet += -x.r.net; else saleNet += x.r.net; });
    var moods = { pleased: 0, neutral: 0, concerned: 0 };
    vis.forEach(function(v){ if(v.mood && moods[v.mood] != null && reps.some(function(r){ return repWasThere(v, r); })) moods[v.mood]++; });
    var satisfaction = { repeatAccounts: Object.keys(repeatAcc).map(function(k){ return repeatAcc[k]; }).sort(),
      requests: reqs.length, answeredOnTime: reqs.filter(function(e){ return e.resolvedAt && hrs(e.at, e.resolvedAt) <= KS.responseHours; }).length, open: reqs.filter(function(e){ return !e.resolvedAt; }).length,
      escalations: evW.filter(function(e){ return e.type === 'escalation'; }).length,
      returnsPct: saleNet > 0 ? Math.round(retNet / saleNet * 1000) / 10 : null, moods: moods };
    var team = { week: sum(from, to), prevWeek: sum(pFrom, pTo), mtd: 0, target: 0 };
    // team field counts are DISTINCT: a clinic on a day, a doctor, a clinic, a product — once each
    var tClin = {}, tDocs = {}, tProds = {}, tFu = {};
    vis.forEach(function(v){ if(!isFieldVisit(v) || !reps.some(function(r){ return repWasThere(v, r); })) return;
      if(v.clinicId) tClin[v.clinicId] = 1; (v.products || []).forEach(function(pid){ tProds[pid] = 1; });
      (v.doctorIds && v.doctorIds.length ? v.doctorIds : (v.doctorId ? [v.doctorId] : [])).forEach(function(id){ tDocs[v.clinicId + '|' + id] = 1; });
      if(v.nextFollowUp && reps.indexOf(v.rep) >= 0) tFu[v.clinicId] = 1; });
    team.fieldVisits = fieldVisitsOf(vis, reps).length; team.clinics = Object.keys(tClin).length; team.doctorsMet = Object.keys(tDocs).length;
    team.productsPresented = Object.keys(tProds).length; team.followUpClinics = Object.keys(tFu).length;
    reps.forEach(function(rep){ team.mtd += perRep[rep].mtd; if(perRep[rep].target) team.target += perRep[rep].target; });
    team.week = rnd(reps.reduce(function(s, rep){ return s + perRep[rep].week; }, 0));
    team.prevWeek = rnd(reps.reduce(function(s, rep){ return s + perRep[rep].prevWeek; }, 0));
    team.mtd = rnd(team.mtd); team.target = rnd(team.target);
    var govT = {}; vis.forEach(function(v){ if(isFieldVisit(v) && reps.some(function(r){ return repWasThere(v, r); }) && isGovClinic(byId[v.clinicId])) govT[byId[v.clinicId].name] = 1; });
    team.govSites = Object.keys(govT).sort();
    var mineX = function(x){ return reps.indexOf(x.rep) >= 0; };
    var custKeyOf = function(x){ return x.clinicId ? 'c:' + x.clinicId : 'n:' + String(x.r.customer || '').trim().toLowerCase(); };
    var nameOf = function(x){ return x.clinicId && byId[x.clinicId] ? byId[x.clinicId].name : String(x.r.customer || '').trim(); };
    // ---- the money page: where the week's KD came from (the parts add up to
    // team.week): accounts that bought before the week (their first-time
    // products inside), new accounts, channel accounts (My Fatoorah,
    // individual customers), internal moves, returns
    var newKeys = {}, plKeys = {};
    winsR.newAccounts.filter(mineX).forEach(function(x){ newKeys[x.key] = 1; });
    winsR.placements.filter(mineX).forEach(function(x){ plKeys[x.key + '|' + String(x.product || '').toLowerCase()] = 1; });
    var mx = { existing: 0, firstTime: 0, newAccounts: 0, channel: 0, other: 0, returns: 0 }, accNet = {};
    rows.forEach(function(x){ var r = x.r; if(!x.rep || !mineX(x) || r.date < from || r.date > to) return;
      var net = Number(r.net) || 0, k = custKeyOf(x);
      if(r.type === 'return' || net < 0){ mx.returns += net; return; }
      if(x.channel) mx.channel += net;
      else if(!x.clinicId && isInternalAccount(r.customer)) mx.other += net;
      else { if(newKeys[k]) mx.newAccounts += net; else { mx.existing += net; if(plKeys[k + '|' + String(r.product || '').toLowerCase()]) mx.firstTime += net; }
        accNet[nameOf(x)] = (accNet[nameOf(x)] || 0) + net; } });
    var invW = winsR.invoices.filter(function(i){ return mineX(i) && !i.internal; });
    var withValue = invW.filter(function(i){ return i.net > 0.0005; }), negDocs = invW.filter(function(i){ return i.net < -0.0005; }), zeroDocs = invW.filter(function(i){ return Math.abs(i.net) <= 0.0005; });
    var sampDocs = {}; winsR.samples.filter(mineX).forEach(function(x){ sampDocs[x.doc] = 1; });
    var uniq = function(a){ return a.filter(function(v, i){ return a.indexOf(v) === i; }); };
    var topAcc = Object.keys(accNet).sort(function(a, b){ return accNet[b] - accNet[a]; })[0];
    var mix = { existing: rnd(mx.existing), firstTime: rnd(mx.firstTime), newAccounts: rnd(mx.newAccounts), channel: rnd(mx.channel), other: rnd(mx.other), returns: rnd(mx.returns), total: team.week,
      invoices: withValue.length, withValue: rnd(withValue.reduce(function(t, i){ return t + i.net; }, 0)), zeroDocs: zeroDocs.length, returnDocs: negDocs.length,
      zeroSamples: zeroDocs.filter(function(i){ return sampDocs[i.doc]; }).length, zeroOther: zeroDocs.filter(function(i){ return !sampDocs[i.doc]; }).length,
      returnList: negDocs.map(function(i){ return { doc: i.doc, date: i.date, rep: i.rep, account: i.account, brands: i.brands, net: i.net }; }),
      returnsNet: rnd(negDocs.reduce(function(t, i){ return t + i.net; }, 0)),
      accounts: uniq(withValue.filter(function(i){ return !i.channel; }).map(function(i){ return i.account; })).length,
      channelAccounts: uniq(withValue.filter(function(i){ return i.channel; }).map(function(i){ return i.account; })).length,
      top: topAcc && team.week > 0 ? { account: topAcc, net: rnd(accNet[topAcc]), share: accNet[topAcc] / team.week } : null,
      topInvoice: withValue[0] && team.week > 0 ? { doc: withValue[0].doc, account: withValue[0].account, rep: withValue[0].rep, net: withValue[0].net, share: withValue[0].net / team.week, channel: !!withValue[0].channel, brands: withValue[0].brands } : null };
    // free goods: samples (all-free documents, at list price) and free lines
    // inside paid invoices (part of the deal: already in the discount)
    var sampW = winsR.samples.filter(mineX), dealW = winsR.deals.filter(mineX);
    var free = { samples: { docs: sampW.length, accounts: uniq(sampW.map(function(x){ return x.account; })), gross: rnd(sampW.reduce(function(t, x){ return t + x.gross; }, 0)), list: sampW },
      deals: { docs: dealW.length, lines: dealW.reduce(function(t, x){ return t + x.lines.length; }, 0), gross: rnd(dealW.reduce(function(t, x){ return t + x.gross; }, 0)), list: dealW } };
    // samples in the 8 weeks before this one: did the clinic buy that brand
    // within 30 days? (a follow-through, not proof that the sample caused it)
    var sFrom = addDaysStr(from, -56), sTo = addDaysStr(from, -1); if(earliest && earliest > sFrom) sFrom = earliest;
    var paidAll = {}; rows.forEach(function(x){ if(x.r.net > 0 && x.r.type !== 'return') paidAll[x.r.doc] = 1; });
    var sampled = {};
    rows.forEach(function(x){ var r = x.r; if(!x.rep || !mineX(x) || x.channel || r.date < sFrom || r.date > sTo || (!x.clinicId && isInternalAccount(r.customer)) || !isFocRow(r) || paidAll[r.doc]) return;
      var key = custKeyOf(x) + '|' + normBrand(r.brand); if(!sampled[key] || r.date < sampled[key].date) sampled[key] = { date: r.date, account: nameOf(x), cust: custKeyOf(x), brand: normBrand(r.brand), kd: 0 }; });
    rows.forEach(function(x){ var r = x.r; if(x.channel || !(r.net > 0) || r.type === 'return') return; var sm = sampled[custKeyOf(x) + '|' + normBrand(r.brand)];
      if(sm && r.date > sm.date && r.date <= addDaysStr(sm.date, 30) && r.date <= to) sm.kd += r.net; });
    var sPairs = Object.keys(sampled).map(function(k){ var x = sampled[k]; x.kd = rnd(x.kd); return x; }).sort(function(a, b){ return a.date < b.date ? -1 : 1; });
    var sampleConversion = sFrom <= sTo && sPairs.length ? { from: sFrom, to: sTo, clinics: uniq(sPairs.map(function(x){ return x.cust; })).length,
      converted: uniq(sPairs.filter(function(x){ return x.kd > 0; }).map(function(x){ return x.cust; })).length, kd: rnd(sPairs.reduce(function(t, x){ return t + x.kd; }, 0)), list: sPairs } : null;
    // how much rests on one clinic: shares of the clinics' sales since the window start
    var since = earliest && earliest > since90 ? earliest : since90, cNet = {};
    rows.forEach(function(x){ if(!x.clinicId || x.channel || x.r.date < since || x.r.date > to) return; cNet[x.clinicId] = (cNet[x.clinicId] || 0) + x.r.net; });
    var cList = Object.keys(cNet).filter(function(id){ return cNet[id] > 0; }).sort(function(a, b){ return cNet[b] - cNet[a]; }), cTot = cList.reduce(function(t, id){ return t + cNet[id]; }, 0);
    expansion.since = since;
    expansion.spread = cTot > 0 ? { total: rnd(cTot), clinics: cList.length, top: { clinic: byId[cList[0]] ? byId[cList[0]].name : cList[0], net: rnd(cNet[cList[0]]), share: cNet[cList[0]] / cTot },
      top5: cList.slice(0, 5).reduce(function(t, id){ return t + cNet[id]; }, 0) / cTot } : null;
    expansion.pipeline.forEach(function(p){ var c = clinics.filter(function(c){ return c.name === p.clinic; })[0]; p.kind = isGovClinic(c) ? 'gov' : /pharmac|صيدل/i.test(p.clinic) ? 'pharmacy' : 'clinic'; });
    // last month's new accounts: did they order again, and for how much since
    var prevMonthNew = null;
    if(pmCov && reps.some(function(r){ return winsOk(r, pmStart); })){
      var pmW = keepWins(erpWinsInRange(rows, pmStart, pmEnd, clinics), pmStart);
      var pmList = pmW.newAccounts.filter(mineX).map(function(x){
        var later = rows.filter(function(y){ return !y.channel && custKeyOf(y) === x.key && y.r.date > x.date && y.r.date <= to; });
        var again = later.some(function(y){ return y.r.net > 0 && y.r.type !== 'return'; });
        return { account: x.account, rep: x.rep, first: x.date, firstNet: x.net, again: again, kdSince: rnd(later.reduce(function(t, y){ return t + y.r.net; }, 0)) }; });
      prevMonthNew = { month: pmStart.slice(0, 7), count: pmList.length, orderedAgain: pmList.filter(function(a){ return a.again; }).length,
        kdSince: rnd(pmList.filter(function(a){ return a.again; }).reduce(function(t, a){ return t + a.kdSince; }, 0)), accounts: pmList };
    }
    expansion.prevMonthNew = prevMonthNew;
    // orders taken in the field this week (as logged): invoiced since, or awaiting
    var fieldOrders = vis.filter(function(v){ return v.orderTaken && reps.indexOf(v.rep) >= 0 && !v.callOnly; }).map(function(v){
      var inv = rows.some(function(x){ return x.clinicId && x.clinicId === v.clinicId && x.r.net > 0 && x.r.type !== 'return' && x.r.date >= v.date; });
      return { date: v.date, rep: v.rep, clinic: (byId[v.clinicId] || {}).name || '—', clinicId: v.clinicId || null, value: rnd(v.orderTotal || 0), invoiced: inv }; });
    // the month's clinic sales (invoice lines, before returns) from clinics visited this month (visit → invoice)
    var visitedM = {}; visM.forEach(function(v){ if(reps.some(function(r){ return repWasThere(v, r); })) visitedM[v.clinicId] = 1; });
    var lnAll = 0, lnVis = 0, lnClin = {};
    rows.forEach(function(x){ if(!x.clinicId || x.channel || !x.rep || !mineX(x) || x.r.date < mStart || x.r.date > to || !(x.r.net > 0) || x.r.type === 'return') return; lnAll += x.r.net; if(visitedM[x.clinicId]){ lnVis += x.r.net; lnClin[x.clinicId] = 1; } });
    var linkage = lnAll > 0 ? { from: mStart, to: to, clinicNet: rnd(lnAll), visitedNet: rnd(lnVis), pct: lnVis / lnAll, clinics: Object.keys(lnClin).length } : null;
    // this week's plan (saved last week) against what was done, and the
    // follow-ups that fell due this week (the latest earlier visit sets each date)
    var pl0 = {};
    Object.keys(data.dayPlans || {}).forEach(function(dt){ if(dt < from || dt > to) return; reps.forEach(function(rep){ ((data.dayPlans[dt] || {})[rep] || []).forEach(function(e){ var id = typeof e === 'string' ? e : e.id; if(byId[id]) pl0[rep + '|' + id] = { rep: rep, clinicId: id, date: dt }; }); }); });
    var plList = Object.keys(pl0).map(function(k){ var e = pl0[k]; e.clinic = byId[e.clinicId].name; e.done = vis.some(function(v){ return v.clinicId === e.clinicId && isFieldVisit(v) && repWasThere(v, e.rep); }); return e; });
    var lastV = {}; (data.visits || []).forEach(function(v){ if(!v || !v.clinicId || v.date >= from) return; if(!lastV[v.clinicId] || v.date > lastV[v.clinicId].date) lastV[v.clinicId] = v; });
    var fuList = Object.keys(lastV).filter(function(id){ var v = lastV[id]; return byId[id] && v.nextFollowUp && v.nextFollowUp >= from && v.nextFollowUp <= to && reps.some(function(r){ return repWasThere(v, r); }); })
      .map(function(id){ return { clinicId: id, clinic: byId[id].name, rep: lastV[id].rep, due: lastV[id].nextFollowUp, done: vis.some(function(v){ return v.clinicId === id; }) }; });
    var lastPlan = plList.length || fuList.length ? { planned: plList.length, plannedDone: plList.filter(function(e){ return e.done; }).length, followUps: fuList.length, followUpsDone: fuList.filter(function(e){ return e.done; }).length, plans: plList, followUpList: fuList } : null;
    // returns month to date
    var retM = 0, saleM = 0;
    rows.forEach(function(x){ if(!x.rep || !mineX(x) || x.r.date < mStart || x.r.date > to) return; if(x.r.type === 'return' || x.r.net < 0) retM += -x.r.net; else saleM += x.r.net; });
    satisfaction.returnsPctMtd = saleM > 0 ? Math.round(retM / saleM * 1000) / 10 : null;
    satisfaction.returnsKd = rnd(retNet); satisfaction.salesKd = rnd(saleNet);
    var marginMtd = discountIn(mStart, to);
    // before the meeting: what the supervisor should fix in the app first
    var checks = [];
    if(!covered(from, to)) checks.push({ key: 'no-file', level: 'warn', text: 'No ERP sales file covers this week yet — upload it first.', ar: 'لا يوجد ملف مبيعات ERP يغطي هذا الأسبوع بعد — ارفعه أولاً.' });
    if(!(team.target > 0)) checks.push({ key: 'no-target', level: 'warn', text: 'No DSR target for this month yet — the month pages will be left out.', ar: 'لا يوجد تارغت DSR لهذا الشهر بعد — ستُحذف صفحات الشهر من العرض.' });
    reps.forEach(function(rep){
      if(!next[rep].planned.length) checks.push({ key: 'no-plan:' + rep, level: 'warn', rep: rep, text: rep + ' has no visits planned for next week (' + nFrom + ' to ' + addDaysStr(nFrom, 4) + ').', ar: 'لا توجد زيارات مخططة لـ' + rep + ' في الأسبوع القادم (' + nFrom + ' إلى ' + addDaysStr(nFrom, 4) + ').' });
      var un = next[rep].aMissingInfo.filter(function(a){ return !a.planned; });
      if(un.length) checks.push({ key: 'a-unplanned:' + rep, level: 'info', rep: rep, text: rep + ': ' + un.length + ' key (A) account' + (un.length === 1 ? '' : 's') + ' not visited this month and not in next week\'s plan.', ar: rep + ': حسابات رئيسية (A) لم تُزر هذا الشهر وليست في خطة الأسبوع القادم: ' + un.length + '.' }); });
    var sampM = keepWins(erpWinsInRange(rows, mStart, to, clinics), mStart).samples.filter(mineX);
    sampM.forEach(function(sm){ var c = sm.clinicId && byId[sm.clinicId]; if(!c || c.cls !== 'A') return;
      if(!(data.visits || []).some(function(v){ return v && v.clinicId === c.id && v.date >= mStart && v.date <= to; }))
        checks.push({ key: 'sample-no-visit:' + c.id, level: 'warn', text: c.name + ': samples invoiced on ' + sm.date + ' (' + sm.doc + ') but no visit or call logged this month — log it, or it counts as a key account still to visit.', ar: c.name + ': عينات بتاريخ ' + sm.date + ' (' + sm.doc + ') دون زيارة أو مكالمة مسجلة هذا الشهر — سجّلها، وإلا ستُحسب حساباً رئيسياً لم يُزر.' }); });
    var moodN = satisfaction.moods.pleased + satisfaction.moods.neutral + satisfaction.moods.concerned;
    if(team.fieldVisits && !moodN) checks.push({ key: 'no-mood', level: 'info', text: 'No doctor mood was tapped on this week\'s visits.', ar: 'لم يُسجَّل رضا الطبيب في أي زيارة هذا الأسبوع.' });
    return {
      from: from, to: to, prevFrom: pFrom, prevTo: pTo, monthStart: mStart, nextFrom: nFrom, nextTo: nTo,
      salesCovered: covered(from, to), salesTo: salesTo, prevCovered: covered(pFrom, pTo), historyFrom: earliest, settings: KS,
      reps: reps, perRep: perRep, team: team, brands: brands, weeks: weeks, next: next, history: history, products: products, photos: photos, margin: margin, expansion: expansion, satisfaction: satisfaction,
      marginMtd: marginMtd, winsBlocked: winsBlocked, mix: mix, free: free, sampleConversion: sampleConversion, fieldOrders: fieldOrders, linkage: linkage, lastPlan: lastPlan, checks: checks,
      prevMonth: { from: pmStart, to: pmEnd, covered: pmCov }, prev2: { from: p2From, to: p2To },
      wins: winsR,
      visits: vis.slice().sort(function(a, b){ return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).map(function(v){
        return Object.assign({ date: v.date, rep: v.rep, withRep: visitWith(v)[0] || null, clinic: visitLabel(v, (byId[v.clinicId] || {}).name || '') || '—', type: v.callOnly ? 'call' : v.orderOnly ? 'phone order' : 'visit',
          doctors: (v.doctorIds && v.doctorIds.length ? v.doctorIds : (v.doctorId ? [v.doctorId] : [])).map(function(id){ var c = byId[v.clinicId]; var d = c && (c.doctors || []).find(function(x){ return x.id === id; }); return d ? d.name : null; }).filter(Boolean),
          products: (v.products || []).length, order: v.orderTaken ? rnd(v.orderTotal || 0) : 0, followUp: v.nextFollowUp || null }, visitRowExtras(v, (byId[v.clinicId] || {}).name || '')); })
    };
  }
  // One rep's DSR target for a month: the live target when it belongs to that
  // month (a target without a month is the current month's), otherwise the
  // copy kept in targets._history[month]; {} when the month has none.
  function targetOf(data, rep, m){
    var T = data.targets || {}, t = T[rep], h = ((T._history || {})[m] || {})[rep];
    if(t && t.month === m) return t;
    if(h) return h;
    if(t && !t.month && m === String(data.today || '').slice(0, 7)) return t;
    return {};
  }
  // ---- MONTH BY MONTH (progress against earlier months) ----
  // The last `months` months up to `end`, each with the same figures the app
  // shows for a month: achieved from monthAchievement as of the month's last
  // day (the running month: as of `end`), the month's own DSR target, the
  // achievement to the same day of the month (a fair comparison with a month
  // still running), field visits a working day, doctors met, new accounts and
  // first-time products, and the KPI total. Sales are null for a month no
  // sales file covers (never shown as a 0); new accounts are null for the
  // first month of the files (every account would look new); the KPI score is
  // null for a month the person logged no visit or call in. Leading months
  // with no data at all are dropped. Pure.
  function monthlyTrend(data, opts){
    opts = opts || {};
    // one shared pass of the lines for every month and person below (erpShare: each customer matched once, each
    // file's rows read once, one returns context) — the same lines each erpMtd read on its own (v126 speed: 2.5 s on a
    // slower phone with a heavy year); a caller's own pass of the same lists is used as it is
    if(!erpShareOf(data)){ var dShare = {}; for(var kS in data) dShare[kS] = data[kS]; dShare.erpShare = erpShare(data); data = dShare; }
    var reps = opts.reps || [], end = opts.end || data.today; if(end > data.today) end = data.today;
    var n = opts.months || 6, rows = opts.rows || erpAttributedRows(data), S = opts.settings || null;
    var clinics = data.clinics || [], es = data.erpSales, dayN = parseInt(end.slice(8, 10), 10);
    var earliest = rows.reduce(function(m, x){ return !m || x.r.date < m ? x.r.date : m; }, null);
    var rnd = function(x){ return Math.round(x * 1000) / 1000; };
    var out = [];
    for(var i = n - 1; i >= 0; i--){
      var m = addMonthsStr(end.slice(0, 7) + '-01', -i).slice(0, 7), from = m + '-01';
      var dates = getMonthDates(from), mEnd = dates[dates.length - 1], to = mEnd > end ? end : mEnd;
      var same = m + '-' + String(Math.min(dayN, dates.length)).padStart(2, '0'); if(same > to) same = to;
      var covered = erpPeriodsOf(es).some(function(p){ return p.to >= from && p.from <= to; });
      var d2 = {}; for(var k in data) d2[k] = data[k]; d2.today = to;
      var d3 = {}; for(var k3 in data) d3[k3] = data[k3]; d3.today = same;
      var mtd = erpMtd(d2), mtdSame = same === to ? mtd : erpMtd(d3), wins = erpWinsInRange(rows, from, to, clinics);
      var vis = (data.visits || []).filter(function(v){ return v && v.date >= from && v.date <= to && isFieldVisit(v); });
      var wd = 0; for(var dd = from; dd <= to; dd = addDaysStr(dd, 1)) if(isWorkday(dd)) wd++;
      var row = { month: m, from: from, to: to, partial: to < mEnd, sameTo: same, covered: covered, workdays: wd, byRep: {} };
      reps.forEach(function(rep){
        var ach = monthAchievement(rep, d2, mtd), t = targetOf(data, rep, m);
        var sales = covered && ach.basis === 'erp' && ach.asOf ? rnd(ach.amount) : null;   // a file without this rep's salesman says nothing about her
        var sameDays = sales == null ? null : rnd(same === to ? ach.amount : monthAchievement(rep, d3, mtdSame).amount);
        var mine = fieldVisitsOf(vis, rep), docs = {};
        mine.forEach(function(v){ (v.doctorIds && v.doctorIds.length ? v.doctorIds : (v.doctorId ? [v.doctorId] : [])).forEach(function(id){ docs[v.clinicId + '|' + id] = 1; }); });
        var newOk = covered && earliest && earliest <= addDaysStr(from, -28);   // a month of earlier invoices, or every account looks new
        var logged = (data.visits || []).some(function(v){ return v && v.date >= from && v.date <= to && repWasThere(v, rep); });
        row.byRep[rep] = {
          sales: sales, sameDays: sameDays, target: t.revenue > 0 ? t.revenue : null,
          pct: sales != null && t.revenue > 0 ? sales / t.revenue : null,
          fieldVisits: mine.length, perDay: wd ? Math.round(mine.length / wd * 10) / 10 : 0, doctorsMet: Object.keys(docs).length,
          newAccounts: newOk ? wins.newAccounts.filter(function(x){ return x.rep === rep; }).length : null,
          placements: newOk ? wins.placements.filter(function(x){ return x.rep === rep; }).length : null,
          kpi: S && logged ? kpiScorecard(data, { rep: rep, from: from, to: to, settings: S, rows: rows, wins: { rows: rows, from: from, to: to, clinics: clinics, w: wins },
            mtd: { today: to, erpSales: data.erpSales, clinics: data.clinics, erpMap: data.erpMap, map: mtd } }).total : null   // no visit or call logged that month: the app was not in use, no score
        };
      });
      var sumOf = function(f){ var any = false, s = 0; reps.forEach(function(r){ var v = row.byRep[r][f]; if(v != null){ any = true; s += v; } }); return any ? rnd(s) : null; };
      row.team = { sales: sumOf('sales'), sameDays: sumOf('sameDays'), target: sumOf('target'), fieldVisits: fieldVisitsOf(vis, reps).length, doctorsMet: sumOf('doctorsMet'),
        newAccounts: sumOf('newAccounts'), placements: sumOf('placements') };
      var withT = reps.filter(function(r){ return row.byRep[r].target && row.byRep[r].sales != null; });   // as teamAchievement: reps with a target only
      var tg = withT.reduce(function(a, r){ return a + row.byRep[r].target; }, 0), ts = withT.reduce(function(a, r){ return a + row.byRep[r].sales; }, 0);
      row.team.pct = tg > 0 ? ts / tg : null;
      out.push(row);
    }
    while(out.length > 1 && !out[0].covered && !out[0].team.fieldVisits) out.shift();
    return { end: end, months: out, reps: reps };
  }
  // ---- THE STORY'S TRUTH GATES (R1–R7 of the weekly deck) ----
  // Only a claim that passes these reaches the deck's main pages; everything
  // else stays in the appendix. Values are week rows oldest → newest (this
  // week last); null = the files cannot measure that week. Pure.
  var storyGate = {
    // R2: a rise needs +10% and +2 units (or +KD 100)
    rise: function(cur, prev, money){ if(cur == null || prev == null || !(cur > prev)) return false; var d = cur - prev; return (prev > 0 ? d / prev >= 0.10 : true) && d >= (money ? 100 : 2); },
    // R2: a % is printed only on a base of 10 units or KD 250
    pctOk: function(base, money){ return base != null && base >= (money ? 250 : 10); },
    // R3: best of N — strictly above every earlier measurable week, at least 3 of them, at least 2 above zero
    record: function(vals){ var cur = vals[vals.length - 1], prev = vals.slice(0, -1).filter(function(v){ return v != null; });
      return cur != null && cur > 0 && prev.length >= 3 && prev.filter(function(v){ return v > 0; }).length >= 2 && prev.every(function(v){ return cur > v; }); },
    // above the average of the earlier measurable weeks (at least 3), by 10%
    aboveAvg: function(vals, money){ var cur = vals[vals.length - 1], prev = vals.slice(0, -1).filter(function(v){ return v != null; });
      if(cur == null || prev.length < 3) return null; var avg = prev.reduce(function(a, v){ return a + v; }, 0) / prev.length;
      return avg > 0 && cur >= 1.1 * avg && cur - avg >= (money ? 100 : 2) ? avg : null; },
    // R2 (amended): "up from last week" only when this week is also at least
    // 1.1 × the average of the earlier measurable weeks (2 or more) and last
    // week was not below that average — never a rise from a weak week
    fairRise: function(vals, money){ var c = vals[vals.length - 1], p = vals.length > 1 ? vals[vals.length - 2] : null;
      if(!storyGate.rise(c, p, money)) return false; var prev = vals.slice(0, -1).filter(function(v){ return v != null; });
      if(prev.length < 2) return false; var avg = prev.reduce(function(a, v){ return a + v; }, 0) / prev.length; return c >= 1.1 * avg && p >= avg; },
    // R4: consecutive measurable weeks above zero, ending this week
    streak: function(vals){ var n = 0; for(var i = vals.length - 1; i >= 0; i--){ if(vals[i] == null || !(vals[i] > 0)) break; n++; } return n; },
    // R6: a brand target is material at KD 1,000 or 5% of the team target
    material: function(brandTarget, teamTarget){ return brandTarget >= 1000 || (teamTarget > 0 && brandTarget >= 0.05 * teamTarget); },
    // the rank of this week among the measurable weeks (1 = highest)
    rank: function(vals){ var cur = vals[vals.length - 1]; if(cur == null) return null; return 1 + vals.slice(0, -1).filter(function(v){ return v != null && v > cur; }).length; }
  };
  // R1: team sales week by week for the SAME people — those this week's files
  // carry; a week in which any of them is not fully covered is not measurable.
  function teamSalesLikeForLike(W){
    var H = W.history || [], cur = H[H.length - 1] || {}, prev = H.length > 1 ? H[H.length - 2] : null;
    var people = (W.reps || []).filter(function(r){ return cur.byRep && cur.byRep[r] != null && (!prev || (prev.byRep && prev.byRep[r] != null)); });
    return { people: people, values: H.map(function(h){ if(!people.length || people.some(function(r){ return h.byRep[r] == null; })) return null;
      return Math.round(people.reduce(function(a, r){ return a + h.byRep[r]; }, 0) * 1000) / 1000; }) };
  }
  // ---- THE WEEKLY STORY (what the management deck says, and in what order) ----
  // From weeklyReport's W: every TRUE positive item of the week, each with its
  // number, its words, its basis and an Arabic line for the speaker notes,
  // passed through the truth gates (R1 like for like, R2 rises, R3 records,
  // R4 streaks, R5 no ranking of people, R6 materiality, R7 the month, R8
  // samples are seeds, R9 distinct counts, R10 no zeros, R11 at most one
  // headline about the presenter, R12 one value per figure). The deck only
  // lays this out; weak measures go to `excluded` (the notes say where they
  // are in the appendix). Pure. opts: {presenter, brandName, trend (from
  // monthlyTrend), kpi {rep: kpiScorecard}, familyOf (for foldProducts)}.
  var STORY_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var STORY_MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var STORY_MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  // Arabic counted nouns: 1, 2, 3–10 and 11+ (and 0) take different forms
  // an amount said in Arabic (the speaker notes): the noun agrees with the last two digits — 5 دنانير, 12 ديناراً, 300 دينار
  function arDinar(n){ n = Math.round(Math.abs(Number(n) || 0)); var r = n % 100;
    return n === 1 ? 'دينار واحد' : n === 2 ? 'ديناران' : n.toLocaleString('en-US') + ' ' + (r >= 3 && r <= 10 ? 'دنانير' : r >= 11 ? 'ديناراً' : 'دينار'); }
  function arNum(n, one, two, few, many){ return n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? n + ' ' + few : n === 0 ? '0 ' + few : n + ' ' + many; }
  var STORY_KPI_AR = { sales: 'تحقيق المبيعات', visits: 'الزيارات اليومية', discipline: 'خطة اليوم وتقارير الزيارات', doctors: 'الأطباء وأصحاب القرار', discount: 'الخصم ضمن الحدود', issues: 'مشاكل أقل (تصعيدات، مرتجعات)', rx: 'نمو الوصفات (My Fatoorah)', gov: 'تغطية الجهات الحكومية أسبوعياً', newbiz: 'منتجات وعملاء جدد', response: 'الرد على العملاء في الموعد' };
  function weeklyStory(W, opts){
    opts = opts || {};
    var reps = W.reps || [], P = W.perRep || {}, H = W.history || [], cur = H[H.length - 1] || {}, prevW = H.length > 1 ? H[H.length - 2] : null;
    var presenter = opts.presenter || null, bn = opts.brandName || function(b){ return b; };
    var KS = W.settings || KPI_DEFAULTS;
    var dm = function(d){ return parseInt(d.slice(8, 10), 10) + ' ' + STORY_MONTHS[parseInt(d.slice(5, 7), 10) - 1]; };
    var range = function(a, b){ return dm(a) + ' – ' + dm(b); };
    var kd = function(n){ return 'KD ' + Math.round(n).toLocaleString('en-US'); };
    var num = function(n){ return Math.round(n).toLocaleString('en-US'); };
    var pl = function(n, one, many){ return n + ' ' + (n === 1 ? one : many); };
    var pct = function(x){ return Math.round(x * 100) + '%'; };
    var cut = function(t, n){ t = String(t == null ? '' : t); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
    var mIdx = parseInt(W.to.slice(5, 7), 10) - 1, mName = STORY_MONTHS_LONG[mIdx], mAr = STORY_MONTHS_AR[mIdx];
    var day = parseInt(W.to.slice(8, 10), 10), dim = getMonthDates(W.to).length;
    var wdays = 0; for(var dd = W.to.slice(0, 7) + '-01'; dd <= W.to; dd = addDaysStr(dd, 1)) if(isWorkday(dd)) wdays++;
    var lastWk = prevW ? range(prevW.from, prevW.to) : '';
    var items = [];
    var add = function(it){ it.score = it.score || 0; it.scope = it.scope || 'team'; it.text = it.text || (it.big ? it.big + ' — ' : '') + it.headline + (it.detail ? ': ' + it.detail : ''); items.push(it); return it; };
    // visit measures: weeks before the team logged anything in the app are not measurable
    var fromFirstUse = function(vals){ var i0 = -1; for(var i = 0; i < vals.length; i++){ if(vals[i] > 0){ i0 = i; break; } } return vals.map(function(v, i){ return i0 < 0 || i < i0 ? null : v; }); };
    var measured = function(vals){ return vals.filter(function(v){ return v != null; }).length; };
    // 1 · team sales, like for like (R1–R3)
    var tl = teamSalesLikeForLike(W), sv = tl.values, sCur = sv[sv.length - 1], sPrev = sv.length > 1 ? sv[sv.length - 2] : null;
    if(W.salesCovered && sCur != null && sCur > 0){
      var sAvg = storyGate.aboveAvg(sv, true);
      if(storyGate.record(sv)) add({ key: 'sales-record', kind: 'sales', big: kd(sCur), headline: 'Best sales week of the last ' + measured(sv) + ' weeks', detail: 'above every earlier week our sales files cover', basis: 'ERP invoices, the same people every week', icon: 'award', evidence: { values: sv, frame: 'record' }, score: 100,
        ar: 'أفضل أسبوع مبيعات في آخر ' + arNum(measured(sv), 'أسبوع', 'أسبوعين', 'أسابيع', 'أسبوعاً') + ': ' + arDinar(sCur) + '.' });
      else if(storyGate.fairRise(sv, true)) add({ key: 'sales-rise', kind: 'sales', big: kd(sCur), headline: 'Sales up on last week', detail: 'up from ' + kd(sPrev) + ' (' + lastWk + ')' + (storyGate.pctOk(sPrev, true) ? ', +' + pct((sCur - sPrev) / sPrev) : ''), basis: 'ERP invoices, the same people both weeks', icon: 'arrow-up', evidence: { values: sv, frame: 'rise' }, score: 90,
        ar: 'ارتفعت المبيعات إلى ' + arDinar(sCur) + ' مقابل ' + arDinar(sPrev) + ' في الأسبوع الماضي.' });
      else if(sAvg != null) add({ key: 'sales-avg', kind: 'sales', big: kd(sCur), headline: 'Above the average of the earlier weeks', detail: 'against an average of ' + kd(sAvg) + ' a week', basis: 'ERP invoices, the same people every week', icon: 'chart', evidence: { values: sv, frame: 'avg' }, score: 80,
        ar: 'مبيعات الأسبوع ' + arDinar(sCur) + '، فوق متوسط الأسابيع السابقة (' + num(sAvg) + ').' });
    }
    // 2 · the month (R7): past the target, or on pace after 6 working days
    var withT = reps.filter(function(r){ return P[r] && P[r].target > 0; });
    withT.forEach(function(r){ var p = P[r];
      if(p.pct >= 1) add({ key: 'target-past:' + r, kind: 'target', scope: 'rep', rep: r, big: pct(p.pct), headline: r + ' is past the ' + mName + ' target', detail: kd(p.mtd) + ' of ' + kd(p.target) + ' by ' + dm(W.to), basis: 'ERP month to date against the DSR target', icon: 'target', score: 95,
        ar: r + ': تجاوز مستهدف ' + mAr + ' — ' + num(p.mtd) + ' من ' + arDinar(p.target) + '.' });
      // "on pace to pass" = ahead of an even pace by the one pace rule (paceOf over the working days to the day her files
      // reach — the Today card's; until 17 Nov the calendar days to the week's end, which called a person "on pace to pass"
      // whom the Today card said was merely on pace)
      else if(wdays >= 6 && p.paceRule && p.paceRule.state === 'ahead') add({ key: 'target-pace:' + r, kind: 'target', scope: 'rep', rep: r, big: p.paceRule.pct + '%', headline: r + ' is on pace to pass the ' + mName + ' target', detail: kd(p.mtd) + ' of ' + kd(p.target) + ' by ' + dm(p.paceRule.asOf) + ' (working day ' + p.paceRule.done + ' of ' + p.paceRule.total + ')', basis: 'ahead of an even pace in working days to the ERP cut-off (Today card)', icon: 'target', score: 88,
        ar: r + ': على المسار لتجاوز مستهدف ' + mAr + ' — ' + num(p.mtd) + ' من ' + num(p.target) + ' حتى اليوم ' + parseInt(p.paceRule.asOf.slice(8, 10), 10) + '.' }); });
    var tMtd = withT.reduce(function(a, r){ return a + P[r].mtd; }, 0), tTgt = withT.reduce(function(a, r){ return a + P[r].target; }, 0);
    var teamPct = tTgt > 0 ? tMtd / tTgt : null, teamPace = teamPct != null && day > 0 ? teamPct / day * dim : null;   // (the straight-line projection: A3 only)
    // the team by the same rule, to the latest day the people's files reach (the Today card's Team line)
    var tCut = withT.reduce(function(m, r){ var q = P[r].paceRule; return q && (!m || q.asOf > m) ? q.asOf : m; }, null);
    var teamRule = tCut && tTgt > 0 ? (function(w){ var Q = paceOf(tMtd, tTgt, w.done, w.total); return Q ? { state: Q.state, pct: Q.pct, asOf: tCut } : null; })(monthWorkdays(W.to.slice(0, 7), tCut)) : null;
    if(teamPct != null && teamPct >= 1) add({ key: 'target-team-past', kind: 'target', big: pct(teamPct), headline: 'The team is past the ' + mName + ' target', detail: kd(tMtd) + ' of ' + kd(tTgt), basis: 'ERP month to date against the DSR targets', icon: 'target', score: 97, ar: 'تجاوز الفريق مستهدف ' + mAr + '.' });
    else if(teamRule && wdays >= 6 && teamRule.state === 'ahead') add({ key: 'target-team-pace', kind: 'target', big: teamRule.pct + '%', headline: 'The team is on pace to pass the ' + mName + ' target', detail: kd(tMtd) + ' of ' + kd(tTgt) + ' by ' + dm(tCut), basis: 'ahead of an even pace in working days to the ERP cut-off (Today card)', icon: 'target', score: 93, ar: 'الفريق على المسار لتجاوز مستهدف ' + mAr + '.' });
    // a closed month (days 1–10): KD AND % of target both up, for the same people
    var closed = null, closedRep = {};
    if(day <= 10 && opts.trend && opts.trend.months && opts.trend.months.length >= 3){
      var TM = opts.trend.months, mc = TM[TM.length - 2], mp = TM[TM.length - 3];
      var same = reps.filter(function(r){ return mc.byRep[r] && mp.byRep[r] && mc.byRep[r].sales != null && mp.byRep[r].sales != null && mc.byRep[r].target && mp.byRep[r].target; });
      var sum = function(m, f){ return same.reduce(function(a, r){ return a + m.byRep[r][f]; }, 0); };
      if(same.length){ var k1 = sum(mp, 'sales'), k2 = sum(mc, 'sales'), p1 = k1 / sum(mp, 'target'), p2 = k2 / sum(mc, 'target');
        if(k2 > k1 && p2 > p1) closed = { month: mc.month, prev: mp.month, kd: k2, kdPrev: k1, pct: p2, pctPrev: p1, people: same }; }
      reps.forEach(function(r){ var a = mp.byRep[r], b = mc.byRep[r]; if(a && b && a.sales != null && b.sales != null && a.pct != null && b.pct != null && b.sales > a.sales && b.pct > a.pct) closedRep[r] = { month: mc.month, kd: b.sales, kdPrev: a.sales, pct: b.pct, pctPrev: a.pct }; });
      if(closed){ var cmn = STORY_MONTHS_LONG[parseInt(closed.month.slice(5, 7), 10) - 1], pmn = STORY_MONTHS_LONG[parseInt(closed.prev.slice(5, 7), 10) - 1];
        add({ key: 'month-closed', kind: 'target', big: pct(closed.pct), headline: cmn + ' closed above ' + pmn, detail: kd(closed.kd) + ', ' + pct(closed.pct) + ' of target (' + pmn + ': ' + kd(closed.kdPrev) + ', ' + pct(closed.pctPrev) + ')', basis: 'ERP month totals against each month\'s own DSR target, the same people', icon: 'target', score: 70,
          ar: 'أقفلنا ' + STORY_MONTHS_AR[parseInt(closed.month.slice(5, 7), 10) - 1] + ' أعلى من الشهر الذي قبله قيمةً ونسبةً من المستهدف.' }); }
    }
    // 3 · new business (R8: samples are seeds, never wins)
    var mine = function(x){ return reps.indexOf(x.rep) >= 0; };
    var newOk = cur.newAccounts != null;
    var NA = newOk ? (W.wins.newAccounts || []).filter(mine) : [], RA = newOk ? (W.wins.reactivated || []).filter(mine) : [], PL = newOk ? (W.wins.placements || []).filter(mine) : [];
    var nWins = NA.length + RA.length + PL.length;
    if(nWins){
      var parts = [];
      if(NA.length) parts.push(NA.length === 1 ? 'a new account (' + cut(NA[0].account, 30) + ', first order ' + kd(NA[0].net) + ')' : NA.length + ' new accounts');
      if(RA.length) parts.push(RA.length === 1 ? cut(RA[0].account, 30) + ' ordering again after 60+ days' : RA.length + ' accounts ordering again after 60+ days');
      if(PL.length) parts.push(PL.length === 1 ? 'a first-time product in a clinic that already buys from us' : PL.length + ' first-time products in clinics that already buy from us');
      var detail = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0];
      add({ key: 'newbiz', kind: 'newbiz', big: String(nWins), headline: nWins === 1 ? 'business win this week' : 'business wins this week', detail: detail.charAt(0).toUpperCase() + detail.slice(1), basis: 'new = first order in our sales files, which start ' + dm(W.historyFrom || W.from), icon: 'sparkles', score: NA.length ? 86 : 76,
        ar: arNum(nWins, 'مكسب جديد واحد', 'مكسبان جديدان', 'مكاسب جديدة', 'مكسباً جديداً') + ' هذا الأسبوع' + (NA.length ? '، منها ' + (NA.length === 1 ? 'حساب جديد: ' + NA[0].account + ' بأول طلبية قيمتها ' + arDinar(NA[0].net) : arNum(NA.length, 'حساب جديد', 'حسابان جديدان', 'حسابات جديدة', 'حساباً جديداً')) : '') + (PL.length ? '، و' + arNum(PL.length, 'منتج يدخل العيادة لأول مرة', 'منتجان يدخلان العيادات لأول مرة', 'منتجات تدخل العيادات لأول مرة', 'منتجاً يدخل العيادات لأول مرة') : '') + '.' });
    }
    // 4 · field work: records, above the average, or a rise — visits and doctors met
    var fieldCands = [];
    [['fieldVisits', 'field visits', function(n){ return arNum(n, 'زيارة ميدانية واحدة', 'زيارتان ميدانيتان', 'زيارات ميدانية', 'زيارة ميدانية'); }, 'stethoscope'], ['doctorsMet', 'doctors and staff met', function(n){ return n + ' من الأطباء والطاقم قابلناهم'; }, 'users']].forEach(function(m){
      var vals = fromFirstUse(H.map(function(h){ return h[m[0]]; })), c = vals[vals.length - 1], p = vals.length > 1 ? vals[vals.length - 2] : null;
      if(!(c > 0)) return;
      var avg = storyGate.aboveAvg(vals), rk = storyGate.rank(vals);
      if(storyGate.record(vals)) fieldCands.push({ key: 'field-record:' + m[0], kind: 'field', big: String(c), headline: m[1] + ', the most in ' + measured(vals) + ' weeks', detail: 'more than any earlier week logged in the app', basis: 'a visit = one clinic on one day; each doctor counted once', icon: m[3], evidence: { values: vals, frame: 'record' }, score: 84, rank: rk, ar: m[2](c) + '، الأعلى في آخر ' + arNum(measured(vals), 'أسبوع', 'أسبوعين', 'أسابيع', 'أسبوعاً') + '.' });
      else if(storyGate.fairRise(vals, false)) fieldCands.push({ key: 'field-rise:' + m[0], kind: 'field', big: String(c), headline: m[1] + ', up from ' + p + ' last week', detail: (storyGate.pctOk(p, false) ? '+' + pct((c - p) / p) + ' on ' + lastWk : 'against ' + p + ' on ' + lastWk), basis: 'a visit = one clinic on one day; each doctor counted once', icon: m[3], evidence: { values: vals, frame: 'rise' }, score: 70, rank: rk, ar: m[2](c) + ' مقابل ' + p + ' في الأسبوع الماضي.' });
      else if(avg != null) fieldCands.push({ key: 'field-avg:' + m[0], kind: 'field', big: String(c), headline: m[1] + ', above the weekly average', detail: 'against an average of ' + Math.round(avg) + ' a week', basis: 'a visit = one clinic on one day; each doctor counted once', icon: m[3], evidence: { values: vals, frame: 'avg' }, score: 72, rank: rk, ar: m[2](c) + '، فوق متوسط الأسابيع السابقة.' });
    });
    fieldCands.sort(function(a, b){ return b.score - a.score || a.rank - b.rank; }).forEach(function(c, i){ if(i > 0) c.score -= 20; add(c); });
    // 5 · streaks (R4) — new accounts, back after 60+ days, new products
    var streaks = [], streakFrom = W.historyFrom ? addDaysStr(W.historyFrom, 90) : null;
    // R4 (amended): a week counts in a streak only with 90 days of files before it ("first" is not knowable sooner)
    var streakVals = function(f){ return H.map(function(h){ return streakFrom && h.from >= streakFrom ? h[f] : null; }); };
    [['placements', 'first-time products', 'منتجات تدخل العيادات لأول مرة'], ['newAccounts', 'a new account', 'حساب جديد'], ['reactivated', 'an account back after 60+ days', 'حساب عاد بعد 60 يوماً فأكثر']].forEach(function(m){
      var vals = streakVals(m[0]), n = storyGate.streak(vals);
      if(n >= 3) streaks.push(add({ key: 'streak:' + m[0], kind: 'streak', big: String(n), headline: 'weeks in a row with ' + m[1], detail: 'every week our files can measure' + (cur[m[0]] ? '; ' + cur[m[0]] + ' this week' : ''), basis: 'measurable weeks: ' + measured(vals) + ' of the last ' + vals.length, icon: 'refresh', evidence: { values: vals, frame: 'streak' }, score: n >= 4 ? 74 : 54, headlineOk: n >= 4, ar: arNum(n, 'أسبوع', 'أسبوعان متتاليان', 'أسابيع متتالية', 'أسبوعاً متتالياً') + ' فيها ' + m[2] + '.' }));
    });
    // 6 · brands at their month target: a headline only when material (R6)
    (W.brands || []).filter(function(b){ return b.target > 0 && b.mtd >= b.target; }).forEach(function(b){
      if(storyGate.material(b.target, tTgt)) add({ key: 'brand:' + b.brand, kind: 'brand', big: pct(b.mtd / b.target), headline: bn(b.brand) + ' past its ' + mName + ' target', detail: kd(b.mtd) + ' of ' + kd(b.target), basis: 'ERP month to date against the DSR brand target', icon: 'target', score: 78, ar: 'تجاوزت علامة ' + bn(b.brand) + ' مستهدف ' + mAr + ': ' + num(b.mtd) + ' من ' + num(b.target) + '.' });
      else add({ key: 'brand-small:' + b.brand, kind: 'brand-small', big: kd(b.mtd), headline: bn(b.brand) + ' past its ' + mName + ' target', detail: 'of a ' + kd(b.target) + ' target', basis: 'ERP month to date against the DSR brand target', icon: 'target', score: 40, headlineOk: false, ar: 'تجاوزت علامة ' + bn(b.brand) + ' مستهدفها الصغير (' + num(b.mtd) + ' من ' + num(b.target) + ').' });
    });
    // 7 · the week's largest clinic invoice (KD 250 or more)
    var bigInv = (W.wins.invoices || []).filter(function(i){ return mine(i) && !i.channel && !i.internal && i.net >= 250; }).sort(function(a, b){ return b.net - a.net; })[0];
    if(bigInv) add({ key: 'invoice:' + bigInv.doc, kind: 'invoice', scope: 'rep', rep: bigInv.rep, big: kd(bigInv.net), headline: 'the week\'s largest invoice', detail: cut(bigInv.account, 40) + ' · ' + bigInv.rep + ' · ' + dm(bigInv.date), proof: 'Invoice ' + bigInv.doc, basis: 'ERP invoice, net of discount', icon: 'file', score: 60, ar: 'أكبر فاتورة هذا الأسبوع ' + arDinar(bigInv.net) + ' لدى ' + bigInv.account + ' (' + bigInv.doc + ').' });
    // 8 · margin, loyalty, service, satisfaction (true only; never a zero)
    var mg = W.margin || {};
    if(mg.discount != null && mg.invoices >= 2 && mg.avgPrev != null && mg.discount <= mg.avgPrev - 1) add({ key: 'margin-kept', kind: 'margin', big: mg.discount + '%', headline: 'average discount, down from ' + mg.avgPrev + '%', detail: 'more of the list price kept on ' + pl(mg.invoices, 'clinic invoice', 'clinic invoices'), basis: 'gross-weighted; free goods inside a deal count as discount', icon: 'shield', score: 66, ar: 'انخفض متوسط الخصم إلى ' + mg.discount + '% مقابل ' + mg.avgPrev + '% في الأسابيع السابقة.' });
    if(mg.withinLimit === 1 && mg.invoices >= 3) add({ key: 'margin-within', kind: 'within', big: mg.invoices + ' of ' + mg.invoices, headline: 'invoices within the discount limits', detail: 'average discount ' + mg.discount + '% (limits: A clinics ' + (mg.limits || {}).A + '%, others ' + (mg.limits || {}).other + '%)', basis: 'the supervisor\'s KPI settings', icon: 'shield', score: 58, headlineOk: false, ar: 'جميع فواتير العيادات ضمن حدود الخصم، بمتوسط ' + mg.discount + '%.' });
    var sat = W.satisfaction || {};
    if((sat.repeatAccounts || []).length >= 2) add({ key: 'loyalty', kind: 'loyalty', big: String(sat.repeatAccounts.length), headline: 'clinics ordered again', detail: cut(sat.repeatAccounts.slice(0, 3).join(' · '), 60), basis: 'clinics with an earlier order in our files', icon: 'refresh', score: 56, headlineOk: false, ar: arNum(sat.repeatAccounts.length, 'عيادة واحدة كرّرت الشراء', 'عيادتان كرّرتا الشراء', 'عيادات كرّرت الشراء', 'عيادة كرّرت الشراء') + ' هذا الأسبوع.' });
    if(sat.requests >= 2 && sat.answeredOnTime === sat.requests) add({ key: 'service', kind: 'service', big: sat.requests + ' of ' + sat.requests, headline: 'client requests answered on time', detail: 'within ' + KS.responseHours + ' hours', basis: 'requests logged in the app', icon: 'chat', score: 50, headlineOk: false, ar: 'جميع طلبات العملاء (' + sat.requests + ') رُدّ عليها في موعدها.' });
    var moods = sat.moods || {}, rated = (moods.pleased || 0) + (moods.neutral || 0) + (moods.concerned || 0);
    if(rated >= 3 && moods.pleased / rated >= 0.6) add({ key: 'mood', kind: 'mood', big: moods.pleased + ' of ' + rated, headline: 'visits where the doctor was pleased', detail: 'as the rep recorded it on each visit', basis: 'the visit form\'s satisfaction tap', icon: 'star', score: 62, headlineOk: false, ar: 'زيارات مقيّمة: انطباع الطبيب إيجابي في ' + moods.pleased + ' من ' + rated + '.' });
    var seeds = (W.wins.samples || []).filter(mine), seedAcc = seeds.map(function(x){ return x.account; }).filter(function(a, i, l){ return l.indexOf(a) === i; });
    if(seeds.length) add({ key: 'seeds', kind: 'seeds', big: String(seedAcc.length), headline: seedAcc.length === 1 ? 'account given samples' : 'accounts given samples', detail: 'seeds: ' + cut(seedAcc.join(', '), 60), basis: 'documents with free goods only (a free line on a paid invoice is part of that deal)', icon: 'gift', score: 36, headlineOk: false, ar: 'صرفنا عينات لـ' + arNum(seedAcc.length, 'حساب واحد', 'حسابين', 'حسابات', 'حساباً') + '.' });
    var ex = W.expansion || {};
    if((ex.pipeline || []).length >= 2) add({ key: 'pipeline', kind: 'pipeline', big: String(ex.pipeline.length), headline: 'prospects visited', detail: 'no invoice in the last 90 days: ' + cut(ex.pipeline.slice(0, 3).map(function(x){ return x.clinic; }).join(', '), 60), basis: 'clinics visited this week with no invoice in 90 days', icon: 'compass', score: 46, headlineOk: false, ar: 'عملاء محتملون زرناهم هذا الأسبوع: ' + ex.pipeline.length + '.' });
    if(ex.newThisMonth && ex.newThisMonth.length >= 2) add({ key: 'new-month', kind: 'newclinics', big: String(ex.newThisMonth.length), headline: 'new accounts this month', detail: cut(ex.newThisMonth.map(function(x){ return x.account; }).join(', '), 60), basis: 'first order in our files', icon: 'building', score: 64, headlineOk: false, ar: 'حسابات جديدة منذ بداية الشهر: ' + ex.newThisMonth.length + '.' });
    var aT = reps.reduce(function(a, r){ return a + (P[r] ? P[r].aTotal : 0); }, 0), aV = reps.reduce(function(a, r){ return a + (P[r] ? P[r].aVisited : 0); }, 0);
    if(aT > 0 && aV === aT) add({ key: 'key-accounts', kind: 'keyaccounts', big: aV + ' of ' + aT, headline: 'key (A) accounts visited this month', detail: 'every one', basis: 'visits logged in the app', icon: 'check', score: 52, headlineOk: false, ar: 'زرنا جميع عيادات الفئة A هذا الشهر.' });
    // ---- the headline: three different kinds, at most one about the presenter (R11)
    var order = ['sales', 'target', 'newbiz', 'field', 'streak', 'brand', 'invoice', 'margin', 'newclinics', 'mood', 'loyalty', 'service'];
    var headline = [], presenterUsed = 0;
    order.forEach(function(k){
      if(headline.length >= 3) return;
      var c = items.filter(function(i){ return i.kind === k && i.headlineOk !== false; })
        .sort(function(a, b){ return b.score - a.score || ((a.rep === presenter) - (b.rep === presenter)); });
      for(var i = 0; i < c.length; i++){ if(c[i].scope === 'rep' && c[i].rep === presenter && presenterUsed >= 1) continue; headline.push(c[i]); if(c[i].rep === presenter) presenterUsed++; break; }
    });
    headline.sort(function(a, b){ return b.score - a.score; });
    var inHead = function(i){ return headline.indexOf(i) >= 0; };
    // ---- also this week: the rest of the true positives, strongest first
    var alsoKinds = ['seeds', 'loyalty', 'brand-small', 'margin', 'within', 'pipeline', 'service', 'mood', 'newclinics', 'keyaccounts', 'invoice', 'brand', 'target'];
    var also = items.filter(function(i){ return !inHead(i) && alsoKinds.indexOf(i.kind) >= 0; }).sort(function(a, b){ return b.score - a.score; }).slice(0, 8);
    // ---- the people: one signature and up to three facts each (R5: no ranking)
    var people = {};
    var most = function(f, r){ var v = P[r] ? P[r][f] : 0; return v > 0 && reps.every(function(o){ return o === r || !P[o] || P[o][f] < v; }); };
    reps.forEach(function(r){
      var p = P[r] || {}, c = [];
      items.forEach(function(i){ if(i.rep === r && (i.kind === 'target' || i.kind === 'invoice')) c.push({ kind: i.kind, big: i.big, line: i.kind === 'invoice' ? 'the week\'s largest invoice, at ' + cut(bigInv.account, 34) : i.headline.replace(r + ' ', '').replace(/^is /, ''), icon: i.icon, score: i.score, ar: i.ar }); });
      var rv = H.map(function(h){ return h.byRep ? h.byRep[r] : null; }), rc = rv[rv.length - 1], rp = rv.length > 1 ? rv[rv.length - 2] : null;
      if(W.salesCovered && rc > 0){
        if(storyGate.record(rv)) c.push({ kind: 'sales', big: kd(rc), line: 'best sales week of the last ' + measured(rv) + ' weeks', icon: 'award', score: 86, ar: r + ': أفضل أسبوع مبيعات في آخر ' + arNum(measured(rv), 'أسبوع', 'أسبوعين', 'أسابيع', 'أسبوعاً') + '.' });
        else if(storyGate.fairRise(rv, true)) c.push({ kind: 'sales', big: kd(rc), line: 'invoiced, up from ' + kd(rp) + ' last week', icon: 'arrow-up', score: 80, ar: r + ': ارتفاع المبيعات إلى ' + arDinar(rc) + ' مقابل ' + num(rp) + '.' });
      }
      NA.filter(function(x){ return x.rep === r; }).forEach(function(x){ c.push({ kind: 'new', big: kd(x.net), line: 'first order from a new account, ' + cut(x.account, 28), icon: 'building', score: 84, ar: 'حساب جديد: ' + x.account + ' بأول طلبية ' + arDinar(x.net) + '.' }); });
      RA.filter(function(x){ return x.rep === r; }).forEach(function(x){ c.push({ kind: 'back', big: '1', line: cut(x.account, 28) + ' ordering again after 60+ days', icon: 'refresh', score: 74, ar: x.account + ' عاد للشراء بعد 60 يوماً فأكثر.' }); });
      var myPl = PL.filter(function(x){ return x.rep === r; }), plKd = myPl.reduce(function(a, x){ return a + x.net; }, 0);
      if(myPl.length >= 2 || plKd >= 100) c.push({ kind: 'placements', big: String(myPl.length), line: myPl.length === 1 ? 'first-time product: ' + cut(myPl[0].product, 30) : 'products placed for the first time in clinics', icon: 'package', score: 66, ar: arNum(myPl.length, 'منتج يدخل العيادة لأول مرة', 'منتجان يدخلان العيادات لأول مرة', 'منتجات تدخل العيادات لأول مرة', 'منتجاً يدخل العيادات لأول مرة') + '.' });
      else if(myPl.length === 1) c.push({ kind: 'placements', big: kd(myPl[0].net), line: 'first-time product at ' + cut(myPl[0].account, 26), icon: 'package', score: 40, ar: 'منتج يدخل ' + myPl[0].account + ' لأول مرة.' });
      if(closedRep[r]){ var cr = closedRep[r]; c.push({ kind: 'month', big: pct(cr.pct), line: STORY_MONTHS_LONG[parseInt(cr.month.slice(5, 7), 10) - 1] + ' closed at ' + pct(cr.pct) + ', up from ' + pct(cr.pctPrev), icon: 'target', score: 62, ar: r + ': إقفال الشهر الماضي على ' + pct(cr.pct) + ' من المستهدف مقابل ' + pct(cr.pctPrev) + '، وبقيمة أعلى أيضاً.' }); }
      [['fieldVisits', 'field visits, the most on the team', 'stethoscope', 'زيارات ميدانية، الأكثر في الفريق'], ['doctorsMet', 'doctors and staff met, the most on the team', 'users', 'أطباء وطاقم قابلناهم، الأكثر في الفريق'], ['productsPresented', 'products presented, the most on the team', 'layers', 'منتجات عرضناها، الأكثر في الفريق'], ['followUps', 'follow-up dates set, the most on the team', 'calendar', 'مواعيد متابعة محددة، الأكثر في الفريق']].forEach(function(m, k){
        if(most(m[0], r) && p[m[0]] >= 3) c.push({ kind: 'most:' + m[0], big: String(p[m[0]]), line: m[1], icon: m[2], score: 50 - k, ar: m[3] + ': ' + p[m[0]] + '.' }); });
      if(p.logged >= 3 && p.followUps === p.logged) c.push({ kind: 'discipline', big: p.followUps + ' of ' + p.logged, line: 'visits logged with a follow-up date', icon: 'calendar', score: 44, ar: 'لكل زيارة مسجّلة موعد متابعة.' });
      var K = opts.kpi && opts.kpi[r];
      if(K && K.items) K.items.filter(function(it){ return it.score != null && it.score >= 0.85 && it.key !== 'sales'; }).sort(function(a, b){ return b.weight - a.weight || b.score - a.score; }).slice(0, 2).forEach(function(it){
        c.push({ kind: 'kpi:' + it.key, big: pct(it.score), line: it.label + ' (KPI, ' + range(K.from, K.to) + ')', icon: 'check', score: 38, ar: 'مؤشر «' + (STORY_KPI_AR[it.key] || it.label) + '» عند ' + pct(it.score) + '.' }); });
      if(p.fieldVisits > 0 && !c.some(function(x){ return x.kind === 'most:fieldVisits'; })) c.push({ kind: 'field', big: String(p.fieldVisits), line: (p.fieldVisits === 1 ? 'field visit' : 'field visits') + (p.doctorsMet ? ', ' + pl(p.doctorsMet, 'doctor', 'doctors') + ' met' : ''), icon: 'stethoscope', score: 30, ar: arNum(p.fieldVisits, 'زيارة ميدانية واحدة', 'زيارتان ميدانيتان', 'زيارات ميدانية', 'زيارة ميدانية') + '.' });
      c.sort(function(a, b){ return b.score - a.score; });
      var seen = {}, list = c.filter(function(x){ var k = x.kind.split(':')[0] === 'most' ? x.kind : x.kind; if(seen[k]) return false; seen[k] = 1; return true; });
      people[r] = list.length ? { signature: list[0], facts: list.slice(1, 4) } : null;
    });
    // ---- against the last 8 weeks: favourable frames only, one per measure
    var momentum = [];
    var mMeasures = [['sales', 'Sales', sv, true, 'المبيعات'], ['invoices', 'Invoices', H.map(function(h){ return h.invoices; }), false, 'الفواتير'], ['accounts', 'Clinic accounts invoiced', H.map(function(h){ return h.accounts; }), false, 'العيادات المفوترة'],
      ['placements', 'First-time products', H.map(function(h){ return h.placements; }), false, 'منتجات تدخل العيادات لأول مرة'], ['newAccounts', 'New accounts', H.map(function(h){ return h.newAccounts; }), false, 'حسابات جديدة'],
      ['fieldVisits', 'Field visits', fromFirstUse(H.map(function(h){ return h.fieldVisits; })), false, 'الزيارات الميدانية'], ['doctorsMet', 'Doctors and staff met', fromFirstUse(H.map(function(h){ return h.doctorsMet; })), false, 'الأطباء والطاقم']];
    var kdA = function(n){ return Math.round(n).toLocaleString('en-US') + ' د.ك'; };
    mMeasures.forEach(function(m){
      var vals = m[2], c = vals[vals.length - 1], p = vals.length > 1 ? vals[vals.length - 2] : null;
      if(m[0] === 'sales' && !W.salesCovered) return;
      var big = m[3] ? kd(c || 0) : String(c), bigAr = m[3] ? kdA(c || 0) : String(c), rk = storyGate.rank(vals);
      if(c > 0 && storyGate.record(vals)) momentum.push({ key: m[0], label: m[1], labelAr: m[4], big: big, bigAr: bigAr, chip: '★ best of ' + measured(vals) + ' weeks', chipAr: '★ الأفضل خلال ' + arNum(measured(vals), 'أسبوع', 'أسبوعين', 'أسابيع', 'أسبوعاً'), frame: 'record', values: vals, score: 4, rank: rk });
      else if(c > 0 && storyGate.aboveAvg(vals, m[3]) != null) momentum.push({ key: m[0], label: m[1], labelAr: m[4], big: big, bigAr: bigAr, chip: 'above the ' + (measured(vals) - 1) + '-week average', chipAr: 'فوق متوسط ' + arNum(measured(vals) - 1, 'الأسبوع السابق', 'الأسبوعين السابقين', 'أسابيع سابقة', 'أسبوعاً سابقاً'), frame: 'avg', values: vals, score: 3, rank: rk, avg: storyGate.aboveAvg(vals, m[3]) });
      else if(['placements', 'newAccounts'].indexOf(m[0]) >= 0 && storyGate.streak(streakVals(m[0])) >= 3){ var sk = storyGate.streak(streakVals(m[0])); momentum.push({ key: m[0], label: 'Weeks in a row with ' + m[1].toLowerCase(), labelAr: 'أسابيع متتالية فيها ' + m[4], big: String(sk), bigAr: String(sk), chip: c != null ? c + ' this week' : sk + ' weeks in a row', chipAr: c != null ? 'هذا الأسبوع: ' + c : arNum(sk, 'أسبوع', 'أسبوعان متتاليان', 'أسابيع متتالية', 'أسبوعاً متتالياً'), frame: 'streak', values: streakVals(m[0]), score: 2, rank: rk }); }
      else if(storyGate.fairRise(vals, m[3])) momentum.push({ key: m[0], label: m[1], labelAr: m[4], big: big, bigAr: bigAr, chip: '▲ up from ' + (m[3] ? kd(p) : p) + ' last week', chipAr: '▲ ارتفاعاً من ' + (m[3] ? kdA(p) : p) + ' في الأسبوع الماضي', frame: 'rise', values: vals, score: 1, rank: rk });
    });
    momentum.sort(function(a, b){ return b.score - a.score || a.rank - b.rank; }); momentum = momentum.slice(0, 4);
    // the page runs only when the week's own sales are a record or above the earlier weeks (then sales lead it);
    // a count (invoices, accounts, visits) never carries it while the money went the other way
    if(!momentum.length || momentum[0].key !== 'sales') momentum = [];
    // R15: the page title names its measure — never "Up on last week"
    var mt = momentum[0], momentumTitle = !mt ? null : mt.frame === 'record' ? mt.label + ': ' + mt.big + ', the most in ' + measured(mt.values) + ' weeks'
      : mt.frame === 'avg' ? mt.label + ': ' + mt.big + ', above the ' + (measured(mt.values) - 1) + '-week average'
      : mt.frame === 'streak' ? mt.label + ': ' + mt.big : mt.label + ': ' + mt.big + ', ' + mt.chip.replace(/^▲ /, '');
    var momentumTitleAr = !mt ? null : mt.frame === 'record' ? mt.labelAr + ': ' + mt.bigAr + '، الأفضل خلال ' + arNum(measured(mt.values), 'أسبوع', 'أسبوعين', 'أسابيع', 'أسبوعاً')
      : mt.frame === 'avg' ? mt.labelAr + ': ' + mt.bigAr + '، فوق متوسط ' + arNum(measured(mt.values) - 1, 'الأسبوع السابق', 'الأسبوعين السابقين', 'أسابيع سابقة', 'أسبوعاً سابقاً')
      : mt.frame === 'streak' ? mt.labelAr + ': ' + mt.bigAr : mt.labelAr + ': ' + mt.bigAr + '، ' + mt.chipAr.replace(/^▲ /, '');
    // ---- the wins of the week, biggest first (every one with its invoice)
    var winsList = [].concat(NA.map(function(x){ return { type: 'new', account: x.account, clinicId: x.clinicId, rep: x.rep, date: x.date, doc: x.doc, net: x.net, product: x.products && x.products[0] ? x.products[0].product : null, brand: x.products && x.products[0] ? x.products[0].brand : null }; }),
      RA.map(function(x){ var iv = (W.wins.invoices || []).filter(function(i){ return i.doc === x.doc; })[0]; return { type: 'back', account: x.account, clinicId: x.clinicId, rep: x.rep, date: x.date, doc: x.doc, net: iv ? iv.net : null, lastBefore: x.lastBefore }; }),
      PL.map(function(x){ return { type: 'product', account: x.account, clinicId: x.clinicId, rep: x.rep, date: x.date, doc: x.doc, net: x.net, product: x.product, brand: normBrand(x.brand) }; }))
      .sort(function(a, b){ var o = { new: 0, back: 1, product: 2 }; return (b.net || 0) - (a.net || 0) || o[a.type] - o[b.type]; });
    // ---- what sold: product lines folded by photo family, the leading brand
    var folded = foldProducts(W.products || [], opts.familyOf);
    var brandsWeek = (W.brands || []).filter(function(b){ return b.week > 0 && !NON_PRODUCT_RE.test(b.brand); });
    var sold = W.salesCovered && folded.length ? { items: folded.slice(0, 5), more: Math.max(0, folded.length - 5), topBrand: brandsWeek[0] ? { brand: bn(brandsWeek[0].brand), week: brandsWeek[0].week } : null, total: W.team.week } : null;
    // ---- the field, the month, next week
    var joint = (W.visits || []).filter(function(v){ return (v.withReps || (v.withRep ? [v.withRep] : [])).length && v.type === 'visit'; }).map(function(v){ return { reps: [v.rep].concat(v.withReps || (v.withRep ? [v.withRep] : [])), clinic: v.clinic, date: v.date }; });
    var orders = reps.reduce(function(a, r){ return { n: a.n + ((P[r] || {}).orders || 0), value: a.value + ((P[r] || {}).orderValue || 0) }; }, { n: 0, value: 0 });
    var field = W.team && W.team.fieldVisits ? { visits: W.team.fieldVisits, clinics: W.team.clinics, doctors: W.team.doctorsMet, products: W.team.productsPresented, followUpClinics: W.team.followUpClinics, joint: joint, orders: orders } : null;
    var monthQ = withT.filter(function(r){ return P[r].pct >= 1 || (wdays >= 6 && !!P[r].paceRule && P[r].paceRule.state === 'ahead'); });   // (the one pace rule, as above)
    var month = { qualifies: monthQ, team: teamPct != null && (teamPct >= 1 || (wdays >= 6 && !!teamRule && teamRule.state === 'ahead')) ? { mtd: tMtd, target: tTgt, pct: teamPct, pace: teamPace, paceRule: teamRule } : null, closed: closed, day: day, dim: dim, monthName: mName };
    var nP = 0, nF = 0; reps.forEach(function(r){ var n = (W.next || {})[r]; if(n){ nP += n.planned.length; nF += n.followUps.length; } });
    var next = { planned: nP, followUps: nF, from: W.nextFrom, to: W.nextTo, people: reps.map(function(r){ var n = (W.next || {})[r] || { planned: [], followUps: [], aMissing: [] }; return { rep: r, planned: n.planned, followUps: n.followUps, aMissing: n.aMissing }; }) };
    // ---- what the main pages leave out (the notes say where it is)
    var excluded = [];
    if(W.salesCovered && !items.some(function(i){ return i.kind === 'sales'; })) excluded.push('المبيعات ' + arDinar(W.team.week) + (sCur != null && sPrev != null ? ' (للمقارنة: ' + (tl.people.length < reps.length ? tl.people.join(' و') + ' ' : '') + num(sCur) + ' مقابل ' + num(sPrev) + ' الأسبوع الماضي)' : '') + ' (A5)');
    if(tTgt > 0 && !(teamPct >= 1)) excluded.push('الشهر حتى ' + parseInt(W.to.slice(8, 10), 10) + ' ' + mAr + ': ' + num(tMtd) + ' من ' + arDinar(tTgt) + ' = ' + pct(teamPct) + ' من المستهدف، والإسقاط الخطي ' + pct(teamPace) + ' (A3)');
    if(cur.invoices != null && prevW && prevW.invoices != null && cur.invoices < prevW.invoices) excluded.push('الفواتير ' + cur.invoices + ' مقابل ' + prevW.invoices + ' (A5)');
    if(cur.placements != null && prevW && prevW.placements != null && cur.placements < prevW.placements) excluded.push('منتجات تدخل العيادات لأول مرة ' + cur.placements + ' مقابل ' + prevW.placements + ' (A5)');
    if(aT > 0 && aV < aT) excluded.push('عيادات الفئة A التي زرناها هذا الشهر: ' + aV + ' من ' + aT + ' (A2)');
    (W.brands || []).filter(function(b){ return b.target > 0 && b.mtd < b.target; }).length && excluded.push('علامات تجارية دون مستهدفها الشهري (A3)');
    if(mg.over && mg.over.length) excluded.push('فواتير فوق حد الخصم: ' + mg.over.length + ' (A11)');
    var out = { headline: headline, close: headline, also: also, people: people, momentum: momentum, momentumTitle: momentumTitle, momentumTitleAr: momentumTitleAr, wins: winsList, nWins: nWins, newOk: newOk, sold: sold, field: field, month: month, next: next,
      all: items.slice().sort(function(a, b){ return b.score - a.score; }), excluded: excluded, salesLikeForLike: tl, workingDays: wdays,
      cover: headline[0] ? (headline[0].big ? headline[0].big + ' ' : '') + headline[0].headline : null };
    out.pages = weeklyPages(W, out, opts);
    out.pagesAr = weeklyPages(W, out, Object.assign({}, opts, { lang: 'ar' }));
    return out;
  }
  // Product lines that share one photo (one family) folded into one entry:
  // familyOf(product) → {key, display} or null (stays on its own). Units and
  // KD add up; clinics are counted once across the family. Pure.
  function foldProducts(products, familyOf){
    var out = [], byKey = {};
    (products || []).forEach(function(p){
      var f = familyOf ? familyOf(p) : null;
      if(!f || !f.key){ out.push({ key: 'p:' + p.product, display: (f && f.display) || p.product, brand: p.brand, members: [p.product], qty: p.qty, net: p.net, accountKeys: (p.accountKeys || []).slice(), first: p.product }); return; }
      var e = byKey[f.key];
      if(!e){ e = byKey[f.key] = { key: f.key, display: f.display || p.product, brand: p.brand, members: [], qty: 0, net: 0, accountKeys: [], first: p.product }; out.push(e); }
      e.members.push(p.product); e.qty += Number(p.qty) || 0; e.net = Math.round((e.net + (Number(p.net) || 0)) * 1000) / 1000;
      (p.accountKeys || []).forEach(function(a){ if(e.accountKeys.indexOf(a) < 0) e.accountKeys.push(a); });
    });
    out.forEach(function(e){ e.accounts = e.accountKeys.length; });
    return out.sort(function(a, b){ return b.net - a.net; });
  }
  // ---- VALUE PER PERSON (the appendix page management reads for raises and
  // commission): for each of the last `months` closed months, per person —
  // ERP net (returns netted), % of the month's own DSR target, the clinic
  // invoices' gross-weighted discount and the share within the limits,
  // returns as a share of sales, new accounts and first-time products, the
  // KPI total, and the commission base: ERP net minus the invoices above
  // their discount limit. null where the files cannot say. Pure.
  function valuePerPerson(data, opts){
    opts = opts || {};
    var reps = opts.reps || [], end = opts.end || data.today, n = opts.months || 3, S = opts.settings || null;
    var KS = {}; Object.keys(KPI_DEFAULTS).forEach(function(k){ KS[k] = KPI_DEFAULTS[k]; });
    Object.keys(S || {}).forEach(function(k){ if(S[k] != null && S[k] !== '') KS[k] = S[k]; });
    var rows = opts.rows || erpAttributedRows(data), byId = {}; (data.clinics || []).forEach(function(c){ byId[c.id] = c; });
    var lastClosed = addDaysStr(end.slice(0, 7) + '-01', -1);
    var T = monthlyTrend(data, { reps: reps, end: lastClosed, months: n, rows: rows, settings: S });
    var rnd = function(x){ return Math.round(x * 1000) / 1000; };
    return { reps: reps, months: T.months.map(function(m){
      var out = { month: m.month, from: m.from, to: m.to, byRep: {} };
      reps.forEach(function(rep){
        var t = m.byRep[rep] || {}, has = t.sales != null;
        var inv = has ? clinicInvoices(rows, [rep], m.from, m.to, byId, KS) : [], ds = discountSummary(inv);
        var ret = 0, sale = 0;
        if(has) rows.forEach(function(x){ if(x.rep !== rep || x.r.date < m.from || x.r.date > m.to) return; if(x.r.type === 'return' || x.r.net < 0) ret += -x.r.net; else sale += x.r.net; });
        var overNet = inv.filter(function(i){ return !i.within; }).reduce(function(a, i){ return a + i.net; }, 0);
        out.byRep[rep] = { sales: has ? t.sales : null, target: t.target || null, pct: has ? t.pct : null,
          discount: has ? ds.discount : null, withinLimit: has ? ds.withinLimit : null, invoices: has ? ds.invoices : null, over: has ? ds.over.length : null,
          returnsPct: has && sale > 0 ? Math.round(ret / sale * 1000) / 10 : null,
          newAccounts: has ? t.newAccounts : null, placements: has ? t.placements : null, kpi: t.kpi != null ? t.kpi : null,
          base: has ? rnd(t.sales - overNet) : null };
      });
      return out; }) };
  }
  // ---- THE PAGES OF THE WEEKLY DECK (money first, then the month and its
  // plan, growth, price, relationships, the people, the commitments) ----
  // From weeklyReport's W and weeklyStory's S: each page's title, figures and
  // Arabic speaker lines, so the deck only lays them out. The money tiles are
  // the same every week whatever the direction (R13); titles choose the true
  // positive framing; activity never carries a title alone (R14); comparison
  // words name their measure (R15); samples are all-free documents (R16).
  // Pure. opts: {presenter, brandName, trend (monthlyTrend), kpi, ask}.
  function weeklyPages(W, S, opts){
    opts = opts || {};
    var reps = W.reps || [], P = W.perRep || {}, bn = opts.brandName || function(b){ return b; }, presenter = opts.presenter || null;
    var KS = W.settings || KPI_DEFAULTS;
    var mi = function(d){ return parseInt(String(d).slice(5, 7), 10) - 1; };
    var dm = function(d){ return parseInt(d.slice(8, 10), 10) + ' ' + STORY_MONTHS[mi(d)]; };
    var dmAr = function(d){ return parseInt(d.slice(8, 10), 10) + ' ' + STORY_MONTHS_AR[mi(d)]; };
    var range = function(a, b){ return a.slice(0, 7) === b.slice(0, 7) ? parseInt(a.slice(8, 10), 10) + '–' + dm(b) : dm(a) + ' – ' + dm(b); };
    var kd = function(n){ return (n < -0.5 ? '−' : '') + 'KD ' + Math.round(Math.abs(n)).toLocaleString('en-US'); };
    var kd2 = function(n){ return 'KD ' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 }); };
    var num = function(n){ return Math.round(n).toLocaleString('en-US'); };
    var pct = function(x){ return Math.round(x * 100) + '%'; };
    var pl = function(n, one, many){ return n + ' ' + (n === 1 ? one : many); };
    var cut = function(t, n){ t = String(t == null ? '' : t); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
    var andList = function(a){ return a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; };
    var andAr = function(a){ return a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join('، ') + ' و' + a[a.length - 1]; };
    var uniq = function(a){ return a.filter(function(v, i){ return a.indexOf(v) === i; }); };
    var sum = function(a, f){ return a.reduce(function(t, x){ return t + (Number(f(x)) || 0); }, 0); };
    // Arabic counted nouns: 1, 2, 3–10, 11+ take different forms
    var arN = arNum;
    var mName = STORY_MONTHS_LONG[mi(W.to)], mAr = STORY_MONTHS_AR[mi(W.to)];
    // the slides' language: opts.lang 'ar' writes every slide text natively in
    // Arabic (amounts "864 د.ك", Latin digits); the notes (.ar) are Arabic in both
    var L = opts.lang === 'ar', T = function(en, ar){ return L ? ar : en; };
    var arW = function(n, one, two, few, many){ return n === 1 ? one : n === 2 ? two : (n >= 3 && n <= 10) || n === 0 ? few : many; };   // the noun alone, for a number shown apart
    var kdS = function(n){ return L ? (n < -0.5 ? '−' : '') + num(Math.abs(n)) + ' د.ك' : kd(n); };
    var kd2S = function(n){ var v = Number(n) || 0; return L ? (v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' د.ك' : kd2(v).replace('KD -', '−KD '); };
    var dmS = function(d){ return L ? dmAr(d) : dm(d); };
    var rangeS = function(a, b){ return !L ? range(a, b) : a.slice(0, 7) === b.slice(0, 7) ? parseInt(a.slice(8, 10), 10) + '–' + dmAr(b) : dmAr(a) + ' – ' + dmAr(b); };
    var listS = function(a){ return L ? andAr(a) : andList(a); };
    var mNameS = L ? mAr : mName;
    var KPI_AR = { sales: 'تحقيق المبيعات', visits: 'الزيارات اليومية', discipline: 'خطة اليوم وتقارير الزيارات', doctors: 'الأطباء وأصحاب القرار', discount: 'الخصم ضمن الحدود', issues: 'مشاكل أقل (تصعيدات، مرتجعات)', rx: 'نمو الوصفات (My Fatoorah)', gov: 'تغطية الحسابات الحكومية أسبوعياً', newbiz: 'منتجات جديدة وعملاء جدد', response: 'الرد على العملاء في الوقت المناسب' };
    // the month counts to the ERP cut-off: the figures stop there, so do the days gone
    var asOf = W.salesTo && W.salesTo < W.to && W.salesTo.slice(0, 7) === W.to.slice(0, 7) ? W.salesTo : W.to;
    var day = parseInt(asOf.slice(8, 10), 10), dates = getMonthDates(W.to), dim = dates.length;
    var wdTot = 0, wdDone = 0; dates.forEach(function(d){ if(isWorkday(d)){ wdTot++; if(d <= asOf) wdDone++; } });
    var wdLeft = wdTot - wdDone;
    var TM = opts.trend && opts.trend.months ? opts.trend.months : [];
    var curM = TM.length && TM[TM.length - 1].month === W.to.slice(0, 7) ? TM[TM.length - 1] : null;
    var prevM = curM && TM.length >= 2 ? TM[TM.length - 2] : null, prev2M = curM && TM.length >= 3 ? TM[TM.length - 3] : null;
    var nameOfM = function(m){ return STORY_MONTHS_LONG[mi(m.month + '-01')]; }, arOfM = function(m){ return STORY_MONTHS_AR[mi(m.month + '-01')]; }, monthS = function(m){ return L ? arOfM(m) : nameOfM(m); };
    var mx = W.mix || {}, mg = W.margin || {}, mm = W.marginMtd || {}, sat = W.satisfaction || {}, ex = W.expansion || {};
    var fr = W.free || { samples: { docs: 0, accounts: [], gross: 0, list: [] }, deals: { docs: 0, lines: 0, gross: 0, list: [] } };
    var cov = !!W.salesCovered, week = W.team.week;
    var wins = S.wins || [], NA = wins.filter(function(w){ return w.type === 'new'; }), PL = wins.filter(function(w){ return w.type === 'product'; }), BA = wins.filter(function(w){ return w.type === 'back'; });
    var newKd = Math.round(sum(NA, function(w){ return w.net; }) * 1000) / 1000, firstKd = Math.round(sum(PL, function(w){ return w.net; }) * 1000) / 1000, nbKd = Math.round((newKd + firstKd) * 1000) / 1000;
    // an invoice above its discount limit is never a hero, a signature or a cover item
    var overDocs = {}; (mg.over || []).concat(mm.over || []).forEach(function(o){ overDocs[o.doc] = 1; });
    var isOver = function(w){ return !!(w && w.doc && overDocs[w.doc]); };
    var withT = reps.filter(function(r){ return P[r] && P[r].target > 0; });
    var tMtd = sum(withT, function(r){ return P[r].mtd; }), tTgt = sum(withT, function(r){ return P[r].target; });
    var nbParts = [], nbAr = [];
    var nbS = [], nbTile = [], baTile = '';   // the same parts as the slides write them (title form; Arabic tile form 'label: n')
    if(NA.length){ nbParts.push(pl(NA.length, 'new account', 'new accounts')); nbAr.push(arN(NA.length, 'حساب جديد', 'حسابان جديدان', 'حسابات جديدة', 'حساباً جديداً')); nbS.push(T(nbParts[nbParts.length - 1], nbAr[nbAr.length - 1])); nbTile.push(T(nbParts[nbParts.length - 1], 'حسابات جديدة: ' + NA.length)); }
    if(PL.length){ nbParts.push(pl(PL.length, 'first-time product', 'first-time products')); nbAr.push(arN(PL.length, 'منتج يدخل العيادة لأول مرة', 'منتجان يدخلان العيادات لأول مرة', 'منتجات تدخل العيادات لأول مرة', 'منتجاً يدخل العيادات لأول مرة')); nbS.push(T(nbParts[nbParts.length - 1], nbAr[nbAr.length - 1])); nbTile.push(T(nbParts[nbParts.length - 1], 'منتجات تدخل العيادات لأول مرة: ' + PL.length)); }
    var baKd = Math.round(sum(BA, function(w){ return w.net; }) * 1000) / 1000;
    if(BA.length){ nbParts.push(BA.length + ' back after 60+ days'); nbAr.push(arN(BA.length, 'حساب عاد بعد 60 يوماً فأكثر', 'حسابان عادا بعد 60 يوماً فأكثر', 'حسابات عادت بعد 60 يوماً فأكثر', 'حساباً عاد بعد 60 يوماً فأكثر')); nbS.push(T(nbParts[nbParts.length - 1], nbAr[nbAr.length - 1])); baTile = T((nbTile.length ? 'also ' : '') + BA.length + ' back after 60+ days' + (baKd > 0 ? ' (' + kd(baKd) + ', not in the total)' : ''), (nbTile.length ? 'وأيضاً ' : '') + 'حسابات عادت بعد 60 يوماً فأكثر: ' + BA.length + (baKd > 0 ? ' (' + kdS(baKd) + '، خارج المجموع)' : '')); }
    var lim = mg.limits || { A: KS.discountA, other: KS.discountOther, openDay: KS.discountOpenDay };
    var p1 = function(x){ return x == null ? '—' : (Math.round(x * 10) / 10).toFixed(1) + '%'; };
    var limText = T('A clinics ' + lim.A + '% · others ' + lim.other + '%', 'حدود الخصم: ' + lim.A + '% لعيادات الفئة A · ' + lim.other + '% للعيادات الأخرى');
    var retMax = Math.round((KS.returnsMax || 0.02) * 100);

    // ======== the week on one page (fixed tiles, R13)
    var money = { covered: cov, salesTo: W.salesTo };
    var tlv = (S.salesLikeForLike && S.salesLikeForLike.values) || [], lastWk = tlv.length > 1 ? tlv[tlv.length - 2] : null;
    var earlier = tlv.slice(0, -1).filter(function(v){ return v != null; }), avgEarlier = earlier.length ? earlier.reduce(function(a, v){ return a + v; }, 0) / earlier.length : null;
    var yard = lastWk == null ? '' : T('last week ' + kd(lastWk) + (avgEarlier != null && earlier.length > 1 ? ' · average of the ' + earlier.length + ' weeks before ' + kd(avgEarlier) : ''),
      'الأسبوع الماضي ' + kdS(lastWk) + (avgEarlier != null && earlier.length > 1 ? ' · متوسط الأسابيع السابقة (' + earlier.length + ') ' + kdS(avgEarlier) : ''));
    money.tiles = [
      { key: 'week', big: cov ? kdS(week) : '—', label: cov ? T('invoiced ' + range(W.from, W.salesTo || W.to) + ', returns netted', 'مبيعات مفوترة خلال ' + rangeS(W.from, W.salesTo || W.to) + '، صافية من المرتجعات') : T('ERP file for this week not in the app yet', 'ملف ERP لهذا الأسبوع غير موجود في التطبيق بعد'),
        detail: cov ? yard : '' },
      { key: 'month', big: kdS(tTgt > 0 ? tMtd : W.team.mtd), label: T(mName + ' to date' + (tTgt > 0 ? ', of a ' + kd(tTgt) + ' target' : ''), 'منذ بداية ' + mAr + (tTgt > 0 ? '، من مستهدف ' + kdS(tTgt) : '')),
        detail: T('day ' + day + ' of ' + dim + ' · ' + wdDone + ' of ' + wdTot + ' working days', 'اليوم ' + day + ' من ' + dim + ' · أيام العمل: ' + wdDone + ' من ' + wdTot) },
      { key: 'newbiz', big: cov ? kdS(nbKd) : '—', label: T('new business this week', 'أعمال جديدة هذا الأسبوع'), detail: cov ? (nbTile.length || baTile ? nbTile.join(T(' + ', ' · ')) + (baTile ? (nbTile.length ? ' · ' : '') + baTile : '') : T('none this week · prospects on the new business page', 'لا شيء هذا الأسبوع · العملاء المحتملون في صفحة الأعمال الجديدة')) : '' },
      { key: 'price', big: cov && mg.discount != null ? p1(mg.discount) : '—', label: T('average discount, clinic invoices', 'متوسط الخصم على فواتير العيادات'),
        detail: cov && mg.invoices ? T(mg.within + ' of ' + mg.invoices + ' within limits' + (sat.returnsPctMtd != null ? ' · returns ' + p1(sat.returnsPctMtd) + ' of ' + mName + ' (limit ' + retMax + '%)' : ''),
          mg.within + ' من ' + mg.invoices + ' ضمن حدود الخصم' + (sat.returnsPctMtd != null ? ' · المرتجعات ' + p1(sat.returnsPctMtd) + ' من مبيعات ' + mAr + ' (الحد الأقصى ' + retMax + '%)' : '')) : '' }];
    var mixParts = [['existing', T('clinics that already buy', 'عيادات من عملائنا الحاليين'), 'عيادات عملائنا الحاليين'], ['newAccounts', T('new accounts', 'حسابات جديدة'), 'الحسابات الجديدة'], ['channel', T('My Fatoorah and individual customers', 'عملاء My Fatoorah والأفراد'), 'عملاء My Fatoorah والأفراد'], ['other', T('internal moves', 'حركات داخلية'), 'الحركات الداخلية'], ['returns', T('returns', 'مرتجعات'), 'المرتجعات']];
    var grossSales = ['existing', 'newAccounts', 'channel', 'other'].reduce(function(t, k){ return t + Math.max(0, mx[k] || 0); }, 0);
    // shares of the sales before returns, so the bar adds up to 100%; returns are their own share of those sales
    money.mix = cov && grossSales > 0 ? mixParts.filter(function(m){ return Math.abs(mx[m[0]] || 0) >=0.0005; }).map(function(m){ return { key: m[0], label: m[1], ar: m[2], kd: mx[m[0]], share: mx[m[0]] / grossSales }; }) : [];
    money.salesBeforeReturns = Math.round(grossSales * 1000) / 1000;
    money.firstTimeKd = mx.firstTime || 0;
    money.concentration = cov && mx.top && mx.top.share >= 0.5 ? mx.top : null;
    money.bigInvoice = cov && mx.topInvoice && mx.topInvoice.share >= 0.4 ? mx.topInvoice : null;
    money.recon = !cov ? T('No ERP sales file covers this week in the app yet', 'لا يوجد ملف مبيعات ERP لهذا الأسبوع في التطبيق بعد')
      : !L ? 'ERP ' + range(W.from, W.salesTo || W.to) + ': ' + pl(mx.invoices || 0, 'invoice', 'invoices') + ' with value (' + kd2(mx.withValue || 0) + ')' +
        (mx.zeroSamples ? ' + ' + pl(mx.zeroSamples, 'sample document', 'sample documents') + ' (KD 0)' : '') + (mx.zeroOther ? ' + ' + pl(mx.zeroOther, 'zero-value document', 'zero-value documents') + ' (KD 0)' : '') + (mx.returnDocs ? ' + ' + pl(mx.returnDocs, 'return', 'returns') + ' (' + kd2(mx.returnsNet).replace('KD -', '−KD ') + ')' : '') + ' = ' + kd2(week)
      : 'بيانات ERP ' + rangeS(W.from, W.salesTo || W.to) + ' — فواتير ذات قيمة: ' + (mx.invoices || 0) + ' (' + kd2S(mx.withValue || 0) + ')' +
        (mx.zeroSamples ? ' + مستندات عينات: ' + mx.zeroSamples + ' (0 د.ك)' : '') + (mx.zeroOther ? ' + مستندات بقيمة صفر: ' + mx.zeroOther + ' (0 د.ك)' : '') + (mx.returnDocs ? ' − مرتجعات: ' + mx.returnDocs + ' (' + kd2S(Math.abs(mx.returnsNet)) + ')' : '') + ' = ' + kd2S(week);
    money.title = !cov ? T('The week on one page', 'ملخص الأسبوع')
      : mg.withinLimit === 1 && mg.invoices >= 2 ? T(kd(week) + ' invoiced, all clinic invoices within discount limits', kdS(week) + ' مبيعات مفوترة، وجميع فواتير العيادات ضمن حدود الخصم')
      : nbKd > 0 && week > 0 && nbKd >= 0.2 * week ? T(kd(week) + ' invoiced; ' + kd(nbKd) + ' of it ' + (NA.length ? 'new business' : 'from first-time products'), kdS(week) + ' مبيعات مفوترة، منها ' + kdS(nbKd) + (NA.length ? ' أعمال جديدة' : ' من منتجات جديدة على عملائنا'))
      : T(kd(week) + ' invoiced, ERP to ' + dm(W.salesTo || W.to), kdS(week) + ' مبيعات مفوترة حسب ERP حتى ' + dmAr(W.salesTo || W.to));
    money.ar = cov ? 'فوترنا هذا الأسبوع ' + arDinar(week) + ' حسب ملف الـERP' + (money.mix.length ? ': ' + money.mix.filter(function(m){ return m.kd > 0; }).map(function(m){ return num(m.kd) + ' من ' + m.ar; }).join('، ') : '') + '.'
        + (nbKd > 0 ? ' منها ' + arDinar(nbKd) + ' أعمال جديدة.' : '')
        + (mg.withinLimit === 1 && mg.invoices >= 2 ? ' وجميع فواتير العيادات ضمن حدود الخصم المعتمدة، بمتوسط ' + mg.discount + '%.' : mg.discount != null ? ' متوسط الخصم ' + mg.discount + '%.' : '')
        + (sat.returnsPct != null ? ' والمرتجعات ' + sat.returnsPct + '% من المبيعات (الحد الأقصى ' + retMax + '%).' : '')
        + (tTgt > 0 ? ' ووصلنا في ' + mAr + ' إلى ' + arDinar(tMtd) + ' من مستهدف ' + num(tTgt) + '.' : '')
      : 'ملف مبيعات هذا الأسبوع غير موجود في التطبيق بعد.';
    var prevWk = (W.history || []).length > 1 ? W.history[W.history.length - 2] : null;
    money.askedLastWeek = cov && prevWk && prevWk.sales != null ? 'إذا سُئلت عن الأسبوع الماضي: ' + arDinar(prevWk.sales) + ' (' + dmAr(prevWk.from) + ' – ' + dmAr(prevWk.to) + ')' +
      (prevWk.from.slice(0, 7) !== prevWk.to.slice(0, 7) ? '، وكان فيه إغلاق شهر ' + STORY_MONTHS_AR[mi(prevWk.from)] + '.' : '.') : '';

    // ======== the closed month (days 1–10)
    var closed = null;
    if(day <= 10 && prevM){
      var cPeople = reps.filter(function(r){ var b = prevM.byRep[r]; return b && b.sales != null && b.target > 0; });
      if(cPeople.length){
        var cKd = sum(cPeople, function(r){ return prevM.byRep[r].sales; }), cTg = sum(cPeople, function(r){ return prevM.byRep[r].target; });
        var pPeople = prev2M ? reps.filter(function(r){ var b = prev2M.byRep[r]; return b && b.sales != null && b.target > 0; }) : [];
        var pKd = sum(pPeople, function(r){ return prev2M.byRep[r].sales; }), pTg = sum(pPeople, function(r){ return prev2M.byRep[r].target; });
        closed = { month: prevM.month, name: monthS(prevM), prevName: prev2M ? monthS(prev2M) : null, team: { kd: cKd, target: cTg, pct: cKd / cTg, people: cPeople },
          prev: pPeople.length ? { kd: pKd, target: pTg, pct: pKd / pTg, people: pPeople } : null,
          people: reps.map(function(r){ var b = prevM.byRep[r], a = prev2M ? prev2M.byRep[r] : null;
            if(!b || b.sales == null) return { rep: r, noFile: true, first: !!(curM && curM.byRep[r] && curM.byRep[r].sales != null) };
            if(!(b.target > 0)) return { rep: r, kd: b.sales, target: null, pct: null, kpi: b.kpi, noTarget: true, up: false };
            return { rep: r, kd: b.sales, target: b.target, pct: b.pct, kpi: b.kpi, prevKd: a && a.sales != null ? a.sales : null, prevPct: a && a.pct != null ? a.pct : null,
              up: !!(a && a.sales != null && a.pct != null && b.pct != null && b.sales > a.sales && b.pct > a.pct) }; }) };
        closed.title = T(closed.name + ' closed at ' + pct(closed.team.pct) + ' of target: ' + kd(cKd) + ' of ' + kd(cTg), 'أقفلنا ' + closed.name + ' على ' + pct(closed.team.pct) + ' من المستهدف: ' + kdS(cKd) + ' من ' + kdS(cTg));
        var miss = reps.filter(function(r){ return cPeople.indexOf(r) < 0; });
        closed.basis = T('ERP month totals, returns netted, against each month\'s own DSR target' + (miss.length ? ' · team = ' + andList(cPeople) + ' (no ' + closed.name + ' file for ' + andList(miss) + ')' : ''),
          'إجماليات ERP الشهرية صافية من المرتجعات، مقابل مستهدف DSR لكل شهر على حدة' + (miss.length ? ' · الفريق = ' + andAr(cPeople) + ' (لا يوجد مستهدف أو ملف لشهر ' + closed.name + ' لدى ' + andAr(miss) + ')' : ''));
        closed.ar = 'أقفلنا ' + arOfM(prevM) + ' على ' + pct(closed.team.pct) + ' من المستهدف: ' + num(cKd) + ' من ' + arDinar(cTg) + (closed.prev ? '، مقابل ' + pct(closed.prev.pct) + ' في ' + arOfM(prev2M) + ' (' + num(pKd) + ' من ' + num(pTg) + ')' : '') + '.'
          + closed.people.filter(function(p){ return p.up; }).map(function(p){ return ' ' + p.rep + ': ' + pct(p.pct) + ' من المستهدف بـ' + arDinar(p.kd) + '، أعلى من الشهر الذي قبله قيمةً ونسبةً.'; }).join('');
      }
    }

    // ======== the month: the gap and the plan
    var nx = W.next || {}, aInfo = reps.map(function(r){ return { rep: r, list: (nx[r] && nx[r].aMissingInfo) || [] }; });
    var K = sum(aInfo, function(a){ return a.list.length; }), aKd = sum(aInfo, function(a){ return sum(a.list, function(x){ return x.kd; }); }), booked = sum(aInfo, function(a){ return a.list.filter(function(x){ return x.planned; }).length; });
    var pipeAll = ex.pipeline || [], pipe = pipeAll.filter(function(p){ return p.kind !== 'gov' && p.kind !== 'pharmacy'; });
    var awaiting = (W.fieldOrders || []).filter(function(o){ return !o.invoiced && o.value > 0; }), awKd = sum(awaiting, function(o){ return o.value; });
    var push = (W.brands || []).filter(function(b){ return b.target > 0 && storyGate.material(b.target, tTgt) && b.mtd < b.target && !NON_PRODUCT_RE.test(b.brand); })
      .sort(function(a, b){ return (b.target - b.mtd) - (a.target - a.mtd); }).slice(0, 4);
    var pushKd = sum(push, function(b){ return b.target - b.mtd; });
    var p2 = W.prev2 ? STORY_MONTHS[mi(W.prev2.from)] + '–' + STORY_MONTHS[mi(W.prev2.to)] : '';
    var plan = null, prevTargets = !!(prevM && reps.some(function(r){ return prevM.byRep[r] && prevM.byRep[r].target > 0; }));
    // the prospects' window: the last 90 days, unless our files start later
    var sinceD = ex.since || W.from, sinceFiles = !!(W.historyFrom && sinceD <= W.historyFrom);
    var sinceS = sinceFiles ? T('no invoice since ' + dm(sinceD) + ' (our files start then)', 'لا فواتير لها منذ ' + dmAr(sinceD) + ' (بداية ملفاتنا)') : T('no invoice in the last 90 days (since ' + dm(sinceD) + ')', 'لا فواتير لها في آخر 90 يوماً (منذ ' + dmAr(sinceD) + ')');
    if(tTgt > 0){
      var toGo = Math.max(0, tTgt - tMtd);
      var after = TM.filter(function(m){ return !m.partial && m.month < W.to.slice(0, 7) && m.team.sales > 0 && m.team.sameDays != null; }).slice(-2)
        .map(function(m){ return { month: m.month, name: L ? STORY_MONTHS_AR[mi(m.month + '-01')] : STORY_MONTHS[mi(m.month + '-01')], share: 1 - m.team.sameDays / m.team.sales, people: reps.filter(function(r){ return m.byRep[r] && m.byRep[r].sales != null; }) }; });
      var levers = [];
      var p2S = L && W.prev2 ? STORY_MONTHS_AR[mi(W.prev2.from)] + ' و' + STORY_MONTHS_AR[mi(W.prev2.to)] : p2;
      if(K) levers.push({ key: 'key', big: String(K), text: T((K === 1 ? 'key account' : 'key accounts') + ' still to visit in ' + mName, arW(K, 'حساب رئيسي لم يُزر بعد', 'حسابان رئيسيان لم يُزارا بعد', 'حسابات رئيسية لم تُزر بعد', 'حساباً رئيسياً لم يُزر بعد') + ' في ' + mAr),
        detail: aInfo.filter(function(a){ return a.list.length; }).map(function(a){ return a.rep + ' ' + a.list.length; }).join(' · ') + (aKd > 0 ? T(' · they bought ' + kd(aKd) + ' in ' + p2, ' · مشترياتها ' + kdS(aKd) + ' في ' + p2S) : '') + T(booked ? ' · ' + booked + ' booked next week' : ' · none booked next week yet', booked ? ' · ' + booked + ' منها مجدولة للأسبوع القادم' : ' · لا شيء منها مجدول للأسبوع القادم بعد'),
        names: [].concat.apply([], aInfo.map(function(a){ return a.list; })).sort(function(x, y){ return y.kd - x.kd; }).slice(0, 5).map(function(x){ return x.name; }),
        ar: arN(K, 'حساب رئيسي واحد لم يُزر بعد هذا الشهر', 'حسابان رئيسيان لم يُزارا بعد هذا الشهر', 'حسابات رئيسية لم تُزر بعد هذا الشهر', 'حساباً رئيسياً لم يُزر بعد هذا الشهر') + (aKd > 0 ? '، مشترياتها ' + arDinar(aKd) + ' في ' + STORY_MONTHS_AR[mi(W.prev2.from)] + ' و' + STORY_MONTHS_AR[mi(W.prev2.to)] : '') });
      if(pipe.length) levers.push({ key: 'pipeline', big: String(pipe.length), text: T((pipe.length === 1 ? 'prospect clinic' : 'prospect clinics') + ' visited this week', arW(pipe.length, 'عيادة محتملة زرناها هذا الأسبوع', 'عيادتان محتملتان زرناهما هذا الأسبوع', 'عيادات محتملة زرناها هذا الأسبوع', 'عيادة محتملة زرناها هذا الأسبوع')),
        detail: sinceS + ' · ' + cut(pipe.slice(0, 3).map(function(p){ return p.clinic; }).join(' · '), 70),
        ar: arN(pipe.length, 'عيادة محتملة واحدة', 'عيادتان محتملتان', 'عيادات محتملة', 'عيادة محتملة') + ' زرناها هذا الأسبوع ولا تشتري منا بعد' });
      if(awKd > 0) levers.push({ key: 'orders', big: kdS(awKd), text: T('taken in the field, awaiting invoice (as logged)', 'طلبيات ميدانية بانتظار الفوترة'), detail: T('', 'كما سُجّلت في التطبيق · ') + cut(uniq(awaiting.map(function(o){ return o.clinic; })).join(' · '), 70),
        ar: arDinar(awKd) + ' طلبيات ميدانية بانتظار الفوترة' });
      if(push.length) levers.push({ key: 'brands', big: kdS(pushKd), text: T('to go on ' + pl(push.length, 'push brand', 'push brands') + ' this month', 'المتبقي على العلامات ذات الأولوية'), detail: push.map(function(b){ return bn(b.brand); }).join(' · '),
        ar: 'العلامات ذات الأولوية (' + push.length + ') ينقصها ' + arDinar(pushKd) + ' لتبلغ مستهدفاتها' });
      plan = { monthName: mName, day: day, dim: dim, workdays: { total: wdTot, done: wdDone, left: wdLeft },
        team: { mtd: tMtd, target: tTgt, pct: tMtd / tTgt, toGo: toGo },
        people: reps.filter(function(r){ return P[r] && (P[r].target > 0 || P[r].mtd > 0); }).map(function(r){ var p = P[r] || {}, b = prevM ? prevM.byRep[r] : null;
          // "first month with a target" only when last month's targets are in the app for others but not for this person
          return { rep: r, mtd: p.mtd || 0, target: p.target || null, pct: p.pct, src: p.mtdSrc, last: b && b.sales != null ? { kd: b.sales, pct: b.pct != null ? b.pct : null, name: monthS(prevM) } : null, first: !!(prevTargets && !(b && b.target > 0) && p.target > 0) }; }),
        after: after, levers: levers, ask: opts.ask ? cut(String(opts.ask).trim(), 90) : '',
        split: T(mName + ' targets: ', 'مستهدفات ' + mAr + ': ') + withT.map(function(r){ return r + ' ' + num(P[r].target); }).join(' · '),
        perDay: wdLeft > 0 ? toGo / wdLeft : null, pace: day > 0 ? tMtd / tTgt / day * dim : null };
      plan.sameDays = prevM && prevM.team && prevM.team.sameDays != null ? T('Same days of ' + nameOfM(prevM) + ': ' + kd(prevM.team.sameDays) + (prevM.team.sales != null ? ' · ' + nameOfM(prevM) + ' closed at ' + kd(prevM.team.sales) : ''),
        'الأيام نفسها من ' + arOfM(prevM) + ': ' + kdS(prevM.team.sameDays) + (prevM.team.sales != null ? ' · أُقفل ' + arOfM(prevM) + ' على ' + kdS(prevM.team.sales) : '')) : '';
      plan.perDayLine = wdLeft > 0 && toGo > 0 && wdDone > 0 ? T('Needed: ' + kd(toGo / wdLeft) + ' a working day · so far: ' + kd(tMtd / wdDone) + ' a working day',
        'المطلوب: ' + kdS(toGo / wdLeft) + ' لكل يوم عمل · المعدل حتى الآن: ' + kdS(tMtd / wdDone) + ' لكل يوم عمل') : '';
      plan.title = tMtd >= tTgt ? T('The team is past the ' + mName + ' target: ' + kd(tMtd) + ' of ' + kd(tTgt), 'تجاوز الفريق مستهدف ' + mAr + ': ' + kdS(tMtd) + ' من ' + kdS(tTgt))
        : wdLeft > 0 ? T(mName + ': ' + kd(toGo) + ' to go in ' + pl(wdLeft, 'working day', 'working days') + ' — the plan', mAr + ': المتبقي ' + kdS(toGo) + ' خلال ' + arN(wdLeft, 'يوم عمل واحد', 'يومَي عمل', 'أيام عمل', 'يوم عمل') + ' — الخطة')
        : T(mName + ': ' + kd(toGo) + ' to go — the plan', mAr + ': المتبقي ' + kdS(toGo) + ' — الخطة');
      var aLast = after.length ? after[after.length - 1].people : [];
      plan.afterLine = !after.length ? '' : T('After day ' + day + ': ' + after.map(function(a){ return pct(a.share) + ' of ' + STORY_MONTHS_LONG[mi(a.month + '-01')] + '\'s sales'; }).join(', ') + (aLast.length < reps.length ? ' (' + andList(aLast) + ')' : ''),
        'بعد اليوم ' + day + ': ' + after.map(function(a){ return pct(a.share) + ' من مبيعات ' + STORY_MONTHS_AR[mi(a.month + '-01')]; }).join('، ') + (aLast.length < reps.length ? ' (' + andAr(aLast) + ')' : ''));
      plan.ar = 'في اليوم ' + day + ' من ' + mAr + ' فوترنا ' + arDinar(tMtd) + ' من مستهدف ' + num(tTgt) + '، والمتبقي ' + arDinar(toGo) + ' في ' + arN(wdLeft, 'يوم عمل واحد', 'يومَي عمل', 'أيام عمل', 'يوم عمل') + '.'
        + (after.length ? ' وفي ' + andAr(after.map(function(a){ return STORY_MONTHS_AR[mi(a.month + '-01')]; })) + ' جاءت ' + andAr(after.map(function(a){ return pct(a.share); })) + ' من مبيعات الشهر بعد اليوم ' + day + '.' : '')
        + (levers.length ? ' خطتنا بالأسماء: ' + andAr(levers.map(function(l){ return l.ar; })) + '.' : '');
      plan.notes = (plan.perDay ? 'الحساب الصريح: نحتاج نحو ' + arDinar(plan.perDay) + ' في كل يوم عمل متبقٍ.' : '') + (plan.pace != null ? ' الإسقاط الخطي حتى اليوم ' + pct(plan.pace) + ' (A3) — لا نعد برقم، نلتزم بالخطة ونعرض نتيجتها كل خميس.' : '');
    }

    // ======== new business and pipeline
    var winsOk = wins.filter(function(w){ return !isOver(w); }).concat(wins.filter(isOver).map(function(w){ return Object.assign({}, w, { overLimit: true }); }));
    var overKd = Math.round(sum(wins.filter(function(w){ return isOver(w) && w.type !== 'back'; }), function(w){ return w.net; }) * 1000) / 1000;
    var newBiz = { kd: nbKd, newKd: newKd, firstKd: firstKd, share: cov && week > 0 ? nbKd / week : null, wins: winsOk, overKd: overKd, withinKd: Math.round((nbKd - overKd) * 1000) / 1000, newAccounts: NA, firstTime: PL, back: BA,
      pipeline: { clinics: pipe, gov: pipeAll.filter(function(p){ return p.kind === 'gov'; }), pharmacy: pipeAll.filter(function(p){ return p.kind === 'pharmacy'; }), since: ex.since || null },
      buying: ex.territory ? { active: ex.active, territory: ex.territory, since: ex.since || null } : null,
      month: ex.newThisMonth ? { newAccounts: ex.newThisMonth.length, placements: ex.placementsThisMonth } : null, prevMonthNew: ex.prevMonthNew || null };
    var plAcc = uniq(PL.map(function(w){ return w.account; })).length;
    newBiz.title = S.nWins && !NA.length && PL.length ? T(pl(PL.length, 'first-time product', 'first-time products') + ' in ' + pl(plAcc, 'clinic that already buys', 'clinics that already buy') + ': ' + kd(firstKd),
        arN(PL.length, 'منتج يدخل', 'منتجان يدخلان', 'منتجات تدخل', 'منتجاً يدخل') + ' ' + arN(plAcc, 'عيادة واحدة', 'عيادتين', 'عيادات', 'عيادة') + ' من عملائنا لأول مرة: ' + kdS(firstKd))
      : S.nWins ? T(kd(nbKd) + ' new business: ' + nbParts.slice(0, 2).join(', '), kdS(nbKd) + ' أعمال جديدة: ' + nbS.slice(0, 2).join(' و'))
      : newBiz.month && (newBiz.month.newAccounts || newBiz.month.placements) ? T(pl(newBiz.month.newAccounts, 'new account', 'new accounts') + ' and ' + pl(newBiz.month.placements || 0, 'first-time product', 'first-time products') + ' since 1 ' + mName,
        'منذ 1 ' + mAr + ': حسابات جديدة (' + newBiz.month.newAccounts + ') ومنتجات تدخل العيادات لأول مرة (' + (newBiz.month.placements || 0) + ')')
      : newBiz.buying && newBiz.buying.active ? T('Expansion: ' + newBiz.buying.active + ' of ' + newBiz.buying.territory + ' clinics in our list buying since ' + dm(newBiz.buying.since || W.from), 'الانتشار: ' + newBiz.buying.active + ' من ' + newBiz.buying.territory + ' في قائمة العيادات اشترت منا منذ ' + dmAr(newBiz.buying.since || W.from))
      : T('New business and prospects', 'الأعمال الجديدة والعملاء المحتملون');
    newBiz.qualifies = !!(S.nWins || pipeAll.length || (newBiz.month && (newBiz.month.newAccounts || newBiz.month.placements)));
    var tmNew = TM.filter(function(m){ return m.team && m.team.newAccounts != null; });
    newBiz.expansion = tmNew.length >= 2 || ex.territory ? T((tmNew.length >= 2 ? 'Since ' + nameOfM(tmNew[0]) + ': ' + pl(sum(tmNew, function(m){ return m.team.newAccounts; }), 'new account', 'new accounts') + ' and ' + pl(sum(tmNew, function(m){ return m.team.placements || 0; }), 'first-time product', 'first-time products') : '')
        + (ex.territory ? (tmNew.length >= 2 ? ' · ' : '') + 'buying ' + ex.active + ' of ' + ex.territory + ' clinics in our list, ' + (ex.territory - ex.active) + ' still to win' : ''),
      (tmNew.length >= 2 ? 'منذ ' + arOfM(tmNew[0]) + ': حسابات جديدة ' + sum(tmNew, function(m){ return m.team.newAccounts; }) + ' · منتجات تدخل العيادات لأول مرة ' + sum(tmNew, function(m){ return m.team.placements || 0; }) : '')
        + (ex.territory ? (tmNew.length >= 2 ? ' · ' : '') + 'تشتري منا ' + ex.active + ' من ' + ex.territory + ' عيادة في قائمتنا، والمتبقي للكسب ' + (ex.territory - ex.active) : '')) : '';
    newBiz.ar = S.nWins ? 'أعمال جديدة هذا الأسبوع بقيمة ' + arDinar(nbKd) + (cov && week > 0 ? '، أي ' + pct(nbKd / week) + ' من مبيعات الأسبوع' : '') + ': ' + andAr(nbAr) + '.'
        + NA.map(function(w){ return ' ' + w.account + ' حساب جديد بأول طلبية ' + arDinar(w.net) + ' (' + w.rep + '، ' + w.doc + ').'; }).join('')
      : (newBiz.month ? 'منذ بداية ' + mAr + ': حسابات جديدة (' + (newBiz.month.newAccounts || 0) + ') ومنتجات تدخل العيادات لأول مرة (' + (newBiz.month.placements || 0) + ').' : '');
    if(pipe.length) newBiz.ar += ' وعلى قائمة الفرص البيعية ' + arN(pipe.length, 'عيادة واحدة', 'عيادتان', 'عيادات', 'عيادة') + ' زرناها هذا الأسبوع ولم تشترِ منا منذ ' + dmAr(ex.since || W.from) + '، وهي أول ما نتابعه.';

    // ======== what sold and the brands against their targets
    var bw = (W.brands || []).filter(function(b){ return b.week > 0 && !NON_PRODUCT_RE.test(b.brand); }).sort(function(a, b){ return b.week - a.week; });
    var top = bw[0] || null, sampBy = {};
    (fr.samples.list || []).forEach(function(sm){ sm.lines.forEach(function(l){ (sampBy[l.brand] = sampBy[l.brand] || []).push(sm.account); }); });
    var meters = (W.brands || []).filter(function(b){ return b.target > 0 && storyGate.material(b.target, tTgt) && !NON_PRODUCT_RE.test(b.brand); })
      .map(function(b){ return { brand: b.brand, label: bn(b.brand), mtd: b.mtd, target: b.target, toGo: Math.max(0, b.target - b.mtd), week: b.week, prevMonth: b.prevMonth, past: b.mtd >= b.target,
        push: push.indexOf(b) >= 0, samples: uniq(sampBy[b.brand] || []) }; })
      .sort(function(a, b){ return (b.past - a.past) || (a.past ? b.mtd / b.target - a.mtd / a.target : b.toGo - a.toGo); });
    var allBT = sum((W.brands || []).filter(function(b){ return b.target > 0; }), function(b){ return b.target; });
    var brands = { top: top ? { brand: top.brand, label: bn(top.brand), week: top.week, share: week > 0 ? top.week / week : null } : null, items: S.sold ? S.sold.items : [], more: S.sold ? S.sold.more : 0, lang: L ? 'ar' : 'en',
      meters: meters, targetsTotal: allBT, teamTarget: tTgt, small: (W.brands || []).filter(function(b){ return b.target > 0 && !storyGate.material(b.target, tTgt); }).length };
    // a brand whose week is (nearly) one invoice "led the week on one invoice" — never "carried" it
    var tiv = mx.topInvoice, oneInv = !!(top && tiv && tiv.brands && tiv.brands.length === 1 && tiv.brands[0] === top.brand && top.week > 0 && tiv.net >= 0.8 * top.week);
    brands.title = top ? (oneInv ? T(bn(top.brand) + ' led the week on one invoice: ' + kd(top.week) + ' of our ' + kd(week), 'الصدارة لعلامة ' + bn(top.brand) + ' بفاتورة واحدة: ' + kdS(top.week) + ' من أصل ' + kdS(week))
      : T(bn(top.brand) + (week > 0 && top.week / week >= 0.4 ? ' carried the week: ' : ' led the week: ') + kd(top.week) + ' of our ' + kd(week), (week > 0 && top.week / week >= 0.4 ? 'حصة الأسد لعلامة ' : 'الصدارة لعلامة ') + bn(top.brand) + ': ' + kdS(top.week) + ' من أصل ' + kdS(week)))
      : T('Brands against their ' + mName + ' targets', 'العلامات التجارية مقابل مستهدفات ' + mAr);
    brands.qualifies = cov && !!(brands.items.length || meters.length);
    brands.ar = (top ? 'تصدّرت علامة ' + bn(top.brand) + ' الأسبوع بـ' + arDinar(top.week) + ' من أصل ' + num(week) + '.' : '')
      + (meters.filter(function(m){ return m.past; }).length ? ' وتجاوز مستهدفَ هذا الشهر: ' + andAr(meters.filter(function(m){ return m.past; }).map(function(m){ return m.label; })) + '.' : '')
      + (push.length ? ' والعلامات ذات الأولوية (' + andAr(push.map(function(b){ return bn(b.brand); })) + ') ينقصها ' + arDinar(pushKd) + ' لتبلغ مستهدفاتها هذا الشهر.' : '');

    // ======== price discipline (never called margin: there are no costs here)
    var fils = mg.gross > 0 ? Math.round(mg.net / mg.gross * 1000) : null;
    var lastDay = function(d){ var ds = getMonthDates(d); return ds[ds.length - 1]; };
    var price = { discount: mg.discount, avgPrev: mg.avgPrev, invoices: mg.invoices || 0, within: mg.within || 0, gross: mg.gross || 0, net: mg.net || 0, fils: fils, limits: lim, limText: limText,
      history: (W.history || []).map(function(h){ return { from: h.from, to: h.to, discount: h.discount, current: !!h.current, monthEnd: h.from.slice(0, 7) !== h.to.slice(0, 7) || h.to === lastDay(h.to) }; }),
      over: mg.over || [], mtd: { invoices: mm.invoices || 0, within: mm.within || 0, withinLimit: mm.withinLimit, discount: mm.discount },
      deals: fr.deals, samples: fr.samples, conversion: W.sampleConversion || null, conversionOk: !!(W.sampleConversion && W.sampleConversion.converted >= 1),
      returns: { week: sat.returnsPct, mtd: sat.returnsPctMtd, max: retMax, kd: sat.returnsKd || 0 } };
    price.title = mg.discount != null && mg.avgPrev != null && mg.invoices >= 2 && mg.discount <= mg.avgPrev - 1 ? T('Average discount ' + p1(mg.discount) + ', below the ' + p1(mg.avgPrev) + ' of the ' + pl(mg.prevWeeks || 7, 'week', 'weeks') + ' before', 'متوسط الخصم ' + p1(mg.discount) + '، دون مستوى الأسابيع السابقة (' + p1(mg.avgPrev) + ')')
      : mm.withinLimit === 1 && mm.invoices >= 3 && !(mg.withinLimit === 1 && mg.invoices >= 2) ? T('Every ' + mName + ' clinic invoice within the discount limits', 'جميع فواتير العيادات في ' + mAr + ' ضمن حدود الخصم')
      : fils != null ? T('Of every KD 1 at list price, clinics paid ' + fils + ' fils', 'من كل دينار بسعر القائمة، دفعت العيادات ' + fils + ' فلس') : T('Discounts, samples and returns', 'الخصومات والعينات والمرتجعات');
    price.qualifies = cov && !!(mg.invoices || fr.samples.docs || sat.returnsPct != null);
    price.mtdLine = mm.invoices ? T(mName + ' to date: average ' + p1(mm.discount) + ' · ' + mm.within + ' of ' + mm.invoices + ' clinic invoices within limits',
      'منذ بداية ' + mAr + ': متوسط الخصم ' + p1(mm.discount) + ' · ' + mm.within + ' من ' + mm.invoices + ' ضمن حدود الخصم') : '';
    price.returnsList = (mx.returnList || []).slice().sort(function(a, b){ return a.net - b.net; });
    price.ar = (fils != null ? 'من كل دينار بسعر القائمة دفعت العيادات ' + fils + ' فلساً هذا الأسبوع (متوسط الخصم ' + mg.discount + '%' + (mg.avgPrev != null ? ' مقابل ' + mg.avgPrev + '% في الأسابيع السابقة' : '') + ').' : '')
      + (mg.invoices ? (mg.over && mg.over.length ? ' ' + arN(mg.over.length, 'فاتورة واحدة تجاوزت', 'فاتورتان تجاوزتا', 'فواتير تجاوزت', 'فاتورة تجاوزت') + ' حد الخصم، مذكورة بالاسم.' : ' ولم تتجاوز أي فاتورة عيادة حدود الخصم: ' + lim.A + '% لعيادات A و' + lim.other + '% لغيرها.') : '')
      + (fr.deals.gross > 0 ? ' البضاعة المجانية ضمن الصفقات ' + arDinar(fr.deals.gross) + ' بسعر القائمة، وهي محسوبة أصلاً ضمن الخصم.' : '')
      + (fr.samples.docs ? ' وصرفنا عينات في ' + arN(fr.samples.docs, 'مستند واحد', 'مستندين', 'مستندات', 'مستنداً') + ' بقيمة ' + arDinar(fr.samples.gross) + ' بسعر القائمة إلى ' + andAr(fr.samples.accounts) + '.' : '')
      + (sat.returnsPct != null ? ' والمرتجعات ' + sat.returnsPct + '% من المبيعات هذا الأسبوع' + (sat.returnsPctMtd != null ? ' و' + sat.returnsPctMtd + '% منذ بداية الشهر' : '') + '، والحد الأقصى ' + retMax + '%.' : '');

    // ======== doctors and clinics (relationships, the clinic base, the field)
    var F = S.field, ln = W.linkage, rep = (sat.repeatAccounts || []), moods = sat.moods || {}, rated = (moods.pleased || 0) + (moods.neutral || 0) + (moods.concerned || 0);
    var base = { field: F, active: ex.active || 0, territory: ex.territory || 0, since: ex.since || null, spread: ex.spread || null, linkage: ln, repeat: rep, gov: (W.team && W.team.govSites) || [],
      requests: { n: sat.requests || 0, onTime: sat.answeredOnTime || 0, open: sat.open || 0 }, moods: { rated: rated, pleased: moods.pleased || 0 },
      newThisMonth: ex.newThisMonth ? ex.newThisMonth.length : null };
    base.title = rep.length >= 2 && rated >= 3 && (moods.pleased || 0) / rated >= 0.6 ? T(rep.length + ' clinics ordered again; doctors pleased on ' + moods.pleased + ' of ' + rated + ' rated visits', arN(rep.length, 'عيادة واحدة كرّرت الشراء', 'عيادتان كرّرتا الشراء', 'عيادات كرّرت الشراء', 'عيادة كرّرت الشراء') + '، وانطباع الأطباء إيجابي في ' + moods.pleased + ' من ' + rated + (rated >= 3 && rated <= 10 ? ' زيارات' : ' زيارة'))
      : F && rep.length >= 2 ? T(F.doctors + ' doctors and staff met; ' + rep.length + ' clinics ordered again', 'قابلنا ' + F.doctors + ' من الأطباء والطاقم، و' + rep.length + ' من العيادات كرّرت الشراء')
      : base.active ? T(base.active + ' clinics have bought from us since ' + dm(base.since || W.from), base.active + ' من العيادات اشترت منا منذ ' + dmAr(base.since || W.from))
      : F ? T(F.clinics + ' clinics visited and ' + F.doctors + ' doctors and staff met', 'زرنا ' + arN(F.clinics, 'عيادة واحدة', 'عيادتين', 'عيادات', 'عيادة') + ' وقابلنا ' + F.doctors + ' من الأطباء والطاقم') : T('Our clinics', 'قاعدة عملائنا من العيادات');
    base.qualifies = !!(F || base.active);
    base.ar = (F ? 'زرنا هذا الأسبوع ' + arN(F.clinics, 'عيادة واحدة', 'عيادتين', 'عيادات', 'عيادة') + ' وقابلنا ' + F.doctors + ' من الأطباء والطاقم' + (F.followUpClinics ? '، وحددنا موعد متابعة في ' + arN(F.followUpClinics, 'عيادة واحدة', 'عيادتين', 'عيادات', 'عيادة') : '') + '.' : '')
      + (rep.length ? ' وكرّرت الشراء: ' + andAr(rep.slice(0, 4)) + '.' : '')
      + (base.gov.length ? ' وغطّينا ' + arN(base.gov.length, 'جهة حكومية واحدة', 'جهتين حكوميتين', 'جهات حكومية', 'جهة حكومية') + '.' : '')
      + (base.active ? ' اشترت منا منذ ' + dmAr(base.since || W.from) + ' ' + base.active + ' من أصل ' + base.territory + ' عيادة في قائمتنا.' : '')
      + (ln && ln.clinicNet > 0 ? ' و' + pct(ln.pct) + ' من مبيعات العيادات هذا الشهر جاءت من عيادات زرناها.' : '');

    // ======== the people: the same rows for everyone, money first (R5, R11)
    var K0 = opts.kpi || {}, invAll = (W.wins && W.wins.invoices) || [];
    var people = reps.map(function(r){
      var p = P[r] || {}, row = { rep: r };
      row.money = p.weekCovered ? { big: kdS(p.week), line: T(pl(p.invoicesValue || 0, 'invoice', 'invoices') + ' with value this week', 'فواتير ذات قيمة هذا الأسبوع: ' + (p.invoicesValue || 0)) }
        : { big: '—', line: T('no sales file for ' + r + ' this week', 'لا يوجد ملف مبيعات باسم ' + r + ' هذا الأسبوع') };
      var cRow = closed ? closed.people.filter(function(x){ return x.rep === r; })[0] : null;
      // the same month line for everyone (this month to date); the closed month on its own line on days 1–10
      var noMonthFile = p.mtdSrc && /no ERP sales file|no invoice of this rep/.test(p.mtdSrc) && !(p.mtd > 0);
      row.month = { text: noMonthFile ? (p.target ? T(mName + ' target ' + kd(p.target) + ' · no sales file this month', 'مستهدف ' + mAr + ' ' + kdS(p.target) + ' · لا ملف مبيعات لهذا الشهر') : T('No ' + mName + ' target and no sales file this month', 'لا مستهدف ولا ملف مبيعات لشهر ' + mAr))
          : T(mName + ' to date: ' + kd(p.mtd || 0) + (p.target ? ' of ' + kd(p.target) : ' (no target)'), 'منذ بداية ' + mAr + ': ' + kdS(p.mtd || 0) + (p.target ? ' من ' + kdS(p.target) : ' (بلا مستهدف)')),
        up: cRow && cRow.up ? T('KD and % both up from ' + closed.prevName, 'أعلى من ' + closed.prevName + ' قيمةً ونسبةً') : '' };
      row.closedLine = cRow && !cRow.noFile ? (cRow.noTarget ? T(closed.name + ' closed: ' + kd(cRow.kd) + ' (no target)', 'إقفال ' + closed.name + ': ' + kdS(cRow.kd) + ' (بلا مستهدف)')
        : T(closed.name + ' closed: ' + kd(cRow.kd) + ' · ' + pct(cRow.pct) + ' of target', 'إقفال ' + closed.name + ': ' + kdS(cRow.kd) + ' · ' + pct(cRow.pct) + ' من المستهدف')) : '';
      // no target, no sales and no field work (the supervisor in a month he does not sell): one line, not a card
      row.quiet = !(p.target > 0) && !(p.mtd > 0) && !p.weekCovered && !p.fieldVisits && !p.calls;
      var myNA = NA.filter(function(w){ return w.rep === r && !isOver(w); }), myPL = PL.filter(function(w){ return w.rep === r && !isOver(w); });
      var myInv = invAll.filter(function(i){ return i.rep === r && !i.channel && !i.internal && i.net >= 100 && !overDocs[i.doc]; })[0];
      var met = function(n){ return T(pl(n, 'doctor or staff member met', 'doctors and staff met'), n + ' من الأطباء والطاقم'); };
      var plDocs = uniq(myPL.map(function(w){ return w.doc; }));
      if(myNA.length) row.signature = { big: kdS(myNA[0].net), line: T('New account ' + cut(myNA[0].account, 34) + ': first order', 'حساب جديد ' + cut(myNA[0].account, 34) + ': أول طلبية'), proof: myNA[0].doc, ar: 'حساب جديد هو ' + myNA[0].account + ' بأول طلبية ' + arDinar(myNA[0].net) };
      else if(myInv){ var inDoc = myPL.filter(function(w){ return w.doc === myInv.doc; }).length;
        row.signature = { big: kdS(myInv.net), line: T('Order at ' + cut(myInv.account, 38) + (inDoc ? ' with ' + pl(inDoc, 'first-time product', 'first-time products') : ''), 'طلبية من ' + cut(myInv.account, 38) + (inDoc ? ' تشمل منتجات تدخل العيادة لأول مرة (' + inDoc + ')' : '')), proof: myInv.doc,
          ar: 'طلبية من ' + myInv.account + ' بـ' + arDinar(myInv.net) + (inDoc ? ' تشمل ' + arN(inDoc, 'منتجاً يدخل العيادة لأول مرة', 'منتجين يدخلان العيادة لأول مرة', 'منتجات تدخل العيادة لأول مرة', 'منتجاً يدخل العيادة لأول مرة') : '') }; }
      else if(myPL.length) row.signature = { big: kdS(sum(myPL, function(w){ return w.net; })), line: myPL.length === 1 ? T('First-time product at ' + cut(myPL[0].account, 34), 'منتج يدخل ' + cut(myPL[0].account, 34) + ' لأول مرة') : T(pl(myPL.length, 'first-time product', 'first-time products') + ' in clinics that already buy', 'منتجات تدخل عيادات عملائنا الحاليين لأول مرة (' + myPL.length + ')'), proof: plDocs[0], proofMore: plDocs.length - 1,
          ar: arN(myPL.length, 'منتج يدخل ' + myPL[0].account + ' لأول مرة', 'منتجان يدخلان العيادات لأول مرة', 'منتجات تدخل العيادات لأول مرة', 'منتجاً يدخل العيادات لأول مرة') };
      else if(p.fieldVisits) row.signature = { big: String(p.fieldVisits), line: T(p.fieldVisits === 1 ? 'clinic visit' : 'clinic visits', arW(p.fieldVisits, 'زيارة عيادة', 'زيارتا عيادات', 'زيارات عيادات', 'زيارة عيادات')) + (p.doctorsMet ? '، '.slice(L ? 0 : 1) + (L ? '' : ' ') + met(p.doctorsMet) : ''), proof: '', ar: arN(p.fieldVisits, 'زيارة ميدانية واحدة', 'زيارتان ميدانيتان', 'زيارات ميدانية', 'زيارة ميدانية') };
      else row.signature = null;
      var jointS = function(n){ return T(pl(n, 'joint visit', 'joint visits'), arN(n, 'زيارة مشتركة', 'زيارتان مشتركتان', 'زيارات مشتركة', 'زيارة مشتركة')); }, fuS = function(n){ return T(pl(n, 'follow-up date set', 'follow-up dates set'), arN(n, 'موعد متابعة محدد', 'موعدا متابعة محددان', 'مواعيد متابعة محددة', 'موعد متابعة محدد')); };
      row.field = p.fieldVisits ? T(pl(p.fieldVisits, 'clinic visit', 'clinic visits'), arN(p.fieldVisits, 'زيارة واحدة', 'زيارتان', 'زيارات', 'زيارة')) + (p.doctorsMet ? ' · ' + met(p.doctorsMet) : '') + (p.joint ? ' · ' + jointS(p.joint) : '')
        : (p.calls ? T(pl(p.calls, 'call', 'calls') + ' logged', arN(p.calls, 'مكالمة مسجلة', 'مكالمتان مسجلتان', 'مكالمات مسجلة', 'مكالمة مسجلة')) : T('no visits logged this week', 'لا زيارات مسجلة هذا الأسبوع'));
      if(row.signature && !row.signature.proof) row.field = p.joint ? jointS(p.joint) + (p.followUps ? ' · ' + fuS(p.followUps) : '') : (p.followUps ? fuS(p.followUps) : '');   // the signature already says the visits
      // the same rows for everyone: the month's discount (a warning when an invoice is above its limit), then the field
      var facts = [], dmx = p.discountMtd || {};
      if(dmx.invoices >= 1) facts.push(dmx.withinLimit === 1 ? { text: T((dmx.invoices === 1 ? 'The clinic invoice' : dmx.invoices === 2 ? 'Both clinic invoices' : 'All ' + dmx.invoices + ' clinic invoices') + ' this month within the discount limits', (dmx.invoices === 1 ? 'فاتورة العيادات' : dmx.invoices === 2 ? 'فاتورتا العيادات' : 'جميع فواتير العيادات (' + dmx.invoices + ')') + ' هذا الشهر ضمن حدود الخصم'), warn: false }
        : { text: T(dmx.within + ' of ' + dmx.invoices + ' clinic invoices this month within the discount limits', 'فواتير العيادات ضمن حدود الخصم هذا الشهر: ' + dmx.within + ' من ' + dmx.invoices), warn: true });
      if(p.logged >= 3 && p.followUps === p.logged) facts.push({ text: T('Follow-up date set on all ' + p.logged + ' visits logged', 'موعد متابعة محدد لجميع الزيارات المسجّلة (' + p.logged + ')'), warn: false });
      if((p.govSites || []).length) facts.push({ text: T(pl(p.govSites.length, 'government site', 'government sites') + ' visited: ', 'جهات حكومية تمت زيارتها (' + p.govSites.length + '): ') + cut(p.govSites.join(' · '), 60), warn: false });
      row.facts = facts.slice(0, 2);
      row.ar = (r === presenter ? 'وأنا' : r) + ': ' + (row.quiet ? 'بلا مستهدف ولا ملف مبيعات هذا الشهر' : p.weekCovered ? arDinar(p.week) + ' هذا الأسبوع' : 'لا يوجد ملف مبيعات لهذا الأسبوع') + (row.signature && row.signature.proof ? '، أبرزها ' + row.signature.ar : '') + '.'
        + (cRow && !cRow.noFile && !cRow.noTarget ? ' ' + arOfM(prevM) + ': ' + pct(cRow.pct) + ' من المستهدف' + (cRow.up ? '، أعلى من الشهر الذي قبله قيمةً ونسبةً' : '') + '.' : '');
      return row; });

    // ======== next week, by name, and last week's plan against what was done
    var lp = W.lastPlan, lpN = lp ? lp.planned + lp.followUps : 0, lpD = lp ? lp.plannedDone + lp.followUpsDone : 0;
    var next = { planned: (S.next || {}).planned || 0, followUps: (S.next || {}).followUps || 0, from: W.nextFrom, to: W.nextTo, keyDue: K, booked: booked,
      people: reps.map(function(r){ var n = nx[r] || { planned: [], followUps: [], aMissingInfo: [] }; return { rep: r, planned: n.planned, followUps: n.followUps, keyDue: n.aMissingInfo || [] }; }),
      toInvoice: awaiting, lastPlan: lp, lastPlanOk: !!(lp && lpN >= 3 && lpD / lpN >= 0.7) };
    var nParts = []; if(next.planned) nParts.push(T(pl(next.planned, 'visit planned', 'visits planned'), arN(next.planned, 'زيارة مخططة', 'زيارتان مخططتان', 'زيارات مخططة', 'زيارة مخططة'))); if(next.followUps) nParts.push(T(pl(next.followUps, 'follow-up due', 'follow-ups due'), arN(next.followUps, 'متابعة مستحقة', 'متابعتان مستحقتان', 'متابعات مستحقة', 'متابعة مستحقة')));
    var doParts = [K ? T(pl(K, 'key account', 'key accounts'), arN(K, 'حساب رئيسي', 'حسابان رئيسيان', 'حسابات رئيسية', 'حساباً رئيسياً')) : '', pipe.length ? T(pl(pipe.length, 'prospect', 'prospects'), arN(pipe.length, 'عميل محتمل', 'عميلان محتملان', 'عملاء محتملين', 'عميلاً محتملاً')) : '', awKd > 0 ? T(kd(awKd) + ' to invoice', kdS(awKd) + ' بانتظار الفوترة') : ''].filter(Boolean);
    next.title = doParts.length ? T('Next week: ' + andList(doParts), 'الأسبوع القادم: ' + andAr(doParts)) : nParts.length ? T('Next week: ' + nParts.join(' and '), 'الأسبوع القادم: ' + nParts.join(' و')) : K ? T('Next week: ' + pl(K, 'key account', 'key accounts') + ' still to visit in ' + mName, 'الأسبوع القادم: ' + arN(K, 'حساب رئيسي لم يُزر بعد', 'حسابان رئيسيان لم يُزارا بعد', 'حسابات رئيسية لم تُزر بعد', 'حساباً رئيسياً لم يُزر بعد') + ' في ' + mAr) : T('Next week', 'الأسبوع القادم');
    next.ar = 'الأسبوع القادم: ' + (next.planned ? arN(next.planned, 'زيارة واحدة مخططة', 'زيارتان مخططتان', 'زيارات مخططة', 'زيارة مخططة') : 'لم تُحفظ زيارات مخططة بعد') + (next.followUps ? ' و' + arN(next.followUps, 'متابعة واحدة مستحقة', 'متابعتان مستحقتان', 'متابعات مستحقة', 'متابعة مستحقة') : '')
      + (K ? '، وأولويتنا ' + arN(K, 'حساب رئيسي واحد لم يُزر', 'حسابان رئيسيان لم يُزارا', 'حسابات رئيسية لم تُزر', 'حساباً رئيسياً لم يُزر') + ' هذا الشهر' : '') + '.'
      + (awKd > 0 ? ' ونفوتر طلبيات ميدانية بقيمة ' + arDinar(awKd) + '.' : '');

    // ======== the close: three commitments, the optional ask, the recap
    var commits = [];
    var keyTop = [].concat.apply([], aInfo.map(function(a){ return a.list; })).filter(function(x){ return !x.planned; }).sort(function(x, y){ return y.kd - x.kd; });
    var tcN = function(n){ return String(n || '').replace(/\s+/g, ' ').trim().replace(/\b([a-z])([a-z]*)/g, function(m, a, b){ return a.toUpperCase() + b; }); };   // as the pages write clinic names
    var keyNames = keyTop.slice(0, 3).map(function(x){ return cut(tcN(x.name), 22) + (x.kd > 0 ? ' (' + kdS(x.kd) + ')' : ''); }), keyMore = Math.max(0, keyTop.length - 3);
    if(K) commits.push({ text: T('Key accounts: ' + (booked ? booked + ' of the ' + K + ' booked; ' : '') + 'visit ' + (booked ? 'the rest' : 'the ' + K + ' still due in ' + mName) + (keyNames.length ? ', first ' + andList(keyNames) + (keyMore ? ' and ' + keyMore + ' more' : '') : ''),
        'الحسابات الرئيسية: ' + (booked ? booked + ' من ' + K + ' مجدولة؛ ' : '') + 'زيارة ' + (booked ? 'البقية' : 'الـ' + K + ' المتبقية في ' + mAr) + (keyNames.length ? '، بدءاً بـ' + andAr(keyNames) + (keyMore ? ' و' + keyMore + ' أخرى' : '') : '')),
      ar: 'الحسابات الرئيسية: زيارة الـ' + K + ' المتبقية هذا الشهر' + (keyNames.length ? '، بدءاً بـ' + andAr(keyTop.slice(0, 3).map(function(x){ return tcN(x.name); })) : '') });
    if(next.followUps || pipe.length) commits.push({ text: L ? 'المتابعات: ' + [next.followUps ? 'المستحقة الأسبوع القادم (' + next.followUps + ')' : '', pipe.length ? 'العيادات المحتملة التي زرناها هذا الأسبوع (' + pipe.length + ')' : ''].filter(Boolean).join('، إضافةً إلى ')
      : 'Follow-ups: ' + [next.followUps ? (next.followUps === 1 ? 'the one due next week' : 'the ' + next.followUps + ' due next week') : '', pipe.length ? (pipe.length === 1 ? 'the prospect clinic visited this week' : 'the ' + pipe.length + ' prospect clinics visited this week') : ''].filter(Boolean).join(', plus '),
      ar: 'المتابعات: ' + [next.followUps ? arN(next.followUps, 'متابعة واحدة مستحقة', 'متابعتان مستحقتان', 'متابعات مستحقة', 'متابعة مستحقة') : '', pipe.length ? arN(pipe.length, 'عيادة محتملة واحدة', 'عيادتان محتملتان', 'عيادات محتملة', 'عيادة محتملة') : ''].filter(Boolean).join(' و') });
    var mny = []; if(awKd > 0) mny.push(T('invoice the ' + kd(awKd) + ' taken in the field', 'فوترة الطلبيات الميدانية البالغة ' + kdS(awKd))); if(push.length) mny.push(T('push ', awKd > 0 ? 'والتركيز على بيع ' : 'التركيز على بيع ') + listS(push.map(function(b){ return bn(b.brand); })) + T(' (' + kd(pushKd) + ' short)', ' (المتبقي ' + kdS(pushKd) + ')'));
    if(mny.length) commits.push({ text: L ? mny.join('؛ ') : mny[0].charAt(0).toUpperCase() + mny[0].slice(1) + (mny[1] ? '; ' + mny[1] : ''), ar: [awKd > 0 ? 'فوترة ' + arDinar(awKd) + ' من الطلبيات الميدانية' : '', push.length ? 'التركيز على بيع ' + andAr(push.map(function(b){ return bn(b.brand); })) : ''].filter(Boolean).join(' و') });
    var close = { title: T('What you will see next Thursday', 'ما سننجزه ونعرضه الخميس القادم'), kicker: T('Our commitments for ', 'التزاماتنا لأسبوع ') + rangeS(W.nextFrom, addDaysStr(W.nextFrom, 4)), commits: commits.slice(0, 3), ask: opts.ask ? cut(String(opts.ask).trim(), 90) : '',
      recap: T('This week: ', 'هذا الأسبوع: ') + [cov ? T(money.tiles[0].big + ' invoiced', 'مبيعات مفوترة ' + money.tiles[0].big) : '', cov ? T(money.tiles[2].big + ' new business', 'أعمال جديدة ' + money.tiles[2].big) : '', cov && mg.discount != null ? T(p1(mg.discount) + ' average discount', 'متوسط الخصم ' + p1(mg.discount)) : '', tTgt > 0 ? T(kd(tMtd) + ' of ' + kd(tTgt) + ' in ' + mName, mAr + ': ' + kdS(tMtd) + ' من مستهدف ' + kdS(tTgt)) : ''].filter(Boolean).join(' · ') };
    close.ar = 'التزامنا للأسبوع القادم ونعرض نتيجته يوم الخميس: ' + andAr(close.commits.map(function(c){ return c.ar; })) + '.' + (close.ask ? ' وطلبنا من الإدارة: ' + close.ask + '.' : '');

    // ======== the cover line: money, never the presenter's own sale (R11)
    // the team's new business (the presenter's own part unnamed); when all of
    // it is the presenter's, the week's money leads instead
    var naNP = NA.filter(function(w){ return w.rep !== presenter; }), nbNP = naNP.length + PL.filter(function(w){ return w.rep !== presenter; }).length;
    var presKd = sum(NA.concat(PL).filter(function(w){ return w.rep === presenter; }), function(w){ return w.net; });
    var closedUp = !!(closed && closed.prev && closed.team.kd > closed.prev.kd && closed.team.pct > closed.prev.pct);
    var cover = closedUp ? closed.title + ' (' + closed.prevName + ' ' + pct(closed.prev.pct) + ')'
      : !nbNP || presKd > nbKd / 2 ? (cov ? money.title : null)
      : !NA.length && PL.length ? T(kd(firstKd) + ' from ' + pl(PL.length, 'first-time product', 'first-time products') + ' in clinics that already buy', kdS(firstKd) + ' من ' + arN(PL.length, 'منتج يدخل', 'منتجين يدخلان', 'منتجات تدخل', 'منتجاً يدخل') + ' عيادات عملائنا لأول مرة')
      : naNP.length === 1 && NA.length === 1 ? T(kd(nbKd) + ' of new business: new account ' + cut(naNP[0].account, 24) + (PL.length ? ' and ' + pl(PL.length, 'first-time product', 'first-time products') : ''),
          kdS(nbKd) + ' أعمال جديدة: الحساب الجديد ' + cut(naNP[0].account, 24) + (PL.length ? ' و' + arN(PL.length, 'منتج يدخل العيادة لأول مرة', 'منتجان يدخلان العيادات لأول مرة', 'منتجات تدخل العيادات لأول مرة', 'منتجاً يدخل العيادات لأول مرة') : ''))
      : T(kd(nbKd) + ' of new business: ' + nbParts.slice(0, 2).join(' and '), kdS(nbKd) + ' أعمال جديدة: ' + nbS.slice(0, 2).join(' و'));

    // ======== left out of the main pages (the notes say where it is)
    var excluded = [];
    if(plan && plan.pace != null) excluded.push('الإسقاط الخطي للشهر ' + pct(plan.pace) + ' (A3)');
    var H = W.history || [], hc = H[H.length - 1] || {}, hp = H.length > 1 ? H[H.length - 2] : null;
    if(hp && hc.sales != null && hp.sales != null) excluded.push('المبيعات مقابل الأسبوع الماضي: ' + num(hc.sales) + ' مقابل ' + num(hp.sales) + ' (A5)');
    if(hp && hc.invoices != null && hp.invoices != null && hc.invoices < hp.invoices) excluded.push('الفواتير ' + hc.invoices + ' مقابل ' + hp.invoices + ' (A5)');
    if(hp && hc.placements != null && hp.placements != null && hc.placements < hp.placements) excluded.push('المنتجات التي دخلت العيادات لأول مرة ' + hc.placements + ' مقابل ' + hp.placements + ' (A5)');
    if(brands.small) excluded.push('مستهدفات العلامات الصغيرة (A10b)');
    return { lang: L ? 'ar' : 'en', money: money, closed: closed, plan: plan, newBiz: newBiz, brands: brands, price: price, base: base, people: people, next: next, close: close, cover: cover ? cut(cover, 70) : null, excluded: excluded,
      checks: (W.checks || []).map(function(c){ return L && c.ar ? Object.assign({}, c, { text: c.ar }) : c; }) };
  }
  // The week's achievements for management, strongest first: only things that
  // went well and are true in the figures (a record against the last 8 weeks,
  // growth on last week, brands at target, people on pace, new accounts and
  // products, the biggest invoice, field work). A weak measure is never
  // written here — it stays visible in its own table. Pure; from weeklyReport.
  function weeklyHighlights(w, opts){
    var bn = (opts && opts.brandName) || function(b){ return b; };
    var out = [], H = (w.history || []).filter(function(h){ return h.covered; }), cur = H.length && H[H.length - 1].current ? H[H.length - 1] : null;
    var prev = H.filter(function(h){ return !h.current; });
    var kd = function(n){ return 'KD ' + Math.round(n).toLocaleString('en-US'); };
    var pct = function(x){ return Math.round(x * 100) + '%'; };
    var add = function(score, text){ out.push({ score: score, text: text }); };
    // a record needs at least 3 earlier weeks with a figure for the same measure (a week with no file is no figure)
    var best = function(f){ if(!cur) return false; var v = f(cur), pv = prev.map(f).filter(function(p){ return p != null; }); return v > 0 && pv.length >= 3 && pv.every(function(p){ return v > p; }); };
    var wk = (w.history || []).length;
    // sales against earlier weeks
    if(w.salesCovered && cur){
      if(best(function(h){ return h.sales; })) add(100, 'Best sales week of the last ' + wk + ': ' + kd(cur.sales) + ' invoiced.');
      else if(w.team.prevWeek > 0 && w.team.week > w.team.prevWeek) add(90, 'Sales up ' + pct((w.team.week - w.team.prevWeek) / w.team.prevWeek) + ' on last week: ' + kd(w.team.week) + ' against ' + kd(w.team.prevWeek) + '.');
      else if(prev.length >= 3){ var avg = prev.reduce(function(a, h){ return a + h.sales; }, 0) / prev.length; if(avg > 0 && cur.sales > avg) add(80, kd(cur.sales) + ' invoiced — ' + pct((cur.sales - avg) / avg) + ' above the average of the previous ' + prev.length + ' weeks.'); }
      (w.reps || []).forEach(function(rep){ if(best(function(h){ return h.byRep[rep]; })) add(85, 'Best week of the last ' + wk + ' for ' + rep + ': ' + kd(cur.byRep[rep]) + '.'); });
      if(best(function(h){ return h.accounts; })) add(70, 'Most accounts invoiced in ' + wk + ' weeks: ' + cur.accounts + '.');
      if(best(function(h){ return h.placements; })) add(72, 'Most new product placements in ' + wk + ' weeks: ' + cur.placements + '.');
    }
    // the month
    (w.reps || []).forEach(function(rep){ var p = w.perRep[rep];
      if(p.pct != null && p.pct >= 1) add(95, rep + ' has already reached the month\'s target: ' + pct(p.pct) + ' (' + kd(p.mtd) + ').');
      else if(p.paceRule && p.paceRule.state === 'ahead') add(88, rep + ' is on pace to exceed the month\'s target (' + p.paceRule.pct + '%).'); });   // the one pace rule (paceOf), as the weekly story
    var bOk = (w.brands || []).filter(function(b){ return b.target > 0 && b.mtd >= b.target; }).sort(function(a, b){ return b.mtd / b.target - a.mtd / a.target; });
    if(bOk.length) add(87, bOk.length + ' brand' + (bOk.length === 1 ? '' : 's') + ' already at or above the month\'s target: ' + bOk.slice(0, 4).map(function(b){ return bn(b.brand) + ' ' + pct(b.mtd / b.target); }).join(', ') + '.');
    // wins of the week
    var wins = w.wins || { newAccounts: [], reactivated: [], placements: [], samples: [], invoices: [] };
    if(wins.newAccounts.length) add(84, wins.newAccounts.length + ' new account' + (wins.newAccounts.length === 1 ? '' : 's') + ' placed a first order: ' + wins.newAccounts.slice(0, 3).map(function(x){ return x.account; }).join(', ') + (wins.newAccounts.length > 3 ? '…' : '') + '.');
    if(wins.reactivated.length) add(78, wins.reactivated.length + ' account' + (wins.reactivated.length === 1 ? '' : 's') + ' ordering again after 60+ days: ' + wins.reactivated.slice(0, 3).map(function(x){ return x.account; }).join(', ') + '.');
    if(wins.placements.length) add(76, wins.placements.length + ' new product placement' + (wins.placements.length === 1 ? '' : 's') + ' in existing accounts — e.g. ' + wins.placements[0].product + ' at ' + wins.placements[0].account + '.');
    var top = (wins.invoices || []).filter(function(i){ return i.net > 0; });
    if(w.salesCovered && top.length){
      var lead = (w.reps || []).slice().sort(function(a, b){ return w.perRep[b].week - w.perRep[a].week; })[0];
      if(lead && w.perRep[lead].week > 0) add(60, lead + ' led the week with ' + kd(w.perRep[lead].week) + ' invoiced (' + w.perRep[lead].invoices + ' invoice' + (w.perRep[lead].invoices === 1 ? '' : 's') + ').');
      add(58, 'Largest invoice of the week: KD ' + groupThousands(top[0].net.toFixed(3)) + ' — ' + top[0].account + ' (' + top[0].rep + ').');
      if(cur && cur.invoices) add(50, cur.invoices + ' invoice' + (cur.invoices === 1 ? '' : 's') + ' to ' + cur.accounts + ' account' + (cur.accounts === 1 ? '' : 's') + ' this week.');
    }
    if(wins.samples.length) add(40, 'Samples placed at ' + wins.samples.length + ' account' + (wins.samples.length === 1 ? '' : 's') + ' to open the next orders.');
    // field work
    var fv = (w.reps || []).reduce(function(a, r){ return a + w.perRep[r].fieldVisits; }, 0), dm = (w.reps || []).reduce(function(a, r){ return a + w.perRep[r].doctorsMet; }, 0);
    if(cur && best(function(h){ return h.fieldVisits; })) add(74, 'Most field visits in ' + wk + ' weeks: ' + fv + '.');
    else if(fv) add(45, fv + ' field visit' + (fv === 1 ? '' : 's') + (dm ? ' and ' + dm + ' doctor' + (dm === 1 ? '' : 's') + ' met' : '') + ' this week.');
    // margin kept, clients served well, the pipeline growing — only when true
    var mg = w.margin;
    if(mg && mg.discount != null && mg.invoices >= 2){
      if(mg.avgPrev != null && mg.discount <= mg.avgPrev - 1) add(82, 'More margin kept: average discount ' + mg.discount + '% against ' + mg.avgPrev + '% over the previous weeks.');
      if(mg.withinLimit === 1) add(71, 'Every invoice within the discount limits (' + mg.invoices + ' invoices, average ' + mg.discount + '%).');
    }
    var sat = w.satisfaction;
    if(sat){
      if(sat.repeatAccounts.length >= 2) add(66, sat.repeatAccounts.length + ' clinics ordered again this week: ' + sat.repeatAccounts.slice(0, 3).join(', ') + (sat.repeatAccounts.length > 3 ? '…' : '') + '.');
      if(sat.requests && sat.answeredOnTime === sat.requests) add(64, 'Every client request answered on time (' + sat.requests + ').');
      var rated = sat.moods.pleased + sat.moods.neutral + sat.moods.concerned;
      if(rated >= 3 && sat.moods.pleased / rated >= 0.6) add(68, 'Doctors pleased on ' + sat.moods.pleased + ' of ' + rated + ' visits rated this week.');
    }
    var ex = w.expansion;
    if(ex){
      if(ex.newThisMonth && ex.newThisMonth.length >= 2) add(75, ex.newThisMonth.length + ' new clinics opened this month so far.');
      if(ex.pipeline.length >= 2) add(52, ex.pipeline.length + ' clinics in the pipeline: visited this week, not buying yet — ' + ex.pipeline.slice(0, 3).map(function(p){ return p.clinic; }).join(', ') + (ex.pipeline.length > 3 ? '…' : '') + '.');
    }
    var aT = (w.reps || []).reduce(function(a, r){ return a + w.perRep[r].aTotal; }, 0), aV = (w.reps || []).reduce(function(a, r){ return a + w.perRep[r].aVisited; }, 0);
    if(aT && aV) add(aV === aT ? 73 : 35, (aV === aT ? 'Every key (A) account visited this month: ' : 'Key (A) accounts visited this month: ') + aV + ' of ' + aT + '.');
    return out.sort(function(a, b){ return b.score - a.score; }).map(function(x){ return x.text; });
  }
  // The last day the uploaded sales files cover in the current month (null = none).
  // With a rep: only files that carry that rep's salesman — a file exported
  // for one salesman says nothing about the others' sales.
  function erpMonthCovered(data, rep){
    var today = data.today, mStart = today.slice(0, 7) + '-01', out = null;
    erpPeriodsOf(data.erpSales).forEach(function(p){
      if(!(p.to >= mStart && p.from <= today)) return;
      if(rep && p.repMap && Object.keys(p.repMap).length && !Object.keys(p.repMap).some(function(sm){ return p.repMap[sm] === rep; })) return;
      var to = p.to > today ? today : p.to;
      if(!out || to > out) out = to;
    });
    return out;
  }
  // The month's achieved figure for one rep. Owner's rule: the ERP sales
  // files are the ONLY measure of achievement (every invoice line of the
  // rep's salesman, day by day). The DSR supplies the targets only — per
  // brand, per rep and for the team — and its achieved column is never used.
  function monthAchievement(rep, data, mtdMap){
    var em = (mtdMap || erpMtd(data))[rep];
    if(em && em.amount != null){
      return { amount: em.amount, src: 'ERP to ' + fmtDate(em.covered) + (em.complete ? '' : ' (partial month)'), asOf: em.covered, basis: 'erp', complete: em.complete, alt: null };
    }
    var covered = erpMonthCovered(data, rep);
    if(covered) return { amount: 0, src: 'ERP to ' + fmtDate(covered), asOf: covered, basis: 'erp', complete: true, alt: null }; // files cover the month, no invoice for this rep yet
    var other = erpMonthCovered(data);
    if(other) return { amount: 0, src: 'no invoice of this rep in the ERP files uploaded (to ' + fmtDate(other) + ')', asOf: null, basis: 'erp', complete: false, alt: null }; // files exist, but none carries this rep's salesman
    return { amount: 0, src: 'no ERP sales file for this month yet', asOf: null, basis: 'none', complete: false, alt: null };
  }
  function teamAchievement(reps, data){
    var mtd = erpMtd(data), rows = [];
    (reps || []).forEach(function(r){ var t = (data.targets || {})[r] || {}; if(t.revenue > 0) rows.push({ rep: r, goal: t.revenue, ach: monthAchievement(r, data, mtd).amount }); });
    var goal = rows.reduce(function(s, x){ return s + x.goal; }, 0), ach = rows.reduce(function(s, x){ return s + (x.ach || 0); }, 0);
    return { n: rows.length, goal: Math.round(goal * 1000) / 1000, ach: Math.round(ach * 1000) / 1000, pct: goal > 0 ? Math.round(ach / goal * 100) : null, rows: rows };
  }

  // ---- MANAGEMENT DASHBOARD (supervisor, v123) ----
  // The figures of the management dashboard (18-exec-dashboard.js only lays
  // them out): the month's invoiced sales against the DSR target, what is
  // left and what it needs a working day, the month-end projection, the same
  // days of last month and of the same month a year before, the year so far,
  // the month day by day, new customers, customers' activity, field work as
  // logged in the app, the follow-ups outstanding, the customers to act on,
  // and the month by person, customer, brand and product — for the team or
  // one person, all brands or one, any month up to the running one; and for
  // one row of the screen, what a customer bought or who bought a product
  // (execDrill). Every sales figure is a person's month figure
  // (monthAchievement, the Today card's) or a part of it taken from the same
  // lines (erpMonthLines: erpRowRep's rule — the clinic's owner, a handover
  // by repSince, a shared account by the salesman), split so that the parts
  // shown add up to the total shown (centsSplit). The DSR gives the targets
  // only. A month no sales file covers has no sales figure (never a 0); a
  // person the files do not hold is named, never counted as 0. Visits and
  // orders logged in the app are never called sales. Pure: nothing is
  // written, nothing is kept between calls.

  // Working days (Sun–Thu) of a month counted to a cut-off — the last day the
  // sales files cover: `done` up to and including it, `left` after it (the
  // weekly deck's month plan counts them the same way). No cut-off: none done.
  function monthWorkdays(month, asOf){
    var from = month + '-01', to = erpMonthEnd(month);
    var cut = asOf && asOf >= from ? (asOf > to ? to : asOf) : null;
    var total = workingDaysBetween(from, to), done = cut ? workingDaysBetween(from, cut) : 0;
    return { total: total, done: done, left: total - done, asOf: cut };
  }
  function xdR2(x){ return Math.round(x * 1000) / 1000; }
  function xdSum(a, f){ return a.reduce(function(s, x){ return s + (Number(f(x)) || 0); }, 0); }
  function xdMax(a){ return a.reduce(function(m, x){ return x && (!m || x > m) ? x : m; }, null); }
  function xdMin(a){ return a.reduce(function(m, x){ return x && (!m || x < m) ? x : m; }, null); }
  function xdDayOf(s){ return parseInt(String(s).slice(8, 10), 10); }
  // day `day` of month `m` — its last day when the month is shorter
  function xdDay(m, day){ var n = getMonthDates(m + '-01').length; return m + '-' + String(Math.min(day, n)).padStart(2, '0'); }
  function xdProductKey(name, brand){ return String(name || '').trim().toLowerCase() + '\u0001' + brand; }
  // A, B, C … before no class, Closed last (a branch family takes its best open branch's class)
  function xdClsRank(cls){ return cls === 'Closed' ? '\uffff' : cls ? String(cls) : '\ufffe'; }
  // The class of an account's clinic ({ clinicId, family }): a branch family's
  // best branch, a clinic's own; null for an account that is not a clinic.
  function xdClsOf(a, byId, fams){
    if(a.family && fams.fams[a.family]) return fams.fams[a.family].ids.map(function(id){ return byId[id] ? byId[id].cls || null : null; })
      .sort(function(x, y){ return erpCmp(xdClsRank(x), xdClsRank(y)); })[0] || null;
    return a.clinicId != null && byId[a.clinicId] ? byId[a.clinicId].cls || null : null;
  }
  // The view a call asks for: the month (never one after today's), the team,
  // one person or all of it, one brand or all.
  function xdView(data, opts){
    var today = String(data.today || ''), cur = today.slice(0, 7);
    var month = /^\d{4}-(0[1-9]|1[0-2])$/.test(opts.month || '') && opts.month <= cur ? opts.month : cur, mEnd = erpMonthEnd(month);
    var team = (opts.reps || []).filter(function(r, i, a){ return !!r && a.indexOf(r) === i; });
    var one = opts.rep && opts.rep !== 'all' ? opts.rep : null;
    return { today: today, month: month, current: month === cur, from: month + '-01', mEnd: mEnd, to: month === cur ? today : mEnd, days: xdDayOf(mEnd),
      team: team, one: one, people: one ? [one] : team, brand: opts.brand && opts.brand !== 'all' ? normBrand(opts.brand) : null };
  }
  // One person's DSR target for a month card: the running month as the Today
  // card shows it (live — the stored target; `stale` = the other month it
  // belongs to, until this month's DSR is uploaded), any other month its own
  // (targetOf — never another month's). `brands` = the DSR's brand split by
  // normBrand. null = no target on file.
  function execTargetOf(data, rep, month, live){
    var t = live ? ((data.targets || {})[rep] || {}) : targetOf(data, rep, month);
    if(!t || !(t.revenue > 0)) return null;
    var m = live ? (t.month || (t.achievedAsOf ? String(t.achievedAsOf).slice(0, 7) : null)) : month, brands = Object.create(null);
    Object.keys(t.brands || {}).forEach(function(k){ var v = Number(t.brands[k]); if(v > 0){ var b = normBrand(k); brands[b] = (brands[b] || 0) + v; } });
    return { revenue: t.revenue, brands: brands, stale: live && m && m !== month ? m : null };
  }
  function execTargetAmount(t, brand){ return !t ? null : !brand ? t.revenue : t.brands[brand] > 0 ? xdR2(t.brands[brand]) : null; }
  // The month figure of some people as of `to` (a day of `month`). Each
  // person's figure is monthAchievement's. measured = a sales file holds the
  // person's month (monthlyTrend's rule: a file without her salesman says
  // nothing about her); otherwise `why` says what is missing — 'nofile' (no
  // sales file covers the month) or 'notinfiles' (the files hold no line of
  // hers) — and there is no amount. With a brand, or detail: `brands` = her
  // month split by brand from the same lines (erpMonthLines), the parts adding
  // up to her figure as shown (centsSplit), and with a brand her amount is
  // that brand's part. detail: also the products of each of these people and
  // their days (of the brand, when one is given), raw sums, and the last day a
  // line is dated. cellsOf(rep, amount): anyone's month split by brand so.
  function execMonthFigures(data, month, to, people, brand, detail){
    var d = Object.assign({}, data, { today: to }), from = month + '-01', mtd = erpMtd(d);
    var raw = Object.create(null), prod = Object.create(null), days = Object.create(null), daysBy = Object.create(null), last = null;
    if(brand || detail) erpMonthLines(d, from, to, function(r, p, who){
      if(!who) return;
      var b = normBrand(r.brand), rb = raw[who] || (raw[who] = Object.create(null));
      rb[b] = (rb[b] || 0) + r.net;
      if(!detail || people.indexOf(who) < 0 || (brand && b !== brand)) return;
      days[r.date] = (days[r.date] || 0) + r.net; if(!last || r.date > last) last = r.date;
      var dw = daysBy[who] || (daysBy[who] = Object.create(null)); dw[r.date] = (dw[r.date] || 0) + r.net;
      var name = String(r.product || '').trim(), key = xdProductKey(name, b), pw = prod[who] || (prod[who] = Object.create(null));
      var x = pw[key] || (pw[key] = { key: key, name: name, brand: b, net: 0, qty: 0, docs: Object.create(null) });
      x.net += r.net; x.qty += Number(r.qty) || 0; if(r.type !== 'return') x.docs[r.doc] = 1;
    });
    var cellsOf = function(rep, amount){
      var cells = Object.create(null), rb = raw[rep];
      if(rb){ var ks = Object.keys(rb).sort(), sp = centsSplit(ks.map(function(k){ return rb[k]; }), amount); ks.forEach(function(k, i){ cells[k] = sp[i]; }); }
      return cells;
    };
    var figs = people.map(function(rep){
      var a = monthAchievement(rep, d, mtd), ok = a.basis === 'erp' && !!a.asOf, cells = ok ? cellsOf(rep, a.amount) : Object.create(null);
      return { rep: rep, measured: ok, amount: ok ? (brand ? (cells[brand] || 0) : a.amount) : null, total: ok ? a.amount : null,
        asOf: ok ? a.asOf : null, complete: ok && !!a.complete, why: ok ? null : a.basis === 'none' ? 'nofile' : 'notinfiles', brands: cells };
    });
    return { month: month, from: from, to: to, filesTo: erpMonthCovered(d), mtd: mtd, figs: figs, products: prod, days: days, daysBy: daysBy, last: last, cellsOf: cellsOf };
  }
  // The view's month: every person's figure, those measured, and their sum;
  // offTeam (a team view): the people the files credit in the month who are
  // not on the team — named with their figure (with a brand: those with a
  // line of it, and that part), never added to the team's.
  function xdSales(data, V){
    var F = execMonthFigures(data, V.month, V.to, V.people, V.brand, true), fig = Object.create(null);
    F.figs.forEach(function(f){ fig[f.rep] = f; });
    var got = F.figs.filter(function(f){ return f.measured; });
    var offTeam = V.one ? [] : Object.keys(F.mtd).filter(function(r){ return V.team.indexOf(r) < 0; }).sort().map(function(r){
      if(!V.brand) return { rep: r, amount: F.mtd[r].amount };
      var cells = F.cellsOf(r, F.mtd[r].amount);
      return erpOwn(cells, V.brand) ? { rep: r, amount: cells[V.brand] } : null;
    }).filter(Boolean);
    return { F: F, fig: fig, got: got, amount: got.length ? xdR2(xdSum(got, function(f){ return f.amount; })) : null, offTeam: offTeam };
  }
  // The month by product: each person's products of a brand add up to her
  // part of that brand as shown (centsSplit), and a product's row is the sum
  // of the people's parts (byRep, in KD) — so the products add up to each
  // brand's row and to the month, a person's part reads the same in every
  // view, and a product reads the same with all brands or with its own.
  function xdProducts(S){
    var rows = Object.create(null), order = [];
    S.got.forEach(function(f){
      var pw = S.F.products[f.rep], byB = Object.create(null);
      if(!pw) return;
      Object.keys(pw).sort().forEach(function(k){ var x = pw[k]; (byB[x.brand] || (byB[x.brand] = [])).push(x); });
      Object.keys(byB).sort().forEach(function(b){
        var list = byB[b], sp = centsSplit(list.map(function(x){ return x.net; }), f.brands[b] || 0);
        list.forEach(function(x, i){
          var row = rows[x.key], c = Math.round(sp[i] * 1000);
          if(!row){ row = rows[x.key] = { key: x.key, name: x.name, brand: x.brand, cents: 0, qty: 0, docs: Object.create(null), byRep: Object.create(null) }; order.push(x.key); }
          row.cents += c; row.qty += x.qty; row.byRep[f.rep] = (row.byRep[f.rep] || 0) + c;
          Object.keys(x.docs).forEach(function(dc){ row.docs[dc] = 1; });
        });
      });
    });
    return order.map(function(k){ var x = rows[k], by = Object.create(null);
      Object.keys(x.byRep).forEach(function(r){ by[r] = x.byRep[r] / 1000; });
      return { key: x.key, name: x.name, brand: x.brand, net: x.cents / 1000, qty: Math.round(x.qty * 1000) / 1000, invoices: Object.keys(x.docs).length, byRep: by }; })
      .sort(function(a, b){ return b.net - a.net || erpCmp(a.name, b.name) || erpCmp(a.brand, b.brand); });
  }
  // The month's customers: the Clinics screen's list (monthCustomerSales) for
  // the people and brand of the view. Each person's clinics + online /
  // channels + ignored accounts add up to her figure as shown, her clinic
  // accounts to her clinics part and her online / channel accounts to that
  // part (an account two people invoiced: the sum of their parts), so the
  // accounts listed add up to `listed` (clinics + channels); `cls` = the
  // clinic's class (a branch family: its best branch's), null for an account
  // that is not a clinic. A month nobody's files hold has no totals (null,
  // never 0). `each`: the caller's own look at every line (the drill-down).
  function xdCustomers(data, V, S, each){
    var clinics = data.clinics || [], byId = Object.create(null), fams = clinicFamilies(clinics);
    clinics.forEach(function(c){ if(c && c.id != null && !(c.id in byId)) byId[c.id] = c; });
    var kinds = Object.create(null), mine = Object.create(null), chan = Object.create(null);
    var MS = monthCustomerSales(data, { month: V.month, rep: V.one || 'all', reps: V.one ? null : V.people, brand: V.brand, each: function(key, r, who, m){
      var k = kinds[who] || (kinds[who] = [0, 0, 0]);
      k[key == null ? 2 : m.channel ? 1 : 0] += r.net;
      if(key != null){ var o = mine[who] || (mine[who] = Object.create(null)); o[key] = (o[key] || 0) + r.net; chan[key] = m.channel ? 1 : 0; }
      if(each) each(key, r, who, m);
    } });
    var cents = [0, 0, 0, 0], acc = Object.create(null);
    var people = MS.people.map(function(p){
      var f = S.fig[p.rep], total = f && f.measured ? f.amount : p.total, sp = centsSplit(kinds[p.rep] || [0, 0, 0], total), o = mine[p.rep] || Object.create(null);
      [total, sp[0], sp[1], sp[2]].forEach(function(v, i){ cents[i] += Math.round(v * 1000); });
      [0, 1].forEach(function(kind){
        var ks = Object.keys(o).filter(function(k){ return chan[k] === kind; }).sort(), parts = centsSplit(ks.map(function(k){ return o[k]; }), sp[kind]);
        ks.forEach(function(k, i){ acc[k] = (acc[k] || 0) + Math.round(parts[i] * 1000); });
      });
      return { rep: p.rep, total: total, clinics: sp[0], channels: sp[1], ignored: sp[2] };
    }).sort(function(x, y){ return y.total - x.total || erpCmp(x.rep, y.rep); });
    var ok = S.got.length > 0;
    var totals = { total: ok ? cents[0] / 1000 : null, clinics: ok ? cents[1] / 1000 : null, channels: ok ? cents[2] / 1000 : null,
      ignored: ok ? cents[3] / 1000 : null, listed: ok ? (cents[1] + cents[2]) / 1000 : null };
    var accounts = MS.accounts.map(function(a){ return Object.assign({}, a, { net: (acc[a.key] || 0) / 1000, cls: xdClsOf(a, byId, fams) }); })
      .sort(function(x, y){ return y.net - x.net || erpCmp(x.name, y.name); });
    return { MS: MS, accounts: accounts, totals: totals, people: people, files: MS.files, missing: MS.missing };
  }
  // opts = { month: 'YYYY-MM' (default and latest: the month of data.today),
  //   rep: a name | 'all' (the team), reps: the team (REPS), brand: a brand |
  //   'all', rows: erpAttributedRows(data) when the caller has them }.
  // Returns { month, current, from, to, today, days, rep, people, team, brand,
  //   sales { measured, amount, asOf, complete, filesTo, missing [{rep, why:
  //     'nofile'|'notinfiles'}], offTeam [{rep, amount}] },
  //   target { amount, people, none, stale [{rep, month}] },
  //   achievement { pct, achieved, target, people, notMeasured, noTarget },
  //   remaining, perDay { amount, soFar, workdays {total, done, left, asOf},
  //     closed, asOf },
  //   forecast { amount, closed, people, byRep {rep: {amount, asOf, done,
  //     total}}, target, pct, forTarget },
  //   sameDays / lastYear { month, measured, why (null | 'nocurrent': this
  //     month has no figure of these people yet | 'noprevious': that month
  //     has none of the people measured now), current, previous, growth,
  //     fromZero, to, mixed, people, left, byRep {rep: {to, current, previous,
  //     growth, fromZero}} },
  //   ytd { year, months [{month, sales, target, missing, like, likeSales,
  //     likeTarget}], sales, target, noFile, noTarget, like {sales, target,
  //     pct, months} },
  //   daily { measured, to, days [{date, net}], pair { people, days } — the
  //     same days for the achievement's people (a target and a figure),
  //     adding up to achievement.achieved; null without them },
  //   newCustomers { measurable, covered, since, count, list [{name, rep,
  //     clinicId, date, net}], blocked },
  //   visits { count, led, joint }, orders { count, value, phone },
  //   conversion { visits, withOrder, pct }, followUps { count, overdue,
  //     today, offTeam, list [{id, name, rep, date, overdue}] },
  //   act { measurable, day, mixed, prior [{month, to}], under [{key, name,
  //     clinicId, cls, owner, current, average, gap, bought, months, day}],
  //     potential [{id, name, rep, cls, bought, months, lastVisit}] },
  //   activity { measurable, to, openClinics, visited, invoiced, both,
  //     notJudged, visitedNoInvoice [{id, name, rep, cls, lastVisit}],
  //     invoicedNoVisit [{id, name, rep, cls, net, family}] },
  //   customers { accounts [monthCustomerSales' accounts + cls], totals {total,
  //     clinics, channels, ignored, listed}, people, files, missing },
  //   byPerson [{rep, measured, amount, why, asOf, complete, target, stale,
  //     pct, remaining, forecast, sameDays, lastYear, visits, led, withOrder,
  //     conversion, orders, ordersValue, followUps}],
  //   byBrand { total, rows [{brand, net, target, achieved, goal, pct,
  //     selected}] }, byProduct { total, rows [{name, brand, net, qty,
  //     invoices}] } } — null where a figure is not measured, never 0.
  function execDashboard(data, opts){
    data = Object.assign({}, data || {}); opts = opts || {};
    data.erpShare = erpShareOf(data) || erpShare(data); // the caller's pass of these very lists when it has one (v126: the home's figures matched every customer again here)
    var V = xdView(data, opts), month = V.month, current = V.current, from = V.from, mEnd = V.mEnd, to = V.to, today = V.today, dim = V.days;
    var team = V.team, one = V.one, people = V.people, brand = V.brand;
    var clinics = data.clinics || [], byId = Object.create(null);
    clinics.forEach(function(c){ if(c && c.id != null && !(c.id in byId)) byId[c.id] = c; });
    var sum = xdSum, dayOf = xdDayOf;
    var inP = function(r){ return !!r && people.indexOf(r) >= 0; };
    var uniq = function(a){ return a.filter(function(x, i){ return a.indexOf(x) === i; }); };
    var repOf = function(f){ return f.rep; }, amountOf = function(f){ return f.amount; }, asOfOf = function(f){ return f.asOf; };

    // invoiced sales: each person's month figure, from the ERP sales files only
    var S = xdSales(data, V), F = S.F, fig = S.fig, got = S.got;
    var sales = { measured: got.length > 0, amount: S.amount, asOf: xdMax(got.map(asOfOf)), complete: got.length > 0 && got.every(function(f){ return f.complete; }),
      filesTo: F.filesTo, missing: F.figs.filter(function(f){ return !f.measured; }).map(function(f){ return { rep: f.rep, why: f.why }; }), offTeam: S.offTeam };
    // the DSR target (targets only — its achieved columns are never read)
    var T = Object.create(null);
    people.forEach(function(r){ T[r] = execTargetOf(data, r, month, current); });
    var tAmt = function(r){ return execTargetAmount(T[r], brand); };
    var withT = people.filter(function(r){ return tAmt(r) != null; });
    var target = { amount: withT.length ? xdR2(sum(withT, tAmt)) : null, people: withT, none: people.filter(function(r){ return tAmt(r) == null; }),
      stale: withT.filter(function(r){ return T[r].stale; }).map(function(r){ return { rep: r, month: T[r].stale }; }) };
    // achievement, what is left and what it needs a working day: the people
    // with a target and a sales figure (the Today card's Team line — which
    // counts a person the files do not hold as 0; here she is left out, named)
    var pair = withT.filter(function(r){ return fig[r].measured; });
    var goal = sum(pair, tAmt), ach = sum(pair, function(r){ return fig[r].amount; });
    var achievement = { pct: goal > 0 ? Math.round(ach / goal * 100) : null, pct1: goal > 0 ? Math.round(ach / goal * 1000) / 10 : null,   // pct1: the same division to one decimal (the target card's ring)
      achieved: pair.length ? xdR2(ach) : null, target: pair.length ? xdR2(goal) : null, people: pair,
      notMeasured: withT.filter(function(r){ return !fig[r].measured; }), noTarget: got.filter(function(f){ return tAmt(f.rep) == null; }).map(repOf) };
    var remaining = goal > 0 ? xdR2(Math.max(goal - ach, 0)) : null;
    var pCut = xdMax(pair.map(function(r){ return fig[r].asOf; })), wd = monthWorkdays(month, current ? pCut : mEnd);
    var perDay = { amount: current && remaining > 0 && wd.left > 0 ? xdR2(remaining / wd.left) : null,
      soFar: current && pair.length && wd.done > 0 ? xdR2(ach / wd.done) : null, workdays: wd, closed: !current, asOf: pCut };
    // the month-end projection, the management report's formula: each person's
    // figure ÷ the working days to the day it runs to × the month's working days
    var forecast = { amount: null, closed: !current, people: [], byRep: Object.create(null), target: null, pct: null, forTarget: null };
    if(current && got.length){
      got.forEach(function(f){
        var done = Math.max(1, workingDaysBetween(from, f.asOf));
        forecast.byRep[f.rep] = { amount: Math.round(f.amount / done * wd.total * 1000) / 1000, asOf: f.asOf, done: done, total: wd.total };
        forecast.people.push(f.rep);
      });
      forecast.amount = xdR2(sum(got, function(f){ return forecast.byRep[f.rep].amount; }));
      if(pair.length){
        var fT = sum(pair, function(r){ return forecast.byRep[r].amount; });
        forecast.forTarget = xdR2(fT); forecast.target = xdR2(goal);
        // its % of the target by the one pace rule (paceOf; the owner's decision of 17 Nov): cut to a whole percent on
        // the side of its pace word, never rounded up across 90 % or 100 %. With every person's file to the same working
        // day it is the pace card's ratio (the forecast ÷ the target = the month figure ÷ an even share of the target to
        // that day): its very percentage, from the very figures the pace card judges; files to different days project
        // each person from her own day — the forecast's own ratio, cut the same way. (Until then it was rounded: 89.7 %
        // read "90%" beside "Behind pace".)
        var oneDay = pair.every(function(r){ return forecast.byRep[r].done === forecast.byRep[pair[0]].done; });
        var FP = oneDay ? paceOf(xdR2(ach), xdR2(goal), wd.done, wd.total) : paceOf(fT, goal, 1, 1);
        forecast.pct = FP ? FP.pct : null;
      }
    }
    // against an earlier month (sameDays: the month before; lastYear: the same
    // month a year before), for the people measured in both: the running month
    // from day 1 to the day each person's figure runs to (Month by month's
    // "same days"); a closed month the files cover to its last day against all
    // of that month; a closed month whose files stop early, to that day
    var compare = function(pm){
      var groups = Object.create(null), gKeys = [], prevOf = Object.create(null);
      got.forEach(function(f){ var st = current || f.asOf < mEnd ? xdDay(pm, dayOf(f.asOf)) : erpMonthEnd(pm); if(!groups[st]){ groups[st] = []; gKeys.push(st); } groups[st].push(f.rep); });
      gKeys.forEach(function(st){ execMonthFigures(data, pm, st, groups[st], brand, false).figs.forEach(function(f){ prevOf[f.rep] = { to: st, fig: f }; }); });
      var both = got.filter(function(f){ return prevOf[f.rep] && prevOf[f.rep].fig.measured; });
      var sC = sum(both, amountOf), sP = sum(both, function(f){ return prevOf[f.rep].fig.amount; });
      var ends = uniq(both.map(function(f){ return prevOf[f.rep].to; })).sort();
      // growth over the earlier figure: none from nothing — that is said as "from zero", never a percentage
      var grow = function(c, p){ return { growth: xdR2(p) > 0 ? (c - p) / p : null, fromZero: xdR2(p) === 0 && xdR2(c) > 0 }; };
      var g = grow(sC, sP);
      // why there is nothing to compare: this month has no figure of these people yet ('nocurrent' — the
      // earlier month may well be in the files), or the earlier month has none of the people measured now
      var out = { month: pm, measured: both.length > 0, why: both.length ? null : got.length ? 'noprevious' : 'nocurrent',
        current: both.length ? xdR2(sC) : null, previous: both.length ? xdR2(sP) : null,
        growth: both.length ? g.growth : null, fromZero: both.length > 0 && g.fromZero,
        to: ends.length ? ends[ends.length - 1] : null, mixed: ends.length > 1, people: both.map(repOf),
        left: got.filter(function(f){ return both.indexOf(f) < 0; }).map(repOf), byRep: Object.create(null) };
      // each person by the same rule: her growth here is the one her own view (rep: her) gives
      both.forEach(function(f){ var p = prevOf[f.rep].fig.amount, gp = grow(f.amount, p);
        out.byRep[f.rep] = { to: prevOf[f.rep].to, current: f.amount, previous: p, growth: gp.growth, fromZero: gp.fromZero }; });
      return out;
    };
    var pm1 = addMonthsStr(from, -1).slice(0, 7);
    var sameDays = compare(pm1), lastYear = compare((parseInt(month.slice(0, 4), 10) - 1) + month.slice(4));
    // the year so far: each month's own figure and its own target; the
    // percentage only where a month has both, person by person
    var yr = month.slice(0, 4), ytdMonths = [];
    for(var k = 1; k <= parseInt(month.slice(5, 7), 10); k++){
      var mk = yr + '-' + String(k).padStart(2, '0');
      var FK = mk === month ? F : execMonthFigures(data, mk, erpMonthEnd(mk), people, brand, false);
      var gk = FK.figs.filter(function(f){ return f.measured; }), tk = Object.create(null);
      people.forEach(function(r){ var v = execTargetAmount(execTargetOf(data, r, mk, false), brand); if(v != null) tk[r] = v; });
      var tr = people.filter(function(r){ return tk[r] != null; }), lf = gk.filter(function(f){ return tk[f.rep] != null; });
      ytdMonths.push({ month: mk, sales: gk.length ? xdR2(sum(gk, amountOf)) : null,
        target: tr.length ? xdR2(sum(tr, function(r){ return tk[r]; })) : null,
        missing: FK.figs.filter(function(f){ return !f.measured; }).map(repOf),
        likeSales: sum(lf, amountOf), likeTarget: sum(lf, function(f){ return tk[f.rep]; }), like: lf.map(repOf) });
    }
    var lS = sum(ytdMonths, function(m){ return m.likeSales; }), lT = sum(ytdMonths, function(m){ return m.likeTarget; });
    var likeM = ytdMonths.filter(function(m){ return m.like.length; }).map(function(m){ return m.month; });
    var ytd = { year: yr, months: ytdMonths,
      sales: ytdMonths.some(function(m){ return m.sales != null; }) ? xdR2(sum(ytdMonths, function(m){ return m.sales; })) : null,
      target: ytdMonths.some(function(m){ return m.target != null; }) ? xdR2(sum(ytdMonths, function(m){ return m.target; })) : null,
      noFile: ytdMonths.filter(function(m){ return m.sales == null; }).map(function(m){ return m.month; }),
      noTarget: ytdMonths.filter(function(m){ return m.target == null; }).map(function(m){ return m.month; }),
      // the percentage of the year: only the months and people with both a figure and a target
      like: { sales: likeM.length ? xdR2(lS) : null, target: likeM.length ? xdR2(lT) : null, pct: lT > 0 ? Math.round(lS / lT * 100) : null, months: likeM } };
    // the month day by day, from the lines of the figure: the days add up to it
    // (pair: the same days for the people with a target and a figure — the achievement's people — adding up to
    // achievement.achieved, so a line drawn against their target is theirs alone)
    var daily = { measured: false, to: null, days: [], pair: null };
    if(got.length){
      var dTo = F.last && F.last > sales.asOf ? F.last : sales.asOf, dts = [];
      for(var dd = from; dd <= dTo; dd = addDaysStr(dd, 1)) dts.push(dd);
      var dSp = centsSplit(dts.map(function(x){ return F.days[x] || 0; }), sales.amount);
      daily = { measured: true, to: dTo, days: dts.map(function(x, i){ return { date: x, net: dSp[i] }; }), pair: null };
      if(pair.length){
        var pSp = centsSplit(dts.map(function(x){ return sum(pair, function(r){ return (F.daysBy[r] || {})[x] || 0; }); }), xdR2(ach));
        daily.pair = { people: pair, days: dts.map(function(x, i){ return { date: x, net: pSp[i] }; }) };
      }
    }
    // new customers: the first invoice ever in the saved files falls in this
    // month (erpWinsInRange, as the KPI scorecard and Month by month count
    // them). Counted once the files reach a month back, and for a person only
    // when they hold her whole month before — else every account would look
    // new. With a brand: the new customers who bought it, and that brand's value.
    var rows = opts.rows || erpAttributedRows(data);
    var first = xdMin(rows.map(function(x){ return x.r.date; }));
    var covered = erpPeriodsOf(data.erpSales).some(function(p){ return p.to >= from && p.from <= to; });
    var reach = got.length > 0 && covered && !!first && first <= addDaysStr(from, -28);
    var pmE = erpMonthEnd(pm1), before = Object.create(null);
    if(reach) execMonthFigures(data, pm1, pmE, got.map(repOf), null, false).figs.forEach(function(f){ before[f.rep] = f.measured && f.complete && f.asOf >= addDaysStr(pmE, -ERP_GAP_DAYS); });
    var blocked = reach ? got.map(repOf).filter(function(r){ return !before[r]; }) : [], newOk = reach && blocked.length < got.length;
    var na = !newOk ? [] : erpWinsInRange(rows, from, to, clinics).newAccounts.filter(function(x){ return inP(x.rep) && before[x.rep]; })
      .map(function(x){ var ps = brand ? x.products.filter(function(p){ return p.brand === brand; }) : x.products;
        return !ps.length ? null : { name: x.account, rep: x.rep, clinicId: x.clinicId, date: x.date, net: xdR2(brand ? sum(ps, function(p){ return p.net; }) : x.net) }; })
      .filter(Boolean).sort(function(a, b){ return erpCmp(a.date, b.date) || erpCmp(a.name, b.name); });
    var newCustomers = { measurable: newOk, covered: covered, since: first, count: newOk ? na.length : null, list: na, blocked: blocked };
    // field work as logged in the app — never sales. A field visit counts for
    // each person on it (once for the team); an order counts for the person
    // who logged it, a phone order included; conversion = the field visits a
    // person led that took an order ÷ the field visits she led (the Report
    // tab's rule: a joint visit's order is its leader's)
    var vis = (data.visits || []).filter(function(v){ return v && typeof v.date === 'string' && v.date >= from && v.date <= to; });
    var field = fieldVisitsOf(vis, people);
    var led = field.filter(function(v){ return inP(v.rep); });
    var ord = vis.filter(function(v){ return v.orderTaken && inP(v.rep); });
    var per = Object.create(null);
    people.forEach(function(r){
      var mine = fieldVisitsOf(vis.filter(function(v){ return v.rep === r; })), w = mine.filter(function(v){ return v.orderTaken; }).length;
      var o = ord.filter(function(v){ return v.rep === r; });
      per[r] = { visits: fieldVisitsOf(vis, r).length, led: mine.length, withOrder: w,
        conversion: mine.length ? Math.round(w / mine.length * 100) : null, orders: o.length, ordersValue: xdR2(sum(o, function(v){ return v.orderTotal; })) };
    });
    var withOrder = led.filter(function(v){ return v.orderTaken; }).length;
    var visits = { count: field.length, led: led.length, joint: field.filter(function(v){ return inP(v.rep) && visitWith(v).some(inP); }).length };
    var orders = { count: ord.length, value: xdR2(sum(ord, function(v){ return v.orderTotal; })), phone: ord.filter(function(v){ return v.orderOnly; }).length };
    var conversion = { visits: led.length, withOrder: withOrder, pct: led.length ? Math.round(withOrder / led.length * 100) : null };
    // follow-ups outstanding now (not tied to the month): the Today screen's Due list
    var open = clinics.filter(function(c){ return c && c.cls !== 'Closed'; });
    var fs = function(c){ return followStatus(c.nextFollowUp, today); };
    var dueAll = open.filter(function(c){ var s = fs(c); return s === 'overdue' || s === 'today'; });
    var due = one ? dueAll.filter(function(c){ return c.rep === one; }) : dueAll;
    people.forEach(function(r){ per[r].followUps = dueAll.filter(function(c){ return c.rep === r; }).length; });
    var followUps = { count: due.length, overdue: due.filter(function(c){ return fs(c) === 'overdue'; }).length,
      today: due.filter(function(c){ return fs(c) === 'today'; }).length, offTeam: due.filter(function(c){ return !inP(c.rep); }).length,
      list: due.slice().sort(function(a, b){ return erpCmp(a.nextFollowUp, b.nextFollowUp) || erpCmp(a.name, b.name); })
        .map(function(c){ return { id: c.id, name: c.name, rep: c.rep || null, date: c.nextFollowUp, overdue: fs(c) === 'overdue' }; }) };
    // the month's customers: the Clinics screen's card (monthCustomerSales)
    var C = xdCustomers(data, V, S, null);
    // A customer's own history: every line of its account, whoever it counted
    // for (a clinic handed over keeps what it bought under its earlier owner).
    // One window = a month to a day: the accounts (monthCustomerSales, all
    // people), the clinics with a paid invoice (a line with a value that is not
    // a return; a branch family counts as one customer), each clinic's net, and
    // the day the files hold a person's month to (null: they do not).
    var fams = clinicFamilies(clinics), wins = Object.create(null);
    var win = function(m, day){
      var key = m + '|' + day;
      if(wins[key]) return wins[key];
      var at = Object.assign({}, data, { today: day }), paid = Object.create(null), net = Object.create(null), known = Object.create(null), byKey = null;
      var ms = monthCustomerSales(at, { month: m, rep: 'all', brand: brand, each: function(k2, r, who, mm){
        if(k2 == null || mm.clinicId == null) return;
        var fam = mm.method !== 'map' ? (mm.family || fams.byClinic[mm.clinicId]) : null;
        (fam && fams.fams[fam] ? fams.fams[fam].ids : [mm.clinicId]).forEach(function(id){
          net[id] = (net[id] || 0) + r.net;
          if(r.type !== 'return' && r.net > 0) paid[id] = 1;
        });
      } });
      var w = { month: m, to: day, ms: ms, paid: paid, net: net,
        asOf: function(rep){ if(!(rep in known)){ var a = monthAchievement(rep, at, ms.mtd); known[rep] = a.basis === 'erp' && a.asOf ? a.asOf : null; } return known[rep]; },
        measured: function(rep){ return !!w.asOf(rep); },
        account: function(k2){ if(!byKey){ byKey = Object.create(null); ms.accounts.forEach(function(a){ byKey[a.key] = a; }); } return byKey[k2] || null; } };
      return (wins[key] = w);
    };
    // customers to act on. Under-performing: on days 1–N of this month (N: the
    // day the sales files reach for the people the customer counts for; a
    // closed month the files cover to its end: all of it, against all of each
    // month before) against the same days of each of the 3 months before that
    // the files hold for it — it bought in at least 2 of them, and this month
    // less than half of their average; a Closed clinic is not one to act on.
    // High potential: an open clinic graded A or B with no paid invoice this
    // month and one in at most 1 of those 3 months (whole months). Nobody
    // whose month the files do not hold is judged.
    var act = { measurable: false, day: null, mixed: false, prior: [], under: [], potential: [] };
    var lastV = Object.create(null), firstM = Object.create(null), lastM = Object.create(null);
    (data.visits || []).forEach(function(v){ if(v && isFieldVisit(v) && v.clinicId != null && typeof v.date === 'string' && v.date <= today && (!lastV[v.clinicId] || v.date > lastV[v.clinicId])) lastV[v.clinicId] = v.date; });
    field.forEach(function(v){ if(v.clinicId == null) return;
      if(!firstM[v.clinicId] || v.date < firstM[v.clinicId]) firstM[v.clinicId] = v.date;
      if(!lastM[v.clinicId] || v.date > lastM[v.clinicId]) lastM[v.clinicId] = v.date; });
    var pool = open.filter(function(c){ return inP(c.rep); });
    // customers' activity in the month, for the open clinics of the people of
    // the view: invoiced (a paid invoice in the month's lines, the clinic or
    // its branch family) and visited (a field visit by one of the people)
    var activity = { measurable: got.length > 0, to: sales.asOf, openClinics: pool.length, visited: pool.filter(function(c){ return !!firstM[c.id]; }).length,
      invoiced: null, both: null, notJudged: null, visitedNoInvoice: [], invoicedNoVisit: [] };
    if(got.length){
      // a window's last day: day n of the month, or (n null) all of it
      var cut = function(m, n){ return n == null ? erpMonthEnd(m) : xdDay(m, n); };
      var dayFor = function(asOfs){ return !current && asOfs.every(function(a){ return a >= mEnd; }) ? null : Math.min.apply(null, asOfs.map(dayOf)); };
      var N = dayFor(got.map(asOfOf)), gDays = got.map(function(f){ var n = dayFor([f.asOf]); return n == null ? dim : n; });
      var Wm = win(month, to), pms = [], whole = [];
      for(var j = 1; j <= 3; j++){ pms.push(addMonthsStr(from, -j).slice(0, 7)); var wj = win(pms[j - 1], erpMonthEnd(pms[j - 1])); if(wj.ms.files > 0) whole.push(wj); }
      act.measurable = true; act.day = N == null ? dim : N; act.mixed = uniq(gDays).length > 1;
      act.prior = pms.map(function(m){ return win(m, cut(m, N)); }).filter(function(w){ return w.ms.files > 0; }).map(function(w){ return { month: w.month, to: w.to }; });
      var acc = Object.create(null), order = [];
      [Wm].concat(whole).forEach(function(w){ w.ms.accounts.forEach(function(a){
        if(a.channel) return;
        var x = acc[a.key];
        if(!x){ x = acc[a.key] = { key: a.key, name: a.name, clinicId: a.clinicId, family: a.family, reps: [] }; order.push(a.key); }
        a.reps.forEach(function(r){ if(x.reps.indexOf(r) < 0) x.reps.push(r); });
      }); });
      order.forEach(function(key){
        var x = acc[key], c = x.clinicId != null ? byId[x.clinicId] : null, cls = xdClsOf(x, byId, fams);
        if(cls === 'Closed') return;
        var own = c && c.rep && !clinicSharedOn(c, to) ? [c.rep] : x.reps;                // who answers for it now
        if(!own.some(inP) || !own.every(Wm.measured)) return;
        var n = dayFor(own.map(Wm.asOf));
        var w0 = win(month, cut(month, n)), a0 = w0.account(key), cur = a0 ? a0.net : 0;
        if(!own.every(w0.measured)) return;
        var netIn = Object.create(null);
        var seen = pms.map(function(m){ return win(m, cut(m, n)); }).filter(function(w){
          if(!(w.ms.files > 0)) return false;
          var a = w.account(key);
          if(a){ netIn[w.month] = a.net; return true; }
          var who = c && !clinicSharedOn(c, w.to) && clinicRepOn(c, w.to) ? [clinicRepOn(c, w.to)] : x.reps;
          return who.length > 0 && who.every(w.measured);
        });
        var bought = seen.filter(function(w){ return (netIn[w.month] || 0) > 0; }).length;
        var avg = seen.length ? sum(seen, function(w){ return netIn[w.month] || 0; }) / seen.length : 0;
        if(seen.length >= 2 && bought >= 2 && avg > 0 && cur < avg / 2) act.under.push({ key: key, name: x.name, clinicId: x.clinicId, cls: cls,
          owner: c && c.rep ? c.rep : x.reps.join(' + '), current: xdR2(cur), average: xdR2(avg), gap: xdR2(avg - cur), bought: bought, months: seen.length, day: n == null ? dim : n });
      });
      act.under.sort(function(a, b){ return b.gap - a.gap || erpCmp(a.name, b.name); });
      act.potential = open.filter(function(c){ return (c.cls === 'A' || c.cls === 'B') && inP(c.rep) && fig[c.rep].measured && !Wm.paid[c.id]; })
        .map(function(c){
          var seen = whole.filter(function(w){ return w.paid[c.id] || w.measured(clinicRepOn(c, w.to) || c.rep); });
          return { id: c.id, name: c.name, rep: c.rep, cls: c.cls, bought: seen.filter(function(w){ return w.paid[c.id]; }).length, months: seen.length, lastVisit: lastV[c.id] || null }; })
        .filter(function(x){ return x.bought <= 1; })
        .sort(function(a, b){ return erpCmp(a.cls, b.cls) || a.bought - b.bought || erpCmp(a.name, b.name); });
      // a visit with no invoice is said only where the files hold the owner's
      // month and reach the day of the visit; the rest is counted, not listed
      var inv = pool.filter(function(c){ return Wm.paid[c.id]; }), vNo = pool.filter(function(c){ return firstM[c.id] && !Wm.paid[c.id]; });
      var vJ = vNo.filter(function(c){ return fig[c.rep].measured && firstM[c.id] <= fig[c.rep].asOf; });
      activity.invoiced = inv.length; activity.both = inv.filter(function(c){ return !!firstM[c.id]; }).length; activity.notJudged = vNo.length - vJ.length;
      activity.visitedNoInvoice = vJ.map(function(c){ return { id: c.id, name: c.name, rep: c.rep, cls: c.cls || null, lastVisit: lastM[c.id] }; })
        .sort(function(a, b){ return erpCmp(xdClsRank(a.cls), xdClsRank(b.cls)) || erpCmp(a.name, b.name); });
      activity.invoicedNoVisit = inv.filter(function(c){ return !firstM[c.id]; })
        .map(function(c){ var fk = fams.byClinic[c.id];
          return { id: c.id, name: c.name, rep: c.rep, cls: c.cls || null, net: xdR2(Wm.net[c.id] || 0), family: fk && fams.fams[fk] ? fams.fams[fk].label + ' (' + fams.fams[fk].count + ')' : null }; })
        .sort(function(a, b){ return b.net - a.net || erpCmp(a.name, b.name); });
    }
    // the month by person, brand and product: the figures above, split
    var byPerson = people.map(function(r){ var f = fig[r], t = tAmt(r), fc = forecast.byRep[r];
      return { rep: r, measured: f.measured, amount: f.amount, why: f.why, asOf: f.asOf, complete: f.complete,
        target: t, stale: T[r] ? T[r].stale : null, pct: t != null && f.measured ? Math.round(f.amount / t * 100) : null,
        remaining: t != null && f.measured ? xdR2(Math.max(t - f.amount, 0)) : null, forecast: fc ? fc.amount : null,
        sameDays: sameDays.byRep[r] || null, lastYear: lastYear.byRep[r] || null,
        visits: per[r].visits, led: per[r].led, withOrder: per[r].withOrder, conversion: per[r].conversion, orders: per[r].orders, ordersValue: per[r].ordersValue, followUps: per[r].followUps }; });
    // a brand's row: sold = the sum of each person's part, the target = the
    // DSR's brand targets, the percentage for the people who have both
    var bKeys = [];
    got.forEach(function(f){ Object.keys(f.brands).forEach(function(b){ if(bKeys.indexOf(b) < 0) bKeys.push(b); }); });
    people.forEach(function(r){ if(T[r]) Object.keys(T[r].brands).forEach(function(b){ if(bKeys.indexOf(b) < 0) bKeys.push(b); }); });
    var byBrand = { total: got.length ? xdR2(sum(got, function(f){ return f.total; })) : null,
      rows: bKeys.map(function(b){
        var bt = function(r){ return execTargetAmount(T[r], b); };
        var tp = people.filter(function(r){ return bt(r) != null; }), bp = tp.filter(function(r){ return fig[r].measured; });
        var bGoal = sum(bp, bt), bAch = sum(bp, function(r){ return fig[r].brands[b] || 0; });
        return { brand: b, net: got.length ? xdR2(sum(got, function(f){ return f.brands[b] || 0; })) : null, target: tp.length ? xdR2(sum(tp, bt)) : null,
          achieved: bp.length ? xdR2(bAch) : null, goal: bp.length ? xdR2(bGoal) : null, pct: bGoal > 0 ? Math.round(bAch / bGoal * 100) : null, selected: b === brand }; })
        .sort(function(a, b){ return (b.net || 0) - (a.net || 0) || (b.target || 0) - (a.target || 0) || erpCmp(a.brand, b.brand); }) };
    var byProduct = { total: sales.amount, rows: xdProducts(S).map(function(x){ return { name: x.name, brand: x.brand, net: x.net, qty: x.qty, invoices: x.invoices }; }) };
    return { month: month, current: current, from: from, to: to, today: today, days: dim, rep: one, people: people, team: team, brand: brand,
      sales: sales, target: target, achievement: achievement, remaining: remaining, perDay: perDay, forecast: forecast,
      sameDays: sameDays, lastYear: lastYear, ytd: ytd, daily: daily,
      newCustomers: newCustomers, visits: visits, orders: orders, conversion: conversion, followUps: followUps, act: act, activity: activity,
      customers: { accounts: C.accounts, totals: C.totals, people: C.people, files: C.files, missing: C.missing },
      byPerson: byPerson, byBrand: byBrand, byProduct: byProduct };
  }
  // The week so far — Sunday to today — of the people of a view, by the month
  // card's own rules (execDashboard): the field visits with one of them on it
  // (a joint visit once), the orders they logged (a phone order included; a
  // joint visit's order is its leader's) and their value — never called
  // sales — and the week's invoiced sales: the lines dated in it that count
  // for them (erpMonthLines, the month figure's lines and rule), for the
  // people whose month the files hold (monthAchievement), and when the week
  // began in the month before, whose month before the files hold to its end
  // too. Someone they do not hold is named in `missing` with why ('nofile' |
  // 'notinfiles' | 'short': they stop before that month's end) and the month
  // it is about, never counted as 0. No file
  // reaching into the week: sales = null.
  // opts = { rep: a name | 'all', reps: the team, mtd: erpMtd(data) when the
  // caller has it }. Returns { from, to, visits, orders, value, sales:
  // null | { measured, amount, to, people, missing [{rep, why, month}] } }.
  function execWeek(data, opts){
    data = data || {}; opts = opts || {};
    var today = String(data.today || ''), from = getWeekDates(today)[0], month = today.slice(0, 7), mStart = month + '-01';
    var people = opts.rep && opts.rep !== 'all' ? [opts.rep] : (opts.reps || []).filter(function(r, i, a){ return !!r && a.indexOf(r) === i; });
    var inP = function(r){ return !!r && people.indexOf(r) >= 0; };
    var vis = (data.visits || []).filter(function(v){ return v && typeof v.date === 'string' && v.date >= from && v.date <= today; });
    var field = fieldVisitsOf(vis, people);
    var ord = vis.filter(function(v){ return v.orderTaken && inP(v.rep); });
    var out = { from: from, to: today, visits: field.length, orders: ord.length, value: xdR2(xdSum(ord, function(v){ return v.orderTotal; })), sales: null };
    if(!erpPeriodsOf(data.erpSales).some(function(p){ return p.to >= from && p.from <= today; })) return out;
    var mtd = opts.mtd || erpMtd(data), held = Object.create(null), missing = [];
    var whyOf = function(a){ return a.basis === 'none' ? 'nofile' : 'notinfiles'; };
    var pm = from < mStart ? from.slice(0, 7) : null, pmEnd = pm ? erpMonthEnd(pm) : null;
    var pmData = pm ? Object.assign({}, data, { today: pmEnd }) : null, pmMtd = pm ? erpMtd(pmData) : null;
    people.forEach(function(r){
      var a = monthAchievement(r, data, mtd);
      if(!(a.basis === 'erp' && a.asOf)){ missing.push({ rep: r, why: whyOf(a), month: month }); return; }
      if(pm){
        var b = monthAchievement(r, pmData, pmMtd);
        var okB = b.basis === 'erp' && !!b.asOf;   // 'short': the files hold her month before, but stop before its end
        if(!okB || b.asOf < addDaysStr(pmEnd, -ERP_GAP_DAYS)){ missing.push({ rep: r, why: okB ? 'short' : whyOf(b), month: pm }); return; }
      }
      held[r] = a.asOf;
    });
    var got = people.filter(function(r){ return r in held; }), amount = 0;
    if(got.length) erpMonthLines(data, from, today, function(r, p, who){ if(who && who in held) amount += r.net; });
    out.sales = { measured: got.length > 0, amount: got.length ? xdR2(amount) : null, to: xdMax(got.map(function(r){ return held[r]; })), people: got, missing: missing };
    return out;
  }
  // One row of the dashboard, from the same lines: what a customer bought, or
  // who bought a product. opts = { month, rep | 'all', reps, brand | 'all' }
  // as execDashboard, plus one of
  //   account: a key of customers.accounts → { kind: 'account', key, name,
  //     clinicId, cls, total, brands: [{ brand, net }], products: [{ name,
  //     brand, net, qty, invoices }], invoices: [{ doc, date, net, rep,
  //     salesman, ret }] } — the brands, the products and the documents each
  //     add up to `total`, the account's net in customers.accounts (`ret`:
  //     a return document);
  //   product: { name, brand } → { kind: 'product', name, brand, total, qty,
  //     accounts: [{ key, name, clinicId, net, qty, invoices, ignored }],
  //     people: [{ rep, net }] } — both lists add up to `total`, the
  //     product's row in byProduct. An ignored account (erpMap '@ignore': in
  //     the month figure for the salesman who issued it, kept out of the
  //     customers list) is a line of its own under its ERP name, key null,
  //     ignored true.
  // null when the month is not measured or the row is not in it.
  // ---- THE HOME SCREEN'S SERIES (the owner's picture, 15 Nov) ----
  // Pure views of figures the screen already gives (execDashboard, kpiScorecard, the field visits of a day), drawn as the
  // picture's weekly bars, sparklines and small ▲/▼: each one's last point is that very figure (tests: "home series").

  // The weekly bars of Sales Performance: the month cut in four — days 1–7, 8–14, 15–21 and 22 to its end (the picture's
  // W1–W4). A week's bar = the invoiced sales from day 1 to its last day (the running week: to the last day of the lines,
  // so its bar is the month's figure); its target point = where the target pace stands that day — target × the working
  // days (Sun–Thu) from day 1 to that day ÷ the working days of the month. A week after the last line has no bar (null).
  // days: execDashboard's daily lines ({date, net}, day 1 to the last day of the files, adding up to the figure).
  function homeWeeks(month, days, target){
    var from = month + '-01', end = erpMonthEnd(month), total = workingDaysBetween(from, end);
    var list = (days || []).filter(function(d){ return d && String(d.date).slice(0, 7) === month; });
    var last = list.length ? list[list.length - 1].date : null, cum = 0, i = 0;
    return [[1, 7], [8, 14], [15, 21], [22, xdDayOf(end)]].map(function(b, k){
      var wFrom = xdDay(month, b[0]), wTo = xdDay(month, b[1]), has = !!last && last >= wFrom, at = has && last < wTo ? last : wTo;
      while(has && i < list.length && list[i].date <= at){ cum += Number(list[i].net) || 0; i++; }
      return { week: k + 1, from: wFrom, to: wTo, at: at, achieved: has ? xdR2(cum) : null, current: has && last <= wTo,
        pace: target > 0 && total > 0 ? xdR2(target * workingDaysBetween(from, at) / total) : null };
    });
  }
  // Field visits a working day over the last `n` working days to `today` (today included even on a Friday or a
  // Saturday — the card's own day): a visit counts once when one of `people` was on it (the one who logged it or the
  // colleague on a joint visit; a call or a phone order is not a visit). today = the last point (the figure card's
  // number); weekAgo = the same weekday a week before (its ▲/▼).
  function homeVisitDays(visits, people, today, n){
    var P = people || [], inP = function(r){ return !!r && P.indexOf(r) >= 0; }, want = n || 10, days = [];
    for(var d = today; days.length < want && d > addDaysStr(today, -70); d = addDaysStr(d, -1)) if(d === today || isWorkday(d)) days.unshift(d);
    var wk = addDaysStr(today, -7), count = Object.create(null); days.concat([wk]).forEach(function(x){ count[x] = 0; });
    fieldVisitsOf((visits || []).filter(function(v){ return v && Object.prototype.hasOwnProperty.call(count, v.date); }), P).forEach(function(v){ count[v.date]++; });
    return { days: days.map(function(x){ return { date: x, count: count[x] }; }), today: count[today], weekAgo: count[wk], weekAgoDate: wk };
  }
  // The month-end forecast as it stood on each day of the lines: the invoiced sales from day 1 to that day ÷ the working
  // days from day 1 to it × the working days of the month — the management report's formula, the one execDashboard
  // applies to each person. A day before the first working day has none (null). When everyone's lines run to the same
  // day, its last point is execDashboard's forecast for those people (each person's share is rounded there: a cent or so).
  function homeForecastDays(month, days){
    var from = month + '-01', total = workingDaysBetween(from, erpMonthEnd(month)), cum = 0;
    return (days || []).filter(function(d){ return d && String(d.date).slice(0, 7) === month; }).map(function(d){
      cum += Number(d.net) || 0; var done = workingDaysBetween(from, d.date);
      return { date: d.date, forecast: done > 0 ? xdR2(cum / done * total) : null };
    });
  }
  // The KPI score month by month (the first figure card's sparkline and its ▲/▼): for each of the last `months` months
  // to today, the average of the people's kpiScorecard totals over that month (the running month: to today) — a person
  // who logged no visit or call in a month has no score there (monthlyTrend's rule), and a month nobody has a score in
  // is null, never 0 — and `sameDays`: the month before from its day 1 to today's day of the month (a fair comparison
  // with a month still running). current = the running month's score (the card's figure).
  // opts.known {month: score} / opts.knownSame {to, score}: scores of months already over (and of the same days of the
  // month before) worked out earlier from the very same lists — taken as given, so a refresh works out the running
  // month only. The caller keeps them only while everything they are made of is unchanged (msBuild's past key).
  function homeKpiMonths(data, opts){
    opts = opts || {};
    var reps = opts.reps || [], n = opts.months || 6, S = opts.settings || null, today = String(data.today || '');
    // the series ends on the running month, or on opts.month — a month already over (the home screen's closed month,
    // v131): its months then run to their last days, and the comparison is all of the month before it
    var curM = today.slice(0, 7), last = /^\d{4}-(0[1-9]|1[0-2])$/.test(opts.month || '') && opts.month < curM ? opts.month : curM, closed = last !== curM;
    var rows = opts.rows || erpAttributedRows(data), visits = data.visits || [];
    var score = function(from, to){
      var v = [];
      reps.forEach(function(r){
        if(!visits.some(function(x){ return x && x.date >= from && x.date <= to && repWasThere(x, r); })) return;
        var t = kpiScorecard(data, { rep: r, from: from, to: to, settings: S, rows: rows }).total;
        if(t != null) v.push(t);
      });
      return v.length ? Math.round(v.reduce(function(a, b){ return a + b; }, 0) / v.length) : null;
    };
    var months = [], known = opts.known || null, has = function(o, k){ return !!o && Object.prototype.hasOwnProperty.call(o, k); };
    for(var i = n - 1; i >= 0; i--){
      var m = addMonthsStr(last + '-01', -i).slice(0, 7), end = erpMonthEnd(m), to = end > today ? today : end;
      months.push({ month: m, from: m + '-01', to: to, score: i > 0 && has(known, m) ? known[m] : score(m + '-01', to) });   // the last month (i = 0) is always worked out
    }
    var pm = addMonthsStr(last + '-01', -1).slice(0, 7), pTo = closed ? erpMonthEnd(pm) : xdDay(pm, xdDayOf(today));
    var ks = opts.knownSame, cur = months[months.length - 1].score, prev = ks && ks.to === pTo && has(ks, 'score') ? ks.score : score(pm + '-01', pTo);
    return { months: months, current: cur, sameDays: { month: pm, to: pTo, score: prev }, delta: cur != null && prev != null ? cur - prev : null, closed: closed };
  }

  function execDrill(data, opts){
    data = Object.assign({}, data || {}); opts = opts || {};
    data.erpShare = erpShare(data);
    var V = xdView(data, opts), S = xdSales(data, V);
    if(!S.got.length) return null;
    var lines = [], cmpNet = function(a, b){ return b.net - a.net; };
    var split = function(list, total){ var sp = centsSplit(list.map(function(x){ return x.net; }), total); list.forEach(function(x, i){ x.net = sp[i]; }); return list; };
    var group = function(keyOf, make){ var o = Object.create(null), out = [];
      lines.forEach(function(l){ var k = keyOf(l), x = o[k]; if(!x){ x = o[k] = make(l); x.net = 0; out.push(x); } x.net += l.r.net; if(x.add) x.add(l); });
      return out; };
    var docsOf = function(x){ var n = Object.keys(x.docs).length; delete x.docs; delete x.add; return n; };
    if(opts.account != null){
      var want = String(opts.account);
      var C = xdCustomers(data, V, S, function(key, r, who){ if(key === want) lines.push({ r: r, who: who }); });
      var row = C.accounts.filter(function(a){ return a.key === want; })[0];
      if(!row) return null;
      var brands = split(group(function(l){ return normBrand(l.r.brand); }, function(l){ return { brand: normBrand(l.r.brand) }; }), row.net)
        .sort(function(a, b){ return cmpNet(a, b) || erpCmp(a.brand, b.brand); });
      var products = split(group(function(l){ return xdProductKey(l.r.product, normBrand(l.r.brand)); }, function(l){
        return { name: String(l.r.product || '').trim(), brand: normBrand(l.r.brand), qty: 0, docs: Object.create(null),
          add: function(y){ this.qty += Number(y.r.qty) || 0; if(y.r.type !== 'return') this.docs[y.r.doc] = 1; } }; }), row.net);
      products.forEach(function(x){ x.qty = Math.round(x.qty * 1000) / 1000; x.invoices = docsOf(x); });
      products.sort(function(a, b){ return cmpNet(a, b) || erpCmp(a.name, b.name); });
      var invoices = split(group(function(l){ return l.r.doc; }, function(l){
        return { doc: l.r.doc, date: l.r.date, rep: l.who, salesman: l.r.salesman || '', ret: l.r.type === 'return',
          add: function(y){ if(y.r.date < this.date) this.date = y.r.date; if(y.r.type !== 'return') this.ret = false; } }; }), row.net);
      invoices.forEach(function(x){ delete x.add; });
      invoices.sort(function(a, b){ return erpCmp(a.date, b.date) || erpCmp(a.doc, b.doc); });
      return { kind: 'account', key: row.key, name: row.name, clinicId: row.clinicId, cls: row.cls, total: row.net, brands: brands, products: products,
        invoices: invoices.map(function(x){ return { doc: x.doc, date: x.date, net: x.net, rep: x.rep, salesman: x.salesman, ret: x.ret }; }) };
    }
    if(opts.product && typeof opts.product === 'object'){
      var pk = xdProductKey(opts.product.name, normBrand(opts.product.brand));
      var prow = xdProducts(S).filter(function(x){ return x.key === pk; })[0];
      if(!prow) return null;
      var C2 = xdCustomers(data, V, S, function(key, r, who){
        if(xdProductKey(r.product, normBrand(r.brand)) === pk) lines.push({ r: r, who: who, key: key, name: (r.customer || '').trim() || ERP_NO_NAME }); });
      // each person's accounts add up to her part of the product (the people
      // below, byProduct's own parts); an account two people sold: their sum
      var names = Object.create(null), meta = Object.create(null), kOrder = [], per = Object.create(null);
      C2.accounts.forEach(function(a){ names[a.key] = a; });
      lines.forEach(function(l){
        var k = l.key == null ? 'i' + l.name : 'k' + l.key, x = meta[k], pw = per[l.who] || (per[l.who] = Object.create(null));
        if(!x){ var a = l.key == null ? null : names[l.key];
          x = meta[k] = { key: l.key, name: a ? a.name : l.key == null ? l.name : l.key, clinicId: a ? a.clinicId : null, cents: 0, qty: 0, docs: Object.create(null), ignored: l.key == null }; kOrder.push(k); }
        x.qty += Number(l.r.qty) || 0; if(l.r.type !== 'return') x.docs[l.r.doc] = 1;
        pw[k] = (pw[k] || 0) + l.r.net;
      });
      Object.keys(per).forEach(function(who){
        var ks = Object.keys(per[who]).sort(), sp = centsSplit(ks.map(function(k){ return per[who][k]; }), prow.byRep[who] || 0);
        ks.forEach(function(k, i){ meta[k].cents += Math.round(sp[i] * 1000); });
      });
      var accounts = kOrder.map(function(k){ var x = meta[k];
        return { key: x.key, name: x.name, clinicId: x.clinicId, net: x.cents / 1000, qty: Math.round(x.qty * 1000) / 1000, invoices: Object.keys(x.docs).length, ignored: x.ignored }; })
        .sort(function(a, b){ return cmpNet(a, b) || erpCmp(a.name, b.name); });
      var ppl = Object.keys(prow.byRep).map(function(r){ return { rep: r, net: prow.byRep[r] }; }).sort(function(a, b){ return cmpNet(a, b) || erpCmp(a.rep, b.rep); });
      return { kind: 'product', name: prow.name, brand: prow.brand, total: prow.net, qty: prow.qty, accounts: accounts, people: ppl };
    }
    return null;
  }

  // ---- Daily e-mail digest (morning / evening), pure ----
  // Returns { subject, text, html } for one recipient: a rep (her own day) or
  // the supervisor (the team). Arabic, figures and names as they are.
  function dailyDigest(opts){
    var kind = opts.kind === 'evening' ? 'evening' : 'morning';
    var data = opts.data, today = data.today, reps = opts.reps || [], forRep = opts.rep || null;
    var mtd = erpMtd(data);
    var dayName = new Date(today + 'T00:00:00').toLocaleDateString('ar-KW-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
    var clinicName = function(id){ var c = (data.clinics || []).find(function(x){ return x.id === id; }); return c ? c.name : id; };
    var entryId = function(e){ return typeof e === 'string' ? e : e.id; };
    var entryNote = function(e){ return typeof e === 'string' ? '' : (e.note || ''); };
    var tomorrow = (function(){ var d = new Date(today + 'T00:00:00'); d.setDate(d.getDate() + 1); return localDateStr(d); })();
    var plansOf = function(rep, date){ var dObj = (data.dayPlans || {})[date] || {}; return (dObj[rep] || []).map(function(e){ return { id: entryId(e), note: entryNote(e) }; }); };
    var visitsToday = (data.visits || []).filter(function(v){ return v.date === today; });
    var targetLine = function(rep){
      var t = (data.targets || {})[rep] || {};
      if(!(t.revenue > 0)) return null;
      var a = monthAchievement(rep, data, mtd), pct = Math.round(a.amount / t.revenue * 100);
      var m = today.slice(0, 7), stale = (t.month || (t.achievedAsOf ? t.achievedAsOf.slice(0, 7) : m)) < m;
      var dim = getMonthDates(today).length, day = parseInt(today.slice(8, 10), 10), left = dim - day;
      // "at this pace": the one pace rule (paceOf, the Today screen's forecast) — the month figure against an even share
      // of the target over the working days (Sun–Thu) to the day the ERP files reach, cut to a whole percent on its
      // word's side; none without a sales file. (Until 17 Nov: the calendar days to today, rounded — a file two days old
      // read as a slower pace, 89.7 % as "90%", and no file at all as "0%".)
      var wdm = a.basis === 'erp' && a.asOf ? monthWorkdays(m, a.asOf) : null, P = wdm ? paceOf(a.amount, t.revenue, wdm.done, wdm.total) : null;
      var pace = P ? P.pct : null;
      return { rep: rep, pct: pct, amount: a.amount, goal: t.revenue, src: a.src, asOf: a.asOf, stale: stale, left: left, pace: pace, alt: a.alt, why: a.why, basis: a.basis };
    };
    var repBlock = function(rep){
      var b = { rep: rep, target: targetLine(rep) };
      b.plan = plansOf(rep, today);
      b.planTomorrow = plansOf(rep, tomorrow);
      var mine = (data.clinics || []).filter(function(c){ return c.rep === rep && c.cls !== 'Closed'; });
      b.overdue = mine.filter(function(c){ return followStatus(c.nextFollowUp, today) === 'overdue'; }).map(function(c){ return { name: c.name, date: c.nextFollowUp }; });
      b.dueToday = mine.filter(function(c){ return followStatus(c.nextFollowUp, today) === 'today'; }).map(function(c){ return { name: c.name }; });
      b.missed = missedPlans(data.dayPlans, data.visits, today, { daysBack: 14 }).filter(function(x){ return x.rep === rep; }).map(function(x){ return { name: clinicName(x.clinicId), date: x.date }; });
      b.tasks = (data.tasks || []).filter(function(t){ return t.rep === rep && !t.done && t.dueDate && t.dueDate <= today; }).map(function(t){ return { text: t.text, date: t.dueDate }; });
      var tv = visitsToday.filter(function(v){ return repWasThere(v, rep); });
      var field = dedupeVisits(tv.filter(isFieldVisit)).unique;
      var led = tv.filter(function(v){ return v.rep === rep; });
      b.today = {
        visits: field.length, calls: led.filter(function(v){ return v.callOnly; }).length, phoneOrders: led.filter(function(v){ return v.orderOnly; }).length,
        orders: led.filter(function(v){ return v.orderTaken; }).length, sales: Math.round(led.reduce(function(s, v){ return s + (v.orderTotal || 0); }, 0) * 1000) / 1000,
        contacts: field.reduce(function(s, v){ return s + contactCount(v); }, 0),
        clinics: field.map(function(v){ return visitLabel(v, v.clinicId ? clinicName(v.clinicId) : '', true) + (v.orderTaken ? ' (' + money(v.orderTotal) + ')' : ''); }),
        reasons: led.filter(function(v){ return !v.orderTaken && v.noOrderReason; }).map(function(v){ return v.noOrderReason; }),
        followUps: led.filter(function(v){ return v.nextFollowUp; }).map(function(v){ return clinicName(v.clinicId) + ' → ' + fmtDate(v.nextFollowUp); }),
      };
      var pk = planVisitKeys(tv), seen = function(e){ return pk.has(today + '|' + rep + '|' + e.id); };   // a field visit she was on (the Today screen's rule)
      b.planDone = b.plan.filter(seen).length;
      b.planMissedToday = b.plan.filter(function(e){ return !seen(e); }).map(function(e){ return clinicName(e.id); });
      return b;
    };
    var blocks = (forRep ? [forRep] : reps).map(repBlock);
    var team = forRep ? null : teamAchievement(reps, data);
    var kd = function(n){ return money(n); };
    var esc = function(x){ return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
    var L = [], H = [];
    var h = function(t){ L.push(''); L.push('■ ' + t); H.push('<h3 style="margin:18px 0 6px;font-size:15px;color:#0b3d2e;">' + esc(t) + '</h3>'); };
    var li = function(items, empty){
      if(!items.length){ L.push('  ' + empty); H.push('<div style="color:#6b7280;">' + esc(empty) + '</div>'); return; }
      items.forEach(function(x){ L.push('  • ' + x); });
      H.push('<ul style="margin:4px 0;padding-inline-start:20px;">' + items.map(function(x){ return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>');
    };
    var p = function(t){ L.push(t); H.push('<div style="margin:4px 0;">' + esc(t) + '</div>'); };
    var tLine = function(t){
      if(!t) return 'لا يوجد تارغت مبيعات لهذا الشهر';
      var s = t.rep + ': ' + t.pct + '% — ' + kd(t.amount) + ' من ' + kd(t.goal) + ' (المصدر: ' + t.src + ')';
      if(t.basis === 'none') s = t.rep + ': لا يوجد ملف مبيعات ERP لهذا الشهر بعد — التارغت ' + kd(t.goal);
      if(t.stale) s += ' ⚠️ التارغت من شهر سابق — ارفع DSR الشهر الجديد';
      else if(t.pace != null) s += ' · على هذا الإيقاع تصل إلى ' + t.pace + '% بنهاية الشهر · متبقٍ ' + t.left + ' يوم';
      return s;
    };
    var title = kind === 'morning' ? 'ملخص الصباح' : 'ملخص نهاية اليوم';
    var subject = 'UltraMed · ' + title + ' · ' + dayName + (forRep ? ' · ' + forRep : ' · الفريق');
    p(title + ' — ' + dayName);
    if(team){
      h('تحقيق الفريق');
      p(team.n ? 'الفريق: ' + (team.pct == null ? '—' : team.pct + '%') + ' — ' + kd(team.ach) + ' من ' + kd(team.goal) + ' (' + team.n + ' مندوبات)' : 'لا يوجد تارغت مبيعات لهذا الشهر — ارفع ملف DSR');
      blocks.forEach(function(b){ p(tLine(b.target)); });
    }
    blocks.forEach(function(b){
      var who = forRep ? '' : b.rep + ' — ';
      if(kind === 'morning'){
        if(forRep){ h('التارغت'); p(tLine(b.target)); }
        h(who + 'خطة اليوم (' + b.plan.length + ')');
        li(b.plan.map(function(e){ return clinicName(e.id) + (e.note ? ' — ' + e.note : ''); }), 'لا توجد زيارات مخططة لليوم');
        h(who + 'متابعات اليوم والمتأخرة');
        li(b.dueToday.map(function(c){ return c.name + ' — اليوم'; }).concat(b.overdue.map(function(c){ return c.name + ' — متأخرة منذ ' + fmtDate(c.date); })), 'لا توجد متابعات مستحقة');
        if(b.missed.length){ h(who + 'زيارات مخططة لم تتم (آخر 14 يومًا)'); li(b.missed.map(function(x){ return x.name + ' — كانت ' + fmtDate(x.date); }), ''); }
        if(b.tasks.length){ h(who + 'مهام مستحقة'); li(b.tasks.map(function(t){ return t.text + ' — ' + fmtDate(t.date); }), ''); }
      } else {
        h(who + 'حصيلة اليوم');
        p('زيارات ميدانية: ' + b.today.visits + ' · مكالمات: ' + b.today.calls + ' · طلبات هاتفية: ' + b.today.phoneOrders + ' · طلبات: ' + b.today.orders + ' · مبيعات مسجلة: ' + kd(b.today.sales) + ' · أشخاص قابلتهم: ' + b.today.contacts);
        li(b.today.clinics, 'لم تُسجَّل أي زيارة اليوم');
        h(who + 'الخطة مقابل الواقع');
        p('مخطط: ' + b.plan.length + ' · تمت: ' + b.planDone + (b.planMissedToday.length ? ' · لم تتم: ' + b.planMissedToday.join('، ') : ''));
        if(b.today.reasons.length){ h(who + 'أسباب عدم الطلب'); li(b.today.reasons, ''); }
        if(b.today.followUps.length){ h(who + 'متابعات جُدولت اليوم'); li(b.today.followUps, ''); }
        if(forRep){ h('التارغت بعد اليوم'); p(tLine(b.target)); }
        h(who + 'خطة الغد (' + b.planTomorrow.length + ')');
        li(b.planTomorrow.map(function(e){ return clinicName(e.id) + (e.note ? ' — ' + e.note : ''); }), 'لا توجد خطة للغد بعد — خططي الآن من التطبيق');
      }
    });
    L.push(''); L.push('— UltraMed Field Ops · تقرير آلي');
    var html = '<div dir="rtl" style="font-family:Segoe UI,Tahoma,Arial,sans-serif;font-size:14px;line-height:1.6;color:#111;max-width:640px;margin:0 auto;padding:16px;">'
      + '<div style="font-weight:800;font-size:17px;color:#0b3d2e;margin-bottom:4px;">UltraMed · ' + esc(title) + '</div>'
      + H.join('') + '<div style="margin-top:20px;color:#6b7280;font-size:12px;">UltraMed Field Ops · تقرير آلي</div></div>';
    return { subject: subject, text: L.join('\n'), html: html, blocks: blocks, team: team };
  }
  // ---- Visits storage: one small LIVE document for the current month plus
  // one ARCHIVE document per past month ----
  // Everything used to sit in one cloud document, which has a hard 1 MB cap
  // and grows with every visit and photo thumbnail — the same wall the sales
  // file hit. The app still holds ONE in-memory list; these helpers decide
  // which document each visit lives in and put the pieces back together.
  var VISITS_ARCH_PREFIX = 'visitsArch:';
  function visitMonth(v){ var d = v && v.date; return (typeof d === 'string' && /^\d{4}-\d{2}/.test(d)) ? d.slice(0, 7) : null; }
  function visitsArchKey(month){ return VISITS_ARCH_PREFIX + month; }
  // Where a visit belongs: 'live' for the current month (and any visit with
  // no usable date, or dated in the future by mistake), else its month.
  function visitHome(v, today){ var m = visitMonth(v); return (!m || m >= String(today).slice(0, 7)) ? 'live' : m; }
  function visitsPartition(visits, today){
    var live = [], months = {};
    (visits || []).forEach(function(v){
      if(!v) return;
      var h = visitHome(v, today);
      if(h === 'live') live.push(v); else (months[h] = months[h] || []).push(v);
    });
    return { live: live, months: months };
  }
  // Live + archives → one list. A visit can sit in two documents for a moment
  // (its date was edited before the old document was tidied): keep the copy
  // that lives where its date says it belongs, else the live copy.
  function visitsAssemble(live, archives, today){
    var out = [], at = {}, docAt = [];
    var take = function(v, doc){
      if(!v) return;
      if(v.id == null){ out.push(v); docAt.push(doc); return; }
      var i = at[v.id];
      if(i === undefined){ at[v.id] = out.length; out.push(v); docAt.push(doc); return; }
      var prevAtHome = visitHome(out[i], today) === docAt[i];
      var thisAtHome = visitHome(v, today) === doc;
      if(thisAtHome && !prevAtHome){ out[i] = v; docAt[i] = doc; } // else the first copy (live is read first) stays
    };
    (live || []).forEach(function(v){ take(v, 'live'); });
    Object.keys(archives || {}).sort().forEach(function(m){ (archives[m] || []).forEach(function(v){ take(v, m); }); });
    return out;
  }
  // Ids a document should shed: they are stored, per the local partition, in
  // ANOTHER document that is confirmed to hold them (`storedIn` = id → doc key
  // as last read or written). Nothing is ever dropped from a document unless
  // its new home provably has it.
  function visitsStrayIds(docKey, docArr, homeById, storedHas){
    var stray = [];
    (docArr || []).forEach(function(v){
      if(!v || v.id == null) return;
      var home = homeById[v.id];
      if(!home || home === docKey) return;
      if(storedHas(home, v.id)) stray.push(v.id);
    });
    return stray;
  }
  // A visit photo is marked "waiting to upload" (pending) until the phone that
  // took it sees the cloud hold it (v122); a photo that phone no longer holds
  // and the cloud does not have (the app closed while it was only in memory)
  // is marked lost instead — its small preview stays on the visit. A mark only
  // ever moves forward: waiting → lost → uploaded (no mark; "lost" was that
  // phone's finding, a landing is a fact). When the cloud's copy of the visit
  // has a photo further on, this copy moves it the same way, so a phone whose
  // copy is older never puts "waiting" back. Changes `local` in place (the
  // visit on screen); returns how many marks moved. A visit without photos is
  // left exactly as it is.
  var PHOTO_MARK_RANK = { waiting: 0, lost: 1, up: 2 };
  function photoMarkState(p){ return p && p.pending ? 'waiting' : (p && p.lost ? 'lost' : 'up'); }
  function settlePhotoMarks(local, cloud){
    if(!local || !cloud || !Array.isArray(local.photos) || !Array.isArray(cloud.photos)) return 0;
    var st = Object.create(null), n = 0;
    cloud.photos.forEach(function(p){ if(p && p.id != null) st[p.id] = photoMarkState(p); });
    local.photos.forEach(function(p){ if(p && st[p.id] && st[p.id] !== 'waiting' && settlePhotoMark(p, st[p.id] === 'lost')) n++; });
    return n;
  }
  // One photo's mark moves forward to uploaded (lost false) or lost; a mark
  // already there or further on is left as it is. Changes `p` in place;
  // returns whether it moved.
  function settlePhotoMark(p, lost){
    if(!p) return false;
    var to = lost ? 'lost' : 'up';
    if(PHOTO_MARK_RANK[to] <= PHOTO_MARK_RANK[photoMarkState(p)]) return false;
    delete p.pending;
    if(lost) p.lost = true; else delete p.lost;
    return true;
  }
  // Every sheet of a workbook that holds people, merged and de-duplicated.
  function parseContactWorkbook(sheets, specialties, opts){
    var all = [], perSheet = [], skipped = 0;
    var clinics = (opts && opts.clinics) || [];
    (sheets || []).forEach(function(sh){
      if(isClinicRepSheet(sh.rows)){ perSheet.push({ sheet: sh.name, contacts: 0, error: 'CLINIC_LIST' }); return; }
      var r = parseContactRows(sh.rows, specialties, opts);
      if(r.error){ perSheet.push({ sheet: sh.name, contacts: 0, error: r.error }); return; }
      r.contacts.forEach(function(c){ c.sheet = sh.name; });
      all = all.concat(r.contacts); skipped += r.skipped;
      perSheet.push({ sheet: sh.name, contacts: r.contacts.length });
    });
    var merged = dedupeContacts(all, clinics.length ? function(hint, area){ var m = matchClinicHint(hint, area, clinics); return m.clinicId || null; } : null);
    return { contacts: merged, perSheet: perSheet, skipped: skipped, duplicates: all.length - merged.length,
      error: merged.length ? null : (all.length ? 'NO_ROWS' : 'NO_HEADER') };
  }
  // A sheet listing clinics with their rep ("Account | Rep | Location") tells
  // the importer who a brand-new clinic belongs to. {normalized name → rep}.
  function clinicRepHeader(rows){
    for(var i = 0; i < Math.min((rows || []).length, 10); i++){
      var r = rows[i] || [], nameC = -1, repC = -1, locC = -1;
      for(var c = 0; c < r.length; c++){
        var h = String(r[c] || '').trim();
        if(nameC < 0 && /^(account|clinic|clinic name|customer|اسم العيادة|العيادة|الحساب)$/i.test(h)) nameC = c;
        else if(repC < 0 && /^(rep|representative|salesman|مندوب|المندوبة|المندوب)$/i.test(h)) repC = c;
        else if(locC < 0 && LOCATION_HDR.test(h)) locC = c;
      }
      if(nameC >= 0 && repC >= 0) return { at: i, nameC: nameC, repC: repC, locC: locC };
    }
    return null;
  }
  function isClinicRepSheet(rows){ return !!clinicRepHeader(rows); }
  function parseClinicRepSheet(sheets, reps){
    var map = {}, areas = {};
    (sheets || []).forEach(function(sh){
      var rows = sh.rows || [], hd = clinicRepHeader(rows);
      if(!hd) return;
      for(var j = hd.at + 1; j < rows.length; j++){
        var row = rows[j] || [], nm = String(row[hd.nameC] || '').trim(), rp = String(row[hd.repC] || '').trim();
        if(!nm || !rp) continue;
        var g = guessRepMap([rp], reps)[rp];
        if(!g) continue;
        var key = normClinicName(normClinicHint(nm));
        if(key && !map[key]) map[key] = g;
        if(hd.locC >= 0 && key && !areas[key] && String(row[hd.locC] || '').trim()) areas[key] = String(row[hd.locC]).trim();
      }
    });
    return { reps: map, areas: areas };
  }
  // ---- CLINIC DISTRIBUTION FILE (who owns which clinic) ----
  // Reads a sheet listing accounts and their owner: an "Account / Clinic"
  // column and a "Now with / New rep / Owner" column (never the "Previous"
  // one). Header rows may repeat (one block per person); total rows are
  // skipped. "Mariam + Ghaith" = a SHARED account (first name keeps the
  // clinic on her list; invoices count for whoever issues them).
  function distributionHeader(row){
    var accC = -1, ownC = -1, prevC = -1;
    for(var j = 0; j < (row || []).length; j++){
      var h = String(row[j] == null ? '' : row[j]).toLowerCase().trim();
      if(!h) continue;
      if(/prev|old|before|سابق/.test(h)){ if(prevC < 0) prevC = j; continue; }
      if(accC < 0 && /^(account|clinic|customer|العميل|العيادة|الحساب)/.test(h)) accC = j;
      else if(ownC < 0 && /now with|new rep|new owner|^owner|assigned|^with\b|^rep\b|المندوب الحالي|أصبحت مع|مع من/.test(h)) ownC = j;
    }
    return accC >= 0 && ownC >= 0 ? { accC: accC, ownC: ownC, prevC: prevC } : null;
  }
  function parseDistribution(sheets, reps){
    var out = { rows: [], badOwners: [], error: null }, seen = {};
    (sheets || []).forEach(function(sh){
      var hd = null;
      (sh.rows || []).forEach(function(row){
        var h = distributionHeader(row);
        if(h){ hd = h; return; }
        if(!hd) return;
        // another table's header (a summary block) ends the distribution table
        if((row || []).some(function(v){ return /^(accounts?|clinics?|customers?|name)$/i.test(String(v == null ? '' : v).trim()); })){ hd = null; return; }
        var acct = String(row[hd.accC] == null ? '' : row[hd.accC]).replace(/\s+/g, ' ').trim();
        var own = String(row[hd.ownC] == null ? '' : row[hd.ownC]).trim();
        if(!acct || !/[A-Za-z؀-ۿ]/.test(acct) || /total/i.test(acct) || /total/i.test(String(row[0] || ''))) return;
        if(!own || /^[—\-–]+$/.test(own)) return;
        var names = own.split(/\s*(?:\+|&|\/|,|،|\band\b|\sو\s)\s*/i).map(function(x){ return x.trim(); }).filter(Boolean);
        var map = guessRepMap(names, reps), owners = [];
        names.forEach(function(n){ var r = map[n]; if(r && owners.indexOf(r) < 0) owners.push(r); });
        if(!owners.length){ out.badOwners.push({ account: acct, owner: own }); return; }
        var key = acct.toLowerCase();
        if(seen[key]) return; seen[key] = 1;
        out.rows.push({ account: acct, owners: owners, shared: owners.length > 1, prev: hd.prevC >= 0 ? String(row[hd.prevC] || '').trim() : '' });
      });
    });
    if(!out.rows.length && !out.badOwners.length) out.error = 'NO_DISTRIBUTION';
    return out;
  }
  // Matches each distribution row to app clinics and returns the plan:
  // exact names (or the ERP name map) first, then the branch-aware hint
  // matcher, then a whole branch family ("Orion Dental Centers" → every Orion
  // branch); a pharmacy is only taken when the account says pharmacy, and a
  // clinic named exactly by one row is never swept up by another's family.
  function planDistribution(dist, clinics, erpMap, since){
    var live = (clinics || []).filter(function(c){ return c && c.cls !== 'Closed'; });
    var key = function(x){ return String(x || '').toLowerCase().replace(/\s+/g, ' ').trim(); };
    var byName = Object.create(null); live.forEach(function(c){ (byName[key(c.name)] = byName[key(c.name)] || []).push(c.id); });
    var claimed = {}, found = {};
    dist.rows.forEach(function(r, i){
      var ids = (byName[key(r.account)] || []).slice();
      var v = erpMap && erpMap[r.account];
      if(!ids.length && v && v.charAt(0) !== '@' && live.some(function(c){ return c.id === v; })) ids = [v];
      if(ids.length){ found[i] = { ids: ids, how: 'exact' }; ids.forEach(function(id){ claimed[id] = i; }); }
    });
    var isPh = function(n){ return /pharmac|صيدلية/i.test(n || ''); };
    var toks = function(n){ return normClinicName(n).split(' ').filter(Boolean); };
    var sub = function(a, b){ return a.length && a.every(function(t){ return b.indexOf(t) >= 0; }); };
    dist.rows.forEach(function(r, i){
      if(found[i]) return;
      var wantsPh = isPh(r.account), free = live.filter(function(c){ return claimed[c.id] == null && isPh(c.name) === wantsPh; });
      // A group account ("Orion Dental Centers", "DFC - Dr. Faris Al Sample
      // Dental Centers") covers every branch whose name holds all its words;
      // any other account must carry exactly the same words as one clinic, so
      // "Smile Hub … Shaab" never lands on the Mangaf branch.
      var group = /\b(centers|centres|clinics|branches)\b/i.test(r.account) || /^\s*[A-Z]{2,5}\s*-\s*/.test(r.account);
      var ht = toks(r.account.replace(/\b(centers|centres|clinics|branches)\b/ig, '').replace(/^\s*[A-Z]{2,5}\s*-\s*/, ''));
      var hits = free.filter(function(c){ var ct = toks(c.name); return group ? sub(ht, ct) : (sub(ht, ct) && sub(ct, ht)); });
      if(!hits.length){
        // Only a near name ("Sample Dental" for "Sample Dental Speciality
        // Center"): never moved on a guess — fine if it is already right,
        // otherwise listed for a manual look.
        var GEN = ['hospital', 'moh', 'care', 'services', 'service', 'speciality', 'specialty', 'ph', 'health', 'centre', 'polyclinic'];
        var dh = ht.filter(function(t){ return GEN.indexOf(t) < 0; });
        var near = free.filter(function(c){ var ct = toks(c.name); return (sub(ht, ct) || sub(ct, ht)) && dh.some(function(t){ return ct.indexOf(t) >= 0; }); });
        if(near.length && near.every(function(c){ return c.rep === r.owners[0] && !!c.shared === r.shared; })) found[i] = { ids: near.map(function(c){ return c.id; }), how: 'near' };
        else if(near.length) found[i] = { ids: [], how: 'ambiguous', candidates: near.map(function(c){ return c.name; }) };
        return;
      }
      var oneFamily = hits.every(function(c){ return c.rep === hits[0].rep; });
      if(hits.length === 1 || (group && oneFamily)){
        found[i] = { ids: hits.map(function(c){ return c.id; }), how: hits.length > 1 ? 'family' : 'match' };
        hits.forEach(function(c){ claimed[c.id] = i; });
      } else found[i] = { ids: [], how: 'ambiguous', candidates: hits.map(function(c){ return c.name; }) };
    });
    var plan = { changes: [], same: [], missing: [], ambiguous: [] };
    dist.rows.forEach(function(r, i){
      var f = found[i];
      if(!f || !f.ids.length){ (f && f.how === 'ambiguous' ? plan.ambiguous : plan.missing).push({ account: r.account, owners: r.owners, shared: r.shared, candidates: f && f.candidates }); return; }
      f.ids.forEach(function(id){
        var c = live.find(function(x){ return x.id === id; });
        var to = r.owners[0], wasShared = !!c.shared;
        var item = { account: r.account, clinicId: id, clinic: c.name, from: c.rep || '', to: to, shared: r.shared, wasShared: wasShared, how: f.how, owners: r.owners };
        if(c.rep === to && wasShared === r.shared && (!r.shared || JSON.stringify(c.sharedWith || []) === JSON.stringify(r.owners))) plan.same.push(item); else plan.changes.push(item);
      });
    });
    plan.since = since;
    return plan;
  }
  // Applies a plan to the clinic list in place (the same handover rule as a
  // manual reassignment: from `since`, earlier lines stay with the previous
  // owner). Returns the number of clinics changed.
  function applyDistributionPlan(plan, clinics, reps){
    var n = 0, since = plan.since;
    plan.changes.forEach(function(ch){
      var c = (clinics || []).find(function(x){ return x.id === ch.clinicId; });
      if(!c) return;
      var prev = c.rep;
      if(prev !== ch.to){
        if(prev && (reps || []).indexOf(prev) >= 0){
          if(c.prevRep && c.repSince === since && c.prevRep !== ch.to){ /* changed again within the month: keep the first previous owner */ }
          else if(c.prevRep && c.repSince === since && c.prevRep === ch.to){ c.prevRep = null; c.repSince = null; }
          else { c.prevRep = prev; c.repSince = since; }
        }
        c.rep = ch.to;
      }
      if(ch.shared && !c.shared){ c.shared = true; c.sharedSince = since; }
      if(ch.shared) c.sharedWith = (ch.owners || [ch.to]).slice(); // who covers it (government coverage counts for each)
      if(!ch.shared && c.shared){ c.shared = false; c.sharedSince = null; c.sharedWith = null; }
      n++;
    });
    return n;
  }
  // A clinic hint from a sheet → app clinic, branch-aware: a tie between
  // branches is settled by the contact's area, and a dental hint never lands
  // on the clinic's pharmacy.
  function fullTokens(s){ return String(s || '').toLowerCase().replace(/[^a-z0-9؀-ۿ ]+/g, ' ').split(/\s+/).filter(Boolean); }
  function matchClinicHint(hint, area, clinics){
    var h = normClinicHint(hint);
    if(!h || !hintSaysSomething(h)) return { clinicId: null, method: 'none' };
    var m = matchCustomer(h, clinics, {});
    if(!m.clinicId && !m.ambiguous){
      // "Royal Hayat" → "Royale Hayat Hospital": rare words that nearly match, unique winner only
      var hd0 = distinctiveTokens(h);
      if(hd0.length){
        var near = function(t, u){ return t === u || (t.length >= 4 && u.length >= 4 && (u.indexOf(t) >= 0 || t.indexOf(u) >= 0)) || (t.length >= 5 && u.length >= 5 && levenshtein(t, u) <= 1); };
        var hits = [];
        clinics.forEach(function(c){
          var cd0 = distinctiveTokens(c.name);
          var n = hd0.filter(function(t){ return cd0.some(function(u){ return near(t, u); }); }).length;
          if(n && n * 2 >= hd0.length) hits.push({ id: c.id, n: n });
        });
        var top = hits.filter(function(x){ return x.n === Math.max.apply(null, hits.map(function(y){ return y.n; })); });
        if(top.length === 1) m = { clinicId: top[0].id, channel: false, method: 'near' };
      }
    }
    // "Kuwait Hospital" must not land on "International Hospital" just because both say hospital
    if(m.clinicId && (m.method === 'token' || m.method === 'fuzzy')){
      var cl = clinics.find(function(x){ return x.id === m.clinicId; });
      var hd = distinctiveTokens(h), cd = distinctiveTokens(cl ? cl.name : '');
      var shared = hd.filter(function(t){ return cd.some(function(u){ return u === t || (t.length >= 4 && u.length >= 4 && (u.indexOf(t) >= 0 || t.indexOf(u) >= 0)); }); });
      if(!shared.length) return { clinicId: null, method: 'none' };
    }
    var pool = null;
    if(m.clinicId && m.method === 'family' && m.family){
      var fam = clinicFamilies(clinics).fams[m.family];
      pool = fam ? fam.ids.slice() : null;
    } else if(m.ambiguous && m.candidates) pool = m.candidates.slice();
    if(pool && pool.length > 1){
      var wantsPharmacy = /pharmac|صيدلية/i.test(String(hint));
      var noPh = pool.filter(function(id){ var c = clinics.find(function(x){ return x.id === id; }); return c && !/pharmac|صيدلية/i.test(c.name); });
      if(!wantsPharmacy && noPh.length && noPh.length < pool.length) pool = noPh;
      var at = normClinicName(area || '').split(' ').filter(function(t){ return t.length >= 3; });
      if(at.length && pool.length > 1){
        var byArea = pool.filter(function(id){
          var c = clinics.find(function(x){ return x.id === id; });
          var ct = normClinicName(c ? c.name : '').split(' ');
          return at.some(function(a){ return ct.some(function(t){ return t.length >= 3 && (t.indexOf(a) >= 0 || a.indexOf(t) >= 0); }); });
        });
        if(byArea.length) pool = byArea;
      }
      if(pool.length > 1){                           // "Bayside Clinic" vs "Bayside Medical Service": count every word, not just the rare ones
        var ht = fullTokens(h), best = -1, bestIds = [];
        pool.forEach(function(id){ var c = clinics.find(function(x){ return x.id === id; }); var ct = fullTokens(c ? c.name : ''); var ov = ht.filter(function(t){ return ct.indexOf(t) >= 0; }).length; if(ov > best){ best = ov; bestIds = [id]; } else if(ov === best) bestIds.push(id); });
        if(bestIds.length === 1 && best > 0) pool = bestIds;
      }
      if(pool.length === 1) return { clinicId: pool[0], method: 'branch' };
      if(m.clinicId) return m;                       // family head when the area does not settle it
      return { clinicId: null, ambiguous: true, candidates: pool, method: 'ambiguous' };
    }
    return m;
  }
  function clinicDisplayName(hint){
    var t = normClinicHint(hint).replace(/\s+/g, ' ').trim();
    return t.split(' ').map(function(w){ return /^[a-z]/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w.toUpperCase() === w ? w : w; }).join(' ');
  }
  // ==== DOCTOR CRM ====
  // One flat analytics row per doctor across the visible clinics: visit
  // history (from visits that tagged them), follow-up cadence status
  // (weekly/monthly/quarterly), birthday countdown, handover totals
  // (prescriptions / samples / gifts logged against the doctor), and the
  // doctor's clinic ERP figures — so one screen tracks the person, the
  // paper and the money together.
  var CADENCE_DAYS = { weekly: 7, monthly: 30, quarterly: 90 };
  function daysBetween(a, b){ return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000); }
  function daysToBirthday(birthday, today){
    if(!birthday) return null;
    var md = String(birthday).slice(5); // MM-DD works for full dates and '--MM-DD'
    if(!/^\d{2}-\d{2}$/.test(md)) return null;
    var y = +today.slice(0, 4);
    var next = y + '-' + md;
    if(next < today) next = (y + 1) + '-' + md;
    return daysBetween(today, next);
  }
  // ==== PRESCRIPTIONS GIVEN ON A VISIT (v114) ====
  // The printed prescription forms left on a field visit live on the visit:
  //   v.rx = [{ type, name, qty, doctorId }]   (field visits only; never [])
  // type = an id from the supervisor's `rxTypes` list (until he saves one,
  // the owner's two printed forms are the built-in list); name = the type's
  // name when saved (only a fallback for display); qty = whole PADS, 1–999
  // (the owner counts pads; sheets per pad are not known); doctorId = the person met who got
  // them, or null = left at the clinic with no one person. One line per type
  // and person, so a visit with two doctors is never counted twice.
  // ONE path for everything: screens read the lines through visitRxLines,
  // saves go through cleanVisitRx, and every figure is counted from rxLedger,
  // which also carries the older doctor-profile entries of kind
  // 'prescription' (no type) — each exactly once.
  var RX_MAX = 999;
  // The owner's printed prescription forms (his answer, 11 Oct 2026), in the
  // order the reps see them — the list until the supervisor saves his own.
  var RX_DEFAULT_TYPES = Object.freeze([
    Object.freeze({ id: 'ultramed', name: 'Ultramed fast moving products', active: true }),
    Object.freeze({ id: 'tepe', name: 'Tepe prescription', active: true }),
  ]);
  // A typed quantity, cleaned like the order form's box: whole pads, never
  // negative, capped ("12 pcs" → 12, "2.9" → 2, "-4" → 0, junk → 0).
  function rxQty(v){
    var n = Number(String(v == null ? '' : v).trim());
    if(!isFinite(n)) n = Number(String(v).replace(/[^\d.]/g, ''));
    n = Math.floor(n);
    if(!isFinite(n) || n < 0) return 0;
    return Math.min(RX_MAX, n);
  }
  // An old doctor-profile entry's quantity, counted as it always was: a whole
  // number above 0, else 1 — always a number ('3' used to be added as text).
  function handoverQty(q){ var n = Math.floor(Number(q)); return isFinite(n) && n > 0 ? n : 1; }
  // Ids as stored on a line: a type id is a trimmed string ('' = none); a
  // doctor id is a non-empty string, else null (the clinic).
  function rxTypeId(x){ return typeof x === 'string' ? x.trim() : (typeof x === 'number' && isFinite(x) ? String(x) : ''); }
  function rxDoctorId(x){ return typeof x === 'string' ? (x || null) : (typeof x === 'number' && isFinite(x) ? String(x) : null); }
  function rxIn(d, a, b){ return !!d && d >= a && d <= b; }
  // The supervisor's types (the `rxTypes` document or its bare list), ready
  // to use: ids trimmed (a repeated id: the first wins), names trimmed
  // ('' → 'Prescription'), active unless marked false, the order kept (it is
  // the order on the visit form), any other field kept (room for brands).
  // Missing, damaged or empty → the built-in list (RX_DEFAULT_TYPES). A list
  // whose types are all retired comes back as it is: nothing is switched back on.
  function rxTypeList(doc){
    var src = Array.isArray(doc) ? doc : (doc && typeof doc === 'object' && Array.isArray(doc.types) ? doc.types : []);
    var out = [], seen = Object.create(null);
    src.forEach(function(t){
      if(!t || typeof t !== 'object' || Array.isArray(t)) return;
      var id = typeof t.id === 'string' ? t.id.trim() : '';
      if(!id || seen[id]) return;
      seen[id] = 1;
      var c = {};
      Object.keys(t).forEach(function(k){ if(k !== '__proto__') c[k] = t[k]; });
      c.id = id;
      c.name = String(t.name == null ? '' : t.name).trim() || 'Prescription';
      c.active = t.active !== false;
      out.push(c);
    });
    return out.length ? out : RX_DEFAULT_TYPES.map(function(t){ return { id: t.id, name: t.name, active: true }; });
  }
  function rxTypeIndex(list){ var idx = Object.create(null); list.forEach(function(t){ idx[t.id] = t; }); return idx; }
  function rxNameIn(idx, id, snapshot){
    var t = id == null ? null : idx[rxTypeId(id)];
    if(t) return t.name;
    var s = snapshot == null || typeof snapshot === 'object' ? '' : String(snapshot).trim();
    return s || 'Prescription';
  }
  // A type's name on screen: its current name by id, else the name saved on
  // the line, else 'Prescription'.
  function rxTypeName(id, list, snapshot){ return rxNameIn(rxTypeIndex(rxTypeList(list)), id, snapshot); }
  // Why the supervisor's edited list cannot be saved, or null: every name
  // filled in, at most 40 characters, no two alike (ignoring case and
  // repeated spaces — retired ones included), at least one type active.
  function rxTypesProblem(types){
    var src = Array.isArray(types) ? types : (types && typeof types === 'object' && Array.isArray(types.types) ? types.types : []);
    var seen = Object.create(null), active = 0;
    for(var i = 0; i < src.length; i++){
      var t = src[i] && typeof src[i] === 'object' ? src[i] : {};
      var n = String(t.name == null ? '' : t.name).trim();
      if(!n) return 'name-empty';
      if(n.length > 40) return 'name-long';
      var k = n.replace(/\s+/g, ' ').toLowerCase();
      if(seen[k]) return 'name-duplicate';
      seen[k] = 1;
      if(t.active !== false) active++;
    }
    return active ? null : 'no-active';
  }
  function rxNormLine(l){
    if(!l || typeof l !== 'object') return null;
    var type = rxTypeId(l.type), qty = rxQty(l.qty);
    if(!type || !qty) return null;
    return { type: type, name: l.name == null || typeof l.name === 'object' ? '' : String(l.name), qty: qty, doctorId: rxDoctorId(l.doctorId) };
  }
  // THE read path for a visit's lines (every screen, every count): field
  // visits only — a call or a phone order never carries prescriptions — with
  // whole quantities and junk lines dropped.
  function visitRxLines(v){
    if(!isFieldVisit(v) || !Array.isArray(v.rx)) return [];
    var out = [];
    v.rx.forEach(function(l){ var n = rxNormLine(l); if(n) out.push(n); });
    return out;
  }
  // The lines to store on a visit, from what was typed (THE save path):
  // whole quantities (0 dropped, capped at 999); types on the list — a
  // retired type is still accepted, a type the list does not know only when
  // it is already on the visit being edited (opts.keep), under the name it
  // was saved with; a named person only if met (opts.doctorIds), the clinic
  // (null) always; one line per type and person (repeats added together);
  // people in the order met with the clinic last, then types in list order.
  // opts: { types (document or list), doctorIds, keep (the visit's lines) }
  function cleanVisitRx(lines, opts){
    opts = opts || {};
    var list = rxTypeList(opts.types), idx = rxTypeIndex(list), order = Object.create(null);
    list.forEach(function(t, i){ order[t.id] = i; });
    var kept = Object.create(null);
    (Array.isArray(opts.keep) ? opts.keep : []).forEach(function(l){
      var id = l && typeof l === 'object' ? rxTypeId(l.type) : '';
      if(id && !kept[id]) kept[id] = l.name == null || typeof l.name === 'object' ? '' : String(l.name);
    });
    var met = Object.create(null);
    (Array.isArray(opts.doctorIds) ? opts.doctorIds : []).forEach(function(d, i){ var id = rxDoctorId(d); if(id != null && !(id in met)) met[id] = i; });
    var out = [], acc = Object.create(null);
    (Array.isArray(lines) ? lines : []).forEach(function(l){
      if(!l || typeof l !== 'object') return;
      var type = rxTypeId(l.type), q = rxQty(l.qty), doc = rxDoctorId(l.doctorId);
      if(!type || !q) return;
      if(!(type in idx) && !(type in kept)) return;
      if(doc != null && !(doc in met)) return;
      var k = type + '\u0001' + (doc == null ? '' : doc);
      if(acc[k]){ acc[k].qty = Math.min(RX_MAX, acc[k].qty + q); return; }
      out.push(acc[k] = { type: type, name: type in idx ? idx[type].name : kept[type], qty: q, doctorId: doc });
    });
    var dpos = function(l){ return l.doctorId == null ? Infinity : met[l.doctorId]; };
    var tpos = function(l){ return l.type in order ? order[l.type] : list.length; };
    return out.sort(function(a, b){ return (dpos(a) - dpos(b)) || (tpos(a) - tpos(b)) || (a.type < b.type ? -1 : a.type > b.type ? 1 : 0); });
  }
  // What the lines are, for comparing two visits or an edit: 'type:doctor:qty'
  // sorted — names and order do not matter.
  function rxSig(lines){
    return (Array.isArray(lines) ? lines : []).filter(function(l){ return l && typeof l === 'object'; })
      .map(function(l){ return l.type + ':' + (l.doctorId == null ? '' : l.doctorId) + ':' + l.qty; }).sort().join(',');
  }
  // The lines as one plain English sentence (CSV, Excel, "copy as text"):
  // "Dr. Huda Ali: Ortho care prescription ×5, Whitening prescription ×2;
  //  the clinic (no one person): General prescription ×1".
  // opts: { list (the types, for current names), doctorName(id) → the
  // person's name, or null when no longer on file }
  function rxText(lines, opts){
    opts = opts || {};
    var idx = rxTypeIndex(rxTypeList(opts.list));
    var nameOf = typeof opts.doctorName === 'function' ? opts.doctorName : function(){ return null; };
    var groups = [], by = Object.create(null);
    (Array.isArray(lines) ? lines : []).forEach(function(raw){
      var l = rxNormLine(raw);
      if(!l) return;
      var key = l.doctorId == null ? '' : '#' + l.doctorId, g = by[key];
      if(!g){
        var who = 'the clinic (no one person)';
        if(l.doctorId != null){ var n = nameOf(l.doctorId); who = n ? String(n) : 'a doctor no longer listed'; }
        g = by[key] = { who: who, items: [] };
        groups.push(g);
      }
      g.items.push(rxNameIn(idx, l.type, l.name) + ' ×' + l.qty);
    });
    return groups.map(function(g){ return g.who + ': ' + g.items.join(', '); }).join('; ');
  }
  // Duplicate doctor records were merged (remap: duplicate id → surviving
  // id): the visit's people met, its legacy doctorId and its prescription
  // lines now name the survivor. Lines that then name the same type and
  // person are added together (cap 999), and the lines stay grouped by
  // person in the order met. Changes v in place; true when anything changed.
  function remapVisitDoctors(v, remap){
    if(!v || typeof v !== 'object' || !remap || typeof remap !== 'object') return false;
    var own = Object.prototype.hasOwnProperty;
    var to = function(id){ return id != null && own.call(remap, id) && remap[id] ? remap[id] : id; };
    var hit = false;
    if(Array.isArray(v.doctorIds)){
      var next = Array.from(new Set(v.doctorIds.map(to)));
      if(JSON.stringify(next) !== JSON.stringify(v.doctorIds)){ v.doctorIds = next; hit = true; }
    }
    if(v.doctorId && to(v.doctorId) !== v.doctorId){ v.doctorId = to(v.doctorId); hit = true; }
    var moves = function(l){ return l && typeof l === 'object' && to(l.doctorId) !== l.doctorId; };
    if(Array.isArray(v.rx) && v.rx.some(moves)){
      var out = [], at = Object.create(null);
      v.rx.forEach(function(l){
        if(!l || typeof l !== 'object'){ out.push(l); return; }
        var m = Object.assign({}, l);
        if(to(l.doctorId) !== l.doctorId) m.doctorId = to(l.doctorId);
        var type = rxTypeId(m.type);
        if(!type){ out.push(m); return; }
        var k = type + '\u0001' + (rxDoctorId(m.doctorId) || '');
        if(at[k]){ at[k].qty = Math.min(RX_MAX, rxQty(at[k].qty) + rxQty(m.qty)); return; }
        out.push(at[k] = m);
      });
      var met = Array.isArray(v.doctorIds) ? v.doctorIds : (v.doctorId ? [v.doctorId] : []);
      var pos = function(l){
        if(!l || typeof l !== 'object') return met.length + 2;
        if(rxDoctorId(l.doctorId) == null) return met.length + 1;
        var i = met.indexOf(l.doctorId);
        return i < 0 ? met.length : i;
      };
      v.rx = out.map(function(l, i){ return [l, i]; })
        .sort(function(a, b){ return pos(a[0]) - pos(b[0]) || a[1] - b[1]; })
        .map(function(x){ return x[0]; });
      hit = true;
    }
    return hit;
  }
  // The comparison windows (house rule since v105: the same days): this week
  // = Sunday to today against the same days 7 earlier; this month = day 1 to
  // today against day 1 to the same day of last month (clamped: 31 Oct →
  // 1–30 Sep, 30 Mar → 1–28 Feb).
  function rxWindows(today){
    var weekFrom = getWeekDates(today)[0], monthFrom = today.slice(0, 7) + '-01';
    return { weekFrom: weekFrom, weekTo: today, prevWeekFrom: addDaysStr(weekFrom, -7), prevWeekTo: addDaysStr(today, -7),
      monthFrom: monthFrom, monthTo: today, prevMonthFrom: addMonthsStr(monthFrom, -1), prevMonthTo: addMonthsStr(today, -1) };
  }
  // The clinics a prescription view covers: the current owner's (repFilter
  // 'all' or none = everyone), each id once.
  function rxClinicsFor(clinics, rf){
    var out = [], seen = Object.create(null);
    (Array.isArray(clinics) ? clinics : []).forEach(function(c){
      if(!c || typeof c !== 'object' || c.id == null || seen[c.id]) return;
      if(rf && rf !== 'all' && c.rep !== rf) return;
      seen[c.id] = 1;
      out.push(c);
    });
    return out;
  }
  // EVERY prescription figure is counted from these rows, one per line:
  //   { source: 'visit'|'profile', id, visitId, date, clinicId, doctorId,
  //     listed, type, name, qty, rep, withRep }
  // Visit rows: each line of a field visit (double-saves collapsed), for a
  // clinic in the view — the clinic's current owner, whoever handed the
  // forms over (as the rest of the Doctors page). listed = the person is on
  // the clinic's current doctor list (false for null = the clinic). rep =
  // who logged the visit (a joint visit is one record). Profile rows: each
  // old doctor-profile entry of kind 'prescription' (type null, rep = who
  // handed it). Samples, gifts, calls and phone orders never.
  function rxLedger(data, opts){
    data = data || {}; opts = opts || {};
    var rows = [], byId = Object.create(null);
    rxClinicsFor(data.clinics, opts.repFilter).forEach(function(c){
      var docs = (Array.isArray(c.doctors) ? c.doctors : []).filter(function(d){ return d && typeof d === 'object'; });
      var onFile = Object.create(null);
      docs.forEach(function(d){ if(d.id != null) onFile[d.id] = 1; });
      byId[c.id] = { c: c, onFile: onFile };
      docs.forEach(function(d){
        (Array.isArray(d.handovers) ? d.handovers : []).forEach(function(h, i){
          if(!h || typeof h !== 'object' || h.kind !== 'prescription') return;
          rows.push({ source: 'profile', id: h.id != null && h.id !== '' ? String(h.id) : c.id + '|' + d.id + '|' + i, visitId: null,
            date: String(h.date || ''), clinicId: c.id, doctorId: d.id, listed: true, type: null, name: null,
            qty: handoverQty(h.qty), rep: h.by ? String(h.by) : '', withRep: null });
        });
      });
    });
    // only the visits of these clinics (the duplicate key holds the clinic, so
    // collapsing double-saves after this filter gives the same visits)
    var visits = (Array.isArray(data.visits) ? data.visits : []).filter(function(v){ return v && typeof v === 'object' && byId[v.clinicId]; });
    dedupeVisits(visits).unique.forEach(function(v){
      var k = byId[v.clinicId];
      visitRxLines(v).forEach(function(l, i){
        rows.push(Object.assign({ source: 'visit', id: v.id + ':' + i, visitId: v.id == null ? null : v.id, date: String(v.date || ''),
          clinicId: k.c.id, doctorId: l.doctorId, listed: l.doctorId != null && !!k.onFile[l.doctorId],
          type: l.type, name: l.name, qty: l.qty, rep: v.rep ? String(v.rep) : '', withRep: visitWith(v)[0] || null }, visitWith(v).length > 1 ? { withReps: visitWith(v) } : {}));
      });
    });
    return rows;
  }
  // A doctor's handover figures. Samples, gifts and other items come from the
  // profile entries of those kinds; EVERY prescription figure comes from his
  // ledger rows (his visit lines and his old profile prescription entries,
  // which are never added a second time here). Week and month are compared
  // with the same days before (rxWindows).
  function handoverTotals(handovers, today, rxRows){
    var w = rxWindows(today);
    var t = { prescription: 0, rxWeek: 0, rxPrevWeek: 0, rxMonth: 0, rxPrevMonth: 0,
      sample: 0, gift: 0, other: 0, count: 0, last: null };
    var dated = function(d){ if(d && (!t.last || d > t.last)) t.last = d; };
    (Array.isArray(handovers) ? handovers : []).forEach(function(h){
      if(!h || typeof h !== 'object' || h.kind === 'prescription') return;
      t[h.kind === 'sample' || h.kind === 'gift' ? h.kind : 'other'] += handoverQty(h.qty);
      t.count++;
      dated(String(h.date || ''));
    });
    (Array.isArray(rxRows) ? rxRows : []).forEach(function(r){
      var q = Number(r.qty) || 0;
      t.prescription += q;
      t.count++;
      dated(r.date);
      if(rxIn(r.date, w.weekFrom, w.weekTo)) t.rxWeek += q;
      if(rxIn(r.date, w.prevWeekFrom, w.prevWeekTo)) t.rxPrevWeek += q;
      if(rxIn(r.date, w.monthFrom, w.monthTo)) t.rxMonth += q;
      if(rxIn(r.date, w.prevMonthFrom, w.prevMonthTo)) t.rxPrevMonth += q;
    });
    return t;
  }
  function doctorAnalytics(opts){
    var today = opts.today, out = [];
    var vis = dedupeVisits(opts.visits || []).unique;
    // Prescriptions from the one ledger, built once: a row belongs to the one
    // doctor on file who received the forms. Lines left at the clinic, or to
    // a doctor no longer on file, belong to no doctor (rxGrowth shows them).
    var rxBy = Object.create(null);
    rxLedger({ clinics: opts.clinics, visits: opts.visits }, { repFilter: opts.repFilter }).forEach(function(r){
      if(!r.listed) return;
      var byDoc = rxBy[r.clinicId] || (rxBy[r.clinicId] = Object.create(null));
      (byDoc[r.doctorId] || (byDoc[r.doctorId] = [])).push(r);
    });
    // each clinic's visits, in the order of the list (v126 speed: every doctor went over every visit of the year)
    var visBy = Object.create(null);
    vis.forEach(function(v){ var k = String(v.clinicId); (visBy[k] || (visBy[k] = [])).push(v); });
    (opts.clinics || []).forEach(function(c){
      if(opts.repFilter && opts.repFilter !== 'all' && c.rep !== opts.repFilter) return;
      var cv = visBy[String(c.id)] || [];
      (c.doctors || []).forEach(function(d){
        // Every doctor picked on the visit counts — the multi-select list when
        // present, else the legacy single doctorId — so a two-doctor visit
        // shows in BOTH doctors' reports and old records aren't lost.
        var dv = cv.filter(function(v){
          if(v.clinicId !== c.id) return false;
          var ids = (Array.isArray(v.doctorIds) && v.doctorIds.length) ? v.doctorIds : (v.doctorId ? [v.doctorId] : []);
          return ids.indexOf(d.id) >= 0;
        });
        var dates = dv.map(function(v){ return v.date; }).sort();
        var lastVisit = dates.length ? dates[dates.length - 1] : null;
        var cadence = CADENCE_DAYS[d.cadence] ? d.cadence : null;
        var overdueDays = null, cadenceStatus = 'none';
        if(cadence){
          var since = lastVisit ? daysBetween(lastVisit, today) : null;
          if(since == null){ cadenceStatus = 'due'; overdueDays = CADENCE_DAYS[cadence]; }
          else if(since > CADENCE_DAYS[cadence]){ cadenceStatus = 'due'; overdueDays = since - CADENCE_DAYS[cadence]; }
          else cadenceStatus = 'ok';
        }
        out.push({
          id: d.id, name: d.name, title: d.title || '', clinicId: c.id, clinicName: c.name,
          rep: c.rep || '', phone: d.phone || '', birthday: d.birthday || '', notes: d.notes || '',
          cadence: cadence, cadenceStatus: cadenceStatus, overdueDays: overdueDays,
          lastVisit: lastVisit, fieldVisits: fieldVisitsOf(dv).length,
          calls: dv.filter(function(v){ return v.callOnly; }).length,
          birthdayIn: daysToBirthday(d.birthday, today),
          handovers: handoverTotals(d.handovers, today, (rxBy[c.id] && rxBy[c.id][d.id]) || []),
          visitLog: dv.sort(function(a, b){ return b.date.localeCompare(a.date); }),
        });
      });
    });
    return out;
  }
  // ==== DOCTOR RECORDS: who is who inside a clinic, and what to do about it ====
  // The card a rep fills per doctor. Role = their job in the clinic; influence
  // = their weight in the buying decision; stage = where the relationship is.
  var DOC_ROLES = [
    ['owner', 'Owner'], ['partner', 'Partner'], ['dentist', 'Dentist (employed)'], ['hygienist', 'Hygienist'],
    ['manager', 'Clinic manager'], ['procurement', 'Procurement / purchasing'], ['reception', 'Reception'], ['other', 'Other']
  ];
  var DOC_INFLUENCE = [['decider', 'Decision maker'], ['influencer', 'Influencer'], ['user', 'User only'], ['gatekeeper', 'Gatekeeper']];
  var DOC_STAGES = [['new', 'Not met yet'], ['met', 'Met once'], ['warm', 'Warm'], ['champion', 'Champion'], ['blocked', 'Blocked']];
  var RECORD_FIELDS = ['title', 'role', 'influence', 'stage', 'phone'];
  function doctorRecordCompleteness(d){
    var missing = RECORD_FIELDS.filter(function(f){ return !(d && d[f]); });
    return { pct: Math.round((RECORD_FIELDS.length - missing.length) / RECORD_FIELDS.length * 100), missing: missing };
  }
  // The clinic's decision map: who decides, who influences, who is on our side
  // or against us — plus the gaps in what we know and the rep's next step.
  // opts.analytics = doctorAnalytics rows for this clinic (for last-visit dates).
  function clinicDecisionMap(c, opts){
    opts = opts || {};
    var today = opts.today || null, last = {};
    (opts.analytics || []).forEach(function(a){ last[a.id] = a.lastVisit; });
    var docs = (c && c.doctors) || [];
    var by = function(k, v){ return docs.filter(function(d){ return d[k] === v; }); };
    var names = function(arr, max){ max = max || 3; var n = arr.map(function(d){ return d.name; }); return n.slice(0, max).join(', ') + (n.length > max ? ' +' + (n.length - max) : ''); };
    var deciders = by('influence', 'decider'), influencers = by('influence', 'influencer'), gatekeepers = by('influence', 'gatekeeper');
    var champions = by('stage', 'champion'), blocked = by('stage', 'blocked'), unmet = by('stage', 'new'), metOnce = by('stage', 'met');
    var unknown = docs.filter(function(d){ return !d.influence || !d.role; });
    var noPhone = docs.filter(function(d){ return !d.phone; });
    var gaps = [], steps = [];
    var res = { deciders: deciders, influencers: influencers, gatekeepers: gatekeepers, champions: champions, blocked: blocked, unknown: unknown, noPhone: noPhone, gaps: gaps, steps: steps, total: docs.length };
    if(!docs.length){
      gaps.push('No doctors recorded yet — add who works here and who decides.');
      steps.push('Ask reception for the doctors\' names and who signs the orders.');
      return res;
    }
    if(!deciders.length) gaps.push('No decision maker identified — find out who signs the orders (owner or manager).');
    if(unknown.length) gaps.push(unknown.length + ' doctor' + (unknown.length === 1 ? '' : 's') + ' with unknown role or influence: ' + names(unknown));
    if(noPhone.length) gaps.push(noPhone.length + ' without a phone number: ' + names(noPhone));
    deciders.forEach(function(d){
      var lv = last[d.id];
      if(d.stage === 'blocked'){
        var ally = champions.concat(influencers).filter(function(x){ return x.id !== d.id && x.stage !== 'blocked'; })[0];
        steps.push(d.name + ' (decision maker) is blocked — win over ' + (ally ? ally.name : 'an influencer') + ' first and let them open the door.');
      } else if(d.stage === 'new' || (!lv && d.stage !== 'champion')){
        steps.push('Meet the decision maker ' + d.name + ' — no visit with them yet.');
      } else if(lv && today && daysBetween(lv, today) >= 45){
        steps.push('Decision maker ' + d.name + ' not seen for ' + daysBetween(lv, today) + ' days — visit before the next order cycle.');
      }
    });
    champions.forEach(function(d){
      var other = deciders.filter(function(x){ return x.id !== d.id && x.stage !== 'champion'; })[0];
      steps.push(other ? 'Ask ' + d.name + ' (champion) to introduce you to ' + other.name + '.'
                       : 'Ask ' + d.name + ' (champion) for a prescription or a referral to another clinic.');
    });
    blocked.filter(function(d){ return d.influence !== 'decider'; }).forEach(function(d){
      var via = influencers.concat(gatekeepers, champions).filter(function(x){ return x.id !== d.id && x.stage !== 'blocked'; })[0];
      steps.push('Do not push ' + d.name + ' — work through ' + (via ? via.name : 'another contact') + ' instead.');
    });
    metOnce.forEach(function(d){ steps.push('Second visit for ' + d.name + ' within two weeks — bring samples.'); });
    var unmetOthers = unmet.filter(function(d){ return d.influence !== 'decider'; });
    if(unmetOthers.length) steps.push('Still to meet: ' + names(unmetOthers) + '.');
    if(!steps.length && !gaps.length) steps.push('Decision map complete — keep the champion warm and the decision maker informed.');
    return res;
  }

  // Prescriptions given — the Doctors page's Prescriptions tab and its export,
  // counted from rxLedger only. This week (Sunday to today) and this month
  // (day 1 to today), each against the same days before (rxWindows). Growth
  // = a whole percentage, only when there is something to grow from
  // (previous > 0) and both windows are complete — a window that touches a
  // month whose visits did not load (opts.brokenMonths, 'YYYY-MM') is marked
  // in totals.incomplete and gets no growth anywhere. Lines left at the clinic
  // and lines to a doctor no longer on file count for the clinic, the type
  // and the total but for no doctor, so in every window
  //   doctors + left at the clinic + no longer listed = centers = types = total.
  // opts: { clinics, visits, today, repFilter, types (the rxTypes document or
  // list), brokenMonths }
  // → { windows, totals, byType, byDoctor, byClinic, rows (newest first) }
  function rxGrowth(opts){
    opts = opts || {};
    var w = rxWindows(opts.today), list = rxTypeList(opts.types), rf = opts.repFilter;
    var broken = (Array.isArray(opts.brokenMonths) ? opts.brokenMonths : []).map(function(m){ return String(m).slice(0, 7); });
    var touches = function(a, b){ a = a.slice(0, 7); b = b.slice(0, 7); return broken.some(function(m){ return m >= a && m <= b; }); };
    var incomplete = { week: touches(w.weekFrom, w.weekTo), prevWeek: touches(w.prevWeekFrom, w.prevWeekTo),
      month: touches(w.monthFrom, w.monthTo), prevMonth: touches(w.prevMonthFrom, w.prevMonthTo), total: broken.length > 0 };
    var pct = function(cur, prev){ return prev > 0 ? Math.round((cur - prev) / prev * 100) : null; };
    var acc = function(){ return { week: 0, prevWeek: 0, month: 0, prevMonth: 0, total: 0 }; };
    var add = function(a, r){
      a.total += r.qty;
      if(rxIn(r.date, w.weekFrom, w.weekTo)) a.week += r.qty;
      if(rxIn(r.date, w.prevWeekFrom, w.prevWeekTo)) a.prevWeek += r.qty;
      if(rxIn(r.date, w.monthFrom, w.monthTo)) a.month += r.qty;
      if(rxIn(r.date, w.prevMonthFrom, w.prevMonthTo)) a.prevMonth += r.qty;
    };
    // the figures onto a row: with growth (doctors, centers, totals) or without (types)
    var put = function(o, a, growth){
      o.week = a.week; o.prevWeek = a.prevWeek;
      if(growth) o.weekGrowth = incomplete.week || incomplete.prevWeek ? null : pct(a.week, a.prevWeek);
      o.month = a.month; o.prevMonth = a.prevMonth;
      if(growth) o.monthGrowth = incomplete.month || incomplete.prevMonth ? null : pct(a.month, a.prevMonth);
      o.total = a.total;
      return o;
    };
    var byMonth = function(a, b){ return b.month - a.month || b.total - a.total; };
    var clinicList = rxClinicsFor(opts.clinics, rf);
    // newest first (the sort is stable: rows of one day keep the ledger's order)
    var rows = rxLedger({ clinics: clinicList, visits: opts.visits }).sort(function(a, b){ return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    var all = acc(), byTypeId = Object.create(null), unknown = [], profile = null;
    var perClinic = Object.create(null), perDoctor = Object.create(null);
    list.forEach(function(t){ byTypeId[t.id] = { t: t, a: acc() }; });
    rows.forEach(function(r){
      add(all, r);
      var ty;
      if(r.type == null) ty = profile || (profile = { a: acc() });
      else if(!(ty = byTypeId[r.type])){ ty = byTypeId[r.type] = { id: r.type, name: '', a: acc() }; unknown.push(ty); }
      if(!ty.t && ty.id != null && !ty.name && r.name) ty.name = String(r.name).trim(); // not on this list: its newest saved name
      add(ty.a, r);
      var c = perClinic[r.clinicId] || (perClinic[r.clinicId] = { a: acc(), unnamed: 0, unlisted: 0 });
      add(c.a, r);
      if(r.doctorId == null) c.unnamed += r.qty;
      else if(!r.listed) c.unlisted += r.qty;
      else {
        var ds = perDoctor[r.clinicId] || (perDoctor[r.clinicId] = Object.create(null));
        add(ds[r.doctorId] || (ds[r.doctorId] = acc()), r);
      }
    });
    var byDoctor = [], byClinic = [];
    clinicList.forEach(function(c){
      var pc = perClinic[c.id];
      if(!pc) return;
      var ds = perDoctor[c.id] || Object.create(null), done = Object.create(null), n = 0;
      (Array.isArray(c.doctors) ? c.doctors : []).forEach(function(d){
        if(!d || typeof d !== 'object' || d.id == null || done[d.id] || !ds[d.id]) return;
        done[d.id] = 1; n++;
        byDoctor.push(put({ clinicId: c.id, doctorId: d.id, name: d.name || '', clinicName: c.name || '', rep: c.rep || '' }, ds[d.id], true));
      });
      byClinic.push(put({ clinicId: c.id, name: c.name || '', rep: c.rep || '', doctors: n, unnamed: pc.unnamed, unlisted: pc.unlisted }, pc.a, true));
    });
    // by type: every active type (at 0 too), then retired ones that have
    // lines, both in list order; then types this list does not know (by
    // volume); then the old profile entries, which carry no type
    var byType = [];
    var typeRow = function(x){ return put({ type: x.t.id, name: x.t.name, active: x.t.active }, x.a, false); };
    list.forEach(function(t){ if(t.active) byType.push(typeRow(byTypeId[t.id])); });
    list.forEach(function(t){ if(!t.active && byTypeId[t.id].a.total > 0) byType.push(typeRow(byTypeId[t.id])); });
    unknown.sort(function(a, b){ return b.a.total - a.a.total || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); }).forEach(function(x){
      byType.push(put({ type: x.id, name: x.name || 'Prescription', active: null }, x.a, false));
    });
    if(profile) byType.push(put({ type: null, name: 'Type not recorded (doctor profile)', active: null }, profile.a, false));
    var totals = put({}, all, true);
    totals.incomplete = incomplete;
    return { windows: w, totals: totals, byType: byType, byDoctor: byDoctor.sort(byMonth), byClinic: byClinic.sort(byMonth), rows: rows };
  }
  // Duplicate saves show up as identical visit rows; collapse them for fair counts.
  // The prescriptions given are part of what a visit is (v114): a second
  // visit the same day that differs only in its lines is its own visit, while
  // an exact double-save still collapses. Visits without lines all get the
  // same empty last part, so they group exactly as before.
  function dedupeVisits(visits){
    var seen = {}, unique = [], dup = 0;
    (visits || []).forEach(function(v){
      var key = [v.date, v.rep, v.clinicId, v.callOnly ? 1 : 0, v.orderTotal || 0,
        (v.notes || ''), (v.orders || []).length, rxSig(visitRxLines(v))].join('|') + (v.eventId ? '|e:' + v.eventId : '');   // (v132: an event's day)
      // a double tap = the same visit saved again within 10 minutes; a second real visit to a clinic that day counts
      // (records without a time, from older versions, are compared by their content alone)
      var t = Number(v.ts) || 0, prev = seen[key];
      if(prev && prev.some(function(x){ return !t || !x || Math.abs(t - x) <= 600000; })){ dup++; return; }
      (prev || (seen[key] = [])).push(t); unique.push(v);
    });
    return { unique: unique, dupCount: dup };
  }
  function erpTotals(rows, opts){
    var isEx = (opts && opts.isExchange) || function(){ return false; };
    var t = { net: 0, gross: 0, sret: 0, lines: 0, invoices: Object.create(null), returns: Object.create(null), bySalesman: Object.create(null), from: null, to: null };
    (rows || []).forEach(function(r){
      t.net += r.net; t.gross += r.gross;
      if(isEx(r)) t.exchanged = Math.round(((t.exchanged || 0) + returnValue(r)) * 1000) / 1000;
      else t.sret += returnValue(r);
      t.lines++;
      (r.type === 'return' ? t.returns : t.invoices)[r.doc] = 1;
      var s = t.bySalesman[r.salesman] || (t.bySalesman[r.salesman] = { net: 0, sret: 0, lines: 0 });
      s.net += r.net; s.sret += returnValue(r); s.lines++;
      if(!t.from || r.date < t.from) t.from = r.date;
      if(!t.to || r.date > t.to) t.to = r.date;
    });
    t.invoiceCount = Object.keys(t.invoices).length;
    t.returnCount = Object.keys(t.returns).length;
    return t;
  }
  // ==== RETURNS OF EARLIER INVOICES ====
  // A return document names the invoice it reverses in its remarks
  // ("Philip SINV1234"). When that invoice belongs to an earlier month,
  // the ERP still deducts the return in the month it was booked — so a rep's
  // new month opens with last month's goods coming back. The 'origin' policy
  // moves such returns to the month of the original invoice instead.
  function erpRefFromRemarks(text){
    var m = String(text || '').match(/S\s*INV\s*[-#:]?\s*(\d{4,})/i);
    return m ? 'SINV' + m[1] : null;
  }
  function erpDocNo(doc){ var m = String(doc || '').match(/(\d+)\s*$/); return m ? parseInt(m[1], 10) : null; }
  // Context across every stored row: when each invoice was issued, and the
  // lowest invoice number seen in each month (an earlier number = an earlier month).
  function returnContext(rows){
    var invoiceDates = {}, minNo = {};
    (rows || []).forEach(function(r){
      if(r.type !== 'invoice' || !r.date) return;
      if(!invoiceDates[r.doc] || r.date < invoiceDates[r.doc]) invoiceDates[r.doc] = r.date;
      var n = erpDocNo(r.doc), mo = r.date.slice(0, 7);
      if(n != null && (minNo[mo] == null || n < minNo[mo])) minNo[mo] = n;
    });
    return { invoiceDates: invoiceDates, minNo: minNo };
  }
  // {prior, date, known} for a return that reverses an earlier month's invoice; null otherwise.
  function returnOrigin(r, ctx){
    if(!r || r.type !== 'return' || !r.ref || !ctx) return null;
    var mo = String(r.date || '').slice(0, 7);
    var d = ctx.invoiceDates[r.ref];
    if(d) return d.slice(0, 7) < mo ? { prior: true, date: d, known: true } : { prior: false, date: d, known: true };
    var n = erpDocNo(r.ref), mn = ctx.minNo[mo];
    if(n != null && mn != null && n < mn){
      var prev = new Date(mo + '-01T00:00:00'); prev.setDate(0); // last day of the month before
      return { prior: true, date: localDateStr(prev), known: false };
    }
    return null;
  }
  // policy 'origin': prior-invoice returns are re-dated to the original invoice's
  // month (its exact date when known, else the last day of the month before).
  // policy 'erp' (or anything else): rows unchanged, as the ERP reports them.
  function applyReturnPolicy(rows, policy, ctx){
    if(policy !== 'origin') return rows || [];
    ctx = ctx || returnContext(rows);
    return (rows || []).map(function(r){
      var o = returnOrigin(r, ctx);
      if(!o || !o.prior) return r;
      var c = {}; for(var k in r) c[k] = r[k];
      c.origDate = r.date; c.date = o.date; c.priorReturn = true; c.originKnown = o.known;
      return c;
    });
  }

  // The heart of the evaluation: ERP invoices vs app visits, per app rep.
  // opts: {rows, visits, clinics, erpMap, repMap, from, to}
  function reconcileErp(opts){
    var isExRec = (opts && opts.isExchange) || function(){ return false; };
    var rows = (opts.rows || []).filter(function(r){ return inRange(r.date, opts.from, opts.to); });
    var repMap = opts.repMap || {};
    var clinics = opts.clinics || [];
    var dd = dedupeVisits(filterVisitsByRange(opts.visits, opts.from, opts.to));
    var out = { perRep: [], unmatchedCustomers: [], window: { from: opts.from, to: opts.to } };
    // each customer name matched once, each line's person worked out once (v126 speed: once per line per person before)
    var match = erpMatcher(clinics, opts.erpMap), repOf = new Map();
    var attr = function(r){ if(repOf.has(r)) return repOf.get(r); var v = erpRowRep(r, clinics, opts.erpMap, repMap, match); repOf.set(r, v); return v; };
    // every map here is keyed by a name or a number (customers from the file,
    // reps, clinic ids, documents): no prototype, so a customer named
    // "constructor" or "__proto__" is a key like any other — never a crash,
    // never a value leaked into every object
    var reps = Object.create(null);
    rows.forEach(function(r){ var rep = attr(r); if(rep) reps[rep] = 1; });
    dd.unique.forEach(function(v){ if(v.rep) reps[v.rep] = 1; visitWith(v).forEach(function(r){ reps[r] = 1; }); });
    var unmatchedSet = Object.create(null);
    Object.keys(reps).sort().forEach(function(rep){
      var erpRows = rows.filter(function(r){ return attr(r) === rep; });
      // A visit means a FIELD visit, and a joint attendee is credited too —
      // so calls/remote orders never fake a visit→invoice link, and a joint
      // rep's real visit isn't flagged as "invoiced with no visit".
      var appVisits = dd.unique.filter(function(v){ return repWasThere(v, rep) && isFieldVisit(v); });
      var byCust = Object.create(null);
      erpRows.forEach(function(r){
        var c = byCust[r.customer] || (byCust[r.customer] = { net: 0, sret: 0, docs: Object.create(null) });
        c.net += r.net; c.sret += returnValue(r); c.docs[r.doc] = 1;
      });
      var visitsByClinic = Object.create(null);
      appVisits.forEach(function(v){
        if(!v.clinicId) return;                                     // a general event (v132) is at no clinic
        var c = visitsByClinic[v.clinicId] || (visitsByClinic[v.clinicId] = { visits: 0, orders: 0, logged: 0 });
        c.visits++; if(v.orderTaken){ c.orders++; c.logged += v.orderTotal || 0; }
      });
      var matched = [], invoicedNoVisit = [], channelNet = 0, ignoredNet = 0;
      var matchedClinicIds = Object.create(null);
      Object.keys(byCust).forEach(function(cust){
        var m = match(cust);
        var agg = byCust[cust];
        if(m.ignored){ ignoredNet += agg.net; return; }
        if(m.channel){ channelNet += agg.net; return; }
        if(m.clinicId && visitsByClinic[m.clinicId]){
          matchedClinicIds[m.clinicId] = 1;
          var cl = clinics.find(function(c){ return c.id === m.clinicId; });
          matched.push({ clinicId: m.clinicId, clinicName: cl ? cl.name : m.clinicId,
            customer: cust, net: agg.net, sret: agg.sret, visits: visitsByClinic[m.clinicId].visits });
        } else {
          if(!m.clinicId && !unmatchedSet[cust] && Math.abs(agg.net) + Math.abs(agg.sret) >0.0005){
            unmatchedSet[cust] = 1; out.unmatchedCustomers.push(cust);
          }
          invoicedNoVisit.push({ customer: cust, net: agg.net, sret: agg.sret,
            clinicId: m.clinicId || null });
        }
      });
      var visitedNoInvoice = [];
      Object.keys(visitsByClinic).forEach(function(cid){
        if(matchedClinicIds[cid]) return;
        var cl = clinics.find(function(c){ return c.id === cid; });
        visitedNoInvoice.push({ clinicId: cid, clinicName: cl ? cl.name : (cid || 'Unknown'),
          visits: visitsByClinic[cid].visits, logged: visitsByClinic[cid].logged });
      });
      matched.sort(function(a, b){ return b.net - a.net; });
      invoicedNoVisit.sort(function(a, b){ return b.net - a.net; });
      visitedNoInvoice.sort(function(a, b){ return b.visits - a.visits; });
      var erpNet = erpRows.reduce(function(s, r){ return s + r.net; }, 0);
      var matchedNet = matched.reduce(function(s, m){ return s + m.net; }, 0);
      var clinicNet = erpNet - channelNet - ignoredNet;
      out.perRep.push({
        rep: rep,
        erp: {
          net: Math.round(erpNet * 1000) / 1000,
          invoices: Object.keys(erpRows.reduce(function(a, r){ if(r.type !== 'return') a[r.doc] = 1; return a; }, Object.create(null))).length,
          returns: Math.round(erpRows.reduce(function(s, r){ return s + (isExRec(r) ? 0 : returnValue(r)); }, 0) * 1000) / 1000,
          exchanged: Math.round(erpRows.reduce(function(s, r){ return s + (isExRec(r) ? returnValue(r) : 0); }, 0) * 1000) / 1000,
          channelNet: Math.round(channelNet * 1000) / 1000,
          clinicNet: Math.round(clinicNet * 1000) / 1000,
        },
        app: {
          visits: appVisits.length,
          orders: appVisits.filter(function(v){ return v.orderTaken; }).length,
          logged: Math.round(appVisits.reduce(function(s, v){ return s + (v.orderTotal || 0); }, 0) * 1000) / 1000,
          unknownClinic: appVisits.filter(function(v){ return !clinics.some(function(c){ return c.id === v.clinicId; }); }).length,
          zeroOrders: appVisits.filter(function(v){ return v.orderTaken && !(v.orderTotal > 0); }).length,
        },
        matched: matched, visitedNoInvoice: visitedNoInvoice, invoicedNoVisit: invoicedNoVisit,
        linkagePct: clinicNet > 0 ? Math.round(matchedNet / clinicNet * 100) : 0,
      });
    });
    out.dupRows = dd.dupCount;
    return out;
  }

  // ---- Doctors: one person, one record ----
  // The same doctor was reaching a clinic's list several times (typed twice,
  // added from two devices, imported with a different "Dr." prefix), and
  // several names typed in one box became one "doctor". These helpers give
  // every screen a single rule for what counts as the same person.
  function normDoctorName(s){
    return String(s || '').toLowerCase()
      .replace(/\b(dr|doctor|prof|professor|mr|mrs|ms)\.?\s*/g, ' ')
      .replace(/(^|\s)(الدكتورة|الدكتور|دكتورة|دكتور|أ\.د\.?|د\.?)(?=\s|$)\s*/g, ' ')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
  }
  // "Dr. Ahmed, Dr. Sara / د. نور و د. علي" → four names. (No \b: JavaScript
  // word boundaries do not understand Arabic letters — a standalone "و" is
  // one surrounded by spaces.)
  function splitDoctorNames(input){
    return String(input || '').split(/\s*(?:,|،|;|\/|&|\n|\+|\s+و\s+|\band\b)\s*/i)
      .map(function(s){ return s.trim(); }).filter(function(s){ return normDoctorName(s); });
  }
  // Collapse duplicates by normalized name. The first record survives and
  // absorbs any field the duplicate had filled (title, phone, birthday,
  // cadence, notes, handovers). Returns the merged list and {lostId: keptId}.
  function dedupeDoctors(list){
    var out = [], byName = {}, remap = {};
    (list || []).forEach(function(d){
      if(!d || typeof d !== 'object') return;
      var key = normDoctorName(d.name);
      if(!key){ out.push(d); return; }
      var keep = byName[key];
      if(!keep){ byName[key] = d; out.push(d); return; }
      ['title', 'phone', 'birthday', 'cadence'].forEach(function(f){ if(!keep[f] && d[f]) keep[f] = d[f]; });
      if(d.notes && (keep.notes || '').indexOf(d.notes) < 0) keep.notes = keep.notes ? keep.notes + ' · ' + d.notes : d.notes;
      if(Array.isArray(d.handovers) && d.handovers.length) keep.handovers = (keep.handovers || []).concat(d.handovers);
      if(d.id != null && d.id !== keep.id) remap[d.id] = keep.id;
    });
    return { doctors: out, remap: remap };
  }
  // Union of two devices' doctor lists for the same clinic: by id first, then
  // by person — nothing either side added is lost, nobody appears twice.
  function mergeDoctorLists(local, cloud){
    var have = {};
    var merged = (local || []).filter(Boolean).slice();
    merged.forEach(function(d){ have[d.id] = 1; });
    (cloud || []).forEach(function(d){ if(d && d.id != null && !have[d.id]){ merged.push(d); have[d.id] = 1; } });
    return dedupeDoctors(merged);
  }
  // ---- Three-way merge of one shared record (v121) ----
  // A phone used to save its whole copy of every record: whatever another
  // phone had changed meanwhile was undone, even in records this phone never
  // touched. `base` is the record as the cloud last confirmed it to THIS
  // phone (read from it or written by it). Field by field: changed here only
  // → this phone's value; changed in the cloud only → the cloud's; changed on
  // both → this phone's (the newest save, as before) or `fieldMerge[k]` when
  // given. No base, or the record missing on a side → this phone's copy, as
  // before. Never mutates its inputs. `fromCloud`: the result took anything
  // from the cloud (the caller then shows the merged copy).
  function sameValue(a, b){ return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); }
  function merge3Record(local, cloud, base, fieldMerge){
    if(!local || !cloud || !base || typeof local !== 'object' || typeof cloud !== 'object' || typeof base !== 'object') return { value: local, fromCloud: false };
    var out = {}, took = false, seen = {}, keys = [];
    [local, cloud].forEach(function(o){ Object.keys(o).forEach(function(k){ if(!seen[k]){ seen[k] = 1; keys.push(k); } }); });
    keys.forEach(function(k){
      var L = local[k], C = cloud[k], B = base[k];
      var mine = !sameValue(L, B), theirs = !sameValue(C, B), v = L;
      if(theirs && !mine){ v = C; took = true; }
      else if(theirs && mine && fieldMerge && typeof fieldMerge[k] === 'function'){ v = fieldMerge[k](L, C, B); if(!sameValue(v, L)) took = true; }
      if(v !== undefined) out[k] = v;
    });
    return took ? { value: out, fromCloud: true } : { value: local, fromCloud: false };
  }
  // A clinic's doctors when both phones changed the list: one record per
  // person, each doctor merged field by field against the base (a doctor
  // added on either side is kept, as before; deletions are the delete log's).
  // v123 (the owner's rule of 12 Nov: no automatic merges): two records of the
  // same name are both kept — by id only, never collapsed by person. The
  // supervisor merges possible duplicates by tap (possibleDuplicateDoctors,
  // mergeDoctorPair). `remap` stays in the result for the callers, always empty.
  function mergeDoctorLists3(local, cloud, base){
    var b = {}, c = {}, have = {};
    (base || []).forEach(function(d){ if(d && d.id != null) b[d.id] = d; });
    (cloud || []).forEach(function(d){ if(d && d.id != null) c[d.id] = d; });
    var merged = (local || []).filter(Boolean).map(function(d){
      have[d.id] = 1;
      return (c[d.id] && b[d.id]) ? merge3Record(d, c[d.id], b[d.id]).value : d;
    });
    (cloud || []).forEach(function(d){ if(d && d.id != null && !have[d.id]){ merged.push(d); have[d.id] = 1; } });
    return { doctors: merged, remap: {} };
  }
  // Two devices' doctor lists for the same clinic, when there is no base to
  // merge against: by id only — what either side added is kept, and two
  // records of one name both stay (offered to the supervisor as a possible
  // duplicate, never merged by themselves).
  function unionDoctorsById(local, cloud){
    var have = {};
    var merged = (local || []).filter(Boolean).slice();
    merged.forEach(function(d){ if(d.id != null) have[d.id] = 1; });
    (cloud || []).forEach(function(d){ if(d && d.id != null && !have[d.id]){ merged.push(d); have[d.id] = 1; } });
    return { doctors: merged, remap: {} };
  }
  // Doctors of one clinic who may be one person: the same name once "Dr.",
  // titles and punctuation are dropped (normDoctorName). Groups the supervisor
  // marked "different people" (clinic.distinctDoctors: ['idA|idB', …], each pair
  // in sorted order) are left out. → [{ clinicId, key, doctors: [record, …] }]
  function distinctPair(a, b){ return [String(a), String(b)].sort().join('|'); }
  function possibleDuplicateDoctors(clinics){
    var out = [];
    (clinics || []).forEach(function(c){
      if(!c || c.id == null || !Array.isArray(c.doctors) || c.doctors.length < 2) return;
      var marked = Object.create(null);
      (Array.isArray(c.distinctDoctors) ? c.distinctDoctors : []).forEach(function(p){ if(typeof p === 'string') marked[p] = 1; });
      var by = Object.create(null), order = [];
      c.doctors.forEach(function(d){
        if(!d || d.id == null) return;
        var k = normDoctorName(d.name);
        if(!k) return;
        if(!by[k]){ by[k] = []; order.push(k); }
        by[k].push(d);
      });
      order.forEach(function(k){
        var g = by[k];
        if(g.length < 2) return;
        // a group is offered while any two of it are not marked different
        var open = false;
        for(var i = 0; i < g.length && !open; i++) for(var j = i + 1; j < g.length; j++) if(!marked[distinctPair(g[i].id, g[j].id)]){ open = true; break; }
        if(open) out.push({ clinicId: c.id, key: k, doctors: g.slice() });
      });
    });
    return out;
  }
  // The day plans as every screen reads them — { day: { person: [entry, …] } } (v129, the security audit's C6: one stored
  // "dayPlans": null stopped the main screen of every person on every open). A day that is not an object, a person's
  // value that is not a list and an entry that is neither a clinic id nor an object with one are left out; every shape
  // the app writes stays as it is.
  function cleanDayPlans(d){
    var out = {};
    if(!d || typeof d !== 'object' || Array.isArray(d)) return out;
    Object.keys(d).forEach(function(day){
      var v = d[day];
      if(day === '__proto__' || !v || typeof v !== 'object' || Array.isArray(v)) return;
      var o = {};
      Object.keys(v).forEach(function(r){
        if(r === '__proto__' || !Array.isArray(v[r])) return;
        o[r] = v[r].filter(function(e){ return typeof e === 'string' || typeof e === 'number' || (!!e && typeof e === 'object' && !Array.isArray(e) && (typeof e.id === 'string' || typeof e.id === 'number')); });
      });
      out[day] = o;
    });
    return out;
  }
  // ---- Possible duplicate clinics (v129, the owner's request) ----
  // A clinic typed in twice by hand is usually the same name with other spaces, capitals or punctuation, the same name
  // with other common words ("Clinic" / "Center", «عيادة» / «مركز», "Dr.", "Al"), or one letter typed wrong, missing,
  // extra or two letters swapped ("Dentel", "Nour" / "Noor", "Centre"). Names are folded (accents and Arabic marks
  // dropped, أ إ آ → ا, ة → ه, ى → ي, Arabic digits → 0–9), then two clinics may be one when
  //   (a) the folded names have the same letters and digits (clinicDupKey);
  //   (b) they are the same once the common words are left out (DUP_STOP, and those words with one such typo) —
  //       "Al" / «ال» tried both kept and left out: "Al Noor" = "Alnoor" = "Noor";
  //   (c) what is left differs by ONE such typo, is 5+ characters long and has the same digits ("Smile 1" and
  //       "Smile 2" are branches).
  // "Coral Sample" and "Opal Sample" are two names (two typos). A hint for the eye only: nothing is merged or changed.
  var DUP_STOP = Object.create(null), DUP_AL = Object.create(null);
  ['dental', 'dentist', 'dentists', 'dentistry', 'clinic', 'clinics', 'center', 'centre', 'centers', 'centres', 'medical',
    'polyclinic', 'poly', 'complex', 'specialized', 'specialised', 'specialist', 'specialty', 'speciality', 'the', 'and', 'of',
    'for', 'dr', 'doctor', 'co',
    'عياده', 'العياده', 'عيادات', 'العيادات', 'مركز', 'المركز', 'مجمع', 'المجمع', 'مستوصف', 'طبي', 'الطبي', 'طبيه', 'الطبيه',
    'تخصصي', 'التخصصي', 'اسنان', 'الاسنان', 'للاسنان', 'لطب', 'د', 'دكتور', 'الدكتور']
    .forEach(function(w){ DUP_STOP[w] = 1; });
  ['al', 'el', 'ال'].forEach(function(w){ DUP_AL[w] = 1; });
  var DUP_STOP_LONG = Object.keys(DUP_STOP).filter(function(w){ return w.length >= 6; });
  function clinicDupFold(s){
    return String(s == null ? '' : s).normalize('NFKD').replace(/[̀-ͯؐ-ًؚ-ٰٟـ]/g, '')
      .toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .replace(/[٠-٩]/g, function(d){ return String(d.charCodeAt(0) - 0x660); })
      .replace(/[۰-۹]/g, function(d){ return String(d.charCodeAt(0) - 0x6f0); });
  }
  function clinicDupKey(s){ return clinicDupFold(s).replace(/[^\p{L}\p{N}]+/gu, ''); }
  // true when a and b are the same or one typo apart: a letter wrong, missing or extra, or two neighbours swapped
  function dupOneTypo(a, b){
    if(a === b) return true;
    var la = a.length, lb = b.length;
    if(la - lb > 1 || lb - la > 1) return false;
    var i = 0;
    while(i < la && i < lb && a[i] === b[i]) i++;
    if(la === lb){
      if(a.slice(i + 1) === b.slice(i + 1)) return true;
      return i + 1 < la && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
    }
    return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  }
  function dupIsStop(w){
    return DUP_STOP[w] === 1 || (w.length >= 6 && DUP_STOP_LONG.some(function(s){ return dupOneTypo(w, s); }));
  }
  // → { key: the letters and digits, forms: what is left once the common words are out (with "Al", then without it) }
  function clinicDupForms(name){
    var words = clinicDupFold(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    var core = words.filter(function(w){ return !dupIsStop(w); });
    var withAl = core.join('');
    var noAl = core.filter(function(w){ return DUP_AL[w] !== 1; }).map(function(w){
      if(/^(?:al|el)[a-z]{4,}$/.test(w) || /^ال\p{L}{2,}$/u.test(w)) return w.slice(2);
      return w;
    }).join('');
    return { key: words.join(''), forms: withAl === noAl ? [withAl] : [withAl, noAl] };
  }
  // → { byId: {id: [the ids of the other clinics of its group]}, groups: [[id, …]] } — groups and ids in list order
  function possibleDuplicateClinics(list){
    var items = [];
    (list || []).forEach(function(c){
      if(!c || c.id == null) return;
      var f = clinicDupForms(c.name);
      if(f.key.length < 3) return;   // too short to tell a typo from another name
      items.push({ id: String(c.id), key: f.key, forms: f.forms });
    });
    var parent = items.map(function(_, i){ return i; });
    var find = function(x){ while(parent[x] !== x){ parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    var join = function(a, b){ a = find(a); b = find(b); if(a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
    // (a) and (b): the same text
    var first = Object.create(null);
    var same = function(k, i){ if(first[k] != null) join(first[k], i); else first[k] = i; };
    items.forEach(function(it, i){
      same('k:' + it.key, i);
      it.forms.forEach(function(f){ if(f.length >= 3) same('f:' + f, i); });
    });
    // (c) one typo apart: only forms of the same length or one apart are compared
    var byLen = Object.create(null);
    items.forEach(function(it, i){
      it.forms.forEach(function(f){ if(f.length >= 5) (byLen[f.length] = byLen[f.length] || []).push({ i: i, f: f, d: f.replace(/\D+/g, '') }); });
    });
    var near = function(x, y){ if(x.i !== y.i && x.d === y.d && dupOneTypo(x.f, y.f)) join(x.i, y.i); };
    Object.keys(byLen).forEach(function(L){
      var a = byLen[L], b = byLen[Number(L) + 1] || [];
      for(var x = 0; x < a.length; x++){
        for(var y = x + 1; y < a.length; y++) near(a[x], a[y]);
        for(var z = 0; z < b.length; z++) near(a[x], b[z]);
      }
    });
    var by = Object.create(null), roots = [];
    items.forEach(function(it, i){ var r = find(i); if(!by[r]){ by[r] = []; roots.push(r); } by[r].push(it.id); });
    var groups = roots.map(function(r){ return by[r]; }).filter(function(g){ return g.length > 1; });
    var byId = Object.create(null);
    groups.forEach(function(g){ g.forEach(function(id){ byId[id] = g.filter(function(o){ return o !== id; }); }); });
    return { byId: byId, groups: groups };
  }
  // The clinic list's alphabetical order: capitals, accents, spaces and punctuation do not count, numbers in
  // number order ("Clinic 2" before "Clinic 10"); a tie keeps the names' own text, then the ids, so the order never
  // changes between two drawings.
  var _nameColl = null;
  function clinicNameCompare(a, b){
    if(!_nameColl) _nameColl = new Intl.Collator(['en', 'ar'], { sensitivity: 'base', ignorePunctuation: true, numeric: true });
    var x = String(a && a.name != null ? a.name : ''), y = String(b && b.name != null ? b.name : '');
    return _nameColl.compare(x, y) || (x < y ? -1 : x > y ? 1 : 0) || String(a && a.id).localeCompare(String(b && b.id));
  }
  // The record a tap-made merge keeps: `keep` with every field `drop` holds
  // that `keep` lacks; a field both filled differently stays `keep`'s, and
  // the other value is written into the notes ("Also recorded: phone 222") —
  // nothing either record held is lost. Handovers join. Never mutates its
  // inputs. → { doctor, conflicts: [field, …] }
  function mergeDoctorPair(keep, drop){
    var out = JSON.parse(JSON.stringify(keep || {})), d = drop || {}, conflicts = [], notes = [];
    var empty = function(v){ return v == null || v === '' || (Array.isArray(v) && !v.length); };
    Object.keys(d).forEach(function(f){
      if(f === 'id' || f === 'name' || f === 'notes' || f === 'handovers') return;
      var a = out[f], b = d[f];
      if(empty(b)) return;
      if(empty(a)){ out[f] = JSON.parse(JSON.stringify(b)); return; }
      if(JSON.stringify(a) !== JSON.stringify(b)){ conflicts.push(f); notes.push(f + ' ' + (typeof b === 'object' ? JSON.stringify(b) : String(b))); }
    });
    var n0 = String(out.notes || '').trim(), n1 = String(d.notes || '').trim();
    var parts = n0 ? [n0] : [];
    if(n1 && n0.indexOf(n1) < 0) parts.push(n1);
    if(notes.length) parts.push('Also recorded: ' + notes.join(' · '));
    if(String(d.name || '').trim() && normDoctorName(d.name) === normDoctorName(out.name) && String(d.name).trim() !== String(out.name || '').trim() && parts.join(' · ').indexOf(String(d.name).trim()) < 0) parts.push('Also written as: ' + String(d.name).trim());
    out.notes = parts.join(' · ');
    if(Array.isArray(d.handovers) && d.handovers.length){
      var have = Object.create(null);
      out.handovers = (Array.isArray(out.handovers) ? out.handovers : []).slice();
      out.handovers.forEach(function(h){ if(h && h.id != null) have[h.id] = 1; });
      d.handovers.forEach(function(h){ if(!(h && h.id != null && have[h.id])) out.handovers.push(JSON.parse(JSON.stringify(h))); });
    }
    return { doctor: out, conflicts: conflicts };
  }

  // ---- Documents the cloud cannot store (v123) ----
  // The cloud refuses a document above 1 MiB (its name and field names count
  // too). Whether `str` fits in `max` UTF-8 bytes, without encoding a string
  // that is surely below or surely above it.
  function fitsBytes(str, max){
    var s = String(str == null ? '' : str);
    if(s.length > max) return false;          // every character is at least one byte
    if(s.length * 3 <= max) return true;       // and at most three per UTF-16 unit
    return utf8Len(s) <= max;
  }
  // The daily backup as stored: the whole snapshot when it is at most
  // `slimAt` bytes; above it, this month's visits keep their photos' ids and
  // marks but not their small previews (the full photos are their own
  // documents) — so the backup still fits. `tooLarge` when even that is over
  // `max`. → { str, bytes, slimmed: photos left without a preview, tooLarge }
  function snapshotPayload(doc, opts){
    opts = opts || {};
    var slimAt = opts.slimAt || 900000, max = opts.max || 1000000;
    var str = JSON.stringify(doc), bytes = utf8Len(str), slimmed = 0;
    if(bytes > slimAt){
      var visits = (Array.isArray(doc && doc.visits) ? doc.visits : []).map(function(v){
        if(!v || !Array.isArray(v.photos) || !v.photos.some(function(p){ return p && p.thumb; })) return v;
        var c = Object.assign({}, v);
        c.photos = v.photos.map(function(p){ if(!p || !p.thumb) return p; slimmed++; var q = Object.assign({}, p); delete q.thumb; return q; });
        return c;
      });
      if(slimmed){
        str = JSON.stringify(Object.assign({}, doc, { visits: visits, slim: { photos: slimmed } }));
        bytes = utf8Len(str);
      }
    }
    return { str: str, bytes: bytes, slimmed: slimmed, tooLarge: bytes > max };
  }
  // A whole-day Restore of a backup that left the photo previews out: each
  // photo without one takes the preview this phone holds under the same photo
  // id now (the visits on screen). Never mutates its inputs. → { visits, filled }
  function fillSnapThumbs(snapVisits, currentVisits){
    var thumbs = Object.create(null), filled = 0;
    (currentVisits || []).forEach(function(v){ (v && Array.isArray(v.photos) ? v.photos : []).forEach(function(p){ if(p && p.id != null && p.thumb && !thumbs[p.id]) thumbs[p.id] = p.thumb; }); });
    var out = (Array.isArray(snapVisits) ? snapVisits : []).map(function(v){
      if(!v || !Array.isArray(v.photos) || !v.photos.some(function(p){ return p && p.id != null && !p.thumb && thumbs[p.id]; })) return v;
      var c = Object.assign({}, v);
      c.photos = v.photos.map(function(p){ if(!p || p.id == null || p.thumb || !thumbs[p.id]) return p; filled++; return Object.assign({}, p, { thumb: thumbs[p.id] }); });
      return c;
    });
    return { visits: out, filled: filled };
  }
  // Chat messages and memories carry a small photo preview each, all in one
  // document. When the list would pass `max` bytes, the previews of the oldest
  // entries are left out until it fits — the entry (its words, who, when) and
  // its full photo (its own document, photo:<id>) stay. Entries without a
  // photo id never lose anything. Never mutates its input.
  // → { list, dropped: previews left out, fits }
  function trimTeamThumbs(list, max){
    var arr = Array.isArray(list) ? list.slice() : [];
    var str = JSON.stringify(arr);
    if(fitsBytes(str, max)) return { list: arr, dropped: 0, fits: true };
    var bytes = utf8Len(str), dropped = 0;
    var idx = arr.map(function(x, i){ return [x, i]; }).filter(function(p){ return p[0] && p[0].thumb && (p[0].photoId != null || p[0].id != null); })
      .sort(function(a, b){ return ((a[0].ts || 0) - (b[0].ts || 0)) || (a[1] - b[1]); });
    for(var k = 0; k < idx.length && bytes > max; k++){
      var x = idx[k][0], i = idx[k][1];
      var q = Object.assign({}, x); delete q.thumb; q.noThumb = true;
      bytes -= utf8Len(JSON.stringify(x)) - utf8Len(JSON.stringify(q));
      arr[i] = q; dropped++;
    }
    return { list: arr, dropped: dropped, fits: bytes <= max };
  }

  // A visit's photos when both phones changed them (v123), three ways by id: a
  // photo added on either side is kept, one removed on either side stays
  // removed; a photo on both sides keeps this phone's entry (its upload mark
  // is moved forward from the cloud's afterwards — settlePhotoMarks).
  function mergePhotos3(local, cloud, base){
    var B = Object.create(null), L = Object.create(null);
    (base || []).forEach(function(p){ if(p && p.id != null) B[p.id] = 1; });
    (local || []).forEach(function(p){ if(p && p.id != null) L[p.id] = 1; });
    var inC = Object.create(null);
    (cloud || []).forEach(function(p){ if(p && p.id != null) inC[p.id] = 1; });
    var out = [];
    (local || []).forEach(function(p){ if(p && (p.id == null || !(B[p.id] && !inC[p.id]))) out.push(p); });
    (cloud || []).forEach(function(p){ if(p && p.id != null && !L[p.id] && !B[p.id]) out.push(p); });
    return out;
  }

  // ---- ERP sales storage split ----
  // Every uploaded period's rows used to sit inside ONE cloud document. A
  // month of invoice lines is ~250 KB, so that document grew past what a
  // phone can read or write inside the app's save timeouts (and towards the
  // cloud's hard 1 MB document cap) — imports then silently never landed.
  // Now the index document keeps only the light period headers; each
  // period's packed rows live in their own chunk documents, addressed by
  // period id + revision (the revision changes whenever the rows do).
  var ERP_CHUNK_ROWS = 1200;
  var ERP_CHUNK_BYTES = 350000; // JSON bytes per chunk document — a third of the cloud's 1 MB cap
  function erpRowsKey(p){ return 'erpRows:' + p.id + ':' + (p.rev || 0); }
  // Rows → chunk arrays bounded by BOTH row count and JSON size, so a future
  // export with long remarks or product names can never push one document
  // past the cloud's limit. Always yields at least one (possibly empty) chunk.
  function erpChunkRows(rows, chunkRows, chunkBytes){
    chunkRows = chunkRows || ERP_CHUNK_ROWS; chunkBytes = chunkBytes || ERP_CHUNK_BYTES;
    var chunks = [], cur = [], bytes = 2;
    for(var i = 0; i < rows.length; i++){
      var len = JSON.stringify(rows[i]).length + 1;
      if(cur.length && (cur.length >= chunkRows || bytes + len > chunkBytes)){ chunks.push(cur); cur = []; bytes = 2; }
      cur.push(rows[i]); bytes += len;
    }
    chunks.push(cur);
    return chunks;
  }
  // In-memory sales (periods carry rows) → {index, docs:{chunkKey: rows[]}}.
  // A period whose rows could not be read (rowsMissing) keeps its stored
  // reference untouched and emits no documents: its chunks stay in the cloud
  // for the next successful read, and are never overwritten with nothing.
  function erpSplitForStorage(sales, chunkRows, chunkBytes){
    var index = Object.assign({}, sales || {}, { periods: [] });
    var docs = {};
    ((sales && sales.periods) || []).forEach(function(p){
      if(!p) return;
      var head;
      if(p.rowsMissing && p.rowsRef){
        head = Object.assign({}, p); delete head.rows; delete head.rowsMissing;
        index.periods.push(head);
        return;
      }
      var rows = Array.isArray(p.rows) ? p.rows : [];
      var key = erpRowsKey(p);
      var parts = erpChunkRows(rows, chunkRows, chunkBytes);
      for(var i = 0; i < parts.length; i++) docs[key + ':' + i] = parts[i];
      head = Object.assign({}, p, { rowsRef: { key: key, chunks: parts.length, count: rows.length } });
      delete head.rows; delete head.rowsMissing;
      index.periods.push(head);
    });
    return { index: index, docs: docs };
  }
  // Every chunk key an index references (nothing for legacy inline rows).
  function erpChunkKeys(index){
    var keys = [];
    ((index && index.periods) || []).forEach(function(p){
      if(!p || !p.rowsRef) return;
      if(Array.isArray(p.rows) && !p.rowsMissing) return; // legacy inline rows need no chunks; a missing period (rows:[]) does
      for(var i = 0; i < (p.rowsRef.chunks || 0); i++) keys.push(p.rowsRef.key + ':' + i);
    });
    return keys;
  }
  // Index + chunk docs {key: rows[]} → in-memory sales. A period whose chunks
  // could not be read comes back with rows:[] and rowsMissing:true (listed in
  // `missing`) so the caller can refuse to save over it. Legacy periods that
  // still carry rows inline pass straight through.
  function erpAssemble(index, docs){
    docs = docs || {};
    var sales = Object.assign({ periods: [] }, index || {}, { periods: [] });
    var missing = [];
    ((index && index.periods) || []).forEach(function(p){
      if(!p) return;
      if(Array.isArray(p.rows) && !(p.rowsMissing && p.rowsRef)){ sales.periods.push(p); return; }
      var ref = p.rowsRef, rows = [], ok = !!ref;
      if(ref){
        for(var i = 0; i < (ref.chunks || 0); i++){
          var part = docs[ref.key + ':' + i];
          if(!Array.isArray(part)){ ok = false; break; }
          rows = rows.concat(part);
        }
        if(ok && ref.count != null && rows.length !== ref.count) ok = false;
      }
      var q = Object.assign({}, p, { rows: ok ? rows : [] });
      if(ok) delete q.rowsMissing; else { q.rowsMissing = true; missing.push(p.id); }
      sales.periods.push(q);
    });
    return { sales: sales, missing: missing };
  }
  // Merge-on-save for the index: two devices can each import a file. A
  // period the cloud has and we do not is kept — unless it was deliberately
  // replaced or deleted (a tombstone in `removed`, from either side). On a
  // shared id the HIGHER revision wins (every change to a period's rows bumps
  // its rev), ties go to local. Periods taken from the cloud arrive as bare
  // headers (`added` counts them) — the caller must fetch their rows.
  // Tombstones expire after 60 days so the index never grows without bound.
  function erpMergeIndex(local, cloud, now){
    now = now || Date.now();
    var out = Object.assign({}, local || {});
    var removed = Object.assign({}, (cloud && cloud.removed) || {}, (local && local.removed) || {});
    Object.keys(removed).forEach(function(id){ if(!(removed[id] > now - 60 * 86400000)) delete removed[id]; });
    var cloudById = {};
    ((cloud && cloud.periods) || []).forEach(function(p){ if(p && p.id != null) cloudById[p.id] = p; });
    var have = {}, added = 0, periods = [];
    ((local && local.periods) || []).forEach(function(p){
      if(!p || removed[p.id]) return;
      var c = cloudById[p.id];
      if(c && (c.rev || 0) > (p.rev || 0) && !Array.isArray(c.rows)){ periods.push(c); added++; }
      else periods.push(p);
      have[p.id] = 1;
    });
    ((cloud && cloud.periods) || []).forEach(function(p){
      if(!p || have[p.id] || removed[p.id]) return;
      periods.push(p); have[p.id] = 1; added++;
    });
    out.periods = periods;
    out.removed = removed;
    // who-is-who: per name, the most recent decision wins (repMapAt stamps;
    // an unstamped entry counts as oldest; ties go to local)
    var lm = (local && local.repMapGlobal) || {}, cm = (cloud && cloud.repMapGlobal) || {};
    var la = (local && local.repMapAt) || {}, ca = (cloud && cloud.repMapAt) || {};
    var repMap = {}, repMapAt = {};
    Object.keys(cm).forEach(function(k){ repMap[k] = cm[k]; if(ca[k]) repMapAt[k] = ca[k]; });
    Object.keys(lm).forEach(function(k){
      var mine = la[k] || 0, theirs = ca[k] || 0;
      if(!(k in cm) || mine >= theirs){ repMap[k] = lm[k]; if(mine) repMapAt[k] = mine; }
    });
    out.repMapGlobal = repMap;
    out.repMapAt = repMapAt;
    out.seeds = Object.assign({}, (cloud && cloud.seeds) || {}, (local && local.seeds) || {});
    // chunk documents nobody references any more, with the moment they were
    // first seen orphaned (the earliest sighting wins) — deleted only later
    var orphans = Object.assign({}, (local && local.orphans) || {});
    Object.keys((cloud && cloud.orphans) || {}).forEach(function(k){ var c = cloud.orphans[k]; if(!(orphans[k] <= c)) orphans[k] = c; });
    out.orphans = orphans;
    return { merged: out, added: added };
  }
  // Global overlap invariant: for one salesman and one calendar day there is
  // exactly ONE uploaded period — the most recently IMPORTED file wins. Every
  // import enforces this on the device that imports; enforcing it again after
  // every merge with the cloud means two devices importing overlapping files,
  // or an index write that landed after the app had given up on it, can never
  // double-count a day. Precedence is importedAt (immutable), so bumping a
  // period's revision when its rows are stripped never reorders anything and
  // the pass is idempotent. Older overlapping periods lose the winner's
  // salesmen over the winner's date span; a period left with no rows is
  // tombstoned. A period whose rows are not on this device is never stripped,
  // but still claims its salesmen (from its who-is-who map).
  // opts.keyOf(row, period) / opts.nameKey(name, period): how a salesman is
  // identified (the app keys on the rep a name maps to, so a re-spelled ERP
  // name never counts as a second person). Default: the raw name.
  function erpEnforceNoOverlap(sales, now, opts){
    now = now || Date.now();
    var keyOf = (opts && opts.keyOf) || function(r){ return r[8]; };
    var nameKey = (opts && opts.nameKey) || function(n){ return n; };
    var periods = ((sales && sales.periods) || []).filter(Boolean);
    var order = periods.slice().sort(function(a, b){
      var ia = String(a.importedAt || ''), ib = String(b.importedAt || '');
      return ib.localeCompare(ia) || (b.rev || 0) - (a.rev || 0);
    });
    var removed = Object.assign({}, (sales && sales.removed) || {});
    var claimed = {}; // salesman -> [{from, to}] taken by newer periods
    var replacement = {}, dropped = {}, changed = 0;
    order.forEach(function(p){
      var readable = Array.isArray(p.rows) && !p.rowsMissing;
      var salesmen = {};
      if(readable) p.rows.forEach(function(r){ salesmen[keyOf(r, p)] = 1; });
      else Object.keys(p.repMap || {}).forEach(function(k){ salesmen[nameKey(k, p)] = 1; });
      if(readable){
        var kept = p.rows.filter(function(r){
          var spans = claimed[keyOf(r, p)];
          if(!spans) return true;
          for(var i = 0; i < spans.length; i++) if(r[0] >= spans[i].from && r[0] <= spans[i].to) return false;
          return true;
        });
        if(kept.length !== p.rows.length){
          changed++;
          if(!kept.length){ removed[p.id] = now; dropped[p.id] = 1; }
          else {
            var net = 0, from = null, to = null;
            kept.forEach(function(r){ net += (r[6] || 0); if(!from || r[0] < from) from = r[0]; if(!to || r[0] > to) to = r[0]; });
            replacement[p.id] = Object.assign({}, p, { rows: kept, rowCount: kept.length, net: Math.round(net * 1000) / 1000,
              from: from || p.from, to: to || p.to, rev: now });
          }
        }
      }
      // claim AFTER being stripped: a stripped period claims only what it still spans
      var q = replacement[p.id] || p;
      if(!dropped[p.id] && q.from && q.to) Object.keys(salesmen).forEach(function(sm){ (claimed[sm] = claimed[sm] || []).push({ from: q.from, to: q.to }); });
    });
    var out = Object.assign({}, sales || {}, {
      periods: periods.filter(function(p){ return !dropped[p.id]; }).map(function(p){ return replacement[p.id] || p; }),
      removed: removed,
    });
    return { sales: out, changed: changed };
  }

  // ---- Minimal XLSX reader (no libraries) ----
  // .xlsx is a ZIP of XML files; browsers and Node both ship the pieces we
  // need (DataView + DecompressionStream). Returns [{name, rows[][]}].
  function xmlUnescape(s){
    return String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&#(\d+);|&#x([0-9a-f]+);/gi, function(m, d, h){ var n = d ? parseInt(d, 10) : parseInt(h, 16); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }) // "&#8212;" → "—"
      .replace(/&amp;/g, '&');
  }
  async function inflateRaw(bytes){
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function readXlsx(buffer){
    var u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    var eocd = -1;
    for(var i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65536); i--){
      if(dv.getUint32(i, true) === 0x06054b50){ eocd = i; break; }
    }
    if(eocd < 0) throw new Error('NOT_ZIP');
    var count = dv.getUint16(eocd + 10, true);
    var p = dv.getUint32(eocd + 16, true);
    var entries = {};
    var td = new TextDecoder();
    for(var f = 0; f < count; f++){
      if(dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true);
      var csize = dv.getUint32(p + 20, true);
      var nlen = dv.getUint16(p + 28, true);
      var elen = dv.getUint16(p + 30, true);
      var clen = dv.getUint16(p + 32, true);
      var lho = dv.getUint32(p + 42, true);
      entries[td.decode(u8.subarray(p + 46, p + 46 + nlen))] = { method: method, csize: csize, lho: lho };
      p += 46 + nlen + elen + clen;
    }
    async function readEntry(name){
      var e = entries[name];
      if(!e || dv.getUint32(e.lho, true) !== 0x04034b50) return null;
      var start = e.lho + 30 + dv.getUint16(e.lho + 26, true) + dv.getUint16(e.lho + 28, true);
      var data = u8.subarray(start, start + e.csize);
      return td.decode(e.method === 0 ? data : await inflateRaw(data));
    }
    var shared = [];
    var ss = await readEntry('xl/sharedStrings.xml');
    if(ss){
      (ss.match(/<si[\s>][\s\S]*?<\/si>/g) || []).forEach(function(si){
        shared.push(xmlUnescape((si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || [])
          .map(function(t){ return t.replace(/<t[^>]*>/, '').replace('</t>', ''); }).join('')));
      });
    }
    var wb = (await readEntry('xl/workbook.xml')) || '';
    var relXml = (await readEntry('xl/_rels/workbook.xml.rels')) || '';
    var rels = {};
    (relXml.match(/<Relationship\b[^>]*\/?>/g) || []).forEach(function(r){
      var id = (r.match(/Id="([^"]+)"/) || [])[1];
      var tg = (r.match(/Target="([^"]+)"/) || [])[1];
      if(id && tg) rels[id] = (tg.charAt(0) === '/' ? tg.slice(1) : 'xl/' + tg.replace(/^xl\//, ''));
    });
    var sheets = [];
    var tags = wb.match(/<sheet\b[^>]*\/?>/g) || [];
    for(var s = 0; s < tags.length; s++){
      var nm = xmlUnescape((tags[s].match(/name="([^"]+)"/) || [])[1] || ('Sheet' + (s + 1)));
      var rid = (tags[s].match(/r:id="([^"]+)"/) || [])[1];
      var xml = await readEntry(rels[rid] || ('xl/worksheets/sheet' + (s + 1) + '.xml'));
      if(!xml) continue;
      var rows = [];
      var cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      var cellValue = function(attrs, body){
        var t = (attrs.match(/\bt="([^"]+)"/) || [])[1] || '';
        if(t === 'inlineStr'){
          var it = body.match(/<t[^>]*>([\s\S]*?)<\/t>/);
          return it ? xmlUnescape(it[1]) : '';
        }
        var vm = body.match(/<v>([\s\S]*?)<\/v>/);
        return vm ? (t === 's' ? (shared[parseInt(vm[1], 10)] || '') : xmlUnescape(vm[1])) : '';
      };
      var colOf = function(letters){ var col = 0; for(var L = 0; L < letters.length; L++) col = col * 26 + (letters.charCodeAt(L) - 64); return col; };
      // Walk <row> by <row>: some generators omit the r="A1" cell address
      // (cells are then simply sequential), and a self-closing <row/> must not
      // swallow its neighbours.
      var rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, rm, nextRow = 0, sawRow = false;
      while((rm = rowRe.exec(xml))){
        sawRow = true;
        var rAttr = (rm[1].match(/\br="(\d+)"/) || [])[1];
        var rowIdx = rAttr ? parseInt(rAttr, 10) - 1 : nextRow;
        nextRow = rowIdx + 1;
        var colSeq = 0, cm;
        var rowBody = rm[2] || '';
        while((cm = cellRe.exec(rowBody))){
          var ref = cm[1].match(/\br="([A-Z]+)(\d+)"/);
          var col = ref ? colOf(ref[1]) : colSeq + 1;
          colSeq = col;
          (rows[rowIdx] = rows[rowIdx] || [])[col - 1] = cellValue(cm[1], cm[2] || '');
        }
      }
      if(!sawRow){ // no <row> wrappers at all — address every cell by its r= attribute
        var m;
        while((m = cellRe.exec(xml))){
          var ref2 = m[1].match(/\br="([A-Z]+)(\d+)"/);
          if(!ref2) continue;
          (rows[parseInt(ref2[2], 10) - 1] = rows[parseInt(ref2[2], 10) - 1] || [])[colOf(ref2[1]) - 1] = cellValue(m[1], m[2] || '');
        }
      }
      for(var rI = 0; rI < rows.length; rI++){
        if(!rows[rI]){ rows[rI] = []; continue; }
        for(var cI = 0; cI < rows[rI].length; cI++) if(rows[rI][cI] == null) rows[rI][cI] = '';
      }
      sheets.push({ name: nm, rows: rows });
    }
    return sheets;
  }

  // Brand names differ between the DSR targets sheet and the ERP sales detail
  // ("Philips Sonicare" vs "Philips Export BV", "BHF" vs "Beverly Hills"...).
  var BRAND_ALIASES = {
    philipssonicare: 'philips', philipsexportbv: 'philips', philips: 'philips',
    bhf: 'beverly hills', beverlyhillsformula: 'beverly hills', beverlyhills: 'beverly hills',
    shenzen: 'shenzhen', shenzhen: 'shenzhen',
    everbrands: 'eversmile', eversmile: 'eversmile',
    combobundlekit: 'bundles', ultramed: 'bundles',
    tepemarketing: 'tepe', tepe: 'tepe',
    thebreathco: 'the breath co', waterpik: 'waterpik', univet: 'univet',
    hismile: 'hismile', flash: 'flash', undo: 'undo', silonn: 'silonn',
    intensiv: 'intensiv', blbiotech: 'b&l biotech',
  };
  // Products the catalog is missing: every item of `builtIn` (e.g. the
  // Intensiv list) not in the catalog by name or code, plus every product sold
  // in the ERP files under a brand the catalog has nothing of (services,
  // delivery, packaging, marketing items and kits excluded). Each comes with
  // the usual invoiced unit price (gross ÷ qty, most frequent), how many were
  // sold and the last invoice date. A list item that carries no price (the
  // code ships none since v121 — it is public) takes the same usual invoiced
  // price from the rows, or none when the files never sold it. Nothing is
  // added here — the supervisor ticks what to add. Pure.
  var NON_PRODUCT_RE = /maintenance|delivery|packaging|service|marketing|inspection fee|freight|shipping/i;
  function usualUnitPrice(prices){                  // {unit price: lines} → the most frequent, the higher on a tie
    var best = null;
    Object.keys(prices || {}).forEach(function(u){ if(best == null || prices[u] > prices[best] || (prices[u] === prices[best] && +u > +best)) best = u; });
    return best == null ? null : +best;
  }
  function catalogGaps(products, rows, builtIn){
    var key = function(n){ return String(n || '').toLowerCase().replace(/\s+/g, ' ').trim(); };
    var unit = function(r){ return r.qty > 0 && r.gross > 0 ? Math.round(r.gross / r.qty * 1000) / 1000 : null; };
    var names = {}, ids = {}, brands = {};
    (products || []).forEach(function(p){ if(!p) return; names[key(p.name)] = 1; if(p.id != null) ids[key(p.id)] = 1; brands[normBrand(p.brand)] = 1; });
    var out = [], taken = {};
    (builtIn || []).forEach(function(p){
      if(names[key(p.name)] || (p.id != null && ids[key(p.id)])) return;
      taken[key(p.name)] = 1;
      var c = {}; for(var k in p) c[k] = p[k];
      out.push({ product: c, source: 'list', sold: 0, last: null });
    });
    var agg = {}, listIdx = {}, listPrices = Object.create(null);
    out.forEach(function(x, i){ listIdx[key(x.product.name)] = i; });
    (rows || []).forEach(function(r){
      var b = normBrand(r.brand), k = key(r.product), u = unit(r);
      if(listIdx[k] != null && r.type !== 'return'){
        var li = out[listIdx[k]]; li.sold += Number(r.qty) || 0; if(!li.last || r.date > li.last) li.last = r.date;
        if(u != null){ var lp = listPrices[k] || (listPrices[k] = Object.create(null)); lp[u] = (lp[u] || 0) + 1; }
      }
      if(!k || NON_PRODUCT_RE.test(r.brand || '') || NON_PRODUCT_RE.test(r.product || '') || b === 'bundles' || brands[b] || names[k] || taken[k]) return;
      var a = agg[k] || (agg[k] = { name: String(r.product).replace(/\s+/g, ' ').trim(), brand: String(r.brand || 'Other').trim(), prices: {}, sold: 0, last: '' });
      if(u != null) a.prices[u] = (a.prices[u] || 0) + 1;
      if(r.type !== 'return'){ a.sold += Number(r.qty) || 0; if(r.date > a.last) a.last = r.date; }
    });
    out.forEach(function(x){ if(x.product.price == null) x.product.price = usualUnitPrice(listPrices[key(x.product.name)]); });
    Object.keys(agg).forEach(function(k){
      var a = agg[k];
      out.push({ product: { id: 'erp-' + slugify(a.name), name: a.name, brand: a.brand, cat: a.brand, price: usualUnitPrice(a.prices), stock: true },
        source: 'erp', sold: a.sold, last: a.last || null });
    });
    return out.sort(function(x, y){ return x.product.brand.localeCompare(y.product.brand) || (x.source === y.source ? 0 : x.source === 'list' ? -1 : 1) || x.product.name.localeCompare(y.product.name); });
  }
  // ==== DUPLICATE SKUs / BARCODES (review only) ====
  // The owner's request (v121): products that share an item code (the
  // catalog's `id`: the store / ERP SKU) or a barcode are listed for a person
  // to review — nothing is merged or deleted, here or on screen. Codes compare
  // trimmed and case-blind; barcodes as GTINs (digits only, leading zeros
  // dropped: a 12-digit UPC and the same code written as a 13-digit EAN are one
  // barcode), and fewer than 6 digits is no barcode. Biggest groups first, then
  // by value. Pure: the list is never changed.
  function productDuplicates(products){
    var norms = {
      sku: function(v){ return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toUpperCase(); },
      barcode: function(v){ var d = String(v == null ? '' : v).replace(/\D/g, '').replace(/^0+/, ''); return d.length >= 6 ? d : ''; }
    };
    var out = { sku: [], barcode: [], products: 0 }, inGroup = {};
    ['sku', 'barcode'].forEach(function(kind){
      var by = {}, order = [];
      (products || []).forEach(function(p, i){
        if(!p || typeof p !== 'object') return;
        var raw = kind === 'sku' ? p.id : p.barcode, k = norms[kind](raw);
        if(!k) return;
        if(!Object.prototype.hasOwnProperty.call(by, k)){ by[k] = []; order.push(k); }
        by[k].push({ index: i, key: String(p._key != null ? p._key : (p.id == null ? '' : p.id)), id: p.id == null ? '' : String(p.id),
          name: String(p.name || ''), brand: String(p.brand || ''), barcode: p.barcode == null ? '' : String(p.barcode), price: typeof p.price === 'number' ? p.price : null });
      });
      order.forEach(function(k){ if(by[k].length > 1){ out[kind].push({ kind: kind, value: k, items: by[k] }); by[k].forEach(function(x){ inGroup[x.index] = 1; }); } });
      out[kind].sort(function(a, b){ return b.items.length - a.items.length || (a.value < b.value ? -1 : a.value > b.value ? 1 : 0); });
    });
    out.products = Object.keys(inGroup).length;
    return out;
  }
  // The review report: one tab-separated line per product in a group, to paste
  // into a sheet; a cell that would run as a formula is pasted as text.
  function productDuplicatesReport(d){
    var cell = function(v){
      var s = String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').trim();
      return /^[=@]/.test(s) || (/^[+-]/.test(s) && !/^[+-]\d+(\.\d+)?$/.test(s)) ? "'" + s : s;
    };
    var lines = [['Shared', 'Value', 'Product', 'Brand', 'Item code', 'Barcode', 'Price (KD)'].join('\t')];
    [['sku', 'Item code'], ['barcode', 'Barcode']].forEach(function(k){
      ((d && d[k[0]]) || []).forEach(function(g){ (g.items || []).forEach(function(x){
        lines.push([k[1], g.value, x.name, x.brand, x.id, x.barcode, typeof x.price === 'number' ? x.price.toFixed(3) : ''].map(cell).join('\t'));
      }); });
    });
    return lines.join('\n');
  }
  // ==== ADDING A PRODUCT THAT JOINS THE SYSTEM (v130, the owner's request of 25 Nov) ====
  // The sales files name products and brands as text, with no item code: an invoice line finds its catalog product by
  // its words (matchCatalogProduct — name and brand), its selling guide by the product's category, the order lines and
  // the duplicate check by the item code and the barcode. A product typed by hand joins all of these only when it is
  // written as the rest of the system writes it, so the sheet suggests and checks; nothing is merged or renamed without
  // being shown first.
  function productNameKey(s){ return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, ' ').trim(); }
  function productGtin(v){ var d = String(v == null ? '' : v).replace(/\D/g, '').replace(/^0+/, ''); return d.length >= 6 ? d : ''; }
  // every product the sales files name, once (name as invoiced, its brand, the usual invoiced unit price, how many were
  // sold and when last) — services, delivery, packaging and marketing lines left out, as the catalog gaps do
  function erpProductFacts(rows){
    var by = Object.create(null);
    (rows || []).forEach(function(r){
      if(!r) return;
      var k = productNameKey(r.product);
      if(!k || NON_PRODUCT_RE.test(r.brand || '') || NON_PRODUCT_RE.test(r.product || '')) return;
      var a = by[k] || (by[k] = { name: String(r.product).replace(/\s+/g, ' ').trim(), brand: String(r.brand || '').trim(), prices: Object.create(null), sold: 0, last: '' });
      if(r.type === 'return') return;
      var u = r.qty > 0 && r.gross > 0 ? Math.round(r.gross / r.qty * 1000) / 1000 : null;
      if(u != null) a.prices[u] = (a.prices[u] || 0) + 1;
      a.sold += Number(r.qty) || 0;
      if(r.date && r.date > a.last) a.last = r.date;
    });
    var out = Object.create(null);
    Object.keys(by).forEach(function(k){ var a = by[k]; out[k] = { name: a.name, brand: a.brand, price: usualUnitPrice(a.prices), sold: a.sold, last: a.last || null }; });
    return out;
  }
  // The brands and categories the system already knows, each once: the catalog's own spelling first (a brand compared
  // by normBrand, a category without capitals), then the sales files' brands and the selling guides' categories.
  // `except`: the product being edited (its own spelling is not "the catalog's" — an edit may correct it).
  function productVocab(products, facts, guides, except){
    var out = { brands: [], cats: [], brandOf: Object.create(null), fileBrandOf: Object.create(null), catOf: Object.create(null), guideOf: Object.create(null) };
    (products || []).forEach(function(p){
      if(!p || typeof p !== 'object' || p === except) return;
      var b = String(p.brand == null ? '' : p.brand).trim(), bk = b ? normBrand(b) : '';
      if(bk && !out.brandOf[bk]){ out.brandOf[bk] = b; out.brands.push(b); }
      var c = String(p.cat == null ? '' : p.cat).trim(), ck = c.toLowerCase();
      if(ck && !out.catOf[ck]){ out.catOf[ck] = c; out.cats.push(c); }
    });
    Object.keys(guides || {}).forEach(function(c){
      var ck = String(c).trim().toLowerCase();
      if(!ck) return;
      out.guideOf[ck] = 1;
      if(!out.catOf[ck]){ out.catOf[ck] = String(c).trim(); out.cats.push(String(c).trim()); }
    });
    Object.keys(facts || {}).forEach(function(k){
      var b = facts[k].brand, bk = b ? normBrand(b) : '';
      if(bk && !out.fileBrandOf[bk]) out.fileBrandOf[bk] = b;
      if(bk && !out.brandOf[bk] && out.brands.indexOf(b) < 0 && !out.brands.some(function(x){ return normBrand(x) === bk; })) out.brands.push(b);
    });
    out.brands.sort(function(a, b){ return a.localeCompare(b, 'en', { sensitivity: 'base' }); });
    out.cats.sort(function(a, b){ return a.localeCompare(b, 'en', { sensitivity: 'base' }); });
    return out;
  }
  // Products whose names say the same product another way: the same letters and digits (spaces, capitals and
  // punctuation do not count), one letter wrong, missing, extra or two swapped (8+ characters), or the same once the
  // brand's own name is left out — always with the same numbers ("0.45 mm" and "0.5 mm" are two sizes).
  function productLookalikes(name, products, brand, except){
    var fold = function(s){ return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, ''); };
    var digits = function(s){ return String(s == null ? '' : s).replace(/\D+/g, ' ').trim(); };
    var bare = function(n, b){ var bk = fold(b); var f = fold(n); return bk && bk.length >= 3 && f.indexOf(bk) >= 0 ? f.split(bk).join('') : f; };
    var k = fold(name), d = digits(name);
    if(k.length < 4) return [];
    var exact = productNameKey(name);
    var out = [];
    (products || []).forEach(function(p){
      if(!p || typeof p !== 'object' || p === except) return;
      if(productNameKey(p.name) === exact) return;   // the very name: refused, not asked
      if(digits(p.name) !== d) return;
      var pk = fold(p.name);
      var same = pk === k || (k.length >= 8 && pk.length >= 8 && dupOneTypo(pk, k));
      if(!same){ var x = bare(name, brand || p.brand), y = bare(p.name, p.brand || brand); same = x.length >= 4 && x === y; }
      if(same) out.push(p);
    });
    return out;
  }
  // What a new (or edited) product would join, what stops it and what is asked first.
  // draft {name, brand, cat, code, barcode, price}; ctx {products, facts, guides, except}
  // → { errors: [{field, kind, product?}], asks: [{kind, products?}], name, brand, brandIs: 'catalog'|'files'|'new'|'',
  //     renamedFrom, cat, catIs: 'catalog'|'guide'|'new'|'', guide: bool, code, barcode, price, sales }
  function productAddCheck(draft, ctx){
    var d = draft || {}, c = ctx || {}, products = c.products || [], except = c.except || null;
    var vocab = productVocab(products, c.facts, c.guides, except);
    var out = { errors: [], asks: [], name: String(d.name == null ? '' : d.name).replace(/\s+/g, ' ').trim(), brand: '', brandIs: '', renamedFrom: '', cat: '', catIs: '', guide: false,
      code: String(d.code == null ? '' : d.code).trim(), barcode: '', price: null, sales: null };
    var key = productNameKey(out.name);
    if(!key) out.errors.push({ field: 'name', kind: 'name-missing' });
    out.sales = key && c.facts && c.facts[key] ? c.facts[key] : null;
    products.forEach(function(p){
      if(p && typeof p === 'object' && p !== except && key && productNameKey(p.name) === key) out.errors.push({ field: 'name', kind: 'name-taken', product: String(p.name) });
    });
    // the brand: the catalog's spelling of the same brand; else as the sales files or the person wrote it
    var b = String(d.brand == null ? '' : d.brand).trim() || (out.sales && out.sales.brand) || '';
    var bk = b ? normBrand(b) : '';
    if(bk && vocab.brandOf[bk]){ out.brand = vocab.brandOf[bk]; out.brandIs = 'catalog'; if(out.brand !== b) out.renamedFrom = b; }
    else if(bk && vocab.fileBrandOf[bk]){ out.brand = b; out.brandIs = 'files'; }
    else if(b){ out.brand = b; out.brandIs = 'new'; }
    else out.brand = 'Other';
    // the category: the catalog's (or a selling guide's) spelling
    var cat = String(d.cat == null ? '' : d.cat).trim(), ck = cat.toLowerCase();
    if(ck && vocab.catOf[ck]){ out.cat = vocab.catOf[ck]; out.catIs = 'catalog'; }
    else if(cat){ out.cat = cat; out.catIs = 'new'; }
    out.guide = !!(ck && vocab.guideOf[ck]);
    if(!cat) out.asks.push({ kind: 'no-category' });
    // the item code: unique in the catalog (two products under one code misprice orders)
    if(out.code){
      var cu = out.code.toUpperCase();
      products.forEach(function(p){ if(p && typeof p === 'object' && p !== except && p.id != null && String(p.id).trim().toUpperCase() === cu) out.errors.push({ field: 'code', kind: 'code-taken', product: String(p.name || '') }); });
    }
    // the barcode: a GTIN, unique in the catalog
    var rawBc = String(d.barcode == null ? '' : d.barcode).trim();
    if(rawBc){
      out.barcode = productGtin(rawBc);
      if(!out.barcode || /[^\d\s-]/.test(rawBc)) out.errors.push({ field: 'barcode', kind: 'barcode-bad' });
      else products.forEach(function(p){ if(p && typeof p === 'object' && p !== except && productGtin(p.barcode) === out.barcode) out.errors.push({ field: 'barcode', kind: 'barcode-taken', product: String(p.name || '') }); });
    }
    // the price: a number of KD, 0 or more, to the fils
    var pr = d.price;
    if(pr !== '' && pr != null){
      var n = typeof pr === 'number' ? pr : Number(String(pr).replace(/,/g, '').trim());
      if(!isFinite(n) || n < 0) out.errors.push({ field: 'price', kind: 'price-bad' });
      else out.price = Math.round(n * 1000) / 1000;
    } else if(out.sales && out.sales.price != null) out.price = out.sales.price;
    // a name that says a product already in the catalog another way
    if(key && !out.errors.some(function(e){ return e.kind === 'name-taken'; })){
      var like = productLookalikes(out.name, products, out.brand, except);
      if(like.length) out.asks.push({ kind: 'lookalike', products: like.map(function(p){ return String(p.name || ''); }) });
    }
    return out;
  }
  // Each brand spelling worked out once (v126 speed: a pass over a year's lines asked again for every line); the same
  // answer — a pure function of the text.
  var _normBrands = new Map();
  function normBrand(s){
    var raw = String(s || ''), had = _normBrands.get(raw);
    if(had !== undefined) return had;
    var key = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
    var out = BRAND_ALIASES[key] || raw.toLowerCase().trim();
    if(_normBrands.size > 20000) _normBrands.clear();
    _normBrands.set(raw, out);
    return out;
  }

  // Parses the DSR targets workbook: blocks of rows per salesman (name in the
  // first column once, then one row per brand target, closed by a "<name>
  // Total" row carrying the overall target).
  function parseDsrTargets(sheets, reps, opts){
    var asOf = (opts && opts.asOf) || null;
    var out = { targets: {}, matched: [], unmatched: [], error: null };
    var found = {};
    (sheets || []).forEach(function(sheet){
      var rows = sheet.rows || [];
      var hIdx = -1, cName = -1, cBrand = -1, cTarget = -1, cAch = -1;
      for(var i = 0; i < Math.min(rows.length, 15); i++){
        var r = rows[i] || [], nc = -1, bc = -1, tc = -1, ac = -1;
        for(var j = 0; j < r.length; j++){
          var h = String(r[j] || '').toLowerCase().trim();
          if(nc < 0 && /salesman|sales\s*person|name|rep\b|employee/.test(h)) nc = j;
          if(bc < 0 && /^brand/.test(h)) bc = j;
          if(tc < 0 && /^target/.test(h)) tc = j;
          // Achieved column ("MTD Sales 26") — never the "Achieved vs. Target" ratio.
          if(ac < 0 && (/mtd/.test(h) || (/achiev|actual/.test(h) && !/vs|%|ratio/.test(h)))) ac = j;
        }
        if(nc >= 0 && tc >= 0){ hIdx = i; cName = nc; cBrand = bc; cTarget = tc; cAch = ac; break; }
      }
      if(hIdx < 0) return;
      var current = null;
      for(var r2 = hIdx + 1; r2 < rows.length; r2++){
        var row = rows[r2] || [];
        var name = String(row[cName] || '').trim();
        var brand = cBrand >= 0 ? String(row[cBrand] || '').trim() : '';
        var target = erpNum(row[cTarget]);
        var ach = cAch >= 0 ? erpNum(row[cAch]) : 0;
        if(name && /total\s*$/i.test(name)){
          var base = name.replace(/\s*total\s*$/i, '').trim();
          if(found[base]){
            if(target > 0) found[base].total = target;
            if(ach !== 0) found[base].achievedTotal = ach;
          }
          current = null;
          continue;
        }
        if(name){ current = name; found[current] = found[current] || { total: 0, achievedTotal: null, brands: {}, achievedBrands: {} }; }
        if(current && brand){
          if(target > 0) found[current].brands[brand] = Math.round(target * 1000) / 1000;
          if(ach !== 0) found[current].achievedBrands[brand] = Math.round(ach * 1000) / 1000;
        }
      }
    });
    var names = Object.keys(found);
    if(!names.length){ out.error = 'NO_TARGETS'; return out; }
    var map = guessRepMap(names, reps);
    names.forEach(function(nm){
      var f = found[nm];
      var total = f.total || Object.keys(f.brands).reduce(function(s, b){ return s + f.brands[b]; }, 0);
      total = Math.round(total * 1000) / 1000;
      if(!map[nm]){ if(total > 0) out.unmatched.push(nm); return; }
      if(!(total > 0)) return;
      var achieved = f.achievedTotal != null ? f.achievedTotal
        : Object.keys(f.achievedBrands).reduce(function(s, b){ return s + f.achievedBrands[b]; }, 0);
      achieved = Math.round(achieved * 1000) / 1000;
      var entry = { revenue: total, brands: f.brands };
      entry.achieved = achieved;
      entry.achievedBrands = f.achievedBrands;
      if(asOf) entry.achievedAsOf = asOf;
      out.targets[map[nm]] = entry;
      out.matched.push({ name: nm, rep: map[nm], revenue: total, achieved: achieved,
        brandCount: Object.keys(f.brands).length });
    });
    if(!out.matched.length){ out.error = 'NO_MATCH'; return out; }
    return out;
  }

  // Parses a targets file: a CSV with name + target columns, or plain
  // "Renova 12000" lines. Names are fuzzy-matched to app reps.
  // Returns {targets: {rep:{revenue[,visits]}}, matched:[], unmatched:[], error}
  function parseTargetsFile(text, reps){
    var out = { targets: {}, matched: [], unmatched: [], error: null };
    var candidates = [];
    var all = parseCsvText(String(text || ''));
    var headerAt = -1, nameCol = -1, targetCol = -1, visitsCol = -1;
    for(var i = 0; i < Math.min(all.length, 25); i++){
      var row = all[i], nc = -1, tc = -1, vc = -1;
      for(var j = 0; j < row.length; j++){
        var h = String(row[j] || '').toLowerCase();
        if(nc < 0 && /name|salesman|sales\s*person|rep\b|employee/.test(h)) nc = j;
        if(tc < 0 && /target|goal|quota|budget|required/.test(h) && !/visit/.test(h)) tc = j;
        if(vc < 0 && /visit/.test(h) && /target|goal|quota|required|count|no\b|#/.test(h)) vc = j;
      }
      if(nc >= 0 && tc >= 0){ headerAt = i; nameCol = nc; targetCol = tc; visitsCol = vc; break; }
    }
    if(headerAt >= 0){
      for(var r = headerAt + 1; r < all.length; r++){
        var name = String(all[r][nameCol] || '').trim();
        var rev = erpNum(all[r][targetCol]);
        if(!name || !(rev > 0)) continue;
        candidates.push({ name: name, revenue: rev, visits: visitsCol >= 0 ? erpNum(all[r][visitsCol]) : 0 });
      }
    } else {
      // Plain lines: "Renova 12000" / "Renova: 12,000.500"
      var lines = String(text || '').split(/\r?\n/);
      for(var L = 0; L < lines.length; L++){
        var m = lines[L].trim().match(/^([A-Za-z؀-ۿ][A-Za-z؀-ۿ .\-]*?)[\s:,\t]+([\d,]+(?:\.\d+)?)\s*$/);
        if(m && erpNum(m[2]) > 0) candidates.push({ name: m[1].trim(), revenue: erpNum(m[2]), visits: 0 });
      }
      // A wall of matching lines is almost certainly not a targets file.
      if(candidates.length > 12){ out.error = 'AMBIGUOUS'; return out; }
    }
    if(!candidates.length){ out.error = 'NO_TARGETS'; return out; }
    var map = guessRepMap(candidates.map(function(c){ return c.name; }), reps);
    candidates.forEach(function(c){
      var rep = map[c.name];
      if(rep){
        out.targets[rep] = { revenue: c.revenue };
        if(c.visits > 0) out.targets[rep].visits = c.visits;
        out.matched.push({ name: c.name, rep: rep, revenue: c.revenue, visits: c.visits || 0 });
      } else out.unmatched.push(c.name);
    });
    if(!out.matched.length) out.error = 'NO_MATCH';
    return out;
  }

  // Week-by-week net per app rep from one imported file (weeks run Sun–Sat,
  // matching the app's planner). Rows with no rep mapping are skipped.
  function erpWeeklyTrend(rows, repMap){
    var weeks = {};
    (rows || []).forEach(function(r){
      var rep = (repMap || {})[r.salesman];
      if(!rep || !r.date) return;
      var span = getWeekDates(r.date);
      var w = weeks[span[0]] || (weeks[span[0]] = { from: span[0], to: span[6], byRep: {}, total: 0 });
      w.byRep[rep] = (w.byRep[rep] || 0) + r.net;
      w.total += r.net;
    });
    return Object.keys(weeks).sort().map(function(k){
      var w = weeks[k];
      Object.keys(w.byRep).forEach(function(rep){ w.byRep[rep] = Math.round(w.byRep[rep] * 1000) / 1000; });
      w.total = Math.round(w.total * 1000) / 1000;
      return w;
    });
  }

  // Straight-line month-end projection from the pace so far.
  function forecastMonthEnd(achieved, asOfDay, daysInMonth){
    if(!(asOfDay > 0) || !(daysInMonth > 0)) return 0;
    return Math.round((achieved / asOfDay) * daysInMonth * 1000) / 1000;
  }
  // Groups returned value by brand and by customer, largest first.
  // The returned value carried by one ERP row. Two shapes exist in the wild:
  // a "Sales Return" column on invoice lines (sret), and dedicated SRT return
  // documents. Count each row once, and always NET of the return's own
  // discount ("Discount. Sales Ret") — the gross return column is bigger than
  // the discounted order it reverses, so gross would overstate every return.
  // On SRT documents the Net Sales column is already net-of-discount (and
  // negative), so it is the primary source there.
  function returnValue(r){
    var dd = Math.max(0, r.dsret || 0); // a negative discount cell must never inflate a return
    if(r.type === 'return'){
      var v = Math.abs(r.net || 0);
      if(v > 0) return v;
      return Math.max(0, (r.sret || 0) - dd);
    }
    if(r.sret > 0) return Math.max(0, r.sret - dd);
    return 0;
  }
  function returnsAnalysis(rows, opts){
    // An EXCHANGE (تبديل) is stock swapped, not money lost — the supervisor
    // marks those lines and they leave the returns figures completely,
    // reported as their own bucket instead.
    var isEx = (opts && opts.isExchange) || function(){ return false; };
    var all = (rows || []).filter(function(r){ return returnValue(r) > 0; });
    var ret = all.filter(function(r){ return !isEx(r); });
    var exch = all.filter(function(r){ return isEx(r); });
    // With clinics provided, branch customers roll up to ONE family line so a
    // multi-branch clinic never looks like it returned twice.
    var unify = null;
    if(opts && opts.clinics){
      var fmap = clinicFamilies(opts.clinics), match = erpMatcher(opts.clinics, opts.erpMap);
      unify = function(cust){
        var m = match(String(cust || '').trim());
        if(m.method === 'map') return null; // an explicit override stays its own line
        var famKey = m.clinicId ? (m.family || fmap.byClinic[m.clinicId]) : null;
        if(famKey && fmap.fams[famKey]){
          var fam = fmap.fams[famKey];
          return { key: '@fam:' + famKey, label: fam.label + ' (' + fam.count + ')' };
        }
        return null;
      };
    }
    var agg = function(key){
      var d = {}, labels = {};
      ret.forEach(function(r){
        var k = r[key] || '—';
        if(key === 'customer' && unify){
          var u = unify(r[key]);
          if(u){ k = u.key; labels[k] = u.label; }
        }
        d[k] = (d[k] || 0) + returnValue(r);
      });
      return Object.keys(d).map(function(k){ return { name: labels[k] || k, amount: Math.round(d[k] * 1000) / 1000 }; })
        .sort(function(a, b){ return b.amount - a.amount; });
    };
    var docs = {};
    ret.forEach(function(r){ if(r.doc) docs[r.doc] = 1; });
    // Per-line detail so a supervisor can see WHICH clinic returned WHAT,
    // not just the top-5 aggregates.
    var detail = ret.map(function(r){
      return { date: r.date, doc: r.doc, customer: r.customer || '—', brand: r.brand || '—',
        product: r.product || '', qty: r.qty || 0, amount: Math.round(returnValue(r) * 1000) / 1000 };
    }).sort(function(a, b){ return b.amount - a.amount; });
    var exDocs = {};
    exch.forEach(function(r){ if(r.doc) exDocs[r.doc] = 1; });
    return {
      total: Math.round(ret.reduce(function(s, r){ return s + returnValue(r); }, 0) * 1000) / 1000,
      count: ret.length, docCount: Object.keys(docs).length,
      byBrand: agg('brand'), byCustomer: agg('customer'), detail: detail,
      exchange: {
        total: Math.round(exch.reduce(function(s, r){ return s + returnValue(r); }, 0) * 1000) / 1000,
        count: exch.length, docCount: Object.keys(exDocs).length,
        detail: exch.map(function(r){
          return { date: r.date, doc: r.doc, customer: r.customer || '—', brand: r.brand || '—',
            product: r.product || '', qty: r.qty || 0, amount: Math.round(returnValue(r) * 1000) / 1000 };
        }).sort(function(a, b){ return b.amount - a.amount; }),
      },
    };
  }


  // ==== CLINIC LIST IMPORT (Excel / CSV) ====
  // Reads a clinic sheet the supervisor exports from anywhere: header names
  // are detected in Arabic or English, and a bare list (name in the first
  // column, phone in the second) works with no header row at all.
  function detectClinicColumns(header){
    var idx = { name: -1, phone: -1, contact: -1, rep: -1, cls: -1, area: -1, account: -1 };
    var pats = {
      name: /clinic|customer|account\s*name|^name$|عياد|عميل|اسم/i,
      phone: /phone|mobile|tel|whats|هاتف|رقم|جوال|موبايل|واتس/i,
      contact: /contact|person|attention|مسؤول|اتصال|جهة/i,
      rep: /rep|sales\s*(man|person)|مندوب/i,
      cls: /^class|^cls|grade|category|فئة|تصنيف|درجة/i,
      area: /area|city|market|region|zone|منطق|محافظ|مدينة/i,
      account: /account\s*type|payment|نوع\s*الحساب|دفع/i,
    };
    var hits = 0;
    for(var i = 0; i < header.length; i++){
      var h = String(header[i] || '').trim();
      if(!h) continue;
      for(var k in pats){ if(idx[k] < 0 && pats[k].test(h)) { idx[k] = i; hits++; break; } }
    }
    // A real header names at least two known columns — a lone match is far
    // more likely to be an actual clinic name ("عيادة النور") in a bare list.
    return idx.name >= 0 && hits >= 2 ? idx : null;
  }
  function cleanPhone(v){
    var s = String(v == null ? '' : v).replace(/[^0-9+]/g, '');
    return s.length >= 7 ? s : String(v == null ? '' : v).trim();
  }
  function parseClinicRows(rows){
    var out = [], skipped = 0;
    if(!rows || !rows.length) return { clinics: [], skipped: 0, error: 'NO_ROWS' };
    var headerAt = -1, cols = null;
    for(var i = 0; i < Math.min(rows.length, 10); i++){
      var c = detectClinicColumns(rows[i] || []);
      if(c){ headerAt = i; cols = c; break; }
    }
    var CLS = ['A', 'B', 'C', 'D', 'F'];
    var push = function(name, phone, contact, rep, cls, area, account){
      name = String(name == null ? '' : name).trim();
      if(!name || /^(total|المجموع|الاجمالي|الإجمالي)$/i.test(name)){ skipped++; return; }
      cls = String(cls == null ? '' : cls).trim().toUpperCase();
      out.push({
        name: name,
        phone: cleanPhone(phone),
        contact: String(contact == null ? '' : contact).trim(),
        rep: String(rep == null ? '' : rep).trim(),
        cls: CLS.indexOf(cls) >= 0 ? cls : null,
        market: String(area == null ? '' : area).trim() || null,
        account: String(account == null ? '' : account).trim() || null,
      });
    };
    if(cols){
      for(var r = headerAt + 1; r < rows.length; r++){
        var line = rows[r] || [];
        push(line[cols.name], cols.phone >= 0 ? line[cols.phone] : '',
          cols.contact >= 0 ? line[cols.contact] : '', cols.rep >= 0 ? line[cols.rep] : '',
          cols.cls >= 0 ? line[cols.cls] : '', cols.area >= 0 ? line[cols.area] : '',
          cols.account >= 0 ? line[cols.account] : '');
      }
    } else {
      // Headerless list: first column is the clinic name; if a later cell is
      // phone-shaped it becomes the phone.
      var start = 0;
      // A lone label row like "Clinic Name" / "اسم العيادة" is not a clinic.
      var first = String((rows[0] || [])[0] || '').trim();
      if(/^(clinic\s*name|clinics?|customers?|name|اسم\s*العيادة|العيادات|الاسم|اسم)$/i.test(first)) start = 1;
      for(var r2 = start; r2 < rows.length; r2++){
        var ln = rows[r2] || [];
        var phone = '';
        for(var j = 1; j < ln.length; j++){
          var cand = String(ln[j] == null ? '' : ln[j]).replace(/[^0-9]/g, '');
          if(cand.length >= 7){ phone = cleanPhone(ln[j]); break; }
        }
        push(ln[0], phone, '', '', '', '', '');
      }
    }
    return { clinics: out, skipped: skipped, error: out.length ? null : 'NO_ROWS' };
  }

  // ==== MARKETING / FREE-OF-CHARGE TRACKING ====
  // Goods that left the warehouse without revenue: rows filed under a
  // "Marketing" brand or account, and invoice lines with quantity but zero
  // net (bonus / free-of-charge goods). Grouped so the supervisor can see
  // which clinic received what for free and what it was worth at gross.
  function isMarketingRow(r){
    return /marketing/i.test(String(r.brand || '')) || /marketing/i.test(String(r.customer || ''));
  }
  // One row's verdict, shared by the aggregate analysis and the per-clinic
  // ledgers in the app UI.
  function isFocRow(r){
    if(r.type === 'return' || r.sret > 0) return false; // return lines are not giveaways
    // A giveaway earns no revenue. A marketing-branded line that DID earn net
    // is a real sale, not a free item — so both branches require net <= 0.
    return (isMarketingRow(r) || (r.qty || 0) > 0) && !(r.net > 0);
  }
  // FOC lines split into two very different stories: a free line on an
  // invoice that ALSO carries paid lines is a bonus inside a deal (part of
  // the sale's economics); a free line on an all-free document or under a
  // marketing brand is a sample / marketing giveaway.
  function focLinesAnnotated(rows){
    var paidDocs = {};
    (rows || []).forEach(function(r){ if(r.type !== 'return' && r.net > 0 && r.doc) paidDocs[r.doc] = 1; });
    return (rows || []).filter(isFocRow).map(function(r){
      var kind = (!isMarketingRow(r) && r.doc && paidDocs[r.doc]) ? 'deal' : 'sample';
      return Object.assign({}, r, { kindDefault: kind });
    });
  }
  function focAnalysis(rows){
    var foc = (rows || []).filter(isFocRow);
    var round3 = function(n){ return Math.round(n * 1000) / 1000; };
    var byCust = Object.create(null), byProd = Object.create(null);
    foc.forEach(function(r){
      var ck = (r.customer || '').trim() || '—';
      var c = byCust[ck] || (byCust[ck] = { name: ck, qty: 0, gross: 0, lines: 0, items: Object.create(null) });
      c.qty += (r.qty || 0); c.gross += (r.gross || 0); c.lines++;
      var pk = (r.product || '').trim() || '—';
      c.items[pk] = (c.items[pk] || 0) + (r.qty || 0);
      var p = byProd[pk] || (byProd[pk] = { name: pk, qty: 0, gross: 0 });
      p.qty += (r.qty || 0); p.gross += (r.gross || 0);
    });
    var customers = Object.keys(byCust).map(function(k){
      var c = byCust[k];
      return { name: c.name, qty: c.qty, gross: round3(c.gross), lines: c.lines,
        items: Object.keys(c.items).map(function(pk){ return { product: pk, qty: c.items[pk] }; })
          .sort(function(a, b){ return b.qty - a.qty; }) };
    }).sort(function(a, b){ return b.gross - a.gross || b.qty - a.qty; });
    var products = Object.keys(byProd).map(function(k){
      return { name: byProd[k].name, qty: byProd[k].qty, gross: round3(byProd[k].gross) };
    }).sort(function(a, b){ return b.qty - a.qty; });
    return {
      count: foc.length,
      totalQty: foc.reduce(function(s, r){ return s + (r.qty || 0); }, 0),
      grossValue: round3(foc.reduce(function(s, r){ return s + (r.gross || 0); }, 0)),
      byCustomer: customers, byProduct: products,
    };
  }

  // ==== COVERAGE BOARD ====
  // One picture of a period: which clinics were visited (with a visit summary
  // each) and which still need a visit — with machine-readable reasons the UI
  // turns into advice. opts: {from, to, today, repFilter, visits, clinics, dayPlans}
  function clinicCoverage(opts){
    var wantRep = function(r){ return opts.repFilter === 'all' || r === opts.repFilter; };
    var pool = (opts.clinics || []).filter(function(c){ return c.cls !== 'Closed' && wantRep(c.rep); });
    var inWindow = filterVisitsByRange(opts.visits, opts.from, opts.to)
      .filter(function(v){ return wantRep(v.rep) || visitWith(v).some(wantRep); });
    // Coverage means a real FIELD visit — a phone call or a remote order does
    // NOT cover a clinic, consistent with the visit count everywhere else.
    var vis = fieldVisitsOf(inWindow);
    var today = opts.today;
    var byClinic = Object.create(null);
    vis.forEach(function(v){ (byClinic[v.clinicId] = byClinic[v.clinicId] || []).push(v); });
    // Calls in-window, kept only as a sub-metric of an already-covered clinic.
    var callsByClinic = Object.create(null);
    inWindow.forEach(function(v){ if(v.callOnly) callsByClinic[v.clinicId] = (callsByClinic[v.clinicId] || 0) + 1; });
    // never-visited / dormant / last-visit are judged from FIELD visits only,
    // so a clinic that was only phoned still reads as never actually visited.
    var lastEver = {};
    (opts.visits || []).forEach(function(v){
      if(!isFieldVisit(v)) return;
      if(v.date && (!lastEver[v.clinicId] || v.date > lastEver[v.clinicId])) lastEver[v.clinicId] = v.date;
    });

    var visited = pool.filter(function(c){ return byClinic[c.id]; }).map(function(c){
      var list = byClinic[c.id].slice().sort(function(a, b){ return b.date < a.date ? -1 : b.date > a.date ? 1 : 0; });
      return {
        id: c.id, name: c.name, rep: c.rep, cls: c.cls,
        visits: list.length,
        lastDate: list[0].date,
        calls: callsByClinic[c.id] || 0,
        orders: list.filter(function(v){ return v.orderTaken; }).length,
        revenue: Math.round(list.reduce(function(s, v){ return s + (v.orderTotal || 0); }, 0) * 1000) / 1000,
        contacts: list.reduce(function(s, v){ return s + contactCount(v); }, 0),
        nextFollowUp: c.nextFollowUp || null,
        detail: list.map(function(v){
          return Object.assign({ date: v.date, rep: v.rep, withRep: visitWith(v)[0] || null, callOnly: !!v.callOnly,
            orderTaken: !!v.orderTaken, orderTotal: v.orderTotal || 0,
            doctorIds: (v.doctorIds || []).slice(), notes: v.notes || '', noOrderReason: v.noOrderReason || '' }, visitRowExtras(v, c.name));
        }),
      };
    }).sort(function(a, b){ return b.revenue - a.revenue || b.visits - a.visits; });

    // Reasons a clinic still needs attention, most urgent first (lowest weight wins):
    // 0 overdue follow-up · 1 due today · 2 missed plan · 3 never visited ·
    // 4 dormant 30+ days · 5 follow-up due within a week · 6 simply not
    // covered this window
    var missed = missedPlans(opts.dayPlans, opts.visits, today, { daysBack: 14 })
      .filter(function(m){ return wantRep(m.rep); });
    var missedByClinic = Object.create(null);
    missed.forEach(function(m){ (missedByClinic[m.clinicId] = missedByClinic[m.clinicId] || []).push(m); });
    var soon = new Date(today + 'T00:00:00'); soon.setDate(soon.getDate() + 7);
    var soonStr = localDateStr(soon);

    // EVERY pool clinic lands in exactly one bucket: visited this window, or
    // needsVisit with at least one reason. A clinic with no urgent flag still
    // gets a 'not-covered' reason — silently dropping it made
    // visited + unvisited ≠ total and read as data corruption in the field.
    var dormDays = (opts.dormantDays || 30);
    var needsVisit = [];
    pool.forEach(function(c){
      if(byClinic[c.id]) return; // being handled this period
      var reasons = [];
      var fs = followStatus(c.nextFollowUp, today);
      if(fs === 'overdue') reasons.push({ key: 'overdue', weight: 0, date: c.nextFollowUp });
      if(fs === 'today') reasons.push({ key: 'due-today', weight: 1, date: c.nextFollowUp });
      if(missedByClinic[c.id]) reasons.push({ key: 'missed-plan', weight: 2, count: missedByClinic[c.id].length, date: missedByClinic[c.id][0].date });
      // Never-visited / dormant judged for every class from the full visit
      // log (dormantClinics limits itself to A/B, which silently exempted
      // C/D/F clinics from the unvisited list).
      var last = lastEver[c.id] || null;
      if(last === null) reasons.push({ key: 'never-visited', weight: 3 });
      else if(daysBetween(last, today) >= dormDays) reasons.push({ key: 'dormant', weight: 4, days: daysBetween(last, today) });
      if(fs === 'upcoming' && c.nextFollowUp <= soonStr) reasons.push({ key: 'due-soon', weight: 5, date: c.nextFollowUp });
      if(!reasons.length) reasons.push({ key: 'not-covered', weight: 6, lastVisit: last });
      reasons.sort(function(a, b){ return a.weight - b.weight; });
      needsVisit.push({ id: c.id, name: c.name, rep: c.rep, cls: c.cls,
        reasons: reasons, weight: reasons[0].weight,
        lastVisit: last, nextFollowUp: c.nextFollowUp || null });
    });
    needsVisit.sort(function(a, b){
      return a.weight - b.weight || String(a.cls || 'Z').localeCompare(String(b.cls || 'Z')) || a.name.localeCompare(b.name);
    });

    return {
      visited: visited,
      needsVisit: needsVisit,
      stats: {
        totalClinics: pool.length,
        visitedCount: visited.length,
        coveragePct: pool.length ? Math.round(visited.length / pool.length * 100) : 0,
        needsCount: needsVisit.length,
        orders: visited.reduce(function(s, c){ return s + c.orders; }, 0),
        revenue: Math.round(visited.reduce(function(s, c){ return s + c.revenue; }, 0) * 1000) / 1000,
        contacts: visited.reduce(function(s, c){ return s + c.contacts; }, 0),
      },
    };
  }


  // ---------------------------------------------------------------------
  // Product movement: every brand, its products ranked by REAL paid sales,
  // classified fast / mid / slow. Built from stored ERP rows
  // ({date, doc, type, product, qty, net, sret, dsret, brand, customer, ref}).
  //  - paid units   = invoice lines that earned money (net > 0)
  //  - FOC          = free invoice lines minus free lines that came back
  //  - returns      = split into "against an invoice" (ref known) and
  //                   "stock returns without invoice" (no ref) when the data
  //                   carries references at all — shown next to sales, never
  //                   allowed to hide a product's movement; exchange lines the
  //                   supervisor marked (opts.isExchange) are stock swaps
  //  - velocity     = per month, from the product's first paid sale (or the
  //                   start of the data) to the last date in the data, with a
  //                   floor (2 months; the data span when it is shorter) so a
  //                   weeks-old launch is not crowned on 2 invoices
  //  - classes      = fast: 4+ invoices/month, or 100+ units/month on 3+
  //                   invoices · slow: under 1 invoice/month or a single sale
  //                   · mid: the rest · none: never sold for money
  //  - old / new ERP codes of one product (IME / INT / OLD suffixes) merge
  // Marketing brands and internal marketing accounts, delivery, maintenance
  // and packaging lines are not products and are left out.
  var PM_NONPRODUCT = /marketing|delivery|maintenance|packaging/i;
  var PM_ISO = /^\d{4}-\d{2}-\d{2}$/;
  function pmNormName(n){
    return String(n || '').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').split(/\s+/)
      .filter(function(t){ return t && t !== 'ime' && t !== 'int' && t !== 'old'; }).join(' ');
  }
  function pmLoose(n){ return String(n || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function pmMonths(a, b){ // 'YYYY-MM-DD' strings → months (30.44 days)
    var ms = Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z');
    return Math.max(0, ms) / 86400000 / 30.44;
  }
  function pmDaysBetween(a, b){ return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }
  function productMovement(rows, opts){
    opts = opts || {};
    var minWin = opts.minWindow != null ? opts.minWindow : 2;
    var fastInv = opts.fastInvoices != null ? opts.fastInvoices : 4;
    var fastUnits = opts.fastUnits != null ? opts.fastUnits : 100;
    var slowInv = opts.slowInvoices != null ? opts.slowInvoices : 1;
    var isExchange = typeof opts.isExchange === 'function' ? opts.isExchange : function(){ return false; };
    var list = (rows || []).filter(function(r){
      return r && r.product && PM_ISO.test(String(r.date || '')) && !isNaN(Date.parse(r.date + 'T00:00:00Z'))
        && !PM_NONPRODUCT.test(String(r.brand || '')) && !/marketing/i.test(String(r.customer || ''));
    });
    var out = { from: null, to: null, months: 0, rows: list.length, hasRefs: false, provisional: false, brands: [], sold: 0, products: 0, counts: { fast: 0, mid: 0, slow: 0, none: 0 } };
    if(!list.length) return out;
    var d0 = null, d1 = null;
    list.forEach(function(r){
      if(!d0 || r.date < d0) d0 = r.date; if(!d1 || r.date > d1) d1 = r.date;
      if(r.type === 'return' && r.ref) out.hasRefs = true;
    });
    out.from = d0; out.to = d1; out.months = pmMonths(d0, d1);
    var span = Math.max(out.months, 1 / 30.44);
    out.provisional = span < 2;
    var floor = Math.min(minWin, Math.max(span, 1));
    var l3Start = new Date(Date.parse(d1 + 'T00:00:00Z') - 91 * 86400000).toISOString().slice(0, 10);
    var P = {}, rawNames = Object.create(null);
    list.forEach(function(r){
      var bkey = normBrand(r.brand), pkey = bkey + '||' + pmNormName(r.product);
      var d = P[pkey];
      if(!d) d = P[pkey] = { bkey: bkey, brandNames: {}, names: {}, hasPaid: false, paid: 0, paidKd: 0, foc: 0, focBack: 0, retInv: 0, retNoInv: 0, exchanged: 0, kd: 0, invs: {}, custs: {}, months: {}, byMonth: {}, first: null, last: null, l3: 0 };
      var q = +r.qty || 0, net = +r.net || 0, b = String(r.brand || '').trim(), n = String(r.product || '').trim();
      d.brandNames[b] = (d.brandNames[b] || 0) + 1;
      (rawNames[pkey] = rawNames[pkey] || Object.create(null))[n] = 1;
      d.kd += net;
      var retLine = r.type === 'return' || (r.sret > 0 && !(net > 0)); // legacy shape: a return valued in the Sales Return column of an invoice line
      if(retLine){
        var rv = returnValue(r);
        if(net === 0) d.kd -= rv;                       // valued only in the return column
        if(isExchange(r)){ d.exchanged += Math.abs(q); return; }
        if(net === 0 && rv === 0){ d.focBack += Math.abs(q); return; } // free goods coming back
        if(r.ref) d.retInv += Math.abs(q); else d.retNoInv += Math.abs(q);
        return;
      }
      if(!(net > 0)){ d.foc += Math.max(q, 0); return; }
      d.hasPaid = true; d.paid += q; d.paidKd += net; d.names[n] = (d.names[n] || 0) + q;
      if(r.doc) d.invs[r.doc] = 1;
      d.custs[String(r.customer || '').trim().toLowerCase()] = 1;
      var ym = r.date.slice(0, 7); d.months[ym] = 1; d.byMonth[ym] = (d.byMonth[ym] || 0) + q;
      if(r.date > l3Start) d.l3 += q;
      if(!d.first || r.date < d.first) d.first = r.date;
      if(!d.last || r.date > d.last) d.last = r.date;
    });
    var pick = function(o){ var best = null; Object.keys(o).forEach(function(x){ if(best === null || o[x] > o[best]) best = x; }); return best; };
    var brands = Object.create(null);
    Object.keys(P).forEach(function(k){
      var d = P[k];
      var names = Object.keys(rawNames[k] || {});
      d.name = Object.keys(d.names).length ? pick(d.names) : (names.slice().sort(function(a, b){ return a.length - b.length; })[0] || '');
      var seen = {}; seen[pmLoose(d.name)] = 1;
      d.otherNames = names.filter(function(n){ var key = pmLoose(n); if(seen[key]) return false; seen[key] = 1; return true; });
      d.brand = pick(d.brandNames);
      d.ret = d.retInv + d.retNoInv;
      d.netUnits = d.paid - d.ret;
      d.focNet = d.foc - d.focBack;
      var start = d.first ? (d.first > d0 ? d.first : d0) : d0;
      d.window = Math.max(floor, pmMonths(start, d1));
      d.invoices = Object.keys(d.invs).length; d.customers = Object.keys(d.custs).length; d.monthsActive = Object.keys(d.months).length;
      d.upm = d.paid / d.window; d.ipm = d.invoices / d.window; d.l3pm = d.l3 / 3;
      d.price = d.paid ? d.paidKd / d.paid : 0;
      var flags = [];
      if(!d.hasPaid){
        d.cls = 'none';
        if(d.foc > 0) flags.push({ k: 'focOnly', units: d.foc });
        if(d.ret > 0) flags.push({ k: 'returnsOnly', units: d.ret });
      } else {
        // the units path needs repeat business too: one bulk invoice is not a fast mover;
        // a product sold once in the whole data is slow whatever the span
        if(d.ipm >= fastInv || (d.upm >= fastUnits && d.invoices >= 3)) d.cls = 'fast';
        else if(d.invoices < 2 || d.ipm < slowInv) d.cls = 'slow';
        else d.cls = 'mid';
        if(d.ret >= 10 && d.ret >= 0.25 * d.paid) flags.push({ k: 'returns', pct: Math.round(d.ret / d.paid * 100), noInv: out.hasRefs && d.retNoInv >= 0.5 * d.ret });
        if(d.paid > 0 && d.netUnits <= 0) flags.push({ k: 'exceed' });
        var age = pmDaysBetween(d.first, d1);
        if(age <= 92 && pmDaysBetween(d0, d1) > 92) flags.push({ k: 'new', first: d.first });
        else if(d.paid >= 50 && pmDaysBetween(d0, d1) > 92){
          var top = pick(d.byMonth);
          if(d.byMonth[top] >= 0.6 * d.paid) flags.push({ k: 'fill', pct: Math.round(d.byMonth[top] / d.paid * 100), month: top });
        }
        var idle = pmDaysBetween(d.last, d1);
        if(idle >= 60) flags.push({ k: 'stale', days: idle });
        if(age > 92 && d.l3 > 0 && d.l3pm < 0.4 * d.upm) flags.push({ k: 'decline' });
        if(d.exchanged > 0) flags.push({ k: 'exchanged', units: d.exchanged });
      }
      if(d.otherNames.length) flags.push({ k: 'merged', names: d.otherNames });
      d.flags = flags;
      var B = brands[d.bkey] || (brands[d.bkey] = { key: d.bkey, names: Object.create(null), kd: 0, paid: 0, retInv: 0, retNoInv: 0, foc: 0, sold: 0, counts: { fast: 0, mid: 0, slow: 0, none: 0 }, products: [] });
      B.names[d.brand] = (B.names[d.brand] || 0) + 1;
      B.kd += d.kd; B.paid += d.paid; B.retInv += d.retInv; B.retNoInv += d.retNoInv; B.foc += d.focNet; B.counts[d.cls]++; if(d.hasPaid) B.sold++;
      B.products.push(d);
    });
    var byPaid = function(a, b){ return (a.hasPaid ? 0 : 1) - (b.hasPaid ? 0 : 1) || b.paid - a.paid || b.invoices - a.invoices || b.kd - a.kd || b.foc - a.foc; };
    out.brands = Object.keys(brands).map(function(k){
      var B = brands[k];
      B.brand = pick(B.names); delete B.names;
      B.products.sort(byPaid);
      var cum = 0;
      B.products.forEach(function(d, i){
        d.rank = i + 1;
        if(d.paid > 0 && B.paid > 0){ d.share = d.paid / B.paid; d.abc = cum < 0.80 * B.paid - 1e-9 ? 'A' : (cum < 0.95 * B.paid - 1e-9 ? 'B' : 'C'); cum += d.paid; }
        else { d.share = 0; d.abc = null; }
        delete d.brandNames; delete d.names; delete d.invs; delete d.custs; delete d.months; delete d.byMonth; delete d.bkey;
        out.counts[d.cls]++; out.products++; if(d.hasPaid) out.sold++;
      });
      B.netUnits = B.paid - B.retInv - B.retNoInv;
      return B;
    }).sort(function(a, b){ return b.kd - a.kd || b.paid - a.paid; });
    return out;
  }

  // ---- Full backup to this device (v120): every cloud document in one file ----
  // The daily backups (snap_*) sit in the same database as the data and keep
  // only part of it, so the supervisor can take EVERYTHING off the cloud in one
  // file (Export → "Full backup", 13-exports.js): every document of the cloud
  // collection "state" — the daily backups too — each value exactly as stored.
  // The phone reads the cloud part by part and writes the file as it goes, so
  // it never holds the whole account in memory. These helpers are the whole
  // logic of that file, shared as they are by scripts/backup/verify.js (the
  // integrity check, counts per key) and scripts/backup/restore.js (into a TEST
  // cloud only — never from the app).
  //
  // The file (format 2):
  //   { kind, format, app, project, takenAt, takenBy, note,
  //     data:      { key: { value: <the stored text>, updated: ms|null } }   every cloud document
  //     pending:   { key: { value: <this phone's copy>|null, from } }       this phone's changes the cloud did not
  //                                                                          have yet (the outbox) — NOT the cloud copy
  //     manifest:  { documents, bytes, parts: [{ key, set, updated, bytes, sha256, counts }],
  //                  pending: [{ key, from, bytes, sha256 }] },
  //     inventory: [ one line per data set ],
  //     integrity: { algorithm: 'sha256', of: 'backupCanonical', sha256 } }
  // bytes = the UTF-8 length of the stored text, sha256 = of those bytes,
  // counts = what that one document holds ({clinics: 17, doctors: 3},
  // {lines: 1200}, {visits: 312} …; null when it does not read as the data its
  // name says). integrity.sha256 covers the header and the whole manifest, so a
  // changed, missing or added part, a changed count or header is caught.
  var BACKUP_KIND = 'ultramed-full-backup', BACKUP_FORMAT = 2;
  var BACKUP_NOTE = 'Every document of the cloud collection "state" (the daily backups too), each value exactly as stored (data). ' +
    'pending = changes saved on this phone that had not reached the cloud when the backup was taken: NOT part of the cloud copy, never written by a restore. ' +
    'manifest = every part with its UTF-8 size, sha256 and record counts; integrity.sha256 = sha256 of the canonical manifest. ' +
    'Check: node scripts/backup/verify.js <file>. Restore (a test cloud only): node scripts/backup/restore.js <file> --into <name>.test-cloud.json';
  // UTF-8 exactly as the browser's TextEncoder and Node's Buffer write it: a
  // lone surrogate becomes U+FFFD (3 bytes).
  function utf8Len(s){
    s = String(s == null ? '' : s);
    var n = 0;
    for(var i = 0; i < s.length; i++){
      var c = s.charCodeAt(i);
      if(c < 0x80) n += 1;
      else if(c < 0x800) n += 2;
      else if(c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length && (s.charCodeAt(i + 1) & 0xFC00) === 0xDC00){ n += 4; i++; }
      else n += 3;
    }
    return n;
  }
  function utf8Bytes(s){
    s = String(s == null ? '' : s);
    var out = new Uint8Array(utf8Len(s)), j = 0;
    for(var i = 0; i < s.length; i++){
      var c = s.charCodeAt(i);
      if(c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length && (s.charCodeAt(i + 1) & 0xFC00) === 0xDC00){ c = 0x10000 + ((c - 0xD800) << 10) + (s.charCodeAt(i + 1) - 0xDC00); i++; }
      else if(c >= 0xD800 && c <= 0xDFFF) c = 0xFFFD;
      if(c < 0x80) out[j++] = c;
      else if(c < 0x800){ out[j++] = 0xC0 | (c >> 6); out[j++] = 0x80 | (c & 63); }
      else if(c < 0x10000){ out[j++] = 0xE0 | (c >> 12); out[j++] = 0x80 | ((c >> 6) & 63); out[j++] = 0x80 | (c & 63); }
      else { out[j++] = 0xF0 | (c >> 18); out[j++] = 0x80 | ((c >> 12) & 63); out[j++] = 0x80 | ((c >> 6) & 63); out[j++] = 0x80 | (c & 63); }
    }
    return out;
  }
  // SHA-256 (FIPS 180-4) of a string's UTF-8 bytes, or of a Uint8Array, as
  // hex — the phone's own fallback when crypto.subtle is missing (an old
  // WebView); unit-tested against Node's crypto.
  var SHA256_K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function sha256Hex(input){
    var m = typeof input === 'string' ? utf8Bytes(input) : (input instanceof Uint8Array ? input : utf8Bytes(String(input == null ? '' : input)));
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Int32Array(64), K = SHA256_K;
    var block = function(b, o){
      for(var t = 0; t < 16; t++) w[t] = (b[o + 4 * t] << 24) | (b[o + 4 * t + 1] << 16) | (b[o + 4 * t + 2] << 8) | b[o + 4 * t + 3];
      for(t = 16; t < 64; t++){
        var x = w[t - 15], y = w[t - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for(t = 0; t < 64; t++){
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[t] + w[t]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var t2 = (S0 + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + bb) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    };
    var len = m.length, full = len - (len % 64);
    for(var off = 0; off < full; off += 64) block(m, off);
    var tail = new Uint8Array((len % 64) < 56 ? 64 : 128);
    tail.set(m.subarray(full)); tail[len - full] = 0x80;
    var hi = Math.floor(len / 0x20000000), lo = (len % 0x20000000) * 8;   // the length in bits, 64-bit big-endian
    for(var i = 0; i < 4; i++){ tail[tail.length - 8 + i] = (hi >>> (24 - 8 * i)) & 255; tail[tail.length - 4 + i] = (lo >>> (24 - 8 * i)) & 255; }
    for(off = 0; off < tail.length; off += 64) block(tail, off);
    return H.map(function(v){ return ('0000000' + (v >>> 0).toString(16)).slice(-8); }).join('');
  }
  var _isArr = Array.isArray;
  var _isObj = function(v){ return !!v && typeof v === 'object' && !_isArr(v); };
  var _ownKeys = function(o){ return _isObj(o) ? Object.keys(o) : []; };
  var _len = function(v){ return v.filter(function(x){ return x != null; }).length; };
  var _arrDoc = function(unit){ return function(k, v){ if(!_isArr(v)) return null; var c = {}; c[unit] = _len(v); return { counts: c }; }; };
  var _objDoc = function(unit){ return function(k, v){ if(!_isObj(v)) return null; var c = {}; c[unit] = Object.keys(v).length; return { counts: c }; }; };
  // Stable text of a small value (object keys sorted): counts are compared by it.
  function _canon(v){
    if(_isArr(v)) return '[' + v.map(_canon).join(',') + ']';
    if(_isObj(v)) return '{' + Object.keys(v).sort().map(function(k){ return JSON.stringify(k) + ':' + _canon(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  // The data sets a person recognises, in the order the screen and the verify
  // script list them. keys / prefixes claim the documents (every key the app
  // stores is claimed — tests/core.test.js reads the app's code to check it; a
  // document no set claims is still in the file, listed by its name).
  // doc(key, value) reads ONE stored value (parsed JSON; the text itself for
  // `raw` sets) → { counts, …what the set needs to add its documents up }, or
  // null when it is not the data its name says. sum(documents, unreadable)
  // gives the set's line; without it the set adds up counts[unit].
  // daily: what the daily backup keeps of it ('yes', 'month' = this month's
  // visits only, 'list' = the list of sales files without their lines, 'no',
  // 'self' = the daily backups themselves).
  var TOMB_LIST_KEYS = ['visits', 'tasks', 'clinics', 'events', 'dayPlans', 'doctors']; // the delete log's lists (04-sync.js _tombstones)
  var BACKUP_SETS = [
    { id: 'visits', label: 'Visits', unit: 'visits', daily: 'month', keys: ['visits', 'visitsIndex'], prefixes: [VISITS_ARCH_PREFIX],
      doc: function(k, v){
        if(k === 'visitsIndex'){
          if(!_isObj(v)) return null;
          var ms = _isArr(v.months) ? v.months.filter(function(m){ return typeof m === 'string'; }) : _ownKeys(v.months);
          return { counts: { months: ms.length }, months: ms };
        }
        if(!_isArr(v)) return null;
        var ids = [], noId = 0;
        v.forEach(function(x){ if(x == null) return; if(x.id == null) noId++; else ids.push(String(x.id)); });
        return { counts: { visits: ids.length + noId }, ids: ids, noId: noId, month: k === 'visits' ? null : k.slice(VISITS_ARCH_PREFIX.length) };
      },
      sum: function(docs){
        // the live month + every archived month: a visit counted once even while
        // it sits in two documents for a moment (its date was just edited)
        var seen = Object.create(null), n = 0, months = [], listed = null;
        docs.forEach(function(d){
          var f = d.facts;
          if(d.key === 'visitsIndex'){ listed = f.months; return; }
          if(f.month) months.push(f.month);
          n += f.noId;
          f.ids.forEach(function(id){ if(!(id in seen)){ seen[id] = 1; n++; } });
        });
        var have = Object.create(null); months.forEach(function(m){ have[m] = 1; });
        return { records: n, extra: { archivedMonths: months.length, missingMonths: (listed || []).filter(function(m){ return !have[m]; }).sort() } };
      } },
    { id: 'clinics', label: 'Clinics and branches', unit: 'clinics', daily: 'yes', keys: ['clinics'],
      doc: function(k, v){
        if(!_isArr(v)) return null;
        var docs = 0;
        v.forEach(function(c){ if(c && _isArr(c.doctors)) docs += _len(c.doctors); });
        return { counts: { clinics: _len(v), doctors: docs } };
      } },
    { id: 'doctors', label: 'Doctors (kept inside the clinics)', unit: 'doctors', daily: 'yes', inside: 'clinics' },
    { id: 'tasks', label: 'Tasks', unit: 'tasks', daily: 'yes', keys: ['tasks'], doc: _arrDoc('tasks') },
    { id: 'events', label: 'Requests, escalations & stands', unit: 'entries', daily: 'no', keys: ['events'], doc: _arrDoc('entries') },
    { id: 'dayPlans', label: 'Day plans', unit: 'plans', daily: 'no', keys: ['dayPlans'],
      doc: function(k, d){   // {date: {person: plan}} — one plan per person per day
        if(!_isObj(d)) return null;
        return { counts: { plans: Object.keys(d).reduce(function(s, day){ return s + _ownKeys(d[day]).length; }, 0) } };
      } },
    { id: 'erpSales', label: 'Sales files (ERP)', unit: 'files', daily: 'list', keys: ['erpSales'], prefixes: ['erpRows:'],
      doc: function(k, v){
        if(k === 'erpSales'){
          if(!_isObj(v)) return null;
          var periods = (_isArr(v.periods) ? v.periods : []).filter(Boolean), inline = 0;
          periods.forEach(function(p){ if(_isArr(p.rows) && !p.rowsMissing) inline += p.rows.length; });   // legacy: lines kept in the index
          return { counts: { files: periods.length }, wanted: erpChunkKeys(v), inline: inline };
        }
        return _isArr(v) ? { counts: { lines: v.length } } : null;
      },
      sum: function(docs, bad){
        // the index lists the files, their lines live in chunk documents: the
        // lines counted are the ones actually present in the chunks the index
        // points to; a chunk it points to that is not there is reported, and
        // chunks of replaced files (kept a week) are counted apart
        var idx = null, chunks = Object.create(null), badSet = Object.create(null);
        (bad || []).forEach(function(k){ badSet[k] = 1; });
        docs.forEach(function(d){ if(d.key === 'erpSales') idx = d.facts; else chunks[d.key] = d.facts.counts.lines; });
        if(!idx) return { records: null, extra: { lines: null, missingChunks: 0, staleChunks: Object.keys(chunks).length } };
        var wanted = Object.create(null), lines = idx.inline, missing = 0, unknown = false;
        idx.wanted.forEach(function(k){ wanted[k] = 1; });
        Object.keys(wanted).forEach(function(k){ if(k in chunks) lines += chunks[k]; else if(badSet[k]) unknown = true; else missing++; });
        var stale = Object.keys(chunks).concat(Object.keys(badSet)).filter(function(k){ return k !== 'erpSales' && !wanted[k]; }).length;
        return { records: idx.counts.files, extra: { lines: unknown ? null : lines, missingChunks: missing, staleChunks: stale } };
      } },
    { id: 'erpMap', label: 'ERP account links', unit: 'accounts', daily: 'no', keys: ['erpMap'], doc: _objDoc('accounts') },
    { id: 'targets', label: 'Targets (DSR)', unit: 'people', daily: 'no', keys: ['targets'],
      doc: function(k, t){
        if(!_isObj(t)) return null;
        return { counts: { people: Object.keys(t).filter(function(x){ return x.charAt(0) !== '_'; }).length, pastMonths: _ownKeys(t._history).length } };
      },
      sum: function(docs){ var c = docs.length ? docs[0].facts.counts : null; return c ? { records: c.people, extra: { pastMonths: c.pastMonths } } : { records: null, extra: {} }; } },
    { id: 'staff', label: 'Team list', unit: 'people', daily: 'no', keys: ['staff'], doc: _arrDoc('people') },
    { id: 'products', label: 'Product catalog', unit: 'products', daily: 'yes', keys: ['products'], doc: _arrDoc('products') },
    { id: 'rxTypes', label: 'Prescription types', unit: 'types', daily: 'no', keys: ['rxTypes'],
      doc: function(k, r){ return _isObj(r) ? { counts: _isArr(r.types) ? { types: _len(r.types) } : {} } : null; } },
    { id: 'categoryGuides', label: 'Selling guides', unit: 'guides', daily: 'no', keys: ['categoryGuides'], doc: _objDoc('guides') },
    { id: 'erpNotes', label: 'Sales notes', unit: 'notes', daily: 'no', keys: ['erpNotes'], doc: _objDoc('notes') },
    { id: 'benchmarks', label: 'Discount limits and KPI settings', unit: null, daily: 'no', keys: ['benchmarks'],
      doc: function(k, v){ return _isObj(v) ? { counts: {} } : null; } },   // settings: nothing to count, no number invented
    { id: 'recycleBin', label: 'Recycle bin (kept 30 days)', unit: 'items', daily: 'no', keys: ['recycleBin'],
      doc: function(k, b){ return _isObj(b) ? { counts: { items: Object.keys(b).reduce(function(s, x){ return s + (_isArr(b[x]) ? _len(b[x]) : 0); }, 0) } } : null; } },
    // the deletes of each list only — never the log's own fields (revived, rev: v123), which are no deletes (round 3)
    { id: 'tombs', label: 'Delete log', unit: 'deletes', daily: 'no', keys: ['tombs'],
      doc: function(k, t){ return _isObj(t) ? { counts: { deletes: TOMB_LIST_KEYS.reduce(function(s, x){ return s + _ownKeys(t[x]).length; }, 0) } } : null; } },
    { id: 'photos', label: 'Photos', unit: 'photos', daily: 'no', raw: true, prefixes: ['photo:'], doc: function(){ return { counts: { photos: 1 } }; } },
    { id: 'chat', label: 'Team chat', unit: 'messages', daily: 'no', keys: ['chat'], doc: _arrDoc('messages') },
    { id: 'memories', label: 'Memories', unit: 'memories', daily: 'no', keys: ['memories'], doc: _arrDoc('memories') },
    { id: 'logs', label: 'Logs (repairs, e-mails, account links)', unit: 'entries', daily: 'no', keys: ['repairLog', 'mailLog', 'erpMapLog'],
      doc: function(k, v){
        if(k === 'mailLog') return _isObj(v) ? { counts: { entries: _isArr(v.history) ? _len(v.history) : 0 } } : null;
        return _isArr(v) ? { counts: { entries: _len(v) } } : null;
      } },
    { id: 'snapshots', label: 'Daily backups (inside the database)', unit: 'days', daily: 'self', prefixes: ['snap_'],
      doc: function(k, s){
        if(!_isObj(s)) return null;
        var c = {};
        ['clinics', 'visits', 'products', 'tasks'].forEach(function(x){ if(_isArr(s[x])) c[x] = _len(s[x]); });
        return { counts: c, day: k.slice(5) };
      },
      sum: function(docs){
        var days = docs.map(function(d){ return d.facts.day; }).sort();
        return { records: docs.length, extra: { newest: days.length ? days[days.length - 1] : null, oldest: days.length ? days[0] : null } };
      } },
  ];
  // The families of many documents, by key prefix: read range by range, page
  // by page, after the single documents (so the sales and visits indexes are
  // read before the documents they point to; a replaced sales file's chunks
  // stay a week, so the index read first still finds its own). page = how
  // many documents one read brings (each ≤ ~1 MB).
  var BACKUP_FAMILIES = [
    { prefix: VISITS_ARCH_PREFIX, label: 'Visits of past months', page: 6 },
    { prefix: 'erpRows:', label: 'Lines of the sales files', page: 10 },
    { prefix: 'photo:', label: 'Photos', page: 6 },
    { prefix: 'snap_', label: 'Daily backups', page: 2 },
  ];
  var BACKUP_ID_TOP = '';   // above every character the app puts in a key
  function _backupDef(key){
    key = String(key);
    for(var i = 0; i < BACKUP_SETS.length; i++){
      var d = BACKUP_SETS[i];
      if(d.keys && d.keys.indexOf(key) !== -1) return d;
      if(d.prefixes) for(var j = 0; j < d.prefixes.length; j++) if(key.indexOf(d.prefixes[j]) === 0) return d;
    }
    return null;
  }
  // 'visits', 'erpSales', … or 'other' for a document no set claims.
  function backupSetOf(key){ var d = _backupDef(key); return d ? d.id : 'other'; }
  // What to call one part on screen: its family ('Lines of the sales files'),
  // else its set ('Team list'), else null (an "other document").
  function backupPartLabel(key){
    key = String(key);
    for(var i = 0; i < BACKUP_FAMILIES.length; i++) if(key.indexOf(BACKUP_FAMILIES[i].prefix) === 0) return BACKUP_FAMILIES[i].label;
    var d = _backupDef(key);
    return d ? d.label : null;
  }
  // One stored document → { set, facts } (facts null: not the data its name says).
  function backupDocInfo(key, value){
    var def = _backupDef(key);
    if(!def) return { set: 'other', facts: { counts: {} } };   // kept exactly as stored, nothing to count
    if(def.raw) return { set: def.id, facts: def.doc(String(key), value) };
    var v = safeParse(value, undefined);
    var f = v === undefined ? null : def.doc(String(key), v);
    return { set: def.id, facts: f || null };
  }
  // entries: [{ key, set, bytes, updated, facts }] → one line per data set, in
  // BACKUP_SETS order, then every document no set claims by its name:
  // { id, label, unit, daily, records (null: nothing countable, or a document
  // that does not read — never a guess), extra, docs, bytes, updated (the
  // newest change), inside (the document it is kept in), unreadable: [keys] }.
  function backupInventory(entries){
    var bySet = Object.create(null), other = [];
    (entries || []).forEach(function(e){ if(e.set === 'other') other.push(e); else (bySet[e.set] = bySet[e.set] || []).push(e); });
    var sets = [];
    BACKUP_SETS.forEach(function(def){
      if(def.inside){
        var host = (bySet[def.inside] || [])[0];
        if(!host) return;
        var hc = host.facts && host.facts.counts;
        sets.push({ id: def.id, label: def.label, unit: def.unit, daily: def.daily, inside: def.inside, docs: 0, bytes: 0,
          updated: typeof host.updated === 'number' ? host.updated : null, records: hc && typeof hc[def.unit] === 'number' ? hc[def.unit] : null,
          extra: {}, unreadable: host.facts ? [] : [host.key] });
        return;
      }
      var docs = bySet[def.id];
      if(!docs || !docs.length) return;   // nothing of this set in the cloud
      var good = docs.filter(function(d){ return !!d.facts; });
      var bad = docs.filter(function(d){ return !d.facts; }).map(function(d){ return d.key; }).sort();
      var res;
      if(def.sum) res = def.sum(good, bad);
      else {
        var n = 0, ok = !!def.unit;
        good.forEach(function(d){ var c = d.facts.counts; if(c && typeof c[def.unit] === 'number') n += c[def.unit]; else ok = false; });
        res = { records: ok ? n : null, extra: {} };
      }
      var updated = null;
      docs.forEach(function(d){ if(typeof d.updated === 'number' && (updated == null || d.updated > updated)) updated = d.updated; });
      sets.push({ id: def.id, label: def.label, unit: def.unit, daily: def.daily, inside: null, docs: docs.length,
        bytes: docs.reduce(function(s, d){ return s + d.bytes; }, 0), updated: updated,
        records: bad.length || !res || res.records == null ? null : res.records, extra: (res && res.extra) || {}, unreadable: bad });
    });
    other.sort(function(a, b){ return a.key < b.key ? -1 : a.key > b.key ? 1 : 0; }).forEach(function(e){
      sets.push({ id: 'other', key: e.key, label: e.key, unit: null, daily: 'no', inside: null, docs: 1, bytes: e.bytes,
        updated: typeof e.updated === 'number' ? e.updated : null, records: null, extra: {}, unreadable: [] });
    });
    return { sets: sets, docs: (entries || []).length, bytes: (entries || []).reduce(function(s, e){ return s + e.bytes; }, 0) };
  }
  function _docEntry(o){ return o && typeof o === 'object' ? o : { value: o, updated: null }; }
  // docs: {key: {value, updated}} → the inventory (the daily backups included).
  function cloudInventory(docs){
    var entries = Object.keys(docs || {}).sort().map(function(k){
      var d = _docEntry(docs[k]), info = backupDocInfo(k, d.value);
      return { key: k, set: info.set, bytes: utf8Len(d.value), updated: typeof d.updated === 'number' ? d.updated : null, facts: info.facts };
    });
    return backupInventory(entries);
  }
  // The text everything hangs on: the header and the whole manifest. Its
  // sha256 is integrity.sha256 — the same text in the phone, the verify script
  // and the restore script, whatever the order of the file's own keys.
  function backupCanonical(f){
    f = f || {};
    var m = _isObj(f.manifest) ? f.manifest : {}, nn = function(x){ return x === undefined ? null : x; };
    return JSON.stringify([nn(f.kind), nn(f.format), nn(f.app), nn(f.project), nn(f.takenAt), nn(f.takenBy), nn(m.documents), nn(m.bytes),
      (_isArr(m.parts) ? m.parts : []).map(function(p){ p = p || {}; return [nn(p.key), nn(p.set), nn(p.updated), nn(p.bytes), nn(p.sha256), nn(p.counts)]; }),
      (_isArr(m.pending) ? m.pending : []).map(function(p){ p = p || {}; return [nn(p.key), nn(p.from), nn(p.bytes), nn(p.sha256)]; })]);
  }
  // Writes the file as text pieces, one document at a time, so the phone can
  // hand each piece to the file and let it go:
  //   head() → addDoc(...)… → pendingStart() → addPending(...)… → tail(sha256 of canonical())
  // The caller hashes (crypto.subtle on the phone, sha256Hex as its fallback,
  // Node's crypto in the scripts). A key already written is skipped ('').
  function backupBuilder(meta){
    meta = meta || {};
    var str = function(x){ return x == null ? null : String(x); };
    var head = { kind: BACKUP_KIND, format: BACKUP_FORMAT, app: str(meta.app), project: str(meta.project), takenAt: str(meta.takenAt), takenBy: str(meta.takenBy), note: BACKUP_NOTE };
    var parts = [], entries = [], pend = [], seen = Object.create(null), seenP = Object.create(null), nData = 0, nPend = 0, stage = 'data';
    var byKey = function(a, b){ return a.key < b.key ? -1 : a.key > b.key ? 1 : 0; };
    var manifest = function(){
      return { documents: parts.length, bytes: parts.reduce(function(s, p){ return s + p.bytes; }, 0),
        parts: parts.slice().sort(byKey), pending: pend.slice().sort(byKey) };
    };
    return {
      head: function(){ var s = JSON.stringify(head); return s.slice(0, -1) + ',"data":{'; },
      addDoc: function(key, value, updated, sha256, bytes){
        if(stage !== 'data') throw new Error('backupBuilder: every document comes before the pending changes');
        key = String(key);
        if(typeof value !== 'string') throw new Error('backupBuilder: ' + key + ' is not stored as text');
        if(seen[key]) return '';
        seen[key] = 1;
        var up = typeof updated === 'number' && isFinite(updated) ? updated : null;
        var info = backupDocInfo(key, value), n = typeof bytes === 'number' ? bytes : utf8Len(value);
        parts.push({ key: key, set: info.set, updated: up, bytes: n, sha256: String(sha256), counts: info.facts ? info.facts.counts : null });
        entries.push({ key: key, set: info.set, bytes: n, updated: up, facts: info.facts });
        return (nData++ ? ',' : '') + JSON.stringify(key) + ':' + JSON.stringify({ value: value, updated: up });
      },
      pendingStart: function(){ if(stage !== 'data') return ''; stage = 'pending'; return '},"pending":{'; },
      addPending: function(key, from, value, sha256, bytes){
        if(stage !== 'pending') throw new Error('backupBuilder: pendingStart() first');
        key = String(key);
        if(seenP[key]) return '';
        seenP[key] = 1;
        var v = typeof value === 'string' ? value : null, fr = str(from);
        pend.push({ key: key, from: fr, bytes: v == null ? 0 : (typeof bytes === 'number' ? bytes : utf8Len(v)), sha256: v == null ? null : String(sha256) });
        return (nPend++ ? ',' : '') + JSON.stringify(key) + ':' + JSON.stringify({ value: v, from: fr });
      },
      documents: function(){ return parts.length; },
      pendingKeys: function(){ return pend.map(function(p){ return p.key; }); },
      manifest: manifest,
      inventory: function(){ return backupInventory(entries); },
      canonical: function(){ return backupCanonical(Object.assign({}, head, { manifest: manifest() })); },
      tail: function(sha256){
        var t = stage === 'data' ? '},"pending":{' : '';
        stage = 'done';
        var inv = backupInventory(entries).sets.map(function(s){
          return { set: s.id === 'other' ? 'other:' + s.key : s.id, label: s.label, documents: s.docs, bytes: s.bytes, records: s.records, unit: s.unit, extra: s.extra, unreadable: s.unreadable };
        });
        return t + '},"manifest":' + JSON.stringify(manifest()) + ',"inventory":' + JSON.stringify(inv) +
          ',"integrity":' + JSON.stringify({ algorithm: 'sha256', of: 'backupCanonical', sha256: String(sha256) }) + '}';
      }
    };
  }
  // The whole file in one go (tests, scripts; the phone writes the same pieces
  // as it reads). docs: {key: {value, updated}}; pending: {key: {value, from}}.
  function fullBackupFile(docs, meta, pending){
    var b = backupBuilder(meta), text = b.head();
    Object.keys(docs || {}).sort().forEach(function(k){ var d = _docEntry(docs[k]); text += b.addDoc(k, d.value, d.updated, sha256Hex(d.value)); });
    text += b.pendingStart();
    Object.keys(pending || {}).sort().forEach(function(k){
      var p = _docEntry(pending[k]), v = typeof p.value === 'string' ? p.value : null;
      text += b.addPending(k, p.from, v, v == null ? null : sha256Hex(v));
    });
    text += b.tail(sha256Hex(b.canonical()));
    return JSON.parse(text);
  }
  // Checks a backup file (the parsed object): every part against its size,
  // sha256 and counts, nothing missing or added, the pending changes, and the
  // integrity code over the manifest. hash(text) → hex sha256 of its UTF-8
  // (Node's crypto in scripts/backup/verify.js). → { ok, problems: [text],
  // parts: [{ key, set, counts, bytes, ok }], pending: [...], sets (the
  // inventory recomputed from the data), documents, bytes, header fields }.
  function verifyBackupFile(f, hash){
    hash = hash || sha256Hex;
    var problems = [], parts = [], pending = [];
    var out = { ok: false, problems: problems, parts: parts, pending: pending, sets: [], documents: 0, bytes: 0,
      format: f && f.format, app: f && f.app, project: f && f.project, takenAt: f && f.takenAt, takenBy: f && f.takenBy,
      sha256: f && _isObj(f.integrity) ? f.integrity.sha256 : null };
    if(!_isObj(f) || f.kind !== BACKUP_KIND){ problems.push('not an UltraMed full backup file'); return out; }
    var data = _isObj(f.data) ? f.data : null, m = _isObj(f.manifest) ? f.manifest : null;
    if(f.format !== BACKUP_FORMAT){
      problems.push(f.format === 1 ? 'format 1 (made before the integrity check): there is no sha256 in it to check' : 'unknown format: ' + f.format);
      if(data && f.format === 1){
        var inv1 = cloudInventory(data);
        out.sets = inv1.sets; out.documents = inv1.docs; out.bytes = inv1.bytes;
      }
      return out;
    }
    if(!data) problems.push('no data section');
    if(!m || !_isArr(m.parts)) problems.push('no manifest');
    if(!data || !m || !_isArr(m.parts)) return out;
    var listed = Object.create(null), entries = [], has = function(o, k){ return Object.prototype.hasOwnProperty.call(o, k); };
    m.parts.forEach(function(p, i){
      if(!_isObj(p) || typeof p.key !== 'string'){ problems.push('manifest entry ' + i + ' names no document'); return; }
      if(listed[p.key]){ problems.push(p.key + ': listed twice in the manifest'); return; }
      listed[p.key] = 1;
      var row = { key: p.key, set: p.set, counts: p.counts == null ? null : p.counts, bytes: p.bytes, ok: true };
      parts.push(row);
      if(!has(data, p.key)){ problems.push(p.key + ': in the manifest, missing from the data'); row.ok = false; return; }
      var d = data[p.key];
      if(!_isObj(d) || typeof d.value !== 'string'){ problems.push(p.key + ': no stored text'); row.ok = false; return; }
      var n = utf8Len(d.value), up = d.updated === undefined ? null : d.updated;
      if(n !== p.bytes){ problems.push(p.key + ': size changed (' + p.bytes + ' bytes in the manifest, ' + n + ' in the data)'); row.ok = false; }
      if(hash(d.value) !== p.sha256){ problems.push(p.key + ': sha256 does not match — the value was changed'); row.ok = false; }
      if(up !== (p.updated === undefined ? null : p.updated)){ problems.push(p.key + ': the time it was last written changed'); row.ok = false; }
      var info = backupDocInfo(p.key, d.value), counts = info.facts ? info.facts.counts : null;
      if(info.set !== p.set){ problems.push(p.key + ': data set "' + p.set + '" in the manifest, "' + info.set + '" by its name'); row.ok = false; }
      if(_canon(counts) !== _canon(row.counts)){ problems.push(p.key + ': the record counts in the manifest do not match the data'); row.ok = false; }
      row.bytes = n; row.counts = counts;
      entries.push({ key: p.key, set: info.set, bytes: n, updated: up, facts: info.facts });
    });
    Object.keys(data).forEach(function(k){ if(!listed[k]) problems.push(k + ': in the data, not in the manifest'); });
    if(m.documents !== m.parts.length) problems.push('the manifest says ' + m.documents + ' documents and lists ' + m.parts.length);
    var total = entries.reduce(function(s, e){ return s + e.bytes; }, 0);
    if(m.bytes !== total && entries.length === m.parts.length) problems.push('the manifest total (' + m.bytes + ' bytes) does not add up (' + total + ')');
    var pd = _isObj(f.pending) ? f.pending : {}, pl = _isArr(m.pending) ? m.pending : [], plisted = Object.create(null);
    pl.forEach(function(p, i){
      if(!_isObj(p) || typeof p.key !== 'string'){ problems.push('pending entry ' + i + ' names nothing'); return; }
      plisted[p.key] = 1;
      var row = { key: p.key, from: p.from == null ? null : p.from, bytes: p.bytes, ok: true };
      pending.push(row);
      if(!has(pd, p.key)){ problems.push('pending ' + p.key + ': in the manifest, missing from the file'); row.ok = false; return; }
      var v = _isObj(pd[p.key]) ? pd[p.key].value : undefined;
      if(v == null){ if(p.sha256 != null || p.bytes !== 0){ problems.push('pending ' + p.key + ': its copy is missing'); row.ok = false; } return; }
      if(typeof v !== 'string' || utf8Len(v) !== p.bytes || hash(v) !== p.sha256){ problems.push('pending ' + p.key + ': sha256 or size does not match — the copy was changed'); row.ok = false; }
    });
    Object.keys(pd).forEach(function(k){ if(!plisted[k]) problems.push('pending ' + k + ': in the file, not in the manifest'); });
    var want = _isObj(f.integrity) ? f.integrity.sha256 : null;
    if(!want) problems.push('no integrity code (integrity.sha256)');
    else if(hash(backupCanonical(f)) !== want) problems.push('integrity sha256 does not match the manifest — the file was changed');
    var inv = backupInventory(entries);
    out.sets = inv.sets; out.documents = entries.length; out.bytes = inv.bytes;
    if(_isArr(f.inventory)){
      var shown = Object.create(null);
      f.inventory.forEach(function(s){ if(_isObj(s) && typeof s.set === 'string') shown[s.set] = s; });
      inv.sets.forEach(function(s){
        var id = s.id === 'other' ? 'other:' + s.key : s.id, w = shown[id];
        if(!w) problems.push('inventory: "' + id + '" is missing');
        else if(w.records !== s.records || w.documents !== s.docs) problems.push('inventory: "' + id + '" says ' + w.records + ' in ' + w.documents + ' documents, the data holds ' + s.records + ' in ' + s.docs);
      });
    }
    out.ok = !problems.length;
    return out;
  }
  // How the phone reads the whole collection from the cloud adapter
  // (storage.scan, 01-config.js): id ranges that together cover every
  // possible key exactly once — the single documents between the families
  // first, then each family. A range that fails is named by what it holds
  // (keys: the app's documents that fall in it).
  function backupRanges(){
    var fam = BACKUP_FAMILIES.slice().sort(function(a, b){ return a.prefix < b.prefix ? -1 : 1; });
    var known = [];
    BACKUP_SETS.forEach(function(d){ (d.keys || []).forEach(function(k){ known.push(k); }); });
    known.sort();
    var out = [], from = null;
    var gap = function(to){
      out.push({ id: 'docs:' + (from == null ? '' : from) + '…' + (to == null ? '' : to), from: from, to: to, page: 20, prefix: null, label: null,
        keys: known.filter(function(k){ return (from == null || k >= from) && (to == null || k < to); }) });
    };
    fam.forEach(function(f){ gap(f.prefix); from = f.prefix + BACKUP_ID_TOP; });
    gap(null);
    BACKUP_FAMILIES.forEach(function(f){ out.push({ id: f.prefix, from: f.prefix, to: f.prefix + BACKUP_ID_TOP, page: f.page, prefix: f.prefix, label: f.label, keys: [] }); });
    return out;
  }
  // The same order for a store read key by key (list + get): every key once,
  // the single documents first, then each family; sorted within.
  function backupReadOrder(keys){
    var seen = Object.create(null), groups = [[]].concat(BACKUP_FAMILIES.map(function(){ return []; }));
    (keys || []).forEach(function(k){
      k = String(k);
      if(seen[k]) return;
      seen[k] = 1;
      var g = 0;
      for(var i = 0; i < BACKUP_FAMILIES.length; i++) if(k.indexOf(BACKUP_FAMILIES[i].prefix) === 0){ g = i + 1; break; }
      groups[g].push(k);
    });
    return [].concat.apply([], groups.map(function(g){ return g.sort(); }));
  }

  // ---- In-app alerts center (v121) ----
  // What needs attention, from the data the app already holds. Every alert
  // says why it shows (its condition and the figures behind it) and which
  // screen it opens; the app adds what only the phone knows (the outbox,
  // saves that failed, the last sales import, today's backup check) and each
  // user's dismiss / snooze. Sales figures come only from monthAchievement
  // and erpMonthLines (the ERP files). The texts are English sentences; the
  // Arabic is in i18n.js (PATTERNS). Pure.
  var ALERT_TYPES = ['overdue', 'missed', 'request', 'noActivity', 'target', 'drop', 'sync', 'erpImport', 'backup'];
  var ALERT_SUP_ONLY = { noActivity: true, erpImport: true, backup: true };
  var ALERT_DEFAULTS = { noActivityHour: 12, targetMinDays: 3, dropPct: 30, dropMinKD: 100, outboxMinutes: 30, backupHour: 16 };
  var ALERT_LIMITS = { noActivityHour: [0, 23], targetMinDays: [1, 15], dropPct: [5, 100], dropMinKD: [0, 100000], outboxMinutes: [5, 1440], backupHour: [0, 23] };
  var ALERT_KEY_LABEL = { visits: 'Visits', tasks: 'Tasks', clinics: 'Clinics', events: 'Calendar events', dayPlans: 'Day plans', targets: 'Monthly targets',
    benchmarks: 'Settings (targets, KPI, alerts)', products: 'Product catalog', staff: 'Team list', recycleBin: 'Recycle bin', categoryGuides: 'Selling guides',
    erpNotes: 'Notes on sales lines', erpSales: 'Sales files', tombs: 'Delete log', chat: 'Team chat', memories: 'Memories' };
  var ALERT_PLAN_DAYS = 14;   // missed plans: the Today screen's own window
  var ALERT_SNOOZE_DAYS = 3;
  var ALERT_SEV = { high: 0, medium: 1, low: 2 };
  // The supervisor's choices (BENCHMARKS.alerts) over the defaults: every type
  // on unless switched off, every number within its limits — a number out of
  // its limits (or not a number) falls back to `base` (the settings in force,
  // when given) or the default.
  function alertSettings(saved, base){
    var s = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    var B = base ? alertSettings(base) : ALERT_DEFAULTS;
    var types = s.types && typeof s.types === 'object' ? s.types : {};
    var out = { types: {} };
    ALERT_TYPES.forEach(function(t){ out.types[t] = types[t] !== false; });
    Object.keys(ALERT_DEFAULTS).forEach(function(k){
      var raw = s[k], v = Number(raw), L = ALERT_LIMITS[k];
      var ok = (typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '')) && isFinite(v) && v >= L[0] && v <= L[1];
      out[k] = !ok ? B[k] : k === 'dropMinKD' ? Math.round(v * 1000) / 1000 : Math.round(v);
    });
    return out;
  }
  function alertN(n, one, many){ return n + ' ' + (n === 1 ? one : many); }
  function alertHHMM(ms){ var d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  // "10:42" today, "Nov 10, 10:42" on another day
  function alertWhen(c, ms){ var d = localDateStr(new Date(ms)); return (d === c.today ? '' : c.fd(d) + ', ') + alertHHMM(ms); }
  function alertByDate(a, b){ return a < b ? -1 : a > b ? 1 : 0; }
  // Whose list it is: nothing for a rep (her own), the owner's name for the supervisor.
  function alertWho(c, who){
    if(!c.sup) return '';
    if(!who) return 'No owner: ';
    return c.nm(who) + (c.team && c.team.indexOf(who) < 0 ? ' (not on the team list)' : '') + ': ';
  }
  function alertMonth(c, m){ try{ return c.ml ? c.ml(m) : new Date(m + '-01T00:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); }catch(e){ return m; } }
  function alertKeyLabel(k){ return erpOwn(ALERT_KEY_LABEL, k) ? ALERT_KEY_LABEL[k] : String(k); }
  // ERP: the saved files (rows loaded) that carry a person's salesman cover
  // every day of [from, to] — a gap of a weekend and a holiday allowed.
  function erpSpanCovered(data, from, to, rep){
    var sp = erpPeriodsOf(data && data.erpSales).filter(function(p){
      if(!(p.to >= from && p.from <= to)) return false;
      var rm = p.repMap || {}, names = Object.keys(rm);
      return !rep || !names.length || names.some(function(sm){ return rm[sm] === rep; });
    }).map(function(p){ return { from: p.from, to: p.to }; }).sort(function(a, b){ return alertByDate(a.from, b.from); });
    if(!sp.length || sp[0].from > addDaysStr(from, ERP_GAP_DAYS)) return false;
    var end = sp[0].to;
    for(var i = 1; i < sp.length; i++){ if(sp[i].from > addDaysStr(end, ERP_GAP_DAYS + 1)) break; if(sp[i].to > end) end = sp[i].to; }
    return end >= addDaysStr(to, -ERP_GAP_DAYS);
  }
  // Follow-ups whose date has passed: the person's own clinics (the
  // supervisor: everyone's, one alert per owner). Closed clinics left out.
  function alertOverdue(c){
    var groups = Object.create(null), order = [];
    c.clinics.forEach(function(x){
      if(!x || x.cls === 'Closed' || followStatus(x.nextFollowUp, c.today) !== 'overdue') return;
      var who = x.rep || '';
      if(!c.sup && who !== c.user.name) return;
      if(!groups[who]){ groups[who] = []; order.push(who); }
      groups[who].push(x);
    });
    return order.map(function(who){
      var list = groups[who].sort(function(a, b){ return alertByDate(a.nextFollowUp, b.nextFollowUp) || erpCmp(a.name, b.name); });
      return { id: 'overdue:' + who, type: 'overdue', sev: 'medium', rep: who || null,
        title: alertWho(c, who) + alertN(list.length, 'follow-up', 'follow-ups') + ' overdue',
        why: ['Each clinic below has a follow-up date that has passed. Closed clinics are not counted.'],
        items: list.map(function(x){ var d = daysBetween(x.nextFollowUp, c.today);
          return { clinicId: x.id, ref: 'c:' + x.id, text: (x.name || '—') + ' — was due ' + c.fd(x.nextFollowUp) + ' (' + alertN(d, 'day', 'days') + ' ago)' }; }),
        open: { screen: 'followups' } };
    });
  }
  // Planned visits of the last 14 days not made on the planned day and not
  // made since (missedPlans — the Today screen's list). A clinic whose
  // follow-up is overdue is under that alert only: the same visit, never twice.
  function alertMissed(c){
    var overdue = Object.create(null), later = Object.create(null), groups = Object.create(null), order = [];
    c.clinics.forEach(function(x){ if(x && x.cls !== 'Closed' && followStatus(x.nextFollowUp, c.today) === 'overdue') overdue[(x.rep || '') + '|' + x.id] = 1; });
    c.visits.forEach(function(v){
      if(!v || !isFieldVisit(v) || !v.date || v.date > c.today) return;
      [v.rep].concat(visitWith(v)).forEach(function(r){ if(!r) return; var k = r + '|' + v.clinicId; if(!later[k] || v.date > later[k]) later[k] = v.date; });
    });
    missedPlans(c.dayPlans, c.visits, c.today, { daysBack: ALERT_PLAN_DAYS }).forEach(function(m){
      if(!c.sup && m.rep !== c.user.name) return;
      var cl = c.byId[m.clinicId], k = m.rep + '|' + m.clinicId;
      if(!cl || overdue[k] || (later[k] && later[k] > m.date)) return;   // gone from the list, an overdue follow-up, or visited since
      var g = groups[m.rep];
      if(!g){ g = groups[m.rep] = { ids: [], by: Object.create(null) }; order.push(m.rep); }
      var it = g.by[m.clinicId];
      if(!it){ it = g.by[m.clinicId] = { clinic: cl, dates: [] }; g.ids.push(m.clinicId); }
      if(it.dates.indexOf(m.date) < 0) it.dates.push(m.date);
    });
    return order.map(function(rep){
      var g = groups[rep], n = g.ids.reduce(function(s, id){ return s + g.by[id].dates.length; }, 0);
      return { id: 'missed:' + rep, type: 'missed', sev: 'medium', rep: rep,
        title: alertWho(c, rep) + alertN(n, 'planned visit', 'planned visits') + ' missed',
        why: ['Planned in the last ' + ALERT_PLAN_DAYS + ' days and not visited on the planned day, nor since. A clinic with an overdue follow-up is under overdue follow-ups instead.'],
        items: g.ids.map(function(id){ var it = g.by[id]; it.dates.sort(alertByDate);
          return { clinicId: id, ref: 'c:' + id + '@' + it.dates.join(','), date: it.dates[0], text: (it.clinic.name || '—') + ' — planned ' + it.dates.map(function(d){ return c.fd(d); }).join(', ') }; }),
        open: { screen: 'missed' } };
    });
  }
  // Client requests not answered in time (v126): an open request (More → Requests, escalations & stands: kind 'issue',
  // type 'request', not marked answered) logged more than the agreed hours ago — the KPI scorecard's own rule
  // (requestOpenLate; the hours are the KPI settings' responseHours). A rep: her clinics' requests (e.rep, whom the KPI
  // scores), the supervisor: everyone's, one card per person. It comes due with the clock alone (alertsNextAt).
  function alertRequests(c){
    var lim = c.responseHours * 3600000, groups = Object.create(null), order = [];
    c.events.forEach(function(e){
      if(!e || e.kind !== 'issue' || e.type !== 'request' || !requestOpenLate(e, lim, c.now)) return;
      var who = e.rep || '';
      if(!c.sup && who !== c.user.name) return;
      if(!groups[who]){ groups[who] = []; order.push(who); }
      groups[who].push(e);
    });
    return order.map(function(who){
      var list = groups[who].sort(function(a, b){ return Date.parse(a.at) - Date.parse(b.at); });
      return { id: 'request:' + who, type: 'request', sev: 'medium', rep: who || null,
        title: alertWho(c, who) + alertN(list.length, 'client request', 'client requests') + ' not answered in time',
        why: ['Logged in Requests, escalations & stands and not marked answered within ' + alertN(c.responseHours, 'hour', 'hours') + " — the KPI scorecard's rule (KPI settings)."],
        items: list.map(function(e){ var cl = c.byId[e.clinicId]; return { clinicId: cl ? cl.id : null, ref: 'e:' + (e.id != null ? e.id : e.at), text: ((cl && cl.name) || '—') + ' — logged ' + alertWhen(c, Date.parse(e.at)) }; }),
        open: { screen: 'requests' } };
    });
  }
  // The supervisor: a person on the team with no field visit logged today by
  // the set hour, on a working day (Sun–Thu). Calls and phone orders are named
  // but do not count; today's plan and calendar are given as context.
  function alertNoActivity(c){
    if(!c.sup || !isWorkday(c.today) || c.hour < c.S.noActivityHour) return [];
    var hh = String(c.S.noActivityHour).padStart(2, '0') + ':00', out = [];
    c.reps.forEach(function(rep){
      if(rep === c.user.name) return;   // his own day is in front of him
      var mine = c.visits.filter(function(v){ return v && v.date === c.today && repWasThere(v, rep); });
      if(mine.some(isFieldVisit)) return;
      var calls = mine.filter(function(v){ return v.callOnly && v.rep === rep; }).length;
      var phone = mine.filter(function(v){ return v.orderOnly && v.rep === rep; }).length;
      var plan = ((c.dayPlans[c.today] || {})[rep] || []).length;
      var why = ['Checked after ' + hh + ' on a working day (the hour is set in alert settings). Only field visits count — calls and phone orders do not.'];
      if(calls || phone) why.push('Logged today: ' + alertN(calls, 'call', 'calls') + ', ' + alertN(phone, 'phone order', 'phone orders') + '.');
      why.push(plan ? "Today's plan: " + alertN(plan, 'clinic', 'clinics') + '.' : 'No plan for today.');
      c.events.forEach(function(e){
        if(!e || e.kind || e.date !== c.today || !(e.rep === rep || e.rep === 'all')) return;
        why.push('In the calendar today: ' + (e.title || '—') + (e.type ? ' (' + e.type + ')' : '') + '.');
      });
      out.push({ id: 'noActivity:' + rep + ':' + c.today, type: 'noActivity', sev: 'medium', rep: rep,
        title: c.nm(rep) + ': no field visit logged today by ' + hh, why: why, items: [], open: { screen: 'calendar', rep: rep } });
    });
    return out;
  }
  // Month target at risk: the month figure (monthAchievement — the ERP files
  // only, the Today card's) against the target, judged by targetPace — the
  // sales coach's rule, the one both use: below 90% of an even share of the
  // working days (Sun–Thu) to the ERP cut-off. Not judged before the set
  // number of working days, nor when no file covers the month for that person.
  // A target from an earlier month (its month, or the month of its achieved
  // date — the Today card's own test) is never judged and never silent: it is
  // named, as the Today card names it, until this month's DSR is uploaded.
  // A target of a later month (a DSR uploaded early) is not this month's.
  function alertTarget(c){
    var m = c.today.slice(0, 7), out = [], mtd = null;
    (c.sup ? c.reps : [c.user.name]).forEach(function(rep){
      var t = c.targets[rep];
      if(!t || !(t.revenue > 0)) return;
      var tm = t.month || (t.achievedAsOf ? String(t.achievedAsOf).slice(0, 7) : null);
      if(tm && tm < m){
        var ml = alertMonth(c, tm);
        // what is true of the other screens (alerts review F2): the Today card shows this target with the note and judges
        // the month's pace against it, and so does the sales coach — this card does not; the DSR is the supervisor's to
        // upload (U9: a rep is told to ask for it, never to upload it)
        out.push({ id: 'target-stale:' + rep + ':' + m, type: 'target', sev: 'low', rep: rep,
          title: c.sup ? c.nm(rep) + ': target is from ' + ml : 'Target is from ' + ml,
          why: [(c.sup ? "Upload this month's DSR." : "Ask the supervisor to upload this month's DSR.")
            + " Until then the Today card shows this target with the same note, and the Today card and the sales coach judge the month's pace against it; this card does not."],
          items: [], open: c.sup ? { screen: 'erpImport' } : { screen: 'targetCard' } });
        return;
      }
      if(tm && tm !== m) return;
      mtd = mtd || erpMtd(c.data);
      var a = monthAchievement(rep, c.data, mtd);
      if(a.basis !== 'erp' || !a.asOf || a.asOf.slice(0, 7) !== m) return;
      var goal = t.revenue, amt = a.amount, P = targetPace(goal, amt, c.today, a.asOf);
      if(P.workedSoFar < c.S.targetMinDays || P.state !== 'behind') return;
      var E = P.workedSoFar, W = P.totalWork, proj = Math.round(amt / E * W * 1000) / 1000;
      // the one pace rule's own percentage (paceOf: cut to a whole percent on its word's side — "below 90%" never reads
      // 90); the month-end figure is said without a second percentage of the same ratio (it read 90% beside "Pace: 89%")
      var pace = P.pct, limit = Math.round(P.behindBelow * 100);
      var why = [
        // a month the files hold only in part is said so, as the Today card's source line says it (alerts review F4)
        'Achieved ' + money(amt) + ' of the ' + money(goal) + ' target (' + Math.round(amt / goal * 100) + '%) — ERP sales files to ' + c.fd(a.asOf) + (a.complete === false ? ' (partial month)' : '') + '.',
        'Working days (Sun–Thu) to the ERP cut-off: ' + E + ' of ' + W + '. An even pace would be ' + money(P.expected) + ' (' + Math.round(E / W * 100) + '%) by then.',
        'Pace: ' + pace + '% of an even pace — below ' + limit + '%, the pace rule of the Today card, the sales coach and the reports. At this pace the month ends near ' + money(proj) + '.'];
      why.push(P.daysLeft > 0 ? 'To reach the target: ' + money(P.perDay) + ' a working day over the ' + alertN(P.daysLeft, 'working day', 'working days') + ' left.'
        : 'No working day is left after the ERP cut-off.');
      out.push({ id: 'target:' + rep + ':' + m, type: 'target', sev: 'high', rep: rep,
        title: c.sup ? c.nm(rep) + ': month target at risk' : 'Month target at risk', why: why, items: [], open: { screen: 'coach', rep: rep } });
    });
    return out;
  }
  // Customers buying less: each clinic's invoiced sales in the ERP files (net
  // of returns — the month figure's own lines, erpMonthLines) from day 1 to
  // the ERP cut-off of its owner's files, against the same days of last month
  // (clamped: 31 Oct → 30 Sep). A customer is a clinic in the app the files
  // link to (online / channel, ignored and company-internal accounts are not);
  // closed clinics are left out; nothing is said when a file of either window
  // is missing or did not load on this phone.
  function alertDrops(c){
    var es = c.data.erpSales, m = c.today.slice(0, 7), mStart = m + '-01', pStart = addMonthsStr(mStart, -1), pEnd = erpMonthEnd(pStart.slice(0, 7));
    var all = es && Array.isArray(es.periods) ? es.periods : [];
    if(!erpPeriodsOf(es).length || all.some(function(p){ return p && p.rowsMissing && p.to >= pStart && p.from <= c.today; })) return [];
    var spans = Object.create(null);
    var span = function(rep){
      if(!spans[rep]){ var cut = erpMonthCovered(c.data, rep || null), pTo = cut ? addMonthsStr(cut, -1) : null;
        // both windows held by the files: last month's to its same-days end and this month's from day 1 to the cut-off
        // (alerts review F3: a month whose files start on the 5th called a customer whose purchase fell on the 3rd "−100%")
        spans[rep] = { cut: cut, pTo: pTo, ok: !!cut && erpSpanCovered(c.data, pStart, pTo, rep || null) && erpSpanCovered(c.data, mStart, cut, rep || null) }; }
      return spans[rep];
    };
    // one pass over both months (the month figure's own lines): last month's
    // to its same-days end, this month's to the owner's cut-off
    var cur = Object.create(null), prev = Object.create(null);
    erpMonthLines(c.data, pStart, c.today, function(r, p, person, mm){
      var cl = mm && mm.clinicId && !mm.channel && !mm.ignored ? c.byId[mm.clinicId] : null;
      if(!cl || cl.cls === 'Closed' || isInternalAccount(r.customer)) return;
      if(!c.sup && cl.rep !== c.user.name) return;
      var P = span(cl.rep || ''), last = r.date <= pEnd;
      if(!P.ok || r.date > (last ? P.pTo : P.cut)) return;
      var store = last ? prev : cur;
      store[cl.id] = (store[cl.id] || 0) + r.net;
    });
    var groups = Object.create(null), order = [], r2 = function(x){ return Math.round(x * 1000) / 1000; };
    Object.keys(prev).forEach(function(id){
      var was = r2(prev[id]), now = r2(cur[id] || 0);
      if(!(was > 0) || was < c.S.dropMinKD) return;
      var pct = Math.round((was - now) / was * 100);
      if(pct < c.S.dropPct) return;
      var cl = c.byId[id], rep = cl.rep || '';
      if(!groups[rep]){ groups[rep] = []; order.push(rep); }
      groups[rep].push({ clinicId: id, name: cl.name || '—', was: was, now: now, pct: pct });
    });
    return order.map(function(rep){
      var P = span(rep), list = groups[rep].sort(function(a, b){ return (b.was - b.now) - (a.was - a.now) || erpCmp(a.name, b.name); });
      return { id: 'drop:' + rep + ':' + m, type: 'drop', sev: 'medium', rep: rep || null,
        title: alertWho(c, rep) + alertN(list.length, 'customer', 'customers') + ' buying less than last month',
        why: ['Invoiced sales in the ERP files, net of returns: ' + c.fd(mStart) + ' – ' + c.fd(P.cut) + ', against the same days last month (' + c.fd(pStart) + ' – ' + c.fd(P.pTo) + ').',
          'Shown when a customer that bought at least ' + money(c.S.dropMinKD) + ' in those days last month is down ' + c.S.dropPct + '% or more (alert settings).'],
        items: list.map(function(x){ return { clinicId: x.clinicId, ref: 'c:' + x.clinicId, text: x.name + ' — ' + money(x.now) + ' vs ' + money(x.was) + ' (−' + x.pct + '%)' }; }),
        open: { screen: 'clinics' } };
    });
  }
  // Sync (v122): exactly what the app's own bars and visit photo notes say,
  // from the facts the app reads with its own functions (19-alerts.js) — never
  // a rule of its own about what is queued, kept or lost:
  // - device.memBar: the red bar's lines as it shows them (a full phone: a
  //   queued key the phone could not keep, device.memOnly, or a visit photo
  //   only in the app's memory) — said at once, in its own words;
  // - device.outbox: the queue as the pill counts it ([{key, since}], memory
  //   included) — said once a change has waited longer than the minutes set;
  // - device.photos: per visit, its photo note's own lines (wait / lost) and
  //   what they rest on — the waiting photos this phone holds (own: when each
  //   was taken) after the same minutes, another phone's from the 3 days its note
  //   gives their age (old), the lost ones; photos taken in the last 14 days;
  // - device.erpDirty: the sales files' red retry bar (the supervisor's).
  // A thing is listed once: a key or a visit on the red bar's card is not
  // listed again under waiting.
  var ALERT_PHOTO_DAYS = 14;
  function alertPhotoLine(c, p){
    return { visitId: p.visitId, ref: 'v:' + p.visitId, clinicId: p.clinicId != null ? p.clinicId : null,
      text: (p.label || '—') + ' · ' + c.fd(p.date) + (c.sup && p.rep ? ' · ' + c.nms([p.rep].concat(p.withReps || (p.withRep ? [p.withRep] : []))) : '') };
  }
  function alertSync(c){
    var d = c.device, out = [], mins = c.S.outboxMinutes * 60000, horizon = c.now - ALERT_PHOTO_DAYS * 86400000;
    var memKeys = (Array.isArray(d.memOnly) ? d.memOnly : []).filter(function(k){ return typeof k === 'string' && k; });
    var bar = (Array.isArray(d.memBar) ? d.memBar : []).filter(function(l){ return typeof l === 'string' && l; });
    // a rep: her own visits (or one she was on) — the app gives those only; said again here
    var photos = (Array.isArray(d.photos) ? d.photos : []).filter(function(p){ return p && p.visitId != null && (c.sup || p.rep === c.user.name || (p.withReps || (p.withRep ? [p.withRep] : [])).indexOf(c.user.name) >= 0); });
    var listed = Object.create(null);
    var sorted = function(list){ return list.slice().sort(function(a, b){ return alertByDate(a.date, b.date) || erpCmp(a.label, b.label) || alertByDate(String(a.visitId), String(b.visitId)); }); };
    if(bar.length){
      var mItems = memKeys.map(function(k){ return { key: k, ref: 'k:' + k, text: alertKeyLabel(k) + " — only in the app's memory" }; });
      sorted(photos.filter(function(p){ return p.mem > 0 && p.wait; })).forEach(function(p){ listed[p.visitId] = 1; mItems.push(Object.assign(alertPhotoLine(c, p), { note: p.wait })); });
      out.push({ id: 'sync-mem', type: 'sync', sev: 'high', rep: null, title: "Only in the app's memory — keep the app open", why: bar, items: mItems, open: { screen: 'sync' }, action: 'flush' });
    }
    // v123: the red bar at the bottom — what the cloud cannot take as it is (too large) and what it refused (the rules,
    // or no access: kept on this phone, not sent) — said at once in that bar's own lines (device.heldBar), its keys
    // named; a key on it is never listed under waiting (the pill does not count it either)
    var heldBar = (Array.isArray(d.heldBar) ? d.heldBar : []).filter(function(l){ return typeof l === 'string' && l; });
    var held = (Array.isArray(d.held) ? d.held : []).filter(function(x){ return x && typeof x.key === 'string' && x.key; });
    var heldKeys = held.map(function(x){ return x.key; });
    if(heldBar.length){
      out.push({ id: 'sync-held', type: 'sync', sev: 'high', rep: null, title: held.length && held.every(function(x){ return x.kept; }) ? 'Kept on this phone, not sent' : 'Not saved: the red bar says why',
        why: heldBar, items: held.map(function(x){ return { key: x.key, ref: 'k:' + x.key, text: alertKeyLabel(x.key) + (x.kept ? ' — kept on this phone, not sent' : ' — not saved') }; }),
        open: { screen: 'sync' }, action: d.heldRetry ? 'retryHeld' : null });
    }
    // v123: a whole document this phone saved and the cloud refused (changed on another device, or it did not load from
    // the cloud) — said at once in the words of its bar (#refusedPill), until a save of it lands or the bar is tapped away
    var refused = (Array.isArray(d.refused) ? d.refused : []).filter(function(x){ return x && typeof x.key === 'string' && x.key && typeof x.msg === 'string' && x.msg; });
    if(refused.length){
      var rWhy = []; refused.forEach(function(x){ if(rWhy.indexOf(x.msg) < 0) rWhy.push(x.msg); });
      out.push({ id: 'sync-refused', type: 'sync', sev: 'high', rep: null, title: refused.length === 1 ? alertKeyLabel(refused[0].key) + ': not saved' : alertN(refused.length, 'change', 'changes') + ' not saved',
        why: rWhy, items: refused.map(function(x){ return { key: x.key, ref: 'k:' + x.key, text: alertKeyLabel(x.key) + ' — not saved' }; }), open: { screen: 'sync' } });
    }
    var waiting = (d.outbox || []).filter(function(x){ return x && x.key && x.since > 0 && (!bar.length || memKeys.indexOf(x.key) < 0) && heldKeys.indexOf(x.key) < 0; }).sort(function(a, b){ return a.since - b.since; });
    if(waiting.length && c.now - waiting[0].since >= mins){
      var why = ['Saved on this phone while the cloud could not be reached. They upload by themselves when the connection is back — keep the app open until then.',
        'Shown when a change has waited longer than ' + alertN(c.S.outboxMinutes, 'minute', 'minutes') + ' (alert settings).'];
      if(d.online === false) why.push('This phone is offline right now.');
      // the early open's window (v126 speed, part 3): nothing reaches the cloud before the sign-in is confirmed
      if(d.basis && d.basis.unconfirmed) why.push('Nothing is sent before the sign-in is confirmed: then they upload by themselves.');
      out.push({ id: 'sync-wait', type: 'sync', sev: 'medium', rep: null, title: 'Changes on this phone waiting to upload', why: why,
        items: waiting.map(function(x){ return { key: x.key, ref: 'k:' + x.key, text: alertKeyLabel(x.key) + ' — waiting since ' + alertWhen(c, x.since) }; }),
        open: { screen: 'sync' }, action: 'flush' });
    }
    // this phone's photos waiting to upload: the ones it holds (kept here; those only in memory are on the red bar's card)
    var own = sorted(photos.filter(function(p){
      if(listed[p.visitId] || !p.wait || !Array.isArray(p.own) || !p.own.length) return false;
      var first = Math.min.apply(null, p.own.map(function(t){ return Number(t) > 0 ? Number(t) : 0; }));   // when unknown: waiting since before this rule
      return c.now - first >= mins;   // this phone's own: said however long it has waited (it uploads from here)
    }));
    if(own.length){
      var nOwn = own.reduce(function(s, p){ return s + p.own.length; }, 0);
      own.forEach(function(p){ listed[p.visitId] = 1; });
      out.push({ id: 'photos-wait', type: 'sync', sev: 'medium', rep: null, title: alertN(nOwn, 'visit photo', 'visit photos') + ' waiting to upload from this phone',
        why: ['Kept on this phone until the cloud holds them: they upload by themselves when the connection is back — keep the app open until then.',
          'Shown when a photo has waited longer than ' + alertN(c.S.outboxMinutes, 'minute', 'minutes') + ' (alert settings).'],
        items: own.map(function(p){ return Object.assign(alertPhotoLine(c, p), { note: p.wait }); }), open: { screen: 'gallery' }, action: 'flush' });
    }
    // another phone's photo whose note gives its age (3 days or more)
    var stale = sorted(photos.filter(function(p){ return !listed[p.visitId] && p.wait && p.old > 0 && p.old <= ALERT_PHOTO_DAYS; }));
    if(stale.length){
      out.push({ id: 'photos-stale', type: 'sync', sev: 'low', rep: null, title: alertN(stale.length, 'visit photo', 'visit photos') + ' not arrived from another phone',
        why: ['Taken on another phone and still waiting to upload after 3 days or more: it can only come from the phone that took it, if that phone still has it. Photos taken in the last ' + ALERT_PHOTO_DAYS + ' days.'],
        items: stale.map(function(p){ return Object.assign(alertPhotoLine(c, p), { note: p.wait }); }), open: { screen: 'gallery' } });
    }
    // lost before they uploaded: only the small preview is kept
    var lost = sorted(photos.filter(function(p){
      if(!p.lost) return false;
      var ats = (Array.isArray(p.lostAt) ? p.lostAt : []).map(Number).filter(function(t){ return t > 0; });
      return ats.length ? Math.max.apply(null, ats) >= horizon : !!p.date && p.date >= localDateStr(new Date(horizon));
    }));
    if(lost.length){
      out.push({ id: 'photos-lost', type: 'sync', sev: 'medium', rep: null, title: alertN(lost.length, 'visit photo', 'visit photos') + ' lost before ' + (lost.length === 1 ? 'it' : 'they') + ' uploaded',
        why: ['Lost before they uploaded: the phone that took them no longer holds them, so each visit below keeps only the small preview. Photos taken in the last ' + ALERT_PHOTO_DAYS + ' days.'],
        items: lost.map(function(p){ return Object.assign(alertPhotoLine(c, p), { note: p.lost }); }), open: { screen: 'gallery' } });
    }
    // the sales files are the supervisor's: on a rep's phone the flag is nothing she changed
    if(d.erpDirty && c.sup)
      out.push({ id: 'sync-erp', type: 'sync', sev: 'high', rep: null, title: 'Sales file changes not saved',
        why: ['The red bar at the top says the same: sales file changes on this phone are not in the cloud yet, so the other phones do not have them. Retry the save sends them.'],
        items: [], open: { screen: 'erpImport' }, action: 'retryErp' });
    return out;
  }
  // The supervisor: the last sales or targets file import on this phone
  // failed and none has worked since (the last seven days).
  function alertErpImport(c){
    var e = c.device.erpImport;
    if(!e || e.ok || !(e.at > 0) || (e.who && e.who !== c.user.name) || c.now - e.at > 7 * 86400000) return [];
    // a file imported after this failure — on this phone or another device — is in the files: the import is no longer
    // the last one, nor do the figures still come from the files saved before it (alerts review F11)
    if(((c.data.erpSales && c.data.erpSales.periods) || []).some(function(p){ var t = p && Date.parse(p.importedAt); return t > e.at; })) return [];
    var latest = null;
    ((c.data.erpSales && c.data.erpSales.periods) || []).forEach(function(p){ if(p && p.to && (!latest || p.to > latest)) latest = p.to; });
    return [{ id: 'erpImport:' + e.at, type: 'erpImport', sev: 'high', rep: null, title: 'The last sales file import on this phone failed',
      why: ['Tried on ' + c.fd(localDateStr(new Date(e.at))) + ' at ' + alertHHMM(e.at) + ' — the message is below.',
        latest ? 'The figures still come from the files saved before — the newest reaches ' + c.fd(latest) + '.' : 'No sales file is saved yet.'],
      msg: String(e.msg || ''), items: [], open: { screen: 'erpImport' } }];
  }
  // The supervisor: today's daily backup, as this phone's own record of it says (v123's maybeSnapshot:
  // um_snapDay — found or written today; um_snapFail { day, at, why: 'tooLarge' | 'refused' | 'failed', bytes } —
  // its last failure, which Export → Automatic backups says too). Never a backup read to find out.
  function alertBackup(c){
    var d = c.device, F = d.snapFail;
    if(d.snapDay === c.today) return [];
    if(F && F.day === c.today && F.at > 0){
      var why = ["The app keeps one backup a day of the clinics, products, tasks and this month's visits. This phone tried at " + alertHHMM(F.at) + '.'];
      why.push(F.why === 'tooLarge' ? 'It is too large for the cloud (' + Math.round((Number(F.bytes) || 0) / 1024) + ' KB, even without the photo previews): take a Full backup (Export & backups).'
        : F.why === 'refused' ? "Not allowed: the cloud's security rules refused this login (they are set in the Firebase console)." : 'It tries again within the hour.');
      return [{ id: 'backup-failed:' + c.today, type: 'backup', sev: 'high', rep: null, title: "Today's backup was not saved from this phone",
        why: why, items: [], open: { screen: 'backup' }, action: F.why === 'failed' ? 'checkBackup' : null }];
    }
    if(c.hour < c.S.backupHour) return [];
    var why = ["This phone has not checked today's backup yet: it checks the first time a clinic, visit or task is saved here each day."];
    // why this phone does not take it right now (snapshotBlockedWhy, as Export → Automatic backups says it)
    if(d.snapHeld === 'copy') why.push('This phone does not take it now: not every list on it came from the cloud (a read failed, or a list is shown from this phone\'s copy). It is taken once everything has loaded from the cloud — or by another phone of the team.');
    else if(d.snapHeld === 'queued') why.push('This phone does not take it now: changes on this phone are still waiting to upload. It is taken once they have uploaded — or by another phone of the team.');
    else why.push("Check now reads today's backup once and writes it if it is missing.");
    return [{ id: 'backup-unchecked:' + c.today, type: 'backup', sev: 'low', rep: null, title: "Today's backup is not confirmed yet",
      why: why, items: [], open: { screen: 'backup' }, action: d.snapHeld ? null : 'checkBackup' }];
  }
  var ALERT_RULES = { overdue: alertOverdue, missed: alertMissed, request: alertRequests, noActivity: alertNoActivity, target: alertTarget, drop: alertDrops, sync: alertSync, erpImport: alertErpImport, backup: alertBackup };
  // input = { today, now (ms), hour (local; default from now), user: { name, role },
  //   reps (REPS), team (every name on the team list), data: { clinics, visits,
  //   dayPlans, events, targets, erpSales, erpMap, erpShare? }, settings (BENCHMARKS.alerts),
  //   responseHours (the KPI settings' hours to answer a client request),
  //   device: { online, outbox: [{ key, since }], memOnly: [key], memBar: [line],
  //   photos: [{ visitId, clinicId, label, date, rep, withRep, wait, lost, mem, here,
  //   own: [ms], old: days, othersAt: [ms], lostAt: [ms] }], held: [{ key, kept }], heldBar: [line], heldRetry, refused: [{ key, msg }],
  //   erpDirty, erpImport: { at, ok, msg, who },
  //   snapDay, snapFail: { day, at, why, bytes }, snapHeld: null | 'copy' | 'queued',
  //   basis: { copy: null | 'updating' | 'failed', at: the copy's time as the screen writes it, phone: [lists from the
  //   phone's copy], unconfirmed } } (alertSync says what each is),
  //   fmtDate (the screen's date format), monthLabel (its month names) }.
  // Returns the alerts, most urgent first, each id once: [{ id, type, sev, rep,
  //   title, why: [...], msg?, items: [{ text, note?, clinicId?, visitId?, date?, key? }],
  //   open: { screen, rep? }, action? }]. A rep never gets a supervisor-only type.
  function alertsCtx(input){
    input = input || {};
    var S = alertSettings(input.settings), user = input.user || {}, data = input.data || {};
    var today = String(input.today || ''), now = Number(input.now) || Date.now();
    var clinics = Array.isArray(data.clinics) ? data.clinics : [], visits = Array.isArray(data.visits) ? data.visits : [], byId = Object.create(null);
    clinics.forEach(function(x){ if(x && x.id != null) byId[x.id] = x; });
    var c = { today: today, now: now, hour: input.hour != null ? Number(input.hour) : new Date(now).getHours(),
      user: { name: user.name || '', role: user.role || 'rep' }, sup: user.role === 'supervisor',
      reps: Array.isArray(input.reps) ? input.reps : [], team: Array.isArray(input.team) ? input.team : null,
      clinics: clinics, byId: byId, visits: visits, dayPlans: data.dayPlans && typeof data.dayPlans === 'object' ? data.dayPlans : {},
      events: Array.isArray(data.events) ? data.events : [], targets: data.targets || {},
      data: { today: today, clinics: clinics, visits: visits, targets: data.targets || {}, erpSales: data.erpSales || { periods: [] }, erpMap: data.erpMap || {} },
      responseHours: Number(input.responseHours) > 0 ? Number(input.responseHours) : KPI_DEFAULTS.responseHours,
      S: S, device: input.device || {}, fd: typeof input.fmtDate === 'function' ? input.fmtDate : fmtDate,
      // a person's name as the screen writes it (the app: msName — the team's Arabic names in the Arabic screen, as the
      // home and the deck write them; alerts review F9), and several of them (a joint visit)
      nm: typeof input.nameOf === 'function' ? function(n){ return String(input.nameOf(n)); } : function(n){ return String(n); },
      nms: typeof input.namesOf === 'function' ? function(l){ return String(input.namesOf(l)); } : function(l){ return l.join(' & '); },
      ml: typeof input.monthLabel === 'function' ? input.monthLabel : null };
    // the pass of the sales lines the screens use (the app's erpShareNow: UMCore.erpShareKept, v126 speed part 4) —
    // taken only for the very lists it was made from (erpShareOf), so the month figure and the customers' lines are
    // the screens' own; without it the rules make their own pass, with the same answers
    if(data.erpShare) c.data.erpShare = data.erpShare;
    return c;
  }
  // What each rule's figures come from (its lists), and what a card says of them when they are not the cloud's: the early
  // open's window (the phone's copy on screen, the start's read not in — its time is the copy's own) or a list this
  // refresh served from the phone's copy (a read that failed, an offline start). Never "synced", never "up to date".
  var ALERT_LISTS = { overdue: ['clinics'], missed: ['dayPlans', 'visits', 'clinics'], request: ['events', 'clinics'], noActivity: ['visits', 'dayPlans', 'events'],
    target: ['erpSales', 'targets', 'clinics', 'erpMap'], drop: ['erpSales', 'clinics', 'erpMap'] };
  var ALERT_LIST_LABEL = { clinics: 'clinics', visits: 'visits', dayPlans: 'day plans', events: 'calendar', targets: 'targets', erpSales: 'sales files', erpMap: 'account links' };
  // the cards made from the visits list though their type is 'sync' (alerts review F8): the visit photo cards, and the
  // red bar's card when it lists visits (its visit lines are the visits' marks)
  function alertListsOf(a, t){
    if(ALERT_LISTS[t]) return ALERT_LISTS[t];
    if(t === 'sync' && a && (/^photos-/.test(a.id) || (a.items || []).some(function(i){ return i && i.visitId != null; }))) return ['visits'];
    return null;
  }
  function alertBasis(c, t, a){
    var b = c.device.basis, L = alertListsOf(a, t);
    if(!b || !L) return null;
    if(b.copy) return "From this phone's copy, saved " + (b.at || '—') + (b.copy === 'failed' ? ' — it could not update from the cloud; it is tried again.' : ' — updating from the cloud.');
    var phone = Array.isArray(b.phone) ? b.phone : [], lists = L.filter(function(k){ return phone.indexOf(k) >= 0; });
    return lists.length ? "From this phone's copy of the " + lists.map(function(k){ return ALERT_LIST_LABEL[k]; }).join(', ') + ' — not read from the cloud this time.' : null;
  }
  function alertsFor(input){
    input = input || {};
    var c = alertsCtx(input), S = c.S;
    // input.cache (an object the caller keeps): the two rules that read the
    // sales lines run again only when what they read changed
    var cache = input.cache && typeof input.cache === 'object' ? input.cache : null, erpKey = null;
    var out = [], seen = Object.create(null);
    ALERT_TYPES.forEach(function(t){
      if(!S.types[t] || (ALERT_SUP_ONLY[t] && !c.sup)) return;
      var list;
      if(cache && ALERT_ERP_RULES[t]){
        if(erpKey === null) erpKey = alertErpKey(c) || '';
        var slot = cache[t];
        if(erpKey && slot && slot.key === erpKey) list = slot.list;
        else { list = ALERT_RULES[t](c); if(erpKey) cache[t] = { key: erpKey, list: list }; else delete cache[t]; }
      } else list = ALERT_RULES[t](c);
      // what the card's figures come from, when they are not the cloud's (a copy: what is kept stays as it was)
      list.forEach(function(a){ if(a && !seen[a.id]){ seen[a.id] = 1; var basis = alertBasis(c, t, a); out.push(basis ? Object.assign({}, a, { why: (a.why || []).concat([basis]) }) : a); } });
    });
    return out.sort(function(a, b){ return ALERT_SEV[a.sev] - ALERT_SEV[b.sev] || ALERT_TYPES.indexOf(a.type) - ALERT_TYPES.indexOf(b.type) || erpCmp(a.rep, b.rep); });
  }
  // The next moment an alert may come, go or change its words with the clock alone — no data changed (v126 speed: a
  // 20-second round that brings nothing new draws nothing, so the app looks again at exactly this moment): the next
  // midnight (every day's rule: a follow-up turning overdue, a plan turning missed, the target's working days, the
  // customers' windows, a dismissal ending), the hours set today (no field visit by …, today's backup after …), a client
  // request turning late, a change or a photo waiting longer than the minutes set, another phone's photo a day older, a
  // lost photo or a failed import leaving the list, a snooze ending (input.state). 0: none.
  function alertsNextAt(input){
    var c = alertsCtx(input), now = c.now, d = new Date(now), best = 0, DAY = 86400000;
    var at = function(t){ t = Number(t); if(t > now && (!best || t < best)) best = t; };
    at(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime());
    [c.S.noActivityHour, c.S.backupHour].forEach(function(h){ at(new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).getTime()); });
    var lim = c.responseHours * 3600000;
    c.events.forEach(function(e){ if(e && e.kind === 'issue' && e.type === 'request' && !e.resolvedAt){ var t0 = Date.parse(e.at); if(t0 > 0) at(t0 + lim + 1); } });
    var dv = c.device || {}, mins = c.S.outboxMinutes * 60000;
    (Array.isArray(dv.outbox) ? dv.outbox : []).forEach(function(x){ if(x && x.since > 0) at(x.since + mins); });
    (Array.isArray(dv.photos) ? dv.photos : []).forEach(function(p){
      if(!p) return;
      (Array.isArray(p.own) ? p.own : []).forEach(function(t){ if(Number(t) > 0) at(Number(t) + mins); });
      // another phone's photo: its note's age counts whole days (photoWaitDays), said from PHOTO_STALE_DAYS on
      (Array.isArray(p.othersAt) ? p.othersAt : []).forEach(function(t){ t = Number(t); if(t > 0 && now - t < (ALERT_PHOTO_DAYS + 1) * DAY) at(t + (Math.floor((now - t) / DAY) + 1) * DAY); });
      (Array.isArray(p.lostAt) ? p.lostAt : []).forEach(function(t){ if(Number(t) > 0) at(Number(t) + ALERT_PHOTO_DAYS * DAY + 1); });
    });
    if(dv.erpImport && dv.erpImport.at > 0) at(dv.erpImport.at + 7 * DAY + 1);
    var st = input && input.state && typeof input.state === 'object' ? input.state : {};
    Object.keys(st.snoozed || {}).forEach(function(k){ at(alertUntil(st.snoozed[k])); });
    return best;
  }
  var ALERT_ERP_RULES = { target: true, drop: true };
  // Everything the target and customer rules read — the key of what input.cache keeps for them: the day (their only
  // clock), whose view (the person, the role, REPS, the team list), the screen's date and month format, their limits,
  // the targets, and the state of the sales lines exactly as the kept pass keys it (erpStateKey: each file's id, dates,
  // rows-loaded flag, salesman map and its rows — the array itself and its length —, the returns policy, each clinic's
  // id, name, owner, handover, sharing and class, the account links). null: nothing can be kept (no WeakMap).
  function alertErpKey(c){
    var sk = erpStateKey(c.data);
    if(sk == null) return null;
    var es = c.data.erpSales || {};
    return JSON.stringify([c.today, c.user.name, c.sup, c.reps, c.team, c.fd('2026-01-02'), alertMonth(c, '2026-01'), c.reps.map(c.nm), c.S.targetMinDays, c.S.dropPct, c.S.dropMinKD,
      es.returnPolicy == null ? null : String(es.returnPolicy), c.targets, sk]);
  }
  // Each user's dismiss (for the rest of the day) and snooze (until a time), kept on the device: { dismissed: { id: day
  // | { day, refs } }, snoozed: { id: ms | { until, refs } } }. A dismissal or a snooze covers only what the card listed
  // when it was given (refs: each listed clinic, visit, request or list — alerts review U2): something new of the same
  // kind shows the card again, with everything it lists; a card that lists nothing is covered whole (an earlier app's
  // entries, a day or a time alone, cover the card whole too).
  function alertRefs(a){ return ((a && a.items) || []).map(function(i){ return i && i.ref != null ? String(i.ref) : null; }).filter(function(r){ return r != null; }); }
  function alertCovers(v, a){
    if(!v || typeof v !== 'object' || !Array.isArray(v.refs)) return true;
    var had = v.refs.map(String);
    return alertRefs(a).every(function(r){ return had.indexOf(r) >= 0; });
  }
  function alertDay(v){ return v && typeof v === 'object' ? v.day : v; }
  function alertUntil(v){ return Number(v && typeof v === 'object' ? v.until : v); }
  function alertsVisible(list, state, today, now){
    var st = state && typeof state === 'object' ? state : {}, dis = st.dismissed || {}, sn = st.snoozed || {}, shown = [], hidden = [];
    (list || []).forEach(function(a){
      var dv = erpOwn(dis, a.id) ? dis[a.id] : null, sv = erpOwn(sn, a.id) ? sn[a.id] : null;
      var d = alertDay(dv) === today && alertCovers(dv, a), u = alertUntil(sv), s = u > now && alertCovers(sv, a);
      if(d || s) hidden.push(Object.assign({}, a, { hidden: d ? 'dismissed' : 'snoozed', until: s ? u : null }));
      else shown.push(a);
    });
    return { shown: shown, hidden: hidden };
  }
  // op: 'dismiss' (the rest of today) | 'snooze' (until the start of the day three days on) | 'restore'; refs: what the
  // card lists now (alertRefs). Returns the new state; what has run out is dropped.
  function alertStateNext(state, op, id, today, now, refs){
    var st = state && typeof state === 'object' ? state : {}, dis = Object.create(null), sn = Object.create(null);
    Object.keys(st.dismissed || {}).forEach(function(k){ var v = st.dismissed[k]; if(alertDay(v) === today) dis[k] = v; });
    Object.keys(st.snoozed || {}).forEach(function(k){ var v = st.snoozed[k]; if(alertUntil(v) > now) sn[k] = v; });
    if(id != null){
      id = String(id);
      var R = Array.isArray(refs) ? refs.map(String) : null;
      if(op === 'dismiss') dis[id] = R ? { day: today, refs: R } : today;
      else if(op === 'snooze'){ var u = new Date(addDaysStr(today, ALERT_SNOOZE_DAYS) + 'T00:00:00').getTime(); sn[id] = R ? { until: u, refs: R } : u; delete dis[id]; }
      else if(op === 'restore'){ delete dis[id]; delete sn[id]; }
    }
    return { dismissed: dis, snoozed: sn };
  }

  return {
    uid, localDateStr, todayStr, fmtDate, daysBetween, esc, jsArg, safeUrl, productImg, safeImg, clsKey, numAttr, initials,
    money, groupThousands, slugify, getWeekDates, getMonthDates, isWorkday, workingDaysBetween, followStatus, safeParse,
    csvEscape, orderGross, orderNet, orderTotals,
    computeScoreForVisits, computeRepScore, calcStreak, calendarDayItems, isFieldVisit, fieldVisitsOf, repWasThere, visitWith, isEventVisit, visitLabel, eventCheck, eventVisits, EVENT_MAX_DAYS: EVENT_MAX_DAYS, EVENT_BACK_DAYS: EVENT_BACK_DAYS,
    inRange, filterVisitsByRange, periodBounds, wholeMonthOf, rangeSummary, pctDelta, dormantClinics, missedPlans,
    contactCount, coachInsights,
    erpNum, erpDate, erpDateOrder, parseCsvText, detectErpColumns, parseErpCsv, parseErpPdfText,
    parseErpFile, levenshtein, guessRepMap, normClinicName, isErpChannel,
    matchCustomer, erpRowRep, erpRepOfMatch, erpAccounts, erpLinkPreview, erpBranchCandidates, clinicRepOn, clinicSharedOn, parseDistribution, planDistribution, applyDistributionPlan, dedupeVisits, erpTotals, reconcileErp, clinicCoverage, erpWeeklyTrend, erpRefFromRemarks, returnContext, returnOrigin, applyReturnPolicy,
    parseTargetsFile, readXlsx, parseDsrTargets, normBrand,
    normDoctorName, splitDoctorNames, dedupeDoctors, mergeDoctorLists, merge3Record, mergeDoctorLists3, mergeDayPlans3, mergeRecycleBin, mergeRecycleBin3, mergeKeyed3, recordHash, deviceCopyDiff, mergePhotos3, sameFirstName,
    unionDoctorsById, possibleDuplicateDoctors, cleanDayPlans, clinicDupKey, possibleDuplicateClinics, clinicNameCompare, mergeDoctorPair, distinctPair, fitsBytes, snapshotPayload, fillSnapThumbs, trimTeamThumbs,
    unpackErpRows, erpPeriodsOf, erpRevenueRange, erpMtd, erpMonthLines, erpShare, erpShareKept, erpStateKey, erpClinicIndex, erpRowsIn, erpPrepClinics, erpMatcher, erpCtxOf, erpWinsInRange, monthCustomerSales, centsSplit, clinicsMissingFromBackups, clinicNamesFromTasks, erpAddClinicMoves, lostDoctors, crossInvoices, weeklyReport, weeklyHighlights, weeklyStory, weeklyPages, valuePerPerson, clinicInvoices, orderInvoices, orderFunnel, orderLinesOf, ORDER_INVOICE_DAYS, discountSummary, addDaysStr, arDinar, foldProducts, storyGate, teamSalesLikeForLike, isInternalAccount, monthlyTrend, catalogGaps, productDuplicates, productDuplicatesReport, productNameKey, productGtin, erpProductFacts, productVocab, productLookalikes, productAddCheck, targetOf, kpiScorecard, isGovClinic, KPI_DEFAULTS, KPI_ITEMS, erpAttributedRows, monthAchievement, teamAchievement, dailyDigest,
    monthWorkdays, execDashboard, execWeek, execDrill, planVisitKeys, homeWeeks, homeVisitDays, homeForecastDays, homeKpiMonths,
    visitMonth, visitHome, visitsPartition, visitsAssemble, visitsArchKey, visitsStrayIds, settlePhotoMarks, settlePhotoMark, VISITS_ARCH_PREFIX,
    erpRowsKey, erpSplitForStorage, erpChunkRows, erpChunkKeys, erpAssemble, erpMergeIndex, erpEnforceNoOverlap, ERP_CHUNK_ROWS, ERP_CHUNK_BYTES,
    forecastMonthEnd, returnsAnalysis, returnValue, focAnalysis, isMarketingRow, isFocRow, clinicFamilies, allocateClinicTargets, unitSellPlan, doctorAnalytics, rxGrowth,
    RX_MAX, RX_DEFAULT_TYPES, rxQty, rxTypeList, rxTypeName, rxTypesProblem, visitRxLines, cleanVisitRx, rxSig, rxText, remapVisitDoctors, rxWindows, rxLedger,
    daysToBirthday, DOC_ROLES, DOC_INFLUENCE, DOC_STAGES, doctorRecordCompleteness, clinicDecisionMap, parseContactRows, parseContactWorkbook, parseClinicRepSheet, matchClinicHint, normClinicHint, normPerson, phoneKey, samePerson, dedupeContacts, splitPersonHint, splitPeople, clinicDisplayName, parseDateLoose, matchSpecialty,
    detectClinicColumns, parseClinicRows, focLinesAnnotated,
    matchCatalogProduct, crossSellErpLines, crossSellPlan,
    productMovement, pmNormName,
    cloudInventory, fullBackupFile, BACKUP_SETS, BACKUP_FAMILIES, BACKUP_KIND, BACKUP_FORMAT, utf8Len, utf8Bytes, sha256Hex,
    backupSetOf, backupPartLabel, backupDocInfo, backupInventory, backupCanonical, backupBuilder, verifyBackupFile, backupRanges, backupReadOrder,
    ALERT_TYPES, ALERT_SUP_ONLY, ALERT_DEFAULTS, ALERT_LIMITS, ALERT_PHOTO_DAYS, ALERT_KEY_LABEL, alertSettings, alertsFor, alertsNextAt, alertsVisible, alertStateNext, alertRefs, erpSpanCovered, targetPace, paceOf, requestOpenLate,
    KPI_LIMITS, kpiSettingsCheck
  };
});
