import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../config/firebase';
import { maskPasswords } from './reportContent';

// The internal (staff-only) comments of the report's records, read from each
// record's activityLog: INTERNAL_COMMENT_ADDED on a complaint, NOTE_ADDED on a
// tech ticket. Only records flagged hasInternalComment are read, a few at a time.
// Returns Map(record id → [{ by, at, text }]) oldest first.
const SOURCES = {
  complaint: { path: 'complaints', action: 'INTERNAL_COMMENT_ADDED', field: 'comment' },
  ticket: { path: 'techSupportTickets', action: 'NOTE_ADDED', field: 'note' },
};

export async function loadInternalComments(records, kind) {
  const src = SOURCES[kind];
  const out = new Map();
  const todo = records.filter((r) => r.hasInternalComment);
  for (let i = 0; i < todo.length; i += 15) {
    await Promise.all(todo.slice(i, i + 15).map(async (r) => {
      try {
        const snap = await getDocs(query(collection(db, `${src.path}/${r.id}/activityLog`), where('action', '==', src.action)));
        const list = snap.docs.map((d) => d.data())
          .map((l) => ({ by: l.actorName || '', at: l.createdAt?.toMillis?.() || 0, text: maskPasswords(String(l.metadata?.[src.field] || '').trim()) }))
          .filter((l) => l.text)
          .sort((a, b) => a.at - b.at);
        if (list.length) out.set(r.id, list);
      } catch { /* a record that can't be read is left without comments */ }
    }));
  }
  return out;
}
