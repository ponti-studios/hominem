import { FormSection } from '@ponti-studios/ui/forms';
function isVisibility(value: string): value is 'private' | 'shared' {
  return value === 'private' || value === 'shared';
}

/** The "who can see it" row, shared by the new and edit collection forms. */
export function VisibilityRow({
  value,
  onChange,
}: {
  value: 'private' | 'shared';
  onChange: (value: 'private' | 'shared') => void;
}) {
  return (
    <FormSection.Picker
      label="Visibility"
      onPick={(next) => {
        if (isVisibility(next)) onChange(next);
      }}
      options={[
        { value: 'private', label: 'Private' },
        { value: 'shared', label: 'Shared' },
      ]}
      value={value}
    />
  );
}
