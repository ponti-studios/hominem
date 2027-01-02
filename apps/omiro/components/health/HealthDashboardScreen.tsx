import type { HealthAppointment, HealthSymptom } from '@hominem/rpc/types';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';

import { ActionMenu } from '~/components/ui/action-menu';
import { AppText } from '~/components/ui/app-text';
import {
  Badge,
  RowGroup,
  HeaderAction,
  Hero,
  Notice,
  GroupRow,
  AppScreen,
} from '~/components/ui/screen-kit';
import { useHealthAppointments } from '~/services/health/use-health-appointments';
import { useHealthKitchen } from '~/services/health/use-health-kitchen';
import { useHealthSymptoms } from '~/services/health/use-health-symptoms';
import {
  useAutoHealthKitSync,
  useHealthKitStatus,
  useHealthWeights,
} from '~/services/health/use-healthkit';
import {
  getHealthSymptomRoute,
  HEALTH_BODY_ROUTE,
  HEALTH_KITCHEN_ROUTE,
  HEALTH_MEDICATION_ROUTE,
  HEALTH_NEW_APPOINTMENT_ROUTE,
  HEALTH_SYMPTOMS_ROUTE,
} from '~/services/navigation/routes';

import {
  formatKg,
  isUpcomingVisit,
  painTone,
  sinceLabel,
  visitHeadline,
  weightSummary,
} from './health-tools';

