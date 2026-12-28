import { NavLink, useLocation } from "react-router-dom";
import { School, ChefHat, Truck, GitBranch, Database, FileText, Menu, X, Settings, Eye, EyeOff, CheckCircle, AlertCircle, Loader } from "lucide-react";
import GlobalSearch from "../search/GlobalSearch";
import { useState, useCallback } from "react";
import { useAI } from "../../hooks/useAI";

const navItems = [
  { to: "/schools",         icon: School,    label: "Schools" },
  { to: "/meals",           icon: Truck,     label: "Orders" },
  { to: "/caterers",        icon: ChefHat,   label: "Caterers" },
  { to: "/process-diagram", icon: GitBranch, label: "Process" },
  { to: "/database-schema", icon: Database,  label: "Schema" },
  { to: "/memo",            icon: FileText,  label: "Memo" },
];

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const { settings, hasKey, save, testKey } = useAI();
  const [draft, setDraft] = useState(settings.apiKey);
  const [show, setShow] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ valid: boolean; error?: string } | null>(null);

  const handleTest = useCallback(async () => {
    if (!draft.trim()) return;
    setTesting(true);
    setTestResult(null);
    const result = await testKey(draft);
    setTestResult(result);
    setTesting(false);
    if (result.valid) save({ apiKey: draft });
  }, [draft, testKey, save]);

  const handleSave = useCallback(() => {
    save({ apiKey: draft });
    onClose();
  }, [draft, save, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Overlay */}
      <div className="flex-1 bg-black/30" onClick={onClose} />
      {/* Panel */}
      <div className="w-80 bg-white h-full shadow-2xl flex flex-col animate-slide-in">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <Settings size={15} className="text-brand" />
            <h2 className="text-sm font-bold text-slate-900">AI Settings</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* API Key */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">Anthropic API Key</label>
              <div className={`flex items-center gap-1 text-[11px] font-semibold ${hasKey ? "text-emerald-600" : "text-slate-400"}`}>
                {hasKey ? <CheckCircle size={11} /> : <AlertCircle size={11} />}
                {hasKey ? "Connected" : "Not set"}
              </div>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Powers order reviews, caterer suggestions, and the AI data entry assistant. Your key stays on this device.
            </p>
            <div className="relative">
              <input
                type={show ? "text" : "password"}
                value={draft}
                onChange={e => { setDraft(e.target.value); setTestResult(null); }}
                placeholder="sk-ant-api03-..."
                className="w-full px-3 py-2.5 pr-10 border border-slate-200 rounded-xl text-sm font-mono focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none"
              />
              <button
                onClick={() => setShow(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {show ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            {testResult && (
              <div className={`flex items-start gap-2 px-3 py-2 rounded-lg text-xs ${testResult.valid ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
                {testResult.valid ? <CheckCircle size={12} className="shrink-0 mt-0.5" /> : <AlertCircle size={12} className="shrink-0 mt-0.5" />}
                {testResult.valid ? "Key is valid — AI features unlocked." : (testResult.error || "Invalid key")}
              </div>
            )}
            <button
              onClick={handleTest}
              disabled={testing || !draft.trim()}
              className="w-full py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
            >
              {testing && <Loader size={11} className="animate-spin" />}
              Test Connection
            </button>
          </div>

          {/* Model */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">Model</label>
            <select
              value={settings.model}
              onChange={e => save({ model: e.target.value as any })}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:outline-none bg-white"
            >
              <option value="claude-haiku-4-5-20251001">Claude Haiku — Fast, cost-efficient</option>
              <option value="claude-sonnet-4-6">Claude Sonnet — More capable</option>
            </select>
          </div>

          {/* Automation toggles */}
          <div className="space-y-3">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">Automation</label>
            {[
              { key: "reviewOrders" as const, label: "Review orders before sending", desc: "Claude checks each order for issues before you confirm" },
              { key: "suggestCaterers" as const, label: "Suggest caterers", desc: "Get an AI recommendation when assigning caterers to sessions" },
            ].map(({ key, label, desc }) => (
              <button
                key={key}
                onClick={() => save({ [key]: !settings[key] })}
                className={`w-full flex items-start gap-3 p-3 rounded-xl border text-left transition-all ${settings[key] ? "bg-brand/5 border-brand/20" : "bg-white border-slate-200 hover:bg-slate-50"}`}
              >
                <div className={`w-4 h-4 rounded mt-0.5 shrink-0 flex items-center justify-center border-2 transition-colors ${settings[key] ? "bg-brand border-brand" : "border-slate-300"}`}>
                  {settings[key] && <CheckCircle size={10} className="text-white" />}
                </div>
                <div className="min-w-0">
                  <p className={`text-xs font-semibold ${settings[key] ? "text-brand" : "text-slate-700"}`}>{label}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{desc}</p>
                </div>
              </button>
            ))}
          </div>

          {/* Without key notice */}
          {!hasKey && (
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Without an API key, all features work manually. Add a key above to enable AI-powered automation.
              </p>
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-100">
          <button
            onClick={handleSave}
            className="w-full py-2.5 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand/90 transition-colors"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const location = useLocation();
  const { hasKey } = useAI();
  const isSchoolDetail = location.pathname.startsWith("/schools/") && location.pathname !== "/schools";
  const close = () => setMobileNavOpen(false);

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {mobileNavOpen && (
        <div className="fixed inset-0 bg-black/30 z-40 md:hidden" onClick={close} />
      )}

      {/* Sidebar */}
      <aside className={`fixed md:relative z-50 w-48 h-full bg-white border-r border-slate-100 flex flex-col shrink-0 transition-transform duration-200 ${mobileNavOpen ? "translate-x-0" : "-translate-x-full"} md:translate-x-0`}>
        <div className="h-14 flex items-center gap-2.5 px-4 border-b border-slate-100">
          <div className="w-6 h-6 rounded-md bg-brand flex items-center justify-center shrink-0">
            <span className="text-xs font-black text-white">P</span>
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 leading-none">Catering</p>
            <p className="text-[9px] text-slate-400 uppercase tracking-widest font-medium mt-0.5">Operations</p>
          </div>
          <button onClick={close} className="ml-auto md:hidden p-1 text-slate-400 hover:text-slate-600">
            <X size={16} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
          {navItems.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              onClick={close}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isActive ? "bg-brand text-white" : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                }`
              }
            >
              <Icon size={15} />
              {label}
            </NavLink>
          ))}
        </nav>

        {isSchoolDetail && (
          <div className="px-2 py-2 border-t border-slate-100">
            <NavLink to="/schools" className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-brand hover:bg-brand-muted transition-colors">
              ← All Schools
            </NavLink>
          </div>
        )}

        <div className="px-2 py-2 border-t border-slate-100">
          <button
            onClick={() => setSettingsOpen(true)}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
          >
            <Settings size={14} />
            <span>AI Settings</span>
            {hasKey && (
              <span className="ml-auto w-2 h-2 rounded-full bg-emerald-400 shrink-0" title="AI connected" />
            )}
          </button>
        </div>

        <div className="px-4 py-3 border-t border-slate-100 text-[10px] text-slate-300">
          {new Date().toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-14 bg-white border-b border-slate-100 flex items-center gap-3 px-4 md:px-5 shrink-0">
          <button
            onClick={() => setMobileNavOpen(true)}
            className="md:hidden p-1.5 text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100"
          >
            <Menu size={19} />
          </button>
          <div className="flex-1 max-w-md">
            <GlobalSearch />
          </div>
          {!hasKey && (
            <button
              onClick={() => setSettingsOpen(true)}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 border border-slate-200 hover:bg-slate-50 transition-colors"
            >
              <Settings size={12} /> Add AI Key
            </button>
          )}
          <div className="w-8 h-8 rounded-full bg-brand text-white flex items-center justify-center text-xs font-bold shrink-0">
            OP
          </div>
        </header>

        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>

      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
