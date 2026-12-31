import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import MapPage, { hoverCardPosition } from '../pages/MapPage';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../components/ui/Toast';
import type { Building, InterventionOption } from '../types';

// react-leaflet non va in jsdom: passthrough sui figli, così restano testabili mappa e liste.
vi.mock('react-leaflet', async () => {
  const React = await import('react');
  return {
    MapContainer: ({ children }: { children?: ReactNode }) =>
      React.createElement('div', { 'data-testid': 'map-container' }, children),
    TileLayer: ({ url, attribution }: { url?: string; attribution?: string }) =>
      React.createElement('div', {
        'data-testid': 'tile-layer',
        'data-url': url ?? '',
        'data-attribution': attribution ?? ''
      }),
    CircleMarker: ({ radius, children }: { radius?: number; children?: ReactNode }) =>
      React.createElement('div', { 'data-testid': 'map-marker', 'data-radius': radius }, children),
    Popup: ({ children }: { children?: ReactNode }) =>
      React.createElement('div', { 'data-testid': 'map-popup' }, children),
    useMap: () => ({
      flyTo: vi.fn(),
      setView: vi.fn(),
      getZoom: () => 14
    })
  };
});

const BUILDINGS: Building[] = [
  {
    id: 'BLD-001',
    name: 'Palazzo Geremia',
    address: 'Via Belenzani 20, Trento',
    municipality: 'Trento',
    latitude: 46.0679,
    longitude: 11.1211,
    buildingType: 'Palazzo',
    surfaceM2: 1800,
    annualEnergyConsumptionKwh: null,
    annualEnergyCostEur: null,
    annualCo2Kg: null,
    provenance: 'SYNTHETIC'
  },
  {
    id: 'BLD-002',
    name: 'Scuola Manzoni',
    address: 'Via S. Croce 15, Trento',
    municipality: 'Trento',
    latitude: 46.0661,
    longitude: 11.1234,
    buildingType: 'Scuola',
    surfaceM2: 3100,
    annualEnergyConsumptionKwh: null,
    annualEnergyCostEur: null,
    annualCo2Kg: null,
    provenance: 'SYNTHETIC'
  }
];

const INTERVENTIONS: InterventionOption[] = [
  {
    id: 'OPT-001',
    buildingId: 'BLD-001',
    interventionTypeId: 'T-01',
    name: 'Relamping LED',
    description: null,
    investmentCostCents: 120_000,
    annualEnergySavingScaled: 18_000,
    annualEconomicSavingCents: 45_000,
    annualCo2ReductionScaled: 2_400,
    provenance: 'SYNTHETIC',
    source: null,
    revision: 1
  },
  {
    id: 'OPT-002',
    buildingId: 'BLD-001',
    interventionTypeId: 'T-02',
    name: 'Isolamento copertura',
    description: null,
    investmentCostCents: 380_000,
    annualEnergySavingScaled: 42_000,
    annualEconomicSavingCents: 96_000,
    annualCo2ReductionScaled: 5_100,
    provenance: 'SYNTHETIC',
    source: null,
    revision: 1
  },
  {
    id: 'OPT-003',
    buildingId: 'BLD-002',
    interventionTypeId: 'T-01',
    name: 'Sostituzione infissi',
    description: null,
    investmentCostCents: 210_000,
    annualEnergySavingScaled: 25_000,
    annualEconomicSavingCents: 61_000,
    annualCo2ReductionScaled: 3_200,
    provenance: 'SYNTHETIC',
    source: null,
    revision: 1
  }
];

function okJson(data: unknown) {
  return Promise.resolve({ ok: true, json: () => Promise.resolve(data) });
}

function notOk(text: string) {
  return Promise.resolve({ ok: false, text: () => Promise.resolve(text) });
}

function stubFetch(handler: (url: string) => Promise<unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => handler(String(input)))
  );
}

function stubCatalog() {
  stubFetch((url) => {
    if (url.includes('/api/map/buildings')) return okJson(BUILDINGS);
    if (url.includes('/api/interventions')) return okJson(INTERVENTIONS);
    return notOk('endpoint non previsto');
  });
}

