import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { chatWithAi, fetchAiStatus, fetchInterventions, fetchRuns } from '../services/api';
import type {
  AiChatAnswer,
  AiStatus,
  Objective,
  OptimizationRun,
  ScenarioProposalDto,
  ScenarioProposalSource
} from '../types';
import { objectiveLabel, proposalSourceLabel, proposalSourceTone } from '../lib/labels';
import { formatDateTime, formatEur } from '../lib/format';
import { Badge, Field, Notice, PageHeader, Panel } from '../components/ui/primitives';
import '../styles/pages/ai-assistant.css';

type BadgeTone = 'neutral' | 'info' | 'warn';

type Message = {
  id: number;
  role: 'utente' | 'assistente';
  text: string;
  answer?: AiChatAnswer;
};

const SUGGESTIONS = [
  "Cos'è TEPO e a cosa serve?",
  'Budget 200.000 euro, massimizza il risparmio energetico',
  'Spiegami questo portafoglio'
];

// Fasi reali dell'elaborazione, in ordine: il testo spiega a che punto è
// la richiesta. Nessuna percentuale inventata.
const PHASES = [
  'lettura della richiesta',
  'instradamento intento',
  'elaborazione della risposta',
  'verifica di numeri e vincoli'
];

function errorMessage(cause: unknown): string {
  if (cause instanceof Error && cause.message.trim().length > 0) return cause.message;
  return 'Errore sconosciuto.';
}

function sourceTone(source: ScenarioProposalSource): BadgeTone {
  const tone = proposalSourceTone(source);
  if (tone === 'warn') return 'warn';
  if (tone === 'info') return 'info';
  return 'neutral';
}

// Stato di elaborazione stile terminale: righe di fase in monospace, fase
// corrente evidenziata, cursore a blocco. Con prefers-reduced-motion il
// cursore resta fermo (CSS) e restano solo le fasi testuali.
function AgentProgress() {
  const [phase, setPhase] = useState(0);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const phaseTimer = window.setInterval(
      () => setPhase((value) => Math.min(value + 1, PHASES.length - 1)),
      1100
    );
    const secondTimer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => {
      window.clearInterval(phaseTimer);
      window.clearInterval(secondTimer);
    };
  }, []);

  return (
    <div className="ai-agent-progress" role="status" aria-live="polite">
      <p className="ai-agent-progress__head">
        <span aria-hidden="true">&gt;</span> assistente al lavoro
        <span className="ai-agent-progress__elapsed">{seconds}s</span>
      </p>
      <ol className="ai-agent-progress__phases">
        {PHASES.map((label, index) => (
          <li
            key={label}
            className={
              index < phase
                ? 'is-done'
                : index === phase
                  ? 'is-current'
                  : 'is-pending'
            }
            aria-current={index === phase ? 'step' : undefined}
          >
            <span aria-hidden="true">{index < phase ? '[ok]' : index === phase ? '[..]' : '[  ]'}</span>{' '}
            {label}
            {index === phase && <span className="ai-agent-progress__cursor" aria-hidden="true" />}
          </li>
        ))}
      </ol>
    </div>
  );
}

