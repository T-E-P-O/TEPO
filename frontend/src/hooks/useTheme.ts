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
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const startViewTransition = (
        document as Document & {
          startViewTransition?: (callback: () => void) => {
            ready: Promise<void>;
            finished: Promise<void>;
          };
        }
      ).startViewTransition;
      const apply = () => {
        // Niente sfumature ordinarie durante il cambio: colori insieme.
        document.documentElement.classList.add('theme-switching');
        setTheme(next);
        if (reduced || !startViewTransition) {
          requestAnimationFrame(() =>
            requestAnimationFrame(() =>
              document.documentElement.classList.remove('theme-switching')
            )
          );
        }
      };
      const cx = x ?? window.innerWidth / 2;
      const cy = y ?? window.innerHeight / 2;
      if (!reduced && startViewTransition) {
        // Il nuovo snapshot nasce già ritagliato a raggio zero: senza
        // questa regola resta visibile un frame intero prima che
        // l'animazione JS parta, cioè il flash del tema finale.
        document.documentElement.style.setProperty('--theme-reveal-x', `${cx}px`);
        document.documentElement.style.setProperty('--theme-reveal-y', `${cy}px`);
        document.documentElement.classList.add('theme-reveal');
        const transition = startViewTransition.call(document, apply);
        const cleanup = () => {
          document.documentElement.classList.remove('theme-reveal', 'theme-switching');
          document.documentElement.style.removeProperty('--theme-reveal-x');
          document.documentElement.style.removeProperty('--theme-reveal-y');
        };
        transition.ready
          .then(() => {
            const radius = Math.hypot(
              Math.max(cx, window.innerWidth - cx),
              Math.max(cy, window.innerHeight - cy)
            );
            document.documentElement.animate(
              {
                clipPath: [
                  `circle(0px at ${cx}px ${cy}px)`,
                  `circle(${radius}px at ${cx}px ${cy}px)`
                ]
              },
              {
                duration: 560,
                easing: 'linear',
                // Senza fill, a fine animazione il clip torna al raggio
                // zero CSS per un frame prima della cleanup: flash del
                // tema precedente. Forwards tiene il cerchio pieno finché
                // la view transition non viene rimossa.
                fill: 'forwards',
                pseudoElement: '::view-transition-new(root)'
              }
            );
          })
          .catch(cleanup);
        transition.finished.then(cleanup).catch(cleanup);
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
