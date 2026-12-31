import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ContextMenu, MenuButton, openOnContextMenu } from '../components/ui/ContextMenu';
import type { ContextMenuState } from '../components/ui/ContextMenu';
import { ToastProvider } from '../components/ui/Toast';
import InterventionsPage from '../pages/InterventionsPage';
import ScenarioBuilder from '../pages/ScenarioBuilder';
import {
  addDraftCandidates,
  loadScenarioDraft,
  saveScenarioDraft,
  setDraftConstraint
} from '../services/scenarioStore';

function Harness({ onSelect }: { onSelect: (id: string) => void }) {
  const [state, setState] = React.useState<ContextMenuState | null>(null);
  const items = [
    { id: 'a', label: 'Aggiungi ai candidati', onSelect: () => onSelect('a') },
    { id: 'b', label: 'Forza inclusione', onSelect: () => onSelect('b') },
    { id: 'c', label: 'Elimina', danger: true, separatorBefore: true, onSelect: () => onSelect('c') }
  ];
  return (
    <div>
      <MenuButton
        label="Azioni di prova"
        onOpen={(x, y, returnTo) =>
          setState({ x, y, returnTo, label: 'Azioni di prova', items })
        }
      />
      <ContextMenu state={state} onClose={() => setState(null)} />
    </div>
  );
}

const BUILDING = {
  id: 'BLD-001', name: 'Scuola primaria Trento', address: 'Via Roma 1',
  municipality: 'Trento', latitude: 46.0683, longitude: 11.1206,
  buildingType: 'Scuola', surfaceM2: 1200, annualEnergyConsumptionKwh: null,
  annualEnergyCostEur: null, annualCo2Kg: null, provenance: 'SYNTHETIC'
};
const OPTION = {
  id: 'OPT-001', buildingId: 'BLD-001', interventionTypeId: 'T-01',
  name: 'Sostituzione caldaia', description: null, investmentCostCents: 5000000,
  annualEnergySavingScaled: 12000, annualEconomicSavingCents: 1000000,
  annualCo2ReductionScaled: 3000, provenance: 'SYNTHETIC', source: null, revision: 1
};
const OPTION_B = { ...OPTION, id: 'OPT-002', name: 'Relamping LED' };

function okJson(data: unknown) {
  return Promise.resolve({ ok: true, json: () => Promise.resolve(data), text: () => Promise.resolve('') });
}

describe('menu contestuale', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('apre dal pulsante, naviga con le frecce, Esc chiude e restituisce il focus', async () => {
    const user = userEvent.setup();
    render(<Harness onSelect={() => undefined} />);
    const button = screen.getByRole('button', { name: 'Azioni di prova' });
    await user.click(button);
    const menu = screen.getByRole('menu', { name: 'Azioni di prova' });
    expect(menu).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Aggiungi ai candidati' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Forza inclusione' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Elimina' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('Enter attiva la voce e chiude; clic fuori chiude senza attivare', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    await user.click(screen.getByRole('button', { name: 'Azioni di prova' }));
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onSelect).toHaveBeenCalledWith('b');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Azioni di prova' }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('non blocca il menu nativo su input e aree senza menu', () => {
    const open = vi.fn();
    const handler = openOnContextMenu(open);
    const input = document.createElement('input');
    document.body.appendChild(input);
    const prevented = vi.fn();
    handler({
      target: input,
      clientX: 1,
      clientY: 2,
      preventDefault: prevented
    } as never);
    expect(open).not.toHaveBeenCalled();
    expect(prevented).not.toHaveBeenCalled();
    const row = document.createElement('tr');
    handler({ target: row, clientX: 3, clientY: 4, preventDefault: prevented } as never);
    expect(prevented).toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith(3, 4, null);
  });

  it('bozza: aggiungi, forza ed escludi si escludono a vicenda e persistono', () => {
    addDraftCandidates(['OPT-001']);
    setDraftConstraint('OPT-001', 'include');
    expect(loadScenarioDraft()).toEqual({
      candidateOptionIds: ['OPT-001'],
      includeOptionIds: ['OPT-001'],
      excludeOptionIds: []
    });
    setDraftConstraint('OPT-001', 'exclude');
    expect(loadScenarioDraft()?.includeOptionIds).toEqual([]);
    expect(loadScenarioDraft()?.excludeOptionIds).toEqual(['OPT-001']);
    setDraftConstraint('OPT-002', 'include');
    expect(loadScenarioDraft()?.candidateOptionIds).toEqual(['OPT-001', 'OPT-002']);
  });

  it('tasto destro su riga intervento: escludi aggiorna bozza e mostra toast con azione', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/intervention-types')) return okJson([{ id: 'T-01', name: 'Riscaldamento', category: null, description: null }]);
      if (url.includes('/api/interventions')) return okJson([OPTION, OPTION_B]);
      if (url.includes('/api/buildings')) return okJson([BUILDING]);
      return okJson([]);
    }));
    render(
      <MemoryRouter>
        <ToastProvider>
          <InterventionsPage />
        </ToastProvider>
      </MemoryRouter>
    );
    const name = await screen.findByText('Sostituzione caldaia');
    fireEvent.contextMenu(name, { clientX: 40, clientY: 40 });
    const item = await screen.findByRole('menuitem', { name: 'Escludi dallo scenario' });
    fireEvent.click(item);
    expect(loadScenarioDraft()?.excludeOptionIds).toEqual(['OPT-001']);
    expect(await screen.findByText('Intervento escluso')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vai allo scenario' })).toBeInTheDocument();
  });

  it('Scenario Builder carica la bozza e invia include/exclude nel payload', async () => {
    saveScenarioDraft({
      candidateOptionIds: ['OPT-001', 'OPT-002'],
      includeOptionIds: ['OPT-001'],
      excludeOptionIds: ['OPT-002']
    });
    const captured: { payload: Record<string, unknown> | null } = { payload: null };
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/interventions')) return okJson([OPTION, OPTION_B]);
      if (url.includes('/api/ai/status')) return okJson({ llmConfigured: false, activeProvider: 'rule-based', notes: [] });
      if (url.includes('/optimize')) {
        captured.payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return okJson({
          runId: 'run-1', problemHash: 'h', selectedOptionsId: ['OPT-001'],
          excludedOptionsId: ['OPT-002'], totalInvestmentCents: 1, remainingBudgetCents: 1,
          objectiveValue: 1, totalEnergySavingScaled: 1, totalEconomicSavingCents: 1,
          totalCo2ReductionScaled: 1, solverStatus: 'OPTIMAL', optimalityProven: true,
          canonicalTieBreakCompleted: true, explanations: []
        });
      }
      return okJson([]);
    }));
    render(
      <MemoryRouter>
        <ToastProvider>
          <ScenarioBuilder />
        </ToastProvider>
      </MemoryRouter>
    );
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: /Sostituzione caldaia/ })).toBeChecked()
    );
    expect(screen.getByText('Forzato')).toBeInTheDocument();
    expect(screen.getByText('Escluso')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ottimizza portafoglio/ }));
    await waitFor(() => expect(captured.payload).not.toBeNull());
    expect(captured.payload?.includeOptionIds).toEqual(['OPT-001']);
    expect(captured.payload?.excludeOptionIds).toEqual(['OPT-002']);
    expect(captured.payload?.candidateOptionIds).toEqual(
      expect.arrayContaining(['OPT-001', 'OPT-002'])
    );
  });
});
