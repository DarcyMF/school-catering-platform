import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import type { CateringRequest } from "../types";
import { formatTime } from "../utils/format";
import { fetchCateringRequests, acceptCateringRequest } from "../services/api";
import { useToast } from "../components/ui/Toast";
import StatusBadge from "../components/ui/StatusBadge";
import { 
  Mail, 
  CheckCircle, 
  Loader, 
  ArrowLeft,
  Building,
  Clock,
  UtensilsCrossed,
  Users,
  AlertTriangle,
  FileText,
  Phone,
  User,
  Info,
  ChevronLeft
} from "lucide-react";

export default function RequestDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [request, setRequest] = useState<CateringRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    loadRequest();
  }, [id]);

  const loadRequest = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCateringRequests();
      const found = data.requests.find(r => r.id === id);
      if (found) {
        setRequest(found);
      } else {
        setError("Request not found");
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Failed to load request";
      setError(message);
      toast("error", message);
    } finally {
      setLoading(false);
    }
  };

  const handleAccept = async () => {
    if (!request) return;
    setAccepting(true);
    try {
      const updated = await acceptCateringRequest(request.id);
      setRequest(updated);
      toast("success", "Request accepted successfully");
    } catch (e) {
      const message = e instanceof Error ? e.message : "Failed to accept request";
      toast("error", message);
    } finally {
      setAccepting(false);
    }
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return "N/A";
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString("en-AU", { 
        day: "numeric", 
        month: "long", 
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return dateStr;
    }
  };

  const formatShortDate = (dateStr: string) => {
    if (!dateStr) return "N/A";
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
    } catch {
      return dateStr;
    }
  };

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center">
        <Loader size={32} className="animate-spin text-brand mb-4" />
        <p className="text-slate-500">Loading request details...</p>
      </div>
    );
  }

  if (error || !request) {
    return (
      <div className="h-full flex flex-col items-center justify-center">
        <AlertTriangle size={32} className="text-red-500 mb-4" />
        <p className="text-red-600 font-medium">{error || "Request not found"}</p>
        <button 
          onClick={() => navigate("/requests")}
          className="mt-4 px-4 py-2 bg-brand text-white rounded-lg text-sm hover:bg-brand-dark transition-all flex items-center gap-2"
        >
          <ChevronLeft size={16} />
          Back to Requests
        </button>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col animate-fade-in overflow-hidden">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => navigate("/requests")}
            className="flex items-center gap-2 px-3 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-all"
          >
            <ArrowLeft size={18} />
            <span className="text-sm font-medium">Back to Requests</span>
          </button>
          <div className="h-6 w-px bg-slate-200" />
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Mail size={20} className="text-brand" />
              Email Request Details
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {request.school} — {formatShortDate(request.sessionDate)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={request.status} size="md" />
          {request.status === "pending" && (
            <button
              onClick={handleAccept}
              disabled={accepting}
              className="flex items-center gap-2 px-4 py-2 bg-brand text-white rounded-lg font-medium hover:bg-brand-dark transition-all disabled:opacity-50"
            >
              {accepting ? (
                <Loader size={16} className="animate-spin" />
              ) : (
                <CheckCircle size={16} />
              )}
              {accepting ? "Accepting..." : "Accept Request"}
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Email Header Card */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="bg-slate-50 px-6 py-4 border-b border-slate-200">
              <h2 className="text-lg font-semibold text-slate-900">{request.emailSubject}</h2>
            </div>
            <div className="px-6 py-4 space-y-2">
              <div className="flex items-center gap-2 text-sm">
                <span className="text-slate-500 w-16">From:</span>
                <span className="text-slate-900 font-medium">{request.emailFrom}</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="text-slate-500 w-16">Date:</span>
                <span className="text-slate-900">{formatDate(request.emailDate)}</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="text-slate-500 w-16">Status:</span>
                <StatusBadge status={request.status} size="sm" />
              </div>
            </div>
          </div>

          {/* Email Body */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="bg-slate-50 px-6 py-3 border-b border-slate-200 flex items-center gap-2">
              <FileText size={16} className="text-slate-500" />
              <span className="text-sm font-semibold text-slate-700">Email Content</span>
            </div>
            <div className="p-6">
              <pre className="text-sm text-slate-700 whitespace-pre-wrap font-mono leading-relaxed">
                {request.emailBody}
              </pre>
            </div>
          </div>

          {/* Parsed Details Grid */}
          <div className="grid grid-cols-2 gap-6">
            {/* School & Session */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
                <Building size={16} className="text-brand" />
                School & Session
              </h3>
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-slate-500 mb-1">School</p>
                  <p className="text-sm font-medium text-slate-900">{request.school}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1">Session Day</p>
                  <p className="text-sm text-slate-900">{request.sessionDayOfWeek}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1">Session Time</p>
                  <p className="text-sm text-slate-900">{request.sessionTime}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1">Location</p>
                  <p className="text-sm text-slate-900">{request.building}, Room {request.room}</p>
                </div>
                {request.address && (
                  <div>
                    <p className="text-xs text-slate-500 mb-1">Address</p>
                    <p className="text-sm text-slate-900">{request.address}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Caterer & Delivery */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
                <UtensilsCrossed size={16} className="text-brand" />
                Caterer & Delivery
              </h3>
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-slate-500 mb-1">Caterer</p>
                  <p className="text-sm font-medium text-slate-900">{request.caterer}</p>
                </div>
                {request.catererEmail && (
                  <div>
                    <p className="text-xs text-slate-500 mb-1">Caterer Email</p>
                    <p className="text-sm text-slate-900">{request.catererEmail}</p>
                  </div>
                )}
                {request.catererPhone && (
                  <div>
                    <p className="text-xs text-slate-500 mb-1">Caterer Phone</p>
                    <p className="text-sm text-slate-900">{request.catererPhone}</p>
                  </div>
                )}
                <div>
                  <p className="text-xs text-slate-500 mb-1">Delivery Time</p>
                  <p className="text-sm text-slate-900 flex items-center gap-2">
                    <Clock size={14} className="text-slate-400" />
                    {formatTime(request.deliveryTime)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1">Instructions</p>
                  <p className="text-sm text-slate-900">{request.deliveryInstructions}</p>
                </div>
              </div>
            </div>

            {/* Onsite Manager */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
                <User size={16} className="text-brand" />
                Onsite Manager
              </h3>
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-slate-500 mb-1">Name</p>
                  <p className="text-sm font-medium text-slate-900">{request.onsiteManagerName}</p>
                </div>
                {request.onsiteManagerPhone && (
                  <div>
                    <p className="text-xs text-slate-500 mb-1">Phone</p>
                    <p className="text-sm text-slate-900 flex items-center gap-2">
                      <Phone size={14} className="text-slate-400" />
                      {request.onsiteManagerPhone}
                    </p>
                  </div>
                )}
                {request.onsiteManagerEmail && (
                  <div>
                    <p className="text-xs text-slate-500 mb-1">Email</p>
                    <p className="text-sm text-slate-900">{request.onsiteManagerEmail}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Meals & Dietary */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
                <Users size={16} className="text-brand" />
                Meals & Dietary
              </h3>
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-slate-500 mb-1">Total Meals</p>
                  <p className="text-sm font-medium text-slate-900">{request.mealCount}</p>
                </div>
                {request.meals.length > 0 && (
                  <div>
                    <p className="text-xs text-slate-500 mb-2">Meal Items</p>
                    <div className="space-y-1">
                      {request.meals.map((meal, idx) => (
                        <div key={idx} className="flex items-center justify-between text-sm py-1 border-b border-slate-100 last:border-0">
                          <span className="text-slate-700">{meal.itemName}</span>
                          <span className="text-slate-500 font-medium">× {meal.quantity}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {request.dietaryRequirements.length > 0 && (
                  <div>
                    <p className="text-xs text-slate-500 mb-2">Dietary Requirements</p>
                    <div className="flex flex-wrap gap-2">
                      {request.dietaryRequirements.map((diet, idx) => (
                        <span key={idx} className="px-2 py-1 bg-slate-50 text-slate-600 rounded text-xs font-medium">
                          {diet.type}: {diet.count}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Special Notes */}
          {request.specialNotes && (
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-2 flex items-center gap-2">
                <Info size={16} className="text-slate-600" />
                Special Notes
              </h3>
              <p className="text-sm text-slate-800">{request.specialNotes}</p>
            </div>
          )}

          {/* Timestamps */}
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>Created: {formatDate(request.createdAt)}</span>
              {request.acceptedAt && (
                <span className="text-brand font-medium">
                  Accepted: {formatDate(request.acceptedAt)}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
