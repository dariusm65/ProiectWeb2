import type pg from 'pg';
import type { AppConfig } from '../config.js';
import { pollInfpOnce } from '../ingest/infp.js';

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
  const runTick = async () => {
    if (running) return;
    running = true;
    try {
      const res = await pollInfpOnce(pool, config);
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
      if (config.nodeEnv !== 'test') {
        console.warn('[p39-infp] unexpected error:', err instanceof Error ? err.message : err);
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
