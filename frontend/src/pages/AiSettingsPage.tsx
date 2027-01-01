import { useEffect, useRef, useState } from 'react';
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
  // null = nuova configurazione; altrimenti id di quella in modifica.
  // Più configurazioni possono avere lo stesso provider (chiavi diverse).
  const [editingId, setEditingId] = useState<number | null>(null);
  const [label, setLabel] = useState('');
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
  const tokenInputRef = useRef<HTMLInputElement>(null);
  const labelInputRef = useRef<HTMLInputElement>(null);

  // Le azioni protette non sono mai pulsanti morti: senza token restano
  // cliccabili, portano il focus sul campo token (sopra l'elenco) e
  // spiegano cosa manca.
  const requireToken = (action: string): boolean => {
    if (adminToken.trim().length > 0) return true;
    setError(`Inserisci il token amministratore qui sopra per ${action}.`);
    tokenInputRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    tokenInputRef.current?.focus({ preventScroll: true });
    return false;
  };

  useEffect(() => {
    let cancelled = false;
    fetchAiStatus()
      .then((next) => {
        if (cancelled) return;
        setStatus(next);
        const active = next.savedConfigs?.find((config) => config.active);
        if (active) {
          loadConfigIntoForm(active);
        } else if (next.provider) {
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

  // Scegliere un provider prepara una NUOVA configurazione: quelle già
  // salvate (anche dello stesso provider) non vengono sovrascritte.
  // Per modificarne una si usa "Modifica" nell'elenco.
  const chooseProvider = (id: string) => {
    setEditingId(null);
    setLabel('');
    setProvider(id);
    setEndpoint(aiProvider(id).endpoint);
    setModel('');
    setCustomModel(false);
    setApiKey('');
    setRemoveKey(false);
    setTestResult(null);
  };

  const loadConfigIntoForm = (config: AiSavedConfig) => {
    setEditingId(config.id);
    setLabel(config.label);
    loadIntoForm(config.provider, config.endpoint, config.model, config.aggregateOnly);
  };

  // "Modifica" dall'elenco: carica la configurazione nel modulo qui sotto
  // e ci porta sopra con focus sull'etichetta. Senza scorrimento il clic
  // sembrava morto: il modulo è fuori schermo e nulla cambiava in vista
  // (per la configurazione attiva, già caricata, non cambiava proprio nulla).
  // Non richiede token: è una lettura; il token serve per salvare.
  const editConfig = (config: AiSavedConfig) => {
    loadConfigIntoForm(config);
    setError(null);
    document.getElementById('ai-config-form')?.scrollIntoView?.({
      behavior: 'smooth',
      block: 'start'
    });
    labelInputRef.current?.focus({ preventScroll: true });
    toast.push({
      kind: 'ok',
      title: `Modifica «${config.label}»`,
      text: config.keyConfigured
        ? `Modulo caricato qui sotto. Chiave salvata ••••${config.keyLast4 ?? ''}: lasciala vuota per non cambiarla.`
        : 'Modulo caricato qui sotto.'
    });
  };

  const startNewConfig = () => {
    setEditingId(null);
    setLabel('');
    setApiKey('');
    setRemoveKey(false);
    setTestResult(null);
    setError(null);
  };

  const editingConfig = status?.savedConfigs?.find(
    (config) => config.id === editingId
  );

  const payload = (): AiConfigPayload => {
    const body: AiConfigPayload = {
      ...(editingId !== null ? { id: editingId } : {}),
      provider,
      label: label.trim(),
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
    if (busy || readOnly) return;
    if (!requireToken('salvare la configurazione')) return;
    if (model.trim().length === 0) {
      setError('Scegli un modello prima di salvare.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const next = await saveAiConfig(payload(), adminToken);
      setStatus(next);
      setApiKey('');
      setRemoveKey(false);
      // Il modulo resta sulla configurazione appena salvata: un secondo
      // salvataggio la modifica invece di crearne una duplicata.
      const saved = next.savedConfigs?.find(
        (config) =>
          config.provider === provider &&
          config.model === model.trim() &&
          (label.trim() === '' || config.label === label.trim())
      );
      if (saved) {
        setEditingId(saved.id);
        setLabel(saved.label);
      }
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
    if (busy || readOnly) return;
    if (!requireToken('verificare la connessione')) return;
    if (model.trim().length === 0) {
      setError('Scegli un modello prima di verificare la connessione.');
      return;
    }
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
    if (busy || readOnly) return;
    if (!requireToken(`attivare «${config.label}»`)) return;
    setSaving(true);
    setError(null);
    try {
      const next = await activateAiConfig(config.id, adminToken);
      setStatus(next);
      loadConfigIntoForm(config);
      toast.push({
        kind: 'ok',
        title: 'Configurazione attiva aggiornata',
        text:
          next.configSource === 'env'
            ? 'La configurazione da ambiente ha precedenza e resta attiva.'
            : `«${config.label}» (${aiProvider(config.provider).label}) è ora la configurazione attiva.`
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
      const next = await removeAiConfig(config.id, adminToken);
      setStatus(next);
      if (editingId === config.id) startNewConfig();
      toast.push({
        kind: 'ok',
        title: 'Configurazione rimossa',
        text: config.active
          ? 'Era la configurazione attiva: l\'assistente usa ora le regole locali.'
          : `Configurazione «${config.label}» rimossa; le altre restano salvate.`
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
        eyebrow="Sezione 11 · Amministrazione"
        title="Impostazioni AI"
        subtitle="Più configurazioni salvate, anche con chiavi diverse dello stesso provider, una attiva alla volta. Le chiavi restano sul server, cifrate, e non vengono mai mostrate. Senza configurazione attiva l'assistente usa le regole locali."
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
        title="Configurazioni salvate"
        index="02"
        subtitle="Anche più chiavi dello stesso provider, distinguibili per etichetta, modello e ultime 4 cifre. Una sola attiva: per attivare o rimuovere serve il token amministratore qui sotto, sopra l'elenco."
      >
        <div className="ai-settings__form ai-settings__token">
          <Field
            label="Token amministratore"
            htmlFor="ai-admin-token"
            help="Richiesto per attivare, rimuovere, salvare e verificare: sta sopra l'elenco così il motivo è visibile accanto alle azioni. Resta solo in memoria di questa pagina: non viene salvato nel browser."
          >
            <span className="ai-settings__secret">
            <input
              ref={tokenInputRef}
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

        </div>
        {status?.savedConfigs && status.savedConfigs.length > 0 && adminToken.trim().length === 0 && !readOnly && (
          <p className="hint" id="ai-token-hint">
            Attiva e Rimuovi richiedono il token amministratore: inseriscilo nel campo
            qui sopra, oppure premi un pulsante per andarci direttamente.
          </p>
        )}
        {status?.savedConfigs && status.savedConfigs.length > 0 ? (
          <ul className="ai-settings__saved">
            {status.savedConfigs.map((config) => (
              <li key={config.id} className="ai-settings__saved-item">
                <div>
                  <strong>{config.label}</strong>
                  {config.active && <Badge tone="info" dot>Attiva</Badge>}
                  <span className="hint">
                    {' '}
                    {aiProvider(config.provider).label} · {config.model} · chiave{' '}
                    {config.keyConfigured
                      ? `configurata${config.keyLast4 ? ` (••••${config.keyLast4})` : ''}`
                      : 'non configurata'}
                  </span>
                </div>
                <div className="ai-settings__saved-actions">
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={busy}
                    onClick={() => editConfig(config)}
                  >
                    Modifica
                  </button>
                  {!config.active && (
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={busy || readOnly}
                      aria-describedby={
                        adminToken.trim().length === 0 ? 'ai-token-hint' : undefined
                      }
                      onClick={() => handleActivate(config)}
                    >
                      Attiva
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn--danger btn--sm"
                    disabled={busy || readOnly}
                    aria-describedby={
                      adminToken.trim().length === 0 ? 'ai-token-hint' : undefined
                    }
                    onClick={() => {
                      if (requireToken(`rimuovere «${config.label}»`)) {
                        setPendingRemove(config);
                      }
                    }}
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
      </Panel>

      <Panel
        id="ai-config-form"
        title={editingConfig ? `Modifica «${editingConfig.label}»` : 'Nuova configurazione'}
        index="03"
        subtitle="Le proposte AI richiedono sempre approvazione umana; il solver resta l'autorità sul risultato. Aggiungere un'altra chiave dello stesso provider non sovrascrive quelle salvate: viene rifiutata solo una chiave identica a una già presente."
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
            label="Etichetta"
            htmlFor="ai-label"
            help="Nome libero per distinguere più chiavi dello stesso provider, ad esempio «Principale» e «Riserva». Vuota: viene generata da provider e ultime 4 cifre."
          >
            <input
              ref={labelInputRef}
              id="ai-label"
              className="input"
              type="text"
              value={label}
              maxLength={80}
              disabled={busy || readOnly}
              autoComplete="off"
              placeholder="Ad esempio: Principale"
              onChange={(event) => setLabel(event.target.value)}
            />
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
              editingConfig?.keyConfigured
                ? `Chiave già salvata per «${editingConfig.label}» (••••${editingConfig.keyLast4 ?? ''}): lascia vuoto per non modificarla. Non viene mai mostrata né salvata nel browser.`
                : 'Campo write-only: viaggia solo verso il server e viene salvata cifrata. Mai nel browser. Una chiave diversa da quelle già salvate si aggiunge senza sovrascriverle.'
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
          {editingConfig?.keyConfigured && (
            <label className="ai-settings__check">
              <input
                type="checkbox"
                checked={removeKey}
                disabled={busy || readOnly}
                onChange={(event) => setRemoveKey(event.target.checked)}
              />
              Rimuovi la chiave di questa configurazione al salvataggio
            </label>
          )}

          <label className="ai-settings__check">
            <input
              type="checkbox"
              checked={activateOnSave}
              disabled={busy || readOnly}
              onChange={(event) => setActivateOnSave(event.target.checked)}
            />
            Rendi questa la configurazione attiva dopo il salvataggio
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

          <div className="ai-settings__actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleSave}
              disabled={busy || readOnly}
            >
              {saving ? <Spinner label="Salvataggio in corso" /> : 'Salva impostazioni'}
            </button>
            {editingConfig && (
              <button
                type="button"
                className="btn btn--secondary"
                onClick={startNewConfig}
                disabled={busy || readOnly}
              >
                Nuova configurazione
              </button>
            )}
            <button
              type="button"
              className="btn btn--secondary"
              onClick={handleTest}
              disabled={busy || readOnly}
            >
              {testing ? <Spinner label="Verifica in corso" /> : 'Verifica connessione'}
            </button>
            <span className="hint">
              {readOnly
                ? 'Sola lettura finché il token amministratore non è configurato sul server.'
                : adminToken.trim().length === 0
                  ? 'Manca il token amministratore (campo sopra l\'elenco): premi Salva per andarci direttamente. La verifica non salva nulla.'
                  : model.trim().length === 0
                    ? 'Scegli un modello per salvare o verificare; la verifica non salva nulla.'
                    : 'La verifica non salva nulla.'}
            </span>
          </div>
        </div>
      </Panel>

      {pendingRemove && (
        <ConfirmDialog
          title={`Rimuovere la configurazione «${pendingRemove.label}»?`}
          confirmLabel="Rimuovi configurazione"
          onConfirm={handleRemove}
          onCancel={() => setPendingRemove(null)}
        >
          <p>
            {aiProvider(pendingRemove.provider).label}, modello {pendingRemove.model}
            {pendingRemove.keyLast4 ? `, chiave ••••${pendingRemove.keyLast4}` : ''}: verrà
            eliminata solo questa configurazione.
            {pendingRemove.active
              ? ' È quella attiva: l\'assistente passerà alle regole locali.'
              : ' Le altre configurazioni, anche dello stesso provider, non vengono toccate.'}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
