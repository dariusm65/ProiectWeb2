export type UserRole = 'visitor' | 'subscriber' | 'curator' | 'admin';

export interface SessionUser {
  id: string;
  email: string;
  role: UserRole;
}

export type RiskCategory =
  | 'RsI'
  | 'RsII'
  | 'RsIII'
  | 'RsIV'
  | 'urgency'
  | 'consolidated'
  | 'uncategorized';

export interface MapMarkerItem {
  id: string;
  externalKey: string;
  normalizedAddress: string;
  sector: string;
  riskCategory: RiskCategory;
  lat: number | null;
  lng: number | null;
  geocodeConfidence: number | null;
  geocodeStatus: string;
}

export interface BuildingItem extends MapMarkerItem {
  rawAddress: string;
  streetAddress: string;
  sectorNumber: number;
  buildYear: number | null;
  heightRegime: string | null;
  apartmentCount: number | null;
  assessmentYear: number | null;
  technicalExpert: string | null;
  seismicRiskClass: string | null;
  consolidationStatus: 'consolidated' | 'in_progress' | 'not_consolidated';
  previousClassifications: string | null;
  notes: string | null;
  normalizedStreet?: string;
  numberStart?: number | null;
  numberEnd?: number | null;
  manualOverride?: boolean;
  duplicateGroupKey?: string | null;
  duplicateStatus?: 'none' | 'candidate' | 'confirmed_distinct';
  reviewNotes?: string | null;
  reviewedAt?: string | null;
}

export interface BuildingPhotoItem {
  id: string;
  url: string;
  filePath: string;
  caption: string | null;
  mimeType?: string;
  fileSizeBytes?: number;
  takenAt: string | null;
  createdAt: string;
}

export interface BuildingDetailResponse {
  building: BuildingItem;
  photos: BuildingPhotoItem[];
  duplicateGroup: Array<{
    id: string;
    externalKey: string;
    normalizedAddress: string;
  }>;
}

export interface ReviewQueueItem extends BuildingItem {
  duplicateGroup: Array<{
    id: string;
    externalKey: string;
    normalizedAddress: string;
    geocodeStatus: string;
    geocodeConfidence: number | null;
  }>;
}

export interface ReviewQueueResponse {
  page: number;
  limit: number;
  total: number;
  summary: {
    geocodePending: number;
    duplicateCandidates: number;
    totalPending: number;
    reviewed: number;
  };
  items: ReviewQueueItem[];
}

export interface SectorRiskCounts {
  RsI: number;
  RsII: number;
  RsIII: number;
  RsIV: number;
  urgency: number;
  consolidated: number;
  uncategorized: number;
}

export interface SectorStatsRow {
  sector: string;
  sectorNumber: number | null;
  total: number;
  highRisk: number;
  consolidated: number;
  visibleOnMap: number;
  byRiskCategory: SectorRiskCounts;
}

export interface ConsolidationYearRow {
  year: number;
  count: number;
}

export interface BuildingStatsResponse {
  totalBuildings: number;
  geocodedCount: number;
  pendingManualReview: number;
  lastUpdatedAt: string | null;
  byRiskCategory: Record<string, number>;
  bySector: Record<string, number>;
  sectorBreakdown: SectorStatsRow[];
  byConsolidationStatus: Record<string, number>;
  geocoding: {
    threshold: number;
    visibleOnMap: number;
    geocodedCount: number;
    confirmed: number;
    autoMatched: number;
    pending: number;
    rejected: number;
    geocodePendingReview: number;
    duplicateCandidates: number;
    pendingManualReview: number;
    coveragePercent: number;
  };
  consolidationByYear: ConsolidationYearRow[];
  hasConsolidationYears: boolean;
  consolidationYearNote: string;
}

export type StatsSummary = BuildingStatsResponse;