describe('MapPage', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('mostra titolo, ricerca, legenda ed elenco degli edifici', async () => {
    stubCatalog();

    render(<MemoryRouter><ToastProvider><MapPage /></ToastProvider></MemoryRouter>);

    expect(
      screen.getByRole('heading', { level: 1, name: /Mappa degli edifici/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Cerca edificio/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Legenda/i })).toBeInTheDocument();

    const list = await screen.findByRole('list', { name: /Elenco degli edifici/i });
    expect(within(list).getByText('Palazzo Geremia')).toBeInTheDocument();
    expect(within(list).getByText('Scuola Manzoni')).toBeInTheDocument();
    expect(screen.getAllByTestId('map-marker')).toHaveLength(2);
  });

  it('filtra l\'elenco con la ricerca e segnala l\'assenza di risultati', async () => {
    stubCatalog();

    render(<MemoryRouter><ToastProvider><MapPage /></ToastProvider></MemoryRouter>);

    const list = await screen.findByRole('list', { name: /Elenco degli edifici/i });
    const search = screen.getByLabelText(/Cerca edificio/i);

    await userEvent.type(search, 'Manzoni');
    await waitFor(() => {
      expect(within(list).queryByText('Palazzo Geremia')).not.toBeInTheDocument();
    });
    expect(within(list).getByText('Scuola Manzoni')).toBeInTheDocument();

    await userEvent.clear(search);
    await userEvent.type(search, 'edificio inesistente');
    expect(
      await screen.findByRole('heading', { name: /Nessun edificio corrisponde alla ricerca/i })
    ).toBeInTheDocument();
  });

  it('mostra il dettaglio dell\'edificio selezionato con gli interventi', async () => {
    stubCatalog();

    render(<MemoryRouter><ToastProvider><MapPage /></ToastProvider></MemoryRouter>);

    const list = await screen.findByRole('list', { name: /Elenco degli edifici/i });
    await waitFor(() => expect(screen.queryAllByRole('status')).toHaveLength(0));

    await userEvent.click(
      within(list).getByRole('button', { name: /^Palazzo Geremia/i })
    );

    const button = within(list).getByRole('button', { name: /^Palazzo Geremia/i });
    expect(button).toHaveAttribute('aria-pressed', 'true');

    expect(
      await screen.findByText('Interventi di catalogo per Palazzo Geremia')
    ).toBeInTheDocument();
    expect(screen.getByText('Relamping LED')).toBeInTheDocument();
    expect(screen.getByText('Isolamento copertura')).toBeInTheDocument();
    expect(screen.getByText('Investimento di catalogo')).toBeInTheDocument();
    expect(screen.getAllByText(/Non valutato/i).length).toBeGreaterThan(0);
  });

  it('mostra un errore esplicito se il caricamento della mappa fallisce', async () => {
    stubFetch(() => notOk('backend non raggiungibile'));

    render(<MemoryRouter><ToastProvider><MapPage /></ToastProvider></MemoryRouter>);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/backend non raggiungibile/i);
  });

  it('filtri di stato sopra la mappa, legenda solo sotto, niente duplicato', async () => {
    stubCatalog();
    render(<MemoryRouter><ToastProvider><MapPage /></ToastProvider></MemoryRouter>);
    const toolbar = await screen.findByRole('toolbar', { name: /Filtri di stato/i });
    expect(within(toolbar).getByRole('button', { name: 'Tutti' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(toolbar).queryByRole('button', { name: /Legenda/i })).not.toBeInTheDocument();
    // Una sola legenda: il pannello sotto la mappa.
    expect(screen.getAllByRole('list', { name: /Legenda degli stati/i })).toHaveLength(1);
    // La toolbar non è dentro l'area mappa.
    const canvas = screen.getByRole('region', { name: /Mappa degli edifici/i });
    expect(canvas.contains(toolbar)).toBe(false);
    await userEvent.click(within(toolbar).getByRole('button', { name: /Non valutato/i }));
    expect(within(toolbar).getByRole('button', { name: /Non valutato/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByTestId('map-marker')).toHaveLength(2);
  });

  it('anteprima edificio: flip e clamp ai bordi del viewport', () => {
    const vp = { width: 1280, height: 800 };
    // A sinistra dell'elenco quando c'è spazio.
    expect(hoverCardPosition({ left: 900, right: 1200, top: 100 }, vp, 160)).toEqual({ top: 100, left: 620 });
    // Flip a destra quando a sinistra non c'è spazio.
    expect(hoverCardPosition({ left: 100, right: 300, top: 100 }, vp, 160).left).toBe(316);
    // Clamp in basso e a destra, mai fuori viewport.
    const pos = hoverCardPosition({ left: 1200, right: 1270, top: 760 }, vp, 160);
    expect(pos.top).toBe(632);
    expect(pos.left + 264).toBeLessThanOrEqual(1272);
    // Viewport stretto: scheda contenuta.
    const small = hoverCardPosition({ left: 10, right: 350, top: 700 }, { width: 360, height: 740 }, 160);
    expect(small.left).toBeGreaterThanOrEqual(8);
    expect(small.top).toBeLessThanOrEqual(572);
  });

  it('selettore livello: senza chiave Google è disabilitato, OpenStreetMap attivo', async () => {
    stubCatalog();
    render(<MemoryRouter><ToastProvider><MapPage /></ToastProvider></MemoryRouter>);
    await screen.findByRole('toolbar', { name: /Filtri di stato/i });
    const layer = screen.getByRole('group', { name: /Livello base/i });
    expect(within(layer).getByRole('button', { name: 'OpenStreetMap' })).toHaveAttribute('aria-pressed', 'true');
    const google = within(layer).getByRole('button', { name: 'Google Maps' });
    expect(google).toBeDisabled();
    expect(google).toHaveAttribute('title', expect.stringContaining('VITE_GOOGLE_MAPS_API_KEY'));
    expect(screen.getByTestId('tile-layer')).toBeInTheDocument();
  });
});
