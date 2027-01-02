import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { findNavItem, NAV_ITEMS } from '../../lib/nav';
import { useSession } from '../../hooks/useSession';
import { formatDateTime } from '../../lib/format';
import { StatusBand } from './StatusBand';
import { SideNav } from './SideNav';
import { CommandPalette } from './CommandPalette';
import { scheduleIdlePreload } from '../../lib/routes';

function ProvenanceFooter() {
  const session = useSession();
  const lastAt =
    session.last?.savedAt ?? session.scenarioA?.createdAt ?? session.scenarioB?.createdAt ?? null;

  return (
    <footer className="provenance" aria-label="Provenienza dei dati">
      <span className="provenance__item">
        <span className="provenance__dot" aria-hidden="true" />
        Fonte: dataset DEMO sintetico — nessun dato reale del Comune di Trento
      </span>
      <span className="provenance__item">
        Modello: OR-Tools CP-SAT · tie-break lessicografico canonico
      </span>
      <span className="provenance__item">
        Ultima esecuzione: {lastAt ? formatDateTime(lastAt) : 'nessuna in questa sessione'}
      </span>
      <span className="provenance__item">
        TEPO · Università di Trento · A.A. 2026/2027
      </span>
      <span className="provenance__item">
        <a href="/accessibilita.html">Accessibilità</a>
      </span>
    </footer>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const previousPath = useRef<string | null>(null);
  const previousNavIndex = useRef<number | null>(null);

  // Slide direzionale: avanti nell'ordine di navigazione entra da destra,
  // indietro da sinistra. Prima apertura e rotte fuori navigazione: ferma.
  const navItem = findNavItem(location.pathname);
  const navIndex =
    navItem.to === '/' && location.pathname !== '/'
      ? -1
      : NAV_ITEMS.indexOf(navItem);
  const slideDirection =
    previousNavIndex.current === null ||
    navIndex < 0 ||
    previousNavIndex.current < 0 ||
    navIndex === previousNavIndex.current
      ? 'none'
      : navIndex > previousNavIndex.current
        ? 'forward'
        : 'back';
  const [commandOpen, setCommandOpen] = useState(false);

  // Precarico in idle dopo il primo render: chunk e dati delle altre
  // sezioni arrivano senza bloccare l'avvio.
  useEffect(() => {
    scheduleIdlePreload(location.pathname);
    // Solo al primo montaggio: la sezione corrente e quella iniziale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Titolo documento e focus sul contenuto a ogni cambio rotta.
  useEffect(() => {
    const item = findNavItem(location.pathname);
    document.title = `${item.title} · TEPO`;
    if (previousPath.current !== null && previousPath.current !== location.pathname) {
      const main = mainRef.current;
      if (main) main.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    previousPath.current = location.pathname;
    previousNavIndex.current = navIndex;
  }, [location.pathname, navIndex]);

  // Compattazione dell'intestazione: la guida il browser con la
  // scroll timeline (CSS). Questo listener e solo il ripiego per i
  // browser senza scroll timeline, e scrive la variabile sulla sola
  // intestazione: su <html> invalidava lo stile dell'intero documento
  // a ogni frame, ed e la causa del lag di scroll sulle pagine lunghe.
  // Reduced-motion: nessuna compattazione, intestazione intera.
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (typeof CSS !== 'undefined' && CSS.supports?.('animation-timeline: scroll()')) return;
    let queued = false;
    let last = -1;
    const apply = () => {
      const progress = Math.min(1, Math.max(0, window.scrollY / 220));
      if (Math.abs(progress - last) < 0.001) return;
      last = progress;
      document
        .querySelector<HTMLElement>('.page-head')
        ?.style.setProperty('--header-compact', progress.toFixed(3));
    };
    apply();
    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        apply();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [location.pathname]);

  // Comandi rapidi: Ctrl/Cmd + K.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="app">
      <a className="skip-link" href="#contenuto">
        Salta al contenuto
      </a>

      <StatusBand onOpenCommand={() => setCommandOpen(true)} />

      <div className="app__body">
        <SideNav />
        <main className="main" id="contenuto" tabIndex={-1} ref={mainRef}>
          <div className="main__inner">
            <div
              key={location.pathname}
              className="page-slide"
              data-direction={slideDirection}
            >
              {children}
            </div>
            <ProvenanceFooter />
          </div>
        </main>
      </div>

      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} />
    </div>
  );
}
