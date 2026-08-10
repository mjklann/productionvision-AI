/**
 * Test fixtures — 5 venue categories x 5 event types, per the product spec.
 *
 * The venue analyses come from the demo VisionProvider archetypes, so they are
 * schema-validated by construction and stay in sync with the real shape.
 */

import { VENUE_ARCHETYPES, demoAnalysis, type VenueArchetype } from '@/lib/ai/vision/mock';
import { eventBriefSchema, type EventBrief } from '@/lib/schemas/event-brief';
import type { VenueAnalysis } from '@/lib/schemas/venue-analysis';

export const VENUE_CASES: { name: VenueArchetype; analysis: VenueAnalysis }[] = VENUE_ARCHETYPES.map(
  (name) => ({ name, analysis: demoAnalysis(name) }),
);

export const EVENT_CASES: { name: string; brief: EventBrief }[] = [
  {
    name: 'corporate gala',
    brief: eventBriefSchema.parse({
      eventType: 'gala',
      guestCount: '300',
      budgetLevel: 'premium',
      description:
        'A 300-person corporate gala with a stage, LED wall, live entertainment, premium lighting, a cocktail reception on arrival and lounge seating around the room.',
      visualStyle: 'cinematic',
    }),
  },
  {
    name: 'wedding',
    brief: eventBriefSchema.parse({
      eventType: 'wedding',
      guestCount: '140',
      budgetLevel: 'luxury',
      description:
        'An evening wedding reception for 140 guests. Long banquet tables, a band later in the evening, warm candlelit atmosphere, a dance floor and a bar at the side of the room.',
      visualStyle: 'photoreal',
    }),
  },
  {
    name: 'concert',
    brief: eventBriefSchema.parse({
      eventType: 'concert',
      guestCount: '900',
      budgetLevel: 'standard',
      description:
        'A standing-room live music show for around 900 people. Full performance stage, band backline, strong concert lighting with haze, and bars at the back of the room.',
      visualStyle: 'cinematic',
    }),
  },
  {
    name: 'product launch',
    brief: eventBriefSchema.parse({
      eventType: 'product_launch',
      guestCount: '220',
      budgetLevel: 'premium',
      description:
        'A product launch for 220 press and partners. A short keynote presentation on a clean stage with a large screen, branded scenic, a product reveal moment and a drinks reception afterwards.',
      visualStyle: 'editorial',
    }),
  },
  {
    name: 'private party',
    brief: eventBriefSchema.parse({
      eventType: 'private_event',
      guestCount: '60',
      budgetLevel: 'basic',
      description:
        'An intimate private birthday party for 60 guests. Relaxed lounge seating, a DJ later in the evening, a single bar and warm, low-key lighting throughout the space.',
      visualStyle: 'photoreal',
    }),
  },
];

/** A tiny valid PNG, used where the pipeline needs real image bytes. */
export const TINY_PNG = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
);
