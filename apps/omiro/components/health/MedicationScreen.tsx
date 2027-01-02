import { useState } from 'react';

import { AppText } from '~/components/ui/app-text';
import { RowGroup, Hero, InputRow, AppScreen } from '~/components/ui/screen-kit';

import { medicationSupply } from './health-tools';

export function MedicationScreen() {
  const [supply, setSupply] = useState('');
  const [dose, setDose] = useState('');
  const result = medicationSupply(supply, dose);
  return (
    <AppScreen testID="health-medication-screen">
      <Hero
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
      <RowGroup>
        <InputRow
          keyboardType="decimal-pad"
          label="Left"
          onChangeText={setSupply}
          placeholder="e.g. 100"
          testID="health-medication-supply-input"
          value={supply}
        />
        <InputRow
          keyboardType="decimal-pad"
          label="Per dose"
          onChangeText={setDose}
          placeholder="e.g. 25"
          testID="health-medication-dose-input"
          value={dose}
        />
      </RowGroup>
      <AppText paddingHorizontal={6} variant="footnote" tone="mutedForeground">
        Same units for both. Ask your pharmacist about usable doses.
      </AppText>
    </AppScreen>
  );
}
