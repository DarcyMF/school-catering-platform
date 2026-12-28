import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { dataService } from "../services/dataService";
import { useApp } from "../context/AppContext";
import { useToast } from "../components/ui/Toast";
import { useAI } from "../hooks/useAI";
import StatusBadge from "../components/ui/StatusBadge";
import { formatDate } from "../utils/format";
import type { MealRequest } from "../types";
import { BulkOrderModal } from "../components/BulkOrderModal";
import {
  Users, School, ChefHat, Package, AlertCircle, CheckCircle,
  ArrowRight, Loader, RefreshCw, Mail, Zap,
  TrendingUp, Calendar, UtensilsCrossed, Activity,
  PackageCheck, TriangleAlert, Bot, Send,
} from "lucide-react";

// ─── Ring chart ───────────────────────────────────────────────────────────────
function RingChart({ value, max, size = 72, strokeWidth = 7 }: {
  value: number; max: number; size?: number; strokeWidth?: number;
}) {
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(value / max, 1) : 0;
  const offset = circ * (1 - pct);
  const color =
    pct >= 0.8 ? "#10b981" :
    pct >= 0.4 ? "#f59e0b" :
    pct > 0    ? "#8b5cf6" : "#e2e8f0";

  return (
    <svg width={size} height={size} aria-hidden="true" style={{ transform: "rotate(-90deg)" }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f5f9" strokeWidth={strokeWidth} />
      <circle
        cx={size / 2} cy={size / 2} r={r}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeDasharray={circ}
        strokeDashoffset={offset}
        strokeLinecap="round"
        style={{ transition: "stroke-dashoffset 0.6s ease" }}
      />
    </svg>
  );
}

// ─── Stat card ────────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, icon: Icon, color, onClick }: {
  label: string; value: string | number; sub?: string;
  icon: React.ElementType; color: string; onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`bg-white rounded-2xl border border-slate-200 shadow-sm p-5 ${onClick ? "cursor-pointer hover:border-brand/40 hover:shadow-md transition-all" : ""}`}
    >
      <div className="flex items-start justify-between">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${color}`}>
          <Icon size={20} />
        </div>
        {onClick && <ArrowRight size={16} className="text-slate-300" />}
      </div>
      <div className="mt-4">
        <p className="text-3xl font-bold text-slate-900">{value}</p>
        <p className="text-base font-medium text-slate-600 mt-0.5">{label}</p>
        {sub && <p className="text-sm text-slate-500 mt-1">{sub}</p>}
      </div>
    </div>
  );
}

// ─── Alert banner ─────────────────────────────────────────────────────────────
function AlertBanner({ type, message, action, onAction }: {
  type: "warning" | "error" | "info"; message: string; action?: string; onAction?: () => void;
}) {
  const styles = {
    warning: "bg-amber-50 border-amber-200 text-amber-800",
    error:   "bg-red-50 border-red-200 text-red-800",
    info:    "bg-brand/5 border-brand/20 text-brand",
  }[type];
  const Icon = type === "info" ? Activity : AlertCircle;
  return (
    <div className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-sm ${styles}`}>
      <Icon size={16} className="shrink-0" />
      <span className="flex-1">{message}</span>
      {action && (
        <button onClick={onAction} className="font-semibold underline underline-offset-2 shrink-0">
          {action}
        </button>
      )}
    </div>
  );
}

// ─── Session ring card ────────────────────────────────────────────────────────
function SessionRingCard({ schoolName, day, enrolled, requested, hasCaterer, onClick }: {
  schoolName: string; day: string; enrolled: number; requested: number;
  hasCaterer: boolean; onClick: () => void;
}) {
  const pct = enrolled > 0 ? requested / enrolled : 0;
  const pctLabel = enrolled > 0 ? `${Math.round(pct * 100)}%` : "—";
  const statusColor =
    pct >= 0.8 ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
    pct >= 0.4 ? "bg-amber-50 text-amber-700 border-amber-200"       :
    requested > 0 ? "bg-violet-50 text-violet-700 border-violet-200" :
    "bg-slate-100 text-slate-500 border-slate-200";

  return (
    <button
      onClick={onClick}
      className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 hover:border-brand/40 hover:shadow-md transition-all text-left w-full"
    >
      <div className="flex items-center gap-3">
        <div className="relative shrink-0">
          <RingChart value={requested} max={enrolled} size={72} />
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-base font-bold text-slate-900 leading-none">{requested}</span>
            <span className="text-xs text-slate-400 mt-0.5">/{enrolled}</span>
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-base font-bold text-slate-900 leading-snug truncate">{schoolName}</p>
          <p className="text-sm text-slate-500 mt-0.5">{day}s</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {!hasCaterer && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold border border-amber-200">
                No caterer
              </span>
            )}
            <span className={`text-xs px-2 py-0.5 rounded-full font-semibold border ${statusColor}`}>
              {pctLabel} requested
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}

