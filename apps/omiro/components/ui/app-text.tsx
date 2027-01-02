import { Text, type TextProps, type TextStyle } from 'react-native';

import { useAppTheme, type Theme } from '~/components/theme';
import { numericTextStyle } from '~/components/theme/tokens';

import { splitLayout, type LayoutProps } from './layout-props';

export interface AppTextProps extends TextProps, LayoutProps {
  numeric?: boolean;
  textAlign?: TextStyle['textAlign'];
  variant?: Exclude<keyof Theme['textVariants'], 'defaults'>;
  tone?: keyof Theme['colors'];
}

/** Text in one of the theme's variants and colours. */
export function AppText(allProps: AppTextProps) {
  const [
    layout,
    { numeric = false, variant = 'body', tone = 'foreground', textAlign, style, ...props },
  ] = splitLayout(allProps);
  const { colors, textVariants } = useAppTheme();

  return (
    <Text
      {...props}
      style={[
        textVariants[variant],
        // An undefined textAlign would still replace the variant's own.
        { color: colors[tone], ...(textAlign ? { textAlign } : {}) },
        numeric ? numericTextStyle : null,
        layout,
        style,
      ]}
    />
  );
}
