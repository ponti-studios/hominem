// Shared by the categorization seed and its verification: real calls to the local MCP endpoint
// for the one throwaway eval account.
import { z } from 'zod';

import { McpClient, resolveApiBase } from '../providers/mcp-live-agent.ts';

const ALLOWED_ACCOUNT = 'mcp-eval-e2e@test.hominem.dev';
if (process.env.HOMINEM_EVAL_SEED_ACCOUNT !== ALLOWED_ACCOUNT) {
  throw new Error(`refusing to run: set HOMINEM_EVAL_SEED_ACCOUNT=${ALLOWED_ACCOUNT}`);
}
const token = process.env.HOMINEM_EVAL_MCP_TOKEN;
if (!token) throw new Error('HOMINEM_EVAL_MCP_TOKEN is required');
const client = new McpClient(resolveApiBase(), token);

const replySchema = z.object({
  content: z
    .array(z.object({ type: z.string().optional(), text: z.string().optional() }))
    .optional(),
  structuredContent: z.record(z.string(), z.unknown()).optional(),
  isError: z.boolean().optional(),
});
type Reply = z.infer<typeof replySchema>;

async function send(kind: 'call_read_tool' | 'call_write_tool', name: string, args: object) {
  return replySchema.parse(
    await client.rpc('tools/call', { name: kind, arguments: { name, arguments: args } }),
  );
}

function content(name: string, reply: Reply): Record<string, unknown> {
  if (reply.isError || !reply.structuredContent) {
    throw new Error(`${name} failed: ${reply.content?.[0]?.text?.slice(0, 300) ?? 'no content'}`);
  }
  return reply.structuredContent;
}

export const read = async (name: string, args: object = {}) =>
  content(name, await send('call_read_tool', name, args));

/** Writes that need confirmation are completed in the same run: preview, token, confirmed call. */
export async function write(name: string, args: object) {
  const first = await send('call_write_tool', name, args);
  if (first.structuredContent?.code !== 'confirmation_required') {
    return { ...content(name, first), confirmed: false };
  }
  const confirmToken = /confirmToken: "(v1\.[^"]+)"/.exec(first.content?.[0]?.text ?? '')?.[1];
  if (!confirmToken) throw new Error(`${name} needs confirmation but returned no token`);
  return {
    ...content(name, await send('call_write_tool', name, { ...args, confirmToken })),
    confirmed: true,
  };
}
