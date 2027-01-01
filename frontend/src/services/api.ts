import type {
  AiChatAnswer,
  AiConfigPayload,
  AiExplanation,
  AiStatus,
  AiTestResult,
  Building,
  ImportDatasetState,
  ImportPreview,
  ImportResult,
  InterventionOption,
  InterventionType,
  Objective,
  OptimizationResult,
  OptimizationRun,
  OptimizePayload,
  ScenarioProposalDto,
  SensitivityResult
} from '../types';

const API_URL = (import.meta.env.VITE_API_URL as string | undefined) || '';
const BASE = API_URL ? `${API_URL.replace(/\/$/, '')}/api` : '/api';

// Errori

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(message: string, status = 0, detail = '') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

function withTimeout(timeoutMs: number): { signal: AbortSignal; cancel: () => void } {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  return {
    signal: controller.signal,
    cancel: () => window.clearTimeout(timer)
  };
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return '';
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const message = parsed.message ?? parsed.error ?? parsed.detail;
      if (typeof message === 'string' && message.trim()) return message.trim();
    } catch {
      // risposta non JSON: usiamo il testo così com'è
    }
    return text.length > 400 ? `${text.slice(0, 400)}…` : text;
  } catch {
    return '';
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: { timeoutMs?: number; errorPrefix: string }
): Promise<T> {
  const { timeoutMs = 15_000, errorPrefix } = options;
  const { signal, cancel } = withTimeout(timeoutMs);

  try {
    const response = await fetch(path, { ...init, signal });
    if (!response.ok) {
      const detail = await readErrorDetail(response);
      throw new ApiError(
        detail ? `${errorPrefix}: ${detail}` : errorPrefix,
        response.status,
        detail
      );
    }
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError(`${errorPrefix}: tempo di risposta scaduto.`, 0, 'timeout');
    }
    const message = error instanceof Error ? error.message : 'errore di rete sconosciuto';
    throw new ApiError(`${errorPrefix}: ${message}`, 0, message);
  } finally {
    cancel();
  }
}

function jsonBody(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}

// Catalogo

// Prefetch sobrio del catalogo: la risposta prefetched si consuma una
// volta, le richieste simultanee si deduplicano, nessuna cache lunga.
const prefetched = new Map<string, { at: number; promise: Promise<unknown> }>();
const inFlight = new Map<string, Promise<unknown>>();
const PREFETCH_TTL_MS = 30_000;

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = prefetched.get(key);
  if (hit && Date.now() - hit.at < PREFETCH_TTL_MS) {
    prefetched.delete(key);
    return hit.promise as Promise<T>;
  }
  const flying = inFlight.get(key);
  if (flying) return flying as Promise<T>;
  const promise = load().finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

function prefetch<T>(key: string, load: () => Promise<T>): void {
  if (prefetched.has(key) || inFlight.has(key)) return;
  const promise = load().catch((error) => {
    prefetched.delete(key);
    throw error;
  });
  prefetched.set(key, { at: Date.now(), promise });
}

export function fetchBuildings(): Promise<Building[]> {
  return cached('buildings', () =>
    request<Building[]>(`${BASE}/buildings`, {}, { errorPrefix: 'Errore caricamento edifici' })
  );
}

export function fetchInterventions(buildingId?: string): Promise<InterventionOption[]> {
  const query = buildingId ? `?buildingId=${encodeURIComponent(buildingId)}` : '';
  return cached(`interventions${query}`, () =>
    request<InterventionOption[]>(`${BASE}/interventions${query}`, {}, {
      errorPrefix: 'Errore caricamento interventi'
    })
  );
}

export function fetchInterventionTypes(): Promise<InterventionType[]> {
  return cached('types', () =>
    request<InterventionType[]>(`${BASE}/intervention-types`, {}, {
      errorPrefix: 'Errore caricamento tipologie'
    })
  );
}

