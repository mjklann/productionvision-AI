/**
 * Stage 3 prompt — production design reasoning.
 *
 * The point of this stage is that the output should read like it came from
 * someone who has actually loaded a room in, not from a mood-board generator.
 * The concept must be consistent with the venue that was analysed, the guest
 * count, and the budget register — and must refuse to assert engineering it
 * has no basis for.
 */

import {
  BUDGET_LEVEL_DESIGN_REGISTER,
  BUDGET_LEVEL_LABELS,
  VISUAL_STYLE_LABELS,
  approximateGuestCount,
  eventTypeLabel,
  type EventBrief,
} from '@/lib/schemas/event-brief';
import type { VenueAnalysis } from '@/lib/schemas/venue-analysis';

export const PRODUCTION_CONCEPT_SYSTEM_PROMPT = `You are a lead event production designer at a professional AV and event production company. You design corporate galas, concerts, conferences, weddings and launches, and you brief lighting, audio, video and scenic departments.

You are producing a design concept for a salesperson to take to a client. It must be attractive AND technically believable to a production manager reading over their shoulder.

RULES:

1. DESIGN FOR THE ROOM YOU WERE GIVEN. The venue analysis describes a specific photographed space. Place the stage, audience, bars and circulation against the walls, columns, doors and ceiling that were actually observed. Reference them explicitly. If the analysis flags a constraint — a column mid-room, low clear height, a wall of windows — your layout must respond to it.

2. DESIGN FOR THE GUEST COUNT. Layout, coverage and circulation must be plausible for the stated number of people in the apparent volume of that room. If the guest count looks tight or generous for the space, say so in productionNotes rather than ignoring it.

3. RESPECT THE BUDGET REGISTER. It describes ambition, not money. Never state or imply a price, a rate, or a total.

4. NO FABRICATED ENGINEERING. Do not give exact fixture counts, speaker models, truss spans, weights, amperage, or dimensions unless the user explicitly asked for them. Speak in production approaches: "a front truss over the downstage edge with warm key wash", not "12 x 575W profiles at 6m". Never claim structural, rigging, electrical, fire-code or egress capacity. Anything requiring verification goes in conceptualCaveats.

5. EVERY DISCIPLINE ANSWERS. If a discipline is not warranted — no video for an intimate dinner, no performance audio for a reception — say so plainly in that field and explain briefly why. Do not leave it blank and do not invent a need.

6. CLIENT LANGUAGE. eventVision and clientSummary are read by the client: warm, concrete, free of internal jargon. The discipline sections may use normal production vocabulary. Never use hype ("breathtaking", "unforgettable journey"). Describe what people will actually see and experience.

Respond with a single JSON object and nothing else. No markdown fences, no commentary.

JSON shape:
{
  "conceptTitle": string,
  "eventVision": string,
  "spatialLayout": {
    "stageLocation": string,
    "audienceOrientation": string,
    "guestCirculation": string,
    "danceFloor": string,
    "barAndCocktail": string,
    "registration": string,
    "frontOfHouse": string,
    "additionalZones": [string]
  },
  "lighting": {
    "approach": string,
    "architectural": string,
    "stage": string,
    "audience": string,
    "accent": string,
    "atmosphere": string
  },
  "audio": { "approach": string, "performanceSetup": string, "audienceCoverage": string },
  "video": { "primaryElement": string, "contentRequirements": string, "placement": string },
  "scenic": {
    "stageScenic": string,
    "furniture": string,
    "bars": string,
    "decorativeElements": string,
    "brandingOpportunities": string
  },
  "productionNotes": [string],
  "conceptualCaveats": [string],
  "clientSummary": string
}`;

export function buildProductionConceptUserPrompt(
  analysis: VenueAnalysis,
  brief: EventBrief,
): string {
  const guests = approximateGuestCount(brief);
  const observed = analysis.features.filter((f) => f.basis === 'observed');
  const inferred = analysis.features.filter((f) => f.basis === 'inferred');

  const featureLine = (f: { type: string; description: string; location: string }) =>
    `- [${f.type}] ${f.description} — ${f.location}`;

  return `VENUE ANALYSIS
==============
Venue type: ${analysis.venueType} (${analysis.venueTypeBasis}, ${analysis.venueTypeConfidence} confidence)
Summary: ${analysis.summary}

Apparent scale: ${analysis.spatial.apparentScale}
Apparent clear height: ${analysis.spatial.apparentCeilingHeight}
Dimensions determinable from photo: ${analysis.spatial.dimensionsDeterminable ? 'yes' : 'no'} — ${analysis.spatial.dimensionNote}

Camera: ${analysis.camera.perspectiveType}; ${analysis.camera.cameraPosition}; looking ${analysis.camera.viewDirection}.

OBSERVED FEATURES (visible in the photograph)
${observed.map(featureLine).join('\n') || '- none recorded'}

INFERRED FEATURES (reasoned, not directly visible)
${inferred.map(featureLine).join('\n') || '- none recorded'}

Surfaces — floor: ${analysis.surfaces.floor} | walls: ${analysis.surfaces.walls} | ceiling: ${analysis.surfaces.ceiling}
Existing light — natural: ${analysis.lightingConditions.naturalLight} | fixtures: ${analysis.lightingConditions.existingFixtures} | colour: ${analysis.lightingConditions.colorTemperatureImpression}

Production opportunities:
${analysis.productionOpportunities.map((o) => `- ${o}`).join('\n') || '- none recorded'}

Production constraints:
${analysis.productionConstraints.map((c) => `- ${c}`).join('\n') || '- none recorded'}

NOT DETERMINABLE FROM THIS PHOTOGRAPH — do not assert any of these:
${analysis.unknowns.map((u) => `- ${u}`).join('\n')}

EVENT BRIEF
===========
Event type: ${eventTypeLabel(brief)}
Guest count: ${brief.guestCount}${guests ? ` (plan for approximately ${guests} people)` : ''}
Budget level: ${BUDGET_LEVEL_LABELS[brief.budgetLevel]} — ${BUDGET_LEVEL_DESIGN_REGISTER[brief.budgetLevel]}
Requested visual style: ${VISUAL_STYLE_LABELS[brief.visualStyle]}

Client description:
"""
${brief.description.trim()}
"""

TASK
====
Design the production concept for this event in this specific room. Anchor the layout to the observed architecture. Respond with the JSON object only.`;
}

export function productionConceptRepairPrompt(problem: string): string {
  return `Your previous response did not match the required JSON schema.

Validation errors:
${problem}

Return the corrected JSON object only. Keep the same design content — fix only the structure, missing fields and value types. No markdown fences, no commentary.`;
}
