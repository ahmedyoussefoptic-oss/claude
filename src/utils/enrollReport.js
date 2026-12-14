// The registration-follow-up report (/platform/enrollment → «إصدار تقرير»):
// the figures the dashboard shows for the filters and period on screen, as a
// list of sections (figures, bars, tables) that functions/enrollReport.js
// keeps and opens by link. Counts only: no parent names, phones or IDs.
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '—');
const sum = (list, k) => list.reduce((a, r) => a + (r[k] || 0), 0);

// { t, periodText, filters, L, R, E, stu, W, perf, branchName, deptName, reasonLabel } → report
export function makeEnrollReport({ t, periodText, filters, L, R, E, stu, W, perf, branchName, deptName, reasonLabel }) {
  const sections = [];

  // 1. The figures
  const kpis = [
    { label: t('enrollDash.kpi.students'), value: stu.total, tone: 'emerald' },
    { label: t('enrollDash.kpi.leads'), value: L.all.length, tone: 'sky' },
    { label: t('enrollDash.prospects.open'), value: L.open.length, sub: t('enrollDash.kpi.prospectsSub', { n: L.overdue }), tone: 'amber' },
    { label: t('enrollDash.kpi.enrolled'), value: L.enrolled.length, sub: t('enrollDash.kpi.conversion', { pct: pct(L.enrolled.length, L.all.length) }), tone: 'teal' },
    { label: t('enrollDash.kpi.lost'), value: L.lost.length, sub: t('enrollDash.kpi.lostSub', { pct: pct(L.lost.length, L.all.length) }), tone: 'rose' },
  ];
  if (W) kpis.push({ label: t('enrollDash.kpi.withdrawals'), value: W.reqs.length, sub: t('enrollDash.kpi.withdrawalsSub', { n: W.active }), tone: 'violet' });
  sections.push({ title: t('enrollReport.summary'), kpis });

  // 2. By what they register for
  sections.push({
    title: t('enrollDash.enroll.title'),
    tables: [{
      head: [t('enrollReport.registrationType'), t('enrollDash.kpi.leads'), t('enrollDash.enroll.open'), t('enrollDash.enroll.visited'), t('enrollDash.enroll.enrolled'), t('enrollDash.enroll.lost'), t('enrollReport.conversionRate')],
      rows: E.map((x) => [t(`platform.enrollFor.${x.k}`), x.total, x.open, x.visited, x.enrolled, x.lost, pct(x.enrolled, x.total)]),
      foot: [t('enrollDash.cs.total'), sum(E, 'total'), sum(E, 'open'), sum(E, 'visited'), sum(E, 'enrolled'), sum(E, 'lost'), pct(sum(E, 'enrolled'), sum(E, 'total'))],
    }],
  });

  // 3. Where they come from and how far they got
  sections.push({
    title: t('enrollDash.sources.title'),
    bars: [
      { title: t('enrollDash.sources.title'), total: L.all.length, rows: L.sources.map(([s, n]) => ({ label: t(`platform.leads.sources.${s}`, s), value: n })) },
      { title: t('enrollDash.prospects.funnel'), total: L.funnel[0]?.[1] || 0, rows: L.funnel.map(([s, n]) => ({ label: t(`platform.leads.stages.${s}`), value: n })) },
    ],
  });

  // 3b. The schools the students come from
  if (L.schools.length) {
    sections.push({
      title: t('enrollDash.schools.title'),
      bars: [
        { title: t('enrollDash.schools.all'), total: L.schools[0][1], rows: L.schools.map(([n, c]) => ({ label: n, value: c })) },
        ...(L.schoolsEnrolled.length ? [{ title: t('enrollDash.schools.enrolled'), total: L.schoolsEnrolled[0][1], rows: L.schoolsEnrolled.map(([n, c]) => ({ label: n, value: c })) }] : []),
      ],
    });
  }

  // 4. The registered: branches, stages, curricula
  sections.push({
    title: t('enrollDash.enrolled.title'),
    hint: t('enrollDash.enrolled.hint'),
    kpis: [
      { label: t('enrollDash.enrolled.students'), value: R.students, tone: 'emerald' },
      { label: t('enrollDash.enrolled.families'), value: R.families, tone: 'teal' },
    ],
    bars: [
      { title: t('enrollDash.enrolled.byBranch'), total: R.students, rows: R.byBranch.map(([b, n]) => ({ label: branchName(b), value: n })) },
      { title: t('enrollDash.enrolled.byStage'), total: R.students, rows: R.byStage.map(([k, n]) => ({ label: t(`platform.leads.schoolStage.${k}`), value: n })) },
      { title: t('enrollDash.enrolled.byCurriculum'), total: R.students, rows: R.byCurriculum.map(([c, n]) => ({ label: deptName(c), value: n })) },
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
    sections.push({
      title: t('enrollDash.cs.title'),
      hint: t('enrollDash.cs.hint'),
      tables: [{
        head: ['employee', 'owned', 'overdue', 'never', 'attempts', 'answered', 'noAnswer', 'rate', 'whatsapp', 'api', 'touched', 'enrolled', 'response'].map((h) => t(`enrollDash.cs.${h}`)),
        rows: s.map((r) => [r.name, r.owned, r.overdue, r.neverContacted, r.attempts, r.answered, r.noAnswer, rate(r), r.whatsapp, r.apiMessages, r.filesTouched, r.enrolled, r.avgFirstResponseH == null ? '—' : t('enrollDash.cs.hours', { n: r.avgFirstResponseH })]),
        foot: [t('enrollDash.cs.total'), sum(s, 'owned'), sum(s, 'overdue'), sum(s, 'neverContacted'), sum(s, 'attempts'), sum(s, 'answered'), sum(s, 'noAnswer'), sum(s, 'attempts') ? `${Math.round((100 * sum(s, 'answered')) / sum(s, 'attempts'))}%` : '—', sum(s, 'whatsapp'), sum(s, 'apiMessages'), sum(s, 'filesTouched'), sum(s, 'enrolled'), ''],
      }],
    });
  }

  // 6. Lost customers
  if (L.lost.length) {
    sections.push({
      title: t('enrollDash.lost.title'),
      bars: [
        { title: t('enrollDash.lost.reasons'), total: L.lost.length, rows: L.reasons.map(([r, n]) => ({ label: r ? t(`platform.leads.loss.${r}`, r) : t('enrollDash.lost.noReason'), value: n })) },
        { title: t('enrollDash.lost.atStage'), total: L.lost.length, rows: L.lostAt.map(([s, n]) => ({ label: t(`platform.leads.stages.${s}`), value: n })) },
      ],
    });
  }

  // 7. Withdrawals
  if (W && W.reqs.length) {
    sections.push({
      title: t('enrollDash.withdrawals.title'),
      kpis: [
        { label: t('enrollDash.withdrawals.total'), value: W.reqs.length, tone: 'slate' },
        { label: t('enrollDash.withdrawals.active'), value: W.active, tone: 'amber' },
        { label: t('enrollDash.withdrawals.late'), value: W.late, tone: 'rose' },
        { label: t('enrollDash.withdrawals.withdrawn'), value: W.status.HANDED || 0, tone: 'violet' },
        { label: t('enrollDash.withdrawals.retained'), value: W.status.RETAINED || 0, tone: 'emerald' },
        { label: t('enrollDash.withdrawals.retention'), value: W.retention == null ? '—' : `${W.retention}%`, tone: 'teal' },
      ],
      bars: [{ title: t('enrollDash.withdrawals.reasons'), total: W.reqs.length, rows: W.reasons.map(([k, n]) => ({ label: reasonLabel(k), value: n })) }],
    });
  }

  // The three lines of the WhatsApp message.
  const csTotals = perf?.staff?.length ? { attempts: sum(perf.staff, 'attempts'), whatsapp: sum(perf.staff, 'whatsapp'), overdue: sum(perf.staff, 'overdue'), never: sum(perf.staff, 'neverContacted') } : null;
  const lines = [
    t('enrollReport.line1', { leads: L.all.length, open: L.open.length, enrolled: L.enrolled.length, lost: L.lost.length, rate: pct(L.enrolled.length, L.all.length) }),
    t('enrollReport.line2', { students: R.students, families: R.families, branches: R.byBranch.slice(0, 4).map(([b, n]) => `${branchName(b)} ${n}`).join('، ') || '—' }),
    csTotals ? t('enrollReport.line3', csTotals) : t('enrollReport.line3None'),
  ];

  return { title: t('enrollReport.title'), period: periodText, filters, lines, sections };
}
