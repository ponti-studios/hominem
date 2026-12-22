import type { TestCase } from 'promptfoo';

import { fingerprint, fingerprintGrading, loadJson } from '../../lib/golden';
import { fileAssertion, type Suite } from '../../lib/suite';

type RoutingCase = {
  name: string;
  category: string;
  input: string;
  /** The exchange before `input`, when `input` is a follow-up. */
  previous?: { user: string; reply: string };
  /** Capabilities the reply model must be offered to do what was asked. */
  needs: string[];
  /** Capabilities that are reasonable to offer too. */
  allow?: string[];
  webSearch: boolean;
};

const casesUrl = new URL('./expected-cases.json', import.meta.url);
const routingUrl = new URL('../../../api/src/mcp/chat-routing.ts', import.meta.url);
const graderUrls = [
  '../../assertions/chat-route.ts',
  '../../providers/chat-router.ts',
  '../../../api/src/application/capability-domains.ts',
  '../../../../packages/ai/src/model-capabilities.ts',
  './suite-factory.ts',
].map((path) => new URL(path, import.meta.url));

/** The same cases for every router, so their pass rates, latency and cost compare directly. */
export async function defineRoutingSuite(options: {
  name: string;
  description: string;
  /** A model id, or `keywords` for the fallback that makes no model call. */
  router: string;
}): Promise<Suite> {
  const cases = await loadJson<RoutingCase[]>(casesUrl);
  const tests: TestCase[] = cases.map((entry) => ({
    description: entry.name,
    // promptfoo expands array vars into extra test cases, so lists arrive comma-joined.
    vars: {
      input: entry.input,
      previousUser: entry.previous?.user ?? '',
      previousReply: entry.previous?.reply ?? '',
      needs: entry.needs.join(','),
      allow: (entry.allow ?? []).join(','),
      webSearch: entry.webSearch,
    },
    metadata: { category: entry.category, tier: 'capability' },
    assert: [
      fileAssertion('chat-route.ts', { check: 'offered' }, 'offered'),
      fileAssertion('chat-route.ts', { check: 'extra' }, 'no-extra'),
      fileAssertion('chat-route.ts', { check: 'web' }, 'web-search'),
    ],
  }));
  return {
    name: options.name,
    description: options.description,
    tier: 'capability',
    model: options.router,
    datasetFiles: [casesUrl],
    promptFiles: [routingUrl],
    config: {
      description: options.description,
      prompts: ['{{input}}'],
      providers: [
        {
          id: `file://${new URL('../../providers/chat-router.ts', import.meta.url).pathname}`,
          label: `chat-router:${options.router}`,
          config: { router: options.router },
        },
      ],
      tests,
      metadata: {
        tier: 'capability',
        datasetHash: await fingerprint([casesUrl]),
        promptHash: await fingerprint([routingUrl]),
        graderHash: await fingerprintGrading(graderUrls, options.router),
      },
    },
  };
}
