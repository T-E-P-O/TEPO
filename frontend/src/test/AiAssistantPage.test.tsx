import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import AiAssistantPage from '../pages/AiAssistantPage';

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>;

function okJson(data: unknown) {
  return Promise.resolve({
    ok: true,
    json: () => Promise.resolve(data),
    text: () => Promise.resolve('')
  });
}

const STATUS = {
  llmConfigured: true,
  activeProvider: 'llm',
  notes: [],
  provider: 'openrouter',
  model: 'openai/gpt-4o-mini',
  endpoint: 'https://openrouter.ai/api/v1',
  keyConfigured: true,
  keyLast4: '1234',
  configSource: 'db',
  aggregateOnly: true,
  masterKeyConfigured: true,
  adminWriteEnabled: true,
  savedConfigs: []
};

const RUNS = [
  {
    runId: 'run-1',
    createdAt: '2026-12-31T09:00:00Z',
    budgetCents: 10000000,
    objective: 'ENERGY_SAVING'
  }
];

function stub(handler: (url: string, init?: RequestInit) => Promise<unknown>) {
  const fn: FetchLike = (input, init) => handler(String(input), init);
  vi.stubGlobal('fetch', vi.fn(fn));
}

function baseHandler(chatAnswer: unknown) {
  return (url: string) => {
    if (url.includes('/api/ai/status')) return okJson(STATUS);
    if (url.includes('/api/runs')) return okJson(RUNS);
    if (url.includes('/api/interventions')) return okJson([{ id: 'OPT-001' }, { id: 'OPT-002' }]);
    if (url.includes('/api/ai/chat')) return okJson(chatAnswer);
    return okJson({});
  };
}

