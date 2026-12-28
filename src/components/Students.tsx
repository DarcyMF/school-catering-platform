import { useState, useEffect, useCallback, useMemo } from "react";
import { dataService } from "../services/dataService";
import Modal from "../components/ui/Modal";
import { useToast } from "../components/ui/Toast";
import type { Student, Exclusion, School, DietaryRestriction } from "../types";
import {
  AlertTriangle,
  Utensils,
  Loader,
  Plus,
  Pencil,
  Trash2,
  Search,
  Download,
  Filter,
  X,
  CheckSquare,
  Square,
  GraduationCap,
  Building,
  Users,
  UtensilsCrossed,
} from "lucide-react";

const emptyStudent = {
  name: "",
  school: "",
  yearLevel: 10,
  dietaryRestrictions: [] as DietaryRestriction[],
  optedOutOfCatering: false,
  tastePreferences: [] as string[],
  notes: "",
  enrolledSessionIds: [] as string[],
};

const ALL_RESTRICTIONS: DietaryRestriction[] = [
  "vegetarian", "vegan", "gluten-free", "dairy-free", "nut-free", 
  "halal", "kosher", "low-fodmap", "pescatarian", "no-pork", "no-beef"
];
const YEAR_LEVELS = [7, 8, 9, 10, 11, 12];
const ALL_PREFS = ["savory", "asian", "italian", "meat", "middle-eastern", "rice-dishes", "fish", "salads", "light-meals", "indian", "chicken", "pasta", "simple", "japanese", "soup", "burgers", "vegetables", "korean", "grilled-meat", "pizza"];

