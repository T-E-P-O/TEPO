import { useEffect, useState } from 'react';
import { explainWithAi, fetchAiStatus, fetchRuns, proposeWithAi } from '../services/api';
import type {
  AiExplanation,
  AiStatus,
  Objective,
  OptimizationRun,
  ScenarioProposalDto,
  ScenarioProposalSource
} from '../types';
import { objectiveLabel, proposalSourceLabel, proposalSourceTone } from '../lib/labels';
import { formatDateTime, formatEur } from '../lib/format';
import { Badge, Expandable, Field, Notice, Panel } from './ui/primitives';
import { IconSwap } from './ui/Icon';

type Props = {
  // Tutti gli ID del catalogo corrente, usati per calcolare gli esclusi proposti.
  allOptionIds: string[];
  // Invocata quando l'utente accetta esplicitamente la proposta completa.
  onApply: (proposal: ScenarioProposalDto) => void;
  // Invocata con la lista di ID che l'AI propone di escludere (evidenziazione).
  onExcludedIdsChange: (ids: string[]) => void;
};

type BadgeTone = 'neutral' | 'info' | 'warn';

const QUICK_QUESTIONS = [
  'Spiegami questo portafoglio',
  'Perché questi interventi sono stati esclusi?',
  'Cosa succede con budget +20% o -20%?',
  'E se i costi salgono del 30%?'
];

function errorMessage(cause: unknown): string {
  if (cause instanceof Error && cause.message.trim().length > 0) return cause.message;
  return 'Errore sconosciuto.';
}

function statusTone(statusError: boolean, status: AiStatus | null): BadgeTone {
  if (statusError) return 'warn';
  if (status?.llmConfigured) return 'info';
  return 'neutral';
}

function sourceTone(source: ScenarioProposalSource): BadgeTone {
  const tone = proposalSourceTone(source);
  if (tone === 'warn') return 'warn';
  if (tone === 'info') return 'info';
  return 'neutral';
}

