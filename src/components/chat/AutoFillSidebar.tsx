import { useState, useRef, useEffect } from "react";
import { X, Loader, Download, Bot, AlertCircle } from "lucide-react";
import { dataService } from "../../services/dataService";
import { useAI } from "../../hooks/useAI";

const API_BASE = "http://localhost:8001";

interface Message {
  role: "assistant" | "user";
  content: string;
}

const WELCOME: Message = {
  role: "assistant",
  content: "Hi! I'm **Claude**, your AI data entry assistant.\n\nI can help you add schools, students, caterers, and sessions through natural conversation.\n\n**Try saying:**\n• \"Add Park School with Tuesday sessions 3:30–5:30pm\"\n• \"3 students: Sarah Year 10 vegetarian, Tom Year 11, Mia Year 9 halal\"\n• \"Add caterer Sushi Kitchen with Teriyaki Salmon $14, Chicken Katsu $12\"",
};

function md(text: string) {
  return text
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/•/g, "·")
    .replace(/\n/g, "<br/>");
}

export default function AutoFillSidebar() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([WELCOME]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingData, setPendingData] = useState<any>(null);
  const [importing, setImporting] = useState(false);
  const [convId] = useState(() => `conv-${Date.now()}`);
  const bottomRef = useRef<HTMLDivElement>(null);
  const { hasKey } = useAI();

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function send() {
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    setMessages(prev => [...prev, { role: "user", content: text }]);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, source: convId }),
      });
      const data = await res.json();
      setMessages(prev => [...prev, {
        role: "assistant",
        content: data.response || "Got it! What would you like to add next?",
      }]);
      if (data.done && data.data) setPendingData(data.data);
    } catch {
      setMessages(prev => [...prev, {
        role: "assistant",
        content: "Connection error — make sure the backend is running on port 8001.",
      }]);
    } finally {
      setLoading(false);
    }
  }

  async function handleImport() {
    if (!pendingData) return;
    setImporting(true);
    const results = { schools: 0, caterers: 0, sessions: 0, students: 0 };
    try {
      const schoolMap: Record<string, string> = {};
      for (const s of pendingData.schools || []) {
        const school = await dataService.addSchool({ name: s.name, address: s.address || "", suburb: "", campus: "" });
        if ((school as any)?.id) schoolMap[s.name] = (school as any).id;
        results.schools++;
      }
      for (const c of pendingData.caterers || []) {
        await dataService.addCaterer({
          name: c.name, email: c.email || "", phone: c.phone || "",
          contactPerson: c.contact_person || "", qualityRating: 0,
          costPerItem: 0, deliveryCost: 0, minimumOrderQuantity: 0,
          notes: "", address: "",
        } as any);
        results.caterers++;
      }
      for (const s of pendingData.schools || []) {
        const schoolId = schoolMap[s.name];
        if (!schoolId) continue;
        for (const day of (s.session_days || [])) {
          await dataService.addSession({
            school: schoolId, dayOfWeek: day,
            startTime: s.start_time || "15:30", endTime: s.end_time || "17:30",
            dinnerBreakTime: s.dinner_break_time || "16:15",
            building: s.building || "", room: s.room || "",
            catererId: "", onsiteManagerId: "", term: "Term 1",
            weekPattern: "every", status: "active",
          } as any);
          results.sessions++;
        }
      }
      for (const st of pendingData.students || []) {
        const schoolId = Object.entries(schoolMap).find(
          ([name]) => name.toLowerCase() === (st.school || "").toLowerCase()
        )?.[1];
        if (!schoolId) continue;
        await dataService.addStudent({
          name: st.name, school: schoolId,
          yearLevel: st.year_level || 10,
          dietaryRestrictions: st.dietary || [],
          optedOutOfCatering: false,
          tastePreferences: st.taste_preferences || [],
          notes: "", enrolledSessionIds: [],
        });
        results.students++;
      }
      const summary = Object.entries(results)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => `${v} ${k}`)
        .join(", ");
      setMessages(prev => [...prev, {
        role: "assistant",
        content: `✓ Imported ${summary || "nothing"}. Data is now live in the system!`,
      }]);
      setPendingData(null);
    } catch (e: any) {
      setMessages(prev => [...prev, {
        role: "assistant",
        content: `Import failed: ${e.message || "Unknown error"}. Check the console for details.`,
      }]);
    } finally {
      setImporting(false);
    }
  }

  return (
    <>
      {/* Floating trigger */}
      <button
        onClick={() => setOpen(v => !v)}
        className="fixed bottom-5 right-5 z-40 w-12 h-12 bg-brand text-white rounded-full shadow-lg hover:bg-brand/90 transition-all flex items-center justify-center hover:scale-105 active:scale-95"
        title="Claude Assistant"
      >
        <Bot size={20} />
      </button>

      {/* Chat panel */}
      {open && (
        <div className="fixed bottom-20 right-5 z-50 w-[22rem] max-w-[calc(100vw-2rem)] h-[500px] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-scale-in">
          {/* Header */}
          <div className="flex items-center gap-2.5 px-4 py-3.5 bg-brand text-white shrink-0">
            <Bot size={16} />
            <div className="flex-1">
              <p className="text-sm font-bold leading-none">Claude</p>
              <p className="text-[10px] text-white/70 mt-0.5">
                {hasKey ? "AI-powered · Anthropic" : "Add API key in AI Settings"}
              </p>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          {/* No key notice */}
          {!hasKey && (
            <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-100 flex items-start gap-2">
              <AlertCircle size={12} className="text-amber-600 shrink-0 mt-0.5" />
              <p className="text-[11px] text-amber-800">
                Add your Anthropic API key in <strong>AI Settings</strong> (bottom of the sidebar) to enable conversation.
              </p>
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 scroll-smooth">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] px-3 py-2.5 rounded-xl text-xs leading-relaxed ${
                  m.role === "user"
                    ? "bg-brand text-white rounded-br-sm"
                    : "bg-slate-100 text-slate-800 rounded-bl-sm"
                }`}>
                  <span dangerouslySetInnerHTML={{ __html: md(m.content) }} />
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-slate-100 px-3 py-2.5 rounded-xl rounded-bl-sm">
                  <Loader size={12} className="animate-spin text-slate-400" />
                </div>
              </div>
            )}

            {/* Import confirmation */}
            {pendingData && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-2">
                <p className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">Ready to import</p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { k: "schools",  v: pendingData.schools?.length  ?? 0 },
                    { k: "students", v: pendingData.students?.length ?? 0 },
                    { k: "caterers", v: pendingData.caterers?.length ?? 0 },
                    { k: "managers", v: pendingData.managers?.length ?? 0 },
                  ].filter(x => x.v > 0).map(({ k, v }) => (
                    <span key={k} className="text-[11px] font-semibold px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded-full">
                      {v} {k}
                    </span>
                  ))}
                </div>
                <button
                  onClick={handleImport}
                  disabled={importing}
                  className="w-full py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                >
                  {importing ? <Loader size={11} className="animate-spin" /> : <Download size={11} />}
                  {importing ? "Importing…" : "Confirm Import"}
                </button>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div className="px-3 py-3 border-t border-slate-100 shrink-0">
            <div className="flex gap-2">
              <input
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => e.key === "Enter" && !e.shiftKey && send()}
                placeholder={hasKey ? "Add schools, students, caterers…" : "API key required"}
                disabled={loading || !hasKey}
                className="flex-1 px-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand/60 disabled:bg-slate-50 disabled:text-slate-400"
              />
              <button
                onClick={send}
                disabled={loading || !input.trim() || !hasKey}
                className="px-3 py-2 bg-brand text-white rounded-xl text-xs font-semibold hover:bg-brand/90 disabled:opacity-40 transition-colors"
              >
                Send
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
