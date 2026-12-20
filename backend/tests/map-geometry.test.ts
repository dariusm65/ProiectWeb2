import { describe, expect, it } from 'vitest';
import {
  spreadCoLocatedPoints,
  type GeoPointItem
} from '../../frontend/src/utils/mapGeometry.js';

function approxDistanceMeters(
  aLng: number,
  aLat: number,
  bLng: number,
  bLat: number
): number {
  const meanLatRad = (((aLat + bLat) / 2) * Math.PI) / 180;
  const dy = (aLat - bLat) * 111_320;
  const dx = (aLng - bLng) * 111_320 * Math.cos(meanLatRad);
  return Math.hypot(dx, dy);
}

describe('MapLibre co-located building coordinate spreading (mapGeometry)', () => {
  const originLat = 44.43521;
  const originLng = 26.10142;

  it('keeps unique coordinates untouched with coLocatedCount = 1', () => {
    const items: GeoPointItem[] = [
      { id: 'b-1', lat: 44.43521, lng: 26.10142 },
      { id: 'b-2', lat: 44.44112, lng: 26.09631 }
    ];

    const result = spreadCoLocatedPoints(items);
    expect(result).toHaveLength(2);
    expect(result[0]!.coordinates).toEqual([26.10142, 44.43521]);
    expect(result[0]!.coLocatedCount).toBe(1);
    expect(result[1]!.coordinates).toEqual([26.09631, 44.44112]);
    expect(result[1]!.coLocatedCount).toBe(1);
  });

  it('spreads 2 and 12 co-located buildings into distinct coordinates with >= 9m pairwise spacing and <= 26m max offset', () => {
    for (const count of [2, 12]) {
      const items: GeoPointItem[] = Array.from({ length: count }, (_, idx) => ({
        id: `building-${String(idx + 1).padStart(2, '0')}`,
        lat: originLat,
        lng: originLng
      }));

      const result = spreadCoLocatedPoints(items);
      expect(result).toHaveLength(count);

      const coordKeys = new Set(
        result.map((r) => `${r.coordinates[0].toFixed(8)},${r.coordinates[1].toFixed(8)}`)
      );
      expect(coordKeys.size).toBe(count);

      for (const r of result) {
        expect(r.coLocatedCount).toBe(count);
        const offsetFromOrigin = approxDistanceMeters(
          originLng,
          originLat,
          r.coordinates[0],
          r.coordinates[1]
        );
        expect(offsetFromOrigin).toBeGreaterThanOrEqual(8.9);
        expect(offsetFromOrigin).toBeLessThanOrEqual(26);
      }

      let minPairwise = Infinity;
      for (let i = 0; i < result.length; i += 1) {
        for (let j = i + 1; j < result.length; j += 1) {
          const d = approxDistanceMeters(
            result[i]!.coordinates[0],
            result[i]!.coordinates[1],
            result[j]!.coordinates[0],
            result[j]!.coordinates[1]
          );
          if (d < minPairwise) minPairwise = d;
        }
      }
      expect(minPairwise).toBeGreaterThanOrEqual(8.9);
    }
  });

  it('produces identical display coordinates per id regardless of input order', () => {
    const ordered: GeoPointItem[] = Array.from({ length: 12 }, (_, idx) => ({
      id: `b-${String(idx + 1).padStart(2, '0')}`,
      lat: originLat,
      lng: originLng
    }));
    const shuffled: GeoPointItem[] = [
      ordered[7]!,
      ordered[2]!,
      ordered[11]!,
      ordered[0]!,
      ordered[5]!,
      ordered[9]!,
      ordered[1]!,
      ordered[8]!,
      ordered[4]!,
      ordered[10]!,
      ordered[3]!,
      ordered[6]!
    ];

    const fromOrdered = new Map(
      spreadCoLocatedPoints(ordered).map((r) => [r.item.id, r.coordinates])
    );
    const fromShuffled = new Map(
      spreadCoLocatedPoints(shuffled).map((r) => [r.item.id, r.coordinates])
    );

    for (const item of ordered) {
      expect(fromShuffled.get(item.id)).toEqual(fromOrdered.get(item.id));
    }
  });
});
