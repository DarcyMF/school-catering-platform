import type {
  Student, Caterer, Session, OnsiteManager, Exclusion, Absence,
  MenuItem, OrderItem, GeneratedOrderPreview, UnassignedStudent, MealRequest
} from "../types";

function getWeekDates(weekStart: string): string[] {
  const start = new Date(weekStart);
  return Array.from({ length: 5 }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return d.toISOString().split("T")[0];
  });
}

function dayToIndex(day: string): number {
  const map: Record<string, number> = { Monday: 0, Tuesday: 1, Wednesday: 2, Thursday: 3, Friday: 4 };
  return map[day] ?? 0;
}

function getSessionDate(session: Session, weekStart: string): string {
  const dates = getWeekDates(weekStart);
  return dates[dayToIndex(session.dayOfWeek)];
}

const restrictionConflicts: Record<string, string[]> = {
  "vegetarian": ["chicken", "beef", "pork", "fish", "shellfish", "meat", "bacon", "ham", "lamb", "sausage", "pepperoni", "salami", "prosciutto"],
  "vegan": ["chicken", "beef", "pork", "fish", "shellfish", "meat", "bacon", "ham", "lamb", "dairy", "eggs", "cheese", "cream", "butter", "milk", "honey"],
  "halal": ["pork", "bacon", "ham", "prosciutto", "alcohol", "wine", "beer"],
  "kosher": ["pork", "bacon", "ham", "shellfish", "dairy"],
  "pescatarian": ["chicken", "beef", "pork", "bacon", "ham", "lamb", "meat"],
  "no-pork": ["pork", "bacon", "ham", "prosciutto"],
  "no-beef": ["beef", "steak", "brisket"],
  "no-red-meat": ["beef", "pork", "lamb", "bacon", "ham", "steak", "brisket"],
  "no-fish": ["fish", "salmon", "tuna", "cod", "basa", "barramundi"],
  "no-shellfish": ["shellfish", "shrimp", "prawn", "crab", "lobster", "oyster", "mussel", "scallop"],
  "no-seafood": ["fish", "shellfish", "salmon", "tuna", "shrimp", "prawn", "crab", "seafood"],
  "gluten-free": ["gluten", "wheat", "flour", "bread", "pasta", "noodle", "udon", "ramen", "soy sauce"],
  "dairy-free": ["dairy", "cheese", "cream", "butter", "milk", "yogurt", "whey"],
  "nut-free": ["peanut", "nut", "almond", "cashew", "walnut", "pecan", "pistachio"],
};

function menuItemMeetsRestrictions(item: MenuItem, student: Student, exclusions: Exclusion[]): { ok: boolean; reason?: string } {
  const studentExclusions = exclusions.filter(e => e.studentId === student.id);

  if (!item.available) {
    return { ok: false, reason: `${item.name} is currently unavailable` };
  }

  for (const restriction of student.dietaryRestrictions) {
    if (item.dietaryTags.includes(restriction)) continue;

    const conflicts = restrictionConflicts[restriction];
    if (conflicts) {
      const itemText = `${item.name} ${item.description} ${item.contains.join(" ")}`.toLowerCase();
      const found = conflicts.find(c => itemText.includes(c));
      if (found) {
        return { ok: false, reason: `${item.name} contains ${found} (student is ${restriction})` };
      }
    }
  }

  for (const exclusion of studentExclusions) {
    if (exclusion.menuItemId === item.id) {
      return { ok: false, reason: exclusion.reason };
    }
    if (exclusion.ingredient && item.contains.includes(exclusion.ingredient)) {
      return { ok: false, reason: `${exclusion.reason} (${item.name} contains ${exclusion.ingredient})` };
    }
  }

  return { ok: true };
}

function scoreMenuItem(item: MenuItem, student: Student): number {
  let score = 0;

  for (const pref of student.tastePreferences) {
    const lowerItem = `${item.name} ${item.description}`.toLowerCase();
    if (lowerItem.includes(pref.toLowerCase().replace(/-/g, " "))) {
      score += 2;
    }
  }

  if (item.dietaryTags.length >= student.dietaryRestrictions.length) {
    score += 1;
  }

  if (student.dietaryRestrictions.length === 0) {
    const genericKeywords = ["chicken", "pasta", "rice", "burger", "wrap"];
    const lowerItem = `${item.name} ${item.description}`.toLowerCase();
    if (genericKeywords.some(k => lowerItem.includes(k))) {
      score += 1;
    }
  }

  return score;
}

