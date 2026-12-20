import { Clock, PhoneCall, Users, UserPlus, GraduationCap, CalendarCheck, FileMinus2, FileText, BellRing } from 'lucide-react';
import { callRoleOf, canSeePlatformPage } from './adminPermissions';
import { canSeeWithdrawals } from './withdrawals';
import { canSeeModule } from '../utils/scope';

// «مؤشرات الشريط العلوي»: the tiles a user may pin beside the notification
// bell. `can` is the same rule that guards the page each tile comes from, so
// nobody is offered a figure they could not open. `to` is where the tile leads.
export const HEADER_INDICATORS = [
  { key: 'clock', grad: 'from-indigo-500 to-violet-600', icon: Clock, can: () => true, to: null },
  { key: 'myCalls', grad: 'from-emerald-500 to-teal-600', icon: PhoneCall, can: (u) => u?.callRoles?.agent === true && u?.active !== false, to: '/call-tasks' },
  { key: 'teamCalls', grad: 'from-sky-500 to-blue-600', icon: Users, can: (u) => callRoleOf(u, 'agent'), to: '/call-tasks' },
  { key: 'newLeads', grad: 'from-violet-500 to-purple-600', icon: UserPlus, can: (u) => canSeePlatformPage(u, 'leads'), to: '/platform/leads' },
  { key: 'followUps', grad: 'from-amber-400 to-orange-500', icon: BellRing, can: (u) => canSeePlatformPage(u, 'leads'), to: '/platform/leads' },
  { key: 'enrolled', grad: 'from-teal-500 to-cyan-600', icon: GraduationCap, can: (u) => canSeePlatformPage(u, 'leads'), to: '/platform/leads' },
  { key: 'leadVisits', grad: 'from-fuchsia-500 to-pink-600', icon: CalendarCheck, can: (u) => canSeePlatformPage(u, 'leads'), to: '/platform/leads' },
  { key: 'withdrawals', grad: 'from-orange-500 to-red-500', icon: FileMinus2, can: (u) => canSeeWithdrawals(u), to: '/platform/withdrawals' },
  { key: 'complaints', grad: 'from-blue-500 to-indigo-600', icon: FileText, can: (u) => canSeeModule(u, 'complaints'), to: '/complaints' },
];

// Colour of a tile that needs attention (late follow-ups, overdue notes).
export const ALERT_GRAD = 'from-red-500 to-rose-600';
export const HEADER_IND_KEYS = HEADER_INDICATORS.map((d) => d.key);
export const allowedIndicators = (u) => (u ? HEADER_INDICATORS.filter((d) => d.can(u)).map((d) => d.key) : []);
// What a user sees until they choose: call agents their own daily progress.
export const defaultIndicators = (u) => (u?.callRoles?.agent === true ? ['myCalls'] : []);
