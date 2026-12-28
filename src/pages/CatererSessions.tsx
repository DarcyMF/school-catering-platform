import { useState, useEffect, useCallback } from "react";
import {
  RefreshCw, Loader, ChefHat, CheckCircle,
  AlertTriangle, Clock, Users, X,
} from "lucide-react";

const API_BASE = "http://localhost:8001";

interface SessionWorkflow {
  id: string;
  school: string;
  day_of_week: string;
  start_time: string | null;
  end_time: string | null;
  delivery_time: string | null;
  student_count: number;
  days_until_session: number;
  caterer_id: string | null;
  caterer_name: string | null;
  caterer_email: string | null;
  caterer_cost_per_item: number | null;
  caterer_delivery_cost: number | null;
  absent_count: number;
  minimum_required: number;
  workflow_status: "active" | "unassigned" | "shortfall";
  current_week_meals: number;
  current_order: {
    id: string;
    status: string;
    total_meals: number;
    total_cost: number;
    sent_at: string | null;
    confirmed_at: string | null;
  } | null;
}

interface ApprovedCaterer {
  id: string;
  name: string;
  menuItems?: { id: string }[];
}

function fmtTime(t: string | null | undefined): string {
  if (!t) return "";
  try {
    const [h, m] = t.split(":").map(Number);
    const ampm = h >= 12 ? "pm" : "am";
    return `${h % 12 || 12}:${String(m).padStart(2, "0")}${ampm}`;
  } catch { return t; }
}

const formatMoney = (v: number) =>
  v.toLocaleString("en-AU", { style: "currency", currency: "AUD", minimumFractionDigits: v % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });

const ORDER_LABELS: Record<string, string> = {
  generated: "Order generated",
  sent: "Sent to caterer",
  awaiting_confirmation: "Awaiting confirmation",
  confirmed: "Confirmed",
  arrived: "Arrived",
  completed: "Completed",
  cancelled: "Cancelled",
};

