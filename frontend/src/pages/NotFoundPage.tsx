import { Link } from 'react-router-dom';
import { EmptyState, PageHeader } from '../components/ui/primitives';

export default function NotFoundPage() {
  return (
    <div className="page">
      <PageHeader
        eyebrow="Errore 404"
        title="Pagina non trovata"
        subtitle="L'indirizzo richiesto non corrisponde a nessuna sezione di TEPO."
      />
      <EmptyState
        title="Da qui puoi ripartire"
        icon="search"
        action={
          <>
            <Link className="btn btn--primary btn--sm" to="/">
              Dashboard
            </Link>
            <Link className="btn btn--secondary btn--sm" to="/buildings">
              Edifici
            </Link>
            <Link className="btn btn--secondary btn--sm" to="/interventions">
              Interventi
            </Link>
            <Link className="btn btn--secondary btn--sm" to="/result">
              Risultato
            </Link>
          </>
        }
      >
        Se il link arriva da un documento del progetto, segnalalo al team TEPO
        dall'organizzazione GitHub T-E-P-O.
      </EmptyState>
    </div>
  );
}
