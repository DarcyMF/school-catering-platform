import { Users, Settings, ChefHat, School, ArrowRight, ArrowDown, CheckCircle, Mail, Star, Package, ClipboardCheck, Send, Calendar, Lock, Bell, Truck } from "lucide-react";

type Actor = "student" | "admin" | "caterer" | "manager";

const ACTOR_STYLES: Record<Actor, { bg: string; border: string; text: string; icon: typeof Users; label: string }> = {
  student:  { bg: "bg-slate-50",     border: "border-slate-300", text: "text-slate-700",  icon: Users,         label: "Student" },
  admin:    { bg: "bg-brand/5",      border: "border-brand/30",  text: "text-brand",      icon: Settings,      label: "Admin" },
  caterer:  { bg: "bg-amber-50",     border: "border-amber-200", text: "text-amber-700",  icon: ChefHat,       label: "Caterer" },
  manager:  { bg: "bg-emerald-50",   border: "border-emerald-200",text: "text-emerald-700",icon: School,        label: "On-site Manager" },
};

function Node({ actor, icon: Icon, title, body, dim }: { actor: Actor; icon: typeof Users; title: string; body: string; dim?: boolean }) {
  const s = ACTOR_STYLES[actor];
  return (
    <div className={`rounded-xl border p-3.5 ${s.bg} ${s.border} ${dim ? "opacity-30" : ""} min-w-[160px] max-w-[200px]`}>
      <div className={`flex items-center gap-1.5 mb-1.5 ${s.text}`}>
        <Icon size={12} />
        <span className="text-[10px] font-bold uppercase tracking-wider">{ACTOR_STYLES[actor].label}</span>
      </div>
      <p className="text-sm font-semibold text-slate-900 leading-snug">{title}</p>
      <p className="text-xs text-slate-500 mt-1 leading-relaxed">{body}</p>
    </div>
  );
}

function Arrow({ down }: { down?: boolean }) {
  return down
    ? <div className="flex justify-center my-1"><ArrowDown size={16} className="text-slate-300" /></div>
    : <div className="flex items-center px-2 shrink-0"><ArrowRight size={16} className="text-slate-300" /></div>;
}

function Phase({ number, label, days, children }: { number: number; label: string; days: string; children: React.ReactNode }) {
  return (
    <div className="flex-1 min-w-[200px]">
      <div className="mb-4 text-center">
        <div className="inline-flex items-center gap-2 bg-slate-900 text-white rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest">
          Phase {number}
        </div>
        <p className="text-sm font-bold text-slate-900 mt-2">{label}</p>
        <p className="text-xs text-slate-400">{days}</p>
      </div>
      <div className="space-y-3">
        {children}
      </div>
    </div>
  );
}

function Connector() {
  return (
    <div className="flex items-center shrink-0 px-1 pt-12">
      <div className="w-6 h-px bg-slate-200" />
      <ArrowRight size={14} className="text-slate-200 -ml-1" />
    </div>
  );
}

