import { View } from 'react-native';

import { AuthMascot } from './AuthMascot';
import { BRAND_GAP, BRAND_HEIGHT } from './brand-layout';
import { Wordmark } from './Wordmark';

type AuthMascotProps = Parameters<typeof AuthMascot>[0];

interface AuthBrandProps extends AuthMascotProps {
  animateWordmark?: boolean;
  testID?: string;
}

// The mascot over the wordmark for the launch overlay, which travels it to the sign-in screen's
// brand position, from the same layout numbers, so the swap is not visible.
export function AuthBrand({ animateWordmark = false, testID, ...mascot }: AuthBrandProps) {
  return (
    <View style={{ alignItems: 'center', gap: BRAND_GAP, height: BRAND_HEIGHT }}>
      <AuthMascot {...mascot} />
      <Wordmark animate={animateWordmark} testID={testID} />
    </View>
  );
}
