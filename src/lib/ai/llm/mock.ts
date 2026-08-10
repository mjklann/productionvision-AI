/**
 * Demo LLMProvider.
 *
 * Not a canned blob: it composes the concept from the actual venue analysis
 * and brief, so demo output still responds to the room's observed features,
 * its recorded constraints, the guest count and the budget register. That
 * makes it a usable stand-in for the real stage and a meaningful fixture for
 * the plausibility tests.
 */

import type { LLMProvider, ProductionConceptInput, ProviderResult } from '@/lib/ai/types';
import {
  BUDGET_LEVEL_LABELS,
  approximateGuestCount,
  eventTypeLabel,
  type BudgetLevel,
  type EventBrief,
  type EventType,
} from '@/lib/schemas/event-brief';
import {
  productionConceptSchema,
  withMandatoryCaveats,
  type ProductionConcept,
} from '@/lib/schemas/production-concept';
import type { ArchitecturalFeature, VenueAnalysis } from '@/lib/schemas/venue-analysis';

/** Pick the wall a stage would most plausibly go against. */
function stageWall(analysis: VenueAnalysis): ArchitecturalFeature | null {
  const walls = analysis.features.filter((f) => f.type === 'wall');
  const endWall = walls.find((w) => /\b(far|end|rear|back|presentation|proscenium)\b/i.test(w.description));
  return endWall ?? walls[0] ?? null;
}

function hasFeature(analysis: VenueAnalysis, pattern: RegExp): boolean {
  return analysis.features.some((f) => pattern.test(f.description) || pattern.test(f.location));
}

function lowClearHeight(analysis: VenueAnalysis): boolean {
  return /\b(low|modest|standard commercial|suspended)\b/i.test(analysis.spatial.apparentCeilingHeight);
}

function isOutdoor(analysis: VenueAnalysis): boolean {
  return /\b(outdoor|lawn|grounds|open sky|garden)\b/i.test(analysis.venueType);
}

function hasFixedSeating(analysis: VenueAnalysis): boolean {
  return hasFeature(analysis, /fixed seat|seat row|raked seating/i);
}

const SEATED_FORMATS: EventType[] = ['conference', 'gala', 'wedding', 'corporate_event'];

const SCENIC_DEPTH: Record<BudgetLevel, string> = {
  basic: 'a clean draped surround with minimal built scenic',
  standard: 'a simple built portal with a soft-goods surround',
  premium: 'a designed scenic build with layered depth and finished returns',
  luxury: 'a bespoke scenic architecture package with sculptural forms and finished detailing throughout',
};

const LIGHTING_DEPTH: Record<BudgetLevel, string> = {
  basic: 'a practical wash with a small number of accent positions',
  standard: 'a layered wash with colour on the walls and dedicated key light on the stage',
  premium: 'a fully designed rig with architectural treatment, keyed stage looks and controlled audience levels',
  luxury: 'an immersive design running wall-to-wall, with textured breakup, atmospheric haze and cue-driven changes through the evening',
};

export class MockLLMProvider implements LLMProvider {
  readonly name = 'mock';
  readonly model = 'mock-llm-1';

  async designProductionConcept(
    input: ProductionConceptInput,
  ): Promise<ProviderResult<ProductionConcept>> {
    const startedAt = Date.now();
    const concept = buildDemoConcept(input.analysis, input.brief);

    return {
      value: withMandatoryCaveats(concept),
      meta: {
        provider: this.name,
        model: this.model,
        durationMs: Date.now() - startedAt,
        isDemo: true,
        providerGenerationId: 'demo-concept',
      },
    };
  }
}

