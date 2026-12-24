import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import useAuthStore from './stores/useAuthStore';
import Login from './components/auth/Login';
import AppLayout from './components/layout/AppLayout';
import ProtectedRoute from './components/auth/ProtectedRoute';
import Dashboard from './pages/Dashboard';
import ComplaintsList from './pages/ComplaintsList';
import LostFound from './pages/LostFound';
import TechSupport from './pages/TechSupport';
import FlowMap from './pages/FlowMap';
import Search from './pages/Search';
import Reports from './pages/Reports';
import StudentRecords from './pages/StudentRecords';
import ParentPortal from './pages/ParentPortal';
import PublicReportForm from './pages/PublicReportForm';
import BranchVisit from './pages/BranchVisit';
import ContactBranch from './pages/ContactBranch';
import BranchQrCodes from './pages/BranchQrCodes';
import BranchVisits from './pages/BranchVisits';
import Users from './pages/Users';
import Trips from './pages/Trips';
import TripConsent from './pages/TripConsent';
import Meetings from './pages/Meetings';
import MeetingParent from './pages/MeetingParent';
import MeetingTeacher from './pages/MeetingTeacher';
import MeetingDesk, { MeetingCheckin } from './pages/MeetingDesk';
import MeetingManager from './pages/MeetingManager';
import MeetingPortal from './pages/MeetingPortal';
import Surveys from './pages/Surveys';
import SurveyPublic from './pages/SurveyPublic';
import SupportPrograms from './pages/SupportPrograms';
import SupportParent from './pages/SupportParent';
import SupportAttend from './pages/SupportAttend';
import SupportNominate from './pages/SupportNominate';
import SupportClass from './pages/SupportClass';
import Maintenance from './pages/Maintenance';
import MaintenanceReport from './pages/MaintenanceReport';
import MaintenanceTech from './pages/MaintenanceTech';
import Procurement from './pages/Procurement';
import PurchaseOrderPublic from './pages/PurchaseOrderPublic';
import Settings from './pages/Settings';
import DeletedComplaints from './pages/DeletedComplaints';
import { ROLES } from './config/roles';
import { isOwner, canSeePlatform, canSeePlatformPage, canSeeActivity, canSeeLeaves, canSeeCallTasks, canSeeAttendance } from './config/adminPermissions';
import VirtualAttendance from './pages/VirtualAttendance';
import CallTasks from './pages/CallTasks';
import UserActivity from './pages/UserActivity';
import Calls from './pages/Calls';
import WaReports from './pages/WaReports';
import PlatformHome from './pages/platform/PlatformHome';
import EnrollmentDashboard from './pages/platform/EnrollmentDashboard';
import Leaves from './pages/platform/Leaves';
import Leads from './pages/platform/Leads';
import CurrentStudents from './pages/platform/CurrentStudents';
import PlatformSettings from './pages/platform/PlatformSettings';
import LeaveRequest from './pages/LeaveRequest';
import SpecialEducationForm from './pages/SpecialEducationForm';
import SpecialEducation from './pages/platform/SpecialEducation';
import AccountingDesk from './pages/platform/AccountingDesk';
import JoinInquiry from './pages/JoinInquiry';
import SchoolVisitRequest from './pages/SchoolVisitRequest';
import WithdrawalRequest from './pages/WithdrawalRequest';
import VisitFeedback from './pages/VisitFeedback';
import VisitChange from './pages/VisitChange';
import BranchReport from './pages/BranchReport';
import CallsReport from './pages/CallsReport';
import BranchVisitsDaily from './pages/BranchVisitsDaily';
import QualityReport from './pages/QualityReport';
import EnrollReportPage from './pages/EnrollReportPage';
import Withdrawals from './pages/platform/Withdrawals';
import { canSeeWithdrawals } from './config/withdrawals';
import ExamAbsence from './pages/ExamAbsence';
import { canSeeExamAbsence } from './config/examAbsence';
import { canSeeClinic } from './config/clinic';
import Clinic from './pages/Clinic';
import ClinicParent from './pages/ClinicParent';

