import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import type { IconName } from './Icon';

export type ContextMenuItem = {
  id: string;
  label: string;
  icon?: IconName;
  danger?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
  onSelect: () => void;
};

export type ContextMenuState = {
  x: number;
  y: number;
  label: string;
  items: ContextMenuItem[];
  returnTo?: HTMLElement | null;
};

const EDGE = 8;

function enabledItems(items: ContextMenuItem[]): ContextMenuItem[] {
  return items.filter((item) => !item.disabled);
}

export function ContextMenu({
  state,
  onClose
}: {
  state: ContextMenuState | null;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [pos, setPos] = useState<{ left: number; top: number; origin: string } | null>(null);

  // Flip ai bordi: il menu resta nel viewport e cresce dal punto di apertura.
  useLayoutEffect(() => {
    if (!state) {
      setPos(null);
      return;
    }
    const node = menuRef.current;
    const width = node?.offsetWidth ?? 240;
    const height = node?.offsetHeight ?? 200;
    const flipX = state.x + width > window.innerWidth - EDGE;
    const flipY = state.y + height > window.innerHeight - EDGE;
    setPos({
      left: Math.max(EDGE, flipX ? state.x - width : state.x),
      top: Math.max(EDGE, flipY ? state.y - height : state.y),
      origin: `${flipY ? 'bottom' : 'top'} ${flipX ? 'right' : 'left'}`
    });
  }, [state]);

  // Dopo il flip (menu visibile): su elemento nascosto il focus non attecchisce.
  useEffect(() => {
    if (!state || !pos) return;
    const first = enabledItems(state.items)[0];
    if (first) itemRefs.current.get(first.id)?.focus({ preventScroll: true });
  }, [state, pos]);

  useEffect(() => {
    if (!state) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      onClose();
    };
    const openedAt = Date.now();
    const onScrollOrResize = () => {
      // Lo scroll di assestamento all'apertura non deve chiudere il menu.
      if (Date.now() - openedAt > 250) onClose();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [state, onClose]);

  if (!state) return null;

  const closeAndReturnFocus = () => {
    onClose();
    state.returnTo?.focus();
  };

  const focusItem = (item: ContextMenuItem | undefined) => {
    if (item) itemRefs.current.get(item.id)?.focus({ preventScroll: true });
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const items = enabledItems(state.items);
    const currentId = (document.activeElement as HTMLElement | null)?.dataset.menuItem;
    const index = items.findIndex((item) => item.id === currentId);
    if (event.key === 'Escape') {
      event.preventDefault();
      closeAndReturnFocus();
    } else if (event.key === 'Tab') {
      onClose();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusItem(items[(index + 1) % items.length]);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusItem(items[(index - 1 + items.length) % items.length]);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusItem(items[0]);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusItem(items[items.length - 1]);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      const needle = event.key.toLowerCase();
      const after = items.slice(index + 1).concat(items.slice(0, index + 1));
      focusItem(after.find((item) => item.label.toLowerCase().startsWith(needle)));
    }
  };

  return createPortal(
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      aria-label={state.label}
      style={{
        left: pos?.left ?? state.x,
        top: pos?.top ?? state.y,
        transformOrigin: pos?.origin ?? 'top left',
        visibility: pos ? 'visible' : 'hidden'
      }}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {state.items.map((item) => (
        <div key={item.id}>
          {item.separatorBefore && <div className="context-menu__separator" role="separator" />}
          <button
            type="button"
            role="menuitem"
            data-menu-item={item.id}
            disabled={item.disabled}
            className={`context-menu__item${item.danger ? ' is-danger' : ''}`}
            ref={(node) => {
              if (node) itemRefs.current.set(item.id, node);
              else itemRefs.current.delete(item.id);
            }}
            onClick={() => {
              onClose();
              state.returnTo?.focus();
              item.onSelect();
            }}
          >
            {item.icon && <Icon name={item.icon} size={14} />}
            <span>{item.label}</span>
          </button>
        </div>
      ))}
    </div>,
    document.body
  );
}

export function MenuButton({
  label,
  onOpen
}: {
  label: string;
  onOpen: (x: number, y: number, returnTo: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      className="menu-button"
      aria-label={label}
      aria-haspopup="menu"
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        const rect = event.currentTarget.getBoundingClientRect();
        onOpen(rect.left, rect.bottom + 4, event.currentTarget);
      }}
      onContextMenu={(event) => event.stopPropagation()}
    >
      <Icon name="more" size={16} />
    </button>
  );
}

// Solo sugli elementi con menu: altrove resta il menu nativo del browser.
export function openOnContextMenu(
  open: (x: number, y: number, returnTo: HTMLElement | null) => void
) {
  return (event: ReactMouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, [contenteditable="true"]')) return;
    event.preventDefault();
    const active = document.activeElement;
    const returnTo =
      active instanceof HTMLElement && active !== document.body ? active : null;
    open(event.clientX, event.clientY, returnTo);
  };
}

export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return createPortal(
    <div className="overlay confirm-overlay" onClick={onCancel}>
      <div
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="confirm-dialog__close"
          aria-label="Chiudi senza confermare"
          onClick={onCancel}
        >
          <Icon name="close" size={15} />
        </button>
        <h2 className="confirm-dialog__title">{title}</h2>
        <div className="confirm-dialog__body">{children}</div>
        <div className="confirm-dialog__actions">
          <button
            type="button"
            ref={cancelRef}
            className="btn btn--secondary btn--sm"
            onClick={onCancel}
          >
            Annulla
          </button>
          <button type="button" className="btn btn--danger btn--sm" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
