import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { dataService } from "../services/dataService";
import { useToast } from "../components/ui/Toast";
import StatusBadge from "../components/ui/StatusBadge";
import {
  ArrowLeft,
  Mail,
  Phone,
  MapPin,
  Building,
  Users,
  DollarSign,
  Package,
  Archive,
  Pencil,
  Plus,
  CheckCircle,
  XCircle,
  TrendingUp,
  Loader,
  Search
} from "lucide-react";
import type { Caterer, School, Session, Order, MenuItem, DietaryRestriction } from "../types";

const formatMoney = (value: number) =>
  value.toLocaleString("en-AU", { style: "currency", currency: "AUD", minimumFractionDigits: value % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });

const TAG_STYLES: Record<string, string> = {
  "gluten-free": "bg-amber-50 text-amber-700 border-amber-200",
  "dairy-free":  "bg-sky-50 text-sky-700 border-sky-200",
  "nut-free":    "bg-emerald-50 text-emerald-700 border-emerald-200",
  "halal":       "bg-teal-50 text-teal-700 border-teal-200",
  "VO":          "bg-violet-50 text-violet-700 border-violet-200",
  "vegetarian":  "bg-green-50 text-green-700 border-green-200",
  "vegan":       "bg-green-50 text-green-700 border-green-200",
};
const TAG_LABELS: Record<string, string> = {
  "gluten-free": "GF",
  "dairy-free":  "DF",
  "nut-free":    "NF",
  "halal":       "Halal",
  "VO":          "VO",
  "vegetarian":  "Veg",
  "vegan":       "Vegan",
};
function DietaryTag({ tag }: { tag: string }) {
  const style = TAG_STYLES[tag] ?? "bg-slate-50 text-slate-600 border-slate-200";
  const label = TAG_LABELS[tag] ?? tag;
  return (
    <span className={`text-xs px-1.5 py-0.5 rounded font-bold border ${style}`}>{label}</span>
  );
}

const dateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getThisWeekStart = (date = new Date()) => {
  const start = new Date(date);
  const day = start.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diff);
  return dateKey(start);
};

const getNextWeekStart = (date = new Date()) => {
  const start = new Date(date);
  const daysUntilNextMonday = ((8 - start.getDay()) % 7) || 7;
  start.setDate(start.getDate() + daysUntilNextMonday);
  return dateKey(start);
};

const getCurrentDeliveryWeekStart = () => {
  const day = new Date().getDay();
  return day === 0 || day >= 5 ? getNextWeekStart() : getThisWeekStart();
};

