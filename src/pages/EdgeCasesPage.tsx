import { useState, useEffect, useMemo } from "react";
import { dataService } from "../services/dataService";
import {
  AlertTriangle, Users, Calendar, Utensils, Ban,
  RefreshCw, CheckCircle2, XCircle, AlertCircle, Info
} from "lucide-react";
import type { Student, Session, Caterer, Absence, Exclusion } from "../types";

interface EdgeCase {
  id: string;
  severity: "critical" | "warning" | "info";
  category: string;
  title: string;
  detail: string;
  meta?: string;
}

const SEV_STYLES = {
  critical: { bg: "bg-red-50 border-red-200",   icon: XCircle,      iconColor: "text-red-500",    badge: "bg-red-100 text-red-700"   },
  warning:  { bg: "bg-amber-50 border-amber-200", icon: AlertCircle,  iconColor: "text-amber-500",  badge: "bg-amber-100 text-amber-700" },
  info:     { bg: "bg-blue-50 border-blue-200",  icon: Info,         iconColor: "text-blue-500",   badge: "bg-blue-100 text-blue-700"  },
};

const CATS = [
  { key: "all",           label: "All"                },
  { key: "dietary",       label: "Dietary Conflicts"  },
  { key: "session",       label: "Session Issues"     },
  { key: "student",       label: "Student Issues"     },
  { key: "absence",       label: "Absences"           },
  { key: "exclusion",     label: "Exclusions"         },
];

function isItemSuitable(tags: string[], restrictions: string[]): boolean {
  if (!restrictions.length) return true;
  const lowerTags = tags.map(t => t.toLowerCase());
  for (const r of restrictions) {
    const rl = r.toLowerCase();
    if (rl === "nut-free" || rl.includes("nut allerg"))
      if (!lowerTags.some(t => t === "nut-free" || t === "nf")) return false;
    if (rl === "gluten-free" || rl.includes("coeliac"))
      if (!lowerTags.some(t => t === "gluten-free" || t === "gf")) return false;
    if (rl === "dairy-free" || rl.includes("lactose"))
      if (!lowerTags.some(t => t === "dairy-free" || t === "df")) return false;
    if (rl === "vegetarian")
      if (!lowerTags.some(t => t === "vegetarian" || t === "vegan" || t === "vo")) return false;
    if (rl === "vegan")
      if (!lowerTags.some(t => t === "vegan")) return false;
    if (rl === "halal")
      if (!lowerTags.some(t => t === "halal")) return false;
  }
  return true;
}

