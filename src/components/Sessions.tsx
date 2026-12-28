import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { dataService } from "../services/dataService";
import { useToast } from "../components/ui/Toast";
import { sortByDayOfWeek, formatTime } from "../utils/format";
import type { Session, Caterer, OnsiteManager, School, Student, Order, Absence } from "../types";
import { 
  MapPin, 
  Clock, 
  User, 
  ChefHat, 
  Loader, 
  Plus, 
  Pencil, 
  ChevronLeft,
  ChevronRight,
  Calendar,
  AlertCircle,
  Users,
  Package,
  ArrowRight,
  Mail
} from "lucide-react";

const DAYS_OF_WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const emptySession = { 
  school: "" as string, 
  dayOfWeek: "Monday" as string, 
  startTime: "15:30" as string, 
  endTime: "17:30" as string, 
  dinnerBreakTime: "16:15" as string, 
  deliveryTime: "16:05" as string,
  deliveryInstructions: "" as string,
  building: "" as string, 
  room: "" as string, 
  catererId: "" as string, 
  onsiteManagerId: "" as string, 
  term: "Term 2 2026" as string, 
  weekPattern: "weekly" as string, 
  status: "active" as string 
};

function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function formatWeekRange(weekStart: Date): string {
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 4);
  return `${weekStart.toLocaleDateString("en-AU", { day: "numeric", month: "short" })} - ${weekEnd.toLocaleDateString("en-AU", { day: "numeric", month: "short" })}`;
}

function getWeekDates(weekStart: Date): Date[] {
  return DAYS_OF_WEEK.map((_, i) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    return d;
  });
}

function formatDateKey(date: Date): string {
  return date.toISOString().split("T")[0];
}

