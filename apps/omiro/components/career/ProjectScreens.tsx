import type { CareerProject } from '@hominem/rpc/types';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ActionSheetIOS, Alert } from 'react-native';

import { useAppTheme } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Chip } from '~/components/ui/chip';
import { ControlRow } from '~/components/ui/control-row';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { Column } from '~/components/ui/layout';
import {
  AppScreen,
  ChoiceRow,
  GroupRow,
  HeaderAction,
  Hero,
  InputRow,
  RowGroup,
} from '~/components/ui/screen-kit';
import { usePullToRefresh } from '~/hooks/use-pull-to-refresh';
import {
  useCareerEngagements,
  useCareerProject,
  useCareerProjects,
  useDeleteCareerProject,
  useSaveCareerProject,
} from '~/services/career/use-career-work';
import {
  CAREER_PROJECTS_ROUTE,
  getCareerEditorRoute,
  getCareerProjectRoute,
  getCareerWorkRoute,
} from '~/services/navigation/routes';

import {
  formatPeriod,
  labelOf,
  orNull,
  parseTechnologies,
  PROJECT_STATUSES,
  projectSubtitle,
  toWebAddress,
} from './career-format';
import { EditorScreen, LinkRow, PeriodRows, Prose, useDraft, WithRecord } from './career-kit';
import { CareerList } from './CareerList';

export function ProjectListScreen() {
  const router = useRouter();
  return (
    <CareerList
      add={{
        label: 'Add project',
        onPress: () => router.push(getCareerEditorRoute('project')),
        testID: 'career-project-add',
      }}
      empty={{ icon: 'folder', title: 'No projects yet' }}
      query={useCareerProjects()}
      renderRow={(project) => (
        <GroupRow
          accessibilityLabel={[
            project.title,
            projectSubtitle(project),
            labelOf(PROJECT_STATUSES, project.status),
          ]
            .filter(Boolean)
            .join(', ')}
          onPress={() => router.push(getCareerProjectRoute(project.id))}
          subtitle={projectSubtitle(project)}
          testID={`career-project-${project.id}`}
          title={project.title}
          trailing={
            <AppText tone="mutedForeground" variant="subhead">
              {labelOf(PROJECT_STATUSES, project.status)}
            </AppText>
          }
          trailingIcon="chevron"
        />
      )}
      testID="career-project-list"
      unavailable="Projects unavailable"
    />
  );
}

function ProjectDetail({
  project,
  refetch,
}: {
  project: CareerProject;
  refetch: () => Promise<unknown>;
}) {
  const router = useRouter();
  const save = useSaveCareerProject();
  const { onRefresh, refreshing } = usePullToRefresh(refetch);
  const { description, engagements, githubUrl, liveUrl, technologies } = project;
  return (
    <AppScreen onRefresh={onRefresh} refreshing={refreshing} testID="career-project-detail">
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction
              icon="pencil"
              label="Edit project"
              onPress={() => router.push(getCareerEditorRoute('project', project.id))}
              testID="career-project-edit"
            />
          ),
        }}
      />
      <Hero
        overline={formatPeriod(project) || 'Project'}
        sub={project.organization ?? undefined}
        value={project.title}
      />
      <RowGroup>
        <ChoiceRow
          label="Status"
          onChange={(status) =>
            save.mutate(
              { data: { status }, id: project.id },
              { onError: (error) => Alert.alert('Status not saved', error.message) },
            )
          }
          options={PROJECT_STATUSES}
          testID="career-project-status"
          value={(save.isPending ? save.variables.data.status : undefined) ?? project.status}
        />
      </RowGroup>
      <Prose>{[project.shortDescription, description].filter(Boolean).join('\n\n')}</Prose>
      {technologies.length > 0 ? (
        <Column gap={8} paddingHorizontal={6} row wrap>
          {technologies.map((technology) => (
            <Chip key={technology} label={technology} />
          ))}
        </Column>
      ) : null}
      <RowGroup title="Work">
        {engagements.map((engagement) => (
          <GroupRow
            key={engagement.id}
            onPress={() => router.push(getCareerWorkRoute(engagement.id))}
            subtitle={engagement.company}
            testID={`career-project-work-${engagement.id}`}
            title={engagement.title}
            trailingIcon="chevron"
          />
        ))}
      </RowGroup>
      <RowGroup title="Links">
        {liveUrl ? <LinkRow label="Live" testID="career-project-live" url={liveUrl} /> : null}
        {githubUrl ? (
          <LinkRow label="GitHub" testID="career-project-github" url={githubUrl} />
        ) : null}
      </RowGroup>
    </AppScreen>
  );
}

export function ProjectDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useCareerProject(id);
  return (
    <WithRecord missing="Project unavailable" query={query}>
      {(project) => <ProjectDetail project={project} refetch={query.refetch} />}
    </WithRecord>
  );
}

interface LinkedWork {
  company: string;
  id: string;
  title: string;
}

