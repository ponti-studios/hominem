import { DatePicker } from '@ponti-studios/ui/forms';
import { Check, ChevronDown } from 'lucide-react';
import { Fragment } from 'react';

import { SettingsList } from '~/components/design/settings-list';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { cn } from '~/lib/utils';

export type FormSectionOption = {
  value: string;
  label: string;
  leading?: React.ReactNode;
  /** Options sharing a group sit under one heading. Keep them next to each other. */
  group?: string;
};

// The row under the pointer or with focus lifts: it turns white and casts a small shadow. Square
// edges like the rows around it; only the list's own first and last corners are round.
const liftClass =
  'relative outline-none transition-[background-color,box-shadow] first:rounded-t-xl last:rounded-b-xl hover:z-10 hover:bg-card hover:shadow-sm motion-reduce:transition-none';
/** For a row that is itself the control. The ring is for the keyboard. */
const buttonLiftClass = cn(
  liftClass,
  'focus-visible:z-10 focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[state=open]:bg-card',
);
/** For a row wrapping a text field, which keeps its ring while you type. */
const fieldLiftClass = cn(
  liftClass,
  'focus-within:z-10 focus-within:bg-card focus-within:ring-2 focus-within:ring-ring focus-within:ring-inset',
);
const rowClass = 'flex min-h-12 items-center justify-between gap-4 px-3.5';
const labelClass = 'shrink-0 text-[15px] text-muted-foreground';

/** Width of a typed amount. Commas and points are about half as wide as a digit. */
function amountWidth(value: string) {
  const narrow = value.replace(/[^.,]/g, '').length;
  return `${Math.max(value.length - narrow * 0.55, 1)}ch`;
}

/** A text field as one row: label on the left, what you type on the right. */
function FormSectionInput({
  label,
  symbol,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  /** A currency sign in front of the value. */
  symbol?: string;
}) {
  const input = (
    <input
      {...props}
      // Only as wide as the number, so the currency sign stays next to it.
      style={symbol ? { width: amountWidth(String(props.value ?? '')) } : props.style}
      className={cn(
        'min-w-0 flex-1 bg-transparent text-right text-[15px] text-foreground outline-none placeholder:text-muted-foreground',
        symbol && 'flex-none tabular-nums',
        className,
      )}
    />
  );

  return (
    <label className={cn(rowClass, fieldLiftClass)}>
      <span className={labelClass}>{label}</span>
      {symbol ? (
        <span className="flex items-baseline gap-0.5 text-[15px]">
          <span aria-hidden className="text-muted-foreground">
            {symbol}
          </span>
          {input}
        </span>
      ) : (
        input
      )}
    </label>
  );
}

