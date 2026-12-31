import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router-dom';
import ImportPage from '../pages/ImportPage';
import { ToastProvider } from '../components/ui/Toast';

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>;

function stubFetch(handler: FetchLike) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => handler(input, init))
  );
}

function okJson(data: unknown) {
  return Promise.resolve({
    ok: true,
    json: () => Promise.resolve(data),
    text: () => Promise.resolve('')
  });
}

function notOk(text: string) {
  return Promise.resolve({ ok: false, text: () => Promise.resolve(text) });
}

const PREVIEW = {
  valid: 1,
  invalid: 1,
  rows: [
    { rowNumber: 2, id: 'BLD-101', errors: [] },
    { rowNumber: 3, id: 'BLD-102', errors: ['Latitudine non valida', 'Campo obbligatorio'] }
  ]
};

const PREVIEW_OK = {
  valid: 2,
  invalid: 0,
  rows: [
    { rowNumber: 2, id: 'BLD-101', errors: [] },
    { rowNumber: 3, id: 'BLD-102', errors: [] }
  ]
};

const COMMIT = {
  inserted: 2,
  skipped: 1,
  skippedDetails: [{ row: 4, id: 'BLD-103', errors: ['Record duplicato'] }]
};

function renderPage() {
  return render(
    <BrowserRouter>
      <ToastProvider>
        <ImportPage />
      </ToastProvider>
    </BrowserRouter>
  );
}

const DATASETS_DEMO = {
  activeDatasetId: 'demo',
  datasets: [
    {
      id: 'demo',
      name: 'Dataset demo',
      provenance: 'SYNTHETIC',
      synthetic: true,
      active: true,
      createdAt: null,
      buildingCount: 100
    }
  ]
};

function csvHandler(preview: unknown, commit: unknown): FetchLike {
  return (input) => {
    const url = String(input);
    if (url.includes('/api/imports/buildings/validate')) return okJson(preview);
    if (url.includes('/api/imports/buildings/commit')) return okJson(commit);
    if (url.includes('/api/imports/datasets')) return okJson(DATASETS_DEMO);
    return notOk('unexpected');
  };
}

async function loadExampleAndValidate() {
  await userEvent.click(screen.getByRole('button', { name: /Carica esempio/i }));
  await userEvent.click(screen.getByRole('button', { name: /Valida CSV/i }));
  await waitFor(() => {
    expect(screen.getByRole('heading', { name: /Esito della validazione/i })).toBeInTheDocument();
  });
}

