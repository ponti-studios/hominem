import { act } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { vi } from 'vitest';

interface BoxProps {
  accessibilityLabel?: string;
  children?: ReactNode;
  testID?: string;
}

interface PressProps extends BoxProps {
  accessibilityState?: { expanded?: boolean; selected?: boolean };
  disabled?: boolean | null;
  onLongPress?: () => void;
  onPress?: () => void;
}

const Box = ({ accessibilityLabel, children, testID }: BoxProps) => (
  <div aria-label={accessibilityLabel} data-testid={testID}>
    {children}
  </div>
);

const Press = ({
  accessibilityLabel,
  accessibilityState,
  children,
  disabled,
  onLongPress,
  onPress,
  testID,
}: PressProps) => (
  <button
    aria-expanded={accessibilityState?.expanded}
    aria-label={accessibilityLabel}
    aria-selected={accessibilityState?.selected}
    data-testid={testID}
    disabled={disabled ?? false}
    onClick={onPress}
    onContextMenu={onLongPress}
  >
    {children}
  </button>
);

const alert = vi.fn();
const prompt = vi.fn();
const showActionSheetWithOptions = vi.fn();

/** Enough of React Native to render a screen built from the kit, with its system sheets captured. */
export const reactNativeMock = {
  ActionSheetIOS: { showActionSheetWithOptions },
  ActivityIndicator: () => <div data-testid="spinner" />,
  Alert: { alert, prompt },
  FlatList: ({
    data,
    ListEmptyComponent,
    renderItem,
  }: {
    data: { id: string }[];
    ListEmptyComponent: ReactElement;
    renderItem: (row: { index: number; item: { id: string } }) => ReactNode;
  }) => (
    <div>
      {data.length === 0 ? ListEmptyComponent : null}
      {data.map((item, index) => (
        <div key={item.id}>{renderItem({ index, item })}</div>
      ))}
    </div>
  ),
  Modal: ({ children, visible }: { children: ReactNode; visible: boolean }) =>
    visible ? <div>{children}</div> : null,
  Pressable: Press,
  RefreshControl: () => null,
  ScrollView: Box,
  Switch: ({
    onValueChange,
    testID,
    value,
  }: {
    onValueChange: (value: boolean) => void;
    testID: string;
    value: boolean;
  }) => (
    <input
      checked={value}
      data-testid={testID}
      onChange={(event) => onValueChange(event.target.checked)}
      type="checkbox"
    />
  ),
  Text: Box,
  View: Box,
};

interface ListProps {
  data: unknown[];
  keyExtractor: (item: unknown) => string;
  ListEmptyComponent?: ReactNode;
  ListFooterComponent?: ReactNode;
  ListHeaderComponent?: ReactNode;
  onEndReached?: () => void;
  renderItem: (row: { item: unknown }) => ReactNode;
  testID?: string;
}

/** Renders every row, and a button that stands for scrolling to the end. */
export const flashListMock = {
  FlashList: ({
    data,
    keyExtractor,
    ListEmptyComponent,
    ListFooterComponent,
    ListHeaderComponent,
    onEndReached,
    renderItem,
    testID,
  }: ListProps) => (
    <div data-testid={testID}>
      {ListHeaderComponent}
      {data.length === 0 ? ListEmptyComponent : null}
      {data.map((item) => (
        <div key={keyExtractor(item)}>{renderItem({ item })}</div>
      ))}
      <button data-testid="list-end" onClick={onEndReached} />
      {ListFooterComponent}
    </div>
  ),
};

interface HeaderOptions {
  headerLeft?: () => ReactNode;
  headerRight?: () => ReactNode;
  title?: string;
}

/** Draws the header a screen asks for, so its buttons can be pressed. */
export const StackScreenMock = ({ options = {} }: { options?: HeaderOptions }) => (
  <header>
    {options.headerLeft?.()}
    <h1 data-testid="header-title">{options.title}</h1>
    {options.headerRight?.()}
  </header>
);

export const textFieldMock = {
  TextField: ({
    accessibilityLabel,
    onBlur,
    onChangeText,
    testID,
    value,
  }: {
    accessibilityLabel?: string;
    onBlur?: () => void;
    onChangeText: (value: string) => void;
    testID: string;
    value: string;
  }) => (
    <input
      aria-label={accessibilityLabel}
      data-testid={testID}
      onBlur={onBlur}
      onChange={(event) => onChangeText(event.target.value)}
      value={value}
    />
  ),
};

/** The labels on the action sheet that opened last. */
export const actionLabels = (): string[] => showActionSheetWithOptions.mock.lastCall?.[0].options;

export function chooseAction(label: string) {
  const [options, onChoose] = showActionSheetWithOptions.mock.lastCall ?? [];
  const index = options?.options.indexOf(label) ?? -1;
  if (index < 0) {
    throw new Error(`No "${label}" on the action sheet`);
  }
  act(() => onChoose(index));
}

/** Types into the prompt that opened last and presses its action. */
export const answerPrompt = (value: string) =>
  act(() => prompt.mock.lastCall?.[2][1].onPress(value));

export const lastPrompt = () => {
  const [title, message, , , value] = prompt.mock.lastCall ?? [];
  return { message, title, value };
};

/** Presses the button that is not Cancel on the alert that opened last. */
export const confirmAlert = () => act(() => alert.mock.lastCall?.[2][1].onPress());

export const alertSpy = alert;
export const promptSpy = prompt;

/** The day a date picker reports when its mock is pressed. */
export const PICKED_DAY = new Date(2026, 11, 24);

export const DatePickerMock = ({
  onValueChange,
  testID,
}: {
  onValueChange: (event: unknown, date: Date) => void;
  testID: string;
}) => <button data-testid={testID} onClick={() => onValueChange(null, PICKED_DAY)} />;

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
      {description ? <p>{description}</p> : null}
      {action ? <button onClick={action.onPress}>{action.label}</button> : null}
    </div>
  ),
};

export const scrollRowMock = { FadeScrollRow: Box };
