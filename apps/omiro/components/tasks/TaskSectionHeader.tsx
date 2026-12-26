import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Row } from '~/components/ui/layout';

interface TaskSectionHeaderProps {
  title: string;
  detail?: string;
}

export function TaskSectionHeader({ title, detail }: TaskSectionHeaderProps) {
  const styles = useStyles(() => ({
    detail: { fontWeight: '600' },
  }));
  return (
    <Row justify="space-between" paddingHorizontal={4} paddingTop={10}>
      <AppText variant="overline" tone="mutedForeground">
        {title}
      </AppText>
      {detail ? (
        <AppText variant="footnote" tone="mutedForeground" style={styles.detail}>
          {detail}
        </AppText>
      ) : null}
    </Row>
  );
}
