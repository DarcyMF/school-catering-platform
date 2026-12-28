import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, Mail, Lock, Eye, EyeOff, ArrowRight, AlertCircle, Sparkles, Heart, GraduationCap } from "lucide-react";

interface Props {
  title: string;
  subtitle: string;
  accentClass: string;
  emailPlaceholder?: string;
  onSubmit: (email: string, password: string) => Promise<boolean>;
  successPath: string;
  roleType?: "admin" | "staff" | "student";
  welcomeMessage?: string;
}

export default function LoginForm({
  title,
  subtitle,
  accentClass,
  emailPlaceholder = "you@example.com",
  onSubmit,
  successPath,
  roleType = "admin",
  welcomeMessage
}: Props) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [shaking, setShaking] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const ok = await onSubmit(email.trim(), password);
    setLoading(false);
    if (ok) {
      navigate(successPath);
    } else {
      setError("Incorrect email or password.");
      setPassword("");
      setShaking(true);
      setTimeout(() => setShaking(false), 500);
    }
  };

  const RoleIcon = roleType === "student" ? GraduationCap : roleType === "staff" ? Heart : Sparkles;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 flex items-center justify-center p-6">
      <div className="w-full max-w-lg">
        {/* Back Button */}
        <button
          onClick={() => navigate("/")}
          className="flex items-center gap-2 text-slate-500 hover:text-slate-300 text-sm mb-6 transition-colors"
        >
          <ChevronLeft size={16} /> Back to home
        </button>

        {/* Brand Header Card */}
        <div className="bg-gradient-to-br from-slate-800/50 to-slate-900/50 border border-white/10 rounded-2xl p-8 mb-6 text-center relative overflow-hidden">
          {/* Decorative gradient orbs */}
          <div className={`absolute -top-24 -right-24 w-48 h-48 rounded-full ${accentClass} opacity-15 blur-3xl`} />
          <div className={`absolute -bottom-24 -left-24 w-48 h-48 rounded-full ${accentClass} opacity-10 blur-3xl`} />

          <div className="relative">
            <img
              src="/favicon.svg"
              alt="Catering"
              className="w-24 h-24 rounded-2xl shadow-2xl shadow-brand/30 mb-5 object-cover mx-auto"
            />
            <h1 className="text-2xl font-bold text-white mb-2">Catering Portal</h1>
            <p className="text-sm text-slate-400">School meal management for Queensland</p>
          </div>
        </div>

        {/* Welcome Message Card */}
        {welcomeMessage && (
          <div className="bg-white/[0.02] border border-white/5 rounded-xl p-5 mb-5">
            <div className="flex items-start gap-3">
              <div className={`p-2 rounded-lg ${accentClass} bg-opacity-20 shrink-0`}>
                <RoleIcon size={18} className="text-white" />
              </div>
              <p className="text-sm text-slate-300 leading-relaxed italic">
                "{welcomeMessage}"
              </p>
            </div>
          </div>
        )}

        {/* Login Form Card */}
        <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-8 relative overflow-hidden">
          {/* Decorative top border */}
          <div className={`absolute top-0 left-0 right-0 h-1 ${accentClass} opacity-60`} />

          <div className="mb-8">
            <h2 className="text-xl font-bold text-white mb-2">{title}</h2>
            <p className="text-sm text-slate-400 leading-relaxed">{subtitle}</p>
          </div>

          <form
            onSubmit={handleSubmit}
            autoComplete="off"
            className={`space-y-6 transition-all ${shaking ? "animate-shake" : ""}`}
          >
            {/* Email Field */}
            <div>
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2.5 flex items-center gap-2">
                <Mail size={14} className="text-slate-500" /> Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={e => { setEmail(e.target.value); setError(""); }}
                placeholder={emailPlaceholder}
                autoFocus
                autoComplete="off"
                className="w-full px-4 py-3.5 rounded-xl bg-white/[0.06] border border-white/10 text-white text-sm placeholder-slate-600 focus:outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/10 transition-all"
              />
            </div>

            {/* Password Field */}
            <div>
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2.5 flex items-center gap-2">
                <Lock size={14} className="text-slate-500" /> Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={e => { setPassword(e.target.value); setError(""); }}
                  placeholder="Enter your password"
                  autoComplete="off"
                  className={`w-full px-4 py-3.5 pr-12 rounded-xl bg-white/[0.06] border text-white text-sm placeholder-slate-600 focus:outline-none focus:ring-2 transition-all ${
                    error ? "border-red-500/50 focus:ring-red-500/15" : "border-white/10 focus:border-brand/50 focus:ring-brand/10"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors p-1.5 rounded-lg hover:bg-white/5"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {error && (
                <div className="flex items-center gap-2 mt-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20">
                  <AlertCircle size={16} className="text-red-400 shrink-0" />
                  <p className="text-red-400 text-sm">{error}</p>
                </div>
              )}
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={!email.trim() || !password || loading}
              className={`w-full flex items-center justify-center gap-2 py-4 rounded-xl ${accentClass} hover:opacity-90 active:scale-[0.98] text-white font-semibold transition-all disabled:opacity-30 disabled:cursor-not-allowed shadow-lg shadow-black/20 mt-2`}
            >
              {loading ? (
                <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight size={20} />
                </>
              )}
            </button>
          </form>

          {/* Helpful hint */}
          <div className="mt-6 pt-6 border-t border-white/5">
            <p className="text-xs text-slate-500 text-center">
              Having trouble signing in? Contact your administrator for assistance.
            </p>
          </div>
        </div>

        {/* Footer */}
        <p className="text-center text-slate-600 text-xs mt-8">
          © {new Date().getFullYear()} Catering Operations · Queensland, Australia
        </p>
      </div>
    </div>
  );
}
