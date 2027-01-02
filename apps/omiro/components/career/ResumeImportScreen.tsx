import * as Haptics from 'expo-haptics';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';

import { confirmRemoval } from '~/components/places/prompts';
import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import { ControlRow } from '~/components/ui/control-row';
import { EmptyState } from '~/components/ui/EmptyState';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { Column } from '~/components/ui/layout';
import { PressableRow } from '~/components/ui/pressable-row';
import {
  AppScreen,
  HeaderAction,
  Hero,
  Notice,
  RowGroup,
  ScreenStatus,
} from '~/components/ui/screen-kit';
import { ShimmerProgressBar } from '~/components/ui/shimmer-progress-bar';
import { usePullToRefresh } from '~/hooks/use-pull-to-refresh';
import type { ResumeDocument } from '~/services/career/applications-schema';
import { pickDocument } from '~/services/career/pick-document';
import type { ResumeDiff } from '~/services/career/resume-analysis';
import {
  resumeFailure,
  useApplyResumeImport,
  useDeleteResumeDocument,
  useResumeAnalysis,
  useResumeDocuments,
  useResumeJob,
  useStartResumeImport,
} from '~/services/career/use-resume-import';

import { formatMoment } from './application-format';
import { changeGroups, formatFileSize, type ResumeChange } from './resume-changes';

function ChangeRow({
  change,
  disabled,
  onToggle,
  selected,
}: {
  change: ResumeChange;
  disabled: boolean;
  onToggle: () => void;
  selected: boolean;
}) {
  const { primary, tertiary } = useAppTheme().colors;
  const styles = useStyles(() => ({ old: { textDecorationLine: 'line-through' } }));
  return (
    <PressableRow
      accessibilityLabel={[change.label, change.value, change.old && `was ${change.old}`]
        .filter(Boolean)
        .join(', ')}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
      align="center"
      disabled={disabled}
      gap={12}
      minHeight={52}
      onPress={onToggle}
      paddingHorizontal={14}
      paddingVertical={10}
      row
      testID={`resume-change-${change.id}`}
    >
      <Column fill gap={2} minWidth={0}>
        {change.label ? (
          <AppText tone="mutedForeground" variant="footnote">
            {change.label}
          </AppText>
        ) : null}
        <AppText>{change.value}</AppText>
        {change.old ? (
          <AppText style={styles.old} tone="mutedForeground" variant="footnote">
            {change.old}
          </AppText>
        ) : null}
      </Column>
      <AppIcon
        name={selected ? 'checkmark.circle' : 'circle'}
        size={22}
        tintColor={selected ? primary : tertiary}
      />
    </PressableRow>
  );
}

function Review({
  diff,
  jobId,
  onDiscard,
}: {
  diff: ResumeDiff;
  jobId: string;
  onDiscard: () => void;
}) {
  const router = useRouter();
  const { mutedForeground } = useAppTheme().colors;
  const apply = useApplyResumeImport();
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const groups = changeGroups(diff);
  const chosen = groups
    .flatMap((group) => group.changes)
    .filter((change) => !skipped.has(change.id));

  const toggle = (id: string) => {
    const next = new Set(skipped);
    if (!next.delete(id)) {
      next.add(id);
    }
    setSkipped(next);
  };

  if (groups.length === 0) {
    return (
      <EmptyState
        action={{ label: 'Done', onPress: onDiscard }}
        icon="checkmark.circle"
        title="Nothing new"
      />
    );
  }

  const save = async () => {
    try {
      // Applying forgets the job, which takes this view down before its own callbacks could run.
      await apply.mutateAsync({
        jobId,
        listKeys: chosen.flatMap((change) => (change.kind === 'list' ? change.id : [])),
        scalarKeys: chosen.flatMap((change) => (change.kind === 'scalar' ? change.id : [])),
      });
    } catch {
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };

  return (
    <AppScreen testID="resume-review">
      <Stack.Screen
        options={{
          headerRight: () =>
            apply.isPending ? (
              <ActivityIndicator color={mutedForeground} />
            ) : (
              <HeaderAction
                icon="xmark"
                label="Discard"
                onPress={() =>
                  confirmRemoval('Discard these changes?', onDiscard, { action: 'Discard' })
                }
                testID="resume-discard"
              />
            ),
        }}
      />
      <Hero
        muted={chosen.length === 0}
        overline="Update profile"
        testID="resume-change-count"
        value={chosen.length === 1 ? '1 change' : `${chosen.length} changes`}
      />
      {apply.error ? <Notice>{apply.error.message}</Notice> : null}
      <Button
        disabled={chosen.length === 0}
        label="Apply"
        loading={apply.isPending}
        onPress={() => {
          void save();
        }}
        size="lg"
        testID="resume-apply"
      />
      {groups.map(({ changes, title }) => (
        <RowGroup key={title} title={title}>
          {changes.map((change) => (
            <ChangeRow
              change={change}
              disabled={apply.isPending}
              key={change.id}
              onToggle={() => toggle(change.id)}
              selected={!skipped.has(change.id)}
            />
          ))}
        </RowGroup>
      ))}
    </AppScreen>
  );
}

function Analysis({ jobId, onDiscard }: { jobId: string; onDiscard: () => void }) {
  const { data, isError, refetch } = useResumeAnalysis(jobId);
  if (data?.diff) {
    return <Review diff={data.diff} jobId={jobId} onDiscard={onDiscard} />;
  }
  if (data?.error) {
    return (
      <EmptyState
        action={{ label: 'Start over', onPress: onDiscard }}
        description={data.errorMessage ?? data.label}
        icon="exclamationmark.triangle.fill"
        title="Could not read it"
      />
    );
  }
  const percent = data?.percent ?? 0;
  return (
    <AppScreen testID="resume-analysis">
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction
              icon="xmark"
              label="Cancel"
              onPress={onDiscard}
              testID="resume-analysis-cancel"
            />
          ),
        }}
      />
      {isError ? (
        <ScreenStatus
          error
          onRetry={() => {
            void refetch();
          }}
          title="Connection lost"
        />
      ) : (
        <>
          <Hero overline="Résumé" sub={data?.label} value="Reading" />
          <View
            accessibilityLabel="Progress"
            accessibilityRole="progressbar"
            accessibilityValue={{ max: 100, min: 0, now: percent }}
            accessible
          >
            <ShimmerProgressBar progress={percent / 100} />
          </View>
        </>
      )}
    </AppScreen>
  );
}

