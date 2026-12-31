import { useCallback, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'tepo:theme';
const THEME_EVENT = 'tepo:theme';

export function readStoredTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    // localStorage può essere negato in navigazione privata.
  }
  return 'light';
}

export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
}

export function registerLabel(theme: Theme): string {
  return theme === 'dark' ? 'Scuro' : 'Chiaro';
}

export function useTheme(): {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggle: (x?: number, y?: number) => void;
} {
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof document === 'undefined') return 'light';
    const current = document.documentElement.getAttribute('data-theme');
    if (current === 'light' || current === 'dark') return current;
    return readStoredTheme();
  });

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    applyTheme(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // niente
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(THEME_EVENT));
    }
  }, []);

  const toggle = useCallback(
    (x?: number, y?: number) => {
      const next: Theme =
        document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      const apply = () => {
        // Niente sfumature ordinarie durante il cambio: colori insieme.
        document.documentElement.classList.add('theme-switching');
        setTheme(next);
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            document.documentElement.classList.remove('theme-switching')
          )
        );
      };
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const startViewTransition = (
        document as Document & {
          startViewTransition?: (callback: () => void) => { ready: Promise<void> };
        }
      ).startViewTransition;
      if (!reduced && startViewTransition && x !== undefined && y !== undefined) {
        const transition = startViewTransition.call(document, apply);
        transition.ready
          .then(() => {
            const radius = Math.hypot(
              Math.max(x, window.innerWidth - x),
              Math.max(y, window.innerHeight - y)
            );
            document.documentElement.animate(
              {
                clipPath: [
                  `circle(0px at ${x}px ${y}px)`,
                  `circle(${radius}px at ${x}px ${y}px)`
                ]
              },
              { duration: 320, easing: 'cubic-bezier(0.2, 0, 0, 1)', pseudoElement: '::view-transition-new(root)' }
            );
          })
          .catch(() => undefined);
      } else {
        apply();
      }
    },
    [setTheme]
  );

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Sincronizza le istanze del hook quando il tema cambia altrove nella pagina.
  useEffect(() => {
    const onThemeChange = () => {
      const current = document.documentElement.getAttribute('data-theme');
      if (current === 'light' || current === 'dark') {
        setThemeState((previous) => (previous === current ? previous : current));
      }
    };
    window.addEventListener(THEME_EVENT, onThemeChange);
    window.addEventListener('storage', onThemeChange);
    return () => {
      window.removeEventListener(THEME_EVENT, onThemeChange);
      window.removeEventListener('storage', onThemeChange);
    };
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      if (event.newValue === 'light' || event.newValue === 'dark') {
        setThemeState(event.newValue);
        applyTheme(event.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return { theme, setTheme, toggle };
}
