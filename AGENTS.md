# AGENTS.md — Regole per agenti AI su TEPO

Regole operative per ogni agente AI che lavora su questa repo (codice, test, documentazione, PR). Ordine di priorità: decisioni del team e issue prima; poi questo file, sicurezza OWASP e anti-slop; infine le skill esterne, solo nella loro specialità. Se una decisione cambia, aggiorna questo file nello stesso PR che la cambia.

## Stack vincolante

- Frontend: React 18 + Vite + TypeScript, React Router, Leaflet (`frontend/package.json`).
- CSS custom con i design token esistenti in `frontend/src/styles/tokens.css`: durate `--dur-1` 90ms, `--dur-2` 160ms, `--dur-3` 240ms ed easing condiviso `--ease`. Usa i token, non valori una tantum.
- Niente Tailwind, niente migrazione a design system esterni (Astryx valutato e rimandato, [#46](https://github.com/T-E-P-O/TEPO/issues/46)) senza decisione esplicita del team. Niente nuove dipendenze di animazione o UI: bastano CSS e componenti esistenti; ogni nuova dipendenza va motivata per iscritto nella issue e nella PR.
- Backend: Java 21, Spring Boot 3.3, PostgreSQL con Flyway, OR-Tools CP-SAT (`backend/pom.xml`).

## Identità visiva

- Tema chiaro "Relazione" (`:root`) e tema scuro "Sala operativa" (`[data-theme="dark"]`), accento arancio TEPO (`--accent`, `--accent-ink`).
- Niente gradienti generici viola/blu, niente glow diffuso, niente effetti consumer: TEPO è uno strumento desktop per tecnici comunali.

## Micro-interazioni

- Checklist [#46](https://github.com/T-E-P-O/TEPO/issues/46): animazioni funzionali, rapide, rare; azioni frequenti (digitazione, ricerca, filtri, ordinamento, cambio tab) istantanee; solo CSS con i token esistenti; `prefers-reduced-motion` rispettato (fallback globale in `frontend/src/styles/base.css`).
- Esclusi espliciti: magnetic buttons, mouse spotlight, particle burst, swipe, rubber-band. Niente animazioni decorative in loop, niente hover che sposta il bersaglio.

## Icone

- Il set custom in `frontend/src/components/ui/Icon.tsx` è l'unica fonte e l'unico stile (griglia 24px, tratto coerente).
- Icone mancanti solo da Vadivam (MIT, https://github.com/praveenjuge/vadivam), copiate come SVG dentro `Icon.tsx` nello stesso stile; vedi [#47](https://github.com/T-E-P-O/TEPO/issues/47). Niente emoji come icone UI, niente mescolanza di set diversi.

## Anti-slop (decisione Mirco, 2026-12-26)

Ogni superficie UI creata, modificata o revisionata passa la diagnosi unslop-anything (https://github.com/erkamyaman/unslop-anything, MIT) in quest'ordine:

1. Cosa è rotto o blocca il compito: controlli che non fanno nulla, controlli frequenti spostati o spariti, popup nel percorso principale, caricamenti falliti mostrati come liste vuote, stati di caricamento, vuoto, errore e offline mancanti.
2. Dichiarazioni false: numeri o metriche inventate, dati segnaposto presentati come reali.
3. Accessibilità: contrasto almeno 4.5:1, bersagli touch almeno 44px, pulsanti icona con etichetta, focus visibile e mai perso, contenuto utilizzabile a zoom 200%.
4. Aspetto generato, vecchio e nuovo: gradienti viola, glow, emoji come icone, card bianche, bordi grigi sottili, accento blu, icona in quadrato colorato su ogni riga, maiuscole spaziate, puntini colorati, card dentro card.

Regole vincolanti:

- Mai spostare, rimuovere o ridefinire un controllo frequente, un gesto o un URL senza chiedere.
- Mai cambiare logica di business, flusso dati o analytics in un passaggio anti-slop; mai aggiungere dipendenze o cambiare identità visiva senza chiedere.
- Mai inventare o abbellire dati, metriche o citazioni; i segnaposto si dichiarano segnaposto.
- Schermate sane si lasciano stare; il dopo deve restare riconoscibile come TEPO.
- Il movimento deve spiegare qualcosa: niente loop decorativi, niente hover che sposta elementi.
- Ogni controllo dichiarato va eseguito davvero; ciò che non è verificato si dichiara non verificato.

## Sicurezza OWASP (decisione Mirco, 2026-12-26)

- Prima di scrivere o revisionare codice che tocca dati utente, autenticazione, sessioni, input, file o API, consulta il testo corrente della cheat sheet OWASP dell'area (https://cheatsheetseries.owasp.org) e applicala. Aree rilevanti per TEPO: Authentication, Session Management, Input Validation, REST Security, File Upload, Secrets Management, Error Handling and Logging.
- Verifica ogni rilievo contro il codice reale: niente checklist applicate a pappagallo, niente controlli decorativi; se una voce non si applica, documenta perché nella issue. Nel report del fix dichiara le cheat sheet consultate.
- Niente credenziali, token, chiavi o segreti in file, commit, log, bundle frontend o risposte API: vivono solo in variabili d'ambiente o nello store di segreti lato server. Le chiavi AI inserite da UI sono write-only, salvate solo lato server e mai restituite al browser ([#45](https://github.com/T-E-P-O/TEPO/issues/45)).
- Prima che utenti reali usino il sistema, nella repo devono esistere per iscritto regole di sicurezza, login e identità, regole sui dati, mappa delle minacce e checklist di lancio con l'evidenza che ogni controllo è costruito e testato.

## Skill consigliate all'agente

- `emil-design-eng` per i dettagli di interazione e micro-interazioni.
- `hallmark` solo in modalità audit anti-slop, mai per ridisegnare da zero.
- `unslop-anything` come prerogativa permanente su ogni superficie UI toccata.
- `planning-with-files` per i task lunghi multi-issue.

Sono di supporto: non prevalgono su decisioni del team, issue, OWASP e anti-slop; i conflitti si segnalano nel report.

## Confini di prodotto

- Niente login prima dell'esame (decisione del team, 2026-12-20): solo backoffice con token amministratore; la issue [#23](https://github.com/T-E-P-O/TEPO/issues/23) (login Google) è superata. In produzione il Comune è service provider e titolare del trattamento.
- Dati reali del Comune mai committati o pubblicati senza autorizzazione ([#35](https://github.com/T-E-P-O/TEPO/issues/35)): demo pubblica solo su dati sintetici, sempre dichiarati come tali, mai presentati come reali.
- Nomi professionali su ogni superficie pubblica (file, tag, titoli, testi): niente nomi di lavoro.
- Issue, PR e documentazione autosufficienti: niente link o citazioni a post, reel o video social; descrivi la tecnica, non la provenienza.

## Workflow

- Una branch dedicata per issue o gruppo coerente, pull request verso `main` con descrizione di cosa cambia e perché (vedi `CONTRIBUTING.md`).
- L'agente non fa merge: la PR viene rivista e mergiata da Mirco e Gabriele; per [#44](https://github.com/T-E-P-O/TEPO/issues/44) serve l'approvazione di Mirco.
- Commit puliti e ordinati, in inglese e all'imperativo, uno per cambiamento logico.
- README, UI e deliverable dicono solo ciò che il codice fa davvero: numeri, conteggi test e metriche si misurano o si omettono, mai si inventano. Aggiorna la documentazione nello stesso cambiamento che tocca il comportamento.
- Le voci di checklist nelle issue si spuntano solo con evidenza verificata (commit, PR, test), mai in anticipo.
- Niente dati reali del Comune in issue, PR, test o commit.

## Stop obbligatori

Fermati e segnala a Gabriele e Mirco, senza proseguire su quel punto:

- merge su `main` (lo fanno Gabriele e Mirco);
- deploy o modifiche a Render;
- creare, ricevere, scrivere o ruotare segreti o token;
- usare o pubblicare dati reali del Comune;
- migrazione di stack o design system (Tailwind, Astryx o altri) senza decisione esplicita del team;
- decisioni di prodotto non già prese (per esempio menu contestuale [#44](https://github.com/T-E-P-O/TEPO/issues/44) o ruoli nel D3);
- chiusura di issue senza implementazione verificata, test rossi o conflitti che non si risolvono senza cambiare ambito.

Gli stop su una issue non bloccano le issue indipendenti: documenta il blocco e prosegui solo su ciò che è indipendente.

## Verifica prima di dichiarare finito

- Test esistenti verdi (backend Maven, frontend Vitest), build e typecheck dove applicabili; per deliverable LaTeX, PDF ricompilato con controllo visivo delle pagine toccate.
- Per ogni UI toccata: controllo nel browser su desktop e viewport stretti, entrambi i temi, focus da tastiera e `prefers-reduced-motion`; dichiara ciò che non hai potuto verificare.
- Click-test di ogni URL dichiarato toccato dal fix.
- Nel report: cosa è cambiato, evidenza (commit/PR/test), assunzioni, cheat sheet consultate.
