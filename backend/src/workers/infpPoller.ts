import type pg from 'pg';
import type { AppConfig } from '../config.js';
import { pollInfpOnce, recordInfpPollRun } from '../ingest/infp.js';

export interface InfpPollerHandle {
  stop: () => void;
}

export function startInfpPoller(pool: pg.Pool, config: AppConfig): InfpPollerHandle {
  if (!config.infpPollEnabled || !config.infpFeedUrl) {
    return { stop: () => {} };
  }

  if (config.nodeEnv !== 'test') {
    console.log(
      `[p39-infp] starting poller (url=${config.infpFeedUrl}, intervalMs=${config.infpPollIntervalMs})`
    );
  }

  let running = false;
  const safeRecordTelemetry = async (
    payload: Parameters<typeof recordInfpPollRun>[1]
  ): Promise<void> => {
    try {
      await recordInfpPollRun(pool, payload);
    } catch (telemetryErr) {
      if (config.nodeEnv !== 'test') {
        console.warn(
          '[p39-infp] telemetry write failed:',
          telemetryErr instanceof Error ? telemetryErr.message : telemetryErr
        );
      }
    }
  };

  const runTick = async () => {
    if (running) return;
    running = true;
    try {
      const res = await pollInfpOnce(pool, config);
      await safeRecordTelemetry({
        status: res.ok ? 'ok' : 'error',
        polledCount: res.fetchedCount,
        insertedCount: res.insertedCount,
        errorMessage: res.error ?? null
      });
      if (config.nodeEnv !== 'test') {
        if (res.ok) {
          console.log(
            `[p39-infp] polled=${res.fetchedCount} inserted=${res.insertedCount} (ingested=${res.ingestedCount})`
          );
        } else {
          console.warn(`[p39-infp] poll warning: ${res.error ?? 'unknown error'}`);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await safeRecordTelemetry({
        status: 'error',
        polledCount: 0,
        insertedCount: 0,
        errorMessage: message
      });
      if (config.nodeEnv !== 'test') {
        console.warn('[p39-infp] unexpected error:', message);
      }
    } finally {
      running = false;
    }
  };

  void runTick();
  const timer = setInterval(() => {
    void runTick();
  }, config.infpPollIntervalMs);
  timer.unref();

  return {
    stop: () => clearInterval(timer)
  };
}
