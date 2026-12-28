import { useState, useMemo, useEffect } from "react";

export function useSearch<T>(data: T[], fields: (keyof T)[], storageKey?: string) {
  const [query, setQuery] = useState(() => {
    if (!storageKey) return "";
    try {
      return localStorage.getItem(storageKey) ?? "";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, query);
    } catch {}
  }, [query, storageKey]);

  const filtered = useMemo(() => {
    if (!query.trim()) return data;
    const lower = query.toLowerCase();
    return data.filter(item =>
      fields.some(field => {
        const val = item[field];
        if (typeof val === "string") return val.toLowerCase().includes(lower);
        if (Array.isArray(val)) return val.some(v => String(v).toLowerCase().includes(lower));
        return String(val ?? "").toLowerCase().includes(lower);
      })
    );
  }, [data, query, fields]);

  return { query, setQuery, filtered, totalCount: data.length, resultCount: filtered.length };
}
