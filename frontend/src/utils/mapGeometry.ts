const METERS_PER_DEGREE_LAT = 111_320;
const INNER_RING_CAPACITY = 6;
const RING_STEP_METERS = 9;

export interface GeoPointItem {
  id: string;
  lat: number;
  lng: number;
}

export interface SpreadGeoPoint<T extends GeoPointItem> {
  item: T;
  coordinates: [number, number];
  coLocatedCount: number;
}

export function coordinateBucketKey(lat: number, lng: number): string {
  return `${lat.toFixed(6)},${lng.toFixed(6)}`;
}

function offsetMetersToLngLat(
  originLat: number,
  originLng: number,
  dxMeters: number,
  dyMeters: number
): [number, number] {
  const metersPerDegreeLng = METERS_PER_DEGREE_LAT * Math.cos((originLat * Math.PI) / 180);
  const displayLat = originLat + dyMeters / METERS_PER_DEGREE_LAT;
  const displayLng =
    metersPerDegreeLng > 1e-6 ? originLng + dxMeters / metersPerDegreeLng : originLng;
  return [displayLng, displayLat];
}

function computeRingOffsets(count: number): Array<[number, number]> {
  if (count <= 1) {
    return [[0, 0]];
  }

  if (count <= INNER_RING_CAPACITY) {
    const radius = Math.max(9, (count * RING_STEP_METERS) / (2 * Math.PI));
    const offsets: Array<[number, number]> = [];
    for (let i = 0; i < count; i += 1) {
      const angle = (2 * Math.PI * i) / count;
      offsets.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
    }
    return offsets;
  }

  const offsets: Array<[number, number]> = [];
  let remaining = count;
  let ringIndex = 0;

  while (remaining > 0) {
    const capacity = INNER_RING_CAPACITY * (ringIndex + 1);
    const inThisRing = Math.min(remaining, capacity);
    const radius = RING_STEP_METERS * (ringIndex + 1);
    const angleOffset = ringIndex === 0 ? 0 : Math.PI / inThisRing;

    for (let i = 0; i < inThisRing; i += 1) {
      const angle = angleOffset + (2 * Math.PI * i) / inThisRing;
      offsets.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
    }

    remaining -= inThisRing;
    ringIndex += 1;
  }

  return offsets;
}

export function spreadCoLocatedPoints<T extends GeoPointItem>(
  items: readonly T[]
): Array<SpreadGeoPoint<T>> {
  const buckets = new Map<string, T[]>();

  for (const item of items) {
    const key = coordinateBucketKey(item.lat, item.lng);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.push(item);
    } else {
      buckets.set(key, [item]);
    }
  }

  const coordsById = new Map<string, { coordinates: [number, number]; coLocatedCount: number }>();

  for (const bucket of buckets.values()) {
    if (bucket.length === 1) {
      const only = bucket[0]!;
      coordsById.set(only.id, {
        coordinates: [only.lng, only.lat],
        coLocatedCount: 1
      });
      continue;
    }

    const sorted = [...bucket].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const origin = sorted[0]!;
    const offsets = computeRingOffsets(sorted.length);

    for (let i = 0; i < sorted.length; i += 1) {
      const item = sorted[i]!;
      const [dxMeters, dyMeters] = offsets[i]!;
      coordsById.set(item.id, {
        coordinates: offsetMetersToLngLat(origin.lat, origin.lng, dxMeters, dyMeters),
        coLocatedCount: sorted.length
      });
    }
  }

  return items.map((item) => {
    const resolved = coordsById.get(item.id)!;
    return {
      item,
      coordinates: resolved.coordinates,
      coLocatedCount: resolved.coLocatedCount
    };
  });
}
