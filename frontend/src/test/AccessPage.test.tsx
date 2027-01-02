import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AccessPage from '../pages/AccessPage';
import {
  activateImportDataset,
  fetchBuildings,
  fetchImportDatasets,
  fetchInterventions
} from '../services/api';

vi.mock('../services/api', () => ({
  fetchBuildings: vi.fn(),
  fetchInterventions: vi.fn(),
  fetchImportDatasets: vi.fn(),
  activateImportDataset: vi.fn()
}));

const buildings = Array.from({ length: 100 }, (_, index) => ({
  id: `BLD-${index + 1}`,
  provenance: 'SYNTHETIC'
}));
const interventions = Array.from({ length: 300 }, (_, index) => ({ id: `OPT-${index + 1}` }));

beforeEach(() => {
  vi.mocked(fetchBuildings).mockResolvedValue(buildings as never);
  vi.mocked(fetchInterventions).mockResolvedValue(interventions as never);
  vi.mocked(fetchImportDatasets).mockResolvedValue({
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
      },
      {
        id: 'import-1',
        name: 'Edifici caricati',
        provenance: 'SYNTHETIC',
        synthetic: true,
        active: false,
        createdAt: '2027-01-02T09:00:00Z',
        buildingCount: 12
      }
    ]
  });
  vi.mocked(activateImportDataset).mockResolvedValue({
    activeDatasetId: 'import-1',
    datasets: []
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AccessPage', () => {
  it('login demo dichiarato, poi card demo con conteggi reali del catalogo', async () => {
    const onEnter = vi.fn();
    const user = userEvent.setup();
    render(<AccessPage onEnter={onEnter} intendedRoute="/buildings" />);

    expect(screen.getByText(/nessun account e nessuna credenziale/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /entra con login demo/i }));

    expect(await screen.findByRole('heading', { name: 'Dataset demo' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('100')).toBeInTheDocument());
    expect(screen.getByText('300')).toBeInTheDocument();
    expect(screen.getByText('Attivo')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /usa i dati demo/i }));
    expect(onEnter).toHaveBeenCalledWith('/buildings', 'demo');
  });

  it('import salvati solo con token, card con stato e data, attivazione prima di entrare', async () => {
    const onEnter = vi.fn();
    const user = userEvent.setup();
    render(<AccessPage onEnter={onEnter} />);

    await user.click(screen.getByRole('button', { name: /entra con login demo/i }));
    expect(screen.queryByText('Edifici caricati')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/token amministratore/i), 'token-di-prova');
    await user.click(screen.getByRole('button', { name: /mostra import salvati/i }));

    expect(await screen.findByRole('heading', { name: 'Edifici caricati' })).toBeInTheDocument();
    expect(screen.getByText('Salvato')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(fetchImportDatasets).toHaveBeenCalledWith('token-di-prova');
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);

    await user.click(screen.getByRole('button', { name: /attiva ed entra/i }));
    await waitFor(() => expect(onEnter).toHaveBeenCalledWith('/', 'import-1'));
    expect(activateImportDataset).toHaveBeenCalledWith('import-1', 'token-di-prova');
  });

  it('aggiungi dati porta all import esistente', async () => {
    const onEnter = vi.fn();
    const user = userEvent.setup();
    render(<AccessPage onEnter={onEnter} />);

    await user.click(screen.getByRole('button', { name: /entra con login demo/i }));
    await user.click(screen.getByRole('button', { name: /^aggiungi dati$/i }));
    expect(onEnter).toHaveBeenCalledWith('/import', 'demo');
  });
});
