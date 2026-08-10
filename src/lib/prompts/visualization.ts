/**
 * Stage 4 — visualization prompt construction.
 *
 * Deterministic on purpose: no model call, so the same analysis + concept
 * always yields the same prompt and the preservation rules can be asserted in
 * tests.
 *
 * Ordering is the design decision here. Architectural preservation is stated
 * FIRST and again at the end, because image models weight the head and tail of
 * a prompt most heavily. Creative style is stated last and kept short — the
 * failure mode we care about is a beautiful render of the wrong building.
 */

import {
  BUDGET_LEVEL_LABELS,
  VISUAL_STYLE_LABELS,
  eventTypeLabel,
  type EventBrief,
  type VisualStyle,
} from '@/lib/schemas/event-brief';
import type { ProductionConcept } from '@/lib/schemas/production-concept';
import type { VenueAnalysis } from '@/lib/schemas/venue-analysis';
import {
  deriveGeometryAnchors,
  ensurePreservationInstructions,
  permanentElements,
} from '@/lib/production-design/geometry-anchors';

export interface VisualizationPrompt {
  prompt: string;
  negativePrompt: string;
  /** Kept separately so the UI can show the reasoning behind the render. */
  sections: { title: string; body: string }[];
}

const STYLE_DIRECTION: Record<VisualStyle, string> = {
  photoreal:
    'Photographic realism consistent with the source photograph. Match its existing exposure, white balance and grain. The result should read as a photograph taken in this room on the night of the event.',
  cinematic:
    'Cinematic event photography: richer contrast, deeper shadows, visible atmospheric haze catching light beams, warm practical highlights. Still photographic, not illustrated.',
  editorial:
    'Clean editorial event photography as published in a venue or brand case study: even, flattering light, restrained colour, tidy composition, minimal haze.',
};

const NEGATIVE_PROMPT = [
  'changed architecture',
  'new or moved walls, doors, windows, columns or beams',
  'altered ceiling structure',
  'different camera angle or perspective',
  're-framed or cropped composition',
  'distorted proportions',
  'warped straight lines',
  'floating or physically unsupported equipment',
  'duplicated or malformed structural elements',
  'text, captions, logos, watermarks or signage lettering',
  'cartoon, illustration, 3D render look, video game look',
  'oversaturated colours',
  'malformed people or extra limbs',
  'lens flare artefacts obscuring the room',
].join(', ');

function bulleted(items: string[]): string {
  return items.map((item) => `- ${item}`).join('\n');
}

function numbered(items: string[]): string {
  return items.map((item, i) => `${i + 1}. ${item}`).join('\n');
}

/** Discipline fields that read as "not applicable" should not become render instructions. */
function isNotApplicable(value: string): boolean {
  const v = value.trim().toLowerCase();
  if (v.length === 0) return true;
  return /^(n\/a|none|not (required|recommended|applicable|needed))\b/.test(v);
}

function includeIf(label: string, value: string): string | null {
  return isNotApplicable(value) ? null : `${label}: ${value.trim()}`;
}

export function buildVisualizationPrompt(
  analysis: VenueAnalysis,
  brief: EventBrief,
  concept: ProductionConcept,
): VisualizationPrompt {
  const preservation = ensurePreservationInstructions(analysis);
  const anchors = deriveGeometryAnchors(analysis);
  const permanent = permanentElements(analysis);

  const task = `Edit the supplied photograph of this venue so that it shows the same room dressed and lit for a live event. This is an image-to-image edit of a real space, not a new scene. The building must remain the same building, photographed from the same position.`;

  const preservationSection = `These requirements outrank every other instruction below. If a production element cannot be added without breaking one of these, leave that element out.

${numbered(preservation)}

Geometry to hold fixed:
${bulleted(anchors)}${
    permanent.length > 0
      ? `\n\nPermanent elements that must survive unchanged:\n${bulleted(permanent)}`
      : ''
  }`;

  const venueSection = `${analysis.summary}

Floor: ${analysis.surfaces.floor}
Walls: ${analysis.surfaces.walls}
Ceiling: ${analysis.surfaces.ceiling}
Existing light: ${analysis.lightingConditions.naturalLight} Fixtures: ${analysis.lightingConditions.existingFixtures} Colour: ${analysis.lightingConditions.colorTemperatureImpression}`;

  const eventSection = `Event: ${eventTypeLabel(brief)}
Guests: ${brief.guestCount}
Design register: ${BUDGET_LEVEL_LABELS[brief.budgetLevel]}
Concept: ${concept.conceptTitle}

${concept.eventVision.trim()}`;

  const layout = concept.spatialLayout;
  const elements = [
    includeIf('Stage', layout.stageLocation),
    includeIf('Audience', layout.audienceOrientation),
    includeIf('Circulation', layout.guestCirculation),
    includeIf('Dance floor', layout.danceFloor),
    includeIf('Bar / cocktail area', layout.barAndCocktail),
    includeIf('Registration', layout.registration),
    includeIf('Front of house control', layout.frontOfHouse),
    ...layout.additionalZones.map((zone) => `Zone: ${zone}`),
    includeIf('Lighting approach', concept.lighting.approach),
    includeIf('Architectural lighting', concept.lighting.architectural),
    includeIf('Stage lighting', concept.lighting.stage),
    includeIf('Audience lighting', concept.lighting.audience),
    includeIf('Accent lighting', concept.lighting.accent),
    includeIf('Atmosphere', concept.lighting.atmosphere),
    includeIf('Video', concept.video.primaryElement),
    includeIf('Video placement', concept.video.placement),
    includeIf('Stage scenic', concept.scenic.stageScenic),
    includeIf('Furniture', concept.scenic.furniture),
    includeIf('Bars', concept.scenic.bars),
    includeIf('Decor', concept.scenic.decorativeElements),
    // Audio is present for physical plausibility only — speakers and control
    // positions should read correctly, not be hidden.
    includeIf('Audio elements visible in frame', concept.audio.approach),
  ].filter((entry): entry is string => entry !== null);

  const elementsSection = `Add these as temporary, physically plausible production elements, sized and positioned correctly for this room. Everything must sit on the floor, hang from structure that is actually visible, or stand on visible supports.

${bulleted(elements)}

Include event guests at a density consistent with ${brief.guestCount} people in this space, naturally posed and appropriately dressed for the event type. Do not fill the frame so densely that the architecture is obscured.`;

  const styleSection = `${STYLE_DIRECTION[brief.visualStyle]}

Render the temporary elements at the same photographic quality as the source image so they read as physically present in the room rather than composited on top.`;

  const closingSection = `Before finishing, verify: the camera position and perspective are unchanged; every wall, door, window, column and beam is where it was in the source photograph; the room is still recognisably the same venue. Architectural fidelity outranks visual drama.`;

  const sections = [
    { title: 'Task', body: task },
    { title: 'Absolute preservation requirements', body: preservationSection },
    { title: 'Venue context', body: venueSection },
    { title: 'Event', body: eventSection },
    { title: 'Production elements to add', body: elementsSection },
    { title: 'Rendering style', body: `${VISUAL_STYLE_LABELS[brief.visualStyle]}. ${styleSection}` },
    { title: 'Final check', body: closingSection },
  ];

  const prompt = sections
    .map((section) => `## ${section.title.toUpperCase()}\n${section.body}`)
    .join('\n\n');

  return { prompt, negativePrompt: NEGATIVE_PROMPT, sections };
}
