import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken } from './api.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!getToken());

  useEffect(() => {
    if (!getToken()) return;
    api('/api/auth/me').then((r) => setUser(r.user)).catch((e) => { if (e.status === 401) setToken(null); }).finally(() => setReady(true));
  }, []);

  const authenticate = useCallback(async (mode, form) => {
    const r = await api(`/api/auth/${mode}`, { method: 'POST', body: form, token: null });
    setToken(r.token);
    setUser(r.user);
    return r.user;
  }, []);
  const logout = useCallback(() => { setToken(null); setUser(null); }, []);

  const value = useMemo(() => ({ user, ready, authenticate, logout }), [user, ready, authenticate, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
