import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { firebaseAuth, googleAuthProvider } from '../lib/firebase';
import type { AuthUser } from '../types/kasirlaba';

interface AuthContextValue {
  user: AuthUser | null;
  sessionExpiresAt: string | null;
  isBooting: boolean;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  loginWithEmail: (email: string, password: string) => Promise<AuthUser>;
  loginWithGoogle: () => Promise<AuthUser>;
  logout: () => Promise<void>;
  updateUser: (nextUser: AuthUser) => void;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<string | null>(null);
  const [isBooting, setIsBooting] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  // Keep short-lived access token strictly in JS memory (never localStorage/sessionStorage)
  const accessTokenRef = useRef<string | null>(null);
  const refreshInFlightRef = useRef<Promise<string | null> | null>(null);

  const performSilentRefresh = useCallback(async (): Promise<string | null> => {
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }

    const promise = (async () => {
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'X-Requested-With': 'XMLHttpRequest',
          },
        });
        if (!res.ok) {
          accessTokenRef.current = null;
          setUser(null);
          setSessionExpiresAt(null);
          return null;
        }
        const data = await res.json();
        if (!data.authenticated || !data.accessToken || !data.user) {
          accessTokenRef.current = null;
          setUser(null);
          setSessionExpiresAt(null);
          return null;
        }
        accessTokenRef.current = data.accessToken;
        setUser(data.user);
        setSessionExpiresAt(data.sessionExpiresAt ?? null);
        return data.accessToken as string;
      } catch {
        accessTokenRef.current = null;
        setUser(null);
        setSessionExpiresAt(null);
        return null;
      } finally {
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = promise;
    return promise;
  }, []);

  // Restore persistent login automatically on mount
  useEffect(() => {
    let active = true;
    performSilentRefresh().finally(() => {
      if (active) setIsBooting(false);
    });
    return () => {
      active = false;
    };
  }, [performSilentRefresh]);

  // Proactive silent rotation every 12 minutes while tab is open
  useEffect(() => {
    if (!user) return;
    const interval = window.setInterval(() => {
      void performSilentRefresh();
    }, 12 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [user, performSilentRefresh]);

  const loginWithEmail = useCallback(async (email: string, password: string): Promise<AuthUser> => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ email, password }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Gagal masuk ke KasirLaba.');
    }

    accessTokenRef.current = data.accessToken;
    setUser(data.user);
    setSessionExpiresAt(data.sessionExpiresAt ?? null);
    setSessionNotice(null);
    return data.user as AuthUser;
  }, []);

  const loginWithGoogle = useCallback(async (): Promise<AuthUser> => {
    const credential = await signInWithPopup(firebaseAuth, googleAuthProvider);
    const idToken = await credential.user.getIdToken();
    const res = await fetch('/api/auth/firebase', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ idToken }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Gagal masuk dengan Google.');
    }

    accessTokenRef.current = data.accessToken;
    setUser(data.user);
    setSessionExpiresAt(data.sessionExpiresAt ?? null);
    setSessionNotice(null);
    return data.user as AuthUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      const headers: Record<string, string> = {
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (accessTokenRef.current) {
        headers.Authorization = `Bearer ${accessTokenRef.current}`;
      }
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
    } finally {
      accessTokenRef.current = null;
      setUser(null);
      setSessionExpiresAt(null);
    }
  }, []);

  const authFetch = useCallback(
    async (input: string, init: RequestInit = {}): Promise<Response> => {
      const makeHeaders = (token: string | null) => {
        const headers = new Headers(init.headers);
        headers.set('X-Requested-With', 'XMLHttpRequest');
        if (token) {
          headers.set('Authorization', `Bearer ${token}`);
        }
        return headers;
      };

      let token = accessTokenRef.current;
      if (!token) {
        token = await performSilentRefresh();
      }

      let response = await fetch(input, {
        ...init,
        credentials: 'include',
        headers: makeHeaders(token),
      });

      if (response.status === 403) {
        const cloned = response.clone();
        const body = await cloned.json().catch(() => ({}));
        if (body.code === 'ACCOUNT_INACTIVE' || body.code === 'TENANT_INACTIVE') {
          accessTokenRef.current = null;
          setUser(null);
          setSessionExpiresAt(null);
          setSessionNotice(
            body.error || 'Akun Anda telah dinonaktifkan. Hubungi Owner atau Super Admin.'
          );
          return response;
        }
      }

      if (response.status === 401) {
        const cloned = response.clone();
        const body = await cloned.json().catch(() => ({}));
        if (
          body.code === 'SESSION_REVOKED' ||
          body.code === 'SESSION_MISMATCH' ||
          body.code === 'SESSION_COOKIE_MISSING'
        ) {
          accessTokenRef.current = null;
          setUser(null);
          setSessionExpiresAt(null);
          setSessionNotice(body.error || 'Sesi Anda telah dicabut. Silakan masuk kembali.');
          return response;
        }

        const refreshed = await performSilentRefresh();
        if (refreshed) {
          response = await fetch(input, {
            ...init,
            credentials: 'include',
            headers: makeHeaders(refreshed),
          });
        } else {
          setSessionNotice('Sesi login Anda telah berakhir. Silakan masuk kembali.');
        }
      }

      return response;
    },
    [performSilentRefresh]
  );

  const updateUser = useCallback((nextUser: AuthUser) => {
    setUser(nextUser);
  }, []);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        sessionExpiresAt,
        isBooting,
        sessionNotice,
        clearSessionNotice,
        loginWithEmail,
        loginWithGoogle,
        logout,
        updateUser,
        authFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
