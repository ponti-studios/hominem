import * as Linking from 'expo-linking';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { confirmRemoval } from '~/components/places/prompts';
import { useStyles } from '~/components/theme';
import { ActionMenu } from '~/components/ui/action-menu';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import { ControlRow } from '~/components/ui/control-row';
import type { IconName } from '~/components/ui/icon';
import { Row } from '~/components/ui/layout';
import { AppScreen, GroupRow, HeaderAction, Hero, RowGroup } from '~/components/ui/screen-kit';
import { usePullToRefresh } from '~/hooks/use-pull-to-refresh';
import type {
  Application,
  ApplicationOffer,
  ApplicationStatus,
} from '~/services/career/applications-schema';
import { useApplicationFiles } from '~/services/career/use-application-files';
import { useApplicationNotes } from '~/services/career/use-application-notes';
import { useDeleteApplication, useUpdateApplication } from '~/services/career/use-applications';
import { getCareerApplicationRoute } from '~/services/navigation/routes';

import {
  formatDay,
  formatMoment,
  formatPay,
  formatPayRange,
  linkHost,
  nextStep,
  parseLink,
  STATUS_LABELS,
  timelineOf,
} from './application-format';
import { ApplicationFiles } from './ApplicationFiles';
import { ApplicationGate } from './ApplicationGate';
import { ApplicationNotes } from './ApplicationNotes';
import { chooseStatus } from './StatusPill';

function StatusActions({ application }: { application: Application }) {
  const update = useUpdateApplication(application.id);
  const styles = useStyles(() => ({ button: { alignSelf: 'auto', flex: 1 } }));
  const next = nextStep(application.status);
  const change = (status: ApplicationStatus) =>
    update.mutate({ status }, { onError: () => Alert.alert('Could not change the status') });
  return (
    <Row gap={8}>
      {next ? (
        <Button
          label={next.label}
          loading={update.isPending}
          onPress={() => change(next.status)}
          style={styles.button}
          testID="application-next"
        />
      ) : null}
      <Button
        disabled={update.isPending}
        label={next ? 'Other' : 'Change status'}
        onPress={() => chooseStatus(application.status, change)}
        style={styles.button}
        testID="application-status"
        variant="secondary"
      />
    </Row>
  );
}

function PayRow({ label, value }: { label: string; value: string }) {
  return (
    <GroupRow
      accessibilityLabel={`${label}, ${value}`}
      title={label}
      trailing={<AppText variant="numeric">{value}</AppText>}
    />
  );
}

function Details({ application, onEdit }: { application: Application; onEdit: () => void }) {
  const range = formatPayRange(application);
  const link = parseLink(application.jobPostingUrl ?? '');
  const facts: { icon: IconName; label: string; value: string | null }[] = [
    {
      icon: 'calendar',
      label: 'Applied',
      value: application.appliedAt && formatDay(application.appliedAt),
    },
    { icon: 'mappin.and.ellipse', label: 'Location', value: application.location },
    { icon: 'tray', label: 'Source', value: application.source },
    { icon: 'person.2', label: 'Referred by', value: application.referredBy },
  ];
  const rows = facts.flatMap(({ icon, label, value }) =>
    value ? (
      <GroupRow
        accessibilityLabel={`${label}, ${value}`}
        key={label}
        leading={icon}
        onPress={onEdit}
        testID={`application-${label.toLowerCase().replace(' ', '-')}`}
        title={value}
      />
    ) : (
      []
    ),
  );
  return (
    <RowGroup testID="application-details">
      {rows}
      {application.salaryExpectation === null ? null : (
        <PayRow
          label="Expected"
          value={formatPay(application.salaryExpectation, application.salaryCurrency)}
        />
      )}
      {range ? <PayRow label="Posted pay" value={range} /> : null}
      {link ? (
        <GroupRow
          accessibilityLabel="Job posting"
          leading="globe"
          onPress={() => {
            void Linking.openURL(link).catch(() => Alert.alert('Could not open this link'));
          }}
          testID="application-link"
          title={linkHost(link) ?? 'Job posting'}
          trailingIcon="external"
        />
      ) : null}
      {rows.length === 0 && !link && !range && application.salaryExpectation === null ? (
        <GroupRow
          leading="plus"
          onPress={onEdit}
          testID="application-add-details"
          title="Add details"
        />
      ) : null}
    </RowGroup>
  );
}

