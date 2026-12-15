import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import AppIcon from '~/components/ui/icon';
import type { HealthSymptom } from '~/services/health/health-types';
import { useCreateHealthSymptom, useHealthSymptoms } from '~/services/health/use-health-symptoms';
import { getHealthSymptomRoute } from '~/services/navigation/routes';

import { HealthCard, HealthCopy, HealthField, HealthScreen, HealthSection } from './health-ui';

function SymptomRow({ onPress, symptom }: { onPress: () => void; symptom: HealthSymptom }) {
  const { mutedForeground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    row: { alignItems: 'center', flexDirection: 'row', gap: 12, padding: 16 },
    text: { flex: 1, gap: 4 },
    name: {
      ...theme.textVariants.cardTitle,
      color: theme.colors.foreground,
      textTransform: 'capitalize',
    },
    meta: { ...theme.textVariants.footnote, color: theme.colors.mutedForeground },
  }));
  return (
    <Pressable
      accessibilityLabel={symptom.name}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
      testID={`health-symptom-row-${symptom.id}`}
    >
      <HealthCard style={styles.row}>
        <View style={styles.text}>
          <Text style={styles.name}>{symptom.name}</Text>
          <Text style={styles.meta}>
            {symptom.resolvedAt
              ? `Resolved ${new Date(symptom.resolvedAt).toLocaleDateString()}`
              : `Started ${new Date(symptom.createdAt).toLocaleDateString()}`}
          </Text>
        </View>
        <AppIcon name="chevron.right" size={14} tintColor={mutedForeground} />
      </HealthCard>
    </Pressable>
  );
}

export function SymptomsScreen() {
  const router = useRouter();
  const { data: symptoms = [], isPending, isRefetching, refetch } = useHealthSymptoms();
  const createSymptom = useCreateHealthSymptom();
  const [name, setName] = useState('');
  const trimmedName = name.trim();
  const saving = createSymptom.isPending;

  const startTracking = async () => {
    if (!trimmedName || saving) {
      return;
    }
    try {
      const saved = await createSymptom.mutateAsync({ name: trimmedName });
      setName('');
      router.push(getHealthSymptomRoute(saved.id));
    } catch (error) {
      Alert.alert(
        'Couldn’t save',
        error instanceof Error && error.message
          ? error.message
          : 'Your symptom was not saved. Try again.',
      );
    }
  };

  return (
    <HealthScreen
      onRefresh={() => {
        void refetch();
      }}
      refreshing={isRefetching}
      testID="health-symptoms-screen"
    >
      <HealthCard>
        <HealthField
          label="What would you like to track?"
          onChangeText={setName}
          placeholder="e.g. headache"
          testID="health-symptom-name-input"
          value={name}
        />
        <Button
          disabled={!trimmedName || saving}
          label={saving ? 'Saving…' : 'Start tracking'}
          loading={saving}
          onPress={() => {
            void startTracking();
          }}
          testID="health-symptom-start"
        />
      </HealthCard>

      <HealthSection title="Tracked symptoms">
        {isPending ? <HealthCopy>Loading private records…</HealthCopy> : null}
        {!isPending && symptoms.length === 0 ? (
          <HealthCopy>No symptoms are being tracked yet.</HealthCopy>
        ) : null}
        {symptoms.map((symptom) => (
          <SymptomRow
            key={symptom.id}
            onPress={() => router.push(getHealthSymptomRoute(symptom.id))}
            symptom={symptom}
          />
        ))}
      </HealthSection>
    </HealthScreen>
  );
}
