export interface Student {
  id: string;
  name: string;
  school: string;
  yearLevel: number;
  dietaryRestrictions: DietaryRestriction[];
  optedOutOfCatering: boolean;
  tastePreferences: string[];
  notes: string;
  enrolledSessionIds: string[];
  archived?: boolean;
  archivedAt?: string;
}

export type DietaryRestriction =
  | "vegetarian"
  | "vegan"
  | "gluten-free"
  | "dairy-free"
  | "nut-free"
  | "halal"
  | "kosher"
  | "low-fodmap"
  | "pescatarian"
  | "no-pork"
  | "no-beef"
  | "no-red-meat"
  | "no-shellfish"
  | "no-seafood"
  | "no-fish"
  | "VO";

export interface Caterer {
  id: string;
  name: string;
  email: string;
  phone: string;
  contactPerson: string;
  address: string;
  notes: string;
  qualityRating: number;
  costPerItem: number;
  deliveryCost: number;
  minimumOrderQuantity: number;
  menuItems: MenuItem[];
  assignedSessionIds: string[];
  archived?: boolean;
  archivedAt?: string;
}

export interface MenuItem {
  id: string;
  catererId: string;
  name: string;
  description: string;
  dietaryTags: DietaryRestriction[];
  contains: string[];
  estimatedCost: number;
  available: boolean;
  archived?: boolean;
  archivedAt?: string;
}

export interface Session {
  id: string;
  school: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  dinnerBreakTime: string;
  deliveryTime?: string;
  deliveryInstructions?: string;
  building: string;
  room: string;
  catererId: string;
  onsiteManagerId: string;
  term: string;
  weekPattern: string;
  status: "active" | "inactive";
  archived?: boolean;
  archivedAt?: string;
}

export type DayOfWeek =
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday";

export interface OnsiteManager {
  id: string;
  name: string;
  phone: string;
  email: string;
  schoolId: string;
  defaultDayOfWeek: DayOfWeek;
  notes: string;
  archived?: boolean;
  archivedAt?: string;
}

export interface Exclusion {
  id: string;
  studentId: string;
  menuItemId?: string;
  ingredient?: string;
  reason: string;
  severity: "must-avoid" | "prefer-avoid" | "mild";
}

export interface Absence {
  id: string;
  studentId: string;
  sessionId: string;
  date: string;
  reason: string;
  confirmed: boolean;
}

export interface DeliveryIssues {
  arrivedOnTime: boolean;
  itemsCorrect: boolean;
  missingCount: number;
  qualityIssue: boolean;
  qualityDescription?: string;
}

export interface Order {
  id: string;
  sessionId: string;
  catererId: string;
  weekStartDate: string;
  status: "draft" | "generated" | "sent" | "confirmed" | "preparing" | "out_for_delivery" | "arrived" | "delivered" | "completed" | "cancelled";
  createdAt: string;
  deliveryNotes: string;
  items: OrderItem[];
  totalMeals: number;
  deliveryIssues?: DeliveryIssues;
  managerNotes?: string;
  arrivedAt?: string;
}

export interface OrderItem {
  menuItemId: string;
  menuItemName: string;
  quantity: number;
  assignedStudentIds: string[];
  requestedStudentIds?: string[];
}

export interface GeneratedOrderPreview {
  session: Session;
  caterer: Caterer;
  onsiteManager: OnsiteManager;
  enrolledStudents: Student[];
  absentStudents: Student[];
  attendingStudents: Student[];
  items: OrderItem[];
  unassignedStudents: UnassignedStudent[];
  optedOutStudents: Student[];
  totalMeals: number;
  estimatedCost: number;
  warnings: string[];
}

export interface UnassignedStudent {
  student: Student;
  reason: string;
}

export interface School {
  id: string;
  name: string;
  address: string;
  suburb?: string;
  campus?: string;
  latitude?: number;
  longitude?: number;
  formattedAddress?: string;
  placeId?: string;
  defaultSendTime?: string;
  defaultLockDeadline?: string;
  archived?: boolean;
  archivedAt?: string;
}

export interface CateringRequest {
  id: string;
  // Email metadata
  emailSubject: string;
  emailBody: string;
  emailFrom: string;
  emailDate: string;
  
  // Core request data
  school: string;
  sessionDate: string;
  sessionDayOfWeek: DayOfWeek;
  sessionTime: string;
  caterer: string;
  catererEmail?: string;
  catererPhone?: string;
  
  // Status and timing
  status: "pending" | "accepted" | "sent" | "error";
  deliveryTime: string;
  createdAt: string;
  acceptedAt?: string;
  
  // Meal data
  mealCount: number;
  students: string[];
  meals: {
    itemName: string;
    quantity: number;
    dietaryTags: string[];
  }[];
  
  // Dietary requirements
  dietaryRequirements: {
    type: string;
    count: number;
    notes?: string;
  }[];
  
  // Location details
  building: string;
  room: string;
  address?: string;
  
  // Onsite manager
  onsiteManagerName: string;
  onsiteManagerPhone: string;
  onsiteManagerEmail: string;
  
  // Delivery instructions
  deliveryInstructions: string;
  specialNotes: string;
  
  // Parsed from email
  parsedData: {
    confidence: number;
    extractedFields: string[];
    warnings: string[];
  };
  
  // Database tracking
  linkedSessionId?: string;
  linkedCatererId?: string;
  linkedSchoolId?: string;

  archived?: boolean;
  archivedAt?: string;
}

export interface MealRating {
  id: string;
  studentId: string;
  sessionId: string;
  menuItemId: string;
  orderId?: string;
  date: string;
  rating: 1 | 2 | 3 | 4 | 5;
  feedback?: string;
  tags: ("tasty" | "bland" | "too-salty" | "too-sweet" | "perfect-portion" | "too-small" | "too-large" | "cold" | "warm" | "fresh")[];
  createdAt: string;
  archived?: boolean;
}

export interface MealRequest {
  id: string;
  studentId: string;
  sessionId: string;
  weekStartDate: string;
  requestedMenuItemId: string;
  menuItemName?: string;
  status: "pending" | "approved" | "denied" | "fulfilled" | "selected";
  reason?: string;
  createdAt: string;
  updatedAt?: string;
  archived?: boolean;
}

export interface WeeklyMenuConfig {
  id: string;
  sessionId: string;
  weekStartDate: string;
  availableItemIds: string[];
  status: "open" | "locked" | "closed";
  lockDeadline?: string;
  sendTimeOverride?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface MenuItemRating {
  menuItemId: string;
  catererId: string;
  averageRating: number;
  totalRatings: number;
  ratingsByTag: Record<string, number>;
  recentRatings: MealRating[];
}
