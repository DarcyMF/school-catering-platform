import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Loader, Send, CheckCircle, AlertTriangle, Users, Shuffle,
  RefreshCw, ChefHat, ChevronDown, ArrowRight, UtensilsCrossed,
  X, Package, ChevronLeft, ChevronRight, Printer, Copy, RotateCcw, Phone, Clock,
} from "lucide-react";
import { dataService } from "../services/dataService";
import { useApp } from "../context/AppContext";
import { useToast } from "../components/ui/Toast";
import type { Order, MealRequest, Student } from "../types";
import { useAI } from "../hooks/useAI";

const API_BASE = "http://localhost:8001";
const SENT_STATUSES  = new Set(["sent","confirmed","preparing","out_for_delivery","arrived","delivered","completed"]);
const DONE_STATUSES  = new Set(["delivered","completed","arrived"]);
const DAY_ORDER      = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];

// ─── Order-status chips ───────────────────────────────────────────────────────
const ORDER_STATUS_CFG: Record<string, { label: string; color: string }> = {
  draft:            { label: "Draft",            color: "bg-slate-100 text-slate-600" },
  generated:        { label: "Generated",        color: "bg-slate-100 text-slate-600" },
  sent:             { label: "Sent",             color: "bg-sky-100 text-sky-700" },
  confirmed:        { label: "Confirmed",        color: "bg-blue-100 text-blue-700" },
  preparing:        { label: "Preparing",        color: "bg-violet-100 text-violet-700" },
  out_for_delivery: { label: "Out for Delivery", color: "bg-amber-100 text-amber-700" },
  arrived:          { label: "Arrived",          color: "bg-teal-100 text-teal-700" },
  delivered:        { label: "Delivered",        color: "bg-emerald-100 text-emerald-700" },
  completed:        { label: "Completed",        color: "bg-emerald-100 text-emerald-700" },
  cancelled:        { label: "Cancelled",        color: "bg-red-100 text-red-600" },
};

// ─── Dietary tag chip colors ──────────────────────────────────────────────────
const DIETARY_COLOR: Record<string, string> = {
  "vegetarian":    "bg-green-50 text-green-700 border-green-200",
  "vegan":         "bg-green-100 text-green-800 border-green-300",
  "halal":         "bg-teal-50 text-teal-700 border-teal-200",
  "kosher":        "bg-teal-100 text-teal-800 border-teal-300",
  "gluten-free":   "bg-amber-50 text-amber-700 border-amber-200",
  "dairy-free":    "bg-yellow-50 text-yellow-700 border-yellow-200",
  "nut-free":      "bg-orange-50 text-orange-700 border-orange-200",
  "egg-free":      "bg-orange-100 text-orange-800 border-orange-300",
  "shellfish-free":"bg-blue-50 text-blue-700 border-blue-200",
  "no-pork":       "bg-rose-50 text-rose-700 border-rose-200",
  "no-beef":       "bg-rose-100 text-rose-800 border-rose-300",
  "pescatarian":   "bg-cyan-50 text-cyan-700 border-cyan-200",
  "no-fish":       "bg-blue-100 text-blue-700 border-blue-200",
  "no-seafood":    "bg-sky-50 text-sky-700 border-sky-200",
  "no-red-meat":   "bg-red-50 text-red-700 border-red-200",
};

// ─── Types ────────────────────────────────────────────────────────────────────
type SessionStatus = "no-caterer" | "pending" | "sent" | "delivered";

interface CurrentOrder {
  id: string; status: string; total_meals: number; total_cost: number; sent_at: string | null;
}
interface WfSession {
  id: string; school: string; day_of_week: string; student_count: number;
  caterer_id: string | null; caterer_name: string | null; caterer_email: string | null;
  manager_name: string | null; manager_phone: string | null; manager_email: string | null;
  delivery_time: string | null;
  workflow_status: "active" | "unassigned" | "shortfall";
  students: { id: string; name: string }[];
  current_order: CurrentOrder | null;
}
interface AbsenceRec { studentId: string; sessionId: string; date: string; }

// ─── Helpers ─────────────────────────────────────────────────────────────────
const DAY_OFFSET: Record<string, number> = { Monday:0,Tuesday:1,Wednesday:2,Thursday:3,Friday:4,Saturday:5,Sunday:6 };

function toLocalISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function getThisMonday(): string {
  const now = new Date();
  const diff = now.getDay() === 0 ? -6 : 1 - now.getDay();
  const mon = new Date(now); mon.setDate(now.getDate() + diff); mon.setHours(0,0,0,0);
  return toLocalISO(mon);
}
function addWeeks(iso: string, n: number): string {
  const dt = new Date(iso + "T00:00:00"); dt.setDate(dt.getDate() + n * 7);
  return toLocalISO(dt);
}
function sessionDate(dayOfWeek: string, weekStart: string): string {
  const dt = new Date(weekStart + "T00:00:00");
  dt.setDate(dt.getDate() + (DAY_OFFSET[dayOfWeek] ?? 0));
  return toLocalISO(dt);
}
function fmtDayHeader(day: string, weekStart: string): string {
  const dt = new Date(sessionDate(day, weekStart));
  return `${day}  ·  ${dt.toLocaleDateString("en-AU", { day:"numeric", month:"short" })}`;
}

