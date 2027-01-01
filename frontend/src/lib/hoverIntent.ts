import { useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';

export interface Point { x: number; y: number }
export interface RectLike { left: number; right: number; top: number; bottom: number }

const area2 = (a: Point, b: Point, c: Point) =>
  Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));

export function pointInTriangle(p: Point, a: Point, b: Point, c: Point): boolean {
  const total = area2(a, b, c);
  if (total === 0) return false;
  return Math.abs(area2(p, a, b) + area2(p, b, c) + area2(p, c, a) - total) < 0.01;
}

// Area sicura a cinque punti: posizione corrente del puntatore più i quattro
// angoli del pannello aperto. Il prossimo punto è "verso il pannello" se cade
// nel rettangolo o in uno dei triangoli puntatore-lato.
export function isInSafeArea(next: Point, origin: Point, rect: RectLike): boolean {
  if (next.x >= rect.left && next.x <= rect.right && next.y >= rect.top && next.y <= rect.bottom) return true;
  const corners: Point[] = [
    { x: rect.left, y: rect.top },
    { x: rect.right, y: rect.top },
    { x: rect.right, y: rect.bottom },
    { x: rect.left, y: rect.bottom }
  ];
  return corners.some((c, i) => pointInTriangle(next, origin, c, corners[(i + 1) % 4]));
}

export const finePointer = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(hover: hover) and (pointer: fine)').matches;

interface Options {
  activeId: string | null;
  onActivate: (id: string, event: ReactPointerEvent) => void;
  onClose: () => void;
  panelRef: RefObject<HTMLElement | null>;
  stationaryMs?: number;
}

// Hover intent: con un pannello aperto, attraversare in diagonale altre voci
// verso il pannello non le attiva; restare fermi 50 ms su una voce la attiva;
// uscire dal contenitore chiude subito, senza ritardi lunghi.
export function useHoverIntent({ activeId, onActivate, onClose, panelRef, stationaryMs = 50 }: Options) {
  const last = useRef<Point | null>(null);
  const hovered = useRef<string | null>(null);
  const timer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const activeRef = useRef(activeId);
  activeRef.current = activeId;

  const clearClose = () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  const clearTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => () => { clearTimer(); clearClose(); }, []);

  const schedule = (id: string, event: ReactPointerEvent) => {
    clearTimer();
    timer.current = window.setTimeout(() => {
      if (hovered.current === id && activeRef.current !== id) onActivate(id, event);
    }, stationaryMs);
  };

  return {
    triggerProps: (id: string) => ({
      onPointerEnter: (event: ReactPointerEvent) => {
        clearClose();
        hovered.current = id;
        if (!finePointer()) return;
        const point = { x: event.clientX, y: event.clientY };
        const rect = panelRef.current?.getBoundingClientRect();
        if (activeRef.current && activeRef.current !== id && rect && last.current && isInSafeArea(point, last.current, rect)) {
          schedule(id, event);
        } else {
          clearTimer();
          onActivate(id, event);
        }
        last.current = point;
      },
      onPointerLeave: () => {
        if (hovered.current === id) hovered.current = null;
        // Uscire dall'area edificio chiude la scheda, con un breve ponte
        // per attraversare fino al pannello: entrarci annulla la chiusura,
        // uscire da qualsiasi bordo del pannello la richiude (sotto).
        if (activeRef.current === id) {
          clearClose();
          closeTimer.current = window.setTimeout(onClose, 150);
        }
      }
    }),
    panelProps: {
      onPointerEnter: () => {
        clearClose();
        hovered.current = null;
        clearTimer();
      },
      onPointerLeave: () => {
        // Uscire dal perimetro della scheda (superiore, inferiore,
        // sinistro o destro) la chiude; il ponte copre il rientro
        // immediato sulla voce edificio senza flicker.
        clearClose();
        closeTimer.current = window.setTimeout(onClose, 150);
      }
    },
    containerProps: {
      onPointerMove: (event: ReactPointerEvent) => {
        const point = { x: event.clientX, y: event.clientY };
        const moved = !last.current || Math.hypot(point.x - last.current.x, point.y - last.current.y) > 2;
        last.current = point;
        if (moved && timer.current !== null && hovered.current) schedule(hovered.current, event);
      },
      onPointerLeave: () => {
        hovered.current = null;
        clearTimer();
        // Breve ponte per raggiungere il pannello fuori dal contenitore:
        // non è un ritardo di chiusura, l'ingresso nel pannello lo annulla.
        clearClose();
        closeTimer.current = window.setTimeout(onClose, 150);
      }
    }
  };
}
