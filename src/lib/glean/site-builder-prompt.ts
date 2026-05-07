import type { AISitePlan } from '@/lib/types/ai-builder';
import { aiSitePlanSchema, aiSingleElementSchema } from '@/lib/types/ai-builder';
import { callGleanAgent } from './api-client';
import { parseJsonRobust, stripRefTags } from '@/lib/utils/json-llm';

// ─── Agent IDs ────────────────────────────────────────────────────────────────

const SITE_BUILDER_AGENT_ID = import.meta.env.VITE_AI_SITE_BUILDER_AGENT_ID || '';
const ELEMENT_BUILDER_AGENT_ID = import.meta.env.VITE_AI_ELEMENT_BUILDER_AGENT_ID || '';

export function isSiteBuilderAvailable(): boolean {
  return SITE_BUILDER_AGENT_ID.length > 0;
}

export function isElementBuilderAvailable(): boolean {
  return ELEMENT_BUILDER_AGENT_ID.length > 0;
}

// ─── Query Construction ───────────────────────────────────────────────────────
// Agent instructions are baked into the Glean Agent config. The query sent to the
// agent is just the user's prompt with minimal framing.

function buildSiteBuilderQuery(userPrompt: string, tileCount: number | 'auto'): string {
  const countInstruction = tileCount === 'auto'
    ? 'Choose the number of elements that best covers the topic.'
    : `Create exactly ${tileCount} elements.`;

  return `Design a complete dashboard: ${userPrompt}\n\n${countInstruction}`;
}

function buildElementBuilderQuery(userPrompt: string, existingTypes: string[]): string {
  const existingContext = existingTypes.length > 0
    ? `\n\nThe site already has these element types: ${existingTypes.join(', ')}. Choose a type that complements the existing ones.`
    : '';

  return `Design a dashboard element for: ${userPrompt}${existingContext}`;
}

// ─── API Calls ───────────────────────────────────────────────────────────────

export async function generateSitePlan(
  userPrompt: string,
  tileCount: number | 'auto',
  token: string,
): Promise<AISitePlan> {
  if (!SITE_BUILDER_AGENT_ID) {
    throw new Error('AI Site Builder agent is not configured. Set VITE_AI_SITE_BUILDER_AGENT_ID.');
  }

  const query = buildSiteBuilderQuery(userPrompt, tileCount);
  console.debug('[AI SiteBuilder] Query:', query);

  const { text: raw } = await callGleanAgent(SITE_BUILDER_AGENT_ID, token, { query });
  console.debug('[AI SiteBuilder] Raw response:', raw);

  const parsed = parseJsonRobust(raw);
  stripRefTags(parsed);

  const plan = aiSitePlanSchema.parse(parsed);
  console.debug('[AI SiteBuilder] Validated plan:', plan);
  return plan;
}

export async function generateSingleElement(
  userPrompt: string,
  existingTypes: string[],
  token: string,
): Promise<AISitePlan['elements'][0]> {
  if (!ELEMENT_BUILDER_AGENT_ID) {
    throw new Error('AI Element Builder agent is not configured. Set VITE_AI_ELEMENT_BUILDER_AGENT_ID.');
  }

  const query = buildElementBuilderQuery(userPrompt, existingTypes);
  console.debug('[AI ElementBuilder] Query:', query);

  const { text: raw } = await callGleanAgent(ELEMENT_BUILDER_AGENT_ID, token, { query });
  console.debug('[AI ElementBuilder] Raw response:', raw);

  const parsed = parseJsonRobust(raw);
  stripRefTags(parsed);

  const element = aiSingleElementSchema.parse(parsed);
  console.debug('[AI ElementBuilder] Validated element:', element);
  return element;
}