export interface EarthquakeItem {
  id: string;
  eventId: string;
  occurredAt: string;
  magnitude: number;
  magnitudeType: string;
  depthKm: number;
  lat: number;
  lng: number;
  region: string | null;
  distanceToBucharestKm: number;
  estimatedIntensityBucharest: number | null;
  feltInBucharest: boolean;
  parentEventId: string | null;
  alertSentAt?: string | null;
  aftershockCount?: number;
}

export interface EarthquakeDetailResponse {
  event: EarthquakeItem;
  parentEvent: EarthquakeItem | null;
  aftershocks: EarthquakeItem[];
  feltReportsCount: number;
}

export interface InfpDailyPollDay {
  pollDate: string;
  firstPollAt: string;
  lastPollAt: string;
  successCount: number;
  errorCount: number;
  lastStatus: 'ok' | 'error';
  lastPolledCount: number;
  lastInsertedCount: number;
  lastError: string | null;
}

export interface InfpFeedStatusResponse {
  lastPollAt: string | null;
  lastStatus: 'ok' | 'error' | null;
  lastPolledCount: number;
  lastInsertedCount: number;
  firstPollAt: string | null;
  firstIngestedAt: string | null;
  activeDays: number;
  totalSuccessPolls: number;
  totalErrorPolls: number;
  recentDays: InfpDailyPollDay[];
}

export interface FeltReportItem {
  id: string;
  seismicEventId: string;
  intensity: number;
  approxLat: number;
  approxLng: number;
  sector: string | null;
  notes: string | null;
  createdAt: string;
}

export interface FeltReportsResponse {
  total: number;
  averageIntensity: number | null;
  reports: FeltReportItem[];
}

export interface SubscriptionRecord {
  id: string;
  email: string;
  preferredSector: string;
  minMagnitude: number;
  notifyFeltInBucharest: boolean;
  isActive: boolean;
  updatedAt: string;
}

export interface AlertPreferences {
  sector: string;
  thresholdRule: 'felt_or_5' | 'ro_4_5';
}