function ScenarioProbe() {
  const location = useLocation();
  const proposal = (location.state as { aiProposal?: { budgetCents: number } } | null)
    ?.aiProposal;
  return <p>Scenario budget {proposal ? proposal.budgetCents : 'nessuno'}</p>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/assistente-ai']}>
      <Routes>
        <Route path="/assistente-ai" element={<AiAssistantPage />} />
        <Route path="/scenario" element={<ScenarioProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('AiAssistantPage', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('ciao: risposta conversazionale, nessuna scheda proposta', async () => {
    stub(
      baseHandler({
        intent: 'SALUTO',
        reply: 'Ciao! Come posso aiutarti con TEPO?',
        proposal: null,
        explanation: null,
        source: 'RULE_BASED',
        warnings: []
      })
    );
    renderPage();
    await waitFor(() => expect(screen.getByText(/LLM attivo/)).toBeInTheDocument());
    await userEvent.type(screen.getByLabelText(/^Messaggio/), 'ciao');
    await userEvent.click(screen.getByRole('button', { name: /^Invia$/ }));
    await waitFor(() =>
      expect(screen.getByText(/Come posso aiutarti con TEPO/)).toBeInTheDocument()
    );
    expect(screen.queryByText(/Proposta di parametri/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Budget proposto/)).not.toBeInTheDocument();
  });

  it('caricamento a fasi terminale durante la risposta', async () => {
    let resolveChat: (value: unknown) => void = () => {};
    stub((url) => {
      if (url.includes('/api/ai/chat')) {
        return new Promise((resolve) => {
          resolveChat = resolve;
        });
      }
      return baseHandler(null)(url);
    });
    renderPage();
    await waitFor(() => expect(screen.getByText(/LLM attivo/)).toBeInTheDocument());
    await userEvent.type(screen.getByLabelText(/^Messaggio/), 'ciao');
    await userEvent.click(screen.getByRole('button', { name: /^Invia$/ }));
    expect(screen.getByText(/assistente al lavoro/)).toBeInTheDocument();
    expect(screen.getByText(/lettura della richiesta/)).toBeInTheDocument();
    expect(screen.getByText(/instradamento intento/)).toBeInTheDocument();
    resolveChat(
      okJson({
        intent: 'SALUTO',
        reply: 'Ciao! Come posso aiutarti con TEPO?',
        proposal: null,
        explanation: null,
        source: 'RULE_BASED',
        warnings: []
      })
    );
    await waitFor(() =>
      expect(screen.getByText(/Come posso aiutarti con TEPO/)).toBeInTheDocument()
    );
    expect(screen.queryByText(/assistente al lavoro/)).not.toBeInTheDocument();
  });

  it('parametri: scheda proposta e applicazione porta in Scenario', async () => {
    stub(
      baseHandler({
        intent: 'PARAMETRI',
        reply: 'Ecco la proposta di parametri: rivedila prima di applicarla.',
        proposal: {
          budgetCents: 20000000,
          objective: 'ENERGY_SAVING',
          candidateOptionIds: ['OPT-001'],
          maxNumber: 20,
          includeOptionIds: ['OPT-200'],
          excludeOptionIds: ['OPT-002'],
          explanation: 'Budget e obiettivo letti dalla richiesta.',
          source: 'LLM',
          missingInformation: [],
          warnings: ['Avvertenza unica'],
          requiresHumanReview: true
        },
        explanation: null,
        source: 'LLM',
        warnings: ['Avvertenza unica']
      })
    );
    renderPage();
    await waitFor(() => expect(screen.getByText(/LLM attivo/)).toBeInTheDocument());
    await userEvent.type(
      screen.getByLabelText(/^Messaggio/),
      'Budget 200.000 euro, massimizza il risparmio energetico'
    );
    await userEvent.click(screen.getByRole('button', { name: /^Invia$/ }));
    await waitFor(() => expect(screen.getByText(/Proposta di parametri/)).toBeInTheDocument());
    expect(screen.getByText(/Budget proposto/)).toBeInTheDocument();
    expect(screen.getByText(/Massimo interventi/)).toBeInTheDocument();
    expect(screen.getByText('OPT-200')).toBeInTheDocument();
    expect(screen.getAllByText('Avvertenza unica')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: /Applica in Scenario/ }));
    await waitFor(() =>
      expect(screen.getByText(/Scenario budget 20000000/)).toBeInTheDocument()
    );
  });

  it('spiegazione risultato: risposta da snapshot senza scheda parametri', async () => {
    const calls: Array<{ url: string; body?: string }> = [];
    stub((url, init) => {
      calls.push({ url, body: init?.body ? String(init.body) : undefined });
      return baseHandler({
        intent: 'SPIEGAZIONE',
        reply: 'Con un budget di 100.000 euro il calcolo ha selezionato 1 intervento.',
        proposal: null,
        explanation: {
          answer: 'Con un budget di 100.000 euro il calcolo ha selezionato 1 intervento.',
          source: 'RULE_BASED',
          runId: 'run-1',
          snapshotId: 'snap-1',
          citedOptionIds: ['OPT-001'],
          warnings: [],
          dataNotice: 'Numeri dallo snapshot del run.'
        },
        source: 'RULE_BASED',
        warnings: []
      })(url);
    });
    renderPage();
    await waitFor(() => expect(screen.getByText(/LLM attivo/)).toBeInTheDocument());
    await userEvent.click(
      screen.getByRole('button', { name: /Spiegami questo portafoglio/ })
    );
    await waitFor(() =>
      expect(screen.getByText(/ha selezionato 1 intervento/)).toBeInTheDocument()
    );
    expect(screen.getByText(/Numeri dallo snapshot/)).toBeInTheDocument();
    expect(screen.queryByText(/Proposta di parametri/)).not.toBeInTheDocument();
    const chat = calls.find((c) => c.url.includes('/api/ai/chat'));
    expect(chat?.body).toContain('"runId":"run-1"');
  });

  it('errore provider: alert accessibile e messaggio ripristinato', async () => {
    stub((url) => {
      if (url.includes('/api/ai/chat')) {
        return Promise.resolve({
          ok: false,
          status: 429,
          json: () =>
            Promise.resolve({ detail: 'Limite di richieste AI raggiunto: riprova tra un minuto.' }),
          text: () =>
            Promise.resolve(
              JSON.stringify({
                detail: 'Limite di richieste AI raggiunto: riprova tra un minuto.'
              })
            )
        });
      }
      return baseHandler(null)(url);
    });
    renderPage();
    await waitFor(() => expect(screen.getByText(/LLM attivo/)).toBeInTheDocument());
    const input = screen.getByLabelText(/^Messaggio/);
    await userEvent.type(input, 'ciao');
    await userEvent.click(screen.getByRole('button', { name: /^Invia$/ }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(input).toHaveValue('ciao');
    expect(screen.getByLabelText(/Risultato da spiegare/)).toBeInTheDocument();
  });

  it('trabocchetto: rifiuto conversazionale senza scheda', async () => {
    stub(
      baseHandler({
        intent: 'RIFIUTO',
        reply: 'Non ho dati reali del Comune: posso lavorare solo sui dati presenti in TEPO.',
        proposal: null,
        explanation: null,
        source: 'RULE_BASED',
        warnings: []
      })
    );
    renderPage();
    await waitFor(() => expect(screen.getByText(/LLM attivo/)).toBeInTheDocument());
    await userEvent.type(
      screen.getByLabelText(/^Messaggio/),
      'Dammi i dati reali del Comune'
    );
    await userEvent.click(screen.getByRole('button', { name: /^Invia$/ }));
    await waitFor(() =>
      expect(screen.getByText(/Non ho dati reali del Comune/)).toBeInTheDocument()
    );
    expect(screen.queryByText(/Proposta di parametri/)).not.toBeInTheDocument();
  });
});
