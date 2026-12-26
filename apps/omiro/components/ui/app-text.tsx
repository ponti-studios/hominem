import { Text, type TextProps } from 'react-native';

import { useAppTheme, type Theme } from '~/components/theme';

export interface AppTextProps extends TextProps {
  variant?: Exclude<keyof Theme['textVariants'], 'defaults'>;
  tone?: keyof Theme['colors'];
}

/** Text in one of the theme's variants and colours. */
export function AppText({ variant = 'body', tone = 'foreground', style, ...props }: AppTextProps) {
  const { colors, textVariants } = useAppTheme();

  return <Text {...props} style={[textVariants[variant], { color: colors[tone] }, style]} />;
}