export const OFFLINE_BUILDINGS: BuildingItem[] = [
  {
    id: 'offline-1',
    externalKey: 'AMCCRS-101',
    rawAddress: 'Calea Victoriei nr. 101',
    streetAddress: 'Calea Victoriei nr. 101',
    normalizedAddress: 'Calea Victoriei nr. 101',
    sector: 'Sector 1',
    sectorNumber: 1,
    buildYear: 1938,
    heightRegime: 'P+6E',
    apartmentCount: 28,
    assessmentYear: 2019,
    technicalExpert: 'Specialist autorizat AMCCRS',
    riskCategory: 'RsI',
    seismicRiskClass: 'RsI',
    consolidationStatus: 'not_consolidated',
    previousClassifications: 'Urgență U1 (1994)',
    notes: 'Adresă verificată',
    lat: 44.4445,
    lng: 26.0912,
    geocodeConfidence: 0.96,
    geocodeStatus: 'confirmed'
  },
  {
    id: 'offline-2',
    externalKey: 'AMCCRS-14',
    rawAddress: 'Str. Blănari nr. 14',
    streetAddress: 'Str. Blănari nr. 14',
    normalizedAddress: 'Str. Blănari nr. 14',
    sector: 'Sector 3',
    sectorNumber: 3,
    buildYear: 1935,
    heightRegime: 'P+5E',
    apartmentCount: 18,
    assessmentYear: 2018,
    technicalExpert: 'Specialist autorizat AMCCRS',
    riskCategory: 'RsII',
    seismicRiskClass: 'RsII',
    consolidationStatus: 'not_consolidated',
    previousClassifications: 'Urgență U2 (1995)',
    notes: 'Adresă verificată',
    lat: 44.4322,
    lng: 26.1011,
    geocodeConfidence: 0.92,
    geocodeStatus: 'confirmed'
  },
  {
    id: 'offline-3',
    externalKey: 'AMCCRS-24',
    rawAddress: 'Bd. Nicolae Bălcescu nr. 24',
    streetAddress: 'Bd. Nicolae Bălcescu nr. 24',
    normalizedAddress: 'Bd. Nicolae Bălcescu nr. 24',
    sector: 'Sector 1',
    sectorNumber: 1,
    buildYear: 1939,
    heightRegime: 'P+8E',
    apartmentCount: 42,
    assessmentYear: 2021,
    technicalExpert: 'Specialist autorizat AMCCRS',
    riskCategory: 'consolidated',
    seismicRiskClass: null,
    consolidationStatus: 'consolidated',
    previousClassifications: 'RsI (2001)',
    notes: 'Consolidată în 2021',
    lat: 44.4388,
    lng: 26.1018,
    geocodeConfidence: 0.95,
    geocodeStatus: 'confirmed'
  },
  {
    id: 'offline-4',
    externalKey: 'AMCCRS-204',
    rawAddress: 'Str. Batiștei nr. 21',
    streetAddress: 'Str. Batiștei nr. 21',
    normalizedAddress: 'Str. Batiștei nr. 21',
    sector: 'Sector 2',
    sectorNumber: 2,
    buildYear: 1941,
    heightRegime: 'P+4E',
    apartmentCount: 16,
    assessmentYear: 2017,
    technicalExpert: 'Specialist autorizat AMCCRS',
    riskCategory: 'RsIV',
    seismicRiskClass: 'RsIV',
    consolidationStatus: 'not_consolidated',
    previousClassifications: null,
    notes: 'Adresă verificată',
    lat: 44.4395,
    lng: 26.1095,
    geocodeConfidence: 0.91,
    geocodeStatus: 'confirmed'
  },
  {
    id: 'offline-5',
    externalKey: 'AMCCRS-311',
    rawAddress: 'Calea Moșilor nr. 88',
    streetAddress: 'Calea Moșilor nr. 88',
    normalizedAddress: 'Calea Moșilor nr. 88',
    sector: 'Sector 3',
    sectorNumber: 3,
    buildYear: 1936,
    heightRegime: 'P+3E',
    apartmentCount: 12,
    assessmentYear: 1994,
    technicalExpert: 'Expertiză P100-92',
    riskCategory: 'urgency',
    seismicRiskClass: null,
    consolidationStatus: 'not_consolidated',
    previousClassifications: 'Urgență U2',
    notes: 'Încadrare în categorie de urgență U1–U3',
    lat: 44.4342,
    lng: 26.1086,
    geocodeConfidence: 0.89,
    geocodeStatus: 'auto_matched'
  },
  {
    id: 'offline-6',
    externalKey: 'AMCCRS-402',
    rawAddress: 'Șos. Iancului nr. 57',
    streetAddress: 'Șos. Iancului nr. 57',
    normalizedAddress: 'Șos. Iancului nr. 57',
    sector: 'Sector 2',
    sectorNumber: 2,
    buildYear: 1962,
    heightRegime: 'P+7E',
    apartmentCount: 36,
    assessmentYear: 2016,
    technicalExpert: 'Specialist autorizat AMCCRS',
    riskCategory: 'uncategorized',
    seismicRiskClass: null,
    consolidationStatus: 'not_consolidated',
    previousClassifications: null,
    notes: 'Neîncadrată în clasă de risc',
    lat: 44.4418,
    lng: 26.1285,
    geocodeConfidence: 0.88,
    geocodeStatus: 'auto_matched'
  }
];

