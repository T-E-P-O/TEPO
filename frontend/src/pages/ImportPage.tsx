import { useCallback, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { Icon, IconSwap } from '../components/ui/Icon';
import {
  Field,
  Notice,
  PageHeader,
  Panel,
  Spinner,
  Stat,
  StatGrid
} from '../components/ui/primitives';
import { useToast } from '../components/ui/Toast';
import {
  activateImportDataset,
  commitImport,
  deleteImportDataset,
  fetchImportDatasets,
  validateImport
} from '../services/api';
import type { ImportDataset, ImportDatasetState, ImportPreview, ImportResult } from '../types';
import '../styles/pages/import.css';

const REQUIRED_HEADER =
  'id,name,address,municipality,latitude,longitude,buildingType,surfaceM2';

const EXAMPLE_CSV = `${REQUIRED_HEADER}
BLD-101,Scuola nuova 1,Via Roma 5,Trento,46.0683,11.1206,Scuola,2200
BLD-102,Ufficio nuovo 2,Piazza Duomo 2,Trento,46.0676,11.1214,Ufficio,1600`;

const STEPS = [
  { number: '01', label: 'Contenuto', hint: 'Incolla o carica il CSV.' },
  { number: '02', label: 'Validazione', hint: 'Controlla le righe prima di scrivere.' },
  { number: '03', label: 'Import', hint: 'Scrittura e riconciliazione degli scarti.' }
] as const;

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

function datasetDate(value: string | null): string {
  if (!value) return 'Sempre disponibile';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function provenanceLabel(dataset: ImportDataset): string {
  if (dataset.id === 'demo') return 'Dati sintetici (demo)';
  return dataset.synthetic ? 'Dati sintetici' : 'Dati reali autorizzati';
}

export default function ImportPage() {
  const toast = useToast();
  const [content, setContent] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [dragging, setDragging] = useState(false);
  // Token solo in memoria di pagina, mai in storage del browser.
  const [adminToken, setAdminToken] = useState('');
  const [copiedHeader, setCopiedHeader] = useState(false);
  const [datasetName, setDatasetName] = useState('');
  const [provenance, setProvenance] = useState<'SYNTHETIC' | 'REAL'>('SYNTHETIC');
  const [publicationAuthorized, setPublicationAuthorized] = useState(false);
  const [datasetState, setDatasetState] = useState<ImportDatasetState | null>(null);
  const [datasetsLoading, setDatasetsLoading] = useState(false);
  const [datasetsError, setDatasetsError] = useState<string | null>(null);
  const [busyDatasetId, setBusyDatasetId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const trimmed = content.trim();
  const currentStep = result ? 3 : preview ? 2 : 1;
  const canValidate = trimmed.length > 0 && !validating && !committing;
  const canCommit =
    preview !== null &&
    preview.valid > 0 &&
    !validating &&
    !committing &&
    result === null &&
    (provenance !== 'REAL' || publicationAuthorized);
  const activeDataset = datasetState?.datasets.find((dataset) => dataset.active) ?? null;
  const invalidRows = preview ? preview.rows.filter((row) => row.errors.length > 0) : [];
  const skippedDetails = result?.skippedDetails ?? [];
  const reconciliationMismatch =
    result !== null && result.skipped > 0 && skippedDetails.length !== result.skipped;

  const clearOutcome = () => {
    setPreview(null);
    setResult(null);
    setError(null);
  };

  const refreshDatasets = useCallback(async (token: string) => {
    setDatasetsLoading(true);
    try {
      const next = await fetchImportDatasets(token);
      setDatasetState(next);
      setDatasetsError(null);
    } catch (cause) {
      setDatasetsError(
        errorMessage(cause, 'Import salvati non caricati: serve il token amministratore.')
      );
    } finally {
      setDatasetsLoading(false);
    }
  }, []);

  const handleActivateDataset = async (id: string) => {
    if (busyDatasetId || datasetState?.activeDatasetId === id) return;
    setBusyDatasetId(id);
    setError(null);
    try {
      const next = await activateImportDataset(id, adminToken);
      setDatasetState(next);
      setDatasetsError(null);
      setConfirmDeleteId(null);
      toast.push({
        kind: 'ok',
        title: id === 'demo' ? 'Dataset demo attivo' : 'Dataset attivato',
        text:
          id === 'demo'
            ? 'Catalogo tornato al dataset demo con dati sintetici.'
            : 'Il catalogo usa ora gli edifici di questo import.'
      });
    } catch (cause) {
      const message = errorMessage(cause, 'Attivazione non riuscita.');
      setError(message);
      toast.push({ kind: 'crit', title: 'Attivazione non riuscita', text: message });
    } finally {
      setBusyDatasetId(null);
    }
  };

  const handleDeleteDataset = async (dataset: ImportDataset) => {
    if (busyDatasetId) return;
    setBusyDatasetId(dataset.id);
    setError(null);
    try {
      const next = await deleteImportDataset(dataset.id, adminToken);
      setDatasetState(next);
      setDatasetsError(null);
      setConfirmDeleteId(null);
      toast.push({
        kind: 'ok',
        title: 'Import rimosso',
        text: dataset.active
          ? `${dataset.name} rimosso: catalogo tornato al dataset demo sintetico.`
          : `${dataset.name} rimosso dagli import salvati.`
      });
    } catch (cause) {
      const message = errorMessage(cause, 'Rimozione non riuscita.');
      setError(message);
      toast.push({ kind: 'crit', title: 'Rimozione non riuscita', text: message });
    } finally {
      setBusyDatasetId(null);
    }
  };

  const loadExample = () => {
    setContent(EXAMPLE_CSV);
    setDatasetName('Esempio sintetico');
    setProvenance('SYNTHETIC');
    setPublicationAuthorized(false);
    clearOutcome();
  };

  const handleContentChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setContent(event.target.value);
    clearOutcome();
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setContent(text);
      clearOutcome();
      toast.push({
        kind: 'info',
        title: 'File caricato',
        text: `${file.name} è pronto per la validazione.`
      });
    };
    reader.onerror = () => {
      setError('Impossibile leggere il file selezionato.');
      toast.push({ kind: 'crit', title: 'Lettura non riuscita', text: 'Impossibile leggere il file.' });
    };
    reader.readAsText(file);
  };

  const handleValidate = async () => {
    if (!canValidate) return;
    setValidating(true);
    setError(null);
    setResult(null);
    try {
      const next = await validateImport(content, adminToken);
      setPreview(next);
      if (next.invalid > 0) {
        toast.push({
          kind: 'warn',
          title: 'Validazione completata con errori',
          text: `${next.valid} righe valide, ${next.invalid} da correggere.`
        });
      } else {
        toast.push({
          kind: 'ok',
          title: 'Validazione completata',
          text: `${next.valid} righe valide, nessun errore.`
        });
      }
    } catch (cause) {
      const message = errorMessage(cause, 'Errore sconosciuto durante la validazione.');
      setError(message);
      toast.push({ kind: 'crit', title: 'Validazione non riuscita', text: message });
    } finally {
      setValidating(false);
    }
  };

  const handleCommit = async () => {
    if (!canCommit) return;
    setCommitting(true);
    setError(null);
    try {
      const next = await commitImport(content, adminToken, {
        name: datasetName.trim() || undefined,
        provenance,
        publicationAuthorized: provenance === 'REAL' ? publicationAuthorized : undefined
      });
      setResult(next);
      void refreshDatasets(adminToken);
      toast.push({
        kind: next.skipped > 0 ? 'warn' : 'ok',
        title: 'Import completato',
        text: `${next.inserted} record inseriti, ${next.skipped} scartati.`
      });
    } catch (cause) {
      const message = errorMessage(cause, 'Errore sconosciuto durante l\u2019importazione.');
      setError(message);
      toast.push({ kind: 'crit', title: 'Import non riuscito', text: message });
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="page import">
      <PageHeader
        eyebrow="Sezione 09 · Dati"
        title="Import CSV edifici"
        subtitle="Valida il contenuto prima di scrivere: la validazione non modifica il database, solo l'import lo fa."
        actions={
          <Link className="btn btn--secondary" to="/buildings">
            <Icon name="building" size={15} />
            Vai agli edifici
          </Link>
        }
      />

      <ol className="import-stepper" aria-label="Avanzamento dell'import">
        {STEPS.map((step) => (
          <li
            key={step.number}
            className={`import-stepper__item${currentStep === Number(step.number) ? ' is-current' : ''}${
              currentStep > Number(step.number) ? ' is-done' : ''
            }`}
            aria-current={currentStep === Number(step.number) ? 'step' : undefined}
          >
            <span className="import-stepper__number" aria-hidden="true">
              {currentStep > Number(step.number) ? <Icon name="check" size={13} /> : step.number}
            </span>
            <span className="import-stepper__label">{step.label}</span>
            <span className="import-stepper__hint">{step.hint}</span>
          </li>
        ))}
      </ol>

      <details className="details import-format">
        <summary>Formato richiesto</summary>
        <pre className="import-format__code">{REQUIRED_HEADER}</pre>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => {
            void navigator.clipboard?.writeText(REQUIRED_HEADER).then(() => {
              setCopiedHeader(true);
              window.setTimeout(() => setCopiedHeader(false), 2000);
            });
          }}
        >
          <IconSwap name={copiedHeader ? 'check' : 'copy'} size={13} />
          {copiedHeader ? 'Intestazione copiata' : 'Copia intestazione'}
        </button>
        <p className="hint">
          Separatore: virgola · Decimali: punto o virgola · Encoding: UTF-8 (BOM tollerato) · Righe
          vuote ignorate.
        </p>
      </details>

      {error && (
        <Notice tone="crit" title="Operazione non riuscita" role="alert">
          {error}
        </Notice>
      )}

      <Panel
        title="Contenuto CSV"
        index="01"
        subtitle="Incolla il testo oppure trascina un file .csv nell'area dell'editor."
        actions={
          <button type="button" className="btn btn--ghost btn--sm" onClick={loadExample}>
            <Icon name="file" size={13} />
            Carica esempio
          </button>
        }
      >
        <div
          className={`import-drop${dragging ? ' is-dragging' : ''}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <Field
            label="Contenuto CSV"
            htmlFor="import-csv"
            help="La validazione controlla formato e campi senza scrivere sul database."
          >
            <textarea
              id="import-csv"
              className="textarea textarea--code"
              rows={12}
              value={content}
              placeholder="Incolla qui il contenuto CSV"
              spellCheck={false}
              onChange={handleContentChange}
            />
          </Field>
          <p className="import-drop__hint">
            {trimmed.length === 0
              ? 'Trascina qui un file .csv oppure incolla il contenuto nell\u2019editor.'
              : `${content.split('\n').length} righe nel buffer, ${trimmed.length} caratteri.`}
          </p>
        </div>

        <div className="import-dataset-fields">
          <Field
            label="Nome import"
            htmlFor="import-name"
            help="Nome con cui questo import resta salvato e riconoscibile nella lista."
          >
            <input
              id="import-name"
              className="input"
              type="text"
              maxLength={160}
              value={datasetName}
              placeholder="Esempio: Edifici comunali 2026"
              onChange={(event) => setDatasetName(event.target.value)}
            />
          </Field>
          <Field
            label="Provenienza dati"
            htmlFor="import-provenance"
            help="Dichiarata da chi importa: i dati reali non si pubblicano senza autorizzazione."
          >
            <select
              id="import-provenance"
              className="input"
              value={provenance}
              onChange={(event) => {
                setProvenance(event.target.value as 'SYNTHETIC' | 'REAL');
                setPublicationAuthorized(false);
              }}
            >
              <option value="SYNTHETIC">Dati sintetici</option>
              <option value="REAL">Dati reali</option>
            </select>
          </Field>
        </div>

        {provenance === 'REAL' && (
          <label className="import-authorization">
            <input
              type="checkbox"
              checked={publicationAuthorized}
              onChange={(event) => setPublicationAuthorized(event.target.checked)}
            />
            <span>
              Confermo di avere l'autorizzazione a pubblicare questi dati reali nel catalogo.
              Senza autorizzazione l'import viene rifiutato dal server.
            </span>
          </label>
        )}

        <Field
          label="Token amministratore"
          htmlFor="import-token"
          help="L'import modifica il catalogo: richiede il token amministratore del server. Senza token la demo pubblica rifiuta la scrittura."
        >
          <input
            id="import-token"
            className="input"
            type="password"
            autoComplete="off"
            value={adminToken}
            placeholder="Token amministratore"
            onChange={(event) => {
              setAdminToken(event.target.value);
              // niente persistenza del token
            }}
          />
        </Field>

        <div className="import-actions">
          <button
            type="button"
            className="btn btn--secondary"
            onClick={handleValidate}
            disabled={!canValidate}
            aria-describedby="import-validate-hint"
          >
            {validating ? <Spinner label="Validazione in corso" /> : (
              <>
                <Icon name="check" size={14} />
                Valida CSV
              </>
            )}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleCommit}
            disabled={!canCommit}
            aria-describedby="import-commit-hint"
          >
            {committing ? <Spinner label="Importazione in corso" /> : result ? (
              <>
                <Icon name="check" size={14} className="check-draw" />
                Importato
              </>
            ) : (
              <>
                <Icon name="import" size={14} />
                Importa i record validi
              </>
            )}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setContent('');
              clearOutcome();
            }}
            disabled={content.length === 0 && preview === null && result === null}
          >
            Azzera
          </button>
        </div>

        <div className="import-hints">
          <p id="import-validate-hint" className="hint">
            {canValidate
              ? 'La validazione non scrive sul database: puoi ripeterla quante volte vuoi.'
              : 'Inserisci o carica un CSV per abilitare la validazione.'}
          </p>
          <p id="import-commit-hint" className="hint">
            {canCommit
              ? `Pronti a importare ${preview?.valid ?? 0} righe valide.`
              : preview && provenance === 'REAL' && !publicationAuthorized
                ? 'Conferma l\u2019autorizzazione alla pubblicazione dei dati reali per importare.'
                : preview
                  ? preview.valid === 0
                  ? 'Nessuna riga valida: correggi gli errori e rivalida prima di importare.'
                  : 'Import già eseguito: modifica il contenuto per ricominciare.'
                : 'Valida il CSV per abilitare l\u2019importazione.'}
          </p>
        </div>
      </Panel>

      <Panel
        title="Dataset attivo e import salvati"
        index="02"
        subtitle="Una sola fonte importata alla volta sopra la base demo. Il dataset demo è sintetico e sempre disponibile."
        actions={
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => void refreshDatasets(adminToken)}
            disabled={datasetsLoading}
          >
            {datasetsLoading ? 'Caricamento…' : 'Aggiorna lista'}
          </button>
        }
      >
        <div className="import-stack">
          <Field
            label="Dataset attivo"
            htmlFor="import-active-dataset"
            help={
              datasetState
                ? 'Scegli dal menu: il catalogo edifici e la mappa usano subito la fonte scelta.'
                : 'Inserisci il token amministratore qui sopra e aggiorna la lista per vedere gli import salvati.'
            }
          >
            <select
              id="import-active-dataset"
              className="input"
              value={datasetState?.activeDatasetId ?? 'demo'}
              disabled={!datasetState || busyDatasetId !== null}
              onChange={(event) => void handleActivateDataset(event.target.value)}
            >
              {(datasetState?.datasets ?? [
                {
                  id: 'demo',
                  name: 'Dataset demo',
                  provenance: 'SYNTHETIC' as const,
                  synthetic: true,
                  active: true,
                  createdAt: null,
                  buildingCount: 0
                }
              ]).map((dataset) => (
                <option key={dataset.id} value={dataset.id}>
                  {dataset.name} — {provenanceLabel(dataset)}
                </option>
              ))}
            </select>
          </Field>

          {activeDataset && (
            <Notice tone={activeDataset.synthetic ? 'info' : 'warn'} title="Fonte attiva" role="status">
              {activeDataset.id === 'demo'
                ? 'È attivo il dataset demo: dati sintetici, non dati reali del Comune.'
                : `${activeDataset.name}: ${provenanceLabel(activeDataset).toLowerCase()}, ${activeDataset.buildingCount} edifici nel catalogo.`}
            </Notice>
          )}

          {!datasetState && (
            <Notice tone="warn" title="Import salvati non visibili senza token" role="status">
              La lista richiede il token amministratore. Finché non la carichi, considera attiva
              la base demo con dati sintetici dichiarati.
            </Notice>
          )}

          {datasetState && (
            <div className="table-wrap">
              <table className="table table--compact">
                <caption>Import salvati con stato e data di importazione</caption>
                <thead>
                  <tr>
                    <th scope="col">Import</th>
                    <th scope="col">Stato</th>
                    <th scope="col">Data</th>
                    <th scope="col">Edifici</th>
                    <th scope="col">Azioni</th>
                  </tr>
                </thead>
                <tbody>
                  {datasetState.datasets.map((dataset) => (
                    <tr key={dataset.id} className={dataset.active ? 'import-dataset--active' : undefined}>
                      <td>
                        <span className="import-dataset__name">{dataset.name}</span>
                        <span className="import-dataset__meta">{provenanceLabel(dataset)}</span>
                      </td>
                      <td>{dataset.active ? 'Attivo' : 'Salvato'}</td>
                      <td>{datasetDate(dataset.createdAt)}</td>
                      <td className="num">{dataset.buildingCount}</td>
                      <td>
                        {confirmDeleteId === dataset.id ? (
                          <span className="import-dataset__confirm">
                            <span>
                              Rimuovere {dataset.name}?
                              {dataset.active
                                ? ' È attivo: il catalogo torna al dataset demo sintetico.'
                                : ''}
                            </span>
                            <button
                              type="button"
                              className="btn btn--danger btn--sm"
                              disabled={busyDatasetId !== null}
                              onClick={() => void handleDeleteDataset(dataset)}
                            >
                              Conferma rimozione
                            </button>
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm"
                              disabled={busyDatasetId !== null}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Annulla
                            </button>
                          </span>
                        ) : (
                          <span className="import-dataset__actions">
                            {!dataset.active && (
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                disabled={busyDatasetId !== null}
                                onClick={() => void handleActivateDataset(dataset.id)}
                              >
                                {dataset.id === 'demo' ? 'Torna alla demo' : 'Attiva'}
                              </button>
                            )}
                            {dataset.id !== 'demo' && (
                              <button
                                type="button"
                                className="btn btn--ghost btn--sm"
                                disabled={busyDatasetId !== null}
                                onClick={() => setConfirmDeleteId(dataset.id)}
                              >
                                Rimuovi
                              </button>
                            )}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Panel>

      {preview && (
        <Panel
          title="Esito della validazione"
          index="03"
          subtitle="Nessuna scrittura eseguita. Controlla le righe con errori prima di importare."
        >
          <div className="import-stack">
            <StatGrid>
              <Stat label="Righe valide" value={preview.valid} tone={preview.valid > 0 ? 'ok' : 'neutral'} />
              <Stat
                label="Righe con errori"
                value={preview.invalid}
                tone={preview.invalid > 0 ? 'crit' : 'neutral'}
              />
              <Stat label="Righe totali" value={preview.valid + preview.invalid} />
            </StatGrid>

            {invalidRows.length === 0 ? (
              <Notice tone="ok" title="Nessun errore bloccante" role="status">
                Tutte le righe del CSV superano la validazione.
              </Notice>
            ) : (
              <div className="table-wrap">
                <table className="table table--compact">
                  <caption>Righe con errori di validazione</caption>
                  <thead>
                    <tr>
                      <th scope="col">Riga</th>
                      <th scope="col">ID</th>
                      <th scope="col">Errori</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invalidRows.map((row) => (
                      <tr key={`${row.rowNumber}-${row.id}`}>
                        <td className="num">{row.rowNumber}</td>
                        <td className="mono">{row.id || '—'}</td>
                        <td>{row.errors.join('; ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Panel>
      )}

      {result && (
        <Panel
          title="Esito dell'import"
          index="04"
          subtitle="Riconciliazione tra record inseriti, record scartati e righe del CSV."
        >
          <div className="import-stack">
            <StatGrid>
              <Stat label="Record inseriti" value={result.inserted} tone={result.inserted > 0 ? 'ok' : 'neutral'} />
              <Stat
                label="Record scartati"
                value={result.skipped}
                tone={result.skipped > 0 ? 'warn' : 'neutral'}
              />
            </StatGrid>

            {result.skipped === 0 ? (
              <Notice tone="ok" title="Import completato" role="status">
                Tutti i record validi sono stati importati senza scarti.
              </Notice>
            ) : skippedDetails.length > 0 ? (
              <>
                <Notice tone="warn" title={`${result.skipped} record scartati durante l'import`}>
                  Il dettaglio qui sotto riconcilia gli scarti con le righe del CSV.
                </Notice>
                <div className="table-wrap">
                  <table className="table table--compact">
                    <caption>Dettaglio dei record scartati</caption>
                    <thead>
                      <tr>
                        <th scope="col">Riga</th>
                        <th scope="col">ID</th>
                        <th scope="col">Motivi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {skippedDetails.map((detail) => (
                        <tr key={`${detail.row}-${detail.id}`}>
                          <td className="num">{detail.row}</td>
                          <td className="mono">{detail.id || '—'}</td>
                          <td>{detail.errors.join('; ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <Notice tone="warn" title="Dettaglio degli scarti non disponibile">
                Il backend ha scartato {result.skipped} record senza restituire il dettaglio per
                riga.
              </Notice>
            )}

            {reconciliationMismatch && (
              <Notice tone="warn" title="Conteggio da verificare" role="status">
                Il numero di dettagli ({skippedDetails.length}) non coincide con gli scarti
                segnalati ({result.skipped}).
              </Notice>
            )}

            <p className="hint">
              I record importati sono visibili nella pagina <Link to="/buildings">Edifici</Link> e
              sulla mappa.
            </p>
          </div>
        </Panel>
      )}
    </div>
  );
}
