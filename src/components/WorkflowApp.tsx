'use client';

/**
 * Primary workflow.
 *
 *   Upload venue → Event brief → Create production concept → Result
 *
 * One screen, one primary action. The run is driven by an SSE stream so the
 * progress display reflects real server stages.
 */

import { useCallback, useRef, useState } from 'react';
import { EMPTY_BRIEF, EventBriefForm, type BriefFormState } from '@/components/EventBriefForm';
import { GenerationProgress, type StageStatus } from '@/components/GenerationProgress';
import { ResultsView } from '@/components/ResultsView';
import { VenueUpload } from '@/components/VenueUpload';
import { Button, Eyebrow, Panel, PanelHeader, Tag, cx } from '@/components/ui';
import type { ConceptRun } from '@/lib/domain/models';
import {
  PIPELINE_STAGES,
  decodeSseChunk,
  type PipelineError,
  type PipelineStage,
  type ProviderSummary,
} from '@/lib/production-design/stages';
import { eventBriefSchema } from '@/lib/schemas/event-brief';

type Phase = 'brief' | 'running' | 'results';

function emptyStatuses(): Record<PipelineStage, StageStatus> {
  return Object.fromEntries(PIPELINE_STAGES.map((stage) => [stage, 'pending'])) as Record<
    PipelineStage,
    StageStatus
  >;
}

export function WorkflowApp({
  providers,
  maxUploadBytes,
}: {
  providers: ProviderSummary;
  maxUploadBytes: number;
}) {
  const [phase, setPhase] = useState<Phase>('brief');
  const [file, setFile] = useState<File | null>(null);
  const [brief, setBrief] = useState<BriefFormState>(EMPTY_BRIEF);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof BriefFormState, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const [statuses, setStatuses] = useState(emptyStatuses);
  const [durations, setDurations] = useState<Partial<Record<PipelineStage, number>>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState(() => Date.now());

  const [run, setRun] = useState<ConceptRun | null>(null);
  const [error, setError] = useState<PipelineError | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const validate = useCallback((): boolean => {
    const nextErrors: Partial<Record<keyof BriefFormState, string>> = {};

    if (!file) setFormError('Upload a venue photograph to create a concept.');
    else setFormError(null);

    const parsed = eventBriefSchema.safeParse({
      eventType: brief.eventType,
      eventTypeOther: brief.eventTypeOther.trim() || undefined,
      guestCount: brief.guestCount,
      budgetLevel: brief.budgetLevel,
      description: brief.description,
      visualStyle: brief.visualStyle,
    });

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof BriefFormState | undefined;
        if (key && !nextErrors[key]) nextErrors[key] = issue.message;
      }
    }

    setFieldErrors(nextErrors);
    return Boolean(file) && Object.keys(nextErrors).length === 0;
  }, [brief, file]);

  const start = useCallback(async () => {
    if (!validate() || !file) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setPhase('running');
    setStatuses(emptyStatuses());
    setDurations({});
    setNotice(null);
    setError(null);
    setRun(null);
    setStartedAt(Date.now());

    const form = new FormData();
    form.append('venueImage', file);
    form.append('eventType', brief.eventType);
    if (brief.eventTypeOther.trim()) form.append('eventTypeOther', brief.eventTypeOther.trim());
    form.append('guestCount', brief.guestCount);
    form.append('budgetLevel', brief.budgetLevel);
    form.append('description', brief.description);
    form.append('visualStyle', brief.visualStyle);

    try {
      const response = await fetch('/api/pipeline', {
        method: 'POST',
        body: form,
        signal: controller.signal,
      });

      // Validation failures answer with JSON before the stream opens.
      if (!response.ok && response.headers.get('Content-Type')?.includes('application/json')) {
        const payload = (await response.json()) as { error?: PipelineError };
        setError(
          payload.error ?? {
            code: 'UNKNOWN',
            message: 'The request was rejected.',
            recovery: [],
            retryable: true,
          },
        );
        setPhase('brief');
        return;
      }

      if (!response.body) throw new Error('no response body');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const { events, rest } = decodeSseChunk(buffer);
        buffer = rest;

        for (const event of events) {
          switch (event.type) {
            case 'stage_started':
              setStatuses((prev) => ({ ...prev, [event.stage]: 'active' }));
              break;
            case 'stage_completed':
              setStatuses((prev) => ({ ...prev, [event.stage]: 'complete' }));
              setDurations((prev) => ({ ...prev, [event.stage]: event.durationMs }));
              break;
            case 'notice':
              setNotice(event.message);
              break;
            case 'completed':
              setRun(event.run);
              setPhase('results');
              break;
            case 'failed':
              setError(event.error);
              setPhase('brief');
              break;
            default:
              break;
          }
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setError({
        code: 'NETWORK_FAILED',
        message: 'The connection to the server was lost while building the concept.',
        recovery: ['Check that the dev server is still running, then try again.'],
        retryable: true,
      });
      setPhase('brief');
    }
  }, [brief, file, validate]);

  const anyDemo = providers.vision.isDemo || providers.llm.isDemo || providers.image.isDemo;

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 px-5 py-8 sm:px-8">
      <Header providers={providers} anyDemo={anyDemo} />

      {error ? <ErrorPanel error={error} onDismiss={() => setError(null)} /> : null}

      {phase === 'results' && run ? (
        <ResultsView
          run={run}
          onGenerateAnother={() => void start()}
          onModifyConcept={() => {
            setPhase('brief');
            setError(null);
          }}
          onStartOver={() => {
            setPhase('brief');
            setFile(null);
            setBrief(EMPTY_BRIEF);
            setRun(null);
            setError(null);
            setFieldErrors({});
            setFormError(null);
          }}
        />
      ) : null}

      {phase === 'running' ? (
        <GenerationProgress
          statuses={statuses}
          durations={durations}
          notice={notice}
          startedAt={startedAt}
        />
      ) : null}

      {phase === 'brief' ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <Panel className="animate-fade-up">
            <PanelHeader title="Upload venue" meta="Step 1" />
            <div className="px-5 py-5">
              <VenueUpload file={file} onChange={setFile} maxBytes={maxUploadBytes} />
            </div>
          </Panel>

          <Panel className="animate-fade-up flex flex-col">
            <PanelHeader title="Event brief" meta="Step 2" />
            <div className="flex-1 px-5 py-5">
              <EventBriefForm value={brief} onChange={setBrief} errors={fieldErrors} />
            </div>

            <div className="flex flex-col gap-3 border-t border-line px-5 py-5">
              {formError ? <p className="text-xs text-danger">{formError}</p> : null}
              <Button variant="primary" className="w-full py-3.5" onClick={() => void start()}>
                Create production concept
              </Button>
              <p className="text-center text-xs text-text-dim">
                Venue analysis, production design and visualization — typically under two minutes.
              </p>
            </div>
          </Panel>
        </div>
      ) : null}

      <footer className="flex flex-col gap-1 pt-2 pb-6">
        <div className="rule" />
        <p className="pt-4 text-xs leading-relaxed text-text-dim">
          ProductionVision AI produces conceptual sales visualizations from a single photograph. It
          does not verify structural, rigging, electrical, fire-code or egress capacity, and its
          output is not a production drawing. Confirm every element with a site survey before
          quoting.
        </p>
      </footer>
    </div>
  );
}

