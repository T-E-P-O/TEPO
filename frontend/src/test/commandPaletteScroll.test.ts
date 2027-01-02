import { describe, expect, it } from 'vitest';
import { paletteScrollTop } from '../lib/commandPaletteScroll';

describe('paletteScrollTop', () => {
  it('scendendo rivela la voce due posizioni sotto la selezione', () => {
    expect(
      paletteScrollTop({
        current: 0,
        clientHeight: 300,
        scrollHeight: 900,
        targetTop: 360,
        targetBottom: 396,
        direction: 1
      })
    ).toBe(104);
  });

  it('selezionando Stampa relazione mostra il fondo del riquadro', () => {
    expect(
      paletteScrollTop({
        current: 180,
        clientHeight: 300,
        scrollHeight: 640,
        targetTop: 560,
        targetBottom: 632,
        direction: 1
      })
    ).toBe(340);
  });

  it('salendo rivela la voce due posizioni sopra la selezione', () => {
    expect(
      paletteScrollTop({
        current: 340,
        clientHeight: 300,
        scrollHeight: 900,
        targetTop: 180,
        targetBottom: 216,
        direction: -1
      })
    ).toBe(172);
  });

  it('non scorre indietro se il bersaglio è già visibile', () => {
    expect(
      paletteScrollTop({
        current: 120,
        clientHeight: 300,
        scrollHeight: 900,
        targetTop: 180,
        targetBottom: 360,
        direction: 1
      })
    ).toBe(120);
  });
});