/** The roles a project belongs to. The rest are offered in a system sheet. */
function WorkLinks({
  onChange,
  value,
}: {
  onChange: (next: LinkedWork[]) => void;
  value: LinkedWork[];
}) {
  const { mutedForeground } = useAppTheme().colors;
  const engagements = useCareerEngagements();

  async function choose() {
    let loaded = engagements.data ? engagements : await engagements.fetchNextPage();
    while (loaded.hasNextPage && !loaded.isError) {
      loaded = await loaded.fetchNextPage();
    }
    if (!loaded.data) {
      Alert.alert('Work unavailable');
      return;
    }
    const options = loaded.data.filter(({ id }) => !value.some((linked) => linked.id === id));
    if (options.length === 0) {
      Alert.alert('No other roles');
      return;
    }
    ActionSheetIOS.showActionSheetWithOptions(
      {
        cancelButtonIndex: options.length,
        options: [...options.map(({ company, title }) => `${title}, ${company}`), 'Cancel'],
        title: 'Link work',
      },
      (index) => {
        const chosen = options[index];
        if (chosen) {
          onChange([...value, { company: chosen.company, id: chosen.id, title: chosen.title }]);
        }
      },
    );
  }

  return (
    <RowGroup title="Work">
      {value.map(({ company, id, title }) => (
        <ControlRow
          key={id}
          subtitle={company}
          testID={`career-project-linked-${id}`}
          title={title}
        >
          <IconButton
            accessibilityLabel={`Unlink ${title}`}
            onPress={() => onChange(value.filter((linked) => linked.id !== id))}
            size="md"
            testID={`career-project-unlink-${id}`}
            variant="plain"
          >
            <AppIcon name="xmark" size={16} tintColor={mutedForeground} />
          </IconButton>
        </ControlRow>
      ))}
      <GroupRow
        leading="plus"
        onPress={() => {
          void choose();
        }}
        testID="career-project-link-work"
        title="Link work"
      />
    </RowGroup>
  );
}

function ProjectEditor({ project }: { project?: CareerProject }) {
  const save = useSaveCareerProject();
  const remove = useDeleteCareerProject();
  const { dirty, draft, merge, set } = useDraft<{
    description: string;
    endDate: string | null;
    githubUrl: string;
    liveUrl: string;
    organization: string;
    shortDescription: string;
    startDate: string | null;
    status: NonNullable<CareerProject['status']>;
    technologies: string;
    title: string;
    work: LinkedWork[];
  }>({
    description: project?.description ?? '',
    endDate: project?.endDate ?? null,
    githubUrl: project?.githubUrl ?? '',
    liveUrl: project?.liveUrl ?? '',
    organization: project?.organization ?? '',
    shortDescription: project?.shortDescription ?? '',
    startDate: project?.startDate ?? null,
    status: project?.status ?? 'BACKLOG',
    technologies: project?.technologies.join(', ') ?? '',
    title: project?.title ?? '',
    work: project?.engagements ?? [],
  });
  const title = draft.title.trim();

  return (
    <EditorScreen
      dirty={dirty}
      input={
        title
          ? {
              data: {
                description: orNull(draft.description),
                endDate: draft.endDate,
                engagementIds: draft.work.map(({ id }) => id),
                githubUrl: toWebAddress(draft.githubUrl),
                liveUrl: toWebAddress(draft.liveUrl),
                organization: orNull(draft.organization),
                shortDescription: orNull(draft.shortDescription),
                startDate: draft.startDate,
                status: draft.status,
                technologies: parseTechnologies(draft.technologies),
                title,
              },
              id: project?.id,
            }
          : null
      }
      remove={
        project && {
          dismissTo: CAREER_PROJECTS_ROUTE,
          id: project.id,
          label: 'Delete project',
          write: remove,
        }
      }
      save={save}
      testID="career-project-editor"
      title={project ? 'Edit project' : 'New project'}
    >
      <RowGroup>
        <InputRow
          label="Title"
          onChangeText={(next) => set('title', next)}
          testID="career-project-title"
          value={draft.title}
        />
        <InputRow
          label="Company"
          onChangeText={(next) => set('organization', next)}
          placeholder="Optional"
          testID="career-project-organization"
          value={draft.organization}
        />
        <InputRow
          label="Summary"
          onChangeText={(next) => set('shortDescription', next)}
          placeholder="One line"
          testID="career-project-summary"
          value={draft.shortDescription}
        />
        <ChoiceRow
          label="Status"
          onChange={(next) => set('status', next)}
          options={PROJECT_STATUSES}
          testID="career-project-editor-status"
          value={draft.status}
        />
      </RowGroup>
      <RowGroup>
        <PeriodRows
          endDate={draft.endDate}
          onChange={merge}
          startDate={draft.startDate}
          testID="career-project"
        />
      </RowGroup>
      <RowGroup>
        <InputRow
          multiline
          onChangeText={(next) => set('description', next)}
          placeholder="What you made"
          scrollEnabled={false}
          testID="career-project-description"
          value={draft.description}
        />
      </RowGroup>
      <WorkLinks onChange={(next) => set('work', next)} value={draft.work} />
      <RowGroup>
        <InputRow
          autoCapitalize="none"
          autoCorrect={false}
          label="Tools"
          onChangeText={(next) => set('technologies', next)}
          placeholder="Swift, React"
          testID="career-project-technologies"
          value={draft.technologies}
        />
        <InputRow
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          label="Live"
          onChangeText={(next) => set('liveUrl', next)}
          placeholder="Link"
          testID="career-project-live-url"
          value={draft.liveUrl}
        />
        <InputRow
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          label="GitHub"
          onChangeText={(next) => set('githubUrl', next)}
          placeholder="Link"
          testID="career-project-github-url"
          value={draft.githubUrl}
        />
      </RowGroup>
    </EditorScreen>
  );
}

export function ProjectEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const query = useCareerProject(id);
  return id ? (
    <WithRecord missing="Project unavailable" query={query}>
      {(project) => <ProjectEditor project={project} />}
    </WithRecord>
  ) : (
    <ProjectEditor />
  );
}
