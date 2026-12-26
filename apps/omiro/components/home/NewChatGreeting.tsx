import { useState } from 'react';
import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppLogo } from '~/components/ui/app-logo';
import { AppText } from '~/components/ui/app-text';
import t from '~/translations';

function greetingFor(hour: number) {
  if (hour >= 5 && hour < 12) {
    return t.chat.greeting.morning;
  }
  return hour >= 12 && hour < 17 ? t.chat.greeting.afternoon : t.chat.greeting.evening;
}

const LOGO_WIDTH = 72;

export function NewChatGreeting() {
  const [greeting] = useState(() => greetingFor(new Date().getHours()));
  const styles = useStyles(() => ({
    container: {
      alignItems: 'center',
      flex: 1,
      gap: 16,
      justifyContent: 'center',
      paddingHorizontal: 32,
    },
    text: { textAlign: 'center' },
  }));
  return (
    <View style={styles.container}>
      <AppLogo width={LOGO_WIDTH} />
      <AppText variant="title1" style={styles.text}>
        {greeting}
      </AppText>
    </View>
  );
}
