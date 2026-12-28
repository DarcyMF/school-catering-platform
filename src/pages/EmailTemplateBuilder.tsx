import { useState, useEffect } from "react";
import { useToast } from "../components/ui/Toast";
import {
  Mail, Loader, Trash2, Edit3, Check, X,
  Send, Eye, FileText
} from "lucide-react";

interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  body: string;
  variables: string[];
  isActive: boolean;
}

const DEFAULT_VARIABLES = [
  "{{SchoolName}}",
  "{{SessionName}}",
  "{{DeliveryDate}}",
  "{{MealQuantities}}",
  "{{DietaryRequirements}}",
  "{{ManagerName}}",
  "{{ManagerPhone}}",
  "{{CatererName}}",
  "{{StudentCount}}",
  "{{TotalMeals}}",
];

const API_BASE = "http://localhost:8001";

export default function EmailTemplateBuilder() {
  const { toast } = useToast();
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<EmailTemplate | null>(null);
  const [preview, setPreview] = useState<{ subject: string; body: string } | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const [form, setForm] = useState({
    name: "",
    subject: "",
    body: "",
    variables: [] as string[],
  });

  const loadTemplates = async () => {
    setLoading(true);
    try {
      const r = await fetch(`${API_BASE}/api/email-templates`);
      const data = await r.json();
      setTemplates(data.templates || []);
    } catch {
      toast("error", "Failed to load templates");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTemplates();
  }, []);

  const handleSave = async () => {
    if (!form.name.trim() || !form.subject.trim() || !form.body.trim()) {
      toast("error", "Please fill in all fields");
      return;
    }
    try {
      const payload = {
        name: form.name,
        subject: form.subject,
        body: form.body,
        variables: form.variables,
      };
      if (editing) {
        const r = await fetch(`${API_BASE}/api/email-templates/${editing.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!r.ok) throw new Error("Update failed");
        toast("success", "Template updated");
      } else {
        const r = await fetch(`${API_BASE}/api/email-templates`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!r.ok) throw new Error("Create failed");
        toast("success", "Template created");
      }
      setForm({ name: "", subject: "", body: "", variables: [] });
      setEditing(null);
      loadTemplates();
    } catch {
      toast("error", "Failed to save template");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const r = await fetch(`${API_BASE}/api/email-templates/${id}`, {
        method: "DELETE",
      });
      if (!r.ok) throw new Error("Delete failed");
      toast("success", "Template deactivated");
      loadTemplates();
    } catch {
      toast("error", "Failed to delete template");
    }
  };

  const renderPreview = (template: EmailTemplate) => {
    let subject = template.subject;
    let body = template.body;
    const sampleData: Record<string, string> = {
      "{{SchoolName}}": "Park School",
      "{{SessionName}}": "Tuesday Tutoring",
      "{{DeliveryDate}}": "Tuesday 4:00 PM",
      "{{MealQuantities}}": "15 Butter Chicken\n12 Burrito Bowls\n8 Pasta\n5 Wraps",
      "{{DietaryRequirements}}": "3 Vegetarian\n2 Gluten Free\n1 Nut Free",
      "{{ManagerName}}": "Sarah Mitchell",
      "{{ManagerPhone}}": "0400 000 000",
      "{{CatererName}}": "Noodle Kitchen",
      "{{StudentCount}}": "40",
      "{{TotalMeals}}": "40",
    };
    Object.entries(sampleData).forEach(([key, value]) => {
      subject = subject.replace(new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), value);
      body = body.replace(new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), value);
    });
    setPreview({ subject, body });
    setShowPreview(true);
  };

  const insertVariable = (variable: string) => {
    setForm(prev => ({
      ...prev,
      body: prev.body + variable,
      variables: prev.variables.includes(variable) ? prev.variables : [...prev.variables, variable],
    }));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader className="animate-spin text-brand" size={32} />
      </div>
    );
  }

  return (
    <div className="px-6 py-6 space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-slate-600 via-brand to-slate-400" />
        <div className="px-6 py-5">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center shrink-0 shadow-lg shadow-slate-900/20">
              <Mail size={22} className="text-white" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Email Automation</p>
              <p className="text-xl font-bold text-slate-900 mt-0.5">Template Builder</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Template Editor */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <h3 className="text-sm font-bold text-slate-700 mb-4 flex items-center gap-2">
            <Edit3 size={14} className="text-brand" />
            {editing ? "Edit Template" : "New Template"}
          </h3>
          <div className="space-y-4">
            <div>
              <label className="text-xs text-slate-500 uppercase font-semibold block mb-1.5">Template Name</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., Weekly Catering Order"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500 uppercase font-semibold block mb-1.5">Subject Line</label>
              <input
                type="text"
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="e.g., Catering Meal Order - {{SchoolName}}"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500 uppercase font-semibold block mb-1.5">Email Body</label>
              <textarea
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
                placeholder="Hi Team,

Please find attached the catering order for {{SchoolName}}...

Meals:
{{MealQuantities}}

Dietary Notes:
{{DietaryRequirements}}

Manager: {{ManagerName}}
Contact: {{ManagerPhone}}"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30 resize-none font-mono"
                rows={10}
              />
            </div>
            <div>
              <label className="text-xs text-slate-500 uppercase font-semibold block mb-1.5">Variables</label>
              <div className="flex flex-wrap gap-1.5">
                {DEFAULT_VARIABLES.map(v => (
                  <button
                    key={v}
                    onClick={() => insertVariable(v)}
                    className="text-[10px] px-2 py-1 bg-slate-100 text-slate-600 rounded-lg hover:bg-brand hover:text-white transition-colors font-mono"
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                onClick={handleSave}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-brand text-white rounded-xl text-sm font-semibold hover:bg-brand/90 transition-colors"
              >
                <Check size={14} /> {editing ? "Update" : "Save"}
              </button>
              {editing && (
                <button
                  onClick={() => { setEditing(null); setForm({ name: "", subject: "", body: "", variables: [] }); }}
                  className="px-4 py-2.5 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Templates List */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <h3 className="text-sm font-bold text-slate-700 mb-4 flex items-center gap-2">
            <FileText size={14} className="text-brand" />
            Saved Templates ({templates.filter(t => t.isActive).length})
          </h3>
          {templates.filter(t => t.isActive).length === 0 ? (
            <div className="text-center py-8 text-slate-400">
              <Mail size={24} className="mx-auto mb-2 opacity-30" />
              <p className="text-sm">No templates yet</p>
            </div>
          ) : (
            <div className="space-y-3">
              {templates.filter(t => t.isActive).map(t => (
                <div key={t.id} className="border border-slate-200 rounded-xl p-4 hover:border-brand/30 transition-colors">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-semibold text-slate-900">{t.name}</h4>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{t.subject}</p>
                      <div className="flex flex-wrap gap-1 mt-2">
                        {t.variables.slice(0, 5).map(v => (
                          <span key={v} className="text-[9px] px-1.5 py-0.5 bg-slate-100 text-slate-500 rounded-full font-mono">{v}</span>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => renderPreview(t)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-brand hover:bg-brand/10 transition-colors"
                        title="Preview"
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        onClick={() => {
                          setEditing(t);
                          setForm({ name: t.name, subject: t.subject, body: t.body, variables: t.variables });
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                        title="Edit"
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        onClick={() => handleDelete(t.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                        title="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Preview Modal */}
      {showPreview && preview && (
        <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="h-1 bg-gradient-to-r from-slate-600 to-brand" />
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-slate-900">Email Preview</h3>
                <button onClick={() => setShowPreview(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                  <X size={18} />
                </button>
              </div>
              <div className="bg-slate-50 rounded-xl p-4 mb-4">
                <p className="text-[10px] text-slate-400 uppercase font-semibold mb-1">Subject</p>
                <p className="text-sm font-medium text-slate-900">{preview.subject}</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-[10px] text-slate-400 uppercase font-semibold mb-2">Body</p>
                <pre className="text-sm text-slate-700 whitespace-pre-wrap font-sans">{preview.body}</pre>
              </div>
              <div className="mt-4 flex gap-2">
                <button
                  onClick={() => setShowPreview(false)}
                  className="flex-1 py-2.5 bg-slate-100 text-slate-600 rounded-xl text-sm font-medium hover:bg-slate-200"
                >
                  Close
                </button>
                <button
                  onClick={() => {
                    toast("success", "Template ready to use");
                    setShowPreview(false);
                  }}
                  className="flex-1 py-2.5 bg-brand text-white rounded-xl text-sm font-semibold hover:bg-brand/90 flex items-center justify-center gap-2"
                >
                  <Send size={14} /> Use Template
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
