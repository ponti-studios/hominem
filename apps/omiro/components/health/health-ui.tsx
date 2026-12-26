import {
  Children,
  type ComponentProps,
  Fragment,
  isValidElement,
  type ReactNode,
  type RefObject,
} from 'react';
import { Pressable, RefreshControl, ScrollView, type ScrollViewInstance, View } from 'react-native';

import { hairline, useAppTheme, useStyles, withAlpha } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon, { type IconName } from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { Column } from '~/components/ui/layout';
import { PressableRow } from '~/components/ui/pressable-row';
import { Surface } from '~/components/ui/surface';
import { TextField } from '~/components/ui/text-field';

export type HealthTone = 'good' | 'warn' | 'bad';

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

export function HealthLabel({ children }: { children: ReactNode }) {
  const styles = useStyles(() => ({
    label: { fontWeight: '600', paddingHorizontal: 6 },
  }));
  return (
    <AppText
      variant="footnote"
      tone="mutedForeground"
      accessibilityRole="header"
      style={styles.label}
    >
      {children}
    </AppText>
  );
}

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
    group: { overflow: 'hidden' },
    divider: { backgroundColor: theme.colors.border, height: hairline, marginLeft: 14 },
  }));
  const rows = Children.toArray(children).filter(isValidElement);
  if (rows.length === 0) {
    return null;
  }
  return (
    <Column gap={8}>
      {title ? <HealthLabel>{title}</HealthLabel> : null}
      <Surface shadow={false} style={styles.group} testID={testID}>
        {rows.map((row, index) => (
          <Fragment key={row.key}>
            {index > 0 ? <View style={styles.divider} /> : null}
            {row}
          </Fragment>
        ))}
      </Surface>
    </Column>
  );
}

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
    text: { fontVariant: ['tabular-nums'], textAlign: 'center' },
  }));
  return (
    <View style={[styles.pill, { backgroundColor: palette.backgroundColor }]}>
      <AppText variant="label" style={[styles.text, { color: palette.color }]}>
        {children}
      </AppText>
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
  leading?: IconName;
  muted?: boolean;
  onPress?: () => void;
  subtitle?: string;
  testID?: string;
  title: string;
  trailing?: ReactNode;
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
    muted: { color: theme.colors.mutedForeground },
  }));
  const content = (
    <>
      {leading ? (
        <View style={styles.tile}>
          <AppIcon name={leading} size={16} tintColor={mutedForeground} />
        </View>
      ) : null}
      <View style={styles.text}>
        <AppText variant="body" numberOfLines={1} style={muted ? styles.muted : null}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="footnote" tone="mutedForeground" numberOfLines={1}>
            {subtitle}
          </AppText>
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
    <PressableRow
      accessibilityLabel={accessibilityLabel ?? title}
      onPress={onPress}
      style={styles.row}
      testID={testID}
    >
      {content}
    </PressableRow>
  );
}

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
    value: { fontVariant: ['tabular-nums'] },
    muted: { color: theme.colors.tertiary },
  }));
  return (
    <View style={styles.wrap}>
      <AppText variant="overline" tone="tertiary">
        {overline.toUpperCase()}
      </AppText>
      <AppText
        variant="largeTitle"
        accessibilityRole="header"
        style={[styles.value, muted ? styles.muted : null]}
        testID={testID}
      >
        {value}
      </AppText>
      {sub ? (
        <AppText variant="subhead" tone="mutedForeground">
          {sub}
        </AppText>
      ) : null}
    </View>
  );
}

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
    wrap: { flexDirection: 'row', gap: 2, padding: 3 },
    option: {
      alignItems: 'center',
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.sm,
      flex: 1,
      justifyContent: 'center',
      minHeight: 36,
    },
    on: { backgroundColor: theme.colors.card },
    labelOn: { color: theme.colors.foreground },
  }));
  return (
    <Surface radius="md" tone="secondary" shadow={false} style={styles.wrap}>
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
            <AppText variant="chip" tone="mutedForeground" style={selected ? styles.labelOn : null}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </Surface>
  );
}

type TextFieldProps = ComponentProps<typeof TextField>;

export function HealthInputRow({
  label,
  multiline = false,
  style,
  trailing,
  ...props
}: TextFieldProps & { label?: string; testID: string; trailing?: ReactNode }) {
  const styles = useStyles(() => ({
    row: { alignItems: multiline ? 'flex-start' : 'center', flexDirection: 'row', paddingLeft: 14 },
    label: { width: 92 },
    input: { flex: 1, fontSize: 17, minHeight: 50, paddingHorizontal: 0, paddingRight: 14 },
    multiline: { minHeight: 92, paddingTop: 14, textAlignVertical: 'top' },
  }));
  return (
    <View style={styles.row}>
      {label ? (
        <AppText variant="subhead" tone="mutedForeground" style={styles.label}>
          {label}
        </AppText>
      ) : null}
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

export function HealthNotice({ children }: { children: ReactNode }) {
  const styles = useStyles(() => ({
    text: { paddingHorizontal: 6 },
  }));
  return (
    <AppText
      variant="subhead"
      tone="destructiveText"
      accessibilityLiveRegion="assertive"
      accessibilityRole="alert"
      style={styles.text}
    >
      {children}
    </AppText>
  );
}

export function HealthHeaderAction({
  icon = 'plus',
  label,
  onPress,
  testID,
}: {
  icon?: IconName;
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
