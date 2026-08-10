import { openAiChat } from '@/lib/ai/shared/openai-client';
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

export class OpenAiLLMProvider implements LLMProvider {
  readonly name = 'openai';

  constructor(readonly model: string) {}

  async designProductionConcept(
    input: ProductionConceptInput,
    signal?: AbortSignal,
  ): Promise<ProviderResult<ProductionConcept>> {
    const startedAt = Date.now();
    const userPrompt = buildProductionConceptUserPrompt(input.analysis, input.brief);

    const response = await openAiChat({
      model: this.model,
      systemPrompt: PRODUCTION_CONCEPT_SYSTEM_PROMPT,
      userText: userPrompt,
      jsonMode: true,
      temperature: 0.6,
      signal,
      errorCode: 'LLM_FAILED',
    });

    let repairUsage;

    const { value, repaired } = await parseModelJson(
      response.text,
      productionConceptSchema,
      { stage: 'production_concept', provider: this.name, model: this.model },
      async (raw, problem) => {
        const repair = await openAiChat({
          model: this.model,
          systemPrompt: PRODUCTION_CONCEPT_SYSTEM_PROMPT,
          userText: productionConceptRepairPrompt(problem),
          priorAssistantMessage: raw,
          jsonMode: true,
          temperature: 0,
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
