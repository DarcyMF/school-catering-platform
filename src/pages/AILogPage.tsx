import { useState, useEffect, useCallback } from "react";
import {
  Bot, RefreshCw, CheckCircle2, XCircle, AlertCircle,
  ChevronDown, ChevronUp, Zap, Clock,
} from "lucide-react";

interface AILogEntry {
  id: string;
  tag: string;
  model: string;
  promptPreview: string;
  responsePreview: string;
  inputTokens: number | null;
  outputTokens: number | null;
  status: "ok" | "error" | "fallback";
  error: string | null;
  calledAt: string;
}

const TAG_LABELS: Record<string, string> = {
  "auto-fill":       "Auto-Fill",
  "email-auto-fill": "Email Auto-Fill",
  "generate":        "Generate",
  "chat":            "AI Chat",
  "quality-analysis":"Quality Analysis",
  "review-order":    "Review Order",
  "suggest-caterer": "Suggest Caterer",
  "order-gen":       "Order Generated",
  "send-email":      "Email Sent",
  "api":             "API",
};

const TAG_COLORS: Record<string, string> = {
  "auto-fill":       "bg-violet-100 text-violet-700",
  "email-auto-fill": "bg-indigo-100 text-indigo-700",
  "generate":        "bg-blue-100 text-blue-700",
  "chat":            "bg-cyan-100 text-cyan-700",
  "quality-analysis":"bg-amber-100 text-amber-700",
  "review-order":    "bg-orange-100 text-orange-700",
  "suggest-caterer": "bg-green-100 text-green-700",
  "order-gen":       "bg-teal-100 text-teal-700",
  "send-email":      "bg-emerald-100 text-emerald-700",
  "api":             "bg-slate-100 text-slate-600",
};

const STATUS_CONFIG = {
  ok:       { icon: CheckCircle2, color: "text-emerald-500", label: "OK"       },
  error:    { icon: XCircle,      color: "text-red-500",     label: "Error"    },
  fallback: { icon: AlertCircle,  color: "text-amber-500",   label: "Fallback" },
};

function fmt(iso: string) {
  if (!iso) return "—";
  const d = new Date(iso + "Z");
  return d.toLocaleString("en-AU", { dateStyle: "short", timeStyle: "medium" });
}

function Expandable({ text, max = 120 }: { text: string; max?: number }) {
  const [open, setOpen] = useState(false);
  if (!text) return <span className="text-slate-400 italic">—</span>;
  const short = text.length <= max;
  return (
    <div>
      <p className="text-xs text-slate-600 font-mono whitespace-pre-wrap break-all leading-relaxed">
        {open || short ? text : text.slice(0, max) + "…"}
      </p>
      {!short && (
        <button
          onClick={() => setOpen(v => !v)}
          className="mt-0.5 flex items-center gap-0.5 text-[10px] text-brand font-medium hover:underline"
        >
          {open ? <><ChevronUp size={11} /> less</> : <><ChevronDown size={11} /> more</>}
        </button>
      )}
    </div>
  );
}

export default function AILogPage() {
  const [logs, setLogs]       = useState<AILogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("http://localhost:8001/api/ai-log");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setLogs(data.logs || []);
    } catch (e: any) {
      setError(e.message || "Failed to load AI log");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const allTags = Array.from(new Set(logs.map(l => l.tag)));

  const filtered = logs.filter(l => {
    if (tagFilter !== "all" && l.tag !== tagFilter) return false;
    if (statusFilter !== "all" && l.status !== statusFilter) return false;
    return true;
  });

  const totalTokens = logs.reduce((acc, l) => acc + (l.inputTokens ?? 0) + (l.outputTokens ?? 0), 0);
  const errorCount  = logs.filter(l => l.status === "error").length;

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Bot size={22} className="text-brand" />
            AI Log
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            All Claude API calls made through the Catering backend
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Total calls",   value: logs.length,  icon: Bot,          color: "text-brand" },
          { label: "Tokens used",   value: totalTokens > 0 ? totalTokens.toLocaleString() : "—", icon: Zap, color: "text-amber-500" },
          { label: "Errors",        value: errorCount,   icon: XCircle,      color: errorCount > 0 ? "text-red-500" : "text-slate-300" },
          { label: "Last call",     value: logs[0] ? fmt(logs[0].calledAt) : "—", icon: Clock, color: "text-slate-400" },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
            <s.icon size={18} className={s.color} />
            <div>
              <p className="text-xs text-slate-400">{s.label}</p>
              <p className="text-sm font-bold text-slate-800">{String(s.value)}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <span className="text-xs text-slate-500 font-medium">Tag:</span>
        {["all", ...allTags].map(t => (
          <button
            key={t}
            onClick={() => setTagFilter(t)}
            className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
              tagFilter === t
                ? "bg-brand text-white"
                : "bg-slate-100 text-slate-500 hover:bg-slate-200"
            }`}
          >
            {t === "all" ? "All" : (TAG_LABELS[t] ?? t)}
          </button>
        ))}
        <span className="text-xs text-slate-300 mx-1">|</span>
        <span className="text-xs text-slate-500 font-medium">Status:</span>
        {["all", "ok", "error", "fallback"].map(s => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
              statusFilter === s
                ? "bg-brand text-white"
                : "bg-slate-100 text-slate-500 hover:bg-slate-200"
            }`}
          >
            {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center h-40">
          <div className="animate-spin h-6 w-6 border-2 border-brand border-t-transparent rounded-full" />
        </div>
      ) : error ? (
        <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-center">
          <XCircle size={28} className="text-red-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-red-700">{error}</p>
          <p className="text-xs text-red-500 mt-1">Make sure the backend is running on port 8001</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Bot size={36} className="text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-500">
            {logs.length === 0 ? "No AI calls recorded yet" : "No entries match the current filters"}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {logs.length === 0
              ? "Interactions will appear here once the AI features are used"
              : "Try clearing the filters"}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-slate-400">{filtered.length} entr{filtered.length === 1 ? "y" : "ies"}</p>
          {filtered.map(entry => {
            const status = STATUS_CONFIG[entry.status] ?? STATUS_CONFIG.ok;
            const StatusIcon = status.icon;
            const tagColor = TAG_COLORS[entry.tag] ?? "bg-slate-100 text-slate-600";
            return (
              <div
                key={entry.id}
                className="bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors"
              >
                {/* Top row */}
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <StatusIcon size={14} className={status.color} />
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${tagColor}`}>
                    {TAG_LABELS[entry.tag] ?? entry.tag}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono">{entry.model}</span>
                  {entry.inputTokens != null && (
                    <span className="text-[11px] text-slate-400">
                      {entry.inputTokens + (entry.outputTokens ?? 0)} tokens
                      <span className="text-slate-300 mx-1">·</span>
                      {entry.inputTokens} in / {entry.outputTokens} out
                    </span>
                  )}
                  <span className="ml-auto text-[11px] text-slate-400">{fmt(entry.calledAt)}</span>
                </div>

                {/* Prompt + Response */}
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                      {entry.model === "system" ? "Operation" : "Prompt"}
                    </p>
                    <Expandable text={entry.promptPreview} />
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                      {entry.status === "error" ? "Error" : "Response"}
                    </p>
                    {entry.status === "error" ? (
                      <p className="text-xs text-red-600 font-mono break-all">{entry.error}</p>
                    ) : (
                      <Expandable text={entry.responsePreview} />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