// ─── Session-status helpers ───────────────────────────────────────────────────
const SESSION_CFG: Record<SessionStatus, { label: string; border: string; badge: string }> = {
  "no-caterer": { label:"No Caterer",  border:"border-l-red-400",     badge:"bg-red-50 text-red-700 border border-red-200" },
  "pending":    { label:"Pending",     border:"border-l-slate-300",   badge:"bg-slate-100 text-slate-600 border border-slate-200" },
  "sent":       { label:"In Progress", border:"border-l-amber-400",   badge:"bg-amber-50 text-amber-700 border border-amber-200" },
  "delivered":  { label:"Delivered",   border:"border-l-emerald-500", badge:"bg-emerald-50 text-emerald-700 border border-emerald-200" },
};
function getSessionStatus(s: WfSession): SessionStatus {
  if (!s.caterer_id) return "no-caterer";
  const co = s.current_order;
  if (!co || co.status === "cancelled") return "pending";
  if (DONE_STATUSES.has(co.status)) return "delivered";
  if (SENT_STATUSES.has(co.status)) return "sent";
  return "pending";
}

// ─── Print helper (opens new window) ─────────────────────────────────────────
function printOrder(
  session: WfSession,
  order: Order,
  wkStart: string,
  studentMap: Map<string, Student>,
) {
  type Group = { name: string; students: { name: string; restrictions: string[] }[] };
  const groups = new Map<string, Group>();
  for (const item of order.items) {
    if (!item.menuItemId) continue;
    const students = (item.assignedStudentIds ?? []).map(id => {
      const s = studentMap.get(id);
      return { name: s?.name ?? "Unknown", restrictions: s?.dietaryRestrictions ?? [] };
    });
    if (!groups.has(item.menuItemId)) groups.set(item.menuItemId, { name: item.menuItemName, students: [] });
    groups.get(item.menuItemId)!.students.push(...students);
  }
  const sDate = sessionDate(session.day_of_week, wkStart);
  const total  = order.items.reduce((s, i) => s + i.quantity, 0);
  const html = `<!DOCTYPE html><html><head><title>Order — ${session.school} — ${sDate}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:12px;margin:24px;color:#1e293b}
  h1{font-size:18px;margin-bottom:4px}
  .sub{color:#64748b;margin-bottom:20px;font-size:12px}
  table{width:100%;border-collapse:collapse;margin-top:12px}
  th{text-align:left;border-bottom:2px solid #e2e8f0;padding:6px 8px;font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:#94a3b8}
  td{padding:6px 8px;border-bottom:1px solid #f1f5f9;vertical-align:top}
  .meal{font-weight:700}
  .chip{display:inline-block;padding:1px 5px;border-radius:99px;font-size:10px;background:#f1f5f9;color:#475569;border:1px solid #e2e8f0;margin:1px}
  .total{margin-top:16px;text-align:right;font-size:13px;color:#475569}
  @media print{body{margin:0}}
</style></head><body>
<h1>${session.school} — Catering Order</h1>
<div class="sub">${session.caterer_name ?? "—"} · ${session.day_of_week} ${sDate} · ${total} meals</div>
<table>
  <tr><th>Meal</th><th>Qty</th><th>Students</th></tr>
  ${[...groups.values()].map(g => `
  <tr>
    <td class="meal">${g.name}</td>
    <td>${g.students.length}</td>
    <td>${g.students.map(s => `${s.name}${s.restrictions.length ? " " + s.restrictions.map(r => `<span class="chip">${r}</span>`).join("") : ""}`).join("<br>")}</td>
  </tr>`).join("")}
</table>
<div class="total">Total: <strong>${total} meals</strong></div>
</body></html>`;
  const win = window.open("", "_blank");
  if (win) { win.document.write(html); win.document.close(); win.print(); }
}

