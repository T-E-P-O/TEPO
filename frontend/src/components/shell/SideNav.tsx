import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { NavLink } from 'react-router-dom';
import { NAV_GROUPS } from '../../lib/nav';
import { useSession } from '../../hooks/useSession';
import { useToast } from '../ui/Toast';
import { formatEur } from '../../lib/format';
import { clearAll, deleteScenario } from '../../services/scenarioStore';
import {
  ConfirmDialog,
  ContextMenu,
  MenuButton,
  openOnContextMenu
} from '../ui/ContextMenu';
import type { ContextMenuState } from '../ui/ContextMenu';
import { useContextActions } from '../../hooks/useContextActions';
import { Icon, IconSwap } from '../ui/Icon';
import { preloadRoute } from '../../lib/routes';

const RAIL_KEY = 'tepo:rail-collapsed';

export function SideNav() {
  const [collapsed, setCollapsed] = useState(
    () => window.localStorage.getItem(RAIL_KEY) === '1'
  );
  useEffect(() => {
    document.documentElement.classList.toggle('rail-collapsed', collapsed);
    try {
      window.localStorage.setItem(RAIL_KEY, collapsed ? '1' : '0');
    } catch {
      // niente
    }
  }, [collapsed]);
  const session = useSession();
  const toast = useToast();
  const [confirmReset, setConfirmReset] = useState(false);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<'A' | 'B' | null>(null);
  const { scenarioItems } = useContextActions();
  const location = useLocation();
  const navRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);

  // Indicatore unico: linea e sfondo scorrono insieme verso la voce attiva
  // (FLIP con transform, nessun layout shift).
  useLayoutEffect(() => {
    const nav = navRef.current;
    const indicator = indicatorRef.current;
    if (!nav || !indicator) return;
    const move = () => {
      const active = nav.querySelector<HTMLElement>('.rail__link.is-active');
      if (!active) {
        indicator.style.opacity = '0';
        return;
      }
      // Mobile: voce attiva sempre interamente visibile, mai tagliata al bordo.
      if (nav.scrollWidth > nav.clientWidth) {
        active.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
      }
      const navRect = nav.getBoundingClientRect();
      const rect = active.getBoundingClientRect();
      indicator.style.opacity = '1';
      indicator.style.width = `${rect.width}px`;
      indicator.style.height = `${rect.height}px`;
      indicator.style.transform = `translate(${rect.left - navRect.left + nav.scrollLeft}px, ${rect.top - navRect.top + nav.scrollTop}px)`;
    };
    move();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(move);
    observer?.observe(nav);
    window.addEventListener('resize', move);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', move);
    };
  }, [location.pathname, collapsed]);

  const openScenarioMenu = (
    slot: 'A' | 'B',
    x: number,
    y: number,
    returnTo: HTMLElement | null
  ) =>
    setMenu({
      x,
      y,
      returnTo,
      label: `Azioni per Scenario ${slot}`,
      items: scenarioItems(
        slot,
        slot === 'A' ? Boolean(session.scenarioB) : Boolean(session.scenarioA),
        () => setConfirmDelete(slot)
      )
    });

  const reset = () => {
    clearAll();
    setConfirmReset(false);
    toast.push({
      kind: 'ok',
      title: 'Sessione reimpostata',
      text: 'Scenari A/B, bozza e ultimo risultato sono stati rimossi da questa sessione.'
    });
  };

  return (
    <nav ref={navRef} className={`rail${collapsed ? ' rail--collapsed' : ''}`} aria-label="Sezioni dell'applicazione">
      <span ref={indicatorRef} className="rail__indicator" aria-hidden="true" />
      {NAV_GROUPS.map((group) => (
        <div className="rail__group" key={group.label}>
          <p className="rail__group-label">{group.label}</p>
          {group.items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => `rail__link${isActive ? ' is-active' : ''}`}
              title={collapsed ? item.label : item.description}
              onMouseEnter={() => preloadRoute(item.to)}
              onFocus={() => preloadRoute(item.to)}
              onTouchStart={() => preloadRoute(item.to, true)}
              onPointerDown={() => preloadRoute(item.to, true)}
            >
              <Icon name={item.icon} size={15} className="rail__icon" />
              <span className="rail__text">{item.label}</span>
              <span className="rail__num" aria-hidden="true">
                {item.number}
              </span>
            </NavLink>
          ))}
        </div>
      ))}

      <button
        type="button"
        className="rail__toggle"
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Espandi la navigazione' : 'Riduci la navigazione a icone'}
        title={collapsed ? 'Espandi la navigazione' : 'Riduci la navigazione a icone'}
        onClick={() => setCollapsed((value) => !value)}
      >
        <IconSwap name={collapsed ? 'chevron-down' : 'chevron-up'} size={14} />
        <span className="rail__text">{collapsed ? 'Espandi' : 'Riduci a icone'}</span>
      </button>

      <div className="rail__session">
        <p className="rail__session-title">
          <span>Sessione</span>
          <span aria-hidden="true">A/B</span>
        </p>

        <div
          className="slot-line"
          onContextMenu={session.scenarioA ? openOnContextMenu((x, y, returnTo) => openScenarioMenu('A', x, y, returnTo)) : undefined}
        >
          <span>
            <strong>A</strong>
            {session.scenarioA ? ' · salvato' : ''}
          </span>
          {session.scenarioA ? (
            <>
              <span className="num" title={session.scenarioA.name}>
                {formatEur(session.scenarioA.result.totalInvestmentCents)}
              </span>
              <MenuButton
                label={`Azioni per Scenario A`}
                onOpen={(x, y, returnTo) => openScenarioMenu('A', x, y, returnTo)}
              />
            </>
          ) : (
            <span className="slot-empty">—</span>
          )}
        </div>
        <div
          className="slot-line"
          onContextMenu={session.scenarioB ? openOnContextMenu((x, y, returnTo) => openScenarioMenu('B', x, y, returnTo)) : undefined}
        >
          <span>
            <strong>B</strong>
            {session.scenarioB ? ' · salvato' : ''}
          </span>
          {session.scenarioB ? (
            <>
              <span className="num" title={session.scenarioB.name}>
                {formatEur(session.scenarioB.result.totalInvestmentCents)}
              </span>
              <MenuButton
                label={`Azioni per Scenario B`}
                onOpen={(x, y, returnTo) => openScenarioMenu('B', x, y, returnTo)}
              />
            </>
          ) : (
            <span className="slot-empty">—</span>
          )}
        </div>

        {confirmReset ? (
          <div className="stack stack--tight" style={{ marginTop: 10 }}>
            <p className="hint">Rimuovere gli scenari salvati e l’ultimo risultato?</p>
            <div className="cluster">
              <button type="button" className="btn btn--danger btn--sm" onClick={reset}>
                Sì, reimposta
              </button>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setConfirmReset(false)}
              >
                Annulla
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn--secondary btn--sm btn--block rail__reset"
            onClick={() => setConfirmReset(true)}
          >
            <Icon name="reset" size={13} />
            Reimposta sessione
          </button>
        )}
      </div>
      <ContextMenu state={menu} onClose={() => setMenu(null)} />
      {confirmDelete && (
        <ConfirmDialog
          title={`Eliminare Scenario ${confirmDelete}?`}
          confirmLabel={`Elimina Scenario ${confirmDelete}`}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            deleteScenario(confirmDelete);
            toast.push({
              kind: 'ok',
              title: `Scenario ${confirmDelete} eliminato`,
              text: 'Lo slot è di nuovo libero in questa sessione.'
            });
            setConfirmDelete(null);
          }}
        >
          Lo scenario salvato nello slot {confirmDelete} verrà rimosso da questa sessione.
          L&apos;operazione non è annullabile.
        </ConfirmDialog>
      )}
    </nav>
  );
}
