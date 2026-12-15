import type { SFSymbol } from 'expo-symbols';
import type { ComponentProps, ReactNode, RefObject } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  Text,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native';

import { hairline, useAppTheme, useStyles } from '~/components/theme';
import { TextField } from '~/components/ui';
import AppIcon from '~/components/ui/icon';

export function openExternalUrl(url: string, alertTitle: string, alertMessage: string) {
  void Linking.openURL(url).catch(() => {
    Alert.alert(alertTitle, alertMessage);
  });
}

export function HealthScreen({
  children,
  onRefresh,
  refreshing = false,
  scrollRef,
  testID,
}: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  testID?: string;
}) {
  const { mutedForeground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    content: {
      gap: 16,
      paddingBottom: 40,
      paddingHorizontal: theme.spacing['2xl'],
      paddingTop: 8,
    },
  }));
  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            onRefresh={onRefresh}
            refreshing={refreshing}
            tintColor={mutedForeground}
          />
        ) : undefined
      }
      showsVerticalScrollIndicator={false}
      testID={testID}
    >
      {children}
    </ScrollView>
  );
}

export function HealthHeading({ subtitle, title }: { subtitle?: string; title: string }) {
  const styles = useStyles((theme) => ({
    wrap: { gap: 4 },
    title: { ...theme.textVariants.title1, color: theme.colors.foreground },
    subtitle: { ...theme.textVariants.subhead, color: theme.colors.mutedForeground },
  }));
  return (
    <View style={styles.wrap}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

export function HealthSection({ children, title }: { children: ReactNode; title: string }) {
  const styles = useStyles((theme) => ({
    section: { gap: 10 },
    title: { ...theme.textVariants.headline, color: theme.colors.foreground },
  }));
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {children}
    </View>
  );
}

export function HealthCard({
  children,
  style,
  testID,
  urgent = false,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  urgent?: boolean;
}) {
  const styles = useStyles((theme) => ({
    card: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.lg,
      borderWidth: hairline,
      gap: 12,
      padding: 16,
    },
    urgent: {
      backgroundColor: theme.colors.destructiveSubtle,
      borderColor: theme.colors.destructiveSubtle,
    },
  }));
  return (
    <View testID={testID} style={[styles.card, urgent ? styles.urgent : null, style]}>
      {children}
    </View>
  );
}

export function HealthCopy({
  children,
  urgent = false,
}: {
  children: ReactNode;
  urgent?: boolean;
}) {
  const styles = useStyles((theme) => ({
    text: { ...theme.textVariants.subhead, color: theme.colors.mutedForeground },
    urgent: { color: theme.colors.destructiveText },
  }));
  return <Text style={[styles.text, urgent ? styles.urgent : null]}>{children}</Text>;
}

export function HealthNotice({
  children,
  tone = 'default',
}: {
  children: ReactNode;
  tone?: 'default' | 'error' | 'urgent' | 'success';
}) {
  const styles = useStyles((theme) => ({
    box: {
      backgroundColor: theme.colors.secondary,
      borderColor: theme.colors.border,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.md,
      borderWidth: hairline,
      padding: 14,
    },
    error: {
      backgroundColor: theme.colors.destructiveSubtle,
      borderColor: theme.colors.destructiveSubtle,
    },
    urgent: {
      backgroundColor: theme.colors.destructiveSubtle,
      borderColor: theme.colors.destructiveSubtle,
    },
    text: { ...theme.textVariants.subhead, color: theme.colors.foreground },
    errorText: { color: theme.colors.destructiveText },
  }));
  const isUrgent = tone === 'error' || tone === 'urgent';
  return (
    <View style={[styles.box, isUrgent ? styles.urgent : null]}>
      <Text
        accessibilityLiveRegion={tone === 'error' ? 'assertive' : 'polite'}
        accessibilityRole={tone === 'error' ? 'alert' : undefined}
        style={[styles.text, isUrgent ? styles.errorText : null]}
      >
        {children}
      </Text>
    </View>
  );
}

export function HealthItemTitle({ children }: { children: ReactNode }) {
  const styles = useStyles((theme) => ({
    title: { ...theme.textVariants.cardTitle, color: theme.colors.foreground },
  }));
  return <Text style={styles.title}>{children}</Text>;
}

type TextFieldProps = ComponentProps<typeof TextField>;

export function HealthField({
  label,
  multiline = false,
  style,
  ...props
}: TextFieldProps & { label: string; testID: string }) {
  const styles = useStyles((theme) => ({
    field: { gap: 6 },
    label: { ...theme.textVariants.label, color: theme.colors.foreground },
    multiline: { minHeight: 96, paddingTop: 12, textAlignVertical: 'top' },
  }));
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextField
        accessibilityLabel={label}
        multiline={multiline}
        style={[multiline ? styles.multiline : null, style]}
        {...props}
      />
    </View>
  );
}

export function HealthLinkCard({
  description,
  icon,
  onPress,
  testID,
  title,
}: {
  description: string;
  icon: SFSymbol;
  onPress: () => void;
  testID: string;
  title: string;
}) {
  const { mutedForeground, tertiary } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    row: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    tile: {
      alignItems: 'center',
      backgroundColor: theme.colors.secondary,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.md,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    text: { flex: 1, gap: 2 },
    title: { ...theme.textVariants.headline, color: theme.colors.foreground },
    description: { ...theme.textVariants.footnote, color: theme.colors.mutedForeground },
  }));
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
      testID={testID}
    >
      <HealthCard>
        <View style={styles.row}>
          <View style={styles.tile}>
            <AppIcon name={icon} size={20} tintColor={tertiary} />
          </View>
          <View style={styles.text}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.description}>{description}</Text>
          </View>
          <AppIcon name="chevron.right" size={14} tintColor={mutedForeground} />
        </View>
      </HealthCard>
    </Pressable>
  );
}
