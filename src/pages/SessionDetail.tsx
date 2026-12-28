import { useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { dataService } from "../services/dataService";
import { getNextMonday, generateNextWeekOrders } from "../logic/orderGenerator";
import { formatTime } from "../utils/format";
import StatusBadge from "../components/ui/StatusBadge";
import {
  ArrowLeft, Clock, Users, Phone, User,
  ChefHat, UtensilsCrossed, AlertTriangle, Loader,
  MapPin, School, Navigation
} from "lucide-react";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

export default function SessionDetail() {
  const { schoolId, sessionId } = useParams<{ schoolId: string; sessionId: string }>();
  const navigate = useNavigate();
  const { schools, sessions, students, caterers, managers, exclusions, absences, mealRequests, refresh } = useApp();
  const [restoringAbsenceId, setRestoringAbsenceId] = useState<string | null>(null);

  const school = schools.find(s => s.id === schoolId);
  const session = sessions.find(s => s.id === sessionId);
  const nextMonday = useMemo(() => getNextMonday(), []);

  const enrolledStudents = useMemo(
    () => students.filter(s => s.enrolledSessionIds.includes(sessionId!)),
    [students, sessionId]
  );

  const sessionDate = useMemo(() => {
    if (!session) return "";
    const d = new Date(nextMonday);
    d.setDate(d.getDate() + DAYS.indexOf(session.dayOfWeek));
    return d.toISOString().split("T")[0];
  }, [session, nextMonday]);

  const sessionAbsences = useMemo(
    () => absences.filter(a => a.sessionId === sessionId && a.date === sessionDate),
    [absences, sessionId, sessionDate]
  );
  const absentIds = new Set(sessionAbsences.map(a => a.studentId));
  const attending = enrolledStudents.filter(s => !absentIds.has(s.id));
  const absentStudents = enrolledStudents.filter(s => absentIds.has(s.id));

  const manager = managers.find(m => m.id === session?.onsiteManagerId);
  const caterer = caterers.find(c => c.id === session?.catererId);

  const orderPreviews = useMemo(() => {
    if (!session) return [];
    return generateNextWeekOrders([session], caterers, managers, students, exclusions, absences, nextMonday, mealRequests);
  }, [session, caterers, managers, students, exclusions, absences, nextMonday, mealRequests]);
  const order = orderPreviews[0];

  const dietaryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    enrolledStudents.forEach(s => {
      s.dietaryRestrictions.forEach(d => { counts[d] = (counts[d] || 0) + 1; });
    });
    return counts;
  }, [enrolledStudents]);

  if (!school || !session) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader size={32} className="animate-spin text-brand" />
      </div>
    );
  }

  const restoreAttendance = async (absenceId: string) => {
    setRestoringAbsenceId(absenceId);
    try {
      await dataService.removeAbsence(absenceId);
      await refresh();
    } finally {
      setRestoringAbsenceId(null);
    }
  };

  return (
    <div className="px-5 py-5 space-y-5 max-w-5xl mx-auto">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-1 h-8 rounded-full bg-brand" />
          <div>
            <div className="text-base font-bold text-slate-900">{session.dayOfWeek} Session</div>
            <div className="text-xs text-slate-400 mt-0.5">{school.name} · {formatTime(session.startTime)} – {formatTime(session.endTime)}</div>
          </div>
        </div>
        <button
          onClick={() => navigate(`/schools/${schoolId}`)}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors flex items-center gap-1.5"
        >
          <ArrowLeft size={13} /> Back to {school.name}
        </button>
      </div>

      {/* Info Cards — 2-col grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* School Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5 mb-3">
            <School size={12} className="text-brand" /> School
          </p>
          <p className="text-sm font-semibold text-slate-900">{school.name}</p>
          <div className="flex items-start gap-1.5 text-xs text-slate-500 mt-2">
            <MapPin size={13} className="shrink-0 mt-0.5 text-brand" />
            <span className="leading-relaxed">
              {school.formattedAddress || school.address || school.suburb || "Address not available"}
            </span>
          </div>
          {(school.latitude && school.longitude) && (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${school.latitude},${school.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 mt-2 text-xs text-brand hover:underline font-medium"
            >
              <Navigation size={11} /> Get directions
            </a>
          )}
        </div>

        {/* Time & Location Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5 mb-3">
            <Clock size={12} className="text-brand" /> Time & Location
          </p>
          <div className="space-y-1.5">
            {[
              { label: "Day", value: session.dayOfWeek },
              { label: "Time", value: `${formatTime(session.startTime)} – ${formatTime(session.endTime)}` },
              { label: "Dinner", value: formatTime(session.dinnerBreakTime) },
              ...(session.deliveryTime ? [{ label: "Delivery", value: formatTime(session.deliveryTime) }] : []),
              { label: "Room", value: `${session.building} ${session.room}` },
            ].map(({ label, value }) => (
              <div key={label} className="flex justify-between text-sm">
                <span className="text-slate-400">{label}</span>
                <span className="font-medium text-slate-900">{value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Manager Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5 mb-3">
            <User size={12} className="text-brand" /> Manager
          </p>
          {manager ? (
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-slate-900">{manager.name}</p>
              <p className="text-xs text-slate-500 flex items-center gap-1.5"><Phone size={11} />{manager.phone}</p>
              <p className="text-xs text-slate-400">{manager.email}</p>
            </div>
          ) : (
            <p className="text-sm text-slate-400">No manager assigned</p>
          )}
        </div>

        {/* Caterer Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5 mb-3">
            <ChefHat size={12} className="text-brand" /> Caterer
          </p>
          {caterer ? (
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-slate-900">{caterer.name}</p>
              <p className="text-xs text-slate-500">{caterer.contactPerson}</p>
              <p className="text-xs text-slate-400 flex items-center gap-1.5"><Phone size={11} />{caterer.phone}</p>
            </div>
          ) : (
            <p className="text-sm text-slate-400">No caterer assigned</p>
          )}
        </div>
      </div>

      {/* Attendance Stats Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex items-center gap-6 flex-wrap">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex items-center gap-3 flex-1 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-brand/10 flex items-center justify-center shrink-0">
            <Users size={16} className="text-brand" />
          </div>
          <div>
            <p className="text-xl font-black text-slate-900 leading-none">{enrolledStudents.length}</p>
            <p className="text-[11px] text-slate-400 mt-1 font-medium">Enrolled</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex items-center gap-3 flex-1 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
            <Users size={16} className="text-emerald-700" />
          </div>
          <div>
            <p className="text-xl font-black text-slate-900 leading-none">{attending.length}</p>
            <p className="text-[11px] text-slate-400 mt-1 font-medium">Attending</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex items-center gap-3 flex-1 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
            <Users size={16} className="text-red-500" />
          </div>
          <div>
            <p className="text-xl font-black text-slate-900 leading-none">{absentIds.size}</p>
            <p className="text-[11px] text-slate-400 mt-1 font-medium">Absent</p>
          </div>
        </div>
        {order && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex items-center gap-3 flex-1 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-50 flex items-center justify-center shrink-0">
              <UtensilsCrossed size={16} className="text-amber-700" />
            </div>
            <div>
              <p className="text-xl font-black text-slate-900 leading-none">{order.totalMeals}</p>
              <p className="text-[11px] text-slate-400 mt-1 font-medium">Meals</p>
            </div>
          </div>
        )}
      </div>

      {/* Dietary Summary */}
      {Object.keys(dietaryCounts).length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-3">Dietary Requirements</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(dietaryCounts).map(([k, v]) => (
              <span key={k} className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                {k}: {v}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Active Students List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
        <div className="p-5 border-b border-slate-100 flex items-center gap-2">
          <Users size={14} className="text-brand" />
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">Active Students</span>
          <span className="ml-auto text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">{attending.length}</span>
        </div>
        <div className="divide-y divide-slate-100">
          {attending.map(s => {
            const hasMeal = order?.items.some(i => i.assignedStudentIds.includes(s.id));
            return (
              <div key={s.id} className="px-5 py-3 flex items-center gap-4">
                <div className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 bg-brand/10 text-brand">
                  {s.name.charAt(0)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-slate-900">{s.name}</p>
                    <span className="text-xs text-slate-400">Year {s.yearLevel}</span>
                    {hasMeal && <UtensilsCrossed size={12} className="text-brand" />}
                  </div>
                  {(s.optedOutOfCatering || s.dietaryRestrictions.length > 0) && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {s.optedOutOfCatering && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-300 font-semibold">opted out</span>
                      )}
                      {s.dietaryRestrictions.map(r => (
                        <span key={r} className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">{r}</span>
                      ))}
                    </div>
                  )}
                  {s.notes && <p className="text-xs text-slate-400 mt-0.5 truncate">{s.notes}</p>}
                </div>
                <StatusBadge status="accepted" size="sm" />
              </div>
            );
          })}
          {attending.length === 0 && (
            <div className="px-5 py-10 text-center text-sm text-slate-400">
              {enrolledStudents.length === 0 ? "No students enrolled in this session" : "No active students for this session"}
            </div>
          )}
        </div>
      </div>

      {/* Absent Students */}
      {absentStudents.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
          <div className="p-5 border-b border-slate-100 flex items-center gap-2">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">Absent Students</span>
            <span className="ml-auto text-[11px] font-semibold px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200">{absentStudents.length}</span>
          </div>
          <div className="divide-y divide-slate-100">
            {absentStudents.map(student => {
              const absence = sessionAbsences.find(a => a.studentId === student.id);
              return (
                <div key={student.id} className="px-5 py-3 flex items-center gap-4 bg-red-50/40">
                  <div className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 bg-red-100 text-red-500">
                    {student.name.charAt(0)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-500 line-through">{student.name}</p>
                    <p className="text-xs text-slate-400">Year {student.yearLevel} · {absence?.reason || "Marked absent"}</p>
                  </div>
                  {absence && (
                    <button
                      onClick={() => restoreAttendance(absence.id)}
                      disabled={restoringAbsenceId === absence.id}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
                    >
                      {restoringAbsenceId === absence.id ? "Restoring..." : "Restore"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Meal Order Preview */}
      {order && order.items.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
          <div className="p-5 border-b border-slate-100 flex items-center gap-2">
            <UtensilsCrossed size={14} className="text-brand" />
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">Meal Order</span>
            <span className="text-[11px] text-slate-400 ml-1">· {order.caterer.name}</span>
          </div>
          <div className="p-5 space-y-2">
            {order.items.map((item, i) => (
              <div key={i} className="flex items-center justify-between px-3 py-2 bg-slate-50 rounded-xl">
                <div>
                  <p className="text-sm font-medium text-slate-900">{item.menuItemName}</p>
                  <p className="text-xs text-slate-400">{item.assignedStudentIds.length} students</p>
                </div>
                <span className="text-sm font-black text-slate-900">×{item.quantity}</span>
              </div>
            ))}
            <div className="flex justify-between pt-2 border-t border-slate-100 text-sm">
              <span className="text-slate-400">{order.totalMeals} total meals</span>
              <span className="text-brand font-semibold">${order.estimatedCost.toFixed(2)} est.</span>
            </div>
          </div>
        </div>
      )}

      {/* Warnings */}
      {order?.warnings.map((w, i) => (
        <div key={i} className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-800 flex items-start gap-2">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />{w}
        </div>
      ))}
    </div>
  );
}
