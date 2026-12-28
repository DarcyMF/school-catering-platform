// Demo data only: every person here is made up. Every demo password is "demo1234".
// Admin password hash of "demo1234"

export interface ResourceStudent {
  name: string;
  yearLevel: number;
  school: string;
  sessionDay: string;
  assignedStaff: string;   // which staff member tutors this student
  email: string;
  passwordHash: string;
  parentName: string;
  parentEmail: string;
  parentMobile: string;
  dietary: string | null;
  subjects: string;
}

export interface ResourceSession {
  school: string;
  region: string;
  caterer: string;
  day: string;
  managerName: string;
  managerEmail: string;
  managerMobile: string;
  managerPasswordHash: string;
  staffType: "manager" | "tutor";
  startTime: string;
  endTime: string;
  dinnerTime: string;
  pickupTime: string;
  yearLevels: string;
  building: string;
}

export interface ResourceCaterer {
  name: string;
  region: string;
}

export const ADMIN_CREDENTIALS = {
  email: "admin@example.com",
  // "demo1234"
  passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
};

// ---------------------------------------------------------------------------
// Students
// LAKE students are distributed across all staff as their assigned tutors.
// Students at other schools are assigned to the manager of that school.
// ---------------------------------------------------------------------------

export const RESOURCE_STUDENTS: ResourceStudent[] = [
  // ── Lake School · Tuesday (managed by Alex) ──────────────
  // Alex's students (4)
  { name: "Student 001",       yearLevel: 11, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Alex",  email: "student001@example.com",       passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 001",        parentEmail: "parent001@example.com",      parentMobile: "0400 000 000", dietary: null,           subjects: "Specialist Mathematics, Mathematical Methods, English" },
  { name: "Student 002",      yearLevel: 11, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Alex",  email: "student002@example.com",      passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 002",      parentEmail: "parent002@example.com",     parentMobile: "0400 000 000", dietary: null,           subjects: "Mathematical Methods, Specialist Mathematics, Physics" },
  { name: "Student 003",       yearLevel: 12, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Alex",  email: "student003@example.com",            passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 003",      parentEmail: "parent003@example.com",    parentMobile: "0400 000 000", dietary: null,           subjects: "Physics, Mathematical Methods, Legal Studies, English, Physical Education" },
  { name: "Student 004", yearLevel: 12, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Alex",  email: "student004@example.com", passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 004", parentEmail: "parent004@example.com", parentMobile: "0400 000 000", dietary: "No Fish",      subjects: "Engineering, Biology, General Mathematics, Business, Geography, Drama, English" },
  // Blair's LAKE student (1)
  { name: "Student 006",     yearLevel: 12, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Blair", email: "student006@example.com",           passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 005",     parentEmail: "parent005@example.com",    parentMobile: "0400 000 000", dietary: null,           subjects: "Business, English, General Mathematics, Visual Art, Music" },
  // Gray's LAKE students (2)
  { name: "Student 005",    yearLevel: 12, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Gray",   email: "student005@example.com",    passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 006",    parentEmail: "parent006@example.com",   parentMobile: "0400 000 000", dietary: null,           subjects: "Business, Design, English, General Mathematics" },
  { name: "Student 007",     yearLevel: 12, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Gray",   email: "student007@example.com",     passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 007",    parentEmail: "parent007@example.com",      parentMobile: "0400 000 000", dietary: null,           subjects: "Business, English, General Mathematics" },
  // Casey's LAKE students (3)
  { name: "Student 008",      yearLevel: 11, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Casey", email: "student008@example.com",      passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 008",      parentEmail: "parent008@example.com",     parentMobile: "0400 000 000", dietary: null,           subjects: "Biology, Chemistry, Music, English, Digital Solutions, Mathematical Methods" },
  { name: "Student 009",   yearLevel: 11, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Casey", email: "student009@example.com",   passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 009",    parentEmail: "parent009@example.com",     parentMobile: "0400 000 000", dietary: null,           subjects: "Biology, Chemistry, English, Mathematical Methods, Physics, Visual Art" },
  { name: "Student 010",   yearLevel: 11, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Casey", email: "student010@example.com",  passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Student 294",     parentEmail: "student294@example.com",      parentMobile: "0400 000 000", dietary: null,           subjects: "Biology, Chemistry, English, Mathematical Methods, Music, Physics" },
  // Drew's LAKE students (2)
  { name: "Student 011",    yearLevel: 12, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Drew",  email: "student011@example.com",    passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 010", parentEmail: "parent010@example.com",  parentMobile: "0400 000 000", dietary: null,           subjects: "Biology, Chemistry, English, Mathematical Methods, Physical Education, Physics" },
  { name: "Student 012", yearLevel: 12, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Drew",  email: "student012@example.com", passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 011",     parentEmail: "parent011@example.com",    parentMobile: "0400 000 000", dietary: "Nut Free",     subjects: "Biology, Legal Studies, Mathematical Methods, Ancient History, English" },
  // Ellis's LAKE students (2)
  { name: "Student 013",      yearLevel: 12, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Ellis", email: "student013@example.com",      passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 012",    parentEmail: "parent012@example.com",   parentMobile: "0400 000 000", dietary: null,           subjects: "Engineering, Specialist Mathematics, Mathematical Methods, Physics, English" },
  { name: "Student 014",  yearLevel: 12, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Ellis", email: "student014@example.com",         passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 013",     parentEmail: "parent013@example.com",      parentMobile: "0400 000 000", dietary: null,           subjects: "Specialist Mathematics, Mathematical Methods, Chemistry, Physics, English" },
  // Finley's LAKE students (3)
  { name: "Student 015",   yearLevel: 12, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Finley", email: "student015@example.com",   passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 014",    parentEmail: "parent014@example.com",   parentMobile: "0400 000 000", dietary: "No Shellfish", subjects: "Chemistry, Mathematical Methods, Physics, Engineering" },
  { name: "Student 016",  yearLevel: 12, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Finley", email: "student016@example.com",  passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 015",     parentEmail: "parent015@example.com",     parentMobile: "0400 000 000", dietary: null,           subjects: "Specialist Mathematics, General Mathematics, Physics, English, Chemistry" },
  { name: "Student 017",         yearLevel: 12, school: "Lake School", sessionDay: "Tuesday", assignedStaff: "Finley", email: "student017@example.com",         passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 016",         parentEmail: "parent016@example.com",        parentMobile: "0400 000 000", dietary: null,           subjects: "Engineering, Specialist Mathematics, Mathematical Methods, Chemistry, Physics, English" },

  // ── Park School · Tuesday (Blair) ────────────────────────────────
  { name: "Student 308",     yearLevel: 11, school: "Park School", sessionDay: "Tuesday",   assignedStaff: "Blair", email: "student308@example.com",      passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 017",     parentEmail: "parent017@example.com",       parentMobile: "0400 000 000", dietary: null,       subjects: "English, Legal Studies, Mathematical Methods" },
  { name: "Student 309", yearLevel: 12, school: "Park School", sessionDay: "Tuesday",   assignedStaff: "Blair", email: "student309@example.com",  passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 018", parentEmail: "parent018@example.com",      parentMobile: "0400 000 000", dietary: null,       subjects: "Biology, Chemistry, Physics, English" },

  // ── Park School · Wednesday (Gray) ────────────────────────────────
  { name: "Student 310",  yearLevel: 11, school: "Park School", sessionDay: "Wednesday", assignedStaff: "Gray", email: "student310@example.com",    passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 019",   parentEmail: "parent019@example.com",   parentMobile: "0400 000 000", dietary: null,         subjects: "Mathematical Methods, Chemistry, Biology" },
  { name: "Student 311", yearLevel: 12, school: "Park School", sessionDay: "Wednesday", assignedStaff: "Gray", email: "student311@example.com",   passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 020",  parentEmail: "parent020@example.com", parentMobile: "0400 000 000", dietary: "Vegetarian", subjects: "English, History, General Mathematics" },
  { name: "Student 312", yearLevel: 10, school: "Park School", sessionDay: "Wednesday", assignedStaff: "Gray", email: "student312@example.com",   passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 021",   parentEmail: "parent021@example.com", parentMobile: "0400 000 000", dietary: null,         subjects: "Specialist Mathematics, Physics, English" },

  // ── South School · Thursday (Blair) ─────────────────────
  { name: "Student 313",  yearLevel: 12, school: "South School", sessionDay: "Thursday", assignedStaff: "Blair", email: "student313@example.com",  passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 022",   parentEmail: "parent022@example.com",     parentMobile: "0400 000 000", dietary: null,       subjects: "English, Legal Studies, Biology" },
  { name: "Student 314",   yearLevel: 11, school: "South School", sessionDay: "Thursday", assignedStaff: "Blair", email: "student314@example.com",   passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 023",  parentEmail: "parent023@example.com",  parentMobile: "0400 000 000", dietary: null,       subjects: "Physics, Mathematical Methods, Chemistry" },
  { name: "Student 315",     yearLevel: 11, school: "South School", sessionDay: "Thursday", assignedStaff: "Blair", email: "student315@example.com",     passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 024",  parentEmail: "parent024@example.com",   parentMobile: "0400 000 000", dietary: null,       subjects: "General Mathematics, English, Business" },

  // ── West School · Monday (Casey) ───────────────────
  { name: "Student 316", yearLevel: 12, school: "West School", sessionDay: "Monday", assignedStaff: "Casey", email: "student316@example.com", passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 025",  parentEmail: "parent025@example.com",   parentMobile: "0400 000 000", dietary: null,       subjects: "Specialist Mathematics, Mathematical Methods, Physics" },
  { name: "Student 317",      yearLevel: 11, school: "West School", sessionDay: "Monday", assignedStaff: "Casey", email: "student317@example.com",     passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 026",     parentEmail: "parent026@example.com",    parentMobile: "0400 000 000", dietary: null,       subjects: "Chemistry, Biology, English" },
  { name: "Student 318",         yearLevel: 10, school: "West School", sessionDay: "Monday", assignedStaff: "Casey", email: "student318@example.com",        passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 027",    parentEmail: "parent027@example.com",     parentMobile: "0400 000 000", dietary: null,       subjects: "English, General Mathematics, Business" },

  // ── West School · Thursday (Drew) ──────────────────
  { name: "Student 106",    yearLevel: 12, school: "West School", sessionDay: "Thursday", assignedStaff: "Drew", email: "student106@example.com",   passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 028", parentEmail: "parent028@example.com",  parentMobile: "0400 000 000", dietary: null,       subjects: "Legal Studies, English, Biology" },
  { name: "Student 319", yearLevel: 11, school: "West School", sessionDay: "Thursday", assignedStaff: "Drew", email: "student319@example.com", passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 029", parentEmail: "parent029@example.com", parentMobile: "0400 000 000", dietary: null,       subjects: "Mathematical Methods, Physics, Chemistry" },

  // ── North School · Monday + Tuesday (Ellis) ──────────────────────────
  { name: "Student 320",  yearLevel: 12, school: "North School", sessionDay: "Monday",  assignedStaff: "Ellis", email: "student320@example.com", passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 030", parentEmail: "parent030@example.com", parentMobile: "0400 000 000", dietary: null,       subjects: "English, Legal Studies, Modern History" },
  { name: "Student 321",    yearLevel: 11, school: "North School", sessionDay: "Monday",  assignedStaff: "Ellis", email: "student321@example.com",   passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 031",   parentEmail: "parent031@example.com",    parentMobile: "0400 000 000", dietary: null,       subjects: "Biology, Chemistry, Mathematical Methods" },
  { name: "Student 322",    yearLevel: 10, school: "North School", sessionDay: "Monday",  assignedStaff: "Ellis", email: "student322@example.com",   passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 032",      parentEmail: "parent032@example.com",    parentMobile: "0400 000 000", dietary: null,       subjects: "General Mathematics, English, Visual Art" },
  { name: "Student 323",   yearLevel: 12, school: "North School", sessionDay: "Tuesday", assignedStaff: "Ellis", email: "student323@example.com",  passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 033",   parentEmail: "parent033@example.com", parentMobile: "0400 000 000", dietary: "Gluten Free", subjects: "Specialist Mathematics, Physics, English" },

  // ── Hill School · Monday (Drew) ───────────────────────
  { name: "Student 324", yearLevel: 12, school: "Hill School", sessionDay: "Monday", assignedStaff: "Drew",  email: "student324@example.com", passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 034",  parentEmail: "parent034@example.com",  parentMobile: "0400 000 000", dietary: null,       subjects: "Physics, Mathematical Methods, Engineering" },
  { name: "Student 119",   yearLevel: 11, school: "Hill School", sessionDay: "Monday", assignedStaff: "Drew",  email: "student119@example.com",   passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 035",  parentEmail: "parent035@example.com",  parentMobile: "0400 000 000", dietary: null,       subjects: "English, Chemistry, Biology" },

  // ── Hill School · Wednesday (Finley) ───────────────────
  { name: "Student 325",   yearLevel: 12, school: "Hill School", sessionDay: "Wednesday", assignedStaff: "Finley", email: "student325@example.com",   passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 036",    parentEmail: "parent036@example.com",    parentMobile: "0400 000 000", dietary: null,         subjects: "Mathematical Methods, Chemistry, Physics" },
  { name: "Student 326",  yearLevel: 11, school: "Hill School", sessionDay: "Wednesday", assignedStaff: "Finley", email: "student326@example.com",  passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 037",  parentEmail: "parent037@example.com",   parentMobile: "0400 000 000", dietary: null,         subjects: "English, Legal Studies, Modern History" },
  { name: "Student 327",   yearLevel: 10, school: "Hill School", sessionDay: "Wednesday", assignedStaff: "Finley", email: "student327@example.com",   passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 038",  parentEmail: "parent038@example.com", parentMobile: "0400 000 000", dietary: null,         subjects: "General Mathematics, Business, Geography" },

  // ── East School · Monday (Finley) ─────────────────────────────
  { name: "Student 328",     yearLevel: 11, school: "East School", sessionDay: "Monday", assignedStaff: "Finley", email: "student328@example.com",      passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", parentName: "Parent 039",  parentEmail: "parent039@example.com",   parentMobile: "0400 000 000", dietary: null,         subjects: "English, Mathematical Methods, Chemistry" },
];

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export const RESOURCE_SESSIONS: ResourceSession[] = [
  { school: "Lake School",       region: "Redlands",         caterer: "Lakeview Kitchen", day: "Tuesday",   managerName: "Alex",  managerEmail: "alex@example.com",  managerMobile: "0400 000 000", managerPasswordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", staffType: "manager", startTime: "4:00pm",  endTime: "7:00pm",  dinnerTime: "5:30pm", pickupTime: "5:30pm", yearLevels: "12, 11",        building: "Library" },
  { school: "Park School",               region: "South Brisbane",   caterer: "Noodle Kitchen",         day: "Tuesday",   managerName: "Blair", managerEmail: "blair@example.com", managerMobile: "0400 000 000", managerPasswordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", staffType: "manager", startTime: "4:30pm",  endTime: "7:30pm",  dinnerTime: "6:00pm", pickupTime: "6:00pm", yearLevels: "12, 11, 10, 9", building: "G Centre" },
  { school: "Park School",               region: "South Brisbane",   caterer: "Noodle Kitchen",         day: "Wednesday", managerName: "Gray",   managerEmail: "gray@example.com",   managerMobile: "0400 000 000", managerPasswordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", staffType: "tutor",   startTime: "4:30pm",  endTime: "7:30pm",  dinnerTime: "6:00pm", pickupTime: "6:00pm", yearLevels: "12, 11, 10, 9", building: "G Centre" },
  { school: "South School",     region: "South Brisbane",   caterer: "Noodle Kitchen",         day: "Thursday",  managerName: "Blair", managerEmail: "blair@example.com", managerMobile: "0400 000 000", managerPasswordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", staffType: "manager", startTime: "3:15pm",  endTime: "6:15pm",  dinnerTime: "4:45pm", pickupTime: "4:45pm", yearLevels: "12, 11, 10, 9", building: "Library" },
  { school: "West School", region: "West Brisbane",    caterer: "Sushi Kitchen",        day: "Monday",    managerName: "Casey", managerEmail: "casey@example.com", managerMobile: "0400 000 000", managerPasswordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", staffType: "manager", startTime: "3:30pm",  endTime: "6:30pm",  dinnerTime: "5:00pm", pickupTime: "5:00pm", yearLevels: "12, 11, 10, 9", building: "X Block" },
  { school: "West School", region: "West Brisbane",    caterer: "Sushi Kitchen",        day: "Tuesday",   managerName: "Casey", managerEmail: "casey@example.com", managerMobile: "0400 000 000", managerPasswordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", staffType: "manager", startTime: "3:30pm",  endTime: "6:30pm",  dinnerTime: "5:00pm", pickupTime: "5:00pm", yearLevels: "12, 11, 10, 9", building: "X Block" },
  { school: "West School", region: "West Brisbane",    caterer: "Sushi Kitchen",        day: "Thursday",  managerName: "Drew",  managerEmail: "drew@example.com",  managerMobile: "0400 000 000", managerPasswordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", staffType: "manager", startTime: "3:30pm",  endTime: "6:30pm",  dinnerTime: "5:00pm", pickupTime: "5:00pm", yearLevels: "12, 11, 10, 9", building: "X Block" },
  { school: "North School",                  region: "Central Brisbane", caterer: "Burrito Kitchen",           day: "Monday",    managerName: "Ellis", managerEmail: "ellis@example.com", managerMobile: "0400 000 000", managerPasswordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", staffType: "manager", startTime: "3:30pm",  endTime: "6:30pm",  dinnerTime: "5:00pm", pickupTime: "5:00pm", yearLevels: "12, 11, 10",    building: "Ella Building" },
  { school: "North School",                  region: "Central Brisbane", caterer: "Burrito Kitchen",           day: "Tuesday",   managerName: "Ellis", managerEmail: "ellis@example.com", managerMobile: "0400 000 000", managerPasswordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", staffType: "manager", startTime: "3:30pm",  endTime: "6:30pm",  dinnerTime: "5:00pm", pickupTime: "5:00pm", yearLevels: "12, 11, 10",    building: "Ella Building" },
  { school: "Hill School",    region: "Central Brisbane", caterer: "Burrito Kitchen",           day: "Monday",    managerName: "Drew",  managerEmail: "drew@example.com",  managerMobile: "0400 000 000", managerPasswordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", staffType: "manager", startTime: "3:30pm",  endTime: "6:30pm",  dinnerTime: "5:00pm", pickupTime: "5:00pm", yearLevels: "12, 11, 10",    building: "E Centre" },
  { school: "Hill School",    region: "Central Brisbane", caterer: "Burrito Kitchen",           day: "Wednesday", managerName: "Finley", managerEmail: "finley@example.com", managerMobile: "0400 000 000", managerPasswordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d", staffType: "tutor",   startTime: "3:30pm",  endTime: "6:30pm",  dinnerTime: "5:00pm", pickupTime: "5:00pm", yearLevels: "12, 11, 10",    building: "E Centre" },
];

export const RESOURCE_CATERERS: ResourceCaterer[] = [
  { name: "Lakeview Kitchen", region: "Redlands" },
  { name: "Noodle Kitchen",         region: "South Brisbane" },
  { name: "Sushi Kitchen",        region: "West Brisbane" },
  { name: "Burrito Kitchen",           region: "Central Brisbane" },
];

export const RESOURCE_MANAGERS = Array.from(
  new Map(
    RESOURCE_SESSIONS.map(s => [s.managerName, {
      name: s.managerName,
      email: s.managerEmail,
      mobile: s.managerMobile,
      passwordHash: s.managerPasswordHash,
      staffType: s.staffType,
    }])
  ).values()
);
