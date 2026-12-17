import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAdminPermissions, adminCan } from '../../config/adminPermissions';
import { X, Clock, CheckCircle2, User, MapPin, Loader2, Trash2, UserPlus, MessageCircle, MessageSquare, ShieldCheck, Link2, Share2, Pencil, Paperclip, Plus, FileText, Wallet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { collection, query, orderBy, onSnapshot, addDoc, serverTimestamp, doc, updateDoc, deleteDoc, deleteField } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../../config/firebase';
import { MAX_PUBLIC_FILES, MAX_PUBLIC_FILE_BYTES, fileToBase64 } from '../../utils/publicSubmission';
import AttachmentUploader from '../publicReport/AttachmentUploader';
import useAuthStore from '../../stores/useAuthStore';
import { messageSentFields } from '../../utils/messageSent';
import { useUsers } from '../../hooks/useUsers';
import { useBranches, useDepartments, useProblemTypes, usePlatforms } from '../../hooks/useOrgData';
import { ROLES } from '../../config/roles';
import { userBranches, canSeeModule } from '../../utils/scope';
import TicketConvertModal from './TicketConvertModal';
import { TICKET_STATUS_BADGE } from '../../config/techSupport';
import { waLink, shareLink, buildCredentialMessage, buildTechSupportReceiptMessage, buildTechSupportResolutionMessage, buildTechSupportShareMessage, toWhatsAppNumber, appendAttachmentLinks, appendResolutionLinks } from '../../utils/whatsapp';
import { useMessageTemplates } from '../../hooks/useMessageTemplates';
import { useWhatsAppApi } from '../../hooks/useWhatsAppApi';
import AssigneeMultiSelect, { eligibleAssignees } from '../common/AssigneeMultiSelect';
import ErrorBoundary from '../common/ErrorBoundary';
import TechSupportEditForm from './TechSupportEditForm';
import RecordViewers from '../common/RecordViewers';
import { format } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import PhoneLink from '../common/PhoneLink';
import VagueResolutionBadge from '../common/VagueResolutionBadge';
import { isVagueTicket } from '../../utils/vagueResolution';

export default function TechSupportDetails({ ticket, onClose }) {
  return (
    <ErrorBoundary key={ticket.id} onClose={onClose}>
      <TechSupportDetailsInner ticket={ticket} onClose={onClose} />
    </ErrorBoundary>
  );
}

function TechSupportDetailsInner({ ticket, onClose }) {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'ar' ? ar : enUS;
  const listSep = i18n.language === 'ar' ? '، ' : ', ';
  const getActionName = (action) => t(`actions.techSupport.${action}`, action);
  const { user, userData } = useAuthStore();
  const users = useUsers();
  const branches = useBranches();
  const departments = useDepartments();
  const problemTypes = useProblemTypes();
  const platforms = usePlatforms();
  const templates = useMessageTemplates();
  const [logs, setLogs] = useState([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedAssignees, setSelectedAssignees] = useState(ticket.assignedTo || []);
  const [showCredsForm, setShowCredsForm] = useState(false);
  const [username, setUsername] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [resolutionNote, setResolutionNote] = useState('');
  const [resFiles, setResFiles] = useState([]);
  const [resKept, setResKept] = useState([]);
  const [resLinks, setResLinks] = useState([]);
  const [resError, setResError] = useState(null);
  const [showEdit, setShowEdit] = useState(false);

  useEffect(() => {
    setSelectedAssignees(ticket.assignedTo || []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket.id]);

  const isAdmin = userData?.role === ROLES.ADMIN;

  const adminCaps = useAdminPermissions();
  // Mirrors firestore.rules' canEditRecord/canDeleteRecord: a branch-scoped
  // holder of the edit/delete permission only gets it for their own branch.
  const inScope = isAdmin || userData?.access === 'all' || userBranches(userData).includes(ticket.branch);
  const canEdit = isAdmin || (inScope && userData?.perms?.edit === true);
  const canDelete = isAdmin ? adminCan(userData, adminCaps, 'delete') : (inScope && userData?.perms?.delete === true);
  // Converting moves the record into the complaints module, so that section
  // must be open to the employee too — except the IT team, who hand tickets
  // over without seeing complaints (see convertTechTicketToComplaint).
  const seesComplaints = canSeeModule(userData, 'complaints');
  const canConvert = canEdit && (seesComplaints || userData?.department === 'IT') && !['SOLVED', 'WAITING_CONFIRMATION', 'CLOSED'].includes(ticket.status);
  const [showConvert, setShowConvert] = useState(false);
  const seesFinance = canSeeModule(userData, 'finance');
  const canFinance = canEdit && (seesFinance || userData?.department === 'IT') && !['SOLVED', 'WAITING_CONFIRMATION', 'CLOSED'].includes(ticket.status);
  const [showFinance, setShowFinance] = useState(false);
  const navigate = useNavigate();
  const handleConverted = ({ complaintId, complaintDocId }) => {
    setShowConvert(false);
    alert(t('ticketConvert.successAlert', { id: complaintId }));
    onClose();
    if (seesComplaints) navigate(`/complaints?openId=${complaintDocId}`);
  };
  const handleFinance = ({ complaintId, complaintDocId }) => {
    setShowFinance(false);
    alert(t('financeConvert.success', { id: complaintId }));
    onClose();
    if (seesFinance) navigate(`/finance?openId=${complaintDocId}`);
  };

  useEffect(() => {
    const q = query(collection(db, `techSupportTickets/${ticket.id}/activityLog`), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setLogs(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => unsubscribe();
  }, [ticket.id]);

  const addLog = async (action, metadata = {}, updates = null) => {
    const now = serverTimestamp();
    await addDoc(collection(db, `techSupportTickets/${ticket.id}/activityLog`), {
      action,
      actorId: user.uid,
      actorName: userData?.name || t('common.user'),
      metadata,
      createdAt: now,
    });
    if (updates) {
      await updateDoc(doc(db, 'techSupportTickets', ticket.id), { ...updates, updatedAt: now });
    }
  };

  const handleAssign = async () => {
    const before = ticket.assignedTo || [];
    const addedIds = selectedAssignees.filter((id) => !before.includes(id));
    const removedIds = before.filter((id) => !selectedAssignees.includes(id));
    if (addedIds.length === 0 && removedIds.length === 0) {
      alert(t('assigneeSelect.noChangeAlert'));
      return;
    }
    const selectedUsers = selectedAssignees.map((id) => users.find((u) => u.id === id)).filter(Boolean);
    const addedNames = addedIds.map((id) => users.find((u) => u.id === id)?.name).filter(Boolean);
    const removedNames = removedIds.map((id) => ticket.assignedToNames?.[before.indexOf(id)] || users.find((u) => u.id === id)?.name).filter(Boolean);
    setLoading(true);
    try {
      await addLog(
        before.length === 0 ? 'TICKET_ASSIGNED' : 'TICKET_TRANSFERRED',
        { toUserNames: selectedUsers.map((u) => u.name), addedNames, removedNames },
        { assignedTo: selectedAssignees, assignedToNames: selectedUsers.map((u) => u.name), assignedAt: serverTimestamp(), status: ticket.status === 'NEW' ? 'ASSIGNED' : ticket.status }
      );
    } finally {
      setLoading(false);
    }
  };

  const handleStart = async () => {
    setLoading(true);
    try {
      await addLog('PROCESSING_STARTED', {}, { status: 'IN_PROGRESS' });
    } finally {
      setLoading(false);
    }
  };

  // Not every ticket needs an account credential reset — IT can save just a
  // resolutionNote, just credentials, or both. Kept on the ticket (not
  // cleared after sending) since the same credentials are often needed
  // again later (parent didn't receive the message, lost it, etc.).
  const hasPartialCredentials = Boolean(username.trim()) !== Boolean(tempPassword.trim());
  const hasFullCredentials = Boolean(username.trim() && tempPassword.trim());
  const resAttachmentCount = resKept.length + resFiles.length;
  const cleanResLinks = resLinks.map((l) => ({ label: l.label.trim(), url: l.url.trim() })).filter((l) => l.url);
  const canSaveResolution = !hasPartialCredentials && (hasFullCredentials || Boolean(resolutionNote.trim()) || resAttachmentCount > 0 || cleanResLinks.length > 0);
  const hasResolution = Boolean(ticket.credentials || ticket.resolutionNote || ticket.resolutionAttachments?.length || ticket.resolutionLinks?.length);

  const addResFiles = (newFiles) => {
    setResError(null);
    const oversized = newFiles.find((f) => f.size > MAX_PUBLIC_FILE_BYTES);
    if (oversized) {
      setResError(t('publicReport.fileSizeError', { name: oversized.name, max: (MAX_PUBLIC_FILE_BYTES / 1024 / 1024).toFixed(0) }));
      return;
    }
    if (resAttachmentCount + newFiles.length > MAX_PUBLIC_FILES) {
      setResError(t('publicReport.maxFilesError', { count: MAX_PUBLIC_FILES }));
      return;
    }
    setResFiles((prev) => [...prev, ...newFiles]);
  };

  const openResolutionForm = () => {
    setUsername(ticket.credentials?.username || '');
    setTempPassword(ticket.credentials?.tempPassword || '');
    setResolutionNote(ticket.resolutionNote || '');
    setResKept(ticket.resolutionAttachments || []);
    setResLinks((ticket.resolutionLinks || []).map((l) => ({ label: l.label || '', url: l.url || '' })));
    setResFiles([]);
    setResError(null);
    setShowCredsForm(true);
  };

  const handleSaveResolution = async () => {
    if (!canSaveResolution) return;
    const trimmedUsername = username.trim();
    const trimmedPassword = tempPassword.trim();
    const trimmedNote = resolutionNote.trim();
    setLoading(true);
    setResError(null);
    try {
      // wa.me links can't carry files, so each one is uploaded and its link
      // goes into the message instead (see withAttachmentLinks below).
      const upload = httpsCallable(functions, 'uploadTechSupportResolutionFile');
      const uploaded = [];
      for (const file of resFiles) {
        const { data } = await upload({
          ticketDocId: ticket.id,
          file: { fileName: file.name, mimeType: file.type || 'application/octet-stream', base64Data: await fileToBase64(file) },
        });
        uploaded.push(data);
      }
      const attachments = [...resKept, ...uploaded];
      const updates = {
        credentials: trimmedUsername && trimmedPassword ? { username: trimmedUsername, tempPassword: trimmedPassword } : deleteField(),
        resolutionNote: trimmedNote || deleteField(),
        resolutionAttachments: attachments.length ? attachments : deleteField(),
        resolutionLinks: cleanResLinks.length ? cleanResLinks : deleteField(),
      };
      // Writing a resolution means the ticket is solved, not still "in
      // progress" — unless it's already closed, which an edit shouldn't undo.
      if (ticket.status !== 'CLOSED') {
        updates.status = 'SOLVED';
        updates.solvedBy = user.uid;
        updates.solvedByName = userData?.name || t('common.user');
      }
      await addLog('CREDENTIALS_PREPARED', {}, updates);
      setShowCredsForm(false);
    } catch (err) {
      console.error(err);
      setResError(t('techSupportDetails.attachmentUploadError'));
    } finally {
      setLoading(false);
    }
  };

  // Fires on the WhatsApp link's click — not awaited, same as the
  // equivalent complaints resolution-send link, so it never blocks the
  // browser from opening wa.me. Sending the resolution closes the ticket —
  // parents rarely confirm back, and waiting on them left solved tickets
  // counted as overdue. credentials/resolutionNote are deliberately left in
  // place so the same message can be resent later from the closed ticket.
  const waApi = useWhatsAppApi();
  const [waSending, setWaSending] = useState(null);
  const sendViaApi = async (event) => {
    if (!confirm(t('waApi.confirmSend', { phone: ticket.parentPhone }))) return;
    setWaSending(event);
    try {
      await httpsCallable(functions, 'sendWhatsAppApiMessage')({ kind: 'techSupport', docId: ticket.id, event });
      // The function records the receipt "sent by" fields; a resolution
      // goes through the same close-the-ticket flow as the wa.me link.
      if (event === 'resolution') handleResolutionSent();
      alert(t('waApi.sentOk'));
    } catch (err) {
      console.error(err);
      alert(err.message || t('waApi.sendFailed'));
    } finally {
      setWaSending(null);
    }
  };

  const handleResolutionSent = () => {
    const hasCredentials = ticket.credentials?.username && ticket.credentials?.tempPassword;
    if (!hasResolution) return;
    const now = serverTimestamp();
    addLog('CREDENTIALS_SENT', {
      sentToPhone: ticket.parentPhone,
      ...(hasCredentials ? { usernameSent: ticket.credentials.username } : {}),
      ...(ticket.resolutionAttachments?.length ? { attachmentsSent: ticket.resolutionAttachments.length } : {}),
    }, ticket.status === 'CLOSED' && ticket.resolutionMessageSentAt
      // A resend from an already-closed ticket keeps the original send time and sender.
      ? {}
      : { ...messageSentFields('resolution', user, userData), ...(ticket.status === 'CLOSED' ? {} : { status: 'CLOSED', closedAt: now }) });
  };

  const handleReopen = async () => {
    const reason = prompt(t('techSupportDetails.reopenPrompt'));
    if (!reason) return;
    setLoading(true);
    try {
      await addLog('TICKET_REOPENED', { reason }, { status: 'REOPENED', reopenCount: (ticket.reopenCount || 0) + 1 });
    } finally {
      setLoading(false);
    }
  };

  const handleEscalate = async () => {
    setLoading(true);
    try {
      // Bumping `escalation` (rather than just logging) is what triggers the
      // manager/executive notification server-side in handleItTicketAssignment.
      await addLog('TICKET_ESCALATED', { manual: true }, { escalation: (ticket.escalation || 0) + 1 });
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    const reason = prompt(t('techSupportDetails.deletePrompt'));
    if (!reason) return;
    setLoading(true);
    try {
      // Archived before the real delete — the ticket's own activityLog
      // subcollection would otherwise become orphaned and unreachable the
      // moment its parent doc is gone (same reasoning as complaints' delete).
      await addDoc(collection(db, 'deletedTechSupportTickets'), {
        ticket,
        activityLog: [
          ...logs,
          { action: 'TICKET_DELETED', actorId: user.uid, actorName: userData?.name || t('common.user'), metadata: { reason }, createdAt: new Date() },
        ],
        reason,
        deletedBy: user.uid,
        deletedByName: userData?.name || t('common.user'),
        deletedAt: serverTimestamp(),
      });
      await deleteDoc(doc(db, 'techSupportTickets', ticket.id));
      onClose();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleNote = async () => {
    if (!note.trim()) return;
    setLoading(true);
    try {
      await addLog('NOTE_ADDED', { note });
      setNote('');
    } finally {
      setLoading(false);
    }
  };

  const problemTypeName = problemTypes.find((pt) => pt.id === ticket.problemType)?.name || ticket.problemType;
  const platformName = platforms.find((p) => p.id === ticket.platform)?.name || ticket.platform;
  const branchName = branches.find((b) => b.id === ticket.branch)?.name || ticket.branch;
  const departmentName = ticket.department ? (departments.find((d) => d.id === ticket.department)?.name || ticket.department) : '';

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[100] flex justify-end">
      <div className="w-full max-w-2xl bg-slate-50 h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-300">

        <div className="bg-white px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 z-10">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <h2 className="text-xl font-bold text-slate-900">{ticket.ticketId}</h2>
              <span className={`px-2.5 py-1 rounded-md text-xs font-medium border ${TICKET_STATUS_BADGE[ticket.status]}`}>
                {t(`statuses.techSupport.${ticket.status}`, ticket.status)}
              </span>
              {isVagueTicket(ticket) && <VagueResolutionBadge />}
              {ticket.source === 'PARENT_PORTAL' && (
                <span className="px-2.5 py-1 rounded-md text-xs font-medium border bg-primary/10 text-primary border-primary/20 flex items-center gap-1">
                  <Link2 className="w-3 h-3" />
                  {t('techSupportDetails.viaPublicLink')}
                </span>
              )}
              {ticket.hasInternalComment && (
                <span className="px-2.5 py-1 rounded-md text-xs font-medium border bg-amber-100 text-amber-700 border-amber-200 flex items-center gap-1">
                  <MessageSquare className="w-3 h-3" />
                  {t('common.hasInternalComment')}
                </span>
              )}
            </div>
            <RecordViewers kind="techSupport" docId={ticket.id} />
            <p className="text-sm text-slate-500 flex items-center gap-2">
              <Clock className="w-4 h-4" />
              {ticket.createdAt ? format(ticket.createdAt.toDate(), 'PP p', { locale: dateLocale }) : ''}
            </p>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">

          {!canEdit && (
            <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-xl p-3">
              {t('techSupportDetails.readOnlyNotice')}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <a
              href={shareLink(buildTechSupportShareMessage(ticket, branchName, templates.techSupportShare))}
              target="_blank"
              rel="noreferrer"
              className="px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-50 transition-colors flex items-center gap-2"
            >
              <Share2 className="w-4 h-4" />
              {t('common.shareWithStaff')}
            </a>
            {canEdit && (
              <button disabled={loading} onClick={() => setShowEdit(true)} className="px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-50 transition-colors flex items-center gap-2">
                <Pencil className="w-4 h-4" />
                {t('complaintDetails.editDetailsBtn')}
              </button>
            )}
            {!ticket.receiptMessageSentAt && ticket.parentPhone && (
              <a
                href={waLink(ticket.parentPhone, buildTechSupportReceiptMessage(ticket, templates.techSupportReceipt))}
                target="_blank"
                rel="noreferrer"
                onClick={() => updateDoc(doc(db, 'techSupportTickets', ticket.id), messageSentFields('receipt', user, userData))}
                className="px-4 py-2 bg-[#25D366] text-white rounded-lg text-sm font-medium hover:brightness-95 transition-all flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                {t('techSupportDetails.sendReceiptWhatsApp')}
              </a>
            )}
            {waApi.enabled && !ticket.receiptMessageSentAt && ticket.parentPhone && (
              <button disabled={!!waSending} onClick={() => sendViaApi('receipt')} className="px-4 py-2 bg-emerald-700 text-white rounded-lg text-sm font-medium hover:bg-emerald-800 transition-all flex items-center gap-2 disabled:opacity-60">
                {waSending === 'receipt' ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageCircle className="w-4 h-4" />}
                {t('waApi.sendReceiptApi')}
              </button>
            )}
            {canEdit && ticket.status === 'ASSIGNED' && (
              <button disabled={loading} onClick={handleStart} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">
                {t('techSupportDetails.startProcessing')}
              </button>
            )}
            {canEdit && ticket.status !== 'CLOSED' && (
              <button disabled={loading} onClick={openResolutionForm} className="px-4 py-2 bg-[#25D366] text-white rounded-lg text-sm font-medium hover:brightness-95 transition-all flex items-center gap-2">
                <MessageCircle className="w-4 h-4" />
                {hasResolution ? t('techSupportDetails.editResolutionBtn') : t('techSupportDetails.prepareCredentialsBtn')}
              </button>
            )}
            {hasResolution && ticket.parentPhone && (
              <a
                href={waLink(ticket.parentPhone, appendResolutionLinks(appendAttachmentLinks(ticket.credentials?.username && ticket.credentials?.tempPassword
                  ? buildCredentialMessage({
                    ticketId: ticket.ticketId,
                    studentName: ticket.studentName,
                    platformName: platforms.find((p) => p.id === ticket.platform)?.name,
                    platformLink: ticket.platformLink,
                    username: ticket.credentials.username,
                    tempPassword: ticket.credentials.tempPassword,
                  }, templates.credential)
                  : buildTechSupportResolutionMessage(ticket, ticket.resolutionNote, templates.techSupportResolution),
                ticket.resolutionAttachments), ticket.resolutionLinks))}
                target="_blank"
                rel="noreferrer"
                onClick={handleResolutionSent}
                className="px-4 py-2 bg-[#25D366] text-white rounded-lg text-sm font-medium hover:brightness-95 transition-all flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                {t('techSupportDetails.sendCredentialsWhatsApp')}
              </a>
            )}
            {waApi.enabled && hasResolution && ticket.parentPhone && (
              <button disabled={!!waSending} onClick={() => sendViaApi('resolution')} className="px-4 py-2 bg-emerald-700 text-white rounded-lg text-sm font-medium hover:bg-emerald-800 transition-all flex items-center gap-2 disabled:opacity-60">
                {waSending === 'resolution' ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageCircle className="w-4 h-4" />}
                {t('waApi.sendResolutionApi')}
              </button>
            )}
            {canEdit && ticket.status === 'CLOSED' && (
              <button disabled={loading} onClick={handleReopen} className="px-4 py-2 bg-orange-600 text-white rounded-lg text-sm font-medium hover:bg-orange-700 transition-colors">
                {t('techSupportDetails.reopenBtn')}
              </button>
            )}
            {canEdit && !['CLOSED'].includes(ticket.status) && (
              <button disabled={loading} onClick={handleEscalate} className="px-4 py-2 bg-white border border-orange-300 text-orange-700 rounded-lg text-sm font-medium hover:bg-orange-50 transition-colors">
                {t('techSupportDetails.escalateBtn')}
              </button>
            )}
            {canConvert && (
              <button disabled={loading} onClick={() => setShowConvert(true)} className="px-4 py-2 bg-white border border-primary/40 text-primary rounded-lg text-sm font-medium hover:bg-primary/5 transition-colors flex items-center gap-2">
                <FileText className="w-4 h-4" />
                {t('techSupportDetails.convertToComplaintBtn')}
              </button>
            )}
            {canFinance && (
              <button disabled={loading} onClick={() => setShowFinance(true)} className="px-4 py-2 bg-white border border-emerald-300 text-emerald-700 rounded-lg text-sm font-medium hover:bg-emerald-50 transition-colors flex items-center gap-2">
                <Wallet className="w-4 h-4" />
                {t('financeConvert.button')}
              </button>
            )}
            {canDelete && (
              <button disabled={loading} onClick={handleDelete} className="px-4 py-2 bg-white border border-red-300 text-red-600 rounded-lg text-sm font-medium hover:bg-red-50 transition-colors flex items-center gap-2 mr-auto">
                <Trash2 className="w-4 h-4" />
                {t('techSupportDetails.deleteBtn')}
              </button>
            )}
          </div>

          {showCredsForm && (
            <div className="bg-white p-4 rounded-xl border border-emerald-200 shadow-sm space-y-3">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                {t('techSupportDetails.credsFormTitle')}
              </h3>
              <textarea
                value={resolutionNote} onChange={(e) => setResolutionNote(e.target.value)}
                placeholder={t('techSupportDetails.resolutionNotePlaceholder')} rows={3}
                className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
              />
              <p className="text-xs text-slate-400">{t('techSupportDetails.credentialsOptionalHint')}</p>
              <input
                type="text" value={username} onChange={(e) => setUsername(e.target.value)}
                placeholder={t('techSupportDetails.usernamePlaceholder')} dir="ltr"
                className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
              <input
                type="text" value={tempPassword} onChange={(e) => setTempPassword(e.target.value)}
                placeholder={t('techSupportDetails.tempPasswordPlaceholder')} dir="ltr"
                className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
              {resKept.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {resKept.map((file, i) => (
                    <span key={file.fileUrl} className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg text-xs text-slate-700">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span dir="ltr">{file.fileName}</span>
                      <button type="button" onClick={() => setResKept((prev) => prev.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600"><X className="w-3.5 h-3.5" /></button>
                    </span>
                  ))}
                </div>
              )}
              <div className="space-y-2">
                <p className="text-sm font-medium text-slate-700">{t('techSupportDetails.resolutionLinksLabel')}</p>
                {resLinks.map((link, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      type="text" value={link.label} placeholder={t('techSupportDetails.linkLabelPlaceholder')}
                      onChange={(e) => setResLinks((prev) => prev.map((l, j) => (j === i ? { ...l, label: e.target.value } : l)))}
                      className="w-2/5 border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-primary"
                    />
                    <input
                      type="url" dir="ltr" value={link.url} placeholder="https://..."
                      onChange={(e) => setResLinks((prev) => prev.map((l, j) => (j === i ? { ...l, url: e.target.value } : l)))}
                      className="flex-1 border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-primary"
                    />
                    <button type="button" onClick={() => setResLinks((prev) => prev.filter((_, j) => j !== i))} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {resLinks.length < 10 && (
                  <button type="button" onClick={() => setResLinks((prev) => [...prev, { label: '', url: '' }])} className="flex items-center gap-1.5 text-sm font-medium text-primary hover:bg-primary/5 px-3 py-1.5 rounded-lg border border-dashed border-primary/40">
                    <Plus className="w-4 h-4" />
                    {t('techSupportDetails.addLinkBtn')}
                  </button>
                )}
              </div>
              <AttachmentUploader
                files={resFiles}
                onAdd={addResFiles}
                onRemove={(i) => setResFiles((prev) => prev.filter((_, j) => j !== i))}
                label={t('techSupportDetails.resolutionAttachmentsLabel')}
              />
              <p className="text-xs text-slate-400">{t('techSupportDetails.resolutionAttachmentsHint')}</p>
              {resError && <p className="text-sm text-red-600">{resError}</p>}
              <p className="text-xs text-slate-500">{t('techSupportDetails.willSendToRegistered')} <span dir="ltr" className="font-mono">{toWhatsAppNumber(ticket.parentPhone)}</span></p>
              <div className="flex gap-2">
                <button disabled={loading || !canSaveResolution} onClick={handleSaveResolution} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-2">
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  {t('techSupportDetails.saveCredentialsBtn')}
                </button>
                <button onClick={() => setShowCredsForm(false)} className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-200">{t('techSupportDetails.cancel')}</button>
              </div>
            </div>
          )}

          {canEdit && ticket.status !== 'CLOSED' && (
            <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
              <h3 className="font-bold text-slate-900 text-sm mb-3 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-slate-400" />
                {(ticket.assignedTo?.length ?? 0) > 0 ? t('assigneeSelect.editAssignmentTitle') : t('assigneeSelect.newAssignmentTitle')}
              </h3>
              {ticket.assignedToNames?.length > 0 && (
                <p className="text-sm text-slate-500 mb-3">{t('assigneeSelect.currentAssigneesLabel')} <span className="font-medium text-slate-800">{ticket.assignedToNames.join(listSep)}</span></p>
              )}
              <div className="space-y-3">
                <AssigneeMultiSelect
                  options={eligibleAssignees(users, { branch: ticket.branch, complaintType: 'IT', stage: ticket.stage, curriculum: ticket.department })}
                  selected={selectedAssignees}
                  onChange={setSelectedAssignees}
                  placeholder={t('assigneeSelect.selectStaffPlaceholder')}
                />
                <button
                  disabled={loading || (selectedAssignees.length === (ticket.assignedTo || []).length && selectedAssignees.every((id) => (ticket.assignedTo || []).includes(id)))}
                  onClick={handleAssign}
                  className="px-5 py-2.5 bg-slate-800 text-white rounded-xl text-sm font-medium hover:bg-slate-900 transition-colors disabled:opacity-50"
                >
                  {t('assigneeSelect.saveAssignmentBtn')}
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-100 flex items-start gap-3 shadow-sm">
              <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-0.5">{t('techSupportDetails.parentGuardian')} ({t(`techSupportForm.relations.${ticket.relation}`, ticket.relation)})</p>
                <p className="font-medium text-slate-900">{ticket.parentName}</p>
                <p className="text-sm text-slate-500 mt-1"><PhoneLink phone={ticket.parentPhone} /></p>
              </div>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-100 flex items-start gap-3 shadow-sm">
              <div className="w-10 h-10 rounded-full bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-0.5">{t('techSupportDetails.student')}</p>
                <p className="font-medium text-slate-900">{ticket.studentName}</p>
                <p className="text-sm text-slate-500 mt-1">{branchName}{departmentName ? ` - ${departmentName}` : ''} - {ticket.stage} {ticket.grade}</p>
              </div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-100 shadow-sm">
            <div className="flex items-center justify-between mb-3 gap-2">
              <h3 className="font-bold text-slate-900 text-lg">{problemTypeName}</h3>
              <span className="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded whitespace-nowrap">{platformName}</span>
            </div>
            {ticket.details && <p className="text-slate-600 leading-relaxed text-sm whitespace-pre-wrap">{ticket.details}</p>}
            <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1">
              <p>{t('techSupportDetails.nationalIdLabel')} <span dir="ltr">{ticket.nationalId}</span> {ticket.academicId && <>· {t('techSupportDetails.academicIdLabel')} <span dir="ltr">{ticket.academicId}</span></>}</p>
              {ticket.parentNationalId && <p className="text-amber-700">{t('techSupportForm.parentNationalIdLabel')}: <span dir="ltr">{ticket.parentNationalId}</span></p>}
              {ticket.platformLink && <p dir="ltr">{ticket.platformLink}</p>}
            </div>
            {ticket.attachments?.length > 0 && (
              <div className="mt-3 pt-3 border-t border-slate-100">
                <h4 className="text-sm font-medium text-slate-700 mb-2">{t('complaintDetails.attachmentsLabel')}</h4>
                <div className="flex flex-wrap gap-2">
                  {ticket.attachments.map((file, i) => (
                    <a key={i} href={file.fileUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg text-sm text-primary hover:bg-slate-100 transition-colors">
                      <Paperclip className="w-4 h-4" />
                      <span dir="ltr">{file.fileName}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
            {ticket.resolutionLinks?.length > 0 && (
              <div className="mt-3 pt-3 border-t border-slate-100">
                <h4 className="text-sm font-medium text-slate-700 mb-2">{t('techSupportDetails.resolutionLinksLabel')}</h4>
                <div className="flex flex-wrap gap-2">
                  {ticket.resolutionLinks.map((l, i) => (
                    <a key={i} href={l.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg text-sm text-emerald-700 hover:bg-emerald-100 transition-colors">
                      <Link2 className="w-4 h-4" />
                      {l.label || <span dir="ltr">{l.url}</span>}
                    </a>
                  ))}
                </div>
              </div>
            )}
            {ticket.resolutionAttachments?.length > 0 && (
              <div className="mt-3 pt-3 border-t border-slate-100">
                <h4 className="text-sm font-medium text-slate-700 mb-2">{t('techSupportDetails.resolutionAttachmentsLabel')}</h4>
                <div className="flex flex-wrap gap-2">
                  {ticket.resolutionAttachments.map((file) => (
                    <a key={file.fileUrl} href={file.fileUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg text-sm text-emerald-700 hover:bg-emerald-100 transition-colors">
                      <Paperclip className="w-4 h-4" />
                      <span dir="ltr">{file.fileName}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div>
            <h3 className="font-bold text-slate-900 text-lg mb-4">{t('techSupportDetails.activityLogTitle')}</h3>
            <div className="space-y-4 relative before:absolute before:inset-y-0 before:right-[15px] before:w-[2px] before:bg-slate-200">
              {logs.map((log) => (
                <div key={log.id} className="relative flex gap-4">
                  <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 z-10 shadow-sm ring-4 ring-slate-50">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm flex-1">
                    <div className="flex justify-between mb-2">
                      <p className="font-medium text-slate-900">{getActionName(log.action)}</p>
                      <p className="text-xs text-slate-400" dir="ltr">{log.createdAt ? format(log.createdAt.toDate(), 'p', { locale: dateLocale }) : ''}</p>
                    </div>
                    <p className="text-sm text-slate-600 mb-1">{t('complaintDetails.by')} {log.actorName || t('complaintDetails.system')}</p>
                    {log.metadata?.sentToPhone && (
                      <div className="mt-2 p-3 bg-emerald-50 text-emerald-800 rounded-lg text-sm border border-emerald-100">
                        {log.metadata.usernameSent
                          ? t('techSupportDetails.credentialsSentDetail', { phone: log.metadata.sentToPhone, username: log.metadata.usernameSent })
                          : t('techSupportDetails.resolutionSentDetail', { phone: log.metadata.sentToPhone })}
                      </div>
                    )}
                    {log.metadata?.changes?.length > 0 && (
                      <div className="mt-2 p-3 bg-slate-50 text-slate-700 rounded-lg text-sm border border-slate-200 space-y-1">
                        {log.metadata.changes.map((c) => (
                          <p key={c.field}>
                            <strong>{t(`techSupportEdit.fields.${c.field}`, c.field)}:</strong>{' '}
                            <span className="text-red-700 line-through">{c.from || '—'}</span>{' ← '}
                            <span className="text-emerald-700">{c.to || '—'}</span>
                          </p>
                        ))}
                      </div>
                    )}
                    {log.action === 'REMINDER_SENT' && (
                      <div className="mt-2 p-3 bg-amber-50 text-amber-800 rounded-lg text-sm border border-amber-100">
                        {t('reminder.logTo', { names: (log.metadata?.toUserNames || []).join('، ') || '—' })}
                        {log.metadata?.note && <p className="mt-1 whitespace-pre-wrap">{log.metadata.note}</p>}
                      </div>
                    )}
                    {log.metadata?.reason && (
                      <div className="mt-2 p-3 bg-red-50 text-red-800 rounded-lg text-sm border border-red-100"><strong>{t('techSupportDetails.reasonLabel')}</strong> {log.metadata.reason}</div>
                    )}
                    {log.action !== 'REMINDER_SENT' && log.metadata?.toUserNames?.length > 0 && (
                      <div className="mt-2 p-3 bg-slate-50 text-slate-700 rounded-lg text-sm border border-slate-200 space-y-1">
                        <p>{t('assigneeSelect.assignedToLogLabel')} <strong>{log.metadata.toUserNames.join(listSep)}</strong></p>
                        {log.metadata.addedNames?.length > 0 && <p className="text-emerald-700">{t('assigneeSelect.addedLogLabel')} {log.metadata.addedNames.join(listSep)}</p>}
                        {log.metadata.removedNames?.length > 0 && <p className="text-red-700">{t('assigneeSelect.removedLogLabel')} {log.metadata.removedNames.join(listSep)}</p>}
                      </div>
                    )}
                    {!log.metadata?.toUserNames && log.metadata?.toUserName && (
                      <div className="mt-2 p-3 bg-slate-50 text-slate-700 rounded-lg text-sm border border-slate-200">{t('techSupportDetails.toLabel')} <strong>{log.metadata.toUserName}</strong></div>
                    )}
                    {log.metadata?.note && <p className="text-sm text-slate-600 mt-1">{log.metadata.note}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-white border-t border-slate-200 p-4">
          <div className="flex items-end gap-3">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('techSupportDetails.addNotePlaceholder')}
              className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors outline-none resize-none h-[52px]"
              rows={1}
            />
            <button disabled={loading} onClick={handleNote} className="px-6 h-[52px] bg-slate-800 text-white rounded-xl hover:bg-slate-900 font-medium transition-colors shadow-sm flex items-center gap-2">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : t('techSupportDetails.addBtn')}
            </button>
          </div>
        </div>
      </div>
      {showEdit && <TechSupportEditForm ticket={ticket} onClose={() => setShowEdit(false)} />}
      {showConvert && <TicketConvertModal ticket={ticket} onClose={() => setShowConvert(false)} onConverted={handleConverted} />}
      {showFinance && <TicketConvertModal ticket={ticket} fixedType="FINANCE" onClose={() => setShowFinance(false)} onConverted={handleFinance} />}
    </div>
  );
}
