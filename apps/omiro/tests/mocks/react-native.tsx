import { useEffect, type ReactNode } from 'react';

interface BoxProps {
  accessibilityLabel?: string;
  accessibilityValue?: { text: string };
  children?: ReactNode;
  onAccessibilityAction?: (event: { nativeEvent: { actionName: string } }) => void;
  onLayout?: (event: { nativeEvent: { layout: { width: number } } }) => void;
  testID?: string;
}

/** How wide everything that measures itself is told it is. */
export const LAYOUT_WIDTH = 310;

/** Keys stand in for VoiceOver swipes on an adjustable: up for increment, anything else back. */
const Box = ({
  accessibilityLabel,
  accessibilityValue,
  children,
  onAccessibilityAction,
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

interface InputProps {
  onChangeText: (text: string) => void;
  testID: string;
  value: string;
}

const Input = ({ onChangeText, testID, value }: InputProps) => (
  <input
    data-testid={testID}
    onChange={(event) => onChangeText(event.target.value)}
    value={value}
  />
);

const Press = ({
  accessibilityLabel,
  children,
  disabled,
  label,
  onPress,
  testID,
}: BoxProps & { disabled?: boolean; label?: string; onPress?: () => void }) => (
  <button
    aria-label={accessibilityLabel}
    data-testid={testID}
    disabled={disabled}
    onClick={onPress}
  >
    {label}
    {children}
  </button>
);

/** What the kit's rows and sheets need of React Native, as plain elements. */
export function reactNativeMock(system: { alert: unknown; prompt: unknown; sheet: unknown }) {
  return {
    ActionSheetIOS: { showActionSheetWithOptions: system.sheet },
    ActivityIndicator: () => <div data-testid="spinner" />,
    Alert: { alert: system.alert, prompt: system.prompt },
    FlatList: <T,>({
      data,
      renderItem,
    }: {
      data: T[];
      renderItem: (row: { item: T }) => ReactNode;
    }) => (
      <div>
        {data.map((item, index) => (
          <div key={index}>{renderItem({ item })}</div>
        ))}
      </div>
    ),
    Pressable: Press,
    RefreshControl: () => null,
    ScrollView: ({ refreshControl, ...props }: BoxProps & { refreshControl?: ReactNode }) => (
      <Box {...props} />
    ),
    StyleSheet: { absoluteFill: {}, create: <T,>(styles: T) => styles, hairlineWidth: 1 },
    TextInput: Input,
    useWindowDimensions: () => ({ height: 800, width: 390 }),
    View: Box,
  };
}

export const textFieldMock = { TextField: Input };
export const pressMock = Press;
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
