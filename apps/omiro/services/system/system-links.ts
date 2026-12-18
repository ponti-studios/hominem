import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import { redirectSystemPath } from '~/app/+native-intent';
import OmiroSystem from '~/modules/omiro-system';

export function useSystemLinks() {
  const router = useRouter();
  useEffect(() => {
    const open = (path: string) => router.push(redirectSystemPath({ initial: false, path }));
    const pending = OmiroSystem.consumePendingLink();
    if (pending) {
      open(pending);
    }
    const subscription = OmiroSystem.addListener('onLink', ({ path }) => open(path));
    return () => subscription.remove();
  }, [router]);
}
