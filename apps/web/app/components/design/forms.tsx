import { FormActions as KitFormActions } from '@ponti-studios/ui/forms';
import type { ComponentProps } from 'react';
import { useNavigation } from 'react-router';

export {
  CurrencyField,
  FormGrid,
  IconField,
  PrefixInput,
  TextAreaInput,
  TextInput,
} from '@ponti-studios/ui/forms';

/** App-bound form footer: reads the router's submission state for the kit FormActions. */
export function FormActions(props: ComponentProps<typeof KitFormActions>) {
  const navigation = useNavigation();
  return (
    <KitFormActions
      {...props}
      isSubmitting={props.isSubmitting ?? navigation.state === 'submitting'}
    />
  );
}
