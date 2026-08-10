/**
 * Structured server-side logging for the AI pipeline.
 *
 * Logs provider / model / requestId / stage / duration / errors.
 * Never logs API keys, credentials, image bytes, or the user's free text
 * beyond a short truncated excerpt used for debugging prompts.
 */

import { getConfig } from '@/lib/config';

type Level = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const SECRET_KEY_PATTERN = /(key|token|secret|authorization|password|credential)/i;

/** Strip anything that looks like a credential before it reaches the log. */
function redact(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[depth-limit]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > 1000 ? `${value.slice(0, 1000)}…[truncated]` : value;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 25).map((v) => redact(v, depth + 1));

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SECRET_KEY_PATTERN.test(k) ? '[redacted]' : redact(v, depth + 1);
  }
  return out;
}

export interface LogFields {
  requestId?: string;
  stage?: string;
  provider?: string;
  model?: string;
  durationMs?: number;
  [key: string]: unknown;
}

function write(level: Level, message: string, fields: LogFields = {}): void {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[getConfig().logLevel]) return;

  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...(redact(fields) as Record<string, unknown>),
  };

  const line = `[pv-ai] ${JSON.stringify(entry)}`;
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (msg: string, fields?: LogFields) => write('debug', msg, fields),
  info: (msg: string, fields?: LogFields) => write('info', msg, fields),
  warn: (msg: string, fields?: LogFields) => write('warn', msg, fields),
  error: (msg: string, fields?: LogFields) => write('error', msg, fields),
};

/** A logger bound to one pipeline run. */
export function requestLogger(requestId: string) {
  return {
    debug: (msg: string, fields?: LogFields) => logger.debug(msg, { requestId, ...fields }),
    info: (msg: string, fields?: LogFields) => logger.info(msg, { requestId, ...fields }),
    warn: (msg: string, fields?: LogFields) => logger.warn(msg, { requestId, ...fields }),
    error: (msg: string, fields?: LogFields) => logger.error(msg, { requestId, ...fields }),
  };
}

export type RequestLogger = ReturnType<typeof requestLogger>;
