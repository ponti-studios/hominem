import type { ChatMessageItem } from '@hominem/chat';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAppTheme } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import t from '~/translations';

import { useToolCardStyles } from './chat-card.styles';
import { ShimmerText } from './chat-thinking-indicator';
import { ToolApprovalCard } from './chat-tool-approval';
import { describeToolArgs, formatToolName, getToolCallPhase } from './chat-tool-call.helpers';

type ToolCall = NonNullable<ChatMessageItem['toolCalls']>[number];

export function MessageToolCalls({ toolCalls }: { toolCalls: ToolCall[] }) {
  const styles = useToolCardStyles();

  if (toolCalls.length === 0) {
    return null;
  }

  return (
    <View style={styles.toolCalls}>
      {toolCalls.map((toolCall: ToolCall) => {
        const key = toolCall.toolCallId || `${toolCall.toolName}:${JSON.stringify(toolCall.args)}`;
        return getToolCallPhase(toolCall) === 'asking' ? (
          <ToolApprovalCard key={key} toolCall={toolCall} />
        ) : (
          <ToolStep key={key} toolCall={toolCall} />
        );
      })}
    </View>
  );
}

// One line per thing the assistant did. Tap it to see what it did it with.
function ToolStep({ toolCall }: { toolCall: ToolCall }) {
  const { destructive, mutedForeground } = useAppTheme().colors;
  const styles = useToolCardStyles();
  const [open, setOpen] = useState(false);
  const phase = getToolCallPhase(toolCall);
  const name = formatToolName(toolCall.toolName);
  const details =
    phase === 'failed'
      ? [t.chat.toolCall.failedDetail]
      : describeToolArgs(toolCall.args).map((arg) => arg.value);
  const label =
    phase === 'rejected'
      ? t.chat.toolCall.rejected
      : phase === 'failed'
        ? t.chat.toolCall.failed(name)
        : name;

  return (
    <View testID={`tool-call-${phase}`}>
      <Pressable
        // Without this the icons read themselves out: "selected, List collections".
        accessibilityLabel={phase === 'running' ? t.chat.toolCall.running(name) : label}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        disabled={details.length === 0}
        hitSlop={8}
        onPress={() => setOpen((value) => !value)}
        style={styles.step}
      >
        <AppIcon
          name={
            phase === 'failed' ? 'exclamationmark' : phase === 'rejected' ? 'xmark' : 'checkmark'
          }
          size={13}
          tintColor={phase === 'failed' ? destructive : mutedForeground}
        />
        {phase === 'running' ? (
          <ShimmerText label={t.chat.toolCall.running(name)} style={styles.stepText} />
        ) : (
          <Text style={[styles.stepText, phase === 'failed' && styles.failedText]}>{label}</Text>
        )}
        {details.length > 0 ? (
          <AppIcon
            name={open ? 'chevron.down' : 'chevron.right'}
            size={11}
            tintColor={mutedForeground}
          />
        ) : null}
      </Pressable>
      {open ? (
        <View style={styles.trail}>
          {details.map((value) => (
            <Text key={value} style={[styles.detail, phase === 'rejected' && styles.struck]}>
              {value}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}
