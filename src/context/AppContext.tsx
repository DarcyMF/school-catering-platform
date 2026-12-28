import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from "react";
import { dataService } from "../services/dataService";
import type { Student, Session, Caterer, School, OnsiteManager, Exclusion, Absence, Order, MealRequest, WeeklyMenuConfig } from "../types";

interface AppState {
  students: Student[];
  sessions: Session[];
  caterers: Caterer[];
  schools: School[];
  managers: OnsiteManager[];
  exclusions: Exclusion[];
  absences: Absence[];
  orders: Order[];
  mealRequests: MealRequest[];
  weeklyMenuConfigs: WeeklyMenuConfig[];
  loading: boolean;
  searchQuery: string;
  searchResults: SearchResult[];
  searchOpen: boolean;
  recentSearches: string[];
}

interface SearchResult {
  type: "school" | "session" | "student" | "caterer" | "manager";
  id: string;
  label: string;
  subtitle: string;
}

interface AppContextValue extends AppState {
  refresh: () => Promise<void>;
  setSearchQuery: (q: string) => void;
  setSearchOpen: (open: boolean) => void;
}

const AppContext = createContext<AppContextValue>(null!);

export function useApp() { return useContext(AppContext); }

function fuzzyMatch(text: string, query: string): boolean {
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (t.includes(q)) return true;
  let qi = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) qi++;
  }
  return qi === q.length;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>({
    students: [], sessions: [], caterers: [], schools: [],
    managers: [], exclusions: [], absences: [], orders: [], mealRequests: [], weeklyMenuConfigs: [],
    loading: true, searchQuery: "", searchResults: [], searchOpen: false,
    recentSearches: JSON.parse(localStorage.getItem("catering_recent_searches") ?? "[]"),
  });

  const refresh = useCallback(async () => {
    setState(s => ({ ...s, loading: true }));
    try {
      const [data] = await Promise.all([
        Promise.all([
          dataService.getStudents(), dataService.getSessions(), dataService.getCaterers(),
          dataService.getSchools(), dataService.getOnsiteManagers(),
          dataService.getExclusions(), dataService.getAbsences(), dataService.getOrders(),
          dataService.getMealRequests(), dataService.getWeeklyMenuConfigs(),
        ]),
        new Promise(r => setTimeout(r, 350)),
      ]);
      const [students, sessions, caterers, schools, managers, exclusions, absences, orders, mealRequests, weeklyMenuConfigs] = data;
      setState(s => ({ ...s, students, sessions, caterers, schools, managers, exclusions, absences, orders, mealRequests, weeklyMenuConfigs, loading: false }));
    } catch (e) {
      setState(s => ({ ...s, loading: false }));
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const schoolName = (id: string) => state.schools.find(s => s.id === id)?.name ?? id;

  const setSearchQuery = useCallback((q: string) => {
    setState(s => {
      if (!q.trim()) return { ...s, searchQuery: q, searchResults: [] };

      const results: SearchResult[] = [];

      for (const school of s.schools) {
        if (fuzzyMatch(school.name, q)) results.push({ type: "school", id: school.id, label: school.name, subtitle: school.address });
      }
      for (const session of s.sessions) {
        if (fuzzyMatch(schoolName(session.school) + " " + session.dayOfWeek + " " + session.building, q))
          results.push({ type: "session", id: session.id, label: `${schoolName(session.school)} - ${session.dayOfWeek}`, subtitle: `${session.startTime}-${session.endTime} · ${session.building} ${session.room}` });
      }
      for (const student of s.students) {
        if (fuzzyMatch(student.name + " " + schoolName(student.school), q))
          results.push({ type: "student", id: student.id, label: student.name, subtitle: `Year ${student.yearLevel} · ${schoolName(student.school)}` });
      }
      for (const caterer of s.caterers) {
        if (fuzzyMatch(caterer.name + " " + caterer.contactPerson, q))
          results.push({ type: "caterer", id: caterer.id, label: caterer.name, subtitle: caterer.contactPerson });
      }
      for (const manager of s.managers) {
        if (fuzzyMatch(manager.name + " " + schoolName(manager.schoolId), q))
          results.push({ type: "manager", id: manager.id, label: manager.name, subtitle: schoolName(manager.schoolId) });
      }

      return { ...s, searchQuery: q, searchResults: results.slice(0, 20) };
    });
  }, [schoolName]);

  const setSearchOpen = useCallback((open: boolean) => {
    setState(s => ({ ...s, searchOpen: open }));
  }, []);

  return (
    <AppContext.Provider value={{ ...state, refresh, setSearchQuery, setSearchOpen }}>
      {children}
    </AppContext.Provider>
  );
}
