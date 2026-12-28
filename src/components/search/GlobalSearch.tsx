import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../../context/AppContext";
import { Search, Command, School, GraduationCap, User, ChefHat, UserCircle, ArrowRight, X } from "lucide-react";

export default function GlobalSearch() {
  const { searchQuery, setSearchQuery, searchResults, searchOpen, setSearchOpen } = useApp();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => inputRef.current?.focus(), 50);
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setSearchQuery("");
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [setSearchOpen, setSearchQuery]);

  const handleSelect = useCallback((result: typeof searchResults[0]) => {
    setSearchOpen(false);
    setSearchQuery("");
    const pathMap: Record<string, string> = {
      school: `/schools/${result.id}`,
      session: `/session/${result.id}`,
      student: `/students/${result.id}`,
      caterer: `/caterers/${result.id}`,
      manager: `/schools/${result.id}`,
    };
    navigate(pathMap[result.type] ?? "/");
  }, [navigate, setSearchOpen, setSearchQuery]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [searchResults]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSelectedIndex(i => Math.min(i + 1, searchResults.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setSelectedIndex(i => Math.max(i - 1, 0)); }
    if (e.key === "Enter" && searchResults[selectedIndex]) { handleSelect(searchResults[selectedIndex]); }
  };

  const typeIcons: Record<string, typeof School> = {
    school: School, session: GraduationCap, student: User, caterer: ChefHat, manager: UserCircle,
  };

  return (
    <>
      {/* Search trigger */}
      <button onClick={() => { setSearchOpen(true); setTimeout(() => inputRef.current?.focus(), 50); }}
        className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-sm text-slate-400 transition-colors w-full max-w-md">
        <Search size={16} />
        <span className="flex-1 text-left">Search schools, sessions, students...</span>
        <kbd className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 bg-white rounded border text-[10px] text-slate-400 font-mono">
          <Command size={10} />K
        </kbd>
      </button>

      {/* Overlay */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh]" onClick={() => { setSearchOpen(false); setSearchQuery(""); }}>
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => { setSearchOpen(false); setSearchQuery(""); }} />
          <div className="relative w-full max-w-xl mx-4 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-scale-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100">
              <Search size={18} className="text-slate-400" />
              <input ref={inputRef} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onKeyDown={handleKeyDown}
                placeholder="Search schools, sessions, students, caterers..."
                className="flex-1 text-base outline-none bg-transparent placeholder:text-slate-400" autoFocus />
              {searchQuery && <button onClick={() => setSearchQuery("")} className="p-1 rounded hover:bg-slate-100 text-slate-400"><X size={16} /></button>}
              <kbd className="hidden sm:inline-flex px-1.5 py-0.5 bg-slate-100 rounded text-[10px] text-slate-400 font-mono">ESC</kbd>
            </div>
            <div className="max-h-80 overflow-y-auto">
              {searchResults.length > 0 ? (
                <div className="p-2">
                  <p className="px-3 py-1.5 text-[11px] text-slate-400 uppercase tracking-wider font-medium">Results</p>
                  {searchResults.map((result, i) => {
                    const Icon = typeIcons[result.type];
                    return (
                      <button key={`${result.type}-${result.id}`} onClick={() => handleSelect(result)}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors ${i === selectedIndex ? "bg-brand-light text-brand-dark" : "hover:bg-slate-50"}`}>
                        <Icon size={16} className={i === selectedIndex ? "text-brand" : "text-slate-400"} />
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-medium truncate ${i === selectedIndex ? "text-brand-dark" : "text-slate-800"}`}>{result.label}</p>
                          <p className="text-xs text-slate-400 truncate">{result.subtitle}</p>
                        </div>
                        <ArrowRight size={14} className="text-slate-300" />
                      </button>
                    );
                  })}
                </div>
              ) : searchQuery ? (
                <div className="px-4 py-8 text-center text-sm text-slate-400">No results found</div>
              ) : null}
              <div className="px-4 py-2.5 border-t border-slate-100 flex items-center gap-4 text-[11px] text-slate-400">
                <span><kbd className="px-1 bg-slate-100 rounded text-[10px] font-mono">↑↓</kbd> Navigate</span>
                <span><kbd className="px-1 bg-slate-100 rounded text-[10px] font-mono">↵</kbd> Open</span>
                <span><kbd className="px-1 bg-slate-100 rounded text-[10px] font-mono">ESC</kbd> Close</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
