import { describe, expect, it } from 'vitest';
import { googleMarkerOptions } from '../components/map/GoogleNativeMap';
import type { BuildingRow } from '../lib/mapConfig';

describe('googleMarkerOptions', () => {
  it('marker pixel costante ancorato alle coordinate edificio', () => {
    const row = {
      building: { name: 'Scuola', latitude: 46.07, longitude: 11.12 },
      state: 'selected',
      sizingValueCents: 100_000
    } as BuildingRow;
    const options = googleMarkerOptions(row, 100_000, 'light');
    expect(options.position).toEqual({ lat: 46.07, lng: 11.12 });
    expect(options).not.toHaveProperty('radius');
    expect((options.icon as { scale: number }).scale).toBeLessThanOrEqual(14);
    expect(options.clickable).toBe(true);
  });
});
