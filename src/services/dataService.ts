import type {
  Student, Session, Caterer, School, OnsiteManager, Exclusion, Absence,
  Order, MenuItem, MealRating, MealRequest, WeeklyMenuConfig
} from "../types";
import api, { ApiError, type Order as ApiOrder } from "./apiService";
import {
  getWeeklyMenuConfigs as apiGetWeeklyMenuConfigs,
  createWeeklyMenuConfig as apiCreateWeeklyMenuConfig,
  updateWeeklyMenuConfig as apiUpdateWeeklyMenuConfig,
  deleteWeeklyMenuConfig as apiDeleteWeeklyMenuConfig,
} from "./api";

export type CreateStudentInput = Omit<Student, "id">;
export type CreateSessionInput = Omit<Session, "id">;
export type CreateCatererInput = Omit<Caterer, "id" | "menuItems">;
export type CreateExclusionInput = Omit<Exclusion, "id">;
export type CreateAbsenceInput = Omit<Absence, "id">;
export type CreateMenuItemInput = Omit<MenuItem, "id">;

export interface DataService {
  getStudents(): Promise<Student[]>
  getSessions(): Promise<Session[]>
  getCaterers(): Promise<Caterer[]>
  getSchools(): Promise<School[]>
  getOnsiteManagers(): Promise<OnsiteManager[]>
  getExclusions(): Promise<Exclusion[]>
  getAbsences(): Promise<Absence[]>
  getOrders(): Promise<Order[]>
  getMenuItems(): Promise<MenuItem[]>

  addStudent(data: CreateStudentInput): Promise<Student>
  updateStudent(id: string, data: Partial<Student>): Promise<Student>
  archiveStudent(id: string): Promise<void>
  restoreStudent(id: string): Promise<void>

  addSession(data: CreateSessionInput): Promise<Session>
  updateSession(id: string, data: Partial<Session>): Promise<Session>
  archiveSession(id: string): Promise<void>
  restoreSession(id: string): Promise<void>

  addSchool(data: Omit<School, "id">): Promise<School>
  updateSchool(id: string, data: Partial<School>): Promise<School>
  archiveSchool(id: string): Promise<void>
  restoreSchool(id: string): Promise<void>
  geocodeSchool(schoolId: string): Promise<{ success: boolean; latitude?: number; longitude?: number; formattedAddress?: string; error?: string }>
  geocodeAllSchools(): Promise<{ success: string[]; failed: string[] }>

  addCaterer(data: CreateCatererInput): Promise<Caterer>
  updateCaterer(id: string, data: Partial<Caterer>): Promise<Caterer>
  archiveCaterer(id: string): Promise<void>
  restoreCaterer(id: string): Promise<void>

  addMenuItem(data: CreateMenuItemInput): Promise<MenuItem>
  updateMenuItem(id: string, data: Partial<MenuItem>): Promise<MenuItem>
  archiveMenuItem(id: string): Promise<void>
  restoreMenuItem(id: string): Promise<void>

  addOnsiteManager(data: Omit<OnsiteManager, "id">): Promise<OnsiteManager>
  updateOnsiteManager(id: string, data: Partial<OnsiteManager>): Promise<OnsiteManager>
  archiveOnsiteManager(id: string): Promise<void>
  restoreOnsiteManager(id: string): Promise<void>

  moveStudent(studentId: string, newSchoolId: string, newSessionIds: string[]): Promise<Student>

  addExclusion(data: CreateExclusionInput): Promise<Exclusion>
  addAbsence(data: CreateAbsenceInput): Promise<Absence>
  removeAbsence(id: string): Promise<void>

  createOrder(sessionId: string, catererId: string, weekStartDate: string): Promise<Order>
  updateOrderStatus(orderId: string, status: Order["status"]): Promise<void>
  requestCaterer(sessionId: string, data: { catererEmail: string; catererName?: string }): Promise<any>

  getCateringRequests(): Promise<import("../types").CateringRequest[]>
  addCateringRequest(data: Omit<import("../types").CateringRequest, "id">): Promise<import("../types").CateringRequest>
  updateCateringRequestStatus(id: string, status: import("../types").CateringRequest["status"]): Promise<import("../types").CateringRequest>
  acceptCateringRequest(id: string): Promise<import("../types").CateringRequest>

  getMealRatings(): Promise<MealRating[]>
  addMealRating(data: Omit<MealRating, "id" | "createdAt">): Promise<MealRating>

