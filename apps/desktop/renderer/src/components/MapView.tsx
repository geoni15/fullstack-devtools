import { useEffect, useRef } from 'react';
import type { BrowserBounds } from '@bdt/protocol';
import { bdt } from '../api';
import { useBrowser } from '../state/browser-store';
import { useShell } from '../state/shell-store';

export function MapView({ active = true }: { active?: boolean }) {
  const { state } = useBrowser();
  const { menuOpen } = useShell();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const lastBoundsRef = useRef<BrowserBounds>({ x: 0, y: 0, width: 0, height: 0, visible: false });
  const browser = state.state;
  const connected = browser?.connected === true;
  const inspectionEnabled = browser?.inspectionEnabled === true;

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) return;
    const send = (): void => {
      const rect = host.getBoundingClientRect();
      const bounds: BrowserBounds = {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        visible: active && !menuOpen && rect.width > 0 && rect.height > 0,
      };
      lastBoundsRef.current = bounds;
      void bdt.setMapBounds(bounds).catch(() => undefined);
    };
    const observer = new ResizeObserver(send);
    observer.observe(host);
    window.addEventListener('resize', send);
    send();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', send);
      void bdt.setMapBounds({ ...lastBoundsRef.current, visible: false }).catch(() => undefined);
    };
  }, [active, menuOpen]);

  return (
    <section className="map-view" data-testid="map-view">
      <div
        className="map-host"
        ref={hostRef}
        data-testid="map-host"
        style={{
          marginLeft: 'var(--left-w, 0px)',
          marginRight: 'var(--right-w, 0px)',
          marginTop: 'var(--top-h, 0px)',
          marginBottom: 'var(--bottom-h, 0px)',
        }}
      >
        {!connected ? (
          <div className="map-empty" role="status">
            <h2>Sin conexión</h2>
            <p>Conecta el proyecto en Aplicación y activa la inspección en el navegador.</p>
          </div>
        ) : !inspectionEnabled ? (
          <div className="map-empty" role="status">
            <p>Activa la inspección en la barra del navegador para ver el mapa.</p>
          </div>
        ) : (
          <div className="map-loading" role="status">Cargando mapa…</div>
        )}
      </div>
    </section>
  );
}
