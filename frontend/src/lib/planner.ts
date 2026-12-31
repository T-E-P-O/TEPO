import type { InterventionOption } from '../types';

export type PlanAssignment = Record<string, number>; // optionId -> anno

export const PLAN_YEARS = 5;

// Ripartizione iniziale dichiarata: equilibrio dell'investimento tra gli anni.
// Non è un piano del solver: il catalogo non ha un campo anno.
export function initialAssignment(options: InterventionOption[], startYear: number): PlanAssignment {
  const totals = Array.from({ length: PLAN_YEARS }, () => 0);
  const assignment: PlanAssignment = {};
  [...options]
    .sort((a, b) => b.investmentCostCents - a.investmentCostCents)
    .forEach((option) => {
      const idx = totals.indexOf(Math.min(...totals));
      assignment[option.id] = startYear + idx;
      totals[idx] += option.investmentCostCents;
    });
  return assignment;
}

export interface YearSummary {
  year: number;
  optionIds: string[];
  investmentCents: number;
  annualEnergySavingScaled: number;
  annualEconomicSavingCents: number;
  annualCo2ReductionScaled: number;
  cumulativeEconomicSavingCents: number;
}

// I risparmi di un intervento contano dall'anno di realizzazione in poi.
export function summarizePlan(
  options: InterventionOption[],
  assignment: PlanAssignment,
  startYear: number
): YearSummary[] {
  const years: YearSummary[] = [];
  let cumulative = 0;
  for (let i = 0; i < PLAN_YEARS; i++) {
    const year = startYear + i;
    const inYear = options.filter((o) => assignment[o.id] === year);
    const active = options.filter((o) => (assignment[o.id] ?? startYear) <= year);
    cumulative += active.reduce((sum, o) => sum + o.annualEconomicSavingCents, 0);
    years.push({
      year,
      optionIds: inYear.map((o) => o.id),
      investmentCents: inYear.reduce((sum, o) => sum + o.investmentCostCents, 0),
      annualEnergySavingScaled: active.reduce((sum, o) => sum + o.annualEnergySavingScaled, 0),
      annualEconomicSavingCents: active.reduce((sum, o) => sum + o.annualEconomicSavingCents, 0),
      annualCo2ReductionScaled: active.reduce((sum, o) => sum + o.annualCo2ReductionScaled, 0),
      cumulativeEconomicSavingCents: cumulative
    });
  }
  return years;
}

// prerequisites: coppie [dipendente, prerequisito]. Spostare un prerequisito
// dopo il dipendente sposta anche i dipendenti, per non rompere il vincolo.
export function moveWithDependents(
  assignment: PlanAssignment,
  optionId: string,
  year: number,
  prerequisites: string[][]
): { assignment: PlanAssignment; movedDependents: string[] } {
  const next = { ...assignment, [optionId]: year };
  const moved: string[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const [dependent, prerequisite] of prerequisites) {
      if (next[dependent] !== undefined && next[prerequisite] !== undefined && next[dependent] < next[prerequisite]) {
        next[dependent] = next[prerequisite];
        if (!moved.includes(dependent)) moved.push(dependent);
        changed = true;
      }
    }
  }
  return { assignment: next, movedDependents: moved };
}
