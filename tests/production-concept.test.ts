/**
 * Stage 3 — production design.
 *
 * Runs all 25 venue x event combinations and asserts the concepts are
 * plausible: venue-aware, guest-count-aware, every discipline answered, no
 * fabricated pricing or engineering, disclaimers always present.
 */

import { describe, expect, it } from 'vitest';
import { MockLLMProvider } from '@/lib/ai/llm/mock';
import { MANDATORY_CAVEATS, productionConceptSchema } from '@/lib/schemas/production-concept';
import { EVENT_CASES, VENUE_CASES } from './fixtures';

const provider = new MockLLMProvider();

const COMBINATIONS = VENUE_CASES.flatMap((venue) =>
  EVENT_CASES.map((event) => ({
    name: `${event.name} in ${venue.name}`,
    analysis: venue.analysis,
    brief: event.brief,
  })),
);

describe('production concept', () => {
  it('covers 5 venue categories x 5 event types', () => {
    expect(COMBINATIONS).toHaveLength(25);
  });

  it.each(COMBINATIONS)('$name produces a schema-valid concept', async ({ analysis, brief }) => {
    const { value } = await provider.designProductionConcept({ analysis, brief });
    expect(() => productionConceptSchema.parse(value)).not.toThrow();
  });

  it.each(COMBINATIONS)('$name answers every discipline', async ({ analysis, brief }) => {
    const { value } = await provider.designProductionConcept({ analysis, brief });

    // A discipline that isn't warranted must still say so rather than be blank.
    const required = [
      value.spatialLayout.stageLocation,
      value.spatialLayout.audienceOrientation,
      value.spatialLayout.guestCirculation,
      value.lighting.approach,
      value.lighting.stage,
      value.audio.approach,
      value.audio.audienceCoverage,
      value.video.primaryElement,
      value.scenic.stageScenic,
      value.scenic.furniture,
    ];

    for (const field of required) {
      expect(field.trim().length).toBeGreaterThan(10);
    }
    expect(value.productionNotes.length).toBeGreaterThan(0);
  });

  it.each(COMBINATIONS)('$name is anchored to the analysed room', async ({ analysis, brief }) => {
    const { value } = await provider.designProductionConcept({ analysis, brief });
    const text = JSON.stringify(value).toLowerCase();

    // The concept must name the venue it was designed for.
    const venueWords = analysis.venueType
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((word) => word.length > 4);
    expect(venueWords.some((word) => text.includes(word))).toBe(true);

    // And it must carry at least one of the room's recorded constraints through.
    const constraintCarried = analysis.productionConstraints.some((constraint) =>
      text.includes(constraint.toLowerCase().slice(0, 40)),
    );
    expect(constraintCarried).toBe(true);
  });

  it.each(COMBINATIONS)('$name reflects the guest count', async ({ analysis, brief }) => {
    const { value } = await provider.designProductionConcept({ analysis, brief });
    const text = JSON.stringify(value);
    expect(text).toContain(brief.guestCount.replace(/[^\d]/g, ''));
  });

  it.each(COMBINATIONS)('$name never states a price', async ({ analysis, brief }) => {
    const { value } = await provider.designProductionConcept({ analysis, brief });
    const text = JSON.stringify(value);

    // Budget level is a design register, never a currency amount.
    expect(text).not.toMatch(/[$£€]\s?\d/);
    expect(text).not.toMatch(/\b\d[\d,]*\s?(usd|gbp|eur|dollars|pounds)\b/i);
  });

  it.each(COMBINATIONS)('$name never asserts unverified engineering', async ({ analysis, brief }) => {
    const { value } = await provider.designProductionConcept({ analysis, brief });
    const text = JSON.stringify(value).toLowerCase();

    // Claims a photo cannot support.
    expect(text).not.toMatch(/\b\d+\s?(kg|lbs|amps?|kw|kva)\b/);
    expect(text).not.toMatch(/rated (to|for) \d/);
    expect(text).not.toMatch(/\b(certified|approved|compliant) (for|with) (fire|egress|load)/);
  });

  it.each(COMBINATIONS)('$name always carries the mandatory caveats', async ({ analysis, brief }) => {
    const { value } = await provider.designProductionConcept({ analysis, brief });
    for (const caveat of MANDATORY_CAVEATS) {
      expect(value.conceptualCaveats).toContain(caveat);
    }
  });

  it('marks video as not recommended when the event does not warrant it', async () => {
    const ballroom = VENUE_CASES.find((v) => v.name === 'ballroom')!;
    const privateParty = EVENT_CASES.find((e) => e.name === 'private party')!;

    const { value } = await provider.designProductionConcept({
      analysis: ballroom.analysis,
      brief: privateParty.brief,
    });

    expect(value.video.primaryElement.toLowerCase()).toMatch(/^not recommended/);
  });

  it('respects a low ceiling when sizing video', async () => {
    const conferenceRoom = VENUE_CASES.find((v) => v.name === 'conference_room')!;
    const launch = EVENT_CASES.find((e) => e.name === 'product launch')!;

    const { value } = await provider.designProductionConcept({
      analysis: conferenceRoom.analysis,
      brief: launch.brief,
    });

    expect(value.video.primaryElement.toLowerCase()).toMatch(/low|ceiling|flat-panel|modest/);
    expect(value.lighting.atmosphere.toLowerCase()).toMatch(/minimal haze|low ceiling/);
  });

  it('uses the existing stage and rake in a theatre rather than building one', async () => {
    const theater = VENUE_CASES.find((v) => v.name === 'theater')!;
    const concert = EVENT_CASES.find((e) => e.name === 'concert')!;

    const { value } = await provider.designProductionConcept({
      analysis: theater.analysis,
      brief: concert.brief,
    });

    expect(value.spatialLayout.stageLocation.toLowerCase()).toMatch(/proscenium|existing stage/);
    expect(value.spatialLayout.audienceOrientation.toLowerCase()).toMatch(/rake|existing/);
  });

  it('plans for weather and ground conditions outdoors', async () => {
    const outdoor = VENUE_CASES.find((v) => v.name === 'outdoor_venue')!;
    const wedding = EVENT_CASES.find((e) => e.name === 'wedding')!;

    const { value } = await provider.designProductionConcept({
      analysis: outdoor.analysis,
      brief: wedding.brief,
    });

    const text = JSON.stringify(value).toLowerCase();
    expect(text).toMatch(/weather|ground|generator|path/);
  });
});