export const OFFLINE_EARTHQUAKES: EarthquakeItem[] = [
  {
    id: 'offline-eq-1',
    eventId: 'INFP-2026-1213',
    occurredAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    magnitude: 4.3,
    magnitudeType: 'ML',
    depthKm: 132,
    lat: 45.78,
    lng: 26.62,
    region: 'Vrancea',
    distanceToBucharestKm: 148,
    estimatedIntensityBucharest: 2.1,
    feltInBucharest: false,
    parentEventId: null
  }
];

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function fetchCsrfToken(): Promise<string> {
  const res = await fetch('/api/auth/csrf', {
    method: 'GET',
    credentials: 'include'
  });
  if (!res.ok) {
    throw new ApiError('Unable to initialize security token. Refresh the page and try again.', res.status);
  }
  const body = (await res.json()) as { csrfToken: string };
  return body.csrfToken;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    return body.error ?? fallback;
  } catch {
    return fallback;
  }
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const res = await fetch('/api/auth/me', {
    method: 'GET',
    credentials: 'include'
  });
  if (res.status === 401) {
    return null;
  }
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Could not load current session.'),
      res.status
    );
  }
  const data = (await res.json()) as { user: SessionUser };
  return data.user;
}

export async function signIn(email: string, password: string): Promise<SessionUser> {
  const csrfToken = await fetchCsrfToken();
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken
    },
    body: JSON.stringify({ email, password })
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Sign-in failed. Check your credentials and try again.'),
      res.status
    );
  }
  const data = (await res.json()) as { user: SessionUser };
  return data.user;
}

export async function registerAccount(
  email: string,
  password: string
): Promise<SessionUser> {
  const csrfToken = await fetchCsrfToken();
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken
    },
    body: JSON.stringify({ email, password })
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Account creation failed. Review the fields and try again.'),
      res.status
    );
  }
  const data = (await res.json()) as { user: SessionUser };
  return data.user;
}

export async function signOut(): Promise<void> {
  const csrfToken = await fetchCsrfToken();
  const res = await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'X-CSRF-Token': csrfToken
    }
  });
  if (!res.ok && res.status !== 401) {
    throw new ApiError(
      await parseErrorMessage(res, 'Could not sign out cleanly. Try again.'),
      res.status
    );
  }
}

export async function probeRbacTier(
  tier: UserRole
): Promise<{ status: number; allowed: boolean }> {
  const res = await fetch(`/api/rbac/${tier}`, {
    method: 'GET',
    credentials: 'include'
  });
  return {
    status: res.status,
    allowed: res.ok
  };
}

export interface BuildingsQuery {
  q?: string;
  riskCategory?: RiskCategory;
  sector?: number;
  mapOnly?: boolean;
  limit?: number;
}