  getMealRequests(): Promise<MealRequest[]>
  addMealRequest(data: Omit<MealRequest, "id" | "createdAt">): Promise<MealRequest>
  updateMealRequestStatus(id: string, status: MealRequest["status"]): Promise<MealRequest>

  getWeeklyMenuConfigs(params?: { sessionId?: string; weekStartDate?: string }): Promise<WeeklyMenuConfig[]>
  createWeeklyMenuConfig(data: Omit<WeeklyMenuConfig, "id" | "createdAt" | "updatedAt">): Promise<WeeklyMenuConfig>
  updateWeeklyMenuConfig(id: string, data: Partial<WeeklyMenuConfig>): Promise<WeeklyMenuConfig>
  deleteWeeklyMenuConfig(id: string): Promise<void>

  getSessionMenu(sessionId: string): Promise<{ sessionId: string; catererId: string; catererName: string | null; menuItems: any[] }>
  getStudentSessions(studentId: string): Promise<{ studentId: string; studentName: string; sessions: any[] }>
  getStudentWeekStatus(studentId: string): Promise<{ status: string; message: string; sessionDate: string | null; sessionId: string | null; reason: string | null }>
  getStudentAvailableMeals(studentId: string, weekStartDate: string): Promise<{ studentId: string; meals: any[] }>
}

