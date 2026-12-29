import { DeleteButton as KitDeleteButton } from '@ponti-studios/ui/primitives';
import { Form } from 'react-router';

type DeleteButtonProps = {
  itemName: string;
  label?: string;
  hiddenFields?: Record<string, string>;
  variant?: 'outline' | 'ghost';
  disabled?: boolean;
  /** Render only the trash icon, keeping the label as the accessible name. */
  iconOnly?: boolean;
  /** Callback mode: confirm, then run instead of submitting a delete form. */
  onConfirm?: () => void | Promise<void>;
};

/**
 * App-bound delete wrapper: callback mode delegates to the kit button; form mode
 * posts `intent=delete` with hidden fields through React Router's Form.
 */
export function DeleteButton({
  itemName,
  label = 'Delete',
  hiddenFields,
  variant = 'outline',
  disabled,
  iconOnly = false,
  onConfirm,
}: DeleteButtonProps) {
  if (onConfirm) {
    return (
      <KitDeleteButton
        disabled={disabled}
        iconOnly={iconOnly}
        itemName={itemName}
        label={label}
        onConfirm={onConfirm}
        variant={variant}
      />
    );
  }
  return (
    <Form
      method="post"
      onSubmit={(event) => {
        if (!confirm(`Delete "${itemName}"?`)) event.preventDefault();
      }}
    >
      <input type="hidden" name="intent" value="delete" />
      {hiddenFields
        ? Object.entries(hiddenFields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))
        : null}
      <KitDeleteButton
        disabled={disabled}
        iconOnly={iconOnly}
        itemName={itemName}
        label={label}
        type="submit"
        variant={variant}
      />
    </Form>
  );
}
