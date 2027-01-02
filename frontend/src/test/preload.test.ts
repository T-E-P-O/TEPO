import { afterEach, describe, expect, it, vi } from 'vitest';
import { commitImport, fetchBuildings, invalidateDataCache } from '../services/api';
import { dataSaverActive, preloadRoute } from '../lib/routes';

function jsonResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
    text: async () => JSON.stringify(body)
  } as Response;
}

afterEach(() => {
  invalidateDataCache();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('precarico sezioni e dati', () => {
  it('cache dati: seconda lettura entro TTL senza nuova richiesta', async () => {
    const fetchMock = vi.fn(async () => jsonResponse([{ id: 'BLD-001' }]));
    vi.stubGlobal('fetch', fetchMock);
    await fetchBuildings();
    await fetchBuildings();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    invalidateDataCache(['buildings']);
    await fetchBuildings();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('import riuscito invalida la cache del catalogo', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('/imports/')
        ? jsonResponse({ imported: 1 })
        : jsonResponse([{ id: 'BLD-001' }])
    );
    vi.stubGlobal('fetch', fetchMock);
    await fetchBuildings();
    await commitImport('id,name\nBLD-001,Scuola', 'token');
    await fetchBuildings();
    const buildingCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith('/buildings')
    );
    expect(buildingCalls).toHaveLength(2);
  });

  it('risparmio dati: niente precarico speculativo', () => {
    const fetchMock = vi.fn(async () => jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);
    Object.defineProperty(window.navigator, 'connection', {
      configurable: true,
      value: { saveData: true, effectiveType: '4g' }
    });
    expect(dataSaverActive()).toBe(true);
    preloadRoute('/buildings');
    expect(fetchMock).not.toHaveBeenCalled();
    Object.defineProperty(window.navigator, 'connection', {
      configurable: true,
      value: undefined
    });
  });
});
