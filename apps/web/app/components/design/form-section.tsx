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
    <label className={rowClass}>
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
    <label className="flex flex-col gap-1 px-3.5 py-3">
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
        <button type="button" className={cn(rowClass, 'w-full')}>
          <span className={labelClass}>{label}</span>
          <span className="flex min-w-0 items-center gap-1.5 text-[15px] text-foreground">
            {/* An empty value means nothing is narrowed down, so it reads as quiet. */}
            <span className={cn('truncate', !selected?.value && 'text-muted-foreground')}>
              {selected?.label ?? placeholder}
            </span>
            <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </span>
        </button>
      </DropdownMenuTrigger>
      {/* Above the search palette, which sits higher than a normal dialog. */}
      <DropdownMenuContent align="end" className="z-[90] max-h-72 w-60 rounded-xl p-1.5">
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

function FormSectionRoot({ children, className }: React.ComponentProps<typeof SettingsList>) {
  return <SettingsList className={className}>{children}</SettingsList>;
}

/** One grouped list of form rows: `Input`, `TextArea` and `Picker`. */
export const FormSection = Object.assign(FormSectionRoot, {
  Input: FormSectionInput,
  TextArea: FormSectionTextArea,
  Picker: FormSectionPicker,
});
