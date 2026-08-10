import { openAiImageEdit } from '@/lib/ai/shared/openai-client';
import {
  fromBase64,
  type ImageGenerationProvider,
  type ImageGenerationRequest,
  type ImagePayload,
  type ProviderResult,
} from '@/lib/ai/types';

/**
 * OpenAI image-to-image visualization via the images/edits endpoint.
 *
 * Independently swappable from the vision and LLM providers — IMAGE_PROVIDER
 * can point here while analysis and concept stay on Gemini.
 */
export class OpenAiImageProvider implements ImageGenerationProvider {
  readonly name = 'openai';

  constructor(readonly model: string) {}

  async generate(
    request: ImageGenerationRequest,
    signal?: AbortSignal,
  ): Promise<ProviderResult<ImagePayload>> {
    const startedAt = Date.now();

    // No separate negative-prompt parameter on this endpoint either.
    const prompt = request.negativePrompt
      ? `${request.prompt}\n\n## AVOID\nDo not produce any of the following: ${request.negativePrompt}.`
      : request.prompt;

    const response = await openAiImageEdit({
      model: this.model,
      prompt,
      image: request.sourceImage,
      signal,
    });

    return {
      value: { data: fromBase64(response.base64), mimeType: response.mimeType },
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
