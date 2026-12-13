import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User, Language, AppContextType } from '../types';

// Keep a single context instance across hot reloads so provider and consumers always match.
const globalKey = '__tchukiAppContext';
const appContextGlobal = globalThis as typeof globalThis & {
  __tchukiAppContext?: React.Context<AppContextType | undefined>;
};
const AppContext: React.Context<AppContextType | undefined> =
  appContextGlobal[globalKey] ?? (appContextGlobal[globalKey] = createContext<AppContextType | undefined>(undefined));

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [language, setLanguage] = useState<Language>(() => {
    const saved = localStorage.getItem('language');
    return (saved as Language) || 'en';
  });

  useEffect(() => {
    localStorage.setItem('language', language);
  }, [language]);

  useEffect(() => {
    const savedUser = localStorage.getItem('user');
    if (!savedUser) return;
    let parsed: User;
    try {
      parsed = JSON.parse(savedUser);
    } catch {
      localStorage.removeItem('user');
      return;
    }
    setUser(parsed);
    fetch('/api/auth')
      .then(async (response) => {
        if (response.status === 401) return null;
        if (!response.ok) throw new Error(`Session validation failed with status ${response.status}`);
        const result = (await response.json()) as { user?: User };
        return result.user || null;
      })
      .then((authenticatedUser) => {
        if (authenticatedUser) {
          setUser(authenticatedUser);
        } else {
          setUser(null);
        }
      })
      .catch((error: unknown) => {
        console.error('[auth] Session validation failed:', error);
        setUser(null);
      });
  }, []);

  const t = useCallback((en: string, ny: string) => {
    return language === 'ny' ? ny : en;
  }, [language]);

  const logout = useCallback(() => {
    setUser(null);
    void fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    }).catch((error: unknown) => {
      console.error('[auth] Could not clear server session:', error);
    });
    localStorage.removeItem('user');
    // Returning to the welcome home page after signing out, not the login screen.
    localStorage.removeItem('tchuki_welcome_seen');
  }, []);

  const value: AppContextType = {
    user,
    language,
    setUser: (newUser) => {
      setUser(newUser);
      if (newUser) {
        localStorage.setItem('user', JSON.stringify(newUser));
      } else {
        localStorage.removeItem('user');
      }
    },
    setLanguage,
    t,
    logout,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within AppProvider');
  }
  return context;
}