export function fetchMapBuildings(): Promise<Building[]> {
  return cached('map', () =>
    request<Building[]>(`${BASE}/map/buildings`, {}, {
      errorPrefix: 'Errore caricamento mappa'
    })
  );
}

// Prefetch dei dati di catalogo della sezione verso cui si sta andando.
export function prefetchRoute(pathname: string): void {
  if (pathname === '/buildings' || pathname === '/') {
    prefetch('buildings', () =>
      request<Building[]>(`${BASE}/buildings`, {}, { errorPrefix: 'Errore caricamento edifici' })
    );
  }
  if (pathname === '/interventions' || pathname === '/scenario' || pathname === '/') {
    prefetch('interventions', () =>
      request<InterventionOption[]>(`${BASE}/interventions`, {}, {
        errorPrefix: 'Errore caricamento interventi'
      })
    );
    prefetch('types', () =>
      request<InterventionType[]>(`${BASE}/intervention-types`, {}, {
        errorPrefix: 'Errore caricamento tipologie'
      })
    );
  }
  if (pathname === '/map') {
    prefetch('map', () =>
      request<Building[]>(`${BASE}/map/buildings`, {}, {
        errorPrefix: 'Errore caricamento mappa'
      })
    );
  }
}

// Ottimizzazione

export function optimizeScenario(
  scenarioId: string,
  payload: OptimizePayload
): Promise<OptimizationResult> {
  return request<OptimizationResult>(
    `${BASE}/scenarios/${encodeURIComponent(scenarioId)}/optimize`,
    jsonBody(payload),
    { timeoutMs: 90_000, errorPrefix: 'Errore ottimizzazione' }
  );
}

// Storico esecuzioni

export function fetchRunsForScenario(scenarioId: string): Promise<OptimizationRun[]> {
  return request<OptimizationRun[]>(
    `${BASE}/runs/scenario/${encodeURIComponent(scenarioId)}`,
    {},
    { errorPrefix: 'Errore caricamento storico scenario' }
  );
}

// Assistente AI

export function fetchAiStatus(): Promise<AiStatus> {
  return request<AiStatus>(`${BASE}/ai/status`, {}, {
    errorPrefix: 'Errore stato assistente AI'
  });
}

function adminJsonBody(method: string, body: unknown, adminToken: string): RequestInit {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (adminToken.trim()) headers['X-Admin-Token'] = adminToken.trim();
  return { method, headers, body: JSON.stringify(body) };
}

export function saveAiConfig(payload: AiConfigPayload, adminToken: string): Promise<AiStatus> {
  return request<AiStatus>(`${BASE}/admin/ai-config`, adminJsonBody('PUT', payload, adminToken), {
    errorPrefix: 'Salvataggio impostazioni AI fallito'
  });
}

export function testAiConfig(payload: AiConfigPayload, adminToken: string): Promise<AiTestResult> {
  return request<AiTestResult>(
    `${BASE}/admin/ai-config/test`,
    adminJsonBody('POST', payload, adminToken),
    { timeoutMs: 20_000, errorPrefix: 'Verifica connessione fallita' }
  );
}

export function activateAiConfig(id: number, adminToken: string): Promise<AiStatus> {
  return request<AiStatus>(
    `${BASE}/admin/ai-config/${id}/activate`,
    adminJsonBody('POST', {}, adminToken),
    { errorPrefix: 'Attivazione provider AI fallita' }
  );
}

export function removeAiConfig(id: number, adminToken: string): Promise<AiStatus> {
  return request<AiStatus>(`${BASE}/admin/ai-config/${id}`, {
    method: 'DELETE',
    headers: adminToken.trim() ? { 'X-Admin-Token': adminToken.trim() } : {}
  }, {
    errorPrefix: 'Rimozione configurazione AI fallita'
  });
}

export function explainWithAi(runId: string, question: string): Promise<AiExplanation> {
  return request<AiExplanation>(
    `${BASE}/ai/explain`,
    jsonBody({ runId, question }),
    { timeoutMs: 45_000, errorPrefix: 'Errore spiegazione risultato' }
  );
}

