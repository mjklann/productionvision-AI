'use client';

import { Field, OptionRow, Select, TextArea, TextInput } from '@/components/ui';
import {
  BUDGET_LEVEL_DESIGN_REGISTER,
  BUDGET_LEVEL_LABELS,
  EVENT_TYPE_LABELS,
  VISUAL_STYLE_LABELS,
  budgetLevelSchema,
  eventTypeSchema,
  visualStyleSchema,
  type BudgetLevel,
  type EventType,
  type VisualStyle,
} from '@/lib/schemas/event-brief';

export interface BriefFormState {
  eventType: EventType;
  eventTypeOther: string;
  guestCount: string;
  budgetLevel: BudgetLevel;
  description: string;
  visualStyle: VisualStyle;
}

export const EMPTY_BRIEF: BriefFormState = {
  eventType: 'corporate_event',
  eventTypeOther: '',
  guestCount: '',
  budgetLevel: 'premium',
  description: '',
  visualStyle: 'photoreal',
};

export function EventBriefForm({
  value,
  onChange,
  disabled,
  errors,
}: {
  value: BriefFormState;
  onChange: (next: BriefFormState) => void;
  disabled?: boolean;
  errors: Partial<Record<keyof BriefFormState, string>>;
}) {
  const set = <K extends keyof BriefFormState>(key: K, next: BriefFormState[K]) =>
    onChange({ ...value, [key]: next });

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Event type" htmlFor="eventType" error={errors.eventType}>
          <Select
            id="eventType"
            value={value.eventType}
            disabled={disabled}
            onChange={(e) => set('eventType', eventTypeSchema.parse(e.target.value))}
          >
            {eventTypeSchema.options.map((option) => (
              <option key={option} value={option}>
                {EVENT_TYPE_LABELS[option]}
              </option>
            ))}
          </Select>
        </Field>

        {value.eventType === 'other' ? (
          <Field label="Describe the event type" htmlFor="eventTypeOther" error={errors.eventTypeOther}>
            <TextInput
              id="eventTypeOther"
              value={value.eventTypeOther}
              disabled={disabled}
              placeholder="Awards ceremony"
              onChange={(e) => set('eventTypeOther', e.target.value)}
            />
          </Field>
        ) : null}

        <Field
          label="Guest count"
          htmlFor="guestCount"
          hint="A number, or a breakdown such as “180 seated / 400 reception”."
          error={errors.guestCount}
        >
          <TextInput
            id="guestCount"
            value={value.guestCount}
            disabled={disabled}
            inputMode="numeric"
            placeholder="300"
            onChange={(e) => set('guestCount', e.target.value)}
          />
        </Field>
      </div>

      <Field
        label="Budget level"
        hint={BUDGET_LEVEL_DESIGN_REGISTER[value.budgetLevel]}
        error={errors.budgetLevel}
      >
        <OptionRow
          name="budgetLevel"
          value={value.budgetLevel}
          onChange={(next) => set('budgetLevel', budgetLevelSchema.parse(next))}
          options={budgetLevelSchema.options.map((option) => ({
            value: option,
            label: BUDGET_LEVEL_LABELS[option],
            title: BUDGET_LEVEL_DESIGN_REGISTER[option],
          }))}
        />
      </Field>

      <Field
        label="Event description"
        htmlFor="description"
        hint="What happens in the room, and what matters to the client. Stage, entertainment, catering format, brand moments, the feeling they are after."
        error={errors.description}
      >
        <TextArea
          id="description"
          rows={6}
          value={value.description}
          disabled={disabled}
          placeholder="Create a 300-person corporate gala with a stage, LED wall, live entertainment, premium lighting, cocktail reception and lounge seating."
          onChange={(e) => set('description', e.target.value)}
        />
      </Field>

      <Field label="Visualization style" error={errors.visualStyle}>
        <OptionRow
          name="visualStyle"
          value={value.visualStyle}
          onChange={(next) => set('visualStyle', visualStyleSchema.parse(next))}
          options={visualStyleSchema.options.map((option) => ({
            value: option,
            label: VISUAL_STYLE_LABELS[option],
          }))}
        />
      </Field>
    </div>
  );
}