export default function Sessions() {
  const navigate = useNavigate();
  const { toast } = useToast();
  
  const [sessions, setSessions] = useState<Session[]>([]);
  const [caterers, setCaterers] = useState<Caterer[]>([]);
  const [managers, setManagers] = useState<OnsiteManager[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentWeek, setCurrentWeek] = useState<Date>(getWeekStart(new Date()));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editSession, setEditSession] = useState<Session | null>(null);
  const [form, setForm] = useState<any>(emptySession);
  const [saving, setSaving] = useState(false);
  const [requestCatererModal, setRequestCatererModal] = useState(false);
  const [requestCatererForm, setRequestCatererForm] = useState({ email: "", name: "" });
  const [requestingCaterer, setRequestingCaterer] = useState(false);
  const [requestCatererSession, setRequestCatererSession] = useState<Session | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [s, c, m, sch, stu, o, a] = await Promise.all([
        dataService.getSessions(),
        dataService.getCaterers(),
        dataService.getOnsiteManagers(),
        dataService.getSchools(),
        dataService.getStudents(),
        dataService.getOrders(),
        dataService.getAbsences()
      ]);
      setSessions(s);
      setCaterers(c);
      setManagers(m);
      setSchools(sch);
      setStudents(stu);
      setOrders(o);
      setAbsences(a);
    } catch { toast("error", "Failed to load sessions"); }
    finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { loadData(); }, [loadData]);

  const weekDates = useMemo(() => getWeekDates(currentWeek), [currentWeek]);
  const weekRange = useMemo(() => formatWeekRange(currentWeek), [currentWeek]);

  const sessionsByDay = useMemo(() => {
    const active = sessions.filter(s => s.status === "active");
    const sorted = sortByDayOfWeek(active);
    return DAYS_OF_WEEK.map(day => ({
      day,
      sessions: sorted.filter(s => s.dayOfWeek === day)
    }));
  }, [sessions]);

  const getSessionDate = (session: Session, weekStart: Date) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + DAYS_OF_WEEK.indexOf(session.dayOfWeek));
    return formatDateKey(d);
  };

  const getAbsentIds = (session: Session) => new Set(
    absences
      .filter(a => a.sessionId === session.id && a.date === getSessionDate(session, currentWeek))
      .map(a => a.studentId)
  );

  const getStudentCount = (session: Session) => {
    const absentIds = getAbsentIds(session);
    return students.filter(s => s.enrolledSessionIds.includes(session.id) && !absentIds.has(s.id)).length;
  };
  
  const getOrderForSession = (sessionId: string, weekStart: Date) => {
    const weekKey = formatDateKey(weekStart);
    return orders.find(o => o.sessionId === sessionId && o.weekStartDate === weekKey);
  };

  const navigateWeek = (direction: number) => {
    const newWeek = new Date(currentWeek);
    newWeek.setDate(newWeek.getDate() + direction * 7);
    setCurrentWeek(getWeekStart(newWeek));
  };

  const openAdd = () => {
    setEditSession(null);
    setForm({ 
      ...emptySession, 
      school: schools[0]?.id ?? "",
      catererId: caterers[0]?.id ?? "", 
      onsiteManagerId: managers[0]?.id ?? "", 
      building: "Main Building", 
      room: "101" 
    });
    setModalOpen(true);
  };

  const openEdit = (s: Session) => {
    setEditSession(s);
    setForm({ 
      school: s.school, 
      dayOfWeek: s.dayOfWeek, 
      startTime: s.startTime, 
      endTime: s.endTime, 
      dinnerBreakTime: s.dinnerBreakTime, 
      deliveryTime: s.deliveryTime || "",
      deliveryInstructions: s.deliveryInstructions || "",
      building: s.building, 
      room: s.room, 
      catererId: s.catererId, 
      onsiteManagerId: s.onsiteManagerId, 
      term: s.term, 
      weekPattern: s.weekPattern, 
      status: s.status 
    });
    setModalOpen(true);
  };

  const openRequestCaterer = (s: Session) => {
    setRequestCatererSession(s);
    setRequestCatererForm({ email: "", name: "" });
    setRequestCatererModal(true);
  };

  const handleRequestCaterer = async () => {
    if (!requestCatererForm.email.trim()) {
      toast("error", "Caterer email is required");
      return;
    }
    if (!requestCatererSession) return;
    setRequestingCaterer(true);
    try {
      await dataService.requestCaterer(requestCatererSession.id, {
        catererEmail: requestCatererForm.email,
        catererName: requestCatererForm.name
      });
      toast("success", "Caterer request email sent successfully");
      setRequestCatererModal(false);
    } catch {
      toast("error", "Failed to send caterer request");
    } finally {
      setRequestingCaterer(false);
    }
  };

  const handleSave = async () => {
    if (!form.building.trim() || !form.room.trim()) { 
      toast("error", "Location is required"); 
      return; 
    }
    setSaving(true);
    try {
      if (editSession) {
        await dataService.updateSession(editSession.id, form);
        toast("success", "Session updated");
      } else {
        await dataService.addSession(form as any);
        toast("success", "Session added");
      }
      setModalOpen(false);
      loadData();
    } catch { toast("error", "Failed to save session"); }
    finally { setSaving(false); }
  };

  const schoolName = (id: string) => schools.find(s => s.id === id)?.name ?? id;
  const schoolAddress = (id: string) => {
    const school = schools.find(s => s.id === id);
    return school?.formattedAddress || school?.address || school?.suburb || "Address not available";
  };
  const catererName = (id: string) => caterers.find(c => c.id === id)?.name ?? "Not assigned";

  if (loading) {
    return (
      <div className="p-4 md:p-6 max-w-7xl mx-auto flex items-center justify-center min-h-[60vh]">
        <Loader className="animate-spin text-brand" size={32} />
      </div>
    );
  }

  const displayDay = selectedDay || new Date().toLocaleDateString("en-AU", { weekday: "long" });
  const currentDaySessions = sessionsByDay.find(d => d.day === displayDay)?.sessions || [];
  const currentDayStudentCount = currentDaySessions.reduce((sum, session) => sum + getStudentCount(session), 0);

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto animate-fade-in">
      {/* Header */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Calendar size={24} className="text-brand" />
            Sessions
          </h1>
          <p className="text-slate-500 mt-1">Manage weekly tutoring sessions and orders</p>
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={() => navigateWeek(-1)} 
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition-all"
          >
            <ChevronLeft size={20} />
          </button>
          <div className="px-4 py-2 bg-white border border-slate-200 rounded-lg font-medium text-slate-900 min-w-[180px] text-center">
            {weekRange}
          </div>
          <button 
            onClick={() => navigateWeek(1)} 
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition-all"
          >
            <ChevronRight size={20} />
          </button>
          <button onClick={openAdd} className="flex items-center gap-2 px-4 py-2 bg-brand text-white rounded-lg font-medium hover:bg-brand-dark transition-all ml-2">
            <Plus size={16} /> Add Session
          </button>
        </div>
      </div>

      {/* Day Tabs */}
      <div className="flex flex-wrap gap-2 mb-6">
        {DAYS_OF_WEEK.map((day, i) => {
          const daySessions = sessionsByDay.find(d => d.day === day)?.sessions || [];
          const isSelected = displayDay === day;
          const date = weekDates[i];
          
          return (
            <button
              key={day}
              onClick={() => setSelectedDay(day)}
              className={`flex flex-col items-center px-4 py-3 rounded-xl border transition-all min-w-[80px] ${
                isSelected 
                  ? "bg-brand text-white border-brand shadow-md" 
                  : "bg-white border-slate-200 hover:border-brand/30 hover:bg-slate-50"
              }`}
            >
              <span className="text-xs uppercase font-medium opacity-80">{day.slice(0, 3)}</span>
              <span className={`text-lg font-bold ${isSelected ? "text-white" : "text-slate-900"}`}>
                {date.getDate()}
              </span>
              {daySessions.length > 0 && (
                <span className={`text-xs mt-1 ${isSelected ? "text-white/80" : "text-slate-500"}`}>
                  {daySessions.length} session{daySessions.length > 1 ? "s" : ""}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Sessions for Selected Day */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{displayDay}'s Sessions</h2>
          <p className="text-sm text-slate-500">{currentDaySessions.length} sessions · {currentDayStudentCount} active students</p>
        </div>

        {currentDaySessions.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-400">
            <Calendar size={32} className="mx-auto mb-3 text-slate-300" />
            <p className="font-medium">No sessions on {displayDay}</p>
            <button onClick={openAdd} className="text-brand hover:underline mt-2 text-sm">
              Add a session
            </button>
          </div>
        ) : (
          <div className="grid gap-4">
            {currentDaySessions.map((session, i) => {
              const studentCount = getStudentCount(session);
              const hasStudents = studentCount > 0;
              const hasCaterer = !!session.catererId;
              const order = getOrderForSession(session.id, currentWeek);
              const hasOrder = !!order;

              return (
                <div 
                  key={session.id} 
                  className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 hover:border-brand/30 hover:shadow-md transition-all animate-fade-in-up"
                  style={{ animationDelay: `${i * 50}ms` }}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-1">
                        <h3 className="text-lg font-semibold text-slate-900">{schoolName(session.school)}</h3>
                        <div className="flex gap-2">
                          {!hasCaterer && (
                            <span className="flex items-center gap-1 text-xs px-2 py-0.5 bg-red-50 text-red-700 rounded-full border border-red-200">
                              <AlertCircle size={10} /> No Caterer
                            </span>
                          )}
                          {!hasStudents && (
                            <span className="flex items-center gap-1 text-xs px-2 py-0.5 bg-slate-50 text-slate-600 rounded-full border border-slate-200">
                              <AlertCircle size={10} /> No Students
                            </span>
                          )}
                          {hasOrder && (
                            <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${
                              order.status === "delivered"
                                ? "bg-brand/5 text-brand border-brand/20"
                                : order.status === "sent"
                                ? "bg-slate-50 text-slate-600 border-slate-200"
                                : "bg-slate-50 text-slate-600 border-slate-200"
                            }`}>
                              <Package size={10} /> {order.status}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* School Address */}
                      <p className="text-xs text-slate-500 mb-3 flex items-start gap-1">
                        <MapPin size={12} className="shrink-0 mt-0.5" />
                        <span className="line-clamp-1">{schoolAddress(session.school)}</span>
                      </p>

                      <div className="flex flex-wrap gap-4 text-sm text-slate-600 mb-3">
                        <span className="flex items-center gap-1">
                          <Clock size={14} className="text-slate-400" />
                          {formatTime(session.startTime)} – {formatTime(session.endTime)}
                        </span>
                        {session.deliveryTime && (
                          <span className="flex items-center gap-1">
                            <Clock size={14} className="text-brand/60" />
                            Delivery {formatTime(session.deliveryTime)}
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <MapPin size={14} className="text-slate-400" />
                          {session.building} {session.room}
                        </span>
                        <span className="flex items-center gap-1">
                          <ChefHat size={14} className="text-slate-400" />
                          {catererName(session.catererId)}
                        </span>
                        <span className="flex items-center gap-1">
                          <Users size={14} className="text-slate-400" />
                          {studentCount} students
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        {!hasCaterer && (
                          <button
                            onClick={() => openRequestCaterer(session)}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 text-red-700 border border-red-200 rounded-lg text-sm font-medium hover:bg-red-100 transition-all"
                          >
                            <Mail size={14} /> Request Caterer
                          </button>
                        )}
                        {!hasOrder ? (
                          <button
                            onClick={() => {
                              if (!session.catererId) {
                                toast("error", "Assign a caterer first");
                                return;
                              }
                              if (!hasStudents) {
                                toast("error", "Add students to this session first");
                                return;
                              }
                              dataService.createOrder(session.id, session.catererId, formatDateKey(currentWeek))
                                .then(() => {
                                  toast("success", "Order generated");
                                  loadData();
                                })
                                .catch((e: Error) => toast("error", e.message || "Failed to generate order"));
                            }}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-brand text-white rounded-lg text-sm font-medium hover:bg-brand-dark transition-all"
                          >
                            <Package size={14} /> Generate Order
                          </button>
                        ) : (
                          <button
                            onClick={() => navigate(`/orders?order=${order.id}`)}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-200 transition-all"
                          >
                            View Order <ArrowRight size={14} />
                          </button>
                        )}
                        <button
                          onClick={() => navigate(`/schools/${session.school}/sessions/${session.id}`)}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-brand border border-brand/30 rounded-lg text-sm font-medium hover:bg-brand/5 transition-all"
                        >
                          <User size={14} /> Roster
                        </button>
                      </div>

                      {/* Session Status Bar */}
                      <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-4 text-xs text-slate-500">
                        <span className="flex items-center gap-1">
                          <span className={`w-2 h-2 rounded-full ${hasStudents ? "bg-emerald-400" : "bg-red-400"}`} />
                          {hasStudents ? `${studentCount} students enrolled` : "No students"}
                        </span>
                        <span className="flex items-center gap-1">
                          <span className={`w-2 h-2 rounded-full ${hasCaterer ? "bg-emerald-400" : "bg-red-400"}`} />
                          {hasCaterer ? "Caterer assigned" : "No caterer"}
                        </span>
                        <span className="flex items-center gap-1">
                          <span className={`w-2 h-2 rounded-full ${hasOrder ? "bg-emerald-400" : "bg-amber-400"}`} />
                          {hasOrder ? `Order ${order.status}` : "No order"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-start gap-2">
                      <button 
                        onClick={() => openEdit(session)}
                        className="p-2 rounded-lg text-slate-400 hover:text-brand hover:bg-brand/5 transition-all"
                      >
                        <Pencil size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* All Sessions Summary */}
      <div className="mt-8 pt-6 border-t border-slate-200">
        <h2 className="text-lg font-semibold text-slate-900 mb-4">All Active Sessions</h2>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {DAYS_OF_WEEK.map(day => {
            const daySessions = sessionsByDay.find(d => d.day === day)?.sessions || [];
            const totalStudents = daySessions.reduce((sum, s) => sum + getStudentCount(s), 0);
            
            return (
              <div key={day} className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-xs text-slate-500 uppercase font-medium mb-1">{day}</p>
                <p className="text-2xl font-bold text-slate-900">{daySessions.length}</p>
                <p className="text-sm text-slate-500">{totalStudents} students</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Request Caterer Modal */}
      {requestCatererModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full">
            <div className="p-6">
              <h2 className="text-xl font-semibold text-slate-900 mb-4">
                Request Caterer
              </h2>
              <p className="text-sm text-slate-500 mb-4">
                Send an email to a caterer to request catering for{" "}
                <strong>{schoolName(requestCatererSession?.school || "")}</strong> on{" "}
                <strong>{requestCatererSession?.dayOfWeek}</strong>.
              </p>
              <div className="space-y-4">
                <div>
                  <label className="text-xs text-slate-500 uppercase font-medium block mb-1">
                    Caterer Email <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    value={requestCatererForm.email}
                    onChange={e => setRequestCatererForm(f => ({ ...f, email: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30"
                    placeholder="caterer@example.com"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-500 uppercase font-medium block mb-1">
                    Caterer Name (optional)
                  </label>
                  <input
                    type="text"
                    value={requestCatererForm.name}
                    onChange={e => setRequestCatererForm(f => ({ ...f, name: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30"
                    placeholder="e.g. Fresh Catering Co"
                  />
                </div>
                <div className="flex justify-end gap-3 pt-4 border-t">
                  <button
                    onClick={() => setRequestCatererModal(false)}
                    className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleRequestCaterer}
                    disabled={requestingCaterer}
                    className="px-4 py-2 text-sm bg-brand text-white rounded-lg font-medium hover:bg-brand-dark transition-all disabled:opacity-50 flex items-center gap-2"
                  >
                    {requestingCaterer && <Loader size={14} className="animate-spin" />}
                    <Mail size={14} /> Send Request
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full max-h-[80vh] overflow-y-auto">
            <div className="p-6">
              <h2 className="text-xl font-semibold text-slate-900 mb-4">
                {editSession ? "Edit Session" : "Add Session"}
              </h2>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-slate-500 uppercase font-medium block mb-1">School</label>
                    <select 
                      value={form.school} 
                      onChange={e => setForm((f: any) => ({ ...f, school: e.target.value }))} 
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30"
                    >
                      {schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Day</label>
                    <select 
                      value={form.dayOfWeek} 
                      onChange={e => setForm((f: any) => ({ ...f, dayOfWeek: e.target.value }))} 
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30"
                    >
                      {DAYS_OF_WEEK.map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Start</label>
                    <input 
                      type="time" 
                      value={form.startTime} 
                      onChange={e => setForm((f: any) => ({ ...f, startTime: e.target.value }))} 
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" 
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 uppercase font-medium block mb-1">End</label>
                    <input 
                      type="time" 
                      value={form.endTime} 
                      onChange={e => setForm((f: any) => ({ ...f, endTime: e.target.value }))} 
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" 
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Dinner</label>
                    <input 
                      type="time" 
                      value={form.dinnerBreakTime} 
                      onChange={e => setForm((f: any) => ({ ...f, dinnerBreakTime: e.target.value }))} 
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" 
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Delivery Time</label>
                    <input 
                      type="time" 
                      value={form.deliveryTime || ""} 
                      onChange={e => setForm((f: any) => ({ ...f, deliveryTime: e.target.value }))} 
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" 
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Delivery Notes</label>
                    <input 
                      type="text" 
                      value={form.deliveryInstructions || ""} 
                      onChange={e => setForm((f: any) => ({ ...f, deliveryInstructions: e.target.value }))} 
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" 
                      placeholder="e.g. Meet at main reception" 
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Building</label>
                    <input 
                      type="text" 
                      value={form.building} 
                      onChange={e => setForm((f: any) => ({ ...f, building: e.target.value }))} 
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" 
                      placeholder="e.g. Main Building" 
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Room</label>
                    <input 
                      type="text" 
                      value={form.room} 
                      onChange={e => setForm((f: any) => ({ ...f, room: e.target.value }))} 
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" 
                      placeholder="e.g. A.101" 
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Caterer</label>
                    <select 
                      value={form.catererId} 
                      onChange={e => setForm((f: any) => ({ ...f, catererId: e.target.value }))} 
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30"
                    >
                      <option value="">Select...</option>
                      {caterers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Manager</label>
                    <select 
                      value={form.onsiteManagerId} 
                      onChange={e => setForm((f: any) => ({ ...f, onsiteManagerId: e.target.value }))} 
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30"
                    >
                      <option value="">Select...</option>
                      {managers.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </div>
                </div>
                <div className="flex justify-end gap-3 pt-4 border-t">
                  <button 
                    onClick={() => setModalOpen(false)} 
                    className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={handleSave} 
                    disabled={saving}
                    className="px-4 py-2 text-sm bg-brand text-white rounded-lg font-medium hover:bg-brand-dark transition-all disabled:opacity-50 flex items-center gap-2"
                  >
                    {saving && <Loader size={14} className="animate-spin" />}
                    {editSession ? "Save Changes" : "Add Session"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
