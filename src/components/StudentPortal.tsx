import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { dataService } from "../services/dataService";
import { formatTime } from "../utils/format";
import type { Student, Session, Order, MealRating, MealRequest, MenuItem, School, Caterer, WeeklyMenuConfig } from "../types";
import {
  Star, Calendar, UtensilsCrossed, CheckCircle, Loader,
  Users, LogOut, GraduationCap, History,
  Info, Filter, Ban,
  Menu, X, Utensils
} from "lucide-react";
import { useToast } from "../components/ui/Toast";
import { useAuth } from "../context/AuthContext";
import Button from "../components/ui/Button";


const RATING_TAGS = [
  { value: "tasty", label: "Tasty", color: "bg-brand/10 text-brand" },
  { value: "bland", label: "Bland", color: "bg-slate-100 text-slate-600" },
  { value: "too-salty", label: "Too Salty", color: "bg-slate-100 text-slate-600" },
  { value: "too-sweet", label: "Too Sweet", color: "bg-slate-100 text-slate-600" },
  { value: "perfect-portion", label: "Perfect Portion", color: "bg-brand/10 text-brand" },
  { value: "too-small", label: "Too Small", color: "bg-slate-100 text-slate-600" },
  { value: "too-large", label: "Too Large", color: "bg-slate-100 text-slate-600" },
  { value: "cold", label: "Cold", color: "bg-slate-100 text-slate-600" },
  { value: "warm", label: "Warm", color: "bg-brand/10 text-brand" },
  { value: "fresh", label: "Fresh", color: "bg-brand/10 text-brand" },
] as const;

function toLocalISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

// Helper functions
function initials(name: string) {
  return name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();
}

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

type TabId = "menu" | "rate" | "history";

interface PastMeal {
  orderId: string;
  sessionId: string;
  menuItemId: string;
  menuItemName: string;
  date: string;
  dayOfWeek: string;
  school: string;
  existingRating?: MealRating;
}

interface WeeklyMenuItem {
  item: MenuItem;
  catererName: string;
  sessionDay: string;
  sessionDate: string;
  alreadyRequested?: boolean;
  autoAssigned?: boolean;
  weekLocked?: boolean;
  requestReason?: string;
}

