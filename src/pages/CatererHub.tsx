import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  RefreshCw, Loader, ChefHat, Plus, Star,
  TrendingUp, TrendingDown, Minus, AlertTriangle,
  Phone, CheckCircle, X, Users, Mail, ArrowRight, MapPin,
} from "lucide-react";
import { dataService } from "../services/dataService";
import { useToast } from "../components/ui/Toast";
import { useAI } from "../hooks/useAI";
import type { Caterer } from "../types";

const API_BASE = "http://localhost:8001";

interface SessionWorkflow {
  id: string;
  school: string;
  day_of_week: string;
  student_count: number;
  caterer_id: string | null;
  caterer_name: string | null;
  caterer_email: string | null;
  minimum_required: number;
  workflow_status: "active" | "unassigned" | "shortfall";
  current_week_meals: number;
  current_order: {
    id: string;
    status: string;
    total_meals: number;
    total_cost: number;
    sent_at: string | null;
  } | null;
}

interface CatererQuality {
  id: string;
  avgRating: number;
  ratingCount: number;
  trend: "improving" | "stable" | "declining";
  alert: boolean;
}

const SENT_STATUSES = new Set(["sent","confirmed","preparing","out_for_delivery","arrived","delivered","completed"]);
const DAY_ORDER = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];

const TAG_STYLE: Record<string, string> = {
  "gluten-free": "bg-amber-50 text-amber-700 border-amber-200",
  "dairy-free":  "bg-sky-50 text-sky-700 border-sky-200",
  "nut-free":    "bg-emerald-50 text-emerald-700 border-emerald-200",
  "halal":       "bg-teal-50 text-teal-700 border-teal-200",
  "VO":          "bg-violet-50 text-violet-700 border-violet-200",
  "vegetarian":  "bg-green-50 text-green-700 border-green-200",
  "vegan":       "bg-green-50 text-green-700 border-green-200",
};
const TAG_LABEL: Record<string, string> = {
  "gluten-free": "GF", "dairy-free": "DF", "nut-free": "NF",
  "halal": "Halal", "VO": "VO", "vegetarian": "Veg", "vegan": "Vegan",
};
function DTag({ tag }: { tag: string }) {
  return (
    <span className={`text-xs px-2 py-0.5 rounded font-bold border ${TAG_STYLE[tag] ?? "bg-slate-50 text-slate-500 border-slate-200"}`}>
      {TAG_LABEL[tag] ?? tag}
    </span>
  );
}

const fmt = (v: number) =>
  v.toLocaleString("en-AU", { style: "currency", currency: "AUD", minimumFractionDigits: v % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });

function StarRow({ rating, size = 12 }: { rating: number; size?: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1,2,3,4,5].map(s => (
        <Star
          key={s}
          size={size}
          className={s <= Math.round(rating) ? "text-amber-400 fill-amber-400" : "text-slate-200 fill-slate-200"}
        />
      ))}
    </div>
  );
}

