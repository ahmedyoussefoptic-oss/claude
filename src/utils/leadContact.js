import { addDoc, collection, doc, updateDoc, Timestamp } from 'firebase/firestore';
import { db } from '../config/firebase';

// A press on a new customer's call or WhatsApp button, kept on the file's
// timeline so the daily calls report counts it even when no result is written.
// `callActivityAt` is only how the report finds the file: it does not mark the
// family as contacted (that is the written log's job).
const recent = new Map();
export function logLeadTouch(leadId, type, { byId, byName, text }) {
  const key = `${leadId}:${type}`;
  if (!leadId || !byId || Date.now() - (recent.get(key) || 0) < 120000) return;
  recent.set(key, Date.now());
  const now = Timestamp.now();
  Promise.all([
    addDoc(collection(db, 'leads', leadId, 'activity'), { type, text, byId, byName: byName || '', at: now }),
    updateDoc(doc(db, 'leads', leadId), { callActivityAt: now }),
  ]).catch((err) => { recent.delete(key); console.error('lead contact', err.message); });
}
