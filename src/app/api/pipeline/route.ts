/**
 * POST /api/pipeline
 *
 * Streams the concept run as Server-Sent Events so the UI can show real stage
 * transitions instead of a fabricated progress bar.
 *
 * Runs on the Node runtime: the local StorageProvider uses node:fs.
 */

import { AppError, toAppError } from '@/lib/errors';
import { logger } from '@/lib/logging/logger';
import { runConceptPipeline } from '@/lib/production-design/pipeline';
import { encodeSseEvent, type PipelineEvent } from '@/lib/production-design/stages';
import { eventBriefSchema } from '@/lib/schemas/event-brief';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Image generation is slow; give the whole run room on platforms that honour this.
export const maxDuration = 300;

export async function POST(request: Request): Promise<Response> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch (err) {
    return errorResponse(
      toAppError(err, {
        code: 'MISSING_IMAGE',
        message: 'The upload could not be read.',
        recovery: ['Try uploading the photograph again.'],
      }),
      400,
    );
  }

  const file = form.get('venueImage');
  if (!(file instanceof File)) {
    return errorResponse(
      new AppError({
        code: 'MISSING_IMAGE',
        message: 'No venue photograph was included in the request.',
        recovery: ['Choose a venue photograph before creating a concept.'],
      }),
      400,
    );
  }

  const briefResult = eventBriefSchema.safeParse({
    eventType: form.get('eventType'),
    eventTypeOther: asOptionalString(form.get('eventTypeOther')),
    guestCount: form.get('guestCount'),
    budgetLevel: form.get('budgetLevel'),
    description: form.get('description'),
    visualStyle: form.get('visualStyle') ?? undefined,
  });

  if (!briefResult.success) {
    const problems = briefResult.error.issues.map((issue) => issue.message);
    return errorResponse(
      new AppError({
        code: 'INVALID_BRIEF',
        message: problems[0] ?? 'The event brief is incomplete.',
        recovery: problems.length > 1 ? problems.slice(1) : ['Complete the event brief and try again.'],
        detail: briefResult.error.issues,
      }),
      400,
    );
  }

  const data = new Uint8Array(await file.arrayBuffer());
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const emit = (event: PipelineEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(encodeSseEvent(event)));
        } catch {
          // The client disconnected mid-run.
          closed = true;
        }
      };

      try {
        await runConceptPipeline({
          input: {
            brief: briefResult.data,
            image: { data, mimeType: file.type, filename: file.name || null },
          },
          emit,
          signal: request.signal,
        });
      } catch {
        // runConceptPipeline already emitted `failed` and logged the detail.
      } finally {
        closed = true;
        try {
          controller.close();
        } catch {
          // Already closed by a client disconnect.
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      // Disable proxy buffering so stage events arrive as they happen.
      'X-Accel-Buffering': 'no',
    },
  });
}

function asOptionalString(value: FormDataEntryValue | null): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim().length === 0 ? undefined : value;
}

/**
 * Pre-stream failures answer with JSON rather than SSE. Only the client-safe
 * projection of the error is serialised.
 */
function errorResponse(error: AppError, status: number): Response {
  logger.warn('pipeline request rejected', { code: error.code, detail: error.detail });
  return Response.json({ error: error.toClient() }, { status });
}
