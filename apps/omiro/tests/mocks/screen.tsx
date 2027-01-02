import type { ReactNode } from 'react';
import { vi } from 'vitest';

/** React Native and the native parts of a screen, as plain DOM that tests can press and type in. */

interface BoxProps {
  children?: ReactNode;
  refreshControl?: ReactNode;
  testID?: string;
}

const Box = ({ children, refreshControl, testID }: BoxProps) => (
  <div data-testid={testID}>
    {refreshControl}
    {children}
  </div>
);

interface PressProps extends BoxProps {
  accessibilityLabel?: string;
  accessibilityState?: { checked?: boolean; selected?: boolean };
  disabled?: boolean;
  label?: string;
  loading?: boolean;
  onPress?: () => void;
}

const Press = ({
  accessibilityLabel,
  accessibilityState,
  children,
  disabled,
  label,
  loading,
  onPress,
  testID,
}: PressProps) => (
  <button
    aria-checked={accessibilityState?.checked}
    aria-label={accessibilityLabel}
    data-testid={testID}
    disabled={Boolean(disabled ?? false) || loading || !onPress}
    onClick={onPress}
  >
    {label}
    {children}
  </button>
);

export const pressMock = {
  Button: Press,
  Chip: Press,
  IconButton: Press,
  PressableRow: Press,
};

export const textFieldMock = {
  TextField: ({
    onChangeText,
    testID,
    value,
  }: {
    onChangeText: (value: string) => void;
    testID: string;
    value: string;
  }) => (
    <textarea
      data-testid={testID}
      onChange={(event) => onChangeText(event.target.value)}
      value={value}
    />
  ),
};

export const alert = vi.fn();
export const actionSheet = vi.fn();

export const reactNativeMock = {
  ActionSheetIOS: { showActionSheetWithOptions: actionSheet },
  ActivityIndicator: () => <div data-testid="spinner" />,
  Alert: { alert },
  Pressable: Press,
  RefreshControl: ({ onRefresh }: { onRefresh: () => void }) => (
    <button data-testid="pull-to-refresh" onClick={onRefresh} />
  ),
  ScrollView: Box,
  StyleSheet: { create: <T,>(styles: T) => styles, hairlineWidth: 1 },
  Text: Box,
  View: Box,
};

interface ScreenOptions {
  headerRight?: () => ReactNode;
  title?: string;
}

/** Puts the header's title and buttons into the screen, where a test can reach them. */
export const StackMock = {
  Screen: ({ options }: { options: ScreenOptions }) => (
    <header>
      {options.title}
      {options.headerRight?.()}
    </header>
  ),
};

interface ListProps<T> {
  data: T[];
  keyExtractor: (item: T) => string;
  ListEmptyComponent?: ReactNode;
  ListFooterComponent?: ReactNode;
  ListHeaderComponent?: ReactNode;
  onEndReached: () => void;
  refreshControl: ReactNode;
  renderItem: (info: { index: number; item: T }) => ReactNode;
}

export const flashListMock = {
  FlashList: <T,>(props: ListProps<T>) => (
    <div>
      {props.refreshControl}
      {props.ListHeaderComponent}
      {props.data.map((item, index) => (
        <div key={props.keyExtractor(item)}>{props.renderItem({ index, item })}</div>
      ))}
      {props.data.length === 0 ? props.ListEmptyComponent : null}
      {props.ListFooterComponent}
      <button data-testid="list-end" onClick={props.onEndReached} />
    </div>
  ),
};

export const actionMenuMock = {
  ActionMenu: ({
    sections,
    testID,
    visible,
  }: {
    sections: { items: { key: string; label: string; onPress: () => void }[] }[];
    testID: string;
    visible: boolean;
  }) =>
    visible
      ? sections.flatMap((section) =>
          section.items.map((item) => (
            <button data-testid={`${testID}-${item.key}`} key={item.key} onClick={item.onPress}>
              {item.label}
            </button>
          )),
        )
      : null,
};

export const emptyStateMock = {
  EmptyState: ({
    action,
    description,
    title,
  }: {
    action?: { label: string; onPress: () => void };
    description?: string;
    title: string;
  }) => (
    <div>
      <h2>{title}</h2>
      <p>{description}</p>
      {action ? <button onClick={action.onPress}>{action.label}</button> : null}
    </div>
  ),
};

/** Picks an entry of the system sheet shown last. */
export function pickFromSheet(label: string) {
  const [{ options }, onPick] = actionSheet.mock.lastCall ?? [{ options: [] }, () => undefined];
  onPick(options.indexOf(label));
}

/** Presses a button of the alert shown last. */
export function pressAlert(label: string) {
  const buttons: { onPress?: () => void; text: string }[] = alert.mock.lastCall?.[2] ?? [];
  buttons.find((button) => button.text === label)?.onPress?.();
}
