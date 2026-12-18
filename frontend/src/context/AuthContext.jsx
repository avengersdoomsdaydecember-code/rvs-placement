import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authAPI } from '../services/api';

// ─── Storage keys ───────────────────────────────────────────────────────────
// Use simple keys — no prefix confusion, no migration logic
const TOKEN_KEY = 'rvscp_token';
const USER_KEY  = 'rvscp_user';

const storage = {
  getToken: ()        => localStorage.getItem(TOKEN_KEY),
  getUser:  ()        => { try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch { return null; } },
  set:      (t, u)    => { localStorage.setItem(TOKEN_KEY, t); localStorage.setItem(USER_KEY, JSON.stringify(u)); },
  clear:    ()        => { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); },
};

// ─── Context ─────────────────────────────────────────────────────────────────
const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user,    setUser]    = useState(null);
  const [token,   setToken]   = useState(null);
  const [loading, setLoading] = useState(true);

  // ── Bootstrap: read session from localStorage on app start ──────────────
  useEffect(() => {
    const bootstrap = async () => {
      const storedToken = storage.getToken();
      const cachedUser  = storage.getUser();

      if (!storedToken) {
        // No token — user is logged out
        setLoading(false);
        return;
      }

      // We have a token and cached user — unblock the UI immediately
      setToken(storedToken);
      setUser(cachedUser);
      setLoading(false); // ← ProtectedRoute can render now, no /login bounce

      // Silently verify token with server in background
      try {
        const { data } = await authAPI.getMe(storedToken);
        setUser(data.user);
        storage.set(storedToken, data.user);
      } catch (err) {
        const status = err?.response?.status;
        if (status === 401 || status === 403) {
          // Token truly invalid/expired — log out
          storage.clear();
          setToken(null);
          setUser(null);
        }
        // Network errors, 500, CORS: keep the cached session
      }
    };

    bootstrap();
  }, []);

  // ── login ────────────────────────────────────────────────────────────────
  const login = useCallback(async (credentials) => {
    const { data } = await authAPI.login(credentials);

    // Persist immediately — axios interceptor reads TOKEN_KEY before every request
    storage.set(data.token, data.user);
    setToken(data.token);
    setUser(data.user);

    return data;
  }, []);

  // ── register ─────────────────────────────────────────────────────────────
  const register = useCallback(async (formData) => {
    const { data } = await authAPI.register(formData);
    storage.set(data.token, data.user);
    setToken(data.token);
    setUser(data.user);
    return data;
  }, []);

  // ── logout ───────────────────────────────────────────────────────────────
  const logout = useCallback(async () => {
    try { await authAPI.logout(); } catch { /* ignore */ }
    storage.clear();
    setToken(null);
    setUser(null);
  }, []);

  // ── updateUser ───────────────────────────────────────────────────────────
  const updateUser = useCallback((updated) => {
    setUser(updated);
    const t = storage.getToken();
    if (t) storage.set(t, updated);
  }, []);

  return (
    <AuthContext.Provider value={{
      user,
      token,
      loading,
      isAuthenticated: !!user,
      login,
      register,
      logout,
      updateUser,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
