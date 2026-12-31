import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AiAssistantPanel from '../components/AiAssistantPanel';

const ALL_IDS = ['OPT-001', 'OPT-002', 'OPT-003'];

function okJson(data: unknown) {
  return Promise.resolve({ ok: true, json: () => Promise.resolve(data) });
}

function notOk(text: string) {
  return Promise.resolve({ ok: false, text: () => Promise.resolve(text) });
}

type Stub = (url: string) => Promise<any>;

function stubFetch(handler: Stub) {
  vi.stubGlobal('fetch', vi.fn((input: any) => handler(String(input))));
}

describe('AiAssistantPanel', () => {
  let onApply: ReturnType<typeof vi.fn>;
  let onExcludedIdsChange: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    onApply = vi.fn();
    onExcludedIdsChange = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function renderPanel() {
    return render(
      <AiAssistantPanel
        allOptionIds={ALL_IDS}
        onApply={onApply}
        onExcludedIdsChange={onExcludedIdsChange}
      />
    );
  }

  it('mostra "Modalità locale" quando LLM non è configurato', async () => {
    stubFetch((url) => {
      if (url.includes('/api/ai/status')) {
        return okJson({
          llmConfigured: false,
          activeProvider: 'rule-based',
          notes: ['Assistente locale attivo.']
        });
      }
      return notOk('unexpected');
    });

    renderPanel();

    await waitFor(() => {
      expect(screen.getByText(/Modalità locale/i)).toBeInTheDocument();
    });
  });

  it('mostra "LLM attivo" quando il provider è configurato', async () => {
    stubFetch((url) => {
      if (url.includes('/api/ai/status')) {
        return okJson({
          llmConfigured: true,
          activeProvider: 'llm',
          notes: ['Provider LLM attivo.']
        });
      }
      return notOk('unexpected');
    });

    renderPanel();

    await waitFor(() => {
      expect(screen.getByText(/LLM attivo/i)).toBeInTheDocument();
    });
  });

  it('mostra "Stato AI non disponibile" quando la status call fallisce', async () => {
    stubFetch((url) => {
      if (url.includes('/api/ai/status')) return notOk('boom');
      return notOk('unexpected');
    });

    renderPanel();

    await waitFor(() => {
      expect(screen.getByText(/Stato AI non disponibile/i)).toBeInTheDocument();
    });
  });

  it('invia la richiesta, mostra la proposta LLM e comunica gli esclusi al parent', async () => {
    stubFetch((url) => {
      if (url.includes('/api/ai/status')) {
        return okJson({ llmConfigured: true, activeProvider: 'llm', notes: [] });
      }
      if (url.includes('/api/ai/propose')) {
        return okJson({
          budgetCents: 10_000_000,
          objective: 'CO2_REDUCTION',
          candidateOptionIds: ['OPT-001'],
          explanation: 'Test spiegazione.',
          source: 'LLM',
          missingInformation: [],
          warnings: ['Attenzione: verifica i costi.'],
          requiresHumanReview: true
        });
      }
      return notOk('unexpected');
    });

    renderPanel();

    // espandi
    await userEvent.click(await screen.findByRole('button', { name: /^Apri$/i }));

    const textarea = await screen.findByPlaceholderText(/Descrivi lo scenario/i);
    await userEvent.type(textarea, 'riduci la CO2');

    await userEvent.click(screen.getByRole('button', { name: /Chiedi all.assistente/i }));

    await waitFor(() => {
      expect(screen.getByText(/Test spiegazione/i)).toBeInTheDocument();
      expect(screen.getByText(/Attenzione: verifica i costi/i)).toBeInTheDocument();
    });

    // badge sorgente LLM
    expect(screen.getByText(/^Provider AI$/)).toBeInTheDocument();

    // Il parent deve ricevere OPT-002 e OPT-003 come esclusi proposti
    expect(onExcludedIdsChange).toHaveBeenCalledWith(['OPT-002', 'OPT-003']);
  });

  it('Applica invoca onApply e pulisce l\'evidenziazione', async () => {
    stubFetch((url) => {
      if (url.includes('/api/ai/status')) {
        return okJson({ llmConfigured: false, activeProvider: 'rule-based', notes: [] });
      }
      if (url.includes('/api/ai/propose')) {
        return okJson({
          budgetCents: 5_000_000,
          objective: 'ENERGY_SAVING',
          candidateOptionIds: ['OPT-001', 'OPT-002'],
          explanation: 'ok',
          source: 'RULE_BASED',
          missingInformation: [],
          warnings: [],
          requiresHumanReview: true
        });
      }
      return notOk('unexpected');
    });

    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: /^Apri$/i }));
    const textarea = await screen.findByPlaceholderText(/Descrivi lo scenario/i);
    await userEvent.type(textarea, 'x');
    await userEvent.click(screen.getByRole('button', { name: /Chiedi all.assistente/i }));

    const applyBtn = await screen.findByRole('button', { name: /Applica allo scenario/i });
    await userEvent.click(applyBtn);

    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        budgetCents: 5_000_000,
        objective: 'ENERGY_SAVING',
        candidateOptionIds: ['OPT-001', 'OPT-002']
      })
    );

    // ultima chiamata a onExcludedIdsChange deve essere []
    const calls = onExcludedIdsChange.mock.calls;
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(calls[calls.length - 1][0]).toEqual([]);
  });

  it('Rifiuta pulisce l\'evidenziazione e nasconde la proposta', async () => {
    stubFetch((url) => {
      if (url.includes('/api/ai/status')) {
        return okJson({ llmConfigured: false, activeProvider: 'rule-based', notes: [] });
      }
      if (url.includes('/api/ai/propose')) {
        return okJson({
          budgetCents: 5_000_000,
          objective: 'ENERGY_SAVING',
          candidateOptionIds: ['OPT-001'],
          explanation: 'ok',
          source: 'RULE_BASED',
          missingInformation: [],
          warnings: [],
          requiresHumanReview: true
        });
      }
      return notOk('unexpected');
    });

    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: /^Apri$/i }));
    const textarea = await screen.findByPlaceholderText(/Descrivi lo scenario/i);
    await userEvent.type(textarea, 'x');
    await userEvent.click(screen.getByRole('button', { name: /Chiedi all.assistente/i }));

    const rejectBtn = await screen.findByRole('button', { name: /^Rifiuta$/i });
    await userEvent.click(rejectBtn);

    await waitFor(() => {
      expect(screen.queryByText(/Proposta dell'assistente/i)).not.toBeInTheDocument();
    });

    const calls = onExcludedIdsChange.mock.calls;
    expect(calls[calls.length - 1][0]).toEqual([]);
    expect(onApply).not.toHaveBeenCalled();
  });

  it('mostra errore se la chiamata al provider fallisce', async () => {
    stubFetch((url) => {
      if (url.includes('/api/ai/status')) {
        return okJson({ llmConfigured: false, activeProvider: 'rule-based', notes: [] });
      }
      if (url.includes('/api/ai/propose')) {
        return notOk('Provider non raggiungibile');
      }
      return notOk('unexpected');
    });

    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: /^Apri$/i }));
    const textarea = await screen.findByPlaceholderText(/Descrivi lo scenario/i);
    await userEvent.type(textarea, 'x');
    await userEvent.click(screen.getByRole('button', { name: /Chiedi all.assistente/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Provider non raggiungibile/i);
    });
  });

  it('mostra il badge regole locali quando il provider non è utilizzabile', async () => {
    stubFetch((url) => {
      if (url.includes('/api/ai/status')) {
        return okJson({ llmConfigured: true, activeProvider: 'llm', notes: [] });
      }
      if (url.includes('/api/ai/propose')) {
        return okJson({
          budgetCents: 1_000_000,
          objective: 'ENERGY_SAVING',
          candidateOptionIds: ['OPT-001', 'OPT-002', 'OPT-003'],
          explanation: 'fallback',
          source: 'LLM_FALLBACK_RULE_BASED',
          missingInformation: [],
          warnings: ['Provider LLM non raggiungibile.'],
          requiresHumanReview: true
        });
      }
      return notOk('unexpected');
    });

    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: /^Apri$/i }));
    const textarea = await screen.findByPlaceholderText(/Descrivi lo scenario/i);
    await userEvent.type(textarea, 'x');
    await userEvent.click(screen.getByRole('button', { name: /Chiedi all.assistente/i }));

    await waitFor(() => {
      expect(screen.getByText(/Regole locali \(provider non utilizzabile\)/i)).toBeInTheDocument();
    });

    // Nessun escluso proposto (tutti i candidati restano)
    expect(onExcludedIdsChange).toHaveBeenCalledWith([]);
  });

  it('proposta con mancanti: applica solo dopo averli completati', async () => {
    stubFetch((url) => {
      if (url.includes('/api/ai/status')) {
        return okJson({ llmConfigured: false, activeProvider: 'rule-based', notes: [] });
      }
      if (url.includes('/api/ai/propose')) {
        return okJson({
          budgetCents: null,
          objective: null,
          candidateOptionIds: ['OPT-001'],
          explanation: 'Ho letto solo una parte.',
          source: 'RULE_BASED',
          missingInformation: [
            'Budget: quanto vuoi spendere al massimo?',
            'Obiettivo: risparmio energetico, risparmio economico o riduzione della CO2?'
          ],
          warnings: [],
          requiresHumanReview: true
        });
      }
      if (url.includes('/api/runs')) return okJson([]);
      return notOk('unexpected');
    });

    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: /^Apri$/i }));
    await userEvent.type(await screen.findByPlaceholderText(/Descrivi lo scenario/i), 'efficienta');
    await userEvent.click(screen.getByRole('button', { name: /Chiedi all.assistente/i }));

    const applyBtn = await screen.findByRole('button', { name: /Applica allo scenario/i });
    expect(applyBtn).toBeDisabled();
    expect(screen.getAllByText('Da indicare')).toHaveLength(2);

    await userEvent.type(screen.getByLabelText(/Budget massimo/), '250000');
    await userEvent.selectOptions(screen.getByLabelText(/^Obiettivo$/), 'ENERGY_SAVING');
    expect(applyBtn).toBeEnabled();
    await userEvent.click(applyBtn);
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({ budgetCents: 25_000_000, objective: 'ENERGY_SAVING' })
    );
  });

  it('spiega un risultato salvato con domanda rapida', async () => {
    stubFetch((url) => {
      if (url.includes('/api/ai/status')) {
        return okJson({ llmConfigured: false, activeProvider: 'rule-based', notes: [] });
      }
      if (url.includes('/api/ai/explain')) {
        return okJson({
          answer: 'Investimento di 90.000 euro su budget di 100.000 euro.',
          source: 'RULE_BASED',
          runId: 'run-1',
          snapshotId: 'demo@3',
          citedOptionIds: ['OPT-001'],
          warnings: [],
          dataNotice: 'Dati sintetici da demo: le stime non sono garantite.'
        });
      }
      if (url.includes('/api/runs')) {
        return okJson([
          {
            runId: 'run-1',
            budgetCents: 10_000_000,
            objective: 'ENERGY_SAVING',
            createdAt: '2026-12-31T09:00:00Z'
          }
        ]);
      }
      return notOk('unexpected');
    });

    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: /^Apri$/i }));
    await userEvent.click(
      await screen.findByRole('button', { name: /Spiegami questo portafoglio/ })
    );
    await waitFor(() => {
      expect(screen.getByText(/Investimento di 90.000/)).toBeInTheDocument();
      expect(screen.getByText(/Dati sintetici da demo/)).toBeInTheDocument();
    });
  });
});
