import { useEffect, type ReactElement, type ReactNode } from 'react';
import { vi } from 'vitest';

/** What the system dialogs were asked to show, so a test can press their buttons. */
export const dialogs = { actionSheet: vi.fn(), alert: vi.fn(), prompt: vi.fn() };

/** How wide everything that measures itself is told it is. */
export const LAYOUT_WIDTH = 310;

interface BoxProps {
  accessibilityLabel?: string;
  accessibilityValue?: { text: string };
  children?: ReactNode;
  onAccessibilityAction?: (event: { nativeEvent: { actionName: string } }) => void;
  onBlur?: () => void;
  onFocus?: () => void;
  onLayout?: (event: { nativeEvent: { layout: { width: number } } }) => void;
  testID?: string;
}

/** Keys stand in for VoiceOver swipes on an adjustable: up for increment, anything else back. */
const Box = ({
  accessibilityLabel,
  accessibilityValue,
  children,
  onAccessibilityAction,
  onBlur,
  onFocus,
  onLayout,
  testID,
}: BoxProps) => {
  // Every render is fine: the same width set twice changes nothing.
  useEffect(() => onLayout?.({ nativeEvent: { layout: { width: LAYOUT_WIDTH } } }));
  return (
    <div
      aria-label={accessibilityLabel}
      aria-valuetext={accessibilityValue?.text}
      data-testid={testID}
      onBlur={onBlur}
      onFocus={onFocus}
      onKeyDown={({ key }) =>
        onAccessibilityAction?.({
          nativeEvent: { actionName: key === 'ArrowUp' ? 'increment' : 'decrement' },
        })
      }
    >
      {children}
    </div>
  );
};

interface PressableProps extends Omit<BoxProps, 'children'> {
  children?: ReactNode | ((state: { pressed: boolean }) => ReactNode);
  accessibilityState?: { checked?: boolean; expanded?: boolean; selected?: boolean };
  disabled?: boolean;
  label?: string;
  onPress?: () => void;
}

const Pressable = ({
  accessibilityLabel,
  accessibilityState,
  children,
  disabled,
  label,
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
    {label}
    {typeof children === 'function' ? children({ pressed: false }) : children}
  </button>
);

interface FlatListProps<T> {
  ListEmptyComponent?: ReactElement;
  ListFooterComponent?: ReactElement;
  ListHeaderComponent?: ReactElement;
  data: T[];
  keyExtractor?: (item: T, index: number) => string;
  onEndReached?: () => void;
  refreshControl?: ReactElement;
  renderItem: (row: { index: number; item: T }) => ReactNode;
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
      {data.map((item, index) => (
        <div key={keyExtractor ? keyExtractor(item, index) : index}>
          {renderItem({ index, item })}
        </div>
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

/** What the kit's rows and sheets need of React Native, as plain elements. */
export function reactNativeSystemMock(system: { alert: unknown; prompt: unknown; sheet: unknown }) {
  return {
    ...reactNativeMock,
    ActionSheetIOS: { showActionSheetWithOptions: system.sheet },
    Alert: { alert: system.alert, prompt: system.prompt },
    RefreshControl: () => null,
    StyleSheet: { absoluteFill: {}, create: <T,>(styles: T) => styles, hairlineWidth: 1 },
    TextInput: Input,
    useWindowDimensions: () => ({ height: 800, width: 390 }),
  };
}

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

interface InputProps {
  onChangeText?: (text: string) => void;
  testID?: string;
  value: string;
}

const Input = ({ onChangeText, testID, value }: InputProps) => (
  <input
    data-testid={testID}
    onChange={(event) => onChangeText?.(event.target.value)}
    value={value}
  />
);

interface FieldMockProps extends Omit<InputProps, 'testID'> {
  accessibilityLabel?: string;
  maxLength?: number;
  multiline?: boolean;
  onBlur?: () => void;
  onSubmitEditing?: () => void;
  placeholder?: string;
  testID?: string;
}

/** A text area keeps its newlines; a text field keeps its value as an attribute the tests read. */
function Field({ multiline, ...props }: FieldMockProps) {
  const shared = {
    'aria-label': props.accessibilityLabel,
    'data-testid': props.testID,
    maxLength: props.maxLength,
    onBlur: props.onBlur,
    placeholder: props.placeholder,
    value: props.value,
  };
  const onChange = (event: { target: { value: string } }) =>
    props.onChangeText?.(event.target.value);
  const onKeyDown = (event: { key: string }) => {
    if (event.key === 'Enter') {
      props.onSubmitEditing?.();
    }
  };
  if (multiline) {
    return (
      <textarea
        {...shared}
        // Tests read a field's text with getAttribute('value'), which only a field's attribute keeps.
        ref={(node) => node?.setAttribute('value', props.value)}
        onChange={onChange}
      />
    );
  }
  return <input {...shared} onChange={onChange} onKeyDown={onKeyDown} />;
}

export const textFieldMock = { TextField: Field };

export const pressMock = Pressable;
export const bottomSheetMock = {
  BottomSheet: ({ children, testID, visible }: BoxProps & { visible: boolean }) =>
    visible ? <div data-testid={testID}>{children}</div> : null,
};

type Handler = (event: { x: number }) => void;

/** A gesture whose handlers a test can fire, in the order they were given. */
function gesture(kind: 'pan' | 'tap') {
  const handlers: { end?: Handler; update?: Handler } = {};
  const chain = {
    activeOffsetX: () => chain,
    failOffsetY: () => chain,
    handlers,
    kind,
    onEnd: (end: Handler) => {
      handlers.end = end;
      return chain;
    },
    onUpdate: (update: Handler) => {
      handlers.update = update;
      return chain;
    },
    runOnJS: () => chain,
  };
  return chain;
}

type MockGesture = ReturnType<typeof gesture>;

/** Clicking taps and moving the mouse drags, both at the pointer's own x. */
export const gestureHandlerMock = {
  Gesture: {
    Pan: () => gesture('pan'),
    Race: (...gestures: MockGesture[]) => gestures,
    Tap: () => gesture('tap'),
  },
  GestureDetector: ({
    children,
    gesture: [pan, tap],
  }: {
    children: ReactNode;
    gesture: [MockGesture, MockGesture];
  }) => (
    <div
      data-testid="gesture"
      onClick={({ clientX }) => tap.handlers.end?.({ x: clientX })}
      onMouseMove={({ clientX }) => pan.handlers.update?.({ x: clientX })}
      onMouseUp={({ clientX }) => pan.handlers.end?.({ x: clientX })}
    >
      {children}
    </div>
  ),
};

const Shape = (name: string) => (props: Record<string, unknown>) => (
  <span data-shape={name} data-d={String(props.d ?? '')} data-fill={String(props.fill ?? '')} />
);

export const svgMock = {
  Circle: Shape('circle'),
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Line: Shape('line'),
  Path: Shape('path'),
  Rect: Shape('rect'),
};

/** Reanimated's View as a plain element. */
export const reanimatedMock = {
  default: { View: ({ children }: { children?: ReactNode }) => <div>{children}</div> },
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
