/**
 * Provider registry — the single place the app decides which vendor runs.
 *
 * Adding a vendor means writing an adapter and adding one case here. Nothing
 * outside /lib/ai imports a concrete provider class.
 */

import { getConfig } from '@/lib/config';
import type { ImageGenerationProvider, LLMProvider, VisionProvider } from '@/lib/ai/types';
import { GeminiVisionProvider } from '@/lib/ai/vision/gemini';
import { OpenAiVisionProvider } from '@/lib/ai/vision/openai';
import { MockVisionProvider } from '@/lib/ai/vision/mock';
import { GeminiLLMProvider } from '@/lib/ai/llm/gemini';
import { OpenAiLLMProvider } from '@/lib/ai/llm/openai';
import { MockLLMProvider } from '@/lib/ai/llm/mock';
import { GeminiImageProvider } from '@/lib/ai/image-generation/gemini';
import { OpenAiImageProvider } from '@/lib/ai/image-generation/openai';
import { MockImageProvider } from '@/lib/ai/image-generation/mock';

export function getVisionProvider(): VisionProvider {
  const { vision } = getConfig();
  switch (vision.provider) {
    case 'gemini':
      return new GeminiVisionProvider(vision.model);
    case 'openai':
      return new OpenAiVisionProvider(vision.model);
    case 'mock':
      return new MockVisionProvider();
  }
}

export function getLLMProvider(): LLMProvider {
  const { llm } = getConfig();
  switch (llm.provider) {
    case 'gemini':
      return new GeminiLLMProvider(llm.model);
    case 'openai':
      return new OpenAiLLMProvider(llm.model);
    case 'mock':
      return new MockLLMProvider();
  }
}

export function getImageGenerationProvider(): ImageGenerationProvider {
  const { image } = getConfig();
  switch (image.provider) {
    case 'gemini':
      return new GeminiImageProvider(image.model);
    case 'openai':
      return new OpenAiImageProvider(image.model);
    case 'mock':
      return new MockImageProvider();
  }
}

/** Provider/model summary for the UI status strip and the run log. */
export function describeProviders(): {
  vision: { provider: string; model: string; isDemo: boolean };
  llm: { provider: string; model: string; isDemo: boolean };
  image: { provider: string; model: string; isDemo: boolean };
} {
  const config = getConfig();
  return {
    vision: { ...config.vision, isDemo: config.vision.provider === 'mock' },
    llm: { ...config.llm, isDemo: config.llm.provider === 'mock' },
    image: { ...config.image, isDemo: config.image.provider === 'mock' },
  };
}
