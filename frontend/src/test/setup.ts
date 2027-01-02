import '@testing-library/jest-dom/vitest';
import { beforeEach } from 'vitest';
import { invalidateDataCache } from '../services/api';

// La cache dati è di modulo: senza azzerarla, un test leggerebbe le
// risposte mockate dal test precedente.
beforeEach(() => {
  invalidateDataCache();
});
