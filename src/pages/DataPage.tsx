import { useState, useEffect } from "react";
import { dataService } from "../services/dataService";
import { Database, School, Users, ChefHat, Calendar, ShoppingCart, FileText, RefreshCw, Search } from "lucide-react";
import type { School as SchoolType, Student, Caterer, Session, Order, MealRequest } from "../types";

type Tab = "schools" | "students" | "caterers" | "sessions" | "orders" | "requests";

const TABS: { key: Tab; label: string; icon: React.ElementType }[] = [
  { key: "schools",   label: "Schools",   icon: School       },
  { key: "students",  label: "Students",  icon: Users        },
  { key: "caterers",  label: "Caterers",  icon: ChefHat      },
  { key: "sessions",  label: "Sessions",  icon: Calendar     },
  { key: "orders",    label: "Orders",    icon: ShoppingCart },
  { key: "requests",  label: "Requests",  icon: FileText     },
];

const STATUS_COLORS: Record<string, string> = {
  active: "bg-emerald-100 text-emerald-700",
  inactive: "bg-slate-100 text-slate-500",
  draft: "bg-slate-100 text-slate-600",
  generated: "bg-blue-100 text-blue-700",
  sent: "bg-violet-100 text-violet-700",
  confirmed: "bg-teal-100 text-teal-700",
  preparing: "bg-amber-100 text-amber-700",
  out_for_delivery: "bg-orange-100 text-orange-700",
  arrived: "bg-sky-100 text-sky-700",
  delivered: "bg-emerald-100 text-emerald-700",
  completed: "bg-emerald-100 text-emerald-700",
  cancelled: "bg-red-100 text-red-600",
  pending: "bg-amber-100 text-amber-700",
  approved: "bg-emerald-100 text-emerald-700",
  rejected: "bg-red-100 text-red-600",
};

function Badge({ value }: { value: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_COLORS[value] ?? "bg-slate-100 text-slate-600"}`}>
      {value.replace(/_/g, " ")}
    </span>
  );
}

function Tag({ label, color = "bg-slate-100 text-slate-600" }: { label: string; color?: string }) {
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium mr-1 mb-0.5 ${color}`}>
      {label}
    </span>
  );
}

function dietTagColor(tag: string) {
  const t = tag.toLowerCase();
  if (t === "gluten-free" || t === "gf") return "bg-amber-100 text-amber-700";
  if (t === "dairy-free" || t === "df") return "bg-sky-100 text-sky-700";
  if (t === "nut-free" || t === "nf") return "bg-emerald-100 text-emerald-700";
  if (t === "vo" || t === "vegetarian" || t === "vegan") return "bg-violet-100 text-violet-700";
  if (t === "halal") return "bg-teal-100 text-teal-700";
  return "bg-slate-100 text-slate-600";
}

function EmptyRow({ cols }: { cols: number }) {
  return (
    <tr>
      <td colSpan={cols} className="px-4 py-10 text-center text-slate-400 text-sm italic">
        No records found
      </td>
    </tr>
  );
}

