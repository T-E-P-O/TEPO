import { describe, expect, it } from 'vitest';
import { googleCircleOptions } from '../components/map/GoogleNativeMap';
import type { BuildingRow } from '../lib/mapConfig';

describe('googleCircleOptions', () => {
  it('cerchio nativo ancorato alle coordinate edificio', () => {
    const row = {
      building: { latitude: 46.07, longitude: 11.12 },
      state: 'selected',
      sizingValueCents: 100_000
    } as BuildingRow;
    const options = googleCircleOptions(row, 100_000, 'light');
    expect(options.center).toEqual({ lat: 46.07, lng: 11.12 });
    expect(options.radius as number).toBeGreaterThan(0);
    expect(options.clickable).toBe(true);
  });
});
