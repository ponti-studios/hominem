import { setSideDrawerOpen } from '~/components/navigation/side-drawer-store';
import { useAppTheme } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { PageHeader } from '~/components/ui/page-header';

// A tab's page header, with the button that opens the side drawer.
export function RootHeader({ eyebrow, title }: { eyebrow: string; title: string }) {
  const { foreground } = useAppTheme().colors;
  return (
    <PageHeader
      eyebrow={eyebrow}
      leading={
        <IconButton
          accessibilityLabel="Menu"
          onPress={() => setSideDrawerOpen(true)}
          size="md"
          testID="menu-button"
          variant="bordered"
        >
          <AppIcon name="line.3.horizontal" size={18} tintColor={foreground} />
        </IconButton>
      }
      title={title}
    />
  );
}
