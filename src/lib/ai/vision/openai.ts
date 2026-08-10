import { openAiChat } from '@/lib/ai/shared/openai-client';
import { sumUsage } from '@/lib/ai/usage';
import type { ImagePayload, ProviderResult, VisionProvider } from '@/lib/ai/types';
import { parseModelJson } from '@/lib/json';
import {
  VENUE_ANALYSIS_SYSTEM_PROMPT,
  VENUE_ANALYSIS_USER_PROMPT,
  venueAnalysisRepairPrompt,
} from '@/lib/prompts/venue-analysis';
import { venueAnalysisSchema, type VenueAnalysis } from '@/lib/schemas/venue-analysis';

/** Same contract as the Gemini adapter, different vendor. */
export class OpenAiVisionProvider implements VisionProvider {
  readonly name = 'openai';

  constructor(readonly model: string) {}

  async analyzeVenue(
    image: ImagePayload,
    signal?: AbortSignal,
  ): Promise<ProviderResult<VenueAnalysis>> {
    const startedAt = Date.now();

    const response = await openAiChat({
      model: this.model,
      systemPrompt: VENUE_ANALYSIS_SYSTEM_PROMPT,
      userText: VENUE_ANALYSIS_USER_PROMPT,
      image,
      jsonMode: true,
      temperature: 0.2,
      signal,
      errorCode: 'VISION_FAILED',
    });

    let repairUsage;

    const { value, repaired } = await parseModelJson(
      response.text,
      venueAnalysisSchema,
      { stage: 'venue_analysis', provider: this.name, model: this.model },
      async (raw, problem) => {
        const repair = await openAiChat({
          model: this.model,
          systemPrompt: VENUE_ANALYSIS_SYSTEM_PROMPT,
          userText: venueAnalysisRepairPrompt(problem),
          priorAssistantMessage: raw,
          jsonMode: true,
          temperature: 0,
          signal,
          errorCode: 'VISION_FAILED',
        });
        repairUsage = repair.usage;
        return repair.text;
      },
    );

    return {
      value,
      meta: {
        provider: this.name,
        model: this.model,
        durationMs: Date.now() - startedAt,
        isDemo: false,
        providerGenerationId: response.responseId,
        repaired,
        usage: sumUsage(response.usage, repairUsage),
      },
    };
  }
}
