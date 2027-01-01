import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import type { Theme } from '../../hooks/useTheme';

// Livello base Google Maps (Maps JavaScript API ufficiale) sotto i marcatori
// Leaflet: Leaflet resta padrone di pan, zoom, marcatori, popup e menu;
// la mappa Google segue centro e zoom e mostra la sua attribuzione.
// Niente tile Google fuori dall'API: non è consentito dai termini Google.
//
// Allineamento: il contenitore Google vive nel tile pane di Leaflet, non
// fuori dal map pane. Così il pan (transform del map pane) sposta base e
// marcatori insieme, e durante l'animazione di zoom il contenitore riceve
// la stessa transform translate+scale dei layer tile (evento zoomanim):
// sincronizzare solo centro/zoom intero a eventi move/zoom lasciava i
// cerchi sfalsati rispetto alla base per tutta l'animazione.

export type GoogleMapsApi = {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => {
    setCenter: (center: { lat: number; lng: number }) => void;
    setZoom: (zoom: number) => void;
    getZoom: () => number;
    panTo: (center: { lat: number; lng: number }) => void;
    setOptions: (options: Record<string, unknown>) => void;
    addListener: (event: string, handler: () => void) => void;
  };
  Marker: new (options: Record<string, unknown>) => {
    setMap: (map: unknown) => void;
    addListener: (event: string, handler: (event: unknown) => void) => void;
    setIcon: (icon: Record<string, unknown>) => void;
  };
  InfoWindow: new (options?: Record<string, unknown>) => {
    setContent: (content: Node | string) => void;
    setPosition: (position: { lat: number; lng: number }) => void;
    open: (options: { map: unknown }) => void;
    close: () => void;
  };
  event: {
    trigger: (instance: unknown, eventName: string) => void;
    clearInstanceListeners: (instance: unknown) => void;
  };
};

declare global {
  interface Window {
    google?: { maps?: GoogleMapsApi };
    gm_authFailure?: () => void;
    __tepoGoogleMapsReady?: () => void;
  }
}

let loaderPromise: Promise<GoogleMapsApi> | null = null;

// Carica la Maps JavaScript API una sola volta. Rigetta se lo script non
// arriva, se la chiave viene rifiutata (gm_authFailure) o dopo il timeout:
// chi chiama ricade su OpenStreetMap.
export function loadGoogleMaps(apiKey: string, timeoutMs = 12_000): Promise<GoogleMapsApi> {
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (loaderPromise) return loaderPromise;
  loaderPromise = new Promise<GoogleMapsApi>((resolve, reject) => {
    const fail = (error: Error) => {
      window.clearTimeout(timer);
      loaderPromise = null;
      reject(error);
    };
    const timer = window.setTimeout(
      () => fail(new Error('timeout nel caricamento di Google Maps (rete o CSP)')),
      timeoutMs
    );
    // loading=async richiede la callback: a script.onload google.maps è
    // ancora un oggetto vuoto senza Map, risolvere lì faceva fallire la
    // costruzione della mappa e scattare il fallback OSM.
    window.__tepoGoogleMapsReady = () => {
      if (window.google?.maps?.Map) {
        window.clearTimeout(timer);
        resolve(window.google.maps);
      } else {
        fail(new Error('Google Maps caricato senza API mappa disponibile'));
      }
    };
    window.gm_authFailure = () =>
      fail(
        new Error(
          'chiave Google Maps rifiutata: controllare restrizioni referrer ' +
            '(https://tepo.onrender.com/*), Maps JavaScript API abilitata e fatturazione'
        )
      );
    const script = document.createElement('script');
    script.src =
      'https://maps.googleapis.com/maps/api/js?key=' +
      encodeURIComponent(apiKey) +
      '&v=weekly&loading=async&callback=__tepoGoogleMapsReady';
    script.async = true;
    script.onerror = () =>
      fail(new Error('caricamento script Google Maps fallito (rete o CSP)'));
    document.head.appendChild(script);
  });
  return loaderPromise;
}