// ─── DietaryTag chip ──────────────────────────────────────────────────────────
function DietaryTag({ tag }: { tag: string }) {
  const color = DIETARY_COLOR[tag.toLowerCase()] ?? "bg-slate-50 text-slate-600 border-slate-200";
  return <span className={`inline-flex px-1.5 py-0 rounded text-[10px] font-semibold border leading-4 ${color}`}>{tag}</span>;
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function MealsHub() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { students: allStudents } = useApp();

  const [wfSessions, setWfSessions]   = useState<WfSession[]>([]);
  const [orders, setOrders]           = useState<Order[]>([]);
  const [mealRequests, setMealRequests] = useState<MealRequest[]>([]);
  const [absences, setAbsences]       = useState<AbsenceRec[]>([]);
  const [loading, setLoading]         = useState(true);
  const [sending, setSending]         = useState<string | null>(null);
  const [resending, setResending]     = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState<string | null>(null);
  const [marking, setMarking]         = useState<string | null>(null);
  const [seeding, setSeeding]         = useState(false);
  const [confirmSend, setConfirmSend] = useState<string | null>(null);
  const [confirmSeed, setConfirmSeed] = useState(false);
  const [expanded, setExpanded]       = useState<Set<string>>(new Set());
  const [filterStatus, setFilterStatus] = useState<"all"|"action"|"progress"|"delivered">("all");
  const [filterDay, setFilterDay]     = useState("all");
  const [weekOffset, setWeekOffset]   = useState(0);
  const [schoolSearch, setSchoolSearch] = useState("");

  const { reviewOrder, hasKey, settings } = useAI();
  const [reviewResults, setReviewResults] = useState<Record<string, { summary:string|null; issues:string[]; ok:boolean }|null>>({});
  const [reviewing, setReviewing] = useState<string | null>(null);

  const baseMonday = useMemo(() => getThisMonday(), []);
  const weekStart  = useMemo(() => addWeeks(baseMonday, weekOffset), [baseMonday, weekOffset]);

  const studentMap = useMemo(() => {
    const m = new Map<string, Student>();
    for (const s of allStudents) m.set(s.id, s);
    return m;
  }, [allStudents]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [wf, o, abs] = await Promise.all([
        fetch(`${API_BASE}/api/sessions/workflow?week_start_date=${weekStart}`).then(r => r.json()),
        dataService.getOrders(),
        fetch(`${API_BASE}/api/absences`).then(r => r.json()).catch(() => []),
      ]);
      const sessions: WfSession[] = wf.sessions ?? [];
      setWfSessions(sessions);
      setOrders(o);
      const absArr: AbsenceRec[] = Array.isArray(abs)
        ? abs.map((a: any) => ({ studentId: a.studentId ?? a.student_id, sessionId: a.sessionId ?? a.session_id, date: a.date }))
        : [];
      setAbsences(absArr);
      await Promise.allSettled(
        sessions
          .filter(s => s.workflow_status === "active")
          .map(s => fetch(`${API_BASE}/api/sessions/${s.id}/rollover-week`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ week_start_date: weekStart }),
          }))
      );
      const reqs = await fetch(`${API_BASE}/api/meal-requests?week_start_date=${weekStart}`).then(r => r.json());
      setMealRequests(reqs.requests ?? []);
    } catch {
      toast("error", "Failed to load orders");
    } finally {
      setLoading(false);
    }
  }, [weekStart]);

  useEffect(() => { load(); }, [load]);

  const activeSessions = useMemo(() =>
    wfSessions.filter(s => s.workflow_status === "active"), [wfSessions]);

  const orderFor = useCallback((sessionId: string): Order | undefined =>
    orders
      .filter(o => o.sessionId === sessionId && o.weekStartDate === weekStart)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0],
  [orders, weekStart]);

  function toggleExpanded(id: string) {
    setExpanded(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  async function startConfirm(session: WfSession) {
    setConfirmSend(session.id);
    if (!settings.reviewOrders || !hasKey) return;
    setReviewing(session.id);
    const reqs = mealRequests.filter(r => r.sessionId === session.id && r.weekStartDate === weekStart);
    const items: Record<string, number> = {};
    for (const r of reqs) if (r.menuItemName) items[r.menuItemName] = (items[r.menuItemName] || 0) + 1;
    try {
      const result = await reviewOrder({ school_name:session.school, caterer_name:session.caterer_name??"", day:session.day_of_week, student_count:session.student_count, items, dietary_notes:{} });
      setReviewResults(p => ({ ...p, [session.id]: result }));
    } catch { /* review errors don't block sending */ }
    finally { setReviewing(null); }
  }

  async function handleSendOrder(session: WfSession) {
    setSending(session.id); setConfirmSend(null);
    try {
      const existingId     = session.current_order?.id;
      const existingStatus = session.current_order?.status;
      let orderId: string;
      if (existingId && existingStatus !== "cancelled") {
        orderId = existingId;
      } else {
        const res  = await fetch(`${API_BASE}/api/orders/auto-generate-and-send`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ session_id:session.id, week_start_date:weekStart, auto_send:false }) });
        const body = await res.json();
        if (!res.ok) throw new Error(body.detail || "Failed to generate order");
        orderId = body.id;
        for (const w of (body.warnings ?? [])) toast("info", w);
      }
      const sr   = await fetch(`${API_BASE}/api/orders/${orderId}/status`, { method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ status:"sent" }) });
      const sb   = await sr.json().catch(() => ({}));
      if (!sr.ok) {
        if (sr.status === 409)      toast("info",  sb.detail || "Already sent");
        else if (sr.status === 422) toast("error", sb.detail || "Caterer has no email on file");
        else if (sr.status === 502) toast("error", `Email failed after 3 attempts — check SMTP. Order: ${orderId.slice(0,8)}`);
        else throw new Error(sb.detail || "Failed to send");
      } else {
        toast("success", `Order sent to ${session.caterer_name}`);
      }
      await load();
    } catch (e: any) {
      toast("error", e.message || "Failed to send order");
    } finally { setSending(null); }
  }

  async function handleResendOrder(session: WfSession) {
    const orderId = session.current_order?.id;
    if (!orderId) return;
    setResending(session.id);
    try {
      // Reset to draft so duplicate-send guard allows re-sending
      const rr = await fetch(`${API_BASE}/api/orders/${orderId}/status`, { method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ status:"draft" }) });
      if (!rr.ok) throw new Error("Failed to reset order");
      const sr = await fetch(`${API_BASE}/api/orders/${orderId}/status`, { method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ status:"sent" }) });
      const sb = await sr.json().catch(() => ({}));
      if (!sr.ok) {
        if (sr.status === 422) toast("error", sb.detail || "Caterer has no email on file");
        else if (sr.status === 502) toast("error", "Email failed after 3 attempts — check SMTP settings");
        else throw new Error(sb.detail || "Resend failed");
      } else {
        toast("success", `Order resent to ${session.caterer_name}`);
      }
      await load();
    } catch (e: any) {
      toast("error", e.message || "Resend failed");
    } finally { setResending(null); }
  }

  async function handleDuplicateOrder(session: WfSession) {
    setDuplicating(session.id);
    try {
      const res  = await fetch(`${API_BASE}/api/orders/auto-generate-and-send`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ session_id:session.id, week_start_date:weekStart, auto_send:false }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.detail || "Failed to duplicate order");
      for (const w of (body.warnings ?? [])) toast("info", w);
      toast("success", "Duplicated from last week's selections");
      await load();
    } catch (e: any) {
      toast("error", e.message || "Duplicate failed");
    } finally { setDuplicating(null); }
  }

  async function handleMarkDelivered(orderId: string) {
    setMarking(orderId);
    try {
      await fetch(`${API_BASE}/api/orders/${orderId}/status`, { method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ status:"delivered" }) });
      toast("success", "Marked as delivered");
      await load();
    } catch { toast("error", "Failed to update"); }
    finally { setMarking(null); }
  }

  async function seedWeek() {
    setSeeding(true); setConfirmSeed(false);
    try {
      await Promise.allSettled(activeSessions.map(s =>
        fetch(`${API_BASE}/api/sessions/${s.id}/rollover-week`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ week_start_date:weekStart, seed:true }) })
      ));
      const reqs = await fetch(`${API_BASE}/api/meal-requests?week_start_date=${weekStart}`).then(r => r.json());
      setMealRequests(reqs.requests ?? []);
      toast("success", "Meals randomly assigned");
    } catch { toast("error", "Failed to assign"); }
    finally { setSeeding(false); }
  }

  if (loading) return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <Loader className="animate-spin text-brand" size={32} />
    </div>
  );

  // Week label
  const weekMon = new Date(weekStart + "T00:00:00");
  const weekFri = new Date(weekMon); weekFri.setDate(weekMon.getDate() + 4);
  const weekLabel = `${weekMon.toLocaleDateString("en-AU", { day:"numeric", month:"short" })} – ${weekFri.toLocaleDateString("en-AU", { day:"numeric", month:"short", year:"numeric" })}`;
  const weekOffsetLabel = weekOffset === 0 ? "This week" : weekOffset === 1 ? "Next week" : weekOffset === -1 ? "Last week" : `Week ${weekOffset > 0 ? "+" : ""}${weekOffset}`;

  // Counts
  const blockedCount   = activeSessions.filter(s => getSessionStatus(s) === "no-caterer").length;
  const pendingCount   = activeSessions.filter(s => getSessionStatus(s) === "pending").length;
  const sentCount      = activeSessions.filter(s => getSessionStatus(s) === "sent").length;
  const deliveredCount = activeSessions.filter(s => getSessionStatus(s) === "delivered").length;
  const needsAction    = blockedCount + pendingCount;
  const totalMeals     = activeSessions.reduce((n, s) => n + (s.current_order?.total_meals ?? 0), 0);

  // Filter
  const visibleSessions = activeSessions.filter(s => {
    const st = getSessionStatus(s);
    if (filterStatus === "action"    && !["no-caterer","pending"].includes(st)) return false;
    if (filterStatus === "progress"  && st !== "sent")      return false;
    if (filterStatus === "delivered" && st !== "delivered") return false;
    if (filterDay !== "all"          && s.day_of_week !== filterDay) return false;
    if (schoolSearch && !s.school.toLowerCase().includes(schoolSearch.toLowerCase())) return false;
    return true;
  });

  // Group by day
  const sessionsByDay = new Map<string, WfSession[]>();
  for (const s of visibleSessions) {
    if (!sessionsByDay.has(s.day_of_week)) sessionsByDay.set(s.day_of_week, []);
    sessionsByDay.get(s.day_of_week)!.push(s);
  }
  const availableDays = [...new Set(activeSessions.map(s => s.day_of_week))]
    .sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b));

  return (
    <div className="px-5 py-5 space-y-5 max-w-5xl mx-auto">

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-1 h-8 rounded-full bg-brand" />
          <div>
            <h2 className="text-xl font-bold text-slate-900">Orders</h2>
            <p className="text-sm text-slate-500 mt-0.5">{weekLabel}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Week nav */}
          <div className="flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden divide-x divide-slate-200">
            <button onClick={() => setWeekOffset(w => w - 1)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-colors" title="Previous week">
              <ChevronLeft size={14} />
            </button>
            <button onClick={() => setWeekOffset(0)} className={`px-2.5 py-1.5 text-xs font-semibold transition-colors ${weekOffset === 0 ? "text-brand bg-brand/5" : "text-slate-500 hover:text-brand"}`}>
              {weekOffsetLabel}
            </button>
            <button onClick={() => setWeekOffset(w => w + 1)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-colors" title="Next week">
              <ChevronRight size={14} />
            </button>
          </div>

          {/* School search */}
          <input
            type="text" placeholder="Search school…" value={schoolSearch} onChange={e => setSchoolSearch(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 placeholder-slate-400 focus:outline-none focus:border-brand/40 w-36"
          />

          {confirmSeed ? (
            <div className="flex items-center gap-2">
              <p className="text-xs text-slate-600 font-medium">Randomly assign all?</p>
              <button onClick={seedWeek} disabled={seeding} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand/90 disabled:opacity-50">
                {seeding ? <Loader size={10} className="animate-spin inline" /> : "Confirm"}
              </button>
              <button onClick={() => setConfirmSeed(false)} className="p-1.5 text-slate-400 rounded-lg border border-slate-200"><X size={12} /></button>
            </div>
          ) : (
            <button onClick={() => setConfirmSeed(true)} disabled={seeding} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 border border-slate-200 bg-white hover:bg-slate-50">
              <Shuffle size={12} /> Random assign
            </button>
          )}
          <button onClick={load} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 border border-slate-200 bg-white hover:bg-slate-50">
            <RefreshCw size={12} />
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-3">
        {([
          { key: "action"    as const, value: needsAction,    label: "Needs Action",  color: needsAction > 0 ? "text-brand" : "text-slate-900" },
          { key: "progress"  as const, value: sentCount,      label: "In Progress",   color: "text-amber-600" },
          { key: "delivered" as const, value: deliveredCount, label: "Delivered",     color: "text-emerald-600" },
        ] as const).map(f => (
          <button key={f.key} onClick={() => setFilterStatus(filterStatus === f.key ? "all" : f.key)}
            className={`flex flex-col gap-1 p-4 rounded-2xl border text-left transition-all ${filterStatus === f.key ? "bg-brand border-brand shadow-sm" : "bg-white border-slate-200 hover:border-slate-300 hover:shadow-sm"}`}
          >
            <p className={`text-2xl font-black leading-none ${filterStatus === f.key ? "text-white" : f.color}`}>{f.value}</p>
            <p className={`text-sm font-medium ${filterStatus === f.key ? "text-white/70" : "text-slate-400"}`}>{f.label}</p>
          </button>
        ))}
        <div className="flex items-center gap-3 p-4 rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="w-9 h-9 rounded-xl bg-brand/10 flex items-center justify-center shrink-0">
            <UtensilsCrossed size={15} className="text-brand" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900 leading-none">{totalMeals || "—"}</p>
            <p className="text-sm text-slate-500 mt-1 font-medium">Total meals</p>
          </div>
        </div>
      </div>

      {/* Needs-action alert */}
      {needsAction > 0 && filterStatus !== "action" && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          <AlertTriangle size={14} className="text-amber-600 shrink-0" />
          <p className="text-sm text-amber-800 flex-1">
            <span className="font-semibold">{needsAction} session{needsAction !== 1 ? "s" : ""}</span>
            {blockedCount > 0 && pendingCount > 0
              ? ` — ${blockedCount} missing caterer, ${pendingCount} not yet sent`
              : blockedCount > 0 ? ` need${blockedCount === 1 ? "s" : ""} a caterer assigned` : ` still need orders sent`}
          </p>
          <button onClick={() => setFilterStatus("action")} className="text-xs font-semibold text-amber-700 hover:text-amber-900 shrink-0 flex items-center gap-1">
            View <ArrowRight size={11} />
          </button>
        </div>
      )}

      {/* Filter pills */}
      <div className="flex items-center gap-2 flex-wrap">
        {availableDays.length > 1 && availableDays.map(day => (
          <button key={day} onClick={() => setFilterDay(filterDay === day ? "all" : day)}
            className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${filterDay === day ? "bg-brand text-white border-brand" : "bg-white text-slate-600 border-slate-200 hover:border-brand/40 hover:text-brand"}`}
          >
            {day.slice(0, 3)}
          </button>
        ))}
        {(filterStatus !== "all" || filterDay !== "all" || schoolSearch) && (
          <button onClick={() => { setFilterStatus("all"); setFilterDay("all"); setSchoolSearch(""); }} className="flex items-center gap-1 text-xs text-slate-400 hover:text-brand transition-colors">
            <X size={11} /> Clear
          </button>
        )}
        <span className="ml-auto text-sm text-slate-500">{visibleSessions.length} of {activeSessions.length}</span>
      </div>

      {/* Empty states */}
      {activeSessions.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-14 text-center">
          <Package size={28} className="mx-auto mb-3 text-slate-200" />
          <p className="text-sm font-semibold text-slate-500">No active sessions this week</p>
          <p className="text-xs text-slate-400 mt-1 mb-5">Sessions need a school, students, and a caterer.</p>
          <button onClick={() => navigate("/caterers")} className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline">
            Manage Caterers <ArrowRight size={11} />
          </button>
        </div>
      )}
      {activeSessions.length > 0 && visibleSessions.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-10 text-center">
          <p className="text-sm text-slate-400">No sessions match the current filters.</p>
          <button onClick={() => { setFilterStatus("all"); setFilterDay("all"); setSchoolSearch(""); }} className="mt-2 text-xs text-brand hover:underline">Clear filters</button>
        </div>
      )}

      {/* Day groups */}
      {DAY_ORDER.filter(day => sessionsByDay.has(day)).map(day => (
        <div key={day} className="space-y-2">
          <div className="flex items-center gap-3">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest whitespace-nowrap">
              {fmtDayHeader(day, weekStart)}
            </h3>
            <div className="flex-1 h-px bg-slate-100" />
          </div>

          {sessionsByDay.get(day)!.map(session => {
            const co             = session.current_order;
            const order          = orderFor(session.id);
            const sessionStatus  = getSessionStatus(session);
            const cfg            = SESSION_CFG[sessionStatus];
            const isExpanded     = expanded.has(session.id);
            const isSending      = sending === session.id;
            const isResending    = resending === session.id;
            const isDuplicating  = duplicating === session.id;
            const isMarking      = co ? marking === co.id : false;
            const isConfirming   = confirmSend === session.id;
            const orderCfg       = co ? (ORDER_STATUS_CFG[co.status] ?? ORDER_STATUS_CFG.draft) : null;
            const sDate          = sessionDate(session.day_of_week, weekStart);

            // Absences for this session on its session date
            const absentIds = new Set(absences.filter(a => a.sessionId === session.id && a.date === sDate).map(a => a.studentId));

            // Meal groups (meal → students with dietary tags)
            const mealGroups = (() => {
              if (!order) return [];
              type Group = { name: string; students: { id: string; name: string; restrictions: string[] }[] };
              const map = new Map<string, Group>();
              for (const item of order.items) {
                if (!item.menuItemId) continue;
                const assigned = (item.assignedStudentIds ?? []).map(id => {
                  const s = studentMap.get(id);
                  return { id, name: s?.name ?? session.students.find(st => st.id === id)?.name ?? "Unknown", restrictions: (s?.dietaryRestrictions ?? []) as string[] };
                });
                if (!map.has(item.menuItemId)) map.set(item.menuItemId, { name: item.menuItemName, students: [] });
                map.get(item.menuItemId)!.students.push(...assigned);
              }
              return [...map.values()].sort((a, b) => b.students.length - a.students.length);
            })();

            const unassignedCount = order?.items.filter(i => !i.menuItemId).reduce((s, i) => s + i.quantity, 0) ?? 0;
            const absentInOrder   = mealGroups.flatMap(g => g.students).filter(s => absentIds.has(s.id));
            const hasNoAmt        = co && co.total_meals > 0 && co.total_cost === 0;
            const sessionReqs     = mealRequests.filter(r => r.sessionId === session.id && r.weekStartDate === weekStart);
            const today           = toLocalISO(new Date());
            const isLateDelivery  = sDate <= today && co &&
              ["sent","confirmed","preparing","out_for_delivery"].includes(co.status);

            const showOrderStatus = co && co.status !== "draft" && co.status !== "cancelled";

            return (
              <div key={session.id} className={`rounded-xl border-l-4 border bg-white overflow-hidden shadow-sm ${isLateDelivery ? "border-red-300 border-l-red-500" : `border-slate-200 ${cfg.border}`}`}>

                {/* Main row */}
                <button className="w-full flex items-center gap-3 px-4 py-4 text-left hover:bg-slate-50/60 transition-colors" onClick={() => toggleExpanded(session.id)}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-base font-bold text-slate-900">{session.school}</p>
                      {session.workflow_status === "shortfall" && sessionStatus !== "no-caterer" && (
                        <span className="text-xs font-semibold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-700">Shortfall</span>
                      )}
                      {unassignedCount > 0 && (
                        <span className="text-xs font-semibold px-1.5 py-0.5 rounded-md bg-red-100 text-red-700 flex items-center gap-0.5">
                          <AlertTriangle size={9} className="shrink-0" /> {unassignedCount} unassigned
                        </span>
                      )}
                      {absentInOrder.length > 0 && (
                        <span className="text-xs font-semibold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-700 flex items-center gap-0.5">
                          <AlertTriangle size={9} className="shrink-0" /> {absentInOrder.length} absent in order
                        </span>
                      )}
                      {hasNoAmt && (
                        <span className="text-xs font-semibold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500">No cost data</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5 text-sm text-slate-600 flex-wrap">
                      {session.caterer_id ? (
                        <><ChefHat size={10} className="text-slate-400 shrink-0" /><span className="font-medium text-slate-600">{session.caterer_name}</span></>
                      ) : (
                        <span className="text-red-500 font-medium">No caterer assigned</span>
                      )}
                      <span className="text-slate-300">·</span>
                      <Users size={10} className="text-slate-400 shrink-0" /><span>{session.student_count}</span>
                      {co && co.total_meals > 0 && (
                        <><span className="text-slate-300">·</span><span className="font-medium text-slate-700">{co.total_meals} meals</span></>
                      )}
                    </div>
                  </div>

                  {/* Status badges */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isLateDelivery && (
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-red-100 text-red-700 flex items-center gap-1">
                        <Clock size={9} />Late
                      </span>
                    )}
                    {showOrderStatus && orderCfg && (
                      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${orderCfg.color}`}>{orderCfg.label}</span>
                    )}
                    {!showOrderStatus && (
                      <span className={`text-xs font-semibold px-3 py-1 rounded-full ${cfg.badge}`}>{cfg.label}</span>
                    )}
                  </div>

                  {/* Action buttons */}
                  <div className="flex items-center gap-2 shrink-0" onClick={e => e.stopPropagation()}>
                    {sessionStatus === "no-caterer" && (
                      <button onClick={() => navigate("/caterers")} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-brand border border-brand/30 bg-brand/5 hover:bg-brand/10">
                        Assign <ArrowRight size={10} />
                      </button>
                    )}
                    {sessionStatus === "pending" && !isConfirming && (
                      <button onClick={() => startConfirm(session)} disabled={isSending}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand/90 disabled:opacity-50">
                        {isSending ? <Loader size={10} className="animate-spin" /> : <Send size={10} />} Send
                      </button>
                    )}
                    {sessionStatus === "pending" && isConfirming && (
                      <div className="flex items-center gap-2">
                        <div className="min-w-0 max-w-[200px]">
                          {reviewing === session.id ? (
                            <span className="flex items-center gap-1 text-xs text-slate-500"><Loader size={10} className="animate-spin" /> Reviewing…</span>
                          ) : reviewResults[session.id] ? (
                            reviewResults[session.id]!.issues.length > 0 ? (
                              <span className="flex items-center gap-1 text-xs text-amber-700"><AlertTriangle size={10} className="shrink-0" /><span className="truncate">{reviewResults[session.id]!.issues[0]}</span></span>
                            ) : (
                              <span className="flex items-center gap-1 text-xs text-emerald-700 whitespace-nowrap"><CheckCircle size={10} /> Looks good</span>
                            )
                          ) : (
                            <p className="text-xs text-slate-600 font-medium whitespace-nowrap">Email {session.caterer_name}?</p>
                          )}
                        </div>
                        <button onClick={() => handleSendOrder(session)} disabled={isSending || reviewing === session.id}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand/90 disabled:opacity-50">
                          {isSending ? <Loader size={10} className="animate-spin" /> : "Confirm"}
                        </button>
                        <button onClick={() => setConfirmSend(null)} className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-100"><X size={12} /></button>
                      </div>
                    )}
                    {sessionStatus === "sent" && (
                      <>
                        <button onClick={() => handleResendOrder(session)} disabled={isResending || isMarking} title="Reset and resend email to caterer"
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                          {isResending ? <Loader size={10} className="animate-spin" /> : <RotateCcw size={10} />} Resend
                        </button>
                        <button onClick={() => co && handleMarkDelivered(co.id)} disabled={isMarking || isResending}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50">
                          {isMarking ? <Loader size={10} className="animate-spin" /> : <CheckCircle size={10} />} Delivered
                        </button>
                      </>
                    )}
                    {sessionStatus === "delivered" && (
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 pr-1"><CheckCircle size={13} /> Done</span>
                    )}
                  </div>

                  <ChevronDown size={14} className={`text-slate-300 shrink-0 transition-transform duration-150 ${isExpanded ? "rotate-180" : ""}`} />
                </button>

                {/* Expanded panel */}
                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-4 space-y-3">

                    {/* Alert: unassigned students */}
                    {unassignedCount > 0 && (
                      <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                        <AlertTriangle size={13} className="text-red-500 shrink-0 mt-0.5" />
                        <p className="text-xs text-red-700 font-medium">
                          {unassignedCount} student{unassignedCount !== 1 ? "s" : ""} could not be assigned a safe meal — no compatible menu item found. Add items to the caterer's menu or manually resolve before sending.
                        </p>
                      </div>
                    )}

                    {/* Alert: absence conflicts */}
                    {absentInOrder.length > 0 && (
                      <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        <AlertTriangle size={13} className="text-amber-500 shrink-0 mt-0.5" />
                        <p className="text-xs text-amber-800">
                          <span className="font-semibold">{absentInOrder.map(s => s.name).join(", ")}</span>
                          {absentInOrder.length === 1 ? " is" : " are"} marked absent this week but included in the order.
                          {" "}<button onClick={() => {/* TODO: regenerate */}} className="font-semibold text-amber-900 hover:underline">Regenerate to exclude them.</button>
                        </p>
                      </div>
                    )}

                    {sessionStatus === "no-caterer" && (
                      <p className="text-xs text-slate-600">No caterer assigned — orders can't be sent.{" "}
                        <button onClick={() => navigate("/caterers")} className="text-brand font-semibold hover:underline">Assign one →</button>
                      </p>
                    )}

                    {/* Opted-out count */}
                    {(() => {
                      const optedOut = session.students.filter(st => studentMap.get(st.id)?.optedOutOfCatering);
                      if (optedOut.length === 0) return null;
                      return (
                        <div className="flex items-center gap-2 text-xs text-slate-500 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                          <UtensilsCrossed size={11} className="shrink-0 text-slate-400" />
                          <span>
                            <span className="font-semibold text-slate-700">{optedOut.length}</span>
                            {" "}student{optedOut.length !== 1 ? "s" : ""} excluded — opted out of catering
                            {" "}({optedOut.map(s => s.name).join(", ")})
                          </span>
                        </div>
                      );
                    })()}

                    {/* On-site manager contact */}
                    {session.manager_name && (
                      <div className="flex items-center gap-3 py-2 px-3 rounded-lg bg-slate-50 border border-slate-200">
                        <Users size={12} className="text-slate-400 shrink-0" />
                        <span className="text-xs font-semibold text-slate-700">{session.manager_name}</span>
                        <span className="text-xs text-slate-400">On-site manager</span>
                        {session.manager_phone && (
                          <a href={`tel:${session.manager_phone}`} className="ml-auto flex items-center gap-1 text-xs font-semibold text-brand hover:underline shrink-0">
                            <Phone size={10} />{session.manager_phone}
                          </a>
                        )}
                      </div>
                    )}

                    {/* Pre-send: student selections */}
                    {sessionStatus !== "no-caterer" && mealGroups.length === 0 && (
                      <div>
                        {sessionReqs.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            {session.student_count} students enrolled — no selections yet. Auto-assign will run when you send.
                          </p>
                        ) : (
                          <>
                            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                              Student Selections ({sessionReqs.length} of {session.student_count})
                            </p>
                            <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white">
                              {[...session.students].sort((a, b) => a.name.localeCompare(b.name)).map(student => {
                                const req         = sessionReqs.find(r => r.studentId === student.id);
                                const fullStudent = studentMap.get(student.id);
                                const restrictions = (fullStudent?.dietaryRestrictions ?? []).filter(r => r !== "opted-out-of-catering") as string[];
                                return (
                                  <div key={student.id} className="flex items-center gap-2 px-3 py-1.5">
                                    <span className="text-xs text-slate-700 min-w-0 truncate flex-1">{student.name}</span>
                                    <div className="flex gap-0.5 flex-wrap shrink-0">
                                      {restrictions.map(r => <DietaryTag key={r} tag={r} />)}
                                    </div>
                                    <span className="text-xs shrink-0">
                                      {req
                                        ? <span className="text-slate-600 truncate max-w-[120px]">{req.menuItemName}</span>
                                        : <span className="text-amber-600 italic">Auto-assign</span>
                                      }
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {/* Post-order: meals grouped by meal → students */}
                    {mealGroups.length > 0 && (
                      <>
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Order — Grouped by Meal</p>
                        <div className="rounded-xl border border-slate-200 overflow-hidden bg-white divide-y divide-slate-100">
                          {mealGroups.map(group => (
                            <div key={group.name} className="px-4 py-3">
                              <div className="flex items-center justify-between mb-1.5">
                                <span className="text-sm font-semibold text-slate-800">{group.name}</span>
                                <span className="text-xs font-bold tabular-nums text-slate-400">× {group.students.length}</span>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {group.students.map((s, i) => (
                                  <span key={`${s.id}-${i}`}
                                    className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${absentIds.has(s.id) ? "bg-amber-100 text-amber-800 border border-amber-200" : "bg-slate-100 text-slate-700"}`}
                                  >
                                    {absentIds.has(s.id) && <AlertTriangle size={9} className="shrink-0" />}
                                    {s.name}
                                    {s.restrictions.filter(r => r !== "opted-out-of-catering").map(r => <DietaryTag key={r} tag={r} />)}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                        {co && co.total_cost > 0 && (
                          <p className="text-xs text-slate-500 text-right">Total: <span className="font-semibold text-slate-700">${co.total_cost.toFixed(2)}</span></p>
                        )}
                      </>
                    )}

                    {/* Bottom action row */}
                    <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-slate-100">
                      {sessionStatus === "pending" && (
                        <button onClick={() => handleDuplicateOrder(session)} disabled={isDuplicating}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 transition-colors">
                          {isDuplicating ? <Loader size={11} className="animate-spin" /> : <Copy size={11} />} Duplicate last week
                        </button>
                      )}
                      {order && (
                        <button onClick={() => printOrder(session, order, weekStart, studentMap)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 border border-slate-200 bg-white hover:bg-slate-50 transition-colors">
                          <Printer size={11} /> Print order
                        </button>
                      )}
                      {co && !DONE_STATUSES.has(co.status) && SENT_STATUSES.has(co.status) && (
                        <button onClick={() => handleMarkDelivered(co.id)} disabled={isMarking}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-emerald-700 border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 transition-colors">
                          {isMarking ? <Loader size={11} className="animate-spin" /> : <CheckCircle size={11} />} Confirm delivery
                        </button>
                      )}
                    </div>

                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}

    </div>
  );
}
