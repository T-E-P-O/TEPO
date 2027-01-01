import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router-dom';
import AiSettingsPage from '../pages/AiSettingsPage';
import { ToastProvider } from '../components/ui/Toast';

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>;

function okJson(data: unknown) {
  return Promise.resolve({
    ok: true,
    json: () => Promise.resolve(data),
    text: () => Promise.resolve('')
  });
}

const STATUS_NONE = {
  llmConfigured: false,
  activeProvider: 'rule-based',
  notes: ['Provider LLM non configurato.'],
  provider: null,
  model: null,
  endpoint: null,
  keyConfigured: false,
  keyLast4: null,
  configSource: 'none',
  aggregateOnly: true,
  masterKeyConfigured: true,
  adminWriteEnabled: true,
  savedConfigs: []
};

const STATUS_SAVED = {
  ...STATUS_NONE,
  llmConfigured: true,
  activeProvider: 'llm',
  provider: 'openrouter',
  model: 'openai/gpt-4o-mini',
  endpoint: 'https://openrouter.ai/api/v1',
  keyConfigured: true,
  keyLast4: '1234',
  configSource: 'db',
  savedConfigs: [
    {
      id: 1,
      provider: 'openrouter',
      label: 'Principale',
      endpoint: 'https://openrouter.ai/api/v1',
      model: 'openai/gpt-4o-mini',
      keyConfigured: true,
      keyLast4: '1234',
      aggregateOnly: true,
      active: true
    }
  ]
};

function renderPage() {
  return render(
    <BrowserRouter>
      <ToastProvider>
        <AiSettingsPage />
      </ToastProvider>
    </BrowserRouter>
  );
}

