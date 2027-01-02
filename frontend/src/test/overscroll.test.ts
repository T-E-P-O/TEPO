import { describe, it, expect } from 'vitest';
// @ts-ignore tipi Node non inclusi nel progetto frontend
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8') as string;

describe('overscroll', () => {
  it('html e body bloccano bounce e pull-to-refresh oltre i limiti', () => {
    const css = read('src/styles/base.css');
    const html = css.match(/^html \{([^}]*)\}/m)?.[1] ?? '';
    const body = css.match(/^body \{([^}]*)\}/m)?.[1] ?? '';
    expect(html).toContain('overscroll-behavior: none');
    expect(body).toContain('overscroll-behavior: none');
    // Colore browser coerente col tema anche prima del caricamento.
    expect(html).toContain('var(--surface-band) 50%');
    expect(html).toContain('var(--surface-page) 50%');
  });

  it('gli scroll interni non trascinano la pagina oltre il loro limite', () => {
    const files = [
      'src/styles/components-structure.css',
      'src/styles/components-responsive.css',
      'src/styles/components-feedback.css',
      'src/styles/components-data.css',
      'src/styles/charts.css',
      'src/styles/pages/sensitivity.css',
      'src/styles/pages/map.css',
      'src/styles/pages/import.css',
      'src/styles/pages/ai-assistant.css',
    ];
    for (const file of files) {
      expect(read(file), file).toMatch(/overscroll-behavior(?:-[xy])?: contain/);
    }
  });
});
