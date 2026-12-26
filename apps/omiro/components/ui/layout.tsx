import { View, type ViewProps, type ViewStyle } from 'react-native';

export interface StackProps extends ViewProps {
  gap?: number;
  align?: ViewStyle['alignItems'];
  justify?: ViewStyle['justifyContent'];
  wrap?: boolean;
  /** Takes up the remaining space. */
  fill?: boolean;
}

/** Children laid out top to bottom. */
export function Stack({ gap, align, justify, wrap, fill, style, ...props }: StackProps) {
  return (
    <View
      {...props}
      style={[
        {
          gap,
          alignItems: align,
          justifyContent: justify,
          flexWrap: wrap ? 'wrap' : undefined,
          flex: fill ? 1 : undefined,
        },
        style,
      ]}
    />
  );
}

/** Children laid out side by side. */
export function Row({ style, ...props }: StackProps) {
  return <Stack {...props} style={[{ flexDirection: 'row' }, style]} />;
}
