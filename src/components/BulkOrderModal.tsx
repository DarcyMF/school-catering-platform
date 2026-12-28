import { useState, useEffect } from "react";
import {
  X, Loader, Send, CheckCircle, AlertTriangle, ChefHat,
  Calendar, DollarSign, Users, RotateCcw,
} from "lucide-react";

const API_BASE = "http://localhost:8001";
const SENT_STATUSES = new Set(["sent","confirmed","preparing","out_for_delivery","arrived","delivered","completed"]);
const DAY_OFFSET: Record<string, number> = { Monday:0,Tuesday:1,Wednesday:2,Thursday:3,Friday:4,Saturday:5,Sunday:6 };

function sessionDate(dayOfWeek: string, weekStart: string): string {
  const dt = new Date(weekStart + "T00:00:00");
  dt.setDate(dt.getDate() + (DAY_OFFSET[dayOfWeek] ?? 0));
  return dt.toISOString().split("T")[0];
}

interface SessionInput {
  id: string;
  school: string;
  caterer_id: string | null;
  caterer_name: string | null;
  caterer_email: string | null;
  day_of_week: string;
  current_order: { id: string; status: string; total_meals: number; total_cost: number } | null;
}

interface SessionPreview {
  sessionId: string;
  schoolName: string;
  catererName: string;
  catererEmail: string;
  dayOfWeek: string;
  sDate: string;
  orderId: string | null;
  orderStatus: string | null;
  totalMeals: number;
  totalCost: number;
  warnings: string[];
  error: string | null;
  alreadySent: boolean;
}

export interface BulkOrderModalProps {
  onClose: () => void;
  weekStart: string;
  sessions: SessionInput[];
}

