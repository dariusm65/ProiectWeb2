import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent
} from 'react';
import { useSearchParams } from 'react-router-dom';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
import {
  ApiError,
  deleteBuildingPhoto,
  fetchBuildingDetail,
  fetchBuildings,
  fetchLatestEarthquakes,
  fetchMapMarkers,
  OFFLINE_BUILDINGS,
  OFFLINE_EARTHQUAKES,
  uploadBuildingPhoto,
  type BuildingDetailResponse,
  type BuildingItem,
  type EarthquakeItem,
  type MapMarkerItem,
  type RiskCategory
} from '../api/client';
import { AlertModal } from '../components/AlertModal';
import { AlertPreferencesModal } from '../components/AlertPreferencesModal';
import { Header } from '../components/Header';
import {
  LEGEND_CATEGORY_KEYS,
  RISK_CATEGORY_CONFIG,
  type CanonicalRiskKey
} from '../constants/riskCategories';
import { useAuth } from '../context/AuthContext';
import { formatRelativeTimeRo } from '../utils/formatters';
import { spreadCoLocatedPoints } from '../utils/mapGeometry';

type RiskFilter = 'all' | RiskCategory;

const UNCLUSTERED_COLOR_EXPRESSION: maplibregl.ExpressionSpecification = [
  'match',
  ['get', 'riskCategory'],
  'RsI',
  RISK_CATEGORY_CONFIG.RsI.color,
  'RsII',
  RISK_CATEGORY_CONFIG.RsII.color,
  'RsIII',
  RISK_CATEGORY_CONFIG.RsIII.color,
  'RsIV',
  RISK_CATEGORY_CONFIG.RsIV.color,
  'urgency',
  RISK_CATEGORY_CONFIG.urgency.color,
  'consolidated',
  RISK_CATEGORY_CONFIG.consolidated.color,
  'uncategorized',
  RISK_CATEGORY_CONFIG.uncategorized.color,
  RISK_CATEGORY_CONFIG.uncategorized.color
];

function normalizeRiskCategory(raw: string | null | undefined): CanonicalRiskKey {
  switch (raw) {
    case 'RsI':
    case 'RsII':
    case 'RsIII':
    case 'RsIV':
      return raw;
    case 'urgency':
    case 'U1':
    case 'U2':
    case 'U3':
      return 'urgency';
    case 'consolidated':
    case 'Consolidate':
    case 'Consolidat':
      return 'consolidated';
    case 'uncategorized':
    case 'Neîncadrate':
    case 'Neîncadrat':
    default:
      return 'uncategorized';
  }
}

interface FilterChipConfig {
  id: RiskFilter;
  label: string;
  dotColor?: string;
}

const FILTER_CHIPS: FilterChipConfig[] = [
  { id: 'all', label: 'Toate' },
  ...LEGEND_CATEGORY_KEYS.map((key) => ({
    id: key,
    label: RISK_CATEGORY_CONFIG[key].label,
    dotColor: RISK_CATEGORY_CONFIG[key].color
  }))
];

const BUCHAREST_CENTER: [number, number] = [26.1025, 44.4268];
const BUCHAREST_DEFAULT_ZOOM = 12;
const MAP_MAX_ZOOM = 18;
const SELECTED_BUILDING_ZOOM = 16.5;
const MAP_CONFIDENCE_THRESHOLD = 0.8;

function hasConfirmedMapPosition(
  building: Pick<MapMarkerItem, 'lat' | 'lng' | 'geocodeStatus' | 'geocodeConfidence'>
): boolean {
  if (
    typeof building.lat !== 'number' ||
    !Number.isFinite(building.lat) ||
    typeof building.lng !== 'number' ||
    !Number.isFinite(building.lng)
  ) {
    return false;
  }
  if (building.geocodeStatus === 'confirmed') {
    return true;
  }
  return (
    building.geocodeStatus === 'auto_matched' &&
    typeof building.geocodeConfidence === 'number' &&
    building.geocodeConfidence >= MAP_CONFIDENCE_THRESHOLD
  );
}
const MAP_SOURCE_ID = 'buildings';
const LIGHT_BASEMAP_SOURCE_ID = 'esri-light-basemap';
const LIGHT_BASEMAP_LAYER_ID = 'esri-light-basemap-tiles';
const DARK_BASEMAP_SOURCE_ID = 'esri-dark-basemap';
const DARK_BASEMAP_LAYER_ID = 'esri-dark-basemap-tiles';
const DARK_LABELS_SOURCE_ID = 'esri-dark-labels-src';
const DARK_LABELS_LAYER_ID = 'esri-dark-labels';
const CLUSTER_LAYER_ID = 'clusters';
const CLUSTER_COUNT_LAYER_ID = 'cluster-count';
const UNCLUSTERED_LAYER_ID = 'unclustered-point';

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
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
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
        layout: {
          visibility: isDark ? 'none' : 'visible'
        }
      },
      {
        id: DARK_BASEMAP_LAYER_ID,
        type: 'raster',
        source: DARK_BASEMAP_SOURCE_ID,
        layout: {
          visibility: isDark ? 'visible' : 'none'
        }
      },
      {
        id: DARK_LABELS_LAYER_ID,
        type: 'raster',
        source: DARK_LABELS_SOURCE_ID,
        layout: {
          visibility: isDark ? 'visible' : 'none'
        }
      }
    ]
  };
}

