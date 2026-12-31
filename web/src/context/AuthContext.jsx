import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  apiRequest,
  setCsrfToken,
  setRefreshHandler,
  setSessionExpiredHandler,
} from '../lib/api.js';
import { DEFAULT_CONFIG } from '../lib/constants.js';
import { useI18n } from '../i18n/index.jsx';

const AuthContext = createContext(null);

const INITIAL_STATE = {
  status: 'loading',
  user: null,
  csrfToken: null,
  googleClientId: null,
  config: DEFAULT_CONFIG,
};

export function AuthProvider({ children }) {
  const { adoptPreference } = useI18n();
  const [state, setState] = useState(INITIAL_STATE);

  // Follow the saved profile language only when this browser has no explicit
  // EN/हिं choice yet; the language toggle always writes an explicit choice.
  useEffect(() => {
    if (state.user?.preferredLanguage) adoptPreference(state.user.preferredLanguage);
  }, [state.user?.preferredLanguage, adoptPreference]);

  const applySession = useCallback((data, previous) => {
    setCsrfToken(data.csrfToken);
    setState({
      status: 'ready',
      user: data.user ?? null,
      csrfToken: data.csrfToken,
      googleClientId: data.googleClientId ?? previous?.googleClientId ?? null,
      config: data.config ?? previous?.config ?? DEFAULT_CONFIG,
    });
  }, []);

  const refreshSession = useCallback(async () => {
    const data = await apiRequest('/auth/session', { retry: false });
    setCsrfToken(data.csrfToken);
    setState({
      status: 'ready',
      user: data.user ?? null,
      csrfToken: data.csrfToken,
      googleClientId: data.googleClientId ?? null,
      config: data.config ?? DEFAULT_CONFIG,
    });
    return data;
  }, []);

  useEffect(() => {
    setRefreshHandler(refreshSession);
    setSessionExpiredHandler(() => {
      setState((previous) => (previous.user ? { ...previous, user: null } : previous));
    });

    let cancelled = false;
    apiRequest('/auth/session', { retry: false })
      .then((data) => {
        if (cancelled) return;
        applySession(data);
      })
      .catch(() => {
        if (cancelled) return;
        setState((previous) => ({ ...previous, status: 'error' }));
      });

    return () => {
      cancelled = true;
      setRefreshHandler(null);
      setSessionExpiredHandler(null);
    };
  }, [applySession, refreshSession]);

  const login = useCallback(async (credentials) => {
    const data = await apiRequest('/auth/login', { method: 'POST', body: credentials });
    setState((previous) => {
      setCsrfToken(data.csrfToken);
      return {
        ...previous,
        status: 'ready',
        user: data.user,
        csrfToken: data.csrfToken,
      };
    });
    return data.user;
  }, []);

  const register = useCallback(async (details) => {
    const data = await apiRequest('/auth/register', { method: 'POST', body: details });
    setState((previous) => {
      setCsrfToken(data.csrfToken);
      return {
        ...previous,
        status: 'ready',
        user: data.user,
        csrfToken: data.csrfToken,
      };
    });
    return data.user;
  }, []);

  const loginWithGoogle = useCallback(async (credential) => {
    const data = await apiRequest('/auth/google', { method: 'POST', body: { credential } });
    setState((previous) => {
      setCsrfToken(data.csrfToken);
      return {
        ...previous,
        status: 'ready',
        user: data.user,
        csrfToken: data.csrfToken,
      };
    });
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } finally {
      await refreshSession().catch(() => {
        setState((previous) => ({ ...previous, user: null }));
      });
    }
  }, [refreshSession]);

  const updateProfile = useCallback(async (patch) => {
    const data = await apiRequest('/me', { method: 'PATCH', body: patch });
    setState((previous) => ({ ...previous, user: data.user }));
    return data.user;
  }, []);

  const value = useMemo(
    () => ({
      ...state,
      login,
      register,
      loginWithGoogle,
      logout,
      updateProfile,
      refreshSession,
    }),
    [state, login, register, loginWithGoogle, logout, updateProfile, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
