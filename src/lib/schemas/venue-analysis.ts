/**
 * Venue analysis schema.
 *
 * The defining constraint: the model must separate what it can SEE in the
 * photograph from what it is INFERRING. Every architectural feature carries a
 * `basis`, and anything not determinable from a single photo (real dimensions,
 * structural capacity, power, egress) belongs in `unknowns`, not in prose.
 */

import { z } from 'zod';

export const basisSchema = z.enum(['observed', 'inferred']);
export type Basis = z.infer<typeof basisSchema>;

export const confidenceSchema = z.enum(['high', 'medium', 'low']);
export type Confidence = z.infer<typeof confidenceSchema>;

export const featureTypeSchema = z.enum([
  'wall',
  'door',
  'window',
  'column',
  'beam',
  'ceiling',
  'floor',
  'fixed_object',
  'other',
]);
export type FeatureType = z.infer<typeof featureTypeSchema>;

export const architecturalFeatureSchema = z.object({
  type: featureTypeSchema,
  /** What it is, in production language. */
  description: z.string().min(1).max(400),
  /** Where it sits in the frame — the anchor an image model needs. */
  location: z.string().min(1).max(300),
  basis: basisSchema,
  confidence: confidenceSchema,
});
export type ArchitecturalFeature = z.infer<typeof architecturalFeatureSchema>;

export const venueAnalysisSchema = z.object({
  venueType: z.string().min(1).max(120),
  venueTypeBasis: basisSchema,
  venueTypeConfidence: confidenceSchema,

  /** Two or three sentences a production designer would say walking in. */
  summary: z.string().min(1).max(1500),

  spatial: z.object({
    apparentScale: z.string().min(1).max(400),
    apparentCeilingHeight: z.string().min(1).max(400),
    /**
     * True ONLY when a reliable scale reference is visible in the photo.
     * Downstream copy depends on this to avoid asserting measurements.
     */
    dimensionsDeterminable: z.boolean(),
    dimensionNote: z.string().min(1).max(600),
  }),

  camera: z.object({
    perspectiveType: z.string().min(1).max(200),
    cameraPosition: z.string().min(1).max(300),
    viewDirection: z.string().min(1).max(300),
    horizonLine: z.string().min(1).max(300),
    lensImpression: z.string().min(1).max(300),
  }),

  features: z.array(architecturalFeatureSchema).min(1).max(40),

  surfaces: z.object({
    floor: z.string().min(1).max(500),
    walls: z.string().min(1).max(500),
    ceiling: z.string().min(1).max(500),
  }),

  lightingConditions: z.object({
    naturalLight: z.string().min(1).max(500),
    existingFixtures: z.string().min(1).max(500),
    colorTemperatureImpression: z.string().min(1).max(300),
  }),

  /** Where production could actually go. */
  productionOpportunities: z.array(z.string().min(1).max(400)).max(12),
  /** What visibly works against production in this room. */
  productionConstraints: z.array(z.string().min(1).max(400)).max(12),

  /**
   * Explicit "cannot be determined from this photograph" list. Required — a
   * single photo never answers load capacity, power or egress.
   */
  unknowns: z.array(z.string().min(1).max(400)).min(1).max(20),

  /** Concise statements pinning the geometry that must survive generation. */
  geometryAnchors: z.array(z.string().min(1).max(400)).min(1).max(20),

  /** Imperative instructions handed to the image model. */
  preservationInstructions: z.array(z.string().min(1).max(400)).min(1).max(20),
});

export type VenueAnalysis = z.infer<typeof venueAnalysisSchema>;

/** Convenience: features grouped by type, for the analysis panel. */
export function groupFeatures(analysis: VenueAnalysis): Record<FeatureType, ArchitecturalFeature[]> {
  const grouped = {} as Record<FeatureType, ArchitecturalFeature[]>;
  for (const feature of analysis.features) {
    (grouped[feature.type] ??= []).push(feature);
  }
  return grouped;
}

export function observedFeatures(analysis: VenueAnalysis): ArchitecturalFeature[] {
  return analysis.features.filter((f) => f.basis === 'observed');
}

export function inferredFeatures(analysis: VenueAnalysis): ArchitecturalFeature[] {
  return analysis.features.filter((f) => f.basis === 'inferred');
}
