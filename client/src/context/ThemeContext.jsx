import { createContext, useContext, useEffect, useMemo, useState } from 'react';

export const THEMES = [
  { id: 'dark', label: 'Dark', swatch: 'linear-gradient(135deg,#17191f 50%,#d4f25a 50%)' },
  { id: 'light', label: 'Light', swatch: 'linear-gradient(135deg,#eceef8 50%,#0e0f0c 50%)' },
  { id: 'ocean', label: 'Ocean', swatch: 'linear-gradient(135deg,#e2edf5 50%,#0b1b2e 50%)' },
  { id: 'system', label: 'Follow system', swatch: 'linear-gradient(90deg,#eceef8 50%,#17191f 50%)' },
];

const ThemeContext = createContext(null);
const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function readSaved() {
  try {
    return localStorage.getItem('theme') || 'dark';
  } catch {
    return 'dark';
  }
}

/** Dark (default) / Light / Ocean / Follow system (scope §11). Saved per browser. */
export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(readSaved);
  const [systemDark, setSystemDark] = useState(() => !!media?.matches);

  useEffect(() => {
    if (!media) return;
    const onChange = (e) => setSystemDark(e.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const resolved = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
    try {
      localStorage.setItem('theme', theme);
    } catch {
      /* private mode: the theme still applies for this visit */
    }
  }, [theme, resolved]);

  const value = useMemo(() => ({ theme, resolved, setTheme }), [theme, resolved]);
  return <ThemeContext.Provider value={value}>
  {children}
  </ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
