import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, formatApiError, setToken } from './api';
import type { User } from './types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Store a session returned by an endpoint that signs the user in (accept invitation). */
  adoptSession: (token: string, user: User) => void;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api<{ user: User }>('/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    api<{ user: User }>('/auth/me')
      .then((data) => {
        if (alive) setUser(data.user);
      })
      .catch(() => {
        if (alive) setUser(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    const onUnauthorized = () => setUser(null);
    window.addEventListener('tatami:unauthorized', onUnauthorized);
    return () => {
      alive = false;
      window.removeEventListener('tatami:unauthorized', onUnauthorized);
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    try {
      const data = await api<{ token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      // Never show the previous account's cached competitions or roles.
      queryClient.clear();
      setToken(data.token);
      setUser(data.user);
    } catch (error) {
      throw new Error(formatApiError(error));
    }
  }, [queryClient]);

  const adoptSession = useCallback((token: string, nextUser: User) => {
    queryClient.clear();
    setToken(token);
    setUser(nextUser);
  }, [queryClient]);

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // ignore network failures on logout
    }
    queryClient.clear();
    setToken(null);
    setUser(null);
  }, [queryClient]);

  const value = useMemo(
    () => ({ user, loading, login, adoptSession, logout, refresh }),
    [user, loading, login, adoptSession, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth harus dipakai di dalam AuthProvider.');
  return context;
}
