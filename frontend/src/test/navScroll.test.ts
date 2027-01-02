import { describe, it, expect } from 'vitest';
// @ts-ignore tipi Node non inclusi nel progetto frontend
import { readFileSync } from 'node:fs';

const structure = readFileSync('src/styles/components-structure.css', 'utf8') as string;
const responsive = readFileSync('src/styles/components-responsive.css', 'utf8') as string;
const base = readFileSync('src/styles/base.css', 'utf8') as string;
const shell = readFileSync('src/components/shell/AppShell.tsx', 'utf8') as string;
const tokens = readFileSync('src/styles/tokens.css', 'utf8') as string;
const themeHook = readFileSync('src/hooks/useTheme.ts', 'utf8') as string;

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
    expect(responsive).toContain('.rail__toggle {\n    display: none;');
  });

  it('scroll telefono: niente layout animato né terzo sticky su mobile', () => {
    expect(structure).not.toContain('transition: padding');
    expect(structure).not.toContain('transition: font-size');
    // Relative e non static: con static il ::before opaco si ancora a
    // .page-slide e vela tutta la pagina su telefono.
    expect(responsive).toContain('.page-head {\n    position: relative;');
    expect(responsive).not.toContain('.page-head {\n    position: static;');
    expect(base).not.toContain('text-rendering: optimizeLegibility;');
    expect(structure).toContain('--header-compact');
    expect(responsive).not.toContain('will-change');
    expect(structure).toContain('animation-timeline: scroll(root block);');
    expect(tokens).toContain('--dur-slide: 720ms;');
    expect(tokens).toContain('--dur-theme: 560ms;');
    expect(structure).toContain('page-slide-forward var(--dur-slide)');
    expect(structure).toContain('page-slide-back var(--dur-slide)');
    expect(structure).not.toContain('html.scrolled');
    expect(structure).not.toContain('scale(calc(1 - var(--header-compact');
    expect(responsive).not.toContain('scale(calc(1 - var(--header-compact');
  });

  it('intestazione in base al tema, titoli che si compattano davvero', () => {
    const head = structure.match(/\.page-head \{\n  position: sticky;([^}]*)\}/)?.[1] ?? '';
    expect(head).toContain('background: var(--surface-page);');
    expect(head).toContain('color: var(--text-primary);');
    expect(head).not.toContain('var(--surface-band)');
    expect(head).toContain('padding: calc(20px - var(--header-compact, 0) * 10px)');
    expect(structure).toContain('.page-head::before {');
    expect(structure).toContain('inset: 0 -100vw;');
    // Dimensione e altezza si riducono con lo scroll, non solo opacity.
    expect(structure).toContain(
      'font-size: calc(clamp(28px, 2.8vw, 38px) - var(--header-compact, 0) * 14px);'
    );
    expect(structure).toContain('animation-range: 0px 220px;');
    expect(structure).toContain('@property --header-compact');
  });

  it('switch tema lento e lineare, stessa durata da ogni ingresso', () => {
    expect(themeHook).toContain('duration: 560');
    expect(themeHook).toContain("easing: 'linear'");
    expect(themeHook).not.toContain('duration: 320');
    expect(themeHook).toContain('window.innerWidth / 2');
    // Niente flash: snapshot nuovo ritagliato a raggio zero da CSS
    // prima che l'animazione JS possa partire.
    expect(base).toContain('.theme-reveal::view-transition-new(root)');
    expect(base).toContain('0px at var(--theme-reveal-x, 50%) var(--theme-reveal-y, 50%)');
    expect(themeHook).toContain("classList.add('theme-reveal')");
    expect(themeHook.indexOf("classList.add('theme-reveal')")).toBeLessThan(
      themeHook.indexOf('startViewTransition.call(document, apply)')
    );
    expect(themeHook).toContain('transition.finished.then(cleanup)');
    // Niente flash finale: fill forwards tiene il cerchio pieno fino
    // alla rimozione della view transition.
    expect(themeHook).toContain("fill: 'forwards'");
  });

  it('scroll fluido: variabile mai sulla radice, niente doppio binario', () => {
    expect(shell).not.toContain('documentElement.style.setProperty');
    expect(shell).toContain("CSS.supports?.('animation-timeline: scroll()')");
    expect(shell).toContain("querySelector<HTMLElement>('.page-head')");
    expect(structure).not.toContain('header-rise');
    expect(responsive).not.toContain('band-rise');
  });
});
