import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';

import { useAppTheme } from '~/components/theme';
import {
  AppScreen,
  ChoiceRow,
  DateRow,
  HeaderAction,
  InputRow,
  Notice,
  RowGroup,
} from '~/components/ui/screen-kit';
import {
  type Application,
  APPLICATION_STATUSES,
  type ApplicationStatus,
} from '~/services/career/applications-schema';
import { useCreateApplication, useUpdateApplication } from '~/services/career/use-applications';
import { getCareerApplicationRoute } from '~/services/navigation/routes';

import { dayToLocal, parseLink, parsePay, STATUS_LABELS, toDay } from './application-format';
import { ApplicationGate } from './ApplicationGate';

interface Draft {
  appliedAt: Date | null;
  company: string;
  expected: string;
  link: string;
  location: string;
  posting: string;
  source: string;
  title: string;
}

const emptyDraft = (): Draft => ({
  appliedAt: new Date(),
  company: '',
  expected: '',
  link: '',
  location: '',
  posting: '',
  source: '',
  title: '',
});

const draftOf = (application: Application): Draft => ({
  appliedAt: application.appliedAt ? dayToLocal(application.appliedAt) : null,
  company: application.company,
  expected: application.salaryExpectation?.toString() ?? '',
  link: application.jobPostingUrl ?? '',
  location: application.location ?? '',
  posting: application.postingText ?? '',
  source: application.source ?? '',
  title: application.title,
});

const STATUS_OPTIONS = APPLICATION_STATUSES.map((value) => ({
  label: STATUS_LABELS[value],
  value,
}));

/** What to send, or the one thing that has to be put right first. */
function readDraft(draft: Draft, wishlist: boolean) {
  const company = draft.company.trim();
  // A wishlist entry can be just a company; the API needs a title, so it takes the same name.
  const title = draft.title.trim() || (wishlist ? company : '');
  const jobPostingUrl = parseLink(draft.link);
  const salaryExpectation = parsePay(draft.expected);
  if (!company) {
    return { problem: 'Add a company' };
  }
  if (!title) {
    return { problem: 'Add a role' };
  }
  if (jobPostingUrl === undefined) {
    return { problem: 'Check the link' };
  }
  if (salaryExpectation === undefined) {
    return { problem: 'Check the expected pay' };
  }
  return {
    input: {
      appliedAt: draft.appliedAt ? toDay(draft.appliedAt) : null,
      company,
      jobPostingUrl,
      location: draft.location.trim() || null,
      postingText: draft.posting.trim() || null,
      salaryExpectation,
      source: draft.source.trim() || null,
      title,
    },
  };
}

type ApplicationInput = NonNullable<ReturnType<typeof readDraft>['input']>;

function ApplicationForm({
  busy,
  initial,
  onSubmit,
  status,
  onStatusChange,
}: {
  busy: boolean;
  initial: () => Draft;
  onStatusChange?: (status: ApplicationStatus) => void;
  onSubmit: (input: ApplicationInput) => void;
  status: ApplicationStatus;
}) {
  const { mutedForeground } = useAppTheme().colors;
  const [draft, setDraft] = useState(initial);
  const [today] = useState(() => new Date());
  const [problem, setProblem] = useState<string | null>(null);
  const wishlist = status === 'WISHLIST';
  // A new wishlist entry has not been applied to, so it gets no date.
  const dated = !(wishlist && onStatusChange);

  const set = (changes: Partial<Draft>) => {
    setDraft({ ...draft, ...changes });
    setProblem(null);
  };
  const save = () => {
    const { input, problem: found } = readDraft(
      dated ? draft : { ...draft, appliedAt: null },
      wishlist,
    );
    if (input) {
      onSubmit(input);
      return;
    }
    setProblem(found);
  };

  return (
    <AppScreen editor testID="application-form">
      <Stack.Screen
        options={{
          headerRight: () =>
            busy ? (
              <ActivityIndicator color={mutedForeground} />
            ) : (
              <HeaderAction
                icon="checkmark"
                label="Save"
                onPress={save}
                testID="application-save"
              />
            ),
        }}
      />
      {problem ? <Notice>{problem}</Notice> : null}
      <RowGroup>
        <InputRow
          autoCapitalize="words"
          label="Company"
          onChangeText={(company) => set({ company })}
          testID="application-company-input"
          value={draft.company}
        />
        <InputRow
          autoCapitalize="words"
          label="Role"
          onChangeText={(title) => set({ title })}
          placeholder={wishlist ? 'Optional' : undefined}
          testID="application-title-input"
          value={draft.title}
        />
        <InputRow
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          label="Link"
          onChangeText={(link) => set({ link })}
          testID="application-link-input"
          textContentType="URL"
          value={draft.link}
        />
      </RowGroup>
      <RowGroup>
        {onStatusChange ? (
          <ChoiceRow
            label="Status"
            onChange={onStatusChange}
            options={STATUS_OPTIONS}
            testID="application-status-input"
            value={status}
          />
        ) : null}
        {dated ? (
          <DateRow
            label="Applied"
            maximumDate={today}
            onChange={(appliedAt) => set({ appliedAt })}
            testID="application-applied-input"
            value={draft.appliedAt}
          />
        ) : null}
      </RowGroup>
      <RowGroup>
        <InputRow
          autoCapitalize="words"
          label="Location"
          onChangeText={(location) => set({ location })}
          testID="application-location-input"
          value={draft.location}
        />
        <InputRow
          keyboardType="numbers-and-punctuation"
          label="Expected"
          onChangeText={(expected) => set({ expected })}
          placeholder="Per year"
          testID="application-expected-input"
          value={draft.expected}
        />
        <InputRow
          autoCapitalize="words"
          label="Source"
          onChangeText={(source) => set({ source })}
          placeholder="Job board or person"
          testID="application-source-input"
          value={draft.source}
        />
      </RowGroup>
      <RowGroup title="Job posting">
        <InputRow
          multiline
          onChangeText={(posting) => set({ posting })}
          placeholder="Paste the text"
          scrollEnabled={false}
          testID="application-posting-input"
          value={draft.posting}
        />
      </RowGroup>
    </AppScreen>
  );
}

const showFailure = (error: Error) => Alert.alert('Could not save', error.message);

export function NewApplicationScreen() {
  const router = useRouter();
  const create = useCreateApplication();
  const [status, setStatus] = useState<ApplicationStatus>('APPLIED');
  return (
    <ApplicationForm
      busy={create.isPending}
      initial={emptyDraft}
      onStatusChange={setStatus}
      onSubmit={(input) =>
        create.mutate(
          { ...input, status },
          {
            onError: showFailure,
            onSuccess: ({ application, existed }) => {
              router.replace(getCareerApplicationRoute(application.id));
              if (existed) {
                Alert.alert('You already saved this job');
              }
            },
          },
        )
      }
      status={status}
    />
  );
}

function EditApplication({ application }: { application: Application }) {
  const router = useRouter();
  const update = useUpdateApplication(application.id);
  return (
    <ApplicationForm
      busy={update.isPending}
      initial={() => draftOf(application)}
      onSubmit={(input) =>
        update.mutate(input, { onError: showFailure, onSuccess: () => router.back() })
      }
      status={application.status}
    />
  );
}

export function EditApplicationScreen() {
  return (
    <ApplicationGate>
      {(application) => <EditApplication application={application} key={application.id} />}
    </ApplicationGate>
  );
}
