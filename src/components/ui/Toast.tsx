import { createContext, useContext, useState, useCallback, useRef, type ReactNode } from "react";
import { CheckCircle, XCircle, Info, X } from "lucide-react";

type ToastType = "success" | "error" | "info";
interface ToastItem { id: number; type: ToastType; message: string; exiting?: boolean }
interface ToastCtx { toast: (type: ToastType, message: string) => void }

const ToastContext = createContext<ToastCtx>({ toast: () => {} });
export const useToast = () => useContext(ToastContext);

const icons = {
  success: { icon: CheckCircle, color: "text-brand", bg: "bg-brand/5", border: "border-brand/20" },
  error: { icon: XCircle, color: "text-red-500", bg: "bg-red-50", border: "border-red-200" },
  info: { icon: Info, color: "text-brand", bg: "bg-brand-light", border: "border-brand/20" },
};

export default function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const toast = useCallback((type: ToastType, message: string) => {
    const id = nextId.current++;
    setToasts(prev => [...prev, { id, type, message }]);
    setTimeout(() => setToasts(prev => prev.map(t => t.id === id ? { ...t, exiting: true } : t)), 3500);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3800);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts(prev => prev.map(t => t.id === id ? { ...t, exiting: true } : t));
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 300);
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2 pointer-events-none">
        {toasts.map(t => {
          const s = icons[t.type];
          const Icon = s.icon;
          return (
            <div key={t.id} className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl border shadow-lg bg-white ${t.exiting ? "animate-slide-out" : "animate-slide-in"}`}>
              <Icon size={18} className={s.color} />
              <span className="text-sm text-slate-700">{t.message}</span>
              <button onClick={() => dismiss(t.id)} className="ml-1 p-0.5 rounded hover:bg-slate-100 text-slate-400"><X size={14} /></button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
