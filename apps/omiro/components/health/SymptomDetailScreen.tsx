import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import type { HealthSymptom } from '~/services/health/health-types';
import {
  useHealthSymptoms,
  useRemoveHealthSymptom,
  useResolveHealthSymptom,
  useUpdateHealthSymptom,
} from '~/services/health/use-health-symptoms';

import { parsePainLevel } from './health-tools';
import {
  HealthCard,
  HealthCopy,
  HealthField,
  HealthHeading,
  HealthItemTitle,
  HealthNotice,
  HealthScreen,
} from './health-ui';

function SymptomDetailContent({ symptom }: { symptom: HealthSymptom }) {
  const router = useRouter();
  const updateSymptom = useUpdateHealthSymptom();
  const resolveSymptom = useResolveHealthSymptom();
  const removeSymptom = useRemoveHealthSymptom();
  const [painLevel, setPainLevel] = useState(symptom.painLevel ? String(symptom.painLevel) : '');
  const [notes, setNotes] = useState(symptom.notes ?? '');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const styles = useStyles((theme) => ({
    stats: { flexDirection: 'row', gap: 10 },
    stat: { flex: 1 },
    statLabel: { ...theme.textVariants.footnote, color: theme.colors.mutedForeground },
    statValue: { ...theme.textVariants.title2, color: theme.colors.foreground, marginTop: 4 },
    statDate: { ...theme.textVariants.subhead, color: theme.colors.foreground, marginTop: 4 },
    actions: { gap: 10 },
  }));

  const saving = updateSymptom.isPending || resolveSymptom.isPending;

  const save = async () => {
    setNotice('');
    setError('');
    let parsed: number | null;
    try {
      parsed = parsePainLevel(painLevel);
    } catch (parseError) {
      setError(
        parseError instanceof Error ? parseError.message : 'Enter a whole number from 1 to 10.',
      );
      return;
    }
    try {
      await updateSymptom.mutateAsync({
        id: symptom.id,
        painLevel: parsed,
        notes: notes.trim() ? notes : null,
      });
      setNotice('Update saved.');
    } catch (saveError) {
      setError(
        saveError instanceof Error && saveError.message
          ? saveError.message
          : 'Your update was not saved. Try again.',
      );
    }
  };

  const resolve = async () => {
    setNotice('');
    setError('');
    try {
      await resolveSymptom.mutateAsync(symptom.id);
      router.back();
    } catch (resolveError) {
      setError(
        resolveError instanceof Error && resolveError.message
          ? resolveError.message
          : 'Your change was not saved. Try again.',
      );
    }
  };

  const confirmRemove = () => {
    Alert.alert('Remove symptom?', 'This deletes its tracking history.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void removeSymptom
            .mutateAsync(symptom.id)
            .then(() => router.back())
            .catch((error: unknown) => {
              Alert.alert(
                'Couldn’t remove',
                error instanceof Error && error.message
                  ? error.message
                  : 'Your symptom was not removed. Try again.',
              );
            });
        },
      },
    ]);
  };

  return (
    <HealthScreen testID="health-symptom-detail">
      <Stack.Screen options={{ title: symptom.name }} />
      <HealthHeading title={symptom.name} subtitle={symptom.description ?? undefined} />

      <View style={styles.stats}>
        <HealthCard style={styles.stat}>
          <HealthCopy>Pain level</HealthCopy>
          <HealthItemTitle>{symptom.painLevel ? `${symptom.painLevel}/10` : '—'}</HealthItemTitle>
        </HealthCard>
        <HealthCard style={styles.stat}>
          <HealthCopy>Started</HealthCopy>
          <HealthItemTitle>{new Date(symptom.createdAt).toLocaleDateString()}</HealthItemTitle>
        </HealthCard>
      </View>

      {error ? <HealthNotice tone="error">{error}</HealthNotice> : null}
      {notice ? <HealthNotice tone="success">{notice}</HealthNotice> : null}

      {symptom.resolvedAt ? (
        <HealthNotice>Resolved {new Date(symptom.resolvedAt).toLocaleDateString()}.</HealthNotice>
      ) : (
        <HealthCard>
          <HealthItemTitle>Update</HealthItemTitle>
          <HealthField
            keyboardType="number-pad"
            label="Pain level (1–10, optional)"
            onChangeText={(value) => {
              setPainLevel(value);
              setNotice('');
              setError('');
            }}
            testID="health-symptom-pain-input"
            value={painLevel}
          />
          <HealthField
            label="Notes"
            multiline
            onChangeText={(value) => {
              setNotes(value);
              setNotice('');
              setError('');
            }}
            placeholder="Add a note about how it’s changing"
            testID="health-symptom-notes-input"
            value={notes}
          />
          <View style={styles.actions}>
            <Button
              disabled={saving}
              label="Save update"
              loading={updateSymptom.isPending}
              onPress={() => {
                void save();
              }}
              testID="health-symptom-save"
            />
            <Button
              disabled={saving}
              label="Mark resolved"
              loading={resolveSymptom.isPending}
              onPress={() => {
                void resolve();
              }}
              testID="health-symptom-resolve"
              variant="secondary"
            />
          </View>
        </HealthCard>
      )}

      <HealthCopy>
        Last updated {new Date(symptom.updatedAt).toLocaleString()}
        {symptom.painLevel ? ` · pain ${symptom.painLevel}/10` : ''}
      </HealthCopy>

      <Button
        disabled={saving}
        label="Remove from tracking"
        onPress={confirmRemove}
        testID="health-symptom-remove"
        variant="destructive"
      />
    </HealthScreen>
  );
}

export function SymptomDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data: symptoms = [], isPending } = useHealthSymptoms();
  const symptom = symptoms.find((entry) => entry.id === id);

  if (!symptom) {
    return (
      <HealthScreen testID="health-symptom-missing">
        <HealthCopy>{isPending ? 'Loading private records…' : 'Symptom not found.'}</HealthCopy>
        <Button
          label="Back to symptoms"
          onPress={() => router.back()}
          testID="health-symptom-back"
          variant="secondary"
        />
      </HealthScreen>
    );
  }

  return <SymptomDetailContent key={symptom.id} symptom={symptom} />;
}
