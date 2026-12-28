import { useState, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { dataService } from "../services/dataService";
import Badge from "../components/ui/Badge";
import Modal from "../components/ui/Modal";
import { useToast } from "../components/ui/Toast";
import type { DietaryRestriction } from "../types";
import { sortByDayOfWeek, formatTime } from "../utils/format";
import { getNextMonday, generateNextWeekOrders } from "../logic/orderGenerator";
import {
  School, MapPin, Phone, Clock, ChevronDown,
  Truck, Loader, ArrowLeft, Archive, UserPlus, Navigation
} from "lucide-react";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

export default function SchoolOperations() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { schools, sessions, students, caterers, managers, exclusions, absences, mealRequests, refresh } = useApp();
  const { toast } = useToast();

  const school = schools.find(s => s.id === id);
  const [expandedDay, setExpandedDay] = useState(DAYS[0]);

  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [addSessionSessionId, setAddSessionSessionId] = useState("");
  const [studentForm, setStudentForm] = useState({ name: "", yearLevel: "10", email: "", dietaryRestrictions: "" });
  const [saving, setSaving] = useState(false);

  const schoolSessions = useMemo(() => sortByDayOfWeek(sessions.filter(s => s.school === id && s.status === "active")), [sessions, id]);
  const schoolStudents = useMemo(() => students.filter(s => s.school === id), [students, id]);
  const schoolManagers = useMemo(() => managers.filter(m => m.schoolId === id), [managers, id]);

  const nextMonday = useMemo(() => getNextMonday(), []);
  const orderPreviews = useMemo(() => generateNextWeekOrders(schoolSessions, caterers, managers, students, exclusions, absences, nextMonday, mealRequests), [schoolSessions, caterers, managers, students, exclusions, absences, nextMonday, mealRequests]);

  const sessionsByDay = useMemo(() => {
    const map: Record<string, typeof schoolSessions> = {};
    for (const day of DAYS) map[day] = schoolSessions.filter(s => s.dayOfWeek === day);
    return map;
  }, [schoolSessions]);

  const openAddStudent = (sessionId: string) => {
    setAddSessionSessionId(sessionId);
    setStudentForm({ name: "", yearLevel: "10", email: "", dietaryRestrictions: "" });
    setStudentModalOpen(true);
  };

  const handleAddStudent = async () => {
    if (!studentForm.name.trim()) { toast("error", "Name required"); return; }
    setSaving(true);
    try {
      await dataService.addStudent({
        name: studentForm.name, school: id!, yearLevel: parseInt(studentForm.yearLevel) || 10,
        ...(studentForm.email.trim() && { email: studentForm.email.trim() }),
        dietaryRestrictions: studentForm.dietaryRestrictions
          ? studentForm.dietaryRestrictions.split(",").map(s => s.trim()).filter(Boolean) as DietaryRestriction[]
          : [],
        optedOutOfCatering: false,
        tastePreferences: [], notes: "", enrolledSessionIds: [addSessionSessionId],
      });
      toast("success", "Student added to session");
      setStudentModalOpen(false); refresh();
    } catch { toast("error", "Failed to add student"); }
    finally { setSaving(false); }
  };

  const handleArchiveSession = async (sessionId: string) => {
    try { await dataService.archiveSession(sessionId); toast("success", "Session archived"); refresh(); }
    catch { toast("error", "Failed to archive"); }
  };

  if (!school) return <div className="p-6 text-center"><Loader className="animate-spin text-brand mx-auto" size={32} /></div>;

  const assignedCaterer = schoolSessions[0] ? caterers.find(c => c.id === schoolSessions[0].catererId) : null;
  const schoolLocation = school.formattedAddress || [school.address, school.suburb].filter(Boolean).join(", ") || "Address not available";

  return (
    <div className="h-full flex flex-col animate-fade-in overflow-hidden">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate("/schools")}
            className="flex items-center gap-2 px-3 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-all"
          >
            <ArrowLeft size={18} />
            <span className="text-sm font-medium">Back to Schools</span>
          </button>
          <div className="h-6 w-px bg-slate-200" />
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <School size={20} className="text-brand" />
              {school.name}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5 flex items-center gap-1">
              <MapPin size={14} className="text-brand" />
              {schoolLocation}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {(school.latitude && school.longitude) && (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${school.latitude},${school.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-3 py-2 text-brand hover:text-brand-dark text-sm font-medium transition-all"
            >
              <Navigation size={16} /> Get Directions
            </a>
          )}
          <div className="flex gap-2">
            <Badge variant="brand">{schoolSessions.length} sessions</Badge>
            <Badge>{schoolStudents.length} students</Badge>
          </div>
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-7xl mx-auto space-y-6">

      {/* Info Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
            <School size={16} className="text-brand" /> School Information
          </h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Name</span><span className="font-medium text-slate-900">{school.name}</span></div>
            <div className="flex justify-between gap-4"><span className="text-slate-500">Location</span><span className="font-medium text-slate-900 text-right max-w-[240px]">{schoolLocation}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Students</span><span className="font-medium text-slate-900">{schoolStudents.length}</span></div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
            <Clock size={16} className="text-brand" /> Session Details
          </h3>
          {schoolSessions.length > 0 ? (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Days</span><span className="font-medium text-slate-900">{[...new Set(schoolSessions.map(s => s.dayOfWeek))].join(", ")}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Time</span><span className="font-medium text-slate-900">{formatTime(schoolSessions[0].startTime)} – {formatTime(schoolSessions[0].endTime)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Dinner Break</span><span className="font-medium text-slate-900">{formatTime(schoolSessions[0].dinnerBreakTime)}</span></div>
              {schoolSessions[0].deliveryTime && <div className="flex justify-between"><span className="text-slate-500">Delivery</span><span className="font-medium text-slate-900">{formatTime(schoolSessions[0].deliveryTime)}</span></div>}
              <div className="flex justify-between"><span className="text-slate-500">Location</span><span className="font-medium text-slate-900">{schoolSessions[0].building} {schoolSessions[0].room}</span></div>
            </div>
          ) : <p className="text-sm text-slate-400">No sessions configured</p>}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
            <Phone size={16} className="text-brand" /> Manager Contact
          </h3>
          {schoolManagers.length > 0 ? (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Name</span><span className="font-medium text-slate-900">{schoolManagers[0].name}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Phone</span><span className="font-medium text-brand">{schoolManagers[0].phone}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Email</span><span className="font-medium text-slate-900 text-xs">{schoolManagers[0].email || "—"}</span></div>
            </div>
          ) : <p className="text-sm text-slate-400">No manager assigned</p>}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
            <Truck size={16} className="text-brand" /> Assigned Caterer
          </h3>
          {assignedCaterer ? (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Name</span><span className="font-medium text-slate-900">{assignedCaterer.name}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Contact</span><span className="font-medium text-slate-900">{assignedCaterer.contactPerson}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Phone</span><span className="font-medium text-brand">{assignedCaterer.phone}</span></div>
            </div>
          ) : <p className="text-sm text-slate-400">No caterer assigned</p>}
        </div>
      </div>

      {/* Sessions by Day */}
      <div className="space-y-4">
        {DAYS.map((day) => {
          const daySessions = sessionsByDay[day];
          if (daySessions.length === 0) return null;
          const isExpanded = expandedDay === day;

          return (
            <div key={day} className="bg-white rounded-xl border border-slate-200 shadow-sm shadow-sm overflow-hidden">
              <button onClick={() => setExpandedDay(isExpanded ? "" : day)}
                className="w-full flex items-center justify-between px-5 py-3 hover:bg-slate-50 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-brand-light text-brand flex items-center justify-center text-sm font-bold">{day.slice(0, 2)}</div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{day}</p>
                    <p className="text-xs text-slate-400">{daySessions.length} session{daySessions.length !== 1 ? "s" : ""}</p>
                  </div>
                </div>
                <ChevronDown size={18} className={`text-slate-400 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
              </button>

              {isExpanded && (
                <div className="border-t border-slate-100 px-5 py-4 space-y-3">
                  {daySessions.map((session) => {
                    const order = orderPreviews.find(o => o.session.id === session.id);
                    const enrolledStudents = schoolStudents.filter(s => s.enrolledSessionIds.includes(session.id));

                    return (
                      <div key={session.id} className="border border-slate-200 rounded-xl overflow-hidden hover:border-brand/30 transition-colors cursor-pointer group"
                        onClick={() => navigate(`/schools/${id}/sessions/${session.id}`)}>
                        <div className="flex items-center justify-between px-4 py-3 bg-slate-50/50">
                          <div className="flex items-center gap-3">
                            <Clock size={14} className="text-slate-400" />
                            <p className="text-sm font-medium text-slate-900">{formatTime(session.startTime)}–{formatTime(session.endTime)} · {session.building} {session.room}</p>
                            <Badge>{enrolledStudents.length + " students"}</Badge>
                            {order?.totalMeals ? <Badge variant="brand">{order.totalMeals + " meals"}</Badge> : null}
                          </div>
                          <div className="flex items-center gap-2">
                            <button onClick={(e) => { e.stopPropagation(); openAddStudent(session.id); }} className="p-1.5 rounded text-slate-400 hover:text-brand hover:bg-brand-light transition-all" title="Add student">
                              <UserPlus size={14} />
                            </button>
                            <span className="text-xs text-slate-400 group-hover:text-brand transition-colors">View Students →</span>
                            <button onClick={(e) => { e.stopPropagation(); handleArchiveSession(session.id); }} className="p-1.5 rounded text-slate-300 hover:text-red-500 hover:bg-red-50 transition-all" title="Archive session">
                              <Archive size={14} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add Student Modal */}
      <Modal open={studentModalOpen} onClose={() => setStudentModalOpen(false)} title="Add Student to Session">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Full Name <span className="text-brand">*</span></label>
              <input value={studentForm.name} onChange={e => setStudentForm(f => ({ ...f, name: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/40 focus:outline-none" placeholder="e.g. Emma Johnson" autoFocus />
            </div>
            <div>
              <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Year Level</label>
              <input type="number" min={7} max={12} value={studentForm.yearLevel} onChange={e => setStudentForm(f => ({ ...f, yearLevel: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30 focus:outline-none" />
            </div>
            <div>
              <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Email (optional)</label>
              <input type="email" value={studentForm.email} onChange={e => setStudentForm(f => ({ ...f, email: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30 focus:outline-none" placeholder="contact95@example.com" />
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Dietary Restrictions (optional)</label>
            <input value={studentForm.dietaryRestrictions} onChange={e => setStudentForm(f => ({ ...f, dietaryRestrictions: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30 focus:outline-none" placeholder="e.g. Vegetarian, Nut allergy (comma-separated)" />
            <p className="text-xs text-slate-400 mt-1">Separate multiple restrictions with commas. Applied automatically to meal ordering.</p>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
            <button onClick={() => setStudentModalOpen(false)} className="px-4 py-2 text-sm text-slate-500 hover:text-slate-700 transition-colors">
              Cancel
            </button>
            <button onClick={handleAddStudent} disabled={saving || !studentForm.name.trim()}
              className="px-4 py-2 text-sm bg-brand text-white rounded-lg font-medium hover:bg-brand-dark transition-all disabled:opacity-50 flex items-center gap-2">
              {saving && <Loader size={14} className="animate-spin" />} Add Student
            </button>
          </div>
        </div>
      </Modal>
        </div>
      </div>
    </div>
  );
}
