export type PaletteScrollDirection = -1 | 0 | 1;

type PaletteScrollInput = {
  current: number;
  clientHeight: number;
  scrollHeight: number;
  targetTop: number;
  targetBottom: number;
  direction: PaletteScrollDirection;
  padding?: number;
};

// Mantiene visibile la voce due posizioni oltre la selezione nella direzione
// di marcia: scendendo si vede già cosa segue, salendo cosa precede.
export function paletteScrollTop({
  current,
  clientHeight,
  scrollHeight,
  targetTop,
  targetBottom,
  direction,
  padding = 8
}: PaletteScrollInput): number {
  const max = Math.max(0, scrollHeight - clientHeight);
  if (direction === 0 || max === 0) return Math.min(Math.max(current, 0), max);

  const desired =
    direction > 0
      ? targetBottom - clientHeight + padding
      : targetTop - padding;

  const next =
    direction > 0 ? Math.max(current, desired) : Math.min(current, desired);
  return Math.min(Math.max(next, 0), max);
}
