import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { EarthquakeItem, FeltReportItem } from '../api/client';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

const BUCHAREST_COORDS: [number, number] = [26.1025, 44.4268];
const MAP_MAX_ZOOM = 18;
const LIGHT_BASEMAP_SOURCE_ID = 'eq-esri-light';
const LIGHT_BASEMAP_LAYER_ID = 'eq-esri-light-tiles';
const DARK_BASEMAP_SOURCE_ID = 'eq-esri-dark';
const DARK_BASEMAP_LAYER_ID = 'eq-esri-dark-tiles';
const DARK_LABELS_SOURCE_ID = 'eq-esri-dark-labels-src';
const DARK_LABELS_LAYER_ID = 'eq-esri-dark-labels';

const RADIUS_SOURCE_ID = 'eq-radius-50km';
const LINE_SOURCE_ID = 'eq-bucharest-line';
const BUCHAREST_SOURCE_ID = 'eq-bucharest-point';
const SEQUENCE_SOURCE_ID = 'eq-sequence-others';
const ACTIVE_SOURCE_ID = 'eq-active-epicenter';
const SEQUENCE_LAYER_ID = 'eq-sequence-others-layer';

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
      [LIGHT_BASEMAP_SOURCE_ID]: {
        type: 'raster',
        tiles: ESRI_LIGHT_TILES,
        tileSize: 256,
        maxzoom: 18,
        attribution: '© Esri, OpenStreetMap contributors'
      },
      [DARK_BASEMAP_SOURCE_ID]: {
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
        id: LIGHT_BASEMAP_LAYER_ID,
        type: 'raster',
        source: LIGHT_BASEMAP_SOURCE_ID,
        layout: { visibility: isDark ? 'none' : 'visible' }
      },
      {
        id: DARK_BASEMAP_LAYER_ID,
        type: 'raster',
        source: DARK_BASEMAP_SOURCE_ID,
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

function createCircleFeature(
  centerLng: number,
  centerLat: number,
  radiusKm: number,
  steps = 64
): GeoJSON.Feature<GeoJSON.Polygon> {
  const latDegPerKm = 1 / 111.32;
  const cosLat = Math.max(0.01, Math.cos((centerLat * Math.PI) / 180));
  const lngDegPerKm = 1 / (111.32 * cosLat);
  const ring: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = (2 * Math.PI * i) / steps;
    ring.push([
      centerLng + radiusKm * lngDegPerKm * Math.cos(angle),
      centerLat + radiusKm * latDegPerKm * Math.sin(angle)
    ]);
  }
  return {
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: [ring]
    },
    properties: { radiusKm }
  };
}

function magnitudeColor(magnitude: number): string {
  if (magnitude >= 5.0) return '#dc2626';
  if (magnitude >= 4.0) return '#f97316';
  if (magnitude >= 3.0) return '#eab308';
  return '#e85314';
}

function magnitudeRadius(magnitude: number): number {
  return Math.max(7, Math.min(18, 4 + magnitude * 2.3));
}

export interface EarthquakeEpicenterMapProps {
  activeEvent: EarthquakeItem;
  sequenceEvents: EarthquakeItem[];
  feltReports: FeltReportItem[];
  onSelectEvent: (eventId: string) => void;
}

