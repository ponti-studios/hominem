import { useState } from 'react';
import { Text, View } from 'react-native';

import { fontFamilies, useAppTheme, useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import t from '~/translations';

function greetingFor(hour: number) {
  if (hour >= 5 && hour < 12) {
    return t.chat.greeting.morning;
  }
  return hour >= 12 && hour < 17 ? t.chat.greeting.afternoon : t.chat.greeting.evening;
}

export function NewChatGreeting() {
  const [greeting] = useState(() => greetingFor(new Date().getHours()));
  const { primary } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    container: {
      alignItems: 'center',
      flex: 1,
      gap: 16,
      justifyContent: 'center',
      paddingHorizontal: 32,
    },
    text: {
      color: theme.colors.foreground,
      fontFamily: fontFamilies.serif,
      fontSize: 28,
      lineHeight: 36,
      textAlign: 'center',
    },
  }));
  return (
    <View style={styles.container}>
      <AppIcon name="asterisk" size={30} tintColor={primary} />
      <Text style={styles.text}>{greeting}</Text>
    </View>
  );
}
