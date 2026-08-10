'use client';

/**
 * Venue analysis readout.
 *
 * The observed/inferred distinction is surfaced visually rather than buried —
 * it is the credibility of the whole product. Same for the "cannot be
 * determined from this photograph" list, which is given its own block instead
 * of a footnote.
 */

import { useState } from 'react';
import { Eyebrow, Panel, PanelHeader, Tag, cx } from '@/components/ui';
import type { VenueAnalysis } from '@/lib/schemas/venue-analysis';

const FEATURE_GROUP_ORDER = [
  'wall',
  'door',
  'window',
  'column',
  'beam',
  'ceiling',
  'floor',
  'fixed_object',
  'other',
] as const;

const FEATURE_GROUP_LABELS: Record<string, string> = {
  wall: 'Walls',
  door: 'Doors',
  window: 'Windows',
  column: 'Columns',
  beam: 'Beams',
  ceiling: 'Ceiling',
  floor: 'Floor',
  fixed_object: 'Fixed objects',
  other: 'Other',
};

export function VenueAnalysisPanel({
  analysis,
  meta,
}: {
  analysis: VenueAnalysis;
  meta: { provider: string; model: string; durationMs: number; isDemo: boolean };
}) {
  const [showAnchors, setShowAnchors] = useState(false);

  const observedCount = analysis.features.filter((f) => f.basis === 'observed').length;
  const inferredCount = analysis.features.length - observedCount;

  return (
    <Panel>
      <PanelHeader
        title="Venue analysis"
        meta={
          <span className="font-mono">
            {meta.provider} · {meta.model}
          </span>
        }
      />

      <div className="flex flex-col gap-6 px-5 py-5">
        <div className="flex flex-wrap items-center gap-2">
          <Tag tone="accent">{analysis.venueType}</Tag>
          <Tag tone={analysis.venueTypeBasis === 'observed' ? 'observed' : 'inferred'}>
            {analysis.venueTypeBasis}
          </Tag>
          <Tag>{analysis.venueTypeConfidence} confidence</Tag>
          {meta.isDemo ? <Tag tone="danger">Demo data</Tag> : null}
        </div>

        <p className="text-sm leading-relaxed text-text-muted">{analysis.summary}</p>

        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <Readout label="Apparent scale" value={analysis.spatial.apparentScale} />
          <Readout label="Apparent clear height" value={analysis.spatial.apparentCeilingHeight} />
          <Readout label="Camera" value={`${analysis.camera.perspectiveType}. ${analysis.camera.cameraPosition}.`} />
          <Readout label="Existing light" value={analysis.lightingConditions.naturalLight} />
        </div>

        {/* Dimensional honesty is a product requirement, so it gets its own block. */}
        <div
          className={cx(
            'border-l-2 bg-panel-2 px-4 py-3',
            analysis.spatial.dimensionsDeterminable ? 'border-observed' : 'border-inferred',
          )}
        >
          <Eyebrow className="mb-1">
            {analysis.spatial.dimensionsDeterminable
              ? 'Scale reference available'
              : 'No reliable scale reference'}
          </Eyebrow>
          <p className="text-xs leading-relaxed text-text-muted">{analysis.spatial.dimensionNote}</p>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <Eyebrow>Architectural features</Eyebrow>
            <div className="rule flex-1" />
            <span className="font-mono text-[0.6875rem] text-text-dim">
              {observedCount} observed · {inferredCount} inferred
            </span>
          </div>

          <div className="flex flex-col gap-4">
            {FEATURE_GROUP_ORDER.map((type) => {
              const items = analysis.features.filter((f) => f.type === type);
              if (items.length === 0) return null;
              return (
                <div key={type} className="flex flex-col gap-1.5">
                  <p className="text-xs font-medium text-text">{FEATURE_GROUP_LABELS[type]}</p>
                  <ul className="flex flex-col gap-1.5">
                    {items.map((feature, index) => (
                      <li key={`${type}-${index}`} className="flex items-start gap-2.5">
                        <span
                          className={cx(
                            'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                            feature.basis === 'observed' ? 'bg-observed' : 'bg-inferred',
                          )}
                          title={feature.basis}
                          aria-label={feature.basis}
                        />
                        <p className="text-xs leading-relaxed text-text-muted">
                          {feature.description}
                          <span className="text-text-dim"> — {feature.location}</span>
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>

        <ListBlock label="Production opportunities" items={analysis.productionOpportunities} />
        <ListBlock label="Production constraints" items={analysis.productionConstraints} />

        <div className="border border-line-strong bg-panel-2 px-4 py-3.5">
          <Eyebrow className="mb-2">Not determinable from this photograph</Eyebrow>
          <ul className="flex flex-col gap-1.5">
            {analysis.unknowns.map((unknown, index) => (
              <li key={index} className="text-xs leading-relaxed text-text-muted">
                — {unknown}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowAnchors((open) => !open)}
            className="flex w-full items-center gap-3 text-left"
          >
            <Eyebrow>Geometry anchors &amp; preservation rules</Eyebrow>
            <div className="rule flex-1" />
            <span className="font-mono text-[0.6875rem] text-text-dim">
              {showAnchors ? 'Hide' : 'Show'}
            </span>
          </button>

          {showAnchors ? (
            <div className="animate-fade-up mt-3 flex flex-col gap-4">
              <ListBlock label="Anchors passed to the image model" items={analysis.geometryAnchors} mono />
              <ListBlock label="Preservation instructions" items={analysis.preservationInstructions} mono />
            </div>
          ) : null}
        </div>
      </div>
    </Panel>
  );
}

function Readout({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <Eyebrow>{label}</Eyebrow>
      <p className="text-xs leading-relaxed text-text-muted">{value}</p>
    </div>
  );
}

function ListBlock({
  label,
  items,
  mono,
}: {
  label: string;
  items: string[];
  mono?: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <Eyebrow>{label}</Eyebrow>
      <ul className="flex flex-col gap-1.5">
        {items.map((item, index) => (
          <li
            key={index}
            className={cx(
              'leading-relaxed text-text-muted',
              mono ? 'font-mono text-[0.6875rem]' : 'text-xs',
            )}
          >
            — {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
