import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { fetchInterventions, optimizeScenario, type OptimizePayload } from '../services/api';
import {
  loadScenario,
  loadScenarioDraft,
  saveAsScenario,
  saveLastResult,
  saveScenarioDraft
} from '../services/scenarioStore';
import { ContextMenu } from '../components/ui/ContextMenu';
import type { ContextMenuState } from '../components/ui/ContextMenu';
import { useAsyncData } from '../hooks/useAsyncData';
import { useToast } from '../components/ui/Toast';
import type { InterventionOption, Objective, ScenarioProposalDto } from '../types';
import {
  OBJECTIVES,
  isObjective,
  objectiveLabel,
  selectedCountLabel
} from '../lib/labels';
import { optionIndex } from '../lib/derive';
import { formatEur } from '../lib/format';
import {
  Badge,
  Field,
  Meter,
  Notice,
  PageHeader,
  Panel
} from '../components/ui/primitives';
import { Icon } from '../components/ui/Icon';
import CandidateSelection from '../components/scenario/CandidateSelection';
import '../styles/pages/scenario.css';

const SCENARIO_ID = 'SCN-DEMO';
const DEFAULT_BUDGET_EUR = 500_000;

// Candidati del percorso demo documentato in docs/demo.md.
const DEMO_CANDIDATE_IDS = [
  'OPT-001',
  'OPT-003',
  'OPT-005',
  'OPT-007',
  'OPT-009',
  'OPT-013',
  'OPT-014',
  'OPT-016',
  'OPT-024'
];

type Slot = '' | 'A' | 'B';