// L'assistente è un memo da rivedere, non una chat: non applica mai nulla da solo.
// Due lavori distinti: tradurre una richiesta in parametri, spiegare un risultato.
export default function AiAssistantPanel({ allOptionIds, onApply, onExcludedIdsChange }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [statusError, setStatusError] = useState(false);

  // Traduzione in parametri
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<ScenarioProposalDto | null>(null);
  const [fillBudgetEur, setFillBudgetEur] = useState('');
  const [fillObjective, setFillObjective] = useState<Objective | ''>('');

  // Spiegazione risultato
  const [runs, setRuns] = useState<OptimizationRun[]>([]);
  const [runsLoaded, setRunsLoaded] = useState(false);
  const [runId, setRunId] = useState('');
  const [question, setQuestion] = useState('');
  const [explaining, setExplaining] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);
  const [explanation, setExplanation] = useState<AiExplanation | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAiStatus()
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch(() => {
        if (!cancelled) setStatusError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!expanded || runsLoaded) return;
    let cancelled = false;
    fetchRuns()
      .then((next) => {
        if (cancelled) return;
        const sorted = [...next].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        setRuns(sorted);
        setRunId((current) => current || (sorted[0]?.runId ?? ''));
      })
      .catch(() => {
        if (!cancelled) setRuns([]);
      })
      .finally(() => {
        if (!cancelled) setRunsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [expanded, runsLoaded]);

  const statusLabel = (): string => {
    if (statusError) return 'Stato AI non disponibile';
    if (!status) return 'Verifica stato…';
    return status.llmConfigured ? 'LLM attivo' : 'Modalità locale';
  };

  const computeExcluded = (next: ScenarioProposalDto): string[] => {
    const kept = new Set(next.candidateOptionIds);
    return allOptionIds.filter((id) => !kept.has(id));
  };

  const submit = async () => {
    setError(null);
    setProposal(null);
    setFillBudgetEur('');
    setFillObjective('');
    onExcludedIdsChange([]);
    setLoading(true);
    try {
      const next = await proposeWithAi(text.trim());
      setProposal(next);
      onExcludedIdsChange(computeExcluded(next));
    } catch (cause: unknown) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  };

  const filledBudgetCents = (): number | null => {
    if (!proposal) return null;
    if (proposal.budgetCents !== null) return proposal.budgetCents;
    const eur = Number(fillBudgetEur.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(eur) && eur > 0 ? Math.round(eur * 100) : null;
  };

  const filledObjective = (): Objective | null =>
    proposal?.objective ?? (fillObjective === '' ? null : fillObjective);

  const proposalComplete = filledBudgetCents() !== null && filledObjective() !== null;

  const apply = () => {
    if (!proposal || !proposalComplete) return;
    onApply({
      ...proposal,
      budgetCents: filledBudgetCents(),
      objective: filledObjective()
    });
    onExcludedIdsChange([]);
    setProposal(null);
  };

  const reject = () => {
    onExcludedIdsChange([]);
    setProposal(null);
  };

  const ask = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!runId || !trimmed || explaining) return;
    setQuestion(trimmed);
    setExplainError(null);
    setExplanation(null);
    setExplaining(true);
    try {
      setExplanation(await explainWithAi(runId, trimmed));
    } catch (cause: unknown) {
      setExplainError(errorMessage(cause));
    } finally {
      setExplaining(false);
    }
  };

  const canSubmit = !loading && text.trim().length > 0;

  return (
    <Panel
      className="ai-memo"
      title="Assistente AI"
      subtitle="Due lavori distinti: tradurre una richiesta in parametri di scenario, oppure spiegare un risultato già calcolato. Nulla viene applicato senza il tuo consenso."
      actions={
        <>
          <Badge tone={statusTone(statusError, status)}>{statusLabel()}</Badge>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
            aria-controls="ai-memo-body"
          >
            <IconSwap name={expanded ? 'close' : 'plus'} size={13} />
            {expanded ? 'Chiudi' : 'Apri'}
          </button>
        </>
      }
    >
      <Expandable open={expanded} id="ai-memo-body">
        <div className="ai-memo__body">
          {status && status.notes.length > 0 && (
            <div className="ai-memo__notes">
              <span className="eyebrow">Note del provider</span>
              <ul>
                {status.notes.map((note, index) => (
                  <li key={index}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          <section aria-labelledby="ai-translate-title">
            <h3 id="ai-translate-title" className="ai-memo__section-title">
              Traduci in parametri
            </h3>
            <Field
              label="Descrivi lo scenario desiderato"
              htmlFor="ai-memo-input"
              help="L'assistente propone parametri di scenario. Se budget o obiettivo mancano nella richiesta, restano vuoti e te li chiede: nessun valore inventato. Il calcolo resta l'autorità sul risultato."
            >
              <textarea
                id="ai-memo-input"
                className="textarea"
                rows={3}
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="Descrivi lo scenario"
                disabled={loading}
              />
            </Field>

            <div className="ai-memo__actions">
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={submit}
                disabled={!canSubmit}
              >
                {loading ? 'Interrogazione in corso…' : "Chiedi all'assistente"}
              </button>
              <span className="hint">Nessuna modifica allo scenario senza un tuo consenso esplicito.</span>
            </div>

            {error && (
              <Notice tone="crit" role="alert">
                {error}
              </Notice>
            )}

            {proposal && (
              <article className="ai-proposal" aria-label="Proposta dell'assistente">
                <header className="ai-proposal__head">
                  <div>
                    <h3 className="ai-proposal__title">Proposta dell'assistente</h3>
                    <p className="hint">Rivedi i parametri: nulla è stato applicato.</p>
                  </div>
                  <Badge tone={sourceTone(proposal.source)} dot>
                    {proposalSourceLabel(proposal.source)}
                  </Badge>
                </header>

                <dl className="ai-proposal__facts">
                  <div className="ai-proposal__fact">
                    <dt>Budget proposto</dt>
                    <dd>
                      {proposal.budgetCents !== null
                        ? formatEur(proposal.budgetCents)
                        : 'Da indicare'}
                    </dd>
                  </div>
                  <div className="ai-proposal__fact">
                    <dt>Obiettivo</dt>
                    <dd>
                      {proposal.objective !== null
                        ? objectiveLabel(proposal.objective)
                        : 'Da indicare'}
                    </dd>
                  </div>
                  <div className="ai-proposal__fact">
                    <dt>Candidati proposti</dt>
                    <dd>
                      {proposal.candidateOptionIds.length}{' '}
                      <span className="tertiary">di {allOptionIds.length}</span>
                    </dd>
                  </div>
                </dl>

                {proposal.explanation && (
                  <p className="ai-proposal__explanation">
                    <strong>Motivazione:</strong> {proposal.explanation}
                  </p>
                )}

                {proposal.missingInformation.length > 0 && (
                  <div className="ai-proposal__section">
                    <h4>Informazioni mancanti</h4>
                    <ul>
                      {proposal.missingInformation.map((item, index) => (
                        <li key={index}>{item}</li>
                      ))}
                    </ul>
                    {proposal.budgetCents === null && (
                      <Field label="Budget massimo (€)" htmlFor="ai-fill-budget">
                        <input
                          id="ai-fill-budget"
                          className="input"
                          type="number"
                          min={1}
                          inputMode="numeric"
                          value={fillBudgetEur}
                          onChange={(event) => setFillBudgetEur(event.target.value)}
                          placeholder="Es. 250000"
                        />
                      </Field>
                    )}
                    {proposal.objective === null && (
                      <Field label="Obiettivo" htmlFor="ai-fill-objective">
                        <select
                          id="ai-fill-objective"
                          className="select"
                          value={fillObjective}
                          onChange={(event) =>
                            setFillObjective(event.target.value as Objective | '')
                          }
                        >
                          <option value="">Scegli l'obiettivo</option>
                          <option value="ENERGY_SAVING">Risparmio energetico</option>
                          <option value="ECONOMIC_SAVING">Risparmio economico</option>
                          <option value="CO2_REDUCTION">Riduzione CO₂</option>
                        </select>
                      </Field>
                    )}
                  </div>
                )}

                {proposal.warnings.length > 0 && (
                  <Notice tone="warn" title="Avvertenze" role="note">
                    <ul className="ai-proposal__list">
                      {proposal.warnings.map((warning, index) => (
                        <li key={index}>{warning}</li>
                      ))}
                    </ul>
                  </Notice>
                )}

                {proposal.requiresHumanReview && (
                  <Notice tone="info" role="note">
                    Richiede revisione umana. La proposta non viene applicata automaticamente.
                  </Notice>
                )}

                <div className="ai-proposal__actions">
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={apply}
                    disabled={!proposalComplete}
                  >
                    Applica allo scenario
                  </button>
                  <button type="button" className="btn btn--secondary btn--sm" onClick={reject}>
                    Rifiuta
                  </button>
                  {!proposalComplete && (
                    <span className="hint">
                      Completa i dati mancanti per poter applicare la proposta.
                    </span>
                  )}
                </div>
              </article>
            )}
          </section>

          <section aria-labelledby="ai-explain-title">
            <h3 id="ai-explain-title" className="ai-memo__section-title">
              Spiega un risultato
            </h3>
            <p className="hint">
              Le risposte citano solo i numeri salvati con il risultato scelto. Le stime su
              budget o costi diversi richiedono un nuovo calcolo e non sono risparmi garantiti.
            </p>
            {runsLoaded && runs.length === 0 ? (
              <Notice tone="info" role="note">
                Nessun risultato salvato: esegui prima un'ottimizzazione, poi torna qui per
                fartela spiegare.
              </Notice>
            ) : (
              <>
                <Field label="Risultato da spiegare" htmlFor="ai-explain-run">
                  <select
                    id="ai-explain-run"
                    className="select"
                    value={runId}
                    disabled={explaining || runs.length === 0}
                    onChange={(event) => {
                      setRunId(event.target.value);
                      setExplanation(null);
                    }}
                  >
                    {runs.map((run) => (
                      <option key={run.runId} value={run.runId}>
                        {formatDateTime(run.createdAt)} · budget {formatEur(run.budgetCents)} ·{' '}
                        {objectiveLabel(run.objective)}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="ai-memo__actions" role="group" aria-label="Domande frequenti">
                  {QUICK_QUESTIONS.map((quick) => (
                    <button
                      key={quick}
                      type="button"
                      className="btn btn--secondary btn--sm"
                      disabled={explaining || !runId}
                      onClick={() => ask(quick)}
                    >
                      {quick}
                    </button>
                  ))}
                </div>
                <Field label="Oppure fai una domanda" htmlFor="ai-explain-question">
                  <textarea
                    id="ai-explain-question"
                    className="textarea"
                    rows={2}
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    placeholder="Es. perché un intervento è rimasto fuori?"
                    disabled={explaining}
                  />
                </Field>
                <div className="ai-memo__actions">
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    disabled={explaining || !runId || question.trim().length === 0}
                    onClick={() => ask(question)}
                  >
                    {explaining ? 'Spiegazione in corso…' : 'Spiega il risultato'}
                  </button>
                </div>
              </>
            )}
            {explainError && (
              <Notice tone="crit" role="alert">
                {explainError}
              </Notice>
            )}
            {explanation && (
              <article className="ai-proposal" aria-label="Spiegazione del risultato">
                <header className="ai-proposal__head">
                  <h3 className="ai-proposal__title">Spiegazione</h3>
                  <Badge tone={sourceTone(explanation.source)} dot>
                    {proposalSourceLabel(explanation.source)}
                  </Badge>
                </header>
                <p className="ai-proposal__explanation">{explanation.answer}</p>
                {explanation.warnings.map((warning, index) => (
                  <Notice key={index} tone="warn" role="note">
                    {warning}
                  </Notice>
                ))}
                <Notice tone="info" role="note">
                  {explanation.dataNotice}
                </Notice>
              </article>
            )}
          </section>
        </div>
      </Expandable>
      {!expanded && (
        <p className="hint">
          Apri la nota per tradurre una richiesta in parametri o farti spiegare un risultato
          già calcolato.
        </p>
      )}
    </Panel>
  );
}
