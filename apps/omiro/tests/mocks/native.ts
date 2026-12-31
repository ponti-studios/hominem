import { createElement, type ReactNode } from 'react';

interface NativeListProps {
  accessibilityLabel?: string;
  children?: ReactNode;
  testID?: string;
}

interface NativeListRowProps {
  accessibilityLabel?: string;
  accessibilityRole?: 'link' | 'button';
  chevron?: boolean;
  onPress?: () => void;
  showDivider?: boolean;
  stacked?: boolean;
  subtitle?: string;
  testID?: string;
  title: string;
  trailing?: ReactNode;
}

export const nativeListModuleMock = {
  NativeList: ({ accessibilityLabel, children, testID }: NativeListProps) =>
    createElement('div', { 'aria-label': accessibilityLabel, 'data-testid': testID }, children),
  NativeListRow: ({
    accessibilityLabel,
    accessibilityRole,
    chevron,
    onPress,
    showDivider,
    stacked,
    subtitle,
    testID,
    title,
    trailing,
  }: NativeListRowProps) =>
    createElement(
      'button',
      {
        'aria-label': accessibilityLabel,
        'data-divider': String(Boolean(showDivider)),
        'data-stacked': String(Boolean(stacked)),
        'data-testid': testID,
        disabled: !onPress,
        onClick: onPress,
        role: accessibilityRole,
      },
      title,
      subtitle ? createElement('span', null, subtitle) : null,
      trailing,
      chevron ? createElement('span', null, 'chevron') : null,
    ),
};
