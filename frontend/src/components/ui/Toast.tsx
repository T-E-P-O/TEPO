import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import type { ReactNode } from 'react';
import { Icon } from './Icon';
import type { IconName } from './Icon';

export type ToastKind = 'info' | 'ok' | 'warn' | 'crit';

export type ToastInput = {
  kind?: ToastKind;
  title: string;
  text?: string;
  action?: { label: string; onClick: () => void };
};

type ToastItem = ToastInput & { id: number; count: number; remainingMs: number | null };

type ToastContextValue = {
  push: (toast: ToastInput) => void;
  dismiss: (id: number) => void;
};

const noop: ToastContextValue = {
  push: () => undefined,
  dismiss: () => undefined
};

const ToastContext = createContext<ToastContextValue>(noop);

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

const TOAST_ICONS: Record<ToastKind, IconName> = {
  info: 'info',
  ok: 'check',
  warn: 'alert',
  crit: 'error'
};

// Durata proporzionale al testo; gli errori restano finche non li chiudi.
export function toastDurationMs(toast: ToastInput): number | null {
  if (toast.kind === 'crit') return null;
  const chars = toast.title.length + (toast.text?.length ?? 0);
  return Math.min(10000, Math.max(4000, 4000 + Math.floor(chars / 60) * 750));
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [paused, setPaused] = useState(false);
  const counter = useRef(0);
  const timers = useRef(new Map<number, { timer: number; startedAt: number; remaining: number }>());

  const clearTimer = useCallback((id: number) => {
    const entry = timers.current.get(id);
    if (entry) window.clearTimeout(entry.timer);
    timers.current.delete(id);
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      clearTimer(id);
      setItems((current) => current.filter((item) => item.id !== id));
    },
    [clearTimer]
  );

  const armTimer = useCallback(
    (id: number, ms: number) => {
      clearTimer(id);
      const timer = window.setTimeout(() => dismiss(id), ms);
      timers.current.set(id, { timer, startedAt: Date.now(), remaining: ms });
    },
    [clearTimer, dismiss]
  );

  const push = useCallback(
    (toast: ToastInput) => {
      const duration = toastDurationMs(toast);
      setItems((current) => {
        const duplicate = current.find(
          (item) =>
            item.kind === toast.kind && item.title === toast.title && item.text === toast.text
        );
        if (duplicate) {
          if (duration !== null) armTimer(duplicate.id, duration);
          return current.map((item) =>
            item.id === duplicate.id ? { ...item, count: item.count + 1 } : item
          );
        }
        counter.current += 1;
        const id = counter.current;
        if (duration !== null && !paused) {
          // Timer armato fuori dal setState nel prossimo tick.
          window.setTimeout(() => armTimer(id, duration), 0);
        }
        return [...current.slice(-3), { ...toast, id, count: 1, remainingMs: duration }];
      });
    },
    [armTimer, paused]
  );

  // Pausa su hover/focus e a finestra senza focus: riprende dal residuo.
  useEffect(() => {
    if (paused) {
      for (const [id, entry] of timers.current) {
        window.clearTimeout(entry.timer);
        entry.remaining = Math.max(0, entry.remaining - (Date.now() - entry.startedAt));
        timers.current.set(id, entry);
      }
    } else {
      for (const [id, entry] of Array.from(timers.current)) {
        armTimer(id, entry.remaining);
      }
    }
  }, [paused, armTimer]);

  useEffect(() => {
    const onBlur = () => setPaused(true);
    const onFocus = () => setPaused(false);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      for (const entry of timers.current.values()) window.clearTimeout(entry.timer);
      timers.current.clear();
    };
  }, []);

  const value = useMemo(() => ({ push, dismiss }), [push, dismiss]);
  const stacked = items.length > 1 && !expanded;

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className={`toasts${stacked ? ' toasts--stacked' : ''}`}
        aria-live="polite"
        aria-atomic="false"
        onMouseEnter={() => {
          setExpanded(true);
          setPaused(true);
        }}
        onMouseLeave={() => {
          setExpanded(false);
          setPaused(false);
        }}
        onFocus={() => {
          setExpanded(true);
          setPaused(true);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) {
            setExpanded(false);
            setPaused(false);
          }
        }}
      >
        {items.map((item, index) => {
          const hiddenInStack = stacked && item.kind !== 'crit' && index < items.length - 1;
          return (
            <div
              key={item.id}
              className={`toast ${item.kind && item.kind !== 'info' ? `toast--${item.kind}` : ''}${hiddenInStack ? ' toast--stacked-hidden' : ''}`}
              role={item.kind === 'crit' ? 'alert' : 'status'}
              aria-hidden={hiddenInStack || undefined}
              onKeyDown={(event) => {
                if (event.key === 'Escape') dismiss(item.id);
              }}
            >
              <span className="toast__icon" aria-hidden="true">
                <Icon name={TOAST_ICONS[item.kind ?? 'info']} size={16} />
              </span>
              <div className="toast__body">
                <p className="toast__title">
                  {item.title}
                  {item.count > 1 && <span className="toast__count"> ×{item.count}</span>}
                </p>
                {item.text && <p className="toast__text">{item.text}</p>}
                {item.action && (
                  <button
                    type="button"
                    className="toast__action"
                    onClick={() => {
                      item.action?.onClick();
                      dismiss(item.id);
                    }}
                  >
                    {item.action.label}
                  </button>
                )}
              </div>
              <button
                type="button"
                className="toast__close"
                onClick={() => dismiss(item.id)}
                aria-label={`Chiudi notifica: ${item.title}`}
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
