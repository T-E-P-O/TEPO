import type { OptimizationResult, StoredScenario } from '../types';
import type { OptimizePayload } from './api';

export type LastResult = {
  payload: OptimizePayload;
  result: OptimizationResult;
  savedAt?: string;
};

const KEY_A = 'tepo:scenarioA';
const KEY_B = 'tepo:scenarioB';
const KEY_LAST = 'tepo:lastResult';
const KEY_DRAFT = 'tepo:scenarioDraft';

export const SESSION_EVENT = 'tepo:session';

function emitSessionChange(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(SESSION_EVENT));
}

function readJson<T>(key: string): T | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    // Sessione corrotta (JSON invalido, quota): si riparte puliti senza rompere il rendering.
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // niente
    }
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
    emitSessionChange();
  } catch {
    // Quota piena o sessionStorage assente: la UI regge, il dato non sopravvive al refresh.
  }
}

export function saveAsScenario(
  slot: 'A' | 'B',
  name: string,
  payload: OptimizePayload,
  result: OptimizationResult
): void {
  const data: StoredScenario = {
    id: slot,
    name,
    payload,
    result,
    createdAt: new Date().toISOString()
  };
  writeJson(slot === 'A' ? KEY_A : KEY_B, data);
}

export function loadScenario(slot: 'A' | 'B'): StoredScenario | null {
  return readJson<StoredScenario>(slot === 'A' ? KEY_A : KEY_B);
}

export function saveLastResult(
  payload: OptimizePayload,
  result: OptimizationResult
): void {
  const data: LastResult = { payload, result, savedAt: new Date().toISOString() };
  writeJson(KEY_LAST, data);
}

export function loadLastResult(): LastResult | null {
  return readJson<LastResult>(KEY_LAST);
}

export function deleteScenario(slot: 'A' | 'B'): void {
  try {
    window.sessionStorage.removeItem(slot === 'A' ? KEY_A : KEY_B);
  } catch {
    // niente
  }
  emitSessionChange();
}

// Bozza scenario condivisa: catalogo, mappa e Scenario Builder scrivono qui.
export type ScenarioDraft = {
  candidateOptionIds: string[];
  includeOptionIds: string[];
  excludeOptionIds: string[];
};

function uniqueIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return Array.from(new Set(ids.filter((id): id is string => typeof id === 'string')));
}

export function loadScenarioDraft(): ScenarioDraft | null {
  const raw = readJson<Partial<ScenarioDraft>>(KEY_DRAFT);
  if (!raw) return null;
  const candidateOptionIds = uniqueIds(raw.candidateOptionIds);
  const candidates = new Set(candidateOptionIds);
  const includeOptionIds = uniqueIds(raw.includeOptionIds).filter((id) => candidates.has(id));
  const included = new Set(includeOptionIds);
  const excludeOptionIds = uniqueIds(raw.excludeOptionIds).filter(
    (id) => candidates.has(id) && !included.has(id)
  );
  return { candidateOptionIds, includeOptionIds, excludeOptionIds };
}

export function saveScenarioDraft(draft: ScenarioDraft): void {
  writeJson(KEY_DRAFT, {
    candidateOptionIds: uniqueIds(draft.candidateOptionIds),
    includeOptionIds: uniqueIds(draft.includeOptionIds),
    excludeOptionIds: uniqueIds(draft.excludeOptionIds)
  });
}

function currentDraft(): ScenarioDraft {
  return (
    loadScenarioDraft() ?? { candidateOptionIds: [], includeOptionIds: [], excludeOptionIds: [] }
  );
}

export function addDraftCandidates(ids: string[]): ScenarioDraft {
  const draft = currentDraft();
  draft.candidateOptionIds = uniqueIds([...draft.candidateOptionIds, ...ids]);
  saveScenarioDraft(draft);
  return draft;
}

export function setDraftConstraint(
  id: string,
  value: 'include' | 'exclude' | null
): ScenarioDraft {
  const draft = addDraftCandidates([id]);
  draft.includeOptionIds = draft.includeOptionIds.filter((item) => item !== id);
  draft.excludeOptionIds = draft.excludeOptionIds.filter((item) => item !== id);
  if (value === 'include') draft.includeOptionIds.push(id);
  if (value === 'exclude') draft.excludeOptionIds.push(id);
  saveScenarioDraft(draft);
  return draft;
}

export function clearAll(): void {
  try {
    window.sessionStorage.removeItem(KEY_A);
    window.sessionStorage.removeItem(KEY_B);
    window.sessionStorage.removeItem(KEY_LAST);
    window.sessionStorage.removeItem(KEY_DRAFT);
  } catch {
    // niente
  }
  emitSessionChange();
}

export function subscribeSession(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(SESSION_EVENT, listener);
  return () => window.removeEventListener(SESSION_EVENT, listener);
}
