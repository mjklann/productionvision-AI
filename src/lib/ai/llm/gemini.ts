import { geminiGenerateContent } from '@/lib/ai/shared/gemini-client';
import { sumUsage } from '@/lib/ai/usage';
import type { LLMProvider, ProductionConceptInput, ProviderResult } from '@/lib/ai/types';
import { parseModelJson } from '@/lib/json';
import {
  PRODUCTION_CONCEPT_SYSTEM_PROMPT,
  buildProductionConceptUserPrompt,
  productionConceptRepairPrompt,
} from '@/lib/prompts/production-concept';
import {
  productionConceptSchema,
  withMandatoryCaveats,
  type ProductionConcept,
} from '@/lib/schemas/production-concept';

export class GeminiLLMProvider implements LLMProvider {
  readonly name = 'gemini';

  constructor(readonly model: string) {}

  async designProductionConcept(
    input: ProductionConceptInput,
    signal?: AbortSignal,
  ): Promise<ProviderResult<ProductionConcept>> {
    const startedAt = Date.now();
    const userPrompt = buildProductionConceptUserPrompt(input.analysis, input.brief);

    const response = await geminiGenerateContent({
      model: this.model,
      systemInstruction: PRODUCTION_CONCEPT_SYSTEM_PROMPT,
      parts: [{ text: userPrompt }],
      responseMimeType: 'application/json',
      // A little warmth here — this stage is design work, not extraction.
      temperature: 0.6,
      maxOutputTokens: 8192,
      signal,
      errorCode: 'LLM_FAILED',
    });

    let repairUsage;

    const { value, repaired } = await parseModelJson(
      response.text,
      productionConceptSchema,
      { stage: 'production_concept', provider: this.name, model: this.model },
      async (raw, problem) => {
        const repair = await geminiGenerateContent({
          model: this.model,
          systemInstruction: PRODUCTION_CONCEPT_SYSTEM_PROMPT,
          parts: [{ text: `${productionConceptRepairPrompt(problem)}\n\nPrevious response:\n${raw}` }],
          responseMimeType: 'application/json',
          temperature: 0,
          maxOutputTokens: 8192,
          signal,
          errorCode: 'LLM_FAILED',
        });
        repairUsage = repair.usage;
        return repair.text;
      },
    );

    return {
      value: withMandatoryCaveats(value),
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