function nextVisit(appointments: HealthAppointment[]) {
  return appointments
    .filter(isUpcomingVisit)
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`))[0];
}

function isDashboardLoading(
  symptomsQuery: ReturnType<typeof useHealthSymptoms>,
  appointmentsQuery: ReturnType<typeof useHealthAppointments>,
) {
  const symptomsLoading = symptomsQuery.isPending && !symptomsQuery.isError;
  const appointmentsLoading = appointmentsQuery.isPending && !appointmentsQuery.isError;
  return symptomsLoading || appointmentsLoading;
}

function AddMenu({
  visible,
  onClose,
  router,
}: {
  visible: boolean;
  onClose: () => void;
  router: ReturnType<typeof useRouter>;
}) {
  return (
    <ActionMenu
      onClose={onClose}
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
      visible={visible}
    />
  );
}

function DashboardHero({
  loading,
  next,
}: {
  loading: boolean;
  next: HealthAppointment | undefined;
}) {
  const value = loading ? '…' : next ? visitHeadline(next.date, next.time) : 'None booked';
  return (
    <Hero
      muted={!next}
      overline="Next visit"
      sub={next ? [next.doctorName, next.specialty].filter(Boolean).join(' · ') : undefined}
      value={value}
    />
  );
}

function SymptomRow({
  router,
  symptom,
}: {
  router: ReturnType<typeof useRouter>;
  symptom: HealthSymptom;
}) {
  const tone = painTone(symptom.painLevel);
  return (
    <GroupRow
      onPress={() => router.push(getHealthSymptomRoute(symptom.id))}
      subtitle={sinceLabel(symptom.createdAt)}
      testID={`health-symptom-row-${symptom.id}`}
      title={symptom.name}
      trailing={tone ? <Badge tone={tone}>{symptom.painLevel}</Badge> : null}
      trailingIcon="chevron"
    />
  );
}

function SymptomsGroup({
  active,
  resolvedCount,
  router,
  symptoms,
}: {
  active: HealthSymptom[];
  resolvedCount: number;
  router: ReturnType<typeof useRouter>;
  symptoms: HealthSymptom[];
}) {
  const allLabel = active.length > 3 ? 'All symptoms' : 'Resolved';
  const allCount = active.length > 3 ? symptoms.length : resolvedCount;
  const showAll = resolvedCount > 0 || active.length > 3;
  return (
    <RowGroup title="Symptoms">
      {active.slice(0, 3).map((symptom) => (
        <SymptomRow key={symptom.id} router={router} symptom={symptom} />
      ))}
      {active.length === 0 ? (
        <GroupRow
          leading="plus"
          onPress={() => router.push(HEALTH_SYMPTOMS_ROUTE)}
          testID="health-open-symptoms"
          title="Track a symptom"
          trailingIcon="chevron"
        />
      ) : null}
      {showAll ? (
        <GroupRow
          muted
          onPress={() => router.push(HEALTH_SYMPTOMS_ROUTE)}
          testID="health-open-symptoms-all"
          title={allLabel}
          trailing={<Badge tone="good">{allCount}</Badge>}
          trailingIcon="chevron"
        />
      ) : null}
    </RowGroup>
  );
}

function ToolsGroup({
  router,
  stockCount,
  weight,
}: {
  router: ReturnType<typeof useRouter>;
  stockCount: number;
  weight: ReturnType<typeof weightSummary>;
}) {
  return (
    <RowGroup title="Tools">
      <GroupRow
        leading="fork.knife"
        onPress={() => router.push(HEALTH_KITCHEN_ROUTE)}
        testID="health-open-kitchen"
        title="Kitchen"
        trailing={stockCount > 0 ? <Badge tone="good">{stockCount}</Badge> : undefined}
        trailingIcon="chevron"
      />
      <GroupRow
        leading="figure.run"
        onPress={() => router.push(HEALTH_BODY_ROUTE)}
        testID="health-open-body"
        title="Body"
        trailing={
          weight ? (
            <AppText variant="subhead" tone="mutedForeground">
              {formatKg(weight.kg)}
            </AppText>
          ) : undefined
        }
        trailingIcon="chevron"
      />
      <GroupRow
        leading="pills"
        onPress={() => router.push(HEALTH_MEDICATION_ROUTE)}
        testID="health-open-medication"
        title="Medication"
        trailingIcon="chevron"
      />
    </RowGroup>
  );
}

export function HealthDashboardScreen() {
  const router = useRouter();
  const [addOpen, setAddOpen] = useState(false);
  const symptomsQuery = useHealthSymptoms();
  const appointmentsQuery = useHealthAppointments();
  const kitchenQuery = useHealthKitchen();
  const healthKitStatus = useHealthKitStatus();
  const weightsQuery = useHealthWeights();
  useAutoHealthKitSync(healthKitStatus.data);
  const weight = weightSummary(weightsQuery.data ?? []);
  const symptoms = symptomsQuery.data ?? [];
  const appointments = appointmentsQuery.data ?? [];

  const loading = isDashboardLoading(symptomsQuery, appointmentsQuery);
  const failed = symptomsQuery.isError || appointmentsQuery.isError;
  const active = symptoms.filter((symptom) => !symptom.resolvedAt);
  const resolvedCount = symptoms.length - active.length;
  const next = nextVisit(appointments);
  const stockCount = kitchenQuery.data?.stock.length ?? 0;

  const refreshAll = () => {
    void Promise.all([symptomsQuery.refetch(), appointmentsQuery.refetch()]);
  };

  return (
    <AppScreen
      onRefresh={refreshAll}
      refreshing={symptomsQuery.isRefetching || appointmentsQuery.isRefetching}
      testID="health-screen"
    >
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction label="Add" onPress={() => setAddOpen(true)} testID="health-add" />
          ),
        }}
      />
      <AddMenu onClose={() => setAddOpen(false)} router={router} visible={addOpen} />

      {failed ? <Notice>Couldn’t open your records. Pull down to retry.</Notice> : null}

      <DashboardHero loading={loading} next={next} />
      {!loading && !next ? (
        <RowGroup>
          <GroupRow
            leading="calendar.badge.plus"
            onPress={() => router.push(HEALTH_NEW_APPOINTMENT_ROUTE)}
            testID="health-open-appointments"
            title="Add a visit"
            trailingIcon="chevron"
          />
        </RowGroup>
      ) : null}

      <SymptomsGroup
        active={active}
        resolvedCount={resolvedCount}
        router={router}
        symptoms={symptoms}
      />
      <ToolsGroup router={router} stockCount={stockCount} weight={weight} />
    </AppScreen>
  );
}