describe('ImportPage', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('mostra stepper, editor etichettato e motivi di disabilitazione', () => {
    stubFetch(csvHandler(PREVIEW, COMMIT));
    renderPage();

    expect(screen.getByRole('heading', { name: 'Import CSV edifici' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: /Avanzamento dell'import/i })).toBeInTheDocument();
    expect(screen.getByText('Contenuto')).toBeInTheDocument();
    expect(screen.getByLabelText(/Contenuto CSV/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Valida CSV/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Importa i record validi/i })).toBeDisabled();
    expect(
      screen.getByText(/Inserisci o carica un CSV per abilitare la validazione/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Valida il CSV per abilitare/i)
    ).toBeInTheDocument();
  });

  it('valida il CSV, mostra il riepilogo e la tabella degli errori', async () => {
    stubFetch(csvHandler(PREVIEW, COMMIT));
    renderPage();

    await loadExampleAndValidate();

    expect(screen.getByRole('table', { name: /Righe con errori di validazione/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Riga' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Errori' })).toBeInTheDocument();
    expect(
      screen.getByText('Latitudine non valida; Campo obbligatorio')
    ).toBeInTheDocument();

    expect(screen.getByText('Validazione completata con errori')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Importa i record validi/i })).toBeEnabled();

    const currentStep = screen.getByText('Validazione').closest('li');
    expect(currentStep).toHaveAttribute('aria-current', 'step');
  });

  it('conferma l\'import e riconcilia gli scarti con skippedDetails', async () => {
    stubFetch(csvHandler(PREVIEW_OK, COMMIT));
    renderPage();

    await loadExampleAndValidate();
    expect(
      screen.getByText(/Tutte le righe del CSV superano la validazione/i)
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Importa i record validi/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Esito dell'import/i })).toBeInTheDocument();
    });
    expect(
      screen.getByRole('table', { name: /Dettaglio dei record scartati/i })
    ).toBeInTheDocument();
    expect(screen.getByText('Record duplicato')).toBeInTheDocument();
    expect(screen.getByText('Import completato')).toBeInTheDocument();
  });

  it('segnala gli scarti senza dettaglio quando skippedDetails manca', async () => {
    stubFetch(
      csvHandler(PREVIEW_OK, { inserted: 1, skipped: 2 })
    );
    renderPage();

    await loadExampleAndValidate();
    await userEvent.click(screen.getByRole('button', { name: /Importa i record validi/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Dettaglio degli scarti non disponibile/i)
      ).toBeInTheDocument();
    });
  });

  it('mostra un errore di validazione con role alert e mantiene la pagina', async () => {
    stubFetch((input) => {
      const url = String(input);
      if (url.includes('/api/imports/buildings/validate')) return notOk('CSV malformato');
      return notOk('unexpected');
    });
    renderPage();

    fireEvent.change(screen.getByLabelText(/Contenuto CSV/i), {
      target: { value: 'id,name\nBLD-1,Scuola' }
    });
    await userEvent.click(screen.getByRole('button', { name: /Valida CSV/i }));

    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(alerts.some((node) => /CSV malformato/.test(node.textContent ?? ''))).toBe(true);
    });
    expect(screen.getByRole('heading', { name: 'Import CSV edifici' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Contenuto CSV/i)).toHaveValue('id,name\nBLD-1,Scuola');
  });

  it('invia il token amministratore nelle richieste di import', async () => {
    const inits: (RequestInit | undefined)[] = [];
    stubFetch((input, init) => {
      inits.push(init);
      return csvHandler(PREVIEW_OK, COMMIT)(input, init);
    });
    renderPage();

    await userEvent.type(screen.getByLabelText(/Token amministratore/i), 'segreto');
    await loadExampleAndValidate();

    const validateInit = inits.find((init) =>
      String((init as RequestInit | undefined)?.body ?? '').includes('BLD-101')
    );
    expect(validateInit).toBeDefined();
    const headers = validateInit?.headers as Record<string, string>;
    expect(headers['X-Admin-Token']).toBe('segreto');
  });

  it('lista import salvati: attiva dal menu, rimuove con conferma, torna alla demo', async () => {
    const demo = DATASETS_DEMO.datasets[0];
    const salvato = {
      id: 'ds-1',
      name: 'Edifici comunali',
      provenance: 'REAL',
      synthetic: false,
      active: false,
      createdAt: '2026-12-31T09:00:00Z',
      buildingCount: 8
    };
    let state = { activeDatasetId: 'demo', datasets: [demo, salvato] };
    const calls: string[] = [];
    stubFetch((input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url}`);
      if (url.endsWith('/api/imports/datasets') && method === 'GET') return okJson(state);
      if (url.includes('/api/imports/datasets/ds-1/activate')) {
        state = {
          activeDatasetId: 'ds-1',
          datasets: [
            { ...demo, active: false },
            { ...salvato, active: true }
          ]
        };
        return okJson(state);
      }
      if (url.includes('/api/imports/datasets/demo/activate')) {
        state = { activeDatasetId: 'demo', datasets: [demo, salvato] };
        return okJson(state);
      }
      if (url.includes('/api/imports/datasets/ds-1') && method === 'DELETE') {
        state = { activeDatasetId: 'demo', datasets: [demo] };
        return okJson(state);
      }
      return notOk('unexpected');
    });
    renderPage();
    await userEvent.type(screen.getByLabelText(/Token amministratore/i), 'segreto');
    await userEvent.click(screen.getByRole('button', { name: /Aggiorna lista/i }));

    expect(await screen.findByText('Edifici comunali')).toBeInTheDocument();
    expect(screen.getByText('Dati reali autorizzati')).toBeInTheDocument();
    expect(screen.getByText(/È attivo il dataset demo: dati sintetici/i)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /Import salvati/i })).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText(/Dataset attivo/i), 'ds-1');
    await waitFor(() => {
      expect(screen.getByText(/Edifici comunali: dati reali autorizzati, 8 edifici/i)).toBeInTheDocument();
    });
    expect(calls.some((call) => call.includes('POST') && call.includes('ds-1/activate'))).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: /Torna alla demo/i }));
    await waitFor(() => {
      expect(screen.getByText(/È attivo il dataset demo: dati sintetici/i)).toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole('button', { name: /^Rimuovi$/i }));
    expect(screen.getByText(/Rimuovere Edifici comunali/i)).toBeInTheDocument();
    expect(calls.some((call) => call.startsWith('DELETE'))).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: /Conferma rimozione/i }));
    await waitFor(() => {
      expect(screen.queryByText('Edifici comunali')).not.toBeInTheDocument();
    });
    expect(calls.some((call) => call.startsWith('DELETE'))).toBe(true);
  });

  it('dati reali: import bloccato finché manca la conferma di autorizzazione', async () => {
    stubFetch(csvHandler(PREVIEW_OK, COMMIT));
    renderPage();
    await loadExampleAndValidate();
    await userEvent.selectOptions(screen.getByLabelText(/Provenienza dati/i), 'REAL');
    expect(screen.getByRole('button', { name: /Importa i record validi/i })).toBeDisabled();
    expect(screen.getByText(/Conferma l.autorizzazione alla pubblicazione/i)).toBeInTheDocument();
    await userEvent.click(
      screen.getByLabelText(/Confermo di avere l'autorizzazione a pubblicare/i)
    );
    expect(screen.getByRole('button', { name: /Importa i record validi/i })).toBeEnabled();
  });
});
