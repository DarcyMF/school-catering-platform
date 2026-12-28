import { Search } from "lucide-react";

interface SearchBarProps {
  query: string;
  onQueryChange: (q: string) => void;
  placeholder?: string;
  resultCount?: number;
  totalCount?: number;
}

export default function SearchBar({ query, onQueryChange, placeholder = "Search...", resultCount, totalCount }: SearchBarProps) {
  return (
    <div className="relative">
      <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        type="text"
        value={query}
        onChange={e => onQueryChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-transparent bg-white"
      />
      {resultCount !== undefined && totalCount !== undefined && query && (
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
          {resultCount} of {totalCount}
        </span>
      )}
    </div>
  );
}
