/**
 * Small presentational primitives.
 *
 * Kept deliberately plain — the interface should read as instrument panel, not
 * as a component library demo.
 */

import type { ReactNode } from 'react';

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('eyebrow', className)}>{children}</div>;
}

export function Panel({
  children,
  className,
  as: Component = 'section',
}: {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article';
}) {
  return (
    <Component className={cx('border border-line bg-panel', className)}>{children}</Component>
  );
}

export function PanelHeader({
  title,
  meta,
  className,
}: {
  title: string;
  meta?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'flex items-baseline justify-between gap-4 border-b border-line px-5 py-3.5',
        className,
      )}
    >
      <h2 className="text-[0.8125rem] font-semibold tracking-[0.14em] text-text uppercase">
        {title}
      </h2>
      {meta ? <div className="text-xs text-text-dim">{meta}</div> : null}
    </div>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost';

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-ink hover:bg-[#e0b972] disabled:bg-accent-soft disabled:text-ink/60 font-semibold',
  secondary:
    'border border-line-strong bg-panel-2 text-text hover:border-accent hover:text-accent disabled:opacity-40',
  ghost: 'text-text-muted hover:text-text disabled:opacity-40',
};

export function Button({
  children,
  variant = 'secondary',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center gap-2 px-5 py-2.5 text-[0.8125rem] tracking-[0.06em] uppercase transition-colors duration-150 disabled:cursor-not-allowed',
        BUTTON_STYLES[variant],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className,
}: {
  label: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('flex flex-col gap-2', className)}>
      <label htmlFor={htmlFor} className="eyebrow">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-xs text-danger">{error}</p>
      ) : hint ? (
        <p className="text-xs leading-relaxed text-text-dim">{hint}</p>
      ) : null}
    </div>
  );
}

const CONTROL_CLASS =
  'w-full border border-line bg-panel-2 px-3.5 py-2.5 text-sm text-text placeholder:text-text-dim transition-colors duration-150 hover:border-line-strong focus:border-accent focus:outline-none';

export function TextInput({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(CONTROL_CLASS, className)} {...props} />;
}

export function TextArea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(CONTROL_CLASS, 'resize-y leading-relaxed', className)} {...props} />;
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(CONTROL_CLASS, 'appearance-none pr-8', className)} {...props}>
      {children}
    </select>
  );
}

/**
 * Column count per option count, written as literal class strings so Tailwind's
 * scanner picks them up. Keeps a 3-option row from leaving an empty 4th cell.
 */
const COLUMNS: Record<number, string> = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-4',
  5: 'sm:grid-cols-5',
};

/** Segmented control — used for budget level and visual style. */
export function OptionRow<T extends string>({
  options,
  value,
  onChange,
  name,
}: {
  options: { value: T; label: string; title?: string }[];
  value: T;
  onChange: (value: T) => void;
  name: string;
}) {
  return (
    <div className={cx('grid grid-cols-2 gap-px border border-line bg-line', COLUMNS[options.length])}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            title={option.title}
            aria-pressed={selected}
            name={name}
            onClick={() => onChange(option.value)}
            className={cx(
              'px-3 py-2.5 text-xs tracking-[0.1em] uppercase transition-colors duration-150',
              selected
                ? 'bg-accent text-ink font-semibold'
                : 'bg-panel-2 text-text-muted hover:bg-panel-3 hover:text-text',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function Tag({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'observed' | 'inferred' | 'accent' | 'danger';
}) {
  const tones: Record<string, string> = {
    neutral: 'border-line-strong text-text-dim',
    observed: 'border-observed/40 text-observed',
    inferred: 'border-inferred/40 text-inferred',
    accent: 'border-accent/50 text-accent',
    danger: 'border-danger/50 text-danger',
  };
  return (
    <span
      className={cx(
        'inline-flex items-center border px-2 py-0.5 text-[0.625rem] tracking-[0.12em] uppercase',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}

/** Labelled block of concept prose. Renders nothing when the model had nothing to say. */
export function ConceptField({ label, value }: { label: string; value?: string | null }) {
  if (!value || value.trim().length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <Eyebrow>{label}</Eyebrow>
      <p className="text-sm leading-relaxed text-text-muted">{value}</p>
    </div>
  );
}
