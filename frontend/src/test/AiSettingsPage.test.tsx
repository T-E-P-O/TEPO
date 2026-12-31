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
  adminWriteEnabled: true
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
  configSource: 'db'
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
    await userEvent.type(screen.getByLabelText(/^Modello/), 'openai/gpt-4o-mini');
    const keyField = screen.getByLabelText(/^Chiave API/) as HTMLInputElement;
    expect(keyField.type).toBe('password');
    await userEvent.type(keyField, 'chiave-finta-di-test-1234');
    await userEvent.type(screen.getByLabelText(/Token amministratore/), 'token-finto');
    await userEvent.click(screen.getByRole('button', { name: /Salva impostazioni/ }));

    await waitFor(() => expect(screen.getByText(/••••1234/)).toBeInTheDocument());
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
          message: 'Errore HTTP dal provider LLM: 401. L\'assistente resta in modalità rule-based.',
          provider: 'openrouter',
          model: 'openai/gpt-4o-mini'
        });
      }
      return okJson({});
    };
    vi.stubGlobal('fetch', vi.fn(handler));
    renderPage();

    await waitFor(() => expect(screen.getByText(/Modalità locale/)).toBeInTheDocument());
    await userEvent.type(screen.getByLabelText(/^Modello/), 'openai/gpt-4o-mini');
    await userEvent.type(screen.getByLabelText(/Token amministratore/), 'token-finto');
    await userEvent.click(screen.getByRole('button', { name: /Verifica connessione/ }));

    await waitFor(() =>
      expect(screen.getByText(/Connessione non riuscita/)).toBeInTheDocument()
    );
    expect(screen.getAllByText(/rule-based/).length).toBeGreaterThan(0);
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
});