const apiDataService: DataService = {
  async getStudents() {
    const apiStudents = await api.getStudents();
    return apiStudents.map(s => ({
      id: s.id,
      name: s.name,
      school: s.school_id || s.school || "",
      yearLevel: s.year_level || 7,
      dietaryRestrictions: (s.dietary_restrictions || []) as import("../types").DietaryRestriction[],
      optedOutOfCatering: Boolean(s.opted_out_of_catering),
      tastePreferences: s.taste_preferences || [],
      notes: s.notes || "",
      enrolledSessionIds: s.sessions?.map(e => e.id) || [],
      archived: s.is_active === false
    }));
  },

  async getSessions() {
    const apiSessions = await api.getSessions();
    return apiSessions.map(s => ({
      id: s.id,
      school: s.school_id || s.school || "",
      dayOfWeek: s.day_of_week as import("../types").DayOfWeek,
      startTime: s.start_time || "",
      endTime: s.end_time || "",
      dinnerBreakTime: s.dinner_break_time || "16:15",
      deliveryTime: s.delivery_time || "",
      deliveryInstructions: s.delivery_instructions || "",
      building: s.building || "",
      room: s.room || "",
      catererId: s.caterer_id || "",
      onsiteManagerId: s.manager_id || "",
      term: "",
      weekPattern: "",
      status: "active" as const,
      archived: false
    }));
  },

  async getCaterers() {
    const apiCaterers = await api.getCaterers();
    return apiCaterers.map(c => ({
      id: c.id,
      name: c.name,
      email: c.email || "",
      phone: c.phone || "",
      contactPerson: c.contact_person || "",
      address: c.address || "",
      notes: c.notes || "",
      qualityRating: c.quality_rating ?? 0,
      costPerItem: c.cost_per_item || 0,
      deliveryCost: c.delivery_cost || 0,
      minimumOrderQuantity: c.minimum_order_quantity || 0,
      menuItems: (c.menu_items || []).map((m: import("../services/apiService").MenuItem) => ({
        id: m.id,
        catererId: c.id,
        name: m.name,
        description: m.description || "",
        dietaryTags: (m.dietary_tags || []) as import("../types").DietaryRestriction[],
        contains: m.contains || [],
        estimatedCost: m.estimated_cost || 10,
        available: m.available
      })),
      assignedSessionIds: [] as string[],
      archived: false
    }));
  },

  async getSchools() {
    const schools = await api.getSchools();
    return schools.map(s => ({
      id: s.id,
      name: s.name,
      address: s.address || "",
      suburb: s.suburb || "",
      campus: s.campus || "",
      latitude: s.latitude,
      longitude: s.longitude,
      formattedAddress: s.formattedAddress || "",
      placeId: s.placeId || "",
      archived: false
    }));
  },

  async geocodeSchool(schoolId: string): Promise<{ success: boolean; latitude?: number; longitude?: number; formattedAddress?: string; error?: string }> {
    const result = await api.geocodeSchool(schoolId);
    return result;
  },

  async geocodeAllSchools(): Promise<{ success: string[]; failed: string[] }> {
    const result = await api.geocodeAllSchools();
    return result;
  },

  async getOnsiteManagers() {
    const managers = await api.getOnsiteManagers();
    return managers.map(m => ({
      id: m.id,
      name: m.name,
      phone: m.phone || "",
      email: m.email || "",
      schoolId: m.schoolId || m.school_id || "",
      defaultDayOfWeek: (m.defaultDayOfWeek || m.default_day_of_week || "Monday") as import("../types").DayOfWeek,
      notes: m.notes || "",
      archived: m.archived || false,
    }));
  },

  async getExclusions() {
    const exclusions = await api.getExclusions();
    return exclusions.map(e => ({
      id: e.id,
      studentId: e.studentId || e.student_id || "",
      menuItemId: e.menuItemId || e.menu_item_id || undefined,
      ingredient: e.ingredient || undefined,
      reason: e.reason || "",
      severity: e.severity || "must-avoid",
    }));
  },

  async getAbsences() {
    const absences = await api.getAbsences();
    return absences.map(a => ({
      id: a.id,
      studentId: a.studentId || a.student_id,
      sessionId: a.sessionId || a.session_id,
      date: a.date || "",
      reason: a.reason || "",
      confirmed: a.confirmed !== false,
    }));
  },

  async getOrders() {
    const apiOrders = await api.getOrders();
    return apiOrders.map(o => ({
      id: o.id,
      sessionId: o.session_id,
      catererId: o.caterer_id,
      weekStartDate: o.week_start_date,
      status: o.status,
      createdAt: o.created_at,
      deliveryNotes: o.delivery_notes || "",
      totalMeals: o.total_meals,
      deliveryIssues: o.delivery_issues && typeof o.delivery_issues === "object" && !Array.isArray(o.delivery_issues)
        ? o.delivery_issues as import("../types").DeliveryIssues
        : undefined,
      managerNotes: o.manager_notes || undefined,
      arrivedAt: o.arrived_at || undefined,
      items: (o.items || []).map(item => ({
        menuItemId: item.menu_item_id,
        menuItemName: item.menu_item_name || "",
        quantity: item.quantity,
        assignedStudentIds: item.student_id ? [item.student_id] : []
      }))
    }));
  },

  async getMenuItems() {
    const caterers = await api.getCaterers();
    return caterers.flatMap(c => 
      (c.menu_items || []).map(m => ({
        id: m.id,
        catererId: c.id,
        name: m.name,
        description: m.description || "",
        dietaryTags: (m.dietary_tags || []) as import("../types").DietaryRestriction[],
        contains: m.contains || [],
        estimatedCost: m.estimated_cost || 10,
        available: m.available
      }))
    );
  },

  async addStudent(data) {
    const result = await api.createStudent({
      name: data.name,
      school_id: data.school,
      year_level: data.yearLevel,
      dietary_restrictions: data.dietaryRestrictions,
      opted_out_of_catering: data.optedOutOfCatering ?? false,
      taste_preferences: data.tastePreferences,
      notes: data.notes,
      session_ids: data.enrolledSessionIds
    });
    return {
      id: result.id,
      name: result.name,
      school: result.school || "",
      yearLevel: result.year_level || 7,
      dietaryRestrictions: (result.dietary_restrictions || []) as import("../types").DietaryRestriction[],
      optedOutOfCatering: Boolean(result.opted_out_of_catering),
      tastePreferences: result.taste_preferences || [],
      notes: result.notes || "",
      enrolledSessionIds: result.sessions?.map(s => s.id) || [],
      archived: false
    };
  },

  async updateStudent(id, data) {
    const API_BASE = "http://localhost:8001";
    const res = await fetch(`${API_BASE}/api/students/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: data.name,
        year_level: data.yearLevel,
        dietary_restrictions: data.dietaryRestrictions,
        opted_out_of_catering: data.optedOutOfCatering,
        taste_preferences: data.tastePreferences,
        notes: data.notes,
      }),
    });
    const result = await res.json();
    return { ...data, id, optedOutOfCatering: Boolean(result.opted_out_of_catering) } as import("../types").Student;
  },

  async archiveStudent(_id) {
    return;
  },

  async restoreStudent(_id) {
    return;
  },

  async addSession(data) {
    const result = await api.createSession({
      school_id: data.school,
      day_of_week: data.dayOfWeek,
      start_time: data.startTime,
      end_time: data.endTime,
      dinner_break_time: data.dinnerBreakTime,
      delivery_time: data.deliveryTime,
      delivery_instructions: data.deliveryInstructions,
      building: data.building,
      room: data.room,
      caterer_id: data.catererId,
      manager_id: data.onsiteManagerId
    });
    return {
      id: result.id,
      school: result.school || "",
      dayOfWeek: result.day_of_week as import("../types").DayOfWeek,
      startTime: result.start_time || "",
      endTime: result.end_time || "",
      dinnerBreakTime: result.dinner_break_time || "16:15",
      deliveryTime: result.delivery_time || "",
      deliveryInstructions: result.delivery_instructions || "",
      building: result.building || "",
      room: result.room || "",
      catererId: result.caterer_id || "",
      onsiteManagerId: result.manager_id || "",
      term: "",
      weekPattern: "",
      status: "active",
      archived: false
    };
  },

  async updateSession(id, data) {
    await api.updateSession(id, {
      school_id: data.school,
      day_of_week: data.dayOfWeek,
      start_time: data.startTime,
      end_time: data.endTime,
      dinner_break_time: data.dinnerBreakTime,
      delivery_time: data.deliveryTime,
      delivery_instructions: data.deliveryInstructions,
      building: data.building,
      room: data.room,
      caterer_id: data.catererId,
      manager_id: data.onsiteManagerId,
    } as Partial<import("../services/apiService").Session>);
    return { id, ...data } as Session;
  },

  async archiveSession(_id) {
    return;
  },

  async restoreSession(_id) {
    return;
  },

  async addSchool(data) {
    const result = await api.createSchool(data);
    return {
      id: result.id,
      name: result.name,
      address: result.address || "",
      archived: false
    };
  },

  async updateSchool(_id, data) {
    return data as School;
  },

  async archiveSchool(_id) {
    return;
  },

  async restoreSchool(_id) {
    return;
  },

  async addCaterer(data) {
    const result = await api.createCaterer({
      name: data.name,
      email: data.email,
      phone: data.phone,
      contact_person: data.contactPerson,
      address: data.address,
      notes: data.notes,
      quality_rating: data.qualityRating,
      cost_per_item: data.costPerItem,
      delivery_cost: data.deliveryCost,
      minimum_order_quantity: data.minimumOrderQuantity,
    });
    return {
      id: result.id,
      name: result.name,
      email: result.email || "",
      phone: result.phone || "",
      contactPerson: result.contact_person || "",
      address: result.address || "",
      notes: result.notes || "",
      qualityRating: result.quality_rating ?? 0,
      costPerItem: result.cost_per_item || data.costPerItem || 0,
      deliveryCost: result.delivery_cost || data.deliveryCost || 0,
      minimumOrderQuantity: result.minimum_order_quantity || data.minimumOrderQuantity || 0,
      menuItems: [],
      assignedSessionIds: [],
      archived: false
    };
  },

  async updateCaterer(_id, data) {
    return data as Caterer;
  },

  async archiveCaterer(_id) {
    return;
  },

  async restoreCaterer(_id) {
    return;
  },

  async addMenuItem(data) {
    const item = await api.createMenuItem({
      caterer_id: data.catererId,
      name: data.name,
      description: data.description,
      estimated_cost: data.estimatedCost,
      dietary_tags: data.dietaryTags,
      contains: data.contains,
      available: data.available,
    });
    return {
      id: item.id,
      catererId: item.caterer_id || data.catererId,
      name: item.name,
      description: item.description || "",
      dietaryTags: (item.dietary_tags || []) as import("../types").DietaryRestriction[],
      contains: item.contains || [],
      estimatedCost: item.estimated_cost || 10,
      available: item.available,
    };
  },

  async updateMenuItem(id, data) {
    const item = await api.updateMenuItem(id, {
      name: data.name,
      description: data.description,
      estimated_cost: data.estimatedCost,
      dietary_tags: data.dietaryTags,
      contains: data.contains,
      available: data.available,
    });
    return {
      id: item.id,
      catererId: item.caterer_id || data.catererId || "",
      name: item.name,
      description: item.description || "",
      dietaryTags: (item.dietary_tags || []) as import("../types").DietaryRestriction[],
      contains: item.contains || [],
      estimatedCost: item.estimated_cost || 10,
      available: item.available,
    };
  },

  async archiveMenuItem(_id) {
    return;
  },

  async restoreMenuItem(_id) {
    return;
  },

  async addOnsiteManager(data) {
    return data as OnsiteManager;
  },

  async updateOnsiteManager(_id, data) {
    return data as OnsiteManager;
  },

  async archiveOnsiteManager(_id) {
    return;
  },

  async restoreOnsiteManager(_id) {
    return;
  },

  async moveStudent(_studentId, _newSchoolId, _newSessionIds) {
    return {} as Student;
  },

  async addExclusion(data) {
    return data as Exclusion;
  },

  async addAbsence(data) {
    const result = await api.addAbsence(data);
    return {
      id: result.id,
      studentId: result.studentId || data.studentId,
      sessionId: result.sessionId || data.sessionId,
      date: result.date || data.date,
      reason: result.reason || data.reason || "",
      confirmed: result.confirmed ?? true,
    } as Absence;
  },

  async removeAbsence(id) {
    await api.removeAbsence(id);
  },

  async createOrder(sessionId, _catererId, weekStartDate) {
    let order: ApiOrder;
    try {
      order = await api.generateOrder(sessionId, weekStartDate);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.detail && typeof e.detail === "object") {
        const d = e.detail as { message?: string; unassigned?: { studentName: string; dietaryTags: string[] }[] };
        const names = (d.unassigned || []).map(u => `${u.studentName} (${(u.dietaryTags || []).join(", ")})`);
        throw new Error(
          `No safe meal for: ${names.length > 0 ? names.join("; ") : "some students"}. ` +
          `Add a compatible menu item or mark students as opted-out.`
        );
      }
      throw e;
    }
    return {
      id: order.id,
      sessionId: order.session_id,
      catererId: order.caterer_id,
      weekStartDate: order.week_start_date,
      status: order.status,
      createdAt: order.created_at,
      deliveryNotes: order.delivery_notes || "",
      totalMeals: order.total_meals,
      items: (order.items || []).map(item => ({
        menuItemId: item.menu_item_id,
        menuItemName: item.menu_item_name || "",
        quantity: item.quantity,
        assignedStudentIds: item.student_id ? [item.student_id] : []
      }))
    };
  },

  async updateOrderStatus(orderId, status) {
    await api.updateOrderStatus(orderId, status);
  },

  async requestCaterer(sessionId: string, data: { catererEmail: string; catererName?: string }) {
    return await api.requestCaterer(sessionId, data);
  },

  async getCateringRequests() {
    const result = await api.getCateringRequests();
    return result.requests || [];
  },

  async addCateringRequest(data) {
    return data as import("../types").CateringRequest;
  },

  async updateCateringRequestStatus(_id, _status) {
    return {} as import("../types").CateringRequest;
  },

  async acceptCateringRequest(id) {
    return await api.acceptCateringRequest(id);
  },

  async getMealRatings() {
    const result = await api.getMealRatings();
    return result.ratings || [];
  },

  async addMealRating(data: Omit<MealRating, "id" | "createdAt">) {
    return await api.addMealRating(data);
  },

  async getMealRequests() {
    const result = await api.getMealRequests();
    return result.requests || [];
  },

  async addMealRequest(data: Omit<MealRequest, "id" | "createdAt">) {
    return await api.addMealRequest(data);
  },

  async updateMealRequestStatus(id: string, status: MealRequest["status"]) {
    return await api.updateMealRequestStatus(id, status);
  },

  async getWeeklyMenuConfigs(params?: { sessionId?: string; weekStartDate?: string }) {
    const result = await apiGetWeeklyMenuConfigs(params);
    return result.configs || [];
  },

  async createWeeklyMenuConfig(data: Omit<WeeklyMenuConfig, "id" | "createdAt" | "updatedAt">) {
    return await apiCreateWeeklyMenuConfig(data);
  },

  async updateWeeklyMenuConfig(id: string, data: Partial<WeeklyMenuConfig>) {
    return await apiUpdateWeeklyMenuConfig(id, data);
  },

  async deleteWeeklyMenuConfig(id: string) {
    return await apiDeleteWeeklyMenuConfig(id);
  },

  async getSessionMenu(sessionId: string) {
    return await api.getSessionMenu(sessionId);
  },

  async getStudentSessions(studentId: string) {
    return await api.getStudentSessions(studentId);
  },

  async getStudentWeekStatus(studentId: string) {
    return await api.getStudentWeekStatus(studentId);
  },

  async getStudentAvailableMeals(studentId: string, weekStartDate: string) {
    return await api.getStudentAvailableMeals(studentId, weekStartDate);
  },
};

console.info("Catering: Using API data service");
export const dataService = apiDataService;