// Stile scuro ufficiale Google (versione compatta), per il tema Scuro.
export const GOOGLE_DARK_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#242f3e' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#242f3e' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#746855' }] },
  { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#d59563' }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#d59563' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#263c3f' }] },
  { featureType: 'poi.park', elementType: 'labels.text.fill', stylers: [{ color: '#6b9a76' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#38414e' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#212a37' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#9ca5b3' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#746855' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#1f2835' }] },
  { featureType: 'road.highway', elementType: 'labels.text.fill', stylers: [{ color: '#f3d19c' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#2f3948' }] },
  { featureType: 'transit.station', elementType: 'labels.text.fill', stylers: [{ color: '#d59563' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#17263c' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#515c6d' }] },
  { featureType: 'water', elementType: 'labels.text.stroke', stylers: [{ color: '#17263c' }] }
];

type LayerPoint = { x: number; y: number };
type ZoomAnimMap = {
  getBounds: () => unknown;
  getZoomScale: (toZoom: number) => number;
  _latLngBoundsToNewLayerBounds: (
    bounds: unknown,
    zoom: number,
    center: { lat: number; lng: number }
  ) => { min: LayerPoint };
};

// Transform del contenitore Google durante l'animazione di zoom: stessa
// formula dei layer immagine/tile di Leaflet (offset del nuovo layer
// bounds + scala), origine in alto a sinistra.
export function googleZoomTransform(
  map: ZoomAnimMap,
  center: { lat: number; lng: number },
  zoom: number
): string {
  const offset = map._latLngBoundsToNewLayerBounds(map.getBounds(), zoom, center).min;
  const scale = map.getZoomScale(zoom);
  return `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`;
}

export function GoogleBaseLayer({
  apiKey,
  theme,
  onError
}: {
  apiKey: string;
  theme: Theme;
  onError: (reason: string) => void;
}) {
  const map = useMap();

  useEffect(() => {
    let cancelled = false;
    let container: HTMLDivElement | null = null;
    let googleMap: InstanceType<GoogleMapsApi['Map']> | null = null;
    let mapsApi: GoogleMapsApi | null = null;

    let zoomAnimating = false;
    let lastSize = '';

    // A riposo: contenitore grande quanto il viewport, posizionato sul
    // layer point dell'angolo in alto a sinistra, Google su centro/zoom
    // correnti. La posizione è in coordinate layer: il pan la sposta
    // insieme ai marcatori senza bisogno di risincronizzare.
    const rest = () => {
      if (!googleMap || !container) return;
      const size = map.getSize();
      const sizeKey = `${size.x}x${size.y}`;
      if (sizeKey !== lastSize) {
        lastSize = sizeKey;
        container.style.width = `${size.x}px`;
        container.style.height = `${size.y}px`;
        if (mapsApi) mapsApi.event.trigger(googleMap, 'resize');
      }
      const pos = map.containerPointToLayerPoint([0, 0]);
      container.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
      const center = map.getCenter();
      googleMap.setCenter({ lat: center.lat, lng: center.lng });
      googleMap.setZoom(map.getZoom());
    };
    // Animazione di zoom (rotella, doppio click, pinch): stessa transform
    // dei layer tile, niente setCenter/setZoom che farebbero saltare la base.
    const onZoomAnim = (event: { center: { lat: number; lng: number }; zoom: number }) => {
      if (!container) return;
      zoomAnimating = true;
      container.style.transform = googleZoomTransform(
        map as unknown as ZoomAnimMap,
        event.center,
        event.zoom
      );
    };
    const onZoomEnd = () => {
      zoomAnimating = false;
      rest();
    };
    const onMove = () => {
      // Pan a zoom intero: il pane sposta già base e marcatori insieme,
      // si risincronizza a moveend. Zoom frazionario (flyTo di
      // «Centra sulla mappa»): nessun zoomanim, si segue frame per frame.
      if (zoomAnimating) return;
      if (!Number.isInteger(map.getZoom())) rest();
    };

    // Primo caricamento a volte rifiutato e poi ok: un retry automatico
    // prima del fallback OSM, senza loop.
    loadGoogleMaps(apiKey)
      .catch(
        () =>
          new Promise<GoogleMapsApi>((resolve, reject) => {
            window.setTimeout(() => loadGoogleMaps(apiKey).then(resolve, reject), 600);
          })
      )
      .then((api) => {
        if (cancelled) return;
        mapsApi = api;
        container = document.createElement('div');
        container.className = 'google-base-layer leaflet-zoom-animated';
        container.setAttribute('aria-hidden', 'true');
        map.getPanes().tilePane.appendChild(container);
        const center = map.getCenter();
        googleMap = new api.Map(container, {
          center: { lat: center.lat, lng: center.lng },
          zoom: map.getZoom(),
          disableDefaultUI: true,
          gestureHandling: 'none',
          keyboardShortcuts: false,
          clickableIcons: false,
          styles: theme === 'dark' ? GOOGLE_DARK_STYLES : undefined
        });
        // gm_authFailure può arrivare anche dopo il caricamento: senza
        // questo aggancio la mappa resterebbe vuota senza fallback.
        window.gm_authFailure = () => {
          loaderPromise = null;
          if (!cancelled) {
            onError(
              'chiave Google Maps rifiutata: controllare restrizioni referrer ' +
                '(https://tepo.onrender.com/*), Maps JavaScript API abilitata e fatturazione'
            );
          }
        };
        rest();
        map.on('zoomanim', onZoomAnim);
        map.on('zoomend', onZoomEnd);
        map.on('move', onMove);
        map.on('moveend resize', rest);
      })
      .catch((error: unknown) => {
        const reason =
          error instanceof Error ? error.message : 'errore sconosciuto Google Maps';
        // Solo il motivo, mai la chiave.
        console.warn('[TEPO mappa]', reason);
        if (!cancelled) onError(reason);
      });

    return () => {
      cancelled = true;
      map.off('zoomanim', onZoomAnim);
      map.off('zoomend', onZoomEnd);
      map.off('move', onMove);
      map.off('moveend resize', rest);
      if (googleMap && mapsApi) mapsApi.event.clearInstanceListeners(googleMap);
      container?.remove();
    };
  }, [apiKey, map, onError, theme]);

  return null;
}
