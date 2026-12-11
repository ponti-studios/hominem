import type { ChatMessageItem } from '@hominem/chat';
import { createContext, useContext } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAppTheme } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import t from '~/translations';

import { useToolCardStyles } from './chat-card.styles';
import { describeToolArgs, formatToolName, getToolIcon } from './chat-tool-call.helpers';

type ToolCall = NonNullable<ChatMessageItem['toolCalls']>[number];

interface ToolApproval {
  // The one call the conversation is waiting on.
  toolCallId?: string;
  disabled: boolean;
  respond: (approved: boolean) => void;
}

// Context rather than props: the answer belongs to the screen, and the card sits
// four components deep inside a recycled list row.
export const ToolApprovalContext = createContext<ToolApproval | null>(null);

// What the person is being asked to approve, with the answer right on it.
export function ToolApprovalCard({ toolCall }: { toolCall: ToolCall }) {
  const approval = useContext(ToolApprovalContext);
  const { primary } = useAppTheme().colors;
  const styles = useToolCardStyles();
  const name = formatToolName(toolCall.toolName);
  const detail = describeToolArgs(toolCall.args)[0]?.value;
  const canAnswer = approval !== null && approval.toolCallId === toolCall.toolCallId;

  return (
    <View accessibilityLiveRegion="polite" style={styles.card} testID="tool-call-asking">
      <View style={styles.cardRow}>
        <AppIcon name={getToolIcon(toolCall.toolName)} size={20} tintColor={primary} />
        <View style={styles.cardBody}>
          <Text style={styles.cardTitle}>{name}</Text>
          {detail ? (
            <Text numberOfLines={2} style={styles.detail}>
              {detail}
            </Text>
          ) : null}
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
