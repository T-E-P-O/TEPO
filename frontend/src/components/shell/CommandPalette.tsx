import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { IconName } from '../ui/Icon';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../hooks/useTheme';
import { useToast } from '../ui/Toast';
import { clearAll } from '../../services/scenarioStore';
import { findNavItem, NAV_ITEMS } from '../../lib/nav';
import {
  paletteScrollTop,
  type PaletteScrollDirection
} from '../../lib/commandPaletteScroll';

type Command = {
  id: string;
  label: string;
  hint?: string;
  group: 'Navigazione' | 'Azioni';
  icon: IconName;
  keywords: string;
  run: () => void;
};

type CommandPaletteProps = {
  open: boolean;
  onClose: () => void;
};

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { theme, toggle } = useTheme();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const directionRef = useRef<PaletteScrollDirection>(0);
  const lastPointerMoveRef = useRef(0);
  const wasOpenRef = useRef(false);
  const initialScrollRef = useRef(false);
  const previousQueryRef = useRef('');

  const commands = useMemo<Command[]>(() => {
    const navigation: Command[] = NAV_ITEMS.map((item) => ({
      id: `nav-${item.to}`,
      label: item.title,
      hint: `Sezione ${item.number}`,
      group: 'Navigazione',
      icon: item.icon,
      keywords: `${item.label} ${item.title} ${item.description} ${item.number}`,
      run: () => navigate(item.to)
    }));

    const actions: Command[] = [
      {
        id: 'action-scenario',
        label: 'Configura un nuovo scenario',
        hint: 'Apre lo Scenario Builder',
        group: 'Azioni',
        icon: 'scenario',
        keywords: 'ottimizza scenario budget obiettivo candidati',
        run: () => navigate('/scenario')
      },
      {
        id: 'action-compare',
        label: 'Confronta Scenario A e B',
        hint: 'Apre la cerniera A/B',
        group: 'Azioni',
        icon: 'compare',
        keywords: 'confronto what if differenze delta',
        run: () => navigate('/compare')
      },
      {
        id: 'action-print',
        label: 'Stampa relazione del risultato',
        hint: 'Stampa la pagina corrente',
        group: 'Azioni',
        icon: 'printer',
        keywords: 'stampa pdf relazione risultato',
        run: () => window.print()
      },
      {
        id: 'action-theme',
        label: theme === 'light' ? 'Passa al tema Scuro' : 'Passa al tema Chiaro',
        hint: 'Cambia materiale, non layout',
        group: 'Azioni',
        icon: theme === 'light' ? 'moon' : 'sun',
        keywords: 'tema chiaro scuro dark light',
        run: () => toggle()
      },
      {
        id: 'action-reset',
        label: 'Reimposta la sessione',
        hint: 'Rimuove scenari A/B e ultimo risultato',
        group: 'Azioni',
        icon: 'reset',
        keywords: 'reset pulisci sessione scenari',
        run: () => {
          clearAll();
          toast.push({
            kind: 'ok',
            title: 'Sessione reimpostata',
            text: 'Scenari A/B e ultimo risultato rimossi.'
          });
        }
      }
    ];

    return [...navigation, ...actions];
  }, [navigate, theme, toggle, toast]);

  const initialIndex = useMemo(() => {
    const aliases: Record<string, string> = {
      '/mappa': '/map',
      '/edifici': '/buildings',
      '/interventi': '/interventions',
      '/risultato': '/result',
      '/confronto': '/compare',
      '/sensibilita': '/sensitivity'
    };
    const current = findNavItem(aliases[location.pathname] ?? location.pathname);
    return Math.max(0, NAV_ITEMS.findIndex((item) => item.to === current.to));
  }, [location.pathname]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return commands;
    return commands.filter((command) =>
      `${command.label} ${command.keywords}`.toLowerCase().includes(normalized)
    );
  }, [commands, query]);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    // onClose può cambiare identità a ogni render del guscio: reset e focus
    // solo alla vera apertura, altrimenti selezione e scorrimento ripartono.
    let timer: number | undefined;
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setQuery('');
      directionRef.current = 0;
      initialScrollRef.current = true;
      setSelected(initialIndex);
      timer = window.setTimeout(() => inputRef.current?.focus(), 10);
    }
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener('keydown', onEscape);
    };
  }, [initialIndex, open, onClose]);

  useEffect(() => {
    if (previousQueryRef.current === query) return;
    previousQueryRef.current = query;
    directionRef.current = 0;
    setSelected(0);
    listRef.current?.scrollTo?.({ top: 0 });
  }, [query]);

  useEffect(() => {
    if (!open || !initialScrollRef.current || selected !== initialIndex) return;
    const list = listRef.current;
    const target = itemRefs.current[selected];
    if (!list || !target) return;
    initialScrollRef.current = false;
    const listRect = list.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const targetTop = list.scrollTop + targetRect.top - listRect.top;
    const centered =
      targetTop - (list.clientHeight - targetRect.height) / 2;
    const max = Math.max(0, list.scrollHeight - list.clientHeight);
    list.scrollTo?.({
      top: Math.min(Math.max(centered, 0), max),
      behavior: 'auto'
    });
  }, [initialIndex, open, selected]);

  useEffect(() => {
    if (!open || directionRef.current === 0) return;
    const list = listRef.current;
    const lookaheadIndex = Math.min(
      filtered.length - 1,
      Math.max(0, selected + directionRef.current * 2)
    );
    const target = itemRefs.current[lookaheadIndex];
    if (!list || !target) return;

    const listRect = list.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const top = paletteScrollTop({
      current: list.scrollTop,
      clientHeight: list.clientHeight,
      scrollHeight: list.scrollHeight,
      targetTop: list.scrollTop + targetRect.top - listRect.top,
      targetBottom: list.scrollTop + targetRect.bottom - listRect.top,
      direction: directionRef.current
    });
    const destination = lookaheadIndex === 0 ? 0 : top;
    if (Math.abs(destination - list.scrollTop) < 1) return;
    const reduced = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    list.scrollTo?.({ top: destination, behavior: reduced ? 'auto' : 'smooth' });
  }, [filtered.length, open, selected]);

  if (!open) return null;

  const execute = (command: Command) => {
    onClose();
    command.run();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      directionRef.current = 1;
      setSelected((current) => Math.min(filtered.length - 1, current + 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      directionRef.current = -1;
      setSelected((current) => Math.max(0, current - 1));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const command = filtered[selected];
      if (command) execute(command);
    }
  };

  let lastGroup: string | null = null;

  return (
    <div
      className="overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Comandi rapidi">
        <div className="cmdk__search">
          <Icon name="search" size={17} />
          <input
            ref={inputRef}
            className="cmdk__input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Cerca una sezione o un’azione…"
            aria-label="Cerca comandi"
            autoComplete="off"
          />
          <kbd className="kbd">Esc</kbd>
        </div>

        <ul
          ref={listRef}
          className="cmdk__list"
          role="listbox"
          aria-label="Comandi"
          onMouseMove={() => {
            lastPointerMoveRef.current = Date.now();
          }}
        >
          {filtered.length === 0 && (
            <li className="cmdk__group" role="presentation">
              Nessun comando corrisponde alla ricerca.
            </li>
          )}
          {filtered.map((command, index) => {
            const showGroup = command.group !== lastGroup;
            lastGroup = command.group;
            return (
              <li key={command.id} role="presentation">
                {showGroup && (
                  <p className="cmdk__group" role="presentation">
                    {command.group}
                  </p>
                )}
                <button
                  ref={(node) => {
                    itemRefs.current[index] = node;
                  }}
                  type="button"
                  role="option"
                  aria-selected={index === selected}
                  className="cmdk__item"
                  onMouseEnter={() => {
                    // Lo scorrimento sotto un mouse fermo genera mouseenter:
                    // solo un movimento reale del puntatore può chiedere
                    // ulteriore anticipo, altrimenti la lista scapperebbe.
                    directionRef.current =
                      Date.now() - lastPointerMoveRef.current < 120
                        ? index > selected
                          ? 1
                          : index < selected
                            ? -1
                            : 0
                        : 0;
                    setSelected(index);
                  }}
                  onClick={() => execute(command)}
                >
                  <span className="cmdk__item-key" aria-hidden="true">
                    <Icon name={command.icon} size={14} />
                  </span>
                  <span className="cmdk__item-label">{command.label}</span>
                  {command.hint && <span className="cmdk__item-hint">{command.hint}</span>}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="cmdk__foot">
          <span>↑ ↓ per navigare · Invio per eseguire</span>
          <span>TEPO · comandi rapidi</span>
        </div>
      </div>
    </div>
  );
}
