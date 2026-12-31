import { useState } from 'react';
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
import { Icon } from '../ui/Icon';

export function SideNav() {
  const session = useSession();
  const toast = useToast();
  const [confirmReset, setConfirmReset] = useState(false);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<'A' | 'B' | null>(null);
  const { scenarioItems } = useContextActions();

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
    <nav className="rail" aria-label="Sezioni dell'applicazione">
      {NAV_GROUPS.map((group) => (
        <div className="rail__group" key={group.label}>
          <p className="rail__group-label">{group.label}</p>
          {group.items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => `rail__link${isActive ? ' is-active' : ''}`}
              title={item.description}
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
