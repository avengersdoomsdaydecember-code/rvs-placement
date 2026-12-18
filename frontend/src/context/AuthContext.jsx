import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authAPI } from '../services/api';
import { sessionStore } from '../utils/sessionStore';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user,    setUser]    = useState(null);
  const [token,   setToken]   = useState(null);
  const [loading, setLoading] = useState(true);

  /* ── Verify token on mount ── */
  useEffect(() => {
    const bootstrap = async () => {
      await sessionStore.hydrate();
      const { token: storedToken, user: cachedUser } = await sessionStore.getSession();
      setToken(storedToken);
      setUser(cachedUser);

      if (!storedToken) { setLoading(false); return; }

      // If we have both token and cached user, mark loading done immediately
      // so ProtectedRoute doesn't bounce the user back to /login.
      // Then verify in background and update user silently.
      if (cachedUser) { setLoading(false); }

      try {
        // Explicitly pass token in header for getMe — ensures it works
        // even when the httpOnly cookie is blocked (cross-origin tunnel)
        const { data } = await authAPI.getMe(storedToken);
        setUser(data.user);
        await sessionStore.setUser(data.user);
      } catch (err) {
        const status = err?.response?.status;
        // Only clear session if 401 AND we have no cached user to fall back on
        // If we have a cached user, keep them logged in (backend may be temporarily down)
        if ((status === 401 || status === 403) && !cachedUser) {
          setUser(null);
          setToken(null);
          await sessionStore.clearSession();
        }
        // For any other error or when cachedUser exists, keep the session alive
      } finally {
        setLoading(false);
      }
    };
    bootstrap();
  }, []); // run once on mount

  const login = useCallback(async (credentials) => {
    const { data } = await authAPI.login(credentials);
    // Write token synchronously first so axios interceptor picks it up immediately
    // before any page navigation triggers API calls
    localStorage.setItem('college-placement_token', data.token);
    localStorage.setItem('college-placement_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    await sessionStore.setSession({ token: data.token, user: data.user });
    return data;
  }, []);

  const register = useCallback(async (formData) => {
    const { data } = await authAPI.register(formData);
    localStorage.setItem('college-placement_token', data.token);
    localStorage.setItem('college-placement_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    await sessionStore.setSession({ token: data.token, user: data.user });
    return data;
  }, []);

  const logout = useCallback(async () => {
    try { await authAPI.logout(); } catch { /* ignore */ }
    localStorage.removeItem('college-placement_token');
    localStorage.removeItem('college-placement_user');
    setUser(null);
    setToken(null);
    await sessionStore.clearSession();
  }, []);

  const updateUser = useCallback((updated) => {
    setUser(updated);
    return sessionStore.setUser(updated);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, logout, updateUser, isAuthenticated: !!user }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