export function fetchRuns(): Promise<OptimizationRun[]> {
  return request<OptimizationRun[]>(`${BASE}/runs`, {}, {
    errorPrefix: 'Errore caricamento risultati'
  });
}

export function chatWithAi(text: string, runId?: string): Promise<AiChatAnswer> {
  return request<AiChatAnswer>(
    `${BASE}/ai/chat`,
    jsonBody(runId ? { text, runId } : { text }),
    { timeoutMs: 45_000, errorPrefix: 'Errore assistente AI' }
  );
}

export function proposeWithAi(text: string): Promise<ScenarioProposalDto> {
  return request<ScenarioProposalDto>(
    `${BASE}/ai/propose`,
    jsonBody({ text }),
    { timeoutMs: 45_000, errorPrefix: 'Errore assistente AI' }
  );
}

// Analisi di sensibilità

export type SensitivityRequest = {
  baseBudgetCents: number;
  objective: Objective;
  candidateOptionIds: string[];
  points?: number;
  minFactor?: number;
  maxFactor?: number;
  incompatibilities?: string[][];
  prerequisites?: string[][];
  maxNumber?: number | null;
  maxNumberOptionIds?: string[];
};

export function runSensitivityBudget(
  scenarioId: string,
  payload: SensitivityRequest
): Promise<SensitivityResult> {
  return request<SensitivityResult>(
    `${BASE}/sensitivity/${encodeURIComponent(scenarioId)}/budget`,
    jsonBody(payload),
    { timeoutMs: 300_000, errorPrefix: 'Errore analisi di sensibilità' }
  );
}

// Import CSV

function adminHeaders(adminToken: string): Record<string, string> {
  const headers: Record<string, string> = {};
  if (adminToken.trim()) headers['X-Admin-Token'] = adminToken.trim();
  return headers;
}

function importBody(content: string, adminToken: string): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...adminHeaders(adminToken) },
    body: JSON.stringify({ content })
  };
}

export type ImportCommitOptions = {
  name?: string;
  provenance?: 'REAL' | 'SYNTHETIC';
  publicationAuthorized?: boolean;
};

export function validateImport(content: string, adminToken = ''): Promise<ImportPreview> {
  return request<ImportPreview>(
    `${BASE}/imports/buildings/validate`,
    importBody(content, adminToken),
    { timeoutMs: 45_000, errorPrefix: 'Validazione fallita' }
  );
}

export function commitImport(
  content: string,
  adminToken = '',
  options: ImportCommitOptions = {}
): Promise<ImportResult> {
  return request<ImportResult>(
    `${BASE}/imports/buildings/commit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...adminHeaders(adminToken) },
      body: JSON.stringify({ content, ...options })
    },
    { timeoutMs: 60_000, errorPrefix: 'Import fallito' }
  );
}

// Import salvati e dataset attivo: anche la lista richiede il token,
// nomi e date di import con dati reali non sono pubblici.
export function fetchImportDatasets(adminToken = ''): Promise<ImportDatasetState> {
  return request<ImportDatasetState>(
    `${BASE}/imports/datasets`,
    { headers: adminHeaders(adminToken) },
    { errorPrefix: 'Errore caricamento import salvati' }
  );
}

export function activateImportDataset(
  id: string,
  adminToken = ''
): Promise<ImportDatasetState> {
  return request<ImportDatasetState>(
    `${BASE}/imports/datasets/${encodeURIComponent(id)}/activate`,
    { method: 'POST', headers: adminHeaders(adminToken) },
    { timeoutMs: 60_000, errorPrefix: 'Attivazione dataset fallita' }
  );
}

export function deleteImportDataset(
  id: string,
  adminToken = ''
): Promise<ImportDatasetState> {
  return request<ImportDatasetState>(
    `${BASE}/imports/datasets/${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: adminHeaders(adminToken) },
    { timeoutMs: 60_000, errorPrefix: 'Rimozione import fallita' }
  );
}

export type { OptimizePayload };
