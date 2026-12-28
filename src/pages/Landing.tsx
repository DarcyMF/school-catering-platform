import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { ArrowRight, Sparkles, BookOpen, Heart, GraduationCap, Users } from "lucide-react";

export default function Landing() {
  const { auth, logout } = useAuth();
  const navigate = useNavigate();

  const handleSignIn = () => {
    if (auth.role !== "none") {
      logout();
    }
    navigate("/login");
  };

  const handleGoToPortal = () => {
    if (auth.role === "admin") navigate("/dashboard");
    else if (auth.role === "student") navigate("/student-portal");
    else if (auth.role === "staff") navigate("/staff");
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 flex flex-col items-center justify-center p-6 relative overflow-hidden">
      {/* Background decorations */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
        <div className="absolute top-20 left-10 w-64 h-64 bg-brand/10 rounded-full blur-3xl" />
        <div className="absolute bottom-20 right-10 w-96 h-96 bg-brand/5 rounded-full blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-slate-800/20 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 flex flex-col items-center text-center max-w-2xl">
        {/* Logo */}
        <div className="relative mb-8">
          <div className="absolute inset-0 bg-brand/30 blur-2xl rounded-full scale-150" />
          <img
            src="/favicon.svg"
            alt="Catering"
            className="relative w-24 h-24 rounded-2xl shadow-2xl shadow-brand/40 object-cover"
          />
        </div>

        {/* Main heading */}
        <h1 className="text-4xl md:text-5xl font-bold text-white tracking-tight mb-4">
          Welcome to <span className="text-brand">Catering</span>
        </h1>
        
        <p className="text-lg text-slate-400 max-w-md leading-relaxed mb-8">
          Structured study sessions with expert tutors and quality meals — helping Queensland students achieve their academic goals.
        </p>

        {/* Feature highlights */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10 w-full">
          <div className="flex flex-col items-center gap-2">
            <div className="w-12 h-12 rounded-xl bg-brand/10 flex items-center justify-center">
              <GraduationCap size={22} className="text-brand" />
            </div>
            <span className="text-xs text-slate-500">ATAR 99+ Tutors</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <div className="w-12 h-12 rounded-xl bg-brand/10 flex items-center justify-center">
              <BookOpen size={20} className="text-brand" />
            </div>
            <span className="text-xs text-slate-500">All Subjects</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <div className="w-12 h-12 rounded-xl bg-brand/10 flex items-center justify-center">
              <Users size={20} className="text-brand" />
            </div>
            <span className="text-xs text-slate-500">On Campus</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <div className="w-12 h-12 rounded-xl bg-brand/10 flex items-center justify-center">
              <Heart size={20} className="text-brand" />
            </div>
            <span className="text-xs text-slate-500">Dinner Included</span>
          </div>
        </div>

        {/* Stats */}
        <div className="flex items-center justify-center gap-8 mb-10 text-sm text-slate-500">
          <span className="flex items-center gap-1.5">
            <Sparkles size={14} className="text-brand" />
            99.60 avg. tutor ATAR
          </span>
          <span className="flex items-center gap-1.5">
            <Sparkles size={14} className="text-brand" />
            80,000+ study hours
          </span>
          <span className="flex items-center gap-1.5">
            <Sparkles size={14} className="text-brand" />
            98% satisfaction
          </span>
        </div>

        {/* Auth status or Sign In button */}
        {auth.role !== "none" ? (
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-2 text-sm">
              <Sparkles size={14} className="text-brand" />
              <span className="text-slate-400">You're signed in as</span>
              <span className="px-2.5 py-1 rounded-full bg-brand/20 text-brand font-medium capitalize text-xs">
                {auth.role}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={handleGoToPortal}
                className="flex items-center gap-2 px-6 py-3 rounded-xl bg-brand hover:bg-brand-dark text-white font-semibold transition-all hover:shadow-lg hover:shadow-brand/25 active:scale-[0.98]"
              >
                Go to Portal <ArrowRight size={18} />
              </button>
              <button
                onClick={() => { logout(); navigate("/"); }}
                className="px-4 py-3 rounded-xl text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all text-sm font-medium"
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={handleSignIn}
            className="group flex items-center gap-3 px-8 py-4 rounded-xl bg-brand hover:bg-brand-dark text-white font-semibold text-lg transition-all hover:shadow-xl hover:shadow-brand/25 active:scale-[0.98]"
          >
            Sign In to Portal
            <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
          </button>
        )}

        {/* Footer */}
        <p className="text-slate-600 text-xs mt-12">
          © {new Date().getFullYear()} Catering Education · Queensland, Australia
        </p>
      </div>
    </div>
  );
}
