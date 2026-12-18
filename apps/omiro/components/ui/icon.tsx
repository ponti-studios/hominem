import { StyleSheet } from 'react-native';
import type { SvgProps } from 'react-native-svg';

import { useAppTheme } from '~/components/theme';

import { iconMap, type IconName } from './icons';

export type { IconName };

type AppIconProps = Omit<SvgProps, 'width' | 'height' | 'color'> & {
  name: IconName;
  size?: number;
  tintColor?: SvgProps['color'];
};

const AppIcon = ({ name, size = 24, style, tintColor, ...rest }: AppIconProps) => {
  const { foreground } = useAppTheme().colors;
  const Icon = iconMap[name];
  return (
    <Icon
      color={tintColor ?? foreground}
      height={size}
      style={[styles.icon, style]}
      width={size}
      {...rest}
    />
  );
};

export default AppIcon;

const styles = StyleSheet.create({
  icon: { flexShrink: 0 },
});
