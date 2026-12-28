import { useState, useEffect } from "react";
import { useNavigate, useLocation, Outlet, NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useApp } from "../context/AppContext";
import { dataService } from "../services/dataService";
import {
  LayoutDashboard,
  School,
  Utensils,
  ChefHat,
  Mail,
  LogOut,
  Menu,
  X,
  Bell,
  Settings,
  Database,
  AlertTriangle,
  Bot,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { MealRequest } from "../types";
import { SettingsPanel } from "../components/layout/AppShell";
import { useAI } from "../hooks/useAI";

type NavItem = {
  to: string;
  label: string;
  icon: React.ElementType;
  badge?: number;
  exact?: boolean;
};

type NavGroup = {
  label: string | null;
  items: NavItem[];
};

const ROUTE_LABELS: Record<string, string> = {
  "/dashboard":       "Dashboard",
  "/schools":         "Schools",
  "/caterers":        "Caterers",
  "/meals":           "Orders",
  "/data":            "Data",
  "/edge-cases":      "Edge Cases",
  "/email-templates": "Email Templates",
  "/ai-log":          "AI Log",
};

export default function AdminPortal() {
  const { auth, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { loading } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() =>
    localStorage.getItem("sidebar-collapsed") === "true"
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { hasKey } = useAI();

  function toggleCollapsed() {
    setCollapsed(v => {
      const next = !v;
      localStorage.setItem("sidebar-collapsed", String(next));
      return next;
    });
  }

  useEffect(() => {
    if (auth.role === "none") navigate("/", { replace: true });
    else if (auth.role === "student") navigate("/student-portal", { replace: true });
    else if (auth.role === "staff") navigate("/staff", { replace: true });
    else if (auth.role === "admin" && window.location.pathname === "/") navigate("/dashboard", { replace: true });
  }, [auth, navigate]);

  useEffect(() => {
    dataService.getMealRequests()
      .then(reqs => setPendingCount(reqs.filter((r: MealRequest) => r.status === "pending").length))
      .catch(() => {});
  }, []);

  const navGroups: NavGroup[] = [
    {
      label: null,
      items: [
        { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
      ],
    },
    {
      label: "Operations",
      items: [
        { to: "/schools",  label: "Schools",  icon: School   },
        { to: "/caterers", label: "Caterers", icon: ChefHat  },
        { to: "/meals",    label: "Orders",   icon: Utensils, badge: pendingCount || undefined },
      ],
    },
    {
      label: "Analytics",
      items: [
        { to: "/data",       label: "Data",       icon: Database      },
        { to: "/edge-cases", label: "Edge Cases", icon: AlertTriangle },
        { to: "/ai-log",     label: "AI Log",     icon: Bot           },
      ],
    },
    {
      label: "Config",
      items: [
        { to: "/email-templates", label: "Templates", icon: Mail },
      ],
    },
  ];

  const pageTitle = Object.entries(ROUTE_LABELS).find(([path]) =>
    location.pathname === path || location.pathname.startsWith(path + "/")
  )?.[1] ?? "Admin";

  if (auth.role !== "admin") return null;

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50">
        <div className="animate-spin h-8 w-8 border-2 border-brand border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/30 z-40 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed md:relative z-50 h-full bg-white border-r border-slate-200 flex flex-col shrink-0 transition-all duration-200 ${
          collapsed ? "w-14" : "w-56"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full"} md:translate-x-0`}
      >
        {/* Logo */}
        <div className={`h-14 flex items-center border-b border-slate-100 shrink-0 ${collapsed ? "justify-center" : "gap-3 px-4"}`}>
          <img
            src="/favicon.svg"
            alt="Catering"
            className="w-7 h-7 rounded-lg object-cover shrink-0"
            onError={e => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
          />
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <h1 className="text-sm font-bold text-slate-900 leading-tight">Catering</h1>
              <p className="text-[9px] text-slate-400 uppercase tracking-widest font-medium">Admin Portal</p>
            </div>
          )}
          <button
            onClick={() => setMobileOpen(false)}
            className="ml-auto md:hidden p-1 text-slate-400 hover:text-slate-600"
          >
            <X size={18} />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto p-2 space-y-3">
          {navGroups.map((group, gi) => (
            <div key={gi}>
              {!collapsed && group.label && (
                <p className="px-3 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  {group.label}
                </p>
              )}
              <div className="space-y-0.5">
                {group.items.map(({ to, label, icon: Icon, badge, exact }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={exact}
                    onClick={() => setMobileOpen(false)}
                    title={collapsed ? label : undefined}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-lg text-sm font-medium transition-all ${
                        collapsed ? "justify-center px-0 py-2.5" : "px-3 py-2"
                      } ${
                        isActive
                          ? "bg-brand text-white shadow-sm"
                          : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon size={16} />
                        {!collapsed && label}
                        {!collapsed && badge ? (
                          <span
                            className={`ml-auto w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center ${
                              isActive ? "bg-white/25 text-white" : "bg-brand text-white"
                            }`}
                          >
                            {badge}
                          </span>
                        ) : null}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Collapse toggle — desktop only */}
        <button
          onClick={toggleCollapsed}
          className={`hidden md:flex items-center border-t border-slate-100 text-slate-400 hover:bg-slate-50 hover:text-slate-600 transition-colors shrink-0 ${
            collapsed ? "justify-center py-2.5" : "gap-2 px-4 py-2 text-xs font-medium"
          }`}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight size={14} /> : <><ChevronLeft size={13} /> Collapse</>}
        </button>

        {/* User footer */}
        {collapsed ? (
          <div className="p-2 border-t border-slate-100 shrink-0 flex flex-col items-center gap-2">
            <button
              onClick={() => setSettingsOpen(true)}
              title="AI Settings"
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                hasKey ? "bg-emerald-50 text-emerald-600 hover:bg-emerald-100" : "bg-slate-100 text-slate-400 hover:bg-slate-200"
              }`}
            >
              <Settings size={13} />
            </button>
            <div className="w-8 h-8 rounded-full bg-slate-700 text-white flex items-center justify-center text-xs font-bold shrink-0">
              AD
            </div>
            <button
              onClick={() => { logout(); navigate("/"); }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors"
              title="Sign out"
            >
              <LogOut size={14} />
            </button>
          </div>
        ) : (
          <div className="p-3 border-t border-slate-100 shrink-0 space-y-2">
            <button
              onClick={() => setSettingsOpen(true)}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                hasKey
                  ? "text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100"
                  : "text-slate-500 bg-slate-50 border border-slate-200 hover:bg-slate-100"
              }`}
            >
              <Settings size={13} />
              <span className="flex-1 text-left">AI Settings</span>
              <span className={`text-[10px] font-bold ${hasKey ? "text-emerald-600" : "text-slate-400"}`}>
                {hasKey ? "Connected" : "Add key"}
              </span>
            </button>
            <div className="flex items-center gap-2.5 px-1">
              <div className="w-8 h-8 rounded-full bg-slate-700 text-white flex items-center justify-center text-xs font-bold shrink-0">
                AD
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-800 truncate leading-tight">Administrator</p>
                <p className="text-[10px] text-slate-400">Catering Operations</p>
              </div>
              <button
                onClick={() => { logout(); navigate("/"); }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors shrink-0"
                title="Sign out"
              >
                <LogOut size={14} />
              </button>
            </div>
          </div>
        )}
      </aside>

      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top bar */}
        <header className="h-14 bg-white/95 backdrop-blur-sm border-b border-slate-200 flex items-center gap-3 px-4 md:px-6 shrink-0">
          <button
            onClick={() => setMobileOpen(true)}
            className="md:hidden p-1.5 text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100"
          >
            <Menu size={20} />
          </button>
          <span className="text-sm font-semibold text-slate-700">{pageTitle}</span>
          <div className="flex-1" />
          {pendingCount > 0 && (
            <button
              onClick={() => navigate("/meals")}
              className="relative p-2 rounded-lg hover:bg-slate-100 text-slate-400 transition-colors"
              title={`${pendingCount} pending requests`}
            >
              <Bell size={18} />
              <span className="absolute -top-0.5 -right-0.5 w-5 h-5 bg-brand text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                {pendingCount > 9 ? "9+" : pendingCount}
              </span>
            </button>
          )}
          <div className="w-8 h-8 rounded-full bg-slate-700 text-white flex items-center justify-center text-xs font-bold shrink-0">
            AD
          </div>
        </header>

        <main className="flex-1 overflow-y-auto bg-slate-50">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
