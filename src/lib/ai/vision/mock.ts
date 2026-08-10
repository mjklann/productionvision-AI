/**
 * Demo VisionProvider.
 *
 * Runs when no provider key is configured, so the whole workflow can be
 * exercised — and tested — without spending money or requiring network access.
 * Everything it returns is labelled `isDemo: true` and the UI says so plainly;
 * this is never presented as analysis of the user's actual photograph.
 *
 * The archetypes double as the fixture set for the test suite.
 */

import type { ImagePayload, ProviderResult, VisionProvider } from '@/lib/ai/types';
import { venueAnalysisSchema, type VenueAnalysis } from '@/lib/schemas/venue-analysis';

export type VenueArchetype =
  | 'industrial_warehouse'
  | 'ballroom'
  | 'theater'
  | 'conference_room'
  | 'outdoor_venue';

export const VENUE_ARCHETYPES: VenueArchetype[] = [
  'industrial_warehouse',
  'ballroom',
  'theater',
  'conference_room',
  'outdoor_venue',
];

const COMMON_UNKNOWNS = [
  'Structural and rigging capacity — no load data is visible in a photograph.',
  'Electrical service, available circuits and distribution locations.',
  'Fire code occupancy limits and egress capacity.',
  'Floor loading limits for heavy staging, towers or vehicles.',
  'Acoustic performance and reverberation time.',
  'Exact dimensions — no reliable scale reference was measured.',
];

