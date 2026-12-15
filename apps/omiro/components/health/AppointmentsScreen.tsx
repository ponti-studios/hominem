import { useRouter } from 'expo-router';
import { Alert, View } from 'react-native';

import { Button } from '~/components/ui/button';
import type { HealthAppointment } from '~/services/health/health-types';
import {
  useHealthAppointments,
  useRemoveHealthAppointment,
} from '~/services/health/use-health-appointments';
import { HEALTH_NEW_APPOINTMENT_ROUTE } from '~/services/navigation/routes';

import { formatVisitDate, isLegacyVisit, isUpcomingVisit, slugify } from './health-tools';
import {
  HealthCard,
  HealthCopy,
  HealthItemTitle,
  HealthNotice,
  HealthScreen,
  HealthSection,
} from './health-ui';

function AppointmentCard({
  appointment,
  onRemove,
  showStatus = false,
}: {
  appointment: HealthAppointment;
  onRemove?: () => void;
  showStatus?: boolean;
}) {
  return (
    <HealthCard testID={`health-appointment-${slugify(appointment.doctorName)}`}>
      <View>
        <HealthItemTitle>{appointment.doctorName}</HealthItemTitle>
        {appointment.specialty ? <HealthCopy>{appointment.specialty}</HealthCopy> : null}
        <HealthCopy>{formatVisitDate(appointment.date, appointment.time)}</HealthCopy>
        {isLegacyVisit(appointment.date) ? (
          <HealthCopy>Imported from an earlier version; this was not a booking.</HealthCopy>
        ) : null}
        {appointment.location ? <HealthCopy>{appointment.location}</HealthCopy> : null}
        {showStatus ? (
          <HealthCopy>{appointment.status === 'cancelled' ? 'Removed' : 'Completed'}</HealthCopy>
        ) : null}
      </View>
      {onRemove ? (
        <Button
          label="Remove visit"
          onPress={onRemove}
          testID={`health-appointment-remove-${slugify(appointment.doctorName)}`}
          variant="ghost"
        />
      ) : null}
    </HealthCard>
  );
}

export function AppointmentsScreen() {
  const router = useRouter();
  const {
    data: appointments = [],
    isPending,
    isRefetching,
    isError,
    refetch,
  } = useHealthAppointments();
  const removeAppointment = useRemoveHealthAppointment();

  const upcoming = appointments
    .filter(isUpcomingVisit)
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
  const past = appointments.filter((appointment) => !isUpcomingVisit(appointment));

  const confirmRemove = (appointment: HealthAppointment) => {
    Alert.alert(
      'Remove this visit?',
      'This only changes your record in Health. Contact your provider to change the appointment.',
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            void removeAppointment.mutateAsync(appointment.id).catch((error: unknown) => {
              Alert.alert(
                'Couldn’t cancel',
                error instanceof Error && error.message
                  ? error.message
                  : 'Your appointment was not changed. Try again.',
              );
            });
          },
        },
      ],
    );
  };

  return (
    <HealthScreen
      onRefresh={() => {
        void refetch();
      }}
      refreshing={isRefetching}
      testID="health-appointments-screen"
    >
      <HealthCopy>Keep track of visits you’ve arranged.</HealthCopy>
      <Button
        label="Add a visit"
        onPress={() => router.push(HEALTH_NEW_APPOINTMENT_ROUTE)}
        testID="health-appointment-new"
      />

      {isError ? (
        <HealthNotice tone="error">
          Appointments could not open. Pull down to try again.
        </HealthNotice>
      ) : null}

      {isPending ? <HealthCopy>Loading private records…</HealthCopy> : null}

      <HealthSection title="Upcoming">
        {!isPending && upcoming.length === 0 ? (
          <HealthCopy>No upcoming visits. Add one you’ve arranged.</HealthCopy>
        ) : null}
        {upcoming.map((appointment) => (
          <AppointmentCard
            appointment={appointment}
            key={appointment.id}
            onRemove={() => confirmRemove(appointment)}
          />
        ))}
      </HealthSection>

      {past.length > 0 ? (
        <HealthSection title="Past">
          {past.map((appointment) => (
            <AppointmentCard appointment={appointment} key={appointment.id} showStatus />
          ))}
        </HealthSection>
      ) : null}
    </HealthScreen>
  );
}
