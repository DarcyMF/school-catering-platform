import { useState, useCallback } from "react";

const API_BASE = "http://localhost:8001";
const STORAGE_KEY = "catering_ai_settings";

export interface AISettings {
  apiKey: string;
  model: "claude-haiku-4-5-20251001" | "claude-sonnet-4-6";
  reviewOrders: boolean;
  suggestCaterers: boolean;
}

const DEFAULT: AISettings = {
  apiKey: "",
  model: "claude-haiku-4-5-20251001",
  reviewOrders: true,
  suggestCaterers: true,
};

function load(): AISettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT, ...JSON.parse(raw) } : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export interface OrderReview {
  summary: string | null;
  issues: string[];
  ok: boolean;
}

export interface CatererSuggestion {
  caterer_id: string | null;
  caterer_name: string;
  reason: string;
  ai: boolean;
}

export function useAI() {
  const [settings, setSettingsState] = useState<AISettings>(load);

  const hasKey = settings.apiKey.trim().startsWith("sk-ant-");

  const save = useCallback((updates: Partial<AISettings>) => {
    const next = { ...settings, ...updates };
    setSettingsState(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    // Push key to backend runtime so server-side calls also use it
    if (updates.apiKey !== undefined) {
      fetch(`${API_BASE}/api/settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anthropic_api_key: updates.apiKey }),
      }).catch(() => {});
    }
  }, [settings]);

  const testKey = useCallback(async (key?: string): Promise<{ valid: boolean; error?: string }> => {
    try {
      const res = await fetch(`${API_BASE}/api/ai/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: key ?? settings.apiKey }),
      });
      return await res.json();
    } catch {
      return { valid: false, error: "Could not reach backend" };
    }
  }, [settings.apiKey]);

  const reviewOrder = useCallback(async (data: {
    school_name: string;
    caterer_name: string;
    day: string;
    student_count: number;
    items: Record<string, number>;
    dietary_notes: Record<string, number>;
  }): Promise<OrderReview> => {
    if (!hasKey || !settings.reviewOrders) return { summary: null, issues: [], ok: true };
    try {
      const res = await fetch(`${API_BASE}/api/ai/review-order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return await res.json();
    } catch {
      return { summary: null, issues: [], ok: true };
    }
  }, [hasKey, settings.reviewOrders]);

  const suggestCaterer = useCallback(async (sessionId: string): Promise<CatererSuggestion | null> => {
    if (!settings.suggestCaterers) return null;
    try {
      const res = await fetch(`${API_BASE}/api/ai/suggest-caterer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId }),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }, [settings.suggestCaterers]);

  return { settings, hasKey, save, testKey, reviewOrder, suggestCaterer };
}
