import { Select as BaseSelect } from '@base-ui/react/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@ponti-studios/ui/overlays';
import { Check, ChevronDown } from 'lucide-react';
import { useCallback, useId, useState } from 'react';

import { listHeadingClass } from '~/components/design/lists';
import { cn } from '~/lib/utils';

export const formLabelClassName =
  'z-10 w-fit rounded-t-md border border-border border-b-0 bg-muted px-3 pt-1 pb-0 text-xs font-normal text-foreground';

type FieldProps = {
  label: string;
  hint?: string;
  error?: string | null;
  /** Visually hide the label while keeping it programmatically associated. */
  labelHidden?: boolean;
  labelClassName?: string;
  children: (id: string) => React.ReactNode;
  className?: string;
};

/**
 * Label + control + hint/error composition. Every form in routes and
 * modules must go through this instead of bare `<label>` grids, so
 * labeling, spacing, and error display stay uniform.
 */
export function Field({
  label,
  hint,
  error,
  labelHidden,
  labelClassName,
  children,
  className,
}: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className={cn('grid gap-1.5', className)}>
      <label
        htmlFor={id}
        className={
          labelHidden ? 'sr-only' : (labelClassName ?? 'text-sm font-medium text-foreground')
        }
      >
        {label}
      </label>
      {children(id)}
      {hint && !error ? (
        <p id={hintId} className="text-[13px] text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-[13px] text-destructive-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type SelectFieldProps = {
  label: string;
  name: string;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  options: readonly { value: string; label: string }[];
  hint?: string;
  error?: string | null;
  className?: string;
  controlClassName?: string;
  labelHidden?: boolean;
};

/** Labeled Base UI select with shared styling and accessible popup behavior. */
export function SelectField({
  label,
  name,
  defaultValue = '',
  value,
  onChange,
  required,
  placeholder = 'Choose…',
  options,
  hint,
  error,
  className,
  controlClassName,
  labelHidden,
}: SelectFieldProps) {
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const setTriggerRef = useCallback((node: HTMLButtonElement | null) => {
    setPortalContainer(node?.closest<HTMLElement>('[role="dialog"]') ?? null);
  }, []);

  return (
    <Field
      label={label}
      hint={hint}
      error={error}
      labelHidden={labelHidden}
      labelClassName={formLabelClassName}
      className={cn('flex flex-col gap-0', className)}
    >
      {(id) => (
        <BaseSelect.Root
          modal={false}
          name={name}
          required={required}
          items={options}
          value={value === undefined ? undefined : value || null}
          defaultValue={value === undefined ? defaultValue || null : undefined}
          onValueChange={(nextValue) => onChange?.(nextValue ?? '')}
        >
          <BaseSelect.Trigger
            ref={setTriggerRef}
            id={id}
            aria-label={label}
            aria-invalid={error ? true : undefined}
            className={cn(
              'field-value flex h-10 w-full items-center justify-between gap-3 rounded-lg rounded-tl-none border border-border bg-background px-3 text-left text-sm text-foreground outline-none transition-colors focus-visible:border-sky-400 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-sky-400 data-placeholder:text-muted-foreground',
              controlClassName,
            )}
          >
            <BaseSelect.Value placeholder={placeholder} />
            <BaseSelect.Icon>
              <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
            </BaseSelect.Icon>
          </BaseSelect.Trigger>
          <BaseSelect.Portal container={portalContainer ?? undefined}>
            <BaseSelect.Positioner sideOffset={4} className="z-50 outline-none">
              <BaseSelect.Popup className="max-h-72 min-w-48 overflow-hidden rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none">
                <BaseSelect.List className="max-h-70 overflow-y-auto">
                  {options.map((option) => (
                    <BaseSelect.Item
                      key={option.value}
                      value={option.value}
                      className="relative flex min-h-10 w-full cursor-default items-center rounded-md py-2 pr-9 pl-3 text-sm outline-none data-highlighted:bg-muted data-disabled:pointer-events-none data-disabled:opacity-50"
                    >
                      <BaseSelect.ItemText>{option.label}</BaseSelect.ItemText>
                      <BaseSelect.ItemIndicator className="absolute right-3 inline-flex items-center justify-center">
                        <Check aria-hidden className="size-4" />
                      </BaseSelect.ItemIndicator>
                    </BaseSelect.Item>
                  ))}
                </BaseSelect.List>
              </BaseSelect.Popup>
            </BaseSelect.Positioner>
          </BaseSelect.Portal>
        </BaseSelect.Root>
      )}
    </Field>
  );
}

type SheetOption = {
  value: string;
  label: string;
  /** Heading the option sits under. Options sharing one must be next to each other. */
  group?: string;
  /** Icon before the label. */
  leading?: React.ReactNode;
};

type OptionSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  options: readonly SheetOption[];
  /** The current choice gets a check. Omit when there isn't one (e.g. several rows at once). */
  value?: string;
  /** Adds a first row that clears the choice (value ''), e.g. "Uncategorized". */
  clearLabel?: string;
  /** Icon for the clearing row. */
  clearLeading?: React.ReactNode;
  /** Pinned under the list, e.g. a link to manage the options. */
  footer?: React.ReactNode;
  /** Called with the picked value; the sheet closes itself afterwards. */
  onChoose: (value: string) => void;
};

/**
 * The bottom sheet behind every picker: a list of options in a dialog pinned
 * to the bottom edge, centered on desktop. Controlled, so a row or a toolbar
 * can open it without a trigger button of its own.
 */
export function OptionSheet({
  open,
  onOpenChange,
  title,
  options,
  value,
  clearLabel,
  clearLeading,
  footer,
  onChoose,
}: OptionSheetProps) {
  const rows: readonly SheetOption[] = clearLabel
    ? [{ value: '', label: clearLabel, leading: clearLeading }, ...options]
    : options;
  const sections: { group?: string; rows: SheetOption[] }[] = [];
  for (const row of rows) {
    const last = sections.at(-1);
    if (last && last.group === row.group) last.rows.push(row);
    else sections.push({ group: row.group, rows: [row] });
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* The sheet is itself a list card: same corners, header row and rows. */}
      <SheetContent data-bottom-sheet="" closeClassName="top-1.5 right-2 md:top-1.5 md:right-3">
        <SheetHeader className="min-h-12 justify-center border-b border-border px-4 sm:px-5">
          <SheetTitle className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {title}
          </SheetTitle>
        </SheetHeader>
        <div
          role="listbox"
          aria-label={title}
          className="min-h-0 divide-y divide-border overflow-y-auto"
        >
          {sections.map((section) => (
            <div
              key={section.group ?? section.rows[0]?.value}
              role={section.group ? 'group' : 'presentation'}
              aria-label={section.group}
              className="divide-y divide-border"
            >
              {section.group ? (
                // Solid underneath so rows don't show through while it sticks.
                <div aria-hidden className="sticky top-0 z-10 bg-card">
                  <p className={listHeadingClass}>{section.group}</p>
                </div>
              ) : null}
              {section.rows.map((option) => {
                const active = option.value === value;
                return (
                  <button
                    key={option.value || '__clear'}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onChoose(option.value);
                      onOpenChange(false);
                    }}
                    className="flex min-h-12 w-full items-center gap-2 px-4 py-3 text-left font-medium text-foreground outline-none transition-colors duration-150 hover:bg-muted focus-visible:bg-muted sm:px-5"
                  >
                    {option.leading}
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    {active ? <Check aria-hidden className="size-4 shrink-0" /> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        {footer ? <div className="border-t border-border px-4 py-3 sm:px-5">{footer}</div> : null}
      </SheetContent>
    </Sheet>
  );
}

type SheetSelectFieldProps = Omit<SelectFieldProps, 'defaultValue'> & {
  defaultValue?: string;
  /** Adds a first row that clears the choice (value ''), e.g. "Uncategorized". */
  clearLabel?: string;
  clearLeading?: React.ReactNode;
  options: readonly SheetOption[];
};

/**
 * Labeled picker that opens a bottom sheet instead of a popup. No anchor
 * positioning: the sheet is pinned to the bottom edge, centered on desktop.
 * A value that matches no option shows the placeholder, never the raw value.
 */
export function SheetSelectField({
  label,
  name,
  defaultValue = '',
  value,
  onChange,
  placeholder = 'Choose…',
  options,
  hint,
  error,
  className,
  controlClassName,
  labelHidden,
  clearLabel,
  clearLeading,
}: SheetSelectFieldProps) {
  const [open, setOpen] = useState(false);
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;
  const selected = options.find((option) => option.value === current);

  const choose = (next: string) => {
    if (value === undefined) setInner(next);
    onChange?.(next);
  };

  return (
    <Field
      label={label}
      hint={hint}
      error={error}
      labelHidden={labelHidden}
      labelClassName={formLabelClassName}
      className={cn('flex flex-col gap-0', className)}
    >
      {(id) => (
        <>
          <input type="hidden" name={name} value={current} />
          <button
            id={id}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-invalid={error ? true : undefined}
            onClick={() => setOpen(true)}
            data-placeholder={selected ? undefined : ''}
            className={cn(
              'field-value flex h-10 w-full items-center justify-between gap-3 rounded-lg rounded-tl-none border border-border bg-background px-3 text-left text-sm text-foreground outline-none transition-colors focus-visible:border-sky-400 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-sky-400 data-placeholder:text-muted-foreground',
              controlClassName,
            )}
          >
            <span className="truncate">{selected?.label ?? placeholder}</span>
            <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </button>
          <OptionSheet
            open={open}
            onOpenChange={setOpen}
            title={label}
            options={options}
            value={current}
            clearLabel={clearLabel}
            clearLeading={clearLeading}
            onChoose={choose}
          />
        </>
      )}
    </Field>
  );
}
