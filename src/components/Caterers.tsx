import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { dataService } from "../services/dataService";
import { useSearch } from "../hooks/useSearch";
import SearchBar from "../components/SearchBar";
import Modal from "../components/ui/Modal";
import Badge from "../components/ui/Badge";
import { useToast } from "../components/ui/Toast";
import type { Caterer, MenuItem, DietaryRestriction, Order, Session } from "../types";
import { Phone, Mail, MapPin, CheckCircle, XCircle, Loader, Plus, Pencil, Archive, ExternalLink, ChevronRight } from "lucide-react";

const ALL_RESTRICTIONS: DietaryRestriction[] = ["vegetarian", "vegan", "gluten-free", "dairy-free", "nut-free", "halal", "kosher", "low-fodmap", "pescatarian", "no-pork"];
const ALL_INGREDIENTS = ["gluten", "dairy", "eggs", "peanuts", "soy", "fish", "shellfish", "sesame", "sulphites", "lupin"];

const formatMoney = (value: number) =>
  value.toLocaleString("en-AU", { style: "currency", currency: "AUD", minimumFractionDigits: value % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });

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

export default function Caterers() {
  const navigate = useNavigate();
  const [caterers, setCaterers] = useState<Caterer[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [catererModalOpen, setCatererModalOpen] = useState(false);
  const [editMenuItem, setEditMenuItem] = useState<MenuItem | null>(null);
  const [menuForm, setMenuForm] = useState({ name: "", description: "", estimatedCost: "10", available: true, dietaryTags: [] as DietaryRestriction[], contains: [] as string[] });
  const [catererForm, setCatererForm] = useState({ name: "", email: "", phone: "", contactPerson: "", address: "", notes: "", qualityRating: "0", costPerItem: "0", deliveryCost: "0", minimumOrderQuantity: "0" });
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const load = useCallback(async () => {
    try {
      const [all, allSessions, allOrders] = await Promise.all([
        dataService.getCaterers(),
        dataService.getSessions(),
        dataService.getOrders()
      ]);
      // Deduplicate by name — keep the entry with the most menu items
      const seen = new Map<string, Caterer>();
      for (const c of all) {
        const key = c.name.trim().toLowerCase();
        const existing = seen.get(key);
        if (!existing || c.menuItems.length > existing.menuItems.length) seen.set(key, c);
      }
      const deduped = Array.from(seen.values());
      setCaterers(deduped);
      setSessions(allSessions);
      setOrders(allOrders);
      if (deduped.length > 0) setSelected(deduped[0].id);
    } catch { toast("error", "Failed to load caterers"); }
    finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const { query, setQuery, filtered, totalCount, resultCount } = useSearch(caterers, ["name", "contactPerson", "notes"], "catering_filter_caterers");
  const current = filtered.find(c => c.id === selected) ?? filtered[0];
  const currentWeekStart = getCurrentDeliveryWeekStart();

  const weeklyCostFor = (caterer: Caterer) => {
    const weekOrders = orders.filter(o => o.catererId === caterer.id && o.weekStartDate === currentWeekStart && o.status !== "cancelled");
    const meals = weekOrders.reduce((sum, order) => sum + order.totalMeals, 0);
    const schoolIds = new Set(weekOrders.map(order => sessions.find(s => s.id === order.sessionId)?.school).filter(Boolean));
    const deliveryCount = schoolIds.size || weekOrders.length;
    const itemCost = meals * caterer.costPerItem;
    const deliveryCost = deliveryCount * caterer.deliveryCost;
    return { meals, deliveryCount, itemCost, deliveryCost, total: itemCost + deliveryCost };
  };
  const currentWeekly = current ? weeklyCostFor(current) : null;

  useEffect(() => { if (filtered.length > 0 && !filtered.find(c => c.id === selected)) setSelected(filtered[0]?.id); }, [filtered, selected]);

  const openAddItem = () => { setEditMenuItem(null); setMenuForm({ name: "", description: "", estimatedCost: "10", available: true, dietaryTags: [], contains: [] }); setMenuModalOpen(true); };
  const openEditItem = (item: MenuItem) => { setEditMenuItem(item); setMenuForm({ name: item.name, description: item.description, estimatedCost: String(item.estimatedCost), available: item.available, dietaryTags: [...item.dietaryTags], contains: [...item.contains] }); setMenuModalOpen(true); };

  const openAddCaterer = () => { setCatererForm({ name: "", email: "", phone: "", contactPerson: "", address: "", notes: "", qualityRating: "0", costPerItem: "0", deliveryCost: "0", minimumOrderQuantity: "0" }); setCatererModalOpen(true); };

  const toggleTag = (tag: DietaryRestriction) => setMenuForm(f => ({ ...f, dietaryTags: f.dietaryTags.includes(tag) ? f.dietaryTags.filter(t => t !== tag) : [...f.dietaryTags, tag] }));
  const toggleIngredient = (ing: string) => setMenuForm(f => ({ ...f, contains: f.contains.includes(ing) ? f.contains.filter(i => i !== ing) : [...f.contains, ing] }));

  const handleSaveItem = async () => {
    if (!menuForm.name.trim()) { toast("error", "Name required"); return; }
    if (!current) { toast("error", "No caterer selected"); return; }
    setSaving(true);
    try {
      const data = { catererId: current.id, name: menuForm.name, description: menuForm.description, estimatedCost: parseFloat(menuForm.estimatedCost) || 10, available: menuForm.available, dietaryTags: menuForm.dietaryTags, contains: menuForm.contains };
      if (editMenuItem) { await dataService.updateMenuItem(editMenuItem.id, data); toast("success", "Menu item updated"); }
      else { await dataService.addMenuItem(data as any); toast("success", "Menu item added"); }
      setMenuModalOpen(false); load();
    } catch { toast("error", "Failed to save"); }
    finally { setSaving(false); }
  };

  const handleSaveCaterer = async () => {
    if (!catererForm.name.trim()) { toast("error", "Name required"); return; }
    setSaving(true);
    try {
      await dataService.addCaterer({
        ...catererForm,
        qualityRating: parseInt(catererForm.qualityRating) || 0,
        costPerItem: parseFloat(catererForm.costPerItem) || 0,
        deliveryCost: parseFloat(catererForm.deliveryCost) || 0,
        minimumOrderQuantity: parseInt(catererForm.minimumOrderQuantity) || 0
      } as any);
      toast("success", "Caterer added"); setCatererModalOpen(false); load();
    } catch { toast("error", "Failed to save"); }
    finally { setSaving(false); }
  };

  const handleArchive = async (id: string, name: string) => {
    try { await dataService.archiveCaterer(id); toast("success", `${name} archived`); load(); }
    catch { toast("error", "Failed to archive"); }
  };

  const handleToggleAvailability = async (item: MenuItem) => {
    try { await dataService.updateMenuItem(item.id, { available: !item.available }); toast("success", `${item.name} ${item.available ? "marked unavailable" : "marked available"}`); load(); }
    catch { toast("error", "Failed to update"); }
  };

  if (loading) return <div className="flex items-center justify-center min-h-[60vh]"><Loader className="animate-spin text-brand" size={32} /></div>;

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto animate-fade-in">
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Caterers</h1>
          <p className="text-sm text-slate-500 mt-1">{caterers.length} caterers</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-64"><SearchBar query={query} onQueryChange={setQuery} placeholder="Search caterers..." resultCount={resultCount} totalCount={totalCount} /></div>
          <button onClick={openAddCaterer} className="flex items-center gap-2 px-4 py-2 bg-brand text-white rounded-lg font-medium hover:bg-brand-dark transition-all text-sm active:scale-95"><Plus size={16} /> Add Caterer</button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-1 space-y-2 lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100vh-120px)] lg:overflow-y-auto">
          {filtered.map(c => {
            const weekly = weeklyCostFor(c);
            return (
            <div key={c.id}
              onClick={() => setSelected(c.id)}
              className={`w-full text-left p-4 rounded-lg border transition-all group shrink-0 cursor-pointer relative ${selected === c.id ? "bg-brand-light border-brand border-2" : "bg-white border-slate-200 hover:bg-slate-50"}`}>
              <div className="flex items-center justify-between pr-2">
                <p className="font-medium text-slate-900">{c.name}</p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={(e) => { e.stopPropagation(); navigate(`/caterers/${c.id}`); }}
                    className="p-1.5 text-slate-400 hover:text-brand hover:bg-white rounded-md transition-all"
                    title="View full menu & details"
                  >
                    <ExternalLink size={14} />
                  </button>
                </div>
              </div>
              <p className="text-sm text-slate-500">{c.contactPerson}</p>
              <div className="grid grid-cols-3 gap-2 mt-3 text-[10px]">
                <div className="rounded-md bg-white/80 border border-slate-100 px-2 py-1">
                  <p className="text-slate-400 uppercase">Item</p>
                  <p className="font-semibold text-slate-700">{formatMoney(c.costPerItem)}</p>
                </div>
                <div className="rounded-md bg-white/80 border border-slate-100 px-2 py-1">
                  <p className="text-slate-400 uppercase">Delivery</p>
                  <p className="font-semibold text-slate-700">{formatMoney(c.deliveryCost)}</p>
                </div>
                <div className="rounded-md bg-white/80 border border-slate-100 px-2 py-1">
                  <p className="text-slate-400 uppercase">Week</p>
                  <p className="font-semibold text-slate-700">{formatMoney(weekly.total)}</p>
                </div>
              </div>
              <div className="flex items-center justify-between mt-2">
                <p className="text-xs text-slate-400">{c.menuItems.length} menu items</p>
                <button
                  onClick={(e) => { e.stopPropagation(); navigate(`/caterers/${c.id}?tab=menu`); }}
                  className="text-xs text-brand hover:text-brand-dark font-medium flex items-center gap-1"
                >
                  View Menu <ChevronRight size={12} />
                </button>
              </div>
              
              {/* Quick menu preview - show first 3 items */}
              {selected === c.id && c.menuItems.slice(0, 3).map(item => (
                <div key={item.id} className={`mt-2 p-2 rounded border text-xs ${item.available ? 'bg-white border-slate-100' : 'bg-red-50 border-red-100 opacity-60'}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-700">{item.name}</span>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {item.dietaryTags.slice(0, 2).map(tag => (
                      <span key={tag} className="px-1.5 py-0.5 bg-slate-50 text-slate-600 rounded text-[10px]">{tag}</span>
                    ))}
                    {item.dietaryTags.length > 2 && (
                      <span className="text-[10px] text-slate-400">+{item.dietaryTags.length - 2} more</span>
                    )}
                  </div>
                </div>
              ))}
              {selected === c.id && c.menuItems.length > 3 && (
                <button
                  onClick={(e) => { e.stopPropagation(); navigate(`/caterers/${c.id}?tab=menu`); }}
                  className="mt-2 w-full py-2 text-xs text-center text-slate-500 hover:text-brand border border-dashed border-slate-200 rounded-lg hover:border-brand transition-all"
                >
                  +{c.menuItems.length - 3} more items - View Full Menu
                </button>
              )}
            </div>
            );
          })}
          {filtered.length === 0 && <p className="text-slate-400 text-center py-8">No caterers match your search</p>}
        </div>

        <div className="lg:col-span-2">
          {current ? (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-xl font-semibold text-slate-900">{current.name}</h2>
                </div>
                <button onClick={() => handleArchive(current.id, current.name)} className="flex items-center gap-1 px-3 py-1.5 text-xs text-slate-400 hover:text-red-500 border border-slate-200 rounded-lg hover:border-red-200 hover:bg-red-50 transition-all">
                  <Archive size={12} /> Archive
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <span className="flex items-center gap-2"><Mail size={14} className="text-slate-400" /><a href={`mailto:${current.email}`} className="text-brand">{current.email || "N/A"}</a></span>
                <span className="flex items-center gap-2"><Phone size={14} className="text-slate-400" /><a href={`tel:${current.phone}`} className="text-brand">{current.phone || "N/A"}</a></span>
                <span className="flex items-center gap-2"><MapPin size={14} className="text-slate-400" /><span className="text-slate-600">{current.address || "N/A"}</span></span>
                <span className="flex items-center gap-2"><span className="text-slate-400">Contact:</span><span>{current.contactPerson || "N/A"}</span></span>
              </div>
              {currentWeekly && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-center">
                  <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                    <p className="text-lg font-bold text-slate-900">{formatMoney(current.costPerItem)}</p>
                    <p className="text-[10px] text-slate-500 uppercase">Cost Per Item</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                    <p className="text-lg font-bold text-slate-900">{formatMoney(current.deliveryCost)}</p>
                    <p className="text-[10px] text-slate-500 uppercase">Per School Delivery</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                    <p className="text-lg font-bold text-slate-900">{currentWeekly.meals}</p>
                    <p className="text-[10px] text-slate-500 uppercase">This Week Meals</p>
                  </div>
                  <div className="bg-brand/5 rounded-lg p-3 border border-brand/10">
                    <p className="text-lg font-bold text-brand">{formatMoney(currentWeekly.total)}</p>
                    <p className="text-[10px] text-brand uppercase">This Week Cost</p>
                  </div>
                </div>
              )}
              {current.notes && <p className="text-sm text-slate-500 italic bg-slate-50 p-3 rounded-lg">{current.notes}</p>}

              {/* Dietary Capabilities Summary */}
              <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wide mb-2">Dietary Capabilities</h4>
                <div className="flex flex-wrap gap-1">
                  {Array.from(new Set(current.menuItems.flatMap(m => m.dietaryTags))).length > 0 ? (
                    Array.from(new Set(current.menuItems.flatMap(m => m.dietaryTags))).map(tag => (
                      <span key={tag} className="text-[10px] px-2 py-0.5 bg-white text-slate-600 rounded-full border border-slate-200">{tag}</span>
                    ))
                  ) : (
                    <span className="text-xs text-slate-400">No dietary tags specified</span>
                  )}
                </div>
              </div>

              {/* Menu Stats */}
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="bg-slate-50 rounded-lg p-2 border border-slate-100">
                  <p className="text-lg font-bold text-slate-900">{current.menuItems.length}</p>
                  <p className="text-[10px] text-slate-500 uppercase">Menu Items</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-2 border border-slate-100">
                  <p className="text-lg font-bold text-slate-900">{current.menuItems.filter(m => m.available).length}</p>
                  <p className="text-[10px] text-slate-500 uppercase">Available</p>
                </div>
              </div>

              {/* Menu Items */}
              <div className="border-t pt-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-slate-900">Menu Items ({current.menuItems.length})</h3>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => navigate(`/caterers/${current.id}?tab=menu`)}
                      className="flex items-center gap-1.5 text-xs text-brand hover:text-brand-dark font-medium px-2 py-1 rounded hover:bg-brand-light transition-all"
                    >
                      <ExternalLink size={12} /> View Full Menu
                    </button>
                    <button onClick={openAddItem} className="flex items-center gap-1.5 text-xs text-brand hover:text-brand-dark font-medium">
                      <Plus size={14} /> Add Item
                    </button>
                  </div>
                </div>
                
                {/* All Menu Items Grid */}
                <div className="grid gap-2 max-h-[400px] overflow-y-auto pr-1">
                  {current.menuItems.map(item => (
                    <div key={item.id} className={`p-3 rounded-lg border transition-all ${item.available ? "border-slate-200 bg-white hover:border-brand/50" : "border-red-200 bg-red-50"}`}>
                      <div className="flex items-start justify-between">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-medium text-slate-900">{item.name}</p>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand/5 text-brand border border-brand/10 font-semibold">
                              {formatMoney(item.estimatedCost)}
                            </span>
                            {!item.available && <Badge variant="danger">Unavailable</Badge>}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{item.description}</p>
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {item.dietaryTags.map(t => <span key={t} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-50 text-slate-600 border border-slate-200">{t}</span>)}
                          </div>
                          {item.contains.length > 0 && (
                            <p className="text-[10px] text-red-500 mt-1 font-medium">
                              Contains: {item.contains.join(", ")}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-1 ml-3">
                          <div className="flex items-center gap-1">
                            <button onClick={() => handleToggleAvailability(item)} className="p-1 rounded hover:bg-slate-100 text-slate-400" title={item.available ? "Mark unavailable" : "Mark available"}>
                              {item.available ? <XCircle size={14} /> : <CheckCircle size={14} className="text-brand" />}
                            </button>
                            <button onClick={() => openEditItem(item)} className="p-1 rounded hover:bg-slate-100 text-slate-400"><Pencil size={14} /></button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                
                {current.menuItems.length > 6 && (
                  <button 
                    onClick={() => navigate(`/caterers/${current.id}?tab=menu`)}
                    className="mt-3 w-full py-2 text-xs text-center text-slate-500 hover:text-brand border border-dashed border-slate-200 rounded-lg hover:border-brand transition-all flex items-center justify-center gap-1"
                  >
                    View All {current.menuItems.length} Menu Items <ChevronRight size={12} />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-12 text-center text-slate-400">Select a caterer to view details</div>
          )}
        </div>
      </div>

      {/* Add/Edit Menu Item Modal */}
      <Modal open={menuModalOpen} onClose={() => setMenuModalOpen(false)} title={editMenuItem ? "Edit Menu Item" : "Add Menu Item"} >
        <div className="space-y-4">
          <div>
            <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Item Name</label>
            <input value={menuForm.name} onChange={e => setMenuForm(f => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" placeholder="e.g. Grilled Chicken Wrap" />
          </div>
          <div>
            <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Description</label>
            <input value={menuForm.description} onChange={e => setMenuForm(f => ({ ...f, description: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" placeholder="Brief description" />
          </div>
          <div className="flex items-center gap-4">
            <div className="w-32">
              <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Est. Cost ($)</label>
              <input type="number" step="0.5" min="0" value={menuForm.estimatedCost} onChange={e => setMenuForm(f => ({ ...f, estimatedCost: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" />
            </div>
            <label className="flex items-center gap-2 mt-6">
              <input type="checkbox" checked={menuForm.available} onChange={e => setMenuForm(f => ({ ...f, available: e.target.checked }))} className="rounded border-slate-300 text-brand focus:ring-brand" />
              <span className="text-sm text-slate-700">Available</span>
            </label>
          </div>
          <div>
            <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Dietary Tags</label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_RESTRICTIONS.map(r => (
                <button key={r} onClick={() => toggleTag(r)}
                  className={`text-xs px-2.5 py-1 rounded-full border transition-all ${menuForm.dietaryTags.includes(r) ? "bg-slate-100 border-slate-300 text-slate-800" : "bg-white border-slate-200 text-slate-500 hover:border-slate-300"}`}>{r}</button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-500 uppercase font-medium block mb-1">Contains (allergens)</label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_INGREDIENTS.map(i => (
                <button key={i} onClick={() => toggleIngredient(i)}
                  className={`text-xs px-2.5 py-1 rounded-full border transition-all ${menuForm.contains.includes(i) ? "bg-red-50 border-red-200 text-red-700" : "bg-white border-slate-200 text-slate-500 hover:border-red-200"}`}>{i}</button>
              ))}
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <button onClick={handleSaveItem} disabled={saving}
              className="px-4 py-2 text-sm bg-brand text-white rounded-lg font-medium hover:bg-brand-dark transition-all disabled:opacity-50 flex items-center gap-2">
              {saving && <Loader size={14} className="animate-spin" />} {editMenuItem ? "Save Changes" : "Add Item"}
            </button>
          </div>
        </div>
      </Modal>

      {/* Add Caterer Modal */}
      <Modal open={catererModalOpen} onClose={() => setCatererModalOpen(false)} title="Add Caterer">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div><label className="text-xs text-slate-500 uppercase font-medium block mb-1">Name</label><input value={catererForm.name} onChange={e => setCatererForm(f => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" /></div>
            <div><label className="text-xs text-slate-500 uppercase font-medium block mb-1">Contact Person</label><input value={catererForm.contactPerson} onChange={e => setCatererForm(f => ({ ...f, contactPerson: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" /></div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div><label className="text-xs text-slate-500 uppercase font-medium block mb-1">Email</label><input type="email" value={catererForm.email} onChange={e => setCatererForm(f => ({ ...f, email: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" /></div>
            <div><label className="text-xs text-slate-500 uppercase font-medium block mb-1">Phone</label><input value={catererForm.phone} onChange={e => setCatererForm(f => ({ ...f, phone: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" /></div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div><label className="text-xs text-slate-500 uppercase font-medium block mb-1">Cost Per Item ($)</label><input type="number" min="0" step="0.01" value={catererForm.costPerItem} onChange={e => setCatererForm(f => ({ ...f, costPerItem: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" /></div>
            <div><label className="text-xs text-slate-500 uppercase font-medium block mb-1">Delivery Per School ($)</label><input type="number" min="0" step="0.01" value={catererForm.deliveryCost} onChange={e => setCatererForm(f => ({ ...f, deliveryCost: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" /></div>
            <div><label className="text-xs text-slate-500 uppercase font-medium block mb-1">Minimum Order</label><input type="number" min="0" step="1" value={catererForm.minimumOrderQuantity} onChange={e => setCatererForm(f => ({ ...f, minimumOrderQuantity: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" /></div>
          </div>
          <div><label className="text-xs text-slate-500 uppercase font-medium block mb-1">Address</label><input value={catererForm.address} onChange={e => setCatererForm(f => ({ ...f, address: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand/30" /></div>
          <div className="flex justify-end pt-2">
            <button onClick={handleSaveCaterer} disabled={saving} className="px-4 py-2 text-sm bg-brand text-white rounded-lg font-medium hover:bg-brand-dark transition-all disabled:opacity-50">
              {saving ? "Saving..." : "Add Caterer"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
