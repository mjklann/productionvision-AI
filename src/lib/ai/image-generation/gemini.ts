import { geminiGenerateContent } from '@/lib/ai/shared/gemini-client';
import {
  fromBase64,
  toBase64,
  type ImageGenerationProvider,
  type ImageGenerationRequest,
  type ImagePayload,
  type ProviderResult,
} from '@/lib/ai/types';
import { AppError } from '@/lib/errors';

/**
 * Gemini image-to-image visualization.
 *
 * The source photograph is sent as the first part so the model treats this as
 * an edit of that image rather than a fresh generation. Gemini has no separate
 * negative-prompt field, so the avoid-list is appended to the prompt text.
 */
export class GeminiImageProvider implements ImageGenerationProvider {
  readonly name = 'gemini';

  constructor(readonly model: string) {}

  async generate(
    request: ImageGenerationRequest,
    signal?: AbortSignal,
  ): Promise<ProviderResult<ImagePayload>> {
    const startedAt = Date.now();

    const promptText = request.negativePrompt
      ? `${request.prompt}\n\n## AVOID\nDo not produce any of the following: ${request.negativePrompt}.`
      : request.prompt;

    const response = await geminiGenerateContent({
      model: this.model,
      parts: [
        {
          inline_data: {
            mime_type: request.sourceImage.mimeType,
            data: toBase64(request.sourceImage.data),
          },
        },
        { text: promptText },
      ],
      responseModalities: ['IMAGE'],
      signal,
      errorCode: 'IMAGE_GENERATION_FAILED',
    });

    const image = response.images[0];
    if (!image) {
      throw new AppError({
        code: 'IMAGE_GENERATION_FAILED',
        message: 'The image model returned a response without an image.',
        recovery: [
          'Try generating again — image models fail intermittently.',
          'If it keeps happening, check GEMINI_IMAGE_MODEL names an image-output model.',
        ],
        retryable: true,
        detail: { model: this.model, finishReason: response.finishReason, text: response.text.slice(0, 300) },
      });
    }

    return {
      value: { data: fromBase64(image.data), mimeType: image.mimeType },
      meta: {
        provider: this.name,
        model: this.model,
        durationMs: Date.now() - startedAt,
        isDemo: false,
        providerGenerationId: response.responseId,
        usage: response.usage,
      },
    };
  }
}
