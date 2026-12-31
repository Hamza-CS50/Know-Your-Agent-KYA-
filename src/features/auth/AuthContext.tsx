import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, apiRequest, setAuthToken } from '../../api/client';
import type { AuthOrg, AuthUser } from '../../api/types';

interface AuthContextValue {
  user: AuthUser | null;
  organization: AuthOrg | null;
  loading: boolean;
  isReviewer: boolean;
  isAdmin: boolean;
  canWrite: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: {
    email: string;
    password: string;
    displayName: string;
    organizationName: string;
    domain?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organization, setOrganization] = useState<AuthOrg | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: AuthUser; organization: AuthOrg }>('/api/v1/auth/me');
      setUser(data.user);
      setOrganization(data.organization);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthToken(null);
        setUser(null);
        setOrganization(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiRequest<{
        token: string;
        user: AuthUser;
        organization: AuthOrg;
      }>('/api/v1/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setAuthToken(res.token);
      setUser(res.user);
      setOrganization(res.organization);
      qc.clear();
    },
    [qc],
  );

  const register = useCallback(
    async (input: {
      email: string;
      password: string;
      displayName: string;
      organizationName: string;
      domain?: string;
    }) => {
      const res = await apiRequest<{
        token: string;
        user: AuthUser;
        organization: AuthOrg;
      }>('/api/v1/auth/register', {
        method: 'POST',
        body: input,
      });
      setAuthToken(res.token);
      setUser(res.user);
      setOrganization(res.organization);
      qc.clear();
    },
    [qc],
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
      setUser(null);
      setOrganization(null);
      qc.clear();
    }
  }, [qc]);

  const role = user?.role;
  const isAdmin = role === 'owner' || role === 'admin';
  const isReviewer = isAdmin || role === 'security_officer';
  const canWrite = isReviewer || role === 'developer';

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        loading,
        isReviewer,
        isAdmin,
        canWrite,
        login,
        register,
        logout,
        refreshMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