// منصة المكتشف pages: the owner and the users the owner shared them with;
// its settings, the owner only (firestore.rules enforce both).
function OwnerOnly({ children }) {
  const { userData } = useAuthStore();
  if (!userData) return null;
  return isOwner(userData) ? children : <Navigate to="/dashboard" replace />;
}
function ActivityOnly({ children }) {
  const { userData } = useAuthStore();
  if (!userData) return null;
  return canSeeActivity(userData) ? children : <Navigate to="/dashboard" replace />;
}
function CallTasksOnly({ children }) {
  const { userData } = useAuthStore();
  if (!userData) return null;
  return canSeeCallTasks(userData) ? children : <Navigate to="/dashboard" replace />;
}
function AttendanceOnly({ children }) {
  const { userData } = useAuthStore();
  if (!userData) return null;
  return canSeeAttendance(userData) ? children : <Navigate to="/dashboard" replace />;
}
function LeavesOnly({ children }) {
  const { userData } = useAuthStore();
  if (!userData) return null;
  return canSeeLeaves(userData) ? children : <Navigate to="/dashboard" replace />;
}
function ExamAbsenceOnly({ children }) {
  const { userData } = useAuthStore();
  return canSeeExamAbsence(userData) ? children : <Navigate to="/dashboard" replace />;
}
function WithdrawalsOnly({ children }) {
  const { userData } = useAuthStore();
  if (!userData) return null;
  return canSeeWithdrawals(userData) ? children : <Navigate to="/dashboard" replace />;
}
function ClinicOnly({ children }) {
  const { userData } = useAuthStore();
  if (!userData) return null;
  return canSeeClinic(userData) ? children : <Navigate to="/dashboard" replace />;
}
function PlatformPageOnly({ page, children }) {
  const { userData } = useAuthStore();
  if (!userData) return null;
  return canSeePlatformPage(userData, page) ? children : <Navigate to="/dashboard" replace />;
}
function PlatformOnly({ children }) {
  const { userData } = useAuthStore();
  if (!userData) return null;
  return canSeePlatform(userData) ? children : <Navigate to="/dashboard" replace />;
}

