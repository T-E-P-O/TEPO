import { useEffect, useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { ThemeToggle } from '../components/shell/ThemeToggle';
import {
  activateImportDataset,
  fetchBuildings,
  fetchImportDatasets,
  fetchInterventions
} from '../services/api';
import type { ImportDataset, ImportDatasetState } from '../types';
import '../styles/pages/access.css';

// Accesso demo: nessun account, nessuna credenziale, nessuna sessione
// autenticata. Il pulsante dichiara la demo e porta alla scelta dei dati.
// Gli import salvati restano dietro token amministratore (nomi e date di
// dati reali non sono pubblici): il token vive solo in memoria di pagina.

type CatalogState =
  | { kind: 'loading' }
  | { kind: 'demo'; buildings: number; interventions: number }
  | { kind: 'imported'; buildings: number }
  | { kind: 'error' };

function datasetDate(value: string | null): string {
  if (!value) return 'Sempre disponibile';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function provenanceLabel(dataset: ImportDataset): string {
  return dataset.synthetic ? 'Dati sintetici' : 'Dati reali autorizzati';
}

export default function AccessPage({
  onEnter,
  intendedRoute = '/'
}: {
  onEnter: (route: string, datasetId: string) => void;
  intendedRoute?: string;
}) {
  const [step, setStep] = useState<'login' | 'dati'>('login');
  const [catalog, setCatalog] = useState<CatalogState>({ kind: 'loading' });
  const [adminToken, setAdminToken] = useState('');
  const [datasets, setDatasets] = useState<ImportDatasetState | null>(null);
  const [datasetsError, setDatasetsError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    document.title = step === 'login' ? 'Accesso demo · TEPO' : 'Scelta dei dati · TEPO';
  }, [step]);

  useEffect(() => {
    if (step !== 'dati') return;
    let cancelled = false;
    Promise.all([fetchBuildings(), fetchInterventions()])
      .then(([buildings, interventions]) => {
        if (cancelled) return;
        const synthetic = buildings.every((building) => building.provenance === 'SYNTHETIC');
        setCatalog(
          synthetic
            ? { kind: 'demo', buildings: buildings.length, interventions: interventions.length }
            : { kind: 'imported', buildings: buildings.length }
        );
      })
      .catch(() => {
        if (!cancelled) setCatalog({ kind: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [step]);

  const demoDataset = datasets?.datasets.find((dataset) => dataset.id === 'demo') ?? null;
  const importedDatasets = datasets?.datasets.filter((dataset) => dataset.id !== 'demo') ?? [];
  const demoActive = demoDataset ? demoDataset.active : catalog.kind === 'demo';
  const demoBuildings = catalog.kind === 'demo' ? catalog.buildings : 100;
  const demoInterventions = catalog.kind === 'demo' ? catalog.interventions : 300;

  const loadDatasets = async () => {
    setBusy('lista');
    setDatasetsError(null);
    try {
      setDatasets(await fetchImportDatasets(adminToken));
    } catch (cause) {
      setDatasetsError(
        cause instanceof Error && cause.message
          ? cause.message
          : 'Import salvati non caricati: controlla il token amministratore.'
      );
    } finally {
      setBusy(null);
    }
  };

  const enterWithDataset = async (dataset: ImportDataset) => {
    if (dataset.active) {
      onEnter(intendedRoute, dataset.id);
      return;
    }
    setBusy(dataset.id);
    setDatasetsError(null);
    try {
      await activateImportDataset(dataset.id, adminToken);
      onEnter(intendedRoute, dataset.id);
    } catch (cause) {
      setDatasetsError(
        cause instanceof Error && cause.message
          ? cause.message
          : 'Attivazione del dataset non riuscita.'
      );
      setBusy(null);
    }
  };

  const enterDemo = async () => {
    if (demoDataset && !demoDataset.active) {
      await enterWithDataset(demoDataset);
      return;
    }
    onEnter(intendedRoute, 'demo');
  };

  return (
    <div className="access">
      <header className="access__bar">
        <span className="access__brand">
          <img src="/logo/logo-mark-128.png" width={32} height={32} alt="" />
          <strong>TEPO</strong>
          <span>Trento Energy Portfolio Optimizer</span>
        </span>
        <ThemeToggle />
      </header>

      {step === 'login' ? (
        <main className="access__main access__main--login" key="login">
          <p className="access__eyebrow">Demo pubblica · dati sintetici</p>
          <h1 className="access__title">TEPO</h1>
          <p className="access__lead">
            Portafogli di interventi di efficientamento energetico per gli edifici del Comune
            di Trento, calcolati da un solver deterministico.
          </p>
          <button
            type="button"
            className="btn btn--primary access__enter"
            onClick={() => setStep('dati')}
          >
            Entra con login demo
            <Icon name="arrow-right" size={18} />
          </button>
          <p className="access__note">
            Nessun account e nessuna credenziale: è un accesso dimostrativo. In produzione
            l'identità sarà quella del Comune come service provider.
          </p>
        </main>
      ) : (
        <main className="access__main" key="dati">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setStep('login')}>
            Torna all'accesso
          </button>
          <h1 className="access__heading">Scegli i dati</h1>
          <p className="access__lead">
            Il catalogo usa una sola fonte alla volta. I dati reali non sono pubblicati senza
            autorizzazione.
          </p>

          {datasetsError && (
            <p className="access__error" role="alert">
              {datasetsError}
            </p>
          )}

          <div className="access__grid">
            <section className="access-card access-card--demo" aria-label="Dataset demo">
              <p className="access-card__kind">Dati sintetici</p>
              <h2>Dataset demo</h2>
              <dl className="access-card__stats">
                <div>
                  <dt>Edifici</dt>
                  <dd>{demoBuildings}</dd>
                </div>
                <div>
                  <dt>Interventi</dt>
                  <dd>{demoInterventions}</dd>
                </div>
                <div>
                  <dt>Stato</dt>
                  <dd>{catalog.kind === 'loading' ? 'Verifica…' : demoActive ? 'Attivo' : 'Non attivo'}</dd>
                </div>
              </dl>
              <p className="access-card__text">
                Edifici e interventi inventati per la dimostrazione: nessun dato reale del
                Comune.
              </p>
              {catalog.kind === 'imported' && !datasets && (
                <p className="access-card__text">
                  Ora è attivo un catalogo importato ({catalog.buildings} edifici). Per tornare
                  alla demo serve il token amministratore qui sotto.
                </p>
              )}
              {catalog.kind === 'error' && (
                <p className="access-card__text">
                  Catalogo non raggiungibile ora: i conteggi sono quelli dichiarati della demo.
                </p>
              )}
              <button
                type="button"
                className="btn btn--primary"
                disabled={busy !== null || (catalog.kind === 'imported' && !demoDataset)}
                onClick={() => void enterDemo()}
              >
                {busy === 'demo' ? 'Attivazione…' : 'Usa i dati demo'}
              </button>
            </section>

            {importedDatasets.map((dataset) => (
              <section className="access-card" key={dataset.id} aria-label={dataset.name}>
                <p className="access-card__kind">{provenanceLabel(dataset)}</p>
                <h2>{dataset.name}</h2>
                <dl className="access-card__stats">
                  <div>
                    <dt>Edifici</dt>
                    <dd>{dataset.buildingCount}</dd>
                  </div>
                  <div>
                    <dt>Stato</dt>
                    <dd>{dataset.active ? 'Attivo' : 'Salvato'}</dd>
                  </div>
                  <div>
                    <dt>Importato</dt>
                    <dd className="access-card__date">{datasetDate(dataset.createdAt)}</dd>
                  </div>
                </dl>
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={busy !== null}
                  onClick={() => void enterWithDataset(dataset)}
                >
                  {busy === dataset.id
                    ? 'Attivazione…'
                    : dataset.active
                      ? 'Entra con questi dati'
                      : 'Attiva ed entra'}
                </button>
              </section>
            ))}

            {!datasets && (
              <section className="access-card" aria-label="Import salvati">
                <p className="access-card__kind">Import salvati</p>
                <h2>Dati già caricati</h2>
                <p className="access-card__text">
                  Nomi, date e stato degli import non sono pubblici. Inserisci il token
                  amministratore per vederli e scegliere quale attivare. Il token resta solo in
                  questa pagina.
                </p>
                <label className="access-card__field" htmlFor="access-token">
                  Token amministratore
                  <input
                    id="access-token"
                    className="input"
                    type="password"
                    autoComplete="off"
                    value={adminToken}
                    placeholder="Token amministratore"
                    onChange={(event) => setAdminToken(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={busy !== null || adminToken.trim().length === 0}
                  onClick={() => void loadDatasets()}
                >
                  {busy === 'lista' ? 'Caricamento…' : 'Mostra import salvati'}
                </button>
              </section>
            )}

            <section className="access-card access-card--add" aria-label="Aggiungi dati">
              <p className="access-card__kind">Nuova fonte</p>
              <h2>Aggiungi dati</h2>
              <p className="access-card__text">
                Importa un CSV di edifici con validazione prima della scrittura. L'import
                richiede il token amministratore e, per dati reali, l'autorizzazione alla
                pubblicazione.
              </p>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => onEnter('/import', datasets?.activeDatasetId ?? 'demo')}
              >
                <Icon name="import" size={15} />
                Aggiungi dati
              </button>
            </section>
          </div>
        </main>
      )}

      <footer className="access__footer">
        Fonte demo: dati sintetici — nessun dato reale del Comune di Trento · TEPO · Università
        di Trento
      </footer>
    </div>
  );
}