export function buildDemoConcept(analysis: VenueAnalysis, brief: EventBrief): ProductionConcept {
  const label = eventTypeLabel(brief);
  const guests = approximateGuestCount(brief);
  const guestPhrase = guests ? `${guests} guests` : brief.guestCount;
  const wall = stageWall(analysis);
  const budget = brief.budgetLevel;
  const outdoor = isOutdoor(analysis);
  const fixedSeating = hasFixedSeating(analysis);
  const lowCeiling = lowClearHeight(analysis);
  const seatedFormat = SEATED_FORMATS.includes(brief.eventType);

  const stageLocation = fixedSeating
    ? 'The existing stage behind the proscenium is used as designed; no temporary stage is built in the house.'
    : wall
      ? `Stage set against the ${wall.description.toLowerCase()} (${wall.location.toLowerCase()}), which is the cleanest uninterrupted surface in the room and gives the widest sightline spread back into the space.`
      : 'Stage set against the longest unobstructed wall so the audience opens out into the deepest part of the room.';

  const audienceOrientation = fixedSeating
    ? 'Audience uses the existing rake, which already resolves sightlines to the stage.'
    : seatedFormat
      ? `Audience faces the stage in a shallow, wide arrangement so ${guestPhrase} sit as close to the stage as the room allows rather than in a long, deep block.`
      : `Open standing orientation focused on the stage, with the crowd of ${guestPhrase} free to move between the performance area and the bars.`;

  const video = buildVideoConcept(analysis, brief, lowCeiling, guests);
  const constraintNotes = analysis.productionConstraints.slice(0, 3).map((c) => `Room constraint carried into the design: ${c}`);

  const concept: ProductionConcept = {
    conceptTitle: `${label} — ${analysis.venueType}`,
    eventVision: `A ${BUDGET_LEVEL_LABELS[budget].toLowerCase()}-register ${label.toLowerCase()} for ${guestPhrase}, built into the existing character of this ${analysis.venueType.toLowerCase()}. ${analysis.summary.split('. ')[0]}. The design works with what the room already gives us and adds a focused production layer rather than trying to disguise the space.`,

    spatialLayout: {
      stageLocation,
      audienceOrientation,
      guestCirculation: outdoor
        ? 'Circulation runs along the existing hard path so guests are not routed across soft ground, with the open lawn kept clear as the main gathering area.'
        : 'A clear perimeter route is kept around the seating so guests, service and crew can move without crossing the main sightlines to the stage.',
      danceFloor:
        brief.eventType === 'wedding' || brief.eventType === 'gala' || brief.eventType === 'private_event'
          ? 'Dance floor placed directly downstage of the performance area so the band or DJ reads as the focal point once the room turns.'
          : 'Not recommended for this event — the programme does not call for a dance floor.',
      barAndCocktail:
        brief.eventType === 'conference'
          ? 'Refreshment stations positioned at the rear of the room, away from the stage, so service does not interrupt sessions.'
          : `Bars positioned away from the stage on the ${outdoor ? 'path side of the lawn' : 'side walls'}, deliberately pulling movement to the edges of the room rather than through the audience.`,
      registration:
        brief.eventType === 'conference' || brief.eventType === 'corporate_event' || brief.eventType === 'product_launch'
          ? 'Registration set immediately inside the entrance, clear of the main doors, so arrivals process without backing up into the room.'
          : 'Not required for this event — guests are received directly into the space.',
      frontOfHouse: fixedSeating
        ? 'Control operates from the existing house position.'
        : 'Front of house control positioned on the centre line toward the rear of the audience, close enough to judge the mix and the looks accurately, dressed to keep it visually quiet.',
      additionalZones: outdoor
        ? ['Covered arrival and weather contingency area', 'Back-of-house and generator compound set away from guest sightlines']
        : ['Back-of-house and crew route kept on the service side of the room'],
    },

    lighting: {
      approach: `${LIGHTING_DEPTH[budget].charAt(0).toUpperCase()}${LIGHTING_DEPTH[budget].slice(1)}, designed to take the room from arrival brightness down to a show state across the evening.`,
      architectural: outdoor
        ? 'Uplight into the tree line and a wash across the building façade to define the boundary of the space once daylight goes.'
        : `Colour wash across the wall surfaces — ${analysis.surfaces.walls
            .split(',')[0]!
            .toLowerCase()} — to give the room its own identity, spaced off the existing architectural rhythm.`,
      stage: 'Warm front key on anyone speaking or performing, with separation from behind so people read cleanly against the scenic and on camera.',
      audience: seatedFormat
        ? 'Enough soft light over the audience for guests to read, eat and move safely, kept low enough that the stage still dominates.'
        : 'Low audience level so the stage carries the focus, lifted for speeches and service moments.',
      accent: `Accent on the bars, the entrance and the ${outdoor ? 'perimeter' : 'scenic returns'} so the eye has somewhere to go beyond the stage.`,
      atmosphere: lowCeiling
        ? 'Minimal haze — the low ceiling means beam work would read as clutter rather than atmosphere.'
        : 'Light atmospheric haze so beams and texture read in the volume above the audience.',
    },

    audio: {
      approach: `Sound reinforcement covering the full guest area with even level and intelligible speech${
        analysis.productionConstraints.some((c) => /acoustic|live|reverb/i.test(c))
          ? ', with placement and coverage chosen to work against the room’s hard, reflective surfaces'
          : ''
      }.`,
      performanceSetup:
        brief.eventType === 'concert' || /band|live music|dj|performance/i.test(brief.description)
          ? 'Full performance setup on stage with monitoring, and a control position that can hear what the room hears.'
          : 'Speech and playback only — presentation microphones and background music, no performance monitoring package.',
      audienceCoverage: `Coverage designed for ${guestPhrase} across the occupied area, with the aim of consistent level from the front row to the back of the room rather than volume at the front.`,
    },

    video,

    scenic: {
      stageScenic: fixedSeating
        ? `Scenic works within the proscenium opening: ${SCENIC_DEPTH[budget]}, sized to the existing arch.`
        : `Behind the stage, ${SCENIC_DEPTH[budget]}, sized so it reads from the back of the room without overwhelming the wall it sits against.`,
      furniture: seatedFormat
        ? `Seating and tables for ${guestPhrase}, laid out to hold the circulation routes and keep sightlines to the stage clear.`
        : `Lounge groupings and high tables around the perimeter for ${guestPhrase}, keeping the centre of the room open.`,
      bars:
        brief.eventType === 'conference'
          ? 'Refreshment stations rather than built bars.'
          : `Built bar fronts finished to match the scenic palette, lit so they read as designed elements rather than service points.`,
      decorativeElements: `Texture and colour carried through soft goods and furniture rather than applied decoration, chosen to sit with the existing ${analysis.surfaces.floor.split(',')[0].toLowerCase()}.`,
      brandingOpportunities:
        brief.eventType === 'corporate_event' || brief.eventType === 'product_launch' || brief.eventType === 'conference'
          ? 'Branding on the stage scenic, the entrance moment and the bar fronts — placed where it is seen without becoming the design.'
          : 'No branding required for this event.',
    },

    productionNotes: [
      ...constraintNotes,
      guests && guests > 400 && !outdoor
        ? `At ${guests} guests this room will be working near the top of its comfortable capacity — confirm the layout against the venue’s approved plans early.`
        : `Layout is planned for ${guestPhrase}; confirm the final format against the venue’s approved capacity plans.`,
      analysis.spatial.dimensionsDeterminable
        ? `Scale was estimated from a visible reference (${analysis.spatial.dimensionNote}); a site survey should still confirm it before anything is quoted.`
        : 'No reliable scale reference was visible in the photograph, so every dimension in this concept is approximate until a site survey is done.',
    ].filter(Boolean),

    conceptualCaveats: [
      'This concept is a sales visualisation produced from a single photograph, not a production drawing.',
    ],

    clientSummary: `Your ${label.toLowerCase()} for ${guestPhrase} is built around ${
      wall ? `a stage at the ${wall.location.toLowerCase()}` : 'a single clear focal stage'
    }, with the audience opening out into the room from there. Lighting takes the space from a bright, welcoming arrival down to a designed show look for the main moment of the evening, and ${
      video.primaryElement.toLowerCase().startsWith('not ')
        ? 'the focus stays on the stage itself rather than on screens'
        : 'the screen carries your content where everyone can see it'
    }. Bars and circulation are placed at the edges so the room keeps moving without cutting across sightlines. Everything shown here is a concept for discussion — we confirm the detail with a site survey before anything is quoted.`,
  };

  // Validated here so demo output can never drift from the schema the real
  // providers are held to.
  return productionConceptSchema.parse(concept);
}