function App() {
  const { initialize } = useAuthStore();

  useEffect(() => {
    const unsubscribe = initialize();
    return () => unsubscribe && unsubscribe();
  }, [initialize]);

  return (
    <BrowserRouter>
      <Routes>
        {/* Public Routes */}
        <Route path="/track" element={<ParentPortal />} />
        <Route path="/report" element={<PublicReportForm />} />
        <Route path="/visit" element={<BranchVisit />} />
        <Route path="/contact/:id" element={<ContactBranch />} />
        <Route path="/trip/:code" element={<TripConsent />} />
        <Route path="/meeting/:token" element={<MeetingParent />} />
        <Route path="/meeting-teacher/:token" element={<MeetingTeacher />} />
        <Route path="/meeting-desk/:token" element={<MeetingDesk />} />
        <Route path="/meeting-manager/:token" element={<MeetingManager />} />
        <Route path="/meeting-in/:token" element={<MeetingCheckin />} />
        <Route path="/parent-meetings" element={<MeetingPortal />} />
        <Route path="/survey/:code" element={<SurveyPublic />} />
        <Route path="/support/:token" element={<SupportParent />} />
        <Route path="/support-attend/:token" element={<SupportAttend />} />
        <Route path="/support-nominate/:token" element={<SupportNominate />} />
        <Route path="/support-class/:token" element={<SupportClass />} />
        <Route path="/fix/:token" element={<MaintenanceReport />} />
        <Route path="/tech/:token" element={<MaintenanceTech />} />
        <Route path="/po/:token" element={<PurchaseOrderPublic />} />
        <Route path="/leave" element={<LeaveRequest />} />
        <Route path="/withdraw" element={<WithdrawalRequest />} />
        <Route path="/visit-feedback/:token" element={<VisitFeedback />} />
        <Route path="/visit-change/:id" element={<VisitChange />} />
        <Route path="/health" element={<ClinicParent />} />
        <Route path="/branch-report/:token" element={<BranchReport />} />
        <Route path="/calls-report/:token" element={<CallsReport />} />
        <Route path="/visits-report/:token" element={<BranchVisitsDaily />} />
        <Route path="/quality-report/:token" element={<QualityReport />} />
        <Route path="/enrollment-report/:token" element={<EnrollReportPage />} />
        <Route path="/sped/:formId" element={<SpecialEducationForm />} />
        <Route path="/join" element={<JoinInquiry />} />
        <Route path="/school-visit" element={<SchoolVisitRequest />} />
        <Route path="/login" element={<Login />} />
        
        {/* Protected Routes */}
        <Route path="/" element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="complaints" element={<ComplaintsList />} />
          <Route path="finance" element={<ComplaintsList finance key="finance" />} />
          <Route path="lost-found" element={<LostFound />} />
          <Route path="tech-support" element={<TechSupport />} />
          <Route path="flow-map" element={<FlowMap />} />
          <Route path="search" element={<Search />} />
          <Route path="reports" element={<Reports />} />
          <Route path="students" element={<StudentRecords />} />
          <Route path="users" element={
            <ProtectedRoute allowedRoles={[ROLES.ADMIN]} requirePerm="users">
              <Users />
            </ProtectedRoute>
          } />
          <Route path="visits" element={<BranchVisits />} />
          <Route path="trips" element={<Trips />} />
          <Route path="meetings" element={<Meetings />} />
          <Route path="surveys" element={<Surveys />} />
          <Route path="support-programs" element={<SupportPrograms />} />
          <Route path="maintenance" element={<Maintenance />} />
          <Route path="procurement" element={<Procurement />} />
          <Route path="calls" element={<Calls />} />
          <Route path="wa-reports" element={<WaReports />} />
          <Route path="activity" element={<ActivityOnly><UserActivity /></ActivityOnly>} />
          <Route path="call-tasks" element={<CallTasksOnly><CallTasks /></CallTasksOnly>} />
          <Route path="attendance" element={<AttendanceOnly><VirtualAttendance /></AttendanceOnly>} />
          <Route path="clinic" element={<ClinicOnly><Clinic /></ClinicOnly>} />
          <Route path="platform" element={<Navigate to="/platform/home" replace />} />
          <Route path="platform/home" element={<PlatformOnly><PlatformHome /></PlatformOnly>} />
          <Route path="platform/enrollment" element={<PlatformOnly><EnrollmentDashboard /></PlatformOnly>} />
          <Route path="platform/leaves" element={<LeavesOnly><Leaves /></LeavesOnly>} />
          <Route path="platform/leads" element={<PlatformPageOnly page="leads"><Leads /></PlatformPageOnly>} />
          <Route path="platform/students" element={<PlatformPageOnly page="students"><CurrentStudents /></PlatformPageOnly>} />
          <Route path="platform/sped" element={<PlatformPageOnly page="sped"><SpecialEducation /></PlatformPageOnly>} />
          <Route path="platform/accounting" element={<PlatformPageOnly page="accounting"><AccountingDesk /></PlatformPageOnly>} />
          <Route path="exam-absence" element={<ExamAbsenceOnly><ExamAbsence /></ExamAbsenceOnly>} />
          <Route path="platform/withdrawals" element={<WithdrawalsOnly><Withdrawals /></WithdrawalsOnly>} />
          <Route path="platform/settings" element={<OwnerOnly><PlatformSettings /></OwnerOnly>} />
          <Route path="branch-qr" element={
            <ProtectedRoute allowedRoles={[ROLES.ADMIN]} allowPrincipal>
              <BranchQrCodes />
            </ProtectedRoute>
          } />
          <Route path="settings" element={
            <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
              <Settings />
            </ProtectedRoute>
          } />
          <Route path="deleted-complaints" element={
            <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
              <DeletedComplaints />
            </ProtectedRoute>
          } />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
