/**
 * Typed application errors.
 *
 * Every error carries a *user-safe* message plus concrete recovery actions.
 * Technical detail (provider bodies, stack traces, status codes) stays in
 * `cause` / `detail` and is only ever written to the server log — never
 * serialised to the client.
 */

export type ErrorCode =
  | 'INVALID_IMAGE_FORMAT'
  | 'IMAGE_TOO_LARGE'
  | 'MISSING_IMAGE'
  | 'INVALID_BRIEF'
  | 'MISSING_API_KEY'
  | 'VISION_FAILED'
  | 'LLM_FAILED'
  | 'IMAGE_GENERATION_FAILED'
  | 'INVALID_AI_RESPONSE'
  | 'STORAGE_FAILED'
  | 'NETWORK_FAILED'
  | 'UNKNOWN';

export interface AppErrorOptions {
  code: ErrorCode;
  /** Shown to the user. Must never contain keys, URLs with secrets, or raw provider payloads. */
  message: string;
  /** Concrete things the user can do next. */
  recovery?: string[];
  /** Server-log-only technical context. */
  detail?: unknown;
  cause?: unknown;
  /** Whether retrying the same request could plausibly succeed. */
  retryable?: boolean;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly recovery: string[];
  readonly detail?: unknown;
  readonly retryable: boolean;

  constructor(options: AppErrorOptions) {
    super(options.message, { cause: options.cause });
    this.name = 'AppError';
    this.code = options.code;
    this.recovery = options.recovery ?? [];
    this.detail = options.detail;
    this.retryable = options.retryable ?? false;
  }

  /** The only representation that may cross the network to the browser. */
  toClient(): { code: ErrorCode; message: string; recovery: string[]; retryable: boolean } {
    return {
      code: this.code,
      message: this.message,
      recovery: this.recovery,
      retryable: this.retryable,
    };
  }
}

/** Wrap anything thrown into an AppError without leaking internals. */
export function toAppError(err: unknown, fallback: Omit<AppErrorOptions, 'cause'>): AppError {
  if (err instanceof AppError) return err;
  return new AppError({ ...fallback, cause: err, detail: describe(err) });
}

/** Server-log-safe description of an unknown throwable. */
export function describe(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

export function missingKeyError(provider: string, envVar: string): AppError {
  return new AppError({
    code: 'MISSING_API_KEY',
    message: `The ${provider} provider is selected but no API key is configured on the server.`,
    recovery: [
      `Add ${envVar} to .env.local and restart the dev server.`,
      'Or leave the key blank to run the workflow in demo mode.',
    ],
    detail: `missing ${envVar}`,
  });
}

/** Map a provider HTTP failure onto a user-safe error. */
export function providerHttpError(
  code: ErrorCode,
  provider: string,
  status: number,
  body: string,
): AppError {
  const retryable = status === 429 || status >= 500;
  let message = `The ${provider} service could not complete this step.`;
  const recovery: string[] = [];

  if (status === 401 || status === 403) {
    message = `The ${provider} service rejected the server's credentials.`;
    recovery.push('Check that the API key is valid and has access to the configured model.');
  } else if (status === 404) {
    message = `The configured ${provider} model was not found.`;
    recovery.push('Check the model name in .env.local against the provider’s model list.');
  } else if (status === 429) {
    message = `The ${provider} service is rate limiting this account.`;
    recovery.push('Wait a moment and try again.');
  } else if (status >= 500) {
    message = `The ${provider} service returned a server error.`;
    recovery.push('Try again in a moment — this is usually transient.');
  } else {
    recovery.push('Try again, or switch providers in .env.local.');
  }

  return new AppError({
    code,
    message,
    recovery,
    retryable,
    // Body is truncated and kept server-side only.
    detail: { provider, status, body: body.slice(0, 800) },
  });
}
