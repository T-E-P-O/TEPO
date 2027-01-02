# TEPO — Trento Energy Portfolio Optimizer

[![CI](https://github.com/T-E-P-O/TEPO/actions/workflows/ci.yml/badge.svg)](https://github.com/T-E-P-O/TEPO/actions)
[![Render](https://img.shields.io/badge/Render-Live%20Demo-46E3B7?logo=render&logoColor=white)](https://tepo.onrender.com)

Decision Support System per la selezione di portafogli di interventi di efficientamento energetico sul patrimonio edilizio del Comune di Trento.

- **Principio architetturale:** *L'AI propone. L'utente confronta. Il Comune decide.*
- **Dataset:** DEMO — dati sintetici (100 edifici, 300 interventi, 6 tipologie). Nessun dato reale del Comune di Trento è incluso.
- **Live Demo Cloud:** [https://tepo.onrender.com](https://tepo.onrender.com)
- **Repository Deliverable:** [D1](https://github.com/T-E-P-O/D1) · [D2](https://github.com/T-E-P-O/D2) · [D3](https://github.com/T-E-P-O/D3)
- **Deploy Blueprint:** Specificato in `render.yaml` per deployment automatico su [onrender.com](https://onrender.com).

---

## Cos'è TEPO

TEPO aiuta l'Amministrazione e gli uffici tecnici del Comune di Trento a rispondere a una domanda decisionale complessa:

> *Dato un insieme di interventi energetici già individuati dai servizi tecnici, un budget limitato e una serie di vincoli tecnici e di policy, quale combinazione di interventi massimizza l'obiettivo scelto (risparmio energetico, economico o riduzione di CO₂) e perché?*

TEPO **non** progetta interventi, **non** stima costi o benefici, **non** assume decisioni amministrative in autonomia. TEPO organizza i candidati, valida gli scenari, applica i vincoli, ottimizza, confronta e spiega deterministicamente ogni scelta. La responsabilità decisionale resta in capo alla persona e all'Amministrazione.

Progetto accademico sviluppato per il corso di **Ingegneria del Software** dell'**Università degli Studi di Trento** (A.A. 2026/2027) nell'ambito dell'iniziativa *"100 progetti per il Comune di Trento"*.

**Team di sviluppo:**
- Mirco Negri
- Gabriele Duca
- Riccardo Scheda

---

## Superfici pubbliche e domande frequenti

- **Sito vetrina challenge:** [https://t-e-p-o.github.io/challenge-video/](https://t-e-p-o.github.io/challenge-video/)
- **Organizzazione GitHub:** [https://github.com/T-E-P-O](https://github.com/T-E-P-O) (codice, deliverable D1/D2/D3, video)
- **Dichiarazione di accessibilità:** [https://tepo.onrender.com/accessibilita.html](https://tepo.onrender.com/accessibilita.html) — nessuna conformità WCAG dichiarata senza audit completo, limiti noti e canale di segnalazione.
- **SEO/GEO e decisione noindex:** [docs/superfici-pubbliche.md](docs/superfici-pubbliche.md) e [llms.txt](https://tepo.onrender.com/llms.txt). La demo è marcata `noindex` perché gira su dati sintetici: non va indicizzata come prodotto reale.

**Che dati usa la demo?** Un dataset sintetico generato in modo deterministico (100 edifici, 300 interventi, 6 tipologie di intervento). Nessun dato reale del Comune di Trento è incluso; costi, risparmi ed emissioni mostrati sono valori fittizi.

**TEPO decide al posto del Comune?** No. L'AI propone. L'utente confronta. Il Comune decide. TEPO ottimizza tra interventi già individuati dai servizi tecnici e spiega le scelte; non progetta interventi, non stima costi o benefici e non assume decisioni amministrative.

**L'AI è necessaria per usare TEPO?** No. Senza configurazione l'assistente è rule-based e locale; un provider LLM è opzionale, attivabile solo da un amministratore, e nessuna proposta AI viene applicata senza conferma esplicita dell'utente.

**Dove sono i deliverable?** Nei repository [D1](https://github.com/T-E-P-O/D1), [D2](https://github.com/T-E-P-O/D2) e [D3](https://github.com/T-E-P-O/D3) dell'organizzazione T-E-P-O.

---

## Funzionalità Principali

- **Catalogo Edifici e Interventi:** Gestione di edifici e interventi con provenienza del dato dichiarata (*Sintetico/Demo*) in catalogo e nel piè di pagina.
- **Cartografia Interattiva:** Mappa geografica di Trento basata su Leaflet, con temi Chiaro/Scuro, marcatori degli edifici e livello base OpenStreetMap (default e fallback) o Google Maps opzionale (vedi «Livello Google Maps opzionale»).
- **Scenario Builder:** Configurazione guidata del budget, obiettivo prioritario (energia, euro, CO₂) e vincoli di esclusione o prerequisito.
- **Ottimizzazione con OR-Tools CP-SAT:** Risoluzione del problema binario con tie-break lessicografico canonico a 4 passi (massimizzazione obiettivo $\to$ minimizzazione costo $\to$ minimizzazione numero interventi $\to$ selezione lessicografica deterministica). Ogni passo ha un timeout configurabile: lo stato dichiarato è `OPTIMAL` solo se il solver prova l'ottimo entro i timeout, altrimenti `FEASIBLE` o `UNKNOWN`, mai presentato come ottimo.
- **Motore di Spiegazione Deterministico:** Reason code chiari e verificabili per ogni intervento incluso o escluso (barriere locali di budget, incompatibilità o saturazione vincoli).
- **Planner Temporale del Portafoglio:** Ripartizione degli interventi selezionati su 5 anni nella vista Risultato, con assegnazione iniziale equilibrata per investimento e spostamenti manuali salvati nel browser; non è un piano calcolato dal solver e il catalogo non ha un campo anno.
- **Confronto Scenari What-If (Slot A / B):** Analisi comparativa affiancata con calcolo automatico dei delta ($B - A$) su spesa, risparmio kWh, risparmio economico ed emissioni evitate, con stampa o salvataggio in PDF A4 del confronto (intestazione TEPO e data).
- **Analisi di Sensibilità sul Budget:** Sweep deterministico su griglia configurabile (da 3 a 51 punti) per classificare gli interventi in *stabili* (sempre selezionati / mai selezionati) o *oscillanti*. Ogni punto dello sweep applica gli stessi vincoli dello scenario (incompatibilità, prerequisiti, numero massimo) dell'ottimizzazione principale, con il solo budget variabile.
- **Importazione Edifici da CSV:** Procedura guidata in tre passi (Contenuto, Validazione a secco con anteprima e motivi di scarto, Import) per il solo catalogo edifici, con intestazioni obbligatorie e gestione di BOM e virgolette CSV. Gli scarti non vengono scritti; le righe valide sono salvate in un unico dataset importato e attivate in una sola transazione (o tutto o niente), che resta salvato e può essere riattivato o eliminato in seguito, con ritorno al dataset demo sintetico.
- **Assistente AI con Fallback Deterministico:** Sezione dedicata con chat conversazionale unica (domande su TEPO, traduzione di richieste in parametri di scenario, spiegazione dei risultati dai numeri salvati) e modulo opzionale human-in-the-loop. L'AI non scrive mai sul database e non applica modifiche senza conferma esplicita dell'utente; senza provider configurato risponde con regole locali deterministiche.

---

## Architettura e Stack Tecnologico

L'architettura di TEPO è stata selezionata per soddisfare i rigorosi requisiti di correttezza matematica, integrità referenziale e trasparenza imposti dalla Pubblica Amministrazione:

| Livello | Tecnologia | Motivazione Tecnica |
|---|---|---|
| **Backend** | Java 21, Spring Boot 3.3.4 | Robustezza enterprise, gestione avanzata dei thread e runtime nativo per il solver. |
| **Ottimizzatore** | Google OR-Tools CP-SAT 9.11 | Risoluzione del modello binario con vincoli lineari e logici; tie-break canonico in quattro passi (obiettivo, costo minimo, numero minimo di interventi, selezione lessicografica), con timeout per passo e stato `OPTIMAL`/`FEASIBLE`/`UNKNOWN` dichiarato. |
| **Database** | PostgreSQL 16 | Vincoli di integrità referenziale (`FOREIGN KEY`, incompatibilità, prerequisiti) e transazionalità ACID. |
| **Migrazioni** | Flyway | Evoluzione deterministica e versionata dello schema relazionale (`V1__init.sql`, `V2__optimization_runs.sql`, `V3__snapshot_run_immutabile.sql`, `V4__ai_config.sql`, `V5__import_datasets.sql`, `V6__ai_provider_config.sql`, `V7__ai_chiavi_multiple.sql`). |
| **Frontend** | React 18, TypeScript, Vite | Interfaccia a pagina singola con tipizzazione TypeScript verificata in build (`tsc`). |
| **Design System** | Strumento Civico (CSS puro) | Doppio tema visivo (*Chiaro* carta / *Scuro* grafite). Nessuna conformità WCAG dichiarata: audit completo non eseguito; stato, verifiche puntuali e limiti noti nella [dichiarazione di accessibilità](https://tepo.onrender.com/accessibilita.html). |
| **Mappe** | Leaflet + tile OpenStreetMap, Google Maps opzionale | Marcatori degli edifici su mappa di Trento, con tile e stile adattati ai temi Chiaro/Scuro; Con chiave `VITE_GOOGLE_MAPS_API_KEY` al build Google Maps è il livello principale, OpenStreetMap fallback automatico e scelta manuale. |
| **API Docs** | springdoc-openapi (Swagger UI) | Documentazione interattiva OpenAPI v3 a runtime in locale; disabilitata nella demo pubblica (vedi «Sicurezza della demo pubblica»). |
| **Infrastruttura** | Docker Compose, Render Blueprint | Containerizzazione multi-stage per collaudo locale e deploy su cloud PaaS. |

---

## Struttura della Repository

```
TEPO/
├── backend/
│   ├── src/main/java/it/unitn/tepo/
│   │   ├── ai/                 # Assistente AI (interfacce, rule-based, client LLM)
│   │   ├── api/                # Controller REST, DTO e gestione eccezioni
│   │   ├── application/        # Servizi applicativi e repository JPA
│   │   ├── configuration/      # DataLoader demo e configurazione OpenAPI
│   │   ├── domain/             # Entita del modello relazionale e invarianti
│   │   └── optimization/       # Solver CP-SAT, hasher canonico, spiegazioni
│   ├── src/main/resources/
│   │   ├── application.yaml    # Configurazione Spring Boot e porta dinamica
│   │   └── db/migration/       # Script migrazione Flyway (V1-V7)
│   ├── src/test/java/          # Suite di test backend (208 metodi @Test + 1 parametrizzato da 19 casi)
│   ├── Dockerfile              # Immagine multi-stage backend (Maven + JRE 21)
│   └── pom.xml
├── frontend/
│   ├── src/pages/              # 11 viste applicative (Dashboard, Mappa, Edifici, Interventi,
│   │                           # Scenario, Risultato, Confronto, Sensibilita, Import,
│   │                           # Assistente AI, Impostazioni AI) + pagina 404
│   ├── src/components/         # Shell applicativa, componenti UI, grafici SVG
│   ├── src/services/           # Client API REST tipizzato e store di sessione
│   ├── src/styles/             # Token design system Strumento Civico e stili di vista
│   ├── src/test/               # Suite di test frontend Vitest (136 test)
│   ├── Dockerfile              # Immagine multi-stage frontend (Node.js + Nginx)
│   ├── nginx.conf              # Reverse proxy Nginx per routing e proxy API
│   └── package.json
├── scripts/
│   ├── test-backend.ps1        # Script esecuzione test backend via Docker (Windows)
│   └── test-backend.sh         # Script esecuzione test backend via Docker (Linux/macOS)
├── docker-compose.yaml         # Orchestrazione locale (db + backend + frontend)
├── render.yaml                 # Blueprint Infrastructure-as-Code per Render
├── .env.example                # Modello variabili d'ambiente
└── README.md
```

---

## Guida all'Avvio

### 1. Avvio rapido con Docker Compose (consigliato per qualsiasi OS)
Non richiede Java o Node.js installati sull'host, solo **Docker Desktop**:

```bash
docker compose up --build
```

All'avvio:
- Database PostgreSQL attivo sulla porta `5432`;
- Backend Spring Boot attivo e inizializzato su [http://localhost:8080](http://localhost:8080);
- Frontend React accessibile su [http://localhost:5173](http://localhost:5173);
- Documentazione interattiva API Swagger UI: [http://localhost:8080/swagger-ui.html](http://localhost:8080/swagger-ui.html).

### 2. Sviluppo in locale (Hot-Reload)
Richiede **JDK 21**, **Maven 3.9+**, **Node.js 24** e un'istanza PostgreSQL attiva:

```bash
# Avvio del solo database PostgreSQL
docker compose up -d db

# Backend (in un terminale)
cd backend
mvn spring-boot:run

# Frontend (in un altro terminale)
cd frontend
npm install
npm run dev
```

### 3. Deploy su Render (onrender.com)
L'applicazione è distribuita e attiva in ambiente demo su Render all'indirizzo:

> **[https://tepo.onrender.com](https://tepo.onrender.com)**

Il repository include il file di specifica `render.yaml` conforme ai Blueprint Infrastructure-as-Code di Render per orchestrare:
1. un **unico Web Service Docker** full-stack (Spring Boot, che serve anche il bundle React) con porta dinamica `${PORT:8080}` e health check su `/api/scenarios/ping`;
2. un **database PostgreSQL esterno** (Render/Neon) collegato tramite `DATABASE_URL`, `DB_USERNAME` e `DB_PASSWORD`.

### Livello Google Maps opzionale

La pagina Mappa ha un selettore del livello base: **Google Maps** o **OpenStreetMap**. Se al build del frontend è presente la variabile `VITE_GOOGLE_MAPS_API_KEY`, Google Maps è il livello principale; senza chiave il pulsante Google resta disabilitato e la mappa usa OpenStreetMap. Se il caricamento Google fallisce o la chiave viene rifiutata, la mappa ricade automaticamente su OpenStreetMap con un avviso.

- La chiave è una variabile Vite: entra nel bundle al build, quindi su Render va impostata come variabile d'ambiente del servizio (passata al build Docker come build arg, vedi `Dockerfile` e `render.yaml`) e il servizio va ridistribuito. Il valore non va mai committato nel repository.
- In Google Cloud Console la chiave va **ristretta per dominio** (restrizione HTTP referrer: `tepo.onrender.com` per la demo, `localhost` solo per lo sviluppo) e limitata alla **Maps JavaScript API**, con una **quota** giornaliera impostata per tenere sotto controllo costi e abusi: una chiave frontend è visibile nel bundle, la restrizione per dominio è la protezione effettiva.

---

## Sicurezza della demo pubblica

Decisione per la demo su https://tepo.onrender.com (dati sintetici dichiarati), in attesa del login di backoffice:

- **Swagger disabilitato in demo:** il profilo `demo` spegne Swagger UI e `/v3/api-docs`; la specifica API di consegna è il file `oas3.yaml` nella radice del repository. Swagger resta disponibile solo in locale.
- **CORS ristretto:** la demo serve la SPA dalla stessa origine e non ammette origini CORS di default; le origini `localhost` di Vite valgono solo in sviluppo locale. Origini aggiuntive si configurano con `TEPO_CORS_ALLOWED_ORIGINS`.
- **Scritture del catalogo protette:** import CSV, creazione di edifici e interventi e metodi `PUT`/`PATCH`/`DELETE` richiedono l'intestazione `X-Admin-Token` con il token da variabile d'ambiente `TEPO_ADMIN_TOKEN`. Senza token configurato sul server le scritture sono disabilitate (fail-closed): un visitatore non può svuotare né alterare il catalogo.
- **Letture e calcolo pubblici:** consultazione, ottimizzazione, analisi di sensibilità e proposta AI restano pubbliche perché servono alla valutazione e non modificano il catalogo.

## Attivare l'assistente AI

Senza configurazione l'assistente resta **rule-based** (deterministico, locale): solver e resto dell'app non dipendono dall'AI. La sezione **Assistente AI** offre una chat conversazionale unica; un amministratore può salvare più configurazioni provider LLM OpenAI-compatibili — anche più chiavi per lo stesso provider, distinte da etichetta — dalla pagina **Impostazioni AI** (sezione Amministrazione), con una sola configurazione attiva alla volta e senza riavvio:

| Provider | Endpoint base | Chiave |
|---|---|---|
| OpenRouter | `https://openrouter.ai/api/v1` | sì |
| OpenAI | `https://api.openai.com/v1` | sì |
| Anthropic (compatibile OpenAI) | `https://api.anthropic.com/v1` | sì |
| Google Gemini (compatibile OpenAI) | `https://generativelanguage.googleapis.com/v1beta/openai` | sì |
| Mistral | `https://api.mistral.ai/v1` | sì |
| Groq | `https://api.groq.com/openai/v1` | sì |
| DeepSeek | `https://api.deepseek.com/v1` | sì |
| Ollama (locale) | `http://localhost:11434/v1` | no |
| Personalizzato | URL https inserito dall'amministratore | opzionale |

Modello di sicurezza:

- **Prerequisiti lato server:** `TEPO_ADMIN_TOKEN` (protegge salvataggio e verifica; senza, impostazioni in sola lettura e demo non modificabile) e `TEPO_AI_MASTER_KEY` (cifra la chiave API a riposo con AES-GCM; generarla con `openssl rand -base64 32` e impostarla solo nell'ambiente del server).
- **Chiave write-only:** si inserisce in un campo password, viaggia solo verso il backend, è salvata cifrata in tabella `ai_provider_config` (una riga per configurazione, più chiavi per provider, stessa chiave non salvabile due volte) e non viene mai restituita dalle API (solo stato e ultimi 4 caratteri), mai in `localStorage`, log o URL. Token amministratore e chiave restano solo in memoria della pagina.
- **Endpoint validati:** preset bloccati sul loro endpoint; personalizzato solo https verso host pubblici (anti-SSRF, niente rete interna o metadata cloud); Ollama solo su localhost; redirect mai seguiti.
- **Precedenza ambiente:** `LLM_API_KEY`/`LLM_API_ENDPOINT`/`LLM_MODEL`/`TEPO_AI_ENABLED` (con `LLM_PROVIDER` opzionale), se presenti, vincono sulla configurazione salvata da UI.
- **Mascheramento dati:** di default verso il provider vanno solo codici `ED-001`/`INT-001` e fasce di consumo aggregato, mai nomi, indirizzi o serie mensili; la mappatura resta sul server. Il testo libero dell'operatore viene inviato così com'è (avviso in UI). L'opzione «solo dati aggregati» è disattivabile solo da amministratore, con avviso. Con Ollama locale nessun dato lascia il server; con provider cloud i dati mascherati vanno al provider selezionato. Cambi di configurazione e prompt sanitizzati sono registrati in audit lato server (`ai_audit`), senza chiavi.
- **Fallback:** test di connessione o chiamata falliti ⇒ messaggio d'errore e assistente rule-based attivo. Le proposte AI richiedono sempre approvazione umana.

---

## Contratto API (`oas3.yaml`)

- **Specifica versionata:** [`oas3.yaml`](oas3.yaml) nella radice del repository è il contratto OpenAPI 3 spec-first: 29 operazioni dei 9 controller API (chat assistente `POST /api/ai/chat` inclusa), con esempi tratti dal dataset demo sintetico (edifici `BLD-*`, interventi `OPT-*`).
- **Autenticazione:** le scritture del catalogo (import CSV, creazione di edifici e interventi, `PUT`/`DELETE`) dichiarano lo schema di sicurezza `adminToken` (intestazione `X-Admin-Token`); letture, ottimizzazione, sensibilità e proposta AI sono pubbliche.
- **Errori:** risposte `400`/`401`/`403`/`404`/`500` dichiarate per operazione; gli errori applicativi sono `ProblemDetail` RFC 7807 (`application/problem+json`).
- **Anti-drift:** `OpenApiContractTest` (eseguito da `mvn test` in CI) confronta operazioni, risposte, sicurezza e schemi di `oas3.yaml` con la specifica generata a runtime da springdoc: se un endpoint cambia senza aggiornare `oas3.yaml`, il test fallisce. In CI la specifica generata viene anche esportata come artefatto `oas3` per il confronto visivo.
- **Deliverable:** `oas3.yaml` va riferito in D2/D3 come specifica di consegna (allineamento documentazione API: D2#3).

---

## Verifica e Test

Test automatici eseguiti in CI a ogni pull request verso `main` (conteggi rilevati sul codice, da ricontare a ogni aggiunta):

- **Backend (208 metodi `@Test` più 1 test parametrizzato con 19 casi):** test del solver CP-SAT e del tie-break, delle motivazioni di esclusione, della validazione import CSV, del contratto OpenAPI e dei controller, con database H2 in memoria nel profilo di test.
  ```bash
  cd backend && mvn test
  # Su Windows ARM64 (Snapdragon): .\scripts\test-backend.ps1
  ```
- **Frontend (136 test):** test delle viste, dei componenti e della sessione A/B con Vitest e React Testing Library; la CI esegue anche la build di produzione (`npm run build`).
  ```bash
  cd frontend && npm test
  ```

---

## Deliverables e Documentazione Formale

Tutta la documentazione di progetto, i diagrammi UML, le analisi dei requisiti e le specifiche formali sono raccolti nei repository dedicati ai Deliverable:
- **Deliverable D1 (Specifica dei Requisiti e Architettura):** [https://github.com/T-E-P-O/D1](https://github.com/T-E-P-O/D1)
- **Deliverable D2 (Specifica e Sviluppo):** [https://github.com/T-E-P-O/D2](https://github.com/T-E-P-O/D2)
- **Deliverable D3 (Report Finale):** [https://github.com/T-E-P-O/D3](https://github.com/T-E-P-O/D3)
- **Video e sito vetrina challenge:** [https://github.com/T-E-P-O/challenge-video](https://github.com/T-E-P-O/challenge-video)

---

## Licenza e Diritti

Progetto accademico sviluppato per l'Università degli Studi di Trento.
Il codice è rilasciato sotto [European Union Public Licence v. 1.2 (EUPL-1.2)](LICENSE).
