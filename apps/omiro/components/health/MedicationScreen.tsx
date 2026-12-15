import { useState } from 'react';
import { Text } from 'react-native';

import { useStyles } from '~/components/theme';

import { medicationSupply } from './health-tools';
import { HealthGroup, HealthHero, HealthInputRow, HealthScreen } from './health-ui';

export function MedicationScreen() {
  const [supply, setSupply] = useState('');
  const [dose, setDose] = useState('');
  const result = medicationSupply(supply, dose);
  const styles = useStyles((theme) => ({
    note: {
      ...theme.textVariants.footnote,
      color: theme.colors.mutedForeground,
      paddingHorizontal: 6,
    },
  }));
  return (
    <HealthScreen testID="health-medication-screen">
      <HealthHero
        muted={!result.valid}
        overline="Doses left"
        testID="health-medication-result"
        sub={
          result.valid && result.remaining > 0
            ? `+ ${Number(result.remaining.toFixed(4))} left over`
            : undefined
        }
        value={result.valid ? String(result.fullDoses) : '–'}
      />
      <HealthGroup>
        <HealthInputRow
          keyboardType="decimal-pad"
          label="Left"
          onChangeText={setSupply}
          placeholder="e.g. 100"
          testID="health-medication-supply-input"
          value={supply}
        />
        <HealthInputRow
          keyboardType="decimal-pad"
          label="Per dose"
          onChangeText={setDose}
          placeholder="e.g. 25"
          testID="health-medication-dose-input"
          value={dose}
        />
      </HealthGroup>
      <Text style={styles.note}>Same units for both. Ask your pharmacist about usable doses.</Text>
    </HealthScreen>
  );
}
