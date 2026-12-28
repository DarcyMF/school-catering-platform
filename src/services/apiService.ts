import type { DeliveryIssues } from "../types";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8001";

export class ApiError extends Error {
  status: number;
  detail: unknown;
  constructor(message: string, status: number, detail: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

async function fetchApi<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    headers: {
      "Content-Type": "application/json",
    },
    ...options,
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({ detail: "Unknown error" }));
    const detail = body.detail ?? body;
    const message = typeof detail === "string" ? detail : (detail?.message ?? `HTTP ${response.status}`);
    throw new ApiError(message, response.status, detail);
  }

  return response.json();
}

export interface School {
  id: string;
  name: string;
  address?: string;
  suburb?: string;
  campus?: string;
  is_active?: boolean;
  latitude?: number;
  longitude?: number;
  formattedAddress?: string;
  placeId?: string;
}

export interface Student {
  id: string;
  name: string;
  school_id: string;
  school?: string;
  year_level: number;
  dietary_restrictions: string[];
  opted_out_of_catering?: boolean;
  taste_preferences: string[];
  notes?: string;
  parent_name?: string;
  parent_email?: string;
  parent_phone?: string;
  is_active?: boolean;
  sessions?: { id: string; day_of_week: string }[];
}

export interface Caterer {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  contact_person?: string;
  address?: string;
  notes?: string;
  quality_rating: number;
  cost_per_item?: number;
  delivery_cost?: number;
  minimum_order_quantity?: number;
  menu_items: MenuItem[];
}

export interface MenuItem {
  id: string;
  caterer_id?: string;
  name: string;
  description?: string;
  dietary_tags: string[];
  contains: string[];
  estimated_cost: number;
  available: boolean;
}

export interface Session {
  id: string;
  school_id: string;
  school?: string;
  caterer_id?: string;
  caterer?: string;
  day_of_week: string;
  start_time?: string;
  end_time?: string;
  dinner_break_time?: string;
  delivery_time?: string;
  delivery_instructions?: string;
  building?: string;
  room?: string;
  manager_id?: string;
  student_count?: number;
}

export interface OrderItem {
  id: string;
  menu_item_id: string;
  menu_item_name?: string;
  student_id: string;
  student_name?: string;
  quantity: number;
  unit_price: number;
  dietary_tags: string[];
  notes?: string;
}

export interface Order {
  id: string;
  session_id: string;
  session?: string;
  caterer_id: string;
  caterer?: string;
  week_start_date: string;
  status: "draft" | "generated" | "sent" | "confirmed" | "preparing" | "out_for_delivery" | "arrived" | "delivered" | "completed" | "cancelled";
  delivery_notes?: string;
  delivery_issues?: Partial<DeliveryIssues>;
  manager_notes?: string;
  arrived_at?: string | null;
  total_meals: number;
  total_cost: number;
  created_at: string;
  items: OrderItem[];
}

