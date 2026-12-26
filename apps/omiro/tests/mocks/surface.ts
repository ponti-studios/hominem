import { createElement, type ReactNode } from 'react';

interface SurfaceProps {
  children?: ReactNode;
  style?: unknown;
  testID?: string;
}

interface PressableProps extends SurfaceProps {
  accessibilityLabel?: string;
  accessibilityRole?: string;
  disabled?: boolean;
  onPress?: () => void;
}

export const surfaceModuleMock = {
  Surface: ({ children, style, testID }: SurfaceProps) =>
    createElement('div', { 'data-style': JSON.stringify(style), 'data-testid': testID }, children),
};

export const pressableScaleModuleMock = {
  PressableScale: ({ accessibilityLabel, children, disabled, onPress, testID }: PressableProps) =>
    createElement(
      'button',
      { 'aria-label': accessibilityLabel, 'data-testid': testID, disabled, onClick: onPress },
      children,
    ),
};

export const appTextModuleMock = {
  AppText: ({ accessibilityLabel, accessibilityRole, children, onPress, testID }: PressableProps) =>
    createElement(
      'span',
      {
        'aria-label': accessibilityLabel,
        'data-testid': testID,
        onClick: onPress,
        role: accessibilityRole,
      },
      children,
    ),
};
