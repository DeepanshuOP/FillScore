'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { authFetch } from '../lib/authFetch';
import { apiBase } from '../lib/apiBase';

type User = {
  userId: string;
  email?: string;
  plan?: string;
  emailVerified?: boolean;
};

type AuthContextType = {
  accessToken: string | null;
  user: User | null;
  isLoading: boolean;
  login: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshAccessToken: () => Promise<string | null>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchMe = async (token: string) => {
    try {
      const baseUrl = apiBase();
      const res = await authFetch(`${baseUrl}/auth/me`, {}, {
        accessToken: token,
        refreshAccessToken: async () => null // don't try to refresh during /me
      });
      if (res.ok) {
        const data = await res.json();
        setUser(data);
      }
    } catch (err) {
      console.error('Failed to fetch /me:', err);
    }
  };

  const refreshAccessToken = async (): Promise<string | null> => {
    try {
      const baseUrl = apiBase();
      const res = await fetch(`${baseUrl}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      // 204: the visitor has no session cookie at all (signed out). Nothing to read, nothing to log.
      if (res.status === 204) return null;
      if (res.ok) {
        const data = await res.json();
        setAccessToken(data.accessToken);
        await fetchMe(data.accessToken);
        return data.accessToken;
      }
    } catch {
      // The API could not be reached at all (not started, refused, offline). For a silent refresh that means "no session": the page is
      // signed out and says nothing. Logging it made the Next.js dev overlay show "1 Issue" on every page, the design-lab pages included.
    }
    return null;
  };

  useEffect(() => {
    // On mount, silently try to refresh token
    refreshAccessToken().finally(() => {
      setIsLoading(false);
    });
  }, []);

  const login = async (token: string) => {
    setAccessToken(token);
    await fetchMe(token);
  };

  const logout = async () => {
    try {
      const baseUrl = apiBase();
      await fetch(`${baseUrl}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch (err) {
      console.error('Logout failed:', err);
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ accessToken, user, isLoading, login, logout, refreshAccessToken }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