const DECISIONS: Record<ApplicationOffer['decision'], string> = {
  PENDING: 'Pending',
  NEGOTIATING: 'Negotiating',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
};

function Offer({ offer }: { offer: ApplicationOffer }) {
  const amounts: [string, number | null][] = [
    ['Total', offer.totalComp],
    ['Base', offer.baseSalary],
    ['Bonus', offer.bonus],
    ['Signing bonus', offer.signingBonus],
  ];
  return (
    <RowGroup
      testID={`application-offer-${offer.id}`}
      title={`Offer · ${DECISIONS[offer.decision]}`}
    >
      {amounts.flatMap(([label, amount]) =>
        amount === null ? (
          []
        ) : (
          <PayRow key={label} label={label} value={formatPay(amount, offer.currency)} />
        ),
      )}
      {offer.equity ? <ControlRow subtitle={offer.equity} title="Equity" /> : null}
    </RowGroup>
  );
}

function Timeline({ stages }: { stages: Application['stages'] }) {
  return (
    <RowGroup testID="application-timeline" title={stages.length > 0 ? 'Timeline' : undefined}>
      {timelineOf(stages).map((stage) => {
        const dates = [stage.enteredAt, stage.exitedAt]
          .flatMap((date) => (date ? formatMoment(date) : []))
          .join(' – ');
        return (
          <ControlRow
            key={stage.id}
            subtitle={[dates, stage.notes].filter(Boolean).join('\n') || undefined}
            title={stage.stage}
          />
        );
      })}
    </RowGroup>
  );
}

function ApplicationContent({
  application,
  refetch,
}: {
  application: Application;
  refetch: () => Promise<unknown>;
}) {
  const router = useRouter();
  const deleteApplication = useDeleteApplication(application.id);
  const notes = useApplicationNotes(application.id);
  const files = useApplicationFiles(application.id);
  const pull = usePullToRefresh(refetch, notes.refetch, files.refetch);
  const [menuOpen, setMenuOpen] = useState(false);
  const { currentStage, id, resumeUrl, status, title } = application;
  const label = STATUS_LABELS[status];
  const edit = () => router.push(getCareerApplicationRoute(id, 'edit'));

  return (
    <AppScreen {...pull} testID="application-screen">
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction
              icon="ellipsis"
              label="Application options"
              onPress={() => setMenuOpen(true)}
              testID="application-menu"
            />
          ),
          title: application.company,
        }}
      />
      <ActionMenu
        onClose={() => setMenuOpen(false)}
        sections={[
          {
            items: [
              { icon: 'pencil', key: 'edit', label: 'Edit', onPress: edit },
              {
                destructive: true,
                icon: 'trash',
                key: 'delete',
                label: 'Delete',
                onPress: () =>
                  confirmRemoval(
                    'Delete this application?',
                    () =>
                      deleteApplication.mutate(undefined, {
                        onError: () => Alert.alert('Could not delete this application'),
                        onSuccess: () => router.back(),
                      }),
                    { action: 'Delete', message: 'Its notes and files go too.' },
                  ),
              },
            ],
            key: 'actions',
          },
        ]}
        testID="application-menu-list"
        visible={menuOpen}
      />
      <Hero
        overline={title}
        sub={currentStage && currentStage !== label ? currentStage : undefined}
        testID="application-hero"
        value={label}
      />
      <StatusActions application={application} />
      <Details application={application} onEdit={edit} />
      {application.offers.map((offer) => (
        <Offer key={offer.id} offer={offer} />
      ))}
      <RowGroup>
        <GroupRow
          leading="doc.text"
          onPress={() => router.push(getCareerApplicationRoute(id, 'resume'))}
          testID="application-resume"
          title="Tailored résumé"
          trailing={
            resumeUrl ? null : (
              <AppText tone="mutedForeground" variant="subhead">
                Create
              </AppText>
            )
          }
          trailingIcon="chevron"
        />
      </RowGroup>
      <ApplicationNotes id={id} summary={application.notes} />
      <ApplicationFiles id={id} />
      <Timeline stages={application.stages} />
    </AppScreen>
  );
}

export function ApplicationScreen() {
  return (
    <ApplicationGate>
      {(application, refetch) => (
        <ApplicationContent application={application} key={application.id} refetch={refetch} />
      )}
    </ApplicationGate>
  );
}
