import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet';
import { useSearchParams } from 'react-router-dom';
import 'leaflet/dist/leaflet.css';
import { fetchInterventions, fetchMapBuildings } from '../services/api';
import { useAsyncData } from '../hooks/useAsyncData';
import { useSession } from '../hooks/useSession';
import { registerLabel, useTheme } from '../hooks/useTheme';
import {
  Badge,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  LoadingBlock,
  Notice,
  PageHeader,
  Panel
} from '../components/ui/primitives';
import { Icon } from '../components/ui/Icon';
import { BuildingDetails } from '../components/map/BuildingDetails';
import { GoogleNativeMap } from '../components/map/GoogleNativeMap';
import {
  DEFAULT_CENTER,
  GOOGLE_MAPS_KEY,
  STATE_LEGEND,
  STATE_META,
  STATE_ORDER,
  STATE_PATH,
  STATE_STROKE,
  TILES,
  markerRadius,
  markerRadiusAtZoom
} from '../lib/mapConfig';
import type { BuildingRow, BuildingState, MapBaseLayer } from '../lib/mapConfig';
import { formatNumber } from '../lib/format';
import { selectedCountLabel } from '../lib/labels';
import type { Building, InterventionOption } from '../types';
import { ContextMenu, MenuButton, openOnContextMenu } from '../components/ui/ContextMenu';
import type { ContextMenuState } from '../components/ui/ContextMenu';
import { useContextActions } from '../hooks/useContextActions';
import { useHoverIntent } from '../lib/hoverIntent';
import '../styles/pages/map.css';

// Richiesta esplicita di centratura, separata dalla selezione: il nonce
// cresce a ogni attivazione, così centrare di nuovo lo stesso edificio
// (già selezionato, dopo pan/zoom manuali) sposta comunque la vista.
// Legarla al cambio di selezione rendeva «Centra sulla mappa» senza
// effetto proprio quando serviva: edificio già selezionato, vista altrove.
export interface FocusRequest {
  buildingId: string;
  nonce: number;
}

function MapController({
  focusBuilding,
  focusNonce,
  onZoom
}: {
  focusBuilding: Building | null;
  focusNonce: number;
  onZoom: (zoom: number) => void;
}) {
  const map = useMap();
  useEffect(() => {
    const sync = () => onZoom(map.getZoom());
    map.on?.('zoomend', sync);
    return () => { map.off?.('zoomend', sync); };
  }, [map, onZoom]);

  useEffect(() => {
    if (typeof map?.invalidateSize === "function") {
      map.invalidateSize();
      const t1 = setTimeout(() => map.invalidateSize(), 150);
      const t2 = setTimeout(() => map.invalidateSize(), 500);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
  }, [map]);

  useEffect(() => {
    if (
      !focusBuilding ||
      !Number.isFinite(focusBuilding.latitude) ||
      !Number.isFinite(focusBuilding.longitude)
    ) {
      return;
    }
    const center: [number, number] = [focusBuilding.latitude, focusBuilding.longitude];
    const zoom = Math.max(map.getZoom(), 15);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      map.setView(center, zoom);
    } else {
      map.flyTo(center, zoom, { duration: 0.6 });
    }
  }, [focusBuilding, focusNonce, map]);
  return null;
}


// Anteprima edificio: larghezza contenuta, flip a destra se a sinistra non
// c'è spazio, clamp dentro il viewport con margine di 8px su ogni lato.
export const HOVER_CARD_WIDTH = 264;
const HOVER_EDGE = 8;

export function hoverCardPosition(
  anchor: { left: number; right: number; top: number },
  viewport: { width: number; height: number },
  cardHeight = 0
): { top: number; left: number } {
  const width = Math.min(HOVER_CARD_WIDTH, viewport.width - HOVER_EDGE * 2);
  let left = anchor.left - width - 16;
  if (left < HOVER_EDGE) left = anchor.right + 16;
  left = Math.min(Math.max(HOVER_EDGE, left), Math.max(HOVER_EDGE, viewport.width - width - HOVER_EDGE));
  const maxTop = Math.max(HOVER_EDGE, viewport.height - cardHeight - HOVER_EDGE);
  const top = Math.min(Math.max(HOVER_EDGE, anchor.top), maxTop);
  return { top, left };
}

