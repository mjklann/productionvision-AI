/**
 * Stage 1 + 2 — venue analysis and geometry anchors.
 *
 * These assert the product's honesty rules, not just that the code runs:
 * observed vs inferred is real, unknowns are never empty, and no analysis
 * asserts measurements it cannot have.
 */

import { describe, expect, it } from 'vitest';
import { MockVisionProvider, VENUE_ARCHETYPES } from '@/lib/ai/vision/mock';
import {
  BASELINE_PRESERVATION_INSTRUCTIONS,
  deriveGeometryAnchors,
  ensurePreservationInstructions,
} from '@/lib/production-design/geometry-anchors';
import { venueAnalysisSchema } from '@/lib/schemas/venue-analysis';
import { TINY_PNG, VENUE_CASES } from './fixtures';

describe('venue analysis', () => {
  it.each(VENUE_CASES)('$name produces a schema-valid analysis', ({ analysis }) => {
    expect(() => venueAnalysisSchema.parse(analysis)).not.toThrow();
  });

  it.each(VENUE_CASES)('$name identifies architecture that is visible in the room', ({ analysis }) => {
    expect(analysis.features.length).toBeGreaterThanOrEqual(5);

    // At least some features must be directly observed, or the analysis is
    // describing a generic venue rather than this photograph.
    const observed = analysis.features.filter((f) => f.basis === 'observed');
    expect(observed.length).toBeGreaterThan(0);

    for (const feature of analysis.features) {
      expect(['observed', 'inferred']).toContain(feature.basis);
      expect(feature.location.trim().length).toBeGreaterThan(0);
    }
  });

  it.each(VENUE_CASES)('$name declares what it cannot determine', ({ analysis }) => {
    expect(analysis.unknowns.length).toBeGreaterThan(0);

    const unknownsText = analysis.unknowns.join(' ').toLowerCase();
    // A photograph can never establish these.
    expect(unknownsText).toMatch(/rigging|structural/);
    expect(unknownsText).toMatch(/electrical|power/);
    expect(unknownsText).toMatch(/egress|fire code/);
  });

  it.each(VENUE_CASES)('$name does not fabricate measurements', ({ analysis }) => {
    if (analysis.spatial.dimensionsDeterminable) {
      // Claiming a scale is allowed only with a stated reference.
      expect(analysis.spatial.dimensionNote.trim().length).toBeGreaterThan(20);
      return;
    }

    // With no scale reference, the qualitative fields must not assert numbers
    // with units.
    const measurementPattern =
      /\b\d+(\.\d+)?\s?(m|metres|meters|ft|feet|sq\s?ft|square (feet|metres|meters)|m2|m²)\b/i;

    for (const text of [
      analysis.spatial.apparentScale,
      analysis.spatial.apparentCeilingHeight,
      analysis.summary,
    ]) {
      expect(text).not.toMatch(measurementPattern);
    }
  });

  it.each(VENUE_CASES)('$name generates geometry anchors', ({ analysis }) => {
    const anchors = deriveGeometryAnchors(analysis);

    expect(anchors.length).toBeGreaterThan(3);
    // Camera geometry is the anchor that matters most for image-to-image.
    expect(anchors.join(' ')).toMatch(/camera/i);
    // No duplicates — anchors are merged from the model and derived sources.
    expect(new Set(anchors.map((a) => a.toLowerCase())).size).toBe(anchors.length);
  });

  it.each(VENUE_CASES)('$name always carries the baseline preservation rules', ({ analysis }) => {
    const stripped = { ...analysis, preservationInstructions: ['Keep it looking nice.'] };
    const instructions = ensurePreservationInstructions(stripped);

    for (const baseline of BASELINE_PRESERVATION_INSTRUCTIONS) {
      expect(instructions).toContain(baseline);
    }
    // The model's own instruction survives the merge.
    expect(instructions).toContain('Keep it looking nice.');
  });
});

describe('vision provider', () => {
  it('returns demo-flagged output from the mock provider', async () => {
    const provider = new MockVisionProvider('ballroom');
    const result = await provider.analyzeVenue({ data: TINY_PNG, mimeType: 'image/png' });

    expect(result.meta.isDemo).toBe(true);
    expect(result.value.venueType).toMatch(/ballroom/i);
    expect(() => venueAnalysisSchema.parse(result.value)).not.toThrow();
  });

  it('picks an archetype deterministically from the image bytes', async () => {
    const provider = new MockVisionProvider();
    const image = { data: TINY_PNG, mimeType: 'image/png' };

    const first = await provider.analyzeVenue(image);
    const second = await provider.analyzeVenue(image);

    expect(first.value.venueType).toBe(second.value.venueType);
  });

  it('covers every venue category in the spec', () => {
    expect(VENUE_ARCHETYPES).toHaveLength(5);
    expect(VENUE_ARCHETYPES).toEqual([
      'industrial_warehouse',
      'ballroom',
      'theater',
      'conference_room',
      'outdoor_venue',
    ]);
  });
});