export default function ProcessDiagram() {
  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Process Flow Diagram</h1>
        <p className="text-slate-500 mt-1 text-sm">Catering end-to-end catering workflow — from caterer onboarding to meal delivery and feedback</p>
      </div>

      {/* ── Part A: Caterer Onboarding Pipeline ───────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden mb-6">
        <div className="bg-slate-900 text-white px-6 py-3 flex items-center gap-3">
          <div className="w-6 h-6 rounded-full bg-brand flex items-center justify-center text-white text-xs font-black shrink-0">A</div>
          <div>
            <p className="font-bold text-sm">Caterer Onboarding Pipeline</p>
            <p className="text-slate-400 text-xs">One-time setup · Runs before ordering can begin</p>
          </div>
        </div>
        <div className="p-6 overflow-x-auto">
          <div className="flex items-start gap-0 min-w-[860px]">

            <div className="flex-1 space-y-2.5">
              <div className="text-center mb-3">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Outreach</span>
              </div>
              <Node actor="admin" icon={Send} title="Send outreach email" body="Template-driven email to prospective caterer" />
              <Node actor="caterer" icon={Mail} title="Caterer replies with menu" body="Sends menu, pricing, dietary options via email" />
            </div>

            <Connector />

            <div className="flex-1 space-y-2.5">
              <div className="text-center mb-3">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">AI Parsing</span>
              </div>
              <Node actor="admin" icon={Settings} title="AI parses email" body="Extracts menu items, dietary tags, contact info automatically" />
              <Node actor="admin" icon={ClipboardCheck} title="Creates caterer request" body="Draft created in pipeline; admin reviews parsed data" />
            </div>

            <Connector />

            <div className="flex-1 space-y-2.5">
              <div className="text-center mb-3">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Review & Approval</span>
              </div>
              <Node actor="admin" icon={CheckCircle} title="Admin approves caterer" body="Selects sessions to link; menu items created in system" />
              <Node actor="admin" icon={Calendar} title="Session linked" body="Caterer assigned to one or more school sessions" />
            </div>

            <Connector />

            <div className="flex-1 space-y-2.5">
              <div className="text-center mb-3">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Active</span>
              </div>
              <Node actor="caterer" icon={ChefHat} title="Caterer is live" body="PDF-sourced menu and pricing are available for student selection" />
              <Node actor="admin" icon={Package} title="Costs visible" body="Admin sees item cost, delivery cost per school, and weekly total" />
            </div>

          </div>
        </div>
      </div>

      {/* ── Part B: Weekly Ordering Cycle ─────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden mb-6">
        <div className="bg-slate-900 text-white px-6 py-3 flex items-center gap-3">
          <div className="w-6 h-6 rounded-full bg-brand flex items-center justify-center text-white text-xs font-black shrink-0">B</div>
          <div>
            <p className="font-bold text-sm">Weekly Ordering Cycle</p>
            <p className="text-slate-400 text-xs">Repeats every week · Monday → next Monday delivery</p>
          </div>
        </div>

        <div className="p-6 overflow-x-auto">
          <div className="flex gap-0 min-w-[1000px]">

            <Phase number={1} label="Menu Opens" days="Monday – Wednesday">
              <Node actor="admin" icon={Settings} title="Admin sets weekly menu" body="Configures which items are available for this session & week" />
              <Arrow down />
              <Node actor="student" icon={Users} title="Students browse menu" body="Student portal shows dietary-filtered options from caterer" />
              <Arrow down />
              <Node actor="student" icon={ClipboardCheck} title="Submit meal request" body="Student selects one meal; request status = Pending" />
              <Arrow down />
              <Node actor="student" icon={Calendar} title="Mark absent if needed" body="Absence is stored; student is removed from active roster and ordering is blocked" />
            </Phase>

            <Connector />

            <Phase number={2} label="Lock & Approve" days="Wednesday midnight – Thursday morning">
              <Node actor="admin" icon={Lock} title="Menu locks" body="Deadline passes; no new student requests accepted" />
              <Arrow down />
              <Node actor="admin" icon={CheckCircle} title="Admin approves all" body="Bulk-approves pending requests; reviews edge cases" />
              <Arrow down />
              <Node actor="admin" icon={Settings} title="Order generated" body="System aggregates requests by caterer; creates order document" />
            </Phase>

            <Connector />

            <Phase number={3} label="Order Prep" days="Thursday">
              <Node actor="admin" icon={Send} title="Order prepared" body="Item list, quantities, and delivery details are stored for operations" />
              <Arrow down />
              <Node actor="caterer" icon={Mail} title="Caterer coordination" body="Operational team coordinates outside the app when needed" />
              <Arrow down />
              <Node actor="admin" icon={Bell} title="Order confirmed" body="Status updated; on-site manager notified of upcoming delivery" />
            </Phase>

            <Connector />

            <Phase number={4} label="Fulfillment" days="Friday – Following week">
              <Node actor="caterer" icon={ChefHat} title="Caterer prepares" body="Individual meal boxes labelled with student names / dietary notes" />
              <Arrow down />
              <Node actor="caterer" icon={Truck} title="Dispatches delivery" body="Driver departs; arrives 5–10 min before dinner break" />
              <Arrow down />
              <Node actor="manager" icon={Package} title="Manager receives" body="Checks delivery against order; signs off in Staff Portal" />
            </Phase>

            <Connector />

            <Phase number={5} label="Feedback Loop" days="Same evening">
              <Node actor="manager" icon={ClipboardCheck} title="Confirms receipt" body="Logs delivery issues, missing items, quality notes" />
              <Arrow down />
              <Node actor="student" icon={Star} title="Students rate meal" body="Ratings appear only after real feedback exists" />
              <Arrow down />
              <Node actor="admin" icon={Settings} title="Quality scores update" body="Caterer rating recalculated; alerts if score drops below 3/5" />
            </Phase>

          </div>
        </div>
      </div>

      {/* ── Part C: Decision nodes & edge cases ───────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden mb-6">
        <div className="bg-slate-900 text-white px-6 py-3 flex items-center gap-3">
          <div className="w-6 h-6 rounded-full bg-brand flex items-center justify-center text-white text-xs font-black shrink-0">C</div>
          <div>
            <p className="font-bold text-sm">Edge Cases & Decision Points</p>
            <p className="text-slate-400 text-xs">Human-in-the-loop checkpoints throughout the flow</p>
          </div>
        </div>
        <div className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                trigger: "Student has complex dietary need",
                decision: "Does the caterer's menu have a compliant item?",
                yes: "Auto-assign best match by dietary tag score",
                no: "Flag request for manual admin review",
                actor: "admin" as Actor,
              },
              {
                trigger: "Student absent on delivery day",
                decision: "Was absence reported before Wednesday?",
                yes: "Remove from active roster; block ordering; reduce quantity",
                no: "Restore attendance if absence was incorrect; otherwise keep hidden from active list",
                actor: "manager" as Actor,
              },
              {
                trigger: "Delivery arrives with issues",
                decision: "Missing items or quality complaint logged?",
                yes: "Admin notified; caterer quality score adjusted",
                no: "Delivery confirmed; order marked complete",
                actor: "admin" as Actor,
              },
            ].map((item, i) => {
              const s = ACTOR_STYLES[item.actor];
              return (
                <div key={i} className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200">
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Trigger</p>
                    <p className="text-sm font-semibold text-slate-900 mt-0.5">{item.trigger}</p>
                  </div>
                  <div className="px-4 py-3">
                    <div className="bg-slate-800 text-white rounded-lg px-3 py-2 text-xs font-medium mb-3 text-center">
                      ◆ {item.decision}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                        <p className="text-[9px] font-black text-emerald-600 uppercase mb-1">Yes →</p>
                        <p className="text-xs text-slate-700">{item.yes}</p>
                      </div>
                      <div className={`${s.bg} ${s.border} border rounded-lg p-2`}>
                        <p className={`text-[9px] font-black uppercase mb-1 ${s.text}`}>No →</p>
                        <p className="text-xs text-slate-700">{item.no}</p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Legend ────────────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-3">
        {Object.entries(ACTOR_STYLES).map(([key, s]) => {
          const Icon = s.icon;
          return (
            <div key={key} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border ${s.bg} ${s.border}`}>
              <Icon size={12} className={s.text} />
              <span className={`text-xs font-semibold ${s.text}`}>{s.label}</span>
            </div>
          );
        })}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50">
          <Settings size={12} className="text-slate-400" />
          <span className="text-xs font-semibold text-slate-400">System (automated)</span>
        </div>
      </div>
    </div>
  );
}
