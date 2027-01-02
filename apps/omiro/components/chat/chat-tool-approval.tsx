import type { ChatMessageItem } from '@hominem/chat';
import { useContext } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAppTheme } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import t from '~/translations';

import { useToolCardStyles } from './chat-card.styles';
import { ToolApprovalContext } from './chat-tool-approval-context';
import { describeToolArgs, formatToolName, getToolIcon } from './chat-tool-call.helpers';

const MAX_DETAILS = 6;

type ToolCall = NonNullable<ChatMessageItem['toolCalls']>[number];

export function ToolApprovalCard({ toolCall }: { toolCall: ToolCall }) {
  const approval = useContext(ToolApprovalContext);
  const { primary } = useAppTheme().colors;
  const styles = useToolCardStyles();
  const name = formatToolName(toolCall.toolName);
  // The server's preview names what will change; the arguments may only hold ids.
  const preview = describeToolArgs(toolCall.preview);
  const details = preview.length > 0 ? preview : describeToolArgs(toolCall.args);
  const canAnswer = approval !== null && approval.toolCallId === toolCall.toolCallId;

  return (
    <View accessibilityLiveRegion="polite" style={styles.card} testID="tool-call-asking">
      <View style={styles.cardRow}>
        <AppIcon name={getToolIcon(toolCall.toolName)} size={20} tintColor={primary} />
        <View style={styles.cardBody}>
          <Text style={styles.cardTitle}>{name}</Text>
          {details.slice(0, MAX_DETAILS).map(({ label, value }) => (
            <View accessible accessibilityLabel={`${label}, ${value}`} key={label}>
              <Text numberOfLines={3} style={styles.detail}>
                {value}
              </Text>
            </View>
          ))}
        </View>
      </View>
      {canAnswer ? (
        <View style={styles.buttons}>
          <Pressable
            accessibilityLabel={t.chat.toolCall.rejectA11y(name)}
            accessibilityRole="button"
            disabled={approval.disabled}
            onPress={() => approval.respond(false)}
            style={[styles.button, approval.disabled && styles.disabled]}
            testID="tool-confirm-reject"
          >
            <Text style={styles.buttonText}>{t.chat.toolCall.reject}</Text>
          </Pressable>
          <Pressable
            accessibilityLabel={t.chat.toolCall.approveA11y(name)}
            accessibilityRole="button"
            disabled={approval.disabled}
            onPress={() => approval.respond(true)}
            style={[styles.button, styles.buttonPrimary, approval.disabled && styles.disabled]}
            testID="tool-confirm-approve"
          >
            <Text style={[styles.buttonText, styles.buttonPrimaryText]}>
              {t.chat.toolCall.approve}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