const ARCHETYPES: Record<VenueArchetype, VenueAnalysis> = {
  industrial_warehouse: {
    venueType: 'Industrial warehouse / raw event space',
    venueTypeBasis: 'observed',
    venueTypeConfidence: 'high',
    summary:
      'A large rectangular warehouse volume with exposed steel roof structure and a sealed concrete floor. The space is essentially a blank box: long uninterrupted side walls, high clear height, and a roll-up door at one end that suggests straightforward load-in. It reads as a raw space that will take whatever production is built into it, with very little existing character to work around.',
    spatial: {
      apparentScale: 'Large — the frame reads as several bays deep, comfortably wide enough for a full stage and banquet seating across.',
      apparentCeilingHeight: 'High: roughly three to four times human height at the eaves, rising further at the ridge.',
      dimensionsDeterminable: false,
      dimensionNote:
        'No measured scale reference is present. Height is estimated against the visible personnel door, which is assumed to be a standard leaf.',
    },
    camera: {
      perspectiveType: 'Two-point perspective, near eye level',
      cameraPosition: 'Standing height, positioned near one end wall slightly off the centre line',
      viewDirection: 'Down the long axis of the building toward the far end wall',
      horizonLine: 'Just below the vertical centre of the frame, consistent with a standing photographer',
      lensImpression: 'Moderately wide, mild barrel distortion toward the frame edges',
    },
    features: [
      { type: 'wall', description: 'Left side wall, unbroken painted block running the full depth', location: 'Left third of frame, receding to the vanishing point', basis: 'observed', confidence: 'high' },
      { type: 'wall', description: 'Right side wall matching the left, with services surface-mounted at high level', location: 'Right third of frame, receding to the vanishing point', basis: 'observed', confidence: 'high' },
      { type: 'wall', description: 'Far end wall closing the volume', location: 'Centre of frame at the vanishing point', basis: 'observed', confidence: 'high' },
      { type: 'door', description: 'Roll-up vehicle door, full height', location: 'Far end wall, left of centre', basis: 'observed', confidence: 'medium' },
      { type: 'door', description: 'Personnel door', location: 'Left wall, near foreground', basis: 'observed', confidence: 'high' },
      { type: 'window', description: 'Clerestory glazing admitting daylight at high level', location: 'Upper right wall, repeating along the depth', basis: 'observed', confidence: 'medium' },
      { type: 'beam', description: 'Exposed steel roof trusses at regular bay centres', location: 'Across the ceiling, repeating from foreground to far wall', basis: 'observed', confidence: 'high' },
      { type: 'column', description: 'Structural columns at the wall line rather than mid-floor', location: 'Along both side walls at bay centres', basis: 'observed', confidence: 'medium' },
      { type: 'ceiling', description: 'Exposed deck with visible services and no finished ceiling plane', location: 'Full width above the truss line', basis: 'observed', confidence: 'high' },
      { type: 'floor', description: 'Sealed concrete slab, level and unobstructed', location: 'Full floor area', basis: 'observed', confidence: 'high' },
      { type: 'fixed_object', description: 'High-bay industrial light fittings suspended from the structure', location: 'Regular grid across the ceiling', basis: 'observed', confidence: 'high' },
    ],
    surfaces: {
      floor: 'Sealed grey concrete, lightly polished, neutral and non-reflective',
      walls: 'Painted concrete block in an off-white tone, matte and largely featureless',
      ceiling: 'Exposed steel truss and metal deck, dark and visually recessive',
    },
    lightingConditions: {
      naturalLight: 'Daylight entering through high clerestory glazing on one side, giving directional fall across the floor',
      existingFixtures: 'Industrial high-bay fittings on a regular grid, bright and flat',
      colorTemperatureImpression: 'Cool — daylight mixing with cool white high-bays',
    },
    productionOpportunities: [
      'Clear far end wall suitable for a large stage, projection surface or video wall',
      'Exposed steel structure reads as available for rigging subject to engineering verification',
      'High clear height allows substantial vertical scenic and truss without crowding sightlines',
      'Vehicle door at the far end suggests direct load-in to the floor',
      'Columns sit at the wall line, leaving an unobstructed central floor',
    ],
    productionConstraints: [
      'Hard parallel surfaces throughout — the room will be acoustically live',
      'Clerestory daylight will fight video and projection during daytime events',
      'The space has no inherent character, so nearly all atmosphere must be built',
    ],
    unknowns: COMMON_UNKNOWNS,
    geometryAnchors: [
      'The two long side walls converge to a single vanishing point near the centre of the frame.',
      'The exposed truss bays repeat at regular intervals and define the ceiling rhythm.',
      'The floor slab is flat and unbroken from foreground to far wall.',
      'The roll-up door sits in the far end wall, left of the centre line.',
    ],
    preservationInstructions: [
      'Keep the warehouse proportions, bay rhythm and truss spacing exactly as photographed.',
      'Keep the roll-up door and personnel door in their existing positions.',
      'Do not enclose or finish the exposed ceiling structure.',
    ],
  },

  ballroom: {
    venueType: 'Hotel ballroom',
    venueTypeBasis: 'observed',
    venueTypeConfidence: 'high',
    summary:
      'A finished hotel ballroom with a patterned carpet, fabric-panelled walls and a coffered ceiling carrying decorative chandeliers. The room is symmetrical, with service doors on one side and a bank of doors at the rear. It is a well-appointed neutral box that already has a warm base tone, which both helps and constrains a lighting design.',
    spatial: {
      apparentScale: 'Medium-large — wide enough for a stage across one end with banquet rounds in front and a perimeter circulation route.',
      apparentCeilingHeight: 'Moderate: roughly twice human height to the coffer soffits, a little more within the coffers.',
      dimensionsDeterminable: false,
      dimensionNote:
        'No measured reference is available. Height is estimated against the standard-leaf service doors on the side wall.',
    },
    camera: {
      perspectiveType: 'Near one-point perspective, eye level',
      cameraPosition: 'Standing height at the rear of the room, close to the centre line',
      viewDirection: 'Toward the far end wall where a stage would conventionally sit',
      horizonLine: 'Slightly below centre frame',
      lensImpression: 'Wide angle, straight verticals, slight edge stretching',
    },
    features: [
      { type: 'wall', description: 'Far end wall, fabric-panelled and unbroken — the natural stage wall', location: 'Centre of frame', basis: 'observed', confidence: 'high' },
      { type: 'wall', description: 'Left side wall with regularly spaced pilasters', location: 'Left of frame, receding', basis: 'observed', confidence: 'high' },
      { type: 'wall', description: 'Right side wall matching the left', location: 'Right of frame, receding', basis: 'observed', confidence: 'high' },
      { type: 'door', description: 'Paired service doors to back-of-house', location: 'Right wall, toward the far end', basis: 'observed', confidence: 'medium' },
      { type: 'door', description: 'Main entrance doors', location: 'Rear wall behind camera position', basis: 'inferred', confidence: 'medium' },
      { type: 'ceiling', description: 'Coffered ceiling with recessed panels and a decorative border', location: 'Full width overhead', basis: 'observed', confidence: 'high' },
      { type: 'fixed_object', description: 'Decorative chandeliers on a regular grid', location: 'Centred within the ceiling coffers', basis: 'observed', confidence: 'high' },
      { type: 'fixed_object', description: 'Recessed downlights around the ceiling perimeter', location: 'Perimeter of the ceiling plane', basis: 'observed', confidence: 'medium' },
      { type: 'column', description: 'Shallow decorative pilasters, not free-standing structure', location: 'Both side walls at regular centres', basis: 'observed', confidence: 'medium' },
      { type: 'floor', description: 'Patterned carpet, level throughout', location: 'Full floor area', basis: 'observed', confidence: 'high' },
    ],
    surfaces: {
      floor: 'Patterned hotel carpet in warm mid tones — visually busy and light-absorbing',
      walls: 'Fabric-panelled in a warm neutral, framed by painted trim',
      ceiling: 'Coffered plaster with decorative moulding, painted a light warm tone',
    },
    lightingConditions: {
      naturalLight: 'None visible — the room appears to be internal with no glazing in frame',
      existingFixtures: 'Chandeliers plus perimeter downlights, currently at a warm social level',
      colorTemperatureImpression: 'Warm — approximately domestic tungsten in character',
    },
    productionOpportunities: [
      'Clean far end wall suited to a stage with scenic or a video wall behind',
      'Fabric wall panels take colour wash extremely well',
      'Coffered ceiling gives natural pockets for uplight and texture',
      'Existing house lighting is dimmable in character, allowing the room to be taken down for show looks',
    ],
    productionConstraints: [
      'Moderate clear height limits tall scenic and high truss trims',
      'Chandeliers occupy the centre of each coffer and constrain rigging positions',
      'Patterned carpet fights projected floor treatments and busy decor',
      'Warm existing tone will need correcting if a cool design palette is wanted',
    ],
    unknowns: COMMON_UNKNOWNS,
    geometryAnchors: [
      'The room is symmetrical about the centre line, with the far wall square to camera.',
      'The ceiling coffer grid is regular and its spacing sets the visual rhythm of the room.',
      'Chandeliers hang at the centre of each coffer at a consistent height.',
      'Wall pilasters repeat at even centres down both side walls.',
    ],
    preservationInstructions: [
      'Keep the coffered ceiling geometry and the chandelier positions exactly as photographed.',
      'Keep the wall panelling, trim and pilaster spacing unchanged.',
      'Do not raise the ceiling or add architectural glazing.',
    ],
  },

  theater: {
    venueType: 'Proscenium theatre',
    venueTypeBasis: 'observed',
    venueTypeConfidence: 'high',
    summary:
      'A traditional proscenium theatre with fixed raked seating, a defined stage opening and an ornate front-of-house ceiling. Sightlines are already designed, and much of the production infrastructure is inherent to the building. The design question here is what happens within the proscenium and how the house is treated, rather than how to build a room from nothing.',
    spatial: {
      apparentScale: 'Medium — a single-balcony house reading as several hundred fixed seats.',
      apparentCeilingHeight: 'High over the house, with substantially more height in the fly tower above the stage opening.',
      dimensionsDeterminable: false,
      dimensionNote:
        'No measured reference is available. Scale is estimated from seat rows, which are assumed to be at conventional spacing.',
    },
    camera: {
      perspectiveType: 'One-point perspective from the house, slightly elevated',
      cameraPosition: 'Mid-house at approximately row centre, raised above stalls floor level',
      viewDirection: 'Toward the stage and proscenium opening',
      horizonLine: 'Above centre frame, consistent with a raked seating position',
      lensImpression: 'Wide angle with straight verticals',
    },
    features: [
      { type: 'wall', description: 'Proscenium arch framing the stage opening', location: 'Centre of frame, defining the stage boundary', basis: 'observed', confidence: 'high' },
      { type: 'wall', description: 'Side walls with decorative treatment and boxes', location: 'Both sides of the house', basis: 'observed', confidence: 'high' },
      { type: 'ceiling', description: 'Ornate house ceiling with cornice detail', location: 'Above the seating, sloping toward the proscenium', basis: 'observed', confidence: 'high' },
      { type: 'floor', description: 'Raked seating floor stepping down toward the stage', location: 'Foreground and mid-frame', basis: 'observed', confidence: 'high' },
      { type: 'floor', description: 'Flat stage deck behind the proscenium line', location: 'Centre of frame beyond the arch', basis: 'observed', confidence: 'high' },
      { type: 'fixed_object', description: 'Fixed seat rows in a continuous rake', location: 'Full width of the house', basis: 'observed', confidence: 'high' },
      { type: 'fixed_object', description: 'Front-of-house lighting positions and catwalk', location: 'High on the house ceiling, facing the stage', basis: 'observed', confidence: 'medium' },
      { type: 'fixed_object', description: 'Stage drapes and masking legs', location: 'Within the proscenium opening', basis: 'observed', confidence: 'medium' },
      { type: 'other', description: 'Fly tower and grid above the stage', location: 'Above the proscenium opening, largely out of frame', basis: 'inferred', confidence: 'medium' },
    ],
    surfaces: {
      floor: 'Carpeted aisles with fixed seating; timber stage deck beyond the proscenium',
      walls: 'Decorative plaster and painted panelling in deep tones',
      ceiling: 'Ornate plaster with cornice and integrated lighting positions',
    },
    lightingConditions: {
      naturalLight: 'None — a sealed auditorium with no glazing',
      existingFixtures: 'House lighting at a low social level plus visible front-of-house theatrical positions',
      colorTemperatureImpression: 'Warm, low level, typical pre-show house state',
    },
    productionOpportunities: [
      'Sightlines are already designed — audience orientation is fixed and reliable',
      'Existing front-of-house lighting positions give immediate coverage of the stage',
      'Fly system and masking allow fast scenic changes',
      'The proscenium frames content naturally for video and scenic treatment',
    ],
    productionConstraints: [
      'Fixed seating means the layout cannot be reconfigured for dining or standing formats',
      'Everything the audience sees is bounded by the proscenium opening',
      'Load-in is constrained to the building’s existing dock and stage access',
    ],
    unknowns: COMMON_UNKNOWNS,
    geometryAnchors: [
      'The proscenium arch is centred in frame and defines the stage boundary.',
      'Seat rows step down toward the stage in a continuous, even rake.',
      'The house ceiling slopes toward the proscenium and carries the front-of-house positions.',
      'Side boxes sit at a consistent height on both side walls.',
    ],
    preservationInstructions: [
      'Keep the proscenium arch, its profile and its position exactly as photographed.',
      'Keep every fixed seat row and the rake of the house unchanged.',
      'Keep the ornate ceiling detail and side box positions intact.',
    ],
  },

  conference_room: {
    venueType: 'Corporate conference / meeting room',
    venueTypeBasis: 'observed',
    venueTypeConfidence: 'high',
    summary:
      'A modest corporate meeting room with a suspended acoustic tile ceiling, recessed troffer lighting and a glazed wall to one side. Proportions are domestic rather than theatrical: this is a room for a focused presentation format, not a production build.',
    spatial: {
      apparentScale: 'Small to medium — comfortable for a few dozen people in theatre or cabaret format.',
      apparentCeilingHeight: 'Low: a suspended ceiling at roughly standard commercial office height.',
      dimensionsDeterminable: true,
      dimensionNote:
        'A 600mm ceiling tile grid is visible and gives a usable approximate scale reference, though it should still be confirmed on site.',
    },
    camera: {
      perspectiveType: 'One-point perspective, seated-to-standing eye level',
      cameraPosition: 'Just inside the entrance at the rear of the room',
      viewDirection: 'Toward the presentation end of the room',
      horizonLine: 'Near the vertical centre of the frame',
      lensImpression: 'Wide angle, noticeable in a room of this size',
    },
    features: [
      { type: 'wall', description: 'Presentation end wall carrying a mounted display', location: 'Centre of frame', basis: 'observed', confidence: 'high' },
      { type: 'window', description: 'Glazed curtain wall with vertical mullions', location: 'Full length of the left wall', basis: 'observed', confidence: 'high' },
      { type: 'wall', description: 'Solid right wall with acoustic treatment', location: 'Right of frame, receding', basis: 'observed', confidence: 'high' },
      { type: 'door', description: 'Entrance door', location: 'Rear right, near camera position', basis: 'observed', confidence: 'medium' },
      { type: 'ceiling', description: 'Suspended acoustic tile ceiling on a visible grid', location: 'Full width overhead', basis: 'observed', confidence: 'high' },
      { type: 'fixed_object', description: 'Recessed troffer light fittings set into the ceiling grid', location: 'Regular grid across the ceiling', basis: 'observed', confidence: 'high' },
      { type: 'fixed_object', description: 'Wall-mounted flat panel display', location: 'Centre of the presentation end wall', basis: 'observed', confidence: 'high' },
      { type: 'floor', description: 'Commercial loop carpet, level', location: 'Full floor area', basis: 'observed', confidence: 'high' },
    ],
    surfaces: {
      floor: 'Neutral grey commercial carpet tile',
      walls: 'Painted plasterboard in a light neutral, with a glazed wall on one side',
      ceiling: 'White suspended acoustic tile on an exposed grid',
    },
    lightingConditions: {
      naturalLight: 'Substantial daylight through the full-height glazed wall on one side',
      existingFixtures: 'Recessed fluorescent or LED troffers giving flat, even, cool illumination',
      colorTemperatureImpression: 'Cool and neutral — typical office specification',
    },
    productionOpportunities: [
      'Clean end wall suitable for a modest display, projection or branded backdrop',
      'Small footprint means a compact audio and video package will cover the room fully',
      'Daylight can be used deliberately for daytime sessions rather than fought',
    ],
    productionConstraints: [
      'Low suspended ceiling severely limits rigging, truss and any vertical scenic',
      'Suspended tile grid is generally not rated for point loads',
      'Daylight from the glazed wall will wash any front-projected image',
      'Existing flat troffer lighting is unflattering on camera and hard to defeat without a control workaround',
    ],
    unknowns: COMMON_UNKNOWNS,
    geometryAnchors: [
      'The ceiling tile grid is regular and reads as the primary scale reference in the room.',
      'The glazed wall runs the full length of one side with evenly spaced mullions.',
      'The presentation wall is square to camera at the end of the room.',
    ],
    preservationInstructions: [
      'Keep the suspended ceiling grid, its height and its tile module exactly as photographed.',
      'Keep the glazed wall and mullion spacing unchanged.',
      'Do not raise the ceiling or remove the suspended grid to make room for production elements.',
    ],
  },

  outdoor_venue: {
    venueType: 'Outdoor event lawn / grounds',
    venueTypeBasis: 'observed',
    venueTypeConfidence: 'high',
    summary:
      'An open outdoor lawn bounded by mature trees, with a building edge visible to one side and open sky above. There is no built structure to work with: everything is temporary, and the design has to account for weather, ground conditions and the changing natural light through the evening.',
    spatial: {
      apparentScale: 'Large open ground — substantially wider than it is deep in frame, with room for a marquee or open-air layout.',
      apparentCeilingHeight: 'Open sky, effectively unlimited; the tree canopy sets the practical visual ceiling at the perimeter.',
      dimensionsDeterminable: false,
      dimensionNote:
        'No measured reference is present. Scale is estimated from the tree line and the adjacent building, neither of which is a reliable measure.',
    },
    camera: {
      perspectiveType: 'Wide open perspective, standing eye level',
      cameraPosition: 'Standing height at one edge of the lawn',
      viewDirection: 'Across the open ground toward the far tree line',
      horizonLine: 'Roughly one third up the frame, with sky above',
      lensImpression: 'Wide angle landscape framing',
    },
    features: [
      { type: 'floor', description: 'Level grass lawn across the usable area', location: 'Foreground to mid-frame', basis: 'observed', confidence: 'high' },
      { type: 'other', description: 'Mature tree line forming the boundary', location: 'Far edge and both sides of frame', basis: 'observed', confidence: 'high' },
      { type: 'wall', description: 'Building façade bounding one side of the ground', location: 'Right of frame', basis: 'observed', confidence: 'medium' },
      { type: 'other', description: 'Open sky above with no overhead structure', location: 'Upper half of frame', basis: 'observed', confidence: 'high' },
      { type: 'fixed_object', description: 'Hard path running along one edge of the lawn', location: 'Right foreground, following the building line', basis: 'observed', confidence: 'medium' },
      { type: 'floor', description: 'Slight fall across the ground away from the building', location: 'Across the lawn', basis: 'inferred', confidence: 'low' },
    ],
    surfaces: {
      floor: 'Mown grass — soft underfoot and unsuitable for heavy point loads without protection',
      walls: 'No enclosing walls; the tree line and building façade form the visual boundary',
      ceiling: 'Open sky',
    },
    lightingConditions: {
      naturalLight: 'Full daylight in the photograph, directional and changing with time of day',
      existingFixtures: 'No event lighting present; only architectural light on the adjacent building',
      colorTemperatureImpression: 'Daylight, cooling toward the tree line in shadow',
    },
    productionOpportunities: [
      'Completely open ground allows any orientation and format',
      'Mature tree line gives a natural backdrop and takes uplighting well',
      'Building façade offers a projection or architectural lighting surface',
      'Open sky allows tall structures without an overhead constraint',
    ],
    productionConstraints: [
      'No weather protection — temporary structure is effectively mandatory',
      'Grass will not take heavy point loads without ground protection',
      'No visible power infrastructure; distribution or generation must be brought in',
      'Ambient light changes continuously, so the lighting design has to work across dusk',
      'Any structure will require ballast or ground anchors and a wind management plan',
    ],
    unknowns: [
      ...COMMON_UNKNOWNS,
      'Ground bearing capacity and drainage.',
      'Noise restrictions and any curfew affecting the site.',
    ],
    geometryAnchors: [
      'The horizon and tree line sit at a consistent height across the frame.',
      'The lawn is broadly level from foreground to tree line.',
      'The building façade bounds one side of the ground and sets the perspective on that edge.',
    ],
    preservationInstructions: [
      'Keep the tree line, horizon height and building façade exactly as photographed.',
      'Keep the natural ground contour and the existing path alignment.',
      'Do not add permanent buildings or hard landscaping that is not in the source photograph.',
    ],
  },
};