export function generateOrderForSession(
  session: Session,
  caterer: Caterer,
  onsiteManager: OnsiteManager,
  enrolledStudents: Student[],
  exclusions: Exclusion[],
  absences: Absence[],
  weekStart: string,
  mealRequests: MealRequest[] = []
): GeneratedOrderPreview {
  const sessionDate = getSessionDate(session, weekStart);
  const sessionAbsences = absences.filter(
    a => a.sessionId === session.id && a.date === sessionDate
  );
  const absentStudentIds = new Set(sessionAbsences.map(a => a.studentId));

  const optedOutStudents  = enrolledStudents.filter(s => s.optedOutOfCatering);
  const eligibleStudents  = enrolledStudents.filter(s => !s.optedOutOfCatering);
  const attendingStudents = eligibleStudents.filter(s => !absentStudentIds.has(s.id));
  const absentStudents    = eligibleStudents.filter(s => absentStudentIds.has(s.id));

  const availableItems = caterer.menuItems.filter(i => i.available);

  const assignedItems: Map<string, { menuItem: MenuItem; students: Student[]; requestedStudents: Student[] }> = new Map();
  const unassigned: UnassignedStudent[] = [];
  const warnings: string[] = [];

  const sessionRequests = mealRequests.filter(
    r => r.sessionId === session.id && r.weekStartDate === weekStart &&
    (r.status === "pending" || r.status === "approved")
  );

  const requestedStudentIds = new Set(sessionRequests.map(r => r.studentId));
  const requestedStudents = attendingStudents.filter(s => requestedStudentIds.has(s.id));
  const dietaryStudents = attendingStudents.filter(s => !requestedStudentIds.has(s.id) && s.dietaryRestrictions.length > 0);
  const standardStudents = attendingStudents.filter(s => !requestedStudentIds.has(s.id) && s.dietaryRestrictions.length === 0);

  for (const student of requestedStudents) {
    const req = sessionRequests.find(r => r.studentId === student.id)!;
    const requestedItem = availableItems.find(i => i.id === req.requestedMenuItemId);
    if (requestedItem) {
      const check = menuItemMeetsRestrictions(requestedItem, student, exclusions);
      if (check.ok) {
        if (!assignedItems.has(requestedItem.id)) {
          assignedItems.set(requestedItem.id, { menuItem: requestedItem, students: [], requestedStudents: [] });
        }
        const entry = assignedItems.get(requestedItem.id)!;
        entry.students.push(student);
        entry.requestedStudents.push(student);
        continue;
      }
      warnings.push(`${student.name} requested ${requestedItem.name} but it doesn't meet their dietary requirements — auto-assigning`);
    }
    // Fall back to auto-assign if request can't be honoured
    const validItems = availableItems
      .map(item => ({ item, check: menuItemMeetsRestrictions(item, student, exclusions) }))
      .filter(x => x.check.ok)
      .sort((a, b) => scoreMenuItem(b.item, student) - scoreMenuItem(a.item, student));
    if (validItems.length === 0) {
      unassigned.push({ student, reason: "No suitable meal found and requested item unavailable" });
    } else {
      const best = validItems[0].item;
      if (!assignedItems.has(best.id)) assignedItems.set(best.id, { menuItem: best, students: [], requestedStudents: [] });
      assignedItems.get(best.id)!.students.push(student);
    }
  }

  for (const student of dietaryStudents) {
    const validItems = availableItems
      .map(item => ({ item, check: menuItemMeetsRestrictions(item, student, exclusions) }))
      .filter(x => x.check.ok)
      .sort((a, b) => scoreMenuItem(b.item, student) - scoreMenuItem(a.item, student));

    if (validItems.length === 0) {
      const reasons: string[] = [];
      for (const item of availableItems) {
        const check = menuItemMeetsRestrictions(item, student, exclusions);
        if (!check.ok) reasons.push(`${item.name}: ${check.reason}`);
      }
      unassigned.push({ student, reason: `No suitable meal found. Checked ${availableItems.length} items:\n${reasons.join("\n")}` });
      warnings.push(`${student.name} could not be assigned any meal - dietary requirements too restrictive`);
      continue;
    }

    const best = validItems[0].item;
    if (!assignedItems.has(best.id)) {
      assignedItems.set(best.id, { menuItem: best, students: [], requestedStudents: [] });
    }
    assignedItems.get(best.id)!.students.push(student);
  }

  for (const student of standardStudents) {
    const validItems = availableItems
      .map(item => ({ item, check: menuItemMeetsRestrictions(item, student, exclusions) }))
      .filter(x => x.check.ok)
      .sort((a, b) => scoreMenuItem(b.item, student) - scoreMenuItem(a.item, student));

    if (validItems.length === 0) {
      unassigned.push({ student, reason: "No available menu items" });
      continue;
    }

    const existingIds = Array.from(assignedItems.keys());
    let picked = validItems[0].item;

    if (existingIds.length > 0 && validItems.length > 1) {
      const minGroup = Math.min(...existingIds.map(id => assignedItems.get(id)!.students.length));
      const smallGroups = existingIds.filter(id => assignedItems.get(id)!.students.length <= minGroup + 2);

      for (const vid of validItems) {
        if (smallGroups.includes(vid.item.id)) {
          picked = vid.item;
          break;
        }
      }

      if (picked === validItems[0].item && validItems.length >= 3) {
        const idx = Math.floor(Math.random() * Math.min(3, validItems.length));
        picked = validItems[idx].item;
      }
    }

    if (!assignedItems.has(picked.id)) {
      assignedItems.set(picked.id, { menuItem: picked, students: [], requestedStudents: [] });
    }
    assignedItems.get(picked.id)!.students.push(student);
  }

  const items: OrderItem[] = Array.from(assignedItems.entries()).map(([menuItemId, { menuItem, students, requestedStudents }]) => ({
    menuItemId,
    menuItemName: menuItem.name,
    quantity: students.length,
    assignedStudentIds: students.map(s => s.id),
    requestedStudentIds: requestedStudents.map(s => s.id),
  }));

  const totalMeals = items.reduce((sum, i) => sum + i.quantity, 0);
  const estimatedCost = items.reduce((sum, i) => {
    const item = caterer.menuItems.find(m => m.id === i.menuItemId);
    return sum + (item?.estimatedCost ?? 0) * i.quantity;
  }, 0);

  if (absentStudents.length > 0) {
    warnings.push(`${absentStudents.length} student(s) absent on ${sessionDate} and excluded from order`);
  }
  if (optedOutStudents.length > 0) {
    warnings.push(`${optedOutStudents.length} student(s) excluded — opted out of catering (${optedOutStudents.map(s => s.name).join(", ")})`);
  }
  if (!caterer.email || !caterer.email.trim()) {
    warnings.push(`${caterer.name} has no email address on file — this order cannot be sent until one is added in caterer settings`);
  }
  if (availableItems.length === 0) {
    warnings.push(`${caterer.name} has no available menu items — order generation is blocked until items are added`);
  }
  if (caterer.qualityRating > 0 && caterer.qualityRating <= 3) {
    warnings.push(`Quality rating for ${caterer.name} is ${caterer.qualityRating}/5 - consider reviewing caterer performance`);
  }

  return {
    session,
    caterer,
    onsiteManager,
    enrolledStudents,
    absentStudents,
    attendingStudents,
    optedOutStudents,
    items,
    unassignedStudents: unassigned,
    totalMeals,
    estimatedCost,
    warnings,
  };
}

