import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { ChefHat, LogOut, User } from "lucide-react";

export default function StudentShell({ children }: { children: React.ReactNode }) {
  const { auth, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  const studentName = auth.role === "student" ? auth.studentName : "";
  const schoolName = auth.role === "student" ? auth.school : "";

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-4 md:px-6 h-14 flex items-center justify-between shrink-0 sticky top-0 z-30">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-brand flex items-center justify-center">
            <ChefHat size={14} className="text-white" />
          </div>
          <div>
            <span className="text-sm font-bold text-slate-900">Catering</span>
            <span className="hidden sm:inline text-xs text-slate-400 ml-2">Student Portal</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {studentName && (
            <div className="hidden sm:flex items-center gap-2 text-sm text-slate-600">
              <div className="w-7 h-7 rounded-full bg-brand-light flex items-center justify-center">
                <User size={13} className="text-brand" />
              </div>
              <div className="text-right">
                <p className="text-xs font-semibold text-slate-900 leading-tight">{studentName}</p>
                <p className="text-[10px] text-slate-400 leading-tight">{schoolName}</p>
              </div>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-all"
          >
            <LogOut size={14} />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      <main className="flex-1">
        {children}
      </main>
    </div>
  );
}
