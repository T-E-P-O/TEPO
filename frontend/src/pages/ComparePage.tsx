import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { Icon } from '../components/ui/Icon';
import { PrintHead, PrintHint } from '../components/ui/PrintHead';
import {
  Badge,
  EmptyState,
  Notice,
  PageHeader,
  Panel,
  Stat,
  StatGrid
} from '../components/ui/primitives';
import { useAsyncData } from '../hooks/useAsyncData';
import { useSession } from '../hooks/useSession';
import { buildingIndex, optionIndex, selectionChanges } from '../lib/derive';
import {
  formatDateTime,
  formatDeltaEur,
  formatEur,
  formatNumber,
  formatSignedNumber
} from '../lib/format';
import {
  objectiveLabel,
  pluralize,
  selectedCountLabel,
  solverStatusLabel,
  solverStatusTone
} from '../lib/labels';
import { fetchBuildings, fetchInterventions } from '../services/api';
import type { StoredScenario } from '../types';
import {
  ConfirmDialog,
  ContextMenu,
  MenuButton,
  openOnContextMenu
} from '../components/ui/ContextMenu';
import type { ContextMenuState } from '../components/ui/ContextMenu';
import { useContextActions } from '../hooks/useContextActions';
import { useToast } from '../components/ui/Toast';
import { deleteScenario } from '../services/scenarioStore';
import '../styles/pages/compare.css';

// Tipi e piccoli helper

type DeltaTone = 'neutral' | 'ok' | 'warn';

// Il segno del delta resta esplicito: per l'investimento un aumento non è un miglioramento.
function deltaTone(delta: number, higherIsBetter: boolean): DeltaTone {
  if (delta === 0) return 'neutral';
  return (delta > 0) === higherIsBetter ? 'ok' : 'warn';
}

function spineTone(delta: number): string {
  if (delta > 0) return 'is-up';
  if (delta < 0) return 'is-down';
  return 'is-zero';
}

type ScenarioSideProps = {
  tag: 'A' | 'B';
  scenario: StoredScenario;
  onMenu: (x: number, y: number, returnTo: HTMLElement | null) => void;
};

function ScenarioSide({ tag, scenario, onMenu }: ScenarioSideProps) {
  return (
    <article
      className={`compare-hinge__side compare-hinge__side--${tag.toLowerCase()}`}
      aria-label={`Scenario ${tag}`}
      onContextMenu={openOnContextMenu(onMenu)}
    >
      <header className="compare-hinge__head">
        <span className="compare-hinge__tag" aria-hidden="true">
          {tag}
        </span>
        <div>
          <h2 className="compare-hinge__name">{scenario.name}</h2>
          <p className="compare-hinge__meta">Salvato il {formatDateTime(scenario.createdAt)}</p>
        </div>
        <MenuButton
          label={`Azioni per Scenario ${tag}`}
          onOpen={(x, y, returnTo) => onMenu(x, y, returnTo)}
        />
      </header>
      <dl className="dl compare-hinge__facts">
        <dt>Obiettivo</dt>
        <dd>{objectiveLabel(scenario.payload.objective)}</dd>
        <dt>Budget</dt>
        <dd>{formatEur(scenario.payload.budgetCents)}</dd>
        <dt>Investimento</dt>
        <dd>{formatEur(scenario.result.totalInvestmentCents)}</dd>
        <dt>Stato solver</dt>
        <dd>
          <Badge tone={solverStatusTone(scenario.result.solverStatus)}>
            {solverStatusLabel(scenario.result.solverStatus)}
          </Badge>
        </dd>
        <dt>Interventi</dt>
        <dd>{selectedCountLabel(scenario.result.selectedOptionsId.length)}</dd>
      </dl>
    </article>
  );
}

// Pagina