const EMPTY_BUILDINGS: Building[] = [];
const EMPTY_OPTIONS: InterventionOption[] = [];

export default function MapPage() {
  const { theme } = useTheme();
  const session = useSession();
  const buildingsQuery = useAsyncData(fetchMapBuildings, []);
  const interventionsQuery = useAsyncData(() => fetchInterventions(), []);

  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get('building'));
  // Arrivo da «Mostra sulla mappa» di un'altra pagina (?building=<id>):
  // la centratura iniziale è già una richiesta, parte quando i dati arrivano.
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(() => {
    const buildingId = searchParams.get('building');
    return buildingId ? { buildingId, nonce: 0 } : null;
  });
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [stateFilter, setStateFilter] = useState<BuildingState | 'all'>('all');
  // Con chiave presente Google Maps è il livello principale; OSM resta
  // fallback automatico (senza chiave o errore) e scelta manuale salvata.
  const [baseLayer, setBaseLayer] = useState<MapBaseLayer>(() =>
    GOOGLE_MAPS_KEY && window.localStorage.getItem('tepo:map-layer') !== 'osm'
      ? 'google'
      : 'osm'
  );
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [mapZoom, setMapZoom] = useState(14);
  const chooseBaseLayer = (layer: MapBaseLayer) => {
    setBaseLayer(layer);
    if (layer === 'google') setGoogleError(null);
    try {
      window.localStorage.setItem('tepo:map-layer', layer);
    } catch {
      // localStorage può essere negato: la scelta vale per la sessione.
    }
  };
  const onGoogleError = useCallback((reason: string) => {
    setGoogleError(reason);
    setBaseLayer('osm');
  }, []);
  const { buildingItems } = useContextActions();
  const [hoverCard, setHoverCard] = useState<{ id: string; top: number; left: number } | null>(null);
  const hoverPanelRef = useRef<HTMLDivElement>(null);
  const hoverIntent = useHoverIntent({
    activeId: hoverCard?.id ?? null,
    panelRef: hoverPanelRef,
    onActivate: (id, event) => {
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      const pos = hoverCardPosition(rect, { width: window.innerWidth, height: window.innerHeight });
      setHoverCard({ id, ...pos });
    },
    onClose: () => setHoverCard(null)
  });
  const listRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  // Clamp verticale con l'altezza reale della scheda: mai fuori dal viewport.
  useLayoutEffect(() => {
    if (!hoverCard) return;
    const node = hoverPanelRef.current;
    if (!node) return;
    const maxTop = Math.max(8, window.innerHeight - node.offsetHeight - 8);
    const maxLeft = Math.max(8, window.innerWidth - node.offsetWidth - 8);
    const top = Math.min(Math.max(8, hoverCard.top), maxTop);
    const left = Math.min(Math.max(8, hoverCard.left), maxLeft);
    if (top !== hoverCard.top || left !== hoverCard.left) {
      setHoverCard({ ...hoverCard, top, left });
    }
  }, [hoverCard]);

  useEffect(() => {
    if (!hoverCard) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHoverCard(null);
    };
    // Tap/click fuori dalla scheda la chiude (mobile incluso): dentro
    // scheda o sulla voce edificio non chiude, ci pensano hover e azioni.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && hoverPanelRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('.map-list__item')) return;
      setHoverCard(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [hoverCard]);

  const buildings = buildingsQuery.data ?? EMPTY_BUILDINGS;
  const options = interventionsQuery.data ?? EMPTY_OPTIONS;
  const result = session.last?.result ?? null;

  const optionsByBuilding = useMemo(() => {
    const map = new Map<string, InterventionOption[]>();
    for (const option of options) {
      const list = map.get(option.buildingId);
      if (list) list.push(option);
      else map.set(option.buildingId, [option]);
    }
    return map;
  }, [options]);

  const selectedIds = useMemo(
    () => new Set(result?.selectedOptionsId ?? []),
    [result]
  );
  const excludedIds = useMemo(
    () => new Set(result?.excludedOptionsId ?? []),
    [result]
  );

  const rows = useMemo<BuildingRow[]>(() => {
    return buildings.map((building) => {
      const optionsForBuilding = optionsByBuilding.get(building.id) ?? [];
      const catalogInvestmentCents = optionsForBuilding.reduce(
        (total, option) => total + option.investmentCostCents,
        0
      );
      const selectedForBuilding = result
        ? optionsForBuilding.filter((option) => selectedIds.has(option.id))
        : [];
      const selectedInvestmentCents = selectedForBuilding.reduce(
        (total, option) => total + option.investmentCostCents,
        0
      );
      const hasExcluded = result
        ? optionsForBuilding.some((option) => excludedIds.has(option.id))
        : false;

      let state: BuildingState = 'not-evaluated';
      if (result) {
        if (selectedForBuilding.length > 0 && hasExcluded) state = 'mixed';
        else if (selectedForBuilding.length > 0) state = 'selected';
        else if (hasExcluded) state = 'excluded';
      }

      return {
        building,
        state,
        optionCount: optionsForBuilding.length,
        selectedCount: selectedForBuilding.length,
        catalogInvestmentCents,
        selectedInvestmentCents,
        sizingValueCents:
          selectedInvestmentCents > 0 ? selectedInvestmentCents : catalogInvestmentCents
      };
    });
  }, [buildings, optionsByBuilding, result, selectedIds, excludedIds]);

  const maxSizingCents = useMemo(
    () => rows.reduce((max, row) => Math.max(max, row.sizingValueCents), 0),
    [rows]
  );

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((row) =>
      [
        row.building.name,
        row.building.address ?? '',
        row.building.municipality ?? '',
        row.building.buildingType ?? ''
      ].some((value) => value.toLowerCase().includes(query))
    );
  }, [rows, search]);

  const selectedRow = useMemo(
    () => rows.find((row) => row.building.id === selectedId) ?? null,
    [rows, selectedId]
  );

  const focusBuilding = useMemo(
    () => rows.find((row) => row.building.id === focusRequest?.buildingId)?.building ?? null,
    [rows, focusRequest]
  );

  const center = useMemo<[number, number]>(() => {
    if (rows.length === 0) return DEFAULT_CENTER;
    const latitude =
      rows.reduce((total, row) => total + row.building.latitude, 0) / rows.length;
    const longitude =
      rows.reduce((total, row) => total + row.building.longitude, 0) / rows.length;
    return [latitude, longitude];
  }, [rows]);

  const tiles = TILES[theme];

  const openBuildingMenu = (
    row: BuildingRow,
    x: number,
    y: number,
    returnTo: HTMLElement | null
  ) =>
    setMenu({
      x,
      y,
      returnTo,
      label: `Azioni per ${row.building.name}`,
      items: buildingItems(
        row.building,
        (optionsByBuilding.get(row.building.id) ?? []).map((option) => option.id),
        {
          detailLabel: 'Dettaglio edificio',
          mapLabel: 'Centra sulla mappa',
          onDetail: () => selectBuilding(row.building.id)
        }
      ).map((item) =>
        item.id === 'mappa'
          ? { ...item, onSelect: () => centerBuilding(row.building.id) }
          : item
      )
    });

  const selectBuilding = (buildingId: string) => {
    setSelectedId(buildingId);
    const node = listRefs.current.get(buildingId);
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest' });
    }
  };

  // Selezione + centratura esplicita: ogni chiamata sposta la vista,
  // anche sullo stesso edificio già selezionato.
  const centerBuilding = (buildingId: string) => {
    selectBuilding(buildingId);
    setFocusRequest((previous) => ({
      buildingId,
      nonce: (previous?.nonce ?? 0) + 1
    }));
  };

  return (
    <div className="page map-page">
      <PageHeader
        eyebrow="Sezione 08 · Dati"
        title="Mappa degli edifici"
        subtitle="Planimetria tecnica degli edifici del dataset demo. La dimensione del marcatore rappresenta l'investimento; colore, contorno e chip testuali descrivono lo stato rispetto all'ultimo risultato in sessione."
        actions={
          <Badge tone="info" dot>
            Tema: {registerLabel(theme)}
          </Badge>
        }
      />

      {buildingsQuery.error ? (
        <ErrorState
          error={buildingsQuery.error}
          title="Mappa non disponibile"
          hint="Verifica che il backend sia in esecuzione e riprova."
          onRetry={buildingsQuery.reload}
        />
      ) : (
        <section className="map-layout" aria-label="Mappa ed elenco degli edifici">
          <div className="stack">
            <Panel
              title="Planimetria"
              subtitle={`${baseLayer === 'google' ? 'Google Maps' : tiles.label} · edifici sul territorio di Trento`}
              flush
            >
              {!buildingsQuery.loading && rows.length > 0 && (
                <div className="map-toolbar" role="toolbar" aria-label="Filtri di stato della mappa">
                  <span className="map-toolbar__label">
                    <Icon name="filter" size={13} /> Stato
                  </span>
                  <button
                    type="button"
                    className="map-toolbar__btn"
                    aria-pressed={stateFilter === 'all'}
                    onClick={() => setStateFilter('all')}
                  >
                    Tutti
                  </button>
                  {STATE_ORDER.map((state) => (
                    <button
                      key={state}
                      type="button"
                      className="map-toolbar__btn"
                      aria-pressed={stateFilter === state}
                      onClick={() => setStateFilter(state)}
                    >
                      {STATE_META[state].label}
                    </button>
                  ))}
                </div>
              )}
              {!buildingsQuery.loading && rows.length > 0 && (
                <div className="map-layer-row" role="group" aria-label="Livello base della mappa">
                  <span className="map-toolbar__label">
                    <Icon name="layers" size={13} /> Livello
                  </span>
                  <button
                    type="button"
                    className="map-toolbar__btn"
                    aria-pressed={baseLayer === 'osm'}
                    onClick={() => chooseBaseLayer('osm')}
                  >
                    OpenStreetMap
                  </button>
                  <button
                    type="button"
                    className="map-toolbar__btn"
                    aria-pressed={baseLayer === 'google'}
                    disabled={!GOOGLE_MAPS_KEY}
                    title={
                      GOOGLE_MAPS_KEY
                        ? 'Livello base Google Maps'
                        : 'Google Maps non configurato: manca la chiave VITE_GOOGLE_MAPS_API_KEY'
                    }
                    onClick={() => chooseBaseLayer('google')}
                  >
                    Google Maps
                  </button>
                </div>
              )}
              {googleError && (
                <div className="map-layer-notice">
                  <Notice tone="warn" title="Google Maps non disponibile">
                    {googleError}. È mostrato il livello OpenStreetMap.
                  </Notice>
                </div>
              )}
              <div className="map-canvas" role="region" aria-label="Mappa degli edifici">
                {buildingsQuery.loading ? (
                  <LoadingBlock rows={3} label="Caricamento edifici sulla mappa" />
                ) : rows.length === 0 ? (
                  <EmptyState title="Nessun edificio da mostrare">
                    Il catalogo demo non contiene edifici georeferenziati.
                  </EmptyState>
                ) : baseLayer === 'google' && GOOGLE_MAPS_KEY ? (
                  <GoogleNativeMap
                    apiKey={GOOGLE_MAPS_KEY}
                    theme={theme}
                    rows={rows.filter(
                      (row) => stateFilter === 'all' || row.state === stateFilter
                    )}
                    maxSizingCents={maxSizingCents}
                    center={center}
                    focusBuildingId={focusRequest?.buildingId ?? null}
                    focusNonce={focusRequest?.nonce ?? 0}
                    onError={onGoogleError}
                    onSelect={selectBuilding}
                    onMenu={(row, x, y) => openBuildingMenu(row, x, y, null)}
                  />
                ) : (
                  <MapContainer
                    center={center}
                    zoom={14}
                    minZoom={12}
                    maxZoom={18}
                    scrollWheelZoom
                    className="map-canvas__leaflet"
                    style={{ height: "100%", width: "100%", minHeight: "520px" }}
                  >
                    <TileLayer
                      key={`tile-${theme}`}
                      url={tiles.url}
                      attribution={tiles.attribution}
                      className={tiles.className}
                      maxZoom={18}
                      minZoom={12}
                    />
                    <MapController
                      focusBuilding={focusBuilding}
                      focusNonce={focusRequest?.nonce ?? 0}
                      onZoom={setMapZoom}
                    />
                    {rows
                      .filter((row) => stateFilter === 'all' || row.state === stateFilter)
                      .map((row) => {
                      const stroke = STATE_STROKE[row.state][theme];
                      const path = STATE_PATH[row.state];
                      return (
                        <CircleMarker
                          key={row.building.id}
                          center={[row.building.latitude, row.building.longitude]}
                          radius={markerRadiusAtZoom(markerRadius(row.sizingValueCents, maxSizingCents), mapZoom)}
                          pathOptions={{
                            color: stroke,
                            fillColor: stroke,
                            fillOpacity: path.fillOpacity,
                            weight: path.weight,
                            dashArray: path.dashArray,
                            opacity: 1,
                            className: 'map-marker'
                          }}
                          eventHandlers={{
                            click: () => selectBuilding(row.building.id),
                            contextmenu: (event) => {
                              event.originalEvent.preventDefault();
                              openBuildingMenu(
                                row,
                                event.originalEvent.clientX,
                                event.originalEvent.clientY,
                                null
                              );
                            }
                          }}
                        >
                          <Popup closeButton autoClose closeOnEscapeKey>
                            <div className="map-popup">
                              <strong className="map-popup__title">{row.building.name}</strong>
                              <div className="map-popup__meta">
                                {row.building.address && <span>{row.building.address}</span>}
                                <span>
                                  {row.building.buildingType}
                                  {row.building.surfaceM2 != null
                                    ? ` · ${formatNumber(row.building.surfaceM2)} m²`
                                    : ''}
                                </span>
                              </div>
                              <div className="map-popup__status">
                                <Badge tone={STATE_META[row.state].tone}>
                                  {STATE_META[row.state].label}
                                </Badge>
                              </div>
                              <div className="map-popup__actions">
                                <button
                                  type="button"
                                  className="btn btn--secondary btn--sm"
                                  onClick={() => selectBuilding(row.building.id)}
                                >
                                  Dettagli interventi ({row.optionCount})
                                </button>
                                <MenuButton
                                  label={`Azioni per ${row.building.name}`}
                                  onOpen={(x, y, returnTo) =>
                                    openBuildingMenu(row, x, y, returnTo)
                                  }
                                />
                              </div>
                            </div>
                          </Popup>
                        </CircleMarker>
                      );
                    })}
                  </MapContainer>
                )}
              </div>
            </Panel>

            <Panel
              title="Legenda"
              subtitle="Colore, contorno e dimensione codificano lo stato dell'edificio."
            >
              <ul className="map-legend" aria-label="Legenda degli stati">
                {STATE_ORDER.map((state) => (
                  <li className="map-legend__item" key={state}>
                    <span
                      className={`map-legend__swatch map-legend__swatch--${state}`}
                      aria-hidden="true"
                    />
                    <span>
                      <strong>{STATE_META[state].label}</strong>
                      <span className="map-legend__shape">{STATE_LEGEND[state]}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="map-legend__note">
                <span className="map-legend__size" aria-hidden="true" />
                Dimensione del marcatore: investimento selezionato dell'edificio. In assenza di un
                risultato in sessione si usa l'investimento di catalogo.
              </p>
            </Panel>
          </div>

          <aside className="stack map-layout__side">
            <Panel
              title="Edifici"
              subtitle={`${filteredRows.length} di ${rows.length} edifici`}
            >
              <Field label="Cerca edificio" htmlFor="map-search" help="Nome, indirizzo, comune o tipologia.">
                <span className="map-search">
                  <span className="map-search__icon" aria-hidden="true">
                    <Icon name="search" size={14} />
                  </span>
                  <input
                    id="map-search"
                    className="input map-search__input"
                    type="search"
                    placeholder="Es. Scuola demo"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </span>
              </Field>

              {interventionsQuery.error && (
                <div className="map-list__notice">
                  <Notice tone="warn" title="Interventi non disponibili">
                    L'elenco degli interventi non è raggiungibile: gli edifici restano visibili, ma
                    senza conteggi né dettaglio delle opzioni.
                  </Notice>
                </div>
              )}

              {buildingsQuery.loading ? (
                <LoadingBlock rows={4} label="Caricamento elenco edifici" />
              ) : filteredRows.length === 0 ? (
                <EmptyState
                  title={
                    rows.length === 0
                      ? 'Nessun edificio disponibile'
                      : 'Nessun edificio corrisponde alla ricerca'
                  }
                  action={
                    search ? (
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => setSearch('')}
                      >
                        Azzera ricerca
                      </button>
                    ) : undefined
                  }
                >
                  {rows.length === 0
                    ? 'Il dataset demo non contiene edifici.'
                    : 'Prova con un nome, un indirizzo o una tipologia diversa.'}
                </EmptyState>
              ) : (
                <ul className="map-list" aria-label="Elenco degli edifici" {...hoverIntent.containerProps}>
                  {filteredRows.map((row) => {
                    const isSelected = row.building.id === selectedId;
                    return (
                      <li
                        key={row.building.id}
                        className="map-list__row"
                        onContextMenu={openOnContextMenu((x, y, returnTo) =>
                          openBuildingMenu(row, x, y, returnTo)
                        )}
                      >
                        <button
                          type="button"
                          className={`map-list__item${isSelected ? ' is-selected' : ''}`}
                          aria-pressed={isSelected}
                          {...hoverIntent.triggerProps(row.building.id)}
                          onClick={() => centerBuilding(row.building.id)}
                          ref={(node) => {
                            if (node) listRefs.current.set(row.building.id, node);
                            else listRefs.current.delete(row.building.id);
                          }}
                        >
                          <span className="map-list__name">{row.building.name}</span>
                          <span className="map-list__meta">
                            {row.building.buildingType ?? 'Tipologia non indicata'} ·{' '}
                            {selectedCountLabel(row.optionCount)}
                          </span>
                          <span className="map-list__meta">
                            {row.building.address ?? 'Indirizzo non disponibile'}
                          </span>
                          <span className="map-list__tags">
                            <Chip tone={STATE_META[row.state].tone}>
                              {STATE_META[row.state].label}
                            </Chip>
                            {row.selectedCount > 0 && (
                              <Chip tone="accent">{selectedCountLabel(row.selectedCount)}</Chip>
                            )}
                          </span>
                        </button>
                        <MenuButton
                          label={`Azioni per ${row.building.name}`}
                          onOpen={(x, y, returnTo) => openBuildingMenu(row, x, y, returnTo)}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            <Panel title="Dettaglio edificio" subtitle={selectedRow?.building.name}>
              {selectedRow ? (
                <BuildingDetails
                  row={selectedRow}
                  options={options}
                  result={result}
                  selectedIds={selectedIds}
                  excludedIds={excludedIds}
                />
              ) : (
                <p className="hint">
                  Seleziona un edificio dall'elenco o dalla mappa per leggere indirizzo, stato e
                  interventi di catalogo.
                </p>
              )}
            </Panel>
          </aside>
        </section>
      )}
      {hoverCard && (() => {
        const row = rows.find((r) => r.building.id === hoverCard.id);
        if (!row) return null;
        // Come nel menu contestuale: «Centra sulla mappa» centra davvero.
        // L'azione condivisa naviga a /map?building=<id>, ma siamo già
        // sulla mappa e il parametro si legge solo al primo caricamento:
        // da anteprima non succedeva nulla.
        const items = buildingItems(
          row.building,
          (optionsByBuilding.get(row.building.id) ?? []).map((option) => option.id),
          { detailLabel: 'Dettaglio edificio', mapLabel: 'Centra sulla mappa', onDetail: () => selectBuilding(row.building.id) }
        ).map((item) =>
          item.id === 'mappa'
            ? { ...item, onSelect: () => centerBuilding(row.building.id) }
            : item
        );
        return (
          <div
            ref={hoverPanelRef}
            className="hover-card"
            style={{ top: hoverCard.top, left: hoverCard.left }}
            {...hoverIntent.panelProps}
          >
            <strong>{row.building.name}</strong>
            <span className="map-list__meta">
              {row.building.buildingType ?? 'Tipologia non indicata'} · {selectedCountLabel(row.optionCount)}
            </span>
            <div className="hover-card__actions">
              {items.filter((item) => !item.disabled).map((item) => (
                <button key={item.id} type="button" className="btn btn--ghost btn--sm" onClick={() => { item.onSelect(); setHoverCard(null); }}>
                  {item.icon && <Icon name={item.icon} size={14} />} {item.label}
                </button>
              ))}
            </div>
          </div>
        );
      })()}
      <ContextMenu state={menu} onClose={() => setMenu(null)} />
    </div>
  );
}
