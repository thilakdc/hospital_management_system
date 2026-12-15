import React, { createContext, useCallback, useContext, useState } from 'react';
import { roleHospitalApi, setRoleToken } from '../lib/roleApi';
import type { RoleSessionUser, UserRole } from '../types/roleHospital';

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
  logout: () => Promise<void>;
}

const RoleAuthContext = createContext<RoleAuthContextValue | null>(null);

export function RoleAuthProvider({ children }: { children: React.ReactNode }) {
  const [sessionUser, setSessionUser] = useState<RoleSessionUser | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const loginWithRole = useCallback(async (email: string, password: string, role: UserRole) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await roleHospitalApi.login({ email, password, role });
      setRoleToken(res.token, res.user.role);
      setSessionUser(res.user);
      return res.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed.';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthBusy(false);
    }
  }, []);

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
        setRoleToken(res.token, res.user.role);
        setSessionUser(res.user);
        return res.user;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Registration failed.';
        setAuthError(msg);
        throw err;
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const logout = useCallback(async () => {
    await roleHospitalApi.logout().catch(() => {});
    setRoleToken(null);
    setSessionUser(null);
    setAuthError(null);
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
