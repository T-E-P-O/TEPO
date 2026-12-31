import { describe, it, expect } from 'vitest';
import { initialAssignment, moveWithDependents, summarizePlan } from '../lib/planner';
import type { InterventionOption } from '../types';

const option = (id: string, cost: number, saving = 100): InterventionOption => ({
  id, buildingId: 'BLD-1', interventionTypeId: 'T', name: id, description: null,
  investmentCostCents: cost, annualEnergySavingScaled: saving,
  annualEconomicSavingCents: saving, annualCo2ReductionScaled: 10,
  provenance: 'SYNTHETIC', source: 'DEMO', revision: 1
});

describe('planner timeline', () => {
  it('ripartizione iniziale equilibrata e completa', () => {
    const options = [option('A', 500), option('B', 400), option('C', 300), option('D', 200), option('E', 100), option('F', 100)];
    const assignment = initialAssignment(options, 2027);
    expect(Object.keys(assignment)).toHaveLength(6);
    const summaries = summarizePlan(options, assignment, 2027);
    expect(summaries.reduce((s, y) => s + y.investmentCents, 0)).toBe(1600);
    expect(Math.max(...summaries.map((y) => y.investmentCents))).toBeLessThanOrEqual(600);
  });
  it('risparmi a regime e cumulati', () => {
    const options = [option('A', 100, 50), option('B', 100, 30)];
    const summaries = summarizePlan(options, { A: 2027, B: 2029 }, 2027);
    expect(summaries[0].annualEconomicSavingCents).toBe(50);
    expect(summaries[2].annualEconomicSavingCents).toBe(80);
    expect(summaries[4].cumulativeEconomicSavingCents).toBe(50 + 50 + 80 + 80 + 80);
  });
  it('spostare un prerequisito sposta i dipendenti', () => {
    const { assignment, movedDependents } = moveWithDependents(
      { A: 2027, B: 2027 }, 'B', 2030, [['A', 'B']]
    );
    expect(assignment.A).toBe(2030);
    expect(movedDependents).toEqual(['A']);
  });
});
