/**
 * Demo ImageGenerationProvider.
 *
 * Runs when no image-generation key is configured. It deliberately does NOT
 * fabricate an event render — it returns a plainly-labelled placeholder built
 * around the source photograph, so a demo run can never be mistaken for a real
 * visualization in a screenshot or a screen share.
 */

import type {
  ImageGenerationProvider,
  ImageGenerationRequest,
  ImagePayload,
  ProviderResult,
} from '@/lib/ai/types';
import { toBase64 } from '@/lib/ai/types';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Naive greedy wrap — adequate for a fixed-width placeholder card. */
function wrap(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (current.length === 0) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (lines.length < maxLines && current) lines.push(current);
  if (lines.length === maxLines) lines[maxLines - 1] = `${lines[maxLines - 1]!.slice(0, maxChars - 1)}…`;
  return lines;
}

export class MockImageProvider implements ImageGenerationProvider {
  readonly name = 'mock';
  readonly model = 'mock-image-1';

  async generate(request: ImageGenerationRequest): Promise<ProviderResult<ImagePayload>> {
    const startedAt = Date.now();

    const sourceDataUri = `data:${request.sourceImage.mimeType};base64,${toBase64(
      request.sourceImage.data,
    )}`;

    // Show the head of the visualization prompt so the demo still proves the
    // pipeline produced a real, preservation-led prompt.
    const promptExcerpt = request.prompt
      .replace(/^## TASK\n/, '')
      .split('\n')
      .filter((line) => line.trim() && !line.startsWith('##'))
      .slice(0, 3)
      .join(' ');

    const excerptLines = wrap(promptExcerpt, 96, 3);

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1280 800" width="1280" height="800">
  <defs>
    <linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0a0b0d" stop-opacity="0.62"/>
      <stop offset="55%" stop-color="#0a0b0d" stop-opacity="0.82"/>
      <stop offset="100%" stop-color="#0a0b0d" stop-opacity="0.94"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="800" fill="#0a0b0d"/>
  <image href="${sourceDataUri}" xlink:href="${sourceDataUri}" x="0" y="0" width="1280" height="800" preserveAspectRatio="xMidYMid slice"/>
  <rect width="1280" height="800" fill="url(#scrim)"/>
  <rect x="64" y="64" width="1152" height="672" fill="none" stroke="#d4a857" stroke-opacity="0.32" stroke-width="1"/>
  <text x="640" y="330" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="46" fill="#f2f3f5" letter-spacing="1">Demo mode — no visualization generated</text>
  <text x="640" y="382" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="19" fill="#d4a857" letter-spacing="2.2">NO IMAGE-GENERATION PROVIDER IS CONFIGURED</text>
  <text x="640" y="424" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="17" fill="#9aa0a6">Add an API key to .env.local to render the concept on this photograph.</text>
  <text x="640" y="510" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="13" fill="#6f757c" letter-spacing="2.4">VISUALIZATION PROMPT THAT WOULD BE SENT</text>
  ${excerptLines
    .map(
      (line, i) =>
        `<text x="640" y="${544 + i * 24}" text-anchor="middle" font-family="'Courier New', monospace" font-size="14" fill="#9aa0a6">${escapeXml(
          line,
        )}</text>`,
    )
    .join('\n  ')}
</svg>`;

    return {
      value: { data: new TextEncoder().encode(svg), mimeType: 'image/svg+xml' },
      meta: {
        provider: this.name,
        model: this.model,
        durationMs: Date.now() - startedAt,
        isDemo: true,
        providerGenerationId: 'demo-visualization',
      },
    };
  }
}