export default function ScenarioBuilder() {
  const navigate = useNavigate();
  const location = useLocation();
  const { push } = useToast();

  const {
    data,
    error: catalogError,
    loading: catalogLoading,
    reload
  } = useAsyncData<InterventionOption[]>(() => fetchInterventions(), []);

  const options = useMemo(() => data ?? [], [data]);
  const optionsById = useMemo(() => optionIndex(options), [options]);

  const [budgetEur, setBudgetEur] = useState(DEFAULT_BUDGET_EUR);
  const [objective, setObjective] = useState<Objective>('ENERGY_SAVING');
  const [maxNumber, setMaxNumber] = useState<number | ''>('');
  const [slot, setSlot] = useState<Slot>('');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [optimizePhase, setOptimizePhase] = useState(0);
  const [optimizeSeconds, setOptimizeSeconds] = useState(0);
  const optimizeAbortRef = useRef<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aiExcludedIds, setAiExcludedIds] = useState<string[]>([]);
  const [included, setIncluded] = useState<Set<string>>(() => new Set());
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set());
  const [aiApplied, setAiApplied] = useState(false);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const draftDirtyRef = useRef(false);

  const initializedRef = useRef(false);
  const restoredRef = useRef(false);

  // Ripresa da uno scenario salvato (slot A/B) via query string.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const from = params.get('from');
    if (from !== 'A' && from !== 'B') return;
    const stored = loadScenario(from);
    if (!stored) return;
    restoredRef.current = true;
    draftDirtyRef.current = true;
    setBudgetEur(stored.payload.budgetCents / 100);
    setObjective(stored.payload.objective);
    setSelected(new Set(stored.payload.candidateOptionIds));
    setIncluded(new Set(stored.payload.includeOptionIds ?? []));
    setExcluded(new Set(stored.payload.excludeOptionIds ?? []));
    setMaxNumber(stored.payload.maxNumber ?? '');
    setSlot(from === 'A' ? 'B' : 'A');
  }, []);

  // Bozza condivisa se esiste (menu contestuale/catalogo), altrimenti tutti i candidati.
  useEffect(() => {
    if (data === null || initializedRef.current) return;
    initializedRef.current = true;
    if (restoredRef.current) return;
    const draft = loadScenarioDraft();
    if (!draft) {
      setSelected(new Set(data.map((option) => option.id)));
      return;
    }
    const available = new Set(data.map((option) => option.id));
    const candidates = draft.candidateOptionIds.filter((id) => available.has(id));
    setSelected(new Set(candidates));
    setIncluded(new Set(draft.includeOptionIds.filter((id) => candidates.includes(id))));
    setExcluded(new Set(draft.excludeOptionIds.filter((id) => candidates.includes(id))));
  }, [data]);

  // Le modifiche esplicite aggiornano la bozza condivisa con catalogo e mappa.
  useEffect(() => {
    if (!initializedRef.current || !draftDirtyRef.current) return;
    saveScenarioDraft({
      candidateOptionIds: Array.from(selected),
      includeOptionIds: Array.from(included).filter((id) => selected.has(id)),
      excludeOptionIds: Array.from(excluded).filter((id) => selected.has(id))
    });
  }, [selected, included, excluded]);

  const budgetCents = Math.max(0, Math.round(budgetEur * 100));
  const invalidBudget = budgetCents <= 0;
  const noCandidates = selected.size === 0;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter(
      (option) =>
        option.name.toLowerCase().includes(needle) ||
        option.id.toLowerCase().includes(needle) ||
        option.buildingId.toLowerCase().includes(needle)
    );
  }, [options, query]);

  const visibleIds = useMemo(() => filtered.map((option) => option.id), [filtered]);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));

  const selectedOptions = useMemo(
    () => options.filter((option) => selected.has(option.id)),
    [options, selected]
  );
  const selectedCostCents = useMemo(
    () => selectedOptions.reduce((total, option) => total + option.investmentCostCents, 0),
    [selectedOptions]
  );
  const remainingCents = budgetCents - selectedCostCents;
  const overBudget = budgetCents > 0 && selectedCostCents > budgetCents;
  const meterTone = overBudget ? 'crit' : selectedCostCents === 0 ? 'ink' : 'accent';
  const canOptimize = !submitting && !invalidBudget && !noCandidates;

  const toggle = (id: string) => {
    draftDirtyRef.current = true;
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
        // Senza candidatura il vincolo include/exclude non ha senso: si rimuove.
        setIncluded((s) => { const n = new Set(s); n.delete(id); return n; });
        setExcluded((s) => { const n = new Set(s); n.delete(id); return n; });
      } else next.add(id);
      return next;
    });
  };

  // RF-07: vincolo per intervento; include ed exclude si escludono a vicenda.
  const setConstraint = (id: string, value: '' | 'include' | 'exclude') => {
    draftDirtyRef.current = true;
    setIncluded((s) => { const n = new Set(s); if (value === 'include') n.add(id); else n.delete(id); return n; });
    setExcluded((s) => { const n = new Set(s); if (value === 'exclude') n.add(id); else n.delete(id); return n; });
    if (value !== '') setSelected((s) => new Set(s).add(id));
  };

  const toggleAllVisible = () => {
    draftDirtyRef.current = true;
    setSelected((current) => {
      const next = new Set(current);
      if (allVisibleSelected) visibleIds.forEach((id) => next.delete(id));
      else visibleIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const applyDemoPreset = () => {
    draftDirtyRef.current = true;
    const available = new Set(options.map((option) => option.id));
    const ids = DEMO_CANDIDATE_IDS.filter((id) => available.has(id));
    setSelected(new Set(ids.length > 0 ? ids : options.map((option) => option.id)));
    setIncluded(new Set());
    setExcluded(new Set());
    setBudgetEur(DEFAULT_BUDGET_EUR);
    setObjective('ENERGY_SAVING');
    setError(null);
    push({
      kind: 'info',
      title: 'Set demo caricato',
      text: `${ids.length} candidati, budget € ${DEFAULT_BUDGET_EUR.toLocaleString('it-IT')}, obiettivo risparmio energetico.`
    });
  };

  const applyProposal = (proposal: ScenarioProposalDto) => {
    // Il pannello assistente consegna solo proposte complete (mancanti chiesti lì).
    if (proposal.budgetCents === null || proposal.objective === null) return;
    draftDirtyRef.current = true;
    setBudgetEur(Math.max(0, Math.round(proposal.budgetCents / 100)));
    setObjective(proposal.objective);
    const keptCandidates = new Set(proposal.candidateOptionIds);
    setSelected(keptCandidates);
    setIncluded(new Set(proposal.includeOptionIds ?? []));
    setExcluded(
      new Set((proposal.excludeOptionIds ?? []).filter((id) => keptCandidates.has(id)))
    );
    setMaxNumber(proposal.maxNumber ?? '');
    setAiApplied(true);
    setError(null);
    const kept = new Set(proposal.candidateOptionIds);
    setAiExcludedIds(options.map((option) => option.id).filter((id) => !kept.has(id)));
  };

  // Proposta accettata nella sezione Assistente AI: arriva via stato di
  // navigazione e viene applicata una sola volta, con revisione qui.
  const aiProposalAppliedRef = useRef(false);
  useEffect(() => {
    const proposal = (location.state as { aiProposal?: ScenarioProposalDto } | null)
      ?.aiProposal;
    if (!proposal || aiProposalAppliedRef.current || options.length === 0) return;
    aiProposalAppliedRef.current = true;
    restoredRef.current = true;
    applyProposal(proposal);
    push({
      kind: 'info',
      title: 'Proposta assistente applicata',
      text: 'Parametri caricati dalla sezione Assistente AI: rivedili prima di ottimizzare.'
    });
    navigate('/scenario', { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, options]);

  const openRowMenu = (
    option: InterventionOption,
    x: number,
    y: number,
    returnTo: HTMLElement | null
  ) =>
    setMenu({
      x,
      y,
      returnTo,
      label: `Azioni per ${option.name}`,
      items: [
        {
          id: 'dettaglio-edificio',
          label: 'Dettaglio edificio',
          icon: 'building',
          onSelect: () =>
            navigate(`/buildings?building=${encodeURIComponent(option.buildingId)}`)
        },
        {
          id: 'aggiungi-candidati',
          label: selected.has(option.id) ? 'Rimuovi dai candidati' : 'Aggiungi ai candidati',
          icon: 'plus',
          onSelect: () => toggle(option.id)
        },
        {
          id: 'forza',
          label: included.has(option.id) ? 'Rimuovi inclusione forzata' : 'Forza inclusione',
          icon: 'check',
          onSelect: () => setConstraint(option.id, included.has(option.id) ? '' : 'include')
        },
        {
          id: 'escludi',
          label: excluded.has(option.id) ? 'Rimuovi esclusione' : 'Escludi dallo scenario',
          icon: 'close',
          onSelect: () => setConstraint(option.id, excluded.has(option.id) ? '' : 'exclude')
        },
        {
          id: 'mappa',
          label: 'Mostra sulla mappa',
          icon: 'map',
          separatorBefore: true,
          onSelect: () => navigate(`/map?building=${encodeURIComponent(option.buildingId)}`)
        }
      ]
    });

  const run = async () => {
    if (submitting) return;
    setError(null);
    setAiApplied(false);

    if (invalidBudget) {
      setError('Inserisci un budget maggiore di zero prima di ottimizzare.');
      return;
    }
    if (noCandidates) {
      setError('Seleziona almeno un intervento candidato prima di ottimizzare.');
      return;
    }

    setSubmitting(true);
    setOptimizePhase(0);
    setOptimizeSeconds(0);
    const startedAt = Date.now();
    const timer = window.setInterval(
      () => setOptimizeSeconds(Math.floor((Date.now() - startedAt) / 1000)),
      250
    );
    const controller = new AbortController();
    optimizeAbortRef.current = controller;
    try {
      const payload: OptimizePayload = {
        budgetCents,
        objective,
        candidateOptionIds: Array.from(selected),
        incompatibilities: [],
        prerequisites: [],
        maxNumber: maxNumber === '' ? null : Number(maxNumber),
        maxNumberOptionIds: maxNumber === '' ? [] : Array.from(selected),
        includeOptionIds: Array.from(included).filter((id) => selected.has(id)),
        excludeOptionIds: Array.from(excluded).filter((id) => selected.has(id))
      };

      setOptimizePhase(1);
      const resultPromise = optimizeScenario(SCENARIO_ID, payload, controller.signal);
      setOptimizePhase(2);
      const result = await resultPromise;
      setOptimizePhase(3);
      saveLastResult(payload, result);
      if (slot === 'A' || slot === 'B') {
        saveAsScenario(slot, slot === 'A' ? 'Scenario A' : 'Scenario B', payload, result);
      }

      push({
        kind: 'ok',
        title: 'Ottimizzazione completata',
        text:
          slot === ''
            ? 'Il risultato è pronto nel dossier.'
            : `Salvato in ${slot === 'A' ? 'Scenario A' : 'Scenario B'} per il confronto.`
      });
      navigate('/result');
    } catch (cause: unknown) {
      if (controller.signal.aborted) {
        setError('Attesa annullata: il calcolo sul server potrebbe comunque completarsi.');
        return;
      }
      const message =
        cause instanceof Error && cause.message.trim().length > 0
          ? cause.message
          : 'Errore sconosciuto.';
      setError(message);
    } finally {
      window.clearInterval(timer);
      optimizeAbortRef.current = null;
      setSubmitting(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Sezione 02 · Decisione"
        title="Scenario Builder"
        subtitle="Configura budget, obiettivo e candidati. Il solver calcola il portafoglio; l'assistente AI propone, non decide."
        actions={
          <Badge tone={slot === '' ? 'neutral' : 'accent'} dot>
            {slot === '' ? 'Salvataggio non attivo' : `Salvataggio in Scenario ${slot}`}
          </Badge>
        }
      />

      <div className="grid grid--wide-right scenario-workbench">
        {/* Colonna sinistra: parametri, nota AI */}
        <div className="stack scenario-left">
          <Panel
            title="Parametri dello scenario"
            index="01"
            subtitle="Definiscono il problema inviato al solver. Nessun vincolo inventato: contano solo budget, obiettivo e le tue forzature."
          >
            <div className="form-grid">
              <Field
                label="Salva come"
                htmlFor="scenario-slot"
                help="Salva il risultato in uno slot per il confronto What-If."
              >
                <select
                  id="scenario-slot"
                  className="select"
                  value={slot}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === '' || value === 'A' || value === 'B') setSlot(value);
                  }}
                >
                  <option value="">Non salvare</option>
                  <option value="A">Scenario A</option>
                  <option value="B">Scenario B</option>
                </select>
              </Field>

              <Field
                label="Budget (EUR)"
                htmlFor="scenario-budget"
                help="Budget complessivo disponibile per il portafoglio."
                error={invalidBudget ? 'Il budget deve essere maggiore di zero.' : undefined}
              >
                <input
                  id="scenario-budget"
                  className="input"
                  type="number"
                  min={0}
                  step={5000}
                  value={budgetEur}
                  aria-invalid={invalidBudget}
                  onChange={(event) => {
                    const value = event.target.value;
                    setBudgetEur(value === '' ? 0 : Number(value));
                  }}
                />
              </Field>

              <Field
                label="Obiettivo"
                htmlFor="scenario-objective"
                help="La funzione obiettivo massimizzata dal solver."
              >
                <select
                  id="scenario-objective"
                  className="select"
                  value={objective}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (isObjective(value)) setObjective(value);
                  }}
                >
                  {OBJECTIVES.map((value) => (
                    <option key={value} value={value}>
                      {objectiveLabel(value)}
                    </option>
                  ))}
                </select>
              </Field>

              <Field
                label="Numero massimo di interventi"
                htmlFor="scenario-max"
                help="Opzionale. Vuoto significa nessun limite."
              >
                <input
                  id="scenario-max"
                  className="input"
                  type="number"
                  min={0}
                  placeholder="Nessun limite"
                  value={maxNumber}
                  onChange={(event) => {
                    const value = event.target.value;
                    setMaxNumber(value === '' ? '' : Number(value));
                  }}
                />
              </Field>
            </div>
          </Panel>


          <Panel
            title="Assistente AI"
            subtitle="La chat assistente ha una sezione dedicata: domande su TEPO, proposte di parametri e spiegazione dei risultati."
          >
            <p className="hint">
              Descrivi lo scenario a parole nella sezione assistente; se accetti una
              proposta, torni qui con budget, obiettivo e candidati già caricati da
              rivedere.
            </p>
            <Link className="btn btn--secondary btn--sm" to="/assistente-ai">
              Apri Assistente AI
            </Link>
          </Panel>
        </div>

        {/* ---- Colonna destra: ledger candidati + dock sticky --------------- */}
        <div className="stack scenario-right">
          <CandidateSelection
            filtered={filtered}
            optionsCount={options.length}
            selected={selected}
            included={included}
            excluded={excluded}
            onConstraintChange={setConstraint}
            query={query}
            objective={objective}
            aiExcludedIds={aiExcludedIds}
            catalogLoading={catalogLoading}
            catalogError={catalogError}
            allVisibleSelected={allVisibleSelected}
            onToggle={toggle}
            onToggleAllVisible={toggleAllVisible}
            onApplyDemoPreset={applyDemoPreset}
            onQueryChange={setQuery}
            onReload={reload}
            onRowMenu={openRowMenu}
          />

          {error && (
            <Notice tone="crit" role="alert" title="Ottimizzazione non riuscita">
              {error}
            </Notice>
          )}

          {aiApplied && (
            <Notice tone="info" role="status" title="Proposta AI applicata">
              Verifica budget, obiettivo e selezione prima di ottimizzare. La proposta non è ancora
              un risultato del solver.
            </Notice>
          )}

          <section className="scenario-dock" aria-label="Riepilogo scenario e ottimizzazione">
            <div className="scenario-dock__head">
              <h2 className="scenario-dock__title">Riepilogo scenario</h2>
              <span className="scenario-dock__count">
                {selectedCountLabel(selected.size)} selezionati
              </span>
            </div>

            <Meter
              usedCents={selectedCostCents}
              budgetCents={budgetCents}
              label="Budget impiegato dai candidati"
              tone={meterTone}
            />

            <dl className="scenario-dock__figures">
              <div>
                <dt>Costo selezionato</dt>
                <dd>{formatEur(selectedCostCents)}</dd>
              </div>
              <div>
                <dt>Budget</dt>
                <dd>{formatEur(budgetCents)}</dd>
              </div>
              <div>
                <dt>Residuo</dt>
                <dd className={remainingCents < 0 ? 'text-crit' : undefined}>
                  {formatEur(remainingCents)}
                </dd>
              </div>
            </dl>

            <div className="scenario-dock__validation" role="status">
              {invalidBudget && (
                <p className="hint text-warn">Inserisci un budget maggiore di zero.</p>
              )}
              {noCandidates && (
                <p className="hint text-warn">Seleziona almeno un intervento candidato.</p>
              )}
              {overBudget && (
                <p className="hint text-warn">
                  Il costo selezionato supera il budget: il solver potrebbe non trovare un
                  portafoglio ammissibile.
                </p>
              )}
              {!invalidBudget && !noCandidates && !overBudget && (
                <p className="hint">Budget e selezione coerenti: pronti per l'ottimizzazione.</p>
              )}
            </div>

            <div className="scenario-dock__actions">
              <button
                type="button"
                className="btn btn--primary btn--lg"
                onClick={run}
                disabled={!canOptimize}
              >
                <Icon name="play" size={14} />
                Ottimizza portafoglio
              </button>
              {submitting && (
                <div className="optimizer-progress" role="status" aria-live="polite">
                  <p className="optimizer-progress__head">
                    <span aria-hidden="true">&gt;</span> solver al lavoro
                    <span className="optimizer-progress__elapsed">{optimizeSeconds}s</span>
                  </p>
                  <p className="optimizer-progress__meta">
                    {selected.size} candidati · budget {formatEur(budgetCents)} ·{' '}
                    {objectiveLabel(objective)}
                    {maxNumber !== '' ? ` · massimo ${maxNumber} interventi` : ''}
                  </p>
                  <ol className="optimizer-progress__phases">
                    {[
                      'lettura scenario e candidati',
                      'costruzione modello CP-SAT sul server',
                      'ricerca soluzione e prova di ottimalità',
                      'salvataggio snapshot e risultato'
                    ].map((phase, index) => (
                      <li
                        key={phase}
                        className={
                          index < optimizePhase
                            ? 'is-done'
                            : index === optimizePhase
                              ? 'is-current'
                              : 'is-pending'
                        }
                      >
                        [{index < optimizePhase ? 'ok' : index === optimizePhase ? '..' : ' '}] {phase}
                        {index === optimizePhase && (
                          <span className="optimizer-progress__cursor" aria-hidden="true" />
                        )}
                      </li>
                    ))}
                  </ol>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => optimizeAbortRef.current?.abort()}
                  >
                    Annulla attesa
                  </button>
                </div>
              )}
              <span className="hint">Il solver matematico resta l'autorità sul risultato.</span>
            </div>
          </section>
        </div>
      </div>
      <ContextMenu state={menu} onClose={() => setMenu(null)} />
    </div>
  );
}
