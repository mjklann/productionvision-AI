'use client';

/**
 * Generation state display.
 *
 * Driven entirely by real `stage_started` / `stage_completed` events from the
 * server. There is no percentage anywhere — stages complete when the work
 * completes, and elapsed time is measured, not estimated.
 */

import { useEffect, useState } from 'react';
import { Eyebrow, Panel, PanelHeader, cx } from '@/components/ui';
import {
  PIPELINE_STAGES,
  STAGE_DETAIL,
  STAGE_LABELS,
  type PipelineStage,
} from '@/lib/production-design/stages';

export type StageStatus = 'pending' | 'active' | 'complete';

export function GenerationProgress({
  statuses,
  durations,
  notice,
  startedAt,
}: {
  statuses: Record<PipelineStage, StageStatus>;
  durations: Partial<Record<PipelineStage, number>>;
  notice: string | null;
  startedAt: number;
}) {
  const elapsed = useElapsed(startedAt);

  return (
    <Panel className="animate-fade-up">
      <PanelHeader title="Building concept" meta={<span className="font-mono">{formatMs(elapsed)}</span>} />

      <div className="relative h-px overflow-hidden bg-line">
        <div className="animate-sweep absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-accent to-transparent" />
      </div>

      <ol className="flex flex-col">
        {PIPELINE_STAGES.map((stage) => {
          const status = statuses[stage];
          return (
            <li
              key={stage}
              className={cx(
                'flex items-start gap-4 border-b border-line px-5 py-3.5 last:border-b-0 transition-opacity duration-200',
                status === 'pending' && 'opacity-40',
              )}
            >
              <StageMarker status={status} />
              <div className="min-w-0 flex-1">
                <p
                  className={cx(
                    'text-sm',
                    status === 'active' ? 'text-accent' : status === 'complete' ? 'text-text' : 'text-text-muted',
                  )}
                >
                  {STAGE_LABELS[stage]}
                  {status === 'active' ? '…' : ''}
                </p>
                {status !== 'pending' ? (
                  <p className="mt-0.5 text-xs text-text-dim">{STAGE_DETAIL[stage]}</p>
                ) : null}
              </div>
              {durations[stage] !== undefined ? (
                <span className="mt-0.5 font-mono text-xs text-text-dim">
                  {formatMs(durations[stage]!)}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>

      {notice ? (
        <div className="border-t border-line bg-panel-2 px-5 py-3.5">
          <Eyebrow className="mb-1">Notice</Eyebrow>
          <p className="text-xs leading-relaxed text-inferred">{notice}</p>
        </div>
      ) : null}
    </Panel>
  );
}

function StageMarker({ status }: { status: StageStatus }) {
  if (status === 'complete') {
    return (
      <svg viewBox="0 0 16 16" className="mt-1 h-3.5 w-3.5 shrink-0 text-ok" aria-hidden="true">
        <path d="M2 8.5 6 12.5 14 4" fill="none" stroke="currentColor" strokeWidth="1.75" />
      </svg>
    );
  }
  if (status === 'active') {
    return (
      <span
        className="animate-pulse-dot mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent"
        aria-hidden="true"
      />
    );
  }
  return (
    <span
      className="mt-1.5 h-2 w-2 shrink-0 rounded-full border border-line-strong"
      aria-hidden="true"
    />
  );
}

function useElapsed(startedAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, []);
  return Math.max(0, now - startedAt);
}

export function formatMs(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${Math.round(seconds % 60)}s`;
}
