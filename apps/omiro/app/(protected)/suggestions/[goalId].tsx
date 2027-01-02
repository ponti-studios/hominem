import { useLocalSearchParams } from 'expo-router';

import { FindingScreen } from '~/components/suggestions/FindingScreen';

export default function FindingRoute() {
  const { goalId } = useLocalSearchParams<{ goalId: string }>();
  return <FindingScreen goalId={goalId} />;
}
