import type { ReactNode } from 'react';
import { vi } from 'vitest';

/** The system dialogs a screen can raise. Press one of their buttons with `pressAlertButton`. */
export const dialogs = { actionSheet: vi.fn(), alert: vi.fn(), prompt: vi.fn() };

/** React Native for web, with the iOS-only parts it leaves out. */
export async function reactNativeMock() {
  return {
    ...(await vi.importActual<object>('react-native-web')),
    ActionSheetIOS: { showActionSheetWithOptions: dialogs.actionSheet },
    Alert: { alert: dialogs.alert, prompt: dialogs.prompt },
  };
}

export const reanimatedMock = {
  default: { View: ({ children }: { children?: ReactNode }) => <div>{children}</div> },
};

interface FieldProps {
  accessibilityLabel?: string;
  maxLength?: number;
  onChangeText: (value: string) => void;
  onSubmitEditing?: () => void;
  testID: string;
  value: string;
}

export const textFieldMock = {
  TextField: ({ accessibilityLabel, maxLength, onChangeText, testID, value }: FieldProps) => (
    <textarea
      aria-label={accessibilityLabel}
      data-testid={testID}
      maxLength={maxLength}
      onChange={(event) => onChangeText(event.target.value)}
      value={value}
    />
  ),
};

interface PickerProps {
  onValueChange: (event: unknown, value: Date) => void;
  testID?: string;
  value: Date;
}

/** Picks a day by changing the input to `YYYY-MM-DD`. */
export const dateTimePickerMock = {
  default: ({ onValueChange, testID, value }: PickerProps) => (
    <input
      data-testid={testID}
      data-value={value.toISOString()}
      onChange={(event) => onValueChange(null, new Date(`${event.target.value}T12:00:00`))}
      type="date"
    />
  ),
};

interface HeaderOptions {
  headerLeft?: () => ReactNode;
  headerRight?: () => ReactNode;
}

/** A header drawn in the page, so its buttons can be pressed. */
export const StackScreenMock = ({ options = {} }: { options?: HeaderOptions }) => (
  <header>
    {options.headerLeft?.()}
    {options.headerRight?.()}
  </header>
);