/** Stable archetype selection so the same upload always demos the same way. */
function pickArchetype(image: ImagePayload): VenueArchetype {
  let hash = 0;
  const sampleStride = Math.max(1, Math.floor(image.data.length / 512));
  for (let i = 0; i < image.data.length; i += sampleStride) {
    hash = (hash * 31 + image.data[i]!) >>> 0;
  }
  hash = (hash * 31 + image.data.length) >>> 0;
  return VENUE_ARCHETYPES[hash % VENUE_ARCHETYPES.length]!;
}

export function demoAnalysis(archetype: VenueArchetype): VenueAnalysis {
  // Parsed through the schema so the fixtures can never drift from it.
  return venueAnalysisSchema.parse(structuredClone(ARCHETYPES[archetype]));
}

export class MockVisionProvider implements VisionProvider {
  readonly name = 'mock';
  readonly model = 'mock-vision-1';

  /** Tests pin the archetype; the app lets it be derived from the upload. */
  constructor(private readonly archetype?: VenueArchetype) {}

  async analyzeVenue(image: ImagePayload): Promise<ProviderResult<VenueAnalysis>> {
    const startedAt = Date.now();
    const archetype = this.archetype ?? pickArchetype(image);
    return {
      value: demoAnalysis(archetype),
      meta: {
        provider: this.name,
        model: this.model,
        durationMs: Date.now() - startedAt,
        isDemo: true,
        providerGenerationId: `demo-${archetype}`,
      },
    };
  }
}
