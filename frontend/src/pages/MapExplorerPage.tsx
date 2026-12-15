import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ApiError,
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
import { useAuth } from '../context/AuthContext';

type RiskFilter = 'all' | RiskCategory;

interface FilterChipConfig {
  id: RiskFilter;
  label: string;
  dotColor?: string;
  isUrgency?: boolean;
}

const FILTER_CHIPS: FilterChipConfig[] = [
  { id: 'all', label: 'Toate' },
  { id: 'RsI', label: 'RsI', dotColor: 'var(--rs1)' },
  { id: 'RsII', label: 'RsII', dotColor: 'var(--rs2)' },
  { id: 'RsIII', label: 'RsIII', dotColor: 'var(--rs3)' },
  { id: 'RsIV', label: 'RsIV', dotColor: 'var(--rs4)' },
  { id: 'urgency', label: 'U1–U3', isUrgency: true },
  { id: 'consolidated', label: 'Consolidate', dotColor: 'var(--color-risk-consolidated)' },
  { id: 'uncategorized', label: 'Neîncadrate', dotColor: 'var(--color-risk-unclassified)' }
];

const FALLBACK_PIN_POSITIONS: Array<{ top: string; left: string }> = [
  { top: '23%', left: '26%' },
  { top: '63%', left: '41%' },
  { top: '41%', left: '46%' },
  { top: '34%', left: '65%' },
  { top: '22%', left: '61%' },
  { top: '68%', left: '68%' }
];

function getRiskLabel(risk: RiskCategory): string {
  switch (risk) {
    case 'RsI':
    case 'RsII':
    case 'RsIII':
    case 'RsIV':
      return risk;
    case 'urgency':
      return 'U1–U3';
    case 'consolidated':
      return 'Consolidată';
    case 'uncategorized':
      return 'Neîncadrată';
  }
}

function getRiskBadgeStyle(risk: RiskCategory): CSSProperties {
  switch (risk) {
    case 'RsI':
      return { background: 'var(--rs1)', color: '#ffffff' };
    case 'RsII':
      return { background: 'var(--rs2)', color: '#ffffff' };
    case 'RsIII':
      return { background: 'var(--rs3)', color: '#ffffff' };
    case 'RsIV':
      return { background: 'var(--rs4)', color: 'var(--rs4-fg)' };
    case 'urgency':
      return {
        background: 'transparent',
        color: 'var(--color-text-primary)',
        border: '1.5px solid var(--color-urgency-border)'
      };
    case 'consolidated':
      return { background: 'var(--color-risk-consolidated)', color: '#ffffff' };
    case 'uncategorized':
      return { background: 'var(--color-risk-unclassified)', color: '#ffffff' };
  }
}