export async function fetchBuildings(
  query: BuildingsQuery = {},
  signal?: AbortSignal
): Promise<{ total: number; items: BuildingItem[]; offlineFallback: boolean }> {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.riskCategory) params.set('riskCategory', query.riskCategory);
  if (query.sector) params.set('sector', String(query.sector));
  if (query.mapOnly) params.set('mapOnly', 'true');
  params.set('limit', String(query.limit ?? 100));

  try {
    const res = await fetch(`/api/buildings?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      signal
    });
    if (!res.ok) {
      throw new ApiError('Nu am putut încărca lista clădirilor.', res.status);
    }
    const data = (await res.json()) as { total: number; items: BuildingItem[] };
    if (data.items.length === 0 && !query.q && !query.riskCategory && !query.sector) {
      return { total: OFFLINE_BUILDINGS.length, items: OFFLINE_BUILDINGS, offlineFallback: true };
    }
    return { total: data.total, items: data.items, offlineFallback: false };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    if (err instanceof ApiError && err.status >= 500 && navigator.onLine !== false) {
      throw err;
    }
    const filtered = OFFLINE_BUILDINGS.filter((b) => {
      if (query.riskCategory && b.riskCategory !== query.riskCategory) return false;
      if (query.sector && b.sectorNumber !== query.sector) return false;
      if (query.q) {
        const needle = query.q.toLowerCase();
        return b.normalizedAddress.toLowerCase().includes(needle);
      }
      return true;
    });
    return { total: filtered.length, items: filtered, offlineFallback: true };
  }
}

export async function fetchMapMarkers(
  query: Omit<BuildingsQuery, 'mapOnly'> = {},
  signal?: AbortSignal
): Promise<{ total: number; items: MapMarkerItem[]; offlineFallback: boolean }> {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.riskCategory) params.set('riskCategory', query.riskCategory);
  if (query.sector) params.set('sector', String(query.sector));
  params.set('mapOnly', 'true');
  params.set('limit', String(query.limit ?? 3000));

  try {
    const res = await fetch(`/api/buildings?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      signal
    });
    if (!res.ok) {
      throw new ApiError('Nu am putut încărca reperele de pe hartă.', res.status);
    }
    const data = (await res.json()) as { total: number; items: MapMarkerItem[] };
    if (data.items.length === 0 && !query.q && !query.riskCategory && !query.sector) {
      return { total: OFFLINE_BUILDINGS.length, items: OFFLINE_BUILDINGS, offlineFallback: true };
    }
    return { total: data.total, items: data.items, offlineFallback: false };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    if (err instanceof ApiError && err.status >= 500 && navigator.onLine !== false) {
      throw err;
    }
    const filtered = OFFLINE_BUILDINGS.filter((b) => {
      if (query.riskCategory && b.riskCategory !== query.riskCategory) return false;
      if (query.sector && b.sectorNumber !== query.sector) return false;
      if (query.q) {
        const needle = query.q.toLowerCase();
        return b.normalizedAddress.toLowerCase().includes(needle);
      }
      return true;
    });
    return { total: filtered.length, items: filtered, offlineFallback: true };
  }
}

export async function fetchBuildingDetail(
  id: string,
  signal?: AbortSignal
): Promise<BuildingDetailResponse | null> {
  if (id.startsWith('offline-')) {
    const match = OFFLINE_BUILDINGS.find((b) => b.id === id) ?? OFFLINE_BUILDINGS[0];
    if (!match) return null;
    return { building: match, photos: [], duplicateGroup: [] };
  }
  try {
    const res = await fetch(`/api/buildings/${encodeURIComponent(id)}`, {
      method: 'GET',
      credentials: 'include',
      signal
    });
    if (!res.ok) return null;
    return (await res.json()) as BuildingDetailResponse;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const fallback = OFFLINE_BUILDINGS.find((b) => b.id === id);
    return fallback ? { building: fallback, photos: [], duplicateGroup: [] } : null;
  }
}

export async function fetchBuildingStats(
  signal?: AbortSignal
): Promise<BuildingStatsResponse> {
  const res = await fetch('/api/buildings/stats', {
    method: 'GET',
    credentials: 'include',
    signal
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Nu am putut încărca statisticile clădirilor.'),
      res.status
    );
  }
  return (await res.json()) as BuildingStatsResponse;
}

export async function fetchLatestEarthquakes(
  limit = 5,
  signal?: AbortSignal
): Promise<{ items: EarthquakeItem[]; offlineFallback: boolean }> {
  try {
    const res = await fetch(`/api/earthquakes?limit=${limit}`, {
      method: 'GET',
      credentials: 'include',
      signal
    });
    if (!res.ok) {
      throw new ApiError('Nu am putut încărca datele seismice.', res.status);
    }
    const data = (await res.json()) as { items: EarthquakeItem[] };
    if (data.items.length === 0) {
      return { items: OFFLINE_EARTHQUAKES, offlineFallback: true };
    }
    return { items: data.items, offlineFallback: false };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return { items: OFFLINE_EARTHQUAKES, offlineFallback: true };
  }
}

const ALERT_PREFS_KEY = 'seismo-alert-prefs';

