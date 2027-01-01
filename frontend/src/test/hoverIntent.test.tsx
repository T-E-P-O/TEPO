import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { useRef, useState } from 'react';
import { isInSafeArea, pointInTriangle, useHoverIntent } from '../lib/hoverIntent';

const rect = { left: 300, right: 560, top: 100, bottom: 260 };

describe('geometria cinque punti', () => {
  it('punto verso il pannello dentro, punto lontano fuori', () => {
    const origin = { x: 100, y: 300 };
    expect(isInSafeArea({ x: 220, y: 250 }, origin, rect)).toBe(true);
    expect(isInSafeArea({ x: 400, y: 180 }, origin, rect)).toBe(true);
    expect(isInSafeArea({ x: 60, y: 420 }, origin, rect)).toBe(false);
    expect(isInSafeArea({ x: 100, y: 500 }, origin, rect)).toBe(false);
  });
  it('triangolo degenere escluso', () => {
    expect(pointInTriangle({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 })).toBe(false);
  });
});

function Harness() {
  const [active, setActive] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const intent = useHoverIntent({
    activeId: active,
    panelRef,
    onActivate: (id) => setActive(id),
    onClose: () => setActive(null)
  });
  return (
    <div {...intent.containerProps}>
      <button {...intent.triggerProps('a')}>A</button>
      <button {...intent.triggerProps('b')}>B</button>
      {active && (
        <div ref={panelRef} {...intent.panelProps} data-testid="panel">
          pannello {active}
        </div>
      )}
    </div>
  );
}

describe('hook hover intent', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    Element.prototype.getBoundingClientRect = () =>
      ({ ...rect, width: 260, height: 160, x: 300, y: 100, toJSON: () => ({}) }) as DOMRect;
  });
  afterEach(() => vi.useRealTimers());

  it('diagonale verso il pannello non attiva, fermo 50 ms attiva', () => {
    render(<Harness />);
    fireEvent.pointerEnter(screen.getByText('A'), { clientX: 100, clientY: 300 });
    expect(screen.getByTestId('panel').textContent).toContain('a');
    fireEvent.pointerMove(screen.getByText('A'), { clientX: 140, clientY: 290 });
    fireEvent.pointerEnter(screen.getByText('B'), { clientX: 200, clientY: 260 });
    act(() => vi.advanceTimersByTime(30));
    expect(screen.getByTestId('panel').textContent).toContain('a');
    act(() => vi.advanceTimersByTime(30));
    expect(screen.getByTestId('panel').textContent).toContain('b');
  });

  it('movimento continuo rinvia, uscita chiude', () => {
    render(<Harness />);
    fireEvent.pointerEnter(screen.getByText('A'), { clientX: 100, clientY: 300 });
    fireEvent.pointerMove(screen.getByText('A'), { clientX: 140, clientY: 290 });
    fireEvent.pointerEnter(screen.getByText('B'), { clientX: 200, clientY: 260 });
    act(() => vi.advanceTimersByTime(40));
    fireEvent.pointerMove(screen.getByText('B'), { clientX: 240, clientY: 230 });
    act(() => vi.advanceTimersByTime(40));
    expect(screen.getByTestId('panel').textContent).toContain('a');
    fireEvent.pointerLeave(screen.getByText('A').parentElement!);
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByTestId('panel')).toBeNull();
  });
});

describe('chiusura scheda edificio', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    Element.prototype.getBoundingClientRect = () =>
      ({ ...rect, width: 260, height: 160, x: 300, y: 100, toJSON: () => ({}) }) as DOMRect;
  });
  afterEach(() => vi.useRealTimers());

  it('uscire dal perimetro della scheda la chiude', () => {
    render(<Harness />);
    fireEvent.pointerEnter(screen.getByText('A'), { clientX: 100, clientY: 300 });
    fireEvent.pointerEnter(screen.getByTestId('panel'));
    fireEvent.pointerLeave(screen.getByTestId('panel'));
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByTestId('panel')).toBeNull();
  });

  it('uscire dalla voce senza entrare nella scheda la chiude', () => {
    render(<Harness />);
    fireEvent.pointerEnter(screen.getByText('A'), { clientX: 100, clientY: 300 });
    fireEvent.pointerLeave(screen.getByText('A'));
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByTestId('panel')).toBeNull();
  });

  it('attraversare voce-scheda e rientrare non chiude (niente flicker)', () => {
    render(<Harness />);
    fireEvent.pointerEnter(screen.getByText('A'), { clientX: 100, clientY: 300 });
    fireEvent.pointerLeave(screen.getByText('A'));
    act(() => vi.advanceTimersByTime(80));
    fireEvent.pointerEnter(screen.getByTestId('panel'));
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByTestId('panel')).toBeDefined();
    fireEvent.pointerLeave(screen.getByTestId('panel'));
    act(() => vi.advanceTimersByTime(80));
    fireEvent.pointerEnter(screen.getByText('A'), { clientX: 100, clientY: 300 });
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByTestId('panel')).toBeDefined();
  });
});