// Sezione dedicata Assistente AI: chat unica con instradamento per intento.
// Saluti e domande generali: risposta conversazionale, nessuna scheda.
// Parametri: proposta da rivedere. Risultato: spiegazione da snapshot.
export default function AiAssistantPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runs, setRuns] = useState<OptimizationRun[]>([]);
  const [runId, setRunId] = useState('');
  const [optionCount, setOptionCount] = useState(0);
  const [fillBudgetEur, setFillBudgetEur] = useState('');
  const [fillObjective, setFillObjective] = useState<Objective | ''>('');
  const nextId = useRef(1);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAiStatus()
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch(() => {
        if (!cancelled) setStatusError(true);
      });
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
      });
    fetchInterventions()
      .then((next) => {
        if (!cancelled) setOptionCount(next.length);
      })
      .catch(() => {
        if (!cancelled) setOptionCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo?.({ top: logRef.current.scrollHeight });
  }, [messages, sending]);

  const statusLabel = statusError
    ? 'Stato AI non disponibile'
    : !status
      ? 'Verifica stato…'
      : status.llmConfigured
        ? `LLM attivo: ${status.provider ?? ''}`
        : 'Modalità locale';

  const send = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || sending) return;
    setError(null);
    setText('');
    setFillBudgetEur('');
    setFillObjective('');
    setMessages((current) => [
      ...current,
      { id: nextId.current++, role: 'utente', text: trimmed }
    ]);
    setSending(true);
    try {
      const answer = await chatWithAi(trimmed, runId || undefined);
      setMessages((current) => [
        ...current,
        { id: nextId.current++, role: 'assistente', text: answer.reply, answer }
      ]);
    } catch (cause: unknown) {
      setError(errorMessage(cause));
      setText(trimmed);
    } finally {
      setSending(false);
    }
  };

  const lastProposal = [...messages].reverse().find((m) => m.answer?.proposal)?.answer
    ?.proposal;

  const filledBudgetCents = (proposal: ScenarioProposalDto): number | null => {
    if (proposal.budgetCents !== null) return proposal.budgetCents;
    const eur = Number(fillBudgetEur.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(eur) && eur > 0 ? Math.round(eur * 100) : null;
  };

  const applyProposal = (proposal: ScenarioProposalDto) => {
    const budgetCents = filledBudgetCents(proposal);
    const objective = proposal.objective ?? (fillObjective === '' ? null : fillObjective);
    if (budgetCents === null || objective === null) return;
    navigate('/scenario', {
      state: { aiProposal: { ...proposal, budgetCents, objective } }
    });
  };

  return (
    <div className="page ai-assistant no-print">
      <PageHeader
        eyebrow="Sezione 10 · Assistente"
        title="Assistente AI"
        subtitle="Risponde a domande su TEPO, traduce richieste in parametri di scenario e spiega i risultati dai numeri salvati. Nulla viene applicato senza il tuo consenso. Provider e chiavi si gestiscono in Impostazioni AI."
        actions={
          <Badge tone={statusError ? 'warn' : status?.llmConfigured ? 'info' : 'neutral'} dot>
            {statusLabel}
          </Badge>
        }
      />

      <Panel
        title="Conversazione"
        index="01"
        subtitle="Formulate una domanda su TEPO, una richiesta di scenario o una richiesta di spiegazione dei risultati."
      >
        <div className="ai-chat">
          <div className="ai-chat__log" ref={logRef} aria-live="polite">
            {messages.length === 0 && !sending && (
              <p className="hint">
                Nessun messaggio ancora. Formulate una domanda o una richiesta di
                scenario: la scheda parametri compare solo quando chiedi parametri.
              </p>
            )}
            {messages.map((message) => (
              <article
                key={message.id}
                className={`ai-chat__message ai-chat__message--${message.role}`}
                aria-label={message.role === 'utente' ? 'Tuo messaggio' : "Risposta dell'assistente"}
              >
                <header className="ai-chat__message-head">
                  <strong>{message.role === 'utente' ? 'Tu' : 'Assistente'}</strong>
                  {message.answer && (
                    <Badge tone={sourceTone(message.answer.source)} dot>
                      {proposalSourceLabel(message.answer.source)}
                    </Badge>
                  )}
                </header>
                <p className="ai-chat__text">{message.text}</p>
                {!message.answer?.proposal &&
                  [...new Set(message.answer?.warnings ?? [])].map((warning, index) => (
                    <Notice key={index} tone="warn" role="note">
                      {warning}
                    </Notice>
                  ))}
                {message.answer?.explanation && (
                  <Notice tone="info" role="note">
                    {message.answer.explanation.dataNotice}
                  </Notice>
                )}
                {message.answer?.proposal && (
                  <ProposalCard
                    proposal={message.answer.proposal}
                    optionCount={optionCount}
                    fillBudgetEur={fillBudgetEur}
                    fillObjective={fillObjective}
                    onFillBudget={setFillBudgetEur}
                    onFillObjective={setFillObjective}
                    complete={
                      filledBudgetCents(message.answer.proposal) !== null &&
                      (message.answer.proposal.objective !== null || fillObjective !== '')
                    }
                    onApply={() => applyProposal(message.answer!.proposal!)}
                  />
                )}
              </article>
            ))}
            {sending && <AgentProgress />}
          </div>

          {error && (
            <Notice tone="crit" role="alert">
              {error}
            </Notice>
          )}

          <div className="ai-chat__suggestions" role="group" aria-label="Messaggi suggeriti">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={sending}
                onClick={() => send(suggestion)}
              >
                {suggestion}
              </button>
            ))}
          </div>

          <Field
            label="Risultato da spiegare"
            htmlFor="ai-chat-run"
            help={
              runs.length > 0
                ? 'Usato solo per le domande su un risultato: la spiegazione cita i numeri salvati con quel calcolo.'
                : "Nessun risultato salvato: esegui prima un'ottimizzazione da Scenario per le spiegazioni."
            }
          >
            <select
              id="ai-chat-run"
              className="select"
              value={runId}
              disabled={sending || runs.length === 0}
              onChange={(event) => setRunId(event.target.value)}
            >
              {runs.length === 0 && <option value="">Nessun risultato salvato</option>}
              {runs.map((run) => (
                <option key={run.runId} value={run.runId}>
                  {formatDateTime(run.createdAt)} · budget {formatEur(run.budgetCents)} ·{' '}
                  {objectiveLabel(run.objective)}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Messaggio" htmlFor="ai-chat-input">
            <textarea
              id="ai-chat-input"
              className="textarea"
              rows={3}
              value={text}
              disabled={sending}
              placeholder="Esempio: budget 200.000 euro, massimizza il risparmio energetico"
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  send(text);
                }
              }}
            />
          </Field>
          <div className="ai-chat__actions">
            <button
              type="button"
              className="btn btn--primary btn--sm"
              disabled={sending || text.trim().length === 0}
              onClick={() => send(text)}
            >
              {sending ? 'Elaborazione…' : 'Invia'}
            </button>
            <span className="hint">
              Invio con Enter. {lastProposal
                ? 'La proposta resta da rivedere: applicarla ti porta in Scenario.'
                : 'Nessuna modifica allo scenario senza un tuo consenso esplicito.'}{' '}
              <Link to="/ai-settings">Impostazioni AI</Link>
            </span>
          </div>
        </div>
      </Panel>
    </div>
  );
}

