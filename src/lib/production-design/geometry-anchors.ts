/**
 * Geometry anchor derivation.
 *
 * Stage 1 asks the vision model for anchors and preservation instructions, but
 * the pipeline cannot depend on a model remembering to produce them. This
 * module guarantees a baseline: whatever the model returns is merged with
 * anchors derived deterministically from the structured analysis, plus a fixed
 * set of preservation rules that must always reach the image model.
 */

import type { ArchitecturalFeature, VenueAnalysis } from '@/lib/schemas/venue-analysis';

/**
 * Non-negotiable instructions for the image model. Phrasing is imperative and
 * specific because image models weight concrete nouns far more reliably than
 * abstract requests like "stay accurate".
 */
export const BASELINE_PRESERVATION_INSTRUCTIONS = [
  'Preserve the existing camera position, camera height, viewing angle and perspective exactly. Do not re-frame, zoom, rotate or change the lens character of the original photograph.',
  'Do not move, remove, resize or substantially alter walls, doors, windows, columns, beams, staircases, balconies, or any permanent architectural element.',
  'Maintain the visible proportions, scale and spatial relationships of the venue exactly as photographed.',
  'Keep all existing openings where they are. Do not add new windows, doors or architectural features that are not in the source photograph.',
  'Keep the existing floor plane, wall planes and ceiling structure in their original positions and orientations.',
  'Add only temporary event production elements. The building itself must remain recognisably the same room.',
] as const;

/** Feature types whose positions an image model most often drifts. */
const ANCHOR_FEATURE_TYPES = new Set(['wall', 'door', 'window', 'column', 'beam', 'ceiling', 'floor']);

function anchorFromFeature(feature: ArchitecturalFeature): string {
  const qualifier = feature.basis === 'inferred' ? ' (inferred)' : '';
  return `${capitalize(feature.type.replace('_', ' '))}: ${feature.description} — ${feature.location}${qualifier}`;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const normalized = value.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(value.trim());
  }
  return out;
}

/**
 * Camera and structure anchors derived from the analysis itself, independent
 * of whatever free-text anchors the model chose to write.
 */
export function deriveGeometryAnchors(analysis: VenueAnalysis): string[] {
  const derived = [
    `Camera: ${analysis.camera.perspectiveType}, ${analysis.camera.cameraPosition}, looking ${analysis.camera.viewDirection}.`,
    `Horizon line: ${analysis.camera.horizonLine}.`,
    `Lens character: ${analysis.camera.lensImpression}.`,
    `Ceiling: ${analysis.surfaces.ceiling}`,
    `Floor plane: ${analysis.surfaces.floor}`,
    `Wall treatment: ${analysis.surfaces.walls}`,
    ...analysis.features
      .filter((f) => ANCHOR_FEATURE_TYPES.has(f.type))
      .map(anchorFromFeature),
  ];

  // Model-authored anchors first — they are usually the most specific — then
  // the derived ones fill any gaps.
  return dedupe([...analysis.geometryAnchors, ...derived]);
}

/**
 * Merge model-authored preservation instructions with the baseline set,
 * baseline first so the most important rules lead the prompt.
 */
export function ensurePreservationInstructions(analysis: VenueAnalysis): string[] {
  return dedupe([...BASELINE_PRESERVATION_INSTRUCTIONS, ...analysis.preservationInstructions]);
}

/**
 * Named permanent elements, used to build an explicit "do not alter" list that
 * repeats the nouns back to the image model.
 */
export function permanentElements(analysis: VenueAnalysis): string[] {
  return dedupe(
    analysis.features
      .filter((f) => ANCHOR_FEATURE_TYPES.has(f.type) || f.type === 'fixed_object')
      .map((f) => f.description),
  );
}