export default function DataPage() {
  const [tab, setTab] = useState<Tab>("schools");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [schools,   setSchools]   = useState<SchoolType[]>([]);
  const [students,  setStudents]  = useState<Student[]>([]);
  const [caterers,  setCaterers]  = useState<Caterer[]>([]);
  const [sessions,  setSessions]  = useState<Session[]>([]);
  const [orders,    setOrders]    = useState<Order[]>([]);
  const [requests,  setRequests]  = useState<MealRequest[]>([]);

  async function load() {
    setLoading(true);
    try {
      const [sc, st, ca, se, or, rq] = await Promise.all([
        dataService.getSchools(),
        dataService.getStudents(),
        dataService.getCaterers(),
        dataService.getSessions(),
        dataService.getOrders(),
        dataService.getMealRequests(),
      ]);
      setSchools(sc);
      setStudents(st);
      setCaterers(ca);
      setSessions(se);
      setOrders(or);
      setRequests(rq);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const q = search.toLowerCase();

  const filteredSchools  = schools.filter(s =>
    !s.archived && (s.name.toLowerCase().includes(q) || s.address?.toLowerCase().includes(q) || s.suburb?.toLowerCase().includes(q))
  );
  const filteredStudents = students.filter(s =>
    !s.archived && (s.name.toLowerCase().includes(q) || s.school.toLowerCase().includes(q))
  );
  const filteredCaterers = caterers.filter(c =>
    !c.archived && (c.name.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q))
  );
  const filteredSessions = sessions.filter(s =>
    !s.archived && (s.school.toLowerCase().includes(q) || s.dayOfWeek.toLowerCase().includes(q))
  );
  const filteredOrders   = orders.filter(o =>
    o.sessionId?.toLowerCase().includes(q) || o.status?.toLowerCase().includes(q) || o.weekStartDate?.includes(q)
  );
  const filteredRequests = requests.filter(r =>
    (r.studentId ?? "").toLowerCase().includes(q) ||
    (r.menuItemName ?? "").toLowerCase().includes(q) ||
    (r.status ?? "").toLowerCase().includes(q) ||
    (r.weekStartDate ?? "").includes(q)
  );

  const counts: Record<Tab, number> = {
    schools:  schools.filter(s => !s.archived).length,
    students: students.filter(s => !s.archived).length,
    caterers: caterers.filter(c => !c.archived).length,
    sessions: sessions.filter(s => !s.archived).length,
    orders:   orders.length,
    requests: requests.length,
  };

  // Build lookup maps
  const schoolMap  = Object.fromEntries(schools.map(s => [s.id, s.name]));
  const catererMap = Object.fromEntries(caterers.map(c => [c.id, c.name]));
  const sessionMap = Object.fromEntries(sessions.map(s => [s.id, s]));

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand/10 flex items-center justify-center">
            <Database size={20} className="text-brand" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Database Explorer</h1>
            <p className="text-base text-slate-500">Live view of all records</p>
          </div>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-4 bg-white border border-slate-200 rounded-xl p-1 overflow-x-auto">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => { setTab(key); setSearch(""); }}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
              tab === key
                ? "bg-brand text-white shadow-sm"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            }`}
          >
            <Icon size={14} />
            {label}
            <span className={`ml-1 px-1.5 py-0.5 rounded-full text-xs font-bold ${
              tab === key ? "bg-white/25 text-white" : "bg-slate-100 text-slate-500"
            }`}>
              {counts[key]}
            </span>
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="relative mb-4">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={`Search ${tab}…`}
          className="w-full pl-8 pr-4 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand/30"
        />
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="animate-spin h-6 w-6 border-2 border-brand border-t-transparent rounded-full" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            {/* ── SCHOOLS ── */}
            {tab === "schools" && (
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {["ID", "Name", "Address", "Suburb", "Campus"].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSchools.length === 0 ? <EmptyRow cols={5} /> : filteredSchools.map(s => (
                    <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-4 font-mono text-xs text-slate-400">{s.id}</td>
                      <td className="px-4 py-4 font-semibold text-slate-800">{s.name}</td>
                      <td className="px-4 py-4 text-slate-600">{s.address || "—"}</td>
                      <td className="px-4 py-4 text-slate-600">{s.suburb || "—"}</td>
                      <td className="px-4 py-4 text-slate-600">{s.campus || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* ── STUDENTS ── */}
            {tab === "students" && (
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {["ID", "Name", "School", "Year", "Dietary Restrictions", "Sessions"].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.length === 0 ? <EmptyRow cols={6} /> : filteredStudents.map(s => (
                    <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-4 font-mono text-xs text-slate-400">{s.id}</td>
                      <td className="px-4 py-4 font-semibold text-slate-800">{s.name}</td>
                      <td className="px-4 py-4 text-slate-600">{s.school}</td>
                      <td className="px-4 py-4 text-slate-600">Y{s.yearLevel}</td>
                      <td className="px-4 py-4">
                        {s.dietaryRestrictions?.length
                          ? s.dietaryRestrictions.map(d => <Tag key={d} label={d} color={dietTagColor(d)} />)
                          : <span className="text-slate-400 text-xs">None</span>}
                      </td>
                      <td className="px-4 py-4">
                        <span className="font-semibold text-slate-700">{s.enrolledSessionIds?.length ?? 0}</span>
                        <span className="text-slate-500 text-sm ml-1">enrolled</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* ── CATERERS ── */}
            {tab === "caterers" && (
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {["ID", "Name", "Contact", "Email", "Rating", "Menu Items", "Delivery", "Sessions"].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCaterers.length === 0 ? <EmptyRow cols={8} /> : filteredCaterers.map(c => (
                    <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-4 font-mono text-xs text-slate-400">{c.id}</td>
                      <td className="px-4 py-4 font-semibold text-slate-800">{c.name}</td>
                      <td className="px-4 py-4 text-slate-600">{c.contactPerson || "—"}</td>
                      <td className="px-4 py-4 text-slate-500 text-xs">{c.email || "—"}</td>
                      <td className="px-4 py-4">
                        <span className="font-semibold text-amber-600">{c.qualityRating?.toFixed(1) ?? "—"}</span>
                        <span className="text-slate-500 text-sm">/5</span>
                      </td>
                      <td className="px-4 py-4">
                        <span className="font-semibold text-slate-700">{c.menuItems?.filter(m => !m.archived).length ?? 0}</span>
                        <span className="text-slate-500 text-sm ml-1">items</span>
                      </td>
                      <td className="px-4 py-4 text-slate-600">${c.deliveryCost?.toFixed(0) ?? 0}</td>
                      <td className="px-4 py-4">
                        <span className="font-semibold text-slate-700">{c.assignedSessionIds?.length ?? 0}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* ── SESSIONS ── */}
            {tab === "sessions" && (
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {["ID", "School", "Day", "Time", "Room", "Caterer", "Manager", "Status"].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSessions.length === 0 ? <EmptyRow cols={8} /> : filteredSessions.map(s => (
                    <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-4 font-mono text-xs text-slate-400">{s.id}</td>
                      <td className="px-4 py-4 font-semibold text-slate-800">{s.school}</td>
                      <td className="px-4 py-4 text-slate-600">{s.dayOfWeek}</td>
                      <td className="px-4 py-4 text-slate-500 text-xs">{s.startTime}–{s.endTime}</td>
                      <td className="px-4 py-4 text-slate-500 text-xs">{s.building} {s.room}</td>
                      <td className="px-4 py-4 text-slate-600">{catererMap[s.catererId] || <span className="text-red-400 text-xs">Unassigned</span>}</td>
                      <td className="px-4 py-4 text-slate-400 text-xs">{s.onsiteManagerId || "—"}</td>
                      <td className="px-4 py-4"><Badge value={s.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* ── ORDERS ── */}
            {tab === "orders" && (
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {["ID", "Session", "Caterer", "Week", "Meals", "Status", "Delivery Issues"].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.length === 0 ? <EmptyRow cols={7} /> : filteredOrders.map(o => {
                    const sess = sessionMap[o.sessionId];
                    const hasIssue = o.deliveryIssues && (
                      !o.deliveryIssues.arrivedOnTime ||
                      !o.deliveryIssues.itemsCorrect ||
                      o.deliveryIssues.qualityIssue ||
                      (o.deliveryIssues.missingCount ?? 0) > 0
                    );
                    return (
                      <tr key={o.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-4 font-mono text-xs text-slate-400">{o.id.slice(0, 12)}…</td>
                        <td className="px-4 py-4 text-slate-700">{sess ? `${sess.school} ${sess.dayOfWeek}` : o.sessionId}</td>
                        <td className="px-4 py-4 text-slate-600">{catererMap[o.catererId] || o.catererId}</td>
                        <td className="px-4 py-4 text-slate-500 text-xs">{o.weekStartDate}</td>
                        <td className="px-4 py-4 font-semibold text-slate-700">{o.totalMeals ?? 0}</td>
                        <td className="px-4 py-4"><Badge value={o.status} /></td>
                        <td className="px-4 py-4">
                          {hasIssue ? (
                            <span className="text-red-500 text-xs font-medium">Issues flagged</span>
                          ) : (
                            <span className="text-slate-400 text-xs">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {/* ── REQUESTS ── */}
            {tab === "requests" && (
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {["ID", "Student", "Session", "Item Requested", "Week", "Status"].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRequests.length === 0 ? <EmptyRow cols={6} /> : filteredRequests.map(r => {
                    const sess = sessionMap[r.sessionId];
                    return (
                      <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-4 font-mono text-xs text-slate-400">{r.id.slice(0, 12)}…</td>
                        <td className="px-4 py-4 text-slate-600 font-mono text-xs">{r.studentId}</td>
                        <td className="px-4 py-4 text-slate-600">{sess ? `${sess.school} ${sess.dayOfWeek}` : r.sessionId}</td>
                        <td className="px-4 py-4 text-slate-600">{r.menuItemName || r.requestedMenuItemId || "—"}</td>
                        <td className="px-4 py-4 text-slate-500 text-xs">{r.weekStartDate || "—"}</td>
                        <td className="px-4 py-4"><Badge value={r.status} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Footer count */}
        <div className="px-4 py-2 border-t border-slate-100 bg-slate-50 text-sm text-slate-500">
          {loading ? "Loading…" : (() => {
            const map: Record<Tab, number> = {
              schools: filteredSchools.length,
              students: filteredStudents.length,
              caterers: filteredCaterers.length,
              sessions: filteredSessions.length,
              orders: filteredOrders.length,
              requests: filteredRequests.length,
            };
            return `Showing ${map[tab]} record${map[tab] !== 1 ? "s" : ""}${search ? ` matching "${search}"` : ""}`;
          })()}
        </div>
      </div>
    </div>
  );
}
