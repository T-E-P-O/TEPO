import type { ReactNode } from 'react';

// Fonte unica delle icone: griglia 24px, tratto 1.6, currentColor.
// Le icone da 'settings' in poi sono adattate da Vadivam
// (https://github.com/praveenjuge/vadivam), licenza MIT,
// Copyright (c) Praveen Juge; nessuna dipendenza aggiunta.

export type IconName =
  | 'dashboard'
  | 'scenario'
  | 'result'
  | 'compare'
  | 'sensitivity'
  | 'building'
  | 'layers'
  | 'map'
  | 'import'
  | 'sun'
  | 'moon'
  | 'command'
  | 'close'
  | 'check'
  | 'alert'
  | 'info'
  | 'search'
  | 'arrow-right'
  | 'arrow-up-right'
  | 'printer'
  | 'reset'
  | 'play'
  | 'memo'
  | 'file'
  | 'inbox'
  | 'more'
  | 'plus'
  | 'trash'
  | 'settings'
  | 'edit'
  | 'copy'
  | 'export'
  | 'bookmark'
  | 'bookmark-check'
  | 'chevron-down'
  | 'chevron-up'
  | 'eye'
  | 'eye-off'
  | 'key'
  | 'calendar'
  | 'timeline'
  | 'undo'
  | 'error'
  | 'ai'
  | 'pin'
  | 'filter'
  | 'sort'