// ─── Order status labels ──────────────────────────────────────────────────────
const ORDER_STATUS: Record<string, { label: string; color: string }> = {
  draft:            { label: "Draft",            color: "bg-slate-100 text-slate-600" },
  generated:        { label: "Generated",        color: "bg-slate-100 text-slate-600" },
  sent:             { label: "Sent",             color: "bg-sky-100 text-sky-700" },
  confirmed:        { label: "Confirmed",        color: "bg-blue-100 text-blue-700" },
  preparing:        { label: "Preparing",        color: "bg-violet-100 text-violet-700" },
  out_for_delivery: { label: "Out for Delivery", color: "bg-brand/10 text-brand" },
  delivered:        { label: "Delivered",        color: "bg-emerald-100 text-emerald-700" },
  completed:        { label: "Completed",        color: "bg-emerald-100 text-emerald-700" },
  cancelled:        { label: "Cancelled",        color: "bg-red-100 text-red-600" },
};

// ─── Dashboard ────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { hasKey } = useAI();
  const { schools, sessions, students, loading: appLoading } = useApp();
  const [orders, setOrders]     = useState<any[]>([]);
  const [requests, setRequests] = useState<MealRequest[]>([]);
  const [caterers, setCaterers] = useState<any[]>([]);
  const [catererQuality, setCatererQuality] = useState<any[]>([]);
  const [deliveryReportsData, setDeliveryReportsData] = useState<any[]>([]);
  const [aiAnalysis, setAiAnalysis] = useState<{ flags: any[]; summary: string; overallHealth: string; analysedCount: number } | null>(null);
  const [aiAnalysing, setAiAnalysing] = useState(false);
  const [loading, setLoading]   = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [approving, setApproving] = useState<string | "all" | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);

  const API_BASE = "http://localhost:8001";

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const [o, r, c, cq, dr] = await Promise.all([
        dataService.getOrders(),
        dataService.getMealRequests(),
        dataService.getCaterers(),
        fetch(`${API_BASE}/api/caterer-quality`).then(res => res.json()).catch(() => ({ caterers: [] })),
        fetch(`${API_BASE}/api/delivery-reports?limit=20`).then(res => res.json()).catch(() => ({ reports: [] })),
      ]);
      setOrders(o);
      setRequests(r);
      setCaterers(c);
      setCatererQuality(cq.caterers ?? []);
      setDeliveryReportsData(dr.reports ?? []);
    } catch {}
    finally { setLoading(false); setRefreshing(false); }
  }, []);

  async function approveOne(reqId: string) {
    setApproving(reqId);
    try {
      const res = await fetch(`${API_BASE}/api/meal-requests/${reqId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "approved" }),
      });
      if (!res.ok) throw new Error(await res.text());
      await load(true);
    } catch (e: any) {
      toast("error", e?.message ?? "Failed to approve request");
    } finally {
      setApproving(null);
    }
  }

  async function approveAll(weekStr: string) {
    setApproving("all");
    try {
      const res = await fetch(`${API_BASE}/api/meal-requests/approve-all?week_start_date=${weekStr}`, { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      await load(true);
    } catch (e: any) {
      toast("error", e?.message ?? "Failed to approve requests");
    } finally {
      setApproving(null);
    }
  }

  async function runAiAnalysis() {
    setAiAnalysing(true);
    try {
      const res = await fetch(`${API_BASE}/api/quality/ai-analysis`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      setAiAnalysis(data);
    } catch {
      toast("error", "AI analysis failed");
    } finally {
      setAiAnalysing(false);
    }
  }

  useEffect(() => { load(); }, [load]);

  // Week strings
  const now = new Date();
  const dayOfWeek = now.getDay();
  const monday = new Date(now);
  monday.setDate(now.getDate() + (dayOfWeek === 0 ? -6 : 1 - dayOfWeek));
  monday.setHours(0, 0, 0, 0);
  const thisWeekStr = monday.toISOString().split("T")[0];
  const nextMonday = new Date(monday);
  nextMonday.setDate(monday.getDate() + 7);
  const nextWeekStr = nextMonday.toISOString().split("T")[0];

  const thisWeekOrders = useMemo(
    () => orders.filter(o => o.weekStartDate === thisWeekStr && o.status !== "cancelled"),
    [orders, thisWeekStr]
  );
  const nextWeekOrders = useMemo(
    () => orders.filter(o => o.weekStartDate === nextWeekStr && o.status !== "cancelled"),
    [orders, nextWeekStr]
  );
  const pendingRequests = useMemo(
    () => requests.filter(r => r.status === "pending"),
    [requests]
  );
  const activeSessions = useMemo(
    () => sessions.filter(s => s.status === "active"),
    [sessions]
  );
  const sessionsWithoutCaterer = useMemo(
    () => activeSessions.filter(s => !s.catererId),
    [activeSessions]
  );
  const recentOrders = useMemo(
    () => [...orders]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 6),
    [orders]
  );
  const orderStatusBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const o of thisWeekOrders) counts[o.status] = (counts[o.status] || 0) + 1;
    return counts;
  }, [thisWeekOrders]);

  const qualityAlerts = catererQuality.filter(c => c.alert);

  // Sessions that need orders sent for next week
  const unsentNextWeekCount = useMemo(() =>
    activeSessions.filter(s => {
      if (!s.catererId) return false;
      const order = nextWeekOrders.find(o => o.sessionId === s.id);
      return !order || ["draft", "generated", "cancelled"].includes(order.status);
    }).length,
  [activeSessions, nextWeekOrders]);

  // Build session list for bulk modal
  const bulkSessions = useMemo(() =>
    activeSessions
      .filter(s => s.catererId)
      .map(s => {
        const caterer = caterers.find(c => c.id === s.catererId);
        const school  = schools.find(sc => sc.id === s.school);
        const order   = nextWeekOrders.find(o => o.sessionId === s.id);
        return {
          id: s.id,
          school: school?.name ?? "Unknown",
          caterer_id: s.catererId ?? null,
          caterer_name: caterer?.name ?? null,
          caterer_email: caterer?.email ?? null,
          day_of_week: s.dayOfWeek,
          current_order: order ? {
            id: order.id,
            status: order.status,
            total_meals: order.totalMeals ?? 0,
            total_cost: 0,
          } : null,
        };
      }),
  [activeSessions, caterers, schools, nextWeekOrders]);

  // Per-session participation for ring grid
  const sessionParticipation = useMemo(() =>
    activeSessions
      .map(session => {
        const school    = schools.find(s => s.id === session.school);
        const enrolled  = students.filter(s => s.enrolledSessionIds?.includes(session.id) && !s.archived).length;
        const requested = requests.filter(r =>
          r.sessionId === session.id &&
          r.weekStartDate === nextWeekStr &&
          r.status !== "denied" &&
          !r.archived
        ).length;
        return { session, school, enrolled, requested, hasCaterer: !!session.catererId };
      })
      .sort((a, b) => (a.school?.name ?? "").localeCompare(b.school?.name ?? "")),
    [activeSessions, schools, students, requests, nextWeekStr]
  );

  const totalEnrolled  = sessionParticipation.reduce((s, p) => s + p.enrolled, 0);
  const totalRequested = sessionParticipation.reduce((s, p) => s + p.requested, 0);

  const greeting = useMemo(() => {
    const h = now.getHours();
    return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  }, []);

  if (loading || appLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader className="animate-spin text-brand" size={32} />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6 animate-fade-in">

      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{greeting}</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {now.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}
            {" · "}Week of {new Date(thisWeekStr + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => load(true)}
            disabled={refreshing}
            className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-500 hover:bg-slate-50 transition-all disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            Refresh
          </button>
          <button
            onClick={() => setBulkOpen(true)}
            className="flex items-center gap-2 px-4 py-2 bg-brand text-white rounded-lg text-sm font-semibold hover:bg-brand/90 transition-all shadow-sm"
          >
            <Send size={14} />
            {unsentNextWeekCount > 0 ? `Send ${unsentNextWeekCount} Orders` : "Generate Orders"}
          </button>
        </div>
      </div>

      {/* ── Critical alert (no caterer only — covered by checklist but keep as top-priority banner) ── */}
      {sessionsWithoutCaterer.length > 0 && (
        <AlertBanner
          type="error"
          message={`${sessionsWithoutCaterer.length} active session${sessionsWithoutCaterer.length > 1 ? "s" : ""} have no caterer — orders cannot be sent`}
          action="Assign Caterers"
          onAction={() => navigate("/caterers")}
        />
      )}

      {/* ── Action checklist ── */}
      {(unsentNextWeekCount > 0 || pendingRequests.length > 0 || qualityAlerts.length > 0 || sessionsWithoutCaterer.length > 0) && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-2">
            <Zap size={14} className="text-brand" />
            <h2 className="text-sm font-bold text-slate-700">Thursday Checklist</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {sessionsWithoutCaterer.length > 0 && (
              <div className="px-5 py-3 flex items-center gap-3">
                <div className="w-5 h-5 rounded-full border-2 border-red-300 flex items-center justify-center shrink-0">
                  <AlertCircle size={10} className="text-red-400" />
                </div>
                <p className="text-sm text-slate-700 flex-1">
                  <span className="font-semibold">{sessionsWithoutCaterer.length} session{sessionsWithoutCaterer.length !== 1 ? "s" : ""}</span> missing caterer assignment
                </p>
                <button onClick={() => navigate("/caterers")} className="text-xs font-semibold text-brand hover:underline flex items-center gap-1 shrink-0">
                  Fix <ArrowRight size={10} />
                </button>
              </div>
            )}
            {pendingRequests.length > 0 && (
              <div className="px-5 py-3 flex items-center gap-3">
                <div className="w-5 h-5 rounded-full border-2 border-amber-300 flex items-center justify-center shrink-0">
                  <CheckCircle size={10} className="text-amber-400" />
                </div>
                <p className="text-sm text-slate-700 flex-1">
                  <span className="font-semibold">{pendingRequests.length} meal request{pendingRequests.length !== 1 ? "s" : ""}</span> awaiting approval
                </p>
                <button onClick={() => navigate("/meals")} className="text-xs font-semibold text-brand hover:underline flex items-center gap-1 shrink-0">
                  Approve <ArrowRight size={10} />
                </button>
              </div>
            )}
            {unsentNextWeekCount > 0 && (
              <div className="px-5 py-3 flex items-center gap-3">
                <div className="w-5 h-5 rounded-full border-2 border-brand/40 flex items-center justify-center shrink-0">
                  <Send size={9} className="text-brand/60" />
                </div>
                <p className="text-sm text-slate-700 flex-1">
                  <span className="font-semibold">{unsentNextWeekCount} order{unsentNextWeekCount !== 1 ? "s" : ""}</span> not yet sent for next week
                </p>
                <button onClick={() => setBulkOpen(true)} className="text-xs font-semibold text-brand hover:underline flex items-center gap-1 shrink-0">
                  Send all <ArrowRight size={10} />
                </button>
              </div>
            )}
            {unsentNextWeekCount === 0 && activeSessions.filter(s => s.catererId).length > 0 && (
              <div className="px-5 py-3 flex items-center gap-3">
                <div className="w-5 h-5 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
                  <CheckCircle size={10} className="text-emerald-600" />
                </div>
                <p className="text-sm text-slate-600">All orders sent for next week</p>
              </div>
            )}
            {qualityAlerts.map(c => (
              <div key={c.id} className="px-5 py-3 flex items-center gap-3">
                <div className="w-5 h-5 rounded-full border-2 border-amber-300 flex items-center justify-center shrink-0">
                  <TriangleAlert size={9} className="text-amber-500" />
                </div>
                <p className="text-sm text-slate-700 flex-1">
                  Quality drop detected for <span className="font-semibold">{c.name}</span>
                </p>
                <button onClick={() => navigate("/caterers")} className="text-xs font-semibold text-brand hover:underline flex items-center gap-1 shrink-0">
                  View <ArrowRight size={10} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Stat cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Active Students"
          value={students.filter(s => !s.archived).length}
          sub={`across ${schools.filter(s => !s.archived).length} schools`}
          icon={Users}
          color="bg-brand text-white"
          onClick={() => navigate("/schools")}
        />
        <StatCard
          label="Active Sessions"
          value={activeSessions.length}
          sub={sessionsWithoutCaterer.length > 0 ? `${sessionsWithoutCaterer.length} need caterer` : "All covered"}
          icon={Calendar}
          color="bg-brand/80 text-white"
          onClick={() => navigate("/caterers")}
        />
        <StatCard
          label="Active Caterers"
          value={caterers.filter(c => !c.archived).length}
          sub="serving meals this term"
          icon={ChefHat}
          color="bg-brand/60 text-white"
          onClick={() => navigate("/caterers")}
        />
        <StatCard
          label="Orders This Week"
          value={thisWeekOrders.length}
          sub={`${nextWeekOrders.length} orders next week`}
          icon={Package}
          color="bg-brand/40 text-white"
          onClick={() => navigate("/meals")}
        />
      </div>

      {/* ── Session meal participation rings ── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Section header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2.5">
            <UtensilsCrossed size={16} className="text-brand" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Meal Requests by Session</h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Next week · {new Date(nextWeekStr + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "long" })}
              </p>
            </div>
          </div>

          {/* Overall summary ring */}
          {totalEnrolled > 0 && (
            <div className="flex items-center gap-3">
              <div className="relative shrink-0">
                <RingChart value={totalRequested} max={totalEnrolled} size={44} strokeWidth={5} />
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-xs font-bold text-slate-700">
                    {Math.round((totalRequested / totalEnrolled) * 100)}%
                  </span>
                </div>
              </div>
              <div className="text-sm text-slate-500 leading-snug">
                <span className="font-semibold text-slate-900 text-sm">{totalRequested}</span> of{" "}
                <span className="font-semibold text-slate-900">{totalEnrolled}</span>
                <br />students requested
              </div>
              <button
                onClick={() => navigate("/meals")}
                className="ml-2 flex items-center gap-1 px-3 py-1.5 bg-brand text-white rounded-lg text-xs font-semibold hover:bg-brand-dark transition-colors"
              >
                Approve <ArrowRight size={11} />
              </button>
            </div>
          )}
        </div>

        {/* Ring grid */}
        {activeSessions.length === 0 ? (
          <div className="px-5 py-12 text-center text-slate-400">
            <Calendar size={28} className="mx-auto mb-3 opacity-30" />
            <p className="text-sm">No active sessions configured</p>
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {sessionParticipation.map(({ session, school, enrolled, requested, hasCaterer }) => (
              <SessionRingCard
                key={session.id}
                schoolName={school?.name ?? "Unknown School"}
                day={session.dayOfWeek}
                enrolled={enrolled}
                requested={requested}
                hasCaterer={hasCaterer}
                onClick={() => navigate(`/schools/${session.school}`)}
              />
            ))}
          </div>
        )}

        {/* Legend */}
        <div className="px-5 py-3 border-t border-slate-100 flex items-center gap-5 flex-wrap">
          {[
            { dot: "bg-emerald-500", label: "≥ 80% requested" },
            { dot: "bg-amber-400",   label: "40–79%" },
            { dot: "bg-violet-500",  label: "< 40%" },
            { dot: "bg-slate-200",   label: "None yet" },
          ].map(({ dot, label }) => (
            <div key={label} className="flex items-center gap-1.5 text-sm text-slate-500">
              <div className={`w-2.5 h-2.5 rounded-full ${dot}`} />
              {label}
            </div>
          ))}
        </div>
      </div>

      {/* ── Delivery Reports + AI Quality (side by side) ── */}
      <div className={`grid grid-cols-1 gap-6 ${deliveryReportsData.length > 0 ? "lg:grid-cols-2" : ""}`}>

      {deliveryReportsData.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PackageCheck size={16} className="text-brand" />
              <h2 className="text-base font-bold text-slate-900">Recent Delivery Reports</h2>
            </div>
            <span className="text-xs text-slate-400">Manager-confirmed</span>
          </div>
          <div className="divide-y divide-slate-100">
            {deliveryReportsData.map(report => {
              const hasIssue = report.arrivedOnTime === false || report.itemsCorrect === false || report.qualityIssue === true;
              return (
                <div key={report.id} className="px-5 py-3 flex items-start gap-3">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${hasIssue ? "bg-amber-50" : "bg-emerald-50"}`}>
                    {hasIssue
                      ? <TriangleAlert size={13} className="text-amber-500" />
                      : <CheckCircle size={13} className="text-emerald-500" />
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-base font-medium text-slate-800 truncate">{report.school || "—"}</p>
                    <p className="text-sm text-slate-500">{report.catererName || "—"} · {report.totalMeals} meals</p>
                    {hasIssue && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {report.arrivedOnTime === false && <span className="text-xs px-1.5 py-0.5 rounded bg-red-50 text-red-600 border border-red-200 font-medium">Late</span>}
                        {report.itemsCorrect === false && <span className="text-xs px-1.5 py-0.5 rounded bg-red-50 text-red-600 border border-red-200 font-medium">{report.missingCount ? `${report.missingCount} missing` : "Incorrect items"}</span>}
                        {report.qualityIssue === true && <span className="text-xs px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-medium">Quality issue</span>}
                      </div>
                    )}
                    {report.qualityIssue === true && report.qualityDescription && (
                      <p className="text-sm text-amber-700 mt-1 italic">"{report.qualityDescription}"</p>
                    )}
                    {report.managerNotes && (
                      <p className="text-sm text-slate-400 mt-0.5 italic">"{report.managerNotes}"</p>
                    )}
                  </div>
                  <span className="text-xs text-slate-400 shrink-0 mt-0.5">
                    {report.weekStartDate ? new Date(report.weekStartDate + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : "—"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* AI Quality Analysis */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bot size={16} className="text-brand" />
            <div>
              <h2 className="text-base font-bold text-slate-900">AI Quality Analysis</h2>
              <p className="text-sm text-slate-500 mt-0.5">Claude-powered delivery pattern detection</p>
            </div>
          </div>
          <button
            onClick={runAiAnalysis}
            disabled={aiAnalysing || !hasKey}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-brand text-white rounded-lg text-xs font-semibold hover:bg-brand/90 disabled:opacity-40 transition-colors"
          >
            {aiAnalysing ? <Loader size={11} className="animate-spin" /> : <Bot size={11} />}
            {aiAnalysing ? "Analysing…" : "Run Analysis"}
          </button>
        </div>

        {!hasKey && (
          <div className="px-5 py-8 text-center text-slate-400">
            <Bot size={24} className="mx-auto mb-2 opacity-30" />
            <p className="text-sm font-medium text-slate-500">No AI key configured</p>
            <p className="text-sm mt-1">Add an Anthropic API key in AI Settings to enable this feature</p>
          </div>
        )}

        {hasKey && !aiAnalysis && !aiAnalysing && (
          <div className="px-5 py-8 text-center text-slate-400">
            <Bot size={24} className="mx-auto mb-2 opacity-30" />
            <p className="text-sm font-medium text-slate-500">No analysis yet</p>
            <p className="text-sm mt-1">Click "Run Analysis" to detect quality patterns across the last 8 weeks</p>
          </div>
        )}

        {aiAnalysing && (
          <div className="px-5 py-8 text-center text-slate-400">
            <Loader size={24} className="mx-auto mb-2 animate-spin text-brand/40" />
            <p className="text-sm text-slate-500">Analysing delivery records…</p>
          </div>
        )}

        {aiAnalysis && !aiAnalysing && (
          <>
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-100 flex items-start gap-3">
              <span className={`shrink-0 mt-0.5 text-xs px-2 py-0.5 rounded-full font-bold border ${
                aiAnalysis.overallHealth === "good"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : aiAnalysis.overallHealth === "poor"
                  ? "bg-red-50 text-red-700 border-red-200"
                  : "bg-amber-50 text-amber-700 border-amber-200"
              }`}>
                {aiAnalysis.overallHealth.toUpperCase()}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-base text-slate-700 leading-snug">{aiAnalysis.summary}</p>
                <p className="text-sm text-slate-500 mt-1">{aiAnalysis.analysedCount} deliveries analysed</p>
              </div>
            </div>
            {aiAnalysis.flags.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {aiAnalysis.flags.map((flag: any, i: number) => (
                  <div key={i} className="px-5 py-3 flex items-start gap-3">
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                      flag.severity === "critical" ? "bg-red-50" :
                      flag.severity === "warning"  ? "bg-amber-50" : "bg-slate-100"
                    }`}>
                      <TriangleAlert size={12} className={
                        flag.severity === "critical" ? "text-red-500" :
                        flag.severity === "warning"  ? "text-amber-500" : "text-slate-400"
                      } />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-800">{flag.caterer}</p>
                      <p className="text-sm text-slate-600 mt-0.5">{flag.issue}</p>
                      {flag.recommendation && (
                        <p className="text-sm text-brand mt-1 font-medium">{flag.recommendation}</p>
                      )}
                    </div>
                    <span className={`shrink-0 text-xs font-bold px-1.5 py-0.5 rounded ${
                      flag.severity === "critical" ? "bg-red-100 text-red-700" :
                      flag.severity === "warning"  ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-500"
                    }`}>{flag.severity}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-5 py-6 text-center">
                <CheckCircle size={20} className="mx-auto mb-2 text-emerald-500/60" />
                <p className="text-sm text-slate-500">No issues flagged — quality looks good</p>
              </div>
            )}
          </>
        )}
      </div>

      </div>{/* end 2-col grid */}

      {/* ── Bottom row ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* This-week orders */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp size={16} className="text-brand" />
              <h2 className="text-base font-bold text-slate-900">This Week's Orders</h2>
            </div>
            <button onClick={() => navigate("/meals")} className="text-xs text-brand font-medium hover:text-brand-dark flex items-center gap-1">
              View all <ArrowRight size={12} />
            </button>
          </div>

          {thisWeekOrders.length > 0 ? (
            <>
              <div className="px-5 py-3 flex flex-wrap gap-2 border-b border-slate-100">
                {Object.entries(orderStatusBreakdown).map(([status, count]) => (
                  <span key={status} className={`text-xs px-2.5 py-1 rounded-full font-medium ${ORDER_STATUS[status]?.color ?? "bg-slate-100 text-slate-600"}`}>
                    {ORDER_STATUS[status]?.label ?? status} · {count}
                  </span>
                ))}
              </div>
              <div className="divide-y divide-slate-100">
                {thisWeekOrders.slice(0, 6).map(order => {
                  const school  = schools.find(s => sessions.find(se => se.id === order.sessionId)?.school === s.id);
                  const caterer = caterers.find(c => c.id === order.catererId);
                  return (
                    <div key={order.id} className="px-5 py-3 flex items-center gap-4 hover:bg-slate-50 transition-colors">
                      <StatusBadge status={order.status} size="sm" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{school?.name ?? "Unknown School"}</p>
                        <p className="text-sm text-slate-500">{caterer?.name ?? "—"} · {order.totalMeals ?? 0} meals</p>
                      </div>
                    </div>
                  );
                })}
                {thisWeekOrders.length > 6 && (
                  <div className="px-5 py-3 text-center">
                    <button onClick={() => navigate("/meals")} className="text-xs text-brand font-medium hover:text-brand-dark">
                      +{thisWeekOrders.length - 6} more orders
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="px-5 py-12 text-center text-slate-400">
              <Package size={32} className="mx-auto mb-3 opacity-30" />
              <p className="text-sm font-medium text-slate-500">No orders this week</p>
              <p className="text-xs mt-1">Orders appear once generated from sessions</p>
              <button onClick={() => navigate("/caterers")} className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand text-white rounded-lg text-xs font-medium hover:bg-brand-dark transition-all">
                <Zap size={12} /> View Sessions
              </button>
            </div>
          )}
        </div>

        {/* Right column */}
        <div className="space-y-4">

          {/* Quick Actions */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
            <h2 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Zap size={15} className="text-brand" /> Quick Actions
            </h2>
            <div className="space-y-2">
              {[
                { label: "Manage Schools",   icon: School,   path: "/schools",         desc: "View and edit school records" },
                { label: "Caterer Hub",      icon: ChefHat,  path: "/caterers",        desc: "Sessions, menus, and quality" },
                { label: "Orders & Delivery",icon: Package,  path: "/meals",           desc: "Track weekly meal orders" },
                { label: "Email Templates",  icon: Mail,     path: "/email-templates", desc: "Edit outreach templates" },
              ].map(({ label, icon: Icon, path, desc }) => (
                <button key={path} onClick={() => navigate(path)}
                  className="w-full flex items-center gap-3 p-3 rounded-xl border border-slate-100 hover:border-brand/30 hover:bg-brand/5 transition-all text-left"
                >
                  <div className="w-8 h-8 rounded-lg bg-brand/10 flex items-center justify-center shrink-0">
                    <Icon size={15} className="text-brand" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 truncate">{label}</p>
                    <p className="text-sm text-slate-500 truncate">{desc}</p>
                  </div>
                  <ArrowRight size={14} className="text-slate-300 shrink-0 ml-auto" />
                </button>
              ))}
            </div>
          </div>

          {/* Pending approvals */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-brand/10 bg-brand/5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle size={15} className="text-brand" />
                <h2 className="text-base font-bold text-slate-900">Pending Approvals</h2>
              </div>
              {pendingRequests.length > 0 && (
                <span className="text-xs bg-brand text-white px-2.5 py-1 rounded-full font-bold">{pendingRequests.length}</span>
              )}
            </div>

            {pendingRequests.length === 0 ? (
              <div className="px-5 py-8 text-center text-slate-400">
                <CheckCircle size={24} className="mx-auto mb-2 text-brand/40" />
                <p className="text-sm font-medium text-slate-600">All caught up</p>
                <p className="text-xs mt-1">No pending meal requests</p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-100">
                  {pendingRequests.slice(0, 5).map(req => {
                    const student = students.find(s => s.id === req.studentId);
                    const isApprovingThis = approving === req.id;
                    return (
                      <div key={req.id} className="px-4 py-2.5 flex items-center gap-3">
                        <div className="w-7 h-7 rounded-full bg-brand text-white flex items-center justify-center text-xs font-bold shrink-0">
                          {student?.name?.split(" ").map(n => n[0]).join("").slice(0, 2) ?? "?"}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-slate-800 truncate">{student?.name ?? "Unknown"}</p>
                          <p className="text-sm text-slate-500 truncate">{req.menuItemName || "Meal request"}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => approveOne(req.id)}
                          disabled={!!approving}
                          className="shrink-0 flex items-center gap-1 px-2.5 py-1 bg-brand text-white rounded-lg text-xs font-semibold hover:bg-brand/90 disabled:opacity-50 transition-colors"
                        >
                          {isApprovingThis ? <Loader size={10} className="animate-spin" /> : <CheckCircle size={10} />}
                          Approve
                        </button>
                      </div>
                    );
                  })}
                  {pendingRequests.length > 5 && (
                    <div className="px-5 py-2.5 text-center">
                      <button onClick={() => navigate("/meals")} className="text-xs text-brand font-medium hover:underline">
                        +{pendingRequests.length - 5} more
                      </button>
                    </div>
                  )}
                </div>
                <div className="px-4 pb-4 pt-2">
                  <button
                    type="button"
                    onClick={() => approveAll(nextWeekStr)}
                    disabled={!!approving}
                    className="w-full py-2 rounded-xl bg-brand text-white text-xs font-semibold hover:bg-brand/90 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
                  >
                    {approving === "all" ? <Loader size={12} className="animate-spin" /> : <CheckCircle size={12} />}
                    {approving === "all" ? "Approving…" : `Approve all ${pendingRequests.length} requests`}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Recent activity feed */}
          {recentOrders.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
                <Activity size={15} className="text-brand" />
                <h2 className="text-base font-bold text-slate-900">Recent Activity</h2>
              </div>
              <div className="divide-y divide-slate-100">
                {recentOrders.map(order => {
                  const school = schools.find(s => sessions.find(se => se.id === order.sessionId)?.school === s.id);
                  return (
                    <div key={order.id} className="px-5 py-3 flex items-center gap-3">
                      <div className="w-6 h-6 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                        <Package size={11} className="text-slate-500" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-slate-700 truncate">
                          {school?.name ?? "—"}
                        </p>
                        <p className="text-sm text-slate-400">{formatDate(order.weekStartDate)}</p>
                      </div>
                      <StatusBadge status={order.status} size="sm" />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

        </div>
      </div>

      {bulkOpen && (
        <BulkOrderModal
          onClose={() => { setBulkOpen(false); load(true); }}
          weekStart={nextWeekStr}
          sessions={bulkSessions}
        />
      )}
    </div>
  );
}