function getPinBackground(risk: RiskCategory): string {
  switch (risk) {
    case 'RsI':
      return 'var(--rs1)';
    case 'RsII':
      return 'var(--rs2)';
    case 'RsIII':
      return 'var(--rs3)';
    case 'RsIV':
      return 'var(--rs4)';
    case 'consolidated':
      return 'var(--color-risk-consolidated)';
    case 'uncategorized':
    case 'urgency':
      return 'var(--color-risk-unclassified)';
  }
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

function formatGeocodeStatus(status: string): string {
  if (status === 'confirmed' || status === 'auto_matched') {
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
  const region = quake.region ?? 'Vrancea';
  const elapsedMs = Math.max(0, Date.now() - new Date(quake.occurredAt).getTime());
  const elapsedHours = Math.floor(elapsedMs / 3_600_000);
  const elapsedMins = Math.max(1, Math.floor(elapsedMs / 60_000));
  const ago = elapsedHours >= 1 ? `acum ${elapsedHours} h` : `acum ${elapsedMins} min`;
  const timeStr = new Date(quake.occurredAt).toLocaleTimeString('ro-RO', {
    hour: '2-digit',
    minute: '2-digit'
  });
  return `Ultimul cutremur ${region}: ${mag} ${quake.magnitudeType} · ${Math.round(quake.distanceToBucharestKm)} km · ${ago} (${timeStr})`;
}

function getPinCoordinates(
  building: Pick<MapMarkerItem, 'lat' | 'lng'>,
  index: number
): { top: string; left: string } {
  if (building.lat !== null && building.lng !== null) {
    const minLat = 44.418;
    const maxLat = 44.455;
    const minLng = 26.075;
    const maxLng = 26.135;
    const topPct = Math.min(82, Math.max(14, ((maxLat - building.lat) / (maxLat - minLat)) * 68 + 14));
    const leftPct = Math.min(84, Math.max(14, ((building.lng - minLng) / (maxLng - minLng)) * 70 + 14));
    return { top: `${topPct.toFixed(1)}%`, left: `${leftPct.toFixed(1)}%` };
  }
  return FALLBACK_PIN_POSITIONS[index % FALLBACK_PIN_POSITIONS.length] ?? { top: '23%', left: '26%' };
}

export function MapExplorerPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialQuery = searchParams.get('q') ?? '';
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

  const [selectedId, setSelectedId] = useState<string>(OFFLINE_BUILDINGS[0]?.id ?? 'offline-1');
  const [detailData, setDetailData] = useState<BuildingDetailResponse | null>(null);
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
        const firstItem = listRes.items[0];
        if (firstItem) {
          setSelectedId((prev) =>
            listRes.items.some((item) => item.id === prev) ||
            mapRes.items.some((item) => item.id === prev)
              ? prev
              : firstItem.id
          );
        }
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
    const controller = new AbortController();
    void fetchBuildingDetail(selectedId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted && res) {
          setDetailData(res);
        }
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, [viewParam, selectedId]);

  const activeBuilding = useMemo<BuildingItem | undefined>(() => {
    if (detailData && detailData.building.id === selectedId) {
      return detailData.building;
    }
    return buildings.find((b) => b.id === selectedId) ?? buildings[0] ?? OFFLINE_BUILDINGS[0];
  }, [buildings, detailData, selectedId]);

  const openDetailForBuilding = (building: Pick<MapMarkerItem, 'id'>) => {
    setSelectedId(building.id);
    const next = new URLSearchParams(searchParams);
    next.set('view', 'detail');
    setSearchParams(next);
  };

  const handleBackToList = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    setSearchParams(next);
  };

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

  const visiblePins = mapMarkers;
  const activeModal =
    authParam === 'preferences'
      ? user !== null
        ? 'preferences'
        : 'login'
      : authParam === 'login' || authParam === 'register'
        ? authParam
        : null;

  return (
    <>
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
                    {chip.isUrgency && (
                      <span className="urgency-square" aria-hidden="true" />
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
                        {getRiskLabel(building.riskCategory)}
                      </span>
                    </div>
                    <span className="card-meta">{formatBuildingMeta(building)}</span>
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
                  {getRiskLabel(activeBuilding.riskCategory)}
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
                    {formatGeocodeStatus(activeBuilding.geocodeStatus)}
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
                    <input
                      id="building-photo-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        setPhotoFile(e.target.files?.[0] ?? null);
                        setPhotoError(null);
                        setPhotoSuccess(null);
                      }}
                    />
                    <input
                      type="text"
                      className="input"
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
          ) : null}
        </aside>

        <section
          className="map-canvas"
          aria-label="Harta străzilor din centrul Bucureștiului"
        >
          <svg
            className="street-map"
            viewBox="0 0 1060 840"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            <path
              d="M55 280 L195 265 L210 475 L70 490 Z"
              fill="var(--color-map-park)"
            />
            <path
              d="M60 660 L230 695 L205 790 L45 765 Z"
              fill="var(--color-map-park)"
            />

            <g
              fill="none"
              stroke="var(--color-map-minor)"
              strokeWidth="3"
              strokeLinecap="round"
            >
              <path d="M0 95 L1060 85" />
              <path d="M0 245 L1060 232" />
              <path d="M0 390 L1060 375" />
              <path d="M0 525 L1060 510" />
              <path d="M110 0 L135 840" />
              <path d="M365 0 L395 840" />
              <path d="M585 0 L615 840" />
              <path d="M845 0 L875 840" />
            </g>

            <path
              d="M0 615 Q260 640 520 675 T1060 725"
              fill="none"
              stroke="var(--color-map-water)"
              strokeWidth="26"
              strokeLinecap="round"
            />

            <g
              fill="none"
              stroke="var(--color-map-casing)"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M0 165 L1060 155" strokeWidth="10" />
              <path d="M180 0 L240 840" strokeWidth="9" />
              <path d="M695 0 L715 840" strokeWidth="10" />
              <path d="M0 330 L920 312" strokeWidth="9" />
              <path d="M295 545 L620 555" strokeWidth="11" />
            </g>
            <g
              fill="none"
              stroke="var(--color-map-road)"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M0 165 L1060 155" strokeWidth="7" />
              <path d="M180 0 L240 840" strokeWidth="6" />
              <path d="M695 0 L715 840" strokeWidth="7" />
              <path d="M0 330 L920 312" strokeWidth="6" />
              <path d="M295 545 L620 555" strokeWidth="8" />
            </g>

            <g
              fill="none"
              stroke="var(--color-map-casing)"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M245 0 L292 225 L320 435 L335 640" strokeWidth="14" />
              <path d="M435 0 L470 140 L488 295 L502 440 L515 655" strokeWidth="16" />
              <path d="M0 455 L320 435 L502 440 L1060 418" strokeWidth="15" />
              <path d="M0 595 Q265 620 525 655 T1060 704" strokeWidth="12" />
              <circle cx="470" cy="140" r="14" strokeWidth="10" />
              <circle cx="502" cy="440" r="15" strokeWidth="10" />
            </g>
            <g
              fill="none"
              stroke="var(--color-map-road)"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M245 0 L292 225 L320 435 L335 640" strokeWidth="10.5" />
              <path d="M435 0 L470 140 L488 295 L502 440 L515 655" strokeWidth="12" />
              <path d="M0 455 L320 435 L502 440 L1060 418" strokeWidth="11.5" />
              <path d="M0 595 Q265 620 525 655 T1060 704" strokeWidth="9" />
              <circle
                cx="470"
                cy="140"
                r="14"
                strokeWidth="7"
                fill="var(--color-map-land)"
              />
              <circle
                cx="502"
                cy="440"
                r="15"
                strokeWidth="7"
                fill="var(--color-map-land)"
              />
            </g>

            <text className="map-landmark" x="494" y="138">
              Piața Romană
            </text>
            <text className="map-landmark" x="526" y="424">
              Piața Universității
            </text>
            <text className="map-label" transform="translate(284 295) rotate(82)">
              Calea Victoriei
            </text>
            <text className="map-label" transform="translate(466 220) rotate(84)">
              Bd. Magheru
            </text>
            <text className="map-label" transform="translate(490 500) rotate(84)">
              Bd. Nicolae Bălcescu
            </text>
            <text className="map-label" x="95" y="436">
              Bd. Regina Elisabeta
            </text>
            <text className="map-label" x="336" y="534">
              Str. Lipscani
            </text>
            <text className="map-label" x="155" y="590">
              Splaiul Independenței
            </text>
            <text className="map-landmark" x="95" y="385">
              Parcul Cișmigiu
            </text>
          </svg>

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

          {visiblePins.map((building, index) => {
            const pos = getPinCoordinates(building, index);
            const isSelected = selectedId === building.id;
            const title = `${building.normalizedAddress} · ${getRiskLabel(building.riskCategory)}`;

            if (building.riskCategory === 'urgency') {
              return (
                <button
                  key={building.id}
                  type="button"
                  className={`urgency-marker${isSelected ? ' selected' : ''}`}
                  style={{
                    top: pos.top,
                    left: pos.left,
                    outline: isSelected ? '2.5px solid var(--color-text-primary)' : undefined
                  }}
                  title={title}
                  aria-label={title}
                  onClick={() => openDetailForBuilding(building)}
                />
              );
            }

            const isConsolidated = building.riskCategory === 'consolidated';
            const isRs4 = building.riskCategory === 'RsIV';

            return (
              <button
                key={building.id}
                type="button"
                className={`teardrop${isRs4 ? ' rs4' : ''}${isSelected ? ' selected' : ''}`}
                style={{
                  top: pos.top,
                  left: pos.left,
                  background: getPinBackground(building.riskCategory)
                }}
                title={title}
                aria-label={title}
                onClick={() => openDetailForBuilding(building)}
              >
                {isConsolidated ? (
                  <span className="pin-check" aria-hidden="true">
                    ✓
                  </span>
                ) : (
                  <span className="pin-dot" aria-hidden="true" />
                )}
              </button>
            );
          })}

          <div className="group-bubble" style={{ top: '17%', left: '43%' }} aria-label="Grup de 14 clădiri">
            14
          </div>
          <div className="group-bubble" style={{ top: '52%', left: '57%' }} aria-label="Grup de 29 clădiri">
            29
          </div>

          <div className="map-legend" aria-label="Legendă culori">
            <span className="legend-item">
              <span className="dot" style={{ background: 'var(--rs1)' }} />
              RsI
            </span>
            <span className="legend-item">
              <span className="dot" style={{ background: 'var(--rs2)' }} />
              RsII
            </span>
            <span className="legend-item">
              <span className="dot" style={{ background: 'var(--rs3)' }} />
              RsIII
            </span>
            <span className="legend-item">
              <span className="dot" style={{ background: 'var(--rs4)' }} />
              RsIV
            </span>
            <span className="legend-item">
              <span className="urgency-square" aria-hidden="true" />
              U1–U3
            </span>
            <span className="legend-item">
              <span
                className="dot"
                style={{ background: 'var(--color-risk-consolidated)' }}
              />
              Consolidate
            </span>
            <span className="legend-item">
              <span
                className="dot"
                style={{ background: 'var(--color-risk-unclassified)' }}
              />
              Neîncadrate
            </span>
          </div>

          <span className="osm-attrib">© Contribuitorii OpenStreetMap</span>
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
    </>
  );
}
