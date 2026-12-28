import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { dataService } from "../services/dataService";
import { RESOURCE_SESSIONS, RESOURCE_STUDENTS, RESOURCE_MANAGERS } from "../data/resourceData";
import {
  LogOut, MapPin, Clock, Calendar, Utensils, Users, GraduationCap,
  CheckCircle2, X, Phone, Mail,
  ShieldCheck, ChevronDown, ChevronUp, BookOpen, LayoutDashboard,
  Menu, Truck, PackageCheck, TriangleAlert, Loader, ClipboardCheck,
  UtensilsCrossed, AlertCircle,
} from "lucide-react";

// ─── constants ────────────────────────────────────────────────────────────────
const DAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const SESSION_DAYS = [...new Set(RESOURCE_SESSIONS.map(s => s.day))].sort(
  (a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b)
);

// ─── helpers ──────────────────────────────────────────────────────────────────
function initials(name: string) {
  return name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();
}

function todayName(): string | null {
  const d = new Date().getDay();
  return d >= 1 && d <= 5 ? DAY_ORDER[d - 1] : null;
}

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getThisWeekStart(): string {
  const now = new Date();
  const monday = new Date(now);
  const day = now.getDay();
  monday.setDate(now.getDate() + (day === 0 ? -6 : 1 - day));
  monday.setHours(0, 0, 0, 0);
  return formatDateKey(monday);
}

function getNextWeekStart(): string {
  const now = new Date();
  const monday = new Date(now);
  const daysUntilNextMonday = ((8 - now.getDay()) % 7) || 7;
  monday.setDate(now.getDate() + daysUntilNextMonday);
  monday.setHours(0, 0, 0, 0);
  return formatDateKey(monday);
}

function staffPresentOnDay(day: string) {
  const sessionMgrs = new Set(RESOURCE_SESSIONS.filter(s => s.day === day).map(s => s.managerName));
  const tutors = new Set(RESOURCE_STUDENTS.filter(s => s.sessionDay === day).map(s => s.assignedStaff));
  return RESOURCE_MANAGERS.filter(m => new Set([...sessionMgrs, ...tutors]).has(m.name));
}

