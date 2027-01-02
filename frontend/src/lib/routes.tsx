import { lazy } from 'react';
import type { ComponentType } from 'react';
import { prefetchAllData, prefetchRoute } from '../services/api';

// Sezioni caricate a richiesta: il primo render scarica solo guscio e
// sezione corrente, le altre arrivano in idle (o al primo segnale di
// intenzione sulla navigazione) così il primo cambio sezione non
// aspetta rete né compilazione del chunk.

type PageModule = { default: ComponentType };

const LOADERS: Record<string, () => Promise<PageModule>> = {
  '/': () => import('../pages/Dashboard'),
  '/scenario': () => import('../pages/ScenarioBuilder'),
  '/result': () => import('../pages/ResultPage'),
  '/compare': () => import('../pages/ComparePage'),
  '/sensitivity': () => import('../pages/SensitivityPage'),
  '/buildings': () => import('../pages/BuildingsPage'),
  '/interventions': () => import('../pages/InterventionsPage'),
  '/map': () => import('../pages/MapPage'),
  '/import': () => import('../pages/ImportPage'),
  '/assistente-ai': () => import('../pages/AiAssistantPage'),
  '/ai-settings': () => import('../pages/AiSettingsPage'),
  '*': () => import('../pages/NotFoundPage')
};

const ALIASES: Record<string, string> = {
  '/mappa': '/map',
  '/edifici': '/buildings',
  '/interventi': '/interventions',
  '/risultato': '/result',
  '/confronto': '/compare',
  '/sensibilita': '/sensitivity',
  '/ai-assistant': '/assistente-ai'
};

export const DashboardPage = lazy(LOADERS['/']);
export const ScenarioPage = lazy(LOADERS['/scenario']);
export const ResultPage = lazy(LOADERS['/result']);
export const ComparePage = lazy(LOADERS['/compare']);
export const SensitivityPage = lazy(LOADERS['/sensitivity']);
export const BuildingsPage = lazy(LOADERS['/buildings']);
export const InterventionsPage = lazy(LOADERS['/interventions']);
export const MapPage = lazy(LOADERS['/map']);
export const ImportPage = lazy(LOADERS['/import']);
export const AiAssistantPage = lazy(LOADERS['/assistente-ai']);
export const AiSettingsPage = lazy(LOADERS['/ai-settings']);
export const NotFoundPage = lazy(LOADERS['*']);

const started = new Set<string>();

function canonical(pathname: string): string {
  return ALIASES[pathname] ?? pathname;
}

// Risparmio dati o rete lentissima: niente precarichi speculativi.
// Il tocco/click imminente resta un segnale esplicito e precarica.
export function dataSaverActive(): boolean {
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (!connection) return false;
  return Boolean(connection.saveData) ||
    connection.effectiveType === 'slow-2g' ||
    connection.effectiveType === '2g';
}

export function preloadRoute(pathname: string, imminent = false): void {
  const path = canonical(pathname);
  const loader = LOADERS[path];
  if (!loader) return;
  if (!imminent && dataSaverActive()) return;
  prefetchRoute(path);
  if (started.has(path)) return;
  started.add(path);
  loader().catch(() => {
    // Precarico fallito: la navigazione vera riproverà da capo.
    started.delete(path);
  });
}

function onIdle(task: () => void, timeout: number): void {
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(task, { timeout });
  } else {
    window.setTimeout(task, Math.min(timeout, 800));
  }
}

let idleScheduled = false;

// Dopo il primo render, in idle e una sezione alla volta: chunk leggeri
// e dati di catalogo/run/stato AI. La mappa (Leaflet) è il chunk
// pesante: arriva per ultima, in idle tardivo, o subito al segnale
// di intenzione sulla voce Mappa.
export function scheduleIdlePreload(currentPathname: string): void {
  if (idleScheduled || import.meta.env.MODE === 'test') return;
  idleScheduled = true;
  if (dataSaverActive()) return;
  const current = canonical(currentPathname);
  const queue = Object.keys(LOADERS).filter(
    (path) => path !== current && path !== '/map' && path !== '*'
  );
  const step = () => {
    const next = queue.shift();
    if (!next) {
      onIdle(() => preloadRoute('/map'), 6000);
      return;
    }
    preloadRoute(next);
    window.setTimeout(() => onIdle(step, 2000), 120);
  };
  onIdle(() => {
    prefetchAllData();
    step();
  }, 2500);
}
