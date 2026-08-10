import { geminiGenerateContent } from '@/lib/ai/shared/gemini-client';
import { sumUsage } from '@/lib/ai/usage';
import { toBase64, type ImagePayload, type ProviderResult, type VisionProvider } from '@/lib/ai/types';
import { parseModelJson } from '@/lib/json';
import {
  VENUE_ANALYSIS_SYSTEM_PROMPT,
  VENUE_ANALYSIS_USER_PROMPT,
  venueAnalysisRepairPrompt,
} from '@/lib/prompts/venue-analysis';
import { venueAnalysisSchema, type VenueAnalysis } from '@/lib/schemas/venue-analysis';

/** Gemini multimodal venue analysis — the default, cheapest path. */
export class GeminiVisionProvider implements VisionProvider {
  readonly name = 'gemini';

  constructor(readonly model: string) {}

  async analyzeVenue(
    image: ImagePayload,
    signal?: AbortSignal,
  ): Promise<ProviderResult<VenueAnalysis>> {
    const startedAt = Date.now();

    const response = await geminiGenerateContent({
      model: this.model,
      systemInstruction: VENUE_ANALYSIS_SYSTEM_PROMPT,
      parts: [
        { inline_data: { mime_type: image.mimeType, data: toBase64(image.data) } },
        { text: VENUE_ANALYSIS_USER_PROMPT },
      ],
      responseMimeType: 'application/json',
      temperature: 0.2,
      maxOutputTokens: 8192,
      signal,
      errorCode: 'VISION_FAILED',
    });

    // The repair pass is a second billed call; its usage is added below.
    let repairUsage;

    const { value, repaired } = await parseModelJson(
      response.text,
      venueAnalysisSchema,
      { stage: 'venue_analysis', provider: this.name, model: this.model },
      async (raw, problem) => {
        const repair = await geminiGenerateContent({
          model: this.model,
          systemInstruction: VENUE_ANALYSIS_SYSTEM_PROMPT,
          parts: [{ text: `${venueAnalysisRepairPrompt(problem)}\n\nPrevious response:\n${raw}` }],
          responseMimeType: 'application/json',
          temperature: 0,
          maxOutputTokens: 8192,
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
