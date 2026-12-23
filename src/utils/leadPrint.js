import { format } from 'date-fns';
import { printPage, escapeHtml as e } from './printPage';
import { LEAD_DOCUMENTS } from '../config/platform';
import { ageText, schoolStageOf } from './leadStudents';

const fmt = (ts) => (ts?.toDate ? format(ts.toDate(), 'yyyy-MM-dd HH:mm') : '');
const ltr = (s) => (s ? `<span dir="ltr">${e(s)}</span>` : '');
// The national IDs stay on screen; on paper only their last four digits.
const maskId = (v) => { const s = String(v || ''); return s.length > 4 ? `••••••${s.slice(-4)}` : s; };

// A new customer's file on paper: the family, the students, where the file
// stands, and the whole timeline (oldest first).
export function printLeadFile({ t, i18n, lead, activity, branchName, deptName }) {
  const row = (label, value) => (value ? `<tr><th>${e(label)}</th><td>${value}</td></tr>` : '');
  const phones = [lead.phone, lead.altPhone, ...(lead.extraPhones || [])].filter(Boolean).map((p) => ltr(p)).join(' · ');
  const side = lead.sideStatus ? `${e(t(`platform.leads.side.${lead.sideStatus}`))}${lead.sideReason ? ` — ${e(lead.sideStatus === 'LOST' ? t(`platform.leads.loss.${lead.sideReason}`, lead.sideReason) : lead.sideReason)}` : ''}` : '';
  const info = [
    row(t('leadPrint.code'), ltr(lead.code)),
    row(t('leadPrint.parent'), e(lead.parentName)),
    row(t('leadPrint.phones'), phones),
    row(t('join.emailShort'), ltr(lead.email)),
    row(t('platform.leads.registeredBranch'), e(branchName(lead.branch))),
    row(t('leadPrint.source'), e([t(`platform.leads.sources.${lead.source}`, lead.source || ''), lead.heardFrom, lead.heardFromSub, lead.campaign, lead.referrer].filter(Boolean).join(' — '))),
    row(t('leadPrint.owner'), e(lead.assignedToName)),
    row(t('leadPrint.stage'), e(t(`platform.leads.stages.${lead.stage}`, lead.stage || ''))),
    row(t('leadPrint.side'), side),
    row(t('platform.leads.form.interest'), lead.interest ? e(t(`platform.leads.interest.${lead.interest}`, lead.interest)) : ''),
    row(t('platform.enrollFor.title'), lead.enrollFor ? e(t(`platform.enrollFor.${lead.enrollFor}`)) : ''),
    row(t('platform.leads.form.district'), e(lead.district)),
    row(t('leadPrint.created'), ltr(fmt(lead.createdAt))),
    row(t('leadPrint.lastContact'), ltr(fmt(lead.lastContactAt))),
    row(t('platform.leads.nextFollowUp'), ltr(fmt(lead.nextFollowUp))),
    row(t('platform.leads.visitAt'), ltr(fmt(lead.visitAt))),
    row(t('platform.leads.testResult'), lead.testResult ? e(t(`platform.leads.results.${lead.testResult}`)) : ''),
    row(t('platform.leads.academicNumber'), ltr(lead.academicNumber)),
    row(t('leadPrint.noAnswer'), lead.noAnswerCount ? String(lead.noAnswerCount) : ''),
  ].join('');
  const students = (lead.students || []).map((s, i) => `<tr><td>${i + 1}</td><td>${e(s.name || '—')}</td><td>${ltr(s.grade)}${s.grade ? ` <small>${e(t(`platform.leads.schoolStage.${schoolStageOf(s.grade)}`))}</small>` : ''}</td><td>${e(s.curriculum ? deptName(s.curriculum) : '')}</td><td>${s.gender ? e(t(`platform.gender.${s.gender}`)) : ''}</td><td>${s.birthDate ? `${ltr(s.birthDate)} <small>(${e(ageText(t, s.birthDate))})</small>` : ''}</td><td>${ltr(maskId(s.nationalId))}</td><td>${e(s.currentSchool || '')}</td></tr>`).join('');
  const docs = LEAD_DOCUMENTS.some((k) => (lead.documents || {})[k] !== undefined)
    ? `<p class="docs"><b>${e(t('platform.leads.documents'))}:</b> ${LEAD_DOCUMENTS.map((k) => `${(lead.documents || {})[k] ? '☑' : '☐'} ${e(t(`platform.leads.docs.${k}`))}`).join(' &nbsp; ')}</p>` : '';
  const acts = [...activity].filter((a) => !['DIAL', 'WA_OPEN'].includes(a.type)).sort((a, b) => (a.at?.toMillis?.() || 0) - (b.at?.toMillis?.() || 0));
  const timeline = acts.map((a) => `<tr><td class="nw">${ltr(fmt(a.at))}</td><td class="nw">${e(t(`platform.leads.activityTypes.${a.type}`, a.type || ''))}</td><td class="txt">${e(a.text || '')}</td><td>${e(a.byName || '')}</td></tr>`).join('');
  return printPage({
    title: t('leadPrint.title'),
    subtitle: `${lead.parentName || ''} — ${lead.code || ''}`,
    school: t('trips.print.school'), dir: i18n.dir(), lang: i18n.language,
    body: `<h3>${e(t('leadPrint.info'))}</h3><table class="info">${info}</table>
<h3>${e(t('platform.leads.form.students'))} (${(lead.students || []).length})</h3>
<table><thead><tr><th>#</th><th>${e(t('leadPrint.student'))}</th><th>${e(t('leadPrint.grade'))}</th><th>${e(t('platform.leads.form.curriculum'))}</th><th>${e(t('platform.leads.form.gender'))}</th><th>${e(t('platform.leads.form.birthDate'))}</th><th>${e(t('platform.leads.nationalId'))}</th><th>${e(t('platform.leads.form.currentSchool'))}</th></tr></thead><tbody>${students}</tbody></table>
${docs}
<h3>${e(t('platform.leads.timeline'))} (${acts.length})</h3>
<table><thead><tr><th>${e(t('leadPrint.at'))}</th><th>${e(t('leadPrint.type'))}</th><th>${e(t('leadPrint.details'))}</th><th>${e(t('leadPrint.by'))}</th></tr></thead><tbody>${timeline || `<tr><td colspan="4">${e(t('leadPrint.noActivity'))}</td></tr>`}</tbody></table>`,
    css: 'h3 { margin: 12px 0 4px; font-size: 11pt; color: #0369a1 } table { width: 100%; border-collapse: collapse; font-size: 9pt; margin-bottom: 6px } th, td { border: 1px solid #cbd5e1; padding: 3px 6px; text-align: start; vertical-align: top } thead th { background: #f1f5f9 } table.info th { width: 28%; background: #f8fafc; font-weight: normal; color: #475569 } td.nw { white-space: nowrap } td.txt { white-space: pre-line } small { color: #64748b } .docs { font-size: 9pt; margin: 6px 0 } tr { page-break-inside: avoid }',
  });
}