export function getAlertPreferences(): AlertPreferences {
  try {
    const raw = window.localStorage.getItem(ALERT_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AlertPreferences>;
      return {
        sector: parsed.sector ?? '1',
        thresholdRule: parsed.thresholdRule === 'ro_4_5' ? 'ro_4_5' : 'felt_or_5'
      };
    }
  } catch {
    // ignore storage errors
  }
  return { sector: '1', thresholdRule: 'felt_or_5' };
}

export async function fetchEarthquakes(
  query: { minMagnitude?: number; feltOnly?: boolean; rootOnly?: boolean; limit?: number } = {},
  signal?: AbortSignal
): Promise<{ total: number; items: EarthquakeItem[]; offlineFallback: boolean }> {
  const params = new URLSearchParams();
  if (query.minMagnitude !== undefined) params.set('minMagnitude', String(query.minMagnitude));
  if (query.feltOnly) params.set('feltOnly', 'true');
  if (query.rootOnly) params.set('rootOnly', 'true');
  params.set('limit', String(query.limit ?? 50));

  try {
    const res = await fetch(`/api/earthquakes?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      signal
    });
    if (!res.ok) {
      throw new ApiError(
        await parseErrorMessage(res, 'Nu am putut încărca lista de cutremure.'),
        res.status
      );
    }
    const data = (await res.json()) as { total: number; items: EarthquakeItem[] };
    return { total: data.total, items: data.items, offlineFallback: false };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    if (err instanceof ApiError && navigator.onLine !== false) {
      throw err;
    }
    return { total: OFFLINE_EARTHQUAKES.length, items: OFFLINE_EARTHQUAKES, offlineFallback: true };
  }
}

export async function fetchEarthquakesStatus(
  signal?: AbortSignal
): Promise<InfpFeedStatusResponse | null> {
  try {
    const res = await fetch('/api/earthquakes/status', {
      method: 'GET',
      credentials: 'include',
      signal
    });
    if (!res.ok) {
      return null;
    }
    return (await res.json()) as InfpFeedStatusResponse;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return null;
  }
}

export async function fetchEarthquakeDetail(
  id: string,
  signal?: AbortSignal
): Promise<EarthquakeDetailResponse> {
  const res = await fetch(`/api/earthquakes/${encodeURIComponent(id)}`, {
    method: 'GET',
    credentials: 'include',
    signal
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Nu am putut încărca detaliile evenimentului seismic.'),
      res.status
    );
  }
  return (await res.json()) as EarthquakeDetailResponse;
}

export async function fetchFeltReports(
  id: string,
  signal?: AbortSignal
): Promise<FeltReportsResponse> {
  const res = await fetch(`/api/earthquakes/${encodeURIComponent(id)}/felt`, {
    method: 'GET',
    credentials: 'include',
    signal
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Nu am putut încărca rapoartele „Am simțit”.'),
      res.status
    );
  }
  return (await res.json()) as FeltReportsResponse;
}

export async function submitFeltReport(
  id: string,
  payload: {
    intensity: number;
    sector?: 'Sector 1' | 'Sector 2' | 'Sector 3' | 'Sector 4' | 'Sector 5' | 'Sector 6';
    notes?: string;
  }
): Promise<{ updated: boolean; report: FeltReportItem }> {
  const csrfToken = await fetchCsrfToken();
  const res = await fetch(`/api/earthquakes/${encodeURIComponent(id)}/felt`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken
    },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Nu am putut trimite raportul „Am simțit”.'),
      res.status
    );
  }
  return (await res.json()) as { updated: boolean; report: FeltReportItem };
}

export async function fetchMySubscription(
  signal?: AbortSignal
): Promise<{ subscription: SubscriptionRecord | null; role: UserRole }> {
  const res = await fetch('/api/subscriptions/me', {
    method: 'GET',
    credentials: 'include',
    signal
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Nu am putut încărca preferințele de alertă.'),
      res.status
    );
  }
  return (await res.json()) as { subscription: SubscriptionRecord | null; role: UserRole };
}

export async function saveMySubscription(payload: {
  preferredSector: 'all' | '1' | '2' | '3' | '4' | '5' | '6';
  minMagnitude: number;
  notifyFeltInBucharest: boolean;
  isActive: boolean;
}): Promise<{ subscription: SubscriptionRecord; role: UserRole }> {
  const csrfToken = await fetchCsrfToken();
  const res = await fetch('/api/subscriptions/me', {
    method: 'PUT',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken
    },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Nu am putut salva preferințele de alertă.'),
      res.status
    );
  }
  return (await res.json()) as { subscription: SubscriptionRecord; role: UserRole };
}

export async function deactivateMySubscription(): Promise<{
  subscription: SubscriptionRecord | null;
  role: UserRole;
}> {
  const csrfToken = await fetchCsrfToken();
  const res = await fetch('/api/subscriptions/me', {
    method: 'DELETE',
    credentials: 'include',
    headers: {
      'X-CSRF-Token': csrfToken
    }
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Nu am putut dezactiva alertele.'),
      res.status
    );
  }
  return (await res.json()) as { subscription: SubscriptionRecord | null; role: UserRole };
}

export function saveAlertPreferences(prefs: AlertPreferences): void {
  try {
    window.localStorage.setItem(ALERT_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export async function fetchReviewQueue(
  params: {
    filter?: 'all' | 'geocode' | 'duplicate' | 'reviewed';
    q?: string;
    page?: number;
    limit?: number;
  } = {},
  signal?: AbortSignal
): Promise<ReviewQueueResponse> {
  const qs = new URLSearchParams();
  if (params.filter) qs.set('filter', params.filter);
  if (params.q) qs.set('q', params.q);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  const res = await fetch(`/api/buildings/review-queue?${qs.toString()}`, {
    method: 'GET',
    credentials: 'include',
    signal
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Nu s-a putut încărca lista de verificare. Reîncearcă.'),
      res.status
    );
  }
  return (await res.json()) as ReviewQueueResponse;
}

export async function patchBuildingGeocode(
  buildingId: string,
  payload: {
    geocodeStatus: 'confirmed' | 'rejected';
    lat?: number | null;
    lng?: number | null;
    duplicateStatus?: 'none' | 'candidate' | 'confirmed_distinct';
    reviewNotes?: string | null;
  }
): Promise<{ building: BuildingItem }> {
  const csrfToken = await fetchCsrfToken();
  const res = await fetch(`/api/buildings/${encodeURIComponent(buildingId)}/geocode`, {
    method: 'PATCH',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken
    },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Nu am putut salva decizia pentru această clădire.'),
      res.status
    );
  }
  return (await res.json()) as { building: BuildingItem };
}

export async function uploadBuildingPhoto(
  buildingId: string,
  file: File,
  caption?: string
): Promise<{ photo: BuildingPhotoItem }> {
  const csrfToken = await fetchCsrfToken();
  const formData = new FormData();
  formData.append('photo', file);
  if (caption && caption.trim().length > 0) {
    formData.append('caption', caption.trim());
  }
  const res = await fetch(`/api/buildings/${encodeURIComponent(buildingId)}/photos`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'X-CSRF-Token': csrfToken
    },
    body: formData
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Nu am putut încărca fotografia. Verifică formatul și dimensiunea.'),
      res.status
    );
  }
  return (await res.json()) as { photo: BuildingPhotoItem };
}

export async function deleteBuildingPhoto(
  buildingId: string,
  photoId: string
): Promise<{ deleted: boolean; id: string }> {
  const csrfToken = await fetchCsrfToken();
  const res = await fetch(
    `/api/buildings/${encodeURIComponent(buildingId)}/photos/${encodeURIComponent(photoId)}`,
    {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        'X-CSRF-Token': csrfToken
      }
    }
  );
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Nu am putut șterge fotografia.'),
      res.status
    );
  }
  return (await res.json()) as { deleted: boolean; id: string };
}