// ─── mini components ──────────────────────────────────────────────────────────
function Badge({ children, color = "slate" }: { children: React.ReactNode; color?: "slate" | "red" | "amber" | "emerald" | "blue" | "brand" }) {
  const cls = {
    slate:   "bg-slate-100 text-slate-600 border-slate-200",
    red:     "bg-brand/10 text-brand border-brand/20",
    amber:   "bg-slate-100 text-slate-600 border-slate-300",
    emerald: "bg-brand/10 text-brand border-brand/20",
    blue:    "bg-slate-100 text-slate-600 border-slate-300",
    brand:   "bg-brand/10 text-brand border-brand/20",
  }[color];
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase tracking-wide ${cls}`}>{children}</span>;
}

function SubHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="text-[10px] font-bold text-brand/70 uppercase tracking-widest mb-3 flex items-center gap-2">{children}</h3>;
}

function PageHeading({ children, count, action }: { children: React.ReactNode; count?: number; action?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 mb-5">
      <h2 className="text-sm font-bold text-slate-700">{children}</h2>
      {count !== undefined && (
        <span className="text-xs px-2 py-0.5 bg-white border border-slate-200 text-slate-500 rounded-full font-medium shadow-sm">{count}</span>
      )}
      {action && <div className="ml-auto">{action}</div>}
    </div>
  );
}

function StudentCard({ s, showContact = false }: { s: (typeof RESOURCE_STUDENTS)[0]; showContact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="p-4 flex items-start gap-3">
        <div className="w-9 h-9 rounded-full bg-brand/10 flex items-center justify-center shrink-0 text-xs font-bold text-brand">{initials(s.name)}</div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-semibold text-slate-900 text-sm">{s.name}</p>
            <Badge color="slate">Yr {s.yearLevel}</Badge>
            {s.dietary && <Badge color="slate">{s.dietary}</Badge>}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">{s.school} · {s.sessionDay}s</p>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">{s.subjects}</p>
        </div>
        {showContact && (
          <button onClick={() => setOpen(v => !v)} className="shrink-0 p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 transition-colors">
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
      </div>
      {showContact && open && (
        <div className="border-t border-slate-100 px-4 py-3 bg-slate-50 space-y-1.5 text-xs text-slate-600">
          <p className="flex items-center gap-2"><Mail size={11} className="text-slate-400" /> {s.email}</p>
          <p className="font-medium text-slate-700 mt-1">{s.parentName}</p>
          <p className="flex items-center gap-2"><Phone size={11} className="text-slate-400" /> {s.parentMobile}</p>
          <p className="flex items-center gap-2"><Mail size={11} className="text-slate-400" /> {s.parentEmail}</p>
        </div>
      )}
    </div>
  );
}

// ─── types ────────────────────────────────────────────────────────────────────
type TabId = "dashboard" | "sessions" | "students" | "contacts" | "requests" | "feedback" | "delivery";

const EFFORT_GRADES = ["Excellent", "Very Good", "Satisfactory", "Needs Improvement", "Unsatisfactory"] as const;
type EffortGrade = typeof EFFORT_GRADES[number];

function gradeStyle(grade: string): string {
  if (grade === "Excellent") return "bg-slate-900 text-white";
  if (grade === "Very Good") return "bg-slate-700 text-white";
  if (grade === "Satisfactory") return "bg-slate-100 text-slate-700";
  if (grade === "Needs Improvement") return "bg-slate-100 text-slate-500";
  if (grade === "Unsatisfactory") return "bg-red-100 text-red-700";
  return "bg-slate-100 text-slate-600";
}

const API_BASE = "http://localhost:8001";

// ─── Meal assignments per session ─────────────────────────────────────────────
function SessionMealBreakdown({ schoolName, dayOfWeek }: { schoolName: string; dayOfWeek: string }) {
  const [assignments, setAssignments] = useState<{ name: string; meal: string; dietary: string }[] | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  async function load() {
    if (assignments !== null || loading) return;
    setLoading(true);
    try {
      const [apiSessions, orders, students, schools] = await Promise.all([
        dataService.getSessions(),
        dataService.getOrders(),
        dataService.getStudents(),
        dataService.getSchools(),
      ]);
      const school = schools.find(s => s.name === schoolName);
      const session = school
        ? apiSessions.find(s => s.school === school.id && s.dayOfWeek === dayOfWeek && s.status === "active")
        : undefined;
      if (!session) { setAssignments([]); return; }

      const latestOrder = orders
        .filter(o => o.sessionId === session.id)
        .sort((a, b) => b.weekStartDate.localeCompare(a.weekStartDate))[0];

      if (!latestOrder?.items?.length) { setAssignments([]); return; }

      const result: { name: string; meal: string; dietary: string }[] = [];
      for (const item of latestOrder.items) {
        for (const sid of (item.assignedStudentIds || [])) {
          const stu = students.find(s => s.id === sid);
          result.push({
            name: stu?.name ?? "Unknown student",
            meal: item.menuItemName || "Meal",
            dietary: stu?.dietaryRestrictions?.join(", ") || "",
          });
        }
      }
      setAssignments(result.sort((a, b) => a.name.localeCompare(b.name)));
    } catch {
      setAssignments([]);
    } finally {
      setLoading(false);
    }
  }

  function toggle() {
    setOpen(v => {
      if (!v) load();
      return !v;
    });
  }

  return (
    <div className="px-5 pb-4 border-t border-slate-100 pt-3">
      <button
        onClick={toggle}
        className="flex items-center gap-1.5 text-[10px] font-bold text-brand/70 uppercase tracking-widest hover:text-brand transition-colors w-full text-left"
      >
        <Utensils size={11} />
        Meal Assignments
        {open ? <ChevronUp size={11} className="ml-auto" /> : <ChevronDown size={11} className="ml-auto" />}
      </button>
      {open && (
        <div className="mt-2">
          {loading ? (
            <p className="text-xs text-slate-400 flex items-center gap-1.5">
              <Loader size={11} className="animate-spin" /> Loading…
            </p>
          ) : !assignments?.length ? (
            <p className="text-xs text-slate-400">No meal assignments yet for this session.</p>
          ) : (
            <div className="mt-1.5 divide-y divide-slate-50">
              {assignments.map((a, i) => (
                <div key={i} className="flex items-center gap-2 py-1.5 text-xs">
                  <span className="font-semibold text-slate-800 flex-1 min-w-0 truncate">{a.name}</span>
                  {a.dietary && (
                    <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-full bg-brand/10 text-brand font-semibold">{a.dietary}</span>
                  )}
                  <span className="shrink-0 text-slate-500">{a.meal}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const STATUS_STEPS = ["generated", "sent", "out_for_delivery", "arrived"] as const;
const STATUS_LABELS: Record<string, string> = {
  generated: "Pending", sent: "Sent", out_for_delivery: "Out for Delivery", arrived: "Delivered",
};
// Map intermediate statuses onto the 4-step flow
function normaliseStep(status: string): typeof STATUS_STEPS[number] {
  if (["draft", "generated"].includes(status)) return "generated";
  if (["sent", "confirmed", "preparing"].includes(status)) return "sent";
  if (status === "out_for_delivery") return "out_for_delivery";
  return "arrived";
}

function DeliverySection({ managerName }: { managerName: string }) {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [confirmedData, setConfirmedData] = useState<Record<string, any>>({});
  const [forms, setForms] = useState<Record<string, {
    arrivedOnTime: boolean; itemsCorrect: boolean; missingCount: number;
    qualityIssue: boolean; qualityDescription: string; notes: string;
  }>>({});

  // Manager's sessions from static data — used for ETA calculation
  const mgrSessions = RESOURCE_SESSIONS.filter(s =>
    s.managerName === managerName ||
    RESOURCE_STUDENTS.some(st => st.assignedStaff === managerName && st.school === s.school && st.sessionDay === s.day)
  );
  const todayDay = DAY_ORDER[new Date().getDay() - 1] ?? null;
  const todaySession = todayDay ? mgrSessions.find(s => s.day === todayDay) : null;

  function computeEta(): number | null {
    const t = todaySession?.dinnerTime;
    if (!t) return null;
    const m12 = t.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    let h: number, m: number;
    if (m12) {
      h = parseInt(m12[1], 10); m = parseInt(m12[2], 10);
      if (m12[3].toUpperCase() === "PM" && h !== 12) h += 12;
      if (m12[3].toUpperCase() === "AM" && h === 12) h = 0;
    } else {
      const m24 = t.match(/^(\d{1,2}):(\d{2})$/);
      if (!m24) return null;
      h = parseInt(m24[1], 10); m = parseInt(m24[2], 10);
    }
    const target = new Date(); target.setHours(h, m, 0, 0);
    return Math.round((target.getTime() - Date.now()) / 60000);
  }

  const eta = computeEta();

  function statusLabel(status: string): string {
    if (["arrived", "delivered", "completed"].includes(status)) return "Delivered";
    if (status === "out_for_delivery") return eta !== null && eta > 0 ? `Out for delivery · ${eta} min` : "Out for delivery";
    if (["sent", "confirmed", "preparing"].includes(status)) return "Sent";
    return "Pending";
  }

  function labelColor(status: string): string {
    if (["arrived", "delivered", "completed"].includes(status)) return "bg-emerald-50 text-emerald-700 border-emerald-200";
    if (status === "out_for_delivery") return "bg-brand/10 text-brand border-brand/20";
    if (["sent", "confirmed", "preparing"].includes(status)) return "bg-sky-50 text-sky-700 border-sky-200";
    return "bg-slate-50 text-slate-600 border-slate-200";
  }

  useEffect(() => {
    setLoading(true);
    const thisWeekStr = getThisWeekStart();
    const nextWeekStr = getNextWeekStart();
    fetch(`${API_BASE}/api/orders`)
      .then(r => r.json())
      .then(data => {
        const rawOrders = Array.isArray(data) ? data : (data.orders ?? []);
        const mySchools = new Set(mgrSessions.map(s => s.school.toLowerCase()));
        const active = rawOrders.filter((o: any) =>
          ["sent", "confirmed", "preparing", "out_for_delivery", "arrived"].includes(o.status) &&
          (o.week_start_date === thisWeekStr || o.week_start_date === nextWeekStr) &&
          (o.session ? mySchools.has((o.session as string).toLowerCase()) : false)
        );
        setOrders(active);
        const initial: typeof forms = {};
        active.forEach((o: any) => {
          initial[o.id] = { arrivedOnTime: true, itemsCorrect: true, missingCount: 0, qualityIssue: false, qualityDescription: "", notes: "" };
        });
        setForms(initial);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function setField(orderId: string, key: string, value: unknown) {
    setForms(prev => ({ ...prev, [orderId]: { ...prev[orderId], [key]: value } }));
  }

  async function confirmDelivery(orderId: string) {
    setSubmitting(orderId);
    const payload = forms[orderId] ?? {};
    try {
      await fetch(`${API_BASE}/api/orders/${orderId}/confirm-delivery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setConfirmed(prev => new Set([...prev, orderId]));
      setConfirmedData(prev => ({ ...prev, [orderId]: payload }));
    } catch {
      alert("Failed to confirm delivery. Please try again.");
    } finally {
      setSubmitting(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader className="animate-spin text-brand" size={28} />
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="p-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
          <Truck size={32} className="mx-auto mb-3 text-slate-200" />
          <p className="text-sm font-medium text-slate-500">No orders for this week</p>
          <p className="text-xs text-slate-400 mt-1">Current-week orders will appear here on page load.</p>
        </div>
      </div>
    );
  }

  // aggregate items for display
  function itemSummary(order: any): { name: string; qty: number }[] {
    const map: Record<string, number> = {};
    for (const item of order.items ?? []) {
      const name = item.menu_item_name ?? item.menuItemName ?? "Meal";
      map[name] = (map[name] ?? 0) + (item.quantity ?? 1);
    }
    return Object.entries(map).map(([name, qty]) => ({ name, qty }));
  }

  return (
    <div className="p-6 space-y-4">
      {/* ETA banner */}
      {eta !== null && eta > 0 && orders.some(o => o.status === "out_for_delivery") && (
        <div className="bg-brand/5 border border-brand/20 rounded-2xl px-5 py-4 flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-brand/10 flex items-center justify-center shrink-0">
            <Truck size={18} className="text-brand animate-pulse" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">Delivery on the way</p>
            <p className="text-xs text-brand font-semibold mt-0.5">Arriving in approximately {eta} min</p>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2">
        <Truck size={16} className="text-slate-400" />
        <h2 className="text-sm font-bold text-slate-700 uppercase tracking-widest">Active Deliveries</h2>
        <span className="ml-auto text-xs text-slate-400">{orders.filter(o => !confirmed.has(o.id)).length} pending</span>
      </div>

      {orders.map(order => {
        const done = confirmed.has(order.id);
        const saved = confirmedData[order.id];
        const form = forms[order.id] ?? { arrivedOnTime: true, itemsCorrect: true, missingCount: 0, qualityIssue: false, qualityDescription: "", notes: "" };
        const items = itemSummary(order);
        const stepIdx = STATUS_STEPS.indexOf(normaliseStep(order.status));

        return (
          <div key={order.id} className={`bg-white rounded-2xl border shadow-sm overflow-hidden transition-all ${done ? "border-emerald-200" : "border-slate-200"}`}>
            <div className={`h-1.5 ${done ? "bg-emerald-400" : "bg-brand"}`} />

            <div className="px-5 py-4 space-y-4">
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-900 text-base">{order.session ?? "Session"}</p>
                  <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5">
                    <UtensilsCrossed size={10} />
                    {order.caterer ?? "—"} · {order.total_meals ?? 0} meals
                  </p>
                </div>
                {done ? (
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-full shrink-0">
                    <PackageCheck size={12} /> Confirmed
                  </span>
                ) : (
                  <span className={`flex items-center gap-1.5 text-xs font-semibold border px-2.5 py-1.5 rounded-full shrink-0 ${labelColor(order.status)}`}>
                    {statusLabel(order.status)}
                  </span>
                )}
              </div>

              {/* Status timeline */}
              {!done && (
                <div className="flex items-center gap-0">
                  {STATUS_STEPS.map((step, i) => {
                    const active = i <= stepIdx;
                    const current = i === stepIdx;
                    return (
                      <div key={step} className="flex items-center flex-1 last:flex-none">
                        <div className={`flex flex-col items-center gap-1 ${i < STATUS_STEPS.length - 1 ? "flex-1" : ""}`}>
                          <div className={`w-2.5 h-2.5 rounded-full border-2 transition-all ${active ? "bg-brand border-brand" : "bg-white border-slate-200"} ${current ? "ring-2 ring-brand/30 scale-125" : ""}`} />
                          <span className={`text-[9px] font-medium whitespace-nowrap ${active ? "text-brand" : "text-slate-300"}`}>{STATUS_LABELS[step]}</span>
                        </div>
                        {i < STATUS_STEPS.length - 1 && (
                          <div className={`h-0.5 flex-1 mb-3.5 mx-0.5 ${i < stepIdx ? "bg-brand" : "bg-slate-100"}`} />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Meal items */}
              {items.length > 0 && (
                <div className="bg-slate-50 rounded-xl px-3 py-2.5 space-y-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Order contents</p>
                  {items.map(({ name, qty }) => (
                    <div key={name} className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-700">{name}</span>
                      <span className="text-xs font-semibold text-slate-500 bg-white px-2 py-0.5 rounded-full border border-slate-200">×{qty}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Confirmation form */}
              {!done && (
                <div className="space-y-3 pt-1 border-t border-slate-100">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider pt-1">Delivery check</p>

                  {[
                    { key: "arrivedOnTime", label: "Arrived on time", activeColor: "bg-emerald-500" },
                    { key: "itemsCorrect",  label: "All items correct", activeColor: "bg-emerald-500" },
                  ].map(({ key, label, activeColor }) => (
                    <label key={key} className="flex items-center justify-between gap-3 cursor-pointer select-none">
                      <span className="text-sm text-slate-700">{label}</span>
                      <button
                        onClick={() => setField(order.id, key, !(form as any)[key])}
                        className={`relative w-10 h-5 rounded-full transition-colors ${(form as any)[key] ? activeColor : "bg-slate-200"}`}
                      >
                        <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${(form as any)[key] ? "translate-x-5" : ""}`} />
                      </button>
                    </label>
                  ))}

                  {!form.itemsCorrect && (
                    <label className="flex items-center justify-between gap-3">
                      <span className="text-sm text-slate-700">Missing meals</span>
                      <input
                        type="number" min={0} value={form.missingCount}
                        onChange={e => setField(order.id, "missingCount", Number(e.target.value))}
                        className="w-20 text-center border border-slate-200 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-brand/30"
                      />
                    </label>
                  )}

                  <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                    <span className="text-sm text-slate-700 flex items-center gap-1.5">
                      <TriangleAlert size={13} className="text-amber-500" /> Quality issue?
                    </span>
                    <button
                      onClick={() => setField(order.id, "qualityIssue", !form.qualityIssue)}
                      className={`relative w-10 h-5 rounded-full transition-colors ${form.qualityIssue ? "bg-amber-500" : "bg-slate-200"}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${form.qualityIssue ? "translate-x-5" : ""}`} />
                    </button>
                  </label>

                  {form.qualityIssue && (
                    <div>
                      <label className="text-xs text-amber-700 font-medium block mb-1">Describe the quality issue</label>
                      <textarea
                        rows={2}
                        value={form.qualityDescription}
                        onChange={e => setField(order.id, "qualityDescription", e.target.value)}
                        placeholder="e.g. food arrived cold, incorrect seasoning, packaging damaged…"
                        className="w-full border border-amber-200 bg-amber-50 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300 resize-none"
                      />
                    </div>
                  )}

                  <div>
                    <label className="text-xs text-slate-500 font-medium block mb-1">Additional notes</label>
                    <textarea
                      rows={2}
                      value={form.notes}
                      onChange={e => setField(order.id, "notes", e.target.value)}
                      placeholder="Any other issues or comments for the admin…"
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand/30 resize-none"
                    />
                  </div>

                  <button
                    onClick={() => confirmDelivery(order.id)}
                    disabled={submitting === order.id}
                    className="w-full flex items-center justify-center gap-2 py-2.5 bg-brand text-white rounded-xl text-sm font-semibold hover:bg-brand/90 disabled:opacity-50 transition-colors"
                  >
                    {submitting === order.id ? <Loader size={14} className="animate-spin" /> : <ClipboardCheck size={14} />}
                    Confirm Delivery
                  </button>
                </div>
              )}

              {/* Confirmation summary */}
              {done && saved && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                    <CheckCircle2 size={16} /> Delivery confirmed
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className={`px-2.5 py-1 rounded-full border font-medium ${saved.arrivedOnTime ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-red-50 text-red-700 border-red-200"}`}>
                      {saved.arrivedOnTime ? "On time" : "Late"}
                    </span>
                    <span className={`px-2.5 py-1 rounded-full border font-medium ${saved.itemsCorrect ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-red-50 text-red-700 border-red-200"}`}>
                      {saved.itemsCorrect ? "All items correct" : `${saved.missingCount || "Some"} missing`}
                    </span>
                    {saved.qualityIssue && (
                      <span className="px-2.5 py-1 rounded-full border font-medium bg-amber-50 text-amber-700 border-amber-200 flex items-center gap-1">
                        <AlertCircle size={10} /> Quality flagged
                      </span>
                    )}
                  </div>
                  {saved.qualityDescription && (
                    <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{saved.qualityDescription}</p>
                  )}
                  {saved.notes && (
                    <p className="text-xs text-slate-500 italic">"{saved.notes}"</p>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function FeedbackSection({ managerName, isManager }: { managerName: string; isManager: boolean }) {
  const [feedbacks, setFeedbacks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [filterStudent, setFilterStudent] = useState("");
  const [form, setForm] = useState<{ studentName: string; subject: string; effortGrade: EffortGrade; feedbackText: string }>({
    studentName: "", subject: "", effortGrade: "Satisfactory", feedbackText: "",
  });

  useEffect(() => {
    const params = isManager ? "" : `?staff_name=${encodeURIComponent(managerName)}`;
    fetch(`http://localhost:8001/api/student-feedback${params}`)
      .then(r => r.json())
      .then(d => setFeedbacks(d.feedback || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [managerName, isManager]);

  const myStudents = RESOURCE_STUDENTS.filter(s => s.assignedStaff === managerName);

  const allStudentNames = [...new Set(feedbacks.map(fb => fb.studentName).filter(Boolean))].sort();
  const allTutorNames = [...new Set(feedbacks.map(fb => fb.staffName).filter(Boolean))].sort();
  const [filterTutor, setFilterTutor] = useState("");
  const displayed = feedbacks.filter(fb =>
    (!filterStudent || fb.studentName === filterStudent) &&
    (!filterTutor || fb.staffName === filterTutor)
  );

  async function submitFeedback() {
    if (!form.studentName || !form.subject) return;
    const student = RESOURCE_STUDENTS.find(s => s.name === form.studentName);
    if (!student) return;
    const session = RESOURCE_SESSIONS.find(s => s.school === student.school && s.day === student.sessionDay);
    const now = new Date();
    const monday = new Date(now);
    monday.setDate(now.getDate() - now.getDay() + 1);

    setSubmitting(true);
    try {
      const r = await fetch("http://localhost:8001/api/student-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: student.email,
          staff_name: managerName,
          session_id: session ? `${session.school}-${session.day}` : "unknown",
          week_start_date: monday.toISOString().split("T")[0],
          subject: form.subject,
          effort_grade: form.effortGrade,
          feedback_text: form.feedbackText,
        }),
      });
      if (r.ok) {
        const newFb = await r.json();
        setFeedbacks(prev => [newFb, ...prev]);
        setForm({ studentName: "", subject: "", effortGrade: "Satisfactory", feedbackText: "" });
        setFormOpen(false);
      }
    } catch {}
    setSubmitting(false);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Feedback</h2>
          <p className="text-sm text-slate-500">Effort grades and notes for your students</p>
        </div>
        <button
          onClick={() => setFormOpen(v => !v)}
          className="flex items-center gap-2 px-4 py-2 bg-brand text-white rounded-xl text-sm font-semibold hover:bg-brand-dark transition-colors shrink-0"
        >
          <BookOpen size={14} /> New Entry
        </button>
      </div>

      {/* New entry form */}
      {formOpen && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="h-1 bg-brand" />
          <div className="p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-800">New Feedback Entry</h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Student</label>
                <select
                  value={form.studentName}
                  onChange={e => setForm(f => ({ ...f, studentName: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand/40"
                >
                  <option value="">Select student...</option>
                  {myStudents.map(s => <option key={s.name} value={s.name}>{s.name} — Yr {s.yearLevel}</option>)}
                </select>
                {(() => {
                  const sel = myStudents.find(s => s.name === form.studentName);
                  if (!sel) return null;
                  return (
                    <div className="mt-1.5 px-3 py-2 bg-slate-50 rounded-lg border border-slate-100">
                      <p className="text-xs font-semibold text-slate-700">{sel.name} — Year {sel.yearLevel}</p>
                      <p className="text-xs text-slate-400">{sel.school} · {sel.sessionDay}s</p>
                      {sel.subjects && <p className="text-xs text-slate-400 mt-0.5">{sel.subjects}</p>}
                    </div>
                  );
                })()}
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Subject</label>
                <input
                  value={form.subject}
                  onChange={e => setForm(f => ({ ...f, subject: e.target.value }))}
                  placeholder="e.g. Mathematical Methods"
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand/40"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Effort Grade</label>
              <div className="flex flex-wrap gap-2">
                {EFFORT_GRADES.map(g => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setForm(f => ({ ...f, effortGrade: g }))}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                      form.effortGrade === g
                        ? gradeStyle(g) + " border-transparent ring-2 ring-offset-1 ring-slate-900/20"
                        : "bg-white text-slate-500 border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Notes <span className="font-normal normal-case">(optional)</span></label>
              <textarea
                value={form.feedbackText}
                onChange={e => setForm(f => ({ ...f, feedbackText: e.target.value }))}
                placeholder="Add any observations, areas to focus on, or progress notes..."
                rows={3}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm resize-none focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand/40"
              />
            </div>

            <div className="flex gap-3 justify-end pt-1">
              <button onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm text-slate-500 hover:text-slate-700 transition-colors">
                Cancel
              </button>
              <button
                onClick={submitFeedback}
                disabled={!form.studentName || !form.subject || submitting}
                className="px-4 py-2 bg-brand text-white rounded-lg text-sm font-semibold hover:bg-brand-dark disabled:opacity-40 transition-colors"
              >
                {submitting ? "Saving..." : "Save Feedback"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filters */}
      {!loading && feedbacks.length > 0 && (
        <div className="space-y-2">
          {allStudentNames.length > 1 && (
            <div className="flex flex-wrap gap-2 items-center">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide mr-1">Student</span>
              <button
                onClick={() => setFilterStudent("")}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${!filterStudent ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-500 border-slate-200 hover:border-slate-300"}`}
              >All</button>
              {allStudentNames.map(name => (
                <button
                  key={name}
                  onClick={() => setFilterStudent(name === filterStudent ? "" : name)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${filterStudent === name ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-500 border-slate-200 hover:border-slate-300"}`}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          {isManager && allTutorNames.length > 1 && (
            <div className="flex flex-wrap gap-2 items-center">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide mr-1">Tutor</span>
              <button
                onClick={() => setFilterTutor("")}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${!filterTutor ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-500 border-slate-200 hover:border-slate-300"}`}
              >All</button>
              {allTutorNames.map(name => (
                <button
                  key={name}
                  onClick={() => setFilterTutor(name === filterTutor ? "" : name)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${filterTutor === name ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-500 border-slate-200 hover:border-slate-300"}`}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-400">
          <BookOpen size={20} className="animate-pulse mr-2" /> Loading...
        </div>
      ) : feedbacks.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-slate-200 text-slate-400">
          <BookOpen size={32} className="mx-auto mb-3 opacity-30" />
          <p className="text-sm font-medium text-slate-500">No feedback yet</p>
          <p className="text-xs mt-1">Use "New Entry" to log your first student feedback</p>
        </div>
      ) : displayed.length === 0 ? (
        <div className="text-center py-10 bg-white rounded-2xl border border-slate-200 text-slate-400">
          <p className="text-sm">No entries match the selected filters</p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayed.map((fb: any, i: number) => {
            const student = RESOURCE_STUDENTS.find(s => s.name === fb.studentName);
            return (
              <div key={fb.id || i} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 space-y-3">
                  {/* Student info */}
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{fb.studentName}</p>
                      {student && (
                        <div className="mt-0.5 space-y-0.5">
                          <p className="text-xs text-slate-500">Year {student.yearLevel} · {student.school}</p>
                          {student.subjects && <p className="text-xs text-slate-400">{student.subjects}</p>}
                          {student.dietary && <p className="text-xs text-brand font-medium">{student.dietary}</p>}
                        </div>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 shrink-0">
                      {fb.weekStartDate && new Date(fb.weekStartDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}
                    </p>
                  </div>
                  {/* Feedback detail */}
                  <div className="pt-3 border-t border-slate-100 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-slate-800">{fb.subject}</p>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${gradeStyle(fb.effortGrade)}`}>
                        {fb.effortGrade}
                      </span>
                      {isManager && fb.staffName && (
                        <span className="text-xs text-slate-400 ml-auto">by {fb.staffName}</span>
                      )}
                    </div>
                    {fb.feedbackText && (
                      <p className="text-xs text-slate-500 leading-relaxed">"{fb.feedbackText}"</p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── main component ───────────────────────────────────────────────────────────
export default function StaffPortal() {
  const { auth, logout } = useAuth();
  const navigate = useNavigate();

  // tab + mobile
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [mobileOpen, setMobileOpen] = useState(false);

  const [contactsDay, setContactsDay] = useState(SESSION_DAYS[0] ?? "Tuesday");
  const [contactsFilter, setContactsFilter] = useState<"all" | "student" | "tutor" | "manager">("all");

  useEffect(() => {
    if (auth.role === "none") navigate("/", { replace: true });
    else if (auth.role === "admin") navigate("/dashboard", { replace: true }); // admin stays on dashboard
    else if (auth.role === "student") navigate("/student-portal", { replace: true });
  }, [auth, navigate]);

  if (auth.role !== "staff") return null;

  const { managerName, staffType } = auth;
  const isManager = staffType === "manager";

  // ── data ──────────────────────────────────────────────────────────────────
  const mySessions = RESOURCE_SESSIONS
    .filter(s =>
      s.managerName === managerName ||
      RESOURCE_STUDENTS.some(st => st.assignedStaff === managerName && st.school === s.school && st.sessionDay === s.day)
    )
    .sort((a, b) => DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day));
  const myStudents = RESOURCE_STUDENTS.filter(s => s.assignedStaff === managerName);

  // today
  const today = todayName();
  const todaySessions = today ? mySessions.filter(s => s.day === today) : [];
  const todayStudents = today ? myStudents.filter(s => s.sessionDay === today) : [];
  const allTodaySessions = today ? RESOURCE_SESSIONS.filter(s => s.day === today) : [];
  const staffToday = today ? staffPresentOnDay(today) : [];

  // ── sidebar tabs ──────────────────────────────────────────────────────────
  const tabs: { id: TabId; label: string; icon: React.ElementType; badge?: number }[] = isManager
    ? [
        { id: "dashboard", label: "Today",    icon: LayoutDashboard },
        { id: "sessions",  label: "Sessions", icon: Calendar },
        { id: "students",  label: "Students", icon: GraduationCap },
        { id: "contacts",  label: "Contacts", icon: Users },
        { id: "delivery",  label: "Delivery", icon: Truck },
        { id: "feedback",  label: "Feedback", icon: BookOpen },
      ]
    : [
        { id: "dashboard", label: "Today",    icon: LayoutDashboard },
        { id: "sessions",  label: "Sessions", icon: Calendar },
        { id: "students",  label: "Students", icon: GraduationCap },
        { id: "feedback",  label: "Feedback", icon: BookOpen },
      ];

  // ── session card renderer ─────────────────────────────────────────────────
  const renderSessionCard = (session: typeof mySessions[0], idx: number) => {
    const mySessionStudents = RESOURCE_STUDENTS.filter(s => s.assignedStaff === managerName && s.school === session.school && s.sessionDay === session.day);
    const allAttending = RESOURCE_STUDENTS.filter(s => s.school === session.school && s.sessionDay === session.day);
    const withDietary = mySessionStudents.filter(s => s.dietary);
    const sessionTutors = RESOURCE_MANAGERS.filter(m =>
      m.name !== managerName &&
      RESOURCE_STUDENTS.some(s => s.school === session.school && s.sessionDay === session.day && s.assignedStaff === m.name)
    );
    return (
      <div key={idx} className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="h-1 bg-brand" />
        <div className="px-5 py-4 flex items-start justify-between gap-4">
          <div>
            <h4 className="font-bold text-slate-900">{session.school}</h4>
            <div className="flex flex-wrap items-center gap-2 mt-1.5">
              <Badge color="red">{session.day}</Badge>
              <span className="flex items-center gap-1.5 text-xs text-slate-500"><Clock size={12} className="text-brand/60" /> {session.startTime} – {session.endTime}</span>
              {isManager && (
                <>
                  <span className="flex items-center gap-1.5 text-xs text-slate-500"><Utensils size={12} className="text-brand/60" /> Dinner {session.dinnerTime}</span>
                  <span className="flex items-center gap-1.5 text-xs text-slate-500"><Clock size={12} className="text-brand/60" /> Pickup {session.pickupTime}</span>
                </>
              )}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-2xl font-bold text-brand leading-none">{mySessionStudents.length}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">my students</p>
            {allAttending.length !== mySessionStudents.length && (
              <p className="text-[10px] text-slate-300 mt-0.5">{allAttending.length} total</p>
            )}
          </div>
        </div>
        <div className="px-5 pb-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-4">
          <div className="flex items-start gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-brand/8 flex items-center justify-center shrink-0"><MapPin size={13} className="text-brand/60" /></div>
            <div>
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wide mb-0.5">Location</p>
              <p className="text-sm font-medium text-slate-800">{session.building}</p>
              <p className="text-xs text-slate-400">{session.region}</p>
            </div>
          </div>
          {isManager && (
            <div className="flex items-start gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-brand/8 flex items-center justify-center shrink-0"><Utensils size={13} className="text-brand/60" /></div>
              <div>
                <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wide mb-0.5">Caterer</p>
                <p className="text-sm font-medium text-slate-800">{session.caterer}</p>
                <p className="text-xs text-slate-400">Yrs {session.yearLevels}</p>
              </div>
            </div>
          )}
        </div>
        {mySessionStudents.length > 0 && (
          <div className="px-5 pb-4 border-t border-slate-100 pt-3">
            <p className="text-[10px] font-bold text-brand/70 uppercase tracking-widest mb-2 flex items-center gap-1.5">
              <Users size={11} /> My students
              {withDietary.length > 0 && <span className="ml-1 text-slate-600 normal-case font-normal">· {withDietary.length} dietary</span>}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {mySessionStudents.map(s => (
                <span key={s.email} className={`text-xs px-2.5 py-1 rounded-full border font-medium ${s.dietary ? "bg-slate-100 text-slate-700 border-slate-300" : "bg-slate-50 text-slate-700 border-slate-200"}`}>
                  {s.name}{s.dietary && <span className="opacity-60 ml-1.5">· {s.dietary}</span>}
                </span>
              ))}
            </div>
          </div>
        )}
        {sessionTutors.length > 0 && (
          <div className="px-5 pb-4 border-t border-slate-100 pt-3">
            <p className="text-[10px] font-bold text-brand/70 uppercase tracking-widest mb-2 flex items-center gap-1.5"><GraduationCap size={11} /> Tutors also present</p>
            <div className="flex flex-wrap gap-1.5">
              {sessionTutors.map(t => (
                <span key={t.name} className="text-xs px-2.5 py-1 rounded-full border bg-brand/8 text-brand border-brand/20 font-medium flex items-center gap-1.5">
                  {t.name}
                  {t.mobile && <span className="opacity-60 font-normal flex items-center gap-0.5"><Phone size={9} />{t.mobile}</span>}
                </span>
              ))}
            </div>
          </div>
        )}
        {isManager && (
          <SessionMealBreakdown schoolName={session.school} dayOfWeek={session.day} />
        )}
      </div>
    );
  };

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="flex h-screen overflow-hidden bg-[#f3f1f0]">

      {/* Mobile sidebar overlay */}
      {mobileOpen && <div className="fixed inset-0 bg-black/30 z-40 md:hidden" onClick={() => setMobileOpen(false)} />}

      {/* ── Left sidebar ──────────────────────────────────────────────────── */}
      <aside className={`fixed md:relative z-50 w-56 h-full bg-white border-r border-slate-200 flex flex-col shrink-0 transition-transform duration-200 ${mobileOpen ? "translate-x-0" : "-translate-x-full"} md:translate-x-0`}>
        <div className="h-14 flex items-center gap-3 px-4 border-b border-slate-100 shrink-0">
          <img src="/favicon.svg" alt="Catering" className="w-7 h-7 rounded-lg object-cover" />
          <div>
            <h1 className="text-sm font-bold text-slate-900 leading-tight">Catering</h1>
            <p className="text-[9px] text-slate-400 uppercase tracking-widest font-medium">Staff Portal</p>
          </div>
          <button onClick={() => setMobileOpen(false)} className="ml-auto md:hidden p-1 text-slate-400 hover:text-slate-600"><X size={18} /></button>
        </div>

        <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {tabs.map(({ id, label, icon: Icon, badge }) => (
            <button
              key={id}
              onClick={() => { setActiveTab(id); setMobileOpen(false); }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === id ? "bg-brand text-white shadow-sm" : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"}`}
            >
              <Icon size={16} />
              {label}
              {badge ? (
                <span className={`ml-auto w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center ${activeTab === id ? "bg-white/25 text-white" : "bg-brand text-white"}`}>{badge}</span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-100 shrink-0">
          <div className="flex items-center gap-2.5 px-1">
            <div className="w-8 h-8 rounded-full bg-brand/10 flex items-center justify-center text-xs font-bold text-brand shrink-0">{initials(managerName)}</div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-800 truncate leading-tight">{managerName}</p>
              <p className="text-[10px] text-slate-400">{isManager ? "Manager" : "Tutor"}</p>
            </div>
            <button onClick={() => { logout(); navigate("/"); }} className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors shrink-0" title="Sign out">
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>

      {/* ── Main column ───────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Header */}
        <header className="h-14 bg-white/95 backdrop-blur-sm border-b border-slate-200 flex items-center gap-3 px-4 md:px-6 shrink-0">
          <button onClick={() => setMobileOpen(true)} className="md:hidden p-1.5 text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100"><Menu size={20} /></button>
          <p className="text-sm font-bold text-slate-900 flex-1">
            {tabs.find(t => t.id === activeTab)?.label}
          </p>
        </header>

        {/* Tab content */}
        <main className="flex-1 overflow-y-auto">
          <div className="px-6 py-6 space-y-5">

            {/* ── DASHBOARD ── */}
            {activeTab === "dashboard" && (
              <>
                {/* Date header */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="h-1.5 bg-brand" />
                  <div className="px-6 py-5 flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-brand/10 flex items-center justify-center shrink-0">
                      <Calendar size={22} className="text-brand" />
                    </div>
                    <div className="flex-1">
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Today</p>
                      <p className="text-lg font-bold text-slate-900 mt-0.5">
                        {new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}
                      </p>
                      <p className="text-sm text-slate-400 mt-0.5">
                        {!today ? "Weekend — no sessions scheduled" : todaySessions.length > 0 ? `${todaySessions.length} session${todaySessions.length !== 1 ? "s" : ""} today` : "No sessions for you today"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* My sessions today */}
                {todaySessions.length > 0 && (
                  <div>
                    <PageHeading count={todaySessions.length}>My sessions today</PageHeading>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {todaySessions.map((s, i) => renderSessionCard(s, i))}
                    </div>
                  </div>
                )}

                {/* My students today */}
                {todayStudents.length > 0 && (
                  <div>
                    <PageHeading count={todayStudents.length}>My students today</PageHeading>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      {todayStudents.map(s => (
                        <div key={s.email} className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center gap-3 shadow-sm">
                          <div className="w-9 h-9 rounded-full bg-brand/10 flex items-center justify-center text-xs font-bold text-brand shrink-0">{initials(s.name)}</div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-semibold text-slate-900">{s.name}</p>
                              <Badge color="slate">Yr {s.yearLevel}</Badge>
                              {s.dietary && <Badge color="slate">{s.dietary}</Badge>}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">{s.subjects}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* All sessions today (manager view) */}
                {isManager && allTodaySessions.length > 0 && (
                  <div>
                    <PageHeading count={allTodaySessions.length}>All Catering sessions today</PageHeading>
                    <div className="space-y-2">
                      {allTodaySessions.map((session, i) => {
                        const count = RESOURCE_STUDENTS.filter(s => s.school === session.school && s.sessionDay === session.day).length;
                        const staff = staffPresentOnDay(session.day).filter(m =>
                          m.name === session.managerName ||
                          RESOURCE_STUDENTS.some(s => s.school === session.school && s.sessionDay === session.day && s.assignedStaff === m.name)
                        );
                        return (
                          <div key={i} className="bg-white rounded-xl border border-slate-200 px-5 py-3.5 flex items-center gap-4 shadow-sm">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-semibold text-slate-900">{session.school}</p>
                                <span className="text-xs text-slate-400">{session.startTime} – {session.endTime}</span>
                                <span className="text-xs text-slate-400">· {session.building}</span>
                              </div>
                              <div className="flex items-center gap-3 mt-1">
                                <span className="text-xs text-slate-500">{count} student{count !== 1 ? "s" : ""}</span>
                                <span className="text-xs text-slate-400">· {staff.map(m => m.name).join(", ")}</span>
                              </div>
                            </div>
                            <span className="text-xs text-slate-400 shrink-0">{session.caterer}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Staff present today */}
                {staffToday.length > 0 && (
                  <div>
                    <PageHeading count={staffToday.length}>Staff present today</PageHeading>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {staffToday.map(m => (
                        <div key={m.name} className="bg-white rounded-xl border border-slate-200 px-3 py-2.5 flex items-center gap-3 shadow-sm">
                          <div className="w-8 h-8 rounded-full bg-brand/10 flex items-center justify-center text-xs font-bold text-brand shrink-0">{initials(m.name)}</div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="text-sm font-semibold text-slate-800 truncate">{m.name}</p>
                              {m.staffType === "manager" ? <Badge color="red"><ShieldCheck size={8} /> Mgr</Badge> : <Badge color="slate"><BookOpen size={8} /> Tutor</Badge>}
                            </div>
                            <p className="text-xs text-slate-400 truncate">{m.mobile}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* No activity */}
                {!today && (
                  <div className="text-center py-16 bg-white rounded-2xl border border-slate-200 text-slate-400">
                    <Calendar size={32} className="mx-auto mb-3 opacity-40" />
                    <p className="text-sm">No Catering sessions on weekends — enjoy your break!</p>
                  </div>
                )}
                {today && todaySessions.length === 0 && !isManager && (
                  <div className="bg-white rounded-xl border border-slate-200 px-5 py-4 text-sm text-slate-500 shadow-sm">
                    You have no sessions today. Check your <button onClick={() => setActiveTab("sessions")} className="text-brand font-semibold hover:underline">full schedule</button>.
                  </div>
                )}

              </>
            )}

            {/* ── SESSIONS ─────────────────────────────────────────────── */}
            {activeTab === "sessions" && (
              <>
                <PageHeading count={mySessions.length}>Sessions</PageHeading>
                {mySessions.length === 0 ? (
                  <div className="text-center py-16 bg-white rounded-2xl border border-slate-200 text-slate-400">
                    <Calendar size={32} className="mx-auto mb-3 opacity-40" />
                    <p className="text-sm">No sessions assigned.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {mySessions.map((s, i) => renderSessionCard(s, i))}
                  </div>
                )}
              </>
            )}

            {/* ── STUDENTS ─────────────────────────────────────────────── */}
            {activeTab === "students" && (
              <>
                <PageHeading count={myStudents.length}>Students</PageHeading>
                {myStudents.length === 0 ? (
                  <div className="text-center py-16 bg-white rounded-2xl border border-slate-200 text-slate-400">
                    <GraduationCap size={32} className="mx-auto mb-3 opacity-40" />
                    <p className="text-sm">No students assigned.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {myStudents.map(s => (
                      <div key={s.email} className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                        <div className="h-1 bg-brand" />
                        <div className="px-5 py-4">
                          <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-xl bg-brand/10 flex items-center justify-center shrink-0 text-sm font-bold text-brand">{initials(s.name)}</div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-bold text-slate-900">{s.name}</p>
                                <Badge color="slate">Yr {s.yearLevel}</Badge>
                                {isManager && s.dietary && <Badge color="slate">{s.dietary}</Badge>}
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5">{s.school}</p>
                              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{s.subjects}</p>
                            </div>
                          </div>
                          <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-4">
                            <div>
                              <p className="text-[10px] font-bold text-brand/70 uppercase tracking-widest mb-1.5">Session</p>
                              <p className="text-sm font-medium text-slate-800">{s.sessionDay}s</p>
                              <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1"><Mail size={10} /> {s.email}</p>
                            </div>
                            <div>
                              <p className="text-[10px] font-bold text-brand/70 uppercase tracking-widest mb-1.5">Parent / Guardian</p>
                              <p className="text-sm font-medium text-slate-800">{s.parentName}</p>
                              <p className="text-xs text-slate-400 mt-0.5">{s.parentMobile}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ── CONTACTS (managers) ───────────────────────────────────── */}
            {activeTab === "contacts" && isManager && (
              <>
                <PageHeading>Contacts</PageHeading>
                {(() => {
                  const myDays = [...new Set(mySessions.map(s => s.day))].sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b));
                  const activeDay = myDays.includes(contactsDay) ? contactsDay : (myDays[0] ?? contactsDay);
                  return (
                    <>
                      <div className="flex items-center gap-3 flex-wrap mb-4">
                        <div className="flex gap-1.5 flex-wrap">
                          {myDays.map(d => (
                            <button key={d} onClick={() => setContactsDay(d)} className={`px-4 py-2 rounded-xl text-sm font-medium border transition-all ${activeDay === d ? "bg-brand text-white border-brand shadow-sm" : "bg-white text-slate-600 border-slate-200 hover:border-brand/40 hover:text-brand"}`}>{d}</button>
                          ))}
                        </div>
                        <div className="flex gap-1 ml-auto">
                          {([
                            { v: "all",     label: "All" },
                            { v: "student", label: "Students" },
                            { v: "tutor",   label: "Tutors" },
                            { v: "manager", label: "Managers" },
                          ] as const).map(({ v, label }) => (
                            <button key={v} onClick={() => setContactsFilter(v)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${contactsFilter === v ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-500 border-slate-200 hover:border-slate-300"}`}>
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-3">
                        {mySessions.filter(s => s.day === activeDay).map((session, i) => {
                    const sessionStudents = RESOURCE_STUDENTS.filter(s => s.school === session.school && s.sessionDay === activeDay);
                    const staffPresent = staffPresentOnDay(activeDay).filter(m =>
                      m.name === session.managerName ||
                      RESOURCE_STUDENTS.some(s => s.school === session.school && s.sessionDay === activeDay && s.assignedStaff === m.name)
                    );
                    return (
                      <div key={i} className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                        <div className="h-1 bg-brand" />
                        <div className="px-5 py-4 border-b border-slate-100">
                          <h4 className="font-bold text-slate-900">{session.school}</h4>
                          <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-500">
                            <span className="flex items-center gap-1"><Clock size={11} className="text-brand/50" /> {session.startTime} – {session.endTime}</span>
                            <span className="flex items-center gap-1"><Utensils size={11} className="text-brand/50" /> {session.caterer}</span>
                            <span className="flex items-center gap-1"><MapPin size={11} className="text-brand/50" /> {session.building}</span>
                          </div>
                        </div>
                        <div className="px-5 py-4 space-y-4">
                          {(contactsFilter === "all" || contactsFilter === "student") && (
                          <div>
                            <SubHeading><Users size={11} /> Students ({sessionStudents.length})</SubHeading>
                            <div className="space-y-2">{sessionStudents.map(s => <StudentCard key={s.email} s={s} showContact />)}</div>
                          </div>
                          )}
                          <div>
                            {(() => {
                              const filtered = contactsFilter === "student" ? [] : contactsFilter === "all" ? staffPresent : staffPresent.filter(m => contactsFilter === "tutor" ? m.staffType !== "manager" : m.staffType === "manager");
                              if (contactsFilter === "student") return null;
                              return (
                            <>
                            <SubHeading><GraduationCap size={11} /> Staff present ({filtered.length})</SubHeading>
                            <div className="space-y-2">
                              {filtered.map(m => (
                                <div key={m.name} className="flex items-center gap-3 px-3 py-2.5 bg-slate-50 rounded-xl border border-slate-200">
                                  <div className="w-8 h-8 rounded-full bg-brand/10 flex items-center justify-center shrink-0 text-xs font-bold text-brand">{initials(m.name)}</div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                      <p className="text-sm font-semibold text-slate-800">{m.name}</p>
                                      {m.staffType === "manager" ? <Badge color="red"><ShieldCheck size={8} /> Manager</Badge> : <Badge color="slate"><BookOpen size={8} /> Tutor</Badge>}
                                    </div>
                                    <p className="text-xs text-slate-400">{m.email}</p>
                                  </div>
                                  <p className="text-xs font-medium text-slate-600 shrink-0">{m.mobile}</p>
                                </div>
                              ))}
                            </div>
                            </>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                        {mySessions.filter(s => s.day === activeDay).length === 0 && (
                          <div className="text-center py-16 bg-white rounded-2xl border border-slate-200 text-slate-400">
                            <Calendar size={32} className="mx-auto mb-3 opacity-40" />
                            <p className="text-sm">No sessions on {activeDay}.</p>
                          </div>
                        )}
                      </div>
                    </>
                  );
                })()}
              </>
            )}

            {activeTab === "delivery" && <DeliverySection managerName={managerName} />}
            {activeTab === "feedback" && <FeedbackSection managerName={managerName} isManager={isManager} />}

          </div>
        </main>
      </div>

    </div>
  );
}
