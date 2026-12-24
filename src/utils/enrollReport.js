// The registration-follow-up report (/platform/enrollment → «إصدار تقرير»):
// the figures the dashboard shows for the filters and period on screen, as a
// list of sections (figures, bars, tables) that functions/enrollReport.js
// keeps and opens by link. Counts only: no parent names, phones or IDs.
import { headcountRows, tileSub } from './leadCounts';
import { SERIOUS_LEVELS } from './leadSerious';
import { lossLabel } from '../config/platform';
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '—');
// New customers are counted by students (a file = the students in it, at least one).
const cnt = (list) => (list || []).reduce((a, l) => a + Math.max(1, (l.students || []).length), 0);
const sum = (list, k) => list.reduce((a, r) => a + (r[k] || 0), 0);

// { t, periodText, filters, L, R, E, V (booked visits ahead), P (potential customers, utils/leadSerious.js), stu, W, perf, RS, VS (staff table of the tours and meetings), branchName, deptName, reasonLabel } → report
export function makeEnrollReport({ t, periodText, filters, L, R, E, V, P, stu, W, perf, RS, VS, branchName, deptName, reasonLabel }) {
  const sections = [];
  const add = (id, section) => sections.push({ id, ...section });

  // 1. The figures
  const kpis = [
    { label: t('enrollDash.kpi.students'), value: stu.total, tone: 'emerald' },
    { label: t('enrollDash.kpi.leads'), value: L.n.all, sub: tileSub(t, L.head), tone: 'sky' },
    { label: t('enrollDash.prospects.open'), value: L.n.open, sub: `${tileSub(t, L.headOpen)} · ${t('enrollDash.kpi.prospectsSub', { n: L.overdue })}`, tone: 'amber' },
    { label: t('enrollDash.kpi.enrolled'), value: L.n.enrolled, sub: `${tileSub(t, L.headEnrolled)} · ${t('enrollDash.kpi.conversion', { pct: pct(L.n.enrolled, L.n.all) })}`, tone: 'teal' },
    { label: t('enrollDash.kpi.lost'), value: L.n.lost, sub: `${tileSub(t, L.headLost)} · ${t('enrollDash.kpi.lostSub', { pct: pct(L.n.lost, L.n.all) })}`, tone: 'rose' },
    { label: t('enrollDash.lost.unqualified'), value: L.unqualified, sub: tileSub(t, L.headUnq), tone: 'slate' },
  ];
  if (W) kpis.push({ label: t('enrollDash.kpi.withdrawals'), value: W.reqs.length, sub: t('enrollDash.kpi.withdrawalsSub', { n: W.active }), tone: 'violet' });
  add('summary', { title: t('enrollReport.summary'), kpis });

  // 1b. How the new customers are counted: customers (families) and students side by side, state by state.
  {
    const { main, extra } = headcountRows(t, L.B, V);
    add('headcount', {
      title: t('headcount.title'),
      hint: t('headcount.subtitle'),
      tables: [
        {
          head: [t('headcount.col.item'), t('headcount.col.families'), t('headcount.col.students'), t('headcount.col.note')],
          rows: [...main, ...extra].map((r) => [r.label, r.families, r.students, r.note]),
        },
        { title: t('headcount.how.title'), head: [t('headcount.how.title')], rows: t('headcount.how.items', { returnObjects: true }).map((x) => [x]) },
      ],
    });
  }

  // 1c. The visit appointments: customers who have one, and the booked visits still ahead.
  add('appointments', {
    title: t('headcount.visits.title'),
    kpis: [
      { label: t('headcount.visits.appointed'), value: L.B.appointed.students, sub: tileSub(t, L.B.appointed), tone: 'sky' },
      { label: t('headcount.visits.scheduled'), value: V.students, sub: `${tileSub(t, V)} · ${t('headcount.visits.visitsN', { n: V.visits })}`, tone: 'violet' },
      { label: t('headcount.visits.visited'), value: L.B.visited.students, sub: tileSub(t, L.B.visited), tone: 'teal' },
    ],
  });

  // 1d. The potential customers: visited or not, the customer service's follow-up, how serious they look.
  if (P) {
    const k = (x, o) => t(`enrollDash.serious.${x}`, o);
    const p = (n) => (n == null ? '—' : `${n}%`);
    const F = P.follow;
    const lv = (x) => k(`level.${x}`);
    add('prospects', {
      title: k('title'),
      hint: k('reportHint'),
      kpis: [
        { label: k('open'), value: P.n, sub: tileSub(t, P.head), tone: 'sky' },
        { label: k('visited'), value: cnt(P.visited), sub: k('ofOpen', { pct: pct(cnt(P.visited), P.n).replace('%', '') }), tone: 'teal' },
        { label: k('notVisited'), value: cnt(P.notVisited), sub: k('notVisitedSub', { a: cnt(P.booked), b: cnt(P.unbooked) }), tone: 'amber' },
        ...(P.ready ? [{ label: k('likely'), value: cnt(P.levels.HIGH), sub: k('likelySub'), tone: 'emerald' }] : []),
        { label: k('follow.contacted'), value: p(F.pct.contacted), sub: k('followOf', { n: cnt(F.contacted), total: P.n }), tone: 'sky' },
        { label: k('follow.reached'), value: p(F.pct.reached), sub: k('followOf', { n: cnt(F.reached), total: P.n }), tone: 'emerald' },
        { label: k('follow.recent'), value: p(F.pct.recent), sub: k('followOf', { n: cnt(F.recent), total: P.n }), tone: 'violet' },
        { label: k('follow.onTime'), value: p(F.pct.onTime), sub: k('followOf', { n: cnt(F.onTime), total: P.n }), tone: 'amber' },
        ...(P.ready ? [
          { label: k('perFamilyShort'), value: F.perFamily, sub: k('neverN', { n: cnt(F.never) }), tone: 'slate' },
          { label: k('comms.wa'), value: P.comms.messages, sub: k('comms.waSub', { families: P.comms.waHead.families, students: P.comms.waHead.students, total: P.comms.families }), tone: 'emerald' },
          { label: k('comms.perCustomer'), value: P.comms.perCustomer, sub: k('comms.perCustomerSub', { calls: P.comms.callsPer, messages: P.comms.messagesPer, n: P.comms.families }), tone: 'sky' },
          { label: k('comms.avgGap'), value: P.comms.avgGap == null ? '—' : k('comms.days', { n: P.comms.avgGap }), sub: k('comms.avgGapSub', { n: P.comms.gapFiles }), tone: 'violet' },
        ] : []),
      ],
      ...(P.ready ? {
        bars: [{ title: k('seriousTitle'), total: P.n, rows: SERIOUS_LEVELS.map((x) => ({ label: lv(x), value: cnt(P.levels[x]) })) }],
        tables: [{
          head: [k('col.group'), k('col.count'), k('col.contacted'), k('col.reached'), ...SERIOUS_LEVELS.map(lv)],
          rows: P.groups.map((g) => [k(`group.${g.key}`), g.n, `${cnt(g.contacted)} (${pct(cnt(g.contacted), g.n)})`, `${cnt(g.reached)} (${pct(cnt(g.reached), g.n)})`, ...SERIOUS_LEVELS.map((x) => cnt(g.levels[x]))]),
          foot: [t('enrollDash.cs.total'), P.n, `${cnt(F.contacted)} (${pct(cnt(F.contacted), P.n)})`, `${cnt(F.reached)} (${pct(cnt(F.reached), P.n)})`, ...SERIOUS_LEVELS.map((x) => cnt(P.levels[x]))],
        }, { title: k('how.title'), head: [k('how.title')], rows: t('enrollDash.serious.how.items', { returnObjects: true }).map((x) => [x]) }],
      } : {}),
    });
  }

  // 2. By what they register for
  add('regType', {
    title: t('enrollDash.enroll.title'),
    tables: [{
      head: [t('enrollReport.registrationType'), t('enrollDash.kpi.leads'), t('enrollDash.enroll.open'), t('enrollDash.enroll.visited'), t('enrollDash.enroll.enrolled'), t('enrollDash.enroll.lost'), t('enrollReport.conversionRate')],
      rows: E.map((x) => [t(`platform.enrollFor.${x.k}`), x.total, x.open, x.visited, x.enrolled, x.lost, pct(x.enrolled, x.total)]),
      foot: [t('enrollDash.cs.total'), sum(E, 'total'), sum(E, 'open'), sum(E, 'visited'), sum(E, 'enrolled'), sum(E, 'lost'), pct(sum(E, 'enrolled'), sum(E, 'total'))],
    }],
  });

  // 3. Where they come from and how far they got
  // 2b. Where each source's files got to along the path
  const colHead = (k) => (k === 'ALL' ? t('enrollDash.kpi.leads') : k === 'LOST' ? t('enrollDash.kpi.lost') : k === 'ENROLLED' ? t('enrollDash.kpi.enrolled') : k === 'VISITED' ? t('enrollDash.sourcePath.visited') : t(`platform.leads.stages.${k}`));
  add('sourcePath', {
    title: t('enrollDash.sourcePath.title'),
    tables: [{
      head: [t('enrollDash.sourcePath.source'), ...L.sourcePath.cols.map(colHead), t('enrollDash.sourcePath.conv')],
      rows: L.sourcePath.rows.map((r) => [t(`platform.leads.sources.${r.src}`, r.src), ...r.cells.map((c) => cnt(c)), pct(cnt(r.cells[L.sourcePath.cols.indexOf('ENROLLED')]), cnt(r.mine))]),
      foot: [t('enrollDash.cs.total'), ...L.sourcePath.total.map((c) => cnt(c)), pct(L.n.enrolled, L.n.all)],
    }],
  });

  add('sources', {
    title: t('enrollDash.sources.title'),
    bars: [
      { title: t('enrollDash.sources.title'), total: L.n.all, rows: L.sources.map(([s, n]) => ({ label: t(`platform.leads.sources.${s}`, s), value: n })) },
      { title: t('enrollDash.prospects.funnel'), total: L.funnel[0]?.[1] || 0, rows: L.funnel.map(([s, n]) => ({ label: t(`platform.leads.stages.${s}`), value: n })) },
    ],
  });

  // 3b. The schools the students come from
  if (L.schools.length) {
    add('schools', {
      title: t('enrollDash.schools.title'),
      bars: [
        { title: t('enrollDash.schools.all'), total: L.schools[0][1], rows: L.schools.map(([n, c]) => ({ label: n, value: c })) },
        ...(L.schoolsEnrolled.length ? [{ title: t('enrollDash.schools.enrolled'), total: L.schoolsEnrolled[0][1], rows: L.schoolsEnrolled.map(([n, c]) => ({ label: n, value: c })) }] : []),
      ],
    });
  }

  // 3c. The parents' ratings after the visit
  if (RS && RS.attended) {
    const f1 = (v) => (v == null ? '—' : v);
    add('visits', {
      title: t('enrollDash.ratings.title'),
      hint: t('enrollDash.ratings.hint'),
      kpis: [
        { label: t('enrollDash.visits.attended'), value: RS.attended, sub: t('enrollDash.ratings.finished') + `: ${RS.finished}`, tone: 'slate' },
        { label: t('enrollDash.ratings.sent'), value: RS.sent, sub: pct(RS.sent, RS.finished), tone: 'sky' },
        { label: t('enrollDash.ratings.answered'), value: RS.answered, sub: `${t('enrollDash.ratings.responseRate')} ${pct(RS.answered, RS.sent)}`, tone: 'teal' },
        { label: t('enrollDash.visits.notRated'), value: RS.notRated.length, sub: t('enrollDash.def.notRated', { a: RS.noReply.length, b: RS.notSent.length, c: RS.noFlow }), tone: 'rose' },
        { label: t('enrollDash.ratings.avgTitle'), value: `\u2066${f1(RS.avg)} / 5\u2069`, tone: 'amber' },
        { label: t('enrollDash.ratings.yes'), value: RS.yesRate == null ? '—' : `${RS.yesRate}%`, sub: t('enrollDash.ratings.yesSub'), tone: 'emerald' },
      ],
      bars: [
        { title: t('enrollDash.ratings.distribution'), total: RS.answered, rows: [5, 4, 3, 2, 1].map((n) => ({ label: `\u2066${n} ★\u2069`, value: RS.dist[n] })) },
        { title: t('enrollDash.ratings.intent'), total: RS.answered, rows: ['YES', 'THINKING', 'NO', 'NONE'].map((k) => ({ label: t(`enrollDash.ratings.intents.${k}`), value: RS.intents[k] })) },
      ],
      tables: [
        ...(RS.byCriterion.length ? [{ title: t('enrollDash.ratings.criteria'), head: [t('enrollDash.ratings.criteria'), t('enrollDash.ratings.col.avg'), t('enrollDash.ratings.answered')], rows: RS.byCriterion.map((c) => [t(`enrollDash.ratings.criterion.${c.key}`), `\u2066${c.avg} / 5\u2069`, c.n]) }] : []),
        ...(RS.byBranch.length > 1 ? [{
          title: t('enrollDash.ratings.byBranch'),
          head: ['branch', 'attended', 'answered', 'avg', 'yes', 'no'].map((h) => t(`enrollDash.ratings.col.${h}`)),
          rows: RS.byBranch.map((b) => [branchName(b.branch), b.attended, b.answered, f1(b.avg), b.yes, b.no]),
        }] : []),
      ],
    });
  }

  // 3d. Who ran the tours and the academic / administrative meetings, and who registered
  if (VS && Object.values(VS).some((l) => l.length)) {
    const rowsOut = ['tour', 'academic', 'admin', 'accounting'].flatMap((role) => (VS[role] || []).flatMap((br) => br.people.map((p) => [
      t(`visitMeetings.kinds.${role}`), branchName(br.branch), p.name, p.count, p.registered, p.notRegistered, pct(p.registered, p.count),
    ])));
    add('staff', {
      title: t('enrollDash.staff.title'),
      hint: t('enrollDash.staff.hint'),
      tables: [{
        title: t('enrollDash.staff.title'),
        head: [t('enrollDash.staff.kind'), t('common.branch'), t('enrollDash.staff.person'), ...['count', 'registered', 'notRegistered', 'rate'].map((k) => t(`enrollDash.staff.col.${k}`))],
        rows: rowsOut,
      }],
    });
  }

  // 4. The registered: branches, stages, curricula
  add('enrolled', {
    title: t('enrollDash.enrolled.title'),
    hint: t('enrollDash.enrolled.hint'),
    kpis: [
      { label: t('enrollDash.enrolled.students'), value: R.students, tone: 'emerald' },
      { label: t('enrollDash.enrolled.families'), value: R.families, tone: 'teal' },
      { label: t('enrollDash.docs.students'), value: R.docsStudents, tone: R.docsStudents ? 'amber' : 'emerald' },
    ],
    bars: [
      { title: t('enrollDash.enrolled.byBranch'), total: R.students, rows: R.byBranch.map(([b, n]) => ({ label: branchName(b), value: n })) },
      { title: t('enrollDash.enrolled.byStage'), total: R.students, rows: R.byStage.map(([k, n]) => ({ label: t(`platform.leads.schoolStage.${k}`), value: n })) },
      { title: t('enrollDash.enrolled.byCurriculum'), total: R.students, rows: R.byCurriculum.map(([c, n]) => ({ label: deptName(c), value: n })) },
      ...(R.docsByType.length ? [{ title: t('enrollDash.docs.byType'), total: R.students, rows: R.docsByType.map(([k, list]) => ({ label: t(`platform.leads.docs.${k}`), value: cnt(list) })) }] : []),
    ],
    tables: R.students ? [
      { title: t('enrollDash.enrolled.matrixBranch'), key: R.branchMatrix.map((r) => ({ ...r, label: branchName(r.key) })) },
      { title: t('enrollDash.enrolled.matrixCurriculum'), key: R.currMatrix.map((r) => ({ ...r, label: deptName(r.key) })) },
    ].map(({ title, key }) => ({
      title,
      head: ['', ...R.stages.map((k) => t(`platform.leads.schoolStage.${k}`)), t('enrollDash.enrolled.total')],
      rows: key.map((r) => [r.label, ...R.stages.map((k) => r.cells[k] || 0), Object.values(r.cells).reduce((a, b) => a + b, 0)]),
    })) : [],
  });

  // 5. Customer service
  if (perf?.staff?.length) {
    const s = perf.staff;
    const rate = (r) => (r.attempts ? `${Math.round((100 * r.answered) / r.attempts)}%` : '—');
    add('cs', {
      title: t('enrollDash.cs.title'),
      hint: t('enrollDash.cs.hint'),
      tables: [{
        head: ['employee', 'owned', 'overdue', 'never', 'attempts', 'answered', 'noAnswer', 'rate', 'whatsapp', 'api', 'touched', 'enrolled', 'response'].map((h) => t(`enrollDash.cs.${h}`)),
        rows: s.map((r) => [r.name, r.owned, r.overdue, r.neverContacted, r.attempts, r.answered, r.noAnswer, rate(r), r.whatsapp, r.apiMessages, r.filesTouched, r.enrolled, r.avgFirstResponseH == null ? '—' : t('enrollDash.cs.hours', { n: r.avgFirstResponseH })]),
        foot: [t('enrollDash.cs.total'), sum(s, 'owned'), sum(s, 'overdue'), sum(s, 'neverContacted'), sum(s, 'attempts'), sum(s, 'answered'), sum(s, 'noAnswer'), sum(s, 'attempts') ? `${Math.round((100 * sum(s, 'answered')) / sum(s, 'attempts'))}%` : '—', sum(s, 'whatsapp'), sum(s, 'apiMessages'), sum(s, 'filesTouched'), sum(s, 'enrolled'), ''],
      }],
    });
  }

  // 6. Lost and unqualified customers, and why
  if (L.n.lost || L.unqualified) {
    const why = (name, h) => `${name} · ${t('headcount.reasons.families', { n: h.families })}`;
    add('lost', {
      title: `${t('enrollDash.lost.title')} — ${t('headcount.reasons.unq')}`,
      kpis: [
        { label: t('enrollDash.kpi.lost'), value: L.n.lost, sub: tileSub(t, L.headLost), tone: 'rose' },
        { label: t('enrollDash.lost.unqualified'), value: L.unqualified, sub: tileSub(t, L.headUnq), tone: 'slate' },
      ],
      bars: [
        ...(L.n.lost ? [
          { title: t('headcount.reasons.lost'), total: L.n.lost, rows: L.reasons.map(([r, n, h]) => ({ label: why(r ? lossLabel(t, r) : t('enrollDash.lost.noReason'), h), value: n })) },
          { title: t('enrollDash.lost.atStage'), total: L.n.lost, rows: L.lostAt.map(([s, n]) => ({ label: t(`platform.leads.stages.${s}`), value: n })) },
        ] : []),
        ...(L.unqualified ? [{ title: t('headcount.reasons.unq'), total: L.unqualified, rows: L.unqReasons.map(([r, n, h]) => ({ label: why(r || t('headcount.reasons.none'), h), value: n })) }] : []),
      ],
    });
  }

  // 7. Withdrawals
  if (W && W.reqs.length) {
    add('withdrawals', {
      title: t('enrollDash.withdrawals.title'),
      kpis: [
        { label: t('enrollDash.withdrawals.total'), value: W.reqs.length, tone: 'slate' },
        { label: t('enrollDash.withdrawals.active'), value: W.active, tone: 'amber' },
        { label: t('enrollDash.withdrawals.late'), value: W.late, tone: 'rose' },
        { label: t('enrollDash.withdrawals.withdrawn'), value: W.status.HANDED || 0, tone: 'violet' },
        { label: t('enrollDash.withdrawals.retained'), value: W.status.RETAINED || 0, tone: 'emerald' },
        { label: t('enrollDash.withdrawals.retention'), value: W.retention == null ? '—' : `${W.retention}%`, tone: 'teal' },
      ],
      bars: [
        { title: t('enrollDash.withdrawals.reasons'), total: W.reqs.length, rows: W.reasons.map(([k, n]) => ({ label: reasonLabel(k), value: n })) },
        ...(W.destinations.length ? [{ title: t('enrollDash.withdrawals.destinations'), total: W.reqs.length, rows: W.destinations.map(([k, n]) => ({ label: k, value: n })) }] : []),
        ...(W.joinYears.length ? [{ title: t('enrollDash.withdrawals.joinYears'), total: W.reqs.length, rows: W.joinYears.map(([k, n]) => ({ label: k, value: n })) }] : []),
        ...(W.prevSchools.length ? [{ title: t('enrollDash.withdrawals.prevSchools'), total: W.reqs.length, rows: W.prevSchools.map(([k, n]) => ({ label: k, value: n })) }] : []),
      ],
    });
  }

  // The three lines of the WhatsApp message.
  const csTotals = perf?.staff?.length ? { attempts: sum(perf.staff, 'attempts'), whatsapp: sum(perf.staff, 'whatsapp'), overdue: sum(perf.staff, 'overdue'), never: sum(perf.staff, 'neverContacted') } : null;
  const lines = [
    t('enrollReport.line1', { leads: L.n.all, families: L.head.families, open: L.n.open, enrolled: L.n.enrolled, lost: L.n.lost, unq: L.unqualified, rate: pct(L.n.enrolled, L.n.all) }),
    t('enrollReport.line2', { students: R.students, families: R.families, branches: R.byBranch.slice(0, 4).map(([b, n]) => `${branchName(b)} ${n}`).join('، ') || '—' }),
    csTotals ? t('enrollReport.line3', csTotals) : t('enrollReport.line3None'),
  ];

  return { title: t('enrollReport.title'), period: periodText, filters, lines, sections };
}
