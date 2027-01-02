import type { ReactNode } from 'react';

interface PressableMockProps {
  children?: ReactNode;
  label?: string;
  onPress?: () => void;
  testID?: string;
}

const Press = ({ children, label, onPress, testID }: PressableMockProps) => (
  <button data-testid={testID} onClick={onPress}>
    {label}
    {children}
  </button>
);

export const buttonMock = { Button: Press };
export const chipMock = { Chip: Press };
export const iconButtonMock = { IconButton: Press };
export const pressableScaleMock = { PressableScale: Press };
export const pressableRowMock = { PressableRow: Press };