function buildVideoConcept(
  analysis: VenueAnalysis,
  brief: EventBrief,
  lowCeiling: boolean,
  guests: number | null,
) {
  const wantsVideo = /\b(led|screen|video|projection|presentation|content|slides)\b/i.test(brief.description);
  const contentEvent =
    brief.eventType === 'conference' ||
    brief.eventType === 'product_launch' ||
    brief.eventType === 'corporate_event';

  const intimate = guests !== null && guests <= 80;

  if (!wantsVideo && !contentEvent && (intimate || brief.budgetLevel === 'basic')) {
    return {
      primaryElement:
        'Not recommended for this event — at this size and format a screen would compete with the room rather than add to it.',
      contentRequirements: 'None.',
      placement: 'None.',
    };
  }

  if (lowCeiling) {
    return {
      primaryElement:
        'A single flat-panel display or a modest LED panel at the presentation wall. The low suspended ceiling rules out a large-format wall or a hung projection surface.',
      contentRequirements:
        'Presentation content formatted for a single 16:9 surface, with type sized to be legible from the back of the room.',
      placement:
        'Centred on the presentation wall at a height that clears seated heads without fouling the ceiling grid.',
    };
  }

  const large = guests !== null && guests >= 250;
  return {
    primaryElement: large
      ? 'A large-format LED wall behind the stage as the primary visual surface, sized to read from the back of the room.'
      : 'An LED surface or projected image behind the stage, sized to the scenic rather than to the wall.',
    contentRequirements:
      'Branded holding content and ambient motion between moments, with live presentation and any speaker support cut into the same surface.',
    placement: `Upstage of the performance position, ${
      analysis.productionConstraints.some((c) => /daylight|natural light|glaz|window/i.test(c))
        ? 'oriented away from the daylight side of the room so ambient light does not wash the image'
        : 'centred on the stage so it reads as part of the scenic'
    }.`,
  };
}