export default function StudentPortal() {
  const { auth, logout } = useAuth();
  const navigate = useNavigate();
  const isStudentAuth = auth.role === "student";
  const { toast } = useToast();

  // Tabs
  const [activeTab, setActiveTab] = useState<TabId>("menu");
  const [mobileOpen, setMobileOpen] = useState(false);

  // Data
  const [loading, setLoading] = useState(true);
  const [schools, setSchools] = useState<School[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [caterers, setCaterers] = useState<Caterer[]>([]);
  const [ratings, setRatings] = useState<MealRating[]>([]);
  const [requests, setRequests] = useState<MealRequest[]>([]);
  const [weeklyMenuConfigs, setWeeklyMenuConfigs] = useState<WeeklyMenuConfig[]>([]);

  const [weekStatus, setWeekStatus] = useState<{
    status: "active" | "absent" | "session_cancelled" | "year_cancelled" | "no_session";
    message: string;
    sessionDate: string | null;
    sessionId: string | null;
    reason: string | null;
    absenceId: string | null;
  } | null>(null);

  const [submitting, setSubmitting] = useState<Record<string, boolean>>({});
  const [voSelected, setVoSelected] = useState<Record<string, boolean>>({});
  const [absenceSubmitting, setAbsenceSubmitting] = useState(false);
  const [menuTagFilters, setMenuTagFilters] = useState<Set<string>>(new Set());
  const [menuSuitableOnly, setMenuSuitableOnly] = useState(false);

  const [ratingForm, setRatingForm] = useState<{
    orderId: string;
    sessionId: string;
    menuItemId: string;
    rating: number;
    feedback: string;
    selectedTags: string[];
  } | null>(null);

  const [studentData, setStudentData] = useState<any>(null);
  const [studentSessions, setStudentSessions] = useState<any[]>([]);
  const [sessionAbsences, setSessionAbsences] = useState<any[]>([]);

  const studentSession = useMemo(() => {
    if (studentSessions.length > 0) {
      return {
        day: studentSessions[0].dayOfWeek,
        school: studentSessions[0].schoolName,
        startTime: studentSessions[0].startTime,
        endTime: studentSessions[0].endTime,
        dinnerTime: studentSessions[0].dinnerBreakTime,
        building: studentSessions[0].building,
        room: studentSessions[0].room,
        caterer: studentSessions[0].catererName,
      };
    }
    return null;
  }, [studentSessions]);

  const selectedStudent = useMemo(() => {
    if (studentData) return studentData;
    if (!isStudentAuth || auth.role !== "student") return null;
    const studentAuth = auth as { studentName: string };
    return students.find(s => s.name === studentAuth.studentName) || null;
  }, [studentData, students, isStudentAuth, auth]);

  useEffect(() => {
    if (auth.role === "none") navigate("/", { replace: true });
    else if (auth.role === "admin") navigate("/dashboard", { replace: true });
    else if (auth.role === "staff") navigate("/staff", { replace: true });
  }, [auth, navigate]);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    try {
      const [sch, s, sess, o, c] = await Promise.all([
        dataService.getSchools(),
        dataService.getStudents(),
        dataService.getSessions(),
        dataService.getOrders(),
        dataService.getCaterers(),
      ]);
      setSchools(sch.filter(sc => !sc.archived));
      setStudents(s.filter(st => !st.archived));
      setSessions(sess.filter(se => !se.archived && se.status === "active"));
      setOrders(o);
      setCaterers(c.filter(cat => !cat.archived));

      const apiStudent = s.find(st => st.name === (auth.role === "student" ? (auth as { studentName: string }).studentName : ""));
      if (apiStudent) {
        setStudentData(apiStudent);
        const [sessionsData, statusData] = await Promise.all([
          dataService.getStudentSessions(apiStudent.id),
          dataService.getStudentWeekStatus(apiStudent.id).catch(() => null),
        ]);
        setStudentSessions(sessionsData.sessions || []);
        if (statusData) setWeekStatus(statusData as any);

        // Load absences for this session to filter classmates
        if (sessionsData.sessions && sessionsData.sessions.length > 0) {
          const sessionId = sessionsData.sessions[0].id;
          fetch(`http://localhost:8001/api/absences`)
            .then(r => r.json())
            .then(data => {
              const abs = data.absences || data || [];
              setSessionAbsences(abs.filter((a: any) => a.sessionId === sessionId));
            })
            .catch(() => {});
        }
      }
    } catch {
      toast("error", "Failed to load data");
    } finally {
      setLoading(false);
    }
    dataService.getMealRatings().then(setRatings).catch(() => {});
    dataService.getMealRequests().then(setRequests).catch(() => {});
    dataService.getWeeklyMenuConfigs().then(setWeeklyMenuConfigs).catch(() => {});
  }

  // Session week dates — shared between weeklyMenu and submitMealRequest.
  // If today is Thursday or later the ordering window for next week has closed,
  // so jump ahead to the week after next instead.
  const { nextSessionDate, sessionWeekStart } = useMemo(() => {
    if (!studentSession) return { nextSessionDate: null, sessionWeekStart: null };
    const today = new Date();
    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const idx = dayNames.indexOf(studentSession.day);
    let diff = (idx - today.getDay() + 7) % 7 || 7;
    // Fri=5, Sat=6, Sun=0 → ordering window closed, skip to following week
    // Students can choose their meal up until Thursday
    const d = today.getDay();
    if (d === 0 || d >= 5) diff += 7;
    const next = new Date(today);
    next.setDate(today.getDate() + diff);
    const ws = new Date(next);
    ws.setDate(next.getDate() - next.getDay() + 1); // Monday of that week
    return { nextSessionDate: next, sessionWeekStart: ws };
  }, [studentSession]);

  // Get weekly menu items for the student
  const weeklyMenu = useMemo((): WeeklyMenuItem[] => {
    if (!selectedStudent || !studentSession || !nextSessionDate || !sessionWeekStart) return [];

    const weekKey = toLocalISO(sessionWeekStart);

    // Find session record first — use its catererId for a reliable caterer lookup
    const sessionRecord = sessions.find(s =>
      s.school === selectedStudent.school &&
      s.dayOfWeek === studentSession.day
    );
    const caterer =
      (sessionRecord?.catererId ? caterers.find(c => c.id === sessionRecord.catererId) : null) ??
      caterers.find(c => c.name === studentSession.caterer);

    if (!caterer?.menuItems?.length) return [];

    const menuConfig = sessionRecord
      ? weeklyMenuConfigs.find(c => c.sessionId === sessionRecord.id && c.weekStartDate === weekKey)
      : null;

    // If a config exists, restrict to configured items only; otherwise show all available
    const allAvailable = caterer.menuItems.filter(m => m.available && !m.archived);
    const availableItems = menuConfig
      ? allAvailable.filter(m => menuConfig.availableItemIds.includes(m.id))
      : allAvailable;

    // Find any active request for this student this week (one-meal limit)
    const thisWeeksRequest = requests.find(r =>
      r.studentId === selectedStudent.id &&
      r.weekStartDate === weekKey &&
      r.status !== "fulfilled" &&
      r.status !== "denied"
    );

    return availableItems.map(item => ({
      item,
      catererName: caterer.name,
      sessionDay: studentSession.day,
      sessionDate: toLocalISO(nextSessionDate),
      alreadyRequested: thisWeeksRequest?.requestedMenuItemId === item.id,
      weekLocked: !!thisWeeksRequest && thisWeeksRequest.requestedMenuItemId !== item.id,
      requestReason: thisWeeksRequest?.requestedMenuItemId === item.id ? thisWeeksRequest?.reason : undefined,
    }));
  }, [selectedStudent, studentSession, caterers, requests, nextSessionDate, sessionWeekStart, sessions, weeklyMenuConfigs]);

  const allMenuTags = useMemo(() =>
    Array.from(new Set(weeklyMenu.flatMap(m => m.item.dietaryTags))).sort(),
    [weeklyMenu]
  );

  const filteredMenu = useMemo(() => {
    return weeklyMenu.filter(m => {
      if (menuSuitableOnly && !isItemSuitable(m.item, selectedStudent?.dietaryRestrictions || [])) return false;
      if (menuTagFilters.size > 0 && !Array.from(menuTagFilters).every(t => m.item.dietaryTags.includes(t as any))) return false;
      return true;
    });
  }, [weeklyMenu, menuTagFilters, menuSuitableOnly, selectedStudent]);


  const pastMeals = useMemo((): PastMeal[] => {
    if (!selectedStudent) return [];

    const meals: PastMeal[] = [];
    const allOrders = orders.filter(o => ["draft", "confirmed", "sent", "delivered"].includes(o.status));

    for (const order of allOrders) {
      const session = sessions.find(s => s.id === order.sessionId);
      if (!session) continue;

      const studentEnrolled = selectedStudent.enrolledSessionIds?.includes?.(session.id);
      if (!studentEnrolled) continue;

      if (!order.items || order.items.length === 0) continue;

      for (const item of order.items) {
        const studentAssigned = item.assignedStudentIds?.includes?.(selectedStudent.id);
        if (!studentAssigned) continue;

        const existingRating = ratings.find(r =>
          r.studentId === selectedStudent.id &&
          r.orderId === order.id &&
          r.menuItemId === item.menuItemId
        );

        meals.push({
          orderId: order.id,
          sessionId: session.id,
          menuItemId: item.menuItemId,
          menuItemName: item.menuItemName,
          date: order.weekStartDate,
          dayOfWeek: session.dayOfWeek,
          school: session.school,
          existingRating,
        });
      }
    }

    return meals.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [selectedStudent, orders, sessions, ratings]);

  function isItemSuitable(item: MenuItem, dietaryRestrictions: string[]): boolean {
    if (!dietaryRestrictions || dietaryRestrictions.length === 0) return true;
    const tags = item.dietaryTags.map(t => t.toLowerCase());
    for (const restriction of dietaryRestrictions) {
      const r = restriction.toLowerCase();
      if (r === "nut-free" || r.includes("nut allerg")) {
        if (!tags.some(t => t === "nut-free" || t === "nf")) return false;
      }
      if (r === "gluten-free" || r.includes("coeliac")) {
        if (!tags.some(t => t === "gluten-free" || t === "gf")) return false;
      }
      if (r === "dairy-free" || r.includes("lactose")) {
        if (!tags.some(t => t === "dairy-free" || t === "df")) return false;
      }
      if (r === "vegetarian") {
        if (!tags.some(t => t === "vegetarian" || t === "vegan" || t === "vo")) return false;
      }
      if (r === "vegan") {
        if (!tags.some(t => t === "vegan")) return false;
      }
      if (r === "halal") {
        if (!tags.some(t => t === "halal")) return false;
      }
    }
    return true;
  }

  async function submitMealRequest(menuItemId: string, isAuto = false, wantsVO = false) {
    if (!selectedStudent || !studentSession || !sessionWeekStart) return;
    if (weekStatusBlocked) {
      if (!isAuto) toast("error", weekStatus?.message || "Meal ordering is unavailable for this session");
      return;
    }

    setSubmitting(prev => ({ ...prev, [menuItemId]: true }));

    try {
      const schoolId = schools.find(s => s.name === studentSession.school)?.id || "";
      await dataService.addMealRequest({
        studentId: selectedStudent.id,
        sessionId: sessions.find(s => s.school === schoolId && s.dayOfWeek === studentSession.day)?.id || "",
        weekStartDate: toLocalISO(sessionWeekStart),
        requestedMenuItemId: menuItemId,
        status: "pending",
        reason: isAuto
          ? "Auto-assigned based on dietary requirements"
          : wantsVO
          ? "Vegetarian option (VO)"
          : "",
      });

      if (!isAuto) {
        toast("success", "Meal request submitted!");
      }
      loadData();
    } catch {
      if (!isAuto) {
        toast("error", "Failed to submit meal request");
      }
    } finally {
      setSubmitting(prev => ({ ...prev, [menuItemId]: false }));
    }
  }

  async function markAbsentForSession() {
    if (!selectedStudent || !studentSession || !nextSessionDate) return;
    const sessionId = studentSessions[0]?.id || "";
    if (!sessionId) {
      toast("error", "Could not find your session");
      return;
    }

    setAbsenceSubmitting(true);
    try {
      await dataService.addAbsence({
        studentId: selectedStudent.id,
        sessionId,
        date: toLocalISO(nextSessionDate),
        reason: "Student reported absence",
        confirmed: true,
      });
      toast("success", "Absence recorded. Meal removed for this session.");
      await loadData();
    } catch {
      toast("error", "Failed to record absence");
    } finally {
      setAbsenceSubmitting(false);
    }
  }

  async function restoreAttendance() {
    if (!weekStatus?.absenceId) return;
    setAbsenceSubmitting(true);
    try {
      await fetch(`http://localhost:8001/api/absences/${weekStatus.absenceId}`, { method: "DELETE" });
      toast("success", "Attendance restored.");
      await loadData();
    } catch {
      toast("error", "Failed to restore attendance");
    } finally {
      setAbsenceSubmitting(false);
    }
  }

  async function submitRating() {
    if (!ratingForm || !selectedStudent) return;

    try {
      await dataService.addMealRating({
        studentId: selectedStudent.id,
        sessionId: ratingForm.sessionId,
        menuItemId: ratingForm.menuItemId,
        orderId: ratingForm.orderId,
        date: toLocalISO(new Date()),
        rating: ratingForm.rating as 1 | 2 | 3 | 4 | 5,
        feedback: ratingForm.feedback,
        tags: ratingForm.selectedTags as any,
      });

      toast("success", "Rating submitted successfully");
      setRatingForm(null);
      loadData();
    } catch {
      toast("error", "Failed to submit rating");
    }
  }

  function getSchoolName(id: string) {
    return schools.find(s => s.id === id)?.name ?? id;
  }

  // Sidebar tabs
  const unratedCount = pastMeals.filter(m => !m.existingRating).length;
  const weekStatusBlocked = weekStatus && weekStatus.status !== "active" && weekStatus.status !== "no_session";

  const absentStudentIds = useMemo(() => {
    const nextDateStr = nextSessionDate ? toLocalISO(nextSessionDate) : undefined;
    return new Set(
      sessionAbsences
        .filter((a: any) => !nextDateStr || a.date === nextDateStr)
        .map((a: any) => a.studentId)
    );
  }, [sessionAbsences, nextSessionDate]);

  const attending = weekStatus?.status !== "absent";

  const tabs: { id: TabId; label: string; icon: React.ElementType; badge?: number }[] = [
    { id: "menu", label: "Menu", icon: UtensilsCrossed, badge: attending && !weekStatusBlocked ? (weeklyMenu.filter(m => !m.alreadyRequested).length || undefined) : undefined },
    { id: "rate", label: "Rate Meals", icon: Star, badge: unratedCount || undefined },
    { id: "history", label: "Meal History", icon: History },
  ];

  // Stats
  if (auth.role !== "student") return null;

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#f3f1f0]">
        <Loader className="animate-spin text-brand" size={32} />
      </div>
    );
  }

  if (!isStudentAuth) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-[#f3f1f0] p-6">
        <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mb-4">
          <Users size={32} className="text-slate-400" />
        </div>
        <h2 className="text-xl font-semibold text-slate-900 mb-2">Student Access Only</h2>
        <p className="text-slate-500 mb-6">Please sign in as a student to view your portal</p>
        <Button onClick={() => navigate("/login")}>Sign In</Button>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#f3f1f0]">
      {/* Skip to content */}
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-brand focus:text-white focus:text-sm focus:font-semibold">
        Skip to content
      </a>

      {/* Mobile sidebar overlay */}
      {mobileOpen && <div className="fixed inset-0 bg-black/30 z-40 md:hidden" onClick={() => setMobileOpen(false)} aria-hidden="true" />}

      {/* ── Left sidebar ──────────────────────────────────────────────────── */}
      <aside aria-label="Student navigation" className={`fixed md:relative z-50 w-56 h-full bg-white border-r border-slate-200 flex flex-col shrink-0 transition-transform duration-200 ${mobileOpen ? "translate-x-0" : "-translate-x-full"} md:translate-x-0`}>
        <div className="h-14 flex items-center gap-3 px-4 border-b border-slate-100 shrink-0">
          <img src="/favicon.svg" alt="Catering" className="w-7 h-7 rounded-lg object-cover" />
          <div>
            <h1 className="text-sm font-bold text-slate-900 leading-tight">Catering</h1>
            <p className="text-[9px] text-slate-400 uppercase tracking-widest font-medium">Student Portal</p>
          </div>
          <button onClick={() => setMobileOpen(false)} className="ml-auto md:hidden p-1 text-slate-400 hover:text-slate-600"><X size={18} /></button>
        </div>

        <nav aria-label="Portal sections" className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {tabs.map(({ id, label, icon: Icon, badge }) => (
            <button
              key={id}
              onClick={() => { setActiveTab(id); setMobileOpen(false); }}
              aria-current={activeTab === id ? "page" : undefined}
              aria-label={badge ? `${label} — ${badge} pending` : label}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === id ? "bg-brand text-white shadow-sm" : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"}`}
            >
              <Icon size={16} aria-hidden="true" />
              {label}
              {badge ? (
                <span aria-hidden="true" className={`ml-auto w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center ${activeTab === id ? "bg-white/25 text-white" : "bg-brand text-white"}`}>{badge}</span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-100 shrink-0">
          <div className="flex items-center gap-2.5 px-1">
            <div className="w-8 h-8 rounded-full bg-brand/10 flex items-center justify-center text-xs font-bold text-brand shrink-0">
              {selectedStudent ? initials(selectedStudent.name) : "ST"}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-800 truncate leading-tight">{auth.studentName || "Student"}</p>
              <p className="text-[10px] text-slate-400">Year {auth.yearLevel}</p>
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
          <div className="flex items-center gap-2">
            <Badge color="brand"><GraduationCap size={8} /> Year {auth.yearLevel}</Badge>
          </div>
        </header>

        {/* Tab content */}
        <main id="main-content" aria-label={`${tabs.find(t => t.id === activeTab)?.label} section`} className="flex-1 overflow-y-auto">
          <div className="px-6 py-6 space-y-5">
            
            {/* ── MENU ─────────────────────────────────────────────── */}
            {activeTab === "menu" && (
              <>
                {/* Header */}
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Choose Your Dinner</h2>
                  {nextSessionDate && sessionWeekStart ? (
                    <div className="mt-1.5 inline-flex items-center gap-2 bg-brand/8 border border-brand/20 rounded-xl px-3 py-1.5">
                      <Calendar size={13} className="text-brand" />
                      <span className="text-sm font-semibold text-brand">
                        {studentSession?.day}{" "}
                        {nextSessionDate.toLocaleDateString("en-AU", { day: "numeric", month: "long" })}
                      </span>
                      <span className="text-xs text-slate-400">
                        · Week of {sessionWeekStart.toLocaleDateString("en-AU", { day: "numeric", month: "short" })}
                      </span>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500 mt-0.5">Choose your dinner for your upcoming session</p>
                  )}
                </div>

                {/* Session info bar */}
                {studentSession && (
                  <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500 shadow-sm">
                    <span className="font-semibold text-slate-800">{studentSession.school}</span>
                    <span>{studentSession.day}s · {formatTime(studentSession.startTime)}–{formatTime(studentSession.endTime)}</span>
                    {studentSession.building && <span>{studentSession.building}</span>}
                    {studentSession.caterer && <span>Catered by {studentSession.caterer}</span>}
                  </div>
                )}

                {/* Attendance toggle — boolean attending/absent */}
                {nextSessionDate && weekStatus?.status !== "session_cancelled" && weekStatus?.status !== "year_cancelled" && (
                  <div className={`rounded-xl border p-4 ${!attending ? "bg-red-50 border-red-200" : "bg-white border-slate-200 shadow-sm"}`}>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">
                          {nextSessionDate.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}
                        </p>
                        {!attending ? (
                          <p className="text-sm font-semibold text-red-700">Not attending — meal removed</p>
                        ) : (
                          <p className="text-sm font-semibold text-slate-800">Attending this session</p>
                        )}
                      </div>
                      {!attending && weekStatus?.absenceId ? (
                        <button
                          onClick={restoreAttendance}
                          disabled={absenceSubmitting}
                          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-red-300 text-red-700 text-xs font-semibold hover:bg-red-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                        >
                          {absenceSubmitting ? <Loader size={13} className="animate-spin" /> : <CheckCircle size={13} />}
                          I'll be there
                        </button>
                      ) : (
                        <button
                          onClick={markAbsentForSession}
                          disabled={absenceSubmitting}
                          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-500 text-xs font-semibold hover:bg-red-50 hover:border-red-200 hover:text-red-600 disabled:opacity-50 transition-colors whitespace-nowrap"
                        >
                          {absenceSubmitting ? <Loader size={13} className="animate-spin" /> : null}
                          Can't attend
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Session cancelled notice */}
                {weekStatusBlocked && (weekStatus!.status === "session_cancelled" || weekStatus!.status === "year_cancelled") && (
                  <div role="status" aria-live="polite" className="flex items-start gap-3 bg-sky-50 border border-sky-200 rounded-xl p-4">
                    <Ban size={15} className="text-sky-500 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="text-xs font-semibold text-sky-800">Session cancelled this week</p>
                      <p className="text-xs text-sky-700 mt-0.5">{weekStatus!.message}</p>
                    </div>
                  </div>
                )}

                {/* Filter bar — hidden once a meal is chosen, when absent, or when blocked */}
                {attending && !selectedStudent?.optedOutOfCatering && !weekStatusBlocked && weeklyMenu.length > 0 && !weeklyMenu.some(m => m.alreadyRequested) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedStudent?.dietaryRestrictions && selectedStudent.dietaryRestrictions.length > 0 && (
                      <button
                        onClick={() => setMenuSuitableOnly(v => !v)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                          menuSuitableOnly
                            ? "bg-brand text-white border-brand shadow-sm"
                            : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-800"
                        }`}
                      >
                        <CheckCircle size={12} />
                        Suitable for me
                      </button>
                    )}

                    {allMenuTags.map(tag => {
                      const active = menuTagFilters.has(tag);
                      return (
                        <button
                          key={tag}
                          onClick={() => {
                            setMenuTagFilters(prev => {
                              const next = new Set(prev);
                              active ? next.delete(tag) : next.add(tag);
                              return next;
                            });
                          }}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                            active
                              ? "bg-brand/10 text-brand border-brand/20 shadow-sm"
                              : "bg-white text-slate-500 border-slate-200 hover:border-slate-300 hover:text-slate-700"
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}

                    {(menuTagFilters.size > 0 || menuSuitableOnly) && (
                      <>
                        <button
                          onClick={() => { setMenuTagFilters(new Set()); setMenuSuitableOnly(false); }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold text-slate-400 hover:text-slate-600 transition-colors ml-auto"
                        >
                          <X size={12} /> Clear
                        </button>
                        <span className="text-xs text-slate-400">
                          {filteredMenu.length} of {weeklyMenu.length} shown
                        </span>
                      </>
                    )}
                  </div>
                )}

                {attending && !selectedStudent?.optedOutOfCatering && !weekStatusBlocked && weeklyMenu.length === 0 ? (
                  <div className="text-center py-16 bg-white rounded-2xl border border-slate-200 text-slate-400">
                    <UtensilsCrossed size={32} className="mx-auto mb-3 opacity-40" />
                    <p className="text-sm">No menu available yet.</p>
                    <p className="text-xs mt-1">Check back closer to your next session.</p>
                  </div>
                ) : attending && !selectedStudent?.optedOutOfCatering && !weekStatusBlocked && weeklyMenu.some(m => m.alreadyRequested) ? (
                  // Meal chosen — show only the chosen card
                  (() => {
                    const chosen = weeklyMenu.find(m => m.alreadyRequested)!;
                    return (
                      <div className="rounded-2xl border border-slate-900 overflow-hidden shadow-md bg-white">
                        <div className="h-1 bg-brand" />
                        <div className="p-5">
                          <div className="flex items-start gap-3 mb-3">
                            <div className="w-10 h-10 rounded-xl bg-brand/10 flex items-center justify-center shrink-0">
                              <Utensils size={16} className="text-brand" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap mb-1">
                                <h4 className="font-bold text-slate-900 text-base leading-tight">{chosen.item.name}</h4>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-brand/10 text-brand rounded-full text-[10px] font-semibold">
                                  <CheckCircle size={11} /> Your pick
                                </span>
                              </div>
                              <p className="text-xs text-slate-500 leading-relaxed">{chosen.item.description}</p>
                            </div>
                          </div>

                          {chosen.item.dietaryTags.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mb-3">
                              {chosen.item.dietaryTags.map((tag) => (
                                <span key={tag} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-slate-50 text-slate-600 border-slate-200">
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}

                          {chosen.item.contains && chosen.item.contains.length > 0 && (
                            <p className="text-[10px] text-slate-400 mb-3">
                              <span className="font-semibold text-slate-500">Contains:</span> {chosen.item.contains.join(", ")}
                            </p>
                          )}

                          <div className="flex items-center gap-2 px-3 py-2.5 bg-brand/5 rounded-xl border border-brand/20">
                            <CheckCircle size={15} className="text-brand shrink-0" />
                            <span className="text-sm text-brand font-medium">Selected for {chosen.sessionDay}</span>
                            {chosen.requestReason?.includes("VO") && (
                              <span className="ml-auto text-[10px] font-semibold px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded-full">Vegetarian option</span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()
                ) : !weekStatusBlocked && filteredMenu.length === 0 ? (
                  <div className="text-center py-12 bg-white rounded-2xl border border-slate-200 text-slate-400">
                    <Filter size={28} className="mx-auto mb-3 opacity-40" />
                    <p className="text-sm font-medium text-slate-500">No items match your filters</p>
                    <button
                      onClick={() => { setMenuTagFilters(new Set()); setMenuSuitableOnly(false); }}
                      className="mt-3 text-xs text-brand hover:underline font-medium"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : attending && !selectedStudent?.optedOutOfCatering && !weekStatusBlocked ? (
                  <>
                    <div className="grid gap-4 lg:grid-cols-2">
                      {filteredMenu.map((menuItem) => {
                        const suitable = isItemSuitable(menuItem.item, selectedStudent?.dietaryRestrictions || []);
                        const busy = submitting[menuItem.item.id];
                        return (
                          <div
                            key={menuItem.item.id}
                            className={`relative rounded-2xl border overflow-hidden transition-all duration-200 ${
                              suitable
                                ? "border-slate-200 bg-white hover:border-slate-400 hover:shadow-md shadow-sm"
                                : "border-slate-200 bg-slate-50 opacity-50"
                            }`}
                          >
                            <div className={`h-1 ${suitable ? "bg-brand" : "bg-slate-200"}`} />

                            <div className="p-5">
                              <div className="flex items-start gap-3 mb-3">
                                <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                                  <Utensils size={16} className="text-slate-400" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap mb-1">
                                    <h4 className="font-bold text-slate-900 text-base leading-tight">{menuItem.item.name}</h4>
                                    {!suitable && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 text-slate-500 rounded-full text-[10px] font-semibold">
                                        Not suitable
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-slate-500 leading-relaxed">{menuItem.item.description}</p>
                                </div>
                              </div>

                              {menuItem.item.dietaryTags.filter(t => t !== "VO").length > 0 && (
                                <div className="flex flex-wrap gap-1.5 mb-3">
                                  {menuItem.item.dietaryTags.filter(t => t !== "VO").map((tag) => (
                                    <span key={tag} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-slate-50 text-slate-600 border-slate-200">
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {menuItem.item.contains && menuItem.item.contains.length > 0 && (
                                <p className="text-[10px] text-slate-400 mb-3">
                                  <span className="font-semibold text-slate-500">Contains:</span> {menuItem.item.contains.join(", ")}
                                </p>
                              )}

                              {/* VO toggle — only shown if item has a vegetarian option */}
                              {suitable && menuItem.item.dietaryTags.includes("VO") && (
                                <button
                                  onClick={() => setVoSelected(prev => ({ ...prev, [menuItem.item.id]: !prev[menuItem.item.id] }))}
                                  className={`w-full flex items-center justify-between gap-2 mb-3 px-3 py-2 rounded-lg border transition-colors ${
                                    voSelected[menuItem.item.id]
                                      ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                                      : "bg-slate-50 border-slate-200 text-slate-600"
                                  }`}
                                >
                                  <span className="text-xs font-semibold">Vegetarian option (VO)</span>
                                  <div className={`relative w-8 h-4 rounded-full transition-colors shrink-0 ${voSelected[menuItem.item.id] ? "bg-emerald-500" : "bg-slate-300"}`}>
                                    <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-transform ${voSelected[menuItem.item.id] ? "translate-x-4" : "translate-x-0.5"}`} />
                                  </div>
                                </button>
                              )}

                              {suitable ? (
                                <button
                                  onClick={() => submitMealRequest(menuItem.item.id, false, voSelected[menuItem.item.id] ?? false)}
                                  disabled={busy}
                                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-dark active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {busy ? <Loader size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                                  {busy ? "Selecting…" : voSelected[menuItem.item.id] ? "Choose (vegetarian)" : "Choose this meal"}
                                </button>
                              ) : (
                                <div className="px-3 py-2 bg-slate-100 rounded-xl">
                                  <span className="text-xs text-slate-400 font-medium">Doesn't meet dietary requirements</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-start gap-3 bg-slate-50 rounded-xl p-4 border border-slate-100">
                      <Info size={15} className="text-slate-400 shrink-0 mt-0.5" />
                      <p className="text-xs text-slate-500 leading-relaxed">
                        If you don't make a selection, we'll automatically assign a meal that meets your dietary requirements before the session.
                        {selectedStudent?.dietaryRestrictions && selectedStudent.dietaryRestrictions.length > 0 && (
                          <span className="ml-1 font-medium text-brand">
                            Your dietary requirements ({selectedStudent.dietaryRestrictions.join(", ")}) are applied automatically.
                          </span>
                        )}
                      </p>
                    </div>
                  </>
                ) : null}
              </>
            )}

            {/* ── RATE MEALS ─────────────────────────────────────────────── */}
            {activeTab === "rate" && (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">Rate Your Meals</h2>
                    <p className="text-sm text-slate-500">{unratedCount} meal{unratedCount !== 1 ? 's' : ''} waiting for your rating</p>
                  </div>
                </div>

                {pastMeals.filter(m => !m.existingRating).length === 0 ? (
                  <div className="text-center py-16 bg-white rounded-2xl border border-slate-200 text-slate-400">
                    <CheckCircle size={32} className="mx-auto mb-3 text-brand" />
                    <p className="text-sm font-medium text-brand">All caught up!</p>
                    <p className="text-xs mt-1">You've rated all your past meals</p>
                  </div>
                ) : (
                  <div className="grid gap-4">
                    {pastMeals.filter(m => !m.existingRating).map((meal) => (
                      <div key={`${meal.orderId}-${meal.menuItemId}`}
                        className={`bg-white rounded-2xl border shadow-sm overflow-hidden transition-all ${
                          ratingForm?.orderId === meal.orderId ? "border-brand/50 ring-2 ring-brand/10" : "border-slate-200"
                        }`}
                      >
                        <div className="h-1 bg-gradient-to-r from-slate-500 to-brand" />
                        <div className="p-5">
                          <div className="flex items-start justify-between gap-4 mb-4">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-2">
                                <span className="text-xs font-medium px-2 py-0.5 bg-brand-light text-brand rounded">{meal.dayOfWeek}</span>
                                <span className="text-xs text-slate-400">{new Date(meal.date).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}</span>
                              </div>
                              <h4 className="font-semibold text-slate-900 text-lg">{meal.menuItemName}</h4>
                              <p className="text-sm text-slate-500">{getSchoolName(meal.school)}</p>
                            </div>
                            <span className="px-3 py-1 bg-slate-100 text-slate-600 rounded-full text-xs font-semibold">Needs Rating</span>
                          </div>

                          {ratingForm?.orderId === meal.orderId ? (
                            <div className="pt-4 border-t border-slate-100 space-y-4">
                              <div>
                                <label className="text-sm font-semibold text-slate-700 block mb-3">How was it?</label>
                                <div className="flex gap-2">
                                  {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                      key={star}
                                      onClick={() => setRatingForm({ ...ratingForm, rating: star })}
                                      className={`flex-1 py-3 rounded-xl transition-all text-center ${
                                        star <= ratingForm.rating
                                          ? "bg-slate-600 text-white shadow-lg scale-105"
                                          : "bg-slate-100 text-slate-400 hover:bg-slate-200"
                                      }`}
                                    >
                                      <Star size={22} className="mx-auto mb-1" fill={star <= ratingForm.rating ? "currentColor" : "none"} />
                                      <span className="text-[10px] font-medium">{star}</span>
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div>
                                <label className="text-sm font-semibold text-slate-700 block mb-2">Tags</label>
                                <div className="flex flex-wrap gap-1.5">
                                  {RATING_TAGS.map((tag) => (
                                    <button
                                      key={tag.value}
                                      onClick={() => {
                                        const newTags = ratingForm.selectedTags.includes(tag.value)
                                          ? ratingForm.selectedTags.filter(t => t !== tag.value)
                                          : [...ratingForm.selectedTags, tag.value];
                                        setRatingForm({ ...ratingForm, selectedTags: newTags });
                                      }}
                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                                        ratingForm.selectedTags.includes(tag.value) ? tag.color : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                                      }`}
                                    >
                                      {tag.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <textarea
                                value={ratingForm.feedback}
                                onChange={(e) => setRatingForm({ ...ratingForm, feedback: e.target.value })}
                                placeholder="Any comments? (optional)"
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-2 focus:ring-brand/30 resize-none"
                                rows={2}
                              />

                              <div className="flex gap-2">
                                <button onClick={submitRating} disabled={ratingForm.rating === 0}
                                  className="flex-1 py-2.5 bg-brand text-white rounded-xl text-sm font-semibold hover:bg-brand/90 disabled:opacity-40 transition-colors">
                                  Submit Rating
                                </button>
                                <button onClick={() => setRatingForm(null)}
                                  className="px-4 py-2.5 text-sm text-slate-500 hover:text-slate-700 transition-colors">
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              onClick={() => setRatingForm({ orderId: meal.orderId, sessionId: meal.sessionId, menuItemId: meal.menuItemId, rating: 0, feedback: "", selectedTags: [] })}
                              className="w-full py-2.5 bg-slate-50 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-100 transition-colors flex items-center justify-center gap-2"
                            >
                              <Star size={16} /> Rate This Meal
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ── HISTORY ─────────────────────────────────────────────── */}
            {activeTab === "history" && (
              <>
                <h2 className="text-lg font-bold text-slate-900 mb-4">Meal History</h2>
                
                {pastMeals.length === 0 ? (
                  <div className="text-center py-16 bg-white rounded-2xl border border-slate-200 text-slate-400">
                    <UtensilsCrossed size={32} className="mx-auto mb-3 opacity-40" />
                    <p className="text-sm">No meal history yet.</p>
                    <p className="text-xs mt-1">Your meals will appear here after your first session.</p>
                  </div>
                ) : (
                  <div className="grid gap-4">
                    {pastMeals.map((meal) => (
                      <div
                        key={`${meal.orderId}-${meal.menuItemId}`}
                        className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
                      >
                        <div className="h-1 bg-brand" />
                        <div className="p-5">
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-2">
                                <span className="text-xs font-medium px-2 py-0.5 bg-brand-light text-brand rounded">
                                  {meal.dayOfWeek}
                                </span>
                                <span className="text-xs text-slate-400">
                                  {new Date(meal.date).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}
                                </span>
                              </div>
                              <h4 className="font-semibold text-slate-900 text-lg">{meal.menuItemName}</h4>
                              <p className="text-sm text-slate-500">{getSchoolName(meal.school)}</p>
                            </div>

                            <div>
                              {meal.existingRating ? (
                                <div className="flex items-center gap-2 px-4 py-2 bg-brand/5 text-brand rounded-lg">
                                  <div className="flex">
                                    {[1, 2, 3, 4, 5].map((star) => (
                                      <Star
                                        key={star}
                                        size={14}
                                        className={star <= meal.existingRating!.rating ? "fill-current" : "text-brand/20"}
                                      />
                                    ))}
                                  </div>
                                  <span className="text-sm font-medium">{meal.existingRating.rating}/5</span>
                                </div>
                              ) : (
                                <Button size="sm" onClick={() => setRatingForm({
                                  orderId: meal.orderId,
                                  sessionId: meal.sessionId,
                                  menuItemId: meal.menuItemId,
                                  rating: 0,
                                  feedback: "",
                                  selectedTags: [],
                                })}>
                                  Rate Meal
                                </Button>
                              )}
                            </div>
                          </div>

                          {meal.existingRating && meal.existingRating.tags.length > 0 && (
                            <div className="mt-4 flex flex-wrap gap-2">
                              {meal.existingRating.tags.map((tag) => {
                                const tagInfo = RATING_TAGS.find(t => t.value === tag);
                                return (
                                  <span
                                    key={tag}
                                    className={`text-[10px] px-2 py-0.5 rounded-full ${tagInfo?.color || "bg-slate-100 text-slate-600"}`}
                                  >
                                    {tagInfo?.label || tag}
                                  </span>
                                );
                              })}
                            </div>
                          )}

                          {meal.existingRating?.feedback && (
                            <p className="mt-4 text-sm text-slate-600 italic bg-slate-50 p-3 rounded-lg">
                              &ldquo;{meal.existingRating.feedback}&rdquo;
                            </p>
                          )}

                          {ratingForm?.orderId === meal.orderId && ratingForm?.menuItemId === meal.menuItemId && (
                            <div className="mt-4 pt-4 border-t border-slate-200">
                              <h5 className="text-sm font-medium text-slate-900 mb-3">Rate Your Meal</h5>

                              <div className="mb-4">
                                <label className="text-sm font-medium text-slate-700 block mb-2">Rating</label>
                                <div className="flex gap-2">
                                  {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                      key={star}
                                      onClick={() => setRatingForm({ ...ratingForm, rating: star })}
                                      className={`w-12 h-12 rounded-lg transition-colors ${
                                        star <= ratingForm.rating
                                          ? "bg-slate-600 text-white"
                                          : "bg-slate-100 text-slate-400 hover:bg-slate-200"
                                      }`}
                                    >
                                      <Star size={24} className="mx-auto" fill={star <= ratingForm.rating ? "currentColor" : "none"} />
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="mb-4">
                                <label className="text-sm font-medium text-slate-700 block mb-2">Tags</label>
                                <div className="flex flex-wrap gap-2">
                                  {RATING_TAGS.map((tag) => (
                                    <button
                                      key={tag.value}
                                      onClick={() => {
                                        const newTags = ratingForm.selectedTags.includes(tag.value)
                                          ? ratingForm.selectedTags.filter(t => t !== tag.value)
                                          : [...ratingForm.selectedTags, tag.value];
                                        setRatingForm({ ...ratingForm, selectedTags: newTags });
                                      }}
                                      className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${
                                        ratingForm.selectedTags.includes(tag.value)
                                          ? tag.color
                                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                      }`}
                                    >
                                      {tag.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="mb-4">
                                <label className="text-sm font-medium text-slate-700 block mb-2">Feedback (Optional)</label>
                                <textarea
                                  value={ratingForm.feedback}
                                  onChange={(e) => setRatingForm({ ...ratingForm, feedback: e.target.value })}
                                  placeholder="How was your meal?"
                                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-2 focus:ring-brand/30 resize-none"
                                  rows={3}
                                />
                              </div>

                              <div className="flex gap-2">
                                <Button
                                  onClick={submitRating}
                                  disabled={ratingForm.rating === 0}
                                  size="sm"
                                >
                                  Submit Rating
                                </Button>
                                <Button variant="secondary" size="sm" onClick={() => setRatingForm(null)}>
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
