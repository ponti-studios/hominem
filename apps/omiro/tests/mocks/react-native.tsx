import type { ReactElement, ReactNode } from 'react';
import { vi } from 'vitest';

/** What the system dialogs were asked to show, so a test can press their buttons. */
export const dialogs = { actionSheet: vi.fn(), alert: vi.fn(), prompt: vi.fn() };

interface BoxProps {
  children?: ReactNode;
  onBlur?: () => void;
  onFocus?: () => void;
  testID?: string;
}

const Box = ({ children, onBlur, onFocus, testID }: BoxProps) => (
  <div data-testid={testID} onBlur={onBlur} onFocus={onFocus}>
    {children}
  </div>
);

interface PressableProps {
  accessibilityLabel?: string;
  accessibilityState?: { checked?: boolean; expanded?: boolean; selected?: boolean };
  children?: ReactNode | ((state: { pressed: boolean }) => ReactNode);
  disabled?: boolean;
  onPress?: () => void;
  testID?: string;
}

const Pressable = ({
  accessibilityLabel,
  accessibilityState,
  children,
  disabled,
  onPress,
  testID,
}: PressableProps) => (
  <button
    aria-expanded={accessibilityState?.expanded}
    aria-label={accessibilityLabel}
    aria-pressed={accessibilityState?.checked ?? accessibilityState?.selected}
    data-testid={testID}
    disabled={disabled}
    onClick={onPress}
  >
    {typeof children === 'function' ? children({ pressed: false }) : children}
  </button>
);

interface FlatListProps<T> {
  ListEmptyComponent?: ReactElement;
  ListFooterComponent?: ReactElement;
  ListHeaderComponent?: ReactElement;
  data: T[];
  keyExtractor: (item: T) => string;
  onEndReached?: () => void;
  refreshControl?: ReactElement;
  renderItem: (row: { item: T }) => ReactNode;
  testID?: string;
}

function FlatList<T>({
  ListEmptyComponent,
  ListFooterComponent,
  ListHeaderComponent,
  data,
  keyExtractor,
  onEndReached,
  refreshControl,
  renderItem,
  testID,
}: FlatListProps<T>) {
  return (
    <div data-testid={testID} onScroll={onEndReached}>
      {refreshControl}
      {ListHeaderComponent}
      {data.length === 0 ? ListEmptyComponent : null}
      {data.map((item) => (
        <div key={keyExtractor(item)}>{renderItem({ item })}</div>
      ))}
      {ListFooterComponent}
    </div>
  );
}

const Switch = ({
  disabled,
  onValueChange,
  testID,
  value,
}: {
  disabled?: boolean;
  onValueChange: (value: boolean) => void;
  testID: string;
  value: boolean;
}) => (
  <input
    checked={value}
    data-testid={testID}
    disabled={disabled}
    onChange={(event) => onValueChange(event.target.checked)}
    type="checkbox"
  />
);

export const reactNativeMock = {
  ActionSheetIOS: { showActionSheetWithOptions: dialogs.actionSheet },
  ActivityIndicator: () => <div data-testid="spinner" />,
  Alert: { alert: dialogs.alert, prompt: dialogs.prompt },
  FlatList,
  Keyboard: { dismiss: vi.fn() },
  Modal: ({ children, visible }: { children: ReactNode; visible: boolean }) =>
    visible ? <div>{children}</div> : null,
  Pressable,
  RefreshControl: ({ onRefresh }: { onRefresh: () => void }) => (
    <button data-testid="pull-to-refresh" onClick={onRefresh} />
  ),
  ScrollView: ({ children, refreshControl, testID }: BoxProps & { refreshControl?: ReactNode }) => (
    <Box testID={testID}>
      {refreshControl}
      {children}
    </Box>
  ),
  StyleSheet: { absoluteFill: {}, create: <T,>(styles: T) => styles, hairlineWidth: 1 },
  Switch,
  Text: Box,
  View: Box,
};

export const textFieldMock = {
  TextField: ({
    accessibilityLabel,
    maxLength,
    onBlur,
    onChangeText,
    onSubmitEditing,
    placeholder,
    testID,
    value,
  }: {
    accessibilityLabel?: string;
    maxLength?: number;
    onBlur?: () => void;
    onChangeText?: (value: string) => void;
    onSubmitEditing?: () => void;
    placeholder?: string;
    testID?: string;
    value: string;
  }) => (
    <input
      aria-label={accessibilityLabel}
      data-testid={testID}
      maxLength={maxLength}
      onBlur={onBlur}
      onChange={(event) => onChangeText?.(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          onSubmitEditing?.();
        }
      }}
      placeholder={placeholder}
      value={value}
    />
  ),
};
