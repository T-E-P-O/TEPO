import { describe, it, expect } from 'vitest';
// @ts-ignore tipi Node non inclusi nel progetto frontend
import { readFileSync } from 'node:fs';

describe('overscroll', () => {
  it('html colora overscroll superiore come fascia e inferiore come pagina', () => {
    const css = readFileSync('src/styles/base.css', 'utf8') as string;
    const html = css.match(/^html \{([^}]*)\}/m)?.[1] ?? '';
    expect(html).toContain('var(--surface-band) 50%');
    expect(html).toContain('var(--surface-page) 50%');
  });
});
