/**
 * Event brief — the user's half of the input.
 *
 * Budget level is a *design register*, never a price. Nothing downstream is
 * allowed to render it as a currency amount.
 */

import { z } from 'zod';

export const eventTypeSchema = z.enum([
  'corporate_event',
  'wedding',
  'concert',
  'gala',
  'product_launch',
  'private_event',
  'conference',
  'other',
]);
export type EventType = z.infer<typeof eventTypeSchema>;

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  corporate_event: 'Corporate Event',
  wedding: 'Wedding',
  concert: 'Concert',
  gala: 'Gala',
  product_launch: 'Product Launch',
  private_event: 'Private Event',
  conference: 'Conference',
  other: 'Other',
};

export const budgetLevelSchema = z.enum(['basic', 'standard', 'premium', 'luxury']);
export type BudgetLevel = z.infer<typeof budgetLevelSchema>;

export const BUDGET_LEVEL_LABELS: Record<BudgetLevel, string> = {
  basic: 'Basic',
  standard: 'Standard',
  premium: 'Premium',
  luxury: 'Luxury',
};

/** How ambitious the production package should read — not a price band. */
export const BUDGET_LEVEL_DESIGN_REGISTER: Record<BudgetLevel, string> = {
  basic:
    'Restrained package. Essential coverage only, minimal scenic, practical lighting, no large video element unless the brief demands it.',
  standard:
    'Balanced package. Clean stage look, layered lighting, modest scenic and a single focal video or backdrop element.',
  premium:
    'Elevated package. Designed lighting throughout including architectural treatment, substantial scenic build, significant video, considered furniture and bar design.',
  luxury:
    'Flagship package. Fully designed environment, immersive lighting, large-format video or custom scenic architecture, layered textures, bespoke furniture and full room treatment.',
};

export const visualStyleSchema = z.enum(['photoreal', 'cinematic', 'editorial']);
export type VisualStyle = z.infer<typeof visualStyleSchema>;

export const VISUAL_STYLE_LABELS: Record<VisualStyle, string> = {
  photoreal: 'Photoreal',
  cinematic: 'Cinematic',
  editorial: 'Editorial',
};

export const eventBriefSchema = z
  .object({
    eventType: eventTypeSchema,
    /** Only meaningful when eventType is `other`. */
    eventTypeOther: z.string().max(120).optional(),
    /** Free text on purpose — "250", "~300", "180 seated / 400 reception" are all valid. */
    guestCount: z.string().min(1, 'Enter an approximate guest count.').max(120),
    budgetLevel: budgetLevelSchema,
    description: z
      .string()
      .min(20, 'Describe the event in at least a sentence so the concept has something to work from.')
      .max(4000),
    visualStyle: visualStyleSchema.default('photoreal'),
  })
  .refine((brief) => brief.eventType !== 'other' || (brief.eventTypeOther ?? '').trim().length > 0, {
    message: 'Describe the event type.',
    path: ['eventTypeOther'],
  });

export type EventBrief = z.infer<typeof eventBriefSchema>;

export function eventTypeLabel(brief: EventBrief): string {
  if (brief.eventType === 'other' && brief.eventTypeOther) return brief.eventTypeOther.trim();
  return EVENT_TYPE_LABELS[brief.eventType];
}

/** Best-effort numeric read of the free-text guest count, for scale reasoning. */
export function approximateGuestCount(brief: EventBrief): number | null {
  const numbers = brief.guestCount.match(/\d[\d,]*/g);
  if (!numbers) return null;
  const values = numbers.map((n) => Number(n.replace(/,/g, ''))).filter((n) => Number.isFinite(n));
  if (values.length === 0) return null;
  return Math.max(...values);
}
