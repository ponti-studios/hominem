import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import {
  HEALTH_HOSPITALS_ROUTE,
  HEALTH_MEDICATION_ROUTE,
  HEALTH_MEDICARE_ROUTE,
  HEALTH_SYMPTOMS_ROUTE,
} from '~/services/navigation/routes';

import { medicationSupply } from './health-tools';
import {
  HealthCard,
  HealthCopy,
  HealthField,
  HealthItemTitle,
  HealthLinkCard,
  HealthNotice,
  HealthScreen,
  openExternalUrl,
} from './health-ui';

export function HealthLearnScreen() {
  const router = useRouter();
  return (
    <HealthScreen testID="health-learn-screen">
      <HealthNotice tone="urgent">
        For an emergency, call your local emergency number immediately.
      </HealthNotice>
      <HealthCard>
        <HealthItemTitle>Understand symptoms</HealthItemTitle>
        <HealthCopy>
          For trusted health information, explore the NHS symptom guide or speak with a qualified
          clinician.
        </HealthCopy>
        <Button
          label="Open NHS symptom guide"
          onPress={() =>
            openExternalUrl(
              'https://www.nhs.uk/symptoms/',
              'Couldn’t open the guide',
              'Visit nhs.uk/symptoms.',
            )
          }
          testID="health-open-nhs"
        />
        <Button
          label="Track a symptom"
          onPress={() => router.push(HEALTH_SYMPTOMS_ROUTE)}
          testID="health-learn-track-symptom"
          variant="secondary"
        />
      </HealthCard>
    </HealthScreen>
  );
}

export function HealthToolsScreen() {
  const router = useRouter();
  return (
    <HealthScreen testID="health-tools-screen">
      <HealthCopy>Open a tool to explore its options.</HealthCopy>
      <HealthLinkCard
        description="Search nearby hospitals in Apple Maps"
        icon="cross.case"
        onPress={() => router.push(HEALTH_HOSPITALS_ROUTE)}
        testID="health-tools-hospitals"
        title="Find hospitals"
      />
      <HealthLinkCard
        description="Estimate how many full doses remain"
        icon="pills"
        onPress={() => router.push(HEALTH_MEDICATION_ROUTE)}
        testID="health-tools-medication"
        title="Medication supply"
      />
      <HealthLinkCard
        description="Explore Medicare’s official plan finder"
        icon="building.columns"
        onPress={() => router.push(HEALTH_MEDICARE_ROUTE)}
        testID="health-tools-medicare"
        title="Medicare plans"
      />
    </HealthScreen>
  );
}

export function HospitalsScreen() {
  return (
    <HealthScreen testID="health-hospitals-screen">
      <HealthCopy>Search for nearby hospitals in Apple Maps.</HealthCopy>
      <HealthNotice tone="urgent">
        For an emergency, call your local emergency number immediately.
      </HealthNotice>
      <HealthCard>
        <HealthItemTitle>Care near you</HealthItemTitle>
        <HealthCopy>
          Apple Maps can show current locations, directions and contact details. Call ahead to check
          availability.
        </HealthCopy>
        <Button
          label="Open Apple Maps"
          onPress={() =>
            openExternalUrl(
              'https://maps.apple.com/?q=hospitals',
              'Couldn’t open Maps',
              'Open Apple Maps and search for hospitals.',
            )
          }
          testID="health-open-maps"
        />
      </HealthCard>
    </HealthScreen>
  );
}

export function MedicationScreen() {
  const [supply, setSupply] = useState('');
  const [dose, setDose] = useState('');
  const result = medicationSupply(supply, dose);
  const styles = useStyles(() => ({ result: { gap: 4 } }));
  return (
    <HealthScreen testID="health-medication-screen">
      <HealthCopy>Estimate how many full doses remain.</HealthCopy>
      <HealthNotice>
        Use the same units for both values. Follow your prescription and ask your pharmacist about
        usable doses and pen instructions.
      </HealthNotice>
      <HealthCard>
        <HealthField
          keyboardType="decimal-pad"
          label="Amount remaining"
          onChangeText={setSupply}
          placeholder="e.g. 100"
          testID="health-medication-supply-input"
          value={supply}
        />
        <HealthField
          keyboardType="decimal-pad"
          label="Amount per dose"
          onChangeText={setDose}
          placeholder="e.g. 25"
          testID="health-medication-dose-input"
          value={dose}
        />
        {result.valid ? (
          <View style={styles.result} testID="health-medication-result">
            <HealthItemTitle>
              {result.fullDoses} full {result.fullDoses === 1 ? 'dose' : 'doses'}
            </HealthItemTitle>
            <HealthCopy>
              {Number(result.remaining.toFixed(4))} units remain after full doses.
            </HealthCopy>
          </View>
        ) : (
          <HealthCopy>
            Enter positive amounts. The calculation supports up to one million doses.
          </HealthCopy>
        )}
      </HealthCard>
    </HealthScreen>
  );
}

export function MedicareScreen() {
  return (
    <HealthScreen testID="health-medicare-screen">
      <HealthCopy>Explore current coverage and costs from Medicare.</HealthCopy>
      <HealthCard>
        <HealthItemTitle>Find and compare plans</HealthItemTitle>
        <HealthCopy>
          Plan prices and coverage depend on where you live and your circumstances. Medicare’s
          official plan finder provides current options.
        </HealthCopy>
        <Button
          label="Open Medicare plan finder"
          onPress={() =>
            openExternalUrl(
              'https://www.medicare.gov/plan-compare/',
              'Couldn’t open Medicare',
              'Visit medicare.gov to compare plans.',
            )
          }
          testID="health-open-medicare"
        />
      </HealthCard>
    </HealthScreen>
  );
}