export default function CatererSessions() {
  const [sessions, setSessions] = useState<SessionWorkflow[]>([]);
  const [caterers, setCaterers] = useState<ApprovedCaterer[]>([]);
  const [loading, setLoading] = useState(true);
  const [assigning, setAssigning] = useState<string | null>(null);
  const [selectedCaterer, setSelectedCaterer] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sessRes, catRes] = await Promise.all([
        fetch(`${API_BASE}/api/sessions/workflow`).then(r => r.json()),
        fetch(`${API_BASE}/api/caterers`).then(r => r.json()).catch(() => []),
      ]);
      setSessions(sessRes.sessions || []);
      const list = Array.isArray(catRes) ? catRes : (catRes.caterers || []);
      setCaterers(list.filter((c: any) => c.isActive !== false));
    } catch {
      setSessions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const assign = async (sessionId: string) => {
    if (!selectedCaterer) return;
    setSaving(true);
    try {
      await fetch(`${API_BASE}/api/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caterer_id: selectedCaterer }),
      });
      setAssigning(null);
      setSelectedCaterer("");
      await load();
    } finally {
      setSaving(false);
    }
  };

  const remove = async (sessionId: string) => {
    setRemoving(sessionId);
    try {
      await fetch(`${API_BASE}/api/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caterer_id: "" }),
      });
      await load();
    } finally {
      setRemoving(null);
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center h-48"><Loader size={22} className="animate-spin text-brand" /></div>;
  }

  const unassigned = sessions.filter(s => s.workflow_status === "unassigned");
  const shortfall  = sessions.filter(s => s.workflow_status === "shortfall");
  const active     = sessions.filter(s => s.workflow_status === "active");

  return (
    <div className="p-6 space-y-5 max-w-3xl mx-auto">

      {/* Compact header */}
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-500">
          {[
            unassigned.length > 0 && `${unassigned.length} unassigned`,
            shortfall.length > 0  && `${shortfall.length} shortfall`,
            `${active.length} active`,
          ].filter(Boolean).join(" · ")}
        </p>
        <button
          onClick={load}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 border border-slate-200 hover:bg-slate-50 transition-colors"
        >
          <RefreshCw size={12} /> Refresh
        </button>
      </div>

      {sessions.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <p className="text-sm text-slate-400">No active sessions found.</p>
        </div>
      )}

      {/* ── Unassigned ── */}
      {unassigned.length > 0 && (
        <section className="space-y-3">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">Needs Caterer</p>
          {unassigned.map(s => (
            <div key={s.id} className="bg-white border border-amber-200 rounded-2xl p-5 shadow-sm">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-base font-bold text-slate-900">{s.school}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{s.day_of_week}</p>
                </div>
                <span className="shrink-0 text-[10px] px-2.5 py-1 rounded-full border font-semibold bg-amber-50 text-amber-700 border-amber-200 uppercase tracking-wide">
                  Unassigned
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
                <span className="flex items-center gap-1.5">
                  <Clock size={11} /> {s.days_until_session} day{s.days_until_session !== 1 ? "s" : ""} away
                </span>
                {s.delivery_time && (
                  <span className="flex items-center gap-1.5">
                    <Clock size={11} /> Delivery {fmtTime(s.delivery_time)}
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <Users size={11} /> {s.student_count} students enrolled
                </span>
              </div>

              {assigning === s.id ? (
                <div className="mt-4 p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-700">Select caterer to assign</p>
                  <select
                    value={selectedCaterer}
                    onChange={e => setSelectedCaterer(e.target.value)}
                    className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-brand focus:outline-none"
                  >
                    <option value="">— Choose caterer —</option>
                    {caterers.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}{c.menuItems?.length ? ` · ${c.menuItems.length} menu items` : ""}
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    <button
                      onClick={() => assign(s.id)}
                      disabled={!selectedCaterer || saving}
                      className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700 disabled:opacity-40 transition-colors"
                    >
                      {saving ? <Loader size={11} className="animate-spin" /> : <CheckCircle size={11} />}
                      Assign
                    </button>
                    <button
                      onClick={() => { setAssigning(null); setSelectedCaterer(""); }}
                      className="px-3 py-2 border border-slate-200 rounded-lg text-xs text-slate-500 hover:bg-slate-100 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => { setAssigning(s.id); setSelectedCaterer(""); }}
                  className="mt-4 flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold hover:bg-slate-700 transition-colors"
                >
                  <ChefHat size={12} /> Assign Caterer
                </button>
              )}
            </div>
          ))}
        </section>
      )}

      {/* ── Shortfall ── */}
      {shortfall.length > 0 && (
        <section className="space-y-3">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">Shortfall Warning</p>
          {shortfall.map(s => {
            const gap = s.minimum_required - s.current_week_meals;
            return (
              <div key={s.id} className="bg-white border border-red-200 rounded-2xl p-5 shadow-sm">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-base font-bold text-slate-900">{s.school}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{s.day_of_week}</p>
                  </div>
                  <span className="shrink-0 flex items-center gap-1 text-[10px] px-2.5 py-1 rounded-full border font-semibold bg-red-50 text-red-700 border-red-200 uppercase tracking-wide">
                    <AlertTriangle size={9} /> Shortfall
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <ChefHat size={13} className="text-slate-400 shrink-0" />
                  <p className="text-sm font-semibold text-slate-800">{s.caterer_name}</p>
                </div>

                <div className="mt-3 p-3 bg-red-50 border border-red-100 rounded-xl">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600">Current orders</span>
                    <span className="font-bold text-slate-900">{s.current_week_meals}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs mt-1">
                    <span className="text-slate-600">Minimum required</span>
                    <span className="font-bold text-slate-900">{s.minimum_required}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs mt-2 pt-2 border-t border-red-200">
                    <span className="font-semibold text-red-700">Shortfall</span>
                    <span className="font-bold text-red-700">{gap} meal{gap !== 1 ? "s" : ""}</span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <Clock size={11} /> {s.days_until_session} day{s.days_until_session !== 1 ? "s" : ""} away
                  </span>
                  {s.absent_count > 0 && (
                    <span className="text-amber-500">{s.absent_count} absent</span>
                  )}
                  {s.delivery_time && (
                    <span className="flex items-center gap-1.5">
                      <Clock size={11} /> Delivery {fmtTime(s.delivery_time)}
                    </span>
                  )}
                </div>

                <div className="mt-4 flex gap-2">
                  <button
                    onClick={() => remove(s.id)}
                    disabled={removing === s.id}
                    className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs text-slate-500 hover:bg-slate-50 transition-colors"
                  >
                    {removing === s.id ? <Loader size={11} className="animate-spin" /> : <X size={11} />}
                    Remove Caterer
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* ── Active ── */}
      {active.length > 0 && (
        <section className="space-y-3">
          {(unassigned.length > 0 || shortfall.length > 0) && (
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">Active</p>
          )}
          {active.map(s => {
            const orderLabel = s.current_order ? (ORDER_LABELS[s.current_order.status] ?? s.current_order.status) : null;
            return (
              <div key={s.id} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-base font-bold text-slate-900">{s.school}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{s.day_of_week}</p>
                  </div>
                  <span className="shrink-0 text-[10px] px-2.5 py-1 rounded-full border font-semibold bg-emerald-50 text-emerald-700 border-emerald-200 uppercase tracking-wide">
                    Active
                  </span>
                </div>

                {/* Caterer row */}
                <div className="mt-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ChefHat size={13} className="text-slate-400 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{s.caterer_name}</p>
                      {s.caterer_email && <p className="text-[11px] text-slate-400">{s.caterer_email}</p>}
                      {s.caterer_cost_per_item != null && (
                        <p className="text-[10px] text-slate-400 mt-0.5">{formatMoney(s.caterer_cost_per_item)}/item</p>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => remove(s.id)}
                    disabled={removing === s.id}
                    title="Remove caterer"
                    className="p-1 text-slate-300 hover:text-red-400 hover:bg-red-50 rounded-lg transition-colors"
                  >
                    {removing === s.id ? <Loader size={11} className="animate-spin" /> : <X size={11} />}
                  </button>
                </div>

                {/* Student count, meals & cost */}
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div className="bg-slate-50 rounded-lg p-2 border border-slate-100 text-center">
                    <p className="text-sm font-bold text-slate-900">{s.student_count}</p>
                    <p className="text-[10px] text-slate-500 uppercase">Students</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-2 border border-slate-100 text-center">
                    <p className="text-sm font-bold text-slate-900">{s.current_week_meals}</p>
                    <p className="text-[10px] text-slate-500 uppercase">Meals this week</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-2 border border-slate-100 text-center">
                    {s.caterer_cost_per_item != null ? (
                      <>
                        <p className="text-sm font-bold text-brand">{formatMoney(s.current_week_meals * s.caterer_cost_per_item)}</p>
                        <p className="text-[10px] text-slate-500 uppercase">This week cost</p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-bold text-slate-400">—</p>
                        <p className="text-[10px] text-slate-500 uppercase">This week cost</p>
                      </>
                    )}
                  </div>
                </div>
                {s.absent_count > 0 && (
                  <p className="mt-1.5 text-xs text-amber-600 font-medium">{s.absent_count} absent this week</p>
                )}

                {/* Stats row */}
                <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <Clock size={11} /> {s.days_until_session} day{s.days_until_session !== 1 ? "s" : ""} away
                  </span>
                  {s.absent_count > 0 && (
                    <span className="text-amber-500">{s.absent_count} absent</span>
                  )}
                  {s.delivery_time && (
                    <span className="flex items-center gap-1.5">
                      <Clock size={11} /> Delivery {fmtTime(s.delivery_time)}
                    </span>
                  )}
                  {s.minimum_required > 0 && (
                    <span className="text-slate-400">min {s.minimum_required}</span>
                  )}
                  {orderLabel && (
                    <span className="text-slate-400 italic">{orderLabel}</span>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
