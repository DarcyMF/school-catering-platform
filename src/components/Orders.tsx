import { useState, useEffect, useMemo } from "react";
import { dataService } from "../services/dataService";
import { useSearch } from "../hooks/useSearch";
import SearchBar from "../components/SearchBar";
import StatusBadge from "../components/ui/StatusBadge";
import type { Order, Session, Caterer, School } from "../types";
import {
  CheckCircle, Clock, Send, Truck, XCircle, Loader, FileText,
  X, Download, ChevronDown, ChevronUp,
  Printer, Mail, ChefHat, MapPin
} from "lucide-react";

// Internal status advancement (operational, not customer-facing)
const STATUS_FLOW: Record<string, { next: string | null; label: string; icon: typeof Clock }> = {
  draft:            { next: "generated",       label: "Generate",       icon: FileText },
  generated:        { next: "sent",            label: "Send",           icon: Send },
  sent:             { next: "preparing",       label: "Mark Preparing", icon: ChefHat },
  confirmed:        { next: "preparing",       label: "Mark Preparing", icon: ChefHat },
  preparing:        { next: "out_for_delivery",label: "Out for Delivery",icon: Truck },
  out_for_delivery: { next: "arrived",         label: "Mark Arrived",   icon: MapPin },
  arrived:          { next: "delivered",       label: "Mark Delivered", icon: CheckCircle },
  delivered:        { next: "completed",       label: "Complete",       icon: CheckCircle },
  completed:        { next: null,              label: "Completed",      icon: CheckCircle },
  cancelled:        { next: null,              label: "Cancelled",      icon: XCircle },
};

// Display groups mapping internal statuses → 4 user-facing steps
const DISPLAY_GROUPS = [
  { key: "ordered",         label: "Ordered",           statuses: ["draft", "generated", "sent", "confirmed"] },
  { key: "delivering_today",label: "Delivering Today",  statuses: ["preparing"] },
  { key: "delivering_soon", label: "Delivering Soon",   statuses: ["out_for_delivery"] },
  { key: "delivered",       label: "Delivered",         statuses: ["arrived", "delivered", "completed"] },
  { key: "cancelled",       label: "Cancelled",         statuses: ["cancelled"] },
];

function etaMinutes(session?: Session): number {
  const time = session?.dinnerBreakTime;
  if (!time) return 30;
  const [h, m] = time.split(":").map(Number);
  if (isNaN(h)) return 30;
  const now = new Date();
  const target = new Date();
  target.setHours(h, m, 0, 0);
  const diff = Math.round((target.getTime() - now.getTime()) / 60000);
  return diff > 0 ? diff : 15;
}

function deliveryLabel(status: string, session?: Session): string {
  if (status === "out_for_delivery") return `Delivering in ${etaMinutes(session)} mins`;
  if (status === "preparing") return "Delivering Today";
  if (["arrived", "delivered", "completed"].includes(status)) return "Delivered";
  return "Ordered";
}

