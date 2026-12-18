import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { SaveStatusDot } from '~/components/notes/SaveStatusDot';
import { useAppTheme, useStyles } from '~/components/theme';
import { ActionMenu } from '~/components/ui/action-menu';
import { Button } from '~/components/ui/button';
import { useNetworkStatus } from '~/hooks/use-network-status';
import { useSaveIndicator } from '~/hooks/use-save-indicator';
import type { HealthSymptom } from '~/services/health/health-types';
import {
  useHealthSymptoms,
  useRemoveHealthSymptom,
  useResolveHealthSymptom,
  useUpdateHealthSymptom,
} from '~/services/health/use-health-symptoms';

import { painTone, sinceLabel } from './health-tools';
import {
  HealthGroup,
  HealthHeaderAction,
  HealthHero,
  HealthInputRow,
  HealthLabel,
  HealthNotice,
  HealthScreen,
  type HealthTone,
} from './health-ui';

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function messageOf(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function PainScale({
  onChange,
  value,
}: {
  onChange: (next: number | null) => void;
  value: number | null;
}) {
  const { destructive, primary, secondary, warning } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    row: { flexDirection: 'row', gap: 4 },
    cell: {
      alignItems: 'center',
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.sm,
      flex: 1,
      height: 40,
      justifyContent: 'center',
    },
    label: { ...theme.textVariants.chip, color: theme.colors.mutedForeground },
    labelOn: { color: theme.colors.primaryForeground },
  }));
  const tone = painTone(value);
  const fill: Record<HealthTone, string> = {
    good: primary,
    warn: warning,
    bad: destructive,
  };
  return (
    <View style={styles.row}>
      {LEVELS.map((level) => {
        const selected = level === value;
        return (
          <Pressable
            accessibilityLabel={`Pain ${level}`}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            key={level}
            onPress={() => onChange(selected ? null : level)}
            style={[
              styles.cell,
              {
                backgroundColor: selected && tone ? fill[tone] : secondary,
              },
            ]}
            testID={`health-symptom-pain-${level}`}
          >
            <Text style={[styles.label, selected ? styles.labelOn : null]}>{level}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function SymptomDetailContent({ symptom }: { symptom: HealthSymptom }) {
  const router = useRouter();
  const updateSymptom = useUpdateHealthSymptom();
  const resolveSymptom = useResolveHealthSymptom();
  const removeSymptom = useRemoveHealthSymptom();
  const { isOnline } = useNetworkStatus();
  const initialNotes = symptom.notes ?? '';
  const [painLevel, setPainLevel] = useState<number | null>(symptom.painLevel);
  const [notes, setNotes] = useState(initialNotes);
  const [seenSymptom, setSeenSymptom] = useState({
    painLevel: symptom.painLevel,
    notes: initialNotes,
  });
  if (seenSymptom.painLevel !== symptom.painLevel || seenSymptom.notes !== initialNotes) {
    if (seenSymptom.painLevel !== symptom.painLevel) {
      setPainLevel(symptom.painLevel);
    }
    if (seenSymptom.notes !== initialNotes) {
      setNotes(initialNotes);
    }
    setSeenSymptom({ painLevel: symptom.painLevel, notes: initialNotes });
  }
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState('');

  const saveIndicator = useSaveIndicator(
    updateSymptom.isPending ? 'saving' : updateSymptom.isError ? 'error' : 'saved',
    isOnline,
  );

  const save = async (next: { painLevel: number | null; notes: string }) => {
    setError('');
    try {
      await updateSymptom.mutateAsync({
        id: symptom.id,
        painLevel: next.painLevel,
        notes: next.notes.trim() ? next.notes : null,
      });
    } catch (saveError) {
      setError(messageOf(saveError, 'Your update was not saved. Try again.'));
    }
  };

  const resolve = async () => {
    setError('');
    try {
      await resolveSymptom.mutateAsync(symptom.id);
      router.back();
    } catch (resolveError) {
      setError(messageOf(resolveError, 'Your change was not saved. Try again.'));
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
            .catch((removeError: unknown) => {
              Alert.alert(
                'Couldn’t remove',
                messageOf(removeError, 'Your symptom was not removed. Try again.'),
              );
            });
        },
      },
    ]);
  };

  return (
    <HealthScreen testID="health-symptom-detail">
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={{ alignItems: 'center', flexDirection: 'row' }}>
              <SaveStatusDot indicator={saveIndicator} />
              <HealthHeaderAction
                icon="ellipsis"
                label="Symptom actions"
                onPress={() => setMenuOpen(true)}
                testID="health-symptom-menu"
              />
            </View>
          ),
        }}
      />
      <ActionMenu
        onClose={() => setMenuOpen(false)}
        sections={[
          {
            key: 'danger',
            items: [
              {
                key: 'remove',
                label: 'Remove symptom',
                icon: 'trash',
                destructive: true,
                onPress: confirmRemove,
              },
            ],
          },
        ]}
        testID="health-symptom-menu-list"
        visible={menuOpen}
      />

      <HealthHero
        overline={symptom.resolvedAt ? 'Resolved' : sinceLabel(symptom.createdAt)}
        value={symptom.name}
      />

      {error ? <HealthNotice>{error}</HealthNotice> : null}

      <HealthLabel>Pain</HealthLabel>
      <PainScale
        onChange={(next) => {
          setPainLevel(next);
          void save({ painLevel: next, notes });
        }}
        value={painLevel}
      />

      <HealthGroup title="Notes">
        <HealthInputRow
          multiline
          onBlur={() => {
            if (notes !== (symptom.notes ?? '')) {
              void save({ painLevel, notes });
            }
          }}
          onChangeText={setNotes}
          placeholder="Add a note"
          testID="health-symptom-notes-input"
          value={notes}
        />
      </HealthGroup>

      {symptom.resolvedAt ? null : (
        <Button
          disabled={resolveSymptom.isPending}
          label="Resolve"
          loading={resolveSymptom.isPending}
          onPress={() => {
            void resolve();
          }}
          size="lg"
          testID="health-symptom-resolve"
        />
      )}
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
        <HealthHero muted overline="Symptom" value={isPending ? '…' : 'Not found'} />
        {isPending ? null : (
          <Button
            label="Back"
            onPress={() => router.back()}
            testID="health-symptom-back"
            variant="secondary"
          />
        )}
      </HealthScreen>
    );
  }

  return <SymptomDetailContent key={symptom.id} symptom={symptom} />;
}