export default function ComparePage() {
  const session = useSession();
  const toast = useToast();
  const { scenarioItems } = useContextActions();
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<'A' | 'B' | null>(null);

  const openScenarioMenu = (
    slot: 'A' | 'B',
    x: number,
    y: number,
    returnTo: HTMLElement | null
  ) =>
    setMenu({
      x,
      y,
      returnTo,
      label: `Azioni per Scenario ${slot}`,
      items: scenarioItems(
        slot,
        slot === 'A' ? Boolean(session.scenarioB) : Boolean(session.scenarioA),
        () => setConfirmDelete(slot)
      )
    });

  const deleteDialog = confirmDelete ? (
    <ConfirmDialog
      title={`Eliminare Scenario ${confirmDelete}?`}
      confirmLabel={`Elimina Scenario ${confirmDelete}`}
      onCancel={() => setConfirmDelete(null)}
      onConfirm={() => {
        deleteScenario(confirmDelete);
        toast.push({
          kind: 'ok',
          title: `Scenario ${confirmDelete} eliminato`,
          text: 'Lo slot è di nuovo libero in questa sessione.'
        });
        setConfirmDelete(null);
      }}
    >
      Lo scenario salvato nello slot {confirmDelete} verrà rimosso da questa sessione.
      L&apos;operazione non è annullabile.
    </ConfirmDialog>
  ) : null;
  const optionsQuery = useAsyncData(() => fetchInterventions(), []);
  const buildingsQuery = useAsyncData(() => fetchBuildings(), []);

  const options = optionsQuery.data ?? [];
  const buildings = buildingsQuery.data ?? [];
  const optionMap = useMemo(() => optionIndex(options), [options]);
  const buildingMap = useMemo(() => buildingIndex(buildings), [buildings]);

  const scenarioA = session.scenarioA;
  const scenarioB = session.scenarioB;

  if (!scenarioA || !scenarioB) {
    return (
      <div className="page">
        <PageHeader
          eyebrow="Sezione 04 · Decisione"
          title="Confronto scenari"
          subtitle="Due portafogli salvati, un confronto diretto."
        />
        {(scenarioA || scenarioB) && (
          <section className="compare-hinge" aria-label="Scenario salvato">
            {scenarioA && (
              <ScenarioSide
                tag="A"
                scenario={scenarioA}
                onMenu={(x, y, returnTo) => openScenarioMenu('A', x, y, returnTo)}
              />
            )}
            {scenarioB && (
              <ScenarioSide
                tag="B"
                scenario={scenarioB}
                onMenu={(x, y, returnTo) => openScenarioMenu('B', x, y, returnTo)}
              />
            )}
          </section>
        )}
        <EmptyState
          icon="compare"
          title="Servono due scenari salvati"
          action={
            <Link className="btn btn--primary" to="/scenario">
              Configura uno scenario
            </Link>
          }
        >
          Salva il portafoglio proposto nello slot A e un secondo esito nello slot B, poi torna qui
          per leggere le differenze tra i due scenari.
        </EmptyState>
        <ContextMenu state={menu} onClose={() => setMenu(null)} />
        {deleteDialog}
      </div>
    );
  }

  const optionsMismatch = scenarioA.payload.objective !== scenarioB.payload.objective;
  const changes = selectionChanges(
    scenarioA.result.selectedOptionsId,
    scenarioB.result.selectedOptionsId
  );

  // Delta sempre calcolati come B − A.
  const investmentDelta =
    scenarioB.result.totalInvestmentCents - scenarioA.result.totalInvestmentCents;
  const energyDelta =
    scenarioB.result.totalEnergySavingScaled - scenarioA.result.totalEnergySavingScaled;
  const economicDelta =
    scenarioB.result.totalEconomicSavingCents - scenarioA.result.totalEconomicSavingCents;
  const co2Delta =
    scenarioB.result.totalCo2ReductionScaled - scenarioA.result.totalCo2ReductionScaled;
  const countDelta =
    scenarioB.result.selectedOptionsId.length - scenarioA.result.selectedOptionsId.length;

  const spineRows: Array<{ label: string; value: string; delta: number }> = [
    { label: 'Investimento', value: formatDeltaEur(investmentDelta), delta: investmentDelta },
    {
      label: 'Risparmio energetico',
      value: `${formatSignedNumber(energyDelta)} kWh/anno`,
      delta: energyDelta
    },
    {
      label: 'Risparmio economico',
      value: formatDeltaEur(economicDelta),
      delta: economicDelta
    },
    {
      label: 'CO₂ evitata',
      value: `${formatSignedNumber(co2Delta)} kg/anno`,
      delta: co2Delta
    },
    { label: 'Interventi', value: formatSignedNumber(countDelta), delta: countDelta }
  ];

  const metricRows: Array<{ label: string; a: string; b: string; delta: string }> = [
    {
      label: 'Budget',
      a: formatEur(scenarioA.payload.budgetCents),
      b: formatEur(scenarioB.payload.budgetCents),
      delta: formatDeltaEur(scenarioB.payload.budgetCents - scenarioA.payload.budgetCents)
    },
    {
      label: 'Obiettivo',
      a: objectiveLabel(scenarioA.payload.objective),
      b: objectiveLabel(scenarioB.payload.objective),
      delta: '—'
    },
    {
      label: 'Investimento',
      a: formatEur(scenarioA.result.totalInvestmentCents),
      b: formatEur(scenarioB.result.totalInvestmentCents),
      delta: formatDeltaEur(investmentDelta)
    },
    {
      label: 'Budget residuo',
      a: formatEur(scenarioA.result.remainingBudgetCents),
      b: formatEur(scenarioB.result.remainingBudgetCents),
      delta: formatDeltaEur(
        scenarioB.result.remainingBudgetCents - scenarioA.result.remainingBudgetCents
      )
    },
    {
      label: 'Risparmio energetico',
      a: `${formatNumber(scenarioA.result.totalEnergySavingScaled)} kWh/anno`,
      b: `${formatNumber(scenarioB.result.totalEnergySavingScaled)} kWh/anno`,
      delta: energyDelta === 0 ? 'invariato' : `${formatSignedNumber(energyDelta)} kWh/anno`
    },
    {
      label: 'Risparmio economico',
      a: `${formatEur(scenarioA.result.totalEconomicSavingCents)}/anno`,
      b: `${formatEur(scenarioB.result.totalEconomicSavingCents)}/anno`,
      delta: economicDelta === 0 ? 'invariato' : `${formatDeltaEur(economicDelta)}/anno`
    },
    {
      label: 'CO₂ evitata',
      a: `${formatNumber(scenarioA.result.totalCo2ReductionScaled)} kg/anno`,
      b: `${formatNumber(scenarioB.result.totalCo2ReductionScaled)} kg/anno`,
      delta: co2Delta === 0 ? 'invariato' : `${formatSignedNumber(co2Delta)} kg/anno`
    },
    {
      label: 'Interventi selezionati',
      a: String(scenarioA.result.selectedOptionsId.length),
      b: String(scenarioB.result.selectedOptionsId.length),
      delta: formatSignedNumber(countDelta)
    },
    {
      label: 'Stato solver',
      a: solverStatusLabel(scenarioA.result.solverStatus),
      b: solverStatusLabel(scenarioB.result.solverStatus),
      delta: '—'
    },
    {
      label: 'Ottimalità provata',
      a: scenarioA.result.optimalityProven ? 'Sì' : 'No',
      b: scenarioB.result.optimalityProven ? 'Sì' : 'No',
      delta: '—'
    },
    {
      label: 'Tie-break canonico',
      a: scenarioA.result.canonicalTieBreakCompleted ? 'Completato' : 'Non eseguito',
      b: scenarioB.result.canonicalTieBreakCompleted ? 'Completato' : 'Non eseguito',
      delta: '—'
    },
    {
      label: 'Salvato il',
      a: formatDateTime(scenarioA.createdAt),
      b: formatDateTime(scenarioB.createdAt),
      delta: '—'
    }
  ];

  const optionName = (optionId: string): string => optionMap.get(optionId)?.name ?? optionId;
  const buildingName = (optionId: string): string => {
    const option = optionMap.get(optionId);
    if (!option) return '—';
    return buildingMap.get(option.buildingId)?.name ?? option.buildingId;
  };
  const investmentOf = (optionId: string): string => {
    const option = optionMap.get(optionId);
    return option ? formatEur(option.investmentCostCents) : '—';
  };

  return (
    <div className="page compare-page">
      <PrintHead
        title="Confronto scenari"
        meta={[
          `Scenario A: ${scenarioA.name} · salvato il ${formatDateTime(scenarioA.createdAt)}`,
          `Scenario B: ${scenarioB.name} · salvato il ${formatDateTime(scenarioB.createdAt)}`,
          `Delta calcolati come B − A · stampato il ${formatDateTime(new Date().toISOString())}`
        ]}
      />

      <PageHeader
        eyebrow="Sezione 04 · Decisione"
        title="Confronto scenari"
        subtitle={
          <>
            Scenario A e Scenario B salvati in questa sessione. I delta sono calcolati come{' '}
            <strong>B − A</strong>.
          </>
        }
        actions={
          <>
            <Link to="/result" className="btn btn--secondary btn--sm">
              Apri il risultato
            </Link>
            <Link to="/scenario" className="btn btn--secondary btn--sm">
              <Icon name="scenario" size={13} />
              Nuovo scenario
            </Link>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              title="Stampa o salva in PDF il confronto in A4 con intestazione TEPO"
              onClick={() => window.print()}
            >
              <Icon name="printer" size={13} />
              Stampa / PDF
            </button>
          </>
        }
      />

      <PrintHint />

      {optionsMismatch && (
        <Notice tone="warn" title="Gli scenari hanno obiettivi diversi" role="status">
          Scenario A: {objectiveLabel(scenarioA.payload.objective)} · Scenario B:{' '}
          {objectiveLabel(scenarioB.payload.objective)}. I delta confrontano grandezze non omogenee:
          vanno letti come differenza descrittiva, non come preferenza.
        </Notice>
      )}

      <StatGrid>
        <Stat
          label="Delta investimento (B − A)"
          value={formatDeltaEur(investmentDelta)}
          hint="Scenario B meno Scenario A"
          tone={deltaTone(investmentDelta, false)}
        />
        <Stat
          label="Delta risparmio energetico (B − A)"
          value={formatSignedNumber(energyDelta)}
          unit="kWh/anno"
          hint="Scenario B meno Scenario A"
          tone={deltaTone(energyDelta, true)}
        />
        <Stat
          label="Delta risparmio economico (B − A)"
          value={formatDeltaEur(economicDelta)}
          hint="Scenario B meno Scenario A"
          tone={deltaTone(economicDelta, true)}
        />
        <Stat
          label="Delta CO₂ evitata (B − A)"
          value={formatSignedNumber(co2Delta)}
          unit="kg/anno"
          hint="Scenario B meno Scenario A"
          tone={deltaTone(co2Delta, true)}
        />
        <Stat label="Delta interventi (B − A)" value={formatSignedNumber(countDelta)} hint="Scenario B meno Scenario A" />
      </StatGrid>

      <section
        className="compare-hinge"
        aria-label="Confronto diretto tra Scenario A e Scenario B"
      >
        <ScenarioSide tag="A" scenario={scenarioA} onMenu={(x, y, returnTo) => openScenarioMenu('A', x, y, returnTo)} />

        <div className="compare-hinge__spine" role="group" aria-label="Differenze B meno A">
          <p className="compare-hinge__spine-title">Differenza B − A</p>
          <ul className="compare-spine">
            {spineRows.map((row) => (
              <li key={row.label} className="compare-spine__row">
                <span className="compare-spine__label">{row.label}</span>
                <span className={`compare-spine__delta ${spineTone(row.delta)}`}>{row.value}</span>
              </li>
            ))}
          </ul>
        </div>

        <ScenarioSide tag="B" scenario={scenarioB} onMenu={(x, y, returnTo) => openScenarioMenu('B', x, y, returnTo)} />
      </section>

      <Panel
        title="Metriche a confronto"
        subtitle="Valori puntuali dei due scenari. Le etichette di stato sono localizzate."
      >
        <div className="table-wrap">
          <table className="table">
            <caption>Metriche dei due scenari</caption>
            <thead>
              <tr>
                <th scope="col">Metrica</th>
                <th scope="col" className="num">
                  Scenario A
                </th>
                <th scope="col" className="num">
                  Scenario B
                </th>
                <th scope="col" className="num">
                  Delta (B − A)
                </th>
              </tr>
            </thead>
            <tbody>
              {metricRows.map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  <td className="num">{row.a}</td>
                  <td className="num">{row.b}</td>
                  <td className="num">{row.delta}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid grid--2">
        <Panel
          title="Interventi aggiunti in B"
          subtitle={`${selectedCountLabel(changes.added.length)} ${pluralize(
            changes.added.length,
            'presente',
            'presenti'
          )} in B e non in A.`}
          actions={
            <Badge tone={changes.added.length > 0 ? 'ok' : 'neutral'}>
              {changes.added.length > 0 ? `+${changes.added.length}` : '0'}
            </Badge>
          }
        >
          <div className="table-wrap">
            <table className="table table--compact">
              <caption>Interventi aggiunti in B rispetto ad A</caption>
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Edificio</th>
                  <th scope="col">Intervento</th>
                  <th scope="col" className="num">
                    Investimento
                  </th>
                </tr>
              </thead>
              <tbody>
                {changes.added.map((optionId) => (
                  <tr key={optionId}>
                    <td>
                      <span className="mono">{optionId}</span>
                    </td>
                    <td className="cell-muted">{buildingName(optionId)}</td>
                    <td>{optionName(optionId)}</td>
                    <td className="num">{investmentOf(optionId)}</td>
                  </tr>
                ))}
                {changes.added.length === 0 && (
                  <tr>
                    <td colSpan={4} className="cell-muted">
                      Nessun intervento aggiunto in B.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel
          title="Interventi rimossi in B"
          subtitle={`${selectedCountLabel(changes.removed.length)} ${pluralize(
            changes.removed.length,
            'selezionato',
            'selezionati'
          )} in A e non in B.`}
          actions={
            <Badge tone={changes.removed.length > 0 ? 'warn' : 'neutral'}>
              {changes.removed.length > 0 ? `\u2212${changes.removed.length}` : '0'}
            </Badge>
          }
        >
          <div className="table-wrap">
            <table className="table table--compact">
              <caption>Interventi rimossi in B rispetto ad A</caption>
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Edificio</th>
                  <th scope="col">Intervento</th>
                  <th scope="col" className="num">
                    Investimento
                  </th>
                </tr>
              </thead>
              <tbody>
                {changes.removed.map((optionId) => (
                  <tr key={optionId}>
                    <td>
                      <span className="mono">{optionId}</span>
                    </td>
                    <td className="cell-muted">{buildingName(optionId)}</td>
                    <td>{optionName(optionId)}</td>
                    <td className="num">{investmentOf(optionId)}</td>
                  </tr>
                ))}
                {changes.removed.length === 0 && (
                  <tr>
                    <td colSpan={4} className="cell-muted">
                      Nessun intervento rimosso in B.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
      <ContextMenu state={menu} onClose={() => setMenu(null)} />
      {deleteDialog}
    </div>
  );
}