export default function EdgeCasesPage() {
  const [loading, setLoading] = useState(true);
  const [filter, setFilter]   = useState("all");

  const [students,  setStudents]  = useState<Student[]>([]);
  const [sessions,  setSessions]  = useState<Session[]>([]);
  const [caterers,  setCaterers]  = useState<Caterer[]>([]);
  const [absences,  setAbsences]  = useState<Absence[]>([]);
  const [exclusions,setExclusions]= useState<Exclusion[]>([]);

  async function load() {
    setLoading(true);
    try {
      const [st, se, ca, ab, ex] = await Promise.all([
        dataService.getStudents(),
        dataService.getSessions(),
        dataService.getCaterers(),
        dataService.getAbsences(),
        dataService.getExclusions(),
      ]);
      setStudents(st);
      setSessions(se);
      setCaterers(ca);
      setAbsences(ab);
      setExclusions(ex);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const cases = useMemo<EdgeCase[]>(() => {
    const results: EdgeCase[] = [];

    const activeStudents = students.filter(s => !s.archived);
    const activeSessions = sessions.filter(s => !s.archived && s.status === "active");
    const catMap = Object.fromEntries(caterers.map(c => [c.id, c]));

    // ── Students without any session enrolled
    for (const s of activeStudents) {
      if (!s.enrolledSessionIds?.length) {
        results.push({
          id: `no-session-${s.id}`,
          severity: "warning",
          category: "student",
          title: `${s.name} has no session`,
          detail: `${s.school} — Year ${s.yearLevel} — not enrolled in any tutoring session`,
        });
      }
    }

    // ── Sessions without a caterer assigned
    for (const s of activeSessions) {
      if (!s.catererId) {
        results.push({
          id: `no-caterer-${s.id}`,
          severity: "critical",
          category: "session",
          title: `Session missing caterer`,
          detail: `${s.school} — ${s.dayOfWeek} ${s.startTime}–${s.endTime} — no caterer assigned`,
        });
      }
    }

    // ── Sessions with a caterer that has no menu items
    for (const s of activeSessions) {
      if (!s.catererId) continue;
      const cat = catMap[s.catererId];
      if (!cat) continue;
      const available = cat.menuItems?.filter(m => !m.archived && m.available) ?? [];
      if (available.length === 0) {
        results.push({
          id: `empty-menu-${s.id}`,
          severity: "critical",
          category: "session",
          title: `${cat.name} has no available menu items`,
          detail: `${s.school} — ${s.dayOfWeek} — caterer has 0 available items for this session`,
        });
      }
    }

    // ── Dietary conflicts: student has restriction but caterer has NO suitable items
    for (const student of activeStudents) {
      if (!student.dietaryRestrictions?.length) continue;

      for (const sessionId of (student.enrolledSessionIds ?? [])) {
        const sess = sessions.find(s => s.id === sessionId);
        if (!sess || sess.archived || sess.status !== "active") continue;
        const cat = sess.catererId ? catMap[sess.catererId] : null;
        if (!cat) continue;

        const availableItems = cat.menuItems?.filter(m => !m.archived && m.available) ?? [];
        const suitableItems  = availableItems.filter(m =>
          isItemSuitable(m.dietaryTags as string[], student.dietaryRestrictions as string[])
        );

        if (suitableItems.length === 0 && availableItems.length > 0) {
          results.push({
            id: `diet-conflict-${student.id}-${sessionId}`,
            severity: "critical",
            category: "dietary",
            title: `No suitable meals for ${student.name}`,
            detail: `Restrictions: ${student.dietaryRestrictions.join(", ")} — ${cat.name} has 0 compatible items out of ${availableItems.length} available`,
            meta: `${sess.school} — ${sess.dayOfWeek}`,
          });
        } else if (suitableItems.length <= 1 && availableItems.length > 1) {
          results.push({
            id: `diet-limited-${student.id}-${sessionId}`,
            severity: "warning",
            category: "dietary",
            title: `Very limited menu for ${student.name}`,
            detail: `Restrictions: ${student.dietaryRestrictions.join(", ")} — only ${suitableItems.length} item matches out of ${availableItems.length} at ${cat.name}`,
            meta: `${sess.school} — ${sess.dayOfWeek}`,
          });
        }
      }
    }

    // ── Sessions where enrolled count is 0
    for (const sess of activeSessions) {
      const enrolled = activeStudents.filter(s => s.enrolledSessionIds?.includes(sess.id));
      if (enrolled.length === 0) {
        results.push({
          id: `empty-session-${sess.id}`,
          severity: "info",
          category: "session",
          title: `Session has no enrolled students`,
          detail: `${sess.school} — ${sess.dayOfWeek} ${sess.startTime} — 0 students currently enrolled`,
        });
      }
    }

    // ── Absences: students absent but still enrolled
    for (const ab of absences) {
      const student = students.find(s => s.id === ab.studentId);
      const sess    = sessions.find(s => s.id === ab.sessionId);
      if (!student || !sess) continue;
      results.push({
        id: `absence-${ab.id}`,
        severity: "info",
        category: "absence",
        title: `${student.name} absent`,
        detail: `${sess.school} — ${sess.dayOfWeek} — ${ab.date}${ab.reason ? ` — ${ab.reason}` : ""}`,
        meta: ab.confirmed ? "Confirmed" : "Unconfirmed",
      });
    }

    // ── Exclusions
    for (const ex of exclusions) {
      const student = students.find(s => s.id === ex.studentId);
      if (!student) continue;
      const sevLabel = ex.severity === "must-avoid" ? "critical" : ex.severity === "prefer-avoid" ? "warning" : "info";
      results.push({
        id: `excl-${ex.id}`,
        severity: sevLabel as EdgeCase["severity"],
        category: "exclusion",
        title: `Exclusion — ${student.name}`,
        detail: `${ex.menuItemId ? `Item: ${ex.menuItemId}` : ex.ingredient ? `Ingredient: ${ex.ingredient}` : "Unspecified"} — ${ex.reason}`,
        meta: ex.severity,
      });
    }

    // ── Students with dietary restrictions enrolled at sessions with no caterer
    for (const student of activeStudents) {
      if (!student.dietaryRestrictions?.length) continue;
      for (const sessionId of (student.enrolledSessionIds ?? [])) {
        const sess = sessions.find(s => s.id === sessionId);
        if (!sess || sess.archived) continue;
        if (!sess.catererId) {
          results.push({
            id: `restricted-no-caterer-${student.id}-${sessionId}`,
            severity: "critical",
            category: "dietary",
            title: `Dietary student at unassigned session`,
            detail: `${student.name} has restrictions [${student.dietaryRestrictions.join(", ")}] but ${sess.school} ${sess.dayOfWeek} has no caterer`,
          });
        }
      }
    }

    return results;
  }, [students, sessions, caterers, absences, exclusions]);

  const filtered = filter === "all" ? cases : cases.filter(c => c.category === filter);
  const criticalCount = cases.filter(c => c.severity === "critical").length;
  const warningCount  = cases.filter(c => c.severity === "warning").length;

  const catCounts: Record<string, number> = {};
  for (const c of cases) catCounts[c.category] = (catCounts[c.category] ?? 0) + 1;

  return (
    <div className="p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center">
            <AlertTriangle size={20} className="text-amber-500" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Edge Cases</h1>
            <p className="text-base text-slate-500">Conflicts, gaps, and anomalies in the current data</p>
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

      {/* Summary stats */}
      {!loading && (
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <XCircle size={20} className="text-red-500 shrink-0" />
            <div>
              <p className="text-3xl font-bold text-red-700">{criticalCount}</p>
              <p className="text-sm text-red-500 font-medium">Critical</p>
            </div>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <AlertCircle size={20} className="text-amber-500 shrink-0" />
            <div>
              <p className="text-3xl font-bold text-amber-700">{warningCount}</p>
              <p className="text-sm text-amber-500 font-medium">Warnings</p>
            </div>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <CheckCircle2 size={20} className="text-emerald-500 shrink-0" />
            <div>
              <p className="text-3xl font-bold text-emerald-700">{cases.length === 0 ? "✓" : cases.length}</p>
              <p className="text-sm text-emerald-500 font-medium">Total issues</p>
            </div>
          </div>
        </div>
      )}

      {/* Category filter */}
      <div className="flex flex-wrap gap-1.5 mb-4">
        {CATS.map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all border ${
              filter === key
                ? "bg-brand text-white border-brand shadow-sm"
                : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {label}
            {key !== "all" && catCounts[key] ? (
              <span className={`px-1.5 py-0.5 rounded-full text-xs font-bold ${
                filter === key ? "bg-white/25 text-white" : "bg-slate-100 text-slate-500"
              }`}>
                {catCounts[key]}
              </span>
            ) : key === "all" ? (
              <span className={`px-1.5 py-0.5 rounded-full text-xs font-bold ${
                filter === key ? "bg-white/25 text-white" : "bg-slate-100 text-slate-500"
              }`}>
                {cases.length}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {/* Cases list */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="animate-spin h-6 w-6 border-2 border-brand border-t-transparent rounded-full" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-6 py-12 text-center">
          <CheckCircle2 size={32} className="text-emerald-500 mx-auto mb-3" />
          <p className="text-emerald-700 font-semibold">No issues found</p>
          <p className="text-emerald-500 text-sm mt-1">
            {filter === "all" ? "Everything looks good across all categories." : `No ${filter} issues detected.`}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(ec => {
            const { bg, icon: Icon, iconColor, badge } = SEV_STYLES[ec.severity];
            return (
              <div key={ec.id} className={`border rounded-xl px-4 py-3.5 flex items-start gap-3 ${bg}`}>
                <Icon size={18} className={`shrink-0 mt-0.5 ${iconColor}`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-slate-800 text-base">{ec.title}</span>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wide ${badge}`}>
                      {ec.severity}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-white/70 text-slate-500 border border-slate-200">
                      {ec.category}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 mt-0.5">{ec.detail}</p>
                  {ec.meta && (
                    <p className="text-sm text-slate-500 mt-0.5">{ec.meta}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
