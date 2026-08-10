/**
 * Server-side configuration.
 *
 * Read lazily (never at module scope) so tests and route handlers can override
 * process.env before the first access. Nothing here is safe to import from a
 * client component — it reads secrets.
 */

export type ProviderName = 'gemini' | 'openai' | 'mock';
export type StorageProviderName = 'local' | 'r2';

export interface R2Config {
  accountId?: string;
  bucket?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  /** Overrides the derived Cloudflare endpoint; set this for plain S3 or MinIO. */
  endpoint?: string;
  region: string;
}

export interface AppConfig {
  vision: { provider: ProviderName; model: string };
  llm: { provider: ProviderName; model: string };
  image: { provider: ProviderName; model: string };
  storage: { provider: StorageProviderName; dir: string; r2: R2Config };
  database: { url?: string; poolSize: number; migrateOnBoot: boolean };
  limits: { maxUploadBytes: number };
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  keys: { gemini?: string; openai?: string };
}

function env(name: string): string | undefined {
  const raw = process.env[name];
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

/**
 * Values that are obviously copied straight from the setup docs.
 *
 * Treating these as "no key" keeps the app in demo mode with a clear banner,
 * instead of appearing live and then failing every request with a credentials
 * error that looks like a real problem.
 */
const PLACEHOLDER_KEY_PATTERN =
  /^(your[-_ ]?(api[-_ ]?)?key([-_ ]?here)?|<[^>]+>|xxx+|todo|changeme|placeholder|sk-xxx.*)$/i;

// getConfig() runs on every request, so the warning is emitted once per key.
const warnedPlaceholders = new Set<string>();

function apiKey(name: string): string | undefined {
  const value = env(name);
  if (!value) return undefined;

  if (PLACEHOLDER_KEY_PATTERN.test(value)) {
    if (!warnedPlaceholders.has(name)) {
      warnedPlaceholders.add(name);
      console.warn(
        `[pv-ai] ${name} looks like a placeholder ("${value}") — treating it as unset. ` +
          `Replace it with a real key to leave demo mode.`,
      );
    }
    return undefined;
  }

  return value;
}

/**
 * Resolve a provider for one AI interface.
 *
 * Explicit env wins. Otherwise we auto-detect from whichever key is present so
 * a developer only has to paste one key to get a real run. With no keys at all
 * we fall back to `mock`, which the UI labels as demo output.
 */
function resolveProvider(
  explicit: string | undefined,
  preference: ProviderName[],
  keys: { gemini?: string; openai?: string },
): ProviderName {
  if (explicit === 'gemini' || explicit === 'openai' || explicit === 'mock') {
    return explicit;
  }
  for (const candidate of preference) {
    if (candidate === 'gemini' && keys.gemini) return 'gemini';
    if (candidate === 'openai' && keys.openai) return 'openai';
  }
  return 'mock';
}

export function getConfig(): AppConfig {
  const keys = { gemini: apiKey('GEMINI_API_KEY'), openai: apiKey('OPENAI_API_KEY') };

  const visionProvider = resolveProvider(env('VISION_PROVIDER'), ['gemini', 'openai'], keys);
  const llmProvider = resolveProvider(env('LLM_PROVIDER'), ['gemini', 'openai'], keys);
  const imageProvider = resolveProvider(env('IMAGE_PROVIDER'), ['gemini', 'openai'], keys);

  const visionModels: Record<ProviderName, string> = {
    gemini: env('GEMINI_VISION_MODEL') ?? 'gemini-2.5-flash',
    openai: env('OPENAI_VISION_MODEL') ?? 'gpt-4o-mini',
    mock: 'mock-vision-1',
  };
  const llmModels: Record<ProviderName, string> = {
    gemini: env('GEMINI_LLM_MODEL') ?? 'gemini-2.5-flash',
    openai: env('OPENAI_LLM_MODEL') ?? 'gpt-4o-mini',
    mock: 'mock-llm-1',
  };
  const imageModels: Record<ProviderName, string> = {
    gemini: env('GEMINI_IMAGE_MODEL') ?? 'gemini-2.5-flash-image',
    openai: env('OPENAI_IMAGE_MODEL') ?? 'gpt-image-1',
    mock: 'mock-image-1',
  };

  const maxUploadMb = Number(env('MAX_UPLOAD_MB') ?? '12');
  const logLevel = env('LOG_LEVEL') ?? 'info';

  const r2: R2Config = {
    accountId: env('R2_ACCOUNT_ID'),
    bucket: env('R2_BUCKET'),
    accessKeyId: env('R2_ACCESS_KEY_ID'),
    secretAccessKey: env('R2_SECRET_ACCESS_KEY'),
    endpoint: env('R2_ENDPOINT'),
    region: env('R2_REGION') ?? 'auto',
  };

  // Auto-detect object storage the same way providers are detected: configure
  // the credentials and it switches, no second variable to remember.
  const explicitStorage = env('STORAGE_PROVIDER');
  const storageProvider: StorageProviderName =
    explicitStorage === 'r2' || explicitStorage === 'local'
      ? explicitStorage
      : r2.bucket && r2.accessKeyId && r2.secretAccessKey
        ? 'r2'
        : 'local';

  const poolSize = Number(env('DATABASE_POOL_SIZE') ?? '10');

  return {
    vision: { provider: visionProvider, model: visionModels[visionProvider] },
    llm: { provider: llmProvider, model: llmModels[llmProvider] },
    image: { provider: imageProvider, model: imageModels[imageProvider] },
    storage: { provider: storageProvider, dir: env('LOCAL_STORAGE_DIR') ?? '.data', r2 },
    database: {
      // Railway injects DATABASE_URL when a Postgres service is attached.
      url: env('DATABASE_URL'),
      poolSize: Number.isFinite(poolSize) && poolSize > 0 ? poolSize : 10,
      migrateOnBoot: env('MIGRATE_ON_BOOT') !== 'false',
    },
    limits: {
      maxUploadBytes: (Number.isFinite(maxUploadMb) && maxUploadMb > 0 ? maxUploadMb : 12) * 1024 * 1024,
    },
    logLevel: (['debug', 'info', 'warn', 'error'] as const).includes(logLevel as 'debug')
      ? (logLevel as AppConfig['logLevel'])
      : 'info',
    keys,
  };
}

/** True when any stage will produce demo output rather than a real model call. */
export function demoStages(config: AppConfig): Array<'vision' | 'llm' | 'image'> {
  const stages: Array<'vision' | 'llm' | 'image'> = [];
  if (config.vision.provider === 'mock') stages.push('vision');
  if (config.llm.provider === 'mock') stages.push('llm');
  if (config.image.provider === 'mock') stages.push('image');
  return stages;
}
