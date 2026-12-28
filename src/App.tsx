import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AppProvider } from "./context/AppContext";
import { AuthProvider, useAuth } from "./context/AuthContext";

import Landing from "./pages/Landing";
import UnifiedLogin from "./pages/UnifiedLogin";
import Dashboard from "./pages/Dashboard";
import Schools from "./pages/Schools";
import SchoolOperations from "./pages/SchoolOperations";
import SessionDetail from "./pages/SessionDetail";
import CatererDetail from "./pages/CatererDetail";
import RequestDetail from "./pages/RequestDetail";
import CatererHub from "./pages/CatererHub";
import MealsHub from "./pages/MealsHub";
import EmailTemplateBuilder from "./pages/EmailTemplateBuilder";
import ProcessDiagram from "./components/ProcessDiagram";
import DatabaseSchema from "./components/DatabaseSchema";
import Memo from "./components/Memo";
import DataPage from "./pages/DataPage";
import EdgeCasesPage from "./pages/EdgeCasesPage";
import AILogPage from "./pages/AILogPage";
import StudentPortal from "./components/StudentPortal";
import StaffPortal from "./pages/StaffPortal";
import AdminPortal from "./pages/AdminPortal";

function AdminLayout() {
  const { auth } = useAuth();
  if (auth.role !== "admin") return <Navigate to="/" replace />;
  return <AdminPortal />;
}

function StudentPage({ children }: { children: React.ReactNode }) {
  const { auth } = useAuth();
  if (auth.role !== "student") return <Navigate to="/" replace />;
  return <>{children}</>;
}

function StaffPage({ children }: { children: React.ReactNode }) {
  const { auth } = useAuth();
  if (auth.role !== "staff") return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<UnifiedLogin />} />
      <Route path="/login/student" element={<Navigate to="/login" replace />} />
      <Route path="/login/admin" element={<Navigate to="/login" replace />} />
      <Route path="/login/staff" element={<Navigate to="/login" replace />} />

      {/* Student portal */}
      <Route path="/student-portal" element={<StudentPage><StudentPortal /></StudentPage>} />

      {/* Staff portal */}
      <Route path="/staff" element={<StaffPage><StaffPortal /></StaffPage>} />

      <Route element={<AdminLayout />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/schools" element={<Schools />} />
        <Route path="/schools/:id" element={<SchoolOperations />} />
        <Route path="/schools/:schoolId/sessions/:sessionId" element={<SessionDetail />} />
        <Route path="/students" element={<Navigate to="/schools" replace />} />
        <Route path="/sessions" element={<Navigate to="/schools" replace />} />

        {/* Caterer hub — all caterer workflow in one place */}
        <Route path="/caterers" element={<CatererHub />} />
        <Route path="/caterers/:id" element={<CatererDetail />} />
        {/* Legacy caterer routes → redirect to hub */}
        <Route path="/caterer-review" element={<Navigate to="/caterers" replace />} />
        <Route path="/caterer-pipeline" element={<Navigate to="/caterers" replace />} />
        <Route path="/caterer-applications" element={<Navigate to="/caterers" replace />} />
        <Route path="/caterer-quality" element={<Navigate to="/caterers" replace />} />

        {/* Meals hub — requests + orders in one place */}
        <Route path="/meals" element={<MealsHub />} />
        <Route path="/requests/:id" element={<RequestDetail />} />
        {/* Legacy meal routes → redirect to hub */}
        <Route path="/requests" element={<Navigate to="/meals" replace />} />
        <Route path="/orders" element={<Navigate to="/meals" replace />} />

        {/* Data & edge case pages */}
        <Route path="/data"        element={<DataPage />} />
        <Route path="/edge-cases"  element={<EdgeCasesPage />} />
        <Route path="/ai-log"      element={<AILogPage />} />

        {/* Utility pages (accessible but not in nav) */}
        <Route path="/email-templates" element={<EmailTemplateBuilder />} />
        <Route path="/process-diagram" element={<ProcessDiagram />} />
        <Route path="/database-schema" element={<DatabaseSchema />} />
        <Route path="/memo" element={<Memo />} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppProvider>
          <AppRoutes />
        </AppProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
