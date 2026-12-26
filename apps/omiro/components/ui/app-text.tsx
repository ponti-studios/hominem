import { Text, type TextProps, type TextStyle } from 'react-native';

import { useAppTheme, type Theme } from '~/components/theme';

import { splitLayout, type LayoutProps } from './layout-props';

export interface AppTextProps extends TextProps, LayoutProps {
  textAlign?: TextStyle['textAlign'];
  variant?: Exclude<keyof Theme['textVariants'], 'defaults'>;
  tone?: keyof Theme['colors'];
}

/** Text in one of the theme's variants and colours. */
export function AppText(allProps: AppTextProps) {
  const [layout, { variant = 'body', tone = 'foreground', textAlign, style, ...props }] =
    splitLayout(allProps);
  const { colors, textVariants } = useAppTheme();

  return (
    <Text
      {...props}
      style={[textVariants[variant], { color: colors[tone], textAlign }, layout, style]}
    />
  );
}
