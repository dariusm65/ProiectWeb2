import type pg from 'pg';
import type { AppConfig } from '../config.js';
import { pollInfpOnce } from '../ingest/infp.js';

export interface InfpPollerHandle {
  stop: () => void;
}

export function startInfpPoller(pool: pg.Pool, config: AppConfig): InfpPollerHandle {
  if (!config.infpFeedUrl) {
    return { stop: () => {} };
  }

  let running = false;
  const runTick = async () => {
    if (running) return;
    running = true;
    try {
      const res = await pollInfpOnce(pool, config);
      if (!res.ok && config.nodeEnv !== 'test') {
        console.warn(`[infp-poller] poll warning: ${res.error ?? 'unknown error'}`);
      }
    } catch (err) {
      if (config.nodeEnv !== 'test') {
        console.warn('[infp-poller] unexpected error:', err instanceof Error ? err.message : err);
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
