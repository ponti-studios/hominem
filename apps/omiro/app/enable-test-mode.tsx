import { Redirect } from 'expo-router';

import { enableTestMode } from '~/services/testing/test-mode';

enableTestMode();

export default function EnableTestMode() {
  return <Redirect href="/" />;
}