export default function Students() {
  const [students, setStudents] = useState<Student[]>([]);
  const [exclusions, setExclusions] = useState<Exclusion[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editStudent, setEditStudent] = useState<Student | null>(null);
  const [form, setForm] = useState<any>(emptyStudent);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  
  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [yearFilter, setYearFilter] = useState<number | null>(null);
  const [dietaryFilter, setDietaryFilter] = useState<string | null>(null);
  const [schoolFilter, setSchoolFilter] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [s, e, sch] = await Promise.all([
        dataService.getStudents(),
        dataService.getExclusions(),
        dataService.getSchools(),
      ]);
      setStudents(s);
      setExclusions(e);
      setSchools(sch);
    } catch { toast("error", "Failed to load students"); }
    finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { loadData(); }, [loadData]);

  // Filter logic
  const filteredStudents = useMemo(() => {
    let result = students;
    
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(s => 
        s.name.toLowerCase().includes(q) ||
        s.notes?.toLowerCase().includes(q)
      );
    }
    
    if (yearFilter) {
      result = result.filter(s => s.yearLevel === yearFilter);
    }
    
    if (dietaryFilter) {
      result = result.filter(s => s.dietaryRestrictions.includes(dietaryFilter as DietaryRestriction));
    }
    
    if (schoolFilter) {
      result = result.filter(s => s.school === schoolFilter);
    }
    
    return result;
  }, [students, searchQuery, yearFilter, dietaryFilter, schoolFilter]);

  // Stats
  const stats = useMemo(() => {
    const byYear = {} as Record<number, number>;
    const byDietary = {} as Record<string, number>;
    YEAR_LEVELS.forEach(y => byYear[y] = students.filter(s => s.yearLevel === y).length);
    ALL_RESTRICTIONS.forEach(r => byDietary[r] = students.filter(s => s.dietaryRestrictions.includes(r)).length);
    return { total: students.length, byYear, byDietary };
  }, [students]);

  const activeFiltersCount = (yearFilter ? 1 : 0) + (dietaryFilter ? 1 : 0) + (schoolFilter ? 1 : 0) + (searchQuery ? 1 : 0);

  const clearFilters = () => {
    setSearchQuery("");
    setYearFilter(null);
    setDietaryFilter(null);
    setSchoolFilter(null);
    setSelectedIds(new Set());
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredStudents.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredStudents.map(s => s.id)));
    }
  };

  const toggleSelect = (id: string) => {
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    setSelectedIds(newSet);
  };

  const handleBulkArchive = async () => {
    if (!confirm(`Archive ${selectedIds.size} students?`)) return;
    try {
      await Promise.all([...selectedIds].map(id => dataService.archiveStudent(id)));
      toast("success", `Archived ${selectedIds.size} students`);
      setSelectedIds(new Set());
      loadData();
    } catch {
      toast("error", "Failed to archive students");
    }
  };

  const exportToCSV = () => {
    const headers = ["Name", "School", "Year", "Dietary Restrictions", "Taste Preferences", "Notes"];
    const rows = filteredStudents.map(s => [
      s.name,
      schools.find(sch => sch.id === s.school)?.name || s.school,
      s.yearLevel,
      s.dietaryRestrictions.join("; "),
      s.tastePreferences.join("; "),
      s.notes || ""
    ]);
    
    const csv = [headers.join(","), ...rows.map(r => r.map(cell => `"${cell}"`).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `students-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast("success", "CSV exported");
  };

  const openAdd = () => {
    setEditStudent(null);
    setForm({ ...emptyStudent, school: schools[0]?.id || "" });
    setModalOpen(true);
  };

  const openEdit = (s: Student) => {
    setEditStudent(s);
    setForm({
      name: s.name,
      school: s.school,
      yearLevel: s.yearLevel,
      dietaryRestrictions: [...s.dietaryRestrictions],
      optedOutOfCatering: s.optedOutOfCatering ?? false,
      tastePreferences: [...s.tastePreferences],
      notes: s.notes,
      enrolledSessionIds: [...s.enrolledSessionIds],
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) { toast("error", "Name is required"); return; }
    setSaving(true);
    try {
      if (editStudent) {
        await dataService.updateStudent(editStudent.id, form);
        toast("success", `${form.name} updated`);
      } else {
        await dataService.addStudent(form);
        toast("success", `${form.name} added`);
      }
      setModalOpen(false);
      loadData();
    } catch { toast("error", "Failed to save student"); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id: string) => {
    try {
      await dataService.archiveStudent(id);
      toast("success", "Student removed");
      setDeleteConfirm(null);
      loadData();
    } catch { toast("error", "Failed to delete student"); }
  };

  const toggleRestriction = (r: string) => {
    setForm((f: any) => ({
      ...f,
      dietaryRestrictions: f.dietaryRestrictions.includes(r)
        ? f.dietaryRestrictions.filter((x: any) => x !== r)
        : [...f.dietaryRestrictions, r],
    }));
  };

  const togglePref = (p: string) => {
    setForm((f: any) => ({
      ...f,
      tastePreferences: f.tastePreferences.includes(p)
        ? f.tastePreferences.filter((x: any) => x !== p)
        : [...f.tastePreferences, p],
    }));
  };

  if (loading) {
    return (
      <div className="p-4 md:p-6 max-w-7xl mx-auto flex items-center justify-center min-h-[60vh]">
        <Loader className="animate-spin text-brand" size={32} />
      </div>
    );
  }

  const schoolName = (id: string) => schools.find((s: any) => s.id === id)?.name ?? id;

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto animate-fade-in">
      {/* Stats Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="flex items-center gap-2 text-slate-500 mb-1">
            <Users size={16} />
            <span className="text-xs font-medium uppercase">Total Students</span>
          </div>
          <p className="text-2xl font-bold text-slate-900">{stats.total}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="flex items-center gap-2 text-slate-500 mb-1">
            <GraduationCap size={16} />
            <span className="text-xs font-medium uppercase">Year Levels</span>
          </div>
          <p className="text-2xl font-bold text-slate-900">{YEAR_LEVELS.filter(y => stats.byYear[y] > 0).length}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="flex items-center gap-2 text-slate-500 mb-1">
            <AlertTriangle size={16} />
            <span className="text-xs font-medium uppercase">Dietary Needs</span>
          </div>
          <p className="text-2xl font-bold text-slate-900">
            {Object.values(stats.byDietary).reduce((a, b) => a + b, 0)}
          </p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="flex items-center gap-2 text-slate-500 mb-1">
            <Building size={16} />
            <span className="text-xs font-medium uppercase">Schools</span>
          </div>
          <p className="text-2xl font-bold text-slate-900">{schools.length}</p>
        </div>
      </div>

      {/* Header */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Students</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {filteredStudents.length} shown {activeFiltersCount > 0 && `(${activeFiltersCount} filter${activeFiltersCount > 1 ? "s" : ""} active)`}
            {selectedIds.size > 0 && ` · ${selectedIds.size} selected`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input 
              value={searchQuery} 
              onChange={e => setSearchQuery(e.target.value)} 
              placeholder="Search students..."
              className="pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm w-48 focus:outline-none focus:ring-2 focus:ring-brand/30" 
            />
          </div>
          <button 
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-2 px-3 py-2 border rounded-lg text-sm font-medium transition-all ${showFilters ? "bg-brand text-white border-brand" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
          >
            <Filter size={16} /> Filters
          </button>
          <button 
            onClick={exportToCSV}
            className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 transition-all"
          >
            <Download size={16} /> Export
          </button>
          <button 
            onClick={openAdd} 
            className="flex items-center gap-2 px-4 py-2 bg-brand text-white rounded-lg font-medium hover:bg-brand-dark transition-all text-sm"
          >
            <Plus size={16} /> Add Student
          </button>
        </div>
      </div>

      {/* Filter Panel */}
      {showFilters && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-5 animate-fade-in">
          <div className="flex flex-wrap gap-4">
            {/* Year Filter */}
            <div>
              <label className="text-xs text-slate-500 uppercase font-medium block mb-2">Year Level</label>
              <div className="flex flex-wrap gap-1">
                {YEAR_LEVELS.map(year => (
                  <button
                    key={year}
                    onClick={() => setYearFilter(yearFilter === year ? null : year)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      yearFilter === year 
                        ? "bg-brand text-white" 
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    Year {year}
                  </button>
                ))}
              </div>
            </div>

            {/* Dietary Filter */}
            <div>
              <label className="text-xs text-slate-500 uppercase font-medium block mb-2">Dietary Restriction</label>
              <div className="flex flex-wrap gap-1">
                {ALL_RESTRICTIONS.map(r => (
                  <button
                    key={r}
                    onClick={() => setDietaryFilter(dietaryFilter === r ? null : r)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-all ${
                      dietaryFilter === r
                        ? "bg-slate-100 text-slate-800 border border-slate-300"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {/* School Filter */}
            <div>
              <label className="text-xs text-slate-500 uppercase font-medium block mb-2">School</label>
              <select
                value={schoolFilter || ""}
                onChange={e => setSchoolFilter(e.target.value || null)}
                className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-brand/30"
              >
                <option value="">All Schools</option>
                {schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>

            {/* Clear Filters */}
            {activeFiltersCount > 0 && (
              <div className="flex items-end">
                <button 
                  onClick={clearFilters}
                  className="flex items-center gap-1 px-3 py-1.5 text-sm text-slate-500 hover:text-red-500 transition-all"
                >
                  <X size={14} /> Clear All
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bulk Actions */}
      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between bg-brand/10 rounded-lg p-3 mb-4 animate-fade-in">
          <p className="text-sm font-medium text-slate-700">
            {selectedIds.size} student{selectedIds.size > 1 ? "s" : ""} selected
          </p>
          <button 
            onClick={handleBulkArchive}
            className="flex items-center gap-2 px-3 py-1.5 bg-red-500 text-white rounded-lg text-sm font-medium hover:bg-red-600 transition-all"
          >
            <Trash2 size={14} /> Archive Selected
          </button>
        </div>
      )}

      {/* Student List Header */}
      <div className="flex items-center gap-3 mb-3 px-1">
        <button 
          onClick={toggleSelectAll}
          className="p-1 text-slate-400 hover:text-brand transition-colors"
        >
          {selectedIds.size === filteredStudents.length && filteredStudents.length > 0 ? 
            <CheckSquare size={20} className="text-brand" /> : 
            <Square size={20} />
          }
        </button>
        <span className="text-xs font-medium text-slate-500 uppercase">
          Select All ({filteredStudents.length})
        </span>
      </div>

      {/* Student Cards */}
      <div className="grid gap-3">
        {filteredStudents.map((student, i) => {
          const studentExclusions = exclusions.filter(e => e.studentId === student.id);
          const severityCount = studentExclusions.filter(e => e.severity === "must-avoid").length;
          const isSelected = selectedIds.has(student.id);
          
          return (
            <div 
              key={student.id} 
              className={`group bg-white rounded-xl border shadow-sm p-4 transition-all duration-200 animate-fade-in-up ${
                isSelected ? "border-brand bg-brand/5" : "border-slate-200 hover:border-brand/30 hover:shadow-md"
              }`} 
              style={{ animationDelay: `${i * 30}ms` }}
            >
              <div className="flex items-start gap-3">
                <button 
                  onClick={() => toggleSelect(student.id)}
                  className="mt-1 p-1 text-slate-400 hover:text-brand transition-colors"
                >
                  {isSelected ? <CheckSquare size={18} className="text-brand" /> : <Square size={18} />}
                </button>
                
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-transform ${
                        isSelected ? "bg-brand text-white" : "bg-brand/10 text-brand group-hover:scale-110"
                      }`}>
                        {student.name.charAt(0)}
                      </div>
                      <div>
                        <h3 className="font-semibold text-slate-900">{student.name}</h3>
                        <p className="text-sm text-slate-500">Year {student.yearLevel} · {schoolName(student.school)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button 
                        onClick={() => openEdit(student)} 
                        className="p-1.5 rounded-lg text-slate-400 hover:text-brand hover:bg-brand/5 transition-all"
                      >
                        <Pencil size={16} />
                      </button>
                      <button 
                        onClick={() => setDeleteConfirm(student.id)} 
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-all"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {student.optedOutOfCatering && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 font-semibold flex items-center gap-1 border border-slate-300">
                        <UtensilsCrossed size={10} /> Opted out of catering
                      </span>
                    )}
                    {student.dietaryRestrictions.map(r => (
                      <span key={r} className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 capitalize">{r}</span>
                    ))}
                    {severityCount > 0 && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 flex items-center gap-1">
                        <AlertTriangle size={10} /> {severityCount}
                      </span>
                    )}
                    {!student.optedOutOfCatering && student.tastePreferences.map(p => (
                      <span key={p} className="text-xs px-2 py-0.5 rounded-full bg-brand/10 text-brand capitalize flex items-center gap-1">
                        <Utensils size={10} /> {p.replace(/-/g, " ")}
                      </span>
                    ))}
                  </div>

                  {student.notes && (
                    <p className="text-xs text-slate-400 mt-2 italic">{student.notes}</p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        
        {filteredStudents.length === 0 && (
          <div className="text-center py-12 text-slate-400">
            <p className="font-medium">No students match your filters</p>
            <button onClick={clearFilters} className="text-brand hover:underline mt-2 text-sm">Clear all filters</button>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editStudent ? "Edit Student" : "Add Student"}>
        <div className="space-y-4 max-h-[70vh] overflow-y-auto">
          <div>
            <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Name</label>
            <input 
              type="text" 
              value={form.name} 
              onChange={e => setForm((f: any) => ({ ...f, name: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand/30" 
              placeholder="Student name" 
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-slate-500 uppercase font-medium block mb-1">School</label>
              <select 
                value={form.school} 
                onChange={e => setForm((f: any) => ({ ...f, school: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand/30"
              >
                {schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Year Level</label>
              <select
                value={form.yearLevel}
                onChange={e => setForm((f: any) => ({ ...f, yearLevel: parseInt(e.target.value) }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand/30"
              >
                {YEAR_LEVELS.map(y => <option key={y} value={y}>Year {y}</option>)}
              </select>
            </div>
          </div>
          {/* Opted out toggle — distinct from dietary restrictions */}
          <div>
            <label className="text-xs text-slate-500 uppercase font-medium block mb-2">Catering</label>
            <button
              type="button"
              onClick={() => setForm((f: any) => ({ ...f, optedOutOfCatering: !f.optedOutOfCatering }))}
              className={`flex items-center gap-3 w-full px-4 py-3 rounded-xl border text-left transition-all ${
                form.optedOutOfCatering
                  ? "bg-slate-100 border-slate-400 text-slate-700"
                  : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
              }`}
            >
              <div className={`w-10 h-6 rounded-full relative transition-colors ${form.optedOutOfCatering ? "bg-slate-500" : "bg-slate-200"}`}>
                <div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow-sm transition-all ${form.optedOutOfCatering ? "left-5" : "left-1"}`} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-tight">
                  {form.optedOutOfCatering ? "Opted out of catering" : "Receiving catering"}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {form.optedOutOfCatering
                    ? "Excluded from all orders — no meal will be generated or charged"
                    : "Student will be included in meal orders"}
                </p>
              </div>
              <UtensilsCrossed size={16} className={`ml-auto shrink-0 ${form.optedOutOfCatering ? "text-slate-500" : "text-slate-300"}`} />
            </button>
          </div>

          <div>
            <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Dietary Restrictions</label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_RESTRICTIONS.map(r => (
                <button 
                  key={r} 
                  onClick={() => toggleRestriction(r)}
                  className={`text-xs px-2.5 py-1 rounded-full border transition-all capitalize ${
                    form.dietaryRestrictions.includes(r)
                      ? "bg-slate-100 border-slate-300 text-slate-800"
                      : "bg-white border-slate-200 text-slate-500 hover:border-slate-300"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Taste Preferences</label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_PREFS.map(p => (
                <button 
                  key={p} 
                  onClick={() => togglePref(p)}
                  className={`text-xs px-2.5 py-1 rounded-full border transition-all capitalize ${
                    form.tastePreferences.includes(p) 
                      ? "bg-brand/10 border-brand/30 text-brand" 
                      : "bg-white border-slate-200 text-slate-500 hover:border-brand/30"
                  }`}
                >
                  {p.replace(/-/g, " ")}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Notes</label>
            <textarea 
              value={form.notes} 
              onChange={e => setForm((f: any) => ({ ...f, notes: e.target.value }))} 
              rows={2}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand/30 resize-none" 
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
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
              {editStudent ? "Save Changes" : "Add Student"}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation */}
      <Modal open={deleteConfirm !== null} onClose={() => setDeleteConfirm(null)} title="Delete Student">
        <p className="text-sm text-slate-600 mb-4">Are you sure you want to archive this student?</p>
        <div className="flex justify-end gap-3">
          <button 
            onClick={() => setDeleteConfirm(null)} 
            className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button 
            onClick={() => deleteConfirm && handleDelete(deleteConfirm)}
            className="px-4 py-2 text-sm bg-red-500 text-white rounded-lg font-medium hover:bg-red-600 transition-all"
          >
            Archive
          </button>
        </div>
      </Modal>
    </div>
  );
}
