import { useEffect, useRef, useState } from 'react';
import type { Theme } from '../../hooks/useTheme';
import {
  STATE_META,
  STATE_PATH,
  STATE_STROKE,
  markerRadius,
  markerRadiusAtZoom
} from '../../lib/mapConfig';
import type { BuildingRow } from '../../lib/mapConfig';
import { formatNumber } from '../../lib/format';
import { GOOGLE_DARK_STYLES, loadGoogleMaps } from './GoogleBaseLayer';
import type { GoogleMapsApi } from './GoogleBaseLayer';

// Mappa Google nativa: base, cerchi e scheda sono oggetti Google Maps,
// quindi pan/zoom li muove la stessa proiezione senza sincronizzazioni
// con Leaflet. OpenStreetMap resta su Leaflet con CircleMarker nativi.
export function googleMarkerOptions(
  row: BuildingRow,
  maxSizingCents: number,
  theme: Theme,
  zoom = 14
): Record<string, unknown> {
  const stroke = STATE_STROKE[row.state][theme];
  const path = STATE_PATH[row.state];
  return {
    position: { lat: row.building.latitude, lng: row.building.longitude },
    // Marker a dimensione schermo costante (pixel), non cerchio geografico:
    // a zoom alto non diventa enorme, a zoom città resta visibile.
    icon: {
      path: 'M 0,0 m -1,0 a 1,1 0 1,0 2,0 a 1,1 0 1,0 -2,0',
      scale: markerRadiusAtZoom(markerRadius(row.sizingValueCents, maxSizingCents), zoom),
      fillColor: stroke,
      fillOpacity: Math.max(path.fillOpacity, 0.72),
      strokeColor: theme === 'dark' ? '#101418' : '#ffffff',
      strokeWeight: 2
    },
    clickable: true,
    optimized: false,
    title: row.building.name
  };
}

export function GoogleNativeMap({
  apiKey,
  theme,
  rows,
  maxSizingCents,
  center,
  focusBuildingId,
  focusNonce,
  onError,
  onSelect,
  onMenu
}: {
  apiKey: string;
  theme: Theme;
  rows: BuildingRow[];
  maxSizingCents: number;
  center: [number, number];
  focusBuildingId: string | null;
  focusNonce: number;
  onError: (reason: string) => void;
  onSelect: (buildingId: string) => void;
  onMenu: (row: BuildingRow, x: number, y: number) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<InstanceType<GoogleMapsApi['Map']> | null>(null);
  const apiRef = useRef<GoogleMapsApi | null>(null);
  const circlesRef = useRef<Array<InstanceType<GoogleMapsApi['Marker']>>>([]);
  const infoRef = useRef<InstanceType<GoogleMapsApi['InfoWindow']> | null>(null);
  const callbacksRef = useRef({ onSelect, onMenu, onError });
  callbacksRef.current = { onSelect, onMenu, onError };
  const centerRef = useRef(center);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadGoogleMaps(apiKey)
      .catch(
        () =>
          new Promise<GoogleMapsApi>((resolve, reject) => {
            window.setTimeout(() => loadGoogleMaps(apiKey).then(resolve, reject), 600);
          })
      )
      .then((api) => {
        if (cancelled || !hostRef.current) return;
        apiRef.current = api;
        mapRef.current = new api.Map(hostRef.current, {
          center: { lat: centerRef.current[0], lng: centerRef.current[1] },
          zoom: 14,
          minZoom: 12,
          maxZoom: 18,
          backgroundColor: theme === 'dark' ? '#242f3e' : '#e8e3d9',
          mapTypeId: 'roadmap',
          gestureHandling: 'greedy',
          clickableIcons: false,
          styles: theme === 'dark' ? GOOGLE_DARK_STYLES : undefined
        });
        infoRef.current = new api.InfoWindow();
        setReady(true);
        window.gm_authFailure = () => {
          if (!cancelled) {
            callbacksRef.current.onError(
              'chiave Google Maps rifiutata: controllare restrizioni referrer ' +
                '(https://tepo.onrender.com/*), Maps JavaScript API abilitata e fatturazione'
            );
          }
        };
      })
      .catch((error: unknown) => {
        const reason =
          error instanceof Error ? error.message : 'errore sconosciuto Google Maps';
        console.warn('[TEPO mappa]', reason);
        if (!cancelled) callbacksRef.current.onError(reason);
      });
    return () => {
      cancelled = true;
      circlesRef.current.forEach((circle) => circle.setMap(null));
      circlesRef.current = [];
      infoRef.current?.close();
      mapRef.current = null;
    };
    // Tema applicato alla creazione; il cambio tema ricrea la mappa.
  }, [apiKey, theme]);

  useEffect(() => {
    const api = apiRef.current;
    const map = mapRef.current;
    if (!api || !map) return;
    circlesRef.current.forEach((circle) => circle.setMap(null));
    circlesRef.current = rows.map((row) => {
      const circle = new api.Marker({
        ...googleMarkerOptions(row, maxSizingCents, theme),
        map
      });
      circle.addListener('click', () => {
        callbacksRef.current.onSelect(row.building.id);
        const info = infoRef.current;
        if (!info) return;
        const content = document.createElement('div');
        content.className = 'map-popup';
        const title = document.createElement('strong');
        title.className = 'map-popup__title';
        title.textContent = row.building.name;
        const meta = document.createElement('div');
        meta.className = 'map-popup__meta';
        meta.textContent = [
          row.building.address,
          row.building.buildingType,
          row.building.surfaceM2 != null
            ? `${formatNumber(row.building.surfaceM2)} m²`
            : null,
          STATE_META[row.state].label
        ]
          .filter(Boolean)
          .join(' · ');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn--secondary btn--sm';
        button.textContent = `Dettagli interventi (${row.optionCount})`;
        button.addEventListener('click', () =>
          callbacksRef.current.onSelect(row.building.id)
        );
        content.append(title, meta, button);
        info.setContent(content);
        info.setPosition({
          lat: row.building.latitude,
          lng: row.building.longitude
        });
        info.open({ map });
      });
      circle.addListener('rightclick', (event: unknown) => {
        const domEvent = (event as { domEvent?: MouseEvent }).domEvent;
        callbacksRef.current.onMenu(
          row,
          domEvent?.clientX ?? window.innerWidth / 2,
          domEvent?.clientY ?? window.innerHeight / 2
        );
      });
      return circle;
    });
    const syncZoom = () => {
      const zoom = map.getZoom();
      circlesRef.current.forEach((marker, index) => {
        const options = googleMarkerOptions(rows[index], maxSizingCents, theme, zoom);
        marker.setIcon(options.icon as Record<string, unknown>);
      });
    };
    map.addListener('zoom_changed', syncZoom);
    syncZoom();
  }, [rows, maxSizingCents, theme, ready]);

  useEffect(() => {
    if (!focusBuildingId || !mapRef.current) return;
    const row = rows.find((item) => item.building.id === focusBuildingId);
    if (!row) return;
    mapRef.current.panTo({
      lat: row.building.latitude,
      lng: row.building.longitude
    });
    mapRef.current.setZoom(Math.max(mapRef.current.getZoom(), 15));
  }, [focusBuildingId, focusNonce, rows, ready]);

  return (
    <div
      ref={hostRef}
      className="map-canvas__google"
      style={{ height: '100%', width: '100%', minHeight: '520px' }}
      role="application"
      aria-label="Mappa Google Maps degli edifici"
    />
  );
}
