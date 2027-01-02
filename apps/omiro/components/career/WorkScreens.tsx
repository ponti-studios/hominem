import type { CareerEngagement } from '@hominem/rpc/types';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Switch } from 'react-native';

import { phoneUrl } from '~/components/places/places-format';
import { useStyles } from '~/components/theme';
import { ControlRow } from '~/components/ui/control-row';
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
  useCareerEngagement,
  useCareerEngagements,
  useDeleteCareerEngagement,
  useSaveCareerEngagement,
} from '~/services/career/use-career-work';
import {
  CAREER_WORK_ROUTE,
  getCareerEditorRoute,
  getCareerWorkRoute,
} from '~/services/navigation/routes';

import {
  centsToInput,
  ENGAGEMENT_KINDS,
  experienceLabel,
  formatPay,
  formatPeriod,
  inputToCents,
  labelOf,
  orNull,
  toWebAddress,
} from './career-format';
import {
  EditorScreen,
  FactRow,
  LinkRow,
  PeriodRows,
  Prose,
  useDraft,
  WithRecord,
} from './career-kit';
import { CareerList } from './CareerList';

export function WorkListScreen() {
  const router = useRouter();
  const query = useCareerEngagements();
  const [today] = useState(() => new Date());
  const experience = query.data && !query.hasNextPage ? experienceLabel(query.data, today) : null;
  return (
    <CareerList
      add={{
        label: 'Add role',
        onPress: () => router.push(getCareerEditorRoute('work')),
        testID: 'career-work-add',
      }}
      empty={{ icon: 'briefcase', title: 'No roles yet' }}
      header={
        experience ? (
          <Hero overline="Experience" testID="career-experience" value={experience} />
        ) : undefined
      }
      query={query}
      renderRow={(engagement) => (
        <GroupRow
          onPress={() => router.push(getCareerWorkRoute(engagement.id))}
          subtitle={[engagement.company, formatPeriod(engagement)].filter(Boolean).join(' · ')}
          testID={`career-work-${engagement.id}`}
          title={engagement.title}
          trailingIcon="chevron"
        />
      )}
      testID="career-work-list"
      unavailable="Work unavailable"
    />
  );
}

function WorkDetail({
  engagement,
  refetch,
}: {
  engagement: CareerEngagement;
  refetch: () => Promise<unknown>;
}) {
  const router = useRouter();
  const { onRefresh, refreshing } = usePullToRefresh(refetch);
  const pay = formatPay(engagement);
  const { address, contactName, contactPhone, location, source, url } = engagement;
  return (
    <AppScreen onRefresh={onRefresh} refreshing={refreshing} testID="career-work-detail">
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction
              icon="pencil"
              label="Edit role"
              onPress={() => router.push(getCareerEditorRoute('work', engagement.id))}
              testID="career-work-edit"
            />
          ),
        }}
      />
      <Hero
        overline={formatPeriod(engagement) || 'Role'}
        sub={engagement.company}
        value={engagement.title}
      />
      <Prose>{engagement.description}</Prose>
      <RowGroup>
        <FactRow label="Type" value={labelOf(ENGAGEMENT_KINDS, engagement.kind) ?? 'Other'} />
        {location ? <FactRow label="Location" value={location} /> : null}
        {pay ? <FactRow label="Salary" numeric testID="career-work-pay" value={pay} /> : null}
        {source ? <FactRow label="Source" value={source} /> : null}
        {url ? <LinkRow label="Website" testID="career-work-url" url={url} /> : null}
      </RowGroup>
      {contactName || contactPhone || address ? (
        <RowGroup title="Contact">
          {contactName ? <FactRow label="Name" value={contactName} /> : null}
          {contactPhone ? (
            <LinkRow label={contactPhone} testID="career-work-call" url={phoneUrl(contactPhone)} />
          ) : null}
          {address ? <FactRow label="Address" value={address} /> : null}
        </RowGroup>
      ) : null}
      <Prose title="Why I left">{engagement.reasonForLeaving}</Prose>
    </AppScreen>
  );
}

export function WorkDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useCareerEngagement(id);
  return (
    <WithRecord missing="Role unavailable" query={query}>
      {(engagement) => <WorkDetail engagement={engagement} refetch={query.refetch} />}
    </WithRecord>
  );
}

const CURRENCIES = ['USD', 'GBP', 'EUR', 'CAD', 'AUD'];

function currencyOptions(current: string) {
  return [...new Set([current, ...CURRENCIES])].map((code) => ({ label: code, value: code }));
}

