import DateTimePicker from '@expo/ui/community/datetime-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import { Chip } from '~/components/ui/chip';
import { FadeScrollRow } from '~/components/ui/fade-scroll-row';
import { useCreateHealthAppointment } from '~/services/health/use-health-appointments';

import { defaultVisitTime, toVisitDateTime, visitQuickTimes } from './health-tools';
import { HealthGroup, HealthInputRow, HealthLabel, HealthScreen } from './health-ui';

export function NewAppointmentScreen() {
  const router = useRouter();
  const createAppointment = useCreateHealthAppointment();
  const [doctorName, setDoctorName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [location, setLocation] = useState('');
  const [visitDate, setVisitDate] = useState(() => defaultVisitTime());
  const [quick, setQuick] = useState<string | null>(null);
  const styles = useStyles(() => ({
    pickers: { alignItems: 'center', flexDirection: 'row', gap: 12, padding: 12 },
  }));
  const saving = createAppointment.isPending;
  const trimmedName = doctorName.trim();
  const quickTimes = visitQuickTimes();

  const save = async () => {
    if (!trimmedName || saving) {
      return;
    }
    const { date, time } = toVisitDateTime(visitDate);
    try {
      await createAppointment.mutateAsync({
        doctorName: trimmedName,
        specialty: specialty.trim(),
        location: location.trim(),
        date,
        time,
      });
      router.back();
    } catch (error) {
      Alert.alert(
        'Couldn’t save',
        error instanceof Error && error.message ? error.message : 'Try again.',
      );
    }
  };

  return (
    <HealthScreen testID="health-new-appointment-screen">
      <HealthGroup>
        <HealthInputRow
          label="Clinician"
          placeholder="Name or practice"
          onChangeText={setDoctorName}
          testID="health-appointment-doctor-input"
          value={doctorName}
        />
        <HealthInputRow
          label="Specialty"
          onChangeText={setSpecialty}
          placeholder="Optional"
          testID="health-appointment-specialty-input"
          value={specialty}
        />
        <HealthInputRow
          label="Location"
          onChangeText={setLocation}
          placeholder="Optional"
          testID="health-appointment-location-input"
          value={location}
        />
      </HealthGroup>

      <HealthLabel>When</HealthLabel>
      <FadeScrollRow>
        {quickTimes.map((option) => (
          <Chip
            key={option.key}
            label={option.label}
            onPress={() => {
              setVisitDate(option.value);
              setQuick(option.key);
            }}
            testID={`health-appointment-quick-${option.key}`}
            tone={quick === option.key ? 'selected' : 'card'}
          />
        ))}
      </FadeScrollRow>
      <HealthGroup>
        <View style={styles.pickers}>
          <DateTimePicker
            display="compact"
            mode="date"
            onValueChange={(_, date) => {
              if (date) {
                setVisitDate(date);
                setQuick(null);
              }
            }}
            testID="health-appointment-date-picker"
            value={visitDate}
          />
          <DateTimePicker
            display="compact"
            mode="time"
            onValueChange={(_, date) => {
              if (date) {
                setVisitDate(date);
                setQuick(null);
              }
            }}
            testID="health-appointment-time-picker"
            value={visitDate}
          />
        </View>
      </HealthGroup>

      <Button
        disabled={!trimmedName || saving}
        label="Save visit"
        loading={saving}
        onPress={() => {
          void save();
        }}
        size="lg"
        testID="health-appointment-save"
      />
    </HealthScreen>
  );
}