export function BulkOrderModal({ onClose, weekStart, sessions }: BulkOrderModalProps) {
  type Phase = "generating" | "preview" | "sending" | "done";
  const [phase, setPhase] = useState<Phase>("generating");
  const [previews, setPreviews] = useState<SessionPreview[]>([]);
  const [sendResults, setSendResults] = useState<{ sessionId: string; schoolName: string; success: boolean; error?: string }[]>([]);

  const weekMon = new Date(weekStart + "T00:00:00");
  const weekFri = new Date(weekMon); weekFri.setDate(weekMon.getDate() + 4);
  const weekLabel = `${weekMon.toLocaleDateString("en-AU", { day:"numeric", month:"short" })} – ${weekFri.toLocaleDateString("en-AU", { day:"numeric", month:"short", year:"numeric" })}`;

  useEffect(() => { generateAll(); }, []);

  async function generateAll() {
    setPhase("generating");
    const activeSessions = sessions.filter(s => s.caterer_id);

    const results = await Promise.allSettled(
      activeSessions.map(async (session): Promise<SessionPreview> => {
        const sDate = sessionDate(session.day_of_week, weekStart);

        // Already sent — skip generation
        if (session.current_order && SENT_STATUSES.has(session.current_order.status)) {
          return {
            sessionId: session.id, schoolName: session.school,
            catererName: session.caterer_name ?? "", catererEmail: session.caterer_email ?? "",
            dayOfWeek: session.day_of_week, sDate,
            orderId: session.current_order.id, orderStatus: session.current_order.status,
            totalMeals: session.current_order.total_meals, totalCost: session.current_order.total_cost,
            warnings: [], error: null, alreadySent: true,
          };
        }

        const res = await fetch(`${API_BASE}/api/orders/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_id: session.id, week_start_date: weekStart }),
        });
        const body = await res.json();

        if (!res.ok) {
          let msg = "Generation failed";
          if (typeof body.detail === "string") {
            msg = body.detail;
          } else if (body.detail && typeof body.detail === "object") {
            const d = body.detail as { message?: string; unassigned?: { studentName: string; dietaryTags: string[] }[] };
            const names = (d.unassigned || []).map((u: any) => u.studentName);
            msg = d.message ?? "Generation failed";
            if (names.length > 0) msg += ` (${names.join(", ")})`;
          }
          return {
            sessionId: session.id, schoolName: session.school,
            catererName: session.caterer_name ?? "", catererEmail: session.caterer_email ?? "",
            dayOfWeek: session.day_of_week, sDate,
            orderId: null, orderStatus: null, totalMeals: 0, totalCost: 0,
            warnings: [], error: msg, alreadySent: false,
          };
        }

        return {
          sessionId: session.id, schoolName: session.school,
          catererName: session.caterer_name ?? "", catererEmail: session.caterer_email ?? "",
          dayOfWeek: session.day_of_week, sDate,
          orderId: body.id, orderStatus: body.status,
          totalMeals: body.total_meals ?? 0, totalCost: body.total_cost ?? 0,
          warnings: body.warnings ?? [], error: null, alreadySent: false,
        };
      })
    );

    const resolved: SessionPreview[] = results.map((r, i) => {
      if (r.status === "fulfilled") return r.value;
      const s = activeSessions[i];
      return {
        sessionId: s.id, schoolName: s.school,
        catererName: s.caterer_name ?? "", catererEmail: s.caterer_email ?? "",
        dayOfWeek: s.day_of_week, sDate: sessionDate(s.day_of_week, weekStart),
        orderId: null, orderStatus: null, totalMeals: 0, totalCost: 0,
        warnings: [], error: (r as PromiseRejectedResult).reason?.message ?? "Unknown error",
        alreadySent: false,
      };
    });

    resolved.sort((a, b) => {
      if (a.error && !b.error) return 1;
      if (!a.error && b.error) return -1;
      if (a.alreadySent && !b.alreadySent) return 1;
      if (!a.alreadySent && b.alreadySent) return -1;
      return (DAY_OFFSET[a.dayOfWeek] ?? 0) - (DAY_OFFSET[b.dayOfWeek] ?? 0);
    });

    setPreviews(resolved);
    setPhase("preview");
  }

  async function sendAll() {
    setPhase("sending");
    const toSend = previews.filter(p => p.orderId && !p.alreadySent && !p.error);

    const results = await Promise.allSettled(
      toSend.map(async p => {
        const res = await fetch(`${API_BASE}/api/orders/${p.orderId}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "sent" }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(typeof body.detail === "string" ? body.detail : "Failed to send");
        }
      })
    );

    setSendResults(results.map((r, i) => ({
      sessionId: toSend[i].sessionId,
      schoolName: toSend[i].schoolName,
      success: r.status === "fulfilled",
      error: r.status === "rejected" ? (r as PromiseRejectedResult).reason?.message : undefined,
    })));
    setPhase("done");
  }

  const toSendCount = previews.filter(p => p.orderId && !p.alreadySent && !p.error).length;
  const alreadySentCount = previews.filter(p => p.alreadySent).length;
  const errorCount = previews.filter(p => !!p.error).length;
  const totalCostAll = previews.filter(p => !p.error && !p.alreadySent).reduce((s, p) => s + p.totalCost, 0);
  const successCount = sendResults.filter(r => r.success).length;
  const failedCount = sendResults.filter(r => !r.success).length;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">

        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {phase === "done" ? "Orders Sent" : "Generate & Send Orders"}
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">Week of {weekLabel}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">

          {/* Loading */}
          {(phase === "generating" || phase === "sending") && (
            <div className="flex flex-col items-center justify-center py-16 gap-3">
              <div className="w-12 h-12 rounded-full bg-brand/10 flex items-center justify-center">
                {phase === "generating"
                  ? <Loader size={22} className="animate-spin text-brand" />
                  : <Send size={22} className="text-brand" />}
              </div>
              <p className="text-sm font-medium text-slate-700">
                {phase === "generating" ? "Generating orders for all sessions…" : "Sending orders to caterers…"}
              </p>
              <p className="text-xs text-slate-400">This may take a few seconds</p>
            </div>
          )}

          {/* Preview */}
          {phase === "preview" && (
            <>
              {/* Summary strip */}
              {previews.length > 0 && (
                <div className="px-6 py-3 bg-slate-50 border-b border-slate-100 flex items-center gap-5 flex-wrap text-xs text-slate-600">
                  <span><span className="font-bold text-slate-900">{previews.length}</span> sessions</span>
                  {toSendCount > 0 && <span><span className="font-bold text-brand">{toSendCount}</span> ready to send</span>}
                  {alreadySentCount > 0 && <span><span className="font-bold text-sky-600">{alreadySentCount}</span> already sent</span>}
                  {errorCount > 0 && <span><span className="font-bold text-red-600">{errorCount}</span> need attention</span>}
                  {totalCostAll > 0 && <span className="ml-auto font-semibold text-slate-700">Est. ${totalCostAll.toFixed(0)}</span>}
                </div>
              )}

              {previews.length === 0 && (
                <div className="py-14 text-center text-slate-400">
                  <Calendar size={28} className="mx-auto mb-3 opacity-30" />
                  <p className="text-sm">No active sessions with caterers assigned this week.</p>
                </div>
              )}

              <div className="divide-y divide-slate-100">
                {previews.map(p => {
                  const hasWarnings = p.warnings.length > 0;
                  return (
                    <div key={p.sessionId} className={`px-6 py-4 ${p.error ? "bg-red-50/40" : p.alreadySent ? "opacity-60" : ""}`}>
                      <div className="flex items-start gap-3">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                          p.error ? "bg-red-100" : p.alreadySent ? "bg-slate-100" : hasWarnings ? "bg-amber-50" : "bg-emerald-50"
                        }`}>
                          {p.error
                            ? <AlertTriangle size={14} className="text-red-500" />
                            : p.alreadySent
                            ? <CheckCircle size={14} className="text-slate-400" />
                            : hasWarnings
                            ? <AlertTriangle size={14} className="text-amber-500" />
                            : <Send size={14} className="text-emerald-600" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-slate-900">{p.schoolName}</span>
                            {p.alreadySent && (
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 font-semibold">Already sent</span>
                            )}
                            {p.error && (
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold">Can't generate</span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 mt-0.5 flex-wrap text-xs text-slate-500">
                            <span className="flex items-center gap-1"><ChefHat size={10} />{p.catererName}</span>
                            <span className="flex items-center gap-1"><Calendar size={10} />{p.dayOfWeek} · {p.sDate}</span>
                            {!p.error && (
                              <>
                                <span className="flex items-center gap-1"><Users size={10} />{p.totalMeals} meals</span>
                                {p.totalCost > 0 && <span className="flex items-center gap-1"><DollarSign size={10} />${p.totalCost.toFixed(0)}</span>}
                              </>
                            )}
                          </div>
                          {p.error && (
                            <p className="text-xs text-red-600 mt-1.5 font-medium bg-red-50 px-2 py-1 rounded">{p.error}</p>
                          )}
                          {p.warnings.map((w, i) => (
                            <p key={i} className="text-xs text-amber-700 mt-1 flex items-start gap-1">
                              <AlertTriangle size={10} className="shrink-0 mt-0.5" />{w}
                            </p>
                          ))}
                          {!p.catererEmail && !p.error && !p.alreadySent && (
                            <p className="text-xs text-red-600 mt-1 flex items-center gap-1">
                              <AlertTriangle size={10} />No email on file — order will generate but can't be sent
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* Done */}
          {phase === "done" && (
            <div className="p-6">
              <div className={`flex items-center gap-4 p-5 rounded-2xl mb-6 ${failedCount === 0 ? "bg-emerald-50 border border-emerald-200" : "bg-amber-50 border border-amber-200"}`}>
                <div className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${failedCount === 0 ? "bg-emerald-100" : "bg-amber-100"}`}>
                  {failedCount === 0 ? <CheckCircle size={22} className="text-emerald-600" /> : <AlertTriangle size={22} className="text-amber-600" />}
                </div>
                <div>
                  <p className="text-base font-bold text-slate-900">
                    {successCount} order{successCount !== 1 ? "s" : ""} sent successfully
                    {failedCount > 0 && ` · ${failedCount} failed`}
                  </p>
                  <p className="text-sm text-slate-500 mt-0.5">
                    {alreadySentCount > 0 && `${alreadySentCount} were already sent · `}
                    {errorCount > 0 && `${errorCount} session${errorCount !== 1 ? "s" : ""} couldn't be generated`}
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                {sendResults.map(r => (
                  <div key={r.sessionId} className={`flex items-center gap-3 px-4 py-2.5 rounded-xl border ${r.success ? "border-emerald-100 bg-emerald-50/60" : "border-red-100 bg-red-50/60"}`}>
                    {r.success
                      ? <CheckCircle size={14} className="text-emerald-600 shrink-0" />
                      : <AlertTriangle size={14} className="text-red-500 shrink-0" />}
                    <span className="text-sm font-medium text-slate-800 flex-1">{r.schoolName}</span>
                    {r.error && <span className="text-xs text-red-600 truncate max-w-[200px]">{r.error}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <button
            onClick={phase === "preview" ? generateAll : onClose}
            className="flex items-center gap-1.5 px-4 py-2 text-sm text-slate-600 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
          >
            {phase === "preview" ? <><RotateCcw size={13} /> Regenerate</> : "Close"}
          </button>

          {phase === "preview" && (
            toSendCount === 0 ? (
              <span className="text-sm text-slate-400">
                {previews.length === 0 ? "No sessions to send" : "All orders already sent or have errors"}
              </span>
            ) : (
              <button
                onClick={sendAll}
                className="flex items-center gap-2 px-5 py-2 bg-brand text-white rounded-lg text-sm font-semibold hover:bg-brand/90 transition-colors shadow-sm"
              >
                <Send size={14} />
                Send {toSendCount} order{toSendCount !== 1 ? "s" : ""}
                {totalCostAll > 0 && <span className="opacity-75 text-xs">· ${totalCostAll.toFixed(0)}</span>}
              </button>
            )
          )}

          {phase === "done" && (
            <button onClick={onClose} className="px-5 py-2 bg-brand text-white rounded-lg text-sm font-semibold hover:bg-brand/90 transition-colors">
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
