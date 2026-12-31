import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import type { Theme } from '../../hooks/useTheme';

// Livello base Google Maps (Maps JavaScript API ufficiale) sotto i marcatori
// Leaflet: Leaflet resta padrone di pan, zoom, marcatori, popup e menu;
// la mappa Google segue centro e zoom e mostra la sua attribuzione.
// Niente tile Google fuori dall'API: non è consentito dai termini Google.

type GoogleMapsApi = {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => {
    setCenter: (center: { lat: number; lng: number }) => void;
    setZoom: (zoom: number) => void;
    setOptions: (options: Record<string, unknown>) => void;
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
  }
}

let loaderPromise: Promise<GoogleMapsApi> | null = null;

// Carica la Maps JavaScript API una sola volta. Rigetta se lo script non
// arriva, se la chiave viene rifiutata (gm_authFailure) o dopo il timeout:
// chi chiama ricade su OpenStreetMap.
export function loadGoogleMaps(apiKey: string, timeoutMs = 12_000): Promise<GoogleMapsApi> {
  if (window.google?.maps) return Promise.resolve(window.google.maps);
  if (loaderPromise) return loaderPromise;
  loaderPromise = new Promise<GoogleMapsApi>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout Google Maps')), timeoutMs);
    const fail = (error: Error) => {
      window.clearTimeout(timer);
      loaderPromise = null;
      reject(error);
    };
    window.gm_authFailure = () => fail(new Error('chiave Google Maps rifiutata'));
    const script = document.createElement('script');
    script.src =
      'https://maps.googleapis.com/maps/api/js?key=' +
      encodeURIComponent(apiKey) +
      '&v=weekly&loading=async';
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timer);
      if (window.google?.maps) resolve(window.google.maps);
      else fail(new Error('Google Maps non disponibile'));
    };
    script.onerror = () => fail(new Error('caricamento Google Maps fallito'));
    document.head.appendChild(script);
  });
  return loaderPromise;
}

// Stile scuro ufficiale Google (versione compatta), per il tema Scuro.
const GOOGLE_DARK_STYLES = [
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

export function GoogleBaseLayer({
  apiKey,
  theme,
  onError
}: {
  apiKey: string;
  theme: Theme;
  onError: () => void;
}) {
  const map = useMap();

  useEffect(() => {
    let cancelled = false;
    let container: HTMLDivElement | null = null;
    let googleMap: InstanceType<GoogleMapsApi['Map']> | null = null;
    let mapsApi: GoogleMapsApi | null = null;

    const sync = () => {
      if (!googleMap) return;
      const center = map.getCenter();
      googleMap.setCenter({ lat: center.lat, lng: center.lng });
      googleMap.setZoom(map.getZoom());
    };
    const onResize = () => {
      if (googleMap && mapsApi) {
        mapsApi.event.trigger(googleMap, 'resize');
        sync();
      }
    };

    loadGoogleMaps(apiKey)
      .then((api) => {
        if (cancelled) return;
        mapsApi = api;
        container = document.createElement('div');
        container.className = 'google-base-layer';
        container.setAttribute('aria-hidden', 'true');
        map.getContainer().appendChild(container);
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
        map.on('move zoom moveend zoomend', sync);
        map.on('resize', onResize);
      })
      .catch(() => {
        if (!cancelled) onError();
      });

    return () => {
      cancelled = true;
      map.off('move zoom moveend zoomend', sync);
      map.off('resize', onResize);
      if (googleMap && mapsApi) mapsApi.event.clearInstanceListeners(googleMap);
      container?.remove();
    };
  }, [apiKey, map, onError, theme]);

  return null;
}
