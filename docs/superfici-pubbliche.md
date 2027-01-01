# Superfici pubbliche: SEO, GEO e accessibilità

Stato e decisioni per le superfici pubbliche di TEPO (issue #69). Questo file
copre le superfici di questa repository (demo e README); il sito vetrina
challenge vive nella repository `challenge-video` e va allineato lì, con gli
stessi testi di entità.

## Entità, identica ovunque

- **Nome:** TEPO — Trento Energy Portfolio Optimizer.
- **Cos'è:** Decision Support System per la selezione di portafogli di
  interventi di efficientamento energetico sul patrimonio edilizio del
  Comune di Trento.
- **Tagline:** L'AI propone. L'utente confronta. Il Comune decide.
- **Team:** T14 — Mirco Negri, Gabriele Duca, Riccardo Scheda; corso di
  Ingegneria del Software, Università degli Studi di Trento, iniziativa
  «100 progetti per il Comune di Trento».
- **Stack:** backend Java 21 / Spring Boot, ottimizzatore OR-Tools CP-SAT,
  frontend React + TypeScript, PostgreSQL.
- **Dati demo:** sintetici (100 edifici, 300 interventi fittizi), dichiarati
  in interfaccia e in ogni testo pubblico; nessun dato reale del Comune.

## Decisione sulla demo: noindex (opzione A)

La demo pubblica gira su dati sintetici in attesa di autorizzazione del
Comune sui dati reali. Decisione registrata il 31 dicembre 2026: la demo
**non va indicizzata** come prodotto reale.

- `frontend/index.html` porta `<meta name="robots" content="noindex, follow">`
  e la stessa marcatura sta sulla pagina statica di accessibilità.
- `frontend/public/robots.txt` resta permissivo (`Allow: /`, solo `/api/`
  esclusa) proprio perché i crawler possano leggere quel meta; nessun
  blocco per i crawler leciti, inclusi quelli AI.
- Nessuna `sitemap.xml` su questo host: l'unica pagina servita è la demo
  noindex e una sitemap può elencare solo URL dello stesso host. Le
  superfici da trovare sono il sito vetrina challenge e i repository
  GitHub.
- Title, meta description, canonical, Open Graph, Twitter card e JSON-LD
  (`SoftwareApplication`, solo fatti veri: nome, descrizione, URL, autori,
  repository, licenza; nessuna valutazione o prezzo) restano corretti e
  coerenti per le condivisioni dirette del link.
- Senza JavaScript la demo mostra una sintesi statica answer-first con
  collegamenti reali a codice, deliverable, sito vetrina e dichiarazione di
  accessibilità.
- `frontend/public/llms.txt` mappa contenuti reali e fatti da non
  fraintendere (dati sintetici, ruolo dell'AI, nessuna conformità WCAG
  dichiarata).

Quando e se il Comune autorizzerà dati reali e un uso pubblico, la decisione
va rivista esplicitamente: rimozione del `noindex`, sitemap con le pagine
reali, verifica su Search Console.

## Mappa degli intenti di ricerca

Segnali qualitativi: senza dati Search Console non si dichiarano volumi.

| Intento | Superficie assegnata | Azione |
|---|---|---|
| TEPO Trento Energy Portfolio Optimizer (nome progetto) | Sito vetrina challenge + README di questa repo | Entità e tagline identiche; title/meta del vetrina da verificare in `challenge-video` |
| Decision support system efficienza energetica edifici comunali Trento (categoria) | Sito vetrina challenge | Pagina principale del vetrina; nessun doppione qui |
| TEPO codice sorgente, architettura, avvio | README di questa repo | Claim allineati al codice (issue #29) |
| TEPO deliverable D1 D2 D3 | Repository D1, D2, D3 | Collegati da README, `llms.txt` e sintesi statica |
| TEPO demo | Demo su Render, noindex dichiarato | Condivisione diretta del link, non indicizzazione |
| TEPO accessibilità | `frontend/public/accessibilita.html` | Dichiarazione onesta, limiti noti, segnalazione via issue |
| Video challenge 100 progetti Comune di Trento | Sito vetrina challenge | Fuori da questa repo |

Nessuna pagina nuova creata per una parola chiave: ogni superficie sopra ha
contenuto vero e distinto. Gap noto: title/meta/canonical/OG/sitemap/404 del
sito vetrina vanno verificati e corretti nella repository `challenge-video`,
non qui.

## Accessibilità

Dichiarazione pubblicata in `frontend/public/accessibilita.html`, collegata
dal piè di pagina dell'applicazione e dalla sintesi senza JavaScript:
impegno verso WCAG 2.2 AA, nessuna conformità dichiarata senza audit
completo, cosa è verificato nel codice (salta-al-contenuto, focus visibile,
`prefers-reduced-motion`, grafici con tabella equivalente, etichette aria),
limiti noti (JavaScript richiesto, mappa visiva con alternativa tabellare,
contrasti non misurati sistematicamente, nessuna verifica completa con
tecnologie assistive) e canale di segnalazione (issue GitHub).

## Verifiche eseguite per questa superficie

- Testo statico e collegamenti reali nella sintesi senza JavaScript.
- Title/meta/canonical/OG/Twitter/JSON-LD unici e coerenti con i fatti del
  repository; immagine di anteprima = marchio reale del progetto, non uno
  screenshot e non generata.
- Nessun `noindex` vagante: presente solo dove dichiarato sopra.
- Alt text: marchio decorativo con `alt=""` dentro un collegamento
  etichettato; dimensioni dichiarate nel markup.
- `font-display: swap` già presente in ogni `@font-face` e preload dei font
  principali già presente; nessuna immagine informativa fuori dal
  primo schermo da caricare in lazy nella shell.
