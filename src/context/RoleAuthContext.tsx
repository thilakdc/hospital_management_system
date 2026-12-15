import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ApiRequestError, roleHospitalApi, setRoleToken } from '../lib/roleApi';
import type { RoleSessionUser, UserRole } from '../types/roleHospital';

const SESSION_STORAGE_KEY = 'lifepulse_role_session_v1';
const LAST_EMAIL_KEY = 'lifepulse_last_login_email';
const LAST_ROLE_KEY = 'lifepulse_last_login_role';

function isTokenLocallyValid(token: string): boolean {
  try {
    const [payload] = token.split('.');
    if (!payload) return false;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const parsed = JSON.parse(atob(base64 + pad)) as { exp?: number };
    return Boolean(parsed.exp && Date.now() < parsed.exp);
  } catch {
    return false;
  }
}

function readStoredSession(): { token: string; user: RoleSessionUser } | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; user?: RoleSessionUser };
    if (!parsed.token || !parsed.user || !isTokenLocallyValid(parsed.token)) {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    setRoleToken(parsed.token, parsed.user.role);
    return { token: parsed.token, user: parsed.user };
  } catch {
    return null;
  }
}

export function getRememberedLoginDefaults(): { email: string; role: UserRole } {
  try {
    const email = localStorage.getItem(LAST_EMAIL_KEY) || '';
    const r = localStorage.getItem(LAST_ROLE_KEY) as UserRole | null;
    const role: UserRole = r && ['patient', 'doctor', 'admin'].includes(r) ? r : 'patient';
    return { email, role };
  } catch {
    return { email: '', role: 'patient' };
  }
}

function saveLoginDefaults(email: string, role: UserRole): void {
  try {
    localStorage.setItem(LAST_EMAIL_KEY, email.trim().toLowerCase());
    localStorage.setItem(LAST_ROLE_KEY, role);
  } catch {
    // ignore storage errors
  }
}

interface RoleAuthContextValue {
  sessionUser: RoleSessionUser | null;
  authBusy: boolean;
  authError: string | null;
  clearAuthError: () => void;
  loginWithRole: (email: string, password: string, role: UserRole) => Promise<RoleSessionUser>;
  registerPatient: (payload: {
    fullName: string;
    email: string;
    password: string;
    age: number;
    gender: string;
    phone: string;
    bloodGroup: string;
    medicalHistory: string;
  }) => Promise<RoleSessionUser>;
  consumeInitialOverview: <T>(role: UserRole) => T | null;
  logout: () => Promise<void>;
}

const RoleAuthContext = createContext<RoleAuthContextValue | null>(null);

export function RoleAuthProvider({ children }: { children: React.ReactNode }) {
  const initialSessionRef = useRef<{ token: string; user: RoleSessionUser } | null>(undefined as never);
  if (initialSessionRef.current === undefined) {
    initialSessionRef.current = readStoredSession();
  }

  const [sessionUser, setSessionUser] = useState<RoleSessionUser | null>(
    () => initialSessionRef.current?.user ?? null
  );
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const initialOverviewRef = useRef<{ role: UserRole; data: unknown } | null>(null);

  const persistSession = useCallback((token: string, user: RoleSessionUser, overview?: unknown) => {
    setRoleToken(token, user.role);
    if (overview) {
      initialOverviewRef.current = { role: user.role, data: overview };
    }
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ token, user }));
    } catch {
      // ignore storage errors
    }
    saveLoginDefaults(user.email, user.role);
    setSessionUser(user);
  }, []);

  // Silently validate any restored session against the server once on mount
  useEffect(() => {
    if (!initialSessionRef.current) return;
    roleHospitalApi.me().catch((err) => {
      if (err instanceof ApiRequestError && (err.status === 401 || err.status === 403)) {
        try {
          sessionStorage.removeItem(SESSION_STORAGE_KEY);
        } catch {
          // ignore
        }
        setRoleToken(null);
        setSessionUser(null);
      }
    });
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const consumeInitialOverview = useCallback(<T,>(role: UserRole): T | null => {
    if (initialOverviewRef.current && initialOverviewRef.current.role === role) {
      const data = initialOverviewRef.current.data as T;
      initialOverviewRef.current = null;
      return data;
    }
    return null;
  }, []);

  const loginWithRole = useCallback(
    async (email: string, password: string, role: UserRole) => {
      setAuthBusy(true);
      setAuthError(null);
      try {
        const res = await roleHospitalApi.login({ email, password, role });
        persistSession(res.token, res.user, res.overview ?? null);
        return res.user;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Login failed.';
        setAuthError(msg);
        throw err;
      } finally {
        setAuthBusy(false);
      }
    },
    [persistSession]
  );

  const registerPatient = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      age: number;
      gender: string;
      phone: string;
      bloodGroup: string;
      medicalHistory: string;
    }) => {
      setAuthBusy(true);
      setAuthError(null);
      try {
        const res = await roleHospitalApi.registerPatient({
          role: 'patient',
          ...payload,
        });
        persistSession(res.token, res.user, res.overview ?? null);
        return res.user;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Registration failed.';
        setAuthError(msg);
        throw err;
      } finally {
        setAuthBusy(false);
      }
    },
    [persistSession]
  );

  const logout = useCallback(async () => {
    initialOverviewRef.current = null;
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
    setRoleToken(null);
    setSessionUser(null);
    setAuthError(null);
    await roleHospitalApi.logout().catch(() => {});
  }, []);

  return (
    <RoleAuthContext.Provider
      value={{
        sessionUser,
        authBusy,
        authError,
        clearAuthError,
        loginWithRole,
        registerPatient,
        consumeInitialOverview,
        logout,
      }}
    >
      {children}
    </RoleAuthContext.Provider>
  );
}

export function useRoleAuth(): RoleAuthContextValue {
  const ctx = useContext(RoleAuthContext);
  if (!ctx) throw new Error('useRoleAuth must be used inside RoleAuthProvider');
  return ctx;
}