function ProposalCard({
  proposal,
  optionCount,
  fillBudgetEur,
  fillObjective,
  onFillBudget,
  onFillObjective,
  complete,
  onApply
}: {
  proposal: ScenarioProposalDto;
  optionCount: number;
  fillBudgetEur: string;
  fillObjective: Objective | '';
  onFillBudget: (value: string) => void;
  onFillObjective: (value: Objective | '') => void;
  complete: boolean;
  onApply: () => void;
}) {
  return (
    <article className="ai-proposal" aria-label="Proposta dell'assistente">
      <header className="ai-proposal__head">
        <div>
          <h3 className="ai-proposal__title">Proposta di parametri</h3>
          <p className="hint">Rivedi i parametri: nulla è stato applicato.</p>
        </div>
        <Badge tone={sourceTone(proposal.source)} dot>
          {proposalSourceLabel(proposal.source)}
        </Badge>
      </header>
      <dl className="ai-proposal__facts">
        <div className="ai-proposal__fact">
          <dt>Budget proposto</dt>
          <dd>{proposal.budgetCents !== null ? formatEur(proposal.budgetCents) : 'Da indicare'}</dd>
        </div>
        <div className="ai-proposal__fact">
          <dt>Obiettivo</dt>
          <dd>{proposal.objective !== null ? objectiveLabel(proposal.objective) : 'Da indicare'}</dd>
        </div>
        {proposal.maxNumber != null && (
          <div className="ai-proposal__fact">
            <dt>Massimo interventi</dt>
            <dd>{proposal.maxNumber}</dd>
          </div>
        )}
        {(proposal.includeOptionIds?.length ?? 0) > 0 && (
          <div className="ai-proposal__fact">
            <dt>Inclusi obbligatori</dt>
            <dd>{proposal.includeOptionIds!.join(', ')}</dd>
          </div>
        )}
        {(proposal.excludeOptionIds?.length ?? 0) > 0 && (
          <div className="ai-proposal__fact">
            <dt>Esclusi</dt>
            <dd>{proposal.excludeOptionIds!.length}</dd>
          </div>
        )}
        <div className="ai-proposal__fact">
          <dt>Candidati proposti</dt>
          <dd>
            {proposal.candidateOptionIds.length}
            {optionCount > 0 && <span className="tertiary"> di {optionCount}</span>}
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
                onChange={(event) => onFillBudget(event.target.value)}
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
                onChange={(event) => onFillObjective(event.target.value as Objective | '')}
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
            {[...new Set(proposal.warnings)].map((warning, index) => (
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
          onClick={onApply}
          disabled={!complete}
        >
          Applica in Scenario
        </button>
        {!complete && (
          <span className="hint">Completa i dati mancanti per poter applicare la proposta.</span>
        )}
      </div>
    </article>
  );
}
