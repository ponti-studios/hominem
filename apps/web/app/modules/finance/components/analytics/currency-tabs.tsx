import { FilterTabs } from '@ponti-studios/ui/primitives';
/** Only worth showing when the filters cover more than one currency. */
export function CurrencyTabs({
  currencies,
  value,
  onChange,
}: {
  currencies: string[];
  value: string | undefined;
  onChange: (currency: string) => void;
}) {
  if (currencies.length < 2 || !value) return null;
  return (
    <FilterTabs
      ariaLabel="Currency"
      options={currencies.map((code) => ({ value: code, label: code }))}
      value={value}
      onChange={onChange}
    />
  );
}