/** Room for a few lines: the label sits on top and the text gets the full width. */
function FormSectionTextArea({
  label,
  className,
  rows = 3,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return (
    <label className={cn('flex flex-col gap-1 px-3.5 py-3', fieldLiftClass)}>
      <span className={labelClass}>{label}</span>
      <textarea
        {...props}
        rows={rows}
        className={cn(
          'w-full resize-none bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground',
          className,
        )}
      />
    </label>
  );
}

/** What a picker row shows: its label, the current choice and a chevron. */
function PickerValue({ label, value, quiet }: { label: string; value: string; quiet: boolean }) {
  return (
    <>
      <span className={labelClass}>{label}</span>
      <span className="flex min-w-0 items-center gap-1.5 text-[15px] text-foreground">
        <span className={cn('truncate', quiet && 'text-muted-foreground')}>{value}</span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </span>
    </>
  );
}

/** Escape closes just the list, not the sheet or dialog it was opened from. */
function keepEscape(event: React.KeyboardEvent) {
  if (event.key === 'Escape') event.stopPropagation();
}

/** Above the search palette, which sits higher than a normal dialog. */
const menuClass = 'z-[90] max-h-72 w-60 rounded-xl p-1.5';

/**
 * A choice as one row that opens a list. A dropdown, not the bottom sheet: the sheet can't
 * be clicked from inside a dialog.
 */
function FormSectionPicker({
  label,
  value,
  options,
  placeholder = 'Choose',
  onPick,
}: {
  label: string;
  value: string;
  options: readonly FormSectionOption[];
  placeholder?: string;
  onPick: (value: string) => void;
}) {
  const selected = options.find((option) => option.value === value);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={cn(rowClass, buttonLiftClass, 'w-full')}>
          {/* An empty value means nothing is narrowed down, so it reads as quiet. */}
          <PickerValue
            label={label}
            value={selected?.label ?? placeholder}
            quiet={!selected?.value}
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={menuClass} onKeyDown={keepEscape}>
        {options.map((option, index) => (
          <Fragment key={option.value}>
            {option.group && option.group !== options[index - 1]?.group ? (
              <DropdownMenuLabel>{option.group}</DropdownMenuLabel>
            ) : null}
            <DropdownMenuItem className="gap-2.5 py-2.5" onSelect={() => onPick(option.value)}>
              {option.leading}
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.value === value ? <Check aria-label="Selected" className="size-4" /> : null}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Like `Picker`, but you can tick several. The list stays open while you do. */
function FormSectionMultiPicker({
  label,
  values,
  options,
  placeholder = 'All',
  onChange,
}: {
  label: string;
  values: readonly string[];
  options: readonly FormSectionOption[];
  /** Shown when nothing is ticked. */
  placeholder?: string;
  onChange: (values: string[]) => void;
}) {
  const valueSet = new Set(values);
  const picked = options.filter((option) => valueSet.has(option.value));
  const summary =
    picked.length > 1 ? `${picked.length} selected` : (picked[0]?.label ?? placeholder);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={cn(rowClass, buttonLiftClass, 'w-full')}>
          <PickerValue label={label} value={summary} quiet={picked.length === 0} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={menuClass} onKeyDown={keepEscape}>
        {options.map((option) => {
          const checked = valueSet.has(option.value);
          return (
            <DropdownMenuItem
              aria-checked={checked}
              className="gap-2.5 py-2.5"
              key={option.value}
              onSelect={(event) => {
                event.preventDefault();
                onChange(
                  checked
                    ? values.filter((value) => value !== option.value)
                    : [...values, option.value],
                );
              }}
              role="menuitemcheckbox"
            >
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {checked ? <Check aria-hidden className="size-4" /> : null}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The kit date picker without its own box, so it sits in the list like any other row. */
function FormSectionDate({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: string | Date | undefined;
  onValueChange: (value: string | null) => void;
}) {
  return (
    <DatePicker
      className="[&_[data-slot=date-picker-field]]:transition-[background-color,box-shadow] [&_[data-slot=date-picker-field]:hover]:bg-card [&_[data-slot=date-picker-field]:hover]:shadow-sm [&_[data-slot=date-picker-field]:focus-within]:bg-card [&_[data-slot=date-picker-field]]:min-h-12 [&_[data-slot=date-picker-field]]:rounded-none [&_[data-slot=date-picker-field]]:border-0 [&_[data-slot=date-picker-field]]:bg-transparent [&_[data-slot=date-picker-field]]:pr-1.5 [&_[data-slot=date-picker-field]]:pl-3.5 [&_[data-slot=date-picker-field]]:ring-inset"
      label={label}
      onValueChange={onValueChange}
      value={value}
    />
  );
}

function FormSectionRoot({ children, className }: React.ComponentProps<typeof SettingsList>) {
  return <SettingsList className={className}>{children}</SettingsList>;
}

/** One grouped list of form rows: `Input`, `TextArea`, `Picker`, `MultiPicker` and `Date`. */
export const FormSection = Object.assign(FormSectionRoot, {
  Input: FormSectionInput,
  TextArea: FormSectionTextArea,
  Picker: FormSectionPicker,
  MultiPicker: FormSectionMultiPicker,
  Date: FormSectionDate,
});
