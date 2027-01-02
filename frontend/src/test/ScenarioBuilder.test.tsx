import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  InterventionOption,
  OptimizationResult,
  ScenarioProposalDto
} from '../types';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  locationState: null as unknown,
  saveLastResult: vi.fn(),
  saveAsScenario: vi.fn(),
  loadScenario: vi.fn(),
  loadScenarioDraft: vi.fn(),
  saveScenarioDraft: vi.fn()
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => mocks.navigate,
  useLocation: () => ({ state: mocks.locationState }),
  Link: ({ to, children, className }: any) => (
    <a href={to} className={className}>
      {children}
    </a>
  )
}));

vi.mock('../services/scenarioStore', () => ({
  saveLastResult: mocks.saveLastResult,
  saveAsScenario: mocks.saveAsScenario,
  loadScenario: mocks.loadScenario,
  loadScenarioDraft: mocks.loadScenarioDraft,
  saveScenarioDraft: mocks.saveScenarioDraft
}));

import ScenarioBuilder from '../pages/ScenarioBuilder';
import { ToastProvider } from '../components/ui/Toast';

// Fixture demo

function option(
  id: string,
  name: string,
  costCents: number,
  energyKwh: number
): InterventionOption {
  return {
    id,
    buildingId: 'BLD-001',
    interventionTypeId: 'TYPE-LED',
    name,
    description: null,
    investmentCostCents: costCents,
    annualEnergySavingScaled: energyKwh,
    annualEconomicSavingCents: Math.round(energyKwh * 25),
    annualCo2ReductionScaled: Math.round(energyKwh * 0.1),
    provenance: 'SYNTHETIC',
    source: 'DEMO',
    revision: 1
  };
}

const OPTIONS: InterventionOption[] = [
  option('OPT-001', 'LED scuola 1', 6_000_000, 37_500),
  option('OPT-021', 'FV scuola 1', 5_500_000, 30_000),
  option('OPT-014', 'PdC scuola 7', 9_500_000, 30_000),
  option('OPT-013', 'LED scuola 7', 8_000_000, 48_000),
  option('OPT-002', 'Serramenti scuola 1', 4_500_000, 9_000)
];

const RESULT: OptimizationResult = {
  runId: 'run-test',
  problemHash: 'hash-test',
  selectedOptionsId: ['OPT-001'],
  excludedOptionsId: [],
  totalInvestmentCents: 6_000_000,
  remainingBudgetCents: 44_000_000,
  objectiveValue: 37_500,
  totalEnergySavingScaled: 37_500,
  totalEconomicSavingCents: 937_500,
  totalCo2ReductionScaled: 3_750,
  solverStatus: 'OPTIMAL',
  optimalityProven: true,
  canonicalTieBreakCompleted: true,
  explanations: []
};

const PROPOSAL: ScenarioProposalDto = {
  budgetCents: 10_000_000,
  objective: 'CO2_REDUCTION',
  candidateOptionIds: ['OPT-001'],
  explanation: 'Ridurre la CO2 partendo da LED scuola 1.',
  source: 'LLM',
  missingInformation: [],
  warnings: [],
  requiresHumanReview: true
};

// Stub di rete

type ApiStub = {
  options?: InterventionOption[];
  optimize?: () => Promise<unknown>;
  aiPropose?: ScenarioProposalDto;
};

function jsonResponse(data: unknown): Promise<unknown> {
  return Promise.resolve({ ok: true, json: () => Promise.resolve(data) });
}

function errorResponse(message: string): Promise<unknown> {
  return Promise.resolve({ ok: false, status: 500, text: () => Promise.resolve(message) });
}