export default function CatererDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [searchParams, setSearchParams] = useSearchParams();
  const [caterer, setCaterer] = useState<Caterer | null>(null);
  const [loading, setLoading] = useState(true);
  const [schools, setSchools] = useState<School[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [activeTab, setActiveTab] = useState<"overview" | "orders" | "menu">(() => {
    const tabParam = searchParams.get("tab");
    return tabParam === "menu" || tabParam === "orders" ? tabParam : "overview";
  });

  const [menuSearchQuery, setMenuSearchQuery] = useState("");
  const [selectedDietaryFilter, setSelectedDietaryFilter] = useState<string | null>(null);
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [editMenuItem, setEditMenuItem] = useState<MenuItem | null>(null);
  const [saving, setSaving] = useState(false);

  const ALL_RESTRICTIONS: DietaryRestriction[] = ["vegetarian", "vegan", "gluten-free", "dairy-free", "nut-free", "halal", "kosher", "low-fodmap", "pescatarian", "no-pork"];
  const ALL_INGREDIENTS = ["gluten", "dairy", "eggs", "peanuts", "soy", "fish", "shellfish", "sesame", "sulphites", "lupin"];

  const [menuForm, setMenuForm] = useState({
    name: "",
    description: "",
    estimatedCost: "10",
    available: true,
    dietaryTags: [] as DietaryRestriction[],
    contains: [] as string[]
  });

  useEffect(() => {
    loadData();
  }, [id]);

  async function loadData() {
    if (!id) return;
    setLoading(true);
    try {
      const [caterersData, schoolsData, sessionsData, ordersData] = await Promise.all([
        dataService.getCaterers(),
        dataService.getSchools(),
        dataService.getSessions(),
        dataService.getOrders()
      ]);

      const found = caterersData.find(c => c.id === id);
      if (!found) {
        toast("error", "Caterer not found");
        navigate("/caterers");
        return;
      }

      setCaterer(found);
      setSchools(schoolsData);
      setSessions(sessionsData.filter(s => s.catererId === id));
      setOrders(ordersData.filter(o => o.catererId === id).sort((a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ));
    } catch (error) {
      toast("error", "Failed to load caterer data");
    } finally {
      setLoading(false);
    }
  }

  const assignedSchools = useMemo(() => {
    const schoolIds = new Set(sessions.map(s => s.school));
    return schools.filter(s => schoolIds.has(s.id));
  }, [sessions, schools]);

  const stats = useMemo(() => {
    if (!orders.length) return { totalOrders: 0, totalMeals: 0, totalRevenue: 0, avgOrderSize: 0 };

    const totalMeals = orders.reduce((sum, o) => sum + o.totalMeals, 0);
    const totalRevenue = totalMeals * (caterer?.costPerItem || 0);

    return {
      totalOrders: orders.length,
      totalMeals,
      totalRevenue,
      avgOrderSize: Math.round(totalMeals / orders.length)
    };
  }, [orders, caterer]);

  const weeklyCost = useMemo(() => {
    if (!caterer) return { meals: 0, deliveryCount: 0, itemCost: 0, deliveryCost: 0, total: 0 };
    const currentWeekStart = getCurrentDeliveryWeekStart();
    const weekOrders = orders.filter(o => o.weekStartDate === currentWeekStart && o.status !== "cancelled");
    const meals = weekOrders.reduce((sum, order) => sum + order.totalMeals, 0);
    const schoolIds = new Set(weekOrders.map(order => sessions.find(s => s.id === order.sessionId)?.school).filter(Boolean));
    const deliveryCount = schoolIds.size || weekOrders.length;
    const itemCost = meals * caterer.costPerItem;
    const deliveryCost = deliveryCount * caterer.deliveryCost;
    return { meals, deliveryCount, itemCost, deliveryCost, total: itemCost + deliveryCost };
  }, [orders, sessions, caterer]);

  const recentOrders = useMemo(() => orders.slice(0, 10), [orders]);

  const filteredMenuItems = useMemo(() => {
    if (!caterer) return [];
    let items = caterer.menuItems;

    if (menuSearchQuery.trim()) {
      const query = menuSearchQuery.toLowerCase();
      items = items.filter(item =>
        item.name.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query)
      );
    }

    if (selectedDietaryFilter) {
      items = items.filter(item =>
        item.dietaryTags.includes(selectedDietaryFilter as DietaryRestriction)
      );
    }

    return items;
  }, [caterer, menuSearchQuery, selectedDietaryFilter]);

  const handleTabChange = (tab: typeof activeTab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const openAddMenuItem = () => {
    setEditMenuItem(null);
    setMenuForm({ name: "", description: "", estimatedCost: "10", available: true, dietaryTags: [], contains: [] });
    setMenuModalOpen(true);
  };

  const openEditMenuItem = (item: MenuItem) => {
    setEditMenuItem(item);
    setMenuForm({
      name: item.name,
      description: item.description,
      estimatedCost: String(item.estimatedCost),
      available: item.available,
      dietaryTags: [...item.dietaryTags],
      contains: [...item.contains]
    });
    setMenuModalOpen(true);
  };

  const toggleTag = (tag: DietaryRestriction) => {
    setMenuForm(f => ({
      ...f,
      dietaryTags: f.dietaryTags.includes(tag)
        ? f.dietaryTags.filter(t => t !== tag)
        : [...f.dietaryTags, tag]
    }));
  };

  const toggleIngredient = (ing: string) => {
    setMenuForm(f => ({
      ...f,
      contains: f.contains.includes(ing)
        ? f.contains.filter(i => i !== ing)
        : [...f.contains, ing]
    }));
  };

  const handleSaveMenuItem = async () => {
    if (!menuForm.name.trim() || !caterer) {
      toast("error", "Name required");
      return;
    }
    setSaving(true);
    try {
      const data = {
        catererId: caterer.id,
        name: menuForm.name,
        description: menuForm.description,
        estimatedCost: parseFloat(menuForm.estimatedCost) || 10,
        available: menuForm.available,
        dietaryTags: menuForm.dietaryTags,
        contains: menuForm.contains
      };
      if (editMenuItem) {
        await dataService.updateMenuItem(editMenuItem.id, data);
        toast("success", "Menu item updated");
      } else {
        await dataService.addMenuItem(data as any);
        toast("success", "Menu item added");
      }
      setMenuModalOpen(false);
      loadData();
    } catch {
      toast("error", "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleMenuItemAvailability = async (item: MenuItem) => {
    try {
      await dataService.updateMenuItem(item.id, { available: !item.available });
      toast("success", `${item.name} ${item.available ? "marked unavailable" : "marked available"}`);
      loadData();
    } catch {
      toast("error", "Failed to update");
    }
  };

  const handleArchive = async () => {
    if (!caterer) return;
    if (!confirm(`Are you sure you want to archive ${caterer.name}?`)) return;

    try {
      await dataService.archiveCaterer(caterer.id);
      toast("success", "Caterer archived");
      navigate("/caterers");
    } catch {
      toast("error", "Failed to archive caterer");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader className="animate-spin text-brand" size={32} />
      </div>
    );
  }

  if (!caterer) return null;

  const contactSubtitle = [caterer.email, caterer.phone, caterer.address].filter(Boolean).join(" · ");

  return (
    <div className="px-5 py-5 space-y-5 max-w-5xl mx-auto">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-1 h-8 rounded-full bg-brand" />
          <div>
            <div className="text-base font-bold text-slate-900">{caterer.name}</div>
            {contactSubtitle && (
              <div className="text-xs text-slate-400 mt-0.5">{contactSubtitle}</div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleArchive}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors flex items-center gap-1.5"
          >
            <Archive size={13} /> Archive
          </button>
          <button
            onClick={() => navigate("/caterers")}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors flex items-center gap-1.5"
          >
            <ArrowLeft size={13} /> Back
          </button>
        </div>
      </div>

      {/* Contact Info Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <a href={`mailto:${caterer.email}`} className="flex items-center gap-3 p-3 bg-white rounded-2xl border border-slate-200 shadow-sm hover:border-brand transition-colors">
          <div className="w-9 h-9 rounded-xl bg-brand/10 flex items-center justify-center shrink-0">
            <Mail size={16} className="text-brand" />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-medium">Email</p>
            <p className="text-sm font-semibold text-slate-900">{caterer.email || "—"}</p>
          </div>
        </a>
        <a href={`tel:${caterer.phone}`} className="flex items-center gap-3 p-3 bg-white rounded-2xl border border-slate-200 shadow-sm hover:border-brand transition-colors">
          <div className="w-9 h-9 rounded-xl bg-brand/10 flex items-center justify-center shrink-0">
            <Phone size={16} className="text-brand" />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-medium">Phone</p>
            <p className="text-sm font-semibold text-slate-900">{caterer.phone || "—"}</p>
          </div>
        </a>
        <div className="flex items-center gap-3 p-3 bg-white rounded-2xl border border-slate-200 shadow-sm">
          <div className="w-9 h-9 rounded-xl bg-brand/10 flex items-center justify-center shrink-0">
            <MapPin size={16} className="text-brand" />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-medium">Address</p>
            <p className="text-sm font-semibold text-slate-900">{caterer.address || "—"}</p>
          </div>
        </div>
      </div>

      {/* Pricing + Weekly Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Cost / Item</p>
          <p className="text-xl font-black text-slate-900 leading-none mt-1">{formatMoney(caterer.costPerItem)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Delivery / School</p>
          <p className="text-xl font-black text-slate-900 leading-none mt-1">{formatMoney(caterer.deliveryCost)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Min Order</p>
          <p className="text-xl font-black text-slate-900 leading-none mt-1">{caterer.minimumOrderQuantity || "None"}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">This Week Meals</p>
          <p className="text-xl font-black text-slate-900 leading-none mt-1">{weeklyCost.meals}</p>
        </div>
        <div className="bg-brand/5 rounded-2xl border border-brand/10 shadow-sm p-4">
          <p className="text-xs font-bold text-brand uppercase tracking-widest">This Week Cost</p>
          <p className="text-xl font-black text-brand leading-none mt-1">{formatMoney(weeklyCost.total)}</p>
          <p className="text-xs text-slate-400 mt-1 font-medium">{weeklyCost.deliveryCount} deliveries</p>
        </div>
      </div>

      {/* Aggregate Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { icon: Package, color: "bg-slate-100 text-slate-600", value: stats.totalOrders, label: "Total Orders" },
          { icon: Users, color: "bg-emerald-50 text-emerald-700", value: stats.totalMeals, label: "Meals Served" },
          { icon: DollarSign, color: "bg-amber-50 text-amber-700", value: formatMoney(stats.totalRevenue), label: "Est. Item Cost" },
          { icon: TrendingUp, color: "bg-brand/10 text-brand", value: stats.avgOrderSize, label: "Avg Order Size" },
        ].map(({ icon: Icon, color, value, label }) => (
          <div key={label} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${color}`}>
              <Icon size={16} />
            </div>
            <div>
              <p className="text-xl font-black text-slate-900 leading-none">{value}</p>
              <p className="text-xs text-slate-400 mt-1 font-medium">{label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Pill Tabs */}
      <div className="flex gap-2">
        {[
          { key: "overview" as const, label: "Overview", icon: Building },
          { key: "orders" as const, label: "Orders", icon: Package },
          { key: "menu" as const, label: "Menu", icon: CheckCircle },
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => handleTabChange(tab.key)}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
              activeTab === tab.key
                ? "bg-brand text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <tab.icon size={13} /> {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === "overview" && (
        <div className="space-y-5">
          {/* Assigned Schools */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
            <div className="p-5 border-b border-slate-100 flex items-center gap-2">
              <Building size={15} className="text-brand" />
              <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Assigned Schools</span>
              <span className="ml-auto text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">{assignedSchools.length}</span>
            </div>
            {assignedSchools.length === 0 ? (
              <p className="text-slate-400 text-center py-10 text-sm">No schools assigned yet</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {assignedSchools.map(school => {
                  const schoolSessions = sessions.filter(s => s.school === school.id);
                  return (
                    <div key={school.id} className="p-5 flex items-center gap-4">
                      <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                        <Building size={15} className="text-slate-500" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-slate-900">{school.name}</p>
                        <p className="text-xs text-slate-400 mt-0.5">{school.address}</p>
                        <div className="flex gap-1.5 mt-2 flex-wrap">
                          {schoolSessions.map(s => (
                            <span key={s.id} className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                              {s.dayOfWeek}
                            </span>
                          ))}
                        </div>
                      </div>
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                        {schoolSessions.length} sessions
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Orders */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
            <div className="p-5 border-b border-slate-100 flex items-center gap-2">
              <Package size={15} className="text-brand" />
              <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Recent Orders</span>
              <button
                onClick={() => handleTabChange("orders")}
                className="ml-auto text-xs text-brand font-semibold hover:underline"
              >
                View All
              </button>
            </div>
            {recentOrders.length === 0 ? (
              <p className="text-slate-400 text-center py-10 text-sm">No orders yet</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentOrders.slice(0, 5).map(order => (
                  <div key={order.id} className="p-5 flex items-center gap-4">
                    <StatusBadge status={order.status} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {new Date(order.weekStartDate).toLocaleDateString("en-AU", {
                          day: "numeric",
                          month: "short",
                          year: "numeric"
                        })}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">{order.totalMeals} meals</p>
                    </div>
                    <p className="text-xs text-slate-400">{new Date(order.createdAt).toLocaleDateString("en-AU")}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "orders" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
          <div className="p-5 border-b border-slate-100">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">All Orders</span>
          </div>
          {orders.length === 0 ? (
            <p className="text-slate-400 text-center py-12 text-sm">No orders yet</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {orders.map(order => (
                <div key={order.id} className="p-5 flex items-center gap-4">
                  <StatusBadge status={order.status} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Week of {new Date(order.weekStartDate).toLocaleDateString("en-AU", {
                        day: "numeric",
                        month: "long",
                        year: "numeric"
                      })}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {schools.find(sc => sc.id === sessions.find(s => s.id === order.sessionId)?.school)?.name ?? "Unknown school"} · {order.totalMeals} meals
                    </p>
                  </div>
                  <p className="text-xs text-slate-400 shrink-0">
                    {new Date(order.createdAt).toLocaleDateString("en-AU")}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "menu" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Menu Items</span>
              <p className="text-xs text-slate-400 mt-0.5">{caterer.menuItems.length} items · {caterer.menuItems.filter(i => i.available).length} available</p>
            </div>
            <button
              onClick={openAddMenuItem}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand/90 transition-colors flex items-center gap-1.5"
            >
              <Plus size={13} /> Add Item
            </button>
          </div>

          <div className="p-5 space-y-4">
            {/* Search + Filter */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={menuSearchQuery}
                  onChange={(e) => setMenuSearchQuery(e.target.value)}
                  placeholder="Search menu items..."
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none pl-9"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 flex-wrap">
                <button
                  onClick={() => setSelectedDietaryFilter(null)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                    selectedDietaryFilter === null
                      ? "bg-brand text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  All
                </button>
                {ALL_RESTRICTIONS.map(tag => (
                  <button
                    key={tag}
                    onClick={() => setSelectedDietaryFilter(selectedDietaryFilter === tag ? null : tag)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors capitalize ${
                      selectedDietaryFilter === tag
                        ? "bg-brand text-white"
                        : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            {/* Mini stats */}
            <div className="grid grid-cols-5 gap-2">
              {[
                { value: caterer.menuItems.length, label: "Total", color: "bg-slate-50 text-slate-700" },
                { value: caterer.menuItems.filter(i => i.available).length, label: "Available", color: "bg-brand/5 text-brand" },
                { value: caterer.menuItems.filter(i => i.dietaryTags.some(t => t === "VO" || t === "vegetarian")).length, label: "VO / Veg", color: "bg-violet-50 text-violet-700" },
                { value: caterer.menuItems.filter(i => i.dietaryTags.includes("nut-free")).length, label: "Nut Free", color: "bg-emerald-50 text-emerald-700" },
                { value: caterer.menuItems.filter(i => i.dietaryTags.includes("gluten-free")).length, label: "GF", color: "bg-amber-50 text-amber-700" },
              ].map(({ value, label, color }) => (
                <div key={label} className={`rounded-xl p-3 text-center ${color}`}>
                  <p className="text-xl font-black leading-none">{value}</p>
                  <p className="text-xs font-medium mt-1">{label}</p>
                </div>
              ))}
            </div>

            {/* Menu Grid */}
            {filteredMenuItems.length === 0 ? (
              <div className="text-center py-12 text-slate-400">
                <Search size={32} className="mx-auto mb-3 opacity-40" />
                <p className="text-sm">No menu items match your search</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredMenuItems.map(item => (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-4 transition-all ${
                      item.available
                        ? "border-slate-200 bg-white hover:border-brand/40"
                        : "border-red-200 bg-red-50/60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{item.name}</p>
                        <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">{item.description}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleToggleMenuItemAvailability(item)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 transition-all"
                          title={item.available ? "Mark unavailable" : "Mark available"}
                        >
                          {item.available ? <XCircle size={15} /> : <CheckCircle size={15} className="text-brand" />}
                        </button>
                        <button
                          onClick={() => openEditMenuItem(item)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 transition-all"
                        >
                          <Pencil size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap mt-3">
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-brand/5 text-brand border border-brand/10">
                        {formatMoney(item.estimatedCost)}
                      </span>
                      {!item.available && (
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200">
                          Unavailable
                        </span>
                      )}
                    </div>

                    {item.dietaryTags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {item.dietaryTags.map(t => <DietaryTag key={t} tag={t} />)}
                      </div>
                    )}

                    {item.contains.length > 0 && (
                      <p className="text-xs text-red-500 mt-2 font-medium">
                        Contains: {item.contains.join(", ")}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {caterer.notes && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Notes</p>
          <p className="text-sm text-slate-700">{caterer.notes}</p>
        </div>
      )}

      {/* Inline Menu Item Modal */}
      {menuModalOpen && (
        <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">
                {editMenuItem ? "Edit Menu Item" : "Add Menu Item"}
              </h2>
              <button
                onClick={() => setMenuModalOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-100 text-slate-400 transition-colors"
              >
                <XCircle size={16} />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto max-h-[70vh]">
              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest block mb-1.5">Item Name</label>
                <input
                  value={menuForm.name}
                  onChange={e => setMenuForm(f => ({ ...f, name: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none"
                  placeholder="e.g. Grilled Chicken Wrap"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest block mb-1.5">Description</label>
                <input
                  value={menuForm.description}
                  onChange={e => setMenuForm(f => ({ ...f, description: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none"
                  placeholder="Brief description"
                />
              </div>
              <div className="flex items-center gap-4">
                <div className="w-36">
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-widest block mb-1.5">Est. Cost ($)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={menuForm.estimatedCost}
                    onChange={e => setMenuForm(f => ({ ...f, estimatedCost: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-brand/30 focus:border-brand/60 focus:outline-none"
                  />
                </div>
                <label className="flex items-center gap-2 mt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={menuForm.available}
                    onChange={e => setMenuForm(f => ({ ...f, available: e.target.checked }))}
                    className="rounded border-slate-300 text-brand focus:ring-brand"
                  />
                  <span className="text-sm text-slate-700 font-medium">Available</span>
                </label>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest block mb-1.5">Dietary Tags</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_RESTRICTIONS.map(r => (
                    <button
                      key={r}
                      onClick={() => toggleTag(r)}
                      className={`text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors capitalize ${
                        menuForm.dietaryTags.includes(r)
                          ? "bg-brand text-white border-brand"
                          : "bg-white border-slate-200 text-slate-500 hover:border-slate-300"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest block mb-1.5">Contains (Allergens)</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_INGREDIENTS.map(i => (
                    <button
                      key={i}
                      onClick={() => toggleIngredient(i)}
                      className={`text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors ${
                        menuForm.contains.includes(i)
                          ? "bg-red-50 border-red-200 text-red-700"
                          : "bg-white border-slate-200 text-slate-500 hover:border-red-200"
                      }`}
                    >
                      {i}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex gap-2">
              <button
                onClick={() => setMenuModalOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveMenuItem}
                disabled={saving}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand/90 transition-colors disabled:opacity-50 flex items-center gap-1.5"
              >
                {saving && <Loader size={12} className="animate-spin" />}
                {editMenuItem ? "Save Changes" : "Add Item"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
