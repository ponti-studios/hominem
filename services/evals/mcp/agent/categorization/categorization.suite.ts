import {
  currentUtcDateLabel,
  loadJson,
  renderSystemPrompt,
  type PromptMessage,
} from '../../../lib/golden';
import type { McpExpectation } from '../../../lib/mcp-scoring';
import { allTools } from '../../../lib/mcp-tool-catalog';
import { defineMcpSuite } from '../../../lib/suite';

// Categorization jobs against the real MCP server. Each one has to be done with the bulk
// tools: reaching for transaction search or one-row writes fails the case. Nothing here writes
// (previews and the confirmation gate only), so cases hold in any order and across trials.
// Real writes are proven without a model by seed/verify-categorization.mts.
type Scenario = {
  id: string;
  category: string;
  prompt: string;
  expected: McpExpectation;
};

const scenariosUrl = new URL('./requests.json', import.meta.url);
const promptUrl = new URL('../../../chat/assistant/system-prompt.json', import.meta.url);
const systemPrompt = renderSystemPrompt(await loadJson<PromptMessage[]>(promptUrl), {
  user_message: '',
  current_date: currentUtcDateLabel(),
});
const scenarios = await loadJson<Scenario[]>(scenariosUrl);

export default await defineMcpSuite({
  name: 'mcp-categorization',
  description: 'Merchant categorization jobs are done in bulk, previewed first and gated',
  tier: 'capability',
  provider: 'live',
  datasetFiles: [scenariosUrl],
  promptFiles: [promptUrl],
  cases: scenarios.map((scenario) => ({
    ...scenario,
    systemPrompt,
    toolNames: allTools.map((tool) => tool.function.name),
  })),
});
