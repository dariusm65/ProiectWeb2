import { describe, expect, it } from 'vitest';
import {
  formatDaysAgoRo,
  formatDecimalRo,
  formatElapsedPhraseRo,
  formatPercentRo,
  formatRelativeTimeRo,
  formatShortInfpId
} from '../../frontend/src/utils/formatters.js';

describe('Romanian relative time & percentage formatters', () => {
  const now = new Date('2026-12-20T15:00:00Z').getTime();

  it('formats < 1 min, < 60 min, and < 48 h with (HH:MM)', () => {
    expect(formatRelativeTimeRo(new Date(now - 30_000), now)).toMatch(/^chiar acum \(\d{2}:\d{2}\)$/);
    expect(formatRelativeTimeRo(new Date(now - 60_000), now)).toMatch(/^acum 1 min \(\d{2}:\d{2}\)$/);
    expect(formatRelativeTimeRo(new Date(now - 59 * 60_000), now)).toMatch(
      /^acum 59 min \(\d{2}:\d{2}\)$/
    );
    expect(formatRelativeTimeRo(new Date(now - 60 * 60_000), now)).toMatch(
      /^acum 1 h \(\d{2}:\d{2}\)$/
    );
    expect(formatRelativeTimeRo(new Date(now - 47 * 3_600_000), now)).toMatch(
      /^acum 47 h \(\d{2}:\d{2}\)$/
    );
  });

  it('formats >= 48 h in days with Romanian pluralization and short ro-RO date', () => {
    expect(formatDaysAgoRo(1)).toBe('acum 1 zi');
    expect(formatDaysAgoRo(2)).toBe('acum 2 zile');
    expect(formatDaysAgoRo(19)).toBe('acum 19 zile');
    expect(formatDaysAgoRo(20)).toBe('acum 20 de zile');
    expect(formatDaysAgoRo(67)).toBe('acum 67 de zile');
    expect(formatDaysAgoRo(100)).toBe('acum 100 de zile');
    expect(formatDaysAgoRo(101)).toBe('acum 101 zile');
    expect(formatDaysAgoRo(119)).toBe('acum 119 zile');
    expect(formatDaysAgoRo(120)).toBe('acum 120 de zile');

    const twoDaysAgo = new Date(now - 48 * 3_600_000);
    expect(formatRelativeTimeRo(twoDaysAgo, now)).toBe('acum 2 zile (18 dec. 2026)');

    const sixtySevenDaysAgo = new Date('2026-10-13T20:10:16Z');
    expect(formatRelativeTimeRo(sixtySevenDaysAgo, now)).toBe('acum 67 de zile (13 oct. 2026)');
  });

  it('formats percentages using Romanian comma decimal separator', () => {
    expect(formatPercentRo(0, 0)).toBe('0%');
    expect(formatPercentRo(0, 2799)).toBe('0%');
    expect(formatPercentRo(11, 2799)).toBe('0,4%');
    expect(formatPercentRo(118, 2799)).toBe('4,2%');
    expect(formatPercentRo(144, 2799)).toBe('5,1%');
    expect(formatPercentRo(168, 2799)).toBe('6,0%');
    expect(formatPercentRo(415, 2799)).toBe('15%');
  });

  it('formats compact elapsed phrases for INFP feed status indicator', () => {
    expect(formatElapsedPhraseRo(new Date(now - 20_000), now)).toBe('acum câteva secunde');
    expect(formatElapsedPhraseRo(new Date(now - 60_000), now)).toBe('acum 1 min');
    expect(formatElapsedPhraseRo(new Date(now - 15 * 60_000), now)).toBe('acum 15 min');
    expect(formatElapsedPhraseRo(new Date(now - 3 * 3_600_000), now)).toBe('acum 3 h');
    expect(formatElapsedPhraseRo(new Date(now - 48 * 3_600_000), now)).toBe('acum 2 zile');
    expect(formatElapsedPhraseRo(new Date('2026-10-13T20:10:16Z'), now)).toBe('acum 67 de zile');
  });

  it('formats Romanian decimals and compact INFP QuakeML IDs', () => {
    expect(formatDecimalRo(246.3, 1)).toBe('246,3');
    expect(formatDecimalRo(13.84, 1)).toBe('13,8');
    expect(formatDecimalRo(1.0, 1)).toBe('1,0');
    expect(
      formatShortInfpId('quakeml:apiv2.infp.ro/event/atlas24/2026286/00000036')
    ).toBe('2026286/00000036');
    expect(formatShortInfpId('INFP-2026-1213')).toBe('INFP-2026-1213');
  });
});
