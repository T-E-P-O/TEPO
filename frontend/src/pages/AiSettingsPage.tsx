import { useEffect, useState } from 'react';
import { Badge, Field, Notice, PageHeader, Panel, Spinner } from '../components/ui/primitives';
import { useToast } from '../components/ui/Toast';
import { Icon } from '../components/ui/Icon';
import {
  AI_MODELS_CURATED_AT,
  AI_MODELS_SOURCE,
  AI_PROVIDERS,
  CUSTOM_MODEL_VALUE,
  aiProvider
} from '../lib/aiProviders';
import { ConfirmDialog } from '../components/ui/ContextMenu';
import {
  activateAiConfig,
  fetchAiStatus,
  removeAiConfig,
  saveAiConfig,
  testAiConfig
} from '../services/api';
import type { AiConfigPayload, AiSavedConfig, AiStatus, AiTestResult } from '../types';
import '../styles/pages/ai-settings.css';

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

// Impostazioni AI: chiave write-only, token admin solo in memoria di pagina.
// Niente localStorage/sessionStorage per chiave o token.
export default function AiSettingsPage() {
  const toast = useToast();
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [provider, setProvider] = useState('openrouter');
  const [endpoint, setEndpoint] = useState(aiProvider('openrouter').endpoint);
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [removeKey, setRemoveKey] = useState(false);
  const [aggregateOnly, setAggregateOnly] = useState(true);
  const [adminToken, setAdminToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<AiTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activateOnSave, setActivateOnSave] = useState(true);
  const [customModel, setCustomModel] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<AiSavedConfig | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [showToken, setShowToken] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchAiStatus()
      .then((next) => {
        if (cancelled) return;
        setStatus(next);
        if (next.provider) {
          loadIntoForm(next.provider, next.endpoint, next.model, next.aggregateOnly);
        }
      })
      .catch((cause) => {
        if (!cancelled) setStatusError(errorMessage(cause, 'Stato AI non disponibile.'));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const preset = aiProvider(provider);
  const endpointEditable = provider === 'custom' || provider === 'ollama';
  const readOnly = status !== null && !status.adminWriteEnabled;
  const busy = saving || testing;
  const canSubmit = !busy && !readOnly && model.trim().length > 0 && adminToken.trim().length > 0;

  const loadIntoForm = (
    nextProvider: string,
    nextEndpoint: string | null,
    nextModel: string | null,
    nextAggregateOnly: boolean
  ) => {
    setProvider(nextProvider);
    setEndpoint(nextEndpoint ?? aiProvider(nextProvider).endpoint);
    setModel(nextModel ?? '');
    setCustomModel(
      !!nextModel && !aiProvider(nextProvider).modelSuggestions.includes(nextModel)
    );
    setAggregateOnly(nextAggregateOnly);
    setApiKey('');
    setRemoveKey(false);
    setTestResult(null);
  };

  const chooseProvider = (id: string) => {
    const saved = status?.savedConfigs?.find((config) => config.provider === id);
    if (saved) {
      loadIntoForm(saved.provider, saved.endpoint, saved.model, saved.aggregateOnly);
    } else {
      setProvider(id);
      setEndpoint(aiProvider(id).endpoint);
      setModel('');
      setCustomModel(false);
      setTestResult(null);
    }
  };

  const savedForProvider = status?.savedConfigs?.find(
    (config) => config.provider === provider
  );

  const payload = (): AiConfigPayload => {
    const body: AiConfigPayload = {
      provider,
      endpoint: endpoint.trim(),
      model: model.trim(),
      aggregateOnly,
      activate: activateOnSave
    };
    if (removeKey) body.apiKey = '';
    else if (apiKey.trim()) body.apiKey = apiKey.trim();
    return body;
  };

  const handleSave = async () => {
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      const next = await saveAiConfig(payload(), adminToken);
      setStatus(next);
      setApiKey('');
      setRemoveKey(false);
      toast.push({
        kind: 'ok',
        title: 'Impostazioni AI salvate',
        text: next.configSource === 'env'
          ? 'Salvate, ma la configurazione da ambiente ha precedenza e resta attiva.'
          : 'La nuova configurazione è attiva senza riavvio.'
      });
    } catch (cause) {
      const message = errorMessage(cause, 'Salvataggio non riuscito.');
      setError(message);
      toast.push({ kind: 'crit', title: 'Salvataggio non riuscito', text: message });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!canSubmit) return;
    setTesting(true);
    setError(null);
    setTestResult(null);
    try {
      const result = await testAiConfig(payload(), adminToken);
      setTestResult(result);
    } catch (cause) {
      setError(errorMessage(cause, 'Verifica connessione non riuscita.'));
    } finally {
      setTesting(false);
    }
  };

  const handleActivate = async (config: AiSavedConfig) => {
    if (!adminToken.trim() || busy || readOnly) return;
    setSaving(true);
    setError(null);
    try {
      const next = await activateAiConfig(config.provider, adminToken);
      setStatus(next);
      loadIntoForm(config.provider, config.endpoint, config.model, config.aggregateOnly);
      toast.push({
        kind: 'ok',
        title: 'Provider attivo aggiornato',
        text:
          next.configSource === 'env'
            ? 'La configurazione da ambiente ha precedenza e resta attiva.'
            : `${aiProvider(config.provider).label} è ora il provider attivo.`
      });
    } catch (cause) {
      setError(errorMessage(cause, 'Attivazione non riuscita.'));
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!pendingRemove || !adminToken.trim()) return;
    const config = pendingRemove;
    setPendingRemove(null);
    setSaving(true);
    setError(null);
    try {
      const next = await removeAiConfig(config.provider, adminToken);
      setStatus(next);
      toast.push({
        kind: 'ok',
        title: 'Configurazione rimossa',
        text: config.active
          ? 'Era il provider attivo: l\'assistente usa ora le regole locali.'
          : `Configurazione ${aiProvider(config.provider).label} rimossa.`
      });
    } catch (cause) {
      setError(errorMessage(cause, 'Rimozione non riuscita.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page ai-settings">
      <PageHeader
        eyebrow="Sezione 10 · Amministrazione"
        title="Impostazioni AI"
        subtitle="Più provider salvati, uno attivo alla volta. Le chiavi restano sul server, cifrate, e non vengono mai mostrate. Senza provider attivo l'assistente usa le regole locali."
        actions={
          <Badge tone={status?.llmConfigured ? 'info' : 'neutral'} dot>
            {statusError
              ? 'Stato non disponibile'
              : !status
                ? 'Verifica stato…'
                : status.llmConfigured
                  ? `LLM attivo: ${aiProvider(status.provider).label}`
                  : 'Modalità locale'}
          </Badge>
        }
      />

      {statusError && (
        <Notice tone="crit" title="Stato AI non disponibile" role="alert">
          {statusError}
        </Notice>
      )}
      {readOnly && (
        <Notice tone="warn" title="Sola lettura" role="note">
          Token amministratore non configurato sul server: la demo pubblica non è modificabile.
          Un amministratore deve impostare TEPO_ADMIN_TOKEN lato server.
        </Notice>
      )}
      {status?.configSource === 'env' && (
        <Notice tone="warn" title="Configurazione da ambiente attiva" role="note">
          Le variabili d'ambiente del server hanno precedenza: quanto salvi qui vale solo dopo
          la loro rimozione e un riavvio.
        </Notice>
      )}
      {status && !status.masterKeyConfigured && (
        <Notice tone="warn" title="Master key assente" role="note">
          Per salvare una chiave API da questa pagina il server deve avere TEPO_AI_MASTER_KEY
          impostata lato server. Senza, il salvataggio della chiave viene rifiutato.
        </Notice>
      )}
      {error && (
        <Notice tone="crit" title="Operazione non riuscita" role="alert">
          {error}
        </Notice>
      )}
      {testResult && (
        <Notice
          tone={testResult.ok ? 'ok' : 'crit'}
          title={testResult.ok ? 'Connessione riuscita' : 'Connessione non riuscita'}
          role={testResult.ok ? 'status' : 'alert'}
        >
          {testResult.message}
        </Notice>
      )}

      <Panel
        title="Stato corrente"
        index="01"
        subtitle="Solo stato: la chiave non è leggibile da nessuna API."
      >
        {status ? (
          <dl className="ai-settings__facts">
            <div>
              <dt>Provider</dt>
              <dd>{status.provider ? aiProvider(status.provider).label : 'Nessuno'}</dd>
            </div>
            <div>
              <dt>Modello</dt>
              <dd>{status.model ?? '—'}</dd>
            </div>
            <div>
              <dt>Chiave API</dt>
              <dd>
                {status.keyConfigured
                  ? `Configurata${status.keyLast4 ? ` (••••${status.keyLast4})` : ''}`
                  : 'Non configurata'}
              </dd>
            </div>
            <div>
              <dt>Sorgente</dt>
              <dd>
                {status.configSource === 'env'
                  ? 'Variabili d\'ambiente'
                  : status.configSource === 'db'
                    ? 'Salvata da UI'
                    : 'Nessuna'}
              </dd>
            </div>
            <div>
              <dt>Dati verso il provider</dt>
              <dd>{status.aggregateOnly ? 'Solo mascherati e aggregati' : 'Non aggregati'}</dd>
            </div>
          </dl>
        ) : (
          <p className="hint">Caricamento dello stato…</p>
        )}
        {status && status.notes.length > 0 && (
          <ul className="ai-settings__notes">
            {status.notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Provider salvati"
        index="02"
        subtitle="Una configurazione per provider, una sola attiva. Attiva o rimuovi con una azione: serve il token amministratore qui sotto."
      >
        {status?.savedConfigs && status.savedConfigs.length > 0 ? (
          <ul className="ai-settings__saved">
            {status.savedConfigs.map((config) => (
              <li key={config.provider} className="ai-settings__saved-item">
                <div>
                  <strong>{aiProvider(config.provider).label}</strong>
                  {config.active && <Badge tone="info" dot>Attivo</Badge>}
                  <span className="hint">
                    {' '}
                    {config.model} · chiave{' '}
                    {config.keyConfigured
                      ? `configurata${config.keyLast4 ? ` (••••${config.keyLast4})` : ''}`
                      : 'non configurata'}
                  </span>
                </div>
                <div className="ai-settings__saved-actions">
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={busy || readOnly}
                    onClick={() =>
                      loadIntoForm(
                        config.provider,
                        config.endpoint,
                        config.model,
                        config.aggregateOnly
                      )
                    }
                  >
                    Modifica
                  </button>
                  {!config.active && (
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={busy || readOnly || adminToken.trim().length === 0}
                      onClick={() => handleActivate(config)}
                    >
                      Attiva
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn--danger btn--sm"
                    disabled={busy || readOnly || adminToken.trim().length === 0}
                    onClick={() => setPendingRemove(config)}
                  >
                    Rimuovi
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">
            Nessuna configurazione salvata: compila il modulo qui sotto per aggiungerne una.
          </p>
        )}
        {status?.savedConfigs && status.savedConfigs.length > 0 && adminToken.trim().length === 0 && (
          <p className="hint">Inserisci il token amministratore nel modulo per attivare o rimuovere.</p>
        )}
      </Panel>

      <Panel
        title="Configurazione provider"
        index="03"
        subtitle="Le proposte AI richiedono sempre approvazione umana; il solver resta l'autorità sul risultato."
      >
        <div className="ai-settings__form">
          <Field label="Provider" htmlFor="ai-provider">
            <select
              id="ai-provider"
              className="select"
              value={provider}
              disabled={busy || readOnly}
              onChange={(event) => chooseProvider(event.target.value)}
            >
              {AI_PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>

          <Field
            label="Endpoint base"
            htmlFor="ai-endpoint"
            help={
              endpointEditable
                ? provider === 'ollama'
                  ? 'Solo localhost: con Ollama nessun dato lascia il server.'
                  : 'Solo https verso host pubblici; il server rifiuta indirizzi interni.'
                : 'Endpoint del preset, bloccato lato server.'
            }
          >
            <input
              id="ai-endpoint"
              className="input"
              type="url"
              value={endpoint}
              readOnly={!endpointEditable}
              disabled={busy || readOnly}
              spellCheck={false}
              onChange={(event) => setEndpoint(event.target.value)}
            />
          </Field>

          <Field
            label="Modello"
            htmlFor="ai-model"
            help={`Lista curata (${AI_MODELS_SOURCE}), verificata il ${AI_MODELS_CURATED_AT}. Se il modello non c'è, scegli "Altro / personalizzato".`}
          >
            <select
              id="ai-model"
              className="select"
              value={customModel ? CUSTOM_MODEL_VALUE : model}
              disabled={busy || readOnly}
              onChange={(event) => {
                if (event.target.value === CUSTOM_MODEL_VALUE) {
                  setCustomModel(true);
                  setModel('');
                } else {
                  setCustomModel(false);
                  setModel(event.target.value);
                }
              }}
            >
              <option value="">Scegli un modello</option>
              {preset.modelSuggestions.map((suggestion) => (
                <option key={suggestion} value={suggestion}>
                  {suggestion}
                </option>
              ))}
              <option value={CUSTOM_MODEL_VALUE}>Altro / personalizzato</option>
            </select>
          </Field>
          {customModel && (
            <Field
              label="Modello personalizzato"
              htmlFor="ai-model-custom"
              help="Nome esatto del modello sul provider scelto, da verificare nella sua documentazione."
            >
              <input
                id="ai-model-custom"
                className="input"
                type="text"
                value={model}
                disabled={busy || readOnly}
                spellCheck={false}
                autoComplete="off"
                placeholder="Nome del modello"
                onChange={(event) => setModel(event.target.value)}
              />
            </Field>
          )}

          <Field
            label="Chiave API"
            htmlFor="ai-api-key"
            help={
              savedForProvider?.keyConfigured
                ? `Chiave già salvata per ${preset.label} (••••${savedForProvider.keyLast4 ?? ''}): lascia vuoto per non modificarla. Non viene mai mostrata né salvata nel browser.`
                : 'Campo write-only: viaggia solo verso il server e viene salvata cifrata. Mai nel browser.'
            }
          >
            <span className="ai-settings__secret">
            <input
              id="ai-api-key"
              className="input"
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              disabled={busy || readOnly || removeKey}
              autoComplete="new-password"
              placeholder={preset.keyRequired ? 'Incolla la chiave API' : 'Opzionale per questo provider'}
              onChange={(event) => setApiKey(event.target.value)}
            />
            <button
              type="button"
              className="ai-settings__reveal"
              aria-label={showKey ? 'Nascondi chiave API' : 'Mostra chiave API'}
              aria-pressed={showKey}
              disabled={busy || readOnly || removeKey}
              onClick={() => setShowKey((value) => !value)}
            >
              <Icon name={showKey ? 'eye-off' : 'eye'} size={15} />
            </button>
            </span>
          </Field>
          {preset.keyUrl && (
            <p className="hint">
              <a href={preset.keyUrl} target="_blank" rel="noreferrer">
                Ottieni una chiave {preset.label}
              </a>
            </p>
          )}
          {savedForProvider?.keyConfigured && (
            <label className="ai-settings__check">
              <input
                type="checkbox"
                checked={removeKey}
                disabled={busy || readOnly}
                onChange={(event) => setRemoveKey(event.target.checked)}
              />
              Rimuovi la chiave salvata al salvataggio
            </label>
          )}

          <label className="ai-settings__check">
            <input
              type="checkbox"
              checked={activateOnSave}
              disabled={busy || readOnly}
              onChange={(event) => setActivateOnSave(event.target.checked)}
            />
            Rendi questo il provider attivo dopo il salvataggio
          </label>

          <label className="ai-settings__check">
            <input
              type="checkbox"
              checked={aggregateOnly}
              disabled={busy || readOnly}
              onChange={(event) => setAggregateOnly(event.target.checked)}
            />
            Solo dati aggregati e mascherati verso il provider (consigliato)
          </label>
          {!aggregateOnly && (
            <Notice tone="warn" title="Invio non aggregato" role="note">
              Con questa opzione disattivata gli ID reali di edifici e interventi vengono
              inviati al provider scelto. Nomi e indirizzi non vengono mai inviati.
            </Notice>
          )}
          <p className="hint">
            {provider === 'ollama'
              ? 'Con Ollama locale nessun dato lascia il server.'
              : 'Con un provider cloud i dati mascherati e il testo libero dell\'operatore vanno al provider selezionato.'}
          </p>

          <Field
            label="Token amministratore"
            htmlFor="ai-admin-token"
            help="Richiesto per salvare e verificare. Resta solo in memoria di questa pagina: non viene salvato nel browser."
          >
            <span className="ai-settings__secret">
            <input
              id="ai-admin-token"
              className="input"
              type={showToken ? 'text' : 'password'}
              value={adminToken}
              disabled={busy || readOnly}
              autoComplete="off"
              placeholder="Token amministratore"
              onChange={(event) => setAdminToken(event.target.value)}
            />
            <button
              type="button"
              className="ai-settings__reveal"
              aria-label={showToken ? 'Nascondi token amministratore' : 'Mostra token amministratore'}
              aria-pressed={showToken}
              disabled={busy || readOnly}
              onClick={() => setShowToken((value) => !value)}
            >
              <Icon name={showToken ? 'eye-off' : 'eye'} size={15} />
            </button>
            </span>
          </Field>

          <div className="ai-settings__actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleSave}
              disabled={!canSubmit}
            >
              {saving ? <Spinner label="Salvataggio in corso" /> : 'Salva impostazioni'}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={handleTest}
              disabled={!canSubmit}
            >
              {testing ? <Spinner label="Verifica in corso" /> : 'Verifica connessione'}
            </button>
            <span className="hint">
              {readOnly
                ? 'Sola lettura finché il token amministratore non è configurato sul server.'
                : 'Servono modello e token amministratore; la verifica non salva nulla.'}
            </span>
          </div>
        </div>
      </Panel>

      {pendingRemove && (
        <ConfirmDialog
          title={`Rimuovere la configurazione ${aiProvider(pendingRemove.provider).label}?`}
          confirmLabel="Rimuovi configurazione"
          onConfirm={handleRemove}
          onCancel={() => setPendingRemove(null)}
        >
          <p>
            Modello {pendingRemove.model} e chiave salvata verranno eliminati dal server.
            {pendingRemove.active
              ? ' È il provider attivo: l\'assistente passerà alle regole locali.'
              : ' Le altre configurazioni non vengono toccate.'}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
