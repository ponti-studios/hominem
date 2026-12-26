import type { ViewStyle } from 'react-native';

type Spacing = Pick<
  ViewStyle,
  | 'gap'
  | 'rowGap'
  | 'columnGap'
  | 'padding'
  | 'paddingHorizontal'
  | 'paddingVertical'
  | 'paddingTop'
  | 'paddingBottom'
  | 'paddingLeft'
  | 'paddingRight'
  | 'margin'
  | 'marginHorizontal'
  | 'marginVertical'
  | 'marginTop'
  | 'marginBottom'
  | 'marginLeft'
  | 'marginRight'
  | 'alignSelf'
  | 'flexGrow'
  | 'flexShrink'
  | 'minWidth'
  | 'minHeight'
>;

/** The layout every shared component takes as props instead of a stylesheet. */
export interface LayoutProps extends Spacing {
  row?: boolean;
  align?: ViewStyle['alignItems'];
  justify?: ViewStyle['justifyContent'];
  wrap?: boolean;
  /** Takes up the remaining space. */
  fill?: boolean;
}

/** Splits a component's props into the style its layout props describe and everything else. */
export function splitLayout<P extends LayoutProps>({
  row,
  align,
  justify,
  wrap,
  fill,
  gap,
  rowGap,
  columnGap,
  padding,
  paddingHorizontal,
  paddingVertical,
  paddingTop,
  paddingBottom,
  paddingLeft,
  paddingRight,
  margin,
  marginHorizontal,
  marginVertical,
  marginTop,
  marginBottom,
  marginLeft,
  marginRight,
  alignSelf,
  flexGrow,
  flexShrink,
  minWidth,
  minHeight,
  ...rest
}: P) {
  const layout: ViewStyle = {
    flexDirection: row ? 'row' : undefined,
    alignItems: align,
    justifyContent: justify,
    flexWrap: wrap ? 'wrap' : undefined,
    flex: fill ? 1 : undefined,
    gap,
    rowGap,
    columnGap,
    padding,
    paddingHorizontal,
    paddingVertical,
    paddingTop,
    paddingBottom,
    paddingLeft,
    paddingRight,
    margin,
    marginHorizontal,
    marginVertical,
    marginTop,
    marginBottom,
    marginLeft,
    marginRight,
    alignSelf,
    flexGrow,
    flexShrink,
    minWidth,
    minHeight,
  };
  return [layout, rest] as const;
}