function Header({ providers, anyDemo }: { providers: ProviderSummary; anyDemo: boolean }) {
  return (
    <header className="flex flex-col gap-5 pt-2">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[1.75rem] leading-none font-semibold tracking-[-0.01em] text-text">
            ProductionVision<span className="text-accent"> AI</span>
          </h1>
          <p className="mt-2 text-sm text-text-muted">
            Turn an empty venue into a client-ready event production concept in minutes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ProviderChip label="Vision" {...providers.vision} />
          <ProviderChip label="Design" {...providers.llm} />
          <ProviderChip label="Image" {...providers.image} />
        </div>
      </div>

      {anyDemo ? (
        <div className="flex items-start gap-3 border border-inferred/30 bg-panel px-4 py-3">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-inferred" aria-hidden="true" />
          <p className="text-xs leading-relaxed text-text-muted">
            <span className="text-inferred">Demo mode.</span> One or more stages have no provider key
            configured and will return clearly-labelled sample output instead of analysing your
            photograph. Add a key to <code className="font-mono text-text-dim">.env.local</code> and
            restart to run the real pipeline.
          </p>
        </div>
      ) : null}

      <div className="rule" />
    </header>
  );
}

function ProviderChip({
  label,
  provider,
  model,
  isDemo,
}: {
  label: string;
  provider: string;
  model: string;
  isDemo: boolean;
}) {
  return (
    <div
      className={cx(
        'flex items-center gap-2 border px-2.5 py-1.5',
        isDemo ? 'border-inferred/30' : 'border-line',
      )}
      title={`${label}: ${provider} / ${model}`}
    >
      <Eyebrow>{label}</Eyebrow>
      <span
        className={cx('font-mono text-[0.6875rem]', isDemo ? 'text-inferred' : 'text-text-muted')}
      >
        {isDemo ? 'demo' : model}
      </span>
    </div>
  );
}

function ErrorPanel({ error, onDismiss }: { error: PipelineError; onDismiss: () => void }) {
  return (
    <Panel className="animate-fade-up border-danger/40">
      <div className="flex items-start justify-between gap-4 px-5 py-4">
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2.5">
            <Tag tone="danger">{error.code.replace(/_/g, ' ')}</Tag>
            {error.retryable ? <Tag>Retryable</Tag> : null}
          </div>
          <p className="text-sm text-text">{error.message}</p>
          {error.recovery.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {error.recovery.map((step, index) => (
                <li key={index} className="text-xs leading-relaxed text-text-muted">
                  — {step}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <Button variant="ghost" onClick={onDismiss} className="shrink-0 px-2">
          Dismiss
        </Button>
      </div>
    </Panel>
  );
}
