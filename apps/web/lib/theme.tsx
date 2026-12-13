'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark';
export type AccentName = 'sage' | 'slate' | 'clay' | 'plum';
export type NavPosition = 'top' | 'left';

export const ACCENTS: readonly { name: AccentName; label: string; swatch: string }[] = [
  { name: 'sage', label: 'Sage', swatch: '#3d6b60' },
  { name: 'slate', label: 'Slate', swatch: '#3f5a7a' },
  { name: 'clay', label: 'Clay', swatch: '#8a5a44' },
  { name: 'plum', label: 'Plum', swatch: '#5e4b6e' },
];

const THEME_KEY = 'mingpos-theme';
const ACCENT_KEY = 'mingpos-accent';
const NAV_KEY = 'mingpos-nav';
const SIDEBAR_COLLAPSED_KEY = 'mingpos-sidebar-collapsed';

interface AppearanceContextValue {
  theme: ThemeMode;
  accent: AccentName;
  navPosition: NavPosition;
  sidebarCollapsed: boolean;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
  setAccent: (next: AccentName) => void;
  setNavPosition: (next: NavPosition) => void;
  setSidebarCollapsed: (next: boolean) => void;
  toggleSidebarCollapsed: () => void;
}

const AppearanceContext = createContext<AppearanceContextValue>({
  theme: 'dark',
  accent: 'sage',
  navPosition: 'left',
  sidebarCollapsed: false,
  setTheme: () => {},
  toggleTheme: () => {},
  setAccent: () => {},
  setNavPosition: () => {},
  setSidebarCollapsed: () => {},
  toggleSidebarCollapsed: () => {},
});

export function parseAccent(value: string | null | undefined): AccentName {
  return value === 'slate' || value === 'clay' || value === 'plum' ? value : 'sage';
}

export function parseNavPosition(value: string | null | undefined): NavPosition {
  return value === 'top' ? 'top' : 'left';
}

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage write errors in restricted contexts.
  }
}

function applyTheme(theme: ThemeMode): void {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.setAttribute('data-theme', 'dark');
  } else {
    root.removeAttribute('data-theme');
  }
}

function applyAccent(accent: AccentName): void {
  const root = document.documentElement;
  if (accent === 'sage') {
    root.removeAttribute('data-accent');
  } else {
    root.setAttribute('data-accent', accent);
  }
}

function applySidebarCollapsed(collapsed: boolean): void {
  const root = document.documentElement;
  if (collapsed) {
    root.setAttribute('data-sidebar-collapsed', 'true');
  } else {
    root.removeAttribute('data-sidebar-collapsed');
  }
}

export function ThemeProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [theme, setThemeState] = useState<ThemeMode>('dark');
  const [accent, setAccentState] = useState<AccentName>('sage');
  const [navPosition, setNavState] = useState<NavPosition>('left');
  const [sidebarCollapsed, setSidebarCollapsedState] = useState<boolean>(false);

  useEffect(() => {
    const initialTheme: ThemeMode = readStored(THEME_KEY) === 'light' ? 'light' : 'dark';
    const initialAccent = parseAccent(readStored(ACCENT_KEY));
    const initialNav = parseNavPosition(readStored(NAV_KEY));
    const initialCollapsed = readStored(SIDEBAR_COLLAPSED_KEY) === 'true';
    setThemeState(initialTheme);
    setAccentState(initialAccent);
    setNavState(initialNav);
    setSidebarCollapsedState(initialCollapsed);
    applyTheme(initialTheme);
    applyAccent(initialAccent);
    applySidebarCollapsed(initialCollapsed);
    document.documentElement.setAttribute('data-nav', initialNav);
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    applyTheme(next);
    writeStored(THEME_KEY, next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((current) => {
      const next: ThemeMode = current === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      writeStored(THEME_KEY, next);
      return next;
    });
  }, []);

  const setAccent = useCallback((next: AccentName) => {
    setAccentState(next);
    applyAccent(next);
    writeStored(ACCENT_KEY, next);
  }, []);

  const setNavPosition = useCallback((next: NavPosition) => {
    setNavState(next);
    document.documentElement.setAttribute('data-nav', next);
    writeStored(NAV_KEY, next);
  }, []);

  const setSidebarCollapsed = useCallback((next: boolean) => {
    setSidebarCollapsedState(next);
    applySidebarCollapsed(next);
    writeStored(SIDEBAR_COLLAPSED_KEY, String(next));
  }, []);

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsedState((current) => {
      const next = !current;
      applySidebarCollapsed(next);
      writeStored(SIDEBAR_COLLAPSED_KEY, String(next));
      return next;
    });
  }, []);

  return (
    <AppearanceContext.Provider
      value={{
        theme,
        accent,
        navPosition,
        sidebarCollapsed,
        setTheme,
        toggleTheme,
        setAccent,
        setNavPosition,
        setSidebarCollapsed,
        toggleSidebarCollapsed,
      }}
    >
      {children}
    </AppearanceContext.Provider>
  );
}

export function useTheme(): AppearanceContextValue {
  return useContext(AppearanceContext);
}
