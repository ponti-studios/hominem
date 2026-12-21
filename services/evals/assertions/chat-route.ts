import { capabilityPlanSchema, CORE_CAPABILITIES } from '../../api/src/mcp/chat-routing';

type Context = {
  vars: { needs?: string; allow?: string; webSearch?: boolean };
  config?: { check?: 'offered' | 'extra' | 'web' };
};

const list = (value: string | undefined): string[] => value?.split(',').filter(Boolean) ?? [];

/**
 * Grades what the turn would offer the reply model, which is what a user feels, rather than the
 * router's raw labels: core capabilities are always offered, and others only on a lookup.
 */
export default function gradeRoute(output: string, context: Context) {
  let raw: unknown;
  try {
    raw = JSON.parse(output);
  } catch {
    return { pass: false, score: 0, reason: `not JSON: ${output.slice(0, 200)}` };
  }
  const parsed = capabilityPlanSchema.safeParse(raw);
  if (!parsed.success) return { pass: false, score: 0, reason: parsed.error.message };
  const route = parsed.data;
  const offered = new Set<string>([
    ...CORE_CAPABILITIES,
    ...(route.requiresLookup ? route.capabilities : []),
  ]);
  const needs = list(context.vars.needs);
  const fine = new Set([...CORE_CAPABILITIES, ...needs, ...list(context.vars.allow)]);

  const check = context.config?.check;
  const wrong =
    check === 'web'
      ? route.requiresWebSearch === context.vars.webSearch
        ? []
        : [`web search ${route.requiresWebSearch ? 'used' : 'missing'}`]
      : check === 'extra'
        ? [...offered].filter((capability) => !fine.has(capability))
        : needs.filter((capability) => !offered.has(capability));
  const label = check === 'web' ? '' : check === 'extra' ? 'not needed: ' : 'not offered: ';
  return {
    pass: wrong.length === 0,
    score: wrong.length === 0 ? 1 : 0,
    reason: wrong.length === 0 ? 'ok' : `${label}${wrong.join(', ')}`,
  };
}
