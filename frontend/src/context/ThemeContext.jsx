import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ORG_ACCENT, accentColor, readThemePrefs, resolveMode, setAccentColor, setResolvedMode, writeThemePrefs } from '../lib/theme.js';

const ThemeContext = createContext(null);
const DARK_QUERY = '(prefers-color-scheme: dark)';
const systemIsDark = () => typeof window !== 'undefined' && !!window.matchMedia?.(DARK_QUERY).matches;

/** Owns the person's appearance choice (mode + accent), saves it in this browser and paints it onto <html>. */
export function ThemeProvider({ children }) {
  const [prefs, setPrefs] = useState(readThemePrefs);
  const [systemDark, setSystemDark] = useState(systemIsDark);
  const mode = resolveMode(prefs.mode, systemDark);

  useEffect(() => {
    const query = window.matchMedia?.(DARK_QUERY);
    if (!query) return undefined;
    const onChange = (e) => setSystemDark(e.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  useLayoutEffect(() => {
    setAccentColor(prefs.accent === ORG_ACCENT ? null : accentColor(prefs.accent));
    setResolvedMode(mode);
  }, [mode, prefs.accent]);

  const update = useCallback((patch) => setPrefs((current) => { const next = { ...current, ...patch }; writeThemePrefs(next); return next; }), []);
  const value = useMemo(() => ({
    mode: prefs.mode, accent: prefs.accent, resolvedMode: mode,
    setMode: (m) => update({ mode: m }), setAccent: (a) => update({ accent: a }),
    reset: () => update({ mode: 'light', accent: ORG_ACCENT }),
  }), [prefs, mode, update]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
};