function stubApi(stub: ApiStub = {}) {
  const fetchMock = vi.fn((input: RequestInfo | URL, _init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/api/interventions')) return jsonResponse(stub.options ?? OPTIONS);
    if (url.includes('/api/ai/status')) {
      return jsonResponse({ llmConfigured: false, activeProvider: 'rule-based', notes: [] });
    }
    if (url.includes('/api/ai/propose')) return jsonResponse(stub.aiPropose ?? PROPOSAL);
    if (url.includes('/api/scenarios/SCN-DEMO/optimize')) {
      return stub.optimize ? stub.optimize() : jsonResponse(RESULT);
    }
    return errorResponse('risorsa non trovata');
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderPage() {
  return render(
    <ToastProvider>
      <ScenarioBuilder />
    </ToastProvider>
  );
}

async function renderReady() {
  renderPage();
  await waitFor(() => {
    expect(screen.getByRole('checkbox', { name: 'Seleziona LED scuola 1' })).toBeChecked();
  });
}

function dock() {
  return screen.getByRole('region', { name: 'Riepilogo scenario e ottimizzazione' });
}

function optimizeButton() {
  return screen.getByRole('button', { name: /Ottimizza portafoglio/ });
}

describe('ScenarioBuilder', () => {
  beforeEach(() => {
    mocks.navigate.mockReset();
    mocks.locationState = null;
    mocks.saveLastResult.mockReset();
    mocks.saveAsScenario.mockReset();
    mocks.loadScenario.mockReset();
    mocks.loadScenario.mockReturnValue(null);
    mocks.loadScenarioDraft.mockReturnValue(null);
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('mostra parametri senza vincoli demo fissi', async () => {
    stubApi();
    renderPage();

    expect(screen.getByLabelText('Budget (EUR)')).toHaveValue(500_000);
    expect(screen.getByLabelText('Obiettivo')).toHaveValue('ENERGY_SAVING');
    expect(screen.getByLabelText('Numero massimo di interventi')).toHaveValue(null);

    await screen.findByText('LED scuola 1');

    expect(screen.queryByText('Vincoli applicati')).not.toBeInTheDocument();
    expect(screen.getByText(/Nessun vincolo inventato/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Apri Assistente AI/ })).toBeInTheDocument();
  });

  it('ledger: ricerca filtrabile, checkbox accessibili e selezione totale', async () => {
    stubApi();
    await renderReady();

    expect(screen.getByText(/5 candidati/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Seleziona FV scuola 1' })).toBeChecked();

    await userEvent.type(screen.getByLabelText('Cerca intervento'), 'FV');
    expect(screen.getByRole('checkbox', { name: 'Seleziona FV scuola 1' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Seleziona LED scuola 1' })).toBeNull();
    expect(screen.getByText(/1 candidato di 5/)).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText('Cerca intervento'));
    await userEvent.click(screen.getByRole('button', { name: 'Deseleziona tutti' }));

    expect(screen.getByRole('checkbox', { name: 'Seleziona LED scuola 1' })).not.toBeChecked();
    expect(within(dock()).getByText('0 interventi selezionati')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Seleziona tutti' }));
    expect(screen.getByRole('checkbox', { name: 'Seleziona LED scuola 1' })).toBeChecked();
  });

  it('aggiorna il riepilogo sticky con costo e numero di selezionati', async () => {
    stubApi();
    await renderReady();

    expect(within(dock()).getByText('5 interventi selezionati')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '67');
    expect(within(dock()).getAllByText('€ 335.000').length).toBeGreaterThan(0);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Seleziona LED scuola 1' }));

    expect(within(dock()).getByText('4 interventi selezionati')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '55');
    expect(within(dock()).getAllByText('€ 275.000').length).toBeGreaterThan(0);
  });

  it('assistente fuori da Scenario: solo collegamento contestuale alla sezione', async () => {
    stubApi();
    await renderReady();
    const link = screen.getByRole('link', { name: /Apri Assistente AI/ });
    expect(link).toHaveAttribute('href', '/assistente-ai');
    expect(screen.queryByPlaceholderText(/Descrivi lo scenario/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Chiedi all.assistente/i })
    ).not.toBeInTheDocument();
  });

  it('applica la proposta accettata nella sezione Assistente AI', async () => {
    mocks.locationState = { aiProposal: PROPOSAL };
    stubApi();
    renderPage();
    await waitFor(() => {
      expect(screen.getByLabelText('Budget (EUR)')).toHaveValue(100_000);
    });
    expect(screen.getByLabelText('Obiettivo')).toHaveValue('CO2_REDUCTION');
    expect(screen.getByRole('checkbox', { name: 'Seleziona LED scuola 1' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Seleziona FV scuola 1' })).not.toBeChecked();
    expect(screen.getByText('Proposta AI applicata')).toBeInTheDocument();
    expect(screen.getByText(/Proposta AI: 4 interventi da escludere/)).toBeInTheDocument();
  });

  it('invia il payload senza vincoli inventati, salva e naviga al risultato', async () => {
    const fetchMock = stubApi();
    await renderReady();

    await userEvent.selectOptions(screen.getByLabelText('Salva come'), 'B');
    await userEvent.click(optimizeButton());

    await waitFor(() => {
      expect(mocks.navigate).toHaveBeenCalledWith('/result');
    });

    const optimizeCall = fetchMock.mock.calls.find(([input]) =>
      String(input).includes('/api/scenarios/SCN-DEMO/optimize')
    );
    expect(optimizeCall).toBeDefined();
    if (!optimizeCall) throw new Error('Chiamata di ottimizzazione non trovata.');
    const requestInit = optimizeCall[1];
    const body = JSON.parse(String(requestInit?.body)) as Record<string, unknown>;

    expect(body).toMatchObject({
      budgetCents: 50_000_000,
      objective: 'ENERGY_SAVING',
      incompatibilities: [],
      prerequisites: [],
      maxNumber: null,
      maxNumberOptionIds: [],
      includeOptionIds: [],
      excludeOptionIds: []
    });
    expect(body.candidateOptionIds).toEqual([
      'OPT-001',
      'OPT-021',
      'OPT-014',
      'OPT-013',
      'OPT-002'
    ]);

    expect(mocks.saveLastResult).toHaveBeenCalledTimes(1);
    expect(mocks.saveLastResult).toHaveBeenCalledWith(
      expect.objectContaining({ budgetCents: 50_000_000, objective: 'ENERGY_SAVING' }),
      RESULT
    );
    expect(mocks.saveAsScenario).toHaveBeenCalledWith(
      'B',
      'Scenario B',
      expect.objectContaining({ budgetCents: 50_000_000 }),
      RESULT
    );
    expect(await screen.findByText('Ottimizzazione completata')).toBeInTheDocument();
  });

  it('invia include/exclude scelti nel ledger e li rimuove deselezionando', async () => {
    const fetchMock = stubApi();
    await renderReady();

    await userEvent.selectOptions(screen.getByLabelText('Vincolo per LED scuola 1'), 'include');
    await userEvent.selectOptions(screen.getByLabelText('Vincolo per FV scuola 1'), 'exclude');
    // Deselezionare un candidato rimuove il suo vincolo.
    await userEvent.click(screen.getByRole('checkbox', { name: 'Seleziona FV scuola 1' }));
    expect(screen.getByLabelText('Vincolo per FV scuola 1')).toHaveValue('');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Seleziona FV scuola 1' }));
    await userEvent.selectOptions(screen.getByLabelText('Vincolo per FV scuola 1'), 'exclude');

    await userEvent.click(optimizeButton());
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/result'));
    const call = fetchMock.mock.calls.find(([input]) =>
      String(input).includes('/api/scenarios/SCN-DEMO/optimize'));
    const body = JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;
    expect(body.includeOptionIds).toEqual(['OPT-001']);
    expect(body.excludeOptionIds).toEqual(['OPT-021']);
  });

  it('mostra lo stato di caricamento durante l’ottimizzazione', async () => {
    let resolveOptimize: (value: unknown) => void = () => undefined;
    const pending = new Promise<unknown>((resolve) => {
      resolveOptimize = resolve;
    });
    stubApi({ optimize: () => pending });
    await renderReady();

    await userEvent.click(optimizeButton());

    expect(await screen.findByText(/solver al lavoro/)).toBeInTheDocument();
    expect(screen.getByText(/ricerca soluzione e prova di ottimalità/)).toBeInTheDocument();
    expect(screen.getByText(/candidati · budget/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Annulla attesa' })).toBeInTheDocument();
    expect(optimizeButton()).toBeDisabled();

    resolveOptimize({ ok: true, json: () => Promise.resolve(RESULT) });
    await waitFor(() => {
      expect(mocks.navigate).toHaveBeenCalledWith('/result');
    });
  });

  it('mostra un errore accessibile se l’ottimizzazione fallisce', async () => {
    stubApi({ optimize: () => errorResponse('solver non disponibile') });
    await renderReady();

    await userEvent.click(optimizeButton());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/solver non disponibile/i);
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(mocks.saveLastResult).not.toHaveBeenCalled();
  });

  it('disabilita l’ottimizzazione con budget nullo o nessun candidato', async () => {
    stubApi();
    await renderReady();

    fireEvent.change(screen.getByLabelText('Budget (EUR)'), { target: { value: '0' } });
    expect(optimizeButton()).toBeDisabled();
    expect(screen.getByText('Inserisci un budget maggiore di zero.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Budget (EUR)'), { target: { value: '500000' } });
    expect(optimizeButton()).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: 'Deseleziona tutti' }));
    expect(optimizeButton()).toBeDisabled();
    expect(
      screen.getByText('Seleziona almeno un intervento candidato.')
    ).toBeInTheDocument();
  });
});