export default function CatererHub() {
  const navigate = useNavigate();
  const { toast } = useToast();

  const [sessions, setSessions]   = useState<SessionWorkflow[]>([]);
  const [caterers, setCaterers]   = useState<Caterer[]>([]);
  const [quality, setQuality]     = useState<CatererQuality[]>([]);
  const [loading, setLoading]     = useState(true);

  const [assigning, setAssigning]       = useState<string | null>(null);
  const [assignCaterer, setAssignCaterer] = useState("");
  const [saving, setSaving]             = useState(false);

  const [addOpen, setAddOpen]   = useState(false);
  const [addSaving, setAddSaving] = useState(false);
  const [addForm, setAddForm]   = useState({
    name: "", email: "", phone: "", contactPerson: "", costPerItem: "", deliveryCost: "",
  });

  const { suggestCaterer, hasKey, settings } = useAI();
  const [suggestingFor, setSuggestingFor]    = useState<string | null>(null);
  const [suggestions, setSuggestions]        = useState<Record<string, { caterer_id: string | null; caterer_name: string; reason: string; ai: boolean } | null>>({});
  const [seeding, setSeeding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sessRes, cats, qual] = await Promise.all([
        fetch(`${API_BASE}/api/sessions/workflow`).then(r => r.json()),
        dataService.getCaterers(),
        fetch(`${API_BASE}/api/caterer-quality`).then(r => r.json()),
      ]);
      setSessions(sessRes.sessions || []);
      // Deduplicate caterers by name (keep the one with most menu items)
      const seen = new Map<string, Caterer>();
      for (const c of cats) {
        const key = c.name.trim().toLowerCase();
        const ex = seen.get(key);
        if (!ex || c.menuItems.length > ex.menuItems.length) seen.set(key, c);
      }
      setCaterers(Array.from(seen.values()));
      setQuality(qual.caterers || []);
    } catch {
      toast("error", "Failed to load caterer data");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const qualityFor = (id: string) => quality.find(q => q.id === id);

  async function assign(sessionId: string) {
    if (!assignCaterer) return;
    setSaving(true);
    try {
      await fetch(`${API_BASE}/api/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caterer_id: assignCaterer }),
      });
      setAssigning(null);
      setAssignCaterer("");
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function handleSuggest(sessionId: string) {
    setSuggestingFor(sessionId);
    try {
      const result = await suggestCaterer(sessionId);
      if (result) setSuggestions(prev => ({ ...prev, [sessionId]: result }));
    } finally {
      setSuggestingFor(null);
    }
  }

  async function seedMenus() {
    setSeeding(true);
    try {
      const res = await fetch(`${API_BASE}/api/seed/resource-data`, { method: "POST" });
      const data = await res.json();
      toast("success", `Menus seeded — ${data.seeded?.menu_items ?? 0} items loaded`);
      await load();
    } catch {
      toast("error", "Failed to seed menus");
    } finally {
      setSeeding(false);
    }
  }

  async function handleAddCaterer() {
    if (!addForm.name.trim()) { toast("error", "Caterer name is required"); return; }
    setAddSaving(true);
    try {
      await dataService.addCaterer({
        ...addForm,
        qualityRating: 0,
        costPerItem: parseFloat(addForm.costPerItem) || 0,
        deliveryCost: parseFloat(addForm.deliveryCost) || 0,
        minimumOrderQuantity: 0,
        notes: "",
        address: "",
      } as any);
      toast("success", "Caterer added");
      setAddOpen(false);
      setAddForm({ name: "", email: "", phone: "", contactPerson: "", costPerItem: "", deliveryCost: "" });
      await load();
    } catch {
      toast("error", "Failed to add caterer");
    } finally {
      setAddSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader className="animate-spin text-brand" size={32} />
      </div>
    );
  }

  const activeCaterers  = caterers.filter(c => !c.archived);
  const unassigned      = sessions.filter(s => s.workflow_status === "unassigned");
  const coveredCount    = sessions.filter(s => s.caterer_id).length;
  const sentCount       = sessions.filter(s => s.current_order && SENT_STATUSES.has(s.current_order.status)).length;
  const ratedQ          = quality.filter(q => q.ratingCount > 0);
  const avgRating       = ratedQ.length > 0 ? ratedQ.reduce((s, q) => s + q.avgRating, 0) / ratedQ.length : 0;

  // Group sessions by caterer
  const sessionsByCaterer = new Map<string, SessionWorkflow[]>();
  for (const s of sessions) {
    if (!s.caterer_id) continue;
    if (!sessionsByCaterer.has(s.caterer_id)) sessionsByCaterer.set(s.caterer_id, []);
    sessionsByCaterer.get(s.caterer_id)!.push(s);
  }
  for (const [, slist] of sessionsByCaterer) {
    slist.sort((a, b) => DAY_ORDER.indexOf(a.day_of_week) - DAY_ORDER.indexOf(b.day_of_week));
  }

  const activeCaterersWithSessions    = activeCaterers.filter(c => sessionsByCaterer.has(c.id));
  const activeCaterersWithoutSessions = activeCaterers.filter(c => !sessionsByCaterer.has(c.id));

  return (
    <>
    <div className="px-5 py-5 space-y-5 max-w-5xl mx-auto">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-1 h-8 rounded-full bg-brand" />
          <div>
            <h2 className="text-xl font-bold text-slate-900">Caterers</h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {activeCaterers.length} active · {coveredCount}/{sessions.length} sessions covered · send orders from the{" "}
              <button onClick={() => navigate("/meals")} className="text-brand font-semibold hover:underline">
                Orders
              </button>{" "}page
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 border border-slate-200 hover:bg-slate-50 transition-colors"
          >
            <RefreshCw size={12} /> Refresh
          </button>
          <button
            onClick={seedMenus}
            disabled={seeding}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 transition-colors"
            title="Reset all caterer menus to official data from resource files"
          >
            {seeding ? <Loader size={12} className="animate-spin" /> : <RefreshCw size={12} />}
            Seed Menus
          </button>
          <button
            onClick={() => setAddOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-brand hover:bg-brand/90 transition-colors"
          >
            <Plus size={12} /> Add Caterer
          </button>
        </div>
      </div>

      {/* Stats strip */}
      <div className="grid grid-cols-4 gap-3">
        {[
          {
            label: "Active Caterers",
            value: activeCaterers.length,
            icon: ChefHat,
            iconCls: "bg-brand/10 text-brand",
          },
          {
            label: "Sessions Covered",
            value: `${coveredCount}/${sessions.length}`,
            icon: CheckCircle,
            iconCls: coveredCount === sessions.length ? "bg-emerald-50 text-emerald-600" : "bg-brand/10 text-brand",
          },
          {
            label: "Orders Sent",
            value: `${sentCount}/${coveredCount || 1}`,
            icon: CheckCircle,
            iconCls: sentCount === coveredCount && coveredCount > 0 ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600",
          },
          {
            label: "Avg Rating",
            value: avgRating > 0 ? avgRating.toFixed(1) : "—",
            icon: Star,
            iconCls: "bg-amber-50 text-amber-500",
          },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${s.iconCls}`}>
              <s.icon size={16} />
            </div>
            <div>
              <p className="text-2xl font-black text-slate-900 leading-none">{s.value}</p>
              <p className="text-sm text-slate-500 mt-1 font-medium">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Unassigned sessions alert */}
      {unassigned.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle size={14} className="text-amber-600 shrink-0" />
            <p className="text-sm font-bold text-amber-800">
              {unassigned.length} session{unassigned.length !== 1 ? "s" : ""} need a caterer
            </p>
          </div>
          <div className="space-y-2">
            {unassigned.map(s => (
              <div key={s.id} className="flex items-center gap-3 flex-wrap">
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-semibold text-slate-800">{s.school}</span>
                  <span className="mx-1.5 text-slate-400">·</span>
                  <span className="text-sm text-slate-500">{s.day_of_week}</span>
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span className="text-xs text-slate-400 inline-flex items-center gap-0.5">
                    <Users size={10} className="inline" /> {s.student_count}
                  </span>
                </div>
                {assigning === s.id ? (
                  <div className="flex items-center gap-2">
                    <select
                      value={assignCaterer}
                      onChange={e => setAssignCaterer(e.target.value)}
                      className="text-sm border border-slate-200 rounded-lg px-2 py-1.5 focus:ring-2 focus:ring-brand/30 focus:outline-none bg-white"
                    >
                      <option value="">Select caterer…</option>
                      {activeCaterers.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                    <button
                      onClick={() => assign(s.id)}
                      disabled={!assignCaterer || saving}
                      className="px-3 py-1.5 rounded-lg bg-brand text-white text-xs font-semibold disabled:opacity-40 hover:bg-brand/90 transition-colors"
                    >
                      {saving ? <Loader size={11} className="animate-spin inline" /> : "Assign"}
                    </button>
                    <button
                      onClick={() => { setAssigning(null); setAssignCaterer(""); }}
                      className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 shrink-0">
                    {suggestions[s.id] ? (
                      <>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-800">{suggestions[s.id]!.caterer_name}</p>
                          {suggestions[s.id]!.ai && suggestions[s.id]!.reason && (
                            <p className="text-xs text-slate-400 truncate max-w-[130px]">{suggestions[s.id]!.reason}</p>
                          )}
                        </div>
                        <button
                          onClick={() => {
                            const catId = suggestions[s.id]!.caterer_id;
                            setAssigning(s.id);
                            setAssignCaterer(catId ?? "");
                            setSuggestions(prev => { const n = {...prev}; delete n[s.id]; return n; });
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-brand text-white text-xs font-semibold hover:bg-brand/90 transition-colors"
                        >
                          Accept
                        </button>
                        <button
                          onClick={() => setSuggestions(prev => { const n = {...prev}; delete n[s.id]; return n; })}
                          className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-amber-100"
                        >
                          <X size={12} />
                        </button>
                      </>
                    ) : (
                      <>
                        {hasKey && settings.suggestCaterers && (
                          <button
                            onClick={() => handleSuggest(s.id)}
                            disabled={suggestingFor === s.id}
                            className="px-3 py-1.5 rounded-lg border border-brand/30 bg-brand/5 text-brand text-xs font-semibold hover:bg-brand/10 disabled:opacity-50 transition-colors flex items-center gap-1"
                          >
                            {suggestingFor === s.id ? <Loader size={10} className="animate-spin" /> : "AI Suggest"}
                          </button>
                        )}
                        <button
                          onClick={() => { setAssigning(s.id); setAssignCaterer(""); }}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors"
                        >
                          Assign Caterer
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {activeCaterersWithSessions.length === 0 && unassigned.length === 0 && activeCaterersWithoutSessions.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center shadow-sm">
          <ChefHat size={28} className="mx-auto mb-3 text-slate-200" />
          <p className="text-sm font-semibold text-slate-500">No caterers yet</p>
          <p className="text-xs text-slate-400 mt-1 mb-5">Add a caterer to get started with meal ordering.</p>
          <button
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand/90 transition-colors"
          >
            <Plus size={14} /> Add Caterer
          </button>
        </div>
      )}

      {/* Active caterer cards */}
      {activeCaterersWithSessions.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {activeCaterersWithSessions.map(c => {
            const q        = qualityFor(c.id);
            const cSessions = sessionsByCaterer.get(c.id) || [];
            const allSent  = cSessions.every(s => s.current_order && SENT_STATUSES.has(s.current_order.status));
            const anySent  = cSessions.some(s => s.current_order && SENT_STATUSES.has(s.current_order.status));
            const hasAlert = q?.alert;

            const accentColor = hasAlert
              ? "bg-red-400"
              : allSent
              ? "bg-emerald-400"
              : anySent
              ? "bg-amber-400"
              : "bg-brand";

            return (
              <div
                key={c.id}
                className={`bg-white rounded-2xl border shadow-sm overflow-hidden ${hasAlert ? "border-red-200" : "border-slate-200"}`}
              >
                {/* Status accent */}
                <div className={`h-1.5 ${accentColor}`} />

                <div className="p-5 space-y-4">
                  {/* Header: name + quality */}
                  <div className="flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-lg font-bold text-slate-900 truncate">{c.name}</h3>
                        {hasAlert && <AlertTriangle size={13} className="text-red-500 shrink-0" />}
                      </div>
                      {c.contactPerson && (
                        <p className="text-sm text-slate-500 mt-0.5">{c.contactPerson}</p>
                      )}
                    </div>

                    {/* Rating block */}
                    <div className="shrink-0 text-right">
                      {q && q.ratingCount > 0 ? (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 justify-end">
                            <StarRow rating={q.avgRating} size={11} />
                            <span className="text-sm font-bold text-slate-800">{q.avgRating}</span>
                          </div>
                          <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full border ${
                            q.trend === "improving"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : q.trend === "declining"
                              ? "bg-red-50 text-red-700 border-red-200"
                              : "bg-slate-50 text-slate-500 border-slate-200"
                          }`}>
                            {q.trend === "improving"
                              ? <TrendingUp size={8} />
                              : q.trend === "declining"
                              ? <TrendingDown size={8} />
                              : <Minus size={8} />}
                            {q.trend === "improving" ? "Rising" : q.trend === "declining" ? "Falling" : "Stable"}
                          </span>
                          <p className="text-sm text-slate-400">{q.ratingCount} review{q.ratingCount !== 1 ? "s" : ""}</p>
                        </div>
                      ) : (
                        <span className="text-sm text-slate-400 italic">No ratings yet</span>
                      )}
                    </div>
                  </div>

                  {/* Contact row */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {c.email ? (
                      <a
                        href={`mailto:${c.email}`}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-600 hover:bg-slate-100 hover:border-slate-300 transition-colors min-w-0"
                      >
                        <Mail size={11} className="text-slate-400 shrink-0" />
                        <span className="truncate max-w-[200px]">{c.email}</span>
                      </a>
                    ) : (
                      <span className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-100 text-xs text-red-600">
                        <Mail size={11} className="shrink-0" /> No email
                      </span>
                    )}
                    {c.phone && (
                      <a
                        href={`tel:${c.phone}`}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-600 hover:bg-slate-100 hover:border-slate-300 transition-colors shrink-0"
                      >
                        <Phone size={11} className="text-slate-400" /> {c.phone}
                      </a>
                    )}
                    {c.costPerItem > 0 && (
                      <span className="ml-auto text-sm font-semibold text-slate-500 shrink-0">
                        {fmt(c.costPerItem)} / meal
                      </span>
                    )}
                  </div>

                  {/* Sessions this week */}
                  <div>
                    <p className="text-sm font-semibold text-slate-500 mb-2">
                      Sessions this week
                    </p>
                    <div className="rounded-xl border border-slate-100 divide-y divide-slate-100 overflow-hidden">
                      {cSessions.map(s => {
                        const ord    = s.current_order;
                        const isSent = ord && SENT_STATUSES.has(ord.status);
                        return (
                          <div key={s.id} className="flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50/50 transition-colors">
                            <div className={`w-2 h-2 rounded-full shrink-0 ${isSent ? "bg-emerald-400" : "bg-slate-200"}`} />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold text-slate-800 truncate">{s.school}</p>
                              <p className="text-sm text-slate-500 mt-0.5">
                                {s.day_of_week}
                                <span className="mx-1 text-slate-300">·</span>
                                <Users size={9} className="inline" /> {s.student_count}
                                {ord && ord.total_meals > 0 && (
                                  <><span className="mx-1 text-slate-300">·</span>{ord.total_meals} meals</>
                                )}
                              </p>
                            </div>
                            {isSent ? (
                              <span className="flex items-center gap-1 text-sm font-semibold text-emerald-600 shrink-0">
                                <CheckCircle size={10} /> Sent
                              </span>
                            ) : (
                              <span className="text-sm text-slate-400 italic shrink-0">Pending</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Menu items */}
                  {c.menuItems.length > 0 && (
                    <div>
                      <p className="text-sm font-semibold text-slate-500 mb-2">Menu</p>
                      <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
                        {c.menuItems.map(item => (
                          <div
                            key={item.id}
                            className={`flex items-start gap-2 px-2.5 py-1.5 rounded-lg border ${item.available ? "bg-white border-slate-100" : "bg-slate-50 border-slate-100 opacity-50"}`}
                          >
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-slate-800 leading-snug truncate">{item.name}</p>
                              <div className="flex flex-wrap gap-0.5 mt-0.5">
                                {item.dietaryTags.map(t => <DTag key={t} tag={t} />)}
                              </div>
                            </div>
                            <span className="text-sm font-semibold text-slate-400 shrink-0 mt-0.5">{fmt(item.estimatedCost)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Footer */}
                  <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                    <span className="text-sm text-slate-500">
                      {c.menuItems.filter(m => m.available).length}/{c.menuItems.length} available
                      {c.deliveryCost > 0 && ` · ${fmt(c.deliveryCost)} delivery`}
                    </span>
                    <button
                      onClick={() => navigate(`/caterers/${c.id}`)}
                      className="flex items-center gap-1 text-sm text-brand font-semibold hover:text-brand/80 transition-colors"
                    >
                      Full profile <ArrowRight size={11} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Bench — caterers not active this week */}
      {activeCaterersWithoutSessions.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <p className="text-sm font-semibold text-slate-400 uppercase tracking-widest whitespace-nowrap">
              Not active this week
            </p>
            <div className="flex-1 h-px bg-slate-100" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeCaterersWithoutSessions.map(c => {
              const q = qualityFor(c.id);
              const hasAlert = q?.alert;
              return (
                <div
                  key={c.id}
                  className={`bg-white rounded-xl border p-4 flex items-center gap-3 shadow-sm ${hasAlert ? "border-red-200" : "border-slate-200"}`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-base font-semibold text-slate-700 truncate">{c.name}</p>
                      {hasAlert && <AlertTriangle size={11} className="text-red-400 shrink-0" />}
                    </div>
                    {q && q.ratingCount > 0 ? (
                      <div className="flex items-center gap-1.5 mt-1">
                        <StarRow rating={q.avgRating} size={10} />
                        <span className="text-sm text-slate-500 font-medium">{q.avgRating}</span>
                      </div>
                    ) : (
                      <p className="text-sm text-slate-400 mt-0.5 italic">No ratings</p>
                    )}
                  </div>
                  <button
                    onClick={() => navigate(`/caterers/${c.id}`)}
                    className="text-xs text-brand font-semibold hover:text-brand/80 shrink-0 flex items-center gap-1"
                  >
                    View <ArrowRight size={10} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

    </div>

    {/* Add Caterer Modal */}
    {addOpen && (
      <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
          {/* Modal header */}
          <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-brand/10 flex items-center justify-center">
                <ChefHat size={17} className="text-brand" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">Add Caterer</h3>
            </div>
            <button onClick={() => setAddOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors">
              <X size={16} />
            </button>
          </div>

          <div className="px-6 py-5 space-y-4">
            {/* Name */}
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1.5">
                Business Name <span className="text-red-500">*</span>
              </label>
              <input
                value={addForm.name}
                onChange={e => setAddForm(f => ({ ...f, name: e.target.value }))}
                autoFocus
                placeholder="e.g. Fresh Feast Co."
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none transition-shadow"
              />
            </div>

            {/* Contact person */}
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1.5">Contact Person</label>
              <input
                value={addForm.contactPerson}
                onChange={e => setAddForm(f => ({ ...f, contactPerson: e.target.value }))}
                placeholder="e.g. Jane Smith"
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none transition-shadow"
              />
            </div>

            {/* Email + Phone */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1.5">
                  <Mail size={10} className="inline mr-1" />Email
                </label>
                <input
                  type="email"
                  value={addForm.email}
                  onChange={e => setAddForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="orders@caterer.com"
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none transition-shadow"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1.5">
                  <Phone size={10} className="inline mr-1" />Phone
                </label>
                <input
                  type="tel"
                  value={addForm.phone}
                  onChange={e => setAddForm(f => ({ ...f, phone: e.target.value }))}
                  placeholder="0400 000 000"
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none transition-shadow"
                />
              </div>
            </div>

            {/* Costs */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1.5">Cost per meal ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.50"
                  value={addForm.costPerItem}
                  onChange={e => setAddForm(f => ({ ...f, costPerItem: e.target.value }))}
                  placeholder="0.00"
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none transition-shadow"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1.5">Delivery cost ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.50"
                  value={addForm.deliveryCost}
                  onChange={e => setAddForm(f => ({ ...f, deliveryCost: e.target.value }))}
                  placeholder="0.00"
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none transition-shadow"
                />
              </div>
            </div>

            {/* No email warning */}
            {!addForm.email.trim() && (
              <div className="flex items-start gap-2 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2.5">
                <AlertTriangle size={12} className="text-amber-500 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-700">
                  Without an email address, orders can't be sent to this caterer automatically.
                </p>
              </div>
            )}
          </div>

          {/* Modal footer */}
          <div className="px-6 py-4 border-t border-slate-100 flex gap-2">
            <button
              onClick={() => setAddOpen(false)}
              className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleAddCaterer}
              disabled={addSaving || !addForm.name.trim()}
              className="flex-1 py-2.5 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand/90 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
            >
              {addSaving && <Loader size={14} className="animate-spin" />}
              Add Caterer
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
