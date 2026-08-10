/**
 * Stage 4 — visualization prompt.
 *
 * The prompt is the only thing standing between "same room, dressed for an
 * event" and "a nice picture of a different building", so its structure is
 * asserted rather than assumed.
 */

import { describe, expect, it } from 'vitest';
import { MockLLMProvider } from '@/lib/ai/llm/mock';
import { buildVisualizationPrompt } from '@/lib/prompts/visualization';
import { BASELINE_PRESERVATION_INSTRUCTIONS } from '@/lib/production-design/geometry-anchors';
import { EVENT_CASES, VENUE_CASES } from './fixtures';

const provider = new MockLLMProvider();

const COMBINATIONS = VENUE_CASES.flatMap((venue) =>
  EVENT_CASES.map((event) => ({
    name: `${event.name} in ${venue.name}`,
    analysis: venue.analysis,
    brief: event.brief,
  })),
);

async function buildFor(analysis: (typeof VENUE_CASES)[number]['analysis'], brief: (typeof EVENT_CASES)[number]['brief']) {
  const { value: concept } = await provider.designProductionConcept({ analysis, brief });
  return buildVisualizationPrompt(analysis, brief, concept);
}

describe('visualization prompt', () => {
  it.each(COMBINATIONS)('$name contains preservation instructions', async ({ analysis, brief }) => {
    const { prompt } = await buildFor(analysis, brief);

    for (const instruction of BASELINE_PRESERVATION_INSTRUCTIONS) {
      expect(prompt).toContain(instruction);
    }
  });

  it.each(COMBINATIONS)('$name states preservation before style', async ({ analysis, brief }) => {
    const { prompt } = await buildFor(analysis, brief);

    const preservationIndex = prompt.indexOf('ABSOLUTE PRESERVATION REQUIREMENTS');
    const styleIndex = prompt.indexOf('RENDERING STYLE');

    expect(preservationIndex).toBeGreaterThan(-1);
    expect(styleIndex).toBeGreaterThan(-1);
    // Architectural fidelity outranks creativity, and prompt order encodes that.
    expect(preservationIndex).toBeLessThan(styleIndex);
  });

  it.each(COMBINATIONS)('$name carries the geometry anchors', async ({ analysis, brief }) => {
    const { prompt } = await buildFor(analysis, brief);

    expect(prompt).toContain('Geometry to hold fixed');
    expect(prompt.toLowerCase()).toContain('camera');
    expect(prompt).toContain(analysis.camera.perspectiveType);
  });

  it.each(COMBINATIONS)('$name frames the work as an edit, not a new scene', async ({ analysis, brief }) => {
    const { prompt } = await buildFor(analysis, brief);
    expect(prompt.toLowerCase()).toMatch(/image-to-image|edit the supplied photograph/);
    expect(prompt.toLowerCase()).toContain('same room');
  });

  it.each(COMBINATIONS)('$name blocks architectural drift in the negative prompt', async ({ analysis, brief }) => {
    const { negativePrompt } = await buildFor(analysis, brief);

    expect(negativePrompt).toContain('changed architecture');
    expect(negativePrompt).toContain('different camera angle or perspective');
    expect(negativePrompt).toMatch(/text, captions, logos, watermarks/);
  });

  it('omits disciplines the concept marked as not applicable', async () => {
    const ballroom = VENUE_CASES.find((v) => v.name === 'ballroom')!;
    const privateParty = EVENT_CASES.find((e) => e.name === 'private party')!;

    const { value: concept } = await provider.designProductionConcept({
      analysis: ballroom.analysis,
      brief: privateParty.brief,
    });
    const { prompt } = buildVisualizationPrompt(ballroom.analysis, privateParty.brief, concept);

    expect(concept.video.primaryElement.toLowerCase()).toMatch(/^not recommended/);
    // "Not recommended" must not become a render instruction.
    expect(prompt).not.toContain(`Video: ${concept.video.primaryElement}`);
  });

  it('includes the event elements the concept did specify', async () => {
    const warehouse = VENUE_CASES.find((v) => v.name === 'industrial_warehouse')!;
    const gala = EVENT_CASES.find((e) => e.name === 'corporate gala')!;

    const { prompt, sections } = await buildFor(warehouse.analysis, gala.brief);

    expect(prompt).toContain('Stage:');
    expect(prompt).toContain('Lighting approach:');
    expect(sections.map((s) => s.title)).toEqual([
      'Task',
      'Absolute preservation requirements',
      'Venue context',
      'Event',
      'Production elements to add',
      'Rendering style',
      'Final check',
    ]);
  });

  it('is deterministic for the same inputs', async () => {
    const venue = VENUE_CASES[0]!;
    const event = EVENT_CASES[0]!;

    const first = await buildFor(venue.analysis, event.brief);
    const second = await buildFor(venue.analysis, event.brief);

    expect(first.prompt).toBe(second.prompt);
  });
});
