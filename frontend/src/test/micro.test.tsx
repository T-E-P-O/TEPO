import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider, toastDurationMs, useToast } from '../components/ui/Toast';
import { AnimatedNumber, Expandable } from '../components/ui/primitives';
import NotFoundPage from '../pages/NotFoundPage';
import { SideNav } from '../components/shell/SideNav';

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('regole toast', () => {
  it('durata proporzionale al testo, errori persistenti', () => {
    expect(toastDurationMs({ title: 'Ok' })).toBe(4000);
    expect(toastDurationMs({ title: 'x'.repeat(240) })).toBeGreaterThan(4000);
    expect(toastDurationMs({ title: 'x'.repeat(5000) })).toBe(10000);
    expect(toastDurationMs({ kind: 'crit', title: 'Errore' })).toBeNull();
  });

  it('dedup con contatore e chiusura da tastiera', async () => {
    function Harness() {
      const toast = useToast();
      return (
        <button type="button" onClick={() => toast.push({ kind: 'ok', title: 'Salvato' })}>
          invia
        </button>
      );
    }
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>
    );
    await userEvent.click(screen.getByRole('button', { name: 'invia' }));
    await userEvent.click(screen.getByRole('button', { name: 'invia' }));
    expect(screen.getAllByText(/Salvato/)).toHaveLength(1);
    expect(screen.getByText(/×2/)).toBeInTheDocument();
    const close = screen.getByRole('button', { name: /chiudi notifica: salvato/i });
    close.focus();
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(screen.queryByText(/Salvato/)).not.toBeInTheDocument();
  });
});

describe('primitive micro-interazioni', () => {
  it('AnimatedNumber espone subito il valore finale', () => {
    render(<AnimatedNumber value={1234} format={(n) => `${Math.round(n)} EUR`} />);
    expect(screen.getByText('1234 EUR')).toBeInTheDocument();
  });

  it('Expandable chiuso e inerte, aperto accessibile', () => {
    const { rerender } = render(
      <Expandable open={false} id="pannello">
        <button type="button">azione</button>
      </Expandable>
    );
    expect(screen.queryByRole('button', { name: 'azione', hidden: true })).not.toBeInTheDocument();
    rerender(
      <Expandable open id="pannello">
        <button type="button">azione</button>
      </Expandable>
    );
    expect(screen.getByRole('button', { name: 'azione' })).toBeInTheDocument();
  });

  it('404 utile con link alle sezioni', () => {
    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /pagina non trovata/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Edifici' })).toHaveAttribute('href', '/buildings');
  });

  it('sidebar riducibile a icone e ricordata', async () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <SideNav />
        </ToastProvider>
      </MemoryRouter>
    );
    await userEvent.click(screen.getByRole('button', { name: /riduci la navigazione/i }));
    expect(localStorage.getItem('tepo:rail-collapsed')).toBe('1');
    expect(screen.getByRole('button', { name: /espandi la navigazione/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /impostazioni ai/i })).toBeInTheDocument();
  });
});
