import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api, {
  getApiBaseUrl,
  ORG_STORAGE_KEY,
  registerUnauthorizedHandler,
  USER_STORAGE_KEY,
} from '../services/api';
import {
  deleteSecureToken,
  getSecureToken,
  setSecureToken,
} from '../utils/secureStorage';
import { Organization, User } from '../types';

interface AuthContextValue {
  user: User | null;
  organization: Organization | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  login: (token: string, user: User, organization: Organization | null) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  organization: null,
  token: null,
  isAuthenticated: false,
  isLoading: true,
  sessionNotice: null,
  clearSessionNotice: () => {},
  login: async () => {},
  logout: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const clearSession = useCallback(async (notice?: string) => {
    setToken(null);
    setUser(null);
    setOrganization(null);
    if (notice) setSessionNotice(notice);
    await deleteSecureToken();
    await AsyncStorage.multiRemove([USER_STORAGE_KEY, ORG_STORAGE_KEY]);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler((reason) => {
      void clearSession(reason || 'Your session has expired. Please sign in again.');
    });
    return () => registerUnauthorizedHandler(null);
  }, [clearSession]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await getApiBaseUrl();
        const [savedToken, savedUser, savedOrg] = await Promise.all([
          getSecureToken(),
          AsyncStorage.getItem(USER_STORAGE_KEY),
          AsyncStorage.getItem(ORG_STORAGE_KEY),
        ]);
        if (!mounted) return;

        if (savedToken && savedUser) {
          setToken(savedToken);
          setUser(JSON.parse(savedUser));
          if (savedOrg) setOrganization(JSON.parse(savedOrg));

          try {
            const meRes = await api.get('/auth/me');
            if (mounted && meRes.data?.data?.user) {
              setUser(meRes.data.data.user);
              await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(meRes.data.data.user));
              if (meRes.data.data.organization) {
                setOrganization(meRes.data.data.organization);
                await AsyncStorage.setItem(
                  ORG_STORAGE_KEY,
                  JSON.stringify(meRes.data.data.organization)
                );
              }
            }
          } catch {
            // 401 is handled by interceptor (clears session & sets notice); offline keeps cached state
          }
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  const login = async (newToken: string, newUser: User, newOrg: Organization | null) => {
    setSessionNotice(null);
    setToken(newToken);
    setUser(newUser);
    setOrganization(newOrg);
    await setSecureToken(newToken);
    await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(newUser));
    if (newOrg) {
      await AsyncStorage.setItem(ORG_STORAGE_KEY, JSON.stringify(newOrg));
    } else {
      await AsyncStorage.removeItem(ORG_STORAGE_KEY);
    }
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore network error during logout
    }
    await clearSession();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        token,
        isAuthenticated: Boolean(token && user),
        isLoading,
        sessionNotice,
        clearSessionNotice: () => setSessionNotice(null),
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
