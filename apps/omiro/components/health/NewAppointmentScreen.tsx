import DateTimePicker from '@expo/ui/community/datetime-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import { useCreateHealthAppointment } from '~/services/health/use-health-appointments';

import { defaultVisitTime, toVisitDateTime } from './health-tools';
import { HealthCard, HealthCopy, HealthField, HealthScreen } from './health-ui';

export function NewAppointmentScreen() {
  const router = useRouter();
  const createAppointment = useCreateHealthAppointment();
  const [doctorName, setDoctorName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [location, setLocation] = useState('');
  const [visitDate, setVisitDate] = useState(() => defaultVisitTime());
  const styles = useStyles((theme) => ({
    pickerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
    pickerGroup: { gap: 6 },
  }));

  const saving = createAppointment.isPending;
  const trimmedName = doctorName.trim();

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
      <HealthCopy>Keep a record of an appointment you’ve already arranged.</HealthCopy>
      <HealthCard>
        <HealthField
          label="Clinician or practice"
          onChangeText={setDoctorName}
          testID="health-appointment-doctor-input"
          value={doctorName}
        />
        <HealthField
          label="Specialty (optional)"
          onChangeText={setSpecialty}
          testID="health-appointment-specialty-input"
          value={specialty}
        />
        <View style={styles.pickerRow}>
          <View style={styles.pickerGroup}>
            <HealthCopy>Visit date</HealthCopy>
            <DateTimePicker
              display="compact"
              mode="date"
              onValueChange={(_, date) => {
                if (date) {
                  setVisitDate(date);
                }
              }}
              testID="health-appointment-date-picker"
              value={visitDate}
            />
          </View>
          <View style={styles.pickerGroup}>
            <HealthCopy>Visit time</HealthCopy>
            <DateTimePicker
              display="compact"
              mode="time"
              onValueChange={(_, date) => {
                if (date) {
                  setVisitDate(date);
                }
              }}
              testID="health-appointment-time-picker"
              value={visitDate}
            />
          </View>
        </View>
        <HealthField
          label="Location (optional)"
          onChangeText={setLocation}
          testID="health-appointment-location-input"
          value={location}
        />
        <Button
          disabled={!trimmedName || saving}
          label={saving ? 'Saving…' : 'Save visit'}
          loading={saving}
          onPress={() => {
            void save();
          }}
          testID="health-appointment-save"
        />
      </HealthCard>
    </HealthScreen>
  );
}
