import { useState } from 'react';
import { Text } from 'react-native';

import { fontFamilies, useStyles } from '~/components/theme';
import { AppLogo } from '~/components/ui/app-logo';
import { Column } from '~/components/ui/layout';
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
  const styles = useStyles((theme) => ({
    text: {
      color: theme.colors.foreground,
      fontFamily: fontFamilies.serif,
      fontSize: 28,
      lineHeight: 36,
      textAlign: 'center',
    },
  }));
  return (
    <Column align="center" fill gap={16} justify="center" paddingHorizontal={32}>
      <AppLogo width={LOGO_WIDTH} />
      <Text style={styles.text}>{greeting}</Text>
    </Column>
  );
}
