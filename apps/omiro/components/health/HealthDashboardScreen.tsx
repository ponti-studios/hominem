import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';

import { ActionMenu } from '~/components/ui/action-menu';
import { useHealthAppointments } from '~/services/health/use-health-appointments';
import { useHealthKitchen } from '~/services/health/use-health-kitchen';
import { useHealthSymptoms } from '~/services/health/use-health-symptoms';
import {
  getHealthSymptomRoute,
  HEALTH_KITCHEN_ROUTE,
  HEALTH_MEDICATION_ROUTE,
  HEALTH_NEW_APPOINTMENT_ROUTE,
  HEALTH_SYMPTOMS_ROUTE,
} from '~/services/navigation/routes';

import { isUpcomingVisit, painTone, sinceLabel, visitHeadline } from './health-tools';
import {
  HealthBadge,
  HealthGroup,
  HealthHeaderAction,
  HealthHero,
  HealthNotice,
  HealthRow,
  HealthScreen,
  openExternalUrl,
} from './health-ui';

export function HealthDashboardScreen() {
  const router = useRouter();
  const [addOpen, setAddOpen] = useState(false);
  const symptomsQuery = useHealthSymptoms();
  const appointmentsQuery = useHealthAppointments();
  const kitchenQuery = useHealthKitchen();
  const symptoms = symptomsQuery.data ?? [];
  const appointments = appointmentsQuery.data ?? [];

  const loading =
    (symptomsQuery.isPending && !symptomsQuery.isError) ||
    (appointmentsQuery.isPending && !appointmentsQuery.isError);
  const failed = symptomsQuery.isError || appointmentsQuery.isError;
  const active = symptoms.filter((symptom) => !symptom.resolvedAt);
  const resolvedCount = symptoms.length - active.length;
  const next = appointments
    .filter(isUpcomingVisit)
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`))[0];
  const stockCount = kitchenQuery.data?.stock.length ?? 0;

  const refreshAll = () => {
    void Promise.all([symptomsQuery.refetch(), appointmentsQuery.refetch()]);
  };

  return (
    <HealthScreen
      onRefresh={refreshAll}
      refreshing={symptomsQuery.isRefetching || appointmentsQuery.isRefetching}
      testID="health-screen"
    >
      <Stack.Screen
        options={{
          headerRight: () => (
            <HealthHeaderAction label="Add" onPress={() => setAddOpen(true)} testID="health-add" />
          ),
        }}
      />
      <ActionMenu
        onClose={() => setAddOpen(false)}
        sections={[
          {
            key: 'add',
            items: [
              {
                key: 'symptom',
                label: 'Track a symptom',
                icon: 'waveform.path.ecg',
                onPress: () => router.push(HEALTH_SYMPTOMS_ROUTE),
              },
              {
                key: 'visit',
                label: 'Add a visit',
                icon: 'calendar.badge.plus',
                onPress: () => router.push(HEALTH_NEW_APPOINTMENT_ROUTE),
              },
            ],
          },
        ]}
        testID="health-add-menu"
        visible={addOpen}
      />

      {failed ? <HealthNotice>Couldn’t open your records. Pull down to retry.</HealthNotice> : null}

      <HealthHero
        muted={!next}
        overline="Next visit"
        sub={next ? [next.doctorName, next.specialty].filter(Boolean).join(' · ') : undefined}
        value={loading ? '…' : next ? visitHeadline(next.date, next.time) : 'None booked'}
      />
      {!loading && !next ? (
        <HealthGroup>
          <HealthRow
            leading="calendar.badge.plus"
            onPress={() => router.push(HEALTH_NEW_APPOINTMENT_ROUTE)}
            testID="health-open-appointments"
            title="Add a visit"
            trailingIcon="chevron"
          />
        </HealthGroup>
      ) : null}

      <HealthGroup title="Symptoms">
        {active.slice(0, 3).map((symptom) => {
          const tone = painTone(symptom.painLevel);
          return (
            <HealthRow
              key={symptom.id}
              onPress={() => router.push(getHealthSymptomRoute(symptom.id))}
              subtitle={sinceLabel(symptom.createdAt)}
              testID={`health-symptom-row-${symptom.id}`}
              title={symptom.name}
              trailing={tone ? <HealthBadge tone={tone}>{symptom.painLevel}</HealthBadge> : null}
              trailingIcon="chevron"
            />
          );
        })}
        {active.length === 0 ? (
          <HealthRow
            leading="plus"
            onPress={() => router.push(HEALTH_SYMPTOMS_ROUTE)}
            testID="health-open-symptoms"
            title="Track a symptom"
            trailingIcon="chevron"
          />
        ) : null}
        {resolvedCount > 0 || active.length > 3 ? (
          <HealthRow
            muted
            onPress={() => router.push(HEALTH_SYMPTOMS_ROUTE)}
            testID="health-open-symptoms-all"
            title={active.length > 3 ? 'All symptoms' : 'Resolved'}
            trailing={
              <HealthBadge tone="good">
                {active.length > 3 ? symptoms.length : resolvedCount}
              </HealthBadge>
            }
            trailingIcon="chevron"
          />
        ) : null}
      </HealthGroup>

      <HealthGroup title="Tools">
        <HealthRow
          leading="fork.knife"
          onPress={() => router.push(HEALTH_KITCHEN_ROUTE)}
          testID="health-open-kitchen"
          title="Kitchen"
          trailing={
            stockCount > 0 ? <HealthBadge tone="good">{stockCount}</HealthBadge> : undefined
          }
          trailingIcon="chevron"
        />
        <HealthRow
          leading="pills"
          onPress={() => router.push(HEALTH_MEDICATION_ROUTE)}
          testID="health-open-medication"
          title="Medication"
          trailingIcon="chevron"
        />
        <HealthRow
          leading="cross.case"
          onPress={() =>
            openExternalUrl(
              'https://maps.apple.com/?q=hospitals',
              'Couldn’t open Apple Maps',
              'Open Apple Maps and search for hospitals.',
            )
          }
          subtitle="In an emergency, call your local number"
          testID="health-open-hospitals"
          title="Hospitals"
          trailingIcon="external"
        />
        <HealthRow
          leading="info.circle"
          onPress={() =>
            openExternalUrl(
              'https://www.nhs.uk/symptoms/',
              'Couldn’t open the NHS guide',
              'Visit nhs.uk/symptoms in your browser.',
            )
          }
          testID="health-open-info"
          title="Health information"
          trailingIcon="external"
        />
        <HealthRow
          leading="building.columns"
          onPress={() =>
            openExternalUrl(
              'https://www.medicare.gov/plan-compare/',
              'Couldn’t open Medicare',
              'Visit medicare.gov to compare plans.',
            )
          }
          testID="health-open-medicare"
          title="Medicare plans"
          trailingIcon="external"
        />
      </HealthGroup>
    </HealthScreen>
  );
}
