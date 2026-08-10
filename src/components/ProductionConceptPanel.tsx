'use client';

/**
 * Client-facing production concept.
 *
 * Ordered the way a salesperson would walk a client through it: vision first,
 * then the room, then each discipline, then the honest caveats last.
 */

import { ConceptField, Eyebrow, Panel, PanelHeader, Tag } from '@/components/ui';
import type { ProductionConcept } from '@/lib/schemas/production-concept';

export function ProductionConceptPanel({
  concept,
  meta,
}: {
  concept: ProductionConcept;
  meta: { provider: string; model: string; isDemo: boolean };
}) {
  return (
    <Panel>
      <PanelHeader
        title="Production concept"
        meta={
          <span className="font-mono">
            {meta.provider} · {meta.model}
          </span>
        }
      />

      <div className="flex flex-col">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-5">
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone="accent">{concept.conceptTitle}</Tag>
            {meta.isDemo ? <Tag tone="danger">Demo data</Tag> : null}
          </div>
          <p className="text-[0.9375rem] leading-relaxed text-text">{concept.eventVision}</p>
        </div>

        <Section title="Layout">
          <ConceptField label="Stage" value={concept.spatialLayout.stageLocation} />
          <ConceptField label="Audience" value={concept.spatialLayout.audienceOrientation} />
          <ConceptField label="Circulation" value={concept.spatialLayout.guestCirculation} />
          <ConceptField label="Dance floor" value={concept.spatialLayout.danceFloor} />
          <ConceptField label="Bar &amp; cocktail" value={concept.spatialLayout.barAndCocktail} />
          <ConceptField label="Registration" value={concept.spatialLayout.registration} />
          <ConceptField label="Front of house" value={concept.spatialLayout.frontOfHouse} />
          {concept.spatialLayout.additionalZones.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <Eyebrow>Additional zones</Eyebrow>
              <ul className="flex flex-col gap-1">
                {concept.spatialLayout.additionalZones.map((zone, index) => (
                  <li key={index} className="text-sm leading-relaxed text-text-muted">
                    — {zone}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Section>

        <Section title="Lighting">
          <ConceptField label="Approach" value={concept.lighting.approach} />
          <ConceptField label="Architectural" value={concept.lighting.architectural} />
          <ConceptField label="Stage" value={concept.lighting.stage} />
          <ConceptField label="Audience" value={concept.lighting.audience} />
          <ConceptField label="Accent" value={concept.lighting.accent} />
          <ConceptField label="Atmosphere" value={concept.lighting.atmosphere} />
        </Section>

        <Section title="Audio">
          <ConceptField label="Approach" value={concept.audio.approach} />
          <ConceptField label="Performance setup" value={concept.audio.performanceSetup} />
          <ConceptField label="Audience coverage" value={concept.audio.audienceCoverage} />
        </Section>

        <Section title="Video">
          <ConceptField label="Primary element" value={concept.video.primaryElement} />
          <ConceptField label="Content" value={concept.video.contentRequirements} />
          <ConceptField label="Placement" value={concept.video.placement} />
        </Section>

        <Section title="Scenic &amp; decor">
          <ConceptField label="Stage scenic" value={concept.scenic.stageScenic} />
          <ConceptField label="Furniture" value={concept.scenic.furniture} />
          <ConceptField label="Bars" value={concept.scenic.bars} />
          <ConceptField label="Decorative elements" value={concept.scenic.decorativeElements} />
          <ConceptField label="Branding" value={concept.scenic.brandingOpportunities} />
        </Section>

        <Section title="Production notes">
          <ul className="flex flex-col gap-2">
            {concept.productionNotes.map((note, index) => (
              <li key={index} className="text-sm leading-relaxed text-text-muted">
                — {note}
              </li>
            ))}
          </ul>
        </Section>

        <div className="border-t border-line bg-panel-2 px-5 py-5">
          <Eyebrow className="mb-2.5">Conceptual — requires verification</Eyebrow>
          <ul className="flex flex-col gap-2">
            {concept.conceptualCaveats.map((caveat, index) => (
              <li key={index} className="text-xs leading-relaxed text-text-dim">
                — {caveat}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Panel>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 border-b border-line px-5 py-5 last:border-b-0">
      <div className="flex items-center gap-3">
        <h3 className="text-xs font-semibold tracking-[0.16em] text-text uppercase">{title}</h3>
        <div className="rule flex-1" />
      </div>
      <div className="flex flex-col gap-4">{children}</div>
    </div>
  );
}
