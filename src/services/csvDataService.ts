import { fetchCsv, type CsvRow } from "./csvParser";
import type {
  Student, Session, Caterer, School, OnsiteManager, Exclusion, Absence,
  Order, OrderItem, MenuItem, MealRequest, WeeklyMenuConfig,
  DietaryRestriction, DayOfWeek,
} from "../types";
import type { DataService } from "./dataService";

const BASE = "/data";

function bool(v: string): boolean {
  return v.toLowerCase() === "true";
}

function num(v: string, fallback = 0): number {
  const n = parseFloat(v);
  return isNaN(n) ? fallback : n;
}

// ── Loader ─────────────────────────────────────────────────────────────────────

interface CsvData {
  schools: School[];
  students: Student[];
  sessions: Session[];
  caterers: Caterer[];
  orders: Order[];
  absences: Absence[];
  exclusions: Exclusion[];
  managers: OnsiteManager[];
}

let _cache: CsvData | null = null;

async function loadAll(): Promise<CsvData> {
  if (_cache) return _cache;

  const [
    schoolRows, studentRows, sessionRows, catererRows,
    menuItemRows, menuTagRows, menuContainsRows,
    enrolmentRows, orderRows, orderItemRows, assignmentRows,
    absenceRows, exclusionRows, managerRows, dietRows,
  ] = await Promise.all([
    fetchCsv(`${BASE}/Schools.csv`),
    fetchCsv(`${BASE}/Students.csv`),
    fetchCsv(`${BASE}/Sessions.csv`),
    fetchCsv(`${BASE}/Caterers.csv`),
    fetchCsv(`${BASE}/MenuItems.csv`),
    fetchCsv(`${BASE}/MenuItemDietaryTags.csv`),
    fetchCsv(`${BASE}/MenuItemContains.csv`),
    fetchCsv(`${BASE}/Enrolments.csv`),
    fetchCsv(`${BASE}/Orders.csv`),
    fetchCsv(`${BASE}/OrderItems.csv`),
    fetchCsv(`${BASE}/OrderItemAssignments.csv`),
    fetchCsv(`${BASE}/Absences.csv`),
    fetchCsv(`${BASE}/Exclusions.csv`),
    fetchCsv(`${BASE}/OnsiteManagers.csv`),
    fetchCsv(`${BASE}/StudentDietaryRestrictions.csv`),
  ]);

  // ── Build lookup maps ───────────────────────────────────────────────────────

  // studentId → sessionIds[]  (from Enrolments)
  const enrolMap = new Map<string, string[]>();
  for (const r of enrolmentRows) {
    const list = enrolMap.get(r.studentId) ?? [];
    list.push(r.sessionId);
    enrolMap.set(r.studentId, list);
  }

  // studentId → DietaryRestriction[]
  const dietMap = new Map<string, DietaryRestriction[]>();
  for (const r of dietRows) {
    const list = dietMap.get(r.studentId) ?? [];
    list.push(r.restriction as DietaryRestriction);
    dietMap.set(r.studentId, list);
  }

  // menuItemId → tags[]
  const tagMap = new Map<string, string[]>();
  for (const r of menuTagRows) {
    const list = tagMap.get(r.menuItemId) ?? [];
    list.push(r.tag);
    tagMap.set(r.menuItemId, list);
  }

  // menuItemId → ingredients[]
  const containsMap = new Map<string, string[]>();
  for (const r of menuContainsRows) {
    const list = containsMap.get(r.menuItemId) ?? [];
    list.push(r.ingredient);
    containsMap.set(r.menuItemId, list);
  }

  // catererId → MenuItem[]
  const menuMap = new Map<string, MenuItem[]>();
  for (const r of menuItemRows) {
    const item: MenuItem = {
      id: r.id,
      catererId: r.catererId,
      name: r.name,
      description: r.description,
      dietaryTags: (tagMap.get(r.id) ?? []) as DietaryRestriction[],
      contains: containsMap.get(r.id) ?? [],
      estimatedCost: num(r.estimatedCost, 10),
      available: bool(r.available),
    };
    const list = menuMap.get(r.catererId) ?? [];
    list.push(item);
    menuMap.set(r.catererId, list);
  }

  // catererId → sessionIds[] (from Sessions)
  const catSessionMap = new Map<string, string[]>();
  for (const r of sessionRows) {
    if (!r.catererId) continue;
    const list = catSessionMap.get(r.catererId) ?? [];
    list.push(r.id);
    catSessionMap.set(r.catererId, list);
  }

  // orderItemId → studentIds[]  (from OrderItemAssignments)
  const assignMap = new Map<string, string[]>();
  for (const r of assignmentRows) {
    const list = assignMap.get(r.orderItemId) ?? [];
    list.push(r.studentId);
    assignMap.set(r.orderItemId, list);
  }

  // orderId → OrderItem[]
  const orderItemMap = new Map<string, OrderItem[]>();
  for (const r of orderItemRows) {
    const item: OrderItem = {
      menuItemId: r.menuItemId,
      menuItemName: "",
      quantity: num(r.quantity, 1),
      assignedStudentIds: assignMap.get(r.id) ?? [],
    };
    const list = orderItemMap.get(r.orderId) ?? [];
    list.push(item);
    orderItemMap.set(r.orderId, list);
  }

  // ── Assemble typed arrays ───────────────────────────────────────────────────

  const schools: School[] = schoolRows.map(r => ({
    id: r.id,
    name: r.name,
    address: r.address ?? "",
    suburb: r.suburb ?? "",
    archived: false,
  }));

  const students: Student[] = studentRows.map(r => ({
    id: r.id,
    name: r.name,
    school: r.schoolId,
    yearLevel: num(r.yearLevel, 10),
    dietaryRestrictions: dietMap.get(r.id) ?? [],
    optedOutOfCatering: false,
    tastePreferences: [],
    notes: r.notes ?? "",
    enrolledSessionIds: enrolMap.get(r.id) ?? [],
    archived: false,
  }));

  const sessions: Session[] = sessionRows.map(r => ({
    id: r.id,
    school: r.schoolId,
    dayOfWeek: r.dayOfWeek as DayOfWeek,
    startTime: r.startTime,
    endTime: r.endTime,
    dinnerBreakTime: r.dinnerBreakTime || "16:15",
    deliveryTime: "",
    deliveryInstructions: "",
    building: r.building ?? "",
    room: r.room ?? "",
    catererId: r.catererId ?? "",
    onsiteManagerId: r.onsiteManagerId ?? "",
    term: r.term ?? "",
    weekPattern: r.weekPattern ?? "",
    status: (r.status === "inactive" ? "inactive" : "active") as "active" | "inactive",
    archived: false,
  }));

  const caterers: Caterer[] = catererRows.map(r => ({
    id: r.id,
    name: r.name,
    email: r.email ?? "",
    phone: r.phone ?? "",
    contactPerson: r.contactPerson ?? "",
    address: r.address ?? "",
    notes: r.notes ?? "",
    qualityRating: num(r.qualityRating, 0),
    costPerItem: 0,
    deliveryCost: 0,
    minimumOrderQuantity: 0,
    menuItems: menuMap.get(r.id) ?? [],
    assignedSessionIds: catSessionMap.get(r.id) ?? [],
    archived: false,
  }));

  const orders: Order[] = orderRows.map((r: CsvRow) => {
    const hasDelivery =
      r.arrivedOnTime !== "" || r.itemsCorrect !== "" || r.qualityIssue !== "";
    return {
      id: r.id,
      sessionId: r.sessionId,
      catererId: r.catererId,
      weekStartDate: r.weekStartDate,
      status: r.status as Order["status"],
      createdAt: r.createdAt,
      deliveryNotes: r.deliveryNotes ?? "",
      totalMeals: num(r.totalMeals, 0),
      items: orderItemMap.get(r.id) ?? [],
      arrivedAt: r.deliveredAt || undefined,
      managerNotes: r.managerNotes || undefined,
      deliveryIssues: hasDelivery
        ? {
            arrivedOnTime: bool(r.arrivedOnTime),
            itemsCorrect: bool(r.itemsCorrect),
            missingCount: num(r.missingCount, 0),
            qualityIssue: bool(r.qualityIssue),
            qualityDescription: "",
          }
        : undefined,
    };
  });

  const absences: Absence[] = absenceRows.map(r => ({
    id: r.id,
    studentId: r.studentId,
    sessionId: r.sessionId,
    date: r.date,
    reason: r.reason ?? "",
    confirmed: bool(r.confirmed),
  }));

  const exclusions: Exclusion[] = exclusionRows
    .filter(r => r.id)
    .map(r => ({
      id: r.id,
      studentId: r.studentId ?? "",
      menuItemId: r.menuItemId || undefined,
      ingredient: r.ingredient || undefined,
      reason: r.reason ?? "",
      severity: (r.severity as Exclusion["severity"]) || "must-avoid",
    }));

  const managers: OnsiteManager[] = managerRows.map(r => ({
    id: r.id,
    name: r.name,
    phone: r.phone ?? "",
    email: r.email ?? "",
    schoolId: r.schoolId ?? "",
    defaultDayOfWeek: (r.defaultDayOfWeek as DayOfWeek) || "Monday",
    notes: r.notes ?? "",
    archived: false,
  }));

  _cache = { schools, students, sessions, caterers, orders, absences, exclusions, managers };
  return _cache;
}