export function generateNextWeekOrders(
  sessions: Session[],
  caterers: Caterer[],
  onsiteManagers: OnsiteManager[],
  students: Student[],
  exclusions: Exclusion[],
  absences: Absence[],
  weekStart: string,
  mealRequests: MealRequest[] = []
): GeneratedOrderPreview[] {
  const orders: GeneratedOrderPreview[] = [];

  for (const session of sessions) {
    if (session.status !== "active") continue;

    const caterer = caterers.find(c => c.id === session.catererId);
    if (!caterer) continue;

    const onsiteManager = onsiteManagers.find(m => m.id === session.onsiteManagerId);
    if (!onsiteManager) continue;

    const enrolledStudents = students.filter(s =>
      s.enrolledSessionIds.includes(session.id)
    );

    if (enrolledStudents.length === 0) {
      continue;
    }

    const order = generateOrderForSession(
      session, caterer, onsiteManager, enrolledStudents,
      exclusions, absences, weekStart, mealRequests
    );

    orders.push(order);
  }

  return orders;
}

export function getNextMonday(): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dayOfWeek = today.getDay();
  const daysUntilMonday = dayOfWeek === 0 ? 1 : 8 - dayOfWeek;
  const nextMonday = new Date(today);
  nextMonday.setDate(today.getDate() + daysUntilMonday);
  return nextMonday.toISOString().split("T")[0];
}
