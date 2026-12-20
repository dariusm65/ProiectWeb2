import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

const BUCHAREST_CENTER: [number, number] = [26.1025, 44.4268];
const MAP_MAX_ZOOM = 18;
const LIGHT_SOURCE_ID = 'curator-esri-light';
const LIGHT_LAYER_ID = 'curator-esri-light-tiles';
const DARK_SOURCE_ID = 'curator-esri-dark';
const DARK_LAYER_ID = 'curator-esri-dark-tiles';
const DARK_LABELS_SOURCE_ID = 'curator-esri-dark-labels-src';
const DARK_LABELS_LAYER_ID = 'curator-esri-dark-labels';

const ESRI_LIGHT_TILES = [
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'
];
const ESRI_DARK_BASE_TILES = [
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
];
const ESRI_DARK_LABELS_TILES = [
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}'
];

function createBasemapStyle(isDark: boolean): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      [LIGHT_SOURCE_ID]: {
        type: 'raster',
        tiles: ESRI_LIGHT_TILES,
        tileSize: 256,
        maxzoom: 18,
        attribution: '© Esri, OpenStreetMap contributors'
      },
      [DARK_SOURCE_ID]: {
        type: 'raster',
        tiles: ESRI_DARK_BASE_TILES,
        tileSize: 256,
        maxzoom: 16,
        attribution: '© Esri, OpenStreetMap contributors'
      },
      [DARK_LABELS_SOURCE_ID]: {
        type: 'raster',
        tiles: ESRI_DARK_LABELS_TILES,
        tileSize: 256,
        maxzoom: 16
      }
    },
    layers: [
      {
        id: LIGHT_LAYER_ID,
        type: 'raster',
        source: LIGHT_SOURCE_ID,
        layout: { visibility: isDark ? 'none' : 'visible' }
      },
      {
        id: DARK_LAYER_ID,
        type: 'raster',
        source: DARK_SOURCE_ID,
        layout: { visibility: isDark ? 'visible' : 'none' }
      },
      {
        id: DARK_LABELS_LAYER_ID,
        type: 'raster',
        source: DARK_LABELS_SOURCE_ID,
        layout: { visibility: isDark ? 'visible' : 'none' }
      }
    ]
  };
}

export interface CuratorLocationMapProps {
  lat: number | null;
  lng: number | null;
  addressLabel: string;
  onChangeCoords: (lat: number, lng: number) => void;
}

export function CuratorLocationMap({
  lat,
  lng,
  addressLabel,
  onChangeCoords
}: CuratorLocationMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const loadedRef = useRef(false);
  const onChangeRef = useRef(onChangeCoords);
  onChangeRef.current = onChangeCoords;

  const [mapUnavailable, setMapUnavailable] = useState(false);

  const hasValidCoords =
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    typeof lng === 'number' &&
    Number.isFinite(lng);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let map: maplibregl.Map;
    try {
      const isDark = document.documentElement.dataset.theme === 'dark';
      map = new maplibregl.Map({
        container,
        style: createBasemapStyle(isDark),
        center: hasValidCoords ? [lng!, lat!] : BUCHAREST_CENTER,
        zoom: hasValidCoords ? 16 : 12,
        maxZoom: MAP_MAX_ZOOM,
        attributionControl: false
      });
    } catch {
      setMapUnavailable(true);
      return;
    }

    mapRef.current = map;

    const themeObserver = new MutationObserver(() => {
      if (!loadedRef.current) return;
      const darkNow = document.documentElement.dataset.theme === 'dark';
      if (map.getLayer(LIGHT_LAYER_ID)) {
        map.setLayoutProperty(LIGHT_LAYER_ID, 'visibility', darkNow ? 'none' : 'visible');
      }
      if (map.getLayer(DARK_LAYER_ID)) {
        map.setLayoutProperty(DARK_LAYER_ID, 'visibility', darkNow ? 'visible' : 'none');
      }
      if (map.getLayer(DARK_LABELS_LAYER_ID)) {
        map.setLayoutProperty(DARK_LABELS_LAYER_ID, 'visibility', darkNow ? 'visible' : 'none');
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(container);

    map.once('load', () => {
      loadedRef.current = true;
      map.resize();
    });

    map.on('click', (e) => {
      const nextLat = Number(e.lngLat.lat.toFixed(6));
      const nextLng = Number(e.lngLat.lng.toFixed(6));
      onChangeRef.current(nextLat, nextLng);
    });

    return () => {
      themeObserver.disconnect();
      resizeObserver.disconnect();
      markerRef.current?.remove();
      markerRef.current = null;
      loadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!hasValidCoords) {
      markerRef.current?.remove();
      markerRef.current = null;
      map.flyTo({ center: BUCHAREST_CENTER, zoom: 12, essential: true });
      return;
    }

    const coords: [number, number] = [lng!, lat!];
    if (!markerRef.current) {
      const marker = new maplibregl.Marker({
        color: '#e85314',
        draggable: true
      })
        .setLngLat(coords)
        .addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLngLat();
        onChangeRef.current(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLngLat(coords);
    }

    map.flyTo({ center: coords, zoom: Math.max(map.getZoom(), 16), essential: true });
  }, [hasValidCoords, lat, lng]);

  if (mapUnavailable) {
    return (
      <div className="curator-map-fallback">
        Harta interactivă nu este disponibilă în acest browser. Poți introduce coordonatele manual.
      </div>
    );
  }

  return (
    <div
      className="curator-map-wrap"
      role="region"
      aria-label={`Mini-hartă poziționare pentru ${addressLabel}`}
    >
      <div ref={containerRef} className="curator-map-canvas" />
      <div className="curator-map-hint">
        Click pe hartă sau trage reperul pentru a actualiza coordonatele
      </div>
      <div className="eq-map-attrib">© Esri</div>
    </div>
  );
}