function WorkEditor({ engagement }: { engagement?: CareerEngagement }) {
  const save = useSaveCareerEngagement();
  const remove = useDeleteCareerEngagement();
  const styles = useStyles(() => ({ toggle: { alignSelf: 'center' } }));
  const { dirty, draft, merge, set } = useDraft({
    address: engagement?.address ?? '',
    company: engagement?.company ?? '',
    contactName: engagement?.contactName ?? '',
    contactPhone: engagement?.contactPhone ?? '',
    currency: engagement?.currency ?? 'USD',
    description: engagement?.description ?? '',
    endDate: engagement?.endDate ?? null,
    isCurrent: engagement?.isCurrent ?? false,
    kind: engagement?.kind ?? 'EMPLOYMENT',
    location: engagement?.location ?? '',
    reasonForLeaving: engagement?.reasonForLeaving ?? '',
    salaryHigh: centsToInput(engagement?.salaryHigh ?? null),
    salaryLow: centsToInput(engagement?.salaryLow ?? null),
    source: engagement?.source ?? '',
    startDate: engagement?.startDate ?? null,
    title: engagement?.title ?? '',
    url: engagement?.url ?? '',
  });
  const [more, setMore] = useState(false);
  const title = draft.title.trim();
  const company = draft.company.trim();

  return (
    <EditorScreen
      dirty={dirty}
      input={
        title && company
          ? {
              data: {
                address: orNull(draft.address),
                company,
                contactName: orNull(draft.contactName),
                contactPhone: orNull(draft.contactPhone),
                currency: draft.currency,
                description: orNull(draft.description),
                endDate: draft.isCurrent ? null : draft.endDate,
                isCurrent: draft.isCurrent,
                kind: draft.kind,
                location: orNull(draft.location),
                reasonForLeaving: orNull(draft.reasonForLeaving),
                salaryHigh: inputToCents(draft.salaryHigh),
                salaryLow: inputToCents(draft.salaryLow),
                source: orNull(draft.source),
                startDate: draft.startDate,
                title,
                url: toWebAddress(draft.url),
              },
              id: engagement?.id,
            }
          : null
      }
      remove={
        engagement && {
          dismissTo: CAREER_WORK_ROUTE,
          id: engagement.id,
          label: 'Delete role',
          write: remove,
        }
      }
      save={save}
      testID="career-work-editor"
      title={engagement ? 'Edit role' : 'New role'}
    >
      <RowGroup>
        <InputRow
          label="Title"
          onChangeText={(next) => set('title', next)}
          testID="career-work-title"
          value={draft.title}
        />
        <InputRow
          label="Company"
          onChangeText={(next) => set('company', next)}
          testID="career-work-company"
          value={draft.company}
        />
        <InputRow
          label="Location"
          onChangeText={(next) => set('location', next)}
          placeholder="Optional"
          testID="career-work-location"
          value={draft.location}
        />
        <ChoiceRow
          label="Type"
          onChange={(next) => set('kind', next)}
          options={ENGAGEMENT_KINDS}
          testID="career-work-kind"
          value={draft.kind}
        />
      </RowGroup>
      <RowGroup>
        <ControlRow title="Current">
          <Switch
            accessibilityLabel="Current role"
            onValueChange={(next) => set('isCurrent', next)}
            style={styles.toggle}
            testID="career-work-current"
            value={draft.isCurrent}
          />
        </ControlRow>
        <PeriodRows
          endDate={draft.endDate}
          onChange={merge}
          ongoing={draft.isCurrent}
          startDate={draft.startDate}
          testID="career-work"
        />
      </RowGroup>
      <RowGroup>
        <InputRow
          multiline
          onChangeText={(next) => set('description', next)}
          placeholder="What you did"
          scrollEnabled={false}
          testID="career-work-description"
          value={draft.description}
        />
      </RowGroup>
      {more ? (
        <>
          <RowGroup title="Salary">
            <InputRow
              keyboardType="decimal-pad"
              label="From"
              onChangeText={(next) => set('salaryLow', next)}
              placeholder="Per year"
              testID="career-work-salary-low"
              value={draft.salaryLow}
            />
            <InputRow
              keyboardType="decimal-pad"
              label="To"
              onChangeText={(next) => set('salaryHigh', next)}
              placeholder="Per year"
              testID="career-work-salary-high"
              value={draft.salaryHigh}
            />
            <ChoiceRow
              label="Currency"
              onChange={(next) => set('currency', next)}
              options={currencyOptions(draft.currency)}
              testID="career-work-currency"
              value={draft.currency}
            />
          </RowGroup>
          <RowGroup title="Contact">
            <InputRow
              label="Name"
              onChangeText={(next) => set('contactName', next)}
              testID="career-work-contact-name"
              value={draft.contactName}
            />
            <InputRow
              keyboardType="phone-pad"
              label="Phone"
              onChangeText={(next) => set('contactPhone', next)}
              testID="career-work-contact-phone"
              value={draft.contactPhone}
            />
            <InputRow
              label="Address"
              onChangeText={(next) => set('address', next)}
              testID="career-work-address"
              value={draft.address}
            />
          </RowGroup>
          <RowGroup>
            <InputRow
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              label="Website"
              onChangeText={(next) => set('url', next)}
              testID="career-work-website"
              value={draft.url}
            />
            <InputRow
              label="Source"
              onChangeText={(next) => set('source', next)}
              testID="career-work-source"
              value={draft.source}
            />
            {draft.isCurrent ? null : (
              <InputRow
                label="Why I left"
                multiline
                onChangeText={(next) => set('reasonForLeaving', next)}
                scrollEnabled={false}
                testID="career-work-reason"
                value={draft.reasonForLeaving}
              />
            )}
          </RowGroup>
        </>
      ) : (
        <RowGroup>
          <GroupRow
            onPress={() => setMore(true)}
            testID="career-work-more"
            title="More"
            trailingIcon="chevron"
          />
        </RowGroup>
      )}
    </EditorScreen>
  );
}

export function WorkEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const query = useCareerEngagement(id);
  return id ? (
    <WithRecord missing="Role unavailable" query={query}>
      {(engagement) => <WorkEditor engagement={engagement} />}
    </WithRecord>
  ) : (
    <WorkEditor />
  );
}