function DocumentRow({ document, onRead }: { document: ResumeDocument; onRead?: () => void }) {
  const { mutedForeground } = useAppTheme().colors;
  const remove = useDeleteResumeDocument();
  return (
    <ControlRow
      hint="Reads this résumé"
      onPress={onRead}
      subtitle={[
        document.lastModified ? formatMoment(document.lastModified) : null,
        formatFileSize(document.size),
      ]
        .filter(Boolean)
        .join(' · ')}
      testID={`resume-document-${document.id}`}
      title={document.displayName}
    >
      <IconButton
        accessibilityLabel={`Delete ${document.displayName}`}
        disabled={remove.isPending}
        onPress={() =>
          confirmRemoval(
            'Delete this résumé?',
            () =>
              remove.mutate(document.id, {
                onError: () => Alert.alert('Could not delete this résumé'),
              }),
            { action: 'Delete' },
          )
        }
        size="md"
        testID={`resume-document-delete-${document.id}`}
        variant="plain"
      >
        <AppIcon name="trash" size={18} tintColor={mutedForeground} />
      </IconButton>
    </ControlRow>
  );
}

function ChooseResume() {
  const router = useRouter();
  const { data: documents = [], isError, isPending, refetch } = useResumeDocuments();
  const start = useStartResumeImport();
  const pull = usePullToRefresh(refetch);
  const [problem, setProblem] = useState<string | null>(null);

  const read = async (choose: () => Promise<Parameters<typeof start.mutateAsync>[0] | null>) => {
    setProblem(null);
    try {
      const source = await choose();
      if (source && (await start.mutateAsync(source)) === null) {
        router.back();
      }
    } catch (error) {
      setProblem(error instanceof Error ? resumeFailure(error) : 'Could not read this résumé');
    }
  };

  return (
    <AppScreen {...pull} testID="resume-import">
      {problem ? <Notice>{problem}</Notice> : null}
      <Button
        label="Choose PDF"
        loading={start.isPending}
        onPress={() => {
          void read(() => pickDocument('resume'));
        }}
        size="lg"
        testID="resume-choose"
      />
      {isPending || isError ? (
        <ScreenStatus
          error={isError}
          onRetry={() => {
            void refetch();
          }}
          title="Résumés unavailable"
        />
      ) : (
        <RowGroup testID="resume-documents" title={documents.length > 0 ? 'Uploaded' : undefined}>
          {documents.map((document) => (
            <DocumentRow
              document={document}
              key={document.id}
              onRead={
                start.isPending
                  ? undefined
                  : () => {
                      void read(async () => ({ fileId: document.id }));
                    }
              }
            />
          ))}
        </RowGroup>
      )}
    </AppScreen>
  );
}

export function ResumeImportScreen() {
  const { clearJob, jobId } = useResumeJob();
  return jobId ? <Analysis jobId={jobId} onDiscard={clearJob} /> : <ChooseResume />;
}
