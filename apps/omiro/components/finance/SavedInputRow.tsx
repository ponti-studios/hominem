import { type ComponentProps, useState } from 'react';

import { InputRow } from '~/components/ui/screen-kit';

/**
 * A text row that saves when you leave it. What was typed stays after a failed save, and leaving
 * the row again retries; a value changed elsewhere replaces it.
 */
export function SavedInputRow({
  onSave,
  value,
  ...props
}: Omit<ComponentProps<typeof InputRow>, 'onBlur' | 'onChangeText' | 'value'> & {
  onSave: (next: string | null) => void;
  value: string | null;
}) {
  const saved = value ?? '';
  const [text, setText] = useState(saved);
  const [seen, setSeen] = useState(saved);
  if (saved !== seen) {
    setSeen(saved);
    setText(saved);
  }
  return (
    <InputRow
      {...props}
      onBlur={() => {
        const next = text.trim();
        if (next !== saved.trim()) {
          onSave(next || null);
        }
      }}
      onChangeText={setText}
      value={text}
    />
  );
}
