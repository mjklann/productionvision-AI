/**
 * Minimal OpenAI REST client.
 *
 * Exists to prove the provider seam is real: swapping VISION_PROVIDER or
 * LLM_PROVIDER to `openai` changes nothing outside /lib/ai.
 */

import { getConfig } from '@/lib/config';
import type { ProviderUsage } from '@/lib/ai/types';
import { AppError, missingKeyError, providerHttpError, type ErrorCode } from '@/lib/errors';

const API_BASE = 'https://api.openai.com/v1';

export function openAiApiKey(): string {
  const key = getConfig().keys.openai;
  if (!key) throw missingKeyError('OpenAI', 'OPENAI_API_KEY');
  return key;
}

export interface OpenAiChatOptions {
  model: string;
  systemPrompt: string;
  userText: string;
  /** Attached as a data URL for vision-capable models. */
  image?: { data: Uint8Array; mimeType: string };
  /** Prior turns, used by the single-shot JSON repair pass. */
  priorAssistantMessage?: string;
  jsonMode?: boolean;
  temperature?: number;
  signal?: AbortSignal;
  errorCode: ErrorCode;
}

export interface OpenAiChatResponse {
  text: string;
  responseId: string | null;
  usage: ProviderUsage;
}

export async function openAiChat(options: OpenAiChatOptions): Promise<OpenAiChatResponse> {
  const key = openAiApiKey();

  type Content = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
  const userContent: Content[] = [{ type: 'text', text: options.userText }];

  if (options.image) {
    const base64 = Buffer.from(options.image.data).toString('base64');
    userContent.push({
      type: 'image_url',
      image_url: { url: `data:${options.image.mimeType};base64,${base64}` },
    });
  }

  const messages: unknown[] = [
    { role: 'system', content: options.systemPrompt },
    { role: 'user', content: userContent },
  ];
  if (options.priorAssistantMessage) {
    messages.push({ role: 'assistant', content: options.priorAssistantMessage });
  }

  const body: Record<string, unknown> = { model: options.model, messages };
  if (options.jsonMode) body.response_format = { type: 'json_object' };
  if (options.temperature !== undefined) body.temperature = options.temperature;

  const response = await request(`${API_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: options.signal,
  });

  if (!response.ok) {
    throw providerHttpError(options.errorCode, 'OpenAI', response.status, await safeText(response));
  }

  const payload = (await response.json()) as {
    id?: string;
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };
  const text = payload.choices?.[0]?.message?.content ?? '';

  if (!text.trim()) {
    throw new AppError({
      code: options.errorCode,
      message: 'OpenAI returned an empty response.',
      recovery: ['Try again — this is usually transient.'],
      retryable: true,
      detail: { model: options.model },
    });
  }

  return {
    text,
    responseId: payload.id ?? null,
    usage: {
      inputTokens: payload.usage?.prompt_tokens,
      outputTokens: payload.usage?.completion_tokens,
      totalTokens: payload.usage?.total_tokens,
    },
  };
}

export interface OpenAiImageEditOptions {
  model: string;
  prompt: string;
  image: { data: Uint8Array; mimeType: string };
  size?: string;
  signal?: AbortSignal;
}

export interface OpenAiImageEditResponse {
  base64: string;
  mimeType: string;
  responseId: string | null;
  usage: ProviderUsage;
}

/** Image-to-image via the images/edits endpoint. */
export async function openAiImageEdit(
  options: OpenAiImageEditOptions,
): Promise<OpenAiImageEditResponse> {
  const key = openAiApiKey();

  const form = new FormData();
  form.append('model', options.model);
  form.append('prompt', options.prompt);
  if (options.size) form.append('size', options.size);
  form.append(
    'image',
    new Blob([new Uint8Array(options.image.data)], { type: options.image.mimeType }),
    `venue.${options.image.mimeType === 'image/jpeg' ? 'jpg' : 'png'}`,
  );

  const response = await request(`${API_BASE}/images/edits`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: options.signal,
  });

  if (!response.ok) {
    throw providerHttpError(
      'IMAGE_GENERATION_FAILED',
      'OpenAI',
      response.status,
      await safeText(response),
    );
  }

  const payload = (await response.json()) as {
    created?: number;
    data?: { b64_json?: string }[];
    usage?: { input_tokens?: number; output_tokens?: number; total_tokens?: number };
  };
  const base64 = payload.data?.[0]?.b64_json;

  if (!base64) {
    throw new AppError({
      code: 'IMAGE_GENERATION_FAILED',
      message: 'OpenAI did not return an image for this request.',
      recovery: ['Try generating again, or switch IMAGE_PROVIDER in .env.local.'],
      retryable: true,
      detail: { model: options.model },
    });
  }

  return {
    base64,
    mimeType: 'image/png',
    responseId: payload.created ? String(payload.created) : null,
    usage: {
      inputTokens: payload.usage?.input_tokens,
      outputTokens: payload.usage?.output_tokens,
      totalTokens: payload.usage?.total_tokens,
      images: payload.data?.length ?? 1,
    },
  };
}

async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    throw new AppError({
      code: 'NETWORK_FAILED',
      message: 'The server could not reach the OpenAI API.',
      recovery: ['Check the machine’s network connection and try again.'],
      retryable: true,
      cause: err,
    });
  }
}

async function safeText(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return '<unreadable body>';
  }
}
