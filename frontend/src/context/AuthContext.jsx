import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authAPI } from '../services/api';
import { sessionStore } from '../utils/sessionStore';

const AuthContext = createContext(null);

const TOKEN_KEY = 'college-placement_token';
const USER_KEY  = 'college-placement_user';

export const AuthProvider = ({ children }) => {
  const [user,    setUser]    = useState(null);
  const [token,   setToken]   = useState(null);
  const [loading, setLoading] = useState(true);

  /* ─────────────────────────────────────────
     Bootstrap — runs once on app mount
     Reads persisted session and verifies token
  ───────────────────────────────────────── */
  useEffect(() => {
    const bootstrap = async () => {
      try {
        await sessionStore.hydrate();
        const { token: storedToken, user: cachedUser } = await sessionStore.getSession();

        if (!storedToken) {
          // No token at all — user is logged out
          setLoading(false);
          return;
        }

        // We have a token. Set state from cache immediately so the UI
        // doesn't flash a redirect to /login while getMe() is in-flight.
        setToken(storedToken);
        setUser(cachedUser);
        setLoading(false); // unblock ProtectedRoute NOW

        // Verify token with server in background (silent refresh)
        try {
          const { data } = await authAPI.getMe(storedToken);
          setUser(data.user);
          await sessionStore.setUser(data.user);
        } catch (verifyErr) {
          const status = verifyErr?.response?.status;
          if (status === 401 || status === 403) {
            // Token is invalid/expired — clear everything
            localStorage.removeItem(TOKEN_KEY);
            localStorage.removeItem(USER_KEY);
            setToken(null);
            setUser(null);
            await sessionStore.clearSession();
          }
          // On network errors / 500 / CORS: keep the cached session
          // so users stay logged in when backend is temporarily unavailable
        }
      } catch {
        setLoading(false);
      }
    };

    bootstrap();
  }, []);

  /* ─────────────────────────────────────────
     login — called from LoginPage
  ───────────────────────────────────────── */
  const login = useCallback(async (credentials) => {
    const { data } = await authAPI.login(credentials);

    // Write to localStorage synchronously FIRST — the axios interceptor reads
    // this key on every request, so it must be available before navigate() fires
    localStorage.setItem(TOKEN_KEY, data.token);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));

    // Update React state
    setToken(data.token);
    setUser(data.user);

    // Persist via sessionStore (async, but localStorage is already written)
    await sessionStore.setSession({ token: data.token, user: data.user });

    return data;
  }, []);

  /* ─────────────────────────────────────────
     register
  ───────────────────────────────────────── */
  const register = useCallback(async (formData) => {
    const { data } = await authAPI.register(formData);

    localStorage.setItem(TOKEN_KEY, data.token);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));

    setToken(data.token);
    setUser(data.user);

    await sessionStore.setSession({ token: data.token, user: data.user });

    return data;
  }, []);

  /* ─────────────────────────────────────────
     logout
  ───────────────────────────────────────── */
  const logout = useCallback(async () => {
    try { await authAPI.logout(); } catch { /* ignore server errors on logout */ }

    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);

    setToken(null);
    setUser(null);

    await sessionStore.clearSession();
  }, []);

  /* ─────────────────────────────────────────
     updateUser — for profile edits
  ───────────────────────────────────────── */
  const updateUser = useCallback((updated) => {
    setUser(updated);
    return sessionStore.setUser(updated);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        register,
        logout,
        updateUser,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
