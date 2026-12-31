import type { ReactNode } from 'react';

// Intestazione del documento stampato (logo, titolo, data): visibile solo
// in stampa/PDF, le regole sono in styles/print.css. Il documento non porta
// nessun URL: titolo e riferimenti sono testo proprio.
export function PrintHead({ title, meta }: { title: string; meta: string[] }) {
  return (
    <header className="print-head">
      <span className="print-head__brand">
        <img
          className="print-head__logo"
          src="/logo/logo-mark-128.png"
          width={36}
          height={36}
          alt=""
        />
        <span className="print-head__word">
          <strong>TEPO</strong>
          <span>Trento Energy Portfolio Optimizer</span>
        </span>
      </span>
      <span className="print-head__meta">
        <span>{title}</span>
        {meta.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </span>
    </header>
  );
}

// Nota a schermo: intestazioni e piè di pagina del browser (URL, data,
// numero di pagina ai bordi) sono un'opzione della finestra di stampa e il
// sito non può rimuoverli; si disattivano lì. Margini e intestazione propri
// tengono comunque il contenuto staccato dai bordi.
export function PrintHint({ children }: { children?: ReactNode }) {
  return (
    <p className="print-hint">
      Stampa / PDF in A4 con intestazione TEPO, margini e numerazione propri. Se il browser
      aggiunge comunque titolo, URL o data ai bordi del foglio, disattiva «Intestazioni e piè di
      pagina» nelle opzioni della finestra di stampa: il sito non può toglierle da solo.
      {children ? <> {children}</> : null}
    </p>
  );
}
