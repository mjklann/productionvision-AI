'use client';

/**
 * Results experience.
 *
 * Original photograph beside the generated visualization, the client-facing
 * summary underneath, then the full production concept and venue analysis.
 * The generated image is labelled as a conceptual visualization everywhere it
 * appears — this app does not claim engineering accuracy.
 */

import { useState } from 'react';
import { formatMs } from '@/components/GenerationProgress';
import { ProductionConceptPanel } from '@/components/ProductionConceptPanel';
import { VenueAnalysisPanel } from '@/components/VenueAnalysisPanel';
import { Button, Eyebrow, Panel, PanelHeader, Tag, cx } from '@/components/ui';
import type { ConceptRun } from '@/lib/domain/models';
import { BUDGET_LEVEL_LABELS, eventTypeLabel } from '@/lib/schemas/event-brief';

export function ResultsView({
  run,
  onGenerateAnother,
  onModifyConcept,
  onStartOver,
}: {
  run: ConceptRun;
  onGenerateAnother: () => void;
  onModifyConcept: () => void;
  onStartOver: () => void;
}) {
  const [showPrompt, setShowPrompt] = useState(false);

  return (
    <div className="animate-fade-up flex flex-col gap-6">
      <Panel>
        <PanelHeader
          title="Concept"
          meta={
            <span className="font-mono">
              {formatMs(run.totalDurationMs)} · {new Date(run.createdAt).toLocaleTimeString()}
            </span>
          }
        />

        <div className="grid gap-px bg-line lg:grid-cols-2">
          <figure className="flex flex-col bg-panel">
            <figcaption className="flex items-center justify-between gap-3 px-5 py-3">
              <Eyebrow>Original venue</Eyebrow>
              <span className="font-mono text-[0.6875rem] text-text-dim">
                {run.venueImage.originalFilename ?? 'upload'}
              </span>
            </figcaption>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={run.venueImage.url}
              alt="The original venue photograph as uploaded"
              className="w-full bg-ink object-contain"
            />
          </figure>

          <figure className="flex flex-col bg-panel">
            <figcaption className="flex items-center justify-between gap-3 px-5 py-3">
              <Eyebrow>AI event visualization</Eyebrow>
              <div className="flex items-center gap-2">
                {run.visualization.isDemo ? <Tag tone="danger">Demo</Tag> : null}
                <span className="font-mono text-[0.6875rem] text-text-dim">
                  {run.visualization.model}
                </span>
              </div>
            </figcaption>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={run.visualization.url}
              alt="AI-generated conceptual visualization of the event in the venue"
              className="w-full bg-ink object-contain"
            />
          </figure>
        </div>

        <div className="flex flex-col gap-3 border-t border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-text-dim">
            AI-generated conceptual visualization. Intended for client conversation, not for
            construction or engineering. Architectural detail may differ from the real venue.
          </p>
          <div className="flex shrink-0 flex-wrap gap-2">
            <a
              href={run.visualization.url}
              download={`productionvision-${run.runId}.${extensionFromUrl(run.visualization.url)}`}
              className="inline-flex items-center justify-center border border-line-strong bg-panel-2 px-5 py-2.5 text-[0.8125rem] tracking-[0.06em] text-text uppercase transition-colors duration-150 hover:border-accent hover:text-accent"
            >
              Download
            </a>
            <Button variant="secondary" onClick={onGenerateAnother}>
              Generate another
            </Button>
            <Button variant="secondary" onClick={onModifyConcept}>
              Modify concept
            </Button>
            <Button variant="ghost" onClick={onStartOver}>
              Start over
            </Button>
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHeader
          title="Client summary"
          meta={
            <span className="font-mono">
              {eventTypeLabel(run.brief)} · {run.brief.guestCount} guests ·{' '}
              {BUDGET_LEVEL_LABELS[run.brief.budgetLevel]}
            </span>
          }
        />
        <p className="px-5 py-5 text-[0.9375rem] leading-relaxed text-text">
          {run.concept.clientSummary}
        </p>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2">
        <ProductionConceptPanel concept={run.concept} meta={run.conceptMeta} />
        <div className="flex flex-col gap-6">
          <VenueAnalysisPanel analysis={run.analysis} meta={run.analysisMeta} />

          <Panel>
            <button
              type="button"
              onClick={() => setShowPrompt((open) => !open)}
              className="flex w-full items-center justify-between gap-4 px-5 py-3.5"
            >
              <h2 className="text-[0.8125rem] font-semibold tracking-[0.14em] text-text uppercase">
                Visualization prompt
              </h2>
              <span className="font-mono text-xs text-text-dim">{showPrompt ? 'Hide' : 'Show'}</span>
            </button>

            {showPrompt ? (
              <div className="animate-fade-up border-t border-line">
                <div className="grid grid-cols-2 gap-px border-b border-line bg-line text-xs sm:grid-cols-4">
                  <Metric label="Provider" value={run.visualization.provider} />
                  <Metric label="Model" value={run.visualization.model} />
                  <Metric label="Generation ID" value={run.visualization.providerGenerationId ?? '—'} />
                  <Metric label="Duration" value={formatMs(run.visualization.durationMs)} />
                </div>
                <pre className="max-h-[520px] overflow-auto bg-ink px-5 py-4 font-mono text-[0.6875rem] leading-relaxed whitespace-pre-wrap text-text-muted">
                  {run.visualization.prompt}
                </pre>
                {run.visualization.negativePrompt ? (
                  <div className="border-t border-line px-5 py-4">
                    <Eyebrow className="mb-1.5">Negative prompt</Eyebrow>
                    <p className="font-mono text-[0.6875rem] leading-relaxed text-text-dim">
                      {run.visualization.negativePrompt}
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className={cx('bg-panel px-4 py-3')}>
      <Eyebrow className="mb-1">{label}</Eyebrow>
      <p className="truncate font-mono text-xs text-text-muted" title={value}>
        {value}
      </p>
    </div>
  );
}

function extensionFromUrl(url: string): string {
  const match = url.match(/\.([a-z0-9]+)$/i);
  return match?.[1] ?? 'png';
}
