import { createContext, useContext, useState, useEffect } from "react";

export type AuthRole = "none" | "admin" | "student" | "staff";
export type StaffType = "manager" | "tutor";

export type AuthState =
  | { role: "none" }
  | { role: "admin" }
  | { role: "student"; studentEmail: string; studentName: string; school: string; yearLevel: number }
  | { role: "staff"; managerName: string; managerMobile: string; staffType: StaffType };

interface AuthContextType {
  auth: AuthState;
  loginAdmin(): void;
  loginStudent(email: string, name: string, school: string, yearLevel: number): void;
  loginStaff(name: string, mobile: string, staffType: StaffType): void;
  logout(): void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [auth, setAuth] = useState<AuthState>(() => {
    try {
      const stored = localStorage.getItem("catering_auth");
      if (stored) return JSON.parse(stored);
    } catch {}
    return { role: "none" };
  });

  useEffect(() => {
    localStorage.setItem("catering_auth", JSON.stringify(auth));
  }, [auth]);

  return (
    <AuthContext.Provider value={{
      auth,
      loginAdmin: () => setAuth({ role: "admin" }),
      loginStudent: (email, name, school, yearLevel) =>
        setAuth({ role: "student", studentEmail: email, studentName: name, school, yearLevel }),
      loginStaff: (name, mobile, staffType) =>
        setAuth({ role: "staff", managerName: name, managerMobile: mobile, staffType }),
      logout: () => setAuth({ role: "none" }),
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
