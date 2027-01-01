import { describe, it, expect } from 'vitest';
// @ts-ignore tipi Node non inclusi nel progetto frontend
import { readFileSync } from 'node:fs';

const structure = readFileSync('src/styles/components-structure.css', 'utf8') as string;
const responsive = readFileSync('src/styles/components-responsive.css', 'utf8') as string;
const base = readFileSync('src/styles/base.css', 'utf8') as string;

describe('navigazione e scroll', () => {
  it('hover sezione non selezionata: nessun cambiamento', () => {
    expect(structure).toContain('.rail__link:hover {\n  color: var(--text-secondary);\n  background: transparent;');
  });

  it('selezionata arancione trasparente tenue con linea, testo leggibile, indicatore in primo piano', () => {
    const indicator = structure.match(/\.rail__indicator \{([^}]*)\}/)?.[1] ?? '';
    expect(indicator).toContain('background: color-mix(in srgb, var(--accent) 16%, transparent);');
    expect(indicator).toContain('border-bottom: 2px solid var(--accent);');
    expect(indicator).not.toContain('background: var(--accent);');
    expect(indicator).toContain('z-index: 2;');
    expect(indicator).not.toContain('width var(--dur-3)');
    const active = structure.match(/\.rail__link\.is-active \{([^}]*)\}/)?.[1] ?? '';
    expect(active).toContain('color: var(--text-primary);');
  });

  it('mobile: nomi sempre leggibili, niente maschera o annebbiamento', () => {
    expect(responsive).toContain('mask-image: none;');
    expect(responsive).toContain('filter: none;');
    expect(responsive).toContain('color: var(--text-primary);');
  });

  it('scroll telefono: niente layout animato né terzo sticky su mobile', () => {
    expect(structure).not.toContain('transition: padding');
    expect(structure).not.toContain('transition: font-size');
    expect(responsive).toContain('.page-head {\n    position: static;');
    expect(base).not.toContain('text-rendering: optimizeLegibility;');
    expect(responsive).toContain('--header-compact');
    expect(responsive).not.toContain('will-change');
    expect(responsive).toContain('animation-timeline: scroll(root block);');
    expect(structure).not.toContain('html.scrolled');
    expect(responsive).not.toContain('scale(calc(1 - var(--header-compact');
  });
});
