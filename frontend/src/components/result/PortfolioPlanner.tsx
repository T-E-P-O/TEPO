import { useMemo, useState } from 'react';
import { AnimatedNumber, EmptyState, Panel } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import { formatEur, formatKg, formatKwh } from '../../lib/format';
import { PLAN_YEARS, initialAssignment, moveWithDependents, summarizePlan } from '../../lib/planner';
import type { PlanAssignment } from '../../lib/planner';
import type { Building, InterventionOption } from '../../types';

interface Props {
  runId: string;
  options: InterventionOption[];
  buildings: Building[];
  prerequisites: string[][];
  annualBudgetCents: number | null;
}

const storageKey = (runId: string) => `tepo:planner:${runId}`;

function loadAssignment(runId: string, options: InterventionOption[], startYear: number): PlanAssignment {
  try {
    const raw = window.localStorage.getItem(storageKey(runId));
    if (raw) {
      const parsed = JSON.parse(raw) as PlanAssignment;
      if (options.every((o) => typeof parsed[o.id] === 'number')) return parsed;
    }
  } catch {
    // piano locale non leggibile: si riparte dalla ripartizione dichiarata
  }
  return initialAssignment(options, startYear);
}

export function PortfolioPlanner({ runId, options, buildings, prerequisites, annualBudgetCents }: Props) {
  const toast = useToast();
  const startYear = new Date().getFullYear() + 1;
  const years = Array.from({ length: PLAN_YEARS }, (_, i) => startYear + i);
  const [assignment, setAssignment] = useState<PlanAssignment>(() =>
    loadAssignment(runId, options, startYear)
  );
  const [dragOver, setDragOver] = useState<number | null>(null);
  const buildingName = useMemo(() => new Map(buildings.map((b) => [b.id, b.name])), [buildings]);
  const summaries = useMemo(
    () => summarizePlan(options, assignment, startYear),
    [options, assignment, startYear]
  );
  const maxInvestment = Math.max(1, ...summaries.map((s) => s.investmentCents));
  const totalInvestment = summaries.reduce((sum, s) => sum + s.investmentCents, 0);
  const bestYear = summaries.reduce((best, s) =>
    s.annualEconomicSavingCents > best.annualEconomicSavingCents ? s : best
  );

  const apply = (next: PlanAssignment) => {
    setAssignment(next);
    try {
      window.localStorage.setItem(storageKey(runId), JSON.stringify(next));
    } catch {
      // persistenza locale facoltativa
    }
  };

  const move = (optionId: string, year: number) => {
    if (assignment[optionId] === year) return;
    const previous = assignment;
    const { assignment: next, movedDependents } = moveWithDependents(assignment, optionId, year, prerequisites);
    apply(next);
    if (movedDependents.length > 0) {
      toast.push({
        kind: 'info',
        title: 'Dipendenti spostati con il prerequisito',
        text: `${movedDependents.join(', ')} seguono ${optionId} nel ${year} per rispettare il vincolo.`,
        action: { label: 'Annulla', onClick: () => apply(previous) }
      });
    }
  };

  if (options.length === 0) {
    return (
      <Panel title="Planner a timeline" subtitle="Distribuzione del portafoglio negli anni">
        <EmptyState icon="timeline" title="Nessun intervento da pianificare">
          Il portafoglio proposto non contiene interventi: la timeline apparirà quando il solver
          selezionerà almeno un intervento.
        </EmptyState>
      </Panel>
    );
  }

  return (
    <Panel
      title="Planner a timeline"
      subtitle="Assunzione dichiarata: ripartizione iniziale equilibrata per investimento, modificabile. Il catalogo non ha un anno per intervento e il solver non pianifica gli anni."
    >
      <div className="planner-metrics" aria-label="Metriche del piano">
        <span>Investimento totale <strong>{formatEur(totalInvestment)}</strong></span>
        <span>Anno a regime <strong>{bestYear.year}</strong> · risparmio <AnimatedNumber value={Math.round(bestYear.annualEconomicSavingCents / 100)} /> €/anno</span>
        <span>Risparmio cumulato a fine piano <strong>{formatEur(summaries[summaries.length - 1].cumulativeEconomicSavingCents)}</strong></span>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => apply(initialAssignment(options, startYear))}
        >
          Ripristina ripartizione iniziale
        </button>
      </div>
      <div className="planner" role="list" aria-label="Timeline del portafoglio per anno">
        {summaries.map((summary) => {
          const over = annualBudgetCents !== null && summary.investmentCents > annualBudgetCents;
          return (
            <section
              key={summary.year}
              role="listitem"
              aria-label={`Anno ${summary.year}`}
              className={`planner__year${dragOver === summary.year ? ' is-drop' : ''}${over ? ' is-over' : ''}`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(summary.year);
              }}
              onDragLeave={() => setDragOver(null)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(null);
                const id = event.dataTransfer.getData('text/plain');
                if (id) move(id, summary.year);
              }}
            >
              <header className="planner__head">
                <strong>{summary.year}</strong>
                <span>{formatEur(summary.investmentCents)}</span>
              </header>
              <div className="planner__bar" aria-hidden="true">
                <span style={{ width: `${Math.round((summary.investmentCents / maxInvestment) * 100)}%` }} />
              </div>
              {over && <p className="planner__warn">Oltre il budget annuale di riferimento ({formatEur(annualBudgetCents)}).</p>}
              <dl className="planner__figures">
                <div><dt>Risparmio energia a regime</dt><dd>{formatKwh(summary.annualEnergySavingScaled)} kWh/anno</dd></div>
                <div><dt>Risparmio economico a regime</dt><dd>{formatEur(summary.annualEconomicSavingCents)}/anno</dd></div>
                <div><dt>CO2 evitata a regime</dt><dd>{formatKg(summary.annualCo2ReductionScaled)}/anno</dd></div>
              </dl>
              {summary.optionIds.length === 0 ? (
                <p className="hint">Nessun intervento in questo anno.</p>
              ) : (
                <ul className="planner__cards">
                  {summary.optionIds.map((id) => {
                    const option = options.find((o) => o.id === id)!;
                    return (
                      <li
                        key={id}
                        className="planner__card"
                        draggable
                        onDragStart={(event) => event.dataTransfer.setData('text/plain', id)}
                      >
                        <span className="mono">{id}</span>
                        <strong>{option.name}</strong>
                        <span className="cell-muted">{buildingName.get(option.buildingId) ?? option.buildingId}</span>
                        <span>{formatEur(option.investmentCostCents)}</span>
                        <label className="planner__move">
                          Anno
                          <select
                            aria-label={`Anno di realizzazione di ${id}`}
                            value={assignment[id]}
                            onChange={(event) => move(id, Number(event.target.value))}
                          >
                            {years.map((year) => (
                              <option key={year} value={year}>{year}</option>
                            ))}
                          </select>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </Panel>
  );
}
