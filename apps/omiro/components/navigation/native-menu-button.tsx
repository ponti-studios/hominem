import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';

import { setSideDrawerOpen } from './side-drawer-store';

export function NativeMenuButton({ testID }: { testID: string }) {
  return (
    <IconButton
      accessibilityLabel="Open menu"
      onPress={() => setSideDrawerOpen(true)}
      testID={testID}
      variant="plain"
    >
      <AppIcon name="line.3.horizontal" size={22} />
    </IconButton>
  );
}
