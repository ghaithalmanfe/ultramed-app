const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../www/js/core.js');

// ---------- formatting / small helpers ----------

describe('money', () => {
  test('formats to the fils (3 decimals) and KD suffix', () => {
    assert.equal(core.money(12.5), '12.500 KD');
    assert.equal(core.money(0), '0.000 KD');
  });
  test('treats null/undefined as zero', () => {
    assert.equal(core.money(null), '0.000 KD');
    assert.equal(core.money(undefined), '0.000 KD');
  });
  test('groups thousands, keeps the digits to the fils', () => {
    assert.equal(core.money(12989), '12,989.000 KD');
    assert.equal(core.money(999.9996), '1,000.000 KD');
    assert.equal(core.money(-1234.5), '-1,234.500 KD');
    assert.equal(core.money(1000000), '1,000,000.000 KD');
    assert.equal(core.money(0.07), '0.070 KD');
    assert.equal(core.groupThousands('1234567.891'), '1,234,567.891');
  });
});

describe('esc (HTML escaping)', () => {
  test('escapes all dangerous characters', () => {
    assert.equal(core.esc(`<img src=x onerror="alert('1')">&`),
      '&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;');
  });
  test('handles null/undefined/empty', () => {
    assert.equal(core.esc(null), '');
    assert.equal(core.esc(undefined), '');
    assert.equal(core.esc(''), '');
  });
  test('leaves safe text untouched', () => {
    assert.equal(core.esc('Dr. Ahmed - Salmiya Clinic'), 'Dr. Ahmed - Salmiya Clinic');
  });
  test('keeps a CR as &#13; — an HTML attribute would turn it into a line feed (a name carried in data-* must come back exactly)', () => {
    assert.equal(core.esc('Smile Clinic\r\nFintas'), 'Smile Clinic&#13;\nFintas');
    assert.equal(core.esc('A\rB'), 'A&#13;B');
    assert.equal(core.esc('A\nB\tC'), 'A\nB\tC');
  });
});

describe('safeUrl', () => {
  test('allows http and https', () => {
    assert.equal(core.safeUrl('https://example.com/x'), 'https://example.com/x');
    assert.equal(core.safeUrl('  http://a.b  '), 'http://a.b');
  });
  test('blocks javascript:, data: and everything else', () => {
    assert.equal(core.safeUrl('javascript:alert(1)'), '');
    assert.equal(core.safeUrl('data:text/html;base64,xx'), '');
    assert.equal(core.safeUrl('example.com'), '');
    assert.equal(core.safeUrl(null), '');
  });
});

describe('initials / slugify / uid', () => {
  test('initials takes first letters of first two words', () => {
    assert.equal(core.initials('Mariam Ali'), 'MA');
    assert.equal(core.initials('Renova'), 'R');
    assert.equal(core.initials('a b c'), 'AB');
  });
  test('initials leave a title out, as every avatar writes them (the home screen\'s rule)', () => {
    assert.equal(core.initials('Dr. Ghaith'), 'G');
    assert.equal(core.initials('Dr. Faris Al Sample'), 'FA');
    assert.equal(core.initials('د. غيث'), 'غ');
    assert.equal(core.initials('dr Mariam'), 'M');
    assert.equal(core.initials('Dr.'), 'D');
    assert.equal(core.initials(''), '?');
    assert.equal(core.initials(null), '?');
  });
  test('slugify lowercases and collapses non-alphanumerics', () => {
    assert.equal(core.slugify('Ultra Med  X-2!'), 'ultra-med-x-2-');
  });
  test('uid returns non-empty unique-ish strings', () => {
    const a = core.uid(), b = core.uid();
    assert.ok(a.length > 5);
    assert.notEqual(a, b);
  });
});

// ---------- dates ----------

describe('dates', () => {
  test('localDateStr pads month and day', () => {
    assert.equal(core.localDateStr(new Date(2026, 0, 5)), '2026-01-05');
    assert.equal(core.localDateStr(new Date(2026, 11, 31)), '2026-12-31');
  });
  test('todayStr uses the LOCAL calendar date (UTC bug regression)', () => {
    // Computed two ways around the call so the test can't flake at midnight.
    const before = core.localDateStr(new Date());
    const today = core.todayStr();
    const after = core.localDateStr(new Date());
    assert.ok([before, after].includes(today),
      `todayStr()=${today} should match the local date (${before}/${after}), not the UTC date`);
  });
  test('daysBetween counts calendar days', () => {
    assert.equal(core.daysBetween('2026-08-01', '2026-08-07'), 6);
    assert.equal(core.daysBetween('2026-08-07', '2026-08-01'), -6);
    assert.equal(core.daysBetween('2026-08-07', '2026-08-07'), 0);
    // across a month boundary and a leap day
    assert.equal(core.daysBetween('2024-02-28', '2024-03-01'), 2);
  });
  test('getWeekDates returns Sunday-to-Saturday containing the anchor', () => {
    const week = core.getWeekDates('2026-08-05'); // a Wednesday
    assert.equal(week.length, 7);
    assert.equal(week[0], '2026-08-02'); // Sunday
    assert.equal(week[6], '2026-08-08'); // Saturday
    assert.ok(week.includes('2026-08-05'));
  });
  test('getMonthDates handles leap February and month lengths', () => {
    const feb24 = core.getMonthDates('2024-02-10');
    assert.equal(feb24.length, 29);
    assert.equal(feb24[0], '2024-02-01');
    assert.equal(feb24[28], '2024-02-29');
    assert.equal(core.getMonthDates('2026-02-01').length, 28);
    assert.equal(core.getMonthDates('2026-08-15').length, 31);
  });
});

describe('followStatus', () => {
  const today = '2026-08-07';
  test('classifies overdue / today / upcoming / none', () => {
    assert.equal(core.followStatus('2026-08-01', today), 'overdue');
    assert.equal(core.followStatus('2026-08-07', today), 'today');
    assert.equal(core.followStatus('2026-08-08', today), 'upcoming');
    assert.equal(core.followStatus(null, today), 'none');
    assert.equal(core.followStatus('', today), 'none');
  });
});

// ---------- persistence ----------

describe('safeParse', () => {
  test('parses valid JSON', () => {
    assert.deepEqual(core.safeParse('[1,2]', []), [1, 2]);
    assert.deepEqual(core.safeParse('{"a":1}', {}), { a: 1 });
  });
  test('returns the fallback for corrupt JSON instead of throwing', () => {
    assert.deepEqual(core.safeParse('{broken', ['fallback']), ['fallback']);
    assert.equal(core.safeParse('', null), null);
  });
  test('returns the fallback for missing values', () => {
    assert.equal(core.safeParse(null, 'x'), 'x');
    assert.equal(core.safeParse(undefined, 'x'), 'x');
  });
  test('leaves out "__proto__" keys (v129, C3) — but the ERP links keep an account of that name when asked', () => {
    const t = '{"__proto__":{"polluted":1},"visits":{"__proto__":2,"a":3}}';
    const d = core.safeParse(t, null);
    assert.deepEqual(Object.keys(d), ['visits']); assert.deepEqual(Object.keys(d.visits), ['a']); assert.equal(({}).polluted, undefined);
    const m = core.safeParse('{"__proto__":"al2","Orion":"al1"}', null, true);
    assert.ok(Object.prototype.hasOwnProperty.call(m, '__proto__') && m.Orion === 'al1' && Object.getPrototypeOf(m) === Object.prototype);
  });
});

// ---------- CSV ----------

describe('csvEscape', () => {
  test('plain values pass through', () => {
    assert.equal(core.csvEscape('hello'), 'hello');
    assert.equal(core.csvEscape(12.5), '12.5');
  });
  test('null/undefined become empty', () => {
    assert.equal(core.csvEscape(null), '');
    assert.equal(core.csvEscape(undefined), '');
  });
  test('quotes values containing commas, quotes, newlines', () => {
    assert.equal(core.csvEscape('a,b'), '"a,b"');
    assert.equal(core.csvEscape('say "hi"'), '"say ""hi"""');
    assert.equal(core.csvEscape('line1\nline2'), '"line1\nline2"');
  });
  test('neutralizes spreadsheet formula injection', () => {
    assert.equal(core.csvEscape('=CMD()'), "'=CMD()");
    assert.equal(core.csvEscape('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(core.csvEscape('=1+1,x'), '"\'=1+1,x"');
    assert.equal(core.csvEscape('+cmd|payload'), "'+cmd|payload");
  });
  test('leaves plain signed numbers (e.g. phone numbers) untouched', () => {
    assert.equal(core.csvEscape('+96512345678'), '+96512345678');
    assert.equal(core.csvEscape('-5.5'), '-5.5');
  });
  // v129, the security audit's C8: a stored TAB or CR split a value into a new cell or row of a paste, and that cell —
  // "=2+3" — was evaluated by the spreadsheet (the guard looked only at the value's first character)
  test('a TAB, CR, VT or FF inside a value can never add a cell or a row', () => {
    assert.equal(core.csvEscape('Alpha Clinic\t=2+3\t'), 'Alpha Clinic =2+3 ');
    assert.equal(core.csvEscape('Beta Clinic\r=2+3'), 'Beta Clinic =2+3');
    assert.equal(core.csvEscape('a\vb\fc'), 'a b c');
  });
  test('a formula after leading spaces, a TAB, or at the start of any line inside the value is neutralized', () => {
    assert.equal(core.csvEscape('\t=1+1\t'), "' =1+1 ");
    assert.equal(core.csvEscape('  @SUM(A1)'), "'  @SUM(A1)");
    assert.equal(core.csvEscape('note\n=2+3'), '"note\n\'=2+3"');
    assert.equal(core.csvEscape('note\n-5'), '"note\n-5"');
    for(const p of ['x\t=CMD()', '\r@SUM(1)', 'a\n+cmd|x', ' =1', '\t\t-HYPERLINK("x")']){
      const out = core.csvEscape(p);
      assert.ok(!/[\t\r\v\f]/.test(out), JSON.stringify(out));
      const body = out[0] === '"' ? out.slice(1, -1).replace(/""/g, '"') : out;
      body.split('\n').forEach(line => assert.ok(!/^\s*[=@+-]/.test(line) || /^\s*[+-]\d+(\.\d+)?\s*$/.test(line), JSON.stringify([p, out])));
    }
  });
});

// ---------- order math ----------

const PRODUCTS = [
  { id: 'p1', name: 'Gel A', price: 2.5 },
  { id: 'p2', name: 'Cream B', price: 10 },
  { id: 'p3', name: 'Sample C', price: null }, // price not set
  { id: 'p4', _key: 'k4', name: 'Serum D', price: 4 },
];

describe('orderGross / orderNet', () => {
  test('sums price x quantity', () => {
    const o = { qty: { p1: 2, p2: 1 }, discountPct: 0 };
    assert.equal(core.orderGross(o, PRODUCTS), 15);
    assert.equal(core.orderNet(o, PRODUCTS), 15);
  });
  test('ignores products with no price and unknown products', () => {
    const o = { qty: { p1: 1, p3: 5, ghost: 9 }, discountPct: 0 };
    assert.equal(core.orderGross(o, PRODUCTS), 2.5);
  });
  test('applies percentage discount, rounded to the fils', () => {
    const o = { qty: { p2: 1 }, discountPct: 15 };
    assert.equal(core.orderNet(o, PRODUCTS), 8.5);
    const o2 = { qty: { p1: 1 }, discountPct: 33 };
    assert.equal(core.orderNet(o2, PRODUCTS), 1.675);   // 1.67 in the two-decimal days: 5 fils lost
  });
  test('handles 100% discount and missing discountPct', () => {
    assert.equal(core.orderNet({ qty: { p2: 2 }, discountPct: 100 }, PRODUCTS), 0);
    assert.equal(core.orderNet({ qty: { p2: 2 } }, PRODUCTS), 20);
  });
  test('empty order totals zero', () => {
    assert.equal(core.orderGross({ qty: {} }, PRODUCTS), 0);
    assert.equal(core.orderNet({ qty: {} }, PRODUCTS), 0);
  });
});

describe('orderTotals (standalone orders)', () => {
  test('returns rounded gross, discount and net', () => {
    const t = core.orderTotals({ p1: 3, p2: 1 }, 10, PRODUCTS); // gross 17.5
    assert.deepEqual(t, { gross: 17.5, disc: 1.75, net: 15.75 });
  });
  test('no discount', () => {
    assert.deepEqual(core.orderTotals({ p2: 2 }, 0, PRODUCTS), { gross: 20, disc: 0, net: 20 });
  });
  test('finds products by _key like the app does', () => {
    const t = core.orderTotals({ k4: 2 }, 0, PRODUCTS);
    assert.equal(t.gross, 8);
  });
  test('rounding stays consistent: disc + net equals gross to the fils', () => {
    const t = core.orderTotals({ p1: 1 }, 33, PRODUCTS); // 2.5 gross
    assert.equal(Math.round((t.disc + t.net) * 100) / 100, t.gross);
  });
});

// ---------- rep scoring ----------

const CLINICS = [
  { id: 'c1', rep: 'Mariam', cls: 'A', nextFollowUp: '2026-08-01' }, // overdue
  { id: 'c2', rep: 'Mariam', cls: 'B', nextFollowUp: '2026-08-20' },
  { id: 'c3', rep: 'Mariam', cls: 'C', nextFollowUp: null },
  { id: 'c4', rep: 'Mariam', cls: 'Closed', nextFollowUp: '2026-01-01' }, // ignored
  { id: 'c5', rep: 'Renova', cls: 'A', nextFollowUp: null },
];
const VISITS = [
  { rep: 'Mariam', clinicId: 'c1', orderTaken: true, orderTotal: 100 },
  { rep: 'Mariam', clinicId: 'c1', orderTaken: false },
  { rep: 'Mariam', clinicId: 'c3', orderTaken: true, orderTotal: 50.5 },
  { rep: 'Renova', clinicId: 'c5', orderTaken: false },
];
const TASKS = [
  { rep: 'Mariam', done: true },
  { rep: 'Mariam', done: false },
  { rep: 'Renova', done: false },
];

describe('computeScoreForVisits', () => {
  test('computes visits, orders, revenue, coverage and priority coverage', () => {
    const s = core.computeScoreForVisits('Mariam', VISITS, CLINICS);
    assert.equal(s.visits, 3);
    assert.equal(s.orders, 2);
    assert.equal(s.revenue, 150.5);
    assert.equal(s.conversion, 67); // 2/3 rounded
    assert.equal(s.assignedCount, 3); // Closed clinic excluded
    assert.equal(s.covered, 2); // c1, c3
    assert.equal(s.coveragePct, 67);
    assert.equal(s.priorityAssignedCount, 2); // A + B
    assert.equal(s.priorityCovered, 1); // only c1
    assert.equal(s.priorityPct, 50);
  });
  test('coverage counts her own clinics only: a colleague\'s or a closed clinic visited never makes it more than 100 %', () => {
    const s = core.computeScoreForVisits('Mariam', ['c1', 'c2', 'c3', 'c4', 'c5'].map(clinicId => ({ rep: 'Mariam', clinicId })), CLINICS);
    assert.deepEqual([s.covered, s.assignedCount, s.coveragePct], [3, 3, 100]);
  });
  test('a rep with no visits and no clinics gets zeros, not NaN', () => {
    const s = core.computeScoreForVisits('Nobody', VISITS, CLINICS);
    assert.equal(s.visits, 0);
    assert.equal(s.conversion, 0);
    assert.equal(s.coveragePct, 0);
    assert.equal(s.priorityPct, 0);
  });
  test('phone calls and remote orders never count as field visits', () => {
    const vs = [
      { rep: 'Mariam', clinicId: 'c1', orderTaken: false },                 // field visit
      { rep: 'Mariam', clinicId: 'c1', callOnly: true, channel: 'call' },   // phone call
      { rep: 'Mariam', clinicId: 'c3', orderOnly: true, orderTaken: true, orderTotal: 40 }, // remote order
    ];
    const s = core.computeScoreForVisits('Mariam', vs, CLINICS);
    assert.equal(s.visits, 1);          // only the field visit
    assert.equal(s.calls, 1);
    assert.equal(s.remoteOrders, 1);
    assert.equal(s.orders, 1);          // the remote order still counts as an order
    assert.equal(s.revenue, 40);        // and its revenue is kept
    assert.equal(s.conversion, 0);      // the one field visit closed no order
  });
  test('a joint visit is credited to BOTH reps but its revenue is not double-counted', () => {
    const vs = [
      { rep: 'Mariam', withRep: 'Renova', clinicId: 'c1', orderTaken: true, orderTotal: 200 },
    ];
    const m = core.computeScoreForVisits('Mariam', vs, CLINICS);
    const r = core.computeScoreForVisits('Renova', vs, CLINICS);
    assert.equal(m.visits, 1);          // lead
    assert.equal(r.visits, 1);          // colleague also gets the visit
    assert.equal(m.revenue, 200);       // money stays with the lead
    assert.equal(r.revenue, 0);         // colleague does not double-count it
  });
  test('an accidental duplicate visit is counted once', () => {
    const dup = { rep: 'Mariam', clinicId: 'c1', date: '2026-08-10', orderTaken: false, notes: 'intro' };
    const s = core.computeScoreForVisits('Mariam', [dup, { ...dup }], CLINICS);
    assert.equal(s.visits, 1);
  });
});

describe('computeRepScore', () => {
  test('adds overdue follow-ups and task completion', () => {
    const s = core.computeRepScore('Mariam', { visits: VISITS, clinics: CLINICS, tasks: TASKS, today: '2026-08-07' });
    assert.equal(s.rep, 'Mariam');
    assert.equal(s.overdue, 1); // c1 overdue; c4 is Closed so ignored
    assert.equal(s.tasksTotal, 2);
    assert.equal(s.tasksDone, 1);
    assert.equal(s.taskPct, 50);
    assert.equal(s.visits, 3); // score fields carried through
  });
  test('rep with no tasks gets 0% not NaN', () => {
    const s = core.computeRepScore('Nobody', { visits: [], clinics: [], tasks: [], today: '2026-08-07' });
    assert.equal(s.taskPct, 0);
    assert.equal(s.overdue, 0);
  });
});

describe('calendarDayItems', () => {
  const DATA = {
    dayPlans: {
      '2026-08-10': {
        Mariam: [{ id: 'c1', note: 'bring samples' }, 'c2'], // legacy bare-string entry
        Renova: [{ id: 'c5', note: '' }],
      },
    },
    visits: [
      { rep: 'Mariam', clinicId: 'c1', date: '2026-08-10', orderTaken: true, orderTotal: 40 },
      { rep: 'Renova', clinicId: 'c5', date: '2026-08-11' },
    ],
    clinics: [
      { id: 'c1', rep: 'Mariam', cls: 'A', nextFollowUp: '2026-08-10' },
      { id: 'c9', rep: 'Mariam', cls: 'Closed', nextFollowUp: '2026-08-10' }, // closed → hidden
      { id: 'c5', rep: 'Renova', cls: 'B', nextFollowUp: '2026-08-12' },
    ],
    tasks: [
      { id: 't1', rep: 'Mariam', dueDate: '2026-08-10', done: false, text: 'call back' },
      { id: 't2', rep: 'Mariam', dueDate: '2026-08-10', done: true, text: 'done already' },
      { id: 't3', rep: 'Team', dueDate: '2026-08-10', done: false, text: 'team task' },
    ],
    events: [
      { id: 'e1', title: 'Dental conf', date: '2026-08-10', rep: 'all' },
      { id: 'e2', title: 'Renova 1:1', date: '2026-08-10', rep: 'Renova' },
    ],
  };
  test('aggregates everything for a day with rep=all', () => {
    const r = core.calendarDayItems('2026-08-10', 'all', DATA);
    assert.equal(r.planned.length, 3);
    assert.equal(r.visits.length, 1);
    assert.equal(r.followUps.length, 1); // closed clinic excluded
    assert.equal(r.tasks.length, 2); // done task excluded
    assert.equal(r.events.length, 2);
    assert.equal(r.total, 9);
  });
  test('filters by rep, keeping whole-team items visible', () => {
    const r = core.calendarDayItems('2026-08-10', 'Mariam', DATA);
    assert.equal(r.planned.length, 2);
    assert.deepEqual(r.planned.map(p => p.clinicId), ['c1', 'c2']);
    assert.equal(r.planned[1].note, ''); // legacy string entry normalized
    assert.equal(r.visits.length, 1);
    assert.equal(r.followUps.length, 1);
    assert.equal(r.tasks.length, 2); // own + Team task
    assert.equal(r.events.length, 1); // team-wide event only, not Renova's
    assert.equal(r.events[0].id, 'e1');
  });
  test('an empty day returns zero total, not errors', () => {
    const r = core.calendarDayItems('2026-08-20', 'all', DATA);
    assert.equal(r.total, 0);
  });
  test('tolerates missing collections', () => {
    const r = core.calendarDayItems('2026-08-10', 'all', {});
    assert.equal(r.total, 0);
  });
});

describe('inRange / filterVisitsByRange', () => {
  test('inclusive on both ends, lexicographic-safe', () => {
    assert.equal(core.inRange('2026-08-05', '2026-08-01', '2026-08-10'), true);
    assert.equal(core.inRange('2026-08-01', '2026-08-01', '2026-08-10'), true);
    assert.equal(core.inRange('2026-08-10', '2026-08-01', '2026-08-10'), true);
    assert.equal(core.inRange('2026-07-31', '2026-08-01', '2026-08-10'), false);
    assert.equal(core.inRange('2026-08-11', '2026-08-01', '2026-08-10'), false);
  });
  test('open-ended bounds: null from or to means unbounded', () => {
    assert.equal(core.inRange('2020-01-01', null, '2026-08-10'), true);
    assert.equal(core.inRange('2030-01-01', '2026-08-01', null), true);
    assert.equal(core.inRange('', '2026-08-01', null), false); // missing date never matches
  });
  test('filterVisitsByRange keeps only in-range visits', () => {
    const vs = [{ date: '2026-08-01' }, { date: '2026-08-05' }, { date: '2026-08-20' }];
    assert.deepEqual(core.filterVisitsByRange(vs, '2026-08-02', '2026-08-10').map(v => v.date), ['2026-08-05']);
    assert.equal(core.filterVisitsByRange(vs, null, null).length, 3);
  });
});

describe('rangeSummary', () => {
  const DATA = {
    visits: [
      { rep: 'Mariam', clinicId: 'c1', date: '2026-08-03', orderTaken: true, orderTotal: 100, orderDiscount: 5, doctorIds: ['d1', 'd2'] },
      { rep: 'Mariam', clinicId: 'c2', date: '2026-08-04' },
      { rep: 'Mariam', clinicId: 'c1', date: '2026-08-05', callOnly: true, contactName: 'Dr. Sara' },
      { rep: 'Renova', clinicId: 'c5', date: '2026-08-05', orderTaken: true, orderTotal: 50, doctorId: 'd9' },
      { rep: 'Renova', clinicId: 'c5', date: '2026-08-20', orderTaken: true, orderTotal: 999 }, // outside range
    ],
    clinics: [
      { id: 'c1', rep: 'Mariam', cls: 'A', nextFollowUp: '2026-08-06' },
      { id: 'c5', rep: 'Renova', cls: 'B', nextFollowUp: '2026-09-01' }, // outside range
      { id: 'c9', rep: 'Mariam', cls: 'Closed', nextFollowUp: '2026-08-06' }, // closed → excluded
    ],
    tasks: [
      { rep: 'Mariam', done: false, dueDate: '2026-08-04', text: 'x' },
      { rep: 'Mariam', done: true, dueDate: '2026-08-04', text: 'done' },
    ],
    events: [
      { id: 'e1', title: 'Conf', date: '2026-08-05', rep: 'all' },
      { id: 'e2', title: 'Later', date: '2026-09-09', rep: 'all' },
    ],
    dayPlans: {
      '2026-08-03': { Mariam: [{ id: 'c1', note: '' }, { id: 'c2', note: '' }] },
      '2026-08-25': { Mariam: [{ id: 'c1', note: '' }] }, // outside range
    },
  };
  test('aggregates a whole-team range correctly', () => {
    const s = core.rangeSummary('2026-08-01', '2026-08-07', 'all', DATA);
    assert.equal(s.totalActivity, 4);
    assert.equal(s.fieldVisits, 3); // call excluded
    assert.equal(s.calls, 1);
    assert.equal(s.orders, 2);
    assert.equal(s.revenue, 150);
    assert.equal(s.discount, 5);
    assert.equal(s.clinicsCovered, 3); // c1, c2, c5
    assert.equal(s.conversion, 67); // 2 orders / 3 field visits
    assert.equal(s.planned, 2);
    assert.equal(s.events, 1);
    assert.equal(s.followUpsDue, 1); // closed clinic excluded
    assert.equal(s.tasksDue, 1); // done task excluded
    assert.equal(s.perRep.length, 2);
    assert.equal(s.perRep[0].rep, 'Mariam'); // sorted by revenue desc
    assert.equal(s.contacts, 3); // seen = met on a field visit, as in the scorecard: 2 doctors + 1 doctor (the phone contact is a call)
    assert.equal(s.perRep.find(r => r.rep === 'Mariam').contacts, 2);
    assert.equal(s.perRep.find(r => r.rep === 'Renova').contacts, 1);
  });
  test('filters by a single rep', () => {
    const s = core.rangeSummary('2026-08-01', '2026-08-07', 'Renova', DATA);
    assert.equal(s.totalActivity, 1);
    assert.equal(s.contacts, 1);
    assert.equal(s.revenue, 50);
    assert.equal(s.events, 1); // team-wide event still visible
    assert.equal(s.planned, 0);
  });
  test('empty range returns zeros, not NaN', () => {
    const s = core.rangeSummary('2025-01-01', '2025-01-31', 'all', DATA);
    assert.equal(s.totalActivity, 0);
    assert.equal(s.conversion, 0);
    assert.equal(s.perRep.length, 0);
  });
});

describe('contactCount', () => {
  test('multi-doctor visit counts every doctor seen', () => {
    assert.equal(core.contactCount({ doctorIds: ['d1', 'd2', 'd3'] }), 3);
  });
  test('doctorIds wins over legacy doctorId when both exist', () => {
    assert.equal(core.contactCount({ doctorIds: ['d1', 'd2'], doctorId: 'd1' }), 2);
  });
  test('legacy single-doctor visit counts as one contact', () => {
    assert.equal(core.contactCount({ doctorId: 'd1' }), 1);
  });
  test('an empty doctorIds array falls back to legacy doctorId', () => {
    assert.equal(core.contactCount({ doctorIds: [], doctorId: 'd1' }), 1);
  });
  test('a phone call with a named contact counts as one contact', () => {
    assert.equal(core.contactCount({ callOnly: true, contactName: 'Dr. Sara' }), 1);
  });
  test('a visit with nobody recorded counts zero contacts', () => {
    assert.equal(core.contactCount({}), 0);
    assert.equal(core.contactCount({ callOnly: true }), 0);
  });
});

describe('missedPlans', () => {
  const today = '2026-08-07';
  const dayPlans = {
    '2026-08-04': { Mariam: [{ id: 'c1', note: 'samples' }, 'c2'], Renova: [{ id: 'c5', note: '' }] },
    '2026-08-07': { Mariam: [{ id: 'c3', note: '' }] },   // today → not missed yet
    '2026-08-20': { Mariam: [{ id: 'c4', note: '' }] },   // future → not missed
    '2026-07-01': { Mariam: [{ id: 'c9', note: '' }] },   // older than 14 days → ignored
  };
  const visits = [
    { rep: 'Mariam', clinicId: 'c1', date: '2026-08-04' }, // done as planned
    { rep: 'Renova', clinicId: 'c5', date: '2026-08-05' }, // done, but a day late → still missed for the 4th
  ];
  test('finds planned entries with no matching same-day visit', () => {
    const list = core.missedPlans(dayPlans, visits, today, { daysBack: 14 });
    assert.deepEqual(list.map(m => m.rep + ':' + m.clinicId), ['Mariam:c2', 'Renova:c5']);
    assert.equal(list[0].date, '2026-08-04');
    assert.equal(list[0].note, ''); // legacy string entry normalized
  });
  test('today, future, and too-old plans are excluded', () => {
    const list = core.missedPlans(dayPlans, visits, today, { daysBack: 14 });
    assert.ok(!list.some(m => ['c3', 'c4', 'c9'].includes(m.clinicId)));
  });
  test('empty inputs are safe', () => {
    assert.deepEqual(core.missedPlans({}, [], today, {}), []);
    assert.deepEqual(core.missedPlans(null, null, today, null), []);
  });
});

describe('calendarDayItems joint visits', () => {
  test('a joint visit appears for both participants', () => {
    const data = {
      visits: [{ rep: 'Mariam', withRep: 'Renova', clinicId: 'c1', date: '2026-08-10' }],
      clinics: [], tasks: [], events: [], dayPlans: {},
    };
    assert.equal(core.calendarDayItems('2026-08-10', 'Mariam', data).visits.length, 1);
    assert.equal(core.calendarDayItems('2026-08-10', 'Renova', data).visits.length, 1);
    assert.equal(core.calendarDayItems('2026-08-10', 'Nobody', data).visits.length, 0);
  });
});

describe('pctDelta', () => {
  test('normal percentage changes', () => {
    assert.equal(core.pctDelta(150, 100), 50);
    assert.equal(core.pctDelta(75, 100), -25);
    assert.equal(core.pctDelta(100, 100), 0);
  });
  test('zero baseline never divides by zero', () => {
    assert.equal(core.pctDelta(50, 0), 100);
    assert.equal(core.pctDelta(0, 0), 0);
  });
});

describe('productImg', () => {
  test('a link or one of the app\'s own pictures, nothing else', () => {
    assert.equal(core.productImg('https://x.test/a.jpg'), 'https://x.test/a.jpg');
    assert.equal(core.productImg('img/deck/p/intensiv-ortho-strips.jpg'), 'img/deck/p/intensiv-ortho-strips.jpg');
    ['javascript:alert(1)', 'img/deck/p/../../x.jpg', 'img/deck/p/a.svg', 'img/deck/p/a.jpg" onerror="x', 'data:text/html,x', '', null].forEach(u => assert.equal(core.productImg(u), '', String(u)));
  });
});
describe('dormantClinics', () => {
  const CLINICS = [
    { id: 'c1', name: 'Alpha', rep: 'Mariam', cls: 'A' },
    { id: 'c2', name: 'Beta', rep: 'Mariam', cls: 'B' },
    { id: 'c3', name: 'Gamma', rep: 'Renova', cls: 'C' },     // C class → not priority
    { id: 'c4', name: 'Delta', rep: 'Renova', cls: 'A' },
    { id: 'c5', name: 'Closed1', rep: 'Mariam', cls: 'Closed' }, // closed → excluded
  ];
  const VISITS = [
    { clinicId: 'c1', date: '2026-06-01' }, // 67 days before "today"
    { clinicId: 'c1', date: '2026-08-05' }, // most recent visit wins → fresh
    { clinicId: 'c2', date: '2026-06-20' }, // 48 days → dormant
    { clinicId: 'c3', date: '2026-01-01' }, // dormant but class C → excluded
  ];
  const today = '2026-08-07';
  test('finds quiet priority clinics, never-visited first', () => {
    const list = core.dormantClinics(CLINICS, VISITS, today, { days: 30 });
    assert.deepEqual(list.map(c => c.id), ['c4', 'c2']); // c4 never visited → first
    assert.equal(list[0].lastVisit, null);
    assert.equal(list[0].daysSince, null);
    assert.equal(list[1].daysSince, 48);
  });
  test('a recent visit resets the clock', () => {
    const list = core.dormantClinics(CLINICS, VISITS, today, { days: 30 });
    assert.ok(!list.some(c => c.id === 'c1')); // visited 2 days ago
  });
  test('threshold is configurable', () => {
    const list = core.dormantClinics(CLINICS, VISITS, today, { days: 60 });
    assert.deepEqual(list.map(c => c.id), ['c4']); // 48-day c2 no longer counts
  });
  test('closed and non-priority clinics never appear', () => {
    const list = core.dormantClinics(CLINICS, [], today, { days: 30 });
    assert.ok(!list.some(c => c.id === 'c3' || c.id === 'c5'));
    assert.equal(list.length, 3); // c1, c2, c4 all never-visited
  });
});

describe('calcStreak', () => {
  const today = '2026-08-07';
  test('counts consecutive days ending today', () => {
    assert.equal(core.calcStreak(['2026-08-07', '2026-08-06', '2026-08-05'], today), 3);
  });
  test("today not yet logged doesn't break yesterday's streak", () => {
    assert.equal(core.calcStreak(['2026-08-06', '2026-08-05'], today), 2);
  });
  test('a gap ends the streak', () => {
    assert.equal(core.calcStreak(['2026-08-07', '2026-08-05', '2026-08-04'], today), 1);
  });
  test('streak broken more than one day ago counts as zero', () => {
    assert.equal(core.calcStreak(['2026-08-04', '2026-08-03'], today), 0);
  });
  test('no visits means no streak', () => {
    assert.equal(core.calcStreak([], today), 0);
  });
  test('streak counting crosses month boundaries', () => {
    assert.equal(core.calcStreak(['2026-08-01', '2026-07-31', '2026-07-30'], '2026-08-01'), 3);
  });
});

describe('coachInsights', () => {
  const today = '2026-08-12';
  const range = { from: '2026-08-01', to: '2026-08-12' };
  // Mariam: 6 field visits, 1 order, 0 contacts, 4 fruitless visits to c3.
  // Renova: 6 field visits, 5 orders (500 KD, all at c5), a doctor met each time.
  const DATA = {
    clinics: [
      { id: 'c1', name: 'Alpha Dental', rep: 'Mariam', cls: 'A', nextFollowUp: '2026-08-05' }, // overdue
      { id: 'c2', name: 'Beta Clinic', rep: 'Renova', cls: 'B' },                              // never visited → dormant
      { id: 'c3', name: 'Gamma Center', rep: 'Mariam', cls: 'C' },
      { id: 'c5', name: 'Delta Smiles', rep: 'Renova', cls: 'B' },
    ],
    visits: [
      { rep: 'Mariam', clinicId: 'c3', date: '2026-08-03' },
      { rep: 'Mariam', clinicId: 'c3', date: '2026-08-04' },
      { rep: 'Mariam', clinicId: 'c3', date: '2026-08-05' },
      { rep: 'Mariam', clinicId: 'c3', date: '2026-08-06' },
      { rep: 'Mariam', clinicId: 'c1', date: '2026-08-07' },
      { rep: 'Mariam', clinicId: 'c1', date: '2026-08-10', orderTaken: true, orderTotal: 100 },
      { rep: 'Renova', clinicId: 'c5', date: '2026-08-03', orderTaken: true, orderTotal: 100, doctorId: 'd1' },
      { rep: 'Renova', clinicId: 'c5', date: '2026-08-04', orderTaken: true, orderTotal: 100, doctorId: 'd1' },
      { rep: 'Renova', clinicId: 'c5', date: '2026-08-05', orderTaken: true, orderTotal: 100, doctorId: 'd1' },
      { rep: 'Renova', clinicId: 'c5', date: '2026-08-06', orderTaken: true, orderTotal: 100, doctorId: 'd1' },
      { rep: 'Renova', clinicId: 'c5', date: '2026-08-07', orderTaken: true, orderTotal: 100, doctorId: 'd1' },
      { rep: 'Renova', clinicId: 'c5', date: '2026-08-10', doctorId: 'd1' },
    ],
    targets: { Mariam: { revenue: 1000 }, Renova: { revenue: 400 } },
    erpMtd: { Mariam: { amount: 100, asOf: '2026-08-10', covered: '2026-08-10' }, Renova: { amount: 500, asOf: '2026-08-10', covered: '2026-08-10' } },
    dayPlans: { '2026-08-10': { Mariam: [{ id: 'c9', note: '' }] } },
  };
  const teamOpts = { ...range, today, repFilter: 'all', ...DATA };

  test('flags the whole playbook on the team view', () => {
    const keys = core.coachInsights(teamOpts).map(i => i.key);
    ['followups', 'dormant', 'missed', 'target-Mariam', 'stuck', 'concentration', 'jointcoach', 'contacts']
      .forEach(k => assert.ok(keys.includes(k), 'missing ' + k));
  });
  test('urgent items always come before watch and good items', () => {
    const out = core.coachInsights(teamOpts);
    const rank = { act: 0, watch: 1, good: 2 };
    for(let i = 1; i < out.length; i++) assert.ok(rank[out[i].level] >= rank[out[i - 1].level]);
  });
  test('a rep behind the monthly target is an act item with the daily rate', () => {
    const t = core.coachInsights(teamOpts).find(i => i.key === 'target-Mariam');
    assert.equal(t.level, 'act');
    assert.match(t.detail, /KD\/day/);
  });
  test('a rep past the monthly target is celebrated', () => {
    const t = core.coachInsights(teamOpts).find(i => i.key === 'target-Renova');
    assert.equal(t.level, 'good');
    assert.equal(t.icon, '🏆');
  });
  test('the joint-visit pairing names coach and trainee correctly', () => {
    const j = core.coachInsights(teamOpts).find(i => i.key === 'jointcoach');
    assert.ok(j.detail.indexOf('Renova watches') === -1); // Renova is the top rep here
    assert.match(j.detail, /Mariam watches how Renova/);
  });
  test('filtering to one rep drops the other rep and team-only insights', () => {
    const out = core.coachInsights({ ...teamOpts, repFilter: 'Mariam' });
    const keys = out.map(i => i.key);
    assert.ok(keys.includes('conversion')); // 1 order / 6 visits = 17% < 30%
    assert.equal(out.find(i => i.key === 'conversion').level, 'act');
    assert.ok(!keys.includes('jointcoach'));
    assert.ok(!keys.includes('target-Renova'));
  });
  test('quiet data still returns one reassuring insight', () => {
    const out = core.coachInsights({ from: null, to: null, today, repFilter: 'all',
      visits: [], clinics: [], targets: {}, dayPlans: {} });
    assert.equal(out.length, 1);
    assert.equal(out[0].key, 'allgood');
    assert.equal(out[0].level, 'good');
  });
});

// ---------- ERP import & reconciliation ----------

describe('ERP parsing helpers', () => {
  test('erpNum handles ERP number formats', () => {
    assert.equal(core.erpNum('1,234.500'), 1234.5);
    assert.equal(core.erpNum('(6.763-)'), -6.763);
    assert.equal(core.erpNum('(1.00-)'), -1);
    assert.equal(core.erpNum('98.700'), 98.7);
    assert.equal(core.erpNum(''), 0);
    assert.equal(core.erpNum('abc'), 0);
  });
  test('erpDate normalizes dd-mm-yyyy and passes ISO through', () => {
    assert.equal(core.erpDate('01-08-2026'), '2026-08-01');
    assert.equal(core.erpDate('1/8/2026'), '2026-08-01');
    assert.equal(core.erpDate('2026-08-13'), '2026-08-13');
    assert.equal(core.erpDate('nonsense'), null);
  });
  test('parseCsvText honors quoted commas and newlines', () => {
    const rows = core.parseCsvText('a,"b,c","line1\nline2"\nd,e,f');
    assert.deepEqual(rows[0], ['a', 'b,c', 'line1\nline2']);
    assert.deepEqual(rows[1], ['d', 'e', 'f']);
  });
});

describe('parseErpCsv', () => {
  const CSV = [
    'Some Report Title,,,,,,,,,,',
    'Date,Invoice#,Product,Quantity,Sales Gross,Name,Sales Return Amount,Net Sales,Brand,Customer,Class',
    '01-08-2026,SINV5029,Waterpik Cordless Plus BLACK,1.00,40.000,Ranova Sample Person,0.000,32.000,WATERPIK,Sample Pay,Online Customers',
    '01-08-2026,SINV5032,Mini Flosser INT,10.00,24.000,Mr. Other Salesman,0.000,14.400,TEPE,"Sample General Trading Company W.L.L",Hypermarkets and Supermarkets',
    '13-08-2026,SRT9253,Pap+ Toothpaste,(1.00-),0.000,Mr. Other Salesman,9.000,(8.100-),Hismile,"Sample Trading & Contracting Co. W.L.L",Hypermarkets and Supermarkets',
    ',,,,,,,,,,',
  ].join('\n');
  test('detects the header row and parses data rows', () => {
    const res = core.parseErpCsv(CSV);
    assert.equal(res.error, null);
    assert.equal(res.rows.length, 3);
    const [a, , c] = res.rows;
    assert.equal(a.date, '2026-08-01');
    assert.equal(a.doc, 'SINV5029');
    assert.equal(a.net, 32);
    assert.equal(a.salesman, 'Ranova Sample Person');
    assert.equal(a.customer, 'Sample Pay');
    assert.equal(c.type, 'return');
    assert.equal(c.net, -8.1);
    assert.equal(c.sret, 9);
  });
  test('rejects text with no recognizable header', () => {
    assert.equal(core.parseErpCsv('hello,world\n1,2').error, 'NO_HEADER');
  });
});

describe('parseErpPdfText', () => {
  // The text the EXceed PDF report extracts to: the layout as exported (lines
  // wrapped, columns glued); every name, number and amount here is invented.
  const PDF_TEXT = `Date Invoice# Account Product Quantity Sales Gross Discount Sales Sales Amount NameSales Return
Amount
01-08-2026 SINV5029 080001 Waterpik Cordless Plus
BLACK 1.00 40.000 8.000 32.000 Ranova Sample Person0.000 0.000 32.000 WATERPIKSample Pay WP-462ME 05/0001Online CustomersSalesInvoice Credit 01-08-2026 MIV2005
13-08-2026 SRT9253 060001 Pap+ Toothpaste (1.00-) 0.000 0.000 0.000 Mr. Other Salesman9.000 0.900 (8.100-) HismileSample Trading & Contracting
Co. W.L.L (Sup# 10000001) 10016-WT 73/0001Hypermarkets and
SupermarketsSalesReturn
Credit`;
  test('parses invoice and return lines from PDF-extracted text', () => {
    const res = core.parseErpPdfText(PDF_TEXT);
    assert.equal(res.error, null);
    assert.equal(res.rows.length, 2);
    const [inv, ret] = res.rows;
    assert.equal(inv.date, '2026-08-01');
    assert.equal(inv.doc, 'SINV5029');
    assert.equal(inv.net, 32);
    assert.equal(inv.salesman, 'Ranova Sample Person');
    assert.equal(inv.brand, 'WATERPIK');
    assert.equal(inv.customer, 'Sample Pay');
    assert.equal(inv.cls, 'Online Customers');
    assert.equal(ret.type, 'return');
    assert.equal(ret.net, -8.1);
    assert.equal(ret.sret, 9);
    assert.equal(ret.brand, 'Hismile');
  });
  test('parseErpFile falls back from CSV to PDF text', () => {
    assert.equal(core.parseErpFile(PDF_TEXT).rows.length, 2);
    assert.equal(core.parseErpFile('garbage').error, 'UNRECOGNIZED');
  });
});

describe('rep and customer matching', () => {
  test('guessRepMap maps ERP salesman names to app reps (fuzzy)', () => {
    const map = core.guessRepMap(
      ['Ranova Sample Person', 'Mariam Sample', 'Mr. Other Salesman'],
      ['Renova', 'Mariam']);
    assert.equal(map['Ranova Sample Person'], 'Renova'); // 1 edit away
    assert.equal(map['Mariam Sample'], 'Mariam');
    assert.equal(map['Mr. Other Salesman'], null); // not on the field team
  });
  test('guessRepMap: a supervisor who also sells is found by a name part, titles never match', () => {
    const map = core.guessRepMap(
      ['Ghaith Al Sample', 'Dr. John Example', 'Reem Fictional', 'Mariam Sample'],
      ['Mariam', 'Renova', 'Dr. Ghaith']);
    assert.equal(map['Ghaith Al Sample'], 'Dr. Ghaith');   // "Ghaith" part of "Dr. Ghaith"
    assert.equal(map['Dr. John Example'], null);         // "Dr." alone is not a match
    assert.equal(map['Reem Fictional'], null);
    assert.equal(map['Mariam Sample'], 'Mariam');
  });
  test('two files (the girls\' and his): a sale counts for the clinic owner, and every cross-invoice is listed', () => {
    const cl = [{ id: 'b', name: 'Hilal Dental Center', rep: 'Dr. Ghaith', prevRep: 'Mariam', repSince: '2026-10-01' },
      { id: 'moh', name: 'Ministry Of Health', rep: 'Mariam', shared: true, sharedSince: '2026-10-01' },
      { id: 'n', name: 'Dr. Faris Al Sample Dental Center - Sharq', rep: 'Dr. Ghaith', prevRep: 'Mariam', repSince: '2026-10-01' }];
    const row = (d, doc, sm, cust, net) => [d, doc, 0, 'x', 1, net, net, 0, sm, 'Intensiv', cust, 'Clinics', 0, ''];
    const data = { today: '2026-10-07', clinics: cl, erpMap: {}, erpSales: { periods: [
      { id: 'girls', from: '2026-10-01', to: '2026-10-05', repMap: { 'Mariam Sample': 'Mariam', 'Ranova Sample': 'Renova' },
        rows: [row('2026-10-02', 'S1', 'Mariam Sample', 'Hilal Dental Center', 200), row('2026-10-03', 'S2', 'Mariam Sample', 'Hilal Dental Center', 33.75),
               row('2026-10-03', 'S5', 'Mariam Sample', 'Ministry Of Health', 50), row('2026-09-30', 'S0', 'Mariam Sample', 'Hilal Dental Center', 999)] },
      { id: 'his', from: '2026-10-05', to: '2026-10-05', repMap: { 'Ghaith Al Sample': 'Dr. Ghaith' },
        rows: [row('2026-10-05', 'S3', 'Ghaith Al Sample', 'My Fatoorah', 12), row('2026-10-05', 'S4', 'Ghaith Al Sample', 'Dr. Faris Al Sample Dental Center - Sharq', 9.25),
               row('2026-10-05', 'S6', 'Ghaith Al Sample', 'Ministry Of Health', 100)] }] } };
    assert.equal(core.monthAchievement('Dr. Ghaith', data).amount, 12 + 9.25 + 233.75 + 100); // his + Mariam's at Hilal (his clinic) + his at the shared ministry
    assert.equal(core.monthAchievement('Mariam', data).amount, 50);                          // only her ministry invoice (shared → issuer)
    const x = core.crossInvoices(data);
    assert.equal(x.length, 1); // September line and the shared ministry are not listed
    const { details, ...head } = x[0];
    assert.deepEqual(head, { clinicId: 'b', clinic: 'Hilal Dental Center', issuer: 'Mariam', owner: 'Dr. Ghaith', invoices: 2, net: 233.75, from: '2026-10-02', to: '2026-10-03' });
    assert.deepEqual(details.map(d => [d.doc, d.date, d.net]), [['S1', '2026-10-02', 200], ['S2', '2026-10-03', 33.75]]);
    assert.deepEqual(details[0].items, [{ product: 'x', brand: 'Intensiv', qty: 1, net: 200 }]);
  });
  test('kpiScorecard: a sample is not a discount; nothing to measure scores "—", never a free 100% or 40%', () => {
    const row = (d, doc, cust, gross, net, rep) => [d, doc, 0, 'Strip', 1, gross, net, 0, rep || 'Mariam Sample', 'Intensiv', cust, 'Clinics', 0, ''];
    const clinics = [{ id: 'a', name: 'Alpha Dental', rep: 'Mariam', cls: 'A', doctors: [] }, { id: 'b', name: 'Beta Clinic', rep: 'Mariam', cls: 'B', doctors: [] }];
    const data = { today: '2026-10-08', clinics, erpMap: {}, targets: {},
      erpSales: { periods: [{ id: 'p', from: '2026-09-01', to: '2026-10-08', repMap: { 'Mariam Sample': 'Mariam', 'Ghaith Al Sample': 'Dr. Ghaith' }, rows: [
        row('2026-10-02', 'S1', 'Alpha Dental', 90, 70), row('2026-10-03', 'S2', 'Beta Clinic', 80, 65),
        row('2026-10-04', 'SMP', 'Beta Clinic', 4, 0)] }] },       // an all-free sample document
      visits: [], dayPlans: {}, events: [] };
    const k = core.kpiScorecard(data, { rep: 'Mariam', to: '2026-10-08' });
    const d = k.items.find(i => i.key === 'discount');
    assert.equal(d.score, 1);                                       // 2 of 2 paid invoices within their limits; the sample is left out
    assert.ok(/^average 20\.6% · 0 of 2 invoices over the limit$/.test(d.value), d.value);
    assert.equal(k.items.find(i => i.key === 'doctors').score, null);   // no field visit logged: nothing to measure
    const g = core.kpiScorecard(data, { rep: 'Dr. Ghaith', to: '2026-10-08' });
    assert.equal(g.items.find(i => i.key === 'issues').score, null);    // no sales and no escalation: not a free 100%
  });
  test('kpiScorecard: the 10 management measures, each from the app\'s own data', () => {
    // packed ERP row: [date, doc, type(1=return), product, qty, gross, net, sret, salesman, brand, customer, cls, dsret, ref]
    const row = (d, doc, cust, gross, net, product, brand, type) => [d, doc, type ? 1 : 0, product || 'P', 1, gross, net, 0, 'Mariam Sample', brand || 'Intensiv', cust, 'Clinics', 0, ''];
    const clinics = [
      { id: 'a', name: 'Alpha Dental', rep: 'Mariam', cls: 'A', doctors: [{ id: 'd1', name: 'Dr. One', influence: 'decider' }, { id: 'd2', name: 'Dr. Two' }] },
      { id: 'b', name: 'Beta Clinic', rep: 'Mariam', cls: 'A', doctors: [{ id: 'd3', name: 'Dr. Three' }] },
      { id: 'c', name: 'Gamma Clinic', rep: 'Mariam', cls: 'B', doctors: [] },
      { id: 'moh', name: 'Ministry Of Health', rep: 'Renova', shared: true, sharedWith: ['Renova', 'Mariam'], doctors: [] },
      { id: 'h', name: 'Sample Royal Hospital', rep: 'Mariam', cls: 'B', doctors: [] }];
    const T = (d, h) => new Date(d + 'T' + h + ':00').getTime();
    const data = { today: '2026-10-08', clinics, erpMap: {},
      targets: { Mariam: { revenue: 1000, brands: { Intensiv: 600, 'Philips Sonicare': 400 } } },
      erpSales: { periods: [{ id: 'p', from: '2026-08-01', to: '2026-10-08', repMap: { 'Mariam Sample': 'Mariam' }, rows: [
        row('2026-08-10', 'S0', 'Alpha Dental', 100, 60),
        row('2026-09-05', 'F1', 'My Fatoorah', 20, 20, 'Strip'),
        row('2026-10-01', 'S1', 'Alpha Dental', 300, 190),                 // 36.7% – A account, within 40%
        row('2026-10-04', 'S2', 'Gamma Clinic', 100, 60),                  // 40% – B account, over 35%; Gamma's first order ever
        row('2026-10-05', 'S3', 'Alpha Dental', 50, 50, 'Sonic 4300', 'Philips'), // new product for Alpha
        row('2026-10-06', 'S4', 'Beta Clinic', 80, 56),                    // first order ever: new account, 30%
        row('2026-10-07', 'R1', 'Alpha Dental', 0, -9, 'Strip', 'Intensiv', true), // a return: 9 of 386 sold = 2.3%
        row('2026-10-07', 'F2', 'My Fatoorah', 30, 30, 'Strip')] }] },
      visits: [
        { id: 'v1', date: '2026-10-04', ts: T('2026-10-04', '09:00'), rep: 'Mariam', clinicId: 'a', doctorIds: ['d1', 'd2'], products: ['x'] },
        { id: 'v2', date: '2026-10-05', ts: T('2026-10-05', '09:00'), rep: 'Mariam', clinicId: 'moh', doctorIds: [], products: [] },  // incomplete report
        { id: 'v3', date: '2026-10-06', ts: T('2026-10-06', '10:00'), rep: 'Renova', withRep: 'Mariam', clinicId: 'b', doctorIds: ['d3'], orderTaken: true },
        { id: 'v4', date: '2026-10-07', ts: T('2026-10-07', '09:00'), rep: 'Mariam', clinicId: 'c', doctorIds: ['x'], noOrderReason: 'stocked' }],
      dayPlans: { '2026-10-04': { Mariam: [{ id: 'a', at: T('2026-10-04', '08:00') }] }, '2026-10-05': { Mariam: [{ id: 'moh', at: T('2026-10-05', '11:00') }] },
        '2026-10-07': { Mariam: ['c'] } },                                 // 6 Oct: led no visit (joint only) → not counted
      events: [
        { id: 'e1', kind: 'issue', type: 'escalation', rep: 'Mariam', clinicId: 'a', at: '2026-10-05T10:00:00', text: 'called the office' },
        { id: 'e2', kind: 'issue', type: 'request', rep: 'Mariam', clinicId: 'b', at: '2026-10-05T10:00:00', resolvedAt: '2026-10-05T18:00:00' },
        { id: 'e3', kind: 'issue', type: 'request', rep: 'Mariam', clinicId: 'c', at: '2026-10-06T10:00:00', resolvedAt: '2026-10-08T10:00:00' },
        { id: 'e4', kind: 'stand', rep: 'Mariam', clinicId: 'a', at: '2026-09-20', checks: ['2026-10-03'] }] };
    const k = core.kpiScorecard(data, { rep: 'Mariam', to: '2026-10-08', nowMs: T('2026-10-08', '12:00') });
    const it = Object.fromEntries(k.items.map(x => [x.key, x]));
    assert.equal(k.items.reduce((a, x) => a + x.weight, 0), 100);
    assert.equal(k.workdays, 6);                                           // Thu 1, Sun 4 – Thu 8 Oct
    assert.match(it.sales.value, /^38% achieved · on pace for 146%/);      // 190+60+50+56+30−9 = 377 of 1000 by 8 Oct
    assert.match(it.visits.value, /^0\.7 a day \(4 in 6 working days\)/); // the joint visit counts for her too
    assert.match(it.discipline.value, /67% days planned before the first visit · 67% complete visit reports/); // 5 Oct planned after the visit; v2 incomplete
    assert.match(it.doctors.value, /^4 doctors met · decision maker known in 1 of 2 A accounts/);
    assert.match(it.discount.value, /1 of 4 invoices over the limit/); assert.equal(it.discount.over[0].doc, 'S2');
    assert.match(it.issues.value, /^1 escalation · returns 2\.3% of sales/);
    assert.match(it.rx.value, /KD 30 · \+50% on the same days last month/); assert.equal(it.rx.score, 1);
    assert.match(it.gov.value, /^50% of 1 government accounts visited per week/); // Ministry seen in week 2 only; the private hospital is not government
    assert.match(it.newbiz.value, /^1 new product placement · 2 new accounts/);
    assert.match(it.response.value, /^1 of 2 answered within 24h/);
    // the numbers behind those words (the main screen shows them): the same figures, never a second count
    assert.deepEqual(it.visits.n, { perDay: 0.7, count: 4, workdays: 6 });
    assert.equal(String(it.visits.n.perDay), it.visits.value.split(' ')[0]);   // as shown: one decimal
    assert.deepEqual(it.doctors.n, { met: 4, goal: 16, deciders: 1, keyAccounts: 2 });
    assert.match(it.doctors.target, /^16 doctors in the period/);
    assert.deepEqual(it.newbiz.n, { placements: 1, placementsGoal: 1, accounts: 2, accountsGoal: 1 });
    assert.equal(it.newbiz.target, '1 placements · 1 new accounts');
    assert.deepEqual(k.items.filter(x => x.n).map(x => x.key), ['visits', 'doctors', 'newbiz']);
    assert.equal(it.sales.n, null);
    // a second visit to a doctor already met: one more visit, the same doctors (different doctors, never visits)
    const again = core.kpiScorecard(Object.assign({}, data, { visits: data.visits.concat([{ id: 'v5', date: '2026-10-08', ts: T('2026-10-08', '09:00'), rep: 'Mariam', clinicId: 'a', doctorIds: ['d1'], products: ['x'] }]) }),
      { rep: 'Mariam', to: '2026-10-08', nowMs: T('2026-10-08', '12:00') }).items;
    assert.deepEqual([again.find(x => x.key === 'visits').n.count, again.find(x => x.key === 'doctors').n.met], [5, 4]);
    assert.match(again.find(x => x.key === 'doctors').value, /^4 doctors met/);
    assert.deepEqual(k.stands, { active: 1, checked: 1 });
    // doctors target scales with the period: 60 a month × 6 of 22 working days = 16. Plain-id plan entries (older data) have no time: a plan existed, not a miss
    assert.match(it.discipline.value, /^67%/);
    assert.equal(k.total, Math.round((0.85 * 30 + (4 / 6 / 5) * 10 + (2 / 3) * 10 + (0.6 * 4 / 16 + 0.4 * 0.5) * 10 + 0.75 * 10 + it.issues.score * 10 + 5 + 0.5 * 5 + 5 + 0.5 * 5)));
  });
  test('kpiSettingsCheck (v126): a number out of its limits, or not a number, and an open day that is not a date are refused by name — never the old value kept without a word', () => {
    // every number the sheet edits has limits, and the defaults are within them
    Object.keys(core.KPI_LIMITS).forEach(k => { const [a, b] = core.KPI_LIMITS[k]; assert.ok(core.KPI_DEFAULTS[k] >= a && core.KPI_DEFAULTS[k] <= b, k); });
    const r = core.kpiSettingsCheck({ discountA: '-5', visitsPerDay: '', responseHours: '0', discountOther: '150', rxGrowth: 'abc', openDays: '2026-10-15, bad, 2026-02-30, 2026-10-22' }, core.KPI_DEFAULTS);
    assert.equal(r.ok, false);
    assert.deepEqual(r.bad.map(b => b.key).sort(), ['discountA', 'discountOther', 'responseHours', 'rxGrowth', 'visitsPerDay']);
    assert.deepEqual(r.bad.find(b => b.key === 'discountA'), { key: 'discountA', min: 0, max: 100 });
    assert.deepEqual(r.badDays, ['bad', '2026-02-30']);
    // all right: the numbers as typed, the dates once each (an Arabic comma too), what was not typed kept
    const ok = core.kpiSettingsCheck({ discountA: '45', returnsMax: '0.03', openDays: '2026-10-15، 2026-10-22, 2026-10-15' }, Object.assign({}, core.KPI_DEFAULTS, { visitsPerDay: 6 }));
    assert.equal(ok.ok, true);
    assert.equal(ok.kpi.discountA, 45); assert.equal(ok.kpi.returnsMax, 0.03); assert.equal(ok.kpi.visitsPerDay, 6);
    assert.deepEqual(ok.kpi.openDays, ['2026-10-15', '2026-10-22']);
    assert.deepEqual(core.kpiSettingsCheck({ openDays: '' }).kpi.openDays, []);
  });
  test('weeklyReport: the Thursday deck figures – sales, month to date, wins, field work, next week', () => {
    const row = (d, doc, sm, cust, net, product, brand, qty) => [d, doc, 0, product || 'P', qty == null ? 1 : qty, net, net, 0, sm, brand || 'Intensiv', cust, 'Clinics', 0, ''];
    const clinics = [
      { id: 'a', name: 'Alpha Dental', rep: 'Mariam', cls: 'A', doctors: [{ id: 'd1', name: 'Dr. One' }], nextFollowUp: '2026-10-13' },
      { id: 'b', name: 'Beta Clinic', rep: 'Mariam', cls: 'A' },
      { id: 'g', name: 'Gamma Center', rep: 'Dr. Ghaith', cls: 'B' },
      { id: 'n', name: 'New Smile', rep: 'Dr. Ghaith', cls: 'C' }];
    const data = { today: '2026-10-08', clinics, erpMap: {},
      targets: { Mariam: { revenue: 1000, brands: { Intensiv: 600, 'Philips Sonicare': 400 } }, 'Dr. Ghaith': { revenue: 2000, brands: { Intensiv: 2000 } } },
      erpSales: { periods: [{ id: 'p', from: '2026-07-01', to: '2026-10-08', repMap: { 'Mariam Sample': 'Mariam', 'Ghaith Al Sample': 'Dr. Ghaith' }, rows: [
        row('2026-07-10', 'S0', 'Ghaith Al Sample', 'Gamma Center', 50, 'Strip'),            // Gamma last bought in July
        row('2026-09-28', 'S1', 'Mariam Sample', 'Alpha Dental', 100, 'Strip'),             // last week
        row('2026-10-01', 'S2', 'Mariam Sample', 'Alpha Dental', 70, 'Strip'),              // this month, before the week
        row('2026-10-05', 'S3', 'Mariam Sample', 'Alpha Dental', 40, 'Strip'),              // this week, known product
        row('2026-10-05', 'S3', 'Mariam Sample', 'Alpha Dental', 25, 'Sonic 4300', 'Philips'), // this week, NEW product for Alpha
        row('2026-10-06', 'S4', 'Ghaith Al Sample', 'New Smile', 90, 'Strip'),               // first ever invoice
        row('2026-10-07', 'S5', 'Ghaith Al Sample', 'Gamma Center', 30, 'Strip'),            // back after 3 months
        row('2026-10-07', 'S6', 'Ghaith Al Sample', 'Beta Clinic', 0, 'Sample paste', 'Hismile'), // a free sample
        row('2026-10-07', 'S7', 'Ghaith Al Sample', 'My Fatoorah', 12, 'Strip'),             // channel: sales yes, wins no
        row('2026-10-07', 'S8', 'Mariam Sample', 'Marketing Philips', 0, 'Demo brush', 'Philips')]}] }, // internal marketing stock: never a win, never listed
      visits: [
        { id: 'v1', date: '2026-10-05', rep: 'Mariam', clinicId: 'a', doctorIds: ['d1'], products: ['x', 'y'], orderTaken: true, orderTotal: 40, nextFollowUp: '2026-10-13', photos: [{ id: 'p' }] },
        { id: 'v2', date: '2026-10-06', rep: 'Dr. Ghaith', withRep: 'Mariam', clinicId: 'n', products: ['x'] },
        { id: 'v3', date: '2026-10-07', rep: 'Mariam', clinicId: 'b', callOnly: true },
        { id: 'v0', date: '2026-10-01', rep: 'Mariam', clinicId: 'b' }],
      dayPlans: { '2026-10-12': { Mariam: ['b'] }, '2026-10-14': { 'Dr. Ghaith': [{ id: 'g', note: '' }] } } };
    const w = core.weeklyReport(data, { end: '2026-10-08', reps: ['Mariam', 'Dr. Ghaith'] });
    assert.deepEqual([w.from, w.to, w.prevFrom, w.prevTo, w.nextFrom, w.nextTo], ['2026-10-04', '2026-10-08', '2026-09-27', '2026-10-01', '2026-10-11', '2026-10-17']);
    const M = w.perRep.Mariam, G = w.perRep['Dr. Ghaith'];
    assert.equal(M.week, 65); assert.equal(M.prevWeek, 170);     // last week = Sep 27 – Oct 1: 100 + 70
    assert.equal(G.week, 132);                                   // 90 + 30 + 0 + 12 (channels count in sales)
    assert.equal(M.mtd, 135); assert.equal(M.pct, 0.135);        // Oct 1–8: 70 + 40 + 25
    assert.equal(w.team.week, 197); assert.equal(w.team.target, 3000);
    assert.deepEqual(w.wins.newAccounts.map(x => [x.account, x.rep, x.net]), [['New Smile', 'Dr. Ghaith', 90]]);
    assert.deepEqual([w.wins.newAccounts[0].doc, w.wins.newAccounts[0].products.map(p => p.product)], ['S4', ['Strip']]);
    assert.equal(w.wins.placements[0].doc, 'S3');
    assert.deepEqual(w.wins.reactivated.map(x => [x.account, x.lastBefore]), [['Gamma Center', '2026-07-10']]);
    assert.deepEqual(w.wins.placements.map(x => [x.account, x.product, x.net]), [['Alpha Dental', 'Sonic 4300', 25]]);
    assert.deepEqual(w.wins.samples.map(x => [x.account, x.items]), [['Beta Clinic', ['Sample paste']]]);
    assert.equal(w.wins.invoices.length, 5); assert.equal(w.wins.invoices[0].net, 90);
    assert.deepEqual([M.fieldVisits, M.calls, M.joint, M.clinics, M.doctorsMet, M.productsPresented, M.followUps, M.orders, M.orderValue, M.photos],
      [2, 1, 1, 2, 1, 2, 1, 1, 40, 1]);                          // the joint visit counts for both
    assert.deepEqual([M.aVisited, M.aTotal, M.aMissing], [2, 2, []]);
    assert.deepEqual(w.brands.find(b => b.brand === 'intensiv'), { brand: 'intensiv', week: 172, mtd: 242, target: 2600, prevMonth: 100 });
    assert.deepEqual(w.weeks.map(x => [x.from, x.to, x.byRep.Mariam]), [['2026-10-01', '2026-10-03', 70], ['2026-10-04', '2026-10-08', 65]]);
    assert.deepEqual(w.next.Mariam.planned, [{ date: '2026-10-12', clinic: 'Beta Clinic' }]);
    assert.deepEqual(w.next.Mariam.followUps, [{ date: '2026-10-13', clinic: 'Alpha Dental' }]);
    assert.equal(w.visits.length, 3); assert.deepEqual(w.visits[0].doctors, ['Dr. One']);
    assert.equal(w.salesCovered, true);
    // the last 8 weeks: this one (Oct 4–8) last, each earlier one Sunday–Saturday
    assert.deepEqual(w.products.slice(0, 2).map(x => [x.product, x.net, x.accounts]), [['Strip', 172, 4], ['Sonic 4300', 25, 1]]); // best sellers of the week; the zero-value sample and the marketing move are not
    assert.deepEqual(w.photos.map(p => [p.id, p.clinic, p.rep]), [['p', 'Alpha Dental', 'Mariam']]);
    assert.equal(w.history.length, 8);
    assert.deepEqual([w.history[7].from, w.history[7].to, w.history[7].current, w.history[6].from, w.history[6].to], ['2026-10-04', '2026-10-08', true, '2026-09-27', '2026-10-03']);
    assert.deepEqual([w.history[7].sales, w.history[7].invoices, w.history[7].accounts, w.history[6].sales], [197, 4, 3, 170]); // invoices with a value; My Fatoorah is not an account
    assert.equal(w.history[7].newAccounts, 1);               // files from 10 Jul: a month of history before this week
    assert.equal(w.history[0].newAccounts, 0);               // week of 16 Aug: files from 10 Jul are a month earlier, so measurable (none)
    assert.equal(core.weeklyReport(Object.assign({}, data, { today: '2026-10-08' }), { end: '2026-07-16', reps: ['Mariam'] }).history[7].newAccounts, null); // 12–16 Jul: files only from 10 Jul
    assert.ok(!w.wins.samples.some(x => /Marketing/.test(x.account)) && !w.wins.invoices.some(i => i.doc === 'S8'));
    const hl = core.weeklyHighlights(w);
    assert.equal(hl[0], 'Best sales week of the last 8: KD 197 invoiced.');
    assert.ok(hl.some(t => /^1 new account placed a first order: New Smile/.test(t)));
    assert.ok(!hl.some(t => /0 of|down|below/i.test(t)));   // achievements only
    // a weaker week: no "best", no growth line — the true positives remain
    const w2 = JSON.parse(JSON.stringify(w)); w2.history[7].sales = 5; w2.history[6].sales = 170; w2.team.week = 5; w2.team.prevWeek = 170;
    w2.history[7].byRep = { Mariam: 5, 'Dr. Ghaith': 0 };
    const hl2 = core.weeklyHighlights(w2);
    assert.ok(!hl2.some(t => /^Best sales week|^Sales up|above the average/.test(t)) && hl2.some(t => /new account/.test(t)));
  });
  test('weeklyReport: a week with no sales file of a person is no figure for that person, never a record "best week of 8"', () => {
    const row = (d, doc, sm, net) => [d, doc, 0, 'P', 1, net, net, 0, sm, 'Intensiv', sm === 'Mariam Sample' ? 'Alpha' : 'Gamma Clinic', 'Clinics', 0, '']; // Gamma is not in the app: the salesman's
    const data = { today: '2026-10-08', clinics: [{ id: 'a', name: 'Alpha', rep: 'Mariam', cls: 'A' }], erpMap: {},
      erpSales: { periods: [
        { id: 'girls', from: '2026-07-01', to: '2026-10-08', repMap: { 'Mariam Sample': 'Mariam' }, rows: [row('2026-08-20', 'S1', 'Mariam Sample', 100), row('2026-10-06', 'S2', 'Mariam Sample', 50)] },
        { id: 'his', from: '2026-10-05', to: '2026-10-05', repMap: { 'Ghaith Al Sample': 'Dr. Ghaith' }, rows: [row('2026-10-05', 'S3', 'Ghaith Al Sample', 530)] }] } };
    const w = core.weeklyReport(data, { end: '2026-10-08', reps: ['Mariam', 'Dr. Ghaith'] });
    assert.equal(w.history[7].byRep['Dr. Ghaith'], 530);
    assert.ok(w.history.slice(0, 7).every(h => h.byRep['Dr. Ghaith'] === null), w.history.map(h => h.byRep['Dr. Ghaith']));  // his file covers 5 Oct only
    assert.ok(w.history.slice(0, 7).every(h => h.byRep.Mariam !== null));                                                    // hers covers every week
    const hl = core.weeklyHighlights(w);
    assert.ok(!hl.some(t => /Best week of the last 8 for Dr\. Ghaith/.test(t)), hl);
  });
  test('weeklyReport: an earlier week counts for a person only when that person\'s files cover every day of it', () => {
    const row = (d, doc, net) => [d, doc, 0, 'P', 1, net, net, 0, 'Ghaith Al Sample', 'Intensiv', 'Gamma Clinic', 'Clinics', 0, ''];
    const data = { today: '2026-10-08', clinics: [], erpMap: {},
      erpSales: { periods: [{ id: 'his', from: '2026-10-01', to: '2026-10-08', repMap: { 'Ghaith Al Sample': 'Dr. Ghaith' }, rows: [row('2026-10-01', 'S1', 269), row('2026-10-05', 'S2', 530)] }] } };
    const w = core.weeklyReport(data, { end: '2026-10-08', reps: ['Dr. Ghaith'] });
    assert.equal(w.history[6].from, '2026-09-27');
    assert.equal(w.history[6].byRep['Dr. Ghaith'], null);          // his file starts 1 Oct: 27 Sep – 3 Oct is not covered, so no "up from KD 269"
    assert.equal(w.history[6].repCovered['Dr. Ghaith'], false);
    assert.equal(w.history[7].byRep['Dr. Ghaith'], 530);           // this week may be partial: it can only understate
    assert.equal(w.salesTo, '2026-10-08');
  });
  test('weeklyReport: team field counts are distinct — one clinic on one day is one visit, however many logged it', () => {
    const clinics = [{ id: 'l', name: 'Glow Dental', rep: 'Mariam', cls: 'B', doctors: [{ id: 'n', name: 'Dr. Noor' }] }, { id: 'b', name: 'Teal Dental', rep: 'Renova', cls: 'B', doctors: [{ id: 'a', name: 'Dr. Abir' }] }];
    const data = { today: '2026-10-08', clinics, erpMap: {}, erpSales: { periods: [] },
      visits: [
        { id: 'v1', date: '2026-10-07', rep: 'Mariam', clinicId: 'l', doctorIds: ['n'], products: ['p1'], nextFollowUp: '2026-10-14' },
        { id: 'v2', date: '2026-10-07', rep: 'Dr. Ghaith', withRep: 'Mariam', clinicId: 'l', doctorIds: ['n'], products: ['p1', 'p2'], nextFollowUp: '2026-10-10' },  // the same visit, logged again as his joint visit
        { id: 'v3', date: '2026-10-07', rep: 'Renova', clinicId: 'b', doctorIds: ['a'], products: ['p2'] }] };
    const w = core.weeklyReport(data, { end: '2026-10-08', reps: ['Mariam', 'Renova', 'Dr. Ghaith'] });
    assert.deepEqual([w.team.fieldVisits, w.team.clinics, w.team.doctorsMet, w.team.productsPresented, w.team.followUpClinics], [2, 2, 2, 2, 1]);
    assert.deepEqual([w.perRep.Mariam.fieldVisits, w.perRep.Mariam.logged, w.perRep['Dr. Ghaith'].fieldVisits, w.perRep['Dr. Ghaith'].logged], [1, 1, 1, 1]);
    assert.equal(w.history[7].fieldVisits, 2);
  });
  test('weeklyStory: a week of the real shape — true wins lead; weak sales, a small brand target, samples and the presenter\'s one-file week never become headlines', () => {
    const R = (d, doc, sm, cust, net, product, brand, gross) => [d, doc, 0, product || 'P', 1, gross == null ? net : gross, net, 0, sm, brand || 'Intensiv', cust, 'Clinics', 0, ''];
    const M = 'Mariam Sample', N = 'Ranova Sample Person', G = 'Ghaith Al Sample';
    const clinics = [
      { id: 'l', name: 'Glow Dental', rep: 'Mariam', cls: 'B', doctors: [{ id: 'n', name: 'Dr. Noor' }] },
      { id: 'j', name: 'Juniper Dental Center', rep: 'Renova', cls: 'A', doctors: [] },
      { id: 'h', name: 'Dr. Faris Al Sample Dental Center', rep: 'Dr. Ghaith', cls: 'A', doctors: [{ id: 'm', name: 'Dr. Maha' }] },
      { id: 'b', name: 'Hilal Dental Center', rep: 'Dr. Ghaith', cls: 'A', doctors: [] }];
    const girls = [];
    ['2026-08-10', '2026-08-17', '2026-08-24', '2026-08-31', '2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28'].forEach((d, i) => {
      girls.push(R(d, 'G' + i, M, 'Glow Dental', 2000, 'Strip')); girls.push(R(d, 'H' + i, N, 'Juniper Dental Center', 2400, 'Sonic', 'Philips')); });
    girls.push(R('2026-10-05', 'SINV1', M, 'Glow Dental', 25, 'IPR gauge'));                // a first-time product at Glow Dental
    girls.push(R('2026-10-06', 'SINV2', N, 'Oasis', 154.8, 'Imprelon S+', 'SCHEU'));         // a new account (not in the app: the salesman's)
    const his = [R('2026-10-01', 'SINV0', G, 'Dr. Faris Al Sample Dental Center', 269, 'Strip'), R('2026-10-05', 'SINV3', G, 'Dr. Faris Al Sample Dental Center', 520, 'Swingle'),
      R('2026-10-07', 'SINV4', G, 'Hilal Dental Center', 0, 'Sample mouthwash', 'The Breath Co.', 2)];
    const data = { today: '2026-10-08', clinics, erpMap: {},
      targets: { Mariam: { revenue: 4600, month: '2026-10', brands: { Intensiv: 650 } }, Renova: { revenue: 10100, month: '2026-10', brands: { SCHEU: 120, Philips: 3900 } }, 'Dr. Ghaith': { revenue: 9400, month: '2026-10', brands: { Intensiv: 2700 } } },
      erpSales: { periods: [{ id: 'girls', from: '2026-08-01', to: '2026-10-08', repMap: { [M]: 'Mariam', [N]: 'Renova' }, rows: girls }, { id: 'his', from: '2026-10-01', to: '2026-10-08', repMap: { [G]: 'Dr. Ghaith' }, rows: his }] },
      visits: [{ id: 'v1', date: '2026-10-05', rep: 'Mariam', clinicId: 'l', doctorIds: ['n'], products: ['p'], nextFollowUp: '2026-10-12' }, { id: 'v2', date: '2026-10-06', rep: 'Dr. Ghaith', clinicId: 'h', doctorIds: ['m'], products: ['q'] }] };
    const W = core.weeklyReport(data, { end: '2026-10-08', reps: ['Mariam', 'Renova', 'Dr. Ghaith'] });
    const S = core.weeklyStory(W, { presenter: 'Dr. Ghaith', brandName: b => b === 'scheu' ? 'SCHEU' : b });
    const keys = S.headline.map(i => i.key);
    assert.ok(!keys.some(k => /^sales/.test(k)), keys);                                        // sales fell: not a headline
    assert.ok(S.headline.some(i => i.kind === 'newbiz' && i.big === '2' && /Oasis/.test(i.detail)), S.headline.map(i => i.text)); // the new account and the first-time product; the sample is no win
    assert.ok(!S.headline.some(i => /SCHEU/.test(i.headline)) && S.also.some(i => i.key === 'brand-small:scheu' && i.big === 'KD 155'));  // R6
    assert.ok(S.headline.filter(i => i.rep === 'Dr. Ghaith').length <= 1);                   // R11
    assert.ok(S.headline.every(i => i.big !== '0' && !/^0 /.test(i.big)));                     // R10
    assert.equal(S.close, S.headline);                                                         // R12
    assert.ok(S.all.some(i => i.key === 'seeds' && i.big === '1'));                            // samples are seeds
    const g = S.people['Dr. Ghaith'];
    assert.ok(g && !/best sales week|up from/.test(g.signature.line), g && g.signature);        // his file covers one week only
    assert.equal(g.signature.big, 'KD 520');                                                   // the week's largest invoice
    assert.ok(S.people.Renova.signature.line.startsWith('first order from a new account, Oasis'));
    assert.ok(S.excluded.some(t => /^المبيعات/.test(t) && /\(A5\)$/.test(t)));               // the left-out sales figure is named, with its appendix page
    assert.ok(S.excluded.some(t => /من المستهدف/.test(t)));
  });
  // a week 4–8 Oct of the real shape (documents as the ERP lays them out; names, numbers and targets invented) with two months of history before it
  function realWeekData(){
    // [date, doc, type, product, qty, gross, net, sret, salesman, brand, customer, class, dsret, ref]
    const R = (d, doc, sm, cust, net, product, brand, gross) => [d, doc, 0, product || 'P', 1, gross == null ? net : gross, net, 0, sm, brand || 'Intensiv', cust, 'Clinics', 0, ''];
    const M = 'Mariam Sample', N = 'Ranova Sample Person', G = 'Ghaith Al Sample';
    const clinics = [
      { id: 'l', name: 'Glow Dental', rep: 'Mariam', cls: 'B', doctors: [{ id: 'n', name: 'Dr. Noor' }] },
      { id: 'j', name: 'Juniper Dental Center', rep: 'Renova', cls: 'A', doctors: [] },
      { id: 'k', name: 'Lotus Dental', rep: 'Renova', cls: 'A', doctors: [] },
      { id: 'u', name: 'Teal Dental', rep: 'Renova', cls: 'B', doctors: [{ id: 'q', name: 'Dr. Q' }] },
      { id: 'f', name: 'Farwaniya Hospital Polyclinic', rep: 'Renova', cls: 'B', doctors: [] },
      { id: 'h', name: 'Dr. Faris Al Sample Dental Center', rep: 'Dr. Ghaith', prevRep: 'Mariam', repSince: '2026-10-01', cls: 'A', doctors: [{ id: 'm', name: 'Dr. Maha' }] },
      { id: 'b', name: 'Hilal Dental Center', rep: 'Dr. Ghaith', cls: 'A', doctors: [] },
      { id: 's', name: 'Starsmile Centre', rep: 'Dr. Ghaith', cls: 'B', doctors: [] }];
    const girls = [];
    ['2026-08-03', '2026-08-10', '2026-08-17', '2026-08-24', '2026-08-31', '2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28'].forEach((d, i) => {
      girls.push(R(d, 'G' + i, M, 'Glow Dental', 700, 'Strip', 'Intensiv', 900)); girls.push(R(d, 'H' + i, N, 'Juniper Dental Center', 1100, 'Sonic', 'Philips', 1400));
      girls.push(R(d, 'K' + i, N, 'Lotus Dental', 300, 'Foil', 'SCHEU', 380)); girls.push(R(d, 'NH' + i, M, 'Dr. Faris Al Sample Dental Center', 60, 'Strip', 'Intensiv', 80)); });
    girls.push(R('2026-09-29', 'SKY0', M, 'Starsmile Centre', 40, 'Strip'));
    // this week (documents of the ERP's shape)
    girls.push(R('2026-10-05', 'SINV7150', M, 'Glow Dental', 105, 'Strip', 'Intensiv', 130), R('2026-10-05', 'SINV7150', M, 'Glow Dental', 25, 'IPR gauge', 'Intensiv', 30));
    girls.push(R('2026-10-05', 'MF1', M, 'My Fatoorah', 20, 'Strip'));
    girls.push(R('2026-10-06', 'SINV7191', N, 'Oasis', 154.8, 'Imprelon S+', 'SCHEU', 190));          // a first order: Oasis is not in the app
    girls.push(R('2026-10-06', 'IC1', N, 'Individual - Customers', 15.3, 'Brush', 'Philips'), R('2026-10-07', 'MF3', N, 'My Fatoorah', 14, 'Brush', 'Philips'));
    girls.push(R('2026-10-06', 'SINV7188', N, 'Pharmacy prime', 0, 'Sonicare 1100', 'Philips', 18));    // a sample: an all-free document
    const his = [R('2026-10-01', 'SINV0', G, 'Dr. Faris Al Sample Dental Center', 269, 'Strip'),
      R('2026-10-05', 'SINV7225', G, 'Dr. Faris Al Sample Dental Center', 380, 'Swingle', 'Intensiv', 560), R('2026-10-05', 'SINV7225', G, 'Dr. Faris Al Sample Dental Center', 105, 'Strip', 'Intensiv', 150),
      R('2026-10-05', 'SINV7225', G, 'Dr. Faris Al Sample Dental Center', 35, 'OS60/3', 'Intensiv', 50),
      R('2026-10-05', 'SINV7225', G, 'Dr. Faris Al Sample Dental Center', 0, 'Ortho-Strips Opener', 'Intensiv', 6),   // free inside the paid invoice: a deal, not a sample
      R('2026-10-05', 'SINV7226', G, 'Dr. Faris Al Sample Dental Center', 9.25, 'GP Pellet', 'B&L Biotech', 12),
      R('2026-10-05', 'MF2', G, 'My Fatoorah', 12, 'Strip'),
      ['2026-10-06', 'SRT9635', 1, 'Strip', 1, 11.25, -11.25, 11.25, G, 'Intensiv', 'Starsmile Centre', 'Clinics', 0, ''],
      R('2026-10-07', 'SINV7218', G, 'Hilal Dental Center', 0, 'Mouthwash', 'The Breath Co.', 4)];
    const data = { today: '2026-10-08', clinics, erpMap: {},
      targets: { Mariam: { revenue: 4600, month: '2026-10', brands: { Intensiv: 650 } }, Renova: { revenue: 10100, month: '2026-10', brands: { SCHEU: 120, Philips: 3900 } }, 'Dr. Ghaith': { revenue: 9400, month: '2026-10', brands: { Intensiv: 2700 } },
        _history: { '2026-09': { Mariam: { revenue: 9000, month: '2026-09' }, Renova: { revenue: 11500, month: '2026-09' } }, '2026-08': { Mariam: { revenue: 11500, month: '2026-08' }, Renova: { revenue: 12600, month: '2026-08' } } } },
      erpSales: { periods: [{ id: 'girls', from: '2026-08-01', to: '2026-10-08', repMap: { [M]: 'Mariam', [N]: 'Renova' }, rows: girls }, { id: 'his', from: '2026-10-01', to: '2026-10-08', repMap: { [G]: 'Dr. Ghaith' }, rows: his }] },
      visits: [
        { id: 'v1', date: '2026-10-05', rep: 'Mariam', clinicId: 'l', doctorIds: ['n'], products: ['p'], nextFollowUp: '2026-10-12' },
        { id: 'v2', date: '2026-10-05', rep: 'Renova', clinicId: 'f', products: ['p'] },
        { id: 'v3', date: '2026-10-06', rep: 'Renova', clinicId: 'u', doctorIds: ['q'], products: ['p'], orderTaken: true, orderTotal: 198 },
        { id: 'v4', date: '2026-10-07', rep: 'Dr. Ghaith', withRep: 'Mariam', clinicId: 'l', doctorIds: ['n'] },
        { id: 'v5', date: '2026-10-06', rep: 'Dr. Ghaith', clinicId: 'h', doctorIds: ['m'], products: ['q'] }],
      dayPlans: { '2026-10-12': { Mariam: ['l'] }, '2026-10-13': { 'Dr. Ghaith': ['b'] } } };
    const reps = ['Mariam', 'Renova', 'Dr. Ghaith'];
    return { data, reps, clinics };
  }
  test('weeklyPages: the week 4–8 Oct — the money ties to the ERP, samples are all-free documents, the month has a named plan', () => {
    const { data, reps, clinics } = realWeekData();
    const W = core.weeklyReport(data, { end: '2026-10-08', reps });
    // the money ties out: 8 invoices with value + 2 sample documents + 1 return = the week
    assert.equal(W.team.week, 864.1);
    assert.deepEqual([W.mix.invoices, W.mix.withValue, W.mix.zeroDocs, W.mix.returnDocs, W.mix.returnsNet], [8, 875.35, 2, 1, -11.25]);
    assert.deepEqual([W.mix.accounts, W.mix.channelAccounts], [3, 2]);                   // 3 clinics + 2 channel accounts, not "3 accounts"
    assert.equal(Math.round((W.mix.existing + W.mix.newAccounts + W.mix.channel + W.mix.other + W.mix.returns) * 100) / 100, 864.1);
    assert.deepEqual([W.mix.existing, W.mix.newAccounts, W.mix.channel, W.mix.returns], [659.25, 154.8, 61.3, -11.25]);
    assert.equal(W.mix.top.account, 'Dr. Faris Al Sample Dental Center'); assert.ok(W.mix.top.share > 0.6 && W.mix.top.share < 0.62);
    // samples are all-free documents (2), the free line inside SINV7225 is part of that deal
    assert.deepEqual(W.free.samples.list.map(x => x.doc), ['SINV7188', 'SINV7218']);
    assert.deepEqual([W.free.deals.docs, W.free.deals.gross, W.free.deals.list[0].doc], [1, 6, 'SINV7225']);
    // his files start 1 Oct: his first-time products are not claimed (the four weeks before are not covered)
    assert.deepEqual(W.wins.placements.filter(x => reps.includes(x.rep)).map(x => [x.rep, x.product]), [['Mariam', 'IPR gauge']]);
    assert.equal(W.mix.firstTime, 25);
    assert.deepEqual(W.fieldOrders.map(o => [o.clinic, o.value, o.invoiced]), [['Teal Dental', 198, false]]);
    assert.deepEqual(W.team.govSites, ['Farwaniya Hospital Polyclinic']);
    assert.ok(W.checks.some(c => c.key === 'no-plan:Renova'));                               // Renova has nothing saved for next week
    assert.ok(W.checks.some(c => c.key === 'sample-no-visit:b'));                            // Hilal: samples but no visit logged this month
    const trend = core.monthlyTrend(data, { reps, end: '2026-10-08', months: 3 });
    const S = core.weeklyStory(W, { presenter: 'Dr. Ghaith', trend, ask: 'Approve two Sonicare demo units for Juniper and Lotus' });
    const PG = S.pages;
    assert.deepEqual(PG.money.tiles.map(t => t.key), ['week', 'month', 'newbiz', 'price']);  // R13: the same four tiles every week
    assert.equal(PG.money.tiles[0].big, 'KD 864');
    assert.ok(/^last week KD [\d,]+/.test(PG.money.tiles[0].detail), PG.money.tiles[0].detail);   // a fixed yardstick every week
    assert.equal(PG.money.tiles[2].big, 'KD 180');                                         // Oasis 154.80 + the IPR gauge 25
    assert.equal(PG.money.recon, 'ERP 4–8 Oct: 8 invoices with value (KD 875.350) + 2 sample documents (KD 0) + 1 return (−KD 11.250) = KD 864.100');
    assert.equal(PG.money.title, 'KD 864 invoiced, all clinic invoices within discount limits');
    assert.ok(PG.money.concentration && PG.money.concentration.net === 529.25);
    assert.deepEqual(PG.money.mix.map(m => m.key), ['existing', 'newAccounts', 'channel', 'returns']);
    // the closed month (day 8): September for the two people with a file and a target
    assert.ok(PG.closed && /^September closed at \d+% of target: KD [\d,]+ of KD 20,500$/.test(PG.closed.title), PG.closed && PG.closed.title);
    const gc = PG.closed.people.find(p => p.rep === 'Dr. Ghaith');
    assert.ok(gc.noTarget && !PG.closed.team.people.includes('Dr. Ghaith'));               // his clinics' September sales count, but he had no September target
    // the month: the gap in KD and working days, and a plan with names
    assert.deepEqual([PG.plan.workdays.total, PG.plan.workdays.done, PG.plan.workdays.left], [21, 6, 15]);
    assert.ok(/^October: KD [\d,]+ to go in 15 working days — the plan$/.test(PG.plan.title), PG.plan.title);
    assert.ok(PG.plan.levers.some(l => l.key === 'orders' && l.big === 'KD 198'));
    assert.ok(PG.plan.levers.some(l => l.key === 'key' && /still to visit in October/.test(l.text)));
    assert.equal(PG.plan.ask, 'Approve two Sonicare demo units for Juniper and Lotus');
    // new business in KD; the cover never leads with the presenter's own sale (R11)
    assert.equal(PG.newBiz.title, 'KD 180 new business: 1 new account, 1 first-time product');
    assert.equal(PG.cover, 'KD 180 of new business: new account Oasis and 1 first-time product');
    // the people: the same rows for everyone, money first
    const g = PG.people.find(p => p.rep === 'Dr. Ghaith'), r = PG.people.find(p => p.rep === 'Renova');
    assert.deepEqual([g.money.big, r.money.big], ['KD 530', 'KD 184']);
    assert.ok(/^New account Oasis/.test(r.signature.line) && r.signature.proof === 'SINV7191');
    assert.ok(/^Order at Dr\. Faris/.test(g.signature.line) && g.signature.big === 'KD 520');
    assert.ok(PG.people.every(p => p.money && p.month && 'facts' in p));
    // price: the samples (2 documents, list value) and the returns against the limit
    assert.deepEqual([PG.price.samples.docs, PG.price.samples.gross, PG.price.returns.week], [2, 22, 1.3]);
    // the close: commitments and the recap in page 2's words (R12)
    assert.ok(PG.close.commits.length >= 2 && PG.close.recap.startsWith('This week: KD 864 invoiced · KD 180 new business'));
    assert.equal(S.all.find(i => i.key === 'seeds').big, '2');
    // the panel's rules: the plan says the fair yardstick and the plain arithmetic; the people share one month line
    assert.equal(PG.plan.sameDays, 'Same days of September: KD 2,160 · September closed at KD 8,680');
    assert.ok(/^Needed: KD [\d,]+ a working day · so far: KD [\d,]+ a working day$/.test(PG.plan.perDayLine), PG.plan.perDayLine);
    assert.ok(PG.people.every(p => /^October to date: /.test(p.month.text)), PG.people.map(p => p.month.text));
    assert.equal(PG.people.find(p => p.rep === 'Dr. Ghaith').closedLine, 'September closed: KD 40 (no target)');
    assert.ok(/^Next week: 3 key accounts, 1 prospect and KD 198 to invoice$/.test(PG.next.title), PG.next.title);
    assert.ok(/^Key accounts: 1 of the 3 booked; visit the rest, first Juniper Dental Center \(KD 9,900\)/.test(PG.close.commits[0].text), PG.close.commits[0].text);
    assert.equal(S.momentum.length, 0);                                                         // the week's sales do not lead: no 8-week page
  });
  test('weeklyPages: an invoice above its discount limit is never the hero or a signature; the cover rule; the month counts to the ERP cut-off', () => {
    const { data, reps } = realWeekData();
    const W = core.weeklyReport(data, { end: '2026-10-08', reps });
    const trend = core.monthlyTrend(data, { reps, end: '2026-10-08', months: 3 });
    // Oasis's first order (SINV7191) above its limit: the hero and Renova's signature move on to an invoice within limits
    const W1 = JSON.parse(JSON.stringify(W)); W1.margin.over = [{ doc: 'SINV7191', account: 'Oasis', pct: 45, limit: 35 }];
    const P1 = core.weeklyStory(W1, { presenter: 'Dr. Ghaith', trend }).pages;
    assert.notEqual(P1.newBiz.wins[0].doc, 'SINV7191');
    assert.ok(P1.newBiz.wins.find(w => w.doc === 'SINV7191').overLimit);
    assert.ok(!/Oasis/.test((P1.people.find(p => p.rep === 'Renova').signature || {}).line || ''));
    // the presenter's own new business above half the figure: the cover falls back to the week's money line
    const P2 = core.weeklyStory(W, { presenter: 'Renova', trend }).pages;
    assert.equal(P2.cover, P2.money.title);
    // a closed month that rose in KD and % leads the cover on days 1–10
    const T3 = JSON.parse(JSON.stringify(trend)), sep = T3.months[T3.months.length - 2], aug = T3.months[T3.months.length - 3];
    reps.forEach(r => { if(sep.byRep[r] && aug.byRep[r]){ aug.byRep[r].sales = 100; aug.byRep[r].target = 1000; aug.byRep[r].pct = 0.1; sep.byRep[r].target = 1000; sep.byRep[r].sales = 900; sep.byRep[r].pct = 0.9; } });
    const P3 = core.weeklyStory(W, { presenter: 'Dr. Ghaith', trend: T3 }).pages;
    assert.ok(/^September closed at 90% of target: KD [\d,]+ of KD [\d,]+ \(August 10%\)$/.test(P3.cover), P3.cover);
    // the ERP stops on 7 Oct: day 7, 5 of 21 working days gone, 16 left
    const W4 = JSON.parse(JSON.stringify(W)); W4.salesTo = '2026-10-07';
    const P4 = core.weeklyStory(W4, { presenter: 'Dr. Ghaith', trend }).pages;
    assert.deepEqual([P4.plan.day, P4.plan.workdays.done, P4.plan.workdays.left], [7, 5, 16]);
  });
  test('storyGate: rises, records, streaks and materiality follow the deck rules R2–R6', () => {
    const g = core.storyGate;
    assert.equal(g.rise(17, 14, false), true); assert.equal(g.rise(15, 14, false), false);        // +1 is not a rise
    assert.equal(g.rise(4600, 4500, true), false); assert.equal(g.rise(5000, 4500, true), true);   // +2.2% is not; +11.1% and +KD 500 is
    assert.equal(g.rise(5, null, false), false);                                                    // no baseline, no rise
    assert.equal(g.record([null, null, null, null, null, null, 269, 530]), false);                  // one earlier week: no "best of 8"
    assert.equal(g.record([7, 25, 13, 14, 31, 11, 14, 17]), false);
    assert.equal(g.record([7, 25, 13, 14, 31, 11, 14, 32]), true);
    assert.equal(g.record([0, 0, 0, 5, 6]), false);                                                 // a single earlier week above zero is no record
    assert.equal(g.streak([null, null, 5, 16, 12, 6, 28, 3]), 6); assert.equal(g.streak([3, 0, 2]), 1); assert.equal(g.streak([3, 4, null]), 0);
    assert.equal(g.material(100, 24000), false); assert.equal(g.material(1500, 24000), true); assert.equal(g.material(1300, 24000), true);
    assert.equal(g.rank([7, 25, 13, 14, 31, 11, 14, 17]), 3);
    assert.equal(g.pctOk(14, false), true); assert.equal(g.pctOk(9, false), false); assert.equal(g.pctOk(200, true), false);
  });
  test('teamSalesLikeForLike: weeks compare the same people only', () => {
    const W = { reps: ['Mariam', 'Renova', 'Dr. Ghaith'], history: [
      { byRep: { Mariam: 100, Renova: 200, 'Dr. Ghaith': null } }, { byRep: { Mariam: 150, Renova: null, 'Dr. Ghaith': null } }, { byRep: { Mariam: 50, Renova: 60, 'Dr. Ghaith': 530 } }] };
    const t = core.teamSalesLikeForLike(W);                         // the people covered this week AND last week: Mariam only
    assert.deepEqual(t.people, ['Mariam']); assert.deepEqual(t.values, [100, 150, 50]);
  });
  test('foldProducts: lines that share one photo become one family; clinics counted once', () => {
    const P = [{ product: 'OS40M Strips', brand: 'intensiv', qty: 3, net: 105, accountKeys: ['a', 'b'] }, { product: 'Swingle', brand: 'intensiv', qty: 1, net: 380, accountKeys: ['a'] },
      { product: 'OS80XC Strips', brand: 'intensiv', qty: 2, net: 70, accountKeys: ['b'] }, { product: 'Imprelon S+', brand: 'scheu', qty: 1, net: 155, accountKeys: ['s'] }];
    const f = core.foldProducts(P, p => /Strips/.test(p.product) ? { key: 'strips', display: 'Intensiv Ortho-Strips' } : null);
    assert.deepEqual(f.map(x => [x.display, x.qty, x.net, x.accounts, x.members.length]), [['Swingle', 1, 380, 1, 1], ['Intensiv Ortho-Strips', 5, 175, 2, 2], ['Imprelon S+', 1, 155, 1, 1]]);
  });
  test('weeklyReport: margin kept, expansion pipeline and satisfaction signals', () => {
    const row = (d, doc, cust, gross, net, type) => [d, doc, type ? 1 : 0, 'P', 1, gross, net, 0, 'Mariam Sample', 'Intensiv', cust, 'Clinics', 0, ''];
    const clinics = [{ id: 'a', name: 'Alpha', rep: 'Mariam', cls: 'A' }, { id: 'b', name: 'Beta', rep: 'Mariam', cls: 'B' }, { id: 'c', name: 'Gamma', rep: 'Mariam', cls: 'B' }, { id: 'z', name: 'Zeta', rep: 'Mariam', cls: 'C' }];
    const T = (d, h) => d + 'T' + h + ':00';
    const data = { today: '2026-10-08', clinics, erpMap: {},
      erpSales: { periods: [{ id: 'p', from: '2026-07-01', to: '2026-10-08', repMap: { 'Mariam Sample': 'Mariam' }, rows: [
        row('2026-07-05', 'S0', 'Alpha', 100, 80), row('2026-07-06', 'S00', 'Beta', 100, 80),
        row('2026-09-28', 'S1', 'Alpha', 100, 70),                       // last week: 30%
        row('2026-10-05', 'S2', 'Alpha', 100, 80),                       // A: 20%, within 40
        row('2026-10-06', 'S3', 'Beta', 50, 40),                         // B: 20%, within 35
        row('2026-10-06', 'S4', 'Beta', 20, 0),                          // an all-free document: a sample, not a sale
        row('2026-10-07', 'R1', 'Beta', 0, -6, true)] }] },             // a return: 6 of 120 sold = 5%
      visits: [{ id: 'v1', date: '2026-10-05', rep: 'Mariam', clinicId: 'a', mood: 'pleased' }, { id: 'v2', date: '2026-10-06', rep: 'Mariam', clinicId: 'z', mood: 'pleased' },
        { id: 'v3', date: '2026-10-07', rep: 'Mariam', clinicId: 'z', mood: 'neutral' }, { id: 'v4', date: '2026-10-07', rep: 'Mariam', clinicId: 'c', mood: 'pleased' }],
      events: [{ id: 'e1', kind: 'issue', type: 'request', rep: 'Mariam', clinicId: 'a', at: T('2026-10-05', '09:00'), resolvedAt: T('2026-10-05', '15:00') }] };
    const w = core.weeklyReport(data, { end: '2026-10-08', reps: ['Mariam'] });
    assert.deepEqual([w.margin.invoices, w.margin.discount, w.margin.withinLimit], [2, 20, 1]);           // (150 − 120) / 150
    assert.equal(w.history[6].discount, 30); assert.equal(w.margin.avgPrev, 30);
    assert.deepEqual([w.expansion.territory, w.expansion.active], [4, 2]);
    assert.deepEqual(w.expansion.pipeline.map(p => [p.clinic, p.visits]), [['Zeta', 2], ['Gamma', 1]]);   // visited, no invoice in 90 days
    assert.deepEqual(w.satisfaction.repeatAccounts, ['Alpha', 'Beta']);
    assert.deepEqual([w.satisfaction.requests, w.satisfaction.answeredOnTime, w.satisfaction.returnsPct], [1, 1, 5]);
    assert.deepEqual(w.satisfaction.moods, { pleased: 3, neutral: 1, concerned: 0 });
    const hl = core.weeklyHighlights(w);
    assert.ok(hl.some(t => /^More margin kept: average discount 20% against 30%/.test(t)), hl);
    assert.ok(hl.some(t => /^Every invoice within the discount limits \(2 invoices/.test(t)));
    assert.ok(hl.some(t => /^Doctors pleased on 3 of 4 visits/.test(t)));
    assert.ok(hl.some(t => /^2 clinics in the pipeline/.test(t)));
    assert.ok(hl.some(t => /^Every client request answered on time \(1\)/.test(t)));
  });
  test('catalogGaps: the Intensiv list and products of brands the catalog lacks, priced from the invoices; services never', () => {
    const products = [{ id: 'p1', name: 'Sonicare 4100', brand: 'Philips' }, { id: 'OS40M-DS/3', name: 'Old strip name', brand: 'Intensiv' }];
    const R = (product, brand, qty, gross, date, type) => ({ product, brand, qty, gross, net: gross, date: date || '2026-10-01', type: type || 'invoice' });
    const rows = [
      R('OS80XC Intensiv Ortho-Strips Coarse, Double-Sided REDUCTION', 'Intensiv', 2, 70, '2026-09-20'),
      R('Bio Gel A', 'B&L Biotech', 1, 9), R('Bio Gel A', 'B&L Biotech', 2, 18, '2026-10-03'), R('Bio Gel A', 'B&L Biotech', 1, 12), R('Bio Gel A', 'B&L Biotech', 1, 0),
      R('Bio Gel A', 'B&L Biotech', -1, -9, '2026-10-04', 'return'),
      R('Sonicare 4300', 'Philips Export BV', 1, 49),                    // Philips is in the catalog: not offered
      R('Inspection Fee for Intensiv Handpiece', 'Maintenance ', 1, 10), R('Delivery', 'Delivery Charge', 1, 2), R('Kit A', 'Combo/Bundle/Kit', 1, 30),
      R('Tepe poster', 'Tepe - Marketing Materials / Items', 1, 0)];
    // the list carries no prices (the code is public, v121): a listed item is priced from the invoices, or not at all
    const builtIn = [{ id: 'OS40M-DS/3', name: 'OS40M Intensiv Ortho-Strips Coarse, Double-Sided CONTOURING', brand: 'Intensiv' },
      { id: 'OS80XC-DS/3', name: 'OS80XC Intensiv Ortho-Strips Coarse, Double-Sided REDUCTION', brand: 'Intensiv' },
      { id: 'IPR-DC Set', name: 'Intensiv IPR-Distancecontrol', brand: 'Intensiv' }];
    const g = core.catalogGaps(products, rows, builtIn);
    assert.deepEqual(g.map(x => [x.product.brand, x.product.name, x.product.price, x.source, x.sold]), [
      ['B&L Biotech', 'Bio Gel A', 9, 'erp', 5],                            // usual price 9 (twice) over 12; the return is not "sold"
      ['Intensiv', 'Intensiv IPR-Distancecontrol', null, 'list', 0],        // never sold in the files: no price, never a made-up one
      ['Intensiv', 'OS80XC Intensiv Ortho-Strips Coarse, Double-Sided REDUCTION', 35, 'list', 2]]); // 2 for 70 on the invoice; OS40M is in by its code
    assert.equal(g[0].last, '2026-10-03'); assert.equal(g[2].last, '2026-09-20');
    assert.equal(g[0].product.id, 'erp-bio-gel-a');
    g[2].product.price = 1; assert.equal(builtIn[1].price, undefined);   // a copy, never the list itself
    assert.equal(core.catalogGaps(products, rows, [{ id: 'X', name: 'OS80XC Intensiv Ortho-Strips Coarse, Double-Sided REDUCTION', brand: 'Intensiv', price: 30 }])[1].product.price, 30); // a price given stays
    assert.deepEqual(core.catalogGaps(products.concat(g.map(x => x.product)), rows, builtIn), []);
  });
  test('productDuplicates: products sharing an item code, or a barcode read as a GTIN, are listed for review — nothing changes', () => {
    const P = [
      { id: 'WP-450ME', name: 'Charger', brand: 'Waterpik', barcode: '73950271028', price: 4, _key: 'WP-450ME' },
      { id: 'WP-450ME', name: 'Cordless Plus', brand: 'Waterpik', barcode: '073950271028', price: 35, _key: 'WP-450ME#2' }, // UPC with its leading zero
      { id: ' wp-450me', name: 'Reservoir', brand: 'Waterpik', barcode: '' },                         // same code, other spacing and case
      { id: 'TB-1', name: 'Tip A', brand: 'Waterpik', barcode: '0001234567' }, { id: 'TB-2', name: 'Tip B', brand: 'Waterpik', barcode: '1234567' },
      { id: 'X', name: 'Short code', brand: 'Other', barcode: '00012' }, { id: 'Y', name: 'Short code 2', brand: 'Other', barcode: '12' }, // under 6 digits: no barcode
      { id: 'U1', name: 'Unique', brand: 'Other', barcode: '5012345678900' }, null, { name: 'No code' }];
    const before = JSON.stringify(P);
    const d = core.productDuplicates(P);
    assert.deepEqual(d.sku.map(g => [g.value, g.items.map(x => x.name)]), [['WP-450ME', ['Charger', 'Cordless Plus', 'Reservoir']]]);
    assert.deepEqual(d.barcode.map(g => [g.value, g.items.map(x => x.name)]), [['1234567', ['Tip A', 'Tip B']], ['73950271028', ['Charger', 'Cordless Plus']]]);
    assert.deepEqual(d.sku[0].items.map(x => x.key), ['WP-450ME', 'WP-450ME#2', ' wp-450me']);    // each opens its own product
    assert.equal(d.products, 5);                                // a product in two groups counts once
    assert.equal(JSON.stringify(P), before);                    // nothing merged, nothing removed
    assert.deepEqual(core.productDuplicates([]), { sku: [], barcode: [], products: 0 });
    assert.deepEqual(core.productDuplicates([{ id: 'A', barcode: '501234567890' }, { id: 'B', barcode: '501234567891' }]), { sku: [], barcode: [], products: 0 });
    // the review report: a header and one tab-separated line per product in a group
    const rep = core.productDuplicatesReport(d).split('\n');
    assert.equal(rep.length, 1 + 3 + 4);
    assert.deepEqual(rep[0].split('\t'), ['Shared', 'Value', 'Product', 'Brand', 'Item code', 'Barcode', 'Price (KD)']);
    assert.deepEqual(rep[1].split('\t'), ['Item code', 'WP-450ME', 'Charger', 'Waterpik', 'WP-450ME', '73950271028', '4.000']);
    assert.deepEqual(rep[4].split('\t'), ['Barcode', '1234567', 'Tip A', 'Waterpik', 'TB-1', '0001234567', '']);
    const f = core.productDuplicatesReport({ sku: [{ value: 'A', items: [{ name: '=HYPERLINK("x")', brand: 'B\tC', id: 'A', barcode: '', price: null }] }], barcode: [] }).split('\n')[1].split('\t');
    assert.deepEqual([f[2], f[3]], ["'=HYPERLINK(\"x\")", 'B C']);       // a formula is pasted as text; a tab never splits a cell
  });
  test('monthlyTrend: month by month with each month\'s own target, same-day comparison, no invented zeros', () => {
    const row = (d, doc, cust, net, product) => [d, doc, 0, product || 'P', 1, net, net, 0, 'Mariam Sample', 'Intensiv', cust, 'Clinics', 0, ''];
    const clinics = [{ id: 'a', name: 'Alpha Dental', rep: 'Mariam', cls: 'A', doctors: [] }, { id: 'b', name: 'Beta Clinic', rep: 'Mariam', cls: 'B', doctors: [] }];
    const data = { today: '2026-10-08', clinics, erpMap: {},
      targets: { Mariam: { revenue: 1000, month: '2026-10' }, _history: { '2026-09': { Mariam: { revenue: 800 } }, '2026-08': { Mariam: { revenue: 900 } } } },
      erpSales: { periods: [{ id: 'p', from: '2026-08-01', to: '2026-10-08', repMap: { 'Mariam Sample': 'Mariam' }, rows: [
        row('2026-08-03', 'S1', 'Alpha Dental', 100), row('2026-08-20', 'S2', 'Alpha Dental', 200),
        row('2026-09-02', 'S3', 'Alpha Dental', 150), row('2026-09-06', 'S4', 'Beta Clinic', 50), row('2026-09-25', 'S5', 'Alpha Dental', 300),
        row('2026-10-01', 'S6', 'Alpha Dental', 100), row('2026-10-05', 'S7', 'Alpha Dental', 80, 'Sonic 4300')] }] },
      visits: [
        { id: 'v1', date: '2026-08-04', rep: 'Mariam', clinicId: 'a', doctorIds: ['d1'] }, { id: 'v2', date: '2026-08-11', rep: 'Mariam', clinicId: 'a', doctorIds: ['d1'] },
        { id: 'v3', date: '2026-09-07', rep: 'Mariam', clinicId: 'b' }, { id: 'v4', date: '2026-09-08', rep: 'Mariam', clinicId: 'b', callOnly: true },
        { id: 'v5', date: '2026-10-04', rep: 'Mariam', clinicId: 'a', doctorIds: ['d1'] }, { id: 'v6', date: '2026-10-05', rep: 'Mariam', clinicId: 'a', doctorIds: ['d2'] },
        { id: 'v7', date: '2026-10-06', rep: 'Mariam', clinicId: 'b' }] };
    const tr = core.monthlyTrend(data, { reps: ['Mariam', 'Renova'], months: 4, settings: {} });
    assert.deepEqual(tr.months.map(m => m.month), ['2026-08', '2026-09', '2026-10']);   // July: no file, no visit → dropped
    const M = tr.months.map(m => m.byRep.Mariam);
    assert.deepEqual(M.map(x => x.sales), [300, 500, 180]);
    assert.deepEqual(M.map(x => x.target), [900, 800, 1000]);                           // each month's own DSR target
    assert.deepEqual(M.map(x => x.sameDays), [100, 200, 180]);                          // 1st–8th of each month
    assert.deepEqual(M.map(x => x.fieldVisits), [2, 1, 3]);                             // the call is not a field visit
    assert.deepEqual(M.map(x => x.doctorsMet), [1, 0, 2]);
    assert.deepEqual(M.map(x => x.newAccounts), [null, 1, 0]);                          // first month of the files: not measurable
    assert.deepEqual(M.map(x => x.placements), [null, 0, 1]);
    assert.equal(M[2].perDay, 0.5); assert.equal(tr.months[2].partial, true); assert.equal(tr.months[1].partial, false);
    assert.equal(typeof M[2].kpi, 'number'); assert.equal(tr.months[0].byRep.Renova.kpi, null);   // nothing logged: no score
    assert.ok(tr.months.every(m => m.byRep.Renova.sales === null));                     // her salesman is in no file: no figure, never 0
    assert.equal(tr.months[1].team.pct, 0.625);
    assert.deepEqual(core.targetOf(data, 'Mariam', '2026-07'), {});
  });
  test('a sales file holding only one salesman never reports the others as "0 to date"', () => {
    const row = (d, sm, net) => [d, 'SINV' + d + sm.length, 0, 'x', 1, net, net, 0, sm, 'Intensiv', 'Some Customer', 'Clinics', 0, ''];
    const data = (repMap, rows) => ({ today: '2026-10-07', clinics: [], erpMap: {}, erpSales: { periods: [{ id: 'p', from: '2026-10-05', to: '2026-10-05', repMap, rows }] } });
    // his own export: Mariam's salesman is not in it at all
    let d = data({ 'Ghaith Al Sample': 'Dr. Ghaith' }, [row('2026-10-05', 'Ghaith Al Sample', 21.25)]);
    assert.equal(core.monthAchievement('Dr. Ghaith', d).amount, 21.25);
    let m = core.monthAchievement('Mariam', d);
    assert.equal(m.amount, 0); assert.doesNotMatch(m.src, /^ERP to/); assert.match(m.src, /no invoice/i); assert.equal(m.complete, false);
    // a team export that carries her salesman but no line of hers that day: a true zero
    d = data({ 'Ghaith Al Sample': 'Dr. Ghaith', 'Mariam Sample': 'Mariam' }, [row('2026-10-05', 'Ghaith Al Sample', 21.25)]);
    m = core.monthAchievement('Mariam', d);
    assert.equal(m.amount, 0); assert.equal(m.src, 'ERP to Oct 5');
  });
  test('clinic distribution file: repeated headers, shared owners, totals and summary blocks skipped', () => {
    const H = ['Name', 'Account', 'Previous rep', 'Now with', 'Avg / month (KD)'];
    const sheets = [{ name: 'Clinic distribution', rows: [
      ['Clinic distribution – October'], [],
      H, ['Ghaith', 'Hilal Dental Center', 'Mariam', 'Ghaith', 2382], ['Ghaith', 'Orion Dental Centers', 'Renova', 'Ghaith', 1284],
      ['Ghaith', 'DFC - Dr. Faris Al Sample Dental Centers', 'Mariam', 'Ghaith', 374], ['Ghaith total (3 accounts)', null, null, null, 4040],
      H, ['Mariam', 'Dr. Faris Al Sample Pharmacy ( Al Soor )', 'Mariam', 'Mariam', 172], ['Mariam', 'Bayside Clinic', 'Mariam', 'Mariam', 90],
      ['Renova', 'Dr.Tooth Dental Care Center Shaab', 'Renova', 'Renova', 2], ['Renova', 'Mira Dental Speciality Center', 'Renova', 'Renova', 2],
      H, ['Shared', 'Ministry Of Health', 'Mariam', 'Mariam + Ghaith', 600], ['Shared', 'Jahra Hospital (MOH)', '—', 'Renova + Ghaith', 0],
      ['Shared', 'Nowhere Clinic', 'Mariam', 'Somebody Else', 0],
      ['Name', 'Accounts', 'Avg / month (KD)', 'Share'], ['Ghaith', 5, 5433, 0.48], ['Team', 57, 11161, 1]] }];
    const reps = ['Mariam', 'Renova', 'Dr. Ghaith'];
    const d = core.parseDistribution(sheets, reps);
    assert.equal(d.rows.length, 9);                                            // summary block and totals ignored
    assert.deepEqual(d.rows.find(r => r.account === 'Ministry Of Health').owners, ['Mariam', 'Dr. Ghaith']);
    assert.equal(d.rows.find(r => r.account === 'Ministry Of Health').shared, true);
    assert.deepEqual(d.badOwners, [{ account: 'Nowhere Clinic', owner: 'Somebody Else' }]);
    const clinics = [
      { id: 'b', name: 'Hilal Dental Center', rep: 'Mariam' },
      { id: 'a1', name: 'Orion Dental Center Jahra', rep: 'Renova' }, { id: 'a2', name: 'Orion Dental Center Shaab', rep: 'Renova' },
      { id: 'n1', name: 'Dr. Faris Al Sample Dental Center - Sharq', rep: 'Mariam' }, { id: 'np', name: 'Dr. Faris Al Sample Pharmacy ( Al Soor )', rep: 'Mariam' },
      { id: 'g', name: 'Bayside Clinic', rep: 'Mariam' }, { id: 'gm', name: 'Bayside Medical Service', rep: 'Renova' },
      { id: 't', name: 'Dr. Tooth Dental Care, Mangaf', rep: 'Mariam' }, { id: 'me', name: 'Mira Dental', rep: 'Renova' },
      { id: 'moh', name: 'Ministry Of Health', rep: 'Mariam' }, { id: 'ih', name: 'Sample General Hospital', rep: 'Renova' },
      { id: 'x', name: 'Closed Clinic', rep: 'Mariam', cls: 'Closed' }];
    const plan = core.planDistribution(d, clinics, {}, '2026-10-01');
    const ch = Object.fromEntries(plan.changes.map(c => [c.clinicId, c]));
    assert.deepEqual(Object.keys(ch).sort(), ['a1', 'a2', 'b', 'moh', 'n1']);  // both Orion branches, the DFC clinic, the ministry
    assert.equal(ch.n1.to, 'Dr. Ghaith'); assert.equal(ch.moh.shared, true); assert.equal(ch.moh.to, 'Mariam');
    assert.ok(!ch.np && !ch.t && !ch.gm && !ch.ih);                             // pharmacy, other Dr. Tooth branch, look-alikes untouched
    assert.deepEqual(plan.missing.map(m => m.account).sort(), ['Dr.Tooth Dental Care Center Shaab', 'Jahra Hospital (MOH)']);
    assert.ok(plan.same.some(x => x.clinicId === 'me'));                        // "Mira Dental" already Renova's: no change, not missing
    const n = core.applyDistributionPlan(plan, clinics, reps);
    assert.equal(n, 5);
    const c = id => clinics.find(x => x.id === id);
    assert.deepEqual([c('b').rep, c('b').prevRep, c('b').repSince], ['Dr. Ghaith', 'Mariam', '2026-10-01']);
    assert.deepEqual([c('moh').rep, c('moh').shared, c('moh').sharedSince, c('moh').prevRep], ['Mariam', true, '2026-10-01', undefined]);
    assert.equal(c('np').rep, 'Mariam');
    // applying the same file again changes nothing
    assert.equal(core.planDistribution(d, clinics, {}, '2026-10-01').changes.length, 0);
  });
  test('a shared account counts each invoice for whoever issued it (from sharedSince)', () => {
    const cl = [{ id: 'moh', name: 'Ministry Of Health', rep: 'Mariam', shared: true, sharedSince: '2026-10-01' }];
    const rm = { 'Ghaith Al Sample': 'Dr. Ghaith', 'Mariam Sample': 'Mariam' };
    const row = (d, sm) => ({ customer: 'Ministry Of Health', salesman: sm, date: d, net: 10 });
    assert.equal(core.erpRowRep(row('2026-10-05', 'Ghaith Al Sample'), cl, {}, rm), 'Dr. Ghaith'); // his invoice is his
    assert.equal(core.erpRowRep(row('2026-10-05', 'Mariam Sample'), cl, {}, rm), 'Mariam');
    assert.equal(core.erpRowRep(row('2026-10-05', 'Someone Else'), cl, {}, rm), null);           // not the team's: nobody's
    assert.equal(core.erpRowRep(row('2026-09-20', 'Ghaith Al Sample'), cl, {}, rm), 'Mariam');    // before sharing: the owner's, closed months never move
    assert.equal(core.erpRowRep(row('2026-10-05', 'Ghaith Al Sample'), [{ id: 'moh', name: 'Ministry Of Health', rep: 'Mariam' }], {}, rm), 'Mariam'); // not shared: territory rule
  });
  test('a clinic handed over keeps lines before repSince with the previous rep', () => {
    const cl = [{ id: 'b', name: 'Hilal Dental Center', rep: 'Dr. Ghaith', prevRep: 'Mariam', repSince: '2026-10-01' }];
    const row = d => ({ customer: 'Hilal Dental Center', salesman: 'Mariam Sample', date: d, net: 10 });
    assert.equal(core.erpRowRep(row('2026-09-30'), cl, {}, {}), 'Mariam');   // September stays hers
    assert.equal(core.erpRowRep(row('2026-10-01'), cl, {}, {}), 'Dr. Ghaith'); // October is his
    assert.equal(core.clinicRepOn({ rep: 'Renova' }, '2026-01-01'), 'Renova');  // no handover → owner
    assert.equal(core.clinicRepOn({ rep: 'Renova', repSince: '2026-10-01' }, '2026-09-01'), 'Renova'); // no prevRep → owner
    // month-to-date follows the same rule: a September file is still Mariam's
    const data = { today: '2026-09-28', clinics: cl, erpMap: {}, erpSales: { periods: [{ id: 'p', from: '2026-09-01', to: '2026-09-27',
      repMap: { 'Mariam Sample': 'Mariam' }, rows: [[ '2026-09-20', 'SINV1', 0, 'x', 1, 100, 80, 0, 'Mariam Sample', 'Intensiv', 'Hilal Dental Center', 'Clinics', 0, '' ]] }] } };
    const mtd = core.erpMtd(data);
    assert.equal(mtd.Mariam && mtd.Mariam.amount, 80);
    assert.equal(mtd['Dr. Ghaith'], undefined);
  });
  test('matchCustomer: channels, fuzzy clinic names, manual overrides', () => {
    const clinics = [
      { id: 'c1', name: 'Dr. Faris Al Sample Pharmacy ( Al Soor )' },
      { id: 'c2', name: 'Hilal Dental Center' },
    ];
    assert.equal(core.matchCustomer('My Fatoorah HX', clinics, {}).channel, true);
    assert.equal(core.matchCustomer('Dr. Faris Al Sample Pharmacy ( Al Soor ) WF', clinics, {}).clinicId, 'c1');
    assert.equal(core.matchCustomer('Hilal Dental Center', clinics, {}).clinicId, 'c2');
    assert.equal(core.matchCustomer('Totally Unknown Co', clinics, {}).clinicId, null);
    assert.equal(core.matchCustomer('X', clinics, { 'X': 'c2' }).clinicId, 'c2');
    assert.equal(core.matchCustomer('X', clinics, { 'X': '@channel' }).channel, true);
    assert.equal(core.matchCustomer('X', clinics, { 'X': '@ignore' }).ignored, true);
  });
  test('matchCustomer keeps branches separate and reports ambiguity instead of guessing', () => {
    const branches = [
      { id: 'sal', name: 'Orion Clinic - Salmiya', rep: 'Renova' },
      { id: 'haw', name: 'Orion Clinic - Hawally', rep: 'Renova' },
      { id: 'noor', name: 'Al-Noor Dental Center', rep: 'Renova' },
    ];
    // A branch-specific name resolves to that exact branch.
    assert.equal(core.matchCustomer('Orion Clinic Salmiya', branches, {}).clinicId, 'sal');
    assert.equal(core.matchCustomer('Orion Clinic Hawally', branches, {}).clinicId, 'haw');
    // A bare parent name tying two branches of ONE family resolves to the
    // family (counted once under its primary branch) — the supervisor asked
    // that multi-branch clinics never split or double across branches.
    const fam = core.matchCustomer('Orion Clinic', branches, {});
    assert.equal(fam.method, 'family');
    assert.equal(fam.clinicId, 'haw'); // deterministic: sorted first branch id
    assert.equal(fam.branches, 2);
    // A tie across DIFFERENT owners is still ambiguous — never guessed.
    const twoReps = [
      { id: 'a1', name: 'Shifa Clinic - Salmiya', rep: 'Mariam' },
      { id: 'a2', name: 'Shifa Clinic - Hawally', rep: 'Renova' },
    ];
    const amb = core.matchCustomer('Shifa Clinic', twoReps, {});
    assert.equal(amb.clinicId, null);
    assert.equal(amb.ambiguous, true);
    // A spacing/spelling variant matches via the de-spaced fallback.
    assert.equal(core.matchCustomer('Alnoor Medical Co', branches, {}).clinicId, 'noor');
    // A manual override always beats an otherwise-ambiguous name.
    assert.equal(core.matchCustomer('Orion Clinic', branches, { 'Orion Clinic': 'haw' }).clinicId, 'haw');
  });
  test('matchCustomer with the list prepared once (the dashboard\'s pass) answers exactly as without it', () => {
    const lists = [
      [{ id: 'c1', name: 'Dr. Faris Al Sample Pharmacy ( Al Soor )' }, { id: 'c2', name: 'Hilal Dental Center' }],
      [{ id: 'sal', name: 'Orion Clinic - Salmiya', rep: 'Renova' }, { id: 'haw', name: 'Orion Clinic - Hawally', rep: 'Renova' }, { id: 'noor', name: 'Al-Noor Dental Center', rep: 'Renova' }],
      [{ id: 'a1', name: 'Shifa Clinic - Salmiya', rep: 'Mariam' }, { id: 'a2', name: 'Shifa Clinic - Hawally', rep: 'Renova' }, { id: 'a3', name: 'مركز الشفاء لطب الأسنان', rep: 'Mariam' }],
      [{ id: 'f1', name: 'Fern Dental North', rep: 'Mariam' }, { id: 'f2', name: 'Fern Dental South', rep: 'Mariam' }, { id: 'f3', name: 'Fernhill Clinic', rep: 'Renova' }, { id: 'x', name: '' },
        { id: 'bp', name: 'Blue Pearl Dental', rep: 'Renova' }],
      [] ];
    const names = ['My Fatoorah HX', 'Dr. Faris Al Sample Pharmacy ( Al Soor ) WF', 'Hilal Dental Center', 'Totally Unknown Co', 'X', 'Orion Clinic Salmiya', 'Orion Clinic',
      'Shifa Clinic', 'Alnoor Medical Co', 'Fern Dental', 'Fern Dental North Branch', 'fernhill', 'Fern', 'Dental Clinic', '', '__proto__', 'constructor', 'مركز الشفاء', 'الشفاء', 'Hilal', 'Bluepearl Co', 'BluePearl'];
    const maps = [{}, { X: 'c2', 'Orion Clinic': 'haw', Fern: '@channel', Hilal: '@ignore' }];
    assert.equal(core.matchCustomer('Bluepearl Co', lists[3], {}, core.erpPrepClinics(lists[3])).method, 'fuzzy');   // the de-spaced pass is in the check
    lists.forEach(cl => { const prep = core.erpPrepClinics(cl);
      maps.forEach(map => names.forEach(n => assert.deepEqual(core.matchCustomer(n, cl, map, prep), core.matchCustomer(n, cl, map), n))); });
    // a list the preparation was not made from is matched on its own
    const other = lists[1].concat([{ id: 'o3', name: 'Orion Clinic - Jabriya', rep: 'Mariam' }]);
    assert.deepEqual(core.matchCustomer('Orion Clinic Jabriya', other, {}, core.erpPrepClinics(lists[1])), core.matchCustomer('Orion Clinic Jabriya', other, {}));
  });
  test('dedupeVisits collapses identical double-saves', () => {
    const v = { date: '2026-08-10', rep: 'Mariam', clinicId: 'c2', orderTotal: 0, notes: '' };
    const res = core.dedupeVisits([v, { ...v }, { ...v }, { ...v, clinicId: 'c1' }]);
    assert.equal(res.unique.length, 2);
    assert.equal(res.dupCount, 2);
  });
});

describe('reconcileErp', () => {
  const clinics = [
    { id: 'c1', name: 'Hilal Dental Center', rep: 'Mariam', cls: 'A' },
    { id: 'c2', name: 'Pharmacy Prime', rep: 'Renova', cls: 'A' },
    { id: 'c3', name: 'Glow Dental', rep: 'Mariam', cls: 'B' },
  ];
  const rows = [
    { date: '2026-08-10', doc: 'SINV1', type: 'invoice', net: 100, sret: 0, salesman: 'Mariam Sample', customer: 'Hilal Dental Center', brand: 'TEPE', cls: 'Clinics' },
    { date: '2026-08-11', doc: 'SINV2', type: 'invoice', net: 260, sret: 0, salesman: 'Mariam Sample', customer: 'Glow Dental ( Dr. Noor )', brand: 'Intensiv', cls: 'Clinics' },
    { date: '2026-08-11', doc: 'SINV3', type: 'invoice', net: 500, sret: 0, salesman: 'Ranova Sample Person', customer: 'My Fatoorah', brand: 'Univet', cls: 'Online Customers' },
    { date: '2026-08-12', doc: 'SRT1', type: 'return', net: -30, sret: 30, salesman: 'Ranova Sample Person', customer: 'Jasmin Clinic', brand: 'FLASH', cls: 'Clinics' },
  ];
  const visits = [
    { date: '2026-08-10', rep: 'Mariam', clinicId: 'c1', orderTaken: true, orderTotal: 95 },
    { date: '2026-08-10', rep: 'Mariam', clinicId: 'c1', orderTaken: true, orderTotal: 95 }, // duplicate save
    { date: '2026-08-11', rep: 'Renova', clinicId: 'c2', orderTaken: false },
  ];
  const repMap = { 'Mariam Sample': 'Mariam', 'Ranova Sample Person': 'Renova' };
  const opts = { rows, visits, clinics, erpMap: {}, repMap, from: '2026-08-06', to: '2026-08-13' };

  test('matches visited+invoiced clinics and computes linkage', () => {
    const rec = core.reconcileErp(opts);
    const mariam = rec.perRep.find(r => r.rep === 'Mariam');
    assert.equal(mariam.erp.net, 360);
    // Hilal: visited AND invoiced → matched.
    assert.equal(mariam.matched.length, 1);
    assert.equal(mariam.matched[0].clinicId, 'c1');
    assert.equal(mariam.matched[0].net, 100);
    // Glow Dental: invoiced (fuzzy-matched to c3) but never visited.
    assert.ok(mariam.invoicedNoVisit.some(x => x.clinicId === 'c3' && x.net === 260));
    assert.equal(rec.dupRows, 1);
  });
  test('channel sales are separated, not counted as unmatched clinics', () => {
    const rec = core.reconcileErp(opts);
    const renova = rec.perRep.find(r => r.rep === 'Renova');
    assert.equal(renova.erp.channelNet, 500);
    assert.equal(renova.erp.net, 470); // 500 - 30 return
    assert.ok(rec.unmatchedCustomers.includes('Jasmin Clinic'));
    assert.ok(!rec.unmatchedCustomers.includes('My Fatoorah'));
  });
  test('visited clinics with no invoice are listed as pipeline', () => {
    const rec = core.reconcileErp(opts);
    const renova = rec.perRep.find(r => r.rep === 'Renova');
    assert.ok(renova.visitedNoInvoice.some(x => x.clinicId === 'c2'));
  });
  test('manual @ignore mapping removes a customer from the reckoning', () => {
    const rec = core.reconcileErp({ ...opts, erpMap: { 'Jasmin Clinic': '@ignore' } });
    assert.ok(!rec.unmatchedCustomers.includes('Jasmin Clinic'));
  });
  test('a matched clinic\'s sales go to the clinic owner, not the invoice salesman', () => {
    // Smart Clinic belongs to Mariam, but the ERP invoice was booked under a
    // salesman that maps to Renova. Territory attribution credits Mariam.
    const cl = [{ id: 'smart', name: 'Sharp Dental Clinic', rep: 'Mariam', cls: 'A' }];
    const rows = [{ date: '2026-08-10', doc: 'SINV9', type: 'invoice', net: 300, sret: 0,
      salesman: 'Renova Sample', customer: 'Sharp Dental Clinic', brand: 'TEPE', cls: 'Clinics' }];
    const rm = { 'Renova Sample': 'Renova', 'Mariam S': 'Mariam' };
    assert.equal(core.erpRowRep(rows[0], cl, {}, rm), 'Mariam');
    const rec = core.reconcileErp({ rows, visits: [], clinics: cl, erpMap: {}, repMap: rm, from: '2026-08-01', to: '2026-08-31' });
    const mariam = rec.perRep.find(r => r.rep === 'Mariam');
    const renova = rec.perRep.find(r => r.rep === 'Renova');
    assert.ok(mariam && mariam.erp.net === 300);   // credited to the owner
    assert.ok(!renova);                            // not to the invoice salesman's rep
  });
  test('an unmatched / channel customer still falls back to the salesman mapping', () => {
    const cl = [{ id: 'smart', name: 'Sharp Dental Clinic', rep: 'Mariam' }];
    const rm = { 'Renova Sample': 'Renova' };
    // My Fatoorah is a channel, no clinic → salesman decides the rep.
    assert.equal(core.erpRowRep({ salesman: 'Renova Sample', customer: 'My Fatoorah' }, cl, {}, rm), 'Renova');
    // A never-added clinic name → salesman decides.
    assert.equal(core.erpRowRep({ salesman: 'Renova Sample', customer: 'Brand New Place' }, cl, {}, rm), 'Renova');
  });
  test('a phone call is NOT a field visit, so it never fakes a visit→invoice link', () => {
    const rec = core.reconcileErp({ ...opts,
      visits: [{ date: '2026-08-10', rep: 'Mariam', clinicId: 'c1', callOnly: true }] });
    const mariam = rec.perRep.find(r => r.rep === 'Mariam');
    assert.equal(mariam.matched.length, 0);                 // call ≠ visit
    assert.ok(mariam.invoicedNoVisit.some(x => x.clinicId === 'c1')); // Hilal: invoiced, not visited
  });
  test('a joint visit credits the non-lead rep in reconciliation too', () => {
    // Pharmacy Prime (c2) is Renova's clinic → its invoice attributes to Renova;
    // the visit is led by Mariam with Renova joining, so Renova is credited.
    const rec = core.reconcileErp({ ...opts,
      rows: [{ date: '2026-08-10', doc: 'S1', type: 'invoice', net: 100, sret: 0, salesman: 'Mariam Sample', customer: 'Pharmacy Prime', brand: 'TEPE', cls: 'Clinics' }],
      visits: [{ date: '2026-08-10', rep: 'Mariam', withRep: 'Renova', clinicId: 'c2', orderTaken: false }] });
    const renova = rec.perRep.find(r => r.rep === 'Renova');
    assert.ok(renova);
    assert.equal(renova.matched.length, 1);        // owned by Renova + jointly visited → matched
    assert.equal(renova.invoicedNoVisit.length, 0);
  });
  test('customers named like built-in object properties are listed and counted — no crash, nothing leaks into every object (v113 safety)', () => {
    const names = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'];
    const rows = names.map((n, i) => ({ date: '2026-10-07', doc: 'SINV' + i, type: 'invoice', net: 10 + i, sret: 0, salesman: 'Mariam Sample', customer: n, brand: 'TEPE', cls: 'Clinics' }));
    const rec = core.reconcileErp({ rows, visits: [], clinics: [], erpMap: {}, repMap: { 'Mariam Sample': 'Mariam' }, from: '2026-10-01', to: '2026-10-31' });
    assert.deepEqual(rec.unmatchedCustomers.slice().sort(), names.slice().sort());
    const mariam = rec.perRep.find(r => r.rep === 'Mariam');
    assert.equal(mariam.erp.net, 60);
    assert.deepEqual(mariam.invoicedNoVisit.map(x => [x.customer, x.net]).sort(), names.map((n, i) => [n, 10 + i]).sort());
    assert.deepEqual([({}).net, ({}).sret, ({}).docs], [undefined, undefined, undefined]);
  });
});

describe('clinicCoverage', () => {
  const today = '2026-08-13';
  const opts = {
    from: '2026-08-06', to: today, today, repFilter: 'all',
    clinics: [
      { id: 'c1', name: 'Visited Clinic', rep: 'Mariam', cls: 'A', nextFollowUp: '2026-08-20' },
      { id: 'c2', name: 'Overdue Clinic', rep: 'Mariam', cls: 'B', nextFollowUp: '2026-08-10' },
      { id: 'c3', name: 'Never Clinic', rep: 'Renova', cls: 'A' },
      { id: 'c4', name: 'Dormant Clinic', rep: 'Renova', cls: 'B' },
      { id: 'c5', name: 'Due Soon Clinic', rep: 'Mariam', cls: 'C', nextFollowUp: '2026-08-18' },
      { id: 'c6', name: 'Closed Clinic', rep: 'Mariam', cls: 'Closed', nextFollowUp: '2026-08-01' },
      { id: 'c7', name: 'Missed Plan Clinic', rep: 'Renova', cls: 'C' },
    ],
    visits: [
      { rep: 'Mariam', clinicId: 'c1', date: '2026-08-10', orderTaken: true, orderTotal: 120, doctorIds: ['d1', 'd2'] },
      { rep: 'Mariam', clinicId: 'c1', date: '2026-08-12', callOnly: true, contactName: 'Dr. X' },
      { rep: 'Renova', clinicId: 'c4', date: '2026-06-01' }, // long ago → dormant
    ],
    dayPlans: { '2026-08-11': { Renova: [{ id: 'c7', note: '' }] } },
  };
  test('aggregates a visited clinic with orders, calls and contacts', () => {
    const cov = core.clinicCoverage(opts);
    assert.equal(cov.visited.length, 1);
    const c = cov.visited[0];
    assert.equal(c.id, 'c1');
    assert.equal(c.visits, 1);              // one FIELD visit (the call does not count)
    assert.equal(c.calls, 1);              // the call is kept as a sub-metric
    assert.equal(c.orders, 1);
    assert.equal(c.revenue, 120);
    assert.equal(c.contacts, 2);           // 2 doctors on the field visit (call contact excluded)
    assert.equal(c.lastDate, '2026-08-10'); // last FIELD visit, not the later call
    assert.equal(c.detail.length, 1);
  });
  test('a clinic that was only phoned is NOT covered and reads as never-visited', () => {
    const o = { ...opts,
      clinics: [{ id: 'p1', name: 'Phoned Only', rep: 'Mariam', cls: 'A' }],
      visits: [{ rep: 'Mariam', clinicId: 'p1', date: '2026-08-12', callOnly: true }],
      dayPlans: {} };
    const cov = core.clinicCoverage(o);
    assert.equal(cov.stats.visitedCount, 0);
    assert.equal(cov.stats.coveragePct, 0);
    const p1 = cov.needsVisit.find(x => x.id === 'p1');
    assert.ok(p1);
    assert.equal(p1.reasons[0].key, 'never-visited'); // phone contact ≠ a visit
    assert.equal(p1.lastVisit, null);
  });
  test('needsVisit lists the right reasons, most urgent first', () => {
    const cov = core.clinicCoverage(opts);
    const byId = Object.fromEntries(cov.needsVisit.map(c => [c.id, c]));
    assert.equal(byId.c2.reasons[0].key, 'overdue');
    assert.equal(byId.c7.reasons[0].key, 'missed-plan');
    assert.equal(byId.c3.reasons[0].key, 'never-visited');
    assert.equal(byId.c4.reasons[0].key, 'dormant');
    assert.ok(byId.c4.reasons[0].days >= 60);
    // c5 has never been visited at all — that outranks its upcoming follow-up,
    // and applies to every class (dormancy used to be judged for A/B only).
    assert.equal(byId.c5.reasons[0].key, 'never-visited');
    assert.ok(byId.c5.reasons.some(r => r.key === 'due-soon'));
    assert.equal(byId.c6, undefined); // closed clinics never appear
    assert.equal(byId.c1, undefined); // visited clinics are not "needed"
    // ordering: overdue, missed-plan, never-visited (A before C), dormant
    assert.deepEqual(cov.needsVisit.map(c => c.id), ['c2', 'c7', 'c3', 'c5', 'c4']);
  });
  test('every active clinic is either visited or listed — the counts reconcile', () => {
    // c8: visited before the window, not dormant yet, no follow-up flags —
    // used to vanish from both lists, making visited + unvisited ≠ total.
    const o = { ...opts,
      clinics: [...opts.clinics, { id: 'c8', name: 'Quiet Recent', rep: 'Mariam', cls: 'D' }],
      visits: [...opts.visits, { rep: 'Mariam', clinicId: 'c8', date: '2026-08-01' }] };
    const cov = core.clinicCoverage(o);
    const c8 = cov.needsVisit.find(c => c.id === 'c8');
    assert.ok(c8, 'c8 must appear in the unvisited list');
    assert.equal(c8.reasons[0].key, 'not-covered');
    assert.equal(c8.lastVisit, '2026-08-01');
    assert.equal(cov.stats.visitedCount + cov.stats.needsCount, cov.stats.totalClinics);
  });
  test('stats add up and coverage % is right', () => {
    const cov = core.clinicCoverage(opts);
    assert.equal(cov.stats.totalClinics, 6); // closed excluded
    assert.equal(cov.stats.visitedCount, 1);
    assert.equal(cov.stats.coveragePct, 17);
    assert.equal(cov.stats.needsCount, 5);
    assert.equal(cov.stats.revenue, 120);
    assert.equal(cov.stats.contacts, 2); // field-visit contacts only (the call's contact is excluded)
  });
  test('rep filter narrows both lists', () => {
    const cov = core.clinicCoverage({ ...opts, repFilter: 'Renova' });
    assert.equal(cov.visited.length, 0);
    assert.deepEqual(cov.needsVisit.map(c => c.id).sort(), ['c3', 'c4', 'c7']);
  });
  test('a joint visit covers the clinic for the secondary rep too', () => {
    const cov = core.clinicCoverage({ ...opts, repFilter: 'Renova',
      visits: [...opts.visits, { rep: 'Mariam', withRep: 'Renova', clinicId: 'c3', date: '2026-08-12' }] });
    assert.ok(cov.visited.some(c => c.id === 'c3'));
    assert.ok(!cov.needsVisit.some(c => c.id === 'c3'));
  });
});

describe('erpWeeklyTrend', () => {
  const repMap = { 'Ranova Sample Person': 'Renova', 'Mariam Sample': 'Mariam' };
  const rows = [
    { date: '2026-08-03', net: 100, salesman: 'Ranova Sample Person' }, // week Aug 2–8
    { date: '2026-08-05', net: 50, salesman: 'Mariam Sample' },
    { date: '2026-08-10', net: 200, salesman: 'Ranova Sample Person' }, // week Aug 9–15
    { date: '2026-08-12', net: -20, salesman: 'Ranova Sample Person' }, // a return
    { date: '2026-08-11', net: 999, salesman: 'Mr. Other Salesman' },     // unmapped → skipped
  ];
  test('groups net by Sun–Sat week and by rep, skipping unmapped salesmen', () => {
    const t = core.erpWeeklyTrend(rows, repMap);
    assert.equal(t.length, 2);
    assert.equal(t[0].from, '2026-08-02');
    assert.equal(t[0].to, '2026-08-08');
    assert.equal(t[0].byRep.Renova, 100);
    assert.equal(t[0].byRep.Mariam, 50);
    assert.equal(t[0].total, 150);
    assert.equal(t[1].byRep.Renova, 180); // 200 - 20 return
    assert.equal(t[1].total, 180);
    assert.ok(!('Mariam' in t[1].byRep));
  });
  test('weeks come out in chronological order', () => {
    const t = core.erpWeeklyTrend(rows.slice().reverse(), repMap);
    assert.ok(t[0].from < t[1].from);
  });
  test('empty input gives an empty trend', () => {
    assert.deepEqual(core.erpWeeklyTrend([], repMap), []);
    assert.deepEqual(core.erpWeeklyTrend(rows, {}), []);
  });
});

describe('parseTargetsFile', () => {
  const REPS = ['Renova', 'Mariam'];
  test('reads a CSV with name and target columns', () => {
    const csv = 'Salesman Name,Monthly Target,Visits Target\nRanova Sample Person,"12,000",60\nMariam Sample,4000,40\nMr. Other Salesman,30000,0\n';
    const res = core.parseTargetsFile(csv, REPS);
    assert.equal(res.error, null);
    assert.equal(res.targets.Renova.revenue, 12000);
    assert.equal(res.targets.Renova.visits, 60);
    assert.equal(res.targets.Mariam.revenue, 4000);
    assert.deepEqual(res.unmatched, ['Mr. Other Salesman']);
  });
  test('reads plain "name amount" lines', () => {
    const res = core.parseTargetsFile('Renova 12000\nMariam: 4,000\n', REPS);
    assert.equal(res.error, null);
    assert.equal(res.targets.Renova.revenue, 12000);
    assert.equal(res.targets.Mariam.revenue, 4000);
  });
  test('rejects a wall of ambiguous number lines', () => {
    const wall = Array.from({length: 20}, (_, i) => `Row Item ${'x'.repeat(1)} ${i + 1}00`).join('\n')
      .replace(/Row Item x (\d+)/g, 'Rowitem $1'); // letters + trailing number, 20 lines
    const res = core.parseTargetsFile(wall, REPS);
    assert.equal(res.error, 'AMBIGUOUS');
  });
  test('no matchable names → NO_MATCH, gibberish → NO_TARGETS', () => {
    assert.equal(core.parseTargetsFile('Somebody Else 900', REPS).error, 'NO_MATCH');
    assert.equal(core.parseTargetsFile('total garbage without numbers', REPS).error, 'NO_TARGETS');
  });
});

// ---------- XLSX reading & DSR targets (a workbook of the DSR's shape, invented figures) ----------

describe('readXlsx + parseDsrTargets (a DSR-shaped workbook)', () => {
  // The DSR's layout: a cover sheet, then one block per salesman — a row per
  // brand (target, month-to-date sales, the ratio) closed by "<name> Total" —
  // with channel blocks (Pharmacy, …) among the people. Built here, so the
  // test runs everywhere and no real figure is kept in the repository.
  const { xlsx } = require('./e2e/fixtures/make-sales-xlsx.js');
  const BOOK = xlsx([
    { name: 'Summary', rows: [['Daily Sales Report'], ['As of', '11/08/2026']] },
    { name: 'Sheet2', rows: [
      ['Salesman ', 'Brand', 'Target', 'MTD Sales 26', 'Achieved vs. Target'],
      ['Mariam Sample', 'Intensiv', 4000, 400, 0.1], ['', 'Tepe', 150, 25.5, 0.17], ['Mariam Sample Total', '', 4150, 425.5, 0.1],
      ['Ranova Sample', 'UNIVET', 2000, 600, 0.3], ['', 'Philips Sonicare', 1500, '', 0], ['Ranova Sample Total', '', 3500, 600, 0.17],
      ['Pharmacy', 'Waterpik', 900, 120, 0.13], ['Pharmacy Total', '', 900, 120, 0.13],
    ] },
  ]);
  test('reads the workbook sheets and cells', async () => {
    const sheets = await core.readXlsx(BOOK);
    assert.equal(sheets.length, 2);
    assert.ok(sheets[1].rows.some(r => (r || []).includes('Mariam Sample')));
  });
  test('extracts per-rep totals and brand targets', async () => {
    const tg = core.parseDsrTargets(await core.readXlsx(BOOK), ['Renova', 'Mariam']);
    assert.equal(tg.error, null);
    assert.equal(tg.targets.Mariam.revenue, 4150);
    assert.equal(tg.targets.Renova.revenue, 3500);
    assert.equal(tg.targets.Mariam.brands['Intensiv'], 4000);
    assert.equal(tg.targets.Renova.brands['UNIVET'], 2000);
    // channel blocks (not people) are skipped, not force-matched
    assert.ok(tg.unmatched.includes('Pharmacy'));
    assert.ok(!('Pharmacy' in tg.targets));
  });
  test('extracts the achieved totals and per-brand MTD (stored with the target, never used as achieved)', async () => {
    const tg = core.parseDsrTargets(await core.readXlsx(BOOK), ['Renova', 'Mariam'], { asOf: '2026-08-11' });
    assert.equal(tg.targets.Mariam.achieved, 425.5);
    assert.equal(tg.targets.Renova.achieved, 600);
    assert.equal(tg.targets.Mariam.achievedAsOf, '2026-08-11');
    assert.equal(tg.targets.Mariam.achievedBrands['Intensiv'], 400);
    assert.equal(tg.targets.Renova.achievedBrands['UNIVET'], 600);
    assert.equal(tg.targets.Renova.achievedBrands['Philips Sonicare'], undefined);   // no MTD figure, no entry
    // the targets are the same as without an as-of date
    assert.equal(tg.targets.Mariam.revenue, 4150);
    assert.equal(tg.targets.Renova.revenue, 3500);
  });
});

describe('parseDsrTargets (synthetic block layout)', () => {
  const sheets = [{ name: 'S', rows: [
    ['Salesman ', 'Brand', 'Target', 'MTD'],
    ['Mariam Sample', 'Intensiv', '4000', ''],
    ['', 'Tepe', '150', ''],
    ['Mariam Sample Total', '', '4150', ''],
    ['Ranova Sample', 'UNIVET', '2000', ''],
    ['Ranova Sample Total', '', '', ''], // empty total → falls back to brand sum
  ]}];
  test('closes blocks on Total rows and sums when the total is missing', () => {
    const tg = core.parseDsrTargets(sheets, ['Renova', 'Mariam']);
    assert.equal(tg.targets.Mariam.revenue, 4150);
    assert.equal(tg.targets.Mariam.brands['Tepe'], 150);
    assert.equal(tg.targets.Renova.revenue, 2000);
  });
  test('empty sheets error cleanly', () => {
    assert.equal(core.parseDsrTargets([{ name: 'S', rows: [] }], ['Mariam']).error, 'NO_TARGETS');
  });
});

describe('normBrand', () => {
  test('unifies DSR and ERP brand spellings', () => {
    assert.equal(core.normBrand('Philips Sonicare'), core.normBrand('Philips Export BV'));
    assert.equal(core.normBrand('BHF'), core.normBrand('Beverly Hills'));
    assert.equal(core.normBrand('Shenzen'), core.normBrand('Shenzhen'));
    assert.equal(core.normBrand('Tepe'), core.normBrand('TEPE'));
    assert.equal(core.normBrand('EverBrands'), core.normBrand('EverSmile'));
  });
  test('unknown brands pass through lowercased', () => {
    assert.equal(core.normBrand('Some New Brand'), 'some new brand');
  });
});

describe('DSR achieved sales (MTD)', () => {
  test('erpNum reads leading-minus negatives (regression)', () => {
    assert.equal(core.erpNum('-78.4'), -78.4);
    assert.equal(core.erpNum('-0.005'), -0.005);
    assert.equal(core.erpNum('78.4'), 78.4);
  });
  test('coach measures the target ONLY from the ERP sales files, paced to the day they cover', () => {
    const today = '2026-08-25';
    const base = { from: '2026-08-01', to: today, today, repFilter: 'all', visits: [], clinics: [], dayPlans: {} };
    // No sales file → no verdict (the DSR achieved column is never used, app orders neither)
    const none = core.coachInsights({ ...base, targets: { Mariam: { revenue: 1000, achieved: 900, achievedAsOf: '2026-08-20' } } })
      .find(i => i.key === 'target-Mariam');
    assert.equal(none, undefined);
    // ERP covering to 11 Aug: 500 ≥ the prorated pace at that day → good
    const ok = core.coachInsights({ ...base, targets: { Mariam: { revenue: 1000 } }, erpMtd: { Mariam: { amount: 500, asOf: '2026-08-11', covered: '2026-08-11' } } })
      .find(i => i.key === 'target-Mariam');
    assert.equal(ok.level, 'good');
    assert.match(ok.detail, /ERP sales files/);
  });
  test('a DSR achieved figure never replaces or adds to the ERP figure', () => {
    const today = '2026-08-25';
    const t = core.coachInsights({ from: '2026-08-01', to: today, today, repFilter: 'all', visits: [], clinics: [], dayPlans: {},
      targets: { Mariam: { revenue: 1000, achieved: 200, achievedAsOf: '2026-08-24' } },
      erpMtd: { Mariam: { amount: 600, asOf: '2026-08-20', covered: '2026-08-20' } } }).find(i => i.key === 'target-Mariam');
    assert.match(t.detail, /^600\.000 KD \(ERP sales files\)/);
  });
});

describe('report helpers: forecast, returns, coach data payloads', () => {
  test('forecastMonthEnd projects straight-line pace', () => {
    assert.equal(core.forecastMonthEnd(1000, 10, 31), 3100);
    assert.equal(core.forecastMonthEnd(0, 10, 31), 0);
    assert.equal(core.forecastMonthEnd(500, 0, 31), 0); // day zero → no projection
  });
  test('return value is NET of the return line discount (Discount. Sales Ret)', () => {
    // The bug, on a line of this shape: a 45 gross return with a 4.5 discount.
    // Counting the gross made the return LARGER than the discounted order.
    const srt = { type: 'return', sret: 45, dsret: 4.5, net: -40.5 };
    assert.equal(core.returnValue(srt), 40.5);
    // SRT line with no net figure → gross minus its discount.
    const srtNoNet = { type: 'return', sret: 10, dsret: 1, net: 0 };
    assert.equal(core.returnValue(srtNoNet), 9);
    // Legacy shape: a "Sales Return" column on an invoice line.
    assert.equal(core.returnValue({ type: 'invoice', sret: 20, dsret: 2, net: 80 }), 18);
    // Old saved rows have no dsret at all — unchanged behavior.
    assert.equal(core.returnValue({ type: 'return', sret: 15, net: -15 }), 15);
    assert.equal(core.returnValue({ type: 'invoice', net: 50 }), 0);
  });
  test('parser captures the return-discount column without confusing it with the sales discount', () => {
    const csv = [
      'Date,Type,Invoice#,Product,Quantity,Sales Gross,Discount Sales,Sales Amount,Sales Return Amount,Discount. Sales Ret,Net Sales,Brand,Account,Customer Class,Name',
      '2026-08-05,SalesReturn,SRT9165,Waterpik Ion,-3,0,0,0,45,4.5,-40.5,WATERPIK,Sample Trading,Hypermarkets,Mr. Other Salesman',
      '2026-08-06,SalesInvoice,SINV5029,Waterpik Cordless,1,40,8,32,0,0,32,WATERPIK,Sample Pay,Online Customers ,Ranova Sample',
    ].join('\n');
    const res = core.parseErpCsv(csv);
    assert.equal(res.error, null);
    const ret = res.rows.find(r => r.doc === 'SRT9165');
    assert.equal(ret.sret, 45);
    assert.equal(ret.dsret, 4.5);
    assert.equal(core.returnValue(ret), 40.5);
    // The invoice line's own discount column must NOT leak into dsret.
    const inv = res.rows.find(r => r.doc === 'SINV5029');
    assert.equal(inv.dsret, 0);
    assert.equal(inv.net, 32);
    // erpTotals' returned value is net of the discount too.
    assert.equal(core.erpTotals(res.rows).sret, 40.5);
  });
  test('multi-branch clinic: sales and returns unify to ONE family line, counted once', () => {
    const clinics = [
      { id: 'b1', name: 'Orion Clinic - Salmiya', rep: 'Renova' },
      { id: 'b2', name: 'Orion Clinic - Hawally', rep: 'Renova' },
      { id: 'x1', name: 'New Smile Center', rep: 'Renova' },
      { id: 'x2', name: 'New Dawn Clinic', rep: 'Renova' },
    ];
    const fams = core.clinicFamilies(clinics);
    // Orion branches form one family; "New X"/"New Y" never merge on a 3-char word.
    assert.equal(fams.byClinic['b1'], fams.byClinic['b2']);
    assert.ok(fams.byClinic['b1']);
    assert.equal(fams.byClinic['x1'], undefined);
    assert.equal(fams.byClinic['x2'], undefined);
    // The family label is the real name word, not noise like "Dr.".
    assert.equal(fams.fams[fams.byClinic['b1']].label, 'Orion');
    // A doctor's CLINIC and his PHARMACY are different entities, never branches.
    const nael = core.clinicFamilies([
      { id: 'n1', name: 'Dr. Faris Al Sample Dental Center - Sharq', rep: 'Mariam' },
      { id: 'n2', name: 'Dr. Faris Al Sample Pharmacy ( Al Soor )', rep: 'Mariam' },
    ]);
    assert.equal(nael.byClinic['n1'], undefined);
    assert.equal(nael.byClinic['n2'], undefined);
    // Arabic generic words never form a family: عيادة النور ≠ عيادة السلام.
    const ar = core.clinicFamilies([
      { id: 'a1', name: 'عيادة النور', rep: 'Mariam' },
      { id: 'a2', name: 'عيادة السلام', rep: 'Mariam' },
    ]);
    assert.equal(ar.byClinic['a1'], undefined);
    // Arabic branches of one clinic DO unify: عيادة أوريون السالمية / عيادة أوريون حولي.
    const arFam = core.clinicFamilies([
      { id: 'f1', name: 'عيادة أوريون السالمية', rep: 'Renova' },
      { id: 'f2', name: 'عيادة أوريون حولي', rep: 'Renova' },
    ]);
    assert.equal(arFam.byClinic['f1'], arFam.byClinic['f2']);
    assert.ok(arFam.byClinic['f1']);
    // Clinics with NO rep never auto-cluster.
    const norep = core.clinicFamilies([
      { id: 'u1', name: 'Noor Clinic A' },
      { id: 'u2', name: 'Noor Clinic B', rep: '' },
    ]);
    assert.equal(norep.byClinic['u1'], undefined);
    // Different owners never form a family (checked via matchCustomer tie above).
    // Returns to two branches roll up to one line whose amount is the plain sum
    // — each row counted exactly once, no doubling.
    const rows = [
      { date: '2026-08-10', doc: 'SRT1', type: 'return', net: -30, sret: 30, customer: 'Orion Clinic Salmiya', brand: 'X' },
      { date: '2026-08-11', doc: 'SRT2', type: 'return', net: -20, sret: 20, customer: 'Orion Clinic Hawally', brand: 'X' },
    ];
    const ra = core.returnsAnalysis(rows, { clinics, erpMap: {} });
    assert.equal(ra.total, 50);
    assert.equal(ra.byCustomer.length, 1);
    assert.match(ra.byCustomer[0].name, /^Orion \(2\)$/);
    assert.equal(ra.byCustomer[0].amount, 50);
    // Without clinics context the old per-customer behavior is unchanged.
    assert.equal(core.returnsAnalysis(rows).byCustomer.length, 2);
    // A parent-named invoice attributes to the family owner exactly once.
    const rep = core.erpRowRep({ customer: 'Orion Clinic', salesman: 'Someone' }, clinics, {}, {});
    assert.equal(rep, 'Renova');
  });
  test('file-type routing: the DSR workbook and the sales-detail export never cross-parse', () => {
    // The sales-detail export's header (Ultramed_Sales3) on an invented line: recognized as ERP sales.
    const salesCsv = [
      ',Date,Type,,Invoice#,Date of Stock Issue,Stock Issue #,Code,Account,Customer Class,Code,AltCode,Product,Quantity,Sales Gross,Discount Sales,Sales Amount,Sales Return Amount,Discount. Sales Ret,Net Sales,Brand,Name,Remarks,',
      ',2026-08-01 00:00:00,SalesInvoice,Credit,SINV5029,2026-08-01,MIV1,080001,Sample Pay,Online Customers ,WP,05,Waterpik,1,40,8,32,0,0,32,WATERPIK,Ranova Sample Person,notes,',
    ].join('\n');
    assert.equal(core.parseErpCsv(salesCsv).error, null);
    // The DSR sheet's shape (invented figures): rejected by the sales parser (no per-row date/doc),
    // accepted by the targets parser — so the xlsx router can never mix them up.
    const dsrSheets = [{ title: 'Sheet2', rows: [
      ['Salesman ', 'Brand', 'Target', 'MTD Sales 26', 'Achieved vs. Target'],
      ['Mariam Sample', 'B&L Biotech', 700, '', 0],
      ['Mariam Sample Total', '', 10000, 4500, 0.45],
      ['Ranova Sample', 'B&L Biotech', 1500, 600, 0.4],
      ['Ranova Sample Total', '', 12000, 7200, 0.6],
    ]}];
    const dsrCsv = dsrSheets[0].rows.map(r => r.join(',')).join('\n');
    assert.equal(core.parseErpCsv(dsrCsv).error, 'NO_HEADER');
    const tg = core.parseDsrTargets(dsrSheets, ['Mariam', 'Renova'], { asOf: '2026-08-23' });
    assert.equal(tg.error, null);
    assert.equal(tg.targets.Mariam.achieved, 4500);
    assert.equal(tg.targets.Renova.achieved, 7200);
    // And a DSR-shaped text never parses as a targets file by the SALES path.
    assert.equal(core.parseErpFile(dsrCsv).error, 'UNRECOGNIZED');
  });
  test('brand aliases join every DSR target name to its ERP invoice spelling', () => {
    // The guidance can only cover ALL products if the DSR's target names and
    // the ERP's invoice brand names normalize to the same key — these are the
    // brand spellings the two files use, locked so a rename never splits them.
    const pairs = [
      ['Philips Sonicare', 'Philips Export BV'],
      ['BHF', 'Beverly Hills Formula'],
      ['EverBrands', 'EverBrands'],
      ['Combo/ Bundle/ Kit', 'Combo/Bundle/Kit'],
      ['Tepe', 'TEPE'],
      ['The Breath Co.', 'The Breath Co.'],
      ['Waterpik', 'WATERPIK'],
      ['HiSmile', 'Hismile'],
      ['Flash', 'FLASH'],
      ['UNDO', 'UNDO'],
      ['UNIVET', 'UNIVET'],
      ['Intensiv', 'Intensiv'],
      ['SCHEU', 'SCHEU'],
      ['B&L Biotech', 'B&L Biotech'],
    ];
    pairs.forEach(([dsr, erp]) => {
      assert.equal(core.normBrand(dsr), core.normBrand(erp),
        `DSR '${dsr}' and ERP '${erp}' must share one brand key`);
    });
    // Every one of these target brands therefore accumulates sold value in
    // guidance; a brand with no sales this month simply shows a full gap.
  });
  test('unitSellPlan turns a brand gap into concrete product units covering the gap', () => {
    const clinicRows = [
      { type: 'invoice', brand: 'WATERPIK', product: 'Cordless Plus', qty: 2, net: 46 },   // 23/unit, clinic re-buys this
    ];
    const allRows = [
      { type: 'invoice', brand: 'WATERPIK', product: 'Cordless Plus', qty: 20, net: 460 },
      { type: 'invoice', brand: 'WATERPIK', product: 'Cordless Freedom', qty: 30, net: 600 }, // 20/unit, market best seller
      { type: 'return',  brand: 'WATERPIK', product: 'Cordless Plus', qty: -5, net: -115 },   // returns never suggest units
      { type: 'invoice', brand: 'TEPE', product: 'Mini Flosser', qty: 50, net: 75 },          // other brand ignored
    ];
    const plan = core.unitSellPlan({ brand: 'Waterpik', gap: 120, clinicRows, allRows, products: [] });
    assert.ok(plan.length >= 1);
    // The clinic's own repeat product leads the plan.
    assert.equal(plan[0].product, 'Cordless Plus');
    assert.equal(plan[0].mine, true);
    // Units are whole numbers and the plan covers the whole gap.
    plan.forEach(x => { assert.ok(Number.isInteger(x.units) && x.units >= 1); });
    const total = plan.reduce((s2, x) => s2 + x.amount, 0);
    assert.ok(total >= 120, `plan total ${total} must cover the 120 gap`);
    // A small gap yields ONE line, not a scatter of one-unit suggestions.
    const small = core.unitSellPlan({ brand: 'Waterpik', gap: 25, clinicRows, allRows, products: [] });
    assert.equal(small.length, 1);
    assert.equal(small[0].units, Math.ceil(25 / small[0].price));
    // No ERP history at all -> catalog fallback with list prices.
    const cat = core.unitSellPlan({ brand: 'Silonn', gap: 50, clinicRows: [], allRows: [],
      products: [{ name: 'Silonn Flosser X', brand: 'Silonn', price: 12 }] });
    assert.equal(cat.length, 1);
    assert.equal(cat[0].product, 'Silonn Flosser X');
    assert.equal(cat[0].units, 5); // ceil(50/12)
    // Zero or negative gap -> no plan.
    assert.deepEqual(core.unitSellPlan({ brand: 'Waterpik', gap: 0, clinicRows, allRows }), []);
  });
  test('crossSellPlan reads the buying profile and proves every suggestion', () => {
    const products = [
      { id: 'wp-plus',  name: 'Waterpik Cordless Plus',    brand: 'Waterpik', cat: 'Water Flosser',       price: 23 },
      { id: 'wp-pro',   name: 'Waterpik Aquarius Pro',     brand: 'Waterpik', cat: 'Water Flosser',       price: 62 },
      { id: 'tepe-mix', name: 'TePe Angle Mixed Pack',     brand: 'TePe',     cat: 'Interdental Brushes', price: 3 },
      { id: 'son-4300', name: 'Sonicare ProtectiveClean 4300', brand: 'Philips', cat: 'Electric Toothbrush', price: 35 },
    ];
    const clinics = [
      { id: 'me',   name: 'Hilal Dental Center', cls: 'A', rep: 'Mariam' },
      { id: 'peer', name: 'Zenith Dental Center',  cls: 'A', rep: 'Mariam' },
      { id: 'far',  name: 'Jasmin Clinic',        cls: 'D', rep: 'Renova' },
    ];
    const row = (customer, product, brand, qty, net, date) =>
      ({ type: 'invoice', customer, product, brand, qty, net, date, doc: 'INV' });
    const erpRows = [
      // this clinic: two water-flosser orders of the entry model
      row('Hilal Dental Center', 'Waterpik Cordless Plus', 'WATERPIK', 2, 46, '2026-07-05'),
      row('Hilal Dental Center', 'Waterpik Cordless Plus', 'WATERPIK', 1, 23, '2026-07-20'),
      // a comparable A-class clinic: the premium model AND a category this one never buys
      row('Zenith Dental Center', 'Waterpik Aquarius Pro', 'WATERPIK', 3, 186, '2026-07-10'),
      row('Zenith Dental Center', 'TePe Angle Mixed Pack', 'TEPE', 40, 120, '2026-07-11'),
      row('Jasmin Clinic',       'TePe Angle Mixed Pack', 'TEPE', 10, 30,  '2026-07-12'),
      // returns never count as a purchase
      { type: 'return', customer: 'Hilal Dental Center', product: 'Waterpik Cordless Plus',
        brand: 'WATERPIK', qty: -1, net: -23, date: '2026-07-21', doc: 'SRT' },
    ];
    const plan = core.crossSellPlan({ clinicId: 'me', clinics, products, erpRows, erpMap: {}, today: '2026-09-10' });

    // what they buy today
    assert.equal(plan.bought.length, 1);
    assert.equal(plan.bought[0].product, 'Waterpik Cordless Plus');
    assert.equal(plan.bought[0].units, 3);          // the return is excluded
    assert.equal(plan.bought[0].net, 69);
    assert.equal(plan.bought[0].times, 2);
    assert.equal(plan.catsBought, 1);

    // up-sell: the premium model inside the category they already buy
    assert.equal(plan.upsell.length, 1);
    assert.equal(plan.upsell[0].product, 'Waterpik Aquarius Pro');
    assert.equal(plan.upsell[0].price, 62);
    assert.equal(plan.upsell[0].from, 23);
    assert.equal(plan.upsell[0].buyers, 1);
    assert.match(plan.upsell[0].reason, /step up, and 1 other clinic takes it/);

    // cross-sell: a category comparable clinics buy and this one never has
    assert.equal(plan.cross.length, 1);
    assert.equal(plan.cross[0].cat, 'Interdental Brushes');
    assert.equal(plan.cross[0].product, 'TePe Angle Mixed Pack');
    assert.equal(plan.cross[0].price, 3);
    // Only the comparable buyer counts: the D-class clinic buys interdental
    // brushes too, but shares no class and no category with this one.
    assert.equal(plan.cross[0].peers, 1);
    assert.match(plan.cross[0].reason, /never has/);

    // lapsed: a repeat purchase that stopped
    assert.equal(plan.lapsed.length, 1);
    assert.equal(plan.lapsed[0].product, 'Waterpik Cordless Plus');
    assert.equal(plan.lapsed[0].daysSince, core.daysBetween('2026-07-20', '2026-09-10'));
    assert.match(plan.lapsed[0].reason, /due a re-order/);

    // a clinic still inside its re-order rhythm is not called lapsed
    const fresh = core.crossSellPlan({ clinicId: 'me', clinics, products, erpRows, erpMap: {}, today: '2026-07-25' });
    assert.equal(fresh.lapsed.length, 0);
  });
  test('crossSellPlan falls back to app-logged orders and never throws on empty data', () => {
    const products = [
      { id: 'a', name: 'TePe Angle Mixed Pack', brand: 'TePe', cat: 'Interdental Brushes', price: 3 },
      { id: 'b', name: 'Waterpik Cordless Plus', brand: 'Waterpik', cat: 'Water Flosser', price: 23 },
    ];
    const clinics = [{ id: 'me', name: 'A Clinic', cls: 'B' }, { id: 'p2', name: 'B Clinic', cls: 'B' }];
    const visits = [
      { clinicId: 'me', date: '2026-08-01', orders: [{ items: [{ productId: 'a', qty: 10 }] }] },
      { clinicId: 'p2', date: '2026-08-02', orders: [{ items: [{ productId: 'b', qty: 2 }] }] },
    ];
    const plan = core.crossSellPlan({ clinicId: 'me', clinics, products, visits, erpRows: [], erpMap: {}, today: '2026-08-10' });
    assert.equal(plan.bought[0].product, 'TePe Angle Mixed Pack');
    assert.equal(plan.cross.length, 1);
    assert.equal(plan.cross[0].cat, 'Water Flosser');

    // no data at all, and an unknown clinic id: empty, not broken
    const none = core.crossSellPlan({ clinicId: 'me', clinics, products, erpRows: [], erpMap: {}, today: '2026-08-10' });
    assert.deepEqual([none.bought, none.cross, none.upsell, none.lapsed], [[], [], [], []]);
    const missing = core.crossSellPlan({ clinicId: 'nope', clinics, products, erpRows: [], erpMap: {} });
    assert.deepEqual([missing.bought, missing.cross, missing.upsell, missing.lapsed], [[], [], [], []]);
    assert.deepEqual(core.crossSellPlan({}).bought, []);
  });
  test('matchCatalogProduct bridges free-text invoice names to the catalog', () => {
    const products = [
      { name: 'Waterpik Cordless Plus Water Flosser', brand: 'Waterpik', cat: 'Water Flosser', price: 23 },
      { name: 'TePe Angle Mixed Pack', brand: 'TePe', cat: 'Interdental Brushes', price: 3 },
    ];
    assert.equal(core.matchCatalogProduct('WATERPIK CORDLESS PLUS', products).cat, 'Water Flosser');
    assert.equal(core.matchCatalogProduct('Tepe angle mixed', products).cat, 'Interdental Brushes');
    assert.equal(core.matchCatalogProduct('Completely Unrelated Item', products), null);
    assert.equal(core.matchCatalogProduct('', products), null);
  });
  test('allocateClinicTargets splits brand targets by sales history with class fallback', () => {
    const clinics = [
      { id: 'c1', name: 'Alpha Dental', rep: 'Renova', cls: 'A' },
      { id: 'c2', name: 'Beta Clinic', rep: 'Renova', cls: 'B' },
      { id: 'c3', name: 'Gamma Center', rep: 'Renova', cls: 'C' },
      { id: 'x1', name: 'Other Rep Clinic', rep: 'Mariam', cls: 'A' },
      { id: 'z1', name: 'Old Place', rep: 'Renova', cls: 'Closed' },
    ];
    const rows = [
      // Waterpik history: Alpha 300, Beta 100 -> shares 75% / 25%, Gamma 0.
      { type: 'invoice', customer: 'Alpha Dental', brand: 'WATERPIK', net: 300 },
      { type: 'invoice', customer: 'Beta Clinic', brand: 'Waterpik', net: 100 },
      // Returns never count as sales weight.
      { type: 'return', customer: 'Gamma Center', brand: 'WATERPIK', net: -50, sret: 50 },
    ];
    const res = core.allocateClinicTargets({ rep: 'Renova', clinics, erpRows: rows, erpMap: {},
      brandTargets: { 'Waterpik': 400, 'Tepe': 60 } });
    // History-weighted split for Waterpik.
    assert.equal(res.byClinic['c1'].byBrand['Waterpik'], 300);
    assert.equal(res.byClinic['c2'].byBrand['Waterpik'], 100);
    assert.equal(res.byClinic['c3'].byBrand['Waterpik'], undefined);
    // No Tepe history anywhere -> class weights A3/B2/C1 over 60 = 30/20/10.
    assert.equal(res.byClinic['c1'].byBrand['Tepe'], 30);
    assert.equal(res.byClinic['c2'].byBrand['Tepe'], 20);
    assert.equal(res.byClinic['c3'].byBrand['Tepe'], 10);
    // Per-clinic totals add up; other reps' and Closed clinics get nothing.
    assert.equal(res.byClinic['c1'].total, 330);
    assert.equal(res.byClinic['x1'], undefined);
    assert.equal(res.byClinic['z1'], undefined);
    assert.equal(res.totals.target, 460);
    // The whole target is distributed: sums across clinics equal each brand target.
    const wSum = ['c1','c2','c3'].reduce((s2, id) => s2 + (res.byClinic[id].byBrand['Waterpik'] || 0), 0);
    assert.equal(wSum, 400);
  });
  test('exchange lines leave the returns figures and report as their own bucket', () => {
    const rows = [
      { type: 'return', doc: 'SRT1', net: -100, sret: 100, customer: 'Alpha', brand: 'X', product: 'P1' },
      { type: 'return', doc: 'SRT2', net: -40, sret: 40, customer: 'Beta', brand: 'X', product: 'P2' },
    ];
    const isExchange = r => r.doc === 'SRT2';
    const ra = core.returnsAnalysis(rows, { isExchange });
    assert.equal(ra.total, 100);            // exchange excluded from returns
    assert.equal(ra.count, 1);
    assert.equal(ra.exchange.total, 40);    // ...and reported separately
    assert.equal(ra.exchange.count, 1);
    assert.equal(ra.exchange.detail[0].doc, 'SRT2');
    assert.ok(!ra.byCustomer.some(c => c.name === 'Beta'));
    // erpTotals splits the same way
    const t = core.erpTotals(rows, { isExchange });
    assert.equal(t.sret, 100);
    assert.equal(t.exchanged, 40);
    // without the flag callback nothing changes
    assert.equal(core.returnsAnalysis(rows).total, 140);
  });
  test('doctorAnalytics: cadence, birthday countdown, handover buckets, visit log', () => {
    const today = '2026-08-30'; // Sunday — week starts today
    const clinics = [
      { id: 'c1', name: 'Star Dental', rep: 'Mariam', doctors: [
        { id: 'd1', name: 'Dr. Sara', title: 'Orthodontist', cadence: 'weekly', birthday: '1990-09-05',
          handovers: [
            { id: 'h1', date: '2026-08-30', kind: 'prescription', what: 'Rx pads', qty: 3 },
            { id: 'h2', date: '2026-08-25', kind: 'prescription', what: 'Rx pads', qty: 2 }, // previous week
            { id: 'h3', date: '2026-07-20', kind: 'prescription', what: 'Rx pads', qty: 4 }, // previous month
            { id: 'h4', date: '2026-08-10', kind: 'sample', what: 'Waterpik tips', qty: 5 },
            { id: 'h5', date: '2026-08-12', kind: 'gift', what: 'Mug' },
          ] },
        { id: 'd2', name: 'Dr. Omar', title: '', cadence: 'monthly' }, // never visited -> due
      ] },
      { id: 'c2', name: 'Other Rep Clinic', rep: 'Renova', doctors: [{ id: 'd3', name: 'Dr. X' }] },
    ];
    const visits = [
      { id: 'v1', clinicId: 'c1', rep: 'Mariam', date: '2026-08-10', doctorIds: ['d1'], ts: 1 },
      { id: 'v1dup', clinicId: 'c1', rep: 'Mariam', date: '2026-08-10', doctorIds: ['d1'], ts: 2 }, // double-save
      { id: 'v2', clinicId: 'c1', rep: 'Mariam', date: '2026-08-15', doctorIds: ['d1'], callOnly: true, channel: 'call', ts: 3 },
    ];
    const rows = core.doctorAnalytics({ clinics, visits, today, repFilter: 'Mariam' });
    assert.equal(rows.length, 2); // Renova's doctor filtered out
    const sara = rows.find(d => d.id === 'd1');
    // visits deduped; field + call split; last visit
    assert.equal(sara.fieldVisits, 1);
    assert.equal(sara.calls, 1);
    assert.equal(sara.lastVisit, '2026-08-15');
    // weekly cadence, last seen 15 days ago -> 8 days overdue
    assert.equal(sara.cadenceStatus, 'due');
    assert.equal(sara.overdueDays, 8);
    // birthday Sep 5 is 6 days away
    assert.equal(sara.birthdayIn, 6);
    // handover buckets: qty-aware, week/month windows
    assert.equal(sara.handovers.prescription, 9);
    assert.equal(sara.handovers.rxWeek, 3);
    // Updated on purpose in v114 (same-days windows, house rule since v105):
    // this week (Sun 30 Aug) is compared with the same days of last week —
    // Sun 23 Aug only — so h2 on 25 Aug is outside it. It was rxLastWeek 2
    // (the whole previous week).
    assert.equal(sara.handovers.rxPrevWeek, 0);
    assert.equal(sara.handovers.rxMonth, 5);
    // Updated on purpose in v114: the same days of last month (1–30 Jul)
    // instead of the whole of July — h3 on 20 Jul is inside both. It was rxLastMonth 4.
    assert.equal(sara.handovers.rxPrevMonth, 4);
    assert.equal(sara.handovers.sample, 5);
    assert.equal(sara.handovers.gift, 1);
    // never-visited monthly doctor is due
    const omar = rows.find(d => d.id === 'd2');
    assert.equal(omar.cadenceStatus, 'due');
    assert.equal(omar.lastVisit, null);
  });
  test('doctorAnalytics counts legacy single-doctorId visits and shares multi-doctor visits', () => {
    const clinics = [
      { id: 'c1', name: 'Star Dental', rep: 'Mariam', doctors: [
        { id: 'd1', name: 'Dr. Sara' }, { id: 'd2', name: 'Dr. Omar' } ] },
    ];
    const visits = [
      // old record: doctorId only, no doctorIds array
      { id: 'v1', clinicId: 'c1', rep: 'Mariam', date: '2026-08-10', doctorId: 'd1', ts: 1 },
      // one visit where BOTH doctors were seen — must appear in both reports
      { id: 'v2', clinicId: 'c1', rep: 'Mariam', date: '2026-08-20', doctorIds: ['d1', 'd2'], ts: 2 },
    ];
    const rows = core.doctorAnalytics({ clinics, visits, today: '2026-08-30' });
    const sara = rows.find(d => d.id === 'd1');
    const omar = rows.find(d => d.id === 'd2');
    assert.equal(sara.fieldVisits, 2);        // legacy + shared
    assert.equal(sara.visitLog.length, 2);
    assert.equal(omar.fieldVisits, 1);        // the shared visit shows for him too
    assert.equal(omar.visitLog[0].date, '2026-08-20');
  });
  test('rxGrowth aggregates prescriptions per doctor and clinic with growth %', () => {
    const today = '2026-08-30';
    const clinics = [
      { id: 'c1', name: 'Star Dental', rep: 'Mariam', doctors: [
        { id: 'd1', name: 'Dr. Sara', handovers: [
          { date: '2026-08-30', kind: 'prescription', qty: 6 },
          { date: '2026-08-25', kind: 'prescription', qty: 3 } ] },
        { id: 'd2', name: 'Dr. Omar', handovers: [
          { date: '2026-08-30', kind: 'prescription', qty: 2 },
          { date: '2026-08-05', kind: 'gift' } ] }, // gifts never count as rx
      ] },
    ];
    const g = core.rxGrowth({ clinics, visits: [], today, repFilter: 'all' });
    assert.equal(g.byDoctor.length, 2);
    assert.equal(g.byDoctor[0].name, 'Dr. Sara'); // sorted by month volume
    assert.equal(g.byDoctor[0].week, 6);
    // Updated on purpose in v114 (same-days windows): today is Sunday 30 Aug,
    // so the comparison is Sunday 23 Aug only — the 25 Aug entry is outside it
    // (it was lastWeek 3, the whole previous week), and growth from 0 is no
    // percentage at all (it was 100: 3 → 6).
    assert.equal(g.byDoctor[0].prevWeek, 0);
    assert.equal(g.byDoctor[0].weekGrowth, null);
    assert.equal(g.byClinic.length, 1);
    assert.equal(g.byClinic[0].month, 11);
    assert.equal(g.byClinic[0].doctors, 2);
    assert.equal(g.totals.week, 8);
    // Updated on purpose in v114, same reason (it was totals.lastWeek 3).
    assert.equal(g.totals.prevWeek, 0);
  });
  test('parseContactRows: Arabic/English headers, serial birthdays, specialty mapping', () => {
    const SP = ['General Dentist','Orthodontist','Periodontist','Pedodontist','Prosthodontist','Endodontist','Oral Surgeon','Hygienist','Clinic Manager'];
    const rows = [
      ['اسم الطبيب','العيادة','رقم الهاتف','التخصص','تاريخ الميلاد','ملاحظات'],
      ['د. سارة العلي','عيادة النجمة','99887766','تقويم','31356','تحب Waterpik'],
      ['Dr. Omar Khalid','Star Dental','55443322','General','05/09/1990',''],
      ['د. فهد','', '11112222','جراح','',''],           // no clinic — still parsed
      ['','عيادة بلا اسم','','','',''],                 // no name — skipped
    ];
    const res = core.parseContactRows(rows, SP);
    assert.equal(res.error, null);
    assert.equal(res.contacts.length, 3);
    assert.equal(res.skipped, 1);
    const sara = res.contacts[0];
    assert.equal(sara.name, 'د. سارة العلي');
    assert.equal(sara.clinic, 'عيادة النجمة');
    assert.equal(sara.title, 'Orthodontist');          // Arabic alias mapped
    assert.equal(sara.birthday, '1985-11-05');         // Excel serial converted
    assert.equal(res.contacts[1].title, 'General Dentist');
    assert.equal(res.contacts[1].birthday, '1990-09-05'); // DD/MM/YYYY
    assert.equal(res.contacts[2].title, 'Oral Surgeon');
    // date shapes
    assert.equal(core.parseDateLoose('1985-11-05 00:00:00'), '1985-11-05');
    assert.equal(core.parseDateLoose(''), '');
    assert.equal(core.parseDateLoose('garbage'), '');
    // a sheet with no recognizable header
    assert.equal(core.parseContactRows([['a','b'],['c','d']], SP).error, 'NO_HEADER');
  });
  test('returnsAnalysis groups returned value by brand and customer', () => {
    const rows = [
      { sret: 100, brand: 'Hismile', customer: 'Sample Mart' },
      { sret: 50, brand: 'Hismile', customer: 'Coral' },
      { sret: 30, brand: 'FLASH', customer: 'Sample Mart' },
      { sret: 0, brand: 'TEPE', customer: 'X' }, // not a return
    ];
    const r = core.returnsAnalysis(rows);
    assert.equal(r.total, 180);
    assert.equal(r.count, 3);
    assert.deepEqual(r.byBrand[0], { name: 'Hismile', amount: 150 });
    assert.deepEqual(r.byCustomer[0], { name: 'Sample Mart', amount: 130 });
  });
  test('returnsAnalysis names each returning clinic in the per-line detail', () => {
    const rows = [
      { date: '2026-08-10', doc: 'SRT1', type: 'return', net: -25, sret: 0, brand: 'FLASH', product: 'Strips', qty: 2, customer: 'Jasmin Clinic' },
      { date: '2026-08-12', doc: 'SINV5', type: 'invoice', net: 100, sret: 40, brand: 'TEPE', product: 'Brush', qty: 1, customer: 'Coral Dental' },
      { date: '2026-08-13', doc: 'SINV6', type: 'invoice', net: 80, sret: 0, brand: 'TEPE', product: 'Brush', qty: 4, customer: 'Coral Dental' },
    ];
    const d = core.returnsAnalysis(rows).detail;
    assert.equal(d.length, 2);
    assert.equal(d[0].customer, 'Coral Dental');  // biggest return first
    assert.equal(d[0].amount, 40);
    assert.equal(d[1].customer, 'Jasmin Clinic');
    assert.equal(d[1].product, 'Strips');
    assert.equal(d[1].amount, 25);
  });
  test('isFocRow flags marketing and zero-net lines, never returns or paid sales', () => {
    assert.equal(core.isFocRow({ type: 'invoice', brand: 'Tepe - Marketing', qty: 1, net: 0, sret: 0 }), true);  // marketing brand, no revenue → giveaway
    assert.equal(core.isFocRow({ type: 'invoice', brand: 'Tepe - Marketing', qty: 1, net: 5, sret: 0 }), false); // marketing brand that EARNED net → a real sale, not free
    assert.equal(core.isFocRow({ type: 'invoice', brand: 'TEPE', qty: 3, net: 0, sret: 0 }), true);
    assert.equal(core.isFocRow({ type: 'invoice', brand: 'TEPE', qty: 3, net: 9, sret: 0 }), false);
    assert.equal(core.isFocRow({ type: 'return', brand: 'Tepe - Marketing', qty: 1, net: -5, sret: 0 }), false);
    assert.equal(core.isFocRow({ type: 'invoice', brand: 'TEPE', qty: 1, net: 0, sret: 3 }), false);
  });
  test('focAnalysis tracks marketing-brand rows and zero-net giveaways per clinic', () => {
    const rows = [
      { type: 'invoice', brand: 'Tepe - Marketing', product: 'Sample Kit', qty: 10, gross: 30, net: 0, sret: 0, customer: 'Jasmin Clinic' },
      { type: 'invoice', brand: 'TEPE', product: 'Brush', qty: 5, gross: 15, net: 0, sret: 0, customer: 'Jasmin Clinic' },   // bonus goods: qty with zero net
      { type: 'invoice', brand: 'TEPE', product: 'Brush', qty: 3, gross: 9, net: 9, sret: 0, customer: 'Coral Dental' },     // paid — not FOC
      { type: 'invoice', brand: 'TEPE', product: 'Brush', qty: 1, gross: 3, net: 0, sret: 3, customer: 'Coral Dental' },     // return line — not FOC
      { type: 'return', brand: 'FLASH', product: 'Strips', qty: 2, gross: 0, net: -10, sret: 0, customer: 'Coral Dental' },  // return doc — not FOC
    ];
    const f = core.focAnalysis(rows);
    assert.equal(f.count, 2);
    assert.equal(f.totalQty, 15);
    assert.equal(f.grossValue, 45);
    assert.equal(f.byCustomer.length, 1);
    assert.equal(f.byCustomer[0].name, 'Jasmin Clinic');
    assert.equal(f.byCustomer[0].qty, 15);
    assert.deepEqual(f.byProduct[0], { name: 'Sample Kit', qty: 10, gross: 30 });
  });
  test('parseClinicRows reads Arabic headers, skips totals, normalizes class & phone', () => {
    const r = core.parseClinicRows([
      ['اسم العيادة', 'رقم الهاتف', 'المندوبة', 'الفئة'],
      ['عيادة الابتسامة', '9988-7766', 'Mariam', 'a'],
      ['المجموع', '', '', ''],
    ]);
    assert.equal(r.error, null);
    assert.equal(r.clinics.length, 1);
    assert.deepEqual(r.clinics[0], {name: 'عيادة الابتسامة', phone: '99887766', contact: '', rep: 'Mariam', cls: 'A', market: null, account: null});
    assert.equal(r.skipped, 1);
  });
  test('parseClinicRows handles a headerless name+phone list', () => {
    const r = core.parseClinicRows([['عيادة النور', '55443322'], ['Pearl Clinic', '']]);
    assert.equal(r.clinics.length, 2);
    assert.equal(r.clinics[0].phone, '55443322');
    assert.equal(r.clinics[1].name, 'Pearl Clinic');
  });
  test('parseClinicRows drops a lone label row atop a bare list', () => {
    const r = core.parseClinicRows([['اسم العيادة'], ['عيادة السلام']]);
    assert.deepEqual(r.clinics.map(c => c.name), ['عيادة السلام']);
  });
  test('focLinesAnnotated separates deal bonuses from samples', () => {
    const rows = [
      {doc: 'S1', type: 'invoice', net: 50, qty: 2, gross: 55, sret: 0, brand: 'TEPE', product: 'Brush', customer: 'A'},
      {doc: 'S1', type: 'invoice', net: 0, qty: 1, gross: 5, sret: 0, brand: 'TEPE', product: 'Brush free', customer: 'A'},
      {doc: 'S2', type: 'invoice', net: 0, qty: 5, gross: 10, sret: 0, brand: 'TEPE', product: 'Samples', customer: 'B'},
      {doc: 'S3', type: 'invoice', net: 20, qty: 1, gross: 20, sret: 0, brand: 'Tepe - Marketing', product: 'Kit', customer: 'C'}, // marketing brand but EARNED net 20 → a real sale, not free
      {doc: 'S4', type: 'invoice', net: 0, qty: 3, gross: 12, sret: 0, brand: 'Tepe - Marketing', product: 'Free kit', customer: 'D'}, // marketing brand, no revenue → giveaway
    ];
    const ann = core.focLinesAnnotated(rows);
    assert.deepEqual(ann.map(r => [r.product, r.kindDefault]),
      [['Brush free', 'deal'], ['Samples', 'sample'], ['Free kit', 'sample']]);
  });
  test('returnsAnalysis also counts SRT return docs valued only as negative net', () => {
    const rows = [
      { doc: 'SRT9', type: 'return', net: -25, sret: 0, brand: 'FLASH', customer: 'Jasmin' },
      { doc: 'SRT9', type: 'return', net: -5, sret: 0, brand: 'FLASH', customer: 'Jasmin' },
      { doc: 'SINV1', type: 'invoice', net: 100, sret: 10, brand: 'TEPE', customer: 'Coral' },
      { doc: 'SINV2', type: 'invoice', net: 80, sret: 0, brand: 'TEPE', customer: 'Coral' }, // clean sale
    ];
    const r = core.returnsAnalysis(rows);
    assert.equal(r.total, 40);       // 25 + 5 from the SRT doc + 10 from the sret column
    assert.equal(r.count, 3);
    assert.equal(r.docCount, 2);     // SRT9 and SINV1
    assert.deepEqual(r.byBrand[0], { name: 'FLASH', amount: 30 });
  });
  test('returnValue never double-counts a row that has both sret and negative net', () => {
    assert.equal(core.returnValue({ type: 'return', net: -30, sret: 30 }), 30);
    assert.equal(core.returnValue({ type: 'return', net: -30, sret: 0 }), 30);
    assert.equal(core.returnValue({ type: 'invoice', net: 100, sret: 12 }), 12);
    assert.equal(core.returnValue({ type: 'invoice', net: 100, sret: 0 }), 0);
  });
  test('coach insights now carry structured data for localization', () => {
    const today = '2026-08-12';
    const out = core.coachInsights({
      from: '2026-08-01', to: today, today, repFilter: 'all',
      visits: [], dayPlans: {},
      clinics: [{ id: 'c1', name: 'Alpha', rep: 'Mariam', cls: 'A', nextFollowUp: '2026-08-05' }],
      targets: { Mariam: { revenue: 1000 } },
      erpMtd: { Mariam: { amount: 50, asOf: '2026-08-11', covered: '2026-08-11' } },
    });
    const fu = out.find(i => i.key === 'followups');
    assert.equal(fu.data.count, 1);
    assert.deepEqual(fu.data.names, ['Alpha']);
    const tg = out.find(i => i.key === 'target-Mariam');
    assert.equal(tg.data.state, 'behind');
    assert.equal(tg.data.goal, 1000);
    assert.ok(tg.data.perDay > 0);
  });
});

// ---------- prescriptions given on a visit, by type (v114) ----------
describe('prescriptions given on a visit, by type (v114)', () => {
  // The browser harness's seed (tests/e2e/visit-rx.e2e.js). Clock Tue 13 Oct
  // 2026: this week = 11–13 Oct against the same days of last week (4–6 Oct);
  // this month = 1–13 Oct against 1–13 Sep.
  const TODAY = '2026-10-13';
  const T = {
    ortho: { id: 'tortho', name: 'Ortho care prescription', active: true },
    white: { id: 'twhite', name: 'Whitening prescription', active: true },
    impl: { id: 'timpl', name: 'وصفة العناية بالزراعة', active: true },
    kids: { id: 'tkids', name: 'Kids prescription', active: false }, // retired
  };
  const TYPES = { v: 1, rev: 3, by: 'Dr. Ghaith', at: '2026-10-01T09:00:00', types: [T.ortho, T.white, T.impl, T.kids] };
  const L = (t, qty, doctorId) => ({ type: t.id, name: t.name, qty, doctorId });
  const clinicsSeed = () => [
    { id: 'm1', name: 'Dental 5 Clinic', rep: 'Mariam', dealType: 'prescription', doctors: [
      { id: 'm1-d1', name: 'Dr. Huda Ali', handovers: [{ id: 'h1', date: '2026-10-12', kind: 'prescription', what: 'Rx pads', qty: 2, by: 'Mariam' }] },
      { id: 'm1-d2', name: 'Dr. Omar Saleh' }] },
    { id: 'm2', name: 'Smile Care Clinic', rep: 'Mariam', doctors: [{ id: 'm2-d1', name: 'Dr. Sara Nasser' }] },
    { id: 'r1', name: 'Summit Dental Center', rep: 'Renova', doctors: [{ id: 'r1-d1', name: 'Dr. Faisal Adel' }] },
  ];
  const V = (id, clinicId, rep, date, doctorIds, rx, extra) => Object.assign({ id, clinicId, rep, date, doctorIds,
    doctorId: doctorIds[0] || null, notes: 'seed ' + id, orderTotal: 0, orders: [], rx }, extra || {});
  const visitsSeed = () => [
    V('vS1', 'm1', 'Mariam', '2026-09-20', ['m1-d1'], [L(T.ortho, 4, 'm1-d1')]),
    V('vO1', 'm1', 'Mariam', '2026-10-05', ['m1-d1', 'm1-d2'], [L(T.ortho, 2, 'm1-d1'), L(T.white, 1, 'm1-d2')]),
    V('vO2', 'r1', 'Renova', '2026-10-12', ['r1-d1'], [L(T.white, 3, 'r1-d1')]),
    V('vC1', 'm1', 'Mariam', '2026-10-12', ['m1-d1'], [L(T.ortho, 9, 'm1-d1')], { callOnly: true, channel: 'call' }), // never counts
  ];
  const figs = o => ({ week: o.week, prevWeek: o.prevWeek, month: o.month, prevMonth: o.prevMonth, total: o.total });
  const grow = (repFilter, extra) => core.rxGrowth(Object.assign({ clinics: clinicsSeed(), visits: visitsSeed(), today: TODAY, repFilter, types: TYPES }, extra || {}));
  const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

  test('the new helpers are exported', () => {
    ['rxQty', 'rxTypeList', 'rxTypeName', 'rxTypesProblem', 'visitRxLines', 'cleanVisitRx', 'rxSig', 'rxText',
      'remapVisitDoctors', 'rxWindows', 'rxLedger'].forEach(n => assert.equal(typeof core[n], 'function', n));
    assert.equal(core.RX_MAX, 999);
    // the owner's two printed forms (11 Oct 2026) are the list until the supervisor saves his own
    assert.deepEqual(core.RX_DEFAULT_TYPES.map(t => ({ ...t })), [
      { id: 'ultramed', name: 'Ultramed fast moving products', active: true },
      { id: 'tepe', name: 'Tepe prescription', active: true }]);
  });

  test('rxQty: a whole number from 0 to 999, cleaned like an order quantity', () => {
    assert.deepEqual(['-4', '2.9', '99999', 'abc', '', null, '12 pcs', 3].map(q => core.rxQty(q)), [0, 2, 999, 0, 0, 0, 12, 3]);
    assert.equal(core.rxQty(undefined), 0);
    assert.equal(core.rxQty(' 7 '), 7);
    assert.equal(core.rxQty(999), 999);
  });

  test('rxTypeList: the owner\'s two forms when missing or damaged; order, first id, trimmed names, active by default, other fields kept', () => {
    const general = [{ id: 'ultramed', name: 'Ultramed fast moving products', active: true }, { id: 'tepe', name: 'Tepe prescription', active: true }];
    [null, undefined, 'junk', 42, {}, { types: 'x' }, { types: [] }, [], [null, 5, 'a', { name: 'no id' }, { id: '   ', name: 'blank id' }]]
      .forEach(doc => assert.deepEqual(core.rxTypeList(doc), general, JSON.stringify(doc)));
    // the default is a fresh copy each time — changing one never changes the next
    const g1 = core.rxTypeList(null); g1[0].name = 'changed';
    assert.equal(core.rxTypeList(null)[0].name, 'Ultramed fast moving products');
    assert.equal(core.RX_DEFAULT_TYPES[0].name, 'Ultramed fast moving products');
    const doc = { v: 1, rev: 2, types: [
      { id: ' b ', name: '  Ortho care prescription ' },
      { id: 'a', name: 'Kids prescription', active: false, brands: ['TEPE'] },
      { id: 'b', name: 'a second "b" — the first one wins' },
      { id: 'c', name: '   ' },
    ] };
    const list = core.rxTypeList(doc);
    assert.deepEqual(list, [
      { id: 'b', name: 'Ortho care prescription', active: true },
      { id: 'a', name: 'Kids prescription', active: false, brands: ['TEPE'] },
      { id: 'c', name: 'Prescription', active: true },
    ]);
    assert.equal(doc.types[0].id, ' b '); // the document itself is not touched
    assert.deepEqual(core.rxTypeList(doc.types), list); // a bare list works the same
    // every type retired: returned as it is — nothing is quietly switched back on
    assert.deepEqual(core.rxTypeList([{ id: 'x', name: 'X', active: false }]), [{ id: 'x', name: 'X', active: false }]);
  });

  test('rxTypeName: the current name by id, else the name saved on the line, else "Prescription"', () => {
    const list = [{ id: 'tortho', name: 'Ortho care prescription', active: true }];
    assert.equal(core.rxTypeName('tortho', list, 'an older name'), 'Ortho care prescription');
    assert.equal(core.rxTypeName('tortho', { types: list }, ''), 'Ortho care prescription');
    assert.equal(core.rxTypeName('tgone', list, 'Kids prescription'), 'Kids prescription');
    assert.equal(core.rxTypeName('tgone', list, '  '), 'Prescription');
    assert.equal(core.rxTypeName('tepe', null, null), 'Tepe prescription'); // the built-in list
  });

  test('rxTypesProblem: empty, too long, the same name twice (case and spaces ignored), none active; a good list passes', () => {
    assert.equal(core.rxTypesProblem([{ id: 'a', name: 'Ortho' }, { id: 'b', name: '   ' }]), 'name-empty');
    assert.equal(core.rxTypesProblem([{ id: 'a', name: 'x'.repeat(41) }]), 'name-long');
    assert.equal(core.rxTypesProblem([{ id: 'a', name: ' ' + 'x'.repeat(40) + ' ' }]), null);
    assert.equal(core.rxTypesProblem([{ id: 'a', name: 'Whitening & care prescription' }, { id: 'b', name: '  whitening &   CARE prescription ' }]), 'name-duplicate');
    assert.equal(core.rxTypesProblem([{ id: 'a', name: 'Ortho' }, { id: 'b', name: 'ortho', active: false }]), 'name-duplicate'); // a retired name is still taken
    assert.equal(core.rxTypesProblem([{ id: 'a', name: 'Ortho', active: false }]), 'no-active');
    assert.equal(core.rxTypesProblem([]), 'no-active');
    assert.equal(core.rxTypesProblem([{ id: 'a', name: 'Ortho', active: false }, { id: 'b', name: 'Kids' }]), null);
    assert.equal(core.rxTypesProblem({ types: [{ id: 'a', name: 'Ortho' }] }), null); // the document works too
  });

  test('cleanVisitRx: whole quantities, known types, only people met (or the clinic), one line each, in order, current names', () => {
    const types = core.rxTypeList([T.ortho, T.white, T.kids]);
    const out = core.cleanVisitRx([
      { type: 'twhite', qty: '2.9', doctorId: 'd2' },                    // a decimal → 2
      { type: 'tortho', qty: 3, doctorId: 'd1', name: 'an older name' },
      { type: 'tortho', qty: '4', doctorId: 'd1' },                      // the same type and person → summed
      { type: 'tkids', qty: 1, doctorId: 'd1' },                         // retired: still saved on this visit
      { type: 'tzzz', qty: 1, doctorId: 'd1' },                          // a type nobody knows → dropped
      { type: 'tortho', qty: 1, doctorId: 'dX' },                        // a person not met → dropped
      { type: 'tortho', qty: -2, doctorId: 'd1' },                       // negative → nothing
      { type: 'tortho', qty: 0, doctorId: 'd2' },                        // zero → nothing
      { type: 'twhite', qty: 'abc', doctorId: 'd1' },                    // junk → nothing
      { type: '', qty: 5, doctorId: 'd1' },                              // no type → nothing
      null, 'junk',
      { type: 'tortho', qty: 5, doctorId: null },                        // the clinic (no one person): always allowed
      { type: 'twhite', qty: '99999', doctorId: '' },                    // '' is the clinic too; capped at 999
    ], { types, doctorIds: ['d1', 'd2'] });
    // people in the order met, the clinic last; types in the list's order
    assert.deepEqual(out, [
      { type: 'tortho', name: 'Ortho care prescription', qty: 7, doctorId: 'd1' },
      { type: 'tkids', name: 'Kids prescription', qty: 1, doctorId: 'd1' },
      { type: 'twhite', name: 'Whitening prescription', qty: 2, doctorId: 'd2' },
      { type: 'tortho', name: 'Ortho care prescription', qty: 5, doctorId: null },
      { type: 'twhite', name: 'Whitening prescription', qty: 999, doctorId: null },
    ]);
    // lines summed never pass 999
    assert.deepEqual(core.cleanVisitRx([{ type: 'tortho', qty: 600, doctorId: 'd1' }, { type: 'tortho', qty: 600, doctorId: 'd1' }], { types, doctorIds: ['d1'] }),
      [{ type: 'tortho', name: 'Ortho care prescription', qty: 999, doctorId: 'd1' }]);
    // a new customer created in the form: nobody on file, the clinic block only
    assert.deepEqual(core.cleanVisitRx([{ type: 'tortho', qty: 2, doctorId: null }, { type: 'tortho', qty: 2, doctorId: 'd1' }], { types, doctorIds: [] }),
      [{ type: 'tortho', name: 'Ortho care prescription', qty: 2, doctorId: null }]);
    // editing a visit whose type this phone does not know: kept, under the name it was saved with
    const keep = [{ type: 'tother', name: 'Implant care prescription', qty: 2, doctorId: 'd1' }];
    assert.deepEqual(core.cleanVisitRx([{ type: 'tother', qty: 3, doctorId: 'd1' }, { type: 'tortho', qty: 1, doctorId: 'd1' }], { types, doctorIds: ['d1'], keep }), [
      { type: 'tortho', name: 'Ortho care prescription', qty: 1, doctorId: 'd1' },
      { type: 'tother', name: 'Implant care prescription', qty: 3, doctorId: 'd1' },
    ]);
    assert.deepEqual(core.cleanVisitRx([{ type: 'tother', qty: 3, doctorId: 'd1' }], { types, doctorIds: ['d1'] }), []); // …but not without it
    // no list on this phone: the built-in list (the owner's two forms) only
    assert.deepEqual(core.cleanVisitRx([{ type: 'tepe', qty: 3, doctorId: 'd1' }, { type: 'tortho', qty: 1, doctorId: 'd1' }], { doctorIds: ['d1'] }),
      [{ type: 'tepe', name: 'Tepe prescription', qty: 3, doctorId: 'd1' }]);
    assert.deepEqual(core.cleanVisitRx(null, { types, doctorIds: ['d1'] }), []);
  });

  test('visitRxLines: field visits only; quantities as whole numbers; junk lines dropped', () => {
    const rx = [{ type: 'tortho', name: 'Ortho care prescription', qty: '3', doctorId: 'd1' }, { type: 'twhite', name: 'Whitening prescription', qty: 1, doctorId: '' },
      { type: 'tortho', name: 'x', qty: 0, doctorId: 'd1' }, { name: 'no type', qty: 2, doctorId: 'd1' }, null, 'junk'];
    assert.deepEqual(core.visitRxLines({ id: 'v', date: TODAY, rx }), [
      { type: 'tortho', name: 'Ortho care prescription', qty: 3, doctorId: 'd1' },
      { type: 'twhite', name: 'Whitening prescription', qty: 1, doctorId: null },
    ]);
    assert.deepEqual(core.visitRxLines({ id: 'c', callOnly: true, rx }), []);   // a call
    assert.deepEqual(core.visitRxLines({ id: 'o', orderOnly: true, rx }), []);  // a phone order
    assert.deepEqual(core.visitRxLines({ id: 'n' }), []);
    assert.deepEqual(core.visitRxLines({ id: 'bad', rx: 'x' }), []);
    assert.deepEqual(core.visitRxLines(null), []);
  });

  test('dedupeVisits: different prescriptions = another visit; an exact copy is still one; visits without lines group exactly as before', () => {
    const a = { id: 'v1', date: '2026-10-11', rep: 'Mariam', clinicId: 'c1', notes: '', orderTotal: 0, orders: [], doctorIds: ['d1'] };
    const b = Object.assign({}, a, { id: 'v2', rx: [{ type: 't1', name: 'Ortho', qty: 20, doctorId: 'd1' }] });
    assert.deepEqual(core.dedupeVisits([a, b]).unique.map(v => v.id), ['v1', 'v2']);
    const c = Object.assign({}, b, { id: 'v3', rx: [{ type: 't1', name: 'Ortho', qty: 21, doctorId: 'd1' }] });
    assert.equal(core.dedupeVisits([b, c]).unique.length, 2);
    // a double-save: the same lines (a renamed type does not make it another visit)
    const copy = Object.assign({}, b, { id: 'v2b', rx: b.rx.map(l => Object.assign({}, l, { name: 'renamed since' })) });
    assert.deepEqual(core.dedupeVisits([b, copy]), { unique: [b], dupCount: 1 });
    // the order of the lines does not matter
    assert.equal(core.rxSig([{ type: 'b', qty: 2, doctorId: 'd' }, { type: 'a', qty: 1, doctorId: null }]), 'a::1,b:d:2');
    assert.equal(core.rxSig([{ type: 'a', qty: 1, doctorId: null }, { type: 'b', qty: 2, doctorId: 'd' }]), 'a::1,b:d:2');
    // calls never carry prescriptions: lines on a call do not split it
    const call = { id: 'k1', date: '2026-10-11', rep: 'Mariam', clinicId: 'c1', callOnly: true, notes: '' };
    assert.equal(core.dedupeVisits([call, Object.assign({}, call, { id: 'k2', rx: b.rx })]).unique.length, 1);
    // without lines: exactly the key used before v114 (200 synthetic visits)
    const oldDedupe = visits => { const seen = {}, unique = []; let dup = 0;
      visits.forEach(v => { const key = [v.date, v.rep, v.clinicId, v.callOnly ? 1 : 0, v.orderTotal || 0, (v.notes || ''), (v.orders || []).length].join('|');
        if(seen[key]){ dup++; return; } seen[key] = 1; unique.push(v); });
      return { unique, dupCount: dup }; };
    const vs = [];
    for(let i = 0; i < 200; i++) vs.push({ id: 'v' + i, date: '2026-10-0' + (1 + i % 5), rep: i % 3 ? 'Mariam' : 'Renova', clinicId: 'c' + (i % 4),
      callOnly: i % 7 === 0, orderTotal: (i % 6) * 10, notes: i % 9 ? '' : 'x', orders: i % 11 ? [] : [{ id: 'o' }] });
    const now = core.dedupeVisits(vs), before = oldDedupe(vs);
    assert.ok(before.dupCount > 0);
    assert.deepEqual(now.unique.map(v => v.id), before.unique.map(v => v.id));
    assert.equal(now.dupCount, before.dupCount);
  });

  test('rxLedger: one row per line from the visits plus the old profile entries — samples, gifts, calls and phone orders never', () => {
    const clinics = clinicsSeed();
    clinics[0].doctors[0].handovers.push(
      { id: 'h2', date: '2026-10-10', kind: 'sample', what: 'tips', qty: 5, by: 'Mariam' },
      { id: 'h3', date: '2026-10-10', kind: 'gift', what: 'mug', by: 'Mariam' },
      { id: 'h4', date: '2026-10-09', kind: 'prescription', what: 'pads', qty: '3', by: 'Renova' },
      { date: '2026-10-08', kind: 'prescription', what: 'pads', qty: 0 });
    const visits = visitsSeed().concat([
      V('vP1', 'm1', 'Mariam', '2026-10-12', ['m1-d1'], [L(T.ortho, 7, 'm1-d1')], { orderOnly: true }),   // a phone order: never
      V('vJ1', 'm1', 'Mariam', '2026-10-13', ['m1-d1'], [L(T.white, 2, 'm1-d1')], { withRep: 'Renova' }), // joint: one record
      V('vX1', 'zz', 'Mariam', '2026-10-13', ['zz-d1'], [L(T.ortho, 5, 'zz-d1')]),                         // a clinic not in the list
    ]);
    const all = core.rxLedger({ clinics, visits }, { repFilter: 'all' });
    assert.deepEqual(all.map(r => r.id).sort(), ['h1', 'h4', 'm1|m1-d1|4', 'vJ1:0', 'vO1:0', 'vO1:1', 'vO2:0', 'vS1:0']);
    const row = id => all.find(r => r.id === id);
    assert.deepEqual(row('h1'), { source: 'profile', id: 'h1', visitId: null, date: '2026-10-12', clinicId: 'm1', doctorId: 'm1-d1', listed: true,
      type: null, name: null, qty: 2, rep: 'Mariam', withRep: null });
    assert.equal(row('h4').qty, 3);            // '3' counts as 3
    assert.equal(row('h4').rep, 'Renova');     // whoever handed it over
    assert.equal(row('m1|m1-d1|4').qty, 1);    // an old entry without a quantity counts as one, as before
    assert.deepEqual(row('vO1:1'), { source: 'visit', id: 'vO1:1', visitId: 'vO1', date: '2026-10-05', clinicId: 'm1', doctorId: 'm1-d2', listed: true,
      type: 'twhite', name: 'Whitening prescription', qty: 1, rep: 'Mariam', withRep: null });
    // a joint visit: one row, credited to the person who logged it
    assert.deepEqual([row('vJ1:0').rep, row('vJ1:0').withRep, all.filter(r => r.visitId === 'vJ1').length], ['Mariam', 'Renova', 1]);
    // the owner filter: the clinic's current owner, whoever handed them over (as the Doctors page)
    assert.deepEqual(core.rxLedger({ clinics, visits }, { repFilter: 'Renova' }).map(r => r.id), ['vO2:0']);
    assert.deepEqual(core.rxLedger({ clinics, visits }, { repFilter: 'Mariam' }).map(r => r.id).sort(), ['h1', 'h4', 'm1|m1-d1|4', 'vJ1:0', 'vO1:0', 'vO1:1', 'vS1:0']);
    assert.equal(core.rxLedger({ clinics, visits }).length, all.length); // no filter = everyone
    // a line to the clinic, and one to a doctor no longer on file
    const extra = core.rxLedger({ clinics, visits: [V('vU', 'm1', 'Mariam', TODAY, ['m1-gone'], [L(T.ortho, 2, null), L(T.white, 1, 'm1-gone')])] });
    assert.deepEqual(extra.filter(r => r.source === 'visit').map(r => [r.doctorId, r.listed]), [[null, false], ['m1-gone', false]]);
  });

  test('rxWindows: this week from Sunday and this month from the 1st, each against the same days before', () => {
    assert.deepEqual(core.rxWindows('2026-10-11'), { weekFrom: '2026-10-11', weekTo: '2026-10-11', prevWeekFrom: '2026-10-04', prevWeekTo: '2026-10-04',
      monthFrom: '2026-10-01', monthTo: '2026-10-11', prevMonthFrom: '2026-09-01', prevMonthTo: '2026-09-11' });
    assert.deepEqual(core.rxWindows('2026-10-12'), { weekFrom: '2026-10-11', weekTo: '2026-10-12', prevWeekFrom: '2026-10-04', prevWeekTo: '2026-10-05',
      monthFrom: '2026-10-01', monthTo: '2026-10-12', prevMonthFrom: '2026-09-01', prevMonthTo: '2026-09-12' });
    assert.deepEqual(core.rxWindows('2026-10-31'), { weekFrom: '2026-10-25', weekTo: '2026-10-31', prevWeekFrom: '2026-10-18', prevWeekTo: '2026-10-24',
      monthFrom: '2026-10-01', monthTo: '2026-10-31', prevMonthFrom: '2026-09-01', prevMonthTo: '2026-09-30' });
    assert.deepEqual(core.rxWindows('2026-03-30'), { weekFrom: '2026-03-29', weekTo: '2026-03-30', prevWeekFrom: '2026-03-22', prevWeekTo: '2026-03-23',
      monthFrom: '2026-03-01', monthTo: '2026-03-30', prevMonthFrom: '2026-02-01', prevMonthTo: '2026-02-28' });
    // rxGrowth on those windows: on Monday 12 Oct, Sun–Mon against Sun–Mon of last week — not 1 against
    // the whole of last week (6), which used to show −83% when the same days were equal
    const clinics = [{ id: 'c1', name: 'C1', rep: 'Mariam', doctors: [{ id: 'd1', name: 'Dr A', handovers: [
      { date: '2026-10-11', kind: 'prescription', qty: 1 }, { date: '2026-10-04', kind: 'prescription', qty: 1 }, { date: '2026-10-06', kind: 'prescription', qty: 5 },
      { date: '2026-09-30', kind: 'prescription', qty: 2 }, { date: '2026-02-28', kind: 'prescription', qty: 3 }, { date: '2026-03-01', kind: 'prescription', qty: 4 }] }] }];
    const at = today => core.rxGrowth({ clinics, visits: [], today, repFilter: 'all' }).totals;
    assert.deepEqual([at('2026-10-12').week, at('2026-10-12').prevWeek, at('2026-10-12').weekGrowth], [1, 1, 0]);
    assert.deepEqual([at('2026-10-11').week, at('2026-10-11').prevWeek], [1, 1]);
    assert.equal(at('2026-10-31').prevMonth, 2);   // 30 Sep is inside 1–30 Sep
    assert.equal(at('2026-10-29').prevMonth, 0);   // …but not inside 1–29 Sep
    assert.deepEqual([at('2026-03-30').month, at('2026-03-30').prevMonth], [4, 3]); // 1 Mar against 1–28 Feb
  });

  test('rxGrowth: the harness baseline — totals, by doctor, by center, by type; growth only against something', () => {
    const team = grow('all');
    assert.deepEqual(team.windows, core.rxWindows(TODAY));
    assert.deepEqual(figs(team.totals), { week: 5, prevWeek: 3, month: 8, prevMonth: 0, total: 12 });
    assert.equal(team.totals.weekGrowth, 67);     // 3 → 5
    assert.equal(team.totals.monthGrowth, null);  // from 0: no percentage (it was 100)
    assert.deepEqual(team.totals.incomplete, { week: false, prevWeek: false, month: false, prevMonth: false, total: false });
    // by doctor: the doctors on file, by this month then all time
    assert.deepEqual(team.byDoctor.map(d => d.doctorId), ['m1-d1', 'r1-d1', 'm1-d2']);
    const doc = id => team.byDoctor.find(d => d.doctorId === id);
    assert.deepEqual(figs(doc('m1-d1')), { week: 2, prevWeek: 2, month: 4, prevMonth: 0, total: 8 }); // the call's 9 never
    assert.deepEqual(figs(doc('m1-d2')), { week: 0, prevWeek: 1, month: 1, prevMonth: 0, total: 1 });
    assert.deepEqual(figs(doc('r1-d1')), { week: 3, prevWeek: 0, month: 3, prevMonth: 0, total: 3 });
    assert.deepEqual([doc('m1-d1').weekGrowth, doc('m1-d2').weekGrowth, doc('r1-d1').weekGrowth], [0, -100, null]);
    assert.deepEqual([doc('m1-d1').name, doc('m1-d1').clinicId, doc('m1-d1').clinicName, doc('m1-d1').rep], ['Dr. Huda Ali', 'm1', 'Dental 5 Clinic', 'Mariam']);
    // by center
    assert.deepEqual(team.byClinic.map(c => [c.clinicId, c.name, c.rep, c.doctors, c.unnamed, c.unlisted, c.week, c.prevWeek, c.weekGrowth, c.month, c.total]),
      [['m1', 'Dental 5 Clinic', 'Mariam', 2, 0, 0, 2, 3, -33, 5, 9], ['r1', 'Summit Dental Center', 'Renova', 1, 0, 0, 3, 0, null, 3, 3]]);
    // by type: every active type (at 0 too), a retired one only with lines, the profile entries apart
    assert.deepEqual(team.byType.map(t => [t.type, t.name, t.active, t.week, t.month, t.total]), [
      ['tortho', 'Ortho care prescription', true, 0, 2, 6],
      ['twhite', 'Whitening prescription', true, 3, 4, 4],
      ['timpl', 'وصفة العناية بالزراعة', true, 0, 0, 0],
      [null, 'Type not recorded (doctor profile)', null, 2, 2, 2]]);
    // the rows, newest first, for the export
    assert.equal(team.rows.length, 5);
    assert.deepEqual(team.rows.map(r => r.date), team.rows.map(r => r.date).sort().reverse());
    // Mariam's own page: her clinics only (Faisal is Renova's)
    const mar = grow('Mariam');
    assert.deepEqual(figs(mar.totals), { week: 2, prevWeek: 3, month: 5, prevMonth: 0, total: 9 });
    assert.deepEqual(mar.byDoctor.map(d => d.doctorId), ['m1-d1', 'm1-d2']);
    // nothing in any window: no growth at all, never 0% or 100%
    const later = grow('all', { today: '2026-12-15' });
    assert.deepEqual([later.totals.week, later.totals.weekGrowth, later.totals.month, later.totals.monthGrowth, later.totals.total], [0, null, 0, null, 12]);
  });

  test('rxGrowth: a visit logged today counts once, for the doctor who received the forms', () => {
    const visits = visitsSeed().concat([V('vN1', 'm1', 'Mariam', TODAY, ['m1-d1', 'm1-d2'], [L(T.ortho, 5, 'm1-d1'), L(T.white, 2, 'm1-d1')])]);
    const mar = grow('Mariam', { visits });
    const huda = mar.byDoctor.find(d => d.doctorId === 'm1-d1'), omar = mar.byDoctor.find(d => d.doctorId === 'm1-d2');
    assert.deepEqual([huda.week, huda.month, huda.total, omar.total], [9, 11, 15, 1]); // Omar was met but given nothing
    assert.deepEqual([mar.totals.week, mar.totals.month, mar.totals.total], [9, 12, 16]);
    const team = grow('all', { visits });
    assert.deepEqual([team.totals.week, team.totals.month, team.totals.total], [12, 15, 19]);
  });

  test('rxGrowth: every view adds up — doctors + left at the clinic + no longer listed = centers = types = total, in every window', () => {
    const clinics = clinicsSeed();
    const visits = visitsSeed().concat([
      V('vU1', 'm1', 'Mariam', '2026-10-12', ['m1-d1', 'm1-gone'],
        [L(T.ortho, 1, 'm1-d1'), L(T.white, 3, 'm1-gone'), L({ id: 'general', name: 'General prescription' }, 2, null)]),
      V('vU2', 'r1', 'Renova', '2026-09-08', ['r1-d1'], [L(T.kids, 4, 'r1-d1'), L({ id: 'tlost', name: 'Lost type' }, 1, null)]),
    ]);
    ['all', 'Mariam', 'Renova'].forEach(repFilter => {
      const g = core.rxGrowth({ clinics, visits, today: TODAY, repFilter, types: TYPES });
      ['week', 'prevWeek', 'month', 'prevMonth', 'total'].forEach(w => {
        const inW = r => w === 'total' || (r.date >= g.windows[w + 'From'] && r.date <= g.windows[w + 'To']);
        const rest = sum(g.rows.filter(r => r.doctorId == null || !r.listed), r => inW(r) ? r.qty : 0);
        const at = repFilter + ' ' + w;
        assert.equal(sum(g.byClinic, c => c[w]), g.totals[w], at);
        assert.equal(sum(g.byType, t => t[w]), g.totals[w], at);
        assert.equal(sum(g.byDoctor, d => d[w]) + rest, g.totals[w], at);
        assert.equal(sum(g.rows, r => inW(r) ? r.qty : 0), g.totals[w], at);
      });
      assert.equal(sum(g.byDoctor, d => d.total) + sum(g.byClinic, c => c.unnamed) + sum(g.byClinic, c => c.unlisted), g.totals.total, repFilter);
    });
    const g = core.rxGrowth({ clinics, visits, today: TODAY, repFilter: 'all', types: TYPES });
    const m1 = g.byClinic.find(c => c.clinicId === 'm1'), r1 = g.byClinic.find(c => c.clinicId === 'r1');
    assert.deepEqual([m1.doctors, m1.unnamed, m1.unlisted, m1.total], [2, 2, 3, 15]);
    assert.deepEqual([r1.doctors, r1.unnamed, r1.unlisted, r1.total], [1, 1, 0, 8]);
    assert.ok(!g.byDoctor.some(d => d.doctorId === 'm1-gone' || d.doctorId == null));
    // by type: the retired Kids shows because it has lines; types this list does not know keep their saved names
    assert.deepEqual(g.byType.map(t => [t.type, t.name, t.active, t.total]), [
      ['tortho', 'Ortho care prescription', true, 7],
      ['twhite', 'Whitening prescription', true, 7],
      ['timpl', 'وصفة العناية بالزراعة', true, 0],
      ['tkids', 'Kids prescription', false, 4],
      ['general', 'General prescription', null, 2],
      ['tlost', 'Lost type', null, 1],
      [null, 'Type not recorded (doctor profile)', null, 2]]);
    // a renamed type shows its current name; the lines keep the id
    const renamed = { types: [T.ortho, Object.assign({}, T.white, { name: 'Whitening & care prescription' }), T.impl, T.kids] };
    const g2 = core.rxGrowth({ clinics, visits, today: TODAY, repFilter: 'all', types: renamed });
    assert.deepEqual(g2.byType.filter(t => t.type === 'twhite').map(t => [t.name, t.total]), [['Whitening & care prescription', 7]]);
  });

  test('rxGrowth: a month whose visits did not load makes every window touching it incomplete — no growth there', () => {
    const visits = visitsSeed().concat([V('vS2', 'm1', 'Mariam', '2026-09-05', ['m1-d1'], [L(T.ortho, 2, 'm1-d1')])]);
    const ok = grow('all', { visits });
    assert.equal(ok.totals.monthGrowth, 300); // 2 → 8
    const g = grow('all', { visits, brokenMonths: ['2026-09'] });
    assert.deepEqual(g.totals.incomplete, { week: false, prevWeek: false, month: false, prevMonth: true, total: true });
    assert.equal(g.totals.monthGrowth, null);
    assert.equal(g.totals.weekGrowth, 67); // the week does not touch September
    assert.ok(g.byDoctor.length && g.byDoctor.every(d => d.monthGrowth === null));
    assert.ok(g.byClinic.every(c => c.monthGrowth === null));
    assert.deepEqual(figs(g.totals), figs(ok.totals)); // the figures themselves are what loaded
    // on Thu 1 Oct this week reaches back into September too
    const early = grow('all', { visits, today: '2026-10-01', brokenMonths: ['2026-09'] });
    assert.deepEqual(early.totals.incomplete, { week: true, prevWeek: true, month: false, prevMonth: true, total: true });
    assert.equal(early.totals.weekGrowth, null);
  });

  test('a re-dated visit moves to its new window; the total stays', () => {
    const visits = visitsSeed();
    const before = grow('Mariam', { visits });
    visits.find(v => v.id === 'vO1').date = '2026-09-30';
    const after = grow('Mariam', { visits });
    assert.deepEqual(figs(before.totals), { week: 2, prevWeek: 3, month: 5, prevMonth: 0, total: 9 });
    assert.deepEqual(figs(after.totals), { week: 2, prevWeek: 0, month: 2, prevMonth: 0, total: 9 });
  });

  test('doctorAnalytics: a visit line counts for its own doctor only, an old profile entry once, "3" as 3', () => {
    const clinics = [{ id: 'c1', name: 'C1', rep: 'Mariam', doctors: [
      { id: 'd1', name: 'Dr A', handovers: [{ date: '2026-10-10', kind: 'prescription', qty: '3' }, { date: '2026-10-09', kind: 'prescription', qty: 2 },
        { date: '2026-10-08', kind: 'sample', what: 'tips', qty: '4' }, { date: '2026-10-07', kind: 'gift', what: 'mug' }] },
      { id: 'd2', name: 'Dr B' }] }];
    const visits = [
      { id: 'v1', clinicId: 'c1', rep: 'Mariam', date: '2026-10-11', doctorIds: ['d1', 'd2'], notes: '', rx: [{ type: 'general', name: 'General prescription', qty: 5, doctorId: 'd1' }] },
      { id: 'v2', clinicId: 'c1', rep: 'Mariam', date: '2026-10-11', doctorIds: ['d1'], notes: '', callOnly: true, rx: [{ type: 'general', qty: 9, doctorId: 'd1' }] },
    ];
    const rows = core.doctorAnalytics({ clinics, visits, today: '2026-10-11' });
    const a = rows.find(d => d.id === 'd1').handovers, b = rows.find(d => d.id === 'd2');
    assert.deepEqual(a, { prescription: 10, rxWeek: 5, rxPrevWeek: 0, rxMonth: 10, rxPrevMonth: 0, sample: 4, gift: 1, other: 0, count: 5, last: '2026-10-11' });
    assert.equal(b.handovers.prescription, 0); // met on the same visit, given nothing
    assert.equal(b.fieldVisits, 1);           // …but the visit is still in his log
  });

  test('remapVisitDoctors: a merged duplicate doctor is re-pointed in who was met and in the prescription lines', () => {
    const v = { id: 'v', doctorIds: ['dX', 'd2', 'd1'], doctorId: 'dX', rx: [
      { type: 't1', name: 'T1', qty: 2, doctorId: 'd1' },
      { type: 't1', name: 'T1', qty: 3, doctorId: 'dX' },
      { type: 't2', name: 'T2', qty: 1, doctorId: 'dX' },
      { type: 't1', name: 'T1', qty: 4, doctorId: 'd2' },
      { type: 't1', name: 'T1', qty: 1, doctorId: null }] };
    assert.equal(core.remapVisitDoctors(v, { dX: 'd1' }), true);
    assert.deepEqual(v.doctorIds, ['d1', 'd2']);
    assert.equal(v.doctorId, 'd1');
    assert.deepEqual(v.rx, [
      { type: 't1', name: 'T1', qty: 5, doctorId: 'd1' },  // the colliding lines are merged
      { type: 't2', name: 'T2', qty: 1, doctorId: 'd1' },
      { type: 't1', name: 'T1', qty: 4, doctorId: 'd2' },
      { type: 't1', name: 'T1', qty: 1, doctorId: null }]);
    assert.equal(core.remapVisitDoctors(v, { dX: 'd1' }), false); // nothing left to move
    // only a line names the duplicate; the person's lines stay together, in the order met
    const w = { id: 'w', doctorIds: ['d1', 'd2'], rx: [{ type: 't1', qty: 1, doctorId: 'd1' }, { type: 't1', qty: 1, doctorId: 'd2' }, { type: 't2', qty: 1, doctorId: 'dX' }] };
    assert.equal(core.remapVisitDoctors(w, { dX: 'd1' }), true);
    assert.deepEqual(w.rx.map(l => l.type + ':' + l.doctorId), ['t1:d1', 't2:d1', 't1:d2']);
    // merged lines never pass 999
    const big = { id: 'b', doctorIds: ['d1', 'dX'], rx: [{ type: 't1', qty: 600, doctorId: 'd1' }, { type: 't1', qty: 600, doctorId: 'dX' }] };
    assert.equal(core.remapVisitDoctors(big, { dX: 'd1' }), true);
    assert.deepEqual([big.doctorIds, big.rx], [['d1'], [{ type: 't1', qty: 999, doctorId: 'd1' }]]);
    // a visit that names nobody in the map is untouched
    const other = { id: 'o', doctorIds: ['d1'], doctorId: 'd1', rx: [{ type: 't1', qty: 1, doctorId: 'd1' }] };
    const snap = JSON.stringify(other);
    assert.equal(core.remapVisitDoctors(other, { dX: 'd1' }), false);
    assert.equal(JSON.stringify(other), snap);
  });

  test('rxText: one line for the CSV, Excel and copy — the clinic and a doctor no longer listed named plainly', () => {
    const list = [T.ortho, T.white, { id: 'general', name: 'General prescription', active: true }];
    const names = { 'm1-d1': 'Dr. Huda Ali' };
    const doctorName = id => names[id] || null;
    assert.equal(core.rxText([
      { type: 'tortho', name: 'an older name', qty: 5, doctorId: 'm1-d1' },
      { type: 'twhite', name: 'Whitening prescription', qty: 2, doctorId: 'm1-d1' },
      { type: 'general', name: 'General prescription', qty: 1, doctorId: null },
    ], { list, doctorName }), 'Dr. Huda Ali: Ortho care prescription ×5, Whitening prescription ×2; the clinic (no one person): General prescription ×1');
    assert.equal(core.rxText([{ type: 'tgone', name: 'Kids prescription', qty: 3, doctorId: 'm1-d9' }], { list, doctorName }), 'a doctor no longer listed: Kids prescription ×3');
    assert.equal(core.rxText([], { list, doctorName }), '');
    assert.equal(core.rxText(null), '');
  });
});

// ---------- Arabic UI dictionary ----------
describe('UMI18N dictionary', () => {
  const i18n = require('../www/js/i18n.js');
  test('every entry is a real Arabic translation of a non-empty English key', () => {
    const keys = Object.keys(i18n.AR);
    assert.ok(keys.length > 700, `expected a full dictionary, got ${keys.length}`);
    keys.forEach(k => {
      assert.ok(k.trim().length > 0, 'empty key');
      assert.ok(/[؀-ۿ]/.test(i18n.AR[k]), `no Arabic in translation of ${JSON.stringify(k)}`);
    });
  });
  test('tr() matches exact strings, wrapped whitespace, and numeric patterns', () => {
    assert.equal(i18n.tr('Save visit'), 'حفظ الزيارة');
    assert.equal(i18n.tr('  Save visit \n'), 'حفظ الزيارة');
    assert.equal(i18n.tr("No ERP sales file imported yet.\n      Import this week's file to keep coaching based on real invoices. Tap to import →"),
      'لم يُستورد ملف مبيعات ERP بعد. استورد ملف هذا الأسبوع ليبقى التوجيه مبنياً على فواتير حقيقية. اضغط للاستيراد ←');
    assert.equal(i18n.tr('· last visit 5d ago · follow-up 3 سبتمبر'), '· آخر زيارة قبل 5 يوم · متابعة 3 سبتمبر');
    assert.equal(i18n.tr('Mariam · never visited'), 'Mariam · لم تُزر أبداً');
    assert.equal(i18n.tr('Class B · 17 (24%)'), 'فئة B · 17 (24%)');
    assert.equal(i18n.tr('Good evening, Dr. Ghaith'), 'مساء الخير، Dr. Ghaith');
    assert.equal(i18n.tr('3 visits · 1 order'), '3 زيارة · 1 أوردر');
    // round 3: the whole-day Restore's question and stops, the unfinished rename
    assert.match(i18n.tr("Restore data from 2026-11-13? The clinics, tasks and this month's visits become that day's backup: 0 clinics, 0 tasks and 1 visits of this month that it does not hold are removed. Past months' visits, the sales files and the product catalog stay as they are. Everything it replaces is, as it is now, in the full backup saved to this device at 14:05 or in today's backup (the data as it was before your restore at 13:50) (checked just now). Today's backup stays as it is."),
      /في النسخة الكاملة المحفوظة على هذا الجهاز الساعة 14:05 أو في نسخة اليوم الاحتياطية \(البيانات كما كانت قبل استرجاعك الساعة 13:50\) \(تم التحقق الآن\)\. ونسخة اليوم تبقى كما هي\.$/);
    assert.equal(i18n.tr("this month's visits, the tasks changed after the full backup on this device was made (at 10:00): what changed since is in no backup, and this restore would remove it."),
      'زيارات هذا الشهر، المهام تغيّرت بعد إنشاء النسخة الكاملة على هذا الجهاز (الساعة 10:00): ما تغيّر بعدها ليس في أي نسخة، وهذا الاسترجاع سيحذفه.');
    assert.equal(i18n.tr('Restore stopped — the tasks changed on another phone while it ran. Nothing was changed.'), 'توقف الاسترجاع — المهام تغيّرت على هاتف آخر أثناء التنفيذ. لم يتغير شيء.');
    assert.match(i18n.tr("Restore failed. Part of what it had written could not be put back (no connection?). The data as it was is in today's backup (the data as it was before this restore). Check the connection, then tap Restore again."),
      /^فشل الاسترجاع\. تعذّر إرجاع جزء مما كتبه .* في نسخة اليوم الاحتياطية \(البيانات كما كانت قبل هذا الاسترجاع\)\. تحقق من الاتصال/);
    assert.equal(i18n.tr('⚠️ The rename of "Renova" to "Renova K." was not finished: the team list has the new name, 2 records (clinics, visits, tasks, plans, targets) still have the old one.'),
      '⚠️ لم تكتمل إعادة تسمية «Renova» إلى «Renova K.»: قائمة الفريق تحمل الاسم الجديد، و2 سجلاً (عيادات، زيارات، مهام، خطط، تارغت) ما زالت بالاسم القديم.');
    assert.equal(i18n.tr('🔒 Not allowed for this login — kept on this phone, not sent (ask the supervisor)'), '🔒 غير مسموح لهذا الحساب — محفوظ على هذا الهاتف ولم يُرسل (اسأل المشرف)');
    assert.equal(i18n.tr('✅ Rename finished'), '✅ اكتملت إعادة التسمية');
  });
  test('a leading emoji or arrow is kept and the words behind it are translated', () => {
    assert.equal(i18n.tr('📞 Call'), '📞 مكالمة');
    assert.equal(i18n.tr('👨‍⚕️ Doctors by specialty'), '👨‍⚕️ الأطباء حسب التخصص');
    assert.equal(i18n.tr('⏳ Not visited in this window (72)'), '⏳ لم تُزر في هذه الفترة (72)');
    // arrows point into the text, so they flip for right-to-left
    assert.equal(i18n.tr('→ Clear open tasks at the start of each day before new ones pile on top.'),
      '← أنجز المهام المفتوحة في بداية كل يوم قبل أن تتراكم فوقها مهام جديدة.');
    assert.equal(i18n.tr('🦷 Bright Smile Dental'), null);
  });
  test('dot-separated status lines translate each segment and keep names', () => {
    assert.equal(i18n.tr('Renova · ⭕ no visits yet'), 'Renova · ⭕ لا زيارات بعد');
    assert.equal(i18n.tr('Mariam · 3 visits · 📞 1 call · last 3 سبتمبر · Credit'), 'Mariam · 3 زيارة · 📞 1 مكالمة · آخر زيارة 3 سبتمبر · آجل');
    assert.equal(i18n.tr('Hilal Dental · Salmiya'), null);
  });
  test('multi-line blocks are translated line by line, untranslated lines kept', () => {
    assert.equal(i18n.tr('Save visit\nHilal Dental Center\n  Cancel'), 'حفظ الزيارة\nHilal Dental Center\n  إلغاء');
    assert.equal(i18n.tr('Hilal Dental Center\nOther Clinic'), null);
  });
  test('sales-coach cards keep clinic names and figures, translate the words around them', () => {
    assert.equal(i18n.tr('3 overdue follow-ups'), '3 متابعة متأخرة');
    assert.equal(i18n.tr('5ayr Pharmacy (never visited), Sample Seaside Hospital (12d) +27 more. Class A/B clinics buy the most — put them in next week’s plan.'),
      '5ayr Pharmacy (لم تُزر أبداً), Sample Seaside Hospital (قبل 12 يوم) +27 أخرى. عيادات الفئة A/B تشتري الأكثر — ضعها في خطة الأسبوع القادم.');
    assert.equal(i18n.tr('300.000 KD (from uploaded sales) of 1,000.000 KD so far. Needs about 50 KD/day for the remaining 14 working days (Sun–Thu) — steer the visits toward clinics that already order.'),
      '300.000 د.ك (من ملف المبيعات المرفوع) من 1,000.000 د.ك حتى الآن. تحتاج نحو 50 د.ك/يوم لبقية 14 يوم عمل (الأحد–الخميس) — وجّه الزيارات نحو العيادات التي تشتري بالفعل.');
    // the core's own source label and a grouped per-day amount (the money format, integration pass)
    assert.equal(i18n.tr('12,989.000 KD (ERP sales files) of 20,000.000 KD so far. Needs about 1,402 KD/day for the remaining 5 working days (Sun–Thu) — steer the visits toward clinics that already order.'),
      '12,989.000 د.ك (ملفات مبيعات ERP) من 20,000.000 د.ك حتى الآن. تحتاج نحو 1,402 د.ك/يوم لبقية 5 يوم عمل (الأحد–الخميس) — وجّه الزيارات نحو العيادات التي تشتري بالفعل.');
    assert.equal(i18n.tr('Class A · 1,234.500 د.ك ordered'), 'فئة A · أوردرات بقيمة 1,234.500 د.ك');
    assert.equal(i18n.tr('0 doctors · Mariam'), '0 أطباء · Mariam');
  });
  test('data is never translated: names, numbers, unknown text return null', () => {
    assert.equal(i18n.tr('Hilal Dental Center'), null);
    assert.equal(i18n.tr('12.500 KD'), null);
    assert.equal(i18n.tr(''), null);
    assert.equal(i18n.tr(null), null);
    assert.equal(i18n.tr('Waterpik Cordless Plus'), null);
  });
  // v114: prescriptions given on a visit. The team's word for the printed
  // forms is بريسكريبشن; the owner counts them in PADS (دفاتر), with Arabic
  // number agreement (1 دفتر، 2 دفتران، 3–10 دفاتر، 11–99 دفتراً; beyond 99 by
  // the last two digits). The forms' own names are data and never translated.
  test('prescriptions given: the team\'s word, pads with number agreement, type names untouched', () => {
    assert.match(i18n.tr('Prescriptions given?'), /بريسكريبشن/);
    assert.equal(i18n.tr('Prescriptions given?'), 'سلّمت بريسكريبشن؟');
    assert.match(i18n.tr('the pads you left today'), /الدفاتر/);
    assert.deepEqual(['1 pad', '2 pads', '7 pads', '10 pads', '11 pads', '99 pads', '100 pads', '102 pads', '103 pads', '111 pads'].map(t => i18n.tr(t)),
      ['1 دفتر', '2 دفتران', '7 دفاتر', '10 دفاتر', '11 دفتراً', '99 دفتراً', '100 دفتر', '102 دفتر', '103 دفاتر', '111 دفتراً']);
    assert.equal(i18n.tr('Same days last week: 5'), 'نفس الأيام من الأسبوع الماضي: 5');
    assert.equal(i18n.tr('Same days last month: —'), 'نفس الأيام من الشهر الماضي: —'); // a window whose visits did not all load
    assert.equal(i18n.tr('💊 3 pads this month'), '💊 3 دفاتر هذا الشهر');
    assert.equal(i18n.tr('incl. 2 pads left at the clinic'), 'منها 2 دفتران للعيادة (بدون شخص محدد)');
    assert.equal(i18n.tr('incl. 1 pad to a doctor no longer listed'), 'منها 1 دفتر لطبيب لم يعد في القائمة');
    assert.equal(i18n.tr('12 pads logged'), 'سُجّل 12 دفتراً');
    assert.equal(i18n.tr('⚠️ Visits of 2026-09 did not load — figures that include them are incomplete.'), '⚠️ زيارات 2026-09 لم تُحمَّل — الأرقام اللي تشملها ناقصة.');
    assert.equal(i18n.tr('📴 Changes kept on this device — they upload automatically when back online'), '📴 التعديلات محفوظة على هذا الجهاز — تُرفع تلقائياً عند عودة الاتصال');
    // the printed forms' names (the two built-in ones included) are never dictionary words
    core.RX_DEFAULT_TYPES.forEach(t => assert.equal(i18n.tr(t.name), null, t.name));
  });
  // v114 review fixes: the types editor (an unread list, a late landing, a save
  // finishing after Cancel) and the edit sheet's person not marked as met.
  test('prescriptions given: the review fixes\' lines are in Arabic', () => {
    // "Last changed by" is translated alone — the name and the date sit in their
    // own isolated spans (one translated sentence split the date around a Latin name)
    assert.equal(i18n.tr('Last changed by'), 'آخر تعديل:');
    assert.equal(i18n.tr('Last changed by Dr. Ghaith · 1 أكتوبر'), null);
    assert.equal(i18n.tr('(not marked as met)'), '(غير محدد ضمن من قابلتهم)');
    assert.equal(i18n.tr('Try again'), 'إعادة المحاولة');
    assert.match(i18n.tr('Loading the prescription types…'), /جارٍ تحميل أنواع البريسكريبشن/);
    assert.match(i18n.tr('The prescription types could not be loaded — saving is paused until they load. Check the connection, then tap Try again.'), /^تعذّر تحميل أنواع البريسكريبشن — الحفظ متوقف/);
    assert.match(i18n.tr('Your earlier save reached the cloud after all — reopened with the saved list. Nothing else was saved.'), /وصل حفظك السابق إلى السحابة/);
    assert.match(i18n.tr('Your earlier save reached the cloud after all — nothing else was saved.'), /وصل حفظك السابق إلى السحابة/);
    assert.equal(i18n.tr('Changed on another device — nothing was saved.'), 'تغيّرت القائمة من جهاز آخر — ولم يُحفظ شيء.');
    assert.match(i18n.tr('Prescription types not saved — check the connection and make the change again.'), /لم تُحفظ أنواع البريسكريبشن/);
    assert.match(i18n.tr('The previous save is still on its way — tap Save again in a moment.'), /الحفظ السابق ما زال جارياً/);
  });
  // v128 (19 Nov, the owner's English screens on an Arabic computer): text the code wrote in Arabic in both languages is
  // English now, and the Arabic screen keeps, word for word, what it showed before — here the texts with figures or names
  // (the dictionary's PATTERNS), for the sheets and messages no browser sweep opens (tests/e2e/english-screens.e2e.js has the rest)
  test('v128: English in the code, the Arabic screen word for word as before', () => {
    [
      ["👑 The decision maker — not visited for 52 days; put him in this week's plan", "👑 صاحب القرار — لم يُزر منذ 52 يوماً؛ ضعيه في خطة الأسبوع"],
      ["📌 Next step on record: Bring the Zoom kit", "📌 الخطوة التالية المسجلة: Bring the Zoom kit"],
      ["⏰ Visit due — 9 days late on the \"monthly\" rhythm", "⏰ زيارة مستحقة — متأخرة 9 يوم عن إيقاع \"monthly\""],
      ["🎂 Birthday today! — get a greeting or a fitting gift ready", "🎂 عيد ميلاده اليوم! — جهّزي تهنئة أو هدية مناسبة"],
      ["🎂 Birthday in 1 day — get a greeting or a fitting gift ready", "🎂 عيد ميلاده بعد 1 يوم — جهّزي تهنئة أو هدية مناسبة"],
      ["🎂 Birthday in 12 days — get a greeting or a fitting gift ready", "🎂 عيد ميلاده بعد 12 يوم — جهّزي تهنئة أو هدية مناسبة"],
      ["📝 The last visit had no order — reason: \"Stock still available\" — deal with it on the next visit", "📝 آخر زيارة بلا أوردر — السبب: \"عنده ستوك\" — عالجه في الزيارة القادمة"],
      ["10 / 0 · last visit 7 أكتوبر", "10 / 0 · آخرها 7 أكتوبر"],
      ["3 invoice lines", "3 سطر"],
      ["🎁 Handovers (0)", "🎁 التسليمات (0)"],
      ["🗓️ Visit log (10)", "🗓️ سجل الزيارات (10)"],
      ["No order: Stock still available", "بلا أوردر: عنده ستوك"],
      ["+4 more in the detailed report", "+4 في التقرير المفصل"],
      ["2 of 52", "2 من 52"],
      ["⚠️ Lines not loaded on this device — 1,234.000 د.ك net · 120 lines", "⚠️ السطور لم تُحمَّل على هذا الجهاز — 1,234.000 د.ك net · 120 lines"],
      ["· 6,335.420 د.ك of 21,000.000 د.ك", "· 6,335.420 د.ك من 21,000.000 د.ك"],
      ["· ⁦-35.42⁩ د.ك of 21,000.000 د.ك", "· ⁦-35.42⁩ د.ك من 21,000.000 د.ك"],
      ["12 files · 20796 lines · data up to", "12 ملفات · 20796 سطر · آخر بيانات حتى"],
      ["1 file · 3 lines · last confirmed save ٨‏/١٠‏/٢٠٢٦، ١٠:٠٠ ص ·", "1 ملف · 3 سطر · آخر حفظ مؤكَّد ٨‏/١٠‏/٢٠٢٦، ١٠:٠٠ ص ·"],
      ["0 files · 0 lines ·", "0 ملفات · 0 سطر ·"],
      ["· last confirmed save ٨‏/١٠‏/٢٠٢٦، ١٠:٠٠ ص ·", "· آخر حفظ مؤكَّد ٨‏/١٠‏/٢٠٢٦، ١٠:٠٠ ص ·"],
      ["❌ The file's dates make no sense (1 يناير – 9 مارس) — check the date format of the export (day/month/year), then upload it again", "❌ تواريخ الملف غير منطقية (1 يناير – 9 مارس) — تأكد من صيغة التاريخ في التصدير (يوم/شهر/سنة) ثم أعد الرفع"],
      ["5 lines of the file have no date or invoice number and will not be read (120 will be read).\nContinue?", "5 سطرًا في الملف بلا تاريخ أو رقم فاتورة ولن تُقرأ (سيُقرأ 120).\nالمتابعة؟"],
      ["The file ends on 21 سبتمبر while what is saved runs to 7 أكتوبر.\nReplace the newer data with this older file?", "الملف ينتهي في 21 سبتمبر بينما المحفوظ يصل إلى 7 أكتوبر.\nاستبدال البيانات الأحدث بهذا الملف الأقدم؟"],
      ["↩️ Import cancelled — the file is older than what is saved (7 أكتوبر)", "↩️ أُلغي الاستيراد — الملف أقدم من المحفوظ (7 أكتوبر)"],
      ["✅ File saved to the cloud (1 أكتوبر – 7 أكتوبر · 1,234.000 د.ك)", "✅ حُفظ الملف في السحابة (1 أكتوبر – 7 أكتوبر · 1,234.000 د.ك)"],
      ["Delete the file 1 أكتوبر – 7 أكتوبر (1,234.000 د.ك)?\nIt can be restored from the backups for 7 days.", "حذف ملف 1 أكتوبر – 7 أكتوبر (1,234.000 د.ك)؟\nيمكن استرجاعه خلال 7 أيام من النسخ الاحتياطية."],
      ["(merged — 3 branches)", "(موحّد — 3 فروع)"],
      ["⚠️ 4 customers need a link by hand (in yellow below) — their sales count for no clinic until you link them.", "⚠️ 4 عميل يحتاج ربطاً يدوياً (بالأصفر أدناه) — لن تُحسب مبيعاتهم لأي عيادة حتى تربطهم."],
      ["17 clinics · 5 visits", "17 عيادة · 5 زيارة"],
      ["17 clinics · 5 visits · 2 photos without a preview · the data as it was before restoring the backup of 2026-10-06", "17 عيادة · 5 زيارة · 2 صورة بلا معاينة · البيانات كما كانت قبل استعادة نسخة 2026-10-06"],
      ["17 clinics · 5 visits · the data as it was before restoring the backup of 2026-10-06", "17 عيادة · 5 زيارة · البيانات كما كانت قبل استعادة نسخة 2026-10-06"],
      ["(17 clinics)", "17 عيادة"],
      ["⚠️ The clinic list now (12) is much smaller than the backup of 2026-10-07 (40 clinics) — the data is not lost.", "⚠️ قائمة العيادات الحالية (12) أصغر بكثير من النسخة الاحتياطية ليوم 2026-10-07 (40 عيادة) — البيانات ليست ضائعة."],
      ["⚠️ The visits of 2026-09, 2026-08 did not load from the cloud", "⚠️ زيارات 2026-09، 2026-08 لم تُحمَّل من السحابة"],
      ["⚠️ 2 periods still have no lines — check the connection or upload the file again", "⚠️ ما زالت 2 فترة بلا سطور — تحقق من الاتصال أو أعد رفع الملف"],
      ["🛑 The visits of 2026-09 are too large — not saved: remove some of their photos, then try again", "🛑 زيارات شهر 2026-09 كبيرة جدًا — لم تُحفظ: احذف بعض صورها ثم أعد المحاولة"],
      ["Last sent: ☀️ morning — الخميس، 8 أكتوبر في 08:00 ص (by hand)", "آخر إرسال: ☀️ الصباح — الخميس، 8 أكتوبر في 08:00 ص (يدوي)"],
      ["Last sent: 🌙 evening — الخميس، 8 أكتوبر في 06:30 م", "آخر إرسال: 🌙 المساء — الخميس، 8 أكتوبر في 06:30 م"],
      ["2 messages arrived ·", "2 رسائل وصلت ·"],
      ["1 message arrived", "1 رسالة وصلت"],
      ["1 failed", "1 فشلت"],
      ["⚠️ The lines of a sales file did not load", "⚠️ سطور ملف مبيعات لم تُحمَّل"],
      ["⚠️ The lines of 2 sales files did not load", "⚠️ سطور 2 ملفات مبيعات لم تُحمَّل"],
      ["1 أغسطس – 31 أغسطس · 1 سبتمبر – 21 سبتمبر — the files are saved in the cloud but their lines did not reach this device, so their figures do not show now. Nothing is written over them.", "1 أغسطس – 31 أغسطس · 1 سبتمبر – 21 سبتمبر — الملفات محفوظة في السحابة لكن سطورها لم تصل لهذا الجهاز، فأرقامها غير ظاهرة الآن. لا يُكتب فوقها شيء."],
      ["🗓️ أكتوبر 2026 — the monthly inputs are needed", "🗓️ أكتوبر 2026 — المدخلات الشهرية مطلوبة"],
      ["🚗 3 visits logged under it", "🚗 له 3 زيارة مسجلة"],
      ["🚗 3 visits logged under it · Mariam", "🚗 له 3 زيارة مسجلة · Mariam"],
      ["🗑️ In the recycle bin · Renova", "🗑️ في سلة المحذوفات · Renova"],
      ["🧾 An invoice customer (12 lines)", "🧾 عميل بالفواتير (12 سطر)"],
      ["🧾 An invoice customer (12 lines) · Mariam", "🧾 عميل بالفواتير (12 سطر) · Mariam"],
      ["✅ 3 clinics are back — but the recycle bin was not updated, so they may still show there. Do not restore them from the bin", "✅ رجعت 3 عيادة — لكن سلة المحذوفات لم تُحدَّث، فقد تظهر فيها بعد. لا تسترجعها من السلة"],
      ["✅ 3 clinics are back", "✅ رجعت 3 عيادة"],
      ["⚠️ 3 clinics are back on this device — they have not reached the cloud yet and upload when the connection is back", "⚠️ رجعت 3 عيادة على هذا الجهاز — لم تصل إلى السحابة بعد، وتُرفع عند عودة الاتصال"],
      ["Read 2 sheets: Sheet1 (5) · Sheet2 (3)", "قُرئت 2 ورقة: Sheet1 (5) · Sheet2 (3)"],
      ["Read 1 sheets: Contacts (9) — 2 duplicates merged", "قُرئت 1 ورقة: Contacts (9) — دُمج 2 تكراراً"],
      ["✅ 5 new contacts · 2 updated", "✅ 5 جهة اتصال جديدة · 2 تحديث"],
      ["✅ 5 new contacts · 2 updated · 1 new clinics · 3 without a clinic (not imported)", "✅ 5 جهة اتصال جديدة · 2 تحديث · 1 عيادة جديدة · 3 بلا عيادة (لم تُستورد)"],
      ["✅ 5 new contacts · 0 updated · 3 without a clinic (not imported)", "✅ 5 جهة اتصال جديدة · 0 تحديث · 3 بلا عيادة (لم تُستورد)"],
      ["(Arabic or English — any order). The app files each doctor under their clinic by itself,\n      creates the new clinics, updates the people already there instead of duplicating them, and converts specialties and dates by itself.", "(عربي أو إنجليزي — الترتيب لا يهم). النظام يوزّع كل طبيب على عيادته تلقائيًا، ينشئ العيادات الجديدة، يحدّث الموجودين بدل تكرارهم، ويحوّل التخصصات والتواريخ بنفسه."],
    ].forEach(([en, ar]) => assert.equal(i18n.tr(en), ar, en));
  });
});

describe('contact workbook import', () => {
  const SPEC = ['General Dentist','Orthodontist','Periodontist','Hygienist','Clinic Manager'];
  const clinics = [
    { id: 'a', name: 'Aline Dental Center Jahra', doctors: [] },
    { id: 'b', name: 'Hilal Dental Center', doctors: [] },
    { id: 'g1', name: 'Bayside Clinic', doctors: [] },
    { id: 'g2', name: 'Bayside Medical Service', doctors: [] },
    { id: 's1', name: 'QX Jabriya', doctors: [] },
    { id: 's2', name: 'QX Clinic 360', doctors: [] },
    { id: 'n1', name: 'Dr. Nael Al Hazeem Dental Center - Sharq', doctors: [] },
    { id: 'n2', name: 'Dr. Nael Al Hazeem Pharmacy ( Al Soor )', doctors: [] },
    { id: 'ih', name: 'International Hospital', doctors: [] },
    { id: 'rh', name: 'Royale Hayat Hospital', doctors: [] },
  ];
  test('a hygienist sheet with a title row, "Hygienist" and "Contact Number" columns parses', () => {
    const rows = [
      ['ULTRAMED Dental Hygienist Data List'],
      ['SR#', 'Clinic Name', 'Location', 'Hygienist', 'Contact Number'],
      ['1', 'Aline Dental Clinic', 'Jahra', 'Ms.Lina', ' +965 99887766', 'For Tepe Practice Box'],
      ['2', 'Hilal Dental Center', 'Salmiya', 'Mr.Jomar', ' +965 66554433'],
    ];
    const r = core.parseContactRows(rows, SPEC, { clinics });
    assert.equal(r.error, null);
    assert.equal(r.contacts.length, 2);
    assert.deepEqual([r.contacts[0].name, r.contacts[0].title, r.contacts[0].phone, r.contacts[0].area, r.contacts[0].notes],
      ['Ms. Lina', 'Hygienist', '+96599887766', 'Jahra', 'For Tepe Practice Box']);
    assert.equal(r.contacts[1].name, 'Mr. Jomar');
  });
  test('several people columns each pair with the phone column to their right', () => {
    const rows = [
      ['SR#', 'Clinic Name', 'Doctor', 'DOC. Phone Number', 'Hygienist', 'Contact Number'],
      ['1', 'Hilal Dental Center', 'Dr. Sara', '99001122', 'Ms. Kiran', '99003344'],
    ];
    const r = core.parseContactRows(rows, SPEC, { clinics });
    assert.equal(r.contacts.length, 2);
    assert.deepEqual([r.contacts[0].name, r.contacts[0].phone, r.contacts[0].title], ['Dr. Sara', '99001122', '']);
    assert.deepEqual([r.contacts[1].name, r.contacts[1].phone, r.contacts[1].title], ['Ms. Kiran', '99003344', 'Hygienist']);
  });
  test('a name cell that carries the role and the clinic is split', () => {
    assert.deepEqual(core.splitPersonHint('Lina Aline Hygenist', clinics), { name: 'Lina', hint: 'Aline', area: '', title: 'Hygienist' });
    assert.deepEqual(core.splitPersonHint('Dr Hala Example Hygenist Nael Hazem', clinics).name, 'Dr Hala Example');
    assert.equal(core.splitPersonHint('Dana El Sample Kuwait Hospital Hyg', clinics).hint, 'Kuwait Hospital');
    assert.equal(core.splitPersonHint('Dr Rana Al Demo Moh Hygenist', clinics).name, 'Dr Rana Al Demo');
    assert.equal(core.clinicDisplayName(core.splitPersonHint('Dr Rana Al Demo Moh Hygenist', clinics).hint), 'Ministry Of Health');
    const area = core.splitPersonHint('iane Hilal Hygenist Jahra', clinics);
    assert.deepEqual([area.name, area.hint, area.area], ['iane', 'Hilal', 'Jahra']);
    assert.deepEqual([core.splitPersonHint('Sen Clinic Hygenist', clinics).name, core.splitPersonHint('Sen Clinic Hygenist', clinics).hint], ['Sen', '']); // "Clinic" alone names nothing
    assert.equal(core.splitPersonHint('Hessa Dental Hygenist', clinics).hint, '');        // "Dental" says nothing
  });
  test('a report column full of sentences is never taken for names, and clinic lists are skipped', () => {
    const sheets = [
      { name: 'Visits', rows: [
        ['Date', 'Hygienist', 'Clinic Name', 'Location', 'Visit with the Hygienist'],
        ['46145', 'Ms. Kiran', 'Hilal Dental Center', 'Al-hamra', 'Pushing The Breath Co. mouthwash to the team. They liked it and asked for samples next week.'],
        ['46146', 'Ms. Rita and Ms. Jana', 'Meadow Dental Clinic', 'Sabah Salem', 'During our meet-and-greet we introduced the range. The doctor asked about prices.'],
      ]},
      { name: 'Clinic location', rows: [['Account', 'Rep', 'Location'], ['Hilal Dental Center', 'Mariam', 'Salmiya'], ['New Smile', 'Ranova', 'Salmiya']] },
    ];
    const wb = core.parseContactWorkbook(sheets, SPEC, { clinics });
    assert.deepEqual(wb.contacts.map(c => c.name), ['Ms. Kiran', 'Ms. Rita', 'Ms. Jana']);
    assert.equal(wb.perSheet[1].error, 'CLINIC_LIST');
    const reps = core.parseClinicRepSheet(sheets, ['Mariam', 'Renova']);
    assert.equal(reps.reps[core.normClinicName('New Smile')], 'Renova');   // "Ranova" → Renova
    assert.equal(reps.areas[core.normClinicName('New Smile')], 'Salmiya');
  });
  test('the same person across sheets becomes one contact; two people on one line stay two', () => {
    const list = [
      { name: 'Ms.Mary Joan', clinic: 'Hilal Dental Center', area: 'Salmiya', phone: '+96555443322', title: 'Hygienist', notes: '' },
      { name: 'Ms.Joan', clinic: 'Hilal', area: 'Jahra', phone: '+965 55443322', title: 'Hygienist', notes: '' },
      { name: 'Ms. Samira', clinic: 'Paragon Clinic', area: 'Salmiya', phone: '', title: 'Hygienist', notes: '' },
      { name: 'Ms. Samiriya', clinic: 'Paragon Clinic', area: 'Salmiya', phone: '+96599001122', title: 'Hygienist', notes: '' },
      { name: 'Ms.Jen', clinic: 'Summit Dental Center', area: '', phone: '+96566778899', title: 'Hygienist', notes: '' },
      { name: 'Ms.Bianca', clinic: 'Summit Dental Center', area: '', phone: '+96566778899', title: 'Hygienist', notes: '' },
    ];
    const out = core.dedupeContacts(list, (hint) => core.matchClinicHint(hint, '', clinics).clinicId);
    assert.deepEqual(out.map(c => c.name), ['Ms.Mary Joan', 'Ms. Samira', 'Ms.Jen', 'Ms.Bianca']);
    assert.equal(out[0].notes, 'Also Jahra');
    assert.equal(out[1].phone, '+96599001122');
  });
  test('clinic hints resolve branch-aware and never on shared generic words', () => {
    assert.equal(core.matchClinicHint('Bayside Clinic', '', clinics).clinicId, 'g1');
    assert.equal(core.matchClinicHint('QX', 'Jabriya', clinics).clinicId, 's1');
    assert.equal(core.matchClinicHint('QX', '360Mall', clinics).clinicId, 's2');
    assert.equal(core.matchClinicHint('NHC (Dr. Nael Alhazeem Center)', 'Hawally', clinics).clinicId, 'n1');
    assert.equal(core.matchClinicHint('Royal Hyatt', 'Jabriya', clinics).clinicId, 'rh');
    assert.equal(core.matchClinicHint('Kuwait Hospital', '', clinics).clinicId, null);
    assert.equal(core.matchClinicHint('Alien dental Clinic', 'Jahra', clinics).clinicId, 'a');
    assert.equal(core.matchClinicHint('Dental', '', clinics).clinicId, null);
  });
  test('"Ms. A, Ms.B and Ms.C" is three people', () => {
    assert.deepEqual(core.splitPeople('Ms. Dima, Ms.Ruby and Ms.Mimi'), ['Ms. Dima', 'Ms.Ruby', 'Ms.Mimi']);
    assert.deepEqual(core.splitPeople('Ms. Ana Mae'), ['Ms. Ana Mae']);
  });
});

describe('doctor records — decision map', () => {
  const today = '2026-09-02';
  test('completeness counts the five record fields', () => {
    assert.deepEqual(core.doctorRecordCompleteness({}), {pct: 0, missing: ['title','role','influence','stage','phone']});
    assert.equal(core.doctorRecordCompleteness({title:'Orthodontist', role:'owner', influence:'decider', stage:'warm', phone:'9'}).pct, 100);
    assert.equal(core.doctorRecordCompleteness({title:'Orthodontist', role:'owner'}).pct, 40);
  });
  test('a clinic with no records asks for the basics', () => {
    const m = core.clinicDecisionMap({id:'c', doctors:[]}, {today});
    assert.equal(m.total, 0);
    assert.match(m.gaps[0], /No doctors recorded/);
    assert.match(m.steps[0], /who signs the orders/);
  });
  test('gaps: no decision maker, unknown roles, missing phones', () => {
    const c = {id:'c', doctors:[{id:'a', name:'Dr. A', title:'Dentist'}, {id:'b', name:'Ms. B', role:'hygienist', influence:'influencer', stage:'warm', phone:'9'}]};
    const m = core.clinicDecisionMap(c, {today});
    assert.ok(m.gaps.some(g => /No decision maker identified/.test(g)));
    assert.ok(m.gaps.some(g => /1 doctor with unknown role or influence: Dr\. A/.test(g)));
    assert.ok(m.gaps.some(g => /1 without a phone number: Dr\. A/.test(g)));
  });
  test('steps follow the decision maker and the champion', () => {
    const c = {id:'c', doctors:[
      {id:'own', name:'Dr. Owner', role:'owner', influence:'decider', stage:'met', phone:'1'},
      {id:'hyg', name:'Ms. Champ', role:'hygienist', influence:'influencer', stage:'champion', phone:'2'},
      {id:'blk', name:'Dr. Wall', role:'dentist', influence:'user', stage:'blocked', phone:'3'},
    ]};
    const analytics = [{id:'own', lastVisit:'2026-06-01'}, {id:'hyg', lastVisit:'2026-08-30'}];
    const m = core.clinicDecisionMap(c, {today, analytics});
    assert.equal(m.deciders.length, 1); assert.equal(m.champions.length, 1); assert.equal(m.blocked.length, 1);
    assert.deepEqual(m.gaps, []);
    assert.ok(m.steps.some(s => /Decision maker Dr\. Owner not seen for 93 days/.test(s)));
    assert.ok(m.steps.some(s => /Ask Ms\. Champ \(champion\) to introduce you to Dr\. Owner/.test(s)));
    assert.ok(m.steps.some(s => /Do not push Dr\. Wall — work through Ms\. Champ/.test(s)));
    assert.ok(m.steps.some(s => /Second visit for Dr\. Owner within two weeks/.test(s)));
  });
  test('a never-met decision maker is the first thing to fix', () => {
    const c = {id:'c', doctors:[{id:'m', name:'Dr. Boss', role:'manager', influence:'decider', stage:'new', phone:'1'}]};
    const m = core.clinicDecisionMap(c, {today});
    assert.match(m.steps[0], /Meet the decision maker Dr\. Boss/);
  });
  test('coach flags clinics without a known decision maker and stale decision makers', () => {
    const clinics = [
      {id:'c1', name:'Alpha Dental', rep:'Mariam', cls:'A', doctors:[{id:'d1', name:'Dr. One', influence:'user'}]},
      {id:'c2', name:'Beta Dental', rep:'Mariam', cls:'B', doctors:[{id:'d2', name:'Dr. Two', influence:'decider', stage:'warm'}]},
      {id:'c3', name:'Gamma Dental', rep:'Mariam', cls:'C', doctors:[]},
    ];
    const visits = [{id:'v1', clinicId:'c2', rep:'Mariam', date:'2026-06-01', doctorIds:['d2']}];
    const out = core.coachInsights({today, repFilter:'all', visits, clinics, targets:{}, dayPlans:{}});
    const dm = out.find(i => i.key === 'decision-map');
    assert.ok(dm, 'decision-map insight present');
    assert.equal(dm.data.count, 1); // Alpha only — Gamma has no doctors at all, Beta has a decider
    assert.match(dm.title, /1 clinic with no known decision maker/);
    const st = out.find(i => i.key === 'deciders-stale');
    assert.ok(st && st.data.count === 1 && /Dr\. Two \(Beta Dental\)/.test(st.detail), 'stale decider flagged');
  });
});

describe('returns of earlier invoices', () => {
  test('the referenced invoice is read from the remarks column', () => {
    assert.equal(core.erpRefFromRemarks('Philip SINV6017'), 'SINV6017');
    assert.equal(core.erpRefFromRemarks('RETURN UNDER # 100329//100313'), null);
    assert.equal(core.erpRefFromRemarks('ref sinv 6017 damaged'), 'SINV6017');
  });
  test('parseErpCsv keeps the reference on return rows', () => {
    const csv = 'Date,Type,Invoice#,Account,Product,Quantity,Sales Gross,Sales Amount,Sales Return Amount,Discount. Sales Ret,Net Sales,Brand,Name,Remarks\n' +
      '2026-09-01,SalesInvoice,SINV6020,Sample City Mart,Brush,5,49.5,42.075,0,0,42.075,Philips,Mr. Other Salesman,LPO 1\n' +
      '2026-09-02,SalesReturn,SRT9410,Sample Medico Company,Diamond Clean,-2,0,0,138,27.6,-110.4,Philips,Ranova Sample Person,Philip SINV6017\n';
    const r = core.parseErpCsv(csv);
    assert.equal(r.error, null);
    assert.equal(r.rows[0].ref, null);
    assert.equal(r.rows[1].ref, 'SINV6017');
  });
  test("a return of last month's invoice moves to that month under the origin policy", () => {
    const rows = [
      {date:'2026-08-29', doc:'SINV6017', type:'invoice', net:150, salesman:'R'},
      {date:'2026-09-01', doc:'SINV6020', type:'invoice', net:42, salesman:'S'},
      {date:'2026-09-02', doc:'SRT9410', type:'return', ref:'SINV6017', net:-110.4, sret:138, salesman:'R'},
      {date:'2026-09-03', doc:'SRT9417', type:'return', ref:null, net:-2100, sret:2100, salesman:'S'},
    ];
    const ctx = core.returnContext(rows);
    assert.deepEqual(core.returnOrigin(rows[2], ctx), {prior:true, date:'2026-08-29', known:true});
    assert.equal(core.returnOrigin(rows[3], ctx), null);
    const view = core.applyReturnPolicy(rows, 'origin', ctx);
    assert.equal(view[2].date, '2026-08-29'); assert.equal(view[2].origDate, '2026-09-02'); assert.equal(view[2].priorReturn, true);
    assert.equal(view[3].date, '2026-09-03');
    assert.equal(core.applyReturnPolicy(rows, 'erp', ctx)[2].date, '2026-09-02');
  });
  test('an invoice number below the month\'s first invoice counts as the month before, even when that invoice is not stored', () => {
    const rows = [
      {date:'2026-09-01', doc:'SINV6020', type:'invoice', net:42, salesman:'S'},
      {date:'2026-09-02', doc:'SRT9410', type:'return', ref:'SINV6017', net:-110.4, sret:138, salesman:'R'},
      {date:'2026-09-04', doc:'SRT9419', type:'return', ref:'SINV6100', net:-10, sret:10, salesman:'R'},
    ];
    const ctx = core.returnContext(rows);
    assert.deepEqual(core.returnOrigin(rows[1], ctx), {prior:true, date:'2026-08-31', known:false});
    assert.equal(core.returnOrigin(rows[2], ctx), null); // a September invoice number → stays in September
    const t = core.erpTotals(core.applyReturnPolicy(rows, 'origin', ctx).filter(r => r.date >= '2026-09-01'));
    assert.equal(Math.round(t.bySalesman.R.net * 100) / 100, -10);
  });
});


describe('product movement — brand → products ranked by real sales', () => {
  const R = (date, doc, product, qty, net, extra) => Object.assign({ date, doc, type: doc.startsWith('SRT') ? 'return' : 'invoice', product, qty, net, brand: 'Breath', customer: 'Sample Mart' }, extra || {});
  const rows = [
    // Alpha: 5 invoices in Jan..Mar under an old and a new code → merged, fast by frequency? 5 inv / 3 mo = 1.67 → mid
    R('2026-01-05', 'SINV1', 'Alpha Mouthwash', 10, 50), R('2026-01-20', 'SINV2', 'Alpha Mouthwash', 10, 50),
    R('2026-02-05', 'SINV3', 'Alpha Mouthwash IME', 20, 100), R('2026-03-01', 'SINV4', 'Alpha Mouthwash IME', 20, 100), R('2026-03-30', 'SINV5', 'Alpha Mouthwash IME', 20, 100),
    R('2026-02-06', 'SRT1', 'Alpha Mouthwash', -3, -15, { ref: 'SINV1' }),          // return against an invoice
    R('2026-03-06', 'SRT2', 'Alpha Mouthwash', -2, -10, { ref: null }),              // stock return, no invoice
    R('2026-03-07', 'SRT3', 'Alpha Mouthwash IME', -4, 0),                            // free goods coming back → not a return
    R('2026-03-08', 'SINV6', 'Alpha Mouthwash IME', 6, 0),                            // free goods to a customer
    // Beta: sold every few days → fast
    ...Array.from({ length: 14 }, (_, i) => R('2026-0' + (1 + Math.floor(i / 5)) + '-' + String(1 + (i % 5) * 5).padStart(2, '0'), 'SINV' + (100 + i), 'Beta Floss', 2, 6)),
    // Gamma: one invoice in three months → slow
    R('2026-01-10', 'SINV200', 'Gamma Kit', 1, 300),
    // Delta: free only → no sale
    R('2026-02-10', 'SINV201', 'Delta Sample', 3, 0),
    // Marketing / non-product lines are ignored
    R('2026-02-11', 'SINV202', 'Vanity bag', 50, 0, { brand: 'Tepe - Marketing Materials / Items' }),
    R('2026-02-12', 'SINV203', 'Alpha Mouthwash IME', 40, 0, { customer: 'Marketing and Advertisement' }),
    R('2026-02-13', 'SINV204', 'Delivery/Pick Up Charge', 1, 2, { brand: 'Delivery Charge' }),
  ];
  const m = core.productMovement(rows);
  const brand = m.brands[0];
  const by = n => brand.products.find(p => p.name === n);

  test('period, counts and non-product exclusion', () => {
    assert.equal(m.from, '2026-01-01'); assert.equal(m.to, '2026-03-30');
    assert.equal(m.brands.length, 1); assert.equal(m.products, 4); assert.equal(m.sold, 3);
    assert.deepEqual(m.counts, { fast: 1, mid: 1, slow: 1, none: 1 });
    assert.equal(brand.brand, 'Breath');
  });
  test('old and new codes of one product merge under the best-selling name', () => {
    const a = by('Alpha Mouthwash IME');
    assert.ok(a, 'merged product exists');
    assert.deepEqual(a.otherNames, ['Alpha Mouthwash']);
    assert.equal(a.paid, 80);
    assert.ok(a.flags.some(f => f.k === 'merged'));
    assert.equal(brand.products.filter(p => /alpha/i.test(p.name)).length, 1);
  });
  test('paid, FOC and the two kinds of returns are kept apart', () => {
    const a = by('Alpha Mouthwash IME');
    assert.equal(a.retInv, 3); assert.equal(a.retNoInv, 2); assert.equal(a.ret, 5);
    assert.equal(a.netUnits, 75);
    assert.equal(a.focNet, 2);         // 6 free out, 4 free back
    assert.equal(a.kd, 375);           // 400 paid − 15 − 10
    assert.equal(a.price, 5);
    assert.equal(a.invoices, 5); assert.equal(a.customers, 1);
  });
  test('classes follow invoice frequency: fast, mid, slow, none', () => {
    assert.equal(by('Beta Floss').cls, 'fast');          // 14 invoices in under 3 months
    assert.equal(by('Alpha Mouthwash IME').cls, 'mid');  // 5 invoices / ~2.8 months
    assert.equal(by('Gamma Kit').cls, 'slow');           // 1 invoice
    assert.equal(by('Delta Sample').cls, 'none');
    assert.ok(by('Delta Sample').flags.some(f => f.k === 'focOnly'));
  });
  test('ranking is by paid units with unsold products last; A/B/C is cumulative within the brand', () => {
    assert.deepEqual(brand.products.map(p => p.name), ['Alpha Mouthwash IME', 'Beta Floss', 'Gamma Kit', 'Delta Sample']);
    assert.deepEqual(brand.products.map(p => p.rank), [1, 2, 3, 4]);
    assert.equal(by('Alpha Mouthwash IME').abc, 'A');
    assert.equal(by('Gamma Kit').abc, 'C');
    assert.equal(by('Delta Sample').abc, null);
    assert.ok(Math.abs(brand.products.reduce((s, p) => s + p.share, 0) - 1) < 1e-9);
  });
  test('a brand with one product puts it in A', () => {
    const one = core.productMovement([R('2026-01-05', 'SINV1', 'Solo', 3, 9, { brand: 'Solo Brand' })]);
    assert.equal(one.brands[0].products[0].abc, 'A');
  });
  test('velocity uses the data span when the data is shorter than the floor', () => {
    const short = core.productMovement([R('2026-08-01', 'SINV1', 'X', 10, 10), R('2026-08-20', 'SINV2', 'X', 10, 10), R('2026-09-06', 'SINV3', 'X', 10, 10)]);
    const x = short.brands[0].products[0];
    assert.ok(x.window > 1.1 && x.window < 1.3, 'window ≈ 1.2 months, not 3');
    assert.equal(x.cls, 'mid'); // 3 invoices / 1.18 months ≈ 2.5 per month
  });
  test('heavy stock returns flag the product but do not hide its movement', () => {
    const rows2 = [
      ...Array.from({ length: 30 }, (_, i) => R('2026-0' + (1 + Math.floor(i / 10)) + '-' + String(1 + (i % 10) * 2).padStart(2, '0'), 'SINV' + i, 'Powder', 5, 20)),
      R('2026-03-25', 'SRT9', 'Powder', -160, -600, { ref: null }),
      R('2026-06-30', 'SINV999', 'Anchor', 1, 1, { brand: 'Other' }), // stretches the data to > 92 days
    ];
    const noRefs = core.productMovement(rows2);
    const p0 = noRefs.brands.find(b => b.brand === 'Breath').products[0];
    assert.equal(p0.cls, 'fast');
    assert.equal(noRefs.hasRefs, false);
    assert.ok(p0.flags.some(f => f.k === 'returns' && f.noInv === false && f.pct === 107), 'no "without invoice" claim when the data carries no references');
    assert.ok(p0.flags.some(f => f.k === 'exceed'));
    assert.ok(p0.flags.some(f => f.k === 'stale'));
    const withRefs = core.productMovement(rows2.concat([R('2026-04-02', 'SRT10', 'Anchor', -1, -1, { brand: 'Other', ref: 'SINV999' })]));
    assert.equal(withRefs.hasRefs, true);
    const p1 = withRefs.brands.find(b => b.brand === 'Breath').products[0];
    assert.ok(p1.flags.some(f => f.k === 'returns' && f.noInv === true), 'with references in the data, an unreferenced return is a stock return');
  });
  test('a product sold once is slow even when the data covers a few weeks', () => {
    const m = core.productMovement([R('2026-08-01', 'SINV1', 'Once', 4, 40), R('2026-08-03', 'SINV2', 'Twice', 1, 5), R('2026-08-20', 'SINV3', 'Twice', 1, 5)]);
    assert.equal(m.provisional, true);
    assert.equal(m.brands[0].products.find(p => p.name === 'Once').cls, 'slow');
    assert.equal(m.brands[0].products.find(p => p.name === 'Twice').cls, 'mid');
  });
  test('supervisor-marked exchanges are not returns', () => {
    const rows = [R('2026-01-05', 'SINV1', 'X', 5, 50), R('2026-01-20', 'SINV2', 'X', 5, 50), R('2026-02-01', 'SRT1', 'X', -5, -50, { ref: 'SINV1' })];
    const plain = core.productMovement(rows).brands[0].products[0];
    const swapped = core.productMovement(rows, { isExchange: r => r.doc === 'SRT1' }).brands[0].products[0];
    assert.equal(plain.ret, 5);
    assert.equal(swapped.ret, 0); assert.equal(swapped.exchanged, 5);
    assert.ok(swapped.flags.some(f => f.k === 'exchanged'));
    assert.equal(swapped.kd, 50); // the swap line still nets against revenue like everywhere else in the app
  });
  test('a return of free goods (sret fully discounted) is not a return', () => {
    const rows = [R('2026-01-05', 'SINV1', 'X', 5, 50), R('2026-01-06', 'SINV2', 'X', 2, 0), R('2026-01-20', 'SRT1', 'X', -2, 0, { sret: 4.4, dsret: 4.4 }), R('2026-01-21', 'SRT2', 'X', -1, 0, { sret: 10, dsret: 1 })];
    const p = core.productMovement(rows).brands[0].products[0];
    assert.equal(p.focBack, 2); assert.equal(p.focNet, 0);
    assert.equal(p.ret, 1);          // the second line is a real return valued only in the return column
    assert.equal(p.kd, 41);          // 50 − 9
  });
  test('a paid line without a quantity still counts as a sale', () => {
    const p = core.productMovement([R('2026-01-05', 'SINV1', 'X', undefined, 50), R('2026-01-15', 'SINV2', 'X', 0, 70)]).brands[0].products[0];
    assert.equal(p.hasPaid, true); assert.equal(p.cls, 'mid'); assert.equal(p.invoices, 2); assert.equal(p.kd, 120);
  });
  test('rows with unusable dates are dropped instead of breaking the screen', () => {
    const m = core.productMovement([R('05-01-2026', 'SINV1', 'Bad', 1, 5), R('2026-01-05', 'SINV2', 'Good', 1, 5)]);
    assert.equal(m.rows, 1); assert.equal(m.brands[0].products[0].name, 'Good');
  });
  test('a launch is measured over at least two months and flagged new', () => {
    const rows = [R('2026-01-05', 'SINV0', 'Old', 1, 5), R('2026-08-30', 'SINV00', 'Old', 1, 5)];
    for(let i = 0; i < 8; i++) rows.push(R('2026-07-' + String(12 + i * 6).padStart(2, '0').slice(-2) < '2026-07-32' ? '2026-07-' + String(12 + i * 6 > 31 ? 31 : 12 + i * 6).padStart(2, '0') : '2026-08-01', 'SINVL' + i, 'Launch', 3, 30));
    const p = core.productMovement(rows).brands[0].products.find(x => x.name === 'Launch');
    assert.ok(p.window >= 2 - 1e-9 && p.window < 2.01, 'floor of two months applies to a 7-week launch: ' + p.window);
    assert.equal(p.cls, 'fast'); // 8 invoices / 2 months
    assert.ok(p.flags.some(f => f.k === 'new'));
  });
  test('spelling-only variants are not reported as other codes; unicode names keep their identity', () => {
    const m = core.productMovement([R('2026-01-05', 'SINV1', 'Alpha Mouthwash', 1, 5), R('2026-01-06', 'SINV2', 'alpha  mouthwash', 1, 5), R('2026-01-07', 'SINV3', 'غسول ألفا', 1, 5), R('2026-01-08', 'SINV4', 'خيط بيتا', 1, 5)]);
    const names = m.brands[0].products.map(p => p.name).sort();
    assert.deepEqual(names, ['Alpha Mouthwash', 'خيط بيتا', 'غسول ألفا']);
    assert.deepEqual(m.brands[0].products.find(p => p.name === 'Alpha Mouthwash').otherNames, []);
  });
  test('empty input is safe', () => {
    const e = core.productMovement([]);
    assert.deepEqual(e.brands, []); assert.equal(e.products, 0);
  });
});
// ---------- ERP sales storage split (index + row chunks) ----------

describe('ERP storage split', () => {
  const row = i => ['2026-09-0' + (1 + (i % 9)), 'SINV' + i, 0, 'P' + i, 1, 2, 2, 0, 'Mariam Sample', 'TEPE', 'Clinic ' + i, 'Clinics', 0];
  const mk = (id, n, rev) => ({ id, from: '2026-09-01', to: '2026-09-21', net: n * 2, rowCount: n, repMap: {}, rev, rows: Array.from({ length: n }, (_, i) => row(i)) });

  test('splits rows out of the index into chunk docs and assembles them back identically', () => {
    const sales = { periods: [mk('a', 5, 7), mk('b', 0, 0)], repMapGlobal: { 'Mariam Sample': 'Mariam' }, seeds: { x: true } };
    const { index, docs } = core.erpSplitForStorage(sales, 2);
    assert.equal(index.periods.length, 2);
    assert.ok(!('rows' in index.periods[0]), 'index carries no rows');
    assert.deepEqual(index.periods[0].rowsRef, { key: 'erpRows:a:7', chunks: 3, count: 5 });
    assert.deepEqual(index.periods[1].rowsRef, { key: 'erpRows:b:0', chunks: 1, count: 0 });
    assert.deepEqual(Object.keys(docs).sort(), ['erpRows:a:7:0', 'erpRows:a:7:1', 'erpRows:a:7:2', 'erpRows:b:0:0']);
    assert.equal(docs['erpRows:a:7:2'].length, 1);
    assert.deepEqual(core.erpChunkKeys(index).sort(), Object.keys(docs).sort());
    const back = core.erpAssemble(index, docs);
    assert.deepEqual(back.missing, []);
    assert.deepEqual(back.sales.periods[0].rows, sales.periods[0].rows);
    assert.deepEqual(back.sales.periods[1].rows, []);
    assert.deepEqual(back.sales.repMapGlobal, sales.repMapGlobal);
    assert.deepEqual(back.sales.seeds, sales.seeds);
    // the index is small: a ~250 KB month collapses to a header line
    assert.ok(JSON.stringify(index).length < 400);
  });
  test('the revision is part of the chunk key, so changed rows never reuse a stale doc', () => {
    assert.equal(core.erpRowsKey({ id: 'p1' }), 'erpRows:p1:0');
    assert.equal(core.erpRowsKey({ id: 'p1', rev: 1758400000000 }), 'erpRows:p1:1758400000000');
  });
  test('a period whose chunks are unreadable is flagged, not silently emptied', () => {
    const { index, docs } = core.erpSplitForStorage({ periods: [mk('a', 3, 1), mk('b', 3, 1)] }, 2);
    delete docs['erpRows:b:1:1'];
    const back = core.erpAssemble(index, docs);
    assert.deepEqual(back.missing, ['b']);
    assert.equal(back.sales.periods[0].rows.length, 3);
    assert.equal(back.sales.periods[0].rowsMissing, undefined);
    assert.equal(back.sales.periods[1].rowsMissing, true);
    assert.deepEqual(back.sales.periods[1].rows, []);
    // a truncated chunk set (count mismatch) is missing too
    const d2 = core.erpSplitForStorage({ periods: [mk('c', 3, 1)] }, 2).docs;
    d2['erpRows:c:1:1'] = [];
    assert.deepEqual(core.erpAssemble(core.erpSplitForStorage({ periods: [mk('c', 3, 1)] }, 2).index, d2).missing, ['c']);
  });
  test('legacy inline rows pass through untouched and need no chunk reads', () => {
    const legacy = { periods: [mk('old', 4)] };
    assert.deepEqual(core.erpChunkKeys(legacy), []);
    const back = core.erpAssemble(legacy, {});
    assert.deepEqual(back.missing, []);
    assert.equal(back.sales.periods[0].rows.length, 4);
    // and splits normally on the next save
    assert.equal(core.erpSplitForStorage(legacy).index.periods[0].rowsRef.key, 'erpRows:old:0');
  });
  test('merge-on-save keeps a period only the cloud has, honours tombstones from both sides, local wins on shared ids', () => {
    const now = 1758400000000;
    const local = { periods: [{ id: 'aug', rev: 1 }, { id: 'sep21', rev: 5 }], removed: { sep14: now - 1000 }, repMapGlobal: { A: 'Mariam' }, seeds: { s1: true } };
    const cloud = { periods: [{ id: 'aug', rev: 0 }, { id: 'sep14', rev: 2 }, { id: 'other', rev: 3 }], removed: { gone: now - 5000 }, repMapGlobal: { A: 'Renova', B: 'Renova' }, seeds: { s2: true } };
    const r = core.erpMergeIndex(local, cloud, now);
    assert.equal(r.added, 1);
    assert.deepEqual(r.merged.periods.map(p => p.id + ':' + p.rev), ['aug:1', 'sep21:5', 'other:3']);
    assert.deepEqual(r.merged.removed, { sep14: now - 1000, gone: now - 5000 });
    assert.deepEqual(r.merged.repMapGlobal, { A: 'Mariam', B: 'Renova' });
    assert.deepEqual(r.merged.seeds, { s1: true, s2: true });
    // a cloud tombstone deletes our stale local copy of that period
    const r2 = core.erpMergeIndex({ periods: [{ id: 'sep14' }] }, { periods: [], removed: { sep14: now } }, now);
    assert.deepEqual(r2.merged.periods, []);
    // tombstones older than 60 days are pruned
    const r3 = core.erpMergeIndex({ periods: [], removed: { ancient: now - 61 * 86400000 } }, null, now);
    assert.deepEqual(r3.merged.removed, {});
  });
});

// ---------- v80 hardening: byte-bounded chunks, rowsMissing pass-through, rev-wins merge, Type-column returns, r-less xlsx cells ----------

describe('ERP storage hardening', () => {
  const row = i => ['2026-09-0' + (1 + (i % 9)), 'SINV' + i, 0, 'P' + i, 1, 2, 2, 0, 'Mariam Sample', 'TEPE', 'Clinic ' + i, 'Clinics', 0];
  test('chunks are bounded by JSON size as well as row count', () => {
    const fat = Array.from({ length: 50 }, (_, i) => row(i).concat(['x'.repeat(5000)]));
    const parts = core.erpChunkRows(fat, 1200, 20000);
    assert.ok(parts.length > 10, 'fat rows split into many chunks: ' + parts.length);
    parts.forEach(p => assert.ok(JSON.stringify(p).length <= 20000 + 5200, 'chunk stays under the byte cap'));
    assert.equal(parts.flat().length, 50);
    assert.deepEqual(core.erpChunkRows([], 10, 100), [[]]);
    const { index, docs } = core.erpSplitForStorage({ periods: [{ id: 'f', rev: 1, rows: fat }] }, 1200, 20000);
    assert.equal(index.periods[0].rowsRef.chunks, parts.length);
    assert.deepEqual(core.erpAssemble(index, docs).sales.periods[0].rows, fat);
  });
  test('a period whose rows are missing keeps its stored reference and emits no documents', () => {
    const p = { id: 'm', rev: 3, rowCount: 40, rows: [], rowsMissing: true, rowsRef: { key: 'erpRows:m:3', chunks: 2, count: 40 } };
    const { index, docs } = core.erpSplitForStorage({ periods: [p, { id: 'ok', rev: 1, rows: [row(1)] }] });
    assert.deepEqual(index.periods[0].rowsRef, { key: 'erpRows:m:3', chunks: 2, count: 40 });
    assert.equal('rowsMissing' in index.periods[0], false);
    assert.deepEqual(Object.keys(docs), ['erpRows:ok:1:0']);
    assert.deepEqual(core.erpChunkKeys(index).sort(), ['erpRows:m:3:0', 'erpRows:m:3:1', 'erpRows:ok:1:0']);
  });
  test('merge: the higher revision wins a shared id and arrives as a header to be fetched', () => {
    const now = 1758400000000;
    const local = { periods: [{ id: 'a', rev: 1, rows: [row(1)] }, { id: 'b', rev: 9, rows: [row(2)] }] };
    const cloud = { periods: [{ id: 'a', rev: 5, rowsRef: { key: 'erpRows:a:5', chunks: 1, count: 3 } }, { id: 'b', rev: 2, rowsRef: { key: 'erpRows:b:2', chunks: 1, count: 1 } }] };
    const r = core.erpMergeIndex(local, cloud, now);
    assert.equal(r.added, 1);
    assert.equal(r.merged.periods[0].rev, 5);
    assert.equal(Array.isArray(r.merged.periods[0].rows), false, 'cloud winner is a bare header');
    assert.equal(r.merged.periods[1].rev, 9, 'local newer copy kept');
  });
  test('a SalesReturn typed row counts as a return even without the SRT document prefix', () => {
    const csv = 'Date,Type,Invoice#,Account,Product,Quantity,Sales Gross,Sales Return Amount,Net Sales,Brand,Name\n' +
      '2026-09-05,SalesInvoice,INV100,Clinic A,P1,2,10,0,10,TEPE,Mariam Sample\n' +
      '2026-09-06,SalesReturn,CN200,Clinic A,P1,-1,0,5,-5,TEPE,Mariam Sample\n';
    const p = core.parseErpCsv(csv);
    assert.equal(p.error, null);
    assert.deepEqual(p.rows.map(r => r.type), ['invoice', 'return']);
    const t = core.erpTotals(p.rows);
    assert.equal(t.invoiceCount, 1); assert.equal(t.returnCount, 1);
  });
  test('readXlsx: cells without r= addresses are read sequentially, self-closing rows do not swallow neighbours', async () => {
    // minimal stored (uncompressed) zip built by hand — the reader validates no CRC
    const entries = [
      ['xl/workbook.xml', '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'],
      ['xl/sharedStrings.xml', '<sst><si><t>Date</t></si><si><r><t>Net </t></r><r><t>Sales</t></r></si><si><t>hello</t></si></sst>'],
      ['xl/worksheets/sheet1.xml', '<worksheet><sheetData>' +
        '<row r="1"><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row>' +   // no r= on cells → A1, B1
        '<row r="2" spans="1:2"/>' +                                       // self-closing row
        '<row r="3"><c r="B3"><v>42</v></c><c t="inlineStr"><is><t>x</t></is></c></row>' + // B3 then sequential C3
        '<row><c t="s"><v>2</v></c></row>' +                               // no r= on row → row 4
        '</sheetData></worksheet>'],
    ];
    const parts = [], cd = []; let off = 0;
    const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
    const u16 = n => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
    entries.forEach(([name, xml]) => {
      const data = Buffer.from(xml, 'utf8'), nm = Buffer.from(name);
      const local = Buffer.concat([u32(0x04034b50), u16(20), u16(0), u16(0), u16(0), u16(0), u32(0), u32(data.length), u32(data.length), u16(nm.length), u16(0), nm, data]);
      cd.push(Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(0), u16(0), u32(0), u32(data.length), u32(data.length), u16(nm.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off), nm]));
      parts.push(local); off += local.length;
    });
    const cdBuf = Buffer.concat(cd);
    const eocd = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(cdBuf.length), u32(off), u16(0)]);
    const zip = Buffer.concat(parts.concat([cdBuf, eocd]));
    const sheets = await core.readXlsx(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength));
    assert.equal(sheets.length, 1);
    assert.deepEqual(sheets[0].rows[0], ['Date', 'Net Sales']);
    assert.deepEqual(sheets[0].rows[1], []);
    assert.deepEqual(sheets[0].rows[2], ['', '42', 'x']);
    assert.deepEqual(sheets[0].rows[3], ['hello']);
  });
});

describe('ERP storage: a missing period (rows:[] + rowsMissing) is never mistaken for legacy inline rows', () => {
  test('erpChunkKeys lists its chunks and erpAssemble fills it once the docs are readable', () => {
    const missing = { id: 'm', rev: 2, rows: [], rowsMissing: true, rowsRef: { key: 'erpRows:m:2', chunks: 1, count: 1 } };
    assert.deepEqual(core.erpChunkKeys({ periods: [missing] }), ['erpRows:m:2:0']);
    const back = core.erpAssemble({ periods: [missing] }, { 'erpRows:m:2:0': [['2026-09-01', 'SINV1', 0, 'P', 1, 1, 1, 0, 'Mariam Sample', 'TEPE', 'C', 'Clinics', 0]] });
    assert.deepEqual(back.missing, []);
    assert.equal(back.sales.periods[0].rows.length, 1);
    assert.equal(back.sales.periods[0].rowsMissing, undefined);
    // still unreadable → still missing, still not silently emptied
    const again = core.erpAssemble({ periods: [missing] }, {});
    assert.deepEqual(again.missing, ['m']);
    // a genuine legacy period (rows inline, no rowsRef) is untouched
    assert.deepEqual(core.erpChunkKeys({ periods: [{ id: 'l', rows: [[1]] }] }), []);
  });
});

describe('ERP no-overlap invariant (erpEnforceNoOverlap)', () => {
  const R = (date, sm, net) => [date, 'D' + date + sm, 0, 'P', 1, net, net, 0, sm, 'TEPE', 'Clinic', 'Clinics', 0];
  const P = (id, importedAt, rows, extra) => Object.assign({ id, importedAt, rev: 1, from: rows.reduce((a, r) => !a || r[0] < a ? r[0] : a, null), to: rows.reduce((a, r) => !a || r[0] > a ? r[0] : a, null), rows, rowCount: rows.length, repMap: {} }, extra || {});
  const now = 1758400000000;
  test('two devices imported the same week: the later import wins, the earlier one is tombstoned', () => {
    const a = P('a', '2026-09-21T10:00:00Z', [R('2026-09-02', 'Mariam Sample', 100), R('2026-09-21', 'Mariam Sample', 50)]);
    const b = P('b', '2026-09-21T09:00:00Z', [R('2026-09-05', 'Mariam Sample', 999)]);
    const r = core.erpEnforceNoOverlap({ periods: [b, a], removed: {} }, now);
    assert.equal(r.changed, 1);
    assert.deepEqual(r.sales.periods.map(p => p.id), ['a']);
    assert.deepEqual(r.sales.removed, { b: now });
  });
  test('partial overlap strips only the winner\'s salesmen inside the winner\'s span; stays idempotent', () => {
    const old = P('old', '2026-10-01T00:00:00Z', [R('2026-09-01', 'S', 10), R('2026-09-15', 'S', 20), R('2026-09-30', 'S', 30), R('2026-09-15', 'T', 5)]);
    const nu = P('nu', '2026-10-02T00:00:00Z', [R('2026-09-10', 'S', 1), R('2026-09-20', 'S', 2)]);
    const r = core.erpEnforceNoOverlap({ periods: [old, nu] }, now);
    assert.equal(r.changed, 1);
    const o = r.sales.periods.find(p => p.id === 'old');
    assert.deepEqual(o.rows.map(x => x[0] + x[8]), ['2026-09-01S', '2026-09-30S', '2026-09-15T'], 'S on the 15th (inside 10–20) removed, T untouched');
    assert.equal(o.net, 45); assert.equal(o.rowCount, 3); assert.equal(o.rev, now);
    assert.equal(o.importedAt, '2026-10-01T00:00:00Z', 'precedence stamp never changes');
    const again = core.erpEnforceNoOverlap(r.sales, now + 1);
    assert.equal(again.changed, 0, 'second pass changes nothing');
    assert.equal(again.sales.periods.find(p => p.id === 'nu').rows.length, 2, 'the winner keeps its rows on the re-run');
  });
  test('different salesmen never interfere', () => {
    const a = P('a', '2026-09-21T10:00:00Z', [R('2026-09-02', 'Mariam Sample', 100)]);
    const b = P('b', '2026-09-21T09:00:00Z', [R('2026-09-05', 'Ranova Sample Person', 999)]);
    const r = core.erpEnforceNoOverlap({ periods: [a, b] }, now);
    assert.equal(r.changed, 0); assert.equal(r.sales.periods.length, 2);
  });
  test('a newer period whose rows are not on this device still claims its salesmen (from who-is-who) and is never stripped itself', () => {
    const readable = P('r', '2026-09-20T00:00:00Z', [R('2026-09-05', 'Mariam Sample', 100), R('2026-09-06', 'Ranova Sample Person', 7)]);
    const missing = P('m', '2026-09-21T00:00:00Z', [], { rows: [], rowsMissing: true, rowsRef: { key: 'erpRows:m:1', chunks: 1, count: 9 }, from: '2026-09-01', to: '2026-09-21', repMap: { 'Mariam Sample': 'Mariam' } });
    const r = core.erpEnforceNoOverlap({ periods: [readable, missing] }, now);
    assert.equal(r.changed, 1);
    assert.deepEqual(r.sales.periods.find(p => p.id === 'r').rows.map(x => x[8]), ['Ranova Sample Person']);
    const m = r.sales.periods.find(p => p.id === 'm');
    assert.equal(m.rowsMissing, true); assert.equal(m.rowsRef.key, 'erpRows:m:1');
  });
  test('erpMergeIndex merges orphan sightings, earliest sighting wins', () => {
    const r = core.erpMergeIndex({ periods: [], orphans: { k1: 5000, k2: 9000 } }, { periods: [], orphans: { k2: 7000, k3: 1000 } }, now);
    assert.deepEqual(r.merged.orphans, { k1: 5000, k2: 7000, k3: 1000 });
  });
});

describe('v84: date order, grouped exports, who-is-who stamps, salesman keys', () => {
  test('erpDate validates fields, floors time-of-day serials, and honours a per-file month-first order', () => {
    assert.equal(core.erpDate('21/09/2026'), '2026-09-21');
    assert.equal(core.erpDate('9/21/2026'), null, 'month 21 is impossible day-first → rejected, not garbage');
    assert.equal(core.erpDate('9/21/2026', { mdy: true }), '2026-09-21');
    assert.equal(core.erpDate('2026-9-5'), '2026-09-05');
    assert.equal(core.erpDate('46286.75'), '2026-09-21', 'an afternoon time never rolls into the next day');
    assert.deepEqual(core.erpDateOrder(['21/09/2026', '9/21/2026']), { mdy: false }, 'a first field >12 anywhere proves day-first, even against a conflicting line');
    assert.deepEqual(core.erpDateOrder(['9/21/2026', '9/1/2026']), { mdy: true });
    assert.deepEqual(core.erpDateOrder(['1/2/2026']), { mdy: false }, 'ambiguous → the ERP\'s own day-first');
  });
  test('a US-locale CSV (M/D/YYYY) parses to the right dates instead of a garbage span', () => {
    const csv = 'Date,Invoice#,Account,Product,Quantity,Net Sales,Brand,Name\n9/21/2026,SINV1,C,P,1,10,TEPE,Mariam Sample\n9/2/2026,SINV2,C,P,1,5,TEPE,Mariam Sample\n';
    const p = core.parseErpCsv(csv);
    assert.equal(p.mdy, true);
    assert.deepEqual(p.rows.map(r => r.date), ['2026-09-21', '2026-09-02']);
  });
  test('grouped export: product lines under an invoice inherit its date/invoice/customer; a totals row is still skipped', () => {
    const csv = 'Date,Invoice#,Account,Product,Quantity,Net Sales,Brand,Name\n' +
      '21/09/2026,SINV1,Clinic A,P1,1,10,TEPE,Mariam Sample\n,,,P2,2,20,TEPE,\n,,,P3,1,5,TEPE,\n' +
      '20/09/2026,SINV2,Clinic B,P1,1,7,TEPE,Mariam Sample\n,,,,999,42,,\n';
    const p = core.parseErpCsv(csv);
    assert.equal(p.rows.length, 4); assert.equal(p.inherited, 2); assert.equal(p.dropped, 0);
    assert.deepEqual(p.rows.map(r => r.doc), ['SINV1', 'SINV1', 'SINV1', 'SINV2']);
    assert.deepEqual(p.rows.slice(0, 3).map(r => r.customer), ['Clinic A', 'Clinic A', 'Clinic A']);
    assert.deepEqual(p.rows.slice(0, 3).map(r => r.salesman), ['Mariam Sample', 'Mariam Sample', 'Mariam Sample']);
    assert.equal(core.erpTotals(p.rows).net, 42);
    // a data line with a product but truly no date anywhere before it is counted as dropped
    const p2 = core.parseErpCsv('Date,Invoice#,Account,Product,Quantity,Net Sales,Brand,Name\n,,,P9,1,10,TEPE,X\n21/09/2026,SINV1,C,P1,1,10,TEPE,X\n');
    assert.equal(p2.dropped, 1); assert.equal(p2.rows.length, 1);
  });
  test('merge: the most recent who-is-who decision wins per name (repMapAt), not the local copy', () => {
    const now = 1758400000000;
    const local = { periods: [], repMapGlobal: { X: 'Mariam', Y: 'Renova' }, repMapAt: { X: now - 5000 } };
    const cloud = { periods: [], repMapGlobal: { X: null, Y: 'Mariam', Z: null }, repMapAt: { X: now - 1000, Z: now } };
    const r = core.erpMergeIndex(local, cloud, now);
    assert.deepEqual(r.merged.repMapGlobal, { X: null, Y: 'Renova', Z: null }, 'X: cloud is newer; Y: unstamped tie → local; Z: cloud only');
    assert.deepEqual(r.merged.repMapAt, { X: now - 1000, Z: now });
  });
  test('overlap invariant keys on the rep a name maps to, so a re-spelled ERP name is the same person', () => {
    const now = 1758400000000;
    const R = (date, sm, net) => [date, 'D' + date + sm, 0, 'P', 1, net, net, 0, sm, 'TEPE', 'Clinic', 'Clinics', 0];
    const old = { id: 'old', importedAt: '2026-09-10T00:00:00Z', rev: 1, from: '2026-09-01', to: '2026-09-10', repMap: { 'Mariam Sample': 'Mariam' }, rows: [R('2026-09-05', 'Mariam Sample', 100)] };
    const nu = { id: 'nu', importedAt: '2026-09-21T00:00:00Z', rev: 2, from: '2026-09-01', to: '2026-09-21', repMap: { 'Mariam  Sample': 'Mariam' }, rows: [R('2026-09-05', 'Mariam  Sample', 100), R('2026-09-20', 'Mariam  Sample', 50)] };
    const keyOf = (row, p) => { const rep = (p.repMap || {})[row[8]]; return rep ? 'rep:' + rep : 'sm:' + row[8]; };
    const raw = core.erpEnforceNoOverlap({ periods: [old, nu] }, now);
    assert.equal(raw.changed, 0, 'raw names differ → nothing detected without the key');
    const keyed = core.erpEnforceNoOverlap({ periods: [old, nu] }, now, { keyOf, nameKey: (n, p) => keyOf([,,,,,,,, n], p) });
    assert.equal(keyed.changed, 1);
    assert.deepEqual(keyed.sales.periods.map(p => p.id), ['nu'], 'the older spelling\'s period is superseded');
  });
});

describe('v85: doctors — one person, one record', () => {
  test('names normalize across Dr./د. prefixes, case and spacing', () => {
    assert.equal(core.normDoctorName('Dr. Ahmed  Al-Sabah'), 'ahmed al sabah');
    assert.equal(core.normDoctorName('DR AHMED AL SABAH'), 'ahmed al sabah');
    assert.equal(core.normDoctorName('د. نور الخالد'), 'نور الخالد');
    assert.equal(core.normDoctorName('الدكتورة نور الخالد'), 'نور الخالد');
    assert.equal(core.normDoctorName(''), '');
  });
  test('several names typed in one box become several doctors', () => {
    assert.deepEqual(core.splitDoctorNames('Dr. Ahmed, Dr. Sara / Dr Ali & Dr. Noor and Dr. Omar'), ['Dr. Ahmed', 'Dr. Sara', 'Dr Ali', 'Dr. Noor', 'Dr. Omar']);
    assert.deepEqual(core.splitDoctorNames('د. نور و د. علي'), ['د. نور', 'د. علي']);
    assert.deepEqual(core.splitDoctorNames('  Dr. Single  '), ['Dr. Single']);
    assert.deepEqual(core.splitDoctorNames(''), []);
  });
  test('duplicates collapse into the first record, fields merge, visits get a remap', () => {
    const r = core.dedupeDoctors([
      { id: 'a', name: 'Dr. Ahmed', title: '', phone: '' },
      { id: 'b', name: 'Dr. Sara', title: 'Orthodontist' },
      { id: 'c', name: 'dr ahmed', title: 'Periodontist', phone: '555', notes: 'prefers mornings', handovers: [{ x: 1 }] },
      { id: 'd', name: 'DR. AHMED ' },
    ]);
    assert.deepEqual(r.doctors.map(d => d.id), ['a', 'b']);
    assert.deepEqual(r.remap, { c: 'a', d: 'a' });
    assert.equal(r.doctors[0].title, 'Periodontist'); assert.equal(r.doctors[0].phone, '555');
    assert.equal(r.doctors[0].notes, 'prefers mornings'); assert.equal(r.doctors[0].handovers.length, 1);
  });
  test('two devices\' lists merge by id then by person — nothing lost, nobody twice', () => {
    const m = core.mergeDoctorLists([{ id: 'a', name: 'Dr. Ahmed' }], [{ id: 'a', name: 'Dr. Ahmed' }, { id: 'z', name: 'Dr. Zain' }, { id: 'q', name: 'DR AHMED' }]);
    assert.deepEqual(m.doctors.map(d => d.id), ['a', 'z']);
    assert.deepEqual(m.remap, { q: 'a' });
  });
});

describe('v86: whole-app audit fixes', () => {
  test('a joint visit satisfies the partner\'s planned visit too', () => {
    const plans = { '2026-09-10': { Mariam: [{ id: 'c1', note: '' }], Renova: [{ id: 'c1', note: '' }] } };
    const visits = [{ date: '2026-09-10', rep: 'Mariam', withRep: 'Renova', clinicId: 'c1' }];
    assert.deepEqual(core.missedPlans(plans, visits, '2026-09-21'), []);
    const solo = [{ date: '2026-09-10', rep: 'Mariam', clinicId: 'c1' }];
    assert.deepEqual(core.missedPlans(plans, solo, '2026-09-21').map(m => m.rep), ['Renova']);
  });
  test('contacts: same family name at the same clinic is NOT the same person', () => {
    const list = [
      { name: 'Dr. Ahmed Al-Sabah', clinic: 'Dental 5', phone: '' },
      { name: 'Dr. Noura Al-Sabah', clinic: 'Dental 5', phone: '' },
      { name: 'Dr Ahmad Al Sabah', clinic: 'Dental 5', phone: '' },   // a typo of the first
    ];
    const out = core.dedupeContacts(list, null);
    assert.deepEqual(out.map(c => c.name), ['Dr. Ahmed Al-Sabah', 'Dr. Noura Al-Sabah']);
    assert.equal(core.sameFirstName('Mohammed Ali', 'Mohamed Ali'), true);
    assert.equal(core.sameFirstName('Ahmed Ali', 'Noura Ali'), false);
    // a shared phone still merges (same person, name typed differently)
    const byPhone = core.dedupeContacts([{ name: 'Dr. Sara Q', clinic: 'A', phone: '99887766' }, { name: 'Sara Q.', clinic: 'B', phone: '+965 99887766' }], null);
    assert.equal(byPhone.length, 1);
  });
  test('day plans merge three ways: my changed lists win, untouched lists follow the cloud', () => {
    const base  = { '2026-09-22': { Mariam: [{ id: 'c1', note: '' }, { id: 'c2', note: '' }], Renova: [{ id: 'c9', note: '' }] } };
    // the other device removed c2 from Mariam's list and added a plan for Renova on the 23rd
    const cloud = { '2026-09-22': { Mariam: [{ id: 'c1', note: '' }], Renova: [{ id: 'c9', note: '' }] }, '2026-09-23': { Renova: [{ id: 'c5', note: 'call first' }] } };
    // this device (unaware) changed Renova's 22nd list only
    const local = { '2026-09-22': { Mariam: [{ id: 'c1', note: '' }, { id: 'c2', note: '' }], Renova: [{ id: 'c9', note: '' }, { id: 'c7', note: '' }] } };
    const r = core.mergeDayPlans3(local, cloud, base, new Set());
    assert.deepEqual(r.merged['2026-09-22'].Mariam.map(e => e.id), ['c1']);          // the removal sticks
    assert.deepEqual(r.merged['2026-09-22'].Renova.map(e => e.id), ['c9', 'c7']);    // my change wins
    assert.deepEqual(r.merged['2026-09-23'].Renova.map(e => e.id), ['c5']);          // their new plan arrives
    assert.equal(r.recovered, 2);
    // a list I deleted stays deleted even though the cloud still holds it
    const del = core.mergeDayPlans3({ '2026-09-22': { Renova: [{ id: 'c9', note: '' }] } }, cloud, base, new Set());
    assert.equal(del.merged['2026-09-22'].Mariam, undefined);
    assert.equal(del.merged['2026-09-22'].Renova.length, 1);
    // no base (first save after an offline boot): local lists win, cloud fills the gaps
    const nb = core.mergeDayPlans3(local, cloud, null, new Set());
    assert.deepEqual(nb.merged['2026-09-22'].Mariam.map(e => e.id), ['c1', 'c2']);
    assert.deepEqual(nb.merged['2026-09-23'].Renova.map(e => e.id), ['c5']);
    // a tombstoned date|rep never comes back from the cloud
    const tb = core.mergeDayPlans3({}, cloud, null, new Set(['2026-09-23|Renova']));
    assert.equal(tb.merged['2026-09-23'], undefined);
  });
  test('day plans (v123 review): one day\'s list changed on BOTH devices merges entry by entry — her removal and his addition both stay', () => {
    const at = 1700000000000;
    const base  = { '2026-11-15': { Mariam: [{ id: 'c1', note: '', at }, { id: 'c2', note: '', at }, { id: 'c4', note: '', at }] } };
    // she (offline) took c2 off and added c6; he took c4 off, added c3 and wrote a note on c1
    const local = { '2026-11-15': { Mariam: [{ id: 'c6', note: '', at: at + 5 }, { id: 'c1', note: '', at }, { id: 'c4', note: '', at }] } };
    const cloud = { '2026-11-15': { Mariam: [{ id: 'c1', note: 'call first', at }, { id: 'c2', note: '', at }, { id: 'c3', note: 'please visit', at: at + 9 }] } };
    const r = core.mergeDayPlans3(local, cloud, base, new Set());
    const list = r.merged['2026-11-15'].Mariam;
    assert.deepEqual(list.map(e => e.id), ['c6', 'c1', 'c3']);           // her order first, then what he added
    assert.equal(list.find(e => e.id === 'c1').note, 'call first');      // his note on an entry she did not touch
    assert.ok(r.recovered >= 1);
    // both took the same clinic off: it stays off; both added the same clinic: once
    const both = core.mergeDayPlans3({ d: { M: [{ id: 'a' }, { id: 'z' }] } }, { d: { M: [{ id: 'a' }, { id: 'z' }, { id: 'y' }] } }, { d: { M: [{ id: 'a' }, { id: 'b' }] } }, new Set());
    assert.deepEqual(both.merged.d.M.map(e => e.id), ['a', 'z', 'y']);
    // older entries saved as bare clinic ids merge the same way
    const bare = core.mergeDayPlans3({ d: { M: ['c1'] } }, { d: { M: ['c1', 'c2', 'c3'] } }, { d: { M: ['c1', 'c2'] } }, new Set());
    assert.deepEqual(bare.merged.d.M, ['c1', 'c3']);
    // only this device changed it: its list as before; only the cloud: the cloud's
    assert.deepEqual(core.mergeDayPlans3(local, base, base, new Set()).merged['2026-11-15'].Mariam.map(e => e.id), ['c6', 'c1', 'c4']);
    assert.deepEqual(core.mergeDayPlans3(base, cloud, base, new Set()).merged['2026-11-15'].Mariam.map(e => e.id), ['c1', 'c2', 'c3']);
  });
  test('recycle bin union keeps every entry once, newest deletion wins', () => {
    const cloud = { clinics: [{ id: 'a', _deletedAt: 1 }], visits: [{ id: 'v1', _deletedAt: 5 }] };
    const local = { clinics: [{ id: 'a', _deletedAt: 9 }, { id: 'b', _deletedAt: 2 }], products: [{ id: 'p', _deletedAt: 3 }] };
    const m = core.mergeRecycleBin(cloud, local);
    assert.deepEqual(m.clinics.map(x => x.id + ':' + x._deletedAt), ['a:9', 'b:2']);
    assert.deepEqual(m.visits.map(x => x.id), ['v1']);
    assert.deepEqual(m.products.map(x => x.id), ['p']);
  });
});

describe('v90: visits — one live document plus one archive per past month', () => {
  const today = '2026-09-25';
  test('partition: this month and undated/future visits stay live, older months go to their archive', () => {
    const vs = [{ id: 'a', date: '2026-09-02' }, { id: 'b', date: '2026-08-30' }, { id: 'c', date: '2026-07-01' }, { id: 'd', date: '2026-08-01' }, { id: 'e' }, { id: 'f', date: '2026-10-03' }];
    const p = core.visitsPartition(vs, today);
    assert.deepEqual(p.live.map(v => v.id), ['a', 'e', 'f']);
    assert.deepEqual(Object.keys(p.months).sort(), ['2026-07', '2026-08']);
    assert.deepEqual(p.months['2026-08'].map(v => v.id), ['b', 'd']);
    assert.equal(core.visitsArchKey('2026-08'), 'visitsArch:2026-08');
    assert.equal(core.visitHome({ date: 'bad' }, today), 'live');
  });
  test('assemble: every document once, duplicates resolved to the copy living where its date says', () => {
    const live = [{ id: 'a', date: '2026-09-02', notes: 'live' }, { id: 'x', date: '2026-08-05', notes: 'moved to Aug, live copy not tidied yet' }];
    const arch = { '2026-08': [{ id: 'b', date: '2026-08-30' }, { id: 'x', date: '2026-08-05', notes: 'aug copy' }], '2026-07': [{ id: 'c', date: '2026-07-01' }, { id: 'y', date: '2026-09-09', notes: 'date edited to Sep, still in Jul doc' }] };
    const all = core.visitsAssemble(live, arch, today);
    assert.deepEqual(all.map(v => v.id).sort(), ['a', 'b', 'c', 'x', 'y']);
    assert.equal(all.find(v => v.id === 'x').notes, 'aug copy');
    assert.equal(all.find(v => v.id === 'y').notes, 'date edited to Sep, still in Jul doc');
    // a plain legacy account: everything in the live document, no archives
    assert.equal(core.visitsAssemble([{ id: 'a', date: '2026-07-01' }], {}, today).length, 1);
  });
  test('stray ids: a document sheds a visit only once its new home provably holds it', () => {
    const homes = { a: 'live', x: '2026-08', y: 'live' };
    const stored = new Set(['live|a', '2026-08|x']); // y not confirmed in its home yet
    const has = (doc, id) => stored.has(doc + '|' + id);
    assert.deepEqual(core.visitsStrayIds('live', [{ id: 'a' }, { id: 'x' }], homes, has), ['x']);
    assert.deepEqual(core.visitsStrayIds('2026-07', [{ id: 'y' }], homes, has), []);
    assert.deepEqual(core.visitsStrayIds('2026-08', [{ id: 'x' }], homes, has), []);
  });
  test('photo marks (v122): "waiting to upload" goes once the cloud copy has the photo without it, and never comes back', () => {
    const local = { id: 'v1', photos: [{ id: 'p1', thumb: 't1', pending: true }, { id: 'p2', thumb: 't2', pending: true }, { id: 'p3', thumb: 't3', pending: true }] };
    const cloud = { id: 'v1', photos: [{ id: 'p1', thumb: 't1' }, { id: 'p2', thumb: 't2', pending: true }] }; // p1 landed, p2 still waits, p3 not in the cloud copy yet
    assert.equal(core.settlePhotoMarks(local, cloud), 1);
    assert.deepEqual(local.photos.map(p => !!p.pending), [false, true, true]);
    assert.equal(local.photos[0].thumb, 't1'); // the thumbnail stays inline
    // the cloud copy saying "waiting" never puts a mark back on this phone's copy
    const settled = { id: 'v1', photos: [{ id: 'p1', thumb: 't1' }] };
    assert.equal(core.settlePhotoMarks(settled, { id: 'v1', photos: [{ id: 'p1', thumb: 't1', pending: true }] }), 0);
    assert.equal('pending' in settled.photos[0], false);
    // a visit without photos (either side) is left exactly as it is
    const plain = { id: 'v2', notes: 'x' }, before = JSON.stringify(plain);
    assert.equal(core.settlePhotoMarks(plain, { id: 'v2', photos: [{ id: 'p9' }] }), 0);
    assert.equal(core.settlePhotoMarks({ id: 'v3', photos: [{ id: 'p9', pending: true }] }, { id: 'v3' }), 0);
    assert.equal(core.settlePhotoMarks(null, cloud), 0);
    assert.equal(JSON.stringify(plain), before);
  });
  test('photo marks (v122): a photo lost before it uploaded is settled as lost, and the mark only moves forward', () => {
    // the cloud copy says p1 is lost (its phone no longer held it and the cloud never got it): this copy says so too
    const local = { id: 'v1', photos: [{ id: 'p1', thumb: 't1', pending: true, dev: 'D1' }, { id: 'p2', thumb: 't2', pending: true }] };
    assert.equal(core.settlePhotoMarks(local, { id: 'v1', photos: [{ id: 'p1', thumb: 't1', lost: true, dev: 'D1' }, { id: 'p2', thumb: 't2' }] }), 2);
    assert.deepEqual(local.photos.map(p => [!!p.pending, !!p.lost]), [[false, true], [false, false]]);
    assert.equal(local.photos[0].thumb, 't1'); // the small preview stays
    // one mark: waiting → uploaded, waiting → lost, lost → uploaded (it landed after all); never back
    const a = { id: 'x', pending: true }, b = { id: 'y', pending: true }, c = { id: 'z' }, d = { id: 'w', lost: true }, e = { id: 'v', lost: true };
    assert.equal(core.settlePhotoMark(a, false), true); assert.deepEqual(a, { id: 'x' });
    assert.equal(core.settlePhotoMark(b, true), true); assert.deepEqual(b, { id: 'y', lost: true });
    assert.equal(core.settlePhotoMark(c, true), false); assert.deepEqual(c, { id: 'z' }); // uploaded stays uploaded
    assert.equal(core.settlePhotoMark(d, true), false); assert.deepEqual(d, { id: 'w', lost: true });
    assert.equal(core.settlePhotoMark(e, false), true); assert.deepEqual(e, { id: 'v' });
    assert.equal(core.settlePhotoMark(null, false), false);
    // through the merge: the cloud's uploaded copy moves a lost one on; a waiting or lost cloud copy never moves an uploaded one back
    const l2 = { id: 'v2', photos: [{ id: 'q1', lost: true }, { id: 'q2' }, { id: 'q3' }] };
    assert.equal(core.settlePhotoMarks(l2, { id: 'v2', photos: [{ id: 'q1' }, { id: 'q2', pending: true }, { id: 'q3', lost: true }] }), 1);
    assert.deepEqual(l2.photos, [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }]);
  });
});

describe('ERP account links (v113)', () => {
  // The owner's case: Orion has three branches, all his; a fourth (Khairan)
  // opened before it was in the app, so its ERP account was linked by hand to
  // Salmiya. Mariam owns Dental 5. September is closed; today is 11 October.
  const G = 'Dr. Ghaith', M = 'Mariam', GS = 'Ghaith Al Sample', MS = 'Mariam Sample';
  const KH = 'Orion Dental Clinic - Khairan';
  // packed ERP row: [date, doc, type(1=return), product, qty, gross, net, sret, salesman, brand, customer, cls, dsret, ref]
  const row = (d, doc, cust, net, sm, gross) => [d, doc, 0, 'Intensiv Ortho-Strips', 1, gross == null ? net : gross, net, 0, sm || GS, 'Intensiv', cust, 'Clinics', 0, ''];
  const ret = (d, doc, cust, net, sm, ref) => [d, doc, 1, 'Intensiv Ortho-Strips', -1, 0, net, -net, sm || GS, 'Intensiv', cust, 'Clinics', 0, ref];
  const repMap = { [GS]: G, [MS]: M };
  const SEP = [row('2026-09-14', 'SINV7001', 'Orion Dental Clinic - Salmiya', 100), row('2026-09-21', 'SINV7002', KH, 60, GS, 96), // 37.5% off
    row('2026-09-22', 'SINV7003', 'Dental 5 Clinic', 25, MS)];
  const OCT = [row('2026-10-04', 'SINV7101', 'Orion Dental Clinic - Salmiya', 50), row('2026-10-05', 'SINV7102', 'Orion Dental Clinic - Hawally', 30),
    row('2026-10-06', 'SINV7103', KH, 80), row('2026-10-07', 'SINV7104', KH, 15.5), row('2026-10-06', 'SINV7105', 'Dental 5 Clinic', 40, MS)];
  const CLINICS = [
    { id: 'al1', name: 'Orion Dental Clinic - Salmiya', rep: G, cls: 'A' }, { id: 'al2', name: 'Orion Dental Clinic - Hawally', rep: G, cls: 'B' },
    { id: 'al3', name: 'Orion Dental Clinic - Jabriya', rep: G, cls: 'B' }, { id: 'm1', name: 'Dental 5 Clinic', rep: M, cls: 'A' }];
  const MAP = { [KH]: 'al1', 'Marketing Philips': '@ignore' };
  const fixture = (o = {}) => ({ today: '2026-10-11', targets: {}, clinics: o.clinics || CLINICS, erpMap: o.erpMap || MAP,
    erpSales: { returnPolicy: 'origin', periods: [
      { id: 'sep', from: '2026-09-01', to: '2026-09-30', repMap, rows: SEP.concat(o.sep || []) },
      { id: 'oct', from: '2026-10-01', to: '2026-10-08', repMap, rows: OCT.concat(o.oct || []) }].concat(o.periods || []) } });
  const at = (d, day) => Object.assign({}, d, { today: day });
  const ach = (rep, d, day) => core.monthAchievement(rep, day ? at(d, day) : d).amount;
  const nb = extra => Object.assign({ id: 'zz-new', name: KH, rep: G, cls: 'A' }, extra || {});
  // The rule the preview promises: for every month M and every person P,
  // Σ moves to P − Σ moves from P = monthAchievement(P) after − before, as of the end of M.
  const assertInvariant = (data, pv, label) => {
    assert.equal(pv.error, null, label);
    const after = Object.assign({}, data, pv.draft), months = new Set(pv.moves.map(m => m.month));
    data.erpSales.periods.forEach(p => core.unpackErpRows(p.rows).forEach(r => months.add(r.date.slice(0, 7))));
    const people = new Set([G, M].concat(pv.moves.map(m => m.from), pv.moves.map(m => m.to)).filter(Boolean));
    for(const mo of months){
      const end = core.getMonthDates(mo + '-01').slice(-1)[0];
      for(const P of people){
        const moved = pv.moves.filter(m => m.month === mo).reduce((s, m) => s + (m.to === P ? m.net : 0) - (m.from === P ? m.net : 0), 0);
        const delta = ach(P, after, end) - ach(P, data, end);
        assert.ok(Math.abs(moved - delta) < 0.005, `${label}: ${mo} ${P}: moves ${moved} vs monthAchievement ${delta}`);
      }
    }
  };

  test('erpRowRep: a link to a clinic counts for its owner; a link to a removed clinic counts for the salesman who issued it', () => {
    const r = { customer: KH, salesman: MS, date: '2026-10-06', net: 80 };      // Mariam issued it
    assert.equal(core.erpRowRep(r, CLINICS, { [KH]: 'al1' }, repMap), G);       // his branch → his
    assert.equal(core.erpRowRep(r, CLINICS, { [KH]: 'm1' }, repMap), M);
    assert.equal(core.erpRowRep(r, CLINICS, { [KH]: 'gone1' }, repMap), M);     // removed clinic → the issuer
    assert.equal(core.erpRowRep(Object.assign({}, r, { salesman: 'Someone Else' }), CLINICS, { [KH]: 'gone1' }, repMap), null);
    assert.equal(core.erpRowRep(Object.assign({}, r, { customer: '  ' + KH + ' ' }), CLINICS, { [KH]: 'al1' }, repMap), G); // matched trimmed
    // erpRepOfMatch is the same rule on a match already made (the split of v113)
    const lines = core.unpackErpRows(SEP.concat(OCT)).concat([r, Object.assign({}, r, { salesman: 'Someone Else' })]);
    for(const map of [MAP, {}, { [KH]: 'm1' }, { [KH]: 'gone1' }, { [KH]: '@channel', 'Dental 5 Clinic': '@ignore' }]){
      for(const l of lines) assert.equal(core.erpRepOfMatch(core.matchCustomer((l.customer || '').trim(), CLINICS, map), l, CLINICS, repMap), core.erpRowRep(l, CLINICS, map, repMap));
    }
  });

  test('erpAccounts: every status, where each account counts, and the order (removed clinic first, then the ones to link, then the most KD)', () => {
    const clinics = CLINICS.concat([{ id: 'sh1', name: 'Shifa Clinic - Salmiya', rep: M, cls: 'B' }, { id: 'sh2', name: 'Shifa Clinic - Hawally', rep: G, cls: 'B' },
      { id: 'sm1', name: 'Smile Dental Clinic', rep: G, cls: 'Closed' }]);
    const erpMap = Object.assign({ 'Old Orion Branch': 'gone1', 'Online Shop Kuwait': '@channel', 'Closed Account Nobody Buys': 'al2' }, MAP);
    const data = fixture({ clinics, erpMap,
      sep: [row('2026-09-23', 'SINV7004', 'Orion Dental Clinic', 20)],
      oct: [ret('2026-10-08', 'SRET7101', KH, -10, GS, 'SINV7103'), row('2026-10-02', 'SINV7120', 'Old Orion Branch', 5), row('2026-10-02', 'SINV7121', 'Old Orion Branch', 3, MS),
        row('2026-10-02', 'SINV7122', 'Shifa Clinic', 12, MS), row('2026-10-02', 'SINV7123', 'Totally Unknown Co', 7, 'Stranger'),
        row('2026-10-02', 'SINV7124', 'My Fatoorah', 9), row('2026-10-02', 'SINV7125', 'Online Shop Kuwait', 3), row('2026-10-02', 'SINV7126', 'Marketing Philips', 0, GS, 30),
        row('2026-10-02', 'SINV7127', 'Orionsalmiya Dental', 1), row('2026-10-02', 'SINV7128', 'Smile Dental Clinic', 4),
        row('2026-10-02', 'SINV7129', 'ORION DENTAL CLINIC - KHAIRAN', 6), row('2026-10-02', 'SINV7130', 'Orion Dental Clinic-Khairan', 2),
        row('2026-10-02', 'SINV7131', '', 11), row('2026-10-02', 'SINV7132', '   ', 1)] });
    const res = core.erpAccounts(data), by = n => res.accounts.find(a => a.name === n);
    const st = n => { const a = by(n); return [a.status, a.clinicId, a.byHand, a.link]; };
    assert.deepEqual(st(KH), ['hand', 'al1', true, 'al1']);
    assert.deepEqual(st('Old Orion Branch'), ['gone', null, true, 'gone1']);
    assert.deepEqual(st('Orion Dental Clinic - Salmiya'), ['name', 'al1', false, null]);            // token match
    assert.deepEqual(st('Orionsalmiya Dental'), ['name', 'al1', false, null]);                      // fuzzy match
    assert.deepEqual(st('Orion Dental Clinic'), ['family', 'al1', false, null]);                    // the group name lands on the first branch
    assert.deepEqual([by('Orion Dental Clinic').familyLabel, by('Orion Dental Clinic').branches], ['Orion', 3]);
    assert.deepEqual(st('My Fatoorah'), ['channel', null, false, null]);
    assert.deepEqual(st('Online Shop Kuwait'), ['channel', null, true, '@channel']);
    assert.deepEqual(st('Marketing Philips'), ['ignored', null, true, '@ignore']);
    assert.deepEqual(st('Shifa Clinic'), ['ambiguous', null, false, null]);
    assert.deepEqual(by('Shifa Clinic').candidates, ['sh1', 'sh2']);
    assert.deepEqual(st('Totally Unknown Co'), ['none', null, false, null]);
    assert.deepEqual([by('Smile Dental Clinic').closed, by(KH).closed], [true, false]);
    assert.deepEqual([by('Marketing Philips').internal, by('My Fatoorah').channelName, by('Online Shop Kuwait').channelName, by(KH).internal], [true, true, false, false]);
    assert.deepEqual(res.accounts.map(a => a.name), [
      'Old Orion Branch',                                                                          // removed clinic
      'Shifa Clinic', 'Totally Unknown Co', 'ORION DENTAL CLINIC - KHAIRAN', 'Orion Dental Clinic-Khairan', // need a link, most KD first
      'Orion Dental Clinic - Salmiya', KH, 'Dental 5 Clinic', 'Orion Dental Clinic - Hawally', 'Orion Dental Clinic', 'My Fatoorah',
      'Smile Dental Clinic', 'Online Shop Kuwait', 'Orionsalmiya Dental', 'Marketing Philips']);
  });

  test('erpAccounts: invoices, returns, KD, dates and people; nameless lines apart; stale links; spelling variants', () => {
    const data = fixture({ erpMap: Object.assign({ 'Old Orion Branch': 'gone1', 'Closed Account Nobody Buys': 'al2' }, MAP),
      oct: [ret('2026-10-08', 'SRET7101', KH, -10, GS, 'SINV7103'), row('2026-10-02', 'SINV7120', 'Old Orion Branch', 5), row('2026-10-02', 'SINV7121', 'Old Orion Branch', 3, MS),
        row('2026-10-02', 'SINV7123', 'Totally Unknown Co', 7, 'Stranger'), row('2026-10-02', 'SINV7129', 'ORION DENTAL CLINIC - KHAIRAN', 6),
        row('2026-10-02', 'SINV7130', 'Orion Dental Clinic-Khairan', 2), row('2026-10-02', 'SINV7131', '', 11), row('2026-10-02', 'SINV7132', '   ', 1)] });
    const res = core.erpAccounts(data), by = n => res.accounts.find(a => a.name === n);
    const k = by(KH);
    assert.deepEqual([k.lines, k.invoices, k.returns, k.net, k.first, k.last, k.monthNet], [4, 3, 1, 145.5, '2026-09-21', '2026-10-08', 85.5]);
    assert.deepEqual(k.people, [{ rep: G, net: 145.5 }]);
    assert.deepEqual(by('Old Orion Branch').people, [{ rep: G, net: 5 }, { rep: M, net: 3 }]);   // a removed clinic: each issuer
    assert.deepEqual(by('Totally Unknown Co').people, [{ rep: null, net: 7 }]);                   // a salesman outside the team
    assert.deepEqual(by('Dental 5 Clinic').people, [{ rep: M, net: 65 }]);
    assert.deepEqual(k.variants, ['ORION DENTAL CLINIC - KHAIRAN', 'Orion Dental Clinic-Khairan']);
    assert.deepEqual(by('Orion Dental Clinic-Khairan').variants, ['ORION DENTAL CLINIC - KHAIRAN', KH]);
    assert.deepEqual(by('Dental 5 Clinic').variants, []);
    assert.deepEqual(res.nameless, { lines: 2, net: 12, link: null });                            // never listed, never linkable
    assert.ok(!res.accounts.some(a => !a.name.trim()));
    assert.deepEqual(res.stale, [{ name: 'Closed Account Nobody Buys', link: 'al2', status: 'hand' }, { name: 'Marketing Philips', link: '@ignore', status: 'ignored' }]);
    assert.deepEqual([res.files, res.rowsMissing], [2, 0]);
    // every KD once: the accounts plus the nameless lines are the files' total, each account's people its net
    const total = data.erpSales.periods.reduce((s, p) => s + core.unpackErpRows(p.rows).reduce((t, r) => t + r.net, 0), 0);
    assert.ok(Math.abs(res.accounts.reduce((s, a) => s + a.net, 0) + res.nameless.net - total) < 1e-9);
    res.accounts.forEach(a => assert.ok(Math.abs(a.people.reduce((s, x) => s + x.net, 0) - a.net) < 1e-9, a.name));
    // a file whose rows did not load is skipped and counted apart; no files at all is not an error
    const miss = core.erpAccounts(fixture({ periods: [{ id: 'aug', from: '2026-08-01', to: '2026-08-31', repMap, rows: [], rowsMissing: true }] }));
    assert.deepEqual([miss.files, miss.rowsMissing], [2, 1]);
    const none = core.erpAccounts({ today: '2026-10-11', clinics: CLINICS, erpMap: { '': 'm1' } });
    assert.deepEqual([none.accounts, none.stale, none.files, none.nameless], [[], [], 0, { lines: 0, net: 0, link: 'm1' }]);
  });

  test("the owner's case: a new branch takes the account — September 1 × 60 (closed), October 2 × 95.5, and nobody's month changes", () => {
    const data = fixture();
    const pv = core.erpLinkPreview(data, { name: KH, to: 'zz-new', addClinic: nb() }, { settings: {} });
    assert.equal(pv.error, null);
    assert.deepEqual(pv.months, [{ month: '2026-09', invoices: 1, net: 60, closed: true }, { month: '2026-10', invoices: 2, net: 95.5, closed: false }]);
    assert.deepEqual([pv.lines, pv.invoices, pv.net, pv.first, pv.last], [3, 3, 155.5, '2026-09-21', '2026-10-07']);
    assert.deepEqual(pv.moves, []);
    assert.deepEqual(pv.people, [{ rep: G, net: 155.5 }]);
    assert.deepEqual([pv.before.value, pv.before.status, pv.before.clinicId, pv.after.value, pv.after.status, pv.after.clinicId], ['al1', 'hand', 'al1', 'zz-new', 'hand', 'zz-new']);
    assert.deepEqual([pv.others, pv.limitFlips, pv.ledger], [[], [], { returns: 0, free: 0 }]); // class copied (A): 37.5% stays within 40%
    assert.deepEqual(pv.outside, { lines: 0, net: 0 });
    // nobody's sales and no discount check change — but the new branch's first invoice (21 Sep) is a new account in closed September
    assert.deepEqual(pv.closedMonths, { sales: [], discount: [], wins: ['2026-09'] });
    // the draft is what the screen runs monthAchievement on; the input is untouched
    assert.deepEqual(pv.draft.erpMap, { [KH]: 'zz-new', 'Marketing Philips': '@ignore' });
    assert.deepEqual(pv.draft.clinics.map(c => c.id), ['al1', 'al2', 'al3', 'm1', 'zz-new']);
    assert.deepEqual([data.erpMap[KH], data.clinics.length], ['al1', 4]);
    const after = Object.assign({}, data, pv.draft);
    for(const rep of [G, M]) for(const day of ['2026-09-30', '2026-10-11']) assert.equal(ach(rep, after, day), ach(rep, data, day), rep + ' ' + day);
    assert.deepEqual([ach(G, data), ach(G, data, '2026-09-30'), ach(M, data), ach(M, data, '2026-09-30')], [175.5, 160, 40, 25]);
    // a retry after the branch already landed: it is in the list once, the preview is the same
    const again = core.erpLinkPreview(Object.assign({}, data, { clinics: CLINICS.concat([nb()]) }), { name: KH, to: 'zz-new', addClinic: nb() });
    assert.deepEqual([again.error, again.draft.clinics.filter(c => c.id === 'zz-new').length, again.moves.length], [null, 1, 0]);
  });

  test("to another rep's clinic: each month that changes hands, closed months flagged — and the moves equal the change in monthAchievement", () => {
    const data = fixture();
    const pv = core.erpLinkPreview(data, { name: KH, to: 'm1' });
    assert.deepEqual(pv.moves, [{ month: '2026-09', from: G, to: M, net: 60, invoices: 1, closed: true }, { month: '2026-10', from: G, to: M, net: 95.5, invoices: 2, closed: false }]);
    assert.deepEqual(pv.people, [{ rep: M, net: 155.5 }]);
    const after = Object.assign({}, data, pv.draft);
    assert.deepEqual([ach(G, after, '2026-09-30'), ach(M, after, '2026-09-30'), ach(G, after), ach(M, after)], [100, 85, 80, 135.5]);
    assertInvariant(data, pv, 'cross-rep');
    // The invariant over many changes, on files with a family name, a line Mariam issued at his branch, a salesman
    // outside the team, and a return of a September invoice booked in the October file: the origin policy dates it
    // back to September, which the October file does not cover, so it counts in no month figure — and in no move.
    const rich = fixture({ sep: [row('2026-09-23', 'SINV7004', 'Orion Dental Clinic', 20)],
      oct: [row('2026-10-08', 'SINV7106', KH, 10, MS), ret('2026-10-03', 'SRET7001', KH, -12, GS, 'SINV7002'), row('2026-10-02', 'SINV7107', 'Totally Unknown Co', 7, 'Stranger')] });
    const handed = CLINICS.map(c => c.id === 'm1' ? Object.assign({}, c, { rep: G, prevRep: M, repSince: '2026-10-01' }) : c);
    const shared = CLINICS.map(c => c.id === 'm1' ? Object.assign({}, c, { shared: true, sharedSince: '2026-10-01' }) : c);
    const cases = [
      [rich, { name: KH, to: 'm1' }], [rich, { name: KH, to: null }], [rich, { name: KH, to: '@channel' }], [rich, { name: KH, to: '@ignore' }],
      [rich, { name: KH, to: 'zz-new', addClinic: nb({ rep: M }) }], [rich, { name: KH, to: 'zz-new', addClinic: nb() }],
      [rich, { name: 'Dental 5 Clinic', to: 'al1' }], [rich, { name: 'Orion Dental Clinic', to: 'm1' }], [rich, { name: 'Totally Unknown Co', to: 'al2' }],
      [Object.assign({}, rich, { clinics: handed }), { name: KH, to: 'm1' }], [Object.assign({}, rich, { clinics: shared }), { name: KH, to: 'm1' }]];
    cases.forEach(([d, change], i) => assertInvariant(d, core.erpLinkPreview(d, change), 'case ' + i + ' ' + JSON.stringify(change.to)));
    const rx = core.erpLinkPreview(rich, { name: KH, to: 'm1' });
    // the month rows follow the month figures' rule, like the moves: the return dated back to September from the
    // October file counts in no month, so it is not in September's row — it is told apart, with its KD
    assert.deepEqual(rx.months.map(m => [m.month, m.invoices, m.net]), [['2026-09', 1, 60], ['2026-10', 3, 105.5]]);
    assert.deepEqual(rx.outside, { lines: 1, net: -12 });
    assert.equal(rx.net, 153.5);                                                     // every line once: the months plus the line outside them
    assert.deepEqual(rx.moves.map(m => [m.month, m.from, m.to, m.net]), [['2026-09', G, M, 60], ['2026-10', G, M, 105.5]]);
    assert.deepEqual(rx.ledger, { returns: 1, free: 0 });
    assert.deepEqual(pv.outside, { lines: 0, net: 0 });
    // the closed months each kind of change reaches: September's sales, and the first invoice of Dental 5 (22 → 21 Sep)
    assert.deepEqual(pv.closedMonths, { sales: ['2026-09'], discount: [], wins: ['2026-09'] });
  });

  test('automatic matching: with no branch the account counts for the salesman who issued each invoice; once the Khairan clinic exists it matches by name', () => {
    const pv = core.erpLinkPreview(fixture(), { name: KH, to: null });
    assert.deepEqual([pv.after.value, pv.after.status, pv.after.clinicId, pv.after.method], [null, 'none', null, 'none']);
    assert.deepEqual([pv.moves, pv.people], [[], [{ rep: G, net: 155.5 }]]);       // his own salesman issued every line
    assert.equal(pv.draft.erpMap[KH], undefined);
    const withMariamLine = fixture({ oct: [row('2026-10-08', 'SINV7106', KH, 10, MS)] });
    assert.deepEqual(core.erpLinkPreview(withMariamLine, { name: KH, to: null }).moves, [{ month: '2026-10', from: G, to: M, net: 10, invoices: 1, closed: false }]);
    const withKh = CLINICS.concat([{ id: 'al4', name: KH, rep: G, cls: 'B' }]);
    const pv2 = core.erpLinkPreview(fixture({ clinics: withKh }), { name: KH, to: null });
    assert.deepEqual([pv2.after.status, pv2.after.clinicId, pv2.after.method], ['name', 'al4', 'token']);
    assert.equal(core.matchCustomer(KH, withKh, MAP).clinicId, 'al1');              // the bug in one line: the old link outlives the new branch
  });

  test('a handover on the target keeps lines before repSince with prevRep; a shared target counts each line for its issuer from sharedSince', () => {
    const extra = { oct: [row('2026-10-08', 'SINV7106', KH, 10, MS)] };           // Mariam issued one October line at his branch
    const handed = fixture(Object.assign({ clinics: CLINICS.map(c => c.id === 'm1' ? Object.assign({}, c, { rep: G, prevRep: M, repSince: '2026-10-01' }) : c) }, extra));
    const ph = core.erpLinkPreview(handed, { name: KH, to: 'm1' });
    assert.deepEqual(ph.moves.map(m => [m.month, m.from, m.to, m.net]), [['2026-09', G, M, 60]]);   // September was still Mariam's clinic; October is his
    assertInvariant(handed, ph, 'handover');
    const shared = fixture(Object.assign({ clinics: CLINICS.map(c => c.id === 'm1' ? Object.assign({}, c, { shared: true, sharedSince: '2026-10-01' }) : c) }, extra));
    const ps = core.erpLinkPreview(shared, { name: KH, to: 'm1' });
    assert.deepEqual(ps.moves.map(m => [m.month, m.from, m.to, m.net]), [['2026-09', G, M, 60], ['2026-10', G, M, 10]]); // October: whoever issued it
    assertInvariant(shared, ps, 'shared');
  });

  test('a new branch under another rep turns the group name "Orion Dental Clinic" ambiguous and lists it; with the same rep and type words nothing else changes', () => {
    const data = fixture({ sep: [row('2026-09-23', 'SINV7004', 'Orion Dental Clinic', 20)] });
    const other = { name: 'Orion Dental Clinic', before: { status: 'family', clinicId: 'al1' }, after: { status: 'ambiguous', clinicId: null }, net: 20 };
    const pm = core.erpLinkPreview(data, { name: KH, to: 'zz-new', addClinic: nb({ rep: M }) });
    assert.deepEqual(pm.others, [other]);
    assert.deepEqual(pm.moves.map(m => [m.month, m.from, m.to, m.net]), [['2026-09', G, M, 60], ['2026-10', G, M, 95.5]]); // the group line still counts for its issuer (him)
    assert.deepEqual(core.erpLinkPreview(data, { name: KH, to: 'zz-new', addClinic: nb() }).others, []);                     // joins the family: Orion (4)
    assert.deepEqual(core.erpLinkPreview(data, { name: KH, to: 'zz-new', addClinic: nb({ name: 'Orion Center - Khairan' }) }).others, [other]); // other type words
    assert.deepEqual(core.erpLinkPreview(data, { name: KH, to: 'al2' }).others, []);   // no new clinic: no other account can change
    // a spelling variant nobody linked matches the new branch by name once it exists — listed, and its KD moves
    const variant = fixture({ oct: [row('2026-10-02', 'SINV7129', 'ORION DENTAL CLINIC - KHAIRAN', 6, MS)] });
    const pv = core.erpLinkPreview(variant, { name: KH, to: 'zz-new', addClinic: nb() });
    assert.deepEqual(pv.others, [{ name: 'ORION DENTAL CLINIC - KHAIRAN', before: { status: 'none', clinicId: null }, after: { status: 'name', clinicId: 'zz-new' }, net: 6 }]);
    assert.deepEqual(pv.moves.map(m => [m.month, m.from, m.to, m.net]), [['2026-10', M, G, 6]]);   // Mariam issued it; now it counts for the branch's owner
    assertInvariant(variant, pv, 'variant');
  });

  test('limitFlips: the new branch in class B turns SINV7002 (37.5% off) from within 40% to over 35%, in closed September', () => {
    const flip = { doc: 'SINV7002', date: '2026-09-21', pct: 37.5, net: 60, before: { limit: 40, within: true }, after: { limit: 35, within: false }, closed: true };
    assert.deepEqual(core.erpLinkPreview(fixture(), { name: KH, to: 'zz-new', addClinic: nb({ cls: 'B' }) }, { settings: {} }).limitFlips, [flip]);
    assert.deepEqual(core.erpLinkPreview(fixture(), { name: KH, to: 'al2' }).limitFlips, [flip]);                   // Hawally is class B
    // same rep, so no sales move: the closed month changes only in its discount check (and Hawally's first invoice, 5 Oct → 21 Sep)
    assert.deepEqual(core.erpLinkPreview(fixture(), { name: KH, to: 'al2' }).closedMonths, { sales: [], discount: ['2026-09'], wins: ['2026-09'] });
    // the supervisor's limits, read as weeklyReport reads them (an empty value keeps the default)
    assert.deepEqual(core.erpLinkPreview(fixture(), { name: KH, to: 'al2' }, { settings: { discountOther: 38 } }).limitFlips, []);
    assert.deepEqual(core.erpLinkPreview(fixture(), { name: KH, to: 'al2' }, { settings: { discountOther: '' } }).limitFlips, [flip]);
    // channel accounts leave the discount check: every invoice of the account goes out of it
    const ch = core.erpLinkPreview(fixture(), { name: KH, to: '@channel' }).limitFlips;
    assert.deepEqual(ch.map(f => [f.doc, f.before && f.before.within, f.after, f.closed]), [['SINV7002', true, null, true], ['SINV7103', true, null, false], ['SINV7104', true, null, false]]);
  });

  test("firstInvoice: the new branch's first invoice (21 Sep) — new-account wins follow it", () => {
    assert.deepEqual(core.erpLinkPreview(fixture(), { name: KH, to: 'zz-new', addClinic: nb() }).firstInvoice,
      [{ key: 'c:zz-new', label: KH, before: null, after: '2026-09-21' }]);
    assert.deepEqual(core.erpLinkPreview(fixture(), { name: KH, to: null }).firstInvoice,               // unlinked: an account by its own name
      [{ key: 'n:orion dental clinic - khairan', label: KH, before: null, after: '2026-09-21' }]);
    // a branch's own first invoice moves with its account
    assert.deepEqual(core.erpLinkPreview(fixture(), { name: 'Orion Dental Clinic - Salmiya', to: 'al2' }).firstInvoice, [
      { key: 'c:al2', label: 'Orion Dental Clinic - Hawally', before: '2026-10-05', after: '2026-09-14' },
      { key: 'c:al1', label: 'Orion Dental Clinic - Salmiya', before: '2026-09-14', after: '2026-09-21' }]);
    // an account nobody linked becomes a branch with its own name: its key changes (n: → c:), its first date does not —
    // one name, one date, so nothing is reported and no closed month is touched
    const free = fixture({ erpMap: { 'Marketing Philips': '@ignore' } });
    const same = core.erpLinkPreview(free, { name: KH, to: 'zz-new', addClinic: nb({ cls: 'B' }) });   // class B: SINV7002 stays over 35%, as with no clinic
    assert.deepEqual([same.firstInvoice, same.firstProduct, same.closedMonths], [[], [], { sales: [], discount: [], wins: [] }]);
    // under another name the branch is another name: both are told
    assert.deepEqual(core.erpLinkPreview(free, { name: KH, to: 'zz-new', addClinic: nb({ name: 'Orion Dental Clinic - Khairan Mall' }) }).firstInvoice, [
      { key: 'n:orion dental clinic - khairan', label: KH, before: '2026-09-21', after: null },
      { key: 'c:zz-new', label: 'Orion Dental Clinic - Khairan Mall', before: null, after: '2026-09-21' }]);
  });

  test('firstProduct: a first-time product moves between branches that both bought before — a closed month\'s wins change with no new account', () => {
    // August: Salmiya and Hawally each bought a handpiece, so neither branch's first invoice moves when Khairan does
    const rowP = (d, doc, cust, net, product) => [d, doc, 0, product, 1, net, net, 0, GS, 'Intensiv', cust, 'Clinics', 0, ''];
    const aug = { id: 'aug', from: '2026-08-01', to: '2026-08-31', repMap, rows: [rowP('2026-08-10', 'SINV6001', 'Orion Dental Clinic - Salmiya', 20, 'Intensiv Handpiece'),
      rowP('2026-08-11', 'SINV6002', 'Orion Dental Clinic - Hawally', 20, 'Intensiv Handpiece')] };
    const pv = core.erpLinkPreview(fixture({ periods: [aug] }), { name: KH, to: 'al2' });
    assert.deepEqual(pv.firstInvoice, []);
    // Hawally's first Ortho-Strips: its own 5 Oct invoice before, Khairan's 21 Sep after (Salmiya keeps its own 14 Sep)
    assert.deepEqual(pv.firstProduct, [{ key: 'c:al2', label: 'Orion Dental Clinic - Hawally', before: '2026-10-05', after: '2026-09-21', product: 'Intensiv Ortho-Strips' }]);
    assert.deepEqual(pv.closedMonths.wins, ['2026-09']);
  });

  test('guards: a Closed clinic is never a new target (CLOSED_CLINIC); a link already on one can still move away', () => {
    const closed = CLINICS.concat([{ id: 'al0', name: 'Orion Dental Clinic - Jahra', rep: G, cls: 'Closed' }]);
    const d = fixture({ clinics: closed });
    const pv = core.erpLinkPreview(d, { name: KH, to: 'al0' });
    assert.deepEqual([pv.error, pv.before.clinicId, pv.after, pv.draft], ['CLOSED_CLINIC', 'al1', null, null]);
    assert.equal(core.erpLinkPreview(d, { name: 'My Fatoorah', to: 'al0' }).error, 'NOT_A_CLINIC_ACCOUNT');   // not a clinic account first
    const onClosed = fixture({ clinics: closed, erpMap: { [KH]: 'al0' } });
    assert.equal(core.erpLinkPreview(onClosed, { name: KH, to: 'al0' }).error, 'SAME');
    const away = core.erpLinkPreview(onClosed, { name: KH, to: 'al1' });
    assert.deepEqual([away.error, away.before.closed, away.after.clinicId], [null, true, 'al1']);
  });

  test('guards: NO_NAME, SAME, NO_CLINIC, NOT_A_CLINIC_ACCOUNT', () => {
    const d = fixture(), err = c => core.erpLinkPreview(d, c).error;
    assert.equal(err({ name: '', to: 'al2' }), 'NO_NAME');
    assert.equal(err({ name: '   ', to: 'al2' }), 'NO_NAME');
    assert.equal(err({ name: '(no name)', to: 'al2' }), 'NO_NAME');
    assert.equal(err({ name: KH, to: 'al1' }), 'SAME');
    assert.equal(err({ name: '  ' + KH + ' ', to: 'al1' }), 'SAME');                 // names are trimmed
    assert.equal(err({ name: 'Dental 5 Clinic', to: null }), 'SAME');               // no link already: automatic
    assert.equal(err({ name: 'Marketing Philips', to: '@ignore' }), 'SAME');
    assert.equal(err({ name: KH, to: 'nope' }), 'NO_CLINIC');
    assert.equal(err({ name: KH, to: '@auto' }), 'NO_CLINIC');                      // only @channel and @ignore are not clinics
    assert.equal(err({ name: KH, to: 42 }), 'NO_CLINIC');
    assert.equal(err({ name: KH, to: 'zz-new', addClinic: { name: KH, rep: G } }), 'NO_CLINIC'); // a new branch needs its id
    assert.equal(err({ name: 'My Fatoorah', to: 'al1' }), 'NOT_A_CLINIC_ACCOUNT');
    assert.equal(err({ name: 'Marketing Philips', to: 'al1' }), 'NOT_A_CLINIC_ACCOUNT');
    assert.equal(err({ name: 'Marketing Philips', to: 'zz-new', addClinic: nb({ name: 'Marketing Philips' }) }), 'NOT_A_CLINIC_ACCOUNT');
    assert.equal(err({ name: 'My Fatoorah', to: '@ignore' }), null);                // not a clinic: allowed
    assert.equal(err({ name: 'Marketing Philips', to: null }), null);
    // an error keeps where it counts now for the screen, and nothing else
    const s = core.erpLinkPreview(d, { name: KH, to: 'al1' });
    assert.deepEqual([s.name, s.before.clinicId, s.before.status, s.after, s.draft, s.moves, s.lines], [KH, 'al1', 'hand', null, null, [], 0]);
    assert.equal(core.erpLinkPreview(d, { name: '', to: 'al1' }).before, null);
    // a link with no invoice in the saved files: allowed, 0 lines (it applies to future uploads)
    const stale = core.erpLinkPreview(Object.assign({}, d, { erpMap: { 'Closed Account Nobody Buys': 'al2' } }), { name: 'Closed Account Nobody Buys', to: 'al3' });
    assert.deepEqual([stale.error, stale.lines, stale.months, stale.moves, stale.after.clinicId], [null, 0, [], [], 'al3']);
  });

  test('safety: accounts named "__proto__" or "constructor" — the draft map holds their own keys, and an own "__proto__" link read from the cloud survives another account\'s change', () => {
    const d = fixture({ oct: [row('2026-10-07', 'SINV7151', '__proto__', 33), row('2026-10-07', 'SINV7152', 'constructor', 7)] });
    const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;
    const pv = core.erpLinkPreview(d, { name: '__proto__', to: 'al2' });
    assert.equal(pv.error, null);
    assert.deepEqual([pv.after.status, pv.after.clinicId], ['hand', 'al2']);
    assert.equal(own(pv.draft.erpMap, '__proto__'), 'al2');
    assert.equal(own(JSON.parse(JSON.stringify(pv.draft.erpMap)), '__proto__'), 'al2');            // what a save would write
    const acc = core.erpAccounts(Object.assign({}, d, pv.draft)).accounts.find(a => a.name === '__proto__');
    assert.deepEqual([acc.status, acc.clinicId, acc.byHand, acc.link], ['hand', 'al2', true, 'al2']);
    assertInvariant(d, pv, '__proto__ → Hawally');
    const pc = core.erpLinkPreview(d, { name: 'constructor', to: 'al3' });
    assert.deepEqual([pc.error, pc.after.status, pc.after.clinicId, own(pc.draft.erpMap, 'constructor')], [null, 'hand', 'al3', 'al3']);
    // the cloud copy already links "__proto__" (JSON.parse keeps it as an own key): another account's change keeps it
    const d2 = Object.assign({}, d, { erpMap: JSON.parse('{"__proto__":"al3","' + KH + '":"al1"}') });
    assert.equal(core.erpAccounts(d2).accounts.find(a => a.name === '__proto__').clinicId, 'al3');
    const p2 = core.erpLinkPreview(d2, { name: KH, to: 'al2' });
    assert.equal(p2.error, null);
    assert.deepEqual([own(p2.draft.erpMap, '__proto__'), own(p2.draft.erpMap, KH)], ['al3', 'al2']);
    // and taking the "__proto__" link out removes exactly that key
    const p3 = core.erpLinkPreview(d2, { name: '__proto__', to: null });
    assert.deepEqual([p3.error, own(p3.draft.erpMap, '__proto__'), own(p3.draft.erpMap, KH), p3.after.status], [null, undefined, 'al1', 'none']);
  });

  test('erpBranchCandidates: where it counts now, its branch family, the automatic matches, the same first word — Closed clinics left out', () => {
    assert.deepEqual(core.erpBranchCandidates(KH, CLINICS, MAP), ['al1', 'al2', 'al3']);   // Salmiya, Hawally, Jabriya
    const closed = CLINICS.concat([{ id: 'al0', name: 'Orion Dental Clinic - Jahra', rep: G, cls: 'Closed' }]);
    assert.deepEqual(core.erpBranchCandidates(KH, closed, MAP), ['al1', 'al2', 'al3']);
    assert.deepEqual(core.erpBranchCandidates(KH, closed, { [KH]: 'al0' }), ['al0', 'al1', 'al2', 'al3']);  // except the one it counts at now
    // linked to the wrong rep's clinic: that one first, then the Orion branches by name
    assert.deepEqual(core.erpBranchCandidates(KH, CLINICS, { [KH]: 'm1' }), ['m1', 'al2', 'al3', 'al1']);
    // the same first word outside the family (another rep) comes after it
    const kids = CLINICS.concat([{ id: 'ak1', name: 'Orion Kids Center', rep: M, cls: 'B' }]);
    assert.deepEqual(core.erpBranchCandidates(KH, kids, MAP), ['al1', 'al2', 'al3', 'ak1']);
    // no link and a tie across reps: the tied clinics
    const shifa = CLINICS.concat([{ id: 'sh1', name: 'Shifa Clinic - Salmiya', rep: M }, { id: 'sh2', name: 'Shifa Clinic - Hawally', rep: G }]);
    assert.deepEqual(core.erpBranchCandidates('Shifa Clinic', shifa, {}), ['sh1', 'sh2']);
    // at most 8; a first word under 4 letters is not a clue
    const many = Array.from({ length: 12 }, (_, i) => ({ id: 'b' + String(i).padStart(2, '0'), name: 'Orion Dental Clinic - Area ' + i, rep: G }));
    assert.equal(core.erpBranchCandidates(KH, many, {}).length, 8);
    // (neither name matches its clinic automatically: one shared word of two is not enough)
    assert.deepEqual(core.erpBranchCandidates('QX Clinic 360', CLINICS.concat([{ id: 'sn1', name: 'QX Smile Center', rep: M }]), {}), []);
    assert.deepEqual(core.erpBranchCandidates('Noor Clinic 360', CLINICS.concat([{ id: 'nr1', name: 'Noor Smile Center', rep: M }]), {}), ['nr1']);
  });

  test('i18n: the long-list line keeps its numbers in Arabic; the screens\' fixed words are in the dictionary', () => {
    const i18n = require('../www/js/i18n.js');
    assert.equal(i18n.tr('Showing 40 of 75 — search to find the others'), 'يظهر 40 من 75 — ابحث لإيجاد البقية');
    assert.equal(i18n.tr('Showing 40 of 1203 — search to find the others'), 'يظهر 40 من 1203 — ابحث لإيجاد البقية');
    assert.equal(i18n.tr("Where do this account's invoices count?"), 'على أي فرع تُحسب فواتير هذا الحساب؟');
    assert.equal(i18n.tr('I understand that closed months change.'), 'أفهم أن أرقام الأشهر المغلقة ستتغير.');
    assert.equal(i18n.tr('⚠️ Not saved — nothing changed. Check the connection and tap Save again.'), '⚠️ لم يُحفظ — لم يتغير شيء. تحقق من الاتصال واضغط «حفظ» مرة أخرى.');
    assert.equal(i18n.tr(KH), null);                                                   // an account name is data
  });

  test('i18n: a toast said after the person left names the new branch — a link not saved after the branch was added, and what Undo did to the branch', () => {
    const i18n = require('../www/js/i18n.js'), S = 'Smile Care Fintas';
    assert.equal(i18n.tr(`⚠️ The new branch ${S} was added, but the link was not saved — ${S}: ${S} (by name).`),
      `⚠️ أُضيف الفرع الجديد ${S}، لكن الربط لم يُحفظ — ${S}: ${S} (بالاسم).`);
    assert.equal(i18n.tr(`⏳ The new branch ${S} was added; the link has no confirmation from the cloud yet — ${S}: ${S} (by name).`),
      `⏳ أُضيف الفرع الجديد ${S}، ولم يصل تأكيد حفظ الربط من السحابة بعد — ${S}: ${S} (بالاسم).`);
    assert.equal(i18n.tr(`↩️ Undone — ${S}: not linked. The new branch ${S} was removed (it is in the recycle bin).`),
      `↩️ تم التراجع — ${S}: غير مربوط. الفرع الجديد ${S} حُذف (موجود في سلة المحذوفات).`);
    assert.equal(i18n.tr(`↩️ Undone — ${S}: not linked. The new branch ${S} was removed on this device — the removal uploads when the connection is back.`),
      `↩️ تم التراجع — ${S}: غير مربوط. الفرع الجديد ${S} حُذف على هذا الجهاز — يصل الحذف إلى السحابة عند عودة الاتصال.`);
    assert.equal(i18n.tr(`↩️ Undone — ${S}: ${S} (by name). The new branch ${S} stays in the clinic list: it has a logged visit. The branch matches this account's name, so it still takes it — remove the branch from its clinic card to go back.`),
      `↩️ تم التراجع — ${S}: ${S} (بالاسم). الفرع الجديد ${S} يبقى في قائمة العيادات: عليه زيارة مسجلة. اسم الفرع يطابق اسم هذا الحساب، فما زال يأخذه — للعودة كما كان احذف الفرع من بطاقة العيادة.`);
    // the reason names another account (a dot inside its name), and other accounts still count differently
    assert.equal(i18n.tr(`↩️ Undone — ${KH}: Orion Dental Clinic - Salmiya (by hand). The new branch ${KH} stays in the clinic list: another ERP account counts there: Dr. Ali Clinic. Other accounts that still count differently because of the branch: 2.`),
      `↩️ تم التراجع — ${KH}: Orion Dental Clinic - Salmiya (ربط يدوي). الفرع الجديد ${KH} يبقى في قائمة العيادات: حساب فواتير آخر يُحسب عليه: Dr. Ali Clinic. حسابات أخرى ما زالت تُحسب بشكل مختلف بسبب الفرع: 2.`);
    assert.equal(i18n.tr(`↩️ Undone — ${S}: not linked.`), `↩️ تم التراجع — ${S}: غير مربوط.`);          // no branch: unchanged
    assert.equal(i18n.tr('No ERP account counts here in the files loaded on this device.'), 'لا يُحسب أي حساب فواتير على هذا الفرع في الملفات المحمّلة على هذا الجهاز.');
  });
});

describe('Clinics card = the month figure (v115)', () => {
  // The owner saw one figure on the Clinics screen and another on Today. The
  // card now reads the month figure's own lines and splits each person's
  // month into clinics + online / channels + ignored accounts.
  const G = 'Dr. Ghaith', M = 'Mariam', R = 'Renova', GS = 'Ghaith Al Sample', MS = 'Mariam Sample', RS = 'Renova Sample';
  const row = (d, doc, cust, net, sm) => [d, doc, 0, 'Intensiv Ortho-Strips', 1, net, net, 0, sm, 'Intensiv', cust, 'Clinics', 0, ''];
  const ret = (d, doc, cust, net, sm, ref) => [d, doc, 1, 'Intensiv Ortho-Strips', -1, 0, net, -net, sm, 'Intensiv', cust, 'Clinics', 0, ref];
  const repMap = { [GS]: G, [MS]: M, [RS]: R };
  const SEPOCT = [row('2026-09-20', 'SINV8001', 'Dental 5 Clinic', 100, MS), row('2026-09-25', 'SINV8002', 'Mira Dental', 70, RS),
    row('2026-10-01', 'SINV8003', 'My Fatoorah', 12, MS), row('2026-10-02', 'SINV8004', 'Dental 5 Clinic', 40, MS)];
  const OCT = [row('2026-10-05', 'SINV8101', 'Dental 5 Clinic', 25, MS), row('2026-10-06', 'SINV8102', 'Mira Dental', 30, RS),
    row('2026-10-06', 'SINV8103', 'Marketing Philips', 5, MS), row('2026-10-06', 'SINV8104', 'Unknown Trading Co', 9, MS),
    row('2026-10-05', 'SINV8105', 'Hilal Dental Center', 50, GS), ret('2026-10-07', 'SRET8106', 'Dental 5 Clinic', -20, MS, 'SINV8001'),
    row('2026-10-06', 'SINV8107', 'Some Clinic Abroad', 44, 'Not In The Team')];
  const CLINICS = [{ id: 'm1', name: 'Dental 5 Clinic', rep: M, cls: 'A' }, { id: 'm2', name: 'Bright Smile Clinic', rep: M, cls: 'B' },
    { id: 'r1', name: 'Mira Dental', rep: R, cls: 'B' }, { id: 'g1', name: 'Hilal Dental Center', rep: G, cls: 'A' }];
  const data = (o = {}) => ({ today: o.today || '2026-10-08', targets: {}, clinics: o.clinics || CLINICS, erpMap: o.erpMap || { 'Marketing Philips': '@ignore' },
    erpSales: { returnPolicy: 'origin', periods: (o.periods || [
      { id: 'sepoct', from: '2026-09-15', to: '2026-10-03', repMap, rows: SEPOCT },
      { id: 'oct', from: '2026-10-04', to: '2026-10-08', repMap, rows: OCT.concat(o.oct || []) }]).concat(o.more || []) } });
  const by = (list, k) => Object.fromEntries(list.map(x => [x[k], x]));

  test('the month\'s lines only: a file running into the month adds nothing from before it, a return of an earlier month\'s invoice counts in that month', () => {
    const ms = core.monthCustomerSales(data(), { rep: M });
    assert.equal(ms.month, '2026-10'); assert.equal(ms.current, true); assert.equal(ms.fallback, false);
    assert.equal(ms.from, '2026-10-01'); assert.equal(ms.to, '2026-10-08'); assert.equal(ms.files, 2); assert.equal(ms.missing, 0);
    const acc = by(ms.accounts, 'name');
    assert.equal(acc['Dental 5 Clinic'].net, 65);                     // 40 + 25 — not September's 100, not the −20 return of it
    assert.equal(acc['Dental 5 Clinic'].invoices, 2); assert.equal(acc['Dental 5 Clinic'].ret, 0);
    assert.equal(acc['Unknown Trading Co'].net, 9); assert.equal(acc['Unknown Trading Co'].clinicId, null);
    assert.equal(acc['My Fatoorah'].channel, true); assert.equal(acc['My Fatoorah'].net, 12);
    assert.equal(acc['Marketing Philips'], undefined);                 // ignored: never in the list
    assert.deepEqual(ms.accounts.map(a => a.name), ['Dental 5 Clinic', 'My Fatoorah', 'Unknown Trading Co']);
    assert.equal(ms.last, '2026-10-06'); assert.equal(ms.covered, '2026-10-08');
    assert.deepEqual(ms.people, [{ rep: M, total: 91, clinics: 74, channels: 12, ignored: 5 }]);
    assert.deepEqual(ms.totals, { total: 91, clinics: 74, channels: 12, ignored: 5 });
    assert.equal(core.monthAchievement(M, data()).amount, 91);         // the Today figure
  });

  test('everyone: each person\'s total is their month figure; a line of nobody in the team is in neither', () => {
    const d = data(), ms = core.monthCustomerSales(d, { rep: 'all' });
    const pp = by(ms.people, 'rep');
    [M, R, G].forEach(p => assert.equal(pp[p].total, core.monthAchievement(p, d).amount, p));
    assert.deepEqual(ms.people.map(x => [x.rep, x.total]), [[M, 91], [G, 50], [R, 30]]);
    assert.deepEqual(ms.totals, { total: 171, clinics: 154, channels: 12, ignored: 5 });
    assert.ok(!ms.accounts.some(a => a.name === 'Some Clinic Abroad'));
    assert.deepEqual(core.monthCustomerSales(d).totals, ms.totals);   // 'all' is the default
    assert.deepEqual(core.monthCustomerSales(d, { rep: 'Nobody' }).people, []);
  });

  test('a shared account invoiced by two people is one line naming both; each part counts for its issuer', () => {
    const cl = CLINICS.concat([{ id: 'moh', name: 'Ministry Of Health', rep: M, cls: 'B', shared: true, sharedSince: '2026-10-01' }]);
    const d = data({ clinics: cl, oct: [row('2026-10-06', 'SINV8201', 'Ministry Of Health', 100, GS), row('2026-10-07', 'SINV8202', 'Ministry Of Health', 30, MS)] });
    const ms = core.monthCustomerSales(d, { rep: 'all' }), moh = ms.accounts.find(a => a.name === 'Ministry Of Health');
    assert.deepEqual(moh.reps, [G, M]); assert.equal(moh.net, 130); assert.equal(moh.invoices, 2);
    assert.equal(by(ms.people, 'rep')[G].total, core.monthAchievement(G, d).amount);
    assert.equal(by(ms.people, 'rep')[G].total, 150);
    const mine = core.monthCustomerSales(d, { rep: M }).accounts.find(a => a.name === 'Ministry Of Health');
    assert.deepEqual(mine.reps, [M]); assert.equal(mine.net, 30);    // her view: only her part
  });

  test('branches of one clinic roll up to one line; a hand link stays its own line', () => {
    const cl = [{ id: 'a1', name: 'Orion Dental Clinic - Salmiya', rep: G }, { id: 'a2', name: 'Orion Dental Clinic - Hawally', rep: G }];
    const d = data({ clinics: cl, erpMap: { 'Orion Khairan Branch': 'a1' }, periods: [{ id: 'o', from: '2026-10-01', to: '2026-10-08', repMap, rows: [
      row('2026-10-02', 'S1', 'Orion Dental Clinic - Salmiya', 10, GS), row('2026-10-03', 'S2', 'Orion Dental Clinic - Hawally', 20, GS),
      row('2026-10-04', 'S3', 'Orion Dental Clinic', 5, GS), row('2026-10-05', 'S4', 'Orion Khairan Branch', 7, GS)] }] });
    const ms = core.monthCustomerSales(d, { rep: G });
    assert.deepEqual(ms.accounts.map(a => [a.name, a.net, a.family ? 'fam' : '-']), [['Orion (2)', 35, 'fam'], ['Orion Khairan Branch', 7, '-']]);
    assert.equal(ms.totals.total, 42); assert.equal(ms.totals.total, core.monthAchievement(G, d).amount);
  });

  test('no file for this month yet: the last month that has one, to its last day — and a file that did not load is never "no file"', () => {
    const d = data({ today: '2026-11-03' });
    assert.equal(core.monthCustomerSales(d, { rep: M }).people.length, 0);   // no fallback asked: November, empty
    const ms = core.monthCustomerSales(d, { rep: M, fallback: true });
    assert.equal(ms.month, '2026-10'); assert.equal(ms.fallback, true); assert.equal(ms.current, false);
    assert.equal(ms.from, '2026-10-01'); assert.equal(ms.to, '2026-10-31');
    assert.equal(ms.totals.total, core.monthAchievement(M, Object.assign({}, d, { today: '2026-10-31' })).amount);
    assert.equal(ms.totals.total, 91);
    // a November file whose rows did not load on this device: November stays, said
    const miss = data({ today: '2026-11-03', more: [{ id: 'nov', from: '2026-11-01', to: '2026-11-02', repMap, rows: [], rowsMissing: true }] });
    const m2 = core.monthCustomerSales(miss, { rep: M, fallback: true });
    assert.equal(m2.month, '2026-11'); assert.equal(m2.fallback, false); assert.equal(m2.files, 0); assert.equal(m2.missing, 1);
    // nothing saved at all
    const none = core.monthCustomerSales({ today: '2026-11-03', erpSales: null }, { fallback: true });
    assert.equal(none.month, '2026-11'); assert.equal(none.files, 0); assert.deepEqual(none.totals, { total: 0, clinics: 0, channels: 0, ignored: 0 });
  });

  test('one person\'s card is dated as the Today card dates her figure, also from another rep\'s file', () => {
    // per-rep files: Mariam's export ends 8 Oct; Renova's runs to 10 Oct and holds her 9 Oct invoice at Dental 5 (Mariam's clinic)
    const d = data({ today: '2026-10-10', periods: [
      { id: 'm', from: '2026-10-01', to: '2026-10-08', repMap: { [MS]: M }, rows: [row('2026-10-05', 'S1', 'Dental 5 Clinic', 25, MS)] },
      { id: 'r', from: '2026-10-01', to: '2026-10-10', repMap: { [RS]: R }, rows: [row('2026-10-06', 'S2', 'Mira Dental', 30, RS), row('2026-10-09', 'S3', 'Dental 5 Clinic', 15, RS)] }] });
    const ms = core.monthCustomerSales(d, { rep: M }), a = core.monthAchievement(M, d);
    assert.equal(ms.totals.total, 40); assert.equal(a.amount, 40);
    assert.equal(ms.last, '2026-10-09');
    assert.equal(ms.covered, a.asOf); assert.equal(ms.covered, '2026-10-10');
    assert.ok(ms.covered >= ms.last);
    assert.deepEqual(ms.mtd, core.erpMtd(d));                          // the screen compares with this, once
    assert.equal(core.monthCustomerSales(d, { rep: 'all' }).covered, '2026-10-10');
  });
  test('an exchange is left out of the returned value, never out of the net', () => {
    const d = data({ periods: [{ id: 'o', from: '2026-10-01', to: '2026-10-08', repMap, rows: [
      row('2026-10-02', 'S1', 'Dental 5 Clinic', 50, MS), ret('2026-10-03', 'R1', 'Dental 5 Clinic', -10, MS, 'S1'), ret('2026-10-04', 'R2', 'Dental 5 Clinic', -4, MS, 'S1')] }] });
    const a = core.monthCustomerSales(d, { rep: M, isExchange: r => r.doc === 'R2' }).accounts[0];
    assert.equal(a.net, 36); assert.equal(a.ret, 10); assert.equal(a.invoices, 3);
  });

  test('centsSplit: the parts as shown add up to the total as shown, each within a fils, a zero stays zero', () => {
    assert.deepEqual(core.centsSplit([74, 12, 5], 91), [74, 12, 5]);
    assert.deepEqual(core.centsSplit([0.005, 0.005], 0.01), [0.005, 0.005]);
    assert.deepEqual(core.centsSplit([1.2344, 0, 2.3454], 3.58), [1.234, 0, 2.346]);   // the fils left over goes to the largest part
    assert.deepEqual(core.centsSplit([1.0006, 2.0006], 3.001), [1.001, 2]);              // a fils too many comes off it
    const sp = core.centsSplit([10.0044, -3.3364, 0], 6.668);
    assert.equal(Math.round(sp[0] * 1000) + Math.round(sp[1] * 1000), 6668); assert.equal(sp[2], 0);
    assert.ok(Math.abs(sp[0] - 10.0044) < 0.002 && Math.abs(sp[1] + 3.3364) < 0.002, JSON.stringify(sp));
  });

  // The previous erpMtd, line for line: the shared pass must give the same map.
  function erpMtdBefore(dt){
    const today = dt.today, mStart = today.slice(0, 7) + '-01', es = dt.erpSales;
    const sums = {}, asOf = {}, spans = {}; let ctx = null;
    core.erpPeriodsOf(es).filter(p => p.to >= mStart && p.from <= today).forEach(p => {
      ctx = ctx || (() => { const all = []; core.erpPeriodsOf(es).forEach(q => core.unpackErpRows(q.rows).forEach(r => all.push(r))); return core.returnContext(all); })();
      const seen = {};
      core.applyReturnPolicy(core.unpackErpRows(p.rows), es.returnPolicy === 'erp' ? 'erp' : 'origin', ctx).forEach(r => {
        if(r.date < mStart || r.date > today) return;
        const rep = core.erpRowRep(r, dt.clinics || [], dt.erpMap || {}, p.repMap || {});
        if(!rep) return;
        sums[rep] = (sums[rep] || 0) + r.net;
        if(!asOf[rep] || r.date > asOf[rep]) asOf[rep] = r.date;
        seen[rep] = 1;
      });
      Object.keys(seen).forEach(rep => { (spans[rep] = spans[rep] || []).push({ from: p.from < mStart ? mStart : p.from, to: p.to > today ? today : p.to }); });
    });
    const map = {};
    Object.keys(sums).forEach(rep => {
      const sp = (spans[rep] || []).sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : 0);
      let complete = !!sp.length && sp[0].from <= core.addDaysStr(mStart, 3), end = sp.length ? sp[0].to : null;
      for(let i = 1; complete && i < sp.length; i++){ if(sp[i].from > core.addDaysStr(end, 4)) break; if(sp[i].to > end) end = sp[i].to; }
      map[rep] = { amount: Math.round(sums[rep] * 1000) / 1000, asOf: asOf[rep], covered: end || asOf[rep], complete };
    });
    return map;
  }

  test('random months: erpMtd is unchanged, and every person\'s parts add up to their month figure to the cent', () => {
    let s = 20261011; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    const pick = a => a[Math.floor(rnd() * a.length)];
    const custs = ['Dental 5 Clinic', 'Mira Dental', 'Hilal Dental Center', 'Bright Smile Clinic', 'My Fatoorah', 'Sample Quick Mart', 'Marketing Philips',
      'Unknown Trading Co', 'Ministry Of Health', 'Orion Dental Clinic - Salmiya', 'Orion Dental Clinic - Hawally', 'Orion Dental Clinic', '', 'Dental 5 Clinic WF'];
    const sms = [GS, MS, RS, 'Not In The Team'];
    const cl = CLINICS.concat([{ id: 'moh', name: 'Ministry Of Health', rep: M, shared: true, sharedSince: '2026-10-01' },
      { id: 'a1', name: 'Orion Dental Clinic - Salmiya', rep: G }, { id: 'a2', name: 'Orion Dental Clinic - Hawally', rep: G, prevRep: R, repSince: '2026-10-01' }]);
    for(let t = 0; t < 60; t++){
      const periods = [], n = 1 + Math.floor(rnd() * 3); let docN = 1000 * (t + 1);
      for(let k = 0; k < n; k++){
        const from = pick(['2026-08-20', '2026-09-01', '2026-09-15', '2026-10-01', '2026-10-04']), to = pick(['2026-09-30', '2026-10-03', '2026-10-06', '2026-10-08']);
        if(to < from) continue;
        const rows = [], lines = 3 + Math.floor(rnd() * 25);
        for(let i = 0; i < lines; i++){
          const d = pick(['2026-08-25', '2026-09-03', '2026-09-20', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-05', '2026-10-07', '2026-10-08']);
          if(d < from || d > to) continue;
          const net = Math.round((rnd() * 300 - 20) * 1000) / 1000, doc = 'SINV' + (docN++);
          if(rnd() < 0.15 && rows.length){ const o = pick(rows); rows.push(ret(d, 'SRET' + docN, o[10], -Math.round(rnd() * 50 * 1000) / 1000, o[8], o[1])); }
          else rows.push(row(d, doc, pick(custs), net, pick(sms)));
        }
        periods.push({ id: 'p' + k, from, to, repMap, rows });
      }
      const d = { today: pick(['2026-10-03', '2026-10-08', '2026-10-11']), clinics: cl, erpMap: { 'Marketing Philips': '@ignore', 'Sample Quick Mart': '@channel' },
        erpSales: { returnPolicy: rnd() < 0.5 ? 'origin' : 'erp', periods } };
      assert.deepEqual(core.erpMtd(d), erpMtdBefore(d), 'erpMtd #' + t);
      const ms = core.monthCustomerSales(d, { rep: 'all' });
      let tc = 0;
      ms.people.forEach(p => {
        assert.equal(p.total, core.monthAchievement(p.rep, d).amount, `#${t} ${p.rep} total`);
        assert.equal(Math.round(p.clinics * 1000) + Math.round(p.channels * 1000) + Math.round(p.ignored * 1000), Math.round(p.total * 1000), `#${t} ${p.rep} parts`);
        tc += Math.round(p.total * 1000);
        const one = core.monthCustomerSales(d, { rep: p.rep });
        assert.deepEqual(one.people, [p], `#${t} ${p.rep} alone`);
      });
      assert.equal(Math.round(ms.totals.total * 1000), tc, '#' + t + ' total');
      Object.keys(core.erpMtd(d)).forEach(r => assert.ok(ms.people.some(p => p.rep === r), `#${t} ${r} listed`));
    }
  });
});

describe('missing clinics, from the daily backups (v116)', () => {
  test('lists what a backup holds and the list does not, newest copy, deleted-in-app flagged, per person, off the team', () => {
    const cur = [{ id: 'm1', name: 'Dental 5', rep: 'Mariam' }, { id: 'g1', name: 'Hilal', rep: 'Dr. Ghaith' }, { id: 'x', name: 'Old', rep: 'Mariam', cls: 'Closed' }];
    const snaps = [
      { date: '2026-10-18', clinics: cur.concat([{ id: 'r1', name: 'Summit Dental Center', rep: 'Renova' }]) },
      { date: '2026-10-15', clinics: cur.concat([{ id: 'r1', name: 'Crown', rep: 'Renova' }, { id: 'r2', name: 'Juniper', rep: 'Renova' }, { id: 'r3', name: 'Apex', rep: 'Renova' }]) },
      { date: 'bad', clinics: [{ id: 'zz', name: 'never', rep: 'X' }] }, { date: '2026-10-19' }];
    const r = core.clinicsMissingFromBackups(cur, snaps, { binIds: ['r3'], tombIds: ['r2'], staff: ['Mariam', 'Dr. Ghaith'] });
    assert.deepEqual(r.missing.map(m => [m.id, m.clinic.name, m.lastSeen, m.deleted]),
      [['r3', 'Apex', '2026-10-15', 'bin'], ['r2', 'Juniper', '2026-10-15', 'log'], ['r1', 'Summit Dental Center', '2026-10-18', null]]);
    assert.deepEqual(r.people[0], { rep: 'Renova', now: 0, most: 3, mostDate: '2026-10-15' });
    assert.deepEqual(r.people.find(p => p.rep === 'Mariam'), { rep: 'Mariam', now: 1, most: 1, mostDate: '2026-10-18' }); // a Closed clinic is not counted
    assert.deepEqual(r.offTeam, ['Renova']);
    assert.deepEqual(core.clinicsMissingFromBackups(cur, [], {}), { missing: [], people: [{ rep: 'Dr. Ghaith', now: 1, most: 0, mostDate: null }, { rep: 'Mariam', now: 1, most: 0, mostDate: null }], offTeam: [] });
  });
});

describe('names the app recorded, and what a returning clinic moves (v120)', () => {
  test('clinicNamesFromTasks: the newest follow-up task of each clinic id; typed tasks and placeholder names are not names', () => {
    const tasks = [
      { id: 't1', kind: 'followup', clinicId: 'p1', text: 'Follow up: Maple Hosp', created: '2026-08-10' },
      { id: 't2', kind: 'followup', clinicId: 'p1', text: 'Follow up: Maple Hospital', created: '2026-08-17' },
      { id: 't3', clinicId: 'p2', text: 'Follow up: Dr. Ahmad about the order', created: '2026-08-12' },          // typed by hand, no kind
      { id: 't4', kind: 'followup', clinicId: 'p3', text: 'Follow up: ⚠️ Restored clinic — rename me', created: '2026-09-01' },
      { id: 't5', kind: 'followup', clinicId: 'zz', text: 'Follow up: Other', created: '2026-08-12' }, null, { kind: 'followup' }];
    const r = core.clinicNamesFromTasks(tasks, ['p1', 'p2', 'p3']);
    assert.deepEqual(Object.assign({}, r), { p1: 'Maple Hospital' });
    assert.deepEqual(Object.assign({}, core.clinicNamesFromTasks(null, ['p1'])), {});
  });
  test('erpAddClinicMoves: a returning clinic that takes an account from its issuer is a move; the same person is not', () => {
    const row = (d, doc, cust, net, rep) => [d, doc, 0, 'Strip', 1, net, net, 0, rep, 'Intensiv', cust, 'Clinics', 0, ''];
    const clinics = [{ id: 'm1', name: 'Lotus Dental Salmiya', rep: 'Mariam', doctors: [] }];
    const data = { clinics, erpMap: {}, erpSales: { periods: [{ id: 'p', from: '2026-09-01', to: '2026-10-31', repMap: { 'Mariam Sample': 'Mariam', 'Renova Sample': 'Renova' }, rows: [
      row('2026-09-14', 'S1', 'Maple Hospital', 120, 'Mariam Sample'), row('2026-10-02', 'S2', 'Maple Hospital', 80, 'Renova Sample'),
      row('2026-10-05', 'S3', 'Lotus Dental Salmiya', 50, 'Mariam Sample')] }] } };
    const cedar = { id: 'p1', name: 'Maple Hospital', rep: 'Renova', doctors: [] };
    const mv = core.erpAddClinicMoves(data, [cedar]);
    assert.deepEqual(mv.map(m => [m.date, m.from, m.to]), [['2026-09-14', 'Mariam', 'Renova']]);   // Renova's own invoice stays hers: no move
    assert.deepEqual(core.erpAddClinicMoves(data, [{ id: 'p2', name: 'Verbena', rep: 'Mariam', doctors: [] }]), []);
    assert.deepEqual(core.erpAddClinicMoves(data, []), []);
    // one read of the lines for several checks; a name matched only by spelling ("Alnoor" ~ "Al-Noor Clinic") is not skipped
    data.erpSales.periods[0].rows.push(row('2026-10-06', 'S4', 'Alnoor', 30, 'Mariam Sample'));
    const cache = {};
    assert.deepEqual(core.erpAddClinicMoves(data, [{ id: 'p3', name: 'Al-Noor Clinic', rep: 'Renova', doctors: [] }], cache).map(m => [m.customer, m.from, m.to]), [['Alnoor', 'Mariam', 'Renova']]);
    assert.deepEqual(core.erpAddClinicMoves(data, [cedar], cache).map(m => m.date), ['2026-09-14']);
    assert.equal(core.erpAddClinicMoves(data, [cedar, { id: 'p3', name: 'Al-Noor Clinic', rep: 'Renova', doctors: [] }], cache).length, 2);
    // an account linked BY HAND to the returning clinic's own id counts at no clinic while it is missing, at the clinic once back
    const linked = { clinics, erpMap: { 'QRS TUV Trading Co': 'p4' }, erpSales: { periods: [{ id: 'q', from: '2026-09-01', to: '2026-09-30', repMap: { 'Mariam Sample': 'Mariam' },
      rows: [row('2026-09-14', 'S9', 'QRS TUV Trading Co', 40, 'Mariam Sample')] }] } };
    assert.deepEqual(core.erpAddClinicMoves(linked, [{ id: 'p4', name: 'Totally Different Name', rep: 'Renova', doctors: [] }]).map(m => [m.customer, m.from, m.to]), [['QRS TUV Trading Co', 'Mariam', 'Renova']]);
  });
  test('lostDoctors: who the visits met and the clinic no longer lists, deleted ones left out, newest first', () => {
    const clinics = [{ id: 'c1', name: 'Basma', doctors: [{ id: 'dA', name: 'Dr. Amal' }] }, { id: 'c2', name: 'Blue', doctors: [] }];
    const visits = [
      { id: 'v1', clinicId: 'c1', date: '2026-08-10', rep: 'Renova', doctorId: 'dB', doctorIds: ['dB'], notes: ' liked it ' },
      { id: 'v2', clinicId: 'c1', date: '2026-09-02', rep: 'Renova', doctorIds: ['dA', 'dB', 'dC'] },
      { id: 'v3', clinicId: 'c1', date: '2026-08-20', doctorIds: ['dD'] },                    // dD was deleted in the app
      { id: 'v4', clinicId: 'gone', date: '2026-08-20', doctorIds: ['dZ'] },                  // not a listed clinic
      { id: 'v5', clinicId: 'c2', date: '2026-07-01', doctorIds: ['dE'], doctorNames: { dE: 'Dr. Eman' } }, null];
    const r = core.lostDoctors(clinics, visits, new Set(['c1|dD']));
    assert.deepEqual(Object.keys(r).sort(), ['c1', 'c2']);
    assert.deepEqual(r.c1.map(e => [e.id, e.visits.map(v => v.id).join(',')]), [['dB', 'v2,v1'], ['dC', 'v2']]);
    assert.equal(r.c1[0].visits[1].notes, 'liked it');
    assert.equal(r.c2[0].name, 'Dr. Eman');
    assert.deepEqual(Object.keys(core.lostDoctors(clinics, visits, { 'c1|dD': 1, 'c1|dB': 1, 'c1|dC': 1, 'c2|dE': 1 })), []);
    // a doctor named only on a prescription line of the visit is lost too
    const rxOnly = core.lostDoctors([{ id: 'c3', doctors: [] }], [{ id: 'v9', clinicId: 'c3', date: '2026-10-01', rx: [{ type: 't', name: 'T', qty: 2, doctorId: 'dR' }, { type: 't', name: 'T', qty: 1, doctorId: null }] }], null);
    assert.deepEqual((rxOnly.c3 || []).map(e => e.id), ['dR']);
  });
});

// ---------- full backup to this device (v120): what the cloud holds, and the file ----------
describe('full backup: inventory, file, integrity', () => {
  const J = JSON.stringify;
  const crypto = require('crypto');
  const nodeSha = s => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
  const team = () => ({
    visits: { value: J([{ id: 'v1' }, { id: 'v2' }, { id: 'vMoved' }]), updated: 1000 },
    'visitsArch:2026-09': { value: J([{ id: 'v3' }, { id: 'vMoved' }]), updated: 900 },   // a visit in two documents for a moment
    'visitsArch:2026-08': { value: J([{ id: 'v4' }, { date: '2026-08-02' }, null]), updated: 800 }, // an old visit with no id still counts; a null is nothing
    visitsIndex: { value: J({ months: { '2026-08': { n: 2, rev: 1 }, '2026-09': { n: 2, rev: 2 }, '2026-07': { n: 1, rev: 1 } }, v: 1 }), updated: 1000 },
    clinics: { value: J([{ id: 'c1', doctors: [{ id: 'd1' }, { id: 'd2' }] }, { id: 'c2', doctors: [] }, { id: 'c3' }]), updated: 2000 },
    tasks: { value: J([{ id: 't1' }]), updated: 10 }, events: { value: J([]), updated: 11 },
    dayPlans: { value: J({ '2026-11-10': { Mariam: [{ id: 'c1' }], Renova: [{ id: 'c2' }] }, '2026-11-11': { Mariam: [] } }), updated: 12 },
    erpSales: { value: J({ periods: [
      { id: 'p1', rev: 2, rowsRef: { key: 'erpRows:p1:2', chunks: 2, count: 3 } },
      { id: 'p2', rev: 1, rowsRef: { key: 'erpRows:p2:1', chunks: 1, count: 5 } },   // its one chunk is not in the cloud
      { id: 'old', rows: [['2026-07-01'], ['2026-07-02']] }] }), updated: 3000 },     // legacy: lines kept in the index
    'erpRows:p1:2:0': { value: J([['a'], ['b']]), updated: 3000 }, 'erpRows:p1:2:1': { value: J([['c']]), updated: 3000 },
    'erpRows:p1:1:0': { value: J([['x']]), updated: 5 },                             // the replaced version, kept a week
    erpMap: { value: J({ 'Acct A': 'c1', 'Acct B': '@ignore' }), updated: 13 },
    targets: { value: J({ Mariam: { month: '2026-11' }, Renova: { month: '2026-11' }, _history: { '2026-09': {}, '2026-10': {} } }), updated: 14 },
    staff: { value: J([{ name: 'Mariam' }, { name: 'Renova' }, { name: 'Dr. Ghaith' }]), updated: 15 },
    products: { value: J([{ id: 'p' }]), updated: 16 },
    rxTypes: { value: J({ rev: 3, types: [{ id: 'a' }, { id: 'b' }] }), updated: 17 },
    benchmarks: { value: J({ kpi: {} }), updated: 18 },
    recycleBin: { value: J({ clinics: [{ id: 'z' }], products: [], visits: [{ id: 'y' }, { id: 'w' }] }), updated: 19 },
    tombs: { value: J({ clinics: { z: 1 }, visits: { y: 2, w: 3 } }), updated: 20 },
    'photo:1': { value: 'data:image/jpeg;base64,AAAA', updated: 21 }, 'photo:2': { value: 'data:image/jpeg;base64,BBBB', updated: 22 },
    repairLog: { value: J([{}]), updated: 23 }, mailLog: { value: J({ last: {}, history: [{}, {}] }), updated: 24 }, erpMapLog: { value: J([{}, {}, {}]), updated: 25 },
    chat: { value: J([{ id: 1 }]), updated: 26 }, memories: { value: J([{ id: 'm' }, { id: 'n' }]), updated: 27 },
    categoryGuides: { value: J({ Tepe: {}, Waterpik: {} }), updated: 28 }, erpNotes: { value: J({ c1: 'x' }), updated: 29 },
    'snap_2026-11-10': { value: J({ clinics: [{ id: 'c1' }], products: [], visits: [{ id: 'v1' }], tasks: [] }), updated: 30 },
    'snap_2026-11-09': { value: J({ clinics: [{ id: 'c1' }, { id: 'c2' }], visits: [] }), updated: 31 },
    someNewDoc: { value: J({ a: 1 }), updated: null },
  });
  const by = inv => Object.fromEntries(inv.sets.map(s => [s.id === 'other' ? 'other:' + s.key : s.id, s]));
  const meta = { app: 'v120', project: 'test-project', takenAt: '2026-11-11T10:00:00.000Z', takenBy: 'Dr. Ghaith' };

  test('counts what a person would count, per data set — the daily backups included', () => {
    const s = by(core.cloudInventory(team()));
    assert.equal(s.visits.records, 6, 'live + archives, a visit in two documents counted once, one without an id still counted');
    assert.deepEqual([s.visits.docs, s.visits.extra.archivedMonths, s.visits.daily], [4, 2, 'month']);
    assert.deepEqual(s.visits.extra.missingMonths, ['2026-07'], 'a month the index lists whose document is not in the cloud is named');
    assert.deepEqual([s.clinics.records, s.doctors.records, s.doctors.docs, s.doctors.inside], [3, 2, 0, 'clinics']);
    assert.equal(s.dayPlans.records, 3, 'one plan per person per day');
    assert.deepEqual([s.erpSales.records, s.erpSales.extra], [3, { lines: 5, missingChunks: 1, staleChunks: 1 }],
      'files from the index; lines actually present in the chunks it points to, plus legacy inline lines; a chunk it points to that is gone is reported');
    assert.equal(s.erpSales.daily, 'list');
    assert.deepEqual([s.targets.records, s.targets.extra.pastMonths], [2, 2], 'people with a target, not the history key');
    assert.deepEqual([s.erpMap.records, s.staff.records, s.rxTypes.records, s.recycleBin.records, s.tombs.records, s.photos.records, s.logs.records, s.chat.records, s.memories.records, s.categoryGuides.records, s.erpNotes.records],
      [2, 3, 2, 3, 3, 2, 6, 1, 2, 2, 1]);
    assert.deepEqual([s.snapshots.records, s.snapshots.extra, s.snapshots.daily, s.snapshots.docs], [2, { newest: '2026-11-10', oldest: '2026-11-09' }, 'self', 2]);
    assert.equal(s.benchmarks.records, null, 'settings: nothing to count, no number invented');
    assert.equal(s['other:someNewDoc'].docs, 1, 'a document no set claims is still listed, by name');
    assert.equal(s.events.records, 0);
  });
  test('the delete log as v123 writes it: only its lists\' deletes are counted — never its revivals (revived) or its revision (rev) (v123 round 3)', () => {
    const log = { tasks: { a: 1, b: 2 }, visits: { c: 3, d: 4 }, clinics: {}, events: {}, dayPlans: {}, doctors: {},
      revived: { tasks: { e: 5 }, clinics: { f: 6 }, visits: { g: 7 } }, rev: 123 };
    const s = by(core.cloudInventory({ tombs: { value: J(log), updated: 1 } }));
    assert.equal(s.tombs.records, 4, 'a log with 4 deletes (and 3 revivals) counts 4');
    const s2 = by(core.cloudInventory({ tombs: { value: J({ doctors: { 'c1|d1': 1 }, tasks: { t: 2 }, revived: {}, rev: 123 }), updated: 1 } }));
    assert.equal(s2.tombs.records, 2, 'doctor removals are deletes too');
  });
  test('every document belongs to exactly one line; totals add up', () => {
    const docs = team(), inv = core.cloudInventory(docs);
    assert.equal(inv.docs, Object.keys(docs).length, 'the daily backups are part of it');
    assert.equal(inv.sets.reduce((n, x) => n + x.docs, 0), inv.docs);
    assert.equal(inv.sets.reduce((n, x) => n + x.bytes, 0), inv.bytes);
    assert.equal(by(inv).clinics.updated, 2000);
    assert.equal(by(inv).visits.updated, 1000, 'the newest change of the set');
  });
  test('size is UTF-8 bytes as stored — as TextEncoder and Buffer write them, a lone surrogate included', () => {
    assert.equal(core.cloudInventory({ staff: { value: '["مريم"]', updated: 1 } }).bytes, 4 + 8);
    // a lone high surrogate followed by a non-ASCII letter: U+FFFD (3) + é (2) — the cherry-picked count said 4
    for(const s of ['\ud800é', '\ud800中', '\udc00a', 'a\ud800', '🦷', 'مريم 🦷 x', '\ud800𐀀'])
      assert.equal(core.utf8Len(s), Buffer.byteLength(s, 'utf8'), J(s));
    for(const s of ['', 'abc', 'مريم 🦷', '\ud800é', 'x\udfff'])
      assert.deepEqual(Buffer.from(core.utf8Bytes(s)), Buffer.from(s, 'utf8'), J(s));
  });
  test('sha256Hex is SHA-256 of the UTF-8 bytes (checked against Node for every padding length and mixed scripts)', () => {
    for(let n = 0; n <= 130; n++){ const s = 'a'.repeat(n); assert.equal(core.sha256Hex(s), nodeSha(s), 'length ' + n); }
    for(const s of ['مريم — رانوفا', '🦷🪥', '\ud800é', 'x'.repeat(70000) + 'ي'])
      assert.equal(core.sha256Hex(s), nodeSha(s));
    assert.equal(core.sha256Hex(new Uint8Array([1, 2, 3])), crypto.createHash('sha256').update(Buffer.from([1, 2, 3])).digest('hex'));
    assert.equal(core.sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'the FIPS 180-4 test vector');
  });
  test('a document that does not read as its data gives no figure, and says which one', () => {
    const docs = team(); docs['visitsArch:2026-08'] = { value: '[{"id":', updated: 1 };
    const s = by(core.cloudInventory(docs));
    assert.equal(s.visits.records, null);
    assert.deepEqual(s.visits.unreadable, ['visitsArch:2026-08']);
    assert.equal(s.clinics.records, 3, 'the other sets are unaffected');
    const bad = by(core.cloudInventory(Object.assign(team(), { 'erpRows:p1:2:1': { value: 'oops', updated: 1 } })));
    assert.equal(bad.erpSales.extra.lines, null, 'a chunk the index needs that does not read: no line count');
  });
  test('an empty cloud gives no lines', () => {
    assert.deepEqual(core.cloudInventory({}), { sets: [], docs: 0, bytes: 0 });
  });
  test('the file holds every document — the daily backups too — each value exactly as stored, with a manifest and one integrity code', () => {
    const docs = team();
    const f = core.fullBackupFile(docs, meta);
    assert.deepEqual([f.kind, f.format, f.app, f.project, f.takenAt, f.takenBy], ['ultramed-full-backup', 2, 'v120', 'test-project', '2026-11-11T10:00:00.000Z', 'Dr. Ghaith']);
    const keys = Object.keys(docs).sort();
    assert.deepEqual(Object.keys(f.data).sort(), keys);
    keys.forEach(k => { assert.equal(f.data[k].value, docs[k].value, k); assert.equal(f.data[k].updated, docs[k].updated, k); });
    assert.equal(f.manifest.documents, keys.length);
    assert.equal(f.manifest.bytes, keys.reduce((n, k) => n + Buffer.byteLength(docs[k].value, 'utf8'), 0));
    assert.deepEqual(f.manifest.parts.map(p => p.key), keys, 'one part per document, by name');
    f.manifest.parts.forEach(p => { assert.equal(p.sha256, nodeSha(docs[p.key].value), p.key); assert.equal(p.bytes, Buffer.byteLength(docs[p.key].value, 'utf8')); });
    const part = k => f.manifest.parts.find(p => p.key === k);
    assert.deepEqual([part('clinics').counts, part('erpRows:p1:2:0').counts, part('visits').counts, part('snap_2026-11-10').counts, part('photo:1').counts, part('benchmarks').counts, part('someNewDoc').set],
      [{ clinics: 3, doctors: 2 }, { lines: 2 }, { visits: 3 }, { clinics: 1, products: 0, visits: 1, tasks: 0 }, { photos: 1 }, {}, 'other']);
    assert.equal(f.integrity.sha256, nodeSha(core.backupCanonical(f)));
    assert.ok(f.inventory.some(x => x.set === 'erpSales' && x.records === 3 && x.extra.lines === 5));
    assert.ok(f.inventory.some(x => x.set === 'snapshots' && x.records === 2));
    assert.deepEqual(f.pending, {});
    const back = JSON.parse(J(f));   // it survives the trip through a file
    keys.forEach(k => assert.equal(back.data[k].value, docs[k].value, k));
    const v = core.verifyBackupFile(back, nodeSha);
    assert.equal(v.ok, true, v.problems.join('; '));
    assert.equal(v.documents, keys.length);
  });
  test('the phone\'s streaming writer gives the same file, skips a key read twice, and refuses a value that is not text', () => {
    const docs = team(), b = core.backupBuilder(meta);
    let text = b.head();
    Object.keys(docs).sort().forEach(k => { text += b.addDoc(k, docs[k].value, docs[k].updated, nodeSha(docs[k].value)); });
    assert.equal(b.addDoc('clinics', docs.clinics.value, 1, 'x'), '', 'the same key again adds nothing');
    assert.throws(() => b.addDoc('weird', { a: 1 }, null, 'x'), /not stored as text/);
    text += b.pendingStart();
    text += b.tail(nodeSha(b.canonical()));
    assert.deepEqual(JSON.parse(text), core.fullBackupFile(docs, meta));
  });
  test('this phone\'s unsent changes are kept apart (pending), counted and checked', () => {
    const docs = team();
    const f = core.fullBackupFile(docs, meta, { tasks: { value: J([{ id: 't1' }, { id: 't9' }]), from: 'um_mirror:tasks' }, visits: { value: null, from: null } });
    assert.deepEqual(Object.keys(f.pending).sort(), ['tasks', 'visits']);
    assert.equal(f.pending.tasks.value, J([{ id: 't1' }, { id: 't9' }]));
    assert.equal(f.data.tasks.value, docs.tasks.value, 'the cloud copy stays the cloud\'s');
    assert.deepEqual(f.manifest.pending.map(p => [p.key, p.from, p.sha256 && p.sha256.length]), [['tasks', 'um_mirror:tasks', 64], ['visits', null, null]]);
    assert.equal(core.verifyBackupFile(f, nodeSha).ok, true);
    const t = JSON.parse(J(f)); t.pending.tasks.value = J([{ id: 't1' }]);
    assert.match(core.verifyBackupFile(t, nodeSha).problems.join('\n'), /pending tasks: sha256/);
  });
  test('verify catches every change: a value, a missing or added part, a count, the header, the code, the inventory', () => {
    const f = core.fullBackupFile(team(), meta);
    const v = mut => { const x = JSON.parse(J(f)); mut(x); return core.verifyBackupFile(x, nodeSha).problems.join('\n'); };
    assert.match(v(x => { x.data.clinics.value = x.data.clinics.value.replace('c1', 'c9'); }), /clinics: sha256 does not match/);
    assert.match(v(x => { delete x.data['erpRows:p1:2:1']; }), /erpRows:p1:2:1: in the manifest, missing from the data/);
    assert.match(v(x => { x.data.extra = { value: '1', updated: null }; }), /extra: in the data, not in the manifest/);
    assert.match(v(x => { x.manifest.parts.find(p => p.key === 'clinics').counts.clinics = 4; }), /clinics: the record counts in the manifest do not match|integrity sha256 does not match/);
    assert.match(v(x => { x.takenBy = 'Someone'; }), /integrity sha256 does not match/);
    assert.match(v(x => { x.integrity.sha256 = '0'.repeat(64); }), /integrity sha256 does not match/);
    assert.match(v(x => { delete x.integrity; }), /no integrity code/);
    assert.match(v(x => { x.inventory.find(s => s.set === 'visits').records = 7; }), /inventory: "visits"/);
    assert.match(v(x => { x.data.visits.updated = 5; }), /visits: the time it was last written changed/);
    assert.equal(core.verifyBackupFile({ kind: 'something else' }).ok, false);
    const old = core.verifyBackupFile({ kind: 'ultramed-full-backup', format: 1, data: { clinics: { value: '[1]', updated: null } } });
    assert.equal(old.ok, false);
    assert.match(old.problems[0], /format 1/);
    assert.equal(old.documents, 1, 'a format-1 file is still counted');
  });
  test('odd document names are kept as names, never as object properties of the prototype', () => {
    const raw = JSON.parse('{"__proto__":{"value":"\\"x\\"","updated":1},"constructor":{"value":"\\"y\\"","updated":2}}');
    const f = core.fullBackupFile(raw, {});
    const back = JSON.parse(J(f));
    assert.equal(back.manifest.documents, 2);
    assert.equal(Object.prototype.hasOwnProperty.call(back.data, '__proto__'), true);
    assert.equal(back.data.constructor.value, '"y"');
    assert.equal(core.cloudInventory(raw).docs, 2);
    assert.equal(core.verifyBackupFile(back, nodeSha).ok, true);
  });
  test('the read plan covers every possible key exactly once, the single documents before the families', () => {
    const ranges = core.backupRanges();
    const inR = (k, r) => (r.from == null || k >= r.from) && (r.to == null || k < r.to);
    const sample = Object.keys(team()).concat(['', 'a', 'zzz', 'erpRows:', 'erpRows:', 'erpRows:\u{1F600}', 'photo:', 'photo:x', 'snap_', 'snap_￿', 'visitsArch:', 'visitsArch:9999-99', 'visitsIndex', '￿', 'erpRowsX', 'snap', 'photo']);
    sample.forEach(k => assert.equal(ranges.filter(r => inR(k, r)).length, 1, 'key ' + J(k)));
    const firstFamily = ranges.findIndex(r => r.prefix);
    assert.ok(firstFamily > 0 && ranges.slice(firstFamily).every(r => r.prefix), 'single documents first');
    assert.deepEqual(ranges.filter(r => r.prefix).map(r => r.prefix), ['visitsArch:', 'erpRows:', 'photo:', 'snap_'], 'the daily backups last');
    const where = k => ranges.find(r => inR(k, r));
    assert.ok(where('clinics').keys.includes('clinics') && where('chat').keys.includes('chat'), 'a range of single documents lists the app\'s documents in it');
    assert.ok(where('erpSales').keys.includes('erpSales') && where('visitsIndex').keys.includes('visitsIndex'));
    assert.ok(ranges.every(r => r.page >= 1 && r.page <= 20));
    assert.deepEqual(core.backupReadOrder(['snap_1', 'erpRows:a:1:0', 'clinics', 'photo:p', 'visitsArch:2026-01', 'erpSales', 'clinics', 'zz']),
      ['clinics', 'erpSales', 'zz', 'visitsArch:2026-01', 'erpRows:a:1:0', 'photo:p', 'snap_1']);
    assert.deepEqual([core.backupPartLabel('erpRows:p:1:0'), core.backupPartLabel('staff'), core.backupPartLabel('snap_2026-11-01'), core.backupPartLabel('nope')],
      ['Lines of the sales files', 'Team list', 'Daily backups', null]);
  });
  // The owner's list (every state key the app uses) checked against the app's
  // own code: every key it reads or writes in the cloud must belong to a data
  // set, so a new kind of record cannot slip into the file unnamed.
  test('every cloud key the app\'s code uses belongs to a data set of the backup', () => {
    const fs = require('fs'), path = require('path');
    const dir = path.join(__dirname, '..', 'www', 'js', 'app');
    const src = fs.readdirSync(dir).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n')
      + fs.readFileSync(path.join(__dirname, '..', 'scripts', 'daily-report', 'report.js'), 'utf8');
    const keys = new Set(), prefixes = new Set();
    const add = (k, rest) => { if(/^\s*\+/.test(rest || '')) prefixes.add(k); else keys.add(k); };
    let m;
    const callRe = /(?:storage\.(?:get|set|update|delete|list)|persist|persistFor|persistTeam|storageUpdate|cloudGet)\(\s*'([^']+)'(\s*\+)?/g;
    while((m = callRe.exec(src))) add(m[1], m[2]);
    const writeRe = /writeDoc\(idToken,\s*'([^']+)'/g;   // the daily e-mail run writes its own log
    while((m = writeRe.exec(src))) keys.add(m[1]);
    const persistMap = src.match(/const map = \{(clinics, products, visits[^}]*)\}/);
    assert.ok(persistMap, 'persist()\'s key map is where the test expects it');
    persistMap[1].split(',').map(x => x.split(':')[0].trim()).filter(Boolean).forEach(k => keys.add(k));
    const teamMap = src.match(/const map=\{(chat:[^}]*)\}/);
    assert.ok(teamMap, 'persistTeam()\'s key map is where the test expects it');
    teamMap[1].split(',').map(x => x.split(':')[0].trim()).forEach(k => keys.add(k));
    (src.match(/readDocs\(idToken, \[([^\]]*)\]/g) || []).forEach(l => (l.match(/'([^']+)'/g) || []).forEach(q => keys.add(q.slice(1, -1))));
    prefixes.add(core.VISITS_ARCH_PREFIX); prefixes.add(core.erpRowsKey({ id: 'ID', rev: 1 }).split('ID')[0]);   // the chunk documents' family, as core names them
    const LOCAL_ONLY = ['currentUser'];   // the sign-in on a phone without the cloud (03-gate.js) — never a cloud document
    const unclaimed = [...keys].filter(k => !LOCAL_ONLY.includes(k) && core.backupSetOf(k) === 'other')
      .concat([...prefixes].filter(p => core.backupSetOf(p + 'x') === 'other').map(p => p + '…'));
    assert.deepEqual(unclaimed, [], 'keys the app stores that no data set of the backup claims');
    ['clinics', 'visits', 'visitsIndex', 'tasks', 'dayPlans', 'events', 'staff', 'targets', 'products', 'recycleBin', 'tombs', 'benchmarks', 'erpSales', 'erpMap', 'erpMapLog',
     'erpNotes', 'rxTypes', 'categoryGuides', 'mailLog', 'chat', 'memories'].forEach(k => assert.ok(keys.has(k), 'the scan found ' + k));
    // v121 no longer writes repairLog (no repairs at start); the documents the earlier versions wrote stay in the backup's 'logs' set
    assert.equal(core.backupSetOf('repairLog'), 'logs');
    ['snap_', 'photo:', 'visitsArch:', 'erpRows:'].forEach(p => assert.ok(prefixes.has(p), 'the scan found the family ' + p));
  });
});

// ---------- three-way merge of shared records (v121) ----------
describe('merge3Record', () => {
  const base = { id: 'c1', rep: 'Mariam', notes: '', lastVisit: null, cls: 'A' };
  test('a field changed only in the cloud takes the cloud value; one changed only here keeps this phone\'s', () => {
    const local = Object.assign({}, base, { lastVisit: '2026-09-21' });
    const cloud = Object.assign({}, base, { rep: 'Renova', notes: 'supervisor' });
    const r = core.merge3Record(local, cloud, base);
    assert.equal(r.fromCloud, true);
    assert.deepEqual(r.value, { id: 'c1', rep: 'Renova', notes: 'supervisor', lastVisit: '2026-09-21', cls: 'A' });
  });
  test('a field changed on both sides keeps this phone\'s value (the newest save), unless a field merger is given', () => {
    const local = Object.assign({}, base, { cls: 'B' }), cloud = Object.assign({}, base, { cls: 'C' });
    assert.equal(core.merge3Record(local, cloud, base).value.cls, 'B');
    assert.equal(core.merge3Record(local, cloud, base, { cls: (L, C) => L + C }).value.cls, 'BC');
  });
  test('nothing changed in the cloud, or no base at all: this phone\'s own object, untouched', () => {
    const local = Object.assign({}, base, { cls: 'B' });
    const same = core.merge3Record(local, Object.assign({}, base), base);
    assert.equal(same.fromCloud, false); assert.equal(same.value, local);
    const nob = core.merge3Record(local, Object.assign({}, base, { rep: 'Renova' }), null);
    assert.equal(nob.fromCloud, false); assert.equal(nob.value, local);
  });
  test('a field the cloud added or removed follows the cloud when this phone left it alone; a field removed here stays removed', () => {
    const cloud = Object.assign({}, base, { shared: true }); delete cloud.notes;
    const local = Object.assign({}, base); delete local.cls;
    const r = core.merge3Record(local, cloud, base);
    assert.deepEqual(r.value, { id: 'c1', rep: 'Mariam', lastVisit: null, shared: true });
  });
  test('inputs are never mutated', () => {
    const local = Object.assign({}, base, { lastVisit: '2026-09-21' }), cloud = Object.assign({}, base, { rep: 'Renova' });
    const l0 = JSON.stringify(local), c0 = JSON.stringify(cloud), b0 = JSON.stringify(base);
    core.merge3Record(local, cloud, base);
    assert.equal(JSON.stringify(local), l0); assert.equal(JSON.stringify(cloud), c0); assert.equal(JSON.stringify(base), b0);
  });
});
describe('mergeDoctorLists3', () => {
  // v123 (the owner's rule of 12 Nov: no automatic merges): until v122 the
  // second "Lina" was collapsed into the first here, on every phone, by itself.
  test('each doctor merges field by field; a doctor added on either side is kept — two records of one name both stay, never collapsed', () => {
    const base = [{ id: 'd1', name: 'Dr. Ahmed', phone: '' }];
    const local = [{ id: 'd1', name: 'Dr. Ahmed', phone: '', title: 'Endodontist' }, { id: 'd5', name: 'Dr. Lina' }];
    const cloud = [{ id: 'd1', name: 'Dr. Ahmed', phone: '+965 2222' }, { id: 'd9', name: 'Dr. Zain' }, { id: 'd7', name: 'DR LINA', stage: 'warm' }];
    const m = core.mergeDoctorLists3(local, cloud, base);
    assert.deepEqual(m.doctors.map(d => d.id), ['d1', 'd5', 'd9', 'd7']);
    assert.deepEqual(m.doctors[0], { id: 'd1', name: 'Dr. Ahmed', phone: '+965 2222', title: 'Endodontist' });
    assert.deepEqual(m.doctors[3], { id: 'd7', name: 'DR LINA', stage: 'warm' }, 'the second record keeps everything it held');
    assert.deepEqual(m.remap, {});
  });
});
describe('doctors: kept apart until the supervisor merges them by tap (v123)', () => {
  test('unionDoctorsById: what either side added is kept, by id only — two of one name both stay', () => {
    const m = core.unionDoctorsById([{ id: 'a', name: 'Dr. Ahmed', phone: '111' }], [{ id: 'a', name: 'Dr. Ahmed' }, { id: 'z', name: 'Dr. Zain' }, { id: 'q', name: 'DR AHMED', phone: '222' }]);
    assert.deepEqual(m.doctors.map(d => d.id), ['a', 'z', 'q']);
    assert.equal(m.doctors[0].phone, '111');
    assert.deepEqual(m.remap, {});
  });
  test('possibleDuplicateDoctors: groups of one name per clinic; a group marked "different people" is not offered again', () => {
    const clinics = [
      { id: 'c1', doctors: [{ id: 'd1', name: 'Dr. Ahmad' }, { id: 'd2', name: 'ahmad' }, { id: 'd3', name: 'Dr. Sara' }, { id: 'd4', name: 'د. نور' }, { id: 'd5', name: 'نور' }] },
      { id: 'c2', doctors: [{ id: 'e1', name: 'Dr. Ahmad' }] },                         // one record: nothing to offer
      { id: 'c3', doctors: [{ id: 'f1', name: 'Dr. Ali' }, { id: 'f2', name: 'Ali' }], distinctDoctors: ['f1|f2'] },
      { id: 'c4', doctors: [{ id: 'g1', name: 'Dr. Omar' }, { id: 'g2', name: 'omar' }, { id: 'g3', name: 'OMAR.' }], distinctDoctors: ['g1|g2'] },
    ];
    const g = core.possibleDuplicateDoctors(clinics);
    assert.deepEqual(g.map(x => [x.clinicId, x.doctors.map(d => d.id)]), [['c1', ['d1', 'd2']], ['c1', ['d4', 'd5']], ['c4', ['g1', 'g2', 'g3']]]);
    assert.equal(core.distinctPair('g2', 'g1'), 'g1|g2');
  });
  test('mergeDoctorPair: the kept record takes every field the other held; a different value goes into the notes; handovers join; nothing is mutated', () => {
    const keep = { id: 'd1', name: 'Dr. Ahmad', phone: '111', title: '', notes: 'mornings', handovers: [{ id: 'h1', what: 'pad' }] };
    const drop = { id: 'd2', name: 'Ahmad', phone: '222', title: 'Orthodontist', stage: 'warm', role: 'owner', notes: 'likes TePe', handovers: [{ id: 'h2', what: 'sample' }, { id: 'h1', what: 'pad' }] };
    const k0 = JSON.stringify(keep), d0 = JSON.stringify(drop);
    const r = core.mergeDoctorPair(keep, drop);
    assert.equal(r.doctor.id, 'd1'); assert.equal(r.doctor.name, 'Dr. Ahmad');
    assert.equal(r.doctor.phone, '111'); assert.equal(r.doctor.title, 'Orthodontist'); assert.equal(r.doctor.stage, 'warm'); assert.equal(r.doctor.role, 'owner');
    assert.deepEqual(r.conflicts, ['phone']);
    assert.match(r.doctor.notes, /mornings/); assert.match(r.doctor.notes, /likes TePe/); assert.match(r.doctor.notes, /Also recorded: phone 222/); assert.match(r.doctor.notes, /Also written as: Ahmad/);
    assert.deepEqual(r.doctor.handovers.map(h => h.id), ['h1', 'h2']);
    assert.equal(JSON.stringify(keep), k0); assert.equal(JSON.stringify(drop), d0);
  });
});
describe('documents the cloud cannot store (v123)', () => {
  test('fitsBytes counts UTF-8 bytes, not characters (Arabic is two bytes a letter)', () => {
    assert.equal(core.fitsBytes('x'.repeat(1000), 1000), true);
    assert.equal(core.fitsBytes('x'.repeat(1001), 1000), false);
    assert.equal(core.fitsBytes('ع'.repeat(600), 1000), false, '600 Arabic letters are 1200 bytes');
    assert.equal(core.fitsBytes('ع'.repeat(500), 1000), true);
    assert.equal(core.fitsBytes('', 0), true);
  });
  test('snapshotPayload: under the line the backup is whole; above it the visits keep their photo ids and marks without the previews; still over the limit it says so', () => {
    const v = (id, n) => ({ id, date: '2026-11-10', photos: [{ id: 'p' + id, thumb: 'data:image/jpeg;base64,' + 'A'.repeat(n), pending: true, dev: 'D1' }] });
    const small = core.snapshotPayload({ clinics: [], visits: [v('1', 100)] }, { slimAt: 5000, max: 8000 });
    assert.equal(small.slimmed, 0); assert.equal(small.tooLarge, false); assert.match(small.str, /base64/);
    const big = core.snapshotPayload({ clinics: [{ id: 'c1' }], visits: [v('1', 3000), v('2', 3000), { id: '3', date: '2026-11-11' }] }, { slimAt: 5000, max: 8000 });
    const doc = JSON.parse(big.str);
    assert.equal(big.slimmed, 2); assert.equal(big.tooLarge, false);
    assert.deepEqual(doc.visits.map(x => x.id), ['1', '2', '3']);
    assert.deepEqual(doc.visits[0].photos, [{ id: 'p1', pending: true, dev: 'D1' }]);
    assert.deepEqual(doc.slim, { photos: 2 }); assert.deepEqual(doc.clinics, [{ id: 'c1' }]);
    assert.equal(big.bytes, Buffer.byteLength(big.str, 'utf8'));
    const huge = core.snapshotPayload({ clinics: Array.from({ length: 50 }, (_, i) => ({ id: 'c' + i, notes: 'n'.repeat(500) })), visits: [] }, { slimAt: 5000, max: 8000 });
    assert.equal(huge.tooLarge, true);
  });
  test('fillSnapThumbs: a restored visit\'s photo without a preview takes the one this phone holds under the same id; nothing else changes', () => {
    const snap = [{ id: 'v1', photos: [{ id: 'p1' }, { id: 'p2', thumb: 'T2' }, { id: 'p9' }] }, { id: 'v2' }];
    const now = [{ id: 'v1', photos: [{ id: 'p1', thumb: 'T1' }, { id: 'p2', thumb: 'NEW2' }] }, { id: 'v5', photos: [{ id: 'p9', thumb: 'T9' }] }];
    const s0 = JSON.stringify(snap);
    const r = core.fillSnapThumbs(snap, now);
    assert.equal(r.filled, 2);
    assert.deepEqual(r.visits[0].photos, [{ id: 'p1', thumb: 'T1' }, { id: 'p2', thumb: 'T2' }, { id: 'p9', thumb: 'T9' }]);
    assert.equal(r.visits[1], snap[1]);
    assert.equal(JSON.stringify(snap), s0);
  });
  test('trimTeamThumbs: the oldest photo previews are left out until the list fits — every entry stays, and its photo id', () => {
    const list = [3, 1, 2].map(i => ({ id: 'm' + i, ts: i, who: 'Mariam', cap: 'c' + i, thumb: 'data:' + 'Z'.repeat(400) }));
    list.push({ id: 't1', ts: 0, who: 'Renova', text: 'no photo' });
    const fit = core.trimTeamThumbs(list, 100000);
    assert.equal(fit.dropped, 0); assert.equal(fit.fits, true); assert.equal(fit.list.length, 4);
    const r = core.trimTeamThumbs(list, JSON.stringify(list).length - 500);
    assert.equal(r.fits, true); assert.equal(r.dropped, 2);
    assert.deepEqual(r.list.map(x => x.id), ['m3', 'm1', 'm2', 't1']);
    assert.deepEqual(r.list.map(x => !!x.thumb), [true, false, false, false]);
    assert.ok(r.list[1].noThumb && r.list[2].noThumb && r.list[1].cap === 'c1');
    assert.ok(list[1].thumb, 'the input is never changed');
    assert.equal(core.trimTeamThumbs(list, 50).fits, false);
  });
});

// ---------- v123: older copies never undo other people's edits ----------
describe('v123: three-way merges of the shared documents', () => {
  test('recycle bin: an entry added on either phone stays, one removed on either phone stays removed', () => {
    const base = { clinics: [{ id: 'a', _deletedAt: 1 }, { id: 'b', _deletedAt: 2 }], products: [], visits: [] };
    // this phone binned v1 and restored b; the other phone binned v2 and purged a
    const local = { clinics: [{ id: 'a', _deletedAt: 1 }], products: [], visits: [{ id: 'v1', _deletedAt: 5 }] };
    const cloud = { clinics: [{ id: 'b', _deletedAt: 2 }], products: [], visits: [{ id: 'v2', _deletedAt: 6 }] };
    const m = core.mergeRecycleBin3(local, cloud, base);
    assert.deepEqual(m.clinics, []);
    assert.deepEqual(m.visits.map(x => x.id), ['v1', 'v2']);
    // the plain union (v122) brought both back
    const u = core.mergeRecycleBin(cloud, local);
    assert.deepEqual(u.clinics.map(x => x.id).sort(), ['a', 'b']);
  });
  test('recycle bin: the same record deleted again is a new entry (the newest kept); no base → the union', () => {
    const base = { clinics: [{ id: 'a', _deletedAt: 1 }], products: [], visits: [] };
    const local = { clinics: [{ id: 'a', _deletedAt: 9 }], products: [], visits: [] };   // restored, then deleted again here
    const cloud = { clinics: [{ id: 'a', _deletedAt: 1 }], products: [], visits: [] };
    assert.deepEqual(core.mergeRecycleBin3(local, cloud, base).clinics.map(x => x.id + ':' + x._deletedAt), ['a:9']);
    const nb = core.mergeRecycleBin3({ clinics: [{ id: 'x', _deletedAt: 3 }] }, { clinics: [{ id: 'y', _deletedAt: 4 }] }, null);
    assert.deepEqual(nb.clinics.map(x => x.id).sort(), ['x', 'y']);
  });
  test('keyed document (ERP notes): each phone keeps its own note; a note removed here stays removed; data keys are own properties', () => {
    const base = { 'ret|1|A': { text: 'old' }, 'foc|2|B': { text: 'keep' } };
    const local = { 'ret|1|A': { text: 'mine' }, 'foc|2|B': { text: 'keep' } };       // edited ret here
    const cloud = { 'ret|1|A': { text: 'old' }, 'foc|2|B': { text: 'keep' }, 'ret|3|C': { text: 'theirs' } }; // added on the other phone
    assert.deepEqual(core.mergeKeyed3(local, cloud, base), { 'ret|1|A': { text: 'mine' }, 'foc|2|B': { text: 'keep' }, 'ret|3|C': { text: 'theirs' } });
    const del = core.mergeKeyed3({ 'ret|1|A': { text: 'old' } }, cloud, base);        // foc removed here
    assert.equal(del['foc|2|B'], undefined);
    assert.equal(del['ret|3|C'].text, 'theirs');
    const proto = core.mergeKeyed3(JSON.parse('{"__proto__": {"text": "x"}}'), {}, null);
    assert.ok(Object.prototype.hasOwnProperty.call(proto, '__proto__'));
    assert.equal(Object.getPrototypeOf(proto), Object.prototype);
    assert.deepEqual(core.mergeKeyed3({ a: 1 }, { a: 2, b: 3 }, null), { a: 1, b: 3 }); // no base: this phone's entries win
  });
  test('record fingerprint: stable for the same stored form, different for any change', () => {
    const v = { id: 'v1', notes: 'a', photos: [{ id: 'p1' }] };
    assert.equal(core.recordHash(v), core.recordHash(JSON.parse(JSON.stringify(v))));
    assert.notEqual(core.recordHash(v), core.recordHash(Object.assign({}, v, { notes: 'b' })));
    assert.match(core.recordHash(v), /^[0-9a-z]+$/);
  });
  test('a visit\'s photos when both phones changed them: additions on both sides kept, removals on both sides kept', () => {
    const base = [{ id: 'p1' }, { id: 'p2' }];
    const local = [{ id: 'p1' }, { id: 'p3', thumb: 'here' }];          // removed p2, added p3
    const cloud = [{ id: 'p2' }, { id: 'p4' }];                        // removed p1, added p4
    assert.deepEqual(core.mergePhotos3(local, cloud, base).map(p => p.id), ['p3', 'p4']);
    const r = core.merge3Record({ id: 'v', photos: local, notes: 'x' }, { id: 'v', photos: cloud, notes: 'y' }, { id: 'v', photos: base, notes: 'x' }, { photos: core.mergePhotos3 });
    assert.deepEqual(r.value.photos.map(p => p.id), ['p3', 'p4']);
    assert.equal(r.value.notes, 'y');
  });
  test('phone-copy restore: clinics missing now, and the fields that differ — nothing decided here', () => {
    const live = [{ id: 'c1', name: 'Dental 5', rep: 'Renova', cls: 'A', notes: '', doctors: [{ id: 'd1', name: 'Dr. A' }], lastVisit: '2026-09-20' },
                  { id: 'c2', name: 'Summit', rep: 'Mariam', cls: 'B', doctors: [] }];
    const copy = [{ id: 'c1', name: 'Dental 5', rep: 'Mariam', cls: 'A', doctors: [{ id: 'd1', name: 'Dr. A' }, { id: 'd2', name: 'Dr. B' }, { id: 'd3', name: 'Dr. C' }], lastVisit: '2026-08-01' },
                  { id: 'c2', name: 'Summit', rep: 'Mariam', cls: 'B', notes: null, doctors: [] },
                  { id: 'c3', name: 'Gone on purpose', rep: 'Mariam' }, { id: 'c4', name: 'Lost', rep: 'Renova' }];
    const d = core.deviceCopyDiff(live, copy, { tombIds: ['c3'], doctorTombs: ['c1|d3'] });
    assert.deepEqual(d.missing.map(m => m.id + ':' + m.deleted), ['c3:log', 'c4:null']);
    assert.equal(d.changed.length, 1);
    assert.deepEqual(d.changed[0].fields, [{ field: 'rep', now: 'Renova', copy: 'Mariam' }]);
    assert.deepEqual(d.changed[0].doctors.map(x => x.id), ['d2']);                       // Dr. C was removed on purpose
  });
});

describe('management dashboard (v123)', () => {
  // Synthetic files Jul–Oct (no real sales data). Today 8 Oct 2026, the
  // October file runs to 8 Oct. Mariam and Renova carry DSR targets; the
  // supervisor sells and has none.
  const M = 'Mariam', R = 'Renova', G = 'Dr. Ghaith', MS = 'Mariam Sample', RS = 'Ranova Sample', GS = 'Ghaith Al Sample';
  const reps = [M, R, G];
  const P = { i: ['Intensiv Ortho-Strips', 'Intensiv'], p: ['Sonicare 4300', 'Philips Sonicare'], t: ['TePe Interdental Brush', 'TePe'] };
  const row = (d, doc, cust, net, sm, k, qty) => [d, doc, 0, P[k][0], qty || 1, net, net, 0, sm, P[k][1], cust, 'Clinics', 0, ''];
  const ret = (d, doc, cust, net, sm, k, ref) => [d, doc, 1, P[k][0], -1, 0, net, -net, sm, P[k][1], cust, 'Clinics', 0, ref];
  const repMap = { [MS]: M, [RS]: R, [GS]: G };
  const FILES = {
    jul: ['2026-07-01', '2026-07-31', [row('2026-07-02', 'SINV7001', 'Amber Dental Clinic', 100, MS, 'i'), row('2026-07-05', 'SINV7002', 'Birch Dental Center', 200, MS, 'i'),
      row('2026-07-06', 'SINV7003', 'Dune Dental', 50, RS, 't'), row('2026-07-20', 'SINV7004', 'Birch Dental Center', 150, MS, 'p')]],
    aug: ['2026-08-01', '2026-08-31', [row('2026-08-03', 'SINV7101', 'Birch Dental Center', 180, MS, 'i'), row('2026-08-04', 'SINV7102', 'Amber Dental Clinic', 90, MS, 'p'),
      row('2026-08-06', 'SINV7103', 'Fern Dental Center', 60, RS, 't'), row('2026-08-25', 'SINV7104', 'Dune Dental', 40, RS, 'i')]],
    sep: ['2026-09-01', '2026-09-30', [row('2026-09-01', 'SINV7201', 'Birch Dental Center', 210, MS, 'i'), row('2026-09-03', 'SINV7202', 'Amber Dental Clinic', 120, MS, 'i', 2),
      row('2026-09-07', 'SINV7203', 'Dune Dental', 70, RS, 't'), row('2026-09-08', 'SINV7204', 'Harbor Dental Center', 300, GS, 'p'),
      row('2026-09-21', 'SINV7205', 'Amber Dental Clinic', 80, MS, 'p'), row('2026-09-22', 'SINV7206', 'My Fatoorah', 30, MS, 'p')]],
    oct: ['2026-10-01', '2026-10-08', [row('2026-10-01', 'SINV7301', 'Amber Dental Clinic', 150, MS, 'i', 3), row('2026-10-04', 'SINV7302', 'Birch Dental Center', 20, MS, 'i'),
      row('2026-10-05', 'SINV7303', 'Amber Dental Clinic', 60, MS, 'p'), row('2026-10-05', 'SINV7304', 'Dune Dental', 45, RS, 't'),
      row('2026-10-06', 'SINV7305', 'Ember Dental Center', 120, RS, 'i'), row('2026-10-06', 'SINV7306', 'Harbor Dental Center', 200, GS, 'p'),
      row('2026-10-07', 'SINV7307', 'My Fatoorah', 12, MS, 'p'), row('2026-10-07', 'SINV7308', 'Marketing Philips', 5, MS, 'p'),
      row('2026-10-07', 'SINV7309', 'Unknown Trading Co', 9, MS, 't'), ret('2026-10-08', 'SRET7310', 'Amber Dental Clinic', -25, MS, 'i', 'SINV7301')]] };
  const sales = () => ({ returnPolicy: 'origin', periods: Object.keys(FILES).map(id => ({ id, from: FILES[id][0], to: FILES[id][1], repMap, rows: FILES[id][2].map(r => r.slice()) })) });
  const CLINICS = [
    { id: 'm1', name: 'Amber Dental Clinic', rep: M, cls: 'A', nextFollowUp: '2026-10-05' }, { id: 'm2', name: 'Birch Dental Center', rep: M, cls: 'A' },
    { id: 'm3', name: 'Cobalt Smile Clinic', rep: M, cls: 'B', nextFollowUp: '2026-10-08' }, { id: 'm9', name: 'Closed Clinic', rep: M, cls: 'Closed', nextFollowUp: '2026-10-01' },
    { id: 'r1', name: 'Dune Dental', rep: R, cls: 'B' }, { id: 'r2', name: 'Ember Dental Center', rep: R, cls: 'A' },
    { id: 'r3', name: 'Fern Dental Center', rep: R, cls: 'A', nextFollowUp: '2026-10-02' }, { id: 'r4', name: 'Garnet Dental Center', rep: R, cls: 'C', nextFollowUp: '2026-10-20' },
    { id: 'g1', name: 'Harbor Dental Center', rep: G, cls: 'A' }];
  const TARGETS = { [M]: { revenue: 1000, month: '2026-10', brands: { Intensiv: 600, 'Philips Sonicare': 400 } }, [R]: { revenue: 800, month: '2026-10', brands: { Intensiv: 500, TePe: 300 } },
    _history: { '2026-09': { [M]: { revenue: 900, brands: { Intensiv: 500, 'Philips Sonicare': 400 } }, [R]: { revenue: 700 } }, '2026-08': { [M]: { revenue: 850 } } } };
  const VISITS = [
    { id: 'v1', clinicId: 'm1', rep: M, date: '2026-10-01', orderTaken: true, orderTotal: 150 }, { id: 'v2', clinicId: 'm2', rep: M, date: '2026-10-04' },
    { id: 'v3', clinicId: 'r1', rep: R, withRep: M, date: '2026-10-05', orderTaken: true, orderTotal: 45 }, { id: 'v4', clinicId: 'r2', rep: R, date: '2026-10-06' },
    { id: 'v5', clinicId: 'm1', rep: M, date: '2026-10-06', callOnly: true }, { id: 'v6', clinicId: 'm1', rep: M, date: '2026-10-07', orderOnly: true, orderTaken: true, orderTotal: 60 },
    { id: 'v7', clinicId: 'g1', rep: G, date: '2026-10-06' }, { id: 'v8', clinicId: 'r3', rep: R, date: '2026-09-15' }, { id: 'v9', clinicId: 'm3', rep: M, date: '2026-09-10', orderTaken: true, orderTotal: 33 }];
  const data = (o = {}) => ({ today: o.today || '2026-10-08', targets: o.targets || TARGETS, erpSales: o.erpSales || sales(), clinics: o.clinics || CLINICS,
    erpMap: { 'Marketing Philips': '@ignore' }, visits: o.visits || VISITS, tasks: [], events: [], dayPlans: {} });
  const at = (d, today) => Object.assign({}, d, { today });

  test('working days (Sun–Thu) of a month, counted to the ERP cut-off', () => {
    assert.deepEqual(core.monthWorkdays('2026-10', '2026-10-08'), { total: 21, done: 6, left: 15, asOf: '2026-10-08' });
    assert.deepEqual(core.monthWorkdays('2026-10', null), { total: 21, done: 0, left: 21, asOf: null });
    assert.deepEqual(core.monthWorkdays('2026-10', '2026-11-04'), { total: 21, done: 21, left: 0, asOf: '2026-10-31' });
    assert.deepEqual(core.monthWorkdays('2026-02', '2026-02-10'), { total: 20, done: 8, left: 12, asOf: '2026-02-10' });
    assert.equal(core.monthWorkdays('2026-10', '2026-10-08').total, core.workingDaysBetween('2026-10-01', '2026-10-31'));
  });

  test('invoiced sales: each person\'s month figure is monthAchievement\'s, the team their sum; achievement and remaining as the Today card', () => {
    const d = data(), D = core.execDashboard(d, { reps });
    assert.deepEqual(D.byPerson.map(p => [p.rep, p.amount]), reps.map(r => [r, core.monthAchievement(r, d).amount]));
    assert.deepEqual(D.byPerson.map(p => p.amount), [231, 165, 200]);        // the return of an October invoice stays in October
    assert.equal(D.sales.amount, 596); assert.equal(D.sales.asOf, '2026-10-08'); assert.equal(D.sales.measured, true);
    assert.deepEqual(D.target, { amount: 1800, people: [M, R], none: [G], stale: [] });
    const tA = core.teamAchievement(reps, d);                                  // the Today card's Team line
    assert.equal(D.achievement.pct, tA.pct); assert.equal(D.achievement.achieved, tA.ach); assert.equal(D.achievement.target, tA.goal);
    assert.deepEqual(D.achievement.noTarget, [G]);                             // his sales are invoiced, not in the percentage
    assert.deepEqual(D.byPerson.map(p => p.pct), [Math.round(231 / 1000 * 100), Math.round(165 / 800 * 100), null]);
    assert.equal(D.remaining, 1404);
    assert.deepEqual(D.perDay.workdays, { total: 21, done: 6, left: 15, asOf: '2026-10-08' });
    assert.equal(D.perDay.amount, 93.6); assert.equal(D.perDay.soFar, 66);
    const one = core.execDashboard(d, { reps, rep: M });
    assert.deepEqual([one.sales.amount, one.target.amount, one.achievement.pct, one.remaining, one.perDay.amount], [231, 1000, 23, 769, Math.round(769 / 15 * 1000) / 1000]);
    assert.equal(core.execDashboard(d, { reps, month: '2026-12' }).month, '2026-10');   // never a month after today's
  });

  test('the same days of last month: day 1 to the cut-off, as Month by month counts them', () => {
    const d = data(), D = core.execDashboard(d, { reps });
    const tr = core.monthlyTrend(d, { reps, end: '2026-10-08', months: 2 }), sep = tr.months.find(m => m.month === '2026-09');
    reps.forEach(r => assert.equal(D.sameDays.byRep[r].previous, sep.byRep[r].sameDays, r));
    assert.deepEqual([D.sameDays.month, D.sameDays.to, D.sameDays.previous, D.sameDays.current], ['2026-09', '2026-09-08', 700, 596]);
    assert.equal(Math.round(D.sameDays.growth * 1000), -149);
    // a lagging file: today 11 Oct, the file still ends 8 Oct — September counts to the 8th too
    const lag = core.execDashboard(data({ today: '2026-10-11' }), { reps });
    assert.equal(lag.sameDays.to, '2026-09-08'); assert.equal(lag.sameDays.previous, 700);
    assert.deepEqual(lag.perDay.workdays, { total: 21, done: 6, left: 15, asOf: '2026-10-08' });
    // growth from zero is said, never a percentage
    const ph = core.execDashboard(d, { reps, rep: M, brand: 'Philips Sonicare' });
    assert.deepEqual([ph.sameDays.previous, ph.sameDays.current, ph.sameDays.growth, ph.sameDays.fromZero], [0, 77, null, true]);
  });

  test('each person\'s growth on the same days (the team\'s rows) is the one her own view gives — from zero said, never a percentage', () => {
    const d = data(), D = core.execDashboard(d, { reps });
    reps.forEach(r => {
      const own = core.execDashboard(d, { reps, rep: r }).sameDays, p = D.byPerson.find(x => x.rep === r).sameDays;
      assert.equal(p, D.sameDays.byRep[r], r);
      assert.deepEqual([p.current, p.previous, p.growth, p.fromZero, p.to], [own.current, own.previous, own.growth, own.fromZero, own.to], r);
    });
    // Mariam 231 against 330 (1–8 Sep), Renova 165 against 70, Dr. Ghaith 200 against 300
    assert.deepEqual(reps.map(r => Math.round(D.sameDays.byRep[r].growth * 1000)), [-300, 1357, -333]);
    assert.equal(D.sameDays.growth, (596 - 700) / 700);                         // the team's own, unchanged
    // a brand: Mariam's Philips from nothing — from zero, no percentage; her own view says the same
    const b = core.execDashboard(d, { reps, brand: 'Philips Sonicare' });
    assert.deepEqual([b.sameDays.byRep[M].previous, b.sameDays.byRep[M].current, b.sameDays.byRep[M].growth, b.sameDays.byRep[M].fromZero], [0, 77, null, true]);
    assert.deepEqual([b.sameDays.byRep[G].growth, b.sameDays.byRep[G].fromZero], [(200 - 300) / 300, false]);
    // TePe: Mariam's 9 (an account the files do not know, hers as its salesman) from nothing; Dr. Ghaith sold
    // none before and none now — neither a percentage nor "from zero"
    const t = core.execDashboard(d, { reps, brand: 'TePe' });
    assert.deepEqual([t.sameDays.byRep[M].previous, t.sameDays.byRep[M].current, t.sameDays.byRep[M].growth, t.sameDays.byRep[M].fromZero], [0, 9, null, true]);
    assert.deepEqual([t.sameDays.byRep[G].previous, t.sameDays.byRep[G].current, t.sameDays.byRep[G].growth, t.sameDays.byRep[G].fromZero], [0, 0, null, false]);
  });

  test('a closed month: the Months report\'s figures and that month\'s own targets; every working day done', () => {
    const d = data(), D = core.execDashboard(d, { reps, month: '2026-09' });
    reps.forEach(r => {
      const p = D.byPerson.find(x => x.rep === r);
      assert.equal(p.amount, core.monthAchievement(r, at(d, '2026-09-30')).amount, r);
      assert.equal(p.amount, core.erpRevenueRange(d, '2026-09-01', '2026-09-30', r), r);   // the Months report sums the month this way
    });
    assert.deepEqual(D.byPerson.map(p => [p.amount, p.target, p.pct]), [[440, 900, 49], [70, 700, 10], [300, null, null]]);
    assert.deepEqual([D.sales.amount, D.target.amount, D.achievement.pct, D.remaining], [810, 1600, 32, 1090]);
    assert.deepEqual([D.perDay.closed, D.perDay.amount, D.perDay.workdays.left], [true, null, 0]);
    // a closed month the files cover to its end is compared with ALL of the month before (31 Aug included)
    assert.deepEqual([D.sameDays.to, D.sameDays.previous], ['2026-08-31', 370]);
    const es = sales(); es.periods.find(p => p.id === 'aug').rows.push(row('2026-08-31', 'SINV7105', 'Amber Dental Clinic', 11, MS, 'i'));
    const D2 = core.execDashboard(data({ erpSales: es }), { reps, month: '2026-09' });
    assert.deepEqual([D2.sameDays.to, D2.sameDays.previous, D2.sameDays.byRep[M].previous, D2.sameDays.mixed], ['2026-08-31', 381, 281, false]);
    // a closed month whose files stop early (20 Sep): August to the same day, never all of it
    const es2 = sales(), sep = es2.periods.find(p => p.id === 'sep');
    sep.to = '2026-09-20'; sep.rows = sep.rows.filter(r => r[0] <= '2026-09-20');
    const D3 = core.execDashboard(data({ erpSales: es2 }), { reps, month: '2026-09' });
    assert.deepEqual([D3.sales.asOf, D3.sameDays.to, D3.sameDays.previous], ['2026-09-20', '2026-08-20', 330]);
  });

  test('a month with no sales file: no sales figure (never 0), the targets still shown', () => {
    const D = core.execDashboard(data({ today: '2026-11-03' }), { reps });
    assert.equal(D.month, '2026-11'); assert.equal(D.sales.measured, false); assert.equal(D.sales.amount, null);
    assert.deepEqual(D.sales.missing.map(x => x.why), ['nofile', 'nofile', 'nofile']);
    assert.ok(D.byPerson.every(p => p.amount === null && p.pct === null && p.remaining === null));
    assert.deepEqual([D.achievement.pct, D.remaining, D.perDay.amount, D.sameDays.measured, D.newCustomers.measurable, D.act.measurable], [null, null, null, false, false, false]);
    // the Today card still shows October's target, named; the year keeps it in October only
    assert.equal(D.target.amount, 1800); assert.deepEqual(D.target.stale, [{ rep: M, month: '2026-10' }, { rep: R, month: '2026-10' }]);
    assert.equal(D.ytd.months.find(m => m.month === '2026-11').target, null);
    assert.ok(D.ytd.noFile.includes('2026-11') && D.ytd.noTarget.includes('2026-11'));
    assert.ok(D.byBrand.rows.every(b => b.net === null) && D.byBrand.total === null && D.byProduct.rows.length === 0);
    assert.deepEqual(core.execDashboard(data(), { reps, month: '2026-06' }).sales.missing.map(x => x.why), ['nofile', 'nofile', 'nofile']);
  });

  test('a file without someone\'s salesman says nothing about her: no figure, not in the percentage, nobody of hers judged', () => {
    const es = sales(), oct = es.periods.find(p => p.id === 'oct');
    oct.rows = oct.rows.filter(r => r[8] === MS); oct.repMap = { [MS]: M };
    const D = core.execDashboard(data({ erpSales: es }), { reps });
    assert.deepEqual(D.sales.missing, [{ rep: R, why: 'notinfiles' }, { rep: G, why: 'notinfiles' }]);
    assert.equal(D.sales.amount, 231);
    assert.deepEqual([D.achievement.pct, D.achievement.target, D.achievement.notMeasured], [23, 1000, [R]]);
    assert.deepEqual(D.act.potential.map(x => x.name), ['Cobalt Smile Clinic']);             // Fern (Renova's) is not judged
  });

  test('one brand: its part of the same lines, its DSR brand target; brands and products add up to the month', () => {
    const d = data(), D = core.execDashboard(d, { reps, brand: 'intensiv' }), all = core.execDashboard(d, { reps });
    assert.deepEqual(D.byPerson.map(p => p.amount), [145, 120, 0]);            // 150 + 20 − 25 · 120 · none of it (a true 0: his month is in the files)
    assert.deepEqual([D.sales.amount, D.target.amount, D.achievement.pct, D.remaining], [265, 1100, 24, 835]);
    assert.equal(all.byBrand.rows.reduce((s, b) => s + b.net, 0), all.sales.amount);
    assert.deepEqual(all.byBrand.rows.map(b => [b.brand, b.net, b.target]), [['philips', 277, 400], ['intensiv', 265, 1100], ['tepe', 54, 300]]);
    assert.deepEqual(D.byBrand.rows.find(b => b.selected), { brand: 'intensiv', net: 265, target: 1100, achieved: 265, goal: 1100, pct: 24, selected: true });
    // a brand's percentage is of the people with that brand's target and a figure (the Today card's Team line):
    // Dr. Ghaith's Philips (200, no target of his) is sold, never counted as achieved against Mariam's target
    const ph = all.byBrand.rows.find(b => b.brand === 'philips');
    assert.deepEqual([ph.net, ph.target, ph.achieved, ph.goal, ph.pct], [277, 400, 77, 400, 19]);
    assert.equal(Math.round(all.byProduct.rows.reduce((s, x) => s + x.net * 100, 0)) / 100, all.sales.amount);
    assert.deepEqual(D.byProduct.rows, [{ name: 'Intensiv Ortho-Strips', brand: 'intensiv', net: 265, qty: 4, invoices: 3 }]);
    assert.equal(D.customers.totals.total, D.sales.amount);
    assert.deepEqual([D.sameDays.previous, D.ytd.months.find(m => m.month === '2026-09').target], [330, 500]);
  });

  test('the year so far: each month\'s own figure and target; the percentage only where a month has both', () => {
    const D = core.execDashboard(data(), { reps });
    assert.deepEqual(D.ytd.months.slice(6).map(m => [m.month, m.sales, m.target]), [['2026-07', 500, null], ['2026-08', 370, 850], ['2026-09', 810, 1600], ['2026-10', 596, 1800]]);
    assert.deepEqual([D.ytd.sales, D.ytd.target], [2276, 4250]);
    assert.deepEqual(D.ytd.noFile, ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06']);
    assert.deepEqual(D.ytd.noTarget, ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07']);
    assert.deepEqual(D.ytd.like, { sales: 270 + 510 + 396, target: 4250, pct: 28, months: ['2026-08', '2026-09', '2026-10'] });
  });

  test('new customers: first invoice ever in the files, as Month by month counts them; not measurable in the files\' first month', () => {
    const d = data(), D = core.execDashboard(d, { reps });
    assert.deepEqual(D.newCustomers.list.map(x => [x.name, x.rep, x.date, x.net]), [['Ember Dental Center', R, '2026-10-06', 120], ['Unknown Trading Co', M, '2026-10-07', 9]]);
    const oct = core.monthlyTrend(d, { reps, end: '2026-10-08', months: 1 }).months[0];
    assert.equal(D.newCustomers.count, reps.reduce((s, r) => s + oct.byRep[r].newAccounts, 0));
    assert.equal(core.execDashboard(d, { reps, rep: R }).newCustomers.count, oct.byRep[R].newAccounts);
    const jul = core.execDashboard(d, { reps, month: '2026-07' });
    assert.deepEqual([jul.newCustomers.measurable, jul.newCustomers.count], [false, null]);
  });

  test('field work as logged: a joint visit counts for each person, once for the team; a phone order is an order, not a visit', () => {
    const d = data(), D = core.execDashboard(d, { reps }), by = Object.fromEntries(D.byPerson.map(p => [p.rep, p]));
    assert.deepEqual(D.visits, { count: 5, led: 5, joint: 1 });
    assert.deepEqual([by[M].visits, by[R].visits, by[G].visits], [3, 2, 1]);
    assert.deepEqual([by[M].led, by[R].led, by[G].led], [2, 2, 1]);
    assert.deepEqual(D.orders, { count: 3, value: 255, phone: 1 });          // logged in the app — never sales
    assert.deepEqual([by[M].orders, by[M].ordersValue, by[R].orders], [2, 210, 1]);
    assert.deepEqual(D.conversion, { visits: 5, withOrder: 2, pct: 40 });
    // a joint visit's order is its leader's (the Report tab's rule): Mariam was on Renova's v3 —
    // it is one of her visits, its order is Renova's, so Mariam's conversion is 1 of the 2 she led
    assert.deepEqual([by[M].conversion, by[R].conversion, by[G].conversion], [50, 50, 0]);
    const oct = d.visits.filter(v => v.date >= '2026-10-01' && v.date <= '2026-10-08');
    reps.forEach(r => assert.equal(by[r].conversion, core.computeScoreForVisits(r, oct, d.clinics).conversion, r));
    const me = core.execDashboard(d, { reps, rep: M });
    assert.deepEqual([me.visits.count, me.visits.led, me.conversion.visits, me.conversion.withOrder, me.conversion.pct], [3, 2, 2, 1, 50]);
    const kpi = core.kpiScorecard(d, { rep: M, from: '2026-10-01', to: '2026-10-08' });
    assert.match(kpi.items.find(i => i.key === 'visits').value, /\(3 in 6 working days\)/);   // the KPI scorecard's count
  });

  test('follow-ups outstanding: the Today screen\'s Due list (open clinics, due today or overdue)', () => {
    const D = core.execDashboard(data(), { reps });
    assert.deepEqual([D.followUps.count, D.followUps.overdue, D.followUps.today, D.followUps.offTeam], [3, 2, 1, 0]);
    assert.deepEqual(D.followUps.list.map(c => c.id), ['r3', 'm1', 'm3']);
    assert.equal(core.execDashboard(data(), { reps, rep: M }).followUps.count, 2);
  });

  test('customers to act on: under-performing against the same days of 3 months; high potential = A/B with no invoice', () => {
    const d = data(), D = core.execDashboard(d, { reps });
    assert.deepEqual(D.act.prior.map(p => p.to), ['2026-09-08', '2026-08-08', '2026-07-08']);
    assert.deepEqual(D.act.under.map(x => [x.name, x.owner, x.current, x.average, x.bought]), [['Birch Dental Center', M, 20, 196.667, 3]]);
    assert.deepEqual(D.act.potential.map(x => [x.name, x.cls, x.bought, x.lastVisit]), [['Fern Dental Center', 'A', 1, '2026-09-15'], ['Cobalt Smile Clinic', 'B', 0, '2026-09-10']]);
    // handed over this month: not hers to lose
    const moved = CLINICS.map(c => c.id === 'm2' ? Object.assign({}, c, { rep: R, prevRep: M, repSince: '2026-10-01' }) : c);
    assert.deepEqual(core.execDashboard(data({ clinics: moved }), { reps, rep: M }).act.under, []);
    // one earlier month in the files: no verdict on under-performing
    const es = sales(); es.periods = es.periods.filter(p => p.id === 'sep' || p.id === 'oct');
    assert.deepEqual(core.execDashboard(data({ erpSales: es }), { reps }).act.under, []);
  });

  test('monthCustomerSales: the team and brand options keep to the same lines; without them nothing changes', () => {
    const d = data(), all = core.monthCustomerSales(d, { month: '2026-10' });
    assert.deepEqual(core.monthCustomerSales(d, { month: '2026-10', reps }).totals, all.totals);
    const two = core.monthCustomerSales(d, { month: '2026-10', reps: [M, R] });
    assert.deepEqual([two.totals.total, two.people.map(p => p.rep).sort()], [396, [M, R]]);
    assert.ok(!two.accounts.some(a => a.name === 'Harbor Dental Center'));
    const b = core.monthCustomerSales(d, { month: '2026-10', brand: 'TePe' });
    assert.deepEqual(b.accounts.map(a => [a.name, a.net]), [['Dune Dental', 45], ['Unknown Trading Co', 9]]);
    // the Clinics card's list, each account with its clinic's class (null: not a clinic)
    const acc = core.execDashboard(d, { reps }).customers.accounts;
    assert.deepEqual(acc.map(({ cls, ...a }) => a), all.accounts);
    assert.deepEqual(acc.map(a => [a.name, a.cls]), [['Harbor Dental Center', 'A'], ['Amber Dental Clinic', 'A'], ['Ember Dental Center', 'A'],
      ['Dune Dental', 'B'], ['Birch Dental Center', 'A'], ['My Fatoorah', null], ['Unknown Trading Co', null]]);
    assert.ok(!('cls' in all.accounts[0]));                                     // the Clinics card's own list is unchanged
  });

  test('a month with no sales file has no customer totals, no forecast, no days, no activity verdict — never a 0', () => {
    const D = core.execDashboard(data({ today: '2026-11-03' }), { reps });
    assert.deepEqual(D.customers.totals, { total: null, clinics: null, channels: null, ignored: null, listed: null });
    assert.deepEqual([D.customers.accounts, D.customers.files], [[], 0]);
    assert.deepEqual([D.forecast.amount, D.forecast.people, D.forecast.pct], [null, [], null]);
    assert.deepEqual(D.daily, { measured: false, to: null, days: [], pair: null });
    assert.deepEqual([D.lastYear.measured, D.lastYear.current, D.lastYear.previous], [false, null, null]);
    assert.deepEqual([D.activity.measurable, D.activity.invoiced, D.activity.both, D.activity.visitedNoInvoice, D.activity.invoicedNoVisit], [false, null, null, [], []]);
    // a year with no month that has both a figure and a target: no percentage and no like-for-like sums
    const t = { [M]: { revenue: 1000, month: '2026-10' }, [R]: { revenue: 800, month: '2026-10' } };
    const Y = core.execDashboard(data({ today: '2026-11-03', targets: t }), { reps, month: '2026-07' });
    assert.deepEqual(Y.ytd.like, { sales: null, target: null, pct: null, months: [] });
  });

  test('the month-end projection: the management report\'s formula per person, the team their sum, the running month only', () => {
    const d = data(), D = core.execDashboard(d, { reps });
    // 8 Oct: 6 of October's 21 working days (Sun–Thu) — Mariam 231 ÷ 6 × 21
    assert.deepEqual(D.forecast.byRep[M], { amount: 808.5, asOf: '2026-10-08', done: 6, total: 21 });
    assert.deepEqual(reps.map(r => D.forecast.byRep[r].amount), [808.5, 577.5, 700]);
    assert.deepEqual([D.forecast.amount, D.forecast.people, D.forecast.closed], [2086, reps, false]);
    // against the target: the people with a target and a figure (the achievement's): (808.5 + 577.5) ÷ 1800
    assert.deepEqual([D.forecast.target, D.forecast.pct, D.forecast.forTarget], [1800, 77, 1386]);
    assert.deepEqual(D.byPerson.map(p => p.forecast), [808.5, 577.5, 700]);
    // the management report (13-exports.js, tstats): amount ÷ max(1, working days to its as-of day) × the month's working days
    const mr = a => Math.round(a.amount / Math.max(1, core.workingDaysBetween('2026-10-01', a.asOf)) * core.workingDaysBetween('2026-10-01', '2026-10-31') * 1000) / 1000;
    reps.forEach(r => assert.equal(D.forecast.byRep[r].amount, mr(core.monthAchievement(r, d)), r));
    // a lagging file (today 11 Oct, the file to 8 Oct): projected from the 8th, not from today
    assert.deepEqual(core.execDashboard(data({ today: '2026-10-11' }), { reps }).forecast.byRep[M], { amount: 808.5, asOf: '2026-10-08', done: 6, total: 21 });
    // one brand: its part, against its brand targets (Intensiv: Mariam 145, Renova 120)
    const b = core.execDashboard(d, { reps, brand: 'Intensiv' });
    assert.deepEqual([b.forecast.byRep[M].amount, b.forecast.byRep[R].amount, b.forecast.amount, b.forecast.target, b.forecast.pct], [507.5, 420, 927.5, 1100, 84]);
    // a closed month has no projection
    const sep = core.execDashboard(d, { reps, month: '2026-09' });
    assert.deepEqual([sep.forecast.amount, sep.forecast.closed, sep.forecast.people, sep.forecast.target, sep.forecast.pct], [null, true, [], null, null]);
    // nobody the files do not hold is projected
    const es = sales(), oct = es.periods.find(p => p.id === 'oct');
    oct.rows = oct.rows.filter(r => r[8] === MS); oct.repMap = { [MS]: M };
    const one = core.execDashboard(data({ erpSales: es }), { reps });
    // 808.5 ÷ 1000 = 80.85 %: cut to 80 by the one pace rule (paceOf, 17 Nov) — it was rounded to 81 until then
    assert.deepEqual([one.forecast.people, one.forecast.amount, one.forecast.target, one.forecast.pct, one.byPerson[1].forecast], [[M], 808.5, 1000, 80, null]);
  });

  test('the same month a year before: built as the same days of last month, only people measured in both', () => {
    const withLastYear = () => { const es = sales();
      es.periods.unshift({ id: 'oct25', from: '2025-10-01', to: '2025-10-31', repMap: { [MS]: M, [RS]: R }, rows: [row('2025-10-02', 'SINV6101', 'Amber Dental Clinic', 300, MS, 'i'),
        row('2025-10-07', 'SINV6102', 'Dune Dental', 40, RS, 't'), row('2025-10-20', 'SINV6103', 'Birch Dental Center', 500, MS, 'p')] });
      es.periods.unshift({ id: 'sep25', from: '2025-09-01', to: '2025-09-30', repMap: { [MS]: M, [RS]: R }, rows: [row('2025-09-03', 'SINV6001', 'Amber Dental Clinic', 100, MS, 'i'),
        row('2025-09-30', 'SINV6002', 'Dune Dental', 25, RS, 't')] });
      return es; };
    const d = data({ erpSales: withLastYear() }), D = core.execDashboard(d, { reps });
    assert.deepEqual(Object.keys(D.lastYear), Object.keys(D.sameDays));                    // the same shape
    // the running month: 1–8 Oct 2025 against 1–8 Oct 2026; Dr. Ghaith is in no file of 2025
    const { byRep, ...ly } = D.lastYear;
    assert.deepEqual(ly, { month: '2025-10', measured: true, why: null, current: 396, previous: 340, growth: (396 - 340) / 340, fromZero: false, to: '2025-10-08', mixed: false, people: [M, R], left: [G] });
    assert.deepEqual({ ...byRep }, { [M]: { to: '2025-10-08', current: 231, previous: 300, growth: (231 - 300) / 300, fromZero: false }, [R]: { to: '2025-10-08', current: 165, previous: 40, growth: (165 - 40) / 40, fromZero: false } });
    assert.deepEqual(D.byPerson.map(p => p.lastYear && p.lastYear.previous), [300, 40, null]);
    assert.equal(D.lastYear.byRep[M].previous, core.monthAchievement(M, at(d, '2025-10-08')).amount);   // the month figure of that day
    // a closed month the files cover: all of September 2025
    const S = core.execDashboard(d, { reps, month: '2026-09' });
    assert.deepEqual([S.lastYear.month, S.lastYear.to, S.lastYear.current, S.lastYear.previous, S.lastYear.left], ['2025-09', '2025-09-30', 510, 125, [G]]);
    // one brand: that brand's part on both sides (Renova sold no Intensiv in 1–8 Oct 2025: a measured 0)
    const b = core.execDashboard(d, { reps, brand: 'intensiv' });
    assert.deepEqual([b.lastYear.current, b.lastYear.previous, b.lastYear.byRep[R].previous], [265, 300, 0]);
    // no sales file for that month: not measured, nothing else
    const { byRep: noRep, ...none } = core.execDashboard(data(), { reps }).lastYear;
    assert.deepEqual(none, { month: '2025-10', measured: false, why: 'noprevious', current: null, previous: null, growth: null, fromZero: false, to: null, mixed: false, people: [], left: reps });
    assert.deepEqual(Object.keys(noRep), []);
  });

  test('the month day by day: the month figure\'s own lines, day 1 to the day it runs to, adding up to it', () => {
    const d = data(), D = core.execDashboard(d, { reps });
    assert.deepEqual([D.daily.measured, D.daily.to], [true, '2026-10-08']);
    assert.deepEqual(D.daily.days.map(x => x.date), ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08']);
    // 1: 150 · 4: 20 · 5: 60 + 45 · 6: 120 + 200 · 7: 12 + 5 (an ignored account counts in the month) + 9 · 8: the return −25; a day with nothing is 0
    assert.deepEqual(D.daily.days.map(x => x.net), [150, 0, 0, 20, 105, 320, 26, -25]);
    assert.equal(D.daily.days.reduce((s, x) => s + x.net, 0), D.sales.amount);
    // one person, one brand: her Intensiv lines only
    assert.deepEqual(core.execDashboard(d, { reps, rep: M, brand: 'Intensiv' }).daily.days.map(x => x.net), [150, 0, 0, 20, 0, 0, 0, -25]);
    // a lagging file: the days stop where the figure stops (8 Oct), not at today
    assert.equal(core.execDashboard(data({ today: '2026-10-11' }), { reps }).daily.to, '2026-10-08');
    // a closed month: every day of it
    const sep = core.execDashboard(d, { reps, month: '2026-09' });
    assert.deepEqual([sep.daily.to, sep.daily.days.length, sep.daily.days.reduce((s, x) => s + x.net, 0)], ['2026-09-30', 30, sep.sales.amount]);
  });

  test('parts add up to the total shown, to the cent, with amounts in fils — and a person\'s part reads the same in every list', () => {
    const es = sales();
    es.periods.push({ id: 'nov', from: '2026-11-01', to: '2026-11-05', repMap, rows: [
      row('2026-11-01', 'SINV7401', 'Amber Dental Clinic', 10.005, MS, 'i'), row('2026-11-01', 'SINV7402', 'Birch Dental Center', 20.005, MS, 'p'),
      row('2026-11-02', 'SINV7403', 'Dune Dental', 30.005, RS, 't'), row('2026-11-03', 'SINV7404', 'Amber Dental Clinic', 0.005, MS, 'p'),
      row('2026-11-04', 'SINV7405', 'My Fatoorah', 1.115, MS, 'p'), row('2026-11-04', 'SINV7406', 'Marketing Philips', 2.225, MS, 'i'),
      row('2026-11-05', 'SINV7407', 'Ember Dental Center', 3.335, RS, 'i'), row('2026-11-05', 'SINV7408', 'Harbor Dental Center', 0.335, GS, 'p')] });
    const d = data({ today: '2026-11-05', erpSales: es }), D = core.execDashboard(d, { reps });
    const c = list => list.reduce((s, x) => s + Math.round(x.net * 1000), 0), k = v => Math.round(v * 1000);
    assert.deepEqual(D.byPerson.map(p => p.amount), reps.map(r => core.monthAchievement(r, d).amount));
    assert.equal(k(D.sales.amount), D.byPerson.reduce((s, p) => s + k(p.amount), 0));
    assert.equal(c(D.daily.days), k(D.sales.amount));
    assert.equal(c(D.byBrand.rows), k(D.sales.amount)); assert.equal(c(D.byProduct.rows), k(D.sales.amount));
    D.byBrand.rows.forEach(b => assert.equal(c(D.byProduct.rows.filter(p => p.brand === b.brand)), k(b.net), b.brand));
    // the customers: each person's accounts add up to her parts, the list to the clinics + online part
    const T = D.customers.totals;
    assert.equal(k(T.total), k(D.sales.amount)); assert.equal(k(T.listed), k(T.clinics) + k(T.channels)); assert.equal(c(D.customers.accounts), k(T.listed));
    D.customers.people.forEach(p => {
      assert.equal(k(p.total), k(D.byPerson.find(x => x.rep === p.rep).amount), p.rep);
      assert.equal(c(D.customers.accounts.filter(a => a.reps.length === 1 && a.reps[0] === p.rep)), k(p.clinics) + k(p.channels), p.rep);
    });
    // Dr. Ghaith's only line (0.335) is his figure, his customer and his product part alike
    const harbor = D.customers.accounts.find(a => a.name === 'Harbor Dental Center');
    const son = core.execDrill(d, { reps, product: { name: 'Sonicare 4300', brand: 'philips' } });
    assert.deepEqual([D.byPerson[2].amount, harbor.net, son.people.find(p => p.rep === G).net, son.accounts.find(a => a.name === 'Harbor Dental Center').net], [0.335, 0.335, 0.335, 0.335]);
    // every drill-down adds up to its row
    D.customers.accounts.forEach(a => { const X = core.execDrill(d, { reps, account: a.key });
      assert.equal(X.total, a.net, a.name); [X.brands, X.products, X.invoices].forEach(l => assert.equal(c(l), k(a.net), a.name)); });
    D.byProduct.rows.forEach(p => { const Y = core.execDrill(d, { reps, product: { name: p.name, brand: p.brand } });
      assert.equal(Y.total, p.net, p.name); assert.equal(c(Y.accounts), k(p.net), p.name); assert.equal(c(Y.people), k(p.net), p.name);
      Y.people.forEach(x => assert.equal(c(Y.accounts.filter(a => (a.key == null ? [M] : D.customers.accounts.find(z => z.key === a.key).reps).includes(x.rep))), k(x.net), x.rep)); });
    // one person's view: her customers and products read as in the team's
    const mine = core.execDashboard(d, { reps, rep: M });
    mine.customers.accounts.forEach(a => assert.equal(a.net, D.customers.accounts.find(x => x.key === a.key).net, a.name));
  });

  test('customers\' activity: the open clinics of the people of the view, invoiced (the clinic or its branch family) and visited', () => {
    const clinics = CLINICS.concat([{ id: 'm5', name: 'Orchid Dental North', rep: M, cls: 'B' }, { id: 'm6', name: 'Orchid Dental South', rep: M, cls: 'A' }]);
    const es = sales(); es.periods.find(p => p.id === 'oct').rows.push(row('2026-10-06', 'SINV7311', 'Orchid Dental North', 70, MS, 'p'));
    // Birch is not visited this month; Cobalt is visited (no invoice); Orchid South is visited, its family invoiced at North
    const visits = VISITS.filter(v => v.id !== 'v2').concat([{ id: 'v10', clinicId: 'm3', rep: M, date: '2026-10-07' }, { id: 'v11', clinicId: 'm6', rep: M, date: '2026-10-04' }]);
    const d = data({ clinics, erpSales: es, visits }), D = core.execDashboard(d, { reps });
    const { visitedNoInvoice, invoicedNoVisit, ...counts } = D.activity;
    assert.deepEqual(counts, { measurable: true, to: '2026-10-08', openClinics: 10, visited: 6, invoiced: 7, both: 5, notJudged: 0 });
    assert.deepEqual(visitedNoInvoice, [{ id: 'm3', name: 'Cobalt Smile Clinic', rep: M, cls: 'B', lastVisit: '2026-10-07' }]);
    assert.deepEqual(invoicedNoVisit, [{ id: 'm5', name: 'Orchid Dental North', rep: M, cls: 'B', net: 70, family: 'Orchid (2)' },
      { id: 'm2', name: 'Birch Dental Center', rep: M, cls: 'A', net: 20, family: null }]);
    // a branch family is one account, with its best branch's class
    assert.deepEqual(D.customers.accounts.filter(a => a.family).map(a => [a.name, a.cls, a.net]), [['Orchid (2)', 'A', 70]]);
    // one person: her open clinics; a visit she was on at Renova's clinic is not one of hers here
    const me = core.execDashboard(d, { reps, rep: M }).activity;
    assert.deepEqual([me.openClinics, me.visited, me.invoiced, me.both], [5, 3, 4, 2]);
    // a visit after the files' last day is counted, never called "no invoice"
    const lag = core.execDashboard(data({ today: '2026-10-11', clinics, erpSales: es, visits: visits.concat([{ id: 'v12', clinicId: 'r4', rep: R, date: '2026-10-11' }]) }), { reps }).activity;
    assert.deepEqual([lag.visited, lag.notJudged, lag.visitedNoInvoice.map(x => x.id)], [7, 1, ['m3']]);
    // no sales file for the month: visits are still counted, nothing about invoices
    const nov = core.execDashboard(data({ today: '2026-11-03', visits: VISITS.concat([{ id: 'v13', clinicId: 'm1', rep: M, date: '2026-11-02' }]) }), { reps }).activity;
    assert.deepEqual(nov, { measurable: false, to: null, openClinics: 8, visited: 1, invoiced: null, both: null, notJudged: null, visitedNoInvoice: [], invoicedNoVisit: [] });
  });

  test('drill-down, one customer: its brands, products and invoices, each adding up to its line in the customers list', () => {
    const d = data(), D = core.execDashboard(d, { reps }), a = D.customers.accounts.find(x => x.name === 'Amber Dental Clinic');
    const X = core.execDrill(d, { reps, account: a.key });
    assert.deepEqual([X.kind, X.key, X.name, X.clinicId, X.cls, X.total], ['account', a.key, 'Amber Dental Clinic', 'm1', 'A', 185]);
    assert.deepEqual(X.brands, [{ brand: 'intensiv', net: 125 }, { brand: 'philips', net: 60 }]);
    assert.deepEqual(X.products, [{ name: 'Intensiv Ortho-Strips', brand: 'intensiv', net: 125, qty: 2, invoices: 1 }, { name: 'Sonicare 4300', brand: 'philips', net: 60, qty: 1, invoices: 1 }]);
    assert.deepEqual(X.invoices, [{ doc: 'SINV7301', date: '2026-10-01', net: 150, rep: M, salesman: MS, ret: false },
      { doc: 'SINV7303', date: '2026-10-05', net: 60, rep: M, salesman: MS, ret: false }, { doc: 'SRET7310', date: '2026-10-08', net: -25, rep: M, salesman: MS, ret: true }]);
    D.customers.accounts.forEach(x => { const Y = core.execDrill(d, { reps, account: x.key });
      assert.equal(Y.total, x.net, x.name); [Y.brands, Y.products, Y.invoices].forEach(l => assert.equal(l.reduce((s, z) => s + z.net, 0), x.net, x.name)); });
    // one brand: the account's part of it; one person: her accounts only
    assert.deepEqual(core.execDrill(d, { reps, brand: 'intensiv', account: a.key }).invoices.map(i => [i.doc, i.net]), [['SINV7301', 150], ['SRET7310', -25]]);
    assert.equal(core.execDrill(d, { reps, rep: R, account: a.key }), null);
    // a shared hospital account: each invoice for the salesman who issued it
    const shared = CLINICS.map(c => c.id === 'g1' ? Object.assign({}, c, { shared: true }) : c);
    const es = sales(); es.periods.find(p => p.id === 'oct').rows.push(row('2026-10-07', 'SINV7312', 'Harbor Dental Center', 30, MS, 't'));
    const H = core.execDrill(data({ clinics: shared, erpSales: es }), { reps, account: 'Harbor Dental Center' });
    assert.deepEqual(H.invoices.map(i => [i.doc, i.rep, i.net]), [['SINV7306', G, 200], ['SINV7312', M, 30]]);
    assert.equal(H.total, 230);
    // not in the month, or a month no file covers: nothing
    assert.equal(core.execDrill(d, { reps, account: 'No Such Account' }), null);
    assert.equal(core.execDrill(data({ today: '2026-11-03' }), { reps, account: a.key }), null);
  });

  test('drill-down, one product: who bought it and who sold it, both adding up to its row in the products table', () => {
    const d = data(), D = core.execDashboard(d, { reps }), p = D.byProduct.rows.find(x => x.name === 'Sonicare 4300');
    const Y = core.execDrill(d, { reps, product: { name: p.name, brand: p.brand } });
    assert.deepEqual([Y.kind, Y.name, Y.brand, Y.total, Y.qty], ['product', 'Sonicare 4300', 'philips', 277, 4]);
    assert.equal(Y.total, p.net);
    // an ignored account counts in the month for the salesman who issued it: its own line, by its ERP name
    assert.deepEqual(Y.accounts, [{ key: 'Harbor Dental Center', name: 'Harbor Dental Center', clinicId: 'g1', net: 200, qty: 1, invoices: 1, ignored: false },
      { key: 'Amber Dental Clinic', name: 'Amber Dental Clinic', clinicId: 'm1', net: 60, qty: 1, invoices: 1, ignored: false },
      { key: 'My Fatoorah', name: 'My Fatoorah', clinicId: null, net: 12, qty: 1, invoices: 1, ignored: false },
      { key: null, name: 'Marketing Philips', clinicId: null, net: 5, qty: 1, invoices: 1, ignored: true }]);
    assert.deepEqual(Y.people, [{ rep: G, net: 200 }, { rep: M, net: 77 }]);
    // the brand's spelling as the screen holds it, or the DSR's: the same product
    assert.deepEqual(core.execDrill(d, { reps, product: { name: 'sonicare 4300', brand: 'Philips Sonicare' } }), Y);
    // one person: her part
    const mine = core.execDrill(d, { reps, rep: M, product: { name: p.name, brand: p.brand } });
    assert.deepEqual([mine.total, mine.people, mine.accounts.map(x => x.name)], [77, [{ rep: M, net: 77 }], ['Amber Dental Clinic', 'My Fatoorah', 'Marketing Philips']]);
    // every product of the month
    D.byProduct.rows.forEach(x => { const Z = core.execDrill(d, { reps, product: { name: x.name, brand: x.brand } });
      assert.equal(Z.total, x.net, x.name); assert.equal(Z.accounts.reduce((s, z) => s + z.net, 0), x.net, x.name); assert.equal(Z.people.reduce((s, z) => s + z.net, 0), x.net, x.name); });
    assert.equal(core.execDrill(d, { reps, product: { name: 'No Such Product', brand: 'philips' } }), null);
    assert.equal(core.execDrill(d, { reps, brand: 'tepe', product: { name: p.name, brand: p.brand } }), null);   // not in that brand's view
  });

  test('a clinic handed over: its lines from repSince count for the new owner, the closed months never move', () => {
    const moved = CLINICS.map(c => c.id === 'm2' ? Object.assign({}, c, { rep: R, prevRep: M, repSince: '2026-10-01' }) : c);
    const d = data({ clinics: moved }), D = core.execDashboard(d, { reps });
    assert.deepEqual(D.byPerson.map(p => p.amount), reps.map(r => core.monthAchievement(r, d).amount));
    assert.deepEqual(D.byPerson.map(p => p.amount), [211, 185, 200]);                       // Birch's 20 on 4 Oct is Renova's now
    assert.deepEqual([D.sameDays.byRep[M].previous, D.sameDays.byRep[R].previous], [330, 70]);   // 1–8 Sep stay as they were
    assert.deepEqual(core.execDashboard(d, { reps, month: '2026-09' }).byPerson.map(p => p.amount), [440, 70, 300]);
    assert.deepEqual(D.customers.accounts.find(a => a.name === 'Birch Dental Center').reps, [R]);
    // its history is the customer's own: it bought under Mariam, it is Renova's to act on now
    assert.deepEqual(core.execDashboard(d, { reps, rep: R }).act.under.map(x => [x.name, x.owner, x.average]), [['Birch Dental Center', R, 196.667]]);
  });

  test('a target the Today card shows from another month is used as it does, and named', () => {
    const later = Object.assign({}, TARGETS, { [M]: Object.assign({}, TARGETS[M], { month: '2026-11' }) });
    assert.deepEqual(core.execDashboard(data({ targets: later }), { reps }).target, { amount: 1800, people: [M, R], none: [G], stale: [{ rep: M, month: '2026-11' }] });
  });

  test('the dashboard and its drill-downs read the data and write nothing into it', () => {
    const d = data(), before = JSON.stringify(d), keys = Object.keys(d).sort();
    const D = core.execDashboard(d, { reps });
    core.execDrill(d, { reps, account: D.customers.accounts[0].key });
    core.execDrill(d, { reps, product: { name: D.byProduct.rows[0].name, brand: D.byProduct.rows[0].brand } });
    core.execDashboard(d, { reps, rep: M, brand: 'TePe', month: '2026-08' });
    assert.equal(JSON.stringify(d), before); assert.deepEqual(Object.keys(d).sort(), keys);
  });

  test('people off the team the files still credit are named with their own figure, never added to the team\'s', () => {
    const es = sales(), oct = es.periods.find(p => p.id === 'oct');
    oct.repMap = Object.assign({}, repMap, { 'Former Sample': 'Former Rep' });
    oct.rows.push(row('2026-10-03', 'SINV7313', 'Walk-in Sample Co', 40, 'Former Sample', 'p'), row('2026-10-04', 'SINV7314', 'Walk-in Sample Co', 15, 'Former Sample', 'i'));
    const d = data({ erpSales: es });
    const D = core.execDashboard(d, { reps });
    assert.deepEqual([D.sales.amount, D.sales.offTeam], [596, [{ rep: 'Former Rep', amount: 55 }]]);
    assert.deepEqual(core.execDashboard(d, { reps, brand: 'Philips Sonicare' }).sales.offTeam, [{ rep: 'Former Rep', amount: 40 }]);
    assert.deepEqual(core.execDashboard(d, { reps, brand: 'TePe' }).sales.offTeam, []);          // no line of that brand
    assert.deepEqual(core.execDashboard(d, { reps, rep: M }).sales.offTeam, []);
    assert.ok(!D.customers.accounts.some(a => a.name === 'Walk-in Sample Co'));
  });

  test('customers to act on: a Closed clinic is never one, a closed month whose files stop early is judged to that day', () => {
    // Birch, under-performing in October, is now marked Closed: not one to act on
    const closed = CLINICS.map(c => c.id === 'm2' ? Object.assign({}, c, { cls: 'Closed' }) : c);
    assert.deepEqual(core.execDashboard(data({ clinics: closed }), { reps }).act.under, []);
    // September, its file to the 20th only: Birch 1–20 Sep (210) against 1–20 of Jun–Aug the files hold (Jul 200, Aug 180)
    const es = sales(), sep = es.periods.find(p => p.id === 'sep');
    sep.to = '2026-09-20'; sep.rows = sep.rows.filter(r => r[0] <= '2026-09-20');
    const S = core.execDashboard(data({ erpSales: es }), { reps, month: '2026-09' });
    assert.deepEqual([S.act.day, S.act.prior.map(p => p.to)], [20, ['2026-08-20', '2026-07-20']]);
    const full = core.execDashboard(data(), { reps, month: '2026-09' });
    assert.deepEqual([full.act.day, full.act.prior.map(p => p.to)], [30, ['2026-08-31', '2026-07-31']]);
  });

  test('speed: a team of 3, 12 months of invented lines (30,000), one call well under a second', () => {
    // invented names and numbers only (built here, never committed as data)
    const W = ['Amber', 'Birch', 'Cobalt', 'Dune', 'Ember', 'Fern', 'Garnet', 'Harbor', 'Indigo', 'Jasper', 'Kestrel', 'Linden', 'Maple', 'Nectar', 'Onyx', 'Pebble', 'Quartz', 'Raven', 'Sable', 'Tulip'];
    const P3 = ['Rep A', 'Rep B', 'Rep C'], SM = ['Seller A', 'Seller B', 'Seller C'], rm = { [SM[0]]: P3[0], [SM[1]]: P3[1], [SM[2]]: P3[2] };
    const cl = Array.from({ length: 300 }, (_, i) => ({ id: 'c' + i, name: W[i % 20] + ' ' + W[Math.floor(i / 20) % 20] + ' Dental ' + i, rep: P3[i % 3], cls: ['A', 'B', 'C'][i % 3] }));
    const BR = [['Intensiv', 'Strip'], ['Philips Sonicare', 'Brush'], ['TePe', 'Interdental'], ['Brand D', 'Composite'], ['Brand E', 'Bond']];
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let doc = 1; const periods = [];
    for(let k = 0; k < 12; k++){
      const first = new Date(2025, 11 + k, 1), y = first.getFullYear(), mo = String(first.getMonth() + 1).padStart(2, '0');
      const last = k === 11 ? 12 : new Date(y, first.getMonth() + 1, 0).getDate(), rows = [];
      for(let n = 0; n < 2500; n++){
        const day = y + '-' + mo + '-' + String(1 + Math.floor(rnd() * last)).padStart(2, '0'), ci = Math.floor(rnd() * 330);
        const b = BR[Math.floor(rnd() * BR.length)], prod = b[1] + ' ' + (1 + Math.floor(rnd() * 12)), sm = SM[ci < 300 ? ci % 3 : Math.floor(rnd() * 3)];
        const cust = ci < 300 ? cl[ci].name : 'Trader ' + ci, net = Math.round(rnd() * 200000) / 1000, back = rnd() < 0.03;
        rows.push(back ? [day, 'R' + doc++, 1, prod, -1, 0, -net, net, sm, b[0], cust, 'Clinics', 0, ''] : [day, 'I' + doc++, 0, prod, 1 + Math.floor(rnd() * 5), net, net, 0, sm, b[0], cust, 'Clinics', 0, '']);
      }
      periods.push({ id: 'p' + k, from: y + '-' + mo + '-01', to: y + '-' + mo + '-' + String(last).padStart(2, '0'), repMap: rm, rows });
    }
    const big = { today: '2026-11-12', targets: { [P3[0]]: { revenue: 30000, month: '2026-11', brands: { Intensiv: 10000 } }, [P3[1]]: { revenue: 25000, month: '2026-11' } },
      erpSales: { returnPolicy: 'origin', periods }, clinics: cl, erpMap: {}, visits: cl.map((c, i) => ({ id: 'v' + i, clinicId: c.id, rep: c.rep, date: '2026-11-0' + (1 + i % 9), orderTaken: i % 4 === 0, orderTotal: 50 })),
      tasks: [], events: [], dayPlans: {} };
    assert.equal(periods.reduce((s, p) => s + p.rows.length, 0), 30000);
    const t0 = process.hrtime.bigint(), D = core.execDashboard(big, { reps: P3 }), ms = Number(process.hrtime.bigint() - t0) / 1e6;
    assert.ok(ms < 2000, 'execDashboard took ' + Math.round(ms) + ' ms');                    // measured here: 0.17–0.28 s (without the shared pass: 3.6 s)
    assert.equal(D.sales.amount, Math.round(P3.reduce((s, r) => s + core.monthAchievement(r, big).amount, 0) * 1000) / 1000);
    assert.equal(D.ytd.months.length, 11);
    const t1 = process.hrtime.bigint(), X = core.execDrill(big, { reps: P3, account: D.customers.accounts[0].key }), ms2 = Number(process.hrtime.bigint() - t1) / 1e6;
    assert.ok(ms2 < 1000, 'execDrill took ' + Math.round(ms2) + ' ms');                         // measured here: about 0.04 s
    assert.equal(X.total, D.customers.accounts[0].net);
  });

  // ---- the review of the main screen (13 Nov) ----
  test('nothing to compare, and why: this month has no figure yet (the month before may be held), or the month before has none of the people measured now', () => {
    // 3 November, no November file: October is in the files for everyone, yet there is nothing to compare — this month has no figure
    const nov = core.execDashboard(data({ today: '2026-11-03' }), { reps });
    assert.deepEqual([nov.sameDays.measured, nov.sameDays.why, nov.sameDays.people, nov.sameDays.left], [false, 'nocurrent', [], []]);
    assert.ok(reps.every(r => core.monthAchievement(r, at(data(), '2026-10-31')).basis === 'erp'));
    // Dr. Ghaith is in no file of 2025: a year before has none of him; Mariam and Renova are compared
    const D = core.execDashboard(data(), { reps });
    assert.deepEqual([D.lastYear.measured, D.lastYear.why, D.lastYear.left], [false, 'noprevious', reps]);
    assert.deepEqual([D.sameDays.measured, D.sameDays.why], [true, null]);
    // one person whose month the files do not hold: this month, not the one before
    const es = sales(), oct = es.periods.find(p => p.id === 'oct');
    oct.rows = oct.rows.filter(r => r[8] === MS); oct.repMap = { [MS]: M };
    assert.equal(core.execDashboard(data({ erpSales: es }), { reps, rep: R }).sameDays.why, 'nocurrent');
  });

  test('the month day by day for the people with a target and a figure (pair): their days add up to the achievement, everyone\'s to the month figure', () => {
    const D = core.execDashboard(data(), { reps });
    const tot = days => Math.round(days.reduce((s, x) => s + x.net * 100, 0)) / 100;
    assert.deepEqual(D.daily.pair.people, [M, R]);                                          // Dr. Ghaith has no target
    assert.equal(tot(D.daily.pair.days), D.achievement.achieved); assert.equal(D.achievement.achieved, 396);
    assert.equal(tot(D.daily.days), D.sales.amount); assert.equal(D.sales.amount, 596);
    assert.deepEqual(D.daily.pair.days.map(x => x.date), D.daily.days.map(x => x.date));
    assert.equal(D.daily.pair.days.find(x => x.date === '2026-10-06').net, 120);            // Renova's 120 that day; Dr. Ghaith's 200 is not in it
    assert.equal(core.execDashboard(data({ targets: {} }), { reps }).daily.pair, null);     // nobody with a target: no pair
  });

  test('the week so far by the month card\'s rules: field visits once, the orders each person logged, the week\'s lines of the people the files hold', () => {
    const d = data(), W = core.execWeek(d, { reps });
    // 8 Oct (Thu): the week from Sun 4 Oct. Field visits v2, v3 (joint), v4, v7; orders v3 (Renova's), v6 (Mariam's phone order)
    assert.deepEqual([W.from, W.to, W.visits, W.orders, W.value], ['2026-10-04', '2026-10-08', 4, 2, 105]);
    assert.deepEqual([W.sales.measured, W.sales.amount, W.sales.to, W.sales.people, W.sales.missing], [true, 446, '2026-10-08', reps, []]);
    // Mariam: her field visits (v2, and v3 she joined), only the order she logged (v6) — never Renova's v3
    const m = core.execWeek(d, { reps, rep: M });
    assert.deepEqual([m.visits, m.orders, m.value, m.sales.amount], [2, 1, 60, 81]);       // 20 + 60 + 12 + 5 + 9 − 25
    const D = core.execDashboard(d, { reps, rep: M });
    assert.ok(m.orders <= D.orders.count && m.sales.amount <= D.sales.amount);
    // a person the files do not hold this month: named, never a 0
    const es = sales(), oct = es.periods.find(p => p.id === 'oct');
    oct.rows = oct.rows.filter(r => r[8] !== RS); oct.repMap = { [MS]: M, [GS]: G };
    const r = core.execWeek(data({ erpSales: es }), { reps, rep: R });
    assert.deepEqual([r.sales.measured, r.sales.amount, r.sales.missing], [false, null, [{ rep: R, why: 'notinfiles', month: '2026-10' }]]);
    const t = core.execWeek(data({ erpSales: es }), { reps });
    assert.deepEqual([t.sales.people, t.sales.amount, t.sales.missing.map(x => x.rep)], [[M, G], 281, [R]]);
    // no file reaches into the week: no sales figure at all
    assert.equal(core.execWeek(data({ today: '2026-10-13' }), { reps }).sales, null);
    // a week that began in the month before: that month must be in the files to its end (1 Oct: the week from Sun 27 Sep)
    const w1 = core.execWeek(data({ today: '2026-10-01' }), { reps, rep: M });
    assert.deepEqual([w1.from, w1.sales.measured, w1.sales.amount], ['2026-09-27', true, 150]);
    const es2 = sales(), sep = es2.periods.find(p => p.id === 'sep'); sep.to = '2026-09-22'; sep.rows = sep.rows.filter(x => x[0] <= '2026-09-22');
    assert.deepEqual(core.execWeek(data({ today: '2026-10-01', erpSales: es2 }), { reps, rep: M }).sales.missing, [{ rep: M, why: 'short', month: '2026-09' }]);
  });

  test('a planned clinic is visited by a field visit she was on — the Today plan, the missed plans and the e-mail say the same', () => {
    const plans = { '2026-10-06': { [M]: [{ id: 'm1', note: '' }, { id: 'm2', note: '' }], [R]: [{ id: 'r1', note: '' }] } };
    const visits = [{ date: '2026-10-06', rep: M, clinicId: 'm1', callOnly: true },               // a call is not a visit
      { date: '2026-10-06', rep: M, clinicId: 'm2', orderOnly: true, orderTaken: true },           // nor is a phone order
      { date: '2026-10-06', rep: M, withRep: R, clinicId: 'r1' }];                                 // a joint field visit fulfils both
    const keys = core.planVisitKeys(visits);
    assert.deepEqual([...keys].sort(), ['2026-10-06|Mariam|r1', '2026-10-06|Renova|r1']);
    assert.deepEqual(core.missedPlans(plans, visits, '2026-10-08').map(m => m.rep + ':' + m.clinicId), ['Mariam:m1', 'Mariam:m2']);
    const ev = core.dailyDigest({ kind: 'evening', data: Object.assign(data({ today: '2026-10-06', visits }), { dayPlans: plans }), reps: [M, R] });
    assert.match(ev.text, /مخطط: 2 · تمت: 0 · لم تتم: Amber Dental Clinic، Birch Dental Center/);
    assert.match(ev.text, /مخطط: 1 · تمت: 1/);
  });

  // ---- the home screen's series (the owner's picture, 15 Nov): each one's last point is the figure the screen gives ----
  test('home series: the weekly bars — the month in four weeks (1–7, 8–14, 15–21, 22–end), the running week\'s bar is the month figure, the target point the pace that day', () => {
    const d = data(), D = core.execDashboard(d, { reps }), days = D.daily.pair.days;
    const W = core.homeWeeks('2026-10', days, D.achievement.target);
    assert.deepEqual(W.map(w => [w.week, w.from, w.to]), [[1, '2026-10-01', '2026-10-07'], [2, '2026-10-08', '2026-10-14'], [3, '2026-10-15', '2026-10-21'], [4, '2026-10-22', '2026-10-31']]);
    assert.equal(W[1].current, true); assert.equal(W[1].at, '2026-10-08');
    assert.equal(W[1].achieved, D.achievement.achieved);                     // the running week's bar = the month's figure (the people with a target)
    assert.equal(W[0].achieved, Math.round(days.filter(x => x.date <= '2026-10-07').reduce((a, x) => a + x.net, 0) * 1000) / 1000);
    assert.deepEqual([W[2].achieved, W[3].achieved], [null, null]);            // weeks after the last line: no bar
    const wd = D.perDay.workdays;                                               // the pace on the day of the figure: target × done ÷ total
    assert.equal(W[1].pace, Math.round(D.achievement.target * wd.done / wd.total * 1000) / 1000);
    assert.equal(W[3].pace, D.achievement.target);                              // at the month's end the line reaches the target
    assert.equal(W[0].pace, Math.round(D.achievement.target * core.workingDaysBetween('2026-10-01', '2026-10-07') / 21 * 1000) / 1000);
    // the team's lines (everyone's, no target): the bars still add up to the figure, no target points
    const all = core.homeWeeks('2026-10', D.daily.days, null);
    assert.equal(all[1].achieved, D.sales.amount); assert.equal(all[0].pace, null);
    // February: the fourth week runs to the 28th; a file that ends in week 3 leaves week 4 empty
    const feb = core.homeWeeks('2026-02', [{ date: '2026-02-01', net: 10 }, { date: '2026-02-16', net: 5 }], 100);
    assert.deepEqual(feb.map(w => [w.to, w.achieved, w.current]), [['2026-02-07', 10, false], ['2026-02-14', 10, false], ['2026-02-21', 15, true], ['2026-02-28', null, false]]);
    assert.equal(feb[3].pace, 100);
    assert.deepEqual(core.homeWeeks('2026-10', [], 500).map(w => w.achieved), [null, null, null, null]);   // no lines: no bar at all
  });

  test('home series: field visits a working day — the last point is today\'s field visits of the view\'s people, a joint visit once, Fri/Sat skipped', () => {
    const vs = VISITS.concat([{ id: 'w1', clinicId: 'm1', rep: M, date: '2026-10-08' }, { id: 'w2', clinicId: 'r1', rep: R, withRep: M, date: '2026-10-08' },
      { id: 'w3', clinicId: 'm2', rep: M, date: '2026-10-08', callOnly: true }, { id: 'w4', clinicId: 'm2', rep: M, date: '2026-10-01' }]);
    const H = core.homeVisitDays(vs, [M, R], '2026-10-08', 10);
    assert.equal(H.days.length, 10); assert.equal(H.days[9].date, '2026-10-08');
    assert.ok(H.days.every(x => x.date === '2026-10-08' || core.isWorkday(x.date)));
    assert.equal(H.today, 2); assert.equal(H.days[9].count, 2);                // the joint visit once for the team; the call is not a visit
    assert.equal(H.today, vs.filter(v => v.date === '2026-10-08' && core.isFieldVisit(v) && ([M, R].includes(v.rep) || [M, R].includes(v.withRep))).length);
    assert.equal(H.weekAgoDate, '2026-10-01'); assert.equal(H.weekAgo, 2);     // v1 and w4 on Thursday 1 October
    assert.equal(core.homeVisitDays(vs, [R], '2026-10-08', 10).today, 1);      // Renova: the joint visit she led
    assert.equal(core.homeVisitDays(vs, [M], '2026-10-10', 10).days[9].date, '2026-10-10');   // a Saturday: today is still the last point
  });

  test('home series: the forecast day by day — the last point is execDashboard\'s forecast when everyone\'s lines end on the same day', () => {
    const d = data(), D = core.execDashboard(d, { reps });
    const F = core.homeForecastDays('2026-10', D.daily.pair.days);
    assert.equal(F[F.length - 1].date, D.daily.to);
    assert.ok(Math.abs(F[F.length - 1].forecast - D.forecast.forTarget) <= 0.02, F[F.length - 1].forecast + ' vs ' + D.forecast.forTarget);
    const all = core.homeForecastDays('2026-10', D.daily.days);
    assert.ok(Math.abs(all[all.length - 1].forecast - D.forecast.amount) <= 0.03);
    assert.equal(core.homeForecastDays('2026-11', [{ date: '2026-11-01', net: 5 }])[0].forecast, Math.round(5 / 1 * core.workingDaysBetween('2026-11-01', '2026-11-30') * 1000) / 1000);   // 1 Nov 2026 is a Sunday
    assert.equal(core.homeForecastDays('2026-08', [{ date: '2026-08-01', net: 5 }])[0].forecast, null);   // a Saturday before any working day
  });

  test('home series: the KPI score month by month — the running month is the average of the people\'s kpiScorecard totals, a month without a visit has none', () => {
    const d = data(), K = core.homeKpiMonths(d, { reps, months: 3 });
    assert.deepEqual(K.months.map(m => m.month), ['2026-08', '2026-09', '2026-10']);
    const tot = r => core.kpiScorecard(d, { rep: r, from: '2026-10-01', to: '2026-10-08' }).total;
    const cur = reps.map(tot).filter(x => x != null);
    assert.equal(K.current, Math.round(cur.reduce((a, b) => a + b, 0) / cur.length));
    assert.equal(K.months[2].score, K.current);
    assert.equal(K.months[0].score, null);                                      // nobody logged a visit or a call in August
    const sep = [M, R].map(r => core.kpiScorecard(d, { rep: r, from: '2026-09-01', to: '2026-09-30' }).total);   // Dr. Ghaith logged nothing in September
    assert.equal(K.months[1].score, Math.round((sep[0] + sep[1]) / 2));
    // the same days of September (1–8): nobody logged anything then — no comparison, no ▲/▼
    assert.deepEqual([K.sameDays.month, K.sameDays.to, K.sameDays.score, K.delta], ['2026-09', '2026-09-08', null, null]);
    const one = core.homeKpiMonths(d, { reps: [M], months: 2 });
    assert.equal(one.current, tot(M));
  });

  test('home series: the KPI months with past scores handed back (known) — the same result, and only the running month is worked out again', () => {
    const d = data(), full = core.homeKpiMonths(d, { reps, months: 3 });
    const known = {}; full.months.slice(0, -1).forEach(m => { known[m.month] = m.score; });
    const again = core.homeKpiMonths(d, { reps, months: 3, known, knownSame: { to: full.sameDays.to, score: full.sameDays.score } });
    assert.deepEqual(again, full);                                              // nothing changes when the lists are the same
    // what is handed back is taken as given for the months that are over; the running month never is
    const forced = core.homeKpiMonths(d, { reps, months: 3, known: { '2026-08': 11, '2026-09': 22, '2026-10': 33 }, knownSame: { to: full.sameDays.to, score: 44 } });
    assert.deepEqual(forced.months.map(m => m.score), [11, 22, full.current]);
    assert.equal(forced.current, full.current); assert.equal(forced.sameDays.score, 44); assert.equal(forced.delta, full.current - 44);
    // the same days kept for another day of the month are not used
    const stale = core.homeKpiMonths(d, { reps, months: 3, known, knownSame: { to: '2026-09-07', score: 44 } });
    assert.equal(stale.sameDays.score, full.sameDays.score);
  });

  test('home series: the KPI months of a month that is over (opts.month, v131) — they end on it, run to its last day, and compare with all of the month before', () => {
    const d = data(), run = core.homeKpiMonths(d, { reps, months: 3 });   // today: 8 October 2026
    const K = core.homeKpiMonths(d, { reps, months: 3, month: '2026-09' });
    assert.deepEqual(K.months.map(m => m.month), ['2026-07', '2026-08', '2026-09']);
    assert.equal(K.months[2].to, '2026-09-30'); assert.equal(K.closed, true); assert.equal(run.closed, false);
    assert.equal(K.current, run.months[1].score);                               // September's score, as the running series has it
    const sep = [M, R].map(r => core.kpiScorecard(d, { rep: r, from: '2026-09-01', to: '2026-09-30' }).total);
    assert.equal(K.current, Math.round((sep[0] + sep[1]) / 2));
    assert.deepEqual([K.sameDays.month, K.sameDays.to], ['2026-08', '2026-08-31']); // all of August, not "the same days"
    // the running month given, a month to come, or nothing: the running month's series, as before
    assert.deepEqual(core.homeKpiMonths(d, { reps, months: 3, month: '2026-10' }), run);
    assert.deepEqual(core.homeKpiMonths(d, { reps, months: 3, month: '2026-11' }), run);
    assert.deepEqual(core.homeKpiMonths(d, { reps, months: 3, month: 'x' }), run);
  });

  test('home series: the target card\'s ring says the achievement to one decimal (pct1), the same division as pct', () => {
    const D = core.execDashboard(data(), { reps });
    assert.equal(D.achievement.pct1, Math.round(D.achievement.achieved / D.achievement.target * 1000) / 10);
    assert.equal(Math.round(D.achievement.pct1), D.achievement.pct);
  });
});

describe('start-up speed (v126): the wins are worked out once per list of lines', () => {
  // packed ERP row: [date, doc, type(1=return), product, qty, gross, net, sret, salesman, brand, customer, cls, dsret, ref]
  const row = (d, doc, cust, prod, net) => [d, doc, 0, prod, 1, net, net, 0, 'Mariam Sample', 'Intensiv', cust, 'Clinics', 0, ''];
  const clinics = [{ id: 'a', name: 'Alpha Dental', rep: 'Mariam', cls: 'A', doctors: [] }, { id: 'b', name: 'Beta Clinic', rep: 'Mariam', cls: 'B', doctors: [] }];
  const data = { today: '2026-10-20', clinics, erpMap: {}, targets: {}, visits: [], dayPlans: {}, events: [],
    erpSales: { periods: [{ id: 'p', from: '2026-05-01', to: '2026-10-20', repMap: { 'Mariam Sample': 'Mariam' }, rows: [
      row('2026-05-04', 'S1', 'Alpha Dental', 'Strip', 50), row('2026-10-02', 'S2', 'Alpha Dental', 'Brush', 70),           // back after 60+ days, a product new to her
      row('2026-09-03', 'S3', 'Beta Clinic', 'Strip', 65), row('2026-10-05', 'S4', 'Beta Clinic', 'Strip', 40),               // a regular
      row('2026-10-06', 'S5', 'Gamma Smile Clinic', 'Strip', 30), row('2026-10-07', 'S6', 'Marketing Sample', 'Strip', 10)] }] } };
  const periods = [['2026-10-01', '2026-10-20'], ['2026-09-01', '2026-09-30'], ['2026-10-01', '2026-10-07'], ['2026-05-01', '2026-05-31']];
  const score = (rows, f, t) => core.kpiScorecard(data, { rep: 'Mariam', from: f, to: t, rows });
  test('every period on one list scores as on a fresh copy of it (nothing of one range leaks into another)', () => {
    const rows = core.erpAttributedRows(data);
    periods.concat(periods.slice().reverse()).forEach(([f, t]) => assert.deepEqual(score(rows, f, t), score(rows.slice(), f, t), f + '…' + t));
  });
  test('a list that grew is worked out again', () => {
    const rows = core.erpAttributedRows(data);
    const before = score(rows, '2026-10-01', '2026-10-20');
    rows.push(...core.erpAttributedRows(Object.assign({}, data, { erpSales: { periods: [{ id: 'q', from: '2026-10-08', to: '2026-10-08', repMap: { 'Mariam Sample': 'Mariam' }, rows: [row('2026-10-08', 'S7', 'Delta Dental Care', 'Strip', 20)] }] } })));
    const after = score(rows, '2026-10-01', '2026-10-20');
    assert.deepEqual(after, score(rows.slice(), '2026-10-01', '2026-10-20'));
    assert.notDeepEqual(after, before);
  });
});

describe('alerts center (v121)', () => {
  // The bell's rules: each alert says why it shows, shows when it should and
  // not when it should not, a rep never gets a supervisor-only type, the same
  // thing is never listed twice, and every line has its Arabic.
  const i18n = require('../www/js/i18n.js');
  const M = 'Mariam', R = 'Renova', G = 'Dr. Ghaith', MS = 'Mariam Sample', RS = 'Ranova Sample Person';
  const TODAY = '2026-11-11';                                   // a Wednesday
  const at = (h, mi) => new Date(2026, 10, 11, h, mi || 0).getTime();
  const row = (d, doc, cust, net, sm) => [d, doc, 0, 'Waterpik Cordless Plus', 1, net, net, 0, sm, 'Waterpik', cust, 'Clinics', 0, ''];
  const repMap = { [MS]: M, [RS]: R };
  const C = (id, name, rep, x) => Object.assign({ id, name, rep, cls: 'B', doctors: [] }, x || {});
  const CLINICS = [C('m1', 'Amberline Clinic', M, { cls: 'A' }), C('m2', 'Birchwood Center', M, { nextFollowUp: '2026-11-05' }),
    C('m3', 'Cobaltia Clinic', M), C('m4', 'Dunevale Dental', M, { nextFollowUp: TODAY }),
    C('m5', 'Old Closed Clinic', M, { cls: 'Closed', nextFollowUp: '2026-10-01' }), C('m6', 'Emberly Clinic', M),
    C('r1', 'Fernhill Center', R, { nextFollowUp: '2026-11-01' }), C('r2', 'Garnetta Center', R), C('r3', 'Harborview Clinic', R)];
  const OCT = [row('2026-10-03', 'SINV1', 'Amberline Clinic', 800, MS), row('2026-10-04', 'SINV2', 'Birchwood Center', 500, MS),
    row('2026-10-05', 'SINV3', 'Emberly Clinic', 60, MS), row('2026-10-06', 'SINV4', 'Fernhill Center', 600, RS),
    row('2026-10-20', 'SINV5', 'Fernhill Center', 300, RS), row('2026-10-02', 'SINV6', 'My Fatoorah', 400, MS),
    row('2026-10-03', 'SINV7', 'Marketing Philips', 200, MS)];
  const NOV = [row('2026-11-02', 'SINV11', 'Amberline Clinic', 100, MS), row('2026-11-03', 'SINV12', 'Birchwood Center', 480, MS),
    row('2026-11-04', 'SINV13', 'Garnetta Center', 900, RS), row('2026-11-02', 'SINV14', 'My Fatoorah', 420, MS)];
  const PERIODS = () => [{ id: 'oct', from: '2026-10-01', to: '2026-10-31', repMap, rows: OCT }, { id: 'nov', from: '2026-11-01', to: '2026-11-09', repMap, rows: NOV }];
  const DATA = () => ({
    clinics: CLINICS.map(c => Object.assign({}, c)),
    visits: [{ id: 'v1', clinicId: 'm1', rep: M, date: '2026-11-09' }, { id: 'v2', clinicId: 'm6', rep: M, date: TODAY },
      { id: 'v3', clinicId: 'r2', rep: R, date: TODAY, callOnly: true }],
    dayPlans: { '2026-11-05': { [M]: [{ id: 'm2', note: '📅 Follow-up due' }] }, '2026-11-09': { [M]: [{ id: 'm3', note: '' }, 'm1'] },
      '2026-11-08': { [R]: ['r3', 'r1'] }, '2026-11-10': { [M]: ['m6'] }, [TODAY]: { [R]: ['r2', 'r3'] }, '2026-10-20': { [M]: ['m3'] } },
    events: [{ id: 'e1', date: TODAY, rep: 'all', title: 'Team meeting', type: 'Meeting' }, { id: 'e2', kind: 'issue', at: TODAY + 'T09:00:00', rep: R }],
    targets: { [M]: { revenue: 10000, month: '2026-11' }, [R]: { revenue: 2000, month: '2026-11' } },
    erpSales: { returnPolicy: 'origin', periods: PERIODS() }, erpMap: { 'Marketing Philips': '@ignore' } });
  const run = (who, o) => {
    o = o || {};
    const role = who === G ? 'supervisor' : 'rep';
    const data = o.data || DATA();
    return core.alertsFor({ today: o.today || TODAY, now: o.now || at(13, 30), hour: o.hour != null ? o.hour : 13, user: { name: who, role },
      reps: o.reps || [M, R], team: o.team || [M, R, G], data, settings: o.settings || null, device: o.device || {}, cache: o.cache, fmtDate: o.fmtDate, monthLabel: o.monthLabel, responseHours: o.responseHours });
  };
  const ids = list => list.map(a => a.id);
  const one = (list, id) => list.find(a => a.id === id);
  const lines = a => [a.title].concat(a.why || [], (a.items || []).map(i => i.text), (a.items || []).map(i => i.note).filter(Boolean));

  test('a rep sees her own: the target at risk first, then overdue follow-ups, missed plans, customers buying less', () => {
    const m = run(M);
    assert.deepEqual(ids(m), ['target:Mariam:2026-11', 'overdue:Mariam', 'missed:Mariam', 'drop:Mariam:2026-11']);
    assert.deepEqual(ids(run(R)), ['overdue:Renova', 'missed:Renova', 'drop:Renova:2026-11']);
    m.concat(run(R)).forEach(a => assert.ok(!core.ALERT_SUP_ONLY[a.type], a.id + ' is supervisor-only'));
  });
  test('the supervisor sees everyone\'s, one alert per person, and his own types', () => {
    const g = run(G);
    assert.deepEqual(ids(g), ['target:Mariam:2026-11', 'overdue:Mariam', 'overdue:Renova', 'missed:Mariam', 'missed:Renova',
      'noActivity:Renova:2026-11-11', 'drop:Mariam:2026-11', 'drop:Renova:2026-11']);
    assert.equal(one(g, 'overdue:Mariam').title, 'Mariam: 1 follow-up overdue');
    assert.equal(one(g, 'target:Mariam:2026-11').title, 'Mariam: month target at risk');
    assert.equal(new Set(ids(g)).size, g.length, 'every id once');
  });
  test('overdue follow-ups: only dates that passed, closed clinics out, each item opens its clinic', () => {
    const a = one(run(M), 'overdue:Mariam');
    assert.deepEqual(a.items, [{ clinicId: 'm2', ref: 'c:m2', text: 'Birchwood Center — was due Nov 5 (6 days ago)' }]);   // m4 is due today, m5 is closed (ref: what a dismissal covers, alerts review U2)
    assert.equal(a.open.screen, 'followups');
    assert.equal(one(run(R), 'overdue:Renova').items[0].text, 'Fernhill Center — was due Nov 1 (10 days ago)');
  });
  test('missed plans: the last 14 days, not visited on the day nor since; an overdue follow-up is never listed twice', () => {
    const a = one(run(M), 'missed:Mariam');
    // m2's plan is its overdue follow-up (folded), m1 was visited that day, m6 was visited since, Oct 20 is past the window
    assert.deepEqual(a.items, [{ clinicId: 'm3', ref: 'c:m3@2026-11-09', date: '2026-11-09', text: 'Cobaltia Clinic — planned Nov 9' }]);
    assert.equal(a.title, '1 planned visit missed');
    const r = one(run(R), 'missed:Renova');
    assert.deepEqual(r.items.map(i => i.clinicId), ['r3']);                 // r1 is under overdue follow-ups
    const g = run(G), seen = {};
    g.filter(x => x.type === 'overdue' || x.type === 'missed').forEach(x => x.items.forEach(i => { const k = x.rep + '|' + i.clinicId; assert.ok(!seen[k], 'twice: ' + k); seen[k] = 1; }));
    // two dates for the same clinic: one line, both dates
    const d = DATA(); d.dayPlans['2026-11-04'] = { [M]: ['m3'] };
    const two = one(run(M, { data: d }), 'missed:Mariam');
    assert.equal(two.title, '2 planned visits missed');
    assert.deepEqual(two.items.map(i => i.text), ['Cobaltia Clinic — planned Nov 4, Nov 9']);
  });
  test('no field visit by the hour: supervisor only, working days, after the hour; calls named but not counted', () => {
    const a = one(run(G), 'noActivity:Renova:2026-11-11');
    assert.equal(a.title, 'Renova: no field visit logged today by 12:00');
    assert.deepEqual(a.why, ['Checked after 12:00 on a working day (the hour is set in alert settings). Only field visits count — calls and phone orders do not.',
      'Logged today: 1 call, 0 phone orders.', "Today's plan: 2 clinics.", 'In the calendar today: Team meeting (Meeting).']);
    assert.deepEqual(a.open, { screen: 'calendar', rep: R });
    assert.ok(!run(G).some(x => x.id === 'noActivity:Mariam:2026-11-11'), 'Mariam logged a field visit today');
    assert.ok(!run(G, { hour: 11 }).some(x => x.type === 'noActivity'), 'before the hour');
    assert.ok(!run(G, { settings: { noActivityHour: 14 } }).some(x => x.type === 'noActivity'), 'the supervisor\'s hour');
    assert.ok(!run(G, { today: '2026-11-13', now: new Date(2026, 10, 13, 13).getTime() }).some(x => x.type === 'noActivity'), 'Friday is the weekend');
    // a supervisor who sells is in REPS — never an alert about his own day
    assert.ok(!run(G, { reps: [M, R, G] }).some(x => x.id === 'noActivity:Dr. Ghaith:2026-11-11'));
    assert.ok(!run(M).some(x => x.type === 'noActivity') && !run(R).some(x => x.type === 'noActivity'));
  });
  test('target at risk: the month figure against an even pace in working days to the ERP cut-off, said in full', () => {
    const a = one(run(M), 'target:Mariam:2026-11');
    assert.equal(core.monthAchievement(M, Object.assign({ today: TODAY }, DATA())).amount, 1000);   // the Today card's figure
    assert.deepEqual(a.why, [
      'Achieved 1,000.000 KD of the 10,000.000 KD target (10%) — ERP sales files to Nov 9.',
      'Working days (Sun–Thu) to the ERP cut-off: 7 of 22. An even pace would be 3,181.818 KD (32%) by then.',
      'Pace: 31% of an even pace — below 90%, the pace rule of the Today card, the sales coach and the reports. At this pace the month ends near 3,142.857 KD.',   // (alerts review F1: one rule, no second percentage of the same ratio)
      'To reach the target: 600.000 KD a working day over the 15 working days left.']);
    assert.equal(a.title, 'Month target at risk');
    assert.deepEqual(a.open, { screen: 'coach', rep: M });           // the coach on Reports says the same, by the same rule
    assert.ok(!run(R).some(x => x.type === 'target'), 'Renova is at 141% of an even pace');
    const nofile = DATA(); nofile.erpSales.periods = nofile.erpSales.periods.filter(p => p.id === 'oct');
    assert.ok(!run(M, { data: nofile }).some(x => x.type === 'target'), 'no sales file this month: nothing measured');
    const early = DATA(); early.erpSales.periods[1] = Object.assign({}, early.erpSales.periods[1], { to: '2026-11-02', rows: NOV.filter(r => r[0] <= '2026-11-02') });
    assert.ok(!run(M, { data: early, today: '2026-11-03', now: new Date(2026, 10, 3, 13).getTime() }).some(x => x.type === 'target'), '2 working days: too early to call');
    const hit = DATA(); hit.targets[M].revenue = 900;
    assert.ok(!run(M, { data: hit }).some(x => x.type === 'target'), 'achieved already');
    assert.equal(core.alertSettings({ targetPacePct: 30 }).targetPacePct, undefined, 'no second pace limit beside the coach\'s');
  });
  test('target at risk: the sales coach\'s verdict, by the one rule both use (v122)', () => {
    // 1000 KD to Nov 9 (7 of 22 working days): a 3500 KD target expects 1113.640 KD by then — 89.8% of
    // an even pace. The coach says "behind" (below 90%); a rounded 90% must not hide the alert.
    const coachSays = d => { const ins = core.coachInsights({ erpMtd: core.erpMtd(Object.assign({ today: TODAY }, d)), today: TODAY, repFilter: M,
      visits: [], clinics: d.clinics, targets: d.targets, dayPlans: {} }).find(i => i.key === 'target-' + M); return ins ? ins.data.state : null; };
    [3000, 3500, 3509, 3600, 10000, 900].forEach(goal => {
      const d = DATA(); d.targets[M].revenue = goal;
      const alert = run(M, { data: d }).find(x => x.type === 'target' && x.id === 'target:Mariam:2026-11');
      assert.equal(!!alert, coachSays(d) === 'behind', goal + ' KD: the alert follows the coach (' + coachSays(d) + ')');
    });
    const d = DATA(); d.targets[M].revenue = 3500;
    const a = one(run(M, { data: d }), 'target:Mariam:2026-11');
    // the one pace rule's percentage, cut on its word's side (89.8 % → 89); the month-end figure with no second percentage
    // of the same ratio (it read "(90%)" beside "Pace: 89%" — alerts review F1)
    assert.equal(a.why[2], 'Pace: 89% of an even pace — below 90%, the pace rule of the Today card, the sales coach and the reports. At this pace the month ends near 3,142.857 KD.');
    const pc = core.paceOf(1000, 3500, 7, 22);
    assert.deepEqual([pc.state, pc.pct], ['behind', 89]);
    assert.deepEqual([core.paceOf(2854, 10000, 7, 22).state, core.paceOf(2854, 10000, 7, 22).pct], ['behind', 89]);   // 89.70 %: behind, never 90
    assert.deepEqual([core.paceOf(2864, 10000, 7, 22).state, core.paceOf(2864, 10000, 7, 22).pct], ['on', 90]);       // 90.01 %
    assert.deepEqual([core.paceOf(3182, 10000, 7, 22).state, core.paceOf(10000, 10000, 7, 22).state], ['ahead', 'hit']);
    assert.equal(a.why[3], 'To reach the target: 167.000 KD a working day over the 15 working days left.');   // the coach's own figure (KD/day, rounded up)
    const tp = core.targetPace(3500, 1000, TODAY, '2026-11-09');
    assert.deepEqual([tp.state, tp.workedSoFar, tp.totalWork, tp.daysLeft, tp.perDay], ['behind', 7, 22, 15, 167]);
    // a file that carries her covers the month, and no invoice of hers yet: the Today card and the alert count 0 KD
    // (monthAchievement); the coach has no line of hers to judge (erpMtd lists sellers only) — said, never a made-up figure
    const none = DATA(); none.erpSales.periods[1] = Object.assign({}, none.erpSales.periods[1], { rows: NOV.filter(r => r[8] !== RS) });
    const zero = one(run(R, { data: none }), 'target:Renova:2026-11');
    assert.equal(zero.why[0], 'Achieved 0.000 KD of the 2,000.000 KD target (0%) — ERP sales files to Nov 9.');
    assert.equal(core.coachInsights({ erpMtd: core.erpMtd(Object.assign({ today: TODAY }, none)), today: TODAY, repFilter: R, visits: [], clinics: none.clinics, targets: none.targets, dayPlans: {} })
      .some(i => i.key === 'target-' + R), false);
  });
  test('dismiss / snooze cover only what the card listed then (alerts review U2): something new shows the card again', () => {
    const T0 = '2026-11-11', now = new Date(2026, 10, 11, 13, 30).getTime();
    const card = refs => ({ id: 'overdue:Mariam', type: 'overdue', items: refs.map(r => ({ ref: r, text: r })) });
    const one = card(['c:m2']);
    let st = core.alertStateNext({}, 'dismiss', one.id, T0, now, core.alertRefs(one));
    assert.deepEqual(st.dismissed[one.id], { day: T0, refs: ['c:m2'] });
    assert.equal(core.alertsVisible([one], st, T0, now).hidden.length, 1, 'what it listed: hidden for the day');
    assert.equal(core.alertsVisible([card(['c:m2', 'c:m3'])], st, T0, now).shown.length, 1, 'a new overdue follow-up: the card shows again');
    assert.equal(core.alertsVisible([card([])], st, T0, now).hidden.length, 1, 'fewer than it listed: still covered');
    assert.equal(core.alertsVisible([one], st, '2026-11-12', now + 86400000).shown.length, 1, 'the next day: back');
    st = core.alertStateNext(st, 'snooze', one.id, T0, now, core.alertRefs(one));
    assert.equal(core.alertsVisible([one], st, T0, now).hidden[0].hidden, 'snoozed');
    assert.equal(core.alertsVisible([card(['c:m2', 'c:m4'])], st, T0, now).shown.length, 1, 'snoozed: something new shows it too');
    assert.equal(core.alertsNextAt({ today: T0, now, state: st }) <= new Date(2026, 10, 12).getTime(), true);
    // an earlier app's entries (a day, a time) cover the card whole, as they did
    assert.equal(core.alertsVisible([card(['c:m2', 'c:m3'])], { dismissed: { 'overdue:Mariam': T0 } }, T0, now).hidden.length, 1);
    assert.equal(core.alertsVisible([card(['c:m2', 'c:m3'])], { snoozed: { 'overdue:Mariam': now + 3600000 } }, T0, now).hidden.length, 1);
  });
  test('a target from an earlier month: never judged, never silent — named as the Today card names it (v122)', () => {
    const stale = DATA(); stale.targets[M].month = '2026-10';
    const mine = run(M, { data: stale });
    assert.ok(!mine.some(x => x.id === 'target:Mariam:2026-11'), 'no pace against last month\'s target');
    const st = one(mine, 'target-stale:Mariam:2026-11');
    assert.equal(st.title, 'Target is from October 2026');
    // what is true of the other screens (alerts review F2): the Today card and the coach judge the pace against it, this
    // card does not; a rep is told to ask the supervisor for the DSR (U9)
    assert.deepEqual(st.why, ["Ask the supervisor to upload this month's DSR. Until then the Today card shows this target with the same note, and the Today card and the sales coach judge the month's pace against it; this card does not."]);
    assert.deepEqual(st.open, { screen: 'targetCard' });
    assert.equal(st.sev, 'low');
    const g = one(run(G, { data: stale }), 'target-stale:Mariam:2026-11');
    assert.equal(g.title, 'Mariam: target is from October 2026');
    assert.deepEqual(g.why, ["Upload this month's DSR. Until then the Today card shows this target with the same note, and the Today card and the sales coach judge the month's pace against it; this card does not."]);
    assert.deepEqual(g.open, { screen: 'erpImport' });                  // the supervisor uploads the DSR
    assert.ok(!run(R, { data: stale }).some(x => x.type === 'target'), 'never another person\'s target');
    const byAsOf = DATA(); delete byAsOf.targets[M].month; byAsOf.targets[M].achievedAsOf = '2026-10-31';   // the Today card's own test of a target's month
    assert.ok(one(run(M, { data: byAsOf }), 'target-stale:Mariam:2026-11'));
    const later = DATA(); later.targets[M].month = '2026-12';            // next month's DSR uploaded early: not this month's, not stale
    assert.ok(!run(M, { data: later }).some(x => x.type === 'target'));
  });
  test('sync (v122): the red bar of a full phone is said at once in its own words, the queue as the pill counts it', () => {
    const now = at(13, 30);
    const bar = ["This phone's storage is full — this visit is only in the app's memory: keep the app open and connected until it says Saved", "A photo is only in the app's memory too"];
    const memPhoto = { visitId: 'v2', clinicId: 'm6', label: 'Emberly Clinic', date: TODAY, rep: M, withRep: null, wait: "⚠️ Photo waiting to upload · only in the app's memory — keep the app open", lost: null, mem: 1, here: 0, own: [now - 60000], old: 0, lostAt: [] };
    const dev = { outbox: [{ key: 'visits', since: now - 60000 }, { key: 'tasks', since: now - 45 * 60000 }], memOnly: ['visits'], memBar: bar, photos: [memPhoto], online: false };
    const list = run(M, { device: dev });
    const mem = one(list, 'sync-mem');
    assert.equal(mem.title, "Only in the app's memory — keep the app open");
    assert.deepEqual(mem.why, bar);                                      // the bar's own lines
    assert.equal(mem.sev, 'high');
    assert.equal(mem.action, 'flush');
    assert.deepEqual(mem.items.map(i => [i.text, i.note || null]), [["Visits — only in the app's memory", null],
      ['Emberly Clinic · Nov 11', "⚠️ Photo waiting to upload · only in the app's memory — keep the app open"]]);
    const w = one(list, 'sync-wait');
    assert.deepEqual(w.items.map(i => i.text), ['Tasks — waiting since 12:45'], 'a key on the red bar is not listed twice');
    assert.deepEqual(w.why, ['Saved on this phone while the cloud could not be reached. They upload by themselves when the connection is back — keep the app open until then.',
      'Shown when a change has waited longer than 30 minutes (alert settings).', 'This phone is offline right now.']);
    assert.ok(!list.some(x => /^photos-/.test(x.id)), 'the photo only in memory is on the red bar\'s card only');
    // the red bar comes down: its card goes, the queue stays
    const after = run(M, { device: { outbox: [{ key: 'visits', since: now - 60000 }, { key: 'tasks', since: now - 45 * 60000 }] } });
    assert.ok(!one(after, 'sync-mem'));
    assert.deepEqual(one(after, 'sync-wait').items.map(i => i.text), ['Tasks — waiting since 12:45', 'Visits — waiting since 13:29']);
    assert.ok(!one(run(M, { device: { outbox: [{ key: 'tasks', since: now - 10 * 60000 }] } }), 'sync-wait'), 'waiting 10 minutes is not long');
    assert.ok(one(run(M, { device: { outbox: [{ key: 'tasks', since: now - 10 * 60000 }] }, settings: { outboxMinutes: 5 } }), 'sync-wait'), 'the supervisor\'s minutes');
    // the branch's "saves that did not reach the cloud" was a second record beside the queue: gone
    assert.ok(!run(G, { device: { failed: [{ key: 'targets', at: now - 60000 }] } }).some(x => x.type === 'sync'));
    assert.ok(!run(M).some(x => x.type === 'sync'), 'nothing queued, nothing only in memory');
  });
  test('sync (v122): visit photos as their notes say them — this phone\'s waiting ones, another phone\'s after 3 days, the lost ones', () => {
    const now = at(13, 30), day = 86400000;
    const P = o => Object.assign({ visitId: 'v1', clinicId: 'm1', label: 'Amberline Clinic', date: '2026-11-09', rep: M, withRep: null, wait: null, lost: null, mem: 0, here: 0, own: [], old: 0, lostAt: [] }, o);
    const kept = P({ wait: '⏳ Photo waiting to upload · kept on this phone', here: 1, own: [now - 45 * 60000] });
    const fresh = P({ visitId: 'v2', clinicId: 'm6', label: 'Emberly Clinic', date: TODAY, wait: '⏳ Photo waiting to upload · kept on this phone', here: 1, own: [now - 5 * 60000] });
    const stale = P({ visitId: 'v3', clinicId: 'm3', label: 'Cobaltia Clinic', date: '2026-11-06', wait: '⏳ Photo waiting to upload · 5 days now — it can only come from the phone that took it, if that phone still has it', old: 5 });
    const lost = P({ visitId: 'v4', clinicId: 'm2', label: 'Birchwood Center', date: '2026-11-08', lost: '⚠️ Photo lost before it uploaded — only this small preview is kept', lostAt: [now - 3 * day] });
    const oldLost = P({ visitId: 'v5', clinicId: 'm3', label: 'Cobaltia Clinic', date: '2026-10-20', lost: '⚠️ Photo lost before it uploaded — only this small preview is kept', lostAt: [now - 22 * day] });
    const oldStale = P({ visitId: 'v7', clinicId: 'm1', date: '2026-10-21', wait: '⏳ Photo waiting to upload · 21 days now — it can only come from the phone that took it, if that phone still has it', old: 21 });
    const hers = P({ visitId: 'v6', clinicId: 'r1', label: 'Fernhill Center', rep: R, date: '2026-11-07', wait: '⏳ Photo waiting to upload · 4 days now — it can only come from the phone that took it, if that phone still has it', old: 4 });
    const list = run(M, { device: { photos: [kept, fresh, stale, lost, oldLost, oldStale, hers] } });
    const w = one(list, 'photos-wait');
    assert.equal(w.title, '1 visit photo waiting to upload from this phone');
    assert.deepEqual(w.items.map(i => [i.text, i.note, i.clinicId]), [['Amberline Clinic · Nov 9', '⏳ Photo waiting to upload · kept on this phone', 'm1']]);   // 5 minutes is not long
    assert.equal(w.action, 'flush');
    const s = one(list, 'photos-stale');
    assert.equal(s.title, '1 visit photo not arrived from another phone');
    assert.deepEqual(s.items.map(i => [i.text, i.note]), [['Cobaltia Clinic · Nov 6', stale.wait]]);   // Renova's is hers; 21 days is past the window
    assert.deepEqual(s.why, ['Taken on another phone and still waiting to upload after 3 days or more: it can only come from the phone that took it, if that phone still has it. Photos taken in the last 14 days.']);
    const l = one(list, 'photos-lost');
    assert.equal(l.title, '1 visit photo lost before it uploaded');
    assert.deepEqual(l.items.map(i => [i.text, i.note]), [['Birchwood Center · Nov 8', lost.lost]]);   // the one of 22 days ago is past the window
    assert.ok(!list.some(x => x.items && x.items.some(i => i.clinicId === 'r1')), 'a rep never sees another person\'s visit');
    const g = run(G, { device: { photos: [stale, hers] } });
    assert.deepEqual(one(g, 'photos-stale').items.map(i => i.text), ['Cobaltia Clinic · Nov 6 · Mariam', 'Fernhill Center · Nov 7 · Renova']);   // the supervisor: everyone's, named
    assert.ok(!run(M, { device: { photos: [fresh] } }).some(x => /^photos-/.test(x.id)), 'a photo taken 5 minutes ago is not an alert');
  });
  test('sync (v122): sales file changes behind the red retry bar — the supervisor\'s', () => {
    const e = one(run(G, { device: { erpDirty: true } }), 'sync-erp');
    assert.equal(e.title, 'Sales file changes not saved');
    assert.equal(e.action, 'retryErp'); assert.equal(e.sev, 'high');
    assert.ok(!run(M, { device: { erpDirty: true } }).some(x => x.type === 'sync'), 'the sales files are the supervisor\'s');
  });
  test('a failed import and today\'s backup: the supervisor\'s only, as this phone found them', () => {
    const now = at(13, 30), fail = { at: at(10, 42), ok: false, msg: '❌ Could not recognize this file — export the sales detail or the targets as CSV/Excel and retry', who: G };
    const e = one(run(G, { device: { erpImport: fail } }), 'erpImport:' + fail.at);
    assert.deepEqual(e.why, ['Tried on Nov 11 at 10:42 — the message is below.', 'The figures still come from the files saved before — the newest reaches Nov 9.']);
    assert.equal(e.msg, fail.msg);
    assert.ok(!run(G, { device: { erpImport: Object.assign({}, fail, { ok: true }) } }).some(x => x.type === 'erpImport'), 'an import that worked since');
    assert.ok(!run(G, { device: { erpImport: Object.assign({}, fail, { at: now - 8 * 86400000 }) } }).some(x => x.type === 'erpImport'), 'older than a week');
    assert.ok(!run(G, { device: { erpImport: Object.assign({}, fail, { who: 'Someone Else' }) } }).some(x => x.type === 'erpImport'), 'someone else\'s import');
    assert.ok(!run(G, { hour: 13 }).some(x => x.type === 'backup'), 'before the hour, nothing failed');
    assert.equal(one(run(G, { hour: 16 }), 'backup-unchecked:2026-11-11').sev, 'low');
    assert.ok(!run(G, { hour: 17, device: { snapDay: TODAY } }).some(x => x.type === 'backup'), 'found or written today');
    // v123's own record of the daily backup (um_snapFail, maybeSnapshot): its words, as Export → Automatic backups says them
    const bf = one(run(G, { hour: 9, device: { snapFail: { day: TODAY, at: at(9, 5), why: 'failed', bytes: null } } }), 'backup-failed:2026-11-11');
    assert.equal(bf.title, "Today's backup was not saved from this phone"); assert.equal(bf.action, 'checkBackup');
    assert.deepEqual(bf.why, ["The app keeps one backup a day of the clinics, products, tasks and this month's visits. This phone tried at 09:05.", 'It tries again within the hour.']);
    const big = one(run(G, { hour: 9, device: { snapFail: { day: TODAY, at: at(9, 5), why: 'tooLarge', bytes: 1200000 } } }), 'backup-failed:2026-11-11');
    assert.equal(big.why[1], 'It is too large for the cloud (1172 KB, even without the photo previews): take a Full backup (Export & backups).'); assert.equal(big.action, null);
    assert.ok(!run(G, { hour: 17, device: { snapFail: { day: '2026-11-10', at: at(9, 5) - 86400000, why: 'failed' } } }).some(x => x.id === 'backup-failed:2026-11-11'), 'yesterday\'s failure is not today\'s');
    // a rep never: the same facts on her phone say nothing
    const dev = { erpImport: Object.assign({}, fail, { who: M }), snapFail: { day: TODAY, at: at(9, 5), why: 'failed', bytes: null } };
    assert.deepEqual(run(M, { hour: 17, device: dev }).filter(x => core.ALERT_SUP_ONLY[x.type]), []);
  });
  test('the supervisor\'s switches: a type turned off shows to no one; numbers stay within their limits', () => {
    const off = { types: { drop: false, missed: false } };
    assert.ok(!run(M, { settings: off }).some(x => x.type === 'drop' || x.type === 'missed'));
    assert.ok(!run(G, { settings: off }).some(x => x.type === 'drop' || x.type === 'missed'));
    const s = core.alertSettings({ noActivityHour: '15', dropPct: 500, targetMinDays: 'x', types: { sync: false } });
    assert.equal(s.noActivityHour, 15); assert.equal(s.dropPct, 30); assert.equal(s.targetMinDays, 3);
    assert.equal(s.types.sync, false); assert.equal(s.types.overdue, true);
    assert.equal(core.alertSettings({ dropPct: 500 }, { dropPct: 45 }).dropPct, 45, 'a number out of its limits keeps the one in force');
    assert.deepEqual(core.alertSettings(null), core.alertSettings({}));
  });
  test('owners: no owner, and someone off the team list, are named as such for the supervisor', () => {
    const d = DATA(); d.clinics.push(C('x1', 'Lonely Clinic', '', { nextFollowUp: '2026-11-02' }), C('x2', 'Former Clinic', 'Sara', { nextFollowUp: '2026-11-03' }));
    const g = run(G, { data: d });
    assert.equal(one(g, 'overdue:').title, 'No owner: 1 follow-up overdue');
    assert.equal(one(g, 'overdue:Sara').title, 'Sara (not on the team list): 1 follow-up overdue');
    assert.ok(!run(M, { data: d }).some(x => x.id === 'overdue:' || x.id === 'overdue:Sara'));
  });
  test('dismiss hides for the rest of the day, snooze until the start of the day three days on, restore brings it back', () => {
    const list = run(M), now = at(13, 30);
    let st = core.alertStateNext({}, 'dismiss', 'missed:Mariam', TODAY, now);
    let v = core.alertsVisible(list, st, TODAY, now);
    assert.equal(v.shown.length, 3); assert.deepEqual(v.hidden.map(a => [a.id, a.hidden]), [['missed:Mariam', 'dismissed']]);
    const tomorrow = new Date(2026, 10, 12, 8).getTime();
    assert.equal(core.alertsVisible(list, st, '2026-11-12', tomorrow).shown.length, 4, 'back the next day');
    st = core.alertStateNext(st, 'snooze', 'drop:Mariam:2026-11', TODAY, now);
    assert.equal(st.snoozed['drop:Mariam:2026-11'], new Date(2026, 10, 14).getTime());
    assert.equal(core.alertsVisible(list, st, '2026-11-13', new Date(2026, 10, 13, 23).getTime()).shown.length, 3, 'still snoozed on the 13th');
    assert.equal(core.alertsVisible(list, st, '2026-11-14', new Date(2026, 10, 14, 0, 1).getTime()).shown.length, 4, 'back on the 14th');
    st = core.alertStateNext(st, 'restore', 'missed:Mariam', TODAY, now);
    assert.equal(core.alertsVisible(list, st, TODAY, now).shown.length, 3, 'only the snoozed one hidden');
    // what has run out is dropped from the stored state
    const later = core.alertStateNext(st, null, null, '2026-11-20', new Date(2026, 10, 20).getTime());
    assert.deepEqual([Object.keys(later.dismissed), Object.keys(later.snoozed)], [[], []]);
  });
  test('the sales rules run again only when what they read changed (input.cache) — and say the same as without it', () => {
    const cache = {}, d = DATA();
    const a1 = run(M, { data: d, cache }), a2 = run(M, { data: d, cache });
    assert.equal(one(a2, 'drop:Mariam:2026-11'), one(a1, 'drop:Mariam:2026-11'), 'the same object: not computed again');
    assert.deepEqual(a1, run(M, { data: DATA() }));
    // a new revision of the November file: Amberline bought 700 more — no longer down
    d.erpSales.periods[1] = Object.assign({}, d.erpSales.periods[1], { rev: 2, rows: NOV.concat([row('2026-11-05', 'SINV15', 'Amberline Clinic', 700, MS)]) });
    const a3 = run(M, { data: d, cache });
    assert.ok(!a3.some(x => x.type === 'drop'));
    assert.deepEqual(a3, run(M, { data: d }));
    // a clinic handed over: the other person's view changes at once
    d.clinics.find(x => x.id === 'r1').rep = M;
    assert.ok(run(M, { data: d, cache }).some(x => x.id === 'drop:Mariam:2026-11' && x.items.some(i => i.clinicId === 'r1')));
    // a target changed: the target card follows
    d.targets[M].revenue = 1500;
    assert.ok(!run(M, { data: d, cache }).some(x => x.type === 'target'));
  });
  test('the sales rules on the pass the screens keep (v126 speed part 4: UMCore.erpShareKept) — the same answers, and kept only for exactly what they read', () => {
    const d = DATA(), sh = core.erpShareKept(d), withPass = Object.assign({}, d, { erpShare: sh });
    let asked = 0; const m0 = sh.match; sh.match = function(n){ asked++; return m0(n); };
    const a0 = run(M, { data: d }), a1 = run(M, { data: withPass });
    sh.match = m0;
    assert.deepEqual(a1, a0, 'the kept pass gives the very figures');
    assert.ok(asked > 0, 'the rules took the pass they were given (made from these very lists)');
    let other = 0; const sh2 = core.erpShareKept(DATA()), m2 = sh2.match; sh2.match = function(n){ other++; return m2(n); };
    run(M, { data: Object.assign({}, d, { erpShare: sh2 }) }); sh2.match = m2;
    assert.equal(other, 0, 'a pass made from other lists is never taken for these');
    // the month figure is the Today card's (monthAchievement) with the same pass
    assert.equal(core.monthAchievement(M, Object.assign({ today: TODAY }, withPass)).amount, 1000);
    // a file's rows replaced by other rows of the same length under the same id (its rows array is another one):
    // the customer rule follows — the kept results are keyed on the rows themselves, not on their count
    const cache = {}, e = DATA();
    assert.ok(run(M, { data: e, cache }).some(x => x.id === 'drop:Mariam:2026-11'));
    const nov2 = NOV.map(r => r[10] === 'Amberline Clinic' ? row(r[0], r[1], 'Amberline Clinic', 900, MS) : r.slice());
    e.erpSales.periods[1] = Object.assign({}, e.erpSales.periods[1], { rows: nov2 });   // same id, no new rev, same length
    const after = run(M, { data: e, cache });
    assert.ok(!after.some(x => x.id === 'drop:Mariam:2026-11'), 'Amberline bought 900 now: no longer down');
    assert.deepEqual(after, run(M, { data: e }), 'as worked out with nothing kept');
    // the day is in the key: the next day's figures are worked out for that day
    const next = run(M, { data: e, cache, today: '2026-11-12', now: new Date(2026, 10, 12, 13).getTime() });
    assert.deepEqual(next, run(M, { data: e, today: '2026-11-12', now: new Date(2026, 10, 12, 13).getTime() }));
  });
  test('sync (v123): the red bar at the bottom and a refused whole document are said at once in their own words; a key on that bar is not "waiting"', () => {
    const now = at(13, 30);
    const bar = ["🔒 Changes wait on this phone, not sent: the cloud does not allow this login to save them. Ask the supervisor — they stay on this phone."];
    const dev = { heldBar: bar, held: [{ key: 'tasks', kept: true }], heldRetry: true, outbox: [{ key: 'tasks', since: now - 90 * 60000 }, { key: 'visits', since: now - 45 * 60000 }],
      refused: [{ key: 'targets', msg: '⚠️ Not saved — changed on another device. Reopen the app, then save again' }] };
    const list = run(M, { device: dev });
    const h = one(list, 'sync-held');
    assert.deepEqual(h.why, bar); assert.equal(h.title, 'Kept on this phone, not sent'); assert.equal(h.sev, 'high'); assert.equal(h.action, 'retryHeld');
    assert.deepEqual(h.items.map(i => i.text), ['Tasks — kept on this phone, not sent']);
    const w = one(list, 'sync-wait');
    assert.deepEqual(w.items.map(i => i.key), ['visits'], 'a key the bar at the bottom holds is never "waiting to upload"');
    const r = one(list, 'sync-refused');
    assert.equal(r.title, 'Monthly targets: not saved'); assert.deepEqual(r.why, ['⚠️ Not saved — changed on another device. Reopen the app, then save again']);
    // too large and not kept: "not saved", and no "Try again"
    const big = one(run(M, { device: { heldBar: ['🛑 Not saved: the clinic list is too large for the cloud. Ask the supervisor — nothing else was changed.'], held: [{ key: 'clinics', kept: false }], heldRetry: false } }), 'sync-held');
    assert.equal(big.title, 'Not saved: the red bar says why'); assert.equal(big.action, null); assert.deepEqual(big.items.map(i => i.text), ['Clinics — not saved']);
    assert.ok(!run(M, { device: { heldBar: [], held: [] } }).some(x => x.id === 'sync-held'), 'the bar down: no card');
  });
  test("today's backup: why this phone does not take it now (snapshotBlockedWhy), as Export → Automatic backups says it", () => {
    const q = one(run(G, { hour: 17, device: { snapHeld: 'queued' } }), 'backup-unchecked:2026-11-11');
    assert.equal(q.why[1], 'This phone does not take it now: changes on this phone are still waiting to upload. It is taken once they have uploaded — or by another phone of the team.');
    assert.equal(q.action, null, 'Check now would not take it either');
    const cp = one(run(G, { hour: 17, device: { snapHeld: 'copy' } }), 'backup-unchecked:2026-11-11');
    assert.ok(/^This phone does not take it now: not every list on it came from the cloud/.test(cp.why[1]));
    assert.equal(one(run(G, { hour: 17 }), 'backup-unchecked:2026-11-11').action, 'checkBackup');
  });
  test('a client request not answered in time (v126): late exactly when the KPI scorecard counts it late — the one rule', () => {
    const d = DATA(), logged = '2026-11-10T13:59:56', lateAt = new Date(2026, 10, 11, 13, 59, 56).getTime();
    d.events.push({ id: 'rq1', kind: 'issue', type: 'request', clinicId: 'm1', rep: M, text: 'Price list', at: logged, createdBy: M },
      { id: 'rq2', kind: 'issue', type: 'request', clinicId: 'r1', rep: R, text: 'Samples', at: '2026-11-09T09:00:00', createdBy: R },
      { id: 'rq3', kind: 'issue', type: 'request', clinicId: 'm3', rep: M, text: 'Answered', at: '2026-11-08T09:00:00', resolvedAt: '2026-11-08T10:00:00', createdBy: M });
    const kpiLate = now => core.kpiScorecard(Object.assign({ today: TODAY }, d), { rep: M, from: '2026-11-01', to: TODAY, nowMs: now }).items.find(i => i.key === 'response').value;
    const before = run(M, { data: d, now: lateAt - 1000 }), after = run(M, { data: d, now: lateAt + 1000 });
    assert.ok(!before.some(x => x.type === 'request'), 'a second before the 24 hours: not late');
    assert.equal(kpiLate(lateAt - 1000), '1 of 1 answered within 24h · 1 open', 'the KPI scorecard: still open');
    const a = one(after, 'request:Mariam');
    assert.equal(kpiLate(lateAt + 1000), '1 of 2 answered within 24h', 'the KPI scorecard counts it late at the same moment');
    assert.equal(a.title, '1 client request not answered in time');
    assert.deepEqual(a.why, ["Logged in Requests, escalations & stands and not marked answered within 24 hours — the KPI scorecard's rule (KPI settings)."]);
    assert.deepEqual(a.items.map(i => [i.clinicId, i.text]), [['m1', 'Amberline Clinic — logged Nov 10, 13:59']]);
    assert.deepEqual(a.open, { screen: 'requests' });
    assert.ok(!after.some(x => x.id === 'request:Renova'), 'a rep: only her clinics\' requests');
    const g = run(G, { data: d, now: lateAt + 1000 });
    assert.equal(one(g, 'request:Renova').title, 'Renova: 1 client request not answered in time');
    assert.equal(one(g, 'request:Mariam').title, 'Mariam: 1 client request not answered in time');
    // the hours are the KPI settings'
    assert.ok(!run(M, { data: d, now: lateAt + 1000, responseHours: 48 }).some(x => x.type === 'request'));
    // it comes due with the clock alone: the next moment the alerts must be worked out again is that one
    assert.equal(core.alertsNextAt({ today: TODAY, now: lateAt - 60000, user: { name: M, role: 'rep' }, data: d }), lateAt + 1);
    assert.ok(core.ALERT_TYPES.indexOf('request') >= 0 && !core.ALERT_SUP_ONLY.request);
  });
  test('the next moment an alert comes due with no data change (alertsNextAt): midnight, the hours set, the minutes waited, a photo a day older, a snooze', () => {
    const base = { today: TODAY, user: { name: G, role: 'supervisor' }, data: DATA() };
    const N = (now, o) => core.alertsNextAt(Object.assign({}, base, { now }, o || {}));
    assert.equal(N(at(23, 59)), new Date(2026, 10, 12).getTime(), 'midnight: a follow-up turns overdue, a plan missed, a dismissal ends');
    assert.equal(N(at(11, 0)), at(12, 0), 'the hour set for a field visit (12:00)');
    assert.equal(N(at(13, 30)), at(16, 0), "the hour set for today's backup (16:00)");
    assert.equal(N(at(13, 30), { settings: { backupHour: 23, noActivityHour: 9 } }), at(23, 0), 'the hours as set');
    // (the hours set already passed today: the earliest moment is the one each case adds)
    const Q = (now, o) => N(now, Object.assign({ settings: { noActivityHour: 0, backupHour: 0 } }, o));
    assert.equal(Q(at(13, 30)), new Date(2026, 10, 12).getTime());
    assert.equal(Q(at(13, 30), { device: { outbox: [{ key: 'tasks', since: at(13, 10) }] } }), at(13, 40), 'a change waiting longer than 30 minutes');
    assert.equal(Q(at(13, 30), { device: { photos: [{ visitId: 'v1', own: [at(13, 20)] }] } }), at(13, 50), 'this phone\'s photo waiting longer than 30 minutes');
    const day = 86400000, taken = at(15, 0) - 3 * day;   // 2 days and 22½ hours old: 3 days at 15:00
    assert.equal(Q(at(13, 30), { device: { photos: [{ visitId: 'v2', othersAt: [taken] }] } }), at(15, 0), "another phone's photo: its note gives its age from 3 days, a day at a time");
    assert.equal(Q(at(16, 0), { device: { photos: [{ visitId: 'v2', othersAt: [taken] }] } }), new Date(2026, 10, 12).getTime(), '…the next day older after midnight here');
    assert.equal(Q(at(13, 30), { device: { photos: [{ visitId: 'v3', lostAt: [at(15, 0) - 14 * day] }] } }), at(15, 0) + 1, 'a lost photo leaves after 14 days');
    assert.equal(Q(at(13, 30), { state: { snoozed: { 'drop:Mariam:2026-11': at(14, 5) } } }), at(14, 5), 'a snooze ending');
    assert.equal(Q(at(13, 30), { device: { erpImport: { at: at(14, 0) - 7 * day, ok: false } } }), at(14, 0) + 1, 'a failed import leaves after 7 days');
  });
  test('in the early open\'s window every card the lists make says it is this phone\'s copy, with the copy\'s time — never "synced"; what is kept stays as it was', () => {
    const cache = {}, d = DATA(), now = at(13, 30);
    const plain = run(M, { data: d, cache });
    const dev = { basis: { copy: 'updating', at: '08:12', phone: [], unconfirmed: true }, outbox: [{ key: 'tasks', since: now - 45 * 60000 }] };
    const win = run(M, { data: d, cache, device: dev });
    const line = "From this phone's copy, saved 08:12 — updating from the cloud.";
    ['target', 'overdue', 'missed', 'drop'].forEach(t => { const a = win.find(x => x.type === t); assert.ok(a, t); assert.equal(a.why[a.why.length - 1], line, t + ': says what it rests on'); });
    const w = one(win, 'sync-wait');
    assert.ok(!w.why.includes(line), 'this phone\'s own queue is not the copy');
    assert.equal(w.why[w.why.length - 1], 'Nothing is sent before the sign-in is confirmed: then they upload by themselves.');
    assert.ok(!win.some(a => [a.title].concat(a.why).some(l => /up to date|synced|\buploaded\b|(?:is|are) in the cloud|reached the cloud/i.test(l))), 'nothing claims the cloud');
    // the cached cards are not changed by the line (the next computation outside the window says nothing of a copy)
    assert.deepEqual(run(M, { data: d, cache }), plain);
    const failed = run(M, { data: d, device: { basis: { copy: 'failed', at: 'Nov 10 18:40', phone: [] } } });
    assert.equal(one(failed, 'overdue:Mariam').why.slice(-1)[0], "From this phone's copy, saved Nov 10 18:40 — it could not update from the cloud; it is tried again.");
    // outside the window: only the cards whose own lists came from the phone's copy say so
    const off = run(M, { data: d, device: { basis: { copy: null, phone: ['visits'] } } });
    assert.equal(one(off, 'missed:Mariam').why.slice(-1)[0], "From this phone's copy of the visits — not read from the cloud this time.");
    assert.equal(one(off, 'overdue:Mariam').why.slice(-1)[0], one(plain, 'overdue:Mariam').why.slice(-1)[0], 'the follow-ups read the clinics only');
  });
  test('erpSpanCovered: the files carrying the person cover every day, a weekend gap allowed', () => {
    const d = { erpSales: { periods: PERIODS() } };
    assert.equal(core.erpSpanCovered(d, '2026-10-01', '2026-10-09', M), true);
    assert.equal(core.erpSpanCovered(d, '2026-09-01', '2026-09-09', M), false);
    assert.equal(core.erpSpanCovered(d, '2026-10-01', '2026-11-08', R), true, 'two files chained');
    assert.equal(core.erpSpanCovered(d, '2026-10-01', '2026-10-09', 'Nobody'), false, 'no file carries that person');
    const gap = { erpSales: { periods: [{ id: 'a', from: '2026-10-01', to: '2026-10-05', repMap }, { id: 'b', from: '2026-10-15', to: '2026-10-31', repMap }] } };
    assert.equal(core.erpSpanCovered(gap, '2026-10-01', '2026-10-20', M), false, 'a ten-day hole');
  });
  test('every line of every alert has its Arabic (the names and figures stay)', () => {
    const now = at(13, 30), d = DATA();
    d.clinics.push(C('x1', 'Lonely Clinic', '', { nextFollowUp: '2026-11-02' }));
    d.events.push({ id: 'rqA', kind: 'issue', type: 'request', clinicId: 'm1', rep: M, text: 'x', at: '2026-11-09T09:00:00', createdBy: M });   // late: a client request card
    const day = 86400000, P = o => Object.assign({ visitId: 'v1', clinicId: 'm1', label: 'Amberline Clinic', date: '2026-11-09', rep: M, withRep: null, wait: null, lost: null, mem: 0, here: 0, own: [], old: 0, lostAt: [] }, o);
    const photos = [P({ wait: '⏳ 2 photos waiting to upload · 1 kept on this phone · 1 only in the app\'s memory — keep the app open', here: 1, mem: 1, own: [now - 60000, now - 60000] }),
      P({ visitId: 'v2', wait: '⏳ Photo waiting to upload · kept on this phone', here: 1, own: [now - 45 * 60000] }),
      P({ visitId: 'v3', wait: '⏳ Photo waiting to upload · 4 days now — it can only come from the phone that took it, if that phone still has it', old: 4 }),
      P({ visitId: 'v4', lost: '⚠️ 2 photos lost before they uploaded — only their small previews are kept', lostAt: [now - day, now - day] })];
    const dev = { outbox: [{ key: 'tasks', since: now - 45 * 60000 }, { key: 'visits', since: now - 60000 }], memOnly: ['visits', 'memories'], erpDirty: true, online: false, photos,
      memBar: ["This phone's storage is full — these changes are only in the app's memory: keep the app open and connected until it says Saved", "2 photos are only in the app's memory too"],
      erpImport: { at: now - 3600000, ok: false, msg: 'x', who: G }, snapFail: { day: TODAY, at: now - 60000, why: 'tooLarge', bytes: 1200000 } };
    const stale = DATA(); stale.targets[R].month = '2026-10';
    // the dates and month names as the screen writes them in Arabic (fmtDate / monthLabel of 02 and 11)
    const ar = { fmtDate: x => new Date(x + 'T00:00:00').toLocaleDateString('ar-KW-u-nu-latn', { month: 'short', day: 'numeric' }),
      monthLabel: x => new Date(x + '-01T00:00:00').toLocaleDateString('ar-KW-u-nu-latn', { month: 'long', year: 'numeric' }) };
    const all = [run(G, { data: d, device: dev, hour: 17 }), run(M, { device: dev }), run(G, { hour: 17, device: {} }), run(G, { data: stale }), run(R, { data: stale }),
      run(G, Object.assign({ data: stale, device: dev, hour: 17 }, ar)), run(M, Object.assign({ device: dev }, ar))].reduce((a, b) => a.concat(b), []);
    ['sync-mem', 'sync-wait', 'sync-erp', 'photos-wait', 'photos-stale', 'photos-lost', 'target-stale:Renova:2026-11'].forEach(id => assert.ok(all.some(a => a.id === id), 'covered: ' + id));
    const types = new Set(all.map(a => a.type));
    core.ALERT_TYPES.forEach(t => assert.ok(types.has(t), 'covered: ' + t));
    const enLabel = l => /^[^·]+ · [A-Z][a-z]{2} \d{1,2}( · [^·]+)?$/.test(l);   // "Amberline Clinic · Nov 9": a name and an English date — its Arabic run has the Arabic date
    const arLabel = l => /^[^·]+ · \d{1,2} [؀-ۿ]+( · [^·]+)?$/.test(l);           // the same line on an Arabic screen: nothing in it to translate
    all.forEach(a => lines(a).forEach(l => { if(enLabel(l)) return; const t = i18n.tr(l) || (arLabel(l) ? l : null); assert.ok(t && /[؀-ۿ]/.test(t), 'no Arabic for: ' + l); }));
    assert.ok(all.some(a => (a.items || []).some(i => /^Amberline Clinic · \d+ نوفمبر$/.test(i.text))), 'a photo line in Arabic: the name stays, the date in Arabic');
    ['Alerts', 'Nothing needs attention right now.', 'Dismiss for today', 'Snooze 3 days', 'Alert settings', 'Upload now', 'Check now', 'Retry the save', 'Open']
      .forEach(s => assert.ok(/[؀-ۿ]/.test(i18n.tr(s) || ''), s));
    // counted as the app counts everywhere else (countAr — alerts review F10); in the app the name itself comes in Arabic
    // (alertsFor's nameOf: msName — F9), here in Node there is no wdArNames
    assert.equal(i18n.tr('Mariam: 2 follow-ups overdue'), 'Mariam: متابعتان متأخرتان');
    assert.equal(i18n.tr('Birchwood Center — was due 5 نوفمبر (6 days ago)'), 'Birchwood Center — كانت مستحقة 5 نوفمبر (قبل 6 أيام)');
    // an amount as the Arabic UI writes it: the same grouping, د.ك after the figure (kdAr, v125)
    assert.equal(i18n.tr('Amberline Clinic — 100.000 KD vs 800.000 KD (−88%)'), 'Amberline Clinic — 100.000 د.ك مقابل 800.000 د.ك (−88%)');
    assert.equal(i18n.tr('Achieved 1,000.000 KD of the 10,000.000 KD target (10%) — ERP sales files to 9 نوفمبر.'), 'المحقق 1,000.000 د.ك من تارغت 10,000.000 د.ك (10%) — من ملفات مبيعات ERP حتى 9 نوفمبر.');
  });
});

describe('one pace rule everywhere (the owner\'s decision of 17 Nov: on pace from 90 % — UMCore.paceOf)', () => {
  // Mariam: a 10,000 KD target; the files to Nov 9 (7 of November's 22 working days: an even pace is 3,181.818 KD by
  // then); she invoiced 2,854 KD = 89.70 % of that even pace — behind by the rule, "90%" once rounded.
  const M = 'Mariam', R = 'Renova', MS = 'Mariam Sample', RS = 'Ranova Sample Person';
  const row = (d, doc, cust, net, sm) => [d, doc, 0, 'Waterpik Cordless Plus', 1, net, net, 0, sm, 'Waterpik', cust, 'Clinics', 0, ''];
  const C = (id, name, rep) => ({ id, name, rep, cls: 'B', doctors: [] });
  const data = (o) => { o = o || {};
    const nov = o.nov || [row('2026-11-02', 'SINV11', 'Amberline Clinic', 1854, MS), row('2026-11-03', 'SINV12', 'Birchwood Center', 1000, MS), row('2026-11-04', 'SINV13', 'Garnetta Center', 900, RS)];
    const periods = o.periods || [{ id: 'nov', from: '2026-11-01', to: '2026-11-09', repMap: { [MS]: M, [RS]: R }, rows: nov }];
    return { today: o.today || '2026-11-11', clinics: [C('m1', 'Amberline Clinic', M), C('m2', 'Birchwood Center', M), C('r1', 'Garnetta Center', R)], visits: [], tasks: [], events: [], dayPlans: {}, erpMap: {},
      targets: o.targets || { [M]: { revenue: 10000, month: '2026-11' }, [R]: { revenue: 2000, month: '2026-11' } }, erpSales: { returnPolicy: 'origin', periods } }; };

  test('the forecast\'s % of the target is the pace card\'s own percentage, cut on its word\'s side — 89.7 % reads 89, never 90 beside "Behind pace"', () => {
    const D = core.execDashboard(data(), { rep: M, reps: [M, R] }), A = D.achievement, wd = D.perDay.workdays;
    const word = core.paceOf(A.achieved, A.target, wd.done, wd.total);                       // the pace card's verdict (msPace)
    assert.deepEqual([wd.done, wd.total, A.achieved, D.forecast.forTarget], [7, 22, 2854, 8969.714]);
    assert.deepEqual([word.state, word.pct, D.forecast.pct], ['behind', 89, 89]);             // rounded, 8,969.71 ÷ 10,000 read 90%
    // 2,864 KD = 90.01 %: on pace, 90
    const on = core.execDashboard(data({ nov: [row('2026-11-02', 'SINV11', 'Amberline Clinic', 2864, MS)] }), { rep: M, reps: [M, R] });
    assert.deepEqual([core.paceOf(on.achievement.achieved, on.achievement.target, 7, 22).state, on.forecast.pct], ['on', 90]);
    // 99.8 % of an even pace: on pace, 99 — never 100 while the forecast stays under the target
    const near = core.execDashboard(data({ nov: [row('2026-11-02', 'SINV11', 'Amberline Clinic', 3176, MS)] }), { rep: M, reps: [M, R] });
    assert.deepEqual([near.forecast.forTarget < 10000, near.forecast.pct], [true, 99]);
    // the team, every file to the same day: the team's pace card and its forecast, the same percentage
    const T = core.execDashboard(data(), { rep: 'all', reps: [M, R] }), TA = T.achievement, tw = T.perDay.workdays;
    assert.equal(T.forecast.pct, core.paceOf(TA.achieved, TA.target, tw.done, tw.total).pct);
  });

  test('files to different days: each person projected from her own day, the forecast\'s own ratio cut the same way', () => {
    const periods = [{ id: 'novM', from: '2026-11-01', to: '2026-11-09', repMap: { [MS]: M }, rows: [row('2026-11-02', 'SINV11', 'Amberline Clinic', 2854, MS)] },
      { id: 'novR', from: '2026-11-01', to: '2026-11-05', repMap: { [RS]: R }, rows: [row('2026-11-04', 'SINV13', 'Garnetta Center', 405, RS)] }];
    const T = core.execDashboard(data({ periods }), { rep: 'all', reps: [M, R] }), F = T.forecast;
    assert.deepEqual([F.byRep[M].done, F.byRep[R].done], [7, 5]);
    // (8,969.71 + 405 ÷ 5 × 22 = 1,782) ÷ 12,000 = 89.6 %: 89 (it read 90%), on the side of the team's word ("behind")
    assert.deepEqual([F.forTarget, F.target, F.pct], [10751.714, 12000, 89]);
    assert.equal(F.pct, core.paceOf(F.forTarget, F.target, 1, 1).pct);
    const TA = T.achievement, tw = T.perDay.workdays;
    assert.equal(core.paceOf(TA.achieved, TA.target, tw.done, tw.total).state, 'behind');
  });

  test('the daily e-mail\'s "at this pace" is the same rule: working days to the day the files reach, cut — never the calendar to today, never "0%" without a file', () => {
    const d = core.dailyDigest({ kind: 'morning', data: data(), reps: [M, R], rep: M });
    // Nov 11, the files to Nov 9: 89.7 % of an even pace (by the calendar to today it read 78%: 2,854 ÷ 11 × 30)
    assert.equal(d.blocks[0].target.pace, 89);
    assert.match(d.text, /على هذا الإيقاع تصل إلى 89% بنهاية الشهر/);
    const none = core.dailyDigest({ kind: 'morning', data: data({ periods: [] }), reps: [M, R], rep: M });
    assert.equal(none.blocks[0].target.pace, null);
    assert.doesNotMatch(none.text, /على هذا الإيقاع/);
  });

  test('the weekly deck says "on pace to pass the target" only when the rule says ahead of an even pace — never from the calendar straight line', () => {
    // Nov 26: 20 of 22 working days (90.9 %), 26 of 30 calendar days (86.7 %). Mariam 8,818 of 10,000: 97.0 % of an even
    // pace — "On pace" on the Today card, 101.7 % by the calendar straight line (the deck said "on pace to pass, 102%")
    const file = net => [{ id: 'nov', from: '2026-11-01', to: '2026-11-26', repMap: { [MS]: M, [RS]: R }, rows: [row('2026-11-03', 'S1', 'Amberline Clinic', net, MS), row('2026-11-18', 'S2', 'Garnetta Center', 300, RS)] }];
    const story = net => { const W = core.weeklyReport(data({ today: '2026-11-26', periods: file(net) }), { end: '2026-11-26', reps: [M, R] });
      return { W, S: core.weeklyStory(W, { presenter: 'Dr. Ghaith' }), H: core.weeklyHighlights(W) }; };
    const on = story(8818);
    assert.deepEqual([on.W.perRep[M].paceRule.state, on.W.perRep[M].paceRule.pct], ['on', 96]);
    assert.ok(on.W.perRep[M].pace > 1);                                                         // the straight line (A3 only)
    assert.ok(!on.S.all.some(i => i.key === 'target-pace:' + M), 'no "on pace to pass" below an even pace');
    assert.ok(!on.H.some(t => /on pace to exceed/.test(t)));
    const ahead = story(9500);                                                                  // 104.5 % of an even pace
    const it = ahead.S.all.find(i => i.key === 'target-pace:' + M);
    assert.deepEqual([it.big, it.detail], ['104%', 'KD 9,500 of KD 10,000 by 26 Nov (working day 20 of 22)']);
    assert.ok(ahead.H.includes('Mariam is on pace to exceed the month\'s target (104%).'));
  });
});

describe('possible duplicate clinics and the A–Z order (v129, the owner\'s request of 23 Nov)', () => {
  const grouped = (a, b) => core.possibleDuplicateClinics([{ id: 'a', name: a }, { id: 'b', name: b }]).groups.length > 0;
  test('the same name typed another way is flagged: spaces, capitals, punctuation, common words, "Al", one typo', () => {
    [['Smile Dental Clinic', 'smile-dental  clinic'], ['Smile Dental Clinic', 'Smile Dentel Clinic'], ['Smile Dental Clinic', 'Smile Dental Center'],
      ['Smile Dental Clinic', 'Smile Clinic'], ['Al Noor Dental Clinic', 'Alnoor Dental Clinic'], ['Al Noor Dental Clinic', 'Al-Nour Dental Center'],
      ['Al Noor Dental Clinic', 'Noor Dental'], ['Dr. Ahmad Clinic', 'Dr Ahmed Clinic'], ['Bayan Dental Centre', 'Bayan Dental Center'],
      ['Royal Smile Dental', 'Royal Smyle Dental'], ['Hawally Dental Clinik', 'Hawally Dental Clinic'], ['Dnetal Pearl', 'Dental Pearl'],
      ['عيادة النور', 'عياده النور'], ['عيادة النور', 'مركز النور'], ['عيادة النور للأسنان', 'مركز النور التخصصي لطب الأسنان'], ['Al Noor Specialized Dental Center', 'Alnoor Medical Complex'], ['عيادة د. ريم', 'عياده الدكتور ريم'], ['Clinic ٢', 'Clinic 2']]
      .forEach(p => assert.ok(grouped(p[0], p[1]), p.join(' | ')));
  });
  test('different names are not: two typos, another number (branches), another Arabic name, another word', () => {
    [['Coral Sample Dental Clinic', 'Opal Sample Dental Clinic'], ['Smile Dental 1', 'Smile Dental 2'], ['Clinic 10', 'Clinic 2'],
      ['عيادة النور', 'عيادة الياسمين'], ['Bright Smile', 'Bright Style'], ['Bright Care', 'Bright Smile'], ['Dr. Sara Clinic', 'Dr. Sana Clinic'],
      ['Salam Clinic', 'Islam Clinic'], ['Smile Dental', 'Smile Dental 2'], ['Smile Dental Salmiya', 'Smile Dental Hawally'],
      ['Dental Clinic', 'Medical Center'], ['Al Salam Hospital', 'Al Salam Dental Clinic']]
      .forEach(p => assert.ok(!grouped(p[0], p[1]), p.join(' | ')));
  });
  test('groups join through a common member, in list order; odd records and short names are left out; nothing is changed', () => {
    const list = [{ id: 1, name: 'Smile Dental Clinic' }, null, { id: 'x', name: 42 }, { name: 'no id' }, { id: 'q', name: 'Dr.' },
      { id: 2, name: 'Zenith' }, { id: 3, name: 'Smile Clinic' }, { id: 4, name: 'SMILE dentel' }, { id: '__proto__', name: 'Zenith Dental' }];
    const before = JSON.stringify(list);
    const r = core.possibleDuplicateClinics(list);
    assert.deepEqual(r.groups, [['1', '3', '4'], ['2', '__proto__']]);
    assert.deepEqual(r.byId['3'], ['1', '4']);
    assert.equal(Object.getPrototypeOf(r.byId), null);
    assert.equal(JSON.stringify(list), before);
    assert.deepEqual(core.possibleDuplicateClinics([]), { byId: Object.assign(Object.create(null)), groups: [] });
  });
  test('clinicNameCompare: capitals, accents, spaces and punctuation do not count; numbers in number order', () => {
    const C = n => ({ id: n, name: n });
    const az = ['clinic 10', 'Clinic 2', 'Zeta', 'Ámber', 'Beta-Dental', 'عيادة'].map(C).sort(core.clinicNameCompare).map(c => c.name);
    assert.ok(az.indexOf('Clinic 2') < az.indexOf('clinic 10'), az.join(' | '));
    assert.ok(az.indexOf('Ámber') < az.indexOf('Beta-Dental') && az.indexOf('Beta-Dental') < az.indexOf('Clinic 2') && az.indexOf('clinic 10') < az.indexOf('Zeta'), az.join(' | '));
    const cmp = (a, b) => core.clinicNameCompare(C(a), C(b));
    assert.ok(cmp('Ámber', 'amber') !== 0 && Math.sign(cmp('Ámber', 'amber')) === -Math.sign(cmp('amber', 'Ámber')));   // equal names still sort the same way every time
    assert.ok(cmp('Beta-Dental', 'beta dentam') < 0 && cmp('beta dentam', 'Beta-Dental') > 0);
  });
});

describe('adding a product that joins the system (v130, the owner\'s request of 25 Nov)', () => {
  const P = [{ id: 'TP-045', name: 'TePe Interdental Brush 0.45 mm', brand: 'TePe', cat: 'Interdental', barcode: '07317400012345', price: 1.2 },
    { id: 'PH-1', name: 'Sonicare Brush Head W2', brand: 'Philips', cat: 'Brush heads' }];
  const rows = [{ product: 'Curaprox CS 5460', brand: 'CURAPROX', qty: 10, gross: 25, type: 'invoice', date: '2026-11-03' },
    { product: 'curaprox  cs 5460', brand: 'CURAPROX', qty: 4, gross: 10, type: 'invoice', date: '2026-11-10' },
    { product: 'Curaprox CS 5460', brand: 'CURAPROX', qty: -2, gross: -5, type: 'return', date: '2026-11-11' },
    { product: 'Delivery charge', brand: 'Services', qty: 1, gross: 2, type: 'invoice', date: '2026-11-04' }];
  const facts = core.erpProductFacts(rows);
  const G = { Interdental: { sell: 'x' } };
  const ck = d => core.productAddCheck(d, { products: P, facts, guides: G });
  test('the sales files: each product once, its usual invoiced price, how many sold and when last; returns and services left out', () => {
    assert.deepEqual(Object.keys(facts), ['curaprox cs 5460']);
    assert.deepEqual(facts['curaprox cs 5460'], { name: 'Curaprox CS 5460', brand: 'CURAPROX', price: 2.5, sold: 14, last: '2026-11-10' });
  });
  test('a name the files invoice brings its brand and price; with no category it is asked first', () => {
    const r = ck({ name: 'curaprox cs 5460' });
    assert.deepEqual([r.brand, r.brandIs, r.price, r.errors.length, r.asks.map(a => a.kind)], ['CURAPROX', 'files', 2.5, 0, ['no-category']]);
  });
  test('the brand is filed under the catalog\'s own spelling, the category under the catalog\'s or a guide\'s', () => {
    const r = ck({ name: 'TePe Interdental Brush 0.5 mm', brand: 'tepe', cat: 'interdental' });
    assert.deepEqual([r.brand, r.brandIs, r.renamedFrom, r.cat, r.catIs, r.guide, r.asks.length], ['TePe', 'catalog', 'tepe', 'Interdental', 'catalog', true, 0]);
    const n = ck({ name: 'X Gel', brand: 'NewCo', cat: 'Gels' });
    assert.deepEqual([n.brandIs, n.catIs, n.guide], ['new', 'new', false]);
    const e = core.productAddCheck({ name: 'TePe Interdental Brush 0.45 mm', brand: 'Tepe' }, { products: P, facts, guides: G, except: P[0] });
    assert.equal(e.brand, 'Tepe');                            // an edit corrects its own spelling: not "the catalog's"
  });
  test('the very name, a code or a barcode the catalog has, a barcode that is not digits and a negative price are refused', () => {
    assert.deepEqual(ck({ name: 'tepe interdental brush 0.45 MM', cat: 'Interdental' }).errors.map(e => e.kind), ['name-taken']);
    assert.deepEqual(ck({ name: 'Y', cat: 'G', code: ' tp-045 ', barcode: '7317400012345', price: '-1' }).errors.map(e => e.kind), ['code-taken', 'barcode-taken', 'price-bad']);
    assert.deepEqual(ck({ name: 'Y', cat: 'G', barcode: '12AB' }).errors.map(e => e.kind), ['barcode-bad']);
    assert.equal(ck({ name: 'Y', cat: 'G', price: '1,250.5' }).price, 1250.5);
  });
  test('a name that says a catalog product another way is asked; another size is a new product', () => {
    assert.deepEqual(ck({ name: 'tepe interdental-brush 0.45mm', cat: 'Interdental' }).asks, [{ kind: 'lookalike', products: ['TePe Interdental Brush 0.45 mm'] }]);
    assert.deepEqual(ck({ name: 'Interdental Brush 0.45 mm', brand: 'TePe', cat: 'Interdental' }).asks.map(a => a.kind), ['lookalike']);
    assert.deepEqual(ck({ name: 'TePe Interdental Brush 0.5 mm', cat: 'Interdental' }).asks, []);
    assert.deepEqual(ck({ name: 'Sonicare Brush Head W3', cat: 'Brush heads' }).asks, []);
  });
  test('an invoice\'s "0.5mm" finds the catalog\'s "0.5 mm", not the 0.45 mm brush', () => {
    const list = P.concat([{ id: 'TP-050', name: 'TePe Interdental Brush 0.5 mm', brand: 'TePe', cat: 'Interdental' }]);
    assert.equal(core.matchCatalogProduct('TePe Interdental Brush 0.5mm', list).id, 'TP-050');
    assert.equal(core.matchCatalogProduct('TEPE INTERDENTAL BRUSH 0.45MM', list).id, 'TP-045');
  });
  test('the brands and categories known: the catalog\'s spelling first, the files\' brands added once, the guides\' categories', () => {
    const v = core.productVocab(P, facts, G);
    assert.deepEqual(v.brands, ['CURAPROX', 'Philips', 'TePe']);
    assert.deepEqual(v.cats, ['Brush heads', 'Interdental']);
  });
});

// v132 (the owner's request of 3 Dec): a joint visit names several colleagues, and an event over several days is one
// field visit per day (his rule), with a partner clinic or none.
describe('a joint visit with several colleagues, and an event over several days (v132)', () => {
  const G = 'Dr. Ghaith', M = 'Mariam', R = 'Renova';
  test('every colleague on a joint visit: withReps beside withRep (its first, for older versions); an older version\'s change stands', () => {
    assert.deepEqual(core.visitWith({ rep: G, withRep: M, withReps: [M, R] }), [M, R]);
    assert.deepEqual(core.visitWith({ rep: G, withRep: M }), [M]);                                  // a record before v132
    assert.deepEqual(core.visitWith({ rep: G, withRep: M, withReps: [M, R, R, G, ''] }), [M, R]);   // once each, never the one who logged it
    assert.deepEqual(core.visitWith({ rep: G, withRep: R, withReps: [M, R] }), [R]);                // an older version changed the colleague
    assert.deepEqual(core.visitWith({ rep: G, withRep: null, withReps: [M, R] }), []);              // …or made it solo
    assert.deepEqual(core.visitWith(null), []);
    const v = { rep: G, withRep: M, withReps: [M, R] };
    assert.deepEqual([core.repWasThere(v, G), core.repWasThere(v, M), core.repWasThere(v, R), core.repWasThere(v, 'X'), core.repWasThere(v, ''), core.repWasThere(v, null)], [true, true, true, false, false, false]);
  });
  test('it counts for each of them: the KPI\'s visits, the plan done, the team counts it once', () => {
    const clinics = [{ id: 'c1', name: 'Harbor', rep: M, cls: 'A' }];
    const visits = [{ id: 'v1', clinicId: 'c1', rep: G, withRep: M, withReps: [M, R], date: '2026-12-02', products: [], doctorIds: [] }];
    const data = { today: '2026-12-03', clinics, visits, erpSales: { periods: [] }, targets: {}, events: [], dayPlans: {} };
    [G, M, R].forEach(r => {
      const card = core.kpiScorecard(data, { rep: r, from: '2026-12-01', to: '2026-12-03' });
      const n = (card.items.find(x => x.key === 'visits') || {}).n || {};
      assert.equal(n.count, 1, r);
    });
    const keys = core.planVisitKeys(visits);
    [G, M, R].forEach(r => assert.ok(keys.has('2026-12-02|' + r + '|c1'), r));
    const D = core.execDashboard(data, { rep: 'all', reps: [M, R, G] });
    assert.deepEqual([D.visits.count, D.visits.joint], [1, 1]);
    assert.equal(core.homeVisitDays(visits, [M, R], '2026-12-02', 5).today, 1);
  });
  test('an event: its days and what stops it — a name, the days that happened (14 at most, 62 days back at most), someone who attended', () => {
    const ok = core.eventCheck({ name: ' Dental Expo ', place: 'Hall 2', from: '2026-12-01', to: '2026-12-03', attendees: [G, M, M] }, '2026-12-03');
    assert.deepEqual([ok.errors, ok.days, ok.name, ok.place, ok.attendees], [[], ['2026-12-01', '2026-12-02', '2026-12-03'], 'Dental Expo', 'Hall 2', [G, M]]);
    const kinds = d => core.eventCheck(d, '2026-12-03').errors.map(e => e.kind);
    assert.deepEqual(kinds({ name: '', from: '2026-12-01', to: '2026-12-01', attendees: [G] }), ['name-missing']);
    assert.deepEqual(kinds({ name: 'E', from: '2026-12-02', to: '2026-12-01', attendees: [G] }), ['to-before-from']);
    assert.deepEqual(kinds({ name: 'E', from: '2026-12-03', to: '2026-12-04', attendees: [G] }), ['to-future']);
    assert.deepEqual(kinds({ name: 'E', from: '2026-09-01', to: '2026-09-02', attendees: [G] }), ['from-too-old']);
    assert.deepEqual(kinds({ name: 'E', from: '2026-11-15', to: '2026-12-01', attendees: [G] }), ['too-long']);
    assert.deepEqual(kinds({ name: 'E', from: '2026-12-01', to: '2026-12-01', attendees: [] }), ['nobody']);
    assert.deepEqual(kinds({ name: 'E', from: '', to: 'x', attendees: [G] }), ['from-missing', 'to-missing']);
  });
  test('an event\'s visits: one field visit per day under one eventId, named as an event (English and Arabic)', () => {
    const recs = core.eventVisits({ eventId: 'e1', name: 'Dental Expo', place: 'Hall 2', days: ['2026-12-01', '2026-12-02'], clinicId: null, rep: G, withReps: [M, G, R], notes: 'n', ts: 10 });
    assert.equal(recs.length, 2);
    assert.deepEqual(recs.map(r => [r.id, r.date, r.kind, r.eventId, r.rep, r.withRep, r.withReps.join('+'), r.clinicId, r.orderTotal, r.event.day, r.event.days, r.ts]),
      [['e1-1', '2026-12-01', 'event', 'e1', G, M, M + '+' + R, null, 0, 1, 2, 10], ['e1-2', '2026-12-02', 'event', 'e1', G, M, M + '+' + R, null, 0, 2, 2, 11]]);
    assert.ok(recs.every(r => core.isFieldVisit(r) && core.isEventVisit(r)));
    assert.equal(core.visitLabel(recs[1], ''), 'Event: Dental Expo · day 2 of 2');
    assert.equal(core.visitLabel(recs[1], 'Harbor', true), 'إيڤنت: Dental Expo · اليوم 2 من 2 · Harbor');
    assert.equal(core.visitLabel({ clinicId: 'c1' }, 'Harbor'), 'Harbor');                         // an ordinary visit: its clinic
  });
  test('each day counts as a visit for everyone who attended — and a general event is no clinic in any clinic count', () => {
    const clinics = [{ id: 'c1', name: 'Harbor', rep: M, cls: 'A' }];
    const recs = core.eventVisits({ eventId: 'e1', name: 'Expo', days: ['2026-12-01', '2026-12-02', '2026-12-03'], clinicId: null, rep: G, withReps: [M], ts: 1 });
    const data = { today: '2026-12-03', clinics, visits: recs, erpSales: { periods: [] }, targets: {}, events: [], dayPlans: {} };
    [G, M].forEach(r => assert.equal(((core.kpiScorecard(data, { rep: r, from: '2026-12-01', to: '2026-12-03' }).items.find(x => x.key === 'visits') || {}).n || {}).count, 3, r));
    assert.equal(core.execDashboard(data, { rep: 'all', reps: [M, G] }).visits.count, 3);
    // no phantom clinic: the reconciliation lists no clinic visited without an invoice, the coach no clinic "visited 3+ times"
    const rec = core.reconcileErp({ rows: [], clinics, visits: recs, from: '2026-12-01', to: '2026-12-03' });
    assert.ok(rec.perRep.every(p => (p.visitedNoInvoice || []).length === 0), JSON.stringify(rec.perRep.map(p => p.visitedNoInvoice)));
    const ins = core.coachInsights({ from: '2026-12-01', to: '2026-12-03', today: '2026-12-03', repFilter: G, visits: recs, clinics, targets: {}, dayPlans: {} });
    assert.ok(!ins.some(i => i.key === 'stuck'), JSON.stringify(ins.map(i => i.key)));
    // two events on one day are two visits (never collapsed as a double-save)
    const two = core.eventVisits({ eventId: 'e2', name: 'Talk', days: ['2026-12-01'], clinicId: null, rep: G, ts: 5 }).concat(recs.slice(0, 1));
    assert.equal(core.dedupeVisits(two).unique.length, 2);
  });
});

describe('a month runs from the 1st to its last day (owner\'s rule, every month)', () => {
  test('periodBounds: months of 28, 29, 30 and 31 days, the quarter, the week', () => {
    const b = core.periodBounds;
    assert.deepEqual(b(30, '2026-10-08'), { from: '2026-10-01', to: '2026-10-08' });
    ['2026-02-28', '2028-02-29', '2026-09-30', '2026-12-31', '2026-10-01'].forEach(d => assert.deepEqual(b(30, d), { from: d.slice(0, 8) + '01', to: d }));
    assert.deepEqual(b(30, '2026-10-08', true), { from: '2026-09-01', to: '2026-09-08' });
    assert.deepEqual(b(30, '2026-03-31', true), { from: '2026-02-01', to: '2026-02-28' });
    assert.deepEqual(b(30, '2026-01-15', true), { from: '2025-12-01', to: '2025-12-15' });
    assert.deepEqual(b(90, '2026-11-30'), { from: '2026-10-01', to: '2026-11-30' });
    assert.deepEqual(b(90, '2026-05-31', true), { from: '2026-01-01', to: '2026-02-28' });
    assert.deepEqual(b(7, '2026-10-08'), { from: '2026-10-02', to: '2026-10-08' });
    assert.deepEqual(b(7, '2026-10-08', true), { from: '2026-09-25', to: '2026-10-01' });
    assert.deepEqual(b(9999, '2026-10-08'), { from: null, to: null });
  });
  test('fieldVisitsOf: a joint visit logged by both of its people is one visit; two people\'s own visits are two', () => {
    const v = (id, rep, o) => Object.assign({ id, date: '2026-10-08', rep, clinicId: 'c1' }, o);
    const n = (l, who) => core.fieldVisitsOf(l, who).length;
    const both = [v(1, 'A'), v(2, 'B', { withRep: 'A', orderTaken: true, orderTotal: 5 })];
    assert.deepEqual([n(both), n(both, 'A'), n(both, 'B'), n(both, ['A', 'B'])], [1, 1, 1, 1]);
    assert.equal(core.fieldVisitsOf(both)[0].orderTaken, true);
    assert.equal(n([v(1, 'A'), v(2, 'B')]), 2);
    assert.equal(n([v(1, 'A', { ts: 1e12 }), v(2, 'B', { withRep: 'A', ts: 1e12 + 5 * 3600000 })], 'A'), 2); // her own visit in the morning, a joint one later
    assert.equal(n([v(1, 'A', { callOnly: true }), v(2, 'A', { orderOnly: true }), v(3, 'A')]), 1);
  });
  test('dedupeVisits: a double tap is one visit, a second visit the same day is another', () => {
    const v = (id, ts) => ({ id, ts, date: '2026-10-08', rep: 'A', clinicId: 'c1' });
    assert.equal(core.dedupeVisits([v(1, 1e12), v(2, 1e12 + 5000)]).unique.length, 1);
    assert.equal(core.dedupeVisits([v(1, 1e12), v(2, 1e12 + 3 * 3600000)]).unique.length, 2);
    assert.equal(core.dedupeVisits([v(1), v(2)]).unique.length, 1);
  });
  test('wholeMonthOf names a whole month only', () => {
    assert.equal(core.wholeMonthOf('2026-02-01', '2026-02-28'), '2026-02');
    assert.equal(core.wholeMonthOf('2028-02-01', '2028-02-28'), null);
    assert.equal(core.wholeMonthOf('2026-09-01', '2026-10-31'), null);
  });
});

describe('an order and its invoice (the owner\'s rule of 22 Dec: the sale is the invoice, the order is the visit\'s result)', () => {
  const A = 'Mariam', SMN = 'Mariam Example', prods = [{ id: 'p1', name: 'Sonicare 4300', brand: 'Philips' }, { id: 'p2', name: 'Ortho Strip', brand: 'Intensiv' }];
  const clinics = [{ id: 'c1', name: 'Amber Dental', rep: A, cls: 'A' }, { id: 'c2', name: 'Birch Dental', rep: A, cls: 'B' }];
  const line = (d, doc, cust, prod, brand, net, type) => [d, doc, type || 0, prod, 1, net, net, 0, SMN, brand, cust, 'Clinics', 0, ''];
  const order = (id, date, clinicId, pids, o) => Object.assign({ id, date, ts: Date.parse(date + 'T10:00:00'), rep: A, clinicId, orderTaken: true, orderTotal: 100, orders: [{ items: pids.map(p => ({ productId: p, qty: 1 })) }] }, o);
  const run = (visits, rows, o) => core.orderInvoices({ today: (o && o.today) || '2026-11-30', visits, clinics, erpMap: {}, products: prods,
    erpSales: { periods: [{ id: 'x', from: '2026-10-01', to: (o && o.to) || '2026-11-30', repMap: { [SMN]: A }, rows }] } }, o);
  const by = l => Object.fromEntries(l.map(x => [x.id, x]));
  test('the invoice of the same clinic and product within 30 days is the order\'s, to the fils', () => {
    const l = by(run([order('a', '2026-10-05', 'c1', ['p1'])], [line('2026-10-04', 'S0', 'Amber Dental', 'Sonicare 4300', 'Philips', 9), line('2026-10-08', 'S1', 'Amber Dental', 'Sonicare 4300', 'Philips', 71.345), line('2026-10-08', 'S9', 'Birch Dental', 'Sonicare 4300', 'Philips', 5)]));
    assert.deepEqual([l.a.status, l.a.net, l.a.days, l.a.docs.map(d => d.doc), l.a.docs[0].by], ['invoiced', 71.345, 3, ['S1'], 'product']);
  });
  test('day 30 counts, day 31 does not; a return or a free line is no invoice', () => {
    assert.equal(run([order('a', '2026-10-05', 'c1', ['p1'])], [line('2026-11-04', 'S1', 'Amber Dental', 'Sonicare 4300', 'Philips', 50)])[0].status, 'invoiced');
    assert.equal(run([order('a', '2026-10-05', 'c1', ['p1'])], [line('2026-11-05', 'S1', 'Amber Dental', 'Sonicare 4300', 'Philips', 50)])[0].status, 'none');
    assert.equal(run([order('a', '2026-10-05', 'c1', ['p1'])], [line('2026-10-06', 'S1', 'Amber Dental', 'Sonicare 4300', 'Philips', -50, 1), line('2026-10-06', 'S2', 'Amber Dental', 'Sonicare 4300', 'Philips', 0)])[0].status, 'none');
  });
  test('waiting while the days run or the files do not cover them; "none" only when they do', () => {
    assert.equal(run([order('a', '2026-11-20', 'c1', ['p1'])], [])[0].status, 'waiting');
    assert.equal(run([order('a', '2026-10-05', 'c1', ['p1'])], [], { to: '2026-10-20' })[0].status, 'waiting');
    assert.equal(run([order('a', '2026-10-05', 'c1', ['p1'])], [])[0].status, 'none');
  });
  test('an invoice belongs to one order: its product before its brand, the order without one first, then the latest', () => {
    const l = by(run([order('a', '2026-10-05', 'c1', ['p1']), order('b', '2026-10-10', 'c1', ['p2']), order('c', '2026-10-12', 'c1', ['p1'])],
      [line('2026-10-13', 'S1', 'Amber Dental', 'Ortho Strip', 'Intensiv', 10), line('2026-10-13', 'S2', 'Amber Dental', 'Sonicare 4300', 'Philips', 20), line('2026-10-14', 'S3', 'Amber Dental', 'Sonicare 4300', 'Philips', 30)]));
    assert.deepEqual(['a', 'b', 'c'].map(k => l[k].docs.map(d => d.doc).join()), ['S3', 'S1', 'S2']);
  });
  test('another product of the brand is "by brand"; another brand is not the order\'s invoice', () => {
    const r = [line('2026-10-08', 'S1', 'Amber Dental', 'Brush heads', 'Philips', 10), line('2026-10-08', 'S2', 'Birch Dental', 'Floss', 'TePe', 10)];
    const l = by(run([order('a', '2026-10-05', 'c1', ['p1']), order('b', '2026-10-05', 'c2', ['p1'])], r));
    assert.deepEqual([l.a.docs[0].by, l.b.status], ['brand', 'none']);
  });
  test('an order of any age is read: items on the orders, an older list, an older {product: quantity}, nothing at all', () => {
    const rows = [line('2026-10-08', 'S1', 'Amber Dental', 'Sonicare 4300', 'Philips', 10)];
    [{ orders: [{ items: [{ productId: 'p1', qty: 2 }] }] }, { orders: [], orderItems: [{ productId: 'p1', qty: 2 }] }, { orders: undefined, orderItems: { p1: 2, p2: 0 } }].forEach(o =>
      assert.equal(run([Object.assign(order('a', '2026-10-05', 'c1', []), { orders: undefined }, o)], rows)[0].docs.length, 1, JSON.stringify(o)));
    [{ orders: undefined }, { orders: null, orderItems: null }, { orders: [null, {}] }].forEach(o => assert.equal(run([Object.assign(order('a', '2026-10-05', 'c1', []), o)], rows)[0].status, 'none'));
  });
  test('the funnel: led field visits, those that ordered, those invoiced — a phone order and a double tap stay out, the parts add up', () => {
    const v = (id, date, o) => Object.assign({ id, date, ts: Date.parse(date + 'T10:00:00'), rep: A, clinicId: 'c1' }, o);
    const visits = [order('a', '2026-10-05', 'c1', ['p1']), order('b', '2026-10-06', 'c2', ['p1']), order('w', '2026-11-25', 'c2', ['p1']), order('ph', '2026-10-07', 'c1', ['p1'], { orderOnly: true }), v('n', '2026-10-08'), v('n2', '2026-10-08', { ts: Date.parse('2026-10-08T10:00:03') })];
    const f = core.orderFunnel({ today: '2026-11-30', visits, clinics, erpMap: {}, products: prods, erpSales: { periods: [{ id: 'x', from: '2026-10-01', to: '2026-11-30', repMap: { [SMN]: A }, rows: [line('2026-10-06', 'S1', 'Amber Dental', 'Sonicare 4300', 'Philips', 5.005)] }] } }, { rep: A });
    assert.equal(f.visits, 4); assert.equal(f.orders, 3); assert.equal(f.invoiced + f.waiting + f.none, f.orders); assert.equal(f.conversion, 75); assert.equal(f.waiting, 1);
  });
});
