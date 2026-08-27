import { createContext, useContext, useEffect, useState } from "react";
import { api, getToken, decodeToken } from "../api/client";

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  // restore session from a stored token on first load
  useEffect(() => {
    const t = getToken();
    if (t) {
      const p = decodeToken(t);
      if (p && (!p.exp || p.exp > Date.now())) setUser({ name: p.sub, role: p.role });
      else api.logout();
    }
    setReady(true);
  }, []);

  const login = async (username, password) => {
    const { user } = await api.login(username, password);
    setUser(user);
    return user;
  };
  const logout = () => { api.logout(); setUser(null); };

  return (
    <AuthCtx.Provider value={{ user, ready, login, logout, isAdmin: user?.role === "admin" }}>
      {children}
    </AuthCtx.Provider>
  );
}