export function EarthquakeEpicenterMap({
  activeEvent,
  sequenceEvents,
  feltReports,
  onSelectEvent
}: EarthquakeEpicenterMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loadedRef = useRef(false);
  const onSelectRef = useRef(onSelectEvent);
  onSelectRef.current = onSelectEvent;

  const [mapUnavailable, setMapUnavailable] = useState(false);

  const otherSequenceEvents = useMemo(
    () => sequenceEvents.filter((ev) => ev.id !== activeEvent.id),
    [sequenceEvents, activeEvent.id]
  );

  const geoData = useMemo(() => {
    const radiusFeature = createCircleFeature(activeEvent.lng, activeEvent.lat, 50);
    const lineFeature: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [
          [activeEvent.lng, activeEvent.lat],
          BUCHAREST_COORDS
        ]
      },
      properties: {}
    };
    const bucharestFeature: GeoJSON.Feature<GeoJSON.Point> = {
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: BUCHAREST_COORDS
      },
      properties: { label: 'București' }
    };
    const sequenceCollection: GeoJSON.FeatureCollection<GeoJSON.Point> = {
      type: 'FeatureCollection',
      features: otherSequenceEvents.map((ev) => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [ev.lng, ev.lat]
        },
        properties: {
          id: ev.id,
          magnitude: ev.magnitude,
          isRoot: ev.parentEventId === null,
          color: ev.parentEventId === null ? '#3b82f6' : '#f97316',
          radius: Math.max(5.5, Math.min(13, 3.5 + ev.magnitude * 1.6))
        }
      }))
    };
    const activeCollection: GeoJSON.FeatureCollection<GeoJSON.Point> = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [activeEvent.lng, activeEvent.lat]
          },
          properties: {
            id: activeEvent.id,
            color: magnitudeColor(activeEvent.magnitude),
            radius: magnitudeRadius(activeEvent.magnitude)
          }
        }
      ]
    };
    return {
      radiusFeature,
      lineFeature,
      bucharestFeature,
      sequenceCollection,
      activeCollection
    };
  }, [activeEvent, otherSequenceEvents]);

  const geoDataRef = useRef(geoData);
  geoDataRef.current = geoData;

  const fitMapToEvent = useMemo(
    () => (map: maplibregl.Map, data: typeof geoData) => {
      const bounds = new maplibregl.LngLatBounds();
      bounds.extend(BUCHAREST_COORDS);
      bounds.extend([activeEvent.lng, activeEvent.lat]);
      const ring = data.radiusFeature.geometry.coordinates[0] ?? [];
      for (const coord of ring) {
        bounds.extend(coord as [number, number]);
      }
      for (const feat of data.sequenceCollection.features) {
        bounds.extend(feat.geometry.coordinates as [number, number]);
      }
      map.fitBounds(bounds, {
        padding: { top: 44, right: 44, bottom: 52, left: 44 },
        maxZoom: 11,
        duration: 450
      });
    },
    [activeEvent.lat, activeEvent.lng]
  );

  const fitMapRef = useRef(fitMapToEvent);
  fitMapRef.current = fitMapToEvent;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let map: maplibregl.Map;
    try {
      const isDark = document.documentElement.dataset.theme === 'dark';
      map = new maplibregl.Map({
        container,
        style: createBasemapStyle(isDark),
        center: [activeEvent.lng, activeEvent.lat],
        zoom: 7,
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
      if (map.getLayer(LIGHT_BASEMAP_LAYER_ID)) {
        map.setLayoutProperty(LIGHT_BASEMAP_LAYER_ID, 'visibility', darkNow ? 'none' : 'visible');
      }
      if (map.getLayer(DARK_BASEMAP_LAYER_ID)) {
        map.setLayoutProperty(DARK_BASEMAP_LAYER_ID, 'visibility', darkNow ? 'visible' : 'none');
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
      const initial = geoDataRef.current;
      map.addSource(RADIUS_SOURCE_ID, { type: 'geojson', data: initial.radiusFeature });
      map.addSource(LINE_SOURCE_ID, { type: 'geojson', data: initial.lineFeature });
      map.addSource(BUCHAREST_SOURCE_ID, { type: 'geojson', data: initial.bucharestFeature });
      map.addSource(SEQUENCE_SOURCE_ID, { type: 'geojson', data: initial.sequenceCollection });
      map.addSource(ACTIVE_SOURCE_ID, { type: 'geojson', data: initial.activeCollection });

      map.addLayer({
        id: 'eq-radius-fill',
        type: 'fill',
        source: RADIUS_SOURCE_ID,
        paint: {
          'fill-color': '#e85314',
          'fill-opacity': 0.08
        }
      });

      map.addLayer({
        id: 'eq-radius-outline',
        type: 'line',
        source: RADIUS_SOURCE_ID,
        paint: {
          'line-color': '#e85314',
          'line-width': 1.5,
          'line-dasharray': [4, 3]
        }
      });

      map.addLayer({
        id: 'eq-bucharest-line-layer',
        type: 'line',
        source: LINE_SOURCE_ID,
        paint: {
          'line-color': '#64748b',
          'line-width': 2,
          'line-dasharray': [5, 4]
        }
      });

      map.addLayer({
        id: 'eq-bucharest-point-layer',
        type: 'circle',
        source: BUCHAREST_SOURCE_ID,
        paint: {
          'circle-radius': 6.5,
          'circle-color': '#0f172a',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#e85314'
        }
      });

      map.addLayer({
        id: SEQUENCE_LAYER_ID,
        type: 'circle',
        source: SEQUENCE_SOURCE_ID,
        paint: {
          'circle-radius': ['get', 'radius'],
          'circle-color': ['get', 'color'],
          'circle-opacity': 0.85,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#ffffff'
        }
      });

      map.addLayer({
        id: 'eq-active-halo',
        type: 'circle',
        source: ACTIVE_SOURCE_ID,
        paint: {
          'circle-radius': ['+', ['get', 'radius'], 8],
          'circle-color': ['get', 'color'],
          'circle-opacity': 0.22
        }
      });

      map.addLayer({
        id: 'eq-active-point',
        type: 'circle',
        source: ACTIVE_SOURCE_ID,
        paint: {
          'circle-radius': ['get', 'radius'],
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff'
        }
      });

      map.on('click', SEQUENCE_LAYER_ID, (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (typeof id === 'string') {
          onSelectRef.current(id);
        }
      });
      map.on('mouseenter', SEQUENCE_LAYER_ID, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', SEQUENCE_LAYER_ID, () => {
        map.getCanvas().style.cursor = '';
      });

      loadedRef.current = true;
      map.resize();
      fitMapRef.current(map, initial);
    });

    return () => {
      themeObserver.disconnect();
      resizeObserver.disconnect();
      loadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // Mount map once; subsequent event changes update sources + fitBounds cleanly
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;

    (map.getSource(RADIUS_SOURCE_ID) as maplibregl.GeoJSONSource | undefined)?.setData(
      geoData.radiusFeature
    );
    (map.getSource(LINE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined)?.setData(
      geoData.lineFeature
    );
    (map.getSource(SEQUENCE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined)?.setData(
      geoData.sequenceCollection
    );
    (map.getSource(ACTIVE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined)?.setData(
      geoData.activeCollection
    );
    fitMapToEvent(map, geoData);
  }, [geoData, fitMapToEvent]);

  const distanceLabel = `${activeEvent.distanceToBucharestKm.toFixed(1).replace('.', ',')} km de București`;
  const intensityLabel =
    activeEvent.estimatedIntensityBucharest !== null
      ? `~${activeEvent.estimatedIntensityBucharest.toFixed(1).replace('.', ',')} EMS`
      : null;

  if (mapUnavailable) {
    return (
      <div className="eq-map-fallback" role="region" aria-label="Coordonate epicentru">
        <p>
          <strong>Epicentru:</strong> {activeEvent.lat.toFixed(3)}, {activeEvent.lng.toFixed(3)} ·{' '}
          {distanceLabel}
          {intensityLabel ? ` · ${intensityLabel}` : ''}
        </p>
        <p className="eq-page-subtitle">
          Harta interactivă WebGL nu este disponibilă în acest browser.
          {feltReports.length > 0 ? ` Rapoarte „Am simțit”: ${feltReports.length}.` : ''}
        </p>
      </div>
    );
  }

  return (
    <div
      className="eq-map-box"
      role="region"
      aria-label={`Hartă epicentru ${activeEvent.magnitude.toFixed(1)} ${activeEvent.magnitudeType} și rază 50 km`}
    >
      <div ref={containerRef} className="eq-maplibre-container" />
      <div className="eq-map-overlay-badge tabular">
        <strong>{distanceLabel}</strong>
        {intensityLabel ? <span> · {intensityLabel}</span> : null}
        {feltReports.length > 0 ? (
          <span> · {feltReports.length} rapoarte „Am simțit”</span>
        ) : null}
      </div>
      <div className="eq-map-legend" aria-hidden="true">
        <span className="eq-map-legend-item">
          <span className="eq-map-swatch active" />
          Epicentru (rază 50 km)
        </span>
        {otherSequenceEvents.length > 0 ? (
          <span className="eq-map-legend-item">
            <span className="eq-map-swatch sequence" />
            Secvență ({otherSequenceEvents.length})
          </span>
        ) : null}
        <span className="eq-map-legend-item">
          <span className="eq-map-swatch bucharest" />
          București
        </span>
      </div>
      <div className="eq-map-attrib">© Esri</div>
    </div>
  );
}
