const RO_PERCENT_INT = new Intl.NumberFormat('ro-RO', {
  maximumFractionDigits: 0
});

const RO_PERCENT_DEC = new Intl.NumberFormat('ro-RO', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1
});

export function formatDecimalRo(value: number, fractionDigits = 1): string {
  return new Intl.NumberFormat('ro-RO', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits
  }).format(value);
}

export function formatShortInfpId(eventId: string): string {
  const trimmed = eventId.trim();
  if (!trimmed.toLowerCase().startsWith('quakeml:')) {
    return trimmed;
  }
  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
  }
  return parts[parts.length - 1] ?? trimmed;
}

export function formatPercentRo(part: number, total: number): string {
  if (total <= 0) return '0%';
  const pct = (part / total) * 100;
  if (pct === 0 || pct >= 10) {
    return `${RO_PERCENT_INT.format(pct)}%`;
  }
  return `${RO_PERCENT_DEC.format(pct)}%`;
}

export function formatDaysAgoRo(days: number): string {
  const safeDays = Math.max(1, Math.floor(days));
  if (safeDays === 1) return 'acum 1 zi';
  const mod100 = safeDays % 100;
  if (mod100 >= 1 && mod100 <= 19) {
    return `acum ${safeDays} zile`;
  }
  return `acum ${safeDays} de zile`;
}

export function formatElapsedPhraseRo(
  occurredAt: string | Date,
  nowMs: number = Date.now()
): string {
  const date = occurredAt instanceof Date ? occurredAt : new Date(occurredAt);
  const elapsedMs = Math.max(0, nowMs - date.getTime());
  const elapsedMins = Math.floor(elapsedMs / 60_000);
  const elapsedHours = Math.floor(elapsedMs / 3_600_000);

  if (elapsedMins < 1) {
    return 'acum câteva secunde';
  }
  if (elapsedMins < 60) {
    return `acum ${elapsedMins} min`;
  }
  if (elapsedHours < 48) {
    return `acum ${elapsedHours} h`;
  }
  return formatDaysAgoRo(Math.floor(elapsedHours / 24));
}

export function formatRelativeTimeRo(
  occurredAt: string | Date,
  nowMs: number = Date.now()
): string {
  const date = occurredAt instanceof Date ? occurredAt : new Date(occurredAt);
  const elapsedMs = Math.max(0, nowMs - date.getTime());
  const elapsedMins = Math.floor(elapsedMs / 60_000);
  const elapsedHours = Math.floor(elapsedMs / 3_600_000);

  if (elapsedHours >= 48) {
    const days = Math.floor(elapsedHours / 24);
    const dateStr = date.toLocaleDateString('ro-RO', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
    return `${formatDaysAgoRo(days)} (${dateStr})`;
  }

  const timeStr = date.toLocaleTimeString('ro-RO', {
    hour: '2-digit',
    minute: '2-digit'
  });

  if (elapsedMins < 1) {
    return `chiar acum (${timeStr})`;
  }
  if (elapsedMins < 60) {
    return `acum ${elapsedMins} min (${timeStr})`;
  }
  return `acum ${elapsedHours} h (${timeStr})`;
}
