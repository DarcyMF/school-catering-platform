import { CheckCircle, Clock, AlertTriangle, XCircle, Send, Truck } from "lucide-react";

const statusConfig: Record<string, { label: string; icon: typeof Clock; variant: "success" | "warning" | "danger" | "default" | "brand" | "info" }> = {
  // Delivery pipeline → 4 simplified display states
  draft:            { label: "Ordered",              icon: Clock,        variant: "default" },
  generated:        { label: "Ordered",              icon: Clock,        variant: "default" },
  sent:             { label: "Ordered",              icon: Clock,        variant: "default" },
  confirmed:        { label: "Ordered",              icon: Clock,        variant: "default" },
  preparing:        { label: "Delivering Today",     icon: Truck,        variant: "default" },
  out_for_delivery: { label: "Delivering",           icon: Truck,        variant: "default" },
  arrived:          { label: "Delivered",            icon: CheckCircle,  variant: "success" },
  delivered:        { label: "Delivered",            icon: CheckCircle,  variant: "success" },
  completed:        { label: "Delivered",            icon: CheckCircle,  variant: "success" },
  cancelled:        { label: "Cancelled",            icon: XCircle,      variant: "danger" },
  // Other shared statuses
  delayed:          { label: "Delayed",              icon: AlertTriangle, variant: "danger" },
  missing:          { label: "Missing",              icon: XCircle,      variant: "danger" },
  active:           { label: "Active",               icon: CheckCircle,  variant: "success" },
  inactive:         { label: "Inactive",             icon: Clock,        variant: "default" },
  pending:          { label: "Pending",              icon: Clock,        variant: "warning" },
  selected:         { label: "Selected",             icon: CheckCircle,  variant: "success" },
  approved:         { label: "Approved",             icon: CheckCircle,  variant: "brand" },
  fulfilled:        { label: "Fulfilled",            icon: Send,         variant: "success" },
  accepted:         { label: "Accepted",             icon: CheckCircle,  variant: "success" },
  error:            { label: "Error",                icon: AlertTriangle, variant: "danger" },
};

const variantStyles = {
  success: "bg-brand/5 text-brand border-brand/20",
  warning: "bg-slate-50 text-slate-600 border-slate-200",
  danger: "bg-red-50 text-red-700 border-red-200",
  default: "bg-slate-50 text-slate-600 border-slate-200",
  brand: "bg-brand-light text-brand-dark border-brand/20",
  info: "bg-slate-50 text-slate-600 border-slate-200",
};

interface StatusBadgeProps {
  status: string;
  size?: "sm" | "md";
  label?: string;
}

export default function StatusBadge({ status, size = "sm", label }: StatusBadgeProps) {
  const config = statusConfig[status] ?? { label: status, icon: Clock, variant: "default" as const };
  const Icon = config.icon;
  const sizeClasses = size === "sm" ? "text-xs px-2 py-0.5 gap-1" : "text-sm px-3 py-1 gap-1.5";
  return (
    <span className={`inline-flex items-center rounded-full border font-medium ${variantStyles[config.variant]} ${sizeClasses}`}>
      <Icon size={size === "sm" ? 12 : 14} />
      {label ?? config.label}
    </span>
  );
}