// ── DataService implementation ──────────────────────────────────────────────────

export const csvDataService: DataService = {
  async getStudents()       { return (await loadAll()).students; },
  async getSessions()       { return (await loadAll()).sessions; },
  async getCaterers()       { return (await loadAll()).caterers; },
  async getSchools()        { return (await loadAll()).schools; },
  async getOnsiteManagers() { return (await loadAll()).managers; },
  async getExclusions()     { return (await loadAll()).exclusions; },
  async getAbsences()       { return (await loadAll()).absences; },
  async getOrders()         { return (await loadAll()).orders; },
  async getMenuItems() {
    const { caterers } = await loadAll();
    return caterers.flatMap(c => c.menuItems);
  },
  async getMealRequests()    { return []; },
  async getMealRatings()     { return []; },
  async getWeeklyMenuConfigs() { return []; },

  // Write operations are no-ops against static data
  async addStudent(data)    { return { id: `stu-${Date.now()}`, ...data, enrolledSessionIds: data.enrolledSessionIds ?? [], tastePreferences: [], archived: false }; },
  async updateStudent(_id, data) { return data as Student; },
  async archiveStudent()    { },
  async restoreStudent()    { },

  async addSession(data)    { return { id: `ses-${Date.now()}`, ...data, archived: false } as Session; },
  async updateSession(_id, data) { return data as Session; },
  async archiveSession()    { },
  async restoreSession()    { },

  async addSchool(data)     { return { id: `sch-${Date.now()}`, ...data, archived: false } as School; },
  async updateSchool(_id, data) { return data as School; },
  async archiveSchool()     { },
  async restoreSchool()     { },
  async geocodeSchool()     { return { success: false }; },
  async geocodeAllSchools() { return { success: [], failed: [] }; },

  async addCaterer(data)    { return { id: `cat-${Date.now()}`, ...data, menuItems: [], assignedSessionIds: [], archived: false } as Caterer; },
  async updateCaterer(_id, data) { return data as Caterer; },
  async archiveCaterer()    { },
  async restoreCaterer()    { },

  async addMenuItem(data)   { return { id: `mi-${Date.now()}`, ...data } as MenuItem; },
  async updateMenuItem(_id, data) { return data as MenuItem; },
  async archiveMenuItem()   { },
  async restoreMenuItem()   { },

  async addOnsiteManager(data) { return data as OnsiteManager; },
  async updateOnsiteManager(_id, data) { return data as OnsiteManager; },
  async archiveOnsiteManager() { },
  async restoreOnsiteManager() { },

  async moveStudent(_id, _school, _sessions) { return {} as Student; },

  async addExclusion(data)  { return data as Exclusion; },
  async addAbsence(data)    { return { id: `abs-${Date.now()}`, ...data }; },
  async removeAbsence()     { },

  async createOrder(sessionId, catererId, weekStartDate) {
    return { id: `ord-${Date.now()}`, sessionId, catererId, weekStartDate, status: "draft" as const, createdAt: new Date().toISOString(), deliveryNotes: "", items: [], totalMeals: 0 };
  },
  async updateOrderStatus() { },
  async requestCaterer()    { return {}; },

  async getCateringRequests()             { return []; },
  async addCateringRequest(data)          { return data as import("../types").CateringRequest; },
  async updateCateringRequestStatus()     { return {} as import("../types").CateringRequest; },
  async acceptCateringRequest()           { return {} as import("../types").CateringRequest; },

  async addMealRating(data) { return { id: `mr-${Date.now()}`, createdAt: new Date().toISOString(), ...data }; },
  async addMealRequest(data) { return { id: `mreq-${Date.now()}`, createdAt: new Date().toISOString(), ...data }; },
  async updateMealRequestStatus() { return {} as MealRequest; },

  async createWeeklyMenuConfig(data) { return { id: `wmc-${Date.now()}`, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...data }; },
  async updateWeeklyMenuConfig(_id, data) { return data as WeeklyMenuConfig; },
  async deleteWeeklyMenuConfig() { },

  async getSessionMenu(sessionId) {
    const { sessions, caterers } = await loadAll();
    const session = sessions.find(s => s.id === sessionId);
    const caterer = caterers.find(c => c.id === session?.catererId);
    return { sessionId, catererId: session?.catererId ?? "", catererName: caterer?.name ?? null, menuItems: caterer?.menuItems ?? [] };
  },
  async getStudentSessions(studentId) {
    const { students, sessions, schools } = await loadAll();
    const student = students.find(s => s.id === studentId);
    const enrolled = sessions.filter(s => student?.enrolledSessionIds.includes(s.id));
    const schoolMap = Object.fromEntries(schools.map(s => [s.id, s.name]));
    return { studentId, studentName: student?.name ?? "", sessions: enrolled.map(s => ({ ...s, schoolName: schoolMap[s.school] ?? s.school })) };
  },
  async getStudentWeekStatus() { return { status: "active", message: "", sessionDate: null, sessionId: null, reason: null }; },
  async getStudentAvailableMeals(studentId, weekStartDate) { return { studentId, meals: [], weekStartDate }; },
};
