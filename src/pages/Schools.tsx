import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { dataService } from "../services/dataService";
import { useToast } from "../components/ui/Toast";
import {
  Search, School as SchoolIcon, MapPin, Loader, Plus, Archive,
  Pencil, RefreshCw, Globe, X, Users, ChevronRight,
} from "lucide-react";

export default function Schools() {
  const { schools, sessions, students, managers, loading, refresh } = useApp();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [search, setSearch] = useState(() => localStorage.getItem("catering_filter_schools") ?? "");
  const [showArchived, setShowArchived] = useState(false);
  const [archivedList, setArchivedList] = useState<typeof schools>([]);
  const [geocodingId, setGeocodingId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editSchool, setEditSchool] = useState<typeof schools[0] | null>(null);
  const [form, setForm] = useState({ name: "", address: "", suburb: "", campus: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => { localStorage.setItem("catering_filter_schools", search); }, [search]);

  const displaySchools = showArchived ? archivedList : schools;

  const schoolStats = useMemo(() => {
    let stats = displaySchools.map(school => {
      const schoolSessions = sessions.filter(s => s.school === school.id && s.status === "active");
      const schoolStudents = students.filter(s => s.school === school.id);
      const schoolManagers = managers.filter(m => m.schoolId === school.id);
      const sessionDays = [...new Set(schoolSessions.map(s => s.dayOfWeek))];
      return { school, sessions: schoolSessions, students: schoolStudents, managers: schoolManagers, sessionDays };
    });
    if (search.trim()) {
      const q = search.toLowerCase();
      stats = stats.filter(s =>
        s.school.name.toLowerCase().includes(q) ||
        s.school.address?.toLowerCase().includes(q) ||
        s.school.suburb?.toLowerCase().includes(q) ||
        s.managers.some(m => m.name.toLowerCase().includes(q))
      );
    }
    return stats.sort((a, b) => a.school.name.localeCompare(b.school.name));
  }, [displaySchools, sessions, students, managers, search]);

  const totalSessions = useMemo(
    () => schools.reduce((n, s) => n + sessions.filter(se => se.school === s.id && se.status === "active").length, 0),
    [schools, sessions]
  );

  function openAdd() {
    setEditSchool(null);
    setForm({ name: "", address: "", suburb: "", campus: "" });
    setModalOpen(true);
  }

  function openEdit(s: typeof schools[0], e: React.MouseEvent) {
    e.stopPropagation();
    setEditSchool(s);
    setForm({ name: s.name, address: s.address, suburb: s.suburb || "", campus: s.campus || "" });
    setModalOpen(true);
  }

  async function handleSave() {
    if (!form.name.trim()) { toast("error", "School name is required"); return; }
    setSaving(true);
    try {
      if (editSchool) {
        await dataService.updateSchool(editSchool.id, form);
        toast("success", "School updated");
      } else {
        await dataService.addSchool(form);
        toast("success", "School added");
      }
      setModalOpen(false);
      refresh();
    } catch { toast("error", "Failed to save"); }
    finally { setSaving(false); }
  }

  async function handleArchive(id: string, name: string, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      const school = schools.find(s => s.id === id);
      await dataService.archiveSchool(id);
      if (school) setArchivedList(prev => [...prev, school]);
      toast("success", `${name} archived`);
      refresh();
    } catch { toast("error", "Failed to archive"); }
  }

  async function handleRestore(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await dataService.restoreSchool(id);
      setArchivedList(prev => prev.filter(s => s.id !== id));
      toast("success", "School restored");
      refresh();
    } catch { toast("error", "Failed to restore"); }
  }

  async function handleGeocode(schoolId: string, e: React.MouseEvent) {
    e.stopPropagation();
    setGeocodingId(schoolId);
    try {
      const result = await dataService.geocodeSchool(schoolId);
      if (result.success) {
        toast("success", `Location found`);
        refresh();
      } else {
        toast("error", result.error || "Could not find location");
      }
    } catch { toast("error", "Geocoding failed"); }
    finally { setGeocodingId(null); }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader className="animate-spin text-brand" size={32} />
      </div>
    );
  }

  return (
    <>
    <div className="px-5 py-5 space-y-5 max-w-5xl mx-auto">

      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-1 h-8 rounded-full bg-brand" />
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {showArchived ? "Archived Schools" : "Schools"}
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {schools.length} active · {totalSessions} sessions · {students.length} students
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* Search */}
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search…"
              className="pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand/30 bg-white w-44"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X size={11} />
              </button>
            )}
          </div>
          <button
            onClick={() => setShowArchived(v => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              showArchived
                ? "bg-brand text-white border-brand"
                : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <Archive size={12} />
            {showArchived ? "Active" : "Archived"}
          </button>
          {!showArchived && (
            <button
              onClick={openAdd}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand/90 transition-colors"
            >
              <Plus size={12} /> Add School
            </button>
          )}
        </div>
      </div>

      {/* Stats */}
      {!showArchived && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: "Schools", value: schools.length, icon: SchoolIcon, color: "bg-brand/10 text-brand" },
            { label: "Active Sessions", value: totalSessions, icon: RefreshCw, color: "bg-emerald-50 text-emerald-600" },
            { label: "Students", value: students.length, icon: Users, color: "bg-blue-50 text-blue-600" },
          ].map(s => (
            <div key={s.label} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${s.color}`}>
                <s.icon size={16} />
              </div>
              <div>
                <p className="text-2xl font-black text-slate-900 leading-none">{s.value}</p>
                <p className="text-sm text-slate-500 mt-1 font-medium">{s.label}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* School list */}
      {schoolStats.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-14 text-center">
          <SchoolIcon size={28} className="mx-auto mb-3 text-slate-200" />
          <p className="text-sm font-semibold text-slate-500">
            {showArchived ? "No archived schools" : search ? "No schools match your search" : "No schools yet"}
          </p>
          {!showArchived && !search && (
            <button
              onClick={openAdd}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand/90 transition-colors"
            >
              <Plus size={14} /> Add School
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {schoolStats.map((s) => {
            const hasSessions = s.sessions.length > 0;
            const address = s.school.formattedAddress || s.school.address || s.school.suburb || "";
            const manager = s.managers[0];
            const hasCoords = s.school.latitude && s.school.longitude;

            return (
              <div
                key={s.school.id}
                onClick={() => !showArchived && navigate(`/schools/${s.school.id}`)}
                className={`group bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex items-center gap-4 px-4 py-4 transition-all duration-150 ${
                  showArchived ? "opacity-60" : "cursor-pointer hover:shadow-md hover:border-slate-300"
                }`}
              >
                {/* Status accent */}
                <div className={`w-1 self-stretch rounded-full shrink-0 ${hasSessions ? "bg-emerald-400" : "bg-slate-200"}`} />

                {/* Icon */}
                <div className="w-10 h-10 rounded-xl bg-brand-muted flex items-center justify-center shrink-0">
                  <SchoolIcon size={18} className="text-brand" />
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-base font-bold text-slate-900">{s.school.name}</p>
                    {!showArchived && (
                      <button
                        onClick={e => openEdit(s.school, e)}
                        className="p-0.5 rounded text-slate-300 hover:text-brand opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Pencil size={12} />
                      </button>
                    )}
                  </div>
                  {address && (
                    <p className="text-sm text-slate-500 mt-0.5 flex items-center gap-1 truncate">
                      <MapPin size={10} className={`shrink-0 ${hasCoords ? "text-brand" : ""}`} />
                      <span className={`truncate ${hasCoords ? "text-brand/80" : ""}`}>{address}</span>
                    </p>
                  )}
                </div>

                {/* Meta */}
                <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                  {s.sessionDays.map(day => (
                    <span key={day} className="text-sm font-medium px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md">
                      {day.slice(0, 3)}
                    </span>
                  ))}
                  <span className="flex items-center gap-1 text-sm text-slate-600">
                    <Users size={11} className="text-slate-400" />
                    {s.students.length}
                  </span>
                  {manager && (
                    <span className="text-xs text-slate-400 hidden sm:block">{manager.name}</span>
                  )}
                  {!hasCoords && !showArchived && (
                    <button
                      onClick={e => handleGeocode(s.school.id, e)}
                      disabled={geocodingId === s.school.id}
                      className="flex items-center gap-1 px-2 py-0.5 bg-slate-50 border border-slate-200 text-slate-500 rounded-md text-xs font-medium hover:bg-slate-100 transition-colors disabled:opacity-50"
                    >
                      {geocodingId === s.school.id
                        ? <Loader size={9} className="animate-spin" />
                        : <Globe size={9} />}
                      Locate
                    </button>
                  )}
                </div>

                {/* Action */}
                <div className="shrink-0 ml-1">
                  {showArchived ? (
                    <button
                      onClick={e => handleRestore(s.school.id, e)}
                      className="flex items-center gap-1 px-2.5 py-1.5 bg-brand text-white text-xs font-semibold rounded-lg hover:bg-brand/90 transition-colors"
                    >
                      <RefreshCw size={11} /> Restore
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={e => handleArchive(s.school.id, s.school.name, e)}
                        className="p-1.5 rounded-lg text-slate-300 hover:text-red-500 hover:bg-red-50 transition-colors opacity-0 group-hover:opacity-100"
                        title="Archive"
                      >
                        <Archive size={14} />
                      </button>
                      <ChevronRight size={16} className="text-slate-300 group-hover:text-slate-400 transition-colors" />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

    </div>

    {/* Add / Edit Modal */}
    {modalOpen && (
      <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
          <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-brand-muted flex items-center justify-center">
                <SchoolIcon size={16} className="text-brand" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                {editSchool ? "Edit School" : "Add School"}
              </h3>
            </div>
            <button
              onClick={() => setModalOpen(false)}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          <div className="px-6 py-5 space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1.5">
                School Name <span className="text-red-500">*</span>
              </label>
              <input
                autoFocus
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Riverside Grammar"
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1.5">Address</label>
              <input
                value={form.address}
                onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
                placeholder="e.g. 123 Learning Lane"
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1.5">Suburb</label>
                <input
                  value={form.suburb}
                  onChange={e => setForm(f => ({ ...f, suburb: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1.5">Campus</label>
                <input
                  value={form.campus}
                  onChange={e => setForm(f => ({ ...f, campus: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="px-6 py-4 border-t border-slate-100 flex gap-2">
            <button
              onClick={() => setModalOpen(false)}
              className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saving || !form.name.trim()}
              className="flex-1 py-2.5 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand/90 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
            >
              {saving && <Loader size={14} className="animate-spin" />}
              {editSchool ? "Save Changes" : "Add School"}
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
