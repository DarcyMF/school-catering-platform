import type { CSSProperties } from "react";

interface BadgeProps {
  children: React.ReactNode;
  variant?: "default" | "brand" | "success" | "warning" | "danger" | "amber";
  className?: string;
  style?: CSSProperties;
}

const variants = {
  default: "bg-slate-100 text-slate-700",
  brand: "bg-brand-light text-brand-dark",
  success: "bg-brand/5 text-brand",
  warning: "bg-slate-50 text-slate-600",
  danger: "bg-red-50 text-red-700",
  amber: "bg-slate-50 text-slate-600",
};

export default function Badge({ children, variant = "default", className = "", style }: BadgeProps) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${variants[variant]} ${className}`} style={style}>
      {children}
    </span>
  );
}
