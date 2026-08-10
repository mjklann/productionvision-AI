/**
 * Minimal Gemini REST client.
 *
 * Deliberately dependency-free: the whole surface we need is one endpoint, and
 * avoiding an SDK keeps the provider seam thin and the app portable.
 */

import { getConfig } from '@/lib/config';
import type { ProviderUsage } from '@/lib/ai/types';
import { AppError, missingKeyError, providerHttpError, type ErrorCode } from '@/lib/errors';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export interface GeminiPart {
  text?: string;
  inline_data?: { mime_type: string; data: string };
}

export interface GeminiGenerateOptions {
  model: string;
  parts: GeminiPart[];
  systemInstruction?: string;
  responseMimeType?: string;
  /** Required by image-output models; omit for text models. */
  responseModalities?: string[];
  temperature?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
  /** Which pipeline stage this call belongs to, for error mapping. */
  errorCode: ErrorCode;
}

export interface GeminiResponse {
  text: string;
  images: { mimeType: string; data: string }[];
  responseId: string | null;
  finishReason: string | null;
  usage: ProviderUsage;
}

export function geminiApiKey(): string {
  const key = getConfig().keys.gemini;
  if (!key) throw missingKeyError('Google Gemini', 'GEMINI_API_KEY');
  return key;
}

export async function geminiGenerateContent(
  options: GeminiGenerateOptions,
): Promise<GeminiResponse> {
  const key = geminiApiKey();

  const generationConfig: Record<string, unknown> = {};
  if (options.responseMimeType) generationConfig.responseMimeType = options.responseMimeType;
  if (options.responseModalities) generationConfig.responseModalities = options.responseModalities;
  if (options.temperature !== undefined) generationConfig.temperature = options.temperature;
  if (options.maxOutputTokens !== undefined) {
    generationConfig.maxOutputTokens = options.maxOutputTokens;
  }

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts: options.parts }],
  };
  if (Object.keys(generationConfig).length > 0) body.generationConfig = generationConfig;
  if (options.systemInstruction) {
    body.systemInstruction = { parts: [{ text: options.systemInstruction }] };
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/models/${options.model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (err) {
    throw new AppError({
      code: 'NETWORK_FAILED',
      message: 'The server could not reach the Google Gemini API.',
      recovery: ['Check the machine’s network connection and try again.'],
      retryable: true,
      cause: err,
    });
  }

  if (!response.ok) {
    throw providerHttpError(options.errorCode, 'Google Gemini', response.status, await safeText(response));
  }

  const payload = (await response.json()) as GeminiApiPayload;
  const candidate = payload.candidates?.[0];

  if (!candidate) {
    // A blocked prompt returns 200 with no candidates — worth distinguishing.
    const blockReason = payload.promptFeedback?.blockReason;
    throw new AppError({
      code: options.errorCode,
      message: blockReason
        ? 'Gemini declined to process this request due to its safety filters.'
        : 'Gemini returned an empty response.',
      recovery: blockReason
        ? ['Try a different venue photograph or reword the event description.']
        : ['Try again — this is usually transient.'],
      retryable: !blockReason,
      detail: { blockReason, model: options.model },
    });
  }

  const text: string[] = [];
  const images: { mimeType: string; data: string }[] = [];

  for (const part of candidate.content?.parts ?? []) {
    if (typeof part.text === 'string') text.push(part.text);
    const inline = part.inlineData ?? part.inline_data;
    if (inline?.data) {
      images.push({ mimeType: inline.mimeType ?? inline.mime_type ?? 'image/png', data: inline.data });
    }
  }

  const metadata = payload.usageMetadata;

  return {
    text: text.join('\n').trim(),
    images,
    responseId: payload.responseId ?? null,
    finishReason: candidate.finishReason ?? null,
    usage: {
      inputTokens: metadata?.promptTokenCount,
      outputTokens: metadata?.candidatesTokenCount,
      totalTokens: metadata?.totalTokenCount,
      images: images.length > 0 ? images.length : undefined,
    },
  };
}

interface GeminiInlineData {
  data?: string;
  mimeType?: string;
  mime_type?: string;
}

interface GeminiApiPayload {
  candidates?: {
    content?: { parts?: { text?: string; inlineData?: GeminiInlineData; inline_data?: GeminiInlineData }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  responseId?: string;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

async function safeText(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return '<unreadable body>';
  }
}