const paths: Record<IconName, ReactNode> = {
  dashboard: (
    <>
      <rect x="3" y="3" width="7" height="9" />
      <rect x="14" y="3" width="7" height="5" />
      <rect x="14" y="12" width="7" height="9" />
      <rect x="3" y="16" width="7" height="5" />
    </>
  ),
  scenario: (
    <>
      <path d="M4 6h10" />
      <path d="M18 6h2" />
      <circle cx="16" cy="6" r="2" />
      <path d="M4 12h4" />
      <path d="M12 12h8" />
      <circle cx="10" cy="12" r="2" />
      <path d="M4 18h9" />
      <path d="M17 18h3" />
      <circle cx="15" cy="18" r="2" />
    </>
  ),
  result: (
    <>
      <path d="M5 3h9l5 5v13H5z" />
      <path d="M14 3v5h5" />
      <path d="M8 13h8" />
      <path d="M8 17h5" />
    </>
  ),
  compare: (
    <>
      <rect x="3" y="4" width="7" height="16" />
      <rect x="14" y="4" width="7" height="16" />
      <path d="M10.5 8h3" />
      <path d="M10.5 12h3" />
      <path d="M10.5 16h3" />
    </>
  ),
  sensitivity: (
    <>
      <path d="M3 20h18" />
      <path d="M3 20V4" />
      <path d="M6 16l4-5 4 2 5-7" />
      <circle cx="10" cy="11" r="1" />
      <circle cx="14" cy="13" r="1" />
      <circle cx="19" cy="6" r="1" />
    </>
  ),
  building: (
    <>
      <path d="M3 21h18" />
      <path d="M5 21V5l7-2v18" />
      <path d="M12 21V9l7 2v10" />
      <path d="M8 8h1M8 12h1M8 16h1M15 13h1M15 17h1" />
    </>
  ),
  layers: (
    <>
      <path d="M12 3 3 8l9 5 9-5-9-5z" />
      <path d="m3 13 9 5 9-5" />
      <path d="m3 18 9 5 9-5" />
    </>
  ),
  map: (
    <>
      <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z" />
      <path d="M9 3v15" />
      <path d="M15 6v15" />
    </>
  ),
  import: (
    <>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M4 19h16" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />,
  command: (
    <path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z" />
  ),
  close: (
    <>
      <path d="m6 6 12 12" />
      <path d="m18 6-12 12" />
    </>
  ),
  check: <path d="m4 12 5 5L20 6" />,
  alert: (
    <>
      <path d="M12 3 2 21h20z" />
      <path d="M12 9v5" />
      <path d="M12 17h.01" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6" />
      <path d="M12 7h.01" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  'arrow-right': (
    <>
      <path d="M4 12h16" />
      <path d="m14 6 6 6-6 6" />
    </>
  ),
  'arrow-up-right': (
    <>
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </>
  ),
  printer: (
    <>
      <path d="M6 9V3h12v6" />
      <rect x="3" y="9" width="18" height="8" />
      <path d="M6 17h12v4H6z" />
    </>
  ),
  reset: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
    </>
  ),
  play: <path d="M7 4v16l13-8z" />,
  memo: (
    <>
      <path d="M5 3h14v18H5z" />
      <path d="M9 8h6M9 12h6M9 16h4" />
    </>
  ),
  file: (
    <>
      <path d="M5 3h9l5 5v13H5z" />
      <path d="M14 3v5h5" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1" fill="currentColor" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
      <circle cx="19" cy="12" r="1" fill="currentColor" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9 7V4h6v3" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  inbox: (
    <>
      <path d="M3 12h5l2 3h4l2-3h5" />
      <path d="M5 5h14l2 7v7H3v-7z" />
    </>
  ),
  'settings': (
    <>
      <path d="M14.75 12a2.75 2.75 0 1 0-5.5 0 2.75 2.75 0 0 0 5.5 0" />
      <path d="M9.75 4.1c0 1.595-2.027 2.816-3.458 1.991-2.555-1.359-4.496 2.384-2.239 3.885 1.377.793 1.378 3.2 0 3.994-2.433 1.457-.212 5.178 2.239 3.873 1.551-.893 3.46.57 3.46 2.174 0 2.678 4.477 2.61 4.477 0 0-1.635 1.879-3.084 3.458-2.174 2.52 1.341 4.69-2.569 2.239-3.873-1.38-.794-1.378-3.211 0-4.004 2.433-1.457.214-5.178-2.239-3.875-1.398.807-3.457-.403-3.458-1.99 0-2.845-4.478-2.756-4.478 0" />
    </>
  ),
  'edit': (
    <>
      <path d="M3.344 15.404a10.97 10.97 0 0 1 5.278 5.25 2.88 2.88 0 0 1-2.038.846H2.5v-4.058c0-.764.304-1.497.844-2.038l11.45-11.462c.553-.554.829-.83 1.111-1.006a2.89 2.89 0 0 1 3.05 0c.281.176.558.452 1.111 1.006.552.552.828.828 1.003 1.11a2.89 2.89 0 0 1-.001 3.048c-.175.282-.452.558-1.005 1.11L8.622 20.655M19.15 10.122a10.98 10.98 0 0 0-5.267-5.268" />
    </>
  ),
  'copy': (
    <>
      <path d="M14.2 7h.6c2.52 0 3.78 0 4.743.49a4.5 4.5 0 0 1 1.967 1.967c.49.963.49 2.223.49 4.743v.6c0 2.52 0 3.78-.49 4.743a4.5 4.5 0 0 1-1.967 1.967C18.58 22 17.32 22 14.8 22h-.6c-2.52 0-3.78 0-4.743-.49a4.5 4.5 0 0 1-1.967-1.967C7 18.58 7 17.32 7 14.8v-.6c0-2.52 0-3.78.49-4.743A4.5 4.5 0 0 1 9.458 7.49C10.42 7 11.68 7 14.2 7" />
      <path d="M17 7a5 5 0 0 0-5-5h-2c-2.8 0-4.2 0-5.27.545A5 5 0 0 0 2.545 4.73C2 5.8 2 7.2 2 10v2a5 5 0 0 0 5 5" />
    </>
  ),
  'export': (
    <>
      <path d="M3 17.005C3 19.203 4.58 22 7.375 22h9.25C19.422 22 21 19.2 21 17M12 2v15m6.5-6.094a12.56 12.56 0 0 0-5.276 4.334L12 17l-1.224-1.76A12.56 12.56 0 0 0 5.5 10.906" />
    </>
  ),
  'bookmark': (
    <>
      <path d="M6 20.835V5.2c0-1.12 0-1.68.218-2.108a2 2 0 0 1 .874-.874C7.52 2 8.08 2 9.2 2h5.6c1.12 0 1.68 0 2.108.218a2 2 0 0 1 .874.874C18 3.52 18 4.08 18 5.2v15.635c0 3-4.73-1.321-5.473-1.858a.9.9 0 0 0-1.054 0C10.729 19.514 6 23.834 6 20.835" />
    </>
  ),
  'bookmark-check': (
    <>
      <path d="M6 20.835V5.2c0-1.12 0-1.68.218-2.108a2 2 0 0 1 .874-.874C7.52 2 8.08 2 9.2 2h5.6c1.12 0 1.68 0 2.108.218a2 2 0 0 1 .874.874C18 3.52 18 4.08 18 5.2v15.635c0 3-4.73-1.321-5.473-1.858a.9.9 0 0 0-1.054 0C10.729 19.514 6 23.834 6 20.835" />
      <path d="M9.5 10.143 11 11.5s1.77-2.5 3.5-3.25" />
    </>
  ),
  'chevron-down': (
    <>
      <path d="M19 8.5a18 18 0 0 0-7 7 18 18 0 0 0-7-7" />
    </>
  ),
  'chevron-up': (
    <>
      <path d="M5 15.5a18 18 0 0 0 7-7 18 18 0 0 0 7 7" />
    </>
  ),
  'eye': (
    <>
      <path d="M2.55 13.406c-.272-.373-.408-.56-.502-.92a2.5 2.5 0 0 1 0-.971c.094-.361.23-.548.502-.92C4.04 8.55 7.303 5 12 5s7.961 3.55 9.45 5.594c.272.373.408.56.502.92.063.32.063.65 0 .971-.094.361-.23.548-.502.92C19.961 15.45 16.697 19 12 19s-7.96-3.55-9.45-5.594" />
      <path d="M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4" />
    </>
  ),
  'eye-off': (
    <>
      <path d="M3.952 8.902a18 18 0 0 0-1.402 1.693c-.272.372-.408.559-.502.92-.063.321-.063.65 0 .971.094.36.23.547.502.92C4.039 15.45 7.303 19 12 19c.648 0 1.268-.068 1.861-.189M10.139 5.189A9.3 9.3 0 0 1 12 5c4.697 0 7.961 3.55 9.45 5.594.272.373.408.56.502.92.063.32.063.65 0 .971-.094.361-.23.548-.502.92a18 18 0 0 1-1.402 1.693M2 2l20 20" />
    </>
  ),
  'key': (
    <>
      <path d="m8.502 15.498 1.704 1.704c1.105 1.106-.934 1.495-1.19 3.038-.086.518-.262.974-.835 1.17-.507.173-.983-.023-1.598-.638l-1.677-1.678M2 22l11.464-11.464a5 5 0 1 0 7.073-7.073 5 5 0 0 0-7.072 7.073" />
    </>
  ),
  'calendar': (
    <>
      <path d="M10.8 4h2.4c3.08 0 4.62 0 5.797.6A5.5 5.5 0 0 1 21.4 7.002C22 8.18 22 9.72 22 12.8v.4c0 3.08 0 4.62-.6 5.797a5.5 5.5 0 0 1-2.403 2.404C17.82 22 16.28 22 13.2 22h-2.4c-3.08 0-4.62 0-5.797-.6A5.5 5.5 0 0 1 2.6 18.998C2 17.82 2 16.28 2 13.2v-.4c0-3.08 0-4.62.6-5.797A5.5 5.5 0 0 1 5.002 4.6C6.18 4 7.72 4 10.8 4M8 5 7 2m9 3 1-3M2.083 9h19.834" />
    </>
  ),
  'timeline': (
    <>
      <path d="M5 15a3 3 0 1 1 0 6 3 3 0 0 1 0-6V9a3 3 0 1 1 0-6 3 3 0 0 1 0 6m6.5-3H21m-9.5 12H21" />
    </>
  ),
  'undo': (
    <>
      <path d="M4.325 8.04c1.39-3.108 4.043-4.84 7.74-4.84 11.797 0 11.496 17.6 0 17.6a8.94 8.94 0 0 1-5.345-1.742M3.2 4.08a5.8 5.8 0 0 1 0 4.4 6.2 6.2 0 0 1 4.508 0" />
    </>
  ),
  'error': (
    <>
      <path d="M2 12a10 10 0 0 1 20 0c0 2.626-1.072 5.214-2.929 7.071A10.1 10.1 0 0 1 12 22a10.1 10.1 0 0 1-7.071-2.929A10.1 10.1 0 0 1 2 12m13-3-6 6m6 0L9 9" />
    </>
  ),
  'ai': (
    <>
      <path d="M15.078 22c1.248-5.166 2.762-6.777 6.922-8.182-4.371-1.476-5.733-3.267-6.922-8.181-1.25 5.165-2.765 6.775-6.925 8.18 4.367 1.475 5.737 3.279 6.924 8.183M5.846 11.091C6.414 8.402 7.514 7.19 9.69 6.546 7.514 5.902 6.414 4.689 5.847 2 5.302 4.572 4.274 5.872 2 6.544c2.177.645 3.277 1.858 3.846 4.547" />
    </>
  ),
  'pin': (
    <>
      <path d="m2 22 5.05-5.05m-3.027-3.038c-1.04-1.039.007-3.267 1.429-3.356 4.026-.257 5.565-.954 7.963-3.321 1.491-1.472.211-7.179 2.836-4.554l5.067 5.069c2.627 2.62-3.082 1.344-4.554 2.835-2.366 2.398-3.067 3.937-3.32 7.962-.089 1.424-2.317 2.47-3.358 1.429z" />
    </>
  ),
  'filter': (
    <>
      <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3h15A2.5 2.5 0 0 1 22 5.5c0 4-7 5-7 9.5v3c0 .932 0 1.398-.152 1.765a2 2 0 0 1-1.083 1.083C13.398 21 12.932 21 12 21s-1.398 0-1.765-.152a2 2 0 0 1-1.083-1.083C9 19.398 9 18.932 9 18v-3c0-4.5-7-5.5-7-9.5" />
      <path d="M2.943 7.866c5.643 1.345 12.471 1.345 18.114 0" />
    </>
  ),
  'sort': (
    <>
      <path d="M7 20V4m-4 6a8.64 8.64 0 0 0 2.974-3.639L7 4l1.026 2.361A8.64 8.64 0 0 0 11 10m6-6v16m4-6a8.64 8.64 0 0 0-2.974 3.639L17 20l-1.026-2.361A8.64 8.64 0 0 0 13 14" />
    </>
  ),
};

export const ICON_NAMES = Object.keys(paths) as IconName[];

// Coppie di stato dello stesso controllo: stessa griglia e ancoraggio,
// morph geometrico dove i tracciati lo permettono, crossfade altrimenti.
export const ICON_STATE_PAIRS: ReadonlyArray<readonly [IconName, IconName]> = [
  ['bookmark', 'bookmark-check'],
  ['copy', 'check'],
  ['plus', 'close'],
  ['chevron-down', 'chevron-up'],
  ['sun', 'moon'],
  ['eye', 'eye-off']
];

type IconProps = {
  name: IconName;
  size?: number;
  className?: string;
  title?: string;
};

export function Icon({ name, size = 16, className, title }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title && <title>{title}</title>}
      {paths[name]}
    </svg>
  );
}

// Cambio icona di stato: crossfade con scala sobria, interrompibile per
// costruzione (il nuovo stato sostituisce subito il precedente).
export function IconSwap({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <span className={`icon-swap${className ? ` ${className}` : ''}`} aria-hidden="true">
      <Icon key={name} name={name} size={size} className="icon-swap__icon" />
    </span>
  );
}
