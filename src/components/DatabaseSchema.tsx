import { useState } from "react";

type ColDef = { n: string; t: string; note?: string };
type TableDef = { name: string; desc: string; columns: ColDef[]; color: string };

const PK  = "PK · UUID";
const FK  = (t: string) => `FK → ${t}`;
const JSON_ARR = "JSON array";

const TABLES: Record<string, TableDef[]> = {
  "Core Entities": [
    {
      name: "schools", desc: "Physical school campuses",
      color: "border-slate-400",
      columns: [
        { n: "id",                  t: PK },
        { n: "name",                t: "VARCHAR" },
        { n: "address",             t: "TEXT" },
        { n: "suburb",              t: "VARCHAR" },
        { n: "state",               t: "VARCHAR",  note: "default QLD" },
        { n: "postcode",            t: "VARCHAR" },
        { n: "campus",              t: "VARCHAR" },
        { n: "contact_name",        t: "VARCHAR" },
        { n: "contact_email",       t: "VARCHAR" },
        { n: "contact_phone",       t: "VARCHAR" },
        { n: "default_send_time",   t: "VARCHAR",  note: "default 06:00" },
        { n: "default_lock_deadline",t: "VARCHAR", note: "default Wed 23:59" },
        { n: "is_active",           t: "BOOLEAN" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
    {
      name: "students", desc: "Enrolled students with dietary profiles",
      color: "border-slate-400",
      columns: [
        { n: "id",                  t: PK },
        { n: "name",                t: "VARCHAR" },
        { n: "school_id",           t: FK("schools") },
        { n: "year_level",          t: "INTEGER" },
        { n: "dietary_restrictions",t: JSON_ARR,   note: "vegetarian, halal, etc." },
        { n: "taste_preferences",   t: JSON_ARR,   note: "spicy, italian, etc." },
        { n: "parent_name",         t: "VARCHAR" },
        { n: "parent_email",        t: "VARCHAR" },
        { n: "parent_phone",        t: "VARCHAR" },
        { n: "student_email",       t: "VARCHAR" },
        { n: "notes",               t: "TEXT" },
        { n: "is_active",           t: "BOOLEAN" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
    {
      name: "sessions", desc: "Weekly tutoring sessions per school per day",
      color: "border-brand",
      columns: [
        { n: "id",                  t: PK },
        { n: "school_id",           t: FK("schools") },
        { n: "caterer_id",          t: FK("caterers"),   note: "nullable" },
        { n: "manager_id",          t: FK("onsite_managers"), note: "nullable" },
        { n: "name",                t: "VARCHAR" },
        { n: "day_of_week",         t: "VARCHAR",  note: "Monday–Friday" },
        { n: "start_time",          t: "VARCHAR" },
        { n: "end_time",            t: "VARCHAR" },
        { n: "dinner_break_time",   t: "VARCHAR",  note: "default 16:15" },
        { n: "delivery_time",       t: "VARCHAR" },
        { n: "delivery_instructions",t: "TEXT" },
        { n: "building",            t: "VARCHAR" },
        { n: "room",                t: "VARCHAR" },
        { n: "student_capacity",    t: "INTEGER" },
        { n: "status",              t: "VARCHAR",  note: "active | inactive | cancelled" },
        { n: "is_active",           t: "BOOLEAN" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
    {
      name: "caterers", desc: "Approved catering vendors",
      color: "border-amber-400",
      columns: [
        { n: "id",                  t: PK },
        { n: "name",                t: "VARCHAR" },
        { n: "email",               t: "VARCHAR" },
        { n: "phone",               t: "VARCHAR" },
        { n: "contact_person",      t: "VARCHAR" },
        { n: "address",             t: "TEXT" },
        { n: "notes",               t: "TEXT" },
        { n: "quality_rating",      t: "INTEGER",  note: "1–5 admin-set score" },
        { n: "is_active",           t: "BOOLEAN" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
    {
      name: "menu_items", desc: "Individual meal options per caterer",
      color: "border-amber-400",
      columns: [
        { n: "id",                  t: PK },
        { n: "caterer_id",          t: FK("caterers") },
        { n: "name",                t: "VARCHAR" },
        { n: "description",         t: "TEXT" },
        { n: "dietary_tags",        t: JSON_ARR,   note: "vegetarian, halal, gf…" },
        { n: "contains",            t: JSON_ARR,   note: "allergens list" },
        { n: "estimated_cost",      t: "FLOAT" },
        { n: "available",           t: "BOOLEAN" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
    {
      name: "onsite_managers", desc: "On-site staff who receive deliveries",
      color: "border-emerald-400",
      columns: [
        { n: "id",                  t: PK },
        { n: "name",                t: "VARCHAR" },
        { n: "email",               t: "VARCHAR" },
        { n: "phone",               t: "VARCHAR" },
        { n: "emergency_phone",     t: "VARCHAR" },
        { n: "school_id",           t: FK("schools") },
        { n: "default_day_of_week", t: "VARCHAR" },
        { n: "availability_notes",  t: "TEXT" },
        { n: "is_active",           t: "BOOLEAN" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
  ],

  "Orders & Delivery": [
    {
      name: "orders", desc: "Weekly meal orders — one per session per week",
      color: "border-brand",
      columns: [
        { n: "id",                  t: PK },
        { n: "session_id",          t: FK("sessions") },
        { n: "caterer_id",          t: FK("caterers") },
        { n: "week_start_date",     t: "DATE",     note: "ISO format Monday" },
        { n: "status",              t: "VARCHAR",  note: "draft→generated→sent→confirmed→preparing→out_for_delivery→arrived→delivered→completed" },
        { n: "total_meals",         t: "INTEGER" },
        { n: "delivery_notes",      t: "TEXT" },
        { n: "manager_id",          t: FK("onsite_managers") },
        { n: "manager_notes",       t: "TEXT" },
        { n: "delivery_issues",     t: JSON_ARR,   note: "arrivedOnTime, itemsCorrect, missingCount, qualityIssue" },
        { n: "generated_at",        t: "TIMESTAMP" },
        { n: "sent_at",             t: "TIMESTAMP" },
        { n: "confirmed_at",        t: "TIMESTAMP" },
        { n: "arrived_at",          t: "TIMESTAMP" },
        { n: "delivered_at",        t: "TIMESTAMP" },
        { n: "completed_at",        t: "TIMESTAMP" },
        { n: "cancelled_at",        t: "TIMESTAMP" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
    {
      name: "order_items", desc: "Line items within an order — one per menu item",
      color: "border-brand",
      columns: [
        { n: "id",                  t: PK },
        { n: "order_id",            t: FK("orders") },
        { n: "menu_item_id",        t: FK("menu_items") },
        { n: "student_id",          t: FK("students"),  note: "nullable" },
        { n: "quantity",            t: "INTEGER" },
        { n: "unit_price",          t: "FLOAT" },
        { n: "dietary_tags",        t: JSON_ARR },
        { n: "notes",               t: "VARCHAR" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
  ],

  "Student Engagement": [
    {
      name: "meal_requests", desc: "Student meal selections per week",
      color: "border-slate-300",
      columns: [
        { n: "id",                  t: PK },
        { n: "student_id",          t: FK("students") },
        { n: "session_id",          t: FK("sessions") },
        { n: "week_start_date",     t: "DATE" },
        { n: "requested_menu_item_id", t: FK("menu_items") },
        { n: "status",              t: "VARCHAR",  note: "pending | approved | rejected" },
        { n: "reason",              t: "TEXT" },
        { n: "created_at",          t: "TIMESTAMP" },
        { n: "updated_at",          t: "TIMESTAMP" },
      ],
    },
    {
      name: "meal_ratings", desc: "Post-meal student ratings and feedback",
      color: "border-amber-300",
      columns: [
        { n: "id",                  t: PK },
        { n: "student_id",          t: FK("students") },
        { n: "session_id",          t: FK("sessions") },
        { n: "menu_item_id",        t: FK("menu_items") },
        { n: "order_id",            t: "VARCHAR",  note: "nullable ref to orders.id" },
        { n: "date",                t: "DATE" },
        { n: "rating",              t: "INTEGER",  note: "1–5" },
        { n: "feedback",            t: "TEXT" },
        { n: "tags",                t: JSON_ARR,   note: "too_cold, wrong_item, etc." },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
    {
      name: "student_feedback", desc: "Academic effort feedback from staff",
      color: "border-slate-300",
      columns: [
        { n: "id",                  t: PK },
        { n: "student_id",          t: FK("students") },
        { n: "staff_name",          t: "VARCHAR" },
        { n: "session_id",          t: FK("sessions") },
        { n: "week_start_date",     t: "DATE" },
        { n: "subject",             t: "VARCHAR" },
        { n: "effort_grade",        t: "VARCHAR",  note: "Excellent → Unsatisfactory" },
        { n: "feedback_text",       t: "TEXT" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
    {
      name: "attendance", desc: "Per-session attendance records",
      color: "border-slate-300",
      columns: [
        { n: "id",                  t: PK },
        { n: "student_id",          t: FK("students") },
        { n: "session_id",          t: FK("sessions") },
        { n: "date",                t: "DATE" },
        { n: "present",             t: "BOOLEAN" },
        { n: "notes",               t: "VARCHAR" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
    {
      name: "absences", desc: "Pre-reported student absences (reduces order qty)",
      color: "border-red-300",
      columns: [
        { n: "id",                  t: PK },
        { n: "student_id",          t: FK("students") },
        { n: "session_id",          t: FK("sessions") },
        { n: "date",                t: "DATE" },
        { n: "reason",              t: "VARCHAR" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
    {
      name: "exclusions", desc: "School-wide closures / event exclusions",
      color: "border-red-300",
      columns: [
        { n: "id",                  t: PK },
        { n: "school_id",           t: FK("schools") },
        { n: "date",                t: "DATE" },
        { n: "reason",              t: "VARCHAR" },
        { n: "affected_year_levels",t: "VARCHAR",  note: "default All" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
  ],

  "Menu Configuration": [
    {
      name: "weekly_menu_configs", desc: "Admin-curated item availability per week per session",
      color: "border-brand",
      columns: [
        { n: "id",                  t: PK },
        { n: "session_id",          t: FK("sessions") },
        { n: "week_start_date",     t: "DATE" },
        { n: "available_item_ids",  t: JSON_ARR,   note: "subset of caterer menu_items" },
        { n: "status",              t: "VARCHAR",  note: "open | locked | closed" },
        { n: "lock_deadline",       t: "VARCHAR",  note: "e.g. Wednesday 23:59" },
        { n: "send_time_override",  t: "VARCHAR" },
        { n: "created_by",          t: "VARCHAR" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
  ],

  "Caterer Pipeline": [
    {
      name: "caterer_requests", desc: "Prospective caterer applications (pre-approval)",
      color: "border-amber-400",
      columns: [
        { n: "id",                  t: PK },
        { n: "business_name",       t: "VARCHAR" },
        { n: "contact_name",        t: "VARCHAR" },
        { n: "email",               t: "VARCHAR" },
        { n: "phone",               t: "VARCHAR" },
        { n: "address",             t: "VARCHAR" },
        { n: "menu_items",          t: JSON_ARR,   note: "raw parsed from email" },
        { n: "dietary_options",     t: JSON_ARR },
        { n: "delivery_suburbs",    t: JSON_ARR },
        { n: "delivery_days",       t: JSON_ARR },
        { n: "status",              t: "VARCHAR",  note: "pending | approved | rejected | more_info | draft" },
        { n: "outreach_status",     t: "VARCHAR",  note: "not_contacted | contacted | awaiting_response | responded | pending_review" },
        { n: "source",              t: "VARCHAR",  note: "manual | csv | email | ai_parsed" },
        { n: "outreach_attempts",   t: "INTEGER" },
        { n: "email_body",          t: "TEXT" },
        { n: "ai_summary",          t: "TEXT" },
        { n: "parsed_by_ai",        t: "BOOLEAN" },
        { n: "request_date",        t: "TIMESTAMP" },
        { n: "reviewed_at",         t: "TIMESTAMP" },
      ],
    },
    {
      name: "email_templates", desc: "Reusable email templates for caterer comms",
      color: "border-slate-300",
      columns: [
        { n: "id",                  t: PK },
        { n: "name",                t: "VARCHAR" },
        { n: "type",                t: "VARCHAR",  note: "initial_outreach | follow_up | approval | rejection | weekly_order | …" },
        { n: "category",            t: "VARCHAR",  note: "catering | general" },
        { n: "subject",             t: "VARCHAR" },
        { n: "body",                t: "TEXT",     note: "supports {{variable}} substitution" },
        { n: "variables",           t: JSON_ARR,   note: "list of expected variable names" },
        { n: "is_active",           t: "BOOLEAN" },
        { n: "is_default",          t: "BOOLEAN" },
        { n: "created_at",          t: "TIMESTAMP" },
      ],
    },
    {
      name: "caterer_outreach", desc: "Sent outreach emails log",
      color: "border-slate-300",
      columns: [
        { n: "id",                  t: PK },
        { n: "caterer_request_id",  t: FK("caterer_requests") },
        { n: "email_template_id",   t: FK("email_templates") },
        { n: "recipient_email",     t: "VARCHAR" },
        { n: "recipient_name",      t: "VARCHAR" },
        { n: "subject",             t: "VARCHAR" },
        { n: "body",                t: "TEXT" },
        { n: "status",              t: "VARCHAR",  note: "sent | delivered | failed | bounced" },
        { n: "sent_at",             t: "TIMESTAMP" },
        { n: "opened_at",           t: "TIMESTAMP" },
        { n: "responded_at",        t: "TIMESTAMP" },
        { n: "response_detected",   t: "BOOLEAN" },
        { n: "notes",               t: "TEXT" },
      ],
    },
    {
      name: "incoming_emails", desc: "Inbound emails parsed by AI for caterer data",
      color: "border-slate-300",
      columns: [
        { n: "id",                  t: PK },
        { n: "sender_email",        t: "VARCHAR" },
        { n: "sender_name",         t: "VARCHAR" },
        { n: "subject",             t: "VARCHAR" },
        { n: "body",                t: "TEXT" },
        { n: "received_at",         t: "TIMESTAMP" },
        { n: "is_catering_related", t: "BOOLEAN" },
        { n: "is_processed",        t: "BOOLEAN" },
        { n: "caterer_request_id",  t: FK("caterer_requests"), note: "nullable" },
        { n: "parsed_data",         t: "JSON",     note: "extracted menu, contact, etc." },
        { n: "ai_confidence",       t: "FLOAT" },
        { n: "status",              t: "VARCHAR",  note: "unprocessed | processing | processed | failed" },
      ],
    },
  ],

  "Junction Tables": [
    {
      name: "student_session", desc: "Many-to-many: students enrolled in sessions",
      color: "border-slate-200",
      columns: [
        { n: "student_id",          t: FK("students") },
        { n: "session_id",          t: FK("sessions") },
      ],
    },
  ],
};

function TableCard({ table, expanded, onToggle }: { table: TableDef; expanded: boolean; onToggle: () => void }) {
  const borderColor = table.color;
  const headerBg = borderColor.replace("border-", "bg-").replace(/-(300|400)$/, "-50");

  return (
    <div className={`rounded-xl border-2 ${borderColor} overflow-hidden shadow-sm bg-white`}>
      <button
        onClick={onToggle}
        className={`w-full px-4 py-3 ${headerBg} border-b-2 ${borderColor} flex items-center justify-between text-left`}
      >
        <div>
          <p className="font-bold text-sm text-slate-800 font-mono">{table.name}</p>
          <p className="text-xs text-slate-500 mt-0.5">{table.desc}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[10px] text-slate-400 font-medium">{table.columns.length} cols</span>
          <span className="text-slate-400 text-xs">{expanded ? "▲" : "▼"}</span>
        </div>
      </button>
      {expanded && (
        <div className="divide-y divide-slate-100">
          {table.columns.map(col => (
            <div key={col.n} className="px-4 py-2 flex items-center justify-between gap-2 text-xs">
              <span className="font-mono font-semibold text-slate-800 shrink-0">{col.n}</span>
              <div className="text-right">
                <span className="font-mono text-slate-400">{col.t}</span>
                {col.note && <p className="text-[10px] text-slate-300 mt-0.5 italic">{col.note}</p>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DatabaseSchema() {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [groupOpen, setGroupOpen] = useState<Record<string, boolean>>(
    Object.fromEntries(Object.keys(TABLES).map(k => [k, true]))
  );

  function toggle(name: string) {
    setExpanded(prev => ({ ...prev, [name]: !prev[name] }));
  }

  const totalTables = Object.values(TABLES).reduce((s, g) => s + g.length, 0);
  const totalCols = Object.values(TABLES).reduce((s, g) => s + g.reduce((ss, t) => ss + t.columns.length, 0), 0);

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Database Schema</h1>
        <p className="text-slate-500 mt-1 text-sm">{totalTables} tables · {totalCols} columns · SQLite (dev) / PostgreSQL (prod) · 3NF compliant</p>
      </div>

      {/* Normalization strip */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        {[
          { label: "1NF", title: "Atomic values", body: "No comma-separated lists. Dietary tags, preferences, allergens all live in JSON arrays or separate rows." },
          { label: "2NF", title: "No partial deps", body: "All tables use UUID single-column PKs. Every non-key attribute fully depends on the whole PK." },
          { label: "3NF", title: "No transitive deps", body: "Derived fields removed (totalMeals from order_items, menuItemName from menu_items via FK). No calculated storage." },
        ].map(nf => (
          <div key={nf.label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-xs font-black text-brand bg-brand/10 px-2 py-0.5 rounded-full border border-brand/20">{nf.label}</span>
              <span className="text-sm font-bold text-slate-900">{nf.title}</span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">{nf.body}</p>
          </div>
        ))}
      </div>

      {/* Table groups */}
      <div className="space-y-6">
        {Object.entries(TABLES).map(([group, tables]) => (
          <div key={group}>
            <button
              onClick={() => setGroupOpen(prev => ({ ...prev, [group]: !prev[group] }))}
              className="flex items-center gap-2 mb-3 w-full text-left group"
            >
              <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest">{group}</h3>
              <span className="text-[10px] text-slate-300 font-medium">{tables.length} tables</span>
              <div className="flex-1 h-px bg-slate-100 group-hover:bg-slate-200 transition-colors" />
              <span className="text-slate-300 text-xs">{groupOpen[group] ? "▲" : "▼"}</span>
            </button>
            {groupOpen[group] && (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {tables.map(table => (
                  <TableCard
                    key={table.name}
                    table={table}
                    expanded={!!expanded[table.name]}
                    onToggle={() => toggle(table.name)}
                  />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Airtable import order */}
      <div className="mt-6 bg-brand/5 border border-brand/20 rounded-xl p-5">
        <p className="text-sm font-bold text-brand mb-2">Airtable / Import Order</p>
        <p className="text-xs text-slate-600 leading-relaxed">
          <span className="font-mono bg-white border border-slate-200 rounded px-1">schools</span>
          {" → "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">caterers</span>
          {" · "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">email_templates</span>
          {" → "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">students</span>
          {" · "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">onsite_managers</span>
          {" · "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">menu_items</span>
          {" → "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">sessions</span>
          {" → "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">student_session</span>
          {" · "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">weekly_menu_configs</span>
          {" → "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">meal_requests</span>
          {" → "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">orders</span>
          {" → "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">order_items</span>
          {" → "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">meal_ratings</span>
          {" · "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">attendance</span>
          {" · "}
          <span className="font-mono bg-white border border-slate-200 rounded px-1">student_feedback</span>
        </p>
        <p className="text-xs text-slate-400 mt-2">Always import tables with no foreign keys first. Rows referencing a foreign key must come after the referenced table is populated.</p>
      </div>
    </div>
  );
}
