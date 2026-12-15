import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import { useHealthAppointments } from '~/services/health/use-health-appointments';
import { useHealthSymptoms } from '~/services/health/use-health-symptoms';
import {
  HEALTH_APPOINTMENTS_ROUTE,
  HEALTH_HOSPITALS_ROUTE,
  HEALTH_KITCHEN_ROUTE,
  HEALTH_LEARN_ROUTE,
  HEALTH_SYMPTOMS_ROUTE,
  HEALTH_TOOLS_ROUTE,
} from '~/services/navigation/routes';

import { formatVisitDate, isLegacyVisit, isUpcomingVisit } from './health-tools';
import {
  HealthCard,
  HealthCopy,
  HealthItemTitle,
  HealthLinkCard,
  HealthNotice,
  HealthScreen,
  HealthSection,
} from './health-ui';

function Stat({ label, testID, value }: { label: string; testID: string; value: number }) {
  const styles = useStyles((theme) => ({
    card: { alignItems: 'center', flex: 1, gap: 2, paddingHorizontal: 8 },
    value: { ...theme.textVariants.title2, color: theme.colors.primaryText },
    label: {
      ...theme.textVariants.caption2,
      color: theme.colors.mutedForeground,
      textAlign: 'center',
    },
  }));
  return (
    <HealthCard style={styles.card} testID={testID}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </HealthCard>
  );
}

export function HealthDashboardScreen() {
  const router = useRouter();
  const symptomsQuery = useHealthSymptoms();
  const appointmentsQuery = useHealthAppointments();
  const symptoms = symptomsQuery.data ?? [];
  const appointments = appointmentsQuery.data ?? [];
  const styles = useStyles((theme) => ({
    stats: { flexDirection: 'row', gap: 10 },
  }));

  const loading =
    (symptomsQuery.isPending && !symptomsQuery.isError) ||
    (appointmentsQuery.isPending && !appointmentsQuery.isError);
  const failed = symptomsQuery.isError || appointmentsQuery.isError;
  const activeSymptoms = symptoms.filter((symptom) => !symptom.resolvedAt);
  const upcoming = appointments
    .filter(isUpcomingVisit)
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));

  const refreshAll = () => {
    void Promise.all([symptomsQuery.refetch(), appointmentsQuery.refetch()]);
  };

  return (
    <HealthScreen
      onRefresh={refreshAll}
      refreshing={symptomsQuery.isRefetching || appointmentsQuery.isRefetching}
      testID="health-screen"
    >
      <HealthCopy>Your health tools and recent activity.</HealthCopy>

      {failed ? (
        <HealthNotice tone="error">
          Private health records could not open. Pull down to try again.
        </HealthNotice>
      ) : null}

      {loading ? (
        <HealthCopy>Opening your private health records…</HealthCopy>
      ) : (
        <View style={styles.stats}>
          <Stat label="Active symptoms" testID="health-stat-active" value={activeSymptoms.length} />
          <Stat label="Appointments" testID="health-stat-upcoming" value={upcoming.length} />
          <Stat
            label="Resolved"
            testID="health-stat-resolved"
            value={symptoms.length - activeSymptoms.length}
          />
        </View>
      )}

      <HealthCard>
        <HealthItemTitle>What do you need today?</HealthItemTitle>
        <Button
          label="Health information"
          onPress={() => router.push(HEALTH_LEARN_ROUTE)}
          testID="health-open-learn"
        />
        <Button
          label="Track a symptom"
          onPress={() => router.push(HEALTH_SYMPTOMS_ROUTE)}
          testID="health-open-symptoms"
          variant="secondary"
        />
      </HealthCard>

      <HealthSection title="Upcoming appointments">
        {upcoming.length === 0 ? (
          <HealthCard>
            <HealthCopy>No upcoming appointments.</HealthCopy>
            <Button
              label="Add a visit"
              onPress={() => router.push(HEALTH_APPOINTMENTS_ROUTE)}
              testID="health-open-appointments"
              variant="secondary"
            />
          </HealthCard>
        ) : (
          <>
            {upcoming.slice(0, 3).map((appointment) => (
              <HealthCard key={appointment.id}>
                <View>
                  <HealthItemTitle>{appointment.doctorName}</HealthItemTitle>
                  <HealthCopy>
                    {appointment.specialty ? `${appointment.specialty} · ` : ''}
                    {formatVisitDate(appointment.date, appointment.time)}
                  </HealthCopy>
                  {isLegacyVisit(appointment.date) ? (
                    <HealthCopy>
                      Imported from an earlier version; this was not a booking.
                    </HealthCopy>
                  ) : null}
                </View>
              </HealthCard>
            ))}
            <Button
              label="All appointments"
              onPress={() => router.push(HEALTH_APPOINTMENTS_ROUTE)}
              testID="health-open-appointments"
              variant="ghost"
            />
          </>
        )}
      </HealthSection>

      <HealthSection title="Tools">
        <HealthLinkCard
          description="Stock, meal logging, and meal history"
          icon="fork.knife"
          onPress={() => router.push(HEALTH_KITCHEN_ROUTE)}
          testID="health-open-kitchen"
          title="Kitchen"
        />
        <HealthLinkCard
          description="Find care in Apple Maps"
          icon="cross.case"
          onPress={() => router.push(HEALTH_HOSPITALS_ROUTE)}
          testID="health-open-hospitals"
          title="Hospitals"
        />
        <HealthLinkCard
          description="Plan medication supply and compare costs"
          icon="pills"
          onPress={() => router.push(HEALTH_TOOLS_ROUTE)}
          testID="health-open-tools"
          title="Medication and Medicare"
        />
      </HealthSection>
    </HealthScreen>
  );
}
