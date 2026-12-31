import { useNavigate } from 'react-router-dom';
import { useToast } from '../components/ui/Toast';
import type { ContextMenuItem } from '../components/ui/ContextMenu';
import {
  addDraftCandidates,
  loadScenarioDraft,
  setDraftConstraint
} from '../services/scenarioStore';

// Azioni condivise dei menu contestuali: bozza scenario + toast con scorciatoia.
export function useContextActions() {
  const navigate = useNavigate();
  const toast = useToast();

  const draftToast = (title: string, text: string) =>
    toast.push({
      kind: 'ok',
      title,
      text,
      action: { label: 'Vai allo scenario', onClick: () => navigate('/scenario') }
    });

  const interventionItems = (option: {
    id: string;
    name: string;
    buildingId: string;
  }): ContextMenuItem[] => {
    const draft = loadScenarioDraft();
    const forced = draft?.includeOptionIds.includes(option.id) ?? false;
    const excluded = draft?.excludeOptionIds.includes(option.id) ?? false;
    return [
      {
        id: 'dettaglio-edificio',
        label: 'Dettaglio edificio',
        icon: 'building',
        onSelect: () => navigate(`/buildings?building=${encodeURIComponent(option.buildingId)}`)
      },
      {
        id: 'aggiungi-candidati',
        label: 'Aggiungi ai candidati',
        icon: 'plus',
        onSelect: () => {
          addDraftCandidates([option.id]);
          draftToast('Aggiunto ai candidati', `${option.name} è nella bozza dello scenario.`);
        }
      },
      {
        id: 'forza',
        label: forced ? 'Rimuovi inclusione forzata' : 'Forza inclusione',
        icon: 'check',
        onSelect: () => {
          setDraftConstraint(option.id, forced ? null : 'include');
          draftToast(
            forced ? 'Inclusione forzata rimossa' : 'Inclusione forzata',
            forced
              ? `${option.name} torna un candidato ordinario.`
              : `${option.name} sarà incluso o lo scenario risulterà inammissibile.`
          );
        }
      },
      {
        id: 'escludi',
        label: excluded ? 'Rimuovi esclusione' : 'Escludi dallo scenario',
        icon: 'close',
        onSelect: () => {
          setDraftConstraint(option.id, excluded ? null : 'exclude');
          draftToast(
            excluded ? 'Esclusione rimossa' : 'Intervento escluso',
            excluded
              ? `${option.name} torna un candidato ordinario.`
              : `${option.name} sarà escluso con motivazione esplicita nel dossier.`
          );
        }
      },
      {
        id: 'mappa',
        label: 'Mostra sulla mappa',
        icon: 'map',
        separatorBefore: true,
        onSelect: () => navigate(`/map?building=${encodeURIComponent(option.buildingId)}`)
      }
    ];
  };

  const buildingItems = (
    building: { id: string; name: string },
    optionIds: string[],
    options: { onDetail?: () => void; detailLabel?: string; mapLabel?: string } = {}
  ): ContextMenuItem[] => [
    {
      id: 'dettaglio',
      label: options.detailLabel ?? 'Interventi dell\u2019edificio',
      icon: 'building',
      onSelect:
        options.onDetail ??
        (() => navigate(`/interventions?building=${encodeURIComponent(building.id)}`))
    },
    {
      id: 'mappa',
      label: options.mapLabel ?? 'Mostra sulla mappa',
      icon: 'map',
      onSelect: () => navigate(`/map?building=${encodeURIComponent(building.id)}`)
    },
    {
      id: 'aggiungi-interventi',
      label:
        optionIds.length === 1
          ? 'Aggiungi il suo intervento ai candidati'
          : `Aggiungi i suoi ${optionIds.length} interventi ai candidati`,
      icon: 'plus',
      disabled: optionIds.length === 0,
      separatorBefore: true,
      onSelect: () => {
        addDraftCandidates(optionIds);
        draftToast(
          'Interventi aggiunti ai candidati',
          `${optionIds.length} interventi di ${building.name} sono nella bozza dello scenario.`
        );
      }
    }
  ];

  const scenarioItems = (
    slot: 'A' | 'B',
    otherSaved: boolean,
    onDelete: () => void
  ): ContextMenuItem[] => [
    {
      id: 'carica',
      label: `Carica Scenario ${slot} nello Scenario Builder`,
      icon: 'scenario',
      onSelect: () => navigate(`/scenario?from=${slot}`)
    },
    {
      id: 'confronta',
      label: otherSaved ? 'Confronta A e B' : 'Confronta (serve anche l\u2019altro scenario)',
      icon: 'compare',
      disabled: !otherSaved,
      onSelect: () => navigate('/compare')
    },
    {
      id: 'elimina',
      label: `Elimina Scenario ${slot}`,
      icon: 'trash',
      danger: true,
      separatorBefore: true,
      onSelect: onDelete
    }
  ];

  return { interventionItems, buildingItems, scenarioItems, draftToast, navigate, toast };
}
