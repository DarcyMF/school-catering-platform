import type { ReactNode, CSSProperties } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
  hover?: boolean;
  onClick?: () => void;
  style?: CSSProperties;
}

export default function Card({ children, className = "", hover = true, onClick, style }: CardProps) {
  const Component = onClick ? "button" : "div";
  return (
    <Component
      onClick={onClick}
      style={style}
      className={`bg-white rounded-xl border border-slate-200 shadow-sm ${hover ? "card-hover" : ""} ${onClick ? "text-left w-full cursor-pointer" : ""} ${className}`}
    >
      {children}
    </Component>
  );
}
