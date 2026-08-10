/**
 * Tolerant JSON extraction for LLM output.
 *
 * Models are asked for strict JSON, but they still wrap it in prose or code
 * fences often enough that blind `JSON.parse` is a liability. This module does
 * best-effort recovery; anything it cannot recover is surfaced as a typed
 * INVALID_AI_RESPONSE error rather than a crash.
 */

import { z } from 'zod';
import { AppError } from '@/lib/errors';

/** Pull the most plausible JSON object/array out of a model response. */
export function extractJson(raw: string): unknown {
  const text = raw.trim();
  if (!text) throw new SyntaxError('empty response');

  const candidates = [text, ...fencedBlocks(text), ...balancedSpans(text)];

  for (const candidate of candidates) {
    const attempt = tryParse(candidate) ?? tryParse(stripTrailingCommas(candidate));
    if (attempt !== undefined) return attempt;
  }

  throw new SyntaxError('no parseable JSON found in model response');
}

function tryParse(text: string): unknown | undefined {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Contents of ```json … ``` / ``` … ``` fences. */
function fencedBlocks(text: string): string[] {
  const blocks: string[] = [];
  const fence = /```(?:json|JSON)?\s*([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fence.exec(text)) !== null) {
    if (match[1]) blocks.push(match[1].trim());
  }
  return blocks;
}

/**
 * Every balanced {...} / [...] span, longest first. Handles prose on either
 * side of the JSON and ignores braces that appear inside strings.
 */
function balancedSpans(text: string): string[] {
  const spans: string[] = [];

  for (const [open, close] of [
    ['{', '}'],
    ['[', ']'],
  ] as const) {
    const start = text.indexOf(open);
    if (start === -1) continue;

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = start; i < text.length; i++) {
      const ch = text[i];

      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }

      if (ch === '"') inString = true;
      else if (ch === open) depth++;
      else if (ch === close) {
        depth--;
        if (depth === 0) {
          spans.push(text.slice(start, i + 1));
          break;
        }
      }
    }
  }

  return spans.sort((a, b) => b.length - a.length);
}

function stripTrailingCommas(text: string): string {
  return text.replace(/,\s*([}\]])/g, '$1');
}

/**
 * Parse + schema-validate a model response.
 *
 * `onRepair` is an optional single-shot repair pass: the caller can hand the
 * malformed text back to the model with the validation errors attached. If it
 * is absent or also fails, we raise a user-understandable error and keep the
 * technical detail server-side.
 */
export async function parseModelJson<T>(
  raw: string,
  // Input typed as `unknown` so `T` resolves to the schema's *output* type —
  // otherwise fields carrying a zod `.default()` infer as optional here.
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  context: { stage: string; provider: string; model: string },
  onRepair?: (raw: string, problem: string) => Promise<string>,
): Promise<{ value: T; repaired: boolean }> {
  const firstAttempt = validate(raw, schema);
  if (firstAttempt.ok) return { value: firstAttempt.value, repaired: false };

  if (onRepair) {
    try {
      const repairedText = await onRepair(raw, firstAttempt.problem);
      const secondAttempt = validate(repairedText, schema);
      if (secondAttempt.ok) return { value: secondAttempt.value, repaired: true };
    } catch {
      // Fall through to the typed error below.
    }
  }

  throw new AppError({
    code: 'INVALID_AI_RESPONSE',
    message: `The ${context.provider} model returned a response this app could not read.`,
    recovery: [
      'Try again — model output varies between runs.',
      'If it keeps failing, switch to a different model or provider in .env.local.',
    ],
    retryable: true,
    detail: {
      stage: context.stage,
      provider: context.provider,
      model: context.model,
      problem: firstAttempt.problem,
      excerpt: raw.slice(0, 1200),
    },
  });
}

function validate<T>(
  raw: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): { ok: true; value: T } | { ok: false; problem: string } {
  let parsed: unknown;
  try {
    parsed = extractJson(raw);
  } catch (err) {
    return { ok: false, problem: err instanceof Error ? err.message : 'unparseable response' };
  }

  const result = schema.safeParse(parsed);
  if (result.success) return { ok: true, value: result.data };

  const problem = result.error.issues
    .slice(0, 8)
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ');
  return { ok: false, problem };
}