export const api = {
  // Schools
  getSchools: () => fetchApi<School[]>("/api/schools"),
  createSchool: (data: Partial<School>) => 
    fetchApi<School>("/api/schools", { method: "POST", body: JSON.stringify(data) }),

  // Students
  getStudents: () => fetchApi<Student[]>("/api/students"),
  createStudent: (data: Partial<Student> & { session_ids?: string[] }) => 
    fetchApi<Student>("/api/students", { method: "POST", body: JSON.stringify(data) }),

  // Operational context
  getOnsiteManagers: () => fetchApi<any[]>("/api/onsite-managers"),
  getExclusions: () => fetchApi<any[]>("/api/exclusions"),
  getAbsences: () => fetchApi<any[]>("/api/absences"),
  addAbsence: (data: any) =>
    fetchApi<any>("/api/absences", { method: "POST", body: JSON.stringify(data) }),
  removeAbsence: (id: string) =>
    fetchApi<any>(`/api/absences/${id}`, { method: "DELETE" }),

  // Caterers
  getCaterers: () => fetchApi<Caterer[]>("/api/caterers"),
  createCaterer: (data: Partial<Caterer>) => 
    fetchApi<Caterer>("/api/caterers", { method: "POST", body: JSON.stringify(data) }),
  createMenuItem: (data: any) =>
    fetchApi<MenuItem>("/api/menu-items", { method: "POST", body: JSON.stringify(data) }),
  updateMenuItem: (id: string, data: any) =>
    fetchApi<MenuItem>(`/api/menu-items/${id}`, { method: "PATCH", body: JSON.stringify(data) }),

  // Sessions
  getSessions: () => fetchApi<Session[]>("/api/sessions"),
  createSession: (data: Partial<Session>) => 
    fetchApi<Session>("/api/sessions", { method: "POST", body: JSON.stringify(data) }),
  updateSession: (id: string, data: Partial<Session>) =>
    fetchApi<{ id: string; status: string }>(`/api/sessions/${id}`, { method: "PATCH", body: JSON.stringify(data) }),

  // Orders
  getOrders: () => fetchApi<Order[]>("/api/orders"),
  generateOrder: (sessionId: string, weekStartDate: string) => 
    fetchApi<Order>("/api/orders/generate", { 
      method: "POST", 
      body: JSON.stringify({ session_id: sessionId, week_start_date: weekStartDate }) 
    }),
  updateOrderStatus: (orderId: string, status: Order["status"]) => 
    fetchApi<{ id: string; status: string }>(`/api/orders/${orderId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    }),

  requestCaterer: (sessionId: string, data: { catererEmail: string; catererName?: string }) =>
    fetchApi<any>(`/api/sessions/${sessionId}/request-caterer`, {
      method: "POST",
      body: JSON.stringify(data)
    }),

  // Chat/AutoFill
  chat: (text: string) => 
    fetchApi<{ response: string; done: boolean; data?: any }>("/api/chat", {
      method: "POST",
      body: JSON.stringify({ text })
    }),

  // Catering Requests
  getCateringRequests: () => fetchApi<{ requests: any[] }>("/api/catering-requests"),
  acceptCateringRequest: (requestId: string) => 
    fetchApi<any>(`/api/catering-requests/${requestId}/accept`, { method: "POST" }),

  // Geocoding
  geocodeSchool: (schoolId: string) =>
    fetchApi<{ success: boolean; schoolId?: string; latitude?: number; longitude?: number; formattedAddress?: string; placeId?: string; error?: string }>(`/api/schools/${schoolId}/geocode`, { method: "POST" }),
  geocodeAllSchools: () =>
    fetchApi<{ success: string[]; failed: string[] }>("/api/schools/geocode-all", { method: "POST" }),

  // Meal Ratings
  getMealRatings: (studentId?: string) =>
    fetchApi<{ ratings: any[] }>(`/api/meal-ratings${studentId ? `?student_id=${studentId}` : ""}`),
  addMealRating: (data: any) =>
    fetchApi<any>("/api/meal-ratings", { method: "POST", body: JSON.stringify(data) }),

  // Meal Requests
  getMealRequests: (studentId?: string) =>
    fetchApi<{ requests: any[] }>(`/api/meal-requests${studentId ? `?student_id=${studentId}` : ""}`),
  addMealRequest: (data: any) =>
    fetchApi<any>("/api/meal-requests", { method: "POST", body: JSON.stringify(data) }),
  updateMealRequestStatus: (requestId: string, status: string) =>
    fetchApi<any>(`/api/meal-requests/${requestId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    }),

  getSessionMenu: (sessionId: string) =>
    fetchApi<{ sessionId: string; catererId: string; catererName: string | null; menuItems: any[] }>(`/api/sessions/${sessionId}/menu`),
  getStudentSessions: (studentId: string) =>
    fetchApi<{ studentId: string; studentName: string; sessions: any[] }>(`/api/students/${studentId}/sessions`),
  getStudentWeekStatus: (studentId: string) =>
    fetchApi<{ status: string; message: string; sessionDate: string | null; sessionId: string | null; reason: string | null }>(`/api/students/${studentId}/week-status`),
  getStudentAvailableMeals: (studentId: string, weekStartDate: string) =>
    fetchApi<{ studentId: string; meals: any[] }>(`/api/students/${studentId}/available-meals?week_start_date=${weekStartDate}`),

  getEmailTemplates: () => fetchApi<{ templates: any[] }>("/api/email-templates"),
  createEmailTemplate: (data: any) =>
    fetchApi<any>("/api/email-templates", { method: "POST", body: JSON.stringify(data) }),
  updateEmailTemplate: (id: string, data: any) =>
    fetchApi<any>(`/api/email-templates/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteEmailTemplate: (id: string) =>
    fetchApi<any>(`/api/email-templates/${id}`, { method: "DELETE" }),
  seedEmailTemplates: () =>
    fetchApi<any>("/api/email-templates/seed-defaults", { method: "POST" }),

  getCatererPipeline: () => fetchApi<any>("/api/caterer-pipeline"),
  bulkCatererOutreach: (data: any) =>
    fetchApi<any>("/api/caterer-outreach/bulk", { method: "POST", body: JSON.stringify(data) }),
  sendCatererOutreach: (requestId: string, data?: any) =>
    fetchApi<any>(`/api/caterer-requests/${requestId}/send-outreach`, { method: "POST", body: JSON.stringify(data || {}) }),

  getCatererRequests: (status?: string) =>
    fetchApi<{ requests: any[] }>(`/api/caterer-requests${status ? `?status=${status}` : ""}`),
  getCatererRequest: (id: string) => fetchApi<any>(`/api/caterer-requests/${id}`),
  approveCatererRequest: (id: string, data?: any) =>
    fetchApi<any>(`/api/caterer-requests/${id}/approve`, { method: "POST", body: JSON.stringify(data || {}) }),
  rejectCatererRequest: (id: string, data?: any) =>
    fetchApi<any>(`/api/caterer-requests/${id}/reject`, { method: "POST", body: JSON.stringify(data || {}) }),
  requestCatererInfo: (id: string, data?: any) =>
    fetchApi<any>(`/api/caterer-requests/${id}/request-info`, { method: "POST", body: JSON.stringify(data || {}) }),
  updateCatererRequest: (id: string, data: any) =>
    fetchApi<any>(`/api/caterer-requests/${id}`, { method: "PUT", body: JSON.stringify(data) }),

  getIncomingEmails: (status?: string) =>
    fetchApi<{ emails: any[] }>(`/api/incoming-emails${status ? `?status=${status}` : ""}`),
  createIncomingEmail: (data: any) =>
    fetchApi<any>("/api/incoming-emails", { method: "POST", body: JSON.stringify(data) }),
  processIncomingEmail: (id: string) =>
    fetchApi<any>(`/api/incoming-emails/${id}/process`, { method: "POST" }),
};

export default api;