function extractExactUrgencyTier(
  building: Partial<
    Pick<BuildingItem, 'riskCategory' | 'seismicRiskClass' | 'previousClassifications' | 'notes'>
  >
): 'U1' | 'U2' | 'U3' | null {
  const sourceText = [
    building.riskCategory,
    building.seismicRiskClass,
    building.previousClassifications,
    building.notes
  ]
    .filter(Boolean)
    .join(' ');
  const tierMatch = /\b(U[1-3])\b/i.exec(sourceText);
  return tierMatch?.[1] ? (tierMatch[1].toUpperCase() as 'U1' | 'U2' | 'U3') : null;
}

function getBuildingRiskBadgeLabel(
  building: Partial<
    Pick<BuildingItem, 'riskCategory' | 'seismicRiskClass' | 'previousClassifications' | 'notes'>
  >
): string {
  const canonical = normalizeRiskCategory(building.riskCategory);
  if (canonical === 'urgency') {
    return extractExactUrgencyTier(building) ?? RISK_CATEGORY_CONFIG.urgency.badgeLabel;
  }
  return RISK_CATEGORY_CONFIG[canonical].badgeLabel;
}

function getRiskBadgeStyle(risk: RiskCategory | string): CSSProperties {
  const cfg = RISK_CATEGORY_CONFIG[normalizeRiskCategory(risk)];
  return { background: cfg.color, color: cfg.badgeTextColor };
}

function getUrgencyCalloutText(building: BuildingItem): string | null {
  if (normalizeRiskCategory(building.riskCategory) !== 'urgency') {
    return null;
  }
  const tier = extractExactUrgencyTier(building);
  if (tier === 'U1') {
    return 'Categoria U1 (normativul vechi P100-92, înainte de RsI–RsIV): urgență maximă — intervenție recomandată în max. 2 ani. Aceasta NU este o clădire sigură sau neexpertizată.';
  }
  if (tier === 'U2') {
    return 'Categoria U2 (normativul vechi P100-92, înainte de RsI–RsIV): urgență medie — intervenție recomandată în max. 5 ani. Aceasta NU este o clădire sigură sau neexpertizată.';
  }
  if (tier === 'U3') {
    return 'Categoria U3 (normativul vechi P100-92, înainte de RsI–RsIV): urgență redusă — intervenție recomandată în max. 10 ani. Aceasta NU este o clădire sigură sau neexpertizată.';
  }
  return 'Categorie de urgență U1–U3 (normativul vechi P100-92, înainte de introducerea claselor RsI–RsIV): U1 = max. 2 ani, U2 = max. 5 ani, U3 = max. 10 ani. Aceasta NU este o clădire sigură sau neexpertizată.';
}

function formatBuildingMeta(building: BuildingItem): string {
  const parts: string[] = [building.sector];
  if (building.buildYear) {
    parts.push(`Construit ${building.buildYear}`);
  }
  if (building.consolidationStatus === 'consolidated' && building.assessmentYear) {
    parts.push(`Lucrări finalizate ${building.assessmentYear}`);
  } else if (building.apartmentCount) {
    parts.push(`${building.apartmentCount} apartamente`);
  }
  return parts.join(' · ');
}

function formatHeightAndUnits(building: BuildingItem): string {
  const height = building.heightRegime ?? 'Regim nespecificat';
  if (building.apartmentCount) {
    return `${height} · ${building.apartmentCount} apt.`;
  }
  return height;
}

function formatGeocodeStatus(
  building: Pick<MapMarkerItem, 'lat' | 'lng' | 'geocodeStatus' | 'geocodeConfidence'>
): string {
  if (hasConfirmedMapPosition(building)) {
    return 'Adresă verificată';
  }
  return 'În curs de verificare';
}

function formatConsolidationStatus(status: BuildingItem['consolidationStatus']): string {
  switch (status) {
    case 'consolidated':
      return 'Consolidată';
    case 'in_progress':
      return 'În consolidare';
    case 'not_consolidated':
      return 'Neconsolidată';
  }
}

