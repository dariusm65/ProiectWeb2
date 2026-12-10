import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react';
import {
  getCurrentUser,
  registerAccount,
  signIn,
  signOut,
  type SessionUser
} from '../api/client';

export type ThemeMode = 'light' | 'dark';

interface AuthContextValue {
  user: SessionUser | null;
  loading: boolean;
  theme: ThemeMode;
  toggleTheme: () => void;
  login: (email: string, password: string) => Promise<SessionUser>;
  register: (email: string, password: string) => Promise<SessionUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function detectInitialTheme(): ThemeMode {
  const saved = window.localStorage.getItem('p39_theme');
  if (saved === 'light' || saved === 'dark') {
    return saved;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [theme, setTheme] = useState<ThemeMode>(detectInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('p39_theme', theme);
  }, [theme]);

  const refreshSession = useCallback(async () => {
    setLoading(true);
    try {
      const current = await getCurrentUser();
      setUser(current);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const signedIn = await signIn(email, password);
    setUser(signedIn);
    return signedIn;
  }, []);

  const register = useCallback(async (email: string, password: string) => {
    const created = await registerAccount(email, password);
    setUser(created);
    return created;
  }, []);

  const logout = useCallback(async () => {
    await signOut();
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      theme,
      toggleTheme,
      login,
      register,
      logout,
      refreshSession
    }),
    [user, loading, theme, toggleTheme, login, register, logout, refreshSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
