import { useState, useEffect } from "react";
import { useToast } from "../components/ui/Toast";
import {
  TrendingUp, TrendingDown, Minus, Star, AlertTriangle,
  ChefHat, Loader, RefreshCw, ArrowUpRight, ArrowDownRight
} from "lucide-react";

interface CatererQuality {
  id: string;
  name: string;
  avgRating: number;
  ratingCount: number;
  qualityRating: number;
  trend: "improving" | "stable" | "declining";
  alert: boolean;
}

const API_BASE = "http://localhost:8001";

export default function CatererQualityMonitor() {
  const { toast } = useToast();
  const [caterers, setCaterers] = useState<CatererQuality[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCaterer, setSelectedCaterer] = useState<CatererQuality | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const r = await fetch(`${API_BASE}/api/caterer-quality`);
      const data = await r.json();
      setCaterers(data.caterers || []);
    } catch {
      toast("error", "Failed to load quality data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const ratedCaterers = caterers.filter(c => c.ratingCount > 0);
  const avgRating = ratedCaterers.length > 0
    ? ratedCaterers.reduce((s, c) => s + c.avgRating, 0) / ratedCaterers.length
    : 0;

  const decliningCount = caterers.filter(c => c.trend === "declining").length;
  const alertCount = caterers.filter(c => c.alert).length;
  const improvingCount = caterers.filter(c => c.trend === "improving").length;

  const getTrendIcon = (trend: string) => {
    if (trend === "improving") return <TrendingUp size={14} className="text-emerald-500" />;
    if (trend === "declining") return <TrendingDown size={14} className="text-red-500" />;
    return <Minus size={14} className="text-slate-400" />;
  };

  const getTrendColor = (trend: string) => {
    if (trend === "improving") return "text-emerald-600 bg-emerald-50 border-emerald-200";
    if (trend === "declining") return "text-red-600 bg-red-50 border-red-200";
    return "text-slate-600 bg-slate-50 border-slate-200";
  };

  const getRatingColor = (rating: number) => {
    if (rating >= 4.5) return "text-emerald-600";
    if (rating >= 4.0) return "text-blue-600";
    if (rating >= 3.5) return "text-amber-600";
    if (rating >= 3.0) return "text-orange-600";
    return "text-red-600";
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader className="animate-spin text-brand" size={32} />
      </div>
    );
  }

  return (
    <div className="px-6 py-6 space-y-5 max-w-5xl mx-auto">
      {/* Inline header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">Caterer Ratings</h2>
          <p className="text-xs text-slate-500 mt-0.5">Based on student feedback after each session</p>
        </div>
        <button onClick={loadData} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 border border-slate-200 hover:bg-slate-50 transition-colors">
          <RefreshCw size={12} /> Refresh
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Avg Rating", value: avgRating > 0 ? avgRating.toFixed(1) : "No ratings exist yet", icon: Star, color: "bg-brand-light text-brand" },
          { label: "Improving", value: improvingCount, icon: ArrowUpRight, color: "bg-emerald-100 text-emerald-600" },
          { label: "Declining", value: decliningCount, icon: ArrowDownRight, color: "bg-red-100 text-red-600" },
          { label: "Alerts", value: alertCount, icon: AlertTriangle, color: "bg-amber-100 text-amber-600" },
        ].map(stat => (
          <div key={stat.label} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <div className={`w-9 h-9 rounded-lg ${stat.color} flex items-center justify-center mb-2`}>
              <stat.icon size={16} />
            </div>
            <p className={`font-bold text-slate-900 ${String(stat.value).length > 5 ? "text-xs leading-snug" : "text-xl"}`}>{stat.value}</p>
            <p className="text-xs text-slate-500">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Alerts */}
      {alertCount > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle size={16} className="text-red-600" />
            <h3 className="text-sm font-bold text-red-700">Quality Alerts</h3>
          </div>
          <div className="space-y-1">
            {caterers.filter(c => c.alert).map(c => (
              <div key={c.id} className="flex items-center justify-between text-sm">
                <span className="text-red-700">{c.name}</span>
                <span className="text-red-600 font-medium">{c.avgRating} / 5.0</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Caterer Cards */}
      {caterers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-12 text-center text-slate-400">
          <ChefHat size={32} className="mx-auto mb-3 opacity-40" />
          <p className="text-sm font-medium">No caterer data yet</p>
          <p className="text-xs mt-1">Ratings will appear as students submit feedback</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {caterers.sort((a, b) => b.avgRating - a.avgRating).map(c => (
            <div
              key={c.id}
              onClick={() => setSelectedCaterer(c)}
              className={`bg-white rounded-2xl border shadow-sm overflow-hidden cursor-pointer transition-all hover:shadow-md ${
                selectedCaterer?.id === c.id ? "border-brand ring-2 ring-brand/10" : "border-slate-200"
              }`}
            >
              <div className="h-1 bg-gradient-to-r from-slate-500 to-brand" />
              <div className="p-5">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 truncate">{c.name}</h3>
                    <p className="text-xs text-slate-500">{c.ratingCount > 0 ? `${c.ratingCount} ratings` : "No ratings exist yet"}</p>
                  </div>
                  {c.ratingCount > 0 && (
                    <div className="flex items-center gap-1">
                      <span className={`text-lg font-bold ${getRatingColor(c.avgRating)}`}>{c.avgRating}</span>
                      <span className="text-xs text-slate-400">/5</span>
                    </div>
                  )}
                </div>

                {/* Star visual */}
                {c.ratingCount > 0 ? (
                  <div className="flex items-center gap-0.5 mb-3">
                    {[1, 2, 3, 4, 5].map(star => (
                      <Star
                        key={star}
                        size={14}
                        className={star <= Math.round(c.avgRating) ? "text-amber-400 fill-amber-400" : "text-slate-200"}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic mb-3">No ratings exist yet</p>
                )}

                {/* Trend badge */}
                {c.ratingCount > 0 && (
                  <div className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-medium ${getTrendColor(c.trend)}`}>
                    {getTrendIcon(c.trend)}
                    {c.trend === "improving" ? "Quality Rising" : c.trend === "declining" ? "Quality Falling" : "Stable"}
                  </div>
                )}

                {c.alert && (
                  <div className="mt-2 flex items-center gap-1 text-xs text-red-600">
                    <AlertTriangle size={12} />
                    <span>Rating below threshold</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Detail Modal */}
      {selectedCaterer && (
        <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6">
            <div className="h-1 bg-gradient-to-r from-slate-600 to-brand" />
            <div className="mt-4">
              <h3 className="text-lg font-bold text-slate-900">{selectedCaterer.name}</h3>
              {selectedCaterer.ratingCount > 0 ? (
                <>
                  <div className="flex items-center gap-2 mt-1">
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map(star => (
                        <Star
                          key={star}
                          size={16}
                          className={star <= Math.round(selectedCaterer.avgRating) ? "text-amber-400 fill-amber-400" : "text-slate-200"}
                        />
                      ))}
                    </div>
                    <span className={`text-lg font-bold ${getRatingColor(selectedCaterer.avgRating)}`}>{selectedCaterer.avgRating}</span>
                  </div>
                  <p className="text-sm text-slate-500 mt-2">Based on {selectedCaterer.ratingCount} student ratings</p>
                </>
              ) : (
                <p className="text-sm text-slate-400 italic mt-1">No ratings exist yet</p>
              )}

              <div className="grid grid-cols-3 gap-3 mt-4">
                <div className="bg-slate-50 rounded-lg p-3 text-center">
                  <p className="text-sm font-semibold text-slate-500 leading-snug">{selectedCaterer.ratingCount > 0 ? selectedCaterer.avgRating : "No ratings exist yet"}</p>
                  <p className="text-[10px] text-slate-400 uppercase">Avg Rating</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3 text-center">
                  <p className="text-lg font-bold text-slate-900">{selectedCaterer.ratingCount}</p>
                  <p className="text-[10px] text-slate-400 uppercase">Ratings</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3 text-center">
                  <p className="text-sm font-semibold text-slate-500 leading-snug">{selectedCaterer.ratingCount > 0 ? selectedCaterer.qualityRating : "No ratings exist yet"}</p>
                  <p className="text-[10px] text-slate-400 uppercase">Quality</p>
                </div>
              </div>

              {selectedCaterer.ratingCount > 0 && (
                <div className="mt-4">
                  <div className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium ${getTrendColor(selectedCaterer.trend)}`}>
                    {getTrendIcon(selectedCaterer.trend)}
                    <span>
                      {selectedCaterer.trend === "improving" ? "Quality is improving over time" :
                       selectedCaterer.trend === "declining" ? "Quality is declining — action needed" :
                       "Quality is stable"}
                    </span>
                  </div>
                </div>
              )}

              <button
                onClick={() => setSelectedCaterer(null)}
                className="w-full mt-6 py-2.5 bg-slate-100 text-slate-600 rounded-xl text-sm font-medium hover:bg-slate-200"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
