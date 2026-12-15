import type { SFSymbol } from 'expo-symbols';
import { Children, type ComponentProps, Fragment, type ReactNode, type RefObject } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  Text,
  View,
} from 'react-native';

import { hairline, useAppTheme, useStyles, withAlpha } from '~/components/theme';
import { IconButton, TextField } from '~/components/ui';
import AppIcon from '~/components/ui/icon';

export type HealthTone = 'good' | 'warn' | 'bad';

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
      gap: 14,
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

/** The small label above a group. */
export function HealthLabel({ children }: { children: ReactNode }) {
  const styles = useStyles((theme) => ({
    label: {
      ...theme.textVariants.footnote,
      color: theme.colors.mutedForeground,
      fontWeight: '600',
      paddingHorizontal: 6,
    },
  }));
  return (
    <Text accessibilityRole="header" style={styles.label}>
      {children}
    </Text>
  );
}

/** One bordered container for a list. Rows get hairlines between them, never a box each. */
export function HealthGroup({
  children,
  testID,
  title,
}: {
  children: ReactNode;
  testID?: string;
  title?: string;
}) {
  const styles = useStyles((theme) => ({
    wrap: { gap: 8 },
    group: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.lg,
      borderWidth: hairline,
      overflow: 'hidden',
    },
    divider: { backgroundColor: theme.colors.border, height: hairline, marginLeft: 14 },
  }));
  const rows = Children.toArray(children);
  if (rows.length === 0) {
    return null;
  }
  return (
    <View style={styles.wrap}>
      {title ? <HealthLabel>{title}</HealthLabel> : null}
      <View style={styles.group} testID={testID}>
        {rows.map((row, index) => (
          <Fragment key={typeof row === 'object' && 'key' in row ? String(row.key) : index}>
            {index > 0 ? <View style={styles.divider} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

/** A tinted pill: pain level, stock state. Tone carries the meaning, not a sentence. */
export function HealthBadge({ children, tone }: { children: ReactNode; tone: HealthTone }) {
  const { accent, accentForeground, destructiveSubtle, destructiveText, warning, warningText } =
    useAppTheme().colors;
  const palette = {
    good: { backgroundColor: accent, color: accentForeground },
    warn: { backgroundColor: withAlpha(warning, 0.18), color: warningText },
    bad: { backgroundColor: destructiveSubtle, color: destructiveText },
  }[tone];
  const styles = useStyles(() => ({
    pill: {
      borderRadius: 99,
      minWidth: 28,
      paddingHorizontal: 9,
      paddingVertical: 4,
    },
    text: { fontSize: 13, fontVariant: ['tabular-nums'], fontWeight: '600', textAlign: 'center' },
  }));
  return (
    <View style={[styles.pill, { backgroundColor: palette.backgroundColor }]}>
      <Text style={[styles.text, { color: palette.color }]}>{children}</Text>
    </View>
  );
}

export function HealthRow({
  accessibilityLabel,
  leading,
  muted = false,
  onPress,
  subtitle,
  testID,
  title,
  trailing,
  trailingIcon,
}: {
  accessibilityLabel?: string;
  leading?: SFSymbol;
  muted?: boolean;
  onPress?: () => void;
  subtitle?: string;
  testID?: string;
  title: string;
  trailing?: ReactNode;
  // 'chevron' goes deeper in the app; 'external' leaves it.
  trailingIcon?: 'chevron' | 'external';
}) {
  const { mutedForeground, tertiary } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      minHeight: 52,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    pressed: { backgroundColor: theme.colors.muted },
    tile: {
      alignItems: 'center',
      backgroundColor: theme.colors.secondary,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.sm,
      height: 30,
      justifyContent: 'center',
      width: 30,
    },
    text: { flex: 1, gap: 1, minWidth: 0 },
    title: { ...theme.textVariants.body, color: theme.colors.foreground },
    muted: { color: theme.colors.mutedForeground },
    subtitle: { ...theme.textVariants.footnote, color: theme.colors.mutedForeground },
  }));
  const content = (
    <>
      {leading ? (
        <View style={styles.tile}>
          <AppIcon name={leading} size={16} tintColor={mutedForeground} />
        </View>
      ) : null}
      <View style={styles.text}>
        <Text numberOfLines={1} style={[styles.title, muted ? styles.muted : null]}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={styles.subtitle}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
      {trailingIcon ? (
        <AppIcon
          name={trailingIcon === 'external' ? 'arrow.up.right' : 'chevron.right'}
          size={13}
          tintColor={tertiary}
        />
      ) : null}
    </>
  );
  if (!onPress) {
    return (
      <View style={styles.row} testID={testID}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      testID={testID}
    >
      {content}
    </Pressable>
  );
}

/** The answer to the screen's one question, big. */
export function HealthHero({
  muted = false,
  overline,
  sub,
  testID,
  value,
}: {
  muted?: boolean;
  overline: string;
  sub?: string;
  testID?: string;
  value: string;
}) {
  const styles = useStyles((theme) => ({
    wrap: { gap: 6, paddingHorizontal: 6, paddingTop: 2 },
    overline: { ...theme.textVariants.overline, color: theme.colors.tertiary },
    value: {
      ...theme.textVariants.title1,
      color: theme.colors.foreground,
      fontSize: 30,
      fontVariant: ['tabular-nums'],
      lineHeight: 34,
    },
    muted: { color: theme.colors.tertiary },
    sub: { ...theme.textVariants.subhead, color: theme.colors.mutedForeground },
  }));
  return (
    <View style={styles.wrap}>
      <Text style={styles.overline}>{overline.toUpperCase()}</Text>
      <Text
        accessibilityRole="header"
        style={[styles.value, muted ? styles.muted : null]}
        testID={testID}
      >
        {value}
      </Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  );
}

/** Two to four exclusive choices. */
export function HealthSegmented<T extends string>({
  onChange,
  options,
  value,
}: {
  onChange: (next: T) => void;
  options: { key: T; label: string; testID?: string }[];
  value: T;
}) {
  const styles = useStyles((theme) => ({
    wrap: {
      backgroundColor: theme.colors.secondary,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.md,
      flexDirection: 'row',
      gap: 2,
      padding: 3,
    },
    option: {
      alignItems: 'center',
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.sm,
      flex: 1,
      justifyContent: 'center',
      minHeight: 36,
    },
    on: { backgroundColor: theme.colors.card },
    label: { ...theme.textVariants.chip, color: theme.colors.mutedForeground },
    labelOn: { color: theme.colors.foreground },
  }));
  return (
    <View style={styles.wrap}>
      {options.map((option) => {
        const selected = option.key === value;
        return (
          <Pressable
            accessibilityLabel={option.label}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            key={option.key}
            onPress={() => onChange(option.key)}
            style={[styles.option, selected ? styles.on : null]}
            testID={option.testID}
          >
            <Text style={[styles.label, selected ? styles.labelOn : null]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type TextFieldProps = ComponentProps<typeof TextField>;

/** A field that lives in a group: borderless, label on the left when it has one. */
export function HealthInputRow({
  label,
  multiline = false,
  style,
  trailing,
  ...props
}: TextFieldProps & { label?: string; testID: string; trailing?: ReactNode }) {
  const styles = useStyles((theme) => ({
    row: { alignItems: multiline ? 'flex-start' : 'center', flexDirection: 'row', paddingLeft: 14 },
    label: { ...theme.textVariants.subhead, color: theme.colors.mutedForeground, width: 92 },
    input: { flex: 1, fontSize: 17, minHeight: 50, paddingHorizontal: 0, paddingRight: 14 },
    multiline: { minHeight: 92, paddingTop: 14, textAlignVertical: 'top' },
  }));
  return (
    <View style={styles.row}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextField
        accessibilityLabel={label ?? props.placeholder}
        focusBorder={false}
        multiline={multiline}
        style={[styles.input, multiline ? styles.multiline : null, style]}
        {...props}
      />
      {trailing}
    </View>
  );
}

/** A short error line. Real errors only; explanations are deleted, not styled. */
export function HealthNotice({ children }: { children: ReactNode }) {
  const styles = useStyles((theme) => ({
    text: {
      ...theme.textVariants.subhead,
      color: theme.colors.destructiveText,
      paddingHorizontal: 6,
    },
  }));
  return (
    <Text accessibilityLiveRegion="assertive" accessibilityRole="alert" style={styles.text}>
      {children}
    </Text>
  );
}

/** The one add button in a screen's header. */
export function HealthHeaderAction({
  icon = 'plus',
  label,
  onPress,
  testID,
}: {
  icon?: SFSymbol;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <IconButton accessibilityLabel={label} onPress={onPress} testID={testID} variant="plain">
      <AppIcon name={icon} size={22} />
    </IconButton>
  );
}
