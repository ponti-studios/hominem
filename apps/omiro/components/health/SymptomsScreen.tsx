import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { useCreateHealthSymptom, useHealthSymptoms } from '~/services/health/use-health-symptoms';
import { getHealthSymptomRoute } from '~/services/navigation/routes';

import { painTone, sinceLabel } from './health-tools';
import { HealthBadge, HealthGroup, HealthInputRow, HealthRow, HealthScreen } from './health-ui';

export function SymptomsScreen() {
  const router = useRouter();
  const { data: symptoms = [], isRefetching, refetch } = useHealthSymptoms();
  const createSymptom = useCreateHealthSymptom();
  const [name, setName] = useState('');
  const [showResolved, setShowResolved] = useState(false);
  const trimmedName = name.trim();
  const saving = createSymptom.isPending;
  const active = symptoms.filter((symptom) => !symptom.resolvedAt);
  const resolved = symptoms.filter((symptom) => symptom.resolvedAt);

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

  const renderRow = (symptom: (typeof symptoms)[number]) => {
    const tone = painTone(symptom.painLevel);
    return (
      <HealthRow
        key={symptom.id}
        onPress={() => router.push(getHealthSymptomRoute(symptom.id))}
        subtitle={
          symptom.resolvedAt
            ? `Resolved ${new Date(symptom.resolvedAt).toLocaleDateString()}`
            : sinceLabel(symptom.createdAt)
        }
        testID={`health-symptom-row-${symptom.id}`}
        title={symptom.name}
        trailing={
          tone && !symptom.resolvedAt ? (
            <HealthBadge tone={tone}>{symptom.painLevel}</HealthBadge>
          ) : null
        }
        trailingIcon="chevron"
      />
    );
  };

  return (
    <HealthScreen
      onRefresh={() => {
        void refetch();
      }}
      refreshing={isRefetching}
      testID="health-symptoms-screen"
    >
      <HealthGroup>
        <HealthInputRow
          autoCapitalize="none"
          maxLength={200}
          onChangeText={setName}
          onSubmitEditing={() => {
            void startTracking();
          }}
          placeholder="Add a symptom"
          returnKeyType="done"
          testID="health-symptom-name-input"
          trailing={
            trimmedName ? (
              <IconButton
                accessibilityLabel="Start tracking"
                disabled={saving}
                onPress={() => {
                  void startTracking();
                }}
                testID="health-symptom-start"
                variant="plain"
              >
                <AppIcon name="arrow.up.circle.fill" size={26} />
              </IconButton>
            ) : null
          }
          value={name}
        />
      </HealthGroup>

      <HealthGroup title={active.length > 0 ? 'Active' : undefined}>
        {active.map(renderRow)}
      </HealthGroup>

      {resolved.length > 0 ? (
        <HealthGroup>
          <HealthRow
            muted
            onPress={() => setShowResolved((open) => !open)}
            testID="health-symptoms-resolved"
            title="Resolved"
            trailing={<HealthBadge tone="good">{resolved.length}</HealthBadge>}
            trailingIcon="chevron"
          />
          {showResolved ? resolved.map(renderRow) : null}
        </HealthGroup>
      ) : null}
    </HealthScreen>
  );
}
