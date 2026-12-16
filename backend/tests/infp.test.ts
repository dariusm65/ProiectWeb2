import type pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { buildInfpRequestUrl, parseInfpFeed, pollInfpOnce } from '../src/ingest/infp.js';
import { makeTestConfig } from './helpers/db.js';

describe('INFP FDSNWS request URL builder', () => {
  it('appends orderby=time and a rolling 30-day starttime when omitted on FDSNWS URLs', () => {
    const now = new Date('2026-12-16T12:00:00Z');
    const rawUrl =
      'https://eida-sc3.infp.ro/fdsnws/event/1/query?format=text&minlat=43.5&maxlat=48.5&minlon=20.0&maxlon=30.0&limit=50';

    const built = new URL(buildInfpRequestUrl(rawUrl, now));
    expect(built.searchParams.get('orderby')).toBe('time');
    expect(built.searchParams.get('starttime')).toBe('2026-11-16T12:00:00');
    expect(built.searchParams.get('limit')).toBe('50');
  });

  it('preserves explicit orderby and starttime parameters if already set in INFP_FEED_URL', () => {
    const now = new Date('2026-12-16T12:00:00Z');
    const customUrl =
      'https://eida-sc3.infp.ro/fdsnws/event/1/query?format=text&orderby=magnitude&starttime=2026-12-01T00:00:00&limit=20';

    const built = new URL(buildInfpRequestUrl(customUrl, now));
    expect(built.searchParams.get('orderby')).toBe('magnitude');
    expect(built.searchParams.get('starttime')).toBe('2026-12-01T00:00:00');
  });

  it('leaves non-FDSNWS feed URLs unchanged', () => {
    const jsonUrl = 'https://infp.example.local/feed.json';
    expect(buildInfpRequestUrl(jsonUrl)).toBe(jsonUrl);
  });

  it('uses the enriched FDSNWS URL when polling INFP', async () => {
    const mockFetch = vi.fn(
      async (_input: RequestInfo | URL) => new Response('#EventID|Time\n', { status: 200 })
    );
    const config = makeTestConfig({
      infpFeedUrl:
        'https://eida-sc3.infp.ro/fdsnws/event/1/query?format=text&minlat=43.5&maxlat=48.5&minlon=20.0&maxlon=30.0&limit=50'
    });
    const fakePool = {} as pg.Pool;

    const result = await pollInfpOnce(fakePool, config, {
      fetchFn: mockFetch as unknown as typeof fetch
    });

    expect(result.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const calledUrl = new URL(String(mockFetch.mock.calls[0]?.[0]));
    expect(calledUrl.searchParams.get('orderby')).toBe('time');
    expect(calledUrl.searchParams.get('starttime')).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
  });

  it('parses timezone-less FDSNWS timestamps as UTC', () => {
    const fdsnText =
      '#EventID|Time|Latitude|Longitude|Depth/km|Author|Catalog|Contributor|ContributorID|MagType|Magnitude|MagAuthor|EventLocationName|EventType\n' +
      'ev-utc-1|2026-12-16T10:15:30.50|45.78|26.68|120|NIEP||niep|ev-utc-1|ml|4.2|niep|Vrancea|earthquake\n';
    const parsed = parseInfpFeed(fdsnText);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.occurredAt.toISOString()).toBe('2026-12-16T10:15:30.500Z');
  });
});
