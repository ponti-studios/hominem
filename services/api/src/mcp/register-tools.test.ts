import { describe, expect, it } from 'vitest';

import { ensureMcpToolsRegistered } from './register-tools';
import { getToolDefinition } from './tool-registry';

describe('MCP tool registration', () => {
  it('registers create_collection as confirmation-required', async () => {
    await ensureMcpToolsRegistered();

    expect(getToolDefinition('create_collection')).toMatchObject({
      name: 'create_collection',
      requiresConfirmation: true,
    });
  });

  it('registers both brain dump capture tools', async () => {
    await ensureMcpToolsRegistered();

    expect(getToolDefinition('brain_dump_extract')).toMatchObject({
      name: 'brain_dump_extract',
      readOnly: true,
      scopes: ['task:read', 'notes:read'],
    });
    expect(getToolDefinition('brain_dump_commit')).toMatchObject({
      name: 'brain_dump_commit',
      readOnly: false,
      requiresConfirmation: true,
      scopes: ['task:write', 'notes:write'],
    });
  });
});
