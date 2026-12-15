import { Stack, useRouter } from 'expo-router';
import { useRef } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';

import { useStyles } from '~/components/theme';
import type { HealthAppointment } from '~/services/health/health-types';
import {
  useHealthAppointments,
  useRemoveHealthAppointment,
} from '~/services/health/use-health-appointments';
import { HEALTH_NEW_APPOINTMENT_ROUTE } from '~/services/navigation/routes';

import {
  formatVisitDate,
  isLegacyVisit,
  isUpcomingVisit,
  slugify,
  visitDateBlock,
} from './health-tools';
import { HealthGroup, HealthHeaderAction, HealthNotice, HealthScreen } from './health-ui';

function VisitRow({
  appointment,
  onRemove,
  past = false,
}: {
  appointment: HealthAppointment;
  onRemove?: () => void;
  past?: boolean;
}) {
  const swipeRef = useRef<SwipeableMethods>(null);
  const block = visitDateBlock(appointment.date);
  const styles = useStyles((theme) => ({
    row: {
      alignItems: 'center',
      backgroundColor: theme.colors.card,
      flexDirection: 'row',
      gap: 12,
      minHeight: 62,
      opacity: past ? 0.7 : 1,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    date: { alignItems: 'center', width: 44 },
    weekday: { ...theme.textVariants.overline, color: theme.colors.tertiary },
    day: {
      ...theme.textVariants.title2,
      color: theme.colors.foreground,
      fontVariant: ['tabular-nums'],
    },
    text: { flex: 1, gap: 1, minWidth: 0 },
    title: { ...theme.textVariants.body, color: theme.colors.foreground },
    meta: { ...theme.textVariants.footnote, color: theme.colors.mutedForeground },
    remove: {
      alignItems: 'center',
      backgroundColor: theme.colors.destructive,
      justifyContent: 'center',
      width: 88,
    },
    removeLabel: { ...theme.textVariants.chip, color: theme.colors.destructiveForeground },
  }));
  const meta = [
    appointment.specialty,
    isLegacyVisit(appointment.date)
      ? appointment.date
      : formatVisitDate(appointment.date, appointment.time).split(' · ')[1],
    appointment.location,
  ]
    .filter(Boolean)
    .join(' · ');
  const slug = slugify(appointment.doctorName);
  const row = (
    <View style={styles.row} testID={`health-appointment-${slug}`}>
      {block ? (
        <View style={styles.date}>
          <Text style={styles.weekday}>{block.weekday.toUpperCase()}</Text>
          <Text style={styles.day}>{block.day}</Text>
        </View>
      ) : null}
      <View style={styles.text}>
        <Text numberOfLines={1} style={styles.title}>
          {appointment.doctorName}
        </Text>
        {meta ? (
          <Text numberOfLines={1} style={styles.meta}>
            {meta}
          </Text>
        ) : null}
      </View>
    </View>
  );
  if (!onRemove) {
    return row;
  }
  return (
    <ReanimatedSwipeable
      friction={2}
      overshootRight={false}
      ref={swipeRef}
      renderRightActions={() => (
        <Pressable
          accessibilityLabel={`Remove visit with ${appointment.doctorName}`}
          accessibilityRole="button"
          onPress={() => {
            swipeRef.current?.close();
            onRemove();
          }}
          style={styles.remove}
          testID={`health-appointment-remove-${slug}`}
        >
          <Text style={styles.removeLabel}>Remove</Text>
        </Pressable>
      )}
      rightThreshold={40}
    >
      {row}
    </ReanimatedSwipeable>
  );
}

export function AppointmentsScreen() {
  const router = useRouter();
  const { data: appointments = [], isRefetching, isError, refetch } = useHealthAppointments();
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
      <Stack.Screen
        options={{
          headerRight: () => (
            <HealthHeaderAction
              label="Add a visit"
              onPress={() => router.push(HEALTH_NEW_APPOINTMENT_ROUTE)}
              testID="health-appointment-new"
            />
          ),
        }}
      />
      {isError ? <HealthNotice>Couldn’t open visits. Pull down to retry.</HealthNotice> : null}

      <HealthGroup title={upcoming.length > 0 ? 'Upcoming' : undefined}>
        {upcoming.map((appointment) => (
          <VisitRow
            appointment={appointment}
            key={appointment.id}
            onRemove={() => confirmRemove(appointment)}
          />
        ))}
      </HealthGroup>

      <HealthGroup title={past.length > 0 ? 'Past' : undefined}>
        {past.map((appointment) => (
          <VisitRow appointment={appointment} key={appointment.id} past />
        ))}
      </HealthGroup>
    </HealthScreen>
  );
}
