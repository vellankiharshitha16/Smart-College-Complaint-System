import { Navigate, Route, Routes } from "react-router-dom";
import { AuthLayout } from "../layouts/AuthLayout";
import { AppShell } from "../layouts/AppShell";
import { LoginPage } from "../pages/auth/LoginPage";
import { RegisterStaffPage } from "../pages/auth/RegisterStaffPage";
import { RegisterStudentPage } from "../pages/auth/RegisterStudentPage";
import { UnauthorizedPage } from "../pages/auth/UnauthorizedPage";
import { StudentOverviewPage } from "../pages/student/StudentOverviewPage";
import { SubmitComplaintPage } from "../pages/student/SubmitComplaintPage";
import { StudentComplaintsPage } from "../pages/student/StudentComplaintsPage";
import { ComplaintDetailPage } from "../pages/student/ComplaintDetailPage";
import { StaffQueuePage } from "../pages/staff/StaffQueuePage";
import { StaffComplaintDetailPage } from "../pages/staff/StaffComplaintDetailPage";
import { AdminOverviewPage } from "../pages/admin/AdminOverviewPage";
import { AdminComplaintsPage } from "../pages/admin/AdminComplaintsPage";
import { AdminComplaintDetailPage } from "../pages/admin/AdminComplaintDetailPage";
import { AdminStaffRequestsPage } from "../pages/admin/AdminStaffRequestsPage";
import { AdminDepartmentsPage } from "../pages/admin/AdminDepartmentsPage";
import { AdminUsersPage } from "../pages/admin/AdminUsersPage";
import { AdminRulesPage } from "../pages/admin/AdminRulesPage";
import { AdminReportsPage } from "../pages/admin/AdminReportsPage";
import { AdminAuditLogsPage } from "../pages/admin/AdminAuditLogsPage";
import { AdminNlpMetricsPage } from "../pages/admin/AdminNlpMetricsPage";
import { ProtectedRoute } from "./ProtectedRoute";
import { PublicOnlyRoute } from "./PublicOnlyRoute";
import { RoleGuard } from "./RoleGuard";
import { getHomeRouteForRole } from "../context/AuthContext";
import { useAuth } from "../hooks/useAuth";
import { USER_ROLES } from "../utils/constants";

function RootRedirect() {
  const { isAuthenticated, initializing, user } = useAuth();
  if (initializing) return null;
  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  return <Navigate to={getHomeRouteForRole(user.role)} replace />;
}

export function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/unauthorized" element={<UnauthorizedPage />} />

      <Route element={<PublicOnlyRoute />}>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterStudentPage />} />
          <Route path="/register/staff" element={<RegisterStaffPage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route element={<RoleGuard allowedRoles={[USER_ROLES.STUDENT]} />}>
            <Route path="/student" element={<StudentOverviewPage />} />
            <Route path="/student/submit" element={<SubmitComplaintPage />} />
            <Route path="/student/complaints" element={<StudentComplaintsPage />} />
            <Route path="/student/complaints/:complaintId" element={<ComplaintDetailPage />} />
          </Route>

          <Route element={<RoleGuard allowedRoles={[USER_ROLES.STAFF]} />}>
            <Route path="/staff" element={<StaffQueuePage />} />
            <Route path="/staff/complaints/:complaintId" element={<StaffComplaintDetailPage />} />
          </Route>

          <Route element={<RoleGuard allowedRoles={[USER_ROLES.ADMIN]} />}>
            <Route path="/admin" element={<AdminOverviewPage />} />
            <Route path="/admin/complaints" element={<AdminComplaintsPage />} />
            <Route path="/admin/complaints/:complaintId" element={<AdminComplaintDetailPage />} />
            <Route path="/admin/staff-requests" element={<AdminStaffRequestsPage />} />
            <Route path="/admin/departments" element={<AdminDepartmentsPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="/admin/rules" element={<AdminRulesPage />} />
            <Route path="/admin/reports" element={<AdminReportsPage />} />
            <Route path="/admin/audit-logs" element={<AdminAuditLogsPage />} />
            <Route path="/admin/nlp-evaluation" element={<AdminNlpMetricsPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<RootRedirect />} />
    </Routes>
  );
}
