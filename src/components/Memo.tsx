import { useState } from "react";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-[10px] font-black text-brand uppercase tracking-widest mb-3 pb-1.5 border-b border-brand/20">{title}</h3>
      {children}
    </div>
  );
}

function Li({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5 text-sm text-slate-700 leading-relaxed">
      <span className="text-brand shrink-0 mt-0.5 font-black">–</span>
      <span>{children}</span>
    </li>
  );
}

function Tag({ label, color = "slate" }: { label: string; color?: "brand" | "slate" | "emerald" | "amber" | "red" }) {
  const cls = {
    brand:   "bg-brand/10 text-brand border-brand/20",
    slate:   "bg-slate-100 text-slate-600 border-slate-200",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
    amber:   "bg-amber-50 text-amber-700 border-amber-200",
    red:     "bg-red-50 text-red-700 border-red-200",
  }[color];
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wide ${cls}`}>{label}</span>;
}

const MODULES = [
  {
    id: "caterer-pipeline",
    status: "complete",
    label: "Caterer Pipeline",
    summary: "End-to-end caterer setup: approved caterers, PDF-sourced menus, pricing, and session linking.",
    details: [
      "Admin sends templated outreach emails from within the app",
      "Caterer replies with menu — AI parses email body to extract items, dietary tags, contact details",
      "Parsed data creates a draft CatererRequest for admin review",
      "Admin approves and selects which sessions to link the caterer to",
      "Only items from Resources/caterer-menus.pdf are retained as the menu source of truth",
      "Caterer cards show cost per item, delivery cost per school, and current-week cost",
      "Quality monitoring shows ratings only after real student rating data exists",
    ],
    decision: "AI parsing via Claude API — email bodies are too varied for regex. The model extracts structured data (items, pricing, tags) with high accuracy and flags confidence score.",
    tradeoff: "False positives in dietary tag extraction (e.g., 'gluten-reduced' mapped to 'gluten-free') are caught at admin review rather than automated; human stays in the loop for health-critical decisions.",
    color: "emerald" as const,
  },
  {
    id: "student-portal",
    status: "complete",
    label: "Student Portal",
    summary: "Student-facing meal selection UI: browse weekly menu, submit requests, view history, rate past meals.",
    details: [
      "Students log in via unique student ID; no password required (low-friction for young users)",
      "Portal shows this week's available menu, filtered by student's own dietary restrictions",
      "One selection per week per session — form locks after Wednesday deadline",
      "Meal request submitted as Pending; Admin approves in bulk on Thursday",
      "Students can mark themselves absent for a session; the absence is stored and meal ordering is blocked",
      "Post-meal rating flow appears after delivery is confirmed",
    ],
    decision: "Show only compliant items by default (dietary filter applied automatically) rather than showing all items with warning badges. Reduces cognitive load and the chance of a student selecting an unsafe item.",
    tradeoff: "Students can't see what they're missing out on (items filtered away). A 'show all' toggle was considered but cut to keep the interface clean.",
    color: "brand" as const,
  },
  {
    id: "order-workflow",
    status: "complete",
    label: "Order Generation",
    summary: "Admin approves requests and the system aggregates meals into delivery-ready orders.",
    details: [
      "Admin views 'Order Queue' — all pending meal requests for next week",
      "'Approve All' bulk-approves in one click; individual overrides possible",
      "Orders are created in the DB with session, caterer, item quantities, delivery details, and item pricing",
      "Absent students are excluded from active rosters and order quantities for the affected session date",
      "Delivery tracking continues from prepared orders without dispatching caterer emails",
    ],
    decision: "Keep order generation separate from delivery email dispatch. The system now prepares operational order records without sending emails to caterers.",
    tradeoff: "Caterer communication is handled outside this app; the product focuses on request capture, order preparation, delivery tracking, and feedback.",
    color: "brand" as const,
  },
  {
    id: "delivery-tracking",
    status: "complete",
    label: "Delivery Tracking & Confirmation",
    summary: "On-site manager receives delivery, logs issues, and marks order arrived via Staff Portal delivery tab.",
    details: [
      "Staff Portal shows active deliveries (orders in confirmed / preparing / out_for_delivery / arrived state)",
      "Manager sees delivery checklist: arrived on time, all items correct, missing count, quality issue flag",
      "Submitting the form calls POST /api/orders/{id}/confirm-delivery",
      "Backend sets status = arrived, stamps arrived_at, stores delivery_issues JSON and manager_notes",
      "Delivery issues trigger quality review flag visible to admin in the Orders & Delivery view",
      "Student rating prompt is surfaced after delivery is confirmed",
    ],
    decision: "Delivery confirmation is separate from the status advancement buttons in the admin view. The manager's form captures structured issue data (booleans + count) rather than free text, so it can feed into automated quality scoring later.",
    tradeoff: "Staff Portal uses static resource data (RESOURCE_SESSIONS) rather than live DB sessions for the session sidebar, because staff don't need real-time DB session data — they just need their schedule.",
    color: "emerald" as const,
  },
  {
    id: "quality-monitoring",
    status: "complete",
    label: "Quality Monitoring",
    summary: "Rolling caterer quality scores from student ratings + delivery issue logs; admin alerts at threshold.",
    details: [
      "Caterer quality appears only when real student ratings exist",
      "Student ratings (1–5 stars + tags) are aggregated per caterer in the Quality Monitor",
      "Trend detection: improving / stable / declining based on rating trajectory",
      "Alert fires when average rating drops below 3.0 / 5.0",
      "Admin sees caterer-level breakdown with rating history and trend badge",
      "Delivery issue counts contribute to quality context (not yet formally weighted)",
    ],
    decision: "Quality rating is separate from the single admin-set qualityRating field — the monitoring view computes avgRating from student ratings independently. This means admin can override the display rating without affecting student-facing data.",
    tradeoff: "Trend detection uses simple comparison (is this week's average better or worse than last?) — not a rolling window regression. Sufficient for the scale of this system; would revisit for higher data volumes.",
    color: "amber" as const,
  },
  {
    id: "staff-portal",
    status: "complete",
    label: "Staff / Manager Portal",
    summary: "Session management, student roster, academic feedback, and delivery confirmation.",
    details: [
      "Staff log in with name/role; managers get more tabs than tutors",
      "Sessions tab shows today's session highlighted, with student roster and dietary summary",
      "Academic feedback tab lets staff log weekly effort grades per student",
      "Delivery tab lists active orders assigned to the manager's school; confirmation form logs issues",
    ],
    decision: "Staff portal uses static resource data (RESOURCE_SESSIONS, RESOURCE_STUDENTS, RESOURCE_MANAGERS) for the scheduling/roster side. The delivery and feedback tabs use live API calls. This hybrid approach was pragmatic — restructuring the static data to DB was out of scope.",
    tradeoff: "Static data means staff changes require a code deploy. Acceptable for a competition demo; production would migrate staff/session data to the DB.",
    color: "slate" as const,
  },
];

const ASSUMPTIONS = [
  { label: "Thursday preparation", body: "Orders are generated on Thursday for the following week. Delivery email sending has been removed; the app stores operational order records and pricing." },
  { label: "One caterer per session", body: "Each session is assigned one caterer at a time. Changing caterers requires admin action in the Sessions tab." },
  { label: "One meal per student per session", body: "Each student receives one individually boxed meal per session. The meal request form enforces a single selection per week." },
  { label: "Absence source of truth", body: "The system uses the Absences table to remove students from active session rosters and block meal ordering for that session date. Restoring attendance deletes the absence and makes the student visible again." },
  { label: "Menu source of truth", body: "Caterer menus are constrained to Resources/caterer-menus.pdf. Non-PDF menu items are removed from seed data and database refreshes." },
  { label: "Dietary data is student-maintained", body: "Dietary restrictions are set on the student record and do not change without admin action. The system treats them as ground truth — no in-meal verification." },
  { label: "Consistent on-site manager", body: "The same manager handles the same school on the same day. One-off changes are handled manually by operations staff." },
  { label: "Dinner break time is fixed", body: "Delivery arrives 5–10 minutes before dinner break. The dinnerBreakTime field drives both the delivery schedule and the 'Delivering in X mins' ETA shown to staff." },
];

export default function Memo() {
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between mb-6 flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Design Memorandum</h1>
          <p className="text-slate-400 mt-1 text-sm">Catering Operations Engineer Competition · May 2026</p>
        </div>
        <span className="shrink-0 px-3 py-1 bg-brand/10 text-brand text-xs font-bold rounded-full border border-brand/20 uppercase tracking-wider">Internal</span>
      </div>

      {/* Cover card */}
      <div className="bg-slate-900 text-white rounded-2xl overflow-hidden mb-6 shadow-lg">
        <div className="h-1 bg-gradient-to-r from-brand via-slate-400 to-brand" />
        <div className="px-7 py-6 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Project Brief</p>
            <p className="text-sm text-slate-300 leading-relaxed">
              Design and build a software system for Catering that manages the end-to-end catering workflow for students in tutoring sessions — from sourcing caterers and generating weekly orders to tracking deliveries and collecting post-meal feedback.
            </p>
            <div className="flex flex-wrap gap-2 mt-4">
              {["FastAPI · SQLite", "React · TypeScript · Vite", "Claude AI (email parsing)", "Tailwind CSS"].map(t => (
                <span key={t} className="text-[10px] font-mono bg-white/10 text-slate-300 px-2 py-0.5 rounded border border-white/10">{t}</span>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 text-center">
            {[
              { n: "20", label: "DB tables" },
              { n: "60+", label: "API endpoints" },
              { n: "6", label: "Portal views" },
              { n: "4", label: "User roles" },
            ].map(s => (
              <div key={s.label} className="bg-white/5 rounded-xl p-3 border border-white/10">
                <p className="text-2xl font-black text-white">{s.n}</p>
                <p className="text-[10px] text-slate-400 uppercase tracking-wide mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Module breakdown */}
      <div className="mb-6">
        <h2 className="text-lg font-bold text-slate-900 mb-4">What Was Built</h2>
        <div className="space-y-3">
          {MODULES.map(m => (
            <div key={m.id} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <button
                onClick={() => setExpanded(expanded === m.id ? null : m.id)}
                className="w-full flex items-center gap-4 px-5 py-4 text-left hover:bg-slate-50 transition-colors"
              >
                <div className="shrink-0">
                  <Tag label={m.status === "complete" ? "✓ Complete" : "In Progress"} color={m.status === "complete" ? "emerald" : "amber"} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-slate-900">{m.label}</p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">{m.summary}</p>
                </div>
                <span className="text-slate-300 text-sm shrink-0">{expanded === m.id ? "▲" : "▼"}</span>
              </button>
              {expanded === m.id && (
                <div className="border-t border-slate-100 px-5 py-4 grid grid-cols-1 md:grid-cols-3 gap-5">
                  <div className="md:col-span-1 space-y-3">
                    <Section title="What it does">
                      <ul className="space-y-1.5 mt-2">
                        {m.details.map((d, i) => <Li key={i}>{d}</Li>)}
                      </ul>
                    </Section>
                  </div>
                  <div className="space-y-4">
                    <Section title="Key Decision">
                      <p className="text-sm text-slate-700 leading-relaxed mt-1">{m.decision}</p>
                    </Section>
                    <Section title="Trade-off Accepted">
                      <p className="text-sm text-slate-600 leading-relaxed mt-1 italic">{m.tradeoff}</p>
                    </Section>
                  </div>
                  <div />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Assumptions */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden mb-6">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-900">Assumptions Made</h2>
        </div>
        <div className="divide-y divide-slate-100">
          {ASSUMPTIONS.map(a => (
            <div key={a.label} className="px-6 py-3.5 grid grid-cols-1 sm:grid-cols-4 gap-2">
              <p className="text-xs font-bold text-brand sm:col-span-1">{a.label}</p>
              <p className="text-sm text-slate-600 sm:col-span-3 leading-relaxed">{a.body}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Two-column reflections */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
          <Section title="What I'd Do Differently">
            <ul className="space-y-2 mt-2">
              <Li><strong>Start with real DB data for staff:</strong> The staff portal uses static resource data for scheduling/roster, which was pragmatic initially but created a dual-source problem. I'd model staff sessions in the DB from day one.</Li>
              <Li><strong>Single status machine, not split across files:</strong> Order status is advanced in three different places (Orders.tsx, StaffPortal.tsx, DeliverySection). A centralised state machine would prevent divergence.</Li>
              <Li><strong>Webhook-driven email processing:</strong> The email parser currently needs manual triggering. A real webhook from an email provider (e.g., SendGrid Inbound Parse) would make it fully automated.</Li>
              <Li><strong>Test the dietary matching edge cases first:</strong> I built the matching logic before identifying all the real-world dietary combinations students present. The edge cases (nut-free + halal + gluten-free) turned out to be the hardest part.</Li>
            </ul>
          </Section>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
          <Section title="Learnings">
            <ul className="space-y-2 mt-2">
              <Li><strong>Deleting steps is harder than adding them.</strong> The ordering workflow went through three iterations — each time removing a step that seemed important until it clearly wasn't.</Li>
              <Li><strong>Edge cases are the actual requirements.</strong> A student who is vegetarian + halal + nut-free is not an edge case at Catering — they're the norm. Building for the hardest combination first means simpler cases work automatically.</Li>
              <Li><strong>AI is good at extraction, not decision-making.</strong> The email parser works well because it's extracting structured facts from unstructured text. It fails if you ask it to decide whether a caterer is "good enough" — that's a human judgement.</Li>
              <Li><strong>Feedback loops cost more than they save at first.</strong> The rating-to-quality-score feedback loop was the right call not to fully automate — the data volume from a small cohort is too small for reliable signal. Manual review is more accurate at this scale.</Li>
            </ul>
          </Section>
        </div>
      </div>

      {/* What's next */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <Section title="What I'd Add With More Time">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 mt-3">
            {[
              "Webhook-based inbound email processing (auto-trigger on receipt)",
              "Last-minute absence adjustment — caterer receives reduced quantity same-day",
              "Mid-term enrolment workflow (new student gets first meal auto-assigned)",
              "Caterer rotation logic — auto-suggest replacement if quality drops",
              "Order analytics dashboard — popular items, waste tracking, spend trends",
              "Push notifications to on-site manager before delivery ETA",
              "Student preference learning — improve meal matching over time from ratings",
              "Dietary conflict detection at caterer-session assignment time",
            ].map((item, i) => (
              <div key={i} className="flex items-start gap-2 py-1.5">
                <span className="text-brand text-xs mt-0.5 font-black shrink-0">+</span>
                <p className="text-sm text-slate-600">{item}</p>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
