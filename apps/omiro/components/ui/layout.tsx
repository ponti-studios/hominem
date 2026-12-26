import { View, type ViewProps } from 'react-native';

import { splitLayout, type LayoutProps } from './layout-props';

export type ColumnProps = ViewProps & LayoutProps;

/** Children laid out top to bottom. */
export function Column(props: ColumnProps) {
  const [layout, { style, ...rest }] = splitLayout(props);

  return <View {...rest} style={[layout, style]} />;
}

/** Children laid out side by side. */
export function Row(props: ColumnProps) {
  return <Column row {...props} />;
}
