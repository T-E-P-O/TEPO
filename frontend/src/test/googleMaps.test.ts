import { describe, it, expect, vi, afterEach } from 'vitest';

// Caricamento Maps JavaScript API mockato: nessuno script reale, nessuna chiave vera.
describe('loadGoogleMaps', () => {
  afterEach(() => {
    vi.resetModules();
    delete (window as { google?: unknown }).google;
    delete (window as { gm_authFailure?: unknown }).gm_authFailure;
    delete (window as { __tepoGoogleMapsReady?: unknown }).__tepoGoogleMapsReady;
    document.head.querySelectorAll('script').forEach((node) => node.remove());
  });

  it('risolve quando lo script Google si carica', async () => {
    const { loadGoogleMaps } = await import('../components/map/GoogleBaseLayer');
    const promise = loadGoogleMaps('chiave-di-test');
    const script = document.head.querySelector('script');
    expect(script?.src).toContain('maps.googleapis.com/maps/api/js?key=chiave-di-test');
    expect(script?.src).toContain('callback=__tepoGoogleMapsReady');
    (window as { google?: unknown }).google = { maps: { Map: vi.fn(), event: {} } };
    // loading=async: risolve la callback Google, non script.onload.
    window.__tepoGoogleMapsReady?.();
    await expect(promise).resolves.toBeDefined();
  });

  it('rigetta se lo script fallisce: chi chiama ricade su OpenStreetMap', async () => {
    const { loadGoogleMaps } = await import('../components/map/GoogleBaseLayer');
    const promise = loadGoogleMaps('chiave-di-test');
    const script = document.head.querySelector('script');
    script?.dispatchEvent(new Event('error'));
    await expect(promise).rejects.toThrow(/fallito/i);
  });

  it('rigetta se la chiave viene rifiutata (gm_authFailure)', async () => {
    const { loadGoogleMaps } = await import('../components/map/GoogleBaseLayer');
    const promise = loadGoogleMaps('chiave-rifiutata');
    window.gm_authFailure?.();
    await expect(promise).rejects.toThrow(/rifiutata/i);
  });
});

describe('googleZoomTransform', () => {
  it('offset e scala come i layer tile Leaflet durante lo zoom', async () => {
    const { googleZoomTransform } = await import('../components/map/GoogleBaseLayer');
    const fakeMap = {
      getBounds: () => 'bounds',
      getZoomScale: (zoom: number) => 2 ** (zoom - 14),
      _latLngBoundsToNewLayerBounds: (_bounds: unknown, zoom: number) => ({
        min: { x: -100 * zoom, y: 50 * zoom }
      })
    };
    expect(googleZoomTransform(fakeMap, { lat: 46.07, lng: 11.12 }, 15)).toBe(
      'translate3d(-1500px, 750px, 0) scale(2)'
    );
    expect(googleZoomTransform(fakeMap, { lat: 46.07, lng: 11.12 }, 13)).toBe(
      'translate3d(-1300px, 650px, 0) scale(0.5)'
    );
  });
});