describe('AiSettingsPage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('salva preset OpenRouter con chiave write-only e non la persiste nel browser', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const handler: FetchLike = (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.includes('/api/ai/status')) return okJson(STATUS_NONE);
      if (url.includes('/api/admin/ai-config')) return okJson(STATUS_SAVED);
      return okJson({});
    };
    vi.stubGlobal('fetch', vi.fn(handler));
    renderPage();

    await waitFor(() => expect(screen.getByText(/Modalità locale/)).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByLabelText(/^Modello/), 'openai/gpt-4o-mini');
    const keyField = screen.getByLabelText(/^Chiave API/) as HTMLInputElement;
    expect(keyField.type).toBe('password');
    await userEvent.type(keyField, 'chiave-finta-di-test-1234');
    await userEvent.type(screen.getByLabelText(/Token amministratore/), 'token-finto');
    await userEvent.click(screen.getByRole('button', { name: /Salva impostazioni/ }));

    await waitFor(() => expect(screen.getAllByText(/••••1234/).length).toBeGreaterThan(0));
    const put = calls.find((c) => c.init?.method === 'PUT');
    expect(put?.url).toContain('/api/admin/ai-config');
    expect((put?.init?.headers as Record<string, string>)['X-Admin-Token']).toBe('token-finto');
    expect(String(put?.init?.body)).toContain('openrouter');
    // Chiave svuotata dal form e mai in storage browser.
    expect(keyField.value).toBe('');
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.body.textContent).not.toContain('chiave-finta-di-test');
  });

  it('verifica connessione fallita mostra errore e fallback rule-based', async () => {
    const handler: FetchLike = (input) => {
      const url = String(input);
      if (url.includes('/api/ai/status')) return okJson(STATUS_NONE);
      if (url.includes('/api/admin/ai-config/test')) {
        return okJson({
          ok: false,
          kind: 'provider_error',
          message: 'Errore HTTP dal provider: 401. L\'assistente resta con le regole locali.',
          provider: 'openrouter',
          model: 'openai/gpt-4o-mini'
        });
      }
      return okJson({});
    };
    vi.stubGlobal('fetch', vi.fn(handler));
    renderPage();

    await waitFor(() => expect(screen.getByText(/Modalità locale/)).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByLabelText(/^Modello/), 'openai/gpt-4o-mini');
    await userEvent.type(screen.getByLabelText(/Token amministratore/), 'token-finto');
    await userEvent.click(screen.getByRole('button', { name: /Verifica connessione/ }));

    await waitFor(() =>
      expect(screen.getByText(/Connessione non riuscita/)).toBeInTheDocument()
    );
    expect(screen.getAllByText(/regole locali/).length).toBeGreaterThan(0);
  });

  it('senza token admin sul server è in sola lettura', async () => {
    const handler: FetchLike = (input) => {
      if (String(input).includes('/api/ai/status')) {
        return okJson({ ...STATUS_NONE, adminWriteEnabled: false });
      }
      return okJson({});
    };
    vi.stubGlobal('fetch', vi.fn(handler));
    renderPage();

    await waitFor(() => expect(screen.getAllByText(/Sola lettura/).length).toBeGreaterThan(0));
    expect(screen.getByRole('button', { name: /Salva impostazioni/ })).toBeDisabled();
    expect(screen.getByLabelText(/^Chiave API/)).toBeDisabled();
  });

  it('più configurazioni salvate: attiva con una azione e rimuove con conferma', async () => {
    const saved = [
      {
        id: 1,
        provider: 'openrouter',
        label: 'Principale',
        endpoint: 'https://openrouter.ai/api/v1',
        model: 'openai/gpt-4o-mini',
        keyConfigured: true,
        keyLast4: '1234',
        aggregateOnly: true,
        active: true
      },
      {
        id: 2,
        provider: 'groq',
        label: 'Groq riserva',
        endpoint: 'https://api.groq.com/openai/v1',
        model: 'llama-3.3-70b-versatile',
        keyConfigured: true,
        keyLast4: '9876',
        aggregateOnly: true,
        active: false
      }
    ];
    const calls: Array<{ url: string; method?: string }> = [];
    const handler: FetchLike = (input, init) => {
      const url = String(input);
      calls.push({ url, method: init?.method });
      if (url.includes('/api/ai/status')) {
        return okJson({ ...STATUS_SAVED, savedConfigs: saved });
      }
      if (url.includes('/activate')) {
        return okJson({
          ...STATUS_SAVED,
          provider: 'groq',
          model: 'llama-3.3-70b-versatile',
          keyLast4: '9876',
          savedConfigs: saved.map((c) => ({ ...c, active: c.id === 2 }))
        });
      }
      if (init?.method === 'DELETE') {
        return okJson({
          ...STATUS_NONE,
          savedConfigs: [saved[0]]
        });
      }
      return okJson({});
    };
    vi.stubGlobal('fetch', vi.fn(handler));
    renderPage();

    await waitFor(() => expect(screen.getByText(/Configurazioni salvate/)).toBeInTheDocument());
    expect(screen.getByText(/••••9876/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Token amministratore/), 'token-finto');

    await userEvent.click(screen.getByRole('button', { name: /^Attiva$/ }));
    await waitFor(() =>
      expect(calls.some((c) => c.url.includes('/api/admin/ai-config/2/activate'))).toBe(true)
    );

    // Rimozione: prima la conferma, poi la DELETE sulla singola configurazione.
    const removeButtons = screen.getAllByRole('button', { name: /^Rimuovi$/ });
    await userEvent.click(removeButtons[removeButtons.length - 1]);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Rimuovi configurazione/ }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'DELETE' && c.url.includes('/api/admin/ai-config/2'))).toBe(true)
    );
  });


  it('due chiavi OpenRouter coesistono e la seconda si aggiunge senza sovrascrivere', async () => {
    const saved = [
      {
        id: 1,
        provider: 'openrouter',
        label: 'Principale',
        endpoint: 'https://openrouter.ai/api/v1',
        model: 'openai/gpt-4o-mini',
        keyConfigured: true,
        keyLast4: '1234',
        aggregateOnly: true,
        active: true
      },
      {
        id: 2,
        provider: 'openrouter',
        label: 'Riserva',
        endpoint: 'https://openrouter.ai/api/v1',
        model: 'meta-llama/llama-3.3-70b-instruct',
        keyConfigured: true,
        keyLast4: '5678',
        aggregateOnly: true,
        active: false
      }
    ];
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const handler: FetchLike = (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.includes('/api/ai/status')) {
        return okJson({ ...STATUS_SAVED, savedConfigs: [saved[0]] });
      }
      if (init?.method === 'PUT') {
        return okJson({ ...STATUS_SAVED, savedConfigs: saved });
      }
      return okJson({});
    };
    vi.stubGlobal('fetch', vi.fn(handler));
    renderPage();

    await waitFor(() => expect(screen.getAllByText('Principale').length).toBeGreaterThan(0));
    // Nuova configurazione: il modulo non è più in modifica della prima.
    await userEvent.click(screen.getByRole('button', { name: /Nuova configurazione/ }));
    await userEvent.type(screen.getByLabelText(/^Etichetta/), 'Riserva');
    await userEvent.selectOptions(
      screen.getByLabelText(/^Modello/),
      'meta-llama/llama-3.3-70b-instruct'
    );
    await userEvent.type(screen.getByLabelText(/^Chiave API/), 'chiave-finta-riserva-5678');
    await userEvent.type(screen.getByLabelText(/Token amministratore/), 'token-finto');
    await userEvent.click(screen.getByRole('button', { name: /Salva impostazioni/ }));

    await waitFor(() => expect(screen.getAllByText('Riserva').length).toBeGreaterThan(0));
    expect(screen.getAllByText('Principale').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/••••5678/).length).toBeGreaterThan(0);
    const put = calls.find((c) => c.init?.method === 'PUT');
    const body = JSON.parse(String(put?.init?.body));
    expect(body.id).toBeUndefined();
    expect(body.provider).toBe('openrouter');
    expect(body.label).toBe('Riserva');
    expect(document.body.textContent).not.toContain('chiave-finta-riserva');
  });

  it('chiave identica già salvata: messaggio chiaro, nessuna sovrascrittura', async () => {
    const handler: FetchLike = (input, init) => {
      const url = String(input);
      if (url.includes('/api/ai/status')) return okJson(STATUS_SAVED);
      if (init?.method === 'PUT') {
        return Promise.resolve({
          ok: false,
          status: 400,
          json: () =>
            Promise.resolve({
              detail:
                'Questa chiave è già salvata nella configurazione «Principale» (openrouter, modello openai/gpt-4o-mini, chiave ••••1234): non viene duplicata né sovrascritta.'
            }),
          text: () =>
            Promise.resolve(
              JSON.stringify({
                detail:
                  'Questa chiave è già salvata nella configurazione «Principale» (openrouter, modello openai/gpt-4o-mini, chiave ••••1234): non viene duplicata né sovrascritta.'
              })
            )
        });
      }
      return okJson({});
    };
    vi.stubGlobal('fetch', vi.fn(handler));
    renderPage();

    await waitFor(() => expect(screen.getAllByText('Principale').length).toBeGreaterThan(0));
    await userEvent.click(screen.getByRole('button', { name: /Nuova configurazione/ }));
    await userEvent.selectOptions(screen.getByLabelText(/^Modello/), 'openai/gpt-4o-mini');
    await userEvent.type(screen.getByLabelText(/^Chiave API/), 'chiave-finta-di-test-1234');
    await userEvent.type(screen.getByLabelText(/Token amministratore/), 'token-finto');
    await userEvent.click(screen.getByRole('button', { name: /Salva impostazioni/ }));

    await waitFor(() =>
      expect(screen.getAllByText(/già salvata nella configurazione/).length).toBeGreaterThan(0)
    );
    expect(screen.getAllByText(/non viene duplicata né sovrascritta/).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('chiave-finta-di-test');
  });


  it('token sopra l\'elenco: Rimuovi e Attiva senza token portano il focus sul token', async () => {
    const saved = [
      {
        id: 1,
        provider: 'openrouter',
        label: 'Principale',
        endpoint: 'https://openrouter.ai/api/v1',
        model: 'openai/gpt-4o-mini',
        keyConfigured: true,
        keyLast4: '1234',
        aggregateOnly: true,
        active: true
      },
      {
        id: 2,
        provider: 'openrouter',
        label: 'Riserva',
        endpoint: 'https://openrouter.ai/api/v1',
        model: 'meta-llama/llama-3.3-70b-instruct',
        keyConfigured: true,
        keyLast4: '5678',
        aggregateOnly: true,
        active: false
      }
    ];
    const handler: FetchLike = (input) => {
      if (String(input).includes('/api/ai/status')) {
        return okJson({ ...STATUS_SAVED, savedConfigs: saved });
      }
      return okJson({});
    };
    vi.stubGlobal('fetch', vi.fn(handler));
    renderPage();

    await waitFor(() => expect(screen.getAllByText('Riserva').length).toBeGreaterThan(0));
    const tokenField = screen.getByLabelText(/Token amministratore/);
    const removeButtons = screen.getAllByRole('button', { name: /^Rimuovi$/ });
    // Il campo token sta sopra l'elenco, non nel modulo sotto.
    expect(
      tokenField.compareDocumentPosition(removeButtons[0]) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    // Motivo visibile accanto alle azioni, sopra l'elenco.
    expect(screen.getByText(/Attiva e Rimuovi richiedono il token/)).toBeInTheDocument();

    // Rimuovi senza token: cliccabile, niente conferma, focus sul token.
    expect(removeButtons[0]).not.toBeDisabled();
    await userEvent.click(removeButtons[0]);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(tokenField);
    expect(
      screen.getAllByText(/Inserisci il token amministratore qui sopra per rimuovere/)
        .length
    ).toBeGreaterThan(0);

    // Attiva senza token: stesso comportamento.
    const activate = screen.getByRole('button', { name: /^Attiva$/ });
    expect(activate).not.toBeDisabled();
    await userEvent.click(activate);
    expect(document.activeElement).toBe(tokenField);
    expect(
      screen.getAllByText(/Inserisci il token amministratore qui sopra per attivare/)
        .length
    ).toBeGreaterThan(0);

    // Anche Salva senza token porta sul campo invece di restare morto.
    const save = screen.getByRole('button', { name: /Salva impostazioni/ });
    expect(save).not.toBeDisabled();
    await userEvent.click(save);
    expect(document.activeElement).toBe(tokenField);
    expect(
      screen.getAllByText(/Inserisci il token amministratore qui sopra per salvare/)
        .length
    ).toBeGreaterThan(0);
  });


  it('Modifica carica la configurazione nel modulo, con focus e salvataggio per id', async () => {
    const saved = [
      {
        id: 1,
        provider: 'openrouter',
        label: 'Principale',
        endpoint: 'https://openrouter.ai/api/v1',
        model: 'openai/gpt-4o-mini',
        keyConfigured: true,
        keyLast4: '1234',
        aggregateOnly: true,
        active: true
      },
      {
        id: 2,
        provider: 'openrouter',
        label: 'Riserva',
        endpoint: 'https://openrouter.ai/api/v1',
        model: 'meta-llama/llama-3.3-70b-instruct',
        keyConfigured: true,
        keyLast4: '5678',
        aggregateOnly: true,
        active: false
      }
    ];
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const handler: FetchLike = (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.includes('/api/ai/status')) {
        return okJson({ ...STATUS_SAVED, savedConfigs: saved });
      }
      if (init?.method === 'PUT') {
        return okJson({
          ...STATUS_SAVED,
          savedConfigs: saved.map((c) =>
            c.id === 2 ? { ...c, label: 'Riserva rinominata' } : c
          )
        });
      }
      return okJson({});
    };
    vi.stubGlobal('fetch', vi.fn(handler));
    renderPage();

    await waitFor(() => expect(screen.getAllByText('Riserva').length).toBeGreaterThan(0));
    // Modifica non richiede token (lettura): cliccabile e con effetto visibile.
    const editButtons = screen.getAllByRole('button', { name: /^Modifica$/ });
    expect(editButtons[1]).not.toBeDisabled();
    await userEvent.click(editButtons[1]);

    const labelField = screen.getByLabelText(/^Etichetta/) as HTMLInputElement;
    expect(labelField.value).toBe('Riserva');
    expect(document.activeElement).toBe(labelField);
    expect(screen.getAllByText(/Modifica «Riserva»/).length).toBeGreaterThan(0);
    expect((screen.getByLabelText(/^Modello/) as HTMLSelectElement).value).toBe(
      'meta-llama/llama-3.3-70b-instruct'
    );
    // Chiave write-only: campo vuoto, solo ultime 4 cifre visibili.
    const keyField = screen.getByLabelText(/^Chiave API/) as HTMLInputElement;
    expect(keyField.value).toBe('');
    expect(keyField.type).toBe('password');
    expect(screen.getAllByText(/••••5678/).length).toBeGreaterThan(0);

    // Salvataggio con token: payload con id, nessuna chiave reinviata.
    await userEvent.clear(labelField);
    await userEvent.type(labelField, 'Riserva rinominata');
    await userEvent.type(screen.getByLabelText(/Token amministratore/), 'token-finto');
    await userEvent.click(screen.getByRole('button', { name: /Salva impostazioni/ }));
    await waitFor(() =>
      expect(screen.getAllByText('Riserva rinominata').length).toBeGreaterThan(0)
    );
    const put = calls.find((c) => c.init?.method === 'PUT');
    const body = JSON.parse(String(put?.init?.body));
    expect(body.id).toBe(2);
    expect(body.label).toBe('Riserva rinominata');
    expect(body.apiKey).toBeUndefined();
    expect(document.body.textContent).not.toContain('chiave-finta');
  });

  it('modello personalizzato con voce altro', async () => {
    const handler: FetchLike = (input) => {
      if (String(input).includes('/api/ai/status')) return okJson(STATUS_NONE);
      return okJson({});
    };
    vi.stubGlobal('fetch', vi.fn(handler));
    renderPage();
    await waitFor(() => expect(screen.getByText(/Modalità locale/)).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByLabelText(/^Modello/), '__altro__');
    const custom = await screen.findByLabelText(/Modello personalizzato/);
    await userEvent.type(custom, 'modello-mio');
    expect((custom as HTMLInputElement).value).toBe('modello-mio');
    expect(screen.getByText(/non esaustiva/)).toBeInTheDocument();
  });
});