export default function Orders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [caterers, setCaterers] = useState<Caterer[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [groupFilter, setGroupFilter] = useState<string>(() => localStorage.getItem("catering_filter_orders_group") ?? "all");
  const [weekFilter, setWeekFilter] = useState<string>(() => localStorage.getItem("catering_filter_orders_week") ?? "all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => { localStorage.setItem("catering_filter_orders_group", groupFilter); }, [groupFilter]);
  useEffect(() => { localStorage.setItem("catering_filter_orders_week", weekFilter); }, [weekFilter]);

  useEffect(() => {
    Promise.all([
      dataService.getOrders(),
      dataService.getSessions(),
      dataService.getCaterers(),
      dataService.getSchools(),
    ]).then(([o, s, c, sc]) => {
      setOrders(o);
      setSessions(s);
      setCaterers(c);
      setSchools(sc);
    }).finally(() => setLoading(false));
  }, []);

  const weekOptions = useMemo(() => {
    const weeks = [...new Set(orders.map(o => o.weekStartDate))].sort().reverse();
    return weeks.map(w => {
      const d = new Date(w);
      return { value: w, label: isNaN(d.getTime()) ? w : `Week of ${d.toLocaleDateString("en-AU", { day: "numeric", month: "short" })}` };
    });
  }, [orders]);

  const { query, setQuery, filtered, totalCount, resultCount } = useSearch(orders, ["status", "weekStartDate", "deliveryNotes"], "catering_filter_orders_query");

  const displayOrders = useMemo(() => {
    let result = filtered;
    if (groupFilter !== "all") {
      const group = DISPLAY_GROUPS.find(g => g.key === groupFilter);
      if (group) result = result.filter(o => group.statuses.includes(o.status));
    }
    if (weekFilter !== "all") result = result.filter(o => o.weekStartDate === weekFilter);
    return result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [filtered, groupFilter, weekFilter]);

  const schoolName = (id: string) => schools.find(s => s.id === id)?.name ?? id;
  const sessionFor = (order: Order) => sessions.find(s => s.id === order.sessionId);
  const catererFor = (order: Order) => caterers.find(c => c.id === order.catererId);

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = { all: orders.length };
    DISPLAY_GROUPS.forEach(g => {
      counts[g.key] = orders.filter(o => g.statuses.includes(o.status)).length;
    });
    return counts;
  }, [orders]);

  const advanceStatus = async (order: Order) => {
    const flow = STATUS_FLOW[order.status];
    if (!flow?.next) return;
    try {
      await dataService.updateOrderStatus?.(order.id, flow.next as Order["status"]);
      const refreshed = await dataService.getOrders();
      setOrders(refreshed);
    } catch {
      alert("Failed to update order status. Please try again.");
    }
  };

  const handleExportCSV = () => {
    const csvData = displayOrders.map(order => {
      const session = sessionFor(order);
      const caterer = catererFor(order);
      return {
        "Order ID": order.id,
        "School": schoolName(session?.school || ""),
        "Day": session?.dayOfWeek || "",
        "Caterer": caterer?.name || "",
        "Week": order.weekStartDate,
        "Status": order.status,
        "Total Meals": order.totalMeals,
        "Created": new Date(order.createdAt).toLocaleDateString("en-AU"),
      };
    });
    if (csvData.length === 0) return;
    const headers = Object.keys(csvData[0]);
    const csvContent = [headers.join(","), ...csvData.map(row => headers.map(h => `"${(row as any)[h]}"`).join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `orders_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintOrder = (order: Order) => {
    const session = sessionFor(order);
    const caterer = catererFor(order);
    const printContent = `
      <html><head><title>Order ${order.id.slice(0, 8)}</title></head>
      <body style="font-family: Arial, sans-serif; padding: 40px;">
        <h1>Catering Order - ${schoolName(session?.school || "")}</h1>
        <p><strong>Week:</strong> ${order.weekStartDate}</p>
        <p><strong>Day:</strong> ${session?.dayOfWeek || "N/A"}</p>
        <p><strong>Caterer:</strong> ${caterer?.name || "N/A"}</p>
        <p><strong>Status:</strong> ${order.status.toUpperCase()}</p>
        <hr style="margin: 20px 0;" />
        <h2>Items</h2>
        <table style="width: 100%; border-collapse: collapse;">
          <tr style="background: #f3f4f6;">
            <th style="padding: 10px; text-align: left; border: 1px solid #ddd;">Item</th>
            <th style="padding: 10px; text-align: center; border: 1px solid #ddd;">Qty</th>
          </tr>
          ${order.items.map(item => `
            <tr>
              <td style="padding: 10px; border: 1px solid #ddd;">${item.menuItemName}</td>
              <td style="padding: 10px; text-align: center; border: 1px solid #ddd;">${item.quantity}</td>
            </tr>
          `).join("")}
        </table>
        <p style="text-align: right; font-size: 18px; margin-top: 20px;">
          <strong>Total Meals: ${order.totalMeals}</strong>
        </p>
      </body>
      </html>
    `;
    const w = window.open("", "_blank");
    if (w) { w.document.write(printContent); w.document.close(); w.print(); }
  };

  const formatTime = (t: string) => {
    if (!t) return "—";
    const [h, m] = t.split(":").map(Number);
    if (isNaN(h)) return t;
    return `${h % 12 || 12}:${m.toString().padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
  };

  if (loading) return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <Loader className="animate-spin text-brand" size={32} />
    </div>
  );

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-5">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Truck className="text-slate-400" size={20} />
              Deliveries
            </h1>
            <p className="text-sm text-slate-400 mt-0.5">{orders.length} orders</p>
          </div>
          <button onClick={handleExportCSV}
            className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 text-slate-600 rounded-lg text-sm font-medium hover:bg-slate-50 transition-all">
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      {/* 4-step status filter */}
      <div className="flex flex-wrap gap-2 mb-5">
        <button
          onClick={() => setGroupFilter("all")}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
            groupFilter === "all" ? "bg-slate-800 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          All <span className="opacity-60 ml-1">{groupCounts.all}</span>
        </button>
        {DISPLAY_GROUPS.map(g => (
          <button key={g.key} onClick={() => setGroupFilter(groupFilter === g.key ? "all" : g.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              groupFilter === g.key ? "bg-slate-800 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}>
            {g.label} <span className="opacity-60 ml-1">{groupCounts[g.key] ?? 0}</span>
          </button>
        ))}
      </div>

      {/* Search + Week filter */}
      <div className="flex flex-col lg:flex-row gap-3 mb-5">
        <div className="flex-1">
          <SearchBar query={query} onQueryChange={setQuery} placeholder="Search orders..." resultCount={resultCount} totalCount={totalCount} />
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <select value={weekFilter} onChange={(e) => setWeekFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-600 focus:ring-2 focus:ring-brand/30">
            <option value="all">All Weeks</option>
            {weekOptions.map(w => <option key={w.value} value={w.value}>{w.label}</option>)}
          </select>
          {(groupFilter !== "all" || weekFilter !== "all") && (
            <button onClick={() => { setGroupFilter("all"); setWeekFilter("all"); }}
              className="px-2 py-1.5 text-xs text-slate-400 hover:text-red-500">
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Orders list */}
      {displayOrders.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-12 text-center text-slate-400">
          <Truck size={32} className="mx-auto mb-3 text-slate-200" />
          <p className="font-medium text-slate-500">No orders found</p>
          <p className="text-sm mt-1 text-slate-400">Orders appear here after catering emails are sent</p>
        </div>
      ) : (
        <div className="space-y-2">
          {displayOrders.map(order => {
            const session = sessionFor(order);
            const caterer = catererFor(order);
            const isExpanded = expandedId === order.id;
            const flow = STATUS_FLOW[order.status];
            const label = deliveryLabel(order.status, session);
            return (
              <div key={order.id} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-4 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center font-bold text-xs text-slate-500 shrink-0">
                      {session?.dayOfWeek?.slice(0, 2) || "—"}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{schoolName(session?.school || "")}</p>
                      <p className="text-xs text-slate-400">{session?.dayOfWeek} · {caterer?.name} · {order.totalMeals} meals</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={order.status} size="sm" label={label} />
                    {flow?.next && (
                      <button onClick={() => advanceStatus(order)}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 text-slate-600 rounded-lg text-xs font-medium hover:bg-slate-200 transition-all">
                        <flow.icon size={12} /> {flow.label}
                      </button>
                    )}
                    <button onClick={() => setExpandedId(isExpanded ? null : order.id)}
                      className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100">
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>
                  </div>
                </div>
                {isExpanded && (
                  <div className="px-4 pb-4 border-t border-slate-100 pt-3 space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div><span className="text-slate-400">Week</span><p className="font-medium mt-0.5">{order.weekStartDate}</p></div>
                      <div><span className="text-slate-400">Delivery</span><p className="font-medium mt-0.5">{formatTime(session?.dinnerBreakTime || "")}</p></div>
                      <div><span className="text-slate-400">Created</span><p className="font-medium mt-0.5">{new Date(order.createdAt).toLocaleDateString("en-AU")}</p></div>
                      <div><span className="text-slate-400">Total Meals</span><p className="font-medium mt-0.5 text-brand">{order.totalMeals}</p></div>
                    </div>
                    {order.items.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-slate-400 uppercase mb-2">Items</p>
                        <div className="space-y-1">
                          {order.items.map((item, i) => (
                            <div key={i} className="flex justify-between text-sm py-1.5 px-3 bg-slate-50 rounded">
                              <span>{item.menuItemName}</span>
                              <span className="font-medium text-slate-500">×{item.quantity}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {order.deliveryNotes && (
                      <p className="text-xs text-slate-500 bg-slate-50 rounded p-2">{order.deliveryNotes}</p>
                    )}
                    <div className="flex items-center gap-2 pt-1">
                      <button onClick={() => handlePrintOrder(order)}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-all">
                        <Printer size={12} /> Print
                      </button>
                      <button className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-all">
                        <Mail size={12} /> Email
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