function formatHistoryText(building: BuildingItem): string {
  const parts: string[] = [];
  if (building.assessmentYear) {
    const expert = building.technicalExpert ?? 'specialist autorizat';
    parts.push(`Expertizată în ${building.assessmentYear} de ${expert}`);
  }
  if (building.previousClassifications) {
    parts.push(`Încadrare anterioară: ${building.previousClassifications}`);
  }
  if (parts.length === 0) {
    return building.notes ?? 'Date din registrul oficial AMCCRS.';
  }
  return `${parts.join(' · ')}.`;
}

function formatLatestQuake(quake: EarthquakeItem): string {
  const mag = quake.magnitude.toFixed(1).replace('.', ',');
  const elapsed = formatRelativeTimeRo(quake.occurredAt);
  return `Ultimul cutremur (INFP): ${mag} ${quake.magnitudeType} · ${Math.round(quake.distanceToBucharestKm)} km · ${elapsed}`;
}

export function MapExplorerPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialQuery = searchParams.get('q') ?? '';
  const initialBuildingParam = searchParams.get('building');
  const viewParam = searchParams.get('view') === 'detail' ? 'detail' : 'list';
  const authParam = searchParams.get('auth');
  const stateParam = searchParams.get('state');

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [sectorFilter, setSectorFilter] = useState<string>('');
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('all');

  const [buildings, setBuildings] = useState<BuildingItem[]>(OFFLINE_BUILDINGS);
  const [totalBuildings, setTotalBuildings] = useState<number>(2799);
  const [mapMarkers, setMapMarkers] = useState<MapMarkerItem[]>(OFFLINE_BUILDINGS);
  const [totalMapMarkers, setTotalMapMarkers] = useState<number>(OFFLINE_BUILDINGS.length);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<boolean>(false);

  const [selectedId, setSelectedId] = useState<string | null>(initialBuildingParam);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapLoadedRef = useRef<boolean>(false);
  const selectedMarkerRef = useRef<maplibregl.Marker | null>(null);
  const lastFlyToKeyRef = useRef<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [detailData, setDetailData] = useState<BuildingDetailResponse | null>(null);
  const [detailError, setDetailError] = useState<boolean>(false);
  const [urgencyPopoverOpen, setUrgencyPopoverOpen] = useState<boolean>(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoCaption, setPhotoCaption] = useState<string>('');
  const [photoUploading, setPhotoUploading] = useState<boolean>(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoSuccess, setPhotoSuccess] = useState<string | null>(null);
  const [latestQuake, setLatestQuake] = useState<EarthquakeItem | null>(
    OFFLINE_EARTHQUAKES[0] ?? null
  );

  useEffect(() => {
    document.title = 'Hartă și clădiri — Seismo';
  }, []);

  useEffect(() => {
    const paramQ = searchParams.get('q') ?? '';
    setSearchQuery(paramQ);
    const paramBuilding = searchParams.get('building');
    setSelectedId(paramBuilding);
    if (!paramBuilding) {
      setDetailData(null);
    }
  }, [searchParams]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(false);

    const queryFilters = {
      q: debouncedQuery.trim() || undefined,
      riskCategory: riskFilter === 'all' ? undefined : riskFilter,
      sector: sectorFilter ? Number(sectorFilter) : undefined
    };

    void Promise.all([
      fetchBuildings({ ...queryFilters, limit: 100 }, controller.signal),
      fetchMapMarkers({ ...queryFilters, limit: 3000 }, controller.signal)
    ])
      .then(([listRes, mapRes]) => {
        if (controller.signal.aborted) return;
        setBuildings(listRes.items);
        setTotalBuildings(
          listRes.offlineFallback && !debouncedQuery && riskFilter === 'all' && !sectorFilter
            ? 2799
            : listRes.total
        );
        setMapMarkers(mapRes.items);
        setTotalMapMarkers(mapRes.total);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLoadError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [debouncedQuery, riskFilter, sectorFilter]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchLatestEarthquakes(1, controller.signal)
      .then((res) => {
        const firstQuake = res.items[0];
        if (!controller.signal.aborted && firstQuake) {
          setLatestQuake(firstQuake);
        }
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (viewParam !== 'detail' || !selectedId) {
      return;
    }
    setDetailError(false);
    const controller = new AbortController();
    void fetchBuildingDetail(selectedId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        if (res) {
          setDetailData(res);
        } else {
          setDetailError(true);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setDetailError(true);
      });
    return () => {
      controller.abort();
    };
  }, [viewParam, selectedId]);

  const activeBuilding = useMemo<BuildingItem | undefined>(() => {
    if (!selectedId) {
      return undefined;
    }
    if (detailData && detailData.building.id === selectedId) {
      return detailData.building;
    }
    const listMatch =
      buildings.find((b) => b.id === selectedId) ??
      OFFLINE_BUILDINGS.find((b) => b.id === selectedId);
    if (listMatch) {
      return listMatch;
    }
    const markerMatch = mapMarkers.find((m) => m.id === selectedId);
    if (!markerMatch) {
      return undefined;
    }
    return {
      ...markerMatch,
      rawAddress: markerMatch.normalizedAddress,
      streetAddress: markerMatch.normalizedAddress,
      sectorNumber: Number(markerMatch.sector.replace(/\D+/g, '')) || 1,
      buildYear: null,
      heightRegime: null,
      apartmentCount: null,
      assessmentYear: null,
      technicalExpert: null,
      seismicRiskClass: markerMatch.riskCategory.startsWith('Rs') ? markerMatch.riskCategory : null,
      consolidationStatus: markerMatch.riskCategory === 'consolidated' ? 'consolidated' : 'not_consolidated',
      previousClassifications: null,
      notes: null
    };
  }, [buildings, detailData, mapMarkers, selectedId]);

  const selectedMapMarker = useMemo<MapMarkerItem | undefined>(() => {
    if (!selectedId) {
      return undefined;
    }
    if (detailData && detailData.building.id === selectedId) {
      return detailData.building;
    }
    return (
      buildings.find((b) => b.id === selectedId) ??
      mapMarkers.find((m) => m.id === selectedId) ??
      OFFLINE_BUILDINGS.find((b) => b.id === selectedId)
    );
  }, [buildings, detailData, mapMarkers, selectedId]);

  const openDetailForBuilding = useCallback(
    (building: Pick<MapMarkerItem, 'id'>) => {
      setSelectedId(building.id);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('view', 'detail');
        next.set('building', building.id);
        return next;
      });
    },
    [setSearchParams]
  );

  const openDetailRef = useRef(openDetailForBuilding);
  openDetailRef.current = openDetailForBuilding;

  const handleBackToList = () => {
    setSelectedId(null);
    setDetailData(null);
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    next.delete('building');
    setSearchParams(next);
  };

  const { buildingsGeoJson, displayCoordsById } = useMemo(() => {
    const validMarkers = mapMarkers.filter(
      (m): m is MapMarkerItem & { lat: number; lng: number } =>
        typeof m.lat === 'number' &&
        Number.isFinite(m.lat) &&
        typeof m.lng === 'number' &&
        Number.isFinite(m.lng)
    );
    const spread = spreadCoLocatedPoints(validMarkers);
    const coordsMap = new Map<string, [number, number]>();
    const features: Array<GeoJSON.Feature<GeoJSON.Point>> = spread.map(
      ({ item: m, coordinates, coLocatedCount }) => {
        coordsMap.set(m.id, coordinates);
        return {
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates
          },
          properties: {
            id: m.id,
            riskCategory: normalizeRiskCategory(m.riskCategory),
            normalizedAddress: m.normalizedAddress,
            sector: m.sector,
            coLocatedCount
          }
        };
      }
    );
    return {
      buildingsGeoJson: {
        type: 'FeatureCollection' as const,
        features
      },
      displayCoordsById: coordsMap
    };
  }, [mapMarkers]);

  const buildingsGeoJsonRef = useRef(buildingsGeoJson);
  buildingsGeoJsonRef.current = buildingsGeoJson;

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const isDark = document.documentElement.dataset.theme === 'dark';
    const map = new maplibregl.Map({
      container,
      style: createBasemapStyle(isDark),
      center: BUCHAREST_CENTER,
      zoom: BUCHAREST_DEFAULT_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      attributionControl: false
    });
    mapRef.current = map;

    const themeObserver = new MutationObserver(() => {
      if (!mapLoadedRef.current) return;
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

    const rafId = window.requestAnimationFrame(() => {
      map.resize();
    });

    map.once('load', () => {
      map.resize();
      map.addSource(MAP_SOURCE_ID, {
        type: 'geojson',
        data: buildingsGeoJsonRef.current,
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 50
      });

      map.addLayer({
        id: CLUSTER_LAYER_ID,
        type: 'circle',
        source: MAP_SOURCE_ID,
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': ['step', ['get', 'point_count'], '#475569', 25, '#334155', 100, '#1e293b'],
          'circle-radius': ['step', ['get', 'point_count'], 16, 25, 20, 100, 24],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#cbd5e1'
        }
      });

      map.addLayer({
        id: CLUSTER_COUNT_LAYER_ID,
        type: 'symbol',
        source: MAP_SOURCE_ID,
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12
        },
        paint: {
          'text-color': '#f8fafc'
        }
      });

      map.addLayer({
        id: UNCLUSTERED_LAYER_ID,
        type: 'circle',
        source: MAP_SOURCE_ID,
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': UNCLUSTERED_COLOR_EXPRESSION,
          'circle-radius': 6.5,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#0f172a'
        }
      });

      map.on('click', CLUSTER_LAYER_ID, (e) => {
        const features = map.queryRenderedFeatures(e.point, { layers: [CLUSTER_LAYER_ID] });
        const cluster = features[0];
        if (!cluster || cluster.geometry.type !== 'Point') return;
        const clusterId = Number(cluster.properties?.cluster_id);
        const source = map.getSource(MAP_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
        if (!source || !Number.isFinite(clusterId)) return;
        const coords = cluster.geometry.coordinates as [number, number];
        void source
          .getClusterExpansionZoom(clusterId)
          .then((zoom) => {
            if (mapRef.current !== map) return;
            map.easeTo({ center: coords, zoom: Math.min(zoom, MAP_MAX_ZOOM) });
          })
          .catch(() => undefined);
      });

      map.on('click', UNCLUSTERED_LAYER_ID, (e) => {
        const rendered = map.queryRenderedFeatures(e.point, {
          layers: [UNCLUSTERED_LAYER_ID]
        });
        const uniqueIds = new Set(
          rendered
            .map((f) => f.properties?.id)
            .filter((id): id is string => typeof id === 'string')
        );
        if (uniqueIds.size > 1 && map.getZoom() < 17.5) {
          map.easeTo({
            center: [e.lngLat.lng, e.lngLat.lat],
            zoom: MAP_MAX_ZOOM
          });
          return;
        }
        const feature = rendered[0] ?? e.features?.[0];
        const id = feature?.properties?.id;
        if (typeof id === 'string') {
          openDetailRef.current({ id });
        }
      });

      const setPointer = () => {
        map.getCanvas().style.cursor = 'pointer';
      };
      const resetPointer = () => {
        map.getCanvas().style.cursor = '';
      };
      map.on('mouseenter', CLUSTER_LAYER_ID, setPointer);
      map.on('mouseleave', CLUSTER_LAYER_ID, resetPointer);
      map.on('mouseenter', UNCLUSTERED_LAYER_ID, setPointer);
      map.on('mouseleave', UNCLUSTERED_LAYER_ID, resetPointer);

      mapLoadedRef.current = true;
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      themeObserver.disconnect();
      resizeObserver.disconnect();
      selectedMarkerRef.current?.remove();
      selectedMarkerRef.current = null;
      mapLoadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const source = map.getSource(MAP_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (source) {
      source.setData(buildingsGeoJson);
    }
  }, [buildingsGeoJson]);

  useEffect(() => {
    selectedMarkerRef.current?.remove();
    selectedMarkerRef.current = null;

    const map = mapRef.current;
    if (!map || !selectedId || !selectedMapMarker || !hasConfirmedMapPosition(selectedMapMarker)) {
      lastFlyToKeyRef.current = null;
      return;
    }
    const lat = selectedMapMarker.lat as number;
    const lng = selectedMapMarker.lng as number;

    const displayCoords: [number, number] = displayCoordsById.get(selectedId) ?? [lng, lat];
    const [displayLng, displayLat] = displayCoords;

    const pinEl = document.createElement('div');
    pinEl.className = 'selected-building-pin';
    pinEl.setAttribute('aria-label', selectedMapMarker.normalizedAddress);

    const marker = new maplibregl.Marker({ element: pinEl })
      .setLngLat(displayCoords)
      .addTo(map);
    selectedMarkerRef.current = marker;

    const flyKey = `${selectedId}:${displayLat.toFixed(6)}:${displayLng.toFixed(6)}`;
    if (lastFlyToKeyRef.current !== flyKey) {
      lastFlyToKeyRef.current = flyKey;
      map.flyTo({
        center: displayCoords,
        zoom: Math.min(SELECTED_BUILDING_ZOOM, MAP_MAX_ZOOM),
        essential: true
      });
    }
  }, [selectedId, selectedMapMarker, displayCoordsById]);

  const closeAuthModal = useCallback(() => {
    const next = new URLSearchParams(searchParams);
    next.delete('auth');
    setSearchParams(next);
  }, [searchParams, setSearchParams]);

  const openPreferencesModal = useCallback(() => {
    const next = new URLSearchParams(searchParams);
    next.set('auth', user ? 'preferences' : 'login');
    setSearchParams(next);
  }, [searchParams, setSearchParams, user]);

  const effectiveLoading = stateParam === 'loading' || loading;
  const effectiveError = stateParam === 'error' || loadError;
  const effectiveEmpty =
    stateParam === 'empty' || (!effectiveLoading && !effectiveError && buildings.length === 0);

  const activeModal =
    authParam === 'preferences'
      ? user !== null
        ? 'preferences'
        : 'login'
      : authParam === 'login' || authParam === 'register'
        ? authParam
        : null;

  return (
    <div className="map-page-shell">
      <Header activeRoute="map" />

      <main className="workspace" data-authenticated={user ? 'true' : 'false'}>
        <aside className="sidebar" aria-label="Explorator clădiri">
          <div className="sidebar-head">
            <h1 className="sidebar-title">Clădiri expertizate în București</h1>
            <span className="sidebar-count">
              {totalBuildings.toLocaleString('ro-RO')} clădiri
            </span>
          </div>

          <input
            id="map-search"
            aria-label="Caută strada sau adresa"
            className="field-input"
            type="search"
            value={searchQuery}
            onChange={(event) => {
              const val = event.target.value;
              setSearchQuery(val);
              const next = new URLSearchParams(searchParams);
              if (val) {
                next.set('q', val);
              } else {
                next.delete('q');
              }
              setSearchParams(next, { replace: true });
            }}
            placeholder="Caută strada sau adresa..."
          />

          {viewParam === 'list' ? (
            <div className="building-list">
              <select
                aria-label="Alege sectorul"
                className="field-select"
                value={sectorFilter}
                onChange={(event) => setSectorFilter(event.target.value)}
              >
                <option value="">Toate sectoarele (1–6)</option>
                <option value="1">Sector 1</option>
                <option value="2">Sector 2</option>
                <option value="3">Sector 3</option>
                <option value="4">Sector 4</option>
                <option value="5">Sector 5</option>
                <option value="6">Sector 6</option>
              </select>

              <div className="chip-row" role="group" aria-label="Filtre după clasa de risc">
                {FILTER_CHIPS.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={riskFilter === chip.id}
                    className={`chip${riskFilter === chip.id ? ' active' : ''}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.375rem'
                    }}
                    onClick={() => setRiskFilter(chip.id)}
                  >
                    {chip.dotColor && (
                      <span
                        className="dot"
                        style={{ background: chip.dotColor }}
                        aria-hidden="true"
                      />
                    )}
                    <span>{chip.label}</span>
                  </button>
                ))}
              </div>

              {effectiveLoading && (
                <div className="state-box">Se încarcă harta și lista clădirilor...</div>
              )}

              {!effectiveLoading && effectiveError && (
                <div className="state-box error">
                  Nu am putut încărca datele. Verifică conexiunea și încearcă din nou.
                </div>
              )}

              {!effectiveLoading && !effectiveError && effectiveEmpty && (
                <div className="state-box">
                  Nu am găsit clădiri pentru filtrul ales. Încearcă altă stradă.
                </div>
              )}

              {!effectiveLoading && !effectiveError && !effectiveEmpty && (
                <>
                  <p className="card-meta" style={{ margin: '0.125rem 0' }}>
                    Afișate în listă {buildings.length.toLocaleString('ro-RO')} din{' '}
                    {totalBuildings.toLocaleString('ro-RO')} clădiri ·{' '}
                    {totalMapMarkers.toLocaleString('ro-RO')} geocodate pe hartă (scor ≥ 0,80)
                  </p>
                  {buildings.map((building) => (
                  <button
                    key={building.id}
                    type="button"
                    aria-current={selectedId === building.id ? 'true' : undefined}
                    className={`building-card${selectedId === building.id ? ' selected' : ''}`}
                    onClick={() => openDetailForBuilding(building)}
                  >
                    <div className="card-top">
                      <span className="card-title" title={building.normalizedAddress}>
                        {building.normalizedAddress}
                      </span>
                      <span
                        className="risk-pill"
                        style={getRiskBadgeStyle(building.riskCategory)}
                      >
                        {getBuildingRiskBadgeLabel(building)}
                      </span>
                    </div>
                    <div className="card-meta-row">
                      <span className="card-meta">{formatBuildingMeta(building)}</span>
                      {!hasConfirmedMapPosition(building) && (
                        <span className="unmapped-tag">Fără pin pe hartă</span>
                      )}
                    </div>
                  </button>
                  ))}
                </>
              )}
            </div>
          ) : activeBuilding ? (
            <div className="detail-view">
              <button type="button" className="back-btn" onClick={handleBackToList}>
                <span aria-hidden="true">←</span>
                <span>Înapoi la listă</span>
              </button>

              <div className="detail-header">
                <div>
                  <h2 className="detail-address">{activeBuilding.normalizedAddress}</h2>
                  <span className="card-meta">
                    {activeBuilding.sector} · Lista oficială a Primăriei
                  </span>
                </div>
                <span
                  className="risk-pill"
                  style={getRiskBadgeStyle(activeBuilding.riskCategory)}
                >
                  {getBuildingRiskBadgeLabel(activeBuilding)}
                </span>
              </div>

              <div className="facts-grid">
                <div className="fact-tile">
                  <span className="detail-label">An construire</span>
                  <span className="detail-value">
                    {activeBuilding.buildYear ?? 'Necunoscut'}
                  </span>
                </div>
                <div className="fact-tile">
                  <span className="detail-label">Înălțime și locuințe</span>
                  <span className="detail-value">
                    {formatHeightAndUnits(activeBuilding)}
                  </span>
                </div>
                <div className="fact-tile">
                  <span className="detail-label">Poziție pe hartă</span>
                  <span className="detail-value">
                    {formatGeocodeStatus(activeBuilding)}
                  </span>
                </div>
                <div className="fact-tile">
                  <span className="detail-label">Stare lucrări</span>
                  <span className="detail-value">
                    {formatConsolidationStatus(activeBuilding.consolidationStatus)}
                  </span>
                </div>
              </div>

              <div className="history-block">
                <strong style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
                  Istoric expertiză
                </strong>
                <p className="card-meta" style={{ margin: 0 }}>
                  {formatHistoryText(activeBuilding)}
                </p>
              </div>

              {getUrgencyCalloutText(activeBuilding) && (
                <div className="urgency-callout" role="note">
                  <strong>Ce înseamnă categoria de urgență</strong>
                  <p style={{ margin: 0 }}>{getUrgencyCalloutText(activeBuilding)}</p>
                </div>
              )}

              <div className="history-block">
                <strong style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
                  Fotografii clădire
                </strong>
                {detailData?.photos && detailData.photos.length > 0 ? (
                  <div className="photo-gallery">
                    {detailData.photos.map((photo) => (
                      <figure key={photo.id} className="photo-card">
                        <img
                          src={photo.url || photo.filePath}
                          alt={photo.caption ?? activeBuilding.normalizedAddress}
                          className="photo-thumb"
                          loading="lazy"
                        />
                        {photo.caption ? (
                          <figcaption className="card-meta">{photo.caption}</figcaption>
                        ) : null}
                        {user && (user.role === 'curator' || user.role === 'admin') ? (
                          <button
                            type="button"
                            className="photo-delete-btn"
                            onClick={() => {
                              if (!window.confirm('Ștergi această fotografie?')) return;
                              setPhotoError(null);
                              setPhotoSuccess(null);
                              void deleteBuildingPhoto(activeBuilding.id, photo.id)
                                .then(() => {
                                  setDetailData((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          photos: prev.photos.filter((p) => p.id !== photo.id)
                                        }
                                      : prev
                                  );
                                  setPhotoSuccess('Fotografia a fost ștearsă.');
                                })
                                .catch((err: unknown) => {
                                  setPhotoError(
                                    err instanceof ApiError
                                      ? err.message
                                      : 'Nu am putut șterge fotografia.'
                                  );
                                });
                            }}
                          >
                            Șterge
                          </button>
                        ) : null}
                      </figure>
                    ))}
                  </div>
                ) : (
                  <p className="card-meta" style={{ margin: 0 }}>
                    Nu există fotografii încărcate pentru această clădire.
                  </p>
                )}

                {user && (user.role === 'curator' || user.role === 'admin') ? (
                  <form
                    className="photo-upload-form"
                    onSubmit={(e: FormEvent) => {
                      e.preventDefault();
                      if (!photoFile) {
                        setPhotoError('Selectează o fotografie JPEG, PNG sau WebP.');
                        return;
                      }
                      setPhotoUploading(true);
                      setPhotoError(null);
                      setPhotoSuccess(null);
                      void uploadBuildingPhoto(activeBuilding.id, photoFile, photoCaption)
                        .then(({ photo }) => {
                          setDetailData((prev) =>
                            prev
                              ? { ...prev, photos: [photo, ...prev.photos] }
                              : {
                                  building: activeBuilding,
                                  photos: [photo],
                                  duplicateGroup: []
                                }
                          );
                          setPhotoFile(null);
                          setPhotoCaption('');
                          if (photoInputRef.current) {
                            photoInputRef.current.value = '';
                          }
                          setPhotoSuccess('Fotografia a fost încărcată.');
                        })
                        .catch((err: unknown) => {
                          setPhotoError(
                            err instanceof ApiError
                              ? err.message
                              : 'Nu am putut încărca fotografia.'
                          );
                        })
                        .finally(() => setPhotoUploading(false));
                    }}
                  >
                    <label className="detail-label" htmlFor="building-photo-input">
                      Adaugă fotografie (max 5 MB · JPEG, PNG, WebP)
                    </label>
                    <div className="file-picker-row">
                      <input
                        ref={photoInputRef}
                        id="building-photo-input"
                        className="sr-only"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          setPhotoFile(e.target.files?.[0] ?? null);
                          setPhotoError(null);
                          setPhotoSuccess(null);
                        }}
                      />
                      <label htmlFor="building-photo-input" className="btn file-picker-btn">
                        Alege fotografie
                      </label>
                      <span className="file-picker-name">
                        {photoFile ? photoFile.name : 'Niciun fișier selectat'}
                      </span>
                    </div>
                    <input
                      type="text"
                      className="field-input"
                      placeholder="Descriere opțională (ex. Fațadă principală)"
                      value={photoCaption}
                      onChange={(e) => setPhotoCaption(e.target.value)}
                      maxLength={300}
                    />
                    {photoError ? (
                      <p className="curator-banner danger" role="alert" style={{ margin: 0 }}>
                        {photoError}
                      </p>
                    ) : null}
                    {photoSuccess ? (
                      <p className="curator-banner ok" role="status" aria-live="polite" style={{ margin: 0 }}>
                        {photoSuccess}
                      </p>
                    ) : null}
                    <button
                      type="submit"
                      className="btn btn-accent"
                      disabled={photoUploading || !photoFile}
                    >
                      {photoUploading ? 'Se încarcă…' : 'Încarcă fotografie'}
                    </button>
                  </form>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="detail-view">
              <button type="button" className="back-btn" onClick={handleBackToList}>
                <span aria-hidden="true">←</span>
                <span>Înapoi la listă</span>
              </button>
              <div className={detailError ? 'state-box error' : 'state-box'}>
                {detailError
                  ? 'Nu am putut încărca detaliile clădirii. Încearcă din nou.'
                  : 'Se încarcă detaliile clădirii...'}
              </div>
            </div>
          )}
        </aside>

        <section
          className="map-canvas"
          aria-label="Harta interactivă a clădirilor expertizate din București"
        >
          <div ref={mapContainerRef} className="maplibre-container" />

          <div className="map-top-overlays">
            {latestQuake && (
              <span className="quake-strip">
                <span
                  className="dot"
                  style={{ background: 'var(--color-accent)' }}
                  aria-hidden="true"
                />
                {formatLatestQuake(latestQuake)}
              </span>
            )}

            {viewParam === 'detail' && activeBuilding && !hasConfirmedMapPosition(activeBuilding) && (
              <div className="map-unmapped-pill" role="status" aria-live="polite">
                <span className="map-unmapped-dot" aria-hidden="true" />
                <span>Această clădire nu are încă poziția confirmată pe hartă</span>
              </div>
            )}
          </div>

          <div className="map-legend" aria-label="Legendă culori">
            {LEGEND_CATEGORY_KEYS.map((key) => {
              const cfg = RISK_CATEGORY_CONFIG[key];
              if (key === 'urgency') {
                return (
                  <div
                    key={key}
                    className="legend-info-wrap"
                    onMouseEnter={() => setUrgencyPopoverOpen(true)}
                    onMouseLeave={() => setUrgencyPopoverOpen(false)}
                  >
                    <button
                      type="button"
                      className="legend-item legend-info-btn"
                      aria-expanded={urgencyPopoverOpen}
                      aria-controls="u1-u3-legend-popover"
                      onClick={() => setUrgencyPopoverOpen((prev) => !prev)}
                      onFocus={() => setUrgencyPopoverOpen(true)}
                      onBlur={() => setUrgencyPopoverOpen(false)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setUrgencyPopoverOpen(false);
                        }
                      }}
                    >
                      <span className="dot" style={{ background: cfg.color }} aria-hidden="true" />
                      <span>{cfg.label}</span>
                      <span className="legend-info-badge" aria-hidden="true">
                        ?
                      </span>
                    </button>
                    {urgencyPopoverOpen && (
                      <div
                        id="u1-u3-legend-popover"
                        role="tooltip"
                        className="legend-popover"
                      >
                        Categorii de urgență (normativul vechi P100-92, înainte de introducerea
                        claselor RsI–RsIV): U1 = urgență maximă (intervenție recomandată în max. 2
                        ani), U2 = urgență medie (max. 5 ani), U3 = urgență redusă (max. 10 ani).
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <span key={key} className="legend-item">
                  <span className="dot" style={{ background: cfg.color }} aria-hidden="true" />
                  <span>{cfg.label}</span>
                </span>
              );
            })}
          </div>

          <span className="osm-attrib">© Esri, OpenStreetMap contributors</span>
        </section>
      </main>

      {(activeModal === 'login' || activeModal === 'register') && (
        <AlertModal
          initialTab={activeModal}
          onClose={closeAuthModal}
          onSuccess={closeAuthModal}
          onOpenPreferences={openPreferencesModal}
        />
      )}

      {activeModal === 'preferences' && (
        <AlertPreferencesModal onClose={closeAuthModal} />
      )}
    </div>
  );
}
