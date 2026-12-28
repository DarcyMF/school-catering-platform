import type { CateringRequest, MealRating, MealRequest, WeeklyMenuConfig } from "../types";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8001";

interface AutoFillResult {
  students: any[];
  schools: any[];
  sessions: any[];
  caterers: any[];
  menu_items: any[];
  managers: any[];
  exclusions: any[];
  absences: any[];
}

export async function autoFillText(text: string): Promise<AutoFillResult> {
  const res = await fetch(`${API_BASE}/api/auto-fill`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, source: "manual" }),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => "Unknown error");
    throw new Error(`Auto-fill failed: ${err}`);
  }
  return res.json();
}

export async function checkCateringEmails(): Promise<{ emails_found: number; extracted_data: any; error: string }> {
  const res = await fetch(`${API_BASE}/api/emails/check`);
  return res.json();
}

export async function healthCheck(): Promise<{ status: string; anthropic_key_set: boolean }> {
  const res = await fetch(`${API_BASE}/api/health`);
  return res.json();
}


export async function fetchCateringEmails(): Promise<{requests: any[]}> {
  const res = await fetch(`${API_BASE}/api/emails/fetch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "fetch", source: "email" }),
  });
  return res.json();
}

export async function fetchCateringRequests(): Promise<{requests: CateringRequest[]}> {
  const res = await fetch(`${API_BASE}/api/catering-requests`);
  if (!res.ok) {
    const err = await res.text().catch(() => "Unknown error");
    throw new Error(`Failed to fetch catering requests: ${err}`);
  }
  return res.json();
}

export async function acceptCateringRequest(requestId: string): Promise<CateringRequest> {
  const res = await fetch(`${API_BASE}/api/catering-requests/${requestId}/accept`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  if (!res.ok) {
    const err = await res.text().catch(() => "Unknown error");
    throw new Error(`Failed to accept request: ${err}`);
  }
  return res.json();
}

export async function updateCateringRequestStatus(requestId: string, status: CateringRequest["status"]): Promise<CateringRequest> {
  const res = await fetch(`${API_BASE}/api/catering-requests/${requestId}?status=${status}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
  });
  if (!res.ok) {
    const err = await res.text().catch(() => "Unknown error");
    throw new Error(`Failed to update request status: ${err}`);
  }
  return res.json();
}

export async function getMealRatings(): Promise<{ ratings: MealRating[] }> {
  const res = await fetch(`${API_BASE}/api/meal-ratings`);
  if (!res.ok) {
    const err = await res.text().catch(() => "Unknown error");
    throw new Error(`Failed to fetch meal ratings: ${err}`);
  }
  return res.json();
}

export async function addMealRating(data: Omit<MealRating, "id" | "createdAt">): Promise<MealRating> {
  const res = await fetch(`${API_BASE}/api/meal-ratings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => "Unknown error");
    throw new Error(`Failed to add meal rating: ${err}`);
  }
  return res.json();
}

export async function getMealRequests(): Promise<{ requests: MealRequest[] }> {
  const res = await fetch(`${API_BASE}/api/meal-requests`);
  if (!res.ok) {
    const err = await res.text().catch(() => "Unknown error");
    throw new Error(`Failed to fetch meal requests: ${err}`);
  }
  return res.json();
}

export async function addMealRequest(data: Omit<MealRequest, "id" | "createdAt">): Promise<MealRequest> {
  const res = await fetch(`${API_BASE}/api/meal-requests`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => "Unknown error");
    throw new Error(`Failed to add meal request: ${err}`);
  }
  return res.json();
}

export async function updateMealRequestStatus(requestId: string, status: MealRequest["status"]): Promise<MealRequest> {
  const res = await fetch(`${API_BASE}/api/meal-requests/${requestId}?status=${status}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
  });
  if (!res.ok) {
    const err = await res.text().catch(() => "Unknown error");
    throw new Error(`Failed to update meal request status: ${err}`);
  }
  return res.json();
}

export async function getWeeklyMenuConfigs(params?: { sessionId?: string; weekStartDate?: string }): Promise<{ configs: WeeklyMenuConfig[] }> {
  const qs = new URLSearchParams();
  if (params?.sessionId) qs.set("session_id", params.sessionId);
  if (params?.weekStartDate) qs.set("week_start_date", params.weekStartDate);
  const res = await fetch(`${API_BASE}/api/weekly-menu-configs?${qs}`);
  if (!res.ok) throw new Error("Failed to fetch weekly menu configs");
  return res.json();
}

export async function createWeeklyMenuConfig(data: Omit<WeeklyMenuConfig, "id" | "createdAt" | "updatedAt">): Promise<WeeklyMenuConfig> {
  const res = await fetch(`${API_BASE}/api/weekly-menu-configs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: data.sessionId,
      week_start_date: data.weekStartDate,
      available_item_ids: data.availableItemIds,
      status: data.status,
      lock_deadline: data.lockDeadline ?? null,
      send_time_override: data.sendTimeOverride ?? null,
      created_by: data.createdBy ?? null,
    }),
  });
  if (!res.ok) throw new Error("Failed to create weekly menu config");
  return res.json();
}

export async function updateWeeklyMenuConfig(id: string, data: Partial<WeeklyMenuConfig>): Promise<WeeklyMenuConfig> {
  const res = await fetch(`${API_BASE}/api/weekly-menu-configs/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(data.availableItemIds !== undefined && { availableItemIds: data.availableItemIds }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.lockDeadline !== undefined && { lockDeadline: data.lockDeadline }),
      ...(data.sendTimeOverride !== undefined && { sendTimeOverride: data.sendTimeOverride }),
    }),
  });
  if (!res.ok) throw new Error("Failed to update weekly menu config");
  return res.json();
}

export async function deleteWeeklyMenuConfig(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/weekly-menu-configs/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error("Failed to delete weekly menu config");
}
