import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { ChevronLeft, Eye, EyeOff, AlertCircle } from "lucide-react";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8001";

export default function UnifiedLogin() {
  const { auth, loginStudent, loginStaff, loginAdmin } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [shaking, setShaking] = useState(false);

  useEffect(() => {
    if (auth.role === "admin") navigate("/dashboard", { replace: true });
    else if (auth.role === "student") navigate("/student-portal", { replace: true });
    else if (auth.role === "staff") navigate("/staff", { replace: true });
  }, [auth, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.detail || "Invalid credentials");
      }

      if (data.role === "admin") {
        loginAdmin();
        navigate("/dashboard");
      } else if (data.role === "staff") {
        loginStaff(data.name, "", data.staffType || "tutor");
        navigate("/staff");
      } else if (data.role === "student") {
        loginStudent(data.email || email, data.name, data.school || "", data.yearLevel || 7);
        navigate("/student-portal");
      }
    } catch (err: any) {
      setError(err.message || "Login failed. Please try again.");
      setPassword("");
      setShaking(true);
      setTimeout(() => setShaking(false), 500);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <button
          onClick={() => navigate("/")}
          className="flex items-center gap-1.5 text-slate-500 hover:text-slate-800 text-sm mb-5 transition-colors"
        >
          <ChevronLeft size={16} /> Back to home
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <img src="/favicon.svg" alt="Catering" className="w-10 h-10 rounded-lg object-cover" />
            <div>
              <h1 className="text-lg font-bold text-slate-900">Catering Portal</h1>
              <p className="text-xs text-slate-500">Sign in to continue</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} autoComplete="off" className={`space-y-4 ${shaking ? "animate-shake" : ""}`}>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoFocus
                autoComplete="off"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-900 text-sm placeholder-slate-400 focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/10 transition-all"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="off"
                  className={`w-full px-3.5 py-2.5 pr-11 rounded-lg bg-white border text-slate-900 text-sm placeholder-slate-400 focus:outline-none focus:ring-2 transition-all ${
                    error ? "border-red-400 focus:ring-red-500/10" : "border-slate-300 focus:border-brand focus:ring-brand/10"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition-colors p-1.5 rounded-md hover:bg-slate-100"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {error && (
                <div className="flex items-start gap-2 mt-2 text-red-600">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <p className="text-sm">{error}</p>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={!email.trim() || !password || loading}
              className="w-full flex items-center justify-center py-2.5 rounded-lg bg-brand hover:bg-brand-dark active:scale-[0.99] text-white text-sm font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? (
                <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : (
                "Sign in"
              )}
            </button>
          </form>
        </div>

        <p className="text-center text-slate-400 text-xs mt-5">
          Contact your administrator if you need access.
        </p>
      </div>
    </div>
  );
}
